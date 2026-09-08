import { defineAsyncComponent, type Component } from 'vue';

/**
 * 组件注册表：组件 key → 异步组件
 * 与后端资产库（component_asset）一一对应，新组件开发后在此注册。
 */
export const registry = new Map<string, Component>();

function reg(key: string, loader: () => Promise<unknown>): void {
  registry.set(key, defineAsyncComponent(loader as never));
}

// 预置业务组件（对齐 package.json 技术栈）
reg('PipelineMap', () => import('@/components/gis/PipelineMap.vue'));
reg('DeviceFaultList', () => import('@/components/business/DeviceFaultList.vue'));
reg('ChartBase', () => import('@/components/charts/ChartBase.vue'));
reg('DrawerMenu', () => import('@/components/business/DrawerMenu.vue'));
reg('ScreenMainInner', () => import('@/components/business/ScreenMainInner.vue'));

/* ---------- 自由设计通用渲染器（AI 自由设计模式，不依赖业务组件） ---------- */
reg('FreeChart', () => import('@/components/charts/ChartBase.vue'));
reg('FreeStatCard', () => import('@/components/charts/FreeStatCard.vue'));
reg('FreeTable', () => import('@/components/charts/FreeTable.vue'));
reg('FreeText', () => import('@/components/charts/FreeText.vue'));
reg('FreeImage', () => import('@/components/charts/FreeImage.vue'));
reg('FreeMap', () => import('@/components/charts/FreeMap.vue'));

/**
 * AI 组件名别名：LLM 常生成通用图表/表格名，映射到真实组件，避免渲染占位。
 * 别名组件与真实组件共用实现，options 透传（chartType 等由配置决定）。
 */
reg('BarChart', () => import('@/components/charts/ChartBase.vue'));
reg('LineChart', () => import('@/components/charts/ChartBase.vue'));
reg('PieChart', () => import('@/components/charts/ChartBase.vue'));
reg('RingProgressChart', () => import('@/components/charts/ChartBase.vue'));
reg('StatusCardList', () => import('@/components/charts/ChartBase.vue'));
reg('DeviceStatusPanel', () => import('@/components/charts/ChartBase.vue'));
reg('AlarmTable', () => import('@/components/business/DeviceFaultList.vue'));
reg('NumberStat', () => import('@/components/charts/ChartBase.vue'));
reg('StatCard', () => import('@/components/charts/ChartBase.vue'));
reg('DeviceStatCard', () => import('@/components/charts/ChartBase.vue'));
reg('LineStatus', () => import('@/components/charts/ChartBase.vue'));

/** 从资产库动态扩展注册（可由管理台/后端下发） */
export function registerComponent(key: string, loader: () => Promise<unknown>): void {
  reg(key, loader);
}
