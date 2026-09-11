<script setup lang="ts">
/**
 * FreeMap —— 自由设计 2D 地图（Leaflet）
 * 用于 AI 自由设计大屏的 center 主视图：
 *  - 暗色科技风底图（高德矢量瓦片 + CSS 滤镜暗化，国内可访问、免 token）
 *  - options.pipelines: 管线 [{ name, points: [[lat,lng],...], color?, width?, dashed? }]
 *  - options.stations:   场站 [{ name, type?, position: [lat,lng], status?: 'normal'|'warning'|'fault' }]
 *  - 默认自动 fitBounds 到管线/场站范围
 */
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { DataSource } from '@/core/data-bridge';
import type { GisRegion, GisStation } from '@/components/gis/gis-data';

const emit = defineEmits<{
  (e: 'station-click', station: GisStation): void;
  (e: 'region-click', region: GisRegion): void;
}>();

export interface FreePipeline {
  name?: string;
  points: Array<[number, number]>;
  color?: string;
  width?: number;
  dashed?: boolean;
}
export interface FreeStation {
  id?: string;
  name?: string;
  type?: string;
  position: [number, number];
  status?: 'normal' | 'warning' | 'fault';
  color?: string;
  detail?: Record<string, unknown>;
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
  regions?: GisRegion[];
  fitBounds?: boolean;
  options?: {
    center?: [number, number];
    zoom?: number;
    dark?: boolean;
    pipelines?: FreePipeline[];
    stations?: FreeStation[];
    regions?: GisRegion[];
    fitBounds?: boolean;
  };
  /** 接口绑定数据源：返回 { stations, pipelines } 或 { nodes, edges }（自动转换点位/管线） */
  source?: DataSource | null;
}>();

function resolveOpts() {
  const o = props.options ?? {};
  return {
    center: (props.center ?? o.center) as [number, number] | undefined,
    zoom: props.zoom ?? o.zoom,
    dark: props.dark ?? o.dark,
    pipelines: props.pipelines ?? o.pipelines,
    stations: props.stations ?? o.stations,
    regions: props.regions ?? o.regions,
    fitBounds: props.fitBounds ?? o.fitBounds,
  };
}

/** 数据归一化：options 内联优先，其次 source（接口）——nodes/edges 自动转 stations/pipelines */
function resolveData(): { pipelines: FreePipeline[]; stations: FreeStation[]; regions: GisRegion[] } {
  const opts = resolveOpts();
  if ((opts.pipelines?.length || opts.stations?.length || opts.regions?.length)) {
    return { pipelines: opts.pipelines ?? [], stations: opts.stations ?? [], regions: opts.regions ?? [] };
  }
  const srcRaw = props.source?.data?.value;
  // 解包常见接口包装：{code,data:{...}}
  let src = srcRaw;
  if (src && typeof src === 'object' && !Array.isArray(src)) {
    const wrapped = (src as Record<string, unknown>).data;
    if (wrapped && typeof wrapped === 'object') src = wrapped;
  }
  if (src && typeof src === 'object') {
    const s = src as Record<string, unknown>;
    const rawSt = s.stations ?? s.nodes;
    const rawPi = s.pipelines ?? s.edges;
    const stations: FreeStation[] = Array.isArray(rawSt)
      ? rawSt.map((n: any) => {
          const pos = Array.isArray(n.position) ? n.position : [n.x, n.y];
          return { name: n.name, type: n.type, status: n.status, position: pos, color: n.color };
        })
      : [];
    const pipelines: FreePipeline[] = Array.isArray(rawPi)
      ? rawPi
          .map((e: any) => {
            if (Array.isArray(e.points)) return { name: e.name, points: e.points, color: e.color, width: e.width, dashed: e.dashed };
            // edges: 找端点坐标拼管线
            const a = stations.find((s2) => s2.name === e.source || s2.position?.[0] === e.source);
            const b = stations.find((s2) => s2.name === e.target || s2.position?.[0] === e.target);
            const pa = a?.position;
            const pb = b?.position;
            if (pa && pb) return { name: e.name, points: [pa, pb], color: e.color, width: e.width };
            return null;
          })
          .filter(Boolean)
      : [];
    if (stations.length || pipelines.length) return { pipelines, stations, regions: opts.regions ?? [] };
  }
  return { pipelines: opts.pipelines ?? [], stations: opts.stations ?? [], regions: opts.regions ?? [] };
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
  运行: '#3AD6F6',
  正常: '#3AD6F6',
  告警: '#FACC15',
  故障: '#F43F5E',
  离线: '#8A94A6',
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
      scrollWheelZoom: true,
      doubleClickZoom: true,
      dragging: true,
    });

    // 暗色科技风底图：高德矢量瓦片 + CSS 滤镜暗化（经典 invert+hue-rotate 方案）
    const tile = L.tileLayer(
      'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
      { subdomains: ['1', '2', '3', '4'], maxZoom: 18, className: opts.dark === false ? '' : 'free-map-dark-tiles' },
    );
    tile.addTo(map);
    layers.push(tile);

    renderDataLayers();
    // 面板尺寸变化时同步（overlay 浮层/抽屉布局）
    ro = new ResizeObserver(() => {
      if (map) map.invalidateSize();
    });
    ro.observe(host);
  } catch (e) {
    console.error('[FreeMap] init failed', e);
  }
/** 渲染数据图层（管线 + 场站 + fitBounds）；数据更新时先清空数据层再重画 */
function renderDataLayers() {
  if (!map) return;
  const kept = layers[0] ?? null; // 瓦片层
  for (const l of [...layers]) {
    if (l !== kept) {
      try { l.remove(); } catch { /* ignore */ }
      const idx = layers.indexOf(l);
      if (idx > -1) layers.splice(idx, 1);
    }
  }
  const data = resolveData();
  const opts = resolveOpts();
  try {
    // 区域高亮（底层）：多边形半透明填充 + 发光描边 + 名称标签
    for (const r of data.regions ?? []) {
      if (!r.coordinates || r.coordinates.length < 3) continue;
      // GeoJSON 为 [lng,lat]，Leaflet 需要 [lat,lng]
      const ring = r.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
      const poly = L.polygon(ring, {
        color: r.stroke ?? '#3AD6F6',
        weight: 2,
        opacity: 0.85,
        fillColor: r.fill ?? 'rgba(58,214,246,0.14)',
        fillOpacity: 1,
      });
      poly.on('click', () => emit('region-click', r));
      poly.addTo(map); layers.push(poly);
      const glow = L.polygon(ring, {
        color: r.stroke ?? '#3AD6F6', weight: 6, opacity: 0.16,
        fill: false, interactive: false,
      });
      glow.addTo(map); layers.push(glow);
      if (r.label !== false && r.name) {
        const center = poly.getBounds().getCenter();
        const lab = L.marker(center, {
          icon: L.divIcon({ className: 'free-map-label free-map-region-label', html: `<span>${r.name}</span>`, iconSize: [0, 0] }),
          interactive: false,
        });
        lab.addTo(map); layers.push(lab);
      }
    }
    for (const p of data.pipelines) {
      if (!p.points || p.points.length < 2) continue;
      const line = L.polyline(p.points as Array<[number, number]>, {
        color: p.color ?? '#3AD6F6', weight: p.width ?? 3, opacity: 0.9,
        dashArray: p.dashed ? '8 8' : undefined,
      });
      if (p.name) line.bindTooltip(p.name, { sticky: true, className: 'free-map-tip' });
      const glow = L.polyline(p.points as Array<[number, number]>, {
        color: p.color ?? '#3AD6F6', weight: (p.width ?? 3) + 6, opacity: 0.28,
        dashArray: p.dashed ? '8 8' : undefined, interactive: false, className: 'free-map-pipeline-glow',
      });
      glow.addTo(map); layers.push(glow);
      line.addTo(map); layers.push(line);
    }
    for (const s of data.stations) {
      if (!s.position) continue;
      const color = s.color ?? STATUS_COLOR[s.status ?? 'normal'] ?? '#3AD6F6';
      const marker = L.circleMarker(s.position as [number, number], {
        radius: 9, color: '#0A1A33', weight: 2.5, fillColor: color, fillOpacity: 0.95,
      });
      marker.on('mouseover', () => marker.setStyle({ radius: 12 }));
      marker.on('mouseout', () => marker.setStyle({ radius: 9 }));
      // 点击场站 → 联动弹窗（设备/视频/安防由页面上下文决定）
      marker.on('click', () =>
        emit('station-click', {
          id: s.id ?? s.name ?? '',
          name: s.name ?? '',
          type: s.type ?? '',
          position: s.position,
          status: s.status ?? 'normal',
          color,
          detail: s.detail,
        }),
      );
      if (s.name) {
        marker.bindTooltip(`${s.name}${s.type ? `（${s.type}）` : ''}`, { sticky: true, className: 'free-map-tip' });
        const label = L.marker(s.position as [number, number], {
          icon: L.divIcon({ className: 'free-map-label', html: `<span>${s.name}</span>`, iconSize: [0, 0], iconAnchor: [0, 22] }),
          interactive: false,
        });
        label.addTo(map); layers.push(label);
      }
      marker.addTo(map); layers.push(marker);
    }
    if (opts.fitBounds !== false) {
      // 业务集中区（场站+管线）优先：离群大区域（如内蒙古整省）只用区域中心参与 fit，
      // 避免视野被边缘顶点拉得过广导致业务区挤在一起无法点击。
      const mainPts: Array<[number, number]> = [
        ...data.pipelines.flatMap((p) => p.points ?? []),
        ...data.stations.map((s) => s.position),
      ];
      const pts: Array<[number, number]> = [...mainPts];
      const mainBounds = mainPts.length >= 2 ? L.latLngBounds(mainPts) : null;
      for (const r of data.regions ?? []) {
        const ring = r.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
        const b = L.latLngBounds(ring);
        // 区域中心远离业务区（南北超过 0.5°）→ 视为背景区域，仅用中心点参与
        if (mainBounds && (b.getCenter().lat > mainBounds.getNorth() + 0.5 || b.getCenter().lat < mainBounds.getSouth() - 0.5)) {
          pts.push(b.getCenter());
        } else {
          pts.push(...ring);
        }
      }
      if (pts.length >= 2) {
        map.fitBounds(L.latLngBounds(pts), { padding: [25, 25] });
        // 防止 fit 后视野过远：最小缩放 7（业务集中区保持可点击的尺寸）
        if (map.getZoom() < 7) map.setZoom(7);
      }
    }
  } catch (e) {
    console.error('[FreeMap] renderDataLayers failed', e);
  }
}


}

/** source（接口绑定）数据到达/变化时刷新数据图层（轮询场景会周期性触发） */
watch(
  () => props.source?.data?.value,
  () => {
    if (initialized) renderDataLayers();
  },
  { deep: true },
);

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
/* 区域高亮名称：更大更醒目 */
.free-map-region-label span {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 3px;
  color: #d9f3ff;
  background: rgba(8, 22, 44, 0.6);
  border-color: rgba(58, 214, 246, 0.55);
  box-shadow: 0 0 14px rgba(58, 214, 246, 0.4);
  transform: none;
  padding: 2px 12px;
}
</style>
