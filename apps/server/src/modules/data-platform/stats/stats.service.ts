import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../db/database.service';
import { startOfTodayLocal, toDbTime, toLocalIso } from '../db/time.util';
import { EVENT_METRICS, METRICS, type MetricDef } from './metric-registry';

export interface StatsFilter {
  tenantId?: string;
  siteId?: string;
  assetId?: string;
  level?: string;
  from: Date;
  to: Date;
}

export interface MetricValue {
  key: string;
  label: string;
  value: number;
  unit: string;
  definition: string;
}

export interface MetricCard {
  metrics: string[];
  definition: string;
  range: string;
  sources: string[];
  hits: number;
  generatedAt: string;
}

const DEFAULT_TENANT = 'local-bjgd';

@Injectable()
export class StatsService {
  constructor(private readonly db: DatabaseService) {}

  catalog() {
    return Object.values(METRICS).map((m) => ({
      key: m.key,
      label: m.label,
      unit: m.unit,
      definition: m.definition,
      dims: m.dims,
    }));
  }

  summary(keys: string[], f: StatsFilter) {
    const defs = this.resolveDefs(keys);
    const values: MetricValue[] = defs.map((d) => ({
      key: d.key,
      label: d.label,
      value: this.metricValue(d.key, f),
      unit: d.unit,
      definition: d.definition,
    }));

    const sources = Array.from(new Set(defs.flatMap((d) => d.sources)));
    let hits = 0;
    if (sources.includes('event')) hits += this.countEvents(f);
    if (sources.includes('asset')) hits += this.countAssets(f);
    if (sources.includes('site')) hits += this.countSites(f);

    return {
      range: this.rangeOf(f),
      values,
      card: this.card(defs, f, sources, hits),
    };
  }

  series(metric: string, interval: 'hour' | 'day', splitBy: string | undefined, f: StatsFilter) {
    this.assertEventMetric(metric);
    const bucket =
      interval === 'hour'
        ? "strftime('%Y-%m-%dT%H:00:00', occur_time)"
        : "strftime('%Y-%m-%dT00:00:00', occur_time)";

    const splitExpr = splitBy === 'level' ? 'level' : splitBy === 'site' ? 'site_id' : null;
    if (splitBy && !splitExpr) throw new BadRequestException(`splitBy 仅支持 level / site`);

    const { sql, params } = this.eventWhere(f, [this.metricCondition(metric)]);
    const rows = this.db.all<{ ts: string; name: string; value: number }>(
      `SELECT ${bucket} AS ts, ${splitExpr ? `${splitExpr} AS name` : `'${metric}' AS name`},
              COUNT(*) AS value
       FROM event
       WHERE ${sql}
       GROUP BY ts, name
       ORDER BY ts`,
      ...params,
    );

    const names = Array.from(new Set(rows.map((r) => r.name)));
    const seriesData = names.map((name) => ({
      name: this.seriesName(name, splitBy),
      points: rows
        .filter((r) => r.name === name)
        .map((r) => ({ ts: toLocalIso(r.ts.replace('T', ' ')), value: Number(r.value) })),
    }));

    return {
      range: this.rangeOf(f),
      interval,
      splitBy: splitBy ?? null,
      series: seriesData,
      card: this.card([METRICS[metric]], f, ['event'], this.countEvents(f)),
    };
  }

  breakdown(metric: string, dim: string, f: StatsFilter, limit = 10) {
    this.assertEventMetric(metric);
    const dims: Record<string, { expr: string; join: string; joinKey: string }> = {
      site: { expr: 'site_id', join: 'site', joinKey: 'id' },
      asset: { expr: 'asset_id', join: 'asset', joinKey: 'id' },
      level: { expr: 'level', join: '', joinKey: '' },
      type: { expr: 'type_code', join: '', joinKey: '' },
      status: { expr: 'status', join: '', joinKey: '' },
    };
    const d = dims[dim];
    if (!d) throw new BadRequestException(`dim 仅支持 ${Object.keys(dims).join(' / ')}`);

    const { sql, params } = this.eventWhere(f, [this.metricCondition(metric)]);
    const joinSql = d.join
      ? `LEFT JOIN ${d.join} n ON n.${d.joinKey} = g.key`
      : '';
    const nameSql = d.join ? 'COALESCE(n.name, g.key)' : 'g.key';

    const rows = this.db.all<{ key: string; name: string; value: number }>(
      `SELECT g.key AS key, ${nameSql} AS name, g.value AS value
       FROM (SELECT ${d.expr} AS key, COUNT(*) AS value FROM event WHERE ${sql} GROUP BY key) g
       ${joinSql}
       ORDER BY g.value DESC
       LIMIT ?`,
      ...params,
      limit,
    );

    const total = rows.reduce((s, r) => s + Number(r.value), 0);
    const items = rows.map((r) => ({
      key: r.key,
      name: r.name,
      value: Number(r.value),
      ratio: total ? Number((Number(r.value) / total).toFixed(4)) : 0,
    }));

    return {
      range: this.rangeOf(f),
      dim,
      items,
      total,
      card: this.card([METRICS[metric]], f, ['event'], this.countEvents(f)),
    };
  }


  /** 面板视图：一次返回 日/周/月 三档汇总 + 等级构成，供报警大屏单个区域直接渲染 */
  alarmPanel(tenantId = 'local-bjgd', siteId?: string) {
    const now = new Date();
    const levelText: Record<string, string> = { L1: '一级', L2: '二级', L3: '三级', L4: '四级' };
    const windows: Array<[string, Date, string]> = [
      ['day', startOfTodayLocal(), '今日'],
      ['week', new Date(now.getTime() - 7 * 24 * 3600 * 1000), '近 7 天'],
      ['month', new Date(now.getTime() - 30 * 24 * 3600 * 1000), '近 30 天'],
    ];

    const out: Record<string, unknown> = {};
    for (const [key, from, label] of windows) {
      const filter: StatsFilter = { tenantId, from, to: now, ...(siteId ? { siteId } : {}) };
      const summary = this.summary(['alarm_count', 'alarm_active'], filter);
      const total = summary.values.find((v) => v.key === 'alarm_count')?.value ?? 0;
      const pending = summary.values.find((v) => v.key === 'alarm_active')?.value ?? 0;
      const byLevel = this.breakdown('alarm_count', 'level', filter, 4);
      out[key] = {
        label,
        range: { from: toLocalIso(toDbTime(from)), to: toLocalIso(toDbTime(now)) },
        summary: { total, pending, confirmed: Math.max(0, total - pending) },
        details: byLevel.items
          .filter((i) => i.value > 0)
          .map((i) => ({ name: levelText[i.key] ?? i.key, count: i.value, percent: `${(i.ratio * 100).toFixed(1)}%` })),
        categories: (() => {
          const byType = this.breakdown('alarm_count', 'type', filter, 20);
          const activeByType = new Map(this.breakdown('alarm_active', 'type', filter, 20).items.map((i) => [i.key, i.value]));
          const typeText: Record<string, string> = {
            FLOW_LOW: '流量低', TEMP_HIGH: '温度高', COMM_FAIL: '通信中断', DOOR_OPEN: '门禁异常',
            PRESSURE_HIGH: '压力高', PRESSURE_LOW: '压力低', H2S_HIGH: '硫化氢超标',
            VIBRATION_HIGH: '振动高', ESD_TRIP: 'ESD 触发', LEAK_SUSPECT: '泄漏疑似',
          };
          return byType.items.map((i) => ({ id: i.key, name: typeText[i.key] ?? i.name, val1: i.value, val2: activeByType.get(i.key) ?? 0 }));
        })(),
        card: summary.card,
      };
    }
    return out;
  }

  /** 排行视图：按站点聚合，返回 日/月/年 三档，供报警排名柱状图直接渲染 */
  alarmRanking(tenantId = 'local-bjgd', siteId?: string, limit = 8) {
    const now = new Date();
    const windows: Array<[string, Date]> = [
      ['day', startOfTodayLocal()],
      ['week', new Date(now.getTime() - 7 * 24 * 3600 * 1000)],
      ['month', new Date(now.getTime() - 30 * 24 * 3600 * 1000)],
      ['year', new Date(now.getTime() - 365 * 24 * 3600 * 1000)],
    ];
    const out: Record<string, unknown> = {};
    for (const [key, from] of windows) {
      const f: StatsFilter = { tenantId, from, to: now, ...(siteId ? { siteId } : {}) };
      const b = this.breakdown('alarm_count', 'site', f, limit);
      out[key] = {
        xAxis: b.items.map((i) => i.name),
        series: [{ name: '报警数量', data: b.items.map((i) => i.value) }],
        total: b.total,
        range: b.range,
      };
    }
    return out;
  }

  // ---- 内部实现 ----

  private resolveDefs(keys: string[]): MetricDef[] {
    if (!keys.length) throw new BadRequestException('metrics 不能为空');
    if (keys.length > 12) throw new BadRequestException('一次最多查询 12 个指标');
    const invalid = keys.filter((k) => !METRICS[k]);
    if (invalid.length) {
      throw new BadRequestException(`未知指标：${invalid.join(', ')}；可用：${Object.keys(METRICS).join(', ')}`);
    }
    return keys.map((k) => METRICS[k]);
  }

  private metricValue(key: string, f: StatsFilter): number {
    if (key === 'device_total') return this.countAssets(f);
    if (key === 'site_total') return this.countSites(f);
    if (key === 'device_online_rate') {
      const total = this.countAssets(f);
      if (!total) return 0;
      const online = this.db.get<{ c: number }>(
        `SELECT COUNT(*) AS c FROM asset WHERE tenant_id = ? AND status = 'online' ${f.siteId ? 'AND site_id = ?' : ''}`,
        ...(f.siteId ? [this.tenant(f.tenantId), f.siteId] : [this.tenant(f.tenantId)]),
      );
      return Number((((online?.c ?? 0) / total) * 100).toFixed(1));
    }
    if (key === 'ack_avg_minutes') {
      const { sql, params } = this.eventWhere(f, ['ack_time IS NOT NULL']);
      const row = this.db.get<{ v: number | null }>(
        `SELECT AVG((julianday(ack_time) - julianday(occur_time)) * 1440) AS v FROM event WHERE ${sql}`,
        ...params,
      );
      return Number((row?.v ?? 0).toFixed(1));
    }
    const { sql, params } = this.eventWhere(f, [this.metricCondition(key)]);
    const row = this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM event WHERE ${sql}`, ...params);
    return Number(row?.c ?? 0);
  }

  private metricCondition(metric: string): string {
    switch (metric) {
      case 'alarm_total':
        return "event_type = 'alarm' AND status NOT IN ('closed','false_positive')";
      case 'alarm_l1':
        return "event_type = 'alarm' AND level = 'L1' AND status NOT IN ('closed','false_positive')";
      case 'alarm_active':
        return "event_type = 'alarm' AND status = 'active'";
      case 'alarm_count':
        return "event_type = 'alarm'";
      default:
        throw new BadRequestException(`指标 ${metric} 不支持事件维度查询`);
    }
  }

  private eventWhere(f: StatsFilter, extra: string[] = []): { sql: string; params: unknown[] } {
    const parts: string[] = ['tenant_id = ?'];
    const params: unknown[] = [this.tenant(f.tenantId)];

    if (f.siteId) {
      parts.push('site_id = ?');
      params.push(f.siteId);
    }
    if (f.assetId) {
      parts.push('asset_id = ?');
      params.push(f.assetId);
    }
    if (f.level) {
      parts.push('level = ?');
      params.push(f.level);
    }
    parts.push('occur_time >= ?', 'occur_time <= ?');
    params.push(toDbTime(f.from), toDbTime(f.to));

    for (const e of extra) parts.push(e);
    return { sql: parts.join(' AND '), params };
  }

  private countEvents(f: StatsFilter): number {
    const { sql, params } = this.eventWhere(f);
    return Number(this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM event WHERE ${sql}`, ...params)?.c ?? 0);
  }

  private countAssets(f: StatsFilter): number {
    const params: unknown[] = [this.tenant(f.tenantId)];
    let sql = 'SELECT COUNT(*) AS c FROM asset WHERE tenant_id = ?';
    if (f.siteId) {
      sql += ' AND site_id = ?';
      params.push(f.siteId);
    }
    return Number(this.db.get<{ c: number }>(sql, ...params)?.c ?? 0);
  }

  private countSites(f: StatsFilter): number {
    const params: unknown[] = [this.tenant(f.tenantId)];
    let sql = 'SELECT COUNT(*) AS c FROM site WHERE tenant_id = ?';
    if (f.siteId) {
      sql += ' AND id = ?';
      params.push(f.siteId);
    }
    return Number(this.db.get<{ c: number }>(sql, ...params)?.c ?? 0);
  }

  private assertEventMetric(metric: string): void {
    if (!EVENT_METRICS.has(metric)) {
      throw new BadRequestException(`series / breakdown 仅支持事件类指标：${Array.from(EVENT_METRICS).join(', ')}`);
    }
  }

  private seriesName(name: string, splitBy?: string): string {
    if (splitBy === 'level') return name;
    if (splitBy === 'site') {
      const site = this.db.get<{ name: string }>('SELECT name FROM site WHERE id = ?', name);
      return site?.name ?? name;
    }
    return METRICS[name]?.label ?? name;
  }

  private card(defs: MetricDef[], f: StatsFilter, sources: string[], hits: number): MetricCard {
    return {
      metrics: defs.map((d) => d.key),
      definition: defs.map((d) => `${d.key}=${d.definition}`).join('；'),
      range: this.rangeText(f),
      sources,
      hits,
      generatedAt: toLocalIso(toDbTime(new Date())) as string,
    };
  }

  private rangeOf(f: StatsFilter): { from: string; to: string } {
    return { from: toLocalIso(toDbTime(f.from)) as string, to: toLocalIso(toDbTime(f.to)) as string };
  }

  private rangeText(f: StatsFilter): string {
    const r = this.rangeOf(f);
    return `${r.from} ~ ${r.to}`;
  }

  private tenant(id?: string): string {
    return id ?? DEFAULT_TENANT;
  }
}
