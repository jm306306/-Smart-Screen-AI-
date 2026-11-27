<script setup lang="ts">
/**
 * ScreenHeader —— 智慧大屏头部
 * 左侧：平台标题（如"智慧大屏"）；中间：功能菜单（首页/运行监视/视频监视/设备诊断/综合安防）；
 * 最右侧：登录用户名 + 退出登录。
 * 菜单点击 emit('menu', key)，由父级决定是否切换页面；无对应页时仅高亮。
 */
import { computed } from 'vue';
import SvgIcon from '@/components/SvgIcon.vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const props = withDefaults(
  defineProps<{
    title?: string;
    menus?: Array<{ key: string; label: string; icon?: string }>;
    activeKey?: string;
  }>(),
  {
    title: '智慧大屏',
    menus: () => [
      { key: 'home', label: '首页' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    activeKey: 'home',
  },
);

const emit = defineEmits<{ (e: 'menu', key: string): void }>();

const auth = useAuthStore();
const router = useRouter();

const userName = computed(() => {
  const u = auth.user as Record<string, unknown> | null | undefined;
  return (u?.name as string) || (u?.username as string) || 'admin';
});

function onMenu(key: string) {
  emit('menu', key);
}

function onLogout() {
  auth.logout();
  // 原样传 redirect（vue-router 会自动编码），避免双重编码导致登录后无法回跳
  // hash 模式：redirect 取路由路径（去掉 hash 的 # 前缀）+ hash 外的 ?query
  const redirect = window.location.hash.replace(/^#/, '') + window.location.search;
  router.push({ path: '/login', query: { redirect } });
}
</script>

<template>
  <header class="screen-header">
    <div class="header-left">
      <span class="header-logo-dot" />
      <span class="header-title">{{ title }}</span>
    </div>
    <nav class="header-menus">
      <button
        v-for="m in menus"
        :key="m.key"
        class="header-menu"
        :class="{ active: m.key === activeKey }"
        type="button"
        @click="onMenu(m.key)"
      >
        <SvgIcon v-if="m.icon" :icon="m.icon" :size="15" class="menu-icon" />
        {{ m.label }}
      </button>
    </nav>
    <div class="header-right">
      <span class="header-user">
        <span class="user-dot" />{{ userName }}
      </span>
      <button class="header-logout" type="button" @click="onLogout">退出登录</button>
    </div>
  </header>
</template>

<style scoped>
/* 顶栏 v2：低饱和深色底 + 单一主色，去掉三色渐变字与重发光，靠间距和字重建立层级 */
.screen-header {
  flex: none;
  height: 56px;
  display: flex;
  align-items: center;
  padding: 0 18px;
  background: linear-gradient(180deg, var(--panel-surface-top, rgba(4, 14, 32, 0.96)) 0%, var(--panel-surface-bottom, rgba(6, 20, 42, 0.88)) 100%);
  border-bottom: 1px solid rgba(79, 160, 255, 0.16);
  position: relative;
  z-index: 10;
}
.screen-header::after {
  content: '';
  position: absolute;
  left: 0; right: 0; bottom: -1px; height: 1px;
  background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent, #4fd4ff) 45%, transparent) 22%, color-mix(in srgb, var(--accent, #4fd4ff) 6%, transparent) 70%, transparent 100%);
}
.header-left {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 220px;
}
.header-logo-dot {
  width: 18px;
  height: 18px;
  border-radius: 5px;
  background: linear-gradient(135deg, var(--accent, #4fd4ff) 0%, var(--primary, #2f7dff) 100%);
  box-shadow: 0 0 10px rgba(79, 212, 255, 0.35);
}
.header-title {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 1px;
  color: #f2f8ff;
  background: none;
  text-shadow: none;
}
.header-menus {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  height: 100%;
}
.header-menu {
  height: 30px;
  padding: 0 14px;
  border: 0;
  background: transparent;
  color: #93aecd;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0;
  border-radius: 6px;
  cursor: pointer;
  position: relative;
  transition: color 0.18s, background 0.18s;
}
.header-menu:hover {
  color: #d8ecff;
  background: rgba(120, 180, 255, 0.07);
}
.header-menu.active {
  color: #eaf6ff;
  background: rgba(79, 160, 255, 0.13);
  text-shadow: none;
}
.header-menu.active::after {
  content: '';
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--accent, #4fd4ff);
  box-shadow: none;
}
.header-right {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 180px;
  justify-content: flex-end;
}
.header-user {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #a8c0dc;
}
.user-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #2ee5a0;
  box-shadow: none;
}
.header-logout {
  height: 26px;
  padding: 0 10px;
  border: 1px solid rgba(120, 170, 230, 0.22);
  border-radius: 6px;
  background: transparent;
  color: #93aecd;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.18s;
}
.header-logout:hover {
  color: #eaf6ff;
  border-color: rgba(79, 212, 255, 0.55);
  background: rgba(79, 212, 255, 0.08);
}
.menu-icon {
  margin-right: 5px;
  vertical-align: -2px;
}
</style>
