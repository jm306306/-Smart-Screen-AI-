<script setup lang="ts">
/**
 * LIMS 移动端（H5）—— 现场采样员 / 接样员的手机界面
 *
 * 为什么单独一页而不是把后台压窄：现场只做三件事——看今天要干什么、扫一下、录一个值。
 * 后台那一套表格在手机上既点不准也加载不动，所以这里按"任务卡 + 扫码 + 单个输入框"重排。
 * 离线是硬需求：写操作先落本地队列，联网按序补传，服务端用 clientReqId 幂等，重复补传不会重录。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import * as echarts from 'echarts';
import {
  limsApi, limsJobApi, limsMobileApi, limsQualityApi,
  type EnvPoint, type FieldJob, type LimsMeta, type MobileHome, type MobileSample, type MobileTaskRow, type MobileTodoRow, type SampleRow,
} from '../admin/lims-api';
import { flushQueue, geoText, loadQueue, locate, newKey, saveQueue, type Geo, type QueuedOp } from './lims-offline';

type Tab = 'home' | 'todo' | 'reg' | 'test' | 'more';

const route = useRoute();
const router = useRouter();

const TABS: Array<{ key: Tab; label: string; d: string }> = [
  { key: 'home', label: '总览', d: 'M3 10.5 12 3l9 7.5M5.5 9.5V20h13V9.5' },
  { key: 'todo', label: '待办', d: 'M4 7h9M4 12h9M4 17h6M16 15l2 2 3-4' },
  { key: 'reg', label: '登记', d: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16' },
  { key: 'test', label: '检测', d: 'M9 3h6M10 3v6l-5 8.6A2 2 0 0 0 6.7 21h10.6a2 2 0 0 0 1.7-3.4L14 9V3M7.6 15h8.8' },
  { key: 'more', label: '更多', d: 'M5 12h.01M12 12h.01M19 12h.01' },
];

const tab = ref<Tab>((route.query.tab as Tab) || 'home');
const home = ref<MobileHome | null>(null);
const meta = ref<LimsMeta | null>(null);
const me = ref<{ name?: string; account?: string } | null>(null);
const loading = ref(false);
const errMsg = ref('');
const online = ref(navigator.onLine);
const cachedAt = ref<string | null>(null);
const toast = ref<{ msg: string; kind: 'ok' | 'warn' | 'bad' } | null>(null);
let toastTimer: number | undefined;

const gps = ref<Geo | null>(null);
const gpsBusy = ref(false);

const queue = ref<QueuedOp[]>(loadQueue());
const flushing = ref(false);
const todoChartEl = ref<HTMLElement | null>(null);
let todoChart: echarts.ECharts | null = null;

const sampled = ref<SampleRow[]>([]);
const recent = ref<SampleRow[]>([]);
const sample = ref<MobileSample | null>(null);
const sheet = ref(false);
const busy = ref(false);
const cond = ref('normal');
const fieldNote = ref('');
const receiveNote = ref('');
const collectionAddr = ref('');
const receiveContainer = ref('');
const receiveAmount = ref('');
const receivePreservation = ref('');
const receiveAnomaly = ref('');
const qrSvg = ref('');
const qrCode = ref('');
const qrTarget = ref('');

/* ── 现场派工（接单/拒单/报完成）──
 * 手机上只给派给自己的单：后台派给谁就进谁的手机，这一点靠服务端收口，
 * 前端不做过滤——藏起来的按钮不算权限。 */
const jobs = ref<FieldJob[]>([]);
const jobsLoading = ref(false);
const jobBusy = ref('');
const jobRejectId = ref('');
const jobRejectText = ref('');
const jobDoneId = ref('');
const jobDoneText = ref('');
/** tab 角标：待接单张数（不含在办/已完成） */
const jobPending = computed(() => jobs.value.filter((j) => j.status === 'dispatched').length);

let jobTimer = 0;
/** 上一次看到的待接单张数：-1 表示首次加载，不当作"有新派工" */
let seenDispatched = -1;

/** silent=true 用于后台轮询：不闪骨架、不覆盖错误区域 */
async function loadJobs(silent = false) {
  if (!silent) jobsLoading.value = true;
  try {
    const res = await limsJobApi.list();
    // 待接/在办全留；已完成的留最近两条，让现场报完能看见"刚交的那张单"，
    // 而不是点完按钮卡就消失、只剩一个 4 秒的 toast
    const active = res.rows.filter((r) => r.status === 'dispatched' || r.status === 'accepted');
    const done = res.rows.filter((r) => r.status === 'done').slice(0, 2);
    jobs.value = [...active, ...done];
    const nowDispatched = active.filter((r) => r.status === 'dispatched').length;
    // 人不在待办页时也要能被叫到：调度刚派的单，用 toast 顶一下
    if (seenDispatched >= 0 && nowDispatched > seenDispatched && tab.value !== 'todo') {
      showToast(`调度派了新单：${nowDispatched - seenDispatched} 张待接`, 'warn');
    }
    seenDispatched = nowDispatched;
  } catch (e) { if (!silent) errMsg.value = (e as Error).message; }
  finally { if (!silent) jobsLoading.value = false; }
}

async function acceptJob(job: FieldJob) {
  jobBusy.value = job.id;
  try {
    // 接单一定带定位：调度要知道"人什么时候到哪了"，这是派工和口头通知的区别
    let geo = gps.value;
    if (!geo) geo = await locate();
    // (0,0) 是浏览器未授权定位时的默认值，别把它当"我在这儿"传给后端
    const valid = !!geo && (Math.abs(geo.lat) >= 0.5 || Math.abs(geo.lng) >= 0.5);
    const res = await limsJobApi.accept(job.id, {
      lat: valid ? geo!.lat : null, lng: valid ? geo!.lng : null, addr: job.addr ?? '',
    });
    showToast(`已接单 · ${job.entrustNo}${valid ? ` · ${geoText(geo!)}` : '（未取到有效定位，已记为空）'}`, valid ? 'ok' : 'warn');
    if (valid) gps.value = geo;
    await loadJobs();
    void loadHome(true);
    return res;
  } catch (e) { showToast((e as Error).message, 'bad'); }
  finally { jobBusy.value = ''; }
}

function openReject(job: FieldJob) { jobRejectId.value = job.id; jobRejectText.value = ''; }

async function submitReject() {
  const id = jobRejectId.value;
  if (!id) return;
  if (jobRejectText.value.trim().length < 4) return showToast('拒单要写清楚原因（至少 4 个字）', 'warn');
  jobBusy.value = id;
  try {
    await limsJobApi.reject(id, jobRejectText.value.trim());
    showToast('已拒单，调度会改派', 'ok');
    jobRejectId.value = '';
    await loadJobs();
  } catch (e) { showToast((e as Error).message, 'bad'); }
  finally { jobBusy.value = ''; }
}

function openDone(job: FieldJob) { jobDoneId.value = job.id; jobDoneText.value = ''; }

async function submitDone() {
  const id = jobDoneId.value;
  if (!id) return;
  jobBusy.value = id;
  try {
    const res = await limsJobApi.done(id, jobDoneText.value.trim());
    showToast(res.pendingReceive > 0
      ? `已报完成，实验室还有 ${res.pendingReceive} 件待接样`
      : '已报完成', 'ok');
    jobDoneId.value = '';
    await loadJobs();
    void loadHome(true);
  } catch (e) { showToast((e as Error).message, 'bad'); }
  finally { jobBusy.value = ''; }
}

function jobNav(job: FieldJob) {
  const q = job.addr || job.client;
  window.open(`https://uri.amap.com/search?keyword=${encodeURIComponent(q)}`, '_blank');
}

const task = ref<MobileTodoRow | null>(null);
const drafts = ref<Record<string, string>>({});
const savingId = ref('');

/* 现场照片与现场环控：照片挂样品（哈希归档），环控读数进点位曲线 */
const photos = ref<Array<{ id: string; name: string; sha256: string; size: number; createdAt: string; url?: string }>>([]);
const photoBusy = ref(false);
let photoUrls: string[] = [];
const envPoints = ref<EnvPoint[]>([]);
const envPick = ref('');
const envTemp = ref('');
const envHum = ref('');
const envPress = ref('');
const envNote = ref('');
const envBusy = ref(false);
const envLast = ref<{ verdict: string; text: string } | null>(null);

/* 安装到桌面：Chrome 给 beforeinstallprompt，iOS 只能靠用户手动"分享 → 添加到主屏幕" */
const installEvt = ref<{ prompt: () => Promise<void> } | null>(null);
const installed = ref(false);
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
function onBeforeInstall(e: Event) {
  e.preventDefault();
  installEvt.value = e as unknown as { prompt: () => Promise<void> };
}
async function installApp() {
  if (installEvt.value) {
    await installEvt.value.prompt();
    installEvt.value = null;
    installed.value = true;
    return;
  }
  showToast(isIOS ? 'iPhone：点 Safari 的分享按钮 → 添加到主屏幕' : '这个浏览器不支持一键安装，请用 Chrome / Safari 打开', 'warn');
}
type EnvPending = { key: string; pointId: string; pointName: string; temp: number | null; humidity: number | null; pressure: number | null; note: string; at: string };
const ENV_Q = 'lims.m.envqueue.v1';
function loadEnvQueue(): EnvPending[] { try { return JSON.parse(localStorage.getItem(ENV_Q) ?? '[]') as EnvPending[]; } catch { return []; } }
const envQueue = ref<EnvPending[]>(loadEnvQueue());
function saveEnvQueue() { try { localStorage.setItem(ENV_Q, JSON.stringify(envQueue.value)); } catch { /* 隐私模式忽略 */ } }
const calc = ref<{ taskId: string; label: string; display: string; judge: string; steps: string[] } | null>(null);

function renderTodoChart() {
  if (tab.value !== 'home' || !todoChartEl.value) return;
  todoChart ??= echarts.init(todoChartEl.value);
  const rows = (home.value?.todos ?? []).slice(0, 5);
  todoChart.setOption({
    animationDuration: 260,
    grid: { left: 48, right: 12, top: 8, bottom: 24 },
    xAxis: { type: 'value', splitLine: { lineStyle: { color: '#edf2f7' } }, axisLabel: { color: '#94a3b8', fontSize: 10 } },
    yAxis: { type: 'category', data: rows.map((r) => r.label).reverse(), axisLabel: { color: '#475569', fontSize: 11 } },
    series: [{ type: 'bar', data: rows.map((r) => r.count).reverse(), barMaxWidth: 14, itemStyle: { color: '#2878d7', borderRadius: [0, 5, 5, 0] }, label: { show: true, position: 'right', color: '#334155', fontSize: 11 } }],
  });
}

function resizeTodoChart() { todoChart?.resize(); }

/* ── 待录入列表（分页 + 搜索 + 单位）──────────────────────────
 * 首页 todos 每组成 20 条是有意的（一屏看全），但录入页不能只给 20 条还不说还有多少：
 * 检测员干完这 20 条会以为活干完了。这里单独拉 mobile/tasks，给总数、翻页和搜索。 */
const mTasks = ref<MobileTaskRow[]>([]);
const mTotal = ref(0);
const mKeyword = ref('');
const mLoading = ref(false);
const mHasMore = ref(false);
const mOffset = ref(0);
const unitPick = ref<Record<string, string>>({});
function ensureUnit(t: MobileTaskRow) { if (!unitPick.value[t.id]) unitPick.value[t.id] = t.unit; }

/* ── 手机上的校核 / 审核 / 批准 ─────────────────────────────
 * 签名要本人登录密码，所以不能做成"点一下就过"：点开确认页 → 看清样品/项目/结果/判定 →
 * 输密码 → 才签。四眼原则由服务端判（同一个人连着签会被拦），前端只负责把拦的原因显示出来。 */
type TaskStatusKey = 'pending' | 'entered' | 'crossed' | 'reviewed';
const STATUS_STEPS: Array<{ key: TaskStatusKey; label: string; perm: string; step: string; action: string }> = [
  { key: 'pending', label: '待录入', perm: 'lims:task:enter', step: 'enter', action: '保存' },
  { key: 'entered', label: '待校核', perm: 'lims:task:cross', step: 'cross', action: '校核' },
  { key: 'crossed', label: '待审核', perm: 'lims:task:review', step: 'review', action: '审核' },
  { key: 'reviewed', label: '待批准', perm: 'lims:task:approve', step: 'approve', action: '批准' },
];
function canPerm(p: string) {
  const list = home.value?.perms ?? [];
  return list.includes('*') || list.includes(p);
}
const mStatus = ref<TaskStatusKey>('pending');
const statusTabs = computed(() => STATUS_STEPS.filter((x) => canPerm(x.perm)));
const activeStep = computed(() => STATUS_STEPS.find((x) => x.key === mStatus.value) ?? STATUS_STEPS[0]);
/** 换 tab 时如果当前状态没权限（比如 lab 账号只有录入），自动回到自己能做的那一段 */
function normalizeStatus() {
  if (!statusTabs.value.some((x) => x.key === mStatus.value)) mStatus.value = statusTabs.value[0]?.key ?? 'pending';
}

const signBox = ref<{ open: boolean; task: MobileTaskRow | null; step: string; title: string; pwd: string; err: string; busy: boolean }>({
  open: false, task: null, step: '', title: '', pwd: '', err: '', busy: false,
});
function openMobileSign(t: MobileTaskRow) {
  const meta = STATUS_STEPS.find((x) => x.key === t.status);
  if (!meta) return;
  signBox.value = { open: true, task: t, step: meta.step, title: meta.action, pwd: '', err: '', busy: false };
}
function closeMobileSign() { signBox.value = { ...signBox.value, open: false, pwd: '', err: '', task: null }; }
const STEP_LABEL: Record<string, string> = { enter: '录入', cross: '校核', review: '审核', approve: '批准' };
function stepLabel(step?: string | null) { return step ? (STEP_LABEL[step] ?? step) : '—'; }
function actionOf(t: MobileTaskRow) { return STATUS_STEPS.find((x) => x.key === t.status)?.action ?? '签名'; }
async function confirmMobileSign() {
  const box = signBox.value;
  if (!box.task) return;
  if (!box.pwd.trim()) { signBox.value = { ...box, err: '请输入本人登录密码' }; return; }
  signBox.value = { ...box, busy: true, err: '' };
  try {
    const r = await limsApi.sign(box.task.id, box.step, box.pwd, '');
    const t = box.task;
    if (mTasks.value.some((x) => x.id === t.id)) {
      mTasks.value = mTasks.value.filter((x) => x.id !== t.id);
      mTotal.value = Math.max(0, mTotal.value - 1);
      mOffset.value = Math.max(0, mOffset.value - 1);
      mHasMore.value = mTasks.value.length < mTotal.value;
    }
    closeMobileSign();
    showToast(`${box.title}已签名 · ${String(r.hash).slice(0, 8)}`);
    void loadHome(true);
  } catch (e) {
    signBox.value = { ...box, busy: false, err: e instanceof Error ? e.message : '签名失败' };
  }
}
async function loadMobileTasks(reset = false) {
  if (mLoading.value) return;
  mLoading.value = true;
  try {
    const offset = reset ? 0 : mOffset.value;
    const r = await limsMobileApi.tasks({ status: mStatus.value, keyword: mKeyword.value.trim() || undefined, limit: 20, offset });
    mTasks.value = reset ? r.rows : [...mTasks.value, ...r.rows];
    mTotal.value = r.total;
    mOffset.value = offset + r.rows.length;
    mHasMore.value = r.hasMore;
    for (const t of r.rows) {
      if (drafts.value[t.id] === undefined) drafts.value[t.id] = t.result ? String(t.result) : '';
      if (!unitPick.value[t.id]) unitPick.value[t.id] = t.unit;
    }
  } catch (e) {
    showToast(e instanceof Error ? e.message : '任务加载失败', 'bad');
  } finally { mLoading.value = false; }
}
function loadMoreTasks() { void loadMobileTasks(false); }
/** 存完把焦点交给下一条：手上是试管不是鼠标，少点一次就少一次 */
async function focusNextTask(id: string) {
  await nextTick();
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-mtid]'));
  if (!inputs.length) return;
  const still = inputs.findIndex((el) => el.dataset.mtid === id);
  const at = Math.min(still >= 0 ? still : 0, inputs.length - 1);
  inputs[at]?.focus();
}

const auditRows = ref<Array<{ id?: string; action: string; actor: string; createdAt: string; detail?: unknown }>>([]);
const drawer = ref(false);

const form = ref({ client: '', contractNo: '', categoryId: '', itemIds: [] as string[], count: 1, note: '' });
const creating = ref(false);
const manualCode = ref('');
const scanning = ref(false);
const cameraErr = ref('');
const videoEl = ref<HTMLVideoElement | null>(null);
let stream: MediaStream | null = null;
let detector: any = null;
let scanTimer: number | undefined;

const itemsOfCat = computed(() => (form.value.categoryId ? (meta.value?.items ?? []).filter((i) => i.categoryId === form.value.categoryId) : []));
const testRows = computed(() => home.value?.todos.find((g) => g.key === 'enter')?.rows ?? []);
const kpi = computed(() => home.value?.kpi);
const cachedText = computed(() => (cachedAt.value ? `离线缓存 · ${cachedAt.value}` : ''));

function fmt(t?: string | null): string {
  if (!t) return '—';
  const s = String(t);
  return s.length >= 16 ? s.slice(5, 16) : s;
}
function showToast(msg: string, kind: 'ok' | 'warn' | 'bad' = 'ok') {
  toast.value = { msg, kind };
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.value = null; }, 3200);
}

/* ── 首页数据：先吃缓存再刷新，现场断网也不会白屏 ───────────── */
const HOME_CACHE = 'lims.m.home.v1';
function readCache() {
  try {
    const raw = localStorage.getItem(HOME_CACHE);
    if (!raw) return;
    const o = JSON.parse(raw) as { at: string; data: MobileHome };
    home.value = o.data;
    cachedAt.value = o.at.slice(5, 16);
  } catch { /* 缓存坏了就当没有 */ }
}
function writeCache(d: MobileHome) {
  try {
    localStorage.setItem(HOME_CACHE, JSON.stringify({ at: new Date().toISOString().replace('T', ' ').slice(0, 19), data: d }));
  } catch { /* 忽略配额错误 */ }
}
async function loadHome(silent = false) {
  if (!silent) loading.value = true;
  errMsg.value = '';
  try {
    const d = await limsMobileApi.home();
    home.value = d;
    cachedAt.value = null;
    writeCache(d);
    for (const t of testRows.value) if (drafts.value[t.id] === undefined && t.result) drafts.value[t.id] = String(t.result);
  } catch (e) {
    errMsg.value = e instanceof Error ? e.message : '加载失败';
    if (home.value) cachedAt.value = cachedAt.value ?? '刚才';
  } finally {
    loading.value = false;
  }
}
async function loadSampled() {
  try {
    const [a, b] = await Promise.all([limsApi.samples({ status: 'sampled' }), limsApi.samples({})]);
    sampled.value = a.rows;
    recent.value = b.rows.slice(0, 8);
  } catch { /* 离线时保留旧列表 */ }
}
async function loadMeta() {
  if (meta.value) return;
  try { meta.value = await limsApi.meta(); } catch { /* 表单可用默认空列表 */ }
}
async function loadAudit() {
  try {
    const r = await limsApi.audit({ limit: 20 });
    auditRows.value = r.rows as unknown as typeof auditRows.value;
  } catch { /* 离线留空 */ }
}
async function loadMe() {
  try {
    const res = await fetch('/api/auth/me');
    if (res.ok) me.value = (await res.json()).data?.user ?? null;
  } catch { /* ignore */ }
}

/* ── 定位 ─────────────────────────────────────────────────── */
/** silent=true 用于打开页面时的自动定位：没授权也别一进来就报警，等用户点定位或接单时再说 */
async function refreshGps(silent = false) {
  gpsBusy.value = true;
  gps.value = await locate();
  gpsBusy.value = false;
  if (!gps.value && !silent) showToast('没取到定位（可能没授权或没信号），可以继续，坐标会留空', 'warn');
}

/* ── 扫码 ─────────────────────────────────────────────────── */
async function startScan() {
  cameraErr.value = '';
  if (!navigator.mediaDevices?.getUserMedia) {
    cameraErr.value = '当前环境不支持摄像头（需要用手机浏览器打开 https）';
    return;
  }
  const BD = (window as any).BarcodeDetector;
  if (!BD) {
    cameraErr.value = '这个浏览器不支持网页扫码，用下面的手动输入更快';
    return;
  }
  try {
    detector = new BD({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13'] });
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    scanning.value = true;
    await nextTick();
    if (videoEl.value) {
      videoEl.value.srcObject = stream;
      await videoEl.value.play().catch(() => undefined);
    }
    loopScan();
  } catch (e) {
    cameraErr.value = e instanceof Error ? e.message : '摄像头打不开';
    scanning.value = false;
  }
}
function loopScan() {
  window.clearTimeout(scanTimer);
  scanTimer = window.setTimeout(async () => {
    if (!scanning.value || !detector || !videoEl.value) return;
    try {
      const codes = await detector.detect(videoEl.value);
      const raw = codes?.[0]?.rawValue;
      if (raw) {
        stopScan();
        manualCode.value = String(raw);
        await doScan(String(raw));
        return;
      }
    } catch { /* 单帧失败继续下一帧 */ }
    loopScan();
  }, 320);
}
function stopScan() {
  scanning.value = false;
  window.clearTimeout(scanTimer);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  if (videoEl.value) videoEl.value.srcObject = null;
}

async function doScan(raw?: string) {
  const code = String(raw ?? manualCode.value ?? '').trim();
  if (!code) return showToast('先扫一下或输入样品码', 'warn');
  busy.value = true;
  try {
    const r = await limsMobileApi.scan(code);
    if (r.kind === 'sample') {
      openCard(r.sample);
    } else if (r.kind === 'entrust') {
      if (!r.samples.length) showToast(`${r.entrust.no} 下面还没有样品`, 'warn');
      else { openCard(r.samples[0]); showToast(`${r.entrust.no} 共 ${r.samples.length} 个样品，可左右切换`); }
    } else if (r.kind === 'report') {
      showToast(`扫到报告 ${r.report.no}，手机上只能看样品，报告请在电脑上打开`, 'warn');
    } else {
      showToast(r.hint, 'bad');
    }
  } catch (e) {
    showToast(e instanceof Error ? e.message : '扫码失败', 'bad');
  } finally {
    busy.value = false;
  }
}

async function openCard(s: MobileSample) {
  sample.value = s;
  sheet.value = true;
  cond.value = s.cond ?? 'normal';
  fieldNote.value = s.fieldNote ?? '';
  collectionAddr.value = s.collectedAddr ?? '';
  receiveNote.value = s.receiveNote ?? '';
  receiveContainer.value = s.container ?? '';
  receiveAmount.value = s.amountText ?? '';
  receivePreservation.value = s.preservation ?? '';
  receiveAnomaly.value = s.anomaly ?? '';
  qrSvg.value = '';
  qrCode.value = '';
  void loadPhotos(s.id);
}
async function refreshCard(id: string) {
  const r = await limsMobileApi.scan(id);
  if (r.kind === 'sample') sample.value = r.sample;
}

/* ── 现场照片：拍照即归档，服务端算 sha256 存进附件表 ─────── */

/** 手机原图 3-8MB，直接传会被 8MB 上限拦；压到长边 1400、JPEG 0.82 一般 200-400KB，字还看得清 */
async function shrinkPhoto(file: File, max = 1400, quality = 0.82): Promise<Blob> {
  if (typeof createImageBitmap !== 'function') return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality));
  return blob ?? file;
}

async function loadPhotos(sampleId: string) {
  for (const u of photoUrls) URL.revokeObjectURL(u);
  photoUrls = [];
  photos.value = [];
  try {
    const r = await limsQualityApi.photoList(sampleId);
    photos.value = r.rows.slice(0, 6).map((x) => ({ id: x.id, name: x.name, sha256: x.sha256, size: x.size, createdAt: x.createdAt }));
  } catch { return; }
  // 缩略图：raw 要带登录态，`<img src>` 带不了 header，只能取 blob 再转 objectURL
  for (const p of photos.value) {
    try { const b = await limsQualityApi.photoBlob(p.id); p.url = URL.createObjectURL(b); photoUrls.push(p.url); } catch { /* 单张失败不影响列表 */ }
  }
}

async function onPickPhoto(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  input.value = '';
  if (!file || !sample.value) return;
  photoBusy.value = true;
  try {
    const blob = await shrinkPhoto(file);
    const name = `${sample.value.code}-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.jpg`;
    const r = await limsQualityApi.uploadPhoto(sample.value.id, blob, name, '现场照片');
    showToast(`照片已归档 · ${Math.round(r.size / 1024)}KB · ${r.sha256.slice(0, 10)}`);
    await loadPhotos(sample.value.id);
  } catch (err) {
    showToast(err instanceof Error ? err.message : '照片上传失败', 'bad');
  } finally { photoBusy.value = false; }
}

/* ── 现场环控：读数进点位曲线，超标立刻报警 ───────────────── */
async function loadEnvPoints() {
  try {
    const r = await limsQualityApi.env(24);
    envPoints.value = r.points.filter((p) => p.status === 'on');
    if (!envPick.value && envPoints.value.length) envPick.value = envPoints.value[0].id;
  } catch { /* 离线时用缓存为空也能录，提交时再报 */ }
}

function envBody() {
  const numOf = (v: string) => (v.trim() === '' ? null : Number(v));
  return { pointId: envPick.value, temp: numOf(envTemp.value), humidity: numOf(envHum.value), pressure: numOf(envPress.value), note: envNote.value.trim() };
}

async function submitEnv() {
  if (!envPick.value) return showToast('先选监测点', 'warn');
  const b = envBody();
  if (b.temp === null && b.humidity === null && b.pressure === null) return showToast('温度 / 湿度 / 气压 至少填一个', 'warn');
  if (!navigator.onLine) {
    envQueue.value.push({
      key: newKey(), pointId: b.pointId, pointName: envPoints.value.find((p) => p.id === b.pointId)?.name ?? '',
      temp: b.temp, humidity: b.humidity, pressure: b.pressure, note: b.note, at: new Date().toISOString(),
    });
    saveEnvQueue();
    envTemp.value = ''; envHum.value = ''; envPress.value = ''; envNote.value = '';
    return showToast('没网，读数已存本地，联网后自动补传', 'warn');
  }
  envBusy.value = true;
  try {
    const r = await limsQualityApi.recordEnv({ ...b, source: 'manual' });
    envLast.value = { verdict: r.verdict, text: r.verdict === 'fail' ? r.reasons.join('；') : '达标' };
    envTemp.value = ''; envHum.value = ''; envPress.value = ''; envNote.value = '';
    showToast(r.verdict === 'fail' ? `已记录 · 超标：${r.reasons[0]}` : '已记录 · 达标', r.verdict === 'fail' ? 'warn' : 'ok');
  } catch (e) {
    showToast(e instanceof Error ? e.message : '记录失败', 'bad');
  } finally { envBusy.value = false; }
}

async function flushEnvQueue() {
  if (!envQueue.value.length || !navigator.onLine) return;
  const left: EnvPending[] = [];
  let sent = 0;
  for (const it of envQueue.value) {
    try {
      await limsQualityApi.recordEnv({ pointId: it.pointId, temp: it.temp, humidity: it.humidity, pressure: it.pressure, note: it.note, source: 'manual' });
      sent += 1;
    } catch { left.push(it); }
  }
  envQueue.value = left;
  saveEnvQueue();
  if (sent) showToast(`环境读数已补传 ${sent} 条`);
}

/* ── 接样 / 采样：在线直接发，离线入队 ───────────────────── */
async function doReceive() {
  if (!sample.value) return;
  busy.value = true;
  const targetId = sample.value.id;
  gps.value = await locate(5000);
  if (sample.value?.id !== targetId) { busy.value=false; return; }
  const body = {
    lat: gps.value?.lat ?? null, lng: gps.value?.lng ?? null, cond: cond.value, note: receiveNote.value,
    container: receiveContainer.value, amountText: receiveAmount.value,
    preservation: receivePreservation.value, anomaly: receiveAnomaly.value,
  };
  const op: QueuedOp = {
    key: newKey(), kind: 'receive', label: `接样 ${sample.value.code}`, at: new Date().toISOString(),
    sampleId: sample.value.id, body,
  };
  try {
    if (!navigator.onLine) throw new Error('offline');
    sample.value = await limsMobileApi.receive(sample.value.id, body);
    showToast(`${sample.value.code} 已接样入库`);
    await Promise.all([loadHome(true), loadSampled()]);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === 'offline' || !navigator.onLine || msg.includes('Failed to fetch') || msg.includes('NetworkError')) {
      queue.value = [...queue.value, op];
      saveQueue(queue.value);
      showToast('没网，已存本地，联网后自动补传', 'warn');
      sheet.value = false;
    } else {
      showToast(msg, 'bad');
    }
  } finally { busy.value = false; }
}
async function doCollect() {
  if (!sample.value) return;
  busy.value = true;
  const targetId = sample.value.id;
  gps.value = await locate(6000);
  if (sample.value?.id !== targetId) { busy.value=false; return; }
  const body = {
    lat: gps.value?.lat ?? null, lng: gps.value?.lng ?? null,
    addr: collectionAddr.value.trim(), note: fieldNote.value || undefined,
    takenAt: new Date(Date.now()+8*3600000).toISOString().slice(0, 19).replace('T', ' '),
  };
  try {
    if (!navigator.onLine) throw new Error('offline');
    sample.value = await limsMobileApi.collect(sample.value.id, body);
    showToast(gps.value ? '已登记采样和定位' : '已登记采样，未获取定位');
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === 'offline' || !navigator.onLine || msg.includes('Failed to fetch')) {
      queue.value = [...queue.value, { key: newKey(), kind: 'collect', label: `采样 ${sample.value.code}`, at: new Date().toISOString(), sampleId: sample.value.id, body }];
      saveQueue(queue.value);
      showToast('没网，采样留痕已存本地', 'warn');
      sheet.value = false;
    } else showToast(msg, 'bad');
  } finally { busy.value = false; }
}
async function qrFor(id: string) {
  if (!id) return;
  try {
    const r = await limsMobileApi.qr(id);
    qrSvg.value = r.svg;
    qrCode.value = r.code;
  } catch (e) { showToast(e instanceof Error ? e.message : '取码失败', 'bad'); }
}
function openDesktop() { window.open('/#/admin/lims/dashboard', '_blank'); }
async function showQr() {
  if (!sample.value) return;
  try {
    const r = await limsMobileApi.qr(sample.value.id);
    qrSvg.value = r.svg;
    qrCode.value = r.code;
  } catch (e) { showToast(e instanceof Error ? e.message : '取码失败', 'bad'); }
}

/* ── 录结果：一个输入框 + 一个按钮，剩下交给服务端算 ───────── */
function openTask(t: MobileTodoRow) {
  task.value = t;
  calc.value = null;
  if (drafts.value[t.id] === undefined) drafts.value[t.id] = t.result ? String(t.result) : '';
}
async function saveResult(t: MobileTodoRow, unitIn?: string) {
  const raw = String(drafts.value[t.id] ?? '').trim();
  if (!raw) return showToast('先填结果值', 'warn');
  if (!/^-?\d+(\.\d+)?$/.test(raw)) return showToast('结果只能是数字，检出限以下请填数值（系统会标注未检出）', 'warn');
  const unit = unitIn || t.unit;
  const key = newKey();
  savingId.value = t.id;
  const body = { result: raw, unit, clientReqId: key };
  try {
    if (!navigator.onLine) throw new Error('offline');
    const r = await limsApi.enterResult(t.id, raw, unit, key);
    calc.value = { taskId: t.id, label: `${t.sampleCode} · ${t.itemName}（${unit}）`, display: r.calc.display, judge: r.judge, steps: r.calc.steps };
    if (task.value?.id === t.id) task.value = { ...t, status: r.status, result: r.calc.display, judge: r.judge };
    // 已录入的不再是"待录入"，从手机列表里摘掉；总数同步减一，不留在页面上装样子
    if (mTasks.value.some((x) => x.id === t.id)) {
      mTasks.value = mTasks.value.filter((x) => x.id !== t.id);
      mTotal.value = Math.max(0, mTotal.value - 1);
      mOffset.value = Math.max(0, mOffset.value - 1);
      mHasMore.value = mTasks.value.length < mTotal.value;
    }
    showToast(`已保存 ${r.calc.display} · ${r.judge === 'pass' ? '合格' : r.judge === 'fail' ? '不合格' : '—'}`);
    void focusNextTask(t.id);
    await loadHome(true);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === 'offline' || !navigator.onLine || msg.includes('Failed to fetch')) {
      queue.value = [...queue.value, { key, kind: 'result', label: `${t.sampleCode} ${t.itemName} = ${raw}`, at: new Date().toISOString(), taskId: t.id, unit: t.unit, body }];
      saveQueue(queue.value);
      showToast('没网，结果已存本地，联网后自动补传', 'warn');
      draftClear(t.id);
    } else showToast(msg, 'bad');
  } finally { savingId.value = ''; }
}
function draftClear(id: string) { delete drafts.value[id]; }

/* ── 离线队列 ─────────────────────────────────────────────── */
async function doFlush(silent = false) {
  if (!queue.value.length) { if (!silent) showToast('队列是空的'); return undefined; }
  if (!navigator.onLine) { if (!silent) showToast('现在还是没网，等有信号再补', 'warn'); return undefined; }
  flushing.value = true;
  try {
    const r = await flushQueue((list) => { queue.value = list; });
    if (!silent) {
      if (r.conflict) showToast(`补传 ${r.sent} 条，${r.conflict} 条内容和第一次不一致，需人工核对`, 'bad');
      else if (r.left) showToast(`补传 ${r.sent} 条，还剩 ${r.left} 条没传上去`, 'warn');
      else showToast(`补传完成，共 ${r.sent} 条`);
    }
    if (r.sent) await loadHome(true);
    return r;
  } finally { flushing.value = false; }
}
function dropOp(op: QueuedOp) {
  if (!window.confirm(`丢弃「${op.label}」？丢弃后这条记录不会再上传。`)) return;
  queue.value = queue.value.filter((x) => x.key !== op.key);
  saveQueue(queue.value);
}

/* ── 现场委托（采样登记）─────────────────────────────────── */
async function createFieldEntrust() {
  if (!form.value.client.trim()) return showToast('客户名称必填', 'warn');
  if (!form.value.categoryId) return showToast('先选样品类别', 'warn');
  if (!form.value.itemIds.length) return showToast('至少选一个检测项目', 'warn');
  creating.value = true;
  try {
    const r = await limsApi.createEntrust({
      client: form.value.client.trim(),
      contractNo: form.value.contractNo.trim() || undefined,
      bizType: 'sampling',
      categoryId: form.value.categoryId,
      sampleCount: Number(form.value.count) || 1,
      itemIds: form.value.itemIds,
      note: form.value.note.trim() || undefined,
    });
    showToast(`${r.no} 已建单，请在后台完成委托评审后扫码采样`);
    form.value.client = '';
    form.value.contractNo = '';
    form.value.itemIds = [];
    form.value.count = 1;
    form.value.note = '';
    await Promise.all([loadSampled(), loadHome(true)]);
    tab.value = 'reg';
  } catch (e) {
    showToast(e instanceof Error ? e.message : '建单失败', 'bad');
  } finally { creating.value = false; }
}

/* ── 生命周期 ─────────────────────────────────────────────── */
async function onOnline() {
  online.value = true;
  const pending = queue.value.length;
  if (!pending) { showToast('网络已恢复'); return; }
  showToast('网络恢复，开始补传');
  const r = await doFlush(true);
  if (r?.sent) showToast(`网络恢复，已补传 ${r.sent} 条${r.left ? `，还剩 ${r.left} 条` : ''}`);
  void flushEnvQueue();
}
function onOffline() { online.value = false; showToast('已断网，写操作会先存本地', 'warn'); }
/** 从微信/相机切回来时立刻补一次，别让现场盯着 60s 的定时器 */
function onVisible() {
  if (document.hidden || !online.value) return;
  void loadJobs(true);
}

onMounted(() => {
  installed.value = window.matchMedia('(display-mode: standalone)').matches
    || (navigator as unknown as { standalone?: boolean }).standalone === true;
  window.addEventListener('beforeinstallprompt', onBeforeInstall);
  document.addEventListener('visibilitychange', onVisible);
  // 派工是"别人给你派活"，不轮询就只能等用户自己点进待办；60s 一次、断网时跳过。
  // 不按 document.hidden 停表：部分手机 WebView / PWA 会误报 hidden，停表就等于收不到派工
  jobTimer = window.setInterval(() => { if (online.value) void loadJobs(true); }, 60000);
  readCache();
  void loadHome();
  void loadSampled();
  void loadJobs();
  void loadMe();
  void refreshGps(true);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  window.addEventListener('resize', resizeTodoChart);
  if (navigator.onLine && queue.value.length) void doFlush(true);
  watch(tab, (t) => {
    if (t === 'reg') { void loadSampled(); void loadMeta(); }
    if (t === 'more') { void loadAudit(); void loadSampled(); void loadEnvPoints(); }
    if (t === 'test') { normalizeStatus(); void loadMobileTasks(true); }
    if (t === 'test' || t === 'todo') void loadHome(true);
    if (t === 'todo' || t === 'home') void loadJobs();
  }, { immediate: true });
  watch(testRows, (rows) => {
    for (const r of rows) if (drafts.value[r.id] === undefined) drafts.value[r.id] = r.result ? String(r.result) : '';
  }, { immediate: true });
});
onBeforeUnmount(() => {
  window.removeEventListener('resize', resizeTodoChart);
  todoChart?.dispose();
  todoChart = null;
  window.clearInterval(jobTimer);
  document.removeEventListener('visibilitychange', onVisible);
  window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  window.removeEventListener('online', onOnline);
  window.removeEventListener('offline', onOffline);
  stopScan();
  window.clearTimeout(toastTimer);
});

watch([home, tab], async () => {
  await nextTick();
  renderTodoChart();
}, { deep: true });

async function logout() {
  try { await fetch('/api/auth/logout', { method: 'POST' }); } catch { /* 仍然跳登录 */ }
  router.push({ path: '/lims/login', query: { next: '/lims/m' } });
}

const statusText: Record<string, string> = {
  sampled: '待接样', received: '已接样', stored: '在库', outbound: '已出库', completed: '已完成',
  cancelled: '已取消', destroyed: '已销毁',
};
const condText: Record<string, string> = {
  normal: '正常/常温', cold: '冷藏', frozen: '冷冻', damaged: '包装破损',
  leak: '泄漏', insufficient: '样品量不足', label_missing: '标签缺失',
};
const taskStatus: Record<string, string> = { pending: '待录入', entered: '待校核', crossed: '待审核', reviewed: '待批准', approved: '已批准' };
// 审计动作翻成人话：现场看着 "task.result" 不知道发生了啥
const actionText: Record<string, string> = {
  'entrust.create': '新建委托', 'sample.collect': '采样留痕', 'sample.receive': '接样入库',
  'sample.status': '样品流转', 'task.result': '录入结果', 'task.sign': '任务签名',
  'report.create': '生成报告', 'report.sign': '报告签发', 'report.void': '报告作废',
  'qc.create': '质控录入', 'attach.create': '上传原始记录', 'attach.verify': '原始记录复核',
  'sign.profile.save': '保存签名档案', 'sign.profile.delete': '删除签名档案', 'audit.verify': '审计校验',
  'job.dispatch': '派出派工', 'job.accept': '现场接单', 'job.reject': '现场拒单',
  'job.done': '现场报完成', 'job.cancel': '撤回派工',
};
</script>

<template>
  <div class="lm">
    <!-- 顶栏：现场第一眼要知道"我在哪个实验室、定位有没有" -->
    <header class="lm-hd">
      <button class="lm-hd__menu" type="button" aria-label="菜单" @click="drawer = true">
        <svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
      </button>
      <div class="lm-hd__title">
        <span class="lm-hd__kicker">LIMS · 现场端</span>
        <strong>{{ ['总览', '待办', '样品登记', '检测录入', '更多'][TABS.findIndex(t => t.key === tab)] }}</strong>
      </div>
      <button class="lm-hd__gps" type="button" :class="{ 'is-bad': !gps }" @click="refreshGps()">
        <span class="dot" />{{ gpsBusy ? '定位中' : gps ? `${gps.acc ? gps.acc + 'm' : 'GPS'}` : '无定位' }}
      </button>
    </header>

    <div v-if="!online || cachedAt" class="lm-net">
      <span>{{ online ? '在线' : '离线' }}</span>
      <span v-if="cachedText">{{ cachedText }}</span>
      <span v-if="queue.length">待补传 {{ queue.length }} 条</span>
    </div>

    <main class="lm-main">
      <!-- 总览 -->
      <section v-if="tab === 'home'" class="lm-sec">
        <div class="lm-cockpit">
          <div class="lm-cockpit__hd">
            <div>
              <p class="lm-cockpit__eyebrow">质量驾驶舱</p>
              <h2>{{ kpi ? (kpi.pendingReceive + kpi.pendingEnter + kpi.pendingCross + kpi.pendingReview + kpi.pendingApprove) : 0 }} 项待你动手</h2>
            </div>
            <button class="lm-mini" type="button" :disabled="loading" @click="loadHome()">{{ loading ? '刷新中' : '刷新' }}</button>
          </div>
          <div class="lm-grid">
            <button class="lm-tile" type="button" @click="tab = 'reg'">
              <span class="lm-tile__n">{{ kpi?.pendingReceive ?? 0 }}</span>
              <span class="lm-tile__l">待接样</span>
              <span class="lm-tile__h">现场采的样品还没进实验室</span>
            </button>
            <button class="lm-tile" type="button" @click="tab = 'test'">
              <span class="lm-tile__n">{{ kpi?.pendingEnter ?? 0 }}</span>
              <span class="lm-tile__l">待录入</span>
              <span class="lm-tile__h">已接样，等填结果</span>
            </button>
            <button class="lm-tile" type="button" @click="tab = 'todo'">
              <span class="lm-tile__n">{{ (kpi?.pendingCross ?? 0) + (kpi?.pendingReview ?? 0) + (kpi?.pendingApprove ?? 0) }}</span>
              <span class="lm-tile__l">待签字</span>
              <span class="lm-tile__h">校核 / 审核 / 批准</span>
            </button>
            <button class="lm-tile" type="button" @click="tab = 'more'">
              <span class="lm-tile__n" :class="{ 'is-bad': (kpi?.qcFail ?? 0) > 0 }">{{ kpi?.qcFail ?? 0 }}</span>
              <span class="lm-tile__l">质控异常</span>
              <span class="lm-tile__h">异常需复测，报告会被拦</span>
            </button>
          </div>
        </div>

        <div class="lm-card lm-card--chart" v-if="home?.todos?.length">
          <div class="lm-card__hd">
            <h3>待办分布</h3>
            <span class="lm-muted">按当前账号统计</span>
          </div>
          <div ref="todoChartEl" class="lm-chart" aria-label="待办分布图表" />
        </div>

        <div class="lm-card">
          <div class="lm-card__hd">
            <h3>样品生命线</h3>
            <span class="lm-muted">从采样到出结果</span>
          </div>
          <div class="lm-life">
            <div v-for="(s, i) in home?.lifecycle ?? []" :key="s.key" class="lm-life__cell">
              <span class="lm-life__n">{{ s.count }}</span>
              <span class="lm-life__l">{{ s.label }}</span>
              <i v-if="i < (home?.lifecycle?.length ?? 0) - 1" class="lm-life__bar" />
            </div>
          </div>
          <p class="lm-tip">待接样列表包含尚未采样的委托。先完成评审和采样登记，再由实验室确认接样。</p>
        </div>

        <div class="lm-card">
          <div class="lm-card__hd">
            <h3>我的待办</h3>
            <button class="lm-link" type="button" @click="tab = 'todo'">全部</button>
          </div>
          <div v-for="g in home?.todos ?? []" :key="g.key" class="lm-row" @click="tab = 'todo'">
            <span class="lm-badge">{{ g.label }}</span>
            <strong class="lm-row__main">{{ g.count }} 条</strong>
            <span class="lm-row__meta">{{ g.rows[0]?.itemName ?? '—' }}<template v-if="g.rows[0]"> · {{ g.rows[0].sampleCode }}</template></span>
            <svg class="lm-chev" viewBox="0 0 24 24" width="16" height="16"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
          </div>
          <p v-if="!(home?.todos?.length)" class="lm-empty">没有派给你的待办（或账号没有对应权限）</p>
        </div>

        <div class="lm-card">
          <div class="lm-card__hd"><h3>最近报告</h3><span class="lm-muted">今日出 {{ kpi?.reportsToday ?? 0 }} 份</span></div>
          <div v-for="r in home?.reports ?? []" :key="r.id" class="lm-report">
            <div>
              <strong>{{ r.no }}</strong>
              <p class="lm-muted">{{ r.client }}</p>
            </div>
            <span class="lm-chip" :class="r.status">{{ r.status === 'approved' ? '已签发' : '流转中' }}</span>
          </div>
        </div>

        <p v-if="errMsg" class="lm-err">{{ errMsg }}</p>
      </section>

      <!-- 待办 -->
      <section v-else-if="tab === 'todo'" class="lm-sec">
        <!-- 现场派工：只在手机上有，因为接单是现场动作 -->
        <div class="lm-card lm-card--job" v-if="jobs.length || jobsLoading">
          <div class="lm-card__hd">
            <h3>现场派工 <span class="lm-muted" v-if="jobs.length">· {{ jobs.length }} 张</span></h3>
            <span class="lm-muted">{{ jobsLoading ? '同步中…' : (gps ? geoText(gps) : '未取定位') }}</span>
          </div>

          <div v-for="j in jobs" :key="j.id" class="lm-job" :class="{ 'is-accepted': j.status === 'accepted' }">
            <div class="lm-job__top">
              <strong>{{ j.entrustNo }}</strong>
              <span class="lm-chip" :class="j.status === 'accepted' ? 'received' : j.status === 'done' ? 'approved' : 'sampled'">
                {{ j.status === 'accepted' ? '已接单' : j.status === 'done' ? '已完成' : '待接单' }}
              </span>
              <span v-if="j.priority === 'urgent'" class="lm-chip sm" style="background:#fef2f2;color:#b91c1c">加急</span>
            </div>
            <p class="lm-task__sub">{{ j.client }} · {{ j.sampleCount }} 个样品</p>
            <p class="lm-task__sub">
              <template v-if="j.plannedAt">计划 {{ j.plannedAt }}</template>
              <template v-else>未定到场时间</template>
              <template v-if="j.dueAt"> · 委托到期 {{ fmt(j.dueAt) }}</template>
            </p>
            <p class="lm-task__sub" v-if="j.addr">地址 {{ j.addr }}</p>
            <p class="lm-task__sub lm-job__req" v-if="j.requirement">{{ j.requirement }}</p>
            <p class="lm-task__sub" v-if="j.acceptedAt">接单 {{ j.acceptedAt }}<template v-if="j.acceptLat !== null"> · {{ j.acceptLat?.toFixed(4) }},{{ j.acceptLng?.toFixed(4) }}</template></p>
            <p class="lm-task__sub" v-if="j.doneAt">完成 {{ j.doneAt }}<template v-if="j.doneNote"> · {{ j.doneNote }}</template></p>

            <div class="lm-job__ops">
              <template v-if="j.status === 'dispatched'">
                <button class="lm-btn" type="button" :disabled="jobBusy === j.id" @click="acceptJob(j)">
                  {{ jobBusy === j.id ? '处理中…' : '接单' }}
                </button>
                <button class="lm-btn lm-btn--ghost danger" type="button" :disabled="jobBusy === j.id" @click="openReject(j)">拒单</button>
                <button class="lm-btn lm-btn--ghost" type="button" @click="jobNav(j)">看地址</button>
              </template>
              <template v-else-if="j.status === 'accepted'">
                <button class="lm-btn" type="button" :disabled="jobBusy === j.id" @click="openDone(j)">
                  {{ jobBusy === j.id ? '处理中…' : '报完成' }}
                </button>
                <button class="lm-btn lm-btn--ghost" type="button" @click="jobNav(j)">看地址</button>
              </template>
              <template v-else>
                <button class="lm-btn lm-btn--ghost" type="button" @click="tab = 'reg'">去登记采样 →</button>
              </template>
            </div>

            <div v-if="jobRejectId === j.id" class="lm-job__sheet">
              <input v-model="jobRejectText" class="lm-input" placeholder="拒单原因（至少 4 个字），调度要据此改派" />
              <div class="lm-job__ops">
                <button class="lm-btn lm-btn--ghost danger" type="button" @click="submitReject">确认拒单</button>
                <button class="lm-btn lm-btn--ghost" type="button" @click="jobRejectId = ''">取消</button>
              </div>
            </div>
            <div v-if="jobDoneId === j.id" class="lm-job__sheet">
              <input v-model="jobDoneText" class="lm-input" placeholder="现场备注（可空）：采了几瓶、谁见证" />
              <div class="lm-job__ops">
                <button class="lm-btn" type="button" @click="submitDone">确认报完成</button>
                <button class="lm-btn lm-btn--ghost" type="button" @click="jobDoneId = ''">取消</button>
              </div>
            </div>
          </div>
        </div>

        <div v-for="g in home?.todos ?? []" :key="g.key" class="lm-card">
          <div class="lm-card__hd"><h3>{{ g.label }}</h3><span class="lm-muted">{{ g.count }} 条</span></div>
          <div v-for="t in g.rows" :key="t.id" class="lm-task" @click="openTask(t)">
            <div class="lm-task__top">
              <strong>{{ t.sampleCode }} · {{ t.itemName }}</strong>
              <span class="lm-chip" :class="t.status">{{ taskStatus[t.status] ?? t.status }}</span>
            </div>
            <p class="lm-task__sub">{{ t.entrustNo }} · {{ t.client }}</p>
            <p class="lm-task__sub">
              结果 <b>{{ t.result ?? '—' }}</b> {{ t.unit }}
              <template v-if="t.judge"> · <span :class="t.judge === 'pass' ? 'ok' : 'bad'">{{ t.judge === 'pass' ? '合格' : '不合格' }}</span></template>
              <template v-if="t.dueAt"> · 交期 {{ fmt(t.dueAt) }}</template>
            </p>
          </div>
          <p v-if="!g.rows.length" class="lm-empty">没有待{{ g.label.slice(1) }}的任务</p>
        </div>
        <p v-if="!(home?.todos?.length)" class="lm-empty">当前账号没有可操作的待办</p>
      </section>

      <!-- 登记 -->
      <section v-else-if="tab === 'reg'" class="lm-sec">
        <div class="lm-scan">
          <button class="lm-scan__btn" type="button" @click="startScan">
            <svg viewBox="0 0 24 24" width="34" height="34"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" /></svg>
            <span>扫样品码接样</span>
          </button>
          <p class="lm-scan__hint">扫的是样品标签上的二维码（YP 开头），扫完直接进接样页</p>
          <div class="lm-input-row">
            <input v-model="manualCode" class="lm-input" placeholder="或手输样品码 / 委托单号" @keyup.enter="doScan()" />
            <button class="lm-btn" type="button" :disabled="busy" @click="doScan()">查询</button>
          </div>
          <p v-if="cameraErr" class="lm-err">{{ cameraErr }}</p>
        </div>

        <div class="lm-card">
          <div class="lm-card__hd"><h3>待接样</h3><span class="lm-muted">{{ sampled.length }} 件</span></div>
          <div v-for="s in sampled" :key="s.id" class="lm-row" @click="doScan(s.code)">
            <span class="lm-badge warn">待接</span>
            <strong class="lm-row__main">{{ s.code }}</strong>
            <span class="lm-row__meta">{{ s.client }} · {{ s.taskCount }} 项</span>
            <svg class="lm-chev" viewBox="0 0 24 24" width="16" height="16"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
          </div>
          <p v-if="!sampled.length" class="lm-empty">没有待接样样品</p>
        </div>

        <div class="lm-card">
          <div class="lm-card__hd"><h3>现场采样委托</h3><span class="lm-muted">评审后登记采样</span></div>
          <label class="lm-field"><span>客户 / 点位</span><input v-model="form.client" class="lm-input" placeholder="如：北京城市排水集团 来广营排放口" /></label>
          <label class="lm-field"><span>合同号（可空）</span><input v-model="form.contractNo" class="lm-input" placeholder="HT-2026-xxxx" /></label>
          <label class="lm-field"><span>样品类别</span>
            <select v-model="form.categoryId" class="lm-input">
              <option value="">请选择</option>
              <option v-for="c in meta?.categories ?? []" :key="c.id" :value="c.id">{{ c.name }}</option>
            </select>
          </label>
          <div class="lm-field">
            <span>检测项目</span>
            <div class="lm-choices">
              <button v-for="i in itemsOfCat" :key="i.id" type="button" class="lm-choice"
                :class="{ 'is-on': form.itemIds.includes(i.id) }"
                @click="form.itemIds = form.itemIds.includes(i.id) ? form.itemIds.filter(x => x !== i.id) : [...form.itemIds, i.id]">
                {{ i.name }}<em>{{ i.unit }}</em>
              </button>
              <p v-if="!itemsOfCat.length" class="lm-muted">先选样品类别</p>
            </div>
          </div>
          <div class="lm-field-row">
            <label class="lm-field"><span>样品数</span><input v-model.number="form.count" type="number" min="1" max="20" class="lm-input" /></label>
            <label class="lm-field"><span>采样地点备注</span><input v-model="form.note" class="lm-input" placeholder="排放口 / 池号" /></label>
          </div>
          <p class="lm-tip">建单只保存委托信息。评审通过后，扫码登记实际采样地点和时间。</p>
          <button class="lm-btn lm-btn--block" type="button" :disabled="creating" @click="createFieldEntrust">
            {{ creating ? '提交中…' : '创建待评审委托' }}
          </button>
        </div>
      </section>

      <!-- 检测录入 -->
      <section v-else-if="tab === 'test'" class="lm-sec">
        <div class="lm-card">
          <div class="lm-card__hd">
            <h3>{{ mStatus === 'pending' ? '待录入结果' : `${activeStep.label}任务` }}</h3>
            <span class="lm-muted">{{ mTotal }} 条<template v-if="mTasks.length < mTotal"> · 已显示 {{ mTasks.length }}</template></span>
          </div>
          <div v-if="statusTabs.length > 1" class="lm-status-row">
            <button v-for="s in statusTabs" :key="s.key" type="button" class="lm-status-chip" :class="{ on: mStatus === s.key }"
              @click="mStatus = s.key; loadMobileTasks(true)">{{ s.label }}</button>
          </div>
          <div class="lm-search">
            <input v-model="mKeyword" class="lm-input" placeholder="搜样品编号 / 单号 / 客户 / 项目" enterkeyhint="search" @keyup.enter="loadMobileTasks(true)" />
            <button class="lm-link" type="button" @click="loadMobileTasks(true)">搜</button>
          </div>
          <p v-if="mStatus === 'pending'" class="lm-tip">只填数值，修约、检出限、判定由服务端算；单位选错会被拦（量纲不会硬转）。断网先存本地。</p>
          <p v-else class="lm-tip">{{ activeStep.label }}要输本人登录密码，签完这一步就把结果锁住（同一个人不能连签两步）。</p>
          <div v-if="calc" class="lm-calc lm-calc--top">
            <strong>{{ calc.label }} → {{ calc.display }} · {{ calc.judge === 'pass' ? '合格' : calc.judge === 'fail' ? '不合格' : '不判定' }}</strong>
            <p v-for="(s, i) in calc.steps" :key="i">{{ i + 1 }}. {{ s }}</p>
          </div>
          <div v-for="(t, i) in mTasks" :key="t.id" class="lm-test">
            <div class="lm-test__hd">
              <strong>{{ t.sampleCode }} · {{ t.itemName }}</strong>
              <span class="lm-chip">{{ t.limitOp }} {{ t.limitValue }} {{ t.unit }}</span>
            </div>
            <p class="lm-task__sub">{{ t.entrustNo }} · {{ t.client }}<template v-if="t.dueAt"> · 交期 {{ fmt(t.dueAt) }}</template></p>
            <div v-if="t.status === 'pending'" class="lm-input-row">
              <input v-model="drafts[t.id]" :data-mtid="t.id" class="lm-input lm-input--num" inputmode="decimal"
                :placeholder="`填结果值（${unitPick[t.id] || t.unit}）`" @focus="ensureUnit(t)" />
              <select v-if="t.unitOptions && t.unitOptions.length > 1" v-model="unitPick[t.id]" class="lm-unit" @focus="ensureUnit(t)">
                <option v-for="u in t.unitOptions" :key="u" :value="u">{{ u }}</option>
              </select>
              <button class="lm-btn" type="button" :disabled="savingId === t.id" @click="saveResult(t, unitPick[t.id])">
                {{ savingId === t.id ? '保存中' : '保存' }}
              </button>
            </div>
            <div v-else class="lm-sign-row">
              <div class="lm-sign-val">
                <b>{{ t.result ?? '—' }}</b>
                <span class="lm-chip sm" :class="t.judge === 'fail' ? 'is-bad' : t.judge === 'pass' ? 'is-ok' : ''">
                  {{ t.judge === 'pass' ? '合格' : t.judge === 'fail' ? '不合格' : '不判定' }}
                </span>
              </div>
              <button class="lm-btn" type="button" @click="openMobileSign(t)">{{ actionOf(t) }}</button>
            </div>
            <p v-if="t.status !== 'pending' && t.lastSigner" class="lm-tip lm-tip--mini">
              上一步{{ stepLabel(t.lastStep) }}：{{ t.lastSigner }} 签 · 四眼原则，需换人
            </p>
            <p v-if="i === 0 && mStatus === 'pending' && mTasks.length > 1" class="lm-tip lm-tip--mini">存完自动跳到下一条，接着敲就行</p>
          </div>
          <button v-if="mHasMore" class="lm-btn lm-btn--block lm-btn--ghost" type="button" :disabled="mLoading" @click="loadMoreTasks">
            {{ mLoading ? '加载中…' : `加载更多（还有 ${mTotal - mTasks.length} 条）` }}
          </button>
          <p v-if="!mTasks.length" class="lm-empty">
            {{ mKeyword ? `这个关键词没搜到${activeStep.label}任务`
              : mStatus === 'pending' ? '没有待录入任务（样品要先接样）' : `没有${activeStep.label}任务，可以歇一口` }}
          </p>
        </div>
        <div v-if="queue.length" class="lm-card">
          <div class="lm-card__hd"><h3>待补传</h3><span class="lm-muted">{{ queue.length }} 条</span></div>
          <div v-for="op in queue" :key="op.key" class="lm-row">
            <span class="lm-badge warn">{{ op.kind === 'result' ? '结果' : op.kind === 'receive' ? '接样' : '采样' }}</span>
            <strong class="lm-row__main">{{ op.label }}</strong>
            <span class="lm-row__meta">{{ fmt(op.at) }}</span>
          </div>
          <button class="lm-btn lm-btn--block" type="button" :disabled="flushing" @click="doFlush()">{{ flushing ? '补传中…' : '立即补传' }}</button>
        </div>

        <!-- 签名确认页：先看清这条是什么，再输密码 -->
        <div v-if="signBox.open" class="lm-mask" @click="closeMobileSign" />
        <div v-if="signBox.open && signBox.task" class="lm-sheet">
          <div class="lm-sheet__bar" />
          <div class="lm-sheet__hd">
            <div>
              <strong>{{ signBox.title }}签名</strong>
              <p class="lm-muted">{{ signBox.task.sampleCode }} · {{ signBox.task.itemName }}</p>
            </div>
            <span class="lm-chip" :class="signBox.task.judge === 'fail' ? 'is-bad' : 'is-ok'">
              {{ signBox.task.judge === 'pass' ? '合格' : signBox.task.judge === 'fail' ? '不合格' : '不判定' }}
            </span>
          </div>
          <div class="lm-kv">
            <div><span>任务单</span><b>{{ signBox.task.entrustNo }}</b></div>
            <div><span>委托单位</span><b>{{ signBox.task.client }}</b></div>
            <div><span>结果</span><b>{{ signBox.task.result ?? '—' }} {{ signBox.task.unit }}</b></div>
            <div><span>限值</span><b>{{ signBox.task.limitOp }} {{ signBox.task.limitValue }} {{ signBox.task.unit }}</b></div>
            <div v-if="signBox.task.lastSigner"><span>上一步</span><b>{{ stepLabel(signBox.task.lastStep) }} · {{ signBox.task.lastSigner }}</b></div>
          </div>
          <label class="lm-field"><span>本人登录密码</span>
            <input v-model="signBox.pwd" class="lm-input" type="password" autocomplete="current-password"
              placeholder="签谁的名，输谁的密码" @keyup.enter="confirmMobileSign" />
          </label>
          <p v-if="signBox.err" class="lm-tip is-bad">{{ signBox.err }}</p>
          <p class="lm-tip">签完这一步结果就锁死，改要重新走流程；审计链会记签名人、时间、哈希。</p>
          <div class="lm-actions">
            <button class="lm-btn lm-btn--ghost" type="button" @click="closeMobileSign">取消</button>
            <button class="lm-btn" type="button" :disabled="signBox.busy" @click="confirmMobileSign">
              {{ signBox.busy ? '签名中…' : `确认${signBox.title}并签名` }}
            </button>
          </div>
        </div>
      </section>

      <!-- 更多 -->
      <section v-else class="lm-sec">
        <div class="lm-card">
          <div class="lm-card__hd"><h3>现场环控</h3><span class="lm-muted">{{ envQueue.length ? `待补传 ${envQueue.length}` : '温湿度 · 超标即报警' }}</span></div>
          <select v-model="envPick" class="lm-input">
            <option value="">选监测点</option>
            <option v-for="p in envPoints" :key="p.id" :value="p.id">{{ p.name }}（{{ p.tempMin }}~{{ p.tempMax }}℃）</option>
          </select>
          <div class="lm-input-row">
            <input v-model="envTemp" class="lm-input lm-input--num" inputmode="decimal" placeholder="温度 ℃" />
            <input v-model="envHum" class="lm-input lm-input--num" inputmode="decimal" placeholder="湿度 %RH" />
          </div>
          <div class="lm-input-row">
            <input v-model="envPress" class="lm-input lm-input--num" inputmode="decimal" placeholder="气压 kPa（可空）" />
            <button class="lm-btn" type="button" :disabled="envBusy" @click="submitEnv">{{ envBusy ? '提交中' : '记录' }}</button>
          </div>
          <input v-model="envNote" class="lm-input" placeholder="备注：如空调故障已报修" />
          <p v-if="envLast" class="lm-tip" :class="envLast.verdict === 'fail' ? 'is-bad' : 'is-ok'">上次记录：{{ envLast.text }}</p>
          <p class="lm-tip">读数证明"这批样的检测条件成立"；出报告时当天环境会一起冻结进快照。断网先存本地，联网补传。</p>
        </div>

        <div v-if="!installed" class="lm-card">
          <div class="lm-card__hd"><h3>装到手机桌面</h3><span class="lm-muted">像 App 一样用</span></div>
          <p class="lm-tip">装完是全屏、无地址栏，断网也能打开；扫码、拍照、补传都在本地完成。</p>
          <button class="lm-btn lm-btn--block" type="button" @click="installApp">安装到桌面</button>
        </div>

        <div class="lm-card">
          <div class="lm-card__hd"><h3>样品二维码</h3><span class="lm-muted">打印贴标签</span></div>
          <select v-model="qrTarget" class="lm-input">
            <option value="">选一个样品</option>
            <option v-for="s in recent" :key="s.id" :value="s.id">{{ s.code }} · {{ s.client }}</option>
          </select>
          <button class="lm-btn lm-btn--block" type="button" :disabled="!qrTarget" @click="qrFor(qrTarget)">生成二维码</button>
          <div v-if="qrSvg" class="lm-qr">
            <div class="lm-qr__img" v-html="qrSvg" />
            <strong>{{ qrCode }}</strong>
            <p class="lm-muted">用手机相机扫这个码，等于在系统里输入样品编号</p>
          </div>
        </div>

        <div class="lm-card">
          <div class="lm-card__hd"><h3>离线队列</h3><span class="lm-muted">{{ queue.length }} 条待传</span></div>
          <div v-for="op in queue" :key="op.key" class="lm-row">
            <span class="lm-badge warn">{{ op.kind }}</span>
            <strong class="lm-row__main">{{ op.label }}</strong>
            <button class="lm-link danger" type="button" @click="dropOp(op)">丢弃</button>
          </div>
          <p v-if="!queue.length" class="lm-empty">队列是空的，说明现场数据都已落库</p>
          <button class="lm-btn lm-btn--block" type="button" :disabled="flushing" @click="doFlush()">{{ flushing ? '补传中…' : '立即补传' }}</button>
        </div>

        <div class="lm-card">
          <div class="lm-card__hd"><h3>操作留痕</h3><span class="lm-muted">最近 20 条</span></div>
          <div v-for="(a, i) in auditRows" :key="a.id ?? i" class="lm-audit">
            <span class="lm-audit__a">{{ actionText[a.action] ?? a.action }}</span>
            <span class="lm-audit__who">{{ a.actor }}</span>
            <span class="lm-audit__t">{{ fmt(a.createdAt) }}</span>
          </div>
          <p v-if="!auditRows.length" class="lm-empty">暂无（离线时不加载）</p>
        </div>

        <div class="lm-card">
          <div class="lm-card__hd"><h3>账号</h3></div>
          <div class="lm-row"><strong class="lm-row__main">{{ me?.name ?? '—' }}</strong><span class="lm-row__meta">{{ me?.account ?? '' }}</span></div>
          <p class="lm-tip">手机端只做采样、接样、录结果。报告签发、质控、审计校验请在电脑后台完成。</p>
          <div class="lm-actions">
            <button class="lm-btn lm-btn--ghost" type="button" @click="openDesktop">打开电脑后台</button>
            <button class="lm-btn lm-btn--ghost danger" type="button" @click="logout">退出登录</button>
          </div>
        </div>
      </section>
    </main>

    <!-- 底部 tab -->
    <nav class="lm-tabs">
      <button v-for="t in TABS" :key="t.key" type="button" class="lm-tab" :class="{ 'is-on': tab === t.key }" @click="tab = t.key">
        <svg viewBox="0 0 24 24" width="22" height="22"><path :d="t.d" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" :stroke-linejoin="t.key === 'more' ? 'round' : undefined" /></svg>
        <span>{{ t.label }}</span>
        <i v-if="t.key === 'todo' && jobPending" class="lm-tab__badge">{{ jobPending }}</i>
        <i v-if="t.key === 'test' && queue.length" class="lm-tab__dot" />
      </button>
    </nav>

    <!-- 侧边抽屉：已开通的能点，规划中的标灰不装作有 -->
    <div v-if="drawer" class="lm-mask" @click="drawer = false" />
    <aside class="lm-drawer" :class="{ 'is-open': drawer }">
      <div class="lm-drawer__hd">
        <p class="lm-muted">检测实验室</p>
        <strong>{{ me?.name ?? '实验室账号' }}</strong>
        <span class="lm-muted">北京 · 水质检测中心</span>
      </div>
      <div class="lm-drawer__group">
        <p class="lm-drawer__label">现场作业</p>
        <button type="button" @click="tab = 'home'; drawer = false">总览</button>
        <button type="button" @click="tab = 'todo'; drawer = false">我的待办</button>
        <button type="button" @click="tab = 'reg'; drawer = false">扫码接样 / 采样登记</button>
        <button type="button" @click="tab = 'test'; drawer = false">检测录入</button>
      </div>
      <div class="lm-drawer__group">
        <p class="lm-drawer__label">质量与数据</p>
        <button type="button" @click="openDesktop()">报告与签发</button>
        <button type="button" @click="openDesktop()">质控与审计</button>
        <button type="button" class="is-soon">仪器数据导入 <em>规划中</em></button>
      </div>
      <div class="lm-drawer__group">
        <p class="lm-drawer__label">资源</p>
        <button type="button" class="is-soon">人员管理 <em>规划中</em></button>
        <button type="button" class="is-soon">试剂耗材 <em>规划中</em></button>
        <button type="button" class="is-soon">设备与校准 <em>规划中</em></button>
        <button type="button" class="is-soon">安全管理 <em>规划中</em></button>
      </div>
    </aside>

    <!-- 样品卡 / 接样 -->
    <div v-if="sheet" class="lm-mask" @click="sheet = false" />
    <div v-if="sheet && sample" class="lm-sheet">
      <div class="lm-sheet__bar" />
      <div class="lm-sheet__hd">
        <div>
          <strong>{{ sample.code }}</strong>
          <p class="lm-muted">{{ sample.name }} · {{ sample.categoryName ?? '—' }}</p>
        </div>
        <span class="lm-chip" :class="sample.status">{{ statusText[sample.status] ?? sample.status }}</span>
      </div>

      <p class="lm-sheet__sub">{{ sample.entrust.no }} · {{ sample.entrust.client }}</p>

      <div class="lm-kv">
        <div><span>采样</span><b>{{ fmt(sample.collectedAt) }}</b></div>
        <div><span>采样人</span><b>{{ sample.collectedBy ?? '—' }}</b></div>
        <div><span>采样定位</span><b>{{ sample.collectedLat != null && sample.collectedLng != null ? `${sample.collectedLat}, ${sample.collectedLng}` : '未记录' }}</b></div>
        <div><span>采样地点</span><b>{{ sample.collectedAddr ?? '—' }}</b></div>
        <div><span>接样</span><b>{{ fmt(sample.receivedAt) }}</b></div>
        <div v-if="sample.fieldNote"><span>采样备注</span><b>{{ sample.fieldNote }}</b></div>
        <div v-if="sample.receiveNote"><span>接样备注</span><b>{{ sample.receiveNote }}</b></div>
        <div><span>接样人</span><b>{{ sample.receivedBy ?? '—' }}</b></div>
        <div><span>接样定位</span><b>{{ sample.receivedLat != null && sample.receivedLng != null ? `${sample.receivedLat}, ${sample.receivedLng}` : '未记录' }}</b></div>
        <div><span>外观状态</span><b>{{ condText[sample.cond ?? ''] ?? '—' }}</b></div>
      </div>

      <div v-if="sample.container || sample.amountText || sample.preservation || sample.location || sample.anomaly" class="lm-extra">
        <p v-if="sample.container || sample.amountText"><span>包装数量</span>{{ [sample.container, sample.amountText].filter(Boolean).join(' / ') }}</p>
        <p v-if="sample.preservation"><span>保存条件</span>{{ sample.preservation }}</p>
        <p v-if="sample.location"><span>库位</span>{{ sample.location }}</p>
        <p v-if="sample.anomaly" class="is-bad"><span>异常</span>{{ sample.anomaly }}</p>
      </div>

      <div class="lm-photos">
        <div class="lm-photos__hd">
          <span>现场照片 {{ photos.length ? `${photos.length} 张` : '' }}</span>
          <span class="lm-muted">{{ photoBusy ? '上传中…' : '拍照即算哈希归档' }}</span>
        </div>
        <div class="lm-photos__grid">
          <div v-for="p in photos" :key="p.id" class="lm-photo">
            <img v-if="p.url" :src="p.url" alt="现场照片" />
            <div v-else class="lm-photo__ph">无预览</div>
            <span>{{ p.name }}</span>
            <small>{{ p.sha256.slice(0, 8) }} · {{ Math.round(p.size / 1024) }}KB</small>
          </div>
          <label class="lm-photo-add">
            <input type="file" accept="image/*" capture="environment" hidden @change="onPickPhoto" />
            <span>{{ photoBusy ? '上传中' : '＋ 拍一张' }}</span>
          </label>
        </div>
        <p class="lm-tip">照片挂在样品上，出报告时一并冻进快照；附件只追加，改动会被哈希验出来。</p>
      </div>

      <div class="lm-tasks">
        <p class="lm-tasks__hd">检测项目 {{ sample.tasks.length }} 项</p>
        <div v-for="t in sample.tasks" :key="t.id" class="lm-tasks__row">
          <span>{{ t.itemName }}</span>
          <span class="lm-muted">{{ t.result ?? '—' }} {{ t.unit }}</span>
          <span class="lm-chip sm" :class="t.status">{{ taskStatus[t.status] ?? t.status }}</span>
        </div>
      </div>

      <template v-if="sample.status === 'sampled'">
        <p v-if="sample.reviewStatus !== 'approved'" class="lm-tip">委托尚未通过评审，请先在后台完成评审。</p>
        <p v-else-if="!canPerm('lims:sample:move')" class="lm-tip">当前账号无采样、接样权限。</p>
        <template v-else-if="!sample.collectedAt">
          <label class="lm-field"><span>实际采样地点</span><input v-model="collectionAddr" class="lm-input" placeholder="点位名称或地址" /></label>
          <label class="lm-field"><span>现场备注</span><input v-model="fieldNote" class="lm-input" placeholder="记录现场情况" /></label>
          <button class="lm-btn" type="button" :disabled="busy" @click="doCollect">{{ busy ? '登记中…' : '确认现场采样' }}</button>
        </template>
        <template v-else>
        <label class="lm-field"><span>运输/外观状态</span>
          <select v-model="cond" class="lm-input">
            <option value="normal">包装完好、状态正常</option>
            <option value="cold">冷链运输（冷藏）</option>
            <option value="frozen">冷冻运输</option>
            <option value="damaged">包装破损</option>
            <option value="leak">样品泄漏</option>
            <option value="insufficient">样品量不足</option>
            <option value="label_missing">标签缺失/不清</option>
          </select>
        </label>
        <div class="lm-field-row">
          <label class="lm-field"><span>容器/包装</span>
            <input v-model="receiveContainer" class="lm-input" placeholder="如：500mL棕色瓶" />
          </label>
          <label class="lm-field"><span>数量/规格</span>
            <input v-model="receiveAmount" class="lm-input" placeholder="如：2×500mL" />
          </label>
        </div>
        <label class="lm-field"><span>保存条件</span>
          <input v-model="receivePreservation" class="lm-input" placeholder="如：2–8℃冷藏避光，24h内分析" />
        </label>
        <label class="lm-field"><span>异常说明（可空）</span>
          <input v-model="receiveAnomaly" class="lm-input" placeholder="温度记录缺失、破损、缺量等" />
        </label>
        <label class="lm-field"><span>接样备注（可空）</span><input v-model="receiveNote" class="lm-input" placeholder="如：冰袋运输，到样 4℃" /></label>
        <p class="lm-tip">定位：{{ geoText(gps) }}（{{ gps ? '已取到' : '未取到，坐标留空' }}）</p>
        <div class="lm-actions">

          <button class="lm-btn" type="button" :disabled="busy" @click="doReceive">{{ busy ? '提交中…' : '确认接样入库' }}</button>
        </div>
        </template>
      </template>

      <div class="lm-actions">
        <button class="lm-btn lm-btn--ghost" type="button" @click="showQr">看样品码</button>
        <button class="lm-btn lm-btn--ghost" type="button" @click="sheet = false">关闭</button>
      </div>
      <div v-if="qrSvg" class="lm-qr">
        <div class="lm-qr__img" v-html="qrSvg" />
        <strong>{{ qrCode }}</strong>
      </div>
    </div>

    <!-- 摄像头 -->
    <div v-if="scanning" class="lm-cam">
      <video ref="videoEl" class="lm-cam__video" muted playsinline />
      <div class="lm-cam__frame" />
      <p class="lm-cam__tip">把样品标签上的二维码放进框里</p>
      <button class="lm-btn lm-btn--ghost" type="button" @click="stopScan">取消</button>
    </div>

    <!-- 任务详情（待办里点开） -->
    <div v-if="task" class="lm-mask" @click="task = null" />
    <div v-if="task" class="lm-sheet">
      <div class="lm-sheet__bar" />
      <div class="lm-sheet__hd">
        <div>
          <strong>{{ task.sampleCode }} · {{ task.itemName }}</strong>
          <p class="lm-muted">{{ task.entrustNo }} · {{ task.client }}</p>
        </div>
        <span class="lm-chip" :class="task.status">{{ taskStatus[task.status] ?? task.status }}</span>
      </div>
      <p class="lm-sheet__sub">当前结果 {{ task.result ?? '—' }} {{ task.unit }} · 更新于 {{ fmt(task.updatedAt) }}</p>
      <div class="lm-input-row">
        <input v-model="drafts[task.id]" class="lm-input lm-input--num" inputmode="decimal" placeholder="填结果值" />
        <button class="lm-btn" type="button" :disabled="savingId === task.id" @click="saveResult(task)">{{ savingId === task.id ? '保存中' : '保存' }}</button>
      </div>
      <div v-if="calc" class="lm-calc">
        <strong>{{ calc.display }} · {{ calc.judge === 'pass' ? '合格' : calc.judge === 'fail' ? '不合格' : '不判定' }}</strong>
        <p v-for="(s, i) in calc.steps" :key="i">{{ i + 1 }}. {{ s }}</p>
      </div>
      <div class="lm-actions">
        <button class="lm-btn lm-btn--ghost" type="button" @click="task = null">关闭</button>
      </div>
    </div>

    <transition name="lm-toast">
      <div v-if="toast" class="lm-toast" :class="toast.kind">{{ toast.msg }}</div>
    </transition>
  </div>
</template>

<style scoped>
/* 变量集中在这里，改色只改一处 */
.lm {
  --ink: #0f172a; --ink2: #475569; --ink3: #94a3b8;
  --line: #e6ebf2; --bg: #f2f5f9; --card: #fff;
  --brand: #0d6efd; --brand2: #28c7c7; --ok: #16a34a; --warn: #d97706; --bad: #dc2626;
  min-height: 100dvh; background: var(--bg); color: var(--ink);
  box-sizing: border-box; overflow-x: hidden; overscroll-behavior-y: contain;
  font: 15px/1.55 -apple-system, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
  /* 固定底栏会覆盖最后一张卡，必须把安全区和可点击空间一起留出来 */
  padding-bottom: calc(118px + env(safe-area-inset-bottom));
  -webkit-tap-highlight-color: transparent;
}
.lm-hd {
  position: sticky; top: 0; z-index: 20;
  display: flex; align-items: center; gap: 10px;
  padding: calc(10px + env(safe-area-inset-top)) 14px 12px;
  background: linear-gradient(135deg, #0b2545 0%, #123b6b 60%, #0d6efd 140%);
  color: #fff;
}
.lm-hd__menu, .lm-hd__gps { flex: none; border: 0; background: rgba(255,255,255,.14); color: #fff; border-radius: 999px; }
.lm-hd__menu { width: 34px; height: 34px; display: grid; place-items: center; }
.lm-hd__title { flex: 1; min-width: 0; display: flex; flex-direction: column; line-height: 1.2; }
.lm-hd__kicker { font-size: 11px; letter-spacing: .08em; opacity: .7; }
.lm-hd__title strong { font-size: 17px; font-weight: 600; }
.lm-hd__gps { display: inline-flex; align-items: center; gap: 5px; padding: 6px 10px; font-size: 11px; }
.lm-hd__gps .dot { width: 6px; height: 6px; border-radius: 50%; background: #34d399; box-shadow: 0 0 0 3px rgba(52,211,153,.25); }
.lm-hd__gps.is-bad .dot { background: #fbbf24; box-shadow: 0 0 0 3px rgba(251,191,36,.25); }
.lm-net {
  display: flex; gap: 10px; flex-wrap: wrap; align-items: center;
  padding: 6px 14px; font-size: 11px; color: #92400e; background: #fef3c7; border-bottom: 1px solid #fde68a;
}
.lm-main { padding: 12px 12px 8px; max-width: 560px; margin: 0 auto; }
.lm-chart { width: 100%; height: 156px; min-height: 156px; }
.lm-sec { display: flex; flex-direction: column; gap: 12px; }

.lm-cockpit { background: linear-gradient(160deg, #0b2545, #17457c); border-radius: 16px; padding: 16px; color: #fff; box-shadow: 0 10px 24px rgba(11,37,69,.18); }
.lm-cockpit__hd { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.lm-cockpit__eyebrow { margin: 0 0 2px; font-size: 11px; letter-spacing: .12em; opacity: .66; }
.lm-cockpit h2 { margin: 0; font-size: 20px; font-weight: 600; letter-spacing: .01em; }
.lm-mini { border: 1px solid rgba(255,255,255,.28); background: rgba(255,255,255,.1); color: #fff; border-radius: 8px; padding: 5px 10px; font-size: 12px; }
.lm-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 14px; }
.lm-tile { text-align: left; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.07); border-radius: 12px; padding: 10px 12px; color: #fff; display: flex; flex-direction: column; gap: 1px; }
.lm-tile:active { background: rgba(255,255,255,.14); }
.lm-tile__n { font-size: 26px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
.lm-tile__n.is-bad { color: #fca5a5; }
.lm-tile__l { font-size: 13px; font-weight: 600; }
.lm-tile__h { font-size: 10.5px; opacity: .62; line-height: 1.35; }

.lm-photos { border-top: 1px solid var(--line); padding-top: 10px; }
.lm-photos__hd { display: flex; justify-content: space-between; align-items: baseline; font-size: 12px; color: var(--ink2); margin-bottom: 8px; }
.lm-photos__grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.lm-photo { border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: #f8fafc; }
.lm-photo img { width: 100%; height: 74px; object-fit: cover; display: block; }
.lm-photo__ph { height: 74px; display: flex; align-items: center; justify-content: center; font-size: 10.5px; color: var(--ink3); }
.lm-photo span { display: block; padding: 3px 5px 0; font-size: 10px; color: var(--ink2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lm-photo small { display: block; padding: 0 5px 4px; font-size: 9.5px; color: var(--ink3); }
.lm-photo-add { min-height: 74px; border: 1px dashed #b9c6d6; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 12px; color: var(--brand); background: #fff; cursor: pointer; }
.lm-tip.is-bad { color: var(--bad); }
.lm-tip.is-ok { color: var(--ok); }
.lm-card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 14px; }
.lm-card__hd { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.lm-card__hd h3 { margin: 0; font-size: 15px; font-weight: 600; }
.lm-muted { color: var(--ink3); font-size: 12px; }
.lm-tip { margin: 8px 0 0; font-size: 12px; color: var(--ink2); background: #f8fafc; border-left: 3px solid #cbd5e1; border-radius: 4px; padding: 7px 9px; }
.lm-empty { margin: 8px 0 0; font-size: 12.5px; color: var(--ink3); text-align: center; padding: 10px 0; }
.lm-err { margin: 8px 0 0; font-size: 12px; color: var(--bad); }

.lm-life { display: flex; align-items: stretch; gap: 0; }
.lm-life__cell { position: relative; flex: 1; display: flex; flex-direction: column; align-items: center; padding: 6px 0; }
.lm-life__n { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; }
.lm-life__l { font-size: 11px; color: var(--ink2); }
.lm-life__bar { position: absolute; right: -6px; top: 16px; width: 12px; height: 1px; background: #cbd5e1; }

.lm-row { display: flex; align-items: center; gap: 8px; padding: 11px 2px; border-top: 1px solid var(--line); }
.lm-card > .lm-row:first-of-type { border-top: 0; }
.lm-row__main { font-size: 14px; font-weight: 600; }
.lm-row__meta { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink3); font-size: 12px; }
.lm-chev { color: #cbd5e1; flex: none; }
.lm-badge { font-size: 11px; padding: 2px 7px; border-radius: 6px; background: #eef2f7; color: var(--ink2); }
.lm-badge.warn { background: #fff7ed; color: #b45309; }
.lm-link { border: 0; background: none; color: var(--brand); font-size: 12.5px; padding: 2px; }
.lm-link.danger { color: var(--bad); }
.lm-report { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 0; border-top: 1px solid var(--line); }
.lm-report:first-of-type { border-top: 0; }
.lm-report strong { font-size: 13.5px; }
.lm-report p { margin: 0; }
.lm-chip { font-size: 11px; padding: 3px 8px; border-radius: 999px; background: #eef2f7; color: var(--ink2); white-space: nowrap; }
.lm-chip.sm { font-size: 10.5px; padding: 2px 6px; }
.lm-chip.approved { background: #ecfdf5; color: #047857; }
.lm-chip.pending { background: #fff7ed; color: #b45309; }
.lm-chip.entered, .lm-chip.crossed, .lm-chip.reviewed { background: #eff6ff; color: #1d4ed8; }
.lm-chip.sampled { background: #fff7ed; color: #b45309; }
.lm-chip.received { background: #ecfdf5; color: #047857; }

.lm-task { padding: 11px 0; border-top: 1px solid var(--line); }
.lm-card > .lm-task:first-of-type { border-top: 0; }
.lm-task__top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.lm-task__top strong { font-size: 14px; }
.lm-task__sub { margin: 3px 0 0; font-size: 12px; color: var(--ink2); }
.lm-task__sub .ok { color: var(--ok); font-weight: 600; }
.lm-task__sub .bad { color: var(--bad); font-weight: 600; }

.lm-scan { background: #fff; border: 1px solid var(--line); border-radius: 14px; padding: 14px; }
.lm-scan__btn { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 20px 0; border: 1px dashed #bfdbfe; border-radius: 12px; background: linear-gradient(180deg, #eff6ff, #fff); color: #1d4ed8; font-size: 15px; font-weight: 600; }
.lm-scan__btn:active { background: #e0edff; }
.lm-scan__hint { margin: 8px 0 10px; font-size: 11.5px; color: var(--ink3); text-align: center; }
.lm-input-row { display: flex; gap: 8px; }
/* 搜索行：输入框吃满，右边一个小"搜"，别做成两个等宽控件 */
.lm-search { display: flex; align-items: center; gap: 8px; margin: 8px 0 2px; }
.lm-search .lm-input { flex: 1; }
/* 单位选择：只在该项目能换算时才出现（mg/L → μg/L 这类），没有就只显示限值里的单位 */
/* 单位下拉固定在输入框右侧：手机上默认宽度会窄到看不见"mg/L"，必须给死宽度 */
.lm-status-row { display: flex; gap: 6px; padding: 8px 0 2px; overflow-x: auto; }
.lm-status-chip { flex: none; border: 1px solid #d8e1ee; background: #fff; color: var(--ink2); border-radius: 999px; padding: 6px 12px; font-size: 12.5px; }
.lm-status-chip.on { background: #1b4b8f; border-color: #1b4b8f; color: #fff; font-weight: 600; }
.lm-sign-row { display: flex; align-items: center; gap: 8px; }
.lm-sign-val { flex: 1; display: flex; align-items: center; gap: 6px; }
.lm-sign-val b { font-size: 17px; letter-spacing: 0.2px; }
.lm-chip.is-ok { background: #e8f6ee; color: #14713c; }
.lm-chip.is-bad { background: #fdeaea; color: #b3261e; }
.lm-unit { flex: none; width: 86px; height: 42px; border: 1px solid #d7dee9; border-radius: 10px; padding: 0 4px; font-size: 12.5px; background: #f8fafc; color: var(--ink2); }
.lm-tip--mini { margin-top: 4px; font-size: 11.5px; opacity: .8; }
.lm-input { width: 100%; box-sizing: border-box; border: 1px solid #d7dee9; border-radius: 10px; padding: 10px 11px; font-size: 14px; color: var(--ink); background: #fff; }
.lm-input:focus { outline: none; border-color: #93c5fd; box-shadow: 0 0 0 3px rgba(59,130,246,.12); }
.lm-input--num { font-variant-numeric: tabular-nums; font-size: 17px; font-weight: 600; letter-spacing: .02em; }
.lm-btn { border: 0; border-radius: 10px; padding: 10px 15px; font-size: 14px; font-weight: 600; background: var(--brand); color: #fff; white-space: nowrap; }
.lm-btn:disabled { opacity: .55; }
.lm-btn--block { width: 100%; margin-top: 10px; }
.lm-btn--ghost { background: #f1f5f9; color: #334155; }
.lm-btn--ghost.danger { color: var(--bad); background: #fef2f2; }
/* 现场派工卡 */
.lm-card--job { border-color: #dbe7f5; }
.lm-job { border: 1px solid #e6eef7; border-radius: 12px; padding: 11px 12px; margin-top: 9px; background: #fbfdff; }
.lm-job.is-accepted { border-color: #bfe0f3; background: #f5fbff; }
.lm-job__top { display: flex; align-items: center; gap: 7px; }
.lm-job__top strong { font-size: 14px; color: #10233a; }
.lm-job__top .lm-chip { margin-left: auto; }
.lm-job__req { color: #47617a; background: #f4f8fc; border-radius: 8px; padding: 6px 8px; line-height: 1.55; }
.lm-job__ops { display: flex; gap: 8px; margin-top: 9px; }
.lm-job__ops .lm-btn { flex: 1; padding: 9px 10px; font-size: 13px; }
.lm-job__sheet { margin-top: 9px; display: flex; flex-direction: column; gap: 8px; }
.lm-actions { display: flex; gap: 8px; margin-top: 10px; }
.lm-actions .lm-btn { flex: 1; }
.lm-field { display: block; margin-top: 10px; }
.lm-field > span { display: block; font-size: 12px; color: var(--ink2); margin-bottom: 5px; }
.lm-field-row { display: flex; gap: 10px; }
.lm-field-row .lm-field { flex: 1; min-width: 0; }
.lm-extra { margin-top: 9px; padding: 9px 11px; border-radius: 10px; background: #f8fafc; display: flex; flex-direction: column; gap: 6px; }
.lm-extra p { margin: 0; font-size: 12.5px; line-height: 1.5; color: #334155; }
.lm-extra span { display: inline-block; min-width: 58px; color: #94a3b8; }
.lm-extra p.is-bad, .lm-extra p.is-bad span { color: #b3261e; }
.lm-choices { display: flex; flex-wrap: wrap; gap: 6px; }
.lm-choice { border: 1px solid #d7dee9; background: #fff; border-radius: 8px; padding: 6px 9px; font-size: 12.5px; color: var(--ink2); }
.lm-choice em { font-style: normal; color: var(--ink3); margin-left: 4px; font-size: 11px; }
.lm-choice.is-on { border-color: #93c5fd; background: #eff6ff; color: #1d4ed8; font-weight: 600; }

.lm-test { padding: 12px 0; border-top: 1px solid var(--line); }
.lm-card > .lm-test:first-of-type { border-top: 0; }
.lm-test__hd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.lm-test__hd strong { font-size: 14px; }
.lm-calc--top { margin-top: 10px; }
.lm-calc { margin-top: 9px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 9px 11px; }
.lm-calc strong { font-size: 13.5px; color: #166534; }
.lm-calc p { margin: 3px 0 0; font-size: 11.5px; color: #3f6212; }

.lm-qr { text-align: center; padding-top: 10px; }
.lm-qr__img { width: 200px; margin: 0 auto 6px; background: #fff; padding: 8px; border-radius: 10px; border: 1px solid var(--line); }
.lm-qr__img :deep(svg) { width: 100%; height: auto; display: block; }
.lm-qr strong { font-size: 14px; letter-spacing: .04em; }

.lm-audit { display: flex; gap: 8px; align-items: baseline; padding: 7px 0; border-top: 1px solid var(--line); font-size: 12px; }
.lm-card > .lm-audit:first-of-type { border-top: 0; }
.lm-audit__a { color: #1d4ed8; font-weight: 600; }
.lm-audit__who { color: var(--ink2); }
.lm-audit__t { margin-left: auto; color: var(--ink3); font-variant-numeric: tabular-nums; }

.lm-tabs {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 30;
  display: grid; grid-template-columns: repeat(5, 1fr);
  background: rgba(255,255,255,.96); backdrop-filter: blur(12px);
  border-top: 1px solid var(--line); padding: 6px 0 calc(8px + env(safe-area-inset-bottom));
  min-height: 64px; box-sizing: border-box;
}
.lm-tab { position: relative; border: 0; background: none; padding: 8px 0 7px; display: flex; flex-direction: column; align-items: center; gap: 2px; color: #94a3b8; font-size: 10.5px; }
.lm-tab.is-on { color: var(--brand); }
.lm-tab__dot { position: absolute; top: 7px; right: calc(50% - 15px); width: 7px; height: 7px; border-radius: 50%; background: #f59e0b; }
/* 待接单数量常驻在 tab 上：toast 会飘走，角标不会，现场站着就能看见有几张单等接 */
.lm-tab__badge { position: absolute; top: 4px; right: calc(50% - 22px); min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: #ef4444; color: #fff; font-size: 9.5px; font-style: normal; font-weight: 700; line-height: 16px; text-align: center; box-shadow: 0 1px 4px rgba(239,68,68,.4); }

.lm-mask { position: fixed; inset: 0; z-index: 40; background: rgba(15,23,42,.42); }
.lm-drawer {
  position: fixed; top: 0; bottom: 0; left: 0; z-index: 45; width: 76%; max-width: 320px;
  background: #fff; transform: translateX(-102%); transition: transform .22s ease;
  padding: calc(18px + env(safe-area-inset-top)) 18px 24px; overflow-y: auto;
  box-shadow: 12px 0 30px rgba(15,23,42,.14);
}
.lm-drawer.is-open { transform: translateX(0); }
.lm-drawer__hd { display: flex; flex-direction: column; gap: 2px; padding-bottom: 14px; border-bottom: 1px solid var(--line); }
.lm-drawer__hd strong { font-size: 16px; }
.lm-drawer__group { margin-top: 16px; }
.lm-drawer__label { margin: 0 0 6px; font-size: 11px; color: var(--ink3); letter-spacing: .08em; }
.lm-drawer__group button { display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0; background: none; padding: 10px 4px; font-size: 14px; color: var(--ink); border-bottom: 1px solid #f1f5f9; text-align: left; }
.lm-drawer__group button.is-soon { color: #b0b9c6; }
.lm-drawer__group button em { font-style: normal; font-size: 10.5px; background: #f1f5f9; color: #94a3b8; padding: 1px 6px; border-radius: 999px; }

.lm-sheet {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 50; max-height: 88dvh; overflow-y: auto;
  background: #fff; border-radius: 18px 18px 0 0; padding: 8px 16px calc(20px + env(safe-area-inset-bottom));
  box-shadow: 0 -10px 30px rgba(15,23,42,.18);
}
.lm-sheet__bar { width: 40px; height: 4px; border-radius: 999px; background: #e2e8f0; margin: 2px auto 10px; }
.lm-sheet__hd { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.lm-sheet__hd strong { font-size: 17px; }
.lm-sheet__hd p { margin: 2px 0 0; }
.lm-sheet__sub { margin: 6px 0 10px; font-size: 12.5px; color: var(--ink2); }
.lm-kv { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #f8fafc; border-radius: 10px; padding: 10px 12px; }
.lm-kv div { display: flex; flex-direction: column; gap: 1px; }
.lm-kv span { font-size: 10.5px; color: var(--ink3); }
.lm-kv b { font-size: 12px; font-weight: 600; word-break: break-all; }
.lm-tasks { margin-top: 12px; }
.lm-tasks__hd { margin: 0 0 4px; font-size: 12px; color: var(--ink3); }
.lm-tasks__row { display: flex; align-items: center; gap: 8px; padding: 7px 0; border-top: 1px solid var(--line); font-size: 13px; }
.lm-tasks__row > span:nth-child(2) { margin-left: auto; }

.lm-cam { position: fixed; inset: 0; z-index: 60; background: #000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; }
.lm-cam__video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.lm-cam__frame { position: relative; width: 66vw; aspect-ratio: 1; border: 2px solid rgba(255,255,255,.85); border-radius: 16px; box-shadow: 0 0 0 100vmax rgba(0,0,0,.45); }
.lm-cam__tip { position: relative; color: #fff; font-size: 13px; margin: 0; }
.lm-cam .lm-btn { position: relative; }

.lm-toast {
  position: fixed; left: 50%; bottom: calc(88px + env(safe-area-inset-bottom)); transform: translateX(-50%);
  z-index: 70; max-width: 86vw; padding: 10px 14px; border-radius: 10px; font-size: 13px;
  background: rgba(15,23,42,.92); color: #fff; text-align: center;
}
.lm-toast.warn { background: rgba(146,64,14,.94); }
.lm-toast.bad { background: rgba(153,27,27,.95); }
.lm-toast-enter-from, .lm-toast-leave-to { opacity: 0; transform: translate(-50%, 6px); }
.lm-toast-enter-active, .lm-toast-leave-active { transition: all .18s ease; }
</style>
