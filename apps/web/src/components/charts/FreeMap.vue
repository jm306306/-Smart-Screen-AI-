<script setup lang="ts">
/**
 * FreeMap —— 自由设计 2D 地图（Leaflet）
 * 用于 AI 自由设计大屏的 center 主视图：
 *  - 暗色科技风底图（高德矢量瓦片 + CSS 滤镜暗化，国内可访问、免 token）
 *  - options.pipelines: 管线 [{ name, points: [[lat,lng],...], color?, width?, dashed? }]
 *  - options.stations:   场站 [{ name, type?, position: [lat,lng], status?: 'normal'|'warning'|'fault' }]
 *  - 默认自动 fitBounds 到管线/场站范围
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface FreePipeline {
  name?: string;
  points: Array<[number, number]>;
  color?: string;
  width?: number;
  dashed?: boolean;
}
export interface FreeStation {
  name?: string;
  type?: string;
  position: [number, number];
  status?: 'normal' | 'warning' | 'fault';
  color?: string;
}

/**
 * 平台渲染器会把模块 options 展开为顶层 props（与 FreeStatCard/FreeTable 一致），
 * 因此这里同时接收展开键（pipelines/stations/center/zoom/dark/fitBounds）
 * 与整包 options（兼容 AI 直接生成 { options: {...} } 的场景）。
 */
const props = defineProps<{
  center?: [number, number];
  zoom?: number;
  dark?: boolean;
  pipelines?: FreePipeline[];
  stations?: FreeStation[];
  fitBounds?: boolean;
  options?: {
    center?: [number, number];
    zoom?: number;
    dark?: boolean;
    pipelines?: FreePipeline[];
    stations?: FreeStation[];
    fitBounds?: boolean;
  };
}>();

function resolveOpts() {
  const o = props.options ?? {};
  return {
    center: (props.center ?? o.center) as [number, number] | undefined,
    zoom: props.zoom ?? o.zoom,
    dark: props.dark ?? o.dark,
    pipelines: props.pipelines ?? o.pipelines,
    stations: props.stations ?? o.stations,
    fitBounds: props.fitBounds ?? o.fitBounds,
  };
}

const el = ref<HTMLDivElement>();
let map: L.Map | null = null;
let layers: Array<L.Layer> = [];
let ro: ResizeObserver | undefined;
let initWatcher: ResizeObserver | undefined;
let removed = false;
let initialized = false;

const STATUS_COLOR: Record<string, string> = {
  normal: '#3AD6F6',
  warning: '#FACC15',
  fault: '#F43F5E',
};

function initMap() {
  if (initialized || removed || !el.value) return;
  const host = el.value;
  if (host.clientWidth === 0 || host.clientHeight === 0) return; // 尺寸未就绪，等待 watcher
  initialized = true;

  try {
    const opts = resolveOpts();
    const center: [number, number] = opts.center ?? [39.9042, 116.4074];
    map = L.map(host, {
      center,
      zoom: opts.zoom ?? 11,
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      dragging: true,
    });

    // 暗色科技风底图：高德矢量瓦片 + CSS 滤镜暗化（经典 invert+hue-rotate 方案）
    const tile = L.tileLayer(
      'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
      { subdomains: ['1', '2', '3', '4'], maxZoom: 18, className: opts.dark === false ? '' : 'free-map-dark-tiles' },
    );
    tile.addTo(map);
    layers.push(tile);

    // 管线（Polyline，可虚线/发光）
    for (const p of opts.pipelines ?? []) {
      if (!p.points || p.points.length < 2) continue;
      const line = L.polyline(p.points as Array<[number, number]>, {
        color: p.color ?? '#3AD6F6',
        weight: p.width ?? 3,
        opacity: 0.9,
        dashArray: p.dashed ? '8 8' : undefined,
      });
      if (p.name) line.bindTooltip(p.name, { sticky: true, className: 'free-map-tip' });
      // 光晕打底：更宽的半透明同色线，让管线在底图上更醒目、颜色更"深"更立体
      const glow = L.polyline(p.points as Array<[number, number]>, {
        color: p.color ?? '#3AD6F6',
        weight: (p.width ?? 3) + 6,
        opacity: 0.28,
        dashArray: p.dashed ? '8 8' : undefined,
        interactive: false,
        className: 'free-map-pipeline-glow',
      });
      glow.addTo(map);
      layers.push(glow);
      line.addTo(map);
      layers.push(line);
    }

    // 场站（圆点 + 名称标注）
    for (const s of opts.stations ?? []) {
      if (!s.position) continue;
      const color = s.color ?? STATUS_COLOR[s.status ?? 'normal'] ?? '#3AD6F6';
      const marker = L.circleMarker(s.position as [number, number], {
        radius: 7,
        color: '#0A1A33',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      });
      if (s.name) {
        marker.bindTooltip(`${s.name}${s.type ? `（${s.type}）` : ''}`, {
          sticky: true,
          className: 'free-map-tip',
        });
        // 名称标签
        const label = L.marker(s.position as [number, number], {
          icon: L.divIcon({
            className: 'free-map-label',
            html: `<span>${s.name}</span>`,
            iconSize: [0, 0],
            iconAnchor: [0, 22],
          }),
          interactive: false,
        });
        label.addTo(map);
        layers.push(label);
      }
      marker.addTo(map);
      layers.push(marker);
    }

    // 自适应视野：有管线/场站时 fitBounds
    if (opts.fitBounds !== false) {
      const pts: Array<[number, number]> = [
        ...(opts.pipelines ?? []).flatMap((p) => p.points ?? []),
        ...(opts.stations ?? []).map((s) => s.position),
      ];
      if (pts.length >= 2) {
        map.fitBounds(L.latLngBounds(pts), { padding: [30, 30] });
      }
    }

    // 面板尺寸变化时同步（overlay 浮层/抽屉布局）
    ro = new ResizeObserver(() => {
      if (map) map.invalidateSize();
    });
    ro.observe(host);
  } catch (e) {
    console.error('[FreeMap] init failed', e);
  }
}

onMounted(() => {
  nextTick(() => {
    initMap();
    if (!initialized && el.value) {
      // 容器尺寸未就绪时轮询等待（懒加载面板）
      initWatcher = new ResizeObserver(() => initMap());
      initWatcher.observe(el.value);
    }
  });
});

onBeforeUnmount(() => {
  removed = true;
  // 卸载防御：地图清理异常不得中断 Vue 卸载流程（否则页面切换后渲染可能冻结）
  try { ro?.disconnect(); } catch { /* ignore */ }
  try { initWatcher?.disconnect(); } catch { /* ignore */ }
  try { layers.forEach((l) => l.remove()); } catch { /* ignore */ }
  try { map?.remove(); } catch { /* ignore */ }
  map = null;
});
</script>

<template>
  <div ref="el" class="free-map" />
</template>

<style scoped>
.free-map {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}
</style>

<style>
/* 暗色科技风瓦片（全局，leaflet 图层 className 生效）：更深底色、压低 POI 文字噪音（降饱和/对比），
 * 让 AI 画的管线/站点矢量要素更醒目（对标 le5le 干净暗色底图） */
.free-map-dark-tiles {
  filter: brightness(0.36) invert(1) hue-rotate(180deg) saturate(0.82) contrast(0.88);
}
/* 地图容器底部再压一层深蓝渐变，让瓦片融入大屏底色 */
.free-map {
  background: linear-gradient(180deg, #04101f 0%, #061a33 60%, #04101f 100%);
}
.free-map::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(ellipse at center, rgba(6, 26, 51, 0) 25%, rgba(4, 12, 26, 0.55) 100%);
}
.free-map-tip {
  background: rgba(10, 26, 51, 0.92) !important;
  color: #bde3ff !important;
  border: 1px solid rgba(58, 214, 246, 0.5) !important;
  border-radius: 4px !important;
  font-size: 12px !important;
  box-shadow: 0 0 12px rgba(58, 214, 246, 0.25) !important;
}
.free-map-label {
  background: transparent;
  border: none;
  white-space: nowrap;
}
.free-map-label span {
  display: inline-block;
  padding: 1px 6px;
  font-size: 12px;
  color: #bde3ff;
  background: rgba(10, 26, 51, 0.72);
  border: 1px solid rgba(58, 214, 246, 0.35);
  border-radius: 3px;
  text-shadow: 0 0 6px rgba(58, 214, 246, 0.6);
  transform: translateX(-50%);
}
</style>
