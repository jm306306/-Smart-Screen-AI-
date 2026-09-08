<script setup lang="ts">
/**
 * 自由设计 - 图片（AI 自由设计模式）
 * options 驱动：url（网络图/本地 asset key）、fit、radius、opacity
 */
import { computed } from 'vue';

interface Opts {
  url?: string;
  fit?: 'cover' | 'contain' | 'fill';
  radius?: number;
  opacity?: number;
}
const props = withDefaults(defineProps<Opts>(), { url: '', fit: 'cover', opacity: 1 });

const style = computed(() => ({
  objectFit: props.fit,
  borderRadius: props.radius != null ? `${props.radius}px` : undefined,
  opacity: props.opacity,
}));
</script>

<template>
  <div class="free-image">
    <img v-if="url" :src="url" :style="style" alt="" />
    <div v-else class="fi-empty">图片未配置（options.url）</div>
  </div>
</template>

<style scoped>
.free-image {
  height: 100%;
  width: 100%;
  overflow: hidden;
}
.free-image img {
  width: 100%;
  height: 100%;
  display: block;
}
.fi-empty {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--text-secondary, #8fb0d8);
  border: 1px dashed rgba(255, 255, 255, 0.15);
}
</style>
