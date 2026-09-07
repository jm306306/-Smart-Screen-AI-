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
    // 缺省租户：前端未显式传时落到本地演示租户，保证 AI 生成的页面可被预览查询到
    const { sessionId, input, projectId, userId, workspaceDir } = params;
    const tenantId = params.tenantId ?? 'local-bjgd';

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

    // 多轮 ReAct：每轮发起一次 LLM 调用；若本轮出现工具调用，执行后带结果进入下一轮，直到模型不再调用工具
    let round = 0;
    const maxRounds = 20;
    for (;;) {
      round += 1;
      if (round > maxRounds) {
        yield { type: 'text', content: '[达到推理轮数上限，已停止]' };
        break;
      }

      let sawToolCall = false;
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

          // 安全解析工具参数（模型可能产出非法 JSON）
          let toolArgs: Record<string, unknown> = {};
          try {
            toolArgs = JSON.parse(tc.args || '{}');
          } catch {
            toolArgs = {};
          }
          this.logger.log(
            `[tool] ${tc.name} args=${JSON.stringify(toolArgs).slice(0, 200)} id=${tc.id}`,
          );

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
            tenantId, userId, projectId, toolName: tc.name, args: toolArgs,
          });
          if (!pre.allowed) {
            yield { type: 'text', content: `工具 ${tc.name} 被钩子阻断：${pre.reason}` };
            continue;
          }

          yield { type: 'tool_call', name: tc.name, args: toolArgs };

          const result = await tool.execute(ctx, toolArgs);
          this.logger.log(
            `[tool-result] ${tc.name} => ${JSON.stringify(result).slice(0, 200)}`,
          );
          await this.hooks.fire('post-tool', {
            tenantId, userId, projectId, toolName: tc.name, result,
          });
          // 工具执行轨迹（前端对话窗展示 AI 工作过程）
          const resAny = result as Record<string, unknown>;
          const toolOk =
            resAny.ok !== undefined ? !!resAny.ok : resAny.pass !== undefined ? resAny.pass === true : true;
          yield {
            type: 'tool_result',
            name: tc.name,
            ok: toolOk,
            summary:
              (result as { message?: string } | undefined)?.message ??
              (resAny.total != null ? `命中 ${resAny.total} 条` : undefined) ??
              (resAny.pass === true ? '通过' : undefined),
          };
          // 页面配置生成成功 → 通知前端刷新预览（对话装配工作台左侧实时渲染）
          if (tc.name === 'config_generate' && (result as { ok?: boolean })?.ok) {
            yield {
              type: 'config_saved',
              key: (result as { id?: string })?.id,
              projectId,
            };
          }
          // 工具结果回填，标记本轮有工具调用（进入下一轮继续推理）
          msgs.push({ role: 'tool', content: JSON.stringify(result), toolCallId: tc.id });
          msgs.push({ role: 'user', content: `工具 ${tc.name} 已执行，请根据结果继续。` });
          sawToolCall = true;
          guard += 1;
          if (guard > 20) {
            yield { type: 'text', content: '[达到工具调用上限，已停止]' };
            break;
          }
          continue;
        }
        if (chunk.type === 'done' && chunk.usage) usage = chunk.usage;
      }

      // 本轮无工具调用 → 模型已给出最终答复，结束
      if (!sawToolCall || guard > 20) break;
    }

    // 6. 记录会话与长期记忆
    this.sessions.append(sessionId, 'user', input);
    this.sessions.append(sessionId, 'assistant', finalText);
    yield { type: 'done', usage };
  }
}
