<script setup lang="ts">
import { computed, ref } from 'vue';
import { ElMessage } from 'element-plus';
import type { DataSource } from '@/core/data-bridge';
import { useScreenStore } from '@/stores/screen';
import { exportReport, downloadText } from './ai-api';

/**
 * AI 播报卡（区域组件，绑定 /v1/ai/brief）：一句话讲清今天发生了什么，
 * 附重点一级报警与快报导出入口。大屏只读播报，问答/处置在数智员工面板与研判抽屉。
 */
const props = defineProps<{ title?: string; source?: DataSource | null }>();
const store = useScreenStore();

interface BriefItem { type: string; text: string }
interface TopAlarm { id: string; title: string; level: string; site: string; occurTime: string | null }
interface BriefData {
  headline?: string;
  items?: BriefItem[];
  stats?: Record<string, number>;
  topAlarms?: TopAlarm[];
}

const data = computed<BriefData>(() => (props.source?.data.value as BriefData | undefined) ?? {});
const tenantId = computed(() => store.project?.tenantId ?? 'local-bjgd');
const exporting = ref<string | null>(null);

const TYPE_COLOR: Record<string, string> = {
  level1: '#f0483e',
  denoise: '#46d8ff',
  closed: '#4ad991',
  calm: '#facc15',
};

async function quickReport(type: 'today' | 'daily', format: 'markdown' | 'csv'): Promise<void> {
  if (exporting.value) return;
  exporting.value = `${type}-${format}`;
  try {
    const rep = await exportReport(type, format, tenantId.value);
    downloadText(rep.fileName, rep.content, format === 'csv' ? 'text/csv' : 'text/markdown');
    ElMessage.success(`已导出 ${rep.fileName}`);
  } catch (e) {
    ElMessage.error(`导出失败：${(e as Error).message}`);
  } finally {
    exporting.value = null;
  }
}
</script>

<template>
  <div class="brief-card">
    <div class="hd">{{ title ?? 'AI 智能快报' }}</div>
    <div class="headline">{{ data.headline ?? '今日运行平稳' }}</div>
    <div v-if="data.items?.length" class="items">
      <div v-for="(it, i) in data.items" :key="i" class="item">
        <span class="dot" :style="{ background: TYPE_COLOR[it.type] ?? '#46d8ff' }" />
        <span class="item-text">{{ it.text }}</span>
      </div>
    </div>
    <div v-if="data.topAlarms?.length" class="top">
      <div v-for="a in data.topAlarms" :key="a.id" class="top-row">
        <span class="top-site">{{ a.site }}</span>
        <span class="top-title">{{ a.title ?? a.id }}</span>
      </div>
    </div>
    <div class="quick">
      <button class="q-btn" :disabled="!!exporting" @click="void quickReport('today', 'markdown')">今日统计</button>
      <button class="q-btn" :disabled="!!exporting" @click="void quickReport('daily', 'markdown')">生产日报</button>
      <button class="q-btn" :disabled="!!exporting" @click="void quickReport('today', 'csv')">清单 CSV</button>
    </div>
  </div>
</template>

<style scoped>
.brief-card { display: flex; flex-direction: column; height: 100%; gap: 10px; padding: 8px 10px; overflow: auto; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); flex: none; }
.headline { font-size: 14px; font-weight: 700; color: #bde3ff; line-height: 1.6; }
.items { display: flex; flex-direction: column; gap: 6px; }
.item { display: flex; gap: 8px; align-items: flex-start; }
.dot { flex: none; width: 7px; height: 7px; border-radius: 50%; margin-top: 6px; }
.item-text { font-size: 12px; color: #cfe6ff; line-height: 1.6; }
.top { display: flex; flex-direction: column; gap: 6px; border-top: 1px solid rgba(112, 176, 230, 0.15); padding-top: 8px; }
.top-row { display: flex; gap: 8px; font-size: 12px; }
.top-site { flex: none; color: #8fb0d8; min-width: 64px; }
.top-title { color: #cfe6ff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quick { display: flex; gap: 8px; flex-wrap: wrap; margin-top: auto; }
.q-btn {
  border: 1px solid rgba(112, 176, 230, 0.35);
  background: rgba(30, 80, 140, 0.28);
  color: #cfe6ff;
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 11px;
  cursor: pointer;
}
.q-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.q-btn:hover { background: rgba(36, 96, 172, 0.55); }
</style>
