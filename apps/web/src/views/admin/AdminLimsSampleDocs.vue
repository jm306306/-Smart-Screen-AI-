<script setup lang="ts">
/**
 * 样品流转单据面板（后台「样品管理」页内三级页签）
 *
 * 三类单据、两条生效路径：
 *   领用出库 / 样品归还：样品管理员操作，提交即生效，样品状态随之变化；错开可"作废"回滚（需密码）。
 *   销毁申请：提交后进入待审批，样品被锁定（不能出库/归还/再次申请）；由另一名主管输密码签名审批，
 *            通过 → 样品"已销毁"，驳回 → 解锁回到原状态；审批前申请人可撤回。
 * 面板同时承担"超期未还"提醒：领用超过应还时间的样品一眼可见。
 */
import { computed, reactive, ref, watch } from 'vue';
import { limsApi, type SampleDocDetail, type SampleDocKind, type SampleDocRow, type SampleDocStatus } from './lims-api';

const props = defineProps<{ canMove: boolean; canDecide: boolean; meId: string; meName: string }>();
const emit = defineEmits<{ (e: 'changed'): void; (e: 'notify', msg: string): void }>();

const KIND: Record<SampleDocKind, string> = { outbound: '领用出库', return: '样品归还', dispose: '销毁申请' };
const STATUS: Record<SampleDocStatus, { label: string; tone: string }> = {
  pending: { label: '待审批', tone: 'wait' }, approved: { label: '已生效', tone: 'ok' },
  rejected: { label: '已驳回', tone: 'bad' }, void: { label: '已作废', tone: 'idle' },
};
const SAMPLE_STATUS: Record<string, string> = { sampled: '待接样', received: '待入库', stored: '在库', outbound: '已领用', completed: '已完成', destroyed: '已销毁', cancelled: '已取消' };
const METHODS = ['焚烧', '填埋', '回收处理', '退回客户', '中和/稀释后排放', '其他'];
const ACTION: Record<string, string> = {
  'sample_doc.dispose.apply': '提交销毁申请', 'sample_doc.dispose.approve': '审批通过（销毁生效）', 'sample_doc.dispose.reject': '审批驳回',
  'sample_doc.withdraw': '申请人撤回', 'sample_doc.void': '作废单据',
};

const items = ref<SampleDocRow[]>([]);
const pending = ref(0);
const overdue = ref(0);
const overdueList = ref<Array<{ id: string; code: string; name: string; holder: string | null; due_back_at: string; entrustNo: string; client: string; lateDays: number }>>([]);
const filter = reactive<{ kind: string; status: string; q: string }>({ kind: '', status: '', q: '' });
const loading = ref(false);
const showBoard = ref(false);

const detail = ref<SampleDocDetail | null>(null);
const detailLoading = ref(false);
const modal = ref<'' | 'outbound' | 'return' | 'dispose' | 'decide' | 'void'>('');
const busy = ref(false);
const error = ref('');
const password = ref('');
const opinion = ref('');
const voidReason = ref('');
const form = reactive<{ sampleIds: string[]; purpose: string; holder: string; dueBackAt: string; backTo: 'stored' | 'completed'; cond: 'intact' | 'damaged'; location: string; method: string; reason: string; note: string }>({
  sampleIds: [], purpose: '', holder: '', dueBackAt: '', backTo: 'stored', cond: 'intact', location: '', method: '', reason: '', note: '',
});

async function load() {
  loading.value = true;
  try {
    const r = await limsApi.sampleDocs({ kind: filter.kind, status: filter.status, q: filter.q, limit: 100 });
    items.value = r.items; pending.value = r.pending; overdue.value = r.overdue;
    if (overdue.value) {
      const b = await limsApi.sampleDocBoard();
      overdueList.value = b.overdue;
    } else overdueList.value = [];
  } catch (e: any) {
    emit('notify', e?.message || '单据列表加载失败');
  } finally { loading.value = false; }
}
watch(filter, load, { deep: true });
load();

function openCreate(kind: SampleDocKind, ids: string[]) {
  Object.assign(form, { sampleIds: ids, purpose: '', holder: props.meName, dueBackAt: defaultDue(), backTo: 'stored', cond: 'intact', location: '', method: '退回客户', reason: '', note: '' });
  password.value = ''; opinion.value = ''; error.value = '';
  modal.value = kind;
}
defineExpose({ openCreate, load, openDetail });

function defaultDue() {
  const d = new Date(Date.now() + 3 * 86400000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function submitCreate() {
  busy.value = true; error.value = '';
  try {
    const k = modal.value as SampleDocKind;
    const body: Record<string, unknown> = { sampleIds: form.sampleIds, note: form.note };
    if (k === 'outbound') Object.assign(body, { purpose: form.purpose, holder: form.holder, dueBackAt: form.dueBackAt });
    if (k === 'return') Object.assign(body, { backTo: form.backTo, cond: form.cond, location: form.location });
    if (k === 'dispose') Object.assign(body, { method: form.method, reason: form.reason });
    const r = await limsApi.createSampleDoc(k, body);
    emit('notify', `${KIND[k]} ${r.no} ${k === 'dispose' ? '已提交，等待主管审批' : '已生效'}`);
    modal.value = '';
    await load();
    await openDetail(r.id);
    emit('changed');
  } catch (e: any) { error.value = e?.message || '提交失败'; } finally { busy.value = false; }
}

async function openDetail(id: string) {
  detailLoading.value = true;
  try { detail.value = await limsApi.sampleDoc(id); } catch (e: any) { emit('notify', e?.message || '单据详情加载失败'); } finally { detailLoading.value = false; }
}

function openDecide() { password.value = ''; opinion.value = ''; error.value = ''; modal.value = 'decide'; }
function openVoid() { voidReason.value = ''; password.value = ''; error.value = ''; modal.value = 'void'; }

async function decide(verdict: 'approve' | 'reject') {
  if (!detail.value) return;
  if (verdict === 'reject' && !opinion.value.trim()) { error.value = '驳回必须填写意见'; return; }
  busy.value = true; error.value = '';
  try {
    await limsApi.decideSampleDoc(detail.value.id, verdict, password.value, opinion.value);
    emit('notify', verdict === 'approve' ? '销毁申请已批准，样品已销毁' : '销毁申请已驳回，样品已解锁');
    modal.value = '';
    await load(); await openDetail(detail.value.id); emit('changed');
  } catch (e: any) { error.value = e?.message || '审批失败'; } finally { busy.value = false; }
}

async function withdraw() {
  if (!detail.value) return;
  if (!confirm('撤回后样品解锁，可重新发起销毁申请。确认撤回？')) return;
  try {
    await limsApi.withdrawSampleDoc(detail.value.id);
    emit('notify', '销毁申请已撤回');
    await load(); await openDetail(detail.value.id); emit('changed');
  } catch (e: any) { emit('notify', e?.message || '撤回失败'); }
}

async function doVoid() {
  if (!detail.value) return;
  if (!voidReason.value.trim()) { error.value = '作废必须填写原因'; return; }
  busy.value = true; error.value = '';
  try {
    await limsApi.voidSampleDoc(detail.value.id, voidReason.value, password.value);
    emit('notify', '单据已作废，样品状态已回滚');
    modal.value = '';
    await load(); await openDetail(detail.value.id); emit('changed');
  } catch (e: any) { error.value = e?.message || '作废失败'; } finally { busy.value = false; }
}

const canDecideCurrent = computed(() => !!detail.value && detail.value.kind === 'dispose' && detail.value.status === 'pending' && props.canDecide && detail.value.applicant.id !== props.meId);
const canWithdrawCurrent = computed(() => !!detail.value && detail.value.status === 'pending' && detail.value.applicant.id === props.meId);
const canVoidCurrent = computed(() => !!detail.value && detail.value.status === 'approved' && detail.value.kind !== 'dispose' && props.canMove);
const MODAL_TITLE: Record<string, string> = { outbound: '领用出库', return: '样品归还', dispose: '销毁申请', decide: '审批销毁申请', void: '作废单据' };
const modalTitle = computed(() => MODAL_TITLE[modal.value] || '');
function fmt(s?: string | null) { return s ? String(s).replace('T', ' ').slice(0, 16) : '—'; }
function shortHash(h?: string | null) { return h ? `${h.slice(0, 10)}…${h.slice(-6)}` : '—'; }
</script>

<template>
  <div class="sfd">
    <!-- 提醒条：超期未还 / 待审批销毁 -->
    <div class="sfd-board">
      <span class="sfd-chip" :class="overdue ? 'wait' : 'ok'">超期未还 {{ overdue }}</span>
      <span class="sfd-chip" :class="pending ? 'bad' : 'ok'">待审批销毁 {{ pending }}</span>
      <button v-if="overdueList.length" class="link" @click="showBoard = !showBoard">{{ showBoard ? '收起超期清单' : '查看超期清单' }}</button>
      <span class="sfd-grow" />
      <span class="sfd-muted">出库/归还可作废回滚；销毁须另一名主管签名审批</span>
    </div>
    <div v-if="showBoard && overdueList.length" class="sfd-overdue">
      <table><thead><tr><th>样品编号</th><th>名称</th><th>委托</th><th>领用人</th><th>应归还</th><th>逾期</th></tr></thead>
        <tbody><tr v-for="o in overdueList" :key="o.id"><td class="mono">{{ o.code }}</td><td>{{ o.name }}</td><td>{{ o.entrustNo }} · {{ o.client }}</td><td>{{ o.holder || '—' }}</td><td>{{ fmt(o.due_back_at) }}</td><td class="sfd-bad">{{ o.lateDays }} 天</td></tr></tbody></table>
    </div>

    <div class="sfd-filters">
      <button v-for="k in [['', '全部类型'], ['outbound', '领用出库'], ['return', '样品归还'], ['dispose', '销毁申请']]" :key="k[0]" class="chip" :class="{ on: filter.kind === k[0] }" @click="filter.kind = k[0]">{{ k[1] }}</button>
      <span class="sfd-sep" />
      <button v-for="s in [['', '全部状态'], ['approved', '已生效'], ['pending', '待审批'], ['rejected', '已驳回'], ['void', '已作废']]" :key="s[0]" class="chip" :class="{ on: filter.status === s[0] }" @click="filter.status = s[0]">{{ s[1] }}</button>
      <span class="sfd-grow" />
      <input v-model="filter.q" class="inp sm sfd-q" placeholder="搜索单号 / 样品编号 / 领用人 / 原因" />
      <span class="sfd-muted">共 {{ items.length }} 张</span>
    </div>

    <div class="tbl-wrap"><table class="tbl sfd-tbl"><thead><tr>
      <th>单号 / 类型</th><th>样品</th><th>领用人 / 方式</th><th>用途 / 原因</th><th>申请人</th><th>审批人</th><th>状态</th><th>操作</th>
    </tr></thead><tbody>
      <tr v-for="d in items" :key="d.id" :class="{ 'sfd-row-pending': d.status === 'pending' }">
        <td><div class="mono sm">{{ d.no }}</div><div class="sfd-muted sm">{{ d.kindLabel }} · {{ fmt(d.createdAt) }}</div></td>
        <td><div class="mono sm">{{ d.sampleCodes.slice(0, 2).join('、') }}<span v-if="d.sampleCodes.length > 2"> 等 {{ d.sampleCodes.length }} 个</span></div></td>
        <td>{{ d.kind === 'outbound' ? (d.holder || '—') : d.kind === 'dispose' ? (d.method || '—') : (d.backTo === 'completed' ? '检测完毕' : '回库') }}<div class="sfd-muted sm">{{ d.kind === 'outbound' ? `应还 ${fmt(d.dueBackAt)}` : d.cond === 'damaged' ? '归还时异常' : '' }}</div></td>
        <td class="sfd-reason" :title="d.purpose || d.reason || ''">{{ d.purpose || d.reason || '—' }}</td>
        <td>{{ d.applicant.name }}</td>
        <td>{{ d.approver?.name || '—' }}<div v-if="d.opinion" class="sfd-muted sm">{{ d.opinion }}</div></td>
        <td><span class="badge" :class="`st-${STATUS[d.status].tone === 'ok' ? 'ok' : d.status === 'pending' ? 'warn' : 'dim'}`">{{ STATUS[d.status].label }}</span></td>
        <td class="ops">
          <button class="btn mini ghost" @click="openDetail(d.id)">查看</button>
          <button v-if="d.kind === 'dispose' && d.status === 'pending' && canDecide && d.applicant.id !== meId" class="btn mini primary" @click="openDetail(d.id).then(() => openDecide())">审批</button>
        </td>
      </tr>
      <tr v-if="!items.length && !loading"><td colspan="8" class="empty">暂无流转单据</td></tr>
    </tbody></table></div>

    <!-- 单据详情（右侧抽屉） -->
    <Teleport to="body">
    <div v-if="detail" class="sfd-mask" @click.self="detail = null">
      <aside class="sfd-detail" @click.stop>
        <header>
          <div><b>{{ detail.kindLabel }} {{ detail.no }}</b><span class="badge" :class="`st-${detail.status === 'approved' ? 'ok' : detail.status === 'pending' ? 'warn' : 'dim'}`">{{ STATUS[detail.status].label }}</span>
            <span v-if="detail.voidReason" class="sfd-muted">作废原因：{{ detail.voidReason }}</span></div>
          <button class="x" @click="detail = null">×</button>
        </header>
        <div class="sfd-info">
          <div><label>样品</label><span>{{ detail.sampleCodes.length }} 个</span></div>
          <div v-if="detail.kind === 'outbound'"><label>领用人</label><span>{{ detail.holder || '—' }}</span></div>
          <div v-if="detail.kind === 'outbound'"><label>应归还</label><span>{{ fmt(detail.dueBackAt) }}</span></div>
          <div v-if="detail.kind === 'return'"><label>归还去向</label><span>{{ detail.backTo === 'completed' ? '检测完毕' : '回库' }} · {{ detail.cond === 'damaged' ? '样品异常' : '完好' }}</span></div>
          <div v-if="detail.kind === 'dispose'"><label>销毁方式</label><span>{{ detail.method }}</span></div>
          <div><label>申请人</label><span>{{ detail.applicant.name }} · {{ fmt(detail.createdAt) }}</span></div>
          <div v-if="detail.approver"><label>审批人</label><span>{{ detail.approver.name }} · {{ fmt(detail.decidedAt) }}</span></div>
        </div>
        <p v-if="detail.purpose" class="sfd-note"><label>用途</label>{{ detail.purpose }}</p>
        <p v-if="detail.reason" class="sfd-note"><label>原因</label>{{ detail.reason }}</p>
        <p v-if="detail.note" class="sfd-note"><label>备注</label>{{ detail.note }}</p>
        <p v-if="detail.opinion" class="sfd-note" :class="{ bad: detail.status === 'rejected' }"><label>审批意见</label>{{ detail.opinion }}</p>
        <table class="sfd-samples"><thead><tr><th>样品编号</th><th>名称</th><th>委托</th><th>当前状态</th><th>库位/领用人</th></tr></thead>
          <tbody><tr v-for="s in detail.samples" :key="s.id"><td class="mono">{{ s.code }}</td><td>{{ s.name }}</td><td>{{ s.entrustNo }}</td><td>{{ SAMPLE_STATUS[s.status] || s.status }}</td><td>{{ s.holder || s.location || '—' }}</td></tr></tbody></table>
        <div v-if="detail.sign" class="sfd-sign">
          <div><label>签名</label><span>{{ detail.sign.signer_name }} · {{ fmt(detail.sign.signed_at) }}</span></div>
          <div><label>哈希</label><span class="mono sm">{{ shortHash(detail.sign.hash) }}</span></div>
          <div><label>前序哈希</label><span class="mono sm">{{ shortHash(detail.sign.prev_hash) }}</span></div>
        </div>
        <div class="sfd-tl">
          <div v-for="(t, i) in detail.timeline" :key="i" class="sfd-tl-row">
            <i :class="{ ok: t.action.includes('approve'), bad: t.action.includes('reject') }" />
            <div><b>{{ ACTION[t.action] || t.action }}</b><span>{{ t.actor }} · {{ fmt(t.createdAt) }}</span></div>
          </div>
        </div>
        <footer>
          <button v-if="canWithdrawCurrent" class="btn ghost" @click="withdraw">撤回申请</button>
          <button v-if="detail.status === 'pending' && detail.applicant.id === meId && !canDecide" class="sfd-muted" style="margin: auto 0 0 8px">申请人不能审批自己的销毁申请</button>
          <button v-if="canDecideCurrent" class="btn primary" @click="openDecide">审批销毁申请</button>
          <button v-if="canVoidCurrent" class="btn ghost" @click="openVoid">作废单据</button>
        </footer>
      </aside>
    </div>
    </Teleport>

    <!-- 弹窗：新建 / 审批 / 作废 -->
    <Teleport to="body">
    <div v-if="modal" class="sfd-mask" @click.self="modal = ''">
      <div class="sfd-modal">
        <header><b>{{ modalTitle }}</b><button class="x" @click="modal = ''">×</button></header>
        <p v-if="modal === 'outbound'" class="sfd-tip">在库样品交给领用人。领用后样品状态变为“已领用”，归还前不能再次出库；归还时按应归还时间计算是否逾期。</p>
        <p v-if="modal === 'return'" class="sfd-tip">把已领用的样品交回。检测全部完成选“检测完毕”，否则回库；样品有破损、缺量等情况请选“样品异常”，会写入样品异常记录。</p>
        <p v-if="modal === 'dispose'" class="sfd-tip">销毁需另一名主管输密码签名审批后生效；审批前样品锁定，申请人可撤回。委托约定“余样退回客户”的样品，销毁方式应为“退回客户”。</p>
        <div class="sfd-picked"><label>已选样品 {{ form.sampleIds.length }} 个</label></div>
        <template v-if="modal === 'outbound'">
          <label class="sfd-field">领用人<input v-model="form.holder" placeholder="领用人姓名" /></label>
          <label class="sfd-field">领用用途<input v-model="form.purpose" placeholder="如：COD 前处理、复测留样" /></label>
          <label class="sfd-field">应归还时间<input v-model="form.dueBackAt" type="datetime-local" /></label>
        </template>
        <template v-if="modal === 'return'">
          <div class="sfd-grid">
            <label class="sfd-field">归还去向<select v-model="form.backTo"><option value="stored">回库</option><option value="completed">检测完毕</option></select></label>
            <label class="sfd-field">样品状况<select v-model="form.cond"><option value="intact">完好</option><option value="damaged">异常（破损/缺量）</option></select></label>
          </div>
          <label v-if="form.backTo === 'stored'" class="sfd-field">回库库位<input v-model="form.location" placeholder="如 A-03-2" /></label>
        </template>
        <template v-if="modal === 'dispose'">
          <label class="sfd-field">销毁方式<select v-model="form.method"><option v-for="m in METHODS" :key="m" :value="m">{{ m }}</option></select></label>
          <label class="sfd-field">销毁原因<input v-model="form.reason" placeholder="如：超过保存期、客户书面确认" /></label>
        </template>
        <label v-if="modal !== 'decide' && modal !== 'void'" class="sfd-field">备注<input v-model="form.note" placeholder="选填" /></label>
        <template v-if="modal === 'decide'">
          <p class="sfd-tip">通过后 {{ detail?.sampleCodes.length }} 个样品将变为“已销毁”，不可恢复；驳回请填写意见，样品解锁回到原状态。</p>
          <label class="sfd-field">审批意见<textarea v-model="opinion" rows="2" placeholder="驳回必填" /></label>
        </template>
        <label v-if="modal === 'void'" class="sfd-field">作废原因<input v-model="voidReason" placeholder="如：误选样品" /></label>
        <label v-if="modal === 'decide' || modal === 'void'" class="sfd-field">登录密码（签名确认）<input v-model="password" type="password" autocomplete="new-password" /></label>
        <p v-if="error" class="sfd-error">{{ error }}</p>
        <footer>
          <button class="btn ghost" @click="modal = ''">取消</button>
          <template v-if="modal === 'decide'">
            <button class="btn danger" :disabled="busy" @click="decide('reject')">驳回</button>
            <button class="btn primary" :disabled="busy" @click="decide('approve')">批准并销毁</button>
          </template>
          <button v-else-if="modal === 'void'" class="btn primary" :disabled="busy" @click="doVoid">确认作废</button>
          <button v-else class="btn primary" :disabled="busy" @click="submitCreate">{{ modal === 'dispose' ? '提交销毁申请' : '确认生效' }}</button>
        </footer>
      </div>
    </div>
    </Teleport>
  </div>
</template>

<style scoped>
.sfd { display: flex; flex-direction: column; gap: 10px; }
.sfd-board { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 12px; }
.sfd-grow { flex: 1; }
.sfd-chip { display: inline-flex; align-items: center; height: 24px; padding: 0 10px; border-radius: 12px; font-weight: 600; font-size: 12px; }
.sfd-chip.ok { background: #dcfce7; color: #166534; } .sfd-chip.wait { background: #fef3c7; color: #92400e; } .sfd-chip.bad { background: #fee2e2; color: #991b1b; }
.sfd-muted { font-size: 12px; color: #64748b; } .sfd-bad { color: #b91c1c; font-weight: 600; }
.sfd-overdue { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 8px 10px; }
.sfd-overdue table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.sfd-overdue th, .sfd-overdue td { padding: 5px 8px; border-bottom: 1px solid #fef3c7; text-align: left; color: #334155; }
.sfd-overdue th { color: #64748b; font-weight: 600; background: #fffbeb; }
.sfd-filters { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.sfd-sep { width: 1px; height: 18px; background: #e2e8f0; margin: 0 4px; }
.sfd-q { width: 260px; }
.sfd-tbl td { vertical-align: top; }
.sfd-row-pending { background: #fffbeb; }
.sfd-reason { max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge.st-ok { background: #dcfce7; color: #166534; } .badge.st-warn { background: #fef3c7; color: #92400e; } .badge.st-dim { background: #f1f5f9; color: #64748b; }
.badge { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 10px; font-size: 11.5px; font-weight: 600; margin-left: 6px; }
.link { border: 0; background: transparent; color: #0b5cad; cursor: pointer; font-size: 12px; padding: 0; }
.sfd-mask { position: fixed; inset: 0; background: rgba(15, 23, 42, .35); display: flex; align-items: center; justify-content: center; z-index: 90; }
.sfd-detail { position: absolute; right: 0; top: 0; bottom: 0; width: min(760px, 94vw); background: #fff; box-shadow: -16px 0 40px rgba(15, 23, 42, .18); padding: 16px 20px; overflow: auto; display: flex; flex-direction: column; gap: 10px; box-sizing: border-box; }
.sfd-detail header { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; font-size: 15px; color: #0f172a; }
.sfd-detail header > div { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; }
.sfd-detail .x, .sfd-modal .x { border: 0; background: transparent; font-size: 20px; color: #94a3b8; cursor: pointer; }
.sfd-info { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 16px; font-size: 13px; }
.sfd-info span, .sfd-detail header span, .sfd-sign span { color: #0f172a; }
.sfd-info label, .sfd-note label, .sfd-sign label { display: inline-block; min-width: 72px; color: #94a3b8; font-size: 12px; margin-right: 6px; }
.sfd-note { margin: 0; font-size: 12.5px; color: #334155; line-height: 1.6; } .sfd-note.bad { color: #991b1b; }
.sfd-samples { width: 100%; border-collapse: collapse; font-size: 12.5px; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; }
.sfd-samples th, .sfd-samples td { padding: 6px 10px; border-bottom: 1px solid #eef2f7; text-align: left; color: #334155; }
.sfd-samples th { color: #64748b; font-weight: 600; background: #f8fafc; }
.sfd-sign { background: #f8fafc; border-radius: 8px; padding: 8px 10px; font-size: 12.5px; color: #334155; display: flex; flex-direction: column; gap: 3px; }
.sfd-tl { display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; }
.sfd-tl-row { display: flex; align-items: flex-start; gap: 8px; } .sfd-tl-row i { width: 8px; height: 8px; border-radius: 50%; background: #94a3b8; margin-top: 5px; flex: none; }
.sfd-tl-row i.ok { background: #16a34a; } .sfd-tl-row i.bad { background: #dc2626; }
.sfd-tl-row > div { display: flex; flex-direction: column; } .sfd-tl-row b { font-weight: 600; color: #0f172a; } .sfd-tl-row span { color: #64748b; font-size: 12px; }
.sfd-detail footer { display: flex; gap: 8px; margin-top: auto; padding-top: 10px; border-top: 1px solid #e2e8f0; }
.sfd-modal { width: min(540px, 92vw); max-height: 90vh; overflow: auto; background: #fff; border-radius: 12px; padding: 16px 18px; box-shadow: 0 20px 48px rgba(15, 23, 42, .22); }
.sfd-modal header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 15px; color: #0f172a; }
.sfd-tip { font-size: 12px; color: #64748b; line-height: 1.7; margin: 0 0 10px; }
.sfd-picked { font-size: 12px; color: #0b5cad; background: #eff6ff; border-radius: 6px; padding: 6px 10px; margin-bottom: 10px; }
.sfd-field { display: block; font-size: 12px; color: #475569; margin-bottom: 10px; }
.sfd-field input, .sfd-field select, .sfd-field textarea { display: block; width: 100%; margin-top: 5px; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 7px; padding: 8px 10px; font-size: 13px; background: #fff; color: #0f172a; }
.sfd-field textarea { resize: vertical; }
.sfd-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
.sfd-error { color: #b91c1c; font-size: 12.5px; margin: 4px 0 8px; }
.sfd-modal footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
@media (max-width: 720px) { .sfd-grid, .sfd-info { grid-template-columns: 1fr; } }
</style>
