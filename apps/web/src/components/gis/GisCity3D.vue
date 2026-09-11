<script setup lang="ts">
/**
 * GisCity3D —— Three.js 程序化 3D 智慧城市场景（科技风）
 * 对标 le5le/DataV 3D 大屏：发光道路网格 + 高楼群 + 路口信号灯 + 车流粒子 + 环绕相机
 * 不依赖外部模型，离线可跑；props.options 可配数量/颜色/密度/自动环绕
 */
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface GisCity3DOptions {
  /** 楼栋数量（默认 48） */
  buildings?: number;
  /** 道路网格尺寸（默认 800） */
  gridSize?: number;
  /** 主题主色（默认 0x39d6f6 科技蓝） */
  color?: number;
  /** 车流粒子数（默认 120，0 关闭） */
  traffic?: number;
  /** 自动环绕（默认 true） */
  autoRotate?: boolean;
  /** 相机初始高度（默认 420） */
  cameraHeight?: number;
  /** 场景标题（如：智慧交通 3D 路口） */
  title?: string;
}

const props = defineProps<{
  options?: GisCity3DOptions;
  title?: string;
}>();

const host = ref<HTMLDivElement | null>(null);
const titleText = ref(props.title ?? props.options?.title ?? '');

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let raf = 0;
let resizeObs: ResizeObserver | null = null;
const disposables: Array<() => void> = [];
const trafficPts: { mesh: THREE.Points; axis: 'x' | 'z'; speed: number; offset: number; range: number }[] = [];
const signalLights: { mesh: THREE.Mesh; colors: number[]; phase: number; period: number }[] = [];
let clock = new THREE.Clock();

function hex(c?: number): number {
  return c ?? 0x39d6f6;
}

function init(): void {
  if (!host.value) return;
  const box = host.value.getBoundingClientRect();
  const w = Math.max(box.width, 200);
  const h = Math.max(box.height, 200);
  const opt = props.options ?? {};
  const main = hex(opt.color);
  const gridSize = opt.gridSize ?? 800;
  const buildings = opt.buildings ?? 48;
  const traffic = opt.traffic ?? 120;
  const cameraHeight = opt.cameraHeight ?? 420;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050b1c);
  scene.fog = new THREE.Fog(0x050b1c, gridSize * 0.7, gridSize * 1.6);

  camera = new THREE.PerspectiveCamera(50, w / h, 1, 4000);
  camera.position.set(0, cameraHeight, cameraHeight * 1.05);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
  host.value.appendChild(renderer.domElement);

  // 轨道控制：拖拽旋转/滚轮缩放
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI / 2.15;
  controls.minDistance = 120;
  controls.maxDistance = gridSize * 1.4;
  controls.autoRotate = opt.autoRotate ?? true;
  controls.autoRotateSpeed = 0.7;

  // 地面网格（发光科技底）
  const grid = new THREE.GridHelper(gridSize, 24, main, 0x1a3a66);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.5;
  scene.add(grid);
  disposables.push(() => grid.geometry.dispose());
  (grid.material as THREE.Material).dispose();

  // 道路网格（横向/纵向发光主干道 + 双向车道线）
  const roadMat = new THREE.LineBasicMaterial({ color: main, transparent: true, opacity: 0.85 });
  const roadGeo = new THREE.BufferGeometry();
  const pts: number[] = [];
  const step = gridSize / 6;
  for (let i = -3; i <= 3; i++) {
    const p = i * step;
    // 纵向道路（x 向车流）
    pts.push(-gridSize / 2, 0.2, p, gridSize / 2, 0.2, p);
    // 横向道路（z 向车流）
    pts.push(p, 0.2, -gridSize / 2, p, 0.2, gridSize / 2);
  }
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const roads = new THREE.LineSegments(roadGeo, roadMat);
  scene.add(roads);
  disposables.push(() => { roadGeo.dispose(); roadMat.dispose(); });

  // 道路路面（半透明发光条）
  const laneMat = new THREE.MeshBasicMaterial({ color: main, transparent: true, opacity: 0.06 });
  const laneGeo = new THREE.BoxGeometry(gridSize, 0.5, gridSize * 0.06);
  for (let i = -3; i <= 3; i++) {
    const p = i * step;
    const laneX = new THREE.Mesh(laneGeo, laneMat); laneX.position.set(0, -0.1, p); scene.add(laneX);
    const laneZ = new THREE.Mesh(laneGeo, laneMat); laneZ.rotation.y = Math.PI / 2; laneZ.position.set(p, -0.1, 0); scene.add(laneZ);
  }
  disposables.push(() => { laneGeo.dispose(); laneMat.dispose(); });

  // 高楼群（半透明发光体 + 描边 + 顶部光点）
  const bMat = new THREE.MeshBasicMaterial({ color: 0x123a66, transparent: true, opacity: 0.9 });
  const eMat = new THREE.LineBasicMaterial({ color: main, transparent: true, opacity: 0.75 });
  const topMat = new THREE.PointsMaterial({ color: main, size: 4, transparent: true, opacity: 0.9 });
  const topGeo = new THREE.BufferGeometry();
  const topPts: number[] = [];
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  for (let i = 0; i < buildings; i++) {
    const wb = rnd(18, 40);
    const db = rnd(18, 40);
    const hb = rnd(30, 150);
    const g = new THREE.BoxGeometry(wb, hb, db);
    const m = new THREE.Mesh(g, bMat);
    const cx = (Math.floor(rnd(-2.6, 2.6)) + rnd(-0.35, 0.35)) * step * 0.95;
    const cz = (Math.floor(rnd(-2.6, 2.6)) + rnd(-0.35, 0.35)) * step * 0.95;
    m.position.set(cx, hb / 2, cz);
    scene.add(m);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g), eMat);
    edges.position.copy(m.position);
    scene.add(edges);
    topPts.push(cx, hb + 1, cz);
    disposables.push(() => { g.dispose(); edges.geometry.dispose(); });
  }
  topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPts, 3));
  const tops = new THREE.Points(topGeo, topMat);
  scene.add(tops);
  disposables.push(() => { topGeo.dispose(); topMat.dispose(); bMat.dispose(); eMat.dispose(); });

  // 路口信号灯（红黄绿三色定时切换）
  const lampGeo = new THREE.CylinderGeometry(4, 4, 26, 12);
  for (let i = -2; i <= 2; i += 1) {
    for (let j = -2; j <= 2; j += 1) {
      const lx = i * step;
      const lz = j * step;
      if (Math.abs(lx) < step * 0.3 && Math.abs(lz) < step * 0.3) continue; // 中心路口留空
      const poleMat = new THREE.MeshBasicMaterial({ color: 0x2a4a77 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2, 30, 8), poleMat);
      pole.position.set(lx, 15, lz);
      scene.add(pole);
      const bulb = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color: 0xff4d4f }));
      bulb.position.set(lx, 34, lz);
      scene.add(bulb);
      signalLights.push({ mesh: bulb, colors: [0xff4d4f, 0xf5b042, 0x36d676], phase: Math.random(), period: rnd(4.5, 7) });
      disposables.push(() => pole.geometry.dispose());
    }
  }
  lampGeo.dispose();

  // 车流粒子（沿道路移动的发光点）
  if (traffic > 0) {
    const tGeo = new THREE.BufferGeometry();
    const tPts: number[] = [];
    const tMat = new THREE.PointsMaterial({ color: 0x66d9ff, size: 3.6, transparent: true, opacity: 0.95 });
    for (let i = 0; i < traffic; i++) {
      const axis = i % 2 === 0 ? 'x' : 'z';
      const lane = (Math.floor(rnd(-3, 3)) + (axis === 'x' ? rnd(-0.28, 0.28) : rnd(-0.28, 0.28))) * step;
      const range = gridSize / 2 - 4;
      if (axis === 'x') tPts.push(rnd(-range, range), 0.6, lane);
      else tPts.push(lane, 0.6, rnd(-range, range));
      trafficPts.push({ mesh: null as unknown as THREE.Points, axis, speed: rnd(55, 110), offset: rnd(0, range), range });
    }
    tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPts, 3));
    const ptsMesh = new THREE.Points(tGeo, tMat);
    scene.add(ptsMesh);
    trafficPts.forEach((t) => (t.mesh = ptsMesh));
    disposables.push(() => { tGeo.dispose(); tMat.dispose(); });
  }

  // 中央核心建筑（发光的指挥中心，替代小鸭子做演示主体）
  const coreMat = new THREE.MeshBasicMaterial({ color: main, transparent: true, opacity: 0.95 });
  const core = new THREE.Mesh(new THREE.BoxGeometry(52, 66, 52), coreMat);
  core.position.set(0, 33, 0);
  scene.add(core);
  const coreEdges = new THREE.LineSegments(new THREE.EdgesGeometry(core.geometry), new THREE.LineBasicMaterial({ color: 0x9be8ff }));
  coreEdges.position.copy(core.position);
  scene.add(coreEdges);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(44, 52, 48),
    new THREE.MeshBasicMaterial({ color: main, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.8;
  scene.add(ring);
  disposables.push(() => { core.geometry.dispose(); coreEdges.geometry.dispose(); ring.geometry.dispose(); });

  // 环境点缀：光柱粒子
  const glowGeo = new THREE.BufferGeometry();
  const glowPts: number[] = [];
  for (let i = 0; i < 60; i++) {
    glowPts.push(rnd(-gridSize / 2, gridSize / 2), rnd(0, 260), rnd(-gridSize / 2, gridSize / 2));
  }
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3));
  const glow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ color: 0x2f7bd9, size: 2.4, transparent: true, opacity: 0.5 }));
  scene.add(glow);
  disposables.push(() => { glowGeo.dispose(); });

  // 自适应
  resizeObs = new ResizeObserver(() => {
    if (!host.value || !renderer || !camera) return;
    const r = host.value.getBoundingClientRect();
    const nw = Math.max(r.width, 200);
    const nh = Math.max(r.height, 200);
    camera.aspect = nw / nh;
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh);
  });
  resizeObs.observe(host.value);

  clock = new THREE.Clock();
  animate();
}

function animate(): void {
  if (!renderer || !scene || !camera) return;
  raf = requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;

  // 车流：按起点+速度沿轴往返（用 Points 内点偏移实现）
  if (trafficPts.length > 0) {
    const pos = trafficPts[0].mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const per = 3;
    for (let i = 0; i < trafficPts.length; i++) {
      const tp = trafficPts[i];
      const idx = i * per;
      const dir = Math.sin(t * tp.speed / 60 + tp.offset) > 0 ? 1 : -1;
      // 距离中心偏移
      const cur = (t * (tp.speed * 0.6) + tp.offset * 40) % (tp.range * 2);
      const v = -tp.range + cur;
      const laneV = arr[idx + (tp.axis === 'x' ? 2 : 0)];
      if (tp.axis === 'x') { arr[idx] = v; arr[idx + 1] = 0.6; arr[idx + 2] = laneV; }
      else { arr[idx] = laneV; arr[idx + 1] = 0.6; arr[idx + 2] = v; }
      void dir;
    }
    pos.needsUpdate = true;
  }

  // 信号灯切换
  for (const s of signalLights) {
    const p = (t / s.period + s.phase) % 1;
    const c = p < 0.4 ? s.colors[0] : p < 0.5 ? s.colors[1] : s.colors[2];
    (s.mesh.material as THREE.MeshBasicMaterial).color.setHex(c);
    const glowUp = 1 + Math.sin(t * 3 + s.phase * 7) * 0.08;
    s.mesh.scale.set(glowUp, glowUp, glowUp);
  }

  controls?.update();
  renderer.render(scene, camera);
}

function dispose(): void {
  cancelAnimationFrame(raf);
  resizeObs?.disconnect();
  controls?.dispose();
  disposables.forEach((fn) => fn());
  disposables.length = 0;
  signalLights.length = 0;
  trafficPts.length = 0;
  if (renderer) {
    renderer.dispose();
    renderer.domElement.remove();
    renderer = null;
  }
  scene = null;
  camera = null;
}

onMounted(() => {
  init();
});
onBeforeUnmount(() => {
  dispose();
});

watch(
  () => props.options,
  () => {
    dispose();
    init();
  },
  { deep: true },
);
</script>

<template>
  <div class="gis-city3d" :style="{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }">
    <div ref="host" style="width: 100%; height: 100%;" />
    <div
      v-if="titleText"
      class="city3d-title"
      :style="{
        position: 'absolute',
        top: '14px',
        left: '50%',
        transform: 'translateX(-50%)',
        color: 'rgba(155,232,255,0.9)',
        fontSize: '16px',
        letterSpacing: '3px',
        textShadow: '0 0 12px rgba(57,214,246,0.6)',
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
        fontFamily: 'inherit',
      }"
    >
      {{ titleText }}
    </div>
  </div>
</template>
