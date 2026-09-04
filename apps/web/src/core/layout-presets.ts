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

/** 布局1 经典大屏：530px | 1fr | 530px × 1fr | 240px
 * 容器型 zones：左右侧是整列容器（stack=column，面板数量 2~4 不定，纵向自动堆叠），
 * 中间 GIS 只占上方一行（center），底部容器与中间同列对齐宽（stack=row，最多 2 个并排）。
 * 左右列采用 fr 响应式比例（53:86:53 ≈ 530/860/530 于 1920 基准）：容器变化 / 抽屉占位时
 * 左右与中间等比缩放，整体自适应；面板高度按需分配（region.options.height 指定，未指定均分）。
 */
export const SCREEN_MAIN_PRESET: LayoutSpec = {
  canvas: { width: 1920, height: 1080, scaleMode: 'scale-fit' },
  grid: {
    columns: ['53fr', '86fr', '53fr'],
    rows: ['1fr', '240px'],
    gap: 12,
    padding: 10,
  },
  zones: {
    left: { col: 1, row: 1, rowSpan: 2, stack: 'column', style: { titlebar: false } },
    center: { col: 2, row: 1, style: { titlebar: false } },
    right: { col: 3, row: 1, rowSpan: 2, stack: 'column', style: { titlebar: false } },
    bottom: { col: 2, row: 2, stack: 'row', style: { titlebar: false } },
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

/** 布局4 抽屉 + 经典大屏：200px | 53fr | 86fr | 53fr × 1fr | 240px
 * 左侧 200px 抽屉菜单，右侧内嵌经典大屏（左右响应式 + 中间 GIS + 底部与中间对齐宽）。
 * 抽屉固定 200px，右侧大屏按 53:86:53 分配剩余空间，整体自适应。
 */
export const SCREEN_DRAWER_MAIN_PRESET: LayoutSpec = {
  canvas: { width: 1920, height: 1080, scaleMode: 'scale-fit' },
  grid: {
    columns: ['200px', '53fr', '86fr', '53fr'],
    rows: ['1fr', '240px'],
    gap: 12,
    padding: 10,
  },
  zones: {
    drawer: { col: 1, row: 1, rowSpan: 2, style: { titlebar: true } },
    left: { col: 2, row: 1, rowSpan: 2, stack: 'column', style: { titlebar: false } },
    center: { col: 3, row: 1, style: { titlebar: false } },
    right: { col: 4, row: 1, rowSpan: 2, stack: 'column', style: { titlebar: false } },
    bottom: { col: 3, row: 2, stack: 'row', style: { titlebar: false } },
  },
};

/** 布局5 地图铺底浮层：中间 GIS 地图铺满整屏，左右/底部模块浮在地图之上（带阴影半透明）
 * 对应真实大屏参考：地图是背景，左右/底部功能面板叠加其上。
 * 定位比例沿用 53:86:53（1920 基准下左右 27.6%、中间 44.8%）：
 *   center 铺满（anchor=full，z-index 0）；left/right 全高浮层（27.6%）；bottom 与中间对齐宽（44.8%）。
 * 浮层面板统一半透明深蓝 + 边框 + 阴影（科技蓝主题），地图透过缝隙可见。
 */
export const SCREEN_MAP_OVERLAY_PRESET: LayoutSpec = {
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
        border: '1px solid rgba(56,120,190,0.32)',
        borderRadius: 10,
        boxShadow: '0 10px 32px rgba(0,0,0,0.6), inset 0 0 28px rgba(57,214,246,0.06)',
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
        border: '1px solid rgba(56,120,190,0.32)',
        borderRadius: 10,
        boxShadow: '0 10px 32px rgba(0,0,0,0.6), inset 0 0 28px rgba(57,214,246,0.06)',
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
        border: '1px solid rgba(56,120,190,0.32)',
        borderRadius: 10,
        boxShadow: '0 10px 32px rgba(0,0,0,0.6), inset 0 0 28px rgba(57,214,246,0.06)',
      },
    },
  },
};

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
  { key: 'screen-main', label: '经典大屏', desc: '左右定宽全高 + 中间 GIS + 底部对齐中间' },
  { key: 'screen-bottom', label: '整页内容', desc: '顶部头部 + 下方整块列表/大图表' },
  { key: 'screen-drawer', label: '抽屉菜单', desc: '顶部头部 + 左侧 200px 菜单 + 主内容区' },
  { key: 'screen-drawer-main', label: '抽屉+大屏', desc: '左侧 200px 抽屉菜单 + 右侧经典大屏（左右/中间 GIS/底部）' },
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
    // 列/行宽由预设锁定（经典大屏左右定宽 530、抽屉 200|530|1fr|530 等），
    // 避免 AI 生成的 layoutSpec.grid.columns 覆盖标准布局；AI 只决定放什么模块、放哪个 zone。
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
