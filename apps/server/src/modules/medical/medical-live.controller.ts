import { BadRequestException, Body, Controller, Get, NotFoundException, OnModuleInit, Param, Post, Query, Req, Res } from '@nestjs/common';
import { AdminService } from '../admin/admin.service';
import { MedicalAnalyticsService } from './medical-analytics.service';
import { MedicalStoreService } from './medical-store.service';
import { renderImagingReportPdf } from './imaging-report.pdf';
import { renderStudyReportPdf } from './study-report.pdf';
import { RPT, reportDigest, reportVerifyUrl } from './imaging-report.data';
import { checkRevisable, checkSignable, digestOf, makeReports, nowText, reportNoOf, reviseReport, voidReport } from './report-workflow';
import { qcOnRevise, qcOnVoid, qcStats, type QcItem } from './report-qc';
import QRCode = require('qrcode');

/**
 * 互联网医院 · 患者端与大屏的实时联动
 *
 * 患者端每完成一个动作（挂号 / 问诊 / 看报告），POST 一条事件到这里；
 * 大屏与联动演示页轮询 GET /api/medical/live 拿到最新计数与事件流。
 * 内存态即可满足演示：进程重启回到种子值，不落库、不影响其它业务数据。
 */
type EventType = 'register' | 'consult' | 'report' | 'triage' | 'pay' | 'aiRead' | 'critical' | 'rx';

interface MedicalEvent {
  id: number;
  type: EventType;
  text: string;
  patient: string;
  dept: string;
  at: string;
}

/** 质控条目落库：同一条规则对同一报告只记一次，避免反复修订刷屏 */
function pushQc(item: Omit<QcItem, 'id'> | null) {
  if (!item) return;
  const dup = state.qc.find((i) => i.studyNo === item.studyNo && i.rule === item.rule && i.status === 'open');
  if (dup) {
    dup.title = item.title;
    dup.detail = item.detail;
    dup.at = item.at;
    return;
  }
  state.qcSeq += 1;
  state.qc.unshift({ ...item, id: state.qcSeq });
  state.qc = state.qc.slice(0, 60);
}

const REVISE_MSG: Record<string, string> = {
  STUDY_NOT_FOUND: '未找到该检查号',
  REPORT_VOIDED: '该报告已撤回，不能修订；请重新出具',
  NOT_ISSUED: '报告尚未签发，先签发再修订',
  REASON_TOO_SHORT: '修订原因至少 8 个字，需记录在案',
  FINDING_TOO_SHORT: '检查所见不足 20 字',
  IMPRESSION_REQUIRED: '请选择检查结论',
  NO_CHANGE: '所见与结论均未改动，无需出新版本',
};

const TYPE_LABEL: Record<EventType, string> = {
  register: '预约挂号',
  consult: '在线问诊',
  report: '报告解读',
  triage: '智能导诊',
  pay: '诊间支付',
  aiRead: '检验 AI 解读',
  critical: '危急值处置',
  rx: '处方流转',
};

/**
 * 电子处方 → 药品配送
 *
 * 一张处方在「医生开方 → 支付药费 → 药师审方 → 药房配药 → 发货 → 派送 → 签收」之间流转，
 * 每次推进都落一条患者提醒 + 一条大屏事件，患者端 / 医生端 / 大屏看到的是同一份状态。
 */
type RxStage = 'unpaid' | 'reviewing' | 'dispensing' | 'shipped' | 'delivering' | 'done';

interface RxDrug {
  name: string;
  spec: string;
  usage: string;
  qty: number;
  days: number;
  price: number;
}

interface RxLogistics {
  carrier: string;
  waybill: string;
  courier: string;
  phone: string;
  eta: string;
  address: string;
}

interface RxNode {
  stage: RxStage;
  at: string;
  name: string;
  note: string;
}

interface Prescription {
  id: string;
  no: string;
  patient: string;
  genderAge: string;
  doctor: string;
  dept: string;
  dx: string;
  stage: RxStage;
  drugFee: number;
  insureFee: number;
  selfFee: number;
  deliveryFee: number;
  issuedAt: string;
  validUntil: string;
  drugs: RxDrug[];
  logistics: RxLogistics;
  timeline: RxNode[];
}

const RX_STAGES: RxStage[] = ['unpaid', 'reviewing', 'dispensing', 'shipped', 'delivering', 'done'];

const RX_NODE: Record<RxStage, { name: string; note: string }> = {
  unpaid: { name: '医生开方', note: '心血管内科 张* 医师电子签名' },
  reviewing: { name: '药师审方', note: '双人复核 · 配伍禁忌与剂量校验' },
  dispensing: { name: '药房配药', note: '药品拣选 · 条码复核出库' },
  shipped: { name: '已发货', note: '顺丰同城 已揽收 · 全程 15–25 ℃ 温控' },
  delivering: { name: '派送中', note: '骑手 陈师傅 · 距您 2.4 km' },
  done: { name: '已签收', note: '本人签收 · 用药提醒已开启' },
};

/** 重新开方时清掉上一轮的处方/配送提醒，消息中心只保留一条完整时间线 */
const RX_TITLES = new Set<string>([
  '电子处方已开具 · 待支付药费',
  '处方已提交药师审方',
  '处方审核通过 · 药房配药中',
  '药品已发货 · 顺丰同城',
  '药品派送中',
  '药品已签收',
]);

const RX_NOTICE: Partial<Record<RxStage, { title: string; desc: string }>> = {
  unpaid: {
    title: '电子处方已开具 · 待支付药费',
    desc: '苯磺酸氨氯地平片 5mg × 28 片，药师将在支付后开始审方，处方 48 小时内有效。',
  },
  reviewing: {
    title: '处方已提交药师审方',
    desc: '审方药师 王* · 双人复核配伍禁忌与剂量，预计 10 分钟内完成。',
  },
  dispensing: {
    title: '处方审核通过 · 药房配药中',
    desc: '药师已双签，药房开始调配，预计 15 分钟出库，出库后短信通知运单号。',
  },
  shipped: {
    title: '药品已发货 · 顺丰同城',
    desc: '运单 SF 7482 0193 6621，全程温控，预计今日 18:00 前送达。',
  },
  delivering: {
    title: '药品派送中',
    desc: '骑手 陈师傅 距您 2.4 km，预计 30 分钟内送达，请保持电话畅通。',
  },
  done: {
    title: '药品已签收',
    desc: '签收人 李*明 本人 · 包装完好、常温核验通过，用药提醒已开启。',
  },
};


interface LiveNotice {
  id: number;
  level: 'critical' | 'info';
  title: string;
  desc: string;
  patient: string;
  at: string;
}

/** 演示用处方：与患者端问诊页、缴费页同金额口径（药费 32.60 = 医保 19.56 + 自付 13.04） */
/** 处方号按当日日期生成，避免演示时出现与"今天"不符的历史处方号 */
function rxNo(): { id: string; no: string } {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return { id: `rx-${ymd}-0086`, no: `RX ${ymd} 0086` };
}

/** 处方有效期：开方后 48 小时 */
function validUntilText(hours = 48): string {
  const d = new Date(Date.now() + hours * 3600 * 1000);
  const p2 = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

function makePrescription(at: string = nowHm()): Prescription {
  const { id, no } = rxNo();
  return {
    id,
    no,
    patient: '李*明',
    genderAge: '男 · 42 岁',
    doctor: '李慧敏 · 主任医师',
    dept: '心血管内科',
    dx: '原发性高血压 1 级（中危）',
    stage: 'unpaid',
    drugFee: 32.6,
    insureFee: 19.56,
    selfFee: 13.04,
    deliveryFee: 0,
    issuedAt: at,
    validUntil: validUntilText(),
    drugs: [
      {
        name: '苯磺酸氨氯地平片',
        spec: '5mg × 28 片 / 盒',
        usage: '口服 · 每日 1 次 · 每次 1 片 · 晨起服用',
        qty: 1,
        days: 28,
        price: 32.6,
      },
    ],
    logistics: {
      carrier: '顺丰同城 · 医药专送',
      waybill: 'SF 7482 0193 6621',
      courier: '陈师傅',
      phone: '138****6621',
      eta: '今日 18:00 前送达',
      address: '北京市朝阳区 **** 小区 3 号楼 2 单元 502（门牌已隐藏）',
    },
    timeline: [{ stage: 'unpaid', at, name: RX_NODE.unpaid.name, note: RX_NODE.unpaid.note }],
  };
}

/** 种子事件时间按"多少分钟前"生成：写死 15:54 会在上午启动时产生未来事件，压在真实事件之上 */
function hmAgo(minutesAgo: number): string {
  const d = new Date(Date.now() - minutesAgo * 60_000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return hh + ':' + mm;
}

const state = {
  seq: 6,
  counters: {
    outpatient: 8642,
    consult: 2860,
    aiRead: 1204,
    queue: 12,
    register: 4120,
    triage: 986,
  },
  notices: [] as LiveNotice[],
  reports: makeReports(),
  /** 报告质控条目：修订/撤回触发的待办，可关闭但不可删除 */
  qc: [] as QcItem[],
  qcSeq: 0,
  prescription: makePrescription(),
  events: [
    { id: 6, type: 'report' as EventType, text: '血常规解读完成，提示 3 项异常', patient: '李*明', dept: '检验科', at: hmAgo(3) },
    { id: 5, type: 'consult' as EventType, text: '图文问诊接入，医生 3 分钟内接诊', patient: '王**', dept: '心血管内科', at: hmAgo(6) },
    { id: 4, type: 'register' as EventType, text: '预约 12-19 09:30 专家号', patient: '赵**', dept: '神经内科', at: hmAgo(10) },
    { id: 3, type: 'triage' as EventType, text: '智能导诊推荐心血管内科（匹配 92%）', patient: '周**', dept: '心血管内科', at: hmAgo(15) },
    { id: 2, type: 'pay' as EventType, text: '诊间支付完成，自付 20.00 元', patient: '陈**', dept: '门诊收费', at: hmAgo(22) },
    { id: 1, type: 'consult' as EventType, text: '视频问诊结束，开具电子处方 1 张', patient: '刘**', dept: '内分泌科', at: hmAgo(30) },
    { id: 0, type: 'register' as EventType, text: '当日挂号，候诊 23 分钟', patient: '吴**', dept: '呼吸内科', at: hmAgo(39) },
    { id: -1, type: 'report' as EventType, text: '胸部 CT AI 初筛完成：肺结节 6mm', patient: '孙**', dept: '影像科', at: hmAgo(47) },
    { id: -2, type: 'triage' as EventType, text: '智能导诊推荐内分泌科（匹配 86%）', patient: '郑**', dept: '内分泌科', at: hmAgo(55) },
    { id: -3, type: 'consult' as EventType, text: '慢病续方申请，药师审方通过', patient: '钱**', dept: '全科医学', at: hmAgo(61) },
    { id: -4, type: 'pay' as EventType, text: '住院预交金线上续缴 3,000 元', patient: '冯**', dept: '住院处', at: hmAgo(75) },
    { id: -5, type: 'report' as EventType, text: '检验结果异常解读：白细胞 11.2', patient: '何**', dept: '检验科', at: hmAgo(88) },
  ] as MedicalEvent[],
};

/** "HH:mm" → 当日分钟数 */
function hmToMin(hm: string): number {
  const [h, m] = hm.split(':').map((v) => Number(v));
  return h * 60 + m;
}

/** 当日分钟数 → "HH:mm" */
function minToHm(min: number): string {
  const v = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
}

function nowHm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

@Controller('medical')
export class MedicalLiveController implements OnModuleInit {
  constructor(
    private readonly admin: AdminService,
    private readonly store: MedicalStoreService,
    private readonly analytics: MedicalAnalyticsService,
  ) {}

  /** 启动时把持久化的医疗态合并回来；库里没有记录时保持种子数据 */
  onModuleInit(): void {
    this.store.hydrate(state);
  }

  /** 写操作后落一次快照：重启不清零，演示不用每次重放 */
  private persist(): void {
    this.store.save(state);
  }

  /** 医疗写入留痕：主体取自会话（AuthGuard 注入 req.user），不再信任请求体里的 actor */
  private trail(req: any, action: string, targetType: string, targetId: string, params: unknown) {
    const actor = req?.user?.name ?? req?.user?.sub ?? 'unknown';
    const ip = String(req?.headers?.['x-forwarded-for'] ?? req?.ip ?? '-').split(',')[0].trim();
    this.admin.audit(actor, action, targetType, targetId, { ...(params as object), role: req?.user?.role }, 'ok', ip);
  }

  @Get('live')
  live() {
    const c = state.counters;
    return {
      code: 200,
      data: {
        updatedAt: nowHm(),
        counters: [
          { label: '今日门诊', value: c.outpatient.toLocaleString('zh-CN'), unit: '人次' },
          { label: '在线问诊', value: c.consult.toLocaleString('zh-CN'), unit: '单' },
          { label: 'AI 报告解读', value: c.aiRead.toLocaleString('zh-CN'), unit: '份' },
          { label: '待接诊队列', value: String(c.queue), unit: '人' },
        ],
        totals: c,
        // 按 HH:mm 倒序（同分钟按 id 倒序）：签发等新事件插到种子事件之上时，时间轴才不会倒挂
        events: [...state.events]
          .sort((a, b) => hmToMin(b.at) - hmToMin(a.at) || b.id - a.id)
          .slice(0, 9),
      },
    };
  }

  /**
   * 大屏子页取数：/api/medical/analytics/<页面>/<区域>
   *
   * 返回的是**已经按组件形态组织好**的数据（FreeStatCard 要 items、FreeChart 要 series、
   * FreeTable 要 list），前端不需要 dataPath 猜字段。数据来自库里的业务日聚合快照，
   * 同一业务日重复请求结果一致；未定义的区域返回 404，避免"随便给点数据"的兜底。
   */
  @Get('analytics/:page/:region')
  analyticsOf(@Param('page') page: string, @Param('region') region: string) {
    // 报告质控台不看"业务日聚合"，看的是**当前工作流状态**：谁签了几份、哪份在改、质控队列还开着几条。
    // 这类数据必须直接读内存/库里的医疗态，才可能和医生端刚点的"修订/撤回"对上；
    // 走种子快照会出现"医生端改了、大屏还是昨天的数"。
    const r = page === 'nav5' ? this.nav5Region(region) : this.analytics.region(page, region);
    if (!r) {
      throw new NotFoundException({
        code: 404,
        message: `未定义的大屏取数：${page}/${region}`,
      });
    }
    return r;
  }

  /** 报告质控台的实时取数（口径全部来自 state.reports / state.qc，不造数） */
  private nav5Region(region: string): { code: number; data: unknown } | null {
    const stats = qcStats(state.reports, state.qc);
    const RULE: Record<string, string> = {
      REPEAT_REVISE: '反复修订',
      QUICK_RETRACT: '30 min 撤回',
      RETRACT: '常规撤回',
    };
    const day = (at?: string) => (at ?? '').slice(5, 10); // 'YYYY-MM-DD HH:mm' → 'MM-DD'
    const days: string[] = [];
    const bizEnd = MedicalAnalyticsService.BIZ_DATE;
    const end = new Date(`${bizEnd}T00:00:00`);
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(end.getTime() - i * 86400000);
      days.push(`${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    }

    switch (region) {
      case 's1':
        return {
          code: 200,
          data: {
            items: [
              { label: '待处理', value: `${stats.openCount} 条` },
              { label: '已闭环', value: `${stats.closedCount} 条` },
              { label: '修订率', value: `${stats.reviseRate}%` },
            ],
          },
        };
      case 's2': {
        const qcRows = state.qc
          .slice()
          .sort((x, y) => (x.status === y.status ? y.id - x.id : x.status === 'open' ? -1 : 1))
          .map((q) => ({
            no: q.reportNo,
            rule: RULE[q.rule] ?? q.rule,
            status: q.status === 'open' ? '待处理' : '已闭环',
          }));
        const inQc = new Set(state.qc.map((q) => q.reportNo));
        // 台账要能回答"这一期质控覆盖了哪些报告"，所以把没有命中的报告也列出来，标注无异常
        const clean = state.reports
          .filter((r) => r.reportNo && !inQc.has(r.reportNo))
          .map((r) => ({ no: r.reportNo as string, rule: '无异常', status: '—' }));
        return { code: 200, data: { list: [...qcRows, ...clean] } };
      }
      case 's3': {
        // 修订原因分布：按质控规则聚合（规则就是"为什么被拎出来"的成因分类）。
        // 三类规则固定全量输出、命中 0 也保留：只有条目的分类被删掉时，
        // 看的人会以为"系统没有这条规则"，而不是"这期没触发"。
        const data = Object.keys(RULE).map((k) => ({
          name: RULE[k],
          value: state.qc.filter((q) => q.rule === k).length,
        }));
        data.sort((a, b) => b.value - a.value);
        return { code: 200, data: { series: [{ name: '条数', data }] } };
      }
      case 's7':
        return {
          code: 200,
          data: {
            list: state.reports
              .filter((r) => r.reportNo)
              .slice()
              .sort((x, y) => String(y.issuedAt ?? '').localeCompare(String(x.issuedAt ?? '')))
              .map((r) => ({ no: r.reportNo as string, at: (r.issuedAt ?? '').slice(5) })),
          },
        };
      case 's8': {
        const issued = days.map(
          (d) => state.reports.filter((r) => r.reportNo && day(r.issuedAt) === d).length,
        );
        const revised = days.map(
          (d) => state.qc.filter((q) => q.rule === 'REPEAT_REVISE' && day(q.at) === d).length,
        );
        const voided = days.map(
          (d) =>
            state.qc.filter(
              (q) => (q.rule === 'QUICK_RETRACT' || q.rule === 'RETRACT') && day(q.at) === d,
            ).length,
        );
        return {
          code: 200,
          data: {
            categories: days,
            series: [
              { name: '签发', data: issued },
              { name: '修订', data: revised },
              { name: '撤回', data: voided },
            ],
          },
        };
      }
      default:
        return null;
    }
  }

  /** 供自检脚本核对聚合口径（总数、分时之和、科室之和） */
  @Get('analytics/snapshot')
  analyticsSnapshot() {
    return { code: 200, data: this.analytics.snapshot() };
  }

  /** 供 FreeStatCard 直接消费：{ items }（大屏首页「运营态势 · 实时」绑定此接口） */
  @Get('live/cards')
  cards() {
    const c = state.counters;
    return {
      code: 200,
      data: {
        items: [
          { label: '今日门诊', value: c.outpatient.toLocaleString('zh-CN'), unit: '人次', decor: 'glow' },
          { label: '在线问诊', value: c.consult.toLocaleString('zh-CN'), unit: '单', decor: 'glow' },
          { label: 'AI 报告解读', value: c.aiRead.toLocaleString('zh-CN'), unit: '份', decor: 'glow' },
        ],
      },
    };
  }

  /** 患者端消息中心：医生处置危急值后回传的提醒 */
  @Get('notices')
  notices() {
    return { code: 200, data: { notices: state.notices.slice(0, 20) } };
  }

  /** 医生端处置危急值 → 生成患者提醒 + 记一条事件，大屏与患者端同时可见 */
  @Post('notify')
  notify(@Body() body: { level?: 'critical' | 'info'; title?: string; desc?: string; patient?: string }) {
    const level = body?.level ?? 'info';
    const patient = body?.patient ?? '匿名患者';
    const title = body?.title ?? '诊疗提醒';
    const at = nowHm();
    state.seq += 1;
    state.notices.unshift({ id: state.seq, level, title, desc: body?.desc ?? '', patient, at });
    state.notices = state.notices.slice(0, 20);
    state.seq += 1;
    state.events.unshift({
      id: state.seq,
      type: 'critical',
      text: title,
      patient,
      dept: '急诊 / 检验科',
      at,
    });
    state.events = state.events.slice(0, 40);
    this.persist();
    return { code: 200, data: { notices: state.notices.length } };
  }

  /**
   * 影像诊断报告 PDF：患者端「下载」直接拿到可打印、可递交外院的报告原件。
   * 服务端渲染而非前端截图，保证字体内嵌、A4 版式与页面数值同源。
   */
  @Get('imaging-report.pdf')
  async imagingReportPdf(@Res() res: { setHeader(k: string, v: string): void; end(b: Buffer): void; status(n: number): { json(o: unknown): void } }) {
    try {
      const buf = await renderImagingReportPdf();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="CT20261218026-report.pdf"');
      res.setHeader('Content-Length', String(buf.length));
      res.end(buf);
    } catch (e) {
      res.status(500).json({ code: 500, message: (e as Error).message });
    }
  }

  /** 签发类报告 PDF：动态血压这类项目也能下载带二维码的 A4 原件，与影像报告一个规格 */
  @Get('study-report.pdf')
  async studyReportPdf(
    @Query('no') no: string | undefined,
    @Res() res: { setHeader(k: string, v: string): void; end(b: Buffer): void; status(n: number): { json(o: unknown): void } },
  ) {
    const asked = (no ?? '').trim().toUpperCase();
    const r = asked
      ? state.reports.find((it) => it.reportNo?.toUpperCase() === asked || it.studyNo.toUpperCase() === asked)
      : undefined;
    // 未签发就没有报告号与摘要，不能出一份"看起来像报告"的 PDF
    if (!r || r.status !== 'issued') {
      res.status(404).json({ code: 404, message: r ? 'REPORT_NOT_ISSUED' : 'REPORT_NOT_FOUND', data: null });
      return;
    }
    try {
      const buf = await renderStudyReportPdf(r);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${r.reportNo ?? r.studyNo}-report.pdf"`);
      res.setHeader('Content-Length', String(buf.length));
      res.end(buf);
    } catch (e) {
      res.status(500).json({ code: 500, message: (e as Error).message });
    }
  }

  /** 报告质控：修订率 / 撤回率 / 待处理条目，医生端与大屏读同一份 */
  @Get('qc')
  qc() {
    const list = [...state.qc].sort(
      (a, b) =>
        // 待处理优先，其次高级别，最后按时间倒序
        Number(a.status === 'closed') - Number(b.status === 'closed') ||
        Number(a.level === 'mid') - Number(b.level === 'mid') ||
        (b.id ?? 0) - (a.id ?? 0),
    );
    return { code: 200, data: { list, stats: qcStats(state.reports, state.qc) } };
  }

  /** 关闭质控条目：必须写处理说明，关闭人留痕（谁认的这笔账要能追） */
  @Post('qc/close')
  closeQc(@Body() body: { id?: number; note?: string; by?: string }, @Req() req: any) {
    const item = state.qc.find((i) => i.id === Number(body?.id));
    if (!item) throw new BadRequestException({ code: 400, message: '未找到该质控条目', data: null });
    if (item.status === 'closed') throw new BadRequestException({ code: 400, message: '该条目已关闭', data: null });
    const note = (body?.note ?? '').trim();
    if (note.length < 6) throw new BadRequestException({ code: 400, message: '处理说明至少 6 个字，需说明如何复核', data: null });
    item.status = 'closed';
    item.closedAt = nowText();
    item.closeNote = `${body?.by?.trim() || '张建军'}：${note}`;
    state.seq += 1;
    state.events.unshift({
      id: state.seq,
      type: 'report',
      text: `${item.exam} 质控条目关闭（${item.reportNo}）：${note}`,
      patient: item.patient,
      dept: item.dept,
      at: item.closedAt.slice(11, 16),
    });
    state.events = state.events.slice(0, 40);
    this.trail(req, 'medical.qc.close', 'qc', String(item.id), { reportNo: item.reportNo, note });
    this.persist();
    return { code: 200, data: { item, stats: qcStats(state.reports, state.qc) } };
  }

  /** 报告修订：签发后写错不能改字，只能出下一版，旧版标作废（历史可查） */
  @Post('reports/revise')
  revise(@Body() body: { studyNo?: string; finding?: string; impression?: string; reason?: string; doctor?: string }, @Req() req: any) {
    const r = state.reports.find((it) => it.studyNo === body?.studyNo);
    const finding = body?.finding ?? '';
    const impression = body?.impression ?? '';
    const reason = body?.reason ?? '';
    const err = checkRevisable(r, finding, impression, reason);
    if (err || !r) throw new BadRequestException({ code: 400, message: REVISE_MSG[err ?? 'STUDY_NOT_FOUND'], data: null });

    const prevNo = r.reportNo ?? '';
    const doctor = body?.doctor?.trim() || r.doctor || '张建军 · 主治医师 · 心血管内科';
    reviseReport(r, { finding, impression, reason, doctor });

    pushQc(qcOnRevise(r, prevNo));

    const at = nowText();
    const hm = at.slice(11, 16);
    state.seq += 1;
    state.events.unshift({
      id: state.seq,
      type: 'report',
      text: `${r.exam} 报告修订至第 ${r.version} 版（${r.reportNo}），原 ${prevNo} 作废`,
      patient: r.patient,
      dept: r.dept,
      at: hm,
    });
    state.events = state.events.slice(0, 40);
    state.notices.unshift({
      id: state.seq,
      level: 'info',
      title: `${r.exam} 报告已更新（第 ${r.version} 版）`,
      desc: `原 ${prevNo} 已作废，最新报告号 ${r.reportNo}。修订原因：${reason.trim()}。点击查看最新报告。`,
      patient: r.patient,
      at: hm,
    });
    state.notices = state.notices.slice(0, 20);
    this.trail(req, 'medical.report.revise', 'report', r.studyNo, { reportNo: r.reportNo, previousReportNo: prevNo, version: r.version, reason: reason.trim() });
    this.persist();
    return { code: 200, data: { report: r, previousReportNo: prevNo } };
  }

  /** 报告撤回：整份作废，不产生新版；患者端下载与验真随之失效 */
  @Post('reports/void')
  voidOne(@Body() body: { studyNo?: string; reason?: string }, @Req() req: any) {
    const r = state.reports.find((it) => it.studyNo === body?.studyNo);
    const reason = (body?.reason ?? '').trim();
    if (!r) throw new BadRequestException({ code: 400, message: '未找到该检查号', data: null });
    if (r.status === 'voided') throw new BadRequestException({ code: 400, message: '该报告已撤回，无需重复操作', data: null });
    if (r.status !== 'issued') throw new BadRequestException({ code: 400, message: '报告尚未签发，无需撤回', data: null });
    if (reason.length < 8) throw new BadRequestException({ code: 400, message: '撤回原因至少 8 个字，需记录在案', data: null });

    voidReport(r, reason);
    pushQc(qcOnVoid(r));

    const at = nowText();
    const hm = at.slice(11, 16);
    state.seq += 1;
    state.events.unshift({
      id: state.seq,
      type: 'report',
      text: `${r.exam} 报告已撤回（${r.reportNo}）`,
      patient: r.patient,
      dept: r.dept,
      at: hm,
    });
    state.events = state.events.slice(0, 40);
    state.notices.unshift({
      id: state.seq,
      level: 'critical',
      title: `${r.exam} 报告已撤回`,
      desc: `${r.reportNo} 已作废，原因：${reason}。如需报告请联系主诊医师重新出具。`,
      patient: r.patient,
      at: hm,
    });
    state.notices = state.notices.slice(0, 20);
    this.trail(req, 'medical.report.void', 'report', r.studyNo, { reportNo: r.reportNo, reason });
    this.persist();
    return { code: 200, data: { report: r } };
  }

  /** 医技报告列表：待签发 / 已签发，医生端工作台与患者端结果页读同一份 */
  @Get('reports')
  reports() {
    const pending = state.reports.filter((r) => r.status === 'pending');
    return {
      code: 200,
      data: {
        list: state.reports,
        pendingCount: pending.length,
        issuedCount: state.reports.length - pending.length,
      },
    };
  }

  /**
   * 签发报告：医师看完原始测量值、写定所见、选定结论并签名后，报告才生效。
   * 校验拦三道：项目不存在、已签发、所见过短/未选结论——避免出现"内容空白的正式报告"。
   */
  @Post('reports/sign')
  signReport(@Body() body: { studyNo?: string; finding?: string; impression?: string; doctor?: string }, @Req() req: any) {
    const target = state.reports.find((r) => r.studyNo === body?.studyNo);
    const finding = body?.finding ?? '';
    const impression = body?.impression ?? '';
    const err = checkSignable(target, finding, impression);
    if (err) {
      const msg: Record<string, string> = {
        STUDY_NOT_FOUND: '未找到该检查项目',
        ALREADY_ISSUED: '该报告已签发，如需修改请走报告修订流程',
        FINDING_TOO_SHORT: '检查所见不足 20 字，无法签发',
        IMPRESSION_REQUIRED: '请先选择或填写影像/检查结论',
      };
      throw new BadRequestException({ code: 400, message: msg[err] ?? err, data: null });
    }

    const r = target!;
    const at = nowText();
    r.status = 'issued';
    r.finding = finding.trim();
    r.impression = impression.trim();
    r.version = r.version ?? 1;
    r.reportNo = reportNoOf(r.studyNo, r.version);
    r.issuedAt = at;
    r.doctor = body?.doctor ?? '张建军 · 主治医师 · 心血管内科';
    r.digest = digestOf(r.studyNo, r.finding, r.impression);

    // 一条进大屏事件流，一条进患者消息中心——签发同时对外生效，不留"只在医生端可见"的黑箱
    const hm = at.slice(11, 16);
    state.seq += 1;
    state.events.unshift({
      id: state.seq,
      type: 'report',
      text: `${r.exam} 报告签发完成（${r.reportNo}）`,
      patient: r.patient,
      dept: r.dept,
      at: hm,
    });
    state.events = state.events.slice(0, 40);
    state.notices.unshift({
      id: state.seq,
      level: 'info',
      title: `${r.exam} 报告已出具`,
      desc: `${r.reportNo} · 结论：${r.impression}；报告医师 ${r.doctor ?? ''}。点击可查看报告全文与查验摘要。`,
      patient: r.patient,
      at: hm,
    });
    state.notices = state.notices.slice(0, 20);
    this.trail(req, 'medical.report.sign', 'report', r.studyNo, { reportNo: r.reportNo, version: r.version, digest: r.digest });
    this.persist();

    return { code: 200, data: { report: r } };
  }

  /**
   * 报告查验：扫码/输号都走这里。报告号对不上、摘要对不上都算无效，
   * 不给"看起来像真的"的模糊结论——防伪要么确认，要么否认。
   */
  @Get('report/verify')
  verifyReport(@Query('no') no?: string, @Query('d') d?: string) {
    const given = (d ?? '').replace(/\s/g, '').toUpperCase();
    const asked = (no ?? '').trim().toUpperCase();

    // 三类来源：当前签发的报告、被替代的历史版本、影像报告（固定数据源）
    const study = asked
      ? state.reports.find((r) => r.reportNo?.toUpperCase() === asked || r.studyNo.toUpperCase() === asked)
      : null;
    const past = study
      ? null
      : state.reports.flatMap((r) => (r.history ?? []).map((h) => ({ owner: r, h }))).find((it) => it.h.reportNo.toUpperCase() === asked);

    const expect = (study ? study.digest ?? '' : past ? past.h.digest : reportDigest()).replace(/\s/g, '').toUpperCase();
    const noOk = !asked || asked === RPT.rpt.toUpperCase() || !!study || !!past;
    // 摘要为空一律视为未通过：链接里不带摘要就不该被判为"真实有效"，否则任何人都能伪造一个空 d
    const digestOk = !!given && given === expect;
    const valid = noOk && digestOk && (study ? study.status === 'issued' : past ? false : true);

    if (study) {
      const voided = study.status === 'voided';
      return {
        code: 200,
        data: {
          valid,
          reason: valid
            ? null
            : voided
              ? 'REPORT_VOIDED'
              : study.status !== 'issued'
                ? 'REPORT_NOT_ISSUED'
                : 'DIGEST_MISMATCH',
          reportNo: study.reportNo ?? '',
          examNo: study.studyNo,
          hospital: RPT.hospital,
          dept: study.dept,
          patient: `${study.patient}　${study.genderAge}`,
          examAt: study.at,
          issuedAt: study.issuedAt ?? '—',
          device: study.performer,
          part: study.exam,
          reportDoctor: study.doctor ?? '',
          reviewDoctor: '',
          digest: study.digest ?? '',
          checkDigest: expect,
          verifyUrl: '',
          version: study.version ?? 1,
          latestReportNo: voided ? '' : study.reportNo ?? '',
          latestDigest: voided ? '' : study.digest ?? '',
          voidedAt: study.voidedAt ?? '',
          voidReason: study.voidReason ?? '',
        },
      };
    }

    if (past) {
      // 旧版 PDF 已发到患者手里：扫码必须明确告知"已作废、现行为哪一版"，不能装作没问题
      const owner = past.owner;
      return {
        code: 200,
        data: {
          valid: false,
          reason: 'SUPERSEDED',
          reportNo: past.h.reportNo,
          examNo: owner.studyNo,
          hospital: RPT.hospital,
          dept: owner.dept,
          patient: `${owner.patient}　${owner.genderAge}`,
          examAt: owner.at,
          issuedAt: past.h.issuedAt,
          device: owner.performer,
          part: owner.exam,
          reportDoctor: past.h.doctor,
          reviewDoctor: '',
          digest: past.h.digest,
          checkDigest: past.h.digest,
          verifyUrl: '',
          version: past.h.version,
          latestReportNo: owner.status === 'voided' ? '' : owner.reportNo ?? '',
          latestDigest: owner.status === 'voided' ? '' : owner.digest ?? '',
          voidedAt: owner.status === 'voided' ? owner.voidedAt ?? '' : '',
          voidReason: owner.status === 'voided' ? owner.voidReason ?? '' : '',
        },
      };
    }

    return {
      code: 200,
      data: {
        valid,
        reason: valid ? null : noOk ? 'DIGEST_MISMATCH' : 'REPORT_NOT_FOUND',
        reportNo: RPT.rpt,
        examNo: RPT.no,
        hospital: RPT.hospital,
        dept: RPT.dept,
        patient: `${RPT.patient.name}　${RPT.patient.sex} · ${RPT.patient.age} 岁`,
        examAt: RPT.examAt,
        issuedAt: RPT.issuedAt,
        device: RPT.device,
        part: RPT.part,
        reportDoctor: RPT.reportDoctor,
        reviewDoctor: RPT.reviewDoctor,
        digest: reportDigest(),
        checkDigest: expect,
        verifyUrl: reportVerifyUrl(),
        version: 1,
        latestReportNo: RPT.rpt,
        latestDigest: reportDigest(),
        voidedAt: '',
        voidReason: '',
      },
    };
  }

  /** 验真二维码（PDF 内嵌同款），单独出图便于查验页复用 */
  @Get('report/qr.png')
  async reportQr(
    @Res() res: { setHeader(k: string, v: string): void; end(b: Buffer): void; status(n: number): { json(o: unknown): void } },
  ) {
    try {
      const buf = await QRCode.toBuffer(reportVerifyUrl(), {
        type: 'png',
        margin: 1,
        width: 320,
        errorCorrectionLevel: 'M',
      });
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Content-Length', String(buf.length));
      res.end(buf);
    } catch (e) {
      res.status(500).json({ code: 500, message: (e as Error).message });
    }
  }

  /** 处方 + 配送状态：患者端处方页、医生端处方卡、大屏处方流转读同一份 */
  @Get('prescriptions')
  prescriptions() {
    return { code: 200, data: { list: [state.prescription], rows: [state.prescription] } };
  }

  /** 支付药费 / 审方 / 配药 / 发货 / 派送 / 签收：每推进一步都落一条患者提醒 + 一条大屏事件 */
  @Post('prescriptions/advance')
  advance(@Body() body: { to?: RxStage }, @Req() req: any) {
    const rx = state.prescription;
    const idx = RX_STAGES.indexOf(rx.stage);
    const target =
      body?.to && RX_STAGES.includes(body.to)
        ? body.to
        : RX_STAGES[Math.min(idx + 1, RX_STAGES.length - 1)];
    if (target === rx.stage) return { code: 200, data: { prescription: rx } };

    rx.stage = target;
    const ti = RX_STAGES.indexOf(target);
    // 演示中连续推进会在同一分钟，落库时间至少比上一环节晚 1 分钟，保证时间线单调
    const prev = rx.timeline.reduce((mx, n) => Math.max(mx, hmToMin(n.at)), 0);
    const at = minToHm(prev + 1);
    // 演示回退或重开方时，清掉目标环节之后的节点时间，避免"未到达却已盖章"
    rx.timeline = rx.timeline.filter((n) => RX_STAGES.indexOf(n.stage) <= ti);
    // 跨环节推进（演示直跳）时补齐中间节点，避免时间线出现"待流转"的空档
    for (let i = idx + 1; i <= RX_STAGES.indexOf(target); i += 1) {
      const s = RX_STAGES[i];
      if (rx.timeline.some((n) => n.stage === s)) continue;
      rx.timeline.push({ stage: s, at, name: RX_NODE[s].name, note: RX_NODE[s].note });
    }
    this.announce(target, rx, at);
    this.trail(req, 'medical.rx.advance', 'prescription', rx.no, { from: rx.stage, to: target, at });
    this.persist();
    return { code: 200, data: { prescription: rx } };
  }

  /** 医生端「签名并开方」：重建一张待支付处方，整条链路可反复演示 */
  @Post('prescriptions/issue')
  issue(@Req() req: any) {
    // 开方时间回推 5 分钟，走到签收刚好落在当前时刻，演示时时间线不会出现"未来时间"
    const at = minToHm(hmToMin(nowHm()) - 5);
    state.notices = state.notices.filter((n) => !RX_TITLES.has(n.title));
    state.prescription = makePrescription(at);
    this.announce('unpaid', state.prescription, at);
    this.trail(req, 'medical.rx.issue', 'prescription', state.prescription.no, { at });
    this.persist();
    return { code: 200, data: { prescription: state.prescription } };
  }

  private announce(stage: RxStage, rx: Prescription, at: string) {
    const n = RX_NOTICE[stage];
    if (!n) return;
    state.seq += 1;
    state.notices.unshift({
      id: state.seq,
      level: 'info',
      title: n.title,
      desc: n.desc,
      patient: rx.patient,
      at,
    });
    state.notices = state.notices.slice(0, 20);
    state.seq += 1;
    state.events.unshift({
      id: state.seq,
      type: 'rx',
      text: `${n.title} · ${rx.no}`,
      patient: rx.patient,
      dept: rx.dept,
      at,
    });
    state.events = state.events.slice(0, 40);
  }

  /** 供 FreeTable 类组件直接消费：{ list, rows } */
  @Get('live/queue')
  queue() {
    const rows = [...state.events]
      .sort((a, b) => hmToMin(b.at) - hmToMin(a.at) || b.id - a.id)
      .slice(0, 9)
      .map((e) => {
        // report 类事件有六种语义：出具签发、报告解读、修订出下一版、整份撤回、患者查看、质控闭环——
        // 全压成"报告解读"会让大屏看不出报告已经改过或质控已闭环，必须按文案分开
        const qc = e.text.includes('质控');
        const revised = e.text.includes('修订');
        const revoked = e.text.includes('撤回');
        const signed = e.text.includes('签发') && !revised;
        return {
          time: e.at,
          patient: e.patient,
          dept: e.dept,
          action: qc ? '质控闭环' : revised ? '报告修订' : revoked ? '报告撤回' : signed ? '报告签发' : TYPE_LABEL[e.type],
          status:
            e.type === 'critical'
              ? '已通报'
              : qc
                ? '已闭环'
                : revised
                  ? '已修订'
                  : revoked
                    ? '已撤回'
                    : signed
                      ? '已签发'
                    : e.type === 'report' || e.type === 'aiRead'
                      ? '已解读'
                      : e.type === 'consult'
                        ? '接诊中'
                        : e.type === 'rx'
                          ? '已流转'
                          : '已完成',
        };
      });
    return { code: 200, data: { list: rows, rows } };
  }

  @Post('events')
  push(@Body() body: { type?: EventType; patient?: string; dept?: string; detail?: string }) {
    const type: EventType = body?.type ?? 'consult';
    if (!(type in TYPE_LABEL)) throw new BadRequestException({ code: 400, message: `未知事件类型：${type}`, data: null });

    const c = state.counters;
    if (type === 'register') {
      c.outpatient += 1;
      c.register += 1;
      c.queue += 1;
    } else if (type === 'consult') {
      c.consult += 1;
      c.queue += 1;
    } else if (type === 'report') {
      c.aiRead += 1;
    } else if (type === 'triage') {
      c.triage += 1;
    } else if (type === 'aiRead') {
      // 检验报告经 AI 初审后发布，计一次「AI 解读」
      c.aiRead += 1;
    }

    const patient = body?.patient ?? '匿名患者';
    const dept = body?.dept ?? '互联网医院';
    const text = body?.detail ?? `${TYPE_LABEL[type]}已提交`;
    state.seq += 1;
    state.events.unshift({ id: state.seq, type, text, patient, dept, at: nowHm() });
    state.events = state.events.slice(0, 40);
    this.persist();

    return { code: 200, data: { type, counters: c } };
  }
}
