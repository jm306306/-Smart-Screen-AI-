<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { CSSProperties } from 'vue';
import type { PageConfig } from '@ssai/core-schema';
import { renderEngine, type ResolvedModule } from '@/core/render-engine';
import { themeManager } from '@/core/theme-manager';
import { resolvePageTheme } from '@/core/theme-presets';

const props = defineProps<{ page?: PageConfig | null; native?: boolean }>();

/** 主题应用：页面主题（key 或内嵌对象）→ CSS 变量（预览与大屏一致） */
watch(
  () => props.page,
  (page) => {
    const theme = resolvePageTheme(page);
    if (theme) themeManager.apply(theme);
  },
  { immediate: true },
);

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
  return Array.from(map.entries()).map(([group, modules]) => ({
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
onBeforeUnmount(() => disposers.forEach((fn) => fn()));

/** 画布缩放：预览缩略时按设计画布（1920×1080）scale-fit 等比完整可见；
 *  全屏（native=true）时原生 100%×100% 布局（无 transform，文字清晰）。 */
const scaleBoxRef = ref<HTMLElement | null>(null);
const scaleX = ref(1);
const scaleY = ref(1);
let ro: ResizeObserver | null = null;
function updateScale() {
  const box = scaleBoxRef.value;
  const cw = (layout.value.canvas?.width as number) || 1920;
  const ch = (layout.value.canvas?.height as number) || 1080;
  if (props.native) {
    scaleX.value = 1;
    scaleY.value = 1;
    return;
  }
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
onMounted(() => {
  updateScale();
  if (scaleBoxRef.value && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(updateScale);
    ro.observe(scaleBoxRef.value);
  }
});
onBeforeUnmount(() => ro?.disconnect());
</script>

<template>
  <div class="preview-screen">
    <header v-if="!native" class="preview-header">{{ page?.title ?? 'AI 生成的大屏预览' }}</header>
    <!-- 画布层：预览缩略 scale-fit 等比；全屏（native）100%×100% 原生布局 -->
    <div ref="scaleBoxRef" class="scale-box" :class="{ 'is-native': native }">
      <div
        class="scale-canvas"
        :class="{ 'is-native': native }"
        :style="
          native
            ? {}
            : {
                width: `${(layout.canvas?.width as number) || 1920}px`,
                height: `${(layout.canvas?.height as number) || 1080}px`,
                transform: `scale(${scaleX}, ${scaleY})`,
              }
        "
      >
        <div class="preview-body" :style="layout.containerStyle">
      <!-- 容器型分组：同一组模块在一个容器内堆叠 -->
      <section
        v-for="g in groups"
        :key="g.group"
        class="panel-group"
        :class="`stack-${g.stack}`"
        :style="g.style"
      >
        <div
          v-for="r in g.modules"
          :key="r.module.id"
          class="panel"
          :class="{ 'overlay-panel': isOverlay && g.group !== 'center' }"
          :style="panelStyle(r)"
        >
          <div class="panel-body">
            <component :is="r.component" v-bind="r.options" :source="r.source" @vue:mounted="onMountedModule(r)" />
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
  flex: none;
  transform-origin: center center;
  position: relative;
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
  height: 100%;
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
  background: linear-gradient(180deg, rgba(20, 48, 92, 0.82) 0%, rgba(10, 28, 58, 0.9) 100%);
  border: 1px solid rgba(72, 140, 210, 0.5);
  border-radius: 8px;
  box-shadow:
    0 0 14px rgba(30, 120, 210, 0.22),
    inset 0 0 22px rgba(57, 214, 246, 0.07),
    inset 0 1px 0 rgba(160, 220, 255, 0.14);
  overflow: hidden;
}
/* 浮层模式：面板为半透明深蓝毛玻璃卡片 + 阴影，叠加在地图之上（背景/阴影优先由 zone.style 内联控制） */
.overlay-panel {
  background: rgba(6, 18, 40, 0.5);
  border: 1px solid rgba(56, 120, 190, 0.35);
  border-radius: 10px;
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.55), inset 0 0 28px rgba(57, 214, 246, 0.06);
  backdrop-filter: blur(3px);
}
.panel-body { flex: 1; min-height: 0; overflow: hidden; }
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
