<script setup lang="ts">
/**
 * 医生端 · 互联网医院接诊台
 * 与患者端 AI 预问诊配对：患者答完的摘要直接落到医生队列里，
 * 医生看到的是"已整理好的主诉+体征+红旗筛查"，而不是从零问病史。
 * 关键动作：AI 建议可采纳/可改写，处方必须医生签名，AI 不落笔。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import {
  emitMedicalEvent,
  fetchLiveQueue,
  fetchPrescription,
  issuePrescription,
  pushNotice,
} from './live';
import type { LiveQueueRow, Prescription, RxStage } from './live';

interface Queue {
  id: string;
  name: string;
  meta: string;
  chief: string;
  wait: string;
  risk: '普通' | '关注' | '紧急';
  ai: string;
}

/** 实时到达：与患者端、大屏 nav1 共用 /api/medical/live/queue，医生看到的是同一份事件 */
const liveRows = ref<LiveQueueRow[]>([]);
let liveTimer: ReturnType<typeof setInterval> | null = null;
const pullLive = async () => {
  liveRows.value = await fetchLiveQueue();
};
onMounted(() => {
  void pullLive();
  void pullRx();
  void pullReports();
  void pullQc();
  liveTimer = setInterval(pullLive, 3000);
  rxTimer = setInterval(pullRx, 3000);
});
onUnmounted(() => {
  if (liveTimer) clearInterval(liveTimer);
  if (rxTimer) clearInterval(rxTimer);
});

/* ---------------- 医技报告签发：写所见 → 选结论 → 签名，报告才生效 ---------------- */
interface StudyReport {
  studyNo: string;
  exam: string;
  dept: string;
  performer: string;
  patient: string;
  genderAge: string;
  at: string;
  status: 'pending' | 'issued' | 'voided';
  aiDraft: string;
  options: string[];
  finding: string;
  impression: string;
  reportNo?: string;
  issuedAt?: string;
  doctor?: string;
  digest?: string;
  /** 版本号与修订史：签发即锁定，改内容只能出下一版 */
  version?: number;
  history?: { version: number; reportNo: string; issuedAt: string; supersededAt: string; reason: string; doctor: string }[];
  voidedAt?: string;
  voidReason?: string;
}

const reports = ref<StudyReport[]>([]);
const pullReports = async () => {
  try {
    const res = await fetch('/api/medical/reports');
    const json = await res.json();
    reports.value = json?.data?.list ?? [];
  } catch {
    /* 后端未起时静默，工作台其他块照常可用 */
  }
};

/* ---------------- 报告质控：修订/撤回触发的待办，医生自己认账自己关 ---------------- */
interface QcItem {
  id: number;
  rule: 'REPEAT_REVISE' | 'QUICK_RETRACT' | 'RETRACT';
  level: 'high' | 'mid';
  studyNo: string;
  exam: string;
  patient: string;
  dept: string;
  reportNo: string;
  title: string;
  detail: string;
  at: string;
  status: 'open' | 'closed';
  closedAt?: string;
  closeNote?: string;
}
interface QcStats {
  issuedReports: number;
  revisedReports: number;
  voidedReports: number;
  reviseRate: number;
  voidRate: number;
  openCount: number;
  closedCount: number;
}
const qcItems = ref<QcItem[]>([]);
const qcStats = ref<QcStats>({
  issuedReports: 0,
  revisedReports: 0,
  voidedReports: 0,
  reviseRate: 0,
  voidRate: 0,
  openCount: 0,
  closedCount: 0,
});
const pullQc = async () => {
  try {
    const res = await fetch('/api/medical/qc');
    const json = await res.json();
    qcItems.value = json?.data?.list ?? [];
    if (json?.data?.stats) qcStats.value = json.data.stats;
  } catch {
    /* 后端未起时静默 */
  }
};

/** 只露尚未关闭的条目；已关闭的在抽屉里留痕即可，不占工作台版面 */
const openQc = computed(() => qcItems.value.filter((i) => i.status === 'open'));

const closeTarget = ref<QcItem | null>(null);
const closeNote = ref('');
const closing = ref(false);
const canClose = computed(() => closeNote.value.trim().length >= 6);
function openClose(i: QcItem) {
  closeTarget.value = i;
  closeNote.value = '';
}
async function doClose() {
  const it = closeTarget.value;
  if (!it || !canClose.value || closing.value) return;
  closing.value = true;
  try {
    const res = await fetch('/api/medical/qc/close', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: it.id, note: closeNote.value.trim() }),
    });
    const json = await res.json();
    if (json?.code !== 200) {
      signToast.value = json?.message ?? '关闭失败';
      return;
    }
    await pullQc();
    closeTarget.value = null;
    signToast.value = '质控条目已关闭，处理说明已留痕';
    setTimeout(() => (signToast.value = ''), 3000);
  } finally {
    closing.value = false;
  }
}

/** 报告按患者挂：当前接诊患者没有报告时不占版面 */
const curReports = computed(() =>
  reports.value.filter((r) => r.patient === active.value?.name || (!active.value && r.patient === '李*明')),
);

const signTarget = ref<StudyReport | null>(null);
const signMode = ref<'sign' | 'revise'>('sign');
const draftFinding = ref('');
const draftImpression = ref('');
const draftReason = ref('');
const confirmed = ref(false);
const signing = ref(false);
const signToast = ref('');

/** 撤回单独一个抽屉：撤回不产生新版，只留下原因与时间 */
const voidTarget = ref<StudyReport | null>(null);
const voidReason = ref('');
const voiding = ref(false);

/** 建议检查里已经开出并出报告的项目，不再显示"开具" */
function checkState(name: string): string | null {
  const hit = reports.value.find((r) => name.includes(r.exam.replace(' 24 h', '')) || r.exam.includes(name.replace('（', '').replace('）', '')));
  if (!hit) return null;
  if (hit.status === 'issued') return '报告已出';
  return hit.status === 'voided' ? '报告已撤回' : '待签发';
}

const canSign = computed(
  () =>
    confirmed.value &&
    draftFinding.value.trim().length >= 20 &&
    !!draftImpression.value &&
    (signMode.value === 'sign' || draftReason.value.trim().length >= 8),
);

function openSign(r: StudyReport) {
  signMode.value = 'sign';
  signTarget.value = r;
  draftFinding.value = r.finding;
  draftImpression.value = r.impression;
  draftReason.value = '';
  confirmed.value = false;
}

function openRevise(r: StudyReport) {
  signMode.value = 'revise';
  signTarget.value = r;
  draftFinding.value = r.finding;
  draftImpression.value = r.impression;
  draftReason.value = '';
  confirmed.value = false;
}

function openVoid(r: StudyReport) {
  voidTarget.value = r;
  voidReason.value = '';
}

async function doVoid() {
  const r = voidTarget.value;
  if (!r || voidReason.value.trim().length < 8 || voiding.value) return;
  voiding.value = true;
  try {
    const res = await fetch('/api/medical/reports/void', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studyNo: r.studyNo, reason: voidReason.value.trim() }),
    });
    const json = await res.json();
    if (json?.code !== 200) {
      signToast.value = json?.message ?? '撤回失败';
      return;
    }
    await pullReports();
    voidTarget.value = null;
    signToast.value = `${r.reportNo} 已撤回 · 患者消息已推送`;
    setTimeout(() => (signToast.value = ''), 3200);
  } finally {
    voiding.value = false;
  }
}

function closeSign() {
  signTarget.value = null;
}

async function doSign() {
  const r = signTarget.value;
  if (!r || !canSign.value || signing.value) return;
  signing.value = true;
  try {
    const revise = signMode.value === 'revise';
    const res = await fetch(revise ? '/api/medical/reports/revise' : '/api/medical/reports/sign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        revise
          ? {
              studyNo: r.studyNo,
              finding: draftFinding.value,
              impression: draftImpression.value,
              reason: draftReason.value.trim(),
            }
          : { studyNo: r.studyNo, finding: draftFinding.value, impression: draftImpression.value },
      ),
    });
    const json = await res.json();
    if (json?.code !== 200) {
      signToast.value = json?.message ?? (revise ? '修订失败' : '签发失败');
      return;
    }
    await pullReports();
    signTarget.value = null;
    // 事件与患者提醒由服务端统一发出，这里不再二次上报，避免大屏出现两条同义事件
    signToast.value = revise
      ? `已出第 ${json.data.report.version} 版 ${json.data.report.reportNo} · 原 ${json.data.previousReportNo} 作废`
      : `已签发 ${json.data.report.reportNo} · 患者消息已推送`;
    setTimeout(() => (signToast.value = ''), 3200);
  } finally {
    signing.value = false;
  }
}

/* ---------------- 处方与配送：与患者端、大屏同源 ---------------- */
const rxState = ref<Prescription | null>(null);
let rxTimer: ReturnType<typeof setInterval> | null = null;

const RX_STEPS: { stage: RxStage; label: string }[] = [
  { stage: 'unpaid', label: '开方' },
  { stage: 'reviewing', label: '审方' },
  { stage: 'dispensing', label: '配药' },
  { stage: 'shipped', label: '发货' },
  { stage: 'delivering', label: '派送' },
  { stage: 'done', label: '签收' },
];

const RX_LABEL: Record<RxStage, { text: string; color: string }> = {
  unpaid: { text: '待患者支付', color: '#d9822b' },
  reviewing: { text: '药师审方中', color: '#0b8f96' },
  dispensing: { text: '药房配药中', color: '#0b8f96' },
  shipped: { text: '已发货', color: '#2e8bea' },
  delivering: { text: '派送中', color: '#2e8bea' },
  done: { text: '已签收', color: '#48b368' },
};

const rxIndex = computed(() => {
  const st = rxState.value?.stage;
  if (!st) return -1;
  return RX_STEPS.findIndex((s) => s.stage === st);
});
const rxMeta = computed(() => (rxState.value ? RX_LABEL[rxState.value.stage] : null));
const rxShipped = computed(() => ['shipped', 'delivering', 'done'].includes(rxState.value?.stage ?? ''));

const pullRx = async () => {
  const next = await fetchPrescription();
  if (next) rxState.value = next;
};

/** 医师签名即开方：服务端重建一张待支付处方，患者端立刻见到「待支付」 */
const sign = async () => {
  const next = await issuePrescription();
  if (next) rxState.value = next;
  signed.value = true;
};

const queue: Queue[] = [
  {
    id: 'q1',
    name: '李*明',
    meta: '男 42 岁 · 首诊 · 图文问诊',
    chief: '晨起头晕 2 天，自测血压 152/96',
    wait: '已等待 3 分钟',
    risk: '关注',
    ai: 'AI 预问诊已完成 · 摘要 6 项',
  },
  {
    id: 'q2',
    name: '王*华',
    meta: '女 61 岁 · 复诊 · 高血压随访',
    chief: '血压波动 150–165/90，无头晕',
    wait: '已等待 8 分钟',
    risk: '普通',
    ai: 'AI 已比对近 3 月血压记录',
  },
  {
    id: 'q3',
    name: '赵*',
    meta: '男 35 岁 · 首诊 · 图文问诊',
    chief: '胸闷 1 小时，伴出汗',
    wait: '已等待 1 分钟',
    risk: '紧急',
    ai: '红旗命中：胸痛+出汗，建议转急诊',
  },
];

interface Archive {
  bp: string;
  bpNote: string;
  bpTrend: string;
  meds: string;
  allergy: string;
  flags: { k: string; v: string; tone: 'warn' | 'ok' }[];
  visits: { d: string; dept: string; txt: string }[];
  syncedAt: string;
}

/** 按患者挂"来诊前档案"：首诊有历史档案的才给，急诊新患者没有 */
const records: Record<string, Archive | null> = {
  q1: {
    bp: '143.7 / 86',
    bpNote: '近 14 天 7 次 · 最高 152/96',
    bpTrend: '较上月下降 8 mmHg',
    meds: '2 种在用（阿司匹林 2026-11 停用）',
    allergy: '青霉素（已拦截）',
    flags: [
      { k: '同型半胱氨酸', v: '13.5 ↑', tone: 'warn' },
      { k: '体重 / BMI', v: '83.2 · 26.2', tone: 'warn' },
      { k: '血脂 LDL-C', v: '3.4', tone: 'ok' },
    ],
    visits: [
      { d: '12-18', dept: '心血管内科', txt: '本次复诊 · 心电图待做' },
      { d: '11-20', dept: '检验科', txt: '血常规异常（WBC 11.2↑）' },
      { d: '10-12', dept: '影像科', txt: '肺结节 6.2mm · Lung-RADS 3' },
      { d: '08-05', dept: '内分泌科', txt: '糖耐量异常 · 生活方式干预' },
    ],
    syncedAt: '12-18 15:54',
  },
  q2: {
    bp: '152 / 92',
    bpNote: '近 3 月 12 次 · 晨峰明显',
    bpTrend: '波动 150–165/90',
    meds: '氨氯地平 5mg qd（依从性 68%）',
    allergy: '否认药物过敏',
    flags: [
      { k: '尿微量白蛋白', v: '32 mg/g ↑', tone: 'warn' },
      { k: 'eGFR', v: '78', tone: 'ok' },
      { k: '颈动脉超声', v: '内膜增厚', tone: 'warn' },
    ],
    visits: [
      { d: '11-02', dept: '心血管内科', txt: '调药为 5mg qd' },
      { d: '09-18', dept: '检验科', txt: '尿微量白蛋白升高' },
      { d: '06-10', dept: '超声科', txt: '颈动脉内膜增厚' },
    ],
    syncedAt: '12-18 15:42',
  },
  q3: null,
};

const active = ref<Queue | null>(null);
/** 已回传患者的危急值（按患者 id 记，避免重复通知） */
const notified = ref<Record<string, string>>({});

const notifyCritical = async () => {
  const q = active.value;
  const lab = curLab.value;
  if (!q || !lab?.critical || notified.value[q.id]) return;
  const at = new Date().toTimeString().slice(0, 5);
  notified.value[q.id] = at;
  await pushNotice({
    level: 'critical',
    patient: q.name,
    title: '检验危急值已加急处理',
    desc: `${lab.critical.name} ${lab.critical.v}（参考 ${lab.critical.ref}），急诊与导管室已响应，预计 6 分钟到院，请保持电话畅通。`,
  });
};
/** 已通知患者查看影像 */
const imgNotified = ref<Record<string, string>>({});
const imgAdopted = ref(false);

const notifyImaging = async () => {
  const q = active.value;
  const im = curImaging.value;
  if (!q || !im || imgNotified.value[q.id]) return;
  const at = new Date().toTimeString().slice(0, 5);
  imgNotified.value[q.id] = at;
  await pushNotice({
    level: 'info',
    patient: q.name,
    title: '影像 AI 初筛报告已可查看',
    desc: `胸部 CT 平扫（${im.no}）AI 初筛提示右肺上叶磨玻璃结节 6.2 mm，${im.category}，建议 6 个月后复查；影像科医师已复核签发。`,
  });
};

const showArchive = ref(false);
const adopted = ref(false);
const submitted = ref(false);
const signed = ref(false);

const summary = [
  ['主诉', '头晕、头痛 · 2–3 天'],
  ['伴随', '心慌、出汗；无肢体无力 / 言语不清'],
  ['既往', '高血压，未规律服药（近 1 年未复诊）'],
  ['体征', '血压 152/96 mmHg · 心率 88 次/分'],
  ['红旗', 'FAST 阴性 · 无胸痛 · 无呼吸困难'],
  ['用药', '未服降压药；否认药物过敏'],
];

const summaryBy: Record<string, [string, string][]> = {
  q3: [
    ['主诉', '胸闷 1 小时 · 压榨感，向左肩放射'],
    ['伴随', '大汗、恶心；无晕厥 / 无发热'],
    ['既往', '吸烟 15 年，否认高血压、糖尿病'],
    ['体征', '心率 102 · 血压 138/86 · 末梢湿冷'],
    ['红旗', '胸痛 + 出汗 + 放射痛：ACS 待排，红色通道已触发'],
    ['用药', '无长期用药；否认药物过敏'],
  ],
};

const aiPlan = [
  { t: '原发性高血压 2 级（中危）', c: 86, why: '多次 ≥150/95 + 未规律服药 + 家族史' },
  { t: '颈源性 / 前庭性头晕（待排）', c: 62, why: '体位相关，需查颈椎与耳石症' },
  { t: '焦虑相关血压升高', c: 34, why: '连续加班，但静息血压仍偏高' },
];

const planBy: Record<string, { t: string; c: number; why: string }[]> = {
  q3: [
    { t: '急性冠脉综合征（ACS）', c: 91, why: '压榨性胸痛 + 出汗 + 放射痛，符合高危特征' },
    { t: '主动脉夹层（待排）', c: 46, why: '需双上肢血压差与 D-二聚体排除' },
    { t: '胃食管反流（可能性低）', c: 12, why: '症状不随体位改变，无烧心' },
  ],
};

const checks = [
  { name: '动态血压监测（24h）', why: '确认非白大衣高血压' },
  { name: '血生化 + 血脂 + 同型半胱氨酸', why: '评估靶器官与危险分层' },
  { name: '心电图 + 心脏超声', why: '排查左室肥厚与心律失常' },
];

/** 首诊只开降压药 1 种（他汀待血脂结果再定），与患者端处方笺金额 32.60 一致 */
const rx = [{ name: '苯磺酸氨氯地平片 5mg', dose: '1 片 / 日 · 晨服', days: '28 天' }];

const checksBy: Record<string, { name: string; why: string }[]> = {
  q3: [
    { name: '心电图（即刻）+ 肌钙蛋白', why: '10 分钟内完成，判断是否 STEMI' },
    { name: '床旁胸片 + D-二聚体', why: '排除夹层与肺栓塞' },
    { name: '急诊留观 / 呼叫 120 转运', why: '不满足线上处置条件' },
  ],
};

interface LabItem {
  name: string;
  v: string;
  unit: string;
  ref: string;
  tone: 'critical' | 'high' | 'low';
  note: string;
}

interface Lab {
  no: string;
  at: string;
  panel: string;
  source: string;
  items: LabItem[];
  normalCount: number;
  critical?: { name: string; v: string; ref: string; acted: string };
  ruler: string;
}

/** 按患者挂"本次检验结果"：数据与患者端报告页、大屏 LIS 流水线同源 */
const labBy: Record<string, Lab | null> = {
  q1: {
    no: 'A 1042',
    at: '12:26',
    panel: '血常规 24 项 + CRP',
    source: '门诊采血室 · 紫帽 / 黄帽',
    items: [
      { name: '白细胞计数 WBC', v: '11.2', unit: '10⁹/L', ref: '3.5 – 9.5', tone: 'high', note: '超上限 18%，与中性粒同步升高，提示细菌感染早期' },
      { name: '中性粒细胞比例', v: '78.4', unit: '%', ref: '40 – 75', tone: 'high', note: '急性炎症表现，与主诉乏力、低热相符' },
      { name: '血红蛋白 HGB', v: '118', unit: 'g/L', ref: '130 – 175', tone: 'low', note: '低 9%，多为慢性炎症或营养因素，暂不处理，1 月后复查' },
    ],
    normalCount: 9,
    ruler: 'AI 初审 0.6 s · 医师复核未改写 · TAT 2.4 h',
  },
  q2: {
    no: 'A 0871',
    at: '11-02 09:14',
    panel: '尿微量白蛋白 + 肾功 + 糖化',
    source: '慢病门诊 · 晨尿',
    items: [
      { name: '尿微量白蛋白', v: '32', unit: 'mg/g', ref: '< 30', tone: 'high', note: '连续 2 次升高，提示高血压肾损害早期，建议加 ACEI/ARB' },
      { name: '糖化血红蛋白', v: '6.4', unit: '%', ref: '4.0 – 6.0', tone: 'high', note: '糖尿病前期，合并高血压后心血管风险进一步升高' },
      { name: 'eGFR', v: '78', unit: 'mL/min', ref: '> 90', tone: 'low', note: '轻度下降，需避免肾毒性药物并 3 月复查' },
    ],
    normalCount: 14,
    ruler: '门诊常规检验 · 医师已复核并记入慢病档案',
  },
  q3: {
    no: 'POCT 2031',
    at: '刚刚',
    panel: '肌钙蛋白 T + CK-MB + 血气',
    source: '急诊 POCT · 床旁 8 分钟',
    items: [
      { name: '肌钙蛋白 T hs-cTnT', v: '0.62', unit: 'ng/mL', ref: '< 0.014', tone: 'critical', note: '超上限 44 倍，符合急性心肌损伤，结合症状高度提示 STEMI' },
      { name: 'CK-MB', v: '48', unit: 'U/L', ref: '0 – 24', tone: 'high', note: '同步升高，支持急性心肌坏死' },
      { name: '血气 pO₂', v: '82', unit: 'mmHg', ref: '83 – 108', tone: 'low', note: '轻度低氧，与末梢湿冷、组织灌注不足一致' },
    ],
    normalCount: 0,
    critical: {
      name: '肌钙蛋白 T',
      v: '0.62 ng/mL',
      ref: '< 0.014',
      acted: '已按危急值 30 min 内电话通报急诊与导管室，绿色通道激活，预计 6 分钟到院',
    },
    ruler: 'POCT 8 min 出结果 · 危急值自动上报，无需等待医师点击',
  },
};

interface Imaging {
  no: string;
  at: string;
  source: string;
  modality: string;
  finding: string;
  category: string;
  risk: string;
  plan: string;
  ruler: string;
  img: string;
  /** 标注框在缩略图上的位置（百分比） */
  mark: { x: number; y: number; size: number };
}

/** 按患者挂"本次影像初筛"：与患者端影像页、大屏 PACS 阅片台同号同值 */
const imagingBy: Record<string, Imaging | null> = {
  q1: {
    no: 'CT20261218026',
    at: '2026-12-18 10:26',
    source: '本院 CT 平扫 + 增强（12-18）',
    modality: '胸部 CT 平扫 + 增强 · 64 层 · 层厚 1 mm',
    finding: '右肺上叶纯磨玻璃结节 6.2 × 5.4 mm，边界清楚，无实性成分、无胸膜牵拉',
    category: 'Lung-RADS 3',
    risk: '可能良性 · 恶性概率 1–2%',
    plan: '6 个月后复查薄层 CT 比对生长（若增大或出现实性成分再评估穿刺），暂不穿刺、不手术',
    ruler: 'AI 初筛 1.2 s · 影像科医师复核已签发 · 与患者端影像页同源',
    img: '/medical/ct-lung-gw.png',
    mark: { x: 24.1, y: 40.5, size: 18 },
  },
  q2: null,
  q3: null,
};

const curSummary = computed(() => summaryBy[active.value?.id ?? ''] ?? summary);
const curPlan = computed(() => planBy[active.value?.id ?? ''] ?? aiPlan);
const curChecks = computed(() => checksBy[active.value?.id ?? ''] ?? checks);
const isEmergency = computed(() => active.value?.id === 'q3');
const curLab = computed(() => labBy[active.value?.id ?? ''] ?? null);
const curImaging = computed(() => imagingBy[active.value?.id ?? ''] ?? null);
/** 危急值患者置顶，其余保持原等待顺序 */
const sortedQueue = computed(() => {
  const rank = (q: Queue) => (q.risk === '紧急' ? 0 : q.risk === '关注' ? 1 : 2);
  return [...queue].sort((a, b) => rank(a) - rank(b));
});

const open = (q: Queue) => {
  active.value = q;
  showArchive.value = false;
  imgAdopted.value = false;
  adopted.value = false;
  submitted.value = false;
  signed.value = false;
};

const adopt = () => {
  adopted.value = true;
  emitMedicalEvent('aiRead', { dept: '心血管内科', detail: '张* 医生采纳 AI 诊断建议（高血压 2 级）' });
};

const submit = () => {
  submitted.value = true;
  emitMedicalEvent('consult', {
    patient: active.value?.name,
    detail: '医生接诊完成，开具处方 2 项并预约 2 周复诊',
  });
};
</script>

<template>
  <div class="dr">
    <header class="dr-head">
      <div class="dr-top">
        <div class="dr-who">
          <span class="dr-avatar">张</span>
          <div>
            <b>张医生 · 心血管内科</b>
            <small>主治医师 · 互联网医院出诊中</small>
          </div>
        </div>
        <span class="dr-online"><i></i>在线</span>
      </div>
      <div class="dr-kpi">
        <div><b>18</b><small>今日接诊</small></div>
        <div><b>3</b><small>待接诊</small></div>
        <div><b>2.4<em>min</em></b><small>平均响应</small></div>
        <div><b>96<em>%</em></b><small>AI 摘要采纳</small></div>
      </div>
    </header>

    <section v-if="!active" class="dr-list">
      <div class="dr-live">
        <div class="dr-live-head">
          <b>实时到达</b>
          <small>患者端动作同源 · 每 3 s 同步</small>
        </div>
        <div v-if="liveRows.length" class="dr-live-list">
          <div v-for="(r, i) in liveRows.slice(0, 3)" :key="i" class="dr-live-row">
            <span class="dr-live-time">{{ r.time }}</span>
            <span class="dr-live-name">{{ r.patient }}</span>
            <span class="dr-live-act">{{ r.action }}</span>
            <em class="dr-live-state" :class="{ crit: r.status === '已通报' }">{{ r.status }}</em>
          </div>
        </div>
        <small v-else class="dr-live-empty">暂无新事件 · 患者端发起挂号、预问诊或缴费后会实时出现在这里</small>
      </div>
      <div class="dr-sec">
        <b>待接诊队列</b>
        <small>危急值患者自动置顶 · 点击接诊</small>
      </div>
      <div v-for="q in sortedQueue" :key="q.id" class="dr-card" @click="open(q)">
        <div class="dr-card-top">
          <span class="dr-name">{{ q.name }}</span>
          <em class="dr-risk" :class="q.risk === '紧急' ? 'high' : q.risk === '关注' ? 'mid' : ''">{{ q.risk }}</em>
          <span v-if="labBy[q.id]?.critical" class="dr-crit-tag">危急值</span>
          <span class="dr-wait">{{ q.wait }}</span>
        </div>
        <small class="dr-meta">{{ q.meta }}</small>
        <p class="dr-chief">{{ q.chief }}</p>
        <div class="dr-ai">
          <span class="dr-ai-tag"><SvgIcon icon="mdi:robot-outline" :size="13" color="#0d7f8c" /> 数智员工</span>
          {{ q.ai }}
        </div>
        <div class="dr-card-foot">
          <span v-if="records[q.id]" class="dr-has-archive">档案已同步</span>
          <span>接诊 →</span>
        </div>
      </div>
      <p class="dr-note">AI 只做整理与提示，诊断与处方须医生确认后生效</p>
    </section>

    <section v-else class="dr-work">
      <div class="dr-back" @click="active = null">
        <SvgIcon icon="mdi:chevron-left" :size="20" color="#0b5d63" /> 返回队列
      </div>

      <div class="dr-patient">
        <span class="dr-avatar big">{{ active.name.slice(0, 1) }}</span>
        <div>
          <b>{{ active.name }}</b>
          <small>{{ active.meta }}</small>
        </div>
        <em class="dr-risk" :class="active.risk === '紧急' ? 'high' : 'mid'">{{ active.risk }}</em>
      </div>

      <div class="dr-banner">
        <SvgIcon icon="mdi:clipboard-check-outline" :size="16" color="#0d7f8c" />
        <span>AI 预问诊摘要已同步 · 采集耗时 1 分 12 秒 · 患者未补充新症状</span>
      </div>

      <section class="dr-block dr-archive">
        <div class="dr-sec">
          <b>健康档案</b>
          <small v-if="records[active.id]">已同步 {{ records[active.id]!.syncedAt }}</small>
          <small v-else>无既往档案</small>
        </div>

        <template v-if="records[active.id]">
          <div class="ar-metrics">
            <div>
              <small>血压（14 天均值）</small>
              <b>{{ records[active.id]!.bp }}</b>
              <em>{{ records[active.id]!.bpNote }}</em>
            </div>
            <div>
              <small>用药</small>
              <b class="sm">{{ records[active.id]!.meds }}</b>
              <em>{{ records[active.id]!.bpTrend }}</em>
            </div>
          </div>

          <div class="ar-allergy">
            <SvgIcon icon="mdi:alert-outline" :size="14" color="#c0261a" />
            <span>过敏史：<b>{{ records[active.id]!.allergy }}</b></span>
          </div>

          <div class="ar-flags">
            <span v-for="f in records[active.id]!.flags" :key="f.k" :class="f.tone">
              {{ f.k }} <b>{{ f.v }}</b>
            </span>
          </div>

          <div class="ar-toggle" @click="showArchive = !showArchive">
            {{ showArchive ? '收起就诊记录' : '展开近 ' + records[active.id]!.visits.length + ' 次就诊记录' }}
            <SvgIcon :icon="showArchive ? 'mdi:chevron-up' : 'mdi:chevron-down'" :size="15" color="#6d7d86" />
          </div>

          <div v-if="showArchive" class="ar-visits">
            <div v-for="v in records[active.id]!.visits" :key="v.d + v.txt" class="ar-visit">
              <b>{{ v.d }}</b>
              <span>{{ v.dept }}</span>
              <small>{{ v.txt }}</small>
            </div>
            <p class="ar-note">档案由患者端同步，含自测血压、检验、影像与用药记录</p>
          </div>
        </template>
        <p v-else class="ar-empty">该患者无历史档案，按急诊流程先行处置，不做常规问诊。</p>
      </section>

      <section class="dr-block">
        <div class="dr-sec"><b>预问诊摘要</b><small>AI 整理 · 可直接写入病历</small></div>
        <dl>
          <div v-for="s in curSummary" :key="s[0]">
            <dt>{{ s[0] }}</dt>
            <dd>{{ s[1] }}</dd>
          </div>
        </dl>
      </section>

      <section v-if="curLab" class="dr-block dr-lab">
        <div class="dr-sec">
          <b>检验结果</b>
          <small>{{ curLab.at }} 发布 · {{ curLab.source }}</small>
        </div>

        <div class="lab-head">
          <span class="lab-no">{{ curLab.no }}</span>
          <span class="lab-panel">{{ curLab.panel }}</span>
          <em>{{ curLab.items.length }} 项异常 / 共 {{ curLab.items.length + curLab.normalCount }} 项</em>
        </div>

        <div v-if="curLab.critical" class="lab-crit">
          <div class="lab-crit-top">
            <b>危急值</b>
            <span>{{ curLab.critical.name }}</span>
            <em>{{ curLab.critical.v }}</em>
          </div>
          <p>{{ curLab.critical.acted }}</p>
          <div class="lab-crit-act">
            <button type="button" :class="{ done: !!notified[active.id] }" @click="notifyCritical">
              {{ notified[active.id] ? '已通知患者 · ' + notified[active.id] : '已处置 · 通知患者' }}
            </button>
            <span>同步至患者消息中心与大屏事件流</span>
          </div>
        </div>

        <div v-for="it in curLab.items" :key="it.name" class="lab-item" :class="it.tone">
          <div class="lab-item-top">
            <b>{{ it.name }}</b>
            <span>{{ it.v }}<small>{{ it.unit }}</small></span>
          </div>
          <div class="lab-item-foot">
            <em>参考 {{ it.ref }}</em>
            <small>{{ it.note }}</small>
          </div>
        </div>

        <div v-if="curLab.normalCount > 0" class="lab-more">其余 {{ curLab.normalCount }} 项在参考范围内，未做展开</div>
        <div class="lab-ruler">
          <SvgIcon icon="mdi:robot-outline" :size="13" color="#0d7f8c" />
          {{ curLab.ruler }}
        </div>
      </section>

      <section v-if="curImaging" class="dr-block dr-img">
        <div class="dr-sec">
          <b>影像结果</b>
          <small>{{ curImaging.at }} 完成 · {{ curImaging.source }}</small>
        </div>

        <div class="img-card">
          <div class="img-thumb">
            <img :src="curImaging.img" alt="胸部 CT 轴位" />
            <i
              class="img-mark"
              :style="{
                left: curImaging.mark.x + '%',
                top: curImaging.mark.y + '%',
                width: curImaging.mark.size + '%',
                height: curImaging.mark.size + '%',
              }"
            />
            <em class="img-chip">AI 已标注</em>
          </div>
          <div class="img-body">
            <div class="img-kv"><span>检查号</span><b>{{ curImaging.no }}</b></div>
            <div class="img-kv"><span>部位</span><b>{{ curImaging.modality }}</b></div>
            <div class="img-kv"><span>分类</span><b class="warn">{{ curImaging.category }}</b></div>
            <div class="img-kv"><span>倾向</span><b>{{ curImaging.risk }}</b></div>
          </div>
        </div>

        <p class="img-find"><b>AI 所见</b>{{ curImaging.finding }}</p>
        <p class="img-plan"><b>建议</b>{{ curImaging.plan }}</p>

        <div class="img-act">
          <button type="button" class="ghost" :class="{ done: imgAdopted }" @click="imgAdopted = true">
            {{ imgAdopted ? '已采纳 AI 结论' : '采纳 AI 结论' }}
          </button>
          <button
            type="button"
            class="primary"
            :class="{ done: !!imgNotified[active.id] }"
            @click="notifyImaging"
          >
            {{ imgNotified[active.id] ? '已通知患者 · ' + imgNotified[active.id] : '通知患者查看影像' }}
          </button>
        </div>

        <div class="lab-ruler">
          <SvgIcon icon="mdi:robot-outline" :size="13" color="#0d7f8c" />
          {{ curImaging.ruler }}
        </div>
      </section>

      <section v-if="curReports.length" class="dr-block dr-rpt">
        <div class="dr-sec">
          <b>报告签发</b>
          <small>{{ curReports.filter((r) => r.status === 'pending').length }} 份待签发</small>
        </div>

        <div v-for="r in curReports" :key="r.studyNo" class="rpt-item">
          <div class="rpt-top">
            <b>{{ r.exam }}</b>
            <span class="rpt-tags">
              <i v-if="(r.version ?? 1) > 1" class="rpt-ver">第 {{ r.version }} 版</i>
              <em :class="r.status">{{ r.status === 'pending' ? '待签发' : r.status === 'voided' ? '已撤回' : '已签发' }}</em>
            </span>
          </div>
          <div class="rpt-meta">{{ r.studyNo }} · {{ r.at }}</div>
          <div class="rpt-meta sub">申请 {{ r.dept }} · {{ r.performer }}</div>

          <template v-if="r.status === 'pending'">
            <div class="rpt-ai">
              <SvgIcon icon="mdi:robot-outline" :size="12" color="#0d7f8c" />
              AI 已按测量值结构化所见，结论须医师判定后才生效
            </div>
            <button type="button" class="rpt-sign" @click="openSign(r)">写报告并签发</button>
          </template>

          <template v-else-if="r.status === 'voided'">
            <div class="rpt-void">
              <b>{{ r.reportNo }} 已作废</b>
              <span>{{ r.voidedAt }} · {{ r.voidReason }}</span>
              <span>患者端下载与验真已失效，需重新开具检查后签发</span>
            </div>
          </template>

          <div v-else class="rpt-signed">
            <div><span>报告号</span><b>{{ r.reportNo }}</b></div>
            <div><span>签发</span><b>{{ r.issuedAt }} · {{ r.doctor }}</b></div>
            <div><span>结论</span><b>{{ r.impression }}</b></div>
            <div v-if="r.digest"><span>摘要</span><b class="mono">{{ r.digest }}</b></div>
          </div>

          <div v-if="r.history?.length" class="rpt-hist">
            <em class="rpt-hist-lb">修订史</em>
            <span v-for="h in r.history" :key="h.reportNo">{{ h.reportNo }} · {{ h.supersededAt }} 作废 · {{ h.reason }}</span>
          </div>

          <div v-if="r.status === 'issued'" class="rpt-ops">
            <button type="button" @click="openRevise(r)">修订报告</button>
            <button type="button" class="danger" @click="openVoid(r)">撤回报告</button>
          </div>
        </div>
      </section>

      <section v-if="qcStats.issuedReports" class="dr-block dr-qc">
        <div class="dr-sec">
          <b>报告质控</b>
          <small>{{ qcStats.openCount }} 条待处理</small>
        </div>

        <div class="qc-kpi">
          <div>
            <span>修订率</span>
            <b>{{ qcStats.reviseRate }}%</b>
            <em>{{ qcStats.revisedReports }}/{{ qcStats.issuedReports }} 份</em>
          </div>
          <div>
            <span>撤回率</span>
            <b>{{ qcStats.voidRate }}%</b>
            <em>{{ qcStats.voidedReports }}/{{ qcStats.issuedReports }} 份</em>
          </div>
          <div>
            <span>已闭环</span>
            <b>{{ qcStats.closedCount }}</b>
            <em>条</em>
          </div>
        </div>

        <div v-for="i in openQc" :key="i.id" class="qc-item" :class="i.level">
          <div class="qc-top">
            <i class="qc-rule">{{ i.rule === 'REPEAT_REVISE' ? '反复修订' : i.rule === 'QUICK_RETRACT' ? '签发即撤' : '报告撤回' }}</i>
            <em>{{ i.at }}</em>
          </div>
          <b class="qc-title">{{ i.title }}</b>
          <p class="qc-detail">{{ i.detail }}</p>
          <div class="qc-foot">
            <span>{{ i.patient }} · {{ i.reportNo }}</span>
            <button type="button" @click="openClose(i)">已复核关闭</button>
          </div>
        </div>

        <p v-if="!openQc.length" class="qc-empty">暂无待处理质控条目，修订与撤回均在阈值内</p>
      </section>

      <transition name="dr-fade">
        <div v-if="closeTarget" class="rpt-mask" @click.self="closeTarget = null">
          <div class="rpt-sheet">
            <div class="rpt-sh-head">
              <b>质控条目复核</b>
              <span>{{ closeTarget.patient }} · {{ closeTarget.reportNo }} · {{ closeTarget.title }}</span>
            </div>
            <div class="rpt-warn">
              {{ closeTarget.detail }}
              <br />关闭即视为本科室已复核并整改，条目只留痕、不删除，后续报表按整改率统计。
            </div>
            <label class="rpt-lb">
              处理说明
              <em class="rpt-req">必填 · 至少 6 字</em>
            </label>
            <textarea
              v-model="closeNote"
              class="rpt-ta sm"
              rows="3"
              placeholder="如：已调阅原始测量记录，复核心率与负荷无误，第 3 版结论为准，初版问题纳入科内讲评"
            />
            <button type="button" class="rpt-submit" :disabled="!canClose || closing" @click="doClose">
              {{ closing ? '提交中…' : '确认复核并关闭' }}
            </button>
            <p class="rpt-foot">关闭人沿用当前登录医师 · {{ closeTarget.at }} 触发</p>
          </div>
        </div>
      </transition>

      <transition name="dr-fade">
        <div v-if="signTarget" class="rpt-mask" @click.self="closeSign">
          <div class="rpt-sheet">
            <div class="rpt-sh-head">
              <b>{{ signMode === 'revise' ? '修订报告' : '出具检查报告' }}</b>
              <span v-if="signMode === 'revise'">
                {{ signTarget.reportNo }} → 第 {{ (signTarget.version ?? 1) + 1 }} 版 · 原版作废留档
              </span>
              <span v-else>{{ signTarget.exam }} · {{ signTarget.studyNo }}</span>
            </div>

            <template v-if="signMode === 'revise'">
              <label class="rpt-lb">
                修订原因
                <em class="rpt-req">必填 · 至少 8 字，写入修订史</em>
              </label>
              <textarea
                v-model="draftReason"
                class="rpt-ta sm"
                rows="2"
                placeholder="如：首版漏记晨峰出现时间与收缩压、舒张压下降率的差异"
              />
            </template>

            <label class="rpt-lb">检查所见</label>
            <textarea v-model="draftFinding" class="rpt-ta" rows="5" />
            <div class="rpt-hint">{{ draftFinding.trim().length }} 字 · 至少 20 字，AI 草稿可直接改</div>

            <label class="rpt-lb">检查结论</label>
            <button
              v-for="o in signTarget.options"
              :key="o"
              type="button"
              class="rpt-opt"
              :class="{ on: draftImpression === o }"
              @click="draftImpression = o"
            >
              <SvgIcon
                :icon="draftImpression === o ? 'mdi:radiobox-marked' : 'mdi:radiobox-blank'"
                :size="14"
                :color="draftImpression === o ? '#0d7f8c' : '#b7c9cc'"
              />
              {{ o }}
            </button>

            <label class="rpt-check">
              <input v-model="confirmed" type="checkbox" />
              {{ signMode === 'revise' ? '已复核原始测量值，修订内容与 24 h 曲线一致' : '已复核原始测量值与 24 h 曲线，所见与结论一致' }}
            </label>

            <button type="button" class="rpt-submit" :disabled="!canSign" @click="doSign">
              {{ signing ? (signMode === 'revise' ? '修订中…' : '签发中…') : signMode === 'revise' ? '签名并出第 ' + ((signTarget.version ?? 1) + 1) + ' 版' : '签名并签发' }}
            </button>
            <p class="rpt-foot">
              {{
                signMode === 'revise'
                  ? '新版生成后，原报告号在查验页显示"已作废"并指向本版，患者消息收到报告已更新'
                  : '签发后自动生成报告号与内容摘要，患者端消息、检查结果页同步更新'
              }}
            </p>
          </div>
        </div>
      </transition>

      <transition name="dr-fade">
        <div v-if="voidTarget" class="rpt-mask" @click.self="voidTarget = null">
          <div class="rpt-sheet">
            <div class="rpt-sh-head">
              <b>撤回报告</b>
              <span>{{ voidTarget.reportNo }} · {{ voidTarget.exam }}</span>
            </div>
            <div class="rpt-warn">
              撤回是整份作废，不产生新版本：患者端报告页转为"已撤回"，已下载的 PDF 扫码显示"报告已撤回"，下载接口返回不可用。
            </div>
            <label class="rpt-lb">
              撤回原因
              <em class="rpt-req">必填 · 至少 8 字</em>
            </label>
            <textarea v-model="voidReason" class="rpt-ta sm" rows="3" placeholder="如：袖带规格不符，测量值不可靠，需重新佩戴后出具" />
            <button
              type="button"
              class="rpt-submit danger"
              :disabled="voidReason.trim().length < 8 || voiding"
              @click="doVoid"
            >
              {{ voiding ? '撤回中…' : '确认撤回并通知患者' }}
            </button>
          </div>
        </div>
      </transition>

      <section class="dr-block">
        <div class="dr-sec">
          <b>AI 诊断建议</b>
          <small>按置信度排序 · 仅供参考</small>
        </div>
        <div v-for="(a, i) in curPlan" :key="a.t" class="dr-plan" :class="{ top: i === 0 }">
          <div class="dr-plan-line">
            <b>{{ a.t }}</b>
            <em>{{ a.c }}%</em>
          </div>
          <div class="dr-bar"><i :style="{ width: a.c + '%' }"></i></div>
          <small>{{ a.why }}</small>
        </div>
        <button type="button" class="dr-adopt" :class="{ done: adopted }" @click="adopt">
          {{ adopted ? '已采纳主要诊断，将写入病历' : isEmergency ? '采纳并转急诊绿色通道' : '采纳 AI 主要诊断' }}
        </button>
      </section>

      <section class="dr-block">
        <div class="dr-sec"><b>建议检查</b><small>按危险分层</small></div>
        <div v-for="c in curChecks" :key="c.name" class="dr-check">
          <span class="dr-check-ic">{{ isEmergency ? "急" : "检" }}</span>
          <div>
            <b>{{ c.name }}</b>
            <small>{{ c.why }}</small>
          </div>
          <em :class="{ done: checkState(c.name) }">{{ checkState(c.name) ?? '开具' }}</em>
        </div>
      </section>

      <section v-if="!isEmergency" class="dr-block">
        <div class="dr-sec"><b>电子处方</b><small>需医生签名后生效</small></div>
        <div v-for="r in rx" :key="r.name" class="dr-rx">
          <div>
            <b>{{ r.name }}</b>
            <small>{{ r.dose }}</small>
          </div>
          <em>{{ r.days }}</em>
        </div>
        <div class="dr-sign">
          <span>医师签名：张*（心血管内科）</span>
          <button type="button" :class="{ ok: signed }" @click="sign">
            {{ signed ? '已签名' : '签名并提交' }}
          </button>
        </div>

        <div v-if="signed" class="dr-rxf">
          <div class="dr-rxf-head">
            <b>处方流转</b>
            <em
              v-if="rxMeta"
              :style="{ color: rxMeta.color, borderColor: rxMeta.color + '55', background: rxMeta.color + '14' }"
            >{{ rxMeta.text }}</em>
            <em v-else class="wait">同步中…</em>
          </div>
          <div class="dr-rxf-steps">
            <span v-for="(s, i) in RX_STEPS" :key="s.stage" :class="{ done: i <= rxIndex, cur: i === rxIndex }">
              {{ s.label }}
            </span>
          </div>
          <div v-if="rxState" class="dr-rxf-meta">
            <span>{{ rxState.no }}</span>
            <span v-if="rxShipped">{{ rxState.logistics.waybill }} · {{ rxState.logistics.courier }}</span>
            <span v-else-if="rxState.stage === 'unpaid'">待患者支付 ¥{{ rxState.selfFee.toFixed(2) }}</span>
            <span v-else>药品：{{ rxState.drugs[0]?.name }}</span>
          </div>
          <p class="dr-rxf-note">
            <template v-if="rxState?.stage === 'unpaid'">患者支付后药师开始审方；患者端已收到待支付提醒。</template>
            <template v-else-if="rxShipped">已推送运单号与配送进度给患者，签收后自动开启用药提醒。</template>
            <template v-else>审方、配药进度与患者端消息中心同步，每 3 s 刷新。</template>
          </p>
        </div>
      </section>

      <section v-else class="dr-block dr-emg">
        <div class="dr-sec"><b>急诊处置</b><small>线上不开方，先救命</small></div>
        <p class="emg-line">已通知急诊科预留抢救单元，预计 6 分钟到院。院前处置：</p>
        <div class="emg-item"><b>嚼服阿司匹林 300mg</b><span>无过敏史，符合 STEMI 院前方案</span></div>
        <div class="emg-item"><b>静卧、禁食、持续心电监护</b><span>勿自行驾车，家属陪同或 120 转运</span></div>
        <div class="emg-item warn"><b>不在此开长期处方</b><span>线上问诊不满足急危重症处置条件</span></div>
      </section>

      <div v-if="signToast" class="rpt-toast">{{ signToast }}</div>
      <div v-if="submitted" class="dr-toast">
        接诊完成 · 处方已流转药房，2 周后自动随访
      </div>
      <button v-if="signed && !submitted" type="button" class="dr-submit" @click="submit">完成接诊</button>
      <button v-else-if="!signed" type="button" class="dr-submit ghost" @click="submit">转诊 / 结束会话</button>
    </section>
  </div>
</template>

<style scoped>
.dr {
  width: 100%;
  max-width: 430px;
  min-height: 100vh;
  margin: 0 auto;
  box-sizing: border-box;
  background: #f4f7f8;
  overflow-x: hidden;
}
.dr-head {
  padding: 16px 14px 14px;
  background: linear-gradient(140deg, #0d7f8c, #12a89f);
  color: #fff;
}
.dr-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.dr-who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.dr-avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 15px;
  flex: 0 0 auto;
}
.dr-avatar.big {
  width: 40px;
  height: 40px;
  background: #e7f6f4;
  color: #0b7d80;
}
.dr-who b {
  display: block;
  font-size: 15px;
}
.dr-who small {
  display: block;
  margin-top: 3px;
  font-size: 10.5px;
  opacity: 0.85;
}
.dr-online {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
}
.dr-online i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #7dffbf;
}
.dr-kpi {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-top: 14px;
}
.dr-kpi > div {
  padding: 7px 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.14);
  text-align: center;
}
.dr-kpi b {
  display: block;
  font-size: 17px;
  line-height: 1.1;
}
.dr-kpi b em {
  font-style: normal;
  font-size: 10px;
  margin-left: 1px;
  opacity: 0.8;
}
.dr-kpi small {
  font-size: 9.5px;
  opacity: 0.82;
}
.dr-list,
.dr-work {
  padding: 12px 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dr-sec {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.dr-sec b {
  font-size: 13.5px;
  color: #12232b;
}
.dr-sec small {
  font-size: 10.5px;
  color: #8b97a4;
}
.dr-card {
  padding: 11px 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
  cursor: pointer;
}
.dr-card-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.dr-name {
  font-size: 14px;
  font-weight: 700;
  color: #12232b;
}
.dr-risk {
  font-style: normal;
  font-size: 9.5px;
  padding: 2px 6px;
  border-radius: 4px;
  background: #eef3f5;
  color: #6b7b86;
}
.dr-risk.mid {
  background: #fff6e6;
  color: #b4761a;
}
.dr-risk.high {
  background: #ffeceb;
  color: #c0261a;
  font-weight: 700;
}
.dr-wait {
  margin-left: auto;
  font-size: 10px;
  color: #8b97a4;
}
.dr-meta {
  display: block;
  margin-top: 4px;
  font-size: 10.5px;
  color: #8b97a4;
}
.dr-chief {
  margin: 7px 0 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: #1b2a33;
}
.dr-ai {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  background: #f0f9f8;
  font-size: 11px;
  color: #0b5d63;
  line-height: 1.4;
}
.dr-ai-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: 0 0 auto;
  font-size: 10px;
  font-weight: 700;
}
.dr-card-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
  font-size: 11.5px;
  color: #0d8f8a;
  font-weight: 600;
}
.dr-note {
  margin: 4px 0 0;
  font-size: 10px;
  color: #97a4ae;
  text-align: center;
}
.dr-back {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  color: #0b5d63;
  cursor: pointer;
}
.dr-patient {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
}
.dr-patient b {
  display: block;
  font-size: 14.5px;
  color: #12232b;
}
.dr-patient small {
  display: block;
  margin-top: 3px;
  font-size: 10.5px;
  color: #8b97a4;
}
.dr-patient > em {
  margin-left: auto;
}
.dr-banner {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #eaf7f6;
  font-size: 10.5px;
  line-height: 1.5;
  color: #0b5d63;
}
.dr-block {
  padding: 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.dr-block dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dr-block dl > div {
  display: flex;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.5;
}
.dr-block dt {
  flex: 0 0 44px;
  color: #7b8895;
}
.dr-block dd {
  flex: 1;
  margin: 0;
  color: #1b2a33;
}
.dr-plan {
  padding: 8px 9px;
  border-radius: 7px;
  background: #f7fafa;
  border-left: 2px solid #cfdde0;
}
.dr-plan.top {
  border-left-color: #14a8a0;
  background: #f2faf9;
}
.dr-plan-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.dr-plan-line b {
  font-size: 12.5px;
  color: #12232b;
}
.dr-plan-line em {
  font-style: normal;
  font-size: 11px;
  font-weight: 700;
  color: #0d8f8a;
}
.dr-bar {
  height: 3px;
  margin: 6px 0 5px;
  border-radius: 2px;
  background: #e4eeef;
  overflow: hidden;
}
.dr-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #14a8a0, #57cdba);
}
.dr-plan small {
  font-size: 10.5px;
  color: #7b8895;
  line-height: 1.45;
}
.dr-adopt {
  padding: 9px 0;
  border: 1px solid #14a8a0;
  border-radius: 8px;
  background: #fff;
  color: #0d8f8a;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.dr-adopt.done {
  background: #eaf7f6;
  border-color: #bfe4e1;
  color: #0b5d63;
}
.dr-check {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 0;
  border-bottom: 1px dashed #e8eff1;
}
.dr-check:last-child {
  border-bottom: none;
}
.dr-check-ic {
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: #eff8f8;
  color: #0d7f8c;
  font-size: 11px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}
.dr-check div {
  flex: 1;
  min-width: 0;
}
.dr-check b {
  display: block;
  font-size: 12px;
  color: #1b2a33;
}
.dr-check small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #8b97a4;
}
.dr-check em {
  font-style: normal;
  flex: 0 0 auto;
  padding: 3px 10px;
  border-radius: 999px;
  background: #f0f7f8;
  font-size: 10.5px;
  color: #0d8f8a;
}
.dr-rx {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px dashed #e8eff1;
}
.dr-rx b {
  display: block;
  font-size: 12.5px;
  color: #1b2a33;
}
.dr-rx small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #8b97a4;
}
.dr-rx em {
  font-style: normal;
  font-size: 10.5px;
  color: #7b8895;
}
.dr-sign {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 4px;
}
.dr-sign span {
  font-size: 10.5px;
  color: #7b8895;
}
.dr-sign button {
  padding: 7px 14px;
  border: none;
  border-radius: 999px;
  background: #14a8a0;
  color: #fff;
  font-size: 11.5px;
  cursor: pointer;
}
.dr-sign button.ok {
  background: #cfe9e6;
  color: #0b5d63;
}

/* 处方流转：医生开方后，患者支付 / 审方 / 配药 / 配送进度回读同一条链路 */
.dr-rxf {
  margin-top: 10px;
  padding: 10px 11px;
  border-radius: 9px;
  background: #f4fbfa;
  border: 1px dashed #b9e5df;
}
.dr-rxf-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.dr-rxf-head b {
  font-size: 12px;
  color: #0b5d63;
}
.dr-rxf-head em {
  font-style: normal;
  font-size: 10px;
  border: 1px solid;
  border-radius: 7px;
  padding: 2px 7px;
}
.dr-rxf-head em.wait {
  color: #8b97a4;
  border-color: #dfe6ea;
}
.dr-rxf-steps {
  display: flex;
  gap: 4px;
  margin-top: 9px;
}
.dr-rxf-steps span {
  flex: 1;
  text-align: center;
  font-size: 9.5px;
  color: #9aa6b2;
  padding: 4px 0;
  border-radius: 6px;
  background: #fff;
  border: 1px solid #e8eff0;
}
.dr-rxf-steps span.done {
  color: #0b8f96;
  border-color: #b7e5df;
  background: #eef9f7;
}
.dr-rxf-steps span.cur {
  color: #fff;
  background: #14a8a0;
  border-color: #14a8a0;
  font-weight: 600;
}
.dr-rxf-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  font-size: 10px;
  color: #6b7b86;
}
.dr-rxf-note {
  margin: 6px 0 0;
  font-size: 9.5px;
  line-height: 1.55;
  color: #8b97a4;
}
.dr-submit {
  margin-top: 2px;
  padding: 12px 0;
  border: none;
  border-radius: 10px;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.dr-submit.ghost {
  background: #fff;
  color: #6b7b86;
  border: 1px solid #dbe7ea;
  font-weight: 500;
}
.dr-toast {
  padding: 11px 12px;
  border-radius: 8px;
  background: #eaf7f6;
  font-size: 12px;
  color: #0b5d63;
  line-height: 1.5;
}

/* 来诊前档案：先看纵向数据，再看本次主诉 */
.dr-archive {
  border: 1px solid #e3eff0;
  background: #fbfefe;
}
.ar-metrics {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.ar-metrics > div {
  flex: 1;
  min-width: 0;
  padding: 8px 9px;
  border-radius: 8px;
  background: #f2f9f9;
}
.ar-metrics small {
  display: block;
  font-size: 9.5px;
  color: #7b8895;
}
.ar-metrics b {
  display: block;
  margin-top: 2px;
  font-size: 17px;
  line-height: 1.15;
  color: #123b42;
}
.ar-metrics b.sm {
  font-size: 11px;
  line-height: 1.45;
  font-weight: 600;
  color: #1b2a33;
  white-space: normal;
}
.ar-metrics em {
  display: block;
  margin-top: 2px;
  font-style: normal;
  font-size: 9px;
  color: #8b97a4;
}
.ar-allergy {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: 7px;
  background: #fdeeee;
  font-size: 10.5px;
  color: #8c2f27;
}
.ar-allergy b {
  color: #c0261a;
}
.ar-flags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 8px;
}
.ar-flags span {
  padding: 3px 7px;
  border-radius: 5px;
  font-size: 9.5px;
  background: #f2f6f7;
  color: #55676f;
}
.ar-flags span.warn {
  background: #fdf3e6;
  color: #a2711f;
}
.ar-flags span b {
  font-weight: 600;
}
.ar-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed #e6eeef;
  font-size: 10.5px;
  color: #0b7f86;
  cursor: pointer;
}
.ar-visits {
  margin-top: 6px;
  display: flex;
  flex-direction: column;
}
.ar-visit {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 4px 0;
  font-size: 10px;
  border-bottom: 1px dashed #f0f4f5;
}
.ar-visit b {
  flex: 0 0 38px;
  font-size: 10px;
  color: #37474f;
}
.ar-visit span {
  flex: 0 0 72px;
  color: #0b7f86;
}
.ar-visit small {
  flex: 1;
  color: #6d7d86;
}
.ar-note {
  margin: 6px 0 0;
  font-size: 9px;
  color: #a9b4bd;
}
.ar-empty {
  margin: 8px 0 0;
  padding: 8px;
  border-radius: 7px;
  background: #fdf6ec;
  font-size: 10px;
  line-height: 1.5;
  color: #a2711f;
}

.dr-has-archive {
  margin-right: 8px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #eef8f7;
  color: #0b7f86 !important;
  font-size: 9.5px;
}

.dr-emg { border: 1px solid #f3d3cf; background: #fdf7f6; }
.emg-line { margin: 8px 0 4px; font-size: 10.5px; line-height: 1.6; color: #8c2f27; }
.emg-item { display: flex; align-items: baseline; gap: 8px; padding: 6px 0; border-bottom: 1px dashed #f0dcd9; }
.emg-item:last-child { border-bottom: none; }
.emg-item b { flex: 0 0 132px; font-size: 11px; color: #1b2a33; }
.emg-item span { flex: 1; font-size: 9.5px; color: #7d6a68; line-height: 1.5; }
.emg-item.warn b { color: #c0261a; }
.lab-head {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}
.lab-no {
  flex: 0 0 auto;
  font-size: 10.5px;
  font-weight: 600;
  color: #0b5d63;
  background: #eaf7f6;
  border-radius: 5px;
  padding: 2px 7px;
}
.lab-panel {
  font-size: 11.5px;
  color: #1b2a33;
}
.lab-head em {
  font-style: normal;
  font-size: 10.5px;
  color: #c0261a;
  margin-left: auto;
}
.lab-crit {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 8px 9px;
  border-radius: 8px;
  border: 1px solid #f3c2bb;
  background: #fdf2f0;
}
.lab-crit-top {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.lab-crit-top b {
  flex: 0 0 auto;
  font-size: 9.5px;
  color: #fff;
  background: #c0261a;
  border-radius: 4px;
  padding: 1px 6px;
}
.lab-crit-top span {
  font-size: 12px;
  font-weight: 600;
  color: #7a1d14;
}
.lab-crit-top em {
  font-style: normal;
  font-size: 11.5px;
  font-weight: 700;
  color: #c0261a;
  margin-left: auto;
}
.lab-crit p {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.55;
  color: #8d4238;
}
.lab-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 9px;
  border-radius: 8px;
  background: #f8fafb;
  border-left: 2px solid #e0b34a;
}
.lab-item.critical {
  background: #fdf5f4;
  border-left-color: #c0261a;
}
.lab-item.low {
  border-left-color: #3f8fd8;
}
.lab-item-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.lab-item-top b {
  font-size: 12px;
  font-weight: 600;
  color: #12232b;
}
.lab-item-top span {
  flex: 0 0 auto;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 700;
  color: #b8801f;
}
.lab-item.critical .lab-item-top span {
  color: #c0261a;
}
.lab-item.low .lab-item-top span {
  color: #2f7ec4;
}
.lab-item-top small {
  font-size: 9.5px;
  font-weight: 400;
  color: #8b98a3;
  margin-left: 2px;
}
.lab-item-foot {
  display: flex;
  gap: 8px;
  align-items: baseline;
}
.lab-item-foot em {
  flex: 0 0 auto;
  font-style: normal;
  font-size: 9.5px;
  color: #9aa6b1;
}
.lab-item-foot small {
  font-size: 10.5px;
  line-height: 1.5;
  color: #5b6a76;
}
.lab-more {
  font-size: 10.5px;
  color: #8b98a3;
}
.lab-ruler {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  color: #6d7d86;
  background: #f2f7f8;
  border-radius: 6px;
  padding: 6px 8px;
}
.dr-crit-tag {
  font-size: 9.5px;
  color: #c0261a;
  background: #fdecea;
  border: 1px solid #f3c2bb;
  border-radius: 5px;
  padding: 1px 5px;
}
.lab-crit-act {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}
.lab-crit-act button {
  flex: 0 0 auto;
  padding: 6px 10px;
  border: 1px solid #c0261a;
  border-radius: 7px;
  background: #fff;
  color: #c0261a;
  font-size: 11.5px;
  font-weight: 600;
}
.lab-crit-act button.done {
  border-color: #cfe0d6;
  background: #f2f8f4;
  color: #48b368;
}
.lab-crit-act span {
  font-size: 9.5px;
  line-height: 1.4;
  color: #a86a60;
}
.dr-img .img-card {
  display: flex;
  gap: 10px;
  align-items: stretch;
}
.dr-img .img-thumb {
  position: relative;
  flex: 0 0 96px;
  height: 96px;
  border-radius: 10px;
  overflow: hidden;
  background: #0d1b1d;
}
.dr-img .img-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.dr-img .img-mark {
  position: absolute;
  border: 1.5px solid #ff6b5a;
  border-radius: 3px;
  box-shadow: 0 0 0 1px rgba(255, 107, 90, 0.35);
}
.dr-img .img-chip {
  position: absolute;
  left: 4px;
  top: 4px;
  font-style: normal;
  font-size: 8px;
  color: #fff;
  background: rgba(255, 107, 90, 0.92);
  border-radius: 3px;
  padding: 1px 4px;
}
.dr-img .img-body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 2px;
}
.dr-img .img-kv {
  display: flex;
  gap: 6px;
  font-size: 11px;
  line-height: 1.45;
}
.dr-img .img-kv span {
  flex: 0 0 34px;
  color: #8aa0a6;
}
.dr-img .img-kv b {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 500;
  color: #22323a;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dr-img .img-kv b.warn {
  color: #c0261a;
  font-weight: 700;
}
.dr-img .img-find,
.dr-img .img-plan {
  margin: 8px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: #46595f;
}
.dr-img .img-find b,
.dr-img .img-plan b {
  display: inline-block;
  margin-right: 6px;
  padding: 0 5px;
  border-radius: 4px;
  background: #eaf6f6;
  color: #0d7f8c;
  font-size: 10px;
  font-weight: 600;
}
.dr-img .img-act {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.dr-img .img-act button {
  flex: 1 1 0;
  padding: 8px 0;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
}
.dr-img .img-act .ghost {
  border: 1px solid #cfe0e2;
  background: #fff;
  color: #0d7f8c;
}
.dr-img .img-act .ghost.done {
  border-color: #cfe0d6;
  background: #f2f8f4;
  color: #48b368;
}
.dr-img .img-act .primary {
  border: 1px solid #0d7f8c;
  background: #0d7f8c;
  color: #fff;
}
.dr-img .img-act .primary.done {
  border-color: #cfe0d6;
  background: #f2f8f4;
  color: #48b368;
}
.dr-live {
  color: #17202b;
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #fff;
  border: 1px solid #e0eee9;
  box-shadow: 0 4px 12px rgba(16, 60, 80, 0.05);
}
.dr-live-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
}
.dr-live-head b {
  font-size: 13px;
  color: #17202b;
}
.dr-live-head small {
  margin-left: auto;
  font-size: 9.5px;
  color: #93a1ad;
}
.dr-live-row {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 0;
  border-top: 1px dashed #eef4f2;
}
.dr-live-time {
  flex: 0 0 auto;
  font-size: 9.5px;
  color: #9aa6b2;
  font-variant-numeric: tabular-nums;
}
.dr-live-name {
  flex: 0 0 auto;
  font-size: 10.5px;
  font-weight: 600;
  color: #17202b;
}
.dr-live-act {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 10px;
  color: #6d7c89;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dr-live-state {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 5px;
  font-style: normal;
  font-size: 9.5px;
  color: #2a9d63;
  background: #f0f8f3;
  border: 1px solid #cfe6d6;
}
.dr-live-state.crit {
  color: #c0261a;
  background: #fdecea;
  border-color: #f3c2bb;
}
.dr-live-empty {
  display: block;
  padding: 2px 0 4px;
  font-size: 10px;
  color: #98a4b1;
}
/* ---------- 报告签发 ---------- */
.rpt-item { border: 1px solid #e6efef; border-radius: 12px; padding: 10px 11px; margin-bottom: 8px; background: #fff; }
.rpt-item:last-child { margin-bottom: 0; }
.rpt-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rpt-top b { font-size: 12px; color: #17343c; }
.rpt-top em { font-style: normal; font-size: 9px; padding: 2px 7px; border-radius: 999px; }
.rpt-top em.pending { color: #b26a12; background: rgba(217, 130, 43, 0.12); }
.rpt-top em.issued { color: #0b8f7b; background: rgba(11, 143, 123, 0.1); }
.rpt-meta { margin-top: 3px; font-size: 9.5px; color: #7d969b; }
.rpt-meta.sub { margin-top: 1px; color: #a2b6b9; }
.rpt-ai { display: flex; align-items: center; gap: 4px; margin: 7px 0 8px; padding: 6px 8px; background: #f1f8f8; border-radius: 8px; font-size: 9.5px; color: #4a7378; line-height: 1.5; }
.rpt-sign { width: 100%; height: 32px; border: 0; border-radius: 8px; background: linear-gradient(90deg, #0d7f8c, #12a89f); color: #fff; font-size: 11.5px; cursor: pointer; }
.rpt-signed div { display: flex; gap: 8px; padding: 2px 0; align-items: baseline; }
.rpt-signed span { flex: none; width: 40px; font-size: 9px; color: #9db4b7; }
.rpt-signed b { font-size: 10px; color: #2c4f55; font-weight: 500; line-height: 1.5; }
.rpt-signed b.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.5px; }
.rpt-tags { display: flex; align-items: center; gap: 5px; flex: none; }
.rpt-hist-lb { display: block; font-size: 8.5px; color: #b0c2c4; font-style: normal; letter-spacing: 0.5px; margin-bottom: 1px; }
.rpt-ver { margin-left: 0; padding: 0 5px; border-radius: 6px; background: #eaf6f4; color: #0d7f8c; font-size: 8.5px; font-style: normal; line-height: 14px; }
.rpt-ops { display: flex; gap: 6px; margin-top: 8px; }
.rpt-ops button { flex: 1; height: 28px; border: 1px solid #cfe3e2; border-radius: 7px; background: #f6fbfb; color: #0d7f8c; font-size: 10.5px; cursor: pointer; }
.rpt-ops button.danger { border-color: #f0cfcd; background: #fff7f6; color: #c0503f; }
.rpt-hist { margin-top: 7px; padding-top: 6px; border-top: 1px dashed #e8efef; }
.rpt-hist span { display: block; font-size: 9px; color: #94aaad; line-height: 1.55; }
.rpt-void { margin-top: 6px; padding: 8px 9px; border-radius: 8px; background: #fff6f5; border: 1px solid #f2d6d3; }
.rpt-void b { display: block; font-size: 10.5px; color: #b34b3c; font-weight: 600; }
.rpt-void span { display: block; margin-top: 2px; font-size: 9px; color: #a9766d; line-height: 1.5; }
.rpt-warn { margin: 2px 0 10px; padding: 8px 9px; border-radius: 8px; background: #fff6f5; border: 1px solid #f2d6d3; font-size: 9.5px; color: #a3605a; line-height: 1.6; }
.rpt-req { margin-left: 4px; font-size: 8.5px; color: #b0866a; font-style: normal; }
.rpt-ta.sm { height: 56px; }
.rpt-submit.danger { background: linear-gradient(90deg, #c85a49, #d9755f); }
.rpt-submit:disabled { opacity: 0.45; }

.rpt-mask { position: fixed; inset: 0; background: rgba(10, 32, 36, 0.42); display: flex; align-items: flex-end; justify-content: center; z-index: 60; }
.rpt-sheet { width: 100%; max-width: 430px; max-height: 88vh; overflow-y: auto; background: #fff; border-radius: 18px 18px 0 0; padding: 14px 16px calc(16px + env(safe-area-inset-bottom)); box-sizing: border-box; }
.rpt-sh-head { display: flex; flex-direction: column; gap: 2px; margin-bottom: 12px; }
.rpt-sh-head b { font-size: 14px; color: #14343a; }
.rpt-sh-head span { font-size: 9.5px; color: #8aa3a8; }
.rpt-lb { display: block; font-size: 10.5px; color: #5b7c81; margin: 10px 0 5px; }
.rpt-ta { width: 100%; box-sizing: border-box; background: #fff; border: 1px solid #dbe8e8; border-radius: 10px; padding: 9px 10px; font-size: 11px; line-height: 1.7; color: #26474d; resize: none; font-family: inherit; }
.rpt-ta:focus { outline: none; border-color: #12a89f; }
.rpt-hint { margin-top: 4px; font-size: 8.5px; color: #a2b6b9; }
.rpt-opt { display: flex; align-items: flex-start; gap: 6px; width: 100%; text-align: left; padding: 8px 10px; margin-bottom: 6px; border: 1px solid #e2eded; border-radius: 10px; background: #fff; font-size: 10.5px; color: #3d5f65; line-height: 1.55; cursor: pointer; }
.rpt-opt.on { border-color: #12a89f; background: #f1fafa; color: #0d6f68; }
.rpt-check { display: flex; align-items: flex-start; gap: 6px; margin: 10px 0 12px; font-size: 10px; color: #5b7c81; line-height: 1.5; }
.rpt-check input { appearance: none; -webkit-appearance: none; margin-top: 1px; width: 14px; height: 14px; flex: none; border: 1px solid #c4d6d8; border-radius: 3px; background: #fff; position: relative; cursor: pointer; }
.rpt-check input:checked { background: #0d7f8c; border-color: #0d7f8c; }
.rpt-check input:checked::after { content: ''; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
.rpt-submit { width: 100%; height: 38px; border: 0; border-radius: 10px; background: linear-gradient(90deg, #0d7f8c, #12a89f); color: #fff; font-size: 12.5px; cursor: pointer; }
.rpt-submit:disabled { background: #cfdcdd; cursor: not-allowed; }
.dr-check em.done { color: #0b8f7b; background: rgba(11, 143, 123, 0.1); }
.rpt-toast { position: fixed; left: 50%; bottom: 96px; transform: translateX(-50%); z-index: 70; max-width: 330px; padding: 9px 14px; border-radius: 999px; background: rgba(16, 46, 50, 0.92); color: #eafcf8; font-size: 11px; line-height: 1.4; text-align: center; box-shadow: 0 6px 18px rgba(10, 40, 44, 0.25); }
.qc-kpi { display: grid; grid-template-columns: repeat(3, 1fr); gap: 7px; margin-bottom: 9px; }
.qc-kpi div { padding: 8px 9px; border-radius: 10px; background: #f4faf9; border: 1px solid #e4f0ef; }
.qc-kpi span { display: block; font-size: 8.5px; color: #90a8ab; letter-spacing: 0.4px; }
.qc-kpi b { display: inline-block; margin-top: 2px; font-size: 17px; line-height: 1.1; color: #0d6f68; font-variant-numeric: tabular-nums; }
.qc-kpi em { margin-left: 3px; font-size: 8.5px; color: #9fb4b7; font-style: normal; }
.qc-item { border: 1px solid #f0e0d8; border-radius: 12px; padding: 9px 10px; margin-bottom: 7px; background: #fffdfa; }
.qc-item.high { border-color: #f2d9d4; background: #fffafa; }
.qc-item:last-child { margin-bottom: 0; }
.qc-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.qc-rule { font-style: normal; font-size: 8.5px; padding: 1px 6px; border-radius: 999px; color: #b26a12; background: rgba(217, 130, 43, 0.12); }
.qc-item.high .qc-rule { color: #b34b3c; background: rgba(200, 90, 73, 0.12); }
.qc-top em { font-size: 8.5px; color: #a9bdc0; font-style: normal; }
.qc-title { display: block; margin-top: 5px; font-size: 11px; color: #2c4f55; }
.qc-detail { margin: 3px 0 0; font-size: 9px; line-height: 1.55; color: #7d969b; }
.qc-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 7px; }
.qc-foot span { font-size: 8.5px; color: #a9bdc0; }
.qc-foot button { height: 24px; padding: 0 9px; border: 1px solid #cfe3e2; border-radius: 6px; background: #f6fbfb; color: #0d7f8c; font-size: 10px; cursor: pointer; }
.qc-empty { margin: 0; font-size: 9.5px; color: #9db4b7; line-height: 1.6; }
.rpt-foot { margin: 8px 0 0; font-size: 8.5px; color: #a2b6b9; text-align: center; line-height: 1.6; }
</style>
