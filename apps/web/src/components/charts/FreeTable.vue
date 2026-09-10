<script setup lang="ts">
/**
 * 自由设计 - 通用表格（AI 自由设计模式）
 * options 全量驱动，不依赖业务组件：
 *   columns: [{ prop, label, width?, align?, type?: 'text'|'tag'|'progress', tagMap? }]
 *   data: 行数据数组
 *   height / fontSize / emptyText
 */
import { computed } from 'vue';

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
}
const props = withDefaults(defineProps<Opts>(), {
  columns: () => [],
  data: () => [],
  fontSize: 13,
  emptyText: '暂无数据',
  pagination: false,
  pageSize: 10,
});

/** 列兼容：key → prop */
const cols = computed<Col[]>(() =>
  props.columns.map((c) => ({ ...c, prop: c.prop ?? (c.key as string) })),
);
/** 数据兼容：rows → data */
const dataRows = computed<Array<Record<string, unknown>>>(() =>
  props.rows && props.rows.length ? props.rows : props.data,
);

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
          <td v-for="c in cols" :key="c.prop" :class="cellClass(c)">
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
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.free-table table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  color: var(--text-color, #e6f1ff);
}
.free-table thead th {
  height: 32px;
  padding: 0 8px;
  font-weight: 600;
  color: #bfe6ff;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: linear-gradient(180deg, rgba(24, 62, 116, 0.96), rgba(13, 40, 82, 0.96));
  border-bottom: 1px solid rgba(90, 160, 230, 0.5);
}
.free-table tbody td {
  height: 34px;
  padding: 0 8px;
  font-size: inherit;
  color: var(--text-color, #e6f1ff);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  border-bottom: 1px solid rgba(110, 166, 255, 0.14);
}
.free-table tbody tr:nth-child(even) td {
  background: rgba(13, 78, 189, 0.22);
}
.free-table .align-center { text-align: center; }
.free-table .align-right { text-align: right; }
.free-table .ft-tag {
  display: inline-block;
  padding: 1px 8px;
  font-size: 12px;
  border-radius: 3px;
  border: 1px solid currentColor;
  background: rgba(57, 214, 246, 0.08);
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
