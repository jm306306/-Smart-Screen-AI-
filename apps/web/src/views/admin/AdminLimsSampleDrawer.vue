<template>
  <Teleport to="body">
    <div v-if="sampleId" class="sd-mask" @click.self="close">
      <aside class="sd-drawer">
        <header class="sd-head">
          <div>
            <h2>样品档案与库位</h2>
            <p v-if="detail">
              <b class="mono">{{ detail.sample.code }}</b>
              <span>{{ detail.sample.name }}</span>
              <em>{{ detail.sample.entrust?.no }} · {{ detail.sample.client }}</em>
            </p>
          </div>
          <button class="sd-icon" type="button" @click="close">×</button>
        </header>

        <div v-if="loading" class="sd-state">加载样品档案…</div>
        <div v-else-if="error" class="sd-state err">{{ error }}</div>

        <template v-else-if="detail">
          <div class="sd-status-line">
            <span class="badge" :class="statusTone">{{ statusText(detail.sample.status) }}</span>
            <span v-if="detail.sample.receivedBy" class="muted">接样：{{ detail.sample.receivedBy }} {{ fmt(detail.sample.receivedAt) }}</span>
            <span v-if="detail.sample.storedBy" class="muted">入库：{{ detail.sample.storedBy }} {{ fmt(detail.sample.storedAt) }}</span>
          </div>

          <section class="sd-card">
            <h3>采样来源 <button type="button" class="link-btn" @click="goSampling">去采样排单 ›</button></h3>
            <div v-if="detail.collection" class="grid">
              <label>
                <span>采样计划</span>
                <b class="mono">{{ detail.collection.planNo }}</b>
              </label>
              <label>
                <span>计划状态</span>
                <b>{{ planStatusText(detail.collection.planStatus) }}</b>
              </label>
              <label class="full">
                <span>采样点位</span>
                <b>{{ detail.collection.pointCode ? `${detail.collection.pointCode} ${detail.collection.pointName}` : '未分配点位' }}</b>
                <small v-if="detail.collection.pointAddress" class="muted">{{ detail.collection.pointAddress }}</small>
              </label>
              <label>
                <span>采集时间</span>
                <b>{{ fmt(detail.sample.collectedAt) }}</b>
              </label>
              <label>
                <span>采样人</span>
                <b>{{ detail.sample.collectedBy || '—' }}</b>
              </label>
              <label v-if="detail.sample.collectedAddr" class="full">
                <span>现场地址</span>
                <b>{{ detail.sample.collectedAddr }}</b>
              </label>
            </div>
            <div v-else class="muted">这张样品还没挂采样计划；由采样审核通过或移动端现场采样回写。</div>
          </section>

          <section class="sd-card">
            <h3>实物与保存信息</h3>
            <div class="grid">
              <label>
                <span>容器/包装</span>
                <input v-model="form.container" class="inp" placeholder="如：500mL棕色玻璃瓶、气体吸收管" />
              </label>
              <label>
                <span>数量/规格</span>
                <input v-model="form.amountText" :disabled="hold?.locked || hold?.phase==='due'" class="inp" placeholder="如：2×500mL、3支/组" />
              </label>
              <label class="full">
                <span>保存条件</span>
                <textarea v-model="form.preservation" class="inp area" rows="2" placeholder="如：2–8℃冷藏避光；无机项目加酸固定"></textarea>
              </label>
              <label>
                <span>库位/存放位置</span>
                <input v-model="form.location" :disabled="hold?.locked || hold?.phase==='due'" class="inp" placeholder="如：冷库 A-02 / 样品架 B-12" />
              </label>
              <label>
                <span>异常记录</span>
                <input v-model="form.anomaly" class="inp" placeholder="破损、缺量、标签不清、温度异常等" />
              </label>
            </div>
            <p v-if="detail.sample.fieldNote" class="field-note">现场备注：{{ detail.sample.fieldNote }}</p>
          </section>

          <section v-if="hold || ['stored','completed'].includes(detail.sample.status)" class="sd-card">
            <h3>整件留样 · {{ hold ? labels[hold.phase] : '未申请' }}</h3>
            <p v-if="hold?.until" class="field-note">{{ hold.location }} · {{ hold.quantity }} {{ hold.unit }} · 到期日 {{ hold.until }}</p>
            <p v-if="hold?.decision" class="field-note">{{ hold.decision.account }} {{ hold.decision.action==='approve'?'已批准':'已驳回' }} · {{ hold.decision.note }}</p>
            <p v-if="hold?.pending" class="field-note">{{ hold.pending.applicant }} 申请{{ hold.until?'延期':'留样' }} {{ hold.pending.days }} 天
              <template v-if="!hold.until"> · {{ hold.pending.location }} · {{ hold.pending.quantity }} {{ hold.pending.unit }}</template>
              <br>{{ hold.pending.note }}</p>
            <p v-if="detail.sample.disposeDocId" class="field-note">销毁审批中，暂不能办理留样。</p>
            <button v-else-if="allowDispose && canMove && hold?.phase==='due'" class="btn ghost" @click="emit('dispose',detail.sample.id)">发起销毁申请</button>
            <template v-if="!detail.sample.disposeDocId && hold?.phase!=='closed' && (reviewing || (canMove && !hold?.pending))">
              <p v-if="!reviewing" class="field-note">{{ hold?.until ? '从原到期日与批准日中较晚的一天起算。到期后可在样品列表申请销毁。' : '请先核对上方库位。批准后以本次申请的库位和数量更新整件样品，留样期内不可领用、销毁。' }}</p>
              <div class="grid hold-grid">
                <template v-if="!reviewing">
                  <template v-if="!hold?.until">
                    <label><span>留样数量</span><input class="inp" type="number" min="0" step="any" v-model="draft.quantity"></label>
                    <label><span>单位</span><input class="inp" v-model.trim="draft.unit" maxlength="15" placeholder="mL、g、瓶"></label>
                  </template>
                  <label class="full"><span>{{ hold?.until?'追加':'留样' }}天数</span><input class="inp" type="number" v-model="draft.days" min="1" step="1"></label>
                </template>
                <label class="full"><span>{{ reviewing?'审批意见':'申请原因' }}</span><input class="inp" v-model.trim="draft.note" maxlength="500"></label>
                <label v-if="reviewing" class="full"><span>审批人登录密码</span><input class="inp" type="password" v-model="draft.password" autocomplete="current-password"></label>
                <template v-if="reviewing">
                  <button class="btn ghost" :disabled="saving || !draft.note || !draft.password" @click="retain('reject')">驳回</button>
                  <button class="btn primary" :disabled="saving || !draft.note || !draft.password" @click="retain('approve')">批准</button>
                </template>
                <button v-else class="btn primary" :disabled="saving || !draft.note || !draft.days" @click="retain(hold?.until?'extend':'request')">{{ hold?.until?'申请延期':'申请留样' }}</button>
              </div>
            </template>
          </section>
          <section class="sd-card">
            <h3>流转履历</h3>
            <p class="field-note">建档 {{ fmt(detail.sample.createdAt) }}<template v-if="detail.sample.receivedAt"> · 接样 {{ fmt(detail.sample.receivedAt) }} {{ detail.sample.receivedBy }}</template></p>
            <ol class="timeline">
              <li v-for="(ev, i) in detail.events" :key="`${ev.createdAt}-${i}`">
                <div class="dot" />
                <div class="body">
                  <div class="line">
                    <b>{{ actionText(ev.action) }}</b>
                    <span>{{ ev.actor || '系统' }}</span>
                    <time>{{ fmt(ev.createdAt) }}</time>
                  </div>
                  <p>{{ eventText(ev) }}</p>
                </div>
              </li>
            </ol>
          </section>
        </template>

        <footer class="sd-foot">
          <span v-if="msg" class="msg" :class="{ ok: msgOk, err: !msgOk }">{{ msg }}</span>
          <span class="spacer" />
          <button class="btn ghost" type="button" @click="close">关闭</button>
          <button v-if="canMove" class="btn primary" :disabled="saving || !detail" @click="save(false)">保存资料</button>
          <button v-if="canMove && detail?.sample.status === 'received'" class="btn primary strong" :disabled="saving" @click="save(true)">
            保存并确认入库
          </button>
        </footer>
      </aside>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { limsApi, type SampleDetail, type SampleEvent } from './lims-api';

const props = defineProps<{ sampleId: string | null; allowDispose?:boolean; canMove:boolean; canDecide:boolean; meId:string }>();
const emit = defineEmits<{ close: []; saved: []; dispose:[id:string] }>();

const loading = ref(false);
const saving = ref(false);
const error = ref('');
const msg = ref('');
const msgOk = ref(false);
const detail = ref<SampleDetail | null>(null);
const form = reactive({ container: '', amountText: '', preservation: '', location: '', anomaly: '' });

const hold = computed(()=>detail.value?.sample.retention);
const labels = {pending:'待审批',active:'留样中',soon:'即将到期',due:'已到期',rejected:'申请已驳回',closed:'已销毁'};
const draft=reactive({days:'',quantity:'',unit:'',note:'',password:''});
const reviewing=computed(()=>props.canDecide && !!hold.value?.pending && props.meId!==hold.value.pending.applicantId);
async function retain(action:'request'|'extend'|'approve'|'reject') {
  if (!props.sampleId || saving.value) return;
  saving.value=true;
  msg.value='';
  try {
    const body=action==='approve' || action==='reject'
      ? {requestId:hold.value?.pending?.id,password:draft.password,note:draft.note}
      : {version:hold.value?.version,days:Number(draft.days),quantity:Number(draft.quantity),unit:draft.unit,location:form.location,note:draft.note};
    await limsApi.retain(props.sampleId,action,body);
    emit('saved');
    await load();
    msgOk.value=true;
    msg.value='留样记录已更新';
  } catch(e) {
    msgOk.value=false;
    msg.value=e instanceof Error ? e.message : '处理失败';
  } finally { saving.value=false; draft.password=''; }
}

const STATUS: Record<string, string> = {
  sampled: '待接样', received: '待入库', stored: '在库', outbound: '已领用',
  completed: '已完成', destroyed: '已销毁', cancelled: '已取消',
};
const statusText = (s: string) => STATUS[s] || s;
const PLAN_STATUS: Record<string, string> = {
  planned: '待执行', executing: '采样中', submitted: '待审核', checked: '已审核', cancelled: '已取消',
};
const planStatusText = (s?: string) => (s ? PLAN_STATUS[s] || s : '—');
function goSampling() {
  location.hash = '#/admin/lims/sampling';
}
const statusTone = computed(() => detail.value?.sample.status === 'stored' ? 'st-ok' : 'st-warn');

function fmt(v?: string | null) {
  return v ? String(v).slice(0, 16).replace('T', ' ') : '—';
}
function close() { emit('close'); }

async function load() {
  Object.assign(draft,{days:'',quantity:'',unit:'',note:'',password:''});
  if (!props.sampleId) return;
  loading.value = true;
  error.value = '';
  msg.value = '';
  try {
    detail.value = await limsApi.sampleDetail(props.sampleId);
    const s = detail.value.sample;
    Object.assign(form, {
      container: s.container ?? '', amountText: s.amountText ?? '', preservation: s.preservation ?? '',
      location: s.location ?? '', anomaly: s.anomaly ?? '',
    });
  } catch (e) {
    error.value = e instanceof Error ? e.message : '样品详情加载失败';
  } finally {
    loading.value = false;
  }
}

async function save(andStore: boolean) {
  if (!props.sampleId) return;
  saving.value = true;
  msg.value = '';
  try {
    await limsApi.updateSample(props.sampleId, { ...form });
    if (andStore) {
      if (!form.location.trim()) {
        msgOk.value = false;
        msg.value = '请先填写库位，再确认入库';
        return;
      }
      await limsApi.sampleStatus(props.sampleId, 'stored', undefined, { ...form });
    }
    msgOk.value = true;
    msg.value = andStore ? '已保存并入库' : '样品资料已保存';
    emit('saved');
    await load();
  } catch (e) {
    msgOk.value = false;
    msg.value = e instanceof Error ? e.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

function actionText(action: string) {
  return ({
    'retention.request':'申请留样','retention.extend':'申请延期','retention.approve':'留样审批通过','retention.reject':'留样审批驳回',
    'sample.outbound':'领用出库','sample.return':'归还','sample.dispose.apply':'申请销毁','sample.dispose.withdraw':'撤回销毁',
    'sample.dispose.approve':'销毁通过','sample.dispose.reject':'驳回销毁','sample_doc.void':'流转单作废',
    'sample.collect': '现场采样',
    'sample.receive': '样品接收',
    'sample.status': '状态流转',
    'sample.info_update': '资料/库位更新',
  } as Record<string, string>)[action] || action;
}

function eventText(ev: SampleEvent) {
  const d = ev.detail || {};
  if (ev.action.startsWith('retention.')) {
    const r=d.request as Record<string,unknown>;
    return [r?.days && r.days+' 天', r?.location, r?.quantity && r.quantity+' '+r.unit, d.note, d.until && '到期 '+d.until].filter(Boolean).join(' · ');
  }
  if (d.docNo) return [d.docNo,d.holder,d.purpose,d.method,d.reason,d.opinion].filter(Boolean).join(' · ');
  if (ev.action === 'sample.status') {
    return `${STATUS[String(d.from)] || d.from || '—'} → ${STATUS[String(d.to)] || d.to || '—'}${d.reason ? `；原因：${d.reason}` : ''}`;
  }
  if (ev.action === 'sample.receive') {
    const parts = [`接收状态：${condText(String(d.cond || ''))}`];
    if (d.container) parts.push(`容器：${d.container}`);
    if (d.preservation) parts.push(`保存：${d.preservation}`);
    if (d.anomaly) parts.push(`异常：${d.anomaly}`);
    return parts.join('；');
  }
  if (ev.action === 'sample.collect') {
    return [d.addr ? `地点：${d.addr}` : '', d.lat ? `GPS：${d.lat},${d.lng}` : '', d.note ? `备注：${d.note}` : ''].filter(Boolean).join('；') || '采样信息已记录';
  }
  if (ev.action === 'sample.info_update' && d.changes) {
    const labels: Record<string, string> = {
      container: '容器', amountText: '数量', preservation: '保存条件', location: '库位', anomaly: '异常',
    };
    return Object.entries(d.changes as Record<string, { from: string | null; to: string | null }>)
      .map(([k, v]) => `${labels[k] || k}：${v.from || '空'} → ${v.to || '空'}`).join('；');
  }
  return '';
}

function condText(v: string) {
  return ({
    normal: '正常', cold: '冷链', frozen: '冷冻', damaged: '破损', leak: '泄漏',
    insufficient: '样品量不足', label_missing: '标签缺失',
  } as Record<string, string>)[v] || v;
}

watch(() => props.sampleId, load, { immediate: true });
</script>

<style scoped>
.sd-mask { position: fixed; inset: 0; background: rgba(15,23,42,.42); z-index: 80; display: flex; justify-content: flex-end; }
.sd-drawer { width: 560px; max-width: calc(100vw - 24px); height: 100%; background: #f8fafc; box-shadow: -18px 0 44px rgba(15,23,42,.22); display: flex; flex-direction: column; }
.sd-head { display: flex; justify-content: space-between; gap: 16px; padding: 20px 22px 14px; background: #fff; border-bottom: 1px solid #e2e8f0; }
.sd-head h2 { margin: 0 0 7px; font-size: 18px; color: #0f172a; }
.sd-head p { margin: 0; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12.5px; color: #475569; }
.sd-head em { font-style: normal; color: #64748b; }
.sd-icon { border: 0; background: transparent; font-size: 26px; line-height: 1; color: #64748b; cursor: pointer; }
.sd-state { padding: 70px 20px; text-align: center; color: #64748b; }
.sd-state.err { color: #b91c1c; }
.sd-status-line { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 13px 22px; font-size: 12px; }
.badge { display: inline-flex; align-items: center; border-radius: 999px; padding: 3px 9px; font-weight: 700; font-size: 12px; }
.st-ok { background: #dcfce7; color: #166534; }
.st-warn { background: #fef3c7; color: #92400e; }
.muted { color: #64748b; }
.sd-card { margin: 0 16px 14px; padding: 15px 16px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; }
.sd-card h3 { margin: 0 0 13px; font-size: 13.5px; color: #1d4ed8; padding-left: 9px; border-left: 3px solid #2563eb; }
.hold-grid{margin-top:12px}.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 14px; }
label { display: flex; flex-direction: column; gap: 6px; }
label.full { grid-column: 1 / -1; }
label span { font-size: 12px; font-weight: 700; color: #334155; }
.sd-card label b { font-size: 12.5px; font-weight: 600; color: #0f172a; line-height: 1.5; word-break: break-all; }
.sd-card label small { font-size: 11.5px; line-height: 1.5; }
.inp { width: 100%; box-sizing: border-box; height: 34px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0 10px; font-size: 13px; background: #fff; color: #0f172a; }
textarea.inp { height: auto; padding: 8px 10px; resize: vertical; font-family: inherit; }
.field-note { margin: 12px 0 0; padding: 9px 10px; background: #f1f5f9; border-radius: 8px; font-size: 12px; color: #475569; line-height: 1.6; }
.timeline { list-style: none; margin: 0; padding: 0 0 0 4px; }
.timeline li { position: relative; display: grid; grid-template-columns: 16px 1fr; gap: 9px; padding-bottom: 15px; }
.timeline li::before { content: ''; position: absolute; left: 5px; top: 14px; bottom: -2px; width: 1px; background: #cbd5e1; }
.timeline li:last-child::before { display: none; }
.dot { width: 11px; height: 11px; margin-top: 4px; border-radius: 50%; background: #2563eb; box-shadow: 0 0 0 3px #dbeafe; z-index: 1; }
.body { min-width: 0; }
.line { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12.5px; }
.line b { color: #0f172a; }
.line span { color: #475569; }
.line time { margin-left: auto; color: #94a3b8; font-size: 11.5px; }
.body p { margin: 5px 0 0; color: #64748b; font-size: 12px; line-height: 1.65; }
.sd-foot { margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 14px 20px; background: #fff; border-top: 1px solid #e2e8f0; }
.spacer { flex: 1; }
.msg { font-size: 12.5px; color: #b91c1c; }
.msg.ok { color: #047857; }
.btn { height: 34px; padding: 0 14px; border-radius: 8px; font-size: 13px; font-weight: 700; cursor: pointer; border: 1px solid transparent; }
.btn.primary { background: #1d4ed8; color: #fff; }
.btn.primary.strong { background: #047857; }
.btn.ghost { background: #fff; border-color: #cbd5e1; color: #334155; }
.btn:disabled { opacity: .55; cursor: not-allowed; }
.link-btn { border: 0; background: transparent; color: #1d4ed8; font-size: 11.5px; font-weight: 600; cursor: pointer; padding: 0 0 0 6px; }
.link-btn:hover { text-decoration: underline; }
</style>
