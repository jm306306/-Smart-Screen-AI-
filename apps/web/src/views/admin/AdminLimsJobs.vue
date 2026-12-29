<script setup lang="ts">
/**
 * 现场派工（LIMS 后台）
 *
 * 解决的问题：现场采样这件事之前是"谁有空谁去"，出了问题说不清是谁答应的、什么时候到的现场。
 * 派工单把这只手写下来：派给谁、计划几点到、采样要求、接没接、为什么拒、几点完成。
 *
 * 产品决定：
 *  - 派工是"岗位"不是"字段"：同一张委托可以先后派给不同人，旧单留在列表里当留痕，不覆盖
 *  - 撤回要写原因（≥4 字）：撤回比拒单更需要解释，因为它是调度自己改主意
 *  - 后台只做派单与看板；接单/拒单/报完成在现场端（手机），因为那是现场动作
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import {
  limsApi, limsJobApi,
  type EntrustRow, type FieldJob, type FieldJobConflict, type FieldJobList, type ScheduleConflictResult,
} from './lims-api';

const toast = reactive({ text: '', kind: 'info' as 'info' | 'ok' | 'err' });
let toastTimer = 0;
function say(text: string, kind: 'info' | 'ok' | 'err' = 'info') {
  toast.text = text; toast.kind = kind;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.text = ''; }, 4200);
}

const data = ref<FieldJobList | null>(null);

/** 闭环：派工单 → 委托单 / 检测任务，现场做完能直接看这批样品开始录没录 */
function goEntrust(id: string, no: string) {
  location.hash = `#/admin/lims/entrusts?entrust=${id}&entrustNo=${encodeURIComponent(no || '')}`;
}
function goTasks(id: string, no: string) {
  location.hash = `#/admin/lims/tasks?entrust=${id}&entrustNo=${encodeURIComponent(no || '')}`;
}
const loading = ref(false);
const statusFilter = ref('');

const rows = computed(() => {
  const list = data.value?.rows ?? [];
  return statusFilter.value ? list.filter((r) => r.status === statusFilter.value) : list;
});

const scheduleDate = ref('');

async function load() {
  loading.value = true;
  try { data.value = await limsJobApi.list({ date: scheduleDate.value || undefined }); }
  catch (e) { say((e as Error).message, 'err'); }
  finally { loading.value = false; }
}

/* ── 派单 / 采样排程 ── */
const entrusts = ref<EntrustRow[]>([]);
const form = reactive({
  open: false, entrustId: '', assignee: '',
  plannedAt: '', plannedEndAt: '', siteAddress: '',
  vehicleId: '', instrumentIds: [] as string[],
  containerPlan: '', preservation: '', requirement: '',
  priority: 'normal' as 'normal' | 'urgent',
  force: false, overrideReason: '',
});
const saving = ref(false);
const checking = ref(false);
const conflictState = ref<ScheduleConflictResult | null>(null);
let conflictTimer = 0;

const vehicleOptions = computed(() => data.value?.options?.vehicles ?? []);
const instrumentOptions = computed(() => data.value?.options?.instruments ?? []);
const conflicts = computed<FieldJobConflict[]>(() => conflictState.value?.conflicts ?? []);
const warnings = computed<string[]>(() => conflictState.value?.warnings ?? []);

function toggleInstrument(id: string) {
  const i = form.instrumentIds.indexOf(id);
  if (i >= 0) form.instrumentIds.splice(i, 1);
  else form.instrumentIds.push(id);
}

function onEntrustChange() {
  const e = entrusts.value.find((x) => x.id === form.entrustId);
  if (!e) return;
  form.preservation = e.preservation ?? '';
  form.siteAddress = e.address ?? '';
  if (!form.requirement) form.requirement = e.note ?? '';
}

async function runConflicts(silent = false) {
  if (!form.assignee || !form.plannedAt) {
    conflictState.value = null;
    return null;
  }
  checking.value = true;
  try {
    conflictState.value = await limsJobApi.conflicts({
      assignee: form.assignee,
      plannedAt: form.plannedAt,
      plannedEndAt: form.plannedEndAt || undefined,
      vehicleId: form.vehicleId || undefined,
      instrumentIds: form.instrumentIds,
    });
    return conflictState.value;
  } catch (e) {
    if (!silent) say((e as Error).message, 'err');
    return null;
  } finally {
    checking.value = false;
  }
}

watch(
  () => [form.assignee, form.plannedAt, form.plannedEndAt, form.vehicleId, form.instrumentIds.slice()],
  () => {
    if (!form.open) return;
    window.clearTimeout(conflictTimer);
    conflictTimer = window.setTimeout(() => { void runConflicts(true); }, 350);
  },
);

async function openForm(preset?: FieldJob) {
  form.open = true;
  form.entrustId = preset?.entrustId ?? '';
  form.assignee = '';
  form.plannedAt = '';
  form.plannedEndAt = '';
  form.siteAddress = '';
  form.vehicleId = '';
  form.instrumentIds = [];
  form.containerPlan = '';
  form.preservation = '';
  form.requirement = '';
  form.priority = 'normal';
  form.force = false;
  form.overrideReason = '';
  conflictState.value = null;
  try {
    const [entrustRes] = await Promise.all([
      limsApi.entrusts(),
      data.value?.options ? Promise.resolve(null) : load(),
    ]);
    // 已出报告/已完成的不再派现场；其余按到期日近的排前面，调度不用翻
    entrusts.value = entrustRes.rows
      .filter((e) => !e.reportNo && e.status !== 'completed')
      .sort((a, b) => String(a.dueAt ?? '9999').localeCompare(String(b.dueAt ?? '9999')));
    if (preset?.entrustId) onEntrustChange();
  } catch (e) { say((e as Error).message, 'err'); }
}

async function submit() {
  if (!form.entrustId) return say('先选一张委托单', 'err');
  if (!form.assignee) return say('派工要指定采样负责人', 'err');
  if (!form.plannedAt) return say('请填写计划开始时间', 'err');
  if (form.plannedEndAt && form.plannedEndAt <= form.plannedAt) return say('结束时间必须晚于开始时间', 'err');

  const check = await runConflicts();
  if (!check) return;
  if (check.conflicts.length && !form.force) {
    return say('存在人员/车辆/仪器时间冲突，可调整时间，或勾选强制排单并填写原因', 'err');
  }
  if (check.conflicts.length && form.force && form.overrideReason.trim().length < 4) {
    return say('强制排单需填写至少 4 个字的调度说明', 'err');
  }

  saving.value = true;
  try {
    const res = await limsJobApi.dispatch({
      entrustId: form.entrustId,
      assignee: form.assignee,
      plannedAt: form.plannedAt,
      plannedEndAt: form.plannedEndAt || undefined,
      siteAddress: form.siteAddress || undefined,
      vehicleId: form.vehicleId || undefined,
      instrumentIds: form.instrumentIds,
      containerPlan: form.containerPlan || undefined,
      preservation: form.preservation || undefined,
      requirement: form.requirement || undefined,
      priority: form.priority,
      force: form.force,
      overrideReason: form.overrideReason || undefined,
    });
    say(`已排单并派给 ${res.assigneeName} · ${res.entrustNo}，等现场接单`, 'ok');
    form.open = false;
    await load();
  } catch (e) { say((e as Error).message, 'err'); }
  finally { saving.value = false; }
}

/* ── 撤回 ── */
const cancelForm = reactive({ open: false, job: null as FieldJob | null, reason: '' });
function openCancel(job: FieldJob) {
  cancelForm.open = true; cancelForm.job = job; cancelForm.reason = '';
}
async function submitCancel() {
  const job = cancelForm.job;
  if (!job) return;
  if (cancelForm.reason.trim().length < 4) return say('撤回要写清楚原因（至少 4 个字）', 'err');
  try {
    await limsJobApi.cancel(job.id, cancelForm.reason.trim());
    say(`已撤回 ${job.entrustNo} 的派工`, 'ok');
    cancelForm.open = false;
    await load();
  } catch (e) { say((e as Error).message, 'err'); }
}

/* ── 时间线展开 ── */
const expanded = ref('');
function toggle(id: string) { expanded.value = expanded.value === id ? '' : id; }

const statusMeta: Record<string, { label: string; cls: string }> = {
  dispatched: { label: '待接单', cls: 'amber' },
  accepted: { label: '已接单', cls: 'blue' },
  rejected: { label: '已拒单', cls: 'red' },
  done: { label: '已完成', cls: 'green' },
  cancelled: { label: '已撤回', cls: 'grey' },
};
const statusOf = (s: string) => statusMeta[s] ?? { label: s, cls: 'grey' };
const bizLabel = (b: string) => ({ sampling: '现场采样', sample: '送样检测', compare: '比对' } as Record<string, string>)[b] ?? b;
const condLabel = (c: string | null) => ({ normal: '常温', cold: '冷藏', frozen: '冷冻' } as Record<string, string>)[c ?? ''] ?? '—';
const conflictLabel = (t: FieldJobConflict['type']) => ({ staff: '采样人员', vehicle: '车辆', instrument: '仪器' })[t];
const shortTime = (s: string | null) => (s ? s.slice(5, 16).replace('T', ' ') : '未定');

const kpis = computed(() => {
  const s = data.value?.summary;
  return [
    { label: '待接单', value: s?.dispatched ?? 0, hint: '派出去还没人接', bad: (s?.dispatched ?? 0) > 0 },
    { label: '已接单', value: s?.accepted ?? 0, hint: '人在路上 / 在现场' },
    { label: '已拒单', value: s?.rejected ?? 0, hint: '需要改派', bad: (s?.rejected ?? 0) > 0 },
    { label: '已完成', value: s?.done ?? 0, hint: '等实验室接样' },
  ];
});

onMounted(load);
onBeforeUnmount(() => window.clearTimeout(toastTimer));
</script>

<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h2>现场派工</h2>
        <p class="sub">
          委托 → 采样 → 接样 → 检测 → 报告。派工是这条链的第一只手：
          谁去、几点到、带什么容器、有没有答应，全留在单上。
        </p>
      </div>
      <div class="head-ops">
        <button class="btn ghost" :class="{ loading }" @click="load">刷新</button>
        <button class="btn primary" @click="openForm()">＋ 派工</button>
      </div>
    </div>

    <div v-if="toast.text" class="toast" :class="toast.kind">{{ toast.text }}</div>

    <div class="kpis">
      <div v-for="k in kpis" :key="k.label" class="kpi" :class="{ bad: k.bad }">
        <span>{{ k.label }}</span><b>{{ k.value }}</b><small>{{ k.hint }}</small>
      </div>
    </div>

    <div class="toolbar">
      <div class="seg">
        <button class="chip" :class="{ on: statusFilter === '' }" @click="statusFilter = ''">全部</button>
        <button v-for="(m, key) in statusMeta" :key="key" class="chip" :class="{ on: statusFilter === key }" @click="statusFilter = key">
          {{ m.label }}
        </button>
      </div>
      <div class="toolbar-right">
        <input v-model="scheduleDate" class="date-input" type="date" @change="load" />
        <button v-if="scheduleDate" class="btn mini ghost" @click="scheduleDate = ''; load()">全部日期</button>
        <span class="muted">共 {{ rows.length }} 张派工单</span>
      </div>
    </div>

    <div class="job-list">
      <div v-for="r in rows" :key="r.id" class="job-card" :class="[r.status, { urgent: r.priority === 'urgent' }]">
        <div class="job-top">
          <div class="job-id">
            <i class="dot" :class="r.status === 'accepted' ? 'blue' : r.status === 'dispatched' ? 'amber' : r.status === 'done' ? 'ok' : 'idle'"></i>
            <a class="link mono" :title="'打开委托单'" @click="goEntrust(r.entrustId, r.entrustNo)">{{ r.entrustNo }}</a>
            <span class="tag" :class="statusOf(r.status).cls">{{ statusOf(r.status).label }}</span>
            <span v-if="r.priority === 'urgent'" class="tag red">加急</span>
            <span class="tag grey">{{ bizLabel(r.bizType) }}</span>
          </div>
          <div class="job-ops">
            <button class="btn mini ghost" @click="toggle(r.id)">{{ expanded === r.id ? '收起' : '时间线' }}</button>
            <button v-if="r.status === 'done'" class="btn mini ghost" @click="goTasks(r.entrustId, r.entrustNo)">检测任务</button>
            <button v-if="r.status === 'dispatched' || r.status === 'accepted'" class="btn mini danger" @click="openCancel(r)">撤回</button>
            <button v-if="r.status === 'rejected' || r.status === 'cancelled'" class="btn mini primary" @click="openForm(r)">改派</button>
          </div>
        </div>

        <div class="resource-strip">
          <span><i>时间</i><b>{{ shortTime(r.plannedAt) }}–{{ r.plannedEndAt ? shortTime(r.plannedEndAt) : '约2h' }}</b></span>
          <span><i>车辆</i><b>{{ r.vehicleName || '未派车' }}</b></span>
          <span><i>仪器</i><b :title="r.instrumentNames ?? ''">{{ r.instrumentNames || '未指定' }}</b></span>
          <span><i>容器/数量</i><b>{{ r.containerPlan || '按采样方案' }}</b></span>
          <span><i>保存条件</i><b>{{ r.preservation || condLabel(r.cond) }}</b></span>
        </div>
        <div class="job-body">
          <div class="job-col">
            <span class="k">委托单位</span><b>{{ r.client }}</b>
            <span class="k">采样地址</span><span>{{ r.siteAddress || r.addr || '未登记（现场登记时回填）' }}</span>
            <span class="k">样品 · 待接样</span><span>{{ r.sampleCount }} 个 · 待接 {{ r.pendingReceive }}</span>
          </div>
          <div class="job-col">
            <span class="k">负责人</span><b>{{ r.assigneeName }} <em class="muted">{{ r.assignee }}</em></b>
            <span class="k">委托到期</span><span>{{ r.dueAt || '-' }}</span>
            <span class="k">派单人</span><span>{{ r.createdBy || '-' }} · {{ r.createdAt.slice(5, 16) }}</span>
          </div>
          <div class="job-col wide">
            <span class="k">采样要求</span>
            <p class="req">{{ r.requirement || '未填写（按委托单备注执行）' }}</p>
            <div v-if="r.conflictOverride" class="note amber">
              冲突强制排单：{{ r.overrideReason || '调度已确认资源冲突' }}
            </div>
            <div v-if="r.rejectedReason" class="note" :class="r.status === 'rejected' ? 'red' : 'grey'">
              {{ r.status === 'rejected' ? '拒单原因' : '撤回原因' }}：{{ r.rejectedReason }}
            </div>
            <div v-if="r.doneNote" class="note green">现场备注：{{ r.doneNote }}</div>
          </div>
        </div>

        <div v-if="expanded === r.id" class="tl">
          <div class="tl-row">
            <i class="tl-dot done"></i>
            <div><b>派工</b><small>{{ r.createdAt }} · {{ r.createdBy }}</small></div>
          </div>
          <div class="tl-row" :class="{ idle: !r.acceptedAt }">
            <i class="tl-dot" :class="r.acceptedAt ? 'done' : ''"></i>
            <div>
              <b>接单</b>
              <small v-if="r.acceptedAt">{{ r.acceptedAt }} · {{ r.assigneeName }}
                <template v-if="r.acceptAddr"> · {{ r.acceptAddr }}</template>
                <template v-if="r.acceptLat !== null"> · {{ r.acceptLat?.toFixed(5) }},{{ r.acceptLng?.toFixed(5) }}</template>
              </small>
              <small v-else>未接单</small>
            </div>
          </div>
          <div class="tl-row" :class="{ idle: !r.doneAt }">
            <i class="tl-dot" :class="r.doneAt ? 'done' : ''"></i>
            <div><b>报完成</b><small>{{ r.doneAt || '未完成' }}</small></div>
          </div>
          <div v-if="r.acceptLat !== null && r.acceptLng !== null" class="tl-map">
            <a :href="`https://uri.amap.com/marker?position=${r.acceptLng},${r.acceptLat}&name=${encodeURIComponent(r.entrustNo + ' 现场位置')}`" target="_blank" rel="noreferrer">
              在高德地图看接单位置 →
            </a>
          </div>
        </div>
      </div>
      <div v-if="!rows.length" class="empty">
        {{ loading ? '加载中…' : '还没有派工单。点右上角「＋ 派工」把一张委托派到人。' }}
      </div>
    </div>

    <!-- 派工弹窗 -->
    <div v-if="form.open" class="mask" @click.self="form.open = false">
      <div class="dlg">
        <header><b>派工到现场</b><button class="x" @click="form.open = false">×</button></header>
        <div class="dlg-body">
          <label>委托单
            <select v-model="form.entrustId" class="sel wide" @change="onEntrustChange">
              <option value="">选择委托…</option>
              <option v-for="e in entrusts" :key="e.id" :value="e.id">
                {{ e.no }} · {{ e.client }} · {{ bizLabel(e.bizType) }} · 到期 {{ e.dueAt || '未定' }}
              </option>
            </select>
          </label>
          <div class="grid3">
            <label>采样负责人
              <select v-model="form.assignee" class="sel wide">
                <option value="">选择人员…</option>
                <option v-for="s in data?.staff ?? []" :key="s.account" :value="s.account">{{ s.name }}（{{ s.account }}）</option>
              </select>
            </label>
            <label>开始时间<input v-model="form.plannedAt" type="datetime-local" /></label>
            <label>结束时间<input v-model="form.plannedEndAt" type="datetime-local" /></label>
          </div>
          <label>采样地址<input v-model="form.siteAddress" placeholder="客户厂区、排口或采样点集合地址" /></label>
          <div class="grid2">
            <label>车辆
              <select v-model="form.vehicleId" class="sel wide">
                <option value="">不派车 / 自行前往</option>
                <option v-for="v in vehicleOptions" :key="v.id" :value="v.id" :disabled="v.status !== '可用'">
                  {{ v.plateNo }} · {{ v.brandModel }}（{{ v.status }}）
                </option>
              </select>
            </label>
            <label>容器 / 数量方案<input v-model="form.containerPlan" placeholder="如：棕色玻璃瓶 6×500mL、吸收管 4 支" /></label>
          </div>
          <label>携带仪器（可多选）
            <div class="pick-grid">
              <button
                v-for="eq in instrumentOptions"
                :key="eq.id"
                type="button"
                class="pick"
                :class="{ on: form.instrumentIds.includes(eq.id), disabled: eq.status !== '在用' }"
                :disabled="eq.status !== '在用'"
                @click="toggleInstrument(eq.id)"
              >
                <b>{{ eq.code }}</b><span>{{ eq.name }}</span><em>{{ eq.status }}{{ eq.calibrateDue ? ` · 校至 ${eq.calibrateDue}` : '' }}</em>
              </button>
            </div>
          </label>
          <div class="grid2">
            <label>保存条件 / 冷链要求<input v-model="form.preservation" placeholder="如：0–4℃避光，24h内分析" /></label>
            <label>优先级
              <div class="seg">
                <button type="button" class="chip" :class="{ on: form.priority === 'normal' }" @click="form.priority = 'normal'">普通</button>
                <button type="button" class="chip" :class="{ on: form.priority === 'urgent' }" @click="form.priority = 'urgent'">加急</button>
              </div>
            </label>
          </div>
          <label>采样要求
            <textarea v-model="form.requirement" rows="3" placeholder="如：石油类样品用棕色玻璃瓶，现场加盐酸至 pH&lt;2，4℃ 冷藏；客户方见证人张工在场"></textarea>
          </label>

          <div v-if="checking" class="check-state">正在校验人员、车辆和仪器时间冲突…</div>
          <div v-for="w in warnings" :key="w" class="note amber">⚠ {{ w }}</div>
          <div v-if="conflicts.length" class="conflict-box">
            <b>发现 {{ conflicts.length }} 类资源时间冲突</b>
            <div v-for="c in conflicts" :key="c.type + c.resource" class="conflict-row">
              <span>{{ conflictLabel(c.type) }}：{{ c.resource }}</span>
              <em v-for="j in c.jobs" :key="j.id">{{ j.entrustNo }} {{ shortTime(j.plannedAt) }}</em>
            </div>
            <label class="force-line">
              <input v-model="form.force" type="checkbox" />
              <span>调度确认强制排单（同一资源临时复用/时间窗口可调整），并填写原因</span>
            </label>
            <textarea v-if="form.force" v-model="form.overrideReason" rows="2" placeholder="如：已与李静确认先完成废水排口，噪声监测顺延 1 小时"></textarea>
          </div>
          <p class="hint">派给谁就只进谁的待接单列表；拒单、改派、强制覆盖冲突均写审计，历史派单不覆盖。</p>
        </div>
        <footer>
          <button class="btn ghost" @click="form.open = false">取消</button>
          <button class="btn primary" :class="{ loading: saving }" @click="submit">派出</button>
        </footer>
      </div>
    </div>

    <!-- 撤回弹窗 -->
    <div v-if="cancelForm.open" class="mask" @click.self="cancelForm.open = false">
      <div class="dlg">
        <header><b>撤回派工 · {{ cancelForm.job?.entrustNo }}</b><button class="x" @click="cancelForm.open = false">×</button></header>
        <div class="dlg-body">
          <p class="code-line">{{ cancelForm.job?.assigneeName }} · 当前 {{ statusOf(cancelForm.job?.status ?? '').label }}</p>
          <label>撤回原因
            <textarea v-model="cancelForm.reason" rows="3" placeholder="如：客户临时改期到周五，先收回再重派"></textarea>
          </label>
          <p class="hint">撤回不删单：这条会留在列表里标灰，说明"派过、又收了"。</p>
        </div>
        <footer>
          <button class="btn ghost" @click="cancelForm.open = false">取消</button>
          <button class="btn danger" @click="submitCancel">确认撤回</button>
        </footer>
      </div>
    </div>
  </div>
</template>

<style scoped>
.link { color: #105686; cursor: pointer; text-decoration: none; border-bottom: 1px dashed rgba(16,86,134,.45); }
.link:hover { color: #0b4270; border-bottom-style: solid; }
.link.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.page { padding: 4px 2px 36px; display: flex; flex-direction: column; gap: 13px; color: #183750; }
.btn { height: 30px; padding: 0 12px; border-radius: 6px; border: 1px solid #c8dcea; background: #fff; color: #126397; font-size: 12px; cursor: pointer; flex-shrink: 0; }
.btn:hover { border-color: #38b3e0; color: #0b4f78; }
.btn.primary { background: linear-gradient(180deg, #2b9ed0, #1477a5); border-color: #2aa6d6; color: #f4fcff; }
.btn.ghost { background: #f6fbff; }
.btn.danger { color: #b23b4a; border-color: #ecc6cc; background: #fff6f7; }
.btn.mini { height: 24px; padding: 0 8px; font-size: 11px; }
.btn:disabled, .btn.loading { opacity: .55; pointer-events: none; }
.sel { height: 30px; border-radius: 7px; border: 1px solid #d5e5f1; background: #fff; color: #1c3f58; font-size: 12.5px; padding: 0 9px; color-scheme: light; }
.sel.wide { width: 100%; }
.dlg-body select, .dlg-body select.sel { height: 32px; padding: 0 30px 0 10px; line-height: normal;
  appearance: none; -webkit-appearance: none; background-color: #fff; color-scheme: light;
  background-image: url("data:image/svg+xml;charset=utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.4 6 6.4l5-5' fill='none' stroke='%236b8ba5' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 10px center; }
.dlg-body select:focus { outline: 2px solid #cfe4fb; border-color: #7cb3ec; }
.dlg-body select option { color: #1c3f58; background: #fff; }
.toast { border-radius: 8px; padding: 9px 12px; font-size: 12.5px; border: 1px solid #b9e0f5; background: #eff9ff; color: #0d5a84; }
.toast.ok { border-color: #bfe3cd; background: #f1fbf5; color: #1f6b45; }
.toast.err { border-color: #f2c9cf; background: #fff5f6; color: #a83242; }
.mask { position: fixed; inset: 0; background: #0a1c2a66; display: flex; align-items: center; justify-content: center; z-index: 60; }
.dlg { width: 720px; max-width: 94vw; max-height: 90vh; overflow: auto; background: #fff; border-radius: 12px; box-shadow: 0 18px 48px #0b223366; }
.dlg header { display: flex; align-items: center; padding: 13px 16px; border-bottom: 1px solid #e7eff6; }
.dlg header b { font-size: 14px; color: #10314b; flex: 1; }
.dlg header .x { border: 0; background: none; font-size: 20px; color: #7d9ab5; cursor: pointer; }
.dlg-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 11px; font-size: 12.5px; color: #33556d; }
.dlg-body label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: #4a6b83; }
.dlg-body input, .dlg-body textarea, .dlg-body select { border-radius: 7px; border: 1px solid #d5e5f1; padding: 6px 9px; font-size: 12.5px; color: #1c3f58; background: #fff; font-family: inherit; color-scheme: light; }
.dlg-body input { height: 30px; padding: 0 9px; }
.dlg-body input::placeholder, .dlg-body textarea::placeholder { color: #8aa4b8; opacity: 1; }
.dlg-body input[type="checkbox"] { background: #fff; }
.dlg footer { display: flex; justify-content: flex-end; gap: 8px; padding: 11px 16px; border-top: 1px solid #e7eff6; background: #fbfdff; }
.hint { margin: 0; font-size: 11.5px; color: #7d9ab5; line-height: 1.5; }
.code-line { margin: 0; font-size: 12.5px; color: #0f5f8d; }
.tag { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 999px; font-size: 11px; }

.page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
.page-head h2 { margin: 0 0 4px; font-size: 19px; color: #1f3550; }
.sub { margin: 0; max-width: 720px; color: #7d93a8; font-size: 12.5px; line-height: 1.7; }
.head-ops { display: flex; gap: 8px; }

.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 14px; }
.kpi { background: #fff; border: 1px solid #e4edf5; border-radius: 10px; padding: 12px 14px; }
.kpi span { display: block; color: #7d93a8; font-size: 12px; }
.kpi b { display: block; margin: 4px 0 2px; font-size: 24px; color: #1f3550; font-weight: 650; }
.kpi small { color: #98adc1; font-size: 11.5px; }
.kpi.bad b { color: #d9534f; }

.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.toolbar-right { display: flex; align-items: center; gap: 8px; }
.date-input { height: 28px; border: 1px solid #d5e5f1; border-radius: 6px; padding: 0 8px; color: #1c3f58; font-size: 12px; background: #fff; }
.seg { display: flex; gap: 6px; flex-wrap: wrap; }
.chip { border: 1px solid #dfe9f2; background: #fff; color: #5b738c; border-radius: 999px; padding: 5px 12px; font-size: 12px; cursor: pointer; }
.chip.on { background: #1f3550; border-color: #1f3550; color: #fff; }
.muted { color: #93a8bd; font-size: 12px; }

.job-list { display: flex; flex-direction: column; gap: 10px; }
.job-card { background: #fff; border: 1px solid #e4edf5; border-radius: 12px; padding: 12px 14px; }
.resource-strip { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; margin: 10px 0; }
.resource-strip span { min-width: 0; background: #f5f9fd; border: 1px solid #e6eff7; border-radius: 8px; padding: 7px 9px; display: flex; flex-direction: column; gap: 3px; }
.resource-strip i { font-style: normal; color: #8aa2b8; font-size: 11px; }
.resource-strip b { color: #24445e; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.job-card.accepted { border-left: 3px solid #2a7fd4; }
.job-card.dispatched { border-left: 3px solid #e8a317; }
.job-card.done { border-left: 3px solid #2fa36b; }
.job-card.rejected { border-left: 3px solid #d9534f; }
.job-card.cancelled { border-left: 3px solid #c3d0dd; opacity: .78; }
.job-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.job-id { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.job-id b { font-size: 13.5px; color: #1f3550; }
.job-ops { display: flex; gap: 6px; flex-shrink: 0; }
.job-body { display: grid; grid-template-columns: 1.02fr 1fr 1.28fr; gap: 18px; margin-top: 11px; }
.job-col { display: grid; grid-template-columns: 88px 1fr; gap: 6px 10px; align-content: start; font-size: 12.5px; color: #33465c; }
.job-col .k { color: #8fa6bb; white-space: nowrap; }
.job-col b { color: #1f3550; }
.job-col em { font-style: normal; font-size: 11.5px; }
.job-col.wide { display: block; }
.job-col.wide .k { display: block; margin-bottom: 4px; }
.req { margin: 0 0 6px; color: #33465c; font-size: 12.5px; line-height: 1.65; }
.note { font-size: 12px; padding: 6px 9px; border-radius: 7px; margin-top: 6px; }
.note.red { background: #fdf1f0; color: #b3453f; }
.note.green { background: #f0faf4; color: #2c7a52; }
.note.amber { background: #fff7e8; color: #9a6508; }
.note.grey { background: #f4f7fa; color: #7d93a8; }
.grid3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }
.pick-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.pick { text-align: left; border: 1px solid #d9e7f2; background: #fff; border-radius: 8px; padding: 7px 9px; cursor: pointer; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pick b { font-size: 12px; color: #174b70; }
.pick span { font-size: 12px; color: #29485f; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pick em { font-style: normal; font-size: 11px; color: #8aa2b8; }
.pick.on { border-color: #2388bd; background: #eef8ff; box-shadow: inset 0 0 0 1px #2388bd22; }
.pick.disabled { opacity: .5; cursor: not-allowed; }
.check-state { font-size: 12px; color: #2166ab; }
.conflict-box { border: 1px solid #f0d2a1; background: #fff9ef; border-radius: 9px; padding: 10px; display: flex; flex-direction: column; gap: 7px; }
.conflict-box > b { color: #9a5b08; font-size: 12.5px; }
.conflict-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12px; color: #6f4b12; }
.conflict-row span { font-weight: 650; margin-right: 4px; }
.conflict-row em { font-style: normal; background: #fff; border: 1px solid #efd9b4; border-radius: 999px; padding: 2px 7px; }
.force-line { display: flex !important; flex-direction: row !important; align-items: center; gap: 7px !important; color: #70480b !important; }
.force-line input { width: auto; height: auto; }

.tl { margin-top: 10px; padding: 10px 12px; background: #f8fbfe; border: 1px dashed #dbe7f1; border-radius: 9px; }
.tl-row { display: flex; gap: 9px; align-items: flex-start; padding: 3px 0; }
.tl-dot { width: 8px; height: 8px; border-radius: 50%; background: #d5e0ea; margin-top: 6px; flex-shrink: 0; }
.tl-dot.done { background: #2fa36b; }
.tl-row b { font-size: 12.5px; color: #1f3550; margin-right: 8px; }
.tl-row small { color: #7d93a8; font-size: 11.5px; }
.tl-row.idle b, .tl-row.idle small { color: #a8b9c9; }
.tl-map { margin-top: 6px; font-size: 12px; }
.tl-map a { color: #2a7fd4; text-decoration: none; }

.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; background: #c3d0dd; }
.dot.ok { background: #2fa36b; }
.dot.blue { background: #2a7fd4; }
.dot.amber { background: #e8a317; }
.dot.idle { background: #c3d0dd; }
.tag { background: #eef3f8; color: #5b738c; }
.tag.green { background: #eaf7f0; color: #2c7a52; }
.tag.blue { background: #eaf3fc; color: #2166ab; }
.tag.amber { background: #fdf5e6; color: #a97708; }
.tag.red { background: #fdeceb; color: #b3453f; }
.tag.grey { background: #f1f5f9; color: #7d93a8; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }

.empty { text-align: center; color: #98adc1; font-size: 12.5px; padding: 34px 0; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
</style>
