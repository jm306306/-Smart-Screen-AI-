<script setup lang="ts">
/**
 * 管网 GIS 地图（Cesium 3D）
 * 统一使用 Cesium 渲染：支持 center/zoom 指定城市中心点与视角高度、devicePoints 点位标注。
 * 底图默认高德矢量瓦片（国内可访问、中文标注、免 token）；生产可换天地图/OSM（options.imagery 扩展）。
 * Cesium 静态资源：dev 走 public/cesium，build 由 vite-plugin-static-copy 从 node_modules 复制。
 *
 * 关键点：
 * 1. Cesium 1.13x 的 Viewer 已移除 imageryProvider 选项，必须用 baseLayer + ImageryLayer.fromProviderAsync；
 * 2. 容器尺寸为 0 时初始化会导致 WebGL maximumTextureSize=0 渲染报错，
 *    因此等容器有尺寸后再创建 Viewer（懒加载面板/窄视口下也稳定）。
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

// 必须在 import cesium 之前设置静态资源基础路径
(window as any).CESIUM_BASE_URL = '/cesium/';

// 使用 vite alias '@cesium' 直指官方 Build 单文件（自包含单实例），
// 避免 cesium 循环依赖在预构建时产生双 ContextLimits 导致 maximumTextureSize=0
import * as Cesium from '@cesium';
import '@cesium-css';

export interface DevicePoint {
  lat: number;
  lng: number;
  name?: string;
  status?: string;
}

/** 3D 模型（glTF/GLB）：场站/设备三维模型，Cesium Entity Model 加载 */
export interface GisModel {
  lat: number;
  lng: number;
  /** 模型地址：本地 /models/xxx.glb 或公网 CORS 允许的 glTF/GLB */
  url: string;
  scale?: number;
  /** 朝向（度，0=正北顺时针） */
  heading?: number;
  /** 离地高度（米） */
  height?: number;
  name?: string;
}

/** 3D Tiles：倾斜摄影 / BIM / 白模，整块 tileset 加载 */
export interface GisTileset {
  url: string;
  show?: boolean;
}

const props = defineProps<{
  center?: [number, number];
  zoom?: number;
  devicePoints?: DevicePoint[];
  /** 三维模型列表（glTF/GLB） */
  models?: GisModel[];
  /** 3D Tiles 列表（倾斜摄影/BIM） */
  tilesets?: GisTileset[];
}>();

const el = ref<HTMLDivElement>();
let viewer: any = null;
let ro: ResizeObserver | undefined;
let initWatcher: ResizeObserver | undefined;
let removed = false;
let initialized = false;

function initCesium() {
  if (initialized || removed || !el.value) return;
  const host = el.value;
  if (host.clientWidth === 0 || host.clientHeight === 0) return; // 尺寸未就绪，等待 watcher
  initialized = true;

  try {
    // 影像图层：默认高德矢量瓦片（国内可访问、中文标注、免 token）
    const imageryProvider = new Cesium.UrlTemplateImageryProvider({
      url: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
      subdomains: ['1', '2', '3', '4'],
      maximumLevel: 18,
    });

    viewer = new Cesium.Viewer(host, {
      baseLayer: new Cesium.ImageryLayer(imageryProvider),
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      animation: false,
      timeline: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      creditContainer: host as HTMLElement,
    } as any);

    // 隐藏默认 credit
    const credit = host.querySelector('.cesium-viewer-bottom');
    if (credit) (credit as HTMLElement).style.display = 'none';

    // 背景色与抗锯齿
    viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#0a1f3d');
    viewer.scene.globe.enableLighting = false;
    viewer.scene.skyAtmosphere.show = false;
    viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#071a33');

    // 视角定位：center = [纬度, 经度]，zoom 映射视角高度
    const [lat, lng] = props.center ?? [39.9, 116.4];
    const zoom = props.zoom ?? 10;
    const height = Math.max(20000, (20 - zoom) * 40000);
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(lng, lat, height),
      duration: 0.8,
    });

    // 点位标注（设备点/站点）
    (props.devicePoints ?? []).forEach((p) => {
      const statusColor =
        p.status === '异常'
          ? Cesium.Color.fromCssColorString('#ff4d4f')
          : Cesium.Color.fromCssColorString('#39d6f6');
      viewer.entities.add({
        position: Cesium.Cartesian3.fromDegrees(p.lng, p.lat),
        point: { pixelSize: 9, color: statusColor, outlineColor: Cesium.Color.WHITE, outlineWidth: 1.5 },
        label: {
          text: p.name ?? '',
          font: '12px sans-serif',
          fillColor: Cesium.Color.WHITE,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          outlineWidth: 2,
          outlineColor: Cesium.Color.BLACK,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
          pixelOffset: new Cesium.Cartesian2(0, -12),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
    });

    // 三维模型（glTF/GLB）：场站、设备等 3D 实体
    (props.models ?? []).forEach((m) => {
      const pos = Cesium.Cartesian3.fromDegrees(m.lng, m.lat, m.height ?? 0);
      const entity: Record<string, unknown> = {
        position: pos,
        model: {
          uri: m.url,
          scale: m.scale ?? 1,
          minimumPixelSize: 48,
          maximumScale: 4000,
        },
        orientation: Cesium.Transforms.headingPitchRollQuaternion(
          pos,
          new Cesium.HeadingPitchRoll(Cesium.Math.toRadians(m.heading ?? 0), 0, 0),
        ),
      };
      if (m.name) {
        entity.label = {
          text: m.name,
          font: '12px sans-serif',
          fillColor: Cesium.Color.WHITE,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          outlineWidth: 2,
          outlineColor: Cesium.Color.BLACK,
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
          pixelOffset: new Cesium.Cartesian2(0, -14),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        };
      }
      viewer.entities.add(entity as unknown as Cesium.Entity);
    });

    // 3D Tiles（倾斜摄影 / BIM 白模）
    (props.tilesets ?? []).forEach(async (t) => {
      try {
        const tileset = await Cesium.Cesium3DTileset.fromUrl(t.url);
        tileset.show = t.show ?? true;
        viewer.scene.primitives.add(tileset);
      } catch (e) {
        console.warn('[PipelineMap] 3D Tiles 加载失败（可能无网络/CORS）', t.url, e);
      }
    });

    // 布局完成后校正（面板懒加载/尺寸变化）
    setTimeout(() => {
      try {
        viewer?.resize();
      } catch {
        /* 忽略 */
      }
    }, 80);

    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        try {
          viewer?.resize();
        } catch {
          /* 忽略 */
        }
      });
      ro.observe(host);
    }
  } catch (e) {
    console.error('[PipelineMap] Cesium 初始化失败', e);
  }
}

onMounted(async () => {
  if (!el.value) return;
  await nextTick();
  if (removed) return;

  const tryInit = () => {
    if (!el.value) return false;
    if (el.value.clientWidth > 0 && el.value.clientHeight > 0) {
      initCesium();
      return true;
    }
    return false;
  };

  if (tryInit()) return;

  // 容器尺寸未就绪（懒加载/窄视口下 center 列可能为 0）：
  // RO 检测 + 轮询兜底，确保尺寸就绪后必然初始化 Cesium。
  let poll: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    if (poll) clearInterval(poll);
    initWatcher?.disconnect();
    initWatcher = undefined;
  };
  poll = setInterval(() => {
    if (tryInit()) stop();
  }, 250);
  // 最多等待 30s，超时后停止轮询（由外部 resize 再触发）
  setTimeout(() => { if (poll) { clearInterval(poll); poll = undefined; } }, 30000);
  if (typeof ResizeObserver !== 'undefined') {
    initWatcher = new ResizeObserver(() => {
      if (tryInit()) stop();
    });
    initWatcher.observe(el.value);
  }
});

onBeforeUnmount(() => {
  removed = true;
  ro?.disconnect();
  initWatcher?.disconnect();
  try {
    viewer?.destroy();
  } catch {
    /* 忽略 */
  }
  viewer = null;
});
</script>

<template>
  <div
    ref="el"
    class="pipeline-map"
    style="position: relative; width: 100%; height: 100%; overflow: hidden; background: #071a33;"
  />
</template>

<style>
.pipeline-map .cesium-viewer,
.pipeline-map .cesium-viewer-cesiumWidgetContainer,
.pipeline-map canvas {
  width: 100% !important;
  height: 100% !important;
}
.pipeline-map .cesium-widget-credits {
  display: none !important;
}
</style>
