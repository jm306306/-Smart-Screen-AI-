<script setup lang="ts">
/**
 * 自由设计 - 通用表格（AI 自由设计模式）
 * options 全量驱动，不依赖业务组件：
 *   columns: [{ prop, label, width?, align?, type?: 'text'|'tag'|'progress', tagMap? }]
 *   data: 行数据数组
 *   height / fontSize / emptyText
 */
import { computed } from 'vue';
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
interface Opts {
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
}
const props = withDefaults(defineProps<Opts>(), {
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
/** 数据兼容：内联 rows/data 优先，其次 source（接口）数据归一化 */
const dataRows = computed<Array<Record<string, unknown>>>(() => {
  const inline = props.rows && props.rows.length ? props.rows : props.data;
  if (inline.length) return inline;
  const src = props.source?.data?.value;
  // 解包常见接口包装：{code,data:{...}} / {data:[...]} / 裸数组
  let o = src;
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const wrapped = (o as Record<string, unknown>).data;
    if (wrapped && typeof wrapped === 'object') o = wrapped;
  }
  if (Array.isArray(o)) return o as Array<Record<string, unknown>>;
  if (o && typeof o === 'object') {
    const obj = o as Record<string, unknown>;
    const cand = obj.rows ?? obj.list ?? obj.data ?? obj.items;
    if (Array.isArray(cand)) return cand as Array<Record<string, unknown>>;
  }
  return [];
});

const page = computed(() => {
  const size = Math.max(1, props.pageSize ?? 10);
  return { size, start: 0, end: Math.min(dataRows.value.length, size) };
});
const rows = computed(() => dataRows.value.slice(page.value.start, page.value.end));
const bodyStyle = computed(() => ({
  height: props.height ? (typeof props.height === 'number' ? `${props.height}px` : props.height) : '100%',
}));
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
  return { color: t?.color ?? 'var(--accent, #39d6f6)' };
}
</script>

<template>
  <div class="free-table" :style="bodyStyle">
    <table :style="{ fontSize: `${fontSize}px` }">
      <thead>
        <tr>
          <th v-for="c in cols" :key="c.prop" :style="{ width: c.width ? (typeof c.width === 'number' ? c.width + 'px' : c.width) : undefined }" :class="cellClass(c)">
            {{ c.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, i) in rows" :key="i">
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
  </div>
</template>

<style scoped>
.free-table {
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
  height: 36px;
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
</style>
