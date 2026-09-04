import { Controller, Post, Body, Res } from '@nestjs/common';
import { AgentService, AgentChatParams } from './agent.service';

/**
 * Agent HTTP 入口（POST + SSE 流式）
 * POST /api/agent/chat
 * body: { tenantId, userId, projectId?, sessionId, input, workspaceDir }
 */
@Controller('agent')
export class AgentController {
  constructor(private readonly agent: AgentService) {}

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
