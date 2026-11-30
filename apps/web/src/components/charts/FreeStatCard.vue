<script setup lang="ts">
/**
 * 自由设计 - 指标卡组（AI 自由设计模式）
 * 不依赖业务组件，由 options 全量驱动：
 *   cards: [{ label, value, unit?, icon?, trend?, color? }]
 *   columns: 每行列数（默认 3），gap 间距
 */
import { computed } from 'vue';
import type { DataSource } from '@/core/data-bridge';

interface StatCardItem {
  label: string;
  value: string | number;
  unit?: string;
  icon?: string;
  trend?: string;
  color?: string;
}
interface Opts {
  cards?: StatCardItem[];
  /** 兼容别名：AI 可能生成 items 而非 cards */
  items?: StatCardItem[];
  columns?: number;
  gap?: number;
  accent?: string;
  /** 接口绑定数据源：返回 { items|cards|list } 自动归一化 */
  source?: DataSource | null;
}
const props = withDefaults(defineProps<Opts>(), { cards: () => [], items: () => [], columns: 3, gap: 10, source: null });

/** 数据归一化：内联 cards/items 优先，其次 source（接口）返回的 items/cards/list */
const statItems = computed<StatCardItem[]>(() => {
  const inline = props.cards.length ? props.cards : props.items;
  if (inline.length) return inline;
  const src = props.source?.data?.value;
  // 解包常见接口包装：{code,data:{...}} / {data:[...]}
  let o = src;
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const wrapped = (o as Record<string, unknown>).data;
    if (wrapped && typeof wrapped === 'object') o = wrapped;
  }
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const obj = o as Record<string, unknown>;
    const cand = obj.items ?? obj.cards ?? obj.list ?? obj.data;
    if (Array.isArray(cand)) return cand as StatCardItem[];
  }
  return [];
});

const gridStyle = computed(() => ({
  display: 'grid',
  gridTemplateColumns: `repeat(${Math.max(1, props.columns)}, minmax(0, 1fr))`,
  gap: `${props.gap}px`,
}));

const accent = computed(() => props.accent ?? 'var(--accent, #39d6f6)');
</script>

<template>
  <div class="free-stat-card" :style="gridStyle">
    <div
      v-for="(c, i) in statItems"
      :key="i"
      class="fsc-item"
      :style="{ '--card-accent': c.color ?? accent }"
    >
      <div class="fsc-label">
        <SvgIcon v-if="c.icon" :icon="c.icon" :size="14" class="fsc-icon" />
        {{ c.label }}
      </div>
      <div class="fsc-value">
        {{ c.value }}<span v-if="c.unit" class="fsc-unit">{{ c.unit }}</span>
      </div>
      <div v-if="c.trend" class="fsc-trend">{{ c.trend }}</div>
    </div>
  </div>
</template>

<style scoped>
.free-stat-card {
  height: 100%;
  align-content: stretch;
}
.fsc-item {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  text-align: left;
  padding: 6px 14px;
  min-height: 0;
  border-radius: 0;
  background: transparent;
  border: 0;
  overflow: hidden;
  position: relative;
}
/* 指标之间的竖向分隔线，替代"小卡片套小卡片"的观感 */
.fsc-item::after {
  content: '';
  position: absolute;
  right: 0; top: 20%;
  height: 60%;
  width: 1px;
  background: linear-gradient(180deg, transparent, rgba(96, 170, 240, 0.32), transparent);
}
.fsc-item:last-child::after { display: none; }
.fsc-label {
  font-size: 12px;
  letter-spacing: 0.5px;
  color: var(--text-secondary, #8fb0d8);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: flex;
  align-items: center;
  gap: 5px;
}
.fsc-label::before {
  content: '';
  width: 4px;
  height: 4px;
  flex: none;
  transform: rotate(45deg);
  background: var(--card-accent, #39d6f6);
  box-shadow: 0 0 6px var(--card-accent, #39d6f6);
}
.fsc-label .fsc-icon {
  margin-right: 2px;
  color: var(--card-accent, #39d6f6);
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--card-accent, #39d6f6) 60%, transparent));
}
.fsc-value {
  margin-top: 5px;
  font-size: clamp(22px, 1.55vw, 34px);
  line-height: 1.1;
  font-weight: 700;
  font-family: 'DIN Alternate', 'Bahnschrift', 'Arial Narrow', sans-serif;
  letter-spacing: 0.5px;
  color: var(--card-accent, #39d6f6);
  text-shadow: 0 0 16px color-mix(in srgb, var(--card-accent, #39d6f6) 50%, transparent);
  white-space: nowrap;
}
.fsc-unit {
  margin-left: 4px;
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--text-secondary, #8fb0d8);
  text-shadow: none;
}
.fsc-trend {
  margin-top: 3px;
  font-size: 11px;
  color: var(--text-secondary, #8fb0d8);
}
</style>
