/**
 * 行业场景数据（2D 与 3D 共用同一份）
 *
 * 从 IndustryScene.vue 抽出：areas/blocks/paths/nodes/texts/hotspots 是纯数据，
 * 2D SVG 渲染器与 3D 沙盘渲染器都读这里，新增行业只改这一处。
 */
export type Tone = 'ok' | 'warn' | 'fault' | 'idle';
export interface SNode { x: number; y: number; label?: string; status?: Tone; r?: number }
export interface SArea { d: string; label?: string; labelAt?: { x: number; y: number }; tone?: 'water' | 'yard' | 'field' | 'pit' | 'apron' | 'green' | 'forest' | 'pasture' }
export interface SBlock { x: number; y: number; w: number; h: number; label?: string; kind?: 'bld' | 'runway' | 'bus' | 'tank' | 'cab' | 'platform' | 'gate' | 'pump'; status?: Tone; /** 2.5D 拉伸高度（px）：楼宇/厂房用，绘出顶面与两侧墙面 */ hgt?: number }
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
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 104 L 520 104 L 520 400 L 60 400 Z', tone: 'yard', label: '主厂房区', labelAt: { x: 144, y: 130 } },
    { d: 'M 560 104 L 940 104 L 940 272 L 560 272 Z', tone: 'green', label: '冷却塔区', labelAt: { x: 644, y: 130 } },
    { d: 'M 560 290 L 940 290 L 940 430 L 560 430 Z', tone: 'apron', label: '升压站 · 220kV', labelAt: { x: 644, y: 316 } },
    { d: 'M 60 418 L 330 418 L 330 600 L 60 600 Z', tone: 'pit', label: '封闭煤场', labelAt: { x: 140, y: 444 } },
    { d: 'M 350 418 L 540 418 L 540 600 L 350 600 Z', tone: 'apron', label: '脱硫 / 化水', labelAt: { x: 434, y: 444 } },
    { d: 'M 560 448 L 940 448 L 940 620 L 560 620 Z', tone: 'yard', label: '输煤 / 检修', labelAt: { x: 644, y: 474 } },
    { d: 'M 60 618 L 540 618 L 540 762 L 60 762 Z', tone: 'pit', label: '除灰 · 灰场', labelAt: { x: 140, y: 644 } },
    { d: 'M 560 638 L 940 638 L 940 762 L 560 762 Z', tone: 'apron', label: '液氨 · 脱硝区', labelAt: { x: 644, y: 664 } },
  ],
  paths: [
    { d: 'M 60 406 L 545 406', tone: 'road' },
    { d: 'M 545 104 L 545 770', tone: 'road' },
    { d: 'M 262 414 L 262 300', tone: 'flow', label: '输煤栈桥', labelAt: { x: 286, y: 386 } },
    { d: 'M 880 346 L 880 262', tone: 'flow' },
    { d: 'M 200 606 L 200 672', tone: 'flow' },
    { d: 'M 620 626 L 620 704', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 156, w: 190, h: 116, kind: 'bld', label: '锅炉房 1#-3#', status: 'ok', hgt: 14 },
    { x: 292, y: 156, w: 150, h: 116, kind: 'bld', label: '汽机房 3 台', status: 'ok', hgt: 12 },
    { x: 80, y: 316, w: 150, h: 58, kind: 'cab', label: '集控中心', status: 'ok', hgt: 8 },
    { x: 446, y: 148, w: 76, h: 110, kind: 'cab', label: '烟囱', status: 'ok', hgt: 24 },
    { x: 590, y: 164, w: 120, h: 90, kind: 'bld', label: '冷却塔 1#', status: 'ok', hgt: 16 },
    { x: 750, y: 164, w: 120, h: 90, kind: 'bld', label: '冷却塔 2#', status: 'ok', hgt: 16 },
    { x: 600, y: 350, w: 84, h: 58, kind: 'tank', label: '1# 主变', status: 'ok', hgt: 8 },
    { x: 700, y: 350, w: 84, h: 58, kind: 'tank', label: '2# 主变', status: 'ok', hgt: 8 },
    { x: 800, y: 356, w: 120, h: 44, kind: 'gate', label: '220kV 出线', status: 'ok', hgt: 4 },
    { x: 110, y: 508, w: 120, h: 48, kind: 'cab', label: '斗轮机', status: 'ok', hgt: 10 },
    { x: 366, y: 480, w: 72, h: 88, kind: 'tank', label: '脱硫塔', status: 'ok', hgt: 16 },
    { x: 458, y: 480, w: 72, h: 70, kind: 'bld', label: '化水', status: 'ok', hgt: 8 },
    { x: 580, y: 508, w: 160, h: 66, kind: 'bld', label: '输煤综合楼', status: 'ok', hgt: 10 },
    { x: 760, y: 508, w: 160, h: 66, kind: 'bld', label: '检修车间', status: 'ok', hgt: 10 },
    { x: 80, y: 672, w: 150, h: 60, kind: 'bld', label: '电除尘', status: 'ok', hgt: 10 },
    { x: 254, y: 664, w: 110, h: 68, kind: 'tank', label: '灰库', status: 'ok', hgt: 14 },
    { x: 392, y: 672, w: 130, h: 60, kind: 'tank', label: '石膏仓', status: 'ok', hgt: 10 },
    { x: 590, y: 704, w: 110, h: 52, kind: 'tank', label: '液氨罐 A', status: 'ok', hgt: 10 },
    { x: 720, y: 704, w: 110, h: 52, kind: 'tank', label: '液氨罐 B', status: 'ok', hgt: 10 },
    { x: 840, y: 710, w: 96, h: 46, kind: 'cab', label: '稀释风机', status: 'ok', hgt: 6 },
    { x: 60, y: 780, w: 200, h: 60, kind: 'gate', label: '装机 3,000MW', status: 'ok', hgt: 6 },
    { x: 276, y: 780, w: 200, h: 60, kind: 'gate', label: '发电 6,864 万kWh', status: 'ok', hgt: 6 },
    { x: 492, y: 780, w: 200, h: 60, kind: 'gate', label: '煤耗 292g/kWh', status: 'ok', hgt: 6 },
    { x: 708, y: 780, w: 212, h: 60, kind: 'gate', label: '达标排放 100%', status: 'ok', hgt: 6 },
  ],
  nodes: [
    { x: 148, y: 572, label: '储煤 12.6 万吨', status: 'ok', r: 4 },
    { x: 372, y: 592, label: 'CEMS 排口', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '厂区总平面 · 机组 / 冷却塔 / 升压站', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '6 台机组 / 2,860MW / 厂用电率 5.8%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 866, text: '运行 6 台 · 负荷 2,860MW（95.3%）· 供电煤耗 292g/kWh · SO₂ 18.6 / NOₓ 32.4 mg/m³', size: 10, tone: 'value' },
    { x: 60, y: 894, text: '输煤 12,600 t/d · 储煤 12.6 万 t（18 天）· 灰渣利用 96% · 液氨 2×80m³ · 在岗 386 人', size: 10, tone: 'hint' },
  ],
};

/** 机组运行：锅炉—汽机—发电机—凝汽器—给水的汽水流程 */
const POWER_UNIT: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 104 L 400 104 L 400 400 L 60 400 Z', tone: 'yard', label: '锅炉侧', labelAt: { x: 144, y: 130 } },
    { d: 'M 440 104 L 940 104 L 940 420 L 440 420 Z', tone: 'apron', label: '汽机侧 · 1# 机组', labelAt: { x: 540, y: 130 } },
    { d: 'M 440 438 L 940 438 L 940 640 L 440 640 Z', tone: 'yard', label: '凝结水 · 回热系统', labelAt: { x: 540, y: 624 } },
    { d: 'M 60 418 L 400 418 L 400 640 L 60 640 Z', tone: 'water', label: '循环水 / 化学水', labelAt: { x: 144, y: 444 } },
    { d: 'M 60 660 L 940 660 L 940 780 L 60 780 Z', tone: 'apron', label: '烟气流程 · 脱硝 / 除尘 / 脱硫', labelAt: { x: 144, y: 686 } },
  ],
  paths: [
    { d: 'M 366 214 L 486 186', tone: 'flow' },
    { d: 'M 585 222 L 585 246', tone: 'flow' },
    { d: 'M 585 312 L 585 336', tone: 'flow' },
    { d: 'M 585 402 L 585 454', tone: 'flow' },
    { d: 'M 686 483 L 716 483', tone: 'flow' },
    { d: 'M 810 518 L 810 540', tone: 'flow' },
    { d: 'M 716 567 L 686 567', tone: 'flow' },
    { d: 'M 486 567 L 420 567 L 420 320 L 366 320', tone: 'flow' },
    { d: 'M 300 600 L 300 700', tone: 'flow', label: '烟气', labelAt: { x: 318, y: 650 } },
    { d: 'M 214 723 L 236 723', tone: 'flow' },
    { d: 'M 404 723 L 424 723', tone: 'flow' },
    { d: 'M 544 723 L 556 723', tone: 'flow' },
    { d: 'M 664 723 L 682 723', tone: 'flow' },
  ],
  blocks: [
    { x: 70, y: 160, w: 290, h: 150, kind: 'bld', label: '锅炉 · 超超临界', status: 'ok', hgt: 18 },
    { x: 70, y: 330, w: 140, h: 56, kind: 'cab', label: '磨煤机 6 台', status: 'ok', hgt: 8 },
    { x: 240, y: 330, w: 140, h: 56, kind: 'cab', label: '一次风机', status: 'ok', hgt: 8 },
    { x: 490, y: 156, w: 190, h: 60, kind: 'gate', label: '高压缸', status: 'ok', hgt: 10 },
    { x: 490, y: 246, w: 190, h: 60, kind: 'gate', label: '中压缸', status: 'ok', hgt: 10 },
    { x: 490, y: 336, w: 190, h: 60, kind: 'gate', label: '低压缸', status: 'ok', hgt: 10 },
    { x: 720, y: 336, w: 180, h: 60, kind: 'gate', label: '发电机 300MW', status: 'ok', hgt: 12 },
    { x: 730, y: 170, w: 170, h: 56, kind: 'cab', label: 'DEH 控制', status: 'ok', hgt: 8 },
    { x: 730, y: 248, w: 170, h: 56, kind: 'cab', label: '封闭母线', status: 'ok', hgt: 8 },
    { x: 490, y: 454, w: 190, h: 58, kind: 'tank', label: '凝汽器', status: 'ok', hgt: 8 },
    { x: 720, y: 454, w: 180, h: 58, kind: 'gate', label: '凝结水泵', status: 'ok', hgt: 6 },
    { x: 720, y: 540, w: 180, h: 54, kind: 'gate', label: '除氧器', status: 'ok', hgt: 8 },
    { x: 490, y: 540, w: 190, h: 54, kind: 'gate', label: '给水泵组', status: 'ok', hgt: 8 },
    { x: 70, y: 480, w: 150, h: 110, kind: 'bld', label: '冷却塔', status: 'ok', hgt: 18 },
    { x: 250, y: 470, w: 150, h: 66, kind: 'bld', label: '化学水处理', status: 'ok', hgt: 8 },
    { x: 250, y: 556, w: 150, h: 56, kind: 'bld', label: '除灰渣系统', status: 'ok', hgt: 8 },
    { x: 80, y: 700, w: 130, h: 46, kind: 'gate', label: 'SCR 脱硝', status: 'ok', hgt: 4 },
    { x: 240, y: 700, w: 160, h: 46, kind: 'cab', label: '电除尘', status: 'ok', hgt: 8 },
    { x: 428, y: 694, w: 112, h: 54, kind: 'tank', label: '脱硫塔', status: 'ok', hgt: 14 },
    { x: 560, y: 688, w: 100, h: 60, kind: 'cab', label: '烟囱 240m', status: 'ok', hgt: 22 },
    { x: 686, y: 700, w: 110, h: 46, kind: 'cab', label: 'CEMS', status: 'ok', hgt: 6 },
    { x: 820, y: 700, w: 110, h: 46, kind: 'gate', label: 'GGH 换热', status: 'ok', hgt: 4 },
    { x: 60, y: 794, w: 200, h: 60, kind: 'gate', label: '主蒸汽 24.2MPa', status: 'ok', hgt: 6 },
    { x: 276, y: 794, w: 200, h: 60, kind: 'gate', label: '再热 566℃', status: 'ok', hgt: 6 },
    { x: 492, y: 794, w: 200, h: 60, kind: 'gate', label: '背压 5.2kPa', status: 'ok', hgt: 6 },
    { x: 708, y: 794, w: 212, h: 60, kind: 'gate', label: '热耗 7,860kJ/kWh', status: 'ok', hgt: 6 },
  ],
  nodes: [],
  texts: [
    { x: 60, y: 62, text: '汽水流程 · 锅炉 / 汽机 / 发电机 / 凝汽器', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '1# 机组 300MW / 热效率 45.2%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 866, text: '主蒸汽 24.2MPa/566℃ → 高压缸 → 再热 4.2MPa/566℃ → 中压缸 / 低压缸 → 发电机 · 给水 298℃ · 排烟 52℃', size: 10, tone: 'value' },
    { x: 60, y: 894, text: 'SCR 脱硝效率 88% · 电除尘 99.7% · 脱硫效率 98.6% · SO₂ 18.6mg/m³ · NOₓ 32.4mg/m³ · 粉尘 2.1mg/m³', size: 10, tone: 'hint' },
  ],
};

/** 电网潮流：220kV/110kV 主接线与送出方向 */
const POWER_GRID: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 104 L 940 104 L 940 300 L 60 300 Z', tone: 'yard', label: '220kV 配电装置区', labelAt: { x: 144, y: 130 } },
    { d: 'M 60 316 L 940 316 L 940 452 L 60 452 Z', tone: 'apron', label: '主变 / 启备变', labelAt: { x: 144, y: 342 } },
    { d: 'M 60 466 L 940 466 L 940 632 L 60 632 Z', tone: 'yard' },
    { d: 'M 60 646 L 940 646 L 940 782 L 60 782 Z', tone: 'apron', label: '220kV 出线走廊', labelAt: { x: 760, y: 672 } },
  ],
  paths: [
    { d: 'M 358 168 L 358 142', tone: 'flow' },
    { d: 'M 528 168 L 528 142', tone: 'flow' },
    { d: 'M 698 168 L 698 142', tone: 'flow' },
    { d: 'M 866 168 L 866 142', tone: 'flow' },
    { d: 'M 255 364 L 255 294', tone: 'flow' },
    { d: 'M 475 364 L 475 294', tone: 'flow' },
    { d: 'M 255 436 L 255 486', tone: 'flow' },
    { d: 'M 475 436 L 475 486', tone: 'flow' },
    { d: 'M 660 486 L 660 556', tone: 'flow' },
    { d: 'M 700 522 L 660 522', tone: 'flow' },
    { d: 'M 150 640 L 150 700', tone: 'flow' },
    { d: 'M 400 640 L 400 700', tone: 'flow' },
    { d: 'M 650 640 L 650 700', tone: 'flow' },
    { d: 'M 860 640 L 860 700', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 168, w: 840, h: 8, kind: 'bus', label: '220kV I 段母线', status: 'ok' },
    { x: 80, y: 286, w: 840, h: 8, kind: 'bus', label: '220kV II 段母线', status: 'ok' },
    { x: 292, y: 116, w: 132, h: 26, kind: 'gate', label: '京西 I 回', status: 'ok', hgt: 4 },
    { x: 462, y: 116, w: 132, h: 26, kind: 'gate', label: '京西 II 回', status: 'ok', hgt: 4 },
    { x: 632, y: 116, w: 132, h: 26, kind: 'gate', label: '津南 I 回', status: 'ok', hgt: 4 },
    { x: 802, y: 116, w: 128, h: 26, kind: 'gate', label: '津南 II 回', status: 'ok', hgt: 4 },
    { x: 430, y: 206, w: 120, h: 44, kind: 'gate', label: '母联 2012', status: 'ok', hgt: 4 },
    { x: 196, y: 364, w: 118, h: 72, kind: 'tank', label: '1# 主变', status: 'ok', hgt: 10 },
    { x: 416, y: 364, w: 118, h: 72, kind: 'tank', label: '2# 主变', status: 'ok', hgt: 10 },
    { x: 604, y: 364, w: 112, h: 72, kind: 'tank', label: '启备变', status: 'ok', hgt: 8 },
    { x: 762, y: 372, w: 150, h: 60, kind: 'cab', label: '接地变 / 站用变', status: 'ok', hgt: 8 },
    { x: 80, y: 486, w: 500, h: 8, kind: 'bus', label: '110kV 母线', status: 'ok' },
    { x: 690, y: 500, w: 220, h: 34, kind: 'gate', label: '110kV 出线 2 回', status: 'ok', hgt: 4 },
    { x: 180, y: 540, w: 150, h: 66, kind: 'bld', label: '1# 发电机', status: 'ok', hgt: 12 },
    { x: 400, y: 540, w: 150, h: 66, kind: 'bld', label: '2# 发电机', status: 'ok', hgt: 12 },
    { x: 640, y: 556, w: 150, h: 66, kind: 'tank', label: '厂用变', status: 'ok', hgt: 8 },
    { x: 110, y: 700, w: 80, h: 46, kind: 'gate', label: '出线塔 1', status: 'ok', hgt: 4 },
    { x: 360, y: 700, w: 80, h: 46, kind: 'gate', label: '出线塔 2', status: 'ok', hgt: 4 },
    { x: 610, y: 700, w: 80, h: 46, kind: 'gate', label: '出线塔 3', status: 'ok', hgt: 4 },
    { x: 820, y: 700, w: 80, h: 46, kind: 'gate', label: '出线塔 4', status: 'ok', hgt: 4 },
    { x: 60, y: 794, w: 200, h: 60, kind: 'gate', label: '送出 2,860MW', status: 'ok', hgt: 6 },
    { x: 276, y: 794, w: 200, h: 60, kind: 'gate', label: '出线 4 回', status: 'ok', hgt: 6 },
    { x: 492, y: 794, w: 200, h: 60, kind: 'gate', label: '厂用电 165MW', status: 'ok', hgt: 6 },
    { x: 708, y: 794, w: 212, h: 60, kind: 'gate', label: '功率因数 0.98', status: 'ok', hgt: 6 },
  ],
  nodes: [
    { x: 255, y: 330, label: '↑ 1,430MW', status: 'ok', r: 4 },
    { x: 475, y: 330, label: '↑ 1,430MW', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '220kV 主接线 · 潮流方向与送出', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '送出 2,860MW / 出线 4 回', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 866, text: '全厂出力 2,860MW · 220kV 送出 4 回（京西 I/II、津南 I/II）· 厂用电 165MW · 主变负载 78%', size: 10, tone: 'value' },
    { x: 60, y: 894, text: '220kV 母线 228.6kV · 110kV 母线 115.2kV · 电压合格率 100% · 断路器 26 台全合位 · 保护投入率 100%', size: 10, tone: 'hint' },
  ],
};

/** 能耗分析：燃料—燃烧—厂用电分项的计量拓扑 */
const POWER_ENERGY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 930 L 40 930 Z', tone: 'field' },
    { d: 'M 60 104 L 340 104 L 340 292 L 60 292 Z', tone: 'pit', label: '燃料系统', labelAt: { x: 144, y: 130 } },
    { d: 'M 370 104 L 940 104 L 940 292 L 370 292 Z', tone: 'yard', label: '燃烧与烟风系统', labelAt: { x: 454, y: 130 } },
    { d: 'M 60 308 L 500 308 L 500 560 L 60 560 Z', tone: 'apron', label: '厂用电分项', labelAt: { x: 144, y: 334 } },
    { d: 'M 530 308 L 940 308 L 940 560 L 530 560 Z', tone: 'yard', label: '计量与损耗', labelAt: { x: 614, y: 334 } },
    { d: 'M 60 572 L 940 572 L 940 668 L 60 668 Z', tone: 'water', label: '供水 / 循环水系统', labelAt: { x: 700, y: 592 } },
    { d: 'M 60 684 L 940 684 L 940 830 L 60 830 Z', tone: 'apron', label: '能效指标 · 煤耗 / 水耗 / 对标', labelAt: { x: 144, y: 710 } },
  ],
  paths: [
    { d: 'M 140 200 L 140 222', tone: 'flow' },
    { d: 'M 294 238 L 396 200', tone: 'flow', label: '入炉煤', labelAt: { x: 302, y: 206 } },
    { d: 'M 624 236 L 652 232', tone: 'flow' },
    { d: 'M 300 660 L 300 726', tone: 'flow' },
    { d: 'M 640 660 L 640 726', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 150, w: 120, h: 46, kind: 'gate', label: '卸煤沟', status: 'ok', hgt: 6 },
    { x: 80, y: 226, w: 210, h: 26, kind: 'platform', label: '输煤皮带 4 段', status: 'ok', hgt: 4 },
    { x: 400, y: 160, w: 220, h: 90, kind: 'bld', label: '锅炉 · 超超临界', status: 'ok', hgt: 18 },
    { x: 660, y: 150, w: 120, h: 46, kind: 'cab', label: '送风机', status: 'ok', hgt: 10 },
    { x: 660, y: 216, w: 120, h: 46, kind: 'cab', label: '引风机', status: 'ok', hgt: 10 },
    { x: 810, y: 150, w: 110, h: 110, kind: 'tank', label: '脱硫塔', status: 'ok', hgt: 18 },
    { x: 80, y: 356, w: 180, h: 56, kind: 'gate', label: '一次风机 0.9%', status: 'ok', hgt: 6 },
    { x: 290, y: 356, w: 180, h: 56, kind: 'gate', label: '给水泵 1.6%', status: 'ok', hgt: 6 },
    { x: 80, y: 428, w: 180, h: 56, kind: 'gate', label: '磨煤机 1.2%', status: 'ok', hgt: 6 },
    { x: 290, y: 428, w: 180, h: 56, kind: 'gate', label: '循环水泵 0.8%', status: 'ok', hgt: 6 },
    { x: 80, y: 500, w: 180, h: 56, kind: 'gate', label: '输煤除灰 0.6%', status: 'ok', hgt: 6 },
    { x: 290, y: 500, w: 180, h: 56, kind: 'gate', label: '照明办公 0.7%', status: 'ok', hgt: 6 },
    { x: 560, y: 356, w: 170, h: 54, kind: 'gate', label: '关口表 P-01', status: 'ok', hgt: 4 },
    { x: 750, y: 356, w: 170, h: 54, kind: 'gate', label: '发电机出口 G-01', status: 'ok', hgt: 4 },
    { x: 560, y: 424, w: 170, h: 54, kind: 'gate', label: '6kV 母线', status: 'ok', hgt: 4 },
    { x: 750, y: 424, w: 170, h: 54, kind: 'gate', label: '主变高压侧', status: 'ok', hgt: 4 },
    { x: 560, y: 492, w: 360, h: 54, kind: 'gate', label: '工业水 / 生活水表', status: 'ok', hgt: 4 },
    { x: 80, y: 618, w: 150, h: 42, kind: 'bld', label: '循环水泵房', status: 'ok', hgt: 8 },
    { x: 260, y: 618, w: 110, h: 42, kind: 'tank', label: '冷却塔', status: 'ok', hgt: 10 },
    { x: 400, y: 618, w: 150, h: 42, kind: 'bld', label: '化学水处理', status: 'ok', hgt: 8 },
    { x: 590, y: 618, w: 150, h: 42, kind: 'cab', label: '工业水泵', status: 'ok', hgt: 8 },
    { x: 770, y: 618, w: 150, h: 42, kind: 'tank', label: '废水回用池', status: 'ok', hgt: 8 },
    { x: 80, y: 738, w: 200, h: 72, kind: 'gate', label: '供电煤耗 292g', status: 'ok', hgt: 8 },
    { x: 300, y: 738, w: 200, h: 72, kind: 'gate', label: '发电煤耗 275g', status: 'ok', hgt: 8 },
    { x: 520, y: 738, w: 200, h: 72, kind: 'gate', label: '发电水耗 2.1kg', status: 'ok', hgt: 8 },
    { x: 740, y: 738, w: 180, h: 72, kind: 'gate', label: '对标 +7g', status: 'warn', hgt: 8 },
  ],
  nodes: [],
  texts: [
    { x: 60, y: 62, text: '能源计量拓扑 · 燃料 / 厂用电 / 水耗', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '供电煤耗 292g/kWh / 发电水耗 2.1kg/kWh', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 866, text: '入炉煤 12,600 t/d · 供电煤耗 292g/kWh · 综合厂用电率 5.8% · 发电水耗 2.1kg/kWh · 循环水重复利用率 96%', size: 10, tone: 'value' },
    { x: 60, y: 894, text: '同类先进 285g/kWh · 本厂 292g/kWh · 差距 +7g · 年可节标煤 4.2 万 t · 灰渣综合利用率 96% · 废水零排放', size: 10, tone: 'hint' },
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
  
};

const WATER_OVERVIEW: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 932 L 40 932 Z', tone: 'field' },
    { d: 'M 60 92 L 940 92 L 940 172 L 60 172 Z', tone: 'apron' },
    { d: 'M 214 344 L 486 344 L 486 516 L 214 516 Z', tone: 'water', label: '西城 DMA', labelAt: { x: 350, y: 368 } },
    { d: 'M 514 344 L 786 344 L 786 516 L 514 516 Z', tone: 'water', label: '东城 DMA', labelAt: { x: 650, y: 368 } },
    { d: 'M 214 544 L 486 544 L 486 716 L 214 716 Z', tone: 'water', label: '海淀 DMA', labelAt: { x: 350, y: 568 } },
    { d: 'M 514 544 L 786 544 L 786 716 L 514 716 Z', tone: 'water', label: '朝阳 DMA', labelAt: { x: 650, y: 568 } },
    { d: 'M 60 830 L 940 830 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 200 330 H 800 V 730 H 200 Z', tone: 'route' },
    { d: 'M 500 330 V 730', tone: 'route' },
    { d: 'M 200 530 H 800', tone: 'route' },
    { d: 'M 195 274 V 330', tone: 'flow' },
    { d: 'M 790 274 V 330', tone: 'flow' },
    { d: 'M 180 158 V 210', tone: 'flow' },
    { d: 'M 795 158 V 210', tone: 'flow' },
    { d: 'M 800 500 H 820', tone: 'flow' },
    { d: 'M 214 410 H 486', tone: 'track', dashed: true },
    { d: 'M 214 455 H 350', tone: 'track', dashed: true },
    { d: 'M 380 500 H 486', tone: 'track', dashed: true },
    { d: 'M 514 410 H 786', tone: 'track', dashed: true },
    { d: 'M 650 455 H 786', tone: 'track', dashed: true },
    { d: 'M 514 500 H 620', tone: 'track', dashed: true },
    { d: 'M 214 610 H 486', tone: 'track', dashed: true },
    { d: 'M 214 655 H 350', tone: 'track', dashed: true },
    { d: 'M 380 700 H 486', tone: 'track', dashed: true },
    { d: 'M 514 610 H 786', tone: 'track', dashed: true },
    { d: 'M 650 655 H 786', tone: 'track', dashed: true },
    { d: 'M 514 700 H 620', tone: 'track', dashed: true },
    { d: 'M 200 448 H 176', tone: 'flow' },
    { d: 'M 200 588 H 176', tone: 'flow' },
  ],
  blocks: [
    { x: 90, y: 118, w: 180, h: 40, kind: 'cab', label: '南水北调 48%', status: 'ok' },
    { x: 290, y: 118, w: 180, h: 40, kind: 'cab', label: '密云水库 32%', status: 'ok' },
    { x: 490, y: 118, w: 180, h: 40, kind: 'cab', label: '再生水 12%', status: 'ok' },
    { x: 690, y: 118, w: 180, h: 40, kind: 'cab', label: '应急水源 8%', status: 'ok' },
    { x: 110, y: 210, w: 170, h: 64, kind: 'bld', label: '一水厂 30万m³/d', status: 'ok', hgt: 12 },
    { x: 720, y: 210, w: 170, h: 64, kind: 'bld', label: '二水厂 25万m³/d', status: 'ok', hgt: 12 },
    { x: 820, y: 470, w: 90, h: 60, kind: 'bld', label: '高位水池', status: 'ok', hgt: 8 },
    { x: 66, y: 410, w: 110, h: 56, kind: 'cab', label: '二次供水', status: 'ok' },
    { x: 66, y: 560, w: 110, h: 56, kind: 'cab', label: '大用户 38 户', status: 'ok' },
    { x: 80, y: 846, w: 190, h: 42, kind: 'cab', label: '城北加压站', status: 'ok' },
    { x: 290, y: 846, w: 190, h: 42, kind: 'cab', label: '中环加压站', status: 'ok' },
    { x: 500, y: 846, w: 190, h: 42, kind: 'cab', label: '城南加压站', status: 'ok' },
    { x: 710, y: 846, w: 190, h: 42, kind: 'bld', label: '供水调度中心', status: 'ok', hgt: 6 },
  ],
  nodes: [
    { x: 350, y: 330, label: '0.34 MPa', status: 'ok', r: 5 },
    { x: 650, y: 330, label: '0.31 MPa', status: 'warn', r: 5 },
    { x: 800, y: 600, label: '0.29 MPa', status: 'ok', r: 5 },
    { x: 350, y: 730, label: '0.28 MPa', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '城市供水一张图 · 水源 / 水厂 / 主干环 / DMA 分区', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '管网 1,286 km / DMA 42 个 / 监测点 746', size: 10, tone: 'hint', anchor: 'end' },
    { x: 500, y: 306, text: '主干环 DN1200 · 42 km', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 500, y: 760, text: '次干 DN800 · 620 km', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 470, y: 396, text: '漏损 9.8%', size: 9, tone: 'hint', anchor: 'end' },
    { x: 770, y: 396, text: '漏损 7.4%', size: 9, tone: 'hint', anchor: 'end' },
    { x: 470, y: 596, text: '漏损 6.2%', size: 9, tone: 'hint', anchor: 'end' },
    { x: 770, y: 596, text: '漏损 11.3%', size: 9, tone: 'hint', anchor: 'end' },
    { x: 60, y: 916, text: '日供水 86.4 万 m³ · 出厂压力 0.42 MPa · 管网压力 0.32 MPa · 漏损率 8.2% · 水质综合达标 99.6%', size: 10, tone: 'value' },
  ],
};

/** 供水管网：三级管网 / 阀门 / 漏损定位 */
const WATER_NETWORK: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 932 L 40 932 Z', tone: 'field' },
    { d: 'M 60 830 L 940 830 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 140 190 H 860 V 470 H 140 Z', tone: 'route' },
    { d: 'M 300 190 V 470', tone: 'align', dashed: true },
    { d: 'M 700 190 V 470', tone: 'align', dashed: true },
    { d: 'M 260 250 H 740 V 410 H 260 Z', tone: 'align', dashed: true },
    { d: 'M 60 320 H 140', tone: 'flow' },
    { d: 'M 200 470 V 810', tone: 'flow' },
    { d: 'M 340 470 V 810', tone: 'flow' },
    { d: 'M 500 470 V 810', tone: 'flow' },
    { d: 'M 660 470 V 810', tone: 'flow' },
    { d: 'M 800 470 V 810', tone: 'flow' },
    { d: 'M 200 620 H 300', tone: 'track', dashed: true },
    { d: 'M 340 620 H 440', tone: 'track', dashed: true },
    { d: 'M 500 620 H 600', tone: 'track', dashed: true },
    { d: 'M 660 620 H 760', tone: 'track', dashed: true },
    { d: 'M 800 620 H 900', tone: 'track', dashed: true },
    { d: 'M 200 700 H 300', tone: 'track', dashed: true },
    { d: 'M 340 700 H 440', tone: 'track', dashed: true },
    { d: 'M 500 700 H 600', tone: 'track', dashed: true },
    { d: 'M 660 700 H 760', tone: 'track', dashed: true },
    { d: 'M 800 700 H 900', tone: 'track', dashed: true },
    { d: 'M 200 780 H 280', tone: 'track', dashed: true },
    { d: 'M 340 780 H 420', tone: 'track', dashed: true },
    { d: 'M 500 780 H 580', tone: 'track', dashed: true },
    { d: 'M 660 780 H 740', tone: 'track', dashed: true },
    { d: 'M 800 780 H 880', tone: 'track', dashed: true },
  ],
  blocks: [
    { x: 170, y: 282, w: 120, h: 40, kind: 'cab', label: '调压阀 1#', status: 'ok' },
    { x: 440, y: 282, w: 120, h: 40, kind: 'cab', label: '调压阀 2#', status: 'ok' },
    { x: 710, y: 282, w: 120, h: 40, kind: 'cab', label: '调压阀 3#', status: 'warn' },
    { x: 152, y: 500, w: 96, h: 28, kind: 'cab', label: '阀井 V-12', status: 'ok' },
    { x: 292, y: 500, w: 96, h: 28, kind: 'cab', label: '阀井 V-18', status: 'ok' },
    { x: 452, y: 500, w: 96, h: 28, kind: 'cab', label: '阀井 V-24', status: 'ok' },
    { x: 612, y: 500, w: 96, h: 28, kind: 'cab', label: '阀井 V-31', status: 'warn' },
    { x: 752, y: 500, w: 96, h: 28, kind: 'cab', label: '阀井 V-37', status: 'ok' },
    { x: 80, y: 858, w: 190, h: 34, kind: 'cab', label: '球墨铸铁 620 km', status: 'ok' },
    { x: 290, y: 858, w: 190, h: 34, kind: 'cab', label: 'PE 管 380 km', status: 'ok' },
    { x: 500, y: 858, w: 190, h: 34, kind: 'cab', label: '钢管 180 km', status: 'ok' },
    { x: 710, y: 858, w: 190, h: 34, kind: 'cab', label: '水泥管 106 km', status: 'warn' },
  ],
  nodes: [
    { x: 340, y: 660, label: '漏点 L-07 · 12 m³/h', status: 'fault', r: 6 },
    { x: 660, y: 700, label: '漏点 L-12 · 8 m³/h', status: 'warn', r: 6 },
    { x: 140, y: 380, label: '0.36 MPa', status: 'ok', r: 5 },
    { x: 860, y: 400, label: '0.29 MPa', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '供水管网 · 三级管网 / 阀门 / 漏损定位', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '管网 1,286 km · 阀门井 3,842 · 消火栓 6,120', size: 10, tone: 'hint', anchor: 'end' },
    { x: 500, y: 176, text: '主干环 DN1200 · 42 km · 来水 DN1400', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 500, y: 440, text: '双环联通 · 分区计量 42 区', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 80, y: 842, text: '管材里程 · 管龄结构', size: 10, tone: 'label' },
    { x: 60, y: 914, text: '球墨铸铁 620 km · PE 380 km · 钢管 180 km · 水泥管 106 km · 漏损率 8.2% · 爆管 2 起/月', size: 10, tone: 'value' },
  ],
};

/** 泵站运行：吸水井 / 泵组 / 出水总管 / 变配电 */
const WATER_PUMP: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 932 L 40 932 Z', tone: 'field' },
    { d: 'M 80 300 L 270 300 L 270 640 L 80 640 Z', tone: 'water', label: '吸水井', labelAt: { x: 175, y: 330 } },
    { d: 'M 270 300 L 700 300 L 700 640 L 270 640 Z', tone: 'yard', label: '主泵房 · 4 台卧式离心泵', labelAt: { x: 485, y: 330 } },
    { d: 'M 80 660 L 920 660 L 920 790 L 80 790 Z', tone: 'apron', label: '变配电与变频间', labelAt: { x: 500, y: 690 } },
    { d: 'M 60 830 L 940 830 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 60 470 H 80', tone: 'flow' },
    { d: 'M 270 520 H 300', tone: 'flow' },
    { d: 'M 690 520 H 740', tone: 'flow' },
    { d: 'M 855 264 V 330 H 740 V 600', tone: 'flow' },
    { d: 'M 740 372 V 264 H 790', tone: 'flow' },
    { d: 'M 850 578 H 940', tone: 'flow' },
    { d: 'M 300 600 H 740', tone: 'flow' },
    { d: 'M 348 586 V 600', tone: 'flow' },
    { d: 'M 448 586 V 600', tone: 'flow' },
    { d: 'M 548 586 V 600', tone: 'flow' },
    { d: 'M 648 586 V 600', tone: 'flow' },
  ],
  blocks: [
    { x: 300, y: 400, w: 96, h: 56, kind: 'cab', label: '电机 1#', status: 'ok' },
    { x: 400, y: 400, w: 96, h: 56, kind: 'cab', label: '电机 2#', status: 'ok' },
    { x: 500, y: 400, w: 96, h: 56, kind: 'cab', label: '电机 3#', status: 'ok' },
    { x: 600, y: 400, w: 96, h: 56, kind: 'cab', label: '电机 4#', status: 'ok' },
    { x: 300, y: 476, w: 96, h: 110, kind: 'cab', label: '1# 泵', status: 'ok' },
    { x: 400, y: 476, w: 96, h: 110, kind: 'cab', label: '2# 泵', status: 'ok' },
    { x: 500, y: 476, w: 96, h: 110, kind: 'cab', label: '3# 泵', status: 'ok' },
    { x: 600, y: 476, w: 96, h: 110, kind: 'cab', label: '4# 泵', status: 'idle' },
    { x: 96, y: 380, w: 96, h: 50, kind: 'cab', label: '格栅机', status: 'ok' },
    { x: 790, y: 180, w: 130, h: 84, kind: 'bld', label: '高位水池', status: 'ok', hgt: 8 },
    { x: 700, y: 556, w: 150, h: 44, kind: 'cab', label: '出水阀组', status: 'ok' },
    { x: 96, y: 712, w: 120, h: 46, kind: 'cab', label: '高压柜 10kV', status: 'ok' },
    { x: 232, y: 712, w: 120, h: 46, kind: 'cab', label: '变频 1#', status: 'ok' },
    { x: 368, y: 712, w: 120, h: 46, kind: 'cab', label: '变频 2#', status: 'ok' },
    { x: 504, y: 712, w: 120, h: 46, kind: 'cab', label: '变频 3#', status: 'ok' },
    { x: 640, y: 712, w: 120, h: 46, kind: 'cab', label: '变频 4#', status: 'warn' },
    { x: 776, y: 712, w: 120, h: 46, kind: 'cab', label: '补偿柜', status: 'ok' },
    { x: 80, y: 846, w: 190, h: 42, kind: 'cab', label: '流量 3,200 m³/h', status: 'ok' },
    { x: 290, y: 846, w: 190, h: 42, kind: 'cab', label: '扬程 42 m', status: 'ok' },
    { x: 500, y: 846, w: 190, h: 42, kind: 'cab', label: '轴功率 560 kW', status: 'ok' },
    { x: 710, y: 846, w: 190, h: 42, kind: 'cab', label: '机组效率 82%', status: 'ok' },
  ],
  nodes: [
    { x: 740, y: 470, label: '0.45 MPa', status: 'ok', r: 5 },

  ],
  texts: [
    { x: 60, y: 62, text: '泵站运行 · 吸水井 / 泵组 / 出水总管 / 变配电', size: 11, tone: 'label' },
    { x: 175, y: 612, text: '吸水口 · 淹没深度 2.8 m', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 772, y: 520, text: '出水总管 DN1200', size: 9, tone: 'hint' },
    { x: 940, y: 62, text: '装机 4×900 kW · 3 用 1 备', size: 10, tone: 'hint', anchor: 'end' },
    { x: 96, y: 356, text: '有效容积 2,400 m³ · 液位 3.6 m', size: 9, tone: 'hint' },
    { x: 66, y: 458, text: '来水 DN1400', size: 9, tone: 'hint' },
    { x: 60, y: 916, text: '流量 3,200 m³/h · 扬程 42 m · 轴功率 560 kW · 机组效率 82% · 电耗 0.42 kWh/m³', size: 10, tone: 'value' },
  ],
};

/** 水质监测：取水 / 混凝 / 沉淀 / 过滤 / 消毒 / 出厂 */
const WATER_QUALITY: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 932 L 40 932 Z', tone: 'field' },
    { d: 'M 60 100 L 940 100 L 940 205 L 60 205 Z', tone: 'apron' },
    { d: 'M 90 250 L 250 250 L 250 440 L 90 440 Z', tone: 'water', label: '混凝池', labelAt: { x: 170, y: 278 } },
    { d: 'M 270 250 L 520 250 L 520 440 L 270 440 Z', tone: 'water', label: '平流沉淀池', labelAt: { x: 395, y: 278 } },
    { d: 'M 540 250 L 615 250 L 615 440 L 540 440 Z', tone: 'water', label: '滤池 1#', labelAt: { x: 577, y: 278 } },
    { d: 'M 625 250 L 700 250 L 700 440 L 625 440 Z', tone: 'water', label: '滤池 2#', labelAt: { x: 662, y: 278 } },
    { d: 'M 710 250 L 785 250 L 785 440 L 710 440 Z', tone: 'water', label: '滤池 3#', labelAt: { x: 747, y: 278 } },
    { d: 'M 795 250 L 870 250 L 870 440 L 795 440 Z', tone: 'water', label: '滤池 4#', labelAt: { x: 832, y: 278 } },
    { d: 'M 640 520 L 760 520 L 760 650 L 640 650 Z', tone: 'water', label: '消毒接触池', labelAt: { x: 700, y: 548 } },
    { d: 'M 780 520 L 890 520 L 890 650 L 780 650 Z', tone: 'water', label: '清水池', labelAt: { x: 835, y: 548 } },
    { d: 'M 90 670 L 280 670 L 280 780 L 90 780 Z', tone: 'water', label: '污泥浓缩池', labelAt: { x: 185, y: 698 } },
    { d: 'M 470 670 L 610 670 L 610 780 L 470 780 Z', tone: 'water', label: '回用水池', labelAt: { x: 540, y: 698 } },
    { d: 'M 60 820 L 940 820 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 150 194 V 250', tone: 'flow' },
    { d: 'M 305 194 V 225 H 170 V 250', tone: 'align', dashed: true },
    { d: 'M 250 345 H 270', tone: 'flow' },
    { d: 'M 520 345 H 540', tone: 'flow' },
    { d: 'M 747 440 V 520', tone: 'flow' },
    { d: 'M 760 585 H 780', tone: 'flow' },
    { d: 'M 835 650 V 690', tone: 'flow' },
    { d: 'M 870 722 H 940', tone: 'flow' },
    { d: 'M 270 440 V 670', tone: 'flow' },
    { d: 'M 280 725 H 300', tone: 'flow' },
    { d: 'M 450 722 H 470', tone: 'flow' },
  ],
  blocks: [
    { x: 80, y: 146, w: 140, h: 48, kind: 'cab', label: '取水口', status: 'ok' },
    { x: 240, y: 146, w: 130, h: 48, kind: 'bld', label: '加药间', status: 'ok', hgt: 6 },
    { x: 390, y: 146, w: 100, h: 48, kind: 'cab', label: '混凝剂', status: 'ok' },
    { x: 510, y: 146, w: 100, h: 48, kind: 'cab', label: '助凝剂', status: 'ok' },
    { x: 630, y: 146, w: 100, h: 48, kind: 'cab', label: '消毒剂', status: 'ok' },
    { x: 750, y: 146, w: 130, h: 48, kind: 'cab', label: '活性炭', status: 'ok' },
    { x: 300, y: 540, w: 150, h: 60, kind: 'cab', label: '在线仪表间', status: 'ok' },
    { x: 470, y: 540, w: 150, h: 60, kind: 'cab', label: '化验室', status: 'ok' },
    { x: 300, y: 690, w: 150, h: 64, kind: 'bld', label: '脱水机房', status: 'ok', hgt: 8 },
    { x: 720, y: 690, w: 150, h: 64, kind: 'bld', label: '出厂泵房', status: 'ok', hgt: 8 },
  ],
  nodes: [
    { x: 395, y: 225, label: '在线浊度', status: 'ok', r: 5 },
    { x: 832, y: 225, label: '在线余氯', status: 'ok', r: 5 },
    { x: 700, y: 500, label: '出厂水采样', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '水质监测 · 取水 / 混凝 / 沉淀 / 过滤 / 消毒 / 出厂', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '工艺 30 万 m³/d · 在线仪表 46 台 · 采样点 28', size: 10, tone: 'hint', anchor: 'end' },
    { x: 76, y: 122, text: '取水与加药', size: 10, tone: 'label' },
    { x: 76, y: 838, text: '出厂水质 · 在线仪表实时', size: 10, tone: 'label' },
    { x: 170, y: 306, text: '停留 32 min', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 170, y: 414, text: '絮凝 3 级 · 投矾 18 mg/L', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 395, y: 420, text: '排泥 2 次/日 · 泥量 42 t/d', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 185, y: 730, text: '浓缩 12 h · 出泥 96%', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 540, y: 730, text: '回用 6,800 m³/d', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 395, y: 306, text: '停留 1.8 h · 出水 0.8 NTU', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 700, y: 578, text: '接触 30 min', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 835, y: 578, text: '有效 1.2 万 m³', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 110, y: 868, text: '出厂浊度', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 250, y: 868, text: '余氯', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 390, y: 868, text: 'pH 值', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 530, y: 868, text: '菌落总数', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 670, y: 868, text: '总硬度', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 810, y: 868, text: '耗氧量', size: 10, tone: 'hint', anchor: 'middle' },
    { x: 110, y: 902, text: '0.12 NTU', size: 14, tone: 'value', anchor: 'middle' },
    { x: 250, y: 902, text: '0.42 mg/L', size: 14, tone: 'value', anchor: 'middle' },
    { x: 390, y: 902, text: '7.3', size: 14, tone: 'value', anchor: 'middle' },
    { x: 530, y: 902, text: '＜1 CFU', size: 14, tone: 'value', anchor: 'middle' },
    { x: 670, y: 902, text: '168 mg/L', size: 14, tone: 'value', anchor: 'middle' },
    { x: 810, y: 902, text: '1.2 mg/L', size: 14, tone: 'value', anchor: 'middle' },
  ],
};

/** 巡检工单：四片网格 / 路线 / 点位 / 工单闭环 */
const WATER_WORKORDER: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1220 L 40 1220 Z', tone: 'field' },
    { d: 'M 70 150 L 480 150 L 480 540 L 70 540 Z', tone: 'yard', label: '北片 · 老城管网', labelAt: { x: 275, y: 178 } },
    { d: 'M 500 150 L 930 150 L 930 540 L 500 540 Z', tone: 'water', label: '东片 · 新建城区', labelAt: { x: 715, y: 178 } },
    { d: 'M 70 570 L 480 570 L 480 960 L 70 960 Z', tone: 'forest', label: '中南片 · 工业园', labelAt: { x: 275, y: 598 } },
    { d: 'M 500 570 L 930 570 L 930 960 L 500 960 Z', tone: 'pasture', label: '西片 · 城乡结合', labelAt: { x: 715, y: 598 } },
    { d: 'M 60 1000 L 940 1000 L 940 1200 L 60 1200 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 60 555 H 940', tone: 'road' },
    { d: 'M 490 150 V 960', tone: 'road' },
    { d: 'M 110 230 H 440 V 500 H 110 Z', tone: 'flow', dashed: true },
    { d: 'M 540 230 H 890 V 500 H 540 Z', tone: 'flow', dashed: true },
    { d: 'M 110 650 H 300 V 800 H 440 V 920 H 110 Z', tone: 'flow', dashed: true },
    { d: 'M 540 650 H 890 V 780 H 700 V 920 H 540 Z', tone: 'flow', dashed: true },
    { d: 'M 110 380 H 440', tone: 'track', dashed: true },
    { d: 'M 540 380 H 890', tone: 'track', dashed: true },
    { d: 'M 110 760 H 440', tone: 'track', dashed: true },
    { d: 'M 540 760 H 890', tone: 'track', dashed: true },
    { d: 'M 480 365 H 500', tone: 'flow' },
    { d: 'M 480 785 H 500', tone: 'flow' },
  ],
  blocks: [
    { x: 150, y: 300, w: 110, h: 50, kind: 'cab', label: '泵房 P-01', status: 'ok' },
    { x: 600, y: 300, w: 110, h: 50, kind: 'cab', label: '泵房 P-02', status: 'ok' },
    { x: 170, y: 690, w: 110, h: 50, kind: 'cab', label: '阀室 V-08', status: 'ok' },
    { x: 600, y: 720, w: 110, h: 50, kind: 'cab', label: '调压站 D-02', status: 'ok' },
    { x: 80, y: 1050, w: 190, h: 56, kind: 'cab', label: '待派 6 单', status: 'warn' },
    { x: 290, y: 1050, w: 190, h: 56, kind: 'cab', label: '处理中 9 单', status: 'ok' },
    { x: 500, y: 1050, w: 190, h: 56, kind: 'cab', label: '待复核 4 单', status: 'ok' },
    { x: 710, y: 1050, w: 190, h: 56, kind: 'cab', label: '已闭环 128 单', status: 'ok' },
  ],
  nodes: [
    { x: 300, y: 230, label: '阀井 V-12', status: 'ok', r: 5 },
    { x: 300, y: 500, label: '消火栓 H-08', status: 'ok', r: 5 },
    { x: 180, y: 380, label: '消火栓 H-05', status: 'ok', r: 5 },
    { x: 620, y: 380, label: '阀井 V-24', status: 'ok', r: 5 },
    { x: 330, y: 760, label: '消火栓 H-31', status: 'ok', r: 5 },
    { x: 800, y: 760, label: '阀井 V-45', status: 'ok', r: 5 },
    { x: 700, y: 230, label: '阀井 V-21', status: 'warn', r: 5 },
    { x: 800, y: 500, label: '超期 3 项', status: 'fault', r: 5 },
    { x: 300, y: 650, label: '阀井 V-31', status: 'ok', r: 5 },
    { x: 300, y: 920, label: '缺检 2 项', status: 'warn', r: 5 },
    { x: 700, y: 650, label: '泵房 P-05', status: 'ok', r: 5 },
    { x: 700, y: 920, label: '消火栓 H-22', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '巡检工单 · 四片网格 / 路线 / 点位 / 工单闭环', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '管网 1,286 km · 点位 486 · 巡检员 32 人', size: 10, tone: 'hint', anchor: 'end' },
    { x: 112, y: 222, text: '路线 A · 18 km', size: 9, tone: 'hint' },
    { x: 542, y: 222, text: '路线 B · 22 km', size: 9, tone: 'hint' },
    { x: 112, y: 642, text: '路线 C · 26 km', size: 9, tone: 'hint' },
    { x: 542, y: 642, text: '路线 D · 20 km', size: 9, tone: 'hint' },
    { x: 76, y: 1026, text: '工单闭环 · 今日 147 单', size: 10, tone: 'label' },
    { x: 60, y: 1180, text: '巡检里程 386 km · 到位率 97.4% · 平均处置 42 min · 超期 3 单 · 隐患 12 处', size: 10, tone: 'value' },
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
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1000 L 40 1000 Z', tone: 'field' },
    { d: 'M 60 110 L 940 110 L 940 302 L 60 302 Z', tone: 'water', label: '主航道 · 水深 16.5 m', labelAt: { x: 250, y: 146 } },
    { d: 'M 700 124 L 930 124 L 930 268 L 700 268 Z', tone: 'field', label: '锚地 · 待泊 3 艘', labelAt: { x: 815, y: 148 } },
    { d: 'M 70 470 L 220 470 L 220 640 L 70 640 Z', tone: 'yard', label: 'A 区 76%', labelAt: { x: 145, y: 500 } },
    { d: 'M 240 470 L 390 470 L 390 640 L 240 640 Z', tone: 'yard', label: 'B 区 89%', labelAt: { x: 315, y: 500 } },
    { d: 'M 410 470 L 560 470 L 560 640 L 410 640 Z', tone: 'yard', label: 'C 区 63%', labelAt: { x: 485, y: 500 } },
    { d: 'M 580 470 L 730 470 L 730 640 L 580 640 Z', tone: 'yard', label: 'D 区 60%', labelAt: { x: 655, y: 500 } },
    { d: 'M 750 470 L 920 470 L 920 640 L 750 640 Z', tone: 'yard', label: 'E 区 93%', labelAt: { x: 835, y: 500 } },
    { d: 'M 70 660 L 270 660 L 270 750 L 70 750 Z', tone: 'yard', label: '危险品 · 受控', labelAt: { x: 170, y: 692 } },
    { d: 'M 290 660 L 490 660 L 490 750 L 290 750 Z', tone: 'yard', label: '冷藏箱区 240 插位', labelAt: { x: 390, y: 692 } },
    { d: 'M 510 660 L 670 660 L 670 750 L 510 750 Z', tone: 'yard', label: '查验场', labelAt: { x: 590, y: 692 } },
    { d: 'M 690 660 L 920 660 L 920 750 L 690 750 Z', tone: 'apron', label: '铁路装卸线 · 2 股', labelAt: { x: 805, y: 692 } },
    { d: 'M 60 846 L 940 846 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    // 码头岸线
    { d: 'M 60 310 H 940', tone: 'route' },
    // 港区道路：前沿路 + 后方环库路（闭环会读成面板边框，改为两条横向路）
    { d: 'M 62 442 H 938', tone: 'route' },
    { d: 'M 62 776 H 938', tone: 'route' },
    // 箱区贝位线（按区段断开，避免横线跨过堆场间隙）
    { d: 'M 80 530 H 210 M 80 575 H 210 M 80 620 H 210', tone: 'track', dashed: true },
    { d: 'M 250 530 H 380 M 250 575 H 380 M 250 620 H 380', tone: 'track', dashed: true },
    { d: 'M 420 530 H 550 M 420 575 H 550 M 420 620 H 550', tone: 'track', dashed: true },
    { d: 'M 590 530 H 720 M 590 575 H 720 M 590 620 H 720', tone: 'track', dashed: true },
    { d: 'M 760 530 H 910 M 760 575 H 910 M 760 620 H 910', tone: 'track', dashed: true },
    { d: 'M 80 700 H 660', tone: 'track', dashed: true },
    // 铁路双股
    { d: 'M 700 706 H 910', tone: 'track' },
    { d: 'M 700 726 H 910', tone: 'track' },
    // 闸口 / 调度引道
    { d: 'M 145 776 V 800', tone: 'road' },
    { d: 'M 845 776 V 800', tone: 'road' },
  ],
  blocks: [
    { x: 70, y: 326, w: 165, h: 56, kind: 'bld', label: '1# 泊位 8 台', status: 'ok', hgt: 6 },
    { x: 245, y: 326, w: 165, h: 56, kind: 'bld', label: '2# 泊位 8 台', status: 'ok', hgt: 6 },
    { x: 420, y: 326, w: 165, h: 56, kind: 'bld', label: '3# 泊位 7 台', status: 'ok', hgt: 6 },
    { x: 595, y: 326, w: 165, h: 56, kind: 'bld', label: '4# 泊位 7 台', status: 'ok', hgt: 6 },
    { x: 770, y: 326, w: 150, h: 56, kind: 'bld', label: '5# 泊位 6 台', status: 'idle', hgt: 6 },
    { x: 70, y: 800, w: 150, h: 44, kind: 'cab', label: '闸口 3 通道', status: 'ok' },
    { x: 760, y: 800, w: 170, h: 44, kind: 'bld', label: '生产调度中心', status: 'ok', hgt: 8 },
    { x: 70, y: 858, w: 200, h: 44, kind: 'cab', label: '在泊 5 艘', status: 'ok' },
    { x: 290, y: 858, w: 200, h: 44, kind: 'cab', label: '今日 4.6 万 TEU', status: 'ok' },
    { x: 510, y: 858, w: 200, h: 44, kind: 'cab', label: '堆场 73%', status: 'ok' },
    { x: 730, y: 858, w: 190, h: 44, kind: 'cab', label: '岸桥 32/36', status: 'ok' },
  ],
  nodes: [
    { x: 740, y: 196, label: 'MV 长荣恒星', status: 'idle', r: 5 },
    { x: 740, y: 222, label: 'MV 马士基', status: 'idle', r: 5 },
    { x: 740, y: 250, label: 'MV 东方宁波', status: 'idle', r: 5 },
    { x: 300, y: 252, label: 'MV 中远希望', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '港口总览 · 岸线泊位 / 箱区 / 闸口 / 铁路', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '5 个泊位 · 在泊 5 艘 · 岸桥 32/36 · 集卡 128 台', size: 10, tone: 'hint', anchor: 'end' },
    { x: 930, y: 290, text: '潮位 +2.3 m · 涌浪 0.6 m · 能见度 8 km', size: 9, tone: 'hint', anchor: 'end' },
    { x: 60, y: 916, text: '今日吞吐 4.6 万 TEU · 在泊 5 艘 · 岸桥台时 28.4 箱/h · 堆场 73% · 集卡周转 28 min', size: 10, tone: 'value' },
  ],
};

/** 泊位计划：靠泊窗口 / 船舶 / 取箱 */
const PORT_BERTH: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1000 L 40 1000 Z', tone: 'field' },
    { d: 'M 60 110 L 940 110 L 940 300 L 60 300 Z', tone: 'water', label: '泊位前沿 · 水深 16.5 m', labelAt: { x: 250, y: 146 } },
    { d: 'M 640 130 L 930 130 L 930 278 L 640 278 Z', tone: 'field', label: '锚地 · 待泊 3 艘', labelAt: { x: 785, y: 148 } },
    { d: 'M 60 320 L 940 320 L 940 440 L 60 440 Z', tone: 'apron' },
    { d: 'M 60 470 L 940 470 L 940 600 L 60 600 Z', tone: 'apron', label: '后方堆场 · 取箱区', labelAt: { x: 150, y: 500 } },
    { d: 'M 60 660 L 940 660 L 940 900 L 60 900 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 60 314 H 940', tone: 'route' },
    // 泊位分隔
    { d: 'M 237 322 V 438', tone: 'align', dashed: true },
    { d: 'M 412 322 V 438', tone: 'align', dashed: true },
    { d: 'M 587 322 V 438', tone: 'align', dashed: true },
    { d: 'M 762 322 V 438', tone: 'align', dashed: true },
    // 取箱道
    { d: 'M 152 440 V 470', tone: 'road' },
    { d: 'M 327 440 V 470', tone: 'road' },
    { d: 'M 502 440 V 470', tone: 'road' },
    { d: 'M 677 440 V 470', tone: 'road' },
    { d: 'M 852 440 V 470', tone: 'road' },
    // 泊位 → 后方取箱
    { d: 'M 152 444 V 486', tone: 'flow' },
    { d: 'M 327 444 V 486', tone: 'flow' },
    { d: 'M 502 444 V 486', tone: 'flow' },
    { d: 'M 677 444 V 486', tone: 'flow' },
    { d: 'M 852 444 V 486', tone: 'flow' },
    // 计划时间轴网格
    { d: 'M 266 672 V 880', tone: 'align', dashed: true },
    { d: 'M 393 672 V 880', tone: 'align', dashed: true },
    { d: 'M 520 672 V 880', tone: 'align', dashed: true },
    { d: 'M 646 672 V 880', tone: 'align', dashed: true },
    { d: 'M 773 672 V 880', tone: 'align', dashed: true },
    { d: 'M 900 672 V 880', tone: 'align', dashed: true },
  ],
  blocks: [
    { x: 80, y: 336, w: 145, h: 54, kind: 'bld', label: '中远希望', status: 'ok', hgt: 10 },
    { x: 255, y: 336, w: 145, h: 54, kind: 'bld', label: '长荣恒星', status: 'ok', hgt: 10 },
    { x: 430, y: 336, w: 145, h: 54, kind: 'bld', label: '马士基', status: 'idle', hgt: 10 },
    { x: 605, y: 336, w: 145, h: 54, kind: 'bld', label: '东方宁波', status: 'idle', hgt: 10 },
    { x: 780, y: 336, w: 145, h: 54, kind: 'bld', label: '地中海莱拉', status: 'idle', hgt: 10 },
    { x: 70, y: 490, w: 200, h: 86, kind: 'cab', label: 'A/B 区 取箱', status: 'ok' },
    { x: 290, y: 490, w: 200, h: 86, kind: 'cab', label: 'C 区 取箱', status: 'ok' },
    { x: 510, y: 490, w: 200, h: 86, kind: 'cab', label: 'D 区 取箱', status: 'ok' },
    { x: 730, y: 490, w: 200, h: 86, kind: 'cab', label: '闸口 直提', status: 'ok' },
    { x: 404, y: 700, w: 320, h: 24, kind: 'cab', label: '1# 08:20 → 18:40', status: 'ok' },
    { x: 525, y: 734, w: 375, h: 24, kind: 'cab', label: '2# 12:10 → 次日 02:30', status: 'ok' },
    { x: 607, y: 768, w: 293, h: 24, kind: 'cab', label: '3# 14:45 → 次日 06:10', status: 'idle' },
    { x: 663, y: 802, w: 237, h: 24, kind: 'cab', label: '4# 16:30 → 次日 09:00', status: 'idle' },
  ],
  nodes: [
    { x: 680, y: 196, label: 'MV 长荣恒星', status: 'idle', r: 5 },
    { x: 680, y: 226, label: 'MV 马士基', status: 'idle', r: 5 },
    { x: 680, y: 256, label: 'MV 东方宁波', status: 'idle', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '泊位计划 · 靠泊窗口 / 船舶 / 取箱', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '在泊 5 艘 · 待泊 3 艘 · 平均等泊 2.4 h', size: 10, tone: 'hint', anchor: 'end' },
    { x: 930, y: 292, text: '潮位 +2.3 m · 允许靠泊窗口 04:00—10:00', size: 9, tone: 'hint', anchor: 'end' },
    { x: 82, y: 412, text: '08:20 靠泊', size: 9, tone: 'hint' },
    { x: 257, y: 412, text: '12:10 靠泊', size: 9, tone: 'hint' },
    { x: 432, y: 412, text: '14:45 靠泊', size: 9, tone: 'hint' },
    { x: 607, y: 412, text: '16:30 靠泊', size: 9, tone: 'hint' },
    { x: 782, y: 412, text: '次日 02:00', size: 9, tone: 'hint' },
    { x: 70, y: 644, text: '泊位占用 · 未来 24 h', size: 9, tone: 'hint' },
    { x: 140, y: 676, text: '00:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 266, y: 676, text: '04:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 393, y: 676, text: '08:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 520, y: 676, text: '12:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 646, y: 676, text: '16:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 773, y: 676, text: '20:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 900, y: 676, text: '24:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 140, y: 858, text: '5# 泊位 次日 02:00 计划靠泊 · 配载已完成', size: 9, tone: 'hint' },
    { x: 60, y: 936, text: '今日靠泊 5 艘 · 装卸 6,840 TEU · 平均在泊 8.4 h · 等泊 2.4 h · 准班率 94%', size: 10, tone: 'value' },
  ],
};

/** 岸桥作业：船舶贝位 / 岸桥 / 集卡 / 落箱区 */
const PORT_CRANE: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1000 L 40 1000 Z', tone: 'field' },
    { d: 'M 60 110 L 940 110 L 940 336 L 60 336 Z', tone: 'water', label: '泊位前沿 · 船舶作业面', labelAt: { x: 200, y: 132 } },
    { d: 'M 60 360 L 940 360 L 940 596 L 60 596 Z', tone: 'apron' },
    { d: 'M 60 600 L 940 600 L 940 724 L 60 724 Z', tone: 'apron' },
    { d: 'M 60 800 L 940 800 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 60 336 H 940', tone: 'route' },
    { d: 'M 60 420 H 940', tone: 'route' },
    { d: 'M 60 470 H 940', tone: 'road' },
    { d: 'M 60 520 H 940', tone: 'road' },
    // 岸桥抓取流向
    { d: 'M 205 296 V 272', tone: 'flow' },
    { d: 'M 395 296 V 272', tone: 'flow' },
    { d: 'M 585 296 V 272', tone: 'flow' },
    { d: 'M 775 296 V 272', tone: 'flow' },
    { d: 'M 205 356 V 400', tone: 'flow' },
    { d: 'M 395 356 V 400', tone: 'flow' },
    { d: 'M 585 356 V 400', tone: 'flow' },
    { d: 'M 775 356 V 400', tone: 'flow' },
    // 集卡 → 落箱区
    { d: 'M 205 545 V 620', tone: 'flow' },
    { d: 'M 505 545 V 620', tone: 'flow' },
    { d: 'M 805 545 V 620', tone: 'flow' },
  ],
  blocks: [
    { x: 100, y: 150, w: 740, h: 116, kind: 'bld', label: 'MV COSCO ARIES · 舱内 6 层 / 甲板 4 层', status: 'ok', hgt: 16 },
    { x: 130, y: 196, w: 150, h: 56, kind: 'cab', label: 'BAY 18', status: 'ok' },
    { x: 320, y: 196, w: 150, h: 56, kind: 'cab', label: 'BAY 20', status: 'ok' },
    { x: 510, y: 196, w: 150, h: 56, kind: 'cab', label: 'BAY 22', status: 'ok' },
    { x: 700, y: 196, w: 150, h: 56, kind: 'cab', label: 'BAY 24', status: 'idle' },
    { x: 130, y: 300, w: 150, h: 54, kind: 'bld', label: 'QC01', status: 'ok', hgt: 18 },
    { x: 320, y: 300, w: 150, h: 54, kind: 'bld', label: 'QC04', status: 'ok', hgt: 18 },
    { x: 510, y: 300, w: 150, h: 54, kind: 'bld', label: 'QC09', status: 'ok', hgt: 18 },
    { x: 700, y: 300, w: 150, h: 54, kind: 'bld', label: 'QC12', status: 'idle', hgt: 18 },
    { x: 100, y: 404, w: 92, h: 30, kind: 'bus', label: 'T-102', status: 'ok' },
    { x: 240, y: 404, w: 92, h: 30, kind: 'bus', label: 'T-118', status: 'ok' },
    { x: 380, y: 454, w: 92, h: 30, kind: 'bus', label: 'T-126', status: 'ok' },
    { x: 520, y: 404, w: 92, h: 30, kind: 'bus', label: 'T-133', status: 'ok' },
    { x: 660, y: 454, w: 92, h: 30, kind: 'bus', label: 'T-141', status: 'ok' },
    { x: 800, y: 404, w: 92, h: 30, kind: 'bus', label: 'T-147', status: 'idle' },
    { x: 70, y: 620, w: 270, h: 96, kind: 'cab', label: 'A/B 区 落箱 320', status: 'ok' },
    { x: 370, y: 620, w: 270, h: 96, kind: 'cab', label: 'C 区 落箱 286', status: 'ok' },
    { x: 670, y: 620, w: 270, h: 96, kind: 'cab', label: '空箱区 回空 124', status: 'idle' },
    { x: 70, y: 846, w: 200, h: 50, kind: 'cab', label: '台时 28.4 箱/h', status: 'ok' },
    { x: 290, y: 846, w: 200, h: 50, kind: 'cab', label: '在役 18/20', status: 'ok' },
    { x: 510, y: 846, w: 200, h: 50, kind: 'cab', label: '中断 1 次', status: 'warn' },
    { x: 730, y: 846, w: 190, h: 50, kind: 'cab', label: '在港 6 艘', status: 'ok' },
  ],
  nodes: [
    { x: 380, y: 552, label: '集卡排队 6 台', status: 'warn', r: 5 },
    { x: 620, y: 556, label: '超限箱 1 台', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '岸桥作业 · 船舶贝位 / 岸桥 / 集卡 / 落箱', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '在役 18/20 · 平均台时 28.4 箱/h', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 568, text: '集卡通道 · 3 车道单向 · 限速 25 km/h', size: 9, tone: 'hint' },
    { x: 60, y: 782, text: '单机循环 4.2 min · 岸桥—集卡匹配 1:4 · 落箱等待 3.6 min', size: 9, tone: 'hint' },
    { x: 60, y: 916, text: '今日装卸 6,840 TEU · 单机台时 28.4 箱/h · 平均在泊 8.4 h · 集卡周转 28 min', size: 10, tone: 'value' },
  ],
};

/** 堆场管理：箱区贝位 / 堆高 / 提箱道 */
const PORT_YARD: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1000 L 40 1000 Z', tone: 'field' },
    { d: 'M 70 150 L 340 150 L 340 450 L 70 450 Z', tone: 'yard', label: 'A 区 · 76%', labelAt: { x: 205, y: 182 } },
    { d: 'M 370 150 L 640 150 L 640 450 L 370 450 Z', tone: 'yard', label: 'B 区 · 89%', labelAt: { x: 505, y: 182 } },
    { d: 'M 670 150 L 940 150 L 940 450 L 670 450 Z', tone: 'yard', label: 'C 区 · 63%', labelAt: { x: 805, y: 182 } },
    { d: 'M 70 480 L 340 480 L 340 720 L 70 720 Z', tone: 'yard', label: 'D 区 · 60%', labelAt: { x: 205, y: 512 } },
    { d: 'M 370 480 L 640 480 L 640 720 L 370 720 Z', tone: 'yard', label: 'E 区 · 93%', labelAt: { x: 505, y: 512 } },
    { d: 'M 670 480 L 790 480 L 790 720 L 670 720 Z', tone: 'yard', label: '危险品', labelAt: { x: 730, y: 512 } },
    { d: 'M 810 480 L 940 480 L 940 720 L 810 720 Z', tone: 'yard', label: '冷藏 240 插位', labelAt: { x: 875, y: 512 } },
    { d: 'M 60 750 L 940 750 L 940 830 L 60 830 Z', tone: 'apron', label: '提箱道 · 3 车道', labelAt: { x: 700, y: 812 } },
    { d: 'M 60 842 L 940 842 L 940 928 L 60 928 Z', tone: 'apron' },
  ],
  paths: [
    // 贝位线按箱区分段
    { d: 'M 80 310 H 330 M 80 370 H 330 M 80 430 H 330', tone: 'track', dashed: true },
    { d: 'M 380 310 H 630 M 380 370 H 630 M 380 430 H 630', tone: 'track', dashed: true },
    { d: 'M 680 310 H 930 M 680 370 H 930 M 680 430 H 930', tone: 'track', dashed: true },
    { d: 'M 80 560 H 330 M 80 620 H 330 M 80 680 H 330', tone: 'track', dashed: true },
    { d: 'M 380 560 H 630 M 380 620 H 630 M 380 680 H 630', tone: 'track', dashed: true },
    { d: 'M 680 560 H 930 M 680 620 H 930 M 680 680 H 930', tone: 'track', dashed: true },
    { d: 'M 70 790 H 930', tone: 'route' },
    // 提箱流向
    { d: 'M 205 750 V 726', tone: 'flow' },
    { d: 'M 505 750 V 726', tone: 'flow' },
    { d: 'M 875 750 V 726', tone: 'flow' },
  ],
  blocks: [
    { x: 95, y: 255, w: 80, h: 24, kind: 'cab', label: 'A12 4层', status: 'ok' },
    { x: 215, y: 255, w: 80, h: 24, kind: 'cab', label: 'A18 3层', status: 'ok' },
    { x: 395, y: 255, w: 80, h: 24, kind: 'cab', label: 'B04 4层', status: 'ok' },
    { x: 515, y: 255, w: 80, h: 24, kind: 'cab', label: 'B09 4层', status: 'ok' },
    { x: 695, y: 255, w: 80, h: 24, kind: 'cab', label: 'C02 3层', status: 'ok' },
    { x: 815, y: 255, w: 80, h: 24, kind: 'cab', label: 'C06 2层', status: 'ok' },
    { x: 95, y: 585, w: 80, h: 24, kind: 'cab', label: 'D01 3层', status: 'ok' },
    { x: 215, y: 585, w: 80, h: 24, kind: 'cab', label: 'D06 4层', status: 'ok' },
    { x: 395, y: 585, w: 80, h: 24, kind: 'cab', label: 'E11 4层', status: 'warn' },
    { x: 515, y: 585, w: 80, h: 24, kind: 'cab', label: 'E14 4层', status: 'warn' },
    { x: 690, y: 585, w: 80, h: 24, kind: 'cab', label: 'DG-1 2层', status: 'ok' },
    { x: 822, y: 585, w: 88, h: 24, kind: 'cab', label: 'RF-1 3层', status: 'ok' },
    { x: 95, y: 756, w: 110, h: 32, kind: 'cab', label: 'RTG01', status: 'ok' },
    { x: 235, y: 756, w: 110, h: 32, kind: 'cab', label: 'RTG02', status: 'ok' },
    { x: 375, y: 756, w: 110, h: 32, kind: 'cab', label: 'RTG03', status: 'ok' },
    { x: 70, y: 850, w: 180, h: 46, kind: 'cab', label: '闸口', status: 'ok' },
    { x: 280, y: 850, w: 180, h: 46, kind: 'cab', label: '查验场', status: 'ok' },
    { x: 490, y: 850, w: 180, h: 46, kind: 'cab', label: '提箱受理', status: 'ok' },
    { x: 700, y: 850, w: 200, h: 46, kind: 'bld', label: '堆场调度', status: 'ok', hgt: 8 },
  ],
  nodes: [
    { x: 240, y: 340, label: '翻箱 6 箱', status: 'warn', r: 5 },
    { x: 540, y: 340, label: '翻箱 4 箱', status: 'warn', r: 5 },
    { x: 540, y: 650, label: '超堆期 12 箱', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '堆场管理 · 箱区贝位 / 堆高 / 提箱道', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '总堆存 6,540 TEU · 利用率 73%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 70, y: 470, text: '堆高上限 4 层 · 平均堆存 4.2 天 · 翻箱率 8.6%', size: 9, tone: 'hint' },
    { x: 60, y: 922, text: 'A—E 区 6,540 TEU · 危险品 86 TEU · 冷藏 240 插位 · 提箱等待 26 min · 翻箱率 8.6%', size: 10, tone: 'value' },
  ],
};

/** 集卡调度：港区路网 / 闸口 / 场桥 */
const PORT_TRUCK: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1000 L 40 1000 Z', tone: 'field' },
    { d: 'M 60 110 L 940 110 L 940 200 L 60 200 Z', tone: 'apron' },
    { d: 'M 200 300 L 500 300 L 500 490 L 200 490 Z', tone: 'yard', label: 'A/B 箱区', labelAt: { x: 350, y: 332 } },
    { d: 'M 560 300 L 900 300 L 900 490 L 560 490 Z', tone: 'yard', label: 'C/D 箱区', labelAt: { x: 730, y: 332 } },
    { d: 'M 60 560 L 170 560 L 170 860 L 60 860 Z', tone: 'apron', label: '闸口', labelAt: { x: 115, y: 600 } },
    { d: 'M 200 600 L 500 600 L 500 750 L 200 750 Z', tone: 'apron', label: '查验场', labelAt: { x: 350, y: 632 } },
    { d: 'M 560 600 L 700 600 L 700 700 L 560 700 Z', tone: 'apron', label: '加油站', labelAt: { x: 630, y: 632 } },
    { d: 'M 740 600 L 900 600 L 900 700 L 740 700 Z', tone: 'apron', label: '维修车间', labelAt: { x: 820, y: 632 } },
    { d: 'M 40 1010 L 960 1010 L 960 1220 L 40 1220 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 120 250 H 890 V 800 H 120 Z', tone: 'route' },
    { d: 'M 215 360 H 485 M 215 400 H 485 M 215 440 H 485', tone: 'track', dashed: true },
    { d: 'M 575 360 H 885 M 575 400 H 885 M 575 440 H 885', tone: 'track', dashed: true },
    { d: 'M 350 250 V 300', tone: 'road' },
    { d: 'M 730 250 V 300', tone: 'road' },
    { d: 'M 350 490 V 600', tone: 'road' },
    { d: 'M 630 490 V 600', tone: 'road' },
    { d: 'M 120 700 H 200', tone: 'road' },
    { d: 'M 880 700 H 900', tone: 'road' },
    // 集卡流向
    { d: 'M 350 180 V 240', tone: 'flow' },
    { d: 'M 730 180 V 240', tone: 'flow' },
    { d: 'M 170 720 V 800', tone: 'flow' },
  ],
  blocks: [
    { x: 150, y: 128, w: 140, h: 40, kind: 'cab', label: 'QC01', status: 'ok' },
    { x: 330, y: 128, w: 140, h: 40, kind: 'cab', label: 'QC04', status: 'ok' },
    { x: 510, y: 128, w: 140, h: 40, kind: 'cab', label: 'QC09', status: 'ok' },
    { x: 690, y: 128, w: 140, h: 40, kind: 'cab', label: 'QC12', status: 'idle' },
    { x: 66, y: 650, w: 98, h: 40, kind: 'cab', label: '通道 1', status: 'ok' },
    { x: 66, y: 700, w: 98, h: 40, kind: 'cab', label: '通道 2', status: 'ok' },
    { x: 66, y: 750, w: 98, h: 40, kind: 'cab', label: '通道 3', status: 'idle' },
    { x: 210, y: 650, w: 120, h: 40, kind: 'cab', label: '查验 1', status: 'ok' },
    { x: 350, y: 650, w: 120, h: 40, kind: 'cab', label: '查验 2', status: 'ok' },
    { x: 210, y: 706, w: 120, h: 36, kind: 'cab', label: '待检 12 台', status: 'warn' },
    { x: 570, y: 650, w: 120, h: 40, kind: 'cab', label: '加油 1', status: 'ok' },
    { x: 570, y: 700, w: 120, h: 40, kind: 'cab', label: '加油 2', status: 'ok' },
    { x: 755, y: 650, w: 130, h: 40, kind: 'cab', label: '维修 1', status: 'ok' },
    { x: 755, y: 706, w: 130, h: 40, kind: 'bld', label: '调度中心', status: 'ok', hgt: 8 },
    { x: 70, y: 860, w: 260, h: 80, kind: 'cab', label: '充电桩 12/16', status: 'ok' },
    { x: 350, y: 860, w: 260, h: 80, kind: 'cab', label: '停车区 76%', status: 'ok' },
    { x: 630, y: 860, w: 290, h: 80, kind: 'cab', label: '空箱堆场 42%', status: 'ok' },
    { x: 70, y: 1050, w: 200, h: 64, kind: 'cab', label: '在途 128 台', status: 'ok' },
    { x: 290, y: 1050, w: 200, h: 64, kind: 'cab', label: '周转 28 min', status: 'ok' },
    { x: 510, y: 1050, w: 200, h: 64, kind: 'cab', label: '闸口 3,240 车', status: 'ok' },
    { x: 730, y: 1050, w: 190, h: 64, kind: 'cab', label: '超时 2 台', status: 'warn' },
  ],
  nodes: [
    { x: 400, y: 250, label: 'T-102 重载', status: 'ok', r: 5 },
    { x: 545, y: 250, label: 'T-118 空返', status: 'ok', r: 5 },
    { x: 400, y: 800, label: 'T-126 排队', status: 'warn', r: 6 },
    { x: 120, y: 520, label: 'T-133 待检', status: 'ok', r: 5 },
    { x: 700, y: 800, label: 'T-141 加油', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '集卡调度 · 港区路网 / 闸口 / 场桥 / 加油', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '在途 128 台 · 平均周转 28 min · 超时 2 台', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 192, text: '码头前沿 · 岸桥 18 台 · 单机 28.4 箱/h', size: 9, tone: 'hint' },
    { x: 60, y: 975, text: '闸口 3 通道 · 单通道 220 车/h · 排队 6 台 · 等待 5.4 min · 环路单向 3 车道 限速 30 km/h', size: 9, tone: 'hint' },
    { x: 60, y: 1160, text: '今日集卡任务 1,046 次 · 平均周转 28 min · 闸口通过 3,240 车 · 翻箱 12 次 · 超时 2 台', size: 10, tone: 'value' },
    { x: 60, y: 1200, text: '岸桥 18 台作业 · 场桥 48 台 · 集卡 128 台在途 · 平均空驶 8.2 min', size: 10, tone: 'value' },
  ],
};
/* ============================================================
 * 智慧机场：空港五页
 *  - airport-overview  机场总览：双跑道 / 联络道 / 航站楼指廊 / 近远机位 / 陆侧
 *  - airport-flight    航班动态：进近排序 / 跑道 / 起飞队列 / 航班波 / 延误
 *  - airport-stand     机位资源：机位排布 / 指廊 / 卫星厅 / 摆渡 / 陆侧
 *  - airport-baggage   行李系统：值机岛 / 安检 / 分拣环 / 滑槽 / 转盘
 *  - airport-apron     场面监视：机位 / 服务道 / 车辆 / 围界 / 事件
 * 五页统一竖版 1000×1280；M 页内容止于 y≈930，T 页（场面监视）铺到 1220。
 * ============================================================ */

/** 机场总览：双跑道 / 航站楼 / 机位 / 陆侧一张图 */
const AIRPORT_OVERVIEW: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 940 L 40 940 Z', tone: 'field' },
    { d: 'M 60 320 L 940 320 L 940 600 L 60 600 Z', tone: 'apron' },
    { d: 'M 60 900 L 940 900 L 940 932 L 60 932 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 60 190 H 940', tone: 'road' },
    { d: 'M 60 300 H 940', tone: 'road' },
    { d: 'M 160 170 V 210 M 500 170 V 210 M 840 170 V 210', tone: 'road' },
    { d: 'M 160 270 V 300 M 500 270 V 300 M 840 270 V 300', tone: 'road' },
    { d: 'M 62 452 H 938', tone: 'route' },
    { d: 'M 62 700 H 938', tone: 'route' },
  ],
  blocks: [
    { x: 60, y: 110, w: 880, h: 60, kind: 'runway', label: '18L / 36R · 3,800 m' },
    { x: 60, y: 210, w: 880, h: 60, kind: 'runway', label: '18R / 36L · 3,200 m' },
    { x: 70, y: 336, w: 96, h: 46, kind: 'cab', label: 'A01', status: 'ok' },
    { x: 178, y: 336, w: 96, h: 46, kind: 'cab', label: 'A02', status: 'ok' },
    { x: 286, y: 336, w: 96, h: 46, kind: 'cab', label: 'A03', status: 'ok' },
    { x: 394, y: 336, w: 96, h: 46, kind: 'cab', label: 'A04', status: 'warn' },
    { x: 502, y: 336, w: 96, h: 46, kind: 'cab', label: 'A05', status: 'ok' },
    { x: 610, y: 336, w: 96, h: 46, kind: 'cab', label: 'A06', status: 'ok' },
    { x: 718, y: 336, w: 96, h: 46, kind: 'cab', label: 'A07', status: 'idle' },
    { x: 826, y: 336, w: 96, h: 46, kind: 'cab', label: 'A08', status: 'idle' },
    { x: 70, y: 392, w: 96, h: 46, kind: 'cab', label: 'B01', status: 'ok' },
    { x: 178, y: 392, w: 96, h: 46, kind: 'cab', label: 'B02', status: 'ok' },
    { x: 286, y: 392, w: 96, h: 46, kind: 'cab', label: 'B03', status: 'idle' },
    { x: 394, y: 392, w: 96, h: 46, kind: 'cab', label: 'B04', status: 'ok' },
    { x: 502, y: 392, w: 96, h: 46, kind: 'cab', label: 'B05', status: 'ok' },
    { x: 610, y: 392, w: 96, h: 46, kind: 'cab', label: 'B06', status: 'idle' },
    { x: 718, y: 392, w: 96, h: 46, kind: 'cab', label: 'B07', status: 'ok' },
    { x: 826, y: 392, w: 96, h: 46, kind: 'cab', label: 'B08', status: 'idle' },
    { x: 70, y: 480, w: 210, h: 50, kind: 'cab', label: '远机位 C01—C09', status: 'idle' },
    { x: 300, y: 480, w: 210, h: 50, kind: 'cab', label: '远机位 C10—C18', status: 'idle' },
    { x: 530, y: 480, w: 210, h: 50, kind: 'cab', label: '远机位 C19—C27', status: 'idle' },
    { x: 770, y: 500, w: 60, h: 36, kind: 'bld', label: '塔台', status: 'ok', hgt: 30 },
    { x: 850, y: 480, w: 80, h: 40, kind: 'bld', label: '货运', status: 'ok', hgt: 8 },
    { x: 110, y: 580, w: 170, h: 70, kind: 'bld', label: 'A 指廊', status: 'ok', hgt: 14 },
    { x: 300, y: 560, w: 400, h: 100, kind: 'bld', label: 'T2 航站楼 · 42 廊桥', status: 'ok', hgt: 26 },
    { x: 720, y: 580, w: 170, h: 70, kind: 'bld', label: 'B 指廊', status: 'ok', hgt: 14 },
    { x: 70, y: 716, w: 180, h: 52, kind: 'bld', label: 'P1 停车楼', status: 'ok', hgt: 12 },
    { x: 270, y: 716, w: 130, h: 52, kind: 'bld', label: '机场快轨', status: 'ok', hgt: 6 },
    { x: 420, y: 716, w: 180, h: 52, kind: 'cab', label: '出租车蓄车', status: 'idle' },
    { x: 620, y: 716, w: 140, h: 52, kind: 'cab', label: '大巴 / 网约', status: 'idle' },
    { x: 780, y: 716, w: 140, h: 52, kind: 'bld', label: '空港酒店', status: 'ok', hgt: 18 },
    { x: 70, y: 800, w: 220, h: 78, kind: 'bld', label: '货运库 2 万 t', status: 'ok', hgt: 14 },
    { x: 310, y: 800, w: 160, h: 78, kind: 'bld', label: '机务 2 机库', status: 'ok', hgt: 16 },
    { x: 490, y: 800, w: 150, h: 78, kind: 'bld', label: '油库 8 罐', status: 'ok', hgt: 8 },
    { x: 660, y: 800, w: 140, h: 78, kind: 'bld', label: '消防站', status: 'ok', hgt: 10 },
    { x: 820, y: 800, w: 110, h: 78, kind: 'cab', label: '除冰坪 6 位', status: 'idle' },
  ],
  nodes: [
    { x: 200, y: 190, label: '排队 4 架', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '机场总览 · 跑道 / 航站楼 / 机位 / 货运', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '2 条跑道 · 近机位 96 · 远机位 108 · 今日 486 班', size: 10, tone: 'hint', anchor: 'end' },
    { x: 72, y: 918, text: '近机位 96 占用 72 · 远机位 108 占用 96 · 放行 91% · 旅客 6.8 万 · 待除冰 2 架', size: 9, tone: 'hint' },
  ],
};

/** 航班动态：进近排序 / 跑道 / 起飞队列 / 航班波 / 延误分布 */
const AIRPORT_FLIGHT: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 940 L 40 940 Z', tone: 'field' },
    { d: 'M 60 480 L 940 480 L 940 745 L 60 745 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 900 100 L 560 292', tone: 'align', dashed: true },
    { d: 'M 860 168 L 520 300', tone: 'align', dashed: true },
    { d: 'M 200 356 H 720', tone: 'flow' },
    { d: 'M 100 512 H 920', tone: 'align' },
    { d: 'M 305 504 V 520 M 510 504 V 520 M 715 504 V 520', tone: 'align' },
    { d: 'M 305 512 V 712 M 510 512 V 712 M 715 512 V 712', tone: 'track', dashed: true },
  ],
  blocks: [
    { x: 60, y: 300, w: 880, h: 56, kind: 'runway', label: '跑道 18L / 36R · 落地 28 架次/h' },
    { x: 70, y: 386, w: 200, h: 50, kind: 'cab', label: 'CA1501 08:55', status: 'ok' },
    { x: 290, y: 386, w: 200, h: 50, kind: 'cab', label: 'MU2103 09:05', status: 'ok' },
    { x: 510, y: 386, w: 200, h: 50, kind: 'cab', label: 'CZ3102 09:12', status: 'warn' },
    { x: 730, y: 386, w: 190, h: 50, kind: 'cab', label: 'HU7701 09:20', status: 'idle' },
    { x: 100, y: 545, w: 154, h: 34, kind: 'cab', label: '波 1 06—09', status: 'ok' },
    { x: 254, y: 590, w: 205, h: 34, kind: 'cab', label: '波 2 09—13', status: 'ok' },
    { x: 459, y: 635, w: 256, h: 34, kind: 'cab', label: '波 3 13—18', status: 'ok' },
    { x: 700, y: 680, w: 200, h: 34, kind: 'cab', label: '波 4 18—22', status: 'warn' },
    { x: 70, y: 760, w: 200, h: 46, kind: 'cab', label: '延误 27 班', status: 'warn' },
    { x: 290, y: 760, w: 200, h: 46, kind: 'cab', label: '流控 11 班', status: 'warn' },
    { x: 510, y: 760, w: 180, h: 46, kind: 'cab', label: '天气 8 班', status: 'warn' },
    { x: 710, y: 760, w: 210, h: 46, kind: 'cab', label: '机务 5 班', status: 'idle' },
    { x: 70, y: 840, w: 200, h: 44, kind: 'cab', label: '放行正常率 91%', status: 'ok' },
    { x: 290, y: 840, w: 200, h: 44, kind: 'cab', label: '靠桥率 78%', status: 'ok' },
    { x: 510, y: 840, w: 180, h: 44, kind: 'cab', label: '滑出 12 min', status: 'idle' },
    { x: 710, y: 840, w: 210, h: 44, kind: 'cab', label: '旅客 6.8 万', status: 'ok' },
  ],
  nodes: [
    { x: 600, y: 150, label: 'CA1234 进港', status: 'ok', r: 5 },
    { x: 660, y: 205, label: 'MU5678 进港', status: 'ok', r: 5 },
    { x: 700, y: 120, label: 'HU9012 进港', status: 'warn', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '航班动态 · 进近 / 跑道 / 起飞队列 / 航班波', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '今日 486 班 · 已执行 412 · 延误 27', size: 10, tone: 'hint', anchor: 'end' },
    { x: 100, y: 730, text: '06:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 305, y: 730, text: '10:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 510, y: 730, text: '14:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 715, y: 730, text: '18:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 920, y: 730, text: '22:00', size: 9, tone: 'hint', anchor: 'middle' },
    { x: 60, y: 918, text: '跑道利用率 82% · 平均延误 26 min · 备降 1 班 · 时隙执行 96%', size: 9, tone: 'hint' },
  ],
};

/** 机位资源：机位排布 / 指廊走廊 / 卫星厅 / 摆渡 / 陆侧 */
const AIRPORT_STAND: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 940 L 40 940 Z', tone: 'field' },
    { d: 'M 60 100 L 940 100 L 940 214 L 60 214 Z', tone: 'apron', label: '远机位 108 个 · 摆渡 12 台', labelAt: { x: 500, y: 124 } },
    { d: 'M 60 240 L 940 240 L 940 545 L 60 545 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 70 208 H 930', tone: 'flow' },
    { d: 'M 62 560 H 938', tone: 'route' },
    { d: 'M 62 678 H 938', tone: 'route' },
  ],
  blocks: [
    { x: 90, y: 150, w: 180, h: 48, kind: 'cab', label: 'C01—C09', status: 'idle' },
    { x: 300, y: 150, w: 180, h: 48, kind: 'cab', label: 'C10—C18', status: 'idle' },
    { x: 510, y: 150, w: 180, h: 48, kind: 'cab', label: 'C19—C27', status: 'warn' },
    { x: 720, y: 150, w: 180, h: 48, kind: 'cab', label: 'C28—C36', status: 'idle' },
    { x: 160, y: 300, w: 110, h: 56, kind: 'cab', label: 'A01', status: 'ok' },
    { x: 290, y: 300, w: 110, h: 56, kind: 'cab', label: 'A03', status: 'ok' },
    { x: 420, y: 300, w: 110, h: 56, kind: 'cab', label: 'B01', status: 'warn' },
    { x: 550, y: 300, w: 110, h: 56, kind: 'cab', label: 'B03', status: 'ok' },
    { x: 680, y: 300, w: 110, h: 56, kind: 'cab', label: 'C01', status: 'ok' },
    { x: 810, y: 300, w: 110, h: 56, kind: 'cab', label: 'C03', status: 'idle' },
    { x: 150, y: 380, w: 700, h: 52, kind: 'bld', label: '指廊走廊 · 42 廊桥', status: 'ok', hgt: 12 },
    { x: 160, y: 450, w: 110, h: 56, kind: 'cab', label: 'A02', status: 'ok' },
    { x: 290, y: 450, w: 110, h: 56, kind: 'cab', label: 'A04', status: 'ok' },
    { x: 420, y: 450, w: 110, h: 56, kind: 'cab', label: 'B02', status: 'ok' },
    { x: 550, y: 450, w: 110, h: 56, kind: 'cab', label: 'B04', status: 'idle' },
    { x: 680, y: 450, w: 110, h: 56, kind: 'cab', label: 'C02', status: 'ok' },
    { x: 810, y: 450, w: 110, h: 56, kind: 'cab', label: 'C04', status: 'ok' },
    { x: 250, y: 580, w: 500, h: 100, kind: 'bld', label: 'T2 主楼 · 值机 A—D / 安检 12 通道', status: 'ok', hgt: 26 },
    { x: 70, y: 700, w: 180, h: 52, kind: 'bld', label: 'P1 停车楼', status: 'ok', hgt: 12 },
    { x: 270, y: 700, w: 150, h: 52, kind: 'bld', label: '机场快轨', status: 'ok', hgt: 6 },
    { x: 440, y: 700, w: 160, h: 52, kind: 'cab', label: '大巴 / 网约', status: 'idle' },
    { x: 620, y: 700, w: 120, h: 52, kind: 'bld', label: '空港酒店', status: 'ok', hgt: 18 },
    { x: 760, y: 700, w: 170, h: 52, kind: 'bld', label: '卫星厅 S1', status: 'ok', hgt: 22 },
    { x: 70, y: 800, w: 200, h: 56, kind: 'cab', label: '近机位 96', status: 'ok' },
    { x: 290, y: 800, w: 200, h: 56, kind: 'cab', label: '远机位 108', status: 'idle' },
    { x: 510, y: 800, w: 180, h: 56, kind: 'cab', label: '货运 36', status: 'ok' },
    { x: 710, y: 800, w: 210, h: 56, kind: 'cab', label: '廊桥 88/96', status: 'ok' },
  ],
  nodes: [
    { x: 870, y: 660, label: '捷运 APM', status: 'ok', r: 5 },
  ],
  texts: [
    { x: 60, y: 62, text: '机位资源 · 指廊 / 近机位 / 远机位 / 卫星厅', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '机位 240 · 占用 168 · 靠桥率 78%', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 890, text: '日均周转 6.4 次 · 平均过站 46 min · 指廊 64 近机位 · 卫星厅 18', size: 9, tone: 'hint' },
    { x: 60, y: 918, text: '机位释放 18 架/时 · 远机位摆渡 12 台 · 冲突告警 0', size: 9, tone: 'hint' },
  ],
};

/** 行李系统：值机岛 / 安检 / 分拣环 / 滑槽 / 装车口 / 转盘 */
const AIRPORT_BAGGAGE: Scene = {
  vb: '0 0 1000 1280',
  areas: [{ d: 'M 40 80 L 960 80 L 960 940 L 40 940 Z', tone: 'field' }],
  paths: [
    { d: 'M 170 180 V 250 M 390 180 V 250 M 610 180 V 250 M 825 180 V 250', tone: 'flow' },
    { d: 'M 160 300 V 355 M 380 300 V 355 M 600 300 V 355 M 825 300 V 355', tone: 'flow' },
    { d: 'M 160 355 H 840', tone: 'flow' },
    { d: 'M 500 355 V 400', tone: 'flow' },
    { d: 'M 160 490 A 340 90 0 0 1 840 490 A 340 90 0 0 1 160 490', tone: 'flow', label: '环形分拣机 · 6 条滑槽', labelAt: { x: 700, y: 390 } },
    { d: 'M 220 547 V 600 M 340 575 V 600 M 460 585 V 600 M 580 583 V 600 M 700 569 V 600 M 800 538 V 600', tone: 'flow' },
    { d: 'M 70 686 H 830', tone: 'flow' },
    { d: 'M 210 686 V 700 M 500 686 V 700 M 790 686 V 700', tone: 'flow' },
  ],
  blocks: [
    { x: 70, y: 120, w: 200, h: 60, kind: 'bld', label: '值机岛 A', status: 'ok', hgt: 10 },
    { x: 290, y: 120, w: 200, h: 60, kind: 'bld', label: '值机岛 B', status: 'ok', hgt: 10 },
    { x: 510, y: 120, w: 200, h: 60, kind: 'bld', label: '值机岛 C', status: 'ok', hgt: 10 },
    { x: 730, y: 120, w: 190, h: 60, kind: 'bld', label: '值机岛 D', status: 'ok', hgt: 10 },
    { x: 70, y: 250, w: 180, h: 50, kind: 'cab', label: '安检机 1', status: 'ok' },
    { x: 290, y: 250, w: 180, h: 50, kind: 'cab', label: '安检机 2', status: 'ok' },
    { x: 510, y: 250, w: 180, h: 50, kind: 'cab', label: '安检机 3', status: 'ok' },
    { x: 730, y: 250, w: 190, h: 50, kind: 'cab', label: '安检机 4', status: 'fault' },
    { x: 380, y: 445, w: 240, h: 90, kind: 'cab', label: '早到存储 · 4 h', status: 'idle' },
    { x: 165, y: 608, w: 110, h: 52, kind: 'cab', label: '装车口 1', status: 'ok' },
    { x: 285, y: 608, w: 110, h: 52, kind: 'cab', label: '装车口 2', status: 'ok' },
    { x: 405, y: 608, w: 110, h: 52, kind: 'cab', label: '装车口 3', status: 'warn' },
    { x: 525, y: 608, w: 110, h: 52, kind: 'cab', label: '装车口 4', status: 'ok' },
    { x: 645, y: 608, w: 110, h: 52, kind: 'cab', label: '装车口 5', status: 'ok' },
    { x: 765, y: 608, w: 110, h: 52, kind: 'cab', label: '装车口 6', status: 'idle' },
    { x: 90, y: 700, w: 240, h: 56, kind: 'cab', label: '转盘 B1', status: 'ok' },
    { x: 380, y: 700, w: 240, h: 56, kind: 'cab', label: '转盘 B3', status: 'ok' },
    { x: 670, y: 700, w: 240, h: 56, kind: 'cab', label: '转盘 B5', status: 'idle' },
    { x: 70, y: 800, w: 200, h: 56, kind: 'cab', label: '分拣 1,200 件/h', status: 'ok' },
    { x: 290, y: 800, w: 200, h: 56, kind: 'cab', label: '成功 99.2%', status: 'ok' },
    { x: 510, y: 800, w: 180, h: 56, kind: 'cab', label: '堵包 2 次', status: 'warn' },
    { x: 710, y: 800, w: 210, h: 56, kind: 'cab', label: '超时 14 件', status: 'warn' },
  ],
  nodes: [
    { x: 500, y: 355, label: '汇流带', status: 'idle', r: 4 },
    { x: 255, y: 242, label: '读码 99.6%', status: 'ok', r: 4 },
  ],
  texts: [
    { x: 60, y: 62, text: '行李系统 · 值机 / 安检 / 分拣 / 转盘', size: 11, tone: 'label' },
    { x: 940, y: 62, text: '今日 3.2 万件 · 分拣成功率 99.2% · 6 条分拣线', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 676, text: '到达行李 → 转盘', size: 9, tone: 'hint' },
    { x: 60, y: 890, text: '转盘占用 12/14 · 平均等待 6.4 min · 分拣环 1,200 件/h', size: 9, tone: 'hint' },
    { x: 60, y: 918, text: '装车口 6 个 · 拖车 18 台 · 读码失败 1.2% · 堵包已处理 2 次', size: 9, tone: 'hint' },
  ],
};

/** 场面监视：机位 / 服务道 / 车辆 / 围界 / 事件 */
const AIRPORT_APRON: Scene = {
  vb: '0 0 1000 1280',
  areas: [
    { d: 'M 40 80 L 960 80 L 960 1230 L 40 1230 Z', tone: 'field' },
    { d: 'M 60 110 L 940 110 L 940 760 L 60 760 Z', tone: 'apron' },
  ],
  paths: [
    { d: 'M 62 360 H 938', tone: 'route' },
    { d: 'M 62 400 H 938', tone: 'road' },
    { d: 'M 60 770 H 940', tone: 'track', dashed: true, label: '围界 · 电子围栏 8.6 km', labelAt: { x: 500, y: 786 } },
  ],
  blocks: [
    { x: 70, y: 150, w: 220, h: 70, kind: 'cab', label: 'A01 · CA1234', status: 'ok' },
    { x: 310, y: 150, w: 220, h: 70, kind: 'cab', label: 'A02 · MU5678', status: 'ok' },
    { x: 550, y: 150, w: 220, h: 70, kind: 'cab', label: 'A03 · HU9012', status: 'warn' },
    { x: 70, y: 250, w: 220, h: 70, kind: 'cab', label: 'B01 · CZ3102', status: 'ok' },
    { x: 310, y: 250, w: 220, h: 70, kind: 'cab', label: 'B02 · 空闲', status: 'idle' },
    { x: 550, y: 250, w: 220, h: 70, kind: 'cab', label: 'B03 · MF8021', status: 'ok' },
    { x: 800, y: 150, w: 70, h: 70, kind: 'bld', label: '塔台', status: 'ok', hgt: 28 },
    { x: 800, y: 250, w: 70, h: 70, kind: 'bld', label: '雷达', status: 'ok', hgt: 6 },
    { x: 70, y: 440, w: 250, h: 60, kind: 'cab', label: 'T2 机坪 · 密度 38', status: 'ok' },
    { x: 350, y: 440, w: 250, h: 60, kind: 'cab', label: 'A 指廊 · 密度 42', status: 'warn' },
    { x: 630, y: 440, w: 250, h: 60, kind: 'cab', label: 'B 指廊 · 密度 36', status: 'ok' },
    { x: 70, y: 540, w: 250, h: 60, kind: 'cab', label: '货运机坪 · 10', status: 'idle' },
    { x: 350, y: 540, w: 250, h: 60, kind: 'cab', label: '除冰坪 · 2 架', status: 'ok' },
    { x: 630, y: 540, w: 250, h: 60, kind: 'cab', label: '维修坪 · 3 架', status: 'idle' },
    { x: 70, y: 650, w: 250, h: 56, kind: 'cab', label: '牵引车通道', status: 'ok' },
    { x: 350, y: 650, w: 250, h: 56, kind: 'cab', label: '摆渡车道', status: 'ok' },
    { x: 630, y: 650, w: 250, h: 56, kind: 'cab', label: '加油位 6 处', status: 'warn' },
    { x: 70, y: 840, w: 280, h: 60, kind: 'cab', label: 'T2 机坪 38 辆', status: 'ok' },
    { x: 370, y: 840, w: 280, h: 60, kind: 'cab', label: 'A 指廊 42 辆', status: 'warn' },
    { x: 670, y: 840, w: 250, h: 60, kind: 'cab', label: 'B 指廊 36 辆', status: 'ok' },
    { x: 70, y: 930, w: 200, h: 60, kind: 'cab', label: '牵引车 24', status: 'ok' },
    { x: 290, y: 930, w: 200, h: 60, kind: 'cab', label: '摆渡 12', status: 'ok' },
    { x: 510, y: 930, w: 180, h: 60, kind: 'cab', label: '加油 8', status: 'warn' },
    { x: 710, y: 930, w: 210, h: 60, kind: 'cab', label: '其他 82', status: 'idle' },
    { x: 70, y: 1030, w: 280, h: 70, kind: 'cab', label: '车辆越界 · B 机坪', status: 'warn' },
    { x: 370, y: 1030, w: 280, h: 70, kind: 'cab', label: 'FOD 报警 · 跑道 18L', status: 'fault' },
    { x: 670, y: 1030, w: 250, h: 70, kind: 'cab', label: '违规停车 · T2 廊桥', status: 'warn' },
  ],
  nodes: [
    { x: 150, y: 360, label: '牵引车 12 作业', status: 'ok', r: 5 },
    { x: 330, y: 360, label: '摆渡车 03 运行', status: 'ok', r: 5 },
    { x: 520, y: 360, label: '加油车 07 待命', status: 'idle', r: 5 },
    { x: 680, y: 360, label: '餐车 05 作业', status: 'warn', r: 5 },
    { x: 300, y: 400, label: 'FOD 巡检车', status: 'idle', r: 5 },
  ],
  texts: [
    { x: 60, y: 92, text: '场面监视 · 机位 / 服务道 / 车辆 / 围界', size: 11, tone: 'label' },
    { x: 940, y: 92, text: '在场航空器 38 · 场内车辆 126 · 机坪事件 2', size: 10, tone: 'hint', anchor: 'end' },
    { x: 60, y: 1140, text: '平均滑行 8.6 min · 机坪拥堵 低 · 车辆准点 96% · 围界告警 0', size: 9, tone: 'hint' },
    { x: 60, y: 1170, text: 'T2 机坪 42 车位 · A 指廊 32 · B 指廊 32 · 货运 12', size: 9, tone: 'hint' },
    { x: 60, y: 1200, text: '雷达融合 3 路 · 视频 86 路 · 车辆定位刷新 2 s', size: 9, tone: 'hint' },
  ],
};


/* ============================================================
 * 智慧城市：城市五页
 *  - city-overview   城市总览：井字快速路 / 轨道线 / 街区 / 市政设施 / 事件
 *  - city-run        运行监视：供水 / 供电 / 燃气 / 排水四条生命线
 *  - city-video      视频监视：视频墙 / 路口渠化 / AI 事件
 *  - city-diagnosis  设备诊断：设备树 / 故障清单 / 诊断结论 / 处置流程
 *  - city-security   综合安防：重点单位 / 应急资源 / 处置流程 / 周界
 * 五页统一竖版 1000×1280；M 页内容止于 y≈930，T 页（综合安防）铺到 1210。
 * ============================================================ */

/** 城市总览：井字快速路 + 轨道线 + 街区 + 市政设施 + 事件点位 */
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

export const SCENES: Record<string, Scene> = {
  'agri-overview': AGRI_OVERVIEW,
  'agri-env': AGRI_ENV,
  'agri-irrigation': AGRI_IRRIGATION,
  'agri-machine': AGRI_MACHINE,
  'agri-yield': AGRI_YIELD,
  city: CITY_OVERVIEW,
  'city-overview': CITY_OVERVIEW,
  'city-run': CITY_RUN,
  'city-video': CITY_VIDEO,
  'city-diagnosis': CITY_DIAGNOSIS,
  'city-security': CITY_SECURITY,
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
  'airport-overview': AIRPORT_OVERVIEW,
  'airport-flight': AIRPORT_FLIGHT,
  'airport-stand': AIRPORT_STAND,
  'airport-baggage': AIRPORT_BAGGAGE,
  'airport-apron': AIRPORT_APRON,
  mine: MINE,
  'mine-overview': MINE_OVERVIEW,
  'mine-strip': MINE_STRIP,
  'mine-haul': MINE_HAUL,
  'mine-plant': MINE_PLANT,
  'mine-safety': MINE_SAFETY,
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

