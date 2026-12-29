<script setup lang="ts">
/**
 * 委托合同电子签署面板（后台侧）
 *
 * 交互按"业务员真实动作"排，而不是按数据库字段排：
 *   发起 → 把链接发给客户 → 客户签 → 我方签 → 生效（可以打印/归档）→ 要改就作废重签
 * 面板里不放"代客户签"的入口：客户签名必须由客户本人在自己手机上完成，
 * 否则这份签名在举证时没有任何价值。
 */
import { computed, ref, watch } from 'vue';
import { limsApi, type EntrustSignState, type EntrustSignStepRow, type EntrustSignStatus } from './lims-api';

const props = defineProps<{ entrustId: string }>();
const emit = defineEmits<{ (e: 'changed'): void; (e: 'notify', msg: string): void }>();

const state = ref<EntrustSignState | null>(null);
const loading = ref(false);
const error = ref('');
const busy = ref(false);

const STATUS: Record<EntrustSignStatus, { label: string; tone: string; hint: string }> = {
  none: { label: '未发起签署', tone: 'idle', hint: '合同还是草稿。点「发起客户签署」会补合同号并生成一条客户签署链接。' },
  pending_client: { label: '待客户签署', tone: 'wait', hint: '把链接发给客户本人，客户在手机上签名即进入下一步；后台不能代签。' },
  pending_lab: { label: '待我方签署', tone: 'wait', hint: '客户已签。请受理方本人输入登录密码完成签署，合同即刻生效。' },
  signed: { label: '已生效', tone: 'ok', hint: '双方已签署，商务信息已锁定。要改金额或条款，先作废签署再重签。' },
  voided: { label: '已作废', tone: 'bad', hint: '上一次签署已作废，签名记录保留可追溯；可以重新发起一条新链接。' },
};

// 作废重签会在同一个委托单上叠出多轮签名。签名位显示"最近一轮"，历史轮次留在证据链里——
// 用 find 取第一条会一直显示已作废的旧签名，这是最容易被误读成"签错了"的地方。
const clientStep = computed<EntrustSignStepRow | null>(() => [...(state.value?.steps ?? [])].reverse().find((s) => s.step === 'client') ?? null);
const labStep = computed<EntrustSignStepRow | null>(() => [...(state.value?.steps ?? [])].reverse().find((s) => s.step === 'lab') ?? null);
/** 给证据链标轮次：一次 client 开一轮，作废重签就是第 2 轮，时间线不会看成"签了两次同名合同" */
const chain = computed(() => {
  let round = 0;
  return (state.value?.steps ?? []).map((s) => {
    if (s.step === 'client') round += 1;
    return { ...s, round: Math.max(1, round) };
  });
});
const rounds = computed(() => Math.max(1, ...chain.value.map((s) => s.round)));
/** 最后一轮之前的所有轮次都是被作废的：时间线要标出来，否则看到"签了两次"会以为系统重复记了 */
const lastRound = computed(() => rounds.value);
const statusMeta = computed(() => STATUS[(state.value?.signStatus ?? 'none') as EntrustSignStatus]);
const canSend = computed(() => ['none', 'voided', 'pending_client'].includes(state.value?.signStatus ?? 'none'));
const canLab = computed(() => state.value?.signStatus === 'pending_lab');
const canVoid = computed(() => ['pending_client', 'pending_lab', 'signed'].includes(state.value?.signStatus ?? 'none'));

const modal = ref<'' | 'send' | 'lab' | 'void'>('');
const days = ref(7);
const password = ref('');
const reason = ref('');
const copied = ref(false);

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
function shortHash(h?: string | null) { return h ? `${h.slice(0, 12)}…` : '—'; }

async function load() {
  if (!props.entrustId) return;
  loading.value = true; error.value = '';
  try {
    state.value = await limsApi.entrustSign(props.entrustId);
  } catch (e: any) {
    error.value = e?.message ?? '签署状态加载失败';
    state.value = null;
  } finally {
    loading.value = false;
  }
}
watch(() => props.entrustId, load, { immediate: true });

function openModal(m: 'send' | 'lab' | 'void') {
  modal.value = m; password.value = ''; reason.value = '';
  if (m === 'send') days.value = 7;
}

async function submitSend() {
  if (!state.value) return;
  busy.value = true;
  try {
    const r = await limsApi.sendEntrustSign(state.value.id, days.value);
    // 链接直接复制：业务员下一步就是发微信/邮件，少一次手工全选
    await copyText(r.signUrl).catch(() => undefined);
    say(`已生成签署链接（合同号 ${r.contractNo}），链接已复制`);
    modal.value = '';
    await load(); emit('changed');
  } catch (e: any) { say(e?.message ?? '发起失败'); }
  finally { busy.value = false; }
}

async function submitLab() {
  if (!state.value) return;
  if (!password.value) { say('请输入登录密码'); return; }
  busy.value = true;
  try {
    await limsApi.labSignEntrust(state.value.id, password.value, reason.value);
    say('受理方已签署，合同生效');
    modal.value = '';
    await load(); emit('changed');
  } catch (e: any) { say(e?.message ?? '签署失败'); }
  finally { busy.value = false; }
}

async function submitVoid() {
  if (!state.value) return;
  if (reason.value.trim().length < 4) { say('作废原因至少 4 个字'); return; }
  busy.value = true;
  try {
    await limsApi.voidEntrustSign(state.value.id, reason.value.trim());
    say('签署已作废，旧链接已失效；可重新发起');
    modal.value = '';
    await load(); emit('changed');
  } catch (e: any) { say(e?.message ?? '作废失败'); }
  finally { busy.value = false; }
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
    return true;
  } catch {
    window.prompt('复制这条签署链接发给客户', text);
    return false;
  }
}
</script>

<template>
  <div class="esign">
    <div v-if="loading" class="es-empty">签署状态加载中…</div>
    <div v-else-if="error" class="es-error">{{ error }}</div>

    <template v-else-if="state">
      <div class="es-top">
        <div class="es-top-left">
          <span class="es-chip" :class="statusMeta.tone">{{ statusMeta.label }}</span>
          <span class="es-contract mono">{{ state.contractNo || '合同号待生成' }}</span>
          <span class="es-amount">￥{{ Number(state.amount || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2 }) }}</span>
        </div>
        <div class="es-top-right">
          <button v-if="canSend" class="btn mini primary" :disabled="busy" @click="openModal('send')">
            {{ state.signStatus === 'none' ? '发起客户签署' : '重新发起签署' }}
          </button>
          <button v-if="state.signUrl" class="btn mini ghost" @click="copyText(state.signUrl!)">
            {{ copied ? '已复制' : '复制客户链接' }}
          </button>
          <button v-if="canLab" class="btn mini primary" :disabled="busy" @click="openModal('lab')">受理方签署</button>
          <button v-if="canVoid" class="btn mini danger-ghost" :disabled="busy" @click="openModal('void')">作废签署</button>
          <a class="btn mini ghost" :href="`#/admin/lims/entrusts/${state.id}/print`" target="_blank" rel="noopener">打印合同</a>
        </div>
      </div>

      <p class="es-hint">{{ statusMeta.hint }}</p>

      <div v-if="state.snapshotChanged" class="es-alert">
        <b>数据摘要与签署时不一致</b>
        <span>签署后有人直接改过库里的合同要素。签名本身仍然有效，但这份合同应以签署时的快照为准，请核查审计日志。</span>
      </div>
      <div v-else-if="state.signStatus === 'voided'" class="es-alert warn">
        <b>作废原因：{{ state.voidReason || '未记录' }}</b>
        <span>签名记录没有删除，仍可追溯；重新发起会生成一条新链接，旧链接已失效。</span>
      </div>
      <div v-else-if="state.expired" class="es-alert warn">
        <b>客户签署链接已过期</b>
        <span>点「重新发起签署」换一条新链接发给客户。</span>
      </div>

      <!-- 双方签署位：左客户右受理方，签完直接显示手写签名与证据 -->
      <div class="es-parties">
        <div class="es-party" :class="{ signed: !!clientStep }">
          <header>
            <span class="role">委托方（客户）</span>
            <span class="chip" :class="clientStep ? 'ok' : 'idle'">{{ clientStep ? '已签署' : '待签署' }}</span>
          </header>
          <template v-if="clientStep">
            <img v-if="clientStep.signerImage" class="sign-img" :src="clientStep.signerImage" alt="客户手写签名" />
            <div class="who">{{ clientStep.signerName }}<i v-if="clientStep.meta.title"> · {{ clientStep.meta.title }}</i></div>
            <dl>
              <div><dt>签署时间</dt><dd>{{ fmt(clientStep.signedAt) }}</dd></div>
              <div v-if="clientStep.meta.phone"><dt>手机号</dt><dd>{{ clientStep.meta.phone }}</dd></div>
              <div><dt>签名摘要</dt><dd class="mono" :title="clientStep.hash">{{ shortHash(clientStep.hash) }}</dd></div>
              <div v-if="clientStep.ip"><dt>IP / 设备</dt><dd class="mono ell" :title="clientStep.ua || ''">{{ clientStep.ip }}</dd></div>
            </dl>
          </template>
          <div v-else class="es-slot">客户打开链接、手写签名并勾选同意后，这里会出现签名与时间。</div>
        </div>

        <div class="es-party" :class="{ signed: !!labStep }">
          <header>
            <span class="role">受理方（实验室）</span>
            <span class="chip" :class="labStep ? 'ok' : 'idle'">{{ labStep ? '已签署' : state.signStatus === 'pending_lab' ? '待我方签署' : '待签' }}</span>
          </header>
          <template v-if="labStep">
            <img v-if="labStep.signerImage" class="sign-img" :src="labStep.signerImage" alt="受理方手写签名" />
            <div class="who">{{ labStep.signerName }}</div>
            <dl>
              <div><dt>签署时间</dt><dd>{{ fmt(labStep.signedAt) }}</dd></div>
              <div><dt>签署账号</dt><dd class="mono">{{ labStep.signerAccount }}</dd></div>
              <div><dt>签名摘要</dt><dd class="mono" :title="labStep.hash">{{ shortHash(labStep.hash) }}</dd></div>
            </dl>
          </template>
          <div v-else class="es-slot">
            {{ state.signStatus === 'pending_lab' ? '客户已签，等你用本人签名档案 + 登录密码完成签署。' : '客户签署完成后，由受理方本人签署。' }}
          </div>
        </div>
      </div>

      <!-- 证据链：每一步都带上前一步的 hash，串起来就是不可抵赖的签署顺序 -->
      <div v-if="state.steps.length" class="es-chain">
        <div class="es-chain-head">
          <b>签署证据链</b>
          <span class="muted">快照摘要 {{ shortHash(state.snapshotHash || state.currentHash) }}；每步 hash 串前一步，改动任一步都会断链</span>
        </div>
        <ol>
          <li v-for="(s, i) in chain" :key="i">
            <span class="dot" :class="s.step"></span>
            <div class="chain-main">
              <b><i v-if="rounds > 1" class="round">第 {{ s.round }} 轮</i>{{ s.step === 'client' ? '委托方' : '受理方' }} · {{ s.signerName }}</b>
              <span v-if="rounds > 1 && s.round < lastRound" class="void-tag">已作废</span>
              <span class="muted">{{ fmt(s.signedAt) }}<template v-if="s.reason"> · {{ s.reason }}</template></span>
            </div>
            <div class="chain-hash mono" :title="`payload ${s.payloadHash}\nprev ${s.prevHash || '(起点)'}\nhash ${s.hash}`">
              {{ shortHash(s.hash) }}
            </div>
          </li>
        </ol>
      </div>
    </template>

    <!-- 发起 / 我方签署 / 作废：三个动作共用一个小弹窗，避免页面里塞三套表单 -->
    <div v-if="modal" class="es-mask" @click.self="modal = ''">
      <div class="es-modal">
        <header>
          <b v-if="modal === 'send'">发起客户签署</b>
          <b v-else-if="modal === 'lab'">受理方签署</b>
          <b v-else>作废签署</b>
          <button class="x" @click="modal = ''">×</button>
        </header>

        <template v-if="modal === 'send'">
          <p class="es-modal-tip">会补一个合同号（没有才补），并生成一条有效期内的客户签署链接。链接只给客户本人，后台看不到客户密码，也不能代签。</p>
          <label class="es-field">链接有效期
            <select v-model.number="days">
              <option :value="3">3 天（客户当天能签）</option>
              <option :value="7">7 天（默认）</option>
              <option :value="15">15 天（走流程审批）</option>
              <option :value="30">30 天（跨月合同）</option>
            </select>
          </label>
          <footer>
            <button class="btn ghost" @click="modal = ''">取消</button>
            <button class="btn primary" :disabled="busy" @click="submitSend">{{ busy ? '生成中…' : '生成并复制链接' }}</button>
          </footer>
        </template>

        <template v-else-if="modal === 'lab'">
          <p class="es-modal-tip">用你本人的手写签名档案签署，并重新输入登录密码——签名要担责，不能只点一下按钮。合同生效后商务字段自动锁定。</p>
          <label class="es-field">登录密码
            <input v-model="password" type="password" placeholder="重新输入登录密码" @keyup.enter="submitLab" />
          </label>
          <label class="es-field">签署意见（可选）
            <input v-model="reason" maxlength="60" placeholder="如：条款已核对，同意受理" />
          </label>
          <footer>
            <button class="btn ghost" @click="modal = ''">取消</button>
            <button class="btn primary" :disabled="busy" @click="submitLab">{{ busy ? '签署中…' : '确认签署' }}</button>
          </footer>
        </template>

        <template v-else>
          <p class="es-modal-tip">作废后旧链接立即失效，签名记录保留。改完商务信息可以重新发起。</p>
          <label class="es-field">作废原因（必填）
            <textarea v-model="reason" rows="3" maxlength="120" placeholder="如：客户要求把交期从 7 天改为 5 天，需重签" />
          </label>
          <footer>
            <button class="btn ghost" @click="modal = ''">取消</button>
            <button class="btn danger" :disabled="busy" @click="submitVoid">{{ busy ? '处理中…' : '确认作废' }}</button>
          </footer>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.esign { border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; padding: 14px 16px; }
.es-empty, .es-error { padding: 18px; text-align: center; color: #64748b; font-size: 13px; }
.es-error { color: #b91c1c; }
.es-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.es-top-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.es-top-right { display: flex; gap: 6px; flex-wrap: wrap; }
.es-chip { display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 11px; font-size: 12px; font-weight: 600; }
.es-chip.idle { background: #f1f5f9; color: #475569; }
.es-chip.wait { background: #fef3c7; color: #92400e; }
.es-chip.ok { background: #dcfce7; color: #166534; }
.es-chip.bad { background: #fee2e2; color: #991b1b; }
.es-contract { font-size: 13px; color: #0f172a; }
.es-amount { font-size: 13px; color: #64748b; }
.es-hint { margin: 8px 0 12px; font-size: 12px; color: #64748b; line-height: 1.6; }
.es-alert { display: flex; flex-direction: column; gap: 2px; padding: 9px 12px; margin-bottom: 12px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; font-size: 12px; color: #991b1b; }
.es-alert.warn { background: #fffbeb; border-color: #fde68a; color: #92400e; }
.es-alert span { color: inherit; opacity: .85; }
.es-parties { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.es-party { border: 1px dashed #cbd5e1; border-radius: 8px; padding: 10px 12px; background: #f8fafc; min-height: 150px; }
.es-party.signed { border-style: solid; border-color: #bbf7d0; background: #f6fef9; }
.es-party header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.es-party .role { font-size: 12px; color: #475569; font-weight: 600; }
.es-party .chip { font-size: 11px; padding: 1px 7px; border-radius: 9px; background: #f1f5f9; color: #475569; }
.es-party .chip.ok { background: #dcfce7; color: #166534; }
.sign-img { max-width: 100%; height: 64px; object-fit: contain; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; }
.who { margin: 6px 0 4px; font-size: 13px; color: #0f172a; font-weight: 600; }
.who i { font-style: normal; font-weight: 400; color: #64748b; }
.es-party dl { margin: 0; display: grid; gap: 2px; }
.es-party dl > div { display: flex; gap: 8px; font-size: 11.5px; color: #475569; }
.es-party dt { width: 62px; flex: none; color: #94a3b8; }
.es-party dd { margin: 0; min-width: 0; }
.ell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.es-slot { margin-top: 26px; font-size: 12px; color: #94a3b8; line-height: 1.7; text-align: center; }
.es-chain { margin-top: 14px; border-top: 1px solid #eef2f7; padding-top: 10px; }
.es-chain-head { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; font-size: 12px; }
.es-chain-head .muted { color: #94a3b8; font-size: 11.5px; }
.es-chain ol { list-style: none; margin: 8px 0 0; padding: 0; display: grid; gap: 6px; }
.es-chain li { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.es-chain .dot { width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; flex: none; }
.es-chain .dot.client { background: #2563eb; }
.es-chain .dot.lab { background: #16a34a; }
.chain-main { display: flex; gap: 8px; flex-wrap: wrap; }
.chain-main .muted { color: #94a3b8; }
.void-tag { font-size: 11px; color: #991b1b; background: #fee2e2; border-radius: 4px; padding: 0 4px; }
.round { font-style: normal; font-size: 11px; color: #64748b; background: #f1f5f9; border-radius: 4px; padding: 0 4px; margin-right: 5px; }
.chain-hash { margin-left: auto; color: #64748b; }
.es-mask { position: fixed; inset: 0; background: rgba(15, 23, 42, .35); display: flex; align-items: center; justify-content: center; z-index: 90; }
.es-modal { width: min(440px, 92vw); background: #fff; border-radius: 12px; padding: 16px 18px; box-shadow: 0 20px 48px rgba(15, 23, 42, .22); }
.es-modal header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.es-modal header b { font-size: 15px; color: #0f172a; }
.es-modal .x { border: 0; background: transparent; font-size: 18px; color: #94a3b8; cursor: pointer; }
.es-modal-tip { font-size: 12px; color: #64748b; line-height: 1.7; margin: 0 0 12px; }
.es-field { display: block; font-size: 12px; color: #475569; margin-bottom: 10px; }
.es-field input, .es-field select, .es-field textarea { display: block; width: 100%; margin-top: 5px; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 7px; padding: 8px 10px; font-size: 13px; background: #fff; color: #0f172a; }
.es-field textarea { resize: vertical; }
.es-modal footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
.btn.danger { background: #dc2626; color: #fff; border-color: #dc2626; }
.btn.danger-ghost { color: #b91c1c; border-color: #fecaca; background: #fff; }
.btn.danger-ghost:hover { background: #fef2f2; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
@media (max-width: 720px) { .es-parties { grid-template-columns: 1fr; } }
</style>
