<script setup lang="ts">
import AiAvatar from './AiAvatar.vue';

/** 数智员工悬浮入口：右下角头像按钮，点击展开/收起对话面板 */
withDefaults(defineProps<{ badge?: number; title?: string; icon?: string; tone?: 'green' | 'blue' | 'amber' | 'orange' }>(), {
  badge: 0,
  title: '监视报警数智员工',
  icon: '👨‍🔧',
  tone: 'orange',
});
const emit = defineEmits<{ (e: 'toggle'): void }>();
</script>

<template>
  <button class="launcher" :title="title" @click="emit('toggle')">
    <AiAvatar :size="42" :icon="icon" :tone="tone" />
    <span v-if="badge > 0" class="badge">{{ badge > 99 ? '99+' : badge }}</span>
    <span class="launcher-label">数智员工</span>
  </button>
</template>

<style scoped>
.launcher {
  position: absolute;
  /* 贴右侧留白放：大屏面板右边界到视口有约 70px 空隙，原先 right:20 会把 KPI 数字盖住 */
  right: 10px;
  bottom: 12px;
  width: 44px;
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
  width: 44px;
  text-align: center;
  font-size: 10px;
  line-height: 1.25;
  color: #cfe6ff;
  background: rgba(20, 56, 110, 0.7);
  border: 1px solid rgba(112, 176, 230, 0.35);
  border-radius: 8px;
  padding: 1px 8px;
}
</style>
