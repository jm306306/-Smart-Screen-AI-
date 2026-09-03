<script setup lang="ts">
import { computed } from 'vue';
import type { DataSource } from '@/core/data-bridge';

/**
 * 日销计划卡片 —— 组件资产库示例组件（遵循统一契约）
 * props: title?（区域标题）+ source?（数据桥接注入，REST/MQTT 皆可）
 * 数据契约（接口返回）：{ list: [{ label, value, unit }] }
 */
const props = defineProps<{ title?: string; source?: DataSource | null }>();

const items = computed<{ label: string; value: string; unit: string }[]>(() => {
  const v = props.source?.data.value as { list?: { label: string; value: string; unit: string }[] } | undefined;
  return v?.list ?? [];
});
</script>

<template>
  <div class="sales-plan">
    <div class="hd">{{ title ?? '日销计划' }}</div>
    <div class="grid">
      <div v-for="it in items" :key="it.label" class="card">
        <div class="lbl">{{ it.label }}</div>
        <div class="num">{{ it.value }}</div>
        <div class="unit">{{ it.unit }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sales-plan { display: flex; flex-direction: column; height: 100%; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); padding: 4px 8px; }
.grid { flex: 1; display: grid; grid-template-columns: repeat(auto-fit, minmax(64px, 1fr)); gap: 6px; padding: 4px 8px; }
.card { text-align: center; background: rgba(12, 38, 68, .5); border: 1px solid var(--border-color, #16406e); border-radius: 6px; padding: 6px 2px; display: flex; flex-direction: column; justify-content: center; }
.lbl { font-size: 11px; color: var(--text-secondary, #7fb2dd); }
.num { font-size: 18px; font-weight: 700; color: var(--accent-color, #39d6f6); margin-top: 3px; }
.unit { font-size: 10px; color: var(--text-secondary, #7fb2dd); margin-top: 2px; }
</style>
