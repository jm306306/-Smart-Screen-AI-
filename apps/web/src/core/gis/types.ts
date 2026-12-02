/**
 * GIS 视图数据契约（与渲染引擎无关）
 *
 * 一份数据，三种渲染器都能画：二维 SVG（默认、零依赖）、三维 Three（按需加载）。
 * 不给任何具体业务留字段口子，行业差异只体现在 layers/points 的内容里。
 */

export type PointStatus = 'ok' | 'warn' | 'alarm' | 'offline' | 'idle';

export interface GisPoint {
  id: string;
  x: number;
  y: number;
  status?: PointStatus;
  label?: string;
  value?: string;
}

export interface GisPolygon {
  points: [number, number][];
  label?: string;
  /** 语义色调，映射到 --sx 语义色 */
  tone?: 'ok' | 'warn' | 'alarm' | 'info' | 'neutral';
  /** 三维挤出高度（单位与 viewBox 同） */
  height?: number;
}

export interface GisTrackPoint {
  x: number;
  y: number;
  /** 时间戳或相对秒，用于回放时间轴 */
  t?: number;
}

export interface GisTrack {
  id: string;
  name?: string;
  color?: string;
  points: GisTrackPoint[];
  /** 0~1：回放进度，只有当前被回放的那条给 */
  progress?: number;
  status?: PointStatus;
}

export interface GisLayer {
  id: string;
  name?: string;
  /** tile=瓦片/底图网格，vector=面，polyline=线，raster=占位影像 */
  kind: 'tile' | 'vector' | 'polyline' | 'raster';
  visible?: boolean;
  opacity?: number;
  polygons?: GisPolygon[];
  lines?: { points: [number, number][]; tone?: 'flow' | 'road' | 'dashed'; label?: string }[];
}

export interface GisState {
  /** 设计坐标系，默认 1000×620 */
  viewBox?: [number, number];
  layers: GisLayer[];
  points: GisPoint[];
  tracks?: GisTrack[];
  /** 图例：为空时不画 */
  legend?: { label: string; status: PointStatus }[];
  /** 底图标题（左上角）与右上角提示 */
  caption?: string;
  hint?: string;
}

export interface GisAdapter {
  readonly kind: '2d' | '3d';
  mount(host: HTMLElement): void;
  setState(state: GisState): void;
  onPick(cb: (point: GisPoint) => void): void;
  destroy(): void;
}

export const STATUS_COLOR: Record<PointStatus, string> = {
  ok: '#2EE5A0',
  warn: '#FFB020',
  alarm: '#FF5A6E',
  offline: '#8FA6BE',
  idle: '#39D6F6',
};
