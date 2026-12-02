<script setup lang="ts">
/**
 * HudDecor —— 大屏自绘装饰图形（纯内联 SVG，无外部图片/网络依赖）
 *
 * 三种形态：
 *   glow —— 椭圆光晕底座（数字落地的发光台，参考真实场站大屏）
 *   arc  —— 半环刻度 + 端点射线（适合百分比/评分/达成率）
 *   grid —— 角部刻线（角落定位装饰）
 *
 * 只用 --accent 一个色相，靠"渐变填充 + 透明度"分层。必须用填充而非纯描边，
 * 否则在深蓝面板上会淡到几乎看不见。
 */
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    variant?: 'glow' | 'arc' | 'grid';
    /** 0~1，默认 0.6 */
    strength?: number;
    /** 覆盖色（默认跟随 --accent） */
    tone?: string;
    ticks?: number;
    /** arc 专用：0~1 的填充比例（按真实数值给，不给则只画刻度不填充） */
    progress?: number | null;
  }>(),
  { variant: 'glow', strength: 0.6, tone: '', ticks: 26, progress: null },
);

const uid = `hd${Math.random().toString(36).slice(2, 8)}`;
const color = computed(() => props.tone || 'var(--decor-color, var(--accent, #39d6f6))');
const op = computed(() => Math.max(0, Math.min(1, props.strength)));
const tickList = computed(() =>
  Array.from({ length: Math.max(8, props.ticks) }, (_, i) => (i / Math.max(8, props.ticks)) * Math.PI),
);

/** 半环几何：圆心 (120,78)，半径 60；0 在左、1 在右，顺时针过半环 */
const ARC = { cx: 120, cy: 78, r: 60 };
const clamped = computed(() => {
  if (props.progress === null || props.progress === undefined || Number.isNaN(props.progress)) return null;
  return Math.max(0, Math.min(1, props.progress));
});
const arcFill = computed(() => {
  const p = clamped.value;
  if (p === null || p <= 0) return null;
  const a = Math.PI - Math.PI * p;
  return {
    d: `M${ARC.cx - ARC.r} ${ARC.cy} A${ARC.r} ${ARC.r} 0 0 1 ${ARC.cx + ARC.r * Math.cos(a)} ${ARC.cy - ARC.r * Math.sin(a)}`,
    cx: ARC.cx + ARC.r * Math.cos(a),
    cy: ARC.cy - ARC.r * Math.sin(a),
  };
});
</script>

<template>
  <svg class="hud-decor" :class="`is-${variant}`" viewBox="0 0 240 140" fill="none" aria-hidden="true">
    <defs>
      <radialGradient :id="`${uid}-glow`" cx="50%" cy="50%" r="50%">
        <stop offset="0%" :stop-color="color" stop-opacity="0.5" />
        <stop offset="45%" :stop-color="color" stop-opacity="0.18" />
        <stop offset="100%" :stop-color="color" stop-opacity="0" />
      </radialGradient>
      <linearGradient :id="`${uid}-pool`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="color" stop-opacity="0.3" />
        <stop offset="100%" :stop-color="color" stop-opacity="0" />
      </linearGradient>
    </defs>

    <g v-if="variant === 'glow'" :opacity="op">
      <ellipse cx="120" cy="96" rx="118" ry="42" :fill="`url(#${uid}-glow)`" />
      <ellipse cx="120" cy="98" rx="86" ry="24" :fill="`url(#${uid}-pool)`" />
      <ellipse cx="120" cy="98" rx="58" ry="16" :stroke="color" stroke-opacity="0.42" stroke-width="1" />
      <ellipse cx="120" cy="98" rx="38" ry="10" :stroke="color" stroke-opacity="0.28" stroke-width="1" />
      <ellipse cx="120" cy="98" rx="16" ry="4.4" :fill="color" fill-opacity="0.2" />
      <ellipse cx="120" cy="97.5" rx="5" ry="1.6" :fill="color" fill-opacity="0.72" />
      <path d="M10 98h26M204 98h26" :stroke="color" stroke-opacity="0.32" stroke-width="1" />
      <path d="M10 94v8M230 94v8" :stroke="color" stroke-opacity="0.32" stroke-width="1" />
    </g>

    <g v-else-if="variant === 'arc'" :opacity="op">
      <path d="M48 78a72 72 0 0 1 144 0" :stroke="color" stroke-opacity="0.35" stroke-width="1" />
      <path d="M60 78a60 60 0 0 1 120 0" :stroke="color" stroke-opacity="0.45" stroke-width="1.6" stroke-dasharray="4 5" />
      <!-- 真实进度弧：按数值比例填充，末端带光点（参考图的"刻度弧 + 端点"） -->
      <template v-if="arcFill">
        <path :d="arcFill.d" :stroke="color" stroke-opacity="0.95" stroke-width="3.4" stroke-linecap="butt" />
        <path :d="arcFill.d" :stroke="color" stroke-opacity="0.35" stroke-width="9" />
        <circle :cx="arcFill.cx" :cy="arcFill.cy" r="4.4" :fill="color" fill-opacity="0.95" />
        <circle :cx="arcFill.cx" :cy="arcFill.cy" r="9" :fill="color" fill-opacity="0.22" />
      </template>
      <line v-for="(t, i) in tickList" :key="i"
        :x1="120 - Math.cos(t) * 82" :y1="78 - Math.sin(t) * 82"
        :x2="120 - Math.cos(t) * 74" :y2="78 - Math.sin(t) * 74"
        :stroke="color" :stroke-opacity="i % 2 ? 0.2 : 0.46" stroke-width="1" />
      <path d="M192 78h34M192 78l30 26" :stroke="color" stroke-opacity="0.45" stroke-width="1.2" />
      <circle cx="226" cy="78" r="3.4" :fill="color" fill-opacity="0.8" />
      <circle cx="222" cy="104" r="3.4" :fill="color" fill-opacity="0.55" />
      <circle cx="192" cy="78" r="2.6" :fill="color" fill-opacity="0.55" />
    </g>

    <g v-else :opacity="op">
      <path d="M10 130h44M10 130v-44" :stroke="color" stroke-opacity="0.5" stroke-width="1.2" />
      <path d="M230 130h-44M230 130v-44" :stroke="color" stroke-opacity="0.5" stroke-width="1.2" />
      <path v-for="i in 6" :key="i" :d="`M${22 + i * 33} 130v-11`" :stroke="color" stroke-opacity="0.22" stroke-width="1" />
      <circle cx="10" cy="130" r="2" :fill="color" fill-opacity="0.7" />
      <circle cx="230" cy="130" r="2" :fill="color" fill-opacity="0.7" />
    </g>
  </svg>
</template>

<style scoped>
.hud-decor { display: block; width: 100%; height: 100%; pointer-events: none; }
</style>
