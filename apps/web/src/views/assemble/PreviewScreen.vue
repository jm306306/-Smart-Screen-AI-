<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import type { CSSProperties } from 'vue';
import type { PageConfig } from '@ssai/core-schema';
import { renderEngine, type ResolvedModule } from '@/core/render-engine';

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

const props = defineProps<{ page?: PageConfig | null }>();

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

/** 面板样式：region.options.height 指定固定高度（按需分配，贴近真实项目 242/412px），未指定则均分容器 */
function panelStyle(r: ResolvedModule): Record<string, string> {
  const h = (r.options as { height?: number | string } | undefined)?.height;
  if (!h) return {};
  const v = typeof h === 'number' ? `${h}px` : h;
  // stack-column 下固定高度：flex 不拉伸，按指定高度排布；stack-row 下不适用固定高度（横向均分宽）
  return { flex: '0 0 auto', height: v };
}

const disposers: Array<() => void> = [];
function onMountedModule(r: ResolvedModule) {
  if (r.source) disposers.push(r.source.dispose);
}
onBeforeUnmount(() => disposers.forEach((fn) => fn()));
</script>

<template>
  <div class="preview-screen">
    <header class="preview-header">{{ page?.title ?? 'AI 生成的大屏预览' }}</header>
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
  background: #0a1a33;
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
.preview-body {
  display: grid;
  min-height: 0;
  flex: 1;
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
.panel-group.stack-column .panel { flex: 1 1 0; }
.panel-group.stack-row .panel { flex: 1 1 0; }
.panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  background: #0f2240;
  border: 1px solid #1c3a5f;
  border-radius: 8px;
  overflow: hidden;
}
/* 浮层模式：面板为半透明深蓝卡片 + 阴影，叠加在地图之上 */
.overlay-panel {
  background: rgba(8, 26, 56, 0.78);
  border: 1px solid rgba(56, 120, 190, 0.35);
  border-radius: 10px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45), inset 0 0 24px rgba(57, 214, 246, 0.05);
  backdrop-filter: blur(2px);
}
.panel-body { flex: 1; min-height: 0; }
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
