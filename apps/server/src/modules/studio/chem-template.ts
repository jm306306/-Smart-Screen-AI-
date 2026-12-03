/**
 * 智慧化工园区 · 行业项目模板（5 页面 / 30 数据源）
 *
 * 第三套模板，用于验证「一键创建」不是只对林牧业、天然气写死：
 * 页面清单、KPI 口径、主视觉场景、业务台账、后台集合全部按化工园区重新定义。
 */

import type { PageSeed, StudioBusinessCollection } from './forest-template';
import { MIX_DETAIL_COLUMNS, buildMixDetail } from './studio-density';

const STATUS_TAG = {
  正常: { text: '正常', color: '#2BD9B0' },
  关注: { text: '关注', color: '#F5A623' },
  预警: { text: '预警', color: '#FFB020' },
  告警: { text: '告警', color: '#F0483E' },
  离线: { text: '离线', color: '#7A8FA6' },
};

const MENUS = [
  { key: 'overview', label: '园区总览', icon: 'mdi:factory' },
  { key: 'hazard', label: '危险源', icon: 'mdi:radioactive' },
  { key: 'corridor', label: '管廊监测', icon: 'mdi:pipe' },
  { key: 'env', label: '环保监测', icon: 'mdi:air-filter' },
  { key: 'energy', label: '能耗分析', icon: 'mdi:lightning-bolt-outline' },
];

const CHEM_THEME = {
  id: 'chem-amber',
  name: '化工琥珀',
  tokens: {
    primary: '#B8742A',
    accent: '#F5B44A',
    background: 'linear-gradient(135deg, #0A0A0C 0%, #14100C 48%, #1B140D 100%)',
    panelBg: 'rgba(22, 18, 14, 0.94)',
    textColor: '#FFF6E8',
    textSecondary: '#C9B49A',
    borderColor: 'rgba(245, 180, 74, 0.28)',
    borderRadius: 8,
    backgroundImage:
      'radial-gradient(ellipse at 50% 0%, rgba(184,116,42,0.20) 0%, transparent 56%), radial-gradient(ellipse at 82% 92%, rgba(245,180,74,0.10) 0%, transparent 48%)',
    titleColor: '#FFFFFF',
    headerGradient: 'linear-gradient(90deg, rgba(184,116,42,0.42) 0%, rgba(245,180,74,0.14) 52%, transparent 100%)',
    panelOpacity: 0.94,
    panelShadow: '0 8px 32px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.05)',
    glowColor: 'rgba(245, 180, 74, 0.55)',
    chartPalette: ['#F5B44A', '#FFD98A', '#B8742A', '#2BD9B0', '#5FA8FF', '#F0483E', '#9B8CFF'],
  },
};

const PAGE_COPY: Record<string, { mix: string; mixCenter: string; list: string; detail: string; rank: string }> = {
  overview: { mix: '园区企业类型', mixCenter: '企业', list: '园区实时报警', detail: '企业排放台账', rank: '各片区用能' },
  hazard: { mix: '危险源等级', mixCenter: '危险源', list: '重大危险源告警', detail: '危险源巡检台账', rank: '各罐区储量' },
  corridor: { mix: '管廊介质', mixCenter: '介质', list: '管廊异常', detail: '管廊巡检台账', rank: '各段管廊温度' },
  env: { mix: '污染物类型', mixCenter: '排放', list: '环保超标预警', detail: '在线监测台账', rank: '各排口 COD' },
  energy: { mix: '能源结构', mixCenter: '能耗', list: '能耗异常', detail: '分项计量台账', rank: '各片区能耗' },
};

const CHEM_MAP_NODES: Record<string, Array<{ name: string; x: number; y: number; status: string }>> = {
  overview: [
    { name: '乙烯装置 1#', x: 300, y: 184, status: 'ok' },
    { name: '甲醇罐区', x: 380, y: 800, status: 'warn' },
    { name: '污水处理厂', x: 610, y: 945, status: 'ok' },
  ],
  hazard: [
    { name: '1# 液氨球罐', x: 300, y: 184, status: 'warn' },
    { name: '2# 甲醇储罐', x: 380, y: 800, status: 'ok' },
    { name: '3# 氯气瓶组', x: 610, y: 945, status: 'fault' },
  ],
  corridor: [
    { name: '北段管廊', x: 300, y: 330, status: 'ok' },
    { name: '中段管廊', x: 300, y: 620, status: 'warn' },
    { name: '南段管廊', x: 300, y: 790, status: 'ok' },
  ],
  env: [
    { name: '1# CEMS 排口', x: 300, y: 184, status: 'ok' },
    { name: '西排口 COD', x: 300, y: 514, status: 'warn' },
    { name: '厂界 VOC 站', x: 610, y: 945, status: 'ok' },
  ],
  energy: [
    { name: '35kV 主变', x: 300, y: 184, status: 'ok' },
    { name: '蒸汽计量点', x: 380, y: 800, status: 'ok' },
    { name: '空压站', x: 610, y: 945, status: 'ok' },
  ],
};

const overview: PageSeed = {
  key: 'overview',
  pageId: 'page-chem-home',
  title: '园区总览',
  subtitle: '企业、装置、罐区与公用工程一张图',
  menuKey: 'overview',
  icon: 'mdi:factory',
  kpi: [
    { label: '园区企业', value: '38', unit: '家', trend: '+2 家', color: '#F5B44A', decor: 'ring' },
    { label: '今日产值', value: '2168', unit: '万元', trend: '+4.6%', color: '#2BD9B0', decor: 'bars' },
    { label: '在岗人数', value: '6420', unit: '人', trend: '稳定', color: '#5FA8FF', decor: 'wave' },
    { label: '今日报警', value: '3', unit: '起', trend: '待处置 2', color: '#F0483E', decor: 'spark' },
  ],
  mix: [
    { name: '精细化工', value: 34 },
    { name: '基础化工', value: 28 },
    { name: '新材料', value: 22 },
    { name: '公用工程', value: 16 },
  ],
  trend: {
    categories: ['00', '04', '08', '12', '16', '20', '24'],
    series: [{ name: '用能负荷', data: [62, 58, 71, 86, 92, 88, 70] }],
  },
  rank: {
    categories: ['东片区', '西片区', '南片区', '北片区', '公用区'],
    series: [{ name: '用能', data: [32.6, 28.8, 21.2, 16.4, 9.6] }],
  },
  listColumns: [
    { prop: 'area', label: '片区' },
    { prop: 'company', label: '企业' },
    { prop: 'level', label: '等级' },
    { prop: 'time', label: '时间', width: 90 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { area: '东片区', company: '华强化工', level: '一般', time: '09:12', status: '正常' },
    { area: '西片区', company: '瑞新材料', level: '较大', time: '09:40', status: '关注' },
    { area: '南片区', company: '恒源精化', level: '重大', time: '10:06', status: '预警' },
    { area: '北片区', company: '中科树脂', level: '一般', time: '10:25', status: '正常' },
    { area: '公用区', company: '园区热力', level: '一般', time: '10:48', status: '正常' },
  ],
  detailColumns: [
    { prop: 'company', label: '企业' },
    { prop: 'cod', label: 'COD(mg/L)', width: 110 },
    { prop: 'so2', label: 'SO₂(mg/m³)', width: 110 },
    { prop: 'voc', label: 'VOC(mg/m³)', width: 110 },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { company: '华强化工', cod: 42, so2: 18, voc: 0.6, status: '正常' },
    { company: '瑞新材料', cod: 56, so2: 24, voc: 0.9, status: '关注' },
    { company: '恒源精化', cod: 78, so2: 31, voc: 1.4, status: '预警' },
    { company: '中科树脂', cod: 38, so2: 15, voc: 0.5, status: '正常' },
    { company: '园区热力', cod: 46, so2: 22, voc: 0.7, status: '正常' },
  ],
};

const hazard: PageSeed = {
  key: 'hazard',
  pageId: 'page-chem-hazard',
  title: '重大危险源',
  subtitle: '液氨、甲醇、氯气储罐与分级管控',
  menuKey: 'hazard',
  icon: 'mdi:radioactive',
  kpi: [
    { label: '重大危险源', value: '12', unit: '处', trend: '一级 2 处', color: '#F0483E', decor: 'spark' },
    { label: '液氨储量', value: '86', unit: 't', trend: '-4.2%', color: '#F5B44A', decor: 'wave' },
    { label: '甲醇储量', value: '1420', unit: 'm³', trend: '+2.1%', color: '#5FA8FF', decor: 'bars' },
    { label: '今日巡检', value: '96', unit: '%', trend: '完成 24/25', color: '#2BD9B0', decor: 'ring' },
  ],
  mix: [
    { name: '一级', value: 2 },
    { name: '二级', value: 3 },
    { name: '三级', value: 4 },
    { name: '四级', value: 3 },
  ],
  trend: {
    categories: ['00', '04', '08', '12', '16', '20', '24'],
    series: [{ name: '液氨球罐压力', data: [1.42, 1.39, 1.45, 1.51, 1.48, 1.44, 1.40] }],
  },
  rank: {
    categories: ['1#液氨', '2#甲醇', '3#氯气', '4#汽油', '5#丙酮'],
    series: [{ name: '储量', data: [86, 74, 52, 46, 38] }],
  },
  listColumns: [
    { prop: 'source', label: '危险源' },
    { prop: 'level', label: '等级' },
    { prop: 'value', label: '实测' },
    { prop: 'threshold', label: '阈值' },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { source: '1# 液氨球罐', level: '一级', value: '1.48 MPa', threshold: '1.60 MPa', status: '关注' },
    { source: '2# 甲醇储罐', level: '二级', value: '74%', threshold: '85%', status: '正常' },
    { source: '3# 氯气瓶组', level: '一级', value: '0.82 ppm', threshold: '1.00 ppm', status: '预警' },
    { source: '4# 汽油罐区', level: '三级', value: '46%', threshold: '90%', status: '正常' },
    { source: '5# 丙酮储罐', level: '四级', value: '38%', threshold: '85%', status: '正常' },
  ],
  detailColumns: [
    { prop: 'time', label: '时间', width: 90 },
    { prop: 'source', label: '危险源' },
    { prop: 'inspector', label: '巡检人' },
    { prop: 'result', label: '结论' },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { time: '08:20', source: '1# 液氨球罐', inspector: '张伟', result: '压力正常', status: '正常' },
    { time: '09:05', source: '2# 甲醇储罐', inspector: '李娜', result: '液位偏高', status: '关注' },
    { time: '09:40', source: '3# 氯气瓶组', inspector: '王强', result: '轻微泄漏', status: '预警' },
    { time: '10:15', source: '4# 汽油罐区', inspector: '赵敏', result: '正常', status: '正常' },
    { time: '10:50', source: '5# 丙酮储罐', inspector: '陈磊', result: '正常', status: '正常' },
  ],
};

const corridor: PageSeed = {
  key: 'corridor',
  pageId: 'page-chem-corridor',
  title: '管廊监测',
  subtitle: '园区公共管廊、介质流向与管段状态',
  menuKey: 'corridor',
  icon: 'mdi:pipe',
  kpi: [
    { label: '管廊总长', value: '18.6', unit: 'km', trend: '覆盖 5 片区', color: '#F5B44A', decor: 'ring' },
    { label: '在线管段', value: '246', unit: '段', trend: '在线率 98.4%', color: '#2BD9B0', decor: 'bars' },
    { label: '管廊温度', value: '42', unit: '℃', trend: '+3℃', color: '#F0483E', decor: 'wave' },
    { label: '今日巡线', value: '14', unit: '次', trend: '完成 13', color: '#5FA8FF', decor: 'spark' },
  ],
  mix: [
    { name: '蒸汽', value: 32 },
    { name: '工艺物料', value: 28 },
    { name: '工业气体', value: 22 },
    { name: '污水', value: 18 },
  ],
  trend: {
    categories: ['00', '04', '08', '12', '16', '20', '24'],
    series: [{ name: '管廊温度', data: [31, 30, 34, 40, 42, 39, 35] }],
  },
  rank: {
    categories: ['北段', '中段', '南段', '东段', '西段'],
    series: [{ name: '温度', data: [38, 45, 36, 41, 39] }],
  },
  listColumns: [
    { prop: 'section', label: '管段' },
    { prop: 'medium', label: '介质' },
    { prop: 'temp', label: '温度(℃)' },
    { prop: 'pressure', label: '压力(MPa)' },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { section: '北段 A-01', medium: '蒸汽', temp: 38, pressure: 1.2, status: '正常' },
    { section: '中段 B-03', medium: '工艺物料', temp: 45, pressure: 0.9, status: '关注' },
    { section: '南段 C-02', medium: '工业气体', temp: 36, pressure: 1.6, status: '正常' },
    { section: '东段 D-05', medium: '污水', temp: 41, pressure: 0.4, status: '预警' },
    { section: '西段 E-04', medium: '蒸汽', temp: 39, pressure: 1.1, status: '正常' },
  ],
  detailColumns: [
    { prop: 'time', label: '时间', width: 90 },
    { prop: 'section', label: '管段' },
    { prop: 'inspector', label: '巡线人' },
    { prop: 'issue', label: '发现问题' },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { time: '08:10', section: '北段 A-01', inspector: '刘洋', issue: '保温层完好', status: '正常' },
    { time: '09:00', section: '中段 B-03', inspector: '周涛', issue: '支架位移', status: '关注' },
    { time: '09:45', section: '南段 C-02', inspector: '孙倩', issue: '无', status: '正常' },
    { time: '10:20', section: '东段 D-05', inspector: '吴磊', issue: '轻微渗漏', status: '预警' },
    { time: '10:55', section: '西段 E-04', inspector: '郑敏', issue: '无', status: '正常' },
  ],
};

const env: PageSeed = {
  key: 'env',
  pageId: 'page-chem-env',
  title: '环保监测',
  subtitle: '废气、废水、厂界 VOC 与在线监测',
  menuKey: 'env',
  icon: 'mdi:air-filter',
  kpi: [
    { label: '废气排口', value: '16', unit: '个', trend: '在线 16', color: '#F5B44A', decor: 'ring' },
    { label: '废水排口', value: '8', unit: '个', trend: '在线 8', color: '#5FA8FF', decor: 'bars' },
    { label: '今日超标', value: '1', unit: '次', trend: '已处置', color: '#F0483E', decor: 'spark' },
    { label: '厂界 VOC', value: '0.42', unit: 'mg/m³', trend: '达标', color: '#2BD9B0', decor: 'wave' },
  ],
  mix: [
    { name: 'SO₂', value: 28 },
    { name: 'NOx', value: 24 },
    { name: '颗粒物', value: 22 },
    { name: 'VOC', value: 26 },
  ],
  trend: {
    categories: ['00', '04', '08', '12', '16', '20', '24'],
    series: [{ name: 'COD 排放', data: [38, 36, 42, 48, 46, 40, 37] }],
  },
  rank: {
    categories: ['东排口', '西排口', '南排口', '北排口', '总排口'],
    series: [{ name: 'COD', data: [56, 48, 42, 38, 34] }],
  },
  listColumns: [
    { prop: 'point', label: '监测点' },
    { prop: 'factor', label: '因子' },
    { prop: 'value', label: '实测' },
    { prop: 'limit', label: '限值' },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { point: '东排口 CEMS', factor: 'SO₂', value: '18 mg/m³', limit: '50', status: '正常' },
    { point: '西排口 COD', factor: 'COD', value: '56 mg/L', limit: '60', status: '关注' },
    { point: '南排口', factor: '氨氮', value: '4.2 mg/L', limit: '5', status: '预警' },
    { point: '北排口', factor: '颗粒物', value: '12 mg/m³', limit: '30', status: '正常' },
    { point: '厂界 VOC', factor: 'VOC', value: '0.46 mg/m³', limit: '2.0', status: '正常' },
  ],
  detailColumns: [
    { prop: 'time', label: '时间', width: 90 },
    { prop: 'point', label: '监测点' },
    { prop: 'factor', label: '因子' },
    { prop: 'value', label: '实测' },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { time: '08:00', point: '东排口 CEMS', factor: 'SO₂', value: '17 mg/m³', status: '正常' },
    { time: '09:00', point: '西排口 COD', factor: 'COD', value: '54 mg/L', status: '关注' },
    { time: '10:00', point: '南排口', factor: '氨氮', value: '4.1 mg/L', status: '预警' },
    { time: '11:00', point: '北排口', factor: '颗粒物', value: '13 mg/m³', status: '正常' },
    { time: '12:00', point: '厂界 VOC', factor: 'VOC', value: '0.44 mg/m³', status: '正常' },
  ],
};

const energy: PageSeed = {
  key: 'energy',
  pageId: 'page-chem-energy',
  title: '能耗分析',
  subtitle: '电、蒸汽、水、氮气分项计量与能效',
  menuKey: 'energy',
  icon: 'mdi:lightning-bolt-outline',
  kpi: [
    { label: '今日用电', value: '186', unit: 'MWh', trend: '+5.2%', color: '#F5B44A', decor: 'ring' },
    { label: '蒸汽消耗', value: '1420', unit: 't', trend: '+3.4%', color: '#5FA8FF', decor: 'bars' },
    { label: '单位产值能耗', value: '0.086', unit: 'tce/万元', trend: '-1.8%', color: '#2BD9B0', decor: 'wave' },
    { label: '峰谷电占比', value: '31', unit: '%', trend: '可优化', color: '#F0483E', decor: 'spark' },
  ],
  mix: [
    { name: '电力', value: 38 },
    { name: '蒸汽', value: 30 },
    { name: '水', value: 18 },
    { name: '氮气', value: 14 },
  ],
  trend: {
    categories: ['00', '04', '08', '12', '16', '20', '24'],
    series: [{ name: '用电负荷', data: [120, 108, 142, 176, 186, 168, 138] }],
  },
  rank: {
    categories: ['东片区', '西片区', '南片区', '北片区', '公用区'],
    series: [{ name: '能耗', data: [56, 48, 38, 28, 16] }],
  },
  listColumns: [
    { prop: 'area', label: '片区' },
    { prop: 'item', label: '能源' },
    { prop: 'value', label: '用量' },
    { prop: 'unit', label: '单位' },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  list: [
    { area: '东片区', item: '电力', value: '56.2', unit: 'MWh', status: '正常' },
    { area: '西片区', item: '蒸汽', value: '48.6', unit: 't', status: '关注' },
    { area: '南片区', item: '电力', value: '38.4', unit: 'MWh', status: '正常' },
    { area: '北片区', item: '氮气', value: '28.6', unit: 'km³', status: '正常' },
    { area: '公用区', item: '水', value: '16.8', unit: 'kt', status: '预警' },
  ],
  detailColumns: [
    { prop: 'time', label: '时间', width: 90 },
    { prop: 'area', label: '片区' },
    { prop: 'item', label: '能源' },
    { prop: 'value', label: '用量' },
    { prop: 'status', label: '状态', width: 80, type: 'tag', tagMap: STATUS_TAG },
  ],
  detail: [
    { time: '08:00', area: '东片区', item: '电力', value: '54.6 MWh', status: '正常' },
    { time: '09:00', area: '西片区', item: '蒸汽', value: '47.8 t', status: '关注' },
    { time: '10:00', area: '南片区', item: '电力', value: '37.2 MWh', status: '正常' },
    { time: '11:00', area: '北片区', item: '氮气', value: '27.4 km³', status: '正常' },
    { time: '12:00', area: '公用区', item: '水', value: '16.2 kt', status: '预警' },
  ],
};

const CHEM_PAGES: PageSeed[] = [overview, hazard, corridor, env, energy];

function sceneOf(key: string): string {
  return key === 'corridor' ? 'chem-corridor' : `chem-${key}`;
}

function moduleDefs(page: PageSeed, projectId: string) {
  const url = (dataset: string) =>
    `/api/studio/projects/${encodeURIComponent(projectId)}/data/${encodeURIComponent(page.pageId)}/${dataset}`;
  const copy = PAGE_COPY[page.key] ?? PAGE_COPY.overview;
  return [
    { id: `${page.key}-kpi`, zone: 'left', component: 'FreeStatCard', title: '核心指标', icon: 'mdi:gauge', binding: { type: 'rest', url: url('kpi'), method: 'GET', poll: 15000 }, options: { columns: 2, gap: 8, layout: 'row', decor: 'auto', height: 250 }, dataset: 'kpi' },
    { id: `${page.key}-mix`, zone: 'left', component: 'FreeChart', title: copy.mix, icon: 'mdi:chart-donut-variant', binding: { type: 'rest', url: url('mix'), method: 'GET', poll: 30000 }, options: { chartType: 'ring', showLegend: true, centerText: copy.mixCenter, height: 300 }, dataset: 'mix' },
    { id: `${page.key}-trend-left`, zone: 'left', component: 'FreeChart', title: '趋势分析', icon: 'mdi:chart-line', binding: { type: 'rest', url: url('trend'), method: 'GET', poll: 30000 }, options: { chartType: 'line', showLegend: true }, dataset: 'trend' },
    { id: `${page.key}-map`, zone: 'center', component: 'IndustryScene', title: page.subtitle, icon: 'mdi:map-outline', binding: { type: 'rest', url: url('map'), method: 'GET', poll: 20000 }, options: { industry: sceneOf(page.key), title: page.subtitle }, dataset: 'map' },
    { id: `${page.key}-rank`, zone: 'right', component: 'FreeChart', title: copy.rank, icon: 'mdi:chart-bar', binding: { type: 'rest', url: url('rank'), method: 'GET', poll: 30000 }, options: { chartType: 'bar', showLegend: false, height: 260 }, dataset: 'rank' },
    { id: `${page.key}-mix-bars`, zone: 'right', component: 'FreeChart', title: '构成对比', icon: 'mdi:chart-bar', binding: { type: 'rest', url: url('mix'), method: 'GET', poll: 30000 }, options: { chartType: 'hbar', showLegend: false, height: 260 }, dataset: 'mix' },
    { id: `${page.key}-list`, zone: 'right', component: 'FreeTable', title: copy.list, icon: 'mdi:alert-outline', binding: { type: 'rest', url: url('list'), method: 'GET', poll: 15000 }, options: { columns: page.listColumns, fontSize: 12, variant: 'table', pageSize: 8 }, dataset: 'list' },
    { id: `${page.key}-detail`, zone: 'bottom', component: 'FreeTable', title: copy.detail, icon: 'mdi:table-large', binding: { type: 'rest', url: url('detail'), method: 'GET', poll: 30000 }, options: { columns: page.detailColumns, fontSize: 12, variant: 'table', pageSize: 10 }, dataset: 'detail' },
  ];
}

export function buildChemPages(projectId: string): Array<Record<string, unknown>> {
  return CHEM_PAGES.map((p) => ({
    id: p.pageId,
    title: p.title,
    menuKey: p.menuKey,
    path: `/screen/chem/${p.key}`,
    menu: MENUS,
    layout: 'screen-main',
    theme: CHEM_THEME,
    polling: { enabled: false, interval: 5000 },
    regions: moduleDefs(p, projectId).map((m) => ({
      id: m.id,
      zone: m.zone,
      component: m.component,
      title: m.title,
      icon: m.icon,
      binding: m.binding,
      options: m.options,
    })),
  }));
}

export function buildChemManifestPages(projectId: string) {
  return CHEM_PAGES.map((p) => ({
    pageId: p.pageId,
    key: p.key,
    title: p.title,
    subtitle: p.subtitle,
    menuKey: p.menuKey,
    route: `/screen/chem/${p.key}`,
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

export function buildChemDatasets(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of CHEM_PAGES) {
    out[`${p.pageId}:kpi`] = { items: p.kpi };
    out[`${p.pageId}:mix`] = p.mix;
    out[`${p.pageId}:mixTable`] = buildMixDetail(p.mix);
    out[`${p.pageId}:map`] = { nodes: CHEM_MAP_NODES[p.key] ?? [] };
    out[`${p.pageId}:trend`] = p.trend;
    out[`${p.pageId}:rank`] = p.rank;
    out[`${p.pageId}:list`] = { list: p.list };
    out[`${p.pageId}:detail`] = { list: p.detail };
  }
  return out;
}

export function buildChemBusinessCollections(): StudioBusinessCollection[] {
  return CHEM_PAGES.map((p) => {
    const copy = PAGE_COPY[p.key] ?? PAGE_COPY.overview;
    return {
      id: `col-chem-${p.key}`,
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
