<script setup lang="ts">
import { onMounted, ref } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/** 管网地图：Leaflet 2D 示例；生产可按配置切换 Cesium 3D 场景 */
const props = defineProps<{ center?: [number, number]; zoom?: number; devicePoints?: unknown[] }>();
const el = ref<HTMLDivElement>();
// 类型放宽：骨架阶段 leaflet 用宽松 shim，生产换 @types/leaflet
let map: any;

onMounted(() => {
  map = L.map(el.value!).setView(props.center ?? [39.9, 116.4], props.zoom ?? 10);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap',
  }).addTo(map);
  (props.devicePoints ?? []).forEach((p: any) => {
    L.circleMarker([p.lat, p.lng], { radius: 6, color: '#39D6F6' })
      .addTo(map!)
      .bindPopup(`<b>${p.name}</b><br/>状态：${p.status}`);
  });
});
</script>

<template>
  <div ref="el" style="width: 100%; height: 100%; background: #06162e;"></div>
</template>
