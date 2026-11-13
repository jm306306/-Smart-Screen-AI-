<script setup lang="ts">
import { computed } from 'vue';
import type { DataSource } from '@/core/data-bridge';
import AlarmAiCell from '@/components/ai/AlarmAiCell.vue';

interface AlarmRow {
  id: string;
  time?: string;
  deviceName?: string;
  alarmType?: string;
  level?: string;
  levelText?: string;
  title?: string;
}

const props = defineProps<{ title?: string; source?: DataSource | null }>();
const rows = computed<AlarmRow[]>(() => {
  const v = props.source?.data.value as { list?: AlarmRow[] } | undefined;
  return v?.list ?? [];
});

function openDiagnose(alarmId: string): void {
  window.dispatchEvent(new CustomEvent('ssai:ai-diagnose', { detail: { alarmId } }));
}

const levelType = (level?: string): 'danger' | 'warning' | 'info' =>
  level === 'L1' ? 'danger' : level === 'L2' ? 'warning' : 'info';
</script>

<template>
  <div class="alarm-table">
    <div class="hd">{{ title ?? '实时报警' }}</div>
    <el-table :data="rows" size="small" height="100%">
      <el-table-column prop="time" label="时间" min-width="110" />
      <el-table-column prop="deviceName" label="设备" min-width="90" />
      <el-table-column prop="alarmType" label="报警类型" min-width="90" />
      <el-table-column prop="levelText" label="等级" width="72">
        <template #default="{ row }">
          <el-tag :type="levelType(row.level)" size="small">{{ row.levelText ?? row.level }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="AI" width="92" align="center">
        <template #default="{ row }">
          <AlarmAiCell :alarm-id="row.id" size="sm" @diagnose="openDiagnose" />
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<style scoped>
.alarm-table { display: flex; flex-direction: column; height: 100%; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); padding: 4px 8px; flex: none; }
</style>
