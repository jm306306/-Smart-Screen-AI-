<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/** 管网地图：Leaflet 2D 示例；生产可按配置切换 Cesium 3D 场景 */
const props = defineProps<{ center?: [number, number]; zoom?: number; devicePoints?: unknown[] }>();
const el = ref<HTMLDivElement>();
// 类型放宽：骨架阶段 leaflet 用宽松 shim，生产换 @types/leaflet
let map: any;
let ro: ResizeObserver | undefined;

onMounted(async () => {
  if (!el.value) return;
  await nextTick(); // 等 grid/面板布局完成，避免容器高度为 0 时初始化

  map = L.map(el.value, { zoomControl: true }).setView(
    props.center ?? [39.9, 116.4],
    props.zoom ?? 10,
  );
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);
  (props.devicePoints ?? []).forEach((p: any) => {
    L.circleMarker([p.lat, p.lng], { radius: 6, color: '#39D6F6' })
      .addTo(map!)
      .bindPopup(`<b>${p.name}</b><br/>状态：${p.status}`);
  });

  // 布局完成后校正尺寸（懒加载/面板尺寸变化时地图可能塌陷或溢出）
  setTimeout(() => map?.invalidateSize(), 60);

  // 容器尺寸变化时同步地图尺寸
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      try {
        map?.invalidateSize();
      } catch {
        /* 忽略 */
      }
    });
    ro.observe(el.value);
  }
});

onBeforeUnmount(() => {
  ro?.disconnect();
  map?.remove();
});
</script>

<template>
  <div
    ref="el"
    style="position: relative; width: 100%; height: 100%; overflow: hidden; background: #06162e;"
  ></div>
</template>
