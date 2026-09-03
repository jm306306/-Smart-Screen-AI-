<script setup lang="ts">
import { computed } from 'vue';
import type { DataSource } from '@/core/data-bridge';

const props = defineProps<{ title?: string; source?: DataSource | null }>();
const cards = computed<{ name: string; value: string; status: string }[]>(() => {
  const v = props.source?.data.value as { list?: { name: string; value: string; status?: string }[] } | undefined;
  return (v?.list ?? []).map((i) => ({ name: i.name, value: i.value, status: i.status ?? '运行' }));
});
const statusColor = (s?: string) => (s === '离线' || s === '故障' ? '#f0483e' : s === '检修' ? '#f5a623' : '#39d6f6');
</script>

<template>
  <div class="dev-cards">
    <div class="hd">{{ title ?? '关键设备状态' }}</div>
    <div class="grid">
      <div v-for="c in cards" :key="c.name" class="card">
        <div class="dot" :style="{ background: statusColor(c.status) }" />
        <div class="name">{{ c.name }}</div>
        <div class="val">{{ c.value }}</div>
        <div class="st" :style="{ color: statusColor(c.status) }">{{ c.status ?? '运行' }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dev-cards { display: flex; flex-direction: column; height: 100%; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); padding: 4px 8px; flex: none; }
.grid { flex: 1; display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; padding: 8px; overflow: auto; }
.card { background: rgba(57,214,246,.06); border: 1px solid rgba(57,214,246,.2); border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 2px; }
.dot { width: 8px; height: 8px; border-radius: 50%; }
.name { font-size: 12px; color: #8fb6d9; }
.val { font-size: 16px; font-weight: 700; color: var(--text-color, #e6f1ff); }
.st { font-size: 11px; }
</style>
