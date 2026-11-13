<script setup lang="ts">
import AiAvatar from './AiAvatar.vue';

/** 数智员工悬浮入口：右下角头像按钮，点击展开/收起对话面板 */
withDefaults(defineProps<{ badge?: number }>(), { badge: 0 });
const emit = defineEmits<{ (e: 'toggle'): void }>();
</script>

<template>
  <button class="launcher" title="监视报警数智员工" @click="emit('toggle')">
    <AiAvatar :size="46" />
    <span v-if="badge > 0" class="badge">{{ badge > 99 ? '99+' : badge }}</span>
    <span class="launcher-label">数智员工</span>
  </button>
</template>

<style scoped>
.launcher {
  position: absolute;
  right: 20px;
  bottom: 24px;
  z-index: 190;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  border: none;
  background: none;
  cursor: pointer;
}
.badge {
  position: absolute;
  top: -2px;
  right: 0;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: #f0483e;
  color: #fff;
  font-size: 10px;
  line-height: 16px;
  text-align: center;
  border: 1px solid rgba(255, 255, 255, 0.6);
}
.launcher-label {
  font-size: 11px;
  color: #cfe6ff;
  background: rgba(20, 56, 110, 0.7);
  border: 1px solid rgba(112, 176, 230, 0.35);
  border-radius: 8px;
  padding: 1px 8px;
}
</style>
