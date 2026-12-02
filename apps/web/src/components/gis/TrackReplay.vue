<script setup lang="ts">
/**
 * TrackReplay —— 公共轨迹回放组件
 *
 * 矿卡、农机、巡检车、人员定位走的是同一套逻辑：一条带时间序列的轨迹 + 播放器。
 * 底图/图层/测点全部交给 GisCanvas，所以二维、三维同一份数据都能放。
 *
 * options:
 *   track    { id, name, color, status, points: [{x,y,t}] }
 *   duration 回放总时长（秒，默认 40，和 t 无关，t 只用于显示时间戳）
 *   adapter  '2d' | '3d' | 'auto'
 *   layers / points / viewBox / caption  透传给 GisCanvas
 */
import { computed, onBeforeUnmount, ref, useAttrs, watch } from 'vue';
import GisCanvas from './GisCanvas.vue';
import type { GisState, GisTrackPoint } from '@/core/gis';

interface TrackOptions extends Partial<GisState> {
  adapter?: '2d' | '3d' | 'auto';
  safe?: { left?: string; right?: string; top?: string; bottom?: string };
  track?: {
    id: string;
    name?: string;
    color?: string;
    status?: 'ok' | 'warn' | 'alarm' | 'offline' | 'idle';
    points: GisTrackPoint[];
  };
  duration?: number;
}

const props = defineProps<{ title?: string; options?: TrackOptions }>();
/** 同样兼容渲染引擎的平铺下发 */
const attrs = useAttrs();
const DATA_KEYS = ['viewBox', 'layers', 'points', 'legend', 'caption', 'hint', 'adapter', 'track', 'duration', 'safe'] as const;
const opts = computed<TrackOptions>(() => {
  const out: TrackOptions = { ...(props.options ?? {}) };
  const a = attrs as Record<string, unknown>;
  for (const k of DATA_KEYS) if (a[k] !== undefined) (out as Record<string, unknown>)[k] = a[k];
  return out;
});

const progress = ref(0);
const playing = ref(false);
const speed = ref(1);
const duration = computed(() => Math.max(5, opts.value.duration ?? 40));

let raf = 0;
let last = 0;

function loop(ts: number) {
  if (!playing.value) return;
  if (!last) last = ts;
  const dt = (ts - last) / 1000;
  last = ts;
  progress.value += (dt * speed.value) / duration.value;
  if (progress.value >= 1) {
    progress.value = 1;
    playing.value = false;
    return;
  }
  raf = requestAnimationFrame(loop);
}

function play() {
  if (progress.value >= 1) progress.value = 0;
  playing.value = true;
  last = 0;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(loop);
}

function pause() {
  playing.value = false;
  cancelAnimationFrame(raf);
}

function toggle() {
  playing.value ? pause() : play();
}

function seek(ev: MouseEvent) {
  const el = ev.currentTarget as HTMLElement;
  const r = el.getBoundingClientRect();
  progress.value = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
}

onBeforeUnmount(() => cancelAnimationFrame(raf));
watch(
  () => opts.value.track?.id,
  () => {
    progress.value = 0;
    pause();
  },
);

/** 把回放进度塞回 tracks，GisCanvas 只负责画，不负责时间轴 */
const canvasOptions = computed(() => {
  const o = opts.value;
  const t = o.track;
  return {
    viewBox: o.viewBox,
    layers: o.layers ?? [],
    points: o.points ?? [],
    legend: o.legend,
    caption: o.caption ?? props.title,
    hint: o.hint,
    adapter: o.adapter,
    tracks: t ? [{ id: t.id, name: t.name, color: t.color, status: t.status, points: t.points, progress: progress.value }] : [],
  };
});

const rootStyle = computed(() => {
  const safe = opts.value.safe;
  if (!safe) return {};
  return { position: 'absolute' as const, inset: `${safe.top ?? '0'} ${safe.right ?? '0'} ${safe.bottom ?? '0'} ${safe.left ?? '0'}`, height: 'auto' };
});
const pointCount = computed(() => opts.value.track?.points.length ?? 0);
const elapsed = computed(() => `${(progress.value * duration.value).toFixed(0)}s`);
const total = computed(() => `${duration.value}s`);
</script>

<template>
  <div class="track-replay" :style="rootStyle">
    <div class="tr-body">
      <GisCanvas :title="title" :options="canvasOptions" />
    </div>

    <div class="tr-bar">
      <button class="tr-btn" :class="{ on: playing }" @click="toggle">
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
          <path v-if="!playing" d="M4 3l9 5-9 5z" fill="currentColor" />
          <path v-else d="M4 3h3v10H4zM9 3h3v10H9z" fill="currentColor" />
        </svg>
      </button>
      <div class="tr-meta">
        <span class="name">{{ opts.track?.name ?? '车辆轨迹' }}</span>
        <span class="sep">·</span>
        <span>{{ pointCount }} 点</span>
      </div>
      <div class="tr-progress" @click="seek">
        <div class="tr-fill" :style="{ width: `${progress * 100}%` }" />
        <div class="tr-knob" :style="{ left: `${progress * 100}%` }" />
      </div>
      <div class="tr-time">{{ elapsed }} / {{ total }}</div>
      <div class="tr-speed">
        <button v-for="s in [1, 2, 4]" :key="s" :class="{ on: speed === s }" @click="speed = s">{{ s }}×</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.track-replay {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.tr-body {
  flex: 1 1 auto;
  min-height: 0;
}
.tr-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border-top: 1px solid var(--sx-line, rgba(80, 130, 200, 0.28));
  background: linear-gradient(180deg, rgba(14, 32, 58, 0.6), rgba(9, 20, 36, 0.85));
}
.tr-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  color: var(--decor-color, #39d6f6);
  background: rgba(57, 214, 246, 0.09);
  border: 1px solid rgba(57, 214, 246, 0.4);
  border-radius: 2px;
  cursor: pointer;
}
.tr-btn.on {
  color: #0b1524;
  background: var(--decor-color, #39d6f6);
}
.tr-progress {
  position: relative;
  flex: 1 1 auto;
  height: 6px;
  cursor: pointer;
  background: rgba(120, 170, 220, 0.16);
  border-radius: 3px;
}
.tr-fill {
  height: 100%;
  background: linear-gradient(90deg, rgba(57, 214, 246, 0.5), var(--decor-color, #39d6f6));
  border-radius: 3px;
}
.tr-knob {
  position: absolute;
  top: 50%;
  width: 10px;
  height: 10px;
  margin-left: -5px;
  transform: translateY(-50%);
  background: var(--decor-color, #39d6f6);
  border-radius: 50%;
  box-shadow: 0 0 8px rgba(57, 214, 246, 0.8);
}
.tr-time {
  min-width: 72px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary, #8fb0d8);
}
.tr-speed {
  display: flex;
  gap: 2px;
}
.tr-speed button {
  padding: 1px 6px;
  font-size: 10px;
  color: var(--text-secondary, #8fb0d8);
  background: transparent;
  border: 1px solid transparent;
  cursor: pointer;
}
.tr-speed button.on {
  color: var(--decor-color, #39d6f6);
  border-color: rgba(57, 214, 246, 0.45);
}
.tr-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
  padding: 0 2px;
  font-size: 10.5px;
  color: var(--text-secondary, #8fb0d8);
  background: rgba(9, 20, 36, 0.85);
}
.tr-meta .name {
  color: var(--text-color, #cfe3fa);
  font-weight: 600;
}
.tr-meta .sep {
  opacity: 0.5;
}
</style>
