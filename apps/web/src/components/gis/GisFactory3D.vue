<script setup lang="ts">
/**
 * GisFactory3D —— Three.js 程序化 3D 工业场站/厂区场景（油气管道场站风格）
 * 场景要素：山地地表 + 硬化作业区 + 立式储罐/球罐 + 红顶厂房/办公楼 + 黄色管线 + 红色标识桩
 *          + 围栏 + 绿化树木 + 进厂道路；右上角 N 指北针 + 缩放控件
 * 不依赖外部模型，离线可跑；写实色调，环绕相机 + 拖拽/滚轮
 */
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface GisFactory3DOptions {
  /** 场站名（左上角悬浮标题） */
  title?: string;
  /** 立式储罐数量（默认 4） */
  tanks?: number;
  /** 球罐数量（默认 2） */
  spheres?: number;
  /** 自动环绕（默认 true） */
  autoRotate?: boolean;
  /** 科技蓝风格（默认 false=写实） */
  tech?: boolean;
  /** 相机初始高度（默认 260） */
  cameraHeight?: number;
}

const props = defineProps<{
  options?: GisFactory3DOptions;
  title?: string;
}>();

const emit = defineEmits<{
  (e: 'station-click', station: { id: string; name: string; type: string; position: [number, number]; status?: string; color?: string; detail?: Record<string, unknown> }): void;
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
let clock = new THREE.Clock();
const HOME_POS = new THREE.Vector3(0, 0, 0);
/** 点击联动目标（raycast） */
const pickTargets: Array<{ mesh: THREE.Object3D; station: Record<string, unknown> }> = [];
/** 罐体液位柱（动态波动） */
const tankLevels: { mesh: THREE.Mesh; base: number; phase: number }[] = [];
/** 管线流动粒子 */
const flowParticles: { mesh: THREE.Mesh; path: [number, number][]; speed: number }[] = [];
/** 告警闪烁点 */
const alarmPoints: { mesh: THREE.Mesh; phase: number }[] = [];
/** 进场车辆 */
let car: THREE.Group | null = null;
/** 场景尺度（init 与 animate 共用） */
const SCENE_SCALE = 400;
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();

function dispose(): void {
  cancelAnimationFrame(raf);
  resizeObs?.disconnect();
  controls?.dispose();
  disposables.forEach((fn) => fn());
  disposables.length = 0;
  if (renderer) {
    renderer.dispose();
    renderer.domElement.remove();
    renderer = null;
  }
  scene = null;
  camera = null;
}

function zoomBy(factor: number): void {
  if (!camera || !controls) return;
  camera.position.multiplyScalar(factor);
  controls.update();
}

function resetView(): void {
  if (!camera || !controls) return;
  const opt = props.options ?? {};
  const h = opt.cameraHeight ?? 150;
  camera.position.set(0, h, h * 1.05);
  camera.lookAt(0, 0, 0);
  controls.update();
}

function init(): void {
  if (!host.value) return;
  const box = host.value.getBoundingClientRect();
  const w = Math.max(box.width, 200);
  const h = Math.max(box.height, 200);
  const opt = props.options ?? {};
  const tech = opt.tech ?? false;
  const S = SCENE_SCALE; // 场景尺度

  // 主题色（写实 or 科技蓝）
  const C = {
    ground: tech ? 0x0b1630 : 0x5a7054,
    hard: tech ? 0x13224a : 0x8b8e84,
    tank: tech ? 0x1e3f73 : 0xc8ccd4,
    tankRing: tech ? 0x39d6f6 : 0xd84a3a,
    sphere: tech ? 0x1b3a6b : 0xe8ecef,
    roof: tech ? 0x123a66 : 0xc94a3c,
    wall: tech ? 0x0f2a52 : 0xb8bcc2,
    pipe: tech ? 0x39d6f6 : 0xf2c14e,
    stake: tech ? 0x39d6f6 : 0xd6453c,
    fence: tech ? 0x1e4d80 : 0x8a9aa8,
    road: tech ? 0x16305c : 0xa8aba2,
    tree: tech ? 0x0f5c8a : 0x3f7d46,
    trunk: tech ? 0x1b3a6b : 0x6b4a2f,
    fog: tech ? 0x050b1c : 0xaebfb4,
  };

  scene = new THREE.Scene();
  scene.background = new THREE.Color(tech ? 0x050b1c : 0x9fb8c8);
  scene.fog = new THREE.Fog(C.fog, S * 1.3, S * 2.4);
  const camH = opt.cameraHeight ?? 150;

  camera = new THREE.PerspectiveCamera(50, w / h, 1, 3000);
  camera.position.set(0, camH, camH * 1.05);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
  renderer.shadowMap.enabled = false;
  host.value.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI / 2.12;
  controls.minDistance = 40;
  controls.maxDistance = S * 1.3;
  controls.autoRotate = opt.autoRotate ?? true;
  controls.autoRotateSpeed = 0.35;
  controls.target.set(0, 0, 0);
  controls.update(); // 立即同步内部 spherical，避免 damping 重置相机位置

  // 灯光
  const amb = new THREE.AmbientLight(0xffffff, tech ? 0.6 : 0.78);
  scene.add(amb);
  const dir = new THREE.DirectionalLight(0xffffff, 1.05);
  dir.position.set(S * 0.5, S * 0.8, S * 0.4);
  scene.add(dir);
  const dir2 = new THREE.DirectionalLight(0x88ccff, 0.35);
  dir2.position.set(-S * 0.4, S * 0.3, -S * 0.5);
  scene.add(dir2);

  const stdMat = (color: number, opts: Record<string, unknown> = {}) => {
    const m = new THREE.MeshPhongMaterial({ color, ...opts });
    disposables.push(() => m.dispose());
    return m;
  };
  const geo = (g: THREE.BufferGeometry) => {
    disposables.push(() => g.dispose());
    return g;
  };

  // 地表（山地绿）
  const ground = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(S * 2.4, S * 2.4, 1, 1)),
    stdMat(C.ground),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  scene.add(ground);

  // 硬化作业区（灰）
  const hard = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(S * 0.62, S * 0.46)),
    stdMat(C.hard),
  );
  hard.rotation.x = -Math.PI / 2;
  hard.position.y = -0.6;
  scene.add(hard);

  // 进厂道路（浅灰长条）
  const road = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(S * 0.16, S * 0.9)),
    stdMat(C.road),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, -0.9, -S * 0.32);
  scene.add(road);

  // 围栏（四边）
  const fenceMat = stdMat(C.fence);
  const postG = geo(new THREE.CylinderGeometry(0.8, 0.8, 5, 6));
  for (let i = -5; i <= 5; i++) {
    for (const [fx, fz] of [[-S * 0.31, i * S * 0.06], [S * 0.31, i * S * 0.06], [i * S * 0.06, -S * 0.23], [i * S * 0.06, S * 0.23]] as const) {
      const p = new THREE.Mesh(postG, fenceMat);
      p.position.set(fx, 2.5, fz);
      scene.add(p);
    }
  }
  const railG = geo(new THREE.BoxGeometry(1, 0.8, S * 0.62));
  for (const [fx, fz] of [[0, -S * 0.23], [0, S * 0.23]] as const) {
    const r1 = new THREE.Mesh(railG, fenceMat);
    r1.position.set(fx, 3.4, fz);
    scene.add(r1);
  }
  const railG2 = geo(new THREE.BoxGeometry(S * 0.62, 0.8, 1));
  for (const [fx, fz] of [[-S * 0.31, 0], [S * 0.31, 0]] as const) {
    const r2 = new THREE.Mesh(railG2, fenceMat);
    r2.position.set(fx, 3.4, fz);
    scene.add(r2);
  }

  // 立式储罐区（左侧）
  const tanks = opt.tanks ?? 4;
  const tankMat = stdMat(C.tank);
  const ringMat = stdMat(C.tankRing);
  const tankG = geo(new THREE.CylinderGeometry(13, 13, 46, 20));
  const tankTopG = geo(new THREE.CylinderGeometry(13.6, 13.6, 3, 20));
  const liqMat = stdMat(tech ? 0x1e7fb0 : 0x3f7d46, { transparent: true, opacity: 0.65 });
  const liqG = geo(new THREE.CylinderGeometry(11.2, 11.2, 20, 16));
  for (let i = 0; i < tanks; i++) {
    const t = new THREE.Mesh(tankG, tankMat);
    const x = -S * 0.2 + (i % 2) * 34;
    const z = -S * 0.1 + Math.floor(i / 2) * 40;
    t.position.set(x, 23, z);
    scene.add(t);
    const top = new THREE.Mesh(tankTopG, ringMat);
    top.position.set(x, 47.5, z);
    scene.add(top);
    // 红色环带
    const band = new THREE.Mesh(geo(new THREE.CylinderGeometry(13.3, 13.3, 3, 20)), ringMat);
    band.position.set(x, 16, z);
    scene.add(band);
    // 罐体液位柱（波动）
    const liq = new THREE.Mesh(liqG, liqMat);
    liq.position.set(x, 10, z);
    scene.add(liq);
    tankLevels.push({ mesh: liq, base: 0.55 + (i % 3) * 0.1, phase: i * 0.9 });
    // 点击目标：储罐
    pickTargets.push({
      mesh: t,
      station: {
        id: `tank-${i + 1}`,
        name: `T-${101 + i} 立式储罐`,
        type: '储罐',
        position: [40.84 + (i % 2) * 0.01, 111.75 + Math.floor(i / 2) * 0.012] as [number, number],
        status: i === 1 ? 'warning' : 'normal',
        detail: { 容积: '20000 m³', 液位: `${(0.55 + (i % 3) * 0.1).toFixed(2)}`, 温度: `${38 + i * 3} ℃`, 压力: '0.8 MPa', 状态: i === 1 ? '检修中' : '运行正常' },
      },
    });
  }

  // 球罐（右侧）
  const spheres = opt.spheres ?? 2;
  const sphMat = stdMat(C.sphere);
  const sphG = geo(new THREE.SphereGeometry(14, 24, 18));
  const legMat = stdMat(0x7a7f88);
  const legG = geo(new THREE.CylinderGeometry(1.2, 1.2, 8, 6));
  for (let i = 0; i < spheres; i++) {
    const s = new THREE.Mesh(sphG, sphMat);
    const x = S * 0.18 + i * 40;
    s.position.set(x, 22, -S * 0.06);
    scene.add(s);
    for (let k = 0; k < 4; k++) {
      const leg = new THREE.Mesh(legG, legMat);
      leg.position.set(x + (k % 2 === 0 ? -8 : 8), 4, -S * 0.06 + (k < 2 ? -8 : 8));
      scene.add(leg);
    }
    pickTargets.push({
      mesh: s,
      station: {
        id: `sphere-${i + 1}`,
        name: `S-${201 + i} 球罐`,
        type: '球罐',
        position: [40.85, 111.78 + i * 0.015] as [number, number],
        status: 'normal',
        detail: { 容积: '5000 m³', 介质: '液化气', 液位: `${52 + i * 8}%`, 温度: '24 ℃', 压力: '1.2 MPa' },
      },
    });
  }

  // 红顶厂房 + 办公楼
  const wallMat = stdMat(C.wall);
  const roofMat = stdMat(C.roof);
  const factory = new THREE.Mesh(geo(new THREE.BoxGeometry(64, 26, 38)), wallMat);
  factory.position.set(S * 0.14, 13, S * 0.08);
  scene.add(factory);
  const roof = new THREE.Mesh(geo(new THREE.BoxGeometry(68, 6, 42)), roofMat);
  roof.position.set(S * 0.14, 30, S * 0.08);
  scene.add(roof);
  const office = new THREE.Mesh(geo(new THREE.BoxGeometry(30, 22, 24)), wallMat);
  office.position.set(S * 0.02, 11, S * 0.14);
  scene.add(office);
  const officeRoof = new THREE.Mesh(geo(new THREE.BoxGeometry(33, 4, 27)), roofMat);
  officeRoof.position.set(S * 0.02, 24, S * 0.14);
  scene.add(officeRoof);

  // 黄色管线（连接罐区-厂房-球罐）
  const pipeMat = stdMat(C.pipe);
  const mkPipe = (x1: number, z1: number, x2: number, z2: number, y: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const seg = new THREE.Mesh(geo(new THREE.CylinderGeometry(2, 2, len, 10)), pipeMat);
    seg.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    seg.rotation.z = Math.PI / 2;
    seg.rotation.y = Math.atan2(dz, dx);
    scene!.add(seg);
    return seg;
  };
  // 罐区汇管（横向）
  const pipeSegs: Array<[number, number, number, number, number]> = [
    [-S * 0.34, -S * 0.1, S * 0.05, -S * 0.1, 6],
    [S * 0.05, -S * 0.1, S * 0.18, -S * 0.06, 6],
    [S * 0.18, -S * 0.06, S * 0.26, -S * 0.06, 6],
    [S * 0.05, -S * 0.1, S * 0.14, S * 0.08, 5],
  ];
  for (const seg of pipeSegs) {
    mkPipe(seg[0], seg[1], seg[2], seg[3], seg[4]);
    const mid: [number, number] = [(seg[0] + seg[2]) / 2, (seg[1] + seg[3]) / 2];
    // 管线点击目标（用路径中点小体）
    const hitG = geo(new THREE.SphereGeometry(6, 10, 8));
    const hitM = new THREE.Mesh(hitG, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0 }));
    hitM.position.set(mid[0], seg[4], mid[1]);
    scene.add(hitM);
    disposables.push(() => hitM.material.dispose());
    pickTargets.push({
      mesh: hitM,
      station: {
        id: `pipe-${seg[0].toFixed(0)}-${seg[1].toFixed(0)}`,
        name: 'DN400 外输管线',
        type: '管线',
        position: [40.84, 111.76] as [number, number],
        status: 'normal',
        detail: { 规格: 'DN400 / L415', 压力: '6.4 MPa', 流量: '1280 m³/h', 温度: '42 ℃', 输送介质: '成品油' },
      },
    });
    // 流动粒子路径
    flowParticles.push({
      mesh: new THREE.Mesh(
        geo(new THREE.SphereGeometry(1.4, 8, 6)),
        stdMat(tech ? 0x9be8ff : 0xfff2b0, { transparent: true, opacity: 0.95 }),
      ),
      path: [[seg[0], seg[1]], [seg[2], seg[3]]] as [number, number][],
      speed: 22 + Math.random() * 10,
    });
    const fp = flowParticles[flowParticles.length - 1];
    fp.mesh.position.set(seg[0], seg[4] + 1.5, seg[1]);
    scene.add(fp.mesh);
  }
  // 竖向立管
  const upPipe = new THREE.Mesh(geo(new THREE.CylinderGeometry(2, 2, 26, 10)), pipeMat);
  upPipe.position.set(S * 0.05, 20, -S * 0.1);
  scene.add(upPipe);

  // 红色标识桩
  const stakeMat = stdMat(C.stake);
  const stakeG = geo(new THREE.CylinderGeometry(1.4, 1.8, 7, 8));
  const stakeTopG = geo(new THREE.CylinderGeometry(2.4, 2.4, 1.4, 8));
  const stakePos: Array<[number, number]> = [[-S * 0.26, -S * 0.16], [S * 0.1, -S * 0.08], [S * 0.2, S * 0.12], [-S * 0.12, S * 0.1]];
  for (const [sx, sz] of stakePos) {
    const st = new THREE.Mesh(stakeG, stakeMat);
    st.position.set(sx, 3.5, sz);
    scene.add(st);
    const stTop = new THREE.Mesh(stakeTopG, stakeMat);
    stTop.position.set(sx, 8, sz);
    scene.add(stTop);
    pickTargets.push({
      mesh: stTop,
      station: {
        id: `stake-${sx.toFixed(0)}${sz.toFixed(0)}`,
        name: 'P-001 标识桩',
        type: '标识桩',
        position: [40.83, 111.74] as [number, number],
        status: 'normal',
        detail: { 桩号: 'K12+350', 类型: '转角桩', 埋深: '1.2 m', 检测时间: '2026-09-01' },
      },
    });
  }
  // 告警闪烁点（T-102 储罐顶部）
  const alarmMat = new THREE.MeshBasicMaterial({ color: 0xff4d4f, transparent: true, opacity: 0.9 });
  disposables.push(() => alarmMat.dispose());
  const alarmG = geo(new THREE.SphereGeometry(2.6, 10, 8));
  const alarm = new THREE.Mesh(alarmG, alarmMat);
  alarm.position.set(-S * 0.2 + 34, 56, -S * 0.1 + 40);
  scene.add(alarm);
  alarmPoints.push({ mesh: alarm, phase: 0 });

  // 绿化树木（环绕场区）
  const trunkMat = stdMat(C.trunk);
  const leafMat = stdMat(C.tree);
  const trunkG = geo(new THREE.CylinderGeometry(1.2, 1.8, 8, 6));
  const leafG = geo(new THREE.ConeGeometry(5.5, 10, 8));
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  for (let i = 0; i < 34; i++) {
    let tx = rnd(-S * 0.55, S * 0.55);
    let tz = rnd(-S * 0.42, S * 0.42);
    // 避开硬化区/道路
    if (Math.abs(tx) < S * 0.34 && Math.abs(tz) < S * 0.26) { tx = (tx < 0 ? -1 : 1) * S * 0.4; }
    const tr = new THREE.Mesh(trunkG, trunkMat);
    tr.position.set(tx, 4, tz);
    scene.add(tr);
    const leaf = new THREE.Mesh(leafG, leafMat);
    leaf.position.set(tx, 13, tz);
    scene.add(leaf);
  }

  // 进场车辆（沿进厂道路移动）
  const carBodyMat = stdMat(0xd8dde2);
  const carCabMat = stdMat(0x3f7d8c);
  const carBody = new THREE.Mesh(geo(new THREE.BoxGeometry(8, 3.4, 4.6)), carBodyMat);
  carBody.position.set(0, 1.7, 0);
  const carCab = new THREE.Mesh(geo(new THREE.BoxGeometry(4.2, 2.6, 4)), carCabMat);
  carCab.position.set(-1.2, 4.7, 0);
  car = new THREE.Group();
  car.add(carBody);
  car.add(carCab);
  car.position.set(0, 0, -S * 0.72);
  scene.add(car);

  // 场景外圈装饰：发光数据点（科技感）
  const markMat = new THREE.MeshBasicMaterial({ color: tech ? 0x39d6f6 : 0xffe28a, transparent: true, opacity: 0.85 });
  disposables.push(() => markMat.dispose());
  const markG = geo(new THREE.SphereGeometry(1.6, 10, 8));
  for (const [mx, mz] of [[-S * 0.31, -S * 0.23], [S * 0.31, S * 0.23], [-S * 0.31, S * 0.23], [S * 0.31, -S * 0.23]] as const) {
    const mk = new THREE.Mesh(markG, markMat);
    mk.position.set(mx, 4, mz);
    scene.add(mk);
  }

  // 点击联动（Raycaster）：点击储罐/球罐/管线/标识桩 → emit station-click 打开弹窗
  const onPick = (ev: MouseEvent): void => {
    if (!renderer || !camera || !host.value) return;
    const rect = host.value.getBoundingClientRect();
    pointerNDC.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    const hits = raycaster.intersectObjects(pickTargets.map((t) => t.mesh), false);
    if (hits.length > 0) {
      const hit = pickTargets.find((t) => t.mesh === hits[0].object);
      if (hit) emit('station-click', hit.station as never);
    }
  };
  renderer.domElement.addEventListener('click', onPick);
  disposables.push(() => renderer?.domElement.removeEventListener('click', onPick));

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

  // 罐体液位波动
  for (const lv of tankLevels) {
    const ratio = Math.max(0.25, Math.min(0.92, lv.base + Math.sin(t * 0.5 + lv.phase) * 0.12));
    lv.mesh.scale.y = ratio;
    lv.mesh.position.y = 10 * ratio;
  }
  // 管线流动粒子
  for (const fp of flowParticles) {
    const [a, b] = fp.path;
    const tt = (t * fp.speed / 100 + 0.5) % 1;
    fp.mesh.position.x = a[0] + (b[0] - a[0]) * tt;
    fp.mesh.position.z = a[1] + (b[1] - a[1]) * tt;
  }
  // 告警闪烁
  for (const ap of alarmPoints) {
    const s = 1 + Math.sin(t * 5 + ap.phase) * 0.5;
    ap.mesh.scale.set(s, s, s);
    (ap.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.abs(Math.sin(t * 5 + ap.phase)) * 0.45;
  }
  // 车辆进出（沿道路 z 轴往复）
  if (car) {
    const zz = -SCENE_SCALE * 0.72 + ((t * 16) % (SCENE_SCALE * 1.2));
    car.position.z = zz > SCENE_SCALE * 0.48 ? SCENE_SCALE * 0.48 - (zz - SCENE_SCALE * 0.48) : zz;
    car.rotation.y = Math.PI;
  }

  controls?.update();
  renderer.render(scene, camera);
}

const ctrlBtn: Record<string, string> = {
  width: '34px', height: '28px', borderRadius: '6px',
  background: 'rgba(8,20,40,0.55)', border: '1px solid rgba(57,214,246,0.5)',
  color: '#9be8ff', fontSize: '16px', lineHeight: '1', cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
};

onMounted(() => init());
onBeforeUnmount(() => dispose());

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
  <div class="gis-factory3d" :style="{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }">
    <div ref="host" style="width: 100%; height: 100%;" />
    <div
      v-if="titleText"
      class="factory3d-title"
      :style="{
        position: 'absolute',
        top: '16px',
        left: '20px',
        color: 'rgba(235,245,255,0.95)',
        fontSize: '16px',
        letterSpacing: '2px',
        textShadow: '0 1px 6px rgba(0,0,0,0.6)',
        pointerEvents: 'none',
        whiteSpace: 'nowrap',
        fontFamily: 'inherit',
      }"
    >
      {{ titleText }}
    </div>
    <!-- 右上角：指北针 + 缩放控件（仿数字孪生场景） -->
    <div
      class="factory3d-controls"
      :style="{
        position: 'absolute',
        top: '16px',
        right: '18px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '6px',
        userSelect: 'none',
      }"
    >
      <div
        :style="{
          width: '34px', height: '34px', borderRadius: '6px',
          background: 'rgba(8,20,40,0.55)', border: '1px solid rgba(57,214,246,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#9be8ff', fontSize: '15px', fontWeight: 700,
        }"
      >N</div>
      <button
        type="button"
        :style="ctrlBtn"
        @click="zoomBy(0.82)"
      >+</button>
      <button
        type="button"
        :style="ctrlBtn"
        @click="zoomBy(1.2)"
      >−</button>
      <button
        type="button"
        :style="ctrlBtn"
        @click="resetView"
      >⟳</button>
    </div>
  </div>
</template>
