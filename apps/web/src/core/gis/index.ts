/**
 * GIS 适配层入口：二维默认、三维按需加载、WebGL 不可用自动回落。
 * 页面配置里只写 `adapter: '2d' | '3d' | 'auto'`，不 import 任何具体实现。
 */
import type { GisAdapter } from './types';
import { createGis2D } from './adapter-2d';
import { isWebGLUsable } from '@/core/webgl';

export type GisAdapterKind = '2d' | '3d' | 'auto';

export interface CreateOptions {
  /** 渲染器实际给了哪一种，用于页面提示"已降级为二维" */
  onKind?: (kind: '2d' | '3d', fallback: boolean) => void;
}

export async function createGisAdapter(kind: GisAdapterKind, opts: CreateOptions = {}): Promise<GisAdapter> {
  if (kind === '2d') {
    opts.onKind?.('2d', false);
    return createGis2D();
  }
  if (kind === 'auto' && typeof window === 'undefined') {
    return createGis2D();
  }
  if (!isWebGLUsable()) {
    opts.onKind?.('2d', true);
    return createGis2D();
  }
  try {
    const { createGis3D } = await import('./adapter-3d');
    const adapter = await createGis3D();
    opts.onKind?.('3d', false);
    return adapter;
  } catch (e) {
    console.warn('[gis] 三维适配器加载失败，回落二维', e);
    opts.onKind?.('2d', true);
    return createGis2D();
  }
}

export { createGis2D } from './adapter-2d';
export * from './types';
