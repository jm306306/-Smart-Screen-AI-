<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const tabs = [
  { path: '/', label: '大屏预览' },
  { path: '/workbench', label: '工作台' },
];
</script>

<template>
  <div class="app-shell">
    <nav class="app-nav">
      <span class="app-brand">ISMS · AI 装配中台</span>
      <button
        v-for="t in tabs"
        :key="t.path"
        class="nav-item"
        :class="{ active: route.path === t.path }"
        @click="router.push(t.path)"
      >
        {{ t.label }}
      </button>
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
}
.app-brand { font-weight: 700; letter-spacing: 1px; margin-right: 12px; }
.nav-item {
  border: none; background: transparent; color: #b9cce6;
  padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 13px;
}
.nav-item.active { background: #1b7be6; color: #fff; }
</style>
