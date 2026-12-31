import { defineAsyncComponent, type Component } from 'vue';

/**
 * 组件注册表：组件 key → 异步组件
 * 与后端资产库（component_asset）一一对应，新组件开发后在此注册。
 */
export const registry = new Map<string, Component>();

function reg(key: string, loader: () => Promise<unknown>): void {
  registry.set(key, defineAsyncComponent(loader as never));
}

// 产品开关：VITE_PRODUCT=lims 只打屏智 LIMS。LIMS 页面不使用装配组件注册表，
// 整段 reg(...) 放在条件分支内，Rollup 才会裁掉大屏/医疗/GIS 三维等动态块。
const limsOnly = import.meta.env.VITE_PRODUCT === 'lims';

// 预置业务组件（对齐 package.json 技术栈）
if (!limsOnly) {
reg('PipelineMap', () => import('@/components/gis/PipelineMap.vue'));
reg('DeviceFaultList', () => import('@/components/business/DeviceFaultList.vue'));
reg('ChartBase', () => import('@/components/charts/ChartBase.vue'));
reg('DrawerMenu', () => import('@/components/business/DrawerMenu.vue'));
reg('ScreenMainInner', () => import('@/components/business/ScreenMainInner.vue'));

/* ---------- 自由设计通用渲染器（AI 自由设计模式，不依赖业务组件） ---------- */
reg('FreeChart', () => import('@/components/charts/ChartBase.vue'));
reg('MedicalCtViewer', () => import('@/components/charts/MedicalCtViewer.vue'));
reg('MedicalAiLoop', () => import('@/components/charts/MedicalAiLoop.vue'));
reg('MedicalWardFlow', () => import('@/components/charts/MedicalWardFlow.vue'));
reg('MedicalBedOps', () => import('@/components/charts/MedicalBedOps.vue'));
reg('MedicalFollowLoop', () => import('@/components/charts/MedicalFollowLoop.vue'));
reg('MedicalAiFunnel', () => import('@/components/charts/MedicalAiFunnel.vue'));
reg('MedicalLisLoop', () => import('@/components/charts/MedicalLisLoop.vue'));
reg('MedicalLiveQueue', () => import('@/components/charts/MedicalLiveQueue.vue'));
reg('MedicalBpControl', () => import('@/components/charts/MedicalBpControl.vue'));
reg('MedicalLiveStat', () => import('@/components/charts/MedicalLiveStat.vue'));
reg('MedicalQcCard', () => import('@/components/charts/MedicalQcCard.vue'));
reg('FreeStatCard', () => import('@/components/charts/FreeStatCard.vue'));
reg('FreeTable', () => import('@/components/charts/FreeTable.vue'));
reg('FreeText', () => import('@/components/charts/FreeText.vue'));
reg('FreeImage', () => import('@/components/charts/FreeImage.vue'));
reg('FreeMap', () => import('@/components/charts/FreeMap.vue'));
reg('IndustryScene', () => import('@/components/scene/IndustrySceneView.vue'));
reg('IndustryScene3D', () => import('@/components/scene/IndustryScene3D.vue'));
reg('GisCanvas', () => import('@/components/gis/GisCanvas.vue'));
reg('TrackReplay', () => import('@/components/gis/TrackReplay.vue'));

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

/* ---------- AI 高频自由命名 → 通用渲染器（保证任何组件名都能渲染） ---------- */
// 图表类：Free* / Chart 后缀变体
reg('FreeLineChart', () => import('@/components/charts/ChartBase.vue'));
reg('FreeBarChart', () => import('@/components/charts/ChartBase.vue'));
reg('FreePieChart', () => import('@/components/charts/ChartBase.vue'));
reg('FreeRadarChart', () => import('@/components/charts/ChartBase.vue'));
reg('FreeGaugeChart', () => import('@/components/charts/ChartBase.vue'));
reg('FreeRingChart', () => import('@/components/charts/ChartBase.vue'));
reg('FreeScatterChart', () => import('@/components/charts/ChartBase.vue'));
reg('FreeHeatMap', () => import('@/components/charts/ChartBase.vue'));
reg('TrendChart', () => import('@/components/charts/ChartBase.vue'));
reg('RankChart', () => import('@/components/charts/ChartBase.vue'));
reg('StatisticChart', () => import('@/components/charts/ChartBase.vue'));
reg('LineChartCard', () => import('@/components/charts/ChartBase.vue'));
reg('BarChartCard', () => import('@/components/charts/ChartBase.vue'));
// 列表/表格类：大列表、小列表、数据表格变体
reg('FreeDataList', () => import('@/components/charts/FreeTable.vue'));
reg('DataListPage', () => import('@/components/charts/FreeTable.vue'));
reg('BaseTable', () => import('@/components/charts/FreeTable.vue'));
reg('DataTable', () => import('@/components/charts/FreeTable.vue'));
reg('FreeList', () => import('@/components/charts/FreeTable.vue'));
reg('RankList', () => import('@/components/charts/FreeTable.vue'));
reg('FaultList', () => import('@/components/charts/FreeTable.vue'));
reg('AlarmList', () => import('@/components/charts/FreeTable.vue'));
reg('RealTimeList', () => import('@/components/charts/FreeTable.vue'));
reg('EventList', () => import('@/components/charts/FreeTable.vue'));
reg('WarningList', () => import('@/components/charts/FreeTable.vue'));
// 统计卡类
reg('FreeStat', () => import('@/components/charts/FreeStatCard.vue'));
reg('FreeNumber', () => import('@/components/charts/FreeStatCard.vue'));
reg('FreeStatistic', () => import('@/components/charts/FreeStatCard.vue'));
reg('StatOverview', () => import('@/components/charts/FreeStatCard.vue'));
reg('SummaryCard', () => import('@/components/charts/FreeStatCard.vue'));
reg('KeyMetrics', () => import('@/components/charts/FreeStatCard.vue'));
// 文字/标题类
reg('FreePanel', () => import('@/components/charts/FreeText.vue'));
reg('FreeTitle', () => import('@/components/charts/FreeText.vue'));
reg('BasePanel', () => import('@/components/charts/FreeText.vue'));
// 地图类
reg('FreeGis', () => import('@/components/charts/FreeMap.vue'));
reg('MapPanel', () => import('@/components/charts/FreeMap.vue'));
/* ---------- Three.js 3D 场景（程序化 3D 城市/园区/厂区，对标 le5le/DataV 3D 大屏） ---------- */
reg('GisCity3D', () => import('@/components/gis/GisCity3D.vue'));
reg('City3D', () => import('@/components/gis/GisCity3D.vue'));
reg('GisScene3D', () => import('@/components/gis/GisCity3D.vue'));
reg('Factory3D', () => import('@/components/gis/GisCity3D.vue'));
reg('GisFactory3D', () => import('@/components/gis/GisFactory3D.vue'));
reg('GisStation3D', () => import('@/components/gis/GisFactory3D.vue'));
reg('Station3D', () => import('@/components/gis/GisFactory3D.vue'));
reg('PipeStation3D', () => import('@/components/gis/GisFactory3D.vue'));
reg('BaseMap', () => import('@/components/charts/FreeMap.vue'));
reg('GisMap', () => import('@/components/charts/FreeMap.vue'));
reg('ScreenMap', () => import('@/components/charts/FreeMap.vue'));

/* ---------- AI 数智员工（§23）：播报卡 / 对话面板 / 研判抽屉 / 全局浮层 ---------- */
reg('AiBriefCard', () => import('@/components/ai/AiBriefCard.vue'));
reg('AiCopilotPanel', () => import('@/components/ai/AiCopilotPanel.vue'));
reg('AlarmAiDrawer', () => import('@/components/ai/AlarmAiDrawer.vue'));
reg('AiAssistantOverlay', () => import('@/components/ai/AiAssistantOverlay.vue'));

// 轨迹回放别名
reg('GisTrack', () => import('@/components/gis/TrackReplay.vue'));
reg('TrackMap', () => import('@/components/gis/TrackReplay.vue'));
}

/** 从资产库动态扩展注册（可由管理台/后端下发） */
export function registerComponent(key: string, loader: () => Promise<unknown>): void {
  reg(key, loader);
}
