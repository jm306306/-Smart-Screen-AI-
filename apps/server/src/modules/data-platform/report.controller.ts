import { BadRequestException, Controller, Get, Query, Res, UseFilters } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ReportService, type ExportFormat, type ReportType } from './report.service';
import type { BinaryFormat } from './report-export';
import { parseTimeInput } from './db/time.util';
import { V1ExceptionFilter } from './data-platform.filter';

/** 仅用到设置响应头与写文件流，避免为服务端补 express 类型依赖 */
interface FileResponse {
  setHeader(name: string, value: string): void;
  end(chunk: Buffer): void;
}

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

  @Get('review')
  review(@Query() q: Record<string, string>) {
    const { from, to } = this.range(q);
    return this.ok(this.reports.review(q.tenantId, q.siteId || undefined, from, to));
  }

  @Get('topic')
  topic(@Query() q: Record<string, string>) {
    const { from, to } = this.range(q);
    return this.ok(this.reports.topic(q.tenantId, q.siteId || undefined, from, to));
  }

  @Get('export')
  export(@Query() q: Record<string, string>) {
    const type = (q.type ?? 'today') as ReportType;
    const format = (q.format ?? 'markdown') as ExportFormat;
    const { from, to } = this.range(q);
    return this.ok(this.reports.export(type, format, q.tenantId, q.siteId || undefined, from, to));
  }

  /**
   * 二进制产物下载（PDF / Word / Excel）：直接返回文件流，便于浏览器一键下载。
   * 中文文件名走 RFC 5987 filename*，同时给 ASCII 回退名。
   */
  @Get('download')
  async download(@Query() q: Record<string, string>, @Res() res: FileResponse) {
    const type = (q.type ?? 'today') as ReportType;
    const format = (q.format ?? 'pdf') as BinaryFormat;
    const { from, to } = this.range(q);
    try {
      const file = await this.reports.download(format, type, q.tenantId, q.siteId || undefined, from, to);
      res.setHeader('Content-Type', file.mime);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${file.fileName}"; filename*=UTF-8''${encodeURIComponent(file.displayName)}`,
      );
      res.setHeader('X-Report-Id', file.meta.reportId);
      res.setHeader('Content-Length', String(file.buffer.length));
      res.end(file.buffer);
    } catch (e) {
      const message = (e as Error).message ?? '产物生成失败';
      if (/PDF_FONT_UNAVAILABLE/.test(message)) {
        throw new BadRequestException(message.replace('PDF_FONT_UNAVAILABLE：', ''));
      }
      throw e;
    }
  }
}
