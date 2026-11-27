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
