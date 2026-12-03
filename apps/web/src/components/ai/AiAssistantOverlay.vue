<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useScreenStore } from '@/stores/screen';
import AiCopilotLauncher from './AiCopilotLauncher.vue';
import AiCopilotPanel from './AiCopilotPanel.vue';
import AlarmAiDrawer from './AlarmAiDrawer.vue';
import AiActionConfirm from './AiActionConfirm.vue';
import { resolvePersona } from './copilot-persona';

/**
 * 数智员工全局浮层：汇总悬浮入口、对话面板、研判抽屉、动作确认。
 * 页面内任意组件可派发 `ssai:ai-diagnose` 事件（detail: { alarmId }）打开研判抽屉。
 */
const store = useScreenStore();
const tenantId = computed(() => store.project?.tenantId ?? 'local-bjgd');
const project = computed(() => store.project);
const page = computed(() => store.currentPage);
const persona = computed(() => resolvePersona({
  template: project.value?.template,
  industry: project.value?.industry,
  projectName: project.value?.name,
}));

const panelOpen = ref(false);
const drawerAlarmId = ref<string | null>(null);
const confirm = ref<{ visible: boolean; action: string }>({ visible: false, action: '' });

function onAction(action: string): void {
  confirm.value = { visible: true, action };
}

function onActionDone(): void {
  confirm.value.visible = false;
  // 动作完成后刷新研判抽屉，呈现最新状态
  if (drawerAlarmId.value) {
    const id = drawerAlarmId.value;
    drawerAlarmId.value = null;
    requestAnimationFrame(() => {
      drawerAlarmId.value = id;
    });
  }
}

function onDiagnoseEvent(ev: Event): void {
  const detail = (ev as CustomEvent<{ alarmId?: string }>).detail;
  if (detail?.alarmId) drawerAlarmId.value = detail.alarmId;
}

onMounted(() => window.addEventListener('ssai:ai-diagnose', onDiagnoseEvent as EventListener));
onBeforeUnmount(() => window.removeEventListener('ssai:ai-diagnose', onDiagnoseEvent as EventListener));
</script>

<template>
  <div class="ai-overlay">
    <AiCopilotLauncher
      :title="persona.title"
      :icon="persona.avatarIcon"
      :tone="persona.tone"
      @toggle="panelOpen = !panelOpen"
    />
    <AiCopilotPanel
      v-if="panelOpen"
      :tenant-id="tenantId"
      :project-id="project?.id"
      :project-name="project?.name"
      :industry="project?.industry"
      :template="project?.template"
      :page-id="page?.id"
      :page-title="page?.title"
      @close="panelOpen = false"
    />
    <AlarmAiDrawer
      :visible="drawerAlarmId != null"
      :alarm-id="drawerAlarmId"
      :tenant-id="tenantId"
      @close="drawerAlarmId = null"
      @action="onAction"
    />
    <AiActionConfirm
      :visible="confirm.visible"
      :alarm-id="drawerAlarmId"
      :action="confirm.action"
      :tenant-id="tenantId"
      @close="confirm.visible = false"
      @done="onActionDone"
    />
  </div>
</template>

<style scoped>
.ai-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 190; }
.ai-overlay > * { pointer-events: auto; }
</style>
