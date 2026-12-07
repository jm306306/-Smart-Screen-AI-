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
interface SArea { d: string; label?: string; labelAt?: { x: number; y: number }; tone?: 'water' | 'yard' | 'field' | 'pit' | 'apron' | 'green' | 'forest' | 'pasture' }
interface SBlock { x: number; y: number; w: number; h: number; label?: string; kind?: 'bld' | 'runway' | 'bus' | 'tank' | 'cab' | 'platform' | 'gate'; status?: Tone; /** 2.5D 拉伸高度（px）：楼宇/厂房用，绘出顶面与两侧墙面 */ hgt?: number }
interface SPath { d: string; label?: string; labelAt?: { x: number; y: number }; dashed?: boolean; tone?: 'road' | 'flow' | 'track' | 'align' }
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
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 40 L 960 40 L 960 900 L 40 900 Z', tone: 'yard' },
    { d: 'M 70 100 L 430 100 L 430 500 L 70 500 Z', tone: 'pit' },
    { d: 'M 470 100 L 930 100 L 930 500 L 470 500 Z', tone: 'field' },
    { d: 'M 70 540 L 620 540 L 620 870 L 70 870 Z', tone: 'forest' },
    { d: 'M 650 540 L 930 540 L 930 760 L 650 760 Z', tone: 'pasture' },
  ],
  blocks: [
    { x: 105, y: 190, w: 150, h: 80, kind: 'bld', label: '居民 A 区', status: 'ok', hgt: 24 },
    { x: 275, y: 190, w: 120, h: 80, kind: 'bld', label: '居民 B 区', status: 'ok', hgt: 18 },
    { x: 105, y: 320, w: 120, h: 70, kind: 'bld', label: '居民 C 区', status: 'ok', hgt: 16 },
    { x: 260, y: 320, w: 110, h: 60, kind: 'bld', label: '社区学校', status: 'ok', hgt: 12 },
    { x: 300, y: 405, w: 80, h: 40, kind: 'cab', label: '小区调压柜', status: 'ok' },
    { x: 510, y: 200, w: 220, h: 110, kind: 'bld', label: '商业综合体', status: 'ok', hgt: 28 },
    { x: 770, y: 190, w: 110, h: 90, kind: 'bld', label: '写字楼 A', status: 'ok', hgt: 30 },
    { x: 770, y: 310, w: 110, h: 80, kind: 'bld', label: '写字楼 B', status: 'ok', hgt: 22 },
    { x: 510, y: 350, w: 120, h: 45, kind: 'cab', label: '商业调压站', status: 'ok' },
    { x: 110, y: 620, w: 180, h: 90, kind: 'bld', label: '工业用户 1', status: 'ok', hgt: 18 },
    { x: 330, y: 610, w: 240, h: 100, kind: 'bld', label: '工业用户 2', status: 'warn', hgt: 22 },
    { x: 110, y: 760, w: 130, h: 45, kind: 'cab', label: '工业计量站', status: 'ok' },
    { x: 330, y: 760, w: 180, h: 50, kind: 'bld', label: '热电厂', status: 'ok', hgt: 12 },
    { x: 700, y: 590, w: 160, h: 90, kind: 'bld', label: 'CNG 母站', status: 'ok', hgt: 10 },
    { x: 700, y: 710, w: 100, h: 45, kind: 'cab', label: '加气站', status: 'ok' },
    { x: 865, y: 590, w: 55, h: 100, kind: 'cab', label: '瓶组', status: 'ok' },
    { x: 430, y: 505, w: 140, h: 45, kind: 'cab', label: '城市门站', status: 'ok' },
  ],
  paths: [
    { d: 'M 90 530 L 430 530', tone: 'flow', label: '', labelAt: { x: 250, y: 520 } },
    { d: 'M 570 530 L 910 530', tone: 'flow' },
    { d: 'M 350 530 L 350 445', tone: 'flow' },
    { d: 'M 570 530 L 570 395', tone: 'flow' },
    { d: 'M 250 530 L 250 610', tone: 'flow' },
    { d: 'M 760 530 L 760 590', tone: 'flow' },
  ],
  nodes: [],
  texts: [
    { x: 90, y: 135, text: '居民区 · 12.8 万户 · 42%', size: 12, tone: 'value' },
    { x: 490, y: 135, text: '商业区 · 1,260 户 · 21%', size: 12, tone: 'value' },
    { x: 90, y: 575, text: '工业区 · 31%', size: 12, tone: 'value' },
    { x: 670, y: 575, text: 'CNG · 6%', size: 12, tone: 'value' },
    { x: 70, y: 480, text: '门站来气 · 42.6 万m³/d', size: 10, tone: 'hint' },
    { x: 930, y: 70, text: '当前负荷 68% · 今日峰值 52.3 万m³', size: 11, tone: 'hint', anchor: 'end' },
    { x: 430, y: 575, text: '2.6 MPa', size: 10, tone: 'hint' },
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
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1000 L 40 1000 Z', tone: 'field' },
    { d: 'M 60 120 L 470 120 L 500 400 L 80 428 Z', tone: 'forest', label: '北山重点林区', labelAt: { x: 80, y: 148 } },
    { d: 'M 510 120 L 940 120 L 920 384 L 520 404 Z', tone: 'forest', label: '南岭林区', labelAt: { x: 530, y: 148 } },
    { d: 'M 60 460 L 390 448 L 410 660 L 70 670 Z', tone: 'forest', label: '西源一般林区', labelAt: { x: 80, y: 488 } },
    { d: 'M 430 460 L 610 460 L 618 660 L 440 668 Z', tone: 'water', label: '东湖水源', labelAt: { x: 448, y: 488 } },
    { d: 'M 640 460 L 790 460 L 790 660 L 640 660 Z', tone: 'apron', label: '防火物资区', labelAt: { x: 650, y: 488 } },
    { d: 'M 810 460 L 940 460 L 940 660 L 810 660 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 70 440 L 930 440', tone: 'flow', label: '防火隔离带 · 宽 30m', labelAt: { x: 430, y: 432 } },
    { d: 'M 490 130 L 490 438', tone: 'flow' },
    { d: 'M 120 140 L 160 420 L 150 640', tone: 'align', dashed: true, label: '巡护线', labelAt: { x: 168, y: 418 } },
    { d: 'M 700 140 L 690 420 L 700 650', tone: 'align', dashed: true },
    { d: 'M 866 520 L 866 690', tone: 'flow' },
  ],
  blocks: [
    { x: 790, y: 236, w: 110, h: 64, kind: 'platform', label: '停机坪', status: 'ok', hgt: 4 },
    { x: 160, y: 296, w: 76, h: 46, kind: 'gate', label: '入山卡口', status: 'ok', hgt: 6 },
    { x: 650, y: 520, w: 130, h: 70, kind: 'cab', label: '防火物资库', status: 'warn', hgt: 8 },
    { x: 812, y: 520, w: 110, h: 70, kind: 'bld', label: '指挥中心', status: 'ok', hgt: 10 },
    { x: 60, y: 706, w: 200, h: 80, kind: 'bld', label: '扑火队营房', status: 'ok', hgt: 10 },
    { x: 280, y: 706, w: 180, h: 80, kind: 'cab', label: '消防水车 6 辆', status: 'ok', hgt: 8 },
    { x: 480, y: 706, w: 150, h: 80, kind: 'gate', label: '林火检查站', status: 'ok', hgt: 6 },
    { x: 650, y: 706, w: 250, h: 80, kind: 'bld', label: '林火监控中心', status: 'ok', hgt: 10 },
  ],
  nodes: [
    { x: 250, y: 250, label: '北山瞭望塔', status: 'ok', r: 6 },
    { x: 640, y: 290, label: '南岭瞭望塔', status: 'warn', r: 6 },
    { x: 520, y: 580, label: '东湖取水点', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '火险分区 · 隔离带与防火资源', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '瞭望 2 座 / 卡口 4 处 / 视频 38 路', size: 10, tone: 'hint', anchor: 'end' },
    { x: 524, y: 424, text: 'Ⅰ级火险 · 可燃物载量 18 t/hm²', size: 10, tone: 'value' },
    { x: 60, y: 812, text: '火险等级 Ⅰ 级（红）· 热点 0 · 火情 0 · 隔离带完好 96% · 扑火队待命 2 支 42 人', size: 11, tone: 'value' },
  ],
};

/** 巡护管理：巡护线路、打卡点、护林站与事件点 */
const FOREST_PATROL: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1000 L 40 1000 Z', tone: 'field' },
    { d: 'M 60 120 L 470 120 L 496 400 L 80 424 Z', tone: 'forest', label: '北山巡护区', labelAt: { x: 80, y: 148 } },
    { d: 'M 512 120 L 940 120 L 918 386 L 522 406 Z', tone: 'forest', label: '南岭巡护区', labelAt: { x: 532, y: 148 } },
    { d: 'M 60 458 L 400 446 L 420 650 L 70 660 Z', tone: 'forest', label: '西源巡护区', labelAt: { x: 80, y: 486 } },
    { d: 'M 440 458 L 610 458 L 618 650 L 450 658 Z', tone: 'water', label: '东湖水面', labelAt: { x: 448, y: 486 } },
  ],
  paths: [
    { d: 'M 70 690 L 930 690', tone: 'road', label: '林区主路 · 巡护车通行', labelAt: { x: 400, y: 682 } },
    { d: 'M 120 150 L 300 300 L 320 520 L 200 680', tone: 'align', dashed: true, label: '巡护线 01', labelAt: { x: 306, y: 330 } },
    { d: 'M 560 150 L 740 300 L 720 520 L 760 680', tone: 'align', dashed: true, label: '巡护线 02', labelAt: { x: 746, y: 330 } },
    { d: 'M 100 500 L 260 600 L 300 680', tone: 'align', dashed: true },
    { d: 'M 700 470 L 760 580 L 800 680', tone: 'align', dashed: true },
  ],
  blocks: [
    { x: 110, y: 320, w: 140, h: 66, kind: 'bld', label: '北山护林站', status: 'ok', hgt: 10 },
    { x: 700, y: 520, w: 150, h: 70, kind: 'bld', label: '南岭护林站', status: 'ok', hgt: 10 },
    { x: 60, y: 720, w: 160, h: 76, kind: 'bld', label: '西源护林站', status: 'ok', hgt: 10 },
    { x: 250, y: 720, w: 150, h: 76, kind: 'cab', label: '无人机机巢', status: 'ok', hgt: 8 },
    { x: 430, y: 720, w: 190, h: 76, kind: 'cab', label: '巡护调度中心', status: 'ok', hgt: 8 },
    { x: 650, y: 720, w: 250, h: 76, kind: 'cab', label: '卡口 01–12 值守点', status: 'ok', hgt: 6 },
  ],
  nodes: [
    { x: 300, y: 320, label: '巡护员 01', status: 'ok', r: 5 },
    { x: 330, y: 240, label: '巡护员 02', status: 'ok', r: 5 },
    { x: 600, y: 250, label: '巡护员 03', status: 'ok', r: 5 },
    { x: 800, y: 340, label: '巡护员 04', status: 'ok', r: 5 },
    { x: 250, y: 590, label: '巡护员 05', status: 'warn', r: 5 },
    { x: 700, y: 600, label: '巡护员 06', status: 'ok', r: 5 },
    { x: 620, y: 360, label: '疑似盗伐点', status: 'fault', r: 6 },
  ],
  texts: [
    { x: 60, y: 62, text: '巡护路线 · 打卡点与事件', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '护林员 46 人 / 无人机 4 架 / 卡口 12 处', size: 10, tone: 'hint', anchor: 'end' },
    { x: 634, y: 396, text: '事件 · 疑似盗伐（已派单）', size: 10, tone: 'value' },
    { x: 60, y: 812, text: '今日巡护里程 386 km · 打卡完成率 96.2% · 事件 3 起（盗伐 1 / 火情疑点 1 / 救助 1）· 无人机架次 18', size: 11, tone: 'value' },
  ],
};

/** 畜牧存栏：牧场分区、圈舍、饮水点与轮牧方向 */
const FOREST_LIVESTOCK: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1000 L 40 1000 Z', tone: 'field' },
    { d: 'M 60 120 L 470 120 L 496 380 L 80 404 Z', tone: 'forest', label: '北山草场', labelAt: { x: 80, y: 148 } },
    { d: 'M 512 120 L 940 120 L 918 364 L 522 384 Z', tone: 'forest', label: '南岭草场', labelAt: { x: 532, y: 148 } },
    { d: 'M 60 430 L 940 430 L 940 690 L 60 690 Z', tone: 'yard' },
  ],
  paths: [
    { d: 'M 70 410 L 930 410', tone: 'road', label: '场区道路', labelAt: { x: 470, y: 402 } },
    { d: 'M 520 200 L 520 400', tone: 'flow' },
    { d: 'M 70 700 L 930 700', tone: 'road', label: '牲畜转运通道 · 限速 15', labelAt: { x: 420, y: 692 } },
    { d: 'M 240 520 L 240 670', tone: 'flow' },
    { d: 'M 760 520 L 760 670', tone: 'flow' },
  ],
  blocks: [
    { x: 90, y: 470, w: 180, h: 78, kind: 'bld', label: '牛舍 B-1', status: 'ok', hgt: 10 },
    { x: 300, y: 470, w: 180, h: 78, kind: 'bld', label: '牛舍 B-2', status: 'ok', hgt: 10 },
    { x: 520, y: 470, w: 160, h: 78, kind: 'bld', label: '羊舍 Y-1', status: 'ok', hgt: 10 },
    { x: 700, y: 470, w: 160, h: 78, kind: 'bld', label: '羊舍 Y-2', status: 'warn', hgt: 10 },
    { x: 90, y: 596, w: 180, h: 78, kind: 'cab', label: '饲料库 / 青贮窖', status: 'ok', hgt: 8 },
    { x: 300, y: 596, w: 180, h: 78, kind: 'cab', label: '挤奶厅 / 冷藏', status: 'ok', hgt: 8 },
    { x: 520, y: 596, w: 160, h: 78, kind: 'bld', label: '兽医室', status: 'ok', hgt: 8 },
    { x: 700, y: 596, w: 160, h: 78, kind: 'gate', label: '检疫消毒站', status: 'ok', hgt: 6 },
    { x: 60, y: 730, w: 220, h: 80, kind: 'cab', label: '活畜交易区', status: 'ok', hgt: 8 },
    { x: 300, y: 730, w: 180, h: 80, kind: 'tank', label: '粪污处理站', status: 'ok', hgt: 4 },
    { x: 500, y: 730, w: 400, h: 80, kind: 'bld', label: '养殖调度中心 / 溯源机房', status: 'ok', hgt: 10 },
  ],
  nodes: [
    { x: 200, y: 270, label: '牛群 A · 126 头', status: 'ok', r: 6 },
    { x: 700, y: 250, label: '羊群 B · 380 只', status: 'ok', r: 6 },
    { x: 430, y: 290, label: '饮水点 01', status: 'ok', r: 4 },
    { x: 240, y: 350, label: '饮水点 02', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '存栏分布 · 棚圈与检疫', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '存栏 12,480 头只 / 耳标 98.6%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 600, y: 330, text: '南岭草场 · 载畜 1.2 头/hm²', size: 10, tone: 'value' },
    { x: 60, y: 820, text: '存栏 牛 3,860 头 / 羊 8,620 只 · 今日出栏 126 · 耳标 12,306（98.6%）· 检疫合格 100%', size: 11, tone: 'value' },
  ],
};

/** 生态分析：生态用地、湿地、碳汇样地与生物多样性监测 */
const FOREST_ECOLOGY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1240 L 40 1240 Z', tone: 'field' },
    { d: 'M 60 120 L 330 120 L 348 384 L 80 404 Z', tone: 'forest', label: '针叶林', labelAt: { x: 80, y: 148 } },
    { d: 'M 360 120 L 640 120 L 650 384 L 372 404 Z', tone: 'forest', label: '阔叶林', labelAt: { x: 380, y: 148 } },
    { d: 'M 664 120 L 940 120 L 920 384 L 676 404 Z', tone: 'forest', label: '针阔混交林', labelAt: { x: 684, y: 148 } },
    { d: 'M 60 440 L 380 440 L 396 650 L 70 660 Z', tone: 'water', label: '东湖湿地', labelAt: { x: 78, y: 466 } },
    { d: 'M 410 440 L 700 440 L 706 650 L 420 658 Z', tone: 'forest', label: '退化林修复区', labelAt: { x: 422, y: 466 } },
    { d: 'M 720 440 L 940 440 L 940 660 L 720 660 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 70 676 L 930 676', tone: 'road', label: '样地巡检路', labelAt: { x: 780, y: 668 } },
    { d: 'M 340 240 L 360 400 L 356 640', tone: 'align', dashed: true },
    { d: 'M 640 240 L 655 400 L 660 640', tone: 'align', dashed: true },
  ],
  blocks: [
    { x: 740, y: 460, w: 170, h: 70, kind: 'bld', label: '水文站 / 水质', status: 'ok', hgt: 8 },
    { x: 740, y: 556, w: 170, h: 70, kind: 'bld', label: '苗圃 / 育种', status: 'ok', hgt: 8 },
    { x: 60, y: 714, w: 220, h: 80, kind: 'bld', label: '生态监测中心', status: 'ok', hgt: 10 },
    { x: 300, y: 714, w: 160, h: 76, kind: 'cab', label: '气象观测站', status: 'ok', hgt: 6 },
    { x: 480, y: 714, w: 160, h: 76, kind: 'cab', label: '土壤墒情站', status: 'ok', hgt: 6 },
    { x: 660, y: 714, w: 180, h: 76, kind: 'cab', label: '鸟类监测点', status: 'ok', hgt: 6 },
    { x: 60, y: 860, w: 240, h: 100, kind: 'bld', label: '苗圃温室 / 组培', status: 'ok', hgt: 10 },
    { x: 330, y: 860, w: 230, h: 100, kind: 'cab', label: '林下经济基地', status: 'ok', hgt: 6 },
    { x: 590, y: 860, w: 160, h: 100, kind: 'cab', label: '碳汇计量站', status: 'ok', hgt: 8 },
    { x: 780, y: 860, w: 160, h: 100, kind: 'cab', label: '防火物资库', status: 'ok', hgt: 8 },
  ],
  nodes: [
    { x: 800, y: 270, label: '碳通量塔', status: 'ok', r: 6 },
    { x: 180, y: 300, label: '样地 P-01', status: 'ok', r: 4 },
    { x: 480, y: 300, label: '样地 P-02', status: 'ok', r: 4 },
    { x: 790, y: 340, label: '样地 P-03', status: 'warn', r: 4 },
    { x: 220, y: 560, label: '水位/水质在线', status: 'ok', r: 5 },
    { x: 560, y: 580, label: '补植 3,200 株', status: 'warn', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '林种结构 · 碳汇与生态监测', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '覆盖率 68.4% / 碳汇 4.2 万tCO₂e', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 1060, text: '森林覆盖率 68.4% · 蓄积 286 万m³ · 年碳汇 4.2 万tCO₂e · 湿地水质 Ⅲ 类 · 生物多样性指数 3.86', size: 11, tone: 'value' },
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
    { x: 424, y: 158, text: '0.6 MPa · 中压蒸汽', size: 10, tone: 'value' },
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


/** 化工装置运行：常减压 / 催化裂化 / 乙烯三套装置、加热炉、塔器、压缩机与公用工程 */
const CHEM_UNIT: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1080 L 40 1080 Z', tone: 'yard' },
    { d: 'M 60 116 L 336 116 L 336 566 L 60 566 Z', tone: 'field', label: '常减压装置', labelAt: { x: 70, y: 140 } },
    { d: 'M 356 116 L 632 116 L 632 566 L 356 566 Z', tone: 'pit', label: '催化裂化', labelAt: { x: 366, y: 140 } },
    { d: 'M 652 116 L 940 116 L 940 566 L 652 566 Z', tone: 'field', label: '乙烯裂解', labelAt: { x: 662, y: 140 } },
    { d: 'M 60 600 L 470 600 L 470 880 L 60 880 Z', tone: 'pit', label: '中间罐区', labelAt: { x: 70, y: 624 } },
    { d: 'M 490 600 L 940 600 L 940 880 L 490 880 Z', tone: 'apron', label: '公用工程', labelAt: { x: 500, y: 624 } },
  ],
  blocks: [
    { x: 96, y: 200, w: 74, h: 74, kind: 'tank', label: '常压塔', status: 'ok', hgt: 8 },
    { x: 190, y: 200, w: 62, h: 62, kind: 'tank', label: '减压塔', status: 'ok', hgt: 6 },
    { x: 96, y: 330, w: 150, h: 62, kind: 'bld', label: '加热炉 F-101', status: 'ok', hgt: 14 },
    { x: 96, y: 440, w: 150, h: 58, kind: 'cab', label: '换热网络', status: 'ok', hgt: 8 },
    { x: 392, y: 196, w: 84, h: 84, kind: 'tank', label: '反应器', status: 'ok', hgt: 8 },
    { x: 500, y: 196, w: 84, h: 84, kind: 'tank', label: '再生器', status: 'ok', hgt: 8 },
    { x: 392, y: 330, w: 190, h: 62, kind: 'bld', label: '主风机房', status: 'ok', hgt: 14 },
    { x: 392, y: 440, w: 190, h: 58, kind: 'cab', label: '烟气脱硫', status: 'ok', hgt: 8 },
    { x: 690, y: 196, w: 118, h: 62, kind: 'bld', label: '裂解炉', status: 'ok', hgt: 18 },
    { x: 828, y: 196, w: 74, h: 74, kind: 'tank', label: '分离塔', status: 'ok', hgt: 8 },
    { x: 690, y: 330, w: 210, h: 62, kind: 'bld', label: '压缩机组', status: 'warn', hgt: 14 },
    { x: 690, y: 440, w: 210, h: 58, kind: 'cab', label: '冷区 / 深冷', status: 'ok', hgt: 8 },
    { x: 96, y: 680, w: 150, h: 66, kind: 'bld', label: '控制室', status: 'ok', hgt: 10 },
    { x: 270, y: 668, w: 88, h: 88, kind: 'tank', label: 'T-501', status: 'ok', hgt: 8 },
    { x: 374, y: 668, w: 88, h: 88, kind: 'tank', label: 'T-502', status: 'ok', hgt: 8 },
    { x: 270, y: 782, w: 192, h: 62, kind: 'cab', label: '中间泵房 P-3', status: 'ok', hgt: 8 },
    { x: 530, y: 660, w: 170, h: 62, kind: 'bld', label: '循环水站', status: 'ok', hgt: 10 },
    { x: 730, y: 660, w: 170, h: 62, kind: 'bld', label: '35kV 变电站', status: 'ok', hgt: 10 },
    { x: 530, y: 760, w: 170, h: 58, kind: 'cab', label: '蒸汽计量间', status: 'ok', hgt: 8 },
    { x: 730, y: 760, w: 170, h: 58, kind: 'cab', label: '空压站', status: 'ok', hgt: 8 },
  ],
  paths: [
    { d: 'M 336 300 L 356 300', tone: 'flow' },
    { d: 'M 632 300 L 652 300', tone: 'flow' },
    { d: 'M 170 262 L 170 330', tone: 'flow', label: '常压渣油', labelAt: { x: 176, y: 292 } },
    { d: 'M 476 280 L 500 280', tone: 'flow' },
    { d: 'M 750 258 L 750 330', tone: 'flow' },
    { d: 'M 60 566 L 940 566', tone: 'flow', label: '工艺管廊 DN400', labelAt: { x: 700, y: 552 } },
    { d: 'M 60 596 L 940 596', tone: 'align', dashed: true },
    { d: 'M 420 560 L 420 660', tone: 'flow' },
  ],
  nodes: [
    { x: 170, y: 262, status: 'ok', r: 5 },
    { x: 488, y: 280, status: 'ok', r: 5 },
    { x: 750, y: 330, status: 'warn', r: 6 },
    { x: 420, y: 660, status: 'ok', r: 5 },
    { x: 890, y: 640, status: 'idle', r: 6, label: '火炬' },
  ],
  texts: [
    { x: 60, y: 66, text: '三套装置负荷 · 加热炉与机泵', size: 11, tone: 'label' },
    { x: 940, y: 66, text: 'DCS / APC 实时 · 5s', size: 10, tone: 'hint', anchor: 'end' },
    { x: 256, y: 372, text: '365℃ · 91.2%', size: 10, tone: 'value' },
    { x: 690, y: 288, text: '78% · 排烟 168℃', size: 10, tone: 'value' },
    { x: 60, y: 920, text: '在产 12 套 · 总负荷 86% · 平稳率 98.6% · 非计划停工 0 次', size: 11, tone: 'value' },
  ],
};

/** 化工罐区：防火堤内罐组、球罐、泵区与装卸鹤位，按介质与液位着色 */
const CHEM_TANK: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1080 L 40 1080 Z', tone: 'yard' },
    { d: 'M 70 120 L 556 120 L 556 620 L 70 620 Z', tone: 'pit', label: '一号防火堤', labelAt: { x: 80, y: 144 } },
    { d: 'M 580 120 L 930 120 L 930 620 L 580 620 Z', tone: 'pit', label: '二号防火堤', labelAt: { x: 590, y: 144 } },
    { d: 'M 70 660 L 556 660 L 556 900 L 70 900 Z', tone: 'field', label: '泵区 / 计量', labelAt: { x: 80, y: 684 } },
    { d: 'M 580 660 L 930 660 L 930 900 L 580 900 Z', tone: 'apron', label: '装卸车区', labelAt: { x: 590, y: 684 } },
  ],
  blocks: [
    { x: 100, y: 196, w: 96, h: 96, kind: 'tank', label: 'T-101 汽油', status: 'ok', hgt: 10 },
    { x: 226, y: 196, w: 96, h: 96, kind: 'tank', label: 'T-102 汽油', status: 'ok', hgt: 10 },
    { x: 352, y: 196, w: 96, h: 96, kind: 'tank', label: 'T-103 柴油', status: 'ok', hgt: 10 },
    { x: 100, y: 356, w: 96, h: 96, kind: 'tank', label: 'T-104 柴油', status: 'ok', hgt: 10 },
    { x: 226, y: 356, w: 96, h: 96, kind: 'tank', label: 'T-105 甲醇', status: 'warn', hgt: 10 },
    { x: 352, y: 356, w: 96, h: 96, kind: 'tank', label: 'T-106 甲醇', status: 'ok', hgt: 10 },
    { x: 100, y: 496, w: 150, h: 62, kind: 'cab', label: '罐根阀组', status: 'ok', hgt: 6 },
    { x: 300, y: 496, w: 150, h: 62, kind: 'cab', label: '氮封间', status: 'ok', hgt: 6 },
    { x: 610, y: 196, w: 108, h: 108, kind: 'tank', label: 'S-01 液氨', status: 'fault', hgt: 12 },
    { x: 760, y: 196, w: 108, h: 108, kind: 'tank', label: 'S-02 液氨', status: 'ok', hgt: 12 },
    { x: 610, y: 356, w: 258, h: 96, kind: 'bld', label: '丙烯罐组', status: 'ok', hgt: 10 },
    { x: 610, y: 496, w: 258, h: 62, kind: 'cab', label: '泡沫站 / 消防水', status: 'ok', hgt: 6 },
    { x: 100, y: 720, w: 140, h: 62, kind: 'bld', label: '泵房 P-1', status: 'ok', hgt: 10 },
    { x: 270, y: 720, w: 140, h: 62, kind: 'bld', label: '泵房 P-2', status: 'ok', hgt: 10 },
    { x: 116, y: 812, w: 400, h: 62, kind: 'cab', label: '贸易计量 · 质量流量计', status: 'ok', hgt: 6 },
    { x: 600, y: 720, w: 300, h: 60, kind: 'cab', label: '鹤位 1# / 2#', status: 'ok' },
    { x: 600, y: 800, w: 300, h: 60, kind: 'cab', label: '鹤位 3# / 4#', status: 'warn' },
  ],
  paths: [
    { d: 'M 196 292 L 196 356', tone: 'flow' },
    { d: 'M 322 292 L 322 356', tone: 'flow' },
    { d: 'M 448 292 L 448 356', tone: 'flow' },
    { d: 'M 274 452 L 274 496', tone: 'flow' },
    { d: 'M 664 304 L 760 250', tone: 'flow' },
    { d: 'M 556 480 L 610 480', tone: 'flow', label: '外输', labelAt: { x: 566, y: 466 } },
    { d: 'M 380 660 L 380 720', tone: 'flow' },
    { d: 'M 556 760 L 600 750', tone: 'flow' },
    { d: 'M 70 940 L 930 940', tone: 'road', label: '消防通道 · 环形', labelAt: { x: 500, y: 928 } },
  ],
  nodes: [
    { x: 664, y: 304, status: 'fault', r: 6 },
    { x: 380, y: 720, status: 'ok', r: 5 },
    { x: 600, y: 750, status: 'warn', r: 5 },
    { x: 880, y: 918, status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 66, text: '罐区液位 · 防火堤与装卸', size: 11, tone: 'label' },
    { x: 940, y: 66, text: '雷达液位计 · 30s', size: 10, tone: 'hint', anchor: 'end' },
    { x: 100, y: 172, text: '汽油 2×5,000m³', size: 9, tone: 'hint' },
    { x: 610, y: 172, text: '液氨 2×2,000m³', size: 9, tone: 'hint' },
    { x: 116, y: 902, text: '外发 3,860 t/d · 计量 0.2 级', size: 10, tone: 'value' },
    { x: 60, y: 980, text: '储罐 46 座 · 总库容 18.6 万m³ · 高液位 2 座 · 氮封压力 0.6kPa', size: 11, tone: 'value' },
  ],
};

/** 化工危化品：甲/乙/剧毒库分区、车辆路线、门禁地磅与洗消应急 */
const CHEM_HAZMAT: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1080 L 40 1080 Z', tone: 'yard' },
    { d: 'M 60 140 L 340 140 L 340 500 L 60 500 Z', tone: 'pit', label: '甲类库区', labelAt: { x: 70, y: 164 } },
    { d: 'M 360 140 L 640 140 L 640 500 L 360 500 Z', tone: 'field', label: '乙类库区', labelAt: { x: 370, y: 164 } },
    { d: 'M 660 140 L 940 140 L 940 500 L 660 500 Z', tone: 'apron', label: '剧毒 / 危废', labelAt: { x: 670, y: 164 } },
    { d: 'M 60 540 L 600 540 L 600 820 L 60 820 Z', tone: 'apron', label: '装卸 / 待检', labelAt: { x: 70, y: 564 } },
    { d: 'M 620 540 L 940 540 L 940 820 L 620 820 Z', tone: 'field', label: '洗消 / 应急', labelAt: { x: 630, y: 564 } },
  ],
  blocks: [
    { x: 90, y: 220, w: 220, h: 76, kind: 'bld', label: '甲类库 A-1', status: 'ok', hgt: 12 },
    { x: 90, y: 330, w: 220, h: 76, kind: 'bld', label: '甲类库 A-2', status: 'ok', hgt: 12 },
    { x: 90, y: 420, w: 220, h: 56, kind: 'cab', label: '可燃气体探头 GDS', status: 'ok', hgt: 6 },
    { x: 390, y: 220, w: 220, h: 76, kind: 'bld', label: '乙类库 B-1', status: 'ok', hgt: 12 },
    { x: 390, y: 330, w: 220, h: 76, kind: 'bld', label: '乙类库 B-2', status: 'warn', hgt: 12 },
    { x: 390, y: 420, w: 220, h: 56, kind: 'cab', label: '防爆叉车充电间', status: 'ok', hgt: 6 },
    { x: 690, y: 220, w: 220, h: 76, kind: 'bld', label: '剧毒库 C-1 双人双锁', status: 'ok', hgt: 12 },
    { x: 690, y: 330, w: 220, h: 76, kind: 'bld', label: '危废暂存库', status: 'warn', hgt: 12 },
    { x: 690, y: 420, w: 220, h: 56, kind: 'cab', label: '视频 / 门磁', status: 'ok', hgt: 6 },
    { x: 90, y: 600, w: 230, h: 64, kind: 'cab', label: '地磅 · 门禁', status: 'ok' },
    { x: 350, y: 600, w: 220, h: 64, kind: 'cab', label: '装卸鹤位 ×4', status: 'ok' },
    { x: 90, y: 700, w: 480, h: 60, kind: 'cab', label: '待检 / 空车停放', status: 'ok' },
    { x: 650, y: 600, w: 270, h: 64, kind: 'bld', label: '洗消站', status: 'ok', hgt: 10 },
    { x: 650, y: 690, w: 130, h: 70, kind: 'tank', label: '应急池', status: 'ok', hgt: 4 },
    { x: 800, y: 690, w: 120, h: 70, kind: 'bld', label: '消防泵房', status: 'ok', hgt: 10 },
  ],
  paths: [
    { d: 'M 205 296 L 205 330', tone: 'flow' },
    { d: 'M 500 296 L 500 330', tone: 'flow' },
    { d: 'M 60 660 L 90 632', tone: 'track' },
    { d: 'M 320 632 L 350 632', tone: 'track', label: '重车', labelAt: { x: 326, y: 618 } },
    { d: 'M 570 632 L 650 632', tone: 'track' },
    { d: 'M 205 664 L 205 700', tone: 'align', dashed: true },
    { d: 'M 60 860 L 940 860', tone: 'road', label: '危化品专用通道 · 限速 20', labelAt: { x: 500, y: 848 } },
    { d: 'M 785 728 L 785 770 C 785 790 800 800 820 800', tone: 'flow' },
  ],
  nodes: [
    { x: 320, y: 632, status: 'ok', r: 5 },
    { x: 650, y: 632, status: 'ok', r: 5 },
    { x: 205, y: 700, status: 'warn', r: 5 },
    { x: 850, y: 860, status: 'ok', r: 5, label: '门卫 / 值守' },
  ],
  texts: [
    { x: 60, y: 66, text: '危化品分区 · 出入库与洗消', size: 11, tone: 'label' },
    { x: 940, y: 66, text: 'WMS / 双人双锁 · 实时', size: 10, tone: 'hint', anchor: 'end' },
    { x: 90, y: 196, text: '易燃液体 · 甲类', size: 9, tone: 'hint' },
    { x: 660, y: 196, text: '剧毒 · 腐蚀', size: 9, tone: 'hint' },
    { x: 60, y: 900, text: '在库 38 品种 · 重大危险源 3 处 · 超期 0 项 · 资质待检 2 车', size: 11, tone: 'value' },
  ],
};

/** 化工报警处置：探测器网格、报警点扩散、消防站与应急集合点 */
const CHEM_ALARM: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1240 L 40 1240 Z', tone: 'yard' },
    { d: 'M 60 130 L 600 130 L 600 520 L 60 520 Z', tone: 'field', label: '乙烯装置区', labelAt: { x: 70, y: 154 } },
    { d: 'M 620 130 L 940 130 L 940 520 L 620 520 Z', tone: 'pit', label: '罐区', labelAt: { x: 630, y: 154 } },
    { d: 'M 60 560 L 420 560 L 420 860 L 60 860 Z', tone: 'apron', label: '消防站 / 应急', labelAt: { x: 70, y: 584 } },
    { d: 'M 440 560 L 940 560 L 940 860 L 440 860 Z', tone: 'field', label: '管廊 / 公用', labelAt: { x: 450, y: 584 } },
  ],
  blocks: [
    { x: 90, y: 200, w: 150, h: 66, kind: 'bld', label: '裂解炉', status: 'ok', hgt: 16 },
    { x: 270, y: 200, w: 84, h: 84, kind: 'tank', label: '分离塔', status: 'ok', hgt: 8 },
    { x: 390, y: 200, w: 150, h: 66, kind: 'bld', label: '压缩机组', status: 'fault', hgt: 14 },
    { x: 90, y: 330, w: 210, h: 62, kind: 'cab', label: '冷区 / 深冷', status: 'ok', hgt: 8 },
    { x: 320, y: 330, w: 220, h: 62, kind: 'bld', label: '控制室', status: 'ok', hgt: 10 },
    { x: 660, y: 200, w: 96, h: 96, kind: 'tank', label: 'S-01 液氨', status: 'warn', hgt: 12 },
    { x: 790, y: 200, w: 96, h: 96, kind: 'tank', label: 'S-02 液氨', status: 'ok', hgt: 12 },
    { x: 660, y: 340, w: 230, h: 62, kind: 'cab', label: '罐区泵房', status: 'ok', hgt: 6 },
    { x: 90, y: 620, w: 150, h: 70, kind: 'bld', label: '消防站', status: 'ok', hgt: 12 },
    { x: 260, y: 620, w: 140, h: 70, kind: 'cab', label: '泡沫 / 干粉', status: 'ok' },
    { x: 90, y: 730, w: 310, h: 60, kind: 'cab', label: '应急集合点 A', status: 'ok' },
    { x: 470, y: 620, w: 200, h: 62, kind: 'cab', label: '管廊 B-03', status: 'warn', hgt: 6 },
    { x: 700, y: 620, w: 200, h: 62, kind: 'bld', label: '污水站', status: 'ok', hgt: 8 },
    { x: 470, y: 730, w: 430, h: 60, kind: 'cab', label: '医疗点 / 应急物资库', status: 'ok' },
    { x: 90, y: 800, w: 140, h: 56, kind: 'bld', label: '训练塔', status: 'ok', hgt: 10 },
    { x: 260, y: 800, w: 140, h: 56, kind: 'cab', label: '应急车库', status: 'ok', hgt: 8 },
    { x: 60, y: 900, w: 380, h: 90, kind: 'bld', label: '应急停车场 / 洗消', status: 'ok', hgt: 6 },
    { x: 470, y: 900, w: 300, h: 90, kind: 'tank', label: '事故水池 6,000m³', status: 'ok', hgt: 4 },
    { x: 800, y: 900, w: 120, h: 90, kind: 'bld', label: '物资库', status: 'ok', hgt: 8 },
  ],
  paths: [
    { d: 'M 240 266 L 270 242', tone: 'flow' },
    { d: 'M 354 242 L 390 242', tone: 'flow' },
    { d: 'M 465 266 L 465 330', tone: 'flow', label: '一级报警', labelAt: { x: 473, y: 312 } },
    { d: 'M 610 300 L 660 250', tone: 'flow' },
    { d: 'M 240 690 L 300 690 L 300 730', tone: 'track' },
    { d: 'M 400 760 L 470 760', tone: 'track', label: '消防车通道', labelAt: { x: 408, y: 746 } },
    { d: 'M 60 1050 L 940 1050', tone: 'road', label: '环形消防车道 · 净宽 7m', labelAt: { x: 480, y: 1038 } },
    { d: 'M 392 214 L 556 214 L 576 336 L 470 372 L 386 320 Z', dashed: true, tone: 'align' },
  ],
  nodes: [
    { x: 465, y: 330, status: 'fault', r: 7 },
    { x: 610, y: 300, status: 'warn', r: 6 },
    { x: 354, y: 242, status: 'ok', r: 5 },
    { x: 240, y: 690, status: 'ok', r: 5 },
    { x: 900, y: 1050, status: 'ok', r: 5, label: '应急出口' },
  ],
  texts: [
    { x: 60, y: 66, text: '报警点位 · 扩散与应急资源', size: 11, tone: 'label' },
    { x: 940, y: 66, text: 'GDS / F&G · 3s 推送', size: 10, tone: 'hint', anchor: 'end' },
    { x: 392, y: 402, text: '泄漏扩散影响区 · 下风向 120m', size: 10, tone: 'hint' },
    { x: 60, y: 1150, text: '今日报警 14 起 · 一级 2 起 · 未闭环 3 起 · 平均处置 16min', size: 11, tone: 'value' },
  ],
};

/** 天然气长输：气源—压气站—门站流向，按华北/西北相对方位排布（不是场站设备组态） */
const GAS_LONGHAUL: Scene = {
  vb: '0 0 1000 1000',
  areas: [
    { d: 'M 80 90 L 500 70 L 620 220 L 540 380 L 250 410 L 70 270 Z', tone: 'pit', label: '内蒙古', labelAt: { x: 150, y: 150 } },
    { d: 'M 60 420 L 320 390 L 400 560 L 300 700 L 80 670 Z', tone: 'pit', label: '陕西', labelAt: { x: 115, y: 475 } },
    { d: 'M 380 300 L 600 290 L 660 470 L 570 560 L 410 520 Z', tone: 'field', label: '山西', labelAt: { x: 535, y: 360 } },
    { d: 'M 450 500 L 790 480 L 850 700 L 650 790 L 470 700 Z', tone: 'field', label: '河北', labelAt: { x: 790, y: 500 } },
    { d: 'M 598 556 L 762 556 L 802 662 L 628 676 Z', tone: 'field', label: '北京', labelAt: { x: 700, y: 572 } },
    { d: 'M 792 640 L 902 640 L 916 716 L 802 728 Z', tone: 'field', label: '天津', labelAt: { x: 858, y: 716 } },
    { d: 'M 820 930 L 940 920 L 950 985 L 830 995 Z', tone: 'water' },
  ],
  blocks: [
    { x: 165, y: 250, w: 150, h: 46, kind: 'cab', label: '鄂尔多斯首站', status: 'ok' },
    { x: 345, y: 185, w: 115, h: 40, kind: 'cab', label: '包头分输', status: 'ok' },
    { x: 345, y: 330, w: 130, h: 42, kind: 'cab', label: '呼和浩特分输', status: 'ok' },
    { x: 545, y: 505, w: 135, h: 46, kind: 'cab', label: '张家口压气站', status: 'warn' },
    { x: 125, y: 600, w: 120, h: 44, kind: 'cab', label: '靖边首站', status: 'ok' },
    { x: 390, y: 560, w: 125, h: 42, kind: 'cab', label: '朔州压气站', status: 'ok' },
    { x: 470, y: 648, w: 135, h: 42, kind: 'cab', label: '石家庄分输', status: 'ok' },
    { x: 640, y: 608, w: 130, h: 50, kind: 'cab', label: '北京门站', status: 'ok' },
    { x: 800, y: 650, w: 105, h: 40, kind: 'cab', label: '天津门站', status: 'ok' },
  ],
  paths: [
    { d: 'M 320 268 C 355 290 360 315 355 330', tone: 'flow', label: '蒙西线 DN900', labelAt: { x: 395, y: 305 } },
    { d: 'M 410 305 C 470 380 520 430 550 505', tone: 'flow', label: '2.4 MPa', labelAt: { x: 500, y: 415 } },
    { d: 'M 612 548 C 640 570 650 588 655 606', tone: 'flow' },
    { d: 'M 245 622 C 300 595 340 570 388 572', tone: 'flow', label: '陕京线 DN1000', labelAt: { x: 310, y: 618 } },
    { d: 'M 445 600 C 465 618 470 630 472 646', tone: 'flow', label: '3.6 MPa', labelAt: { x: 508, y: 618 } },
    { d: 'M 605 655 C 622 640 632 628 640 620', tone: 'flow' },
    { d: 'M 770 628 C 788 636 794 642 800 652', tone: 'flow' },
    { d: 'M 185 275 L 90 275 L 90 598', tone: 'flow', label: '长庆气源', labelAt: { x: 100, y: 540 } },
  ],
  nodes: [
    { x: 185, y: 295, label: '', status: 'ok', r: 5 },
    { x: 355, y: 385, label: '', status: 'ok', r: 4 },
    { x: 548, y: 535, label: '', status: 'warn', r: 5 },
    { x: 130, y: 625, label: '', status: 'ok', r: 5 },
    { x: 480, y: 685, label: '', status: 'ok', r: 5 },
    { x: 705, y: 668, label: '', status: 'ok', r: 6 },
    { x: 852, y: 694, label: '', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 70, y: 45, text: '长输气源与流向', size: 14, tone: 'value' },
    { x: 70, y: 70, text: '蒙西线 / 陕京线 → 北京枢纽', size: 11, tone: 'hint' },
    { x: 930, y: 45, text: '总长 1,186 km · 进京 8.6 亿m³/年', size: 11, tone: 'hint', anchor: 'end' },
    { x: 475, y: 300, text: '42.6 万m³/d', size: 10, tone: 'hint' },
    { x: 688, y: 552, text: '1.48 MPa · 压力偏低', size: 10, tone: 'hint' },
    { x: 70, y: 816, text: '黄色：张家口出口压力偏低', size: 10, tone: 'hint' },
  ],
};

/** 园区总览：2.5D 楼宇 + 环形道路 + 门禁/视频点位，回答“园区里有什么、哪里在动” */
const PARK_OVERVIEW: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 40 L 960 40 L 960 900 L 40 900 Z', tone: 'yard' },
    { d: 'M 80 350 L 300 350 L 300 390 L 80 390 Z', tone: 'green', label: '中央绿地', labelAt: { x: 190, y: 375 } },
    { d: 'M 80 300 L 300 300 L 300 345 L 80 345 Z', tone: 'water' },
  ],
  blocks: [
    { x: 120, y: 110, w: 190, h: 100, kind: 'bld', label: 'A栋 · 研发', status: 'ok', hgt: 26 },
    { x: 340, y: 100, w: 170, h: 110, kind: 'bld', label: 'B栋 · 总部', status: 'ok', hgt: 34 },
    { x: 540, y: 120, w: 160, h: 90, kind: 'bld', label: 'C栋 · 招商', status: 'warn', hgt: 22 },
    { x: 730, y: 110, w: 150, h: 110, kind: 'bld', label: 'D栋 · 研发', status: 'ok', hgt: 28 },
    { x: 120, y: 430, w: 230, h: 130, kind: 'bld', label: '智造工厂', status: 'ok', hgt: 14 },
    { x: 390, y: 430, w: 160, h: 100, kind: 'bld', label: '研发中心', status: 'ok', hgt: 20 },
    { x: 600, y: 420, w: 150, h: 120, kind: 'bld', label: '数据中心', status: 'ok', hgt: 24 },
    { x: 390, y: 590, w: 120, h: 70, kind: 'bld', label: '能源站', status: 'ok', hgt: 10 },
    { x: 120, y: 650, w: 150, h: 90, kind: 'bld', label: '员工公寓', status: 'ok', hgt: 22 },
    { x: 300, y: 660, w: 130, h: 70, kind: 'bld', label: '园区食堂', status: 'ok', hgt: 12 },
    { x: 650, y: 620, w: 150, h: 80, kind: 'bld', label: '立体车库', status: 'ok', hgt: 18 },
    { x: 440, y: 45, w: 110, h: 26, kind: 'gate', label: '北门' },
    { x: 440, y: 860, w: 110, h: 26, kind: 'gate', label: '南门' },
    { x: 880, y: 560, w: 26, h: 90, kind: 'gate', label: '东门' },
    { x: 90, y: 560, w: 26, h: 90, kind: 'gate', label: '西门' },
  ],
  paths: [
    { d: 'M 70 410 L 930 410', tone: 'road', label: '园区主干道', labelAt: { x: 500, y: 398 } },
    { d: 'M 500 70 L 500 890', tone: 'road' },
    { d: 'M 70 330 L 930 330 L 930 870 L 70 870 Z', tone: 'road' },
    { d: 'M 70 80 L 930 80', tone: 'align', dashed: true, label: '周界 2.4 km', labelAt: { x: 875, y: 70 } },
    { d: 'M 70 900 L 930 900', tone: 'align', dashed: true },
    { d: 'M 350 500 C 370 530 380 550 390 580', tone: 'flow', label: '物流通道', labelAt: { x: 390, y: 550 } },
  ],
  nodes: [
    { x: 500, y: 70, label: '', status: 'ok', r: 6 },
    { x: 500, y: 880, label: '', status: 'ok', r: 5 },
    { x: 940, y: 610, label: '', status: 'ok', r: 5 },
    { x: 70, y: 610, label: '', status: 'warn', r: 5 },
    { x: 300, y: 410, label: '', status: 'ok', r: 4 },
    { x: 700, y: 410, label: '', status: 'ok', r: 4 },
    { x: 620, y: 350, label: '', status: 'warn', r: 5 },
    { x: 400, y: 700, label: '', status: 'idle', r: 5 },
  ],
  texts: [
    { x: 120, y: 240, text: '入驻 96%', size: 11, tone: 'value' },
    { x: 540, y: 240, text: '待招商 6 组', size: 10, tone: 'hint' },
    { x: 120, y: 770, text: '在产企业 286 家 · 1.86 万人', size: 11, tone: 'value' },
    { x: 600, y: 580, text: 'PUE 1.28', size: 10, tone: 'hint' },
    { x: 900, y: 850, text: '车位 2,860 · 76%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 120, y: 850, text: '● 视频点位 42 路', size: 10, tone: 'hint' },
  ],
};

/** 安防通行：只看门禁、道路、周界与视频覆盖，不重复园区建筑 */
const PARK_SECURITY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 40 L 960 40 L 960 900 L 40 900 Z', tone: 'yard' },
    { d: 'M 300 620 L 800 620 L 800 850 L 300 850 Z', tone: 'pit', label: '访客停车区', labelAt: { x: 550, y: 800 } },
  ],
  blocks: [
    { x: 120, y: 100, w: 180, h: 80, kind: 'bld', label: '安防中心', status: 'ok', hgt: 18 },
    { x: 700, y: 100, w: 180, h: 80, kind: 'bld', label: '门岗 / 警务室', status: 'ok', hgt: 14 },
    { x: 430, y: 420, w: 140, h: 55, kind: 'cab', label: '道闸控制', status: 'ok' },
    { x: 150, y: 820, w: 90, h: 50, kind: 'gate', label: '南门' },
    { x: 440, y: 45, w: 120, h: 26, kind: 'gate', label: '北门' },
    { x: 880, y: 450, w: 26, h: 90, kind: 'gate', label: '东门' },
    { x: 90, y: 450, w: 26, h: 90, kind: 'gate', label: '西门' },
  ],
  paths: [
    { d: 'M 80 360 L 920 360', tone: 'road', label: '主干道', labelAt: { x: 500, y: 348 } },
    { d: 'M 500 70 L 500 360', tone: 'road' },
    { d: 'M 500 360 L 500 890', tone: 'road', label: '访客动线', labelAt: { x: 512, y: 560 } },
    { d: 'M 80 450 L 920 450', tone: 'road' },
    { d: 'M 70 70 L 930 70 L 930 870 L 70 870 Z', tone: 'align', dashed: true, label: '周界 2.4 km', labelAt: { x: 500, y: 890 } },
    { d: 'M 70 780 L 300 780 L 300 540 L 930 540', tone: 'track', dashed: true, label: '巡逻路线', labelAt: { x: 600, y: 528 } },
  ],
  nodes: [
    { x: 500, y: 90, label: '', status: 'ok', r: 6 },
    { x: 190, y: 845, label: '', status: 'ok', r: 6 },
    { x: 895, y: 500, label: '', status: 'ok', r: 5 },
    { x: 103, y: 500, label: '', status: 'warn', r: 5 },
    { x: 300, y: 360, label: '球机 C-12', status: 'ok', r: 4 },
    { x: 700, y: 360, label: '枪机 C-18', status: 'ok', r: 4 },
    { x: 300, y: 540, label: '周界报警', status: 'warn', r: 5 },
    { x: 800, y: 620, label: '消防通道占用', status: 'warn', r: 5 },
    { x: 550, y: 730, label: '访客车位 76%', status: 'idle', r: 5 },
  ],
  texts: [
    { x: 120, y: 240, text: '今日入园 1,280 · 访客 126', size: 12, tone: 'value' },
    { x: 720, y: 240, text: '周界 2.4km · 42 路在线', size: 11, tone: 'hint' },
    { x: 500, y: 640, text: '入园排队 3 人', size: 10, tone: 'value' },
    { x: 300, y: 580, text: '翻越告警 · 已派单', size: 10, tone: 'hint' },
  ],
};

/** 能耗监测：变电站—10kV 馈线—楼宇表计，重点看“电从哪来、耗在哪” */
const PARK_ENERGY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 40 L 960 40 L 960 900 L 40 900 Z', tone: 'yard' },
    { d: 'M 70 420 L 330 420 L 330 760 L 70 760 Z', tone: 'field', label: '配电区', labelAt: { x: 200, y: 720 } },
    { d: 'M 380 90 L 930 90 L 930 400 L 380 400 Z', tone: 'pit', label: '办公区', labelAt: { x: 660, y: 360 } },
    { d: 'M 380 620 L 930 620 L 930 880 L 380 880 Z', tone: 'pit', label: '厂务区', labelAt: { x: 660, y: 840 } },
  ],
  blocks: [
    { x: 120, y: 470, w: 170, h: 110, kind: 'tank', label: '110kV 变电站', status: 'ok', hgt: 16 },
    { x: 430, y: 150, w: 160, h: 90, kind: 'bld', label: 'A栋 1,240kW', status: 'ok', hgt: 22 },
    { x: 660, y: 150, w: 160, h: 90, kind: 'bld', label: 'B栋 1,860kW', status: 'warn', hgt: 22 },
    { x: 430, y: 690, w: 160, h: 80, kind: 'bld', label: '工厂 2,420kW', status: 'ok', hgt: 14 },
    { x: 660, y: 690, w: 160, h: 80, kind: 'bld', label: 'IDC 980kW', status: 'ok', hgt: 18 },
    { x: 440, y: 460, w: 160, h: 60, kind: 'cab', label: '10kV 开闭所', status: 'ok' },
    { x: 690, y: 460, w: 130, h: 60, kind: 'cab', label: '储能 2MWh', status: 'ok' },
    { x: 470, y: 820, w: 130, h: 45, kind: 'cab', label: '光伏 1.2MW', status: 'ok' },
  ],
  paths: [
    { d: 'M 250 580 L 250 545 L 480 545', tone: 'track', label: '10kV 母线', labelAt: { x: 370, y: 530 } },
    { d: 'M 540 520 L 540 245', tone: 'flow', label: 'F1 1,240kW', labelAt: { x: 550, y: 380 } },
    { d: 'M 600 480 L 740 480 L 740 245', tone: 'flow', label: 'F2 1,860kW', labelAt: { x: 745, y: 390 } },
    { d: 'M 480 500 L 510 690', tone: 'flow', label: 'F3 2,420kW', labelAt: { x: 510, y: 610 } },
    { d: 'M 700 500 L 740 690', tone: 'flow', label: 'F4 980kW', labelAt: { x: 750, y: 610 } },
    { d: 'M 770 460 L 770 430', tone: 'flow', label: '储能调峰', labelAt: { x: 810, y: 450 } },
    { d: 'M 540 830 L 540 860', tone: 'flow', label: '光伏反送', labelAt: { x: 590, y: 850 } },
  ],
  nodes: [
    { x: 300, y: 612, label: '总负荷 6.8MW', status: 'ok', r: 7 },
    { x: 540, y: 250, label: 'A栋表计', status: 'ok', r: 4 },
    { x: 740, y: 250, label: 'B栋超 12%', status: 'warn', r: 5 },
    { x: 510, y: 690, label: '工厂表计', status: 'ok', r: 4 },
    { x: 740, y: 690, label: 'IDC 表计', status: 'ok', r: 4 },
    { x: 770, y: 440, label: 'SOC 68%', status: 'ok', r: 5 },
    { x: 540, y: 860, label: '', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 120, y: 430, text: '进线 110kV · 2 路', size: 11, tone: 'hint' },
    { x: 430, y: 115, text: '办公区 3.1MW', size: 11, tone: 'value' },
    { x: 430, y: 650, text: '厂务区 3.4MW', size: 11, tone: 'value' },
  ],
};

/** 企业运行：按地块看企业、产线、排放与物流，和能耗图的“馈线”区分 */
const PARK_ENTERPRISE: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 40 L 960 40 L 960 900 L 40 900 Z', tone: 'yard' },
    { d: 'M 70 90 L 470 90 L 470 390 L 70 390 Z', tone: 'pit', label: 'A 地块', labelAt: { x: 90, y: 120 } },
    { d: 'M 520 90 L 930 90 L 930 390 L 520 390 Z', tone: 'pit', label: 'B 地块', labelAt: { x: 540, y: 120 } },
    { d: 'M 70 430 L 470 430 L 470 700 L 70 700 Z', tone: 'pit', label: 'C 地块', labelAt: { x: 90, y: 460 } },
    { d: 'M 520 430 L 930 430 L 930 700 L 520 700 Z', tone: 'pit', label: 'D 地块', labelAt: { x: 540, y: 460 } },
  ],
  blocks: [
    { x: 120, y: 160, w: 280, h: 140, kind: 'bld', label: '精工制造', status: 'ok', hgt: 16 },
    { x: 570, y: 160, w: 280, h: 140, kind: 'bld', label: '新材料', status: 'ok', hgt: 16 },
    { x: 120, y: 490, w: 280, h: 140, kind: 'bld', label: '智能装备', status: 'ok', hgt: 16 },
    { x: 570, y: 490, w: 280, h: 140, kind: 'bld', label: '生物医药', status: 'warn', hgt: 16 },
    { x: 120, y: 750, w: 150, h: 70, kind: 'bld', label: '危化品库', status: 'fault', hgt: 10 },
    { x: 320, y: 750, w: 150, h: 70, kind: 'bld', label: '污水处理', status: 'ok', hgt: 10 },
    { x: 600, y: 750, w: 150, h: 70, kind: 'bld', label: '物流中心', status: 'ok', hgt: 12 },
    { x: 800, y: 750, w: 80, h: 70, kind: 'cab', label: '门卫', status: 'ok' },
  ],
  paths: [
    { d: 'M 80 410 L 920 410', tone: 'road', label: '物流主路', labelAt: { x: 500, y: 398 } },
    { d: 'M 80 730 L 920 730', tone: 'road', label: '货运通道', labelAt: { x: 500, y: 718 } },
    { d: 'M 490 90 L 490 890', tone: 'road' },
    { d: 'M 340 800 L 340 730 L 490 730', tone: 'flow', label: '原料入厂', labelAt: { x: 295, y: 690 } },
    { d: 'M 490 730 L 620 730 L 620 750', tone: 'flow', label: '成品出园', labelAt: { x: 660, y: 690 } },
  ],
  nodes: [
    { x: 300, y: 140, label: '产线 3/4 运行', status: 'ok', r: 5 },
    { x: 700, y: 140, label: '订单 96%', status: 'ok', r: 5 },
    { x: 300, y: 470, label: '用能正常', status: 'ok', r: 5 },
    { x: 700, y: 470, label: 'VOC 接近上限', status: 'warn', r: 5 },
    { x: 300, y: 840, label: '库存 82%', status: 'ok', r: 4 },
    { x: 400, y: 840, label: 'COD 56', status: 'ok', r: 4 },
    { x: 680, y: 840, label: '车辆 12 台', status: 'idle', r: 4 },
  ],
  texts: [
    { x: 90, y: 75, text: '在产 286 家 · 今日产值 2,168 万', size: 12, tone: 'value' },
    { x: 90, y: 870, text: 'A 精工 · B 新材料 · C 装备 · D 医药', size: 10, tone: 'hint' },
  ],
};

/** 招商服务：楼宇去化与租户，不画道路和摄像头 */
const PARK_INVESTMENT: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 40 L 960 40 L 960 900 L 40 900 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 90, y: 140, w: 190, h: 120, kind: 'bld', label: 'A栋 96%', status: 'ok', hgt: 30 },
    { x: 310, y: 130, w: 190, h: 130, kind: 'bld', label: 'B栋 88%', status: 'ok', hgt: 36 },
    { x: 530, y: 150, w: 190, h: 110, kind: 'bld', label: 'C栋 招商中', status: 'warn', hgt: 24 },
    { x: 750, y: 140, w: 170, h: 120, kind: 'bld', label: 'D栋 54%', status: 'warn', hgt: 20 },
    { x: 90, y: 390, w: 190, h: 110, kind: 'bld', label: 'E栋 92%', status: 'ok', hgt: 24 },
    { x: 310, y: 390, w: 190, h: 110, kind: 'bld', label: 'F栋 100%', status: 'ok', hgt: 28 },
    { x: 530, y: 390, w: 390, h: 110, kind: 'bld', label: '招商中心 / 展厅', status: 'ok', hgt: 12 },
    { x: 90, y: 600, w: 830, h: 150, kind: 'bld', label: '园区配套 / 商业街', status: 'ok', hgt: 14 },
    { x: 110, y: 1000, w: 260, h: 110, kind: 'bld', label: '二期标准厂房', status: 'idle', hgt: 10 },
    { x: 410, y: 1000, w: 260, h: 110, kind: 'bld', label: '人才公寓', status: 'ok', hgt: 24 },
    { x: 700, y: 1000, w: 220, h: 110, kind: 'bld', label: '商业配套', status: 'idle', hgt: 12 },
  ],
  paths: [
    { d: 'M 70 350 L 930 350', tone: 'road' },
    { d: 'M 70 550 L 930 550', tone: 'road' },
    { d: 'M 70 800 L 930 800', tone: 'flow', label: '看房动线', labelAt: { x: 500, y: 788 } },
    { d: 'M 70 930 L 930 930 L 930 1255 L 70 1255 Z', tone: 'align', dashed: true, label: '二期预留用地 3.2万㎡', labelAt: { x: 500, y: 965 } },
  ],
  nodes: [
    { x: 200, y: 200, label: '入驻 42 家', status: 'ok', r: 5 },
    { x: 420, y: 200, label: '空置 12 间', status: 'warn', r: 5 },
    { x: 640, y: 210, label: '意向 6 组', status: 'idle', r: 5 },
  ],
  texts: [
    { x: 90, y: 820, text: '整体去化 92.4% · 平均租金 3.6 元/㎡/日', size: 12, tone: 'value' },
    { x: 90, y: 865, text: 'C 栋 3—5 层待签约 · 可分割 1,200㎡', size: 11, tone: 'hint' },
    { x: 650, y: 560, text: '本月新增签约 8 家', size: 10, tone: 'value' },
    { x: 110, y: 1220, text: '二期预留 3.2万㎡ · 可定制 1,000—8,000㎡', size: 11, tone: 'value' },
    { x: 110, y: 1250, text: '已平整 · 水电到位 · 2027 年 Q2 交付', size: 10, tone: 'hint' },
    
  ],
};

/** 天然气场站总览：站内工艺链（进站—过滤—计量—调压—加臭—出站）与储罐/装车区 */
const GAS_OVERVIEW: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1080 L 40 1080 Z', tone: 'yard' },
    { d: 'M 500 130 L 940 130 L 940 480 L 500 480 Z', tone: 'field' },
  ],
  blocks: [
    { x: 90, y: 150, w: 300, h: 62, kind: 'cab', label: '进站阀组', status: 'ok' },
    { x: 90, y: 256, w: 300, h: 62, kind: 'cab', label: '过滤分离器', status: 'ok' },
    { x: 90, y: 362, w: 300, h: 62, kind: 'cab', label: '计量橇', status: 'ok' },
    { x: 90, y: 468, w: 300, h: 62, kind: 'cab', label: '调压橇', status: 'warn' },
    { x: 90, y: 574, w: 300, h: 62, kind: 'cab', label: '加臭装置', status: 'ok' },
    { x: 90, y: 680, w: 300, h: 62, kind: 'cab', label: '出站阀组', status: 'ok' },
    { x: 560, y: 200, w: 130, h: 94, kind: 'tank', status: 'ok' },
    { x: 750, y: 200, w: 130, h: 94, kind: 'tank', status: 'ok' },
    { x: 560, y: 350, w: 130, h: 98, kind: 'tank', status: 'ok' },
    { x: 750, y: 350, w: 130, h: 98, kind: 'tank', status: 'ok' },
    { x: 520, y: 560, w: 200, h: 108, kind: 'bld', label: '压缩机房', status: 'ok', hgt: 22 },
    { x: 760, y: 560, w: 180, h: 108, kind: 'bld', label: '控制室', status: 'ok', hgt: 16 },
    { x: 520, y: 780, w: 420, h: 108, kind: 'bld', label: '装车区 · 2 鹤位', status: 'ok', hgt: 8 },
  ],
  paths: [
    { d: 'M 240 212 L 240 680', tone: 'flow' },
    { d: 'M 390 393 L 520 393', tone: 'flow' },
    { d: 'M 390 599 L 470 599 L 470 614 L 520 614', tone: 'flow' },
    { d: 'M 716 680 L 716 780', tone: 'flow' },
    { d: 'M 890 400 L 890 720', tone: 'align', dashed: true },
    { d: 'M 60 980 L 940 980', tone: 'road', label: '进站道路', labelAt: { x: 500, y: 968 } },
  ],
  nodes: [
    { x: 240, y: 212, status: 'ok', r: 5 },
    { x: 240, y: 318, status: 'ok', r: 5 },
    { x: 240, y: 424, status: 'ok', r: 5 },
    { x: 240, y: 530, status: 'warn', r: 6 },
    { x: 240, y: 742, status: 'ok', r: 5 },
    { x: 890, y: 720, status: 'idle', r: 6, label: '放空火炬' },
    { x: 78, y: 980, status: 'ok', r: 5, label: '门卫' },
  ],
  texts: [
    { x: 60, y: 66, text: '场站工艺流程 · 进出站计量调压', size: 11, tone: 'label' },
    { x: 940, y: 66, text: 'SCADA 实时 · 5s', size: 11, tone: 'hint', anchor: 'end' },
    { x: 408, y: 176, text: '6.80 MPa', size: 11, tone: 'value' },
    { x: 408, y: 282, text: '6.72 MPa', size: 11, tone: 'value' },
    { x: 408, y: 388, text: '42.6 万m³/d', size: 11, tone: 'value' },
    { x: 408, y: 494, text: '1.56 MPa', size: 11, tone: 'value' },
    { x: 408, y: 652, text: '18 mg/m³', size: 11, tone: 'value' },
    { x: 408, y: 706, text: '1.54 MPa', size: 11, tone: 'value' },
    { x: 625, y: 188, text: '球罐 S-01', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 815, y: 188, text: '球罐 S-02', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 625, y: 338, text: '立式 T-101', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 815, y: 338, text: '立式 T-102', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 500, y: 500, text: '球罐 2×2,000 m³ · 立式 2×5,000 m³', size: 10, tone: 'hint' },
    { x: 520, y: 706, text: '2×1,250 kW · 出口 1.62 MPa', size: 10, tone: 'value' },
    { x: 520, y: 922, text: '装车能力 12 车/日 · 装车压力 0.35 MPa', size: 10, tone: 'hint' },
    { x: 60, y: 1024, text: '处理能力 60 万m³/d · 设计压力 6.3 MPa · 冬季保供 72 万m³/d', size: 11, tone: 'value' },
  ],
};

/** 天然气安全报警：储罐区/阀室/第三方施工的风险点位、泄漏扩散与巡检布控 */
const GAS_SAFETY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 760 L 40 760 Z', tone: 'yard' },
    { d: 'M 40 800 L 960 800 L 960 940 L 40 940 Z', tone: 'field' },
    { d: 'M 300 300 L 520 220 L 700 300 L 700 460 L 520 520 L 300 460 Z', tone: 'pit' },
  ],
  blocks: [
    { x: 130, y: 150, w: 120, h: 118, kind: 'tank', status: 'ok' },
    { x: 280, y: 150, w: 120, h: 118, kind: 'tank', status: 'fault' },
    { x: 430, y: 150, w: 120, h: 118, kind: 'tank', status: 'ok' },
    { x: 580, y: 150, w: 120, h: 118, kind: 'tank', status: 'ok' },
    { x: 770, y: 150, w: 150, h: 118, kind: 'cab', label: '消防水池 2,000m³', status: 'ok' },
    { x: 130, y: 360, w: 200, h: 96, kind: 'bld', label: '压缩机房', status: 'ok', hgt: 18 },
    { x: 360, y: 360, w: 180, h: 96, kind: 'bld', label: '计量间', status: 'ok', hgt: 12 },
    { x: 770, y: 360, w: 150, h: 96, kind: 'bld', label: '消防泵房', status: 'ok', hgt: 14 },
    { x: 120, y: 560, w: 180, h: 76, kind: 'cab', label: '阀室 RV-07', status: 'ok' },
    { x: 340, y: 560, w: 240, h: 76, kind: 'cab', label: '第三方施工 已布控', status: 'warn' },
    { x: 620, y: 560, w: 120, h: 76, kind: 'cab', label: '放空立管', status: 'idle' },
  ],
  paths: [
    { d: 'M 80 700 L 920 700', tone: 'align', dashed: true, label: '巡线通道 · 每日 2 次', labelAt: { x: 500, y: 688 } },
    { d: 'M 340 456 L 340 760', tone: 'align', dashed: true },
    { d: 'M 580 268 L 700 330', tone: 'flow' },
    { d: 'M 460 560 L 460 500', tone: 'flow', dashed: true },
    { d: 'M 60 870 L 940 870', tone: 'track', label: '长输管道 DN900 · 埋深 1.8m · 阴保 -0.92V', labelAt: { x: 500, y: 852 } },
  ],
  nodes: [
    { x: 200, y: 288, status: 'warn', r: 6, label: 'GT-102 12%LEL' },
    { x: 452, y: 300, status: 'fault', r: 6, label: '泄漏点 T-102' },
    { x: 790, y: 300, status: 'ok', r: 5, label: 'GT-104 2%LEL' },
    { x: 566, y: 452, status: 'warn', r: 5, label: '调压橇 1.72MPa' },
    { x: 80, y: 870, status: 'ok', r: 5, label: '阴保桩 CP-12' },
    { x: 900, y: 870, status: 'ok', r: 5, label: 'RTU 在线' },
  ],
  texts: [
    { x: 60, y: 66, text: '风险点位 · 泄漏扩散与布控', size: 11, tone: 'label' },
    { x: 940, y: 66, text: '报警联动 · 30s 推送', size: 11, tone: 'hint', anchor: 'end' },
    { x: 194, y: 138, text: 'T-101', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 344, y: 138, text: 'T-102', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 494, y: 138, text: 'T-103', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 644, y: 138, text: 'T-104', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 520, y: 512, text: '泄漏扩散影响区 · 下风向 60m', size: 10, tone: 'value', anchor: 'middle' },
    { x: 60, y: 1000, text: '今日报警 6 起 · 未处置 2 起 · 平均处置 14 min', size: 11, tone: 'value' },
    { x: 60, y: 1032, text: '最近 09:42 储罐区 T-102 可燃气体 12%LEL，法兰微漏已紧固，持续监测中', size: 10, tone: 'hint' },
  ],
};

/** 天然气能效：上游计量—城市门站—分区分用户，供销差与管损/自用气 */
const GAS_EFFICIENCY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1080 L 40 1080 Z', tone: 'yard' },
    { d: 'M 60 100 L 940 260 L 940 300 L 60 300 Z', tone: 'field' },
  ],
  blocks: [
    { x: 80, y: 130, w: 230, h: 96, kind: 'bld', label: '上游门站总表', status: 'ok', hgt: 12 },
    { x: 390, y: 130, w: 220, h: 96, kind: 'bld', label: '城市门站', status: 'ok', hgt: 12 },
    { x: 690, y: 130, w: 230, h: 96, kind: 'bld', label: '区域计量 4 路', status: 'ok', hgt: 12 },
    { x: 80, y: 380, w: 190, h: 88, kind: 'cab', label: '居民 分区 A', status: 'ok' },
    { x: 300, y: 380, w: 190, h: 88, kind: 'cab', label: '商业 分区 B', status: 'ok' },
    { x: 520, y: 380, w: 190, h: 88, kind: 'cab', label: '工业 分区 C', status: 'warn' },
    { x: 740, y: 380, w: 180, h: 88, kind: 'cab', label: 'CNG / 发电', status: 'ok' },
    { x: 80, y: 620, w: 250, h: 96, kind: 'bld', label: '管损与放散', status: 'ok', hgt: 10 },
    { x: 370, y: 620, w: 240, h: 96, kind: 'bld', label: '自用气 / 加臭', status: 'ok', hgt: 10 },
    { x: 650, y: 620, w: 270, h: 96, kind: 'bld', label: '压缩机与加热炉', status: 'ok', hgt: 10 },
  ],
  paths: [
    { d: 'M 310 178 L 390 178', tone: 'flow', label: '42.6 万', labelAt: { x: 356, y: 160 } },
    { d: 'M 610 178 L 690 178', tone: 'flow', label: '41.8 万', labelAt: { x: 650, y: 162 } },
    { d: 'M 880 226 L 880 330 L 175 330 L 175 380', tone: 'flow', label: '分区计量', labelAt: { x: 880, y: 316 } },
    { d: 'M 330 330 L 330 380', tone: 'flow' },
    { d: 'M 545 330 L 545 380', tone: 'flow' },
    { d: 'M 745 330 L 745 380', tone: 'flow' },
    { d: 'M 205 468 L 205 620', tone: 'flow' },
    { d: 'M 490 620 L 490 560 L 490 560', tone: 'align', dashed: true },
    { d: 'M 60 760 L 940 760', tone: 'align', dashed: true },
  ],
  nodes: [
    { x: 310, y: 178, status: 'ok', r: 5 },
    { x: 610, y: 178, status: 'ok', r: 5 },
    { x: 880, y: 226, status: 'ok', r: 5 },
    { x: 785, y: 620, status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 66, text: '计量拓扑 · 供销差与管损', size: 11, tone: 'label' },
    { x: 940, y: 66, text: 'T+1 结算 · 日清日结', size: 11, tone: 'hint', anchor: 'end' },
    { x: 80, y: 246, text: '供气 42.6 万m³/d · 压力 1.56 MPa', size: 10, tone: 'value' },
    { x: 390, y: 246, text: '售气 41.8 万m³/d · 温度 12.4℃', size: 10, tone: 'value' },
    { x: 690, y: 246, text: '覆盖率 96% · 远传 100%', size: 10, tone: 'value' },
    { x: 175, y: 500, text: '6.8', size: 12, tone: 'value', anchor: 'middle' },
    { x: 395, y: 500, text: '9.4', size: 12, tone: 'value', anchor: 'middle' },
    { x: 615, y: 500, text: '21.2', size: 12, tone: 'value', anchor: 'middle' },
    { x: 830, y: 500, text: '4.4', size: 12, tone: 'value', anchor: 'middle' },
    { x: 175, y: 530, text: '万m³/d · 16.3%', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 395, y: 530, text: '万m³/d · 22.5%', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 615, y: 530, text: '万m³/d · 50.7%', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 830, y: 530, text: '万m³/d · 10.5%', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 60, y: 772, text: '供销差 0.8 万m³/d · 差率 1.8%（目标 ≤2.0%）· 管损 0.6% · 单位气耗 0.42 kWh/m³', size: 11, tone: 'value' },
    { x: 60, y: 802, text: '分区计量已覆盖 4 个片区 12.8 万居民户，工业 C 区差压偏高，建议复核 3# 调压支路', size: 10, tone: 'hint' },
  ],
};

function chemScene(title: string, sub: string): Scene {
  const copy = structuredClone(CHEM_PARK);
  copy.texts = copy.texts?.map((t, i) =>
    i === 0 ? { ...t, text: title } : i === 1 ? { ...t, text: sub } : t,
  );
  return copy;
}

/** 电厂总览：主厂房、冷却塔、升压站、煤场与辅助生产的分区总平面 */
const POWER_PLANT: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 820 L 40 820 Z', tone: 'field' },
    { d: 'M 60 110 L 520 110 L 520 420 L 60 420 Z', tone: 'yard', label: '主厂房区', labelAt: { x: 144, y: 136 } },
    { d: 'M 560 110 L 940 110 L 940 290 L 560 290 Z', tone: 'green', label: '冷却塔区', labelAt: { x: 644, y: 136 } },
    { d: 'M 560 312 L 940 312 L 940 470 L 560 470 Z', tone: 'apron', label: '升压站 · 220kV', labelAt: { x: 644, y: 338 } },
    { d: 'M 60 442 L 330 442 L 330 640 L 60 640 Z', tone: 'pit', label: '封闭煤场', labelAt: { x: 140, y: 468 } },
    { d: 'M 350 442 L 540 442 L 540 640 L 350 640 Z', tone: 'apron', label: '脱硫 / 化水', labelAt: { x: 434, y: 468 } },
    { d: 'M 560 492 L 940 492 L 940 700 L 560 700 Z', tone: 'yard', label: '输煤 / 检修', labelAt: { x: 644, y: 518 } },
    { d: 'M 60 662 L 540 662 L 540 800 L 60 800 Z', tone: 'green', label: '生活行政区', labelAt: { x: 144, y: 688 } },
  ],
  paths: [
    { d: 'M 60 430 L 545 430', tone: 'road' },
    { d: 'M 545 110 L 545 800', tone: 'road' },
    { d: 'M 262 440 L 262 300', tone: 'flow', label: '输煤栈桥', labelAt: { x: 286, y: 404 } },
    { d: 'M 880 380 L 880 300', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 170, w: 190, h: 120, kind: 'bld', label: '锅炉房 1#-3#', status: 'ok', hgt: 14 },
    { x: 292, y: 170, w: 176, h: 120, kind: 'bld', label: '汽机房 1#-3#', status: 'ok', hgt: 12 },
    { x: 80, y: 330, w: 150, h: 64, kind: 'cab', label: '集控中心', status: 'ok', hgt: 8 },
    { x: 486, y: 150, w: 30, h: 120, kind: 'cab', label: '烟囱', status: 'ok', hgt: 30 },
    { x: 590, y: 176, w: 120, h: 96, kind: 'tank', label: '冷却塔 1#', status: 'ok', hgt: 16 },
    { x: 750, y: 176, w: 120, h: 96, kind: 'tank', label: '冷却塔 2#', status: 'ok', hgt: 16 },
    { x: 600, y: 380, w: 84, h: 62, kind: 'tank', label: '1# 主变', status: 'ok', hgt: 8 },
    { x: 700, y: 380, w: 84, h: 62, kind: 'tank', label: '2# 主变', status: 'ok', hgt: 8 },
    { x: 810, y: 388, w: 110, h: 46, kind: 'gate', label: '220kV 出线', status: 'ok', hgt: 4 },
    { x: 110, y: 546, w: 120, h: 50, kind: 'cab', label: '斗轮机', status: 'ok', hgt: 10 },
    { x: 366, y: 486, w: 72, h: 100, kind: 'tank', label: '脱硫塔', status: 'ok', hgt: 16 },
    { x: 458, y: 486, w: 72, h: 76, kind: 'bld', label: '化水', status: 'ok', hgt: 8 },
    { x: 580, y: 550, w: 160, h: 70, kind: 'bld', label: '输煤综合楼', status: 'ok', hgt: 10 },
    { x: 760, y: 550, w: 160, h: 70, kind: 'bld', label: '检修车间', status: 'ok', hgt: 10 },
    { x: 78, y: 706, w: 100, h: 48, kind: 'gate', label: '1# 门岗', status: 'ok', hgt: 6 },
    { x: 200, y: 700, w: 110, h: 56, kind: 'bld', label: '食堂', status: 'ok', hgt: 8 },
    { x: 332, y: 690, w: 180, h: 70, kind: 'bld', label: '综合办公楼', status: 'ok', hgt: 10 },
  ],
  nodes: [
    { x: 405, y: 612, label: 'CEMS 排口', status: 'ok', r: 5 },
    { x: 148, y: 616, label: '储煤 12.6 万吨', status: 'ok', r: 4 },

  ],
  texts: [
    { x: 60, y: 62, text: '厂区总平面 · 机组 / 冷却塔 / 升压站', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '6 台机组 / 2,860MW / 厂用电率 5.8%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 782, text: '运行 6 台 · 负荷 2,860MW（82.4%）· 供电煤耗 292g/kWh · SO₂ 18.6mg/m³ 达标', size: 10, tone: 'value' },
  ],
};

/** 机组运行：锅炉—汽机—发电机—凝汽器—给水的汽水流程 */
const POWER_UNIT: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 800 L 40 800 Z', tone: 'field' },
    { d: 'M 60 110 L 400 110 L 400 430 L 60 430 Z', tone: 'yard', label: '锅炉侧', labelAt: { x: 144, y: 130 } },
    { d: 'M 440 110 L 940 110 L 940 450 L 440 450 Z', tone: 'apron', label: '汽机侧 · 1# 机组', labelAt: { x: 540, y: 130 } },
    { d: 'M 440 470 L 940 470 L 940 730 L 440 730 Z', tone: 'yard', label: '凝结水 · 回热系统', labelAt: { x: 540, y: 714 } },
    { d: 'M 60 450 L 400 450 L 400 730 L 60 730 Z', tone: 'water', label: '循环水 / 化学水', labelAt: { x: 144, y: 476 } },
  ],
  paths: [
    { d: 'M 370 212 L 486 192', tone: 'flow' },
    { d: 'M 585 214 L 585 252', tone: 'flow' },
    { d: 'M 585 319 L 585 357', tone: 'flow' },
    { d: 'M 585 424 L 585 472', tone: 'flow' },
    { d: 'M 684 507 L 716 507', tone: 'flow' },
    { d: 'M 810 537 L 810 577', tone: 'flow' },
    { d: 'M 716 610 L 684 610', tone: 'flow' },
    { d: 'M 486 620 L 300 620 L 300 330', tone: 'flow' },
  ],
  blocks: [
    { x: 70, y: 150, w: 290, h: 170, kind: 'bld', label: '锅炉 · 超超临界', status: 'ok', hgt: 18 },
    { x: 70, y: 350, w: 140, h: 60, kind: 'cab', label: '磨煤机 6 台', status: 'ok', hgt: 8 },
    { x: 240, y: 350, w: 140, h: 60, kind: 'cab', label: '一次风机', status: 'ok', hgt: 8 },
    { x: 490, y: 150, w: 190, h: 64, kind: 'gate', label: '高压缸', status: 'ok', hgt: 10 },
    { x: 490, y: 255, w: 190, h: 64, kind: 'gate', label: '中压缸', status: 'ok', hgt: 10 },
    { x: 490, y: 360, w: 190, h: 64, kind: 'gate', label: '低压缸', status: 'ok', hgt: 10 },
    { x: 720, y: 360, w: 180, h: 64, kind: 'gate', label: '发电机 300MW', status: 'ok', hgt: 12 },
    { x: 490, y: 475, w: 190, h: 62, kind: 'tank', label: '凝汽器', status: 'ok', hgt: 8 },
    { x: 720, y: 475, w: 180, h: 62, kind: 'gate', label: '凝结水泵', status: 'ok', hgt: 6 },
    { x: 720, y: 580, w: 180, h: 60, kind: 'gate', label: '除氧器', status: 'ok', hgt: 8 },
    { x: 490, y: 590, w: 190, h: 60, kind: 'gate', label: '给水泵组', status: 'ok', hgt: 8 },
    { x: 70, y: 500, w: 150, h: 130, kind: 'tank', label: '冷却塔', status: 'ok', hgt: 18 },
    { x: 250, y: 500, w: 150, h: 70, kind: 'bld', label: '化学水处理', status: 'ok', hgt: 8 },
    { x: 250, y: 620, w: 150, h: 60, kind: 'bld', label: '除灰渣系统', status: 'ok', hgt: 8 },
  ],
  texts: [
    { x: 60, y: 62, text: '汽水流程 · 锅炉 / 汽机 / 发电机 / 凝汽器', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '1# 机组 300MW / 热效率 45.2%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 316, y: 606, text: '给水', size: 9, tone: 'hint' },
    { x: 60, y: 772, text: '主蒸汽 24.2MPa/566℃ → 高压缸 → 再热 4.2MPa/566℃ → 中压缸 / 低压缸 → 发电机 · 排汽背压 5.2kPa · 给水 298℃', size: 10, tone: 'value' },
  ],
};

/** 电网潮流：220kV/110kV 主接线与送出方向 */
const POWER_GRID: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 780 L 40 780 Z', tone: 'field' },
    { d: 'M 60 110 L 940 110 L 940 330 L 60 330 Z', tone: 'yard', label: '220kV 配电装置区', labelAt: { x: 144, y: 136 } },
    { d: 'M 60 370 L 940 370 L 940 530 L 60 530 Z', tone: 'apron', label: '主变 / 启备变', labelAt: { x: 144, y: 386 } },
    { d: 'M 60 550 L 940 550 L 940 770 L 60 770 Z', tone: 'yard' },
  ],
  paths: [
    { d: 'M 358 174 L 358 142', tone: 'flow' },
    { d: 'M 528 174 L 528 142', tone: 'flow' },
    { d: 'M 698 174 L 698 142', tone: 'flow' },
    { d: 'M 866 174 L 866 142', tone: 'flow' },
    { d: 'M 255 404 L 255 306', tone: 'flow' },
    { d: 'M 475 404 L 475 306', tone: 'flow' },
    { d: 'M 255 486 L 255 410', tone: 'flow' },
    { d: 'M 475 486 L 475 410', tone: 'flow' },
    { d: 'M 660 486 L 660 556', tone: 'flow' },
    { d: 'M 700 590 L 660 590', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 174, w: 840, h: 8, kind: 'bus', label: '220kV I 段母线', status: 'ok' },
    { x: 80, y: 300, w: 840, h: 8, kind: 'bus', label: '220kV II 段母线', status: 'ok' },
    { x: 292, y: 116, w: 132, h: 26, kind: 'gate', label: '京西 I 回', status: 'ok', hgt: 4 },
    { x: 462, y: 116, w: 132, h: 26, kind: 'gate', label: '京西 II 回', status: 'ok', hgt: 4 },
    { x: 632, y: 116, w: 132, h: 26, kind: 'gate', label: '津南 I 回', status: 'ok', hgt: 4 },
    { x: 802, y: 116, w: 128, h: 26, kind: 'gate', label: '津南 II 回', status: 'ok', hgt: 4 },
    { x: 430, y: 212, w: 120, h: 44, kind: 'gate', label: '母联 2012', status: 'ok', hgt: 4 },
    { x: 196, y: 410, w: 118, h: 76, kind: 'tank', label: '1# 主变', status: 'ok', hgt: 10 },
    { x: 416, y: 410, w: 118, h: 76, kind: 'tank', label: '2# 主变', status: 'ok', hgt: 10 },
    { x: 604, y: 410, w: 112, h: 76, kind: 'tank', label: '启备变', status: 'ok', hgt: 8 },
    { x: 80, y: 554, w: 500, h: 8, kind: 'bus', label: '110kV 母线', status: 'ok' },
    { x: 700, y: 570, w: 180, h: 34, kind: 'gate', label: '110kV 出线 2 回', status: 'ok', hgt: 4 },
    { x: 180, y: 610, w: 150, h: 70, kind: 'bld', label: '1# 发电机', status: 'ok', hgt: 12 },
    { x: 400, y: 610, w: 150, h: 70, kind: 'bld', label: '2# 发电机', status: 'ok', hgt: 12 },
    { x: 640, y: 650, w: 150, h: 70, kind: 'tank', label: '厂用变', status: 'ok', hgt: 8 },
  ],
  nodes: [
    { x: 255, y: 350, label: '↑ 1,430MW', status: 'ok', r: 4 },
    { x: 475, y: 350, label: '↑ 1,430MW', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '220kV 主接线 · 潮流方向与送出', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '送出 2,860MW / 出线 4 回', size: 10, tone: 'hint', anchor: 'end' },
    { x: 905, y: 220, text: '潮流 → 外送', size: 9, tone: 'hint', anchor: 'end' },
    { x: 60, y: 764, text: '全厂出力 2,860MW · 220kV 送出 4 回（京西 I/II、津南 I/II）· 厂用电 165MW · 主变负载 78%', size: 10, tone: 'value' },
  ],
};

/** 能耗分析：燃料—燃烧—厂用电分项的计量拓扑 */
const POWER_ENERGY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 820 L 40 820 Z', tone: 'field' },
    { d: 'M 60 110 L 340 110 L 340 320 L 60 320 Z', tone: 'pit', label: '燃料系统', labelAt: { x: 144, y: 136 } },
    { d: 'M 370 110 L 940 110 L 940 320 L 370 320 Z', tone: 'yard', label: '燃烧与烟风系统', labelAt: { x: 454, y: 136 } },
    { d: 'M 60 350 L 500 350 L 500 640 L 60 640 Z', tone: 'apron', label: '厂用电分项', labelAt: { x: 144, y: 376 } },
    { d: 'M 530 350 L 940 350 L 940 640 L 530 640 Z', tone: 'yard', label: '计量与损耗', labelAt: { x: 614, y: 376 } },
    { d: 'M 60 670 L 940 670 L 940 800 L 60 800 Z', tone: 'water', label: '供水 / 循环水系统', labelAt: { x: 144, y: 696 } },
  ],
  paths: [
    { d: 'M 140 206 L 140 240', tone: 'flow' },
    { d: 'M 330 262 L 366 214', tone: 'flow', label: '入炉煤', labelAt: { x: 366, y: 196 } },
    { d: 'M 640 214 L 700 178', tone: 'flow', label: '主蒸汽', labelAt: { x: 712, y: 176 } },
    { d: 'M 480 250 L 530 250', tone: 'align', dashed: true },
    { d: 'M 130 700 L 130 730', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 156, w: 120, h: 50, kind: 'gate', label: '卸煤沟', status: 'ok', hgt: 6 },
    { x: 80, y: 240, w: 210, h: 28, kind: 'platform', label: '输煤皮带 4 段', status: 'ok', hgt: 4 },
    { x: 400, y: 156, w: 220, h: 110, kind: 'bld', label: '锅炉 · 超超临界', status: 'ok', hgt: 18 },
    { x: 660, y: 156, w: 120, h: 50, kind: 'cab', label: '送风机', status: 'ok', hgt: 10 },
    { x: 660, y: 226, w: 120, h: 50, kind: 'cab', label: '引风机', status: 'ok', hgt: 10 },
    { x: 810, y: 156, w: 110, h: 120, kind: 'tank', label: '脱硫塔', status: 'ok', hgt: 18 },
    { x: 80, y: 400, w: 180, h: 60, kind: 'gate', label: '一次风机 0.9%', status: 'ok', hgt: 6 },
    { x: 290, y: 400, w: 180, h: 60, kind: 'gate', label: '给水泵 1.6%', status: 'ok', hgt: 6 },
    { x: 80, y: 480, w: 180, h: 60, kind: 'gate', label: '磨煤机 1.2%', status: 'ok', hgt: 6 },
    { x: 290, y: 480, w: 180, h: 60, kind: 'gate', label: '循环水泵 0.8%', status: 'ok', hgt: 6 },
    { x: 80, y: 560, w: 180, h: 60, kind: 'gate', label: '输煤除灰 0.6%', status: 'ok', hgt: 6 },
    { x: 290, y: 560, w: 180, h: 60, kind: 'gate', label: '照明办公 0.7%', status: 'ok', hgt: 6 },
    { x: 560, y: 400, w: 170, h: 56, kind: 'gate', label: '关口表 P-01', status: 'ok', hgt: 4 },
    { x: 750, y: 400, w: 170, h: 56, kind: 'gate', label: '发电机出口 G-01', status: 'ok', hgt: 4 },
    { x: 560, y: 480, w: 170, h: 56, kind: 'gate', label: '6kV 母线', status: 'ok', hgt: 4 },
    { x: 750, y: 480, w: 170, h: 56, kind: 'gate', label: '主变高压侧', status: 'ok', hgt: 4 },
    { x: 560, y: 560, w: 360, h: 56, kind: 'gate', label: '工业水 / 生活水表', status: 'ok', hgt: 4 },
    { x: 80, y: 730, w: 150, h: 56, kind: 'bld', label: '循环水泵房', status: 'ok', hgt: 10 },
    { x: 260, y: 720, w: 110, h: 66, kind: 'tank', label: '冷却塔', status: 'ok', hgt: 16 },
    { x: 400, y: 730, w: 150, h: 56, kind: 'bld', label: '化学水处理', status: 'ok', hgt: 8 },
  ],
  texts: [
    { x: 60, y: 62, text: '能源计量拓扑 · 燃料 / 厂用电 / 水耗', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '供电煤耗 292g/kWh / 发电水耗 2.1kg/kWh', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 812, text: '入炉煤 12,600 t/d · 供电煤耗 292g/kWh · 综合厂用电率 5.8% · 发电水耗 2.1kg/kWh · 循环水重复利用率 96%', size: 10, tone: 'value' },
  ],
};

/** 告警中心：锅炉 / 汽机 / 电气 / 辅机四区告警点位与应急资源 */
const POWER_ALARM: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1268 L 40 1268 Z', tone: 'field' },
    { d: 'M 60 110 L 490 110 L 490 490 L 60 490 Z', tone: 'yard', label: '锅炉区', labelAt: { x: 144, y: 136 } },
    { d: 'M 510 110 L 940 110 L 940 490 L 510 490 Z', tone: 'apron', label: '汽机区', labelAt: { x: 594, y: 136 } },
    { d: 'M 60 510 L 490 510 L 490 910 L 60 910 Z', tone: 'apron', label: '电气区 · 220kV', labelAt: { x: 144, y: 536 } },
    { d: 'M 510 510 L 940 510 L 940 910 L 510 910 Z', tone: 'yard', label: '辅机区', labelAt: { x: 594, y: 536 } },
    { d: 'M 60 930 L 940 930 L 940 1210 L 60 1210 Z', tone: 'green', label: '应急资源 · 消防与抢修', labelAt: { x: 144, y: 952 } },
  ],
  paths: [
    { d: 'M 480 760 L 520 760', tone: 'align', dashed: true },
    { d: 'M 300 620 L 300 600', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 170, w: 180, h: 90, kind: 'bld', label: '1# 锅炉', status: 'warn', hgt: 16 },
    { x: 290, y: 170, w: 180, h: 90, kind: 'bld', label: '2# 锅炉', status: 'ok', hgt: 16 },
    { x: 80, y: 290, w: 170, h: 60, kind: 'cab', label: '磨煤机 A', status: 'ok', hgt: 8 },
    { x: 278, y: 290, w: 190, h: 60, kind: 'cab', label: '引风机 A', status: 'fault', hgt: 8 },
    { x: 530, y: 170, w: 190, h: 90, kind: 'bld', label: '1# 汽机', status: 'ok', hgt: 14 },
    { x: 740, y: 170, w: 180, h: 90, kind: 'bld', label: '2# 汽机', status: 'ok', hgt: 14 },
    { x: 530, y: 290, w: 190, h: 60, kind: 'gate', label: '发电机 G1', status: 'fault', hgt: 10 },
    { x: 740, y: 290, w: 180, h: 60, kind: 'tank', label: '凝汽器 2#', status: 'warn', hgt: 8 },
    { x: 80, y: 570, w: 110, h: 76, kind: 'tank', label: '1# 主变', status: 'warn', hgt: 10 },
    { x: 220, y: 570, w: 110, h: 76, kind: 'tank', label: '2# 主变', status: 'ok', hgt: 10 },
    { x: 360, y: 570, w: 110, h: 70, kind: 'tank', label: '厂用变', status: 'ok', hgt: 8 },
    { x: 80, y: 700, w: 390, h: 8, kind: 'bus', label: '220kV 母线', status: 'ok' },
    { x: 80, y: 800, w: 390, h: 8, kind: 'bus', label: '110kV 母线', status: 'ok' },
    { x: 530, y: 570, w: 180, h: 60, kind: 'gate', label: '给水泵 A', status: 'warn', hgt: 8 },
    { x: 740, y: 570, w: 180, h: 60, kind: 'gate', label: '循环水泵 B', status: 'ok', hgt: 8 },
    { x: 530, y: 660, w: 180, h: 60, kind: 'cab', label: '空压机 1#', status: 'warn', hgt: 8 },
    { x: 740, y: 660, w: 180, h: 60, kind: 'bld', label: '化学水处理', status: 'ok', hgt: 8 },
    { x: 530, y: 760, w: 390, h: 60, kind: 'platform', label: '辅机联锁盘', status: 'ok', hgt: 4 },
    { x: 80, y: 980, w: 150, h: 60, kind: 'gate', label: '消防车 6 辆', status: 'ok', hgt: 4 },
    { x: 250, y: 980, w: 170, h: 60, kind: 'cab', label: '泡沫 / 干粉', status: 'ok', hgt: 6 },
    { x: 440, y: 980, w: 180, h: 60, kind: 'bld', label: '应急指挥中心', status: 'ok', hgt: 8 },
    { x: 640, y: 980, w: 150, h: 60, kind: 'gate', label: '抢修队 2 支', status: 'ok', hgt: 4 },
    { x: 810, y: 980, w: 120, h: 60, kind: 'cab', label: '备件库', status: 'ok', hgt: 6 },
    { x: 80, y: 1080, w: 170, h: 60, kind: 'tank', label: '消防水池 2,000m³', status: 'ok', hgt: 6 },
    { x: 270, y: 1080, w: 160, h: 60, kind: 'cab', label: '泡沫站', status: 'ok', hgt: 6 },
    { x: 450, y: 1080, w: 160, h: 60, kind: 'bld', label: '医疗急救点', status: 'ok', hgt: 8 },
    { x: 630, y: 1080, w: 150, h: 60, kind: 'gate', label: '应急照明', status: 'ok', hgt: 4 },
    { x: 800, y: 1080, w: 130, h: 60, kind: 'cab', label: '疏散集合点', status: 'ok', hgt: 4 },
  ],
  nodes: [
    { x: 120, y: 410, label: '1# 炉 主蒸汽温度 571℃', status: 'warn', r: 6 },
    { x: 330, y: 410, label: '空预器 漏风率 8.2%', status: 'warn', r: 5 },
    { x: 560, y: 410, label: 'G1 轴承振动 7.8mm/s', status: 'fault', r: 6 },
    { x: 700, y: 448, label: '2# 凝汽器 真空 -92kPa', status: 'warn', r: 5 },
    { x: 140, y: 860, label: '1# 主变 油温 86℃', status: 'warn', r: 5 },
    { x: 320, y: 860, label: '220kV 母差 告警', status: 'fault', r: 5 },
    { x: 600, y: 860, label: '给水泵 A 电流波动', status: 'warn', r: 5 },
    { x: 830, y: 860, label: '空压机 压力低', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '告警点位 · 分区等级与应急资源', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '今日 26 起 / 一级 2 · 未闭环 3', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 1170, text: '消防车 6 辆 · 泡沫储备 12 t · 应急池 2,000m³ · 抢修队 2 支 18 人 · 备件到位率 96% · 疏散点 4 处', size: 10, tone: 'value' },
    { x: 60, y: 1244, text: '今日告警 26 起 · 一级 2 / 二级 8 / 三级 16 · 平均响应 3.2 分钟 · 平均处置 12 分钟 · 闭环率 88%', size: 11, tone: 'value' },
  ],
};


/** 风光储总览：光伏方阵 / 风机 / 储能舱 / 110kV 升压站 */
const NRE_OVERVIEW: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 110 L 520 110 L 520 460 L 60 460 Z', tone: 'field', label: '光伏方阵区', labelAt: { x: 150, y: 136 } },
    { d: 'M 560 110 L 940 110 L 940 400 L 560 400 Z', tone: 'green', label: '风电区', labelAt: { x: 640, y: 136 } },
    { d: 'M 560 420 L 940 420 L 940 610 L 560 610 Z', tone: 'apron', label: '110kV 升压站', labelAt: { x: 640, y: 446 } },
    { d: 'M 60 480 L 520 480 L 520 660 L 60 660 Z', tone: 'yard', label: '储能区', labelAt: { x: 140, y: 506 } },
    { d: 'M 60 680 L 520 680 L 520 800 L 60 800 Z', tone: 'green', label: '集控 / 生活区', labelAt: { x: 132, y: 696 } },
    { d: 'M 560 630 L 940 630 L 940 800 L 560 800 Z', tone: 'yard', label: '检修 / 备品库', labelAt: { x: 640, y: 656 } },
    { d: 'M 60 830 L 520 830 L 520 920 L 60 920 Z', tone: 'pit', label: '二期扩建 · 5# / 6# 方阵（在建）', labelAt: { x: 232, y: 852 } },
    { d: 'M 560 830 L 940 830 L 940 920 L 560 920 Z', tone: 'apron', label: '110kV 送出走廊', labelAt: { x: 640, y: 852 } },
  ],
  paths: [
    { d: 'M 60 468 L 940 468', tone: 'road' },
    { d: 'M 545 110 L 545 800', tone: 'road' },
    { d: 'M 520 372 L 580 466', tone: 'flow' },
    { d: 'M 660 400 L 660 444', tone: 'flow' },
    { d: 'M 480 566 L 578 548', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 160, w: 190, h: 62, kind: 'platform', label: '1# 方阵', status: 'ok', hgt: 3 },
    { x: 290, y: 160, w: 190, h: 62, kind: 'platform', label: '2# 方阵', status: 'ok', hgt: 3 },
    { x: 80, y: 246, w: 190, h: 62, kind: 'platform', label: '3# 方阵', status: 'ok', hgt: 3 },
    { x: 290, y: 246, w: 190, h: 62, kind: 'platform', label: '4# 方阵', status: 'ok', hgt: 3 },
    { x: 80, y: 340, w: 120, h: 54, kind: 'cab', label: '逆变升压', status: 'ok', hgt: 8 },
    { x: 220, y: 340, w: 100, h: 54, kind: 'cab', label: '汇流站', status: 'ok', hgt: 8 },
    { x: 340, y: 340, w: 120, h: 54, kind: 'cab', label: '气象站', status: 'ok', hgt: 6 },
    { x: 600, y: 170, w: 44, h: 44, kind: 'tank', label: 'F-01', status: 'ok', hgt: 12 },
    { x: 700, y: 162, w: 44, h: 44, kind: 'tank', label: 'F-02', status: 'ok', hgt: 12 },
    { x: 800, y: 172, w: 44, h: 44, kind: 'tank', label: 'F-03', status: 'ok', hgt: 12 },
    { x: 872, y: 166, w: 44, h: 44, kind: 'tank', label: 'F-04', status: 'ok', hgt: 12 },
    { x: 640, y: 250, w: 44, h: 44, kind: 'tank', label: 'F-05', status: 'warn', hgt: 12 },
    { x: 750, y: 244, w: 44, h: 44, kind: 'tank', label: 'F-06', status: 'ok', hgt: 12 },
    { x: 862, y: 254, w: 44, h: 44, kind: 'tank', label: 'F-07', status: 'ok', hgt: 12 },
    { x: 600, y: 330, w: 110, h: 48, kind: 'cab', label: '风机箱变', status: 'ok', hgt: 6 },
    { x: 592, y: 472, w: 104, h: 58, kind: 'tank', label: '1# 主变', status: 'ok', hgt: 10 },
    { x: 712, y: 472, w: 104, h: 58, kind: 'tank', label: '2# 主变', status: 'ok', hgt: 10 },
    { x: 812, y: 480, w: 118, h: 46, kind: 'gate', label: '110kV 出线', status: 'ok', hgt: 4 },
    { x: 592, y: 546, w: 76, h: 44, kind: 'tank', label: 'SVG', status: 'ok', hgt: 6 },
    { x: 690, y: 546, w: 126, h: 44, kind: 'cab', label: '35kV 配电', status: 'ok', hgt: 6 },
    { x: 80, y: 530, w: 100, h: 54, kind: 'bld', label: '储能 1#', status: 'ok', hgt: 8 },
    { x: 196, y: 530, w: 100, h: 54, kind: 'bld', label: '储能 2#', status: 'ok', hgt: 8 },
    { x: 312, y: 530, w: 100, h: 54, kind: 'bld', label: '储能 3#', status: 'ok', hgt: 8 },
    { x: 428, y: 530, w: 64, h: 54, kind: 'tank', label: 'PCS', status: 'ok', hgt: 6 },
    { x: 80, y: 598, w: 212, h: 48, kind: 'cab', label: '电池舱 4#—6#', status: 'ok', hgt: 6 },
    { x: 312, y: 598, w: 180, h: 48, kind: 'tank', label: '储能升压舱', status: 'ok', hgt: 8 },
    { x: 80, y: 716, w: 130, h: 56, kind: 'bld', label: '集控中心', status: 'ok', hgt: 10 },
    { x: 232, y: 712, w: 110, h: 60, kind: 'bld', label: '综合楼', status: 'ok', hgt: 8 },
    { x: 364, y: 722, w: 80, h: 50, kind: 'gate', label: '门岗', status: 'ok', hgt: 4 },
    { x: 592, y: 680, w: 150, h: 70, kind: 'bld', label: '检修车间', status: 'ok', hgt: 10 },
    { x: 770, y: 680, w: 130, h: 70, kind: 'cab', label: '备品库', status: 'ok', hgt: 8 },
    { x: 80, y: 880, w: 190, h: 32, kind: 'platform', label: '5# 方阵（在建）', status: 'warn', hgt: 2 },
    { x: 290, y: 880, w: 190, h: 32, kind: 'platform', label: '6# 方阵（在建）', status: 'warn', hgt: 2 },
    { x: 610, y: 876, w: 60, h: 36, kind: 'gate', label: '塔 12', status: 'ok', hgt: 2 },
    { x: 760, y: 876, w: 60, h: 36, kind: 'gate', label: '塔 18', status: 'ok', hgt: 2 },
  ],
  nodes: [
    { x: 118, y: 416, label: '3# 方阵 断串 2 路', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '风光储场站 · 光伏 / 风电 / 储能 / 升压站', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '装机 196MW / 实时 142MW / SOC 68%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 290, y: 444, text: '96MWp · 组串 4 区 · 逆变器 16 台', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 80, y: 650, text: '磷酸铁锂 2h · 40MWh · PCS 4 台', size: 9, tone: 'hint' },
    { x: 640, y: 600, text: '2×120MVA · 出线 2 回', size: 9, tone: 'hint' },
    { x: 60, y: 780, text: '光伏 96MWp · 风电 60MW · 储能 40MWh · 今日发电 1,286MWh · 综合效率 82.4%', size: 10, tone: 'value' },
  ],
};

/** 发电监视：组串—汇流—逆变—箱变 / 风电集电 */
const NRE_ARRAY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 110 L 480 110 L 480 470 L 60 470 Z', tone: 'yard', label: '组件与组串', labelAt: { x: 140, y: 136 } },
    { d: 'M 500 110 L 940 110 L 940 470 L 500 470 Z', tone: 'apron', label: '逆变升压单元', labelAt: { x: 600, y: 136 } },
    { d: 'M 60 490 L 940 490 L 940 660 L 60 660 Z', tone: 'green', label: '风电集电线路', labelAt: { x: 140, y: 516 } },
    { d: 'M 60 680 L 940 680 L 940 800 L 60 800 Z', tone: 'water', label: '气象与测点', labelAt: { x: 136, y: 706 } },
    { d: 'M 60 830 L 940 830 L 940 920 L 60 920 Z', tone: 'yard', label: '场区通信 · 调度数据网', labelAt: { x: 196, y: 852 } },
  ],
  paths: [
    { d: 'M 455 198 L 515 200', tone: 'flow' },
    { d: 'M 455 274 L 515 288', tone: 'flow' },
    { d: 'M 455 350 L 515 372', tone: 'flow' },
    { d: 'M 640 412 L 640 500 L 430 500 L 430 546', tone: 'flow' },
    { d: 'M 494 582 L 574 556', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 170, w: 370, h: 56, kind: 'platform', label: 'A 区组串 · 24 串', status: 'ok', hgt: 3 },
    { x: 80, y: 246, w: 370, h: 56, kind: 'platform', label: 'B 区组串 · 24 串', status: 'ok', hgt: 3 },
    { x: 80, y: 322, w: 370, h: 56, kind: 'platform', label: 'C 区组串 · 20 串', status: 'ok', hgt: 3 },
    { x: 80, y: 400, w: 170, h: 52, kind: 'cab', label: '汇流箱 1-6', status: 'ok', hgt: 6 },
    { x: 270, y: 400, w: 180, h: 52, kind: 'cab', label: '汇流箱 7-12', status: 'warn', hgt: 6 },
    { x: 520, y: 170, w: 180, h: 66, kind: 'cab', label: '逆变器 1#', status: 'ok', hgt: 10 },
    { x: 520, y: 256, w: 180, h: 66, kind: 'cab', label: '逆变器 2#', status: 'ok', hgt: 10 },
    { x: 520, y: 342, w: 180, h: 66, kind: 'cab', label: '逆变器 3#', status: 'warn', hgt: 10 },
    { x: 730, y: 170, w: 180, h: 66, kind: 'tank', label: '箱变 1#', status: 'ok', hgt: 12 },
    { x: 730, y: 256, w: 180, h: 66, kind: 'tank', label: '箱变 2#', status: 'ok', hgt: 12 },
    { x: 730, y: 342, w: 180, h: 66, kind: 'cab', label: '环网柜', status: 'ok', hgt: 8 },
    { x: 90, y: 540, w: 80, h: 80, kind: 'tank', label: 'F-01', status: 'ok', hgt: 16 },
    { x: 200, y: 540, w: 80, h: 80, kind: 'tank', label: 'F-02', status: 'ok', hgt: 16 },
    { x: 310, y: 540, w: 80, h: 80, kind: 'tank', label: 'F-03', status: 'ok', hgt: 16 },
    { x: 430, y: 550, w: 110, h: 60, kind: 'cab', label: '风机箱变', status: 'ok', hgt: 8 },
    { x: 580, y: 552, w: 300, h: 8, kind: 'bus', label: '35kV 集电线路', status: 'ok' },
    { x: 80, y: 736, w: 120, h: 48, kind: 'cab', label: '辐照仪', status: 'ok', hgt: 6 },
    { x: 220, y: 736, w: 120, h: 48, kind: 'cab', label: '组件温度', status: 'ok', hgt: 6 },
    { x: 360, y: 736, w: 120, h: 48, kind: 'cab', label: '风速仪', status: 'ok', hgt: 6 },
    { x: 500, y: 736, w: 160, h: 48, kind: 'cab', label: '环境监测站', status: 'ok', hgt: 6 },
    { x: 690, y: 736, w: 170, h: 48, kind: 'bld', label: '中控室', status: 'ok', hgt: 8 },
    { x: 80, y: 878, w: 200, h: 36, kind: 'cab', label: '光纤环网 2 环', status: 'ok', hgt: 6 },
    { x: 300, y: 878, w: 200, h: 36, kind: 'gate', label: '调度数据网', status: 'ok', hgt: 4 },
    { x: 520, y: 878, w: 200, h: 36, kind: 'cab', label: '网络安全装置', status: 'ok', hgt: 6 },
    { x: 740, y: 878, w: 180, h: 36, kind: 'bld', label: '远动 RTU', status: 'ok', hgt: 6 },
  ],
  texts: [
    { x: 60, y: 62, text: '发电监视 · 组串 / 逆变器 / 风机集电', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '直流 108MW / 交流 104MW / PR 82.4%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 80, y: 462, text: '断串 3 路 · 汇流箱 12 通讯中断', size: 9, tone: 'value' },
    { x: 90, y: 632, text: 'F-01—F-03 · 单机 5MW · 风速 6.8m/s', size: 9, tone: 'hint' },
    { x: 60, y: 788, text: '组串 68 串 · 汇流箱 12 台 · 逆变器 3 台 · 箱变 2 台 · 风机 3 台 · 集电 35kV 2 回', size: 10, tone: 'value' },
  ],
};

/** 电网运行：110kV 升压站主接线与潮流 */
const NRE_GRID: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 110 L 940 110 L 940 340 L 60 340 Z', tone: 'yard' },
    { d: 'M 60 360 L 940 360 L 940 540 L 60 540 Z', tone: 'apron' },
    { d: 'M 60 560 L 940 560 L 940 750 L 60 750 Z', tone: 'yard' },
    { d: 'M 60 830 L 940 830 L 940 920 L 60 920 Z', tone: 'yard', label: '继电保护与自动化', labelAt: { x: 186, y: 852 } },
  ],
  paths: [
    { d: 'M 205 168 L 205 188', tone: 'flow' },
    { d: 'M 385 168 L 385 188', tone: 'flow' },
    { d: 'M 565 168 L 565 188', tone: 'flow' },
    { d: 'M 745 168 L 745 188', tone: 'flow' },
    { d: 'M 500 276 L 500 302', tone: 'flow' },
    { d: 'M 245 376 L 245 318', tone: 'flow' },
    { d: 'M 465 376 L 465 318', tone: 'flow' },
    { d: 'M 300 560 L 300 460', tone: 'flow' },
    { d: 'M 520 618 L 520 600 L 520 618', tone: 'align', dashed: true },
  ],
  blocks: [
    { x: 80, y: 190, w: 840, h: 8, kind: 'bus', label: '110kV I 段母线', status: 'ok' },
    { x: 80, y: 306, w: 840, h: 8, kind: 'bus', label: '110kV II 段母线', status: 'ok' },
    { x: 130, y: 132, w: 150, h: 34, kind: 'gate', label: '电网 A 线', status: 'ok', hgt: 4 },
    { x: 310, y: 132, w: 150, h: 34, kind: 'gate', label: '电网 B 线', status: 'ok', hgt: 4 },
    { x: 490, y: 132, w: 150, h: 34, kind: 'gate', label: '备用出线', status: 'ok', hgt: 4 },
    { x: 690, y: 132, w: 150, h: 34, kind: 'gate', label: '站用变', status: 'ok', hgt: 4 },
    { x: 440, y: 228, w: 120, h: 44, kind: 'gate', label: '母联 1012', status: 'ok', hgt: 4 },
    { x: 180, y: 380, w: 130, h: 76, kind: 'tank', label: '1# 主变', status: 'ok', hgt: 10 },
    { x: 400, y: 380, w: 130, h: 76, kind: 'tank', label: '2# 主变', status: 'ok', hgt: 10 },
    { x: 620, y: 380, w: 120, h: 76, kind: 'tank', label: '接地变', status: 'ok', hgt: 8 },
    { x: 780, y: 388, w: 110, h: 60, kind: 'tank', label: 'SVG', status: 'ok', hgt: 8 },
    { x: 80, y: 620, w: 840, h: 8, kind: 'bus', label: '35kV I 段母线', status: 'ok' },
    { x: 80, y: 690, w: 840, h: 8, kind: 'bus', label: '35kV II 段母线', status: 'ok' },
    { x: 80, y: 566, w: 170, h: 48, kind: 'gate', label: '光伏进线 4 回', status: 'ok', hgt: 5 },
    { x: 270, y: 566, w: 150, h: 48, kind: 'gate', label: '风电进线 2 回', status: 'ok', hgt: 5 },
    { x: 440, y: 566, w: 150, h: 48, kind: 'gate', label: '储能并网', status: 'ok', hgt: 5 },
    { x: 640, y: 566, w: 150, h: 48, kind: 'gate', label: '站用电 0.4kV', status: 'ok', hgt: 5 },
    { x: 440, y: 648, w: 120, h: 38, kind: 'gate', label: '母联 3012', status: 'ok', hgt: 4 },
    { x: 80, y: 878, w: 200, h: 36, kind: 'cab', label: '线路保护 2 套', status: 'ok', hgt: 6 },
    { x: 300, y: 878, w: 200, h: 36, kind: 'cab', label: '母差 / 失灵保护', status: 'ok', hgt: 6 },
    { x: 520, y: 878, w: 200, h: 36, kind: 'cab', label: '故障录波', status: 'ok', hgt: 6 },
    { x: 740, y: 878, w: 180, h: 36, kind: 'bld', label: '远动 / AVC', status: 'ok', hgt: 6 },
  ],
  nodes: [
    { x: 200, y: 726, label: '35kV 汇集 108MW', status: 'ok', r: 4 },
    { x: 700, y: 726, label: '储能并网 12MW', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '110kV 升压站 · 主接线与潮流方向', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '送出 142MW / 出线 2 回 / PF 0.99', size: 10, tone: 'hint', anchor: 'end' },
    { x: 900, y: 250, text: '潮流 → 外送', size: 9, tone: 'hint', anchor: 'end' },
    { x: 60, y: 776, text: '全站出力 142MW · 110kV 送出 2 回（电网 A/B）· 35kV 汇集 6 回 · 储能并网 40MWh · 主变负载 62%', size: 10, tone: 'value' },
  ],
};

/** 能耗分析：能量流、损耗与计量 */
const NRE_ANALYSIS: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 110 L 340 110 L 340 300 L 60 300 Z', tone: 'green', label: '一次能源', labelAt: { x: 140, y: 136 } },
    { d: 'M 370 110 L 940 110 L 940 320 L 370 320 Z', tone: 'yard', label: '发电单元 · 组件 / 组串 / 逆变器', labelAt: { x: 452, y: 136 } },
    { d: 'M 60 320 L 340 320 L 340 540 L 60 540 Z', tone: 'apron', label: '储能系统', labelAt: { x: 140, y: 346 } },
    { d: 'M 370 340 L 940 340 L 940 560 L 370 560 Z', tone: 'yard', label: '升压与送出', labelAt: { x: 452, y: 366 } },
    { d: 'M 60 580 L 940 580 L 940 696 L 60 696 Z', tone: 'water', label: '损耗与厂用电', labelAt: { x: 140, y: 606 } },
    { d: 'M 60 706 L 940 706 L 940 806 L 60 806 Z', tone: 'apron', label: '指标与计量', labelAt: { x: 132, y: 726 } },
    { d: 'M 60 830 L 940 830 L 940 920 L 60 920 Z', tone: 'yard', label: '效率链路 · 电池 / PCS / 箱变 / 集电', labelAt: { x: 296, y: 852 } },
  ],
  paths: [
    { d: 'M 545 196 L 565 196', tone: 'flow' },
    { d: 'M 645 232 L 645 250', tone: 'flow' },
    { d: 'M 830 230 L 830 250', tone: 'flow' },
    { d: 'M 320 480 L 386 480', tone: 'flow' },
    { d: 'M 650 404 L 650 446', tone: 'flow' },
    { d: 'M 200 684 L 200 682', tone: 'align', dashed: true },
  ],
  blocks: [
    { x: 80, y: 170, w: 110, h: 50, kind: 'cab', label: '辐照仪', status: 'ok', hgt: 6 },
    { x: 200, y: 170, w: 110, h: 50, kind: 'cab', label: '风速仪', status: 'ok', hgt: 6 },
    { x: 80, y: 240, w: 230, h: 50, kind: 'cab', label: '组件温度 42℃', status: 'ok', hgt: 6 },
    { x: 390, y: 170, w: 150, h: 60, kind: 'bld', label: '组件方阵', status: 'ok', hgt: 10 },
    { x: 390, y: 254, w: 150, h: 56, kind: 'cab', label: '组串汇流', status: 'ok', hgt: 8 },
    { x: 570, y: 170, w: 150, h: 60, kind: 'cab', label: '逆变器', status: 'ok', hgt: 8 },
    { x: 570, y: 254, w: 150, h: 56, kind: 'tank', label: '箱变 1#', status: 'ok', hgt: 10 },
    { x: 750, y: 170, w: 160, h: 60, kind: 'cab', label: '集电线路', status: 'ok', hgt: 6 },
    { x: 750, y: 254, w: 160, h: 56, kind: 'tank', label: '主变 1#', status: 'ok', hgt: 10 },
    { x: 80, y: 376, w: 110, h: 56, kind: 'tank', label: '储能舱 1#', status: 'ok', hgt: 8 },
    { x: 210, y: 376, w: 110, h: 56, kind: 'tank', label: '储能舱 2#', status: 'ok', hgt: 8 },
    { x: 80, y: 452, w: 240, h: 56, kind: 'cab', label: 'PCS · RTE 89.2%', status: 'ok', hgt: 6 },
    { x: 390, y: 400, w: 520, h: 8, kind: 'bus', label: '110kV 母线', status: 'ok' },
    { x: 390, y: 450, w: 160, h: 52, kind: 'gate', label: '并网点 P-01', status: 'ok', hgt: 4 },
    { x: 570, y: 450, w: 160, h: 52, kind: 'gate', label: '关口表 G-01', status: 'ok', hgt: 4 },
    { x: 750, y: 450, w: 160, h: 52, kind: 'gate', label: '电网结算点', status: 'ok', hgt: 4 },
    { x: 80, y: 616, w: 190, h: 56, kind: 'gate', label: '逆变器损耗 1.6%', status: 'ok', hgt: 6 },
    { x: 290, y: 616, w: 190, h: 56, kind: 'gate', label: '线路损耗 0.8%', status: 'ok', hgt: 6 },
    { x: 500, y: 616, w: 190, h: 56, kind: 'gate', label: '主变损耗 0.6%', status: 'ok', hgt: 6 },
    { x: 710, y: 616, w: 190, h: 56, kind: 'gate', label: '厂用电 0.9%', status: 'ok', hgt: 6 },
    { x: 80, y: 748, w: 200, h: 46, kind: 'bld', label: 'PR 82.4%', status: 'ok', hgt: 6 },
    { x: 300, y: 748, w: 200, h: 46, kind: 'bld', label: '等效利用 3.86h', status: 'ok', hgt: 6 },
    { x: 520, y: 748, w: 200, h: 46, kind: 'bld', label: '发电量 1,286MWh', status: 'ok', hgt: 6 },
    { x: 740, y: 748, w: 180, h: 46, kind: 'bld', label: '储能充放 268MWh', status: 'ok', hgt: 6 },
    { x: 80, y: 878, w: 200, h: 36, kind: 'cab', label: '电池 RTE 89.2%', status: 'ok', hgt: 6 },
    { x: 300, y: 878, w: 200, h: 36, kind: 'cab', label: 'PCS 效率 98.6%', status: 'ok', hgt: 6 },
    { x: 520, y: 878, w: 200, h: 36, kind: 'cab', label: '箱变效率 99.1%', status: 'ok', hgt: 6 },
    { x: 740, y: 878, w: 180, h: 36, kind: 'cab', label: '集电 99.2%', status: 'ok', hgt: 6 },
  ],
  texts: [
    { x: 60, y: 62, text: '能量流与损耗 · 辐照 / 逆变 / 升压 / 并网', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '辐照 876W/m² / PR 82.4% / 弃光 1.2%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 80, y: 314, text: '辐照 876W/m² · 风速 6.8m/s', size: 9, tone: 'hint' },
    { x: 80, y: 530, text: '充电 12MW · 放电 8MW · SOC 68%', size: 9, tone: 'value' },
  ],
};

/** 告警中心：四区点位与应急资源 */
const NRE_ALARM: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1268 L 40 1268 Z', tone: 'field' },
    { d: 'M 60 110 L 490 110 L 490 490 L 60 490 Z', tone: 'field', label: '光伏区', labelAt: { x: 144, y: 136 } },
    { d: 'M 510 110 L 940 110 L 940 490 L 510 490 Z', tone: 'green', label: '风机区', labelAt: { x: 594, y: 136 } },
    { d: 'M 60 510 L 490 510 L 490 910 L 60 910 Z', tone: 'apron', label: '电气区 · 110kV', labelAt: { x: 144, y: 536 } },
    { d: 'M 510 510 L 940 510 L 940 910 L 510 910 Z', tone: 'yard', label: '储能区', labelAt: { x: 594, y: 536 } },
    { d: 'M 60 930 L 940 930 L 940 1210 L 60 1210 Z', tone: 'green', label: '应急资源 · 消防与抢修', labelAt: { x: 144, y: 952 } },
  ],
  paths: [
    { d: 'M 480 760 L 520 760', tone: 'align', dashed: true },
    { d: 'M 300 620 L 300 600', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 170, w: 180, h: 90, kind: 'bld', label: 'A 区组串', status: 'ok', hgt: 6 },
    { x: 290, y: 170, w: 180, h: 90, kind: 'bld', label: 'B 区组串', status: 'warn', hgt: 6 },
    { x: 80, y: 290, w: 170, h: 60, kind: 'cab', label: '汇流箱 12', status: 'fault', hgt: 8 },
    { x: 278, y: 290, w: 190, h: 60, kind: 'cab', label: '逆变器 3#', status: 'warn', hgt: 8 },
    { x: 530, y: 170, w: 190, h: 90, kind: 'tank', label: 'F-02 风机', status: 'ok', hgt: 14 },
    { x: 740, y: 170, w: 180, h: 90, kind: 'tank', label: 'F-05 风机', status: 'warn', hgt: 14 },
    { x: 530, y: 290, w: 190, h: 60, kind: 'gate', label: '风机箱变', status: 'ok', hgt: 8 },
    { x: 740, y: 290, w: 180, h: 60, kind: 'cab', label: '偏航控制柜', status: 'warn', hgt: 8 },
    { x: 80, y: 570, w: 110, h: 76, kind: 'tank', label: '1# 主变', status: 'warn', hgt: 10 },
    { x: 220, y: 570, w: 110, h: 76, kind: 'tank', label: '2# 主变', status: 'ok', hgt: 10 },
    { x: 360, y: 570, w: 110, h: 70, kind: 'tank', label: '接地变', status: 'ok', hgt: 8 },
    { x: 80, y: 700, w: 390, h: 8, kind: 'bus', label: '110kV 母线', status: 'ok' },
    { x: 80, y: 730, w: 180, h: 40, kind: 'cab', label: '1101 出线', status: 'ok', hgt: 6 },
    { x: 290, y: 730, w: 180, h: 40, kind: 'cab', label: '1102 出线', status: 'ok', hgt: 6 },
    { x: 80, y: 800, w: 390, h: 8, kind: 'bus', label: '35kV 母线', status: 'ok' },
    { x: 530, y: 570, w: 180, h: 60, kind: 'tank', label: '储能舱 1#', status: 'ok', hgt: 8 },
    { x: 740, y: 570, w: 180, h: 60, kind: 'tank', label: '储能舱 3#', status: 'warn', hgt: 8 },
    { x: 530, y: 660, w: 180, h: 60, kind: 'cab', label: 'PCS 2#', status: 'warn', hgt: 8 },
    { x: 740, y: 660, w: 180, h: 60, kind: 'bld', label: '电池管理 BMS', status: 'ok', hgt: 8 },
    { x: 530, y: 760, w: 390, h: 60, kind: 'platform', label: '储能消防联锁', status: 'ok', hgt: 4 },
    { x: 80, y: 980, w: 150, h: 60, kind: 'gate', label: '消防车 4 辆', status: 'ok', hgt: 4 },
    { x: 250, y: 980, w: 170, h: 60, kind: 'cab', label: '泡沫 / 干粉', status: 'ok', hgt: 6 },
    { x: 440, y: 980, w: 180, h: 60, kind: 'bld', label: '应急指挥中心', status: 'ok', hgt: 8 },
    { x: 640, y: 980, w: 150, h: 60, kind: 'gate', label: '抢修队 2 支', status: 'ok', hgt: 4 },
    { x: 810, y: 980, w: 120, h: 60, kind: 'cab', label: '备件库', status: 'ok', hgt: 6 },
    { x: 80, y: 1080, w: 170, h: 60, kind: 'tank', label: '消防水池 1,500m³', status: 'ok', hgt: 6 },
    { x: 270, y: 1080, w: 160, h: 60, kind: 'cab', label: '泡沫站', status: 'ok', hgt: 6 },
    { x: 450, y: 1080, w: 160, h: 60, kind: 'bld', label: '医疗急救点', status: 'ok', hgt: 8 },
    { x: 630, y: 1080, w: 150, h: 60, kind: 'gate', label: '应急照明', status: 'ok', hgt: 4 },
    { x: 800, y: 1080, w: 130, h: 60, kind: 'cab', label: '疏散集合点', status: 'ok', hgt: 4 },
  ],
  nodes: [
    { x: 120, y: 410, label: 'B 区组串 断串 3 路', status: 'warn', r: 6 },
    { x: 330, y: 410, label: '汇流箱 12 通讯中断', status: 'fault', r: 5 },
    { x: 560, y: 410, label: 'F-05 偏航角度偏差 8°', status: 'warn', r: 6 },
    { x: 760, y: 448, label: 'F-02 齿轮箱油温 78℃', status: 'warn', r: 5 },
    { x: 140, y: 860, label: '1# 主变 油温 82℃', status: 'warn', r: 5 },
    { x: 320, y: 860, label: '110kV 母差 告警', status: 'fault', r: 5 },
    { x: 600, y: 860, label: '储能舱 3# 电芯温差 6℃', status: 'warn', r: 5 },
    { x: 830, y: 860, label: 'PCS 2# 直流侧过压', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '告警点位 · 分区等级与应急资源', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '今日 18 起 / 一级 1 · 未闭环 4', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 1170, text: '消防车 4 辆 · 泡沫储备 8 t · 应急水池 1,500m³ · 抢修队 2 支 14 人 · 备件到位率 94% · 疏散点 3 处', size: 10, tone: 'value' },
    { x: 60, y: 1244, text: '今日告警 18 起 · 一级 1 / 二级 5 / 三级 12 · 平均响应 2.8 分钟 · 平均处置 11 分钟 · 闭环率 91%', size: 11, tone: 'value' },
  ],
};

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
  'power-plant': POWER_PLANT,
  'power-unit': POWER_UNIT,
  'power-grid': POWER_GRID,
  'power-energy': POWER_ENERGY,
  'power-alarm': POWER_ALARM,
  port: PORT,
  mine: MINE,
  rail: RAIL,
  'nre-overview': NRE_OVERVIEW,
  'nre-array': NRE_ARRAY,
  'nre-grid': NRE_GRID,
  'nre-analysis': NRE_ANALYSIS,
  'nre-alarm': NRE_ALARM,
  energy: ENERGY,
  newenergy: ENERGY,
  generic: GENERIC,
  // 油气场站：三维无 WebGL 时的二维降级（见 core/webgl.ts）
  oilgas: OILGAS,
  'gas-home': GAS_OVERVIEW,
  'gas-overview': GAS_OVERVIEW,
  'gas-station': GAS_OVERVIEW,
  'gas-pipeline': GAS_LONGHAUL,
  'gas-longhaul': GAS_LONGHAUL,
  'gas-load': GAS_LOAD,
  'gas-safety': GAS_SAFETY,
  'gas-efficiency': GAS_EFFICIENCY,
  'chem-park': CHEM_PARK,
  'chem-unit': CHEM_UNIT,
  'chem-tank': CHEM_TANK,
  'chem-hazmat': CHEM_HAZMAT,
  'chem-alarm': CHEM_ALARM,
  'chem-overview': CHEM_PARK,
  'chem-hazard': chemScene('重大危险源分布与分级', '液氨 / 甲醇 / 氯气'),
  'chem-corridor': CHEM_CORRIDOR,
  'chem-env': chemScene('环保监测点位与排口', 'CEMS / COD / VOC'),
  'chem-energy': chemScene('公用工程与能耗计量', '电 / 蒸汽 / 水 / 氮气'),
  chemical: CHEM_PARK,
  gas: OILGAS,
  'natural-gas': GAS_LONGHAUL,
  campus: PARK_OVERVIEW,
  park: PARK_OVERVIEW,
  'park-overview': PARK_OVERVIEW,
  'park-enterprise': PARK_ENTERPRISE,
  'park-energy': PARK_ENERGY,
  'park-security': PARK_SECURITY,
  'park-investment': PARK_INVESTMENT,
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
        :stroke="p.tone === 'flow' ? 'var(--accent, #4fd4ff)' : p.tone === 'track' ? 'rgba(160, 190, 225, 0.55)' : 'rgba(120, 160, 220, 0.28)'"
        :stroke-width="p.tone === 'flow' ? 2 : p.tone === 'track' ? 3 : 2"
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
      <g :transform="`translate(${vbBox.w - 46}, ${vbBox.h * 0.055})`">
        <circle cx="0" cy="-34" r="15" fill="none" stroke="rgba(96, 170, 240, 0.28)" />
        <path d="M 0 -48 L 4.5 -32 L 0 -36.5 L -4.5 -32 Z" fill="rgba(126, 212, 255, 0.75)" />
        <text x="0" y="-52" text-anchor="middle" font-size="9" fill="#8fb0d8">N</text>
      </g>

      </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.scene { position: relative; width: 100%; height: 100%; overflow: hidden; display: flex; align-items: center; justify-content: center; }
 .scene-frame { position: relative; }
.scene-frame svg { display: block; width: 100%; height: 100%; }
.scene-flow { stroke-dasharray: 7 7; animation: scene-flow-dash 1.2s linear infinite; }
@keyframes scene-flow-dash { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -28; } }
.scene-path-label { paint-order: stroke; stroke: rgba(3, 12, 24, 0.9); stroke-width: 3px; letter-spacing: 0.4px; }

</style>
