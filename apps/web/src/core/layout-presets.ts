/**
 * 布局预设：大屏通用骨架模板
 * 未在页面配置里提供 layoutSpec 时，渲染引擎按 page.layout 自动套用对应预设。
 *
 * 支持模板：
 *  - screen-main（经典大屏）：顶部头部 + 左右定宽全高 + 中间 GIS + 底部与中间对齐宽
 *  - screen-bottom（整页内容）：顶部头部 + 下方整块主体（全宽列表/大图表）
 *  - screen-drawer（抽屉菜单）：顶部头部 + 左侧 200px 抽屉菜单 + 主内容区
 */
import type { LayoutSpec } from '@ssai/core-schema';

/** 布局1 经典大屏（地图铺底）：GIS 地图铺满整屏，左右/底部模块半透明浮层叠加 + 阴影
 * 对齐真实大屏参考：地图是背景，左右/底部功能面板叠加其上。
 * 定位比例沿用 53:86:53（1920 基准下左右 27.6%、中间 44.8%）：
 *   center 铺满（anchor=full，z-index 0）；left/right 全高浮层（27.6%）；bottom 与中间对齐宽（44.8%）。
 * 浮层面板半透明深蓝毛玻璃 + 朝中间方向投影（左右下阴影强、中间地图区干净）。
 */
export const SCREEN_MAIN_PRESET: LayoutSpec = {
  canvas: { width: 1920, height: 1080, scaleMode: 'scale-fit' },
  grid: {
    columns: ['1fr'],
    rows: ['1fr'],
    gap: 0,
    padding: 0,
  },
  zones: {
    center: {
      col: 1,
      row: 1,
      position: 'overlay',
      overlay: { anchor: 'full' },
      style: { titlebar: false },
    },
    left: {
      col: 1,
      row: 1,
      position: 'overlay',
      overlay: { anchor: 'left', width: '27.6%' },
      stack: 'column',
      style: {
        titlebar: false,
        background: 'rgba(6,18,40,0.5)',
        border: '1px solid rgba(56,120,190,0.35)',
        borderRadius: 10,
        boxShadow: '14px 0 28px rgba(0,0,0,0.6), 0 10px 24px rgba(0,0,0,0.5), inset 0 0 28px rgba(57,214,246,0.06)',
      },
    },
    right: {
      col: 1,
      row: 1,
      position: 'overlay',
      overlay: { anchor: 'right', width: '27.6%' },
      stack: 'column',
      style: {
        titlebar: false,
        background: 'rgba(6,18,40,0.5)',
        border: '1px solid rgba(56,120,190,0.35)',
        borderRadius: 10,
        boxShadow: '-14px 0 28px rgba(0,0,0,0.6), 0 10px 24px rgba(0,0,0,0.5), inset 0 0 28px rgba(57,214,246,0.06)',
      },
    },
    bottom: {
      col: 1,
      row: 1,
      position: 'overlay',
      overlay: { anchor: 'bottom', width: '44.8%', left: '27.6%' },
      stack: 'row',
      style: {
        titlebar: false,
        background: 'rgba(6,18,40,0.5)',
        border: '1px solid rgba(56,120,190,0.35)',
        borderRadius: 10,
        boxShadow: '0 -14px 28px rgba(0,0,0,0.6), 0 8px 20px rgba(0,0,0,0.4), inset 0 0 28px rgba(57,214,246,0.06)',
      },
    },
  },
};

/** 布局2 整页内容：单列全宽主体（顶部头部 + 下方整块列表/大图表） */
export const SCREEN_BOTTOM_PRESET: LayoutSpec = {
  canvas: { width: 1920, height: 1080, scaleMode: 'scale-fit' },
  grid: {
    columns: ['1fr'],
    rows: ['1fr'],
    gap: 12,
    padding: 10,
  },
  zones: {
    main: { col: 1, row: 1, style: { titlebar: true } },
  },
};

/** 布局3 抽屉菜单：200px | 1fr（左侧抽屉菜单 + 主内容区） */
export const SCREEN_DRAWER_PRESET: LayoutSpec = {
  canvas: { width: 1920, height: 1080, scaleMode: 'scale-fit' },
  grid: {
    columns: ['200px', '1fr'],
    rows: ['1fr'],
    gap: 12,
    padding: 10,
  },
  zones: {
    drawer: { col: 1, row: 1, style: { titlebar: true } },
    main: { col: 2, row: 1, style: { titlebar: true } },
  },
};

/** 布局4 抽屉 + 地图铺底大屏：200px | 1fr（左侧 200px 抽屉菜单 + 右侧内嵌地图铺底大屏）
 * 抽屉固定 200px（不透明常规菜单）；右侧区域地图铺满 + 左右/底部浮层。
 * 右侧大屏定位按 53:86:53 比例：左右浮层 27.6%（530/1920）、底部与中间对齐（44.8% - 200px 抽屉偏移）。
 */
export const SCREEN_DRAWER_MAIN_PRESET: LayoutSpec = {
  canvas: { width: 1920, height: 1080, scaleMode: 'scale-fit' },
  grid: {
    columns: ['200px', '1fr'],
    rows: ['1fr'],
    gap: 0,
    padding: 0,
  },
  zones: {
    drawer: {
      col: 1,
      row: 1,
      style: {
        titlebar: true,
        background: 'rgba(8,26,56,0.92)',
        border: '1px solid rgba(56,120,190,0.32)',
      },
    },
    center: {
      col: 2,
      row: 1,
      position: 'overlay',
      overlay: { anchor: 'full', left: '200px' },
      style: { titlebar: false },
    },
    left: {
      col: 2,
      row: 1,
      position: 'overlay',
      overlay: { anchor: 'left', left: '200px', width: '27.6%' },
      stack: 'column',
      style: {
        titlebar: false,
        background: 'rgba(6,18,40,0.5)',
        border: '1px solid rgba(56,120,190,0.35)',
        borderRadius: 10,
        boxShadow: '14px 0 28px rgba(0,0,0,0.6), 0 10px 24px rgba(0,0,0,0.5), inset 0 0 28px rgba(57,214,246,0.06)',
      },
    },
    right: {
      col: 2,
      row: 1,
      position: 'overlay',
      overlay: { anchor: 'right', width: '27.6%' },
      stack: 'column',
      style: {
        titlebar: false,
        background: 'rgba(6,18,40,0.5)',
        border: '1px solid rgba(56,120,190,0.35)',
        borderRadius: 10,
        boxShadow: '-14px 0 28px rgba(0,0,0,0.6), 0 10px 24px rgba(0,0,0,0.5), inset 0 0 28px rgba(57,214,246,0.06)',
      },
    },
    bottom: {
      col: 2,
      row: 1,
      position: 'overlay',
      overlay: { anchor: 'bottom', left: 'calc(200px + 27.6%)', width: 'calc(44.8% - 200px)' },
      stack: 'row',
      style: {
        titlebar: false,
        background: 'rgba(6,18,40,0.5)',
        border: '1px solid rgba(56,120,190,0.35)',
        borderRadius: 10,
        boxShadow: '0 -14px 28px rgba(0,0,0,0.6), 0 8px 20px rgba(0,0,0,0.4), inset 0 0 28px rgba(57,214,246,0.06)',
      },
    },
  },
};

/** 布局5 地图铺底浮层（与经典大屏 screen-main 等价：地图铺满整屏 + 左右/底部浮层）。
 * 保留独立 key 供已验证页面使用；实现复用 SCREEN_MAIN_PRESET，修改会同步生效。
 */
export const SCREEN_MAP_OVERLAY_PRESET: LayoutSpec = SCREEN_MAIN_PRESET;

/** 布局模板注册表（page.layout 字段 → 预设） */
export const LAYOUT_PRESETS: Record<string, LayoutSpec> = {
  'screen-main': SCREEN_MAIN_PRESET,
  'screen-bottom': SCREEN_BOTTOM_PRESET,
  'screen-drawer': SCREEN_DRAWER_PRESET,
  'screen-drawer-main': SCREEN_DRAWER_MAIN_PRESET,
  'screen-map-overlay': SCREEN_MAP_OVERLAY_PRESET,
};

/** 布局模板元信息（对话窗选择器用） */
export const LAYOUT_OPTIONS: Array<{ key: string; label: string; desc: string }> = [
  { key: 'screen-main', label: '经典大屏', desc: 'GIS 地图铺满整屏，左右/底部模块浮层叠加（带阴影）' },
  { key: 'screen-bottom', label: '整页内容', desc: '顶部头部 + 下方整块列表/大图表' },
  { key: 'screen-drawer', label: '抽屉菜单', desc: '顶部头部 + 左侧 200px 菜单 + 主内容区' },
  { key: 'screen-drawer-main', label: '抽屉+大屏', desc: '左侧 200px 抽屉菜单 + 右侧地图铺底大屏（左右/底部浮层）' },
  { key: 'screen-map-overlay', label: '地图铺底', desc: 'GIS 地图铺满整屏，左右/底部模块浮在地图上（带阴影）' },
];

/** 由页面 layout（模板 key）与 layoutSpec（覆盖）得到最终生效的布局 */
export function resolveLayoutSpec(template?: string, spec?: Partial<LayoutSpec>): LayoutSpec {
  const preset = LAYOUT_PRESETS[template ?? 'screen-main'] ?? SCREEN_MAIN_PRESET;
  if (!spec) return preset;
  return {
    ...preset,
    ...spec,
    canvas: { ...preset.canvas, ...(spec.canvas ?? {}) },
    // 列/行宽与浮层锚定由预设锁定（地图铺底：center 铺满、左右 27.6%、底部与中间对齐），
    // 避免 AI 生成的 layoutSpec 覆盖标准布局；AI 只决定放什么模块、放哪个 zone。
    grid: {
      ...preset.grid,
      ...(spec.grid ?? {}),
      columns: preset.grid.columns,
      rows: preset.grid.rows,
    },
    zones: { ...preset.zones, ...(spec.zones ?? {}) },
  };
}

/** 网格模板数组 → CSS 模板字符串 */
export function toGridTemplate(units: Array<string | number>): string {
  return units.map((u) => (typeof u === 'number' ? `${u}px` : u)).join(' ');
}

/** zone 规格 → CSS grid-area（rowStart / colStart / rowEnd / colEnd） */
export function zoneToGridArea(z: { row: number; col: number; rowSpan?: number; colSpan?: number }): string {
  const r = z.row;
  const c = z.col;
  const re = r + (z.rowSpan ?? 1);
  const ce = c + (z.colSpan ?? 1);
  return `${r} / ${c} / ${re} / ${ce}`;
}
