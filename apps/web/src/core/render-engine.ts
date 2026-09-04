import type { Component, CSSProperties } from 'vue';
import type { PageConfig, Module, ZoneSpec } from '@ssai/core-schema';
import { registry } from './component-registry';
import { createSource, type DataSource } from './data-bridge';
import { resolveLayoutSpec, toGridTemplate, zoneToGridArea } from './layout-presets';

export interface ResolvedModule {
  module: Module;
  component: Component;
  title: string;
  options: Record<string, unknown>;
  source: DataSource | null;
  /** 该模块所在区域的计算样式（grid 占位 + 外壳样式） */
  zoneStyle: CSSProperties;
  zoneSpec: ZoneSpec | undefined;
}

export interface ResolvedLayout {
  /** 画布容器样式（grid 模板） */
  containerStyle: CSSProperties;
  /** 画布缩放样式 */
  canvasStyle: CSSProperties;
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
      },
      canvasStyle: {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      },
    };
  }

  resolve(page: PageConfig): ResolvedModule[] {
    const spec = resolveLayoutSpec(page.layout, page.layoutSpec);
    return page.regions.map((m) => {
      const zone = spec.zones?.[m.zone];
      const zoneStyle: CSSProperties = {};
      if (zone) {
        zoneStyle.gridArea = zoneToGridArea(zone);
        if (zone.minWidth) zoneStyle.minWidth = `${zone.minWidth}px`;
        if (zone.maxWidth) zoneStyle.maxWidth = `${zone.maxWidth}px`;
        if (zone.minHeight) zoneStyle.minHeight = `${zone.minHeight}px`;
        if (zone.width) zoneStyle.width = `${zone.width}px`;
        if (zone.height) zoneStyle.height = `${zone.height}px`;
        if (zone.style?.background) zoneStyle.background = zone.style.background;
        if (zone.style?.border) zoneStyle.border = zone.style.border;
        if (zone.style?.borderRadius != null) zoneStyle.borderRadius = `${zone.style.borderRadius}px`;
        if (zone.style?.padding != null) zoneStyle.padding = `${zone.style.padding}px`;
      }
      return {
        module: m,
        component: registry.get(m.component)!,
        title: m.title ?? m.component,
        options: {
          ...(m.options ?? {}),
          // 透传模块交互动作（查看详情弹窗等）
          interactions: m.interactions,
        },
        source: m.binding ? createSource(m.binding) : null,
        zoneStyle,
        zoneSpec: zone,
      };
    });
  }
}

export const renderEngine = new RenderEngine();
