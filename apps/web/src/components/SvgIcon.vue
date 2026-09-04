<script setup lang="ts">
/**
 * 全局图标组件：包装 @iconify/vue
 * 用法：<SvgIcon icon="ep:close" size="16" />
 */
import { Icon } from '@iconify/vue';

withDefaults(
  defineProps<{
    icon: string;
    size?: number | string;
    color?: string;
    class?: string;
  }>(),
  { size: 16, color: 'inherit' },
);
</script>

<template>
  <Icon :icon="icon" :width="size" :height="size" :color="color" :class="$attrs.class ?? ''" />
</template>
