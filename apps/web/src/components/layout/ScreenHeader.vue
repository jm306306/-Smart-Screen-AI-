<script setup lang="ts">
/**
 * ScreenHeader —— 智慧大屏头部
 * 左侧：平台标题（如"智慧大屏"）；中间：功能菜单（首页/运行监视/视频监视/设备诊断/综合安防）；
 * 最右侧：登录用户名 + 退出登录。
 * 菜单点击 emit('menu', key)，由父级决定是否切换页面；无对应页时仅高亮。
 */
import { computed, onBeforeUnmount, ref } from 'vue';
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

/* 大屏右上角固定显示时钟：真实工业大屏的惯常信息位 */
const now = ref(new Date());
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const clock = computed(() => {
  const d = now.value;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
});
const today = computed(() => {
  const d = now.value;
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${WEEK[d.getDay()]}`;
});
const timer = setInterval(() => (now.value = new Date()), 1000);
onBeforeUnmount(() => clearInterval(timer));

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
      <span class="header-logo">
        <i />
      </span>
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
      <div class="header-clock">
        <span class="clock-time">{{ clock }}</span>
        <span class="clock-date">{{ today }}</span>
      </div>
      <span class="header-user">
        <span class="user-dot" />{{ userName }}
      </span>
      <button class="header-logout" type="button" @click="onLogout">退出登录</button>
    </div>
  </header>
</template>

<style scoped>
/* 顶栏 v3：工业大屏式——加高、左侧发光标识 + 字距拉开的平台名、右侧时钟，
   底边一条青色流光；信息层级靠字号/字距/亮度，不靠三色渐变字 */
.screen-header {
  flex: none;
  height: 62px;
  display: flex;
  align-items: center;
  padding: 0 20px;
  background:
    linear-gradient(180deg, rgba(5, 18, 40, 0.98) 0%, rgba(9, 28, 58, 0.90) 100%);
  border-bottom: 1px solid rgba(79, 160, 255, 0.18);
  position: relative;
  z-index: 10;
}
.screen-header::before {
  content: '';
  position: absolute;
  left: 0; right: 0; top: 0; height: 1px;
  background: linear-gradient(90deg, transparent 0%, rgba(120, 210, 255, 0.35) 50%, transparent 100%);
}
.screen-header::after {
  content: '';
  position: absolute;
  left: 0; right: 0; bottom: -2px; height: 2px;
  background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent, #4fd4ff) 55%, transparent) 26%, color-mix(in srgb, var(--accent, #4fd4ff) 8%, transparent) 62%, transparent 100%);
  box-shadow: 0 0 10px color-mix(in srgb, var(--accent, #4fd4ff) 30%, transparent);
}
.header-left {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 300px;
  position: relative;
}
.header-left::after {
  content: '';
  width: 1px;
  height: 20px;
  margin-left: 6px;
  background: linear-gradient(180deg, transparent, rgba(120, 190, 255, 0.42), transparent);
}
.header-logo {
  width: 24px;
  height: 24px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  transform: rotate(45deg);
  border: 1px solid rgba(96, 214, 255, 0.65);
  background: linear-gradient(135deg, rgba(80, 200, 255, 0.22), rgba(47, 125, 255, 0.05));
  box-shadow: 0 0 14px rgba(79, 212, 255, 0.35), inset 0 0 8px rgba(79, 212, 255, 0.25);
}
.header-logo i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: radial-gradient(circle, #bff2ff 0%, var(--accent, #4fd4ff) 60%, transparent 100%);
  box-shadow: 0 0 10px rgba(79, 212, 255, 0.9);
}
.header-title {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 3px;
  color: #eaf6ff;
  text-shadow: 0 0 20px rgba(80, 180, 255, 0.45);
  white-space: nowrap;
}
.header-menus {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 100%;
}
.header-menu {
  height: 32px;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: #93aecd;
  font-size: 13.5px;
  font-weight: 500;
  letter-spacing: 0.6px;
  border-radius: 3px;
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
  background: linear-gradient(180deg, rgba(79, 160, 255, 0.18), rgba(79, 160, 255, 0.02));
  text-shadow: 0 0 12px rgba(96, 200, 255, 0.6);
}
.header-menu.active::after {
  content: '';
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--accent, #4fd4ff);
  box-shadow: 0 0 10px rgba(79, 212, 255, 0.8);
}
.header-right {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 300px;
  justify-content: flex-end;
}
.header-clock {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1.15;
  padding-right: 16px;
  border-right: 1px solid rgba(120, 180, 240, 0.18);
}
.clock-time {
  font-size: 19px;
  font-weight: 700;
  font-family: 'DIN Alternate', 'Bahnschrift', sans-serif;
  letter-spacing: 1.5px;
  color: #d9efff;
  text-shadow: 0 0 12px rgba(79, 212, 255, 0.4);
}
.clock-date {
  font-size: 10.5px;
  letter-spacing: 0.6px;
  color: #7e9cbd;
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
  box-shadow: 0 0 8px rgba(46, 229, 160, 0.8);
}
.header-logout {
  height: 26px;
  padding: 0 10px;
  border: 1px solid rgba(120, 170, 230, 0.22);
  border-radius: 3px;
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
