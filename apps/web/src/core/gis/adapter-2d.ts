/**
 * 二维 GIS 适配器（SVG，零依赖）
 *
 * 为什么不用 Leaflet/OpenLayers/Mapbox：这三者都要外网瓦片或大体积 SDK，
 * 私有化交付现场经常无外网。这里画的是"专题图"——底图网格 + 面 + 线 + 测点 + 轨迹，
 * 坐标系由调用方给 viewBox 决定，不绑定经纬度。真需要地理投影时，再挂一个
 * 瓦片适配器换掉 renderBase 即可（接口不变）。
 */
import type { GisAdapter, GisLayer, GisPoint, GisPolygon, GisState, GisTrack } from './types';
import { STATUS_COLOR } from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

const TONE_FILL: Record<string, string> = {
  ok: 'rgba(46, 229, 160, 0.10)',
  warn: 'rgba(255, 176, 32, 0.12)',
  alarm: 'rgba(255, 90, 110, 0.12)',
  info: 'rgba(58, 214, 246, 0.10)',
  neutral: 'rgba(120, 160, 220, 0.08)',
};
const TONE_STROKE: Record<string, string> = {
  ok: 'rgba(46, 229, 160, 0.55)',
  warn: 'rgba(255, 176, 32, 0.6)',
  alarm: 'rgba(255, 90, 110, 0.6)',
  info: 'rgba(58, 214, 246, 0.5)',
  neutral: 'rgba(140, 180, 230, 0.35)',
};

export function createGis2D(): GisAdapter {
  let host: HTMLElement | null = null;
  let svg: SVGSVGElement | null = null;
  let layersG: SVGGElement | null = null;
  let state: GisState = { layers: [], points: [] };
  let picker: ((p: GisPoint) => void) | undefined;

  function build() {
    if (!host) return;
    host.innerHTML = '';
    const [w, h] = state.viewBox ?? [1000, 620];
    svg = el('svg', { width: '100%', height: '100%', viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'none', class: 'gis-svg' });
    layersG = el('g');
    svg.appendChild(layersG);
    host.appendChild(svg);
    paint();
  }

  function paintBase(g: SVGGElement, w: number, h: number, layer: GisLayer) {
    const opacity = layer.opacity ?? 1;
    // 底图网格：16 列 10 行细线，工业大屏的"电子地图"观感，不依赖任何瓦片源
    const grid = el('g', { opacity: opacity * 0.5 });
    for (let i = 1; i < 16; i++) {
      grid.appendChild(el('line', { x1: (w / 16) * i, y1: 0, x2: (w / 16) * i, y2: h, stroke: 'rgba(90,140,210,0.16)', 'stroke-width': 1 }));
    }
    for (let j = 1; j < 10; j++) {
      grid.appendChild(el('line', { x1: 0, y1: (h / 10) * j, x2: w, y2: (h / 10) * j, stroke: 'rgba(90,140,210,0.16)', 'stroke-width': 1 }));
    }
    // 主刻度：左上/底部各一条亮线，像真实 GIS 的坐标轴
    grid.appendChild(el('line', { x1: 0, y1: h - 26, x2: w, y2: h - 26, stroke: 'rgba(120,180,240,0.28)', 'stroke-width': 1 }));
    grid.appendChild(el('line', { x1: 34, y1: 0, x2: 34, y2: h, stroke: 'rgba(120,180,240,0.22)', 'stroke-width': 1 }));
    g.appendChild(grid);
  }

  function paintPolygon(g: SVGGElement, p: GisPolygon) {
    const d = p.points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ') + ' Z';
    const tone = p.tone ?? 'neutral';
    g.appendChild(el('path', { d, fill: TONE_FILL[tone], stroke: TONE_STROKE[tone], 'stroke-width': 1.4, 'stroke-linejoin': 'round' }));
    if (p.label) {
      const cx = p.points.reduce((a, [x]) => a + x, 0) / p.points.length;
      const cy = p.points.reduce((a, [, y]) => a + y, 0) / p.points.length;
      const t = el('text', { x: cx, y: cy, fill: 'rgba(190,220,250,0.8)', 'font-size': 11, 'text-anchor': 'middle', 'letter-spacing': 1 });
      t.textContent = p.label;
      g.appendChild(t);
    }
  }

  function paintLine(g: SVGGElement, l: NonNullable<GisLayer['lines']>[number]) {
    const d = l.points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' ');
    const stroke = l.tone === 'flow' ? '#39D6F6' : l.tone === 'road' ? 'rgba(150,180,220,0.45)' : 'rgba(90,150,220,0.6)';
    g.appendChild(el('path', { d, fill: 'none', stroke, 'stroke-width': l.tone === 'flow' ? 2.2 : 1.4, 'stroke-dasharray': l.tone === 'dashed' ? '8 6' : '' , 'stroke-linecap': 'round' }));
    if (l.label) {
      const [x, y] = l.points[Math.floor(l.points.length / 2)] ?? [0, 0];
      const t = el('text', { x, y: y - 6, fill: 'rgba(170,205,245,0.75)', 'font-size': 10, 'text-anchor': 'middle' });
      t.textContent = l.label;
      g.appendChild(t);
    }
  }

  function paintTrack(g: SVGGElement, t: GisTrack) {
    const color = t.color ?? '#39D6F6';
    const pts = t.points;
    if (pts.length < 2) return;
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
    // 轨迹底色描边 + 主线，两遍画法做出"路径光带"
    g.appendChild(el('path', { d, fill: 'none', stroke: color, 'stroke-width': 7, 'stroke-opacity': 0.16, 'stroke-linejoin': 'round' }));
    g.appendChild(el('path', { d, fill: 'none', stroke: color, 'stroke-width': 2, 'stroke-opacity': 0.9, 'stroke-linejoin': 'round' }));

    if (t.progress !== undefined) {
      // 回放：已走过的部分高亮 + 当前位置光点 + 朝向
      const idx = Math.max(0, Math.min(pts.length - 1, (pts.length - 1) * t.progress));
      const i0 = Math.floor(idx);
      const i1 = Math.min(pts.length - 1, i0 + 1);
      const f = idx - i0;
      const cx = pts[i0].x + (pts[i1].x - pts[i0].x) * f;
      const cy = pts[i0].y + (pts[i1].y - pts[i0].y) * f;
      const passed = pts.slice(0, i0 + 1).map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ') + ` L${cx} ${cy}`;
      g.appendChild(el('path', { d: passed, fill: 'none', stroke: color, 'stroke-width': 2.6, 'stroke-opacity': 1, 'stroke-linejoin': 'round' }));

      const halo = el('circle', { cx, cy, r: 13, fill: color, 'fill-opacity': 0.16 });
      const dot = el('circle', { cx, cy, r: 5.4, fill: STATUS_COLOR[t.status ?? 'idle'], 'fill-opacity': 1, stroke: '#0B1524', 'stroke-width': 1 });
      g.appendChild(halo);
      g.appendChild(dot);
      if (t.name) {
        const label = el('text', { x: cx + 14, y: cy - 8, fill: 'rgba(215,235,255,0.9)', 'font-size': 10.5, 'letter-spacing': 0.5 });
        label.textContent = t.name;
        g.appendChild(label);
      }
    }
  }

  function paintPoint(g: SVGGElement, p: GisPoint) {
    const color = STATUS_COLOR[p.status ?? 'idle'];
    const halo = el('circle', { cx: p.x, cy: p.y, r: 10, fill: color, 'fill-opacity': 0.13 });
    const core = el('circle', { cx: p.x, cy: p.y, r: 3.6, fill: color, 'fill-opacity': 0.95 });
    const dot = el('g', { 'data-point': p.id, style: 'cursor:pointer' });
    dot.appendChild(halo);
    dot.appendChild(core);
    if (p.label) {
      const t = el('text', { x: p.x + 10, y: p.y + 4, fill: 'rgba(205,228,252,0.85)', 'font-size': 10 });
      t.textContent = p.label;
      dot.appendChild(t);
    }
    if (p.value) {
      const t = el('text', { x: p.x + 10, y: p.y + 17, fill: 'rgba(150,185,225,0.7)', 'font-size': 9 });
      t.textContent = p.value;
      dot.appendChild(t);
    }
    dot.addEventListener('click', () => picker?.(p));
    g.appendChild(dot);
  }

  /** 通用图面骨架：四角 HUD 括号 + 指北针 + 比例尺，与业务数据无关 */
  function paintChrome(g: SVGGElement, w: number, h: number) {
    const edge = 'rgba(90,150,220,0.45)';
    const corner = 16;
    for (const [cx, cy, sx, sy] of [
      [10, 10, 1, 1],
      [w - 10, 10, -1, 1],
      [10, h - 10, 1, -1],
      [w - 10, h - 10, -1, -1],
    ]) {
      g.appendChild(el('path', { d: `M${cx} ${cy + sy * corner} L${cx} ${cy} L${cx + sx * corner} ${cy}`, fill: 'none', stroke: edge, 'stroke-width': 1.2 }));
    }
    // 指北针
    const cx = w - 46;
    const cy = 54;
    const compass = el('g', { opacity: 0.75 });
    compass.appendChild(el('circle', { cx, cy, r: 16, fill: 'none', stroke: 'rgba(90,150,220,0.35)', 'stroke-width': 1 }));
    compass.appendChild(el('path', { d: `M${cx} ${cy - 12} L${cx + 4} ${cy + 3} L${cx} ${cy} L${cx - 4} ${cy + 3} Z`, fill: 'rgba(120,190,245,0.85)' }));
    const n = el('text', { x: cx, y: cy - 17, fill: 'rgba(160,205,245,0.85)', 'font-size': 9, 'text-anchor': 'middle', 'letter-spacing': 1 });
    n.textContent = 'N';
    compass.appendChild(n);
    g.appendChild(compass);
    // 比例尺
    const sx = 42;
    const sy = h - 34;
    const seg = 40;
    const scale = el('g', { opacity: 0.7 });
    scale.appendChild(el('line', { x1: sx, y1: sy, x2: sx + seg * 3, y2: sy, stroke: 'rgba(150,195,240,0.6)', 'stroke-width': 1 }));
    for (let i = 0; i <= 3; i++) {
      scale.appendChild(el('line', { x1: sx + seg * i, y1: sy - 3, x2: sx + seg * i, y2: sy + 3, stroke: 'rgba(150,195,240,0.6)', 'stroke-width': 1 }));
    }
    const label = el('text', { x: sx, y: sy - 7, fill: 'rgba(150,190,230,0.65)', 'font-size': 9 });
    label.textContent = '0        200        400m';
    scale.appendChild(label);
    g.appendChild(scale);
  }

  function paint() {
    if (!svg || !layersG) return;
    const [w, h] = state.viewBox ?? [1000, 620];
    layersG.innerHTML = '';

    for (const layer of state.layers) {
      if (layer.visible === false) continue;
      const g = el('g', { opacity: layer.opacity ?? 1 });
      if (layer.kind === 'tile' || layer.kind === 'raster') paintBase(g, w, h, layer);
      (layer.polygons ?? []).forEach((p) => paintPolygon(g, p));
      (layer.lines ?? []).forEach((l) => paintLine(g, l));
      layersG.appendChild(g);
    }

    for (const t of state.tracks ?? []) paintTrack(layersG, t);
    for (const p of state.points) paintPoint(layersG, p);
    paintChrome(layersG, w, h);

    if (state.legend?.length) {
      const g = el('g', { transform: `translate(${w - 130}, ${h - 108})` });
      const box = el('rect', { x: 0, y: 0, width: 118, height: 92, fill: 'rgba(10,22,40,0.72)', stroke: 'rgba(90,140,210,0.35)', 'stroke-width': 1 });
      g.appendChild(box);
      state.legend.forEach((item, i) => {
        const y = 18 + i * 17;
        g.appendChild(el('circle', { cx: 12, cy: y, r: 3.4, fill: STATUS_COLOR[item.status] }));
        const t = el('text', { x: 24, y: y + 4, fill: 'rgba(200,225,250,0.85)', 'font-size': 10 });
        t.textContent = item.label;
        g.appendChild(t);
      });
      layersG.appendChild(g);
    }

    if (state.caption) {
      const t = el('text', { x: 42, y: 22, fill: 'rgba(160,200,240,0.8)', 'font-size': 11, 'letter-spacing': 1.2 });
      t.textContent = state.caption;
      layersG.appendChild(t);
    }
    if (state.hint) {
      const t = el('text', { x: w - 14, y: 22, fill: 'rgba(150,190,230,0.7)', 'font-size': 10, 'text-anchor': 'end' });
      t.textContent = state.hint;
      layersG.appendChild(t);
    }
  }

  return {
    kind: '2d',
    mount(hostEl) {
      host = hostEl;
      build();
    },
    setState(next) {
      state = next;
      if (!svg) build();
      else {
        const [w, h] = next.viewBox ?? [1000, 620];
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        paint();
      }
    },
    onPick(cb) {
      picker = cb;
    },
    destroy() {
      if (host) host.innerHTML = '';
      host = null;
      svg = null;
      layersG = null;
    },
  };
}
