<script setup lang="ts">
/**
 * 检测实验室（LIMS）后台
 *
 * 三个页签就是一条链的三个视角：
 *  - 委托任务单：客户 → 合同 → 样品 → 检测项，按编号规则自动生成
 *  - 检测任务：录入结果 → 校核 → 审核 → 批准，签字要重输密码
 *  - 审计与签名：只追加的哈希链 + 每条签名绑定的内容指纹
 *
 * 产品决定：
 *  - 状态只往前走，签过字的结果页面上不给输入框（后端也拦），避免"看着能改其实改不了"
 *  - 四眼原则在界面上先提示（同一人签下一步时按钮置灰并说明原因），别让人点了才 403
 *  - 审计链的"校验"是主动操作，不是自动跑：客户验的时候要能看见"从第几条断的"
 */
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { getBootstrap } from './admin-api';
import { limsApi, limsCurveApi, limsQualityApi, type AttachRow, type CalcResult, type AuditRow, type CurveApplyResult, type CurveRow, type EntrustDetail, type EntrustRow, type LimsMeta, type QcRow, type QcSampleRow, type ReportDetail, type ReportRow, type SignRow, type TaskCandidate, type TaskRouteRow, type TaskRow, type TaskInstrument, type TaskResources, type TaskAssigneeSuggestionResult } from './lims-api';
import AdminLimsEntrustSign from './AdminLimsEntrustSign.vue';
import AdminLimsEntrustReview from './AdminLimsEntrustReview.vue';
import AdminLimsSampleDrawer from './AdminLimsSampleDrawer.vue';
import ChartBase from '@/components/charts/ChartBase.vue';
import AdminLimsSampleDocs from './AdminLimsSampleDocs.vue';

type Tab = 'dashboard' | 'entrusts' | 'samples' | 'tasks' | 'reports' | 'audit';
const route = useRoute();
const tab = computed<Tab>(() => {
  const seg = route.path.split('/').pop() ?? 'entrusts';
  return (['dashboard', 'entrusts', 'samples', 'tasks', 'reports', 'audit'].includes(seg) ? seg : 'dashboard') as Tab;
});

const TITLE: Record<Tab, string> = { dashboard: '工作台', entrusts: '委托任务单', samples: '样品管理', tasks: '检测任务', reports: '报告管理', audit: '审计与签名' };
const DESC: Record<Tab, string> = {
  dashboard: '从委托受理到报告签发的全流程状态，所有数字都来自同一套 LIMS 台账。',
  entrusts: '一个任务单 = 一批样品 × 一组检测项。样品编号、任务单号按编号规则自动生成，不手填。',
  samples: '接收后的样品统一入库、领用和归还，状态流转全部写入审计链。',
  tasks: '录入结果 → 校核 → 审核 → 批准。每一步签名都要重新输自己的登录密码，且必须是不同的人。',
  reports: '数据全部批准后才能生成报告；报告生成时冻结快照，之后数据再怎么变，客户手上这份不变。',
  audit: '所有写操作只追加、按哈希链串起来；签名单独绑"签名时点的结果内容"，事后改数会被验出来。',
};

const me = reactive<{ id: string; role: string; perms: string[]; name: string }>({ id: '', role: '', perms: [], name: '' });
const can = (perm: string) => me.role === 'admin' || me.perms.includes(perm);

const meta = ref<LimsMeta | null>(null);
const entrusts = ref<EntrustRow[]>([]);
const tasks = ref<TaskRow[]>([]);
const instruments=ref<TaskInstrument[]>([]);
const instrumentTask=ref<TaskRow|null>(null);
const assetId=ref('');
const assetBusy=ref(false);
function resourceText(r:TaskResources) {
  const eq=r.equipment;
  return [r.at+' · '+r.person.account,
    ...r.person.certs.map(c=>(c.code||'已登记资质')+' · '+(c.expires?'有效至 '+c.expires:'长期')),
    eq ? eq.code+' '+eq.name+' · 校准至 '+eq.calibration+(eq.verification?' · 核查至 '+eq.verification:'') : '未关联仪器',
    ...r.materials.map(m=>[m.name,m.batch,m.qty+' '+m.unit,m.supplier,m.expires && '有效至 '+m.expires,m.costFen==null?'未计价':'¥'+(m.costFen/100).toFixed(2)].filter(Boolean).join(' · ')),
    ...(r.materials.length?[]:['无关联耗材领用'])
  ];
}
async function pickInstrument(t:TaskRow) {
  try {
    instruments.value=await limsApi.instruments();
    instrumentTask.value=t;
    assetId.value=t.equipmentId || '';
  } catch(e:any){say(e.message)}
}
async function saveInstrument() {
  const t=instrumentTask.value;
  if (!t || assetBusy.value) return;
  assetBusy.value=true;
  try {
    const eq=await limsApi.bindInstrument(t.id,assetId.value,t.equipmentId);
    t.equipmentId=eq.id;
    instrumentTask.value=null;
    say('已关联 '+eq.code+' · '+eq.name);
  } catch(e:any) { say(e.message); }
  finally {assetBusy.value=false}
}
const taskStaff = ref<TaskCandidate[]>([]);
const assigneeSuggestions = ref<TaskAssigneeSuggestionResult | null>(null);
const assigneeSuggestLoading = ref(false);
const assigneeSuggestError = ref('');
const selectedTaskIds = ref<string[]>([]);
const taskTotal = ref(0);
const taskHasMore = ref(false);
const taskLoadingMore = ref(false);
const reports = ref<ReportRow[]>([]);
const samples = ref<import('./lims-api').SampleRow[]>([]);
const dashboard = ref<import('./lims-api').LimsDashboard | null>(null);

/* ── 工作台：指标分组（同色系按业务阶段分组，不再 19 张一模一样的白卡） ── */
type DashTone = 'blue' | 'cyan' | 'amber' | 'violet' | 'green' | 'red';
const dashGroups: Array<{ title: string; hint: string; items: Array<{ key: string; label: string; tone: DashTone }> }> = [
  { title: '委托与样品', hint: '受理 → 接样', items: [
    { key: 'entrusts', label: '委托单', tone: 'blue' }, { key: 'samples', label: '样品总量', tone: 'cyan' }, { key: 'receivedSamples', label: '待入库样品', tone: 'amber' } ] },
  { title: '检测与报告', hint: '录入 → 质控 → 三级签名', items: [
    { key: 'testingTasks', label: '待录入任务', tone: 'violet' }, { key: 'signingTasks', label: '待签任务', tone: 'amber' }, { key: 'approvedReports', label: '已签发报告', tone: 'green' },
    { key: 'failedTasks', label: '原始超标项目', tone: 'red' }, { key: 'retesting', label: '复检处理中', tone: 'amber' }, { key: 'retested', label: '复检已确认', tone: 'green' } ] },
  { title: '报告交付', hint: '电子交付 / 客户签收', items: [
    { key: 'deliveryOpen', label: '待交付或链接过期', tone: 'amber' }, { key: 'deliveryWaiting', label: '待客户签收', tone: 'blue' }, { key: 'deliveryReceived', label: '客户已签收', tone: 'green' } ] },
  { title: '留样管理', hint: '留样 → 到期 → 处置', items: [
    { key: 'retentionPending', label: '留样待审批', tone: 'amber' }, { key: 'retentionActive', label: '留样中（含临期）', tone: 'blue' }, { key: 'retentionSoon', label: '7 天内到期', tone: 'amber' }, { key: 'retentionDue', label: '留样到期待处理', tone: 'red' } ] },
  { title: '现场采样', hint: '派工 → 接单 → 完成', items: [
    { key: 'jobsDispatched', label: '待接单派工', tone: 'amber' }, { key: 'jobsAccepted', label: '现场在办', tone: 'cyan' }, { key: 'jobsDoneToday', label: '今日完成派工', tone: 'green' } ] },
];
const dashHint: Record<string, string> = { signingTasks: '待校核 / 审核 / 批准', deliveryOpen: '需重发或延长链接', retentionSoon: '临期提醒' };
const CHART_PALETTE = ['#2e93c2', '#129874', '#e7992d', '#7c5cd6', '#d25959', '#38a3a5', '#c56ca8', '#6b8ea3'];
const chartBase = () => ({
  color: CHART_PALETTE,
  textStyle: { fontFamily: 'inherit', color: '#506981' },
  grid: { left: 8, right: 12, top: 36, bottom: 8, containLabel: true },
  tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
});
const trendOption = computed(() => {
  const t = dashboard.value?.trend; if (!t) return {};
  return { ...chartBase(), legend: { top: 4, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: '#506981', fontSize: 12 } },
    xAxis: { type: 'category', data: t.days, axisLine: { lineStyle: { color: '#d8e4ee' } }, axisLabel: { color: '#506981' } },
    yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#e6eef5' } }, axisLabel: { color: '#7c8ea0' } },
    series: [
      { name: '委托受理', type: 'bar', barMaxWidth: 18, itemStyle: { borderRadius: [4, 4, 0, 0], color: '#2e93c2' }, data: t.entrusts },
      { name: '报告签发', type: 'line', smooth: true, symbolSize: 6, lineStyle: { width: 2, color: '#129874' }, itemStyle: { color: '#129874' }, areaStyle: { color: 'rgba(18,152,116,.08)' }, data: t.reports },
    ] };
});
const categoryOption = computed(() => {
  const rows = (dashboard.value?.categories ?? []).filter((c) => c.count > 0);
  if (!rows.length) return { title: { text: '暂无样品', left: 'center', top: 'middle', textStyle: { color: '#9aaeba', fontSize: 13, fontWeight: 'normal' } } };
  return { ...chartBase(), tooltip: { trigger: 'item', formatter: '{b}：{c} 个（{d}%）' },
    legend: { orient: 'vertical', right: 0, top: 'middle', itemWidth: 10, itemHeight: 10, textStyle: { color: '#506981', fontSize: 12 } },
    series: [{ type: 'pie', radius: ['48%', '72%'], center: ['36%', '50%'], avoidLabelOverlap: true,
      itemStyle: { borderColor: '#fff', borderWidth: 2 }, label: { show: false }, emphasis: { label: { show: true, fontSize: 14, fontWeight: 600, color: '#102f49', formatter: '{b}\n{c} 个' } },
      data: rows.map((c) => ({ name: c.name, value: c.count })) }] };
});
const workloadOption = computed(() => {
  const rows = dashboard.value?.workload ?? [];
  return { ...chartBase(), legend: { top: 4, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: '#506981', fontSize: 12 } },
    xAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#e6eef5' } }, axisLabel: { color: '#7c8ea0' } },
    yAxis: { type: 'category', data: rows.map((r) => r.name), axisLine: { lineStyle: { color: '#d8e4ee' } }, axisLabel: { color: '#506981' } },
    series: [
      { name: '待录入', type: 'bar', stack: 'w', barMaxWidth: 18, itemStyle: { color: '#7c5cd6' }, data: rows.map((r) => r.pending) },
      { name: '进行中', type: 'bar', stack: 'w', itemStyle: { color: '#2e93c2' }, data: rows.map((r) => r.inProgress) },
      { name: '已批准', type: 'bar', stack: 'w', itemStyle: { color: '#129874', borderRadius: [0, 4, 4, 0] }, data: rows.map((r) => r.done) },
    ] };
});
const qcOption = computed(() => {
  const q = dashboard.value?.qc ?? { total: 0, pass: 0, fail: 0 };
  const rate = q.total ? Math.round((q.pass / q.total) * 1000) / 10 : 0;
  return { ...chartBase(), tooltip: { show: false },
    title: { text: `质控通过率 ${rate}%`, left: 'center', top: 6, textStyle: { color: '#506981', fontSize: 12, fontWeight: 'normal' } },
    series: [{ type: 'pie', radius: ['56%', '74%'], center: ['50%', '58%'], label: { show: false }, silent: true,
      itemStyle: { borderColor: '#fff', borderWidth: 2 },
      data: [{ value: q.pass, name: '通过', itemStyle: { color: '#129874' } }, { value: q.fail, name: '未通过', itemStyle: { color: '#d25959' } }] }] };
});
const stageOption = computed(() => {
  const rows = dashboard.value?.stages ?? [];
  return { ...chartBase(), grid: { left: 8, right: 30, top: 10, bottom: 8, containLabel: true }, tooltip: { show: false },
    xAxis: { type: 'value', show: false }, yAxis: { type: 'category', data: rows.map((r) => r.label), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: '#506981', fontSize: 12 } },
    series: [{ type: 'bar', barMaxWidth: 14, itemStyle: { borderRadius: [0, 4, 4, 0], color: '#2e93c2' }, label: { show: true, position: 'right', color: '#506981', fontSize: 12 }, data: rows.map((r) => r.count) }] };
});
const reportLabels = ref<Record<string, string>>({ draft: '待校核', checked: '待审核', reviewed: '待批准', approved: '已签发', void: '已作废' });
const auditRows = ref<AuditRow[]>([]);
const auditVerify = ref<{ ok: boolean; total: number; brokenAt: string | null; brokenIndex: number } | null>(null);
const loading = ref(false);
const error = ref('');
const sampleDrawerId = ref<string | null>(null);

/**
 * 跨菜单深链：?entrust=<id>&entrustNo=<no> / ?sample=<id>
 * 只影响"过滤视图"，不改任何数据；刷新、分享链接都能回到同一张单。
 */
const deepEntrust = ref<{ id: string; no: string } | null>(null);

function syncQuery() {
  const id = typeof route.query.entrust === 'string' ? route.query.entrust : '';
  const no = typeof route.query.entrustNo === 'string' ? route.query.entrustNo : '';
  deepEntrust.value = id ? { id, no } : null;
  const sid = typeof route.query.sample === 'string' ? route.query.sample : '';
  if (sid && sid !== sampleDrawerId.value) sampleDrawerId.value = sid;
  // 从打印页/其它入口带 tab 过来：直接落到对应页签（目前只有评审页签需要这样跳）
  const tab = typeof route.query.tab === 'string' ? route.query.tab : '';
  if (id && tab === 'review') pendingDetailTab = 'review';
}
let pendingDetailTab: 'review' | null = null;

/** 闭环跳转：样品 → 任务 → 报告 → 委托，都带上下文，不用回首页自己找 */
function gotoEntrust(id: string, no?: string) {
  location.hash = `#/admin/lims/entrusts?entrust=${id}${no ? `&entrustNo=${encodeURIComponent(no)}` : ''}`;
}
function gotoTasks(entrustId: string, no?: string) {
  location.hash = `#/admin/lims/tasks?entrust=${entrustId}${no ? `&entrustNo=${encodeURIComponent(no)}` : ''}`;
}
function clearEntrustFilter() {
  location.hash = `#/admin/lims/${tab.value}`;
}

const statusFilter = ref('');
const actionFilter = ref('');
const keyword = ref('');
const labels = ref<Record<string, string>>({ pending: '待录入', entered: '待校核', crossed: '待审核', reviewed: '待批准', approved: '已批准' });
const STATUS_TONE: Record<string, string> = { pending: 'st-idle', entered: 'st-warn', crossed: 'st-warn', reviewed: 'st-warn', approved: 'st-ok' };

const statsLine = computed(() => {
  const s = meta.value?.stats;
  if (!s) return [];
  return [
    { label: '任务单', value: s.entrusts },
    { label: '样品', value: s.samples },
    { label: '检测项', value: s.tasks },
    { label: '待录入', value: s.pending },
    { label: '待签', value: (s.entered ?? 0) + (s.crossed ?? 0) + (s.reviewed ?? 0) },
    { label: '已批准', value: s.approved },
    { label: '报告', value: (s as any).reports ?? 0 },
    { label: '超标', value: s.fail, tone: s.fail ? 'st-alarm' : '' },
  ];
});

/* ---------- 委托任务单：左树（状态/重点）+ 主列表 + 选中行明细页签 ---------- */
const treeKey = ref('');
const selectedEntrustId = ref('');
const entrustDetail = ref<EntrustDetail | null>(null);
const entrustDetailTab = ref<'overview' | 'samples' | 'tasks' | 'commerce' | 'review' | 'sign'>('overview');
const REVIEW_TAB: Record<string, string> = { pending: '待评审', reviewing: '评审中', approved: '已通过' };
/** 明细页签上的签署状态短名：长标签在小页签里挤不下，这里只给结论 */
function signTabLabel(status: string) {
  return ({ pending_client: '待客户', pending_lab: '待我方', signed: '已生效', voided: '已作废' } as Record<string, string>)[status] ?? '';
}
const detailLoading = ref(false);

const ENT_STATUS_LABEL: Record<string, string> = {
  received: '待接样', sampled: '采样中', testing: '检测中', completed: '已完成', reported: '已出报告', cancelled: '已取消',
};
const statusLabel = (s: string) => ENT_STATUS_LABEL[s] ?? (s || '未标注');
/** 库里 status 只在关键节点推进；列表/左树取"事实进度"，避免已出报告的单还显示待接样 */
function progressStatus(e: EntrustRow) {
  if (e.reportNo) return 'reported';
  if (e.approvedCount > 0) return 'testing';
  return e.status;
}

/** 左树：一组按状态、一组按"评审和一线都会问的重点" */
const treeGroups = computed(() => {
  const byStatus = new Map<string, number>();
  for (const e of entrusts.value) { const st = progressStatus(e); byStatus.set(st, (byStatus.get(st) ?? 0) + 1); }
  const today = new Date().toISOString().slice(0, 10);
  const overdue = entrusts.value.filter((e) => e.dueAt && e.dueAt < today && e.approvedCount < e.taskCount).length;
  const fail = entrusts.value.filter((e) => e.failCount > 0).length;
  const reported = entrusts.value.filter((e) => !!e.reportNo).length;
  const noReport = entrusts.value.filter((e) => !e.reportNo && e.approvedCount === e.taskCount && e.taskCount > 0).length;
  return [
    {
      title: '全部委托',
      items: [
        { key: '', label: '全部任务单', count: entrusts.value.length },
        ...[...byStatus.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([st, c]) => ({ key: `status:${st}`, label: statusLabel(st), count: c })),
      ],
    },
    {
      title: '重点关注',
      items: [
        { key: 'flag:overdue', label: '已逾交期', count: overdue, tone: overdue ? 'bad' : '' },
        { key: 'flag:fail', label: '有超标项', count: fail, tone: fail ? 'bad' : '' },
        { key: 'flag:noreport', label: '可出待出报告', count: noReport, tone: noReport ? 'warn' : '' },
        { key: 'flag:reported', label: '已出报告', count: reported },
      ],
    },
  ];
});

const shownEntrusts = computed(() => {
  const k = treeKey.value;
  if (!k) return entrusts.value;
  const today = new Date().toISOString().slice(0, 10);
  if (k.startsWith('status:')) return entrusts.value.filter((e) => progressStatus(e) === k.slice(7));
  if (k === 'flag:overdue') return entrusts.value.filter((e) => e.dueAt && e.dueAt < today && e.approvedCount < e.taskCount);
  if (k === 'flag:fail') return entrusts.value.filter((e) => e.failCount > 0);
  if (k === 'flag:reported') return entrusts.value.filter((e) => !!e.reportNo);
  if (k === 'flag:noreport') return entrusts.value.filter((e) => !e.reportNo && e.approvedCount === e.taskCount && e.taskCount > 0);
  return entrusts.value;
});

const selectedEntrust = computed<EntrustRow | undefined>(() => entrusts.value.find((e) => e.id === selectedEntrustId.value));

async function selectEntrust(id: string) {
  if (selectedEntrustId.value === id && entrustDetail.value?.entrust.id === id) {
    selectedEntrustId.value = '';
    entrustDetail.value = null;
    return;
  }
  selectedEntrustId.value = id;
  // 带过来的目标页签（如打印页跳"评审与变更"）要在明细加载完后才生效，否则会被默认页签覆盖
  const wantTab = pendingDetailTab; pendingDetailTab = null;
  entrustDetailTab.value = wantTab ?? 'overview';
  detailLoading.value = true;
  try { entrustDetail.value = await limsApi.entrustDetail(id); }
  catch (e) { error.value = (e as Error).message; entrustDetail.value = null; }
  finally { detailLoading.value = false; }
  nextTick(() => document.querySelector('.detail-panel')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}

/* ── 报价明细（商务页签）：金额一律按"分"整数传输，前端只做元↔分换算 ── */
type QuoteRowEdit = { itemId: string | null; name: string; unit: string; price: number; qty: number; note: string };
const quote = ref<import('./lims-api').QuoteSheet | null>(null);
const quoteRows = ref<QuoteRowEdit[]>([]);
const quoteLoading = ref(false);
const quoteSaving = ref(false);
const quoteLocked = computed(() => ['pending_client', 'pending_lab', 'signed'].includes(entrustDetail.value?.entrust.signStatus ?? 'none'));
const yuan = (fen: number) => (Math.round(fen) / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function paidLabel(p?: string) { return p === 'paid' ? '已结清' : p === 'partial' ? '部分收款' : '未收款'; }
async function loadQuote(id: string) {
  quoteLoading.value = true;
  try {
    quote.value = await limsApi.quoteOf(id);
    quoteRows.value = quote.value.items.map((it) => ({ itemId: it.itemId ?? null, name: it.name, unit: it.unit ?? '', price: it.priceFen / 100, qty: it.qty, note: it.note ?? '' }));
  } catch { quote.value = null; quoteRows.value = []; }
  finally { quoteLoading.value = false; }
}
function addQuoteRow() { quoteRows.value.push({ itemId: null, name: '', unit: '项', price: 0, qty: 1, note: '' }); }
/** 从检测项生成：按样品去重每个项目一行，数量 = 该项目的任务数；已有明细不覆盖 */
function quoteFromTasks() {
  const tasks = entrustDetail.value?.tasks ?? [];
  const counter = new Map<string, { itemId: string; name: string; unit: string; qty: number }>();
  for (const t of tasks as Array<{ itemId?: string; itemName?: string; unit?: string }>) {
    const key = t.itemId || t.itemName || '';
    if (!key) continue;
    const cur = counter.get(key) ?? { itemId: t.itemId ?? '', name: t.itemName ?? '', unit: t.unit ?? '项', qty: 0 };
    cur.qty += 1; counter.set(key, cur);
  }
  for (const [key, v] of counter) {
    if (quoteRows.value.some((r) => (r.itemId || r.name) === key)) continue;
    quoteRows.value.push({ itemId: v.itemId || null, name: v.name, unit: v.unit, price: 0, qty: v.qty, note: '' });
  }
  if (!counter.size) error.value = '该委托单还没有检测项，先在"检测项"页签添加';
}
async function saveQuote() {
  const id = selectedEntrustId.value; if (!id) return;
  const rows = quoteRows.value.filter((r) => r.name.trim());
  if (!rows.length) { error.value = '报价至少要有一行有效明细'; return; }
  quoteSaving.value = true;
  try {
    quote.value = await limsApi.saveQuote(id, rows.map((r) => ({ itemId: r.itemId, name: r.name.trim(), unit: r.unit.trim() || null, priceFen: Math.round((Number(r.price) || 0) * 100), qty: Number(r.qty) || 1, note: r.note.trim() || null })));
    quoteRows.value = quote.value.items.map((it) => ({ itemId: it.itemId ?? null, name: it.name, unit: it.unit ?? '', price: it.priceFen / 100, qty: it.qty, note: it.note ?? '' }));
    await reloadDetail(); await load();
    error.value = ''; say(`报价已保存，委托金额更新为 ¥${yuan(quote.value.totalFen)}`);
  } catch (e) { error.value = (e as Error).message; }
  finally { quoteSaving.value = false; }
}
watch([entrustDetailTab, selectedEntrustId], ([tab, id]) => { if (tab === 'commerce' && id && !quote.value) loadQuote(String(id)); }, { immediate: true });
watch(selectedEntrustId, () => { quote.value = null; quoteRows.value = []; });

async function reloadDetail() {
  if (!selectedEntrustId.value) return;
  try { entrustDetail.value = await limsApi.entrustDetail(selectedEntrustId.value); } catch { /* 列表已提示 */ }
}

async function loadMeta() {
  meta.value = await limsApi.meta();
  labels.value = meta.value.statusLabels;
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    if (tab.value === 'dashboard') {
      dashboard.value = await limsApi.dashboard();
    } else if (tab.value === 'entrusts') {
      entrusts.value = (await limsApi.entrusts({ keyword: keyword.value.trim() || undefined })).rows;
      if (selectedEntrustId.value && !entrusts.value.some((e) => e.id === selectedEntrustId.value)) {
        selectedEntrustId.value = '';
        entrustDetail.value = null;
      } else {
        await reloadDetail();
      }
      // 从任务/报告跳过来时直接展开这张单的明细；已选中同一张就不重复请求
      if (deepEntrust.value && selectedEntrustId.value !== deepEntrust.value.id) {
        await selectEntrust(deepEntrust.value.id);
      }
    } else if (tab.value === 'samples') {
      samples.value = (await limsApi.samples({ keyword: keyword.value.trim() || undefined, status: statusFilter.value || undefined })).rows;
    } else if (tab.value === 'tasks') {
      const res = await limsApi.tasks({ status: statusFilter.value || undefined, keyword: keyword.value.trim() || undefined, entrustId: deepEntrust.value?.id });
      tasks.value = res.rows;
      taskStaff.value = res.staff ?? [];
      selectedTaskIds.value = [];
      taskTotal.value = res.total ?? res.rows.length;
      taskHasMore.value = Boolean(res.hasMore);
      // 已录入的行把库里存的值回填到编辑框，否则用户只看到 placeholder，误以为没存上
      for (const t of tasks.value) if (t.status === 'entered' && !draft[t.id]) draft[t.id] = t.result || '';
      if (can('lims:task')) await loadQcMap();
    } else if (tab.value === 'reports') {
      const res = await limsApi.reports({ status: statusFilter.value || undefined, keyword: keyword.value.trim() || undefined });
      reports.value = res.rows;
      reportLabels.value = res.labels;
      if (can('lims:task')) await loadQcMap();
    } else {
      const res = await limsApi.audit({ action: actionFilter.value || undefined, limit: 200 });
      auditRows.value = res.rows;
      auditVerify.value = res.verify;
    }
  } catch (e: any) {
    error.value = e?.message ?? '加载失败';
  } finally {
    loading.value = false;
  }
}

async function reloadAll() {
  await Promise.all([can('lims:task') && loadMeta(), load()]);
}

/** 顶部 toast：导入/签名这类动作的即时反馈都走它，别用 alert 打断节奏 */
const toast = ref('');
function say(msg: string) {
  toast.value = msg;
  setTimeout(() => { toast.value = ''; }, 4200);
}

function openSampleDrawer(id: string) {
  sampleDrawerId.value = id;
}

// ── 样品流转单据（领用出库 / 归还 / 销毁申请）：三级能力收进样品页内 ──
const sampleView = ref<'list' | 'docs'>('list');
const sampleDocsRef = ref<InstanceType<typeof AdminLimsSampleDocs> | null>(null);
const selectedSampleIds = ref<string[]>([]);
function toggleSample(id: string, on: boolean) {
  selectedSampleIds.value = on ? [...new Set([...selectedSampleIds.value, id])] : selectedSampleIds.value.filter((x) => x !== id);
}
const retentionLabel = {pending:'留样待审批',active:'留样中',soon:'留样临期',due:'留样到期',rejected:'留样已驳回',closed:'留样结束'};
const selectableSamples = computed(()=>samples.value.filter(s=>['sampled','received','stored','outbound','completed'].includes(s.status) && !s.disposeDocId && !s.retention?.locked));
const selectedSamples = computed(() => samples.value.filter((s) => selectedSampleIds.value.includes(s.id)));
const allStoredSelected = computed(() => selectedSamples.value.length > 0 && selectedSamples.value.every((s) => s.status === 'stored' && s.retention?.phase!=='due' && !s.disposeDocId && !s.retention?.locked));
const allOutboundSelected = computed(() => selectedSamples.value.length > 0 && selectedSamples.value.every((s) => s.status === 'outbound'));
const disposableSelected = computed(() => selectedSamples.value.length > 0 && selectedSamples.value.every((s) => ['sampled', 'received', 'stored', 'completed'].includes(s.status) && !s.disposeDocId && !s.retention?.locked));
function openSampleDoc(kind: 'outbound' | 'return' | 'dispose', ids?: string[]) {
  sampleDocsRef.value?.openCreate(kind, ids ?? selectedSampleIds.value);
}
function startRetainedDisposal(id:string) {
  sampleDrawerId.value=null;
  openSampleDoc('dispose',[id]);
}
function onSampleDocsChanged() { selectedSampleIds.value = []; load(); }
function lateDays(due?: string | null) {
  if (!due) return 0;
  const d = Math.floor((Date.now() - new Date(due.replace(' ', 'T')).getTime()) / 86400000);
  return d > 0 ? d : 0;
}

async function moveSample(id: string, status: string, okText: string) {
  try {
    await limsApi.sampleStatus(id, status);
    say(okText);
    await load();
  } catch (e) {
    say(e instanceof Error ? e.message : '状态更新失败');
  }
}

// ── 质控 ────────────────────────────────────────────────────
/**
 * 质控是"这批数据能不能出报告"的前置条件，所以挂在检测任务上：
 *  - 任务行上直接显示"质控 2/2 通过"或"1 条未通过"，不用点开才知道
 *  - 报告页在生成前就把未通过的批次标红并禁用，别等提交了才 400
 */
/** 任务列表一页 200 条，翻页时把后面的接在末尾（不整页替换，免得已填的草稿丢焦点） */
async function loadMoreTasks() {
  if (taskLoadingMore.value || !taskHasMore.value) return;
  taskLoadingMore.value = true;
  try {
    const res = await limsApi.tasks({
      status: statusFilter.value || undefined,
      keyword: keyword.value.trim() || undefined,
      entrustId: deepEntrust.value?.id,
      offset: tasks.value.length,
    });
    const seen = new Set(tasks.value.map((t) => t.id));
    for (const t of res.rows) if (!seen.has(t.id)) tasks.value.push(t);
    taskStaff.value = res.staff ?? taskStaff.value;
    taskTotal.value = res.total ?? tasks.value.length;
    taskHasMore.value = Boolean(res.hasMore);
    for (const t of tasks.value) if (t.status === 'entered' && !draft[t.id]) draft[t.id] = t.result || '';
    await loadQcMap();
  } catch (e: any) {
    say(e?.message ?? '加载更多失败');
  } finally {
    taskLoadingMore.value = false;
  }
}

const qcMap = ref<Record<string, { total: number; pass: number; fail: number }>>({});
const qcByEntrust = ref<Record<string, { total: number; pass: number; fail: number }>>({});
const qcFailTotal = computed(() => Object.values(qcByEntrust.value).reduce((n, x) => n + x.fail, 0));

async function loadQcMap() {
  const res = await limsApi.qcSummary();
  const byTask: Record<string, { total: number; pass: number; fail: number }> = {};
  const byEntrust: Record<string, { total: number; pass: number; fail: number }> = {};
  const seen = new Set<string>();
  const bump = (m: Record<string, { total: number; pass: number; fail: number }>, k: string, ok: boolean) => {
    m[k] ??= { total: 0, pass: 0, fail: 0 };
    m[k].total += 1;
    if (ok) m[k].pass += 1; else m[k].fail += 1;
  };
  for (const q of res.current) {
    // 同一任务同一类型以最新一条为准（服务端已按时间倒序）：复测经复核后不再算"未通过"，但记录仍留档
    const key = `${q.taskId}|${q.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const ok = q.verdict === 'pass' && !['pending','returned'].includes(q.reviewState || '');
    bump(byTask, q.taskId, ok);
    if (q.entrustId) bump(byEntrust, q.entrustId, ok);
  }
  qcMap.value = byTask;
  qcByEntrust.value = byEntrust;
}
const qcOf = (taskId: string) => qcMap.value[taskId];
const qcFailOfEntrust = (entrustId: string) => qcByEntrust.value[entrustId]?.fail ?? 0;

const QC_KINDS = [
  { key: 'blank', label: '空白样', hint: '空白测定值应低于方法检出限（未维护检出限时按限值 1/10 估算）' },
  { key: 'parallel', label: '平行样', hint: '两次平行测定，相对偏差 RPD 应 ≤ 20%' },
  { key: 'spike', label: '加标回收', hint: '回收率应在 80%–120% 之间' },
  { key: 'curve', label: '标准曲线', hint: '相关系数 r 应 ≥ 0.999' },
];
interface QcLevel { label: string; base: string; spiked: string; added: string }
const qc = reactive({
  open: false, saving: false, error: '', taskId: '', taskLabel: '', kind: 'blank',
  rows: [] as QcRow[],
  curves: [] as CurveRow[],
  form: { value: '', a: '', b: '', base: '', spiked: '', added: '', r: '', curveId: '' },
  levels: [
    { label: '低', base: '', spiked: '', added: '' },
    { label: '中', base: '', spiked: '', added: '' },
    { label: '高', base: '', spiked: '', added: '' },
  ] as QcLevel[],
  result: null as { verdict: 'pass' | 'fail'; reason: string; metric: number } | null,
  // QC 实物样：质控记录必须能指到一瓶真实存在的样（编号、母样、浓度），评审要看
  entrustId: '', itemId: '', samples: [] as QcSampleRow[], sampleId: '', sampleLoading: false,
  sampleCreate: false, sampleParent: '', sampleConc: '', sampleUnit: '', sampleSaving: false,
  parentSamples: [] as Array<{ id: string; code: string; name: string }>,
});
const qcKindHint = computed(() => QC_KINDS.find((k) => k.key === qc.kind)?.hint ?? '');
const qcCurveEq = computed(() => {
  const c = qc.curves.find((x) => x.id === qc.form.curveId);
  return c ? `y = ${c.eq} · 有效期至 ${c.expiresAt ?? '未设'} · 超过有效期不能引用` : '';
});
function addQcLevel() {
  qc.levels.push({ label: `第 ${qc.levels.length + 1} 档`, base: '', spiked: '', added: '' });
}

const opinions = reactive<Record<string,string>>({});
async function decideQc(row:QcRow, decision:'approved'|'returned') {
  if (qc.saving) return;
  qc.error = '';
  qc.saving = true;
  try {
    await limsApi.reviewQc(row.id,decision,opinions[row.id]);
    qc.result = null;
    qc.rows = (await limsApi.qc({taskId:qc.taskId})).rows;
    await loadQcMap();
    say(decision==='approved'?'复核通过':'已退回复测');
  } catch(e:any) { qc.error = e.message || '复核失败'; }
  finally { qc.saving = false; }
}
function openQc(t: TaskRow) {
  qc.open = true;
  qc.taskId = t.id;
  qc.taskLabel = `${t.sampleCode} · ${t.itemName}`;
  qc.kind = 'blank';
  qc.form = { value: '', a: '', b: '', base: '', spiked: '', added: '', r: '', curveId: '' };
  qc.levels = [
    { label: '低', base: '', spiked: '', added: '' },
    { label: '中', base: '', spiked: '', added: '' },
    { label: '高', base: '', spiked: '', added: '' },
  ];
  qc.result = null;
  qc.error = '';
  qc.rows = [];
  qc.curves = [];
  qc.entrustId = t.entrustId; qc.itemId = t.itemId; qc.sampleId = ''; qc.samples = []; qc.sampleCreate = false; qc.sampleParent = ''; qc.sampleConc = ''; qc.sampleUnit = t.unit || '';
  loadQcSamples();
  qc.parentSamples = [];
  limsApi.entrustDetail(t.entrustId).then((d) => { if (qc.entrustId === t.entrustId) qc.parentSamples = d.samples.map((x) => ({ id: x.id, code: x.code, name: x.name })); }).catch(() => { /* 母样列表只影响可选项 */ });
  limsApi.qc({ taskId: t.id }).then((r) => { qc.rows = r.rows; }).catch(() => { /* 读历史失败不影响录新的 */ });
  // 标准曲线直接引用曲线库：r 与方程都从库里带，避免手抄错一位小数点
  if (can('lims:curve')) limsCurveApi.list({ itemId: t.itemId, status: 'active' }).then((r) => {
    if (qc.taskId !== t.id) return;
    qc.curves = r.rows.filter((c) => !c.isExpired);
    if (qc.curves.length) qc.form.curveId = qc.curves[0].id;
  }).catch(() => { /* 没有曲线库权限就退回手填 r */ });
}

async function submitQc() {
  qc.error = '';
  // input[type=number] 的 v-model 会直接给 number，这里统一按"可能为空、可能是数字串"处理
  const numOr = (v: string | number, label: string) => {
    const x = v === '' || v === null || v === undefined ? NaN : Number(v);
    if (!Number.isFinite(x)) throw new Error(`填一下${label}`);
    return x;
  };
  try {
    let data: Record<string, unknown>;
    if (qc.kind === 'blank') data = { value: numOr(qc.form.value, '空白样测定值') };
    else if (qc.kind === 'parallel') data = { a: numOr(qc.form.a, '平行 A 值'), b: numOr(qc.form.b, '平行 B 值') };
    else if (qc.kind === 'spike') {
      // 只提交填了数的档；一档都不填就退回单点输入
      const filled = qc.levels.filter((l) => String(l.base).trim() !== '' || String(l.spiked).trim() !== '' || String(l.added).trim() !== '');
      if (filled.length) {
        data = {
          levels: filled.map((l, i) => ({
            level: l.label || `第 ${i + 1} 档`,
            base: numOr(l.base, `${l.label} 的本底值`),
            spiked: numOr(l.spiked, `${l.label} 的加标后测定值`),
            added: numOr(l.added, `${l.label} 的加标量`),
          })),
        };
      } else {
        data = { base: numOr(qc.form.base, '本底值'), spiked: numOr(qc.form.spiked, '加标后测定值'), added: numOr(qc.form.added, '加标量') };
      }
    } else {
      data = qc.form.curveId ? { curveId: qc.form.curveId } : { r: numOr(qc.form.r, '相关系数 r') };
    }
    qc.saving = true;
    const res = await limsApi.createQc({ taskId: qc.taskId, kind: qc.kind, data, qcSampleId: qc.sampleId || undefined });
    qc.result = res.reviewState ? null : { verdict: res.verdict, reason: res.reason, metric: res.metric };
    qc.rows = (await limsApi.qc({ taskId: qc.taskId })).rows;
    await loadQcMap();
    say(res.reviewState ? '复测合格，等待其他审核人复核' : res.verdict === 'pass' ? '本次质控通过' : '质控未通过：数据不可用，报告生成会被拦截');
  } catch (e: any) {
    qc.error = e?.message ?? '录质控失败';
  } finally {
    qc.saving = false;
  }
}

/** 当前委托下"已制备、未使用"且类型一致的 QC 实物样；列表随质控类型联动过滤 */
async function loadQcSamples() {
  if (!qc.entrustId) return;
  qc.sampleLoading = true;
  try { qc.samples = (await limsApi.qcSamples({ entrustId: qc.entrustId })).rows.filter((r) => r.status === 'prepared'); }
  catch { qc.samples = []; }
  finally { qc.sampleLoading = false; }
}
const qcSampleOptions = computed(() => qc.samples.filter((r) => r.kind === qc.kind && (!r.itemId || !qc.itemId || r.itemId === qc.itemId)));
watch(() => qc.kind, () => { if (!qcSampleOptions.value.some((r) => r.id === qc.sampleId)) qc.sampleId = ''; });
async function createQcSampleInline() {
  if (!qc.entrustId) return;
  qc.sampleSaving = true;
  try {
    const row = await limsApi.createQcSample({ entrustId: qc.entrustId, kind: qc.kind, parentSampleId: qc.sampleParent || null, itemId: qc.itemId || null, concentration: qc.sampleConc.trim() || undefined, unit: qc.sampleUnit.trim() || undefined });
    await loadQcSamples();
    qc.sampleId = row.id; qc.sampleCreate = false; qc.sampleConc = '';
    say(`已制备 QC 实物样 ${row.code}，本次质控将引用它`);
  } catch (e: any) { qc.error = e?.message ?? '制备 QC 实物样失败'; }
  finally { qc.sampleSaving = false; }
}

// ── 结果录入：曲线反算 ─────────────────────────────────────
/**
 * 仪器的响应值不是浓度。检测员在仪器软件里读到 0.205，要先按当天启用的曲线
 * 反算成 1.23 mg/L 再录进来——以前这一步靠计算器和手抄，最容易被评审挑"换算不可追溯"。
 * 这里把曲线库接到录结果边上：选曲线、砸响应值、看反算，一键回填再保存。
 */
const curveEntry = reactive({
  open: false, taskId: '', label: '', itemId: '',
  curves: [] as CurveRow[], curveId: '', resp: '',
  result: null as CurveApplyResult | null,
  error: '', loading: false, saving: false,
});

const curveEntryRow = computed(() => curveEntry.curves.find((c) => c.id === curveEntry.curveId) ?? null);
const curveEntrySingle = computed(() => (curveEntry.result?.results.length ?? 0) === 1);

function openCurveEntry(t: TaskRow) {
  curveEntry.open = true;
  curveEntry.taskId = t.id;
  curveEntry.label = `${t.sampleCode} · ${t.itemName}`;
  curveEntry.itemId = t.itemId;
  curveEntry.resp = '';
  curveEntry.result = null;
  curveEntry.error = '';
  curveEntry.curves = [];
  curveEntry.curveId = '';
  limsCurveApi.list({ itemId: t.itemId, status: 'active' }).then((r) => {
    if (curveEntry.taskId !== t.id) return;
    curveEntry.curves = r.rows.filter((c) => !c.isExpired);
    if (curveEntry.curves.length) curveEntry.curveId = curveEntry.curves[0].id;
  }).catch(() => { /* 没曲线权限就提示去建，不挡录结果 */ });
}

watch(() => [curveEntry.resp, curveEntry.curveId, curveEntry.taskId], () => {
  curveEntry.result = null;
  curveEntry.error = '';
}, { flush:'sync' });

async function runCurveEntry() {
  const { taskId, curveId, resp } = curveEntry;
  const values = curveEntry.resp.split(/[\s,，;；]+/).filter(Boolean).map(Number);
  if (!values.length || !values.every(Number.isFinite)) { curveEntry.error = '把仪器读数粘进来再反算'; return; }
  if (!curveEntry.curveId) { curveEntry.error = '这个项目还没有启用中的曲线'; return; }
  curveEntry.loading = true;
  curveEntry.error = '';
  try {
    const result = await limsCurveApi.apply(curveId, values);
    if (curveEntry.taskId !== taskId || curveEntry.curveId !== curveId || curveEntry.resp !== resp) return;
    curveEntry.result = result;
    if (curveEntry.result.notice) curveEntry.error = curveEntry.result.notice;
  } catch (e: any) {
    curveEntry.result = null;
    curveEntry.error = e?.message ?? '反算失败';
  } finally {
    curveEntry.loading = false;
  }
}

async function applyCurveEntry() {
  if (!curveEntrySingle.value || curveEntry.saving || !curveEntry.result) return;
  const point = curveEntry.result.results[0];
  if (!point.inRange || point.belowZero) return;
  const t = tasks.value.find(x=>x.id===curveEntry.taskId);
  if (!t) { curveEntry.error = '任务列表已变化，请刷新'; return; }
  curveEntry.saving = true;
  try {
    const res = await limsApi.enterResult(t.id, '', undefined, undefined, {curveId:curveEntry.curveId,response:point.response});
    draft[t.id] = res.result;
    Object.assign(t, {result:res.result,judge:res.judge,status:res.status,resources:res.resources,curveSource:res.curveSource});
    curveEntry.open = false;
    say('已按 ' + res.curveSource?.code + ' 保存结果 ' + res.result);
  } catch (e) { curveEntry.error = (e as Error).message; }
  finally { curveEntry.saving = false; }
}

// ── 原始记录 / 附件 ─────────────────────────────────────────
/**
 * 附件 = 防篡改的物证：上传时算 sha256 存库，复核时重新读盘再算一次。
 * 文件落盘在库文件旁边的 lims-attach/，备份数据库时一起打包就行。
 */
const att = reactive({
  open: false, busy: false, error: '', taskId: '', label: '',
  rows: [] as AttachRow[],
  verdicts: {} as Record<string, { ok: boolean; reason: string }>,
});
const kb = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
const shortHash = (h: string) => `${h.slice(0, 8)}…${h.slice(-8)}`;

async function openAttach(t: TaskRow) {
  att.open = true;
  att.taskId = t.id;
  att.label = `${t.sampleCode} · ${t.itemName}`;
  att.error = '';
  att.rows = [];
  att.verdicts = {};
  try {
    att.rows = (await limsApi.attachments('task', t.id)).rows;
  } catch (e: any) {
    att.error = e?.message ?? '读附件失败';
  }
}

/** 按扩展名给附件一个可读的类型标签：照片/PDF/表格/文本各有颜色。 */
function fileKind(name: string): string {
  const ext = (name.split('.').pop() ?? '').toLowerCase();
  if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'heic'].includes(ext)) return 'IMG';
  if (ext === 'pdf') return 'PDF';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'XLS';
  if (['doc', 'docx'].includes(ext)) return 'DOC';
  if (['txt', 'log'].includes(ext)) return 'TXT';
  return (ext || 'FILE').slice(0, 3).toUpperCase();
}

/** 单文件上传：算 sha256 → 入库 → 回读列表。拖拽和点选都走这里。 */
async function uploadAttach(file: File) {
  att.error = '';
  att.busy = true;
  try {
    await limsApi.uploadAttach(file, 'task', att.taskId);
    att.rows = (await limsApi.attachments('task', att.taskId)).rows;
    say(`已归档「${file.name}」，sha256 已入库`);
  } catch (e: any) {
    att.error = e?.message ?? '上传失败';
  } finally {
    att.busy = false;
  }
}

async function onAttachFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) await uploadAttach(file);
  input.value = '';
}

async function onAttachDrop(ev: DragEvent) {
  const file = ev.dataTransfer?.files?.[0];
  if (file) await uploadAttach(file);
}

async function verifyAttach(id: string) {
  att.busy = true;
  try {
    const r = await limsApi.verifyAttach(id);
    att.verdicts[id] = { ok: r.ok, reason: r.reason };
    say(r.ok ? '复核通过：文件字节与登记时完全一致' : `复核不通过：${r.reason}`);
  } catch (e: any) {
    att.error = e?.message ?? '复核失败';
  } finally {
    att.busy = false;
  }
}

// ── 新建任务单 ──────────────────────────────────────────────
const create = reactive({
  open: false, error: '', saving: false,
  client: '', contractNo: '', bizType: 'sample', categoryId: '', sampleCount: 1,
  itemIds: [] as string[], dueAt: '', note: '',
});
const createItems = computed(() => (meta.value?.items ?? []).filter((i) => !create.categoryId || i.categoryId === create.categoryId));
const createSummary = computed(() => `${create.sampleCount} 个样品 × ${create.itemIds.length} 个项目 = ${create.sampleCount * create.itemIds.length} 条检测任务`);

function openCreate() {
  create.open = true; create.error = ''; create.saving = false;
  create.client = ''; create.contractNo = ''; create.bizType = 'sample';
  create.categoryId = meta.value?.categories[0]?.id ?? '';
  create.sampleCount = 1; create.itemIds = []; create.dueAt = ''; create.note = '';
}
function toggleItem(id: string) {
  create.itemIds = create.itemIds.includes(id) ? create.itemIds.filter((x) => x !== id) : [...create.itemIds, id];
}
async function submitCreate() {
  create.error = '';
  if (!create.client.trim()) { create.error = '客户名称必填'; return; }
  if (!create.itemIds.length) { create.error = '至少选一个检测项目'; return; }
  create.saving = true;
  try {
    const res = await limsApi.createEntrust({
      client: create.client.trim(), contractNo: create.contractNo.trim(), bizType: create.bizType,
      categoryId: create.categoryId, sampleCount: create.sampleCount, itemIds: create.itemIds,
      dueAt: create.dueAt || undefined, note: create.note.trim(),
    });
    create.open = false;
    say(`任务单 ${res.no} 已生成：${res.sampleCount} 个样品、${res.taskCount} 条检测任务`);
    await reloadAll();
  } catch (e: any) {
    create.error = e?.message ?? '创建失败';
  } finally {
    create.saving = false;
  }
}

// ── 结果录入 ────────────────────────────────────────────────
const draft = reactive<Record<string, string>>({});
// ── 结果计算（修约 / 检出限 / 单位换算）─────────────────────
/**
 * 客户问得最多的一句是"你这个判定怎么来的"。
 * 所以把服务端的计算过程原样摆出来：换算 → 修约 → 检出限 → 判定，四步一屏看完。
 */
const calc = reactive({
  open: false, loading: false, error: '', taskId: '', label: '', value: '', unit: '',
  res: null as CalcResult | null,
});
function openCalc(t: TaskRow) {
  calc.open = true;
  calc.taskId = t.id;
  calc.label = `${t.sampleCode} · ${t.itemName}（限值 ${t.limitOp} ${t.limitValue} ${t.unit}）`;
  calc.value = (draft[t.id] || t.result || '').toString();
  calc.unit = '';
  calc.res = null;
  calc.error = '';
}
async function runCalc() {
  calc.error = '';
  if (!calc.value.trim()) { calc.error = '先填一个测定值'; return; }
  calc.loading = true;
  try {
    calc.res = await limsApi.calcResult(calc.taskId, calc.value.trim(), calc.unit.trim() || undefined);
  } catch (e: any) {
    calc.error = e?.message ?? '试算失败';
  } finally {
    calc.loading = false;
  }
}

/**
 * 录入一条结果。
 *
 * 这里刻意不再 reloadAll：检测员一天要录几十条，每存一条就整表重拉会让页面闪、
 * 焦点丢、滚动条回顶——"每录一条都要重新找下一行"是最伤效率的那种小摩擦。
 * 改成用接口返回的 result/judge/status 就地更新这一行，再把焦点交给下一条待录入。
 */
async function saveResult(t: TaskRow, silent = false): Promise<boolean> {
  const value = (draft[t.id] ?? '').trim();
  if (t.curveSource && value === t.result) return true;
  if (!value) { if (!silent) say('先填结果再保存'); return false; }
  try {
    const res = await limsApi.enterResult(t.id, value);
    // 存完把回填值留在框里，而不是清空：清空后这一行看起来像"没录进去"，
    // 而且再按一次回车就会把空值当新值提交（校验挡住，但白跑一次）。
    draft[t.id] = res.result ?? value;
    t.result = res.result;
    t.curveSource = res.curveSource;
    t.resources = res.resources;
    t.judge = res.judge;
    t.status = res.status;
    t.enteredAt = new Date().toISOString();
    if (!silent) {
      const tail = res.calc?.steps?.length ? ` · ${res.calc.steps[res.calc.steps.length - 1]}` : '';
      say(`已录入 ${t.sampleCode} / ${t.itemName}：${res.result}（${res.judge === 'pass' ? '合格' : res.judge === 'fail' ? '超标' : '不判定'}）${tail}`);
      void focusNext(t.id);
    }
    return true;
  } catch (e: any) {
    if (!silent) say(e?.message ?? '保存失败');
    else throw e;
    return false;
  }
}

/** 回车存完自动跳到下一条待录入，键盘不用离开输入区 */
async function focusNext(id: string) {
  await nextTick();
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-tid]'));
  const at = inputs.findIndex((el) => el.dataset.tid === id);
  if (at < 0) return;
  const next = inputs.slice(at + 1).find((el) => !el.value) ?? inputs[at + 1];
  next?.focus();
}

/** 本页填了值、且和库里存的**不一样**的行（已录入但没改的不算，避免"保存本页"把整页又提交一遍） */
const draftIds = computed(() => tasks.value
  .filter((t) => (t.status === 'pending' || t.status === 'entered')
    && (draft[t.id] ?? '').trim()
    && (draft[t.id] ?? '').trim() !== String(t.result ?? '').trim())
  .map((t) => t.id));

/** 批量保存：一次把本页填好的都提交，失败的不影响其他行，最后统一说结果 */
async function saveMany() {
  const ids = [...draftIds.value];
  if (!ids.length) { say('本页没有待保存的结果'); return; }
  let ok = 0; const errs: string[] = [];
  for (const id of ids) {
    const t = tasks.value.find((x) => x.id === id);
    if (!t) continue;
    try { if (await saveResult(t, true)) ok++; } catch (e: any) {
      errs.push(`${t.sampleCode}/${t.itemName}：${e?.message ?? '失败'}`);
    }
  }
  say(`本页录入 ${ok} 条${errs.length ? `，${errs.length} 条失败——${errs[0]}` : '，全部按同一套换算与判定入库'}`);
  if (errs.length) await load();
}

/**
 * 粘贴一整列：从仪器软件/Excel 复制一列结果，粘到某一行，按**同一检测项目**往下填。
 *
 * 为什么只填同一项目：任务表是"样品为主序"的（样品1-COD、样品1-氨氮、样品2-COD…），
 * 如果按视觉上的下一行连续填，一列 COD 数据会被灌进氨氮行——这是会写错报告的那种错。
 * 仪器一次出一列通常就是"某个项目的一批样品"，所以按 itemId 过滤既符合真实操作，
 * 也保证"粘错位置"最多是填不满，不会张冠李戴。单值粘贴不拦，交回浏览器默认行为。
 */
function onPasteColumn(t: TaskRow, ev: ClipboardEvent) {
  const text = ev.clipboardData?.getData('text') ?? '';
  const lines = text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  if (lines.length < 2) return;
  ev.preventDefault();
  const editable = tasks.value.filter((x) =>
    (x.status === 'pending' || x.status === 'entered') && x.itemId === t.itemId);
  const start = editable.findIndex((x) => x.id === t.id);
  if (start < 0) return;
  let n = 0;
  let last = t.sampleCode;
  for (let i = 0; i < lines.length; i++) {
    const row = editable[start + i];
    if (!row) break;
    draft[row.id] = lines[i];
    last = row.sampleCode;
    n++;
  }
  const rest = lines.length - n;
  say(`已把 ${n} 行数据填进「${t.itemName}」（${t.sampleCode} → ${last}）${rest > 0 ? `，还有 ${rest} 个值没地方放——是不是筛选条件太窄了` : ''}；核对后点「保存本页」`);
}

// ── 报告 ────────────────────────────────────────────────────
const gen = reactive({ open: false, error: '', saving: false, entrustId: '', note: '', options: [] as EntrustRow[] });
async function openGen() {
  gen.open = true; gen.error = ''; gen.saving = false; gen.entrustId = ''; gen.note = '';
  try {
    // 只有"检测项全部批准"的单子能出报告——列表里先把不能出的置灰，别让人点了才报错
    gen.options = (await limsApi.entrusts({})).rows;
    // 默认选中第一张能出报告的单子：不然点"生成"只回一句"先选一张"，人还得自己找哪张能选
    gen.entrustId = gen.options.find((e) => !e.reportNo && e.approvedCount === e.taskCount)?.id ?? '';
  } catch (e: any) {
    gen.error = e?.message ?? '任务单加载失败';
  }
}
async function submitGen() {
  if (!gen.entrustId) {
    gen.error = !gen.options.length
      ? '还没有任务单，先去建一张'
      : gen.options.every((e) => e.reportNo) ? '这些单都已经有报告了，要重出先作废旧报告'
        : '没有可出报告的单：检测项还没全部批准，或已经出过报告';
    return;
  }
  if (qcFailOfEntrust(gen.entrustId)) {
    gen.error = `这张单有 ${qcFailOfEntrust(gen.entrustId)} 条质控未通过，数据不可用；先复测并在任务行补一条质控记录`;
    return;
  }
  gen.saving = true; gen.error = '';
  try {
    const res = await limsApi.createReport({ entrustId: gen.entrustId, note: gen.note.trim() });
    gen.open = false;
    say(`报告 ${res.no} 已生成：${res.stats.total} 项、合格 ${res.stats.pass} 项${res.stats.fail ? `、超标 ${res.stats.fail} 项` : ''}`);
    await reloadAll();
    await openReport({ id: res.id } as ReportRow);
  } catch (e: any) {
    gen.error = e?.message ?? '生成失败';
  } finally {
    gen.saving = false;
  }
}
const rpt = reactive({ open: false, loading: false, data: null as ReportDetail | null });
/** 照片缩略图：附件原件要带登录态取，`<img src>` 带不了 header，所以先换 objectURL */
const rptPhotos = ref<Record<string, string>>({});
function releaseRptPhotos() {
  Object.values(rptPhotos.value).forEach((u) => URL.revokeObjectURL(u));
  rptPhotos.value = {};
}
async function loadRptPhotos(d: ReportDetail) {
  const list = d.snapshot.samplePhotos ?? [];
  for (const p of list) {
    if (!p.id || rptPhotos.value[p.id]) continue;
    try {
      const blob = await limsQualityApi.photoBlob(p.id);
      rptPhotos.value[p.id] = URL.createObjectURL(blob);
    } catch {
      // 取不到就只显示清单，不编一张假图
    }
  }
}
function photosOfSample(sampleId?: string) {
  if (!sampleId) return [] as Array<{ id?: string; name: string; sha256: string; size: number; createdAt: string }>;
  return (rpt.data?.snapshot.samplePhotos ?? []).filter((p) => p.sampleId === sampleId);
}
const deliveryLabels={open:'待交付',waiting:'待客户签收',received:'客户已签收',expired:'领取链接已过期',inactive:'未开放领取'};
const logLabels:Record<string,string>={'delivery.revoke':'撤销领取链接','delivery.pdf':'后台获取 PDF','delivery.issue':'生成领取链接','delivery.download':'客户领取 PDF','delivery.receipt':'客户签收','delivery.print':'发起打印'};
const delivery=reactive({url:'',recipient:'',busy:false,error:''});
async function refreshDelivery(id:string) {
  const updated=await limsApi.reportDetail(id);
  if(rpt.data?.id===id) rpt.data=updated;
  const row=reports.value.find(x=>x.id===id);
  if(row) row.deliveryState=updated.delivery.state;
}
async function deliver() {
  const r=rpt.data;
  if(!r || delivery.busy) return;
  if(r.delivery.state==='waiting' && !window.confirm('换发后原领取链接立即失效，确定换发？')) return;
  delivery.busy=true;
  delivery.error='';
  try {
    const result=await limsApi.issueDelivery(r.id,delivery.recipient,r.delivery.version);
    if(rpt.data?.id===r.id) delivery.url=result.url;
    await refreshDelivery(r.id);
  } catch(e:any) { delivery.error=e.message; }
  finally { delivery.busy=false; }
}
async function revokeLink() {
  const r=rpt.data;
  if (!r || !window.confirm('撤销后客户不能再通过此链接领取或签收，确认撤销？')) return;
  delivery.busy=true;
  try {
    await limsApi.revokeDelivery(r.id,r.delivery.version);
    delivery.url=''; delivery.error='';
    await refreshDelivery(r.id);
  } catch(e:any) {delivery.error=e.message}
  finally {delivery.busy=false}
}
async function copyDelivery(){
  try { await navigator.clipboard.writeText(delivery.url); say('链接已复制，请仅发给指定收件人'); }
  catch { delivery.error='请选中并复制链接'; }
}
async function formalPdf(print=false) {
  const r=rpt.data;
  if(!r || delivery.busy) return;
  delivery.busy=true;
  delivery.error='';
  try {
    const blob=await limsApi.reportPdf(r.id);
    const url=URL.createObjectURL(blob);
    if (print) {
      await limsApi.recordPrint(r.id);
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;bottom:0;width:1px;height:1px;opacity:0';
      frame.onload=()=>{try{frame.contentWindow?.print()}catch{say('请下载正式 PDF 后打印')}};
      frame.src=url;
      document.body.appendChild(frame);
      setTimeout(()=>frame.remove(),120000);
    } else {
      const a=document.createElement('a'); a.href=url; a.download=r.no+'.pdf'; a.click();
    }
    setTimeout(()=>URL.revokeObjectURL(url),120000);
    await refreshDelivery(r.id);
  } catch(e:any) { delivery.error=e.message; }
  finally { delivery.busy=false; }
}
async function openReport(row: Pick<ReportRow,'id'>) {
  delivery.url=''; delivery.error=''; delivery.recipient='';
  rpt.open = true; rpt.loading = true; rpt.data = null;
  releaseRptPhotos();
  try {
    const d = await limsApi.reportDetail(row.id);
    rpt.data = d;
    delivery.recipient=d.delivery.recipient || d.client;
    void loadRptPhotos(d);
  } catch (e: any) {
    say(e?.message ?? '报告加载失败');
    rpt.open = false;
  } finally {
    rpt.loading = false;
  }
}
function signOf(step: string) {
  return rpt.data?.signs.find((x) => x.step === step) ?? null;
}
/**
 * 打印走一个独立 iframe，而不是 window.print()：
 * 后台页面是深色壳 + 固定定位弹窗，直接打印会把壳的布局带进纸张，
 * 794px 的纸放到 A4 可打印区里必被裁右边。iframe 里只有这一张纸，宽高就是 A4。
 */
function printReport() {
  if(rpt.data?.status==='approved') return formalPdf(true);
  const el = document.querySelector('.paper');
  if (!el || !rpt.data) return;
  const css = [...document.styleSheets].map((sheet) => {
    try { return [...sheet.cssRules].map((r) => r.cssText).join('\n'); } catch { return ''; }
  }).join('\n');
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:794px;height:1123px;border:0;opacity:0;pointer-events:none;';
  document.body.appendChild(f);
  const d = f.contentDocument;
  if (!d) { f.remove(); say('打印失败：拿不到打印文档'); return; }
  d.open();
  d.write(`<!doctype html><html><head><meta charset="utf-8"><title>${rpt.data.no}</title><style>${css}
    @page { size: A4; margin: 0 }
    html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
    .paper { width: 794px !important; box-sizing: border-box !important; margin: 0 !important;
      box-shadow: none !important; padding: 46px 52px 36px !important; }
  /* V2.1 检测人员资质推荐 */
.assignee-recommend{border:1px solid #dbe7f2;border-radius:9px;padding:10px;background:#f8fbff;display:flex;flex-direction:column;gap:8px}
.recommend-head{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#1e3a5f;font-size:12px}
.recommend-list{display:flex;flex-direction:column;gap:6px;max-height:230px;overflow:auto}
.recommend-person{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:8px 10px;border:1px solid #dbe4ee;border-radius:7px;background:#fff;color:#334155;text-align:left;cursor:pointer}
.recommend-person:disabled{opacity:.58;cursor:not-allowed;background:#f5f6f8}
.recommend-person.selected{border-color:#2563eb;background:#eff6ff;box-shadow:inset 3px 0 #2563eb}
.recommend-person-main,.recommend-person-meta{display:flex;flex-direction:column;gap:3px;min-width:0}
.recommend-person-main b,.recommend-person-meta b{font-size:12px}
.recommend-person small{font-size:10.5px;color:#64748b;line-height:1.45;white-space:normal}
.recommend-person-meta{text-align:right;flex-shrink:0}
.curve-proof { color:#1d4ed8; font-size:12px; cursor:pointer; white-space:normal; overflow-wrap:anywhere; }
</style></head><body>${el.outerHTML}</body></html>`);
  d.close();
  const win = f.contentWindow;
  if (!win) { f.remove(); say('打印失败：拿不到打印窗口'); return; }
  setTimeout(() => {
    win.focus();
    win.print();
    // 打印对话框关掉之后 iframe 里还留着整张报告，等一会儿再收
    setTimeout(() => f.remove(), 60000);
  }, 300);
}

// ── 作废 / 修订版 ───────────────────────────────────────────
/**
 * 作废不是"撤销"，是留痕：报告已经签发过、客户手里可能已经有纸了。
 * 所以这里强制写原因 + 重输密码，作废后原报告留在库里只读，重出的那份记 supersedes 指向它。
 */
const voidRpt = reactive({ open: false, error: '', saving: false, reason: '', password: '' });
function openVoid() {
  voidRpt.open = true; voidRpt.error = ''; voidRpt.saving = false; voidRpt.reason = ''; voidRpt.password = '';
}
async function submitVoid() {
  if (!rpt.data) return;
  if (voidRpt.reason.trim().length < 4) { voidRpt.error = '写清楚作废原因（至少 4 个字），这条会进审计'; return; }
  if (!voidRpt.password) { voidRpt.error = '请输入登录密码'; return; }
  voidRpt.saving = true; voidRpt.error = '';
  try {
    const res = await limsApi.voidReport(rpt.data.id, voidRpt.reason.trim(), voidRpt.password);
    voidRpt.open = false;
    say(`报告 ${res.no} 已作废，原因已进审计；同一张单可以重新生成修订版`);
    await reloadAll();
    await openReport({ id: rpt.data.id } as ReportRow);
  } catch (e: any) {
    voidRpt.error = e?.message ?? '作废失败';
  } finally {
    voidRpt.saving = false;
  }
}

// ── 签名 ────────────────────────────────────────────────────
const sign = reactive({
  open: false, error: '', saving: false, password: '', reason: '',
  kind: 'task' as 'task' | 'report',
  task: null as TaskRow | null, report: null as ReportDetail | null, step: '', label: '',
});
function openSign(t: TaskRow, step: string, label: string) {
  sign.open = true; sign.error = ''; sign.password = ''; sign.reason = '';
  sign.kind = 'task'; sign.task = t; sign.report = null; sign.step = step; sign.label = label;
}
function openReportSign(step: string, label: string) {
  sign.open = true; sign.error = ''; sign.password = ''; sign.reason = '';
  sign.kind = 'report'; sign.task = null; sign.report = rpt.data; sign.step = step; sign.label = label;
}
async function submitSign() {
  if (sign.kind === 'task' ? !sign.task : !sign.report) return;
  sign.error = '';
  if (!sign.password) { sign.error = '请输入登录密码'; return; }
  sign.saving = true;
  try {
    if (sign.kind === 'report') {
      const res = await limsApi.signReport(sign.report!.id, sign.step, sign.password, sign.reason.trim());
      sign.open = false;
      say(`报告${sign.label}完成，状态：${reportLabels.value[res.status] ?? res.status}`);
      await reloadAll();
      await openReport({ id: sign.report!.id } as ReportRow);
    } else {
      const res = await limsApi.sign(sign.task!.id, sign.step, sign.password, sign.reason.trim());
      sign.open = false;
      say(`${sign.label}完成，状态：${labels.value[res.status] ?? res.status}（签名 ${res.hash.slice(0, 8)}…）`);
      await reloadAll();
      if (rpt.open && rpt.data) await openReport({ id: rpt.data.id } as ReportRow);
    }
  } catch (e: any) {
    sign.error = e?.message ?? '签名失败';
  } finally {
    sign.saving = false;
  }
}

// ── 检测派工 / 提交选人 ─────────────────────────────────────
type RouteStage = 'test' | 'cross' | 'review' | 'approve';
const ROUTE_META: Record<RouteStage, { label: string; perm: keyof TaskCandidate | null; action: string }> = {
  test: { label: '检测员', perm: 'canEnter', action: '指派检测' },
  cross: { label: '校核人', perm: 'canCross', action: '提交校核' },
  review: { label: '审核人', perm: 'canReview', action: '提交审核' },
  approve: { label: '批准人', perm: 'canApprove', action: '提交批准' },
};
const assignDlg = reactive({
  open: false, saving: false, error: '', stage: 'cross' as RouteStage,
  ids: [] as string[], assigneeId: '', note: '', batch: false,
});
const assignCandidates = computed(() => {
  const key = ROUTE_META[assignDlg.stage].perm;
  return key ? taskStaff.value.filter((u) => u[key] === true) : taskStaff.value;
});
function routeOwner(t: TaskRow, stage: RouteStage) {
  if (stage === 'test') return t.analyst || t.testerName || '';
  if (stage === 'cross') return t.crossOwnerName || '';
  if (stage === 'review') return t.reviewOwnerName || '';
  return t.approveOwnerName || '';
}
function canRoute(t: TaskRow, stage: RouteStage) {
  if (me.role === 'admin' || can('lims:task:assign')) return true;
  if (stage === 'test') return false;
  const perm = stage === 'cross' ? 'lims:task:enter' : stage === 'review' ? 'lims:task:cross' : 'lims:task:review';
  const expectedStatus = stage === 'cross' ? 'entered' : stage === 'review' ? 'crossed' : 'reviewed';
  return t.status === expectedStatus && can(perm);
}
async function loadAssigneeSuggestions(itemId: string) {
  assigneeSuggestLoading.value = true;
  assigneeSuggestError.value = '';
  assigneeSuggestions.value = null;
  try {
    assigneeSuggestions.value = await limsApi.suggestTaskAssignees(itemId);
  } catch (e: any) {
    assigneeSuggestError.value = e?.message ?? '智能推荐暂不可用，可继续手动选择人员';
  } finally {
    assigneeSuggestLoading.value = false;
  }
}
function openAssign(t: TaskRow | null, stage: RouteStage) {
  const ids = t ? [t.id] : selectedTaskIds.value.filter((id) => tasks.value.find((x) => x.id === id)?.status === 'pending');
  if (!ids.length) { say(stage === 'test' ? '请先勾选待录入任务' : '当前没有可提交的任务'); return; }
  const current = t ? routeOwner(t, stage) : '';
  const ownerId = t
    ? stage === 'test' ? (t.testerId ?? '') : stage === 'cross' ? (t.crossOwnerId ?? '') : stage === 'review' ? (t.reviewOwnerId ?? '') : (t.approveOwnerId ?? '')
    : '';
  assignDlg.open = true; assignDlg.error = ''; assignDlg.saving = false;
  assignDlg.stage = stage; assignDlg.ids = ids; assignDlg.batch = !t;
  assignDlg.assigneeId = ownerId && assignCandidates.value.some((u) => u.id === ownerId) ? ownerId : '';
  assignDlg.note = '';
  if (!assignDlg.assigneeId && assignCandidates.value.length === 1) assignDlg.assigneeId = assignCandidates.value[0].id;
  if (current && !assignDlg.note) assignDlg.note = '';
  assigneeSuggestions.value = null; assigneeSuggestError.value = ''; assigneeSuggestLoading.value = false;
  if (stage === 'test' && t) void loadAssigneeSuggestions(t.itemId);
}
function toggleTask(id: string, checked: boolean) {
  const set = new Set(selectedTaskIds.value);
  if (checked) set.add(id); else set.delete(id);
  selectedTaskIds.value = [...set];
}
const pendingTaskIds = computed(() => tasks.value.filter((t) => t.status === 'pending').map((t) => t.id));
const allPendingChecked = computed(() => pendingTaskIds.value.length > 0 && pendingTaskIds.value.every((id) => selectedTaskIds.value.includes(id)));
function toggleAllPending(checked: boolean) {
  selectedTaskIds.value = checked ? [...new Set([...selectedTaskIds.value, ...pendingTaskIds.value])] : selectedTaskIds.value.filter((id) => !pendingTaskIds.value.includes(id));
}
async function submitAssign() {
  if (!assignDlg.ids.length) { assignDlg.error = '请选择任务'; return; }
  if (!assignDlg.assigneeId) { assignDlg.error = `请选择${ROUTE_META[assignDlg.stage].label}`; return; }
  assignDlg.saving = true; assignDlg.error = '';
  try {
    const res = await limsApi.assignTasks({
      ids: assignDlg.ids,
      stage: assignDlg.stage,
      assigneeId: assignDlg.assigneeId,
      note: assignDlg.note.trim(),
    });
    assignDlg.open = false;
    selectedTaskIds.value = [];
    const warn = res.warnings?.[0];
    say(`已安排 ${res.updated} 条任务的${ROUTE_META[assignDlg.stage].label}${warn ? `；提醒：${warn}` : ''}`);
    await load();
  } catch (e: any) {
    assignDlg.error = e?.message ?? '指派失败';
  } finally {
    assignDlg.saving = false;
  }
}

// ── 我的签名档案 ────────────────────────────────────────────
/**
 * 手写签名图是"签名长什么样"，不是"签名算不算数"：
 * 算数靠的仍是 账号 + 重输密码 + 内容指纹 + 不可回退的签名链。
 * 所以这里只让本人画/存自己的签名，管理员也不能代画。
 */
const mySig = ref<{ has: boolean; image: string | null }>({ has: false, image: null });
const sig = reactive({ open: false, error: '', saving: false, dirty: false });
const pad = ref<HTMLCanvasElement | null>(null);
let inked = false;
let drawing = false;

function paintPad() {
  const c = pad.value;
  if (!c) return;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, c.width, c.height);
  inked = false;
  const img = mySig.value.image;
  if (!img) return;
  const im = new Image();
  im.onload = () => { ctx.drawImage(im, 0, 0, c.width, c.height); sig.dirty = false; };
  im.src = img;
}

async function openSig() {
  sig.open = true; sig.error = ''; sig.saving = false; sig.dirty = false;
  await nextTick();
  paintPad();
  try {
    const res = await limsApi.mySignature();
    mySig.value = { has: res.has, image: res.image };
    paintPad();
  } catch (e: any) {
    sig.error = e?.message ?? '签名档案加载失败';
  }
}

function padPoint(e: PointerEvent) {
  const c = pad.value!;
  const r = c.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
}
function padDown(e: PointerEvent) {
  const c = pad.value;
  if (!c) return;
  const ctx = c.getContext('2d');
  if (!ctx) return;
  drawing = true;
  try { c.setPointerCapture(e.pointerId); } catch { /* 合成事件没有活跃指针，忽略 */ }
  const p = padPoint(e);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.2; ctx.strokeStyle = '#1b2a3a';
  ctx.beginPath(); ctx.moveTo(p.x, p.y);
}
function padMove(e: PointerEvent) {
  if (!drawing) return;
  const ctx = pad.value?.getContext('2d');
  if (!ctx) return;
  const p = padPoint(e);
  ctx.lineTo(p.x, p.y); ctx.stroke();
  inked = true; sig.dirty = true;
}
function padUp() { drawing = false; }
function padClear() {
  const c = pad.value;
  if (!c) return;
  c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
  inked = false; sig.dirty = true; mySig.value = { has: false, image: null };
}
async function saveSig() {
  const c = pad.value;
  if (!c) return;
  sig.error = '';
  const data = c.toDataURL('image/png');
  if (!inked && data.length < 1200) { sig.error = '先在框里手写签名，再保存'; return; }
  sig.saving = true;
  try {
    const res = await limsApi.saveSignature(data);
    mySig.value = { has: true, image: res.image };
    sig.open = false;
    say('手写签名已保存：之后你签发时会自动带上这份签名图');
  } catch (e: any) {
    sig.error = e?.message ?? '保存失败';
  } finally {
    sig.saving = false;
  }
}
async function removeSig() {
  try {
    await limsApi.clearSignature();
    mySig.value = { has: false, image: null };
    paintPad();
    say('签名图已删除：之后只按账号 + 密码签名');
  } catch (e: any) {
    sig.error = e?.message ?? '删除失败';
  }
}
/** 打印纸上把 16 位验真码按 4 位分组，方便客户电话里念 */
function fmtCode(code?: string) {
  return (code ?? '').replace(/(.{4})/g, '$1 ').trim();
}
/** 纸上只印站点 + 路由，编号和验真码已经单独列出来，整条 URL 太长会挤爆一行 */
function verifyBase(url?: string) {
  const base = (url ?? '').split('#')[0];
  return base ? `${base}#/lims/verify` : '';
}

/** 同一人签下一步时先说清楚为什么点不下去，别让人点了才 403 */function blockedReason(t: TaskRow) {
  if (!t.lastSigner) return '';
  return t.lastSigner === me.name ? `上一步是「${t.lastSigner}」签的，四眼原则要求换人` : '';
}
/** 报告也走同一条四眼规则：上一步是本人签的，下一步按钮就置灰 */
function reportBlocked() {
  // 已签发 / 已作废都没有下一步，别把"换人"提示留在页脚
  if (!rpt.data || rpt.data.status === 'approved' || rpt.data.status === 'void') return '';
  const last = rpt.data?.signs[rpt.data.signs.length - 1];
  return last && last.signerName === me.name ? `上一步是「${last.signerName}」签的，四眼原则要求换人` : '';
}

// ── 签名链 / 审计 ───────────────────────────────────────────
const signView = reactive({ open: false, loading: false, rows: [] as SignRow[], routes: [] as TaskRouteRow[], chainOk: true, task: null as TaskRow | null });
function routeStageLabel(stage: string) {
  return ({ test: '检测派工', cross: '提交校核', review: '提交审核', approve: '提交批准' } as Record<string, string>)[stage] ?? stage;
}
function routeActionLabel(action: string) {
  return ({ assign: '指派', reassign: '改派', submit: '送审' } as Record<string, string>)[action] ?? action;
}
async function openSigns(t: TaskRow) {
  signView.open = true; signView.loading = true; signView.task = t; signView.rows = []; signView.routes = [];
  try {
    const res = await limsApi.signs(t.id);
    signView.rows = res.rows; signView.routes = res.routes ?? []; signView.chainOk = res.chainOk;
  } catch (e: any) {
    say(e?.message ?? '签名记录加载失败');
  } finally {
    signView.loading = false;
  }
}
const verifying = ref(false);
async function verifyChain() {
  verifying.value = true;
  try {
    auditVerify.value = await limsApi.verifyAudit();
    say(auditVerify.value.ok ? `校验通过：${auditVerify.value.total} 条记录首尾相连` : `校验失败：第 ${auditVerify.value.brokenIndex} 条被改过`);
  } catch (e: any) {
    say(e?.message ?? '校验失败');
  } finally {
    verifying.value = false;
  }
}
/** 审计 detail 里存的是机器可读 JSON；这里翻成人话，客户查验时看得懂才算数 */
function formatDetail(a: AuditRow) {
  if (!a.detail) return '—';
  try {
    const d = JSON.parse(a.detail);
    if (a.action === 'report.void') return `作废 ${d.no} · 原因「${d.reason}」· 作废人 ${d.by ?? a.actor ?? '—'} · 原签发 ${d.issuedAt ?? '—'}`;
    if (a.action === 'report.create') {
      return `报告 ${d.no} · 任务单 ${d.entrustNo} · ${d.client} · ${d.total} 项 / 超标 ${d.fail ?? 0}` +
        (d.supersedes ? ` · 修订版，替代 ${d.supersedes}` : '');
    }
    if (d.from || d.to) return `${labels.value[d.from] ?? d.from} → ${labels.value[d.to] ?? d.to}${d.signer ? ` · 签名人 ${d.signer}` : ''}${d.reason ? ` · 意见「${d.reason}」` : ''}`;
    if (d.no) return `单号 ${d.no} · ${d.client} · ${d.sampleCount} 样品 / ${(d.items ?? []).join('、')}`;
    if (d.result !== undefined) return `结果 ${d.result} · 判定 ${d.judge === 'pass' ? '合格' : d.judge === 'fail' ? '超标' : '不判定'}`;
    return Object.entries(d).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join('/') : v}`).join(' · ');
  } catch {
    return a.detail;
  }
}
function actionLabel(a: string) {
  const map: Record<string, string> = {
    'sample.status': '样品流转', 'report.create': '生成报告', 'report.sign.check': '报告校核', 'report.sign.review': '报告审核', 'report.sign.approve': '报告签发', 'report.void': '报告作废', 'entrust.create': '新建任务单', 'task.result': '录入结果',
    'task.sign.cross': '校核签名', 'task.sign.review': '审核签名', 'task.sign.approve': '批准签名',
    'job.dispatch': '派出派工', 'job.accept': '现场接单', 'job.reject': '现场拒单',
    'job.done': '现场报完成', 'job.cancel': '撤回派工',
    'import.preview': '解析仪器文件', 'import.apply': '确认写入结果', 'import.discard': '放弃导入批次',
  };
  return map[a] ?? a;
}

onMounted(async () => {
  try {
    const boot = await getBootstrap();
    me.id = boot.user.id; me.role = boot.user.role; me.perms = boot.user.perms; me.name = boot.user.name;
  } catch { /* 无会话时下面的请求会给出 401 文案 */ }
  if (can('lims:task')) limsApi.mySignature().then((r) => { mySig.value = { has: r.has, image: r.image }; }).catch(() => { /* 没签名档案不影响主流程 */ });
  syncQuery();
  await reloadAll();
  focusQc();
  if (tab.value === 'reports' && typeof route.query.focus === 'string') await openReport({id:route.query.focus} as ReportRow);
});
const retestLabels = {requested:'待审批',assigned:'待复检',measured:'待确认',confirmed:'已确认',rejected:'申请已驳回'};
const rt = reactive({task:null as TaskRow|null,equipmentId:'',value:'',note:'',busy:false,error:''});
const record = computed(()=>rt.task?.retest);
const retestActions = computed(()=>{
  const r = record.value;
  if (!r || r.status==='rejected') return can('lims:task:enter') ? [['request','申请复检']] : [];
  if (r.status==='requested' && can('lims:task:review') && r.request.actorId!==me.id) return [['reject','驳回'],['approve','批准复检']];
  if (r.status==='assigned' && can('lims:task:enter')) return [['measure','提交复检值']];
  if (r.status==='measured' && can('lims:task:approve') && me.id!==rt.task?.analystId && me.id!==r.measurement?.actorId)
    return [['original','确认采用原值'],['retest','确认采用复检值']];
  return [];
});
function openRetest(t:TaskRow) {
  Object.assign(rt,{task:t,equipmentId:t.equipmentId||'',value:'',note:'',error:''});
  if(t.retest?.status==='assigned' && can('lims:task:enter')) limsApi.instruments().then(x=>instruments.value=x).catch(e=>rt.error=e.message);
}
async function saveRetest(step:string) {
  if (!rt.task || rt.busy) return;
  rt.busy=true;
  try {
    const final = ['original','retest'].includes(step);
    await limsApi.retest(rt.task.id,final?'confirm':step,{id:record.value?.id,equipmentId:rt.equipmentId,value:rt.value,note:rt.note,choice:final?step:undefined});
    rt.task=null;
    say('已保存复检记录');
    await load();
  } catch(e:any) { rt.error=e.message || '复检操作失败'; }
  finally { rt.busy=false; }
}
async function focusQc() {
  if (tab.value !== 'tasks' || !route.query.focus) return;
  const id=String(route.query.focus);
  try {
    const task = tasks.value.find(t=>t.id===id) ?? (await limsApi.tasks({taskId:id})).rows.find(t=>t.id===id);
    if (!task) return say('未找到该任务');
    if (route.query.mode==='retest') openRetest(task);
    else openQc(task);
  } catch(e:any) { say(e.message || '读取待办失败'); }
}
watch(() => route.fullPath, async () => { syncQuery(); statusFilter.value = ''; keyword.value = ''; await load(); focusQc(); });
</script>

<template>
  <div class="page">
    <div class="head">
      <div class="head-copy">
        <div class="eyebrow">LAB / {{ tab.toUpperCase() }}</div>
        <b>{{ TITLE[tab] }}</b>
        <p>{{ DESC[tab] }}</p>
      </div>
      <div class="head-actions">
        <div v-if="tab !== 'audit' && tab !== 'dashboard'" class="search">
          <span class="search-ico">⌕</span>
          <input v-model="keyword" placeholder="单号 / 客户 / 样品编号 / 项目" @keyup.enter="load" />
        </div>
        <button class="btn ghost" @click="openSig">✎ 我的签名<span v-if="mySig.has" class="dot-ok" /></button>
        <button class="btn ghost" :class="{ loading }" @click="reloadAll">刷新</button>
        <button v-if="tab === 'entrusts' && can('lims:entrust:create')" class="btn primary" @click="openCreate">＋ 新建任务单</button>
        <button v-if="tab === 'reports' && can('lims:report:create')" class="btn primary" @click="openGen">＋ 生成报告</button>
        <button v-if="tab === 'audit'" class="btn ghost" :class="{ loading: verifying }" @click="verifyChain">校验审计链</button>
      </div>
    </div>

    <div v-if="error" class="err"><span>{{ error }}</span><button @click="error = ''">×</button></div>

    <div v-if="tab !== 'dashboard'" class="meta-line">
      <template v-for="(s, i) in statsLine" :key="s.label">
        <span v-if="i" class="sep" />
        <span :class="s.tone">{{ s.label }} <b>{{ s.value }}</b></span>
      </template>
      <span class="sep" />
      <span class="muted">租户 {{ meta?.tenantId ?? '—' }}</span>
      <span class="grow" />
      <span v-if="me.role === 'lab'" class="scope-chip sm">{{ me.name }} · 实验室账号（仅检测域）</span>
    </div>

    <!-- 工作台：分组指标卡 + 四张图表 + 业务路径 + 最近操作 -->
    <template v-if="tab === 'dashboard'">
      <div v-if="dashboard" class="dash-groups">
        <section v-for="g in dashGroups" :key="g.title" class="dash-group">
          <div class="dash-group-title"><b>{{ g.title }}</b><span class="muted">{{ g.hint }}</span></div>
          <div class="dash-grid">
            <div v-for="item in g.items" :key="item.key" class="dash-card" :class="`tone-${item.tone}`">
              <span>{{ item.label }}</span>
              <b>{{ dashboard.kpi[item.key] ?? 0 }}</b>
              <small v-if="dashHint[item.key]">{{ dashHint[item.key] }}</small>
            </div>
          </div>
        </section>
      </div>
      <div v-if="dashboard" class="dash-charts">
        <section class="panel-card chart-card"><header><b>近 14 天受理与签发</b><span class="muted">委托受理 / 报告签发</span></header>
          <div class="chart-box"><ChartBase :option="trendOption" /></div>
        </section>
        <section class="panel-card chart-card"><header><b>样品类别分布</b><span class="muted">按样品类别统计</span></header>
          <div class="chart-box"><ChartBase :option="categoryOption" /></div>
        </section>
      </div>
      <div v-if="dashboard" class="dash-charts">
        <section class="panel-card chart-card"><header><b>检测员任务负载</b><span class="muted">待录入 / 进行中 / 已批准</span></header>
          <div class="chart-box"><ChartBase :option="workloadOption" /></div>
        </section>
        <section class="panel-card chart-card"><header><b>质控与检测状态</b><span class="muted">质控通过率 · 任务状态分布</span></header>
          <div class="chart-box half"><ChartBase :option="qcOption" /><ChartBase :option="stageOption" /></div>
        </section>
      </div>
      <div v-if="dashboard" class="dash-columns">
        <section class="panel-card"><header><b>业务流程</b><span class="muted">实验室业务路径</span></header>
          <div class="workflow"><div v-for="(w, i) in dashboard.workflow" :key="w.key" class="workflow-step"><i>{{ i + 1 }}</i><div><b>{{ w.label }}</b><small>{{ w.description }}</small></div><span v-if="i < dashboard.workflow.length - 1">→</span></div></div>
        </section>
        <section class="panel-card recent-card"><header><b>最近操作</b><span class="muted">审计链最新记录</span></header><div v-for="r in dashboard.recent" :key="`${r.entityId}-${r.createdAt}`" class="recent-row"><span class="mono">{{ r.createdAt }}</span><b>{{ actionLabel(r.action) }}</b><span>{{ r.actor }}</span></div></section>
      </div>
    </template>

    <!-- 任务单：左树 + 主列表 + 选中行明细页签（经典 LIMS 工作台布局） -->
    <template v-else-if="tab === 'entrusts'">
      <div class="split">
        <aside class="split-tree">
          <div v-for="g in treeGroups" :key="g.title" class="tree-group">
            <div class="tree-title">{{ g.title }}</div>
            <button
              v-for="it in g.items"
              :key="it.key"
              class="tree-item"
              :class="{ on: treeKey === it.key, bad: it.tone === 'bad' && it.count, warn: it.tone === 'warn' && it.count }"
              @click="treeKey = it.key"
            >
              <span class="tree-label">{{ it.label }}</span>
              <b class="tree-count">{{ it.count }}</b>
            </button>
          </div>
          <p class="tree-note">左树是过滤视图，不改变数据；选中一行后在下方看明细，不用来回跳页。</p>
        </aside>

        <section class="split-main">
          <div class="tbl-wrap master">
            <table class="tbl entrust-tbl">
              <thead><tr>
                <th>任务单号</th><th>委托单位</th><th>类型</th><th>样品</th><th>检测项</th><th>已批准</th><th>超标</th><th>交期</th><th>报告</th><th>状态</th><th>操作</th>
              </tr></thead>
              <tbody>
                <tr
                  v-for="e in shownEntrusts"
                  :key="e.id"
                  class="row-click"
                  :class="{ on: selectedEntrustId === e.id }"
                  @click="selectEntrust(e.id)"
                >
                  <td class="mono">{{ e.no }}</td>
                  <td>{{ e.client }}<div class="muted sm">{{ e.contractNo || '无合同号' }}</div></td>
                  <td><span class="tag">{{ e.bizType === 'sampling' ? '采样' : e.bizType === 'compare' ? '比对' : '送样' }}</span></td>
                  <td>{{ e.sampleCount }}</td>
                  <td>{{ e.taskCount }}</td>
                  <td :class="e.approvedCount === e.taskCount && e.taskCount ? 'ok' : ''">{{ e.approvedCount }}</td>
                  <td><span v-if="e.failCount" class="st-alarm">{{ e.failCount }}</span><span v-else class="muted">0</span></td>
                  <td class="muted">{{ e.dueAt || '—' }}</td>
                  <td><span v-if="e.reportNo" class="mono sm">{{ e.reportNo }}</span><span v-else class="muted">未出</span></td>
                  <td>
                    <span class="badge" :class="progressStatus(e) === 'reported' ? 'st-ok' : 'st-warn'">{{ statusLabel(progressStatus(e)) }}</span>
                    <span v-if="e.reviewStatus === 'pending'" class="badge st-warn sign-badge">待评审</span>
                    <span v-else-if="e.reviewStatus === 'reviewing'" class="badge st-warn sign-badge">评审中</span>
                    <span v-else-if="e.changeStatus === 'pending'" class="badge st-warn sign-badge">变更审批中</span>
                    <span v-if="e.signStatus === 'signed'" class="badge st-ok sign-badge">已签</span>
                    <span v-else-if="e.signStatus === 'pending_client'" class="badge st-warn sign-badge">待客户签</span>
                    <span v-else-if="e.signStatus === 'pending_lab'" class="badge st-warn sign-badge">待我方签</span>
                  </td>
                  <td class="ops" @click.stop>
                    <a class="btn mini ghost" :href="`#/admin/lims/entrusts/${e.id}/print`" target="_blank" rel="noopener">委托书</a>
                  </td>
                </tr>
                <tr v-if="!shownEntrusts.length && !loading"><td colspan="11" class="empty">这个分组下没有任务单</td></tr>
              </tbody>
            </table>
          </div>

          <!-- 主从表下半区：选中行的明细，页签按"客户会问的顺序"排 -->
          <div v-if="selectedEntrust" class="detail-panel">
            <header class="detail-head">
              <div>
                <div class="eyebrow">ENTRUST DETAIL</div>
                <b class="mono">{{ selectedEntrust.no }}</b>
                <span class="detail-client">{{ selectedEntrust.client }}</span>
                <span class="badge" :class="progressStatus(selectedEntrust) === 'reported' ? 'st-ok' : 'st-warn'">{{ statusLabel(progressStatus(selectedEntrust)) }}</span>
                <span v-if="selectedEntrust.failCount" class="st-alarm">超标 {{ selectedEntrust.failCount }} 项</span>
              </div>
              <div class="detail-ops">
                <a class="btn mini ghost" :href="`#/admin/lims/entrusts/${selectedEntrust.id}/print`" target="_blank" rel="noopener">委托书 / 标签 / 交接单 / 报价单</a>
                <button class="btn mini ghost" @click="selectEntrust(selectedEntrust.id)">收起</button>
              </div>
            </header>

            <div class="detail-tabs">
              <button :class="{ on: entrustDetailTab === 'overview' }" @click="entrustDetailTab = 'overview'">基本信息</button>
              <button :class="{ on: entrustDetailTab === 'review' }" @click="entrustDetailTab = 'review'">
                评审与变更
                <i :class="{ warn: selectedEntrust.reviewStatus !== 'approved' || selectedEntrust.changeStatus === 'pending' }">{{ selectedEntrust.reviewStatus === 'approved' && selectedEntrust.changeStatus !== 'pending' ? '已通过' : selectedEntrust.changeStatus === 'pending' ? '变更审批中' : (REVIEW_TAB[selectedEntrust.reviewStatus ?? 'approved'] ?? '') }}</i>
              </button>
              <button :class="{ on: entrustDetailTab === 'samples' }" @click="entrustDetailTab = 'samples'">样品 <i>{{ entrustDetail?.samples.length ?? 0 }}</i></button>
              <button :class="{ on: entrustDetailTab === 'tasks' }" @click="entrustDetailTab = 'tasks'">检测项 <i>{{ entrustDetail?.tasks.length ?? 0 }}</i></button>
              <button :class="{ on: entrustDetailTab === 'commerce' }" @click="entrustDetailTab = 'commerce'">商务与单据</button>
              <button :class="{ on: entrustDetailTab === 'sign' }" @click="entrustDetailTab = 'sign'">
                合同签署
                <i v-if="selectedEntrust.signStatus && selectedEntrust.signStatus !== 'none'">{{ signTabLabel(selectedEntrust.signStatus) }}</i>
              </button>
            </div>

            <div v-if="detailLoading" class="empty">明细加载中…</div>

            <div v-else-if="entrustDetailTab === 'overview'" class="detail-body dkv">
              <div><label>合同号</label><span>{{ entrustDetail?.entrust.contractNo || '—' }}</span></div>
              <div><label>业务类型</label><span>{{ entrustDetail?.entrust.bizType === 'sampling' ? '采样' : entrustDetail?.entrust.bizType === 'compare' ? '比对' : '送样' }}</span></div>
              <div><label>交期</label><span>{{ entrustDetail?.entrust.dueAt || '—' }}</span></div>
              <div><label>联系人</label><span>{{ entrustDetail?.entrust.contact || '—' }}</span></div>
              <div><label>联系电话</label><span>{{ entrustDetail?.entrust.phone || '—' }}</span></div>
              <div><label>邮箱</label><span>{{ entrustDetail?.entrust.email || '—' }}</span></div>
              <div><label>业务员</label><span>{{ entrustDetail?.entrust.salesperson || '—' }}</span></div>
              <div><label>地址</label><span>{{ entrustDetail?.entrust.address || '—' }}</span></div>
              <div><label>金额</label><span>{{ entrustDetail?.entrust.amount ? entrustDetail.entrust.amount.toLocaleString() : '—' }}</span></div>
              <div><label>收款状态</label><span>{{ ({ unpaid: '未收款', partial: '部分收款', paid: '已收款' } as Record<string,string>)[entrustDetail?.entrust.paidStatus ?? ''] || '—' }}</span></div>
              <div><label>开票状态</label><span>{{ ({ none: '未开票', issued: '已开票' } as Record<string,string>)[entrustDetail?.entrust.invoiceStatus ?? ''] || '—' }}</span></div>
              <div><label>分包</label><span>{{ ({ none: '不分包', partial: '部分分包', full: '全部分包' } as Record<string,string>)[entrustDetail?.entrust.subcontract ?? ''] || '—' }}<em v-if="entrustDetail?.entrust.subcontractOrg"> · {{ entrustDetail.entrust.subcontractOrg }}</em></span></div>
              <div><label>余样处置</label><span>{{ ({ return: '退回', destroy: '销毁', storage: '留样' } as Record<string,string>)[entrustDetail?.entrust.residualSample ?? ''] || '—' }}</span></div>
              <div><label>保存要求</label><span>{{ entrustDetail?.entrust.preservation || '—' }}</span></div>
              <div class="wide"><label>约定条款</label><span>{{ entrustDetail?.entrust.agreement || '—' }}</span></div>
              <div class="wide"><label>备注</label><span>{{ entrustDetail?.entrust.note || '—' }}</span></div>
              <div><label>建单</label><span>{{ entrustDetail?.entrust.createdBy || '—' }} · {{ entrustDetail?.entrust.createdAt || '—' }}</span></div>
            </div>

            <div v-else-if="entrustDetailTab === 'samples'" class="detail-body">
              <table class="tbl sub">
                <thead><tr><th>样品编号</th><th>名称</th><th>容器/数量</th><th>保存条件</th><th>库位</th><th>异常</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>
                  <tr v-for="sm in entrustDetail?.samples ?? []" :key="sm.id">
                    <td class="mono">{{ sm.code }}</td>
                    <td>{{ sm.name }}<div class="muted sm">{{ sm.categoryName || '未分类' }}</div>
                      <!-- 手机端现场采样留痕：采样人 / 时间 / 地点（含定位）与实验室接样在同一条记录上 -->
                      <div v-if="sm.collectedBy" class="muted sm">采样 {{ sm.collectedBy }} · {{ sm.collectedAt }}<template v-if="sm.collectedAddr"> · {{ sm.collectedAddr }}</template><template v-if="sm.collectedLat != null">（{{ sm.collectedLat }}, {{ sm.collectedLng }}）</template></div>
                      <div v-if="sm.fieldNote" class="muted sm">现场备注：{{ sm.fieldNote }}</div>
                      <div v-if="sm.receiveNote" class="muted sm">接样备注：{{ sm.receiveNote }}</div></td>
                    <td>{{ sm.container || '—' }}<div class="muted sm">{{ sm.amountText || '—' }}</div></td>
                    <td>{{ sm.preservation || sm.cond || '按委托要求' }}</td>
                    <td class="mono">{{ sm.location || '待分配' }}</td>
                    <td><span v-if="sm.anomaly" class="anomaly-text">{{ sm.anomaly }}</span><span v-else class="muted">正常</span></td>
                    <td><span class="badge" :class="sm.status === 'stored' ? 'st-ok' : 'st-warn'">{{ ({ sampled: '待接样', received: '待入库', stored: '在库', outbound: '已领用', completed: '已完成', destroyed: '已销毁', cancelled: '已取消' } as Record<string,string>)[sm.status] || sm.status }}</span></td>
                    <td class="ops"><button class="btn mini ghost" @click="openSampleDrawer(sm.id)">档案/库位</button></td>
                  </tr>
                  <tr v-if="!entrustDetail?.samples.length"><td colspan="8" class="empty">这张单还没有样品</td></tr>
                </tbody>
              </table>
            </div>

            <div v-else-if="entrustDetailTab === 'tasks'" class="detail-body">
              <div class="detail-links">
                <button class="btn mini ghost" @click="gotoTasks(selectedEntrust.id, selectedEntrust.no)">在检测任务中打开这张单</button>
              </div>
              <table class="tbl sub">
                <thead><tr><th>样品</th><th>检测项目</th><th>单位</th><th>限值</th><th>结果</th><th>判定</th><th>状态</th><th>检测员</th></tr></thead>
                <tbody>
                  <tr v-for="t in entrustDetail?.tasks ?? []" :key="t.id">
                    <td class="mono">{{ (entrustDetail?.samples ?? []).find((x) => x.id === t.sampleId)?.code || '—' }}</td>
                    <td>{{ t.itemCode }} {{ t.itemName }}</td>
                    <td>{{ t.unit || '—' }}</td>
                    <td class="mono">{{ t.limitOp || '' }}{{ t.limitValue ?? '' }}</td>
                    <td class="mono">{{ t.result ?? '—' }}</td>
                    <td><span v-if="t.judge === 'fail'" class="st-alarm">超标</span><span v-else-if="t.judge === 'pass'" class="ok">合格</span><span v-else class="muted">待判</span></td>
                    <td><span class="badge" :class="STATUS_TONE[t.status] || 'st-idle'">{{ labels[t.status] || t.status }}</span></td>
                    <td>{{ t.analyst || '—' }}</td>
                  </tr>
                  <tr v-if="!entrustDetail?.tasks.length"><td colspan="8" class="empty">还没有检测项</td></tr>
                </tbody>
              </table>
            </div>

            <!-- 商务与单据：联系方式 / 报告交付 / 收款开票 / 分包 / 剩余样品 + 报价明细（总额回写委托金额） -->
            <div v-else-if="entrustDetailTab === 'commerce'" class="detail-body commerce">
              <div class="dkv">
                <div><label>联系人</label><span>{{ entrustDetail?.entrust.contact || '—' }}</span></div>
                <div><label>联系电话</label><span>{{ entrustDetail?.entrust.phone || '—' }}</span></div>
                <div><label>电子邮箱</label><span>{{ entrustDetail?.entrust.email || '—' }}</span></div>
                <div><label>通讯地址</label><span>{{ entrustDetail?.entrust.address || '—' }}</span></div>
                <div><label>业务员</label><span>{{ entrustDetail?.entrust.salesperson || '—' }}</span></div>
                <div><label>交期</label><span>{{ entrustDetail?.entrust.dueAt || '—' }}</span></div>
                <div><label>报告交付</label><span>{{ entrustDetail?.entrust.reportDelivery === 'email' ? '电子邮件' : entrustDetail?.entrust.reportDelivery === 'mail' ? '邮寄' : '自取' }}<template v-if="entrustDetail?.entrust.reportDelivery === 'pickup'"> · {{ entrustDetail?.entrust.reportCopies ?? 1 }} 份</template></span></div>
                <div><label>发票抬头</label><span>{{ entrustDetail?.entrust.invoiceTitle || '—' }}<small v-if="entrustDetail?.entrust.taxNo"> {{ entrustDetail.entrust.taxNo }}</small></span></div>
                <div><label>收款状态</label><span>{{ paidLabel(entrustDetail?.entrust.paidStatus) }}</span></div>
                <div><label>开票状态</label><span>{{ entrustDetail?.entrust.invoiceStatus === 'issued' ? '已开票' : '未开票' }}</span></div>
                <div><label>分包</label><span>{{ entrustDetail?.entrust.subcontract === 'full' ? '全部分包' : entrustDetail?.entrust.subcontract === 'partial' ? '部分分包' : '不分包' }}<template v-if="entrustDetail?.entrust.subcontractOrg"> · {{ entrustDetail.entrust.subcontractOrg }}</template></span></div>
                <div><label>剩余样品</label><span>{{ entrustDetail?.entrust.residualSample === 'return' ? '退还客户' : entrustDetail?.entrust.residualSample === 'storage' ? '留存' : '销毁' }}<template v-if="entrustDetail?.entrust.preservation"> · {{ entrustDetail.entrust.preservation }}</template></span></div>
              </div>

              <div class="quote-head">
                <div><b>报价明细</b> <a class="link" :href="`#/admin/lims/entrusts/${selectedEntrust.id}/print?tab=quote`" target="_blank" rel="noopener">打印报价单</a><span class="muted">按"项目 × 单价 × 数量"明细合计，保存后回写委托金额；委托进入签署后锁定</span></div>
                <div class="quote-actions">
                  <span v-if="quote" class="quote-total">合计 <b>¥{{ yuan(quote.totalFen) }}</b></span>
                  <button class="btn" :disabled="quoteLocked" @click="quoteFromTasks">从检测项生成</button>
                  <button class="btn" :disabled="quoteLocked" @click="addQuoteRow">＋ 加一行</button>
                  <button class="btn primary" :disabled="quoteLocked || quoteSaving" @click="saveQuote">{{ quoteSaving ? '保存中…' : '保存报价' }}</button>
                </div>
              </div>
              <div v-if="quoteLocked" class="quote-locked">该委托单已进入签署流程，报价已锁定；如需修改请先作废签署。</div>
              <table class="tbl quote-tbl">
                <thead><tr><th style="width:44px">#</th><th>项目 / 费用名称</th><th style="width:100px">单位</th><th style="width:160px">单价（元）</th><th style="width:120px">数量</th><th style="width:140px">小计（元）</th><th>备注</th><th style="width:60px"></th></tr></thead>
                <tbody>
                  <tr v-for="(row, i) in quoteRows" :key="i">
                    <td class="muted">{{ i + 1 }}</td>
                    <td><input v-model="row.name" class="inp" :disabled="quoteLocked" placeholder="检测项目或费用名称" /></td>
                    <td><input v-model="row.unit" class="inp" :disabled="quoteLocked" placeholder="项 / 个 / 样" /></td>
                    <td><input v-model.number="row.price" type="number" min="0" step="0.01" class="inp" :disabled="quoteLocked" /></td>
                    <td><input v-model.number="row.qty" type="number" min="0.01" step="1" class="inp" :disabled="quoteLocked" /></td>
                    <td class="mono">¥{{ yuan(Math.round((Number(row.price) || 0) * 100) * (Number(row.qty) || 0)) }}</td>
                    <td><input v-model="row.note" class="inp" :disabled="quoteLocked" placeholder="可选" /></td>
                    <td><button class="link danger" :disabled="quoteLocked" @click="quoteRows.splice(i, 1)">删除</button></td>
                  </tr>
                  <tr v-if="!quoteRows.length"><td colspan="8" class="empty">还没有报价明细，点"从检测项生成"或"＋ 加一行"</td></tr>
                </tbody>
                <tfoot v-if="quoteRows.length"><tr><td colspan="5" class="muted">共 {{ quoteRows.length }} 项</td><td class="mono">¥{{ yuan(quoteRows.reduce((a, r) => a + Math.round((Number(r.price) || 0) * 100) * (Number(r.qty) || 0), 0)) }}</td><td colspan="2" /></tr></tfoot>
              </table>
            </div>

            <div v-else-if="entrustDetailTab === 'review'" class="detail-body">
              <AdminLimsEntrustReview :entrust-id="selectedEntrust.id" :entrust="entrustDetail?.entrust ?? {}" :can-review="can('lims:entrust:review')" :can-decide="can('lims:entrust:review:decide')" :my-name="me.name" @changed="load()" @notify="say" />
            </div>

            <div v-else-if="entrustDetailTab === 'sign'" class="detail-body">
              <AdminLimsEntrustSign :entrust-id="selectedEntrust.id" @changed="load()" @notify="say" />
            </div>

            <div v-else class="detail-body dkv">
              <div><label>报告传递</label><span>{{ ({ pickup: '客户自取', email: '电子发送', mail: '邮寄' } as Record<string,string>)[entrustDetail?.entrust.reportDelivery ?? ''] || '—' }}</span></div>
              <div><label>报告份数</label><span>{{ entrustDetail?.entrust.reportCopies ?? '—' }}</span></div>
              <div><label>发票抬头</label><span>{{ entrustDetail?.entrust.invoiceTitle || '—' }}</span></div>
              <div><label>税号</label><span class="mono">{{ entrustDetail?.entrust.taxNo || '—' }}</span></div>
              <div><label>已出报告</label><span class="mono">{{ selectedEntrust.reportNo || '未出具' }}</span></div>
              <div><label>报告状态</label><span>{{ selectedEntrust.reportStatus ? (reportLabels[selectedEntrust.reportStatus] || selectedEntrust.reportStatus) : '—' }}</span></div>
              <div class="wide detail-links">
                <a class="btn mini ghost" :href="`#/admin/lims/entrusts/${selectedEntrust.id}/print`" target="_blank" rel="noopener">打印委托书 / 样品标签 / 交接单 / 报价单</a>
                <a class="btn mini ghost" href="#/admin/lims/reports">去报告管理</a>
                <a class="btn mini ghost" href="#" @click.prevent="gotoTasks(selectedEntrust.id, selectedEntrust.no)">在检测任务中打开</a>
              </div>
            </div>
          </div>
          <AdminLimsSampleDrawer :allow-dispose="!!sampleDocsRef" @dispose="startRetainedDisposal" :can-move="can('lims:sample:move')" :can-decide="can('lims:sample:dispose:decide')" :me-id="me.id" :sample-id="sampleDrawerId" @close="sampleDrawerId = null" @saved="load" />
        </section>
      </div>
    </template>

    <!-- 样品库 -->
    <template v-else-if="tab === 'samples'">
      <div class="filters">
        <button v-for="f in [['', '全部'], ['received', '待入库'], ['stored', '在库'], ['outbound', '已领用'], ['completed', '已完成'], ['destroyed', '已销毁']]" :key="f[0]" class="chip" :class="{ on: statusFilter === f[0] }" @click="statusFilter = f[0]; load()">{{ f[1] }}</button>
        <span class="grow" />
        <template v-if="sampleView === 'list' && can('lims:sample:move')">
          <button class="btn mini" :disabled="!allStoredSelected" :title="allStoredSelected ? '' : '勾选在库样品后可领用'" @click="openSampleDoc('outbound')">领用出库{{ selectedSampleIds.length ? `（${selectedSampleIds.length}）` : '' }}</button>
          <button class="btn mini ghost" :disabled="!allOutboundSelected" :title="allOutboundSelected ? '' : '勾选已领用样品后可归还'" @click="openSampleDoc('return')">归还</button>
          <button class="btn mini ghost" :disabled="!disposableSelected" :title="disposableSelected ? '' : '勾选未销毁且无待审批申请的样品'" @click="openSampleDoc('dispose')">销毁申请</button>
        </template>
        <button class="chip" :class="{ on: sampleView === 'docs' }" @click="sampleView = sampleView === 'docs' ? 'list' : 'docs'">流转单据</button>
        <span class="muted">共 {{ samples.length }} 个样品</span>
      </div>
      <AdminLimsSampleDocs v-show="sampleView === 'docs'" ref="sampleDocsRef" :can-move="can('lims:sample:move')" :can-decide="can('lims:sample:dispose:decide')" :me-id="me.id" :me-name="me.name" @changed="onSampleDocsChanged" @notify="say" />
      <div v-if="sampleView === 'list'" class="tbl-wrap"><table class="tbl sample-tbl"><thead><tr>
        <th v-if="can('lims:sample:move')" style="width: 34px"><input type="checkbox" :checked="selectedSampleIds.length > 0 && selectedSampleIds.length === selectableSamples.length" title="全选本页" @change="selectedSampleIds = ($event.target as HTMLInputElement).checked ? selectableSamples.map((s) => s.id) : []" /></th>
        <th>样品编号/名称</th><th>委托单位</th><th>容器/数量</th><th>保存条件</th><th>库位</th><th>异常</th><th>检测进度</th><th>状态</th><th>操作</th>
      </tr></thead><tbody>
        <tr v-for="s in samples" :key="s.id" :class="{ 'row-anomaly': s.anomaly, 'row-selected': selectedSampleIds.includes(s.id) }">
          <td v-if="can('lims:sample:move')"><input v-if="['sampled','received','stored','outbound','completed'].includes(s.status) && !s.disposeDocId && !s.retention?.locked" type="checkbox" :checked="selectedSampleIds.includes(s.id)" @change="toggleSample(s.id, ($event.target as HTMLInputElement).checked)" /></td>
          <td><div class="mono">{{ s.code }}</div><div class="muted sm">{{ s.name }}</div><div class="muted sm">{{ s.categoryName || '未分类' }}</div></td>
          <td>{{ s.client }}<div class="muted sm">{{ s.entrustNo }}</div></td>
          <td>{{ s.container || '—' }}<div class="muted sm">{{ s.amountText || '数量未登记' }}</div></td>
          <td class="preservation-cell">{{ s.preservation || '按委托要求' }}</td>
          <td class="mono">{{ s.location || '待分配' }}</td>
          <td><span v-if="s.anomaly" class="anomaly-text" :title="s.anomaly">{{ s.anomaly }}</span><span v-else class="muted">正常</span></td>
          <td>{{ s.approvedCount }} / {{ s.taskCount }} 已批准</td>
          <td><span class="badge" :class="s.status === 'stored' ? 'st-ok' : 'st-warn'">{{ ({ sampled: '待接样', received: '待入库', stored: '在库', outbound: '已领用', completed: '已完成', destroyed: '已销毁', cancelled: '已取消' } as Record<string,string>)[s.status] || s.status }}</span>
            <div v-if="s.status === 'outbound'" class="muted sm" :class="{ 'late-text': lateDays(s.dueBackAt) > 0 }">{{ s.holder || '—' }} · 应还 {{ (s.dueBackAt || '').slice(5, 16) }}<b v-if="lateDays(s.dueBackAt) > 0">（逾期 {{ lateDays(s.dueBackAt) }} 天）</b></div>
            <div v-else-if="s.status === 'destroyed'" class="muted sm">{{ s.disposeMethod || '' }} {{ (s.disposedAt || '').slice(0, 10) }}</div>
            <div v-if="s.retention && !s.disposeDocId" class="sm" :class="s.retention.phase==='due'?'st-alarm':'muted'">{{ retentionLabel[s.retention.phase] }} {{ s.retention.until }}</div>
            <div v-if="s.disposeDocId" class="muted sm" style="color: #92400e">销毁审批中</div>
          </td>
          <td class="ops">
            <button class="btn mini ghost" @click="gotoTasks(s.entrustId, s.entrustNo)">检测任务</button>
            <button class="btn mini ghost" @click="openSampleDrawer(s.id)">档案/留样</button>
            <template v-if="can('lims:sample:move')">
              <button v-if="s.status === 'received'" class="btn mini primary" @click="openSampleDrawer(s.id)">接收入库</button>
              <button v-if="s.status === 'stored' && s.retention?.phase!=='due' && !s.disposeDocId && !s.retention?.locked" class="btn mini" @click="openSampleDoc('outbound', [s.id])">领用</button>
              <button v-if="s.status === 'outbound'" class="btn mini ghost" @click="openSampleDoc('return', [s.id])">归还</button>
              <button v-if="['stored', 'completed'].includes(s.status) && !s.disposeDocId && !s.retention?.locked" class="btn mini ghost" @click="openSampleDoc('dispose', [s.id])">销毁申请</button>
            </template>
          </td>
        </tr>
        <tr v-if="!samples.length && !loading"><td :colspan="can('lims:sample:move') ? 10 : 9" class="empty">暂无样品记录</td></tr>
      </tbody></table></div>
      <AdminLimsSampleDrawer :allow-dispose="!!sampleDocsRef" @dispose="startRetainedDisposal" :can-move="can('lims:sample:move')" :can-decide="can('lims:sample:dispose:decide')" :me-id="me.id" :sample-id="sampleDrawerId" @close="sampleDrawerId = null" @saved="load" />
    </template>

    <!-- 检测任务 -->
    <template v-else-if="tab === 'tasks'">
      <div class="filters">
        <button v-for="f in [['', '全部'], ['pending', '待录入'], ['entered', '待校核'], ['crossed', '待审核'], ['reviewed', '待批准'], ['approved', '已批准']]" :key="f[0]"
          class="chip" :class="{ on: statusFilter === f[0] }" @click="statusFilter = f[0]; load()">{{ f[1] }}</button>
        <button v-if="deepEntrust" class="chip on" :title="deepEntrust.no || deepEntrust.id" @click="clearEntrustFilter">
          仅看 {{ deepEntrust.no || '本单' }} ×
        </button>
        <span class="grow" />
        <button v-if="selectedTaskIds.length && can('lims:task:assign')" class="btn mini primary" @click="openAssign(null, 'test')">批量指派检测员（{{ selectedTaskIds.length }}）</button>
        <button v-if="draftIds.length" class="btn mini primary" @click="saveMany">保存本页 {{ draftIds.length }} 条</button>
        <span class="muted">共 {{ taskTotal }} 条<span v-if="tasks.length !== taskTotal"> · 已显示 {{ tasks.length }}</span><span v-if="draftIds.length"> · 回车逐条存，可粘贴整列</span></span>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th v-if="can('lims:task:assign')" style="width: 34px">
                <input type="checkbox" :checked="allPendingChecked" title="全选本页待录入任务" @change="toggleAllPending(($event.target as HTMLInputElement).checked)" />
              </th>
              <th style="width: 158px">样品编号</th>
              <th style="width: 104px">检测项目</th>
              <th style="width: 112px">限值</th>
              <th style="width: 116px">结果</th>
              <th style="width: 60px">判定</th>
              <th style="width: 80px">状态</th>
              <th style="width: 112px">链条</th>
              <th style="width: 300px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in tasks" :key="t.id" :class="{ 'row-selected': selectedTaskIds.includes(t.id) }">
              <td v-if="can('lims:task:assign')">
                <input v-if="t.status === 'pending'" type="checkbox" :checked="selectedTaskIds.includes(t.id)" @change="toggleTask(t.id, ($event.target as HTMLInputElement).checked)" />
              </td>
              <td>
                <a class="link mono sm" :title="'打开样品档案'" @click.stop="openSampleDrawer(t.sampleId)">{{ t.sampleCode }}</a>
                <div class="muted sm sub" :title="`${t.entrustNo} · ${t.client}`">
                  <a class="link" @click.stop="gotoEntrust(t.entrustId, t.entrustNo)">{{ t.entrustNo }}</a> · {{ t.client }}
                </div>
              </td>
              <td>
                <div>{{ t.itemName }}</div>
                <div class="muted sm">{{ t.itemCode }}</div>
              </td>
              <td class="mono sm">{{ t.limitOp }} {{ t.limitValue }} {{ t.unit }}</td>
              <td>
                <input v-if="t.status === 'pending' || t.status === 'entered'" v-model="draft[t.id]" class="inp sm" :data-tid="t.id" :placeholder="t.result || '填结果'" @keyup.enter="saveResult(t)" @paste="onPasteColumn(t, $event)" />
                <span v-else class="mono">{{ t.result }}</span>
                <details v-if="t.resources" class="curve-proof"><summary>检测资源 · {{ t.resources.materials.length }} 笔领用</summary>
                  <div v-for="(line,i) in resourceText(t.resources)" :key="i">{{ line }}</div>
                </details>
                <details v-if="t.curveSource" class="curve-proof">
                  <summary>{{ t.curveSource.code }}</summary>
                  <div>响应 {{ t.curveSource.response }} · {{ t.curveSource.eq }}</div>
                  <div>r = {{ t.curveSource.r }} · 审核 {{ t.curveSource.reviewedBy || '历史记录' }}</div>
                  <div>仪器 {{ t.curveSource.instrument || '未填' }} · 批号 {{ t.curveSource.reagentBatch || '未填' }}</div>
                </details>
              </td>
              <td>
                <span v-if="t.judge === 'pass'" class="st-ok">合格</span>
                <span v-else-if="t.judge === 'fail'" class="st-alarm">超标</span>
                <span v-else class="muted">—</span>
              </td>
              <td><span class="badge" :class="STATUS_TONE[t.status]">{{ labels[t.status] }}</span></td>
              <td class="sm chain-cell">
                <div class="owner-line"><b>检测</b><span :class="{ muted: !routeOwner(t, 'test') }">{{ routeOwner(t, 'test') || (t.status === 'pending' ? '未派工' : '—') }}</span></div>
                <div v-if="['entered', 'crossed', 'reviewed', 'approved'].includes(t.status)" class="owner-line">
                  <b>校核</b><span :class="{ muted: !routeOwner(t, 'cross') }">{{ routeOwner(t, 'cross') || (t.status === 'entered' ? '待指定' : '已签') }}</span>
                </div>
                <div v-if="['crossed', 'reviewed', 'approved'].includes(t.status)" class="owner-line">
                  <b>审核</b><span :class="{ muted: !routeOwner(t, 'review') }">{{ routeOwner(t, 'review') || (t.status === 'crossed' ? '待指定' : '已签') }}</span>
                </div>
                <div v-if="['reviewed', 'approved'].includes(t.status)" class="owner-line">
                  <b>批准</b><span :class="{ muted: !routeOwner(t, 'approve') }">{{ routeOwner(t, 'approve') || (t.status === 'reviewed' ? '待指定' : '已签') }}</span>
                </div>
                <span v-if="!t.signCount" class="muted">未签名</span>
                <span v-else class="dim">{{ t.signCount }} 签 · 末签 {{ t.lastSigner }}</span>
                <div v-if="qcOf(t.id)" class="qc-line" :class="{ bad: qcOf(t.id).fail }">
                  质控 {{ qcOf(t.id).pass }}/{{ qcOf(t.id).total }} 通过<span v-if="qcOf(t.id).fail"> · {{ qcOf(t.id).fail }} 未通过</span>
                </div>
                <div v-else class="qc-line muted">未做质控</div>
              </td>
              <td class="ops">
                <!-- 已录入但没改值的行不显示"保存"，避免同一条结果被重复提交进审计链 -->
                <button v-if="(t.status === 'pending' || (t.status === 'entered' && (draft[t.id] ?? '').trim() !== String(t.result ?? '').trim())) && can('lims:task:enter')" class="btn mini" @click="saveResult(t)">保存</button>
                <button v-if="t.status === 'pending' && can('lims:task:assign')" class="btn mini ghost" @click="openAssign(t, 'test')">{{ t.testerName ? '改派检测' : '指派检测' }}</button>
                <button v-if="t.status === 'entered' && canRoute(t, 'cross')" class="btn mini ghost" @click="openAssign(t, 'cross')">{{ t.crossOwnerName ? '改派校核' : '提交校核' }}</button>
                <button v-if="t.status === 'entered' && can('lims:task:cross')" class="btn mini" :disabled="!!blockedReason(t)" :title="blockedReason(t) || (t.crossOwnerName && me.id && t.crossOwnerId !== me.id ? `已指定 ${t.crossOwnerName}` : '')" @click="openSign(t, 'cross', '校核')">校核签名</button>
                <button v-if="t.status === 'crossed' && canRoute(t, 'review')" class="btn mini ghost" @click="openAssign(t, 'review')">{{ t.reviewOwnerName ? '改派审核' : '提交审核' }}</button>
                <button v-if="t.status === 'crossed' && can('lims:task:review')" class="btn mini" :disabled="!!blockedReason(t)" :title="blockedReason(t) || (t.reviewOwnerName && me.id && t.reviewOwnerId !== me.id ? `已指定 ${t.reviewOwnerName}` : '')" @click="openSign(t, 'review', '审核')">审核签名</button>
                <button v-if="t.status === 'reviewed' && canRoute(t, 'approve')" class="btn mini ghost" @click="openAssign(t, 'approve')">{{ t.approveOwnerName ? '改派批准' : '提交批准' }}</button>
                <button v-if="t.status === 'reviewed' && can('lims:task:approve')" class="btn mini" :disabled="!!blockedReason(t)" :title="blockedReason(t) || (t.approveOwnerName && me.id && t.approveOwnerId !== me.id ? `已指定 ${t.approveOwnerName}` : '')" @click="openSign(t, 'approve', '批准')">批准签名</button>
                <button v-if="t.status==='approved' && t.judge==='fail'" class="btn mini ghost" @click="openRetest(t)">复检 · {{ t.retest ? retestLabels[t.retest.status] : '待评估' }}</button>
                <button v-if="t.status==='pending' && can('lims:task:enter')" class="btn mini ghost" @click="pickInstrument(t)">{{ t.equipmentId?'已关联仪器':'关联仪器' }}</button>
                <button class="btn mini ghost" @click="openQc(t)">质控{{ qcOf(t.id)?.fail ? ' ⚠' : '' }}</button>
                <button v-if="(t.status === 'pending' || t.status === 'entered') && can('lims:task:enter') && can('lims:curve')" class="btn mini ghost" title="按启用的标准曲线把仪器响应值反算成浓度" @click="openCurveEntry(t)">曲线反算</button>
                <button v-if="t.status === 'pending' || t.status === 'entered'" class="btn mini ghost" @click="openCalc(t)">判定</button>
                <button class="btn mini ghost" @click="openAttach(t)">附件</button>
                <button class="btn mini ghost" @click="openSigns(t)">签名链</button>
              </td>
            </tr>
            <tr v-if="!tasks.length && !loading"><td :colspan="can('lims:task:assign') ? 9 : 8" class="empty">这个筛选下没有任务</td></tr>
          </tbody>
        </table>
      </div>
      <div v-if="taskHasMore" class="more-row">
        <button class="btn mini" :disabled="taskLoadingMore" @click="loadMoreTasks">
          {{ taskLoadingMore ? '加载中…' : `加载更多（还有 ${taskTotal - tasks.length} 条）` }}
        </button>
      </div>
      <!-- 任务页也要能直接看样品档案，否则点样品编号会"没反应" -->
      <AdminLimsSampleDrawer :allow-dispose="!!sampleDocsRef" @dispose="startRetainedDisposal" :can-move="can('lims:sample:move')" :can-decide="can('lims:sample:dispose:decide')" :me-id="me.id" :sample-id="sampleDrawerId" @close="sampleDrawerId = null" @saved="load" />
    </template>

    <!-- 报告 -->
    <template v-else-if="tab === 'reports'">
      <div v-if="qcFailTotal" class="qc-banner">
        <span class="dot-bad" />
        <b>质控异常 {{ qcFailTotal }} 条</b>
        <span>未通过质控的批次按规则不能生成报告；去「检测任务」的「质控」里复测并补记录。</span>
      </div>
      <div class="filters">
        <button v-for="f in [['', '全部'], ['draft', '待校核'], ['checked', '待审核'], ['reviewed', '待批准'], ['approved', '已签发'], ['void', '已作废']]" :key="f[0]"
          class="chip" :class="{ on: statusFilter === f[0] }" @click="statusFilter = f[0]; load()">{{ f[1] }}</button>
        <span class="grow" />
        <span class="muted">共 {{ reports.length }} 份</span>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th style="width: 150px">报告编号</th>
              <th style="width: 200px">委托单位</th>
              <th style="width: 150px">任务单 / 合同</th>
              <th style="width: 108px">类别 / 标准</th>
              <th style="width: 132px">项目</th>
              <th style="width: 96px">状态</th>
              <th style="width: 96px">签发</th>
              <th style="width: 150px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in reports" :key="r.id">
              <td class="mono sm">
                {{ r.no }}
                <div v-if="r.status==='approved' && r.deliveryState" class="muted sm">{{ deliveryLabels[r.deliveryState] }}</div>
                <div v-if="r.supersedesNo" class="rev-tag" :title="`替代已作废的 ${r.supersedesNo}`">修订版</div>
              </td>
              <td>
                <div class="sub" :title="r.client">{{ r.client }}</div>
                <div class="muted sm">{{ r.contractNo || '无合同号' }}</div>
              </td>
              <td class="sm muted"><a class="link" @click="gotoEntrust(r.entrustId, r.entrustNo)">{{ r.entrustNo }}</a></td>
              <td class="sm">{{ r.categoryName || '—' }}<div class="muted sm">{{ r.standardCode || '—' }}</div></td>
              <td class="sm">
                {{ r.stats?.total ?? '—' }} 项
                <span v-if="r.stats?.fail" class="st-alarm"> · 超标 {{ r.stats.fail }}</span>
              </td>
              <td><span class="badge" :class="r.status === 'approved' ? 'st-ok' : r.status === 'void' ? 'st-void' : 'st-warn'">{{ reportLabels[r.status] ?? r.status }}</span></td>
              <td class="sm muted">
                <template v-if="r.status === 'void'">作废 {{ r.voidedAt }}</template>
                <template v-else>{{ r.issuedAt || '—' }}</template>
              </td>
              <td class="ops">
                <button class="btn mini" @click="openReport(r)">查看 / 打印</button>
              </td>
            </tr>
            <tr v-if="!reports.length && !loading"><td colspan="8" class="empty">还没有报告。数据全部批准后点「生成报告」</td></tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- 审计 -->
    <template v-else>
      <div class="verify" :class="auditVerify?.ok ? 'good' : 'bad'">
        <template v-if="auditVerify">
          <b>{{ auditVerify.ok ? '审计链完整' : '审计链已断裂' }}</b>
          <span>{{ auditVerify.total }} 条记录{{ auditVerify.ok ? '，逐条重算哈希全部吻合' : `，第 ${auditVerify.brokenIndex} 条（${auditVerify.brokenAt?.slice(0, 8)}…）内容与哈希对不上` }}</span>
        </template>
        <template v-else><b>尚未校验</b><span>点右上角「校验审计链」逐条重算</span></template>
      </div>
      <div class="filters">
        <button v-for="f in [['', '全部'], ['entrust.create', '新建任务单'], ['task.result', '录入结果'], ['task.sign.cross', '校核'], ['task.sign.review', '审核'], ['task.sign.approve', '批准']]" :key="f[0]"
          class="chip" :class="{ on: actionFilter === f[0] }" @click="actionFilter = f[0]; load()">{{ f[1] }}</button>
        <span class="grow" />
        <span class="muted">共 {{ auditRows.length }} 条</span>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr><th style="width: 128px">时间</th><th style="width: 132px">动作</th><th style="width: 96px">操作人</th><th>内容</th><th style="width: 128px">哈希</th></tr>
          </thead>
          <tbody>
            <tr v-for="a in auditRows" :key="a.id">
              <td class="mono sm">{{ a.createdAt }}</td>
              <td>{{ actionLabel(a.action) }}</td>
              <td>{{ a.actor || '—' }}</td>
              <td class="sm detail">{{ formatDetail(a) }}</td>
              <td class="mono sm dim">{{ a.hash.slice(0, 12) }}…</td>
            </tr>
            <tr v-if="!auditRows.length && !loading"><td colspan="5" class="empty">还没有审计记录</td></tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- 结果试算 -->
    <div v-if="calc.open" class="mask" @click.self="calc.open = false">
      <div class="modal calc-modal">
        <header><b>结果计算</b><span class="muted sm">{{ calc.label }}</span><span class="grow" /><button class="x" @click="calc.open = false">×</button></header>
        <div class="body">
          <div class="calc-in">
            <input v-model="calc.value" class="inp" placeholder="填测定值，例如 42.567" @keyup.enter="runCalc" />
            <input v-model="calc.unit" class="inp unit" :placeholder="'单位（默认按项目单位）'" @keyup.enter="runCalc" />
            <button class="btn primary" :disabled="calc.loading" @click="runCalc">{{ calc.loading ? '计算中…' : '试算' }}</button>
          </div>
          <p v-if="calc.error" class="err">{{ calc.error }}</p>
          <div v-if="calc.res" class="calc-out">
            <div class="calc-verdict" :class="calc.res.judge">
              <b>{{ calc.res.display }}</b>
              <span>{{ calc.res.judge === 'pass' ? '合格' : calc.res.judge === 'fail' ? '超标' : '不判定' }}</span>
              <span v-if="calc.res.belowLod" class="tag-lod">未检出</span>
            </div>
            <ol class="calc-steps"><li v-for="(s, i) in calc.res.steps" :key="i">{{ s }}</li></ol>
            <div class="muted sm">这套口径：单位只走同量纲白名单；修约按 GB/T 8170 四舍六入五成双；低于检出限报"未检出"。</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 原始记录 / 附件 -->
    <div v-if="att.open" class="mask" @click.self="att.open = false">
      <div class="modal att-modal">
        <header>
          <div class="att-head">
            <b>原始记录 / 附件</b>
            <span class="att-sub">{{ att.label }}</span>
          </div>
          <button class="x" @click="att.open = false">×</button>
        </header>
        <div class="att-body">
          <p v-if="att.error" class="err sm"><span>{{ att.error }}</span></p>
          <div class="att-tip"><b>防篡改归档</b>谱图、滴定原始记录、现场照片都可以传，单件 ≤ 8MB；上传即算 sha256，复核时重算比对，改一个字节都对不上。</div>

          <label class="att-drop" :class="{ busy: att.busy }" @dragover.prevent @drop.prevent="onAttachDrop">
            <input type="file" hidden :disabled="att.busy" @change="onAttachFile" />
            <span class="att-drop-ico">＋</span>
            <b>{{ att.busy ? '正在上传并计算 sha256…' : '拖文件到这里，或点击选择' }}</b>
            <span class="att-drop-sub">照片 / PDF / Excel / CSV / TXT，单件 ≤ 8MB</span>
          </label>

          <div class="att-list-head">
            <b>已归档</b>
            <span class="att-count">{{ att.rows.length }} 件</span>
            <span class="grow" />
            <span class="att-note">复核不通过的文件，出报告时会被拦下</span>
          </div>

          <div v-if="!att.rows.length" class="att-empty">
            <b>这件任务还没有附件</b>
            <span>上游的谱图、原始记录先传上来，复核和评审才有据可查</span>
          </div>

          <div v-for="a in att.rows" :key="a.id" class="att-card">
            <span class="att-ico" :class="'ext-' + fileKind(a.name).toLowerCase()">{{ fileKind(a.name) }}</span>
            <div class="att-main">
              <div class="att-name"><b :title="a.name">{{ a.name }}</b><span class="att-size">{{ kb(a.size) }}</span></div>
              <div class="att-meta">{{ a.uploader }} · {{ a.createdAt }}<span v-if="a.note"> · {{ a.note }}</span></div>
              <div class="att-hash mono" :title="a.sha256">sha256 {{ shortHash(a.sha256) }}</div>
            </div>
            <div class="att-ops">
              <span v-if="att.verdicts[a.id]" class="att-verdict" :class="{ bad: !att.verdicts[a.id].ok }" :title="att.verdicts[a.id].reason">
                {{ att.verdicts[a.id].ok ? '✓ 一致' : '✗ 不一致' }}
              </span>
              <a class="btn mini ghost" :href="limsApi.attachUrl(a.id)" target="_blank" rel="noopener">查看</a>
              <button class="btn mini" :disabled="att.busy" @click="verifyAttach(a.id)">复核哈希</button>
            </div>
          </div>
        </div>
        <footer>
          <span class="att-foot">附件落盘在数据库旁的 lims-attach/，备份时一起打包</span>
          <span class="grow" />
          <button class="btn ghost" @click="att.open = false">关闭</button>
        </footer>
      </div>
    </div>

    <!-- 质控录入 -->
    <div v-if="instrumentTask" class="mask">
      <div class="modal sm">
        <header><b>关联检测仪器 · {{ instrumentTask.sampleCode }}</b></header>
        <div class="body"><label class="field">选择仪器（{{ instrumentTask.itemName }}）
          <select v-model="assetId" class="inp"><option value="">请选择在用仪器</option>
            <option v-for="eq in instruments" :key="eq.id" :value="eq.id">{{ eq.code }} · {{ eq.name }} · 校准至 {{ eq.calibration }}</option>
          </select>
        </label><p class="muted sm">仪器导入前必须关联，结果录入后锁定。试剂请在试剂耗材菜单按任务领用。</p></div>
        <footer><button class="btn ghost" @click="instrumentTask=null">取消</button>
          <button class="btn primary" :disabled="assetBusy || !assetId" @click="saveInstrument">确认关联</button></footer>
      </div>
    </div>
    <div v-if="rt.task" class="mask">
      <div class="modal qc-modal">
        <header><b>超标复检 · {{ rt.task.sampleCode }} · {{ rt.task.itemName }}</b><button class="x" :disabled="rt.busy" @click="rt.task=null">×</button></header>
        <div class="body retest-body">
          <b>{{ record?.code }} {{ record ? retestLabels[record.status] : '待评估' }}</b>
          <div>限值 {{ rt.task.limitOp }} {{ rt.task.limitValue }} {{ rt.task.unit }}</div>
          <div class="qc-result bad">原始结果 {{ rt.task.result }} {{ rt.task.unit }} · 超标 · {{ rt.task.analyst }}</div>
          <div v-if="record?.measurement" class="qc-result" :class="record.measurement.judge==='pass'?'ok':'bad'">
            复检结果 {{ record.measurement.result }} {{ record.measurement.unit }} · {{ record.measurement.judge==='pass'?'合格':'超标' }}
          </div>
          <b v-if="record?.choice">最终采用{{ record.choice==='original'?'原始结果':'复检结果' }}</b>
          <template v-if="record">
            <div v-for="(event,index) in [record.request,record.decision,record.measurement,record.confirmation]" :key="index">
              <template v-if="event">{{ ['申请','审批','复检','确认'][index] }} · {{ event.account }} · {{ event.at }}<br>{{ event.note }}</template>
            </div>
          </template>
          <template v-if="retestActions.length">
            <label v-if="record?.status==='assigned'" class="field">复检仪器
              <select class="inp" v-model="rt.equipmentId"><option v-if="!rt.task.equipmentId" value="">未关联</option>
                <option v-for="e in instruments" :key="e.id" :value="e.id">{{ e.code }} · {{ e.name }}</option>
              </select>
            </label>
            <label v-if="record?.status==='assigned'" class="field">复检测定值（{{ rt.task.unit }}）<input v-model.trim="rt.value" inputmode="decimal" /></label>
            <label class="field">操作依据<input v-model.trim="rt.note" maxlength="500" placeholder="填写申请原因、测定说明或处理意见" /></label>
          </template>
          <div v-if="rt.error" class="err">{{ rt.error }}</div>
        </div>
        <footer><button class="btn ghost" :disabled="rt.busy" @click="rt.task=null">关闭</button>
          <button v-for="a in retestActions" :key="a[0]" class="btn primary" :disabled="rt.busy || !rt.note || (a[0]==='measure' && !rt.value)" @click="saveRetest(a[0])">{{ a[1] }}</button>
        </footer>
      </div>
    </div>
    <div v-if="qc.open" class="mask" @click.self="qc.open = false">
      <div class="modal qc-modal">
        <header><b>质控 · {{ qc.taskLabel }}</b><button class="x" @click="qc.open = false">×</button></header>
        <div class="body">
          <div v-if="qc.error" class="err sm"><span>{{ qc.error }}</span></div>
          <div class="qc-kinds">
            <button v-for="k in QC_KINDS" :key="k.key" class="qc-kind" :class="{ on: qc.kind === k.key }"
              @click="qc.kind = k.key; qc.result = null; qc.error = ''">{{ k.label }}</button>
          </div>
          <div class="hint-line">{{ qcKindHint }}</div>
          <div class="qc-sample-pick">
            <label class="field grow"><span>关联 QC 实物样{{ qc.sampleId ? '' : '（可选，评审建议填写）' }}</span>
              <select v-model="qc.sampleId" class="inp" :disabled="qc.sampleLoading">
                <option value="">{{ qc.sampleLoading ? '加载中…' : '不关联实物样' }}</option>
                <option v-for="r in qcSampleOptions" :key="r.id" :value="r.id">{{ r.code }} · {{ r.kindLabel }}<template v-if="r.parentCode"> · 母样 {{ r.parentCode }}</template><template v-if="r.concentration"> · {{ r.concentration }}{{ r.unit ?? '' }}</template></option>
              </select>
            </label>
            <button v-if="!qcSampleOptions.length" class="btn mini" type="button" @click="qc.sampleCreate = !qc.sampleCreate">{{ qc.sampleCreate ? '收起' : '＋ 现场制备一个' }}</button>
          </div>
          <div v-if="qc.sampleCreate && !qcSampleOptions.length" class="qc-sample-pick">
            <label class="field"><span>母样</span>
              <select v-model="qc.sampleParent" class="inp">
                <option value="">无母样（空白 / 标样）</option>
                <option v-for="ps in qc.parentSamples" :key="ps.id" :value="ps.id">{{ ps.code }} · {{ ps.name }}</option>
              </select>
            </label>
            <label class="field"><span>浓度 / 含量</span><input v-model="qc.sampleConc" class="inp" placeholder="例如 1.00" /></label>
            <label class="field" style="max-width:90px"><span>单位</span><input v-model="qc.sampleUnit" class="inp" placeholder="mg/L" /></label>
            <button class="btn mini primary" :disabled="qc.sampleSaving" @click="createQcSampleInline">{{ qc.sampleSaving ? '制备中…' : '制备并关联' }}</button>
          </div>
          <div class="qc-form">
            <label v-if="qc.kind === 'blank'" class="field"><span>空白样测定值</span>
              <input v-model="qc.form.value" class="inp" type="number" placeholder="例如 0.5" /></label>
            <template v-else-if="qc.kind === 'parallel'">
              <label class="field"><span>平行 A 测定值</span><input v-model="qc.form.a" class="inp" type="number" placeholder="例如 10.0" /></label>
              <label class="field"><span>平行 B 测定值</span><input v-model="qc.form.b" class="inp" type="number" placeholder="例如 10.1" /></label>
            </template>
            <template v-else-if="qc.kind === 'spike'">
              <div class="qc-levels">
                <div class="qc-levels-head">
                  <b>加标水平</b>
                  <span class="muted sm">低 / 中 / 高各一档最稳；只填一档就按单点判</span>
                  <button class="btn mini" type="button" @click="addQcLevel">＋ 加一档</button>
                </div>
                <div v-for="(l, i) in qc.levels" :key="i" class="qc-level-row">
                  <input v-model="l.label" class="inp" placeholder="档位" />
                  <input v-model="l.base" class="inp" type="number" placeholder="本底值" />
                  <input v-model="l.spiked" class="inp" type="number" placeholder="加标后测定值" />
                  <input v-model="l.added" class="inp" type="number" placeholder="加标量" />
                  <button class="btn mini ghost" type="button" :disabled="qc.levels.length <= 1" @click="qc.levels.splice(i, 1)">删</button>
                </div>
              </div>
            </template>
            <template v-else>
              <label v-if="qc.curves.length" class="field qc-curve-pick"><span>引用标准曲线 *</span>
                <select v-model="qc.form.curveId" class="inp">
                  <option v-for="c in qc.curves" :key="c.id" :value="c.id">{{ c.code }} · {{ c.itemName }} · r {{ c.r }}</option>
                </select>
                <small class="muted sm">{{ qcCurveEq }}</small>
              </label>
              <label v-else class="field"><span>标准曲线相关系数 r</span>
                <input v-model="qc.form.r" class="inp" type="number" step="0.0001" placeholder="例如 0.9996" />
                <small class="muted sm">曲线库里没有启用中的曲线，可先去「标准曲线」建一条再回来引用</small>
              </label>
            </template>
          </div>
          <div v-if="qc.result" class="qc-result" :class="qc.result.verdict === 'pass' ? 'ok' : 'bad'">
            <b>{{ qc.result.verdict === 'pass' ? '质控通过' : '质控未通过' }}</b>
            <span>{{ qc.result.reason }}</span>
          </div>
          <div class="qc-hist">
            <div class="qc-hist-head"><b>这个任务的历史质控</b><span class="muted sm">只追加：复测补一条新记录，旧记录留着给评审看</span></div>
            <div v-if="!qc.rows.length" class="muted sm">还没有质控记录</div>
            <div v-for="r in qc.rows" :key="r.id" class="qc-hist-row">
              <strong v-if="r.reviewState">{{ r.reviewState==='pending'?'待复核':r.reviewState==='returned'?'已退回':'复核通过' }}</strong>
              <span class="badge" :class="r.verdict === 'pass' ? 'st-ok' : 'st-alarm'">{{ r.verdict === 'pass' ? '通过' : '未通过' }}</span>
              <span class="sm">{{ r.kindLabel }}</span>
              <span v-if="r.qcSampleCode" class="sm mono">{{ r.qcSampleCode }}</span>
              <span class="sm dim grow">{{ r.reason }} · {{ r.createdBy }}</span>
              <div v-if="r.previousId" class="qc-comparison">
                <span>上次指标 {{ qc.rows.find(x=>x.id===r.previousId)?.metric ?? '详见历史' }} → 本次 {{ r.metric }}</span>
                <span v-if="r.reviewNote">{{ r.reviewedBy }} · {{ r.reviewedAt }} · {{ r.reviewNote }}</span>
                <template v-if="r.reviewState==='pending' && can('lims:task:review') && me.id!==r.authorId">
                  <input v-model.trim="opinions[r.id]" maxlength="500" placeholder="填写复核意见" />
                  <button v-for="d in (['returned','approved'] as const)" :key="d" class="btn mini ghost" :disabled="qc.saving || !opinions[r.id]" @click="decideQc(r,d)">{{ d==='approved'?'复核通过':'退回复测' }}</button>
                </template>
              </div>
              <span class="muted sm mono">{{ r.createdAt }}</span>
            </div>
          </div>
        </div>
        <footer>
          <button class="btn ghost" @click="qc.open = false">关闭</button>
          <button v-if="can('lims:task:enter')" class="btn primary" :disabled="qc.saving" :class="{ loading: qc.saving }" @click="submitQc">判定并保存</button>
        </footer>
      </div>
    </div>

    <!-- 曲线反算（结果录入） -->
    <div v-if="curveEntry.open" class="mask" @click.self="curveEntry.open = false">
      <div class="modal sm curve-entry-modal">
        <header><b>曲线反算 · {{ curveEntry.label }}</b><button class="x" @click="curveEntry.open = false">×</button></header>
        <div class="body">
          <div v-if="curveEntry.error" class="err sm"><span>{{ curveEntry.error }}</span></div>
          <label v-if="curveEntry.curves.length" class="field">
            <span>标准曲线 *（只用启用中且未过期）</span>
            <select v-model="curveEntry.curveId" class="inp">
              <option v-for="c in curveEntry.curves" :key="c.id" :value="c.id">{{ c.code }} · {{ c.name }} · r {{ c.r }}</option>
            </select>
            <small class="muted sm" v-if="curveEntryRow">y = {{ curveEntryRow.eq }} · 范围 {{ curveEntryRow.xMin }}–{{ curveEntryRow.xMax }}{{ curveEntryRow.unit }} · 有效期至 {{ curveEntryRow.expiresAt ?? '未设' }}</small>
          </label>
          <div v-else class="hint-line">这个检测项目还没有启用中的标准曲线，先到「标准曲线」建一条并启用；没有曲线也能直接手填结果。</div>
          <label class="field">
            <span>仪器响应值 *（逗号/空格分隔可一次核对多条）</span>
            <textarea v-model="curveEntry.resp" class="inp" rows="2" placeholder="例如 0.205，或 0.205 0.4022 0.801" />
          </label>
          <div class="curve-entry-ops">
            <button class="btn" :class="{ loading: curveEntry.loading }" :disabled="!curveEntry.curveId" @click="runCurveEntry">反算浓度</button>
            <span v-if="curveEntry.result" class="muted sm">{{ curveEntry.result.curveCode }} · 范围 {{ curveEntry.result.range[0] }}–{{ curveEntry.result.range[1] }}{{ curveEntry.result.unit }}</span>
          </div>
          <table v-if="curveEntry.result" class="tbl sm curve-entry-tbl">
            <thead><tr><th>响应值</th><th>浓度（{{ curveEntry.result.unit }}）</th><th>范围</th></tr></thead>
            <tbody>
              <tr v-for="(r, i) in curveEntry.result.results" :key="i">
                <td class="mono">{{ r.response }}</td>
                <td class="mono"><b :class="{ danger: r.belowZero }">{{ r.concentration }}</b></td>
                <td><span class="badge" :class="r.inRange ? 'ok' : 'bad'">{{ r.inRange ? '范围内' : '超范围' }}</span></td>
              </tr>
            </tbody>
          </table>
          <div v-if="curveEntry.result && !curveEntrySingle" class="hint-line">多条读数只做核对，不回填；确认后逐条录。</div>
        </div>
        <footer>
          <button class="btn ghost" @click="curveEntry.open = false">关闭</button>
          <button class="btn primary" :class="{ loading: curveEntry.saving }" :disabled="curveEntry.saving || !curveEntrySingle || !curveEntry.result?.results[0]?.inRange || curveEntry.result?.results[0]?.belowZero" @click="applyCurveEntry">回填并保存</button>
        </footer>
      </div>
    </div>

    <!-- 生成报告 -->
    <div v-if="gen.open" class="mask" @click.self="gen.open = false">
      <div class="modal sm">
        <header><b>生成检测报告</b><button class="x" @click="gen.open = false">×</button></header>
        <div class="body">
          <div v-if="gen.error" class="err sm"><span>{{ gen.error }}</span></div>
          <div class="field">
            <span>任务单 *（只有检测项全部批准的单子能出报告）</span>
            <div class="gen-list">
              <button v-for="e in gen.options" :key="e.id" class="gen-item"
                :class="{ on: gen.entrustId === e.id, off: !!e.reportNo || e.approvedCount < e.taskCount || qcFailOfEntrust(e.id) > 0 }"
                :disabled="!!e.reportNo || e.approvedCount < e.taskCount || qcFailOfEntrust(e.id) > 0"
                :title="e.reportNo ? `已有报告 ${e.reportNo}，一张单不能出第二份`
                  : qcFailOfEntrust(e.id) ? `质控有 ${qcFailOfEntrust(e.id)} 条未通过，数据不可用，不能出报告`
                  : e.approvedCount < e.taskCount ? `还有 ${e.taskCount - e.approvedCount} 条检测项未批准，不能出报告` : '可以生成报告'"
                @click="gen.entrustId = e.id">
                <span class="mono">{{ e.no }}</span>
                <span class="gen-cli">{{ e.client }}</span>
                <span v-if="e.reportNo" class="gen-cnt rep">已有 {{ e.reportNo }}</span>
                <span v-else-if="qcFailOfEntrust(e.id)" class="gen-cnt rep">质控 {{ qcFailOfEntrust(e.id) }} 未通过</span>
                <span v-else class="gen-cnt" :class="e.approvedCount === e.taskCount ? 'ok' : ''">{{ e.approvedCount }}/{{ e.taskCount }} 已批准</span>
              </button>
            </div>
          </div>
          <label class="field"><span>备注（会印在报告上）</span><input v-model="gen.note" class="inp" placeholder="仅出具检测结果，不做评价 …" /></label>
          <div class="hint-line">生成时会把样品与结果冻结成快照：之后即使走了变更申请，这份报告的内容也不会跟着变。</div>
        </div>
        <footer>
          <button class="btn ghost" @click="gen.open = false">取消</button>
          <button class="btn primary" :class="{ loading: gen.saving }" @click="submitGen">生成</button>
        </footer>
      </div>
    </div>

    <!-- 报告详情（A4 预览 + 打印） -->
    <div v-if="rpt.open" class="mask rpt-mask" @click.self="rpt.open = false">
      <div class="rpt-shell">
        <header class="rpt-head">
          <b>{{ rpt.data?.no || '报告' }}</b>
          <span v-if="rpt.data?.supersedesNo" class="rev-tag" :title="`替代已作废的 ${rpt.data.supersedesNo}`">修订版</span>
          <span v-if="rpt.data" class="badge" :class="rpt.data.status === 'approved' ? 'st-ok' : rpt.data.status === 'void' ? 'st-void' : 'st-warn'">{{ reportLabels[rpt.data.status] }}</span>
          <span class="grow" />
          <button v-if="rpt.data?.status==='approved'" class="btn primary" :disabled="delivery.busy" @click="formalPdf()">下载正式 PDF</button>
          <button class="btn ghost" :disabled="!rpt.data || delivery.busy" @click="printReport">{{ rpt.data?.status==='approved'?'打印正式报告':'打印预览件' }}</button>
          <button class="btn ghost" @click="rpt.open = false">关闭</button>
        </header>
        <div v-if="rpt.data?.status === 'void'" class="void-banner">
          <b>这份报告已作废</b>
          <span>原因：{{ rpt.data.voidReason || '—' }}</span>
          <span class="muted sm">{{ rpt.data.voidedAt }} · {{ rpt.data.voidedBy }}</span>
          <span class="muted sm">原报告留档只读；重出的修订版会在报告链里指向这一份。</span>
        </div>
        <div v-if="rpt.loading" class="rpt-loading">加载中…</div>
        <div v-else-if="rpt.data" class="paper-scroll">
          <section v-if="rpt.data.snapshot.materialCosts || rpt.data.status==='approved' || rpt.data.deliveryLog.length || rpt.data.supersedesNo" class="delivery-panel">
            <div class="delivery-row">
              <b>报告交付 · {{ deliveryLabels[rpt.data.delivery.state] }}</b>
              <span v-if="rpt.data.delivery.receivedAt">{{ rpt.data.delivery.receivedBy }} · {{ rpt.data.delivery.receivedAt }} 签收</span>
              <span v-else-if="rpt.data.delivery.downloadedAt">已领取 {{ rpt.data.delivery.downloadedAt }}</span>
              <button class="btn mini ghost" @click="openReport(rpt.data)">刷新记录</button>
            </div>
            <template v-if="can('lims:report:create') && rpt.data.status==='approved' && !rpt.data.delivery.receivedAt">
              <div class="delivery-row">
                <input v-model.trim="delivery.recipient" maxlength="100" placeholder="收件单位或联系人" aria-label="收件单位或联系人">
                <button class="btn mini primary" :disabled="delivery.busy || !delivery.recipient" @click="deliver">{{ rpt.data.delivery.expiresAt?'换发领取链接':'生成领取链接' }}</button>
                <button v-if="rpt.data.delivery.state==='waiting'" class="btn mini ghost" :disabled="delivery.busy" @click="revokeLink">撤销链接</button>
              </div>
              <p>链接有效期 7 天，签收后失效。请自行转交给指定收件人，系统不会自动发送。关闭后如需再次复制，请换发。</p>
              <div v-if="delivery.url" class="delivery-row"><input :value="delivery.url" readonly @focus="($event.target as HTMLInputElement).select()"><button class="btn mini ghost" @click="copyDelivery">复制链接</button></div>
            </template>
            <p v-if="delivery.error" class="st-alarm">{{ delivery.error }}</p>
            <details v-if="rpt.data.snapshot.materialCosts">
              <summary>检测资源追溯 · 已计价耗材 ¥{{ (rpt.data.snapshot.materialCosts.costFen/100).toFixed(2) }}</summary>
              <p>未计价 {{ rpt.data.snapshot.materialCosts.unpriced }} 笔 · 无关联领用 {{ rpt.data.snapshot.materialCosts.missing }} 次 · 不含人工与仪器成本</p>
              <template v-for="sample in rpt.data.snapshot.samples" :key="sample.code">
                <div v-for="row in sample.rows" :key="row.itemCode">
                  <b>{{ sample.code }} · {{ row.itemName }}</b>
                  <template v-if="row.resources"><div v-for="(text,i) in resourceText(row.resources)" :key="i">{{ text }}</div></template>
                  <span v-else> 历史任务未记录资源</span>
                  <template v-if="row.retest?.measurement?.resources"><b>复检 {{ row.retest.code }}</b><div v-for="(text,i) in resourceText(row.retest.measurement.resources)" :key="i">{{ text }}</div></template>
                </div>
              </template>
            </details>
            <details v-if="rpt.data.supersedesNo"><summary>与 {{ rpt.data.supersedesNo }} 对比 · {{ rpt.data.changes.length }} 项检测差异</summary>
              <div v-for="c in rpt.data.changes" :key="c.key">{{ c.key }} · {{ c.before }} → {{ c.after }}</div>
            </details>
            <details v-if="rpt.data.deliveryLog.length"><summary>交付、下载和打印记录（{{ rpt.data.deliveryLog.length }}）</summary>
              <p v-for="(event,i) in rpt.data.deliveryLog" :key="i">{{ event.at }} · {{ logLabels[event.action] }} · {{ event.actor }} {{ event.detail.recipient || event.detail.name }}</p>
            </details>
          </section>
          <div class="paper print-area">
            <div v-if="rpt.data.status !== 'approved'" class="p-void"><span>{{ rpt.data.status === 'void'?'已作废':'未签发' }}</span></div>
            <div class="p-title">{{ rpt.data.title }}</div>
            <div class="p-no mono">报告编号：{{ rpt.data.no }}</div>
            <div class="p-meta">
              <span>委托单位</span><b>{{ rpt.data.client }}</b>
              <span>合同编号</span><b>{{ rpt.data.contractNo || '—' }}</b>
              <span>样品类别</span><b>{{ rpt.data.categoryName || '—' }}</b>
              <span>执行标准</span><b>{{ rpt.data.standardCode || '—' }}</b>
              <span>任务单号</span><b>{{ rpt.data.snapshot.entrustNo }}</b>
              <span>签发日期</span><b>{{ rpt.data.issuedAt || '待签发' }}</b>
              <template v-if="rpt.data.supersedesNo">
                <span>报告版本</span><b>修订版 · 替代已作废的 {{ rpt.data.supersedesNo }}</b>
              </template>
            </div>

            <div v-for="(s, si) in rpt.data.snapshot.samples" :key="s.code" class="p-sample">
              <div class="p-sample-title">样品 {{ si + 1 }}：<b>{{ s.code }}</b>（{{ s.name }}）</div>
              <table class="p-table">
                <thead>
                  <tr><th>检测项目</th><th>分析方法</th><th>限值</th><th>结果</th><th>单项判定</th></tr>
                </thead>
                <tbody>
                  <tr v-for="row in s.rows" :key="row.itemCode">
                    <td>{{ row.itemName }}<span class="p-code">{{ row.itemCode }}</span></td>
                    <td>{{ row.methodCode || '—' }}</td>
                    <td>{{ row.limitOp }} {{ row.limitValue }} {{ row.unit }}</td>
                    <td class="p-result">{{ row.result }} {{ row.unit }}<small v-if="row.retest?.measurement" style="display:block">{{ row.retest.code }} · 原值 {{ row.retest.original }} · 复检 {{ row.retest.measurement.result }} · 采用{{ row.retest.choice==='original'?'原值':'复检值' }}</small><small v-if="row.curveSource" style="display:block">{{ row.curveSource.code }} · 响应 {{ row.curveSource.response }}</small></td>
                    <td :class="row.judge === 'fail' ? 'p-fail' : ''">{{ row.judge === 'pass' ? '合格' : row.judge === 'fail' ? '超标' : '不判定' }}</td>
                  </tr>
                </tbody>
              </table>
              <div v-if="photosOfSample(s.sampleId).length" class="p-photos">
                <b>现场照片（{{ photosOfSample(s.sampleId).length }} 张，拍摄于采样现场）</b>
                <div class="p-photos-row">
                  <figure v-for="p in photosOfSample(s.sampleId)" :key="p.id ?? p.sha256" class="p-photo">
                    <img v-if="p.id && rptPhotos[p.id]" :src="rptPhotos[p.id]" :alt="p.name" />
                    <div v-else class="p-photo-ph">原件见附件</div>
                    <figcaption><span class="p-photo-name" :title="p.name">{{ p.name }}</span><span class="mono">{{ p.sha256.slice(0, 12) }}</span></figcaption>
                  </figure>
                </div>
              </div>
            </div>

            <div v-if="rpt.data.snapshot.env?.points.length" class="p-env">
              <b>检测环境（出报告当日各点位最近一次记录）</b>
              <table class="p-table p-env-table">
                <thead>
                  <tr><th>点位</th><th>温度</th><th>湿度</th><th>气压</th><th>限值</th><th>判定</th><th>记录时间</th></tr>
                </thead>
                <tbody>
                  <tr v-for="e in rpt.data.snapshot.env!.points" :key="e.code">
                    <td>{{ e.name }}<span class="p-code">{{ e.code }}</span></td>
                    <td>{{ e.temp ?? '—' }} ℃</td>
                    <td>{{ e.humidity ?? '—' }} %RH</td>
                    <td>{{ e.pressure ?? '—' }} kPa</td>
                    <td class="p-env-lim">{{ e.tempMin ?? '—' }}~{{ e.tempMax ?? '—' }}℃ / {{ e.humMin ?? '—' }}~{{ e.humMax ?? '—' }}%</td>
                    <td :class="e.verdict === 'fail' ? 'p-fail' : ''">{{ e.verdict === 'pass' ? '符合' : e.verdict === 'fail' ? '超限' : '不判定' }}</td>
                    <td>{{ e.recordedAt }}</td>
                  </tr>
                </tbody>
              </table>
              <p v-if="rpt.data.snapshot.env?.failToday" class="p-env-note">
                当日共 {{ rpt.data.snapshot.env!.failToday }} 次温湿度越限，已按偏差处理留痕；如影响结果有效性，按合同约定复测。
              </p>
            </div>

            <div v-if="rpt.data.snapshot.qcSamples?.length" class="p-env">
              <b>质控实物样（{{ rpt.data.snapshot.qcSamples.length }} 个，生成报告时已冻结）</b>
              <table class="p-table p-env-table">
                <thead><tr><th>实物样编号</th><th>类型</th><th>浓度 / 含量</th><th>母样编号</th><th>检测项目</th><th>质控判定</th></tr></thead>
                <tbody>
                  <tr v-for="q in rpt.data.snapshot.qcSamples" :key="q.code">
                    <td class="mono">{{ q.code }}</td>
                    <td>{{ q.kindLabel }}</td>
                    <td>{{ q.concentration ? `${q.concentration}${q.unit ?? ''}` : '—' }}</td>
                    <td>{{ q.parentCode || '—' }}</td>
                    <td>{{ q.itemName || '—' }}</td>
                    <td :class="q.verdict === 'fail' ? 'p-fail' : ''">{{ q.verdict === 'pass' ? '通过' : q.verdict === 'fail' ? '未通过' : '未判定' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div v-if="rpt.data.snapshot.attachments?.length" class="p-attach">
              <b>原始记录（{{ rpt.data.snapshot.attachments.length }} 件，生成报告时已冻结）</b>
              <div v-for="a in rpt.data.snapshot.attachments" :key="a.sha256 + a.name" class="p-attach-row">
                <span>{{ a.name }}</span>
                <span class="mono">{{ a.sha256.slice(0, 16) }}…</span>
                <span>{{ (a.size / 1024).toFixed(1) }} KB</span>
              </div>
            </div>

            <div class="p-conclusion"><b>结论：</b>{{ rpt.data.conclusion }}</div>
            <div v-if="rpt.data.note" class="p-note">备注：{{ rpt.data.note }}</div>

            <div class="p-signs">
              <div class="p-sign"><span>编制</span><div class="p-sign-img" /><b>{{ rpt.data.createdBy }}</b><i>{{ rpt.data.createdAt }}</i></div>
              <div v-for="row in [
                { step: 'check', label: '校核' }, { step: 'review', label: '审核' }, { step: 'approve', label: '批准' },
              ]" :key="row.step" class="p-sign">
                <span>{{ row.label }}</span>
                <div class="p-sign-img">
                  <img v-if="signOf(row.step)?.image" :src="signOf(row.step)!.image!" alt="" />
                </div>
                <b>{{ signOf(row.step)?.signerName || '—' }}</b>
                <i>{{ signOf(row.step)?.signedAt || '未签' }}</i>
              </div>
            </div>
            <div class="p-verify">
              <img v-if="rpt.data.verify.qr" class="p-qr" :src="rpt.data.verify.qr" alt="报告验真二维码" />
              <div class="p-verify-copy">
                <b>报告验真</b>
                <span>扫码打开验真页；也可在浏览器输入下方网址</span>
                <span class="mono">{{ verifyBase(rpt.data.verify.url) }}</span>
                <span>编号 <b class="mono">{{ rpt.data.no }}</b>　验真码 <b class="mono">{{ fmtCode(rpt.data.verify.code) }}</b></span>
                <span class="mono">内容指纹 SHA-1 {{ rpt.data.verify.digest }}</span>
                <span v-if="rpt.data.seal?.value" class="mono">机构签章 {{ rpt.data.seal.provider }} · {{ rpt.data.seal.value.slice(0, 16) }}…</span>
              </div>
            </div>
            <div class="p-foot">
              <span>本报告仅对来样负责；未经签发人书面同意不得部分复制。</span>
              <span class="mono">报告签名链 {{ rpt.data.signs.map((x) => x.hash.slice(0, 6)).join(' → ') || '未签' }}</span>
            </div>
          </div>
        </div>
        <footer v-if="rpt.data" class="rpt-actions">
          <span v-if="rpt.data.status !== 'approved' && rpt.data.status !== 'void'" class="muted sm">签发顺序：编制 → 校核 → 审核 → 批准；每步重输密码，且不能同一人连签</span>
          <span v-else-if="rpt.data.status === 'void'" class="muted sm">已作废留档；要出新的，回到报告列表点「生成报告」出修订版</span>
          <span v-else class="muted sm">已签发。如需更正，作废后重出修订版；原报告与其签名链永久留档</span>
          <span v-if="reportBlocked()" class="block-note">{{ reportBlocked() }}</span>
          <span class="grow" />
          <button v-if="rpt.data.status === 'draft' && can('lims:report:check')" class="btn primary" :disabled="!!reportBlocked()" :title="reportBlocked()" @click="openReportSign('check', '校核')">校核签名</button>
          <button v-if="rpt.data.status === 'checked' && can('lims:report:review')" class="btn primary" :disabled="!!reportBlocked()" :title="reportBlocked()" @click="openReportSign('review', '审核')">审核签名</button>
          <button v-if="rpt.data.status === 'reviewed' && can('lims:report:approve')" class="btn primary" :disabled="!!reportBlocked()" :title="reportBlocked()" @click="openReportSign('approve', '批准')">批准签发</button>
          <button v-if="rpt.data.status === 'approved'" class="btn ghost" @click="printReport">再次打印</button>
          <button v-if="rpt.data.status === 'approved' && can('lims:report:void')" class="btn danger" title="作废后原报告留档只读，同一张单可重新生成修订版" @click="openVoid">作废报告</button>
        </footer>
      </div>
    </div>

    <!-- 作废报告 -->
    <div v-if="voidRpt.open" class="mask" @click.self="voidRpt.open = false">
      <div class="modal sm">
        <header><b>作废报告 {{ rpt.data?.no }}</b><button class="x" @click="voidRpt.open = false">×</button></header>
        <div class="body">
          <div v-if="voidRpt.error" class="err sm"><span>{{ voidRpt.error }}</span></div>
          <div class="kv">
            <span>报告编号</span><b class="mono">{{ rpt.data?.no }}</b>
            <span>委托单位</span><b>{{ rpt.data?.client }}</b>
            <span>签发时间</span><b>{{ rpt.data?.issuedAt || '—' }}</b>
            <span>作废人</span><b>{{ me.name }}</b>
          </div>
          <label class="field"><span>作废原因 *（至少 4 个字，会写进审计和报告留档）</span>
            <textarea v-model="voidRpt.reason" class="inp" rows="3" placeholder="示例：客户来函要求更换采样点位，原报告作废后重新出具"></textarea>
          </label>
          <label class="field"><span>登录密码 *（作废需本人确认）</span>
            <input v-model="voidRpt.password" class="inp" type="password" autocomplete="new-password" placeholder="输入你的登录密码" @keyup.enter="submitVoid" />
          </label>
          <div class="hint-line">作废不会删数据：原报告保留只读，已签名的哈希链不动；之后同一张单重新生成的那份会自动记成「修订版」并指向本份。</div>
        </div>
        <footer>
          <button class="btn ghost" @click="voidRpt.open = false">取消</button>
          <button class="btn danger" :class="{ loading: voidRpt.saving }" @click="submitVoid">确认作废</button>
        </footer>
      </div>
    </div>

    <!-- 新建任务单 -->
    <div v-if="create.open" class="mask" @click.self="create.open = false">
      <div class="modal">
        <header><b>新建委托任务单</b><button class="x" @click="create.open = false">×</button></header>
        <div class="body">
          <div v-if="create.error" class="err sm"><span>{{ create.error }}</span></div>
          <div class="grid2">
            <label class="field"><span>客户名称 *</span><input v-model="create.client" class="inp" placeholder="委托单位全称" /></label>
            <label class="field"><span>合同号</span><input v-model="create.contractNo" class="inp" placeholder="HT-2026-0000" /></label>
            <label class="field"><span>业务类型</span>
              <select v-model="create.bizType" class="inp">
                <option value="sample">送样</option><option value="sampling">采样</option><option value="compare">比对</option>
              </select>
            </label>
            <label class="field"><span>样品类别</span>
              <select v-model="create.categoryId" class="inp" @change="create.itemIds = []">
                <option v-for="c in meta?.categories ?? []" :key="c.id" :value="c.id">{{ c.name }}（{{ c.standardCode }}）</option>
              </select>
            </label>
            <label class="field"><span>样品数量</span><input v-model.number="create.sampleCount" class="inp" type="number" min="1" max="50" /></label>
            <label class="field"><span>交期</span><input v-model="create.dueAt" class="inp" type="date" /></label>
          </div>
          <div class="field">
            <span>检测项目 *（按样品类别过滤，限值来自标准文件）</span>
            <div class="items">
              <button v-for="i in createItems" :key="i.id" class="chip" :class="{ on: create.itemIds.includes(i.id) }" @click="toggleItem(i.id)">
                {{ i.name }} <em>{{ i.limitOp }}{{ i.limitValue }} {{ i.unit }}</em>
              </button>
            </div>
          </div>
          <label class="field"><span>备注</span><input v-model="create.note" class="inp" placeholder="季度例行监测 / 加急 …" /></label>
          <div class="hint-line">{{ createSummary }}</div>
        </div>
        <footer>
          <button class="btn ghost" @click="create.open = false">取消</button>
          <button class="btn primary" :class="{ loading: create.saving }" @click="submitCreate">生成任务单</button>
        </footer>
      </div>
    </div>

    <!-- 我的签名 -->
    <div v-if="sig.open" class="mask" @click.self="sig.open = false">
      <div class="modal sig-modal">
        <header><b>我的手写签名</b><button class="x" @click="sig.open = false">×</button></header>
        <div class="body">
          <div v-if="sig.error" class="err sm"><span>{{ sig.error }}</span></div>
          <div class="sig-note">
            <b>{{ me.name }}</b>
            <span>签名图只是纸面上的"样子"；签名算不算数，靠的是账号 + 重输密码 + 内容指纹 + 签名链。</span>
          </div>
          <div class="pad-wrap">
            <canvas ref="pad" width="600" height="200" class="pad"
              @pointerdown.prevent="padDown" @pointermove.prevent="padMove" @pointerup="padUp" @pointerleave="padUp" />
            <span v-if="!mySig.has && !sig.dirty" class="pad-hint">在框内用鼠标或手写笔签名</span>
            <span class="pad-line" />
          </div>
          <div class="hint-line">建议签在横线上、别顶到边：打印到 A4 时签名框只有 28mm 高。</div>
        </div>
        <footer>
          <button class="btn ghost" @click="padClear">清空重写</button>
          <button v-if="mySig.has" class="btn ghost" @click="removeSig">删除签名图</button>
          <span class="grow" />
          <button class="btn ghost" @click="sig.open = false">取消</button>
          <button class="btn primary" :class="{ loading: sig.saving }" @click="saveSig">保存签名</button>
        </footer>
      </div>
    </div>

    <!-- 派工 / 提交选人 -->
    <div v-if="assignDlg.open" class="mask" @click.self="assignDlg.open = false">
      <div class="modal sm">
        <header>
          <b>{{ ROUTE_META[assignDlg.stage].action }}{{ assignDlg.ids.length > 1 ? `（${assignDlg.ids.length} 条）` : '' }}</b>
          <button class="x" @click="assignDlg.open = false">×</button>
        </header>
        <div class="body">
          <div v-if="assignDlg.error" class="err sm"><span>{{ assignDlg.error }}</span></div>
          <section v-if="assignDlg.stage === 'test' && !assignDlg.batch" class="assignee-recommend">
            <div class="recommend-head">
              <b>智能人员推荐</b>
              <span v-if="assigneeSuggestions" class="muted sm">匹配 {{ assigneeSuggestions.summary.eligible }} 人 · 待核实 {{ assigneeSuggestions.summary.manualReview }} 人</span>
            </div>
            <div v-if="assigneeSuggestLoading" class="muted sm">正在根据项目、权限和资质匹配人员…</div>
            <div v-else-if="assigneeSuggestError" class="muted sm">{{ assigneeSuggestError }}</div>
            <div v-else-if="assigneeSuggestions && !assigneeSuggestions.candidates.length" class="muted sm">暂无具备检测录入权限的候选人员。</div>
            <div v-else-if="assigneeSuggestions" class="recommend-list">
              <button v-for="u in assigneeSuggestions.candidates" :key="u.id" type="button"
                class="recommend-person" :class="{ selected: assignDlg.assigneeId === u.id }"
                :disabled="!u.eligible" :title="u.reason" @click="assignDlg.assigneeId = u.id">
                <span class="recommend-person-main">
                  <b>{{ u.name }}</b><small>{{ u.departmentName || '未设置部门' }} · {{ u.positionName || '未设置岗位' }}</small>
                  <small>{{ u.reason }}</small>
                </span>
                <span class="recommend-person-meta">
                  <b>{{ u.eligible ? '资质匹配' : u.score > 0 ? '需核实' : '不推荐' }}</b>
                  <small>{{ u.certificateNo || '无证书档案' }}</small>
                  <small>{{ u.expireDate ? '有效期至 ' + u.expireDate : '未记录有效期' }}</small>
                </span>
              </button>
            </div>
            <p class="muted sm">推荐仅作派工参考；不符合资质的人员不可从推荐列表选择。最终派工由服务端再次校验。</p>
          </section>
          <label class="field">
            <span>{{ ROUTE_META[assignDlg.stage].label }} *</span>
            <select v-model="assignDlg.assigneeId" class="inp">
              <option value="" disabled>请选择责任人</option>
              <option v-for="u in assignCandidates" :key="u.id" :value="u.id">{{ u.name }}（{{ u.account }}）</option>
            </select>
          </label>
          <label class="field">
            <span>交接说明 / 意见</span>
            <textarea v-model="assignDlg.note" class="inp" rows="3" placeholder="可填写检测条件、异常说明、需重点复核的问题…"></textarea>
          </label>
          <div class="hint-line">
            指定后，该环节签名只允许责任人本人或管理员操作；系统仍会强制录入人不自校、相邻签名不能同一人。所有改派和提交意见进入任务流转记录与审计链。
          </div>
        </div>
        <footer>
          <button class="btn ghost" @click="assignDlg.open = false">取消</button>
          <button class="btn primary" :class="{ loading: assignDlg.saving }" @click="submitAssign">确认提交</button>
        </footer>
      </div>
    </div>

    <!-- 签名 -->
    <div v-if="sign.open" class="mask" @click.self="sign.open = false">
      <div class="modal sm">
        <header><b>{{ sign.label }}签名</b><button class="x" @click="sign.open = false">×</button></header>
        <div class="body">
          <div v-if="sign.error" class="err sm"><span>{{ sign.error }}</span></div>
          <div v-if="sign.kind === 'report'" class="kv">
            <span>报告编号</span><b class="mono">{{ sign.report?.no }}</b>
            <span>委托单位</span><b>{{ sign.report?.client }}</b>
            <span>项目 / 超标</span><b>{{ sign.report?.snapshot.stats.total }} 项 / {{ sign.report?.snapshot.stats.fail }} 项</b>
            <span>签名人</span><b>{{ me.name }}</b>
          </div>
          <div v-else class="kv">
            <span>样品 / 项目</span><b>{{ sign.task?.sampleCode }} · {{ sign.task?.itemName }}</b>
            <span>结果</span><b class="mono">{{ sign.task?.result }} {{ sign.task?.unit }}</b>
            <span>判定</span><b>{{ sign.task?.judge === 'pass' ? '合格' : sign.task?.judge === 'fail' ? '超标' : '不判定' }}</b>
            <span>签名人</span><b>{{ me.name }}</b>
          </div>
          <div class="sign-stamp">
            <span>本次签名的纸面样子</span>
            <div class="sign-stamp-img"><img v-if="mySig.has" :src="mySig.image!" alt="我的签名" /><i v-else>未设置手写签名</i></div>
            <button v-if="!mySig.has" class="btn mini ghost" @click="openSig">现在去签名</button>
          </div>
          <label class="field"><span>登录密码 *（签名不认会话，必须本人再输一次）</span><input v-model="sign.password" class="inp" type="password" autocomplete="new-password" placeholder="输入你的登录密码" @keyup.enter="submitSign" /></label>
          <label class="field"><span>意见</span><input v-model="sign.reason" class="inp" placeholder="数据与原始记录一致 / 方法与限值核对无误 …" /></label>
          <div class="hint-line">{{ sign.kind === 'report' ? '报告签名绑定整份快照的哈希：签发后再改任何检测数据，这份报告的签名都对不上。' : '签名会绑定当前结果的哈希：签完之后这条数据就锁死，改数需要走变更申请。' }}</div>
        </div>
        <footer>
          <button class="btn ghost" @click="sign.open = false">取消</button>
          <button class="btn primary" :class="{ loading: sign.saving }" @click="submitSign">确认{{ sign.label }}</button>
        </footer>
      </div>
    </div>

    <!-- 签名链 -->
    <div v-if="signView.open" class="mask" @click.self="signView.open = false">
      <div class="modal sm">
        <header><b>签名记录 · {{ signView.task?.sampleCode }}</b><button class="x" @click="signView.open = false">×</button></header>
        <div class="body">
          <div v-if="signView.loading" class="muted">加载中…</div>
          <template v-else>
            <div v-if="signView.routes.length" class="route-history">
              <div class="history-title">派工 / 送审记录</div>
              <div v-for="(r, i) in signView.routes" :key="`${r.createdAt}-${i}`" class="route-row">
                <span class="route-dot" />
                <div>
                  <div class="sign-top">
                    <b>{{ routeStageLabel(r.stage) }}</b>
                    <span>{{ routeActionLabel(r.action) }}：{{ r.assigneeName }}</span>
                    <span class="muted sm">{{ r.createdAt }}</span>
                  </div>
                  <div v-if="r.note" class="sign-reason">{{ r.note }}</div>
                  <div class="muted sm">操作人：{{ r.actorName ?? '-' }}</div>
                </div>
              </div>
            </div>
            <div v-if="signView.rows.length" class="history-title">签名链</div>
            <div v-if="!signView.rows.length" class="empty">这条检测项还没有签名</div>
          <div v-else class="signs">
            <div v-for="(s, i) in signView.rows" :key="s.id" class="sign-row">
              <div class="dot" />
              <div class="sign-body">
                <div class="sign-top"><b>{{ s.step === 'cross' ? '校核' : s.step === 'review' ? '审核' : '批准' }}</b><span>{{ s.signerName }}</span><span class="muted sm">{{ s.signedAt }}</span></div>
                <div class="sign-reason">{{ s.reason || '（未填意见）' }}</div>
                <div class="mono sm dim">内容哈希 {{ s.payloadHash.slice(0, 12) }}… · 链哈希 {{ s.hash.slice(0, 12) }}…</div>
              </div>
              <span v-if="i === signView.rows.length - 1" class="chain-tag" :class="signView.chainOk ? 'good' : 'bad'">{{ signView.chainOk ? '链完整' : '链断裂' }}</span>
            </div>
          </div>
          </template>
        </div>
        <footer><button class="btn ghost" @click="signView.open = false">关闭</button></footer>
      </div>
    </div>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; color: #cfe3fa; }
.head { display: flex; align-items: flex-start; gap: 16px; }
.head-copy { flex: 1; min-width: 0; }
.eyebrow { font-size: 11px; letter-spacing: .12em; color: #4f7fa6; }
.head-copy b { display: block; margin-top: 2px; font-size: 20px; color: #eaf6ff; }
.head-copy p { margin: 4px 0 0; font-size: 12px; color: #7d9ab5; line-height: 1.5; }
.head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.search { position: relative; display: flex; align-items: center; }
.search input { width: 230px; height: 30px; padding: 0 10px 0 26px; border-radius: 6px; background: rgba(12, 32, 52, .9); border: 1px solid rgba(59, 110, 150, .45); color: #d9ecff; font-size: 12px; }
.search-ico { position: absolute; left: 8px; color: #567c9c; font-size: 12px; }
.btn { height: 30px; padding: 0 12px; border-radius: 6px; border: 1px solid rgba(59, 110, 150, .5); background: rgba(16, 40, 62, .85); color: #bfe3ff; font-size: 12px; cursor: pointer; }
.btn:hover { border-color: rgba(84, 200, 240, .65); color: #e6f6ff; }
.btn.primary { background: linear-gradient(180deg, #1f8fbf, #14688f); border-color: #2aa6d6; color: #f2fbff; }
.btn.mini { height: 24px; padding: 0 8px; font-size: 11px; }
.btn.ghost { background: rgba(12, 30, 46, .6); }
.btn.danger { color: #ff8f9a; border-color: rgba(190, 70, 90, .55); background: rgba(90, 20, 34, .5); }
.btn.danger:hover { background: rgba(120, 26, 44, .6); }
.btn:disabled { opacity: .38; cursor: not-allowed; }
.btn.loading { opacity: .7; pointer-events: none; }
.err { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 6px; background: rgba(120, 30, 30, .28); border: 1px solid rgba(255, 120, 110, .45); color: #ffc9c3; font-size: 12px; }
.err span { flex: 1; }
.err button { background: none; border: 0; color: #ff9f96; cursor: pointer; font-size: 14px; }
.err.sm { padding: 6px 10px; }
.meta-line { display: flex; align-items: center; gap: 10px; font-size: 12px; color: #8fb0c8; flex-wrap: wrap; }
.meta-line b { color: #e8f6ff; font-variant-numeric: tabular-nums; }
.meta-line .sep { width: 1px; height: 10px; background: rgba(90, 130, 160, .35); }
.muted { color: #6f8fa8; }
.dim { color: #5f7f98; }
.grow { flex: 1; }
.sm { font-size: 11px; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
/* 跨菜单链接：浅色卡片里必须显式定色，否则深色主题的全局 a 色会看不清 */
.link { color: #105686; cursor: pointer; text-decoration: none; border-bottom: 1px dashed rgba(16,86,134,.45); }
.link:hover { color: #0b4270; border-bottom-style: solid; }
.link.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.scope-chip { padding: 2px 8px; border-radius: 999px; background: rgba(40, 120, 170, .18); border: 1px solid rgba(70, 170, 220, .4); color: #8fd8ff; font-size: 11px; }
.ok { color: #4bd6a0; }

.cards { display: flex; flex-direction: column; gap: 8px; }
.entrust { padding: 12px 14px; border-radius: 8px; background: rgba(13, 30, 46, .72); border: 1px solid rgba(48, 88, 120, .5); }
.row1 { display: flex; align-items: center; gap: 10px; }
.no { font-size: 12px; color: #8fd8ff; }
.cli { font-size: 13px; color: #eaf6ff; font-weight: 600; }
.tag { padding: 1px 7px; border-radius: 3px; font-size: 10px; border: 1px solid rgba(90, 150, 190, .5); color: #a8cfe6; }
.row2 { display: flex; align-items: center; gap: 14px; margin-top: 6px; font-size: 11px; color: #7d9ab5; }
.row2 b { color: #d6edff; }
.bar { margin-top: 8px; height: 3px; border-radius: 2px; background: rgba(40, 70, 96, .7); overflow: hidden; }
.bar i { display: block; height: 100%; background: linear-gradient(90deg, #1f8fbf, #43d3b0); }
.empty { padding: 28px; text-align: center; color: #5f7f98; font-size: 12px; }

.dash-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
.dash-card { min-height: 92px; padding: 12px; border-radius: 9px; background: rgba(13, 30, 46, .78); border: 1px solid rgba(48, 88, 120, .5); display: flex; flex-direction: column; gap: 4px; }
.dash-card span { color: #86a7be; font-size: 11px; }
.dash-card b { font-size: 26px; color: #edf8ff; font-variant-numeric: tabular-nums; }
.dash-card small { color: #5e819b; font-size: 10px; }
.dash-card.tone-blue { border-top: 2px solid #4c9bff; }.dash-card.tone-cyan { border-top: 2px solid #38cde0; }.dash-card.tone-amber { border-top: 2px solid #efbf63; }.dash-card.tone-violet { border-top: 2px solid #a77cff; }.dash-card.tone-green { border-top: 2px solid #4bd6a0; }.dash-card.tone-red { border-top: 2px solid #ff8c83; }
.dash-columns { display: grid; grid-template-columns: 1.55fr 1fr; gap: 10px; }
.panel-card { border: 1px solid rgba(48, 88, 120, .5); border-radius: 8px; background: rgba(11, 26, 40, .72); overflow: hidden; }
.panel-card header { display: flex; align-items: baseline; justify-content: space-between; padding: 11px 14px; border-bottom: 1px solid rgba(48, 88, 120, .45); }.panel-card header b { color: #eaf6ff; font-size: 13px; }
.workflow { padding: 22px 16px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }.workflow-step { display: flex; align-items: center; gap: 7px; min-width: 0; }.workflow-step i { width: 24px; height: 24px; display: grid; place-items: center; flex: 0 0 auto; border-radius: 50%; background: rgba(38, 160, 205, .22); border: 1px solid rgba(56, 179, 224, .6); color: #9be8ff; font-style: normal; font-size: 11px; }.workflow-step div { min-width: 0; }.workflow-step b { display: block; color: #d8efff; font-size: 11px; white-space: nowrap; }.workflow-step small { display: block; color: #6f8fa8; font-size: 10px; line-height: 1.4; }.workflow-step > span { margin-left: auto; color: #467c9a; }
.stage-list { padding: 10px 14px; }.stage-list div { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid rgba(48, 88, 120, .28); color: #9ec3da; font-size: 12px; }.stage-list div:last-child { border-bottom: 0; }.stage-list b { color: #eaf6ff; }
.recent-card { margin-top: 10px; }.recent-row { display: grid; grid-template-columns: 145px 145px 1fr; gap: 12px; padding: 8px 14px; border-bottom: 1px solid rgba(48, 88, 120, .25); color: #9ec3da; font-size: 11px; }.recent-row b { color: #d9efff; font-weight: 500; }

.filters { display: flex; align-items: center; gap: 6px; }
.more-row { display: flex; justify-content: center; padding: 10px 0 4px; }
.chip { height: 26px; padding: 0 10px; border-radius: 999px; font-size: 11px; cursor: pointer; background: rgba(14, 34, 50, .8); border: 1px solid rgba(55, 95, 128, .5); color: #9ec3da; }
.chip.on { background: rgba(30, 140, 190, .3); border-color: #38b3e0; color: #e8f8ff; }
.chip em { font-style: normal; color: #6f93ab; margin-left: 4px; }

.tbl-wrap { border-radius: 8px; border: 1px solid rgba(48, 88, 120, .5); overflow: auto; background: rgba(11, 26, 40, .7); }
.tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.tbl th { position: sticky; top: 0; text-align: left; padding: 9px 10px; background: rgba(16, 38, 56, .98); color: #7fa3bd; font-weight: 500; font-size: 11px; border-bottom: 1px solid rgba(48, 88, 120, .5); white-space: nowrap; }
.tbl td { padding: 8px 10px; border-bottom: 1px solid rgba(38, 70, 96, .45); vertical-align: middle; }
.tbl tr:hover td { background: rgba(20, 48, 70, .4); }
.detail { color: #9fc0d6; max-width: 520px; word-break: break-all; }
.ops { display: flex; gap: 4px; flex-wrap: nowrap; }
.chain-cell { white-space: nowrap; min-width: 132px; }
.chain-cell .owner-line { display: flex; gap: 6px; font-size: 11px; line-height: 1.55; color: #c9d8e6; }
.chain-cell .owner-line b { width: 28px; flex: none; color: #7f9db5; font-weight: 500; }
.chain-cell .qc-line { font-size: 11px; line-height: 1.5; }
.tbl tr.row-selected td { background: rgba(64, 132, 196, .14); }
.sub { max-width: 168px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.badge { display: inline-block; padding: 1px 8px; border-radius: 3px; font-size: 11px; border: 1px solid transparent; }
.st-idle { color: #9fb6c8; background: rgba(90, 120, 145, .15); border-color: rgba(110, 140, 165, .35); }
.st-warn { color: #ffcb6b; background: rgba(140, 100, 20, .18); border-color: rgba(200, 160, 60, .4); }
.st-ok { color: #4bd6a0; background: rgba(20, 110, 80, .2); border-color: rgba(60, 190, 140, .4); }
.st-void { color: #a9b6c4; background: rgba(120, 130, 145, .16); border-color: rgba(140, 155, 170, .4); text-decoration: line-through; }
.rev-tag { display: inline-block; margin-top: 3px; padding: 1px 7px; border-radius: 3px;
  font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 11px; font-weight: 600; letter-spacing: 0; line-height: 15px; white-space: nowrap;
  color: #1f6fb0; border: 1px solid rgba(70, 150, 215, .45); background: rgba(52, 140, 205, .12); }
.void-banner { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 18px 10px;
  padding: 10px 14px; border-radius: 6px; font-size: 12px;
  color: #ffb3bb; border: 1px solid rgba(190, 70, 90, .5); background: rgba(110, 22, 36, .45); }
.void-banner b { font-size: 13px; color: #ff8f9a; }
.st-alarm { color: #ff9a8f; background: rgba(140, 40, 35, .22); border-color: rgba(220, 90, 80, .45); }

.verify { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 8px; font-size: 12px; }
.verify.good { background: rgba(20, 90, 70, .22); border: 1px solid rgba(60, 190, 140, .4); color: #b8f2da; }
.verify.bad { background: rgba(130, 35, 30, .25); border: 1px solid rgba(220, 90, 80, .5); color: #ffd0c9; }
.verify b { font-size: 13px; }

.mask { position: fixed; inset: 0; background: rgba(3, 10, 18, .68); display: flex; align-items: center; justify-content: center; z-index: 40; }
.modal { width: 720px; max-height: 84vh; display: flex; flex-direction: column; border-radius: 10px; background: linear-gradient(180deg, #0f2236, #0a1826); border: 1px solid rgba(60, 120, 160, .5); box-shadow: 0 24px 60px rgba(0, 0, 0, .55); }
.modal.sm { width: 470px; }
.modal header { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid rgba(48, 88, 120, .5); }
.modal header b { font-size: 14px; color: #eaf6ff; }
.modal .x { background: none; border: 0; color: #7fa3bd; font-size: 18px; cursor: pointer; }
.modal .body { padding: 14px 16px; overflow: auto; display: flex; flex-direction: column; gap: 10px; }
.modal footer { display: flex; justify-content: flex-end; gap: 8px; padding: 10px 16px; border-top: 1px solid rgba(48, 88, 120, .5); }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: #7fa3bd; }
.inp { height: 30px; padding: 0 10px; border-radius: 6px; background: rgba(8, 22, 36, .9); border: 1px solid rgba(55, 100, 135, .55); color: #dcefff; font-size: 12px; }
.inp.sm { height: 24px; padding: 0 8px; font-size: 11px; width: 96px; }
.items { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
.hint-line { font-size: 11px; color: #7fa3bd; padding: 7px 10px; border-radius: 6px; background: rgba(20, 54, 78, .5); border: 1px solid rgba(50, 100, 135, .45); }
.kv { display: grid; grid-template-columns: 84px 1fr; gap: 6px 10px; font-size: 12px; padding: 10px; border-radius: 6px; background: rgba(14, 36, 54, .7); border: 1px solid rgba(48, 88, 120, .45); }
.kv span { color: #7fa3bd; }
.kv b { color: #e6f5ff; font-weight: 500; }

.route-history { margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid rgba(74, 119, 150, .28); }
.history-title { margin: 0 0 9px; font-size: 12px; font-weight: 600; color: #9fc7e2; }
.route-row { display: flex; gap: 9px; margin: 0 0 9px; }
.route-dot { width: 6px; height: 6px; margin-top: 6px; border-radius: 50%; background: #7f9db5; flex: none; }
.signs { display: flex; flex-direction: column; gap: 10px; }
.sign-row { display: flex; gap: 10px; align-items: flex-start; }
.dot { width: 7px; height: 7px; margin-top: 5px; border-radius: 50%; background: #38b3e0; box-shadow: 0 0 8px rgba(56, 179, 224, .8); }
.sign-body { flex: 1; border-left: 1px solid rgba(56, 120, 160, .35); padding-left: 10px; }
.sign-top { display: flex; gap: 8px; align-items: baseline; font-size: 12px; }
.sign-top b { color: #b8ecff; }
.sign-top span { color: #9fc0d6; }
.sign-reason { margin: 3px 0; font-size: 11px; color: #c4dced; }
.chain-tag { padding: 1px 6px; border-radius: 3px; font-size: 10px; }
.chain-tag.good { color: #4bd6a0; border: 1px solid rgba(60, 190, 140, .4); }
.chain-tag.bad { color: #ff9a8f; border: 1px solid rgba(220, 90, 80, .5); }

.sign-badge { margin-left: 4px; }
.toast { position: fixed; right: 22px; bottom: 22px; max-width: 460px; padding: 10px 14px; border-radius: 8px; background: rgba(12, 46, 66, .96); border: 1px solid rgba(56, 179, 224, .6); color: #d9f4ff; font-size: 12px; box-shadow: 0 12px 30px rgba(0, 0, 0, .5); z-index: 60; }

@media (max-width: 1100px) { .dash-grid { grid-template-columns: repeat(4, 1fr); } .dash-columns { grid-template-columns: 1fr; } }

/* 四眼拦截的可见原因：只靠按钮置灰，人不知道是权限不够还是换人规则 */
.block-note { margin-left: auto; margin-right: 8px; font-size: 12px; color: #ffcb6b; }

/* ── 生成报告弹窗 ── */
.gen-list { display: flex; flex-direction: column; gap: 6px; margin-top: 4px; max-height: 230px; overflow: auto; }
.gen-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 6px; text-align: left;
  background: rgba(10, 26, 40, .8); border: 1px solid rgba(55, 100, 135, .5); color: #cfe3fa; font-size: 12px; cursor: pointer; }
.gen-item.on { border-color: #38b3e0; background: rgba(24, 80, 110, .55); }
.gen-item.off { opacity: .45; cursor: not-allowed; }
.gen-cli { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #e4f3ff; }
.gen-cnt { font-size: 11px; color: #ffcb6b; }
.gen-cnt.ok { color: #4bd6a0; }
.gen-cnt.rep { color: #8fb6d6; }

/* ── 报告详情 / A4 纸 ── */
.rpt-mask { align-items: stretch; padding: 20px; }
.rpt-shell { display: flex; flex-direction: column; width: 100%; max-width: 1100px; margin: 0 auto;
  border-radius: 10px; background: #0c1a26; border: 1px solid rgba(60, 120, 160, .45); overflow: hidden; }
.delivery-panel{max-width:794px;margin:0 auto 14px;padding:16px;border:1px solid #d4e1ee;border-radius:10px;background:white;color:#234562;font-size:13px;line-height:1.7;overflow-wrap:anywhere}
.delivery-panel p{margin:5px 0}.delivery-panel summary{cursor:pointer;color:#185baa}.delivery-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:5px 0}.delivery-row input{flex:1;min-width:150px;border:1px solid #bcd0e2;padding:7px;border-radius:6px}
.rpt-head { flex-wrap:wrap; display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-bottom: 1px solid rgba(48, 88, 120, .5); }
.rpt-head b { font-size: 14px; color: #eaf6ff; }
.rpt-loading { padding: 60px; text-align: center; color: #7fa3bd; }
.paper-scroll { flex: 1; overflow: auto; padding: 24px; background: #0a141d; }
.paper { position: relative; box-sizing: border-box; width: 794px; margin: 0 auto; padding: 44px 52px 32px; background: #fff; color: #1c2733;
  box-shadow: 0 8px 30px rgba(0, 0, 0, .45); font-size: 12px; line-height: 1.6; }
.p-void { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  pointer-events: none; z-index: 2; }
.p-void span { font-size: 132px; font-weight: 800; letter-spacing: 18px; color: rgba(190, 40, 60, .13);
  border: 10px solid rgba(190, 40, 60, .12); border-radius: 12px; padding: 8px 26px 8px 44px;
  transform: rotate(-24deg); white-space: nowrap; }
.p-title { text-align: center; font-size: 22px; font-weight: 700; letter-spacing: .08em; color: #0f1d2b; }
.p-no { text-align: center; margin: 6px 0 18px; font-size: 12px; color: #55677a; }
.p-meta { display: grid; grid-template-columns: 84px 1fr 84px 1fr; gap: 4px 10px; padding: 10px 12px;
  border-top: 2px solid #1c2733; border-bottom: 1px solid #b6c4d0; font-size: 11.5px; }
.p-meta span { color: #5b6d80; }
.p-meta b { font-weight: 500; color: #1c2733; }
.p-sample { margin-top: 18px; }
.p-sample-title { font-size: 12.5px; margin-bottom: 6px; color: #1c2733; }
.p-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.p-table th { background: #eef3f7; border: 1px solid #9fb3c4; padding: 6px 8px; font-weight: 600; text-align: left; }
.p-table td { border: 1px solid #c3d1dc; padding: 6px 8px; }
.p-code { margin-left: 6px; color: #7c8ea0; font-size: 10.5px; }
.p-result { font-weight: 600; }
.p-fail { color: #c0392b; font-weight: 700; }
.p-conclusion { margin-top: 16px; padding: 10px 12px; background: #f5f8fb; border-left: 3px solid #2b7fb8; }
.p-note { margin-top: 8px; color: #55677a; }
.p-signs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 28px; }
.p-sign { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 1px solid #c3d1dc; }
.p-sign span { font-size: 10.5px; color: #7c8ea0; }
.p-sign b { font-size: 13px; }
.p-sign i { font-style: normal; font-size: 10px; color: #7c8ea0; }
.p-sign-img { height: 34px; display: flex; align-items: center; justify-content: center; margin: 2px 0; }
.p-sign-img img { max-height: 32px; max-width: 100%; object-fit: contain; }
.p-verify { display: flex; align-items: center; gap: 12px; margin-top: 14px; padding-top: 10px; border-top: 1px dashed #c3d1dc; }
.p-qr { width: 74px; height: 74px; display: block; }
.p-verify-copy { display: flex; flex-direction: column; gap: 2px; font-size: 10px; line-height: 1.5; color: #5b6b7b; }
.p-verify-copy b { font-size: 11px; color: #1b2a3a; }
.p-verify-copy .mono { font-size: 9.5px; word-break: break-all; }
.dot-ok { display: inline-block; width: 6px; height: 6px; margin-left: 6px; border-radius: 50%; background: #2fb36b; vertical-align: middle; }
.sig-modal { width: 660px; }
.sig-note { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; font-size: 12px; color: #a9c1d6; }
.sig-note b { font-size: 14px; color: #e6f2ff; }
.pad-wrap { position: relative; border: 1px dashed #3c7899; border-radius: 8px; background: #fff; padding: 6px; }
.pad { display: block; width: 100%; height: auto; touch-action: none; cursor: crosshair; }
.pad-hint { position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%); font-size: 13px; color: #9fb2c2; pointer-events: none; }
.pad-line { position: absolute; left: 8%; right: 8%; bottom: 26%; height: 1px; background: #d5dfe8; pointer-events: none; }
.sign-stamp { display: flex; align-items: center; gap: 10px; margin: 10px 0 12px; padding: 8px 10px; border: 1px solid rgba(60, 120, 160, .35); border-radius: 8px; }
.sign-stamp > span { font-size: 12px; color: #8fa9c0; flex: 0 0 auto; }
.sign-stamp-img { flex: 1; height: 44px; display: flex; align-items: center; justify-content: center; background: #fff; border-radius: 6px; }
.sign-stamp-img img { max-height: 40px; max-width: 100%; object-fit: contain; }
.sign-stamp-img i { font-style: normal; font-size: 12px; color: #8b98a5; }
.p-foot { display: flex; justify-content: space-between; gap: 12px; margin-top: 22px; padding-top: 8px;
  border-top: 1px solid #d6e0e8; font-size: 10px; color: #7c8ea0; }
.rpt-actions { display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-top: 1px solid rgba(48, 88, 120, .5); }

@page { size: A4; margin: 0 }
/* 操作区采用浅色纸面，报告打印保留独立纸张样式。 */
.page{color:#183750;gap:18px}
.page :is(.head-copy b,.meta-line b,.cli,.row2 b,.dash-card b,.panel-card header b,.stage-list b,.recent-row b,.workflow-step b){color:#102f49}
.page :is(.head-copy p,.meta-line,.row2,.muted,.dim,.empty,.dash-card span,.dash-card small,.panel-card small,.recent-row,.stage-list div,.tag,.detail){color:#506981;font-size:13px}
.page :is(.panel-card,.dash-card,.tbl-wrap,.entrust,.search input,.chip){background:white;border-color:#d8e4ee;box-shadow:0 2px 6px #12385705}
.page :is(.chip,.search input,.no,.ok){color:#126397}
.page .chip.on,.page .tbl th{color:#105686;background:#e3f1fb}
.page .tbl :is(td,th){padding:13px 10px;border-color:#e0e9f1;font-size:13px}
.page .tbl tr:hover td{background:#f3f9fd}
.page :is(.filters,.head,.row1,.row2){flex-wrap:wrap}
.page .dash-card{min-height:0;padding:12px 16px 11px;border-top:3px solid #2e93c2;gap:4px;border-radius:10px;position:relative;overflow:hidden}
.page .dash-card::after{content:'';position:absolute;right:-18px;top:-18px;width:64px;height:64px;border-radius:50%;background:currentColor;opacity:.06;pointer-events:none}
.page .dash-card b{font-size:30px;line-height:1.1;font-variant-numeric:tabular-nums}
.page .dash-card span{font-size:12.5px}
.page .dash-card small{font-size:11.5px;color:#7c8ea0}
/* 六种语义色：蓝=流程中、青=样品、紫=待录入、琥珀=待办提醒、绿=完成、红=异常。只用浅底 + 顶部色条，不花哨 */
.page .dash-card.tone-blue{background:linear-gradient(180deg,#eef6fc,#fff);border-top-color:#2e93c2}.page .dash-card.tone-blue b{color:#1b6fa3}
.page .dash-card.tone-cyan{background:linear-gradient(180deg,#ecf8f8,#fff);border-top-color:#2aa7a9}.page .dash-card.tone-cyan b{color:#1a7d7f}
.page .dash-card.tone-violet{background:linear-gradient(180deg,#f2effc,#fff);border-top-color:#7c5cd6}.page .dash-card.tone-violet b{color:#5a3fb3}
.page .dash-card.tone-green{background:linear-gradient(180deg,#eaf7f2,#fff);border-top-color:#129874}.page .dash-card.tone-green b{color:#0d7a5c}
.page .dash-card.tone-amber{background:linear-gradient(180deg,#fdf5e8,#fff);border-top-color:#e7992d}.page .dash-card.tone-amber b{color:#a86a10}
.page .dash-card.tone-red{background:linear-gradient(180deg,#fdeeec,#fff);border-top-color:#d25959}.page .dash-card.tone-red b{color:#a83b3b}
.dash-groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px}
.dash-group{border:1px solid #e0e9f1;border-radius:12px;padding:14px 14px 12px;background:#f8fafc}
.dash-group-title{display:flex;align-items:baseline;gap:10px;margin:0 2px 10px}
.dash-group-title b{font-size:14px;color:#102f49}
.dash-group-title span{font-size:12px}
.dash-group .dash-grid{gap:8px}
.page .dash-grid{grid-template-columns:repeat(auto-fit,minmax(120px,1fr))}
.dash-charts{display:grid;grid-template-columns:1.6fr 1fr;gap:12px}
.chart-box{height:240px;padding:6px 10px 6px 4px}
.chart-box.half{display:grid;grid-template-columns:1fr 1.3fr;gap:8px;padding-right:14px}
.chart-box.half>*{min-width:0}
.chart-card{min-width:0}
.commerce{display:flex;flex-direction:column;gap:14px}
.quote-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.quote-head>div:first-child{display:flex;flex-direction:column;gap:2px}
.quote-head>div:first-child b{font-size:14px;color:#102f49}
.quote-head .muted{font-size:12px}
.quote-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.quote-total{font-size:13px;color:#506981;margin-right:6px}
.quote-total b{color:#0d7a5c;font-size:16px;font-variant-numeric:tabular-nums}
.quote-locked{padding:10px 14px;border-radius:8px;background:#fdf5e8;border:1px solid #f1dcb4;color:#8a5a0c;font-size:13px}
.page .quote-tbl{min-width:0}
.page .quote-tbl input.inp{width:100%;min-width:60px}
.page .quote-tbl tfoot td{background:#f8fafc;font-weight:600}
.link.danger{color:#c0392b;font-size:12px}
.qc-sample-pick{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;margin:8px 0 2px}
.qc-sample-pick .field{margin:0;min-width:180px}
@media(max-width:1100px){.dash-charts{grid-template-columns:1fr}}
.page .panel-card header{border-color:#dae4ed;padding:16px}
.page .panel-card header b{font-size:16px}
.page .workflow{grid-template-columns:1fr 1fr;gap:22px}
.page .workflow-step b{font-size:14px;margin-bottom:4px}
.page .workflow-step i{color:#086095}
.page .workflow-step>span{display:none}
.page :is(.stage-list div,.recent-row){border-color:#e0e9ef;padding:12px 16px}
.page .recent-row{grid-template-columns:180px 1fr 1fr}
.page .recent-card{margin-top:0}
.page :is(.st-ok,.verify.good){color:#03634b}.page :is(.st-alarm,.verify.bad){color:#a02232}.page .st-warn{color:#864600}.page .st-idle{color:#415975}
.page .mask{color:#cfe3fa}.page .mask :is(.muted,.dim,.empty){color:#adc3d8}
.page .modal{max-width:94vw}
.page .btn{font-size:13px;height:32px}
.page .tbl .inp{background:#f5faff;color:#143450}
.page .tbl{min-width:840px}
@media(max-width:900px){.page .dash-grid,.page .workflow{grid-template-columns:1fr 1fr}.page .dash-card b{font-size:24px}}

/* ── 质控 ── */
.qc-line{font-size:11px;margin-top:3px;color:#2f8a63}
.qc-line.bad{color:#b3261e;font-weight:600}
.qc-banner{display:flex;align-items:center;gap:8px;margin-bottom:10px;padding:9px 12px;border-radius:8px;
  background:#fff4f2;border:1px solid #f0c2bb;color:#8a1f14;font-size:13px}
.qc-banner .dot-bad{width:8px;height:8px;border-radius:50%;background:#d93025;flex:none}
.qc-banner b{font-size:13px}
.qc-modal{width:740px}
.calc-modal{width:620px}
.calc-modal header{gap:10px}
.calc-in{display:flex;gap:8px;margin-bottom:10px}
.calc-in .unit{width:170px;flex:none}
.calc-out{border:1px solid #dde6ee;border-radius:8px;padding:12px}
.calc-verdict{display:flex;align-items:baseline;gap:10px;margin-bottom:8px}
.calc-verdict b{font-size:22px;font-family:ui-monospace,Menlo,monospace}
.calc-verdict span{font-size:13px}
.calc-verdict.pass b,.calc-verdict.pass span{color:#2f8a63}
.calc-verdict.fail b,.calc-verdict.fail span{color:#b3261e}
.calc-verdict.na b,.calc-verdict.na span{color:#7c8ea0}
.tag-lod{font-size:11px;padding:1px 6px;border-radius:10px;background:#fff4e5;color:#a15c00}
.calc-steps{margin:0 0 8px;padding-left:18px;font-size:12.5px;line-height:1.9;color:#33475b}
.att-modal{width:680px}
.btn.disabled{opacity:.55;pointer-events:none}

/* 附件弹窗：白色卡片 + 拖拽区 + 文件行，和其余弹窗同一套视觉 */
.att-head{display:flex;align-items:baseline;gap:10px;min-width:0}
.att-sub{font-size:12px;color:#64748b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.att-body{padding:14px 16px;overflow:auto;display:flex;flex-direction:column;gap:12px}
.att-tip{font-size:12px;line-height:1.65;color:#45627a;background:#f4f8fc;border:1px solid #e2ebf3;border-radius:8px;padding:9px 11px}
.att-tip b{display:inline-block;margin-right:6px;color:#0b5cad;font-size:12px}
.att-drop{display:flex;flex-direction:column;align-items:center;gap:4px;padding:20px 12px;border:1px dashed #bfd4e6;border-radius:10px;background:#fbfdff;cursor:pointer;transition:border-color .15s,background .15s}
.att-drop:hover{border-color:#7cb3ec;background:#f5faff}
.att-drop.busy{opacity:.7;pointer-events:none}
.att-drop-ico{width:32px;height:32px;display:grid;place-items:center;border-radius:50%;background:#eaf3fe;color:#2563eb;font-size:18px;font-weight:600}
.att-drop b{font-size:13px;color:#10314b}
.att-drop-sub{font-size:11.5px;color:#8297a9}
.att-list-head{display:flex;align-items:center;gap:8px;font-size:12px;color:#64748b}
.att-list-head b{font-size:13px;color:#10314b}
.att-count{font-size:11px;padding:1px 8px;border-radius:999px;background:#eef4f8;color:#45627a}
.att-note{font-size:11.5px;color:#8297a9}
.att-empty{display:flex;flex-direction:column;align-items:center;gap:4px;padding:26px 12px;border:1px dashed #e2ebf3;border-radius:10px;background:#fbfdff;color:#8297a9;font-size:12px}
.att-empty b{font-size:13px;color:#45627a}
.att-card{display:flex;align-items:flex-start;gap:12px;padding:11px 12px;border:1px solid #e2ebf3;border-radius:10px;background:#fff}
.att-card:hover{border-color:#cddff0;box-shadow:0 2px 8px rgba(15,42,66,.05)}
.att-ico{flex:0 0 auto;width:38px;height:44px;display:grid;place-items:center;border-radius:6px;font-size:10.5px;font-weight:700;letter-spacing:.02em;background:#eef4f8;color:#45627a}
.att-ico.ext-img{background:#e8f7ef;color:#1f6b45}
.att-ico.ext-pdf{background:#fff1f0;color:#b42318}
.att-ico.ext-xls{background:#ecf8f1;color:#1f7a4d}
.att-ico.ext-doc{background:#eef4fe;color:#1d4ed8}
.att-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.att-name{display:flex;align-items:baseline;gap:8px;min-width:0}
.att-name b{font-size:13px;color:#10314b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.att-size{flex:none;font-size:11px;color:#8297a9}
.att-meta{font-size:11.5px;color:#64748b}
.att-hash{font-size:11px;color:#94a3b8;word-break:break-all}
.att-ops{display:flex;align-items:center;gap:6px;flex:none;padding-top:2px}
.att-verdict{font-size:11px;padding:2px 8px;border-radius:999px;background:#eaf7f0;color:#1f6b45;border:1px solid #bfe3cd;white-space:nowrap}
.att-verdict.bad{background:#fff1f0;color:#b42318;border-color:#f2c9cf;font-weight:600}
.att-foot{font-size:11.5px;color:#8297a9}

/* ── 弹窗统一为白色卡片（检测任务/质量/报告等共用） ── */
.page .mask{background:rgba(15,23,42,.45)}
.page .modal{background:#fff;border:1px solid #dfe8f1;border-radius:12px;box-shadow:0 20px 50px rgba(15,23,42,.22);color:#1e293b}
.page .modal header{padding:13px 16px;border-bottom:1px solid #eef2f7;gap:10px}
.page .modal header b{font-size:14px;color:#102f49}
.page .modal .x{color:#94a3b8;font-size:20px;line-height:1}
.page .modal .x:hover{color:#334155}
.page .modal footer{padding:11px 16px;border-top:1px solid #eef2f7;background:#fbfdff}
.page .modal .body{padding:14px 16px;gap:11px}
.page .modal :is(.muted,.dim){color:#7b8ea3}
.page .modal .empty{color:#94a3b8}
.page .modal .field{color:#4a6b83;font-size:11.5px}
.page .modal .inp{background:#fff;border:1px solid #d5e5f1;color:#14304a;color-scheme:light}
.page .modal .inp:focus{outline:2px solid #cfe4fb;border-color:#7cb3ec}
.page .modal .hint-line{background:#f4f8fc;border:1px solid #e2ebf3;color:#55708a}
.page .modal .kv{background:#f8fafc;border:1px solid #e6edf4}
.page .modal .kv span{color:#7b8ea3}
.page .modal .kv b{color:#1e293b}
.page .modal .err{background:#fff5f5;border:1px solid #f3c9c9;color:#b42318}
.page .modal .err button{color:#b42318}
.page .modal .tag{color:#45627a;border-color:#dbe7f1;background:#f8fafc}
.page .modal .qc-kind{background:#fff;border:1px solid #d6e3ef;color:#45627a}
.page .modal .qc-kind.on{background:#eaf3fe;border-color:#7cb3ec;color:#0b5cad;font-weight:600}
.page .modal .qc-result.ok{background:#f1fbf5;border:1px solid #bfe3cd;color:#1f6b45}
.page .modal .qc-result.bad{background:#fff5f6;border:1px solid #f2c9cf;color:#a83242}
.page .modal .qc-hist{border-top:1px dashed #e2ebf3}
.page .modal .qc-hist-head{color:#334155}
.page .modal .qc-hist-row{background:#f8fafc}
.page .modal .gen-item{background:#fbfdff;border:1px solid #dbe7f1;color:#23445e}
.page .modal .gen-item.on{background:#eff7ff;border-color:#7cb3ec}
.page .modal .gen-cli{color:#102f49}
.page .modal .gen-cnt{color:#b36b00}
.page .modal .gen-cnt.ok{color:#1f6b45}
.page .modal .gen-cnt.rep{color:#64748b}
.page .modal .block-note{color:#b45309}
.page .modal .route-history{border-bottom:1px solid #e6edf4}
.page .modal .history-title{color:#3f5e77}
.page .modal .route-dot{background:#94a3b8}
.page .modal .sign-body{border-left:1px solid #e6edf4}
.page .modal .sign-top b{color:#102f49}
.page .modal .sign-top span{color:#556b80}
.page .modal .sign-reason{color:#3f5e77}
.page .modal .chain-tag.good{color:#1f6b45;border-color:#bfe3cd}
.page .modal .chain-tag.bad{color:#a83242;border-color:#f2c9cf}
.page .modal .sig-note{color:#556b80}
.page .modal .sig-note b{color:#102f49}
.page .modal .pad-wrap{border-color:#cddff0}
.page .modal .sign-stamp{border-color:#e2ebf3}
.page .modal .sign-stamp > span{color:#64748b}
.page .modal .calc-out{border-color:#e2ebf3}
.page .modal .badge.st-ok{color:#1f6b45;background:#eaf7f0;border-color:#bfe3cd}
.page .modal .badge.st-warn{color:#8a5a00;background:#fff7e6;border-color:#f0d9a8}
.page .modal .badge.st-alarm{color:#a83242;background:#fff1f0;border-color:#f2c9cf}

/* 浅色页里的按钮：白底描边，主操作用蓝，危险操作红描边 */
.page .btn{background:#fff;border:1px solid #cfe0ee;color:#155f8d;font-weight:500}
.page .btn:hover{background:#f2f8fe;border-color:#9dc6e6;color:#0b4d75}
.page .btn.primary{background:#2563eb;border-color:#2563eb;color:#fff}
.page .btn.primary:hover{background:#1d4ed8;border-color:#1d4ed8;color:#fff}
.page .btn.ghost{background:#fff;border-color:#dbe7f1;color:#3f5e77}
.page .btn.ghost:hover{background:#f6faff;color:#155f8d}
.page .btn.danger{background:#fff;border-color:#f0c8cd;color:#b42318}
.page .btn.danger:hover{background:#fff5f6;border-color:#e7aab2;color:#9f1f16}
.page .btn.mini{background:#f8fbff;border-color:#dbe7f1;color:#1a5c86}
.page .btn.mini:hover{background:#eef6ff;border-color:#9dc6e6;color:#0b4d75}
.page .btn:disabled,.page .btn:disabled:hover{background:#f6f8fa;border-color:#e6edf4;color:#a8b8c6;opacity:1}

/* 报告预览：白底 + 浅灰纸张区，不再套深色壳 */
.page .rpt-shell{background:#fff;border:1px solid #dfe8f1}
.page .rpt-head{border-bottom:1px solid #eef2f7}
.page .rpt-head b{color:#102f49}
.page .paper-scroll{background:#eef2f7;padding:22px}
.page .rpt-loading{color:#64748b}
.page .rpt-actions{border-top:1px solid #eef2f7}
.page .paper{box-shadow:0 6px 22px rgba(15,23,42,.12)}
.p-photos{margin-top:10px;font-size:10.5px;color:#5b6b7b}
.p-photos>b{display:block;font-size:11px;color:#1b2a3a;margin-bottom:6px}
.p-photos-row{display:flex;gap:8px;flex-wrap:wrap}
.p-photo{margin:0;width:96px}
.p-photo img,.p-photo-ph{width:96px;height:72px;object-fit:cover;border:1px solid #d8e2ea;border-radius:3px;background:#f4f7f9;display:flex;align-items:center;justify-content:center;font-size:9.5px;color:#8b9aa8}
.p-photo figcaption{font-size:9px;line-height:1.45;color:#5b6b7b;margin-top:3px;display:flex;flex-direction:column}
.p-photo-name{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.p-env{margin-top:14px}
.p-env>b{display:block;font-size:11px;color:#1b2a3a;margin-bottom:5px}
.p-env-table td,.p-env-table th{font-size:10px}
.p-env-lim{color:#5b6b7b}
.p-env-note{margin:5px 0 0;font-size:10px;color:#a35b16;line-height:1.6}
.p-attach{margin-top:12px;padding:8px 10px;border:1px dashed #c3d1dc;font-size:10.5px;color:#5b6b7b}
.p-attach b{display:block;font-size:11px;color:#1b2a3a;margin-bottom:4px}
.p-attach-row{display:grid;grid-template-columns:1fr auto auto;gap:8px;line-height:1.6}
.qc-kinds{display:flex;gap:8px;flex-wrap:wrap}
.qc-kind{padding:6px 14px;border-radius:999px;border:1px solid rgba(120,170,210,.4);background:transparent;
  color:#b8d4ea;font-size:12px;cursor:pointer}
.qc-kind.on{background:#1d6f9c;border-color:#3fa7d6;color:#fff}
.qc-form{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.curve-entry-modal .body{display:flex;flex-direction:column;gap:10px}
.curve-entry-ops{display:flex;align-items:center;gap:10px}
.curve-entry-modal .tbl{width:100%;min-width:0;table-layout:fixed}
.curve-entry-tbl{margin-top:2px}
.curve-entry-tbl th:nth-child(3),.curve-entry-tbl td:nth-child(3){width:44%}
.curve-entry-tbl .badge.ok{color:#067647;border-color:#b7e4c7;background:#f0fbf4}
.curve-entry-tbl .badge.bad{color:#b42318;border-color:#f5c2bd;background:#fef3f2}
.qc-levels{grid-column:1/-1;display:flex;flex-direction:column;gap:6px;background:#f8fafc;border:1px solid #e6edf4;border-radius:8px;padding:8px 10px}
.qc-levels-head{display:flex;align-items:center;gap:8px;font-size:12px;color:#334155}
.qc-levels-head b{font-size:12.5px}
.qc-levels-head .btn{margin-left:auto}
.qc-level-row{display:grid;grid-template-columns:90px repeat(3,minmax(0,1fr)) 48px;gap:6px}
.qc-level-row .inp{height:28px;padding:0 8px;font-size:12px;background:#fff}
.qc-curve-pick{grid-column:1/-1}
.qc-form .field{margin:0}
.qc-result{display:flex;flex-direction:column;gap:2px;padding:9px 12px;border-radius:8px;font-size:12px;line-height:1.55}
.qc-result.ok{background:rgba(20,120,80,.22);border:1px solid #2f8a63;color:#b7f0d6}
.qc-result.bad{background:rgba(150,30,20,.22);border:1px solid #b3453a;color:#ffcdc7}
.qc-result b{font-size:13px}
.qc-hist{border-top:1px dashed rgba(120,170,210,.35);padding-top:10px;display:flex;flex-direction:column;gap:6px}
.qc-hist-head{display:flex;justify-content:space-between;align-items:baseline;font-size:12px;color:#cfe3fa}
.retest-body{display:grid;gap:12px;overflow-wrap:anywhere}.qc-comparison{order:1;width:100%;display:flex;gap:8px;align-items:center;flex-wrap:wrap;overflow-wrap:anywhere}.qc-comparison input{padding:6px;border:1px solid #bccadb;border-radius:4px}.qc-hist-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;background:rgba(255,255,255,.04)}
.sample-tbl{min-width:1180px}
.sample-tbl th:nth-child(4),.sample-tbl td:nth-child(4){max-width:190px}
.sample-tbl td{vertical-align:top}
.preservation-cell{font-size:12px;line-height:1.55;color:#cfe3fa}
.anomaly-text{display:inline-block;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#ffb4ab;font-size:12px}
.row-anomaly{background:rgba(179,69,58,.08)}
.ops{white-space:nowrap}
.ops .btn{margin:1px 2px}

/* ---------- 左树 + 主从表（委托页） ---------- */
.split{display:grid;grid-template-columns:206px minmax(0,1fr);gap:16px;align-items:start}
.split-tree{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:10px 10px 12px;position:sticky;top:12px}
.tree-group+.tree-group{margin-top:12px;border-top:1px dashed #e2e8f0;padding-top:10px}
.tree-title{font-size:11.5px;color:#94a3b8;letter-spacing:.08em;padding:2px 6px 6px}
.tree-item{display:flex;align-items:center;gap:8px;width:100%;padding:7px 8px;border:0;background:transparent;border-radius:8px;font-size:13px;color:#334155;cursor:pointer;text-align:left}
.tree-item:hover{background:#f1f7fe}
.tree-item.on{background:#eaf3fe;color:#0b5cad;font-weight:600}
.tree-item.bad .tree-count{color:#b42318;font-weight:700}
.tree-item.warn .tree-count{color:#b45309;font-weight:700}
.tree-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tree-count{font-size:12px;color:#64748b}
.tree-note{margin:12px 4px 0;font-size:11.5px;color:#94a3b8;line-height:1.7}
.split-main{min-width:0;display:flex;flex-direction:column;gap:12px}
.master{background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:auto;max-height:min(44vh,380px)}
.master thead th{position:sticky;top:0;z-index:2;background:#f8fafc}
.row-click{cursor:pointer}
.row-click:hover{background:#f6faff}
.row-click.on{background:#eef6ff;box-shadow:inset 3px 0 0 #2563eb}
.detail-panel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden}
.detail-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:12px 14px;border-bottom:1px solid #eef2f7;background:#fbfdff}
.detail-head b{font-size:15px;margin-right:10px}
.detail-client{color:#475569;margin-right:10px}
.detail-ops{display:flex;gap:8px}
.detail-tabs{display:flex;gap:4px;padding:0 10px;border-bottom:1px solid #eef2f7}
.detail-tabs button{border:0;background:transparent;padding:9px 12px;font-size:13px;color:#64748b;cursor:pointer;border-bottom:2px solid transparent}
.detail-tabs button.on{color:#0b5cad;font-weight:600;border-bottom-color:#2563eb}
.detail-tabs i{font-style:normal;font-size:11px;background:#eef2f7;border-radius:8px;padding:0 5px;margin-left:2px}
.detail-tabs i.warn{background:#fef3c7;color:#92400e}
.detail-body{padding:12px 14px}
.dkv{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px 18px;background:#fff}
.dkv>div{min-width:0;padding:8px 10px;border:1px solid #eef2f7;border-radius:8px;background:#fbfdff}
.dkv label{display:block;font-size:11.5px;color:#94a3b8;margin-bottom:3px}
.dkv span{font-size:13px;color:#1e293b;word-break:break-all}
.dkv .wide{grid-column:span 2}
.dkv .detail-links{border:0;background:transparent;padding:0;display:flex;gap:8px;flex-wrap:wrap}
.detail-links{display:flex;gap:8px;flex-wrap:wrap}
.tbl.sub td,.tbl.sub th{padding:7px 10px;font-size:12.5px}
@media (max-width:1180px){.split{grid-template-columns:1fr}.dkv{grid-template-columns:repeat(2,minmax(0,1fr))}.split-tree{position:static}}
.late-text { color: #b91c1c; }
</style>
