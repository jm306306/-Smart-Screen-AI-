<script setup lang="ts">
/**
 * ErrorBoundary —— 模块级错误边界
 * 隔离单个模块组件的渲染/生命周期异常（如真实业务组件在 mock 环境缺依赖抛错），
 * 避免异常中断 Vue 调度导致整个大屏渲染冻结/页面无法切换。
 * onErrorCaptured 捕获后代组件错误（含 setup / onBeforeUnmount 等生命周期钩子），
 * return false 阻止错误向全局传播。
 */
import { ref, onErrorCaptured } from 'vue';

defineOptions({ name: 'ErrorBoundary' });
const failed = ref(false);
const msg = ref('');

onErrorCaptured((err) => {
  failed.value = true;
  msg.value = err instanceof Error ? err.message : String(err);
  return false;
});
</script>

<template>
  <div v-if="failed" class="module-error">
    <span class="module-error-text">模块渲染异常，已隔离（{{ msg.slice(0, 40) }}）</span>
  </div>
  <slot v-else />
</template>

<style scoped>
.module-error {
  width: 100%;
  height: 100%;
  min-height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(20, 30, 60, 0.5);
  border: 1px dashed rgba(120, 160, 220, 0.3);
  border-radius: 6px;
  color: rgba(200, 220, 255, 0.6);
  font-size: 12px;
  padding: 8px;
  box-sizing: border-box;
}
.module-error-text {
  text-align: center;
  word-break: break-all;
}
</style>
