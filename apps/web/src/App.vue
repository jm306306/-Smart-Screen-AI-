<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { THEME_PRESETS, getThemeOverride, listThemeOptions, setThemeOverride } from '@/core/theme-presets';
import { themeManager } from '@/core/theme-manager';
import { useScreenStore } from '@/stores/screen';

const route = useRoute();
const router = useRouter();
const screenStore = useScreenStore();
const standalone = computed(() => route.path.startsWith('/lims/') || route.path.startsWith('/admin') || route.path.startsWith('/help') || route.path.startsWith('/m') || route.path.startsWith('/doctor') || route.path.startsWith('/live'));
const tabs = [
  { path: '/', label: '大屏预览' },
  { path: '/assemble', label: '对话装配' },
  { path: '/workbench', label: '工作台' },
];

/** 低代码拖拽编辑状态（仅大屏预览路由生效，按钮与登录同区放导航栏右侧） */
const editing = ref(new URLSearchParams(window.location.search).get('edit') === '1');

/** 主题换肤：''=跟随页面 theme；否则全局覆盖（大屏页/装配预览/工作台同步生效） */
const themeOptions = listThemeOptions();
const themeKey = ref(getThemeOverride() ?? '');
function onThemePick(e: Event) {
  const key = (e.target as HTMLSelectElement).value;
  themeKey.value = key;
  setThemeOverride(key || null);
  if (key && THEME_PRESETS[key]) themeManager.apply(THEME_PRESETS[key]);
  else window.dispatchEvent(new CustomEvent('ssai:theme-reset'));
}

function toggleEdit() {
  window.dispatchEvent(new CustomEvent('ssai:toggle-edit'));
}

/** 前台 → 后台：带上租户/项目/当前页，后台直接打开对应项目与数据源 */
function goAdmin() {
  const q = new URLSearchParams(window.location.search);
  const projectId = screenStore.project?.id || q.get('projectId') || '';
  const tenantId = screenStore.project?.tenantId || q.get('tenantId') || 'local-bjgd';
  const pageId = screenStore.currentPage?.id || q.get('pageId') || '';
  router.push({
    path: '/admin/project',
    query: { ...(projectId ? { projectId } : {}), ...(pageId ? { pageId } : {}), tenantId },
  });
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
    <nav v-if="!standalone" class="app-nav">
        <span class="app-brand">屏智中枢 · 大屏装配中台</span>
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
        <button class="nav-item" @click="goAdmin">管理后台</button>
        <button class="nav-item" @click="router.push('/help')">帮助中心</button>
        <label class="theme-pick">
          <span class="theme-label">主题</span>
          <select class="theme-select" :value="themeKey" @change="onThemePick">
            <option value="">跟随页面</option>
            <option v-for="t in themeOptions" :key="t.key" :value="t.key">{{ t.name }}</option>
          </select>
        </label>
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
  height: 46px; flex: none;
  display: flex; align-items: center; gap: 4px;
  padding: 0 16px;
  background: #071426;
  border-bottom: 1px solid rgba(79, 160, 255, 0.14);
  color: #e6f1ff;
  font-size: 13px;
  position: relative;
  z-index: 3000; /* 高于 Element Plus popper/dialog 默认 2000，避免被下拉/弹窗浮层遮挡导致点不到导航 */
}
.app-brand {
  margin-right: 16px;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.5px;
  color: #c9ddf5;
  white-space: nowrap;
}
.nav-right { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.theme-pick { display: flex; align-items: center; gap: 6px; flex: none; white-space: nowrap; }
.theme-label { font-size: 12px; color: #7f9ab8; letter-spacing: .5px; white-space: nowrap; }
.theme-select {
  height: 26px; padding: 0 26px 0 10px;
  background: rgba(79, 160, 255, .1) url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' stroke='%237f9ab8' stroke-width='1.2' fill='none' stroke-linecap='round'/></svg>") no-repeat right 8px center;
  border: 1px solid rgba(79, 160, 255, .22); border-radius: 6px;
  color: #dce9fb; font-size: 12px; outline: none; cursor: pointer;
  appearance: none; -webkit-appearance: none;
}
.theme-select:hover { border-color: rgba(79, 212, 255, .5); }
.theme-select option { background: #0b1d36; color: #dce9fb; }
.nav-item {
  flex: none;
  border: none; background: transparent; color: #8fa9c8;
  padding: 0 12px; height: 28px; border-radius: 6px;
  cursor: pointer; font-size: 13px; white-space: nowrap;
  transition: color 0.18s, background 0.18s;
}
.nav-item:hover { color: #d8ecff; background: rgba(120, 180, 255, 0.07); }
.nav-item.active { background: rgba(79, 160, 255, 0.14); color: #eaf6ff; }
.edit-nav { border: 1px solid rgba(120, 170, 230, 0.22); color: #9ab6d8; }
.edit-nav:hover { background: rgba(79, 212, 255, 0.08); color: #eaf6ff; border-color: rgba(79, 212, 255, 0.5); }
.nav-login { color: #7d9ac2; font-size: 12px; white-space: nowrap; }</style>
