<script setup lang="ts">
/**
 * 管网 GIS 地图（Cesium 3D）
 * 统一使用 Cesium 渲染：支持 center/zoom 指定城市中心点与视角高度、devicePoints 点位标注。
 * 底图用 OpenStreetMap（开源无 token）；生产可换天地图/高德/ArcGIS 影像（在 options.imagery 配置）。
 * Cesium 静态资源：dev 走 public/cesium，build 由 vite-plugin-static-copy 从 node_modules 复制。
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

// 必须在 import cesium 之前设置静态资源基础路径
(window as any).CESIUM_BASE_URL = '/cesium/';

import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';

export interface DevicePoint {
  lat: number;
  lng: number;
  name?: string;
  status?: string;
}

const props = defineProps<{
  center?: [number, number];
  zoom?: number;
  devicePoints?: DevicePoint[];
}>();

const el = ref<HTMLDivElement>();
let viewer: any = null;
let ro: ResizeObserver | undefined;
let removed = false;

onMounted(async () => {
  if (!el.value) return;
  await nextTick();
  if (removed) return;

  try {
    // 影像图层：默认 OpenStreetMap；如需天地图，传 options.imagery = { type:'tianditu', token } 由上层扩展
    const imageryProvider = new Cesium.OpenStreetMapImageryProvider({
      url: 'https://tile.openstreetmap.org/',
    });

    viewer = new Cesium.Viewer(el.value, {
      imageryProvider,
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
      // 深色科技感地表
      baseLayer: false,
      creditContainer: el.value as HTMLElement,
    } as any);

    // 隐藏默认 credit
    const credit = el.value?.querySelector('.cesium-viewer-bottom');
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
      ro.observe(el.value);
    }
  } catch (e) {
    console.error('[PipelineMap] Cesium 初始化失败', e);
  }
});

onBeforeUnmount(() => {
  removed = true;
  ro?.disconnect();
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
