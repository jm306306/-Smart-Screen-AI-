<script setup lang="ts">
/**
 * 患者端 · 底部四 Tab 导航（首页 / 消息 / 医院 / 我的）
 * 说明：三个页面共用同一套底栏，保证切换时不重排、不闪烁。
 */
export type TabKey = 'home' | 'notice' | 'hospital' | 'mine';

defineProps<{ active: TabKey; unread?: number }>();
const emit = defineEmits<{ (e: 'select', key: TabKey): void }>();

const tabs: { key: TabKey; label: string; icon: string }[] = [
  { key: 'home', label: '首页', icon: 'mdi:home-variant-outline' },
  { key: 'notice', label: '消息', icon: 'mdi:message-text-outline' },
  { key: 'hospital', label: '医院', icon: 'mdi:hospital-building' },
  { key: 'mine', label: '我的', icon: 'mdi:account-outline' },
];
</script>

<template>
  <nav class="tb">
    <button
      v-for="t in tabs"
      :key="t.key"
      type="button"
      class="tb-item"
      :class="{ on: active === t.key }"
      @click="emit('select', t.key)"
    >
      <span class="tb-icon">
        <SvgIcon :icon="t.icon" :size="21" />
        <i v-if="t.key === 'notice' && unread" class="tb-dot">{{ unread }}</i>
      </span>
      <small>{{ t.label }}</small>
    </button>
  </nav>
</template>

<style scoped>
.tb {
  position: fixed;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 100%;
  max-width: 430px;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  background: rgba(255, 255, 255, 0.96);
  border-top: 1px solid #e8edf2;
  padding: 7px 0 9px;
  backdrop-filter: blur(8px);
  z-index: 20;
}
.tb-item {
  appearance: none;
  border: 0;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  color: #97a3b0;
  padding: 2px 0;
  cursor: pointer;
  transition: color 0.15s ease;
}
.tb-item.on {
  color: #0b8f96;
}
.tb-icon {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
}
.tb-dot {
  position: absolute;
  top: -2px;
  right: -8px;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 8px;
  background: #e8563f;
  color: #fff;
  font-size: 9.5px;
  font-style: normal;
  line-height: 15px;
  text-align: center;
}
.tb-item small {
  font-size: 10.5px;
}
</style>
