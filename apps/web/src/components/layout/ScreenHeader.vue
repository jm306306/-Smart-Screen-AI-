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
.screen-header {
  flex: none;
  height: 56px;
  display: flex;
  align-items: center;
  padding: 0 20px;
  background: linear-gradient(180deg, rgba(5, 20, 45, 0.95) 0%, rgba(8, 30, 62, 0.85) 100%);
  border-bottom: 1px solid rgba(58, 214, 246, 0.25);
  box-shadow: 0 2px 18px rgba(0, 0, 0, 0.4);
  position: relative;
  z-index: 10;
}
.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 240px;
}
.header-logo-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #3ad6f6;
  box-shadow: 0 0 12px #3ad6f6, 0 0 24px rgba(58, 214, 246, 0.6);
}
.header-title {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 6px;
  color: #eaf7ff;
  text-shadow: 0 0 14px rgba(58, 214, 246, 0.65);
  background: linear-gradient(90deg, #7fd1ff, #3ad6f6 60%, #2bd9b0);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.header-menus {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 100%;
}
.header-menu {
  height: 34px;
  padding: 0 18px;
  border: none;
  background: transparent;
  color: #9fc2e8;
  font-size: 14px;
  letter-spacing: 2px;
  cursor: pointer;
  border-radius: 4px;
  position: relative;
  transition: all 0.2s;
}
.header-menu:hover {
  color: #dff4ff;
  background: rgba(58, 214, 246, 0.08);
}
.header-menu.active {
  color: #3ad6f6;
  text-shadow: 0 0 10px rgba(58, 214, 246, 0.8);
  background: rgba(58, 214, 246, 0.12);
}
.header-menu.active::after {
  content: '';
  position: absolute;
  left: 18px;
  right: 18px;
  bottom: -2px;
  height: 2px;
  border-radius: 2px;
  background: linear-gradient(90deg, transparent, #3ad6f6, transparent);
  box-shadow: 0 0 8px rgba(58, 214, 246, 0.9);
}
.header-right {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 190px;
  justify-content: flex-end;
}
.header-user {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #cfe6ff;
}
.user-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #2bd9b0;
  box-shadow: 0 0 8px #2bd9b0;
}
.header-logout {
  height: 28px;
  padding: 0 12px;
  border: 1px solid rgba(58, 214, 246, 0.4);
  border-radius: 4px;
  background: transparent;
  color: #9fc2e8;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s;
}
.header-logout:hover {
  color: #dff4ff;
  border-color: #3ad6f6;
  background: rgba(58, 214, 246, 0.12);
}
</style>

.menu-icon { vertical-align: -2px; margin-right: 5px; }
