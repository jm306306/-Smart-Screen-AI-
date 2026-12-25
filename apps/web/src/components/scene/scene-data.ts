/**
 * 行业场景数据（2D 与 3D 共用同一份）
 *
 * 从 IndustryScene.vue 抽出：areas/blocks/paths/nodes/texts/hotspots 是纯数据，
 * 2D SVG 渲染器与 3D 沙盘渲染器都读这里，新增行业只改这一处。
 */
export type Tone = 'ok' | 'warn' | 'fault' | 'idle';
export interface SNode { x: number; y: number; label?: string; status?: Tone; r?: number }
export interface SArea { d: string; label?: string; labelAt?: { x: number; y: number }; tone?: 'water' | 'yard' | 'field' | 'pit' | 'apron' | 'green' | 'forest' | 'pasture' }
export interface SBlock { x: number; y: number; w: number; h: number; label?: string; kind?: 'bld' | 'runway' | 'bus' | 'tank' | 'cab' | 'platform' | 'gate' | 'pump' | 'basin'; status?: Tone; /** 2.5D 拉伸高度（px）：楼宇/厂房用，绘出顶面与两侧墙面 */ hgt?: number }
export interface SPath { w?: number; d: string; label?: string; labelAt?: { x: number; y: number }; dashed?: boolean; tone?: 'road' | 'flow' | 'track' | 'align' | 'route' }
export interface SText { x: number; y: number; text: string; size?: number; tone?: 'label' | 'hint' | 'value'; anchor?: 'start' | 'middle' | 'end' }
/** 可点击热点：门站 / 阀室 / 摄像头 / 施工点 / 监测告警，点开弹窗看画面与参数 */
export interface SHotspot {
  x: number;
  y: number;
  title: string;
  kind?: 'camera' | 'station' | 'valve' | 'work' | 'alarm';
  status?: Tone;
  /** 视频通道（有值才渲染实时画面窗） */
  channel?: string;
  rows?: Array<[string, string]>;
  note?: string;
}
export interface GeoAnchor {
  /** 场景中心经纬度 [lng, lat] */
  center: [number, number];
  /** 底图风格：矢量（默认，中文注记清楚）或影像 */
  style?: 'vector' | 'satellite';
  /** 瓦片层级，缺省按场景跨度自动推算 */
  z?: number;
  /** 中心点地名，用于标题与核对 */
  place?: string;
}

export interface SWall {
  d: string;
  h?: number;
  tone?: 'wall' | 'fence' | 'canopy';
  label?: string;
  labelAt?: { x: number; y: number };
}

export interface Scene {
  /** 自定义画布（默认 0 0 1000 600）；竖向区域用 0 0 1000 1250 之类避免拉伸 */
  vb?: string;
  areas?: SArea[];
  blocks?: SBlock[];
  paths?: SPath[];
  nodes?: SNode[];
  texts?: SText[];
  hotspots?: SHotspot[];
  /** 真实地理锚点：给了它，中心主视觉就用真实底图（1 单位 = 1 米），画的是真实位置上的园区/管线/设备 */
  geo?: GeoAnchor;
  /** 页面级标题块（HTML 覆盖层渲染）：主标 / 副标 / 关键指标 */
  head?: { title: string; sub?: string; kpi?: string };
  /** 围墙 / 围栏 / 管廊边界：沿折线立起的墙体，高度按米 */
  walls?: SWall[];
}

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

/**
 * 新能源场站（竖版）：光伏方阵 / 风机区 / 储能区 / 升压站四段式纵向布局。
 * 中区可视区是竖长条（726×929，vb 1000×1280），横版 ENERGY 会被拉宽裁切，故单列一套竖版。
 */
const ENERGY_STATION: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 70 90 L 930 90 L 930 900 L 70 900 Z', tone: 'yard' },
    { d: 'M 92 140 L 560 140 L 560 520 L 92 520 Z', tone: 'field', label: '光伏方阵 24MW' },
    { d: 'M 600 140 L 908 140 L 908 420 L 600 420 Z', tone: 'green', label: '风机区 3×6MW' },
    { d: 'M 600 460 L 908 460 L 908 660 L 600 660 Z', tone: 'pit' },
    { d: 'M 92 690 L 908 690 L 908 890 L 92 890 Z', tone: 'field' },
  ],
  blocks: [
    { x: 150, y: 175, w: 120, h: 50, kind: 'cab', label: '逆变器 1', status: 'ok' },
    { x: 300, y: 175, w: 120, h: 50, kind: 'cab', label: '逆变器 2', status: 'ok' },
    { x: 150, y: 240, w: 120, h: 50, kind: 'cab', label: '逆变器 3', status: 'ok' },
    { x: 300, y: 240, w: 120, h: 50, kind: 'cab', label: '逆变器 4', status: 'warn' },
    { x: 640, y: 500, w: 74, h: 80, kind: 'tank', label: 'C1' },
    { x: 732, y: 500, w: 74, h: 80, kind: 'tank', label: 'C2' },
    { x: 824, y: 500, w: 74, h: 80, kind: 'tank', label: 'C3' },
    { x: 200, y: 730, w: 240, h: 110, kind: 'bld', label: '升压站', status: 'ok' },
    { x: 480, y: 730, w: 92, h: 110, kind: 'tank', label: '主变 1' },
    { x: 590, y: 730, w: 92, h: 110, kind: 'tank', label: '主变 2' },
    { x: 712, y: 730, w: 170, h: 110, kind: 'bld', label: '综合楼', status: 'ok' },
  ],
  paths: [
    { d: 'M 335 520 L 335 730', tone: 'flow', label: '集电线路 35kV', labelAt: { x: 348, y: 640 } },
    { d: 'M 860 420 L 860 460', tone: 'flow' },
    { d: 'M 592 560 L 520 560 L 520 730', tone: 'flow' },
    { d: 'M 150 620 L 300 620 L 300 690', tone: 'align', dashed: true },
    { d: 'M 110 880 L 890 880', tone: 'road' },
  ],
  nodes: [
    { x: 210, y: 320, label: 'PV-1', status: 'ok', r: 5 },
    { x: 350, y: 430, label: 'PV-2', status: 'ok', r: 5 },
    { x: 470, y: 495, label: 'PV-3', status: 'warn', r: 5 },
    { x: 680, y: 210, label: 'WT-1', status: 'ok', r: 6 },
    { x: 770, y: 270, label: 'WT-2', status: 'ok', r: 6 },
    { x: 860, y: 370, label: 'WT-3', status: 'idle', r: 6 },
    { x: 700, y: 600, status: 'ok', r: 5 },
  ],
  texts: [
    { x: 86, y: 78, text: '新能源场站平面', size: 11, tone: 'label' },
    { x: 914, y: 78, text: 'SCADA 实时', size: 11, tone: 'hint', anchor: 'end' },
    { x: 108, y: 168, text: '组串 1,280 路 · 逆变器 64 台', size: 10, tone: 'hint' },
    { x: 616, y: 168, text: '轮毂 140m · 满发 18MW', size: 10, tone: 'hint' },
    { x: 616, y: 486, text: '储能 8MWh · SOC 68%', size: 10, tone: 'value' },
    { x: 335, y: 712, text: '2.6 MVA', size: 10, tone: 'value', anchor: 'middle' },
    { x: 500, y: 872, text: '并网 220kV · 今日发电 168MWh', size: 10, tone: 'hint', anchor: 'middle' },
  ],
};

/* ---------- 智慧石油：油田一张图 / 单井场 / 集输管网 / 联合站 / 应急 ---------- */
/** 胜利油田：东营 · 胜利油田 现河采油区（真实米制坐标，要素按卫星底图道路/田块量取） */
const OIL_FIELD: Scene = {
  geo: { center: [118.58, 37.52], style: 'satellite', z: 16, place: '东营 · 胜利油田 现河采油区' },
  vb: '0 0 1700 1200',
  blocks: [
    { x: 1405.0, y: 155.0, w: 150, h: 110, kind: 'bld', status: 'ok', hgt: 24 },
    { x: 1426.0, y: 234.0, w: 28, h: 28, kind: 'tank', status: 'ok' },
    { x: 1466.0, y: 234.0, w: 28, h: 28, kind: 'tank', status: 'ok' },
    { x: 1506.0, y: 234.0, w: 28, h: 28, kind: 'tank', status: 'ok' },
    { x: 1060.0, y: 173.0, w: 80, h: 54, kind: 'bld', label: '1# 转油站', status: 'ok', hgt: 18 },
    { x: 1303.0, y: 395.0, w: 74, h: 50, kind: 'bld', label: '2# 计转站', status: 'ok', hgt: 16 },
    { x: 1027.0, y: 517.0, w: 66, h: 46, kind: 'cab', label: '3# 计量站', status: 'ok' },
    { x: 1173.0, y: 185.0, w: 74, h: 50, kind: 'bld', label: '注水站', status: 'ok', hgt: 16 },
  ],
  paths: [
    { d: 'M 700.0 20.0 L 710.0 1180.0', tone: 'road' },
    { d: 'M 30.0 145.0 L 1490.0 138.0', tone: 'road' },
    { d: 'M 855.0 720.0 L 860.0 1180.0', tone: 'road', label: '胜利大道', labelAt: { x: 860.0, y: 1180.0 } },
    { d: 'M 870.0 480.0 L 1130.0 505.0 L 1370.0 530.0 L 1610.0 545.0', tone: 'flow', label: '引黄支渠', labelAt: { x: 1370.0, y: 530.0 } },
    { d: 'M 910.0 160.0 L 1480.0 160.0 L 1480.0 195.0', tone: 'flow', w: 1.9 },
    { d: 'M 910.0 160.0 L 910.0 540.0 L 1060.0 540.0', tone: 'flow', label: '集油干线 DN200', labelAt: { x: 910.0, y: 540.0 }, w: 1.6 },
    { d: 'M 1340.0 420.0 L 1450.0 420.0', tone: 'flow', dashed: true, w: 1.2 },
    { d: 'M 1550.0 195.0 L 1550.0 1020.0', tone: 'flow', label: '外输 DN400', labelAt: { x: 1550.0, y: 1020.0 }, w: 2.1 },
    { d: 'M 1480.0 195.0 L 1550.0 195.0', tone: 'flow', w: 1.6 },
  ],
  nodes: [
    { x: 1050.0, y: 200.0, label: 'W-200', status: 'ok', r: 5 },
    { x: 1158.0, y: 200.0, status: 'ok', r: 5 },
    { x: 1266.0, y: 200.0, label: 'W-202', status: 'ok', r: 5 },
    { x: 1374.0, y: 200.0, status: 'ok', r: 5 },
    { x: 1050.0, y: 300.0, label: 'W-300', status: 'ok', r: 5 },
    { x: 1158.0, y: 300.0, status: 'ok', r: 5 },
    { x: 1266.0, y: 300.0, label: 'W-302', status: 'ok', r: 5 },
    { x: 1374.0, y: 300.0, status: 'warn', r: 5 },
    { x: 1050.0, y: 400.0, label: 'W-400', status: 'ok', r: 5 },
    { x: 1158.0, y: 400.0, status: 'ok', r: 5 },
    { x: 1266.0, y: 400.0, label: 'W-402', status: 'warn', r: 5 },
    { x: 1374.0, y: 400.0, status: 'ok', r: 5 },
    { x: 1050.0, y: 500.0, label: 'W-500', status: 'ok', r: 5 },
    { x: 1158.0, y: 500.0, status: 'warn', r: 5 },
    { x: 1266.0, y: 500.0, label: 'W-502', status: 'ok', r: 5 },
    { x: 1374.0, y: 500.0, status: 'ok', r: 5 },
  ],
  texts: [
    { x: 170.0, y: 170.0, text: '北区 · 采油一队', size: 13, tone: 'label' },
    { x: 290.0, y: 120.0, text: '北生产路', size: 10, tone: 'value' },
    { x: 230.0, y: 980.0, text: '南区 · 采油二队', size: 13, tone: 'label' },
    { x: 910.0, y: 72.0, text: '东区 · 联合站与外输', size: 13, tone: 'label' },
  ],
  hotspots: [
    { x: 910, y: 120, title: '联合站 · 外输首站', kind: 'station', status: 'ok', rows: [['处理规模', '1.2 万 t/d'], ['外输含水', '0.28%'], ['外输泵', '2 用 1 备'], ['罐存', '8,600 t']], note: '外输 DN400 出站压力 1.82 MPa，运行平稳。' },
    { x: 1266, y: 400, title: 'W-402 抽油机井', kind: 'station', status: 'warn', rows: [['井别', '抽油机井'], ['日产液', '32 t'], ['日产油', '4.6 t'], ['示功图', '正常偏磨']], note: '功图显示泵效下降 8%，已列入下周热洗计划。' },
    { x: 1500, y: 980, title: '外输干线阀组', kind: 'camera', status: 'ok', channel: 'CAM-42 外输阀组', rows: [['管线', 'DN400 · 长 12.6 km'], ['输量', '1.1 万 t/d'], ['出站压力', '1.82 MPa'], ['泄漏监测', '无异常']], note: '沿线 3 处阴极保护电位正常，本周巡检已闭环。' }
  ],
};
/** 胜利油田：东营 · 现河 12 号丛式井场（真实米制坐标，要素按卫星底图道路/田块量取） */
const OIL_WELLSITE: Scene = {
  geo: { center: [118.5845, 37.5191], style: 'satellite', z: 18, place: '东营 · 现河 12 号丛式井场' },
  vb: '0 0 480 340',
  blocks: [
    { x: 48.0, y: 134.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 48.0, y: 219.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 118.0, y: 134.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 118.0, y: 219.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 188.0, y: 134.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 188.0, y: 219.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 258.0, y: 134.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 258.0, y: 219.5, w: 34, h: 11, kind: 'pump', status: 'warn' },
    { x: 328.0, y: 134.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 328.0, y: 219.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 398.0, y: 134.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 398.0, y: 219.5, w: 34, h: 11, kind: 'pump', status: 'ok' },
    { x: 70.0, y: 79.0, w: 40, h: 22, kind: 'bld', label: '计量间', status: 'ok', hgt: 9 },
    { x: 143.0, y: 82.0, w: 26, h: 16, kind: 'cab', label: '配电', status: 'ok' },
    { x: 191.0, y: 82.0, w: 30, h: 16, kind: 'bld', label: '值班房', status: 'ok', hgt: 7 },
  ],
  paths: [
    { d: 'M 0.0 52.0 L 480.0 48.0', tone: 'road', label: '井场道路', labelAt: { x: 480.0, y: 48.0 } },
    { d: 'M 36.0 52.0 L 36.0 300.0', tone: 'track' },
    { d: 'M 36.0 300.0 L 444.0 296.0', tone: 'track' },
    { d: 'M 89.0 140.0 L 89.0 290.0', tone: 'flow', w: 0.5 },
    { d: 'M 89.0 225.0 L 89.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 159.0 140.0 L 159.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 159.0 225.0 L 159.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 229.0 140.0 L 229.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 229.0 225.0 L 229.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 299.0 140.0 L 299.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 299.0 225.0 L 299.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 369.0 140.0 L 369.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 369.0 225.0 L 369.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 439.0 140.0 L 439.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 439.0 225.0 L 439.0 290.0', tone: 'flow', dashed: true, w: 0.5 },
    { d: 'M 36.0 290.0 L 444.0 290.0', tone: 'flow', label: '集油阀组 DN150', labelAt: { x: 444.0, y: 290.0 }, w: 1.5 },
    { d: 'M 444.0 290.0 L 478.0 290.0', tone: 'flow', w: 1.5 },
  ],
  nodes: [
    { x: 89.0, y: 140.0, label: 'J1-1', status: 'ok', r: 3 },
    { x: 89.0, y: 225.0, label: 'J1-2', status: 'ok', r: 3 },
    { x: 159.0, y: 140.0, label: 'J2-1', status: 'ok', r: 3 },
    { x: 159.0, y: 225.0, label: 'J2-2', status: 'ok', r: 3 },
    { x: 229.0, y: 140.0, label: 'J3-1', status: 'ok', r: 3 },
    { x: 229.0, y: 225.0, label: 'J3-2', status: 'ok', r: 3 },
    { x: 299.0, y: 140.0, label: 'J4-1', status: 'ok', r: 3 },
    { x: 299.0, y: 225.0, label: 'J4-2', status: 'warn', r: 3 },
    { x: 369.0, y: 140.0, label: 'J5-1', status: 'ok', r: 3 },
    { x: 369.0, y: 225.0, label: 'J5-2', status: 'ok', r: 3 },
    { x: 439.0, y: 140.0, label: 'J6-1', status: 'ok', r: 3 },
    { x: 439.0, y: 225.0, label: 'J6-2', status: 'ok', r: 3 },
    { x: 444.0, y: 290.0, label: '阀组', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 240.0, y: 18.0, text: '12 号丛式井场 · 游梁式抽油机 12 台', size: 13, tone: 'label' },
    { x: 336.0, y: 318.0, text: '去 2# 计转站', size: 11, tone: 'hint' },
  ],
  hotspots: [
    { x: 89, y: 140, title: '1# 抽油机 J1-1', kind: 'station', status: 'ok', rows: [['冲程', '4.2 m'], ['套压', '0.8 MPa']], note: '抽油机示功图正常，冲次与泵效按供液能力自动优化。' },
    { x: 70, y: 79, title: '计量间', kind: 'station', status: 'ok', rows: [['单井计量', '6 路'], ['含水率', '32%']], note: '多通阀选井计量，单井产液与含水数据每小时上传一次。' },
    { x: 430, y: 285, title: '井口阀组', kind: 'valve', status: 'ok', rows: [['阀位', '全开'], ['回压', '1.2 MPa']], note: '井口阀组远程可控，异常回压自动截断并推送巡井工单。' }
  ],
};
/** 胜利油田：东营 · 现河 集输管网（真实米制坐标，要素按卫星底图道路/田块量取） */
const OIL_GATHERING: Scene = {
  geo: { center: [118.5815, 37.5185], style: 'satellite', z: 17, place: '东营 · 现河 集输管网' },
  vb: '0 0 1400 950',
  blocks: [
    { x: 352.0, y: 144.0, w: 96, h: 62, kind: 'bld', label: '1# 转油站', status: 'ok', hgt: 18 },
    { x: 958.0, y: 591.0, w: 84, h: 56, kind: 'bld', label: '2# 计转站', status: 'ok', hgt: 15 },
    { x: 1005.0, y: 30.0, w: 110, h: 70, kind: 'bld', label: '联合站', status: 'ok', hgt: 22 },
    { x: 362.0, y: 810.0, w: 76, h: 50, kind: 'cab', label: '3# 计量站', status: 'ok' },
    { x: 532.0, y: 168.0, w: 16, h: 14, kind: 'cab', status: 'ok' },
    { x: 532.0, y: 508.0, w: 16, h: 14, kind: 'cab', status: 'ok' },
    { x: 1052.0, y: 508.0, w: 16, h: 14, kind: 'cab', status: 'ok' },
  ],
  paths: [
    { d: 'M 20.0 175.0 L 1380.0 169.0', tone: 'road', label: '北生产路', labelAt: { x: 1380.0, y: 169.0 } },
    { d: 'M 20.0 625.0 L 1380.0 619.0', tone: 'road' },
    { d: 'M 320.0 45.0 L 340.0 905.0', tone: 'road', label: '胜利大道', labelAt: { x: 340.0, y: 905.0 } },
    { d: 'M 1260.0 45.0 L 1300.0 905.0', tone: 'track' },
    { d: 'M 60.0 175.0 L 320.0 175.0 L 340.0 619.0 L 1260.0 619.0', tone: 'flow', label: '集油干线 DN300', labelAt: { x: 340.0, y: 619.0 }, w: 1.9 },
    { d: 'M 60.0 835.0 L 320.0 835.0 L 340.0 619.0', tone: 'flow', label: '集油干线 DN200', labelAt: { x: 320.0, y: 835.0 }, w: 1.6 },
    { d: 'M 540.0 619.0 L 540.0 175.0', tone: 'flow', dashed: true, w: 1.2 },
    { d: 'M 1060.0 175.0 L 1060.0 65.0', tone: 'flow', label: '外输干线 DN400', labelAt: { x: 1060.0, y: 65.0 }, w: 2.1 },
  ],
  nodes: [
    { x: 540.0, y: 175.0, label: '阀室 V-01', status: 'ok', r: 5 },
    { x: 540.0, y: 515.0, label: '阀室 V-02', status: 'ok', r: 5 },
    { x: 1060.0, y: 515.0, label: '阀室 V-03', status: 'fault', r: 6 },
  ],
  texts: [
    { x: 370.0, y: 55.0, text: '现河采油厂 集输管网 · 干线 42.6km', size: 13, tone: 'label' },
  ],
  hotspots: [
    { x: 352, y: 144, title: '1# 转油站', kind: 'station', status: 'ok', rows: [['外输', '1,860 t/d'], ['含水', '18%']], note: '转油站油气分离与加热外输正常，外输含水在考核线内。' },
    { x: 958, y: 591, title: '2# 计转站', kind: 'station', status: 'warn', rows: [['外输', '1,240 t/d'], ['泵效', '偏低']], note: '外输泵效偏低，建议核查泵况与管线结垢情况。' },
    { x: 362, y: 810, title: '3# 计量站', kind: 'station', status: 'ok', rows: [['计量井数', '18 口'], ['在线率', '100%']], note: '计量站覆盖 18 口井，产液与含水数据实时接入集输台账。' }
  ],
};
/** 胜利油田：东营 · 现河联合站（真实米制坐标，要素按卫星底图道路/田块量取） */
const OIL_PLANT: Scene = {
  geo: { center: [118.58963, 37.52163], style: 'satellite', z: 18, place: '东营 · 现河联合站' },
  vb: '0 0 520 380',
  blocks: [
    { x: 97.0, y: 98.0, w: 26, h: 12, kind: 'tank', status: 'ok' },
    { x: 131.0, y: 98.0, w: 26, h: 12, kind: 'tank', status: 'ok' },
    { x: 165.0, y: 98.0, w: 26, h: 12, kind: 'tank', status: 'ok' },
    { x: 97.0, y: 146.0, w: 26, h: 16, kind: 'bld', label: '加热炉', status: 'ok', hgt: 8 },
    { x: 135.0, y: 146.0, w: 26, h: 16, kind: 'bld', status: 'ok', hgt: 8 },
    { x: 310.0, y: 90.0, w: 40, h: 40, kind: 'tank', status: 'ok' },
    { x: 370.0, y: 90.0, w: 40, h: 40, kind: 'tank', label: 'T-2', status: 'ok' },
    { x: 312.0, y: 262.0, w: 36, h: 36, kind: 'tank', label: '污水罐', status: 'ok' },
    { x: 368.0, y: 262.0, w: 36, h: 36, kind: 'tank', status: 'ok' },
    { x: 82.0, y: 261.0, w: 56, h: 30, kind: 'bld', label: '外输泵房', status: 'ok', hgt: 10 },
    { x: 160.0, y: 288.0, w: 40, h: 24, kind: 'bld', label: '计量间', status: 'ok', hgt: 8 },
    { x: 408.0, y: 200.0, w: 24, h: 20, kind: 'cab', label: '消防泵房', status: 'ok' },
    { x: 195.0, y: 327.0, w: 70, h: 26, kind: 'bld', label: '装车鹤位', status: 'ok', hgt: 9 },
  ],
  paths: [
    { d: 'M 70.0 190.0 L 450.0 190.0', tone: 'road' },
    { d: 'M 200.0 60.0 L 200.0 320.0', tone: 'road' },
    { d: 'M 70.0 308.0 L 450.0 308.0', tone: 'track' },
    { d: 'M 0.0 190.0 L 70.0 190.0', tone: 'flow' },
    { d: 'M 450.0 190.0 L 520.0 190.0', tone: 'flow' },
  ],
  nodes: [
    { x: 330.0, y: 110.0, label: 'T-1 液位 78%', status: 'ok', r: 5 },
    { x: 144.0, y: 104.0, status: 'ok', r: 4 },
    { x: 230.0, y: 340.0, status: 'warn', r: 5 },
  ],
  texts: [
    { x: 74.0, y: 22.0, text: '现河联合站 · 处理 1.2 万 m³/d', size: 13, tone: 'label' },
    { x: 236.0, y: 216.0, text: '站内主路', size: 10, tone: 'label' },
    { x: 16.0, y: 174.0, text: '来油', size: 10, tone: 'value' },
    { x: 474.0, y: 174.0, text: '外输', size: 10, tone: 'value' },
    { x: 190.0, y: 326.0, text: '装车车道', size: 10, tone: 'label' },
  ],
  walls: [
    { d: 'M 70.0 60.0 L 450.0 60.0 L 450.0 320.0 L 70.0 320.0 L 70.0 60.0', h: 3.2, tone: 'wall', label: '联合站围墙' },
  ],
  hotspots: [
    { x: 97, y: 146, title: '加热炉', kind: 'station', status: 'ok', rows: [['出口温度', '68 ℃'], ['燃气', '126 m³/h']], note: '加热炉温控与熄火保护正常，排烟温度偏高时提示清灰。' },
    { x: 370, y: 90, title: 'T-2 沉降罐', kind: 'station', status: 'warn', rows: [['液位', '82%'], ['油水界面', '偏高']], note: 'T-2 油水界面偏高，建议加大脱水剂投加或降低进液量。' },
    { x: 82, y: 261, title: '外输泵房', kind: 'station', status: 'ok', rows: [['外输量', '2,100 t/d'], ['运行泵', '2/3 台']], note: '外输泵变频运行，出口压力与下游联合站进站压力联动。' }
  ],
};
/** 胜利油田：东营 · 现河 管线泄漏应急（真实米制坐标，要素按卫星底图道路/田块量取） */
const OIL_SAFETY: Scene = {
  geo: { center: [118.58, 37.52], style: 'satellite', z: 16, place: '东营 · 现河 管线泄漏应急' },
  vb: '0 0 2400 1600',
  areas: [
    { d: 'M 1760.0 470.0 L 1747.5 581.3 L 1710.5 686.9 L 1650.9 781.7 L 1571.7 860.9 L 1476.9 920.5 L 1371.3 957.5 L 1260.0 970.0 L 1148.7 957.5 L 1043.1 920.5 L 948.3 860.9 L 869.1 781.7 L 809.5 686.9 L 772.5 581.3 L 760.0 470.0 L 772.5 358.7 L 809.5 253.1 L 869.1 158.3 L 948.3 79.1 L 1043.1 19.5 L 1148.7 -17.5 L 1260.0 -30.0 L 1371.3 -17.5 L 1476.9 19.5 L 1571.7 79.1 L 1650.9 158.3 L 1710.5 253.1 L 1747.5 358.7 Z', tone: 'pit' },
    { d: 'M 1440.0 470.0 L 1435.5 510.1 L 1422.2 548.1 L 1400.7 582.2 L 1372.2 610.7 L 1338.1 632.2 L 1300.1 645.5 L 1260.0 650.0 L 1219.9 645.5 L 1181.9 632.2 L 1147.8 610.7 L 1119.3 582.2 L 1097.8 548.1 L 1084.5 510.1 L 1080.0 470.0 L 1084.5 429.9 L 1097.8 391.9 L 1119.3 357.8 L 1147.8 329.3 L 1181.9 307.8 L 1219.9 294.5 L 1260.0 290.0 L 1300.1 294.5 L 1338.1 307.8 L 1372.2 329.3 L 1400.7 357.8 L 1422.2 391.9 L 1435.5 429.9 Z', tone: 'apron' },
  ],
  blocks: [
    { x: 1660.0, y: 305.0, w: 200, h: 150, kind: 'bld', label: '现河联合站', status: 'ok', hgt: 26 },
    { x: 1278.0, y: 472.0, w: 84, h: 56, kind: 'bld', label: '1# 转油站', status: 'ok', hgt: 18 },
    { x: 1225.0, y: 976.0, w: 70, h: 48, kind: 'cab', label: '2# 计转站', status: 'ok' },
  ],
  paths: [
    { d: 'M 0.0 300.0 L 1960.0 302.0', tone: 'road' },
    { d: 'M 820.0 0.0 L 840.0 1600.0', tone: 'road', label: '胜利大道', labelAt: { x: 840.0, y: 1600.0 } },
    { d: 'M 1860.0 0.0 L 1900.0 1600.0', tone: 'road' },
    { d: 'M 0.0 820.0 L 1900.0 818.0', tone: 'road' },
    { d: 'M 0.0 370.0 L 1900.0 372.0', tone: 'flow', label: '外输干线 DN400', labelAt: { x: 1900.0, y: 372.0 } },
    { d: 'M 1260.0 372.0 L 1260.0 1500.0', tone: 'flow' },
    { d: 'M 920.0 740.0 L 880.0 320.0 L 440.0 300.0', tone: 'route', label: '疏散通道', labelAt: { x: 880.0, y: 320.0 } },
    { d: 'M 1050.0 330.0 L 1230.0 440.0', tone: 'route' },
  ],
  nodes: [
    { x: 1260.0, y: 470.0, label: '泄漏点 L-07', status: 'fault', r: 8 },
    { x: 1050.0, y: 330.0, label: '消防车 2 辆', status: 'ok', r: 5 },
    { x: 920.0, y: 740.0, label: '警戒 500m', status: 'warn', r: 5 },
    { x: 440.0, y: 280.0, label: '疏散集结点', status: 'ok', r: 6 },
  ],
  texts: [
    { x: 1500.0, y: 160.0, text: 'L-07 泄漏 · 半径 500m', size: 13, tone: 'label' },
  ],
  hotspots: [
    { x: 1260, y: 470, title: '泄漏点 L-07', kind: 'alarm', status: 'fault', rows: [['介质', '含水原油'], ['处置', '已关阀']], note: '管线穿孔泄漏，上下游阀室已截断，抢修队进场开展带压封堵。' },
    { x: 920, y: 740, title: '警戒线 · 500m', kind: 'work', status: 'warn', rows: [['警戒半径', '500 m'], ['布控', '12 人']], note: '按 500m 半径布设警戒，禁止火源进入并疏散下风向人员。' },
    { x: 1050, y: 330, title: '消防车集结点', kind: 'work', status: 'ok', rows: [['到场', '2 辆'], ['泡沫储备', '6 t']], note: '消防车在集结点待命，泡沫液储备满足初期控火需要。' }
  ],
};
export const GENERIC: Scene = {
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
  geo: { center: [114.108, 34.759], style: 'satellite', z: 17, place: '郑州 · 中牟分输 用户分布' },
  vb: '0 0 1400 900',
  blocks: [
    { x: 645.0, y: 455.0, w: 110, h: 70, kind: 'bld', label: '中牟分输站', status: 'ok', hgt: 14 },
    { x: 322.0, y: 240.0, w: 96, h: 60, kind: 'bld', label: '城市门站 1.62MPa', status: 'ok', hgt: 12 },
    { x: 930.0, y: 258.0, w: 140, h: 84, kind: 'bld', label: '工业用户 · 食品园', status: 'ok', hgt: 12 },
    { x: 1060.0, y: 580.0, w: 140, h: 100, kind: 'bld', label: '燃机电厂', status: 'warn', hgt: 18 },
    { x: 315.0, y: 638.0, w: 110, h: 64, kind: 'bld', label: 'CNG 加气母站', status: 'ok', hgt: 10 },
  ],
  paths: [
    { d: 'M 0.0 830.0 L 1400.0 822.0', tone: 'road', label: '郑开大道', labelAt: { x: 1400.0, y: 822.0 } },
    { d: 'M 0.0 120.0 L 1400.0 112.0', tone: 'road', label: '连霍高速', labelAt: { x: 1400.0, y: 112.0 } },
    { d: 'M 660.0 112.0 L 670.0 830.0', tone: 'road' },
    { d: 'M 700.0 490.0 L 700.0 270.0 L 370.0 270.0', tone: 'flow', w: 1.4 },
    { d: 'M 370.0 270.0 L 370.0 670.0', tone: 'flow', w: 1.1 },
    { d: 'M 700.0 490.0 L 1000.0 300.0', tone: 'flow', label: 'DN400 支线', labelAt: { x: 1000.0, y: 300.0 }, w: 1.4 },
    { d: 'M 700.0 490.0 L 700.0 630.0 L 1130.0 630.0', tone: 'flow', w: 1.4 },
    { d: 'M 0.0 570.0 L 700.0 570.0', tone: 'flow', w: 1.9 },
  ],
  nodes: [
    { x: 370.0, y: 270.0, status: 'ok', r: 6 },
    { x: 1000.0, y: 300.0, label: '日供 86 万m³', status: 'ok', r: 6 },
    { x: 1130.0, y: 630.0, label: '日供 120 万m³', status: 'warn', r: 6 },
  ],
  texts: [
    { x: 10.0, y: 60.0, text: '中牟分输 · 城市 / 工业 / 电厂三类用户', size: 12, tone: 'label' },
    { x: 280.0, y: 600.0, text: '西一线来气 DN1016', size: 10, tone: 'value' },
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

/** 上海化学工业区：罐区 / 装置区 / 围堤海岸 / 长栈桥码头（真实米制坐标，逐块按卫星底图量取） */
const CHEM_PARK: Scene = {
  vb: '0 0 2400 1600',
  geo: { center: [121.450000, 30.778800], style: 'satellite', z: 15, place: '上海 · 化学工业区' },
  areas: [
    { d: 'M 380 840 L 1140 840 L 1140 1320 L 380 1320 Z', tone: 'pit' },
    { d: 'M 600 150 L 1550 150 L 1550 520 L 600 520 Z', tone: 'field', label: '乙烯 / 炼油装置区' },
    { d: 'M 1400 960 L 1720 960 L 1720 1100 L 1400 1100 Z', tone: 'apron', label: '液体化工码头 / 罐区' },
  ],
  blocks: [
    { x: 500, y: 920, w: 34, h: 34, kind: 'tank', label: 'T-101', status: 'ok', hgt: 20 },
    { x: 580, y: 965, w: 34, h: 34, kind: 'tank', label: 'T-102', status: 'ok', hgt: 20 },
    { x: 680, y: 910, w: 34, h: 34, kind: 'tank', label: 'T-103', status: 'ok', hgt: 20 },
    { x: 770, y: 955, w: 34, h: 34, kind: 'tank', label: 'T-104', status: 'ok', hgt: 20 },
    { x: 870, y: 900, w: 34, h: 34, kind: 'tank', label: 'T-105', status: 'ok', hgt: 20 },
    { x: 945, y: 972, w: 34, h: 34, kind: 'tank', label: 'T-106', status: 'ok', hgt: 20 },
    { x: 510, y: 1100, w: 34, h: 34, kind: 'tank', label: 'T-107', status: 'ok', hgt: 20 },
    { x: 630, y: 1150, w: 34, h: 34, kind: 'tank', label: 'T-108', status: 'ok', hgt: 20 },
    { x: 750, y: 1130, w: 34, h: 34, kind: 'tank', label: 'T-109', status: 'ok', hgt: 20 },
    { x: 880, y: 1100, w: 34, h: 34, kind: 'tank', label: 'T-110', status: 'ok', hgt: 20 },
    { x: 1020, y: 980, w: 40, h: 40, kind: 'tank', label: '液氨球罐 T-201', status: 'warn', hgt: 24 },
    { x: 1085, y: 1045, w: 40, h: 40, kind: 'tank', label: '液氨球罐 T-202', status: 'warn', hgt: 24 },
    { x: 750, y: 320, w: 62, h: 40, kind: 'bld', label: '乙烯裂解炉区', status: 'ok', hgt: 55 },
    { x: 900, y: 370, w: 50, h: 36, kind: 'bld', label: '急冷 / 压缩区', status: 'ok', hgt: 40 },
    { x: 1080, y: 300, w: 72, h: 50, kind: 'bld', label: '常减压装置', status: 'ok', hgt: 32 },
    { x: 1260, y: 350, w: 46, h: 34, kind: 'bld', label: '聚烯烃包装', status: 'ok', hgt: 48 },
    { x: 1440, y: 410, w: 56, h: 30, kind: 'bld', label: '公用工程站', status: 'ok', hgt: 26 },
    { x: 1140, y: 470, w: 62, h: 34, kind: 'bld', label: '中央控制室', status: 'ok', hgt: 12 },
    { x: 2060, y: 1520, w: 46, h: 26, kind: 'platform', label: '3# 泊位 5万吨', status: 'ok', hgt: 6 },
    { x: 1960, y: 1460, w: 40, h: 22, kind: 'platform', label: '2# 泊位 3万吨', status: 'ok', hgt: 6 },
    { x: 1530, y: 1050, w: 120, h: 40, kind: 'cab', label: '罐区装车台', status: 'ok', hgt: 10 },
    { x: 1160, y: 890, w: 90, h: 40, kind: 'bld', label: '消防站 / 应急中心', status: 'ok', hgt: 12 },
  ],
  paths: [
    { d: 'M 0 1290 L 300 1230 L 600 1160 L 900 1090 L 1200 1020 L 1500 940 L 1800 860 L 2100 780 L 2400 700', tone: 'track', label: '护塘河' },
    { d: 'M 0 1160 L 300 1100 L 600 1030 L 900 960 L 1200 890 L 1500 810 L 1800 730 L 2100 650 L 2400 570', tone: 'road', label: '滨海大道' },
    { d: 'M 970 0 L 970 1270', tone: 'road', label: '联合路' },
    { d: 'M 1380 300 L 1380 1180', tone: 'road', label: '天华路' },
    { d: 'M 300 500 L 2380 500', tone: 'road', label: '园区大道' },
    { d: 'M 1430 1000 L 2080 1560', tone: 'track' },
  ],
  nodes: [
    { x: 420, y: 920, label: '', status: 'ok', r: 5 },
    { x: 1020, y: 980, label: '液氨球罐 1.62MPa', status: 'warn', r: 5 },
    { x: 750, y: 320, label: '乙烯裂解 E-1201 运行', status: 'ok', r: 5 },
    { x: 1080, y: 300, label: '常减压 负荷 92%', status: 'ok', r: 5 },
    { x: 880, y: 1100, label: '污水排口 COD 46mg/L', status: 'warn', r: 5 },
    { x: 2060, y: 1520, label: '3# 泊位 装船中', status: 'ok', r: 5 },
    { x: 1500, y: 500, label: '5# 门岗 危化车 12 辆', status: 'ok', r: 5 },
    { x: 1160, y: 890, label: '消防站 待命 2 车', status: 'ok', r: 5 },
  ],
  walls: [
    { d: 'M 0 1400 L 300 1340 L 600 1270 L 900 1200 L 1200 1130 L 1500 1050 L 1800 970 L 2100 890 L 2400 810 Z', h: 4.5, tone: 'wall', label: '海堤 围堤' },
    { d: 'M 420 880 L 420 120 L 1530 120 L 1530 500 L 1820 500 L 1820 860 L 1500 1100 L 1140 1340 L 420 1340 Z', h: 2.4, tone: 'fence', label: '园区周界围栏 8.6km' },
  ],
  texts: [
    { x: 680, y: 920, text: 'T-101 液位 78%', size: 12, tone: 'value' },
    { x: 150, y: 1270, text: '杭州湾', size: 15, tone: 'hint' },
    { x: 680, y: 1270, text: '液体化工罐区', size: 13, tone: 'label' },
    { x: 1890, y: 1490, text: '化工码头', size: 13, tone: 'label' },
    { x: 700, y: 200, text: '乙烯 / 炼油装置区', size: 13, tone: 'label' },
  ],
  hotspots: [
    { x: 750, y: 320, title: '乙烯裂解炉区', kind: 'camera', status: 'ok', channel: 'CAM-12 裂解炉平台', rows: [['裂解炉', '6 台 · 投用 5 台'], ['炉出口温度', '840 ℃'], ['装置负荷', '92%'], ['可燃气报警', '0']], note: 'BA-1102 计划 12/18 烧焦，已排入检修窗口。' },
    { x: 1020, y: 980, title: '液氨球罐 T-201', kind: 'alarm', status: 'warn', channel: 'CAM-31 球罐区', rows: [['罐容', '2 × 2,000 m³'], ['液位', '78%'], ['罐压', '1.62 MPa'], ['有毒气体', '0.4 ppm · 正常']], note: '1# 球罐安全阀上半年校验到期，检修单已下达。' },
    { x: 2040, y: 1508, title: '化工码头 3# 泊位', kind: 'station', status: 'ok', rows: [['泊位等级', '5 万吨级'], ['在泊船舶', '“宁化 6”'], ['作业', '甲醇卸船 3,200 t/h'], ['预计离泊', '20:30']], note: '接船软管试压记录已上传，输油臂静电接地正常。' }
  ],
};

const CHEM_UNIT: Scene = {
  vb: '0 0 540 380',
  geo: { center: [121.451470, 30.781300], style: 'satellite', z: 18, place: '上海 · 化工区 乙烯装置' },
  areas: [
    { d: 'M 220 135 L 465 135 L 465 250 L 220 250 Z', tone: 'field', label: '常减压装置区' },
    { d: 'M 470 120 L 615 120 L 615 230 L 470 230 Z', tone: 'field', label: '乙烯裂解装置区' },
    { d: 'M 30 -60 L 210 -60 L 210 130 L 30 130 Z', tone: 'pit', label: '中间罐组' },
  ],
  blocks: [
    { x: 235, y: 105, w: 17, h: 17, kind: 'tank', label: '常压塔 T-101', status: 'ok', hgt: 52 },
    { x: 270, y: 110, w: 15, h: 15, kind: 'tank', label: '减压塔 T-102', status: 'ok', hgt: 46 },
    { x: 330, y: 210, w: 46, h: 28, kind: 'bld', label: '加热炉 F-101', status: 'ok', hgt: 20 },
    { x: 280, y: 195, w: 58, h: 32, kind: 'bld', label: '换热网络 E-101~118', status: 'ok', hgt: 9 },
    { x: 390, y: 150, w: 40, h: 24, kind: 'bld', label: '常压泵区', status: 'ok', hgt: 8 },
    { x: 485, y: 130, w: 56, h: 32, kind: 'bld', label: '裂解炉 BA-1101', status: 'ok', hgt: 24 },
    { x: 570, y: 145, w: 17, h: 17, kind: 'tank', label: '急冷塔 T-201', status: 'ok', hgt: 44 },
    { x: 570, y: 225, w: 42, h: 26, kind: 'bld', label: '压缩机组 K-201', status: 'fault', hgt: 14 },
    { x: 105, y: -5, w: 30, h: 30, kind: 'tank', label: 'T-301 石脑油', status: 'ok', hgt: 18 },
    { x: 160, y: -5, w: 30, h: 30, kind: 'tank', label: 'T-302 石脑油', status: 'ok', hgt: 18 },
    { x: 105, y: 55, w: 30, h: 30, kind: 'tank', label: 'T-303 裂解汽油', status: 'ok', hgt: 18 },
    { x: 160, y: 55, w: 30, h: 30, kind: 'tank', label: 'T-304 裂解汽油', status: 'ok', hgt: 18 },
    { x: 180, y: 220, w: 56, h: 32, kind: 'bld', label: '装置控制室', status: 'ok', hgt: 12 },
  ],
  paths: [
    { d: 'M -80 115 L 620 115', tone: 'road', label: '装置区主干道' },
    { d: 'M 220 260 L 465 260 L 465 230', tone: 'track', label: '工艺管廊 Φ400' },
    { d: 'M 30 135 L 620 135', tone: 'track', label: '公用管廊 Φ600' },
  ],
  nodes: [
    { x: 235, y: 120, label: '常压塔 顶温 118℃', status: 'ok', r: 4 },
    { x: 330, y: 222, label: '加热炉 炉膛 760℃', status: 'ok', r: 4 },
    { x: 570, y: 235, label: 'K-201 振动 7.8mm/s', status: 'fault', r: 5 },
    { x: 130, y: 10, label: 'T-302 液位 64%', status: 'ok', r: 4 },
    { x: 180, y: 230, label: '中控室 DCS 正常', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 340, y: 268, text: '常减压装置', size: 13, tone: 'label' },
    { x: 525, y: 252, text: '乙烯裂解', size: 13, tone: 'label' },
  ],
  hotspots: [
    { x: 235.0, y: 120.0, title: '常压塔 T-101 顶温', kind: 'camera', status: 'ok', channel: 'CAM-31 常压塔顶平台', rows: [['顶温', '118 ℃'], ['塔压', '0.16 MPa'], ['回流比', '2.4']], note: '顶温稳定，回流比按 2.4 控制，未见冲塔风险。' },
    { x: 330.0, y: 222.0, title: '加热炉 F-101 炉膛', kind: 'camera', status: 'ok', channel: 'CAM-32 加热炉看火窗', rows: [['炉膛温度', '760 ℃'], ['排烟温度', '142 ℃'], ['热效率', '92.4%']], note: '四路火嘴燃烧均匀，氧含量 3.1%，热效率处于设计区间。' },
    { x: 180.0, y: 230.0, title: '装置控制室 · DCS', kind: 'station', status: 'ok', channel: 'CAM-35 中控室', rows: [['DCS 状态', '正常'], ['操作站', '6 台在线'], ['报警抑制', '2 条']], note: '常减压与乙烯两套装置共用中控室，操作站无离线、无未确认一级报警。' }
  ],
};

const CHEM_TANK: Scene = {
  vb: '0 0 700 420',
  geo: { center: [121.453845, 30.778256], style: 'satellite', z: 18, place: '上海 · 化工区 球罐区' },
  areas: [
    { d: 'M 500 130 L 910 130 L 910 330 L 500 330 Z', tone: 'apron', label: '装车泵区' },
  ],
  blocks: [
    { x: 185, y: 25, w: 32, h: 32, kind: 'tank', label: 'T-201 液氨', status: 'warn', hgt: 22 },
    { x: 258, y: 10, w: 32, h: 32, kind: 'tank', label: 'T-202 液氨', status: 'warn', hgt: 22 },
    { x: 370, y: 105, w: 32, h: 32, kind: 'tank', label: 'T-203 丙烯', status: 'ok', hgt: 22 },
    { x: 300, y: 150, w: 32, h: 32, kind: 'tank', label: 'T-204 乙烯', status: 'ok', hgt: 22 },
    { x: 425, y: 75, w: 32, h: 32, kind: 'tank', label: 'T-205 乙烯', status: 'ok', hgt: 22 },
    { x: 465, y: 140, w: 32, h: 32, kind: 'tank', label: 'T-206 乙烷', status: 'ok', hgt: 22 },
    { x: 520, y: 60, w: 32, h: 32, kind: 'tank', label: 'T-207 丙烯', status: 'ok', hgt: 22 },
    { x: 200, y: 250, w: 60, h: 30, kind: 'bld', label: '罐区泵房', status: 'ok', hgt: 9 },
    { x: 580, y: 160, w: 120, h: 36, kind: 'cab', label: '装车鹤管 6 套', status: 'ok', hgt: 9 },
    { x: 780, y: 280, w: 40, h: 24, kind: 'bld', label: '泡沫站', status: 'ok', hgt: 8 },
  ],
  paths: [
    { d: 'M 0 150 L 230 340 L 680 340', tone: 'road', label: '罐区西通道' },
    { d: 'M 230 -30 L 230 390', tone: 'road', label: '消防通道' },
    { d: 'M 150 265 L 910 265', tone: 'track', label: '公用管廊 Φ600 / Φ300' },
  ],
  nodes: [
    { x: 185, y: 40, label: 'T-201 液位 82%', status: 'ok', r: 5 },
    { x: 425, y: 90, label: 'T-205 压力 1.62MPa', status: 'warn', r: 5 },
    { x: 258, y: 20, label: '可燃气体探头 GD-12', status: 'fault', r: 5 },
    { x: 520, y: 60, label: 'T-203 液位 71%', status: 'ok', r: 4 },
    { x: 640, y: 170, label: '装车泵 P-301 运行', status: 'ok', r: 4 },
  ],
  walls: [
    { d: 'M 150 -20 L 555 -20 L 555 180 L 150 180 Z', h: 3, tone: 'wall', label: '球罐区防火堤 1.2m' },
  ],
  texts: [
    { x: 200, y: 45, text: '球罐区（液氨 / 丙烯 / 乙烯）', size: 13, tone: 'label' },
  ],
  hotspots: [
    { x: 185.0, y: 40.0, title: 'T-201 液氨球罐', kind: 'camera', status: 'ok', channel: 'CAM-41 球罐区东侧', rows: [['液位', '82%'], ['压力', '0.32 MPa'], ['罐温', '-2 ℃']], note: '液位接近高限，下一船到港前需安排外送平衡。' },
    { x: 258.0, y: 20.0, title: '可燃气体探头 GD-12', kind: 'alarm', status: 'warn', rows: [['浓度', '12% LEL'], ['报警阈值', '25% LEL'], ['趋势', '近 1h 上升 4%']], note: '探头位于 T-201 与 T-202 之间，浓度缓慢上升，已加密巡检。' },
    { x: 640.0, y: 170.0, title: '装车泵 P-301', kind: 'station', status: 'ok', channel: 'CAM-43 装车岛', rows: [['运行状态', '运行'], ['出口压力', '0.86 MPa'], ['今日装车', '18 车']], note: '装车鹤管 6 套在用 4 套，泵出口压力平稳。' }
  ],
};

const CHEM_HAZMAT: Scene = {
  vb: '0 0 600 420',
  geo: { center: [121.445140, 30.781570], style: 'satellite', z: 18, place: '上海 · 化工区 危化品库区' },
  areas: [
    { d: 'M 130 230 L 340 230 L 340 310 L 130 310 Z', tone: 'pit', label: '甲类库区' },
    { d: 'M 350 220 L 440 220 L 440 310 L 350 310 Z', tone: 'field', label: '乙类库区' },
    { d: 'M 130 315 L 320 315 L 320 385 L 130 385 Z', tone: 'apron', label: '剧毒 / 危废' },
    { d: 'M 330 315 L 450 315 L 450 385 L 330 385 Z', tone: 'field', label: '装卸 / 待检' },
  ],
  blocks: [
    { x: 140, y: 250, w: 100, h: 32, kind: 'bld', label: '甲类库 A-1', status: 'ok', hgt: 11 },
    { x: 260, y: 250, w: 96, h: 40, kind: 'bld', label: '甲类库 A-2', status: 'ok', hgt: 11 },
    { x: 365, y: 240, w: 60, h: 40, kind: 'bld', label: '乙类库 B-1', status: 'warn', hgt: 11 },
    { x: 160, y: 325, w: 80, h: 30, kind: 'bld', label: '剧毒品库 C-1', status: 'fault', hgt: 10 },
    { x: 355, y: 325, w: 76, h: 34, kind: 'bld', label: '危废暂存库', status: 'ok', hgt: 9 },
    { x: 270, y: 358, w: 66, h: 34, kind: 'cab', label: '装卸鹤管 / 待检车位', status: 'ok', hgt: 7 },
    { x: 460, y: 340, w: 34, h: 26, kind: 'bld', label: '洗消站', status: 'ok', hgt: 8 },
    { x: 50, y: 250, w: 26, h: 26, kind: 'tank', label: 'T-401 甲醇', status: 'ok', hgt: 18 },
    { x: 50, y: 300, w: 26, h: 26, kind: 'tank', label: 'T-402 丙酮', status: 'ok', hgt: 18 },
  ],
  paths: [
    { d: 'M 0 210 L 600 210', tone: 'road', label: '库区北环路' },
    { d: 'M 315 190 L 315 410', tone: 'route', label: '库区主通道' },
    { d: 'M 130 305 L 470 305', tone: 'track', label: '库区管廊' },
  ],
  nodes: [
    { x: 260, y: 270, label: 'A-2 库温 32℃ / 湿度 58%', status: 'ok', r: 5 },
    { x: 365, y: 260, label: 'B-1 可燃气体 18%LEL', status: 'warn', r: 5 },
    { x: 160, y: 340, label: 'C-1 双人双锁异常', status: 'fault', r: 5 },
    { x: 270, y: 375, label: '待检车位 6 辆', status: 'ok', r: 4 },
  ],
  walls: [
    { d: 'M 120 220 L 470 220 L 470 395 L 120 395 Z', h: 2.4, tone: 'fence', label: '库区周界围栏 1.2km' },
  ],
  texts: [
    { x: 140, y: 190, text: '甲类库区（≤200 ㎡ 分区）', size: 12, tone: 'label' },
  ],
  hotspots: [
    { x: 365.0, y: 260.0, title: 'B-1 库可燃气体', kind: 'alarm', status: 'warn', rows: [['浓度', '18% LEL'], ['阈值', '25% LEL'], ['通风', '已联锁启动']], note: 'B-1 库丙酮存放区浓度偏高，机械通风已联锁开启，需核实包装密封。' },
    { x: 160.0, y: 340.0, title: 'C-1 剧毒品库门禁', kind: 'alarm', status: 'fault', rows: [['异常', '单人开锁'], ['时间', '13:52'], ['处置', '已通知保卫']], note: '双人双锁被单人开启，属重大管理违章，已冻结该库当日出入库。' },
    { x: 260.0, y: 270.0, title: 'A-2 甲类库', kind: 'camera', status: 'ok', channel: 'CAM-51 甲类库 A-2', rows: [['库温', '32 ℃'], ['湿度', '58%'], ['喷淋', '待命']], note: '库温接近 35℃ 上限，午后需加强通风降温。' }
  ],
};

const CHEM_ALARM: Scene = {
  vb: '0 0 2400 1600',
  geo: { center: [121.450000, 30.778800], style: 'satellite', z: 15, place: '上海 · 化学工业区 安全监控' },
  areas: [
    { d: 'M 910 890 L 1140 890 L 1140 1090 L 910 1090 Z', tone: 'pit', label: '液氨球罐警戒区 500m' },
  ],
  paths: [
    { d: 'M 0 1160 L 300 1100 L 600 1030 L 900 960 L 1200 890 L 1500 810 L 1800 730 L 2100 650 L 2400 570', tone: 'road', label: '滨海大道' },
    { d: 'M 970 0 L 970 1270', tone: 'road', label: '联合路' },
    { d: 'M 300 500 L 2380 500', tone: 'road', label: '园区大道' },
    { d: 'M 1430 1000 L 2080 1560', tone: 'track', label: '化工码头长栈桥 1.2km' },
    { d: 'M 1160 890 L 1020 980', tone: 'route', label: '应急通道 1' },
    { d: 'M 1160 890 L 750 320', tone: 'route', label: '应急通道 2' },
  ],
  nodes: [
    { x: 1020, y: 980, label: '液氨球罐 T-201 压力高', status: 'warn', r: 6 },
    { x: 750, y: 320, label: '乙烯装置 明火报警', status: 'fault', r: 6 },
    { x: 880, y: 1100, label: '污水排口 COD 128mg/L', status: 'fault', r: 6 },
    { x: 1080, y: 300, label: '压缩机 K-201 振动 7.8', status: 'warn', r: 5 },
    { x: 2060, y: 1520, label: '3# 泊位 泄漏报警', status: 'fault', r: 6 },
    { x: 1500, y: 500, label: '5# 门岗 危化车待检', status: 'ok', r: 5 },
    { x: 1160, y: 890, label: '消防站 待命 2 车', status: 'ok', r: 5 },
    { x: 1380, y: 1180, label: 'VOC 站 1.8 倍超标', status: 'fault', r: 6 },
  ],
  walls: [
    { d: 'M 0 1400 L 300 1340 L 600 1270 L 900 1200 L 1200 1130 L 1500 1050 L 1800 970 L 2100 890 L 2400 810 Z', h: 4.5, tone: 'wall', label: '海堤 围堤' },
  ],
  texts: [
    { x: 150, y: 1270, text: '杭州湾', size: 15, tone: 'hint' },
  ],
  hotspots: [
    { x: 1020.0, y: 980.0, title: '液氨球罐 T-201 压力高', kind: 'alarm', status: 'fault', channel: 'CAM-31 球罐区', rows: [['报警值', '1.86 MPa'], ['阈值', '1.60 MPa'], ['联锁', '喷淋已启动']], note: '压力持续 12 分钟越限，喷淋投用后回落至 1.72 MPa，建议倒罐降压。' },
    { x: 750.0, y: 320.0, title: '乙烯装置明火报警', kind: 'alarm', status: 'fault', channel: 'CAM-34 裂解炉平台', rows: [['报警', '火焰探测 2 点'], ['视频', '已联动弹出'], ['处置', '现场确认中']], note: '与裂解炉看火窗视频联动，初判为炉膛火焰偏斜，非外溢火情。' },
    { x: 2060.0, y: 1520.0, title: '3# 泊位泄漏报警', kind: 'alarm', status: 'warn', channel: 'CAM-46 3# 泊位', rows: [['报警', '可燃气体 22% LEL'], ['在泊船舶', '宁化 6'], ['作业', '已停泵']], note: '装卸臂接口检出可燃气，已停泵拆臂，船舶保持惰化。' }
  ],
};

/** 天然气长输：气源—压气站—门站流向，按华北/西北相对方位排布（不是场站设备组态） */
const GAS_LONGHAUL: Scene = {
  geo: { center: [114.12, 34.769], style: 'satellite', z: 17, place: '郑州 · 西气东输中段 干线走廊' },
  vb: '0 0 1400 900',
  blocks: [
    { x: 113.0, y: 323.0, w: 54, h: 34, kind: 'cab', label: '阴保站 CP-07', status: 'ok' },
    { x: 820.0, y: 542.0, w: 60, h: 36, kind: 'cab', label: '计量橇', status: 'ok' },
  ],
  paths: [
    { d: 'M 0.0 200.0 L 1400.0 192.0', tone: 'road' },
    { d: 'M 250.0 50.0 L 260.0 900.0', tone: 'road' },
    { d: 'M 1000.0 50.0 L 1010.0 900.0', tone: 'track' },
    { d: 'M 0.0 410.0 L 700.0 408.0 L 1400.0 406.0', tone: 'flow', w: 2.0 },
    { d: 'M 0.0 492.0 L 700.0 490.0 L 1400.0 488.0', tone: 'flow', w: 2.0 },
  ],
  nodes: [
    { x: 310.0, y: 410.0, label: '1# 阀室', status: 'ok', r: 7 },
    { x: 660.0, y: 492.0, label: '2# 阀室', status: 'ok', r: 7 },
    { x: 1040.0, y: 406.0, label: '3# 阀室', status: 'warn', r: 7 },
  ],
  texts: [
    { x: 10.0, y: 120.0, text: '西气东输一线 / 二线 并行段', size: 12, tone: 'label' },
    { x: 10.0, y: 150.0, text: '连霍高速 G30', size: 10, tone: 'value' },
    { x: 10.0, y: 372.0, text: '西一线 DN1016 · 10.0MPa', size: 10, tone: 'value' },
    { x: 10.0, y: 542.0, text: '西二线 DN1219 · 10.0MPa', size: 10, tone: 'value' },
    { x: 400.0, y: 610.0, text: '管道埋深 1.8m · 三桩一牌齐全', size: 10, tone: 'value' },
  ],
};

/** 园区总览：2.5D 楼宇 + 环形道路 + 门禁/视频点位，回答“园区里有什么、哪里在动” */
/* ---------- 智慧 HR：总部园区（研发 / 产品 / 销售 / 职能 四中心） ---------- */
const HR_HQ: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 40 L 960 40 L 960 1240 L 40 1240 Z', tone: 'yard' },
    { d: 'M 700 700 L 900 700 L 900 980 L 700 980 Z', tone: 'green', label: '中央绿地', labelAt: { x: 800, y: 840 } },
    { d: 'M 120 1040 L 440 1040 L 440 1180 L 120 1180 Z', tone: 'pit', label: '访客停车 · 86 位', labelAt: { x: 280, y: 1115 } },
  ],
  blocks: [
    { x: 120, y: 120, w: 320, h: 140, kind: 'bld', label: 'A 栋 · 研发中心', status: 'ok', hgt: 34 },
    { x: 500, y: 120, w: 340, h: 140, kind: 'bld', label: 'B 栋 · 总部职能', status: 'ok', hgt: 30 },
    { x: 120, y: 330, w: 300, h: 120, kind: 'bld', label: 'C 栋 · 产品与设计', status: 'warn', hgt: 24 },
    { x: 480, y: 330, w: 280, h: 120, kind: 'bld', label: 'D 栋 · 销售与客户成功', status: 'ok', hgt: 24 },
    { x: 120, y: 520, w: 260, h: 110, kind: 'bld', label: '人才发展中心', status: 'ok', hgt: 18 },
    { x: 440, y: 520, w: 200, h: 110, kind: 'bld', label: '员工餐厅', status: 'ok', hgt: 12 },
    { x: 700, y: 520, w: 160, h: 110, kind: 'bld', label: 'HR 数据中心', status: 'ok', hgt: 20 },
    { x: 460, y: 42, w: 120, h: 24, kind: 'gate', label: '北门' },
    { x: 460, y: 1212, w: 120, h: 24, kind: 'gate', label: '南门' },
  ],
  paths: [
    { d: 'M 460 80 L 460 1220', tone: 'road', label: '园区主路', labelAt: { x: 470, y: 300 } },
    { d: 'M 70 290 L 940 290', tone: 'road' },
    { d: 'M 70 470 L 940 470', tone: 'road' },
    { d: 'M 70 660 L 940 660', tone: 'road' },
    { d: 'M 70 1000 L 940 1000', tone: 'road' },
    { d: 'M 70 70 L 940 70', tone: 'align', dashed: true, label: '周界 1.2 km', labelAt: { x: 875, y: 60 } },
    { d: 'M 70 1210 L 940 1210', tone: 'align', dashed: true },
    { d: 'M 380 632 C 410 636 420 640 440 644', tone: 'flow', label: '人才动线', labelAt: { x: 405, y: 620 } },
  ],
  nodes: [
    { x: 460, y: 80, label: '', status: 'ok', r: 6 },
    { x: 460, y: 1210, label: '', status: 'ok', r: 6 },
    { x: 280, y: 290, label: '', status: 'ok', r: 4 },
    { x: 640, y: 290, label: '', status: 'ok', r: 4 },
    { x: 280, y: 470, label: '', status: 'warn', r: 5 },
    { x: 640, y: 470, label: '', status: 'ok', r: 4 },
    { x: 760, y: 660, label: '', status: 'ok', r: 4 },
    { x: 280, y: 1000, label: '', status: 'idle', r: 5 },
  ],
  texts: [
    { x: 130, y: 285, text: '研发 66 人 · 编制 72', size: 11, tone: 'value' },
    { x: 510, y: 285, text: '职能 104 人 · 编制 112', size: 11, tone: 'value' },
    { x: 130, y: 480, text: '产品 19 人 · 缺口 5', size: 10, tone: 'hint' },
    { x: 490, y: 480, text: '销售 / 客户成功 51 人', size: 10, tone: 'hint' },
    { x: 130, y: 655, text: '本月新人 8 · 培训 6 项', size: 10, tone: 'hint' },
    { x: 710, y: 655, text: '在册 221 / 编制 268', size: 10, tone: 'hint' },
    { x: 120, y: 1030, text: '● 今日出勤 97.2% · 迟到 9 人次', size: 11, tone: 'value' },
    { x: 900, y: 1000, text: '离职风险 10 人', size: 10, tone: 'hint', anchor: 'end' },
  ],
};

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
  geo: { center: [114.1125, 34.7645], style: 'satellite', z: 17, place: '郑州 · 西气东输中段 中牟压气站' },
  vb: '0 0 1500 1000',
  blocks: [
    { x: 540.0, y: 535.0, w: 120, h: 50, kind: 'bld', label: '压缩机厂房', status: 'ok', hgt: 16 },
    { x: 680.0, y: 600.0, w: 60, h: 32, kind: 'bld', status: 'ok', hgt: 10 },
    { x: 680.0, y: 553.0, w: 60, h: 26, kind: 'bld', status: 'ok', hgt: 8 },
    { x: 790.0, y: 604.0, w: 40, h: 24, kind: 'bld', status: 'ok', hgt: 9 },
    { x: 492.0, y: 627.0, w: 46, h: 22, kind: 'bld', label: '综合楼', status: 'ok', hgt: 12 },
    { x: 730.0, y: 387.0, w: 40, h: 26, kind: 'bld', label: '消防水池', status: 'ok', hgt: 5 },
    { x: 571.0, y: 381.0, w: 18, h: 18, kind: 'tank', label: '排污罐', status: 'ok' },
    { x: 1120.0, y: 408.0, w: 100, h: 64, kind: 'bld', label: '中牟分输站', status: 'ok', hgt: 12 },
    { x: 108.0, y: 427.0, w: 44, h: 26, kind: 'cab', label: '阴保站', status: 'ok' },
  ],
  paths: [
    { d: 'M 0.0 264.0 L 1500.0 256.0', tone: 'road' },
    { d: 'M 590.0 264.0 L 580.0 1000.0', tone: 'road' },
    { d: 'M 0.0 630.0 L 250.0 630.0 L 484.0 630.0', tone: 'flow', w: 1.9 },
    { d: 'M 0.0 466.0 L 250.0 466.0 L 484.0 466.0', tone: 'flow', w: 1.9 },
    { d: 'M 777.0 630.0 L 1130.0 629.0 L 1500.0 628.0', tone: 'flow', label: '出站去南京', labelAt: { x: 1130.0, y: 629.0 }, w: 1.9 },
  ],
  nodes: [
    { x: 130.0, y: 630.0, label: '1# 阀室', status: 'ok', r: 6 },
    { x: 130.0, y: 466.0, label: '2# 阀室', status: 'ok', r: 6 },
    { x: 1170.0, y: 628.0, label: '3# 阀室', status: 'ok', r: 6 },
  ],
  texts: [
    { x: 50.0, y: 800.0, text: '中牟压气站 · 西气东输一线中段', size: 12, tone: 'label' },
    { x: 8.0, y: 600.0, text: '西一线 DN1016', size: 10, tone: 'value' },
    { x: 8.0, y: 404.0, text: '西二线 DN1219', size: 10, tone: 'value' },
    { x: 1050.0, y: 696.0, text: '', size: 10, tone: 'value' },
    { x: 50.0, y: 218.0, text: '连霍高速 G30', size: 10, tone: 'value' },
  ],
  walls: [
    { d: 'M 484.0 360.0 L 777.0 360.0 L 777.0 662.0 L 484.0 662.0 L 484.0 360.0', h: 3.2, tone: 'wall', label: '中牟压气站' },
  ],
  hotspots: [
    { x: 540, y: 545, title: '中牟压气站', kind: 'camera', status: 'ok', channel: 'CAM-05 压缩机厂房', rows: [['压缩机组', '3 用 1 备 · 2×18 MW'], ['进站压力', '6.8 MPa'], ['出站压力', '9.6 MPa'], ['日输气量', '3,860 万 m³']], note: '3# 机组 12 月 20 日进 8,000 h 保养，已预留备用机组。' },
    { x: 130, y: 630, title: '1# 阀室', kind: 'valve', status: 'ok', rows: [['干线', '西一线 DN1016'], ['阀位', '全开'], ['阀室压力', '9.4 MPa'], ['可燃气体', '0 ppm']], note: '远程关断测试每季度一次，上次 11/28 通过。' },
    { x: 1170, y: 628, title: '3# 阀室 · 出站方向', kind: 'valve', status: 'warn', rows: [['干线', '西一线 DN1016 · 去南京'], ['阀位', '全开'], ['阀室压力', '9.1 MPa'], ['可燃气体', '12 ppm · 微渗']], note: '阀腔微渗，已降负荷观察并安排 12/17 带压密封。' }
  ],
};

/** 天然气安全报警：储罐区/阀室/第三方施工的风险点位、泄漏扩散与巡检布控 */
const GAS_SAFETY: Scene = {
  geo: { center: [114.114, 34.766], style: 'satellite', z: 17, place: '郑州 · 中牟压气站 泄漏应急' },
  vb: '0 0 1400 900',
  areas: [
    { d: 'M 1120.0 570.0 L 1112.5 636.8 L 1090.3 700.2 L 1054.5 757.0 L 1007.0 804.5 L 950.2 840.3 L 886.8 862.5 L 820.0 870.0 L 753.2 862.5 L 689.8 840.3 L 633.0 804.5 L 585.5 757.0 L 549.7 700.2 L 527.5 636.8 L 520.0 570.0 L 527.5 503.2 L 549.7 439.8 L 585.5 383.0 L 633.0 335.5 L 689.8 299.7 L 753.2 277.5 L 820.0 270.0 L 886.8 277.5 L 950.2 299.7 L 1007.0 335.5 L 1054.5 383.0 L 1090.3 439.8 L 1112.5 503.2 Z', tone: 'pit' },
    { d: 'M 900.0 570.0 L 898.0 587.8 L 892.1 604.7 L 882.5 619.9 L 869.9 632.5 L 854.7 642.1 L 837.8 648.0 L 820.0 650.0 L 802.2 648.0 L 785.3 642.1 L 770.1 632.5 L 757.5 619.9 L 747.9 604.7 L 742.0 587.8 L 740.0 570.0 L 742.0 552.2 L 747.9 535.3 L 757.5 520.1 L 770.1 507.5 L 785.3 497.9 L 802.2 492.0 L 820.0 490.0 L 837.8 492.0 L 854.7 497.9 L 869.9 507.5 L 882.5 520.1 L 892.1 535.3 L 898.0 552.2 Z', tone: 'apron' },
  ],
  blocks: [
    { x: 490.0, y: 485.0, w: 120, h: 50, kind: 'bld', label: '压缩机厂房', status: 'ok', hgt: 16 },
    { x: 630.0, y: 550.0, w: 60, h: 32, kind: 'bld', status: 'ok', hgt: 10 },
  ],
  paths: [
    { d: 'M 0.0 200.0 L 1400.0 192.0', tone: 'road', label: '连霍高速', labelAt: { x: 1400.0, y: 192.0 } },
    { d: 'M 540.0 200.0 L 530.0 900.0', tone: 'road' },
    { d: 'M 0.0 570.0 L 350.0 570.0 L 727.0 570.0', tone: 'flow', w: 1.9 },
    { d: 'M 727.0 570.0 L 1400.0 568.0', tone: 'flow', w: 1.9 },
    { d: 'M 280.0 490.0 L 200.0 650.0 L 80.0 810.0', tone: 'track', dashed: true, label: '疏散通道', labelAt: { x: 200.0, y: 650.0 }, w: 1.2 },
    { d: 'M 820.0 570.0 L 820.0 470.0 L 700.0 390.0', tone: 'flow', dashed: true, label: '放空管线', labelAt: { x: 820.0, y: 470.0 } },
  ],
  nodes: [
    { x: 820.0, y: 570.0, label: '泄漏点 L-03', status: 'fault', r: 8 },
    { x: 440.0, y: 250.0, label: '消防车 2 辆', status: 'ok', r: 6 },
    { x: 280.0, y: 490.0, label: '警戒 300m', status: 'warn', r: 6 },
    { x: 80.0, y: 830.0, label: '疏散集结点', status: 'ok', r: 6 },
  ],
  texts: [
    { x: 880.0, y: 750.0, text: 'L-03 泄漏 · 半径 300m 警戒', size: 12, tone: 'label' },
    { x: 40.0, y: 150.0, text: '接警 15:16 · 关阀 15:24 · 放空 15:31', size: 11, tone: 'value' },
    { x: 10.0, y: 542.0, text: '西一线 DN1016', size: 10, tone: 'value' },
  ],
  walls: [
    { d: 'M 434.0 310.0 L 727.0 310.0 L 727.0 612.0 L 434.0 612.0 L 434.0 310.0', h: 3.2, tone: 'wall' },
  ],
  hotspots: [
    { x: 820, y: 570, title: '泄漏点 L-03', kind: 'alarm', status: 'fault', rows: [['甲烷浓度', '28% LEL'], ['扩散半径', '300 m']], note: '放空联锁已动作，扩散范围按 300m 警戒布控，应急队已进场。' },
    { x: 280, y: 490, title: '警戒线 · 300m', kind: 'work', status: 'warn', rows: [['警戒半径', '300 m'], ['布控人员', '8 人']], note: '下风向警戒线与交通管制已布设，无关人员禁止进入。' },
    { x: 440, y: 250, title: '消防救援集结点', kind: 'work', status: 'ok', rows: [['到场车辆', '2 辆'], ['出水时间', '3 min']], note: '消防车在集合点待命，接令后 3 分钟内抵达泄漏点上风向。' }
  ],
};

/** 天然气能效：上游计量—城市门站—分区分用户，供销差与管损/自用气 */
const GAS_EFFICIENCY: Scene = {
  geo: { center: [114.114, 34.766], style: 'satellite', z: 17, place: '郑州 · 中牟压气站 能耗与管损' },
  vb: '0 0 1400 900',
  blocks: [
    { x: 490.0, y: 485.0, w: 120, h: 50, kind: 'bld', label: '压缩机厂房', status: 'ok', hgt: 16 },
    { x: 630.0, y: 550.0, w: 60, h: 32, kind: 'bld', label: '过滤计量', status: 'ok', hgt: 10 },
    { x: 442.0, y: 577.0, w: 46, h: 22, kind: 'bld', label: '综合楼', status: 'ok', hgt: 12 },
  ],
  paths: [
    { d: 'M 0.0 200.0 L 1400.0 192.0', tone: 'road', label: '连霍高速', labelAt: { x: 1400.0, y: 192.0 } },
    { d: 'M 540.0 200.0 L 530.0 900.0', tone: 'road' },
    { d: 'M 0.0 570.0 L 350.0 570.0 L 727.0 570.0', tone: 'flow', w: 1.9 },
    { d: 'M 727.0 570.0 L 1050.0 569.0 L 1400.0 568.0', tone: 'flow', w: 1.9 },
  ],
  nodes: [
    { x: 790.0, y: 620.0, label: '自耗气 0.32 万', status: 'warn', r: 6 },
    { x: 1000.0, y: 610.0, label: '管损 0.8%', status: 'ok', r: 6 },
    { x: 440.0, y: 250.0, label: '电耗 1.86 万kWh/d', status: 'ok', r: 6 },
  ],
  texts: [
    { x: 10.0, y: 120.0, text: '压气站 能耗 / 自用气 / 管损', size: 12, tone: 'label' },
    { x: 0.0, y: 542.0, text: '进站 42.6 万m³/d', size: 10, tone: 'value' },
    { x: 1060.0, y: 542.0, text: '出站 41.8 万m³/d', size: 10, tone: 'value' },
  ],
  walls: [
    { d: 'M 434.0 310.0 L 727.0 310.0 L 727.0 612.0 L 434.0 612.0 L 434.0 310.0', h: 3.2, tone: 'wall' },
  ],
  hotspots: [
    { x: 630, y: 550, title: '过滤计量橇', kind: 'station', status: 'ok', rows: [['外输流量', '41.8 万m³/d'], ['计量偏差', '0.3%']], note: '过滤分离与超声计量运行正常，可与上游交接数据自动对账。' },
    { x: 790, y: 620, title: '自耗气计量', kind: 'station', status: 'ok', rows: [['自耗气', '0.32 万m³/d'], ['占外输', '0.77%']], note: '压缩机与加热炉自耗气单独计量，超阈值自动提示能效异常。' },
    { x: 1000, y: 610, title: '管损监测', kind: 'alarm', status: 'warn', rows: [['管损率', '0.8%'], ['阈值', '0.5%']], note: '管损高于考核阈值，建议核对计量差与阀室泄漏排查。' }
  ],
};

/** 化工公用管廊：码头—装置区 主管廊 与 支线（真实经纬度） */
const CHEM_CORRIDOR: Scene = {
  vb: '0 0 2400 1600',
  geo: { center: [121.452800, 30.775100], style: 'satellite', z: 15, place: '上海 · 化工区 公用管廊' },
  paths: [
    { d: 'M 1622.9 1284.5 L 1586.0 980.7 L 1565.4 713.8 L 1586.0 570.1 L 1709.1 467.4', tone: 'route', label: '码头—装置区 主管廊 Φ600' },
    { d: 'M 1586.0 570.1 L 1996.6 570.1 L 1996.6 713.8', tone: 'route', label: '乙烯支线 Φ400' },
    { d: 'M 1565.4 713.8 L 1380.7 713.8 L 1380.7 1021.7 L 1298.5 1186.0', tone: 'track', label: '罐区支线 Φ300' },
    { d: 'M 1709.1 467.4 L 1462.8 426.4 L 1442.3 364.8', tone: 'track', label: '火炬线 Φ250' },
  ],
  blocks: [
    { x: 1941.6, y: 555.6, w: 110, h: 70, kind: 'bld', label: '乙烯装置', status: 'ok', hgt: 22 },
    { x: 1663.1, y: 396.4, w: 92, h: 60, kind: 'bld', label: '常减压装置', status: 'ok', hgt: 20 },
    { x: 1556.0, y: 685.8, w: 60, h: 56, kind: 'bld', label: '中央控制室', status: 'ok', hgt: 12 },
    { x: 1950.0, y: 1652.7, w: 52, h: 52, kind: 'cab', label: '码头 1# 泊位', status: 'ok', hgt: 8 },
  ],
  nodes: [
    { x: 1622.9, y: 1284.5, label: '管廊起点 计量站', status: 'ok', r: 4 },
    { x: 1586.0, y: 713.8, label: '管墩 P-14 位移 3mm', status: 'warn', r: 4 },
    { x: 1996.6, y: 631.7, label: '乙烯支线 阀门室', status: 'ok', r: 4 },
    { x: 1298.5, y: 1186.0, label: '罐区切断阀', status: 'ok', r: 4 },
    { x: 1442.3, y: 364.8, label: '火炬分液罐', status: 'ok', r: 4 },
  ],
};

function chemScene(title: string, sub: string): Scene {
  const copy = structuredClone(CHEM_PARK);
  copy.texts = copy.texts?.map((t, i) =>
    i === 0 ? { ...t, text: title } : i === 1 ? { ...t, text: sub } : t,
  );
  return copy;
}

/** 厂区总平面：主厂房 / 冷却塔 / 升压站 / 煤场 / 除灰 / 氨区 */
const POWER_PLANT: Scene = {
  geo: { center: [116.5392, 39.88687], style: 'satellite', z: 17, place: '北京·王四营 华能北京热电厂' },
  vb: '0 0 1400 1080',
  blocks: [
    { x: 449.0, y: 345.5, w: 244, h: 165, kind: 'bld', label: '封闭煤场 2×9 万 t', status: 'ok', hgt: 26 },
    { x: 427.5, y: 521.5, w: 297, h: 99, kind: 'bld', label: '锅炉房 4×830t/h', status: 'idle', hgt: 46 },
    { x: 410.5, y: 644.5, w: 319, h: 57, kind: 'bld', label: '汽机房 845MW', status: 'idle', hgt: 36 },
    { x: 632.0, y: 378.0, w: 96, h: 56, kind: 'cab', label: '集控中心', status: 'ok', hgt: 14 },
    { x: 354.0, y: 548.0, w: 92, h: 64, kind: 'bld', status: 'ok', hgt: 12 },
    { x: 401.0, y: 733.0, w: 62, h: 62, kind: 'tank', label: '脱硫塔', status: 'ok' },
    { x: 530.0, y: 740.0, w: 40, h: 40, kind: 'tank', label: '液氨罐', status: 'warn' },
    { x: 584.0, y: 740.0, w: 40, h: 40, kind: 'tank', status: 'warn' },
    { x: 235.0, y: 251.0, w: 110, h: 62, kind: 'cab', status: 'ok', hgt: 16 },
    { x: 545.0, y: 455.0, w: 70, h: 70, kind: 'tank', label: '冷却塔 1#', status: 'idle' },
    { x: 615.0, y: 847.0, w: 78, h: 78, kind: 'tank', label: '冷却塔 2#', status: 'idle' },
    { x: 723.0, y: 806.0, w: 80, h: 80, kind: 'tank', label: '3#', status: 'idle' },
    { x: 725.0, y: 909.0, w: 82, h: 82, kind: 'tank', label: '4#', status: 'idle' },
    { x: 960.0, y: 562.0, w: 140, h: 44, kind: 'bld', label: '余热锅炉 A', status: 'ok', hgt: 34 },
    { x: 1152.5, y: 562.0, w: 145, h: 44, kind: 'bld', status: 'ok', hgt: 34 },
    { x: 961.0, y: 621.0, w: 138, h: 46, kind: 'bld', label: '燃机房 A', status: 'ok', hgt: 30 },
    { x: 1154.0, y: 621.0, w: 142, h: 46, kind: 'bld', label: '燃机房 B', status: 'ok', hgt: 30 },
    { x: 1047.0, y: 696.0, w: 210, h: 42, kind: 'bld', label: '汽机房 二拖一', status: 'ok', hgt: 28 },
    { x: 1100.0, y: 510.0, w: 20, h: 20, kind: 'tank', status: 'ok' },
    { x: 1292.0, y: 510.0, w: 20, h: 20, kind: 'tank', status: 'ok' },
    { x: 1126.0, y: 488.0, w: 200, h: 92, kind: 'platform', label: '升压站 220kV', status: 'ok' },
    { x: 991.0, y: 424.0, w: 78, h: 52, kind: 'bld', label: '天然气调压站', status: 'warn', hgt: 12 },
    { x: 907.0, y: 473.0, w: 46, h: 46, kind: 'tank', label: '热水锅炉房', status: 'ok' },
  ],
  paths: [
    { d: 'M 0.0 40.0 L 1400.0 40.0', tone: 'road', label: '广渠路', labelAt: { x: 1400.0, y: 40.0 }, w: 1.8 },
    { d: 'M 0.0 922.0 L 1400.0 922.0', tone: 'road', label: '王四营北路', labelAt: { x: 1400.0, y: 922.0 }, w: 1.6 },
    { d: 'M 180.0 20.0 L 180.0 940.0', tone: 'road', label: '高碑店路', labelAt: { x: 180.0, y: 940.0 }, w: 1.6 },
    { d: 'M 1340.0 20.0 L 1340.0 940.0', tone: 'road', label: '东五环', labelAt: { x: 1340.0, y: 940.0 }, w: 1.9 },
    { d: 'M 880.0 60.0 L 880.0 890.0', tone: 'road', w: 1.3 },
    { d: 'M 200.0 770.0 L 1280.0 770.0', tone: 'road', w: 1.2 },
    { d: 'M 571.0 342.0 L 571.0 450.0 L 576.0 450.0', tone: 'flow', label: '输煤栈桥', labelAt: { x: 571.0, y: 450.0 }, w: 1.4 },
    { d: 'M 1152.0 598.0 L 1152.0 654.0', tone: 'flow', w: 1.5 },
    { d: 'M 1152.0 654.0 L 1260.0 654.0 L 1260.0 442.0', tone: 'flow', label: '220kV 出线', labelAt: { x: 1260.0, y: 654.0 }, w: 1.6 },
  ],
  nodes: [
    { x: 900.0, y: 140.0, label: '全厂 2,691MW', status: 'ok', r: 6 },
    { x: 1060.0, y: 732.0, label: '三期 2×498MW 运行', status: 'ok', r: 6 },
  ],
  texts: [
    { x: 210.0, y: 35.0, text: '一期 845MW 应急备用 · 三期 998MW 联合循环 · 供热 8,300 万 ㎡', size: 10, tone: 'label' },
    { x: 210.0, y: 1045.0, text: '6 台燃气热水锅炉 696MW · 厂用电率 4.8% · 供电气耗 0.185 m³/kWh', size: 10, tone: 'hint' },
  ],
  walls: [
    { d: 'M 200.0 60.0 L 1285.0 60.0 L 1285.0 895.0 L 200.0 895.0 L 200.0 60.0', h: 4.2, tone: 'wall' },
  ],
  hotspots: [
    { x: 1226, y: 534, title: '220kV 升压站', kind: 'camera', status: 'ok', channel: 'CAM-18 升压站 GIS 室', rows: [['主变', '3 台 · 2 用 1 备'], ['220kV 出线', '4 回 · 送电 3 回'], ['上网负荷', '742 MW'], ['功率因数', '0.98']], note: '2# 主变油温 62℃，低于告警值 75℃，冷却器运行正常。' },
    { x: 632, y: 378, title: '全厂负荷 · 主控室', kind: 'station', status: 'ok', rows: [['全厂装机', '2,691 MW'], ['当前负荷', '1,986 MW'], ['发电气耗', '0.185 m³/kWh'], ['厂用电率', '4.8%']], note: '三期 2 拖 1 联合循环投运，供电煤耗同比下降 3.2 g/kWh。' },
    { x: 571, y: 450, title: '输煤栈桥 · 煤场', kind: 'camera', status: 'warn', channel: 'CAM-26 煤场东侧', rows: [['煤场库存', '11.2 万 t · 可用 9 天'], ['入炉煤量', '6,800 t/d'], ['煤质热值', '4,960 kcal/kg'], ['皮带', '3 条 · 运行 2 条']], note: '3# 皮带导料槽积煤偏高，已安排夜间清扫。' }
  ],
};

/** 机组运行：锅炉—汽机—发电机—凝汽器—给水的汽水流程 */
const POWER_UNIT: Scene = {
  geo: { center: [116.54442, 39.8877], style: 'satellite', z: 18, place: '北京·王四营 三期燃气机组' },
  vb: '0 0 900 680',
  areas: [
    { d: 'M 150.0 70.0 L 870.0 70.0 L 870.0 600.0 L 150.0 600.0 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 264.0, y: 394.0, w: 140, h: 44, kind: 'bld', label: '余热锅炉 A', status: 'ok', hgt: 36 },
    { x: 265.0, y: 455.0, w: 138, h: 46, kind: 'bld', label: '燃机 A 78%', status: 'ok', hgt: 30 },
    { x: 405.0, y: 311.0, w: 18, h: 18, kind: 'tank', status: 'ok' },
    { x: 297.0, y: 268.0, w: 74, h: 48, kind: 'bld', label: '调压站', status: 'warn', hgt: 12 },
    { x: 456.5, y: 394.0, w: 145, h: 44, kind: 'bld', label: '余热锅炉 B', status: 'ok', hgt: 36 },
    { x: 458.0, y: 455.0, w: 142, h: 46, kind: 'bld', label: '燃机 B 74%', status: 'ok', hgt: 30 },
    { x: 600.0, y: 311.0, w: 18, h: 18, kind: 'tank', status: 'ok' },
    { x: 351.0, y: 526.0, w: 210, h: 42, kind: 'bld', label: '汽机房 ST 320MW', status: 'ok', hgt: 26 },
    { x: 435.0, y: 236.0, w: 190, h: 88, kind: 'platform', label: '主变 / 升压站 246MVA', status: 'ok' },
  ],
  paths: [
    { d: 'M 110.0 130.0 L 890.0 130.0', tone: 'road', w: 1.3 },
    { d: 'M 260.0 80.0 L 260.0 580.0', tone: 'road', w: 1.2 },
    { d: 'M 450.0 80.0 L 450.0 580.0', tone: 'road', w: 1.2 },
    { d: 'M 334.0 244.0 L 334.0 350.0', tone: 'flow', w: 1.5 },
    { d: 'M 334.0 394.0 L 334.0 410.0', tone: 'flow', w: 1.5 },
    { d: 'M 529.0 244.0 L 529.0 350.0', tone: 'flow', w: 1.5 },
    { d: 'M 529.0 394.0 L 529.0 410.0', tone: 'flow', w: 1.5 },
    { d: 'M 334.0 458.0 L 380.0 505.0', tone: 'flow', w: 1.6 },
    { d: 'M 529.0 458.0 L 490.0 505.0', tone: 'flow', w: 1.6 },
    { d: 'M 456.0 528.0 L 520.0 192.0', tone: 'flow', w: 1.8 },
  ],
  nodes: [
    { x: 210.0, y: 372.0, label: '排烟 585℃', status: 'ok', r: 4 },
    { x: 650.0, y: 372.0, label: '排烟 578℃', status: 'ok', r: 4 },
    { x: 334.0, y: 244.0, label: '2.6 MPa', status: 'warn', r: 4 },
    { x: 700.0, y: 130.0, label: '220kV 母线', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 160.0, y: 100.0, text: '燃机 → 余热锅炉 → 汽机 二拖一 · 联合循环效率 59.2%', size: 10, tone: 'label' },
    { x: 160.0, y: 640.0, text: 'NOₓ 12 mg/m³ · 负荷率 76% · 供热抽汽 420 t/h', size: 10, tone: 'hint' },
  ],
  hotspots: [
    { x: 265, y: 455, title: '燃机 A', kind: 'station', status: 'ok', rows: [['负荷率', '78%'], ['排烟温度', '585 ℃']], note: '燃机 A 处于联合循环运行工况，排烟温度与余热锅炉入口偏差在控。' },
    { x: 264, y: 394, title: '余热锅炉 A', kind: 'station', status: 'ok', rows: [['主汽压力', '2.6 MPa'], ['给水流量', '186 t/h']], note: '余热锅炉汽包水位与主汽温度稳定，可切换至汽机侧调负荷。' },
    { x: 351, y: 526, title: '汽机房 · ST', kind: 'station', status: 'ok', rows: [['出力', '320 MW'], ['振动', '2.1 mm/s']], note: '汽轮发电机组振动与轴温正常，具备参与调峰能力。' },
    { x: 435, y: 236, title: '主变 / 升压站', kind: 'station', status: 'ok', rows: [['容量', '246 MVA'], ['220kV 母线', '运行']], note: '主变油温与 220kV 母线电压正常，送出线路无越限。' }
  ],
};

/** 电网潮流：220kV/110kV 主接线与送出方向 */
const POWER_GRID: Scene = {
  geo: { center: [116.54189, 39.88777], style: 'satellite', z: 17, place: '北京·王四营 电力送出' },
  vb: '0 0 1300 900',
  blocks: [
    { x: 846.0, y: 498.0, w: 200, h: 92, kind: 'platform', status: 'ok' },
    { x: 767.0, y: 706.0, w: 210, h: 42, kind: 'bld', label: '汽机房', status: 'ok', hgt: 26 },
    { x: 681.0, y: 631.0, w: 138, h: 46, kind: 'bld', label: '燃机房 A', status: 'ok', hgt: 30 },
    { x: 874.0, y: 631.0, w: 142, h: 46, kind: 'bld', label: '燃机房 B', status: 'ok', hgt: 30 },
    { x: 1002.0, y: 423.0, w: 96, h: 66, kind: 'cab', label: '双桥 220kV 变 68%', status: 'ok', hgt: 12 },
    { x: 1082.0, y: 583.0, w: 96, h: 66, kind: 'cab', label: '王四营 220kV 变 71%', status: 'ok', hgt: 12 },
    { x: 942.0, y: 783.0, w: 96, h: 66, kind: 'cab', label: '垡头 110kV 83%', status: 'warn', hgt: 12 },
    { x: 1074.0, y: 712.0, w: 92, h: 64, kind: 'cab', label: '定福庄 110kV', status: 'ok', hgt: 12 },
  ],
  paths: [
    { d: 'M 1000.0 50.0 L 1000.0 870.0', tone: 'road', label: '东五环', labelAt: { x: 1000.0, y: 870.0 }, w: 1.9 },
    { d: 'M 0.0 50.0 L 1300.0 50.0', tone: 'road', label: '广渠路', labelAt: { x: 1300.0, y: 50.0 }, w: 1.7 },
    { d: 'M 0.0 872.0 L 1300.0 872.0', tone: 'road', label: '王四营北路', labelAt: { x: 1300.0, y: 872.0 }, w: 1.5 },
    { d: 'M 1046.0 430.0 L 1050.0 390.0', tone: 'flow', label: 'Ⅰ 回 220kV', labelAt: { x: 1050.0, y: 390.0 }, w: 1.8 },
    { d: 'M 1046.0 470.0 L 1130.0 550.0', tone: 'flow', label: 'Ⅱ 回 220kV', labelAt: { x: 1130.0, y: 550.0 }, w: 1.8 },
    { d: 'M 900.0 500.0 L 970.0 720.0 L 990.0 750.0', tone: 'flow', label: 'Ⅲ 回 220kV', labelAt: { x: 970.0, y: 720.0 }, w: 1.7 },
    { d: 'M 1000.0 510.0 L 1100.0 650.0 L 1120.0 680.0', tone: 'flow', label: '110kV 送出', labelAt: { x: 1100.0, y: 650.0 }, w: 1.5 },
  ],
  texts: [
    { x: 680.0, y: 510.0, text: '升压站 246MVA', size: 9, tone: 'label' },
    { x: 30.0, y: 30.0, text: '220kV 4 回 + 110kV 6 回送出 · 年上网 42.6 亿 kWh', size: 10, tone: 'label' },
    { x: 30.0, y: 845.0, text: 'AGC 调节 12 次/d · 无功 0.98 · 黑启动电源 1# 燃机', size: 10, tone: 'hint' },
  ],
  hotspots: [
    { x: 1002, y: 423, title: '双桥 220kV 变', kind: 'station', status: 'ok', rows: [['负载率', '68%'], ['母线电压', '228 kV']], note: '双桥变负载与母线电压正常，可承接机组增出力。' },
    { x: 1082, y: 583, title: '王四营 220kV 变', kind: 'station', status: 'warn', rows: [['负载率', '71%'], ['N-1 裕度', '不足']], note: '王四营变负载偏高，N-1 方式下存在过载风险，建议转移部分负荷。' },
    { x: 942, y: 783, title: '垡头 110kV 变', kind: 'station', status: 'ok', rows: [['负载率', '83%'], ['出线', '6 回']], note: '垡头变接近满载，迎峰时段需重点关注主变油温与出线潮流。' }
  ],
};

/** 能耗分析：燃料—燃烧—厂用电分项的计量拓扑 */
const POWER_ENERGY: Scene = {
  geo: { center: [116.54423, 39.88651], style: 'satellite', z: 18, place: '北京·王四营 能效分析' },
  vb: '0 0 760 520',
  areas: [
    { d: 'M 50.0 30.0 L 710.0 30.0 L 710.0 490.0 L 50.0 490.0 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 112.0, y: 100.0, w: 96, h: 52, kind: 'bld', label: '气量计量间', status: 'ok', hgt: 12 },
    { x: 243.0, y: 101.0, w: 74, h: 46, kind: 'bld', label: '调压站', status: 'warn', hgt: 12 },
    { x: 210.0, y: 241.0, w: 140, h: 42, kind: 'bld', label: '余热锅炉', status: 'ok', hgt: 34 },
    { x: 211.0, y: 300.0, w: 138, h: 44, kind: 'bld', label: '燃机房', status: 'ok', hgt: 30 },
    { x: 402.5, y: 241.0, w: 145, h: 42, kind: 'bld', label: '余热锅炉', status: 'ok', hgt: 34 },
    { x: 404.0, y: 300.0, w: 142, h: 44, kind: 'bld', label: '燃机房', status: 'ok', hgt: 30 },
    { x: 297.0, y: 375.0, w: 210, h: 40, kind: 'bld', label: '汽机房', status: 'ok', hgt: 24 },
    { x: 542.0, y: 171.0, w: 96, h: 62, kind: 'bld', label: '供热首站', status: 'ok', hgt: 16 },
  ],
  paths: [
    { d: 'M 160.0 74.0 L 240.0 78.0', tone: 'flow', w: 1.4 },
    { d: 'M 280.0 102.0 L 280.0 254.0', tone: 'flow', label: '天然气 2.6 MPa', labelAt: { x: 280.0, y: 254.0 }, w: 1.8 },
    { d: 'M 320.0 240.0 L 320.0 202.0', tone: 'flow', label: '烟气', labelAt: { x: 320.0, y: 202.0 }, w: 1.4 },
    { d: 'M 280.0 198.0 L 340.0 335.0', tone: 'flow', label: '高压蒸汽', labelAt: { x: 340.0, y: 335.0 }, w: 1.6 },
    { d: 'M 475.0 198.0 L 440.0 335.0', tone: 'flow', w: 1.6 },
    { d: 'M 402.0 375.0 L 520.0 140.0', tone: 'flow', label: '电能', labelAt: { x: 520.0, y: 140.0 }, w: 1.9 },
  ],
  nodes: [
    { x: 160.0, y: 74.0, label: '1,240 万 m³/d', status: 'ok', r: 4 },
    { x: 280.0, y: 220.0, label: '效率 86.4%', status: 'ok', r: 4 },
    { x: 402.0, y: 355.0, label: '效率 47.8%', status: 'ok', r: 4 },
    { x: 590.0, y: 140.0, label: '420 t/h', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 50.0, y: 50.0, text: '联合循环效率 59.2% · 供电气耗 0.185 m³/kWh', size: 10, tone: 'label' },
    { x: 50.0, y: 475.0, text: '排烟 88℃ · 真空 -94 kPa · 综合厂用电率 4.8%', size: 10, tone: 'hint' },
  ],
  hotspots: [
    { x: 112, y: 100, title: '气量计量间', kind: 'station', status: 'ok', rows: [['耗气', '1.86 万m³/d'], ['单位气耗', '0.42 kWh']], note: '燃料气计量与机组出力联合核算，单位气耗偏离基线自动提示。' },
    { x: 243, y: 101, title: '调压站', kind: 'station', status: 'ok', rows: [['进口压力', '2.6 MPa'], ['出口压力', '1.8 MPa']], note: '调压橇双路自动切换，超压切断与放空联锁正常。' },
    { x: 542, y: 171, title: '供热首站', kind: 'station', status: 'ok', rows: [['供热量', '420 t/h'], ['回水温度', '58 ℃']], note: '供热首站按热负荷曲线调阀，抽汽量与发电负荷协同优化。' }
  ],
};


/** 告警中心：锅炉 / 汽机 / 电气 / 辅机四区告警点位与应急资源 */
const POWER_ALARM: Scene = {
  geo: { center: [116.5392, 39.88687], style: 'satellite', z: 17, place: '北京·王四营 全厂安全应急' },
  vb: '0 0 1400 1080',
  blocks: [
    { x: 449.0, y: 345.5, w: 244, h: 165, kind: 'bld', label: '封闭煤场', status: 'ok', hgt: 26 },
    { x: 427.5, y: 521.5, w: 297, h: 99, kind: 'bld', label: '锅炉房', status: 'ok', hgt: 46 },
    { x: 410.5, y: 644.5, w: 319, h: 57, kind: 'bld', label: '汽机房', status: 'idle', hgt: 36 },
    { x: 545.0, y: 455.0, w: 70, h: 70, kind: 'tank', status: 'idle' },
    { x: 615.0, y: 847.0, w: 78, h: 78, kind: 'tank', label: '冷却塔区', status: 'idle' },
    { x: 723.0, y: 806.0, w: 80, h: 80, kind: 'tank', status: 'idle' },
    { x: 725.0, y: 909.0, w: 82, h: 82, kind: 'tank', status: 'idle' },
    { x: 960.0, y: 562.0, w: 140, h: 44, kind: 'bld', label: '余热锅炉', status: 'ok', hgt: 34 },
    { x: 1152.5, y: 562.0, w: 145, h: 44, kind: 'bld', status: 'ok', hgt: 34 },
    { x: 961.0, y: 621.0, w: 138, h: 46, kind: 'bld', label: '燃机房 A', status: 'ok', hgt: 30 },
    { x: 1154.0, y: 621.0, w: 142, h: 46, kind: 'bld', label: '燃机房 B', status: 'ok', hgt: 30 },
    { x: 1047.0, y: 696.0, w: 210, h: 42, kind: 'bld', label: '汽机房', status: 'ok', hgt: 28 },
    { x: 1126.0, y: 488.0, w: 200, h: 92, kind: 'platform', label: '升压站', status: 'ok' },
    { x: 991.0, y: 424.0, w: 78, h: 52, kind: 'bld', status: 'fault', hgt: 12 },
    { x: 401.0, y: 733.0, w: 62, h: 62, kind: 'tank', status: 'warn' },
    { x: 530.0, y: 740.0, w: 40, h: 40, kind: 'tank', status: 'fault' },
    { x: 584.0, y: 740.0, w: 40, h: 40, kind: 'tank', status: 'warn' },
    { x: 255.0, y: 243.0, w: 70, h: 46, kind: 'tank', status: 'warn' },
    { x: 907.0, y: 473.0, w: 46, h: 46, kind: 'tank', status: 'warn' },
    { x: 270.0, y: 783.0, w: 200, h: 26, kind: 'bld', status: 'warn', hgt: 6 },
  ],
  paths: [
    { d: 'M 0.0 40.0 L 1400.0 40.0', tone: 'road', label: '广渠路', labelAt: { x: 1400.0, y: 40.0 }, w: 1.7 },
    { d: 'M 0.0 922.0 L 1400.0 922.0', tone: 'road', label: '王四营北路', labelAt: { x: 1400.0, y: 922.0 }, w: 1.6 },
    { d: 'M 880.0 60.0 L 880.0 890.0', tone: 'road', w: 1.3 },
    { d: 'M 880.0 210.0 L 880.0 540.0 L 880.0 890.0', tone: 'route', dashed: true, label: '疏散通道 A', labelAt: { x: 880.0, y: 540.0 }, w: 1.5 },
    { d: 'M 1030.0 360.0 L 1030.0 210.0 L 880.0 210.0', tone: 'route', dashed: true, w: 1.4 },
    { d: 'M 880.0 760.0 L 560.0 760.0 L 560.0 890.0', tone: 'route', dashed: true, w: 1.4 },
    { d: 'M 1226.0 372.0 L 1226.0 260.0 L 1100.0 210.0 L 880.0 210.0', tone: 'route', dashed: true, w: 1.5 },
  ],
  nodes: [
    { x: 1030.0, y: 398.0, label: '天然气泄漏 · 一级', status: 'fault', r: 7 },
    { x: 464.0, y: 720.0, label: '液氨泄漏 · 二级', status: 'warn', r: 6 },
    { x: 930.0, y: 450.0, label: '热水锅炉超压', status: 'warn', r: 5 },
    { x: 1140.0, y: 860.0, label: '南门集合点', status: 'ok', r: 6 },
    { x: 310.0, y: 200.0, label: '厂前区集合点', status: 'ok', r: 6 },
  ],
  texts: [
    { x: 210.0, y: 35.0, text: '在册风险点 6 · 今日报警 4 · 一级 1 · 平均处置 18min', size: 10, tone: 'label' },
    { x: 210.0, y: 1045.0, text: '应急队伍 4 支 / 86 人 · 消防车 3 台 · 与王四营消防站联动 6min', size: 10, tone: 'hint' },
  ],
  walls: [
    { d: 'M 200.0 60.0 L 1285.0 60.0 L 1285.0 895.0 L 200.0 895.0 L 200.0 60.0', h: 4.2, tone: 'wall' },
  ],
  hotspots: [
    { x: 427.5, y: 521.5, title: '锅炉房', kind: 'alarm', status: 'fault', rows: [['告警', '热水锅炉超压'], ['处置', '已联锁停炉']], note: '锅炉汽包压力越限触发联锁停炉，已推送集控并隔离主汽门。' },
    { x: 960, y: 562, title: '余热锅炉', kind: 'alarm', status: 'warn', rows: [['告警', '汽包水位低'], ['处置', '加泵上水']], note: '余热锅炉水位低告警，给水泵已切至备用并加大上水。' },
    { x: 715, y: 741, title: '冷却塔区', kind: 'camera', status: 'ok', channel: 'CAM-27 冷却塔区', rows: [['码流', '1080P · 在线'], ['录像', '7 天循环']], note: '冷却塔风机与淋水填料视频在线，可辅助判断塔温异常。' }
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

/** 交通：路网总览（快速路环线 / 主干道 / 高速出入口） */

/* ---------- 真实地理：北京国贸 / 东三环（1 场景单位 = 1 米，底图为真实瓦片） ---------- */
const TR_BASE: [number, number] = [116.46, 39.9095]; // 底图中心（国贸桥）
const TR_C: [number, number] = [116.4591, 39.9095]; // 业务要素对齐原点（与底图同系，含标定偏移，勿混用）
const M_LNG = 85200;
const M_LAT = 111000;
const gx = (lng: number, spanX = 2400) => +(spanX / 2 + (lng - TR_C[0]) * M_LNG).toFixed(1);
const gy = (lat: number, spanY = 1600) => +(spanY / 2 - (lat - TR_C[1]) * M_LAT).toFixed(1);
const seg = (a: [number, number], b: [number, number], spanX = 2400, spanY = 1600) =>
  `M ${gx(a[0], spanX)} ${gy(a[1], spanY)} L ${gx(b[0], spanX)} ${gy(b[1], spanY)}`;

/* 国贸片区主干路网（真实经纬度，五页共用） */
const TR_ROADS: SPath[] = [
  { d: seg([116.46, 39.9185], [116.46, 39.901]), tone: 'route', label: '东三环中路' },
  { d: seg([116.448, 39.9095], [116.479, 39.9095]), tone: 'route', label: '建国门外大街' },
  { d: seg([116.4555, 39.9152], [116.473, 39.9152]), tone: 'road', label: '光华路' },
  { d: seg([116.452, 39.9028], [116.479, 39.9028]), tone: 'road', label: '通惠河北路' },
  { d: seg([116.47, 39.9162], [116.47, 39.9018]), tone: 'road', label: '大望路' },
  { d: seg([116.4652, 39.9152], [116.4652, 39.9095]), tone: 'track' },
];

/** 交通总览：国贸 / 东三环 真实路网 + 关键路口 */
const TRAFFIC_OVERVIEW: Scene = {
  vb: '0 0 2400 1600',
  geo: { center: TR_BASE, style: 'satellite', place: '北京 · 国贸 / 东三环' },
  paths: [
    ...TR_ROADS,
    { d: seg([116.46, 39.9128], [116.46, 39.9108]), tone: 'flow', label: '北向拥堵 86m' },
    { d: seg([116.4612, 39.9095], [116.4652, 39.9095]), tone: 'flow' },
  ],
  nodes: [
    { x: gx(116.46), y: gy(39.9095), label: '国贸桥 3.8k', status: 'warn', r: 5 },
    { x: gx(116.46), y: gy(39.9152), label: '光华桥 2.6k', status: 'ok', r: 4 },
    { x: gx(116.47), y: gy(39.9095), label: '大望桥 3.1k', status: 'ok', r: 4 },
    { x: gx(116.4652), y: gy(39.9095), label: '金桐路口 1.9k', status: 'ok', r: 4 },
    { x: gx(116.46), y: gy(39.9028), label: '通惠河北 2.2k', status: 'fault', r: 4 },
  ],
  hotspots: [
    { x: gx(116.46), y: gy(39.9095), title: '国贸桥 · 东三环断面', kind: 'camera', status: 'warn', channel: 'CAM-03 国贸桥东南角', rows: [['断面流量', '4,860 辆/h'], ['平均车速', '24 km/h'], ['排队长度', '420 m'], ['信号周期', '150 s · 绿信比 0.42']], note: '17:10 起北向排队回溢至光华桥，已联动上游 3 个路口延长绿信比 6 s。' },
    { x: gx(116.4652), y: gy(39.9095), title: '金桐路口 · 卡口', kind: 'camera', status: 'ok', channel: 'CAM-07 金桐路口', rows: [['断面流量', '1,720 辆/h'], ['平均车速', '41 km/h'], ['排队长度', '80 m'], ['信号控制', '自适应 · 周期 120 s']], note: '工作日 17:00–19:00 启用潮汐配时，东进口左转增加 1 条待行区。' },
    { x: gx(116.46), y: gy(39.9028), title: '通惠河北 · 事件点', kind: 'alarm', status: 'fault', rows: [['事件类型', '两车追尾 · 占用 1 条车道'], ['发生时间', '17:42'], ['处置状态', '交警到场 · 拖车 6 min'], ['影响长度', '1.1 km']], note: '建议经广渠路分流，已推送导航与路侧诱导屏。' }
  ],
};

/** 交通流量：断面检测点 + 饱和段 */
const TRAFFIC_FLOW: Scene = {
  vb: '0 0 2400 1600',
  geo: { center: TR_BASE, style: 'satellite', place: '北京 · 国贸 断面检测' },
  paths: [
    ...TR_ROADS,
    { d: seg([116.46, 39.9135], [116.46, 39.9112]), tone: 'flow' },
    { d: seg([116.46, 39.9072], [116.46, 39.9048]), tone: 'flow' },
    { d: seg([116.466, 39.9095], [116.4696, 39.9095]), tone: 'flow' },
  ],
  nodes: [
    { x: gx(116.46), y: gy(39.9158), label: '断面 A 4.6k', status: 'ok', r: 4 },
    { x: gx(116.46), y: gy(39.9122), label: '断面 B 5.2k', status: 'warn', r: 4 },
    { x: gx(116.46), y: gy(39.9095), label: '断面 C 3.8k', status: 'fault', r: 5 },
    { x: gx(116.46), y: gy(39.9032), label: '断面 D 4.1k', status: 'ok', r: 4 },
    { x: gx(116.4562), y: gy(39.9095), label: '断面 E 2.9k', status: 'ok', r: 4 },
    { x: gx(116.4672), y: gy(39.9095), label: '断面 F 3.4k', status: 'ok', r: 4 },
    { x: gx(116.47), y: gy(39.9138), label: '断面 G 2.2k', status: 'ok', r: 4 },
    { x: gx(116.4578), y: gy(39.9152), label: '断面 H 1.8k', status: 'ok', r: 4 },
  ],
  hotspots: [
    { x: 1276.7, y: 800, title: '断面 C · 三环北进口', kind: 'camera', status: 'warn', channel: 'CAM-03 国贸桥北断面', rows: [['断面流量', '3,826 辆/h'], ['平均车速', '26 km/h'], ['时间占有率', '32%']], note: '晚高峰北进口排队溢出至光华路，已联动上游诱导屏分流。' },
    { x: 1890.1, y: 800, title: '断面 F · 建国路东进口', kind: 'camera', status: 'ok', channel: 'CAM-06 建国路东断面', rows: [['断面流量', '3,412 辆/h'], ['平均车速', '41 km/h'], ['时间占有率', '24%']], note: '东进口运行平稳，绿信比按 42s 维持。' },
    { x: 2128.7, y: 322.7, title: '断面 G · 大望路北', kind: 'camera', status: 'ok', channel: 'CAM-07 大望路北断面', rows: [['断面流量', '2,214 辆/h'], ['平均车速', '47 km/h'], ['时间占有率', '18%']], note: '大望路北向断面，作为国贸片区分流校核点。' }
  ],
};

/** 信号控制：国贸桥路口渠化（约 700m × 520m 近景） */
const TRAFFIC_SIGNAL: Scene = {
  vb: '0 0 1100 740',
  geo: { center: TR_BASE, style: 'satellite', z: 17, place: '北京 · 国贸桥路口' },
  paths: [
    { d: seg([116.4565, 39.9095], [116.4638, 39.9095], 1100, 740), tone: 'road', label: '建国门外大街' },
    { d: seg([116.46, 39.9134], [116.46, 39.9058], 1100, 740), tone: 'road', label: '东三环中路' },
    // 排队车流（四个进口道）
    { d: seg([116.4572, 39.90975], [116.4596, 39.90975], 1100, 740), tone: 'flow' },
    { d: seg([116.4604, 39.90925], [116.4628, 39.90925], 1100, 740), tone: 'flow' },
    { d: seg([116.45982, 39.9122], [116.45982, 39.9102], 1100, 740), tone: 'flow' },
    { d: seg([116.46018, 39.9068], [116.46018, 39.9088], 1100, 740), tone: 'track' },
  ],
  nodes: [
    { x: gx(116.4568, 1100), y: gy(39.90982, 740), label: '相位 A 东行 42s', status: 'ok', r: 4 },
    { x: gx(116.4632, 1100), y: gy(39.90918, 740), label: '相位 B 西行 18s', status: 'ok', r: 4 },
    { x: gx(116.4606, 1100), y: gy(39.9076, 740), label: '相位 C 南行 36s', status: 'warn', r: 4 },
    { x: gx(116.4594, 1100), y: gy(39.9114, 740), label: '相位 D 北行 24s', status: 'ok', r: 4 },
  ],
  hotspots: [
    { x: 677.8, y: 580.9, title: '相位 C · 南行 36s', kind: 'camera', status: 'warn', channel: 'CAM-12 国贸桥南进口', rows: [['相位时长', '南行 36s'], ['排队长度', '220 m'], ['饱和度', '0.94']], note: '南进口二次排队，建议南行绿延长 6s、西行压缩 4s。' },
    { x: 354.0, y: 334.5, title: '相位 A · 东行 42s', kind: 'camera', status: 'ok', channel: 'CAM-10 建国路东进口', rows: [['相位时长', '东行 42s'], ['排队长度', '96 m'], ['饱和度', '0.68']], note: '东进口放行充分，可作为南行延长的绿信比来源。' },
    { x: 899.3, y: 405.5, title: '相位 B · 西行 18s', kind: 'camera', status: 'ok', channel: 'CAM-11 建国路西进口', rows: [['相位时长', '西行 18s'], ['排队长度', '64 m'], ['饱和度', '0.71']], note: '西进口饱和度 0.71，压缩空间有限，建议只做 2s 微调。' }
  ],
};

/** 事件处置：国贸桥西 追尾（约 1.6km × 1.1km） */
const TRAFFIC_INCIDENT: Scene = {
  vb: '0 0 1600 1100',
  geo: { center: [116.4606, 39.9098], style: 'satellite', place: '北京 · 国贸 事件处置' },
  areas: [
    { d: seg([116.4536, 39.9132], [116.4676, 39.9132], 1600, 1100) + seg([116.4676, 39.9132], [116.4676, 39.9064], 1600, 1100) + seg([116.4676, 39.9064], [116.4536, 39.9064], 1600, 1100) + seg([116.4536, 39.9064], [116.4536, 39.9132], 1600, 1100) + ' Z', tone: 'pit' },
  ],
  paths: [
    { d: seg([116.46, 39.9162], [116.46, 39.9032], 1600, 1100), tone: 'route' },
    { d: seg([116.4536, 39.9095], [116.4676, 39.9095], 1600, 1100), tone: 'route' },
    // 管控圈边界（约 500m 见方）
    { d: seg([116.4536, 39.9132], [116.4676, 39.9132], 1600, 1100), tone: 'flow' },
    { d: seg([116.4676, 39.9132], [116.4676, 39.9064], 1600, 1100), tone: 'flow' },
    { d: seg([116.4676, 39.9064], [116.4536, 39.9064], 1600, 1100), tone: 'flow' },
    { d: seg([116.4536, 39.9064], [116.4536, 39.9132], 1600, 1100), tone: 'flow' },
    { d: seg([116.4576, 39.9104], [116.4594, 39.9101], 1600, 1100), tone: 'flow' },
  ],
  blocks: [
    { x: gx(116.4578, 1600) - 16, y: gy(39.9098, 1100) - 16, w: 32, h: 32, kind: 'cab', status: 'fault', hgt: 14 },
    { x: gx(116.4556, 1600) - 22, y: gy(39.9102, 1100) - 12, w: 44, h: 24, kind: 'cab', status: 'ok', hgt: 8 },
    { x: gx(116.4598, 1600) - 22, y: gy(39.9088, 1100) - 12, w: 44, h: 24, kind: 'cab', status: 'ok', hgt: 10 },
  ],
  nodes: [
    { x: gx(116.4578, 1600), y: gy(39.9098, 1100), label: '事故点 追尾 占用两车道', status: 'fault', r: 5 },
    { x: gx(116.4626, 1600), y: gy(39.90912, 1100), label: '上游分流点 A', status: 'warn', r: 4 },
    { x: gx(116.4578, 1600), y: gy(39.9078, 1100), label: '分流点 B 建国路西', status: 'warn', r: 4 },
    { x: gx(116.4542, 1600), y: gy(39.9122, 1100), label: '管控圈 500m', status: 'ok', r: 3 },
    { x: gx(116.4646, 1600), y: gy(39.9070, 1100), label: '现场封控组', status: 'ok', r: 4 },
  ],
  hotspots: [
    { x: 689.2, y: 516.7, title: '事故点 · 两车追尾', kind: 'alarm', status: 'fault', channel: 'CAM-21 事故点球机', rows: [['事件类型', '两车追尾'], ['占用车道', '内侧 2 条'], ['处置状态', '清障中']], note: '14:02 接报，救援车 8 分钟到场，预计 20 分钟恢复通行。' },
    { x: 1268.6, y: 827.5, title: '现场封控组 · 500m 圈', kind: 'work', status: 'warn', channel: '单兵 04', rows: [['封控范围', '500 m'], ['锥桶', '已布设 42 只'], ['到场力量', '交警 4 / 路政 2']], note: '封控圈按预案设于事故点下游，预留救援通道。' },
    { x: 1098.2, y: 592.2, title: '上游分流点 A', kind: 'station', status: 'ok', rows: [['分流方向', '光华路 → 建国路'], ['诱导屏', '2 块已发布'], ['分流率', '31%']], note: '上游 1.2km 诱导屏已切换，分流率较上一时段提升 9 个百分点。' }
  ],
};

/** 视频卡口：卡口 / 电警 / 违停 / 瞭望 点位 */
const TRAFFIC_SECURITY: Scene = {
  vb: '0 0 2400 1600',
  geo: { center: TR_BASE, style: 'satellite', place: '北京 · 国贸 视频卡口' },
  paths: [...TR_ROADS],
  blocks: [
    { x: gx(116.46) - 40, y: gy(39.9145) - 5, w: 80, h: 10, kind: 'gate', status: 'ok', hgt: 8 },
    { x: gx(116.46) - 40, y: gy(39.906) - 5, w: 80, h: 10, kind: 'gate', status: 'ok', hgt: 8 },
    { x: gx(116.4653) - 5, y: gy(39.9095) - 40, w: 10, h: 80, kind: 'gate', status: 'warn', hgt: 8 },
    { x: gx(116.4562) - 5, y: gy(39.9095) - 40, w: 10, h: 80, kind: 'gate', status: 'ok', hgt: 8 },
  ],
  nodes: [
    { x: gx(116.46), y: gy(39.9145), label: '卡口 01 三环北', status: 'ok', r: 4 },
    { x: gx(116.46), y: gy(39.906), label: '卡口 02 三环南', status: 'ok', r: 4 },
    { x: gx(116.4653), y: gy(39.9095), label: '电警 03 建国路东', status: 'warn', r: 4 },
    { x: gx(116.4562), y: gy(39.9095), label: '电警 04 建国路西', status: 'ok', r: 4 },
    { x: gx(116.47), y: gy(39.9136), label: '违停 05 大望路', status: 'ok', r: 4 },
    { x: gx(116.4652), y: gy(39.9148), label: '视频杆 06 金桐东路', status: 'fault', r: 4 },
    { x: gx(116.4602), y: gy(39.9108), label: '高空瞭望', status: 'ok', r: 4 },
    { x: gx(116.4636), y: gy(39.908), label: '人脸抓拍', status: 'ok', r: 4 },
  ],
  hotspots: [
    { x: 1719.7, y: 211.7, title: '视频杆 06 金桐东路', kind: 'camera', status: 'fault', channel: 'CAM-06 金桐东路球机', rows: [['设备', '球机 32 倍'], ['在线状态', '离线 12 min'], ['最近心跳', '14:08:31']], note: '离线超 10 分钟，已派单至运维，影响金桐路口东侧视频巡查。' },
    { x: 1276.7, y: 245.0, title: '卡口 01 三环北', kind: 'camera', status: 'ok', channel: 'CAM-01 三环北卡口', rows: [['今日过车', '48,216 辆'], ['号牌识别率', '98.6%'], ['布控命中', '3 次']], note: '卡口过车量居片区首位，识别率稳定在 98% 以上。' },
    { x: 1583.4, y: 966.5, title: '人脸抓拍 · 三环南辅路', kind: 'camera', status: 'ok', channel: 'CAM-09 人脸抓拍', rows: [['今日抓拍', '12,408 张'], ['比对命中', '37 人'], ['误报率', '0.8%']], note: '抓拍点位覆盖南辅路步行通道，命中记录已推送属地派出所。' }
  ],
};

const WATER_OVERVIEW: Scene = {
  geo: { center: [116.4462, 40.0302], style: 'satellite', z: 17, place: '北京·来广营 第九水厂' },
  vb: '0 0 1000 900',
  areas: [
    { d: 'M 70.0 120.0 L 640.0 120.0 L 640.0 605.0 L 70.0 605.0 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 427.0, y: 466.0, w: 166, h: 20, kind: 'basin', status: 'ok' },
    { x: 427.0, y: 492.0, w: 166, h: 20, kind: 'basin', status: 'ok' },
    { x: 427.0, y: 518.0, w: 166, h: 20, kind: 'basin', status: 'ok' },
    { x: 427.0, y: 544.0, w: 166, h: 20, kind: 'basin', status: 'ok' },
    { x: 423.0, y: 403.0, w: 210, h: 146, kind: 'bld', label: 'V 型滤池车间 24 组', status: 'ok', hgt: 9 },
    { x: 152.0, y: 375.0, w: 96, h: 150, kind: 'basin', label: '清水池 1#', status: 'ok' },
    { x: 262.0, y: 375.0, w: 96, h: 150, kind: 'basin', label: '清水池 2#', status: 'ok' },
    { x: 463.0, y: 595.0, w: 26, h: 26, kind: 'tank', label: '回流池', status: 'ok' },
    { x: 643.0, y: 408.0, w: 54, h: 40, kind: 'bld', label: '加氯加药间', status: 'ok', hgt: 6 },
    { x: 639.0, y: 288.0, w: 62, h: 44, kind: 'bld', label: '送水泵房', status: 'ok', hgt: 7 },
    { x: 287.0, y: 564.0, w: 74, h: 28, kind: 'bld', label: '中控楼', status: 'ok', hgt: 8 },
    { x: 521.0, y: 623.0, w: 74, h: 30, kind: 'bld', label: '污泥脱水', status: 'ok', hgt: 6 },
  ],
  paths: [
    { d: 'M 30.0 592.0 L 1000.0 592.0', tone: 'road', label: '厂前路', labelAt: { x: 1000.0, y: 592.0 }, w: 1.6 },
    { d: 'M 618.0 110.0 L 618.0 600.0', tone: 'road', w: 1.2 },
    { d: 'M 696.0 250.0 L 696.0 592.0 L 1000.0 592.0', tone: 'flow', label: '出厂干管 DN1600', labelAt: { x: 696.0, y: 592.0 }, w: 2.2 },
    { d: 'M 70.0 214.0 L 148.0 214.0 L 148.0 410.0 L 70.0 410.0', tone: 'track', w: 1.3 },
  ],
  nodes: [
    { x: 148.0, y: 310.0, label: '进厂 48 万m³/d', status: 'ok', r: 5 },
    { x: 732.0, y: 490.0, label: '出厂 0.42 MPa', status: 'ok', r: 5 },
    { x: 648.0, y: 354.0, label: '滤后 0.08 NTU', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 604.0, y: 586.0, text: '平流沉淀池 4 组', size: 10, tone: 'label' },
    { x: 170.0, y: 150.0, text: '设计规模 50 万 m³/d · 占地 26 公顷', size: 11, tone: 'label' },
    { x: 170.0, y: 750.0, text: '南水北调来水 → 预臭氧 → 沉淀 → 滤池 → 清水池 → 送水泵房', size: 10, tone: 'hint' },
  ],
  walls: [
    { d: 'M 70.0 120.0 L 640.0 120.0 L 640.0 605.0 L 70.0 605.0 L 70.0 120.0', h: 3.4, tone: 'wall' },
  ],
  hotspots: [
    { x: 148, y: 310, title: '进厂计量 · 来水口', kind: 'camera', status: 'ok', channel: 'CAM-02 进厂计量间', rows: [['来水', '南水北调 · 2 路'], ['进厂流量', '19.8 万 m³/d'], ['原水浊度', '3.2 NTU'], ['余氯', '0.3 mg/L']], note: '东干渠来水稳定，双路计量偏差 0.6%。' },
    { x: 648, y: 354, title: '滤池 · 滤后水', kind: 'station', status: 'ok', rows: [['滤池', '24 格 · 运行 22 格'], ['滤速', '8.6 m/h'], ['滤后浊度', '0.08 NTU'], ['反冲洗', '2 格 · 进行中']], note: '12 格滤料使用超 24 个月，列入明年更换计划。' },
    { x: 732, y: 490, title: '送水泵房 · 出厂干管', kind: 'camera', status: 'ok', channel: 'CAM-08 送水泵房', rows: [['送水泵', '5 台 · 运行 4 台'], ['出厂压力', '0.42 MPa'], ['出厂流量', '17.6 万 m³/d'], ['余氯', '0.62 mg/L']], note: '出厂干管 DN1600 北环压力偏低 0.03 MPa，已调 2# 泵频率。' }
  ],
};

/** 供水管网：三级管网 / 阀门 / 漏损定位 */
const WATER_NETWORK: Scene = {
  geo: { center: [116.449, 40.0272], style: 'satellite', z: 16, place: '北京·来广营 供水管网' },
  vb: '0 0 1500 1120',
  areas: [
    { d: 'M 320.0 230.0 L 900.0 230.0 L 900.0 720.0 L 320.0 720.0 Z', tone: 'yard', label: '第九水厂', labelAt: { x: 610.0, y: 475.0 } },
  ],
  blocks: [
    { x: 659.0, y: 494.0, w: 58, h: 40, kind: 'bld', label: '厂内送水泵房', status: 'ok', hgt: 7 },
    { x: 761.0, y: 456.0, w: 50, h: 36, kind: 'bld', label: '北苑加压站', status: 'ok', hgt: 6 },
    { x: 921.0, y: 810.0, w: 50, h: 36, kind: 'bld', label: '东坝加压站', status: 'ok', hgt: 6 },
    { x: 793.0, y: 920.0, w: 50, h: 36, kind: 'bld', label: '南线加压站', status: 'warn', hgt: 6 },
    { x: 1060.0, y: 389.0, w: 52, h: 30, kind: 'cab', label: '奥体中心', status: 'ok' },
    { x: 388.0, y: 789.0, w: 52, h: 30, kind: 'cab', label: '来广营园区', status: 'ok' },
  ],
  paths: [
    { d: 'M 190.0 660.0 L 1450.0 660.0', tone: 'road', w: 1.6 },
    { d: 'M 1220.0 260.0 L 1140.0 440.0 L 1050.0 620.0 L 965.0 810.0 L 900.0 990.0', tone: 'road', w: 1.8 },
    { d: 'M 630.0 450.0 L 630.0 660.0', tone: 'flow', w: 2.4 },
    { d: 'M 630.0 660.0 L 1080.0 660.0', tone: 'flow', label: 'DN1600 出厂干管 17.6 km', labelAt: { x: 1080.0, y: 660.0 }, w: 2.4 },
    { d: 'M 1080.0 660.0 L 1080.0 390.0', tone: 'flow', label: '北环 DN1200', labelAt: { x: 1080.0, y: 390.0 }, w: 1.8 },
    { d: 'M 1080.0 660.0 L 1000.0 860.0 L 920.0 960.0', tone: 'flow', label: '南环 DN1000', labelAt: { x: 1000.0, y: 860.0 }, w: 1.8 },
    { d: 'M 810.0 660.0 L 810.0 520.0 L 790.0 464.0', tone: 'track', w: 1.2 },
    { d: 'M 950.0 660.0 L 950.0 776.0', tone: 'track', w: 1.2 },
    { d: 'M 930.0 880.0 L 810.0 880.0', tone: 'track', w: 1.2 },
  ],
  nodes: [
    { x: 946.0, y: 792.0, label: '0.31 MPa', status: 'ok', r: 5 },
    { x: 818.0, y: 902.0, label: '0.26 MPa', status: 'warn', r: 5 },
    { x: 786.0, y: 438.0, label: '0.33 MPa', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 1270.0, y: 634.0, text: '厂前路', size: 11, tone: 'label' },
    { x: 1154.0, y: 860.0, text: '京承高速', size: 11, tone: 'label' },
    { x: 430.0, y: 520.0, text: 'DMA-01 北苑 1.28 km²', size: 10, tone: 'hint' },
    { x: 430.0, y: 860.0, text: 'DMA-02 南湖 0.86 km²', size: 10, tone: 'hint' },
    { x: 210.0, y: 260.0, text: '出厂干管沿厂前路东行，经北环 / 南环双环供水', size: 10, tone: 'label' },
  ],
  hotspots: [
    { x: 659, y: 494, title: '厂内送水泵房', kind: 'station', status: 'ok', rows: [['出厂压力', '0.42 MPa'], ['运行机组', '3/4 台']], note: '送水泵房变频机组按需调压，出口压力与管网最不利点联动。' },
    { x: 761, y: 456, title: '北苑加压站', kind: 'station', status: 'ok', rows: [['进口压力', '0.33 MPa'], ['出水', '1.8 万m³/d']], note: '加压站高位水池液位正常，夜间低谷时段自动降频节能。' },
    { x: 921, y: 810, title: '东坝加压站', kind: 'station', status: 'ok', rows: [['进口压力', '0.26 MPa'], ['出水', '1.2 万m³/d']], note: '东坝片区末端压力偏低，已纳入管网调压与补压改造清单。' }
  ],
};

/** 泵站运行：吸水井 / 泵组 / 出水总管 / 变配电 */
const WATER_PUMP: Scene = {
  geo: { center: [116.449, 40.0268], style: 'satellite', z: 16, place: '北京·来广营 泵站群调度' },
  vb: '0 0 1400 1080',
  areas: [
    { d: 'M 270.0 210.0 L 850.0 210.0 L 850.0 700.0 L 270.0 700.0 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 540.0, y: 329.0, w: 84, h: 58, kind: 'bld', status: 'ok', hgt: 9 },
    { x: 480.0, y: 323.0, w: 44, h: 46, kind: 'basin', label: '吸水井', status: 'ok' },
    { x: 703.0, y: 467.0, w: 66, h: 46, kind: 'bld', status: 'ok', hgt: 8 },
    { x: 867.0, y: 791.0, w: 66, h: 46, kind: 'bld', status: 'ok', hgt: 8 },
    { x: 817.0, y: 935.0, w: 66, h: 46, kind: 'bld', status: 'warn', hgt: 8 },
  ],
  paths: [
    { d: 'M 140.0 640.0 L 1360.0 640.0', tone: 'road', w: 1.5 },
    { d: 'M 1170.0 240.0 L 1090.0 420.0 L 1000.0 600.0 L 915.0 790.0 L 850.0 970.0', tone: 'road', w: 1.7 },
    { d: 'M 582.0 335.0 L 582.0 640.0', tone: 'flow', w: 2.2 },
    { d: 'M 582.0 640.0 L 1030.0 640.0', tone: 'flow', label: '出厂总管 DN1600', labelAt: { x: 1030.0, y: 640.0 }, w: 2.4 },
    { d: 'M 760.0 640.0 L 736.0 480.0', tone: 'track', w: 1.3 },
    { d: 'M 900.0 640.0 L 900.0 750.0', tone: 'track', w: 1.3 },
    { d: 'M 1030.0 640.0 L 1000.0 840.0 L 850.0 900.0', tone: 'track', w: 1.3 },
  ],
  nodes: [
    { x: 736.0, y: 418.0, status: 'ok', r: 5 },
    { x: 900.0, y: 744.0, status: 'ok', r: 5 },
    { x: 850.0, y: 888.0, status: 'warn', r: 5 },
    { x: 582.0, y: 360.0, status: 'ok', r: 5 },
  ],
  texts: [
    { x: 1220.0, y: 614.0, text: '厂前路', size: 11, tone: 'label' },
    { x: 550.0, y: 248.0, text: '送水泵房 5 台', size: 11, tone: 'label' },
    { x: 706.0, y: 394.0, text: '北苑加压站', size: 11, tone: 'label' },
    { x: 870.0, y: 718.0, text: '东坝加压站', size: 11, tone: 'label' },
    { x: 820.0, y: 862.0, text: '南线加压站', size: 11, tone: 'label' },
    { x: 300.0, y: 234.0, text: '泵站群 · 出口压力 0.38–0.46 MPa', size: 11, tone: 'label' },
  ],
  walls: [
    { d: 'M 270.0 210.0 L 850.0 210.0 L 850.0 700.0 L 270.0 700.0 L 270.0 210.0', h: 3.2, tone: 'wall' },
  ],
  hotspots: [
    { x: 480, y: 323, title: '吸水井前池', kind: 'station', status: 'ok', rows: [['前池水位', '3.6 m'], ['进水流量', '4,200 m³/h']], note: '前池水位与进水流量联动，低水位自动降频并提示减机。' },
    { x: 550, y: 248, title: '送水泵房', kind: 'station', status: 'ok', rows: [['运行机组', '4/5 台'], ['出口压力', '0.42 MPa']], note: '5 台变频机组并联运行，按管网压力自动增减开机台数。' },
    { x: 706, y: 394, title: '北苑加压站', kind: 'station', status: 'ok', rows: [['出水', '1.8 万m³/d'], ['水池液位', '82%']], note: '加压站按片区需水量调压，夜间低谷自动切换小泵运行。' }
  ],
};

/** 水质监测：取水 / 混凝 / 沉淀 / 过滤 / 消毒 / 出厂 */
const WATER_QUALITY: Scene = {
  geo: { center: [116.4462, 40.0301], style: 'satellite', z: 18, place: '北京·来广营 水厂工艺段' },
  vb: '0 0 620 520',
  blocks: [
    { x: 165.0, y: 183.0, w: 42, h: 26, kind: 'bld', label: '预臭氧', status: 'ok', hgt: 5 },
    { x: 237.0, y: 279.0, w: 166, h: 18, kind: 'basin', status: 'ok' },
    { x: 237.0, y: 303.0, w: 166, h: 18, kind: 'basin', status: 'ok' },
    { x: 237.0, y: 327.0, w: 166, h: 18, kind: 'basin', status: 'ok' },
    { x: 237.0, y: 351.0, w: 166, h: 18, kind: 'basin', status: 'ok' },
    { x: 233.0, y: 212.0, w: 210, h: 140, kind: 'bld', label: 'V 型滤池', status: 'ok', hgt: 8 },
    { x: -65.0, y: 175.0, w: 150, h: 150, kind: 'basin', label: '清水池', status: 'ok' },
    { x: 455.0, y: 218.0, w: 50, h: 36, kind: 'bld', label: '加氯间', status: 'ok', hgt: 5 },
  ],
  paths: [
    { d: 'M 20.0 220.0 L 150.0 220.0 L 150.0 244.0', tone: 'track', w: 1.4 },
    { d: 'M 150.0 244.0 L 214.0 264.0', tone: 'flow', w: 1.5 },
    { d: 'M 506.0 80.0 L 506.0 164.0 L 506.0 250.0', tone: 'flow', w: 1.7 },
  ],
  nodes: [
    { x: 130.0, y: 244.0, status: 'ok', r: 4 },
    { x: 382.0, y: 364.0, label: '沉后 0.35 NTU', status: 'ok', r: 4 },
    { x: 10.0, y: 140.0, label: '余氯 0.68 mg/L', status: 'ok', r: 4 },
    { x: 506.0, y: 256.0, label: '出厂 0.42 MPa', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 48.0, y: 196.0, text: '进厂原水 1.2 NTU', size: 9, tone: 'label' },
    { x: 320.0, y: 250.0, text: '平流沉淀池', size: 10, tone: 'label' },
    { x: 10.0, y: 168.0, text: '停留 4.2 h', size: 10, tone: 'hint' },
    { x: 54.0, y: 416.0, text: '7 个在线监测点 · 每日抽检 106 项', size: 9, tone: 'hint' },
  ],
  hotspots: [
    { x: 165, y: 183, title: '预臭氧接触池', kind: 'station', status: 'ok', rows: [['臭氧投加', '1.2 mg/L'], ['接触时间', '12 min']], note: '预臭氧投加按原水有机物与色度自动调节，控制溴酸盐生成。' },
    { x: 233, y: 212, title: 'V 型滤池', kind: 'station', status: 'ok', rows: [['滤后浊度', '0.12 NTU'], ['滤速', '8.4 m/h']], note: '滤池按水头损失与运行时长自动反冲洗，滤后浊度稳定达标。' },
    { x: 455, y: 218, title: '加氯间', kind: 'station', status: 'ok', rows: [['出厂余氯', '0.42 mg/L'], ['在线点', '26 个']], note: '次氯酸钠投加与管网余氯联动，末端余氯低于 0.2 自动加投。' }
  ],
};

/** 巡检工单：四片网格 / 路线 / 点位 / 工单闭环 */
const WATER_WORKORDER: Scene = {
  geo: { center: [116.447, 40.0298], style: 'satellite', z: 16, place: '北京·来广营 厂网巡检' },
  vb: '0 0 1000 900',
  areas: [
    { d: 'M 70.0 120.0 L 640.0 120.0 L 640.0 605.0 L 70.0 605.0 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 427.0, y: 544.0, w: 166, h: 92, kind: 'basin', label: '沉淀池', status: 'ok' },
    { x: 423.0, y: 403.0, w: 210, h: 146, kind: 'bld', label: '滤池车间', status: 'ok', hgt: 9 },
    { x: 150.0, y: 365.0, w: 100, h: 150, kind: 'basin', status: 'ok' },
    { x: 264.0, y: 365.0, w: 100, h: 150, kind: 'basin', label: '清水池', status: 'ok' },
    { x: 639.0, y: 288.0, w: 62, h: 44, kind: 'bld', label: '送水泵房', status: 'warn', hgt: 7 },
  ],
  paths: [
    { d: 'M 30.0 600.0 L 980.0 600.0', tone: 'road', w: 1.5 },
    { d: 'M 618.0 120.0 L 618.0 610.0', tone: 'road', w: 1.1 },
    { d: 'M 140.0 200.0 L 586.0 200.0 L 586.0 410.0 L 140.0 410.0', tone: 'route', dashed: true, label: '厂区巡检 A', labelAt: { x: 586.0, y: 410.0 }, w: 1.4 },
    { d: 'M 630.0 600.0 L 900.0 600.0 L 900.0 710.0', tone: 'route', dashed: true, label: '厂外管线 B', labelAt: { x: 900.0, y: 600.0 }, w: 1.4 },
  ],
  nodes: [
    { x: 170.0, y: 200.0, label: 'WO-2317 阀门井', status: 'ok', r: 5 },
    { x: 586.0, y: 304.0, label: 'WO-2318 滤池反冲', status: 'warn', r: 5 },
    { x: 170.0, y: 410.0, label: 'WO-2319 加药泵', status: 'ok', r: 5 },
    { x: 690.0, y: 600.0, label: 'WO-2321 管漏', status: 'fault', r: 5 },
    { x: 900.0, y: 718.0, label: 'WO-2322 消火栓', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 890.0, y: 570.0, text: '厂前路', size: 10, tone: 'label' },
    { x: 90.0, y: 150.0, text: '今日 26 项 · 完成 19 · 超时 1 · 巡检 12.4 km', size: 10, tone: 'label' },
  ],
  walls: [
    { d: 'M 70.0 120.0 L 640.0 120.0 L 640.0 605.0 L 70.0 605.0 L 70.0 120.0', h: 3.4, tone: 'wall' },
  ],
  hotspots: [
    { x: 427, y: 544, title: '沉淀池排泥', kind: 'work', status: 'ok', rows: [['工单号', 'WO-2317'], ['在岗', '4 人']], note: '排泥阀检修工单执行中，已布设围挡并完成有限空间气体检测。' },
    { x: 423, y: 403, title: '滤池车间', kind: 'work', status: 'warn', rows: [['工单号', 'WO-2319'], ['超时', '1.5 h']], note: '滤池反冲洗泵检修超时未完工，建议调度增派支援。' },
    { x: 639, y: 288, title: '送水泵房', kind: 'work', status: 'ok', rows: [['工单号', 'WO-2321'], ['进度', '70%']], note: '机组轴承更换按计划推进，备用泵已投入保证供水不中断。' }
  ],
};

/* ============================================================
 * 智慧矿山：露天矿五页
 *  - mine-overview  矿区总览：台阶采场 / 破碎站 / 储煤场 / 选煤厂 / 排土场
 *  - mine-strip     采剥作业：单台阶平盘（钻爆—铲装—运输）
 *  - mine-haul      运输调度：坑内环线 / 出坑道 / 卸载点 / 地磅门岗
 *  - mine-plant     选煤生产：原煤—筛分—重介—脱水—产品仓—装车—煤泥水
 *  - mine-safety    安全监测：边坡 / 排土场 / 粉尘噪声 / 人员 / 应急
 * 五页统一竖版 1000×1280；M 页内容止于 y≈930，T 页（安全监测）铺到 1220。
 * ============================================================ */

/** 矿区总览：五级台阶采场 + 破碎—储煤—选煤—装车 + 排土场 */
const MINE_OVERVIEW: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 932 L 40 932 Z', tone: 'field' },
    { d: 'M 60 92 L 940 92 L 940 176 L 60 176 Z', tone: 'apron' },
    // 台阶采场：外圈坡面 + 交替的平盘/坡面（evenodd 掏空内圈）
    { d: 'M 100 236 L 600 220 L 656 758 L 152 780 Z M 140 272 L 562 258 L 612 726 L 190 747 Z', tone: 'pit' },
    { d: 'M 140 272 L 562 258 L 612 726 L 190 747 Z M 176 306 L 526 294 L 572 696 L 224 715 Z', tone: 'apron', label: '+540 台阶', labelAt: { x: 300, y: 291 } },
    { d: 'M 176 306 L 526 294 L 572 696 L 224 715 Z M 212 340 L 490 330 L 532 666 L 258 684 Z', tone: 'pit' },
    { d: 'M 212 340 L 490 330 L 532 666 L 258 684 Z M 248 374 L 454 366 L 492 636 L 292 653 Z', tone: 'apron', label: '+510 台阶', labelAt: { x: 340, y: 356 } },
    { d: 'M 248 374 L 454 366 L 492 636 L 292 653 Z M 284 408 L 418 402 L 452 606 L 326 623 Z', tone: 'pit' },
    { d: 'M 284 408 L 418 402 L 452 606 L 326 623 Z', tone: 'apron', label: '坑底 +480', labelAt: { x: 368, y: 432 } },
    // 排土场 / 沉淀池
    { d: 'M 672 236 L 952 236 L 946 372 L 676 372 Z', tone: 'yard', label: '排土场 · 3 级', labelAt: { x: 812, y: 262 } },
    { d: 'M 672 688 L 802 688 L 802 746 L 672 746 Z', tone: 'water', label: '沉淀池', labelAt: { x: 737, y: 717 } },
    // 底部指标带
    { d: 'M 60 830 L 940 830 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    // 坑内运输坡道：坑底盘旋出坑 → 破碎站
    { d: 'M 340 578 C 430 612 520 600 556 548 C 580 512 590 452 620 432 C 640 419 650 420 660 420', tone: 'route' },
    // 排土场联络道
    // 破碎 → 储煤 → 选煤 → 装车（皮带）
    { d: 'M 811 450 V 468', tone: 'flow' },
    { d: 'M 811 518 V 536', tone: 'flow' },
    { d: 'M 811 600 V 610', tone: 'flow' },
    { d: 'M 811 664 V 688', tone: 'flow' },
    { d: 'M 811 746 V 770', tone: 'flow' },
    // 排土场台阶线
    { d: 'M 692 300 H 932', tone: 'track', dashed: true },
    { d: 'M 692 336 H 932', tone: 'track', dashed: true },
  ],
  blocks: [
    { x: 80, y: 118, w: 190, h: 40, kind: 'cab', label: '北帮 1.2万t/d', status: 'ok' },
    { x: 290, y: 118, w: 190, h: 40, kind: 'cab', label: '东帮 1.0万t/d', status: 'ok' },
    { x: 500, y: 118, w: 190, h: 40, kind: 'cab', label: '深部 0.8万t/d', status: 'ok' },
    { x: 710, y: 118, w: 190, h: 40, kind: 'cab', label: '外运 3.2万t/d', status: 'ok' },
    { x: 672, y: 396, w: 278, h: 54, kind: 'bld', label: '破碎站 1.2万t/d', status: 'ok', hgt: 9 },
    { x: 672, y: 468, w: 278, h: 50, kind: 'bld', label: '储煤场 8 万 t', status: 'ok', hgt: 8 },
    { x: 672, y: 536, w: 278, h: 64, kind: 'bld', label: '选煤厂 1,200 t/h', status: 'ok', hgt: 14 },
    { x: 672, y: 610, w: 278, h: 54, kind: 'bld', label: '快速装车站', status: 'ok', hgt: 8 },
    { x: 816, y: 688, w: 134, h: 56, kind: 'cab', label: '35kV 变电', status: 'ok' },
    { x: 672, y: 770, w: 278, h: 46, kind: 'cab', label: '地磅 · 门岗 · 外运', status: 'ok' },
    { x: 80, y: 846, w: 190, h: 42, kind: 'cab', label: '坑下作业 86 人', status: 'ok' },
    { x: 290, y: 846, w: 190, h: 42, kind: 'cab', label: '在运卡车 24 台', status: 'ok' },
    { x: 500, y: 846, w: 190, h: 42, kind: 'cab', label: '电铲 6 · 钻机 3', status: 'ok' },
    { x: 710, y: 846, w: 190, h: 42, kind: 'cab', label: '皮带 2.4 km', status: 'ok' },
  ],
  nodes: [
    { x: 300, y: 468, label: 'E-01', status: 'ok', r: 5 },
    { x: 420, y: 528, label: 'E-02', status: 'ok', r: 5 },
    { x: 276, y: 640, label: 'T-01', status: 'ok', r: 5 },
    { x: 512, y: 560, label: 'T-05', status: 'warn', r: 6 },
    
  ],
  texts: [
    { x: 60, y: 62, text: '露天矿区一张图 · 台阶采场 / 破碎站 / 选煤厂 / 排土场', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '采场 4.2 km² · 台阶 5 级 · 在岗 386 人', size: 10, tone: 'hint', anchor: 'end' },
    
    { x: 686, y: 352, text: '堆高 45 m · 稳定系数 1.32', size: 9, tone: 'hint' },
    { x: 60, y: 916, text: '核定产能 1,200 万 t/a · 今日产量 3.2 万 t · 剥采比 4.6 m³/t · 商品煤回收率 78.6% · 边坡在线 12 点', size: 10, tone: 'value' },
  ],
};

/** 采剥作业：单台阶平盘（穿孔—爆破—铲装—运输） */
const MINE_STRIP: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 932 L 40 932 Z', tone: 'field' },
    { d: 'M 60 180 L 940 180 L 940 296 L 60 296 Z', tone: 'pit', label: '上一台阶 +525 · 已形成边坡', labelAt: { x: 400, y: 240 } },
    { d: 'M 60 296 L 940 296 L 940 620 L 60 620 Z', tone: 'apron', label: '当前台阶 +510', labelAt: { x: 200, y: 328 } },
    { d: 'M 60 620 L 940 620 L 940 776 L 60 776 Z', tone: 'pit', label: '下一台阶 +495 · 待剥离', labelAt: { x: 420, y: 712 } },
    { d: 'M 60 830 L 940 830 L 940 928 L 60 928 Z', tone: 'apron' },
    { d: 'M 250 340 L 390 340 L 390 530 L 250 530 Z', tone: 'yard', label: '爆破区 · 12 孔', labelAt: { x: 320, y: 366 } },
  ],
  paths: [
    // 爆破警戒线
    { d: 'M 232 322 H 408 V 548 H 232 Z', tone: 'align', dashed: true },
    // 穿孔 → 爆破 → 铲装 → 运输
    { d: 'M 200 392 H 250', tone: 'flow' },
    { d: 'M 390 500 H 430', tone: 'flow' },
    { d: 'M 580 498 H 636', tone: 'flow' },
    { d: 'M 700 556 C 760 590 800 620 860 640', tone: 'route' },
    // 工作面长度标注
    { d: 'M 160 592 H 900', tone: 'align', dashed: true },
    // 爆破孔排
    { d: 'M 268 420 H 372', tone: 'track', dashed: true },
    { d: 'M 268 462 H 372', tone: 'track', dashed: true },
    { d: 'M 268 504 H 372', tone: 'track', dashed: true },
    // 台阶坡面纹理
    { d: 'M 80 216 H 920', tone: 'track', dashed: true },
    { d: 'M 80 256 H 920', tone: 'track', dashed: true },
    { d: 'M 80 660 H 920', tone: 'track', dashed: true },
    { d: 'M 80 736 H 920', tone: 'track', dashed: true },
  ],
  blocks: [
    { x: 80, y: 350, w: 120, h: 44, kind: 'cab', label: 'DR-01', status: 'ok' },
    { x: 80, y: 412, w: 120, h: 44, kind: 'cab', label: 'DR-02', status: 'ok' },
    { x: 80, y: 474, w: 120, h: 44, kind: 'cab', label: 'DR-03', status: 'idle' },
    { x: 430, y: 340, w: 140, h: 46, kind: 'cab', label: '平路机', status: 'ok' },
    { x: 600, y: 340, w: 140, h: 46, kind: 'cab', label: '洒水车', status: 'ok' },
    { x: 770, y: 340, w: 140, h: 46, kind: 'cab', label: '边坡雷达', status: 'ok' },
    { x: 430, y: 470, w: 150, h: 56, kind: 'cab', label: '电铲 1#', status: 'ok' },
    { x: 80, y: 846, w: 190, h: 42, kind: 'cab', label: '穿孔 1,280 m', status: 'ok' },
    { x: 290, y: 846, w: 190, h: 42, kind: 'cab', label: '爆破 12 万 m³', status: 'ok' },
    { x: 500, y: 846, w: 190, h: 42, kind: 'cab', label: '铲装 18.6 万 m³', status: 'ok' },
    { x: 710, y: 846, w: 190, h: 42, kind: 'cab', label: '外运 3.2 万 t', status: 'ok' },
  ],
  nodes: [
    { x: 640, y: 490, label: 'T-07 装车', status: 'ok', r: 5 },
    { x: 700, y: 560, label: 'T-08 待装', status: 'warn', r: 5 },
    { x: 820, y: 640, label: 'T-09 重载', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '采剥作业 · 台阶平盘 / 钻爆 / 铲装 / 运输', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '台阶 5 级 · 高度 15 m · 坡面角 65°', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 170, text: '坡面 65° · 安全平台 4 m · 已到界 3 段', size: 9, tone: 'hint' },
    { x: 232, y: 568, text: '警戒半径 200 m', size: 9, tone: 'hint' },
    { x: 430, y: 548, text: '斗容 10 m³', size: 9, tone: 'hint' },
    { x: 60, y: 610, text: '工作面长度 540 m · 推进度 18 m/d', size: 9, tone: 'hint' },
    { x: 640, y: 452, text: '出坑坡道 8%', size: 9, tone: 'hint' },
    { x: 60, y: 916, text: '今日推进 18 m · 剥采比 4.6 m³/t · 穿孔 1,280 m · 爆破 12 万 m³ · 铲装 18.6 万 m³ · 外运 3.2 万 t', size: 10, tone: 'value' },
  ],
};

/** 运输调度：坑内环线 + 出坑道 + 地面卸载点 */
const MINE_HAUL: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 932 L 40 932 Z', tone: 'field' },
    { d: 'M 80 200 L 620 200 L 620 800 L 80 800 Z', tone: 'yard', label: '坑内运输环线 · 重载上行 / 空返下行', labelAt: { x: 350, y: 232 } },
    { d: 'M 650 180 L 950 180 L 950 810 L 650 810 Z', tone: 'apron', label: '地面工业广场', labelAt: { x: 800, y: 206 } },
    { d: 'M 700 520 L 950 520 L 950 610 L 700 610 Z', tone: 'yard', label: '排土场', labelAt: { x: 825, y: 548 } },
    { d: 'M 60 830 L 940 830 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 140 290 H 560 V 750 H 140 Z', tone: 'route' },
    { d: 'M 350 290 V 750', tone: 'road' },
    { d: 'M 140 520 H 560', tone: 'road' },
    { d: 'M 560 520 H 668', tone: 'route' },
    { d: 'M 664 250 V 792', tone: 'route' },
    { d: 'M 664 300 H 700', tone: 'route' },
    { d: 'M 664 390 H 700', tone: 'route' },
    { d: 'M 664 470 H 700', tone: 'route' },
    { d: 'M 664 560 H 700', tone: 'route' },
    { d: 'M 664 650 H 700', tone: 'route' },
    { d: 'M 664 722 H 700', tone: 'route' },
  ],
  blocks: [
    { x: 700, y: 272, w: 150, h: 56, kind: 'bld', label: '破碎站', status: 'ok', hgt: 12 },
    { x: 700, y: 362, w: 150, h: 56, kind: 'bld', label: '储煤场', status: 'ok', hgt: 8 },
    { x: 700, y: 442, w: 150, h: 56, kind: 'bld', label: '装车站', status: 'ok', hgt: 6 },
    { x: 700, y: 640, w: 120, h: 44, kind: 'cab', label: '加油站', status: 'ok' },
    { x: 826, y: 640, w: 124, h: 44, kind: 'cab', label: '加水站', status: 'ok' },
    { x: 700, y: 700, w: 150, h: 48, kind: 'cab', label: '地磅 · 门岗', status: 'ok' },
    { x: 700, y: 770, w: 150, h: 50, kind: 'bld', label: '调度中心', status: 'ok', hgt: 10 },
    { x: 862, y: 770, w: 88, h: 50, kind: 'cab', label: '维修', status: 'ok' },
    { x: 80, y: 846, w: 190, h: 42, kind: 'cab', label: '在运卡车 24', status: 'ok' },
    { x: 290, y: 846, w: 190, h: 42, kind: 'cab', label: '运距 3.2 km', status: 'ok' },
    { x: 500, y: 846, w: 190, h: 42, kind: 'cab', label: '循环 28 min', status: 'ok' },
    { x: 710, y: 846, w: 190, h: 42, kind: 'cab', label: '台班 1,240 t', status: 'ok' },
  ],
  nodes: [
    { x: 560, y: 290, label: '信控 A', status: 'ok', r: 5 },
    { x: 560, y: 520, label: '信控 B', status: 'ok', r: 5 },
    { x: 560, y: 750, label: '信控 C', status: 'warn', r: 5 },
    { x: 240, y: 290, label: 'T-01', status: 'ok', r: 5 },
    { x: 240, y: 520, label: 'T-05', status: 'ok', r: 5 },
    { x: 240, y: 750, label: 'T-09', status: 'ok', r: 5 },
    { x: 450, y: 520, label: 'T-12', status: 'warn', r: 6 },
  ],
  texts: [
    { x: 60, y: 62, text: '运输调度 · 坑内环线 / 出坑道 / 卸载点', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '在运 24 台 · 单程 3.2 km · 循环 28 min', size: 10, tone: 'hint', anchor: 'end' },
    
    { x: 636, y: 238, text: '坑口', size: 9, tone: 'hint' },
    { x: 60, y: 916, text: '日运量 8.6 万 t · 平均运距 3.2 km · 循环 28 min · 台班 1,240 t · 排队 2 台 · 超速告警 1 起', size: 10, tone: 'value' },
  ],
};

/** 选煤生产：原煤—筛分—重介—脱水—产品—装车 + 煤泥水 */
const MINE_PLANT: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 932 L 40 932 Z', tone: 'field' },
    { d: 'M 60 168 L 940 168 L 940 300 L 60 300 Z', tone: 'apron' },
    { d: 'M 60 306 L 940 306 L 940 440 L 60 440 Z', tone: 'apron' },
    { d: 'M 60 520 L 940 520 L 940 720 L 60 720 Z', tone: 'yard' },
    { d: 'M 500 560 L 670 560 L 670 700 L 500 700 Z', tone: 'water', label: '循环水池', labelAt: { x: 585, y: 590 } },
    { d: 'M 60 830 L 940 830 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 250 223 H 285', tone: 'flow' },
    { d: 'M 465 223 H 490', tone: 'flow' },
    { d: 'M 670 223 H 695', tone: 'flow' },
    // 脱介筛 → 产品仓分配带
    { d: 'M 785 256 V 300', tone: 'flow' },
    { d: 'M 200 300 H 785', tone: 'flow' },
    { d: 'M 200 300 V 320', tone: 'flow' },
    { d: 'M 390 300 V 320', tone: 'flow' },
    { d: 'M 580 300 V 320', tone: 'flow' },
    // 产品仓 → 装车塔（产品皮带 y=418）
    { d: 'M 200 400 V 418', tone: 'flow' },
    { d: 'M 390 400 V 418', tone: 'flow' },
    { d: 'M 580 400 V 418', tone: 'flow' },
    { d: 'M 200 418 H 700', tone: 'flow' },
    { d: 'M 700 418 V 430', tone: 'flow' },
    // 煤泥水：脱介筛 → 浓缩池
    { d: 'M 695 240 H 675 V 510 H 160 V 540', tone: 'flow' },
    { d: 'M 230 580 H 300', tone: 'flow' },
    { d: 'M 470 610 H 500', tone: 'flow' },
    { d: 'M 470 660 H 700', tone: 'flow' },
    // 铁路装车线（双股）
    { d: 'M 60 470 H 940', tone: 'track' },
    { d: 'M 60 486 H 940', tone: 'track' },
  ],
  blocks: [
    { x: 70, y: 190, w: 180, h: 66, kind: 'bld', label: '原煤仓 2.4万t', status: 'ok', hgt: 16 },
    { x: 285, y: 190, w: 180, h: 66, kind: 'bld', label: '筛分破碎', status: 'ok', hgt: 12 },
    { x: 490, y: 190, w: 180, h: 66, kind: 'bld', label: '重介分选', status: 'ok', hgt: 12 },
    { x: 695, y: 190, w: 180, h: 66, kind: 'bld', label: '脱介脱水', status: 'ok', hgt: 12 },
    { x: 120, y: 320, w: 160, h: 80, kind: 'bld', label: '精煤仓', status: 'ok', hgt: 18 },
    { x: 310, y: 320, w: 160, h: 80, kind: 'bld', label: '中煤仓', status: 'ok', hgt: 14 },
    { x: 500, y: 320, w: 160, h: 80, kind: 'bld', label: '矸石仓', status: 'ok', hgt: 12 },
    { x: 690, y: 320, w: 230, h: 80, kind: 'bld', label: '快速装车站', status: 'ok', hgt: 8 },
    { x: 700, y: 430, w: 120, h: 44, kind: 'cab', label: '装车塔', status: 'ok' },
    { x: 90, y: 540, w: 150, h: 120, kind: 'cab', label: '浓缩池', status: 'ok' },
    { x: 300, y: 570, w: 170, h: 80, kind: 'bld', label: '压滤车间', status: 'ok', hgt: 12 },
    { x: 700, y: 570, w: 150, h: 70, kind: 'bld', label: '煤泥棚', status: 'ok', hgt: 10 },
    { x: 700, y: 660, w: 150, h: 60, kind: 'cab', label: '介质库', status: 'ok' },
    { x: 300, y: 740, w: 170, h: 60, kind: 'bld', label: '地磅 2×100t', status: 'ok', hgt: 6 },
    { x: 500, y: 740, w: 170, h: 60, kind: 'cab', label: '外运门岗', status: 'ok' },
    { x: 700, y: 740, w: 150, h: 60, kind: 'cab', label: '返煤系统', status: 'ok' },
    { x: 80, y: 846, w: 190, h: 42, kind: 'cab', label: '精煤产率 68.4%', status: 'ok' },
    { x: 290, y: 846, w: 190, h: 42, kind: 'cab', label: '精煤灰分 9.2%', status: 'ok' },
    { x: 500, y: 846, w: 190, h: 42, kind: 'cab', label: '回收率 78.6%', status: 'ok' },
    { x: 710, y: 846, w: 190, h: 42, kind: 'cab', label: '介耗 0.9 kg/t', status: 'ok' },
  ],
  nodes: [
    { x: 790, y: 272, label: '3.6 t/h', status: 'ok', r: 5 },
    
  ],
  texts: [
    { x: 60, y: 62, text: '选煤生产 · 原煤 / 筛分 / 重介 / 脱水 / 产品装车', size: 11, tone: 'label' },
    { x: 100, y: 640, text: 'Ø30 m · 停留 6 h', size: 9, tone: 'hint' },
    { x: 306, y: 700, text: '滤饼 18% · 煤泥 3.2%', size: 9, tone: 'hint' },
    { x: 940, y: 62, text: '入选 1.2 万 t/d · 精煤 8,200 t/d', size: 10, tone: 'hint', anchor: 'end' },
    { x: 285, y: 280, text: '1,200 t/h · 13 mm 分级', size: 9, tone: 'hint' },
    { x: 60, y: 458, text: '铁路装车线 2 股 · 日装 8 列 · 8,600 t/列', size: 9, tone: 'hint' },
    { x: 60, y: 916, text: '入选 1.2 万 t/d · 精煤产率 68.4% · 灰分 9.2% · 矸石 18.6% · 煤泥 3.2% · 介耗 0.9 kg/t · 电耗 5.8 kWh/t', size: 10, tone: 'value' },
  ],
};

/** 安全监测：边坡 / 排土场 / 粉尘噪声 / 人员 / 应急资源 */
const MINE_SAFETY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 990 L 40 990 Z', tone: 'field' },
    // 采场四级台阶
    { d: 'M 80 150 L 560 134 L 610 910 L 128 930 Z M 110 188 L 522 174 L 568 880 L 156 898 Z', tone: 'pit' },
    { d: 'M 110 188 L 522 174 L 568 880 L 156 898 Z M 140 226 L 484 212 L 526 850 L 184 866 Z', tone: 'apron', label: '+525 台阶', labelAt: { x: 460, y: 250 } },
    { d: 'M 140 226 L 484 212 L 526 850 L 184 866 Z M 170 264 L 446 250 L 484 820 L 212 836 Z', tone: 'pit' },
    { d: 'M 170 264 L 446 250 L 484 820 L 212 836 Z', tone: 'apron', label: '坑底 +480', labelAt: { x: 240, y: 288 } },
    { d: 'M 300 470 L 440 470 L 440 600 L 300 600 Z', tone: 'yard', label: '爆破区', labelAt: { x: 370, y: 496 } },
    { d: 'M 650 150 L 950 150 L 950 430 L 650 430 Z', tone: 'yard', label: '排土场 · 3 级', labelAt: { x: 748, y: 180 } },
    { d: 'M 650 460 L 870 460 L 870 520 L 650 520 Z', tone: 'water', label: '沉淀池 · 三级沉淀', labelAt: { x: 760, y: 490 } },
    // 底部监测看板
    { d: 'M 40 1000 L 960 1000 L 960 1220 L 40 1220 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 282 452 L 458 452 L 458 618 L 282 618 Z', tone: 'align', dashed: true },
    { d: 'M 314 510 H 426', tone: 'track', dashed: true },
    { d: 'M 314 548 H 426', tone: 'track', dashed: true },
    { d: 'M 314 586 H 426', tone: 'track', dashed: true },
    { d: 'M 690 236 H 930', tone: 'track', dashed: true },
    { d: 'M 690 300 H 930', tone: 'track', dashed: true },
    { d: 'M 690 364 H 930', tone: 'track', dashed: true },
  ],
  blocks: [
    { x: 650, y: 550, w: 140, h: 50, kind: 'cab', label: '救护队', status: 'ok' },
    { x: 806, y: 550, w: 140, h: 50, kind: 'cab', label: '医务室', status: 'ok' },
    { x: 650, y: 614, w: 140, h: 50, kind: 'cab', label: '应急集合点', status: 'ok' },
    { x: 806, y: 614, w: 140, h: 50, kind: 'cab', label: '物资库', status: 'ok' },
    { x: 650, y: 700, w: 140, h: 46, kind: 'cab', label: '视频 6 处', status: 'ok' },
    { x: 806, y: 700, w: 140, h: 46, kind: 'cab', label: '广播 4 处', status: 'ok' },
    { x: 650, y: 760, w: 296, h: 46, kind: 'cab', label: '边坡雷达 · 全站仪 2 台', status: 'ok' },
    { x: 80, y: 1040, w: 190, h: 64, kind: 'cab', label: '北帮 12.4mm', status: 'warn' },
    { x: 290, y: 1040, w: 190, h: 64, kind: 'cab', label: 'PM10 86μg/m³', status: 'ok' },
    { x: 500, y: 1040, w: 190, h: 64, kind: 'cab', label: '噪声 62dB', status: 'ok' },
    { x: 710, y: 1040, w: 190, h: 64, kind: 'cab', label: '在岗 186 人', status: 'ok' },
  ],
  nodes: [
    { x: 200, y: 340, label: 'G-01 8.4', status: 'ok', r: 5 },
    { x: 390, y: 330, label: 'G-02 12.4', status: 'warn', r: 6 },
    { x: 215, y: 430, label: 'CF-02 2.4', status: 'ok', r: 5 },
    { x: 190, y: 560, label: 'PM10 86', status: 'ok', r: 5 },
    { x: 300, y: 620, label: '雨量 12mm/h', status: 'ok', r: 5 },
    { x: 215, y: 700, label: 'G-03 6.2', status: 'ok', r: 5 },
    { x: 215, y: 790, label: 'G-04 9.1', status: 'ok', r: 5 },
    { x: 350, y: 760, label: '32 人', status: 'ok', r: 5 },
    { x: 700, y: 230, label: 'D-01 稳定', status: 'ok', r: 5 },
    { x: 790, y: 300, label: 'D-02 渗水', status: 'warn', r: 6 },
    { x: 700, y: 392, label: 'D-03 稳定', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '安全监测 · 边坡 / 排土场 / 粉尘噪声 / 人员定位', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '监测点 48 · 在线 47 · 超阈 2', size: 10, tone: 'hint', anchor: 'end' },
    { x: 234, y: 648, text: '警戒半径 200 m · 起爆前撤人', size: 9, tone: 'hint' },
    { x: 650, y: 690, text: '应急资源 · 3 km 覆盖', size: 9, tone: 'hint' },
    { x: 60, y: 1160, text: '位移阈值 20 mm / 速率 2 mm·d⁻¹ · 粉尘 120 μg/m³ · 噪声 85 dB · 边坡在线率 97.9%', size: 10, tone: 'value' },
    { x: 60, y: 1200, text: '今日降雨 12 mm · 爆破 1 次 · 撤人 0 次 · 越界告警 1 起（已处置）', size: 10, tone: 'value' },
  ],
};


/* ============================================================
 * 智慧港口：海港五页
 *  - port-overview  港口总览：航道 / 锚地 / 岸线泊位 / 箱区 / 闸口 / 铁路
 *  - port-berth     泊位计划：船舶靠泊窗口（24h 甘特）/ 取箱区
 *  - port-crane     岸桥作业：船舶贝位 / 岸桥 / 集卡通道 / 落箱区
 *  - port-yard      堆场管理：A—E 箱区贝位 / 危险品 / 冷藏 / 提箱道
 *  - port-truck     集卡调度：港区路网 / 闸口 / 查验 / 加油 / 调度中心
 * 五页统一竖版 1000×1280；M 页内容止于 y≈930，T 页（集卡调度）铺到 1220。
 * ============================================================ */

/** 港口总览：岸线泊位 / 箱区 / 闸口一张图 */
const PORT_OVERVIEW: Scene = {
  geo: { center: [121.86544111817938, 29.933917678763923], style: 'satellite', z: 16, place: '宁波舟山港 · 北仑港区 一期集装箱码头' },
  vb: '0 0 1800 1200',
  areas: [
    { d: 'M 394.4 891.4 L 1590.6 1052.8 L 1474.9 1459.1 L 269.0 1308.8 Z', tone: 'yard', label: '后方堆场 · 70 万 ㎡', labelAt: { x: 394.4, y: 891.4 } },
  ],
  blocks: [
    { x: 405.7, y: 375.5, w: 12, h: 9, kind: 'bld', label: 'QC01', status: 'idle', hgt: 22 },
    { x: 477.7, y: 405.4, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 549.8, y: 435.3, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 621.8, y: 465.2, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 693.8, y: 495.1, w: 12, h: 9, kind: 'bld', status: 'idle', hgt: 22 },
    { x: 765.9, y: 525.0, w: 12, h: 9, kind: 'bld', label: 'QC06', status: 'ok', hgt: 22 },
    { x: 837.9, y: 554.9, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 910.0, y: 584.8, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 982.0, y: 614.7, w: 12, h: 9, kind: 'bld', status: 'idle', hgt: 22 },
    { x: 1054.0, y: 644.6, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 1126.1, y: 674.4, w: 12, h: 9, kind: 'bld', label: 'QC11', status: 'ok', hgt: 22 },
    { x: 1198.1, y: 704.3, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 1270.2, y: 734.2, w: 12, h: 9, kind: 'bld', status: 'idle', hgt: 22 },
    { x: 1342.2, y: 764.1, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 748.5, y: 469.4, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 775.3, y: 480.5, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 802.1, y: 491.6, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 828.9, y: 502.7, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 855.7, y: 513.8, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 882.5, y: 524.9, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 909.3, y: 536.0, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 869.2, y: 521.1, w: 22, h: 20, kind: 'bld', status: 'ok', hgt: 34 },
    { x: 954.0, y: 554.6, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 981.6, y: 566.1, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1009.2, y: 577.5, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1036.7, y: 588.9, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1064.3, y: 600.4, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1091.8, y: 611.8, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1119.4, y: 623.3, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1079.3, y: 608.3, w: 22, h: 20, kind: 'bld', status: 'ok', hgt: 34 },
    { x: 1205.7, y: 659.1, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1236.0, y: 671.7, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1266.3, y: 684.2, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1296.6, y: 696.8, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1326.9, y: 709.4, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1357.2, y: 722.0, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 1317.2, y: 707.0, w: 22, h: 20, kind: 'bld', status: 'ok', hgt: 34 },
    { x: 442.9, y: 1400.2, w: 96, h: 40, kind: 'gate', label: '闸口 3 通道', status: 'ok' },
    { x: 995.7, y: 1358.2, w: 90, h: 46, kind: 'bld', label: '生产调度中心', status: 'ok', hgt: 16 },
  ],
  paths: [
    { d: 'M 350.1 371.7 L 1449.9 828.2', tone: 'route', w: 1.8, label: '岸线 1,190 m · 1#—6# 泊位', labelAt: { x: 627.2, y: 486.7 } },
    { d: 'M 618.6 483.2 L 601.8 523.8', tone: 'align', w: 1.0, dashed: true },
    { d: 'M 826.4 569.4 L 809.6 610.1', tone: 'align', w: 1.0, dashed: true },
    { d: 'M 1034.2 655.7 L 1017.4 696.3', tone: 'align', w: 1.0, dashed: true },
    { d: 'M 1242.1 741.9 L 1225.2 782.6', tone: 'align', w: 1.0, dashed: true },
    { d: 'M 488.7 429.2 L 312.3 854.1', tone: 'road', w: 1.5 },
    { d: 'M 719.6 525.1 L 543.2 949.9', tone: 'road', w: 1.5 },
    { d: 'M 959.7 624.7 L 783.4 1049.6', tone: 'road', w: 1.5 },
    { d: 'M 1199.8 724.4 L 1023.5 1149.3', tone: 'road', w: 1.5 },
    { d: 'M 1403.0 808.7 L 1226.7 1233.6', tone: 'road', w: 1.5 },
  ],
  nodes: [
    { x: 995.8, y: 369.0, label: '马士基 · 待泊', status: 'idle', r: 6 },
  ],
  texts: [
    { x: 755.5, y: 446.9, text: '3# 泊位', size: 11, tone: 'label' },
    { x: 963.3, y: 533.1, text: '4# 泊位', size: 11, tone: 'label' },
    { x: 1171.1, y: 619.4, text: '5# 泊位', size: 11, tone: 'label' },
    { x: 1378.9, y: 705.6, text: '6# 泊位', size: 11, tone: 'label' },
    { x: 514.3, y: 355.4, text: '1#/2# 泊位', size: 10, tone: 'hint' },
    { x: 880.1, y: 440.1, text: '长荣恒星 · 4#', size: 9, tone: 'label' },
    { x: 1087.9, y: 526.4, text: '中远希望 · 5#', size: 9, tone: 'label' },
    { x: 1332.7, y: 627.9, text: '东方宁波 · 6#', size: 9, tone: 'label' },
    { x: 1008.0, y: 120.0, text: '金塘水道 · 20 万吨级航道 · 水深 16.5 m', size: 10, tone: 'hint' },
    { x: 198.0, y: 144.0, text: '港口总览 · 岸线 / 泊位 / 岸桥 / 堆场', size: 12, tone: 'label' },
    { x: 198.0, y: 174.0, text: '6 个泊位 · 在泊 3 艘 · 岸桥 14 台 · 堆场 73%', size: 10, tone: 'hint' },
    { x: 198.0, y: 996.0, text: '今日吞吐 4.6 万 TEU · 岸桥台时 28.4 箱/h · 集卡周转 28 min · 堆场 73%', size: 10, tone: 'value' },
  ],
  walls: [
    { d: 'M 744.0 494.1 L 757.8 460.8 L 900.8 520.6 L 928.8 539.2 L 944.9 557.9 L 920.3 559.8 L 887.3 553.2 L 744.0 494.1', h: 16, tone: 'wall' },
    { d: 'M 949.1 580.3 L 963.7 545.2 L 1111.3 606.9 L 1139.2 625.8 L 1155.0 645.1 L 1130.2 647.6 L 1097.1 641.3 L 949.1 580.3', h: 16, tone: 'wall' },
    { d: 'M 1201.6 682.9 L 1214.6 651.5 L 1348.4 707.4 L 1376.6 725.7 L 1392.8 743.9 L 1368.5 745.2 L 1335.6 738.2 L 1201.6 682.9', h: 16, tone: 'wall' },
  ],
  hotspots: [
    { x: 755.5, y: 447, title: '3# 泊位 · 装卸作业', kind: 'camera', status: 'ok', channel: 'CAM-33 3# 泊位岸桥', rows: [['泊位等级', '7 万吨级 · 岸线 240 m'], ['在泊船舶', '“长荣恒星”'], ['在装量', '1,860 TEU'], ['岸桥', '2 台 · 效率 28.4 箱/h']], note: '3# 泊位 18:00 计划离泊，引航员已排班。' },
    { x: 1171, y: 619, title: '5# 泊位 · 在泊船', kind: 'station', status: 'ok', rows: [['在泊船舶', '“中远希望” · 8,400 TEU'], ['靠泊时间', '14:20'], ['已卸', '2,140 箱'], ['计划完工', '次日 06:30']], note: '船时效率 31.2 箱/h，堆场对应箱区 5A–5D 已预留。' },
    { x: 394, y: 891, title: '后方堆场 · 提箱道', kind: 'camera', status: 'warn', channel: 'CAM-41 堆场东闸口', rows: [['堆场容量', '70 万 ㎡ · 73%'], ['在场箱量', '38,600 TEU'], ['提箱车辆', '待时 18 台 · 均 26 min'], ['闸口', '4 进 3 出 · 开 3+3']], note: '提箱车流集中在 16:00–18:00，建议开放第 4 条进口道。' }
  ],
};

/** 泊位计划：靠泊窗口 / 船舶 / 取箱 */
const PORT_BERTH: Scene = {
  geo: { center: [121.86716563910318, 29.934017391304348], style: 'satellite', z: 18, place: '北仑一期 3#—6# 泊位 · 靠泊计划' },
  vb: '0 0 1000 700',
  blocks: [
    { x: 80.1, y: 236.5, w: 12, h: 9, kind: 'bld', label: 'QC08', status: 'idle', hgt: 22 },
    { x: 146.6, y: 264.1, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 213.1, y: 291.7, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 279.6, y: 319.3, w: 12, h: 9, kind: 'bld', label: 'QC11', status: 'ok', hgt: 22 },
    { x: 346.1, y: 346.9, w: 12, h: 9, kind: 'bld', status: 'idle', hgt: 22 },
    { x: 412.6, y: 374.5, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 479.1, y: 402.1, w: 12, h: 9, kind: 'bld', label: 'QC14', status: 'ok', hgt: 22 },
    { x: 545.6, y: 429.7, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 612.1, y: 457.3, w: 12, h: 9, kind: 'bld', status: 'idle', hgt: 22 },
    { x: 678.6, y: 484.9, w: 12, h: 9, kind: 'bld', label: 'QC17', status: 'ok', hgt: 22 },
    { x: 745.1, y: 512.5, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 811.6, y: 540.1, w: 12, h: 9, kind: 'bld', status: 'ok', hgt: 22 },
    { x: 189.6, y: 233.5, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 216.4, y: 244.6, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 243.1, y: 255.7, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 269.9, y: 266.9, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 296.7, y: 278.0, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 323.5, y: 289.1, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 350.3, y: 300.2, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 310.2, y: 285.3, w: 22, h: 20, kind: 'bld', status: 'ok', hgt: 34 },
    { x: 391.4, y: 317.3, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 418.9, y: 328.7, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 446.5, y: 340.1, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 474.0, y: 351.6, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 501.6, y: 363.0, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 529.2, y: 374.4, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 556.7, y: 385.9, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 516.7, y: 371.0, w: 22, h: 20, kind: 'bld', status: 'ok', hgt: 34 },
    { x: 648.6, y: 424.0, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 678.9, y: 436.6, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 709.2, y: 449.2, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 739.5, y: 461.7, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 769.8, y: 474.3, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 800.1, y: 486.9, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 760.1, y: 472.0, w: 22, h: 20, kind: 'bld', status: 'ok', hgt: 34 },
  ],
  paths: [
    { d: 'M 52.3 244.3 L 36.2 283.1', tone: 'align', w: 1.0, dashed: true },
    { d: 'M 260.1 330.5 L 244.0 369.3', tone: 'align', w: 1.0, dashed: true },
    { d: 'M 467.9 416.8 L 451.8 455.6', tone: 'align', w: 1.0, dashed: true },
    { d: 'M 675.7 503.0 L 659.6 541.8', tone: 'align', w: 1.0, dashed: true },
  ],
  texts: [
    { x: 136.2, y: 335.4, text: '3# 泊位', size: 11, tone: 'label' },
    { x: 344.0, y: 421.7, text: '4# 泊位', size: 11, tone: 'label' },
    { x: 551.9, y: 507.9, text: '5# 泊位', size: 11, tone: 'label' },
    { x: 759.7, y: 594.2, text: '6# 泊位', size: 11, tone: 'label' },
    { x: 321.1, y: 204.3, text: '长荣恒星 08:20—18:40', size: 9, tone: 'label' },
    { x: 525.2, y: 289.0, text: '中远希望 12:10—次日 02:30', size: 9, tone: 'label' },
    { x: 775.5, y: 392.9, text: '东方宁波', size: 9, tone: 'label' },
    { x: 110.0, y: 84.0, text: '泊位计划 · 靠泊窗口 / 船舶 / 取箱', size: 12, tone: 'label' },
    { x: 110.0, y: 114.0, text: '在泊 3 艘 · 待泊 1 艘 · 平均等泊 2.4 h', size: 10, tone: 'hint' },
    { x: 110.0, y: 581.0, text: '潮位 +2.3 m · 靠泊窗口 04:00—10:00 · 今日靠泊 5 艘 · 装卸 6,840 TEU', size: 10, tone: 'value' },
  ],
  walls: [
    { d: 'M 185.0 258.2 L 198.8 225.0 L 341.9 284.7 L 369.9 303.4 L 385.9 322.1 L 361.3 324.0 L 328.3 317.3 L 185.0 258.2', h: 16, tone: 'wall' },
    { d: 'M 386.5 342.9 L 401.0 307.8 L 548.7 369.5 L 576.5 388.5 L 592.3 407.8 L 567.5 410.2 L 534.4 403.9 L 386.5 342.9', h: 16, tone: 'wall' },
    { d: 'M 644.5 447.8 L 657.5 416.4 L 791.3 472.3 L 819.4 490.6 L 835.7 508.8 L 811.3 510.1 L 778.5 503.1 L 644.5 447.8', h: 16, tone: 'wall' },
  ],
  hotspots: [
    { x: 279.6, y: 319.3, title: '4# 泊位 · QC11', kind: 'station', status: 'ok', rows: [['在泊船', '长荣恒星'], ['台时效率', '28.4 箱/h']], note: '长荣恒星靠 4# 泊位，08:20—18:40 作业窗口，岸桥 QC11 台时效率高于全场均值。' },
    { x: 479.1, y: 402.1, title: '5# 泊位 · QC14', kind: 'station', status: 'warn', rows: [['在泊船', '中远希望'], ['台时效率', '21.6 箱/h']], note: '中远希望跨夜作业至次日 02:30，QC14 效率偏低，需核查舱内作业面与集卡供给。' },
    { x: 678.6, y: 484.9, title: '6# 泊位 · QC17', kind: 'station', status: 'ok', rows: [['在泊船', '东方宁波'], ['状态', '待靠']], note: '东方宁波待靠 6# 泊位，可按潮位窗口与堆场箱区预排岸桥和集卡。' }
  ],

};

/** 岸桥作业：船舶贝位 / 岸桥 / 集卡 / 落箱区 */
const PORT_CRANE: Scene = {
  geo: { center: [121.86816127818668, 29.9336598634567], style: 'satellite', z: 18, place: '北仑一期 5# 泊位 · 岸桥作业面' },
  vb: '0 0 1000 700',
  blocks: [
    { x: 398.3, y: 300.7, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 425.8, y: 312.1, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 453.4, y: 323.6, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 480.9, y: 335.0, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 508.5, y: 346.5, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 536.1, y: 357.9, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 563.6, y: 369.3, w: 38, h: 30, kind: 'bus', status: 'ok' },
    { x: 523.6, y: 354.4, w: 22, h: 20, kind: 'bld', status: 'ok', hgt: 34 },
    { x: 433.2, y: 277.5, w: 46, h: 22, kind: 'platform', status: 'ok' },
    { x: 492.3, y: 302.1, w: 46, h: 22, kind: 'platform', status: 'ok' },
    { x: 551.4, y: 326.6, w: 46, h: 22, kind: 'platform', status: 'ok' },
    { x: 402.9, y: 370.2, w: 13, h: 10, kind: 'bld', label: 'QC09', status: 'ok', hgt: 26 },
    { x: 474.9, y: 400.1, w: 13, h: 10, kind: 'bld', label: 'QC10', status: 'ok', hgt: 26 },
    { x: 546.9, y: 430.0, w: 13, h: 10, kind: 'bld', label: 'QC11', status: 'warn', hgt: 26 },
  ],
  paths: [
    { d: 'M 371.8 377.0 L 579.6 463.2', tone: 'align', w: 1.2, label: '岸桥轨道 · 30 m 轨距', labelAt: { x: 371.8, y: 377.0 } },
    { d: 'M 411.7 369.7 L 420.9 347.5', tone: 'flow', w: 1.0 },
    { d: 'M 483.7 399.6 L 492.9 377.4', tone: 'flow', w: 1.0 },
    { d: 'M 555.7 429.5 L 564.9 407.3', tone: 'flow', w: 1.0 },
  ],
  texts: [
    { x: 532.1, y: 272.4, text: 'COSCO ARIES · 5#', size: 9, tone: 'label' },
    { x: 456.2, y: 264.5, text: 'BAY 18', size: 8, tone: 'hint' },
    { x: 515.3, y: 289.1, text: 'BAY 22', size: 8, tone: 'hint' },
    { x: 574.4, y: 313.6, text: 'BAY 26', size: 8, tone: 'hint' },
    { x: 433.2, y: 458.7, text: '每岸桥配 4 台集卡', size: 9, tone: 'hint' },
    { x: 110.0, y: 84.0, text: '岸桥作业 · 岸桥 / 集卡 / 落箱', size: 12, tone: 'label' },
    { x: 110.0, y: 114.0, text: '在役 18/20 · 平均台时 28.4 箱/h · 单机循环 4.2 min', size: 10, tone: 'hint' },
    { x: 110.0, y: 581.0, text: '岸桥—集卡 1:4 · 落箱等待 3.6 min · 今日装卸 6,840 TEU', size: 10, tone: 'value' },
  ],
  walls: [
    { d: 'M 393.4 326.4 L 407.9 291.3 L 555.6 352.9 L 583.4 371.9 L 599.2 391.2 L 574.4 393.7 L 541.3 387.3 L 393.4 326.4', h: 16, tone: 'wall' },
  ],
  hotspots: [
    { x: 402.9, y: 370.2, title: '岸桥 QC09', kind: 'station', status: 'ok', rows: [['台时效率', '27.4 箱/h'], ['状态', '作业中']], note: 'QC09 在 3# 泊位作业，台时效率略低于场均值，可结合舱内作业面优化。' },
    { x: 546.9, y: 430, title: '岸桥 QC11', kind: 'station', status: 'warn', rows: [['等车', '4.5 min'], ['配比', '1:4']], note: 'QC11 出现等车，建议向该岸桥倾斜 2 台集卡或调整堆场取箱顺序。' }
  ],

};

/** 堆场管理：箱区贝位 / 堆高 / 提箱道 */
const PORT_YARD: Scene = {
  geo: { center: [121.8668, 29.930098311174994], style: 'satellite', z: 17, place: '北仑一期 后方堆场 · 箱区贝位' },
  vb: '0 0 1200 800',
  areas: [
    { d: 'M 115.0 130.0 L 325.0 130.0 L 325.0 250.0 L 115.0 250.0 Z', tone: 'yard', label: 'A 区 76%', labelAt: { x: 115.0, y: 130.0 } },
    { d: 'M 335.0 130.0 L 545.0 130.0 L 545.0 250.0 L 335.0 250.0 Z', tone: 'yard', label: 'B 区 89%', labelAt: { x: 335.0, y: 130.0 } },
    { d: 'M 555.0 130.0 L 765.0 130.0 L 765.0 250.0 L 555.0 250.0 Z', tone: 'yard', label: 'C 区 63%', labelAt: { x: 555.0, y: 130.0 } },
    { d: 'M 775.0 130.0 L 985.0 130.0 L 985.0 250.0 L 775.0 250.0 Z', tone: 'yard', label: 'D 区 60%', labelAt: { x: 775.0, y: 130.0 } },
    { d: 'M 115.0 280.0 L 325.0 280.0 L 325.0 400.0 L 115.0 400.0 Z', tone: 'yard', label: 'E 区 93%', labelAt: { x: 115.0, y: 280.0 } },
    { d: 'M 335.0 280.0 L 545.0 280.0 L 545.0 400.0 L 335.0 400.0 Z', tone: 'yard', label: '危险品 86 TEU', labelAt: { x: 335.0, y: 280.0 } },
    { d: 'M 555.0 280.0 L 765.0 280.0 L 765.0 400.0 L 555.0 400.0 Z', tone: 'yard', label: '冷藏 240 插位', labelAt: { x: 555.0, y: 280.0 } },
    { d: 'M 775.0 280.0 L 985.0 280.0 L 985.0 400.0 L 775.0 400.0 Z', tone: 'yard', label: '查验场', labelAt: { x: 775.0, y: 280.0 } },
  ],
  blocks: [
    { x: 178.0, y: 513.0, w: 44, h: 14, kind: 'cab', label: 'RTG01', status: 'ok' },
    { x: 278.0, y: 513.0, w: 44, h: 14, kind: 'cab', status: 'ok' },
    { x: 398.0, y: 513.0, w: 44, h: 14, kind: 'cab', status: 'ok' },
    { x: 498.0, y: 513.0, w: 44, h: 14, kind: 'cab', status: 'ok' },
    { x: 618.0, y: 513.0, w: 44, h: 14, kind: 'cab', label: 'RTG05', status: 'ok' },
    { x: 718.0, y: 513.0, w: 44, h: 14, kind: 'cab', status: 'ok' },
    { x: 838.0, y: 513.0, w: 44, h: 14, kind: 'cab', status: 'ok' },
    { x: 938.0, y: 513.0, w: 44, h: 14, kind: 'cab', status: 'ok' },
    { x: 70.0, y: 627.0, w: 140, h: 46, kind: 'gate', label: '闸口 3 通道', status: 'ok' },
    { x: 965.0, y: 625.0, w: 130, h: 60, kind: 'bld', label: '堆场调度', status: 'ok', hgt: 14 },
  ],
  paths: [
    { d: 'M 115.0 160.0 L 325.0 160.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 115.0 190.0 L 325.0 190.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 115.0 220.0 L 325.0 220.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 335.0 160.0 L 545.0 160.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 335.0 190.0 L 545.0 190.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 335.0 220.0 L 545.0 220.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 555.0 160.0 L 765.0 160.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 555.0 190.0 L 765.0 190.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 555.0 220.0 L 765.0 220.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 775.0 160.0 L 985.0 160.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 775.0 190.0 L 985.0 190.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 775.0 220.0 L 985.0 220.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 115.0 310.0 L 325.0 310.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 115.0 340.0 L 325.0 340.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 115.0 370.0 L 325.0 370.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 335.0 310.0 L 545.0 310.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 335.0 340.0 L 545.0 340.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 335.0 370.0 L 545.0 370.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 555.0 310.0 L 765.0 310.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 555.0 340.0 L 765.0 340.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 555.0 370.0 L 765.0 370.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 775.0 310.0 L 985.0 310.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 775.0 340.0 L 985.0 340.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 775.0 370.0 L 985.0 370.0', tone: 'track', w: 0.8, dashed: true },
    { d: 'M 130.0 570.0 L 990.0 570.0', tone: 'route', w: 1.7, label: '提箱道 · 3 车道', labelAt: { x: 560.0, y: 570.0 } },
  ],
  nodes: [
    { x: 280.0, y: 260.0, label: '翻箱 6 箱', status: 'warn', r: 5 },
    { x: 510.0, y: 320.0, label: '超堆期 12 箱', status: 'warn', r: 5 },
    { x: 780.0, y: 290.0, label: '翻箱 4 箱', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 132.0, y: 96.0, text: '堆场管理 · 箱区贝位 / 堆高 / 提箱道', size: 12, tone: 'label' },
    { x: 132.0, y: 126.0, text: '总堆存 6,540 TEU · 利用率 73% · 平均堆存 4.2 天 · 翻箱率 8.6%', size: 10, tone: 'hint' },
    { x: 132.0, y: 664.0, text: 'A—E 区 6,540 TEU · 危险品 86 TEU · 冷藏 240 插位 · 提箱等待 26 min', size: 10, tone: 'value' },
  ],
  hotspots: [
    { x: 178, y: 513, title: '箱区 RTG01', kind: 'station', status: 'ok', rows: [['堆存', '1,860 TEU'], ['堆高', '4 层']], note: 'RTG01 箱区堆存与堆高正常，提箱道保持畅通。' },
    { x: 618, y: 513, title: '箱区 RTG05', kind: 'station', status: 'warn', rows: [['堆存', '2,240 TEU'], ['堆存率', '92%']], note: 'RTG05 堆存率偏高，建议优先安排疏港或转堆。' },
    { x: 965, y: 625, title: '堆场调度', kind: 'work', status: 'ok', rows: [['在岗', '6 人'], ['任务', '18 项']], note: '堆场中控按船期与提箱预约排程，可下发转堆与翻箱指令。' }
  ],
};

/** 集卡调度：港区路网 / 闸口 / 场桥 */
const PORT_TRUCK: Scene = {
  geo: { center: [121.86846245725481, 29.93341462450593], style: 'satellite', z: 17, place: '北仑一期 港区路网 · 闸口 / 集卡' },
  vb: '0 0 1300 900',
  blocks: [
    { x: 271.9, y: 292.4, w: 26, h: 12, kind: 'bus', label: 'T-102', status: 'ok' },
    { x: 419.6, y: 353.8, w: 26, h: 12, kind: 'bus', status: 'ok' },
    { x: 567.4, y: 415.1, w: 26, h: 12, kind: 'bus', label: 'T-120', status: 'ok' },
    { x: 715.2, y: 476.4, w: 26, h: 12, kind: 'bus', status: 'ok' },
    { x: 863.0, y: 537.7, w: 26, h: 12, kind: 'bus', label: 'T-138', status: 'ok' },
    { x: 341.1, y: 301.2, w: 26, h: 26, kind: 'gate', status: 'ok' },
    { x: 374.4, y: 315.0, w: 26, h: 26, kind: 'gate', status: 'ok' },
    { x: 407.6, y: 328.8, w: 26, h: 26, kind: 'gate', status: 'idle' },
  ],
  paths: [
    { d: 'M 88.6 249.5 L 883.0 579.1', tone: 'route', w: 2.0, label: '码头前沿路 · 岸桥 16 台', labelAt: { x: 88.6, y: 249.5 } },
  ],
  nodes: [
    { x: 321.8, y: 339.8, label: '引桥 1# 接入口', status: 'ok', r: 5 },
    { x: 608.2, y: 458.6, label: '引桥 2# 接入口', status: 'ok', r: 5 },
    { x: 885.3, y: 573.6, label: '引桥 3# 接入口', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 396.4, y: 290.6, text: '闸口 3 通道', size: 10, tone: 'label' },
    { x: 143.0, y: 108.0, text: '集卡调度 · 前沿路 / 引桥 / 闸口', size: 12, tone: 'label' },
    { x: 143.0, y: 138.0, text: '在途 128 台 · 平均周转 28 min · 超时 2 台', size: 10, tone: 'hint' },
    { x: 143.0, y: 747.0, text: '闸口 3 通道 · 单通道 220 车/h · 排队 6 台 · 今日任务 1,046 次', size: 10, tone: 'value' },
  ],
  hotspots: [
    { x: 271.9, y: 292.4, title: '集卡 T-102', kind: 'station', status: 'ok', rows: [['位置', '前沿路'], ['下一任务', 'QC11']], note: '集卡 T-102 空载返回前沿，按调度指令接 QC11 卸船箱。' },
    { x: 567.4, y: 415.1, title: '集卡 T-120', kind: 'station', status: 'warn', rows: [['位置', '引桥'], ['等待', '6.2 min']], note: 'T-120 在引桥排队，建议启用第二通道分流。' },
    { x: 863, y: 537.7, title: '集卡 T-138', kind: 'station', status: 'ok', rows: [['位置', '闸口'], ['今日趟次', '14']], note: 'T-138 通过闸口，箱号与预约信息自动核验放行。' }
  ],
};
/* ============================================================
 * 智慧机场：空港五页
 *  - airport-overview  机场总览：双跑道 / 联络道 / 航站楼指廊 / 近远机位 / 陆侧
 *  - airport-flight    航班动态：进近排序 / 跑道 / 起飞队列 / 航班波 / 延误
 *  - airport-stand     机位资源：机位排布 / 指廊 / 卫星厅 / 摆渡 / 陆侧
 *  - airport-baggage   行李系统：值机岛 / 安检 / 分拣环 / 滑槽 / 转盘
 *  - airport-apron     场面监视：机位 / 服务道 / 车辆 / 围界 / 事件
 * 机场 geo 版：高德卫星影像 + 真实米制，画幅由内容包围盒决定
 * 五页统一竖版 1000×1280；M 页内容止于 y≈930，T 页（场面监视）铺到 1220。
 */
const APTG_OVERVIEW: Scene = {
  geo: { center: [116.423055, 39.503107], style: 'satellite', z: 15, place: '北京大兴国际机场 · 航站楼与跑道' },
  vb: '0 0 8764 5654',
  head: { title: '机场总览 · 航站楼与跑道', sub: '跑道 4 条 · 机位 268 个 · 航站楼 78 万 m²', kpi: '今日航班 486 架次 · 放行正常率 91% · 旅客 6.8 万' },
  areas: [
    { d: 'M 3696.5 1728.7 L 3843.9 1397.0 L 4050.3 1264.3 L 4271.4 1338.1 L 4404.1 1603.4 L 4345.2 1913.0 L 4109.3 2045.7 L 3829.2 1972.0 Z', tone: 'apron' },
    { d: 'M 2812.0 1249.6 L 3770.2 1175.9 L 3880.8 2871.2 L 2812.0 2797.5 Z', tone: 'yard' },
  ],
  paths: [
    { d: 'M 55.2 2797.5 L 232.1 5377.4', tone: 'align', w: 3.0 },
    { d: 'M 6018.4 1227.5 L 8708.8 1876.1', tone: 'align', w: 3.0 },
    { d: 'M 674.4 2871.2 L 836.6 5229.9', tone: 'track', w: 1.2 },
    { d: 'M 4050.3 1175.9 L 4138.8 696.8 L 4227.2 276.6', tone: 'road', w: 1.6 },
  ],
  texts: [
    { x: 335.3, y: 3608.3, text: '西一跑道 35L/17R', size: 54.77, tone: 'value' },
    { x: 6394.3, y: 954.8, text: '东一跑道 01L/19R', size: 54.77, tone: 'value' },
    { x: 4050.3, y: 1175.9, text: 'T1 航站楼 · 五指廊', size: 60.25, tone: 'label' },
    { x: 3003.6, y: 2429.0, text: '西站坪 · 近机位', size: 54.77, tone: 'hint' },
    { x: 4610.5, y: 2871.2, text: '南站坪 · 远机位', size: 54.77, tone: 'hint' },
    { x: 5878.3, y: 1839.3, text: '东区货运', size: 54.77, tone: 'hint' },
    { x: 4256.7, y: 379.8, text: '航站区进出场高架', size: 54.77, tone: 'hint' },
  ],
  hotspots: [
    { x: 4050, y: 1330, title: 'T1 航站楼 · 五指廊', kind: 'camera', status: 'ok', channel: 'CAM-11 出发大厅三层', rows: [['航站楼面积', '78 万 m²'], ['值机岛', '8 组 · 开放 7 组'], ['安检通道', '46 条 · 排队 6 min'], ['在楼旅客', '2.1 万人']], note: '北指廊 C 区 3 号登机口廊桥检修，航班临时调整至 C12。' },
    { x: 3004, y: 2330, title: '西站坪 · 近机位', kind: 'camera', status: 'ok', channel: 'CAM-21 西站坪 210 机位', rows: [['近机位', '42 个 · 占用 37 个'], ['靠桥率', '88%'], ['平均过站', '46 min'], ['机坪车辆', '18 台 · 在线 17 台']], note: '201–208 机位为宽体兼容位，当前停靠 5 架 A330。' },
    { x: 5878, y: 1930, title: '东区货运 · 货站', kind: 'station', status: 'warn', rows: [['货站面积', '12.6 万 m²'], ['今日货邮', '1,860 t'], ['冷链库', '4 间 · 在用 3 间'], ['待提货物', '268 票']], note: '冷库 B 间温度偏高 2.1℃，已派单至制冷班组，限 30 min 闭环。' }
  ],
};

const APTG_FLIGHT: Scene = {
  geo: { center: [116.445974, 39.514515], style: 'satellite', z: 17, place: '大兴机场 · 东跑道 01L 起降' },
  vb: '0 0 2056 1326',
  head: { title: '航班动态 · 东跑道 01L 起降', sub: '今日 486 架次 · 高峰小时 42 架次', kpi: '放行正常率 91% · 平均滑出 12 min' },
  areas: [
    { d: 'M 777.4 707.2 L 1396.5 854.7 L 1337.6 1179.0 L 718.4 1031.6 Z', tone: 'apron', label: '等待坪', labelAt: { x: 821.6, y: 1090.5 } },
  ],
  paths: [
    { d: 'M 644.7 316.6 L 1927.3 626.2', tone: 'align', w: 3.4, label: '01L 跑道 · 进近端', labelAt: { x: 836.3, y: 500.9 } },
    { d: 'M 969.0 478.7 L 2001.0 729.4', tone: 'track', w: 1.3, label: '平行滑行道', labelAt: { x: 1116.4, y: 832.5 } },
    { d: 'M 1470.2 618.8 L 1750.3 419.8', tone: 'track', w: 1.1, label: '快速脱离道 E4', labelAt: { x: 1470.2, y: 987.3 } },
    { d: 'M 644.7 316.6 L 290.9 220.8 L 55.0 147.0', tone: 'route', w: 1.1, dashed: true },
  ],
  nodes: [
    { x: 821.6, y: 441.9, label: 'CA1234 · 进近 4 nm', status: 'idle', r: 5 },
    { x: 1101.7, y: 500.9, label: 'MU5678 · 落地滑跑', status: 'ok', r: 5 },
    { x: 1632.4, y: 707.2, label: 'CZ3102 · 脱离跑道', status: 'ok', r: 5 },
    { x: 1072.2, y: 943.1, label: 'HU9012 · 等待放行', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 821.6, y: 1090.5, text: '等待坪', size: 14.13, tone: 'hint' },
  ],
};

const APTG_STAND: Scene = {
  geo: { center: [116.413716, 39.512326], style: 'satellite', z: 18, place: '大兴机场 · 西北指廊近机位' },
  vb: '0 0 595 384',
  head: { title: '机位资源 · 西北指廊近机位', sub: '近机位 42 个 · 占用 37 个 · 远机位 96 个', kpi: '靠桥率 88% · 平均过站 46 min' },
  areas: [
    { d: 'M 66.2 73.1 L 539.8 215.0 L 521.4 288.7 L 55.1 104.4 Z', tone: 'apron' },
  ],
  nodes: [
    { x: 96.3, y: 204.6, label: '', status: 'ok', r: 5 },
    { x: 155.3, y: 225.9, label: '', status: 'ok', r: 5 },
    { x: 214.2, y: 247.1, label: '', status: 'ok', r: 5 },
    { x: 273.2, y: 268.4, label: '', status: 'ok', r: 5 },
    { x: 332.2, y: 289.6, label: '', status: 'idle', r: 5 },
    { x: 391.1, y: 310.9, label: '', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 48.4, y: 175.2, text: 'E21', size: 9.5, tone: 'hint' },
    { x: 107.3, y: 196.4, text: 'E23', size: 9.5, tone: 'hint' },
    { x: 166.3, y: 217.6, text: 'E25', size: 9.5, tone: 'hint' },
    { x: 225.3, y: 238.9, text: 'E27', size: 9.5, tone: 'hint' },
    { x: 284.2, y: 260.1, text: 'E29', size: 9.5, tone: 'hint' },
    { x: 343.2, y: 281.4, text: 'E31', size: 9.5, tone: 'hint' },
    { x: 79.1, y: 12.3, text: '西北指廊 · 登机桥 42 座', size: 12.0, tone: 'label' },
    { x: -3.8, y: 395.6, text: '近机位 42 个 · 占用 37 个', size: 10.0, tone: 'value' },
  ],
};

const APTG_BAGGAGE: Scene = {
  geo: { center: [116.415422, 39.511671], style: 'satellite', z: 18, place: '大兴机场 · 行李处理系统' },
  vb: '0 0 560 361',
  head: { title: '行李系统 · 分拣与提取', sub: '分拣机 2 套 · 输送线 12.6 km', kpi: '处理能力 1.9 万件/h · 差错率 0.3‰' },
  areas: [
    { d: 'M 246.8 130.7 L 357.4 112.3 L 379.5 222.9 L 265.2 245.0 Z', tone: 'apron', label: 'T1 核心区', labelAt: { x: 246.8, y: 97.6 } },
  ],
  blocks: [
    { x: 191.6, y: 219.9, w: 44, h: 28, kind: 'cab', status: 'ok' },
    { x: 310.2, y: 178.7, w: 28, h: 22, kind: 'cab', status: 'ok' },
  ],
  paths: [
    { d: 'M 173.1 233.9 L 213.6 233.9 L 294.7 208.1 L 324.2 189.7', tone: 'flow', w: 1.3, label: '主传送线', labelAt: { x: 246.8, y: 208.1 } },
    { d: 'M 324.2 189.7 L 368.5 152.8 L 390.6 112.3', tone: 'flow', w: 1.0, label: '空侧输送', labelAt: { x: 372.1, y: 138.1 } },
  ],
  nodes: [
    { x: 169.4, y: 189.7, label: '提取转盘 3', status: 'ok', r: 5 },
    { x: 298.4, y: 248.7, label: '早到行李库', status: 'idle', r: 5 },
    { x: 346.3, y: 149.2, label: '安检机 6 台', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 246.8, y: 97.6, text: 'T1 核心区', size: 11.0, tone: 'hint' },
    { x: 136.2, y: 281.9, text: '行李分拣厅 · BHS', size: 10.0, tone: 'label' },
  ],
};

const APTG_APRON: Scene = {
  geo: { center: [116.41128, 39.504391], style: 'satellite', z: 17, place: '大兴机场 · 西站坪与滑行道' },
  vb: '0 0 1062 685',
  head: { title: '场面监视 · 西站坪与滑行道', sub: '机坪车辆 126 台 · 在线 118 台', kpi: '滑行冲突 0 · 车辆超速 2 起 · 围界告警 0' },
  areas: [
    { d: 'M 374.4 423.6 L 853.5 405.2 L 890.4 607.9 L 411.2 630.0 Z', tone: 'apron', label: '西站坪 · 近机位', labelAt: { x: 448.1, y: 663.2 } },
  ],
  blocks: [
    { x: 436.1, y: 472.4, w: 24, h: 13, kind: 'bus', status: 'ok' },
    { x: 583.5, y: 457.6, w: 24, h: 13, kind: 'bus', status: 'ok' },
    { x: 731.0, y: 450.3, w: 24, h: 13, kind: 'bus', status: 'ok' },
    { x: 841.5, y: 490.8, w: 24, h: 13, kind: 'bus', status: 'warn' },
  ],
  paths: [
    { d: 'M 116.3 313.0 L 337.5 294.6 L 632.4 294.6 L 890.4 313.0', tone: 'road', w: 1.5, label: '西侧平行滑行道', labelAt: { x: 263.8, y: 261.4 } },
    { d: 'M 337.5 294.6 L 330.1 165.6 L 337.5 55.0', tone: 'track', w: 1.1, label: '联络道 W2', labelAt: { x: 274.8, y: 128.7 } },
    { d: 'M 632.4 294.6 L 628.7 165.6 L 636.1 55.0', tone: 'track', w: 1.1, label: '联络道 W4', labelAt: { x: 562.4, y: 187.7 } },
  ],
  nodes: [
    { x: 448.1, y: 508.4, label: '摆渡车 06 · 西站坪', status: 'ok', r: 5 },
    { x: 743.0, y: 497.3, label: '行李车 12', status: 'ok', r: 5 },
    { x: 945.7, y: 571.0, label: '围界监控 P7', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 448.1, y: 663.2, text: '西站坪 · 近机位', size: 12.0, tone: 'hint' },
    { x: 853.5, y: 681.6, text: '围界 · 周界入侵监测', size: 11.0, tone: 'value' },
  ],
};

const CITY_OVERVIEW: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 940 L 40 940 Z', tone: 'field' },
    { d: 'M 60 300 L 940 300 L 940 640 L 60 640 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 60 300 H 940', tone: 'route' },
    { d: 'M 60 640 H 940', tone: 'route' },
    { d: 'M 300 130 V 640', tone: 'route' },
    { d: 'M 700 130 V 640', tone: 'route' },
    { d: 'M 260 300 V 350 M 520 300 V 340 M 140 640 V 690 M 860 640 V 690', tone: 'road' },
    { d: 'M 100 780 L 250 560 L 430 480 L 620 420 L 780 300 L 920 240', tone: 'track', dashed: true },
  ],
  blocks: [
    { x: 100, y: 170, w: 160, h: 80, kind: 'bld', label: '政务中心', status: 'ok', hgt: 22 },
    { x: 330, y: 160, w: 190, h: 95, kind: 'bld', label: '中心商务区', status: 'ok', hgt: 26 },
    { x: 560, y: 180, w: 130, h: 70, kind: 'bld', label: '体育中心', status: 'ok', hgt: 14 },
    { x: 730, y: 180, w: 130, h: 70, kind: 'bld', label: '文化中心', status: 'ok', hgt: 10 },
    { x: 100, y: 350, w: 150, h: 70, kind: 'bld', label: '老城居住', status: 'ok', hgt: 10 },
    { x: 100, y: 460, w: 150, h: 70, kind: 'bld', label: '三甲医院', status: 'ok', hgt: 16 },
    { x: 330, y: 340, w: 190, h: 70, kind: 'bld', label: '高铁站', status: 'ok', hgt: 18 },
    { x: 330, y: 450, w: 170, h: 90, kind: 'bld', label: '商业综合体', status: 'ok', hgt: 20 },
    { x: 730, y: 350, w: 140, h: 80, kind: 'bld', label: '产业园区', status: 'ok', hgt: 14 },
    { x: 730, y: 470, w: 140, h: 80, kind: 'bld', label: '大学城', status: 'ok', hgt: 12 },
    { x: 100, y: 690, w: 110, h: 56, kind: 'bld', label: '净水厂', status: 'ok', hgt: 8 },
    { x: 240, y: 690, w: 110, h: 56, kind: 'bld', label: '污水厂', status: 'ok', hgt: 8 },
    { x: 380, y: 690, w: 110, h: 56, kind: 'bld', label: '燃气门站', status: 'ok', hgt: 8 },
    { x: 520, y: 690, w: 110, h: 56, kind: 'bld', label: '220kV 变', status: 'ok', hgt: 10 },
    { x: 650, y: 700, w: 110, h: 50, kind: 'bld', label: '消防站', status: 'ok', hgt: 10 },
    { x: 790, y: 700, w: 110, h: 50, kind: 'cab', label: '垃圾转运', status: 'ok' },
    { x: 70, y: 838, w: 200, h: 52, kind: 'cab', label: '事件 328 件', status: 'warn' },
    { x: 290, y: 838, w: 200, h: 52, kind: 'cab', label: '办结率 95.6%', status: 'ok' },
    { x: 510, y: 838, w: 180, h: 52, kind: 'cab', label: '网格 1,286', status: 'ok' },
    { x: 710, y: 838, w: 210, h: 52, kind: 'cab', label: '设备 4.6 万', status: 'idle' },
  ],
  nodes: [
    { x: 200, y: 300, label: '井盖破损', status: 'warn', r: 5 },
    { x: 700, y: 470, label: '路灯故障', status: 'warn', r: 5 },
    { x: 500, y: 640, label: '道路积水', status: 'idle', r: 5 },
    { x: 250, y: 560, label: '换乘站', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '城市总览 · 快速路 / 轨道线 / 街区 / 市政设施', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '建成区 1,286 km² · 快速路 68 km · 轨道 42 km', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 780, text: '轨道 2 号线 · 12 站 · 日均 38 万人次', size: 9, tone: 'hint' },
    { x: 60, y: 918, text: '区县事件 Top3：朝阳 45 · 海淀 44 · 丰台 42 · 处置中 86 件 · 超时 3 件', size: 9, tone: 'hint' },
  ],
};

/** 运行监视：四条生命线纵向链路（源—站—网—用户） */
const CITY_RUN: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 940 L 40 940 Z', tone: 'field' },
    { d: 'M 60 100 L 280 100 L 280 760 L 60 760 Z', tone: 'apron' },
    { d: 'M 300 100 L 520 100 L 520 760 L 300 760 Z', tone: 'apron' },
    { d: 'M 540 100 L 760 100 L 760 760 L 540 760 Z', tone: 'apron' },
    { d: 'M 780 100 L 940 100 L 940 760 L 780 760 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 170 255 V 285 M 170 345 V 375 M 170 435 V 465 M 170 525 V 555 M 170 615 V 645', tone: 'flow' },
    { d: 'M 410 255 V 285 M 410 345 V 375 M 410 435 V 465 M 410 525 V 555 M 410 615 V 645', tone: 'flow' },
    { d: 'M 650 255 V 285 M 650 345 V 375 M 650 435 V 465 M 650 525 V 555 M 650 615 V 645', tone: 'flow' },
    { d: 'M 860 255 V 285 M 860 345 V 375 M 860 435 V 465 M 860 525 V 555 M 860 615 V 645', tone: 'flow' },
  ],
  blocks: [
    { x: 65, y: 128, w: 210, h: 50, kind: 'bld', label: '供水管网', status: 'idle', hgt: 10 },
    { x: 305, y: 128, w: 210, h: 50, kind: 'bld', label: '供电网络', status: 'idle', hgt: 10 },
    { x: 545, y: 128, w: 210, h: 50, kind: 'bld', label: '燃气管网', status: 'idle', hgt: 10 },
    { x: 785, y: 128, w: 150, h: 50, kind: 'bld', label: '排水系统', status: 'idle', hgt: 10 },

    { x: 65, y: 195, w: 210, h: 60, kind: 'cab', label: '净水厂 40 万 t', status: 'ok' },
    { x: 65, y: 285, w: 210, h: 60, kind: 'cab', label: '加压泵站 12 座', status: 'ok' },
    { x: 65, y: 375, w: 210, h: 60, kind: 'cab', label: '东城分区 0.32MPa', status: 'ok' },
    { x: 65, y: 465, w: 210, h: 60, kind: 'cab', label: '西城分区 0.28MPa', status: 'ok' },
    { x: 65, y: 555, w: 210, h: 60, kind: 'cab', label: '二次供水 86 处', status: 'idle' },
    { x: 65, y: 645, w: 210, h: 60, kind: 'cab', label: '漏损 6.2%', status: 'warn' },

    { x: 305, y: 195, w: 210, h: 60, kind: 'cab', label: '220kV 变 6 座', status: 'ok' },
    { x: 305, y: 285, w: 210, h: 60, kind: 'cab', label: '110kV 变 28 座', status: 'ok' },
    { x: 305, y: 375, w: 210, h: 60, kind: 'cab', label: '开闭所 42 座', status: 'ok' },
    { x: 305, y: 465, w: 210, h: 60, kind: 'cab', label: '配变 2,860 台', status: 'idle' },
    { x: 305, y: 555, w: 210, h: 60, kind: 'cab', label: '负荷 862 MW', status: 'ok' },
    { x: 305, y: 645, w: 210, h: 60, kind: 'cab', label: '可靠率 99.98%', status: 'ok' },

    { x: 545, y: 195, w: 210, h: 60, kind: 'cab', label: '门站 2 座', status: 'ok' },
    { x: 545, y: 285, w: 210, h: 60, kind: 'cab', label: '调压站 18 座', status: 'ok' },
    { x: 545, y: 375, w: 210, h: 60, kind: 'cab', label: '中压环网 128km', status: 'idle' },
    { x: 545, y: 465, w: 210, h: 60, kind: 'cab', label: '用户 86 万户', status: 'ok' },
    { x: 545, y: 555, w: 210, h: 60, kind: 'cab', label: '泄漏 0 起', status: 'ok' },
    { x: 545, y: 645, w: 210, h: 60, kind: 'cab', label: '储气 2,400 万 m³', status: 'idle' },

    { x: 785, y: 195, w: 150, h: 60, kind: 'cab', label: '污水厂 4 座', status: 'ok' },
    { x: 785, y: 285, w: 150, h: 60, kind: 'cab', label: '泵站 26 座', status: 'ok' },
    { x: 785, y: 375, w: 150, h: 60, kind: 'cab', label: '管网 1,240km', status: 'idle' },
    { x: 785, y: 465, w: 150, h: 60, kind: 'cab', label: '排口 6 处', status: 'ok' },
    { x: 785, y: 555, w: 150, h: 60, kind: 'cab', label: '内涝点 2 处', status: 'warn' },
    { x: 785, y: 645, w: 150, h: 60, kind: 'cab', label: '处理 32 万 t', status: 'ok' },
  ],
  texts: [
    { x: 60, y: 76, text: '运行监视 · 供水 / 供电 / 燃气 / 排水四条生命线', size: 11, tone: 'label' },
    { x: 940, y: 76, text: '管网压力合格 99.1% · 供电可靠 99.98% · 泄漏 0 起', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 800, text: '生命线告警 6 条：漏损偏高 2 · 内涝 2 · 压力低 1 · 温度高 1', size: 9, tone: 'hint' },
    { x: 60, y: 828, text: '调度建议：西城分区夜间降压 0.02MPa，内涝点前置泵车 2 台', size: 9, tone: 'hint' },
    { x: 60, y: 890, text: '管网 6,820 km · 监测点 12,860 个 · 数据刷新 5 s', size: 9, tone: 'hint' },
    { x: 60, y: 918, text: '与应急指挥中心联动 · 今日调度指令 4 条 · 抢修到场 26 min', size: 9, tone: 'hint' },
  ],
};

/** 视频监视：六路视频墙 + 路口渠化 + AI 事件 */
const CITY_VIDEO: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 940 L 40 940 Z', tone: 'field' },
  ],
  paths: [
    { d: 'M 500 380 V 780', tone: 'route' },
    { d: 'M 60 575 H 940', tone: 'route' },
    { d: 'M 470 448 H 530 M 470 458 H 530 M 470 468 H 530', tone: 'align' },
    { d: 'M 470 682 H 530 M 470 692 H 530 M 470 702 H 530', tone: 'align' },
    { d: 'M 238 545 V 605 M 248 545 V 605 M 258 545 V 605', tone: 'align' },
    { d: 'M 742 545 V 605 M 752 545 V 605 M 762 545 V 605', tone: 'align' },
    { d: 'M 100 575 H 215', tone: 'flow' },
    { d: 'M 900 575 H 785', tone: 'flow' },
    { d: 'M 500 470 V 412', tone: 'flow' },
    { d: 'M 500 640 V 696', tone: 'flow' },
  ],
  blocks: [
    { x: 70, y: 120, w: 270, h: 110, kind: 'cab', label: 'CAM-01 中山路口', status: 'ok' },
    { x: 370, y: 120, w: 270, h: 110, kind: 'cab', label: 'CAM-02 政务广场', status: 'ok' },
    { x: 670, y: 120, w: 270, h: 110, kind: 'cab', label: 'CAM-03 高铁站前', status: 'ok' },
    { x: 70, y: 250, w: 270, h: 110, kind: 'cab', label: 'CAM-04 商圈东口', status: 'ok' },
    { x: 370, y: 250, w: 270, h: 110, kind: 'cab', label: 'CAM-05 环线匝道', status: 'warn' },
    { x: 670, y: 250, w: 270, h: 110, kind: 'cab', label: 'CAM-06 水源地', status: 'ok' },
    { x: 70, y: 800, w: 200, h: 52, kind: 'cab', label: '球机 1,240', status: 'ok' },
    { x: 290, y: 800, w: 200, h: 52, kind: 'cab', label: '卡口 860', status: 'ok' },
    { x: 510, y: 800, w: 180, h: 52, kind: 'cab', label: '枪机 760', status: 'ok' },
    { x: 710, y: 800, w: 210, h: 52, kind: 'cab', label: '存储 30 天', status: 'idle' },
    { x: 110, y: 470, w: 170, h: 60, kind: 'bld', hgt: 10, label: '商圈西广场', status: 'idle' },
    { x: 650, y: 476, w: 200, h: 60, kind: 'bld', hgt: 16, label: '写字楼 B 座', status: 'idle' },
    { x: 110, y: 640, w: 170, h: 56, kind: 'bld', hgt: 10, label: '地铁 2 号线口', status: 'ok' },
    { x: 650, y: 640, w: 200, h: 56, kind: 'bld', hgt: 14, label: '公交枢纽站', status: 'ok' },
  ],
  nodes: [
    { x: 270, y: 430, label: 'CAM-07', status: 'ok', r: 5 },
    { x: 730, y: 430, label: 'CAM-08', status: 'ok', r: 5 },
    { x: 270, y: 730, label: 'CAM-09', status: 'ok', r: 5 },
    { x: 730, y: 730, label: 'CAM-10', status: 'ok', r: 5 },
    { x: 300, y: 500, label: '违停 2 起', status: 'warn', r: 5 },
    { x: 400, y: 596, label: '逆行 1 起', status: 'fault', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '视频监视 · 视频墙 / 路口渠化 / AI 事件', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '30 天存储 · 重点点位 168 处 · 12 类算法', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 400, text: '中山路口 · 四向渠化 + 4 路摄像机', size: 9, tone: 'hint' },
    { x: 60, y: 556, text: '中山路西段 1,260 辆/h', size: 9, tone: 'hint' },
    { x: 940, y: 556, text: '中山路东段 1,140 辆/h', size: 9, tone: 'hint', anchor: 'end' },
    { x: 516, y: 404, text: '解放路北段 980 辆/h', size: 9, tone: 'hint' },
    { x: 516, y: 612, text: '解放路南段 900 辆/h', size: 9, tone: 'hint' },
    { x: 60, y: 890, text: '视频在线率 99.4% · 平均调阅 0.8 s · AI 事件 1,246 起 · 复核通过 92%', size: 9, tone: 'hint' },
    { x: 60, y: 918, text: '离线点位：CAM-05 逆光 1 · 施工遮挡 2 · 断电 15（已派单）', size: 9, tone: 'hint' },
  ],
};

/** 设备诊断：设备树 + 故障清单 + 诊断结论 + 处置流程 */
const CITY_DIAGNOSIS: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 940 L 40 940 Z', tone: 'field' },
    { d: 'M 60 510 L 940 510 L 940 630 L 60 630 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 500 176 V 200 M 140 200 H 860 M 140 200 V 224 M 320 200 V 224 M 500 200 V 224 M 680 200 V 224 M 860 200 V 224', tone: 'align' },
    { d: 'M 60 330 H 940', tone: 'track', dashed: true },
    { d: 'M 230 686 H 250 M 410 686 H 430 M 590 686 H 610 M 770 686 H 790', tone: 'flow' },
  ],
  blocks: [
    { x: 400, y: 120, w: 200, h: 56, kind: 'cab', label: '城市设备中心', status: 'idle' },
    { x: 60, y: 224, w: 160, h: 60, kind: 'cab', label: '井盖 4.2 万', status: 'ok' },
    { x: 240, y: 224, w: 160, h: 60, kind: 'cab', label: '路灯 3.6 万', status: 'ok' },
    { x: 420, y: 224, w: 160, h: 60, kind: 'cab', label: '泵站 128', status: 'ok' },
    { x: 600, y: 224, w: 160, h: 60, kind: 'cab', label: '配变 2,860', status: 'ok' },
    { x: 780, y: 224, w: 160, h: 60, kind: 'cab', label: '燃气管网', status: 'ok' },
    { x: 70, y: 356, w: 250, h: 60, kind: 'cab', label: '井盖 JC-2087 破损', status: 'fault' },
    { x: 330, y: 356, w: 250, h: 60, kind: 'cab', label: '泵站 PS-03 振动', status: 'warn' },
    { x: 590, y: 356, w: 250, h: 60, kind: 'cab', label: '配变 TR-118 温升', status: 'warn' },
    { x: 70, y: 430, w: 250, h: 60, kind: 'cab', label: '路灯 LD-0452 失联', status: 'fault' },
    { x: 330, y: 430, w: 250, h: 60, kind: 'cab', label: '燃气 GL-09 压降', status: 'warn' },
    { x: 590, y: 430, w: 250, h: 60, kind: 'cab', label: '污水泵 WP-07 正常', status: 'ok' },
    { x: 70, y: 660, w: 160, h: 52, kind: 'cab', label: '报修', status: 'ok' },
    { x: 250, y: 660, w: 160, h: 52, kind: 'cab', label: '受理', status: 'ok' },
    { x: 430, y: 660, w: 160, h: 52, kind: 'cab', label: '派单', status: 'warn' },
    { x: 610, y: 660, w: 160, h: 52, kind: 'cab', label: '处置', status: 'idle' },
    { x: 790, y: 645, w: 150, h: 52, kind: 'cab', label: '验证', status: 'ok' },
    { x: 70, y: 760, w: 200, h: 52, kind: 'cab', label: '备件 32 类', status: 'ok' },
    { x: 290, y: 760, w: 200, h: 52, kind: 'cab', label: '库房 4 处', status: 'idle' },
    { x: 510, y: 760, w: 180, h: 52, kind: 'cab', label: '车辆 12 台', status: 'ok' },
    { x: 710, y: 760, w: 210, h: 52, kind: 'cab', label: '班组 6 个', status: 'ok' },
  ],
  texts: [
    { x: 60, y: 62, text: '设备诊断 · 设备树 / 故障清单 / 诊断结论', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '台账 4.6 万 · 监测点 12,860 · 巡检 6.2 万条', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 316, text: '故障与预测清单', size: 9, tone: 'hint' },
    { x: 80, y: 545, text: '诊断：配变 TR-118 温升 12 K，负载率 88%，建议 24 h 内降载至 70%', size: 9, tone: 'hint' },
    { x: 80, y: 578, text: '预测：路灯 LD-0452 通信模块失效概率 76%，建议 7 日内更换', size: 9, tone: 'hint' },
    { x: 80, y: 611, text: '根因：泵站 PS-03 振动 4.6 mm/s，判定轴承磨损中期，安排停机检修', size: 9, tone: 'hint' },
    { x: 60, y: 830, text: '处置时效：平均派单 1.2 min · 到场 26 min · 处置 3.4 h · 一次修复率 91%', size: 9, tone: 'hint' },
    { x: 60, y: 890, text: '工单闭环 98.4% · 超期 3 件 · 备件周转 12 天 · 预测准确率 86%', size: 9, tone: 'hint' },
    { x: 60, y: 918, text: '数据来源：市政设施台账 4.6 万 · 物联监测点 12,860 · 巡检记录 6.2 万条', size: 9, tone: 'hint' },
  ],
};

/** 综合安防：重点单位 / 应急资源 / 处置流程 / 周界（T 页铺到 1210） */
const CITY_SECURITY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1230 L 40 1230 Z', tone: 'field' },
    { d: 'M 60 130 L 940 130 L 940 330 L 60 330 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 230 486 H 250 M 410 486 H 430 M 590 486 H 610 M 770 486 H 790', tone: 'flow' },
  ],
  blocks: [
    { x: 70, y: 150, w: 270, h: 64, kind: 'cab', label: '政务中心 · 一级', status: 'ok' },
    { x: 370, y: 150, w: 270, h: 64, kind: 'cab', label: '三甲医院 · 一级', status: 'ok' },
    { x: 670, y: 150, w: 270, h: 64, kind: 'cab', label: '高铁站 · 一级', status: 'ok' },
    { x: 70, y: 250, w: 270, h: 64, kind: 'cab', label: '大学城 · 二级', status: 'idle' },
    { x: 370, y: 250, w: 270, h: 64, kind: 'cab', label: '水源地 · 一级', status: 'warn' },
    { x: 670, y: 250, w: 270, h: 64, kind: 'cab', label: '燃气门站 · 二级', status: 'idle' },
    { x: 70, y: 370, w: 200, h: 60, kind: 'bld', label: '消防站 8', status: 'ok', hgt: 10 },
    { x: 290, y: 370, w: 200, h: 60, kind: 'bld', label: '派出所 12', status: 'ok', hgt: 10 },
    { x: 510, y: 370, w: 180, h: 60, kind: 'bld', label: '急救 3', status: 'ok', hgt: 10 },
    { x: 710, y: 370, w: 210, h: 60, kind: 'bld', label: '避难场所 16', status: 'ok', hgt: 10 },
    { x: 70, y: 460, w: 160, h: 52, kind: 'cab', label: '报警', status: 'ok' },
    { x: 250, y: 460, w: 160, h: 52, kind: 'cab', label: '研判', status: 'ok' },
    { x: 430, y: 460, w: 160, h: 52, kind: 'cab', label: '出警', status: 'warn' },
    { x: 610, y: 460, w: 160, h: 52, kind: 'cab', label: '处置', status: 'idle' },
    { x: 790, y: 460, w: 150, h: 52, kind: 'cab', label: '归档', status: 'ok' },
    { x: 70, y: 570, w: 200, h: 56, kind: 'cab', label: '视频 2,860', status: 'ok' },
    { x: 290, y: 570, w: 200, h: 56, kind: 'cab', label: '门禁 428', status: 'ok' },
    { x: 510, y: 570, w: 180, h: 56, kind: 'cab', label: '报警 1,120', status: 'idle' },
    { x: 710, y: 570, w: 210, h: 56, kind: 'cab', label: '周界段 86', status: 'ok' },
    { x: 70, y: 690, w: 280, h: 60, kind: 'cab', label: '非法入侵 · 西门', status: 'fault' },
    { x: 370, y: 690, w: 280, h: 60, kind: 'cab', label: '人群聚集 · 广场', status: 'warn' },
    { x: 670, y: 690, w: 250, h: 60, kind: 'cab', label: '消防告警 · 库房', status: 'warn' },
    { x: 70, y: 810, w: 200, h: 60, kind: 'cab', label: '应急队 6', status: 'ok' },
    { x: 290, y: 810, w: 200, h: 60, kind: 'cab', label: '装备车 12', status: 'ok' },
    { x: 510, y: 810, w: 180, h: 60, kind: 'cab', label: '无人机 4', status: 'idle' },
    { x: 710, y: 810, w: 210, h: 60, kind: 'cab', label: '通信车 2', status: 'ok' },
    { x: 70, y: 920, w: 270, h: 60, kind: 'cab', label: '预案 24 套', status: 'ok' },
    { x: 370, y: 920, w: 270, h: 60, kind: 'cab', label: '演练 12 次', status: 'ok' },
    { x: 670, y: 920, w: 250, h: 60, kind: 'cab', label: '评估 92 分', status: 'ok' },
    { x: 70, y: 1030, w: 200, h: 60, kind: 'cab', label: '一级 86', status: 'ok' },
    { x: 290, y: 1030, w: 200, h: 60, kind: 'cab', label: '二级 82', status: 'idle' },
    { x: 510, y: 1030, w: 180, h: 60, kind: 'cab', label: '巡更 120', status: 'ok' },
    { x: 710, y: 1030, w: 210, h: 60, kind: 'cab', label: '周界 86 段', status: 'ok' },
  ],
  texts: [
    { x: 60, y: 92, text: '综合安防 · 重点单位 / 应急资源 / 处置流程 / 周界', size: 11, tone: 'label' },
    { x: 940, y: 92, text: '重点单位 168 处 · 出入口 4 处 · 事件 3 起', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 1140, text: '平均到场 6.2 min · 处置 18 min · 结案率 98% · 误报率 14% · 周界 12.6 km', size: 9, tone: 'hint' },
    { x: 60, y: 1172, text: '联动：公安 4 · 消防 8 · 医疗 3 · 应急 6 · 街道 12（一键调度）', size: 9, tone: 'hint' },
  ],
};

/* ---------- 智慧农业：五页（总览 / 环境监测 / 灌溉控制 / 农机作业 / 产量分析） ---------- */

/** 农场总览：田块 + 连栋大棚 + 机井渠系 + 农机在路上 */
const AGRI_OVERVIEW: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 60 100 L 940 100 L 940 930 L 60 930 Z', tone: 'green' },
    { d: 'M 80 130 L 300 130 L 300 290 L 80 290 Z', tone: 'field', label: 'A-1 玉米 320 亩', labelAt: { x: 190, y: 152 } },
    { d: 'M 320 130 L 520 130 L 520 290 L 320 290 Z', tone: 'field', label: 'A-2 小麦 260 亩', labelAt: { x: 420, y: 152 } },
    { d: 'M 540 130 L 740 130 L 740 290 L 540 290 Z', tone: 'field', label: 'B-1 蔬菜 180 亩', labelAt: { x: 640, y: 152 } },
    { d: 'M 760 130 L 920 130 L 920 290 L 760 290 Z', tone: 'field', label: 'B-2 果园 140 亩', labelAt: { x: 840, y: 152 } },
    { d: 'M 80 350 L 430 350 L 430 570 L 80 570 Z', tone: 'yard', label: '连栋大棚区 · 326 栋', labelAt: { x: 255, y: 368 } },
    { d: 'M 620 350 L 790 350 L 790 460 L 620 460 Z', tone: 'water', label: '蓄水池 8 万 m³', labelAt: { x: 705, y: 368 } },
    { d: 'M 810 350 L 920 350 L 920 460 L 810 460 Z', tone: 'pasture', label: '牧草地 90 亩', labelAt: { x: 865, y: 368 } },
  ],
  paths: [
    { d: 'M 60 310 H 940', tone: 'road', label: '机耕道 · 6.8 km', labelAt: { x: 500, y: 298 } },
    { d: 'M 600 310 V 640', tone: 'road' },
    { d: 'M 700 460 V 620 H 90', tone: 'flow', label: '灌溉干渠 4.2 km', labelAt: { x: 600, y: 600 } },
    { d: 'M 100 660 H 900', tone: 'track', dashed: true, label: '无人机巡田航线', labelAt: { x: 500, y: 646 } },
    { d: 'M 160 630 V 660 M 430 630 V 660 M 760 630 V 660', tone: 'align' },
    { d: 'M 100 240 H 280 M 100 252 H 280 M 100 264 H 280', tone: 'align' },
    { d: 'M 340 240 H 500 M 340 252 H 500 M 340 264 H 500', tone: 'align' },
    { d: 'M 560 240 H 720 M 560 252 H 720 M 560 264 H 720', tone: 'align' },
    { d: 'M 780 240 H 900 M 780 252 H 900 M 780 264 H 900', tone: 'align' },
  ],
  blocks: [
    { x: 100, y: 390, w: 46, h: 40, kind: 'bld', hgt: 6, status: 'idle' },
    { x: 156, y: 390, w: 46, h: 40, kind: 'bld', hgt: 6, status: 'idle' },
    { x: 212, y: 390, w: 46, h: 40, kind: 'bld', hgt: 6, status: 'idle' },
    { x: 268, y: 390, w: 46, h: 40, kind: 'bld', hgt: 6, status: 'idle' },
    { x: 324, y: 390, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 100, y: 446, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 156, y: 446, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 212, y: 446, w: 46, h: 40, kind: 'bld', hgt: 6, status: 'warn' },
    { x: 268, y: 446, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 324, y: 446, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 100, y: 502, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 156, y: 502, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 212, y: 502, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 268, y: 502, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 324, y: 502, w: 46, h: 40, kind: 'bld', hgt: 6 },
    { x: 460, y: 360, w: 120, h: 50, kind: 'cab', label: '泵站 3 台', status: 'ok' },
    { x: 460, y: 424, w: 120, h: 56, kind: 'bld', hgt: 10, label: '水肥中心', status: 'ok' },
    { x: 460, y: 496, w: 120, h: 52, kind: 'bld', hgt: 8, label: '农机库 86', status: 'idle' },
    { x: 640, y: 486, w: 140, h: 48, kind: 'cab', label: '气象站 2 处', status: 'ok' },
    { x: 810, y: 490, w: 100, h: 56, kind: 'tank', label: '粮仓', status: 'ok' },
    { x: 80, y: 780, w: 200, h: 52, kind: 'cab', label: '机井 128 眼', status: 'ok' },
    { x: 300, y: 780, w: 200, h: 52, kind: 'cab', label: '渠道 6.8 km', status: 'ok' },
    { x: 520, y: 780, w: 180, h: 52, kind: 'cab', label: '晾晒场 4 处', status: 'ok' },
    { x: 720, y: 780, w: 200, h: 52, kind: 'cab', label: '仓储 3.2 万 t', status: 'idle' },
  ],
  nodes: [
    { x: 140, y: 310, label: '收割机 03', status: 'ok', r: 5 },
    { x: 330, y: 310, label: '拖拉机 11', status: 'ok', r: 5 },
    { x: 700, y: 310, label: '植保机 07', status: 'warn', r: 5 },
    { x: 860, y: 310, label: '运输车 02', status: 'ok', r: 5 },
    { x: 160, y: 620, label: '墒情站 A', status: 'ok', r: 5 },
    { x: 430, y: 620, label: '墒情站 B', status: 'ok', r: 5 },
    { x: 760, y: 620, label: '墒情站 C', status: 'warn', r: 5 },
    { x: 880, y: 660, label: '虫情灯 04', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '农场一张图 · 田块 / 大棚 / 机井 / 渠系', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '种植 12.6 万亩 · 大棚 326 栋 · 农机 86 台', size: 10, tone: 'hint', anchor: 'end' },
    { x: 100, y: 198, text: '先玉335 · 春播', size: 9, tone: 'hint' },
    { x: 100, y: 220, text: '出苗 94% · 已灌 1 次', size: 9, tone: 'hint' },
    { x: 340, y: 198, text: '济麦22 · 越冬', size: 9, tone: 'hint' },
    { x: 340, y: 220, text: '返青 92% · 待追肥', size: 9, tone: 'hint' },
    { x: 560, y: 198, text: '番茄 / 黄瓜', size: 9, tone: 'hint' },
    { x: 560, y: 220, text: '定植 4/20 · 三茬', size: 9, tone: 'hint' },
    { x: 772, y: 198, text: '富士 · 8 年树龄', size: 9, tone: 'hint' },
    { x: 772, y: 220, text: '套袋完成 96%', size: 9, tone: 'hint' },
    { x: 100, y: 560, text: '环控 326 套 · 在线 324 · 2# 高温', size: 9, tone: 'hint' },
    { x: 60, y: 700, text: '墒情适宜 86% · 今日作业 1.2 万亩 · 故障待修 3 台 · 灌溉轮灌 6 组', size: 9, tone: 'hint' },
    { x: 60, y: 892, text: '灌溉用水 5,860 m³ · 机井在线 124/128 · 渠道水利用系数 0.68', size: 9, tone: 'hint' },
    { x: 60, y: 920, text: '数据来源：墒情站 12 处 · 气象站 2 处 · 农机终端 86 台 · 大棚环控 326 套', size: 9, tone: 'hint' },
  ],
};

/** 环境监测：土壤剖面分层 + 大棚小气候 + 田间气象 */
const AGRI_ENV: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 60 100 L 940 100 L 940 930 L 60 930 Z', tone: 'green' },
    { d: 'M 110 150 L 430 150 L 430 740 L 110 740 Z', tone: 'field', label: '土壤墒情剖面 · A-1 田块', labelAt: { x: 270, y: 168 } },
    { d: 'M 470 150 L 930 150 L 930 520 L 470 520 Z', tone: 'yard', label: '连栋大棚 1#–3# 小气候', labelAt: { x: 700, y: 168 } },
    { d: 'M 470 556 L 930 556 L 930 740 L 470 740 Z', tone: 'apron', label: '田间气象 · 未来 24 h', labelAt: { x: 700, y: 574 } },
  ],
  paths: [
    { d: 'M 150 300 H 410 M 150 420 H 410 M 150 540 H 410', tone: 'align', dashed: true },
    { d: 'M 150 700 H 410', tone: 'align', label: '地下水位 -3.2 m', labelAt: { x: 280, y: 690 } },
  ],
  blocks: [
    { x: 150, y: 200, w: 260, h: 90, kind: 'cab', label: '0–20 cm · 18.6%', status: 'ok' },
    { x: 150, y: 320, w: 260, h: 90, kind: 'cab', label: '20–40 cm · 21.2%', status: 'ok' },
    { x: 150, y: 440, w: 260, h: 90, kind: 'cab', label: '40–60 cm · 24.8%', status: 'ok' },
    { x: 150, y: 560, w: 260, h: 90, kind: 'cab', label: '60–80 cm · 27.4%', status: 'idle' },
    { x: 490, y: 200, w: 130, h: 90, kind: 'bld', hgt: 14, label: '1# 大棚', status: 'ok' },
    { x: 645, y: 200, w: 130, h: 90, kind: 'bld', hgt: 14, label: '2# 大棚', status: 'warn' },
    { x: 800, y: 200, w: 120, h: 90, kind: 'bld', hgt: 14, label: '3# 大棚', status: 'ok' },
    { x: 490, y: 330, w: 100, h: 44, kind: 'cab', label: '卷帘机', status: 'ok' },
    { x: 610, y: 330, w: 100, h: 44, kind: 'cab', label: '风机', status: 'ok' },
    { x: 730, y: 330, w: 100, h: 44, kind: 'cab', label: '补光灯', status: 'idle' },
    { x: 850, y: 330, w: 70, h: 44, kind: 'cab', label: '水肥阀', status: 'ok' },
    { x: 490, y: 396, w: 130, h: 44, kind: 'cab', label: '26.4℃ / 68%', status: 'ok' },
    { x: 645, y: 396, w: 130, h: 44, kind: 'cab', label: '31.2℃ / 82%', status: 'warn' },
    { x: 800, y: 396, w: 120, h: 44, kind: 'cab', label: '24.8℃ / 71%', status: 'ok' },
    { x: 490, y: 606, w: 100, h: 46, kind: 'cab', label: '温度 24℃', status: 'ok' },
    { x: 610, y: 606, w: 100, h: 46, kind: 'cab', label: '湿度 62%', status: 'ok' },
    { x: 730, y: 606, w: 100, h: 46, kind: 'cab', label: '风速 3.2', status: 'ok' },
    { x: 850, y: 606, w: 70, h: 46, kind: 'cab', label: '雨量 0', status: 'idle' },
    { x: 490, y: 670, w: 200, h: 46, kind: 'cab', label: '大风蓝色预警', status: 'warn' },
    { x: 710, y: 670, w: 200, h: 46, kind: 'cab', label: '霜冻提示 · 明晨', status: 'idle' },
    { x: 80, y: 790, w: 200, h: 52, kind: 'cab', label: '传感器 128/132', status: 'ok' },
    { x: 300, y: 790, w: 200, h: 52, kind: 'cab', label: '采集 5 min', status: 'ok' },
    { x: 520, y: 790, w: 180, h: 52, kind: 'cab', label: '完整率 99.2%', status: 'ok' },
    { x: 720, y: 790, w: 200, h: 52, kind: 'cab', label: '环境告警 3 条', status: 'warn' },
  ],
  nodes: [
    { x: 118, y: 245, label: 'T1', status: 'ok', r: 5 },
    { x: 118, y: 365, label: 'T2', status: 'ok', r: 5 },
    { x: 118, y: 485, label: 'T3', status: 'ok', r: 5 },
    { x: 118, y: 605, label: 'T4', status: 'idle', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '环境监测 · 土壤剖面 / 大棚小气候 / 田间气象', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '墒情站 12 处 · 环控 326 套 · 采集 5 min', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 762, text: '墒情适宜 86% · 缺水地块 3 个（A-1 / C-2 / D-1）', size: 9, tone: 'hint' },
    { x: 500, y: 470, text: 'CO₂ 480ppm · 补光 4h · 滴灌 6 次', size: 9, tone: 'hint' },
    { x: 60, y: 890, text: '剖面含水随深度递增 18.6% → 27.4%，0–20 cm 低于适宜下限 20%', size: 9, tone: 'hint' },
    { x: 60, y: 918, text: '大棚 2# 温度 31.2℃ 超上限 30℃，已远程开启风机 + 外遮阳', size: 9, tone: 'hint' },
  ],
};

/** 灌溉控制：机井 → 干渠 → 支管 → 田块 + 水肥一体 */
const AGRI_IRRIGATION: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 60 100 L 940 100 L 940 930 L 60 930 Z', tone: 'green' },
  ],
  paths: [
    { d: 'M 200 214 V 300 M 380 214 V 300 M 560 214 V 300 M 740 214 V 300', tone: 'flow' },
    { d: 'M 200 350 V 420 M 380 350 V 420 M 560 350 V 420 M 740 350 V 420', tone: 'flow' },
    { d: 'M 200 476 V 540 M 380 476 V 540 M 560 476 V 540 M 740 476 V 540', tone: 'flow' },
    { d: 'M 110 404 H 900', tone: 'align', dashed: true },
    { d: 'M 200 596 V 660 M 560 596 V 660', tone: 'align' },
  ],
  blocks: [
    { x: 120, y: 160, w: 160, h: 54, kind: 'cab', label: '1# 井 40 m³/h', status: 'ok' },
    { x: 300, y: 160, w: 160, h: 54, kind: 'cab', label: '2# 井 36 m³/h', status: 'ok' },
    { x: 480, y: 160, w: 160, h: 54, kind: 'cab', label: '3# 井 停机', status: 'fault' },
    { x: 660, y: 160, w: 160, h: 54, kind: 'cab', label: '4# 井 42 m³/h', status: 'ok' },
    { x: 840, y: 160, w: 90, h: 54, kind: 'cab', label: '水肥机', status: 'idle' },
    { x: 120, y: 300, w: 220, h: 50, kind: 'cab', label: '干渠东段 2.2 km', status: 'ok' },
    { x: 360, y: 300, w: 220, h: 50, kind: 'cab', label: '干渠西段 2.0 km', status: 'ok' },
    { x: 600, y: 300, w: 160, h: 50, kind: 'cab', label: '加压泵站', status: 'ok' },
    { x: 780, y: 300, w: 150, h: 50, kind: 'cab', label: '分水闸 12 处', status: 'ok' },
    { x: 120, y: 420, w: 160, h: 56, kind: 'cab', label: '支管 1 · 阀 65%', status: 'ok' },
    { x: 300, y: 420, w: 160, h: 56, kind: 'cab', label: '支管 2 · 阀 40%', status: 'ok' },
    { x: 480, y: 420, w: 160, h: 56, kind: 'cab', label: '支管 3 · 阀 0%', status: 'idle' },
    { x: 660, y: 420, w: 160, h: 56, kind: 'cab', label: '支管 4 · 阀 80%', status: 'ok' },
    { x: 120, y: 540, w: 160, h: 56, kind: 'cab', label: 'A-1 玉米 320 亩', status: 'warn' },
    { x: 300, y: 540, w: 160, h: 56, kind: 'cab', label: 'A-2 小麦 260 亩', status: 'ok' },
    { x: 480, y: 540, w: 160, h: 56, kind: 'cab', label: 'B-1 蔬菜 180 亩', status: 'ok' },
    { x: 660, y: 540, w: 160, h: 56, kind: 'cab', label: 'B-2 果园 140 亩', status: 'ok' },
    { x: 120, y: 660, w: 400, h: 56, kind: 'bld', hgt: 10, label: '水肥一体机 · EC 2.4 / pH 6.2', status: 'ok' },
    { x: 560, y: 660, w: 170, h: 56, kind: 'cab', label: '过滤 3 级', status: 'ok' },
    { x: 760, y: 660, w: 170, h: 56, kind: 'cab', label: '计量表 12 块', status: 'ok' },
    { x: 80, y: 776, w: 200, h: 52, kind: 'cab', label: '今日用水 5,860 m³', status: 'ok' },
    { x: 300, y: 776, w: 200, h: 52, kind: 'cab', label: '水肥比 1:180', status: 'ok' },
    { x: 720, y: 776, w: 200, h: 52, kind: 'cab', label: '泵效 72%', status: 'warn' },
    { x: 520, y: 776, w: 180, h: 52, kind: 'cab', label: '轮灌 6 组', status: 'ok' },
  ],
  nodes: [
    { x: 200, y: 386, label: '闸门开 70%', status: 'ok', r: 4 },
    { x: 380, y: 386, label: '闸门开 45%', status: 'ok', r: 4 },
    { x: 560, y: 386, label: '闸门关', status: 'idle', r: 4 },
    { x: 740, y: 386, label: '闸门开 80%', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '灌溉控制 · 机井 / 干渠 / 支管 / 田块', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '机井 128 眼（在线 124）· 轮灌 6 组 · 水肥一体 8 套', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 744, text: '灌溉计划：A-1 田块 06:00–08:00 补灌 12 mm；B-1 蔬菜 16:00 滴灌 8 mm', size: 9, tone: 'hint' },
    { x: 60, y: 866, text: '3# 井变频器过流停机，已切至 4# 井 + 加压泵保压 0.28 MPa', size: 9, tone: 'hint' },
    { x: 60, y: 894, text: '渠道水利用系数 0.68 · 亩均用水 46 m³ · 较去年同期节水 9.2%', size: 9, tone: 'hint' },
  ],
};

/** 农机作业：机耕道 + 收割轨迹 + 作业地块 + 保障点 */
const AGRI_MACHINE: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 60 100 L 940 100 L 940 930 L 60 930 Z', tone: 'green' },
    { d: 'M 80 150 L 470 150 L 470 400 L 80 400 Z', tone: 'field', label: 'A-1 玉米 · 收割中', labelAt: { x: 275, y: 172 } },
    { d: 'M 500 150 L 920 150 L 920 400 L 500 400 Z', tone: 'field', label: 'A-2 小麦 · 待作业', labelAt: { x: 710, y: 172 } },
    { d: 'M 80 500 L 470 500 L 470 700 L 80 700 Z', tone: 'field', label: 'B-1 蔬菜 · 已完成', labelAt: { x: 275, y: 522 } },
    { d: 'M 500 500 L 920 500 L 920 700 L 500 700 Z', tone: 'pasture', label: '牧草地 · 打捆中', labelAt: { x: 710, y: 522 } },
  ],
  paths: [
    { d: 'M 60 440 H 940', tone: 'road', label: '机耕道 · 田间路网 6.8 km', labelAt: { x: 500, y: 428 } },
    { d: 'M 120 220 H 430 V 255 H 120 V 290 H 430', tone: 'track', dashed: true },
    { d: 'M 120 340 H 430', tone: 'track', dashed: true },
    { d: 'M 540 560 H 900 V 600 H 540 V 640 H 900', tone: 'track', dashed: true },
    { d: 'M 530 262 H 890', tone: 'track', dashed: true },
    { d: 'M 300 440 V 500 M 700 440 V 500', tone: 'align' },
  ],
  blocks: [
    { x: 80, y: 780, w: 200, h: 52, kind: 'cab', label: '在线农机 86 台', status: 'ok' },
    { x: 300, y: 780, w: 200, h: 52, kind: 'cab', label: '今日作业 1.2 万亩', status: 'ok' },
    { x: 520, y: 780, w: 180, h: 52, kind: 'cab', label: '故障 3 台', status: 'fault' },
    { x: 720, y: 780, w: 200, h: 52, kind: 'cab', label: '油耗 2.4 L/亩', status: 'ok' },
    { x: 80, y: 730, w: 150, h: 40, kind: 'cab', label: '加油点 2', status: 'idle' },
    { x: 250, y: 730, w: 150, h: 40, kind: 'cab', label: '维修车 1', status: 'idle' },
    { x: 420, y: 730, w: 160, h: 40, kind: 'cab', label: '烘干塔 2 座', status: 'ok' },
    { x: 600, y: 730, w: 170, h: 40, kind: 'cab', label: '临时粮囤 1.2 万 t', status: 'idle' },
  ],
  nodes: [
    { x: 150, y: 206, label: '收割机 03 · 4.2 亩/h', status: 'ok', r: 5 },
    { x: 330, y: 240, label: '收割机 05 · 3.8 亩/h', status: 'ok', r: 5 },
    { x: 150, y: 340, label: '运粮车 02', status: 'ok', r: 5 },
    { x: 620, y: 578, label: '打捆机 01', status: 'ok', r: 5 },
    { x: 800, y: 620, label: '拖拉机 11 · 深松', status: 'ok', r: 5 },
    { x: 700, y: 330, label: '拖拉机 09 待派', status: 'idle', r: 5 },
    { x: 200, y: 640, label: '拖拉机 12 · 液压报警', status: 'fault', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '农机作业 · 机耕道 / 作业轨迹 / 地块进度', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '农机 86 台 · 作业 1.2 万亩 · 北斗终端 82 台', size: 10, tone: 'hint', anchor: 'end' },
    { x: 520, y: 200, text: '计划 明日 06:00 · 2 台收割机', size: 9, tone: 'hint' },
    { x: 520, y: 222, text: '520 亩 · 秸秆还田 92%', size: 9, tone: 'hint' },
    { x: 100, y: 556, text: '9/28 完成 · 亩产 3.2 t', size: 9, tone: 'hint' },
    { x: 100, y: 578, text: '秸秆打捆 96 车 · 已清运', size: 9, tone: 'hint' },
    { x: 60, y: 868, text: '作业进度：A-1 收割 68% · A-2 待作业 · B-1 已完成 · 牧草打捆 42%', size: 9, tone: 'hint' },
    { x: 60, y: 896, text: '调度：A-2 明日 06:00 派 2 台收割机；故障机 12 已派维修车（预计 40 min 到场）', size: 9, tone: 'hint' },
  ],
};

/** 产量分析：地块产量分级 + 仓储 + 销售（T 页铺满） */
const AGRI_YIELD: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 60 100 L 940 100 L 940 1180 L 60 1180 Z', tone: 'green' },
  ],
  paths: [
    { d: 'M 80 300 H 920', tone: 'align', dashed: true },
    { d: 'M 80 470 H 920', tone: 'align', dashed: true },
    { d: 'M 80 640 H 920', tone: 'align', dashed: true },
    { d: 'M 80 860 H 920', tone: 'align', dashed: true },
  ],
  blocks: [
    { x: 80, y: 130, w: 160, h: 120, kind: 'bld', hgt: 20, label: 'A-1 玉米', status: 'ok' },
    { x: 260, y: 130, w: 160, h: 120, kind: 'bld', hgt: 16, label: 'A-2 小麦', status: 'ok' },
    { x: 440, y: 130, w: 160, h: 120, kind: 'bld', hgt: 12, label: 'B-1 蔬菜', status: 'ok' },
    { x: 620, y: 130, w: 160, h: 120, kind: 'bld', hgt: 14, label: 'B-2 果园', status: 'warn' },
    { x: 800, y: 130, w: 120, h: 120, kind: 'bld', hgt: 10, label: 'C-1 大豆', status: 'idle' },
    { x: 80, y: 330, w: 200, h: 56, kind: 'cab', label: '高产 4 块 3.6 万亩', status: 'ok' },
    { x: 300, y: 330, w: 200, h: 56, kind: 'cab', label: '中产 5 块 5.8 万亩', status: 'idle' },
    { x: 520, y: 330, w: 200, h: 56, kind: 'cab', label: '低产 3 块 3.2 万亩', status: 'warn' },
    { x: 740, y: 330, w: 180, h: 56, kind: 'cab', label: '合计 12.6 万亩', status: 'ok' },
    { x: 80, y: 500, w: 200, h: 90, kind: 'bld', hgt: 18, label: '粮仓 3.2 万 t', status: 'ok' },
    { x: 300, y: 500, w: 200, h: 90, kind: 'bld', hgt: 14, label: '烘干塔 2 座', status: 'ok' },
    { x: 520, y: 500, w: 200, h: 90, kind: 'bld', hgt: 10, label: '周转仓 8,000 t', status: 'idle' },
    { x: 740, y: 500, w: 180, h: 90, kind: 'cab', label: '质检 3 条线', status: 'ok' },
    { x: 80, y: 670, w: 200, h: 80, kind: 'cab', label: '订单 26 份', status: 'ok' },
    { x: 300, y: 670, w: 200, h: 80, kind: 'cab', label: '均价 2,680 元/t', status: 'ok' },
    { x: 520, y: 670, w: 200, h: 80, kind: 'cab', label: '回款率 92%', status: 'ok' },
    { x: 740, y: 670, w: 180, h: 80, kind: 'cab', label: '客户 26 家', status: 'idle' },
    { x: 80, y: 880, w: 280, h: 90, kind: 'cab', label: '玉米 4.2 万 t · 占 42%', status: 'ok' },
    { x: 380, y: 880, w: 280, h: 90, kind: 'cab', label: '小麦 2.8 万 t · 占 28%', status: 'ok' },
    { x: 680, y: 880, w: 240, h: 90, kind: 'cab', label: '蔬菜 1.9 万 t · 19%', status: 'idle' },
    { x: 80, y: 1000, w: 280, h: 90, kind: 'cab', label: '水果 1.1 万 t · 11%', status: 'idle' },
    { x: 380, y: 1000, w: 280, h: 90, kind: 'cab', label: '秸秆还田 92%', status: 'ok' },
    { x: 680, y: 1000, w: 240, h: 90, kind: 'cab', label: '农机收割损耗 2.1%', status: 'warn' },
  ],
  nodes: [
    { x: 150, y: 290, label: '测产点 12', status: 'ok', r: 4 },
    { x: 460, y: 290, label: '测产点 08', status: 'ok', r: 4 },
    { x: 830, y: 290, label: '低产原因：盐碱', status: 'warn', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '产量分析 · 地块分级 / 仓储 / 销售', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '总产 10.0 万 t · 亩均 794 kg · 商品率 86%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 160, y: 214, text: '680 kg/亩', size: 12, tone: 'value', anchor: 'middle' },
    { x: 340, y: 214, text: '520 kg/亩', size: 12, tone: 'value', anchor: 'middle' },
    { x: 520, y: 214, text: '3.2 t/亩', size: 12, tone: 'value', anchor: 'middle' },
    { x: 700, y: 214, text: '2.6 t/亩', size: 12, tone: 'value', anchor: 'middle' },
    { x: 860, y: 214, text: '180 kg/亩', size: 12, tone: 'value', anchor: 'middle' },
    { x: 80, y: 448, text: '仓储 · 粮仓 3.2 万 t / 日烘干 600 t / 周转 18 天', size: 9, tone: 'hint' },
    { x: 80, y: 636, text: '销售 · 订单 26 份 / 均价 2,680 元·t / 履约 94%', size: 9, tone: 'hint' },
    { x: 80, y: 858, text: '作物结构 · 总产 10.0 万 t / 商品率 86%', size: 9, tone: 'hint' },
    { x: 60, y: 412, text: '分级依据：近 3 年亩产 + 地力等级 + 灌溉保证率；低产 3 块建议盐碱改良 1.2 万亩', size: 9, tone: 'hint' },
    { x: 60, y: 1110, text: '仓储周转 18 天 · 烘干后水分 13.5% · 订单履约 94% · 溢价 6.8%', size: 9, tone: 'hint' },
    { x: 60, y: 1140, text: '采收季 9/20–10/25 · 联合收割机 22 台 · 日烘干能力 600 t', size: 9, tone: 'hint' },
  ],
};


/* ---------- 智慧燃气：城市管网 / 压力级制 / 门站工艺 / 施工监护 / 应急指挥 ---------- */
const CG_CITY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 104 L 468 104 L 468 430 L 60 430 Z', tone: 'yard' },
    { d: 'M 492 104 L 940 104 L 940 430 L 492 430 Z', tone: 'apron' },
    { d: 'M 60 450 L 468 450 L 468 770 L 60 770 Z', tone: 'apron' },
    { d: 'M 492 450 L 940 450 L 940 770 L 492 770 Z', tone: 'yard' },
  ],
  paths: [
    // 城市主干道
    { d: 'M 60 424 L 940 424', tone: 'road' },
    { d: 'M 60 444 L 940 444', tone: 'road' },
    { d: 'M 476 104 L 476 770', tone: 'road' },
    { d: 'M 496 104 L 496 770', tone: 'road' },
    // 次高压 A 线：门站—储配站—城南
    { d: 'M 200 236 L 200 300 L 700 300 L 700 210 L 704 210', tone: 'flow' },
    { d: 'M 780 246 L 780 700 L 520 700', tone: 'flow' },
    // 中压环网：四段折线（避免闭合矩形被读成面板边框）
    { d: 'M 214 352 L 786 352', tone: 'track' },
    { d: 'M 786 352 L 786 676', tone: 'track' },
    { d: 'M 786 676 L 214 676', tone: 'track' },
    { d: 'M 214 676 L 214 352', tone: 'track' },
    // 环网—用户支线
    { d: 'M 300 676 L 300 742', tone: 'align' },
    { d: 'M 560 676 L 560 742', tone: 'align' },
    { d: 'M 700 676 L 700 742', tone: 'align' },
  ],
  blocks: [
    { x: 110, y: 140, w: 178, h: 92, kind: 'bld', label: '城市门站', status: 'ok', hgt: 12 },
    { x: 704, y: 148, w: 156, h: 94, kind: 'bld', label: '储配站 · LNG', status: 'ok', hgt: 14 },
    { x: 400, y: 250, w: 124, h: 52, kind: 'cab', label: '城东调压站', status: 'warn', hgt: 8 },
    { x: 88, y: 516, w: 124, h: 52, kind: 'cab', label: '城西调压站', status: 'ok', hgt: 8 },
    { x: 620, y: 470, w: 124, h: 52, kind: 'cab', label: '高新调压站', status: 'ok', hgt: 8 },
    { x: 400, y: 700, w: 124, h: 48, kind: 'cab', label: '城南调压站', status: 'ok', hgt: 8 },
    { x: 370, y: 372, w: 100, h: 44, kind: 'gate', label: '阀室 V-01', status: 'ok', hgt: 4 },
    { x: 636, y: 372, w: 100, h: 44, kind: 'gate', label: '阀室 V-02', status: 'ok', hgt: 4 },
    { x: 226, y: 596, w: 100, h: 44, kind: 'gate', label: '阀室 V-03', status: 'ok', hgt: 4 },
    { x: 680, y: 596, w: 100, h: 44, kind: 'gate', label: '阀室 V-04', status: 'ok', hgt: 4 },
    { x: 520, y: 496, w: 96, h: 46, kind: 'gate', label: '地铁穿越', status: 'warn', hgt: 6 },
    { x: 352, y: 606, w: 96, h: 46, kind: 'gate', label: '道路开挖', status: 'warn', hgt: 6 },
    { x: 60, y: 780, w: 200, h: 60, kind: 'gate', label: '日供气 286 万m³', status: 'ok', hgt: 6 },
    { x: 276, y: 780, w: 200, h: 60, kind: 'gate', label: '管网压力 0.38MPa', status: 'ok', hgt: 6 },
    { x: 492, y: 780, w: 200, h: 60, kind: 'gate', label: '调压站 46 座', status: 'ok', hgt: 6 },
    { x: 708, y: 780, w: 212, h: 60, kind: 'gate', label: '监测点 1,280 个', status: 'ok', hgt: 6 },
  ],
  nodes: [
    { x: 300, y: 352, label: 'P-12', status: 'ok', r: 4 },
    { x: 560, y: 352, label: 'P-27', status: 'ok', r: 4 },
    { x: 214, y: 498, label: 'P-33', status: 'ok', r: 4 },
    { x: 786, y: 560, label: 'P-41', status: 'ok', r: 4 },
  ],
  hotspots: [
    {
      x: 200, y: 186, title: '城市门站', kind: 'station', status: 'ok', channel: 'CH-01 · 门站进站阀组',
      rows: [['进站压力', '1.62 MPa'], ['出站压力', '0.40 MPa'], ['瞬时流量', '12,600 m³/h'], ['加臭量', '18 mg/m³']],
      note: '今日累计进气 28.6 万 m³，加臭浓度在线检测合格',
    },
    {
      x: 782, y: 196, title: '储配站 · LNG', kind: 'station', status: 'ok', channel: 'CH-03 · 储配站罐区',
      rows: [['LNG 储量', '1,200 m³'], ['气化能力', '8.0 万 m³/d'], ['罐内压力', '0.62 MPa'], ['外输压力', '0.38 MPa']],
    },
    {
      x: 462, y: 294, title: '城东调压站', kind: 'station', status: 'warn', channel: 'CH-07 · 城东调压站出口',
      rows: [['进口压力', '0.38 MPa'], ['出口压力', '0.21 MPa'], ['供气户数', '8,642 户'], ['柜内温度', '26.4 ℃']],
      note: '出口压力低于 0.22MPa 下限 18 分钟，备用调压路已自动投入',
    },
    {
      x: 192, y: 556, title: '城西调压站', kind: 'station', status: 'ok', channel: 'CH-09 · 城西调压站',
      rows: [['进口压力', '0.36 MPa'], ['出口压力', '0.24 MPa'], ['供气户数', '6,318 户'], ['切断阀', '未动作']],
    },
    {
      x: 632, y: 528, title: '地铁 6 号线穿越', kind: 'work', status: 'warn', channel: 'CH-12 · 移动布控球',
      rows: [['作业票', 'JP-2026-0871'], ['距中压管', '3.2 m'], ['旁站监护', '2 人在位'], ['作业状态', '开挖中']],
      note: '第三方施工距管线不足 5m，列为一级监护，开挖前已交底并埋设标志桩',
    },
    {
      x: 436, y: 640, title: '市政道路开挖', kind: 'work', status: 'idle', channel: 'CH-15 · 执法记录仪',
      rows: [['作业票', 'JP-2026-0864'], ['距中压管', '8.6 m'], ['监护方式', '巡视 2h/次'], ['作业状态', '破碎路面']],
    },
    {
      x: 786, y: 440, title: '监测点 L-238', kind: 'alarm', status: 'fault',
      rows: [['甲烷浓度', '12 %LEL'], ['报警阈值', '8 %LEL'], ['位置', '高新路 3# 阀井'], ['首次上报', '09:41']],
      note: '持续 6 分钟超阈值，已派最近巡检班组，预计 22 分钟到场',
    },
  ],
  texts: [
    { x: 60, y: 62, text: '城市燃气管网一张图 · 门站 / 调压站 / 阀室 / 施工点', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '中压环网 328km · 用户 42.6 万户', size: 10, tone: 'hint', anchor: 'end' },
    { x: 74, y: 128, text: '城西片区', size: 10, tone: 'hint' },
    { x: 508, y: 128, text: '城东片区', size: 10, tone: 'hint' },
    { x: 74, y: 474, text: '老城片区', size: 10, tone: 'hint' },
    { x: 508, y: 474, text: '高新片区', size: 10, tone: 'hint' },
    { x: 250, y: 706, text: 'DN300 中压 A', size: 9, tone: 'hint' },
    { x: 60, y: 866, text: '供气 286 万 m³/d · 门站 2 座 / 储配站 1 座 / 调压站 46 座 / 阀室 128 座 · 中压环网 328km', size: 10, tone: 'value' },
    { x: 60, y: 894, text: '在线监测 1,280 点（阀井 862 / 场站 148 / 用户端 270）· 今日告警 6 起 · 施工监护 12 处 · 巡检 96.2%', size: 10, tone: 'hint' },
  ],
};

const CG_NETWORK: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 40 186 L 960 186 L 960 286 L 40 286 Z', tone: 'apron' },
    { d: 'M 40 336 L 960 336 L 960 436 L 40 436 Z', tone: 'yard' },
    { d: 'M 40 486 L 960 486 L 960 586 L 40 586 Z', tone: 'apron' },
    { d: 'M 40 636 L 960 636 L 960 750 L 40 750 Z', tone: 'yard' },
  ],
  paths: [
    // 压力级制：门站 / 储配站 → 各级管网 → 用户
    { d: 'M 160 152 L 160 236 L 292 236', tone: 'flow' },
    { d: 'M 810 152 L 810 236', tone: 'flow' },
    { d: 'M 292 236 L 944 236', tone: 'flow' },
    { d: 'M 505 236 L 505 386', tone: 'flow' },
    { d: 'M 505 386 L 944 386', tone: 'flow' },
    { d: 'M 805 236 L 805 386', tone: 'flow' },
    { d: 'M 505 386 L 505 536', tone: 'flow' },
    { d: 'M 505 536 L 944 536', tone: 'flow' },
    { d: 'M 805 386 L 805 536', tone: 'flow' },
    { d: 'M 505 536 L 505 686', tone: 'flow' },
    { d: 'M 505 686 L 944 686', tone: 'flow' },
    { d: 'M 805 536 L 805 686', tone: 'flow' },
    // 支线到用户组
    { d: 'M 230 686 L 230 706', tone: 'align' },
    { d: 'M 640 686 L 640 706', tone: 'align' },
    { d: 'M 880 686 L 880 706', tone: 'align' },
  ],
  blocks: [
    { x: 60, y: 92, w: 200, h: 60, kind: 'bld', label: '城市门站', status: 'ok', hgt: 8 },
    { x: 700, y: 92, w: 220, h: 60, kind: 'bld', label: '储配站 · LNG 气化', status: 'ok', hgt: 8 },
    { x: 440, y: 291, w: 130, h: 40, kind: 'cab', label: '城东调压站', status: 'ok', hgt: 6 },
    { x: 740, y: 291, w: 130, h: 40, kind: 'cab', label: '高新调压站', status: 'ok', hgt: 6 },
    { x: 440, y: 441, w: 130, h: 40, kind: 'cab', label: '城西调压站', status: 'ok', hgt: 6 },
    { x: 740, y: 441, w: 130, h: 40, kind: 'cab', label: '城南调压站', status: 'ok', hgt: 6 },
    { x: 440, y: 591, w: 130, h: 40, kind: 'cab', label: '工业调压站', status: 'ok', hgt: 6 },
    { x: 740, y: 591, w: 130, h: 40, kind: 'cab', label: '老城调压站', status: 'ok', hgt: 6 },
    { x: 150, y: 700, w: 170, h: 44, kind: 'gate', label: '居民 42.6 万户', status: 'ok', hgt: 4 },
    { x: 560, y: 700, w: 170, h: 44, kind: 'gate', label: '商业 3.2 万户', status: 'ok', hgt: 4 },
    { x: 800, y: 700, w: 170, h: 44, kind: 'gate', label: '工业 186 户', status: 'ok', hgt: 4 },
    { x: 60, y: 780, w: 200, h: 60, kind: 'gate', label: '供气 286 万m³/d', status: 'ok', hgt: 6 },
    { x: 276, y: 780, w: 200, h: 60, kind: 'gate', label: '压力合格 99.4%', status: 'ok', hgt: 6 },
    { x: 492, y: 780, w: 200, h: 60, kind: 'gate', label: '调压站 46 座', status: 'ok', hgt: 6 },
    { x: 708, y: 780, w: 212, h: 60, kind: 'gate', label: '漏损率 1.2%', status: 'ok', hgt: 6 },
  ],
  nodes: [
    { x: 330, y: 236, label: 'P-01', status: 'ok', r: 4 },
    { x: 700, y: 236, label: 'P-04', status: 'ok', r: 4 },
    { x: 340, y: 386, label: 'P-09', status: 'warn', r: 4 },
    { x: 660, y: 386, label: 'P-12', status: 'ok', r: 4 },
    { x: 350, y: 536, label: 'P-18', status: 'ok', r: 4 },
    { x: 690, y: 536, label: 'P-21', status: 'ok', r: 4 },
    { x: 340, y: 686, label: 'P-27', status: 'ok', r: 4 },
    { x: 690, y: 686, label: 'P-30', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '燃气压力级制与调压站分布 · 次高压 / 中压 A / 中压 B / 低压', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '门站 1.62MPa 进 · 中压 0.4MPa 出', size: 10, tone: 'hint', anchor: 'end' },
    { x: 56, y: 262, text: '次高压 A · 0.8MPa', size: 11, tone: 'value' },
    { x: 56, y: 412, text: '中压 A · 0.40MPa', size: 11, tone: 'value' },
    { x: 56, y: 562, text: '中压 B · 0.20MPa', size: 11, tone: 'value' },
    { x: 56, y: 660, text: '低压 · 2kPa', size: 11, tone: 'value' },
    { x: 944, y: 262, text: '环网 86km', size: 9, tone: 'hint', anchor: 'end' },
    { x: 944, y: 412, text: '干管 152km', size: 9, tone: 'hint', anchor: 'end' },
    { x: 944, y: 562, text: '支线 208km', size: 9, tone: 'hint', anchor: 'end' },
    { x: 944, y: 660, text: '庭院管 742km', size: 9, tone: 'hint', anchor: 'end' },
    { x: 60, y: 866, text: '供气 286 万 m³/d · 高峰小时 12.6 万 m³/h · 压力合格率 99.4% · 调压站 46 座（远控 41 座）', size: 10, tone: 'value' },
    { x: 60, y: 894, text: 'P-09 出口压力 0.21MPa 偏低已自动切备用路 · 门站 2 座 / 储配站 1 座 / 阀室 128 座 · 漏损率 1.2%', size: 10, tone: 'hint' },
  ],
};

const CG_STATION: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 700 L 40 700 Z', tone: 'field' },
    { d: 'M 60 104 L 620 104 L 620 640 L 60 640 Z', tone: 'yard' },
    { d: 'M 640 104 L 940 104 L 940 640 L 640 640 Z', tone: 'pit' },
  ],
  paths: [
    { d: 'M 60 200 L 80 200', tone: 'flow' },
    { d: 'M 155 244 L 155 300', tone: 'flow' },
    { d: 'M 230 226 L 300 226', tone: 'flow' },
    { d: 'M 385 272 L 385 330', tone: 'flow' },
    { d: 'M 230 360 L 300 360', tone: 'flow' },
    { d: 'M 470 226 L 540 226', tone: 'flow' },
    { d: 'M 470 380 L 540 380', tone: 'flow' },
    { d: 'M 680 226 L 740 226 L 740 250', tone: 'flow' },
    { d: 'M 680 380 L 740 380 L 740 340', tone: 'flow' },
    { d: 'M 795 270 L 795 420', tone: 'flow' },
    { d: 'M 680 456 L 740 456 L 740 430', tone: 'flow' },
    { d: 'M 795 470 L 795 560', tone: 'flow' },
    { d: 'M 795 240 L 795 196 L 880 196', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 152, w: 150, h: 92, kind: 'bld', label: '进站阀组', status: 'ok', hgt: 10 },
    { x: 80, y: 300, w: 150, h: 84, kind: 'bld', label: '过滤分离 A', status: 'ok', hgt: 10 },
    { x: 80, y: 396, w: 150, h: 84, kind: 'bld', label: '过滤分离 B', status: 'idle', hgt: 10 },
    { x: 300, y: 176, w: 170, h: 96, kind: 'bld', label: '计量撬 2 路', status: 'ok', hgt: 12 },
    { x: 300, y: 330, w: 170, h: 96, kind: 'bld', label: '调压撬 A', status: 'ok', hgt: 12 },
    { x: 540, y: 176, w: 140, h: 96, kind: 'bld', label: '加臭装置', status: 'ok', hgt: 10 },
    { x: 540, y: 330, w: 140, h: 96, kind: 'bld', label: '出站阀组', status: 'ok', hgt: 10 },
    { x: 740, y: 196, w: 110, h: 92, kind: 'tank', label: 'LNG 罐 1#', status: 'ok', hgt: 16 },
    { x: 740, y: 306, w: 110, h: 92, kind: 'tank', label: 'LNG 罐 2#', status: 'ok', hgt: 16 },
    { x: 740, y: 424, w: 110, h: 70, kind: 'bld', label: '空温气化器', status: 'ok', hgt: 10 },
    { x: 856, y: 148, w: 84, h: 96, kind: 'cab', label: '放散塔', status: 'ok', hgt: 24 },
    { x: 80, y: 520, w: 200, h: 86, kind: 'cab', label: '中控室 / 站控', status: 'ok', hgt: 12 },
    { x: 320, y: 520, w: 180, h: 86, kind: 'tank', label: '消防水池 800m³', status: 'ok', hgt: 4 },
    { x: 540, y: 520, w: 100, h: 86, kind: 'bld', label: '备件库', status: 'ok', hgt: 8 },
    { x: 60, y: 720, w: 200, h: 60, kind: 'gate', label: '进站 1.62MPa', status: 'ok', hgt: 6 },
    { x: 276, y: 720, w: 200, h: 60, kind: 'gate', label: '出站 0.40MPa', status: 'ok', hgt: 6 },
    { x: 492, y: 720, w: 200, h: 60, kind: 'gate', label: '流量 12.6 万m³/d', status: 'ok', hgt: 6 },
    { x: 708, y: 720, w: 212, h: 60, kind: 'gate', label: '加臭 18mg/m³', status: 'ok', hgt: 6 },
  ],
  nodes: [],
  hotspots: [
    {
      x: 795, y: 196, title: 'LNG 罐区 1#', kind: 'camera', status: 'ok', channel: 'CH-08 · 罐区防爆云台',
      rows: [['液位', '82.4 %'], ['罐压', '0.62 MPa'], ['罐壁温度', '-158 ℃'], ['可燃气体', '0 %LEL']],
    },
    {
      x: 385, y: 224, title: '计量撬 2 路', kind: 'camera', status: 'ok', channel: 'CH-05 · 计量撬近景',
      rows: [['工况流量', '12,600 m³/h'], ['标况流量', '11,842 Nm³/h'], ['差压', '18.6 kPa'], ['在线分析', 'CH₄ 96.2 %']],
    },
    {
      x: 385, y: 378, title: '调压撬 A', kind: 'camera', status: 'ok', channel: 'CH-06 · 调压撬出口',
      rows: [['进口', '1.58 MPa'], ['出口', '0.40 MPa'], ['指挥器', '自动'], ['切断阀', '未动作']],
    },
    {
      x: 898, y: 148, title: '放散塔', kind: 'camera', status: 'ok', channel: 'CH-11 · 放散塔全景',
      rows: [['放散高度', '18 m'], ['当前状态', '关闭'], ['上次动作', '11-28 试放散']],
    },
    {
      x: 60, y: 660, title: '周界 1# 摄像机', kind: 'camera', status: 'ok', channel: 'CH-15 · 东侧周界',
      rows: [['AI 识别', '人员闯入 / 烟火'], ['今日事件', '0 起'], ['录像', '30 天']],
    },
  ],
  texts: [
    { x: 60, y: 62, text: '城市门站工艺流程 · 过滤分离 / 计量 / 调压 / 加臭 / 储配气化', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '门站设计 30 万 m³/d · 有人值守', size: 10, tone: 'hint', anchor: 'end' },
    { x: 656, y: 128, text: 'LNG 储配区', size: 10, tone: 'hint' },
    { x: 60, y: 866, text: '进站 1.62MPa → 过滤分离 → 计量 12.6 万 m³/d → 调压 0.40MPa → 加臭 18mg/m³ → 出站中压环网', size: 10, tone: 'value' },
    { x: 60, y: 894, text: 'LNG 储罐 2×150m³（液位 82.4% / 76.8%）· 气化 8 万 m³/d · 周界摄像 12 路 · 可燃气体探测 24 点全部正常', size: 10, tone: 'hint' },
  ],
};

const CG_WORK: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 104 L 940 104 L 940 940 L 60 940 Z', tone: 'yard' },
    { d: 'M 268 300 L 620 300 L 620 500 L 268 500 Z', tone: 'pit', label: '作业面 A · 地铁穿越', labelAt: { x: 344, y: 324 } },
    { d: 'M 660 250 L 920 250 L 920 430 L 660 430 Z', tone: 'apron', label: '作业面 B · 道路开挖', labelAt: { x: 686, y: 276 } },
    { d: 'M 300 600 L 600 600 L 600 780 L 300 780 Z', tone: 'apron', label: '作业面 C · 立管改造', labelAt: { x: 392, y: 624 } },
    { d: 'M 660 600 L 920 600 L 920 780 L 660 780 Z', tone: 'yard', label: '材料堆放 / 机具', labelAt: { x: 686, y: 626 } },
  ],
  paths: [
    // 中压管线（贯穿三个作业面）
    { d: 'M 60 260 L 268 260 L 268 420 L 620 420 L 620 360 L 660 360', tone: 'flow' },
    { d: 'M 920 360 L 940 360 L 940 690 L 600 690', tone: 'flow' },
    // 围挡
    { d: 'M 250 282 L 638 282 L 638 518 L 250 518 Z', tone: 'align', dashed: true },
    { d: 'M 642 232 L 938 232 L 938 448 L 642 448 Z', tone: 'align', dashed: true },
    { d: 'M 282 582 L 618 582 L 618 758 L 282 758 Z', tone: 'align', dashed: true },
    // 施工便道
    { d: 'M 60 540 L 940 540', tone: 'road' },
  ],
  blocks: [
    { x: 80, y: 140, w: 164, h: 78, kind: 'bld', label: '施工项目部', status: 'ok', hgt: 10 },
    { x: 80, y: 260, w: 164, h: 54, kind: 'gate', label: '作业票签发 12 张', status: 'ok', hgt: 4 },
    { x: 300, y: 350, w: 96, h: 52, kind: 'cab', label: '挖掘机', status: 'warn', hgt: 8 },
    { x: 430, y: 356, w: 110, h: 60, kind: 'gate', label: '探坑 2.6m', status: 'warn', hgt: 4 },
    { x: 300, y: 440, w: 120, h: 46, kind: 'gate', label: '管线标志桩', status: 'ok', hgt: 4 },
    { x: 690, y: 300, w: 100, h: 50, kind: 'cab', label: '破碎锤', status: 'warn', hgt: 8 },
    { x: 812, y: 300, w: 96, h: 50, kind: 'gate', label: '围挡缺口', status: 'fault', hgt: 4 },
    { x: 690, y: 470, w: 220, h: 46, kind: 'gate', label: '占道许可 / 围挡 3 处', status: 'ok', hgt: 4 },
    { x: 80, y: 620, w: 164, h: 72, kind: 'bld', label: '临时用电箱', status: 'ok', hgt: 8 },
    { x: 80, y: 706, w: 164, h: 54, kind: 'gate', label: '旁站 8 人', status: 'ok', hgt: 4 },
    { x: 330, y: 650, w: 100, h: 50, kind: 'cab', label: '登高车', status: 'ok', hgt: 8 },
    { x: 452, y: 650, w: 110, h: 56, kind: 'gate', label: '立管 DN50', status: 'ok', hgt: 6 },
    { x: 700, y: 650, w: 100, h: 50, kind: 'tank', label: 'PE 管材', status: 'ok', hgt: 6 },
    { x: 820, y: 650, w: 90, h: 50, kind: 'bld', label: '发电机', status: 'ok', hgt: 6 },
    { x: 60, y: 782, w: 200, h: 60, kind: 'gate', label: '今日作业 12 项', status: 'ok', hgt: 6 },
    { x: 276, y: 782, w: 200, h: 60, kind: 'gate', label: '高风险 3 项', status: 'warn', hgt: 6 },
    { x: 492, y: 782, w: 200, h: 60, kind: 'gate', label: '监护在线 8 路', status: 'ok', hgt: 6 },
    { x: 708, y: 782, w: 212, h: 60, kind: 'gate', label: '违章 0 起', status: 'ok', hgt: 6 },
  ],
  nodes: [
    { x: 268, y: 420, label: 'DN300 中压 A', status: 'ok', r: 5 },
    { x: 620, y: 420, label: '阀门井 V-07', status: 'ok', r: 4 },
  ],
  hotspots: [
    {
      x: 700, y: 325, title: '作业面 B · 道路开挖', kind: 'work', status: 'warn', channel: 'CH-12 · 移动布控球 B',
      rows: [['作业票', 'JP-2026-0864'], ['施工方', '市政三公司'], ['距中压管', '8.6 m'], ['旁站', '1 人在位']],
      note: '围挡东侧缺口 1.8m 未封闭，已生成整改单 ZG-2026-0412，限 30 分钟内闭环',
    },
    {
      x: 310, y: 382, title: '作业面 A · 地铁穿越', kind: 'work', status: 'warn', channel: 'CH-13 · 移动布控球 A',
      rows: [['作业票', 'JP-2026-0871'], ['施工方', '中铁十四局'], ['距中压管', '3.2 m'], ['旁站', '2 人在位']],
      note: '一级监护作业，开挖深度 4.2m，管线已探明并人工开挖至管顶',
    },
    {
      x: 380, y: 676, title: '作业面 C · 立管改造', kind: 'work', status: 'ok', channel: 'CH-14 · 移动布控球 C',
      rows: [['作业票', 'JP-2026-0879'], ['施工方', '华燃安装'], ['影响用户', '86 户'], ['旁站', '1 人在位']],
    },
    {
      x: 244, y: 541, title: '施工便道卡口', kind: 'camera', status: 'ok', channel: 'CH-16 · 出入口卡口',
      rows: [['AI 识别', '未戴安全帽 / 车辆'], ['今日抓拍', '2 起'], ['已处理', '2 起']],
    },
  ],
  texts: [
    { x: 60, y: 62, text: '第三方施工监护 · 作业面 / 管线路由 / 旁站与许可', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '今日 12 项作业 · 一级监护 3 项', size: 10, tone: 'hint', anchor: 'end' },
    { x: 80, y: 528, text: '施工便道 · 车辆冲洗', size: 9, tone: 'hint' },
    { x: 80, y: 360, text: '管线走廊', size: 9, tone: 'hint' },
    { x: 60, y: 866, text: '今日作业 12 项（一级监护 3 / 二级 5 / 一般 4）· 作业票 12 张全部有效 · 旁站 8 人 · 移动布控球 6 台', size: 10, tone: 'value' },
    { x: 60, y: 894, text: 'AI 抓拍未戴安全帽 2 起、围挡缺口 1 处，均已生成整改单 · 连续 186 天无第三方破坏事故', size: 10, tone: 'hint' },
  ],
};

const CG_EMERGENCY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1244 L 40 1244 Z', tone: 'field' },
    { d: 'M 60 104 L 940 104 L 940 830 L 60 830 Z', tone: 'apron' },
    { d: 'M 60 856 L 940 856 L 940 1024 L 60 1024 Z', tone: 'yard' },
    { d: 'M 60 1050 L 470 1050 L 470 1200 L 60 1200 Z', tone: 'pit' },
    { d: 'M 492 1050 L 940 1050 L 940 1200 L 492 1200 Z', tone: 'green' },
  ],
  paths: [
    // 三条管线（西 / 中 / 东）
    { d: 'M 120 180 L 300 250 L 380 430 L 360 640 L 250 780', tone: 'track', label: '西环 DN400', labelAt: { x: 300, y: 234 } },
    { d: 'M 520 120 L 540 300 L 500 520 L 520 700 L 470 820', tone: 'flow' },
    { d: 'M 860 200 L 760 340 L 780 520 L 700 700 L 720 810', tone: 'track', label: '东环 DN500', labelAt: { x: 806, y: 372 } },
    // 30 / 50 公里影响圈
    { d: 'M 500 435 A 165 165 0 1 0 500 765 A 165 165 0 1 0 500 435', tone: 'track', dashed: true },
    { d: 'M 500 375 A 225 225 0 1 0 500 825 A 225 225 0 1 0 500 375', tone: 'track', dashed: true },
    // 疏散通道
    { d: 'M 500 610 L 260 610 L 260 780', tone: 'align', dashed: true },
    { d: 'M 500 610 L 760 610 L 760 780', tone: 'align', dashed: true },
    // 节点进度主线
    { d: 'M 100 950 L 900 950', tone: 'align' },
  ],
  blocks: [
    { x: 452, y: 566, w: 96, h: 60, kind: 'gate', label: '事故点', status: 'fault', hgt: 6 },
    { x: 96, y: 200, w: 120, h: 56, kind: 'bld', label: '应急库房', status: 'ok', hgt: 8 },
    { x: 800, y: 240, w: 120, h: 56, kind: 'bld', label: '消防中队', status: 'ok', hgt: 8 },
    { x: 100, y: 700, w: 120, h: 56, kind: 'bld', label: '抢修队', status: 'ok', hgt: 8 },
    { x: 790, y: 700, w: 120, h: 56, kind: 'bld', label: '市二医院', status: 'ok', hgt: 8 },
    { x: 60, y: 1076, w: 180, h: 92, kind: 'bld', label: '日报已生成', status: 'ok', hgt: 10 },
    { x: 268, y: 1076, w: 170, h: 92, kind: 'cab', label: '推送 7 人', status: 'ok', hgt: 8 },
    { x: 512, y: 1076, w: 190, h: 92, kind: 'cab', label: '已读 5 / 未读 2', status: 'warn', hgt: 8 },
    { x: 730, y: 1076, w: 190, h: 92, kind: 'cab', label: '回复 2 条', status: 'ok', hgt: 8 },
  ],
  nodes: [
    { x: 150, y: 950, label: '', status: 'ok', r: 5 },
    { x: 300, y: 950, label: '', status: 'ok', r: 5 },
    { x: 450, y: 950, label: '', status: 'ok', r: 5 },
    { x: 600, y: 950, label: '', status: 'ok', r: 5 },
    { x: 750, y: 950, label: '', status: 'ok', r: 5 },
    { x: 880, y: 950, label: '', status: 'idle', r: 5 },
  ],
  hotspots: [
    {
      x: 566, y: 606, title: '外管道泄漏 · 接警 JB20261208-669', kind: 'alarm', status: 'fault', channel: 'CH-21 · 事故点无人机回传',
      rows: [['事件分类', '中压管道泄漏'], ['接警时间', '15:16'], ['泄漏点', '高新路 × 建设路'], ['周边', '30m 内 0 户 / 50m 内 12 户']],
      note: '已关阀降压、设置警戒区 50m，疏散 12 户 34 人，无人员伤亡',
    },
  ],
  texts: [
    { x: 60, y: 62, text: '应急指挥 · 接警定位 / 影响范围 / 处置节点 / 资源调度', size: 11, tone: 'label' },
    { x: 940, y: 62, text: 'JB20261208-669 · 15:16 接警 · 处置中', size: 10, tone: 'hint', anchor: 'end' },
    { x: 690, y: 392, text: '50 公里影响圈', size: 9, tone: 'hint' },
    { x: 690, y: 452, text: '30 公里影响圈', size: 9, tone: 'hint' },
    { x: 150, y: 880, text: '处置节点进度', size: 11, tone: 'label' },
    { x: 150, y: 928, text: '接警确认 15:16', size: 9, tone: 'value', anchor: 'middle' },
    { x: 300, y: 928, text: '初报 15:24', size: 9, tone: 'value', anchor: 'middle' },
    { x: 450, y: 928, text: '首次应急会 15:41', size: 9, tone: 'value', anchor: 'middle' },
    { x: 600, y: 928, text: '续报 16:05', size: 9, tone: 'value', anchor: 'middle' },
    { x: 750, y: 928, text: '现场控制 16:28', size: 9, tone: 'value', anchor: 'middle' },
    { x: 880, y: 928, text: '终报 待', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 80, y: 1040, text: '数智员工 · 今日生产日报（18:00 自动生成并推送）', size: 11, tone: 'label' },
    { x: 940, y: 1036, text: '值班长 / 分管领导 / 调度中心 · 飞书 + 短信双通道', size: 9, tone: 'hint', anchor: 'end' },
    { x: 60, y: 1226, text: '处置时长 72 分钟 · 关阀 3 座 · 影响用户 2,860 户（已恢复 2,140 户）· 出动 4 车 18 人 · 舆情 0 条', size: 10, tone: 'value' },
  ],
};

// ---------- 林牧 geo（伊春 · 五营林业局）----------
const FORESTG_OVERVIEW: Scene = {
  geo: { center: [129.2415, 48.0955], style: 'satellite', z: 16, place: '伊春 · 五营林业局 场部与施业区' },
  vb: '0 0 2300 1550',
  head: { title: '林牧总览 · 施业区与场部', sub: '施业区 86 万亩 · 林班 214 个', kpi: '瞭望塔 4 座 · 养殖小区 3 处 · 火险 Ⅰ 级' },
  areas: [
    { d: 'M 369.3 430.5 L 2005.0 430.5 L 1975.3 1919.7 L 384.2 1897.4 Z', tone: 'forest', label: '五营林业局施业区 · 86 万亩', labelAt: { x: 466.0, y: 519.4 } },
    { d: 'M 518.0 386.0 L 1603.5 386.0 L 1573.8 -125.2 L 532.9 -114.1 Z', tone: 'yard', label: '林业局场部', labelAt: { x: 584.9, y: -58.5 } },
    { d: 'M -61.9 -147.4 L 317.3 -147.4 L 317.3 274.9 L -61.9 274.9 Z', tone: 'field' },
    { d: 'M 1358.2 -136.3 L 1804.3 -136.3 L 1804.3 113.8 L 1358.2 113.8 Z', tone: 'pasture' },
  ],
  blocks: [
    { x: 1149.9, y: 752.8, w: 250, h: 100, kind: 'bld', status: 'ok', hgt: 8 },
    { x: 998.5, y: -49.6, w: 80, h: 60, kind: 'bld', status: 'ok', hgt: 24 },
    { x: 596.9, y: 251.0, w: 110, h: 70, kind: 'platform', status: 'ok' },
  ],
  paths: [
    { d: 'M 919.5 463.8 L 845.2 675.0 L 726.2 1275.1 L 622.1 1830.8', tone: 'road', w: 1.3, label: '林区干线', labelAt: { x: 1023.6, y: 1108.4 } },
    { d: 'M 1930.7 463.8 L 1633.3 830.6 L 1410.2 1275.1 L 1127.7 1830.8', tone: 'route', w: 2.0, label: '鹤大高速', labelAt: { x: 1514.3, y: 1052.8 } },
  ],
  nodes: [
    { x: 637.0, y: 1319.5, label: '1# 瞭望塔', status: 'ok', r: 6 },
    { x: 1707.6, y: 1519.6, label: '2# 瞭望塔', status: 'ok', r: 6 },
  ],
  texts: [
    { x: 1216.9, y: 652.8, text: '养殖小区 3 处', size: 15.5, tone: 'label' },
    { x: -61.9, y: -180.7, text: '林下经济棚室区 128 栋', size: 15.5, tone: 'label' },
    { x: 1306.1, y: -180.7, text: '饲料基地 4,200 亩', size: 15.5, tone: 'label' },
    { x: 1038.5, y: -64.0, text: '林业局指挥中心', size: 15.5, tone: 'label' },
    { x: 607.2, y: 247.1, text: '苗圃 320 亩', size: 15.5, tone: 'label' },
  ],
  hotspots: [
    { x: 637, y: 1319.5, title: '1# 瞭望塔 · 火情瞭望', kind: 'camera', status: 'ok', channel: 'CAM-51 瞭望塔热成像', rows: [['监控半径', '12 km'], ['火险等级', '三级 · 较高'], ['今日烟点', '0'], ['值班', '2 人 · 在岗']], note: '西南林班可燃物载量偏高，已加密巡护频次至 2 h/次。' },
    { x: 584.9, y: -58.5, title: '林业局场部 · 指挥中心', kind: 'station', status: 'ok', rows: [['施业区', '86 万亩 · 12 个林班'], ['护林员', '38 人 · 在线 34 人'], ['扑火队', '2 支 · 42 人待命'], ['今日火警', '0 起']], note: '防火期 10/1–次年 5/31，场部 24 h 双人值守。' },
    { x: 1216.9, y: 652.8, title: '养殖小区 · 3 处', kind: 'station', status: 'warn', rows: [['存栏', '育肥牛 1,860 头'], ['今日出栏', '42 头'], ['饲料库存', '可用 11 天'], ['圈舍温度', '6# 舍 4 ℃ 偏低']], note: '6# 舍保温帘破损，已派维修组，限今日闭环。' }
  ],
};
const FORESTG_FIRE: Scene = {
  geo: { center: [129.241, 48.093], style: 'satellite', z: 16, place: '五营林业局 · 南部重点火险区' },
  vb: '0 0 1900 1200',
  head: { title: '火险监测 · 隔离带与扑火资源', sub: '火险 Ⅰ 级 · 热点 0 处 · 瞭望塔 2/2', kpi: '隔离带 32 km · 蓄水 2,000 m³' },
  areas: [
    { d: 'M 42.9 55.5 L 1864.5 55.5 L 1834.8 1244.6 L 57.8 1222.3 Z', tone: 'forest' },
    { d: 'M 132.1 188.8 L 660.0 188.8 L 674.9 677.8 L 147.0 677.8 Z', tone: 'forest' },
    { d: 'M 756.7 188.8 L 1284.6 188.8 L 1269.7 677.8 L 771.6 677.8 Z', tone: 'forest' },
    { d: 'M 1381.2 377.7 L 1797.6 377.7 L 1782.8 866.7 L 1396.1 866.7 Z', tone: 'forest' },
  ],
  blocks: [
    { x: 183.5, y: 151.6, w: 46, h: 30, kind: 'basin', status: 'ok' },
    { x: 540.2, y: 109.2, w: 76, h: 48, kind: 'bld', status: 'ok', hgt: 12 },
  ],
  paths: [
    { d: 'M 756.7 11.0 L 682.3 222.2 L 563.4 822.3 L 459.3 1377.9', tone: 'road', w: 1.7, label: '林区干线', labelAt: { x: 816.2, y: 655.6 } },
    { d: 'M 117.2 533.3 L 1842.2 533.3', tone: 'align', w: 2.4, label: '防火隔离带 32 km', labelAt: { x: 1277.2, y: 533.3 }, dashed: true },
    { d: 'M 370.0 1022.3 L 1455.6 1022.3', tone: 'align', w: 1.8, dashed: true },
    { d: 'M 459.3 222.2 L 533.6 466.6 L 608.0 533.3', tone: 'track', w: 1.7, label: '扑火通道', labelAt: { x: 533.6, y: 466.6 } },
  ],
  nodes: [
    { x: 474.1, y: 866.7, label: '1# 瞭望塔 · 在线', status: 'ok', r: 8 },
    { x: 1544.8, y: 1066.8, label: '2# 瞭望塔 · 在线', status: 'ok', r: 8 },
    { x: 1515.1, y: 199.9, label: '视频监控 · 山口', status: 'ok', r: 6 },
    { x: 1143.3, y: 888.9, label: '视频监控 · 林道', status: 'ok', r: 6 },
    { x: 444.4, y: 155.5, label: '进山检查站', status: 'ok', r: 6 },
    { x: 1648.9, y: 844.5, label: '可燃物 18 t/hm²', status: 'warn', r: 7 },
  ],
  texts: [
    { x: 295.7, y: 444.4, text: 'Ⅰ 级火险林班 · 18 t/hm²', size: 14.67, tone: 'label' },
    { x: 890.5, y: 822.3, text: 'Ⅱ 级火险林班 · 12 t/hm²', size: 14.67, tone: 'label' },
    { x: 1530.0, y: 622.2, text: 'Ⅲ 级火险林班 · 9 t/hm²', size: 14.67, tone: 'label' },
    { x: 206.5, y: 137.7, text: '蓄水池 2,000 m³', size: 13.33, tone: 'label' },
    { x: 533.6, y: 97.7, text: '扑火队驻地 24 人', size: 13.33, tone: 'label' },
  ],
  hotspots: [
    { x: 474.1, y: 866.7, title: '1# 瞭望塔 · 在线', kind: 'camera', status: 'ok', channel: 'CAM-31 1# 瞭望塔', rows: [['可视半径', '12 km'], ['烟点识别', '已开启']], note: '瞭望塔双光谱云台在线，烟点识别与热源告警可自动推送到指挥中心。' },
    { x: 444.4, y: 155.5, title: '进山检查站', kind: 'work', status: 'ok', rows: [['入山登记', '126 人'], ['火种收缴', '0 件']], note: '高火险期进山登记与火种检查执行到位，可调阅卡口过车记录。' },
    { x: 206.5, y: 137.7, title: '蓄水池 2,000 m³', kind: 'station', status: 'ok', rows: [['蓄水量', '1,860 m³'], ['取水点', '2 处']], note: '防火蓄水池水位正常，扑火取水半径覆盖南部重点林班。' },
    { x: 1648.9, y: 844.5, title: '可燃物 18 t/hm²', kind: 'alarm', status: 'warn', rows: [['载量', '18 t/hm²'], ['火险等级', 'Ⅰ 级']], note: '可燃物载量超阈值，建议在防火隔离带两侧开展计划烧除与清理。' }
  ],
};
const FORESTG_PATROL: Scene = {
  geo: { center: [129.242, 48.093], style: 'satellite', z: 16, place: '五营林业局 · 林长制巡护网格' },
  vb: '0 0 1800 1150',
  head: { title: '巡护管理 · 路线与打卡点', sub: '护林员 42 人 · 今日巡护 68 人次', kpi: '里程 214 km · 事件 3 起 · 已处置 2 起' },
  areas: [
    { d: 'M 44.9 63.8 L 1755.1 63.8 L 1717.9 1175.1 L 59.8 1152.9 Z', tone: 'forest' },
    { d: 'M 97.0 97.1 L 676.9 97.1 L 691.8 1119.5 L 111.9 1097.3 Z', tone: 'forest' },
    { d: 'M 736.4 97.1 L 1271.8 97.1 L 1256.9 1119.5 L 751.3 1097.3 Z', tone: 'forest' },
    { d: 'M 1331.2 97.1 L 1703.0 97.1 L 1688.1 1119.5 L 1346.1 1097.3 Z', tone: 'forest' },
  ],
  blocks: [
    { x: 409.1, y: 108.4, w: 30, h: 22, kind: 'gate', status: 'ok' },
  ],
  paths: [
    { d: 'M 632.3 -14.0 L 558.0 197.2 L 439.0 797.3 L 334.9 1352.9', tone: 'route', w: 2.4, label: '巡护主线 12.4 km', labelAt: { x: 676.9, y: 630.6 } },
    { d: 'M 230.8 241.6 L 349.8 597.2 L 320.0 997.3', tone: 'route', w: 1.8, label: '北山支线 6.2 km', labelAt: { x: 290.3, y: 486.1 } },
    { d: 'M 1420.5 241.6 L 1539.4 597.2 L 1494.8 997.3', tone: 'route', w: 1.8, label: '南岭支线 5.6 km', labelAt: { x: 1480.0, y: 486.1 } },
  ],
  nodes: [
    { x: 543.1, y: 263.8, label: '1# 打卡点', status: 'ok', r: 7 },
    { x: 766.2, y: 530.5, label: '2# 打卡点', status: 'ok', r: 7 },
    { x: 914.9, y: 908.4, label: '3# 打卡点', status: 'ok', r: 7 },
    { x: 1286.6, y: 952.8, label: '4# 打卡点', status: 'ok', r: 7 },
    { x: 498.5, y: 775.0, label: '疑似盗伐 · 已派单', status: 'fault', r: 7 },
    { x: 1227.2, y: 1019.5, label: '红外相机 · 狍', status: 'warn', r: 6 },
    { x: 1628.7, y: 730.6, label: '野生动物通道', status: 'ok', r: 6 },
  ],
  texts: [
    { x: 230.8, y: 286.1, text: '北山责任区 · 18 人', size: 14.06, tone: 'label' },
    { x: 870.3, y: 286.1, text: '西源责任区 · 14 人', size: 14.06, tone: 'label' },
    { x: 1435.3, y: 286.1, text: '南岭责任区 · 14 人', size: 14.06, tone: 'label' },
    { x: 364.7, y: 86.0, text: '进山卡口', size: 12.78, tone: 'label' },
  ],
  hotspots: [
    { x: 543.1, y: 263.8, title: '1# 打卡点', kind: 'work', status: 'ok', rows: [['今日打卡', '18 人'], ['完成率', '100%']], note: '护林员按巡护主线打卡，轨迹与责任区边界自动比对。' },
    { x: 498.5, y: 775, title: '疑似盗伐 · 已派单', kind: 'alarm', status: 'warn', rows: [['发现方式', '红外触发'], ['处置', '已派单']], note: '红外相机触发疑似盗伐，就近护林员已接单前往核查取证。' },
    { x: 1227.2, y: 1019.5, title: '红外相机 · 狍', kind: 'camera', status: 'ok', channel: 'CAM-44 红外相机', rows: [['触发', '野生动物'], ['电量', '76%']], note: '红外相机布设在兽道，可用于野生动物活动监测与盗猎预警。' }
  ],
};
const FORESTG_LIVESTOCK: Scene = {
  geo: { center: [129.2432, 48.0952], style: 'satellite', z: 17, place: '五营 · 林下养殖小区' },
  vb: '0 0 1500 1000',
  head: { title: '畜牧存栏 · 棚舍与草场', sub: '存栏 12,480 头 · 棚舍 10 栋', kpi: '草场 8,400 亩 · 检疫合格 100%' },
  areas: [
    { d: 'M -186.8 989.0 L 1225.9 989.0 L 1211.0 55.5 L -171.9 55.5 Z', tone: 'forest' },
    { d: 'M -142.2 300.0 L 170.1 300.0 L 170.1 677.8 L -142.2 677.8 Z', tone: 'pasture' },
  ],
  blocks: [
    { x: -25.4, y: 600.1, w: 34, h: 22, kind: 'basin', status: 'ok' },
    { x: 583.6, y: 541.4, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 715.9, y: 541.4, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 583.6, y: 513.6, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 715.9, y: 513.6, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 583.6, y: 485.8, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 715.9, y: 485.8, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 583.6, y: 458.0, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 715.9, y: 458.0, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 583.6, y: 430.3, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 715.9, y: 430.3, w: 92, h: 15, kind: 'bld', status: 'ok', hgt: 6 },
    { x: 930.8, y: 495.9, w: 40, h: 26, kind: 'bld', status: 'ok', hgt: 14 },
    { x: 886.7, y: 546.6, w: 24, h: 18, kind: 'gate', status: 'ok' },
    { x: 652.2, y: 409.0, w: 32, h: 22, kind: 'basin', status: 'warn' },
  ],
  paths: [
    { d: 'M 831.8 66.6 L 809.5 277.7 L 869.0 422.2 L 898.7 555.6', tone: 'road', w: 1.6 },
    { d: 'M -82.7 366.6 L 214.7 500.0 L 474.9 544.5 L 601.3 555.6', tone: 'track', w: 1.4 },
    { d: 'M 601.3 572.2 L 735.2 533.3 L 913.6 516.7', tone: 'track', w: 1.1 },
  ],
  nodes: [
    { x: -23.2, y: 455.5, label: '机井 2 眼 · 在线', status: 'ok', r: 6 },
  ],
  texts: [
    { x: -127.3, y: 280.0, text: '轮牧草场 8,400 亩', size: 12.22, tone: 'label' },
    { x: -8.4, y: 640.0, text: '青贮窖 6 座', size: 11.11, tone: 'hint' },
    { x: 612.5, y: 405.5, text: '育肥棚 10 栋 · 存栏 12,480 头', size: 12.22, tone: 'label' },
    { x: 950.8, y: 477.8, text: '饲料仓', size: 11.11, tone: 'hint' },
    { x: 898.7, y: 588.9, text: '检疫点', size: 11.11, tone: 'hint' },
    { x: 657.1, y: 388.9, text: '粪污处理池', size: 11.11, tone: 'hint' },
    { x: 757.5, y: 199.9, text: '进场道路 2.4 km', size: 11.11, tone: 'hint' },
  ],
  hotspots: [
    { x: 612.5, y: 405.5, title: '育肥棚 10 栋 · 存栏 12,480 头', kind: 'station', status: 'ok', rows: [['存栏', '12,480 头'], ['棚舍', '10 栋']], note: '育肥棚温湿度与环境监测接入，存栏与出栏计划按批次管理。' },
    { x: 898.7, y: 588.9, title: '检疫点', kind: 'station', status: 'ok', rows: [['今日检疫', '86 头'], ['异常', '0 头']], note: '入场与出场检疫记录上链，异常个体自动隔离并上报兽医站。' },
    { x: 657.1, y: 388.9, title: '粪污处理池', kind: 'station', status: 'ok', rows: [['液位', '68%'], ['日处理', '120 t']], note: '粪污资源化处理运行正常，沼液还田与消纳地块台账可追溯。' }
  ],
};
const FORESTG_ECOLOGY: Scene = {
  geo: { center: [129.2415, 48.0906], style: 'satellite', z: 16, place: '五营林业局 · 林种结构与碳汇样地' },
  vb: '0 0 1700 1080',
  head: { title: '生态分析 · 林种与碳汇样地', sub: '针叶林 46% · 混交林 38%', kpi: '固定样地 12 个 · 年固碳 4.2 万 t' },
  areas: [
    { d: 'M 54.4 95.5 L 604.6 95.5 L 619.5 1095.7 L 69.3 1073.4 Z', tone: 'forest' },
    { d: 'M 664.1 95.5 L 1140.0 95.5 L 1125.1 1095.7 L 679.0 1073.4 Z', tone: 'green' },
    { d: 'M 1214.3 95.5 L 1660.5 95.5 L 1645.6 1095.7 L 1229.2 1073.4 Z', tone: 'forest' },
    { d: 'M 307.2 673.4 L 783.1 673.4 L 768.2 1051.2 L 322.1 1029.0 Z', tone: 'pasture' },
  ],
  paths: [
    { d: 'M 619.5 -315.7 L 545.1 -104.6 L 426.2 495.5 L 322.1 1051.2', tone: 'road', w: 1.6, label: '林区干线', labelAt: { x: 649.2, y: 328.8 } },
    { d: 'M 1482.0 162.2 L 1526.6 584.5 L 1571.3 1029.0', tone: 'track', w: 1.4, label: '林道 4.6 km', labelAt: { x: 1511.8, y: 540.0 } },
  ],
  nodes: [
    { x: 366.7, y: 273.3, label: 'P-01 固定样地', status: 'ok', r: 6 },
    { x: 961.5, y: 295.5, label: 'P-02 固定样地', status: 'ok', r: 6 },
    { x: 470.8, y: 828.9, label: 'P-03 固定样地', status: 'ok', r: 6 },
    { x: 1377.9, y: 984.5, label: 'P-04 固定样地', status: 'ok', r: 6 },
    { x: 946.7, y: 940.1, label: '碳通量塔 42 m', status: 'warn', r: 7 },
    { x: 1571.3, y: 473.3, label: '水文站 · 离线', status: 'idle', r: 6 },
  ],
  texts: [
    { x: 203.1, y: 340.0, text: '针叶林 46% · 红松 / 云杉', size: 13.2, tone: 'label' },
    { x: 768.2, y: 340.0, text: '针阔混交林 38%', size: 13.2, tone: 'label' },
    { x: 1303.6, y: 340.0, text: '阔叶林 16% · 柞 / 桦', size: 13.2, tone: 'label' },
    { x: 381.6, y: 873.4, text: '退化林修复区 3,200 亩', size: 12.0, tone: 'label' },
  ],
  hotspots: [
    { x: 946.7, y: 940.1, title: '碳通量塔 42 m', kind: 'station', status: 'ok', rows: [['通量', '-2.6 μmol'], ['数据完整率', '98%']], note: '涡度相关系统连续观测林分碳通量，可输出月尺度碳汇核算。' },
    { x: 1571.3, y: 473.3, title: '水文站 · 离线', kind: 'alarm', status: 'fault', rows: [['在线状态', '离线 3 h'], ['处置', '已派单']], note: '水文站通信中断，已派员现场核查供电与遥测终端。' },
    { x: 366.7, y: 273.3, title: 'P-01 固定样地', kind: 'station', status: 'ok', rows: [['样地面积', '0.06 hm²'], ['复测周期', '5 年']], note: '固定样地每木检尺数据入库，支撑林分生长量与碳储量核算。' }
  ],
};

// ---------- 农业 geo（建三江 · 七星农场 育秧基地与粮食处理中心）----------
const AGRIG_OVERVIEW: Scene = {
  geo: { center: [132.574871, 47.231235], style: 'satellite', z: 17, place: '黑龙江建三江 · 七星农场 育秧基地与粮食处理中心' },
  vb: '0 0 2242 1446',
  head: { title: '农场总览 · 育秧基地与粮食处理中心', sub: '水田 12.6 万亩 · 育秧棚 46 栋', kpi: '格田 2,860 块 · 农机 128 台 · 渠系 68 km' },
  areas: [
    { d: 'M 640.8 346.9 L 905.6 487.8 L 825.8 637.9 L 561.0 497.0 Z', tone: 'field' },
    { d: 'M 663.7 550.0 L 937.4 695.6 L 843.5 872.2 L 569.8 726.6 Z', tone: 'field' },
    { d: 'M 422.0 725.4 L 642.7 842.7 L 591.0 939.8 L 370.3 822.5 Z', tone: 'field' },
    { d: 'M 933.4 434.1 L 1186.9 431.6 L 1186.9 617.9 L 1041.1 662.5 L 933.4 670.6 Z', tone: 'yard', label: '晒场 3.6 万 m² · 日烘干 500 t', labelAt: { x: 1276.0, y: 711.1 } },
    { d: 'M 1379.1 759.5 L 1897.5 775.7 L 1897.5 1310.3 L 1411.5 1326.5 Z', tone: 'field', label: '格田 东区 · 4,200 亩', labelAt: { x: 1622.1, y: 905.3 } },
    { d: 'M 390.9 111.5 L 1217.1 54.8 L 1249.5 354.5 L 410.4 403.1 Z', tone: 'field', label: '格田 北区 · 3,600 亩', labelAt: { x: 682.5, y: 95.3 } },
    { d: 'M 520.5 1213.1 L 1119.9 1164.5 L 1152.3 1375.1 L 552.9 1391.3 Z', tone: 'field' },
  ],
  blocks: [
    { x: 928.3, y: 430.4, w: 250, h: 30, kind: 'bus', status: 'ok' },
    { x: 902.6, y: 519.3, w: 34, h: 100, kind: 'bus', status: 'ok' },
    { x: 1095.1, y: 455.2, w: 46, h: 50, kind: 'bus', status: 'idle' },
    { x: 1142.6, y: 476.4, w: 32, h: 32, kind: 'tank', status: 'ok' },
    { x: 887.5, y: 693.1, w: 48, h: 36, kind: 'cab', status: 'ok' },
  ],
  paths: [
    { d: 'M 595.6 431.9 L 860.4 572.7', tone: 'track', w: 0.5335 },
    { d: 'M 583.4 454.9 L 848.2 595.7', tone: 'track', w: 0.5335 },
    { d: 'M 607.0 410.5 L 871.8 551.3', tone: 'track', w: 0.5335 },
    { d: 'M 594.8 433.5 L 859.6 574.3', tone: 'track', w: 0.5335 },
    { d: 'M 618.4 389.1 L 883.2 529.9', tone: 'track', w: 0.5335 },
    { d: 'M 606.2 412.1 L 871.0 552.9', tone: 'track', w: 0.5335 },
    { d: 'M 611.4 648.3 L 885.2 793.8', tone: 'track', w: 0.5335 },
    { d: 'M 599.2 671.2 L 873.0 816.7', tone: 'track', w: 0.5335 },
    { d: 'M 622.8 626.9 L 896.6 772.4', tone: 'track', w: 0.5335 },
    { d: 'M 610.6 649.8 L 884.4 795.3', tone: 'track', w: 0.5335 },
    { d: 'M 634.2 605.5 L 908.0 751.0', tone: 'track', w: 0.5335 },
    { d: 'M 622.0 628.4 L 895.8 773.9', tone: 'track', w: 0.5335 },
    { d: 'M 390.8 783.8 L 611.6 901.2', tone: 'track', w: 0.5335 },
    { d: 'M 378.6 806.8 L 599.4 924.2', tone: 'track', w: 0.5335 },
    { d: 'M 402.2 762.4 L 623.0 879.8', tone: 'track', w: 0.5335 },
    { d: 'M 390.0 785.4 L 610.8 902.8', tone: 'track', w: 0.5335 },
    { d: 'M 413.6 741.0 L 634.4 858.4', tone: 'track', w: 0.5335 },
    { d: 'M 401.4 764.0 L 622.2 881.4', tone: 'track', w: 0.5335 },
    { d: 'M 344.5 553.1 L 587.5 500.5 L 798.1 443.8 L 943.9 415.4 L 1154.5 391.1 L 1421.8 364.4', tone: 'road', w: 1.15, label: '场区主路', labelAt: { x: 1251.7, y: 380.6 } },
    { d: 'M 692.8 549.1 L 798.1 541.0 L 911.5 524.8 L 948.0 510.2', tone: 'road', w: 0.8 },
    { d: 'M 939.9 674.6 L 945.5 840.7 L 969.8 962.2', tone: 'track', w: 0.8, label: '田间道', labelAt: { x: 945.5, y: 816.4 } },
    { d: 'M 393.1 933.8 L 611.8 909.5 L 846.7 873.1 L 992.5 850.4', tone: 'track', w: 0.55, label: '排水干沟 5.2 km', labelAt: { x: 668.5, y: 893.3 } },
    { d: 'M 474.1 962.2 L 587.5 905.5 L 692.8 816.4', tone: 'track', w: 0.5 },
  ],
  nodes: [
    { x: 1178.8, y: 524.8, label: '气象站', status: 'ok', r: 6 },
    { x: 903.4, y: 510.2, label: '物联网网关', status: 'ok', r: 5 },
    { x: 1077.6, y: 646.3, label: '地磅 2 台', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 710.6, y: 374.9, text: '育秧基地 · 大棚 46 栋 · 供秧 3.2 万亩', size: 14.46, tone: 'label' },
    { x: 1276.0, y: 711.1, text: '晒场 3.6 万 m² · 日烘干 500 t', size: 15.26, tone: 'hint' },
    { x: 882.4, y: 569.3, text: '种子库', size: 14.46, tone: 'hint' },
    { x: 1622.1, y: 905.3, text: '格田 东区 · 4,200 亩', size: 15.26, tone: 'hint' },
    { x: 682.5, y: 95.3, text: '格田 北区 · 3,600 亩', size: 15.26, tone: 'hint' },
    { x: 911.5, y: 741.9, text: '提水泵站 · 3 台', size: 16.07, tone: 'label' },
    { x: 1077.6, y: 387.1, text: '水田 12.6 万亩 · 格田 2,860 块', size: 16.07, tone: 'hint' },
  ],
  hotspots: [
    { x: 710.6, y: 374.9, title: '育秧基地 · 46 栋大棚', kind: 'camera', status: 'ok', channel: 'CAM-14 育秧棚区', rows: [['大棚', '46 栋 · 在用 44 栋'], ['棚温', '24.6 ℃'], ['基质湿度', '62%'], ['可供秧', '3.2 万亩']], note: '北区 3 栋棚膜透光率低于 70%，列入换膜计划。' },
    { x: 1276.0, y: 711.1, title: '晒场 · 烘干中心', kind: 'station', status: 'ok', rows: [['晒场面积', '3.6 万 m²'], ['烘干能力', '500 t/d'], ['今日入库', '386 t · 水分 15.2%'], ['粮仓', '8 座 · 在用 6 座']], note: '烘干塔 2# 排粮温度偏高 3℃，已下调热风温度。' },
    { x: 887.5, y: 693.0, title: '提水泵站 · 3 台', kind: 'camera', status: 'warn', channel: 'CAM-22 渠首泵站', rows: [['水泵', '3 台 · 运行 2 台'], ['提水流量', '1.8 m³/s'], ['干渠水位', '1.24 m · 偏低'], ['灌溉面积', '12.6 万亩']], note: '干渠水位低于设计 0.15 m，已压减东区轮灌 2 组。' }
  ],
};
const AGRIG_ENV: Scene = {
  geo: { center: [132.580644, 47.22954], style: 'satellite', z: 17, place: '七星农场 · 稻田环境监测样区' },
  vb: '0 0 1357 875',
  head: { title: '环境监测 · 稻田墒情与气象', sub: '墒情站 5 处 · 气象站 1 处', kpi: '土壤含水 32% · 适宜 · 虫情 0 级' },
  areas: [
    { d: 'M 378.2 63.7 L 1094.3 139.0 L 1076.0 313.1 L 359.9 237.8 Z', tone: 'field' },
    { d: 'M 378.2 225.7 L 1094.3 301.0 L 1076.0 475.1 L 359.9 399.8 Z', tone: 'field' },
    { d: 'M 378.2 387.7 L 1094.3 463.0 L 1076.0 637.1 L 359.9 561.8 Z', tone: 'field' },
    { d: 'M 394.4 565.9 L 1110.5 641.2 L 1092.2 815.3 L 376.1 740.0 Z', tone: 'field' },
  ],
  blocks: [
    { x: 914.7, y: 54.8, w: 46, h: 34, kind: 'cab', status: 'ok' },
  ],
  paths: [
    { d: 'M 516.5 75.0 L 532.7 447.6 L 565.1 771.6', tone: 'track', w: 0.7, label: '排水支沟', labelAt: { x: 519.7, y: 544.8 } },
    { d: 'M 629.9 91.2 L 1099.7 75.0', tone: 'track', w: 0.6 },
    { d: 'M 241.1 820.2 L 629.9 771.6 L 1115.9 739.2', tone: 'road', w: 0.9, label: '田间主路', labelAt: { x: 856.7, y: 752.2 } },
  ],
  nodes: [
    { x: 629.9, y: 131.7, label: '1# 墒情站', status: 'ok', r: 6 },
    { x: 1018.7, y: 196.5, label: '2# 墒情站', status: 'ok', r: 6 },
    { x: 646.1, y: 447.6, label: '3# 墒情站', status: 'ok', r: 6 },
    { x: 1067.3, y: 544.8, label: '4# 墒情站', status: 'ok', r: 6 },
    { x: 743.3, y: 771.6, label: '5# 墒情站', status: 'ok', r: 6 },
    { x: 824.3, y: 272.6, label: '虫情测报灯', status: 'ok', r: 5 },
    { x: 872.9, y: 755.4, label: '水质采样点 · 总氮 1.2', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 727.1, y: 107.4, text: '示范格田 A · 1,860 亩', size: 10.69, tone: 'label' },
    { x: 727.1, y: 285.6, text: '示范格田 B · 1,740 亩', size: 10.69, tone: 'label' },
    { x: 727.1, y: 455.7, text: '示范格田 C · 1,680 亩', size: 10.69, tone: 'label' },
    { x: 743.3, y: 633.9, text: '示范格田 D · 1,420 亩', size: 10.69, tone: 'label' },
    { x: 937.7, y: 19.9, text: '田间气象站', size: 9.72, tone: 'label' },
    { x: 743.3, y: 45.8, text: '土壤墒情 5 站 · 10/20/40 cm 三层', size: 9.72, tone: 'hint' },
    { x: 727.1, y: 836.4, text: '空气温 24.6℃ · 湿度 78% · 日照 8.2 h', size: 8.75, tone: 'hint' },
  ],
  hotspots: [
    { x: 629.9, y: 131.7, title: '1# 墒情站', kind: 'station', status: 'ok', rows: [['土壤含水率', '24.6%'], ['埋深', '20 cm']], note: '墒情站按 10/20/40cm 三层监测，含水率低于阈值自动提示灌溉。' },
    { x: 824.3, y: 272.6, title: '虫情测报灯', kind: 'station', status: 'warn', rows: [['今日诱虫', '386 头'], ['优势种', '二化螟']], note: '诱虫量较昨日上升，建议结合积温模型研判防治窗口。' },
    { x: 743.3, y: 771.6, title: '5# 墒情站', kind: 'station', status: 'ok', rows: [['土壤含水率', '19.2%'], ['埋深', '40 cm']], note: '深层含水率偏低，需关注该地块灌溉排程与渠首供水匹配。' }
  ],
};
const AGRIG_IRRIGATION: Scene = {
  geo: { center: [132.584072, 47.229684], style: 'satellite', z: 17, place: '七星农场 · 干渠—支渠—斗渠灌溉系统' },
  vb: '0 0 1557 1005',
  head: { title: '灌溉调度 · 干渠与分水闸', sub: '干渠 8.6 km · 支渠 3.2 km', kpi: '轮灌 6 组 · 供水 3.2 万 m³ · 系数 0.68' },
  areas: [
    { d: 'M 362.6 230.2 L 591.3 254.2 L 578.8 373.6 L 350.1 349.6 Z', tone: 'field' },
    { d: 'M 767.6 230.2 L 996.3 254.2 L 983.8 373.6 L 755.1 349.6 Z', tone: 'field' },
    { d: 'M 362.6 457.0 L 591.3 481.0 L 578.8 600.4 L 350.1 576.4 Z', tone: 'field' },
    { d: 'M 767.6 457.0 L 996.3 481.0 L 983.8 600.4 L 755.1 576.4 Z', tone: 'field' },
    { d: 'M 362.6 683.8 L 591.3 707.8 L 578.8 827.2 L 350.1 803.2 Z', tone: 'field' },
    { d: 'M 767.6 683.8 L 996.3 707.8 L 983.8 827.2 L 755.1 803.2 Z', tone: 'field' },
  ],
  blocks: [
    { x: 758.2, y: 55.1, w: 60, h: 40, kind: 'cab', status: 'ok' },
    { x: 785.7, y: 145.1, w: 44, h: 22, kind: 'gate', status: 'ok' },
  ],
  paths: [
    { d: 'M 802.8 107.5 L 814.1 431.5 L 823.9 787.9 L 827.1 949.9', tone: 'flow', w: 1.9, label: '干渠 8.6 km', labelAt: { x: 807.7, y: 625.9 } },
    { d: 'M 373.5 204.7 L 802.8 196.6', tone: 'flow', w: 1.1, label: '支渠 3.2 km', labelAt: { x: 584.1, y: 182.0 } },
    { d: 'M 859.5 237.1 L 1102.5 230.6', tone: 'flow', w: 1.0 },
    { d: 'M 414.0 212.8 L 418.9 852.7', tone: 'flow', w: 0.7, label: '斗渠', labelAt: { x: 389.7, y: 658.3 } },
    { d: 'M 972.9 224.1 L 976.1 852.7', tone: 'flow', w: 0.7 },
    { d: 'M 341.1 901.3 L 810.9 878.6 L 1215.9 852.7', tone: 'track', w: 0.6, label: '退水沟', labelAt: { x: 1037.7, y: 865.6 } },
  ],
  nodes: [
    { x: 584.1, y: 201.4, label: '1# 分水闸', status: 'ok', r: 5 },
    { x: 972.9, y: 227.3, label: '2# 分水闸', status: 'ok', r: 5 },
    { x: 418.9, y: 431.5, label: '3# 分水闸', status: 'ok', r: 5 },
    { x: 810.9, y: 528.7, label: '水位站 · 1.42 m', status: 'ok', r: 5 },
    { x: 820.6, y: 836.5, label: '量水堰 · 1.86 m³/s', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 179.1, y: 301.9, text: '格田 1#–6# · 1.08 万亩', size: 12.28, tone: 'label' },
    { x: 788.2, y: 23.2, text: '渠首泵站 · 4 台 630 kW', size: 11.17, tone: 'label' },
    { x: 567.9, y: 933.7, text: '渠系水利用系数 0.68 · 轮灌 6 组 · 今日供水 3.2 万 m³', size: 10.05, tone: 'hint' },
  ],
  hotspots: [
    { x: 584.1, y: 201.4, title: '1# 分水闸', kind: 'valve', status: 'ok', rows: [['开度', '45%'], ['过流', '1.62 m³/s']], note: '分水闸按渠系配水计划远程调节，开度与量水堰数据联动校核。' },
    { x: 820.6, y: 836.5, title: '量水堰 · 1.86 m³/s', kind: 'station', status: 'ok', rows: [['流量', '1.86 m³/s'], ['计量误差', '1.2%']], note: '量水堰为渠系水量结算依据，可导出分时段用水台账。' },
    { x: 810.9, y: 528.7, title: '水位站 · 1.42 m', kind: 'station', status: 'ok', rows: [['水位', '1.42 m'], ['警戒', '2.10 m']], note: '干渠水位低于警戒值，运行平稳，可结合闸门调度预判渠末供水。' }
  ],
};
const AGRIG_MACHINE: Scene = {
  geo: { center: [132.575822, 47.229347], style: 'satellite', z: 17, place: '七星农场 · 农机库区与作业调度' },
  vb: '0 0 1592 1027',
  head: { title: '农机作业 · 库区与调度', sub: '农机 128 台 · 在线 118 台', kpi: '今日作业 1.2 万亩 · 冬检 96 台' },
  areas: [
    { d: 'M 982.3 307.8 L 1452.1 320.7 L 1452.1 745.2 L 1001.7 745.2 Z', tone: 'field', label: '秋翻地块 · 2,600 亩', labelAt: { x: 1241.5, y: 437.4 } },
    { d: 'M 123.7 793.8 L 723.1 745.2 L 755.5 955.8 L 156.1 972.0 Z', tone: 'field' },
  ],
  blocks: [
    { x: 505.8, y: 100.0, w: 34, h: 100, kind: 'bus', status: 'ok' },
    { x: 541.4, y: 55.1, w: 60, h: 36, kind: 'bus', status: 'ok' },
    { x: 535.7, y: 192.0, w: 120, h: 70, kind: 'platform', status: 'ok' },
    { x: 551.3, y: 284.6, w: 24, h: 24, kind: 'tank', status: 'warn' },
    { x: 745.7, y: 57.1, w: 32, h: 32, kind: 'tank', status: 'ok' },
  ],
  paths: [
    { d: 'M 1014.7 405.0 L 1273.9 437.4 L 1468.3 405.0', tone: 'route', w: 1.3, label: '翻耕作业 1#', labelAt: { x: 1241.5, y: 366.1 }, dashed: true },
    { d: 'M 1030.9 599.4 L 1273.9 631.8 L 1419.7 605.9', tone: 'route', w: 1.3, label: '秸秆还田 2#', labelAt: { x: 1257.7, y: 673.9 }, dashed: true },
    { d: 'M 1047.1 777.6 L 1273.9 803.5 L 1403.5 780.8', tone: 'route', w: 1.2, dashed: true },
    { d: 'M 543.0 259.4 L 548.7 372.8 L 579.5 437.6', tone: 'road', w: 0.9, label: '出场道路', labelAt: { x: 548.7, y: 340.4 } },
  ],
  nodes: [
    { x: 1111.9, y: 417.9, label: '收割机 03 · 作业', status: 'ok', r: 6 },
    { x: 1338.7, y: 456.8, label: '拖拉机 11 · 作业', status: 'ok', r: 6 },
    { x: 1209.1, y: 641.5, label: '抛撒机 05 · 作业', status: 'ok', r: 6 },
    { x: 1435.9, y: 793.8, label: '深松机 08 · 待派', status: 'idle', r: 6 },
    { x: 1047.1, y: 810.0, label: '故障车 02 · 返场', status: 'fault', r: 6 },
  ],
  texts: [
    { x: 483.9, y: 243.2, text: '农机库 86 台位', size: 10.27, tone: 'label' },
    { x: 571.4, y: 48.8, text: '维修车间', size: 10.27, tone: 'hint' },
    { x: 632.9, y: 324.2, text: '停机坪 · 冬检 96 台', size: 10.27, tone: 'label' },
    { x: 563.3, y: 325.8, text: '加油罐 2×20 t', size: 10.27, tone: 'hint' },
    { x: 1241.5, y: 437.4, text: '秋翻地块 · 2,600 亩', size: 10.84, tone: 'hint' },
    { x: 1047.1, y: 907.2, text: '在线 118/128 · 今日作业 1.2 万亩 · 故障 2 台', size: 10.27, tone: 'hint' },
  ],
  hotspots: [
    { x: 1111.9, y: 417.9, title: '收割机 03 · 作业', kind: 'work', status: 'ok', rows: [['作业亩数', '186 亩'], ['速度', '5.2 km/h']], note: '收割机按规划路径作业，割台损失率与亩产实时回传。' },
    { x: 1435.9, y: 793.8, title: '深松机 08 · 待派', kind: 'work', status: 'warn', rows: [['状态', '待派单'], ['等待', '2.5 h']], note: '深松机闲置待派，建议按地块作业优先级补派任务。' },
    { x: 1047.1, y: 810, title: '故障车 02 · 返场', kind: 'alarm', status: 'warn', rows: [['故障码', 'P0217'], ['处置', '返场维修']], note: '故障车已脱线返场，需同步调整该地块作业计划避免误农时。' }
  ],
};
const AGRIG_YIELD: Scene = {
  geo: { center: [132.580475, 47.229775], style: 'satellite', z: 17, place: '七星农场 · 格田单产与仓储' },
  vb: '0 0 1438 928',
  head: { title: '产量分析 · 格田单产与仓储', sub: '平均单产 615 kg/亩 · 总产 7.7 万 t', kpi: '优质稻 68% · 测产样点 12 个' },
  areas: [
    { d: 'M 574.2 185.0 L 803.0 209.0 L 792.0 313.4 L 563.2 289.4 Z', tone: 'field', label: 'A-1 · 652 kg/亩', labelAt: { x: 683.1, y: 210.3 } },
    { d: 'M 979.2 185.0 L 1208.0 209.0 L 1197.0 313.4 L 968.2 289.4 Z', tone: 'field', label: 'A-2 · 638 kg/亩', labelAt: { x: 1088.1, y: 210.3 } },
    { d: 'M 574.2 371.3 L 803.0 395.3 L 792.0 499.7 L 563.2 475.7 Z', tone: 'field', label: 'B-1 · 574 kg/亩', labelAt: { x: 683.1, y: 396.6 } },
    { d: 'M 979.2 371.3 L 1208.0 395.3 L 1197.0 499.7 L 968.2 475.7 Z', tone: 'field', label: 'B-2 · 621 kg/亩', labelAt: { x: 1088.1, y: 396.6 } },
    { d: 'M 574.2 557.6 L 803.0 581.6 L 792.0 686.0 L 563.2 662.0 Z', tone: 'field', label: 'C-1 · 536 kg/亩', labelAt: { x: 683.1, y: 582.9 } },
    { d: 'M 979.2 557.6 L 1208.0 581.6 L 1197.0 686.0 L 968.2 662.0 Z', tone: 'field', label: 'C-2 · 566 kg/亩', labelAt: { x: 1088.1, y: 582.9 } },
  ],
  blocks: [
    { x: 316.9, y: 55.2, w: 32, h: 32, kind: 'tank', status: 'ok' },
    { x: 171.7, y: 104.1, w: 120, h: 80, kind: 'platform', status: 'ok' },
  ],
  paths: [
    { d: 'M 585.9 184.4 L 1169.1 173.0', tone: 'track', w: 0.6, label: '田埂道', labelAt: { x: 585.9, y: 184.4 } },
    { d: 'M 569.7 370.7 L 1169.1 357.7', tone: 'track', w: 0.5 },
    { d: 'M 569.7 557.0 L 1169.1 545.6', tone: 'track', w: 0.5 },
    { d: 'M 1169.1 176.3 L 1266.3 710.9 L 974.7 872.9', tone: 'road', w: 0.9, label: '运粮道 3.4 km', labelAt: { x: 1250.1, y: 629.9 } },
  ],
  nodes: [
    { x: 666.9, y: 241.1, label: 'S-01 测产样点', status: 'ok', r: 5 },
    { x: 1071.9, y: 267.0, label: 'S-02 测产样点', status: 'ok', r: 5 },
    { x: 699.3, y: 448.4, label: 'S-03 测产样点', status: 'ok', r: 5 },
    { x: 1104.3, y: 633.1, label: 'S-04 测产样点', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 683.1, y: 210.3, text: 'A-1 · 652 kg/亩', size: 9.8, tone: 'hint' },
    { x: 1088.1, y: 210.3, text: 'A-2 · 638 kg/亩', size: 9.8, tone: 'hint' },
    { x: 683.1, y: 396.6, text: 'B-1 · 574 kg/亩', size: 9.8, tone: 'hint' },
    { x: 1088.1, y: 396.6, text: 'B-2 · 621 kg/亩', size: 9.8, tone: 'hint' },
    { x: 683.1, y: 582.9, text: 'C-1 · 536 kg/亩', size: 9.8, tone: 'hint' },
    { x: 1088.1, y: 582.9, text: 'C-2 · 566 kg/亩', size: 9.8, tone: 'hint' },
    { x: 332.9, y: 46.9, text: '粮仓 3.2 万 t', size: 9.28, tone: 'hint' },
    { x: 231.7, y: 101.9, text: '晒场 / 地磅', size: 9.28, tone: 'hint' },
    { x: 796.5, y: 808.1, text: '平均单产 615 kg/亩 · 总产 7.7 万 t · 优质稻 68%', size: 9.28, tone: 'hint' },
  ],
  hotspots: [
    { x: 666.9, y: 241.1, title: 'S-01 测产样点', kind: 'station', status: 'ok', rows: [['理论亩产', '612 kg/亩'], ['含水量', '16.8%']], note: '样点实割实测数据用于校核遥感估产模型，误差控制在 3% 以内。' },
    { x: 699.3, y: 448.4, title: 'S-03 测产样点', kind: 'station', status: 'ok', rows: [['理论亩产', '598 kg/亩'], ['含水量', '17.2%']], note: '样点长势与周边地块一致，可作为该管理区产量基准点。' },
    { x: 1104.3, y: 633.1, title: 'S-04 测产样点', kind: 'station', status: 'warn', rows: [['理论亩产', '546 kg/亩'], ['同比', '-6.4%']], note: '该样点单产同比下降，建议核查播期、施肥与病害发生情况。' }
  ],
};

// ---------- 矿山 geo（平朔安太堡露天矿）----------
const MINEG_OVERVIEW: Scene = {
  geo: { center: [112.405858, 39.517462], style: 'satellite', z: 16, place: '山西朔州 · 平朔安太堡露天矿 主采坑' },
  vb: '0 0 3072 1982',
  head: { title: '矿区总览 · 主采坑与内排土场', sub: '矿田 40.23 km² · 年产 2,200 万 t', kpi: '坑深 210 m · 台阶 12 级 · 在籍设备 68 台' },
  areas: [
    { d: 'M 393.6 526.7 L 909.5 195.1 L 1388.6 55.0 L 1867.6 84.5 L 2309.8 195.1 L 2604.6 453.0 L 2733.6 895.2 L 2604.6 1337.4 L 2236.1 1632.2 L 1867.6 1853.3 L 1499.1 1927.0 L 1130.6 1890.2 L 762.1 1669.1 L 504.2 1300.6 L 338.4 895.2 Z', tone: 'pit' },
    { d: 'M 541.0 563.6 L 983.2 711.0 L 1075.4 1521.7 L 762.1 1927.0 L 430.5 1853.3 L 349.4 1190.0 Z', tone: 'yard', label: '内排土场 · 已排 1.9 亿 m³', labelAt: { x: 791.6, y: 1602.7 } },
    { d: 'M 1572.8 1042.6 L 2051.9 987.3 L 2236.1 1263.7 L 2015.0 1521.7 L 1609.7 1466.4 Z', tone: 'pit', label: '坑底 · 4# 煤底板 +930 m', labelAt: { x: 1860.3, y: 1392.7 } },
  ],
  paths: [
    { d: 'M 393.6 526.7 L 909.5 195.1 L 1388.6 55.0 L 1867.6 84.5 L 2309.8 195.1 L 2604.6 453.0', tone: 'road', w: 1.5, label: '北帮运输干线', labelAt: { x: 1388.6, y: 55.0 } },
    { d: 'M 2604.6 453.0 L 2733.6 895.2 L 2604.6 1337.4 L 2236.1 1632.2', tone: 'road', w: 1.3, label: '东帮端帮坡道', labelAt: { x: 2752.0, y: 1042.6 } },
    { d: 'M 1572.8 1042.6 L 1572.8 1558.5 L 1499.1 1927.0', tone: 'track', w: 0.9, label: '内排道路', labelAt: { x: 1543.4, y: 1831.2 } },
  ],
  nodes: [
    { x: 909.5, y: 711.0, label: '电铲 03 · 剥离', status: 'ok', r: 6 },
    { x: 2033.5, y: 1153.2, label: '电铲 07 · 采煤', status: 'ok', r: 6 },
    { x: 2199.3, y: 1558.5, label: '卡车 12 · 重载', status: 'warn', r: 6 },
  ],
  texts: [
    { x: 791.6, y: 1602.7, text: '内排土场 · 已排 1.9 亿 m³', size: 24.96, tone: 'hint' },
    { x: 1860.3, y: 1392.7, text: '坑底 · 4# 煤底板 +930 m', size: 24.96, tone: 'hint' },
    { x: 1418.1, y: 379.3, text: '北帮 · 剥离台阶 12 级', size: 21.12, tone: 'label' },
    { x: 1830.8, y: 1971.2, text: '南帮', size: 21.12, tone: 'hint' },
  ],
  hotspots: [
    { x: 909.5, y: 711.0, title: '电铲 03 · 剥离作业', kind: 'camera', status: 'ok', channel: 'CAM-61 北帮 3# 电铲', rows: [['设备', 'WK-35 电铲'], ['台效', '1,120 m³/班'], ['作业台阶', '1,050 m 水平'], ['配车', '4 台 · 在途 3 台']], note: '北帮 1,050 m 台阶边坡位移 2.1 mm/d，低于预警值 5 mm/d。' },
    { x: 2033.5, y: 1153.2, title: '电铲 07 · 采煤作业', kind: 'camera', status: 'ok', channel: 'CAM-64 坑底采煤面', rows: [['设备', 'WK-20 电铲'], ['台效', '860 t/班'], ['煤质热值', '4,720 kcal/kg'], ['当日产量', '2.8 万 t']], note: '4# 煤底板夹矸偏厚，已调整分层开采顺序。' },
    { x: 1388.6, y: 118.0, title: '北帮运输干线', kind: 'alarm', status: 'warn', rows: [['干线长度', '3.2 km · 双车道'], ['在途卡车', '18 台 · 重载 11 台'], ['平均运距', '2.6 km'], ['超速告警', '2 起 · 今日']], note: 'K1+200 处路面洒水结冰，已限速 20 km/h 并撒布防滑料。' }
  ],
};

const MINEG_STRIP: Scene = {
  geo: { center: [112.409077, 39.519451], style: 'satellite', z: 17, place: '安太堡露天矿 · 北帮采剥工作面' },
  vb: '0 0 1473 950',
  head: { title: '采剥作业 · 北帮工作面', sub: '在籍电铲 9 台 · 钻机 3 台', kpi: '日剥离 12.6 万 m³ · 日采煤 6.1 万 t' },
  paths: [
    { d: 'M 165.3 128.6 L 607.5 276.0 L 1086.6 371.9', tone: 'align', w: 0.9 },
    { d: 'M 128.5 268.7 L 570.7 416.1 L 1049.7 511.9', tone: 'align', w: 0.9 },
    { d: 'M 91.6 416.1 L 533.8 563.5 L 1012.9 659.3', tone: 'align', w: 0.9 },
    { d: 'M 128.5 747.7 L 644.4 880.4 L 1197.1 895.1', tone: 'road', w: 1.4, label: '坑内运煤道路', labelAt: { x: 659.1, y: 769.8 } },
    { d: 'M 1197.1 895.1 L 1366.6 674.0 L 1381.4 416.1 L 1270.8 202.3', tone: 'road', w: 1.2, label: '端帮坡道', labelAt: { x: 1300.3, y: 401.3 } },
    { d: 'M 408.5 172.9 L 740.2 261.3 L 777.0 416.1 L 445.4 320.3 L 408.5 172.9', tone: 'route', w: 1.0, dashed: true },
  ],
  nodes: [
    { x: 445.4, y: 202.3, label: '电铲 05 · 剥离', status: 'ok', r: 6 },
    { x: 836.0, y: 305.5, label: '电铲 06 · 剥离', status: 'ok', r: 6 },
    { x: 998.1, y: 718.2, label: '单斗 02 · 装车', status: 'warn', r: 6 },
    { x: 718.1, y: 54.9, label: '钻机 01 · 穿孔', status: 'idle', r: 6 },
  ],
  texts: [
    { x: 467.5, y: -18.8, text: '剥离台阶 +1,470 m', size: 12.0, tone: 'label' },
    { x: 592.8, y: 475.0, text: '爆破区 · 警戒 200 m', size: 12.0, tone: 'value' },
    { x: 570.7, y: 1072.0, text: '采煤台阶 · 4# 煤', size: 12.0, tone: 'label' },
  ],
  hotspots: [
    { x: 445.4, y: 202.3, title: '电铲 05 · 剥离', kind: 'station', status: 'ok', rows: [['台效', '1,860 m³/班'], ['状态', '作业中']], note: '电铲 05 在东部剥离台阶作业，铲斗循环与卡车供给匹配良好。' },
    { x: 836, y: 305.5, title: '电铲 06 · 剥离', kind: 'station', status: 'warn', rows: [['台效', '1,420 m³/班'], ['等待', '偏高']], note: '电铲 06 等车时间偏长，建议调整卡车调度或临时降台。' },
    { x: 998.1, y: 718.2, title: '单斗 02 · 装车', kind: 'station', status: 'ok', rows: [['装载', '220 t/斗'], ['车次', '36 车/班']], note: '单斗在破碎站受料口装车，可核对车型与额定载重防止超载。' }
  ],
};

const MINEG_HAUL: Scene = {
  geo: { center: [112.410278, 39.516798], style: 'satellite', z: 16, place: '安太堡露天矿 · 坑内运输与排土' },
  vb: '0 0 2044 1319',
  head: { title: '运输调度 · 坑内路网与排土', sub: '在籍卡车 42 台 · 在线 37 台', kpi: '台班 18 车次 · 平均运距 3.4 km' },
  areas: [
    { d: 'M 406.6 1005.9 L 716.1 924.8 L 863.5 1116.4 L 657.2 1249.1 L 428.7 1153.3 Z', tone: 'yard', label: '内排土场 · 卸点 D2', labelAt: { x: 598.2, y: 1263.8 } },
  ],
  paths: [
    { d: 'M 679.3 858.5 L 1121.5 755.3 L 1453.1 582.1 L 1637.4 335.2 L 1600.5 139.9', tone: 'road', w: 1.6, label: '重车出坑干线', labelAt: { x: 1305.7, y: 681.6 } },
    { d: 'M 1600.5 139.9 L 1342.6 55.1 L 996.2 84.6 L 723.5 298.3', tone: 'route', w: 1.2, label: '空车回坑线', labelAt: { x: 1121.5, y: 47.8 } },
    { d: 'M 1453.1 582.1 L 1541.6 784.8 L 1475.2 976.4', tone: 'track', w: 1.1, label: '端帮折返坡道', labelAt: { x: 1571.0, y: 799.5 } },
    { d: 'M 782.4 932.2 L 649.8 1116.4 L 554.0 1263.8', tone: 'road', w: 1.1, label: '排土场道路', labelAt: { x: 612.9, y: 1145.9 } },
  ],
  nodes: [
    { x: 1453.1, y: 582.1, label: '交叉口 J1', status: 'ok', r: 5 },
    { x: 1600.5, y: 139.9, label: '交叉口 J2 · 出坑', status: 'ok', r: 5 },
    { x: 782.4, y: 932.2, label: '交叉口 J3', status: 'warn', r: 5 },
    { x: 1180.4, y: 803.2, label: '卡车 07 · 重载 220 t', status: 'ok', r: 6 },
    { x: 1195.2, y: 62.5, label: '卡车 15 · 空载', status: 'ok', r: 6 },
    { x: 1497.3, y: 932.2, label: '卡车 03 · 重载', status: 'ok', r: 6 },
    { x: 568.7, y: 1234.3, label: '卸点 D2', status: 'warn', r: 6 },
  ],
  texts: [
    { x: 598.2, y: 1263.8, text: '内排土场 · 卸点 D2', size: 14.05, tone: 'hint' },
  ],
  hotspots: [
    { x: 1180.4, y: 803.2, title: '卡车 07 · 重载 220 t', kind: 'station', status: 'ok', rows: [['载重', '220 t'], ['车速', '18 km/h']], note: '重载卡车按运输主干道行驶，超速与偏航自动告警。' },
    { x: 1453.1, y: 582.1, title: '交叉口 J1', kind: 'station', status: 'warn', rows: [['小时车流', '62 车'], ['冲突', '3 次']], note: 'J1 交叉口车流密集且出现会车冲突，建议优化信号与行车组织。' },
    { x: 1600.5, y: 139.9, title: '交叉口 J2 · 出坑', kind: 'station', status: 'ok', rows: [['小时车流', '48 车'], ['排队', '1.2 min']], note: '出坑口通行顺畅，可承接剥离台阶增量运输。' }
  ],
};

const MINEG_PLANT: Scene = {
  geo: { center: [112.353511, 39.462875], style: 'satellite', z: 17, place: '安太堡选煤厂 · 储煤场与装车站' },
  vb: '0 0 930 600',
  head: { title: '选煤生产 · 储煤场与装车站', sub: '入洗能力 2,000 万 t/a · 精煤产率 78%', kpi: '仓容 10 万 t · 装车 5,000 t/h' },
  blocks: [
    { x: 216.4, y: 100.3, w: 110, h: 58, kind: 'cab', status: 'ok' },
    { x: 279.3, y: 224.7, w: 106, h: 60, kind: 'cab', status: 'ok' },
    { x: 416.9, y: 138.9, w: 52, h: 62, kind: 'cab', status: 'ok' },
    { x: 455.7, y: 175.3, w: 26, h: 26, kind: 'tank', status: 'ok' },
    { x: 490.9, y: 221.6, w: 22, h: 22, kind: 'tank', status: 'ok' },
    { x: 490.1, y: 459.7, w: 90, h: 40, kind: 'platform', status: 'ok' },
  ],
  paths: [
    { d: 'M 271.4 129.3 L 372.8 169.9 L 442.9 169.9', tone: 'flow', w: 1.2, label: '输煤栈桥', labelAt: { x: 358.1, y: 151.4 } },
    { d: 'M 332.3 254.7 L 409.7 221.5 L 442.9 181.0', tone: 'flow', w: 1.0 },
    { d: 'M 535.1 479.7 L 686.3 369.0 L 852.3 258.4', tone: 'road', w: 1.4, label: '铁路装车线', labelAt: { x: 726.9, y: 341.4 } },
    { d: 'M 77.8 221.5 L 188.4 169.9 L 271.4 129.3', tone: 'road', w: 1.2, label: '原煤入场道路', labelAt: { x: 92.5, y: 251.0 } },
  ],
  nodes: [
    { x: 498.2, y: 276.8, label: '浓缩池', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 271.4, y: 48.2, text: '1# 储煤棚 · 5 万 t', size: 10.5, tone: 'label' },
    { x: 332.3, y: 332.2, text: '2# 储煤棚 · 5 万 t', size: 10.5, tone: 'label' },
    { x: 442.9, y: 110.9, text: '主厂房 · 重介分选', size: 10.5, tone: 'label' },
    { x: 535.1, y: 538.7, text: '快速装车站 · 5,000 t/h', size: 10.5, tone: 'label' },
  ],
  hotspots: [
    { x: 442.9, y: 110.9, title: '主厂房 · 重介分选', kind: 'station', status: 'ok', rows: [['入洗量', '1,850 t/h'], ['精煤产率', '68%']], note: '重介分选密度闭环控制，精煤灰分稳定在 9.8% 以内。' },
    { x: 498.2, y: 276.8, title: '浓缩池', kind: 'station', status: 'warn', rows: [['底流浓度', '38%'], ['溢流水浊度', '偏高']], note: '浓缩池溢流水浊度偏高，建议加大絮凝剂投加并核查耙架扭矩。' },
    { x: 535.1, y: 538.7, title: '快速装车站 · 5,000 t/h', kind: 'station', status: 'ok', rows: [['装车能力', '5,000 t/h'], ['今日装车', '4 列']], note: '快速装车站按列车计划定量装车，偏载检测与超载联锁正常。' }
  ],
};

const MINEG_SAFETY: Scene = {
  geo: { center: [112.406631, 39.520114], style: 'satellite', z: 16, place: '安太堡露天矿 · 边坡与排土场安全监测' },
  vb: '0 0 2112 1363',
  head: { title: '安全监测 · 边坡与排土场', sub: 'GNSS 点 18 处 · 雷达 2 台', kpi: '位移 12 mm/d · 无预警 · 粉尘 0.36 mg/m³' },
  areas: [
    { d: 'M 127.4 806.8 L 459.0 725.7 L 591.7 1050.0 L 363.2 1307.9 L 105.3 1138.4 Z', tone: 'yard', label: '内排土场 · 位移监测区', labelAt: { x: 326.4, y: 1212.1 } },
  ],
  paths: [
    { d: 'M 326.4 202.4 L 842.3 55.0 L 1321.3 84.5 L 1763.5 202.4', tone: 'align', w: 1.0, label: '北帮监测断面', labelAt: { x: 621.2, y: 55.0 } },
  ],
  nodes: [
    { x: 363.2, y: 217.2, label: 'GNSS-S1', status: 'ok', r: 5 },
    { x: 694.9, y: 106.6, label: 'GNSS-S2', status: 'ok', r: 5 },
    { x: 1026.5, y: 55.0, label: 'GNSS-S3', status: 'ok', r: 5 },
    { x: 1358.2, y: 99.2, label: 'GNSS-S4', status: 'ok', r: 5 },
    { x: 1689.8, y: 209.8, label: 'GNSS-S5', status: 'ok', r: 5 },
    { x: 1940.4, y: 408.8, label: '边坡雷达站 R1', status: 'warn', r: 6 },
    { x: 363.2, y: 954.2, label: '排土场雷达 R2', status: 'ok', r: 5 },
    { x: 518.0, y: 1212.1, label: '截排水沟监测 D1', status: 'idle', r: 5 },
    { x: 363.2, y: 696.2, label: '粉尘监测 TSP 01', status: 'ok', r: 5 },
    { x: 1247.6, y: 696.2, label: '噪声监测 N1', status: 'ok', r: 5 },
    { x: 2006.7, y: 806.8, label: '应急集合点', status: 'fault', r: 6 },
  ],
  texts: [
    { x: 886.5, y: 386.7, text: '北帮 · 累计位移 12.4 mm/d', size: 15.84, tone: 'value' },
    { x: 326.4, y: 1212.1, text: '内排土场 · 位移监测区', size: 15.84, tone: 'hint' },
  ],
  hotspots: [
    { x: 1940.4, y: 408.8, title: '边坡雷达站 R1', kind: 'station', status: 'ok', rows: [['监测范围', '1.2 km²'], ['位移速率', '0.8 mm/h']], note: '边坡雷达连续监测东帮，位移速率在阈值内，雨季加密观测频次。' },
    { x: 363.2, y: 954.2, title: '排土场雷达 R2', kind: 'station', status: 'warn', rows: [['位移速率', '3.6 mm/h'], ['阈值', '3.0 mm/h']], note: '排土场位移速率超阈值，已限制下部作业并安排现场复核。' },
    { x: 2006.7, y: 806.8, title: '应急集合点', kind: 'work', status: 'ok', rows: [['可容纳', '300 人'], ['演练', '本季 2 次']], note: '应急集合点位于稳定区，撤离路线与广播联动已演练验证。' }
  ],
};


/* ---------- 智慧医疗 · 互联网医院（院区 / 线上链路 / 门诊住院 / AI 影像 / 慢病随访） ---------- */

/** 院区总览：门诊 / 急诊 / 医技 / 住院 / 互联网医院 / 后勤，七个可点击热点 */
const MED_CAMPUS: Scene = {
  vb: '0 0 1000 620',
  areas: [
    { d: 'M 620 470 L 940 470 L 940 600 L 620 600 Z', tone: 'yard', label: 'P1 地下停车场', labelAt: { x: 636, y: 588 } },
    { d: 'M 40 480 L 500 480 L 500 600 L 40 600 Z', tone: 'yard', label: '院前广场', labelAt: { x: 56, y: 592 } },
  ],
  blocks: [
    { x: 60, y: 72, w: 170, h: 92, kind: 'bld', hgt: 18, label: '急诊中心' },
    { x: 270, y: 58, w: 300, h: 112, kind: 'bld', hgt: 26, label: '门诊楼' },
    { x: 640, y: 68, w: 210, h: 100, kind: 'bld', hgt: 22, label: '医技楼' },
    { x: 60, y: 214, w: 150, h: 112, kind: 'bld', hgt: 30, label: '住院 1 号楼' },
    { x: 232, y: 214, w: 150, h: 112, kind: 'bld', hgt: 28, label: '住院 2 号楼' },
    { x: 410, y: 214, w: 140, h: 100, kind: 'bld', hgt: 16, label: '手术麻醉' },
    { x: 600, y: 214, w: 170, h: 92, kind: 'bld', hgt: 14, label: '互联网医院' },
    { x: 800, y: 214, w: 140, h: 92, kind: 'bld', hgt: 12, label: '药学部' },
    { x: 60, y: 362, w: 180, h: 80, kind: 'bld', hgt: 14, label: '行政科教' },
    { x: 262, y: 362, w: 160, h: 80, kind: 'bld', hgt: 12, label: '健康管理' },
    { x: 452, y: 362, w: 130, h: 70, kind: 'bld', hgt: 10, label: '后勤保障' },
    { x: 650, y: 362, w: 150, h: 72, kind: 'bld', hgt: 10, label: '发热门诊' },
    { x: 556, y: 526, w: 76, h: 36, kind: 'gate', label: '院区主入口', status: 'ok' },
  ],
  paths: [
    { d: 'M 30 192 L 970 192', tone: 'road', w: 2.4 },
    { d: 'M 30 344 L 970 344', tone: 'road', w: 2.4 },
    { d: 'M 588 40 L 588 512', tone: 'road', w: 2.0 },
    { d: 'M 588 528 L 588 596', tone: 'road', w: 2.0 },
  ],
  texts: [
    { x: 34, y: 186, text: '院区北环路', size: 9, tone: 'hint' },
    { x: 34, y: 338, text: '院区南环路', size: 9, tone: 'hint' },
  ],
  hotspots: [
    { x: 420, y: 118, title: '门诊大厅', kind: 'station', status: 'warn', rows: [['今日门诊', '8,642 人次'], ['候诊峰值', '186 人'], ['开诊科室', '42 个'], ['平均等候', '23 分钟']], note: '上午 9:30 进入就诊高峰，呼吸内科、儿科候诊超 40 分钟，已启动弹性加号与二级分诊。' },
    { x: 145, y: 118, title: '急诊中心', kind: 'station', status: 'ok', rows: [['在诊', '68 人'], ['抢救室', '12 / 12 满'], ['120 出车', '6 车 · 待命 2'], ['五大中心', '胸痛 / 卒中 / 创伤']], note: '胸痛中心今日接诊 9 例，D-to-B 平均 52 分钟，达标。' },
    { x: 745, y: 118, title: '影像中心', kind: 'camera', status: 'ok', rows: [['今日检查', '1,286 例'], ['AI 初筛', '1,204 例'], ['待人工复核', '32 例'], ['平均出报告', '26 分钟']], note: '胸部 CT 肺结节 AI 初筛 1,204 例，检出可疑结节 96 例，敏感度 96.8%。' },
    { x: 270, y: 270, title: '住院部', kind: 'station', status: 'ok', rows: [['开放床位', '1,860 张'], ['床位使用率', '92.4%'], ['今日出院', '96 人'], ['平均住院日', '6.8 天']], note: '床位使用率 92.4%，加床 12 张集中在心血管内科与神经内科。' },
    { x: 685, y: 260, title: '互联网医院', kind: 'station', status: 'ok', rows: [['在线问诊', '2,860 单 / 日'], ['在岗医生', '128 人'], ['处方流转', '412 张'], ['平均响应', '3.2 分钟']], note: '在线复诊占比 71%，慢病续方 412 张全部通过药师审方，0 例退回。' },
    { x: 480, y: 264, title: '手术麻醉中心', kind: 'work', status: 'warn', rows: [['今日手术', '68 台'], ['择期', '52 台'], ['急诊', '16 台'], ['接台间隔', '38 分钟']], note: '3 号手术间接台间隔 38 分钟，高于 30 分钟标准，手术室调度已介入。' },
    { x: 594, y: 544, title: '院区主入口', kind: 'station', status: 'ok', rows: [['今日入院', '412 人'], ['探视登记', '1,286 人'], ['车辆进出', '2,140 辆']], note: '入口闸机与预约数据打通，扫码通行率 86%。' },
  ],
};

/** 互联网医院线上链路：患者端 → 平台 → 医生 / 药师 / 配送 / 医保 / 监管 */
const MED_NET: Scene = {
  vb: '0 0 1000 620',
  areas: [
    { d: 'M 290 150 L 646 150 L 646 372 L 290 372 Z', tone: 'green' },
  ],
  blocks: [
    { x: 60, y: 196, w: 178, h: 132, kind: 'bld', hgt: 9, label: '患者端 · 小程序 / H5' },
    { x: 320, y: 176, w: 300, h: 168, kind: 'bld', hgt: 13, label: '互联网医院平台' },
    { x: 724, y: 96, w: 196, h: 92, kind: 'bld', hgt: 10, label: '医生工作站' },
    { x: 724, y: 214, w: 196, h: 92, kind: 'bld', hgt: 10, label: '药师审方' },
    { x: 724, y: 332, w: 196, h: 92, kind: 'bld', hgt: 10, label: '药品配送' },
    { x: 96, y: 420, w: 180, h: 84, kind: 'bld', hgt: 8, label: '医保结算' },
    { x: 320, y: 448, w: 190, h: 84, kind: 'bld', hgt: 8, label: '监管上报' },
    { x: 560, y: 448, w: 170, h: 84, kind: 'bld', hgt: 8, label: '运营数据中心' },
  ],
  paths: [
    { d: 'M 238 262 L 320 262', tone: 'flow', w: 2.2 },
    { d: 'M 620 214 L 724 142', tone: 'flow', w: 2.2 },
    { d: 'M 620 260 L 724 260', tone: 'flow', w: 2.2 },
    { d: 'M 620 306 L 724 378', tone: 'flow', w: 2.2 },
    { d: 'M 470 344 L 470 448', tone: 'flow', w: 1.8, dashed: true },
    { d: 'M 380 344 L 276 420', tone: 'flow', w: 1.8, dashed: true },
    { d: 'M 540 344 L 645 448', tone: 'flow', w: 1.8, dashed: true },
  ],
  texts: [
    { x: 650, y: 262, text: '实名 · 医保授权', size: 8, tone: 'hint' },
    { x: 626, y: 250, text: '', size: 8, tone: 'hint' },
  ],
  hotspots: [
    { x: 148, y: 262, title: '患者端入口', kind: 'station', status: 'ok', rows: [['今日活跃', '18,624 人'], ['小程序占比', '78%'], ['首次使用', '2,146 人'], ['授权成功率', '99.2%']], note: '患者端支持微信小程序与 H5 双通道，实名认证与医保电子凭证授权一次完成。' },
    { x: 470, y: 260, title: '互联网医院平台', kind: 'station', status: 'ok', rows: [['在线问诊', '2,860 单 / 日'], ['复诊占比', '71%'], ['处方流转', '412 张'], ['平台可用性', '99.98%']], note: '平台双活部署，问诊链路 P95 响应 1.8 秒；处方全部经药师审方后流转。' },
    { x: 806, y: 142, title: '医生工作站', kind: 'work', status: 'ok', rows: [['在岗医生', '128 人'], ['平均接诊', '3.2 分钟'], ['今日排班', '46 个科室'], ['多点执业', '32 人']], note: '在线复诊与线下门诊号源同池管理，医生一端处理图文、视频与处方。' },
    { x: 806, y: 260, title: '药师审方中心', kind: 'station', status: 'warn', rows: [['今日审方', '412 张'], ['拦截', '6 张'], ['平均耗时', '11 秒'], ['审方药师', '12 人']], note: '6 张处方因配伍禁忌与超说明书剂量被拦截，均已退回医生修改。' },
    { x: 806, y: 378, title: '药品配送中心', kind: 'station', status: 'ok', rows: [['今日发药', '386 单'], ['同城即日达', '92%'], ['冷链药品', '18 单'], ['签收成功率', '98.6%']], note: '冷链药品全程温控，超温自动报警并触发换药重配。' },
  ],
};

/** 报告质控：检查完成 → 报告签发 → 修订 / 撤回 → 质控进队 → 复核留痕 → 归档上报 */
const MED_REPORT: Scene = {
  vb: '0 0 1000 620',
  head: { title: '报告质控闭环', sub: '签发 → 修订 / 撤回 → 质控进队 → 复核留痕 → 归档上报', kpi: '待处理 1 条 · 修订率 50% · 撤回率 0%' },
  areas: [
    { d: 'M 360 110 L 690 110 L 690 380 L 360 380 Z', tone: 'green' },
    { d: 'M 40 150 L 320 150 L 320 560 L 40 560 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 70, y: 180, w: 220, h: 120, kind: 'bld', hgt: 12, label: '报告签发' },
    { x: 400, y: 150, w: 250, h: 170, kind: 'bld', hgt: 18, label: '质控中心' },
    { x: 730, y: 130, w: 210, h: 120, kind: 'bld', hgt: 11, label: '复核闭环' },
    { x: 730, y: 320, w: 210, h: 120, kind: 'bld', hgt: 11, label: '归档上报' },
    { x: 90, y: 380, w: 210, h: 110, kind: 'bld', hgt: 9, label: '患者查验' },
  ],
  paths: [
    { d: 'M 290 240 L 400 240', tone: 'flow', w: 3 },
    { d: 'M 525 150 L 730 190', tone: 'flow', w: 2.6 },
    { d: 'M 525 320 L 730 380', tone: 'flow', w: 2.6 },
    { d: 'M 300 300 L 300 380', tone: 'flow', w: 2, dashed: true },
    { d: 'M 650 320 L 730 380', tone: 'flow', w: 1.8, dashed: true },
  ],
  nodes: [
    { x: 400, y: 240, status: 'ok' },
    { x: 525, y: 240, status: 'warn' },
  ],
  texts: [
    { x: 180, y: 330, text: '现行 …007-03 · 第 3 版', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 525, y: 345, text: '≥2 次修订 / 30 min 撤回', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 835, y: 270, text: '写说明 · 留痕', size: 9, tone: 'hint', anchor: 'middle' },
  ],
  hotspots: [
    {
      x: 180, y: 240, title: '报告签发 · 医生工作台', kind: 'work', status: 'ok',
      rows: [['今日签发', '3 份'], ['待签发', '1 份'], ['今日修订', '2 次'], ['平均签发时长', '42 分钟']],
      note: '签发即生成报告号与摘要，患者端与大屏同时可见；修订不改报告号，只升版本（-01/-02/-03）。',
    },
    {
      x: 525, y: 235, title: '报告质控中心', kind: 'station', status: 'warn',
      rows: [['待处理条目', '1 条'], ['已闭环', '0 条'], ['修订率', '50%（1/2 份）'], ['撤回率', '0%（0/2 份）']],
      note: '入队规则：同一报告累计 ≥2 次修订，或签发后 30 分钟内撤回。条目关闭须写 ≥6 字处理说明。',
    },
    {
      x: 835, y: 190, title: '复核闭环 · 病案质控科', kind: 'station', status: 'ok',
      rows: [['本周复核', '6 条'], ['高优先级', '2 条'], ['平均复核时长', '3.4 小时'], ['纳入科内讲评', '1 条']],
      note: '复核人调阅原始测量记录后判定结论是否成立；处理说明留痕，患者端看到的是最终版报告。',
    },
    {
      x: 835, y: 380, title: '归档 · 监管上报', kind: 'station', status: 'ok',
      rows: [['已归档报告', '2 份'], ['已上报', '2 份'], ['上报差异', '0'], ['上报失败', '0']],
      note: '只上报现行版本；被替代版本与已撤回版本留档但不入监管口径。',
    },
    {
      x: 195, y: 435, title: '患者端 · 报告查验', kind: 'station', status: 'ok',
      rows: [['今日查验', '6 次'], ['摘要一致', '6 次'], ['旧版提示', '0 次'], ['作废提示', '0 次']],
      note: '扫码比对报告号 + 摘要：现行版通过，旧版提示已被替代，撤回件直接提示作废原因。',
    },
  ],
};

/** 门诊住院：大厅 / 诊区 / 采血检验 / 超声内镜 / 日间手术 / 住院病区 / 药房 */
const MED_CLINIC: Scene = {
  vb: '0 0 1000 620',
  areas: [
    { d: 'M 672 62 L 960 62 L 960 450 L 672 450 Z', tone: 'yard' },
  ],
  blocks: [
    { x: 60, y: 96, w: 210, h: 150, kind: 'bld', hgt: 14, label: '门诊大厅' },
    { x: 300, y: 88, w: 170, h: 106, kind: 'bld', hgt: 16, label: '诊区 A · 内科' },
    { x: 300, y: 214, w: 170, h: 106, kind: 'bld', hgt: 16, label: '诊区 B · 外科' },
    { x: 492, y: 88, w: 160, h: 106, kind: 'bld', hgt: 12, label: '采血 / 检验' },
    { x: 492, y: 214, w: 160, h: 106, kind: 'bld', hgt: 12, label: '超声 / 内镜' },
    { x: 60, y: 268, w: 210, h: 96, kind: 'bld', hgt: 10, label: '门诊药房' },
    { x: 300, y: 342, w: 352, h: 96, kind: 'bld', hgt: 12, label: '日间手术中心' },
    { x: 700, y: 80, w: 120, h: 90, kind: 'bld', hgt: 18, label: '病区 A' },
    { x: 840, y: 80, w: 100, h: 90, kind: 'bld', hgt: 18, label: '病区 B' },
    { x: 700, y: 190, w: 120, h: 90, kind: 'bld', hgt: 18, label: '病区 C' },
    { x: 840, y: 190, w: 100, h: 90, kind: 'bld', hgt: 18, label: '病区 D' },
    { x: 700, y: 300, w: 240, h: 80, kind: 'bld', hgt: 14, },
  ],
  paths: [
    { d: 'M 44 240 L 660 240', tone: 'flow', w: 2.0 },
  ],
  texts: [
    { x: 320, y: 196, text: '门诊主通道', size: 8, tone: 'hint' },
  ],
  hotspots: [
    { x: 165, y: 170, title: '门诊大厅', kind: 'station', status: 'warn', rows: [['今日挂号', '8,642'], ['现场挂号占比', '24%'], ['自助机使用率', '71%'], ['平均排队', '9 分钟']], note: '自助机与手机端分流后，人工窗口排队从 18 分钟降至 9 分钟。' },
    { x: 385, y: 141, title: '诊区 A · 内科', kind: 'work', status: 'warn', rows: [['候诊人数', '86'], ['开诊医生', '28'], ['平均候诊', '32 分钟'], ['叫号过号率', '6.2%']], note: '呼吸内科候诊 41 人，候诊 46 分钟，已加开 2 个诊室。' },
    { x: 572, y: 141, title: '采血 / 检验', kind: 'station', status: 'ok', rows: [['今日采血', '1,860 人次'], ['标本周转', 'TAT 68 分钟'], ['危急值', '9 例 · 已通知'], ['自助取单', '96%']], note: '生化 TAT 68 分钟，优于 90 分钟标准；9 例危急值全部 10 分钟内闭环。' },
    { x: 476, y: 390, title: '日间手术中心', kind: 'work', status: 'ok', rows: [['今日手术', '32 台'], ['取消率', '3.1%'], ['平均留观', '4.2 小时'], ['随访完成', '96%']], note: '日间手术 32 台，取消 1 台（血压未达标），术后 24 小时随访全部完成。' },
    { x: 820, y: 340, title: '护士站 · 住院办理', kind: 'station', status: 'warn', rows: [['开放床位', '1,860'], ['使用率', '92.4%'], ['加床', '12 张'], ['今日入院', '112 人']], note: '心血管内科满床，加床 8 张；护理单元人力已按 1:0.4 配置。' },
    { x: 165, y: 316, title: '门诊药房', kind: 'station', status: 'ok', rows: [['今日处方', '6,842 张'], ['智慧发药机', '4 台'], ['平均取药', '8 分钟'], ['差错率', '0.02%']], note: '智慧发药机自动核对条码，处方差错率 0.02%，低于 0.1% 控制线。' },
  ],
};

/** AI 影像中心：登记 / CT / MR / DR / PACS / AI 推理 / 阅片 / 报告 / 质控 */
const MED_AI: Scene = {
  vb: '0 0 1000 620',
  areas: [
    { d: 'M 588 96 L 962 96 L 962 470 L 588 470 Z', tone: 'green' },
  ],
  blocks: [
    { x: 60, y: 108, w: 150, h: 96, kind: 'bld', hgt: 12, label: '影像登记' },
    { x: 236, y: 96, w: 150, h: 112, kind: 'bld', hgt: 16, label: 'CT 室' },
    { x: 236, y: 236, w: 150, h: 112, kind: 'bld', hgt: 16, label: 'MR 室' },
    { x: 410, y: 96, w: 140, h: 104, kind: 'bld', hgt: 14, label: 'DR / 乳腺' },
    { x: 410, y: 228, w: 140, h: 104, kind: 'bld', hgt: 14, label: '超声 / 心电' },
    { x: 604, y: 112, w: 150, h: 96, kind: 'bld', hgt: 10, label: 'PACS' },
    { x: 604, y: 242, w: 150, h: 96, kind: 'bld', hgt: 10, label: 'AI 推理集群' },
    { x: 782, y: 112, w: 164, h: 120, kind: 'bld', hgt: 14, label: '影像阅片室' },
    { x: 782, y: 262, w: 164, h: 100, kind: 'bld', hgt: 12, label: '报告中心' },
    { x: 604, y: 366, w: 150, h: 84, kind: 'bld', hgt: 8, label: '影像质控' },
    { x: 782, y: 386, w: 164, h: 84, kind: 'bld', hgt: 8, label: '远程会诊' },
    { x: 236, y: 380, w: 314, h: 90, kind: 'bld', hgt: 10, label: '导管室 / 介入手术' },
  ],
  paths: [
    { d: 'M 210 156 L 236 156', tone: 'flow', w: 1.8 },
    { d: 'M 386 152 L 410 152', tone: 'flow', w: 1.8 },
    { d: 'M 386 292 L 410 292', tone: 'flow', w: 1.8 },
    { d: 'M 550 190 L 604 160', tone: 'flow', w: 2.0 },
    { d: 'M 754 160 L 782 168', tone: 'flow', w: 2.0 },
    { d: 'M 754 290 L 782 300', tone: 'flow', w: 2.0 },
  ],
  texts: [],
  hotspots: [
    { x: 311, y: 152, title: 'CT 室', kind: 'work', status: 'warn', rows: [['今日检查', '486 例'], ['平均扫描', '11 分钟'], ['预约等待', '2.1 天'], ['设备利用率', '94%']], note: 'CT 排队 2.1 天，2 号机 14:20—16:00 维护，已把 12 例平扫调整到 1 号机。' },
    { x: 679, y: 290, title: 'AI 推理集群', kind: 'station', status: 'ok', rows: [['今日推理', '1,286 例'], ['模型', '肺结节 / 骨折 / 冠脉'], ['平均耗时', '6.4 秒'], ['GPU 利用率', '68%']], note: '肺结节模型敏感度 96.8%、特异度 91.2%，全部结果标注“辅助诊断，需医生复核”。' },
    { x: 864, y: 172, title: '影像阅片室', kind: 'work', status: 'ok', rows: [['在岗医师', '18 人'], ['人均阅片', '71 例'], ['AI 预排序', '已启用'], ['平均出报告', '26 分钟']], note: 'AI 按危急程度预排序，危急病例置顶，平均出报告 26 分钟（三级医院 30 分钟内）。' },
    { x: 864, y: 312, title: '报告中心', kind: 'station', status: 'ok', rows: [['今日报告', '1,204 份'], ['结构化率', '86%'], ['AI 起草占比', '62%'], ['修改率', '7.4%']], note: '结构化报告 + AI 起草，医生修改率 7.4%，报告一次通过率 92.6%。' },
    { x: 679, y: 408, title: '影像质控', kind: 'station', status: 'warn', rows: [['抽检', '120 例 / 日'], ['甲级片率', '93.6%'], ['不合格', '4 例'], ['重拍率', '1.2%']], note: '4 例体位不合格已通知重拍，甲级片率 93.6%，低于 95% 目标。' },
    { x: 393, y: 425, title: '导管室 / 介入', kind: 'work', status: 'ok', rows: [['今日介入', '18 台'], ['急诊 PCI', '4 台'], ['D-to-B', '52 分钟'], ['成功率', '100%']], note: '4 例急诊 PCI 全部 D-to-B ≤ 90 分钟，最短 38 分钟。' },
  ],
};

/** 慢病随访：慢病中心 + 社区网点 + 家庭医生 + AI 外呼 */
const MED_FOLLOW: Scene = {
  vb: '0 0 1000 620',
  areas: [
    { d: 'M 296 152 L 704 152 L 704 470 L 296 470 Z', tone: 'green' },
  ],
  blocks: [
    { x: 392, y: 236, w: 216, h: 132, kind: 'bld', hgt: 16, label: '慢病管理中心' },
    { x: 56, y: 92, w: 190, h: 96, kind: 'bld', hgt: 8, label: '朝阳社区' },
    { x: 754, y: 92, w: 190, h: 96, kind: 'bld', hgt: 8, label: '西城社区' },
    { x: 56, y: 392, w: 190, h: 96, kind: 'bld', hgt: 8, label: '丰台社区' },
    { x: 754, y: 392, w: 190, h: 96, kind: 'bld', hgt: 8, },
    { x: 330, y: 76, w: 150, h: 72, kind: 'bld', hgt: 6, label: '家庭医生 1 队' },
    { x: 520, y: 76, w: 150, h: 72, kind: 'bld', hgt: 6, label: '家庭医生 2 队' },
  ],
  paths: [
    { d: 'M 392 300 L 216 139', tone: 'flow', w: 1.8, dashed: true },
    { d: 'M 608 300 L 784 139', tone: 'flow', w: 1.8, dashed: true },
    { d: 'M 392 330 L 216 443', tone: 'flow', w: 1.8, dashed: true },
    { d: 'M 608 330 L 784 443', tone: 'flow', w: 1.8, dashed: true },
    { d: 'M 476 236 L 476 148', tone: 'flow', w: 1.6, dashed: true },
    { d: 'M 526 236 L 526 148', tone: 'flow', w: 1.6, dashed: true },
  ],
  texts: [
  ],
  hotspots: [
    { x: 500, y: 300, title: '慢病管理中心', kind: 'station', status: 'ok', rows: [['在管患者', '12,470 人'], ['血压达标率', '78.6%'], ['血糖达标率', '64.2%'], ['AI 外呼', '1,286 次 / 日']], note: 'AI 外呼覆盖 1,286 人次，未接听自动转家庭医生人工随访，闭环率 92%。' },
    { x: 138, y: 139, title: '朝阳社区', kind: 'station', status: 'ok', rows: [['签约', '3,862 人'], ['本周随访', '286 人'], ['失访', '12 人'], ['转诊', '18 人']], note: '本周随访完成 286 人，失访 12 人已由 AI 外呼二次触达。' },
    { x: 138, y: 443, title: '丰台社区', kind: 'station', status: 'warn', rows: [['签约', '2,986 人'], ['本周随访', '214 人'], ['失访', '38 人'], ['复测提醒', '86 人']], note: '失访 38 人高于均值，网格员已上门核查 12 户，其余转电话随访。' },
    { x: 862, y: 139, title: '西城社区', kind: 'station', status: 'ok', rows: [['签约', '3,214 人'], ['本周随访', '268 人'], ['用药调整', '24 人'], ['住院转诊', '9 人']], note: '用药调整 24 人全部经上级医师复核，无不良反应上报。' },
    { x: 849, y: 443, title: '通州社区', kind: 'station', status: 'ok', rows: [['签约', '2,408 人'], ['本周随访', '196 人'], ['失访', '9 人'], ['转诊', '11 人']], note: '外出务工人员 9 人失访，已由家属代管并纳入季度回访。' },
  ],
};

/* ===================== 智慧校园 · 北邮西土城校区（真实校园，非通用厂区） ===================== */

/** 北京邮电大学西土城校区（1 单位 = 1 米，楼栋按 OSM 实测 bbox） */
const CAMPUS_OVERVIEW: Scene = {
  geo: { center: [116.35187, 39.959], style: 'satellite', z: 17, place: '北京 · 北邮西土城校区' },
  vb: '0 0 700 500',
  head: { title: '北京邮电大学 · 西土城校区', sub: '教一 / 教二 / 教三 / 教四 · 体育馆 · 科学会堂 · 4 个校门', kpi: '在校 12,860 人 · 今日入校 8,198' },
  blocks: [
    { x: 295.1, y: 57.5, w: 97.3, h: 31.0, kind: 'bld', label: '教一楼', status: 'ok', hgt: 14 },
    { x: 300.2, y: 213.6, w: 98.2, h: 39.9, kind: 'bld', label: '教二楼', status: 'ok', hgt: 14 },
    { x: 150.8, y: 217.2, w: 120.8, h: 50.8, kind: 'bld', label: '教三楼', status: 'ok', hgt: 14 },
    { x: 138.1, y: 52.3, w: 128.1, h: 41.5, kind: 'bld', label: '教四楼', status: 'ok', hgt: 14 },
    { x: 353.1, y: 111.7, w: 48.8, h: 70.8, kind: 'bld', label: '未来学习大楼', status: 'ok', hgt: 26 },
    { x: 409.1, y: 118.5, w: 46.1, h: 57.8, kind: 'bld', label: '科学会堂', status: 'ok', hgt: 20 },
    { x: 464.1, y: 41.8, w: 127.0, h: 78.6, kind: 'bld', label: '北邮体育馆', status: 'ok', hgt: 16 },
    { x: 219.8, y: 276.0, w: 54.3, h: 35.7, kind: 'bld', label: '校医院', status: 'ok', hgt: 10 },
    { x: 634.3, y: 271.6, w: 49.1, h: 86.0, kind: 'bld', label: '学5楼', status: 'ok', hgt: 18 },
  ],
  paths: [
    { d: 'M 28.4 0 L 28.4 500', tone: 'road', w: 1.8 },
    { d: 'M 685.3 0 L 685.3 500', tone: 'road', w: 1.6 },
  ],
  hotspots: [
    { x: 112.7, y: 162.3, title: '西门 · 人行主入口', kind: 'camera', status: 'ok', channel: 'CAM-西门 · 人行主入口', rows: [['闸机', '8 通道 · 在线 8'], ['今日入校', '4,286 人次'], ['今日出校', '3,912 人次'], ['异常', '尾随 1 起 · 已处置']], note: '西门是主要人行入口，早高峰 07:40—08:20 排队，已加开 2 条临时通道。' },
    { x: 346.9, y: 486.5, title: '南门 · 车行 + 人行', kind: 'camera', status: 'ok', channel: 'CAM-南门 · 车行 + 人行', rows: [['车行', '2 进 2 出 · 在线'], ['今日车辆', '1,246 车次'], ['访客登记', '86 人'], ['异常', '临停超时 3 起']], note: '南门对接学院南路，校外车辆仅可临停 30 分钟。' },
    { x: 593.5, y: 23.3, title: '东门 · 教学区出入口', kind: 'camera', status: 'ok', channel: 'CAM-东门 · 教学区出入口', rows: [['闸机', '4 通道 · 在线 4'], ['今日入校', '862 人次'], ['今日出校', '1,486 人次'], ['异常', '—']], note: '东门临杏坛路，晚高峰出校集中，17:30—18:20 排队最长。' },
  ],
};

/** 北京邮电大学西土城校区（1 单位 = 1 米，楼栋按 OSM 实测 bbox） */
const CAMPUS_TEACH: Scene = {
  geo: { center: [116.35124, 39.95962], style: 'satellite', z: 18, place: '北京 · 北邮教学区' },
  vb: '0 0 316 242',
  head: { title: '教学运行 · 四栋主教学楼', sub: '教一 / 教二 / 教三 / 教四 + 未来学习 / 科学会堂', kpi: '今日排课 512 节 · 教室在用 153/186' },
  blocks: [
    { x: 156.9, y: -3.0, w: 97.3, h: 31.0, kind: 'bld', label: '教一楼', status: 'ok', hgt: 14 },
    { x: 161.9, y: 153.2, w: 98.2, h: 39.9, kind: 'bld', label: '教二楼', status: 'ok', hgt: 14 },
    { x: 12.5, y: 156.7, w: 120.8, h: 50.8, kind: 'bld', label: '教三楼', status: 'ok', hgt: 14 },
    { x: -0.2, y: -8.2, w: 128.1, h: 41.5, kind: 'bld', label: '教四楼', status: 'ok', hgt: 14 },
    { x: 214.8, y: 51.2, w: 48.8, h: 70.8, kind: 'bld', label: '未来学习大楼', status: 'ok', hgt: 26 },
    { x: 270.9, y: 58.1, w: 46.1, h: 57.8, kind: 'bld', label: '科学会堂', status: 'ok', hgt: 20 },
    { x: 81.6, y: 215.5, w: 54.3, h: 35.7, kind: 'bld', label: '校医院', status: 'ok', hgt: 10 },
  ],
  hotspots: [
    { x: 205.5, y: 12.5, title: '教一楼 · 公共课主力', kind: 'camera', status: 'ok', channel: 'CAM-教一楼 · 公共课主力', rows: [['教室', '32 间 · 在用 29'], ['今日课时', '152 节'], ['到课率', '96.4%'], ['设备', '多媒体 32/32 在线']], note: '教一楼以公共课为主，第 3—4 节满负荷。' },
    { x: 211.0, y: 173.1, title: '教二楼 · 专业基础课', kind: 'camera', status: 'ok', channel: 'CAM-教二楼 · 专业基础课', rows: [['教室', '28 间 · 在用 24'], ['今日课时', '134 节'], ['到课率', '95.8%'], ['设备', '多媒体 27/28 在线']], note: '教二楼 207 投影灯泡衰减，已报修。' },
    { x: 239.2, y: 86.6, title: '未来学习大楼 · 智慧教室', kind: 'camera', status: 'ok', channel: 'CAM-未来学习大楼 · 智慧教室', rows: [['教室', '18 间 · 全智慧'], ['今日课时', '92 节'], ['到课率', '97.6%'], ['互动', '答题器 18/18 在线']], note: '研讨型教室利用率最高，需提前 3 天预约。' },
  ],
};

/** 北京邮电大学西土城校区（1 单位 = 1 米，楼栋按 OSM 实测 bbox） */
const CAMPUS_GATE: Scene = {
  geo: { center: [116.352152, 39.958327], style: 'satellite', z: 17, place: '北京 · 北邮南门与周界' },
  vb: '0 0 582 384',
  head: { title: '安防监控 · 校门与周界', sub: '西门 / 南门 / 小西门 · 周界 486 路视频', kpi: '摄像头在线 481/486 · 今日事件 12 起' },
  blocks: [
    { x: 67.7, y: 84.7, w: 120.8, h: 50.8, kind: 'bld', label: '教三楼', status: 'ok', hgt: 14 },
    { x: 217.1, y: 81.2, w: 98.2, h: 39.9, kind: 'bld', label: '教二楼', status: 'ok', hgt: 14 },
    { x: 136.8, y: 143.6, w: 54.2, h: 35.7, kind: 'bld', label: '校医院', status: 'ok', hgt: 10 },
    { x: 551.3, y: 139.1, w: 49.0, h: 86.1, kind: 'bld', label: '学5楼', status: 'ok', hgt: 18 },
  ],
  paths: [
    { d: 'M24 52 L24 330 L300 342 L560 340 L566 258', dashed: true, tone: 'route', label: '西 / 南周界', labelAt: { x: 96, y: 336 } },
    { d: 'M30 30 L560 240', dashed: true, tone: 'road' },
  ],
  hotspots: [
    { x: 29.7, y: 29.9, title: '西门 · 人脸识别通道', kind: 'camera', status: 'ok', channel: 'CAM-西门 · 人脸识别通道', rows: [['闸机', '8 通道 · 在线 8'], ['今日入校', '4,286 人次'], ['今日出校', '3,912 人次'], ['异常', '尾随 1 起 · 已处置']], note: '西门是主要人行入口，早高峰排队 8—12 分钟。' },
    { x: 263.9, y: 354.1, title: '南门 · 车行 + 人行', kind: 'camera', status: 'ok', channel: 'CAM-南门 · 车行 + 人行', rows: [['车行', '2 进 2 出 · 在线'], ['今日车辆', '1,246 车次'], ['访客登记', '86 人'], ['异常', '临停超时 3 起']], note: '南门对接学院南路，校外车辆仅可临停 30 分钟。' },
    { x: 552.3, y: 236.3, title: '小西门 · 限时开放', kind: 'camera', status: 'ok', channel: 'CAM-小西门 · 限时开放', rows: [['开放时段', '06:30—22:00'], ['今日入校', '78 人次'], ['异常', '非授权 1 起'], ['值守', '保安 1 人']], note: '小西门仅对教职工开放，夜间关闭后由周界 4 区接管。' },
    { x: 24.0, y: 200.0, title: '西侧周界 4 区', kind: 'alarm', status: 'warn', channel: 'CAM-西侧周界 4 区', rows: [['布防', '双鉴 + 电子围栏'], ['今日触发', '2 起 · 围栏告警'], ['误报率', '18%（树枝遮挡）'], ['处置', '已复核 · 修剪计划 12-26']], note: '周界 4 区沿西土城路，树枝遮挡导致误报偏高，已安排修剪。' },
  ],
};

/** 北京邮电大学西土城校区（1 单位 = 1 米，楼栋按 OSM 实测 bbox） */
const CAMPUS_ENERGY: Scene = {
  geo: { center: [116.35172, 39.96265], style: 'satellite', z: 18, place: '北京 · 北邮北区' },
  vb: '0 0 340 190',
  head: { title: '能耗管理 · 北区宿舍与食堂', sub: '综合食堂 / 学6公寓 / 科研楼 / 综合服务楼 · 分区计量', kpi: '今日用电 42,860 kWh · 同比 -3.8%' },
  blocks: [
    { x: 31.5, y: 84.6, w: 50.5, h: 32.4, kind: 'bld', label: '综合食堂', status: 'ok', hgt: 12 },
    { x: 171.5, y: -4.2, w: 55.9, h: 55.5, kind: 'bld', label: '学6公寓', status: 'ok', hgt: 18 },
    { x: 235.3, y: 52.0, w: 70.5, h: 70.1, kind: 'bld', label: '科研楼', status: 'ok', hgt: 22 },
    { x: 139.5, y: 56.3, w: 84.1, h: 47.3, kind: 'bld', label: '综合服务楼', status: 'ok', hgt: 14 },
    { x: 104.1, y: -2.2, w: 54.0, h: 50.2, kind: 'bld', label: '经管楼', status: 'ok', hgt: 16 },
    { x: 201.9, y: 128.5, w: 24.9, h: 35.2, kind: 'bld', label: '学苑风味餐厅', status: 'ok', hgt: 8 },
    { x: 245.2, y: 137.6, w: 63.8, h: 56.5, kind: 'bld', label: '老食堂', status: 'ok', hgt: 12 },
  ],
  hotspots: [
    { x: 56.8, y: 100.8, title: '综合食堂 · 餐饮用能大户', kind: 'camera', status: 'ok', channel: 'CAM-综合食堂 · 餐饮用能大户', rows: [['今日用电', '1,860 kWh'], ['空调', '986 kWh'], ['就餐', '3,286 人次'], ['同比', '-5.2%']], note: '综合食堂空调与冷库占本楼用电 62%，午市后仍有 2 小时满负荷。' },
    { x: 199.5, y: 23.6, title: '学6公寓 · 宿舍用电', kind: 'camera', status: 'ok', channel: 'CAM-学6公寓 · 宿舍用电', rows: [['今日用电', '4,420 kWh'], ['在住', '1,286 人'], ['人均', '3.4 kWh'], ['同比', '+1.6%']], note: '学6公寓是单栋用电最高的宿舍，夜间基荷 18.6 kWh/h 已触发提醒。' },
    { x: 270.5, y: 87.0, title: '科研楼 · 实验负荷', kind: 'camera', status: 'ok', channel: 'CAM-科研楼 · 实验负荷', rows: [['今日用电', '3,240 kWh'], ['空调', '86.4 kWh/h'], ['超限', '14:20 起 · 待复核'], ['同比', '+2.8%']], note: '科研楼实验设备 24h 运行，空调超限需人工复核。' },
  ],
};

/** 北京邮电大学西土城校区（1 单位 = 1 米，楼栋按 OSM 实测 bbox） */
const CAMPUS_LOGISTICS: Scene = {
  geo: { center: [116.35215, 39.96245], style: 'satellite', z: 18, place: '北京 · 北邮生活区' },
  vb: '0 0 300 190',
  head: { title: '后勤保障 · 食堂与综合服务', sub: '综合食堂 / 老食堂 / 学苑风味 / 综合服务楼 · 快递驿站', kpi: '今日报修 186 单 · 完工率 87.1%' },
  blocks: [
    { x: -25.1, y: 62.5, w: 50.5, h: 32.4, kind: 'bld', label: '综合食堂', status: 'ok', hgt: 12 },
    { x: 82.9, y: 34.2, w: 84.1, h: 47.3, kind: 'bld', label: '综合服务楼', status: 'ok', hgt: 14 },
    { x: 188.6, y: 115.5, w: 63.8, h: 56.5, kind: 'bld', label: '老食堂', status: 'ok', hgt: 12 },
    { x: 145.2, y: 106.4, w: 24.9, h: 35.2, kind: 'bld', label: '学苑风味餐厅', status: 'ok', hgt: 8 },
    { x: 47.4, y: -24.3, w: 54.0, h: 50.2, kind: 'bld', label: '经管楼', status: 'ok', hgt: 16 },
  ],
  hotspots: [
    { x: 0.1, y: 78.7, title: '综合食堂 · 三层 48 个档口', kind: 'camera', status: 'ok', channel: 'CAM-综合食堂 · 三层 48 个档口', rows: [['就餐', '3,286 人次'], ['留样', '48 份 · 合格'], ['工单', '1 单 · 排风口异响'], ['高峰', '11:40—12:30']], note: '综合食堂三层同时开放，午高峰排队约 6 分钟。' },
    { x: 124.9, y: 57.8, title: '综合服务楼 · 快递与超市', kind: 'camera', status: 'ok', channel: 'CAM-综合服务楼 · 快递与超市', rows: [['快递到件', '6,842 件'], ['已取', '5,960 件'], ['滞留', '882 件'], ['超市消费', '5.4 万元']], note: '快递驿站日均到件 6,800，滞留件 882 件已推送取件提醒。' },
    { x: 220.5, y: 143.7, title: '老食堂 · 二层', kind: 'camera', status: 'ok', channel: 'CAM-老食堂 · 二层', rows: [['就餐', '2,840 人次'], ['留样', '18 份 · 合格'], ['工单', '0 单'], ['高峰', '11:50—12:20']], note: '老食堂以教职工为主，12 点后翻台最快。' },
  ],
};


export const SCENES: Record<string, Scene> = {
  'med-overview': MED_CAMPUS,
  'med-campus': MED_CAMPUS,
  'med-net': MED_NET,
  'med-clinic': MED_CLINIC,
  'med-ai': MED_AI,
  'med-follow': MED_FOLLOW,
  'med-report': MED_REPORT,
  medical: MED_CAMPUS,
  'agri-overview': AGRIG_OVERVIEW,
  'agri-env': AGRIG_ENV,
  'agri-irrigation': AGRIG_IRRIGATION,
  'agri-machine': AGRIG_MACHINE,
  'agri-yield': AGRIG_YIELD,
  city: CITY_OVERVIEW,
  'city-overview': CITY_OVERVIEW,
  'city-run': CITY_RUN,
  'city-video': CITY_VIDEO,
  'city-diagnosis': CITY_DIAGNOSIS,
  'city-security': CITY_SECURITY,
  'forest-overview': FORESTG_OVERVIEW,
  forest: FOREST,
  woodland: FOREST,
  livestock: FOREST,
  'forest-fire': FORESTG_FIRE,
  'forest-patrol': FORESTG_PATROL,
  'forest-livestock': FORESTG_LIVESTOCK,
  'forest-ecology': FORESTG_ECOLOGY,
  'forest-video': FOREST_VIDEO,
  airport: AIRPORT,
  power: POWER,
  'power-factory': POWER,
  'cg-city': CG_CITY,
  'cg-network': CG_NETWORK,
  'cg-station': CG_STATION,
  'cg-work': CG_WORK,
  'cg-emergency': CG_EMERGENCY,
  'power-plant': POWER_PLANT,
  'power-unit': POWER_UNIT,
  'power-grid': POWER_GRID,
  'power-energy': POWER_ENERGY,
  'power-alarm': POWER_ALARM,
  port: PORT,
  'port-overview': PORT_OVERVIEW,
  'port-berth': PORT_BERTH,
  'port-crane': PORT_CRANE,
  'port-yard': PORT_YARD,
  'port-truck': PORT_TRUCK,
  'airport-overview': APTG_OVERVIEW,
  'airport-flight': APTG_FLIGHT,
  'airport-stand': APTG_STAND,
  'airport-baggage': APTG_BAGGAGE,
  'airport-apron': APTG_APRON,
  mine: MINE,
  'mine-overview': MINEG_OVERVIEW,
  'mine-strip': MINEG_STRIP,
  'mine-haul': MINEG_HAUL,
  'mine-plant': MINEG_PLANT,
  'mine-safety': MINEG_SAFETY,
  rail: RAIL,
  'nre-overview': NRE_OVERVIEW,
  'nre-array': NRE_ARRAY,
  'nre-grid': NRE_GRID,
  'nre-analysis': NRE_ANALYSIS,
  'nre-alarm': NRE_ALARM,
  'traffic-overview': TRAFFIC_OVERVIEW,
  'traffic-flow': TRAFFIC_FLOW,
  'traffic-signal': TRAFFIC_SIGNAL,
  'traffic-incident': TRAFFIC_INCIDENT,
  'traffic-security': TRAFFIC_SECURITY,
  'water-overview': WATER_OVERVIEW,
  'water-network': WATER_NETWORK,
  'water-pump': WATER_PUMP,
  'water-quality': WATER_QUALITY,
  'water-workorder': WATER_WORKORDER,
  energy: ENERGY,
  newenergy: ENERGY,
  'energy-station': ENERGY_STATION,
  'oil-field': OIL_FIELD,
  'oil-wellsite': OIL_WELLSITE,
  'oil-gathering': OIL_GATHERING,
  'oil-plant': OIL_PLANT,
  'oil-safety': OIL_SAFETY,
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
  campus: CAMPUS_OVERVIEW,
  'campus-teach': CAMPUS_TEACH,
  'campus-gate': CAMPUS_GATE,
  'campus-energy': CAMPUS_ENERGY,
  'campus-logistics': CAMPUS_LOGISTICS,
  park: PARK_OVERVIEW,
  'park-overview': PARK_OVERVIEW,
  'park-enterprise': PARK_ENTERPRISE,
  'park-energy': PARK_ENERGY,
  'park-security': PARK_SECURITY,
  'park-investment': PARK_INVESTMENT,
  hr: HR_HQ,
  'hr-hq': HR_HQ,
  home: GENERIC,
  iot: GENERIC,
};

