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

export type ReportType = 'today' | 'daily';
export type ExportFormat = 'markdown' | 'csv';

export interface OpenItem {
  id: string;
  occurTime: string | null;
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

  export(type: ReportType, format: ExportFormat, tenantId = 'local-bjgd', siteId?: string, from?: Date, to?: Date) {
    if (type !== 'today' && type !== 'daily') throw new BadRequestException('type 仅支持 today / daily');
    if (format !== 'markdown' && format !== 'csv') {
      throw new BadRequestException('format 仅支持 markdown / csv；PDF / Word / Excel 请使用 GET /v1/reports/download');
    }
    const report = this.build(type, tenantId, siteId, from, to);
    return {
      meta: report.meta,
      format,
      fileName: `${type}-${report.meta.range.from.slice(0, 10)}.${format}`,
      content: format === 'csv' ? report.formats.csv : report.formats.markdown,
    };
  }

  /** 二进制产物（PDF / Word / Excel）：与 markdown / csv 同源同口径，仅换渲染器 */
  async download(format: BinaryFormat, type: ReportType, tenantId = 'local-bjgd', siteId?: string, from?: Date, to?: Date) {
    if (type !== 'today' && type !== 'daily') throw new BadRequestException('type 仅支持 today / daily');
    if (format !== 'xlsx' && format !== 'docx' && format !== 'pdf') {
      throw new BadRequestException('format 仅支持 xlsx / docx / pdf；markdown / csv 请使用 GET /v1/reports/export');
    }
    const report = this.build(type, tenantId, siteId, from, to);
    const buffer = await renderBinary(report as unknown as ReportModel, format);
    const names = fileNameOf(type, format, report.meta.range.from.slice(0, 10));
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

    const iso = (d: Date) => toLocalIso(toDbTime(d)) ?? '';
    const meta = {
      reportId: randomUUID(),
      type,
      tenantId,
      siteId: siteId ?? null,
      range: { from: iso(start), to: iso(now) },
      generatedAt: iso(now),
      templateVersion: 'report-v1',
    };

    const report = {
      meta,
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
      disclaimer: '报告数字来自语义层口径卡，可下钻到明细条目；事实与推断分离，不替代现场判断。',
    };

    return {
      ...report,
      formats: {
        markdown: this.renderMarkdown(report),
        csv: this.renderCsv(openItems),
      },
    };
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
        rows: openItems.map((i) => [i.id, i.occurTime ?? '', i.site, i.asset, i.typeName, i.levelText, i.statusText]),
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
    tables: Array<{ title: string; columns: string[]; rows: string[][] }>;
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
