<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import {
  exportReport,
  downloadText,
  downloadReportFile,
  type ReportBinaryFormat,
  type ReportKind,
} from './ai-api';

/**
 * 报告导出条：四类报告（今日统计 / 生产日报 / 处置复盘 / 专题分析）各带
 * Markdown·PDF·Word·Excel 四种格式，未关闭清单保持 CSV 直出。
 * 数智员工面板与播报卡共用，避免两处各写一套。
 */
const props = defineProps<{ tenantId: string }>();

const open = ref<ReportKind | null>(null);
const REPORTS: ReadonlyArray<{ k: ReportKind; label: string; title: string }> = [
  { k: 'today', label: '今日统计', title: '当日窗口：发生量、未关闭与等级结构' },
  { k: 'daily', label: '生产日报', title: '按日汇总：态势、站点与类型分布' },
  { k: 'review', label: '处置复盘', title: '闭环质量：时长分档、长尾案例与审计' },
  { k: 'topic', label: '专题分析', title: '自动选题：Top 类型的态势与分布' },
];
const exporting = ref<string | null>(null);

const FORMATS: Array<{ key: 'markdown' | ReportBinaryFormat; label: string; hint: string }> = [
  { key: 'markdown', label: 'Markdown', hint: '.md 可直接进文档' },
  { key: 'pdf', label: 'PDF', hint: '.pdf 适合归档与汇报' },
  { key: 'docx', label: 'Word', hint: '.docx 可继续编辑' },
  { key: 'xlsx', label: 'Excel', hint: '.xlsx 多工作表明细' },
];

function toggle(type: ReportKind): void {
  open.value = open.value === type ? null : type;
}

async function run(type: ReportKind, format: 'markdown' | ReportBinaryFormat): Promise<void> {
  open.value = null;
  if (exporting.value) return;
  exporting.value = `${type}-${format}`;
  try {
    if (format === 'markdown') {
      const rep = await exportReport(type, 'markdown', props.tenantId);
      downloadText(rep.fileName, rep.content, 'text/markdown');
      ElMessage.success(`已导出 ${rep.fileName}`);
    } else {
      const name = await downloadReportFile(type, format, props.tenantId);
      ElMessage.success(`已导出 ${name}`);
    }
  } catch (e) {
    ElMessage.error(`导出失败：${(e as Error).message}`);
  } finally {
    exporting.value = null;
  }
}

async function exportCsv(): Promise<void> {
  if (exporting.value) return;
  exporting.value = 'today-csv';
  try {
    const rep = await exportReport('today', 'csv', props.tenantId);
    downloadText(rep.fileName, rep.content, 'text/csv');
    ElMessage.success(`已导出 ${rep.fileName}`);
  } catch (e) {
    ElMessage.error(`导出失败：${(e as Error).message}`);
  } finally {
    exporting.value = null;
  }
}

function onDocClick(e: MouseEvent): void {
  const el = e.target as HTMLElement | null;
  if (!el?.closest('.rx-bar')) open.value = null;
}

onMounted(() => document.addEventListener('click', onDocClick));
onBeforeUnmount(() => document.removeEventListener('click', onDocClick));
</script>

<template>
  <div class="rx-bar">
    <div
      v-for="r in REPORTS"
      :key="r.k"
      class="rx-item"
    >
      <button class="rx-btn" :disabled="!!exporting" :title="r.title" @click.stop="toggle(r.k)">
        {{ r.label }}<span class="caret">▾</span>
      </button>
      <div v-if="open === r.k" class="rx-menu">
        <button
          v-for="f in FORMATS"
          :key="f.key"
          class="rx-opt"
          :disabled="!!exporting"
          @click.stop="void run(r.k, f.key)"
        >
          <span class="rx-opt-label">{{ f.label }}</span>
          <span class="rx-opt-hint">{{ f.hint }}</span>
        </button>
      </div>
    </div>
    <button class="rx-btn" :disabled="!!exporting" @click.stop="void exportCsv()">未关闭清单 CSV</button>
  </div>
</template>

<style scoped>
.rx-bar { display: flex; gap: 8px; flex-wrap: wrap; position: relative; }
.rx-item { position: relative; }
.rx-btn {
  border: 1px solid rgba(112, 176, 230, 0.35);
  background: rgba(30, 80, 140, 0.28);
  color: #cfe6ff;
  border-radius: 8px;
  padding: 4px 10px;
  font-size: 11px;
  line-height: 1.5;
  cursor: pointer;
  white-space: nowrap;
}
.rx-btn:hover { background: rgba(36, 96, 172, 0.55); }
.rx-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.caret { margin-left: 4px; font-size: 9px; opacity: 0.8; }
.rx-menu {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 0;
  z-index: 20;
  min-width: 190px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid rgba(112, 176, 230, 0.35);
  background: rgba(10, 28, 52, 0.96);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.rx-opt {
  display: flex;
  flex-direction: column;
  gap: 2px;
  text-align: left;
  border: 0;
  background: transparent;
  color: #cfe6ff;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
}
.rx-opt:hover { background: rgba(36, 96, 172, 0.45); }
.rx-opt:disabled { opacity: 0.4; cursor: not-allowed; }
.rx-opt-label { font-size: 12px; font-weight: 600; }
.rx-opt-hint { font-size: 10px; color: #7fa6cd; }
</style>
