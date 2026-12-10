<script setup lang="ts">
/**
 * IndustryScene —— 2D 行业平面示意（SVG，数据驱动）
 *
 * 为什么不用 3D：GisFactory3D 只能程序化生成油气场站（储罐/球罐/管线），
 * 电力、机场、港口、矿山的真实首页主视觉不是罐区，而是各自的平面/接线图：
 *  - power    变电站一次主接线图（进线—母线—主变—馈线）
 *  - airport  机场场面图（跑道—滑行道—航站楼—廊桥—机位）
 *  - port     码头平面（水域—泊位—岸桥—堆场）
 *  - mine     矿区台阶采场（台阶—运输道路—破碎站）
 *  - rail     轨道线路（主线—站台—列车—信号）
 *  - energy   新能源场站（光伏阵列—风机—升压站—储能）
 *  - generic  通用厂区/园区平面（楼群—道路—点位）
 *
 * 全部用一套渲染器 + 场景数据配置，风格统一、可换肤（读 --accent / --primary）。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { DataSource } from '@/core/data-bridge';

import { SCENES, GENERIC } from './scene-data';
import type { Scene, SNode, SArea, SBlock, SPath, SText, SHotspot, Tone } from './scene-data';


const props = defineProps<{
  industry?: string;
  options?: { industry?: string; title?: string };
  title?: string;
  /** 接口绑定：返回 { nodes:[{ name, x, y, status }] }，覆盖场景内置监测点 */
  source?: DataSource | null;
}>();

const COLORS: Record<Tone, string> = {
  ok: 'var(--success, #2ee5a0)',
  warn: 'var(--warning, #ffb020)',
  fault: 'var(--danger, #ff5a6e)',
  idle: 'var(--accent, #4fd4ff)',
};



const industry = computed(() => props.options?.industry ?? props.industry ?? 'generic');
const TONES: Tone[] = ['ok', 'warn', 'fault', 'idle'];
const scene = computed<Scene>(() => {
  const base = SCENES[industry.value] ?? GENERIC;
  const raw = props.source?.data?.value as { nodes?: Array<Record<string, unknown>>; data?: { nodes?: Array<Record<string, unknown>> } } | null;
  const list = raw?.nodes ?? raw?.data?.nodes;
  if (!Array.isArray(list) || !list.length) return base;
  const incoming = list.map((n) => ({
    x: Number(n.x ?? n.lng ?? 500),
    y: Number(n.y ?? n.lat ?? 300),
    label: String(n.name ?? n.label ?? ''),
    status: (TONES.includes(String(n.status) as Tone) ? String(n.status) : 'ok') as Tone,
    r: Number(n.r ?? 5),
  }));
  // 设计稿的节点位置不能交给后端抽象坐标覆盖：
  // 同名按状态回写，同名楼宇只染色不叠标签，未匹配的监测点才补进来。
  const blocks = (base.blocks ?? []).map((b) => {
    const hit = incoming.find((n) => n.label && n.label === b.label);
    return hit ? { ...b, status: hit.status } : b;
  });
  const nodes = (base.nodes ?? []).map((n) => {
    const hit = incoming.find((x) => x.label && x.label === n.label);
    return hit ? { ...n, status: hit.status } : n;
  });
  for (const n of incoming) {
    if (!n.label) continue;
    if (blocks.some((b) => b.label === n.label)) continue;
    if (nodes.some((x) => x.label === n.label)) continue;
    nodes.push(n);
  }
  return { ...base, blocks, nodes };
});

/** 解析 scene.vb（'0 0 w h'）：让背景、网格与刻度跟随画布尺寸 */
const vbBox = computed(() => {
  const parts = (scene.value.vb ?? '0 0 1000 600').trim().split(/\s+/).map(Number);
  return { w: parts[2] || 1000, h: parts[3] || 600 };
});

/** 容器实测尺寸：按画布比例做 contain 缩放，避免 SVG 被拉伸或被容器裁切 */
const sceneEl = ref<HTMLElement>();
const box = ref({ w: 0, h: 0 });
const frameStyle = computed(() => {
  const cw = box.value.w;
  const ch = box.value.h;
  if (!cw || !ch) return { width: '100%', height: '100%' };
  const ar = vbBox.value.w / vbBox.value.h;
  let w = cw;
  let h = cw / ar;
  if (h > ch) {
    h = ch;
    w = ch * ar;
  }
  return { width: `${w}px`, height: `${h}px` };
});

let ro: ResizeObserver | undefined;
onMounted(() => {
  if (!sceneEl.value) return;
  const sync = () => {
    const r = sceneEl.value!.getBoundingClientRect();
    box.value = { w: r.width, h: r.height };
  };
  sync();
  ro = new ResizeObserver(sync);
  ro.observe(sceneEl.value);
});
onBeforeUnmount(() => ro?.disconnect());
const caption = computed(() => props.options?.title ?? props.title ?? '');
const isForestScene = computed(() => /^forest/.test(industry.value) || ['forest', 'woodland', 'livestock'].includes(industry.value));
const isTreeScene = computed(() => isForestScene.value && !/livestock/.test(industry.value));
/** 等高线：给林区平面增加地形层次，避免只剩几块半透明色块 */
const contours = computed(() => {
  if (!isForestScene.value) return [] as string[];
  return [110, 176, 242, 316, 392, 462].map((y, i) => {
    const amp = i % 2 === 0 ? 16 : 10;
    return `M 255 ${y} C 340 ${y - amp} 430 ${y + amp} 520 ${y - 4} S 650 ${y + amp / 2} 742 ${y - 6}`;
  });
});
/** 树冠纹理：只在北山/南岭两片林区铺点，避免落到牧场和水域 */
const treePoints = computed(() => {
  if (!isTreeScene.value) return [] as Array<{ x: number; y: number; s: number }>;
  const pts: Array<{ x: number; y: number; s: number }> = [];
  const add = (x0: number, x1: number, y0: number, y1: number, cols: number, rows: number) => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = x0 + (x1 - x0) * (c + 0.5) / cols + (r % 2 ? 9 : 0);
        const y = y0 + (y1 - y0) * (r + 0.5) / rows;
        pts.push({ x, y, s: 4 + ((r * 3 + c) % 3) });
      }
    }
  };
  add(262, 418, 96, 244, 6, 4);
  add(500, 700, 96, 238, 7, 4);
  if (/forest-(fire|patrol|ecology|video)/.test(industry.value)) add(275, 380, 340, 458, 4, 3);
  return pts;
});

/** 场景文字随画布宽度补偿：1000 宽的图放进 ~760px 中区时，11 号字只剩 8px，必须放大 */
const textScale = computed(() => Math.max(1.2, Math.min(2.0, 1000 / Math.max(1, vbBox.value.w) * 1.65)));

/** 区域名标注：优先 labelAt；否则取路径包围盒中心，并夹到左右浮层之间的可视安全区 */
function areaLabelPos(a: SArea) {
  if (a.labelAt) return a.labelAt;
  const d = a.d;
  const nums = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    minX = Math.min(minX, nums[i]); maxX = Math.max(maxX, nums[i]);
    minY = Math.min(minY, nums[i + 1]); maxY = Math.max(maxY, nums[i + 1]);
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2 + 4;
  // 林牧页左右有浮层，区域名夹在可视带内；园区/燃气等全幅页面按真实包围盒放
  if (isForestScene.value) {
    return { x: Math.min(715, Math.max(285, cx)), y: Math.min(470, Math.max(80, cy)) };
  }
  return { x: cx, y: cy };
}

/* ---------- 热点弹窗：图上点位可点，弹出实时画面 / 参数 / 处置动作 ---------- */
const activeHot = ref<SHotspot | null>(null);
const hotCount = computed(() => scene.value.hotspots?.length ?? 0);
const HOT_COLOR: Record<Tone, string> = { ok: '#4fd4ff', warn: '#ffb020', fault: '#ff5a6e', idle: '#7ea6c8' };
const HOT_LABEL: Record<string, string> = { camera: '视频通道', station: '场站', valve: '阀室', work: '施工作业', alarm: '监测告警' };
/** 10×10 单位框内的点位符号：相机 / 阀门 / 施工 / 告警 / 站房 */
function hotGlyph(kind?: string): string {
  switch (kind) {
    case 'camera': return 'M 1 3.2 L 6 3.2 L 8.6 1.8 L 8.6 8.2 L 6 6.8 L 1 6.8 Z';
    case 'valve': return 'M 1 2.2 L 4.6 5 L 1 7.8 Z M 9 2.2 L 5.4 5 L 9 7.8 Z';
    case 'work': return 'M 5 1.4 L 9.2 8.8 L 0.8 8.8 Z';
    case 'alarm': return 'M 5 1.4 L 9.2 8.8 L 0.8 8.8 Z';
    default: return 'M 2.2 2.2 H 7.8 V 7.8 H 2.2 Z';
  }
}
function openHot(h: SHotspot) {
  activeHot.value = activeHot.value?.title === h.title ? null : h;
}
/** 画布（.scene）内 scene-frame 的实际像素位置：弹窗以像素定位，避免百分比落到外层容器 */
const frameBox = computed(() => {
  const fw = parseFloat(String(frameStyle.value.width)) || 0;
  const fh = parseFloat(String(frameStyle.value.height)) || 0;
  const sw = box.value.w;
  const sh = box.value.h;
  return { fw, fh, ox: fw && sw ? Math.max(0, (sw - fw) / 2) : 0, oy: fh && sh ? Math.max(0, (sh - fh) / 2) : 0 };
});
const POP_W = 306;
const popFlip = computed(() => {
  const h = activeHot.value;
  if (!h) return false;
  const fb = frameBox.value;
  const left = fb.ox + (h.x / vbBox.value.w) * fb.fw;
  return fb.fw > 0 && left + 14 + POP_W > fb.ox + fb.fw - 8;
});
const popStyle = computed(() => {
  const h = activeHot.value;
  if (!h) return {} as Record<string, string>;
  const W = vbBox.value.w;
  const H = vbBox.value.h;
  const fb = frameBox.value;
  const left = fb.ox + (h.x / W) * fb.fw;
  const top = fb.oy + Math.min(0.74, Math.max(0.26, h.y / H)) * fb.fh;
  return {
    left: `${left}px`,
    top: `${top}px`,
    transform: popFlip.value ? 'translate(calc(-100% - 14px), -50%)' : 'translate(14px, -50%)',
  };
});

const AREA_FILL: Record<string, string> = {
  water: 'rgba(40, 120, 190, 0.26)',
  yard: 'rgba(79, 160, 255, 0.08)',
  field: 'rgba(79, 160, 255, 0.06)',
  pit: 'rgba(84, 122, 172, 0.20)',
  apron: 'rgba(104, 146, 196, 0.11)',
  green: 'rgba(46, 229, 160, 0.10)',
  forest: 'rgba(46, 229, 160, 0.19)',
  pasture: 'rgba(245, 196, 81, 0.14)',
};
</script>

<template>
  <div ref="sceneEl" class="scene">
    <div class="scene-frame" :style="frameStyle">
      <svg width="100%" height="100%" :viewBox="scene.vb ?? '0 0 1000 600'" preserveAspectRatio="xMidYMid meet">
      <defs>
        <radialGradient id="scene-bg" cx="50%" cy="45%" r="72%">
          <stop offset="0%" stop-color="rgba(18, 46, 82, 0.55)" />
          <stop offset="100%" stop-color="rgba(4, 12, 24, 0.9)" />
        </radialGradient>
        <pattern id="scene-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(79, 160, 255, 0.07)" stroke-width="1" />
        </pattern>
        <filter id="scene-glow" filterUnits="userSpaceOnUse" x="-60" y="-60" :width="vbBox.w + 120" :height="vbBox.h + 120">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <marker id="scene-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3.4" markerHeight="3.4" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--accent, #4fd4ff)" opacity="0.9" />
        </marker>
      </defs>

      <rect x="0" y="0" :width="vbBox.w" :height="vbBox.h" fill="url(#scene-bg)" />
      <rect x="0" y="0" :width="vbBox.w" :height="vbBox.h" fill="url(#scene-grid)" />
      <!-- 坐标刻度：上/左边缘的短刻度，给平面图一层"工程图纸/地图"的底子 -->
      <g stroke="rgba(96, 170, 240, 0.22)" stroke-width="1">
        <line v-for="i in 9" :key="'tx' + i" :x1="vbBox.w * i / 10" y1="16" :x2="vbBox.w * i / 10" y2="28" />
        <line v-for="i in 5" :key="'ty' + i" x1="16" :y1="vbBox.h * i / 6" x2="28" :y2="vbBox.h * i / 6" />
      </g>
      <!-- 四角取景框：工业大屏常见的取景角标 -->
      <g fill="none" stroke="rgba(79, 212, 255, 0.35)" stroke-width="1.5">
        <path d="M 18 40 L 18 18 L 40 18" /><path d="M 960 18 L 982 18 L 982 40" />
        <path :d="`M 18 ${vbBox.h - 40} L 18 ${vbBox.h - 18} L 40 ${vbBox.h - 18}`" />
        <path :d="`M 960 ${vbBox.h - 18} L 982 ${vbBox.h - 18} L 982 ${vbBox.h - 40}`" />
      </g>

      <!-- 区域 -->
      <path
        v-for="(a, i) in scene.areas"
        :key="'a' + i"
        :d="a.d"
        :fill="AREA_FILL[a.tone ?? 'yard']"
        fill-rule="evenodd"
        stroke="rgba(96, 170, 240, 0.38)"
        stroke-width="1"
      />

      <!-- 地形等高线与林冠纹理 -->
      <g v-if="isForestScene" fill="none" stroke="rgba(96, 170, 240, 0.18)" stroke-width="1">
        <path v-for="(c, i) in contours" :key="'c' + i" :d="c" />
      </g>
      <g v-if="isTreeScene" stroke="rgba(46, 229, 160, 0.32)" stroke-width="1" fill="rgba(46, 229, 160, 0.16)">
        <path
          v-for="(t, i) in treePoints"
          :key="'t' + i"
          :d="`M ${t.x} ${t.y - t.s} L ${t.x + t.s * 0.8} ${t.y + t.s * 0.7} L ${t.x - t.s * 0.8} ${t.y + t.s * 0.7} Z`"
        />
      </g>

      <!-- 区域名称 -->
      <text
        v-for="(a, i) in scene.areas"
        v-show="a.label"
        :key="'al' + i"
        :x="areaLabelPos(a).x"
        :y="areaLabelPos(a).y"
        text-anchor="middle"
        :font-size="11 * textScale"
        fill="rgba(196, 220, 244, 0.9)"
        letter-spacing="0.5"
      >{{ a.label }}</text>

      <!-- 道路 / 轨道 / 流动线 -->
      <g v-for="(p, i) in scene.paths" :key="'p' + i">
      <path
        :d="p.d"
        fill="none"
        :stroke="p.tone === 'flow' ? 'var(--accent, #4fd4ff)' : p.tone === 'track' ? 'rgba(160, 190, 225, 0.55)' : p.tone === 'route' ? 'rgba(140, 178, 232, 0.40)' : 'rgba(120, 160, 220, 0.28)'"
        :stroke-width="p.tone === 'flow' ? 2 : p.tone === 'track' ? 3 : p.tone === 'route' ? 8 : 2"
        :stroke-dasharray="p.dashed ? '6 6' : undefined"
        :filter="p.tone === 'flow' ? 'url(#scene-glow)' : undefined"
        stroke-linecap="round"
        :marker-end="p.tone === 'flow' ? 'url(#scene-arrow)' : undefined"
        :class="{ 'scene-flow': p.tone === 'flow' }"
      />
      <text
        v-if="p.label && p.labelAt"
        :x="p.labelAt.x"
        :y="p.labelAt.y"
        text-anchor="middle"
        :font-size="10 * textScale"
        fill="#8fcdf5"
        class="scene-path-label"
      >{{ p.label }}</text>
      </g>

      <!-- 指北针与比例尺 -->
      <g v-if="isForestScene" transform="translate(690, 452)" stroke="rgba(96, 170, 240, 0.5)" fill="none">
        <circle r="16" fill="rgba(4, 14, 30, 0.6)" />
        <path d="M 0 -12 L 4.5 5 L 0 2 L -4.5 5 Z" fill="rgba(79, 212, 255, 0.85)" stroke="none" />
        <text x="0" y="-20" text-anchor="middle" font-size="9" fill="rgba(160, 200, 235, 0.9)" stroke="none">N</text>
      </g>
      <g v-if="isForestScene" transform="translate(286, 464)" stroke="rgba(160, 200, 235, 0.55)" fill="none">
        <line x1="0" y1="0" x2="76" y2="0" stroke-width="1" />
        <line x1="0" y1="-3" x2="0" y2="3" /><line x1="76" y1="-3" x2="76" y2="3" />
        <text x="0" y="12" font-size="9" fill="rgba(160, 200, 235, 0.75)" stroke="none">0</text>
        <text x="76" y="12" text-anchor="end" font-size="9" fill="rgba(160, 200, 235, 0.75)" stroke="none">500m</text>
      </g>

      <!-- 建筑 / 跑道 / 母线 / 变压器 / 车厢 -->
      <g v-for="(b, i) in scene.blocks" :key="'b' + i">
        <!-- 2.5D 楼宇：底面投影 + 前后墙面 + 顶面；hgt 真正决定拉伸高度 -->
        <template v-if="b.hgt">
          <polygon
            :points="`${b.x},${b.y + b.h} ${b.x + b.w},${b.y + b.h} ${b.x + b.w + 8},${b.y + b.h - 8} ${b.x + 8},${b.y + b.h - 8}`"
            fill="rgba(4, 12, 26, 0.55)"
          />
          <polygon
            :points="`${b.x + b.w},${b.y} ${b.x + b.w},${b.y + b.h} ${b.x + b.w + 8},${b.y + b.h - 8 - b.hgt} ${b.x + b.w + 8},${b.y - 8 - b.hgt}`"
            fill="rgba(38, 88, 146, 0.72)"
          />
          <polygon
            :points="`${b.x},${b.y + b.h} ${b.x + b.w},${b.y + b.h} ${b.x + b.w + 8},${b.y + b.h - 8 - b.hgt} ${b.x + 8},${b.y + b.h - 8 - b.hgt}`"
            fill="rgba(24, 60, 106, 0.82)"
          />
          <rect
            :x="b.x + 8"
            :y="b.y - b.hgt - 8"
            :width="b.w"
            :height="b.h"
            rx="3"
            :fill="b.status === 'warn' ? 'rgba(226, 154, 40, 0.62)' : b.status === 'fault' ? 'rgba(210, 66, 84, 0.60)' : 'rgba(72, 146, 210, 0.58)'"
            :stroke="b.status === 'warn' ? 'rgba(255, 196, 92, 0.95)' : b.status === 'fault' ? 'rgba(255, 120, 138, 0.95)' : 'rgba(150, 218, 255, 0.85)'"
            stroke-width="1.2"
          />
          <!-- 顶面设备/窗带，让楼宇不是纯色块 -->
          <line
            :x1="b.x + 16"
            :y1="b.y - b.hgt - 8 + 14"
            :x2="b.x + b.w - 4"
            :y2="b.y - b.hgt - 8 + 14"
            stroke="rgba(177, 224, 255, 0.30)"
            stroke-width="1"
          />
          <text
            v-if="b.label"
            :x="b.x + 8 + b.w / 2"
            :y="b.y - b.hgt - 8 + b.h / 2"
            text-anchor="middle"
            dominant-baseline="middle"
            fill="#eaf6ff"
            :font-size="11 * textScale"
            font-weight="600"
          >{{ b.label }}</text>
        </template>
        <rect
          v-else
          :x="b.x"
          :y="b.y"
          :width="b.w"
          :height="b.h"
          :rx="b.kind === 'runway' ? 2 : b.kind === 'bus' ? 0 : 6"
          :fill="
            b.kind === 'runway'
              ? 'rgba(26, 36, 56, 0.92)'
              : b.kind === 'bus'
                ? 'var(--primary, #2f7dff)'
                : b.kind === 'tank'
                  ? 'rgba(79, 160, 255, 0.14)'
                  : b.kind === 'gate'
                    ? 'rgba(255, 176, 32, 0.16)'
                    : 'rgba(79, 160, 255, 0.17)'
          "
          :stroke="
            b.kind === 'runway'
              ? 'rgba(160, 190, 225, 0.35)'
              : b.status === 'warn'
                ? 'rgba(255, 176, 32, 0.8)'
                : b.status === 'fault'
                  ? 'rgba(255, 90, 110, 0.85)'
                  : b.kind === 'bus'
                    ? 'var(--primary, #2f7dff)'
                    : 'rgba(104, 186, 255, 0.55)'
          "
          stroke-width="1"
        />
        <!-- 跑道中线 -->
        <line
          v-if="b.kind === 'runway'"
          :x1="b.x + 12"
          :y1="b.y + b.h / 2"
          :x2="b.x + b.w - 12"
          :y2="b.y + b.h / 2"
          stroke="rgba(230, 240, 255, 0.55)"
          stroke-width="1.5"
          stroke-dasharray="18 14"
        />
        <!-- 主变散热片 -->
        <template v-if="b.kind === 'tank'">
          <line
            v-for="n in 4"
            :key="'f' + n"
            :x1="b.x + 10 + n * 16"
            :y1="b.y + b.h - 14"
            :x2="b.x + 10 + n * 16"
            :y2="b.y + b.h - 2"
            stroke="rgba(79, 160, 255, 0.35)"
            stroke-width="1"
          />
        </template>
        <text
          v-if="b.label && !b.hgt"
          :x="b.kind === 'bus' ? b.x + b.w : b.kind === 'tank' ? b.x + b.w + 8 : b.kind === 'runway' ? b.x + 12 : b.x + b.w / 2"
          :y="b.kind === 'bus' ? b.y - 8 : b.kind === 'gate' ? b.y - 8 : b.kind === 'tank' ? b.y + b.h / 2 : b.kind === 'runway' ? b.y - 6 : b.y + b.h / 2"
          :text-anchor="b.kind === 'bus' ? 'end' : b.kind === 'tank' || b.kind === 'runway' ? 'start' : 'middle'"
          :dx="b.kind === 'bus' ? 0 : b.kind === 'tank' ? 0 : 0"
          fill="#b9cde5"
          :font-size="11 * textScale"
          dominant-baseline="middle"
        >{{ b.label }}</text>
      </g>

      <!-- 点位 -->
      <g v-for="(n, i) in scene.nodes" :key="'n' + i">
        <circle :cx="n.x" :cy="n.y" :r="(n.r ?? 5) + 5" :fill="COLORS[n.status ?? 'idle']" opacity="0.16" />
        <circle
          :cx="n.x"
          :cy="n.y"
          :r="n.r ?? 5"
          :fill="COLORS[n.status ?? 'idle']"
          stroke="rgba(255, 255, 255, 0.35)"
          stroke-width="1"
          filter="url(#scene-glow)"
        />
        <text
          v-if="n.label"
          :x="n.x + 9"
          :y="n.y - 8"
          fill="#a9c0d8"
          :font-size="10 * textScale"
        >{{ n.label }}</text>
      </g>

      <!-- 可点击热点：门站 / 阀室 / 摄像头 / 施工点（点开弹窗调阅视频与参数） -->
      <g v-for="(h, i) in scene.hotspots" :key="'h' + i" class="scene-hot" @click.stop="openHot(h)">
        <rect :x="h.x - 16" :y="h.y - 16" width="32" height="32" fill="transparent" />
        <circle :cx="h.x" :cy="h.y" r="13" :fill="HOT_COLOR[h.status ?? 'ok']" opacity="0.16" class="hot-pulse" />
        <circle
          :cx="h.x"
          :cy="h.y"
          r="9"
          :fill="HOT_COLOR[h.status ?? 'ok']"
          fill-opacity="0.92"
          stroke="#04101e"
          stroke-width="1.2"
        />
        <path :d="hotGlyph(h.kind)" :transform="`translate(${h.x - 5}, ${h.y - 5})`" fill="#04121f" opacity="0.88" />
      </g>

      <!-- 文字 -->
      <text
        v-for="(t, i) in scene.texts"
        :key="'t' + i"
        :x="t.x"
        :y="t.y"
        :text-anchor="t.anchor ?? 'start'"
        :fill="t.tone === 'value' ? 'var(--accent, #4fd4ff)' : t.tone === 'hint' ? '#7e94ad' : '#cfe3f7'"
        :font-size="(t.size ?? 11) * textScale"
        :font-weight="t.tone === 'label' ? 600 : 400"
      >{{ t.text }}</text>

      <!-- 图面装饰：随画布尺寸定位（指北针 / 比例尺 / 图例 / 说明） -->
      <g class="scene-chrome" stroke-width="1">
      <g :transform="`translate(${vbBox.w - 22}, ${vbBox.h * 0.055})`">
        <circle cx="0" cy="-34" r="15" fill="none" stroke="rgba(96, 170, 240, 0.28)" />
        <path d="M 0 -48 L 4.5 -32 L 0 -36.5 L -4.5 -32 Z" fill="rgba(126, 212, 255, 0.75)" />
        <text x="0" y="-52" text-anchor="middle" font-size="9" fill="#8fb0d8">N</text>
      </g>

      </g>
      </svg>
    </div>

    <!-- 点位弹窗：实时画面 + 关键参数 + 处置动作（点击图上门站/阀室/摄像头触发） -->
    <div v-if="activeHot" class="hot-pop" :class="{ 'is-left': popFlip }" :style="popStyle" @click.stop>
      <div class="hp-head">
        <span class="hp-kind">{{ HOT_LABEL[activeHot.kind ?? 'station'] }}</span>
        <span class="hp-title">{{ activeHot.title }}</span>
        <button class="hp-close" @click="activeHot = null">×</button>
      </div>
      <div v-if="activeHot.channel" class="hp-video">
        <span class="hp-scan" />
        <span class="hp-live"><i />LIVE</span>
        <span class="hp-ch">{{ activeHot.channel }}</span>
        <span class="hp-play">▶</span>
        <span class="hp-res">1080P · HLS</span>
      </div>
      <div v-if="activeHot.rows?.length" class="hp-rows">
        <div v-for="(r, i) in activeHot.rows" :key="i" class="hp-row">
          <span class="hp-k">{{ r[0] }}</span>
          <span class="hp-v">{{ r[1] }}</span>
        </div>
      </div>
      <div v-if="activeHot.note" class="hp-note">{{ activeHot.note }}</div>
      <div class="hp-acts">
        <span class="hp-act">详情</span>
        <span class="hp-act">调阅回放</span>
        <span class="hp-act is-primary">派工单</span>
      </div>
    </div>
    <div v-if="hotCount" class="hot-hint">点击图上点位可调阅实时视频 / 参数</div>
  </div>
</template>

<style scoped>
.scene { position: relative; width: 100%; height: 100%; overflow: hidden; display: flex; align-items: center; justify-content: center; }
 .scene-frame { position: relative; }
.scene-frame svg { display: block; width: 100%; height: 100%; }
.scene-flow { stroke-dasharray: 7 7; animation: scene-flow-dash 1.2s linear infinite; }
@keyframes scene-flow-dash { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -28; } }
.scene-path-label { paint-order: stroke; stroke: rgba(3, 12, 24, 0.9); stroke-width: 3px; letter-spacing: 0.4px; }
.scene-hot { cursor: pointer; }
.scene-hot:hover circle { stroke-width: 2; }
.hot-pulse { animation: hot-pulse 2.4s ease-out infinite; transform-box: fill-box; transform-origin: center; }
@keyframes hot-pulse { 0% { opacity: 0.30; r: 9; } 70% { opacity: 0.04; r: 16; } 100% { opacity: 0; r: 18; } }
.hot-hint { position: absolute; right: 12px; bottom: 6px; font-size: 11px; letter-spacing: 0.4px; color: rgba(150, 200, 240, 0.6); pointer-events: none; }
.hot-pop {
  position: absolute;
  z-index: 6;
  width: 306px;
  max-width: 64%;
  padding: 10px 12px 12px;
  border-radius: 8px;
  border: 1px solid rgba(96, 186, 255, 0.45);
  background: linear-gradient(180deg, rgba(9, 28, 52, 0.97), rgba(6, 18, 34, 0.98));
  box-shadow: 0 12px 32px rgba(0, 8, 20, 0.55), inset 0 0 24px rgba(60, 150, 235, 0.12);
  color: #d6e8fb;
  pointer-events: auto;
}
.hot-pop::before {
  content: '';
  position: absolute;
  left: -7px;
  top: 50%;
  width: 10px;
  height: 10px;
  transform: translateY(-50%) rotate(45deg);
  background: rgba(9, 28, 52, 0.97);
  border-left: 1px solid rgba(96, 186, 255, 0.45);
  border-bottom: 1px solid rgba(96, 186, 255, 0.45);
}
.hot-pop.is-left::before { left: auto; right: -6px; border-left: none; border-bottom: none; border-right: 1px solid rgba(96, 186, 255, 0.45); border-top: 1px solid rgba(96, 186, 255, 0.45); }
.hp-head { display: flex; align-items: center; gap: 8px; }
.hp-kind { flex: none; font-size: 10px; letter-spacing: 0.5px; padding: 2px 6px; border-radius: 3px; color: #9fe0ff; border: 1px solid rgba(96, 186, 255, 0.45); background: rgba(40, 120, 200, 0.18); }
.hp-title { flex: 1; min-width: 0; font-size: 13px; font-weight: 600; color: #eaf6ff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hp-close { flex: none; width: 18px; height: 18px; line-height: 16px; text-align: center; border: none; border-radius: 3px; background: transparent; color: #8fb6da; font-size: 16px; cursor: pointer; }
.hp-close:hover { background: rgba(90, 160, 230, 0.2); color: #eaf6ff; }
.hp-video { position: relative; margin-top: 9px; height: 104px; border-radius: 4px; overflow: hidden; border: 1px solid rgba(90, 160, 230, 0.3); background: radial-gradient(120% 90% at 50% 30%, rgba(38, 84, 128, 0.9), rgba(4, 14, 26, 0.98)); }
.hp-video::after { content: ''; position: absolute; inset: 0; background: repeating-linear-gradient(180deg, rgba(150, 210, 255, 0.06) 0 1px, transparent 1px 3px); }
.hp-scan { position: absolute; left: 0; right: 0; height: 26px; background: linear-gradient(180deg, rgba(120, 210, 255, 0), rgba(120, 210, 255, 0.18)); animation: hp-scan 3.4s linear infinite; }
@keyframes hp-scan { 0% { top: -26px; } 100% { top: 104px; } }
.hp-live { position: absolute; left: 8px; top: 7px; display: inline-flex; align-items: center; gap: 4px; font-size: 10px; letter-spacing: 0.6px; color: #ffdfe4; }
.hp-live i { width: 6px; height: 6px; border-radius: 50%; background: #ff5a6e; box-shadow: 0 0 6px #ff5a6e; animation: hp-blink 1.4s ease-in-out infinite; }
@keyframes hp-blink { 50% { opacity: 0.35; } }
.hp-ch { position: absolute; right: 8px; top: 7px; font-size: 10px; color: rgba(190, 222, 250, 0.8); }
.hp-play { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 34px; height: 34px; line-height: 34px; text-align: center; font-size: 13px; color: #cfeaff; border-radius: 50%; border: 1px solid rgba(150, 215, 255, 0.55); background: rgba(8, 30, 52, 0.55); }
.hp-res { position: absolute; right: 8px; bottom: 6px; font-size: 9px; color: rgba(150, 190, 225, 0.65); }
.hp-rows { margin-top: 8px; display: flex; flex-direction: column; gap: 5px; }
.hp-row { display: flex; justify-content: space-between; gap: 10px; font-size: 11.5px; border-bottom: 1px dashed rgba(96, 160, 220, 0.14); padding-bottom: 4px; }
.hp-k { flex: none; color: #8ba9c6; }
.hp-v { color: #d9ecff; text-align: right; }
.hp-note { margin-top: 7px; font-size: 11px; line-height: 1.5; color: #ffc98a; }
.hp-acts { display: flex; gap: 6px; margin-top: 9px; }
.hp-act { flex: 1; text-align: center; font-size: 11px; padding: 4px 0; border-radius: 3px; border: 1px solid rgba(96, 186, 255, 0.38); color: #b7d8f5; cursor: pointer; }
.hp-act:hover { background: rgba(60, 140, 220, 0.22); color: #eaf6ff; }
.hp-act.is-primary { border-color: rgba(90, 200, 255, 0.8); background: rgba(38, 130, 210, 0.35); color: #ffffff; }

</style>
