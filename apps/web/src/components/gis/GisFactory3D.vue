<script setup lang="ts">
/**
 * GisFactory3D —— Three.js 程序化 3D 工业场站/厂区场景（油气管道场站风格）
 * 场景要素：山地地表 + 硬化作业区 + 立式储罐/球罐 + 红顶厂房/办公楼 + 黄色管线 + 红色标识桩
 *          + 围栏 + 绿化树木 + 进厂道路；右上角 N 指北针 + 缩放控件
 * 不依赖外部模型，离线可跑；写实色调，环绕相机 + 拖拽/滚轮
 */
import { onMounted, onBeforeUnmount, ref, watch, useAttrs } from 'vue';
import * as THREE from 'three';
import { perfGuard } from '@/core/perf-guard';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/** 外部模型（glTF/glb）加载配置：真实设备模型放到场景中，可点击弹出详情 */
export interface GisFactory3DModel {
  /** 模型文件地址（.glb/.gltf，如 /models/duck.glb 或 https://cdn.xxx/model.glb） */
  url: string;
  /** 模型名称（点击弹窗标题，默认取文件名） */
  name?: string;
  /** 缩放（默认 1） */
  scale?: number;
  /** 位置 x（默认 0） */
  x?: number;
  /** 位置 y（默认 0） */
  y?: number;
  /** 位置 z（默认 0） */
  z?: number;
  /** 绕 Y 轴旋转（弧度，默认 0） */
  rotY?: number;
  /** 点击弹窗附加详情 */
  detail?: Record<string, unknown>;
}

export interface GisFactory3DOptions {
  /** 场站名（左上角悬浮标题） */
  title?: string;
  /** 外部模型（单个或数组）：真实设备模型叠加进 3D 场景，可点击 */
  model?: GisFactory3DModel | GisFactory3DModel[];
  /** 行业场景：oilgas 油气场站 / traffic 交通公交站口 / water 水务水厂（默认 oilgas） */
  industry?: 'oilgas' | 'traffic' | 'water';
  /** 立式储罐数量（默认 4，oilgas 生效） */
  tanks?: number;
  /** 球罐数量（默认 2，oilgas 生效） */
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
/** 兼容 v-bind 展开传参：r.options 的字段（tanks/model/industry 等）会作为 attrs 进入组件 */
const attrs = useAttrs();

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
const flowParticles: { mesh: THREE.Object3D; path: [number, number][]; speed: number }[] = [];
/** 告警闪烁点 */
const alarmPoints: { mesh: THREE.Mesh; phase: number }[] = [];
/** 进场车辆 / 移动公交 */
let car: THREE.Group | null = null;
/** 已加载的外部模型（glTF/glb），用于 dispose 清理 */
const externalModels: THREE.Group[] = [];
/** 已加载/已尝试的模型 URL（去重，避免 watch 重复加载） */
const externalModelLoaded = new Set<string>();
/** 通用缩放呼吸元素（水面涟漪 / 信号灯球 / 告警点） */
const pulsers: { mesh: THREE.Mesh; base: number; amp: number; speed: number; phase: number }[] = [];
/** 颜色周期切换元素（红绿灯：红→绿→黄） */
const colorCyclers: { mesh: THREE.Mesh; colors: number[]; interval: number; phase: number }[] = [];
/** 聚焦动画目标（点击物体后相机飞近） */
let focus: { target: THREE.Vector3; radius: number; done: boolean } | null = null;
/** 场景尺度（init 与 animate 共用） */
const SCENE_SCALE = 400;
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();

function dispose(): void {
  cancelAnimationFrame(raf);
  resizeObs?.disconnect();
  // 清理外部模型（几何/材质），释放 GPU 资源
  for (const g of externalModels) {
    g.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
  }
  externalModels.length = 0;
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

/** 默认取景高度：按行业拉远到全场可见（首屏即可点击公交站/楼宇/储罐，无需手动缩小） */
/** 默认相机俯角（z 距离系数）：交通/水务用高俯视把公交站/楼宇/信号灯全部纳入画面，油气保持斜视观感 */
function cameraZFactor(industry?: string): number {
  if (industry === 'traffic' || industry === 'water') return 0.36;
  if (industry === 'oilgas') return 1.05;
  return 1.05;
}

function defaultCameraHeight(industry?: string): number {
  if (industry === 'traffic' || industry === 'water') return 360;
  if (industry === 'oilgas') return 300;
  return 150;
}

function zoomBy(factor: number): void {
  if (!camera || !controls) return;
  camera.position.multiplyScalar(factor);
  controls.update();
}

function resetView(): void {
  if (!camera || !controls) return;
  const opt = props.options ?? {};
  const h = opt.cameraHeight ?? defaultCameraHeight(opt.industry);
  camera.position.set(0, h, h * cameraZFactor(opt.industry));
  camera.lookAt(0, 0, 0);
  controls.update();
}

function init(): void {
  if (!host.value) return;
  const box = host.value.getBoundingClientRect();
  const w = Math.max(box.width, 200);
  const h = Math.max(box.height, 200);
  // v-bind 展开传参时字段在 attrs 上；props.options 方式时字段在 options 内——合并两者，props.options 优先级更高
  const opt: GisFactory3DOptions = { ...(attrs as GisFactory3DOptions), ...(props.options ?? {}) };
  if (props.title) opt.title = props.title;
  // 工业大屏默认科技板：写实浅色会与深蓝面板脱节（白地面、红砖墙、灰红罐）
  const tech = opt.tech ?? true;
  const industry = opt.industry ?? 'oilgas';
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
    // 场站围墙/大门/管道：tech 板下统一深蓝 + 青色亮边（写实板保留砖红）
    wallBody: tech ? 0x14365f : 0xa83228,
    wallCap: tech ? 0x39d6f6 : 0x6e362c,
    wallTop: tech ? 0x2bd0f0 : 0xd84a35,
    wallFoot: tech ? 0x0a1c33 : 0x4a3028,
    gateCol: tech ? 0x123253 : 0x5e3128,
    pipeMetal: tech ? 0x3d7fd0 : 0xc7ccd4,
    flange: tech ? 0x21558f : 0x9aa1a8,
  };
  // 设备材质双轨：写实板用原色，科技板统一深蓝金属 + 少量语义色点缀（红=故障点/黄=预警）
  const devMat = (real: number, techColor: number, rough = 0.8, metal = 0.3) => stdPbr(tech ? techColor : real, rough, metal);


  scene = new THREE.Scene();
  scene.background = new THREE.Color(tech ? 0x050b1c : 0x9fb8c8);
  scene.fog = new THREE.Fog(C.fog, S * 1.3, S * 2.4);
  const camH = opt.cameraHeight ?? defaultCameraHeight(opt.industry);

  camera = new THREE.PerspectiveCamera(50, w / h, 1, 3000);
  camera.position.set(0, camH, camH * cameraZFactor(opt.industry));
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({ antialias: true });
  // 性能守护：现场机降帧时按级别压像素比，别把 GPU 拖死
  const ratioFor = (lv: number) => (lv >= 3 ? 0.75 : lv >= 2 ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setPixelRatio(ratioFor(perfGuard.level.value));
  const onPerf = (e: Event) => {
    const lv = (e as CustomEvent<{ level: number }>).detail?.level ?? 0;
    renderer?.setPixelRatio(ratioFor(lv));
    if (controls) controls.autoRotate = lv < 2 && (opt.autoRotate ?? true);
  };
  window.addEventListener('ssai:perf', onPerf);
  disposables.push(() => window.removeEventListener('ssai:perf', onPerf));
  renderer.setSize(w, h);
  renderer.shadowMap.enabled = false;
  host.value.appendChild(renderer.domElement);

  // PBR 环境反射贴图（金属写实质感：银管高光 / 罐体环境反光）
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = tech ? 0.45 : 0.9;
    pmrem.dispose();
    disposables.push(() => { scene!.environment?.dispose(); });
  } catch { /* 环境贴图失败不阻塞渲染 */ }

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI / 2.12;
  controls.minDistance = 40;
  controls.maxDistance = S * 2.8; // 拉远可看周边环山地形扩展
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
  /** PBR 写实材质（金属/粗糙度 + 环境反射） */
  const stdPbr = (color: number, metalness = 0.0, roughness = 0.6, opts: Record<string, unknown> = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness, ...opts });
    disposables.push(() => m.dispose());
    return m;
  };
  const geo = (g: THREE.BufferGeometry) => {
    disposables.push(() => g.dispose());
    return g;
  };

  // 基础大地（行业各自细化，统一铺底）
  const ground = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(S * 3.4, S * 3.4, 1, 1)),
    stdMat(C.ground),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  scene.add(ground);

  // 科技板铺一层地面网格：工业 HUD 的"基准面"感，避免整片纯色地块显得像贴图缺失
  if (tech) {
    const grid = new THREE.GridHelper(S * 3.2, 48, 0x2f7bd6, 0x143a66);
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const m of gridMats) {
      m.transparent = true;
      m.opacity = 0.32;
    }
    grid.position.y = -1.82;
    scene.add(grid);
    disposables.push(() => {
      for (const m of gridMats) m.dispose();
    });
  }

  if (industry === 'traffic') {
    /* ========== 交通 · 高真实感路口（沥青路面/车道线/悬臂红绿灯/精细车辆/带窗建筑） ========== */
    const TEX = 256;
    const makeTex = (draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.Texture => {
      const cv = document.createElement('canvas');
      cv.width = TEX; cv.height = TEX;
      const ctx = cv.getContext('2d')!;
      draw(ctx, TEX);
      const tx = new THREE.CanvasTexture(cv);
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
      disposables.push(() => tx.dispose());
      return tx;
    };
    // 沥青（噪点质感）
    const asphalt = makeTex((ctx, s) => {
      ctx.fillStyle = '#3d434b'; ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 2800; i++) {
        const v = 52 + Math.random() * 44;
        ctx.fillStyle = `rgba(${v},${v},${v + 4},${0.22 + Math.random() * 0.3})`;
        ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 1.7, 1 + Math.random() * 1.7);
      }
    });
    // 人行道砖
    const sideTex = makeTex((ctx, s) => {
      ctx.fillStyle = '#85898e'; ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(38,42,46,0.45)'; ctx.lineWidth = 1;
      for (let x = 0; x <= s; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, s); ctx.stroke(); }
      for (let y = 0; y <= s; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke(); }
    });
    const asphaltMat = new THREE.MeshPhongMaterial({ map: asphalt, color: 0xffffff, shininess: 8 });
    disposables.push(() => asphaltMat.dispose());
    const sideMat = new THREE.MeshPhongMaterial({ map: sideTex, color: 0xffffff });
    disposables.push(() => sideMat.dispose());

    // 车行道（十字）
    const hRoad = new THREE.Mesh(geo(new THREE.PlaneGeometry(S * 1.5, S * 0.34)), asphaltMat);
    hRoad.rotation.x = -Math.PI / 2; hRoad.position.y = 0.04; scene.add(hRoad);
    const vRoad = new THREE.Mesh(geo(new THREE.PlaneGeometry(S * 0.34, S * 1.5)), asphaltMat);
    vRoad.rotation.x = -Math.PI / 2; vRoad.position.y = 0.04; scene.add(vRoad);
    // 人行道（四边）
    const hSide = new THREE.Mesh(geo(new THREE.PlaneGeometry(S * 1.5, S * 0.1)), sideMat);
    hSide.rotation.x = -Math.PI / 2; hSide.position.set(0, 0.05, S * 0.22); scene.add(hSide);
    const hSide2 = hSide.clone(); hSide2.position.z = -S * 0.22; scene.add(hSide2);
    const vSide = new THREE.Mesh(geo(new THREE.PlaneGeometry(S * 0.1, S * 1.5)), sideMat);
    vSide.rotation.x = -Math.PI / 2; vSide.position.set(S * 0.22, 0.05, 0); scene.add(vSide);
    const vSide2 = vSide.clone(); vSide2.position.x = -S * 0.22; scene.add(vSide2);
    // 车道线
    const mkLane = (w: number, h: number, color: number, ry: number) => {
      const m = new THREE.Mesh(geo(new THREE.PlaneGeometry(w, h)), stdMat(color));
      m.rotation.x = -Math.PI / 2; m.rotation.y = ry; m.position.y = 0.08;
      return m;
    };
    for (let x = -S * 0.64; x <= S * 0.64; x += 26) { // 东西路中心黄虚线
      const d = mkLane(13, 1.3, 0xe0c14a, 0); d.position.x = x; scene.add(d);
    }
    for (const off of [-S * 0.072, S * 0.072]) { // 东西路两侧白实线
      const s1 = mkLane(S * 1.5, 0.85, 0xcfd6dd, 0); s1.position.set(0, 0.08, off); scene.add(s1);
    }
    for (let z = -S * 0.64; z <= S * 0.64; z += 26) { // 南北路中心黄虚线
      const d = mkLane(13, 1.3, 0xe0c14a, Math.PI / 2); d.position.z = z; scene.add(d);
    }
    for (const off of [-S * 0.072, S * 0.072]) { // 南北路两侧白实线
      const s1 = mkLane(S * 1.5, 0.85, 0xcfd6dd, Math.PI / 2); s1.position.set(off, 0.08, 0); scene.add(s1);
    }
    // 斑马线（横穿东西路 + 南北路）
    const zebra = stdMat(0xe9ecef);
    for (const z0 of [-S * 0.13, S * 0.13]) {
      for (let x = -66; x <= 66; x += 14.6) {
        const zb = new THREE.Mesh(geo(new THREE.BoxGeometry(10.6, 0.07, 2.3)), zebra);
        zb.position.set(x, 0.08, z0); scene.add(zb);
      }
    }
    for (const x0 of [-S * 0.13, S * 0.13]) {
      for (let z = -66; z <= 66; z += 14.6) {
        const zb = new THREE.Mesh(geo(new THREE.BoxGeometry(2.3, 0.07, 10.6)), zebra);
        zb.position.set(x0, 0.08, z); scene.add(zb);
      }
    }
    // 路口中心环岛（草皮 + 路缘 + 中心树）
    const isleGrass = new THREE.Mesh(geo(new THREE.CylinderGeometry(10.5, 10.5, 0.5, 24)), stdMat(0x3f6b43));
    isleGrass.position.y = 0.35; scene.add(isleGrass);
    const isleRim = new THREE.Mesh(geo(new THREE.TorusGeometry(10.5, 0.9, 6, 28)), stdMat(0x9aa3ad));
    isleRim.rotation.x = Math.PI / 2; isleRim.position.y = 0.62; scene.add(isleRim);
    const isleTree = new THREE.Mesh(geo(new THREE.SphereGeometry(5.5, 12, 10)), stdMat(0x2f5d33));
    isleTree.position.set(0, 6.2, 0); scene.add(isleTree);

    // 悬臂式红绿灯（四角，真实亮灭：东西/南北两相反相 + 黄灯过渡）
    const lightPos: Array<[number, number]> = [[-S * 0.2, -S * 0.2], [S * 0.2, -S * 0.2], [-S * 0.2, S * 0.2], [S * 0.2, S * 0.2]];
    const DARK = 0x14161a;
    const phaseEastWest = (arr: number[], c: number) => {
      for (let i = 0; i < 6; i++) arr[i] = c; // 0-6s 亮
    };
    const phaseYellow = (arr: number[]) => { arr[6] = arr[7] = 0xf5b942; }; // 6-8s 黄
    const phaseNorthSouth = (arr: number[], c: number) => { for (let i = 8; i < 14; i++) arr[i] = c; }; // 8-14s 亮
    const phaseYellow2 = (arr: number[]) => { arr[14] = arr[15] = 0xf5b942; }; // 14-16s 黄
    const mkCycle = (fill: (arr: number[]) => void): number[] => {
      const arr = new Array<number>(16).fill(DARK);
      fill(arr);
      return arr;
    };
    for (let li = 0; li < 4; li++) {
      const [lx, lz] = lightPos[li];
      const isEW = lz < 0; // z 负侧两角管东西向车流
      const g = new THREE.Group();
      const pole = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.1, 1.5, 16.5, 10)), stdMat(0x33373d));
      pole.position.y = 8.2; g.add(pole);
      const base = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.4, 3, 1.6, 8)), stdMat(0x2b2e33));
      base.position.y = 0.8; g.add(base);
      // 悬臂（伸向路口中心）
      const arm = new THREE.Mesh(geo(new THREE.BoxGeometry(3.6, 1.3, 40)), stdMat(0x33373d));
      arm.position.set(0, 15.8, 22);
      g.add(arm);
      // 灯头（黑底 + 三色圆灯）
      const head = new THREE.Group();
      const box = new THREE.Mesh(geo(new THREE.BoxGeometry(6.4, 16.5, 4)), stdMat(0x16181c));
      box.position.y = 0; head.add(box);
      const ringG = geo(new THREE.TorusGeometry(2.15, 0.5, 8, 20));
      const ballG = geo(new THREE.SphereGeometry(1.9, 14, 12));
      const mkLamp = (y: number, color: number, phase: number, cyc: number[]) => {
        const ring = new THREE.Mesh(ringG, stdMat(0x0b0c0e));
        ring.position.set(0, y, 2.3); head.add(ring);
        const lamp = new THREE.Mesh(ballG, new THREE.MeshPhongMaterial({ color, emissive: color, emissiveIntensity: 0.05 }));
        disposables.push(() => (lamp.material as THREE.MeshPhongMaterial).dispose());
        lamp.scale.set(1, 0.8, 0.5); lamp.position.set(0, y, 2.55); head.add(lamp);
        colorCyclers.push({ mesh: lamp, colors: cyc, interval: 1, phase });
        return lamp;
      };
      // 东西相：红0-6 黄6-8 绿8-16；南北相相位+8
      const redC = mkCycle((a) => phaseEastWest(a, 0xff3b30));
      const yelC = mkCycle((a) => phaseYellow(a));
      const grnC = mkCycle((a) => { for (let i = 8; i < 16; i++) a[i] = 0x34c759; });
      const redC2 = mkCycle((a) => phaseNorthSouth(a, 0xff3b30));
      const yelC2 = mkCycle((a) => phaseYellow2(a));
      const grnC2 = mkCycle((a) => { for (let i = 0; i < 6; i++) a[i] = 0x34c759; });
      if (isEW) {
        mkLamp(5.8, 0xff3b30, li * 0.7, redC);
        mkLamp(0, 0xf5b942, li * 0.7, yelC);
        mkLamp(-5.8, 0x34c759, li * 0.7, grnC);
      } else {
        mkLamp(5.8, 0xff3b30, li * 0.7 + 8, redC2);
        mkLamp(0, 0xf5b942, li * 0.7 + 8, yelC2);
        mkLamp(-5.8, 0x34c759, li * 0.7 + 8, grnC2);
      }
      head.position.set(0, 14.6, 42);
      g.add(head);
      // 灯组朝向路口中心
      g.position.set(lx, 0, lz);
      g.rotation.y = Math.atan2(-lz, -lx);
      scene.add(g);
      pickTargets.push({
        mesh: arm,
        station: {
          id: `traffic-light-${li + 1}`,
          name: `路口信号灯 ${li + 1}`,
          type: '信号灯',
          position: [40.84 + (li % 2) * 0.02, 111.75 + Math.floor(li / 2) * 0.02] as [number, number],
          status: 'normal',
          detail: { 方向: isEW ? '东西向' : '南北向', 模式: '智能信号控制', 周期: '60 s', 车流量: `${260 + li * 60} 辆/h` },
        },
      });
    }
    // 公交站台（南北道路两侧，雨棚 + 站牌 + 候车凳）
    for (let bi = 0; bi < 2; bi++) {
      const bx = bi === 0 ? S * 0.24 : -S * 0.24;
      const bg = new THREE.Group();
      const platform = new THREE.Mesh(geo(new THREE.BoxGeometry(17, 1.1, 5.5)), stdMat(0x7c828a));
      platform.position.y = 0.55; bg.add(platform);
      const poleA = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.55, 0.55, 5, 8)), stdMat(0x5a6470));
      poleA.position.set(-6.5, 2.9, 0); bg.add(poleA);
      const poleB = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.55, 0.55, 5, 8)), stdMat(0x5a6470));
      poleB.position.set(6.5, 2.9, 0); bg.add(poleB);
      const canopy = new THREE.Mesh(geo(new THREE.BoxGeometry(19.5, 0.6, 7.5)), stdMat(0x2e6fb7));
      canopy.position.y = 5.6; bg.add(canopy);
      const back = new THREE.Mesh(geo(new THREE.BoxGeometry(17, 4.4, 0.5)), stdMat(0x9fb4c9));
      back.position.set(0, 2.7, -3.2); bg.add(back);
      const seat = new THREE.Mesh(geo(new THREE.BoxGeometry(8, 0.7, 1.6)), stdMat(0x4a5a6a));
      seat.position.set(2.5, 1.0, 1.4); bg.add(seat);
      const board = new THREE.Mesh(geo(new THREE.BoxGeometry(5.5, 6.5, 0.7)), stdMat(0x1d4e89));
      board.position.set(0, 4.6, -2.9); bg.add(board);
      bg.position.set(bx, 0, S * 0.32);
      scene.add(bg);
      pickTargets.push({
        mesh: platform,
        station: {
          id: `bus-stop-${bi + 1}`,
          name: bi === 0 ? '人民路公交站' : '火车站公交站',
          type: '公交站',
          position: [40.85, 111.77 + bi * 0.015] as [number, number],
          status: 'normal',
          detail: { 线路: bi === 0 ? 'K1 / 12 / 快3' : '1 / 5 / 机场专线', 距下站: bi === 0 ? '3 分钟' : '5 分钟', 日客流量: '2.4 万人次' },
        },
      });
    }
    // 精细车辆模型
    const makeCar = (col: number, isBus = false): THREE.Group => {
      const g = new THREE.Group();
      const paint = stdMat(col, { shininess: 42 });
      const dark = stdMat(0x14171a);
      const glass = stdMat(0x8fb6c9, { shininess: 90 });
      if (isBus) {
        const body = new THREE.Mesh(geo(new THREE.BoxGeometry(6.2, 3.5, 13.5)), paint);
        body.position.y = 2.9; g.add(body);
        const roof = new THREE.Mesh(geo(new THREE.BoxGeometry(5.9, 0.6, 12.8)), stdMat(0xf2f2f2));
        roof.position.y = 5.0; g.add(roof);
        const win = new THREE.Mesh(geo(new THREE.BoxGeometry(5.6, 1.4, 11.6)), glass);
        win.position.set(0, 3.3, 0); g.add(win);
        for (const [wx, wz] of [[-3.1, 4.5], [3.1, 4.5], [-3.1, -4.5], [3.1, -4.5]]) {
          const wh = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.05, 1.05, 0.55, 12)), dark);
          wh.rotation.z = Math.PI / 2; wh.position.set(wx, 1.05, wz); g.add(wh);
        }
        const hl = new THREE.Mesh(geo(new THREE.BoxGeometry(0.5, 0.8, 0.3)), stdMat(0xfff2c9, { emissive: 0xfff2c9, emissiveIntensity: 0.9 }));
        hl.position.set(-1.7, 3.1, 6.78); g.add(hl);
        const hl2 = hl.clone(); hl2.position.x = 1.7; g.add(hl2);
      } else {
        const body = new THREE.Mesh(geo(new THREE.BoxGeometry(4.1, 1.3, 7.0)), paint);
        body.position.y = 1.45; g.add(body);
        const cab = new THREE.Mesh(geo(new THREE.BoxGeometry(3.6, 0.95, 3.1)), glass);
        cab.position.set(0, 2.32, -0.2); g.add(cab);
        const hood = new THREE.Mesh(geo(new THREE.BoxGeometry(3.9, 0.45, 2.3)), paint);
        hood.position.set(0, 2.02, 2.2); g.add(hood);
        for (const [wx, wz] of [[-2.1, 2.4], [2.1, 2.4], [-2.1, -2.4], [2.1, -2.4]]) {
          const wh = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.78, 0.78, 0.5, 14)), dark);
          wh.rotation.z = Math.PI / 2; wh.position.set(wx, 0.78, wz); g.add(wh);
        }
        const hl = new THREE.Mesh(geo(new THREE.BoxGeometry(0.5, 0.42, 0.22)), stdMat(0xfff6d8, { emissive: 0xfff6d8, emissiveIntensity: 0.8 }));
        hl.position.set(-1.15, 1.5, 3.52); g.add(hl);
        const hl2 = hl.clone(); hl2.position.x = 1.15; g.add(hl2);
        const tl = new THREE.Mesh(geo(new THREE.BoxGeometry(1.5, 0.4, 0.18)), stdMat(0xff5544, { emissive: 0xff3b30, emissiveIntensity: 0.55 }));
        tl.position.set(0, 1.95, -3.52); g.add(tl);
      }
      return g;
    };
    // 公交（沿南北道路往复）
    const busG = makeCar(0xe6a23c, true);
    car = busG;
    car.position.set(0, 0, -S * 0.85);
    scene.add(car);
    // 车流（东西/南北双向，真实行驶）
    const carColors = [0xc0392b, 0x2e86de, 0x27ae60, 0xf39c12, 0x8e44ad, 0x7f8c8d, 0xd35400, 0x1e8449];
    for (let ci2 = 0; ci2 < 14; ci2++) {
      const axis = ci2 % 2 === 0 ? 0 : 1;
      const dir = ci2 % 4 < 2 ? 1 : -1;
      const lane = (ci2 % 3 - 1) * 26;
      const laneOff = (ci2 % 2 === 0 ? -1 : 1) * S * 0.036;
      const cBody = makeCar(carColors[ci2 % 8]);
      cBody.rotation.y = axis === 0 ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI);
      const path: [number, number][] = axis === 0
        ? [[-S * 0.7, lane + laneOff], [S * 0.7, lane + laneOff]]
        : [[lane + laneOff, -S * 0.7], [lane + laneOff, S * 0.7]];
      if (dir < 0) path.reverse();
      flowParticles.push({ mesh: cBody, path, speed: 22 + (ci2 % 5) * 8 });
      const fp = flowParticles[flowParticles.length - 1];
      fp.mesh.position.set(fp.path[0][0], 0, fp.path[0][1]);
      scene.add(fp.mesh);
    }
    // 两侧带窗楼群
    const buildingTexCache = new Map<number, THREE.Texture>();
    const makeBuilding = (h: number, w: number, d: number, base: number) => {
      const key = Math.round(h);
      let tx = buildingTexCache.get(key);
      if (!tx) {
        tx = makeTex((ctx, s) => {
          ctx.fillStyle = `#${base.toString(16).padStart(6, '0')}`;
          ctx.fillRect(0, 0, s, s);
          const rows = Math.max(5, Math.round(key / 8));
          const cols = 5;
          const cw = s / cols, ch = s / rows;
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              const lit = Math.random() < 0.5;
              ctx.fillStyle = lit ? (Math.random() < 0.5 ? '#e8c37a' : '#9fd0ff') : '#1b232e';
              ctx.fillRect(c * cw + cw * 0.16, r * ch + ch * 0.18, cw * 0.68, ch * 0.64);
            }
          }
        });
        tx.repeat.set(Math.max(1, Math.round(w / 5.5)), Math.max(1, Math.round(h / 8)));
        buildingTexCache.set(key, tx);
      }
      const mat = new THREE.MeshPhongMaterial({ map: tx, color: 0xffffff });
      disposables.push(() => mat.dispose());
      const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(w, h, d)), mat);
      mesh.castShadow = false;
      return mesh;
    };
    const towerCols = [0x5a6b8c, 0x7d6a8c, 0x4d7a6a, 0x8c6a5a];
    for (let bi2 = 0; bi2 < 12; bi2++) {
      const bx2 = (bi2 % 2 === 0 ? 1 : -1) * (S * 0.4 + (bi2 % 3) * 30);
      const bz2 = (Math.floor(bi2 / 2) % 3 - 1) * S * 0.26;
      const bh = 30 + (bi2 % 4) * 9;
      const tower = makeBuilding(bh, 30, 22, towerCols[bi2 % 4]);
      tower.position.set(bx2, bh / 2, bz2);
      scene.add(tower);
      pickTargets.push({
        mesh: tower,
        station: {
          id: `tower-${bi2 + 1}`,
          name: `${['人民商场', '政务大厦', '科技园A座', '国际金融中心'][bi2 % 4]}`,
          type: '楼宇',
          position: [40.84 + bx2 / 100000, 111.76 + bz2 / 100000] as [number, number],
          status: 'normal',
          detail: { 楼层: `${Math.round(bh / 3.6)} 层`, 用途: '商业/办公', 人流量: `${100 + bi2 * 40} 人/h` },
        },
      });
    }
    // 路灯（沿路两侧）
    const lampMat = stdMat(0x33373d);
    const lampHeadMat = stdMat(0xfff3c9, { emissive: 0xffe9a8, emissiveIntensity: 0.85 });
    for (let i = -4; i <= 4; i++) {
      if (i === 0) continue;
      const lx = i * S * 0.13;
      for (const lz of [-S * 0.27, S * 0.27]) {
        const lp = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.45, 0.6, 11, 8)), lampMat);
        lp.position.set(lx, 5.5, lz); scene.add(lp);
        const la = new THREE.Mesh(geo(new THREE.BoxGeometry(3.4, 0.7, 1.4)), lampHeadMat);
        la.position.set(lx, 11.2, lz); scene.add(la);
      }
    }
    // 行道树（路口四象限 + 楼间）
    for (const [tx2, tz2] of [[-S * 0.42, -S * 0.42], [S * 0.42, -S * 0.42], [-S * 0.42, S * 0.42], [S * 0.42, S * 0.42], [-S * 0.5, 0], [S * 0.5, 0]] as const) {
      const trunk = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.9, 1.3, 5.5, 8)), stdMat(0x5b4632));
      trunk.position.set(tx2, 2.75, tz2); scene.add(trunk);
      const crown = new THREE.Mesh(geo(new THREE.SphereGeometry(4.4, 10, 8)), stdMat(0x2f5d33));
      crown.position.set(tx2, 7.4, tz2); scene.add(crown);
      const crown2 = new THREE.Mesh(geo(new THREE.SphereGeometry(3.1, 8, 7)), stdMat(0x3a6b3e));
      crown2.position.set(tx2, 9.6, tz2); scene.add(crown2);
    }
  } else if (industry === 'water') {
    /* ============================ 水务 · 水厂池体 ============================ */
    // 硬化厂区
    const hardW = new THREE.Mesh(geo(new THREE.PlaneGeometry(S * 0.7, S * 0.5)), stdMat(C.hard));
    hardW.rotation.x = -Math.PI / 2;
    hardW.position.y = -0.5;
    scene.add(hardW);
    // 圆形沉淀池（左）
    const poolRim = new THREE.Mesh(geo(new THREE.CylinderGeometry(34, 34, 3, 32)), stdMat(0x9aa3ad));
    poolRim.position.set(-S * 0.22, 1.5, 0);
    scene.add(poolRim);
    const waterMat = stdMat(0x2f7fd0, { transparent: true, opacity: 0.82 });
    const waterDisc = new THREE.Mesh(geo(new THREE.CircleGeometry(32, 32)), waterMat);
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.set(-S * 0.22, 3.2, 0);
    scene.add(waterDisc);
    pulsers.push({ mesh: waterDisc, base: 1, amp: 0.02, speed: 2.2, phase: 0 });
    // 池壁刻度环
    const ring = new THREE.Mesh(geo(new THREE.TorusGeometry(33.4, 0.8, 6, 48)), stdMat(0xd8dee4));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(-S * 0.22, 3.6, 0);
    scene.add(ring);
    pickTargets.push({
      mesh: poolRim,
      station: {
        id: 'pool-1',
        name: '1# 平流沉淀池',
        type: '沉淀池',
        position: [40.84, 111.74] as [number, number],
        status: 'normal',
        detail: { 处理量: '12 万 m³/d', 液位: '3.2 m', 浊度: '1.8 NTU', 运行模式: '自动' },
      },
    });
    // 方形絮凝池（右）
    const floc = new THREE.Mesh(geo(new THREE.BoxGeometry(40, 6, 40)), stdMat(0x8a939e));
    floc.position.set(S * 0.2, 3, 0);
    scene.add(floc);
    const flocWater = new THREE.Mesh(geo(new THREE.PlaneGeometry(37, 37)), waterMat);
    flocWater.rotation.x = -Math.PI / 2;
    flocWater.position.set(S * 0.2, 6.3, 0);
    scene.add(flocWater);
    pickTargets.push({
      mesh: floc,
      station: {
        id: 'floc-1',
        name: '2# 絮凝反应池',
        type: '反应池',
        position: [40.85, 111.76] as [number, number],
        status: 'normal',
        detail: { 容积: '6000 m³', 搅拌机: '4 台运行', 投药: 'PAC 12 mg/L', pH: '7.2' },
      },
    });
    // 水塔（中后）
    const towerBase = new THREE.Mesh(geo(new THREE.CylinderGeometry(7, 9, 30, 10)), stdMat(0xb8bfc6));
    towerBase.position.set(0, 15, S * 0.22);
    scene.add(towerBase);
    const waterTank = new THREE.Mesh(geo(new THREE.SphereGeometry(16, 20, 14)), stdMat(0x3b82c4));
    waterTank.position.set(0, 40, S * 0.22);
    scene.add(waterTank);
    const tankTopRing = new THREE.Mesh(geo(new THREE.TorusGeometry(16.5, 1.2, 6, 24)), stdMat(0xd8dee4));
    tankTopRing.position.set(0, 40, S * 0.22);
    scene.add(tankTopRing);
    pickTargets.push({
      mesh: waterTank,
      station: {
        id: 'tower-1',
        name: '1# 高位水塔',
        type: '水塔',
        position: [40.845, 111.755] as [number, number],
        status: 'normal',
        detail: { 容积: '3000 m³', 水位: '82%', 出水压: '0.35 MPa', 服务区域: '东城区' },
      },
    });
    // 泵房
    const pumpHouse = new THREE.Mesh(geo(new THREE.BoxGeometry(30, 10, 18)), stdMat(0xcfd4da));
    pumpHouse.position.set(S * 0.02, 5, -S * 0.18);
    scene.add(pumpHouse);
    const pumpRoof = new THREE.Mesh(geo(new THREE.BoxGeometry(33, 2.5, 21)), stdMat(0x2e6fb7));
    pumpRoof.position.set(S * 0.02, 11.5, -S * 0.18);
    scene.add(pumpRoof);
    pickTargets.push({
      mesh: pumpHouse,
      station: {
        id: 'pump-1',
        name: '一级加压泵房',
        type: '泵房',
        position: [40.83, 111.77] as [number, number],
        status: 'warning',
        detail: { 机组: '3/4 运行', 出口压力: '0.42 MPa', 流量: '860 m³/h', 电流: '128 A' },
      },
    });
    // 管网（连接池-泵房-水塔）
    const pipeMatW = stdMat(0x3fa0e8);
    const mkPipeW = (x1: number, z1: number, x2: number, z2: number, y: number, d = 2.4) => {
      const dx = x2 - x1, dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const seg = new THREE.Mesh(geo(new THREE.CylinderGeometry(d, d, len, 10)), pipeMatW);
      seg.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
      seg.rotation.z = Math.PI / 2;
      seg.rotation.y = Math.atan2(dz, dx);
      scene!.add(seg);
      return seg;
    };
    const pipeSegsW: Array<[number, number, number, number, number]> = [
      [-S * 0.22, 0, S * 0.02, -S * 0.18, 8],
      [S * 0.02, -S * 0.18, 0, S * 0.22, 14],
      [-S * 0.22, 0, S * 0.2, 0, 8],
    ];
    for (const seg of pipeSegsW) {
      mkPipeW(seg[0], seg[1], seg[2], seg[3], seg[4]);
      const mid: [number, number] = [(seg[0] + seg[2]) / 2, (seg[1] + seg[3]) / 2];
      flowParticles.push({
        mesh: new THREE.Mesh(geo(new THREE.SphereGeometry(1.3, 8, 6)), stdMat(0x9be8ff, { transparent: true, opacity: 0.95 })),
        path: [[seg[0], seg[1]], [seg[2], seg[3]]] as [number, number][],
        speed: 18 + Math.random() * 8,
      });
      const fp = flowParticles[flowParticles.length - 1];
      fp.mesh.position.set(seg[0], seg[4] + 1.6, seg[1]);
      scene.add(fp.mesh);
    }
  } else {
    /* ============================ 油气 · 场站（现状完整保留） ============================ */

  const ground = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(S * 2.4, S * 2.4, 1, 1)),
    stdMat(C.ground),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -2;
  scene.add(ground);

  // 硬化作业区（白水泥大方格，参考图：白色硬化地面）
  const hard = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(S * 0.76, S * 0.56)),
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

  // ===== 实体围墙（砖墙纹理）+ 大门 + 门卫室（真实场站还原） =====
  const makeTexOil = (draw: (ctx: CanvasRenderingContext2D, s: number) => void): THREE.Texture => {
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const cx = cv.getContext('2d');
    if (cx) draw(cx, 256);
    const tx = new THREE.CanvasTexture(cv);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    disposables.push(() => tx.dispose());
    return tx;
  };
  // 围墙（红砖实体墙：勒脚 + 墙身 + 宽檐压顶，四面围合）
  const wallTex = makeTexOil((ctx, s) => {
    ctx.fillStyle = tech ? '#0d2340' : '#a34a3b'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = tech ? 'rgba(57,214,246,0.35)' : 'rgba(122,54,42,0.45)';
    for (let i = 0; i < 120; i++) {
      ctx.fillRect(Math.random() * s, Math.random() * s, 3, 3);
    }
    ctx.strokeStyle = tech ? 'rgba(57,214,246,0.22)' : 'rgba(90,40,32,0.6)'; ctx.lineWidth = 2;
    const bh = 34;
    for (let y = 0; y < s; y += bh) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke();
    }
  });
  wallTex.repeat.set(3, 1);
  const brickMat = new THREE.MeshPhongMaterial({ map: wallTex, color: C.wallBody });
  disposables.push(() => brickMat.dispose());
  const wallTopMat = stdMat(C.wallCap);
  const wallFootMat = stdMat(C.wallFoot);
  const WX = S * 0.4, WZ = S * 0.30; // 围墙半宽/半深(侧墙在画面左右边缘内)
  const WALL_H = 4, WALL_EW_H = 1, WALL_T = 2.6, GATE_W = 40; // 前后红砖墙高4(+压顶1), 真实场站围墙高度
  // 北墙（整段）
  const mkWall = (x1: number, z1: number, x2: number, z2: number, y: number, h: number, t: number) => {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    // BoxGeometry 已按 dx/dz 分支：横向墙 width=len, 纵向墙 depth=len, 无需再 rotation
    const w = new THREE.Mesh(geo(new THREE.BoxGeometry(dx === 0 ? t : len + t, h, dz === 0 ? t : len + t)), brickMat);
    w.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    scene!.add(w);
    // 顶部亮红压顶
    const cap = new THREE.Mesh(geo(new THREE.BoxGeometry(dx === 0 ? t + 2.6 : len + t + 2.6, 1, dz === 0 ? t + 2.6 : len + t + 2.6)), stdMat(C.wallTop));
    cap.position.set((x1 + x2) / 2, y + h / 2 + 0.5, (z1 + z2) / 2);
    scene!.add(cap);
  };
  mkWall(-WX, -WZ, -GATE_W / 2 - WALL_T, -WZ, WALL_H / 2, WALL_H, WALL_T); // 南墙左段
  mkWall(GATE_W / 2 + WALL_T, -WZ, WX, -WZ, WALL_H / 2, WALL_H, WALL_T);   // 南墙右段
  mkWall(-WX, WZ, WX, WZ, WALL_H / 2, WALL_H, WALL_T);                     // 北墙
  mkWall(-WX, -WZ, -WX, WZ, WALL_H / 2, WALL_H, WALL_T);                   // 西墙（左右边缘围合）
  mkWall(WX, -WZ, WX, WZ, WALL_H / 2, WALL_H, WALL_T);                     // 东墙（左右边缘围合）
  // 大门：双门柱 + 门楣 + 站名牌 + 双开实心门板（红砖体系，门板与墙齐高保证围合闭合）
  const gateColMat = stdMat(C.gateCol);
  for (const gx of [-GATE_W / 2, GATE_W / 2]) {
    const col = new THREE.Mesh(geo(new THREE.BoxGeometry(3.6, 7.5, 4)), gateColMat);
    col.position.set(gx, 3.75, -WZ);
    scene.add(col);
    const colTop = new THREE.Mesh(geo(new THREE.BoxGeometry(4.6, 1.8, 5)), stdMat(C.wallCap));
    colTop.position.set(gx, 7.8, -WZ);
    scene.add(colTop);
  }
  // 门楣横梁
  const beam = new THREE.Mesh(geo(new THREE.BoxGeometry(GATE_W + 6, 1.8, 4.4)), gateColMat);
  beam.position.set(0, 7.2, -WZ);
  scene.add(beam);
  // 站名牌（Canvas 文字纹理，随墙高上移）
  const signTex = makeTexOil((ctx, s) => {
    ctx.fillStyle = '#14406b'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#d9e8f7'; ctx.fillRect(0, 0, s, 18);
    ctx.fillStyle = '#14406b'; ctx.font = 'bold 96px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('××输气站', s / 2, s / 2 + 10);
  });
  const signMat = new THREE.MeshPhongMaterial({ map: signTex, color: 0xffffff });
  disposables.push(() => signMat.dispose());
  const sign = new THREE.Mesh(geo(new THREE.BoxGeometry(44, 10, 0.8)), signMat);
  sign.position.set(0, 5.5, -WZ - 2.6);
  scene.add(sign);
  pickTargets.push({
    mesh: sign,
    station: {
      id: 'gate-sign', name: '××输气站 · 大门', type: '大门',
      position: [40.83, 111.73] as [number, number], status: 'normal',
      detail: { 站名: '××输气站', 类型: '工艺站场', 进站压力: '2.65 MPa', 出站压力: '0.33 MPa', 值守: '24h 有人值守' },
    },
  });
  // 双开金属门板（深红实心面板 + 横筋，随墙高，保证门洞视觉闭合）
  const gateTex = makeTexOil((ctx, s) => {
    ctx.fillStyle = '#552c24'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#7a4036'; ctx.lineWidth = 10;
    for (let y = 20; y < s; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(s, y); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 6;
    for (let x = 30; x < s; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, s); ctx.stroke(); }
  });
  const gateMat = new THREE.MeshPhongMaterial({ map: gateTex, color: 0xffffff });
  disposables.push(() => gateMat.dispose());
  for (const gdir of [-1, 1]) {
    const leaf = new THREE.Mesh(geo(new THREE.BoxGeometry(GATE_W / 2 - 3, 5.6, 0.7)), gateMat);
    leaf.position.set(gdir * (GATE_W / 4 + 1.5), 2.8, -WZ + 1.8);
    scene.add(leaf);
    const handle = new THREE.Mesh(geo(new THREE.BoxGeometry(0.5, 1.8, 0.9)), stdMat(0xd8b24a));
    handle.position.set(gdir * (GATE_W / 2 - 4), 2.8, -WZ + 2.3);
    scene.add(handle);
  }

  // 立式储罐区（左侧）
  const tanks = opt.tanks ?? 4;
  const tankMat = devMat(0xd8dde2, 0x1b3f6e, 0.42, 0.55); // 罐体：科技板深蓝钢面
  const ringMat = devMat(0xc0392b, 0x39d6f6, 0.3, 0.6); // 罐体环：科技板青色描边
  const tankG = geo(new THREE.CylinderGeometry(13, 13, 46, 20));
  const tankTopG = geo(new THREE.CylinderGeometry(13.6, 13.6, 3, 20));
  const liqMat = stdMat(tech ? 0x1e7fb0 : 0x3f7d46, { transparent: true, opacity: 0.65 });
  const liqG = geo(new THREE.CylinderGeometry(11.2, 11.2, 20, 16));
  for (let i = 0; i < tanks; i++) {
    const t = new THREE.Mesh(tankG, tankMat);
    const x = S * 0.13 + (i % 2) * 34;
    const z = -S * 0.09 + Math.floor(i / 2) * 40;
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

  // 球罐（左侧，对照参考图）
  const spheres = opt.spheres ?? 2;
  const sphMat = devMat(0xe8edf2, 0x1a3c6b, 0.4, 0.55); // 球罐：科技板深蓝
  const sphG = geo(new THREE.SphereGeometry(14, 24, 18));
  const legMat = devMat(0x7a7f88, 0x24446f, 0.6, 0.4);
  const legG = geo(new THREE.CylinderGeometry(1.2, 1.2, 8, 6));
  for (let i = 0; i < spheres; i++) {
    const s = new THREE.Mesh(sphG, sphMat);
    const x = -S * 0.17;
    const z = -S * 0.04 + i * 44;
    s.position.set(x, 22, z);
    scene.add(s);
    for (let k = 0; k < 4; k++) {
      const leg = new THREE.Mesh(legG, legMat);
      leg.position.set(x + (k % 2 === 0 ? -8 : 8), 4, z + (k < 2 ? -8 : 8));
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

  // 红顶厂房 + 办公楼（设备区后方 z=64 一排，围墙内侧，不压管道）
  const wallMat = stdMat(C.wall);
  const roofMat = stdMat(C.roof);
  // 体块压低并后移：原 26 高的厂房在低机位下会顶出画面、像一块无字墙贴在场景上沿
  const factory = new THREE.Mesh(geo(new THREE.BoxGeometry(64, 16, 34)), wallMat);
  factory.position.set(0, 8, S * 0.2);
  scene.add(factory);
  const roof = new THREE.Mesh(geo(new THREE.BoxGeometry(68, 3, 38)), roofMat);
  roof.position.set(0, 18.5, S * 0.2);
  scene.add(roof);
  const office = new THREE.Mesh(geo(new THREE.BoxGeometry(30, 14, 22)), wallMat);
  office.position.set(-S * 0.14, 7, S * 0.2);
  scene.add(office);
  const officeRoof = new THREE.Mesh(geo(new THREE.BoxGeometry(33, 3, 25)), roofMat);
  officeRoof.position.set(-S * 0.14, 15.5, S * 0.2);
  scene.add(officeRoof);

  // 科技板给建筑/罐区加青色轮廓线：深蓝体块在深蓝背景里没有边界，读不出体积
  if (tech) {
    const outline = (mesh: THREE.Mesh, op = 0.5) => {
      const eg = new THREE.EdgesGeometry(mesh.geometry, 30);
      const mat = new THREE.LineBasicMaterial({ color: 0x39d6f6, transparent: true, opacity: op });
      const ln = new THREE.LineSegments(eg, mat);
      ln.position.copy(mesh.position);
      ln.rotation.copy(mesh.rotation);
      ln.scale.copy(mesh.scale).multiplyScalar(1.005);
      scene!.add(ln);
      disposables.push(() => {
        eg.dispose();
        mat.dispose();
      });
    };
    // 科技板建筑只留线框体：实心体块顶面正对相机时会变成一块突兀的亮色梯形
    factory.visible = false;
    roof.visible = false;
    office.visible = false;
    officeRoof.visible = false;
    outline(factory, 0.68);
    outline(roof, 0.55);
    outline(office, 0.68);
    outline(officeRoof, 0.55);
  }

  // 黄色管线（连接罐区-厂房-球罐）
  const pipeMat = stdPbr(C.pipeMetal, 0.92, 0.28); // 主管道金属质感（tech 板为钢青蓝）
  const flangeMat = stdPbr(C.flange, 0.95, 0.3);
  const mkPipe = (x1: number, z1: number, x2: number, z2: number, y: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const seg = new THREE.Mesh(geo(new THREE.CylinderGeometry(2, 2, len, 14)), pipeMat);
    seg.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    seg.rotation.z = Math.PI / 2;
    seg.rotation.y = Math.atan2(dz, dx);
    scene!.add(seg);
    // 管道两端法兰盘
    for (const fr of [0, 1]) {
      const fx = x1 + dx * fr, fz = z1 + dz * fr;
      const fl = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.9, 2.9, 0.9, 14)), flangeMat);
      fl.position.set(fx, y, fz);
      fl.rotation.z = Math.PI / 2;
      fl.rotation.y = Math.atan2(dz, dx);
      scene!.add(fl);
    }
    return seg;
  };
  // 管道（横平竖直走线：进站立管 → 工艺横管，设备前方 z=12 一排）
  const pipeSegs: Array<[number, number, number, number, number]> = [
    [S * 0.05 - 8, -S * 0.1, S * 0.05 - 8, S * 0.03, 5], // 进站立管（x=12，竖直走向）
    [S * 0.05 - 8, S * 0.03, S * 0.26, S * 0.03, 6],     // 工艺横管（设备前方 z=12 走线）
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
  // 竖向立管（进站口提升）
  const upPipe = new THREE.Mesh(geo(new THREE.CylinderGeometry(2, 2, 26, 10)), pipeMat);
  upPipe.position.set(S * 0.05 - 8, 20, -S * 0.1);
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

  // ===== 工艺装置区（对照参考图：前景黄色大管道横排 + 密布阀门手轮 + 红色管架） =====
  const yellowPipeMat = devMat(0xe8b93b, 0x39d6f6, 0.85, 0.3); // 主管：科技板青蓝（写实板黄）
  const valveBodyMatP = devMat(0x2f343c, 0x10203c, 0.85, 0.35);
  const valveWheelMatP = devMat(0xc23a3a, 0xff5a6e, 0.3, 0.55); // 手轮保留语义红
  const rackMatP = devMat(0xb83a2e, 0x1b3f6e, 0.8, 0.4); // 管架：科技板钢蓝
  const rowZsP = [-46, -30]; // 前景两排平行工艺大管道
  for (const rz of rowZsP) {
    // 黄色主管（横向贯穿）
    const mainP = new THREE.Mesh(geo(new THREE.CylinderGeometry(3.6, 3.6, S * 0.5, 18)), yellowPipeMat);
    mainP.position.set(0, 6.5, rz);
    mainP.rotation.z = Math.PI / 2;
    scene.add(mainP);
    // 黑色阀体 + 红色手轮（每隔 32 一个）
    for (let vx = -S * 0.2; vx <= S * 0.2; vx += 32) {
      const vbP = new THREE.Mesh(geo(new THREE.CylinderGeometry(4, 4, 3.4, 12)), valveBodyMatP);
      vbP.position.set(vx, 6.5, rz);
      vbP.rotation.z = Math.PI / 2;
      scene.add(vbP);
      const stemP = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.6, 0.6, 2.6, 8)), valveBodyMatP);
      stemP.position.set(vx, 9.5, rz);
      scene.add(stemP);
      const vwP = new THREE.Mesh(geo(new THREE.TorusGeometry(2.5, 0.7, 8, 16)), valveWheelMatP);
      vwP.position.set(vx, 11.2, rz);
      scene.add(vwP);
    }
    // 红色竖直管架（每隔 52 一个，支撑管道）
    for (let rx = -S * 0.23; rx <= S * 0.23; rx += 52) {
      const rackP = new THREE.Mesh(geo(new THREE.BoxGeometry(1.5, 13, 1.5)), rackMatP);
      rackP.position.set(rx, 6.5, rz);
      scene.add(rackP);
    }
  }

  // 绿化树木（环绕场区）
  const trunkMat = stdMat(C.trunk);
  const leafMat = stdMat(C.tree);
  const trunkG = geo(new THREE.CylinderGeometry(1.2, 1.8, 8, 6));
  const leafG = geo(tech ? new THREE.ConeGeometry(3.2, 9, 6) : new THREE.ConeGeometry(5.5, 10, 8));
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  for (let i = 0; i < (tech ? 18 : 34); i++) {
    let tx = rnd(-S * 0.55, S * 0.55);
    let tz = rnd(-S * 0.42, S * 0.42);
    // 避开硬化区/道路/围墙内（树全部推到矩形围墙外）
    const wxIn = S * 0.42, wzIn = S * 0.31;
    if (Math.abs(tx) < wxIn && Math.abs(tz) < wzIn) {
      if (Math.abs(tx) / wxIn > Math.abs(tz) / wzIn) {
        tx = (tx < 0 ? -1 : 1) * S * 0.45;
      } else {
        tz = (tz < 0 ? -1 : 1) * S * 0.38;
      }
    }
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

  // ===== 工艺设备区：过滤分离 → 调压阀组 → 计量 → 出站（写实工艺链） =====
  const filterMat = devMat(0xb8bfc7, 0x1b3f6e, 0.7, 0.4);
  const filterBase = new THREE.Mesh(geo(new THREE.CylinderGeometry(5, 5.6, 3, 12)), devMat(0x7a808a, 0x162c4d, 0.7, 0.4));
  filterBase.position.set(S * 0.05, 1.5, S * 0.08);
  scene.add(filterBase);
  const filter = new THREE.Mesh(geo(new THREE.CylinderGeometry(3.6, 4.2, 15, 16)), filterMat);
  filter.position.set(S * 0.05, 10, S * 0.08);
  scene.add(filter);
  const filterTop = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.2, 2.6, 2.4, 14)), filterMat);
  filterTop.position.set(S * 0.05, 18.7, S * 0.08);
  scene.add(filterTop);
  // 进站管（工艺横管经短立管接入过滤分离器，直角走线）
  mkPipe(S * 0.05, S * 0.03, S * 0.05, S * 0.08 - 5, 5);
  // 绿色状态标识点（参考数字孪生绿色点位）
  const greenDotMat = new THREE.MeshBasicMaterial({ color: 0x34c759, transparent: true, opacity: 0.95 });
  disposables.push(() => greenDotMat.dispose());
  const greenDot = new THREE.Mesh(geo(new THREE.SphereGeometry(1.1, 10, 8)), greenDotMat);
  greenDot.position.set(S * 0.05 + 3.8, 19.4, S * 0.08);
  scene.add(greenDot);
  pulsers.push({ mesh: greenDot, base: 1, amp: 0.35, speed: 2.6, phase: 1 });
  pickTargets.push({
    mesh: filter,
    station: {
      id: 'filter-1', name: 'F-101 过滤分离器', type: '工艺设备',
      position: [40.84, 111.75] as [number, number], status: 'normal',
      detail: { 类型: '过滤分离器', 进出口压差: '0.05 MPa', 流量: '850 m³/h', 状态: '运行', 下次保养: '2026-12-01' },
    },
  });
  // 调压阀组（三路调压器：立式阀体 + 顶部手轮 + 短接管道 + 法兰）
  const regMat = devMat(0xdde1e6, 0x1d4470, 0.8, 0.3);
  const regBaseMat = devMat(0x6f767d, 0x162c4d, 0.7, 0.4);
  const regHandMat = devMat(0xc23a3a, 0xff5a6e, 0.3, 0.55);
  const regPos: Array<[number, number, string]> = [
    [S * 0.05 + 14, S * 0.08 - 10, 'PCV-301 调压器'],
    [S * 0.05 + 14, S * 0.08 + 0, 'PCV-302 调压器'],
    [S * 0.05 + 14, S * 0.08 + 10, 'PCV-303 调压器'],
  ];
  for (let ri = 0; ri < regPos.length; ri++) {
    const [rx, rz, rname] = regPos[ri];
    const base = new THREE.Mesh(geo(new THREE.CylinderGeometry(4.4, 5, 3.4, 14)), regBaseMat);
    base.position.set(rx, 1.7, rz);
    scene.add(base);
    const body = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.9, 3.6, 9, 16)), regMat);
    body.position.set(rx, 8, rz);
    scene.add(body);
    const head = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.2, 2.5, 2.6, 14)), regMat);
    head.position.set(rx, 14.3, rz);
    scene.add(head);
    const stem = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.55, 0.55, 3, 8)), regBaseMat);
    stem.position.set(rx, 16.6, rz);
    scene.add(stem);
    const hand = new THREE.Mesh(geo(new THREE.TorusGeometry(1.9, 0.5, 8, 18)), regHandMat);
    hand.position.set(rx, 18.6, rz);
    scene.add(hand);
    // 前后短接管道（法兰）
    const short = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.6, 1.6, 7, 12)), pipeMat);
    short.rotation.x = Math.PI / 2;
    short.position.set(rx - 6, 8, rz);
    scene.add(short);
    const short2 = short.clone();
    short2.position.set(rx + 6, 8, rz);
    scene.add(short2);
    for (const fz of [rz - 3.5, rz + 3.5]) {
      const f = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.3, 2.3, 0.8, 12)), flangeMat);
      f.rotation.x = Math.PI / 2;
      f.position.set(rx - 6, 8, fz);
      scene.add(f);
      const f2 = f.clone();
      f2.position.set(rx + 6, 8, fz);
      scene.add(f2);
    }
    pickTargets.push({
      mesh: body,
      station: {
        id: `reg-${ri + 1}`, name: rname, type: '调压阀',
        position: [40.84, 111.75] as [number, number], status: 'normal',
        detail: { 型号: 'RTJ-4 型', 出口压力: `${0.33 + ri * 0.05} MPa`, 调节精度: '±5%', 状态: '自动调节', 控制: 'SCADA 远程' },
      },
    });
  }
  // 汇管 + 计量撬 + 出站管（银色主管 + 黄色支管）
  mkPipe(S * 0.05 + 14 - 10, S * 0.08 - 10, S * 0.05 + 14 - 10, S * 0.08 + 10, 8); // 调压前汇管
  const meterMat = devMat(0xcfd4da, 0x1d4470, 0.85, 0.3);
  const meter = new THREE.Mesh(geo(new THREE.BoxGeometry(10, 7, 14)), meterMat);
  meter.position.set(S * 0.05 + 34, 3.5, S * 0.08);
  scene.add(meter);
  const meterFace = new THREE.Mesh(geo(new THREE.CircleGeometry(2.2, 16)), devMat(0x2f343c, 0x08182f, 0.2, 0.5));
  meterFace.position.set(S * 0.05 + 34 + 5.1, 4.2, S * 0.08 - 2);
  meterFace.rotation.y = Math.PI / 2;
  scene.add(meterFace);
  const meterNeedle = new THREE.Mesh(geo(new THREE.BoxGeometry(0.4, 0.4, 1.6)), stdMat(0xd8b24a));
  meterNeedle.position.set(S * 0.05 + 34 + 5.1, 4.2, S * 0.08 - 0.4);
  scene.add(meterNeedle);
  pickTargets.push({
    mesh: meter,
    station: {
      id: 'meter-1', name: 'M-401 计量橇', type: '计量设备',
      position: [40.85, 111.75] as [number, number], status: 'normal',
      detail: { 类型: '超声流量计', 瞬时流量: '1280 m³/h', 累计量: '2.86 亿 m³', 精度: '0.5 级', 标定: '2026-06' },
    },
  });
  // 出站管（向右延伸 + 黄支管去厂房）
  mkPipe(S * 0.05 + 34 + 5, S * 0.08, S * 0.05 + 34 + 26, S * 0.08, 6);
  mkPipe(S * 0.05 + 34 + 26, S * 0.08, S * 0.05 + 34 + 26, S * 0.14, 6);
  const goldMat = devMat(0xd9a520, 0xffb020, 0.85, 0.35);
  const goldBranch = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.4, 1.4, 24, 12)), goldMat);
  goldBranch.position.set(S * 0.05 + 34 + 5, 6, S * 0.08 + 12);
  goldBranch.rotation.x = Math.PI / 2;
  scene.add(goldBranch);
  const goldUp = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.4, 1.4, 10, 12)), goldMat);
  goldUp.position.set(S * 0.05 + 34 + 5, 11, S * 0.08 + 12);
  scene.add(goldUp);
  // 电动阀（工艺横管上，管线上红色手轮）
  const valveBodyMat = devMat(0x2f343c, 0x10203c, 0.85, 0.35);
  const valveWheelMat = devMat(0xc23a3a, 0xff5a6e, 0.3, 0.55);
  for (const [vx, vz, vname] of [[S * 0.05 + 10, S * 0.03, 'XV-201 过滤后调节阀'], [S * 0.05 + 34 + 8, S * 0.03, 'XV-202 调压后调节阀']] as const) {
    const vBody = new THREE.Mesh(geo(new THREE.CylinderGeometry(2.1, 2.1, 4.2, 12)), valveBodyMat);
    vBody.rotation.x = Math.PI / 2;
    vBody.position.set(vx, 7.2, vz);
    scene.add(vBody);
    const stem = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.7, 0.7, 3, 8)), valveBodyMat);
    stem.position.set(vx, 9.7, vz);
    scene.add(stem);
    const wheel = new THREE.Mesh(geo(new THREE.TorusGeometry(1.9, 0.55, 8, 16)), valveWheelMat);
    wheel.position.set(vx, 11.4, vz);
    scene.add(wheel);
    pickTargets.push({
      mesh: wheel,
      station: {
        id: vname.startsWith('XV-201') ? 'valve-1' : 'valve-2', name: vname, type: '电动阀',
        position: [40.84, 111.74] as [number, number], status: 'normal',
        detail: { 类型: '电动球阀 DN300', 开度: `${62 + (vx < S * 0.1 ? 16 : 0)}%`, 状态: '开启', 控制方式: 'SCADA 远程 / 就地' },
      },
    });
  }

  // ===== 放散口 + 电磁阀（黄色阀体）+ 红色管道支架（对照调压站参考图） =====
  // 放散口：立管 + 顶部放散帽 + 黄色放散阀
  const ventMat = devMat(0xc7ccd4, 0x2f7bd6, 0.92, 0.28);
  const ventValveMat = devMat(0xd9a520, 0xffb020, 0.85, 0.35);
  const ventPipe = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.3, 1.5, 18, 14)), ventMat);
  ventPipe.position.set(S * 0.2, 9, S * 0.16);
  scene.add(ventPipe);
  const ventCap = new THREE.Mesh(geo(new THREE.CylinderGeometry(3.2, 2.6, 2.2, 14)), devMat(0x9aa1a8, 0x24446f, 0.9, 0.3));
  ventCap.position.set(S * 0.2, 19.2, S * 0.16);
  scene.add(ventCap);
  const ventValve = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.8, 1.8, 2.6, 12)), ventValveMat);
  ventValve.position.set(S * 0.2, 9, S * 0.16 + 2);
  scene.add(ventValve);
  const ventH = new THREE.Mesh(geo(new THREE.TorusGeometry(1.4, 0.4, 8, 14)), ventValveMat);
  ventH.position.set(S * 0.2, 11.4, S * 0.16 + 2);
  scene.add(ventH);
  pickTargets.push({
    mesh: ventValve,
    station: {
      id: 'vent-1', name: 'PSV-501 放散口', type: '放散装置',
      position: [40.84, 111.75] as [number, number], status: 'normal',
      detail: { 类型: '安全放散阀', 整定压力: '3.2 MPa', 放散能力: '12000 Nm³/h', 状态: '关闭（自动）', 排放: '高点放散' },
    },
  });
  // 电磁阀（黄色阀体，接在出站管线上）
  const solMat = devMat(0xd9a520, 0xffb020, 0.85, 0.35);
  for (const [sx, sz, sname] of [[S * 0.05 + 34 + 22, S * 0.08, 'ESV-602 电磁阀']] as const) {
    const sBody = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.7, 1.7, 3.4, 12)), solMat);
    sBody.rotation.x = Math.PI / 2;
    sBody.position.set(sx, 5, sz);
    scene.add(sBody);
    const sTop = new THREE.Mesh(geo(new THREE.CylinderGeometry(1.1, 1.3, 2.6, 10)), devMat(0x4a5158, 0x162c4d, 0.85, 0.4));
    sTop.position.set(sx, 7.8, sz);
    scene.add(sTop);
    pickTargets.push({
      mesh: sBody,
      station: {
        id: 'sol-2', name: sname, type: '电磁阀',
        position: [40.84, 111.74] as [number, number], status: 'normal',
        detail: { 类型: '电磁切断阀 DN150', 状态: '开启', 供电: 'DC24V', 防爆等级: 'ExdⅡBT4', 控制: 'ESD 联锁' },
      },
    });
  }
  // 红色管道支架（支撑工艺横管/出站管）
  const braceMat = devMat(0xb03a2e, 0x1b3f6e, 0.35, 0.5);
  for (const [bx, bz, by] of [[S * 0.05 + 34 + 8, S * 0.08, 6], [S * 0.05 + 34 + 20, S * 0.08, 6]] as const) {
    const leg1 = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.7, 0.9, by, 8)), braceMat);
    leg1.position.set(bx - 2, by / 2, bz);
    scene.add(leg1);
    const leg2 = leg1.clone();
    leg2.position.set(bx + 2, by / 2, bz);
    scene.add(leg2);
    const yoke = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.55, 0.55, 4.6, 8)), braceMat);
    yoke.rotation.x = Math.PI / 2;
    yoke.position.set(bx, by, bz);
    scene.add(yoke);
  }

  }

  // 周边地形扩展：环山 + 地平线光带（缩放可看到"周边环境"延伸）
  const hillMat = stdMat(tech ? 0x0d1c3a : 0x6f8f6f);
  const hillFarMat = stdMat(tech ? 0x081326 : 0x5a7a5e);
  // 科技板：环山退到远景当天际线（近处大山块会压住画面、显脏）
  // 科技板不再铺环山：锥体投影会变成悬在画面上方的深色梯形块，只保留地平光带
  const hillCount = tech ? 0 : 46;
  const hillNear = tech ? 1.65 : 1.0;
  const hillSpan = tech ? 0.55 : 0.9;
  const hillHBase = tech ? 18 : 30;
  const hillHRange = tech ? 34 : 70;
  for (let hi = 0; hi < hillCount; hi++) {
    const ang = (hi / Math.max(hillCount, 1)) * Math.PI * 2 + Math.random() * 0.15;
    const dist = S * (hillNear + Math.random() * hillSpan);
    const hs = hillHBase + Math.random() * hillHRange;
    const hill = new THREE.Mesh(
      geo(new THREE.ConeGeometry(30 + Math.random() * 40, hs, 7)),
      hi % 2 === 0 ? hillMat : hillFarMat,
    );
    hill.position.set(Math.cos(ang) * dist, hs / 2 - 4, Math.sin(ang) * dist);
    scene.add(hill);
  }
  // 地平线光带（科技感/写实渐变环）
  const haloMat = new THREE.MeshBasicMaterial({
    color: tech ? 0x39d6f6 : 0xd8e8f2,
    transparent: true,
    opacity: tech ? 0.35 : 0.18,
  });
  disposables.push(() => haloMat.dispose());
  const halo = new THREE.Mesh(geo(new THREE.RingGeometry(S * 1.55, S * 1.75, 64)), haloMat);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 1;
  scene.add(halo);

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
      if (hit) {
        emit('station-click', hit.station as never);
        // 聚焦动画：相机飞近被点击物体
        if (controls && camera) {
          const box = new THREE.Box3().setFromObject(hit.mesh);
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          focus = { target: center, radius: Math.max(size.length() * 1.6, 60), done: false };
          controls.autoRotate = false;
        }
      }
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

  // 外部模型（glTF/glb）加载：真实设备模型叠加进场景，可点击
  loadExternalModels(opt);

  clock = new THREE.Clock();
  animate();
}

/** 加载外部模型（glTF/glb）：模型放入场景 + 注册点击弹窗；加载失败静默降级（不影响程序化场景） */
function loadExternalModels(opt: GisFactory3DOptions): void {
  if (!scene) return;
  const models = opt.model
    ? Array.isArray(opt.model)
      ? opt.model
      : [opt.model]
    : [];
  if (!models.length) return;
  const loader = new GLTFLoader();
  const S = SCENE_SCALE;
  for (const m of models) {
    if (!m || !m.url || externalModelLoaded.has(m.url)) continue;
    externalModelLoaded.add(m.url);
    const scale = m.scale ?? 1;
    const name = m.name ?? (() => {
      const seg = String(m.url).split('/').pop() ?? 'model';
      return seg.replace(/\.(glb|gltf)$/i, '');
    })();
    loader.load(
      m.url,
      (gltf) => {
        const root = gltf.scene;
        root.scale.setScalar(scale);
        root.position.set(m.x ?? 0, m.y ?? 0, m.z ?? 0);
        if (m.rotY) root.rotation.y = m.rotY;
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) mesh.castShadow = false;
        });
        scene?.add(root);
        externalModels.push(root);
        // 注册点击：点击模型弹出详情弹窗（复用站点点选协议）
        // 注意 onPick 的 intersectObjects 非递归（recursive=false），须逐个 mesh 注册，Group 本身打不中
        const station = {
            id: `model-${name}`,
            name,
            type: 'model',
            position: [116, 41] as [number, number],
            status: 'normal',
            color: '#39d6f6',
            detail: { model: name, url: m.url, scale, ...(m.detail ?? {}) },
          };
        const meshHits: THREE.Mesh[] = [];
        root.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            (o as THREE.Mesh).name = `external-${name}`;
            meshHits.push(o as THREE.Mesh);
          }
        });
        if (!meshHits.length) meshHits.push(root as unknown as THREE.Mesh);
        for (const mesh of meshHits) {
          pickTargets.push({ mesh, station });
        }
      },
      undefined,
      (err) => {
        // eslint-disable-next-line no-console
        console.warn(`[GisFactory3D] 外部模型加载失败（已降级为纯程序化场景）: ${m.url}`, err);
      },
    );
  }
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
  // 通用缩放呼吸（水面涟漪 / 信号灯球）
  for (const pu of pulsers) {
    const s = pu.base + Math.sin(t * pu.speed + pu.phase) * pu.amp;
    pu.mesh.scale.set(s, s, s);
  }
  // 红绿灯颜色周期切换
  for (const cc of colorCyclers) {
    const idx = Math.floor((t + cc.phase) / cc.interval) % cc.colors.length;
    (cc.mesh.material as THREE.MeshPhongMaterial).color.setHex(cc.colors[idx]);
    (cc.mesh.material as THREE.MeshPhongMaterial).emissive.setHex(cc.colors[idx]);
    (cc.mesh.material as THREE.MeshPhongMaterial).emissiveIntensity = cc.colors[idx] === 0x1a1f26 ? 0.05 : 0.7;
  }
  // 聚焦动画：相机平滑飞近目标
  if (focus && controls && camera) {
    controls.target.lerp(focus.target, 0.09);
    const dir = camera.position.clone().sub(controls.target).normalize();
    const curR = camera.position.distanceTo(controls.target);
    const newR = curR + (focus.radius - curR) * 0.09;
    camera.position.copy(controls.target).add(dir.multiplyScalar(Math.max(newR, 30)));
    if (!focus.done && Math.abs(curR - focus.radius) < 2.5) {
      focus.done = true;
      controls.autoRotate = props.options?.autoRotate ?? true;
    }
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
// 页面配置异步加载完成（options.model 就位）后自动加载外部模型；
// 首次 init 若 options 未就位，此处兜底；已加载的 URL 自动去重
watch(
  () => [props.options?.model, (attrs as GisFactory3DOptions).model],
  () => {
    if (!scene) return;
    const merged: GisFactory3DOptions = { ...(attrs as GisFactory3DOptions), ...(props.options ?? {}) };
    loadExternalModels(merged);
  },
  { deep: true },
);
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
    <!-- 远景渐隐：工业大屏惯用的顶部/底部压暗，把远处不参与表达的体块收进暗部 -->
    <div class="scene-vignette" />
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

<style scoped>
.scene-vignette {
  position: absolute; inset: 0; pointer-events: none; z-index: 2;
  background:
    linear-gradient(180deg, rgba(3, 10, 24, 0.92) 0%, rgba(3, 10, 24, 0.5) 12%, rgba(3, 10, 24, 0) 30%),
    linear-gradient(0deg, rgba(3, 10, 24, 0.5) 0%, rgba(3, 10, 24, 0) 16%),
    radial-gradient(120% 85% at 50% 46%, rgba(0, 0, 0, 0) 54%, rgba(2, 8, 20, 0.7) 100%);
}
</style>
