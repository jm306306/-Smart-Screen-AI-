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
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { getBootstrap } from './admin-api';
import { limsApi, type AuditRow, type EntrustRow, type LimsMeta, type SignRow, type TaskRow } from './lims-api';

type Tab = 'entrusts' | 'tasks' | 'audit';
const route = useRoute();
const tab = computed<Tab>(() => {
  const seg = route.path.split('/').pop() ?? 'entrusts';
  return (['entrusts', 'tasks', 'audit'].includes(seg) ? seg : 'entrusts') as Tab;
});

const TITLE: Record<Tab, string> = { entrusts: '委托任务单', tasks: '检测任务', audit: '审计与签名' };
const DESC: Record<Tab, string> = {
  entrusts: '一个任务单 = 一批样品 × 一组检测项。样品编号、任务单号按编号规则自动生成，不手填。',
  tasks: '录入结果 → 校核 → 审核 → 批准。每一步签名都要重新输自己的登录密码，且必须是不同的人。',
  audit: '所有写操作只追加、按哈希链串起来；签名单独绑"签名时点的结果内容"，事后改数会被验出来。',
};

const me = reactive<{ role: string; perms: string[]; name: string }>({ role: '', perms: [], name: '' });
const can = (perm: string) => me.role === 'admin' || me.perms.includes(perm);

const meta = ref<LimsMeta | null>(null);
const entrusts = ref<EntrustRow[]>([]);
const tasks = ref<TaskRow[]>([]);
const auditRows = ref<AuditRow[]>([]);
const auditVerify = ref<{ ok: boolean; total: number; brokenAt: string | null; brokenIndex: number } | null>(null);
const loading = ref(false);
const error = ref('');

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
    { label: '超标', value: s.fail, tone: s.fail ? 'st-alarm' : '' },
  ];
});

async function loadMeta() {
  meta.value = await limsApi.meta();
  labels.value = meta.value.statusLabels;
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    if (tab.value === 'entrusts') {
      entrusts.value = (await limsApi.entrusts({ keyword: keyword.value.trim() || undefined })).rows;
    } else if (tab.value === 'tasks') {
      tasks.value = (await limsApi.tasks({ status: statusFilter.value || undefined, keyword: keyword.value.trim() || undefined })).rows;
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
  await Promise.all([loadMeta(), load()]);
}

/** 顶部 toast：导入/签名这类动作的即时反馈都走它，别用 alert 打断节奏 */
const toast = ref('');
function say(msg: string) {
  toast.value = msg;
  setTimeout(() => { toast.value = ''; }, 4200);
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
async function saveResult(t: TaskRow) {
  const value = (draft[t.id] ?? '').trim();
  if (!value) { say('先填结果再保存'); return; }
  try {
    const res = await limsApi.enterResult(t.id, value);
    draft[t.id] = '';
    say(`已录入 ${t.sampleCode} / ${t.itemName}：${res.result}（${res.judge === 'pass' ? '合格' : res.judge === 'fail' ? '超标' : '不判定'}）`);
    await reloadAll();
  } catch (e: any) {
    say(e?.message ?? '保存失败');
  }
}

// ── 签名 ────────────────────────────────────────────────────
const sign = reactive({
  open: false, error: '', saving: false, password: '', reason: '',
  task: null as TaskRow | null, step: '', label: '',
});
function openSign(t: TaskRow, step: string, label: string) {
  sign.open = true; sign.error = ''; sign.password = ''; sign.reason = '';
  sign.task = t; sign.step = step; sign.label = label;
}
async function submitSign() {
  if (!sign.task) return;
  sign.error = '';
  if (!sign.password) { sign.error = '请输入登录密码'; return; }
  sign.saving = true;
  try {
    const res = await limsApi.sign(sign.task.id, sign.step, sign.password, sign.reason.trim());
    sign.open = false;
    say(`${sign.label}完成，状态：${labels.value[res.status] ?? res.status}（签名 ${res.hash.slice(0, 8)}…）`);
    await reloadAll();
  } catch (e: any) {
    sign.error = e?.message ?? '签名失败';
  } finally {
    sign.saving = false;
  }
}

/** 同一人签下一步时先说清楚为什么点不下去，别让人点了才 403 */
function blockedReason(t: TaskRow) {
  if (!t.lastSigner) return '';
  return t.lastSigner === me.name ? `上一步是「${t.lastSigner}」签的，四眼原则要求换人` : '';
}

// ── 签名链 / 审计 ───────────────────────────────────────────
const signView = reactive({ open: false, loading: false, rows: [] as SignRow[], chainOk: true, task: null as TaskRow | null });
async function openSigns(t: TaskRow) {
  signView.open = true; signView.loading = true; signView.task = t; signView.rows = [];
  try {
    const res = await limsApi.signs(t.id);
    signView.rows = res.rows; signView.chainOk = res.chainOk;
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
    'entrust.create': '新建任务单', 'task.result': '录入结果',
    'task.sign.cross': '校核签名', 'task.sign.review': '审核签名', 'task.sign.approve': '批准签名',
  };
  return map[a] ?? a;
}

onMounted(async () => {
  try {
    const boot = await getBootstrap();
    me.role = boot.user.role; me.perms = boot.user.perms; me.name = boot.user.name;
  } catch { /* 无会话时下面的请求会给出 401 文案 */ }
  await reloadAll();
});
watch(() => route.path, () => { statusFilter.value = ''; keyword.value = ''; void load(); });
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
        <div v-if="tab !== 'audit'" class="search">
          <span class="search-ico">⌕</span>
          <input v-model="keyword" placeholder="单号 / 客户 / 样品编号 / 项目" @keyup.enter="load" />
        </div>
        <button class="btn ghost" :class="{ loading }" @click="reloadAll">刷新</button>
        <button v-if="tab === 'entrusts' && can('lims:entrust:create')" class="btn primary" @click="openCreate">＋ 新建任务单</button>
        <button v-if="tab === 'audit'" class="btn ghost" :class="{ loading: verifying }" @click="verifyChain">校验审计链</button>
      </div>
    </div>

    <div v-if="error" class="err"><span>{{ error }}</span><button @click="error = ''">×</button></div>

    <div class="meta-line">
      <template v-for="(s, i) in statsLine" :key="s.label">
        <span v-if="i" class="sep" />
        <span :class="s.tone">{{ s.label }} <b>{{ s.value }}</b></span>
      </template>
      <span class="sep" />
      <span class="muted">租户 {{ meta?.tenantId ?? '—' }}</span>
      <span class="grow" />
      <span v-if="me.role === 'lab'" class="scope-chip sm">{{ me.name }} · 实验室账号（仅检测域）</span>
    </div>

    <!-- 任务单 -->
    <template v-if="tab === 'entrusts'">
      <div class="cards">
        <div v-for="e in entrusts" :key="e.id" class="entrust">
          <div class="row1">
            <span class="mono no">{{ e.no }}</span>
            <span class="cli">{{ e.client }}</span>
            <span class="grow" />
            <span class="tag">{{ e.bizType === 'sampling' ? '采样' : e.bizType === 'compare' ? '比对' : '送样' }}</span>
          </div>
          <div class="row2">
            <span>样品 <b>{{ e.sampleCount }}</b></span>
            <span>检测项 <b>{{ e.taskCount }}</b></span>
            <span>已批准 <b :class="e.approvedCount === e.taskCount ? 'ok' : ''">{{ e.approvedCount }}</b></span>
            <span v-if="e.failCount" class="st-alarm">超标 <b>{{ e.failCount }}</b></span>
            <span class="grow" />
            <span class="muted">{{ e.contractNo || '无合同号' }}</span>
            <span class="muted">交期 {{ e.dueAt || '—' }}</span>
          </div>
          <div class="bar">
            <i :style="{ width: e.taskCount ? `${(e.approvedCount / e.taskCount) * 100}%` : '0%' }" />
          </div>
        </div>
        <div v-if="!entrusts.length && !loading" class="empty">还没有任务单，点右上角「新建任务单」建一张</div>
      </div>
    </template>

    <!-- 检测任务 -->
    <template v-else-if="tab === 'tasks'">
      <div class="filters">
        <button v-for="f in [['', '全部'], ['pending', '待录入'], ['entered', '待校核'], ['crossed', '待审核'], ['reviewed', '待批准'], ['approved', '已批准']]" :key="f[0]"
          class="chip" :class="{ on: statusFilter === f[0] }" @click="statusFilter = f[0]; load()">{{ f[1] }}</button>
        <span class="grow" />
        <span class="muted">共 {{ tasks.length }} 条</span>
      </div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th style="width: 178px">样品编号</th>
              <th style="width: 120px">检测项目</th>
              <th style="width: 128px">限值</th>
              <th style="width: 120px">结果</th>
              <th style="width: 62px">判定</th>
              <th style="width: 84px">状态</th>
              <th>链条</th>
              <th style="width: 246px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in tasks" :key="t.id">
              <td>
                <div class="mono sm">{{ t.sampleCode }}</div>
                <div class="muted sm sub" :title="`${t.entrustNo} · ${t.client}`">{{ t.entrustNo }} · {{ t.client }}</div>
              </td>
              <td>
                <div>{{ t.itemName }}</div>
                <div class="muted sm">{{ t.itemCode }}</div>
              </td>
              <td class="mono sm">{{ t.limitOp }} {{ t.limitValue }} {{ t.unit }}</td>
              <td>
                <input v-if="t.status === 'pending' || t.status === 'entered'" v-model="draft[t.id]" class="inp sm" :placeholder="t.result || '填结果'" @keyup.enter="saveResult(t)" />
                <span v-else class="mono">{{ t.result }}</span>
              </td>
              <td>
                <span v-if="t.judge === 'pass'" class="st-ok">合格</span>
                <span v-else-if="t.judge === 'fail'" class="st-alarm">超标</span>
                <span v-else class="muted">—</span>
              </td>
              <td><span class="badge" :class="STATUS_TONE[t.status]">{{ labels[t.status] }}</span></td>
              <td class="sm">
                <span v-if="!t.signCount" class="muted">未签名</span>
                <span v-else class="dim">{{ t.signCount }} 签 · 末签 {{ t.lastSigner }}</span>
              </td>
              <td class="ops">
                <button v-if="(t.status === 'pending' || t.status === 'entered') && can('lims:task:enter')" class="btn mini" @click="saveResult(t)">保存结果</button>
                <button v-if="t.status === 'entered' && can('lims:task:cross')" class="btn mini" :disabled="!!blockedReason(t)" :title="blockedReason(t)" @click="openSign(t, 'cross', '校核')">校核签名</button>
                <button v-if="t.status === 'crossed' && can('lims:task:review')" class="btn mini" :disabled="!!blockedReason(t)" :title="blockedReason(t)" @click="openSign(t, 'review', '审核')">审核签名</button>
                <button v-if="t.status === 'reviewed' && can('lims:task:approve')" class="btn mini" :disabled="!!blockedReason(t)" :title="blockedReason(t)" @click="openSign(t, 'approve', '批准')">批准签名</button>
                <button class="btn mini ghost" @click="openSigns(t)">签名</button>
              </td>
            </tr>
            <tr v-if="!tasks.length && !loading"><td colspan="8" class="empty">这个筛选下没有任务</td></tr>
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

    <!-- 签名 -->
    <div v-if="sign.open" class="mask" @click.self="sign.open = false">
      <div class="modal sm">
        <header><b>{{ sign.label }}签名</b><button class="x" @click="sign.open = false">×</button></header>
        <div class="body">
          <div v-if="sign.error" class="err sm"><span>{{ sign.error }}</span></div>
          <div class="kv">
            <span>样品 / 项目</span><b>{{ sign.task?.sampleCode }} · {{ sign.task?.itemName }}</b>
            <span>结果</span><b class="mono">{{ sign.task?.result }} {{ sign.task?.unit }}</b>
            <span>判定</span><b>{{ sign.task?.judge === 'pass' ? '合格' : sign.task?.judge === 'fail' ? '超标' : '不判定' }}</b>
            <span>签名人</span><b>{{ me.name }}</b>
          </div>
          <label class="field"><span>登录密码 *（签名不认会话，必须本人再输一次）</span><input v-model="sign.password" class="inp" type="password" placeholder="输入你的登录密码" @keyup.enter="submitSign" /></label>
          <label class="field"><span>意见</span><input v-model="sign.reason" class="inp" placeholder="数据与原始记录一致 / 方法与限值核对无误 …" /></label>
          <div class="hint-line">签名会绑定当前结果的哈希：签完之后这条数据就锁死，改数需要走变更申请。</div>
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
          <div v-else-if="!signView.rows.length" class="empty">这条检测项还没有签名</div>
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

.filters { display: flex; align-items: center; gap: 6px; }
.chip { height: 26px; padding: 0 10px; border-radius: 999px; font-size: 11px; cursor: pointer; background: rgba(14, 34, 50, .8); border: 1px solid rgba(55, 95, 128, .5); color: #9ec3da; }
.chip.on { background: rgba(30, 140, 190, .3); border-color: #38b3e0; color: #e8f8ff; }
.chip em { font-style: normal; color: #6f93ab; margin-left: 4px; }

.tbl-wrap { border-radius: 8px; border: 1px solid rgba(48, 88, 120, .5); overflow: auto; background: rgba(11, 26, 40, .7); }
.tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.tbl th { position: sticky; top: 0; text-align: left; padding: 9px 10px; background: rgba(16, 38, 56, .98); color: #7fa3bd; font-weight: 500; font-size: 11px; border-bottom: 1px solid rgba(48, 88, 120, .5); white-space: nowrap; }
.tbl td { padding: 8px 10px; border-bottom: 1px solid rgba(38, 70, 96, .45); vertical-align: middle; }
.tbl tr:hover td { background: rgba(20, 48, 70, .4); }
.detail { color: #9fc0d6; max-width: 520px; word-break: break-all; }
.ops { display: flex; gap: 4px; flex-wrap: wrap; }
.sub { max-width: 168px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.badge { display: inline-block; padding: 1px 8px; border-radius: 3px; font-size: 11px; border: 1px solid transparent; }
.st-idle { color: #9fb6c8; background: rgba(90, 120, 145, .15); border-color: rgba(110, 140, 165, .35); }
.st-warn { color: #ffcb6b; background: rgba(140, 100, 20, .18); border-color: rgba(200, 160, 60, .4); }
.st-ok { color: #4bd6a0; background: rgba(20, 110, 80, .2); border-color: rgba(60, 190, 140, .4); }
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

.toast { position: fixed; right: 22px; bottom: 22px; max-width: 460px; padding: 10px 14px; border-radius: 8px; background: rgba(12, 46, 66, .96); border: 1px solid rgba(56, 179, 224, .6); color: #d9f4ff; font-size: 12px; box-shadow: 0 12px 30px rgba(0, 0, 0, .5); z-index: 60; }
</style>
