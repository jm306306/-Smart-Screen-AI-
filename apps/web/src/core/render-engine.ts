import type { Component, CSSProperties } from 'vue';
import type { PageConfig, Module, ZoneSpec } from '@ssai/core-schema';
import { registry } from './component-registry';
import { createSource, type DataSource } from './data-bridge';
import { resolveLayoutSpec, toGridTemplate, zoneToGridArea, LAYOUT_PRESETS } from './layout-presets';
import { isWebGLUsable, THREE_D_COMPONENTS, FALLBACK_2D_COMPONENT } from './webgl';

/** 未知组件兜底渲染器：AI 偶尔生成未注册组件名，绝不白屏，改为通用文本面板展示模块名与原始配置 */
const FALLBACK_COMPONENT = 'FreeText';

export interface ResolvedModule {
  module: Module;
  component: Component;
  title: string;
  /** 模块标题图标（iconify 名） */
  icon?: string;
  options: Record<string, unknown>;
  source: DataSource | null;
  /** 该模块所在区域的计算样式（grid 占位 + 外壳样式） */
  zoneStyle: CSSProperties;
  zoneSpec: ZoneSpec | undefined;
  /** 容器分组（left/right/bottom/center/main/drawer）：同一组模块在同一容器内堆叠 */
  group: string;
  /** 容器堆叠方向：column 纵向 / row 横向 */
  stack?: 'column' | 'row';
}

export interface ResolvedLayout {
  /** 画布容器样式（grid 模板） */
  containerStyle: CSSProperties;
  /** 画布缩放样式 */
  canvasStyle: CSSProperties;
  /** 画布规格（宽高与缩放模式 scale-fit/cover/stretch），由 layoutSpec.canvas 透传 */
  canvas?: { width?: number; height?: number; scaleMode?: string };
}

/** region.zone → 容器分组：兼容旧 zone 名（left-top/left-bottom 等归入 left/right/bottom） */
export function zoneGroup(zone?: string): string {
  const z = zone ?? 'main';
  if (z === 'center' || z === 'main' || z === 'drawer') return z;
  if (z.startsWith('left')) return 'left';
  if (z.startsWith('right')) return 'right';
  if (z.startsWith('bottom')) return 'bottom';
  return z;
}

/** 自由定位 bounds（百分比 0-100，低代码拖拽微调产出） */
export interface FreeBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 提取模块的自由定位 bounds（options.bounds 百分比） */
export function getFreeBounds(module: Module): FreeBounds | undefined {
  const b = (module.options as { bounds?: FreeBounds } | undefined)?.bounds;
  if (!b || !(b.w > 0) || !(b.h > 0)) return undefined;
  return b;
}

/**
 * 渲染引擎：解析页面配置 → 每个区域一个「组件 + 数据源 + 布局样式」描述
 * 大屏页据此渲染组件树；组件间通过 Pinia 与 mitt 联动。
 *
 * 布局：由页面 layoutSpec（或 screen-main 预设）决定各 zone 的
 * 宽度/高度/网格占位/外壳样式，配置即布局。
 */
export class RenderEngine {
  resolveLayout(page: PageConfig): ResolvedLayout {
    const spec = resolveLayoutSpec(page.layout, page.layoutSpec);
    const gap = spec.grid.gap;
    const padding = spec.grid.padding;
    const zones = spec.zones ?? {};
    // 任一 zone 为 overlay 浮层（地图铺底模式）时，容器需 relative 定位承载浮层
    const hasOverlay = Object.values(zones).some((z) => z.position === 'overlay');
    return {
      containerStyle: {
        display: 'grid',
        gridTemplateColumns: toGridTemplate(spec.grid.columns),
        gridTemplateRows: toGridTemplate(spec.grid.rows),
        gap: `${gap}px`,
        padding: `${padding}px`,
        flex: 1,
        minHeight: 0,
        boxSizing: 'border-box',
        // overlay 模式：容器作为浮层定位参照
        ...(hasOverlay ? { position: 'relative' } : {}),
      },
      canvasStyle: {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      },
      canvas: spec.canvas,
    };
  }

  resolve(page: PageConfig): ResolvedModule[] {
    const spec = resolveLayoutSpec(page.layout, page.layoutSpec);
    // 无 WebGL（无 GPU 容器/无头浏览器/老旧终端）时，三维场景整块降级为二维组态，
    // 否则只会被 ErrorBoundary 隔离成"模块渲染异常"，中区直接开天窗
    const webglOk = isWebGLUsable();
    return page.regions.map((m) => {
      const group = zoneGroup(m.zone);
      // 用容器 zone（left/right/bottom/center）确定网格占位；旧页面 zones 无容器 zone 时回退布局预设
      const zone = spec.zones?.[group] ?? LAYOUT_PRESETS[page.layout]?.zones?.[group];
      const zoneStyle: CSSProperties = {};
      // 自由定位模式：模块 options.bounds（百分比）→ 绝对定位浮动（低代码拖拽微调产出），不再参与 grid 占位
      const bounds = getFreeBounds(m);
      if (bounds) {
        zoneStyle.position = 'absolute';
        zoneStyle.left = `${bounds.x}%`;
        zoneStyle.top = `${bounds.y}%`;
        zoneStyle.width = `${bounds.w}%`;
        zoneStyle.height = `${bounds.h}%`;
        zoneStyle.zIndex = '1';
      } else if (zone) {
        // overlay 浮层模式：绝对定位浮在地图之上（地图铺底），不参与 grid 占位
        if (zone.position === 'overlay') {
          zoneStyle.position = 'absolute';
          const o = zone.overlay;
          if (o) {
            if (o.anchor === 'full') {
              zoneStyle.top = '0';
              zoneStyle.right = '0';
              zoneStyle.bottom = '0';
              zoneStyle.left = '0';
              zoneStyle.zIndex = '0';
            } else if (o.anchor === 'left') {
              // 统一 12px 画布内边距：左右浮层不再贴死画布上下边（贴边会裁掉模块底部 HUD 角标）
              zoneStyle.left = '0';
              zoneStyle.top = '12px';
              zoneStyle.bottom = '12px';
              if (o.width) zoneStyle.width = o.width;
              zoneStyle.zIndex = '1';
            } else if (o.anchor === 'right') {
              zoneStyle.right = '0';
              zoneStyle.top = '12px';
              zoneStyle.bottom = '12px';
              if (o.width) zoneStyle.width = o.width;
              zoneStyle.zIndex = '1';
            } else if (o.anchor === 'bottom') {
              zoneStyle.bottom = '12px';
              if (o.left) zoneStyle.left = o.left;
              if (o.width) zoneStyle.width = o.width;
              zoneStyle.zIndex = '1';
            }
            if (o.top) zoneStyle.top = o.top;
            if (o.left) zoneStyle.left = o.left;
            if (o.right) zoneStyle.right = o.right;
            if (o.bottom) zoneStyle.bottom = o.bottom;
            if (o.height) zoneStyle.height = o.height;
          }
        } else {
          zoneStyle.gridArea = zoneToGridArea(zone);
          if (zone.minWidth) zoneStyle.minWidth = `${zone.minWidth}px`;
          if (zone.maxWidth) zoneStyle.maxWidth = `${zone.maxWidth}px`;
          if (zone.minHeight) zoneStyle.minHeight = `${zone.minHeight}px`;
          if (zone.width) zoneStyle.width = `${zone.width}px`;
          if (zone.height) zoneStyle.height = `${zone.height}px`;
        }
        if (zone.style?.background) zoneStyle.background = zone.style.background;
        if (zone.style?.border) zoneStyle.border = zone.style.border;
        if (zone.style?.borderRadius != null) zoneStyle.borderRadius = `${zone.style.borderRadius}px`;
        if (zone.style?.boxShadow) zoneStyle.boxShadow = zone.style.boxShadow;
        if (zone.style?.backdropFilter) zoneStyle.backdropFilter = zone.style.backdropFilter;
        if (zone.style?.padding != null) zoneStyle.padding = `${zone.style.padding}px`;
      }
      // 自由定位模式下 center 区域默认铺底（浮层 zIndex 0），供其它浮动模块叠于其上
      if (!bounds && m.zone === 'center' && page.regions.some((r) => getFreeBounds(r))) {
        zoneStyle.position = 'absolute';
        zoneStyle.top = '0';
        zoneStyle.left = '0';
        zoneStyle.width = '100%';
        zoneStyle.height = '100%';
        zoneStyle.zIndex = '0';
      }
      const degraded = !webglOk && THREE_D_COMPONENTS.has(m.component);
      const useComponent = degraded ? FALLBACK_2D_COMPONENT : m.component;
      return {
        module: m,
        component: registry.get(useComponent) ?? registry.get(FALLBACK_COMPONENT) ?? ({} as Component),
        title: m.title ?? m.component,
        icon: m.icon,
        options: {
          ...(m.options ?? {}),
          // 降级时把三维场景的行业号透给二维组态，保证换成"同一场站"的平面图
          ...(degraded ? { __fallback2d: true, title: '', industry: (m.options as { industry?: string } | undefined)?.industry ?? 'oilgas' } : {}),
          // 透传模块交互动作（查看详情弹窗等）
          interactions: m.interactions,
        },
        source: m.binding ? createSource(m.binding) : null,
        zoneStyle,
        zoneSpec: zone,
        group,
        stack: zone?.stack,
      };
    });
  }
}

export const renderEngine = new RenderEngine();
