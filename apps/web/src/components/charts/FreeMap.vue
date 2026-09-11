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
          .map((e: any): FreePipeline | null => {
            if (Array.isArray(e.points)) return { name: e.name, points: e.points, color: e.color, width: e.width, dashed: e.dashed };
            // edges: 找端点坐标拼管线
            const a = stations.find((s2) => s2.name === e.source || s2.position?.[0] === e.source);
            const b = stations.find((s2) => s2.name === e.target || s2.position?.[0] === e.target);
            const pa = a?.position;
            const pb = b?.position;
            if (pa && pb) return { name: e.name, points: [pa, pb], color: e.color, width: e.width };
            return null;
          })
          .filter((e): e is FreePipeline => !!e)
      : [];
    if (stations.length || pipelines.length) return { pipelines, stations, regions: opts.regions ?? [] };
  }
  return { pipelines: opts.pipelines ?? [], stations: opts.stations ?? [], regions: opts.regions ?? [] };
}

const el = ref<HTMLDivElement>();
let map: any = null;
let layers: Array<any> = [];
let ro: ResizeObserver | undefined;
let initWatcher: ResizeObserver | undefined;
let removed = false;
let initialized = false;
/** 地图图例项（由当前数据动态生成） */
const legend = ref<{ group: string; items: Array<{ label: string; color: string; kind: 'fill' | 'line' | 'point' }> }[]>([]);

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
}

/** 生成地图图例：管辖区域色块 + 干线颜色线 + 场站类型色点（按数据动态聚合） */
function buildLegend(data: { regions: GisRegion[]; pipelines: FreePipeline[]; stations: FreeStation[] }) {
  const groups: { group: string; items: Array<{ label: string; color: string; kind: 'fill' | 'line' | 'point' }> }[] = [];
  // 区域（管辖范围大板块优先，其次高亮区域，最多 3 个）
  const juris = (data.regions ?? []).filter((r) => r.fit === true);
  const hl = (data.regions ?? []).filter((r) => r.fit !== true && r.name);
  const regionItems = [
    ...juris.slice(0, 1).map((r) => ({ label: r.name ?? '管辖区域', color: r.fill ?? 'rgba(57,123,246,0.25)', kind: 'fill' as const })),
    ...hl.slice(0, 3).map((r) => ({ label: r.name ?? '', color: r.stroke ?? '#3AD6F6', kind: 'fill' as const })),
  ];
  if (regionItems.length) groups.push({ group: '区域', items: regionItems });
  // 干线（按名称去重，最多 4 条）
  const seenLine = new Set<string>();
  const lineItems = (data.pipelines ?? [])
    .filter((p) => p.name && !seenLine.has(p.name) && (seenLine.add(p.name), true))
    // 主干线（名称含 G / 高速）优先展示，城区次级线路靠后
    .sort((a, b) => {
      const rank = (s?: string) => (s && /G\d|高速/.test(s) ? 0 : 1);
      return rank(a.name) - rank(b.name);
    })
    .slice(0, 4)
    .map((p) => ({ label: p.name ?? '', color: p.color ?? '#3AD6F6', kind: 'line' as const }));
  if (lineItems.length) groups.push({ group: '干线', items: lineItems });
  // 场站类型（按 type 去重，用该类型首个站点状态色，最多 5 个）
  const seenType = new Set<string>();
  const typeItems: Array<{ label: string; color: string; kind: 'point' }> = [];
  for (const s of data.stations ?? []) {
    const t = s.type || '场站';
    if (seenType.has(t)) continue;
    seenType.add(t);
    const color = s.color ?? STATUS_COLOR[s.status ?? 'normal'] ?? '#3AD6F6';
    typeItems.push({ label: t, color, kind: 'point' });
    if (typeItems.length >= 5) break;
  }
  if (typeItems.length) groups.push({ group: '场站', items: typeItems });
  legend.value = groups;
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
      // 视野策略：
      //  - fit:true 区域（管辖范围大板块）全量顶点参与 → 宏观视野（类似"中国是一个板块"）
      //  - fit:false 区域（子高亮）不参与视野计算
      //  - 缺省区域：离群（中心远离业务区）仅用中心点，避免拉远
      const mainPts: Array<[number, number]> = [
        ...data.pipelines.flatMap((p) => p.points ?? []),
        ...data.stations.map((s) => s.position),
      ];
      const pts: Array<[number, number]> = [...mainPts];
      const mainBounds = mainPts.length >= 2 ? L.latLngBounds(mainPts) : null;
      for (const r of data.regions ?? []) {
        const ring = r.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
        if (r.fit === true) { pts.push(...ring); continue; }
        if (r.fit === false) continue;
        const b = L.latLngBounds(ring);
        if (mainBounds && (b.getCenter().lat > mainBounds.getNorth() + 0.5 || b.getCenter().lat < mainBounds.getSouth() - 0.5)) {
          pts.push(b.getCenter());
        } else {
          pts.push(...ring);
        }
      }
      if (pts.length >= 2) {
        map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], animate: false });
        // 存在管辖范围大板块（fit:true）时强制宏观 zoom=5：
        // 让板块占据视野主体、周边省份轮廓可见（类似"全球地图中中国是一个板块"），
        // 场站细节靠滚轮缩放查看。
        const hasJuris = (data.regions ?? []).some((r) => r.fit === true);
        if (hasJuris) {
          if (map.getZoom() > 5) map.setZoom(5);
        } else if (map.getZoom() < 6) {
          map.setZoom(6);
        }
      }
    }
    buildLegend(data);
  } catch (e) {
    console.error('[FreeMap] renderDataLayers failed', e);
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
  <div ref="el" class="free-map">
    <!-- 地图图例（右下角，数据动态生成） -->
    <div v-if="legend.length" class="free-map-legend">
      <div class="free-map-legend-title">地图图例</div>
      <div v-for="g in legend" :key="g.group" class="free-map-legend-group">
        <div class="free-map-legend-group-name">{{ g.group }}</div>
        <div v-for="(it, i) in g.items" :key="i" class="free-map-legend-item">
          <span v-if="it.kind === 'fill'" class="free-map-legend-swatch" :style="{ background: it.color }" />
          <span v-else-if="it.kind === 'line'" class="free-map-legend-line" :style="{ background: it.color }" />
          <span v-else class="free-map-legend-dot" :style="{ background: it.color }" />
          <span class="free-map-legend-text">{{ it.label }}</span>
        </div>
      </div>
    </div>
  </div>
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
.free-map-legend {
  position: absolute;
  right: 10px;
  bottom: 10px;
  z-index: 900;
  min-width: 150px;
  padding: 8px 12px;
  background: rgba(8, 22, 44, 0.82);
  border: 1px solid rgba(58, 214, 246, 0.35);
  border-radius: 6px;
  box-shadow: 0 0 14px rgba(58, 214, 246, 0.18);
  backdrop-filter: blur(2px);
}
.free-map-legend-title {
  font-size: 13px;
  font-weight: 700;
  color: #bde3ff;
  margin-bottom: 6px;
  letter-spacing: 1px;
}
.free-map-legend-group {
  margin-bottom: 5px;
}
.free-map-legend-group-name {
  font-size: 11px;
  color: #7fa8d4;
  margin-bottom: 3px;
}
.free-map-legend-item {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
}
.free-map-legend-swatch {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  border: 1px solid rgba(255, 255, 255, 0.35);
  flex-shrink: 0;
}
.free-map-legend-line {
  width: 18px;
  height: 3px;
  border-radius: 2px;
  flex-shrink: 0;
}
.free-map-legend-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.5);
  flex-shrink: 0;
}
.free-map-legend-text {
  font-size: 12px;
  color: #d9ecff;
  line-height: 1.4;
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
