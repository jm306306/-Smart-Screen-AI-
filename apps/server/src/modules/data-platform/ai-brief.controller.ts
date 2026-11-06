import { Controller, Get, Query, UseFilters } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from './db/database.service';
import { startOfTodayLocal, toDbTime, toLocalIso } from './db/time.util';
import { V1ExceptionFilter } from './data-platform.filter';
import { StatsService } from './stats/stats.service';

/** 大屏播报卡：只读、无输入，一句话讲清今天发生了什么 */
@Controller('v1/ai')
@UseFilters(V1ExceptionFilter)
export class AiBriefController {
  constructor(private readonly db: DatabaseService, private readonly stats: StatsService) {}

  @Get('brief')
  brief(@Query('tenantId') tenantId = 'local-bjgd') {
    const from = startOfTodayLocal();
    const to = new Date();
    const filter = { tenantId, from, to };

    const summary = this.stats.summary(['alarm_count', 'alarm_l1', 'alarm_total'], filter);
    const occurred = summary.values.find((v) => v.key === 'alarm_count')?.value ?? 0;
    const l1 = summary.values.find((v) => v.key === 'alarm_l1')?.value ?? 0;
    const open = summary.values.find((v) => v.key === 'alarm_total')?.value ?? 0;

    const groups = this.db.all<{ id: string; rule: string | null; member_count: number; start_time: string | null; end_time: string | null }>(
      `SELECT id, rule, member_count, start_time, end_time FROM event_group WHERE tenant_id = ? ORDER BY start_time DESC LIMIT 3`,
      tenantId,
    );
    const groupedMembers = groups.reduce((s, g) => s + (g.member_count ?? 0), 0);
    const ratio = groupedMembers ? Number((1 - groups.length / groupedMembers).toFixed(3)) : 0;

    const top = this.db.all<{ id: string; title: string | null; level: string; occur_time: string; site_id: string }>(
      `SELECT e.id, e.title, e.level, e.occur_time, e.site_id FROM event e
       WHERE e.tenant_id = ? AND e.event_type = 'alarm' AND e.level = 'L1'
         AND e.status NOT IN ('closed','false_positive')
       ORDER BY e.occur_time DESC LIMIT 3`,
      tenantId,
    );
    const siteName = new Map(
      this.db.all<{ id: string; name: string }>('SELECT id, name FROM site WHERE tenant_id = ?', tenantId)
        .map((s) => [s.id, s.name]),
    );

    const items: Array<{ type: string; text: string }> = [];
    if (l1) items.push({ type: 'level1', text: `当前 ${l1} 条一级报警未关闭，优先处置` });
    if (groups.length) items.push({ type: 'denoise', text: `${groups.length} 个事件组聚合 ${groupedMembers} 条报警，降噪 ${(ratio * 100).toFixed(1)}%` });
    if (occurred > open) items.push({ type: 'closed', text: `今日已关闭 ${occurred - open} 条，剩余 ${open} 条处理中` });
    if (!items.length) items.push({ type: 'calm', text: '今日无新增报警，运行平稳' });

    const headline = `今日新增报警 ${occurred} 条，一级 ${l1} 条，当前未关闭 ${open} 条。`;

    return {
      code: 0,
      message: 'ok',
      requestId: randomUUID(),
      data: {
        headline,
        items,
        stats: { occurred, l1, open, groups: groups.length, groupedMembers, denoiseRatio: ratio },
        topAlarms: top.map((t) => ({
          id: t.id,
          title: t.title,
          level: t.level,
          site: siteName.get(t.site_id) ?? t.site_id,
          occurTime: toLocalIso(t.occur_time),
        })),
        card: summary.card,
        range: { from: toLocalIso(toDbTime(from)), to: toLocalIso(toDbTime(to)) },
        generatedAt: toLocalIso(toDbTime(to)),
      },
    };
  }
}
