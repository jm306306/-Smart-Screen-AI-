<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { adminApi, dictOf, getBootstrap, statusClass, type Bootstrap, type DomainDef } from './admin-api';

const boot = ref<Bootstrap | null>(null);
const route = useRoute();
const mode = computed(() => {
  if (route.path.endsWith('/records')) return 'records';
  if (route.path.endsWith('/suppress')) return 'suppress';
  if (route.path.endsWith('/rules')) return 'rules';
  return 'list';
});
const domain = computed<DomainDef | undefined>(() => boot.value?.domains.find((d) => d.key === 'alarm'));

const filters = reactive({ level: '', status: '', typeCode: '', keyword: '', page: 1, pageSize: 20 });
const rows = ref<any[]>([]);
const total = ref(0);
const loading = ref(false);
const error = ref('');

const detail = ref<any | null>(null);
const drawer = ref(false);
const acting = ref<{ action: any; row: any } | null>(null);
const actForm = reactive({ note: '', assignee: '仪表班', minutes: 30 });
const toast = ref('');

const suppressRows = ref<any[]>([]);

async function load() {
  loading.value = true; error.value = '';
  try {
    if (mode.value === 'suppress') {
      suppressRows.value = await adminApi.suppress();
    } else if (mode.value !== 'rules') {
      const res = await adminApi.alarms({
        level: filters.level, status: mode.value === 'records' && !filters.status ? 'closed' : filters.status,
        typeCode: filters.typeCode, keyword: filters.keyword, page: filters.page, pageSize: filters.pageSize,
      });
      rows.value = res.items; total.value = res.total;
    }
  } catch (e: any) { error.value = e?.message ?? '加载失败'; }
  finally { loading.value = false; }
}

onMounted(async () => {
  boot.value = await getBootstrap();
  await load();
  const focus = route.query.focus;
  if (focus) await openDetail({ id: String(focus) });
});
watch(() => mode.value, () => { filters.page = 1; load(); });

function columns() { return (domain.value?.fields ?? []).filter((f) => !['sourceSystem', 'ackBy', 'ackTime'].includes(f.key)); }

function cell(row: any, f: any) {
  const v = row[f.key];
  if (f.key === 'level') return boot.value ? dictOf(boot.value, 'alarm_level').find((i) => i.value === v)?.label ?? v : v;
  if (f.key === 'typeName') return v;
  if (f.key === 'status') return boot.value ? dictOf(boot.value, 'alarm_status').find((i) => i.value === v)?.label ?? v : v;
  if (f.key === 'occurTime' || f.key === 'ackTime') return String(v ?? '—').replace('T', ' ');
  if (f.type === 'number') return v === null || v === undefined ? '—' : v;
  return v ?? '—';
}

async function openDetail(row: any) {
  try { detail.value = await adminApi.alarm(row.id); drawer.value = true; } catch (e: any) { error.value = e.message; }
}

function canAct(a: any, row: any) {
  if (!a.visibleIn?.length) return true;
  return a.visibleIn.includes(row.status);
}

function beginAct(a: any, row: any) {
  if (a.key === 'export') { exportCsv(); return; }
  actForm.note = ''; actForm.assignee = '仪表班'; actForm.minutes = 30;
  acting.value = { action: a, row };
}

async function submitAct() {
  if (!acting.value) return;
  const { action, row } = acting.value;
  try {
    const res = await adminApi.act(row.id, { action: action.key, note: actForm.note, assignee: actForm.assignee, minutes: actForm.minutes, actor: boot.value?.user.name });
    toast.value = res.message;
    acting.value = null;
    drawer.value = false;
    setTimeout(() => (toast.value = ''), 2500);
    await load();
  } catch (e: any) { error.value = e.message; }
}

function exportCsv() {
  const cols = domain.value?.fields ?? [];
  const head = cols.map((f) => f.label).join(',');
  const body = rows.value.map((r) => cols.map((f) => {
    const v = cell(r, f);
    return `"${String(v).replace(/"/g, '""')}"`;
  }).join(',')).join('\n');
  const blob = new Blob(['\ufeff' + head + '\n' + body], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `报警记录-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function statusLabel(v: string) { return dictOf(boot.value, 'alarm_status').find((i) => i.value === v)?.label ?? v; }
</script>

<template>
  <div class="page">
    <div v-if="error" class="err">{{ error }}</div>

    <!-- 规则视图：状态机 + 通知策略 + 数据来源，全部来自 domain manifest -->
    <template v-if="mode === 'rules'">
      <div class="card">
        <div class="card-h"><b>报警处置状态机</b><span>{{ domain?.name }}</span></div>
        <div class="flow">
          <div v-for="w in domain?.workflow ?? []" :key="`${w.from}-${w.on}`" class="flow-step">
            <span class="st">{{ statusLabel(w.from) }}</span>
            <em>→ {{ w.on }}</em>
            <span class="st">{{ statusLabel(w.to) }}</span>
            <p>{{ w.note }}</p>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><b>推送与升级</b><span>未确认自动升级</span></div>
        <div class="rule">
          <div class="kv"><span>通道</span><b>{{ domain?.notify?.channels.join(' / ') }}</b></div>
          <div class="kv"><span>首推延迟</span><b>{{ domain?.notify?.delaySec }}s</b></div>
          <div class="kv"><span>升级链</span><b>{{ domain?.notify?.escalate.map((e) => `${e.afterSec / 60}min → ${e.to}`).join('；') }}</b></div>
          <div class="kv full"><span>消息模板</span><b>{{ domain?.notify?.template }}</b></div>
        </div>
      </div>
      <div class="card">
        <div class="card-h"><b>数据来源</b><span>接入方式</span></div>
        <table class="tbl">
          <thead><tr><th>来源</th><th>协议</th><th>说明</th></tr></thead>
          <tbody><tr v-for="s in domain?.sources ?? []" :key="s.name"><td>{{ s.name }}</td><td>{{ s.protocol }}</td><td>{{ s.note }}</td></tr></tbody>
        </table>
      </div>
    </template>

    <!-- 屏蔽记录 -->
    <template v-else-if="mode === 'suppress'">
      <div class="card">
        <div class="card-h"><b>报警屏蔽</b><span>到期自动恢复，屏蔽期间不推送</span></div>
        <table class="tbl">
          <thead><tr><th>屏蔽对象</th><th>原因</th><th>到期时间</th><th>操作人</th><th>状态</th></tr></thead>
          <tbody>
            <tr v-for="s in suppressRows" :key="s.id">
              <td class="mono">{{ s.scope }}</td><td>{{ s.reason }}</td><td>{{ s.until }}</td><td>{{ s.createdBy }}</td>
              <td><span class="badge st-idle">{{ s.status }}</span></td>
            </tr>
            <tr v-if="!suppressRows.length"><td colspan="5" class="empty">暂无屏蔽记录</td></tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- 列表 / 记录 -->
    <template v-else>
      <div class="filters">
        <input v-model="filters.keyword" class="inp" placeholder="报警编号 / 设备 / 测点 / 描述" @keyup.enter="filters.page = 1; load()" />
        <select v-model="filters.level" class="inp" @change="filters.page = 1; load()">
          <option value="">全部等级</option>
          <option v-for="i in dictOf(boot, 'alarm_level')" :key="i.value" :value="i.value">{{ i.label }}</option>
        </select>
        <select v-model="filters.typeCode" class="inp" @change="filters.page = 1; load()">
          <option value="">全部类型</option>
          <option v-for="i in dictOf(boot, 'alarm_type')" :key="i.value" :value="i.value">{{ i.label }}</option>
        </select>
        <select v-if="mode !== 'records'" v-model="filters.status" class="inp" @change="filters.page = 1; load()">
          <option value="">全部状态</option>
          <option v-for="i in dictOf(boot, 'alarm_status')" :key="i.value" :value="i.value">{{ i.label }}</option>
        </select>
        <button class="btn" @click="filters.page = 1; load()">查询</button>
        <span class="spacer" />
        <button class="btn ghost" @click="exportCsv">导出 CSV</button>
      </div>

      <div class="card">
        <div class="card-h"><b>{{ mode === 'records' ? '报警记录' : '实时报警' }}</b><span>共 {{ total }} 条</span></div>
        <table class="tbl alarm">
          <thead>
            <tr>
              <th v-for="f in columns()" :key="f.key" :style="{ width: f.width ? f.width + 'px' : undefined }">{{ f.label }}</th>
              <th style="width: 150px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in rows" :key="r.id" @click="openDetail(r)">
              <td v-for="f in columns()" :key="f.key" :class="{ mono: f.primary, ell: f.ellipsis }">
                <span v-if="f.key === 'level'" class="badge" :class="statusClass(boot, 'alarm_level', r.level)">{{ cell(r, f) }}</span>
                <span v-else-if="f.key === 'status'" class="badge" :class="statusClass(boot, 'alarm_status', r.status)">{{ cell(r, f) }}</span>
                <span v-else>{{ cell(r, f) }}</span>
              </td>
              <td class="ops" @click.stop>
                <button v-for="a in (domain?.actions ?? []).filter((x) => x.key !== 'export' && canAct(x, r)).slice(0, 2)" :key="a.key"
                  class="btn mini" :class="a.variant" @click="beginAct(a, r)">{{ a.label }}</button>
              </td>
            </tr>
            <tr v-if="!rows.length && !loading"><td :colspan="columns().length + 1" class="empty">没有匹配的报警</td></tr>
          </tbody>
        </table>
        <div class="pager">
          <span>第 {{ filters.page }} 页 · 每页 {{ filters.pageSize }}</span>
          <button class="btn mini" :disabled="filters.page <= 1" @click="filters.page--; load()">上一页</button>
          <button class="btn mini" :disabled="filters.page * filters.pageSize >= total" @click="filters.page++; load()">下一页</button>
        </div>
      </div>
    </template>

    <div v-if="toast" class="toast">{{ toast }}</div>

    <!-- 详情抽屉 -->
    <div v-if="drawer" class="mask" @click.self="drawer = false">
      <aside class="drawer">
        <div class="d-h">
          <div><small>报警详情</small><b>{{ detail?.id }}</b></div>
          <button class="btn mini" @click="drawer = false">关闭</button>
        </div>
        <div v-if="detail" class="d-body">
          <div class="d-title">
            <span class="badge" :class="statusClass(boot, 'alarm_level', detail.level)">{{ statusLabel(detail.level) }}</span>
            <b>{{ detail.title }}</b>
            <span class="badge" :class="statusClass(boot, 'alarm_status', detail.status)">{{ statusLabel(detail.status) }}</span>
          </div>
          <div class="d-grid">
            <div><span>区域/装置</span><b>{{ detail.siteName ?? detail.site_id }}</b></div>
            <div><span>设备</span><b>{{ detail.assetName ?? detail.asset_id }}</b></div>
            <div><span>测点</span><b>{{ detail.pointName ?? detail.point_id }}</b></div>
            <div><span>来源</span><b>{{ detail.source_system }}</b></div>
            <div><span>触发值</span><b>{{ detail.trigger_value ?? '—' }}</b></div>
            <div><span>阈值</span><b>{{ detail.threshold ?? '—' }}</b></div>
            <div><span>发生时间</span><b>{{ detail.occur_time }}</b></div>
            <div><span>确认人</span><b>{{ detail.ackBy ?? '—' }}</b></div>
          </div>
          <div class="d-sec">处置建议</div>
          <ul class="tips">
            <li>核对同测点前后 15 分钟趋势与相邻测点，排除仪表跳变。</li>
            <li>L1/L2 报警 5 分钟内确认；涉及可燃气体/硫化氢先通知 HSE 与值班长。</li>
            <li>误报走「屏蔽」，必须填写原因，到期自动恢复。</li>
          </ul>
          <div class="d-sec">附近同类报警</div>
          <div class="sim">
            <div v-for="s in detail.similar ?? []" :key="s.id">{{ s.id }} · {{ s.occurTime }} · {{ statusLabel(s.status) }}</div>
            <div v-if="!detail.similar?.length" class="empty">近 7 天无同类</div>
          </div>
          <div class="d-sec">推送记录</div>
          <div class="notify">
            <div v-for="(n, i) in detail.notify ?? []" :key="i">{{ n.sentAt }} · {{ n.channel }} → {{ n.target }} · {{ n.status }}</div>
            <div v-if="!detail.notify?.length" class="empty">暂无推送记录</div>
          </div>
        </div>
        <div class="d-foot">
          <button v-for="a in (domain?.actions ?? []).filter((x) => x.key !== 'export' && detail && canAct(x, detail))" :key="a.key"
            class="btn" :class="a.variant" @click="beginAct(a, detail)">{{ a.label }}</button>
        </div>
      </aside>
    </div>

    <!-- 动作确认 -->
    <div v-if="acting" class="mask center" @click.self="acting = null">
      <div class="dialog">
        <div class="dlg-h"><b>{{ acting.action.label }} · {{ acting.row.id }}</b></div>
        <div class="dlg-b">
          <p v-if="acting.action.confirm" class="warn">{{ acting.action.confirm }}</p>
          <label v-if="acting.action.key === 'dispatch'">指派班组
            <select v-model="actForm.assignee" class="inp"><option>仪表班</option><option>电气班</option><option>压缩机班</option><option>HSE</option></select>
          </label>
          <label v-if="acting.action.key === 'suppress'">屏蔽时长（分钟）
            <input v-model.number="actForm.minutes" class="inp" type="number" min="5" max="1440" />
          </label>
          <label v-if="acting.action.requireNote">{{ acting.action.key === 'close' ? '处置结果' : '原因' }}
            <textarea v-model="actForm.note" class="inp ta" rows="3" placeholder="必填，写入操作日志" />
          </label>
        </div>
        <div class="dlg-f">
          <button class="btn ghost" @click="acting = null">取消</button>
          <button class="btn primary" @click="submitAct">确定</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; }
.err { padding: 8px 12px; border: 1px solid rgba(255, 90, 110, 0.5); color: #ff8f9c; font-size: 12px; background: rgba(255, 90, 110, 0.08); }
.filters { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.inp { height: 30px; padding: 0 10px; color: #cfe3fa; background: rgba(10, 24, 43, 0.9); border: 1px solid rgba(80, 130, 200, 0.35); border-radius: 2px; font-size: 12px; outline: none; min-width: 120px; }
.inp:focus { border-color: #39d6f6; }
.ta { height: auto; padding: 8px 10px; width: 100%; resize: vertical; }
.btn { height: 30px; padding: 0 12px; color: #cfe3fa; background: rgba(28, 60, 96, 0.6); border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 2px; font-size: 12px; cursor: pointer; }
.btn:hover { border-color: #39d6f6; color: #eaf7ff; }
.btn.mini { height: 24px; padding: 0 8px; font-size: 11px; }
.btn.ghost { background: transparent; }
.btn.primary { background: rgba(57, 214, 246, 0.18); border-color: rgba(57, 214, 246, 0.6); color: #bff2ff; }
.btn.warning { background: rgba(255, 176, 32, 0.14); border-color: rgba(255, 176, 32, 0.5); color: #ffd489; }
.btn.danger { background: rgba(255, 90, 110, 0.12); border-color: rgba(255, 90, 110, 0.5); color: #ffb3bd; }
.btn:disabled { opacity: 0.4; cursor: default; }
.spacer { flex: 1; }
.card { border: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.6); }
.card-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.2); font-size: 13px; }
.card-h span { font-size: 11px; color: #7d9dc4; }
.tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.tbl th { padding: 8px 10px; text-align: left; font-weight: 500; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border-bottom: 1px solid rgba(80, 130, 200, 0.22); white-space: nowrap; }
.tbl td { padding: 7px 10px; border-bottom: 1px solid rgba(80, 130, 200, 0.12); color: #cfe3fa; }
.tbl tbody tr { cursor: pointer; }
.tbl tbody tr:hover { background: rgba(57, 214, 246, 0.05); }
.mono { font-family: ui-monospace, Menlo, monospace; color: #9fd8ff; }
.ell { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ops { display: flex; gap: 6px; }
.badge { display: inline-block; padding: 1px 7px; border-radius: 2px; font-size: 10.5px; border: 1px solid transparent; }
.st-ok { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.4); background: rgba(46, 229, 160, 0.08); }
.st-warn { color: #ffb020; border-color: rgba(255, 176, 32, 0.4); background: rgba(255, 176, 32, 0.08); }
.st-alarm { color: #ff5a6e; border-color: rgba(255, 90, 110, 0.45); background: rgba(255, 90, 110, 0.1); }
.st-offline { color: #8fa6be; border-color: rgba(143, 166, 190, 0.4); background: rgba(143, 166, 190, 0.08); }
.st-idle { color: #39d6f6; border-color: rgba(57, 214, 246, 0.4); background: rgba(57, 214, 246, 0.08); }
.empty { padding: 20px; text-align: center; color: #6f8fb6; cursor: default; }
.pager { display: flex; align-items: center; gap: 8px; justify-content: flex-end; padding: 10px 14px; font-size: 11px; color: #7d9dc4; }
.flow { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; padding: 12px; }
.flow-step { padding: 10px; border: 1px dashed rgba(80, 130, 200, 0.35); font-size: 11px; }
.flow-step .st { color: #eaf7ff; }
.flow-step em { color: #39d6f6; font-style: normal; margin: 0 6px; }
.flow-step p { margin: 6px 0 0; color: #8fb0d8; line-height: 1.5; }
.rule { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; padding: 12px; }
.kv { font-size: 11.5px; }
.kv span { display: block; color: #7d9dc4; margin-bottom: 4px; }
.kv b { color: #cfe3fa; font-weight: 500; }
.kv.full { grid-column: 1 / -1; }
.mask { position: fixed; inset: 0; background: rgba(2, 8, 16, 0.6); z-index: 90; display: flex; justify-content: flex-end; }
.mask.center { align-items: center; justify-content: center; }
.drawer { width: 520px; height: 100%; display: flex; flex-direction: column; background: linear-gradient(180deg, #0c1e34, #071120); border-left: 1px solid rgba(57, 214, 246, 0.35); box-shadow: -12px 0 30px rgba(0, 0, 0, 0.5); }
.d-h { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid rgba(80, 130, 200, 0.25); }
.d-h small { display: block; font-size: 10px; color: #7d9dc4; letter-spacing: 1px; }
.d-h b { font-size: 14px; color: #eaf7ff; }
.d-body { flex: 1; overflow: auto; padding: 14px 16px; }
.d-title { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.d-title b { font-size: 13.5px; color: #eaf7ff; }
.d-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 10px; border: 1px solid rgba(80, 130, 200, 0.22); background: rgba(13, 30, 52, 0.5); }
.d-grid div span { display: block; font-size: 10px; color: #7d9dc4; margin-bottom: 3px; }
.d-grid div b { font-size: 12px; color: #cfe3fa; font-weight: 500; }
.d-sec { margin: 16px 0 8px; font-size: 11px; color: #39d6f6; letter-spacing: 1px; }
.tips { margin: 0; padding-left: 18px; font-size: 11.5px; color: #9dbcdd; line-height: 1.8; }
.sim, .notify { font-size: 11px; color: #9dbcdd; line-height: 1.9; }
.d-foot { padding: 10px 16px; border-top: 1px solid rgba(80, 130, 200, 0.25); display: flex; gap: 8px; justify-content: flex-end; }
.dialog { width: 420px; background: #0c1e34; border: 1px solid rgba(57, 214, 246, 0.4); box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6); }
.dlg-h { padding: 12px 16px; border-bottom: 1px solid rgba(80, 130, 200, 0.25); font-size: 13px; color: #eaf7ff; }
.dlg-b { padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; font-size: 12px; }
.dlg-b label { display: flex; flex-direction: column; gap: 6px; color: #8fb0d8; font-size: 11px; }
.dlg-b .warn { color: #ffc94d; font-size: 11.5px; margin: 0; }
.dlg-f { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid rgba(80, 130, 200, 0.25); }
.toast { position: fixed; right: 24px; top: 72px; padding: 8px 14px; background: rgba(46, 229, 160, 0.14); border: 1px solid rgba(46, 229, 160, 0.5); color: #9ff5cd; font-size: 12px; z-index: 100; }
@media (max-width: 1200px) { .flow, .rule { grid-template-columns: 1fr; } .drawer { width: 100%; } }
</style>
