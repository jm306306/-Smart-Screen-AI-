/**
 * 组件资产注册表 —— 平台唯一权威（AI 检索 + 渲染引擎加载）
 *
 * 契约：组件 props = { title?: string; source?: DataSource | null }
 *  - source 来自 @/core/data-bridge 的数据桥接（REST 轮询 / MQTT 订阅），
 *    组件内部从 source.data.value 取数渲染，不关心数据从哪来。
 *  - 服务端 AssetsService 需同步登记同名 component 资产（AI 才能检索组装）。
 *
 * status: ready = 已实现可组装 | todo = 契约已定待实现
 */
import type { Component } from 'vue';
import DeviceFaultList from './business/DeviceFaultList.vue';
import SalesPlanCard from './business/SalesPlanCard.vue';
import AlarmPanel from './business/AlarmPanel.vue';
import AlarmTable from './business/AlarmTable.vue';
import DeviceStatCard from './business/DeviceStatCard.vue';
import PipelineMap from './gis/PipelineMap.vue';
import GisCanvas from './gis/GisCanvas.vue';
import TrackReplay from './gis/TrackReplay.vue';
import FaultRank from './charts/FaultRank.vue';
import FaultTrend from './charts/FaultTrend.vue';
import FaultPie from './charts/FaultPie.vue';
import AiBriefCard from './ai/AiBriefCard.vue';
import AiCopilotPanel from './ai/AiCopilotPanel.vue';
import AlarmAiDrawer from './ai/AlarmAiDrawer.vue';
import AiAssistantOverlay from './ai/AiAssistantOverlay.vue';

export interface ComponentMeta {
  /** 注册名（与页面配置 regions[].component 一一对应） */
  name: string;
  /** 展示名 */
  title: string;
  /** 分类：business | charts | gis */
  kind: 'business' | 'charts' | 'gis';
  /** 绑定类型：rest / mqtt / both */
  binding: ('rest' | 'mqtt')[];
  /** 是否支持轮询 */
  pollable: boolean;
  /** 依赖标注（如图表引擎） */
  deps: string[];
  /** ready 组件实现；todo 为 undefined */
  impl?: Component;
  status: 'ready' | 'todo';
}

export const componentRegistry: ComponentMeta[] = [
  {
    name: 'GisCanvas',
    title: 'GIS 专题图',
    kind: 'gis',
    binding: [],
    pollable: false,
    deps: ['three(按需)'],
    impl: GisCanvas,
    status: 'ready',
  },
  {
    name: 'TrackReplay',
    title: '轨迹回放',
    kind: 'gis',
    binding: [],
    pollable: false,
    deps: ['three(按需)'],
    impl: TrackReplay,
    status: 'ready',
  },
  // ---------- 已实现组件（可组装） ----------
  {
    name: 'DeviceFaultList',
    title: '设备故障列表',
    kind: 'business',
    binding: ['rest', 'mqtt'],
    pollable: true,
    deps: [],
    impl: DeviceFaultList,
    status: 'ready',
  },
  {
    name: 'PipelineMap',
    title: '管网GIS地图',
    kind: 'gis',
    binding: ['mqtt'],
    pollable: true,
    deps: ['leaflet/cesium'],
    impl: PipelineMap,
    status: 'ready',
  },
  {
    name: 'SalesPlanCard',
    title: '日销计划',
    kind: 'business',
    binding: ['rest'],
    pollable: true,
    deps: [],
    impl: SalesPlanCard,
    status: 'ready',
  },
  {
    name: 'AlarmPanel',
    title: '综合报警面板',
    kind: 'business',
    binding: ['rest', 'mqtt'],
    pollable: true,
    deps: [],
    impl: AlarmPanel,
    status: 'ready',
  },
  {
    name: 'AlarmTable',
    title: '实时报警列表',
    kind: 'business',
    binding: ['rest', 'mqtt'],
    pollable: true,
    deps: [],
    impl: AlarmTable,
    status: 'ready',
  },
  {
    name: 'DeviceStatCard',
    title: '关键设备状态',
    kind: 'business',
    binding: ['rest'],
    pollable: true,
    deps: [],
    impl: DeviceStatCard,
    status: 'ready',
  },
  {
    name: 'FaultRank',
    title: '故障排名',
    kind: 'charts',
    binding: ['rest'],
    pollable: true,
    deps: ['echarts'],
    impl: FaultRank,
    status: 'ready',
  },
  {
    name: 'FaultTrend',
    title: '故障趋势',
    kind: 'charts',
    binding: ['rest'],
    pollable: true,
    deps: ['echarts'],
    impl: FaultTrend,
    status: 'ready',
  },
  {
    name: 'FaultPie',
    title: '故障分类分级',
    kind: 'charts',
    binding: ['rest'],
    pollable: true,
    deps: ['echarts'],
    impl: FaultPie,
    status: 'ready',
  },
  {
    name: 'AiBriefCard',
    title: 'AI 智能快报卡',
    kind: 'business',
    binding: ['rest'],
    pollable: true,
    deps: [],
    impl: AiBriefCard,
    status: 'ready',
  },
  {
    name: 'AiCopilotPanel',
    title: '数智员工对话面板',
    kind: 'business',
    binding: ['rest'],
    pollable: false,
    deps: [],
    impl: AiCopilotPanel,
    status: 'ready',
  },
  {
    name: 'AlarmAiDrawer',
    title: '报警 AI 研判抽屉',
    kind: 'business',
    binding: ['rest'],
    pollable: false,
    deps: [],
    impl: AlarmAiDrawer,
    status: 'ready',
  },
  {
    name: 'AiAssistantOverlay',
    title: '数智员工全局浮层',
    kind: 'business',
    binding: ['rest'],
    pollable: false,
    deps: [],
    impl: AiAssistantOverlay,
    status: 'ready',
  },

  // ---------- 契约已定、待实现（补充实现后即可用） ----------
  {
    name: 'SalesDoneChart',
    title: '销量完成',
    kind: 'charts',
    binding: ['rest'],
    pollable: true,
    deps: ['echarts'],
    status: 'todo',
  },
  {
    name: 'GrowthBar',
    title: '同比增长',
    kind: 'charts',
    binding: ['rest'],
    pollable: true,
    deps: ['echarts'],
    status: 'todo',
  },
  {
    name: 'AlarmTrendCard',
    title: '报警趋势',
    kind: 'business',
    binding: ['rest'],
    pollable: true,
    deps: [],
    status: 'todo',
  },
  {
    name: 'NetworkStats',
    title: '管网统计',
    kind: 'business',
    binding: ['rest'],
    pollable: true,
    deps: [],
    status: 'todo',
  },
  {
    name: 'LineDynList',
    title: '线路启停动态',
    kind: 'business',
    binding: ['mqtt'],
    pollable: true,
    deps: [],
    status: 'todo',
  },
  {
    name: 'LoadRateChart',
    title: '负荷率',
    kind: 'charts',
    binding: ['rest'],
    pollable: true,
    deps: ['echarts'],
    status: 'todo',
  },
];

/** 按名检索组件元数据 */
export function getComponentMeta(name: string): ComponentMeta | undefined {
  return componentRegistry.find((c) => c.name === name);
}
