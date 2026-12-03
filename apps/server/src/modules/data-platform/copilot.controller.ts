import { Body, Controller, Get, Post, Query, UseFilters } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CopilotService } from './copilot.service';
import { V1ExceptionFilter } from './data-platform.filter';

/** 页面问答最小闭环：问题 → 语义解析 → 统一指标口径 → 带口径卡的回答 */
@Controller('v1/copilot')
@UseFilters(V1ExceptionFilter)
export class CopilotController {
  constructor(private readonly copilot: CopilotService) {}

  private ok<T>(data: T) {
    return { code: 0, message: 'ok', requestId: randomUUID(), data };
  }

  @Post('query')
  ask(@Body() body: { question: string; tenantId?: string; projectId?: string; pageId?: string }) {
    const result = this.copilot.ask(body.question, body.tenantId, body.projectId, body.pageId);
    return this.ok({ ...result, question: body.question });
  }

  @Get('query')
  askGet(@Query() q: Record<string, string>) {
    const result = this.copilot.ask(q.q ?? q.question ?? '', q.tenantId, q.projectId, q.pageId);
    return this.ok({ ...result, question: q.q ?? q.question ?? '' });
  }
}
