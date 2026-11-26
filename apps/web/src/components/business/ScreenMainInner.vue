<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import type { Module, LayoutSpec } from '@ssai/core-schema';
import { renderEngine, type ResolvedModule } from '@/core/render-engine';
import { hideDuplicatePanelTitle } from '@/core/panel-title';

/**
 * 内嵌经典大屏容器（布局 screen-drawer-main 的 main 区组件）：
 * 左侧抽屉菜单之外，右侧渲染完整经典大屏（左右定宽全高 + 中间 GIS + 底部）。
 * 内层 regions / layoutSpec 由外层页面配置的 region.options 下发。
 */
const props = defineProps<{
  regions?: Module[];
  layoutSpec?: LayoutSpec;
  layout?: string;
}>();

const innerPage = computed(() => ({
  id: 'inner-main',
  title: '',
  layout: props.layout ?? 'screen-main',
  layoutSpec: props.layoutSpec,
  regions: props.regions ?? [],
}));

const layout = computed(() => renderEngine.resolveLayout(innerPage.value as never));
const resolved = computed<ResolvedModule[]>(() => renderEngine.resolve(innerPage.value as never));

const disposers: Array<() => void> = [];
function onMountedModule(r: ResolvedModule) {
  if (r.source) disposers.push(r.source.dispose);
  hideDuplicatePanelTitle(r.module.id);
}
onBeforeUnmount(() => disposers.forEach((fn) => fn()));
</script>

<template>
  <div class="inner-main" :style="layout.containerStyle">
    <section
      v-for="r in resolved"
      :key="r.module.id"
      class="panel"
      :data-module="r.module.id"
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
</template>

<style scoped>
.inner-main {
  display: grid;
  min-height: 0;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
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
.panel.has-own-title > .panel-title { display: none; }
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
</style>
