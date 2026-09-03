import { Injectable, Logger } from '@nestjs/common';
import { QueryEngine } from './query-engine/query-engine';
import type { ChatMessage, ChatChunk } from './query-engine/query-engine.interface';
import { ToolRegistry } from './tools/tool-registry';
import { SkillLoader } from './skills/skill-loader';
import { SessionService } from './session/session.service';
import { ContextCompressor } from './context/context-compressor';
import { MemoryService } from './memory/memory.service';
import { PermissionService } from './permission/permission.service';
import { HookService } from './hook/hook.service';
import { SubAgentService } from './subagent/subagent.service';
import { CommandService } from './command/command.service';

export interface AgentChatParams {
  tenantId: string;
  userId: string;
  projectId?: string;
  sessionId: string;
  input: string;
  workspaceDir: string;
}

/**
 * 主 Agent —— 编排层
 * 将 Query Engine / Tools / Skills / Session / Context / Memory / Permission / Hook / SubAgent 串成 ReAct 闭环。
 */
@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(
    private readonly queryEngine: QueryEngine,
    private readonly tools: ToolRegistry,
    private readonly skills: SkillLoader,
    private readonly sessions: SessionService,
    private readonly context: ContextCompressor,
    private readonly memory: MemoryService,
    private readonly permission: PermissionService,
    private readonly hooks: HookService,
    private readonly subAgent: SubAgentService,
    private readonly command: CommandService,
  ) {}

  /** 处理一条用户输入（SSE 流式） */
  async *chat(params: AgentChatParams): AsyncIterable<ChatChunk> {
    const { tenantId, sessionId, input, projectId, userId, workspaceDir } = params;

    // 1. Command 指令优先
    const cmdResult = this.command.parse(input, tenantId);
    if (cmdResult.text) {
      yield { type: 'text', content: cmdResult.text };
      yield { type: 'done', usage: { inputTokens: 0, outputTokens: 0 } };
      return;
    }

    // 2. 会话开始钩子
    const startOk = await this.hooks.fire('session-start', { tenantId, userId, projectId });
    if (!startOk.allowed) {
      yield { type: 'text', content: `已阻止：${startOk.reason}` };
      yield { type: 'done', usage: { inputTokens: 0, outputTokens: 0 } };
      return;
    }

    // 3. 组装消息：system（技能 + 记忆）+ 会话历史 + 当前输入
    const session = this.sessions.get(sessionId);
    const memories = await this.memory.retrieve(tenantId, input);
    const systemPrompt =
      `你是"大屏装配 Agent"，负责把自然语言需求组装成可运行的大屏项目配置。\n` +
      `当前项目：${projectId ?? '(未指定)'}，租户：${tenantId}\n` +
      `记忆：${memories.map((m) => m.content).join('；') || '(无)'}\n` +
      this.skills.buildSystemPrompt(input);

    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...(session?.messages ?? []).map((m) => ({ role: m.role as ChatMessage['role'], content: m.content })),
      { role: 'user', content: input },
    ];

    // 4. Context 压缩（超阈值）
    let msgs = this.context.compactToolMessages(messages);
    if (this.context.shouldCompact(msgs)) msgs = this.context.truncate(msgs);

    // 5. ReAct 循环
    const ctx = {
      tenantId,
      userId,
      projectId,
      sessionId,
      workspaceDir,
      requestId: sessionId,
    };

    let guard = 0;
    let finalText = '';
    let usage = { inputTokens: 0, outputTokens: 0 };

    for await (const chunk of this.queryEngine.chat(
      { messages: msgs, tools: this.tools.toLlmSchema(), cacheKey: sessionId },
    )) {
      if (chunk.type === 'text') {
        finalText += chunk.content ?? '';
        yield chunk;
        continue;
      }
      if (chunk.type === 'tool_call' && chunk.toolCall) {
        const tc = chunk.toolCall;
        const tool = this.tools.get(tc.name);
        if (!tool) continue;

        // Permission 校验
        const perm = this.permission.evaluate({ level: tool.permission });
        if (perm.action === 'deny') {
          yield { type: 'text', content: `工具 ${tc.name} 被拒绝：${perm.reason}` };
          continue;
        }
        // 人工在环（ask）：骨架阶段直接拒绝并要求确认
        if (perm.action === 'ask') {
          yield { type: 'text', content: `需人工确认后执行：${tc.name}（${perm.reason}）` };
          continue;
        }
        // pre-tool 钩子
        const pre = await this.hooks.fire('pre-tool', {
          tenantId, userId, projectId, toolName: tc.name, args: JSON.parse(tc.args || '{}'),
        });
        if (!pre.allowed) {
          yield { type: 'text', content: `工具 ${tc.name} 被钩子阻断：${pre.reason}` };
          continue;
        }

        const result = await tool.execute(ctx, JSON.parse(tc.args || '{}'));
        await this.hooks.fire('post-tool', {
          tenantId, userId, projectId, toolName: tc.name, result,
        });
        // 工具结果回填，继续下一轮推理
        msgs.push({ role: 'tool', content: JSON.stringify(result), toolCallId: tc.id });
        msgs.push({ role: 'user', content: `工具 ${tc.name} 已执行，请根据结果继续。` });
        guard += 1;
        if (guard > 6) {
          yield { type: 'text', content: '[达到工具调用上限，已停止]' };
          break;
        }
        continue;
      }
      if (chunk.type === 'done' && chunk.usage) usage = chunk.usage;
    }

    // 6. 记录会话与长期记忆
    this.sessions.append(sessionId, 'user', input);
    this.sessions.append(sessionId, 'assistant', finalText);
    yield { type: 'done', usage };
  }
}
