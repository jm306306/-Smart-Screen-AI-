<script setup lang="ts">
import { computed } from 'vue';
import type { DataSource } from '@/core/data-bridge';
import { useScreenStore } from '@/stores/screen';
import ReportExportBar from './ReportExportBar.vue';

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

const TYPE_COLOR: Record<string, string> = {
  level1: '#f0483e',
  denoise: '#46d8ff',
  closed: '#4ad991',
  calm: '#facc15',
};
</script>

<template>
  <div class="brief-card" data-self-title="true">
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
      <ReportExportBar :tenant-id="tenantId" />
    </div>
  </div>
</template>

<style scoped>
.brief-card { display: flex; flex-direction: column; height: 100%; gap: 12px; padding: 12px 14px 16px; overflow: auto; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); flex: none; }
.headline { font-size: 14px; font-weight: 700; color: #bde3ff; line-height: 1.72; letter-spacing: .2px; }
.items { display: flex; flex-direction: column; gap: 8px; }
.item { display: flex; gap: 8px; align-items: flex-start; }
.dot { flex: none; width: 7px; height: 7px; border-radius: 50%; margin-top: 6px; }
.item-text { font-size: 12.5px; color: #cfe6ff; line-height: 1.72; }
.top { display: flex; flex-direction: column; gap: 7px; border-top: 1px solid rgba(112, 176, 230, 0.15); padding-top: 8px; }
.top-row { display: flex; gap: 8px; font-size: 12px; }
.top-site { flex: none; color: #8fb0d8; min-width: 64px; }
.top-title { color: #cfe6ff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quick { display: flex; gap: 8px; flex-wrap: wrap; margin-top: auto; position: relative; }
</style>
