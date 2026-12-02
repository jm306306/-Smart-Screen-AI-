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

type Tone = 'ok' | 'warn' | 'fault' | 'idle';
interface SNode { x: number; y: number; label?: string; status?: Tone; r?: number }
interface SArea { d: string; label?: string; tone?: 'water' | 'yard' | 'field' | 'pit' | 'apron' | 'green' | 'forest' | 'pasture' }
interface SBlock { x: number; y: number; w: number; h: number; label?: string; kind?: 'bld' | 'runway' | 'bus' | 'tank' | 'cab' | 'platform' | 'gate'; status?: Tone }
interface SPath { d: string; label?: string; dashed?: boolean; tone?: 'road' | 'flow' | 'track' | 'align' }
interface SText { x: number; y: number; text: string; size?: number; tone?: 'label' | 'hint' | 'value'; anchor?: 'start' | 'middle' | 'end' }
interface Scene {
  /** 自定义画布（默认 0 0 1000 600）；竖向区域用 0 0 1000 1250 之类避免拉伸 */
  vb?: string;
  areas?: SArea[];
  blocks?: SBlock[];
  paths?: SPath[];
  nodes?: SNode[];
  texts?: SText[];
}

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

/* ---------- 机场：跑道 / 滑行道 / 航站楼 / 廊桥 / 机位 ---------- */
const AIRPORT: Scene = {
  areas: [
    { d: 'M 40 40 L 960 40 L 960 540 L 40 540 Z', tone: 'apron' },
    { d: 'M 300 236 L 700 236 L 700 460 L 300 460 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 60, y: 66, w: 880, h: 44, kind: 'runway', label: '18L / 36R' },
    { x: 60, y: 490, w: 880, h: 44, kind: 'runway', label: '18R / 36L' },
    { x: 330, y: 250, w: 340, h: 62, kind: 'bld', label: 'T2 航站楼' },
    { x: 344, y: 312, w: 112, h: 76, kind: 'bld', label: 'A 指廊' },
    { x: 544, y: 312, w: 112, h: 76, kind: 'bld', label: 'B 指廊' },
    { x: 430, y: 424, w: 140, h: 40, kind: 'bld', label: '卫星厅 C' },
    { x: 760, y: 320, w: 130, h: 70, kind: 'bld', label: '货运区' },
    { x: 214, y: 208, w: 40, h: 24, kind: 'bld', label: '塔台' },
  ],
  paths: [
    { d: 'M 60 150 L 940 150', tone: 'align', dashed: true },
    { d: 'M 60 452 L 940 452', tone: 'align', dashed: true },
    { d: 'M 128 110 L 128 190', tone: 'road' },
    { d: 'M 860 110 L 860 190', tone: 'road' },
    { d: 'M 128 470 L 128 520', tone: 'road' },
    { d: 'M 860 470 L 860 520', tone: 'road' },
    { d: 'M 400 388 L 400 430', tone: 'road' },
    { d: 'M 453 388 L 453 430', tone: 'road' },
    { d: 'M 500 388 L 500 430', tone: 'road' },
    { d: 'M 547 388 L 547 430', tone: 'road' },
    { d: 'M 594 388 L 594 430', tone: 'road' },
  ],
  nodes: [
    { x: 234, y: 220, status: 'ok' },
    { x: 200, y: 210, label: 'A1', status: 'ok' },
    { x: 268, y: 210, label: 'A2', status: 'ok' },
    { x: 700, y: 210, label: 'C1', status: 'ok' },
    { x: 768, y: 210, label: 'C2', status: 'warn' },
    { x: 372, y: 400, label: 'A3', status: 'ok' },
    { x: 428, y: 400, label: 'A4', status: 'warn' },
    { x: 484, y: 400, label: 'B1', status: 'ok' },
    { x: 540, y: 400, label: 'B2', status: 'ok' },
    { x: 596, y: 400, label: 'B3', status: 'idle' },
    { x: 216, y: 300, label: '远机位', status: 'idle' },
    { x: 800, y: 420, label: '货运机位', status: 'ok' },
  ],
  texts: [
    { x: 60, y: 462, text: '18R / 36L · 4F', size: 10, tone: 'hint' },
    { x: 60, y: 128, text: '18L / 36R · 4E', size: 10, tone: 'hint' },
    { x: 764, y: 404, text: '货站 / 集装板', size: 10, tone: 'hint' },
    { x: 900, y: 26, text: '场面运行态势', size: 12, tone: 'label', anchor: 'end' },
  ],
};

/* ---------- 电力：变电站一次主接线 ---------- */
const POWER: Scene = {
  blocks: [
    { x: 140, y: 120, w: 700, h: 5, kind: 'bus', label: '110kV I 段母线' },
    { x: 140, y: 190, w: 700, h: 5, kind: 'bus', label: '110kV II 段母线' },
    { x: 140, y: 400, w: 700, h: 5, kind: 'bus', label: '10kV 母线' },
    { x: 300, y: 244, w: 80, h: 100, kind: 'tank', label: '1# 主变' },
    { x: 560, y: 244, w: 80, h: 100, kind: 'tank', label: '2# 主变' },
  ],
  paths: [
    { d: 'M 250 40 L 250 120', tone: 'flow' },
    { d: 'M 330 40 L 330 120', tone: 'flow' },
    { d: 'M 340 125 L 340 244', tone: 'flow' },
    { d: 'M 600 125 L 600 244', tone: 'flow' },
    { d: 'M 340 344 L 340 400', tone: 'flow' },
    { d: 'M 600 344 L 600 400', tone: 'flow' },
    { d: 'M 190 405 L 190 470', tone: 'flow' },
    { d: 'M 258 405 L 258 470', tone: 'flow' },
    { d: 'M 326 405 L 326 470', tone: 'flow' },
    { d: 'M 394 405 L 394 470', tone: 'flow' },
    { d: 'M 526 405 L 526 470', tone: 'flow' },
    { d: 'M 594 405 L 594 470', tone: 'flow' },
    { d: 'M 662 405 L 662 470', tone: 'flow' },
    { d: 'M 730 405 L 730 470', tone: 'flow' },
  ],
  nodes: [
    { x: 250, y: 84, status: 'ok' },
    { x: 330, y: 84, status: 'ok' },
    { x: 340, y: 158, status: 'ok' },
    { x: 600, y: 158, status: 'warn' },
    { x: 340, y: 232, status: 'ok' },
    { x: 600, y: 232, status: 'ok' },
    { x: 190, y: 482, status: 'ok' },
    { x: 258, y: 482, status: 'ok' },
    { x: 326, y: 482, status: 'warn' },
    { x: 394, y: 482, status: 'ok' },
    { x: 526, y: 482, status: 'ok' },
    { x: 594, y: 482, status: 'ok' },
    { x: 662, y: 482, status: 'ok' },
    { x: 730, y: 482, status: 'fault' },
  ],
  texts: [
    { x: 246, y: 34, text: '110kV 进线 I 回', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 334, y: 34, text: 'II 回', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 308, y: 366, text: '负载 86% · 62.4MVA', size: 10, tone: 'value' },
    { x: 568, y: 366, text: '负载 78% · 56.8MVA', size: 10, tone: 'value' },
    { x: 700, y: 96, text: '110kV', size: 10, tone: 'hint' },
    { x: 700, y: 376, text: '10kV', size: 10, tone: 'hint' },
    { x: 190, y: 508, text: 'F1', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 258, y: 508, text: 'F2', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 326, y: 508, text: 'F3', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 394, y: 508, text: 'F4', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 526, y: 508, text: 'F5', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 594, y: 508, text: 'F6', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 662, y: 508, text: 'F7', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 730, y: 508, text: 'F8', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 900, y: 26, text: '一次主接线 · 实时潮流', size: 12, tone: 'label', anchor: 'end' },
  ],
};

/* ---------- 港口：水域 / 泊位 / 岸桥 / 堆场 ---------- */
const PORT: Scene = {
  areas: [
    { d: 'M 40 40 L 300 40 L 300 540 L 40 540 Z', tone: 'water' },
    { d: 'M 330 150 L 960 150 L 960 540 L 330 540 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 290, y: 60, w: 14, h: 460, kind: 'platform' },
    { x: 352, y: 228, w: 120, h: 24, kind: 'gate', label: 'STS 1' },
    { x: 352, y: 330, w: 120, h: 24, kind: 'gate', label: 'STS 2' },
    { x: 352, y: 432, w: 120, h: 24, kind: 'gate', label: 'STS 3' },
    { x: 500, y: 170, w: 200, h: 62, kind: 'bld', label: '箱区 A' },
    { x: 720, y: 170, w: 200, h: 62, kind: 'bld', label: '箱区 B' },
    { x: 500, y: 250, w: 200, h: 62, kind: 'bld', label: '箱区 C' },
    { x: 720, y: 250, w: 200, h: 62, kind: 'bld', label: '箱区 D' },
    { x: 500, y: 456, w: 190, h: 54, kind: 'bld', label: '闸口 / 查验' },
    { x: 730, y: 456, w: 190, h: 54, kind: 'cab', label: '调度中心' },
  ],
  paths: [
    { d: 'M 80 120 L 250 120', tone: 'align', dashed: true },
    { d: 'M 80 260 L 250 260', tone: 'align', dashed: true },
    { d: 'M 80 400 L 250 400', tone: 'align', dashed: true },
    { d: 'M 60 210 L 260 210', tone: 'road' },
    { d: 'M 60 340 L 260 340', tone: 'road' },
    { d: 'M 460 232 L 500 232', tone: 'flow' },
    { d: 'M 460 342 L 500 342', tone: 'flow' },
    { d: 'M 920 232 L 950 232', tone: 'flow' },
    { d: 'M 400 500 L 950 500', tone: 'road' },
  ],
  nodes: [
    { x: 300, y: 120, label: 'B1 在泊', status: 'ok' },
    { x: 300, y: 260, label: 'B2 装卸', status: 'warn' },
    { x: 300, y: 400, label: 'B3 空闲', status: 'idle' },
    { x: 600, y: 165, label: '', status: 'ok' },
    { x: 820, y: 165, label: '', status: 'ok' },
    { x: 600, y: 245, label: '', status: 'ok' },
    { x: 820, y: 245, label: '', status: 'warn' },
    { x: 595, y: 456, label: '闸口 3 车道', status: 'ok' },
  ],
  texts: [
    { x: 62, y: 34, text: '锚地 / 水域', size: 11, tone: 'label' },
    { x: 340, y: 140, text: '岸线 1.2km · 3 个 7 万吨级泊位', size: 10, tone: 'hint' },
    { x: 500, y: 164, text: '堆场 4 个箱区 · 容量 2.4 万 TEU', size: 10, tone: 'hint' },
    { x: 900, y: 26, text: '码头生产平面', size: 12, tone: 'label', anchor: 'end' },
  ],
};

/* ---------- 矿山：台阶采场 / 运输道路 / 破碎站 ---------- */
const MINE: Scene = {
  // 竖向画布：与中部区域（约 0.8 宽高比）比例一致，避免横向拉伸变形
  vb: '0 0 1000 1250',
  areas: [
    // 五级台阶坡面：同心不等距环，evenodd 掏空内圈
    { d: 'M 80 300 L 660 268 L 716 1000 L 660 1080 L 120 1060 Z M 92 358 L 620 331 L 667 954 L 620 1022 L 160 1004 Z', tone: 'pit' },
    { d: 'M 92 358 L 620 331 L 667 954 L 620 1022 L 160 1004 Z M 174 409 L 584 386 L 625 913 L 584 971 L 196 956 Z', tone: 'apron' },
    { d: 'M 174 409 L 584 386 L 625 913 L 584 971 L 196 956 Z M 199 464 L 547 445 L 579 870 L 547 916 L 233 905 Z', tone: 'pit' },
    { d: 'M 199 464 L 547 445 L 579 870 L 547 916 L 233 905 Z M 245 518 L 509 504 L 533 826 L 509 862 L 271 853 Z', tone: 'apron' },
    { d: 'M 245 518 L 509 504 L 533 826 L 509 862 L 271 853 Z', tone: 'pit' },
    // 排土场（右上）
    { d: 'M 720 320 L 950 336 L 944 560 L 716 540 Z', tone: 'yard' },
    // 沉淀池（右下）
    { d: 'M 720 1000 L 950 1010 L 940 1120 L 714 1108 Z', tone: 'water' },
  ],
  blocks: [
    { x: 720, y: 612, w: 150, h: 64, kind: 'bld', label: '破碎站' },
    { x: 720, y: 700, w: 150, h: 64, kind: 'bld', label: '储料仓' },
    { x: 720, y: 800, w: 46, h: 120, kind: 'cab', label: '主井' },
    { x: 782, y: 800, w: 128, h: 56, kind: 'bld', label: '调度室' },
    { x: 782, y: 866, w: 128, h: 50, kind: 'cab', label: '变电站' },
  ],
  paths: [
    // 螺旋运输公路（坑底盘旋出坑）
    { d: 'M 140 1030 C 240 1080 380 1070 500 1040 L 590 940 L 560 800 L 460 640 L 340 520', tone: 'road' },
    // 皮带运输：采场 -> 破碎站 -> 储料仓
    { d: 'M 620 640 L 720 646', tone: 'flow' },
    { d: 'M 870 684 L 870 700', tone: 'flow' },
  ],
  nodes: [
    { x: 300, y: 560, label: 'E-01', status: 'ok' },
    { x: 420, y: 500, label: 'E-02', status: 'ok' },
    { x: 520, y: 700, label: 'E-03', status: 'warn' },
    { x: 280, y: 760, label: 'E-04', status: 'ok' },
    { x: 250, y: 940, label: 'T-01', status: 'ok' },
    { x: 560, y: 900, label: 'T-02', status: 'ok' },
    { x: 600, y: 620, label: 'D-01', status: 'idle' },
    { x: 830, y: 560, label: '排土场', status: 'idle' },
  ],
  texts: [
    { x: 100, y: 276, text: '露天采场 · 台阶 +540 ~ +480', size: 12, tone: 'label' },
    { x: 214, y: 404, text: '+525', size: 10, tone: 'hint' },
    { x: 274, y: 462, text: '+510', size: 10, tone: 'hint' },
    { x: 334, y: 552, text: '+495', size: 10, tone: 'hint' },
    { x: 394, y: 632, text: '+480', size: 10, tone: 'hint' },
    { x: 726, y: 312, text: '排土场', size: 10, tone: 'hint' },
    { x: 726, y: 994, text: '沉淀池', size: 10, tone: 'hint' },
  ],
};

/* ---------- 轨道：线路 / 站台 / 列车 / 信号 ---------- */
const RAIL: Scene = {
  paths: [
    { d: 'M 40 470 C 260 470 300 250 520 250 L 960 250', tone: 'track' },
    { d: 'M 40 492 C 268 492 308 272 520 272 L 960 272', tone: 'track' },
    { d: 'M 40 470 C 260 470 300 250 520 250', tone: 'flow', dashed: true },
  ],
  blocks: [
    { x: 470, y: 330, w: 180, h: 44, kind: 'platform', label: '2 号站台' },
    { x: 520, y: 196, w: 46, h: 40, kind: 'cab', label: '' },
    { x: 566, y: 196, w: 46, h: 40, kind: 'cab', label: '' },
    { x: 612, y: 196, w: 46, h: 40, kind: 'cab', label: '' },
  ],
  nodes: [
    { x: 120, y: 481, label: '信号机 1', status: 'ok' },
    { x: 760, y: 261, label: '信号机 2', status: 'ok' },
    { x: 860, y: 261, label: '区间', status: 'idle' },
  ],
  texts: [
    { x: 520, y: 190, text: 'G1234 次 · 上行', size: 10, tone: 'value', anchor: 'middle' },
    { x: 60, y: 440, text: 'K0+000', size: 10, tone: 'hint' },
    { x: 900, y: 60, text: '线路运行图', size: 12, tone: 'label', anchor: 'end' },
  ],
};

/* ---------- 新能源：光伏阵列 / 风机 / 升压站 / 储能 ---------- */
const ENERGY: Scene = {
  areas: [
    { d: 'M 80 210 L 520 210 L 560 470 L 60 470 Z', tone: 'field' },
    { d: 'M 620 120 L 940 120 L 940 300 L 600 300 Z', tone: 'green' },
  ],
  blocks: [
    { x: 660, y: 380, w: 130, h: 80, kind: 'bld', label: '升压站' },
    { x: 820, y: 390, w: 44, h: 50, kind: 'tank', label: '储能 1' },
    { x: 874, y: 390, w: 44, h: 50, kind: 'tank', label: '储能 2' },
  ],
  paths: [
    { d: 'M 130 250 L 470 250', tone: 'align', dashed: true },
    { d: 'M 130 320 L 490 320', tone: 'align', dashed: true },
    { d: 'M 130 390 L 510 390', tone: 'align', dashed: true },
    { d: 'M 560 420 L 660 420', tone: 'flow' },
    { d: 'M 790 420 L 820 420', tone: 'flow' },
    { d: 'M 725 380 L 725 340', tone: 'flow' },
    { d: 'M 725 300 L 725 260', tone: 'flow' },
  ],
  nodes: [
    { x: 200, y: 250, label: 'PV-1', status: 'ok' },
    { x: 330, y: 320, label: 'PV-2', status: 'ok' },
    { x: 420, y: 390, label: 'PV-3', status: 'warn' },
    { x: 700, y: 200, label: 'WT-1', status: 'ok' },
    { x: 820, y: 170, label: 'WT-2', status: 'ok' },
    { x: 900, y: 230, label: 'WT-3', status: 'idle' },
  ],
  texts: [
    { x: 100, y: 190, text: '光伏方阵 24MW', size: 11, tone: 'label' },
    { x: 640, y: 104, text: '风机区 3×6MW', size: 11, tone: 'label' },
    { x: 900, y: 60, text: '场站总平面', size: 12, tone: 'label', anchor: 'end' },
  ],
};

/* ---------- 通用：厂区/园区/校园/家居平面 ---------- */
const GENERIC: Scene = {
  areas: [
    { d: 'M 80 90 L 920 90 L 920 500 L 80 500 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 140, y: 140, w: 200, h: 110, kind: 'bld', label: '主厂房' },
    { x: 380, y: 140, w: 160, h: 110, kind: 'bld', label: '生产车间' },
    { x: 580, y: 140, w: 140, h: 110, kind: 'bld', label: '仓储' },
    { x: 760, y: 140, w: 110, h: 110, kind: 'bld', label: '办公' },
    { x: 140, y: 340, w: 240, h: 100, kind: 'bld', label: '辅助用房' },
    { x: 420, y: 340, w: 200, h: 100, kind: 'bld', label: '动力站' },
  ],
  paths: [
    { d: 'M 100 300 L 900 300', tone: 'road' },
    { d: 'M 100 470 L 900 470', tone: 'road' },
    { d: 'M 500 100 L 500 300', tone: 'road' },
  ],
  nodes: [
    { x: 240, y: 300, label: '入口', status: 'ok' },
    { x: 480, y: 300, label: '泵房', status: 'ok' },
    { x: 700, y: 300, label: '配电', status: 'warn' },
    { x: 240, y: 470, label: '门卫', status: 'idle' },
    { x: 820, y: 470, label: '出口', status: 'ok' },
  ],
  texts: [
    { x: 100, y: 74, text: '厂区总平面', size: 11, tone: 'label' },
    { x: 900, y: 60, text: '点位分布', size: 12, tone: 'label', anchor: 'end' },
  ],
};

/** 油气场站二维组态（S2）：三维场景无 WebGL 时的降级主视觉 —— 进站→分离→计量→调压→分输 + 罐区 */
const OILGAS: Scene = {
  // 竖向画布：中区可视区是"竖长条"（宽 660 / 高 790），横版会把图撑到两侧面板底下
  vb: '0 0 1000 1250',
  areas: [
    { d: 'M 70 90 L 930 90 L 930 1180 L 70 1180 Z', tone: 'yard' },
    { d: 'M 120 690 L 880 690 L 880 1050 L 120 1050 Z', tone: 'field', label: '储罐区' },
  ],
  blocks: [
    { x: 190, y: 150, w: 220, h: 68, kind: 'cab', label: '进站阀组', status: 'ok' },
    { x: 190, y: 260, w: 220, h: 78, kind: 'tank', label: '过滤分离器' },
    { x: 190, y: 378, w: 220, h: 64, kind: 'cab', label: '计量橇', status: 'ok' },
    { x: 190, y: 482, w: 220, h: 64, kind: 'cab', label: '调压橇', status: 'warn' },
    { x: 190, y: 586, w: 220, h: 64, kind: 'cab', label: '分输出站', status: 'ok' },
    { x: 170, y: 730, w: 120, h: 140, kind: 'tank', label: 'T-101' },
    { x: 320, y: 730, w: 120, h: 140, kind: 'tank', label: 'T-102' },
    { x: 470, y: 730, w: 120, h: 140, kind: 'tank', label: 'T-103' },
    { x: 620, y: 730, w: 120, h: 140, kind: 'tank', label: 'T-104' },
    { x: 170, y: 900, w: 200, h: 90, kind: 'bld', label: '计量间' },
    { x: 470, y: 900, w: 270, h: 90, kind: 'bld', label: '压缩机房' },
    { x: 640, y: 150, w: 230, h: 150, kind: 'bld', label: '综合调度楼' },
  ],
  paths: [
    { d: 'M 300 140 L 300 690', tone: 'flow', label: '天然气主管道' },
    { d: 'M 300 690 L 300 700', tone: 'flow' },
    { d: 'M 130 1120 L 870 1120', tone: 'road', label: '进站道路' },
    { d: 'M 640 300 L 880 300', tone: 'flow', dashed: true },
  ],
  nodes: [
    { x: 300, y: 184, status: 'ok', r: 6 },
    { x: 300, y: 410, status: 'ok', r: 6 },
    { x: 300, y: 514, status: 'warn', r: 6 },
    { x: 300, y: 618, status: 'ok', r: 6 },
    { x: 880, y: 120, label: '放空火炬', status: 'idle', r: 7 },
    { x: 100, y: 1120, label: '门禁', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 82, y: 78, text: '场站工艺组态', size: 11, tone: 'label' },
    { x: 918, y: 78, text: 'SCADA 实时', size: 11, tone: 'hint', anchor: 'end' },
    { x: 420, y: 184, text: '2.65 MPa', size: 10, tone: 'value', anchor: 'start' },
    { x: 420, y: 514, text: '0.33 MPa', size: 10, tone: 'value', anchor: 'start' },
    { x: 500, y: 1078, text: '罐容 4 × 5000 m³', size: 10, tone: 'hint', anchor: 'middle' },
  ],
};

/** 天然气管网：主干管、支线、阀室与调压站，按管线走向排布而非场站设备 */
const GAS_PIPELINE: Scene = {
  vb: '0 0 1000 1250',
  areas: [
    { d: 'M 70 90 L 930 90 L 930 1180 L 70 1180 Z', tone: 'yard' },
    { d: 'M 360 110 L 660 110 L 660 1040 L 360 1040 Z', tone: 'field' },
    { d: 'M 120 120 L 330 120 L 330 430 L 120 430 Z', tone: 'pit', label: '北区' },
    { d: 'M 690 120 L 900 120 L 900 430 L 690 430 Z', tone: 'pit', label: '东区' },
    { d: 'M 120 470 L 330 470 L 330 820 L 120 820 Z', tone: 'pit', label: '西区' },
    { d: 'M 690 470 L 900 470 L 900 820 L 690 820 Z', tone: 'pit', label: '南区' },
  ],
  blocks: [
    { x: 300, y: 140, w: 240, h: 76, kind: 'cab', label: '北门站', status: 'ok' },
    { x: 300, y: 330, w: 240, h: 64, kind: 'cab', status: 'ok' },
    { x: 300, y: 620, w: 240, h: 64, kind: 'cab', status: 'warn' },
    { x: 300, y: 790, w: 240, h: 64, kind: 'cab', status: 'ok' },
    { x: 640, y: 620, w: 200, h: 64, kind: 'bld', status: 'ok' },
  ],
  paths: [
    { d: 'M 420 220 L 420 1120', tone: 'flow', label: 'DN500 主干管' },
    { d: 'M 420 370 L 200 370 L 200 450', tone: 'flow' },
    { d: 'M 420 370 L 820 370 L 820 450', tone: 'flow' },
    { d: 'M 420 660 L 740 660', tone: 'flow' },
    { d: 'M 420 960 L 620 960 L 620 1060', tone: 'flow' },
    { d: 'M 200 450 L 200 780', tone: 'align', dashed: true, label: '巡线通道' },
  ],
  nodes: [
    { x: 420, y: 260, status: 'ok', r: 6 },
    { x: 420, y: 660, status: 'warn', r: 5 },
    { x: 420, y: 822, status: 'ok', r: 5 },
    { x: 740, y: 652, status: 'ok', r: 5 },
  ],
  texts: [
    { x: 82, y: 78, text: '天然气管网拓扑', size: 11, tone: 'label' },
    { x: 918, y: 78, text: 'SCADA 实时', size: 11, tone: 'hint', anchor: 'end' },
    { x: 452, y: 300, text: '2.62 MPa', size: 10, tone: 'value' },
    { x: 452, y: 980, text: '1.56 MPa', size: 10, tone: 'value' },
    { x: 300, y: 1160, text: '总长 186 km · 24 座阀室', size: 10, tone: 'hint', anchor: 'middle' },
  ],
};

/** 天然气负荷：按居民/商业/工业/CNG 分区，显示流向与负荷占比 */
const GAS_LOAD: Scene = {
  vb: '0 0 1000 1250',
  areas: [
    { d: 'M 70 90 L 930 90 L 930 1180 L 70 1180 Z', tone: 'yard' },
    { d: 'M 120 120 L 440 120 L 440 470 L 120 470 Z', tone: 'pit', label: '居民区' },
    { d: 'M 480 120 L 900 120 L 900 470 L 480 470 Z', tone: 'field', label: '商业区' },
    { d: 'M 120 510 L 620 510 L 620 860 L 120 860 Z', tone: 'forest', label: '工业区' },
    { d: 'M 650 510 L 900 510 L 900 860 L 650 860 Z', tone: 'pasture', label: 'CNG' },
    { d: 'M 360 900 L 640 900 L 640 1040 L 360 1040 Z', tone: 'apron', label: '调度中心' },
  ],
  blocks: [
    { x: 210, y: 260, w: 180, h: 72, kind: 'bld', label: '居民计量', status: 'ok' },
    { x: 600, y: 260, w: 180, h: 72, kind: 'bld', label: '商业计量', status: 'ok' },
    { x: 260, y: 620, w: 220, h: 76, kind: 'bld', label: '工业用户', status: 'warn' },
    { x: 700, y: 620, w: 150, h: 76, kind: 'cab', label: 'CNG 一站', status: 'ok' },
    { x: 400, y: 950, w: 200, h: 70, kind: 'bld', label: '负荷调度', status: 'ok' },
  ],
  paths: [
    { d: 'M 500 1080 L 500 950 L 400 950', tone: 'flow', label: '气源' },
    { d: 'M 500 950 L 500 470 L 300 470 L 300 332', tone: 'flow' },
    { d: 'M 500 470 L 690 470 L 690 332', tone: 'flow' },
    { d: 'M 500 470 L 500 620 L 370 620', tone: 'flow' },
    { d: 'M 500 470 L 700 470 L 700 620', tone: 'flow' },
  ],
  nodes: [
    { x: 300, y: 332, label: '居民负荷 42%', status: 'ok', r: 6 },
    { x: 690, y: 332, label: '商业负荷 21%', status: 'ok', r: 5 },
    { x: 370, y: 620, label: '工业负荷 31%', status: 'warn', r: 5 },
    { x: 700, y: 620, label: 'CNG 负荷 6%', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 82, y: 78, text: '用气负荷分区', size: 11, tone: 'label' },
    { x: 918, y: 78, text: '当前负荷 68%', size: 11, tone: 'hint', anchor: 'end' },
    { x: 500, y: 1120, text: '气源 42.6 万m³/d', size: 10, tone: 'hint', anchor: 'middle' },
  ],
};

/**
 * 林牧业：林班分区 + 防火通道 + 牧场圈舍 + 监测点。
 * 不依赖任何在线底图，现场私有化断网也能显示同一张"资源分布图"。
 */
const FOREST: Scene = {
  vb: '0 0 1000 600',
  areas: [
    { d: 'M 28 28 L 972 28 L 972 572 L 28 572 Z', tone: 'field' },
    { d: 'M 56 56 L 402 56 L 428 268 L 108 302 L 56 220 Z', tone: 'forest', label: '北山林场' },
    { d: 'M 464 58 L 938 58 L 908 244 L 494 264 Z', tone: 'forest', label: '南岭林场' },
    { d: 'M 60 342 L 350 320 L 382 550 L 80 550 Z', tone: 'pasture' },
    { d: 'M 418 302 L 912 282 L 936 520 L 430 542 Z', tone: 'forest' },
    { d: 'M 428 246 L 452 252 L 460 544 L 438 548 Z', tone: 'water' },
    { d: 'M 914 292 L 960 296 L 958 528 L 926 524 Z', tone: 'water' },
  ],
  paths: [
    { d: 'M 86 318 L 310 298 L 494 278 L 884 260', tone: 'road', label: '林区主通道' },
    { d: 'M 74 386 L 350 366 L 520 356 L 900 334', tone: 'road' },
    { d: 'M 148 74 L 172 300 L 188 536', tone: 'align', dashed: true, label: '巡护线' },
    { d: 'M 640 72 L 618 290 L 632 528', tone: 'align', dashed: true },
    { d: 'M 452 264 L 468 542', tone: 'flow', dashed: true },
  ],
  blocks: [
    { x: 600, y: 438, w: 132, h: 48, kind: 'bld', label: '林牧指挥中心', status: 'ok' },
    { x: 530, y: 392, w: 112, h: 42, kind: 'cab', label: '防火物资库', status: 'warn' },
    { x: 255, y: 404, w: 44, h: 34, kind: 'bld', label: '1号圈舍', status: 'ok' },
    { x: 330, y: 414, w: 44, h: 34, kind: 'bld', label: '2号圈舍', status: 'ok' },
    { x: 405, y: 420, w: 44, h: 34, kind: 'bld', label: '3号圈舍', status: 'warn' },
    { x: 700, y: 296, w: 58, h: 42, kind: 'bld', label: '苗圃', status: 'ok' },
    { x: 320, y: 92, w: 42, h: 28, kind: 'gate', label: '北山卡口' },
    { x: 706, y: 92, w: 42, h: 28, kind: 'gate', label: '南岭卡口' },
  ],
  nodes: [
    { x: 300, y: 152, label: '北山瞭望塔', status: 'ok', r: 6 },
    { x: 704, y: 138, label: '南岭瞭望塔', status: 'warn', r: 6 },
    { x: 300, y: 468, label: '二牧场', status: 'ok', r: 5 },
    { x: 502, y: 320, label: '东湖卡口', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 72, y: 46, text: '林牧业资源分布', size: 11, tone: 'label' },
    { x: 736, y: 46, text: '林班 / 牧场 / 防火通道', size: 10, tone: 'hint', anchor: 'end' },
    { x: 300, y: 84, text: '北山 12 林班 · 3.86 万亩', size: 10, tone: 'value' },
    { x: 520, y: 84, text: '南岭 9 林班 · 3.42 万亩', size: 10, tone: 'value' },
    { x: 300, y: 368, text: '一牧场 · 存栏 1,260 头', size: 10, tone: 'hint' },
  ],
};

/** 火险监测：火险分区、隔离带、瞭望塔、水源与物资库 */
const FOREST_FIRE: Scene = {
  vb: '0 0 1000 600',
  areas: [
    { d: 'M 28 28 L 972 28 L 972 572 L 28 572 Z', tone: 'field' },
    { d: 'M 56 56 L 430 56 L 452 268 L 92 296 L 56 220 Z', tone: 'forest', label: '北山重点林区' },
    { d: 'M 470 58 L 936 58 L 910 248 L 500 268 Z', tone: 'forest' },
    { d: 'M 560 300 L 910 286 L 930 520 L 578 536 Z', tone: 'pasture' },
    { d: 'M 60 340 L 352 322 L 380 546 L 76 548 Z', tone: 'forest', label: '西源一般林区' },
    { d: 'M 392 300 L 540 296 L 550 532 L 402 536 Z', tone: 'water', label: '东湖水源' },
  ],
  paths: [
    { d: 'M 70 310 L 360 290 L 550 278 L 890 260', tone: 'flow', label: '防火隔离带' },
    { d: 'M 452 70 L 470 540', tone: 'flow', label: '防火隔离带' },
    { d: 'M 100 78 L 130 286 L 146 524', tone: 'align', dashed: true, label: '巡护线' },
    { d: 'M 680 72 L 660 280 L 676 520', tone: 'align', dashed: true },
  ],
  blocks: [
    { x: 610, y: 438, w: 140, h: 50, kind: 'bld', label: '防火指挥中心', status: 'ok' },
    { x: 552, y: 378, w: 108, h: 44, kind: 'cab', label: '防火物资库', status: 'warn' },
    { x: 606, y: 84, w: 64, h: 40, kind: 'gate', label: '停机坪' },
    { x: 310, y: 102, w: 48, h: 30, kind: 'gate', label: '入山卡口' },
  ],
  nodes: [
    { x: 300, y: 160, label: '北山瞭望塔', status: 'ok', r: 6 },
    { x: 680, y: 196, label: '南岭瞭望塔', status: 'warn', r: 6 },
    { x: 474, y: 344, label: '东湖取水点', status: 'ok', r: 5 },
    { x: 334, y: 116, label: '入山卡口', status: 'ok', r: 4 },
    { x: 680, y: 438, label: '指挥中心', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 72, y: 46, text: '火险监测与防火资源', size: 11, tone: 'label' },
    { x: 736, y: 46, text: '火险分区 / 隔离带 / 水源', size: 10, tone: 'hint', anchor: 'end' },
    { x: 598, y: 316, text: 'Ⅰ级火险区 · 可燃物载量高', size: 10, tone: 'value' },
  ],
};

/** 巡护管理：巡护线路、打卡点、护林站与事件点 */
const FOREST_PATROL: Scene = {
  vb: '0 0 1000 600',
  areas: [
    { d: 'M 28 28 L 972 28 L 972 572 L 28 572 Z', tone: 'field' },
    { d: 'M 56 56 L 420 56 L 442 276 L 92 300 L 56 220 Z', tone: 'forest', label: '北山巡护区' },
    { d: 'M 474 58 L 940 58 L 912 252 L 498 272 Z', tone: 'forest', label: '南岭巡护区' },
    { d: 'M 56 332 L 392 314 L 414 548 L 76 548 Z', tone: 'forest', label: '西源巡护区' },
    { d: 'M 440 294 L 918 286 L 936 530 L 448 542 Z', tone: 'pasture' },
    { d: 'M 404 250 L 424 254 L 430 548 L 410 550 Z', tone: 'water' },
  ],
  paths: [
    { d: 'M 104 112 L 336 104 L 350 254 L 126 280 L 104 112', tone: 'flow', label: '北山 1 号线' },
    { d: 'M 530 104 L 860 96 L 842 238 L 548 252 L 530 104', tone: 'flow', label: '南岭 2 号线' },
    { d: 'M 104 368 L 340 354 L 362 506 L 116 516 L 104 368', tone: 'track', label: '西源 3 号线' },
    { d: 'M 478 322 L 716 316 L 724 502 L 490 512', tone: 'align', dashed: true, label: '东湖 4 号线' },
  ],
  blocks: [
    { x: 500, y: 332, w: 120, h: 46, kind: 'bld', label: '护林站', status: 'ok' },
    { x: 320, y: 100, w: 46, h: 30, kind: 'gate' },
    { x: 706, y: 92, w: 46, h: 30, kind: 'gate', label: '南岭卡口' },
  ],
  nodes: [
    { x: 286, y: 112, label: '起点 · 北山', status: 'ok', r: 5 },
    { x: 336, y: 104, label: 'CP-01', status: 'ok', r: 4 },
    { x: 350, y: 254, label: 'CP-02', status: 'warn', r: 4 },
    { x: 530, y: 104, label: 'CP-03', status: 'ok', r: 4 },
    { x: 710, y: 238, label: 'CP-04', status: 'fault', r: 5 },
    { x: 340, y: 354, label: 'CP-05', status: 'ok', r: 4 },
    { x: 716, y: 316, label: 'CP-06', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 72, y: 46, text: '巡护线路与打卡点', size: 11, tone: 'label' },
    { x: 736, y: 46, text: '任务 / 人员 / 事件', size: 10, tone: 'hint', anchor: 'end' },
    { x: 300, y: 70, text: '北山 1 号线 · 42 km', size: 10, tone: 'value' },
    { x: 548, y: 88, text: '南岭 2 号线 · 38 km', size: 10, tone: 'value' },
    { x: 300, y: 302, text: '西源 3 号线', size: 10, tone: 'hint' },
    { x: 620, y: 352, text: '东湖牧场巡护区 · 4 号线', size: 10, tone: 'label' },
  ],
};

/** 畜牧存栏：牧场分区、圈舍、饮水点与轮牧方向 */
const FOREST_LIVESTOCK: Scene = {
  vb: '0 0 1000 600',
  areas: [
    { d: 'M 28 28 L 972 28 L 972 572 L 28 572 Z', tone: 'field' },
    { d: 'M 56 56 L 430 56 L 450 274 L 90 300 L 56 220 Z', tone: 'pasture', label: '一牧场' },
    { d: 'M 470 58 L 940 58 L 914 256 L 496 276 Z', tone: 'pasture', label: '二牧场' },
    { d: 'M 56 332 L 410 314 L 432 548 L 76 548 Z', tone: 'pasture' },
    { d: 'M 446 300 L 918 288 L 936 530 L 454 542 Z', tone: 'forest' },
    { d: 'M 420 254 L 440 258 L 446 548 L 426 550 Z', tone: 'water' },
  ],
  paths: [
    { d: 'M 78 320 L 400 300 L 446 292 L 900 276', tone: 'flow', label: '转场通道' },
    { d: 'M 92 318 L 92 548', tone: 'align', dashed: true, label: '围栏' },
    { d: 'M 406 316 L 410 548', tone: 'align', dashed: true },
    { d: 'M 448 302 L 448 540', tone: 'align', dashed: true },
    { d: 'M 200 100 L 330 100', tone: 'track', label: '轮牧方向' },
    { d: 'M 620 100 L 760 100', tone: 'track' },
  ],
  blocks: [
    { x: 300, y: 356, w: 52, h: 38, kind: 'bld', label: '1号圈舍', status: 'ok' },
    { x: 380, y: 348, w: 52, h: 38, kind: 'bld', label: '2号圈舍', status: 'ok' },
    { x: 460, y: 366, w: 52, h: 38, kind: 'bld', label: '3号圈舍', status: 'warn' },
    { x: 580, y: 340, w: 60, h: 42, kind: 'bld', label: '4号圈舍', status: 'ok' },
    { x: 650, y: 350, w: 60, h: 42, kind: 'bld', label: '5号圈舍', status: 'ok' },
    { x: 520, y: 340, w: 56, h: 38, kind: 'cab', label: '兽医站', status: 'ok' },
  ],
  nodes: [
    { x: 292, y: 150, label: '一牧场饮水点', status: 'ok', r: 5 },
    { x: 680, y: 142, label: '二牧场饮水点', status: 'ok', r: 5 },
    { x: 292, y: 470, label: '1号圈舍', status: 'ok', r: 4 },
    { x: 346, y: 480, label: '3号圈舍', status: 'warn', r: 4 },
    { x: 680, y: 450, label: '兽医站', status: 'ok', r: 4 },
    { x: 710, y: 456, label: '5号圈舍', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 72, y: 46, text: '牧场分区与存栏分布', size: 11, tone: 'label' },
    { x: 736, y: 46, text: '存栏 / 圈舍 / 轮牧', size: 10, tone: 'hint', anchor: 'end' },
    { x: 300, y: 80, text: '一牧场 · 存栏 1,260 头', size: 10, tone: 'value' },
    { x: 520, y: 80, text: '二牧场 · 存栏 1,420 头', size: 10, tone: 'value' },
    { x: 300, y: 312, text: '轮牧区 A · 休牧中' },
    { x: 540, y: 318, text: '东湖林牧交错区 · 草畜平衡', size: 10, tone: 'label' },
  ],
};

/** 生态分析：生态用地、湿地、碳汇样地与生物多样性监测 */
const FOREST_ECOLOGY: Scene = {
  vb: '0 0 1000 600',
  areas: [
    { d: 'M 28 28 L 972 28 L 972 572 L 28 572 Z', tone: 'field' },
    { d: 'M 56 56 L 410 56 L 430 272 L 90 296 L 56 220 Z', tone: 'forest', label: '北山生态保育区' },
    { d: 'M 462 58 L 938 58 L 910 246 L 490 266 Z', tone: 'forest', label: '南岭生态保育区' },
    { d: 'M 56 326 L 390 310 L 414 548 L 76 548 Z', tone: 'forest', label: '西源修复区' },
    { d: 'M 446 286 L 740 280 L 750 532 L 456 542 Z', tone: 'water', label: '东湖湿地' },
    { d: 'M 770 292 L 936 288 L 938 530 L 780 536 Z', tone: 'pasture' },
  ],
  paths: [
    { d: 'M 420 260 L 440 264 L 446 546', tone: 'flow', label: '生态水系' },
    { d: 'M 100 310 L 390 292 L 500 286 L 900 270', tone: 'align', dashed: true, label: '生态廊道' },
    { d: 'M 180 70 L 200 290 L 220 530', tone: 'align', dashed: true },
    { d: 'M 800 70 L 790 290 L 806 526', tone: 'align', dashed: true },
  ],
  blocks: [
    { x: 596, y: 392, w: 132, h: 48, kind: 'bld', status: 'ok' },
    { x: 318, y: 390, w: 58, h: 38, kind: 'cab', status: 'ok' },
    { x: 200, y: 100, w: 52, h: 30, kind: 'gate', label: '样地入口' },
  ],
  nodes: [
    { x: 296, y: 150, label: '碳汇样地 P-01', status: 'ok', r: 5 },
    { x: 660, y: 150, label: '碳汇样地 P-02', status: 'ok', r: 5 },
    { x: 294, y: 350, label: '生物多样性样线', status: 'warn', r: 5 },
    { x: 580, y: 360, label: '湿地监测点', status: 'ok', r: 5 },
    { x: 710, y: 390, label: '生态缓冲区', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 72, y: 46, text: '生态用地与碳汇资源', size: 11, tone: 'label' },
    { x: 736, y: 46, text: '碳汇 / 湿地 / 生物多样性', size: 10, tone: 'hint', anchor: 'end' },
    { x: 96, y: 80, text: '北山保育区 · 3.86 万亩', size: 10, tone: 'value' },
    { x: 500, y: 80, text: '南岭保育区 · 3.42 万亩', size: 10, tone: 'value' },
    { x: 500, y: 402, text: '东湖湿地 · 1,860 亩', size: 10, tone: 'label' },
  ],
};

/** 视频监控：林区卡口、瞭望塔、指挥中心与视频专网链路 */
const FOREST_VIDEO: Scene = {
  vb: '0 0 1000 600',
  areas: [
    { d: 'M 28 28 L 972 28 L 972 572 L 28 572 Z', tone: 'field' },
    { d: 'M 56 56 L 420 56 L 444 274 L 92 298 L 56 220 Z', tone: 'forest', label: '北山林区' },
    { d: 'M 474 58 L 940 58 L 912 252 L 496 272 Z', tone: 'forest', label: '南岭林区' },
    { d: 'M 62 332 L 398 316 L 420 548 L 80 548 Z', tone: 'forest', label: '西源林区' },
    { d: 'M 440 300 L 920 288 L 934 530 L 450 542 Z', tone: 'pasture' },
    { d: 'M 410 252 L 434 258 L 442 548 L 418 550 Z', tone: 'water', label: '东湖' },
  ],
  paths: [
    { d: 'M 120 110 L 330 108 L 510 300 L 716 110', tone: 'flow', label: '视频专网' },
    { d: 'M 160 70 L 186 300 L 204 526', tone: 'align', dashed: true },
    { d: 'M 820 72 L 800 290 L 818 524', tone: 'align', dashed: true },
    { d: 'M 84 324 L 370 308 L 900 280', tone: 'road' },
  ],
  blocks: [
    { x: 596, y: 380, w: 138, h: 50, kind: 'bld', label: '视频指挥中心', status: 'ok' },
    { x: 300, y: 96, w: 52, h: 34, kind: 'gate', status: 'ok' },
    { x: 660, y: 90, w: 52, h: 34, kind: 'gate', status: 'ok' },
    { x: 470, y: 314, w: 64, h: 34, kind: 'cab', status: 'warn' },
  ],
  nodes: [
    { x: 326, y: 116, label: '北山卡口 · 球机', status: 'ok', r: 5 },
    { x: 720, y: 110, label: '南岭卡口 · 枪机', status: 'ok', r: 5 },
    { x: 502, y: 320, label: '东湖卡口 · 球机', status: 'warn', r: 5 },
    { x: 660, y: 398, status: 'ok', r: 5 },
  ],
  texts: [
    { x: 72, y: 46, text: '视频点位与 AI 识别', size: 11, tone: 'label' },
    { x: 736, y: 46, text: '卡口 / 瞭望塔 / 专网', size: 10, tone: 'hint', anchor: 'end' },
    { x: 300, y: 86, text: '北山卡口 3 路', size: 10, tone: 'value' },
    { x: 520, y: 86, text: '南岭卡口 4 路', size: 10, tone: 'value' },
    { x: 466, y: 370, text: '东湖卡口 · 烟火识别', size: 10, tone: 'hint' },
  ],
};

/** 化工园区：围栏厂区、罐区、反应装置、管廊、火炬与环保监测点 */
const CHEM_PARK: Scene = {
  vb: '0 0 1000 1250',
  areas: [
    { d: 'M 60 82 L 940 82 L 940 1160 L 60 1160 Z', tone: 'yard' },
    { d: 'M 110 120 L 360 120 L 360 520 L 110 520 Z', tone: 'field', label: '东片区' },
    { d: 'M 390 120 L 640 120 L 640 520 L 390 520 Z', tone: 'pit', label: '罐区' },
    { d: 'M 670 120 L 890 120 L 890 520 L 670 520 Z', tone: 'apron', label: '公用工程' },
    { d: 'M 110 560 L 620 560 L 620 860 L 110 860 Z', tone: 'pit', label: '西片区' },
    { d: 'M 650 560 L 890 560 L 890 860 L 650 860 Z', tone: 'field', label: '污水处理' },
  ],
  blocks: [
    { x: 140, y: 170, w: 180, h: 64, kind: 'bld', label: '乙烯装置', status: 'ok' },
    { x: 150, y: 300, w: 130, h: 52, kind: 'bld', label: '控制室', status: 'ok' },
    { x: 420, y: 170, w: 88, h: 88, kind: 'tank', label: '液氨球罐', status: 'warn' },
    { x: 540, y: 170, w: 78, h: 78, kind: 'tank', label: '甲醇罐', status: 'ok' },
    { x: 420, y: 330, w: 78, h: 78, kind: 'tank', label: '汽油罐', status: 'ok' },
    { x: 540, y: 330, w: 78, h: 78, kind: 'tank', label: '丙酮罐', status: 'ok' },
    { x: 700, y: 170, w: 130, h: 54, kind: 'bld', label: '35kV 变电站', status: 'ok' },
    { x: 700, y: 310, w: 130, h: 54, kind: 'cab', label: '蒸汽计量间', status: 'ok' },
    { x: 170, y: 610, w: 170, h: 58, kind: 'bld', label: '精细化工车间', status: 'ok' },
    { x: 380, y: 610, w: 190, h: 50, kind: 'bld', label: '污水处理厂', status: 'ok' },
    { x: 170, y: 740, w: 150, h: 50, kind: 'cab', label: '废气排口 CEMS', status: 'ok' },
    { x: 700, y: 620, w: 90, h: 50, kind: 'bld', label: '危废库', status: 'warn' },
  ],
  paths: [
    { d: 'M 330 205 L 420 205 L 420 300 L 390 300', tone: 'flow', label: '工艺管廊' },
    { d: 'M 620 205 L 700 205', tone: 'flow' },
    { d: 'M 330 356 L 420 356', tone: 'flow' },
    { d: 'M 500 418 L 500 560', tone: 'flow', dashed: true, label: '公共管廊' },
    { d: 'M 340 640 L 650 640 L 650 820', tone: 'flow' },
    { d: 'M 760 360 L 760 620', tone: 'align', dashed: true, label: '巡检通道' },
  ],
  nodes: [
    { x: 500, y: 205, status: 'warn', r: 6 },
    { x: 500, y: 610, status: 'ok', r: 5 },
    { x: 760, y: 620, status: 'ok', r: 5 },
    { x: 230, y: 320, status: 'ok', r: 5 },
  ],
  texts: [
    { x: 80, y: 66, text: '化工园区平面与危险源', size: 11, tone: 'label' },
    { x: 920, y: 66, text: 'DCS / SIS 实时', size: 10, tone: 'hint', anchor: 'end' },
    { x: 424, y: 158, text: '1.48 MPa', size: 10, tone: 'value' },
    { x: 652, y: 590, text: 'COD 56 mg/L', size: 10, tone: 'hint' },
    { x: 300, y: 1140, text: '占地 6.8 km² · 38 家企业', size: 10, tone: 'hint', anchor: 'middle' },
  ],
};

/** 化工公共管廊：五个管段、阀室、支吊架与介质流向 */
const CHEM_CORRIDOR: Scene = {
  vb: '0 0 1000 1250',
  areas: [
    { d: 'M 70 90 L 930 90 L 930 1080 L 70 1080 Z', tone: 'yard' },
    { d: 'M 110 120 L 330 120 L 330 470 L 110 470 Z', tone: 'field', label: '北段' },
    { d: 'M 370 120 L 900 120 L 900 470 L 370 470 Z', tone: 'pit', label: '中段' },
    { d: 'M 110 510 L 620 510 L 620 860 L 110 860 Z', tone: 'pit', label: '南段' },
    { d: 'M 660 510 L 900 510 L 900 860 L 660 860 Z', tone: 'field', label: '东段' },
  ],
  blocks: [
    { x: 150, y: 180, w: 160, h: 54, kind: 'cab', label: '北段阀室', status: 'ok' },
    { x: 500, y: 180, w: 180, h: 54, kind: 'cab', label: '中段阀室', status: 'warn' },
    { x: 720, y: 330, w: 150, h: 54, kind: 'bld', label: '支吊架监测', status: 'ok' },
    { x: 150, y: 600, w: 160, h: 54, kind: 'cab', label: '南段阀室', status: 'ok' },
    { x: 390, y: 600, w: 170, h: 54, kind: 'bld', label: '蒸汽计量', status: 'ok' },
    { x: 690, y: 700, w: 160, h: 54, kind: 'bld', label: '污水提升站', status: 'warn' },
  ],
  paths: [
    { d: 'M 110 248 L 900 248', tone: 'flow', label: '蒸汽 DN300' },
    { d: 'M 110 388 L 900 388', tone: 'flow', label: '工艺物料 DN200' },
    { d: 'M 110 528 L 900 528', tone: 'flow', label: '工业气体 DN150' },
    { d: 'M 110 668 L 900 668', tone: 'track', label: '污水 DN250' },
    { d: 'M 110 808 L 900 808', tone: 'align', dashed: true, label: '巡检通道' },
    { d: 'M 270 248 L 270 868', tone: 'align', dashed: true },
    { d: 'M 500 248 L 500 868', tone: 'align', dashed: true },
    { d: 'M 730 248 L 730 868', tone: 'align', dashed: true },
  ],
  nodes: [
    { x: 270, y: 248, status: 'ok', r: 5 },
    { x: 500, y: 388, status: 'warn', r: 6 },
    { x: 730, y: 528, status: 'ok', r: 5 },
    { x: 500, y: 668, status: 'warn', r: 5 },
    { x: 730, y: 808, status: 'ok', r: 5 },
  ],
  texts: [
    { x: 82, y: 76, text: '公共管廊与介质流向', size: 11, tone: 'label' },
    { x: 918, y: 76, text: '18.6 km · 246 段', size: 10, tone: 'hint', anchor: 'end' },
    { x: 118, y: 238, text: '蒸汽 1.2 MPa', size: 9, tone: 'value' },
    { x: 118, y: 658, text: '污水 0.4 MPa', size: 9, tone: 'hint' },
    { x: 300, y: 1050, text: '中段 B-03 温度偏高', size: 10, tone: 'hint', anchor: 'middle' },
  ],
};

function chemScene(title: string, sub: string): Scene {
  const copy = structuredClone(CHEM_PARK);
  copy.texts = copy.texts?.map((t, i) =>
    i === 0 ? { ...t, text: title } : i === 1 ? { ...t, text: sub } : t,
  );
  return copy;
}

const SCENES: Record<string, Scene> = {
  'forest-overview': FOREST,
  forest: FOREST,
  woodland: FOREST,
  livestock: FOREST,
  'forest-fire': FOREST_FIRE,
  'forest-patrol': FOREST_PATROL,
  'forest-livestock': FOREST_LIVESTOCK,
  'forest-ecology': FOREST_ECOLOGY,
  'forest-video': FOREST_VIDEO,
  airport: AIRPORT,
  power: POWER,
  'power-factory': POWER,
  port: PORT,
  mine: MINE,
  rail: RAIL,
  energy: ENERGY,
  newenergy: ENERGY,
  generic: GENERIC,
  // 油气场站：三维无 WebGL 时的二维降级（见 core/webgl.ts）
  oilgas: OILGAS,
  'gas-overview': OILGAS,
  'gas-pipeline': GAS_PIPELINE,
  'gas-load': GAS_LOAD,
  'gas-safety': OILGAS,
  'gas-efficiency': OILGAS,
  'chem-overview': chemScene('化工园区平面与危险源', 'DCS / SIS 实时'),
  'chem-hazard': chemScene('重大危险源分布与分级', '液氨 / 甲醇 / 氯气'),
  'chem-corridor': CHEM_CORRIDOR,
  'chem-env': chemScene('环保监测点位与排口', 'CEMS / COD / VOC'),
  'chem-energy': chemScene('公用工程与能耗计量', '电 / 蒸汽 / 水 / 氮气'),
  chemical: CHEM_PARK,
  gas: OILGAS,
  'natural-gas': OILGAS,
  campus: GENERIC,
  park: GENERIC,
  home: GENERIC,
  iot: GENERIC,
};

const industry = computed(() => props.options?.industry ?? props.industry ?? 'generic');
const TONES: Tone[] = ['ok', 'warn', 'fault', 'idle'];
const scene = computed<Scene>(() => {
  const base = SCENES[industry.value] ?? GENERIC;
  const raw = props.source?.data?.value as { nodes?: Array<Record<string, unknown>>; data?: { nodes?: Array<Record<string, unknown>> } } | null;
  const list = raw?.nodes ?? raw?.data?.nodes;
  if (!Array.isArray(list) || !list.length) return base;
  const nodes: SNode[] = list.map((n) => ({
    x: Number(n.x ?? n.lng ?? 500),
    y: Number(n.y ?? n.lat ?? 300),
    label: String(n.name ?? n.label ?? ''),
    status: TONES.includes(String(n.status) as Tone) ? (String(n.status) as Tone) : 'ok',
    r: Number(n.r ?? 5),
  }));
  return { ...base, nodes };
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

/** 区域名标注：从路径坐标取包围盒中心，并夹到左右浮层之间的可视安全区 */
function areaLabelPos(d: string) {
  const nums = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    minX = Math.min(minX, nums[i]); maxX = Math.max(maxX, nums[i]);
    minY = Math.min(minY, nums[i + 1]); maxY = Math.max(maxY, nums[i + 1]);
  }
  const x = Math.min(715, Math.max(285, (minX + maxX) / 2));
  const y = Math.min(470, Math.max(80, (minY + maxY) / 2 + 4));
  return { x, y };
}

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
      <svg width="100%" height="100%" :viewBox="scene.vb ?? '0 0 1000 600'" preserveAspectRatio="none">
      <defs>
        <radialGradient id="scene-bg" cx="50%" cy="45%" r="72%">
          <stop offset="0%" stop-color="rgba(18, 46, 82, 0.55)" />
          <stop offset="100%" stop-color="rgba(4, 12, 24, 0.9)" />
        </radialGradient>
        <pattern id="scene-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(79, 160, 255, 0.07)" stroke-width="1" />
        </pattern>
        <filter id="scene-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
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
        <path d="M 18 528 L 18 540 L 40 540" /><path d="M 960 540 L 982 540 L 982 528" />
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
        :x="areaLabelPos(a.d).x"
        :y="areaLabelPos(a.d).y"
        text-anchor="middle"
        font-size="11"
        fill="rgba(196, 220, 244, 0.9)"
        letter-spacing="0.5"
      >{{ a.label }}</text>

      <!-- 道路 / 轨道 / 流动线 -->
      <path
        v-for="(p, i) in scene.paths"
        :key="'p' + i"
        :d="p.d"
        fill="none"
        :stroke="p.tone === 'flow' ? 'var(--accent, #4fd4ff)' : p.tone === 'track' ? 'rgba(160, 190, 225, 0.55)' : 'rgba(120, 160, 220, 0.28)'"
        :stroke-width="p.tone === 'flow' ? 2 : p.tone === 'track' ? 3 : 2"
        :stroke-dasharray="p.dashed ? '6 6' : undefined"
        :filter="p.tone === 'flow' ? 'url(#scene-glow)' : undefined"
        stroke-linecap="round"
      />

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
        <rect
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
          v-if="b.label"
          :x="b.kind === 'bus' ? b.x + b.w : b.kind === 'tank' ? b.x + b.w + 8 : b.kind === 'runway' ? b.x + 12 : b.x + b.w / 2"
          :y="b.kind === 'bus' ? b.y - 8 : b.kind === 'tank' ? b.y + b.h / 2 : b.kind === 'runway' ? b.y - 6 : b.y + b.h / 2"
          :text-anchor="b.kind === 'bus' ? 'end' : b.kind === 'tank' || b.kind === 'runway' ? 'start' : 'middle'"
          :dx="b.kind === 'bus' ? 0 : b.kind === 'tank' ? 0 : 0"
          fill="#b9cde5"
          font-size="11"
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
          font-size="10"
        >{{ n.label }}</text>
      </g>

      <!-- 文字 -->
      <text
        v-for="(t, i) in scene.texts"
        :key="'t' + i"
        :x="t.x"
        :y="t.y"
        :text-anchor="t.anchor ?? 'start'"
        :fill="t.tone === 'value' ? 'var(--accent, #4fd4ff)' : t.tone === 'hint' ? '#7e94ad' : '#cfe3f7'"
        :font-size="t.size ?? 11"
        :font-weight="t.tone === 'label' ? 600 : 400"
      >{{ t.text }}</text>

      <!-- 图面装饰：随画布尺寸定位（指北针 / 比例尺 / 图例 / 说明） -->
      <g class="scene-chrome" stroke-width="1">
      <g :transform="`translate(${vbBox.w - 46}, ${vbBox.h * 0.09})`">
        <circle cx="0" cy="-34" r="15" fill="none" stroke="rgba(96, 170, 240, 0.28)" />
        <path d="M 0 -48 L 4.5 -32 L 0 -36.5 L -4.5 -32 Z" fill="rgba(126, 212, 255, 0.75)" />
        <text x="0" y="-52" text-anchor="middle" font-size="9" fill="#8fb0d8">N</text>
      </g>
      <g :transform="`translate(38, ${vbBox.h * 0.66})`">
        <line x1="0" y1="0" x2="110" y2="0" stroke="rgba(150, 200, 240, 0.55)" />
        <line x1="0" y1="-4" x2="0" y2="4" stroke="rgba(150, 200, 240, 0.55)" />
        <line x1="55" y1="-3" x2="55" y2="3" stroke="rgba(150, 200, 240, 0.4)" />
        <line x1="110" y1="-4" x2="110" y2="4" stroke="rgba(150, 200, 240, 0.55)" />
        <text x="0" y="15" font-size="9" fill="#7e94ad">0</text>
        <text x="110" y="15" font-size="9" fill="#7e94ad" text-anchor="end">500m</text>
      </g>
      <text v-if="caption" :x="vbBox.w / 2" :y="vbBox.h * 0.06" text-anchor="middle" font-size="10" fill="#7e94ad" letter-spacing="1">{{ caption }}</text>
      </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.scene { position: relative; width: 100%; height: 100%; overflow: hidden; display: flex; align-items: center; justify-content: center; }
 .scene-frame { position: relative; }
.scene-frame svg { display: block; width: 100%; height: 100%; }

</style>
