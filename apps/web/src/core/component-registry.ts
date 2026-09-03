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

/** 从资产库动态扩展注册（可由管理台/后端下发） */
export function registerComponent(key: string, loader: () => Promise<unknown>): void {
  reg(key, loader);
}
