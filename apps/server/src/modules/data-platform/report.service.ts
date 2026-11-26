import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from './db/database.service';
import { startOfTodayLocal, toDbTime, toLocalIso } from './db/time.util';
import { StatsService, type StatsFilter } from './stats/stats.service';
import { MIME, fileNameOf, renderBinary, type BinaryFormat, type ReportModel } from './report-export';
import type { ReportChart } from './report-chart';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const LEVEL_TEXT: Record<string, string> = { L1: '一级', L2: '二级', L3: '三级', L4: '四级' };
const STATUS_TEXT: Record<string, string> = {
  active: '未确认', ack: '已确认', closed: '已关闭', shelved: '已搁置', false_positive: '误报',
};
const TYPE_TEXT: Record<string, string> = {
  FLOW_LOW: '流量低', TEMP_HIGH: '温度高', COMM_FAIL: '通信中断', DOOR_OPEN: '门禁异常',
  PRESSURE_HIGH: '压力高', PRESSURE_LOW: '压力低', H2S_HIGH: '硫化氢超标',
  VIBRATION_HIGH: '振动高', ESD_TRIP: 'ESD 触发', LEAK_SUSPECT: '泄漏疑似',
};

export type ReportType = 'today' | 'daily' | 'review' | 'topic';
const REPORT_TYPES: ReportType[] = ['today', 'daily', 'review', 'topic'];
function assertReportType(type: string): ReportType {
  if (!REPORT_TYPES.includes(type as ReportType)) throw new BadRequestException('type 仅支持 today / daily / review / topic');
  return type as ReportType;
}
export type ExportFormat = 'markdown' | 'csv';

export interface OpenItem {
  id: string;
  /** 原始 ISO（+08:00），供需要精确解析的调用方使用 */
  occurTime: string | null;
  /** 展示用「YYYY-MM-DD HH:mm」，报告表格统一用它，避免折行 */
  occurTimeText: string;
  site: string;
  asset: string;
  typeName: string;
  level: string;
  levelText: string;
  status: string;
  statusText: string;
  title: string | null;
}

/**
 * AI 报告生成（§27）：先由语义层取数填结构化块，再确定性成文。
 * 模型只参与后续润色建议；本服务不拼 SQL 取业务数字，所有指标走 StatsService 口径卡。
 */
@Injectable()
export class ReportService {
  constructor(private readonly db: DatabaseService, private readonly stats: StatsService) {}

  today(tenantId = 'local-bjgd', siteId?: string, from?: Date, to?: Date) {
    return this.build('today', tenantId, siteId, from, to);
  }

  daily(tenantId = 'local-bjgd', siteId?: string, from?: Date, to?: Date) {
    return this.build('daily', tenantId, siteId, from, to);
  }

  /** 处置复盘：关注意闭合、误报结构、处置时长分布与长尾积压 */
  review(tenantId = 'local-bjgd', siteId?: string, from?: Date, to?: Date) {
    return this.buildReview(tenantId, siteId, from, to);
  }

  /** 专题分析：自动选窗口内发生量最高的报警类型做纵深分析 */
  topic(tenantId = 'local-bjgd', siteId?: string, from?: Date, to?: Date) {
    return this.buildTopic(tenantId, siteId, from, to);
  }

  export(type: ReportType, format: ExportFormat, tenantId = 'local-bjgd', siteId?: string, from?: Date, to?: Date) {
    const t = assertReportType(type);
    if (format !== 'markdown' && format !== 'csv') {
      throw new BadRequestException('format 仅支持 markdown / csv；PDF / Word / Excel 请使用 GET /v1/reports/download');
    }
    const report = (t === 'today' || t === 'daily')
      ? this.build(t, tenantId, siteId, from, to)
      : t === 'review'
        ? this.buildReview(tenantId, siteId, from, to)
        : this.buildTopic(tenantId, siteId, from, to);
    return {
      meta: report.meta,
      format,
      fileName: `${t}-${report.meta.range.from.slice(0, 10)}.${format}`,
      content: format === 'csv' ? report.formats.csv : report.formats.markdown,
    };
  }

  /** 二进制产物（PDF / Word / Excel）：与 markdown / csv 同源同口径，仅换渲染器 */
  async download(format: BinaryFormat, type: ReportType, tenantId = 'local-bjgd', siteId?: string, from?: Date, to?: Date) {
    const t = assertReportType(type);
    if (format !== 'xlsx' && format !== 'docx' && format !== 'pdf') {
      throw new BadRequestException('format 仅支持 xlsx / docx / pdf；markdown / csv 请使用 GET /v1/reports/export');
    }
    const report = (t === 'today' || t === 'daily')
      ? this.build(t, tenantId, siteId, from, to)
      : t === 'review'
        ? this.buildReview(tenantId, siteId, from, to)
        : this.buildTopic(tenantId, siteId, from, to);
    const buffer = await renderBinary(report as unknown as ReportModel, format);
    const names = fileNameOf(t, format, report.meta.range.from.slice(0, 10));
    return { buffer, mime: MIME[format], fileName: names.ascii, displayName: names.display, meta: report.meta };
  }

  // ---- 组装 ----

  private build(type: ReportType, tenantId: string, siteId?: string, from?: Date, to?: Date) {
    const now = to ?? new Date();
    const start = from ?? startOfTodayLocal();
    const filter: StatsFilter = { tenantId, from: start, to: now, ...(siteId ? { siteId } : {}) };

    const summary = this.stats.summary(
      ['alarm_count', 'alarm_total', 'alarm_l1', 'alarm_active', 'ack_avg_minutes'],
      filter,
    );
    const val = (key: string) => summary.values.find((v) => v.key === key)?.value ?? 0;
    const occurred = val('alarm_count');
    const open = val('alarm_total');
    const l1 = val('alarm_l1');
    const pending = val('alarm_active');
    const ackAvg = val('ack_avg_minutes');
    const closed = Math.max(0, occurred - open);

    const yesterday = this.countYesterday(tenantId, siteId);
    const deltaRatio = yesterday ? Number((((occurred - yesterday) / yesterday) * 100).toFixed(1)) : null;

    const bySite = this.stats.breakdown('alarm_count', 'site', filter, 10).items;
    const byLevel = this.stats.breakdown('alarm_count', 'level', filter, 4).items.map((i) => ({
      ...i,
      name: LEVEL_TEXT[i.key] ?? i.name,
    }));
    const typeRows = this.typeBreakdown(filter);
    const openItems = this.openItems(tenantId, 10, siteId, start, now);

    const risks = this.risks(l1, pending, typeRows);
    const suggestions = this.suggestions(openItems, typeRows);

    const kpi = { occurred, open, l1, pending, closed, ackAvgMinutes: ackAvg, yesterdayOccurred: yesterday, deltaRatio };
    const tables = this.tables(bySite, byLevel, typeRows, openItems);
    const sections = this.sections(type, kpi, bySite, typeRows, risks, suggestions);
    const charts = this.charts(byLevel, bySite, typeRows, start, now, filter);

    return this.compose({ type, tenantId, siteId, start, now }, {
      kpi,
      bySite,
      byLevel,
      byType: typeRows,
      openItems,
      risks,
      suggestions,
      sections,
      tables,
      charts,
      card: summary.card,
    });
  }

  /**
   * 统一收口：四类报告（今日统计 / 生产日报 / 处置复盘 / 专题分析）共用
   * 同一套 meta、markdown、csv 生成，避免各类型各写一份格式逻辑。
   */
  private compose(
    ctx: { type: ReportType; tenantId: string; siteId?: string; start: Date; now: Date },
    parts: {
      kpi: Record<string, number | null>;
      bySite: Array<{ key?: string; name: string; value: number; ratio: number }>;
      byLevel: Array<{ key: string; name: string; value: number; ratio: number }>;
      byType: Array<{ id: string; name: string; val1: number; val2: number; ratio: number }>;
      openItems: OpenItem[];
      risks: string[];
      suggestions: string[];
      sections: Array<{ title: string; paragraphs: string[] }>;
      tables: Array<{ title: string; columns: string[]; rows: string[][]; widths?: number[] }>;
      charts: ReportChart[];
      card: unknown;
    },
  ) {
    // 对外展示统一用「2026-10-30 08:00」，去掉 T 与毫秒；排序/比较仍走 Date
    const iso = (d: Date) => {
      const v = toLocalIso(toDbTime(d)) ?? '';
      return v ? `${v.slice(0, 10)} ${v.slice(11, 16)}` : '';
    };
    const meta = {
      reportId: randomUUID(),
      type: ctx.type,
      tenantId: ctx.tenantId,
      siteId: ctx.siteId ?? null,
      range: { from: iso(ctx.start), to: iso(ctx.now) },
      generatedAt: iso(new Date()),
      templateVersion: 'report-v1',
    };
    const report = {
      meta,
      ...parts,
      disclaimer: '报告数字来自语义层口径卡，可下钻到明细条目；事实与推断分离，不替代现场判断。',
    };
    return {
      ...report,
      formats: {
        markdown: this.renderMarkdown(report),
        csv: this.renderCsv(parts.openItems),
      },
    };
  }

  // ---- 处置复盘 / 专题分析（§27 四类报告的后两类） ----

  private alarmWhere(tenantId: string, siteId: string | undefined, from: Date, to: Date, extra: string[] = []) {
    const parts = ['e.tenant_id = ?', "e.event_type = 'alarm'", 'e.occur_time >= ?', 'e.occur_time <= ?'];
    const params: unknown[] = [tenantId, toDbTime(from), toDbTime(to)];
    if (siteId) {
      parts.push('e.site_id = ?');
      params.push(siteId);
    }
    parts.push(...extra);
    return { sql: parts.join(' AND '), params };
  }

  /** 处置复盘：以「闭环质量」为主线，看结果结构、时长分布、长尾与动作审计 */
  private buildReview(tenantId: string, siteId?: string, from?: Date, to?: Date) {
    const now = to ?? new Date();
    const start = from ?? new Date(now.getTime() - 7 * DAY);
    const w = this.alarmWhere(tenantId, siteId, start, now);

    const statusRows = this.db.all<{ status: string; c: number }>(
      `SELECT e.status AS status, COUNT(*) AS c FROM event e WHERE ${w.sql} GROUP BY e.status`, ...w.params,
    );
    const statusMap = new Map(statusRows.map((r) => [r.status, Number(r.c)]));
    const total = statusRows.reduce((sum, r) => sum + Number(r.c), 0);
    const closed = statusMap.get('closed') ?? 0;
    const falsePositive = statusMap.get('false_positive') ?? 0;
    const shelved = statusMap.get('shelved') ?? 0;
    const pending = statusMap.get('active') ?? 0;
    const acked = statusMap.get('ack') ?? 0;
    const open = pending + acked + shelved;

    const l1Rows = this.db.all<{ c: number }>(
      `SELECT COUNT(*) AS c FROM event e WHERE ${w.sql} AND e.level = 'L1' AND e.status NOT IN ('closed','false_positive')`,
      ...w.params,
    );
    const l1open = Number(l1Rows[0]?.c ?? 0);

    const avgRow = this.db.all<{ ack_min: number | null; close_min: number | null }>(
      `SELECT ROUND(AVG((julianday(e.ack_time) - julianday(e.occur_time)) * 1440), 1) AS ack_min,
              ROUND(AVG((julianday(e.close_time) - julianday(e.occur_time)) * 1440), 1) AS close_min
       FROM event e WHERE ${w.sql} AND e.ack_time IS NOT NULL`,
      ...w.params,
    )[0];
    const ackAvg = Number(avgRow?.ack_min ?? 0);
    const closeAvg = Number(avgRow?.close_min ?? 0);

    // 时长分档：固定顺序由 BUCKETS 决定，SQL 只负责归桶
    const BUCKETS = ['1 小时内', '1-4 小时', '4-24 小时', '超过 24 小时'];
    const bucketRows = this.db.all<{ bucket: string; c: number }>(
      `SELECT CASE
                WHEN (julianday(e.close_time) - julianday(e.occur_time)) * 24 < 1 THEN '1 小时内'
                WHEN (julianday(e.close_time) - julianday(e.occur_time)) * 24 < 4 THEN '1-4 小时'
                WHEN (julianday(e.close_time) - julianday(e.occur_time)) * 24 < 24 THEN '4-24 小时'
                ELSE '超过 24 小时' END AS bucket,
              COUNT(*) AS c
       FROM event e WHERE ${w.sql} AND e.close_time IS NOT NULL GROUP BY bucket`,
      ...w.params,
    );
    const bucketMap = new Map(bucketRows.map((r) => [r.bucket, Number(r.c)]));
    const buckets = BUCKETS.map((k) => ({ key: k, value: bucketMap.get(k) ?? 0 }));
    const bucketTotal = buckets.reduce((sum, b) => sum + b.value, 0);

    // 每日关闭量：看闭环节奏是否稳定
    const dailyClose = this.db.all<{ d: string; c: number }>(
      `SELECT substr(e.close_time, 1, 10) AS d, COUNT(*) AS c FROM event e
       WHERE ${w.sql} AND e.close_time IS NOT NULL GROUP BY d ORDER BY d`, ...w.params,
    ).map((r) => ({ label: r.d.slice(5), value: Number(r.c) }));

    const caseSql = (order: 'ASC' | 'DESC') =>
      this.db.all<Record<string, unknown>>(
        `SELECT e.id, e.occur_time, e.close_time, e.type_name, e.type_code, e.level, s.name AS site_name
         FROM event e LEFT JOIN site s ON s.id = e.site_id
         WHERE ${w.sql} AND e.close_time IS NOT NULL
         ORDER BY (julianday(e.close_time) - julianday(e.occur_time)) ${order} LIMIT 1`,
        ...w.params,
      )[0];
    const fastest = caseSql('ASC');
    const slowest = caseSql('DESC');

    const actionRows = this.db.all<{ action: string; c: number }>(
      `SELECT a.action AS action, COUNT(*) AS c FROM action_log a
       WHERE a.tenant_id = ? AND a.executed_at >= ? AND a.executed_at <= ?
       GROUP BY a.action ORDER BY c DESC`,
      tenantId, toDbTime(start), toDbTime(now),
    );
    const actionTotal = actionRows.reduce((sum, r) => sum + Number(r.c), 0);

    const openItems = this.openItems(tenantId, 10, siteId, start, now);

    const pct = (v: number, base = total) => (base > 0 ? `${((v / base) * 100).toFixed(1)}%` : '0.0%');
    const caseText = (row: Record<string, unknown> | undefined, label: string) => {
      if (!row) return `${label}：本周期无已关闭报警样本`;
      const hours = ((Date.parse(String(row.close_time)) - Date.parse(String(row.occur_time))) / HOUR).toFixed(1);
      const typeName = (row.type_name as string) ?? TYPE_TEXT[(row.type_code as string)] ?? '';
      return `${label}：${row.id}（${row.site_name ?? '未知站点'} ${typeName}，${LEVEL_TEXT[row.level as string] ?? ''}），耗时 ${hours} 小时（${String(row.occur_time).slice(0, 16).replace('T', ' ')} → ${String(row.close_time).slice(0, 16).replace('T', ' ')}）`;
    };

    const sections = [
      {
        title: '复盘概况',
        paragraphs: [
          `本周期共发生报警 ${total} 条，已闭环 ${closed} 条（${pct(closed)}），误报 ${falsePositive} 条（${pct(falsePositive)}），搁置 ${shelved} 条，未关闭 ${open} 条（其中一级 ${l1open} 条）。`,
          `已确认报警平均确认时长 ${ackAvg} 分钟，已关闭报警平均关闭时长 ${closeAvg} 分钟（约 ${(closeAvg / 60).toFixed(1)} 小时）。`,
        ],
      },
      {
        title: '处置效率',
        paragraphs: [
          bucketTotal > 0
            ? `已关闭的 ${bucketTotal} 条报警中，1 小时内闭环 ${buckets[0].value} 条（${pct(buckets[0].value, bucketTotal)}），1-4 小时 ${buckets[1].value} 条（${pct(buckets[1].value, bucketTotal)}），4-24 小时 ${buckets[2].value} 条（${pct(buckets[2].value, bucketTotal)}），超过 24 小时 ${buckets[3].value} 条（${pct(buckets[3].value, bucketTotal)}）。`
            : '本周期无已关闭报警样本，暂无法评估处置时长分布。',
          `平均关闭时长 ${closeAvg} 分钟，${closeAvg <= 120 ? '整体处于可接受区间' : '长于 2 小时，建议复核派单与到场时效'}。`,
        ],
      },
      { title: '典型案例', paragraphs: [caseText(fastest, '最快闭环'), caseText(slowest, '最慢闭环')] },
      {
        title: '问题与改进',
        paragraphs: [
          falsePositive > 0
            ? `误报 ${falsePositive} 条占已闭环报警的 ${pct(falsePositive, closed + falsePositive)}，建议回填误报原因并同步阈值/工况，避免同类重复触发。`
            : '本周期未标记误报，可继续观察同类报警的复核结论。',
          open > 0
            ? `仍有 ${open} 条未闭环（一级 ${l1open} 条），建议按响应时限逐条确认或派单，一级/二级优先。`
            : '本周期报警已全部闭环，无积压。',
          actionTotal > 0
            ? `窗口内共记录 ${actionTotal} 次受控动作，动作与处置结论需一并回填，形成可审计的处置链路。`
            : '窗口内暂无受控动作记录（确认/关闭可能来自外部系统），建议在平台内完成处置以保证审计完整。',
        ],
      },
    ];

    const tables: Array<{ title: string; columns: string[]; rows: string[][]; widths?: number[] }> = [
      {
        title: '处置结果分布',
        columns: ['状态', '数量', '占比'],
        rows: statusRows
          .slice()
          .sort((a, b) => Number(b.c) - Number(a.c))
          .map((r) => [STATUS_TEXT[r.status] ?? r.status, String(r.c), pct(Number(r.c))]),
      },
    ];
    if (bucketTotal > 0) {
      tables.push({
        title: '处置时长分档',
        columns: ['档位', '数量', '占比'],
        rows: buckets.map((b) => [b.key, String(b.value), pct(b.value, bucketTotal)]),
      });
    }
    if (actionRows.length) {
      tables.push({
        title: '受控动作审计',
        columns: ['动作', '次数'],
        rows: actionRows.map((r) => [r.action, String(r.c)]),
      });
    }
    if (openItems.length) {
      tables.push({
        title: '未关闭积压',
        columns: ['编号', '发生时间', '站点', '设备', '类型', '等级', '状态'],
        widths: [1.5, 1.05, 1.0, 1.05, 0.95, 0.55, 0.6],
        rows: openItems.map((i) => [i.id, i.occurTimeText, i.site, i.asset, i.typeName, i.levelText, i.statusText]),
      });
    }

    const charts: ReportChart[] = [];
    if (total > 0) {
      charts.push({
        id: 'status',
        title: '处置结果构成',
        kind: 'pie',
        unit: '条',
        categories: statusRows.map((r) => STATUS_TEXT[r.status] ?? r.status),
        values: statusRows.map((r) => Number(r.c)),
      });
    }
    if (bucketTotal > 0) {
      charts.push({ id: 'bucket', title: '处置时长分档', kind: 'bar', unit: '条', categories: buckets.map((b) => b.key), values: buckets.map((b) => b.value) });
    }
    if (dailyClose.length >= 2) {
      charts.push({ id: 'dailyClose', title: '每日闭环量', kind: 'line', unit: '条', categories: dailyClose.map((p) => p.label), values: dailyClose.map((p) => p.value) });
    }

    const kpi = { occurred: total, open, l1: l1open, pending, closed, ackAvgMinutes: ackAvg, yesterdayOccurred: 0, deltaRatio: null };
    const risks = [
      open > 0 ? `${open} 条报警未闭环（一级 ${l1open} 条）` : '',
      falsePositive > 0 ? `误报 ${falsePositive} 条，占已闭环的 ${pct(falsePositive, closed + falsePositive)}` : '',
      bucketTotal > 0 && buckets[3].value > 0 ? `${buckets[3].value} 条处置超过 24 小时` : '',
    ].filter(Boolean);
    const suggestions = [
      '按响应时限清理未闭环项，一级/二级优先，并在平台内完成确认与关闭以留痕',
      '误报与处置结论回填后同步阈值与工况，减少同类重复触发',
      actionTotal > 0 ? '定期抽查动作审计，核对动作人、原因与结论的一致性' : '建议将处置动作纳入平台操作，保证审计链完整',
    ];

    return this.compose({ type: 'review', tenantId, siteId, start, now }, {
      kpi,
      bySite: [],
      byLevel: [],
      byType: [],
      openItems,
      risks,
      suggestions,
      sections,
      tables: tables.map((t) => ({ ...t, rows: t.rows })),
      charts,
      card: {},
    });
  }

  /** 专题分析：自动选发生量最高的类型，围绕它看态势、分布与处置 */
  private buildTopic(tenantId: string, siteId?: string, from?: Date, to?: Date) {
    const now = to ?? new Date();
    const start = from ?? new Date(now.getTime() - 7 * DAY);
    const w = this.alarmWhere(tenantId, siteId, start, now);

    const totalRow = this.db.all<{ c: number }>(`SELECT COUNT(*) AS c FROM event e WHERE ${w.sql}`, ...w.params)[0];
    const total = Number(totalRow?.c ?? 0);

    const topRow = this.db.all<{ type_code: string; c: number }>(
      `SELECT e.type_code AS type_code, COUNT(*) AS c FROM event e WHERE ${w.sql} AND e.type_code IS NOT NULL
       GROUP BY e.type_code ORDER BY c DESC LIMIT 1`, ...w.params,
    )[0];

    if (!topRow || total === 0) {
      const emptyNoItems: OpenItem[] = [];
      return this.compose({ type: 'topic', tenantId, siteId, start, now }, {
        kpi: { occurred: 0, open: 0, l1: 0, pending: 0, closed: 0, ackAvgMinutes: 0, yesterdayOccurred: 0, deltaRatio: null },
        bySite: [], byLevel: [], byType: [], openItems: emptyNoItems, risks: [],
        suggestions: ['本周期无报警数据，建议切换统计窗口或先补充数据源'],
        sections: [{ title: '选题说明', paragraphs: ['本周期无报警数据，暂无专题可分析。'] }],
        tables: [], charts: [], card: {},
      });
    }

    const typeCode = topRow.type_code;
    const typeName = TYPE_TEXT[typeCode] ?? typeCode;
    const typeTotal = Number(topRow.c);
    const tw = this.alarmWhere(tenantId, siteId, start, now, [`e.type_code = '${typeCode.replace(/'/g, "''")}'`]);

    const statusRows = this.db.all<{ status: string; c: number }>(
      `SELECT e.status AS status, COUNT(*) AS c FROM event e WHERE ${tw.sql} GROUP BY e.status`, ...tw.params,
    );
    const statusMap = new Map(statusRows.map((r) => [r.status, Number(r.c)]));
    const closed = statusMap.get('closed') ?? 0;
    const falsePositive = statusMap.get('false_positive') ?? 0;
    const pending = statusMap.get('active') ?? 0;
    const opened = statusMap.get('ack') ?? 0;
    const shelved = statusMap.get('shelved') ?? 0;
    const open = pending + opened + shelved;

    const avgRow = this.db.all<{ ack_min: number | null }>(
      `SELECT ROUND(AVG((julianday(e.ack_time) - julianday(e.occur_time)) * 1440), 1) AS ack_min
       FROM event e WHERE ${tw.sql} AND e.ack_time IS NOT NULL`, ...tw.params,
    )[0];
    const ackAvg = Number(avgRow?.ack_min ?? 0);

    const daily = this.db.all<{ d: string; c: number }>(
      `SELECT substr(e.occur_time, 1, 10) AS d, COUNT(*) AS c FROM event e WHERE ${tw.sql} GROUP BY d ORDER BY d`, ...tw.params,
    ).map((r) => ({ label: r.d.slice(5), value: Number(r.c) }));
    const peak = daily.reduce<{ label: string; value: number } | null>((best, cur) => (!best || cur.value > best.value ? cur : best), null);
    const dailyAvg = daily.length ? Number((typeTotal / daily.length).toFixed(1)) : 0;

    const siteRows = this.db.all<{ name: string; c: number }>(
      `SELECT COALESCE(s.name, '未知站点') AS name, COUNT(*) AS c FROM event e LEFT JOIN site s ON s.id = e.site_id
       WHERE ${tw.sql} GROUP BY name ORDER BY c DESC LIMIT 6`, ...tw.params,
    ).map((r) => ({ name: r.name, value: Number(r.c), ratio: typeTotal ? Number((Number(r.c) / typeTotal).toFixed(4)) : 0 }));
    const levelRows = this.db.all<{ level: string; c: number }>(
      `SELECT e.level AS level, COUNT(*) AS c FROM event e WHERE ${tw.sql} GROUP BY e.level ORDER BY c DESC`, ...tw.params,
    ).map((r) => ({
      key: r.level,
      name: LEVEL_TEXT[r.level] ?? r.level,
      value: Number(r.c),
      ratio: typeTotal ? Number((Number(r.c) / typeTotal).toFixed(4)) : 0,
    }));

    const cases = this.db.all<Record<string, unknown>>(
      `SELECT e.id, e.occur_time, e.status, e.level, e.title, s.name AS site_name
       FROM event e LEFT JOIN site s ON s.id = e.site_id WHERE ${tw.sql}
       ORDER BY e.occur_time DESC LIMIT 6`, ...tw.params,
    );

    const l1Count = levelRows.filter((l) => l.key === 'L1').reduce((sum, l) => sum + l.value, 0);
    const pct = (v: number, base = total) => (base > 0 ? `${((v / base) * 100).toFixed(1)}%` : '0.0%');
    const siteTop = siteRows.slice(0, 3);
    const siteTopShare = siteTop.reduce((sum, s) => sum + s.value, 0);

    const sections = [
      {
        title: '选题说明',
        paragraphs: [
          `本周期共发生报警 ${total} 条，「${typeName}」以 ${typeTotal} 条居首，占 ${pct(typeTotal)}，因此作为本期专题对象。`,
          '选题为确定性规则（按发生量取最大），不依赖模型推断；同一窗口重复生成结果一致。',
        ],
      },
      {
        title: '发生态势',
        paragraphs: [
          daily.length
            ? `该类型在 ${daily.length} 天内日均 ${dailyAvg} 条，峰值出现在 ${peak?.label ?? '—'}（${peak?.value ?? 0} 条）。`
            : '本周期该类型发生时间分布不足，暂难以形成趋势判断。',
          levelRows.length
            ? `等级构成：${levelRows.map((l) => `${l.name} ${l.value} 条`).join('、')}${l1Count > 0 ? `；其中一级 ${l1Count} 条` : '，不含一级报警'}。`
            : '',
        ].filter(Boolean),
      },
      {
        title: '分布特征',
        paragraphs: [
          siteRows.length
            ? `涉及站点 ${siteRows.length} 个，前三为 ${siteTop.map((s) => `${s.name}（${s.value} 条）`).join('、')}，合计占该类型的 ${pct(siteTopShare, typeTotal)}。`
            : '本周期该类型未关联站点信息。',
          siteTopShare / Math.max(typeTotal, 1) >= 0.5
            ? '站点集中度较高，建议优先核查集中站点的工艺工况与测点状态。'
            : '站点分布较分散，建议按类型共性排查，而非单点处置。',
        ],
      },
      {
        title: '处置情况',
        paragraphs: [
          `已闭环 ${closed} 条（${pct(closed, typeTotal)}），误报 ${falsePositive} 条，未关闭 ${open} 条，平均确认时长 ${ackAvg} 分钟。`,
          open > 0 ? `仍有 ${open} 条未闭环，建议按等级与时限优先处置。` : '该类型报警已全部闭环。',
        ],
      },
      {
        title: '结论与建议',
        paragraphs: [
          `「${typeName}」是本周期主要矛盾，${siteTop.length ? `其中 ${siteTop[0].name} 最集中（${siteTop[0].value} 条）` : '分布相对分散'}。`,
          '建议结合测点趋势与历史案例复核阈值设置，对重复触发点位安排专项排查，并把处置结论回填为强化样本。',
          '若该类型误报比例偏高，优先核对测点映射与工况基线，再考虑阈值调整，避免掩盖真实风险。',
        ],
      },
    ];

    const tables = [
      {
        title: '站点分布（该类型）',
        columns: ['站点', '数量', '占比'],
        rows: siteRows.map((s) => [s.name, String(s.value), pct(s.value, typeTotal)]),
      },
      {
        title: '等级分布（该类型）',
        columns: ['等级', '数量', '占比'],
        rows: levelRows.map((l) => [l.name, String(l.value), pct(l.value, typeTotal)]),
      },
      {
        title: '典型明细（最近 6 条）',
        columns: ['编号', '发生时间', '站点', '等级', '状态'],
        rows: cases.map((c) => [
          c.id as string,
          String(c.occur_time ?? '').replace('T', ' ').slice(0, 16),
          (c.site_name as string) ?? '',
          LEVEL_TEXT[c.level as string] ?? String(c.level ?? ''),
          STATUS_TEXT[c.status as string] ?? String(c.status ?? ''),
        ]),
      },
    ];

    const charts: ReportChart[] = [];
    if (daily.length >= 2) {
      charts.push({ id: 'topicDaily', title: `${typeName}每日发生趋势`, kind: 'line', unit: '条', categories: daily.map((d) => d.label), values: daily.map((d) => d.value) });
    }
    if (siteRows.length) {
      charts.push({ id: 'topicSite', title: `${typeName}站点分布`, kind: 'bar', unit: '条', categories: siteRows.map((s) => s.name), values: siteRows.map((s) => s.value) });
    }
    if (levelRows.length >= 2) {
      charts.push({ id: 'topicLevel', title: `${typeName}等级构成`, kind: 'pie', unit: '条', categories: levelRows.map((l) => l.name), values: levelRows.map((l) => l.value) });
    }

    const kpi = { occurred: typeTotal, open, l1: l1Count, pending, closed, ackAvgMinutes: ackAvg, yesterdayOccurred: 0, deltaRatio: null };
    const risks = [
      l1Count > 0 ? `该类型含一级报警 ${l1Count} 条，需优先核查` : '',
      open > 0 ? `该类型仍有 ${open} 条未闭环` : '',
      siteTopShare / Math.max(typeTotal, 1) >= 0.5 ? `站点集中度高（前三占 ${pct(siteTopShare, typeTotal)}），单点故障风险大` : '',
    ].filter(Boolean);
    const suggestions = [
      '结合测点趋势与历史案例复核该类型阈值，避免过松漏报或过紧误报',
      '对重复触发点位安排专项排查，必要时更新 SOP 与知识库',
      '处置结论回填后作为强化样本，用于优化后续研判与工具口径',
    ];

    return this.compose({ type: 'topic', tenantId, siteId, start, now }, {
      kpi,
      bySite: siteRows,
      byLevel: levelRows,
      byType: [],
      openItems: this.openItems(tenantId, 10, siteId, start, now),
      risks,
      suggestions,
      sections,
      tables,
      charts,
      card: {},
    });
  }

  // ---- 取数 ----

  private countYesterday(tenantId: string, siteId?: string): number {
    const today = startOfTodayLocal();
    const f: StatsFilter = { tenantId, from: new Date(today.getTime() - DAY), to: today, ...(siteId ? { siteId } : {}) };
    return this.stats.summary(['alarm_count'], f).values[0]?.value ?? 0;
  }

  private typeBreakdown(filter: StatsFilter) {
    const byType = this.stats.breakdown('alarm_count', 'type', filter, 20).items;
    const activeMap = new Map(
      this.stats.breakdown('alarm_active', 'type', filter, 20).items.map((i) => [i.key, i.value]),
    );
    return byType.map((i) => ({
      id: i.key,
      name: TYPE_TEXT[i.key] ?? i.name,
      val1: i.value,
      val2: activeMap.get(i.key) ?? 0,
      ratio: i.ratio,
    }));
  }

  private openItems(tenantId: string, limit: number, siteId?: string, from?: Date, to?: Date): OpenItem[] {
    const parts = ['e.tenant_id = ?', "e.event_type = 'alarm'", "e.status NOT IN ('closed','false_positive')"];
    const params: unknown[] = [tenantId];
    if (siteId) { parts.push('e.site_id = ?'); params.push(siteId); }
    if (from && to) { parts.push('e.occur_time >= ?', 'e.occur_time <= ?'); params.push(toDbTime(from), toDbTime(to)); }
    const rows = this.db.all<Record<string, unknown>>(
      `SELECT e.id, e.level, e.type_code, e.type_name, e.status, e.occur_time, e.title,
              s.name AS site_name, a.name AS asset_name
       FROM event e
       LEFT JOIN site s ON s.id = e.site_id
       LEFT JOIN asset a ON a.id = e.asset_id
       WHERE ${parts.join(' AND ')}
       ORDER BY e.occur_time DESC LIMIT ?`,
      ...params, limit,
    );
    return rows.map((r) => ({
      id: r.id as string,
      occurTime: toLocalIso(r.occur_time as string),
      occurTimeText: (toLocalIso(r.occur_time as string) ?? '').slice(0, 16).replace('T', ' '),
      site: (r.site_name as string) ?? '',
      asset: (r.asset_name as string) ?? '',
      typeName: (r.type_name as string) ?? TYPE_TEXT[(r.type_code as string)] ?? (r.type_code as string),
      level: r.level as string,
      levelText: LEVEL_TEXT[r.level as string] ?? (r.level as string),
      status: r.status as string,
      statusText: STATUS_TEXT[r.status as string] ?? (r.status as string),
      title: (r.title as string) ?? null,
    }));
  }

  // ---- 成文（确定性规则，不调用模型） ----

  private risks(l1: number, pending: number, typeRows: Array<{ name: string; val1: number }>): string[] {
    const out: string[] = [];
    if (l1 > 0) out.push(`存在 ${l1} 条一级报警未关闭，需优先处置并复核联锁/安全工况`);
    if (pending > 0) out.push(`${pending} 条报警尚未确认，需在响应时限内完成确认与派单`);
    const top = [...typeRows].sort((a, b) => b.val1 - a.val1)[0];
    if (top && top.val1 >= 3) out.push(`「${top.name}」本周期发生 ${top.val1} 条，为主要报警类型，建议结合测点趋势与历史案例复核`);
    return out;
  }

  private suggestions(openItems: OpenItem[], typeRows: Array<{ name: string; val1: number }>): string[] {
    const out: string[] = [];
    if (openItems.length) out.push(`对照未关闭清单逐条安排确认或派单，一级 / 二级优先`);
    const repeat = typeRows.filter((t) => t.val1 >= 3);
    if (repeat.length) out.push(`对重复出现的「${repeat.map((t) => t.name).join('、')}」安排专项排查，必要时更新 SOP 与知识库`);
    out.push('误报与处置结论回填后回流为强化样本，用于优化后续研判与工具口径');
    return out;
  }

  private sections(
    type: ReportType,
    kpi: { occurred: number; open: number; l1: number; pending: number; closed: number; ackAvgMinutes: number; deltaRatio: number | null },
    bySite: Array<{ name: string; value: number }>,
    typeRows: Array<{ name: string; val1: number; val2: number }>,
    risks: string[],
    suggestions: string[],
  ) {
    const trend = kpi.deltaRatio == null ? '昨日无对比基线' : `较昨日 ${kpi.deltaRatio > 0 ? '上升' : '下降'} ${Math.abs(kpi.deltaRatio)}%`;
    const overview = [
      `本周期共发生报警 ${kpi.occurred} 条，当前未关闭 ${kpi.open} 条（其中一级 ${kpi.l1} 条、待确认 ${kpi.pending} 条），已关闭 ${kpi.closed} 条；${trend}。`,
      kpi.ackAvgMinutes > 0 ? `已确认报警平均确认时长 ${kpi.ackAvgMinutes} 分钟。` : '本周期暂无已确认报警的时长样本。',
    ];
    const siteTop = [...bySite].sort((a, b) => b.value - a.value).slice(0, 3);
    const siteText = siteTop.length ? `报警集中在 ${siteTop.map((s) => `${s.name}（${s.value} 条）`).join('、')}。` : '本周期各站点报警量较为均衡。';
    const typeTop = [...typeRows].sort((a, b) => b.val1 - a.val1).slice(0, 3);
    const typeText = typeTop.length ? `主要类型为 ${typeTop.map((t) => `${t.name}（${t.val1} 条）`).join('、')}。` : '本周期无分类报警。';

    const sections = [
      { title: '运行概况', paragraphs: overview },
      { title: '报警概览', paragraphs: [siteText, typeText] },
      { title: '处置情况', paragraphs: [`已关闭 ${kpi.closed} 条，未关闭 ${kpi.open} 条；待确认 ${kpi.pending} 条需尽快响应。`] },
      { title: '遗留风险', paragraphs: risks.length ? risks : ['本周期无标注遗留风险。'] },
    ];
    if (type === 'daily') sections.push({ title: '后续关注与建议', paragraphs: suggestions });
    return sections;
  }

  private tables(
    bySite: Array<{ name: string; value: number; ratio: number }>,
    byLevel: Array<{ key: string; name: string; value: number; ratio: number }>,
    typeRows: Array<{ name: string; val1: number; val2: number }>,
    openItems: OpenItem[],
  ) {
    return [
      {
        title: '等级分布',
        columns: ['等级', '数量', '占比'],
        rows: byLevel.map((i) => [LEVEL_TEXT[i.key] ?? i.name, String(i.value), `${(i.ratio * 100).toFixed(1)}%`]),
      },
      {
        title: '类型分布',
        columns: ['类型', '发生', '未关闭'],
        rows: typeRows.map((i) => [i.name, String(i.val1), String(i.val2)]),
      },
      {
        title: '站点分布',
        columns: ['站点', '数量', '占比'],
        rows: bySite.map((i) => [i.name, String(i.value), `${(i.ratio * 100).toFixed(1)}%`]),
      },
      {
        title: '未关闭清单',
        columns: ['编号', '发生时间', '站点', '设备', '类型', '等级', '状态'],
        rows: openItems.map((i) => [i.id, i.occurTimeText, i.site, i.asset, i.typeName, i.levelText, i.statusText]),
      },
    ];
  }

  /**
   * 图表数据（§27）：与表格同源，只做视角切换，不另算数字。
   * 窗口跨日走「按日」趋势，日内走「按小时」；点数不足 2 时不出折线，避免一条孤点。
   */
  private charts(
    byLevel: Array<{ key: string; name: string; value: number }>,
    bySite: Array<{ name: string; value: number }>,
    typeRows: Array<{ name: string; val1: number }>,
    start: Date,
    now: Date,
    filter: StatsFilter,
  ): ReportChart[] {
    const out: ReportChart[] = [];
    if (byLevel.length) {
      out.push({
        id: 'level',
        title: '等级分布',
        kind: 'pie',
        unit: '条',
        categories: byLevel.map((i) => LEVEL_TEXT[i.key] ?? i.name),
        values: byLevel.map((i) => i.value),
      });
    }

    const siteTop = [...bySite].sort((a, b) => b.value - a.value).slice(0, 6);
    if (siteTop.length) {
      out.push({
        id: 'site',
        title: '站点分布（前 6）',
        kind: 'bar',
        unit: '条',
        categories: siteTop.map((i) => i.name),
        values: siteTop.map((i) => i.value),
      });
    }

    const typeTop = [...typeRows].sort((a, b) => b.val1 - a.val1).slice(0, 6);
    if (typeTop.length) {
      out.push({
        id: 'type',
        title: '类型分布（前 6）',
        kind: 'bar',
        unit: '条',
        categories: typeTop.map((i) => i.name),
        values: typeTop.map((i) => i.val1),
      });
    }

    const spanHours = (now.getTime() - start.getTime()) / HOUR;
    const interval: 'hour' | 'day' = spanHours > 26 ? 'day' : 'hour';
    const points = this.stats.series('alarm_count', interval, undefined, filter).series[0]?.points ?? [];
    if (points.length >= 2) {
      out.push({
        id: 'trend',
        title: interval === 'day' ? '每日报警趋势' : '每小时报警趋势',
        kind: 'line',
        unit: '条',
        categories: points.map((p) => {
          const ts = p.ts ?? '';
          return interval === 'day' ? ts.slice(5, 10) : ts.slice(11, 16);
        }),
        values: points.map((p) => p.value),
      });
    }
    return out;
  }

  private renderMarkdown(report: {
    meta: { type: string; range: { from: string; to: string }; generatedAt: string; templateVersion: string };
    kpi: Record<string, number | null>;
    sections: Array<{ title: string; paragraphs: string[] }>;
    tables: Array<{ title: string; columns: string[]; rows: string[][]; widths?: number[] }>;
    risks: string[];
    suggestions: string[];
    disclaimer: string;
  }): string {
    const { meta, kpi, sections, tables, disclaimer } = report;
    const title = meta.type === 'daily' ? '生产日报' : '今日报警统计';
    const lines: string[] = [
      `# ${title}`,
      ``,
      `> 统计范围：${meta.range.from} ~ ${meta.range.to}　生成时间：${meta.generatedAt}　模板版本：${meta.templateVersion}`,
      ``,
      `**关键指标**：发生 ${kpi.occurred} 条，未关闭 ${kpi.open} 条，一级 ${kpi.l1} 条，待确认 ${kpi.pending} 条，已关闭 ${kpi.closed} 条，平均确认时长 ${kpi.ackAvgMinutes} 分钟。`,
      ``,
    ];
    for (const s of sections) {
      lines.push(`## ${s.title}`);
      for (const p of s.paragraphs) lines.push(p, '');
    }
    for (const t of tables) {
      if (!t.rows.length) continue;
      lines.push(`## ${t.title}`);
      lines.push(`| ${t.columns.join(' | ')} |`);
      lines.push(`| ${t.columns.map(() => '---').join(' | ')} |`);
      for (const row of t.rows) lines.push(`| ${row.join(' | ')} |`);
      lines.push('');
    }
    lines.push(`---`);
    lines.push(`*${disclaimer}*`);
    return lines.join('\n');
  }

  private renderCsv(openItems: OpenItem[]): string {
    const header = ['报警编号', '发生时间', '站点', '设备', '类型', '等级', '状态', '标题'];
    const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const rows = openItems.map((i) =>
      [i.id, i.occurTime ?? '', i.site, i.asset, i.typeName, i.levelText, i.statusText, i.title ?? ''].map(esc).join(','),
    );
    return [header.join(','), ...rows].join('\n');
  }
}
