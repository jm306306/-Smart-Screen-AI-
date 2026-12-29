<script setup lang="ts">
/**
 * 委托评审与变更面板（后台侧，挂在委托明细"评审与变更"页签下）
 *
 * 两条线分开讲清楚：
 *   评审线：待提交 → 评审中 → 通过 / 驳回。通过前不能排采样计划。
 *   变更线：评审通过后关键字段锁定，要改就"发起变更 → 另一个人审批 → 生效"。
 *           商务字段（金额/客户/条款）变更生效时，旧合同签署自动作废，必须重签。
 * 审批动作必须输入登录密码签名，且提交人和审批人不能是同一个人（四眼）。
 */
import { computed, reactive, ref, watch } from 'vue';
import { limsApi, type EntrustChangeStatus, type EntrustReviewRow, type EntrustReviewStatus, type EntrustReviewTimeline } from './lims-api';

const props = defineProps<{
  entrustId: string;
  entrust: Record<string, any>;
  canReview: boolean;
  canDecide: boolean;
  myName: string;
}>();
const emit = defineEmits<{ (e: 'changed'): void; (e: 'notify', msg: string): void }>();

const REVIEW: Record<EntrustReviewStatus, { label: string; tone: string; hint: string }> = {
  pending: { label: '待提交评审', tone: 'idle', hint: '委托单已建好但还没放行。确认客户资料、检测项和报价无误后提交评审；评审通过前不能排采样计划、不能派检测。' },
  reviewing: { label: '评审中', tone: 'wait', hint: '等待实验室主管给出结论。驳回会退回到待提交并保留驳回意见；通过后关键字段锁定，再改要走变更申请。' },
  approved: { label: '评审通过', tone: 'ok', hint: '委托已放行，可排采样、派检测。金额、客户、条款等关键字段已锁定，如需修改请发起变更申请。' },
};
const VERDICT: Record<string, { label: string; tone: string }> = {
  submit: { label: '已提交', tone: 'idle' }, approve: { label: '通过', tone: 'ok' },
  reject: { label: '驳回', tone: 'bad' }, withdraw: { label: '已撤回', tone: 'idle' },
};
const CHANGE_FIELDS: Array<{ key: string; label: string; type?: 'text' | 'number' | 'date' | 'select'; options?: Array<[string, string]> }> = [
  { key: 'amount', label: '金额（元）', type: 'number' },
  { key: 'dueAt', label: '交期', type: 'date' },
  { key: 'client', label: '委托单位' },
  { key: 'contact', label: '联系人' }, { key: 'phone', label: '联系电话' }, { key: 'email', label: '邮箱' },
  { key: 'address', label: '地址' }, { key: 'salesperson', label: '业务员' },
  { key: 'invoiceTitle', label: '发票抬头' }, { key: 'taxNo', label: '税号' },
  { key: 'paidStatus', label: '付款状态', type: 'select', options: [['unpaid', '未付款'], ['partial', '部分付款'], ['paid', '已付款']] },
  { key: 'invoiceStatus', label: '发票状态', type: 'select', options: [['none', '未开票'], ['issued', '已开票']] },
  { key: 'subcontract', label: '分包', type: 'select', options: [['none', '不分包'], ['partial', '部分分包'], ['full', '全部分包']] },
  { key: 'subcontractOrg', label: '分包机构' },
  { key: 'residualSample', label: '余样处理', type: 'select', options: [['return', '退还客户'], ['destroy', '实验室销毁'], ['storage', '留存']] },
  { key: 'preservation', label: '保存条件' }, { key: 'agreement', label: '约定条款' },
  { key: 'reportDelivery', label: '报告传递', type: 'select', options: [['pickup', '客户自取'], ['email', '电子发送'], ['mail', '邮寄']] },
  { key: 'reportCopies', label: '报告份数', type: 'number' },
];
const COMMERCIAL = new Set(['client', 'amount', 'invoiceTitle', 'taxNo', 'agreement', 'subcontract', 'subcontractOrg', 'preservation', 'residualSample', 'reportCopies']);

const state = ref<EntrustReviewTimeline | null>(null);
const loading = ref(false);
const error = ref('');
const busy = ref(false);
const modal = ref<'' | 'submit' | 'decide' | 'change' | 'changeDecide'>('');
const password = ref('');
const opinion = ref('');
const note = ref('');
const form = reactive<Record<string, any>>({});
const reason = ref('');

const statusMeta = computed(() => REVIEW[(state.value?.reviewStatus ?? 'approved') as EntrustReviewStatus]);
const pendingChange = computed<EntrustReviewRow | null>(() => {
  if (state.value?.changeStatus !== 'pending') return null;
  return [...(state.value?.timeline ?? [])].reverse().find((r) => r.kind === 'change' && r.verdict === 'submit') ?? null;
});
const iAmApplicant = computed(() => !!pendingChange.value && pendingChange.value.signerName === props.myName);
const diff = computed(() => CHANGE_FIELDS
  .filter((f) => {
    if (!(f.key in form)) return false;
    const cur = props.entrust?.[f.key];
    return String(cur ?? '') !== String(form[f.key] ?? '');
  })
  .map((f) => ({ field: f.key, label: f.label, from: props.entrust?.[f.key] ?? null, to: form[f.key] })));
const diffTouchesCommercial = computed(() => diff.value.some((d) => COMMERCIAL.has(d.field)));

function say(msg: string) { emit('notify', msg); }
function fmt(v?: string | null) {
  if (!v) return '—';
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const d = new Date(v);
    if (!Number.isNaN(d.getTime())) {
      const p = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    }
  }
  return v;
}
function shortHash(h?: string | null) { return h ? `${h.slice(0, 12)}…` : ''; }
function kindLabel(r: EntrustReviewRow) {
  if (r.kind === 'review') return r.verdict === 'submit' ? '提交评审' : '评审结论';
  if (r.verdict === 'submit') return `变更申请 #${r.round}`;
  if (r.verdict === 'withdraw') return `撤回变更 #${r.round}`;
  return `变更审批 #${r.round}`;
}
/** 按字段格式化：金额加千分位，枚举给中文，其余原样 */
function showVal(v: unknown, field?: string) {
  if (v === null || v === undefined || v === '') return '—';
  if (field === 'amount') return `￥${Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`;
  const opt = CHANGE_FIELDS.find((f) => f.key === field)?.options?.find((o) => o[0] === String(v));
  if (opt) return opt[1];
  return String(v);
}

async function load() {
  if (!props.entrustId) return;
  loading.value = true; error.value = '';
  try { state.value = await limsApi.entrustReview(props.entrustId); }
  catch (e: any) { error.value = e?.message ?? '评审记录加载失败'; state.value = null; }
  finally { loading.value = false; }
}
watch(() => props.entrustId, load, { immediate: true });

function open(m: typeof modal.value) {
  modal.value = m; password.value = ''; opinion.value = ''; note.value = ''; reason.value = '';
  if (m === 'change') {
    for (const f of CHANGE_FIELDS) {
      const cur = props.entrust?.[f.key];
      form[f.key] = f.type === 'number' ? (cur === null || cur === undefined || cur === '' ? '' : Number(cur)) : (cur ?? '');
    }
  }
}
async function after(msg: string) {
  modal.value = ''; say(msg); await load(); emit('changed');
}
async function doSubmitReview() {
  busy.value = true;
  try { const r = await limsApi.submitEntrustReview(props.entrustId, note.value.trim()); await after(`已提交第 ${r.round} 轮评审，等待主管结论`); }
  catch (e: any) { say(e?.message ?? '提交失败'); }
  finally { busy.value = false; }
}
async function doDecideReview(verdict: 'approve' | 'reject') {
  if (!password.value) { say('请输入登录密码'); return; }
  if (verdict === 'reject' && !opinion.value.trim()) { say('驳回必须填写意见'); return; }
  busy.value = true;
  try { await limsApi.decideEntrustReview(props.entrustId, verdict, password.value, opinion.value.trim()); await after(verdict === 'approve' ? '评审已通过，委托放行' : '已驳回，退回待提交'); }
  catch (e: any) { say(e?.message ?? '评审失败'); }
  finally { busy.value = false; }
}
async function doSubmitChange() {
  if (!diff.value.length) { say('没有检测到任何字段变化'); return; }
  if (reason.value.trim().length < 2) { say('请填写变更原因'); return; }
  const body: Record<string, unknown> = { reason: reason.value.trim() };
  for (const d of diff.value) body[d.field] = d.to === '' ? null : d.to;
  busy.value = true;
  try {
    await limsApi.submitEntrustChange(props.entrustId, body as any);
    await after(diffTouchesCommercial.value ? '变更申请已提交；涉及合同要素，批准后需重新签署合同' : '变更申请已提交，等待审批');
  } catch (e: any) { say(e?.message ?? '提交失败'); }
  finally { busy.value = false; }
}
async function doDecideChange(verdict: 'approve' | 'reject') {
  if (!pendingChange.value) return;
  if (!password.value) { say('请输入登录密码'); return; }
  if (verdict === 'reject' && !opinion.value.trim()) { say('驳回必须填写意见'); return; }
  busy.value = true;
  try {
    await limsApi.decideEntrustChange(props.entrustId, pendingChange.value.id, verdict, password.value, opinion.value.trim());
    await after(verdict === 'approve' ? '变更已批准并生效' : '变更已驳回，原值保留');
  } catch (e: any) { say(e?.message ?? '审批失败'); }
  finally { busy.value = false; }
}
async function doWithdraw() {
  if (!pendingChange.value) return;
  busy.value = true;
  try { await limsApi.withdrawEntrustChange(props.entrustId, pendingChange.value.id); await after('变更申请已撤回'); }
  catch (e: any) { say(e?.message ?? '撤回失败'); }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="erv">
    <div v-if="loading" class="erv-empty">评审记录加载中…</div>
    <div v-else-if="error" class="erv-error">{{ error }}</div>

    <template v-else-if="state">
      <div class="erv-top">
        <div class="erv-top-left">
          <span class="erv-chip" :class="statusMeta.tone">{{ statusMeta.label }}</span>
          <span v-if="state.changeStatus === 'pending'" class="erv-chip wait">变更审批中</span>
          <span v-if="state.approvedAt" class="erv-muted">通过时间 {{ fmt(state.approvedAt) }}</span>
          <span v-if="state.reviewStatus === 'reviewing' && state.submittedAt" class="erv-muted">提交于 {{ fmt(state.submittedAt) }}</span>
        </div>
        <div class="erv-top-right">
          <button v-if="state.reviewStatus === 'pending' && canReview" class="btn mini primary" @click="open('submit')">提交评审</button>
          <template v-if="state.reviewStatus === 'reviewing' && canDecide">
            <button class="btn mini primary" @click="open('decide'); opinion = ''">评审结论</button>
          </template>
          <button v-if="state.reviewStatus === 'approved' && state.changeStatus === 'none' && canReview" class="btn mini" @click="open('change')">发起变更申请</button>
        </div>
      </div>
      <p class="erv-hint">{{ statusMeta.hint }}</p>

      <div v-if="state.reviewStatus === 'pending' && state.rejectReason" class="erv-alert">
        <b>上一轮被驳回：{{ state.rejectReason }}</b>
        <span>请按意见修改后重新提交评审。备注可以直接改；关键字段未锁定，也可以直接编辑。</span>
      </div>

      <!-- 待审批变更：直接摊开 before/after，让审批人一眼看清改了什么 -->
      <div v-if="pendingChange" class="erv-pending">
        <header>
          <b>变更申请 #{{ pendingChange.round }}</b>
          <span class="erv-muted">{{ pendingChange.signerName }} · {{ fmt(pendingChange.createdAt) }}</span>
          <span class="erv-grow" />
          <template v-if="canDecide && !iAmApplicant">
            <button class="btn mini primary" :disabled="busy" @click="open('changeDecide')">审批</button>
          </template>
          <span v-else-if="canDecide && iAmApplicant" class="erv-muted">申请人不能审批自己的变更</span>
          <button v-if="iAmApplicant && canReview" class="btn mini ghost" :disabled="busy" @click="doWithdraw">撤回</button>
        </header>
        <p class="erv-reason"><label>变更原因</label>{{ pendingChange.changes?.reason || '—' }}</p>
        <table class="erv-diff">
          <thead><tr><th>字段</th><th>当前值</th><th>变更为</th></tr></thead>
          <tbody>
            <tr v-for="d in pendingChange.changes?.diff ?? []" :key="d.field">
              <td>{{ d.label }}<i v-if="COMMERCIAL.has(d.field)" class="erv-tag">合同要素</i></td>
              <td>{{ showVal(d.from, d.field) }}</td><td class="erv-to">{{ showVal(d.to, d.field) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="(pendingChange.changes?.diff ?? []).some((d) => COMMERCIAL.has(d.field))" class="erv-warn">本次变更涉及合同要素，批准后原合同签署自动作废，需要重新发起签署。</p>
      </div>

      <!-- 时间线 -->
      <div class="erv-chain">
        <div class="erv-chain-head"><b>评审与变更记录</b><span class="erv-muted">共 {{ state.timeline.length }} 条，每条结论都绑定签名摘要</span></div>
        <ol v-if="state.timeline.length">
          <li v-for="r in state.timeline" :key="r.id">
            <span class="dot" :class="r.kind" />
            <div class="erv-row">
              <div class="erv-row-head">
                <b>{{ kindLabel(r) }}</b>
                <span class="erv-verdict" :class="VERDICT[r.verdict]?.tone">{{ VERDICT[r.verdict]?.label ?? r.verdict }}</span>
                <span>{{ r.signerName || '—' }}</span>
                <span class="erv-muted">{{ fmt(r.createdAt) }}</span>
                <span v-if="r.hash" class="erv-hash mono" :title="r.hash">{{ shortHash(r.hash) }}</span>
              </div>
              <p v-if="r.opinion" class="erv-opinion">{{ r.opinion }}</p>
              <div v-if="r.changes?.diff?.length && r.verdict !== 'submit'" class="erv-diffs">
                <span v-for="d in r.changes.diff" :key="d.field">{{ d.label }}：{{ showVal(d.from, d.field) }} → {{ showVal(d.to, d.field) }}</span>
              </div>
            </div>
          </li>
        </ol>
        <div v-else class="erv-slot">还没有评审记录。{{ state.reviewStatus === 'approved' ? '这张单子是历史数据，默认视为已评审通过。' : '点「提交评审」开始第一轮。' }}</div>
      </div>
    </template>

    <!-- 弹窗 -->
    <div v-if="modal" class="erv-mask" @click.self="modal = ''">
      <div class="erv-modal">
        <header><b>{{ { submit: '提交评审', decide: '评审结论', change: '发起变更申请', changeDecide: '审批变更申请' }[modal] }}</b><button class="x" @click="modal = ''">×</button></header>

        <template v-if="modal === 'submit'">
          <p class="erv-tip">提交后由实验室主管给出结论。评审通过前不能排采样计划。</p>
          <label class="erv-field">备注（可选）<input v-model="note" placeholder="例如：客户资料齐全，报价已确认" /></label>
          <footer><button class="btn" @click="modal = ''">取消</button><button class="btn primary" :disabled="busy" @click="doSubmitReview">{{ busy ? '提交中…' : '提交评审' }}</button></footer>
        </template>

        <template v-else-if="modal === 'decide'">
          <p class="erv-tip">结论需要输入登录密码签名；提交人和评审人不能是同一人。签名绑定当前委托内容摘要，之后改数会被验出。</p>
          <label class="erv-field">评审意见<textarea v-model="opinion" rows="3" placeholder="驳回时必填；通过时可选" /></label>
          <label class="erv-field">登录密码<input v-model="password" type="password" autocomplete="current-password" /></label>
          <footer>
            <button class="btn" @click="modal = ''">取消</button>
            <button class="btn danger" :disabled="busy" @click="doDecideReview('reject')">驳回</button>
            <button class="btn primary" :disabled="busy" @click="doDecideReview('approve')">{{ busy ? '处理中…' : '通过并放行' }}</button>
          </footer>
        </template>

        <template v-else-if="modal === 'change'">
          <p class="erv-tip">只填要改的字段，没改的不会进入申请。审批通过后才会真正写回；涉及合同要素时旧签署作废。</p>
          <div class="erv-grid">
            <label v-for="f in CHANGE_FIELDS" :key="f.key" class="erv-field">{{ f.label }}
              <select v-if="f.type === 'select'" v-model="form[f.key]">
                <option v-for="o in f.options" :key="o[0]" :value="o[0]">{{ o[1] }}</option>
              </select>
              <input v-else-if="f.type === 'number'" v-model.number="form[f.key]" type="number" step="any" />
              <input v-else-if="f.type === 'date'" v-model="form[f.key]" type="date" />
              <input v-else v-model="form[f.key]" />
            </label>
          </div>
          <label class="erv-field">变更原因<input v-model="reason" placeholder="例如：客户追加检测项目，金额调整" /></label>
          <div v-if="diff.length" class="erv-preview">
            <b>将提交 {{ diff.length }} 项变更：</b>
            <span v-for="d in diff" :key="d.field">{{ d.label }} {{ showVal(d.from, d.field) }} → <i>{{ showVal(d.to, d.field) }}</i></span>
          </div>
          <footer><button class="btn" @click="modal = ''">取消</button><button class="btn primary" :disabled="busy || !diff.length" @click="doSubmitChange">{{ busy ? '提交中…' : '提交变更申请' }}</button></footer>
        </template>

        <template v-else-if="modal === 'changeDecide' && pendingChange">
          <p class="erv-tip">批准后新值立即生效{{ (pendingChange.changes?.diff ?? []).some((d) => COMMERCIAL.has(d.field)) ? '，并作废现有合同签署' : '' }}。审批人需与申请人不同，签名需输入登录密码。</p>
          <label class="erv-field">审批意见<textarea v-model="opinion" rows="3" placeholder="驳回时必填；批准时可选" /></label>
          <label class="erv-field">登录密码<input v-model="password" type="password" autocomplete="current-password" /></label>
          <footer>
            <button class="btn" @click="modal = ''">取消</button>
            <button class="btn danger" :disabled="busy" @click="doDecideChange('reject')">驳回</button>
            <button class="btn primary" :disabled="busy" @click="doDecideChange('approve')">{{ busy ? '处理中…' : '批准并生效' }}</button>
          </footer>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.erv { border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; padding: 14px 16px; }
.erv-empty, .erv-error { padding: 18px; text-align: center; color: #64748b; font-size: 13px; }
.erv-error { color: #b91c1c; }
.erv-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.erv-top-left, .erv-top-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.erv-chip { display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 11px; font-size: 12px; font-weight: 600; }
.erv-chip.idle { background: #f1f5f9; color: #475569; }
.erv-chip.wait { background: #fef3c7; color: #92400e; }
.erv-chip.ok { background: #dcfce7; color: #166534; }
.erv-muted { font-size: 12px; color: #64748b; }
.erv-hint { margin: 8px 0 12px; font-size: 12px; color: #64748b; line-height: 1.6; }
.erv-alert { display: flex; flex-direction: column; gap: 2px; padding: 9px 12px; margin-bottom: 12px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; font-size: 12px; color: #991b1b; }
.erv-pending { border: 1px solid #fde68a; background: #fffbeb; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; }
.erv-pending header { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 13px; color: #0f172a; }
.erv-grow { flex: 1; }
.erv-reason { margin: 8px 0; font-size: 12.5px; color: #475569; }
.erv-reason label { color: #94a3b8; margin-right: 8px; }
.erv-diff { width: 100%; border-collapse: collapse; font-size: 12.5px; background: #fff; border-radius: 6px; }
.erv-diff th, .erv-diff td { padding: 6px 10px; border-bottom: 1px solid #eef2f7; text-align: left; color: #334155; }
.erv-diff th { color: #64748b; font-weight: 600; background: #f8fafc; }
.erv-diff .erv-to { color: #0b5cad; font-weight: 600; }
.erv-tag { font-style: normal; font-size: 10.5px; color: #92400e; background: #fef3c7; border-radius: 4px; padding: 0 4px; margin-left: 6px; }
.erv-warn { margin: 8px 0 0; font-size: 12px; color: #92400e; }
.erv-chain { border-top: 1px solid #eef2f7; padding-top: 10px; }
.erv-chain-head { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; font-size: 12.5px; color: #0f172a; }
.erv-chain ol { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; }
.erv-chain li { display: flex; align-items: flex-start; gap: 8px; font-size: 12px; }
.erv-chain .dot { width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; flex: none; margin-top: 6px; }
.erv-chain .dot.review { background: #2563eb; }
.erv-chain .dot.change { background: #d97706; }
.erv-row { min-width: 0; flex: 1; }
.erv-row-head { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; font-size: 12.5px; color: #334155; }
.erv-verdict { font-size: 11px; padding: 1px 7px; border-radius: 9px; background: #f1f5f9; color: #475569; }
.erv-verdict.ok { background: #dcfce7; color: #166534; }
.erv-verdict.bad { background: #fee2e2; color: #991b1b; }
.erv-hash { margin-left: auto; color: #94a3b8; font-size: 11px; }
.erv-opinion { margin: 3px 0 0 0; color: #475569; }
.erv-diffs { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 3px; font-size: 11.5px; color: #64748b; }
.erv-slot { margin-top: 10px; font-size: 12px; color: #94a3b8; line-height: 1.7; }
.erv-mask { position: fixed; inset: 0; background: rgba(15, 23, 42, .35); display: flex; align-items: center; justify-content: center; z-index: 90; }
.erv-modal { width: min(560px, 92vw); max-height: 90vh; overflow: auto; background: #fff; border-radius: 12px; padding: 16px 18px; box-shadow: 0 20px 48px rgba(15, 23, 42, .22); }
.erv-modal header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.erv-modal header b { font-size: 15px; color: #0f172a; }
.erv-modal .x { border: 0; background: transparent; font-size: 18px; color: #94a3b8; cursor: pointer; }
.erv-tip { font-size: 12px; color: #64748b; line-height: 1.7; margin: 0 0 12px; }
.erv-field { display: block; font-size: 12px; color: #475569; margin-bottom: 10px; }
.erv-field input, .erv-field select, .erv-field textarea { display: block; width: 100%; margin-top: 5px; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 7px; padding: 8px 10px; font-size: 13px; background: #fff; color: #0f172a; }
.erv-field textarea { resize: vertical; }
.erv-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
.erv-preview { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #475569; background: #f8fafc; border-radius: 8px; padding: 8px 10px; margin-bottom: 10px; }
.erv-preview i { font-style: normal; color: #0b5cad; font-weight: 600; }
.erv-modal footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
.btn.danger { background: #dc2626; color: #fff; border-color: #dc2626; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
@media (max-width: 720px) { .erv-grid { grid-template-columns: 1fr; } }
</style>
