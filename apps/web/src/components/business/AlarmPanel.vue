<script setup lang="ts">
import { computed } from 'vue';
import type { DataSource } from '@/core/data-bridge';

const props = defineProps<{ title?: string; source?: DataSource | null }>();

const stats = computed<{ name: string; value: number; color: string }[]>(() => {
  const v = props.source?.data.value as { stats?: { name: string; value: number; color?: string }[] } | undefined;
  return (v?.stats ?? []).map((i) => ({ color: '#39d6f6', ...i }));
});
const rows = computed<unknown[]>(() => {
  const v = props.source?.data.value as { list?: unknown[] } | undefined;
  return v?.list ?? [];
});
</script>

<template>
  <div class="alarm-panel">
    <div class="hd">{{ title ?? '综合报警面板' }}</div>
    <div class="stats">
      <div v-for="s in stats" :key="s.name" class="stat">
        <span class="val" :style="{ color: s.color }">{{ s.value }}</span>
        <span class="lbl">{{ s.name }}</span>
      </div>
    </div>
    <el-table :data="rows" size="small" height="100%">
      <el-table-column prop="deviceName" label="设备" min-width="90" />
      <el-table-column prop="alarmType" label="报警类型" min-width="90" />
      <el-table-column prop="level" label="等级" width="64">
        <template #default="{ row }">
          <el-tag :type="row.level === '紧急' ? 'danger' : row.level === '重要' ? 'warning' : 'info'" size="small">{{ row.level }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="time" label="时间" min-width="110" />
    </el-table>
  </div>
</template>

<style scoped>
.alarm-panel { display: flex; flex-direction: column; height: 100%; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); padding: 4px 8px; flex: none; }
.stats { display: flex; gap: 12px; padding: 6px 8px 2px; flex: none; }
.stat { display: flex; flex-direction: column; flex: 1; background: rgba(57,214,246,.08); border: 1px solid rgba(57,214,246,.25); border-radius: 6px; padding: 6px 10px; }
.val { font-size: 18px; font-weight: 700; line-height: 1.2; }
.lbl { font-size: 11px; color: var(--text-color2, #8fb6d9); }
</style>
