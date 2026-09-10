<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const tabs = [
  { path: '/', label: '大屏预览' },
  { path: '/assemble', label: '对话装配' },
  { path: '/workbench', label: '工作台' },
];

/** 低代码拖拽编辑状态（仅大屏预览路由生效，按钮与登录同区放导航栏右侧） */
const editing = ref(new URLSearchParams(window.location.search).get('edit') === '1');

function toggleEdit() {
  window.dispatchEvent(new CustomEvent('ssai:toggle-edit'));
}

function onEditChange(e: Event) {
  editing.value = (e as CustomEvent<boolean>).detail;
}

onMounted(() => {
  window.addEventListener('ssai:edit-change', onEditChange as EventListener);
});
onBeforeUnmount(() => {
  window.removeEventListener('ssai:edit-change', onEditChange as EventListener);
});
</script>

<template>
  <div class="app-shell">
    <nav class="app-nav">
      <span class="app-brand">AI 装配中台</span>
      <button
        v-for="t in tabs"
        :key="t.path"
        class="nav-item"
        :class="{ active: route.path === t.path }"
        @click="router.push(t.path)"
      >
        {{ t.label }}
      </button>
      <div class="nav-right">
        <!-- 大屏预览页提供低代码拖拽编辑入口（与登录名/退出同区，右上角） -->
        <button v-if="route.path === '/'" class="nav-item edit-nav" @click="toggleEdit">
          {{ editing ? '退出编辑' : '编辑布局' }}
        </button>
        <span class="nav-login">{{ editing ? '自由定位 · 拖拽微调' : '' }}</span>
      </div>
    </nav>
    <router-view />
  </div>
</template>

<style>
html, body, #app { margin: 0; height: 100%; }
.app-shell { display: flex; flex-direction: column; height: 100%; }
.app-nav {
  height: 44px; flex: none;
  display: flex; align-items: center; gap: 8px;
  padding: 0 16px;
  background: #0f2240; color: #e6f1ff;
  font-size: 14px;
  position: relative;
  z-index: 3000; /* 高于 Element Plus popper/dialog 默认 2000，避免被下拉/弹窗浮层遮挡导致点不到导航 */
}
.app-brand { font-weight: 700; letter-spacing: 1px; margin-right: 12px; }
.nav-right { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.nav-item {
  border: none; background: transparent; color: #b9cce6;
  padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 13px;
}
.nav-item.active { background: #1b7be6; color: #fff; }
.edit-nav { border: 1px solid #2f6db5; color: #9fc0ec; }
.edit-nav:hover { background: #15335e; color: #fff; }
.nav-login { color: #7d9ac2; font-size: 12px; }
</style>
