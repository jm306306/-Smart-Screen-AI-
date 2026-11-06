import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from './db/database.service';
import { toDbTime, toLocalIso } from './db/time.util';
import { TopologyService } from './topology.service';

interface AlarmRow {
  id: string;
  tenant_id: string;
  event_type: string;
  site_id: string | null;
  asset_id: string | null;
  point_id: string | null;
  link_id: string | null;
  level: string;
  type_code: string | null;
  type_name: string | null;
  status: string;
  occur_time: string;
  title: string | null;
  detail: string | null;
  trigger_value: number | null;
  threshold: string | null;
}

const CAUSE_LIBRARY: Array<{ match: RegExp; causes: Array<[string, number]> }> = [
  { match: /ESD|联锁|紧急切断|shutdown/i, causes: [['联锁条件真实触发（超压/超温/泄漏）', 0.34], ['现场仪表误报导致误联锁', 0.3], ['ESD 按钮或回路误动', 0.22], ['PLC 逻辑或接线故障', 0.14]] },
  { match: /振动|轴承|机组/, causes: [['轴承磨损或点蚀', 0.4], ['联轴器对中不良', 0.28], ['喘振或工况偏离', 0.2], ['润滑油温/油压异常', 0.12]] },
  { match: /压力|憋压|超压/, causes: [['上游供气压力波动', 0.34], ['引压管积液或堵塞', 0.3], ['调压阀卡涩/开度异常', 0.24], ['下游用气骤减导致憋压', 0.12]] },
  { match: /流量|输量/, causes: [['下游用气量骤增', 0.36], ['阀门误动或开度不足', 0.28], ['管线泄漏', 0.22], ['计量偏差', 0.14]] },
  { match: /温度|过热/, causes: [['冷却系统效率下降', 0.36], ['负荷过高', 0.3], ['环境温度影响', 0.2], ['温度传感器漂移', 0.14]] },
  { match: /通信|离线|中断/, causes: [['网关或交换机掉线', 0.36], ['现场供电中断', 0.28], ['链路/光纤中断', 0.22], ['采集程序假死', 0.14]] },
  { match: /泄漏|可燃|硫化氢|气体/, causes: [['密封件失效', 0.32], ['管壁腐蚀穿孔', 0.26], ['第三方施工破坏', 0.24], ['阀门内漏', 0.18]] },
];

const FORBIDDEN_ACTIONS = ['close_valve', 'open_valve', 'start_pump', 'stop_pump', 'reset_plc'];

@Injectable()
export class DiagnosisService {
  constructor(private readonly db: DatabaseService, private readonly topology: TopologyService) {}

  diagnose(alarmId: string, tenantId = 'local-bjgd') {
    const alarm = this.db.get<AlarmRow>(
      `SELECT * FROM event WHERE id = ? AND tenant_id = ? AND event_type = 'alarm'`,
      alarmId, tenantId,
    );
    if (!alarm) throw new NotFoundException(`报警不存在：${alarmId}`);

    const site = alarm.site_id ? this.siteOf(alarm.site_id) : null;
    const asset = alarm.asset_id ? this.assetOf(alarm.asset_id) : null;
    const point = alarm.point_id ? this.pointOf(alarm.point_id) ?? null : null;

    const signal = this.readSignal(alarm, point);
    const history = this.samePointHistory(alarm);
    const knowledge = this.matchKnowledge(alarm);
    const impact = this.assessImpact(alarm);
    const causes = this.rankCauses(alarm, signal, history, knowledge);

    const confidence = this.confidence(signal, history, knowledge);
    const checklistOnly = confidence < 0.5;

    const sop = this.buildSop(alarm, knowledge);
    const similar = this.similarCases(alarm);

    const evidenceCard = {
      sources: [
        signal.hasReading ? '实时测点' : '台账（无实时读数）',
        history.length ? '同点位历史报警' : '',
        knowledge.length ? '规程/案例库' : '',
        impact.nodes.length ? '拓扑影响面' : '',
      ].filter(Boolean),
      pointId: alarm.point_id,
      readings: signal.samples,
      window: signal.window,
      hits: history.length + knowledge.length,
      generatedAt: toLocalIso(toDbTime(new Date())),
    };

    return {
      alarm: {
        id: alarm.id,
        level: alarm.level,
        levelText: this.levelText(alarm.level),
        typeName: alarm.type_name,
        title: alarm.title,
        status: alarm.status,
        occurTime: toLocalIso(alarm.occur_time),
        site: site?.name ?? null,
        asset: asset?.name ?? null,
        point: point ? (point.name === point.metric ? point.name : `${point.name}（${point.metric}）`) : null,
      },
      conclusion: {
        text: checklistOnly
          ? '证据不足，暂不下结论，先按排查清单核实'
          : `${alarm.type_name ?? '报警'}${signal.hasReading ? '，实时测点已确认越限' : '，但缺少实时读数'}；优先怀疑${causes[0].cause}`,
        confidence,
        confidenceText: `${Math.round(confidence * 100)}%`,
        checklistOnly,
        basis: signal.basis,
      },
      rootCauses: checklistOnly ? [] : causes,
      checklist: checklistOnly ? this.checklist(alarm) : [],
      impact,
      sop,
      similar,
      actions: this.availableActions(alarm),
      forbidden: FORBIDDEN_ACTIONS.map((action) => ({
        action,
        allowed: false,
        requiresOperationTicket: true,
        note: '控制类动作必须走操作票，AI 不直连 PLC/RTU/DCS',
      })),
      card: evidenceCard,
      disclaimer: '研判由规则+数据生成，用于辅助决策；置信度不足时只给排查清单，不替代现场判断。',
    };
  }

  // ---- 证据采集 ----

  private readSignal(alarm: AlarmRow, point: PointRow | null) {
    const window = '近 24 小时';
    if (!alarm.point_id || !point) {
      return { hasReading: false, samples: 0, window, basis: ['报警未关联测点，无法用实时数据确认'], latest: null as number | null, min: null as number | null, max: null as number | null, trend: null as string | null, outOfRange: false, mismatch: false };
    }
    const since = toDbTime(new Date(Date.now() - 24 * 3600 * 1000));
    const rows = this.db.all<{ ts: string; value: number | null }>(
      `SELECT ts, value FROM reading WHERE point_id = ? AND ts >= ? ORDER BY ts`,
      alarm.point_id, since,
    );
    const values = rows.map((r) => Number(r.value)).filter((v) => Number.isFinite(v));
    if (!values.length) {
      return { hasReading: false, samples: 0, window, basis: ['测点存在但近 24 小时无有效读数，疑似通讯或采集问题'], latest: null, min: null, max: null, trend: null, outOfRange: false, mismatch: false };
    }
    const latest = values[values.length - 1];
    const first = values[0];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const delta = latest - first;
    const trend = Math.abs(delta) < 0.05 ? '平稳' : delta > 0 ? '上升' : '下降';
    const topic = this.metricTopic(alarm.type_name ?? '');
    const mismatch = !!topic && !!point.metric && !topic.test(point.metric);
    const outOfRange =
      (point.normal_max != null && latest > point.normal_max) ||
      (point.normal_min != null && latest < point.normal_min);

    const basis = [
      `最新值 ${latest}${point.unit ?? ''}（正常范围 ${point.normal_min ?? '-'} ~ ${point.normal_max ?? '-'}）`,
      `24h 区间 ${min} ~ ${max}，趋势${trend}`,
      outOfRange && !mismatch ? '当前值已超出正常范围，实时证据支持报警成立' : '当前值未超正常范围，需复核阈值与仪表',
      ...(mismatch ? [`注意：报警类型（${alarm.type_name}）与关联测点（${point.metric}）不匹配，实时证据只能部分采信`] : []),
    ];
    return { hasReading: true, samples: values.length, window, basis, latest, min, max, trend, outOfRange, mismatch };
  }

  private samePointHistory(alarm: AlarmRow): Array<{ id: string; occurTime: string; status: string; typeName: string | null }> {
    if (!alarm.point_id) return [];
    const rows = this.db.all<{ id: string; occur_time: string; status: string; type_name: string | null }>(
      `SELECT id, occur_time, status, type_name FROM event
       WHERE tenant_id = ? AND event_type = 'alarm' AND point_id = ? AND id <> ?
         AND occur_time >= ? ORDER BY occur_time DESC LIMIT 5`,
      alarm.tenant_id,
      alarm.point_id,
      alarm.id,
      toDbTime(new Date(Date.now() - 30 * 24 * 3600 * 1000)),
    );
    return rows.map((r) => ({
      id: r.id,
      occurTime: toLocalIso(r.occur_time) ?? r.occur_time,
      status: r.status,
      typeName: r.type_name,
    }));
  }

  private matchKnowledge(alarm: AlarmRow): Array<{ id: string; title: string; docType: string | null; content: string | null }> {
    const keys = [alarm.type_name ?? '', alarm.type_code ?? ''].filter(Boolean);
    const rows = this.db.all<{ id: string; title: string; doc_type: string | null; content: string | null }>(
      `SELECT id, title, doc_type, content FROM knowledge_doc WHERE tenant_id = ?`,
      alarm.tenant_id,
    );
    return rows
      .filter((r) => keys.some((k) => `${r.title}${r.content ?? ''}`.includes(k)) ||
        (/振动/.test(alarm.type_name ?? '') && /振动/.test(r.title)) ||
        (/压力/.test(alarm.type_name ?? '') && /压力|引压/.test(r.title)) ||
        (/泄漏|气体/.test(alarm.type_name ?? '') && /泄漏|硫化氢/.test(r.title)) ||
        (/流量/.test(alarm.type_name ?? '') && /流量|输气/.test(r.title)))
      .slice(0, 4)
      .map((r) => ({ id: r.id, title: r.title, docType: r.doc_type, content: r.content }));
  }

  private assessImpact(alarm: AlarmRow) {
    if (!alarm.site_id) {
      return { nodes: [], links: [], summary: '未关联站点，影响面待现场确认' };
    }
    const trace = this.topology.trace(alarm.site_id, 'downstream', 3, alarm.tenant_id);
    const nodes = trace.nodes.filter((n) => n.id !== alarm.site_id);
    const linkInfo = alarm.link_id
      ? this.db.get<{ id: string; name: string; capacity: number | null }>(
          `SELECT id, name, capacity FROM link WHERE id = ?`,
          alarm.link_id,
        )
      : null;
    return {
      nodes: nodes.map((n) => ({ id: n.id, name: n.name, hop: n.depth })),
      links: trace.links ?? [],
      link: linkInfo,
      summary: linkInfo
        ? `涉及管线 ${linkInfo.name}，下游 ${nodes.length} 个站点`
        : nodes.length
          ? `下游 ${nodes.length} 个站点可能受影响（${nodes.map((n) => n.name).join('、')}）`
          : '未发现下游影响站点',
    };
  }

  // ---- 推理 ----

  private rankCauses(alarm: AlarmRow, signal: ReturnType<DiagnosisService['readSignal']>, history: unknown[], knowledge: unknown[]) {
    const typeText = `${alarm.type_name ?? ''}${alarm.title ?? ''}`;
    const lib = CAUSE_LIBRARY.find((c) => c.match.test(typeText)) ?? {
      causes: [['工艺参数波动', 0.4], ['仪表或采集异常', 0.3], ['设备本体故障', 0.2], ['外部工况变化', 0.1]] as Array<[string, number]>,
    };

    let boostFirst = 0;
    const evidence: string[] = [];
    if (signal.hasReading && signal.outOfRange) {
      evidence.push(`实时测点最新值 ${signal.latest} 已越限`);
    } else if (!signal.hasReading) {
      evidence.push('缺少实时读数，仪表/通讯因素权重上调');
    }
    if (history.length) evidence.push(`近 30 天同点位报警 ${history.length} 次`);
    const caseDoc = (knowledge as Array<{ title: string }>).find((k) => /案例|case/i.test(k.title));
    if (caseDoc) {
      evidence.push(`命中历史案例：${caseDoc.title}`);
      boostFirst += 0.08;
    }
    if (signal.trend === '上升' || signal.trend === '下降') boostFirst += 0.05;

    const raw = lib.causes.map(([cause, p], i) => ({
      cause,
      probability: Number(Math.min(0.9, p + (i === 0 ? boostFirst : 0)).toFixed(2)),
      evidence,
    }));
    const total = raw.reduce((s, c) => s + c.probability, 0);
    return raw.map((c) => ({ ...c, probability: Number((c.probability / total).toFixed(2)) }));
  }

  private confidence(signal: ReturnType<DiagnosisService['readSignal']>, history: unknown[], knowledge: unknown[]): number {
    if (!signal.hasReading) return 0.38;
    let c = 0.62;
    if (signal.outOfRange) c += 0.18;
    if (signal.samples >= 12) c += 0.06;
    if (signal.mismatch) c -= 0.14;
    if (history.length) c += 0.06;
    if (knowledge.length) c += 0.04;
    return Number(Math.min(0.93, c).toFixed(2));
  }

  private checklist(alarm: AlarmRow): Array<{ item: string; owner: string }> {
    return [
      { item: `核对 ${alarm.point_id ?? '关联测点'} 就地仪表与远传读数是否一致`, owner: '仪表班' },
      { item: '检查同设备/相邻测点是否同步异常，排除单点故障', owner: '值班员' },
      { item: '确认通讯链路与采集程序状态（是否断点、假死）', owner: '自动化班' },
      { item: '调取现场视频或安排巡检，确认有无泄漏、异响、异味', owner: '巡检班' },
    ];
  }

  private buildSop(alarm: AlarmRow, knowledge: Array<{ id: string; title: string; content: string | null }>) {
    if (/ESD|联锁|紧急切断/i.test(`${alarm.type_name ?? ''}${alarm.title ?? ''}`)) {
      return {
        source: '内置 SOP-SAFE-01 联锁处置（控制类动作必须走操作票）',
        steps: [
          { step: 1, text: '读取联锁首出（First Out），确认触发条件与时间顺序', limit: '5 分钟' },
          { step: 2, text: '核对超压/超温/泄漏等工艺参数，判断真实触发还是仪表误报', limit: '10 分钟' },
          { step: 3, text: '现场确认无泄漏、无明火、人员到位后方可复位', limit: '15 分钟' },
          { step: 4, text: '联锁复位由值班长发起操作票、双人复核、调度批准', limit: '审批后执行' },
          { step: 5, text: '逐步恢复负荷，30 分钟内复核压力/振动趋势', limit: '30 分钟' },
        ],
      };
    }
    const doc = knowledge.find((k) => /SOP/i.test(k.title));
    if (doc?.content) {
      const steps = doc.content
        .replace(/^.*?步骤：/, '')
        .split(/[；;]|\d\)\s*/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 5);
      return {
        source: `${doc.id} ${doc.title}`,
        steps: steps.map((s, i) => ({ step: i + 1, text: s, limit: this.timeLimit(alarm.level) })),
      };
    }
    return {
      source: '通用处置模板（未命中专项 SOP）',
      steps: [
        { step: 1, text: `确认报警：${this.levelText(alarm.level)}须 ${alarm.level === 'L1' ? '5' : '15'} 分钟内响应`, limit: '响应' },
        { step: 2, text: '核对实时测点与相邻测点趋势，排除仪表故障', limit: '10 分钟' },
        { step: 3, text: '按影响面通知下游站点并做好工况调整准备', limit: '15 分钟' },
        { step: 4, text: '现场确认后执行处置；涉及控制类操作走操作票', limit: '30 分钟' },
      ],
    };
  }

  private similarCases(alarm: AlarmRow) {
    const rows = this.db.all<{ id: string; occur_time: string; title: string | null; status: string }>(
      `SELECT id, occur_time, title, status FROM event
       WHERE tenant_id = ? AND event_type = 'alarm' AND type_name = ? AND id <> ?
         AND status IN ('closed','false_positive') ORDER BY occur_time DESC LIMIT 3`,
      alarm.tenant_id, alarm.type_name ?? '', alarm.id,
    );
    return rows.map((r) => ({
      id: r.id,
      occurTime: toLocalIso(r.occur_time),
      title: r.title,
      status: r.status,
      resolution: r.status === 'false_positive' ? '历史判定为误报' : '已关闭，处置记录见工单',
    }));
  }

  private availableActions(alarm: AlarmRow) {
    const map: Record<string, string[]> = {
      active: ['ack', 'assign', 'shelve', 'mark_false'],
      ack: ['close', 'assign', 'shelve', 'mark_false'],
      shelved: ['assign', 'close'],
    };
    return (map[alarm.status] ?? []).map((action) => ({
      action,
      allowed: true,
      requiresApproval: action === 'close' || action === 'mark_false',
    }));
  }

  private metricTopic(typeName: string): RegExp | null {
    if (/振动/.test(typeName)) return /vibration|振动/;
    if (/温度/.test(typeName)) return /temperature|temp|温度/;
    if (/压力/.test(typeName)) return /pressure|压力/;
    if (/流量/.test(typeName)) return /flow|流量/;
    if (/硫化氢|气体/.test(typeName)) return /h2s|gas|气体|硫化氢/;
    return null;
  }

  private timeLimit(level: string) {
    return level === 'L1' ? '5 分钟确认 / 30 分钟处置' : level === 'L2' ? '15 分钟确认 / 2 小时处置' : '4 小时内处置';
  }

  private levelText(level: string) {
    return ({ L1: '一级', L2: '二级', L3: '三级', L4: '四级' } as Record<string, string>)[level] ?? level;
  }

  private siteOf(id: string) {
    return this.db.get<{ id: string; name: string }>('SELECT id, name FROM site WHERE id = ?', id);
  }

  private assetOf(id: string) {
    return this.db.get<{ id: string; name: string; type: string | null }>('SELECT id, name, asset_type AS type FROM asset WHERE id = ?', id);
  }

  private pointOf(id: string) {
    return this.db.get<PointRow>('SELECT * FROM point WHERE id = ?', id);
  }
}

interface PointRow {
  id: string;
  name: string;
  metric: string;
  unit: string | null;
  normal_min: number | null;
  normal_max: number | null;
}
