import { Injectable } from '@nestjs/common';
import { DatabaseService } from './db/database.service';
import { toDbTime, toLocalIso } from './db/time.util';

type Row = Record<string, unknown>;
interface StudioPage {
  pageId: string;
  title: string;
  modules?: Array<{ dataset?: string; options?: { columns?: Array<{ prop?: string; label?: string }> } }>;
}
interface StudioRow {
  id: string; name: string; industry: string; template: string; pages_json: string; datasets_json: string;
}
interface MixItem { name: string; value: number }
interface RankData { categories: string[]; series: Array<{ name: string; data: number[] }> }
interface TrendData { categories: string[]; series: Array<{ name: string; data: number[] }> }
interface KpiItem { label: string; value: string; unit?: string }

interface Profile {
  employee: string;
  playbook: string;
  suggestions: string[];
  aliases: Record<string, string[]>;
}

const PROFILES: Record<string, Profile> = {
  forest: {
    employee: '林牧生态数智员工',
    playbook: '火险报警要先用视频 AI、塔台瞭望和卫星热点交叉复核，确认烟点后通知最近林班与瞭望塔；巡护事件转林长处置，畜牧异常转圈舍负责人，生态修复按项目台账跟踪。处置结果回填台账后闭环。',
    suggestions: [
      '当前火险等级和卫星热点怎么样？',
      '哪个林场的巡护完成率最低？',
      '牲畜存栏结构和异常圈舍有哪些？',
      '生态修复项目进度如何？',
      '今天有哪些报警需要处置？',
      '防火物资够不够用？',
    ],
    aliases: {
      'page-forest-home': ['总览', '林场', '资源', '牲畜分布'],
      'page-forest-fire': ['火险', '防火', '火点', '烟点', '物资'],
      'page-forest-patrol': ['巡护', '林长', '护林员', '巡护路线'],
      'page-forest-livestock': ['畜牧', '养殖', '存栏', '圈舍', '牲畜'],
      'page-forest-video': ['视频', '监控', 'AI 识别', '摄像头'],
      'page-forest-ecology': ['生态', '碳汇', '林地', '修复', '生物多样性'],
    },
  },
  gas: {
    employee: '天然气数智员工',
    playbook: '场站报警先核对压力、流量、温度与上下游门站，区分仪表故障和真实泄漏；出现可燃气体超标或超压时先联锁切断、再派单处置。管网事件按上下游关断影响范围研判，处置结果回填报警台账。',
    suggestions: [
      '今天各门站供气量是多少？',
      '哪条管线压力最不稳定？',
      '当前有哪些场站报警需要处置？',
      '用气负荷趋势怎么样？',
      '储罐液位和进站压力是否正常？',
      '各场站能耗排名如何？',
    ],
    aliases: {
      'page-gas-home': ['场站', '总览', '供气', '储罐', '门站'],
      'page-gas-pipeline': ['管网', '管线', '压力', '阀室', '拓扑'],
      'page-gas-load': ['负荷', '用气', '峰谷', '用户'],
      'page-gas-safety': ['安全', '报警', '泄漏', '消防'],
      'page-gas-efficiency': ['能效', '能耗', '单耗', '节能'],
    },
  },
  chem: {
    employee: '化工园区数智员工',
    playbook: '园区报警先看重大危险源和 DCS 联锁状态，气体探测超标立即启动应急预案、疏散人员并联动切断；管廊事件核对上下游装置，环保事件同步锁定责任企业和排放口。所有处置必须留下操作票和闭环记录。',
    suggestions: [
      '园区当前有几条报警？',
      '重大危险源在线状态怎么样？',
      '哪个片区用能最高？',
      '环保排放有没有超标？',
      '管廊监测有哪些异常？',
      '园区企业类型和产值情况？',
    ],
    aliases: {
      'page-chem-home': ['园区', '总览', '企业', '产值'],
      'page-chem-hazard': ['危险源', '危化', '储罐', '装置', '联锁'],
      'page-chem-corridor': ['管廊', '管道', '巡检', '泄漏'],
      'page-chem-env': ['环保', '排放', 'COD', '污水', '废气'],
      'page-chem-energy': ['能耗', '用能', '电力', '蒸汽', '节能'],
    },
  },
};

@Injectable()
export class StudioCopilotService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * 项目级语义层：读取项目清单里的页面与数据集，按当前页面 / 问题关键词选择上下文。
   * 不跨项目共用口径，避免林牧项目回答天然气管线问题。
   */
  ask(question: string, projectId: string, pageId: string | undefined, tenantId: string) {
    const q = question.trim();
    const row = this.db.get<StudioRow>(
      'SELECT id, name, industry, template, pages_json, datasets_json FROM studio_project WHERE id = ? AND tenant_id = ?',
      projectId,
      tenantId,
    );
    if (!row) return null;
    const pages = this.json<StudioPage[]>(row.pages_json, []);
    const datasets = this.json<Record<string, unknown>>(row.datasets_json, {});
    if (!pages.length) return null;
    const profile = PROFILES[row.template] ?? PROFILES.forest;
    const page = this.pickPage(q, pages, pageId, profile);
    const read = (key: string) => datasets[`${page.pageId}:${key}`];

    const kpis = this.kpiItems(read('kpi'));
    const records = this.rows(read('list'));
    const mixes = this.mixItems(read('mix'));
    const rank = this.rank(read('rank'));
    const trend = this.trend(read('trend'));
    const detailRows = this.rows(read('detail'));
    const nodes = this.nodes(read('map'));

    const cap = this.capabilityAnswer(row, page, profile, kpis);
    if (/^(你好|您好|hi|hello|在吗)/i.test(q) || /你能做什么|会做什么|能帮我|怎么用你|使用说明/.test(q)) {
      return this.answer(row, page, cap, [], [], profile, ['当前页面有哪些指标？', ...profile.suggestions.slice(0, 2)]);
    }

    if (/台账|处置流程|处置建议|怎么办|如何处置|怎么处理|闭环/.test(q)) {
      const scene = this.contextLine(page, kpis, records, mixes, trend);
      return this.answer(
        row,
        page,
        `${page.title}处置口径：${profile.playbook}${scene ? `\n\n当前态势：${scene}` : ''}`,
        mixes.slice(0, 4).map((m) => ({ key: m.name, name: m.name, value: m.value })),
        this.ruleSuggestions(page, profile),
        profile,
      );
    }

    if (/在哪里|位置|坐标|点位|接入哪些|哪些点位/.test(q)) {
      const hit = nodes.find((n) => q.includes(n.name));
      const names = nodes.map((n) => n.name).join('、');
      const text = hit
        ? `${hit.name} 位于${row.name}${page.title}全景图坐标（${hit.x}, ${hit.y}），当前状态：${this.statusText(hit.status ?? '')}。`
        : nodes.length
          ? `${page.title}当前接入点位：${names}。可继续问某个点位的状态或报警。`
          : `${page.title}暂无点位数据。`;
      return this.answer(row, page, text, nodes.slice(0, 5).map((n) => ({ key: n.name, name: n.name, value: 1 })), profile.suggestions.slice(0, 2), profile);
    }

    if (/趋势|走势|变化|最近|同比|环比/.test(q) && trend) {
      const s = this.pickSeries(q, trend.series) ?? trend.series[0];
      if (s && trend.categories.length) {
        const last = trend.categories.length - 1;
        const first = Math.max(0, last - 5);
        const a = Number(s.data[first] ?? 0);
        const b = Number(s.data[last] ?? 0);
        const delta = Number((b - a).toFixed(2));
        const dir = delta > 0 ? '上升' : delta < 0 ? '下降' : '持平';
        return this.answer(
          row,
          page,
          `${page.title}「${s.name}」从 ${trend.categories[first]} 的 ${a} 变为 ${trend.categories[last]} 的 ${b}，整体${dir}${delta === 0 ? '' : `（${delta > 0 ? '+' : ''}${delta}）`}。`,
          trend.categories.slice(first).map((c, i) => ({ key: c, name: c, value: Number(s.data[first + i] ?? 0) })),
          ['看当前异常明细', ...profile.suggestions.slice(1, 3)],
          profile,
        );
      }
    }

    if (/各|分别|每个/.test(q) && rank) {
      const s = this.pickSeries(q, rank.series) ?? rank.series[0];
      if (s && rank.categories.length) {
        return this.answer(
          row,
          page,
          `${page.title}按${s.name}：${rank.categories.map((c, i) => `${c} ${s.data[i] ?? 0}${this.unitOf(s.name)}`).join('，')}。`,
          rank.categories.map((c, i) => ({ key: c, name: c, value: Number(s.data[i] ?? 0) })),
          ['看完整排名', ...profile.suggestions.slice(0, 2)],
          profile,
        );
      }
    }

    if (/最高|最低|最多|最少|排名|哪个.*(高|低|多|少)/.test(q) && rank) {
      const s = this.pickSeries(q, rank.series) ?? rank.series[0];
      if (s && rank.categories.length) {
        const low = /最低|最少|哪个.*低|哪个.*少/.test(q);
        let idx = 0;
        s.data.forEach((v, i) => {
          if (low ? v < s.data[idx] : v > s.data[idx]) idx = i;
        });
        const value = s.data[idx];
        return this.answer(
          row,
          page,
          `${page.title}按「${s.name}」看，${rank.categories[idx]}${low ? '最低' : '最高'}，为 ${value}${this.unitOf(s.name)}。`,
          rank.categories.map((c, i) => ({ key: c, name: c, value: Number(s.data[i] ?? 0) })),
          ['看完整排名', ...profile.suggestions.slice(0, 2)],
          profile,
        );
      }
    }

    if (/构成|占比|结构|分布|分类/.test(q) && mixes.length) {
      const total = mixes.reduce((n, m) => n + Number(m.value || 0), 0) || 1;
      const top = mixes.reduce((a, b) => (Number(b.value) > Number(a.value) ? b : a), mixes[0]);
      return this.answer(
        row,
        page,
        `${page.title}共 ${mixes.length} 类，合计 ${total}。占比最高的是${top.name}，为 ${top.value}（${((Number(top.value) / total) * 100).toFixed(1)}%）。`,
        mixes.map((m) => ({ key: m.name, name: m.name, value: Number(m.value), ratio: Number(m.value) / total })),
        ['看分类明细', ...profile.suggestions.slice(0, 2)],
        profile,
      );
    }

    if (/报警|告警|异常|待处理|未处理|超时|预警|待办|处置/.test(q) && records.length) {
      const abnormal = records.filter((r) => !this.isNormal(r));
      const target = /未处理|超时|待处理|未完成/.test(q) ? abnormal : records;
      const status = this.statusBreakdown(target);
      const topRows = target.slice(0, 3).map((r) => this.rowTitle(r)).filter(Boolean);
      const text = target.length
        ? `${page.title}台账共 ${records.length} 条，当前命中 ${target.length} 条${/未处理|超时|待处理|未完成/.test(q) ? '待关注/未完成' : ''}记录${topRows.length ? `：${topRows.join('；')}` : ''}。`
        : `${page.title}台账共 ${records.length} 条，当前没有符合“未处理/超时”的记录。`;
      return this.answer(row, page, text, status, ['看完整台账', '转到后台处置', ...profile.suggestions.slice(0, 1)], profile);
    }

    if (/快报|简报|日报|专报|报告/.test(q)) {
      const kpiText = kpis.slice(0, 4).map((k) => `${k.label.replace(/^当前/, '')} ${k.value}${k.unit ?? ''}`).join('，');
      const abnormal = records.filter((r) => !this.isNormal(r));
      const firstAbnormal = abnormal.slice(0, 2).map((r) => this.rowTitle(r)).filter(Boolean).join('；');
      const series = trend?.series[0];
      const trendText = series && series.data.length > 1
        ? `${series.name}由 ${series.data[0]} 变化到 ${series.data[series.data.length - 1]}，整体${series.data[series.data.length - 1] >= series.data[0] ? '上行' : '下行'}。`
        : '当前样本不足以判断趋势。';
      const lines = [
        `【${page.title} · 项目快报】`,
        `一、核心指标：${kpiText || '本页暂无 KPI 数据'}。`,
        `二、待关注：台账 ${records.length} 条，待关注 ${abnormal.length} 条${firstAbnormal ? `，重点为${firstAbnormal}` : ''}。`,
        `三、趋势研判：${trendText}`,
        `四、处置建议：${profile.playbook}`,
      ];
      return this.answer(row, page, lines.join('\n'), [], ['看完整台账', ...profile.suggestions.slice(0, 2)], profile);
    }

    const clean = this.cleanQuestion(q);
    const kpiHits = kpis.filter((it) => {
      if (q.includes(it.label) || (clean.length >= 2 && it.label.includes(clean))) return true;
      const tail = it.label.slice(-2);
      return tail.length === 2 && clean.includes(tail);
    });
    if (kpiHits.length) {
      const text = kpiHits.length === 1
        ? `${page.title}「${kpiHits[0].label}」当前为 ${kpiHits[0].value}${kpiHits[0].unit ?? ''}。`
        : `${page.title}当前：${kpiHits.map((k) => `${k.label.replace(/^当前/, '')} ${k.value}${k.unit ?? ''}`).join('；')}。`;
      return this.answer(
        row,
        page,
        text,
        [],
        this.ruleSuggestions(page, profile),
        profile,
      );
    }

    if (/台账|明细|进度|项目|预算|清单/.test(q) && detailRows.length) {
      const text = detailRows.slice(0, 3).map((r) => this.formatRow(r, page)).filter(Boolean).join('；');
      return this.answer(
        row,
        page,
        `${page.title}明细共 ${detailRows.length} 条：${text || '暂无明细'}。`,
        detailRows.slice(0, 5).map((r, i) => ({ key: String(i), name: this.rowTitle(r) || `记录 ${i + 1}`, value: 1 })),
        ['看完整台账', ...profile.suggestions.slice(0, 2)],
        profile,
      );
    }

    return this.answer(row, page, this.contextLine(page, kpis, records, mixes, trend) || cap, [], this.ruleSuggestions(page, profile), profile);
  }

  private answer(
    row: StudioRow,
    page: StudioPage,
    text: string,
    breakdown: Array<{ key: string; name: string; value: number; ratio?: number }>,
    suggestions: string[],
    profile: Profile,
    fallback: string[] = [],
  ) {
    return {
      question: '',
      answer: text,
      intent: { metric: 'studio_page', level: null, siteId: page.pageId, from: null, to: null },
      numbers: { records: breakdown.length },
      breakdown,
      card: {
        definition: `数据口径：${row.name} / ${page.title} / 项目本地数据源`,
        range: '当前页面最新快照',
        sources: [`${row.name}·${page.title}`, row.industry],
        hits: breakdown.length,
        generatedAt: toLocalIso(toDbTime(new Date())),
      },
      suggestions: suggestions.length ? suggestions.slice(0, 3) : fallback.length ? fallback.slice(0, 3) : profile.suggestions.slice(0, 3),
    };
  }

  private pickPage(q: string, pages: StudioPage[], pageId: string | undefined, profile: Profile): StudioPage {
    const byAlias = pages.find((p) => {
      if (q.includes(p.title)) return true;
      const aliases = profile.aliases[p.pageId] ?? [];
      return aliases.some((a) => q.includes(a));
    });
    if (byAlias) return byAlias;
    return pages.find((p) => p.pageId === pageId) ?? pages[0];
  }

  private contextLine(page: StudioPage, kpis: KpiItem[], records: Row[], mixes: MixItem[], trend: TrendData | null): string {
    const parts = kpis.slice(0, 3).map((k) => `${k.label} ${k.value}${k.unit ?? ''}`);
    const abnormal = records.filter((r) => !this.isNormal(r));
    if (records.length) parts.push(`台账 ${records.length} 条，待关注 ${abnormal.length} 条`);
    if (mixes.length) parts.push(`构成以${mixes.reduce((a, b) => (b.value > a.value ? b : a)).name}为主`);
    if (trend?.series[0]?.data.length) {
      const s = trend.series[0];
      const b = s.data[s.data.length - 1];
      parts.push(`${s.name}最新 ${b}`);
    }
    return parts.length ? `${page.title}：${parts.join('，')}。` : '';
  }

  private capabilityAnswer(row: StudioRow, page: StudioPage, profile: Profile, kpis: KpiItem[]): string {
    const indicators = kpis.slice(0, 4).map((k) => k.label).join('、');
    return `我是${profile.employee}，当前服务「${row.name}」。已接入${page.title}${indicators ? `的${indicators}等指标` : ''}，可以回答本项目的指标、台账、报警处置、排名和趋势问题，不会串到其它行业的数据。`;
  }

  private ruleSuggestions(page: StudioPage, profile: Profile): string[] {
    if (page.pageId.includes('fire')) return ['当前火险等级和热点？', '火险点位哪几个待处理？', '防火物资是否够用？'];
    if (page.pageId.includes('patrol')) return ['哪个林场巡护完成率最低？', '今天巡护事件处置到哪一步？', '巡护里程趋势怎么样？'];
    if (page.pageId.includes('livestock')) return ['牲畜存栏结构如何？', '哪些圈舍温湿度异常？', '今日出栏和日增重多少？'];
    if (page.pageId.includes('ecology')) return ['生态修复项目进度如何？', '林地、草地、湿地占比？', '碳汇储量趋势怎么样？'];
    if (page.pageId.includes('pipeline')) return ['哪条管线压力最不稳定？', '管网报警分布如何？', '阀室点位都在哪里？'];
    if (page.pageId.includes('load')) return ['今天用气负荷峰值多少？', '各类用户用气占比？', '负荷趋势怎么样？'];
    if (page.pageId.includes('safety')) return ['当前有几条安全报警？', '哪些场站需要优先处置？', '可燃气体监测是否正常？'];
    if (page.pageId.includes('efficiency')) return ['各场站能耗排名如何？', '单耗趋势怎么样？', '节能重点在哪里？'];
    if (page.pageId.includes('hazard')) return ['重大危险源在线状态如何？', '哪些储罐需要关注？', '联锁报警有几条？'];
    if (page.pageId.includes('corridor')) return ['管廊有哪些异常？', '哪段管廊巡检未完成？', '泄漏监测是否正常？'];
    if (page.pageId.includes('env')) return ['环保排放有没有超标？', 'COD 和 SO₂ 最新值多少？', '哪家企业排放最高？'];
    if (page.pageId.includes('energy')) return ['哪个片区用能最高？', '能耗趋势怎么样？', '蒸汽和电力占比如何？'];
    return profile.suggestions.slice(0, 3);
  }

  private kpiItems(v: unknown): KpiItem[] {
    const o = v as { items?: Array<Record<string, unknown>> } | null;
    if (!o?.items?.length) return [];
    return o.items.map((it) => ({ label: String(it.label ?? ''), value: String(it.value ?? ''), unit: it.unit == null ? '' : String(it.unit) })).filter((x) => x.label);
  }

  private rows(v: unknown): Row[] {
    const o = v as { list?: Row[] } | null;
    return Array.isArray(o?.list) ? o!.list : [];
  }

  private mixItems(v: unknown): MixItem[] {
    if (!Array.isArray(v)) return [];
    return (v as Row[]).map((x) => ({ name: String(x.name ?? ''), value: Number(x.value ?? 0) })).filter((x) => x.name);
  }

  private rank(v: unknown): RankData | null {
    const o = v as RankData | null;
    return o && Array.isArray(o.categories) && Array.isArray(o.series) ? o : null;
  }

  private trend(v: unknown): TrendData | null {
    const o = v as TrendData | null;
    return o && Array.isArray(o.categories) && Array.isArray(o.series) ? o : null;
  }

  private nodes(v: unknown): Array<{ name: string; x: number; y: number; status?: string }> {
    const o = v as { nodes?: Array<Record<string, unknown>> } | null;
    if (!o?.nodes?.length) return [];
    return o.nodes.map((n) => ({ name: String(n.name ?? ''), x: Number(n.x ?? 0), y: Number(n.y ?? 0), status: String(n.status ?? '') })).filter((n) => n.name);
  }

  private pickSeries<T extends { name: string; data: number[] }>(q: string, series: T[]): T | null {
    return series.find((s) => q.includes(s.name.replace(/\(.*?\)/g, ''))) ?? null;
  }

  private statusOf(r: Row): string {
    return String(r.status ?? r.level ?? r.state ?? '');
  }

  private isNormal(r: Row): boolean {
    const s = this.statusOf(r);
    return /完成|正常|已关闭|闭环|closed|ok|online|在线/.test(s);
  }

  private statusBreakdown(rows: Row[]) {
    const map = new Map<string, number>();
    for (const r of rows) {
      const s = this.statusOf(r) || '未标注';
      map.set(s, (map.get(s) ?? 0) + 1);
    }
    const total = rows.length || 1;
    return [...map.entries()].map(([name, value]) => ({ key: name, name, value, ratio: value / total }));
  }

  private rowTitle(r: Row): string {
    return String(r.title ?? r.event ?? r.task ?? r.item ?? r.name ?? r.project ?? r.pen ?? r.place ?? '').trim();
  }

  private formatRow(r: Row, page: StudioPage): string {
    const cols = page.modules?.find((m) => m.dataset === 'detail')?.options?.columns ?? [];
    if (cols.length) {
      return cols.slice(0, 4).map((c) => `${c.label ?? c.prop}: ${String(r[String(c.prop ?? '')] ?? '—')}`).join('，');
    }
    return Object.entries(r).slice(0, 4).map(([k, v]) => `${k}: ${String(v)}`).join('，');
  }

  private statusText(s: string): string {
    return ({ ok: '正常', warn: '告警', fault: '故障/离线', normal: '正常', warning: '告警' } as Record<string, string>)[s] ?? (s || '未知');
  }

  private unitOf(name: string): string {
    const m = name.match(/\(([^)]+)\)/);
    return m?.[1] ?? '';
  }

  private cleanQuestion(q: string): string {
    return q.replace(/[？?，,。！!、]/g, '').replace(/今天|今日|当前|现在|本月|多少|几条|几个|几起|情况|怎么样|如何/g, '').trim();
  }

  private json<T>(s: string, fallback: T): T {
    try { return JSON.parse(s) as T; } catch { return fallback; }
  }
}
