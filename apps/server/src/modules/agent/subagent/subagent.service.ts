import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { ChatMessage } from '../query-engine/query-engine.interface';
import { QueryEngine } from '../query-engine/query-engine';
import { ToolRegistry } from '../tools/tool-registry';

export interface SubAgentSpec {
  name: string;
  description: string;
  systemPrompt: string;
  tools: string[]; // 允许使用的工具白名单
}

/**
 * SubAgent —— 上下文隔离的子智能体
 * 独立于主 Agent 上下文，承担单一子任务，返回结构化结果。
 */
@Injectable()
export class SubAgentService {
  private readonly logger = new Logger(SubAgentService.name);

  constructor(
    private readonly queryEngine: QueryEngine,
    private readonly tools: ToolRegistry,
  ) {}

  /** 运行一个子智能体任务 */
  async run(
    spec: SubAgentSpec,
    input: string,
    ctx: { tenantId: string; userId: string; projectId?: string; workspaceDir: string; requestId: string },
  ): Promise<{ output: string; usage: { inputTokens: number; outputTokens: number } }> {
    const runId = randomUUID();
    this.logger.log(`subagent run: ${spec.name} (${runId})`);

    // 子 Agent 独立消息上下文
    const messages: ChatMessage[] = [
      { role: 'system', content: `${spec.systemPrompt}\n\n子任务：${input}` },
      { role: 'user', content: input },
    ];

    const toolSchemas = this.tools
      .list()
      .filter((t) => spec.tools.includes(t.name))
      .map((t) => ({ name: t.name, description: t.description, parameters: t.schema }));

    // 简化 ReAct：一次推理 + 一轮工具调用（骨架；生产可循环）
    let finalText = '';
    let usage = { inputTokens: 0, outputTokens: 0 };
    for await (const chunk of this.queryEngine.chat(
      { messages, tools: toolSchemas, cacheKey: `subagent-${runId}` },
    )) {
      if (chunk.type === 'tool_call' && chunk.toolCall) {
        const tool = this.tools.get(chunk.toolCall.name);
        const args = JSON.parse(chunk.toolCall.args || '{}');
        if (!tool) continue;
        const r = await tool.execute(
          {
            tenantId: ctx.tenantId,
            userId: ctx.userId,
            projectId: ctx.projectId,
            workspaceDir: ctx.workspaceDir,
            requestId: ctx.requestId,
          },
          args,
        );
        messages.push({
          role: 'tool',
          content: typeof r === 'string' ? r : JSON.stringify(r),
          toolCallId: chunk.toolCall.id,
        });
        continue;
      }
      if (chunk.type === 'text') finalText += chunk.content ?? '';
      if (chunk.usage) usage = chunk.usage;
    }
    return { output: finalText || '(mock 完成)', usage };
  }
}
