<script setup lang="ts">
/**
 * IndustrySceneView —— 行业主视觉统一入口
 *
 * 默认 3D 沙盘（IndustryScene3D）；无 WebGL 或用户切回平面时用 2D 组态（IndustryScene）。
 * 两者读取同一份 scene-data，切换不改变任何页面配置，24 个行业自动获得 3D。
 */
import { computed, ref } from 'vue';
import IndustryScene from './IndustryScene.vue';
import IndustryScene3D from './IndustryScene3D.vue';
import { isWebGLUsable } from '@/core/webgl';
import { SCENES } from './scene-data';
import type { DataSource } from '@/core/data-bridge';

const props = defineProps<{
  industry?: string;
  options?: { industry?: string; title?: string };
  title?: string;
  source?: DataSource | null;
}>();

const three = ref<InstanceType<typeof IndustryScene3D> | null>(null);
const webgl = isWebGLUsable();
const mode = ref<'3d' | '2d'>(webgl ? '3d' : '2d');
/** 场景级标题块：HTML 渲染，保证字号/清晰度与三维文字避让无关 */
const head = computed(() => SCENES[key.value]?.head ?? null);
const key = computed(() => props.options?.industry ?? props.industry ?? 'generic');
/** 真实地理场景：显示「地名 + 底图来源」徽标，替代场景内的示意标题 */
/** 场景是否定义了可点击点位（2D 的提示条在 IndustryScene 内部，3D 这里补一条） */
const hotCount = computed(() => SCENES[key.value]?.hotspots?.length ?? 0);
const geo = computed(() => {
  const g = SCENES[key.value]?.geo;
  if (!g) return null;
  const z = g.z ?? 16;
  // 视域按场景实际画幅（vb 宽即米）读取，缺省时回退到瓦片足迹估算
  const m = /^[\d.-]+\s+[\d.-]+\s+([\d.]+)/.exec(SCENES[key.value]?.vb ?? '');
  const span = m
    ? Math.round(parseFloat(m[1]))
    : Math.round((156543.03392 * Math.cos((g.center[1] * Math.PI) / 180) / Math.pow(2, z)) * 1024);
  return { place: g.place ?? '', src: g.style === 'satellite' ? '高德卫星影像' : '高德矢量底图', span };
});
</script>

<template>
  <div class="scene-view">
    <div v-if="head" class="sv-head">
      <b>{{ head.title }}</b>
      <span v-if="head.sub">{{ head.sub }}</span>
      <em v-if="head.kpi">{{ head.kpi }}</em>
    </div>
    <IndustryScene3D v-if="mode === '3d'" ref="three" :industry="key" :options="options" :title="title" />
    <IndustryScene v-else :industry="key" :options="options" :title="title" :source="source ?? null" />
    <div v-if="geo" class="sv-geo">
      <b>{{ geo.place }}</b>
      <i>{{ geo.src }} · 视域 {{ (geo.span / 1000).toFixed(1) }}km</i>
    </div>
    <div v-if="mode === '3d' && hotCount" class="sv-hint">点击图上点位可调阅实时画面 / 参数</div>
    <button
      v-if="webgl && mode === '3d'"
      class="sv-reset"
      type="button"
      title="视角复位到成图机位"
      @click="three?.resetView()"
    >
      复位
    </button>
    <button
      v-if="webgl"
      class="sv-toggle"
      type="button"
      :title="mode === '3d' ? '切换为平面组态' : '切换为三维沙盘'"
      @click="mode = mode === '3d' ? '2d' : '3d'"
    >
      {{ mode === '3d' ? '二维组态' : '三维沙盘' }}
    </button>
  </div>
</template>

<style scoped>
.scene-view { position: relative; width: 100%; height: 100%; overflow: hidden; }
.sv-head {
  position: absolute; left: 30.2%; top: 10.2%; z-index: 30; pointer-events: none;
  display: flex; flex-direction: column; gap: 5px;
  padding: 8px 14px 9px; border-left: 3px solid rgba(96, 200, 255, 0.85);
  background: linear-gradient(90deg, rgba(4, 18, 34, 0.82), rgba(4, 18, 34, 0));
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.85);
}
.sv-head b { font-size: 17px; font-weight: 700; letter-spacing: 0.6px; color: #eaf7ff; }
.sv-head span { font-size: 12px; color: #a9cbe4; letter-spacing: 0.3px; }
.sv-head em { font-size: 12px; font-style: normal; color: #7fc4ef; letter-spacing: 0.3px; }
.sv-geo {
  position: absolute; left: 30.2%; bottom: 27.6%; z-index: 29;
  display: flex; flex-direction: column; gap: 2px; pointer-events: none;
  padding: 5px 9px; border-left: 2px solid rgba(96, 200, 255, 0.6);
  background: linear-gradient(90deg, rgba(6, 26, 44, 0.82), rgba(6, 26, 44, 0));
}
.sv-geo b { font-size: 12px; font-weight: 600; color: #dceeff; letter-spacing: 0.4px; }
.sv-geo i { font-size: 10px; font-style: normal; color: #7fa9c8; }
.sv-toggle {
  /* 主视觉画布铺满面板，左右栏与底部模块是浮层；按钮必须落在中间可见区，否则被浮层压住 */
  position: absolute; right: 28.4%; bottom: 27.6%; z-index: 30;
  min-width: 62px; height: 24px; padding: 0 9px;
  font-size: 11px; letter-spacing: 0.4px; line-height: 22px; text-align: center;
  color: #9fd0f0; cursor: pointer;
  background: rgba(8, 26, 42, 0.72);
  border: 1px solid rgba(96, 186, 255, 0.35);
  border-radius: 3px;
}
.sv-hint {
  position: absolute; right: 28.4%; bottom: calc(27.6% + 30px); z-index: 29;
  font-size: 11px; letter-spacing: 0.4px; color: rgba(150, 200, 240, 0.62);
  pointer-events: none; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.8);
}
.sv-reset {
  position: absolute; right: calc(28.4% + 68px); bottom: 27.6%; z-index: 30;
  height: 24px; padding: 0 9px;
  font-size: 11px; letter-spacing: 0.4px; line-height: 22px;
  color: #9fd0f0; cursor: pointer;
  background: rgba(8, 26, 42, 0.72);
  border: 1px solid rgba(96, 186, 255, 0.35);
  border-radius: 3px;
}
.sv-reset:hover { color: #eaf6ff; border-color: rgba(96, 200, 255, 0.75); background: rgba(24, 70, 110, 0.8); }
.sv-toggle { color: #eaf6ff; border-color: rgba(96, 200, 255, 0.75); background: rgba(24, 70, 110, 0.8); }
</style>