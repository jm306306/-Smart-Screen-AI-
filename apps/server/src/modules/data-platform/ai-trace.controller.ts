import { Body, Controller, Get, Param, Post, Query, UseFilters } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AiTraceService, type TraceInput } from './ai-trace.service';
import { V1ExceptionFilter } from './data-platform.filter';

/** 强化样本五元组沉淀与评审（§28.3） */
@Controller('v1/ai/traces')
@UseFilters(V1ExceptionFilter)
export class AiTraceController {
  constructor(private readonly traces: AiTraceService) {}

  private ok<T>(data: T) {
    return { code: 0, message: 'ok', requestId: randomUUID(), data };
  }

  @Post()
  record(@Body() body: TraceInput & { tenantId?: string }) {
    return this.ok(this.traces.record(body, body.tenantId));
  }

  @Get()
  list(@Query() q: Record<string, string>) {
    return this.ok(this.traces.list(q.tenantId, q.kind || undefined, Number(q.limit)));
  }

  @Post(':id/review')
  review(
    @Param('id') id: string,
    @Body() body: { humanResult?: string | null; status: string; tenantId?: string },
  ) {
    return this.ok(this.traces.review(id, body.humanResult ?? null, body.status, body.tenantId));
  }
}
