import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ReportService, type ExportFormat, type ReportType } from './report.service';
import { parseTimeInput } from './db/time.util';
import { V1ExceptionFilter } from './data-platform.filter';

/** AI 报告生成（§27）：今日统计 / 生产日报 / 多格式导出；可选 from/to 指定统计窗口 */
@Controller('v1/reports')
@UseFilters(V1ExceptionFilter)
export class ReportController {
  constructor(private readonly reports: ReportService) {}

  private ok<T>(data: T) {
    return { code: 0, message: 'ok', requestId: randomUUID(), data };
  }

  private range(q: Record<string, string>) {
    const from = q.from ? parseTimeInput(q.from, new Date()) : undefined;
    const to = q.to ? parseTimeInput(q.to, new Date()) : undefined;
    return { from, to };
  }

  @Get('today')
  today(@Query() q: Record<string, string>) {
    const { from, to } = this.range(q);
    return this.ok(this.reports.today(q.tenantId, q.siteId || undefined, from, to));
  }

  @Get('daily')
  daily(@Query() q: Record<string, string>) {
    const { from, to } = this.range(q);
    return this.ok(this.reports.daily(q.tenantId, q.siteId || undefined, from, to));
  }

  @Get('export')
  export(@Query() q: Record<string, string>) {
    const type = (q.type ?? 'today') as ReportType;
    const format = (q.format ?? 'markdown') as ExportFormat;
    const { from, to } = this.range(q);
    return this.ok(this.reports.export(type, format, q.tenantId, q.siteId || undefined, from, to));
  }
}
