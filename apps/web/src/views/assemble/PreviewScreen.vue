<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { CSSProperties } from 'vue';
import type { PageConfig } from '@ssai/core-schema';
import { renderEngine, type ResolvedModule } from '@/core/render-engine';
import { hideDuplicatePanelTitle } from '@/core/panel-title';
import { themeManager } from '@/core/theme-manager';
import { resolveEffectiveTheme } from '@/core/theme-presets';
import ErrorBoundary from '@/components/ErrorBoundary.vue';

const props = defineProps<{ page?: PageConfig | null; native?: boolean }>();
/** 主题应用：页面主题（key 或内嵌对象）→ CSS 变量（预览与大屏一致） */
function applyPageTheme() {
  const theme = resolveEffectiveTheme(props.page);
  if (theme) themeManager.apply(theme);
}
watch(() => props.page, applyPageTheme, { immediate: true });
onMounted(() => window.addEventListener('ssai:theme-reset', applyPageTheme));
onBeforeUnmount(() => window.removeEventListener('ssai:theme-reset', applyPageTheme));

/**
 * 左侧大屏实时预览：由对话生成的页面配置（PageConfig）驱动渲染
 * 与 ScreenPage 同一渲染引擎，配置即布局。
 *
 * 容器型布局：region.zone 归组（left/right/bottom/center），同一组模块在一个
 * 容器内堆叠（左右 column 纵向、底部 row 横向最多2个），面板数量 2~4 不定。
 *
 * 浮层模式（screen-map-overlay）：中间 GIS 地图铺满整屏（anchor=full，z-index 0），
 * 左右/底部模块绝对定位浮在地图之上（z-index 1），面板独立半透明卡片 + 阴影。
 *
 * 标题头：各业务组件（PanelHeader / BasePanel 系列）自带标题栏，
 * 外层不再重复渲染标题条，避免双标题。
 */

const layout = computed(() =>
  props.page ? renderEngine.resolveLayout(props.page) : { containerStyle: {}, canvasStyle: {} },
);
const resolved = computed<ResolvedModule[]>(() => (props.page ? renderEngine.resolve(props.page) : []));

/** 是否地图铺底浮层模式 */
const isOverlay = computed(() => resolved.value.some((r) => r.zoneSpec?.position === 'overlay'));

/** overlay 模式下 group 容器只取绝对定位样式（背景/阴影由每个面板承担） */
function overlayPosition(style: CSSProperties): CSSProperties {
  const { background, border, borderRadius, boxShadow, backdropFilter, padding, ...rest } = style;
  return rest;
}

/** 按容器分组：同组模块堆叠渲染 */
const groups = computed(() => {
  const map = new Map<string, ResolvedModule[]>();
  for (const r of resolved.value) {
    if (!map.has(r.group)) map.set(r.group, []);
    map.get(r.group)!.push(r);
  }
  const entries = Array.from(map.entries());
  /** 自由定位（bounds 百分比）模式：同 zone 的多个模块各有自己的坐标与高度，
   *  不能合并成一个组框（否则 3 个 31.35% 高的面板被挤进同一个 31.35% 框内均分 → 每个只剩 1/3）。 */
  const isFreeBounds = entries.some(
    ([, mods]) =>
      mods.length > 1 &&
      mods[0]?.zoneStyle.position === 'absolute' &&
      /%$/.test(String(mods[0]?.zoneStyle.left ?? '')),
  );
  if (isFreeBounds) {
    return entries.flatMap(([group, modules]) =>
      modules.map((m, i) => ({
        key: `${group}-${i}`,
        group,
        modules: [m],
        style: m.zoneStyle as CSSProperties,
        stack: m.stack ?? 'column',
      })),
    );
  }
  return entries.map(([group, modules]) => ({
    key: group,
    group,
    modules,
    style: isOverlay.value
      ? overlayPosition(modules[0]?.zoneStyle ?? {})
      : (modules[0]?.zoneStyle ?? {}),
    stack: modules[0]?.stack ?? (group === 'bottom' ? 'row' : 'column'),
  }));
});

/** 面板样式：region.options.height 指定固定高度（按需分配，贴近真实项目 242/412px），未指定则均分容器。
 * overlay 浮层模式下合并 zone.style 的半透明背景/边框/阴影，让地图透出（配置即样式，AI 可调）。 */
function panelStyle(r: ResolvedModule): Record<string, string> {
  const opts = (r.options as { height?: number | string } | undefined) ?? {};
  const st: Record<string, string> = {};
  const h = opts.height;
  if (h) {
    const v = typeof h === 'number' ? `${h}px` : h;
    // stack-column 下固定高度：flex 不拉伸，按指定高度排布；stack-row 下不适用固定高度（横向均分宽）
    st.flex = '0 0 auto';
    st.height = v;
  }
  if (isOverlay.value && r.zoneSpec?.style) {
    const s = r.zoneSpec.style;
    // 背景只合并 颜色/渐变，保留平台统一模块背景图（le5le）：zone 自定义背景做叠加层，不覆盖 background-image
    if (s.background) {
      if (/gradient/i.test(s.background)) {
        st.backgroundImage = `${s.background}, var(--panel-bg-image, url('/le5le-panel.png'))`;
        st.backgroundSize = `auto, var(--panel-bg-size, cover)`;
      } else {
        st.backgroundColor = s.background;
      }
    }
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
  hideDuplicatePanelTitle(r.module.id);
}
onBeforeUnmount(() => {
  ro?.disconnect();
  ro = null;
  // 卸载防御：单个资源清理异常不得中断整体卸载
  for (const fn of disposers) {
    try { fn(); } catch { /* ignore */ }
  }
});

/** 画布缩放：预览固定 1920×1080 设计画布，按可用区域等比 zoom 适配。
 *  之前走 100% 原生布局，容器宽高比与设计稿不一致时（如 1484×1020）面板被压成 100px 高、
 *  内容被裁，表现为「模块只剩标题和一行数字」。 */
const scaleBoxRef = ref<HTMLElement | null>(null);
let ro: ResizeObserver | null = null;
const DESIGN_W = 1920;
const DESIGN_H = 1080;
const viewport = ref({ w: 1920, h: 1080 });
function measureViewport() {
  const el = scaleBoxRef.value;
  if (!el) return;
  viewport.value = { w: el.clientWidth, h: el.clientHeight };
}
const canvasStyle = computed(() => {
  const s = Math.min(viewport.value.w / DESIGN_W, viewport.value.h / DESIGN_H) || 1;
  return {
    width: `${DESIGN_W}px`,
    height: `${DESIGN_H}px`,
    zoom: String(s.toFixed(4)),
    left: `${Math.max(0, (viewport.value.w - DESIGN_W * s) / 2)}px`,
    top: `${Math.max(0, (viewport.value.h - DESIGN_H * s) / 2)}px`,
  };
});
onMounted(() => {
  measureViewport();
  nextTick(measureViewport);
  const el = scaleBoxRef.value;
  if (el && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => measureViewport());
    ro.observe(el);
  }
});
const native = computed(() => props.native !== false);
</script>

<template>
  <div class="preview-screen">
    <!-- 画布层：固定 1920×1080 设计画布等比缩放，头部一起缩放，比例与真实大屏一致 -->
    <div ref="scaleBoxRef" class="scale-box">
      <div class="scale-canvas" :class="{ 'is-native': native }" :style="canvasStyle">
        <!-- 装配页顶部已有页面名与「实时预览」标识，画布内不再重复标题条（缩略后仅剩 9px 空带，属噪音） -->
        <div class="preview-body" :style="layout.containerStyle">
      <!-- 容器型分组：同一组模块在一个容器内堆叠 -->
      <section
        v-for="g in groups"
        :key="g.key"
        class="panel-group"
        :class="[`stack-${g.stack}`, `group-${g.group}`]"
        :style="g.style"
      >
        <div
          v-for="r in g.modules"
          :key="r.module.id"
          class="panel"
          :data-module="r.module.id"
          :class="{ 'overlay-panel': isOverlay && g.group !== 'center' }"
          :style="panelStyle(r)"
        >
          <!-- 地图区（center）恒不显示标题栏 -->
          <div v-if="g.group !== 'center' && r.zoneSpec?.style?.titlebar !== false" class="panel-title" :class="`align-${r.zoneSpec?.style?.titleAlign ?? 'left'}`">
            <span class="panel-title-text">{{ r.title }}</span>
          </div>
          <div class="panel-body">
            <ErrorBoundary :key="`${r.module.id}-${props.page?.id ?? 'x'}`">
              <component :is="r.component" v-bind="r.options" :source="r.source" @vue:mounted="onMountedModule(r)" />
            </ErrorBoundary>
          </div>
        </div>
      </section>
        </div>
      </div>
    </div>
    <div v-if="!page" class="preview-empty">
      <div class="empty-ico">◈</div>
      <p>在右侧对话窗口描述你的大屏需求</p>
      <p class="empty-sub">例如：「做一个呼和浩特管道平台，左侧设备诊断，中间 GIS 管网地图，右侧故障统计」</p>
      <p class="empty-sub">AI 生成页面后，这里会实时渲染。</p>
    </div>
  </div>
</template>

<style scoped>
.preview-screen {
  width: 100%;
  height: 100%;
  background: var(--bg, #0a1a33);
  background-image: var(--bg-image, none);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 10px;
  position: relative;
}
.preview-header {
  flex: none;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 3px;
  color: #e6f1ff;
  border-bottom: 1px solid #1c3a5f;
  background: rgba(15, 34, 64, 0.6);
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
  position: absolute;
  display: flex;
  flex-direction: column;
}
/* 全屏（native）：容器 100%×100% 原生布局，无 transform，文字清晰 */
.scale-box.is-native {
  align-items: stretch;
  justify-content: stretch;
}
.scale-canvas.is-native {
  width: 100% !important;
  height: 100% !important;
  transform: none !important;
}
.preview-body {
  display: grid;
  flex: 1;
  min-height: 0;
}
/* 容器型分组：占一个 grid cell，内部堆叠 */
.panel-group {
  display: flex;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.panel-group.stack-column { flex-direction: column; }
.panel-group.stack-row { flex-direction: row; }
/* 容器内单个面板：column 纵向均分高度 / row 横向均分宽度 */
.panel-group.stack-column .panel { flex: 1 1 0; min-height: 0; max-height: 100%; }
.panel-group.stack-row .panel { flex: 1 1 0; min-width: 0; max-width: 100%; }
.panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  background-color: rgba(10, 28, 58, 0.72);
  background-image:
    linear-gradient(180deg, rgba(15, 38, 70, 0.30) 0%, rgba(6, 18, 38, 0.62) 100%),
    var(--panel-bg-image, url('/le5le-panel.png'));
  background-repeat: no-repeat, no-repeat;
  background-size: 100% 100%, var(--panel-bg-size, cover);
  background-position: center, center;
  border: 1px solid rgba(72, 158, 255, 0.22);
  border-radius: 10px;
  box-shadow:
    inset 0 1px 0 rgba(160, 220, 255, 0.10),
    0 8px 22px rgba(0, 0, 0, 0.28);
  overflow: hidden;
}
.panel :deep(.panel-container) {
  background: transparent;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  backdrop-filter: none;
}
/* 浮层模式：面板为半透明深蓝毛玻璃卡片 + 阴影，叠加在地图之上（背景/阴影优先由 zone.style 内联控制） */
.overlay-panel {
  background-color: rgba(6, 18, 40, 0.45);
  background-image:
    linear-gradient(180deg, rgba(14, 36, 74, 0.25) 0%, rgba(6, 18, 40, 0.55) 100%),
    var(--panel-bg-image, url('/le5le-panel.png'));
  background-repeat: no-repeat, no-repeat;
  background-size: 100% 100%, var(--panel-bg-size, cover);
  background-position: center, center;
  border: 1px solid rgba(56, 120, 190, 0.35);
  border-radius: 10px;
  box-shadow: inset 0 0 28px rgba(57, 214, 246, 0.06);
  backdrop-filter: blur(3px);
}
.panel-body { flex: 1; min-height: 0; overflow: hidden; }
/* 标题栏：渐变胶囊 + 发光 + 左装饰条（与大屏页 ScreenPage 一致） */
.panel-title {
  flex: none; height: 40px; padding: 0 12px 0 16px;
  display: flex; align-items: center;
  font-size: 15px; font-weight: 600; letter-spacing: 0.5px;
  color: #e9f4ff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.45);
  background: linear-gradient(180deg, rgba(33, 82, 145, 0.55) 0%, rgba(18, 47, 88, 0.18) 100%);
  border-bottom: 1px solid rgba(80, 160, 255, 0.16);
  position: relative;
}
.panel.has-own-title > .panel-title { display: none; }
.panel-title::before {
  content: '';
  width: 3px; height: 18px; margin-right: 10px;
  border-radius: 0 2px 2px 0;
  background: linear-gradient(180deg, #4fd4ff 0%, #2f7dff 100%);
  box-shadow: 0 0 10px rgba(79, 212, 255, 0.55);
}
.panel-title::after { display: none; }
.panel-title.align-center { justify-content: center; }
.panel-title.align-center::before { display: none; }
.panel-title.align-right { justify-content: flex-end; }
.panel-title.align-right::before { display: none; }
.preview-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: #9fc0ec;
  text-align: center;
  padding: 0 24px;
}
.empty-ico { font-size: 40px; opacity: 0.6; }
.preview-empty p { margin: 0; font-size: 14px; }
.empty-sub { font-size: 12px !important; color: #7a9bc9; opacity: 0.85; }
</style>
