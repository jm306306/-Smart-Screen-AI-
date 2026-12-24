<script setup lang="ts">
/**
 * IndustryScene3D —— 行业场景 3D 沙盘渲染器
 *
 * 输入与 2D 版完全相同的 Scene 数据（scene-data.ts），程序化生成：
 *  - 区域：抬高 2 单位的着色地块（水/场坪/绿地/矿区/停机坪）
 *  - 体块：按 kind 区分楼宇（拉伸）、储罐（圆柱 + 顶盖）、机柜、母线、跑道、站台
 *  - 管线：按 tone 区分流动/道路/轨道/对齐/疏散，用不同粗细与颜色的管体
 *  - 点位：状态球 + 悬浮标注；热点用环标记
 *  - 文字：Canvas 贴图 Sprite，随相机距离自然缩放
 * 无外部模型依赖，离线可跑；环绕相机 + 拖拽/滚轮，自动缓慢旋转。
 */
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SCENES, GENERIC } from './scene-data';
import type { Scene, SArea, SBlock, SPath, SWall, GeoAnchor, SHotspot } from './scene-data';

const props = defineProps<{
  industry?: string;
  options?: { industry?: string; title?: string };
  title?: string;
  /** 暂停自动旋转（截图用） */
  still?: boolean;
}>();

const host = ref<HTMLDivElement | null>(null);
let renderer: THREE.WebGLRenderer | null = null;
let scene3: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let raf = 0;
let ro: ResizeObserver | null = null;
let labelSprites: THREE.Sprite[] = [];
let pointerCleanup: (() => void) | null = null;

/* ---------- 点位点击：热点可点开弹窗（与 2D 版一致的实时画面 / 参数 / 处置） ---------- */
const activeHot = ref<SHotspot | null>(null);
const hotAt = ref({ x: 0, y: 0 });
const hotFlip = ref(false);
let hotPicks: Array<{ obj: THREE.Object3D; data: SHotspot }> = [];
const homeView = { pos: new THREE.Vector3(), target: new THREE.Vector3(), set: false };
const HOT_LABEL: Record<string, string> = {
  camera: '视频通道', station: '场站', valve: '阀室', work: '施工作业', alarm: '监测告警',
};

const AREA_COLOR: Record<string, number> = {
  yard: 0x0e2a44,
  field: 0x123a2f,
  pit: 0x142033,
  water: 0x0b3550,
  apron: 0x1a2436,
  green: 0x143b2a,
  forest: 0x10301f,
  pasture: 0x1a3a24,
};

const STATUS_COLOR: Record<string, number> = {
  ok: 0x2f7fb8,
  warn: 0xc98a1e,
  fault: 0xb93a4a,
  idle: 0x4a6a86,
};

const PIPE_COLOR: Record<string, number> = {
  flow: 0xf0a63c,
  road: 0x3c5a78,
  track: 0x4a8ec2,
  align: 0x7a9ac0,
  route: 0x2ee5a0,
};

/** 解析 SVG path（支持 M/L/H/V/C/Q/Z 及相对命令），曲线按终点取折线 */
function parsePoly(d: string): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
  let i = 0;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  const n = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    switch (cmd.toUpperCase()) {
      case 'M': {
        x = ox + n(); y = oy + n(); sx = x; sy = y;
        pts.push([x, y]);
        cmd = rel ? 'l' : 'L';
        break;
      }
      case 'L': { x = ox + n(); y = oy + n(); pts.push([x, y]); break; }
      case 'H': { x = (rel ? x : 0) + n(); pts.push([x, y]); break; }
      case 'V': { y = (rel ? y : 0) + n(); pts.push([x, y]); break; }
      case 'C': { n(); n(); n(); n(); x = ox + n(); y = oy + n(); pts.push([x, y]); break; }
      case 'Q': { n(); n(); x = ox + n(); y = oy + n(); pts.push([x, y]); break; }
      case 'Z': { x = sx; y = sy; break; }
      default: i += 1;
    }
  }
  return pts;
}

/** 文字贴图：深底亮字，带轻微描边，保证在深色沙盘上可读 */
function makeLabel(text: string, size = 10, color = '#d8ecff'): THREE.Sprite {
  const pad = 12;
  const font = 44;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d') as CanvasRenderingContext2D;
  ctx.font = `600 ${font}px "PingFang SC","Microsoft YaHei",sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2;
  cv.width = w;
  cv.height = font + pad * 2;
  const c2 = cv.getContext('2d') as CanvasRenderingContext2D;
  c2.font = `600 ${font}px "PingFang SC","Microsoft YaHei",sans-serif`;
  c2.textBaseline = 'middle';
  c2.fillStyle = 'rgba(6,22,38,0.72)';
  c2.beginPath();
  const r = 10;
  c2.moveTo(r, 0); c2.arcTo(cv.width, 0, cv.width, cv.height, r);
  c2.arcTo(cv.width, cv.height, 0, cv.height, r);
  c2.arcTo(0, cv.height, 0, 0, r); c2.arcTo(0, 0, cv.width, 0, r);
  c2.fill();
  c2.fillStyle = color;
  c2.fillText(text, pad, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  const h = size * 3.4;
  sp.scale.set((cv.width / cv.height) * h, h, 1);
  sp.userData.base = sp.scale.clone();
  return sp;
}

function disposeGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = (m as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose();
    const sp = o as THREE.Sprite;
    if (sp.isSprite && sp.material?.map) sp.material.map.dispose();
  });
}


/** 真实底图：把瓦片拼成一张画布贴图（1 场景单位 = 1 米） */
function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function buildBasemapTexture(
  geo: GeoAnchor,
  bw: number,
  bh: number,
  offX = 0,
  offZ = 0,
): Promise<THREE.CanvasTexture | null> {
  // offX / offZ：托板中心相对 vb 中心的偏移（米）。底图贴图以 geo.center 为几何中心，
  // 不补偿这个偏移，要素就会整块错位（近景尤其明显）。
  const [lng0, lat0] = geo.center;
  const mLngPerDeg = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const mLatPerDeg = 110574;
  const lng = lng0 + offX / mLngPerDeg;
  const lat = lat0 - offZ / mLatPerDeg;
  const texW = bw >= 1200 ? 2048 : 1024;
  const texH = Math.max(256, Math.round((texW * bh) / bw));
  const style = geo.style === 'satellite' ? 'satellite' : 'vector';
  const mppWant = bw / texW;
  const raw = Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180)) / mppWant);
  let z = geo.z ?? Math.max(10, Math.min(18, Math.round(raw)));
  const mpp = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, z);
  const world = 256 * Math.pow(2, z);
  const cxPx = ((lng + 180) / 360) * world;
  const sLat = Math.sin((lat * Math.PI) / 180);
  const cyPx = (0.5 - Math.log((1 + sLat) / (1 - sLat)) / (4 * Math.PI)) * world;
  const wPx = bw / mpp;
  const hPx = bh / mpp;
  const left = cxPx - wPx / 2;
  const top = cyPx - hPx / 2;
  const n = Math.pow(2, z);
  void n;
  const tx0 = Math.floor(left / 256);
  const tx1 = Math.floor((left + wPx) / 256);
  const ty0 = Math.floor(top / 256);
  const ty1 = Math.floor((top + hPx) / 256);
  // 瓦片预算：超预算就把层级降一级，宁可略糊也不能整块底图丢失
  const maxTiles = 96;
  let tx0f = tx0, tx1f = tx1, ty0f = ty0, ty1f = ty1, leftF = left, topF = top, wF = wPx, hF = hPx, nF = n;
  while ((tx1f - tx0f + 1) * (ty1f - ty0f + 1) > maxTiles && z > 10) {
    z -= 1;
    const w2 = 256 * Math.pow(2, z);
    const mpp2 = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, z);
    wF = bw / mpp2;
    hF = bh / mpp2;
    leftF = ((lng + 180) / 360) * w2 - wF / 2;
    topF = (0.5 - Math.log((1 + sLat) / (1 - sLat)) / (4 * Math.PI)) * w2 - hF / 2;
    tx0f = Math.floor(leftF / 256);
    tx1f = Math.floor((leftF + wF) / 256);
    ty0f = Math.floor(topF / 256);
    ty1f = Math.floor((topF + hF) / 256);
    nF = w2 / 256;
  }

  const cv = document.createElement('canvas');
  cv.width = texW;
  cv.height = texH;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#06121f';
  ctx.fillRect(0, 0, texW, texH);

  const jobs: Promise<void>[] = [];
  for (let tx = tx0f; tx <= tx1f; tx++) {
    for (let ty = ty0f; ty <= ty1f; ty++) {
      const wx = ((tx % nF) + nF) % nF;
      const dx = ((tx * 256 - leftF) / wF) * texW;
      const dy = ((ty * 256 - topF) / hF) * texH;
      const dw = (256 / wF) * texW + 1;
      const dh = (256 / hF) * texH + 1;
      const url = `/api/basemap/tile?z=${z}&x=${wx}&y=${ty}&style=${style}`;
      // 单张瓦片失败会留下一个黑方块，重试一次（带随机参数绕开缓存）
      jobs.push(
        (async () => {
          let img = await loadImage(url);
          if (!img) {
            await new Promise((r) => setTimeout(r, 260));
            img = await loadImage(`${url}&r=${Math.random().toString(36).slice(2, 7)}`);
          }
          if (img) ctx.drawImage(img, dx, dy, dw, dh);
        })(),
      );
    }
  }
  await Promise.all(jobs);
  // 压暗 + 轻微冷色，贴合深色大屏
  ctx.fillStyle = 'rgba(4,18,32,0.14)';
  ctx.fillRect(0, 0, texW, texH);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function buildSceneData(sc: Scene, W: number, H: number): THREE.Group {
  const g = new THREE.Group();
  // 真实米制场景的体量/字号放大系数（vb 以米为单位，W 越大字要越大）
  const GEO = !!sc.geo;
  const LS = GEO ? Math.min(2.4, Math.max(0.5, W / 1200)) : 1;
  const CAP = GEO ? 420 : 76;

  // 内容包围盒（不含托板）：托板贴着内容裁切，避免沙盘下缘留大片空板
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const grow = (px: number, py: number) => {
    if (px < x0) x0 = px;
    if (px > x1) x1 = px;
    if (py < y0) y0 = py;
    if (py > y1) y1 = py;
  };
  for (const a of sc.areas ?? []) parsePoly(a.d).forEach(([px, py]) => grow(px, py));
  for (const b of sc.blocks ?? []) { grow(b.x, b.y); grow(b.x + b.w, b.y + b.h); }
  for (const n of sc.nodes ?? []) grow(n.x, n.y);
  for (const hh of sc.hotspots ?? []) grow(hh.x, hh.y);
  for (const p of sc.paths ?? []) parsePoly(p.d).forEach(([px, py]) => grow(px, py));
  for (const w of sc.walls ?? []) parsePoly(w.d).forEach(([px, py]) => grow(px, py));
  // 文字标签按估算宽度一起计入包围盒，否则贴边的标题/说明会被画布边缘裁掉
  const textSpan = (txt: string, sz: number) => txt.length * sz * 0.62;
  for (const n of sc.nodes ?? []) {
    if (n.label) {
      const tw = textSpan(n.label, 7.2);
      grow(n.x, n.y); grow(n.x + tw, n.y);
    }
  }
  for (const t of sc.texts ?? []) {
    const tw = textSpan(t.text, t.size ?? 10);
    if (t.anchor === 'end') { grow(t.x - tw, t.y); grow(t.x, t.y); }
    else if (t.anchor === 'middle') { grow(t.x - tw / 2, t.y); grow(t.x + tw / 2, t.y); }
    else { grow(t.x, t.y); grow(t.x + tw, t.y); }
  }
  if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = W; y1 = H; }
  const pad = 22;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const bw = x1 - x0;
  const bh = y1 - y0;
  const cx = (x0 + x1) / 2;
  const cz = (y0 + y1) / 2;
  const X = (v: number) => v - cx;
  const Z = (v: number) => v - cz;

  // 标签占位：同一平面内重叠的标签直接丢弃，避免糊成一团
  const taken: Array<{ x0: number; x1: number; z0: number; z1: number }> = [];
  const canPlace = (mx: number, mz: number, w: number, h: number) => {
    const x0 = mx - w / 2;
    const x1 = mx + w / 2;
    const z0 = mz - h / 2;
    const z1 = mz + h / 2;
    for (const t of taken) {
      if (x0 < t.x1 + 6 && x1 > t.x0 - 6 && z0 < t.z1 + 4 && z1 > t.z0 - 4) return false;
    }
    taken.push({ x0, x1, z0, z1 });
    return true;
  };

  // 底座（沙盘托板）
  const baseGeo = new THREE.BoxGeometry(bw, 14, bh);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x061625, metalness: 0.35, roughness: 0.75 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = GEO ? -46 : -8;
  base.receiveShadow = true;
  g.add(base);
  const rim = new THREE.LineSegments(
    new THREE.EdgesGeometry(baseGeo),
    new THREE.LineBasicMaterial({ color: 0x3f9fd6, transparent: true, opacity: 0.5 }),
  );
  rim.position.copy(base.position);
  g.add(rim);

  // 真实底图：托板顶面铺瓦片贴图，再把地块叠加成半透明着色区
  const geo = (sc as Scene).geo;
  if (geo) {
    const geoMat = new THREE.MeshStandardMaterial({ color: 0x0a1a2a, metalness: 0.05, roughness: 0.95 });
    const geoPlane = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), geoMat);
    geoPlane.rotation.x = -Math.PI / 2;
    geoPlane.position.y = 0.35;
    geoPlane.receiveShadow = true;
    g.add(geoPlane);
    buildBasemapTexture(geo, bw, bh, cx - W / 2, cz - H / 2)
      .then((tex) => {
        if (!tex) return;
        geoMat.map = tex;
        geoMat.color.set(0xffffff);
        geoMat.needsUpdate = true;
      })
      .catch(() => {});
  }

  // 地块
  const AREA_LINE: Record<string, number> = {
    yard: 0x2a5f86, field: 0x37b58a, pit: 0x4f8dc0, water: 0x2f6f96,
    apron: 0x7d93ab, green: 0x3f9a5e, forest: 0x2f7c4e, pasture: 0x4a8f52,
  };
  for (const a of sc.areas ?? []) {
    // 真实底图场景：地块只描边不填充（填充会把卫星影像压成深色板，近景尤其糊）
    if (GEO) {
      const pts = parsePoly((a as SArea).d);
      if (pts.length < 3) continue;
      const toneKey = a.tone ?? 'yard';
      const gpts = pts.map(([px, py]) => new THREE.Vector3(X(px), 1.6, Z(py)));
      if (gpts.length > 1) gpts.push(gpts[0].clone());
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(gpts),
        new THREE.LineBasicMaterial({ color: AREA_LINE[toneKey] ?? 0x2a5f86, transparent: true, opacity: 0.95 })
      );
      g.add(line);
      continue;
    }
    const pts = parsePoly((a as SArea).d);
    if (pts.length < 3) continue;
    const shape = new THREE.Shape(pts.map(([px, py]) => new THREE.Vector2(X(px), Z(py))));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 6, bevelEnabled: false });
    const toneKey = a.tone ?? 'yard';
    // 真实底图上深色地块几乎看不见，管控圈这类区域需要更亮、更透的填充
    const baseColor = GEO && toneKey === 'pit' ? 0x2d5378 : AREA_COLOR[toneKey] ?? AREA_COLOR.yard;
    const capMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      metalness: 0.18,
      roughness: 0.86,
      transparent: toneKey === 'water' || !!geo,
      opacity: toneKey === 'water' ? 0.85 : geo ? 0.34 : 1,
    });
    // 侧壁压暗，形成台阶般的厚度感
    const sideMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseColor).multiplyScalar(0.55),
      metalness: 0.3,
      roughness: 0.7,
    });
    const mesh = new THREE.Mesh(geo, [capMat, sideMat]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.2;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  // 管线（先画，体块压在上面）
  for (const p of sc.paths ?? []) {
    const pts = parsePoly((p as SPath).d);
    if (pts.length < 2) continue;
    const tone = p.tone ?? 'track';
    const color = PIPE_COLOR[tone] ?? PIPE_COLOR.track;
    const VBW = parseFloat((sc.vb ?? '0 0 2400 1600').split(' ')[2]) || 2400;
    // 真实米制场景：管线粗细随视域跨度缩放，避免近景时变成粗管子
    const RW = GEO ? Math.max(0.55, Math.min(4.2, (VBW / 2400) * 3.4)) : 1;
    // p.w：单条管线的粗细倍率（干线/外输这类主管道加粗，支线保持细）
    const wMul = (p as any).w ?? 1;
    const radius = (tone === 'flow' ? 2.8 : tone === 'road' ? 3.4 : tone === 'track' ? 2.2 : tone === 'route' ? 2.0 : 1.4) * RW * (GEO ? 0.62 : 1) * wMul;
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: GEO ? (tone === 'flow' ? 0.32 : 0.1) : tone === 'flow' ? 0.55 : 0.25,
      metalness: 0.3,
      roughness: 0.5,
      transparent: GEO,
      opacity: GEO ? 0.6 : 1,
    });
    for (let i = 0; i + 1 < pts.length; i++) {
      if (p.dashed && i % 2 === 1) continue;
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      if (x1 === x2 && y1 === y2) continue;
      if (Math.hypot(x2 - x1, y2 - y1) < 24) continue;
      const a = new THREE.Vector3(X(x1), 3.2, Z(y1));
      const b = new THREE.Vector3(X(x2), 3.2, Z(y2));
      const len = a.distanceTo(b);
      if (!len) continue;
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 8), mat);
      cyl.position.copy(a.clone().add(b).multiplyScalar(0.5));
      cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      g.add(cyl);
    }
    if (p.label && p.labelAt) {
      const lb = makeLabel(p.label, 8.2 * LS, '#ffd9a0');
      lb.userData.prio = 2;
      (lb.material as THREE.SpriteMaterial).depthTest = false;
      lb.renderOrder = 4;
      lb.position.set(X(p.labelAt.x), 14, Z(p.labelAt.y));
      g.add(lb);
    }
  }

  // 围墙 / 围栏 / 管廊边界：沿折线立墙，真实厂区的"围合感"主要靠它
  for (const w of sc.walls ?? []) {
    const pts = parsePoly((w as SWall).d);
    if (pts.length < 2) continue;
    const tone = w.tone ?? 'wall';
    const hh = w.h ?? (tone === 'fence' ? 2.4 : tone === 'canopy' ? 6 : 4);
    const color = tone === 'fence' ? 0x63e0c4 : tone === 'canopy' ? 0x8ec9f0 : 0x9fb6c9;
    const mat = new THREE.MeshStandardMaterial({
      color,
      metalness: 0.25,
      roughness: 0.6,
      transparent: true,
      opacity: tone === 'fence' ? 0.72 : 0.9,
      emissive: color,
      emissiveIntensity: 0.18,
    });
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < 3) continue;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len, hh, Math.max(0.8, hh * 0.22)), mat);
      wall.position.set(X((x1 + x2) / 2), hh / 2 + 0.4, Z((y1 + y2) / 2));
      wall.rotation.y = -Math.atan2(y2 - y1, x2 - x1);
      wall.castShadow = true;
      g.add(wall);
    }
    if (w.label && w.labelAt) {
      const lb = makeLabel(w.label, 7.4 * LS, '#a9e6d8');
      lb.userData.prio = 2;
      lb.position.set(X(w.labelAt.x), hh + 6, Z(w.labelAt.y));
      g.add(lb);
    }
  }

  // 体块（按面积从大到小，优先保留大件标注）
  const blocks = [...(sc.blocks ?? [])].sort((a, b) => b.w * b.h - a.w * a.h);
  for (const b of blocks) {
    const kind = b.kind ?? 'bld';
    const okColor = STATUS_COLOR[b.status ?? 'ok'] ?? STATUS_COLOR.ok;
    const bodyMat = new THREE.MeshStandardMaterial({
      // 真实底图场景：体块是半透明的"孪生体"，压在影像上不糊住地面
      color: GEO ? 0x0f2c47 : okColor,
      metalness: GEO ? 0.25 : 0.35,
      roughness: 0.42,
      transparent: GEO,
      opacity: GEO ? 0.34 : 1,
      emissive: okColor,
      emissiveIntensity: GEO
        ? b.status === 'fault' ? 0.5 : b.status === 'warn' ? 0.38 : 0.2
        : b.status === 'fault' ? 0.45 : b.status === 'warn' ? 0.3 : 0.12,
    });
    const cxB = X(b.x + b.w / 2);
    const czB = Z(b.y + b.h / 2);
    let mesh: THREE.Mesh;
    let top = 0;

    if (kind === 'pump') {
      // 游梁式抽油机：底座 + 支架 + 游梁 + 驴头 + 平衡块，按米制真实比例搭（机身长 9m、高约 11m）
      const L = Math.max(9, b.w);
      const Wd = Math.max(3.4, b.h);
      const grp = new THREE.Group();
      const part = (gw: number, gh: number, gd: number, px: number, py: number, pz: number, tilt = 0) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, gd), bodyMat);
        m.position.set(px, py, pz);
        m.rotation.z = tilt;
        m.castShadow = false;
        grp.add(m);
        const e = new THREE.LineSegments(
          new THREE.EdgesGeometry(m.geometry),
          new THREE.LineBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: GEO ? 0.75 : 0.45 }),
        );
        e.position.copy(m.position);
        e.rotation.copy(m.rotation);
        grp.add(e);
        return m;
      };
      // 竖向放大 2.2 倍：斜俯视下垂直方向被压缩，按真实 10m 高度会看不清机型
      const V = 2.6;
      part(L * 0.9, 1.4 * V, Wd, -(L * 0.45), 0.7 * V, 0);        // 底座
      part(2.4, 9.4 * V, Wd * 0.5, -L * 0.06, 4.7 * V, 0);        // 支架
      part(L * 0.8, 1.2 * V, 1.6, L * 0.04, 9.6 * V, 0, -0.13);   // 游梁
      part(L * 0.16, 2.8 * V, 1.9, L * 0.42, 9.7 * V, 0, -0.13);  // 驴头
      part(L * 0.18, 1.9 * V, 2.0, -L * 0.34, 9.3 * V, 0, -0.13); // 平衡块
      part(L * 0.26, 1.7 * V, Wd * 0.72, -L * 0.46, 0.9 * V, 0);  // 电机/减速箱
      grp.position.set(cxB, 0, czB);
      grp.rotation.y = 0;
      g.add(grp);
      top = 11.4 * V;
      mesh = grp as unknown as THREE.Mesh;
    } else if (kind === 'tank') {
      const r = Math.min(b.w, b.h) / 2;
      const hh = Math.max(14, Math.min(38, Math.min(b.w, b.h) * 0.62));
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, hh, 24), bodyMat);
      mesh.position.set(cxB, hh / 2 + 2, czB);
      top = hh + 2;
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.6),
        new THREE.MeshStandardMaterial({ color: 0x8fc7ee, metalness: 0.6, roughness: 0.3, emissive: 0x1d4d70, emissiveIntensity: 0.16 }),
      );
      cap.position.set(cxB, top, czB);
      g.add(cap);
    } else if (kind === 'runway') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.6, b.h), bodyMat);
      mesh.position.set(cxB, 2.4, czB);
      top = 3.2;
    } else if (kind === 'bus') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, 4, Math.max(4, b.h)), bodyMat);
      mesh.position.set(cxB, 5, czB);
      top = 7;
    } else if (kind === 'platform') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, 3, b.h), bodyMat);
      mesh.position.set(cxB, 3.5, czB);
      top = 5;
    } else if (kind === 'basin') {
      // 水池 / 沉淀池 / 滤池：矮池壁 + 半透明水面，卫星底图上能一眼认出是水体构筑物
      const hh = 5;
      mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, hh, b.h), bodyMat);
      mesh.position.set(cxB, hh / 2 + 2, czB);
      top = hh + 2;
      const surf = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.max(4, b.w - 6), Math.max(4, b.h - 6)),
        new THREE.MeshBasicMaterial({ color: 0x2f8fd0, transparent: true, opacity: GEO ? 0.5 : 0.72 }),
      );
      surf.rotation.x = -Math.PI / 2;
      surf.position.set(cxB, top + 0.8, czB);
      g.add(surf);
    } else {
      const hh = kind === 'cab' ? 16 : kind === 'gate' ? 12 : Math.max(22, Math.min(CAP, (b.hgt ?? Math.min(b.w, b.h) * 0.9)));
      mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, hh, b.h), bodyMat);
      mesh.position.set(cxB, hh / 2 + 2, czB);
      top = hh + 2;
      // 屋顶亮面，制造"建筑"体积感
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(b.w * 0.98, 1.2, b.h * 0.98),
        new THREE.MeshStandardMaterial({
          color: GEO ? 0x7fc4ee : 0xbfe2ff,
          metalness: 0.2,
          roughness: 0.6,
          transparent: GEO,
          opacity: GEO ? 0.16 : 1,
          emissive: 0x2f6f9e,
          emissiveIntensity: GEO ? 0.5 : 0.3,
        }),
      );
      roof.position.set(cxB, top + 0.9, czB);
      g.add(roof);
    }
    if (kind === 'pump') {
      // 抽油机是组合体，底座/支架/游梁各自的轮廓线已在拼装时画出
    } else {
      // 真实底图上体块是半透明的，投影会把卫星影像压暗，只在 2.5D 平面场景里留影子
      mesh.castShadow = !GEO;
      mesh.receiveShadow = true;
      g.add(mesh);

      // 轮廓线，避免同色块糊在一起
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(mesh.geometry),
        new THREE.LineBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: GEO ? 0.8 : 0.45 }),
      );
      edges.position.copy(mesh.position);
      edges.rotation.copy(mesh.rotation);
      g.add(edges);
    }

    if (b.label) {
      const size = Math.min(8.4, Math.max(7, b.w / 26)) * (GEO ? Math.min(LS, 1.15) : LS);
      const lb = makeLabel(b.label, size, b.status === 'fault' ? '#ffc3cb' : b.status === 'warn' ? '#ffe0a8' : '#e6f4ff');
      lb.userData.prio = 0;
      const lw = lb.scale.x;
      const lh = Math.max(10, b.h * 0.5);
      // 真实 geo 底图上的楼栋就是 50—90 米级的教学楼/宿舍楼，用示意图的 96m 门槛会把标签全吞掉
      const tooSmall = GEO ? b.w < 44 || b.h < 22 : b.w < 96 || b.h < 46;
      if (!tooSmall && lw < b.w * 1.7 && canPlace(b.x + b.w / 2, b.y + b.h / 2, lw * 1.05, b.h * 0.9)) {
        lb.position.set(cxB, top + 18, czB);
        g.add(lb);
      }
    }
  }

  // 监测点位
  for (const n of sc.nodes ?? []) {
    const color = STATUS_COLOR[n.status ?? 'ok'] ?? STATUS_COLOR.ok;
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(n.r ? Math.max(3.2, n.r * 1.4) : 4.2, 16, 12),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.35 }),
    );
    ball.position.set(X(n.x), 8, Z(n.y));
    g.add(ball);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(6, 8, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(X(n.x), 3.6, Z(n.y));
    g.add(ring);
    if (n.label) {
      const lb = makeLabel(n.label, 7.0 * LS, '#cfeaff');
      lb.userData.prio = 1;
      (lb.material as THREE.SpriteMaterial).depthTest = false;
      lb.renderOrder = 4;
      if (canPlace(n.x, n.y, lb.scale.x, lb.scale.y * 0.6)) {
        lb.position.set(X(n.x), 20, Z(n.y));
        g.add(lb);
      }
    }
  }

  // 热点（视频/阀室/施工/告警）：四角框 + 标注
  // 热点锥标按场景跨度自适应：geo 场景从几百米到近十公里，固定 5.5m 的锥标在
  // 机场/矿山这类大场景里只有一两个像素，既看不见也点不中
  const HR = GEO ? Math.max(6, W / 95) : 6;
  const HOT_COLOR: Record<string, number> = { ok: 0x35e0c0, warn: 0xffb43c, fault: 0xff5a6a, idle: 0x7fa9c8 };
  // 场景里已有同名说明文字时不再重复挂标签，避免文字叠字
  // 场景自身的说明文字与节点标注都算「已标注」，热点不再重复挂一行标签
  const textPool = [
    ...(sc.texts ?? []).map((t) => t.text),
    ...(sc.nodes ?? []).map((n) => n.label ?? ''),
    // 体块标签同样算「已标注」：密集页（电厂告警、危化库区）里体块名与热点名常常一字不差，
    // 不并进来就会在同一位置压两行字
    ...(sc.blocks ?? []).map((b) => b.label ?? ''),
  ].filter(Boolean);
  for (const h of sc.hotspots ?? []) {
    const color = (GEO ? HOT_COLOR[h.status ?? 'ok'] : STATUS_COLOR[h.status ?? 'ok']) ?? STATUS_COLOR.ok;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(HR, HR * 2.6, 4),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.4 }),
    );
    cone.position.set(X(h.x), HR * 1.7, Z(h.y));
    cone.rotation.y = Math.PI / 4;
    cone.userData.hot = h;
    g.add(cone);
    // 拾取用的隐形包围球：锥标本身只有十来个像素，鼠标很难精确命中
    const pad = new THREE.Mesh(
      new THREE.SphereGeometry(HR * 2.1, 10, 8),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    pad.position.copy(cone.position);
    pad.userData.hot = h;
    g.add(pad);
    hotPicks.push({ obj: pad, data: h });
    // 贴地光环：卫星影像上最容易被一眼看到，也标出可点击范围
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(HR * 1.5, HR * 2.1, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(X(h.x), 2, Z(h.y));
    g.add(ring);
    const dup = GEO && textPool.some((t) => t.startsWith(h.title.slice(0, 4)) || h.title.startsWith(t.slice(0, 4)));
    if (!dup) {
      // 字号与场景自带说明文字同一尺度（LS 已按场景跨度归一），热点略大 5% 以示区分
      const lb = makeLabel(h.title, 10.5 * LS, '#fff2d6');
      lb.userData.prio = 0;
      // 边缘点位（校门、周界拐角）的标题会被抬出沙盘、悬在深色底上；收进内容框内并压低一点高度
      // 标签是居中对齐的精灵：按自身宽度留边，否则靠左/靠右的点位仍会把字探出沙盘
      const lw2 = lb.scale.x / 2 + 6;
      const lx = Math.min(Math.max(h.x, x0 + lw2), x1 - lw2);
      const lz = Math.min(Math.max(h.y, y0 + 26), y1 - 16);
      lb.position.set(X(lx), GEO ? HR * 4.0 : HR * 6.2, Z(lz));
      g.add(lb);
    }
  }

  // 场景文字（标题/提示/数值），跳过与体块标签重复的内容
  const blockLabels = new Set((sc.blocks ?? []).map((b) => b.label).filter(Boolean) as string[]);
  for (const t of sc.texts ?? []) {
    if (blockLabels.has(t.text)) continue;
    // 与体块标签同名前缀的说明文字不再重复绘制
    if ([...blockLabels].some((l) => l && t.text.startsWith(l))) continue;
    if ((t.size ?? 10) < 9) continue;
    // 说明/标题文字若与带标签的体块（含其标签位）相撞，直接不画，避免压字
    {
      const tw = t.text.length * (t.size ?? 10) * 0.62;
      const th = (t.size ?? 10) * 1.3;
      const tx0 = t.anchor === 'end' ? t.x - tw : t.anchor === 'middle' ? t.x - tw / 2 : t.x;
      const hit = (sc.blocks ?? []).some((b) => {
        if (b.w < 96 || b.h < 46) return false;
        const pad = 24;
        return (
          tx0 < b.x + b.w + pad &&
          tx0 + tw > b.x - pad &&
          t.y - th < b.y + b.h + pad &&
          t.y + th > b.y - pad
        );
      });
      if (hit) continue;
    }
    const color = t.tone === 'label' ? '#bfe6ff' : t.tone === 'value' ? '#ffd08a' : '#8fb8d8';
    const lb = makeLabel(t.text, (t.size ?? 10) * 0.95 * (GEO ? Math.min(LS, 1.1) : LS), color);
    lb.userData.prio = t.tone === 'label' ? 1 : 2;
    const px = t.anchor === 'end' ? X(t.x) - lb.scale.x / 2 : t.anchor === 'middle' ? X(t.x) : X(t.x) + lb.scale.x / 2;
    if (!canPlace(t.x, t.y, lb.scale.x * 1.02, lb.scale.y)) continue;
    // 标题类文字抬到统一高度，与体块标签分层，避免互相压字
    // 真实底图是 1:1 米制，抬高值必须按米给，否则标签会飘到画布上方空白处
    lb.position.set(px, t.tone === 'label' ? (GEO ? 28 : 118) : (GEO ? 9 : 34), Z(t.y));
    // 真底图模式下建筑体块会把同高度文字挡住，文字层统一关闭深度测试，保证标注始终可读
    if (GEO) {
      (lb.material as THREE.SpriteMaterial).depthTest = false;
      lb.renderOrder = 6;
    }
    g.add(lb);
  }

  g.userData = { bw, bh };
  return g;
}

function init() {
  const el = host.value;
  if (!el) return;
  const key = props.options?.industry ?? props.industry ?? 'generic';
  const sc = SCENES[key] ?? GENERIC;
  const vb = (sc.vb ?? '0 0 1000 600').trim().split(/\s+/).map(Number);
  const W = vb[2] || 1000;
  const H = vb[3] || 600;

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  el.appendChild(renderer.domElement);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';

  scene3 = new THREE.Scene();
  scene3.fog = new THREE.Fog(0x03101d, Math.max(W, H) * 6, Math.max(W, H) * 9);

  // far 必须随场景尺度放大：米制场景跨度可到 9km，固定 8000 会把整个沙盘裁掉（全黑）
  const d = Math.max(W, H);
  camera = new THREE.PerspectiveCamera(30, 1, 1, Math.max(8000, d * 14));
  const GEO = !!sc.geo;
  // 真实底图场景：画布底色压深，托板之外不露出页面浅色背景
  if (GEO) renderer.setClearColor(0x050f1a, 1);
  const dir = (GEO ? new THREE.Vector3(0.02, 1.32, 1.0) : new THREE.Vector3(0.04, 0.8, 1.0)).normalize();
  camera.position.copy(dir.multiplyScalar(d * 1.15));

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.autoRotate = false;
  controls.autoRotateSpeed = 0.28;
  controls.minDistance = d * 0.42;
  controls.maxDistance = d * 2.1;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.update();

  scene3.add(new THREE.HemisphereLight(0x9fd8ff, 0x061624, 0.75));
  const key3 = new THREE.DirectionalLight(0xffffff, 1.5);
  key3.position.set(d * 0.5, d * 1.05, d * 0.55);
  key3.castShadow = true;
  key3.shadow.mapSize.set(1024, 1024);
  const cam = key3.shadow.camera as THREE.OrthographicCamera;
  cam.left = -d * 0.8; cam.right = d * 0.8; cam.top = d * 0.8; cam.bottom = -d * 0.8;
  cam.near = 1; cam.far = d * 4;
  cam.updateProjectionMatrix();
  scene3.add(key3);
  const fill = new THREE.DirectionalLight(0x6fb6ff, 0.55);
  fill.position.set(-d * 0.6, d * 0.5, -d * 0.5);
  scene3.add(fill);

  const group = buildSceneData(sc, W, H);
  scene3.add(group);
  labelSprites = [];
  group.traverse((o) => { const sp = o as THREE.Sprite; if (sp.isSprite) labelSprites.push(sp); });

  // 贴合取景：把包围盒 8 个角点投到相机基上，逐点反算最小距离并居中
  const box = new THREE.Box3().setFromObject(group);
  const center = box.getCenter(new THREE.Vector3());
  const corners: THREE.Vector3[] = [];
  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        corners.push(new THREE.Vector3(
          ix ? box.max.x : box.min.x,
          iy ? box.max.y : box.min.y,
          iz ? box.max.z : box.min.z,
        ));
      }
    }
  }
  const VIEW_DIR = (GEO ? new THREE.Vector3(0.02, 1.32, 1.0) : new THREE.Vector3(0.04, 0.8, 1.0)).normalize();
  // 主视觉面板被左右栏覆盖，沙盘需落在中间可见区内：按安全区比例反算相机距离
  // SAFE_* < 1 表示留边：大于 1 会把画面推出画布，体块被切边
  // 画布是全屏铺满的，中间真正露出来的只有左右卡片之间那一块（约 45% 宽 / 60% 高），
  // 按画布全宽去装就会把两侧要素压到卡片底下，所以安全区按"可见窗口 / 画布"的比例给
  const SAFE_X = 0.44;
  const SAFE_Y = 0.58;
  const fitDistance = () => {
    if (!camera || !controls) return;
    const tanV = Math.tan((camera.fov * Math.PI) / 360) * SAFE_Y;
    const tanH = Math.tan((camera.fov * Math.PI) / 360) * camera.aspect * SAFE_X;
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), VIEW_DIR).normalize();
    const up = new THREE.Vector3().crossVectors(VIEW_DIR, right).normalize();
    let need = 0;
    for (const c of corners) {
      const v = c.clone().sub(center);
      const t = v.dot(VIEW_DIR);
      need = Math.max(need, t + Math.abs(v.dot(right)) / tanH, t + Math.abs(v.dot(up)) / tanV);
    }
    const dist = need * 1.06;
    // 可见主视觉区在面板中偏上（下方还有分栏模块），整体上移画面
    const upShift = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    camera.position.copy(center).add(VIEW_DIR.clone().multiplyScalar(dist));
    const yOff = (GEO ? 0.07 : 0.16) * 2 * dist * Math.tan((camera.fov * Math.PI) / 360);
    camera.position.addScaledVector(new THREE.Vector3(0, 1, 0), -yOff);
    controls.target.copy(center).addScaledVector(new THREE.Vector3(0, 1, 0), -yOff);
    upShift.set(0, 0, 0);
    controls.minDistance = dist * 0.4;
    controls.maxDistance = dist * 2.4;
    controls.update();
    if (scene3?.fog) {
      const f = scene3.fog as THREE.Fog;
      f.near = dist * 1.2;
      f.far = dist * 2.6;
    }
    (window as any).__s3d = {
      labels: labelSprites.length, dist, aspect: camera.aspect,
      w: renderer?.domElement?.clientWidth, h: renderer?.domElement?.clientHeight,
      size: box.getSize(new THREE.Vector3()).toArray(),
      // 热点在屏幕上的像素坐标（调试 / 自动化验收用）
      hots: hotPicks.map((p) => {
        const v = new THREE.Vector3().setFromMatrixPosition(p.obj.matrixWorld).project(camera!);
        return {
          t: p.data.title,
          x: Math.round((v.x * 0.5 + 0.5) * (renderer!.domElement.clientWidth || 1)),
          y: Math.round((-v.y * 0.5 + 0.5) * (renderer!.domElement.clientHeight || 1)),
          z: +v.z.toFixed(3),
        };
      }),
    };
  };
  // 屏幕空间标签去重：按优先级（体块标签 > 说明文字）贪心保留，重叠的隐藏
  const cullLabels = () => {
    if (!camera || !renderer) return;
    const dw = renderer.domElement.clientWidth || 1;
    const dh = renderer.domElement.clientHeight || 1;
    scene3?.updateMatrixWorld(true);
    const taken: { x0: number; x1: number; y0: number; y1: number }[] = [];
    const list = labelSprites
      .slice()
      .sort((a, b) => (a.userData.prio ?? 3) - (b.userData.prio ?? 3) || b.scale.x - a.scale.x);
    const mv = new THREE.Vector3();
    for (const sp of list) {
      mv.setFromMatrixPosition(sp.matrixWorld);
      const dist = mv.distanceTo(camera.position);
      const ndc = mv.clone().project(camera);
      if (ndc.z > 1) { sp.visible = false; continue; }
      const cx = (ndc.x * 0.5 + 0.5) * dw;
      const cy = (-ndc.y * 0.5 + 0.5) * dh;
      if (cx < -100 || cx > dw + 100 || cy < -60 || cy > dh + 60) { sp.visible = false; continue; }
      const wpp = (2 * dist * Math.tan((camera.fov * Math.PI) / 360)) / dh;
      const sw = sp.scale.x / wpp;
      const sh = sp.scale.y / wpp;
      const r = { x0: cx - sw / 2 - 3, x1: cx + sw / 2 + 3, y0: cy - sh / 2 - 2, y1: cy + sh / 2 + 2 };
      const hit = taken.some((t) => r.x0 < t.x1 && r.x1 > t.x0 && r.y0 < t.y1 && r.y1 > t.y0);
      sp.visible = !hit;
      if (!hit) taken.push(r);
    }
  };
  fitDistance();
  cullLabels();
  controls.addEventListener('end', cullLabels);
  // 一旦开始拖拽/缩放，弹窗锚点就失效了，直接收起，避免浮在空处
  controls.addEventListener('start', () => { activeHot.value = null; });

  /* 点位拾取：按下与抬起位移小于 6px 才算点击，避免与 OrbitControls 拖拽冲突 */
  const down = { x: 0, y: 0, t: 0 };
  const onDown = (e: PointerEvent) => {
    down.x = e.clientX;
    down.y = e.clientY;
    down.t = performance.now();
  };
  const onUp = (e: PointerEvent) => {
    if (!camera || !scene3) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved > 6 || performance.now() - down.t > 900 || e.button !== 0) return;
    if (!hotPicks.length) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    const ray = new THREE.Raycaster();
    ray.params.Points = { threshold: 4 };
    ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
    const hit = ray.intersectObjects(hotPicks.map((p) => p.obj), false)[0];
    const found = hit && hotPicks.find((p) => p.obj === hit.object);
    if (!found) {
      activeHot.value = null;
      return;
    }
    const lx = e.clientX - rect.left;
    hotAt.value = { x: lx, y: e.clientY - rect.top };
    hotFlip.value = lx > rect.width * 0.62;
    activeHot.value = activeHot.value?.title === found.data.title ? null : found.data;
  };
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onUp);
  pointerCleanup = () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointerup', onUp);
  };

  const resize = () => {
    if (!el || !renderer || !camera) return;
    const w = el.clientWidth || 1;
    const h = el.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fitDistance();
    cullLabels();
    // 首次真实尺寸定型后记下机位（初始 fit 时画布还是正方形，机位不准）
    if (!homeView.set && controls) {
      homeView.pos.copy(camera.position);
      homeView.target.copy(controls.target);
      homeView.set = true;
    }
  };
  resize();
  ro = new ResizeObserver(resize);
  ro.observe(el);

  const loop = () => {
    raf = requestAnimationFrame(loop);
    controls?.update();
    if (renderer && scene3 && camera) {
      // 标签恒定屏幕尺寸：按距离等比缩放
      const base = Math.max(W, H) * 2.05;
      for (const sp of labelSprites) {
        const bs = sp.userData.base as THREE.Vector3 | undefined;
        if (!bs) continue;
        const dist = camera.position.distanceTo(sp.position);
        const k = Math.min(2.2, Math.max(0.7, dist / base));
        sp.scale.set(bs.x * k, bs.y * k, 1);
      }
      renderer.render(scene3, camera);
    }
  };
  loop();
}

/** 复位到初始视角（拖拽/缩放之后一键回到成图机位） */
function resetView() {
  if (!camera || !controls) return;
  if (homeView.set) {
    camera.position.copy(homeView.pos);
    controls.target.copy(homeView.target);
  }
  controls.update();
  activeHot.value = null;
}

defineExpose({ resetView });

function rebuild() {
  teardown();
  init();
}

function teardown() {
  pointerCleanup?.();
  pointerCleanup = null;
  hotPicks = [];
  activeHot.value = null;
  homeView.set = false;
  cancelAnimationFrame(raf);
  ro?.disconnect();
  ro = null;
  controls?.dispose();
  controls = null;
  if (scene3) {
    disposeGroup(scene3);
    scene3 = null;
  }
  labelSprites = [];
  renderer?.dispose();
  if (renderer?.domElement?.parentElement) renderer.domElement.parentElement.removeChild(renderer.domElement);
  renderer = null;
  camera = null;
}

onMounted(init);
onBeforeUnmount(teardown);
watch(() => [props.industry, props.options?.industry], rebuild);
</script>

<template>
  <div ref="host" class="scene3d" :class="{ 'has-hot': activeHot }">
    <!-- 点位弹窗：三维里点热点锥标，弹出与 2D 版一致的实时画面 / 参数 / 处置 -->
    <div
      v-if="activeHot"
      class="hot-pop"
      :style="{ left: hotAt.x + 'px', top: hotAt.y + 'px' }"
      :class="{ 'is-left': hotFlip }"
      @click.stop
    >
      <div class="hp-head">
        <span class="hp-kind">{{ HOT_LABEL[activeHot.kind ?? 'station'] }}</span>
        <span class="hp-title">{{ activeHot.title }}</span>
        <button class="hp-close" type="button" @click="activeHot = null">×</button>
      </div>
      <div v-if="activeHot.channel" class="hp-video">
        <span class="hp-scan" />
        <span class="hp-live"><i />LIVE</span>
        <span class="hp-ch">{{ activeHot.channel }}</span>
        <span class="hp-play">▶</span>
        <span class="hp-res">1080P · HLS</span>
      </div>
      <div v-if="activeHot.rows?.length" class="hp-rows">
        <div v-for="(r, i) in activeHot.rows" :key="i" class="hp-row">
          <span class="hp-k">{{ r[0] }}</span>
          <span class="hp-v">{{ r[1] }}</span>
        </div>
      </div>
      <div v-if="activeHot.note" class="hp-note">{{ activeHot.note }}</div>
      <div class="hp-acts">
        <span class="hp-act">详情</span>
        <span class="hp-act">调阅回放</span>
        <span class="hp-act is-primary">派工单</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.scene3d {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(120% 90% at 50% 8%, rgba(26, 74, 118, 0.55), rgba(4, 14, 26, 0) 62%),
    linear-gradient(180deg, #04121f 0%, #020b14 100%);
  overflow: hidden;
}

/* 点位弹窗：跟随点击位置，靠近右边界时向左翻 */
.hot-pop {
  position: absolute; z-index: 40; width: 296px;
  transform: translate(14px, -50%);
  background: linear-gradient(180deg, rgba(10, 32, 52, 0.97), rgba(6, 20, 34, 0.97));
  border: 1px solid rgba(96, 186, 255, 0.42);
  border-radius: 4px;
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.6);
  pointer-events: auto;
}
.hot-pop.is-left { transform: translate(calc(-100% - 14px), -50%); }
.hp-head { display: flex; align-items: center; gap: 7px; padding: 8px 10px; border-bottom: 1px solid rgba(96, 186, 255, 0.22); }
.hp-kind { flex: none; padding: 1px 6px; font-size: 11px; color: #8fd6ff; border: 1px solid rgba(96, 186, 255, 0.5); border-radius: 2px; }
.hp-title { flex: 1; font-size: 13px; font-weight: 600; color: #eaf7ff; letter-spacing: 0.3px; }
.hp-close { flex: none; width: 16px; height: 16px; padding: 0; font-size: 13px; line-height: 14px; color: #8fb8d8; background: transparent; border: 0; cursor: pointer; }
.hp-close:hover { color: #fff; }
.hp-video { position: relative; height: 76px; margin: 9px 10px 0; background: linear-gradient(140deg, #07182a, #0d2b45); border: 1px solid rgba(96, 186, 255, 0.22); overflow: hidden; }
.hp-scan { position: absolute; left: 0; right: 0; height: 1px; background: linear-gradient(90deg, transparent, rgba(96, 200, 255, 0.8), transparent); animation: hp-scan 2.6s linear infinite; }
@keyframes hp-scan { from { top: 0; } to { top: 100%; } }
.hp-live { position: absolute; left: 7px; top: 6px; font-size: 10px; color: #7effc8; letter-spacing: 0.6px; }
.hp-live i { display: inline-block; width: 5px; height: 5px; margin-right: 3px; border-radius: 50%; background: #4dffa8; animation: hp-blink 1.4s infinite; }
@keyframes hp-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
.hp-ch { position: absolute; left: 7px; bottom: 6px; font-size: 10px; color: #9fc6e2; }
.hp-play { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); font-size: 20px; color: rgba(180, 220, 255, 0.72); }
.hp-res { position: absolute; right: 7px; bottom: 6px; font-size: 10px; color: #7fa9c8; }
.hp-rows { padding: 7px 10px 0; }
.hp-row { display: flex; justify-content: space-between; gap: 10px; padding: 4px 0; font-size: 12px; border-bottom: 1px dashed rgba(96, 186, 255, 0.14); }
.hp-k { color: #7fa9c8; }
.hp-v { color: #dceeff; }
.hp-note { margin: 8px 10px 0; padding: 6px 8px; font-size: 11px; line-height: 1.55; color: #a9cbe4; background: rgba(24, 70, 110, 0.3); border-left: 2px solid rgba(96, 186, 255, 0.5); }
.hp-acts { display: flex; justify-content: flex-end; gap: 7px; padding: 9px 10px 10px; }
.hp-act { padding: 4px 11px; font-size: 11px; color: #9fd0f0; border: 1px solid rgba(96, 186, 255, 0.35); border-radius: 2px; cursor: pointer; }
.hp-act:hover { color: #eaf6ff; border-color: rgba(96, 200, 255, 0.75); }
.hp-act.is-primary { color: #06182a; background: rgba(120, 210, 255, 0.85); border-color: rgba(120, 210, 255, 0.9); }
</style>