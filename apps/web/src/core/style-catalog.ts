/**
 * 工业大屏样式库 v1 —— 列表 / 图表 / 场景的选型基准
 *
 * 目的：装配时先定“用哪种样式”，再套色板。样式选错，颜色再对也难看。
 * 规范：docs/data-platform-api.md §33（视觉 token）、§34（样式库）；样张：工业大屏样式库-v1.png
 */

/* ---------------- 列表 ---------------- */
export type ListStyle = 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6';

export const LIST_STYLES: Record<ListStyle, { name: string; suit: string[]; avoid: string }> = {
  L1: { name: '标准数据表', suit: ['≥4 列可比字段', '需要排序/对齐', '明细台账'], avoid: '塞进窄卡片，字段被截断' },
  L2: { name: '紧凑键值列表', suit: ['窄列 ≤360px', '只 2 个字段', '高频刷新'], avoid: '表头占掉一半高度' },
  L3: { name: '卡片事项列表', suit: ['每条带状态/责任人', '工单·待办·事项'], avoid: '当普通表格读，状态看不出' },
  L4: { name: '进度达成列表', suit: ['有目标值 + 完成值', '计划/OKR/达成'], avoid: '只用数字，读不出进度' },
  L5: { name: '排名列表', suit: ['同类可排序 Top N', '能耗/产量排名'], avoid: '柱状图类目名挤成竖排' },
  L6: { name: '事件时间轴', suit: ['时序强、要溯源', '报警流水/操作日志'], avoid: '表格看不出先后' },
};

export interface ListInput {
  /** 字段数 */
  columnCount: number;
  /** 面板可用宽度（px） */
  width?: number;
  hasStatus?: boolean;
  hasTarget?: boolean;
  hasRank?: boolean;
  isTimeSeries?: boolean;
}

/** 按数据形态选列表样式；一个面板只放一种 */
export function pickListStyle(i: ListInput): ListStyle {
  if (i.isTimeSeries) return 'L6';
  if (i.hasRank) return 'L5';
  if (i.hasTarget) return 'L4';
  if (i.columnCount <= 2) return 'L2';
  if (i.hasStatus) return i.columnCount <= 3 ? 'L3' : 'L1';
  return 'L1';
}

/* ---------------- 图表 ---------------- */
export type ChartStyle = 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6' | 'C7' | 'C8' | 'C9';
export type ChartIntent =
  | 'trend' | 'compositionTrend' | 'compare' | 'composition'
  | 'rank' | 'share' | 'gauge' | 'radar' | 'dualAxis';

export const CHART_STYLES: Record<ChartStyle, { name: string; answers: string; limit?: string }> = {
  C1: { name: '折线', answers: '单指标随时间怎么变' },
  C2: { name: '面积叠加', answers: '多类别构成怎么随时间变', limit: '≤3 层' },
  C3: { name: '柱状', answers: '离散分类谁大谁小', limit: '≤8 类' },
  C4: { name: '堆叠柱', answers: '总量与构成同时看', limit: '≤4 层' },
  C5: { name: '横向条形', answers: '类目名长的排名', limit: '≤12 项' },
  C6: { name: '环图', answers: '占比多少', limit: '≤5 类' },
  C7: { name: '仪表盘', answers: '单指标达成率' },
  C8: { name: '雷达', answers: '多维度评分' },
  C9: { name: '双轴柱线', answers: '两个量纲的关系', limit: '≤2 轴' },
};

/** intent → 样式，直接映射，不做“聪明”推断 */
export const INTENT_TO_CHART: Record<ChartIntent, ChartStyle> = {
  trend: 'C1',
  compositionTrend: 'C2',
  compare: 'C3',
  composition: 'C4',
  rank: 'C5',
  share: 'C6',
  gauge: 'C7',
  radar: 'C8',
  dualAxis: 'C9',
};

export function pickChartStyle(intent: ChartIntent): ChartStyle {
  return INTENT_TO_CHART[intent];
}

/* ---------------- 中区场景 ---------------- */
export type SceneStyle = 'S1' | 'S2' | 'S3' | 'S4';

export const SCENE_STYLES: Record<SceneStyle, { name: string; forWhat: string; needs: string; fallback?: string }> = {
  S1: { name: '三维场景', forWhat: '空间体量与外观、资产分布/物流', needs: '三维白模或倾斜摄影底模', fallback: 'S2（禁止假三维）' },
  S2: { name: '二维工艺组态', forWhat: '流向与连接关系', needs: '节点 + 连线配置' },
  S3: { name: '二维平面图', forWhat: '区域内部布局', needs: '平面图 / CAD', fallback: 'S2 简版' },
  S4: { name: '地理底图 + 点位', forWhat: '跨区域位置分布', needs: '经纬度 + 底图', fallback: 'S2 拓扑' },
};

export interface SceneInput {
  /** 是否具备三维底模（白模/倾斜摄影） */
  has3dAsset?: boolean;
  /** 主体是否表达流向/连接（管网、电力、产线） */
  hasFlow?: boolean;
  /** 是否有平面图/巷道/机房布局 */
  hasPlan?: boolean;
  /** 是否跨区域/长输，需要地理底图 */
  hasGeo?: boolean;
}

/**
 * 场景形态判定，优先级：三维（有素材）> 地理 > 平面 > 组态。
 * 没有三维素材时不要硬上三维——降级到二维组态，观感与信息都更可靠。
 */
export function pickSceneStyle(i: SceneInput): SceneStyle {
  if (i.has3dAsset) return 'S1';
  if (i.hasGeo) return 'S4';
  if (i.hasPlan) return 'S3';
  return 'S2';
}
