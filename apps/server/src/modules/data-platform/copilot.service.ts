import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from './db/database.service';
import { startOfTodayLocal, toDbTime, toLocalIso } from './db/time.util';
import { StatsService, type StatsFilter } from './stats/stats.service';
import { StudioCopilotService } from './studio-copilot.service';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const LEVEL_MAP: Record<string, string> = {
  '一级': 'L1', '1级': 'L1', L1: 'L1', l1: 'L1',
  '二级': 'L2', '2级': 'L2', L2: 'L2', l2: 'L2',
  '三级': 'L3', '3级': 'L3', L3: 'L3', l3: 'L3',
  '四级': 'L4', '4级': 'L4', L4: 'L4', l4: 'L4',
};

@Injectable()
export class CopilotService {
  constructor(
    private readonly db: DatabaseService,
    private readonly stats: StatsService,
    private readonly studioCopilot: StudioCopilotService,
  ) {}

  /**
   * 语义层最小闭环：先把问题解析成 指标 + 维度 + 时间范围，再走统一 /stats。
   * 模型不拼 SQL；这里同样不拼，只做意图映射。
   */
  ask(question: string, tenantId = 'local-bjgd', projectId?: string, pageId?: string) {
    if (!question?.trim()) throw new BadRequestException('question 不能为空');
    const q = question.trim();
    if (projectId) {
      const studio = this.studioCopilot.ask(q, projectId, pageId, tenantId);
      if (studio) return studio;
    }

    const level = this.parseLevel(q);
    const { from, to, label: timeLabel } = this.parseTime(q);
    const site = this.parseSite(q, tenantId);
    const filter: StatsFilter = { tenantId, from, to, ...(level ? { level } : {}), ...(site ? { siteId: site.id } : {}) };

    if (/在线率|在线设备/.test(q)) {
      return this.deviceAnswer('device_online_rate', filter, timeLabel, site);
    }
    if (/设备总数|多少台设备|设备数量/.test(q)) {
      return this.deviceAnswer('device_total', filter, timeLabel, site);
    }

    const summary = this.stats.summary(['alarm_count', 'alarm_total'], filter);
    const occurred = summary.values.find((v) => v.key === 'alarm_count')?.value ?? 0;
    const open = summary.values.find((v) => v.key === 'alarm_total')?.value ?? 0;
    const breakdown = this.stats.breakdown('alarm_count', 'site', filter, 5);

    const scope = site ? site.name : '全部站点';
    const levelText = level ? `${({ L1: '一级', L2: '二级', L3: '三级', L4: '四级' } as Record<string, string>)[level]}` : '';
    const answer = occurred
      ? `有。${timeLabel}，${scope}共发生 ${occurred} 条${levelText}报警，其中当前未关闭 ${open} 条。`
      : `没有。${timeLabel}，${scope}未发生${levelText}报警。`;

    return {
      question: q,
      answer,
      intent: { metric: 'alarm_count', level: level ?? null, siteId: site?.id ?? null, from: toLocalIso(toDbTime(from)), to: toLocalIso(toDbTime(to)) },
      numbers: { occurred, open },
      breakdown: breakdown.items.slice(0, 5),
      card: summary.card,
      suggestions: occurred
        ? ['看这几条的明细', '按设备看分布', '让 AI 研判并给出处置建议']
        : ['看近 7 天趋势', '换一个站点再问'],
    };
  }

  private deviceAnswer(metric: string, filter: StatsFilter, timeLabel: string, site: { id: string; name: string } | null) {
    const summary = this.stats.summary([metric], filter);
    const v = summary.values[0];
    const scope = site ? site.name : '全部站点';
    return {
      question: '',
      answer: `${timeLabel}，${scope}${v.label}为 ${v.value} ${v.unit}。`,
      intent: { metric, level: null, siteId: site?.id ?? null },
      numbers: { value: v.value, unit: v.unit },
      breakdown: [],
      card: summary.card,
      suggestions: ['看设备清单', '看离线设备明细'],
    };
  }

  private parseLevel(q: string): string | undefined {
    for (const [k, v] of Object.entries(LEVEL_MAP)) {
      if (q.includes(k)) return v;
    }
    return undefined;
  }

  private parseTime(q: string): { from: Date; to: Date; label: string } {
    const now = new Date();
    const today = startOfTodayLocal();
    if (/昨天/.test(q)) {
      return { from: new Date(today.getTime() - DAY), to: today, label: '昨天' };
    }
    if (/近7天|近七天|最近一周|本周/.test(q)) {
      return { from: new Date(now.getTime() - 7 * DAY), to: now, label: '近 7 天' };
    }
    if (/近30天|最近一个月/.test(q)) {
      return { from: new Date(now.getTime() - 30 * DAY), to: now, label: '近 30 天' };
    }
    if (/本月/.test(q)) {
      const d = new Date(now);
      return { from: new Date(d.getFullYear(), d.getMonth(), 1), to: now, label: '本月' };
    }
    return { from: today, to: now, label: `今天（${this.hhmm(today)} 至 ${this.hhmm(now)}）` };
  }

  private parseSite(q: string, tenantId: string): { id: string; name: string } | null {
    const sites = this.db.all<{ id: string; name: string }>(
      'SELECT id, name FROM site WHERE tenant_id = ?',
      tenantId,
    );
    return sites.find((s) => q.includes(s.name)) ?? null;
  }

  private hhmm(d: Date): string {
    return d.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Shanghai' });
  }
}
