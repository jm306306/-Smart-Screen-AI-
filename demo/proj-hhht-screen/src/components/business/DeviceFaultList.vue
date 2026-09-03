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
  <div class="fault-list">
    <div class="hd">{{ title ?? '设备故障列表' }}</div>
    <el-table :data="rows" size="small" height="100%">
      <el-table-column prop="deviceName" label="设备" min-width="90" />
      <el-table-column prop="faultType" label="故障类型" min-width="90" />
      <el-table-column prop="level" label="等级" width="60">
        <template #default="{ row }">
          <el-tag :type="row.level === '严重' ? 'danger' : 'warning'" size="small">{{ row.level }}</el-tag>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<style scoped>
.fault-list { display: flex; flex-direction: column; height: 100%; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); padding: 4px 8px; }
</style>
