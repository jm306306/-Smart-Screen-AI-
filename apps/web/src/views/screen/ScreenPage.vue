<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useScreenStore } from '@/stores/screen';
import { renderEngine } from '@/core/render-engine';
import type { ResolvedLayout, ResolvedModule } from '@/core/render-engine';

// 骨架：内置一份"演示项目-设备诊断"示例配置（含 layoutSpec），生产由后端下发
const store = useScreenStore();
if (!store.project) {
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
        // 布局规格：左右下区域的宽度/大小/样式由这里统一控制（缺省用 screen-main 预设）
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

const layout = computed<ResolvedLayout>(() =>
  store.currentPage ? renderEngine.resolveLayout(store.currentPage) : { containerStyle: {}, canvasStyle: {} },
);
const resolved = computed<ResolvedModule[]>(() =>
  store.currentPage ? renderEngine.resolve(store.currentPage) : [],
);
/** 地图铺底浮层模式 */
const isOverlay = computed(() => resolved.value.some((r) => r.zoneSpec?.position === 'overlay'));

const disposers: Array<() => void> = [];
function onMountedModule(r: ResolvedModule) {
  if (r.source) disposers.push(r.source.dispose);
}
onBeforeUnmount(() => disposers.forEach((fn) => fn()));

/** 画布等比缩放：按设计画布（1920×1080）scale-fit 到屏幕，组件比例与真实项目一致 */
const scaleBoxRef = ref<HTMLElement | null>(null);
const scale = ref(1);
let ro: ResizeObserver | null = null;
function updateScale() {
  const box = scaleBoxRef.value;
  const cw = (layout.value.canvas?.width as number) || 1920;
  const ch = (layout.value.canvas?.height as number) || 1080;
  if (!box) return;
  const r = box.getBoundingClientRect();
  if (!r.width || !r.height) return;
  scale.value = Math.min(r.width / cw, r.height / ch);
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
  <div class="screen-main">
    <header class="screen-header">{{ store.title }}</header>
    <!-- 画布缩放层：1920×1080 设计画布等比缩放到屏幕（scale-fit） -->
    <div ref="scaleBoxRef" class="scale-box">
      <div
        class="scale-canvas"
        :style="{
          width: `${(layout.canvas?.width as number) || 1920}px`,
          height: `${(layout.canvas?.height as number) || 1080}px`,
          transform: `scale(${scale})`,
        }"
      >
      <!-- 布局由 layoutSpec 的 CSS Grid 驱动：左右下区域的宽度/高度/样式来自配置 -->
      <div class="screen-body" :style="layout.containerStyle">
      <section
        v-for="r in resolved"
        :key="r.module.id"
        class="panel"
        :class="{ 'overlay-panel': isOverlay && r.group !== 'center' }"
        :style="r.zoneStyle"
      >
        <div v-if="r.zoneSpec?.style?.titlebar !== false" class="panel-title" :class="`align-${r.zoneSpec?.style?.titleAlign ?? 'left'}`">
          {{ r.title }}
        </div>
        <div class="panel-body">
          <component :is="r.component" v-bind="r.options" :source="r.source" @vue:mounted="onMountedModule(r)" />
        </div>
      </section>
      </div>
      </div>
    </div>
  </div>
</template>

<style>
/* 大屏通用骨架（由 layoutSpec / screen-main 预设驱动，此处仅公共样式） */
.screen-main {
  width: 100vw; height: 100vh;
  background: var(--bg, #0a1a33);
  color: var(--text-color, #e6f1ff);
  display: flex; flex-direction: column;
  overflow: hidden;
}
.screen-header {
  height: 56px; display: flex; align-items: center; justify-content: center;
  font-size: 22px; font-weight: 700; letter-spacing: 4px;
  border-bottom: 1px solid var(--border-color, #1c3a5f);
  flex: none;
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
