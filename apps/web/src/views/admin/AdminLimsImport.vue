<script setup lang="ts">
/**
 * 仪器数据导入（LIMS 后台）
 *
 * 解决的问题：结果原来只能手录。液相/气相/分光/滴定仪一天出几十个数据，
 * 手录既慢又容易串行（"苯乙烯写成苯"这种错上报告就是致命缺陷）。
 *
 * 产品决定（三条，别改）：
 *  1. 上传只解析成预览，绝不直接写结果。仪器文件是"原始数据"，不是"可信结论"，
 *     中间必须有人核对——这也是评审时"谁确认的"唯一能说清的做法。
 *  2. 明确写只写「可写入」的行。未匹配 / 未接样 / 结果已锁定的行一律不写，
 *     并在表里写清原因，让人去补（加项、接样、走变更），而不是让系统猜。
 *  3. 写入仍走服务端 enterResult：换算、修约、判定、审计和手录完全同一条路。
 *     导入不是后门，只是换了一种输入方式。
 */
import { computed, reactive, ref, onMounted, onBeforeUnmount } from 'vue';
import { limsImportApi, type ImportBatch, type ImportList, type ImportRow } from './lims-api';

const toast = reactive({ text: '', kind: 'info' as 'info' | 'ok' | 'err' });
let toastTimer = 0;
function say(text: string, kind: 'info' | 'ok' | 'err' = 'info') {
  toast.text = text; toast.kind = kind;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.text = ''; }, 4600);
}

const source = ref('');
const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const applying = ref(false);
const batch = ref<ImportBatch | null>(null);
const history = ref<ImportList['rows']>([]);
const dragging = ref(false);
const discarding = ref(false);
const discardReason = ref('');

const stats = computed(() => batch.value?.stats ?? { rows: 0, ok: 0, unmatched: 0, blocked: 0, applied: 0, failed: 0 });
const writable = computed(() => (batch.value?.rows ?? []).filter((r) => r.status === 'ok'));
const isPreview = computed(() => batch.value?.status === 'preview');

const STATUS_LABEL: Record<string, string> = {
  ok: '可写入', unmatched: '需处理', blocked: '不可写', applied: '已写入', failed: '写入失败',
};
const STATUS_TONE: Record<string, string> = {
  ok: 'ok', unmatched: 'warn', blocked: 'warn', applied: 'done', failed: 'bad',
};

function statusText(r: ImportRow) {
  return STATUS_LABEL[r.status] ?? r.status;
}
// 批次放弃后，行里原本的「可写入」会误导人（其实一条都没写）。按批次状态回读一次。
function rowText(r: ImportRow) {
  if (batch.value?.status === 'discarded' && r.status === 'ok') return '未写入';
  return statusText(r);
}
function rowTone(r: ImportRow) {
  if (batch.value?.status === 'discarded' && r.status === 'ok') return 'mute';
  return STATUS_TONE[r.status];
}

async function loadHistory() {
  try {
    const res = await limsImportApi.list(20);
    history.value = res.rows;
  } catch (e) { say((e as Error).message, 'err'); }
}

function pick() { fileInput.value?.click(); }

async function upload(file: File | null | undefined) {
  if (!file) return;
  uploading.value = true;
  batch.value = null;
  discarding.value = false;
  discardReason.value = '';
  try {
    const res = await limsImportApi.upload(file, source.value);
    batch.value = res;
    const s = res.stats;
    say(`${res.filename} 解析完成：${s.rows} 行，可写入 ${s.ok} 行${s.unmatched + s.blocked ? `，另有 ${s.unmatched + s.blocked} 行需人工处理` : ''}`, s.ok ? 'ok' : 'err');
    void loadHistory();
  } catch (e) { say((e as Error).message, 'err'); }
  finally {
    uploading.value = false;
    if (fileInput.value) fileInput.value.value = '';
  }
}

function onPick(ev: Event) {
  const f = (ev.target as HTMLInputElement).files?.[0];
  void upload(f);
}
function onDrop(ev: DragEvent) {
  dragging.value = false;
  void upload(ev.dataTransfer?.files?.[0]);
}

async function applyAll() {
  const b = batch.value;
  if (!b || !isPreview.value) return;
  if (!writable.value.length) { say('没有可写入的行：先把「需处理 / 不可写」的原因解决掉', 'err'); return; }
  applying.value = true;
  try {
    const res = await limsImportApi.apply(b.id);
    batch.value = { ...b, status: 'applied', rows: res.rows, stats: res.stats, appliedAt: new Date().toISOString() };
    say(`已写入 ${res.applied} 条结果${res.failed.length ? `，${res.failed.length} 条失败` : ''}；判定由服务端同一套计算引擎给出`, res.failed.length ? 'err' : 'ok');
    void loadHistory();
  } catch (e) { say((e as Error).message, 'err'); }
  finally { applying.value = false; }
}

async function discard() {
  const b = batch.value;
  if (!b || !isPreview.value) return;
  const reason = discardReason.value.trim();
  if (reason && reason.length < 4) { say('放弃原因至少 4 个字：这份文件为什么不采信，要留得住话', 'err'); return; }
  discarding.value = true;
  try {
    await limsImportApi.discard(b.id, reason);
    batch.value = { ...b, status: 'discarded' };
    discardReason.value = '';
    say('已放弃这一批，结果表没有改动', 'ok');
    void loadHistory();
  } catch (e) { say((e as Error).message, 'err'); }
  finally { discarding.value = false; }
}

async function openBatch(id: string) {
  try {
    // 切批次时把"放弃"面板收起来：上一条批次输到一半的原因不该跟到下一条
    discarding.value = false;
    discardReason.value = '';
    batch.value = await limsImportApi.detail(id);
    say(`已载入 ${batch.value.filename}（${batch.value.status === 'preview' ? '待核对' : batch.value.status === 'applied' ? '已写入' : '已放弃'}）`);
  } catch (e) { say((e as Error).message, 'err'); }
}

function fmtSize(n?: number) {
  if (!n) return '-';
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.round(n / 1024)}KB`;
}

onMounted(() => { void loadHistory(); });
onBeforeUnmount(() => { window.clearTimeout(toastTimer); });
</script>

<template>
  <div class="page">
    <div v-if="toast.text" class="toast" :class="toast.kind">{{ toast.text }}</div>

    <header class="page-head">
      <div>
        <h2>数据导入</h2>
        <p class="sub">
          仪器导出的原始文件（CSV / TXT / XLSX）先解析成预览，再人工确认写入。写入走和手录同一条路：
          单位换算、修约、检出限、判定、审计都由服务端算，导入不是绕过判定的后门。
        </p>
      </div>
      <div class="head-ops">
        <button class="btn ghost" type="button" @click="loadHistory">刷新</button>
      </div>
    </header>

    <section class="kpis">
      <div class="kpi"><span>本批数据行</span><b>{{ stats.rows }}</b><small>{{ batch ? batch.filename : '还没有上传' }}</small></div>
      <div class="kpi"><span>可写入</span><b>{{ isPreview ? stats.ok : stats.applied }}</b><small>{{ isPreview ? '匹配到样品与检测项' : '已落进结果表' }}</small></div>
      <div class="kpi" :class="{ bad: stats.unmatched + stats.blocked + stats.failed > 0 }">
        <span>需人工处理</span><b>{{ stats.unmatched + stats.blocked + stats.failed }}</b><small>未匹配 / 未接样 / 已锁定</small>
      </div>
      <div class="kpi"><span>本批状态</span><b class="sm">{{ batch ? (batch.status === 'preview' ? '待核对' : batch.status === 'applied' ? '已写入' : '已放弃') : '—' }}</b><small>{{ batch?.appliedAt ? `写入于 ${batch.appliedAt.replace('T', ' ').slice(0, 19)}` : '预览不写库' }}</small></div>
    </section>

    <section class="card upload-card">
      <div
        class="drop"
        :class="{ 'is-hot': dragging, 'is-busy': uploading }"
        @click="pick"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <b>{{ uploading ? '正在解析…' : '把仪器导出的原始文件拖进来' }}</b>
        <p>支持 .csv / .txt / .tsv / .xlsx，单个 ≤ 8MB。解析期间文件指纹（sha256 前 32 位）一并留档，同一份文件重导能认出来。</p>
        <span class="drop-btn">选择文件</span>
      </div>
      <div class="upload-side">
        <label>
          仪器 / 导出说明
          <input v-model="source" placeholder="例如 Agilent 7890A GC · 水质苯系物" @keyup.enter="pick" />
        </label>
        <p class="hint">
          说明会写进审计：以后追溯"这批数从哪台仪器来的"不用再问人。<br />
          没有表头的文件会按「样品号 / 项目 / 结果 / 单位」的固定列位读取，并在预览里提示。
        </p>
        <input ref="fileInput" type="file" accept=".csv,.txt,.tsv,.xls,.xlsx" hidden @change="onPick" />
      </div>
    </section>

    <section v-if="batch" class="card">
      <header class="card-hd">
        <b>{{ batch.filename }}</b>
        <span class="tag" :class="batch.status === 'preview' ? 'tag-warn' : batch.status === 'applied' ? 'tag-done' : 'tag-mute'">
          {{ batch.status === 'preview' ? '待核对' : batch.status === 'applied' ? '已写入' : '已放弃' }}
        </span>
        <span class="hd-grow" />
        <template v-if="isPreview">
          <button class="btn primary" type="button" :disabled="applying || !writable.length" @click="applyAll">
            {{ applying ? '写入中…' : `确认写入 ${writable.length} 行` }}
          </button>
          <button class="btn danger" type="button" @click="discarding = !discarding">放弃本批</button>
        </template>
        <span v-else class="muted">{{ batch.status === 'applied' ? '已写入的批次不能再写；要纠正请对结果走变更申请' : '这批没有写进结果表' }}</span>
      </header>

      <div v-if="discarding && isPreview" class="discard-row">
        <input v-model="discardReason" placeholder="放弃原因（至少 4 个字，例如：仪器未校准，数据不采信）" />
        <button class="btn danger" type="button" @click="discard">确认放弃</button>
      </div>

      <div class="head-note" :class="{ warn: !batch.header.found }">
        <template v-if="batch.header.found">
          表头识别成功：{{ batch.header.columns.filter(Boolean).join(' / ') || '（空表头）' }}
          <template v-if="batch.header.sheet">· 工作表 {{ batch.header.sheet }}</template>
        </template>
        <template v-else>
          没认到表头，已按「第 1 列样品号 / 第 2 列项目 / 第 3 列结果 / 第 4 列单位」读取——请逐行核对再写入。
        </template>
      </div>

      <div class="table-wrap">
        <table class="imp-table">
          <thead>
            <tr>
              <th class="c-line">行</th>
              <th>样品编号</th>
              <th>检测项目</th>
              <th class="c-num">文件结果</th>
              <th class="c-unit">单位</th>
              <th>委托</th>
              <th class="c-num">写入值</th>
              <th class="c-st">状态</th>
              <th>说明</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in batch.rows" :key="r.line" :class="`st-${r.status}`">
              <td class="c-line mono">{{ r.line }}</td>
              <td class="mono">{{ r.sampleCode || '—' }}</td>
              <td>
                {{ r.itemName || '—' }}
                <i v-if="r.matchHow === 'prefix'" class="how">按名称前缀</i>
                <i v-else-if="r.matchHow === 'code'" class="how">按项目编码</i>
              </td>
              <td class="c-num mono">{{ r.result || '—' }}</td>
              <td class="c-unit">{{ r.unit || '—' }}</td>
              <td class="mono">{{ r.entrustNo || '—' }}</td>
              <td class="c-num mono">{{ r.stored || '—' }}</td>
              <td class="c-st"><span class="tag" :class="`tag-${rowTone(r)}`">{{ rowText(r) }}</span></td>
              <td class="reason">{{ r.reason || (r.judge ? `判定 ${r.judge === 'pass' ? '合格' : r.judge === 'fail' ? '超标' : '不判定'}${r.stored && r.stored.includes('未检出') ? '（未检出）' : ''}` : '') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="hint foot">
        「需处理」＝样品或项目没对上，去补台账；「不可写」＝样品没接样或结果已签字锁定，前者去扫码接样、后者走变更申请。
      </p>
    </section>

    <section class="card">
      <header class="card-hd">
        <b>导入批次</b>
        <span class="muted">最近 20 批 · 原始文件指纹与操作人一并留档</span>
      </header>
      <div class="table-wrap">
        <table class="imp-table">
          <thead>
            <tr><th>文件</th><th>仪器 / 说明</th><th class="c-num">行数</th><th class="c-num">写入/行数</th><th class="c-num">需处理</th><th>指纹</th><th>状态</th><th>操作人</th><th>时间</th></tr>
          </thead>
          <tbody>
            <tr v-for="h in history" :key="h.id" class="hist-row" @click="openBatch(h.id)">
              <td>{{ h.filename }}<small class="dim"> · {{ fmtSize(h.size) }}</small></td>
              <td class="dim">{{ h.source || '—' }}</td>
              <td class="c-num mono">{{ h.stats.rows }}</td>
              <td class="c-num mono">{{ h.stats.applied }}/{{ h.stats.rows }}</td>
              <td class="c-num mono">{{ h.stats.unmatched + h.stats.blocked + h.stats.failed }}</td>
              <td class="mono dim">{{ (h.sha256 || '').slice(0, 12) || '—' }}</td>
              <td><span class="tag" :class="h.status === 'preview' ? 'tag-warn' : h.status === 'applied' ? 'tag-done' : 'tag-mute'">{{ h.status === 'preview' ? '待核对' : h.status === 'applied' ? '已写入' : '已放弃' }}</span></td>
              <td class="dim">{{ h.createdBy || '—' }}</td>
              <td class="mono dim">{{ h.createdAt }}</td>
            </tr>
            <tr v-if="!history.length"><td colspan="9" class="empty">还没有导入记录。左边拖一个仪器文件进来试试。</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.page { padding: 4px 2px 36px; display: flex; flex-direction: column; gap: 13px; color: #183750; }
.btn { height: 30px; padding: 0 12px; border-radius: 6px; border: 1px solid #c8dcea; background: #fff; color: #126397; font-size: 12px; cursor: pointer; flex-shrink: 0; }
.btn:hover { border-color: #38b3e0; color: #0b4f78; }
.btn.primary { background: linear-gradient(180deg, #2b9ed0, #1477a5); border-color: #2aa6d6; color: #f4fcff; }
.btn.ghost { background: #f6fbff; }
.btn.danger { color: #b23b4a; border-color: #ecc6cc; background: #fff6f7; }
.btn:disabled { opacity: .5; pointer-events: none; }
.toast { border-radius: 8px; padding: 9px 12px; font-size: 12.5px; border: 1px solid #b9e0f5; background: #eff9ff; color: #0d5a84; }
.toast.ok { border-color: #bfe3cd; background: #f1fbf5; color: #1f6b45; }
.toast.err { border-color: #f2c9cf; background: #fff5f6; color: #a83242; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.dim { color: #7d93a8; }
.muted { color: #7d93a8; font-size: 12px; }
.hint { margin: 0; font-size: 11.5px; color: #7d93a8; line-height: 1.6; }

.page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
.page-head h2 { margin: 0 0 4px; font-size: 19px; color: #1f3550; }
.sub { margin: 0; max-width: 760px; color: #7d93a8; font-size: 12.5px; line-height: 1.7; }
.head-ops { display: flex; gap: 8px; }

.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 14px; }
.kpi { background: #fff; border: 1px solid #e4edf5; border-radius: 10px; padding: 12px 14px; }
.kpi span { display: block; color: #7d93a8; font-size: 12px; }
.kpi b { display: block; margin: 4px 0 2px; font-size: 24px; color: #1f3550; font-weight: 650; }
.kpi b.sm { font-size: 18px; }
.kpi small { color: #98adc1; font-size: 11.5px; }
.kpi.bad b { color: #d9534f; }

.card { background: #fff; border: 1px solid #e4edf5; border-radius: 10px; padding: 14px 16px; }
.card-hd { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.card-hd b { font-size: 13.5px; color: #17324b; }
.card-hd .muted { font-size: 11.5px; }
.hd-grow { flex: 1; }

.upload-card { display: grid; grid-template-columns: 1.35fr 1fr; gap: 14px; align-items: stretch; }
.drop { border: 1.5px dashed #c3dcee; border-radius: 10px; background: #f8fcff; padding: 18px 16px; display: flex; flex-direction: column; gap: 6px; cursor: pointer; transition: all .16s; }
.drop:hover, .drop.is-hot { border-color: #38b3e0; background: #f1faff; }
.drop.is-busy { opacity: .7; pointer-events: none; }
.drop b { font-size: 13.5px; color: #12557f; }
.drop p { margin: 0; font-size: 11.5px; color: #7d93a8; line-height: 1.6; }
.drop-btn { align-self: flex-start; margin-top: 4px; height: 26px; padding: 0 12px; border-radius: 6px; background: #fff; border: 1px solid #c8dcea; color: #126397; font-size: 12px; display: inline-flex; align-items: center; }
.upload-side { display: flex; flex-direction: column; gap: 8px; }
.upload-side label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: #4a6b83; }
.upload-side input { height: 30px; border-radius: 7px; border: 1px solid #d5e5f1; padding: 0 9px; font-size: 12.5px; color: #1c3f58; background: #fff; font-family: inherit; }
.upload-side input::placeholder { color: #a9bccd; }

.head-note { border-radius: 7px; background: #f4fafd; border: 1px solid #d9ecf7; color: #2c6b90; font-size: 12px; padding: 7px 10px; margin-bottom: 10px; }
.head-note.warn { background: #fffaeb; border-color: #f3e0a8; color: #8a6a17; }

.discard-row { display: flex; gap: 8px; margin-bottom: 10px; }
.discard-row input { flex: 1; height: 30px; border-radius: 7px; border: 1px solid #ecc6cc; padding: 0 9px; font-size: 12.5px; color: #7c2b36; background: #fff; font-family: inherit; }

.table-wrap { overflow-x: auto; }
.imp-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.imp-table th { text-align: left; font-weight: 600; color: #6b8398; font-size: 11.5px; padding: 7px 8px; border-bottom: 1px solid #e7eff6; white-space: nowrap; }
.imp-table td { padding: 7px 8px; border-bottom: 1px solid #f1f6fa; color: #24455f; vertical-align: top; }
.imp-table tbody tr:hover { background: #f8fcff; }
.imp-table .c-line { width: 36px; color: #9db2c6; }
.imp-table .c-num { text-align: right; white-space: nowrap; }
.imp-table .c-unit { width: 72px; white-space: nowrap; }
.imp-table .c-st { width: 92px; white-space: nowrap; }
.imp-table .reason { color: #7d93a8; font-size: 11.5px; line-height: 1.5; }
.imp-table tr.st-unmatched td, .imp-table tr.st-blocked td { background: #fffaf3; }
.imp-table tr.st-failed td { background: #fff6f7; }
.imp-table tr.st-applied .c-num { color: #1f6b45; font-weight: 600; }
.imp-table .how { font-style: normal; font-size: 10px; color: #8a6a17; background: #fff6dd; border-radius: 3px; padding: 1px 4px; margin-left: 4px; }
.hist-row { cursor: pointer; }
.empty { color: #98adc1; text-align: center; padding: 18px 0; font-size: 12px; }

.tag { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 999px; font-size: 11px; white-space: nowrap; }
.tag-ok { background: #eef9f2; color: #1f6b45; }
.tag-done { background: #eaf5fb; color: #16668f; }
.tag-warn { background: #fff6dd; color: #8a6a17; }
.tag-bad { background: #fdeef0; color: #a83242; }
.tag-mute { background: #f2f5f8; color: #7d93a8; }
.foot { margin-top: 8px; }

@media (max-width: 1180px) {
  .upload-card { grid-template-columns: 1fr; }
  .kpis { grid-template-columns: repeat(2, 1fr); }
}
</style>
