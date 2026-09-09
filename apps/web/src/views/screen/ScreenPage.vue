<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { CSSProperties } from 'vue';
import { useRoute } from 'vue-router';
import { useScreenStore } from '@/stores/screen';
import { renderEngine } from '@/core/render-engine';
import { themeManager } from '@/core/theme-manager';
import { resolvePageTheme } from '@/core/theme-presets';
import ScreenHeader from '@/components/layout/ScreenHeader.vue';
import type { ResolvedLayout, ResolvedModule } from '@/core/render-engine';
import type { PageConfig, ProjectConfig } from '@ssai/core-schema';

const store = useScreenStore();
const route = useRoute();

/** 头部菜单当前高亮项：默认首页，点击后若项目内有对应页面则切换 */
const activeMenu = ref('home');
function onMenu(key: string) {
  activeMenu.value = key;
  // 尝试匹配项目内页面：page.menuKey 或 title 含菜单名
  const pages = store.project?.pages ?? [];
  const match =
    pages.find((p) => (p as PageConfig & { menuKey?: string }).menuKey === key) ??
    pages.find((p) => {
      const t = p.title ?? '';
      const map: Record<string, string[]> = {
        run: ['运行监视', '运行'],
        video: ['视频监视', '视频'],
        diagnosis: ['设备诊断', '诊断'],
        security: ['综合安防', '安防'],
        home: ['首页', '总览', '综合管控'],
      };
      return (map[key] ?? []).some((k) => t.includes(k));
    });
  if (match) store.switchPage(match.id);
}

/** 演示项目兜底：无 URL 参数（projectId）时用内置示例 */
function loadDemo(): void {
  store.loadProject({
    id: 'proj-demo-a',
    tenantId: 'demo-a',
    name: '演示项目',
    theme: 'pipeline-blue',
    layout: 'screen-main',
    pages: [
      {
        id: 'page-device-diagnosis',
        title: '设备诊断',
        layout: 'screen-main',
        layoutSpec: {
          canvas: { width: 1920, height: 1080, scaleMode: 'scale-fit' },
          grid: { columns: ['360px', '1fr', '360px'], rows: ['1fr', '260px'], gap: 12, padding: 10 },
          zones: {
            'left-top': { col: 1, row: 1, style: { titlebar: true, background: 'rgba(15,34,64,0.85)' } },
            center: { col: 2, row: 1, rowSpan: 2, style: { titlebar: false, background: 'rgba(8,24,48,0.6)' } },
            'right-top': { col: 3, row: 1, style: { titlebar: true, background: 'rgba(15,34,64,0.85)' } },
            'right-bottom': { col: 3, row: 2, style: { titlebar: true, background: 'rgba(15,34,64,0.85)' } },
          },
        },
        regions: [
          { id: 'm1', zone: 'left-top', component: 'DeviceFaultList', title: '设备故障列表', binding: { type: 'rest', url: '/api/faults/list', method: 'GET', poll: 5000 } },
          { id: 'm2', zone: 'center', component: 'PipelineMap', title: '管网 GIS', binding: { type: 'mqtt', topic: 'demo/device/status/#', qos: 0 } },
          { id: 'm3', zone: 'right-top', component: 'ChartBase', title: '故障排名', options: { chartType: 'bar' } },
        ],
      },
    ],
  });
}

/** 从后端拉取项目配置（登录后直达大屏 / 分享链接直达） */
async function loadFromServer(): Promise<boolean> {
  // hash 模式下 ?query 在 # 之外，路由拿不到；从 location.search 兜底解析
  const q = new URLSearchParams(window.location.search);
  const projectId = (route.query.projectId as string) || q.get('projectId') || undefined;
  if (!projectId) return false;
  const tenantId = ((route.query.tenantId as string) || q.get('tenantId') || 'local-bjgd') as string;
  try {
    const res = await fetch(`/api/configs/pages?tenantId=${encodeURIComponent(tenantId)}&projectId=${encodeURIComponent(projectId)}`);
    if (!res.ok) return false;
    const items: Array<{ tenantId: string; projectId: string; page: PageConfig }> = await res.json();
    if (!items.length) return false;
    const pages = items.map((it) => it.page);
    const project: ProjectConfig = {
      id: projectId,
      tenantId,
      name: pages[0]?.title ?? projectId,
      theme: (pages[0]?.theme as string) || 'pipeline-blue',
      layout: pages[0]?.layout ?? 'screen-main',
      pages,
    };
    store.loadProject(project);
    // 指定 pageId 时切换到对应页
    const pageId = route.query.pageId as string | undefined;
    if (pageId) store.switchPage(pageId);
    return true;
  } catch {
    return false;
  }
}

onMounted(async () => {
  const ok = await loadFromServer();
  if (!ok && !store.project) loadDemo();
  updateScale();
  if (scaleBoxRef.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(updateScale);
    ro.observe(scaleBoxRef.value);
  }
});

/** 主题应用：页面主题（key 或内嵌对象）→ CSS 变量 */
watch(
  () => store.currentPage,
  (page) => {
    const theme = resolvePageTheme(page);
    if (theme) themeManager.apply(theme);
  },
  { immediate: true },
);

const layout = computed<ResolvedLayout>(() =>
  store.currentPage ? renderEngine.resolveLayout(store.currentPage) : { containerStyle: {}, canvasStyle: {} },
);
const resolved = computed<ResolvedModule[]>(() =>
  store.currentPage ? renderEngine.resolve(store.currentPage) : [],
);
/** 地图铺底浮层模式 */
const isOverlay = computed(() => resolved.value.some((r) => r.zoneSpec?.position === 'overlay'));

/** overlay 模式下 group 容器只取绝对定位样式（背景/阴影由每个面板承担） */
function overlayPosition(style: CSSProperties): CSSProperties {
  const { background, border, borderRadius, boxShadow, backdropFilter, padding, ...rest } = style;
  return rest;
}

/** 按容器分组：同一组（left/right/bottom/center）模块在一个容器内堆叠，避免互相覆盖 */
const groups = computed(() => {
  const map = new Map<string, ResolvedModule[]>();
  for (const r of resolved.value) {
    if (!map.has(r.group)) map.set(r.group, []);
    map.get(r.group)!.push(r);
  }
  return Array.from(map.entries()).map(([group, modules]) => ({
    group,
    modules,
    style: isOverlay.value
      ? overlayPosition(modules[0]?.zoneStyle ?? {})
      : (modules[0]?.zoneStyle ?? {}),
    stack: modules[0]?.stack ?? (group === 'bottom' ? 'row' : 'column'),
  }));
});

/** 面板样式：options.height 指定固定高度（flex 不拉伸），未指定则均分容器；
 * 浮层模式合并 zone.style 的半透明背景/边框/阴影，让地图透出。 */
function panelStyle(r: ResolvedModule): Record<string, string> {
  const opts = (r.options as { height?: number | string } | undefined) ?? {};
  const st: Record<string, string> = {};
  const h = opts.height;
  if (h) {
    const v = typeof h === 'number' ? `${h}px` : h;
    st.flex = '0 0 auto';
    st.height = v;
  }
  if (isOverlay.value && r.zoneSpec?.style) {
    const s = r.zoneSpec.style;
    if (s.background) st.background = s.background;
    if (s.border) st.border = s.border;
    if (s.borderRadius != null) st.borderRadius = `${s.borderRadius}px`;
    if (s.boxShadow) st.boxShadow = s.boxShadow;
    if (s.backdropFilter) st.backdropFilter = s.backdropFilter;
  }
  return st;
}

const disposers: Array<() => void> = [];
function onMountedModule(r: ResolvedModule) {
  if (r.source) disposers.push(r.source.dispose);
}
onBeforeUnmount(() => {
  disposers.forEach((fn) => fn());
  ro?.disconnect();
});

/** 画布缩放：按设计画布（1920×1080）适配到容器。
 *  - scale-fit      等比缩放完整可见（默认，可能留白）
 *  - scale-cover    等比缩放撑满（可能裁切）
 *  - scale-stretch  宽高分别拉伸撑满（无空白无裁切，大屏铺满对齐头部）
 */
const scaleBoxRef = ref<HTMLElement | null>(null);
const scaleX = ref(1);
const scaleY = ref(1);
let ro: ResizeObserver | null = null;
function updateScale() {
  const box = scaleBoxRef.value;
  const cw = (layout.value.canvas?.width as number) || 1920;
  const ch = (layout.value.canvas?.height as number) || 1080;
  if (!box) return;
  const r = box.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const mode = (layout.value.canvas?.scaleMode as string) ?? 'scale-fit';
  if (mode === 'scale-stretch') {
    scaleX.value = r.width / cw;
    scaleY.value = r.height / ch;
  } else if (mode === 'scale-cover') {
    const s = Math.max(r.width / cw, r.height / ch);
    scaleX.value = s;
    scaleY.value = s;
  } else {
    const s = Math.min(r.width / cw, r.height / ch);
    scaleX.value = s;
    scaleY.value = s;
  }
}
</script>

<template>
  <div class="screen-main">
    <ScreenHeader :title="store.title" :active-key="activeMenu" @menu="onMenu" />
    <!-- 画布缩放层：1920×1080 设计画布按 scaleMode 适配到屏幕（fit/cover/stretch） -->
    <div ref="scaleBoxRef" class="scale-box">
      <div
        class="scale-canvas"
        :style="{
          width: `${(layout.canvas?.width as number) || 1920}px`,
          height: `${(layout.canvas?.height as number) || 1080}px`,
          transform: `scale(${scaleX}, ${scaleY})`,
        }"
      >
      <!-- 布局由 layoutSpec 的 CSS Grid 驱动：左右下区域的宽度/高度/样式来自配置 -->
      <div class="screen-body" :style="layout.containerStyle">
      <!-- 容器型分组：同一组模块在一个容器内堆叠（stack-column 纵向 / stack-row 横向） -->
      <section
        v-for="g in groups"
        :key="g.group"
        class="panel-group"
        :class="`stack-${g.stack}`"
        :style="g.style"
      >
        <section
          v-for="r in g.modules"
          :key="r.module.id"
          class="panel"
          :class="{ 'overlay-panel': isOverlay && g.group !== 'center' }"
          :style="panelStyle(r)"
        >
          <div v-if="r.zoneSpec?.style?.titlebar !== false" class="panel-title" :class="`align-${r.zoneSpec?.style?.titleAlign ?? 'left'}`">
            {{ r.title }}
          </div>
          <div class="panel-body">
            <component :is="r.component" v-bind="r.options" :source="r.source" @vue:mounted="onMountedModule(r)" />
          </div>
        </section>
      </section>
      </div>
      </div>
    </div>
  </div>
</template>

<style>
/* 大屏通用骨架（由 layoutSpec / screen-main 预设驱动，此处仅公共样式） */
.screen-main {
  width: 100%; flex: 1; min-height: 0;
  background: var(--bg, #0a1a33);
  background-image: var(--bg-image, none);
  color: var(--text-color, #e6f1ff);
  display: flex; flex-direction: column;
  overflow: hidden;
}
/* 画布缩放层：1920×1080 设计画布等比缩放居中（scale-fit） */
.scale-box {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  position: relative;
}
.scale-canvas {
  flex: none;
  transform-origin: center center;
  position: relative;
}
.screen-body { display: grid; height: 100%; min-height: 0; }
/* 容器型分组：占一个 grid cell，内部堆叠，同 zone 多模块不再互相覆盖 */
.panel-group {
  display: flex;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.panel-group.stack-column { flex-direction: column; }
.panel-group.stack-row { flex-direction: row; }
.panel-group.stack-column .panel { flex: 1 1 0; min-height: 0; max-height: 100%; }
.panel-group.stack-row .panel { flex: 1 1 0; min-width: 0; max-width: 100%; }
.panel {
  display: flex; flex-direction: column; min-height: 0; min-width: 0;
  background: var(--panel-bg, #0f2240);
  border: 1px solid var(--border-color, #1c3a5f);
  border-radius: var(--radius, 8px);
  overflow: hidden;
}
/* 浮层模式：地图铺底，左右/底部面板半透明毛玻璃卡片 + 阴影叠加（背景/阴影优先由 zone.style 内联控制） */
.panel.overlay-panel {
  background: rgba(6, 18, 40, 0.5);
  border: 1px solid rgba(56, 120, 190, 0.35);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.55), inset 0 0 28px rgba(57, 214, 246, 0.06);
  backdrop-filter: blur(3px);
}
.panel-title {
  flex: none; height: 34px; padding: 0 12px;
  display: flex; align-items: center;
  font-size: 14px; font-weight: 600; letter-spacing: 1px;
  border-bottom: 1px solid var(--border-color, #1c3a5f);
  background: rgba(255,255,255,0.04);
}
.panel-title.align-center { justify-content: center; }
.panel-title.align-right { justify-content: flex-end; }
.panel-body { flex: 1; min-height: 0; overflow: hidden; }
</style>
