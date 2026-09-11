/**
 * GIS 地图数据模型 + 示例数据（AI 生成大屏的地图数据资产）
 *
 * 三类地图要素，对应页面配置 center 地图的 options：
 *  - regions：区域高亮（行政区/业务区域），GeoJSON 风格多边形，半透明填充 + 发光描边
 *  - pipelines：管线/路线（管道、交通路段、水务管网），Polyline
 *  - stations：场站点（场站/收费站/摄像头/泵站），CircleMarker + 名称 + 状态色
 *
 * 坐标约定：与 Leaflet/Cesium 一致，points/position 为 [纬度, 经度]（[lat, lng]）；
 * regions.coordinates 为 [lng, lat] 环（GeoJSON 习惯），渲染时自动反转。
 */

/** 区域高亮（多边形） */
export interface GisRegion {
  id: string;
  name: string;
  /** GeoJSON Polygon rings：[[lng,lat],...]（外环） */
  coordinates: Array<[number, number]>;
  /** 填充色（含透明度建议 rgba） */
  fill?: string;
  /** 描边色 */
  stroke?: string;
  /** 是否显示名称标签 */
  label?: boolean;
  /**
   * fitBounds 参与策略：
   *  true  → 全量顶点参与（管辖范围大板块，宏观视野）
   *  false → 不参与视野计算（子高亮区域）
   *  缺省  → 离群裁剪（区域中心远离业务区时仅用中心点）
   */
  fit?: boolean;
}

/** 管线 / 路线 */
export interface GisPipeline {
  name?: string;
  /** [lat, lng] 路径点 */
  points: Array<[number, number]>;
  color?: string;
  width?: number;
  dashed?: boolean;
  /** 业务类型：pipeline 管道 / road 道路 / water 水务 */
  kind?: 'pipeline' | 'road' | 'water';
}

/** 场站点 */
export interface GisStation {
  id: string;
  name: string;
  type: string;
  /** [lat, lng] */
  position: [number, number];
  status?: 'normal' | 'warning' | 'fault';
  color?: string;
  /** 弹窗联动扩展信息（AI 生成时可带任意字段） */
  detail?: Record<string, unknown>;
}

/* ============================ 智慧交通 · 京津冀蒙 示例 ============================ */

/** 示意边界（简化多边形，非精确行政区划，仅用于大屏高亮演示） */
export const TRAFFIC_REGIONS: GisRegion[] = [
  {
    // 业务管辖范围大板块（京津冀蒙+山西轮廓）：宏观视野 fit 全量，醒目蓝色填充
    id: 'rg-jurisdiction',
    name: '管辖区域',
    coordinates: [
      [110.2, 40.6], [111.6, 42.2], [114.2, 43.4], [117.2, 44.6], [119.8, 45.2],
      [119.4, 43.0], [118.2, 41.2], [117.6, 39.6], [117.2, 38.8], [115.6, 37.8],
      [114.0, 37.2], [112.4, 36.2], [111.0, 35.6], [110.4, 37.2], [109.9, 39.0],
    ],
    fill: 'rgba(57, 123, 246, 0.22)',
    stroke: '#397BF6',
    label: false,
    fit: true,
  },
  {
    id: 'rg-neimeng',
    name: '内蒙古',
    fit: false,
    coordinates: [
      [104.5, 41.5], [106.0, 40.2], [108.5, 39.8], [111.0, 40.5],
      [114.0, 41.5], [117.0, 42.5], [120.0, 44.0], [123.5, 45.8],
      [125.0, 47.5], [122.5, 49.0], [118.5, 50.0], [114.5, 50.5],
      [110.5, 49.5], [107.0, 47.5], [104.0, 45.0], [102.0, 43.0],
      [103.5, 42.2],
    ],
    fill: 'rgba(58, 214, 246, 0.16)',
    stroke: '#3AD6F6',
    label: true,
  },
  {
    id: 'rg-beijing',
    name: '北京',
    fit: false,
    coordinates: [
      [115.4, 39.45], [115.7, 40.2], [116.3, 40.6], [116.9, 41.05],
      [117.3, 40.85], [117.5, 40.15], [117.0, 39.7], [116.3, 39.4],
      [115.4, 39.45],
    ],
    fill: 'rgba(57, 123, 246, 0.22)',
    stroke: '#397BF6',
    label: true,
  },
  {
    id: 'rg-zhangjiakou',
    name: '张家口',
    fit: false,
    coordinates: [
      [114.3, 39.8], [114.55, 40.75], [114.95, 41.3], [115.75, 41.25],
      [116.0, 40.5], [115.4, 39.95], [114.3, 39.8],
    ],
    fill: 'rgba(74, 217, 145, 0.2)',
    stroke: '#4AD991',
    label: true,
  },
  {
    id: 'rg-shanxi',
    name: '山西',
    fit: false,
    coordinates: [
      [110.5, 34.6], [111.0, 36.0], [111.6, 37.5], [112.2, 38.9],
      [112.8, 40.2], [113.6, 40.7], [114.3, 40.0], [113.9, 38.5],
      [113.5, 37.0], [112.8, 35.5], [111.8, 34.8], [110.5, 34.6],
    ],
    fill: 'rgba(245, 166, 35, 0.15)',
    stroke: '#F5A623',
    label: true,
  },
];

/** 智慧交通：主干路网（京藏/京新/大广等示意线路） */
export const TRAFFIC_PIPELINES: GisPipeline[] = [
  {
    name: '京藏高速 G6',
    kind: 'road',
    points: [
      [40.0, 116.3], [40.35, 115.85], [40.8, 115.2], [41.0, 114.7],
      [41.2, 114.0], [41.35, 113.0], [41.1, 112.0], [40.85, 111.65],
    ],
    color: '#3AD6F6',
    width: 4,
  },
  {
    name: '京新高速 G7',
    kind: 'road',
    points: [
      [40.0, 116.3], [40.3, 115.9], [40.55, 115.3], [40.5, 114.4],
      [40.1, 113.4], [39.8, 112.3],
    ],
    color: '#4AD991',
    width: 3.5,
  },
  {
    name: '大广高速 G45',
    kind: 'road',
    points: [
      [40.0, 116.3], [40.45, 116.6], [40.95, 116.95], [41.5, 117.25],
    ],
    color: '#F5A623',
    width: 3.5,
  },
  {
    name: '京昆高速 G5',
    kind: 'road',
    points: [
      [39.9, 116.2], [39.6, 115.5], [39.4, 114.8], [39.2, 114.0],
    ],
    color: '#9B6BFF',
    width: 3,
    dashed: true,
  },
];

/** 智慧交通：沿线场站（收费站/服务区/监控点） */
export const TRAFFIC_STATIONS: GisStation[] = [
  { id: 'st-kangzhuang', name: '康庄收费站', type: '收费站', position: [40.42, 115.85], status: 'normal', detail: { lanes: 12, flow: 860, alarm: 0 } },
  { id: 'st-zhangbei', name: '张家口服务区', type: '服务区', position: [40.9, 114.9], status: 'normal', detail: { parking: 180, charging: 24 } },
  { id: 'st-huaian', name: '怀安收费站', type: '收费站', position: [40.6, 114.3], status: 'warning', detail: { lanes: 10, flow: 720, alarm: 2 } },
  { id: 'st-jining', name: '集宁南收费站', type: '收费站', position: [41.0, 113.1], status: 'normal', detail: { lanes: 10, flow: 540, alarm: 0 } },
  { id: 'st-hohhot', name: '呼和浩特东收费站', type: '收费站', position: [40.8, 111.9], status: 'normal', detail: { lanes: 14, flow: 1120, alarm: 1 } },
  { id: 'st-miyun', name: '密云服务区', type: '服务区', position: [40.4, 116.9], status: 'normal', detail: { parking: 150, charging: 18 } },
  { id: 'st-taishitun', name: '太师屯收费站', type: '收费站', position: [40.55, 117.1], status: 'fault', detail: { lanes: 8, flow: 0, alarm: 1, note: '设备离线' } },
  { id: 'st-datong', name: '大同收费站', type: '收费站', position: [40.0, 113.5], status: 'normal', detail: { lanes: 12, flow: 690, alarm: 0 } },
  { id: 'cam-1', name: '京藏 K89 监控', type: '视频监控', position: [40.55, 115.4], status: 'normal', detail: { channel: 1, online: true } },
  { id: 'cam-2', name: '京藏 K112 监控', type: '视频监控', position: [40.9, 114.6], status: 'normal', detail: { channel: 2, online: true } },
  { id: 'cam-3', name: '大广 K1320 监控', type: '视频监控', position: [40.7, 116.8], status: 'warning', detail: { channel: 3, online: false, note: '画面中断' } },
];

/** 智慧交通页面地图 options（AI 生成时可直接写入 center 地图模块 options） */
export const TRAFFIC_MAP_OPTIONS = {
  center: [40.7, 114.8] as [number, number],
  zoom: 7,
  fitBounds: true,
  regions: TRAFFIC_REGIONS,
  pipelines: TRAFFIC_PIPELINES,
  stations: TRAFFIC_STATIONS,
};
