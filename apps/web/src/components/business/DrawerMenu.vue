<script setup lang="ts">
import { computed, ref } from 'vue';
import type { DataSource } from '@/core/data-bridge';

interface MenuItem {
  label: string;
  key: string;
  children?: MenuItem[];
}
/**
 * 抽屉菜单（布局3 screen-drawer / 布局4 screen-drawer-main 用）：左侧约 200px 菜单
 * 菜单来源优先级：options.menus（静态）→ binding 数据源 source（REST/MQTT 动态拉取）→ 缺省示例
 */
const props = defineProps<{
  menus?: MenuItem[];
  source?: DataSource | null;
}>();

const defaultMenus: MenuItem[] = [
  { label: '综合安防', key: 'security', children: [
    { label: '安防数据监视', key: 'sec-data' },
    { label: '安防报警管理', key: 'sec-alarm' },
  ] },
  { label: '运行监视', key: 'run', children: [
    { label: '设备状态', key: 'run-device' },
    { label: '运行曲线', key: 'run-curve' },
  ] },
  { label: '报警管理', key: 'alarm' },
  { label: '设备诊断', key: 'diag' },
  { label: '视频监控', key: 'video' },
];

/** 归一化接口返回的菜单数据：兼容 {list:[...]} / {menus:[...]} / 数组 */
function normalizeMenu(raw: unknown): MenuItem[] {
  const v = (raw as { list?: unknown })?.list ?? (raw as { menus?: unknown })?.menus ?? raw;
  if (!Array.isArray(v)) return [];
  return v.map((it: Record<string, unknown>) => ({
    label: String(it.label ?? it.name ?? it.title ?? ''),
    key: String(it.key ?? it.code ?? it.id ?? it.label ?? ''),
    children: Array.isArray(it.children) ? normalizeMenu(it.children) : undefined,
  })).filter((m) => m.label || m.key);
}

const menus = computed<MenuItem[]>(() => {
  if (props.menus?.length) return props.menus;
  const fromSource = props.source?.data.value ?? null;
  const dynamic = normalizeMenu(fromSource);
  if (dynamic.length) return dynamic;
  return defaultMenus;
});

const active = ref(menus.value[0]?.key ?? '');
const openGroup = ref<string>(menus.value[0]?.key ?? '');
</script>

<template>
  <div class="drawer-menu">
    <div
      v-for="m in menus"
      :key="m.key"
      class="menu-group"
    >
      <div
        class="menu-item group"
        :class="{ active: active === m.key || openGroup === m.key }"
        @click="openGroup = openGroup === m.key ? '' : m.key; active = m.key"
      >
        {{ m.label }}
      </div>
      <div v-if="m.children?.length && openGroup === m.key" class="menu-sub">
        <div
          v-for="c in m.children"
          :key="c.key"
          class="menu-item sub"
          :class="{ active: active === c.key }"
          @click="active = c.key"
        >
          {{ c.label }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.drawer-menu {
  height: 100%;
  overflow: auto;
  padding: 6px 4px;
  background: rgba(8, 24, 48, 0.6);
  color: #cfe3ff;
  font-size: 13px;
}
.menu-group { margin-bottom: 2px; }
.menu-item {
  padding: 7px 10px;
  border-radius: 4px;
  cursor: pointer;
  color: #b9cce6;
  transition: background 0.15s, color 0.15s;
}
.menu-item:hover { background: rgba(59, 130, 246, 0.15); color: #e6f1ff; }
.menu-item.active {
  background: linear-gradient(90deg, rgba(27, 123, 230, 0.35), rgba(27, 123, 230, 0.12));
  color: #fff;
  border-left: 2px solid #1b7be6;
}
.menu-item.group { font-weight: 600; }
.menu-item.sub { padding-left: 22px; font-size: 12px; }
</style>
