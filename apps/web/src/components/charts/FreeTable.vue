<script setup lang="ts">
/**
 * 自由设计 - 通用表格（AI 自由设计模式）
 * options 全量驱动，不依赖业务组件：
 *   columns: [{ prop, label, width?, align?, type?: 'text'|'tag'|'progress', tagMap? }]
 *   data: 行数据数组
 *   height / fontSize / emptyText
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { DataSource } from '@/core/data-bridge';

interface Col {
  prop: string;
  /** 兼容别名：AI 可能生成 key 而非 prop */
  key?: string;
  label: string;
  width?: number | string;
  align?: 'left' | 'center' | 'right';
  type?: 'text' | 'tag' | 'progress';
  tagMap?: Record<string, { text?: string; color?: string }>;
}
type ListVariant = 'table' | 'kv' | 'card' | 'progress' | 'rank' | 'timeline';

interface Opts {
  /** 列表样式（见 style-catalog.ts：L1 table / L2 kv / L3 card / L4 progress / L5 rank / L6 timeline） */
  variant?: ListVariant;
  columns?: Col[];
  data?: Array<Record<string, unknown>>;
  /** 兼容别名：AI 可能生成 rows 而非 data */
  rows?: Array<Record<string, unknown>>;
  height?: number | string;
  fontSize?: number;
  emptyText?: string;
  pagination?: boolean;
  pageSize?: number;
  /** 接口绑定数据源（render-engine 注入）：REST/MQTT 返回 { list|rows|data|数组 } 自动归一化 */
  source?: DataSource | null;
  /** 数据取值策略：auto（默认内联优先）/ source-first（接口优先）/ inline-first（锁死内联） */
  dataPolicy?: 'auto' | 'source-first' | 'inline-first';
  /** 取值路径（点号）：接口字段不标准时显式指定，如 “events”、“data.list” */
  dataPath?: string;
}
const props = withDefaults(defineProps<Opts>(), {
  variant: 'table',
  columns: () => [],
  data: () => [],
  fontSize: 13,
  emptyText: '暂无数据',
  pagination: false,
  pageSize: 10,
  source: null,
});

/** 列兼容：key → prop；若 AI 未给 columns，从首行数据自动推断列（保证任何数据都能出表） */
const cols = computed<Col[]>(() => {
  if (props.columns.length) {
    return props.columns.map((c) => ({ ...c, prop: c.prop ?? (c.key as string) }));
  }
  const first = dataRows.value[0];
  if (first && typeof first === 'object') {
    return Object.keys(first).map((k) => ({ prop: k, label: k }));
  }
  return [];
});
function pickPath(root: unknown, path?: string): unknown {
  if (!path) return undefined;
  return path.split('.').reduce<unknown>((acc, k) => {
    if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[k.trim()];
    return undefined;
  }, root);
}

/** 接口常把数据包在 {code,data:{...}} 里：路径先在 data 上试，再回到根上试 */
function pickFromPayload(payload: unknown, path?: string): unknown {
  if (!path) return undefined;
  const wrapped =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>).data
      : undefined;
  const hit =
    wrapped && typeof wrapped === 'object' ? pickPath(wrapped, path) : undefined;
  return hit !== undefined ? hit : pickPath(payload, path);
}

const sourceRows = computed<Array<Record<string, unknown>>>(() => {
  const src = props.source?.data?.value;
  const picked = pickFromPayload(src, props.dataPath);
  if (Array.isArray(picked)) return picked as Array<Record<string, unknown>>;
  if (picked && typeof picked === 'object') {
    const p1 = picked as Record<string, unknown>;
    const c1 = p1.rows ?? p1.list ?? p1.items ?? p1.events ?? p1.records;
    if (Array.isArray(c1)) return c1 as Array<Record<string, unknown>>;
  }
  // 解包常见接口包装：{code,data:{...}} / {data:[...]} / 裸数组
  let o = src;
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const wrapped = (o as Record<string, unknown>).data;
    if (wrapped && typeof wrapped === 'object') o = wrapped;
  }
  if (Array.isArray(o)) return o as Array<Record<string, unknown>>;
  if (o && typeof o === 'object') {
    const obj = o as Record<string, unknown>;
    const cand = obj.rows ?? obj.list ?? obj.data ?? obj.items ?? obj.events ?? obj.records;
    if (Array.isArray(cand)) return cand as Array<Record<string, unknown>>;
  }
  return [];
});

/**
 * 数据兼容：默认内联 rows/data 优先；
 * dataPolicy=source-first（后台改过绑定）时反过来，接口为空才回退内联。
 */
const dataRows = computed<Array<Record<string, unknown>>>(() => {
  const inline = props.rows && props.rows.length ? props.rows : props.data;
  if (props.dataPolicy === 'source-first') {
    if (sourceRows.value.length) return sourceRows.value;
    return inline;
  }
  if (inline.length) return inline;
  return sourceRows.value;
});

const page = computed(() => {
  const size = Math.max(1, props.pageSize ?? 10);
  return { size, start: 0, end: Math.min(dataRows.value.length, size) };
});
const rows = computed(() => dataRows.value.slice(page.value.start, page.value.end));
const bodyStyle = computed(() => ({
  height: props.height ? (typeof props.height === 'number' ? `${props.height}px` : props.height) : '100%',
}));
/**
 * 行高自适应：表格高度 100% 时浏览器会把剩余空间均摊给行，
 * 3 行数据在 350px 面板里会被撑到 104px（大片空白、像丢数据）。
 * 这里按容器高度算行高，单行封顶 72px；行数不足时不再均摊，宁可留白也不拉高。
 */
const rootEl = ref<HTMLElement | null>(null);
const rowH = ref(0);
/** 紧凑模式：格子装不下常规 36px 表头时压表头字号与行高，而不是把最后一行裁掉半截 */
const dense = ref(false);
let ro: ResizeObserver | null = null;
function measure() {
  const el = rootEl.value;
  if (!el) return;
  const n = rows.value.length || 1;
  // 自身高度会被 tableStyle 反推（越算越大），必须以父级可视高度为准
  const box = Math.min(el.clientHeight || 0, el.parentElement?.clientHeight || Infinity);
  dense.value = box < 140 + n * 4;
  const headerH = dense.value ? 26 : 36;
  // 留 6px 底部呼吸位：表格紧贴面板下边框时最后一行会被边框压住
  const avail = box - headerH - 6;
  if (avail <= 0) return;
  // 下限 20：229×110 这类小格子，36px 表头 + 3~4 行按常规撑会顶出容器，
  // 被父级 overflow:hidden 裁成「2 行半」，看着像丢数据
  rowH.value = Math.max(dense.value ? 20 : 22, Math.min(72, Math.floor(avail / n)));
}
onMounted(() => {
  measure();
  if (rootEl.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => measure());
    ro.observe(rootEl.value);
  }
});
onBeforeUnmount(() => ro?.disconnect());
const headerH = computed(() => (dense.value ? 26 : 36));
const tableStyle = computed(() =>
  rowH.value ? { height: `${rowH.value * rows.value.length + headerH.value}px` } : {},
);
const rowStyle = computed(() => (rowH.value ? { height: `${rowH.value}px` } : {}));
function cellClass(c: Col) {
  return c.align ? `align-${c.align}` : '';
}
function cellValue(row: Record<string, unknown>, c: Col): unknown {
  const v = row[c.prop];
  if (c.type === 'tag') {
    const t = c.tagMap?.[String(v)];
    return t?.text ?? v;
  }
  return v ?? '-';
}
function tagStyle(row: Record<string, unknown>, c: Col) {
  const t = c.tagMap?.[String(row[c.prop])];
  const color = t?.color ?? 'var(--accent, #39d6f6)';
  return { color };
}

/* ---------- 列表变体：列角色推断 ---------- */
const keyCol = computed<Col | undefined>(() => cols.value[0]);
const valCol = computed<Col | undefined>(() => cols.value[1]);
const tagCol = computed<Col | undefined>(
  () => cols.value.find((c) => c.type === 'tag') ?? (cols.value.length >= 3 ? cols.value[cols.value.length - 1] : undefined),
);
const subCol = computed<Col | undefined>(() => cols.value[2] && cols.value[2] !== tagCol.value ? cols.value[2] : undefined);

/** 语义色：按状态文字归一，命中即着色，不依赖数据源配色 */
function stateClass(v: unknown): string {
  const t = String(v ?? '');
  if (/未处理|未确认|预警|待派|待检|偏高|超限|告警|异常|拥堵/.test(t)) return 'is-warn';
  if (/未恢复|故障|严重|重大|停机|泄漏|停运|越界|脱岗|断链|闯入/.test(t)) return 'is-danger';
  if (/已处理|已确认|已恢复|正常|运行|已办结|完成|良好/.test(t)) return 'is-ok';
  return 'is-idle';
}

function text(row: Record<string, unknown>, c?: Col): string {
  if (!c) return '';
  const v = cellValue(row, c);
  return String(v ?? '');
}

/** 数值：去掉单位后取数字，用于进度条/排名条宽度 */
function numOf(row: Record<string, unknown>, c?: Col): number {
  if (!c) return 0;
  const m = String(row[c.prop] ?? '').match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
}
const maxNum = computed<number>(() => {
  const arr = rows.value.map((r) => numOf(r, valCol.value));
  return Math.max(1, ...arr);
});
function barWidth(row: Record<string, unknown>): string {
  const n = numOf(row, valCol.value);
  const v = maxNum.value > 0 ? (n / maxNum.value) * 100 : 0;
  return `${Math.max(2, Math.min(100, v))}%`;
}
function pctOf(row: Record<string, unknown>): string {
  const n = numOf(row, valCol.value);
  return `${Math.max(0, Math.min(100, n))}%`;
}
</script>

<template>
  <div ref="rootEl" class="free-table" :class="{ 'is-sparse': rows.length <= 3, 'is-fill': rows.length >= 4, 'is-dense': dense }" :style="bodyStyle">
    <!-- L1 标准数据表 -->
    <table v-if="variant === 'table'" :style="[{ fontSize: `${fontSize}px` }, tableStyle]">
      <thead>
        <tr>
          <th v-for="c in cols" :key="c.prop" :style="{ width: c.width ? (typeof c.width === 'number' ? c.width + 'px' : c.width) : undefined }" :class="cellClass(c)">
            {{ c.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, i) in rows" :key="i" :style="rowStyle">
          <td v-for="(c, ci) in cols" :key="c.prop" :class="[cellClass(c), ci === 0 ? 'col-key' : '']">
            <span v-if="c.type === 'tag'" class="ft-tag" :style="tagStyle(row, c)">{{ cellValue(row, c) }}</span>
            <template v-else-if="c.type === 'progress'">
              <div class="ft-progress"><i :style="{ width: Math.min(100, Number(row[c.prop]) || 0) + '%' }" /></div>
            </template>
            <template v-else>{{ cellValue(row, c) }}</template>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="columns.length || 1" class="ft-empty">{{ emptyText }}</td>
        </tr>
      </tbody>
    </table>

    <!-- L2 紧凑键值列表 -->
    <div v-else-if="variant === 'kv'" class="fv-kv">
      <div v-for="(row, i) in rows" :key="i" class="fv-kv-row">
        <span class="fv-kv-k">{{ text(row, keyCol) }}</span>
        <span class="fv-kv-v">{{ text(row, valCol) }}<em v-if="subCol">{{ text(row, subCol) }}</em></span>
      </div>
      <div v-if="!rows.length" class="ft-empty">{{ emptyText }}</div>
    </div>

    <!-- L3 卡片事项列表 -->
    <div v-else-if="variant === 'card'" class="fv-card">
      <div v-for="(row, i) in rows" :key="i" class="fv-card-item">
        <div class="fv-card-h">
          <b>{{ text(row, keyCol) }}</b>
          <span v-if="tagCol" class="fv-st" :class="stateClass(row[tagCol.prop])">{{ text(row, tagCol) }}</span>
        </div>
        <div v-if="subCol || valCol" class="fv-card-s">
          <span v-if="subCol">{{ text(row, subCol) }}</span>
          <span v-else>{{ text(row, valCol) }}</span>
        </div>
      </div>
      <div v-if="!rows.length" class="ft-empty">{{ emptyText }}</div>
    </div>

    <!-- L4 进度达成列表 -->
    <div v-else-if="variant === 'progress'" class="fv-prog">
      <div v-for="(row, i) in rows" :key="i" class="fv-prog-row">
        <span class="fv-prog-k">{{ text(row, keyCol) }}</span>
        <span class="fv-prog-bar"><i :style="{ width: pctOf(row) }" /></span>
        <span class="fv-prog-v" :class="stateClass(row[valCol?.prop ?? ''])">{{ pctOf(row) }}</span>
      </div>
      <div v-if="!rows.length" class="ft-empty">{{ emptyText }}</div>
    </div>

    <!-- L5 排名列表 -->
    <div v-else-if="variant === 'rank'" class="fv-rank">
      <div v-for="(row, i) in rows" :key="i" class="fv-rank-row">
        <span class="fv-rank-n" :class="{ top: i < 3 }">{{ i + 1 }}</span>
        <span class="fv-rank-k">{{ text(row, keyCol) }}</span>
        <span class="fv-rank-bar"><i :style="{ width: barWidth(row) }" /></span>
        <span class="fv-rank-v">{{ text(row, valCol) }}</span>
      </div>
      <div v-if="!rows.length" class="ft-empty">{{ emptyText }}</div>
    </div>

    <!-- L6 事件时间轴 -->
    <div v-else class="fv-tl">
      <div v-for="(row, i) in rows" :key="i" class="fv-tl-row">
        <span class="fv-tl-t">{{ text(row, keyCol) }}</span>
        <span class="fv-tl-rail"><u /></span>
        <span class="fv-tl-c">
          <b>{{ text(row, valCol) }}</b>
          <em v-if="subCol">{{ text(row, subCol) }}</em>
        </span>
        <span v-if="tagCol" class="fv-st" :class="stateClass(row[tagCol.prop])">{{ text(row, tagCol) }}</span>
      </div>
      <div v-if="!rows.length" class="ft-empty">{{ emptyText }}</div>
    </div>
  </div>
</template>

<style scoped>
.free-table.is-dense thead th { height: 26px; font-size: 11.5px; }
.free-table.is-dense tbody td { line-height: 1.05; font-size: 11.5px; }
.free-table.is-dense table { height: auto; }
.free-table {
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  scrollbar-width: thin;
  scrollbar-color: rgba(70, 216, 255, 0.45) transparent;
}
.free-table::-webkit-scrollbar { width: 5px; }
.free-table::-webkit-scrollbar-thumb { background: rgba(70, 216, 255, 0.45); border-radius: 3px; }
.free-table table {
  width: 100%;
  height: calc(100% - 8px);
  border-collapse: collapse;
  table-layout: fixed;
  color: var(--text-color, #e6f1ff);
}
.free-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  height: 36px;
  padding: 0 10px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 1px;
  color: #a9d4f5;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: linear-gradient(180deg, rgba(32, 78, 138, 0.88), rgba(13, 38, 78, 0.88));
  border-bottom: 1px solid rgba(92, 168, 240, 0.45);
}
.free-table tbody td {
  height: auto;
  min-height: 36px;
  padding: 0 10px;
  font-size: inherit;
  color: #d6e9ff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  border-bottom: 1px solid rgba(110, 166, 255, 0.10);
  font-variant-numeric: tabular-nums;
}
.free-table .col-key {
  font-weight: 600;
  color: var(--sx-text-1, #e8f3ff);
}
.free-table .col-key.align-right,
.free-table .col-key.align-center { text-align: inherit; }
.free-table tbody tr:nth-child(even) td {
  background: rgba(28, 74, 150, 0.14);
}
.free-table .align-center { text-align: center; }
.free-table .align-right { text-align: right; }
.free-table .ft-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0;
  font-size: 12px;
  border-radius: 0;
  border: 0;
  background: transparent;
}
.free-table .ft-tag::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 7px currentColor;
}
.free-table .ft-progress {
  height: 6px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
}
.free-table .ft-progress i {
  display: block;
  height: 100%;
  border-radius: 3px;
  background: linear-gradient(90deg, var(--accent, #39d6f6), #2f7bff);
}
.free-table .ft-empty {
  height: 60px;
  text-align: center;
  color: var(--text-secondary, #8fb0d8);
}

/* ---------- 列表变体（L2~L6） ---------- */
.fv-kv, .fv-card, .fv-prog, .fv-rank, .fv-tl { display: flex; flex-direction: column; }
.fv-kv-row {
  display: flex; align-items: center; justify-content: space-between;
  height: 30px; font-size: 12.5px; color: #c9ddf2;
  border-bottom: 1px solid rgba(110, 166, 255, 0.09);
}
.fv-kv-row:last-child { border-bottom: 0; }
.fv-kv-k { color: #a9c6e4; }
.fv-kv-v {
  font-family: 'DIN Alternate', 'Bebas Neue', monospace; font-size: 14px; color: var(--sx-text-1, #e8f3ff);
  display: inline-flex; align-items: baseline; gap: 4px;
}
.fv-kv-v em { font-style: normal; font-family: system-ui; font-size: 10.5px; color: var(--sx-text-3, #8fa6be); }

.fv-card { gap: 3px; }
/* 4 条以上时按面板高度均分，避免列表只占上半屏、下半屏空一大块 */
.free-table.is-fill .fv-card,
.free-table.is-fill .fv-kv,
.free-table.is-fill .fv-prog,
.free-table.is-fill .fv-rank { height: 100%; justify-content: space-between; }
/* 卡片均分剩余高度，但单卡封顶 72px：面板再高也不会把 5 条撑成 5 个大空格 */
.free-table.is-fill .fv-card-item { flex: 1 1 0; height: auto; min-height: 44px; max-height: 72px; display: flex; flex-direction: column; justify-content: center; }
.free-table.is-fill .fv-kv-row,
.free-table.is-fill .fv-prog-row,
.free-table.is-fill .fv-rank-row { flex: 1 1 0; height: auto; min-height: 30px; max-height: 44px; }
.fv-card-item {
  border: 1px solid rgba(72, 158, 244, 0.22);
  background: rgba(14, 36, 68, 0.45);
  padding: 6px 10px; display: flex; flex-direction: column; gap: 4px;
  height: 47px; box-sizing: border-box;
}
.fv-card-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.fv-card-h b {
  font-size: 12px; line-height: 16px; font-weight: 600; color: var(--sx-text-1, #e8f3ff); letter-spacing: 0.3px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.fv-card-s { font-size: 10.5px; line-height: 13px; color: var(--sx-text-3, #8fa6be); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fv-st {
  flex-shrink: 0; font-size: 10.5px; line-height: 1; padding: 3px 7px; border-radius: 2px;
  border: 1px solid currentColor; white-space: nowrap;
}
.fv-st.is-ok { color: var(--sx-ok, #2ee5a0); background: rgba(46, 229, 160, 0.08); border-color: rgba(46, 229, 160, 0.35); }
.fv-st.is-warn { color: var(--sx-warn, #ffb020); background: rgba(255, 176, 32, 0.08); border-color: rgba(255, 176, 32, 0.35); }
.fv-st.is-danger { color: var(--sx-danger, #ff5a6e); background: rgba(255, 90, 110, 0.08); border-color: rgba(255, 90, 110, 0.38); }
.fv-st.is-idle { color: var(--sx-idle, #8fa6be); background: rgba(143, 166, 190, 0.08); border-color: rgba(143, 166, 190, 0.30); }

.fv-prog-row {
  display: flex; align-items: center; gap: 10px;
  height: 32px; border-bottom: 1px solid rgba(110, 166, 255, 0.09);
}
.fv-prog-row:last-child { border-bottom: 0; }
.fv-prog-k {
  font-size: 12px; font-weight: 600; color: var(--sx-text-1, #e8f3ff);
  width: 96px; flex-shrink: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.fv-prog-bar { flex: 1; height: 4px; background: rgba(79, 160, 255, 0.14); position: relative; }
.fv-prog-bar i {
  position: absolute; left: 0; top: 0; bottom: 0;
  background: linear-gradient(90deg, #2e7cf6, #4fd4ff);
  box-shadow: 0 0 8px rgba(79, 212, 255, 0.45);
}
.fv-prog-v {
  width: 52px; text-align: right; flex-shrink: 0;
  font-family: 'DIN Alternate', 'Bebas Neue', monospace; font-size: 13px; color: var(--sx-text-1, #e8f3ff);
}
.fv-prog-v.is-warn { color: var(--sx-warn, #ffb020); }
.fv-prog-v.is-danger { color: var(--sx-danger, #ff5a6e); }
.fv-prog-v.is-ok { color: var(--sx-accent, #4fd4ff); }

.fv-rank-row {
  display: flex; align-items: center; gap: 8px;
  height: 32px; border-bottom: 1px solid rgba(110, 166, 255, 0.09);
}
.fv-rank-row:last-child { border-bottom: 0; }
.fv-rank-n {
  width: 17px; height: 17px; flex-shrink: 0; text-align: center;
  font: 700 10px/17px 'DIN Alternate', monospace; color: var(--sx-text-3, #8fa6be);
  background: rgba(79, 160, 255, 0.12); border-radius: 2px;
}
.fv-rank-n.top { color: #0b1a2e; background: linear-gradient(180deg, #4fd4ff, #2e7cf6); }
.fv-rank-k {
  width: 92px; flex-shrink: 0; font-size: 12px; font-weight: 600; color: var(--sx-text-1, #e8f3ff);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.fv-rank-bar { flex: 1; height: 3px; background: rgba(79, 160, 255, 0.14); position: relative; }
.fv-rank-bar i {
  position: absolute; left: 0; top: 0; bottom: 0;
  background: linear-gradient(90deg, #2e7cf6, #4fd4ff);
}
.fv-rank-v {
  width: 54px; text-align: right; flex-shrink: 0;
  font-family: 'DIN Alternate', 'Bebas Neue', monospace; font-size: 13px; color: var(--sx-text-1, #e8f3ff);
}

.fv-tl-row { display: flex; align-items: flex-start; gap: 8px; padding: 5px 0; }
.fv-tl-t {
  width: 42px; flex-shrink: 0; font-family: 'DIN Alternate', monospace;
  font-size: 11.5px; color: var(--sx-text-4, #6e8aa8); padding-top: 2px;
}
.fv-tl-rail { width: 2px; align-self: stretch; background: linear-gradient(180deg, rgba(79, 212, 255, 0.6), transparent); }
.fv-tl-rail u { display: block; width: 4px; height: 4px; margin-left: -1px; margin-top: 3px; border-radius: 50%; background: var(--sx-accent, #4fd4ff); }
.fv-tl-c { flex: 1; min-width: 0; font-size: 11.5px; color: #c9ddf2; line-height: 1.5; }
.fv-tl-c b { display: block; font-weight: 600; color: var(--sx-text-1, #e8f3ff); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fv-tl-c em { font-style: normal; font-size: 10.5px; color: var(--sx-text-3, #8fa6be); }

</style>
