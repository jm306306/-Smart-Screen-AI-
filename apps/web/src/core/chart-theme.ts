/**
 * 大屏图表统一主题（ssai-dark）。
 * 目标：所有 ECharts 图表的字体、轴、图例、提示框、色板一次收敛，
 * 不再由各组件各自写死字号与荧光色。
 *
 * 用法：入口 import './core/chart-theme' 完成注册；
 * 组件初始化时 echarts.init(el, 'ssai-dark')。
 */
import * as echarts from 'echarts'

export const CHART_THEME = 'ssai-dark'

/** 系列色板：低饱和科技蓝为主，依次补充语义色 */
export const CHART_PALETTE = ['#4fd4ff', '#5b8cff', '#2ee5a0', '#ffb020', '#ff5a6e', '#9b8cff']

const FONT = "'PingFang SC', 'Microsoft YaHei', Arial, sans-serif"
const AXIS_LABEL = '#8ea9c9'
const AXIS_LINE = 'rgba(120, 160, 220, 0.22)'
const SPLIT_LINE = 'rgba(120, 160, 220, 0.10)'

export function applyChartTheme(palette?: string[]): void {
  echarts.registerTheme(CHART_THEME, {
  color: palette?.length ? palette : CHART_PALETTE,
  backgroundColor: 'transparent',
  textStyle: {
    fontFamily: FONT,
    color: '#c8dcf2',
    fontSize: 12,
  },
  title: {
    textStyle: { color: '#e9f4ff', fontSize: 14, fontWeight: 600 },
    subtextStyle: { color: '#8ea9c9', fontSize: 11 },
  },
  legend: {
    textStyle: { color: '#a9c2de', fontSize: 11 },
    itemWidth: 8,
    itemHeight: 8,
    itemGap: 10,
    icon: 'circle',
  },
  tooltip: {
    backgroundColor: 'rgba(7, 20, 40, 0.92)',
    borderColor: 'rgba(79, 160, 255, 0.35)',
    borderWidth: 1,
    padding: [8, 10],
    textStyle: { color: '#e6f1ff', fontSize: 12, fontFamily: FONT },
    axisPointer: {
      lineStyle: { color: 'rgba(79, 212, 255, 0.55)' },
      crossStyle: { color: 'rgba(79, 212, 255, 0.35)' },
      shadowStyle: { color: 'rgba(79, 160, 255, 0.10)' },
    },
  },
  categoryAxis: {
    axisLine: { lineStyle: { color: AXIS_LINE } },
    axisTick: { show: false },
    axisLabel: { color: AXIS_LABEL, fontSize: 11, margin: 10 },
    splitLine: { show: false, lineStyle: { color: SPLIT_LINE } },
  },
  valueAxis: {
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: AXIS_LABEL, fontSize: 11, margin: 8 },
    splitLine: { lineStyle: { color: SPLIT_LINE } },
  },
  radar: {
    axisName: { color: AXIS_LABEL, fontSize: 11 },
    splitLine: { lineStyle: { color: SPLIT_LINE } },
    splitArea: { areaStyle: { color: ['rgba(79,160,255,0.04)', 'rgba(79,160,255,0.02)'] } },
  },
  grid: {
    left: 8,
    right: 12,
    top: 18,
    bottom: 22,
    containLabel: true,
  },
  })
}

applyChartTheme()

/** 空数据兜底 option：统一「暂无数据」样式，避免灰色空环/空白大坑 */
export function emptyChartOption(hint = '暂无数据'): echarts.EChartsOption {
  return {
    title: {
      text: hint,
      left: 'center',
      top: 'middle',
      textStyle: { color: '#6f8aab', fontSize: 12, fontWeight: 400 },
    },
    xAxis: { show: false },
    yAxis: { show: false },
    series: [],
  }
}


/**
 * 换肤后让已初始化的 ECharts 改用新色板。
 * ECharts 只在 init 时读主题，切主题不会自动重绘；这里用 setOption 增量更新 color，
 * 不 dispose，保留交互状态、tooltip formatter 与动画。
 */
export function rethemeExistingCharts(palette?: string[]): void {
  if (typeof document === 'undefined') return
  const colors = palette?.length ? palette : CHART_PALETTE
  document.querySelectorAll<HTMLElement>('div').forEach((el) => {
    const inst = echarts.getInstanceByDom(el)
    if (!inst) return
    try {
      inst.setOption({ color: colors })
    } catch {
      /* 单个图表异常不影响其它 */
    }
  })
}

/** 读 CSS 变量（canvas 里的 ECharts 取不到 var()，只能在 JS 侧读） */
export function cssVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}
