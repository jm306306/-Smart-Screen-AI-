<script setup lang="ts">
import { computed } from 'vue';
import type { DataSource } from '@/core/data-bridge';

const props = defineProps<{ title?: string; source?: DataSource | null }>();
const rows = computed<unknown[]>(() => {
  const v = props.source?.data.value as { list?: unknown[] } | undefined;
  return v?.list ?? [];
});
</script>

<template>
  <div class="alarm-table">
    <div class="hd">{{ title ?? '实时报警' }}</div>
    <el-table :data="rows" size="small" height="100%">
      <el-table-column prop="time" label="时间" min-width="110" />
      <el-table-column prop="deviceName" label="设备" min-width="90" />
      <el-table-column prop="alarmType" label="报警类型" min-width="90" />
      <el-table-column prop="level" label="等级" width="64">
        <template #default="{ row }">
          <el-tag :type="row.level === '紧急' ? 'danger' : row.level === '重要' ? 'warning' : 'info'" size="small">{{ row.level }}</el-tag>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<style scoped>
.alarm-table { display: flex; flex-direction: column; height: 100%; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); padding: 4px 8px; flex: none; }
</style>
