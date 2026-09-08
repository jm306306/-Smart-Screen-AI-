<script setup lang="ts">
/**
 * 自由设计 - 富文本/标题（AI 自由设计模式）
 * options 驱动：
 *   text: 纯文本
 *   html: 富文本（仅允许简单标签，内部可信场景；含 <script> 时忽略）
 *   fontSize / color / align / fontWeight / letterSpacing / glow
 */
import { computed } from 'vue';

interface Opts {
  text?: string;
  html?: string;
  fontSize?: number;
  color?: string;
  align?: 'left' | 'center' | 'right';
  fontWeight?: number | string;
  letterSpacing?: number;
  glow?: string | boolean;
}
const props = withDefaults(defineProps<Opts>(), {
  text: '',
  html: '',
  fontSize: 16,
  align: 'left',
  fontWeight: 600,
  letterSpacing: 1,
});

/** 轻量清洗：只放行文本与基础标签，拦截 script/iframe/事件属性 */
function sanitize(input: string): string {
  if (!input) return '';
  return input
    .replace(/<\s*(script|iframe|object|embed|link|meta|style)[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
}

const style = computed(() => ({
  fontSize: `${props.fontSize}px`,
  color: props.color ?? 'var(--text-color, #e6f1ff)',
  textAlign: props.align,
  fontWeight: props.fontWeight,
  letterSpacing: `${props.letterSpacing}px`,
  textShadow: props.glow === true ? '0 0 12px rgba(58,214,246,0.6)' : props.glow ? `0 0 ${props.glow}` : undefined,
}));
const safeHtml = computed(() => sanitize(props.html));
</script>

<template>
  <div class="free-text" :style="style">
    <span v-if="safeHtml" v-html="safeHtml" />
    <template v-else>{{ text }}</template>
  </div>
</template>

<style scoped>
.free-text {
  height: 100%;
  display: flex;
  align-items: center;
  padding: 4px 10px;
  overflow: hidden;
  word-break: break-all;
}
</style>
