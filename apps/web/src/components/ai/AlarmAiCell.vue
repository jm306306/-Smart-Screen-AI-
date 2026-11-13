<script setup lang="ts">
/** 报警行内 AI 研判入口：小图标按钮，点击打开研判抽屉 */
defineProps<{ alarmId: string; size?: 'sm' | 'md' }>();
const emit = defineEmits<{ (e: 'diagnose', alarmId: string): void }>();
</script>

<template>
  <button class="ai-cell" :class="size ?? 'md'" title="AI 研判" @click="emit('diagnose', alarmId)">
    <span class="spark">✦</span>
    <span v-if="size !== 'sm'" class="txt">AI 研判</span>
  </button>
</template>

<style scoped>
.ai-cell {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid rgba(112, 176, 230, 0.4);
  background: rgba(30, 80, 140, 0.35);
  color: #cfe6ff;
  border-radius: 8px;
  cursor: pointer;
  white-space: nowrap;
}
.ai-cell.md { padding: 4px 10px; font-size: 12px; }
.ai-cell.sm { padding: 2px 6px; font-size: 11px; }
.spark { color: #46d8ff; }
.ai-cell:hover { background: rgba(36, 96, 172, 0.6); }
</style>
