<script setup lang="ts">
/**
 * 基础资料导入（LIMS 后台）
 *
 * 一线开局最常见的动作：把客户历年 Excel、人员上岗证台账、仪器清单整表搬进来。
 * 和老系统对接时，客户给的就是一堆 xlsx，不可能让人一条条敲。
 *
 * 和仪器结果导入同一套三段式（上传 → 预览 → 确认写入），但这里写的是主数据：
 *  · 按自然键去重：客户名称 / 上岗证编号 / 资产编号 / 车牌号，已存在就是"更新"；
 *  · 字段白名单在服务端，Excel 里多出来的列只展示不落库；
 *  · 预览里逐行给结论和原因，错的先改 Excel 再来，不允许"猜着写进去"。
 */
import { computed, onMounted, reactive, ref } from 'vue';
import { limsImportApi, limsMasterImportApi, type MasterImportBatch, type MasterImportMeta, type MasterImportRow } from './lims-api';

const toast = reactive({ text: '', kind: 'info' as 'info' | 'ok' | 'err' });
let toastTimer = 0;
function say(text: string, kind: 'info' | 'ok' | 'err' = 'info') {
  toast.text = text; toast.kind = kind;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.text = ''; }, 4600);
}

const meta = ref<MasterImportMeta | null>(null);
const kind = ref('customers');
const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const applying = ref(false);
const discarding = ref(false);
const dragging = ref(false);
const batch = ref<MasterImportBatch | null>(null);
const selected = ref<number[]>([]);
const history = ref<Array<{ id: string; kind: string; filename: string; status: string; stats: MasterImportBatch['stats']; createdAt: string; createdBy: string }>>([]);

const currentKind = computed(() => meta.value?.kinds.find((k) => k.kind === kind.value));

const STATUS_LABEL: Record<string, string> = {
  new: '待新增', update: '待更新', applied: '已写入', failed: '写入失败', error: '行有错',
};
const STATUS_TONE: Record<string, string> = {
  new: 'ok', update: 'info', applied: 'done', failed: 'bad', error: 'bad',
};

const writable = computed(() => (batch.value?.rows ?? []).filter((r) => r.status === 'new' || r.status === 'update'));
const isPreview = computed(() => batch.value?.status === 'preview');
const allChecked = computed(() => writable.value.length > 0 && writable.value.every((r) => selected.value.includes(r.line)));

function toggleAll() {
  selected.value = allChecked.value ? [] : writable.value.map((r) => r.line);
}
function toggle(line: number) {
  const i = selected.value.indexOf(line);
  if (i >= 0) selected.value.splice(i, 1); else selected.value.push(line);
}

function rowStatusText(r: MasterImportRow) {
  if (batch.value?.status === 'discarded' && (r.status === 'new' || r.status === 'update')) return '未写入';
  return STATUS_LABEL[r.status] ?? r.status;
}
function rowTone(r: MasterImportRow) {
  if (batch.value?.status === 'discarded' && (r.status === 'new' || r.status === 'update')) return 'mute';
  return STATUS_TONE[r.status] ?? 'info';
}
/** 表格里只铺前 4 个字段，够看清这一行是谁；全部字段在展开行里 */
function brief(r: MasterImportRow) {
  const cols = (currentKind.value?.columns ?? []).slice(0, 4);
  return cols.map((c) => r.data[c.camel]).filter((v) => v).join(' · ') || '—';
}

async function loadMeta() {
  try { meta.value = await limsMasterImportApi.meta(); }
  catch (e) { say((e as Error).message, 'err'); }
}
async function loadHistory() {
  try { history.value = (await limsMasterImportApi.list(10)).rows as never; }
  catch { /* 历史拉不到不影响导入 */ }
}

onMounted(async () => { await loadMeta(); await loadHistory(); });

function pick() { fileInput.value?.click(); }

/** 模板：按服务端字段顺序生成 CSV，带 BOM 和一行示例，客户直接往里填 */
function downloadTemplate() {
  const k = currentKind.value;
  if (!k) return;
  const head = k.columns.map((c) => `${c.title}${c.required ? '(*)' : ''}`);
  const sampleMap: Record<string, string[]> = {
    customers: ['北京朝阳XX水务有限公司', '朝阳水务', '市政环保', 'A', '王建国', '李工', '13800001234', 'li@example.com', '北京市朝阳区XX路 1 号', '北京朝阳XX水务有限公司', '91110105MA00XXXXXX', '中国银行朝阳支行', '1234567890123', '合作中', '老客户，年度框架合同'],
    certs: ['李静', 'lab01', '检测员/采样组长', 'SXJY-2024-013', '技术负责人授权', '2024-03-01', '2027-02-28', '水质：COD、氨氮、总磷、pH；废气：颗粒物', '有效', '初始授权'],
    equipment: ['YQ-100-01', '便携式溶解氧仪', 'JPB-607A', '采样设备', '在用', '雷磁', 'JPB607-2201', '采样设备间 A-01', '2025-06-01', '2026-06-01', '2027-05-31', '北京市计量检测科学研究院', '2026-12-31', '李静', '现场 DO/水温', ''],
    vehicles: ['京A·12345', '依维柯 得意', '采样车', '可用', '7', '86000', '2027-03-31', '2026-12-31', '王建国', '冷链改装'],
  };
  const sample = sampleMap[k.kind] ?? [];
  const lines = [head.join(',')];
  if (sample.length) lines.push(sample.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(','));
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${k.label}导入模板.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

async function upload(file: File | null | undefined) {
  if (!file) return;
  if (!kind.value) { say('先选导入对象', 'err'); return; }
  uploading.value = true;
  batch.value = null;
  selected.value = [];
  try {
    const res = await limsMasterImportApi.upload(file, kind.value);
    batch.value = res;
    kind.value = res.kind;
    selected.value = res.rows.filter((r) => r.status === 'new' || r.status === 'update').map((r) => r.line);
    const s = res.stats;
    say(`${res.filename} 解析完成：${s.rows} 行，新增 ${s.created}、更新 ${s.updated}、有错 ${s.error}`, s.error ? 'info' : 'ok');
    void loadHistory();
  } catch (e) { say((e as Error).message, 'err'); }
  finally { uploading.value = false; if (fileInput.value) fileInput.value.value = ''; }
}

function onDrop(e: DragEvent) {
  dragging.value = false;
  const f = e.dataTransfer?.files?.[0];
  void upload(f);
}
function onFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  void upload(f);
}

async function apply() {
  if (!batch.value || applying.value) return;
  if (!selected.value.length) { say('至少勾一行再写入', 'err'); return; }
  applying.value = true;
  try {
    const res = await limsMasterImportApi.apply(batch.value.id, selected.value);
    batch.value = { ...batch.value, status: 'applied', rows: res.rows, stats: res.stats };
    const failedText = res.failed.length ? `，${res.failed.length} 行失败` : '';
    say(`已写入：新增 ${res.stats.created}、更新 ${res.stats.updated}${failedText}`, res.failed.length ? 'info' : 'ok');
    selected.value = [];
    void loadHistory();
  } catch (e) { say((e as Error).message, 'err'); }
  finally { applying.value = false; }
}

async function discard() {
  if (!batch.value || discarding.value) return;
  discarding.value = true;
  try {
    await limsMasterImportApi.discard(batch.value.id, '预览阶段放弃');
    batch.value = { ...batch.value, status: 'discarded' };
    say('这批已放弃，一条都没写', 'ok');
    void loadHistory();
  } catch (e) { say((e as Error).message, 'err'); }
  finally { discarding.value = false; }
}

async function openHistory(id: string) {
  try {
    const d = await limsImportApi.detail(id);
    batch.value = { ...(d as unknown as MasterImportBatch) };
    kind.value = String((d as any).kind ?? '').replace(/^master:/, '');
    selected.value = [];
  } catch (e) { say((e as Error).message, 'err'); }
}
</script>

<template>
  <div class="mi-page">
    <header class="mi-head">
      <div>
        <div class="eyebrow">LAB / MASTER DATA</div>
        <h2>基础资料导入</h2>
        <p>客户档案、人员上岗证、仪器设备、采样车辆整表导入：按自然键去重，已存在的按行更新，不覆盖没在表里出现的字段。</p>
      </div>
      <div class="mi-actions">
        <button class="btn ghost" type="button" @click="downloadTemplate">下载{{ currentKind?.label ?? '' }}模板</button>
        <button class="btn primary" type="button" :disabled="uploading" @click="pick">{{ uploading ? '解析中…' : '上传 Excel / CSV' }}</button>
      </div>
    </header>

    <!-- 第一步：选对象。四个对象用同一套交互，客户不用记"哪张表在哪个菜单" -->
    <div class="kinds">
      <button
        v-for="k in meta?.kinds ?? []"
        :key="k.kind"
        type="button"
        class="kind"
        :class="{ active: kind === k.kind }"
        @click="kind = k.kind"
      >
        <b>{{ k.label }}</b>
        <small>按{{ k.keyLabel }}去重</small>
      </button>
      <p v-if="!meta" class="kind-empty">加载中…</p>
    </div>

    <!-- 上传区：拖进来就解析，解析完只给预览 -->
    <div
      class="drop"
      :class="{ over: dragging, busy: uploading }"
      @click="pick"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="onDrop"
    >
      <input ref="fileInput" type="file" accept=".csv,.txt,.xlsx,.xls" hidden @change="onFile" />
      <div class="drop__ico">⇪</div>
      <div class="drop__txt">
        <b>把 {{ currentKind?.label ?? '资料' }} 的 Excel 拖到这里</b>
        <small>表头按中文名识别，带 (*) 或括号说明也能认；只解析成预览，确认后才写入台账</small>
      </div>
      <span class="drop__btn">选择文件</span>
    </div>

    <!-- 第二步：预览 -->
    <section v-if="batch" class="panel">
      <div class="panel-head">
        <div class="panel-title">
          <b>{{ batch.label }}</b>
          <span class="file">{{ batch.filename }}</span>
          <span class="st" :class="'st--' + (batch.status === 'preview' ? 'warn' : batch.status === 'applied' ? 'ok' : 'mute')">
            {{ batch.status === 'preview' ? '待确认' : batch.status === 'applied' ? '已写入' : '已放弃' }}
          </span>
        </div>
        <div class="panel-ops">
          <template v-if="isPreview">
            <button class="btn ghost" type="button" :disabled="discarding" @click="discard">放弃这批</button>
            <button class="btn primary" type="button" :disabled="applying || !selected.length" @click="apply">
              {{ applying ? '写入中…' : `写入勾选的 ${selected.length} 行` }}
            </button>
          </template>
        </div>
      </div>

      <div class="chips">
        <span class="chip chip--plain">共 {{ batch.stats.rows }} 行</span>
        <span class="chip chip--ok" v-if="batch.stats.created">新增 {{ batch.stats.created }}</span>
        <span class="chip chip--info" v-if="batch.stats.updated">更新 {{ batch.stats.updated }}</span>
        <span class="chip chip--bad" v-if="batch.stats.error">行有错 {{ batch.stats.error }}</span>
        <span class="chip chip--ok" v-if="batch.stats.applied">已写 {{ batch.stats.applied }}</span>
        <span class="chip chip--bad" v-if="batch.stats.failed">失败 {{ batch.stats.failed }}</span>
      </div>

      <div class="mapping">
        <span class="mapping__label">已识别 {{ batch.header.recognized.length }} 列：</span>
        <span v-for="c in batch.header.recognized" :key="c" class="mapping__ok">{{ c }}</span>
        <template v-if="batch.header.unrecognized.length">
          <span class="mapping__label">未识别（不写入）：</span>
          <span v-for="c in batch.header.unrecognized" :key="c" class="mapping__no">{{ c }}</span>
        </template>
      </div>

      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th class="col-ck"><input type="checkbox" :checked="allChecked" :disabled="batch.status !== 'preview'" @change="toggleAll" /></th>
              <th class="col-line">行</th>
              <th>{{ batch.rows[0]?.keyLabel ?? '主键' }}</th>
              <th>内容</th>
              <th class="col-st">结论</th>
              <th>说明</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in batch.rows" :key="r.line">
              <td class="col-ck">
                <input
                  type="checkbox"
                  :checked="selected.includes(r.line)"
                  :disabled="batch.status !== 'preview' || (r.status !== 'new' && r.status !== 'update')"
                  @change="toggle(r.line)"
                />
              </td>
              <td class="col-line">{{ r.line }}</td>
              <td class="strong">{{ r.key || '—' }}</td>
              <td class="ellipsis" :title="brief(r)">{{ brief(r) }}</td>
              <td class="col-st"><span class="st" :class="'st--' + rowTone(r)">{{ rowStatusText(r) }}</span></td>
              <td class="reason">{{ r.reason || '—' }}</td>
            </tr>
            <tr v-if="!batch.rows.length"><td colspan="6" class="tbl-empty">没有数据行</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 历史批次：谁什么时候导了什么，评审要能翻 -->
    <section class="panel">
      <div class="panel-head"><div class="panel-title"><b>导入记录</b></div></div>
      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr><th>时间</th><th>对象</th><th>文件</th><th>结果</th><th>操作人</th><th class="col-op">明细</th></tr></thead>
          <tbody>
            <tr v-for="h in history" :key="h.id">
              <td class="muted">{{ h.createdAt }}</td>
              <td>{{ (meta?.kinds.find((k) => 'master:' + k.kind === h.kind)?.label) ?? h.kind }}</td>
              <td class="ellipsis" :title="h.filename">{{ h.filename }}</td>
              <td>
                <span class="st" :class="'st--' + (h.status === 'applied' ? 'ok' : h.status === 'preview' ? 'warn' : 'mute')">
                  {{ h.status === 'applied' ? '已写入' : h.status === 'preview' ? '待确认' : '已放弃' }}
                </span>
                <small class="muted"> 新增 {{ h.stats.created }} / 更新 {{ h.stats.updated }} / 错 {{ h.stats.error }}</small>
              </td>
              <td class="muted">{{ h.createdBy }}</td>
              <td class="col-op"><button class="link-btn" type="button" @click="openHistory(h.id)">查看</button></td>
            </tr>
            <tr v-if="!history.length"><td colspan="6" class="tbl-empty">还没有导入记录</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <div v-if="toast.text" class="toast" :class="'toast--' + toast.kind">{{ toast.text }}</div>
  </div>
</template>

<style scoped>
.mi-page { padding: 20px 24px 40px; color: #0f172a; }
.mi-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
.mi-head h2 { margin: 4px 0 6px; font-size: 20px; }
.mi-head p { margin: 0; color: #64748b; font-size: 13px; max-width: 720px; line-height: 1.6; }
.eyebrow { font-size: 11px; letter-spacing: .14em; color: #2563eb; font-weight: 700; }
.mi-actions { display: flex; gap: 8px; }

.kinds { display: flex; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.kind { display: flex; flex-direction: column; gap: 2px; padding: 10px 16px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; cursor: pointer; text-align: left; color: #0f172a; }
.kind b { font-size: 13.5px; }
.kind small { color: #94a3b8; font-size: 11.5px; }
.kind:hover { border-color: #93c5fd; }
.kind.active { border-color: #2563eb; background: #f8fbff; box-shadow: 0 0 0 2px rgba(37,99,235,.12); }
.kind-empty { color: #94a3b8; font-size: 12px; }

.drop {
  display: flex; align-items: center; gap: 14px; padding: 18px 20px; margin-bottom: 14px;
  border: 1.5px dashed #cbd5e1; border-radius: 12px; background: #fff; cursor: pointer; transition: border-color .15s, background .15s;
}
.drop:hover { border-color: #93c5fd; background: #f8fbff; }
.drop.over { border-color: #2563eb; background: #eff6ff; }
.drop.busy { opacity: .6; pointer-events: none; }
.drop__ico { width: 40px; height: 40px; border-radius: 10px; background: #eff6ff; color: #2563eb; display: grid; place-items: center; font-size: 20px; flex: none; }
.drop__txt { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.drop__txt b { font-size: 13.5px; }
.drop__txt small { color: #94a3b8; font-size: 12px; }
.drop__btn { margin-left: auto; font-size: 12.5px; color: #2563eb; font-weight: 600; white-space: nowrap; }

.panel { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 14px; overflow: hidden; }
.panel-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-bottom: 1px solid #eef2f7; flex-wrap: wrap; }
.panel-title { display: flex; align-items: center; gap: 10px; font-size: 13.5px; flex-wrap: wrap; }
.panel-title .file { color: #64748b; font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.panel-ops { display: flex; gap: 8px; }

.chips { display: flex; gap: 8px; flex-wrap: wrap; padding: 10px 14px 0; }
.chip { font-size: 12px; padding: 3px 10px; border-radius: 999px; font-weight: 600; }
.chip--plain { background: #f1f5f9; color: #475569; }
.chip--ok { background: #ecfdf5; color: #047857; }
.chip--info { background: #eff6ff; color: #1d4ed8; }
.chip--bad { background: #fef2f2; color: #b91c1c; }

.mapping { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; padding: 10px 14px; border-bottom: 1px solid #f1f5f9; font-size: 12px; }
.mapping__label { color: #64748b; font-weight: 600; }
.mapping__ok { background: #f0fdf4; color: #166534; padding: 2px 8px; border-radius: 6px; }
.mapping__no { background: #fef2f2; color: #b91c1c; padding: 2px 8px; border-radius: 6px; }

.tbl-wrap { overflow: auto; max-height: 52vh; }
.tbl { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.tbl th { position: sticky; top: 0; z-index: 1; background: #f8fafc; color: #475569; font-weight: 700; text-align: left; padding: 9px 12px; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
.tbl td { padding: 9px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; max-width: 320px; }
.tbl tbody tr:hover { background: #f8fbff; }
.tbl-empty { text-align: center; color: #94a3b8; padding: 32px 0 !important; }
.col-ck { width: 36px; }
.col-line { width: 52px; color: #94a3b8; }
.col-st { width: 92px; }
.col-op { width: 70px; text-align: right; }
.strong { font-weight: 700; }
.muted { color: #94a3b8; }
.ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #475569; }
.reason { color: #64748b; font-size: 12px; }
.st { display: inline-block; font-size: 11.5px; font-style: normal; font-weight: 700; padding: 2px 9px; border-radius: 999px; white-space: nowrap; }
.st--ok, .st--done { background: #ecfdf5; color: #047857; }
.st--info { background: #eff6ff; color: #1d4ed8; }
.st--warn { background: #fffbeb; color: #b45309; }
.st--bad { background: #fef2f2; color: #b91c1c; }
.st--mute { background: #f1f5f9; color: #64748b; }

.btn { height: 32px; padding: 0 14px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-size: 13px; cursor: pointer; color: #0f172a; }
.btn:disabled { opacity: .55; cursor: not-allowed; }
.btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; font-weight: 600; }
.btn.primary:disabled { background: #94a3b8; border-color: #94a3b8; }
.btn.ghost:hover { border-color: #93c5fd; color: #2563eb; }
.link-btn { border: 0; background: none; color: #2563eb; cursor: pointer; font-size: 12.5px; }
.link-btn:hover { text-decoration: underline; }

.toast { position: fixed; right: 24px; bottom: 24px; padding: 10px 16px; border-radius: 10px; font-size: 13px; color: #fff; background: #334155; box-shadow: 0 8px 24px rgba(15,23,42,.18); z-index: 40; }
.toast--ok { background: #047857; }
.toast--err { background: #b91c1c; }
</style>
