<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import type { PageConfig } from '@ssai/core-schema';
import { renderEngine, type ResolvedModule } from '@/core/render-engine';

/**
 * 左侧大屏实时预览：由对话生成的页面配置（PageConfig）驱动渲染
 * 与 ScreenPage 同一渲染引擎，配置即布局。
 */
const props = defineProps<{ page?: PageConfig | null }>();

const layout = computed(() =>
  props.page ? renderEngine.resolveLayout(props.page) : { containerStyle: {}, canvasStyle: {} },
);
const resolved = computed<ResolvedModule[]>(() => (props.page ? renderEngine.resolve(props.page) : []));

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
      <section
        v-for="r in resolved"
        :key="r.module.id"
        class="panel"
        :style="r.zoneStyle"
      >
        <div
          v-if="r.zoneSpec?.style?.titlebar !== false"
          class="panel-title"
          :class="`align-${r.zoneSpec?.style?.titleAlign ?? 'left'}`"
        >
          {{ r.title }}
        </div>
        <div class="panel-body">
          <component :is="r.component" v-bind="r.options" :source="r.source" @vue:mounted="onMountedModule(r)" />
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
.panel-title {
  flex: none;
  height: 30px;
  padding: 0 10px;
  display: flex;
  align-items: center;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 1px;
  color: #cfe3ff;
  border-bottom: 1px solid #1c3a5f;
  background: rgba(255, 255, 255, 0.04);
}
.panel-title.align-center { justify-content: center; }
.panel-title.align-right { justify-content: flex-end; }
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
