<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';

type Point = { id: string; code: string; name: string; address: string };
type Entrust = { id: string; no: string; client: string; dueAt?: string };
type Person = { id: string; account: string; name: string; phone?: string };
type Vehicle = { id: string; plateNo: string; model?: string; status: string };
type Instrument = { id: string; code: string; name: string; model?: string; calibrateDue?: string };
type Plan = {
  id: string; no: string; planDate: string; startTime: string | null; endTime: string | null;
  status: string; vehicle: string | null; vehicleId: string | null;
  instrumentIds: string[]; instrumentNames: string | null;
  containerPlan: string | null; preservation: string | null; requirement: string | null;
  leaderId: string; leaderName: string; memberNames: string | null; memberCount: number;
  pointCount: number; pointNames: string | null; sampleCount: number | null;
  entrustId: string; entrustNo: string; client: string; submittedAt: string | null;
  conflictOverride: boolean; overrideReason: string | null;
  fieldConfirm: Record<string, string> | null;
};
type Conflict = { type: string; resource: string; plans: Array<{ no: string; planDate: string; startTime?: string; endTime?: string }> };

const STATUS: Record<string, string> = { planned: '待执行', executing: '采样中', submitted: '待审核', checked: '已审核', cancelled: '已取消' };
const TYPE_LABEL: Record<string, string> = { staff: '人员', vehicle: '车辆', instrument: '仪器' };

const points = ref<Point[]>([]);
const entrusts = ref<Entrust[]>([]);
const people = ref<Person[]>([]);
const vehicles = ref<Vehicle[]>([]);
const instruments = ref<Instrument[]>([]);
const plans = ref<Plan[]>([]);
const loading = ref(false);
const toast = ref('');
const error = ref('');
const keyword = ref('');
const statusFilter = ref('all');
const detail = ref<Plan | null>(null);
/** 计划详情（含样品清单）：列表行不带样品明细，点开再取，避免 50 行样品把列表拖慢 */
const planDetail = ref<{ plan: any; members: any[]; points: any[]; samples: any[] } | null>(null);
const planDetailLoading = ref(false);
type EntrustSample = { id: string; code: string; name: string; kind: string; status: string; container?: string; amountText?: string; planId?: string; planNo?: string; planStatus?: string };
const entrustSamples = ref<EntrustSample[]>([]);
const samplesLoading = ref(false);
const checkedSamples = ref<string[]>([]);
const samplePoint = reactive<Record<string, string>>({});

/** 闭环：采样计划 → 委托单 / 检测任务，都带单号，回去能直接看到同一张单 */
function goEntrust(id: string, no: string) {
  location.hash = `#/admin/lims/entrusts?entrust=${id}&entrustNo=${encodeURIComponent(no || '')}`;
}
function goTasks(id: string, no: string) {
  location.hash = `#/admin/lims/tasks?entrust=${id}&entrustNo=${encodeURIComponent(no || '')}`;
}

const create = reactive({
  open: false, busy: false, entrustId: '', planDate: '', startTime: '09:00', endTime: '12:00',
  leaderId: '', vehicleId: '', memberIds: [] as string[], pointIds: [] as string[], instrumentIds: [] as string[],
  containerPlan: '', preservation: '', requirement: '',
  conflicts: [] as Conflict[], warnings: [] as string[], forceReason: '', showForce: false,
});
const confirmForm = reactive({ open: false, busy: false, plan: null as Plan | null, monitoringDate: '', confirmerName: '', samplerName: '', productionDevice: '', envFacility: '', designLoad: '', actualLoad: '', gps: '' });

const say = (v: string) => { toast.value = v; window.setTimeout(() => { toast.value = ''; }, 3600); };

const counts = computed(() => {
  const c: Record<string, number> = { all: plans.value.length };
  for (const p of plans.value) c[p.status] = (c[p.status] ?? 0) + 1;
  return c;
});
const shown = computed(() => {
  const k = keyword.value.trim();
  return plans.value.filter((p) => {
    if (statusFilter.value !== 'all' && p.status !== statusFilter.value) return false;
    if (!k) return true;
    return [p.no, p.entrustNo, p.client, p.leaderName, p.memberNames, p.vehicle, p.instrumentNames, p.pointNames]
      .some((v) => String(v ?? '').includes(k));
  });
});

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init });
  if (!r.ok) {
    let message = `HTTP ${r.status}`;
    let body: any = null;
    try { body = await r.json(); message = body?.message || message; } catch { /* 忽略 */ }
    const err = new Error(Array.isArray(message) ? message.join('；') : message) as Error & { body?: any };
    err.body = body;
    throw err;
  }
  return r.json();
}
async function load() {
  loading.value = true; error.value = '';
  try {
    const [meta, list] = await Promise.all([
      request<any>('/api/admin/lims/sampling/meta'),
      request<any>('/api/admin/lims/sampling/plans'),
    ]);
    points.value = meta.points ?? [];
    entrusts.value = meta.entrusts ?? [];
    people.value = meta.people ?? [];
    vehicles.value = meta.vehicles ?? [];
    instruments.value = meta.instruments ?? [];
    plans.value = list.rows ?? [];
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败';
  } finally {
    loading.value = false;
  }
}

function resetCreate() {
  const first = people.value[0];
  Object.assign(create, {
    open: true, busy: false, entrustId: entrusts.value[0]?.id ?? '',
    planDate: new Date().toISOString().slice(0, 10), startTime: '09:00', endTime: '12:00',
    leaderId: first?.id ?? '', vehicleId: vehicles.value[0]?.id ?? '',
    memberIds: first ? [first.id] : [], pointIds: [], instrumentIds: [],
    containerPlan: '', preservation: '', requirement: '',
    conflicts: [], warnings: [], forceReason: '', showForce: false,
  });
  entrustSamples.value = [];
  checkedSamples.value = [];
}
function openCreate() { resetCreate(); void loadEntrustSamples(create.entrustId); }

/** 选委托后把这张单下的样品拉出来：已经上过别的计划的默认不勾，避免一管样品被两张计划采两次 */
async function loadEntrustSamples(entrustId: string) {
  entrustSamples.value = [];
  checkedSamples.value = [];
  for (const k of Object.keys(samplePoint)) delete samplePoint[k];
  if (!entrustId) return;
  samplesLoading.value = true;
  try {
    const res = await request<{ rows: EntrustSample[] }>(`/api/admin/lims/sampling/entrusts/${entrustId}/samples`);
    entrustSamples.value = res.rows ?? [];
    const picked: string[] = [];
    for (const s of entrustSamples.value) {
      if (!s.planId) picked.push(s.id);
      samplePoint[s.id] = create.pointIds[0] || points.value[0]?.id || '';
    }
    checkedSamples.value = [...new Set(picked)];
  } catch (e) {
    say(e instanceof Error ? e.message : '样品加载失败');
  } finally {
    samplesLoading.value = false;
  }
}
function toggleSample(id: string) {
  const i = checkedSamples.value.indexOf(id);
  if (i >= 0) checkedSamples.value.splice(i, 1); else checkedSamples.value.push(id);
}
function samplePlanLabel(s: EntrustSample) {
  if (!s.planId) return '';
  return `已在 ${s.planNo || '计划'}（${s.planStatus || ''}）`;
}
function pointOptions() {
  const picked = points.value.filter((p) => create.pointIds.includes(p.id));
  return picked.length ? picked : points.value;
}
function selectUnplanned() { checkedSamples.value = entrustSamples.value.filter((s) => !s.planId).map((s) => s.id); }
function selectAllSamples() { checkedSamples.value = entrustSamples.value.map((s) => s.id); }
async function openDetail(p: Plan) {
  detail.value = p;
  planDetail.value = null;
  planDetailLoading.value = true;
  adjustOpen.value = false;
  void loadEntrustSamples(p.entrustId);
  try {
    planDetail.value = await request(`/api/admin/lims/sampling/plans/${p.id}`);
  } catch (e) {
    say(e instanceof Error ? e.message : '详情加载失败');
  } finally {
    planDetailLoading.value = false;
  }
}

/* 待执行的计划要能改"这趟到底采哪几管、各去哪个点"：现场临时加减一管是常事，
   别逼用户取消重排（取消就换单号，客户对不上）。改了写审计，样品清单立即刷新。 */
const adjustOpen = ref(false);
const adjustBusy = ref(false);
const adjustRows = ref<Array<{ id: string; code: string; name: string; checked: boolean; pointId: string; busyText: string }>>([]);
function startAdjust() {
  if (!planDetail.value || detail.value?.status !== 'planned') return;
  const cur = new Map<string, string>();
  for (const s of planDetail.value.samples) cur.set(String(s.id), String(s.pointId ?? ''));
  const pts = planDetail.value.points;
  adjustRows.value = entrustSamples.value.map((s) => {
    const onThis = cur.has(s.id);
    const other = !onThis && s.planId && s.planId !== planDetail.value!.plan.id
      && ['planned', 'executing', 'submitted'].includes(String(s.planStatus ?? ''));
    return {
      id: s.id, code: s.code, name: s.name, checked: onThis,
      pointId: cur.get(s.id) || pts[0]?.id || '',
      busyText: other ? `已在 ${s.planNo || '另一张计划'}` : '',
    };
  });
  adjustOpen.value = true;
}
function toggleAdjustRow(id: string) {
  const row = adjustRows.value.find((r) => r.id === id);
  if (row) row.checked = !row.checked;
}
async function saveAdjust() {
  if (!planDetail.value || !detail.value) return;
  const picked = adjustRows.value.filter((r) => r.checked);
  if (!picked.length) { say('至少要保留 1 件样品，全撤请把计划改成已取消'); return; }
  adjustBusy.value = true;
  try {
    const res = await request<any>(`/api/admin/lims/sampling/plans/${detail.value.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ samples: picked.map((r) => ({ sampleId: r.id, pointId: r.pointId })) }),
    });
    const bits: string[] = [];
    if (res?.samples?.added?.length) bits.push(`加入 ${res.samples.added.join('、')}`);
    if (res?.samples?.removed?.length) bits.push(`移出 ${res.samples.removed.join('、')}`);
    say(bits.length ? `已调整：${bits.join('；')}` : '样品没有变化');
    adjustOpen.value = false;
    await openDetail(detail.value);
    await load();
  } catch (e) {
    say(e instanceof Error ? e.message : '调整失败');
  } finally {
    adjustBusy.value = false;
  }
}
watch(() => create.entrustId, (id) => { if (create.open) void loadEntrustSamples(id); });
watch(() => [...create.pointIds], (ids) => {
  if (!ids.length) return;
  for (const k of Object.keys(samplePoint)) if (!ids.includes(samplePoint[k])) samplePoint[k] = ids[0];
});
function toggle(list: string[], id: string) {
  const i = list.indexOf(id);
  if (i >= 0) list.splice(i, 1); else list.push(id);
}
function addPerson(id: string) {
  if (!create.memberIds.includes(id)) create.memberIds.push(id);
  create.leaderId = id;
}
function windowText(p: Plan) {
  if (!p.startTime && !p.endTime) return '整天';
  return `${p.startTime || '—'}–${p.endTime || '—'}`;
}
function instrumentText(p: Plan) {
  if (!p.instrumentNames) return '—';
  const list = p.instrumentNames.split('；').filter(Boolean);
  return list.length > 2 ? `${list.slice(0, 2).join('；')} 等 ${list.length} 台` : list.join('；');
}

async function submitCreate(force = false) {
  if (!create.entrustId || !create.planDate || !create.startTime || !create.endTime) { say('委托、日期和起止时间必填'); return; }
  if (!create.leaderId || !create.pointIds.length) { say('请选择采样组长和至少一个采样点'); return; }
  if (!checkedSamples.value.length) { say('请勾选本趟要采的样品（表里每管样品都要落到一个点）'); return; }
  if (force && create.forceReason.trim().length < 4) { say('强制排单必须写调度说明（至少 4 个字）'); return; }
  create.busy = true;
  try {
    const res = await request<any>('/api/admin/lims/sampling/plans', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        entrustId: create.entrustId, planDate: create.planDate, startTime: create.startTime, endTime: create.endTime,
        leaderId: create.leaderId, memberIds: create.memberIds, pointIds: create.pointIds,
        vehicleId: create.vehicleId || undefined, instrumentIds: create.instrumentIds,
        samples: checkedSamples.value.map((sid) => ({
          sampleId: sid,
          pointId: create.pointIds.includes(samplePoint[sid]) ? samplePoint[sid] : create.pointIds[0],
        })),
        containerPlan: create.containerPlan, preservation: create.preservation, requirement: create.requirement,
        force, overrideReason: create.forceReason.trim(),
      }),
    });
    create.open = false;
    const warned = res.warnings?.length ? `（${res.warnings.join('；')}）` : '';
    say(`采样计划 ${res.no} 已排入${warned}`);
    await load();
  } catch (e) {
    const body = (e as any).body;
    if (body?.conflicts?.length) {
      create.conflicts = body.conflicts;
      create.showForce = true;
      say('该时间窗资源冲突，请调整时间或填写调度说明强制排单');
    } else {
      say(e instanceof Error ? e.message : '创建失败');
    }
  } finally {
    create.busy = false;
  }
}

async function begin(p: Plan) {
  try {
    await request(`/api/admin/lims/sampling/plans/${p.id}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'executing' }) });
    say('已开始采样'); await load();
  } catch (e) { say(e instanceof Error ? e.message : '操作失败'); }
}
async function cancel(p: Plan) {
  if (!window.confirm(`取消采样计划 ${p.no}？取消后不再占用人员和车辆。`)) return;
  try {
    await request(`/api/admin/lims/sampling/plans/${p.id}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'cancelled' }) });
    say('计划已取消'); await load();
  } catch (e) { say(e instanceof Error ? e.message : '操作失败'); }
}
async function checkPlan(p: Plan) {
  try {
    await request(`/api/admin/lims/sampling/plans/${p.id}/status`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'checked' }) });
    say('采样审核已通过'); await load();
    if (detail.value?.id === p.id) await openDetail(p);
  } catch (e) { say(e instanceof Error ? e.message : '审核失败'); }
}
function openConfirm(p: Plan) {
  Object.assign(confirmForm, {
    open: true, busy: false, plan: p,
    monitoringDate: p.fieldConfirm?.monitoringDate || p.planDate,
    confirmerName: p.fieldConfirm?.confirmerName || '',
    samplerName: p.fieldConfirm?.samplerName || p.leaderName,
    productionDevice: p.fieldConfirm?.productionDevice || '', envFacility: p.fieldConfirm?.envFacility || '',
    designLoad: p.fieldConfirm?.designLoad || '', actualLoad: p.fieldConfirm?.actualLoad || '', gps: p.fieldConfirm?.gps || '',
  });
}
async function submitConfirm() {
  if (!confirmForm.plan) return;
  if (!confirmForm.monitoringDate || !confirmForm.confirmerName || !confirmForm.samplerName) { say('监测日期、现场确认人和采样人员必填'); return; }
  confirmForm.busy = true;
  try {
    await request(`/api/admin/lims/sampling/plans/${confirmForm.plan.id}/status`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'submitted', fieldConfirm: {
        monitoringDate: confirmForm.monitoringDate, confirmerName: confirmForm.confirmerName, samplerName: confirmForm.samplerName,
        productionDevice: confirmForm.productionDevice, envFacility: confirmForm.envFacility,
        designLoad: confirmForm.designLoad, actualLoad: confirmForm.actualLoad, gps: confirmForm.gps,
      } }),
    });
    confirmForm.open = false;
    say('现场信息已提交，等待采样审核'); await load();
  } catch (e) { say(e instanceof Error ? e.message : '提交失败'); } finally { confirmForm.busy = false; }
}
function rowTone(p: Plan) {
  if (p.status === 'cancelled') return 'idle';
  if (p.status === 'checked') return 'ok';
  if (p.status === 'submitted') return 'info';
  if (p.status === 'executing') return 'warn';
  return 'plan';
}
onMounted(load);
</script>

<template>
  <div class="sp-page">
    <header class="sp-head">
      <div>
        <div class="eyebrow">FIELD / SAMPLING</div>
        <h2>采样排单</h2>
        <p>一张表看全：哪天几点、谁去、开哪辆车、带哪些仪器、采哪些点、用什么容器怎么保存；人员车辆仪器撞车当场拦。</p>
      </div>
      <div class="sp-head-ops">
        <span v-if="counts.all" class="sp-total">共 {{ counts.all }} 条计划</span>
        <button class="btn ghost" type="button" @click="load">刷新</button>
        <button class="btn primary" type="button" @click="openCreate">＋ 新建采样计划</button>
      </div>
    </header>

    <div v-if="error" class="sp-error">{{ error }}</div>

    <div class="sp-toolbar">
      <div class="sp-chips">
        <button type="button" class="chip" :class="{ on: statusFilter === 'all' }" @click="statusFilter = 'all'">全部 {{ counts.all ?? 0 }}</button>
        <button v-for="(label, key) in STATUS" :key="key" type="button" class="chip" :class="{ on: statusFilter === key }" @click="statusFilter = key">
          {{ label }} {{ counts[key] ?? 0 }}
        </button>
      </div>
      <input v-model="keyword" class="sp-search" placeholder="搜单号 / 委托 / 客户 / 组长 / 车牌 / 仪器">
    </div>

    <div class="sp-table-wrap">
      <table class="sp-table">
        <colgroup>
          <col style="width:11%"><col style="width:14%"><col style="width:9.5%"><col style="width:10%">
          <col style="width:13.5%"><col style="width:8.5%"><col style="width:13.5%"><col style="width:8%"><col style="width:13%">
        </colgroup>
        <thead>
          <tr>
            <th>采样单号</th>
            <th>客户 / 样品</th>
            <th>计划时间</th>
            <th>组长 · 人员</th>
            <th>车辆 / 仪器</th>
            <th>采样点</th>
            <th>容器 / 保存</th>
            <th>状态</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in shown" :key="p.id" :class="{ off: p.status === 'cancelled' }">
            <td>
              <b class="mono">{{ p.no }}</b>
              <div class="sub"><a class="link" :title="'打开委托单'" @click.stop="goEntrust(p.entrustId, p.entrustNo)">{{ p.entrustNo }}</a></div>
            </td>
            <td>
              <div class="client ellipsis" :title="p.client">{{ p.client }}</div>
              <div class="sub">样品 {{ p.sampleCount ?? '—' }} 件</div>
            </td>
            <td>
              <div>{{ p.planDate }}</div>
              <div class="sub" :class="{ warnText: p.status === 'planned' }">{{ windowText(p) }}</div>
            </td>
            <td>
              <div>{{ p.leaderName }}</div>
              <div class="sub ellipsis" :title="p.memberNames || ''">{{ p.memberNames || `${p.memberCount} 人` }}</div>
            </td>
            <td>
              <div class="ellipsis" :title="p.vehicle || ''">{{ p.vehicle || '未排车' }}</div>
              <div class="sub ellipsis" :title="p.instrumentNames || ''">{{ instrumentText(p) }}</div>
            </td>
            <td>
              <div class="ellipsis" :title="p.pointNames || ''">{{ p.pointNames?.split('、')[0] || '—' }}</div>
              <div class="sub">{{ p.pointCount }} 个点</div>
            </td>
            <td>
              <div class="clamp2" :title="`${p.containerPlan || ''}｜${p.preservation || ''}`">{{ p.containerPlan || '—' }}</div>
              <div class="sub ellipsis" :title="p.preservation || ''">{{ p.preservation || '未填保存条件' }}</div>
            </td>
            <td>
              <span class="badge" :class="rowTone(p)">{{ STATUS[p.status] || p.status }}</span>
              <div v-if="p.conflictOverride" class="sub bad">强制排单</div>
            </td>
            <td class="ops">
              <button type="button" class="btn mini ghost" @click="openDetail(p)">详情</button>
              <button v-if="p.status === 'planned'" type="button" class="btn mini primary" @click="begin(p)">开始采样</button>
              <button v-if="p.status === 'executing'" type="button" class="btn mini primary" @click="openConfirm(p)">现场确认</button>
              <button v-if="p.status === 'submitted'" type="button" class="btn mini primary" @click="checkPlan(p)">审核通过</button>
            </td>
          </tr>
          <tr v-if="!shown.length">
            <td colspan="9" class="empty">{{ loading ? '加载中…' : '没有符合条件的采样计划' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 明细抽屉 -->
    <div v-if="detail" class="drawer-mask" @click.self="detail = null">
      <aside class="drawer">
        <header class="drawer-head">
          <div>
            <h3>{{ detail.no }} <span class="badge" :class="rowTone(detail)">{{ STATUS[detail.status] }}</span></h3>
            <p>{{ detail.client }} · <a class="link" @click="goEntrust(detail.entrustId, detail.entrustNo)">{{ detail.entrustNo }}</a></p>
          </div>
          <button type="button" class="x" @click="detail = null">×</button>
        </header>
        <div class="drawer-body">
          <section>
            <h4>排单信息</h4>
            <div class="grid">
              <div class="kv"><span>计划日期</span><b>{{ detail.planDate }}</b></div>
              <div class="kv"><span>时间窗</span><b>{{ windowText(detail) }}</b></div>
              <div class="kv"><span>采样组长</span><b>{{ detail.leaderName }}</b></div>
              <div class="kv"><span>随行人员</span><b>{{ detail.memberNames || '—' }}</b></div>
              <div class="kv"><span>车辆</span><b>{{ detail.vehicle || '未排车' }}</b></div>
              <div class="kv"><span>样品数</span><b>{{ detail.sampleCount ?? '—' }}</b></div>
              <div class="kv wide"><span>携带仪器</span><b>{{ detail.instrumentNames || '未安排' }}</b></div>
              <div class="kv wide"><span>采样点</span><b>{{ detail.pointNames || '—' }}</b></div>
              <div class="kv wide"><span>容器与保护剂</span><b>{{ detail.containerPlan || '—' }}</b></div>
              <div class="kv wide"><span>保存条件</span><b>{{ detail.preservation || '—' }}</b></div>
              <div class="kv wide"><span>现场要求</span><b>{{ detail.requirement || '—' }}</b></div>
              <div v-if="detail.conflictOverride" class="kv wide"><span>强制排单说明</span><b class="bad">{{ detail.overrideReason || '—' }}</b></div>
            </div>
          </section>
          <section>
            <h4>
              样品清单 <span class="sub">{{ planDetail?.samples.length ?? detail.sampleCount ?? 0 }} 件</span>
              <button v-if="detail.status === 'planned' && !adjustOpen" type="button" class="mini" @click="startAdjust">调整样品</button>
            </h4>
            <div v-if="adjustOpen" class="adj-box">
              <p class="adj-tip">勾选这趟实际要采的样品，并给每件指定本计划里的采样点；已排在其它未完成计划的样品保存时会被拒。</p>
              <div class="adj-list">
                <label v-for="r in adjustRows" :key="r.id" class="adj-row">
                  <input type="checkbox" :checked="r.checked" @change="toggleAdjustRow(r.id)" />
                  <span class="adj-code mono">{{ r.code }}</span>
                  <span class="adj-name ellipsis" :title="r.name">{{ r.name }}</span>
                  <select v-model="r.pointId" :disabled="!r.checked" class="adj-point">
                    <option v-for="pt in planDetail?.points" :key="pt.id" :value="pt.id">{{ pt.code }} {{ pt.name }}</option>
                  </select>
                  <em v-if="r.busyText" class="adj-warn">{{ r.busyText }}</em>
                </label>
              </div>
              <div class="adj-actions">
                <span class="sub">{{ adjustRows.filter((r) => r.checked).length }} / {{ adjustRows.length }} 件已选</span>
                <button type="button" class="btn ghost" @click="adjustOpen = false">取消</button>
                <button type="button" class="btn" :disabled="adjustBusy" @click="saveAdjust">{{ adjustBusy ? '保存中…' : '保存调整' }}</button>
              </div>
            </div>
            <div v-if="planDetailLoading" class="empty-box">样品加载中…</div>
            <div v-else-if="!adjustOpen && planDetail && planDetail.samples.length" class="sd-table-wrap">
              <table class="sd-table">
                <colgroup><col style="width:26%"><col style="width:30%"><col style="width:26%"><col style="width:18%"></colgroup>
                <thead><tr><th>样品编号</th><th>样品名称</th><th>采样点</th><th>采集</th></tr></thead>
                <tbody>
                  <tr v-for="s in planDetail.samples" :key="s.id">
                    <td class="mono">{{ s.code }}</td>
                    <td class="ellipsis" :title="`${s.name}${s.amountText ? ' · ' + s.amountText : ''}`">{{ s.name }}<small v-if="s.kind && s.kind !== 'normal'">（{{ s.kind }}）</small></td>
                    <td class="ellipsis" :title="s.pointName || ''">{{ s.pointCode ? `${s.pointCode} ${s.pointName}` : '未分配点位' }}</td>
                    <td>
                      <template v-if="s.collectedAt"><b class="mono">{{ s.collectedAt }}</b><small class="sub">{{ s.collectedBy || '' }}</small></template>
                      <span v-else class="sub">尚未回写</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-else-if="!adjustOpen" class="empty-box">这张计划还没有挂样品；审核通过后不会回写采集信息。</div>
          </section>
          <section>
            <h4>现场确认</h4>
            <div v-if="detail.fieldConfirm" class="grid">
              <div class="kv"><span>监测日期</span><b>{{ detail.fieldConfirm.monitoringDate || '—' }}</b></div>
              <div class="kv"><span>确认人</span><b>{{ detail.fieldConfirm.confirmerName || '—' }}</b></div>
              <div class="kv"><span>采样人员</span><b>{{ detail.fieldConfirm.samplerName || '—' }}</b></div>
              <div class="kv"><span>GPS</span><b>{{ detail.fieldConfirm.gps || '—' }}</b></div>
              <div class="kv"><span>生产设备</span><b>{{ detail.fieldConfirm.productionDevice || '—' }}</b></div>
              <div class="kv"><span>环保设施</span><b>{{ detail.fieldConfirm.envFacility || '—' }}</b></div>
              <div class="kv"><span>设计负荷</span><b>{{ detail.fieldConfirm.designLoad || '—' }}</b></div>
              <div class="kv"><span>实际负荷</span><b>{{ detail.fieldConfirm.actualLoad || '—' }}</b></div>
              <div class="kv wide"><span>提交时间</span><b>{{ detail.submittedAt || '—' }}</b></div>
            </div>
            <div v-else class="empty-box">尚未提交现场确认，执行人完成现场后从列表填。</div>
          </section>
        </div>
        <footer class="drawer-foot">
          <button v-if="detail.status === 'planned'" type="button" class="btn ghost" @click="cancel(detail); detail = null">取消计划</button>
          <button v-if="detail.status === 'executing'" type="button" class="btn primary" @click="openConfirm(detail); detail = null">填写现场确认</button>
          <button v-if="detail.status === 'submitted'" type="button" class="btn primary" @click="checkPlan(detail); detail = null">审核通过</button>
          <button v-if="['submitted', 'checked'].includes(detail.status)" type="button" class="btn ghost" @click="goTasks(detail.entrustId, detail.entrustNo)">去检测任务</button>
          <button type="button" class="btn ghost" @click="detail = null">关闭</button>
        </footer>
      </aside>
    </div>

    <!-- 新建计划 -->
    <div v-if="create.open" class="mask" @click.self="create.open = false">
      <div class="dialog">
        <header><b>新建采样计划</b><button type="button" class="x" @click="create.open = false">×</button></header>
        <div class="dialog-body">
          <div class="two">
            <label>关联采样委托
              <select v-model="create.entrustId">
                <option v-for="e in entrusts" :key="e.id" :value="e.id">{{ e.no }} · {{ e.client }}</option>
              </select>
            </label>
            <label>计划日期<input v-model="create.planDate" type="date"></label>
          </div>
          <div class="two">
            <label>开始时间<input v-model="create.startTime" type="time"></label>
            <label>结束时间<input v-model="create.endTime" type="time"></label>
          </div>
          <div class="two">
            <label>采样组长
              <select v-model="create.leaderId">
                <option v-for="p in people" :key="p.id" :value="p.id">{{ p.name }} · {{ p.account }}</option>
              </select>
            </label>
            <label>车辆
              <select v-model="create.vehicleId">
                <option value="">暂不排车</option>
                <option v-for="v in vehicles" :key="v.id" :value="v.id">{{ v.plateNo }}{{ v.model ? ` · ${v.model}` : '' }}</option>
              </select>
            </label>
          </div>
          <label>随行人员
            <div class="checks">
              <button v-for="p in people" :key="p.id" type="button" :class="{ chosen: create.memberIds.includes(p.id) }" @click="addPerson(p.id)">{{ p.name }}</button>
            </div>
          </label>
          <label>携带仪器
            <div class="checks scroll">
              <button v-for="i in instruments" :key="i.id" type="button" :class="{ chosen: create.instrumentIds.includes(i.id) }" @click="toggle(create.instrumentIds, i.id)">
                {{ i.code }} {{ i.name }}<small v-if="i.calibrateDue">（校准至 {{ i.calibrateDue }}）</small>
              </button>
            </div>
          </label>
          <label>采样点
            <div class="points">
              <button v-for="p in points" :key="p.id" type="button" :class="{ chosen: create.pointIds.includes(p.id) }" @click="toggle(create.pointIds, p.id)">
                <b>{{ p.code }} · {{ p.name }}</b><small>{{ p.address }}</small>
              </button>
            </div>
          </label>

          <section class="pick-samples">
            <div class="ps-head">
              <b>本趟样品</b>
              <span class="ps-count">{{ checkedSamples.length }} / {{ entrustSamples.length }} 件已选</span>
              <button type="button" class="btn mini ghost" @click="selectUnplanned">只选未排的</button>
              <button type="button" class="btn mini ghost" @click="selectAllSamples">全选</button>
            </div>
            <div v-if="samplesLoading" class="ps-empty">样品加载中…</div>
            <div v-else-if="!entrustSamples.length" class="ps-empty">这张委托还没有样品，先接样再来排采样。</div>
            <div v-else class="ps-list">
              <div v-for="s in entrustSamples" :key="s.id" class="ps-row" :class="{ picked: checkedSamples.includes(s.id) }">
                <input type="checkbox" :checked="checkedSamples.includes(s.id)" @change="toggleSample(s.id)">
                <div class="ps-name">
                  <b class="mono">{{ s.code }}</b>
                  <span class="ellipsis">{{ s.name }}</span>
                  <small v-if="s.planId" class="planned">{{ samplePlanLabel(s) }}</small>
                </div>
                <select v-model="samplePoint[s.id]" :disabled="!checkedSamples.includes(s.id)">
                  <option v-for="p in pointOptions()" :key="p.id" :value="p.id">{{ p.code }} · {{ p.name }}</option>
                </select>
              </div>
            </div>
            <div class="ps-tip">每管样品落到具体点位；采样审核通过后，计划时间、点位坐标与采样人会自动回写到样品档案。</div>
          </section>
          <div class="two">
            <label>容器与保护剂<input v-model="create.containerPlan" placeholder="500mL 玻璃瓶 ×6，硝酸酸化至 pH<2"></label>
            <label>保存条件<input v-model="create.preservation" placeholder="4℃ 避光，24h 内送检"></label>
          </div>
          <label>现场注意事项<input v-model="create.requirement" placeholder="上风向先采空白，设备稳定后开始"></label>

          <div v-if="create.showForce" class="conflict">
            <b>该时间窗资源冲突</b>
            <ul>
              <li v-for="(c, i) in create.conflicts" :key="i">
                {{ TYPE_LABEL[c.type] || c.type }}「{{ c.resource }}」已被
                <template v-for="(p, j) in c.plans" :key="p.no">{{ j ? '、' : '' }}{{ p.no }}（{{ p.planDate }} {{ p.startTime || '整天' }}–{{ p.endTime || '' }}）</template>
              </li>
            </ul>
            <label>强制排单说明（至少 4 个字）
              <input v-model="create.forceReason" placeholder="例如：另一组改走备用车，已与客户确认">
            </label>
          </div>
        </div>
        <footer>
          <button type="button" class="btn ghost" @click="create.open = false">取消</button>
          <button v-if="create.showForce" type="button" class="btn danger" :disabled="create.busy" @click="submitCreate(true)">强制排单</button>
          <button v-else type="button" class="btn primary" :disabled="create.busy" @click="submitCreate(false)">排入计划</button>
        </footer>
      </div>
    </div>

    <!-- 现场确认 -->
    <div v-if="confirmForm.open" class="mask" @click.self="confirmForm.open = false">
      <div class="dialog">
        <header><b>现场确认 · {{ confirmForm.plan?.no }}</b><button type="button" class="x" @click="confirmForm.open = false">×</button></header>
        <div class="dialog-body">
          <div class="hint">提交后计划进入采样审核，现场确认内容写入审计记录，不能再改。</div>
          <div class="two">
            <label>监测日期<input v-model="confirmForm.monitoringDate" type="date"></label>
            <label>GPS 坐标<input v-model="confirmForm.gps" placeholder="116.481,39.985"></label>
          </div>
          <div class="two">
            <label>现场确认人<input v-model="confirmForm.confirmerName"></label>
            <label>采样人员<input v-model="confirmForm.samplerName"></label>
          </div>
          <div class="two">
            <label>生产设备<input v-model="confirmForm.productionDevice"></label>
            <label>环保设施<input v-model="confirmForm.envFacility"></label>
          </div>
          <div class="two">
            <label>设计负荷<input v-model="confirmForm.designLoad"></label>
            <label>实际负荷<input v-model="confirmForm.actualLoad"></label>
          </div>
        </div>
        <footer>
          <button type="button" class="btn ghost" @click="confirmForm.open = false">取消</button>
          <button type="button" class="btn primary" :disabled="confirmForm.busy" @click="submitConfirm">提交审核</button>
        </footer>
      </div>
    </div>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.link { color: #105686; cursor: pointer; text-decoration: none; border-bottom: 1px dashed rgba(16,86,134,.45); }
.link:hover { color: #0b4270; border-bottom-style: solid; }
.sp-page{color:#173a56}
.eyebrow{font-size:11px;letter-spacing:.14em;color:#3d91bb;font-weight:600}
.sp-head{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;margin-bottom:14px}
.sp-head h2{margin:4px 0 6px;font-size:24px;color:#102f49}
.sp-head p{margin:0;color:#607e95;font-size:13px;max-width:760px;line-height:1.6}
.sp-head-ops{display:flex;gap:8px;align-items:center}
.sp-total{font-size:12px;color:#64748b}
.sp-error{padding:10px 12px;background:#fff0ef;color:#a43838;border-radius:8px;margin-bottom:10px;font-size:13px}
.sp-toolbar{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:10px;flex-wrap:wrap}
.sp-chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{height:28px;padding:0 11px;border-radius:999px;border:1px solid #e2e8f0;background:#fff;color:#475569;font-size:12px;cursor:pointer}
.chip.on{background:#eef4ff;border-color:#bfd3ff;color:#1d4ed8;font-weight:600}
.sp-search{height:32px;width:320px;border:1px solid #d7e4ee;border-radius:8px;padding:0 12px;font-size:13px;color:#1f3b55;background:#fff}
.sp-table-wrap{background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:auto}
.sp-table{width:100%;border-collapse:collapse;font-size:12.5px;table-layout:fixed}
.sp-table th{background:#f8fafc;text-align:left;font-weight:600;color:#5c7183;padding:8px;border-bottom:1px solid #e6edf4;white-space:nowrap}
.sp-table td{padding:8px;border-bottom:1px solid #f0f4f8;vertical-align:top;color:#1f3b55}
.sp-table tr.off td{opacity:.55}
.sp-table th:last-child,.sp-table td:last-child{position:sticky;right:0;background:#fff;box-shadow:-6px 0 8px -8px rgba(15,32,48,.18)}
.sp-table thead th:last-child{background:#f8fafc;z-index:2}
.sp-table td .ellipsis{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.clamp2{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.45;max-height:36px}
.sp-table td.ops{white-space:nowrap}
.sp-table td.ops .btn{margin-right:4px}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#116b98}
.sub{font-size:11.5px;color:#7a8fa2;margin-top:2px}
.client{font-weight:600}
.warnText{color:#b54708}
.bad{color:#b42318}
.empty{text-align:center;color:#94a3b8;padding:26px 10px!important}
.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;white-space:nowrap}
.badge.plan{background:#eef2f7;color:#475569}
.badge.warn{background:#fef0c7;color:#b54708}
.badge.info{background:#e8f1ff;color:#1d4ed8}
.badge.ok{background:#e7f6ec;color:#067647}
.badge.idle{background:#f1f5f9;color:#94a3b8}
.btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid #d7e4ee;background:#fff;color:#2b4a66;font-size:13px;cursor:pointer}
.btn.primary{background:#2563eb;border-color:#2563eb;color:#fff}
.btn.danger{background:#dc2626;border-color:#dc2626;color:#fff}
.btn.ghost{background:#fff}
.btn.mini{height:26px;padding:0 9px;font-size:12px}
.btn:disabled{opacity:.6;cursor:default}
.mask,.drawer-mask{position:fixed;inset:0;background:#08223899;display:flex;z-index:90}
.mask{align-items:center;justify-content:center}
.drawer-mask{justify-content:flex-end}
.dialog{width:min(720px,94vw);max-height:90vh;display:flex;flex-direction:column;background:#fff;border-radius:12px;box-shadow:0 20px 55px #061c2b66}
.dialog header,.dialog footer{padding:14px 18px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #e4ecf1}
.dialog footer{border-top:1px solid #e4ecf1;border-bottom:0;justify-content:flex-end;gap:8px}
.dialog-body{padding:16px 18px;display:flex;flex-direction:column;gap:12px;overflow:auto}
.dialog-body label{font-size:12px;color:#567287;display:flex;flex-direction:column;gap:5px}
.dialog-body input,.dialog-body select{height:34px;border:1px solid #d1e0e9;border-radius:7px;padding:0 10px;color:#183b55;background:#fff;font-size:13px;color-scheme:light}
.dialog-body select{padding-right:30px;appearance:none;-webkit-appearance:none;line-height:normal;
  background-image:url("data:image/svg+xml;charset=utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.4 6 6.4l5-5' fill='none' stroke='%236b8ba5' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat:no-repeat;background-position:right 10px center}
.dialog-body select option{color:#183b55;background:#fff}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.checks{display:flex;gap:6px;flex-wrap:wrap}
.checks.scroll{max-height:112px;overflow:auto;padding:2px}
.checks button{border:1px solid #d7e4ee;background:#fff;border-radius:999px;padding:5px 10px;font-size:12px;color:#39566e;cursor:pointer}
.checks button.chosen{border-color:#2563eb;background:#eef4ff;color:#1d4ed8}
.checks small{color:#8aa0b3}
.points{display:grid;grid-template-columns:1fr 1fr;gap:8px;max-height:180px;overflow:auto}
.points button{text-align:left;display:flex;flex-direction:column;gap:3px;border:1px solid #d7e4ee;background:#fff;border-radius:8px;padding:8px 10px;font-size:12px;cursor:pointer;color:#39566e}
.points button.chosen{border-color:#2563eb;background:#eef4ff;color:#1d4ed8}
.points small{color:#8aa0b3}
.hint{padding:9px 11px;background:#f0f7fa;color:#527086;font-size:12px;border-radius:6px}
.conflict{margin-top:4px;padding:10px 12px;border:1px solid #f4c7c3;background:#fff5f4;border-radius:8px;font-size:12px;color:#7f1d1d;display:flex;flex-direction:column;gap:6px}
.conflict ul{margin:0;padding-left:18px;line-height:1.7}
.conflict label{color:#7f1d1d}
.conflict input{background:#fff}
.drawer{width:min(620px,96vw);height:100%;background:#fff;display:flex;flex-direction:column;box-shadow:-12px 0 40px #061c2b44}
.drawer-head{padding:16px 20px;border-bottom:1px solid #e6edf4;display:flex;justify-content:space-between;align-items:flex-start}
.drawer-head h3{margin:0 0 4px;font-size:17px;color:#102f49}
.drawer-head p{margin:0;font-size:12px;color:#64748b}
.drawer-body{padding:16px 20px;overflow:auto;display:flex;flex-direction:column;gap:16px}
.drawer-body h4{margin:0 0 8px;font-size:13px;color:#0f2e48}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.kv{border:1px solid #e8eef5;border-radius:8px;padding:7px 10px;display:flex;flex-direction:column;gap:3px;background:#fbfdff}
.kv.wide{grid-column:1/-1}
.kv span{font-size:11px;color:#7b8fa2}
.kv b{font-size:12.5px;color:#173a56;font-weight:600;line-height:1.5}
.empty-box{padding:18px;border:1px dashed #dbe6ef;border-radius:8px;color:#8aa0b3;font-size:12px;text-align:center}
.drawer-foot{padding:14px 20px;border-top:1px solid #e6edf4;display:flex;justify-content:flex-end;gap:8px}
.pick-samples{border:1px solid #e2ebf2;border-radius:9px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;background:#fbfdff}
.ps-head{display:flex;align-items:center;gap:8px;font-size:12px;color:#183b55}
.ps-head b{font-size:12.5px}
.ps-count{color:#64809a;margin-right:auto}
.ps-list{max-height:224px;overflow:auto;display:flex;flex-direction:column;gap:5px;padding-right:2px}
.ps-row{display:grid;grid-template-columns:18px minmax(0,1fr) 172px;align-items:center;gap:8px;padding:5px 8px;border:1px solid #e6eef5;border-radius:7px;background:#fff}
.ps-row.picked{border-color:#bfd4ff;background:#f5f9ff}
.ps-row input{width:14px;height:14px;accent-color:#2563eb;cursor:pointer}
.ps-name{display:flex;align-items:center;gap:8px;min-width:0;font-size:12px;color:#31506a}
.ps-name .mono{color:#0f2e48}
.ps-name .planned{color:#b45309;white-space:nowrap;font-size:11px}
.ps-row select{height:29px;border:1px solid #d1e0e9;border-radius:6px;padding:0 24px 0 8px;font-size:12px;color:#183b55;background:#fff;color-scheme:light;
  appearance:none;-webkit-appearance:none;
  background-image:url("data:image/svg+xml;charset=utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.4 6 6.4l5-5' fill='none' stroke='%236b8ba5' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat:no-repeat;background-position:right 8px center}
.ps-row select:disabled{background-color:#f4f8fb;color:#9fb2c2;cursor:not-allowed}
.ps-empty,.ps-tip{font-size:11.5px;color:#8aa0b3;line-height:1.6}
h4 .btn.mini{margin-left:8px;vertical-align:middle;font-weight:500}
.adj-box{margin-top:9px;padding:10px 11px;border:1px solid #dbe7f3;border-radius:10px;background:#f8fbff}
.adj-tip{margin:0 0 9px;font-size:11.5px;color:#5f7a90;line-height:1.6}
.adj-list{max-height:224px;overflow:auto;display:flex;flex-direction:column;gap:6px}
.adj-row{display:flex;align-items:center;gap:8px;padding:5px 7px;background:#fff;border:1px solid #e8eef5;border-radius:7px}
.adj-row:hover{border-color:#bcd6f7}
.adj-code{flex:0 0 104px;font-size:11.5px;color:#5f7a90}
.adj-name{flex:1 1 auto;min-width:0;font-size:12px;color:#173a56}
.adj-point{flex:0 0 132px;height:26px;border:1px solid #d7e4ee;border-radius:7px;background:#fff;color:#173a56;font-size:12px;padding:0 6px}
.adj-point:disabled{background:#f4f8fb;color:#9fb2c2}
.adj-warn{flex:0 0 auto;font-style:normal;font-size:10.5px;color:#b45309}
.adj-actions{display:flex;align-items:center;gap:8px;margin-top:10px}
.adj-actions .sub{margin-right:auto}
.sd-table-wrap{max-height:262px;overflow:auto;border:1px solid #e8eef5;border-radius:8px}
.sd-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px;color:#173a56}
.sd-table th{position:sticky;top:0;background:#f4f8fb;color:#5f7a90;font-weight:600;font-size:11.5px;text-align:left;padding:7px 9px;border-bottom:1px solid #e3ecf3;z-index:1}
.sd-table td{padding:7px 9px;border-bottom:1px solid #f0f5f9;vertical-align:top}
.sd-table tr:last-child td{border-bottom:0}
.sd-table td small{display:block;color:#7b8fa2;font-size:11px;margin-top:2px}
.sd-table .sub{font-size:11.5px;color:#7b8fa2}
.x{border:0;background:transparent;font-size:22px;line-height:1;color:#64748b;cursor:pointer}
.toast{position:fixed;right:24px;bottom:24px;background:#123d59;color:#fff;padding:11px 16px;border-radius:8px;z-index:120;font-size:13px;max-width:480px}
@media(max-width:900px){.grid{grid-template-columns:1fr}.sp-head{flex-direction:column}.sp-search{width:100%}.points{grid-template-columns:1fr}.two{grid-template-columns:1fr}}
</style>
