/**
 * 三维 GIS 适配器（Three.js 按需加载）
 *
 * 只有页面显式要 3D（options.adapter='3d' 或场景选型命中 S1）时才加载这个模块，
 * 二维页面一行 three 代码都不会进首屏包。WebGL 不可用时由 index.ts 直接回落 2D。
 *
 * 画的是"专题三维"：底面网格 + 面挤出体块 + 测点光柱 + 轨迹光带，
 * 不追求真实地形；有 glTF/3DTiles 资产时替换 loadAssets 即可，接口不变。
 */
import type { GisAdapter, GisPoint, GisPolygon, GisState, GisTrack } from './types';
import { STATUS_COLOR } from './types';

export async function createGis3D(): Promise<GisAdapter> {
  const THREE = await import('three');
  const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');

  let host: HTMLElement | null = null;
  let renderer: InstanceType<typeof THREE.WebGLRenderer> | null = null;
  let scene: InstanceType<typeof THREE.Scene> | null = null;
  let camera: InstanceType<typeof THREE.PerspectiveCamera> | null = null;
  let controls: InstanceType<typeof OrbitControls> | null = null;
  let raf = 0;
  let state: GisState = { layers: [], points: [] };
  let content: InstanceType<typeof THREE.Group> | null = null;
  let picker: ((p: GisPoint) => void) | undefined;
  const disposables: Array<() => void> = [];

  const colorOf = (s?: keyof typeof STATUS_COLOR) => new THREE.Color(STATUS_COLOR[s ?? 'idle']);

  function polygonShape(p: GisPolygon) {
    const shape = new THREE.Shape();
    p.points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
    return shape;
  }

  function rebuild(next: GisState) {
    if (!scene) return;
    if (content) {
      scene.remove(content);
      content.traverse((o) => {
        const mesh = o as InstanceType<typeof THREE.Mesh>;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as InstanceType<typeof THREE.Material> | InstanceType<typeof THREE.Material>[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      content = null;
    }
    const group = new THREE.Group();
    const [w, h] = next.viewBox ?? [1000, 620];

    // 底面：把 SVG 坐标 (0,0) 左上翻到三维 (x, z)，y 轴向上
    const planeGeo = new THREE.PlaneGeometry(w, h, 1, 1);
    planeGeo.rotateX(-Math.PI / 2);
    const planeMat = new THREE.MeshBasicMaterial({ color: 0x0d1c33, transparent: true, opacity: 0.9 });
    const plane = new THREE.Mesh(planeGeo, planeMat);
    plane.position.set(w / 2, 0, -h / 2);
    group.add(plane);

    const grid = new THREE.GridHelper(Math.max(w, h), 24, 0x2f7bd6, 0x143a66);
    (grid.material as InstanceType<typeof THREE.Material>).transparent = true;
    (grid.material as InstanceType<typeof THREE.Material>).opacity = 0.35;
    grid.position.set(w / 2, 0.4, -h / 2);
    group.add(grid);

    for (const layer of next.layers) {
      if (layer.kind === 'tile' || layer.kind === 'raster') continue;
      for (const poly of layer.polygons ?? []) {
        const depth = poly.height ?? 18;
        const geo = new THREE.ExtrudeGeometry(polygonShape(poly), { depth, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const tone = poly.tone ?? 'neutral';
        const base = tone === 'warn' ? 0xffb020 : tone === 'alarm' ? 0xff5a6e : tone === 'ok' ? 0x2ee5a0 : 0x3ad6f6;
        const mat = new THREE.MeshStandardMaterial({ color: base, transparent: true, opacity: 0.16, metalness: 0.2, roughness: 0.7, emissive: base, emissiveIntensity: 0.12 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, 0, 0);
        group.add(mesh);
        const edges = new THREE.EdgesGeometry(geo);
        const line = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: base, transparent: true, opacity: 0.65 }));
        group.add(line);
      }
      for (const l of layer.lines ?? []) {
        const curve = new THREE.CatmullRomCurve3(l.points.map(([x, y]) => new THREE.Vector3(x, 1.5, -y)));
        const tube = new THREE.TubeGeometry(curve, Math.max(16, l.points.length * 4), l.tone === 'flow' ? 1.6 : 0.9, 6, false);
        const mesh = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: l.tone === 'flow' ? 0x39d6f6 : 0x5a8fd0, transparent: true, opacity: 0.75 }));
        group.add(mesh);
      }
    }

    for (const track of next.tracks ?? []) {
      const curve = new THREE.CatmullRomCurve3(track.points.map((p) => new THREE.Vector3(p.x, 2, -p.y)));
      const tube = new THREE.TubeGeometry(curve, Math.max(24, track.points.length * 5), 2.2, 8, false);
      const mesh = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: new THREE.Color(track.color ?? '#39D6F6'), transparent: true, opacity: 0.55 }));
      group.add(mesh);
      if (track.progress !== undefined) {
        const pos = curve.getPointAt(Math.max(0, Math.min(1, track.progress)));
        const marker = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 12), new THREE.MeshBasicMaterial({ color: 0x39d6f6 }));
        marker.position.copy(pos);
        const glow = new THREE.Mesh(new THREE.SphereGeometry(11, 16, 12), new THREE.MeshBasicMaterial({ color: 0x39d6f6, transparent: true, opacity: 0.18 }));
        glow.position.copy(pos);
        group.add(marker, glow);
      }
    }

    for (const p of next.points) addPointPillar(group, p);
    content = group;
    scene.add(group);
  }

  function addPointPillar(group: InstanceType<typeof THREE.Group>, p: GisPoint) {
    const color = colorOf(p.status);
    const height = p.status === 'alarm' ? 42 : p.status === 'warn' ? 30 : 22;
    const geo = new THREE.CylinderGeometry(2.2, 2.2, height, 8, 1, true);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55 });
    const pillar = new THREE.Mesh(geo, mat);
    pillar.position.set(p.x, height / 2, -p.y);
    pillar.userData = { pointId: p.id };
    group.add(pillar);
    const ring = new THREE.RingGeometry(4, 9, 24);
    ring.rotateX(-Math.PI / 2);
    const rim = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
    rim.position.set(p.x, 0.6, -p.y);
    rim.userData = { pointId: p.id };
    group.add(rim);
    if (p.label) {
      // 三维里不做文字贴图（要 canvas 纹理），标签交给悬浮面板展示
      void p.label;
    }
  }

  function resize() {
    if (!host || !renderer || !camera) return;
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function tick() {
    raf = requestAnimationFrame(tick);
    controls?.update();
    if (renderer && scene && camera) renderer.render(scene, camera);
  }

  return {
    kind: '3d',
    mount(hostEl) {
      host = hostEl;
      host.innerHTML = '';
      const w = host.clientWidth || 640;
      const h = host.clientHeight || 360;
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(w, h);
      renderer.setClearColor(0x081426, 1);
      host.appendChild(renderer.domElement);
      scene = new THREE.Scene();
      scene.fog = new THREE.Fog(0x081426, 900, 2200);
      camera = new THREE.PerspectiveCamera(50, w / h, 1, 5000);
      camera.position.set(w * 0.55, h * 0.7, h * 0.9);
      controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(w / 2, 0, -h / 2);
      controls.enableDamping = true;
      controls.autoRotate = true;
      controls.autoRotateSpeed = 0.35;
      scene.add(new THREE.HemisphereLight(0xbfe4ff, 0x0a1424, 0.9));
      const dir = new THREE.DirectionalLight(0x86c5ff, 1.1);
      dir.position.set(1, 2, 1);
      scene.add(dir);

      const onResize = () => resize();
      window.addEventListener('resize', onResize);
      disposables.push(() => window.removeEventListener('resize', onResize));
      rebuild(state);
      tick();
    },
    setState(next) {
      state = next;
      if (scene) rebuild(next);
    },
    onPick(cb) {
      picker = cb;
      if (!renderer) return;
      const raycaster = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      const onClick = (ev: MouseEvent) => {
        if (!camera || !scene || !content) return;
        const rect = renderer!.domElement.getBoundingClientRect();
        ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObjects(content.children, true);
        const hit = hits.find((h) => (h.object as { userData?: { pointId?: string } }).userData?.pointId);
        const id = (hit?.object as { userData?: { pointId?: string } } | undefined)?.userData?.pointId;
        const p = state.points.find((x) => x.id === id);
        if (p) picker?.(p);
      };
      renderer.domElement.addEventListener('click', onClick);
      disposables.push(() => renderer?.domElement.removeEventListener('click', onClick));
    },
    destroy() {
      cancelAnimationFrame(raf);
      disposables.forEach((fn) => fn());
      disposables.length = 0;
      controls?.dispose();
      if (content && scene) {
        scene.remove(content);
        content.traverse((o) => {
          const mesh = o as InstanceType<typeof THREE.Mesh>;
          mesh.geometry?.dispose();
        });
      }
      renderer?.dispose();
      if (host) host.innerHTML = '';
      host = null;
      renderer = null;
      scene = null;
      camera = null;
      controls = null;
      content = null;
    },
  };
}
