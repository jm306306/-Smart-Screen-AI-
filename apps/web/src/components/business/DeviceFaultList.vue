<script setup lang="ts">
import { computed, ref } from 'vue';
import type { DataSource } from '@/core/data-bridge';

// interactions：由页面配置透传（点击查看详情 → 弹窗）
interface DialogCfg {
  title?: string;
  component?: string;
  width?: string;
  height?: string;
  fields?: string[];
}
interface Interaction {
  id: string;
  event?: 'click' | 'dblclick' | 'row-click';
  action?: string;
  dialog?: DialogCfg;
}
const props = defineProps<{ title?: string; source?: DataSource | null; interactions?: Interaction[] }>();

const rows = computed<Record<string, unknown>[]>(() => {
  const v = props.source?.data.value as { list?: Record<string, unknown>[] } | undefined;
  return v?.list ?? [];
});

// 弹窗交互
const dialog = computed<Interaction | undefined>(() =>
  props.interactions?.find((i) => i.action === 'open-dialog' && i.event === 'row-click'),
);
const showDetail = ref(false);
const current = ref<Record<string, unknown>>({});
function openDetail(row: Record<string, unknown>) {
  current.value = row;
  showDetail.value = true;
}
const detailFields = computed(() => dialog.value?.dialog?.fields?.length ? dialog.value.dialog!.fields! : ['deviceName', 'faultType', 'level', 'time', 'desc']);
</script>

<template>
  <div class="fault-list">
    <div class="hd">{{ title ?? '设备故障列表' }}</div>
    <el-table
      :data="rows"
      size="small"
      height="100%"
      :row-class-name="dialog ? 'row-clickable' : undefined"
      @row-click="dialog && openDetail($event)"
    >
      <el-table-column prop="deviceName" label="设备" min-width="90" />
      <el-table-column prop="faultType" label="故障类型" min-width="90" />
      <el-table-column prop="level" label="等级" width="60">
        <template #default="{ row }">
          <el-tag :type="row.level === '严重' ? 'danger' : 'warning'" size="small">{{ row.level }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column v-if="dialog" label="操作" width="72" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" size="small" @click.stop="openDetail(row)">查看详情</el-button>
        </template>
      </el-table-column>
    </el-table>

    <!-- 详情弹窗：配置里声明了 open-dialog 交互时出现 -->
    <el-dialog
      v-if="dialog"
      v-model="showDetail"
      :title="dialog.dialog?.title ?? '设备故障详情'"
      :width="dialog.dialog?.width ?? '60%'"
      :top="'8vh'"
      destroy-on-close
    >
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item v-for="f in detailFields" :key="f" :label="String(f)">
          {{ current[f] ?? '-' }}
        </el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button @click="showDetail = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.fault-list { display: flex; flex-direction: column; height: 100%; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); padding: 4px 8px; }
:deep(.row-clickable) { cursor: pointer; }
:deep(.row-clickable:hover) { background: rgba(59, 130, 246, 0.12); }
</style>
