import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { HrService } from './hr.service';
import { HrSnapshotService } from './hr-snapshot.service';

/**
 * 智慧 HR 取数接口
 *
 * 一页一个接口（/api/hr/page/<pageKey>），返回该页所有区域的取数结果（m1..m8），
 * 前端每个模块用 options.dataPath 指到自己那一块。
 *
 * 为什么不做"一区一接口"：一页 8 区就是 8 次轮询，大屏上 6 页同时开就是 48 条长连接；
 * 一页一次能保证同一帧里的数字互相对得上（在册人数、部门合计、占比加起来必须等）。
 * 拿不到的区域返回 404，不返回"随便给点数据"，免得又要靠肉眼判断哪块是假的。
 */
@Controller('hr')
export class HrController {
  constructor(
    private readonly hr: HrService,
    private readonly snap: HrSnapshotService,
  ) {}

  @Get('page/:key')
  page(@Param('key') key: string) {
    const data = this.hr.page(key);
    if (!data) throw new NotFoundException(`HR 页面不存在：${key}（可用 home / org / attendance / recruit / training / risk）`);
    return data;
  }

  /**
   * 日快照序列（默认 30 天，最多 90 天）
   *
   * 单独一个接口而不是塞进 page/*：趋势是"跨页共用"的数据，
   * 组织页要看缺口、考勤页要看在册、将来预警页要看风险，各挂各的会算出三个口径。
   */
  @Get('snapshot')
  snapshot(@Query('days') days?: string, @Query('deptId') deptId?: string) {
    const n = Number(days ?? 30);
    const rows = this.snap.range(Number.isFinite(n) ? n : 30, deptId || '');
    return {
      days: rows.map((r) => r.day),
      onDuty: rows.map((r) => r.onDuty),
      plan: rows.map((r) => r.plan),
      gap: rows.map((r) => r.gap),
      achieve: rows.map((r) => r.achieve),
      hires: rows.map((r) => r.hires),
      leaves: rows.map((r) => r.leaves),
      riskHigh: rows.map((r) => r.riskHigh),
      attendRate: rows.map((r) => r.attendRate),
      planSrc: 'current',
    };
  }
}
