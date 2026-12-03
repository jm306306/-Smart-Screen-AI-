/**
 * 智慧天然气 · 行业项目模板（5 页面）
 *
 * 与林牧业共用页面六模块骨架与后台业务集合机制，但页面清单、指标口径、
 * 主视觉场景、业务台账全部按天然气重写；用于验证"切换行业不是换标题"。
 */

import type { PageSeed, StudioBusinessCollection } from './forest-template';
import { MIX_DETAIL_COLUMNS, buildMixDetail } from './studio-density';

type Column = {
  prop: string;
  label: string;
  width?: number;
  align?: 'left' | 'center' | 'right';
  type?: 'text' | 'tag' | 'progress';
  tagMap?: Record<string, { text?: string; color?: string }>;
};

const STATUS_TAG = {
  正常: { text: '正常', color: '#2BD9B0' },
  关注: { text: '关注', color: '#F5A623' },
  预警: { text: '预警', color: '#FFB020' },
  告警: { text: '告警', color: '#F0483E' },
  离线: { text: '离线', color: '#7A8FA6' },
};

const MENUS = [
  { key: 'overview', label: '场站总览', icon: 'mdi:gas-cylinder' },
  { key: 'pipeline', label: '管网监测', icon: 'mdi:pipe-valve' },
  { key: 'load', label: '用气负荷', icon: 'mdi:chart-timeline-variant' },
  { key: 'safety', label: '安全报警', icon: 'mdi:alert-octagon-outline' },
  { key: 'efficiency', label: '能效分析', icon: 'mdi:gauge-low' },
];

const GAS_THEME = {
  id: 'gas-cyan',
  name: '天然气深蓝',
  tokens: {
    primary: '#1F6FB2',
    accent: '#39D6F6',
    background: 'linear-gradient(135deg, #030A14 0%, #061525 48%, #071E33 100%)',
    panelBg: 'rgba(5, 18, 34, 0.94)',
    textColor: '#E6F4FF',
    textSecondary: '#8FB3CE',
    borderColor: 'rgba(57, 214, 246, 0.28)',
    borderRadius: 8,
    backgroundImage:
      'radial-gradient(ellipse at 50% 0%, rgba(31,111,178,0.22) 0%, transparent 56%), radial-gradient(ellipse at 82% 92%, rgba(57,214,246,0.10) 0%, transparent 48%)',
    titleColor: '#FFFFFF',
    headerGradient: 'linear-gradient(90deg, rgba(31,111,178,0.42) 0%, rgba(57,214,246,0.14) 52%, transparent 100%)',
    panelOpacity: 0.94,
    panelShadow: '0 8px 32px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.05)',
    glowColor: 'rgba(57, 214, 246, 0.55)',
    chartPalette: ['#39D6F6', '#7EC8FF', '#1F6FB2', '#F5C451', '#2BD9B0', '#F08A5D', '#F0483E'],
  },
};

const PAGE_COPY: Record<string, { mix: string; mixCenter: string; list: string; detail: string; rank: string }> = {
  overview: { mix: '用户气量结构', mixCenter: '用气', list: '场站实时报警', detail: '场站运行台账', rank: '门站供气量' },
  pipeline: { mix: '管段压力等级', mixCenter: '管段', list: '管段异常', detail: '站场监测台账', rank: '各区域管长' },
  load: { mix: '用气行业占比', mixCenter: '负荷', list: '大用户负荷', detail: '24 小时负荷台账', rank: '时段负荷' },
  safety: { mix: '报警类型构成', mixCenter: '报警', list: '实时报警记录', detail: '处置记录', rank: '点位报警数' },
  efficiency: { mix: '能耗构成', mixCenter: '能耗', list: '能效异常', detail: '能效台账', rank: '各站供销差' },
};

const GAS_MAP_NODES: Record<string, Array<{ name: string; x: number; y: number; status: string }>> = {
  overview: [
    { name: '进站阀组', x: 300, y: 184, status: 'ok' },
    { name: '计量橇', x: 300, y: 410, status: 'ok' },
    { name: '调压橇', x: 300, y: 514, status: 'warn' },
    { name: '储罐 T-102', x: 380, y: 800, status: 'ok' },
    { name: '压缩机房', x: 610, y: 945, status: 'ok' },
  ],
  pipeline: [
    { name: '鄂尔多斯首站', x: 185, y: 295, status: 'ok' },
    { name: '张家口压气站', x: 548, y: 535, status: 'warn' },
    { name: '石家庄分输', x: 480, y: 685, status: 'ok' },
    { name: '北京门站', x: 660, y: 715, status: 'ok' },
  ],
  load: [
    { name: '居民负荷', x: 300, y: 410, status: 'ok' },
    { name: '工业负荷', x: 300, y: 514, status: 'warn' },
    { name: 'CNG 加气站', x: 610, y: 945, status: 'ok' },
  ],
  safety: [
    { name: '可燃气体探头', x: 300, y: 184, status: 'warn' },
    { name: '超压放散点', x: 300, y: 514, status: 'fault' },
    { name: '第三方施工点', x: 610, y: 945, status: 'warn' },
  ],
  efficiency: [
    { name: '计量撬', x: 300, y: 410, status: 'ok' },
    { name: '压缩机房', x: 610, y: 945, status: 'ok' },
    { name: '储罐区', x: 380, y: 800, status: 'ok' },
  ],
};

const overview: PageSeed = {
  key: 'overview',
  pageId: 'page-gas-home',
  title: '场站总览',
  subtitle: '门站、储配站、球罐与管网工艺一张图',
  menuKey: 'overview',
  icon: 'mdi:gas-cylinder',
  kpi: [
    { label: '日供气量', value: '42.6', unit: '万m³', trend: '+3.2%', color: '#39D6F6', decor: 'ring' },
    { label: '进站压力', value: '2.65', unit: 'MPa', trend: '稳定', color: '#2BD9B0', decor: 'bars' },
    { label: '储罐液位', value: '78', unit: '%', trend: '-2.1%', color: '#F5A623', decor: 'wave' },
    { label: '今日报警', value: '2', unit: '起', trend: '待处置 1', color: '#F0483E', decor: 'spark' },
  ],
  mix: [
    { name: '居民', value: 38 },
    { name: '商业', value: 22 },
    { name: '工业', value: 30 },
    { name: 'CNG', value: 10 },
  ],
  trend: {
    categories: ['00', '04', '08', '12', '16', '20', '24'],
    series: [{ name: '供气量', data: [26, 24, 31, 38, 42, 46, 35] }],
  },
  rank: {
    categories: ['北门站', '东门站', '西门站', '南门站', '调压站'],
    series: [{ name: '供气量', data: [12.6, 10.8, 9.2, 6.4, 3.6] }],
  },
  listColumns: [
    { prop: 'station', label: '场站' },
    { prop: 'pressure', label: '压力(MPa)', width: 100 },
    { prop: 'flow', label: '流量(万m³)', width: 110 },
    { prop: 'temp', label: '温度(℃)', width: 90 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { station: '北门站', pressure: '2.68', flow: '12.6', temp: '18.4', status: '正常' },
    { station: '东门站', pressure: '2.62', flow: '10.8', temp: '19.1', status: '正常' },
    { station: '西门站', pressure: '2.55', flow: '9.2', temp: '20.3', status: '关注' },
    { station: '南门站', pressure: '2.48', flow: '6.4', temp: '21.2', status: '正常' },
    { station: '调压站', pressure: '0.33', flow: '3.6', temp: '16.8', status: '正常' },
  ],
  detailColumns: [
    { prop: 'device', label: '设备' },
    { prop: 'value', label: '实时值', width: 120 },
    { prop: 'unit', label: '单位', width: 90 },
    { prop: 'updated', label: '更新时间', width: 120 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { device: '进站阀组', value: '2.65', unit: 'MPa', updated: '17:02', status: '正常' },
    { device: '过滤分离器', value: '0.28', unit: 'MPa', updated: '17:02', status: '正常' },
    { device: '计量橇', value: '42.6', unit: '万m³', updated: '17:02', status: '正常' },
    { device: '调压橇', value: '0.33', unit: 'MPa', updated: '17:01', status: '关注' },
    { device: '压缩机房', value: '78', unit: '℃', updated: '17:02', status: '正常' },
  ],
};

const pipeline: PageSeed = {
  key: 'pipeline',
  pageId: 'page-gas-pipeline',
  title: '管网监测',
  subtitle: '北京—内蒙古 / 北京—陕西长输流向与压气站',
  menuKey: 'pipeline',
  icon: 'mdi:pipe-valve',
  kpi: [
    { label: '管线总长', value: '1,186', unit: 'km', trend: '+4 km', color: '#39D6F6', decor: 'ring' },
    { label: '在线站场', value: '24', unit: '座', trend: '全部在线', color: '#2BD9B0', decor: 'bars' },
    { label: '泄漏报警', value: '0', unit: '起', trend: '无', color: '#2BD9B0', decor: 'wave' },
    { label: '第三方施工', value: '1', unit: '处', trend: '已布控', color: '#F5A623', decor: 'spark' },
  ],
  mix: [
    { name: '高压', value: 42 },
    { name: '次高压', value: 28 },
    { name: '中压', value: 20 },
    { name: '低压', value: 10 },
  ],
  trend: {
    categories: ['蒙西线', '陕京线', '京津冀支线', '津冀支线', '冀北支线'],
    series: [{ name: '管长', data: [420, 386, 210, 110, 60] }],
  },
  rank: {
    categories: ['内蒙古', '陕西', '山西', '河北', '北京', '天津'],
    series: [{ name: '管长', data: [420, 386, 160, 120, 60, 40] }],
  },
  listColumns: [
    { prop: 'section', label: '管段' },
    { prop: 'range', label: '起止' },
    { prop: 'pressure', label: '压力(MPa)', width: 100 },
    { prop: 'flow', label: '流量(万m³)', width: 110 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { section: '蒙西线 DN900', range: '鄂尔多斯—包头', pressure: '2.62', flow: '42.6', status: '正常' },
    { section: '蒙西线 DN900', range: '包头—呼和浩特', pressure: '2.48', flow: '38.2', status: '正常' },
    { section: '蒙西线 DN900', range: '呼和浩特—张家口', pressure: '2.31', flow: '30.5', status: '关注' },
    { section: '陕京线 DN1000', range: '靖边—朔州', pressure: '3.60', flow: '56.8', status: '正常' },
    { section: '陕京线 DN1000', range: '朔州—石家庄', pressure: '3.42', flow: '48.6', status: '正常' },
  ],
  detailColumns: [
    { prop: 'valve', label: '站场' },
    { prop: 'pressure', label: '进出口压力', width: 120 },
    { prop: 'temp', label: '温度(℃)', width: 90 },
    { prop: 'comm', label: '通信', width: 90 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { valve: '鄂尔多斯首站', pressure: '6.80 / 6.72', temp: '18.2', comm: '光纤', status: '正常' },
    { valve: '包头分输', pressure: '5.40 / 5.36', temp: '19.0', comm: '4G', status: '正常' },
    { valve: '张家口压气站', pressure: '1.48 / 1.46', temp: '19.8', comm: '光纤', status: '关注' },
    { valve: '石家庄分输', pressure: '3.60 / 3.56', temp: '20.1', comm: '4G', status: '正常' },
    { valve: '北京门站', pressure: '1.56 / 1.54', temp: '20.4', comm: '光纤', status: '正常' },
  ],
};

const load: PageSeed = {
  key: 'load',
  pageId: 'page-gas-load',
  title: '用气负荷',
  subtitle: '居民、商业、工业与 CNG 负荷分布',
  menuKey: 'load',
  icon: 'mdi:chart-timeline-variant',
  kpi: [
    { label: '当前负荷', value: '68', unit: '%', trend: '+5.4%', color: '#39D6F6', decor: 'ring' },
    { label: '今日峰值', value: '52.3', unit: '万m³', trend: '16:20', color: '#F5A623', decor: 'bars' },
    { label: '居民用户', value: '12.8', unit: '万户', trend: '+126', color: '#2BD9B0', decor: 'wave' },
    { label: '工商业', value: '1,260', unit: '户', trend: '+8', color: '#7EC8FF', decor: 'spark' },
  ],
  mix: [
    { name: '居民', value: 42 },
    { name: '商业', value: 21 },
    { name: '工业', value: 31 },
    { name: '发电', value: 6 },
  ],
  trend: {
    categories: ['00', '04', '08', '12', '16', '20', '24'],
    series: [{ name: '负荷', data: [31, 28, 42, 48, 52, 46, 36] }],
  },
  rank: {
    categories: ['00-04', '04-08', '08-12', '12-16', '16-20', '20-24'],
    series: [{ name: '负荷', data: [28, 26, 41, 48, 52, 44] }],
  },
  listColumns: [
    { prop: 'user', label: '用户/区域' },
    { prop: 'type', label: '类型', width: 90 },
    { prop: 'load', label: '负荷(万m³)', width: 110 },
    { prop: 'ratio', label: '占比', width: 80 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { user: '北苑居民区', type: '居民', load: '8.6', ratio: '20.1%', status: '正常' },
    { user: '中央商务区', type: '商业', load: '5.2', ratio: '12.2%', status: '正常' },
    { user: '经开区 A 区', type: '工业', load: '12.4', ratio: '29.1%', status: '关注' },
    { user: '热电厂', type: '发电', load: '6.8', ratio: '15.9%', status: '正常' },
    { user: 'CNG 一站', type: 'CNG', load: '3.1', ratio: '7.3%', status: '正常' },
  ],
  detailColumns: [
    { prop: 'hour', label: '时段', width: 90 },
    { prop: 'load', label: '负荷(万m³)', width: 110 },
    { prop: 'peak', label: '峰值(万m³)', width: 110 },
    { prop: 'weather', label: '气温(℃)', width: 90 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { hour: '00-04', load: '28', peak: '31', weather: '3', status: '正常' },
    { hour: '04-08', load: '26', peak: '29', weather: '2', status: '正常' },
    { hour: '08-12', load: '41', peak: '44', weather: '8', status: '正常' },
    { hour: '12-16', load: '48', peak: '50', weather: '11', status: '关注' },
    { hour: '16-20', load: '52', peak: '52.3', weather: '9', status: '关注' },
  ],
};

const safety: PageSeed = {
  key: 'safety',
  pageId: 'page-gas-safety',
  title: '安全报警',
  subtitle: '可燃气体、超压、泄漏与第三方施工',
  menuKey: 'safety',
  icon: 'mdi:alert-octagon-outline',
  kpi: [
    { label: '今日报警', value: '6', unit: '起', trend: '+2', color: '#F0483E', decor: 'ring' },
    { label: '未处置', value: '2', unit: '起', trend: '超时 0', color: '#F5A623', decor: 'bars' },
    { label: '可燃气体', value: '1', unit: '起', trend: '已确认', color: '#FFB020', decor: 'wave' },
    { label: '超压报警', value: '0', unit: '起', trend: '无', color: '#2BD9B0', decor: 'spark' },
  ],
  mix: [
    { name: '泄漏', value: 2 },
    { name: '超压', value: 1 },
    { name: '第三方', value: 1 },
    { name: '设备', value: 2 },
  ],
  trend: {
    categories: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
    series: [{ name: '报警数', data: [4, 3, 6, 2, 5, 1, 3] }],
  },
  rank: {
    categories: ['北门站', '东门站', '西门站', '南门站', '储罐区'],
    series: [{ name: '报警数', data: [2, 1, 2, 0, 1] }],
  },
  listColumns: [
    { prop: 'time', label: '时间', width: 80 },
    { prop: 'point', label: '点位' },
    { prop: 'type', label: '类型', width: 100 },
    { prop: 'level', label: '等级', width: 80, type: 'tag', tagMap: STATUS_TAG },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { time: '09:42', point: '储罐区 T-102', type: '可燃气体', level: '告警', status: '待处理' },
    { time: '09:05', point: '北门站调压橇', type: '超压', level: '预警', status: '完成' },
    { time: '08:31', point: '南线阀室', type: '第三方施工', level: '关注', status: '进行中' },
    { time: '07:50', point: '压缩机房', type: '设备故障', level: '预警', status: '完成' },
    { time: '07:12', point: '东门站计量橇', type: '泄漏', level: '告警', status: '完成' },
  ],
  detailColumns: [
    { prop: 'time', label: '时间', width: 80 },
    { prop: 'action', label: '处置动作' },
    { prop: 'owner', label: '处置人', width: 90 },
    { prop: 'duration', label: '耗时', width: 80 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { time: '09:42', action: '现场确认为法兰微漏，已紧固', owner: '王强', duration: '12 min', status: '进行中' },
    { time: '09:05', action: '调压橇超压，已自动放散', owner: '李伟', duration: '6 min', status: '完成' },
    { time: '08:31', action: '第三方施工已布控，安排旁站', owner: '赵敏', duration: '—', status: '进行中' },
    { time: '07:50', action: '压缩机房温度高，已切换备用', owner: '周涛', duration: '18 min', status: '完成' },
    { time: '07:12', action: '计量橇泄漏，已更换密封', owner: '陈晨', duration: '24 min', status: '完成' },
  ],
};

const efficiency: PageSeed = {
  key: 'efficiency',
  pageId: 'page-gas-efficiency',
  title: '能效分析',
  subtitle: '供销差、管损与单位气耗',
  menuKey: 'efficiency',
  icon: 'mdi:gauge-low',
  kpi: [
    { label: '供销差率', value: '1.8', unit: '%', trend: '-0.3%', color: '#2BD9B0', decor: 'ring' },
    { label: '管损率', value: '0.6', unit: '%', trend: '-0.1%', color: '#39D6F6', decor: 'bars' },
    { label: '单位气耗', value: '0.42', unit: 'kWh/m³', trend: '-2.4%', color: '#F5A623', decor: 'wave' },
    { label: '年节能', value: '3.2', unit: '%', trend: '+0.6%', color: '#7EC8FF', decor: 'spark' },
  ],
  mix: [
    { name: '压缩', value: 46 },
    { name: '调压', value: 21 },
    { name: '计量', value: 18 },
    { name: '放散', value: 15 },
  ],
  trend: {
    categories: ['1月', '2月', '3月', '4月', '5月', '6月'],
    series: [{ name: '供销差率', data: [2.4, 2.2, 2.0, 1.9, 1.8, 1.8] }],
  },
  rank: {
    categories: ['北门站', '东门站', '西门站', '南门站', '调压站'],
    series: [{ name: '供销差', data: [0.9, 1.2, 1.8, 2.4, 3.1] }],
  },
  listColumns: [
    { prop: 'station', label: '场站' },
    { prop: 'supply', label: '供气(万m³)', width: 110 },
    { prop: 'sales', label: '售气(万m³)', width: 110 },
    { prop: 'loss', label: '供销差率', width: 90 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { station: '北门站', supply: '12.6', sales: '12.48', loss: '0.9%', status: '正常' },
    { station: '东门站', supply: '10.8', sales: '10.67', loss: '1.2%', status: '正常' },
    { station: '西门站', supply: '9.2', sales: '9.03', loss: '1.8%', status: '关注' },
    { station: '南门站', supply: '6.4', sales: '6.25', loss: '2.4%', status: '关注' },
    { station: '调压站', supply: '3.6', sales: '3.49', loss: '3.1%', status: '预警' },
  ],
  detailColumns: [
    { prop: 'item', label: '能耗项' },
    { prop: 'value', label: '数值', width: 110 },
    { prop: 'unit', label: '单位', width: 100 },
    { prop: 'target', label: '目标', width: 90 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { item: '压缩电耗', value: '18,420', unit: 'kWh', target: '18,000', status: '关注' },
    { item: '调压电耗', value: '3,260', unit: 'kWh', target: '3,200', status: '正常' },
    { item: '计量电耗', value: '1,840', unit: 'kWh', target: '1,900', status: '正常' },
    { item: '放散量', value: '126', unit: 'm³', target: '≤150', status: '正常' },
    { item: '管损量', value: '0.38', unit: '万m³', target: '≤0.40', status: '正常' },
  ],
};

const GAS_PAGES: PageSeed[] = [overview, pipeline, load, safety, efficiency];

function sceneOf(key: string): string {
  return `gas-${key}`;
}

function moduleDefs(page: PageSeed, projectId: string) {
  const url = (dataset: string) =>
    `/api/studio/projects/${encodeURIComponent(projectId)}/data/${encodeURIComponent(page.pageId)}/${dataset}`;
  const copy = PAGE_COPY[page.key] ?? PAGE_COPY.overview;

  return [
    {
      id: `${page.key}-kpi`,
      zone: 'left',
      component: 'FreeStatCard',
      title: '核心指标',
      icon: 'mdi:gauge',
      binding: { type: 'rest', url: url('kpi'), method: 'GET', poll: 15000 },
      options: { columns: 2, gap: 8, layout: 'row', decor: 'auto', height: 250 },
      dataset: 'kpi',
    },
    {
      id: `${page.key}-mix`,
      zone: 'left',
      component: 'FreeChart',
      title: copy.mix,
      icon: 'mdi:chart-donut-variant',
      binding: { type: 'rest', url: url('mix'), method: 'GET', poll: 30000 },
      options: { chartType: 'ring', showLegend: true, centerText: copy.mixCenter, height: 300 },
      dataset: 'mix',
    },
    {
      id: `${page.key}-trend-left`,
      zone: 'left',
      component: 'FreeChart',
      title: '趋势分析',
      icon: 'mdi:chart-line',
      binding: { type: 'rest', url: url('trend'), method: 'GET', poll: 30000 },
      options: { chartType: 'line', showLegend: true },
      dataset: 'trend',
    },
    {
      id: `${page.key}-map`,
      zone: 'center',
      component: 'IndustryScene',
      title: page.subtitle,
      icon: 'mdi:map-outline',
      binding: { type: 'rest', url: url('map'), method: 'GET', poll: 20000 },
      options: { industry: sceneOf(page.key), title: page.subtitle },
      dataset: 'map',
    },
    {
      id: `${page.key}-rank`,
      zone: 'right',
      component: 'FreeChart',
      title: copy.rank,
      icon: 'mdi:chart-bar',
      binding: { type: 'rest', url: url('rank'), method: 'GET', poll: 30000 },
      options: { chartType: 'bar', showLegend: false, height: 260 },
      dataset: 'rank',
    },
    {
      id: `${page.key}-mix-bars`,
      zone: 'right',
      component: 'FreeChart',
      title: '构成对比',
      icon: 'mdi:chart-bar',
      binding: { type: 'rest', url: url('mix'), method: 'GET', poll: 30000 },
      options: { chartType: 'hbar', showLegend: false, height: 260 },
      dataset: 'mix',
    },
    {
      id: `${page.key}-list`,
      zone: 'right',
      component: 'FreeTable',
      title: copy.list,
      icon: 'mdi:alert-outline',
      binding: { type: 'rest', url: url('list'), method: 'GET', poll: 15000 },
      options: { columns: page.listColumns, fontSize: 12, variant: 'table', pageSize: 8 },
      dataset: 'list',
    },
    {
      id: `${page.key}-detail`,
      zone: 'bottom',
      component: 'FreeTable',
      title: copy.detail,
      icon: 'mdi:table-large',
      binding: { type: 'rest', url: url('detail'), method: 'GET', poll: 30000 },
      options: { columns: page.detailColumns, fontSize: 12, variant: 'table', pageSize: 5 },
      dataset: 'detail',
    },
  ];
}

export function buildGasPages(projectId: string): Array<Record<string, unknown>> {
  return GAS_PAGES.map((p) => {
    const modules = moduleDefs(p, projectId);
    return {
      id: p.pageId,
      title: p.title,
      menuKey: p.menuKey,
      path: `/screen/gas/${p.key}`,
      menu: MENUS,
      layout: 'screen-main',
      theme: GAS_THEME,
      polling: { enabled: false, interval: 5000 },
      regions: modules.map((m) => ({
        id: m.id,
        zone: m.zone,
        component: m.component,
        title: m.title,
        icon: m.icon,
        binding: m.binding,
        options: m.options,
      })),
    };
  });
}

export function buildGasManifestPages(projectId: string) {
  return GAS_PAGES.map((p) => ({
    pageId: p.pageId,
    key: p.key,
    title: p.title,
    subtitle: p.subtitle,
    menuKey: p.menuKey,
    route: `/screen/gas/${p.key}`,
    modules: moduleDefs(p, projectId).map((m) => ({
      moduleId: m.id,
      title: m.title,
      component: m.component,
      zone: m.zone,
      dataset: m.dataset,
      binding: m.binding,
    })),
  }));
}

export function buildGasDatasets(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of GAS_PAGES) {
    out[`${p.pageId}:kpi`] = { items: p.kpi };
    out[`${p.pageId}:mix`] = p.mix;
    out[`${p.pageId}:mixTable`] = buildMixDetail(p.mix);
    out[`${p.pageId}:map`] = { nodes: GAS_MAP_NODES[p.key] ?? [] };
    out[`${p.pageId}:trend`] = p.trend;
    out[`${p.pageId}:rank`] = p.rank;
    out[`${p.pageId}:list`] = { list: p.list };
    out[`${p.pageId}:detail`] = { list: p.detail };
  }
  return out;
}

export function buildGasBusinessCollections(): StudioBusinessCollection[] {
  return GAS_PAGES.map((p) => {
    const copy = PAGE_COPY[p.key] ?? PAGE_COPY.overview;
    return {
      id: `col-gas-${p.key}`,
      pageId: p.pageId,
      pageTitle: p.title,
      moduleId: `records-${p.key}`,
      title: copy.list,
      columns: p.listColumns as Array<Record<string, unknown>>,
      rows: p.list as Array<Record<string, unknown>>,
      updatedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
    };
  });
}
