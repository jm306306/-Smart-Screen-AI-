import { Controller, Post, Body, Res } from '@nestjs/common';
import { AgentService, AgentChatParams } from './agent.service';
import { LlmProviderRegistry } from './query-engine/providers/registry';

/**
 * Agent HTTP 入口（POST + SSE 流式）
 * POST /api/agent/chat
 * body: { tenantId, userId, projectId?, sessionId, input, workspaceDir }
 */
@Controller('agent')
export class AgentController {
  constructor(
    private readonly agent: AgentService,
    private readonly providers: LlmProviderRegistry,
  ) {}

  /** 多 LLM 效果评估：当前可用 provider 清单（工作台对比 UI 展示） */
  @Post('providers')
  listProviders() {
    return { ok: true, providers: this.providers.list() };
  }

  /**
   * 多 LLM 效果评估：同一需求跑多家 provider，返回各自页面配置 + 自检评分（JSON 非流式）。
   * body: { tenantId, userId, projectId?, sessionId, input, workspaceDir, providers?: ['doubao','kimi'] }
   */
  @Post('compare')
  async compare(@Body() body: AgentChatParams & { providers?: string[] }) {
    const r = await this.agent.compare(body);
    return { ok: r.ok, providers: this.providers.list(), results: r.results };
  }

  @Post('chat')
  async chat(@Body() body: AgentChatParams, @Res() res: any): Promise<void> {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    try {
      for await (const chunk of this.agent.chat(body)) {
        res.write(`data: ${JSON.stringify(chunk)}\n\n`);
      }
    } catch (e) {
      const msg = (e as Error).message ?? String(e);
      res.write(`data: ${JSON.stringify({ type: 'error', content: msg })}\n\n`);
    } finally {
      res.end();
    }
  }
}
