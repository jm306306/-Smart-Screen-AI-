/**
 * 布局预设：大屏通用骨架（screen-main）的默认区域占位与模板
 * 左右功能模块 + 中间 GIS + 底部模块。
 * 未在页面配置里提供 layoutSpec 时，渲染引擎自动套用本预设。
 */
import type { LayoutSpec } from '@ssai/core-schema';

/** screen-main 预设：340px | 1fr | 340px × 1fr | 240px */
export const SCREEN_MAIN_PRESET: LayoutSpec = {
  canvas: { width: 1920, height: 1080, scaleMode: 'scale-fit' },
  grid: {
    columns: ['340px', '1fr', '340px'],
    rows: ['1fr', '240px'],
    gap: 12,
    padding: 10,
  },
  zones: {
    'left-top': { col: 1, row: 1, style: { titlebar: true } },
    'left-bottom': { col: 1, row: 2, style: { titlebar: true } },
    center: { col: 2, row: 1, rowSpan: 2, style: { titlebar: false } },
    'right-top': { col: 3, row: 1, style: { titlebar: true } },
    'right-bottom': { col: 3, row: 2, style: { titlebar: true } },
    bottom: { col: 2, row: 2, style: { titlebar: true } },
  },
};

/** 由页面 layoutSpec 合并预设得到最终生效的布局 */
export function resolveLayoutSpec(spec?: Partial<LayoutSpec>): LayoutSpec {
  if (!spec) return SCREEN_MAIN_PRESET;
  return {
    ...SCREEN_MAIN_PRESET,
    ...spec,
    canvas: { ...SCREEN_MAIN_PRESET.canvas, ...(spec.canvas ?? {}) },
    grid: { ...SCREEN_MAIN_PRESET.grid, ...(spec.grid ?? {}) },
    zones: { ...SCREEN_MAIN_PRESET.zones, ...(spec.zones ?? {}) },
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
