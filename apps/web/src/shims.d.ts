// 骨架简化：leaflet 未内置类型声明，提供宽松声明避免类型检查阻断。
// 生产可安装 @types/leaflet 获取完整类型。
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>;
  export default component;
}
declare module 'leaflet' {
  export type Map = any;
  export type Layer = any;
  export type LatLngExpression = any;
  export type LatLngBounds = any;
  export type PointExpression = any;
  export const map: any;
  export const tileLayer: any;
  export const circleMarker: any;
  export const marker: any;
  export const polygon: any;
  export const polyline: any;
  export const divIcon: any;
  export const latLngBounds: any;
  export const control: any;
  const _default: any;
  export default _default;
}
