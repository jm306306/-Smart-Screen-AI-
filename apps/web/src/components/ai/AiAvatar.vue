<script setup lang="ts">
/** 数智员工头像：橙色工装 + 发光平板的卡通形象（确定性渐变兜底，不依赖外部图片资产） */
withDefaults(defineProps<{ size?: number }>(), { size: 40 });
</script>

<template>
  <div class="ai-avatar" :style="{ width: `${size}px`, height: `${size}px` }">
    <span class="face" :style="{ fontSize: `${Math.round(size * 0.58)}px` }">👨‍🔧</span>
  </div>
</template>

<style scoped>
.ai-avatar {
  flex: none;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #ff9a3c 0%, #f06a1f 55%, #c84a10 100%);
  border: 1px solid rgba(255, 196, 120, 0.65);
  box-shadow: 0 0 10px rgba(240, 106, 31, 0.45), inset 0 1px 2px rgba(255, 255, 255, 0.35);
  overflow: hidden;
}
.face {
  font-size: calc(var(--av, 40px) * 0.58);
  line-height: 1;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35));
}
</style>
