<script setup lang="ts">
/**
 * GisCanvas —— 公共 GIS 视图容器
 *
 * 只认 data + viewBox，不关心行业：油田管线、化工园区、农田地块、矿区巷道
 * 都是 layers/points/tracks 的不同内容。渲染器由 options.adapter 决定，
 * 二维默认、三维按需加载、WebGL 不可用自动回落（回落时右上角标注）。
 */
import { computed, onBeforeUnmount, onMounted, ref, useAttrs, watch } from 'vue';
import { createGisAdapter, type GisAdapter, type GisState, type GisPoint } from '@/core/gis';

interface GisOptions extends Partial<GisState> {
  adapter?: '2d' | '3d' | 'auto';
  title?: string;
  /** 中区 overlay 布局时避开左右面板与底条的安全区（百分比或 px） */
  safe?: { left?: string; right?: string; top?: string; bottom?: string };
}

const props = defineProps<{ title?: string; options?: GisOptions }>();
/** 渲染引擎把 options 平铺成 props 下发（v-bind="r.options"），这里两种形态都认 */
const attrs = useAttrs();
const DATA_KEYS = ['viewBox', 'layers', 'points', 'tracks', 'legend', 'caption', 'hint', 'adapter', 'safe'] as const;
function merged(): GisOptions {
  const out: GisOptions = { ...(props.options ?? {}) };
  const a = attrs as Record<string, unknown>;
  for (const k of DATA_KEYS) if (a[k] !== undefined) (out as Record<string, unknown>)[k] = a[k];
  return out;
}
const emit = defineEmits<{ (e: 'pick', point: GisPoint): void }>();

const host = ref<HTMLElement>();
const activeKind = ref<'2d' | '3d'>('2d');
const fallback = ref(false);
const hovered = ref<GisPoint | null>(null);
let adapter: GisAdapter | null = null;
let seq = 0;

const kind = computed(() => merged().adapter ?? '2d');
const hostStyle = computed(() => {
  const safe = merged().safe;
  if (!safe) return {};
  return {
    position: 'absolute' as const,
    inset: `${safe.top ?? '0'} ${safe.right ?? '0'} ${safe.bottom ?? '0'} ${safe.left ?? '0'}`,
    width: 'auto',
    height: 'auto',
  };
});

function buildState(): GisState {
  const o = merged();
  return {
    viewBox: o.viewBox ?? [1000, 620],
    layers: o.layers ?? [],
    points: o.points ?? [],
    tracks: o.tracks ?? [],
    legend: o.legend,
    caption: o.caption ?? props.title ?? '',
    hint: o.hint,
  };
}

async function mountAdapter() {
  const my = ++seq;
  adapter?.destroy();
  adapter = null;
  const created = await createGisAdapter(kind.value, {
    onKind: (k, fb) => {
      activeKind.value = k;
      fallback.value = fb;
    },
  });
  // 期间页面已切走 / 重新挂载，丢弃这一次
  if (my !== seq) {
    created.destroy();
    return;
  }
  adapter = created;
  if (!host.value) return;
  adapter.mount(host.value);
  adapter.setState(buildState());
  adapter.onPick((p) => {
    hovered.value = p;
    emit('pick', p);
  });
}

onMounted(mountAdapter);
onBeforeUnmount(() => {
  seq += 1;
  adapter?.destroy();
  adapter = null;
});

watch(
  () => props.options,
  () => adapter?.setState(buildState()),
  { deep: true },
);
watch(kind, () => {
  void mountAdapter();
});
</script>

<template>
  <div class="gis-canvas">
    <div ref="host" class="gis-host" :style="hostStyle" />
    <div v-if="fallback" class="gis-fallback">三维不可用 · 已降级二维</div>
    <div v-if="hovered" class="gis-tip">
      <span class="dot" :class="`s-${hovered.status ?? 'idle'}`" />
      <span class="name">{{ hovered.label ?? hovered.id }}</span>
      <span v-if="hovered.value" class="val">{{ hovered.value }}</span>
    </div>
  </div>
</template>

<style scoped>
.gis-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: radial-gradient(ellipse at 50% 45%, rgba(20, 52, 90, 0.45) 0%, rgba(8, 18, 32, 0.9) 70%);
}
.gis-host {
  width: 100%;
  height: 100%;
}
.gis-host :deep(svg) {
  display: block;
}
.gis-fallback {
  position: absolute;
  top: 8px;
  right: 10px;
  padding: 2px 8px;
  font-size: 10px;
  letter-spacing: 0.5px;
  color: var(--warning, #ffb020);
  border: 1px solid rgba(255, 176, 32, 0.45);
  border-radius: 2px;
  background: rgba(255, 176, 32, 0.08);
}
.gis-tip {
  position: absolute;
  left: 12px;
  bottom: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  font-size: 11px;
  color: var(--text-color, #cfe3fa);
  background: rgba(8, 22, 42, 0.86);
  border: 1px solid rgba(90, 140, 210, 0.35);
  border-radius: 2px;
}
.gis-tip .dot { width: 6px; height: 6px; border-radius: 50%; }
.dot.s-ok { background: #2ee5a0; }
.dot.s-warn { background: #ffb020; }
.dot.s-alarm { background: #ff5a6e; }
.dot.s-offline { background: #8fa6be; }
.dot.s-idle { background: #39d6f6; }
.gis-tip .val { opacity: 0.7; }
</style>
