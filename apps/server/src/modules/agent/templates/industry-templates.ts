/**
 * P1 · 行业模板资产库 —— 项目级一键生成骨架
 *
 * 每个行业模板 = 一套可落地的"项目级配置"：主题 + 布局 + 配比 + 头部菜单 + 首页总览骨架。
 * 配合 PAGE_TEMPLATES（页面级高频模板）使用：
 *   - 行业模板决定"这个行业长什么样"（主题/菜单/首页）；
 *   - 页面模板决定"每个页面放什么模块"（运行/视频/诊断/安防）。
 *
 * 使用方式（agent 侧）：
 *  1) 命中行业意图（"做个智慧交通/水务/校园…"）时，注入对应行业模板骨架；
 *  2) 要求 AI 按项目语境微调（项目名/站点/指标），调用 config_generate 落库；
 *  3) 落库后调用 assets 沉淀（sinkPage），并把整套行业模板登记为资产（越用越聪明）。
 *
 * 只引用开源通用渲染组件（FreeStatCard/FreeChart/FreeTable/FreeMap/FreeImage/FreeText），
 * 不依赖任何客户私有组件 —— 任何行业/任何环境都能渲染。
 */

import { HR_TEMPLATE } from './hr-template';

export interface IndustryPageRegion {
  id: string;
  zone: string;
  component: string;
  /** 标题图标（iconify 名，如 mdi:traffic-light），渲染在标题栏左侧 */
  icon?: string;
  title: string;
  options?: Record<string, unknown>;
  /**
   * 显式数据源。不写就回落到 /api/mock/<模板>/<页>/<区域>（catch-all 假数据）。
   * 有真实接口的行业应在这里声明，保证"新建项目即真实数据"，而不是靠人一条条在后台改。
   */
  binding?: { type: 'rest'; url: string; method?: string; poll?: number };
}

export interface IndustryTemplate {
  /** 行业 key（traffic/water/city/agri/power/…） */
  key: string;
  /** 行业名称（中文，用于工作台展示） */
  name: string;
  /** 适用行业标签（资产检索用，可多标签） */
  industry: string[];
  /** 一句话描述 */
  description: string;
  /** 默认主题 key（THEME_PRESETS 中的 id） */
  theme: string;
  /** 默认布局 key（layout-presets 中的 key） */
  layout: string;
  /** 侧栏配比（左/右/底模块数，如 332 / 422） */
  ratio: string;
  /** 头部菜单（登录后导航） */
  menu: Array<{ key: string; label: string }>;
  /** 项目名建议（AI 生成时可加城市/公司前缀） */
  projectName: string;
  /** 首页总览骨架（8 区：左3 中1 右3 底1） */
  home: {
    title: string;
    regions: IndustryPageRegion[];
  };
  /** 备注 / 行业特色说明（给 AI 的微调提示） */
  notes?: string;
  /** 二级页面（菜单点击可切页；缺省时该项目只有首页） */
  subPages?: Array<{
    menuKey: string;
    title: string;
    layout: string;
    regions: IndustryPageRegion[];
  }>;
}

/** 通用 mock 绑定工具（模拟接口，不依赖真实服务） */
const mock = {
  rest: (path: string, poll?: number) => ({
    type: 'rest',
    url: `/api/mock${path}`,
    method: 'GET',
    ...(poll ? { poll } : {}),
  }),
};

/**
 * 行业模板库（18 大行业 + 通用工业兜底）。
 * 首页均为 8 区骨架：left-top / left-middle / left-bottom / center / right-top / right-middle / right-bottom / bottom。
 */
export const INDUSTRY_TEMPLATES: IndustryTemplate[] = [
  {
    key: 'traffic',
    name: '智慧交通',
    industry: ['交通', 'traffic', '智慧交通'],
    description: '路网运行与信号管控：路网态势、断面流量、信号配时、事件处置、视频卡口',
    theme: 'traffic-blue',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '路网总览' },
      { key: 'run', label: '交通流量' },
      { key: 'video', label: '信号控制' },
      { key: 'diagnosis', label: '事件处置' },
      { key: 'security', label: '视频卡口' },
    ],
    projectName: '智慧交通综合管控平台',
    home: {
      title: '路网运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:traffic-light', title: '路网态势', options: { items: [{ label: '在途车辆', value: '8,623' }, { label: '平均车速', value: '38km/h' }, { label: '拥堵路段', value: 12 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '车流量趋势', options: { chartType: 'line', categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'], series: [{ name: '快速路', data: [420, 860, 680, 620, 700, 950, 880] }, { name: '主干道', data: [260, 520, 430, 400, 450, 610, 560] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '拥堵路段 TOP', options: { variant: 'table', fontSize: 12, pageSize: 6, columns: [{ prop: 'road', label: '路段' }, { prop: 'index', label: '拥堵指数' }, { prop: 'speed', label: '车速' }, { prop: 'level', label: '等级' }], data: [{ road: 'G6 京藏 · 清河', index: 8.6, speed: '12km/h', level: '严重拥堵' }, { road: '东三环 · 国贸', index: 7.8, speed: '16km/h', level: '严重拥堵' }, { road: '西二环 · 复兴门', index: 7.2, speed: '19km/h', level: '拥堵' }, { road: '机场高速 · 五元桥', index: 6.4, speed: '24km/h', level: '缓行' }, { road: '京通快速 · 四惠', index: 5.8, speed: '28km/h', level: '缓行' }, { road: '长安街 · 西单', index: 4.6, speed: '32km/h', level: '基本畅通' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '城市路网 · 快速路 / 主干道 / 高速出入口', options: { industry: 'traffic-overview', title: '城市路网 · 快速路 / 主干道 / 高速出入口' } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '事件构成', options: { chartType: 'pie', series: [{ name: '起', data: [{ name: '事故', value: 9 }, { name: '故障', value: 8 }, { name: '施工', value: 6 }, { name: '管制', value: 4 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:traffic-light', title: '信号运行', options: { items: [{ label: '联网路口', value: '1,842' }, { label: '绿波路段', value: 18 }, { label: '自适应比例', value: '72%' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '重点车辆', options: { variant: 'table', fontSize: 12, pageSize: 6, columns: [{ prop: 'plate', label: '车牌' }, { prop: 'type', label: '类型' }, { prop: 'status', label: '状态' }], data: [{ plate: '京A·12345', type: '公交', status: '正常' }, { plate: '京B·67890', type: '危化品', status: '监控中' }, { plate: '京C·24680', type: '渣土车', status: '告警' }, { plate: '京D·13579', type: '校车', status: '正常' }, { plate: '京E·97531', type: '冷链', status: '正常' }, { plate: '京F·86420', type: '网约车', status: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时进出城流量', options: { chartType: 'bar', categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'], series: [{ name: '进城', data: [320, 610, 380, 300, 340, 560, 540] }, { name: '出城', data: [280, 420, 360, 320, 390, 620, 700] }] } },
      ],
    },
    notes: '路网用 route 色带画环线/主干/放射，立交用 gate 块，断面用节点；拥堵段用 bus 块叠色',
  },
  {
    key: 'water',
    name: '智慧水务',
    industry: ['水务', 'water', '供水', '排水'],
    description: '供水排水运行：管网压力、水质监测、泵站调度、漏损分析、用水态势',
    theme: 'water-cyan',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧水务管控平台',
    home: {
      title: '供水运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:water-pump', title: '供水态势', options: { items: [{ label: '日供水', value: '86.4万m³' }, { label: '供水压力', value: '0.32MPa' }, { label: '漏损率', value: '8.2%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '供水趋势', options: { chartType: 'line', categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'], series: [{ name: '万m³', data: [72, 78, 85, 90, 86, 82, 88] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '泵站运行', options: { variant: 'table', fontSize: 12, pageSize: 5, columns: [{ prop: 'name', label: '泵站' }, { prop: 'flow', label: '流量' }, { prop: 'press', label: '出口压力' }, { prop: 'status', label: '状态' }], data: [{ name: '城北加压站', flow: '1.24万m³', press: '0.46MPa', status: '正常' }, { name: '中环加压站', flow: '0.98万m³', press: '0.45MPa', status: '正常' }, { name: '城南加压站', flow: '0.62万m³', press: '0.43MPa', status: '正常' }, { name: '西郊泵站', flow: '0.41万m³', press: '0.38MPa', status: '告警' }, { name: '东坝泵站', flow: '0.55万m³', press: '0.44MPa', status: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '城市供水 · 水源 / 水厂 / 主干环 / DMA', options: { industry: 'water-overview', title: '城市供水 · 水源 / 水厂 / 主干环 / DMA' } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '水质等级', options: { chartType: 'pie', series: [{ name: '点', data: [{ name: '优', value: 148 }, { name: '良', value: 32 }, { name: '合格', value: 6 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:water-check', title: '监测点', options: { items: [{ label: '水质测点', value: 186 }, { label: '压力测点', value: 342 }, { label: '流量测点', value: 218 }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '漏损预警', options: { variant: 'table', fontSize: 12, pageSize: 4, columns: [{ prop: 'area', label: '分区' }, { prop: 'loss', label: '漏损率' }, { prop: 'level', label: '级别' }], data: [{ area: '朝阳 DMA', loss: '11.3%', level: '严重' }, { area: '西城 DMA', loss: '9.8%', level: '预警' }, { area: '东城 DMA', loss: '7.4%', level: '提示' }, { area: '海淀 DMA', loss: '6.2%', level: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分区供水量', options: { chartType: 'bar', categories: ['西城', '东城', '海淀', '朝阳', '丰台', '石景山', '通州'], series: [{ name: '万m³', data: [320, 410, 380, 520, 460, 590, 540] }] } },
      ],
    },
    notes: '地图突出水厂/泵站/加压站；水质超标联动报警弹窗；漏损分区可用等值面',
  },
  {
    key: 'city',
    name: '智慧城市',
    industry: ['城市', 'city', '智慧城市', '城市治理'],
    description: '城市运行态势：城市事件、网格治理、人口、交通、能源、安防一张图',
    theme: 'city-blue',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '城市总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧城市运行管理中心',
    home: {
      title: '城市运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:city', title: '城市体征', options: { items: [{ label: '常住人口', value: '612万' }, { label: 'GDP增速', value: '6.8%' }, { label: '城市事件', value: 328 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '事件趋势', options: { chartType: 'line', series: [{ name: '受理事件', data: [42, 48, 45, 52, 49, 56, 36] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '网格事件', options: { columns: [{ prop: 'grid', label: '网格' }, { prop: 'event', label: '事件' }, { prop: 'status', label: '状态' }], data: [{ grid: 'A-03网格', event: '井盖破损', status: '处理中' }, { grid: 'B-07网格', event: '占道经营', status: '已办结' }, { grid: 'C-02网格', event: '路灯故障', status: '待派单' }, { grid: 'D-05网格', event: '道路积水', status: '处置中' }, { grid: 'E-01网格', event: '垃圾堆积', status: '已办结' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '城市一张图 · 快速路 / 轨道 / 街区 / 市政设施', options: { industry: 'city-overview', title: '城市一张图 · 快速路 / 轨道 / 街区 / 市政设施' } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '事件类型', options: { chartType: 'pie', series: [{ name: '类型', data: [{ name: '市容环境', value: 138 }, { name: '公共设施', value: 86 }, { name: '交通秩序', value: 59 }, { name: '其他', value: 45 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:city', title: '公共服务', options: { items: [{ label: '政务服务', value: '98.2%' }, { label: '一网通办', value: 1560 }, { label: '热线办结率', value: '95.6%' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '重点场所', options: { columns: [{ prop: 'place', label: '场所' }, { prop: 'people', label: '实时人流' }, { prop: 'level', label: '密度' }], data: [{ place: '高铁站', people: 12480, level: '较高' }, { place: '商业中心', people: 8620, level: '正常' }, { place: '中心景区', people: 5230, level: '正常' }, { place: '体育中心', people: 3860, level: '正常' }, { place: '大学城', people: 2640, level: '较低' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '区县事件量', options: { chartType: 'bar', series: [{ name: '事件数', data: [48, 44, 52, 46, 42, 51, 45] }] } },
      ],
    },
    notes: '城市一张图：地图可叠加网格/区划高亮；事件可联动处置流程弹窗',
  },
  {
    key: 'agri',
    name: '智慧农业',
    industry: ['农业', 'agri', '种植', '农场'],
    description: '农业种植态势：农田墒情、气象、大棚环境、灌溉控制、农机调度',
    theme: 'agri-green',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '农场总览' },
      { key: 'run', label: '环境监测' },
      { key: 'video', label: '灌溉控制' },
      { key: 'diagnosis', label: '农机作业' },
      { key: 'security', label: '产量分析' },
    ],
    projectName: '智慧农业管控平台',
    home: {
      title: '农业运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:sprout', title: '农田态势', options: { items: [{ label: '种植面积', value: '12.6万亩' }, { label: '墒情适宜', value: '86%' }, { label: '大棚数量', value: 326 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '墒情趋势', options: { chartType: 'line', series: [{ name: '土壤湿度', data: [42, 45, 40, 38, 46, 52, 48] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '气象预警', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'warn', label: '预警' }, { prop: 'level', label: '级别' }], data: [{ area: '河东基地', warn: '大风', level: '黄色' }, { area: '河西基地', warn: '霜冻', level: '蓝色' }, { area: '大棚区', warn: '高温', level: '提示' }, { area: 'A-1 田块', warn: '土壤缺水', level: '黄色' }, { area: 'B-2 果园', warn: '冰雹', level: '蓝色' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '农场一张图 · 田块 / 大棚 / 机井 / 渠系', options: { industry: 'agri-overview', title: '农场一张图 · 田块 / 大棚 / 机井 / 渠系' } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '作物分布', options: { chartType: 'pie', series: [{ name: '万亩', data: [{ name: '玉米', value: 5.3 }, { name: '小麦', value: 3.3 }, { name: '蔬菜', value: 2.3 }, { name: '水果', value: 1.7 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:sprout', title: '农机作业', options: { items: [{ label: '在线农机', value: 86 }, { label: '今日作业', value: '1.2万亩' }, { label: '故障待修', value: 3 }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '大棚环境', options: { columns: [{ prop: 'shed', label: '大棚' }, { prop: 'temp', label: '温度' }, { prop: 'status', label: '状态' }], data: [{ shed: '1#大棚', temp: '26.4℃', status: '正常' }, { shed: '2#大棚', temp: '31.2℃', status: '高温' }, { shed: '3#大棚', temp: '24.8℃', status: '正常' }, { shed: '4#大棚', temp: '25.6℃', status: '正常' }, { shed: '5#大棚', temp: '29.8℃', status: '偏高' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '灌溉用水', options: { chartType: 'bar', series: [{ name: '用水量', data: [320, 410, 380, 520, 460, 590, 540] }] } },
      ],
    },
    notes: '地图突出农田地块/大棚/泵房；墒情与气象联动灌溉建议',
  },
  {
    key: 'power-factory',
    name: '电力工厂',
    industry: ['电力工厂', 'power', '电厂', '发电'],
    description: '电厂运行：发电负荷、机组状态、能耗、环保排放、安全管控',
    theme: 'factory-steel',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '电厂总览' },
      { key: 'run', label: '机组运行' },
      { key: 'video', label: '电网潮流' },
      { key: 'diagnosis', label: '能耗分析' },
      { key: 'security', label: '告警中心' },
    ],
    projectName: '智慧电厂管控平台',
    home: {
      title: '电厂运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:sprout', title: '机组态势', options: { items: [{ label: '当前负荷', value: '2,860MW' }, { label: '负荷率', value: '95.3%' }, { label: '运行机组', value: '6 台' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '负荷曲线', options: { chartType: 'line', series: [{ name: '发电负荷', data: [2600, 2700, 2780, 2860, 2820, 2900, 2860] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '机组运行', options: { columns: [{ prop: 'unit', label: '机组' }, { prop: 'load', label: '负荷' }, { prop: 'status', label: '状态' }], data: [{ unit: '1# 300MW', load: '286MW', status: '正常' }, { unit: '2# 300MW', load: '292MW', status: '正常' }, { unit: '3# 600MW', load: '572MW', status: '正常' }, { unit: '4# 600MW', load: '568MW', status: '正常' }, { unit: '5# 600MW', load: '586MW', status: '正常' }, { unit: '6# 600MW', load: '556MW', status: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:map-legend', title: '厂区总平面 · 机组 / 冷却塔 / 升压站', options: { scene: 'power-plant' } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '日发电量构成', options: { chartType: 'pie', series: [{ name: '万kWh', data: [{ name: '1# 机组', value: 686 }, { name: '2# 机组', value: 700 }, { name: '3# 机组', value: 1372 }, { name: '4# 机组', value: 1364 }, { name: '5# 机组', value: 1406 }, { name: '6# 机组', value: 1336 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:sprout', title: '环保指标', options: { items: [{ label: 'SO₂ mg/m³', value: '18.6' }, { label: 'NOₓ mg/m³', value: '32.4' }, { label: '达标率', value: '100%' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '设备告警', options: { columns: [{ prop: 'device', label: '设备' }, { prop: 'alarm', label: '告警' }, { prop: 'level', label: '级别' }], data: [{ device: '1# 引风机', alarm: '轴承振动 7.8mm/s', level: '一级' }, { device: '发电机 G1', alarm: '轴瓦振动偏高', level: '一级' }, { device: '1# 主变', alarm: '油温 86℃', level: '二级' }, { device: '2# 凝汽器', alarm: '真空 -92kPa', level: '二级' }, { device: '空压机 1#', alarm: '出口压力低', level: '三级' }, { device: '3# 磨煤机', alarm: '电流波动', level: '三级' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '发电量', options: { chartType: 'bar', series: [{ name: '日发电量', data: [420, 450, 438, 470, 460, 485, 472] }] } },
      ],
    },
    notes: '厂区一张图：锅炉/汽机/辅机状态联动设备详情弹窗；环保排放超标联动告警',
  },
  {
    key: 'gas',
    name: '智慧燃气',
    industry: ['燃气', 'gas', '城燃', '供气'],
    description: '城镇燃气：管网压力、调压站、用气负荷、泄漏监测、巡检抢修',
    theme: 'pipeline-blue',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '燃气总览' },
      { key: 'run', label: '管网运行' },
      { key: 'video', label: '场站监控' },
      { key: 'work', label: '施工监护' },
      { key: 'emerg', label: '应急指挥' },
    ],
    projectName: '智慧燃气管控平台',
    home: {
      title: '城市燃气运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:gas-station', title: '供气态势', options: { items: [{ label: '日供气量', value: '286万m³' }, { label: '高峰小时', value: '12.6万m³' }, { label: '管网压力', value: '0.38MPa' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '近 7 日供气量', options: { chartType: 'line', categories: ['12-02', '12-03', '12-04', '12-05', '12-06', '12-07', '12-08'], series: [{ name: '万 m³', data: [268, 274, 281, 279, 286, 283, 286] }], axisMin: 240 } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '调压站状态', options: { variant: 'table', fontSize: 12, pageSize: 6, columns: [{ prop: 'station', label: '调压站' }, { prop: 'inp', label: '进口' }, { prop: 'out', label: '出口' }, { prop: 'status', label: '状态' }], data: [{ station: '城东', inp: '0.38', out: '0.21', status: '偏低' }, { station: '城西', inp: '0.36', out: '0.24', status: '正常' }, { station: '高新', inp: '0.37', out: '0.26', status: '正常' }, { station: '城南', inp: '0.35', out: '0.25', status: '正常' }, { station: '工业', inp: '0.42', out: '0.32', status: '正常' }, { station: '老城', inp: '0.33', out: '0.23', status: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:map-marker-radius', title: '城市燃气管网一张图', options: { industry: 'cg-city', title: '门站 / 调压站 / 阀室 / 施工点 · 点击点位调阅视频' } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '用气结构', options: { chartType: 'pie', series: [{ name: '万 m³', data: [{ name: '居民', value: 138 }, { name: '商业', value: 82 }, { name: '工业', value: 66 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:gas-station', title: '安全监测', options: { items: [{ label: '监测点', value: 1280 }, { label: '施工监护', value: 12 }, { label: '巡检完成率', value: '96.2%' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '数智员工 · 日报推送', options: { variant: 'table', fontSize: 12, pageSize: 6, columns: [{ prop: 'time', label: '时间' }, { prop: 'to', label: '推送对象' }, { prop: 'ch', label: '渠道' }, { prop: 'st', label: '状态' }], data: [{ time: '08:00', to: '值班长', ch: '飞书', st: '已读' }, { time: '08:00', to: '分管领导', ch: '飞书', st: '已读' }, { time: '08:00', to: '调度中心', ch: '短信', st: '已读' }, { time: '12:00', to: '值班长', ch: '飞书', st: '已读' }, { time: '18:00', to: '分管领导', ch: '飞书', st: '待读' }, { time: '18:00', to: '总经理', ch: '短信', st: '待读' }], scroll: true, poll: 8000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时供气量', options: { chartType: 'bar', categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'], series: [{ name: '万 m³/h', data: [6.2, 8.4, 9.6, 11.2, 12.6, 10.8, 9.4] }] } },
      ],
    },
    notes: '城市管网一张图：门站/调压站/阀室/施工点可点击调阅实时视频；施工监护与数智员工日报推送',
  },
  {
    key: 'oil',
    name: '智慧石油',
    industry: ['石油', 'oil', '油田', '炼化'],
    description: '油气田/炼化：油井产量、储运、炼化装置、安全应急、能耗',
    theme: 'power-amber',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '油田总览' },
      { key: 'nav1', label: '采油生产' },
      { key: 'nav2', label: '集输管网' },
      { key: 'nav3', label: '联合站' },
      { key: 'nav4', label: '安全应急' },
    ],
    projectName: '智慧石油生产管控平台',
    home: {
      title: '石油生产总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:oil', title: '生产态势', options: { items: [{ label: '日产原油', value: '3.86万吨' }, { label: '开井数', value: 1268 }, { label: '综合含水率', value: '68.4%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '产量趋势', options: { chartType: 'line', series: [{ name: '日产油量', data: [3.6, 3.7, 3.8, 3.9, 3.86, 3.8, 3.9] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '油井状态', options: { columns: [{ prop: 'well', label: '井号' }, { prop: 'yield', label: '日产' }, { prop: 'status', label: '状态' }], data: [{ well: 'W-102', yield: '42.6t', status: '正常' }, { well: 'W-238', yield: '38.2t', status: '正常' }, { well: 'W-056', yield: '—', status: '停机' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '油田一张图 · 井排 / 联合站', options: { industry: 'oil-field', title: '油田一张图 · 井排 / 联合站' } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '能耗结构', options: { chartType: 'pie', series: [{ name: '能耗', data: [{ name: '电耗', value: 52 }, { name: '气耗', value: 28 }, { name: '其他', value: 20 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:oil', title: '安全环保', options: { items: [{ label: '重大风险源', value: 28 }, { label: '隐患整改率', value: '94.6%' }, { label: 'VOCs排放', value: '达标' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '安全预警', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'warn', label: '预警' }, { prop: 'level', label: '级别' }], data: [{ area: '联合站', warn: '可燃气体', level: '预警' }, { area: '集输站', warn: '压力波动', level: '提示' }, { area: '注水站', warn: '液位偏高', level: '提示' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分井产量', options: { chartType: 'bar', series: [{ name: '产量', data: [420, 380, 460, 520, 410, 590, 540] }] } },
      ],
    },
    notes: '油区一张图：油井/站场/管线；点击井口联动生产参数弹窗',
  },
  {
    key: 'natural-gas',
    name: '智慧天然气',
    industry: ['天然气', 'natural-gas', '气田', 'LNG'],
    description: '天然气全产业链：气田、处理厂、长输管道、储气库、LNG',
    theme: 'pipeline-blue',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧天然气管控平台',
    home: {
      title: '天然气运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:oil', title: '产业链态势', options: { items: [{ label: '日产气量', value: '2860万m³' }, { label: '管输里程', value: '4200km' }, { label: '储气库库存', value: '86.2%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '输气趋势', options: { chartType: 'line', series: [{ name: '输气量', data: [2650, 2780, 2820, 2900, 2860, 2790, 2920] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '处理厂运行', options: { columns: [{ prop: 'plant', label: '处理厂' }, { prop: 'capacity', label: '处理量' }, { prop: 'status', label: '状态' }], data: [{ plant: '苏里格处理厂', capacity: '1200万m³', status: '正常' }, { plant: '塔河处理厂', capacity: '860万m³', status: '正常' }, { plant: '大牛地处理厂', capacity: '640万m³', status: '检修' }, { plant: '榆林处理厂', capacity: '520万m³', status: '正常' }, { plant: '靖边处理厂', capacity: '480万m³', status: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'GisFactory3D', icon: 'mdi:map-marker-radius', title: '3D 天然气场站', options: { industry: 'oilgas', title: '3D 天然气场站', autoRotate: true } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '气源结构', options: { chartType: 'pie', series: [{ name: '气源', data: [{ name: '常规气', value: 54 }, { name: '页岩气', value: 24 }, { name: '煤制气', value: 14 }, { name: '进口LNG', value: 8 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:oil', title: '管网健康', options: { items: [{ label: '管道完整性', value: '98.2%' }, { label: '阴极保护', value: '99.1%' }, { label: '高后果区', value: 86 }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '场站告警', options: { columns: [{ prop: 'station', label: '场站' }, { prop: 'alarm', label: '告警' }, { prop: 'level', label: '级别' }], data: [{ station: '分输站A', alarm: '压力波动', level: '预警' }, { station: '阀室B', alarm: '温度异常', level: '提示' }, { station: '压气站C', alarm: '振动偏大', level: '提示' }, { station: '门站D', alarm: '通信抖动', level: '提示' }, { station: '储配站E', alarm: '—', level: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分输量', options: { chartType: 'bar', series: [{ name: '分输量', data: [320, 410, 380, 520, 460, 590, 540] }] } },
      ],
    },
    notes: '长输管道一张图：气田/处理厂/压气站/储气库/LNG码头全链条',
  },
  {
    key: 'forest',
    name: '智慧林牧业',
    industry: ['林牧业', 'forest', '林业', '牧业', '草场'],
    description: '林业牧业：林场、防火监测、病虫害、牧场、牲畜、草场',
    theme: 'agri-green',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '生态监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧林牧业监管平台',
    home: {
      title: '林牧业总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:tree', title: '生态态势', options: { items: [{ label: '林地面积', value: '86万亩' }, { label: '草场面积', value: '126万亩' }, { label: '牲畜存栏', value: '32.6万头' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '火险等级', options: { chartType: 'line', series: [{ name: '火险指数', data: [3, 4, 5, 4, 3, 5, 4] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '防火预警', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'warn', label: '预警' }, { prop: 'level', label: '级别' }], data: [{ area: '北山林场', warn: '高温干燥', level: '橙色' }, { area: '东山管护站', warn: '大风', level: '黄色' }, { area: '草场区', warn: '正常', level: '绿色' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', icon: 'mdi:map-marker-radius', title: '生态 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '牲畜分布', options: { chartType: 'pie', series: [{ name: '牲畜', data: [{ name: '牛', value: 42 }, { name: '羊', value: 46 }, { name: '其他', value: 12 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:tree', title: '监测设施', options: { items: [{ label: '红外相机', value: 286 }, { label: '气象站', value: 42 }, { label: '电子围栏', value: 68 }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '病虫害监测', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'pest', label: '病虫害' }, { prop: 'level', label: '级别' }], data: [{ area: '松林区', pest: '松毛虫', level: '预警' }, { area: '杨树区', pest: '天牛', level: '提示' }, { area: '草场区', pest: '蝗虫', level: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '草场长势', options: { chartType: 'bar', series: [{ name: 'NDVI', data: [0.42, 0.48, 0.45, 0.52, 0.56, 0.6, 0.58] }] } },
      ],
    },
    notes: '生态一张图：林场/草场/牧场分区高亮；火险联动视频瞭望塔',
  },
  {
    key: 'safety',
    name: '安全生产',
    industry: ['安全', 'safety', '安全生产', '应急'],
    description: '安全生产：双重预防、隐患排查、风险分级、人员定位、应急联动',
    theme: 'emerald-tech',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '风险监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '应急安防' },
    ],
    projectName: '安全生产监管平台',
    home: {
      title: '安全生产总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:shield-check', title: '安全态势', options: { items: [{ label: '今日隐患', value: 26 }, { label: '整改中', value: 8 }, { label: '重大风险', value: 3 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '隐患趋势', options: { chartType: 'line', series: [{ name: '隐患数', data: [32, 28, 35, 26, 30, 24, 26] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '隐患排查', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'hidden', label: '隐患' }, { prop: 'level', label: '级别' }], data: [{ area: '生产车间', hidden: '防护罩缺失', level: '一般' }, { area: '危化库', hidden: '通风不畅', level: '较大' }, { area: '配电室', hidden: '绝缘老化', level: '重大' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', icon: 'mdi:map-marker-radius', title: '风险 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '风险分级', options: { chartType: 'pie', series: [{ name: '风险', data: [{ name: '重大', value: 3 }, { name: '较大', value: 12 }, { name: '一般', value: 46 }, { name: '低', value: 88 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:shield-check', title: '人员定位', options: { items: [{ label: '在岗人员', value: 326 }, { label: '高风险区', value: 12 }, { label: '超时滞留', value: 2 }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '应急物资', options: { columns: [{ prop: 'goods', label: '物资' }, { prop: 'stock', label: '库存' }, { prop: 'status', label: '状态' }], data: [{ goods: '呼吸器', stock: 86, status: '充足' }, { goods: '消防器材', stock: 42, status: '补充中' }, { goods: '急救包', stock: 120, status: '充足' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '演练完成率', options: { chartType: 'bar', series: [{ name: '完成率', data: [82, 90, 75, 88, 94, 86, 92] }] } },
      ],
    },
    notes: '风险一张图：重大危险源/隐患点分级着色；隐患联动整改流程弹窗',
  },
  {
    key: 'iot',
    name: '智慧物联',
    industry: ['物联', 'iot', '物联网', '设备接入'],
    description: '物联网平台：设备接入、在线率、物模型、数据流、设备告警',
    theme: 'iot-cyan',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '设备监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧物联管理平台',
    home: {
      title: '物联总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:access-point', title: '接入态势', options: { items: [{ label: '接入设备', value: '12.8万' }, { label: '在线率', value: '98.2%' }, { label: '今日消息', value: '860万条' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '在线趋势', options: { chartType: 'line', series: [{ name: '在线设备', data: [124000, 126800, 127200, 128000, 128600, 128200, 128800] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '设备分类', options: { columns: [{ prop: 'type', label: '类型' }, { prop: 'count', label: '数量' }, { prop: 'online', label: '在线率' }], data: [{ type: '传感器', count: 68400, online: '98.8%' }, { type: '摄像头', count: 12600, online: '97.2%' }, { type: '网关', count: 3200, online: '99.1%' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', icon: 'mdi:map-marker-radius', title: '设备 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '消息类型', options: { chartType: 'pie', series: [{ name: '消息', data: [{ name: '遥测', value: 62 }, { name: '告警', value: 18 }, { name: '事件', value: 12 }, { name: '命令', value: 8 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:access-point', title: '平台指标', options: { items: [{ label: '物模型', value: 1860 }, { label: '规则引擎', value: 328 }, { label: 'API调用', value: '120万/日' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '设备告警', options: { columns: [{ prop: 'device', label: '设备' }, { prop: 'alarm', label: '告警' }, { prop: 'level', label: '级别' }], data: [{ device: '传感器#A102', alarm: '离线', level: '严重' }, { device: '网关#G-08', alarm: '延迟过高', level: '预警' }, { device: '摄像头#C-56', alarm: '信号弱', level: '提示' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '数据吞吐', options: { chartType: 'bar', series: [{ name: '消息/秒', data: [8200, 9600, 8800, 11200, 9800, 12600, 11800] }] } },
      ],
    },
    notes: '物联一张图：设备点位热力呈现；设备点击联动属性/告警弹窗',
  },
  {
    key: 'power-energy',
    name: '电力能源',
    industry: ['电力能源', 'energy', '新能源', '电网'],
    description: '电力能源：发电、输变电、储能、新能源、碳排监测',
    theme: 'power-amber',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '电力能源管控平台',
    home: {
      title: '电力能源总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:access-point', title: '场站态势', options: { items: [{ label: '总装机', value: '196MW' }, { label: '实时出力', value: '142MW' }, { label: '储能 SOC', value: '68%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '日出力曲线', options: { chartType: 'line', categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'], series: [{ name: '光伏', data: [0, 18, 46, 74, 96, 82, 42] }, { name: '风电', data: [38, 42, 46, 48, 44, 40, 36] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '发电单元', options: { columns: [{ prop: 'unit', label: '单元' }, { prop: 'power', label: '出力' }, { prop: 'status', label: '状态' }], data: [{ unit: '光伏 1# 方阵', power: '26MW', status: '正常' }, { unit: '光伏 2# 方阵', power: '24MW', status: '正常' }, { unit: '光伏 3# 方阵', power: '22MW', status: '断串' }, { unit: '光伏 4# 方阵', power: '24MW', status: '正常' }, { unit: '风机 F-01—F-07', power: '38MW', status: '正常' }, { unit: '储能 40MWh', power: '8MW', status: '充电中' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', icon: 'mdi:map-marker-radius', title: '场站 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '出力构成', options: { chartType: 'pie', series: [{ name: 'MW', data: [{ name: '光伏', value: 96 }, { name: '风电', value: 38 }, { name: '储能放电', value: 8 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:leaf', title: '减排成效', options: { items: [{ label: 'CO₂ 减排', value: '1,286t' }, { label: '等效植树', value: '7.2万棵' }, { label: '利用率', value: '98.4%' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '设备告警', options: { columns: [{ prop: 'device', label: '设备' }, { prop: 'alarm', label: '告警' }, { prop: 'level', label: '级别' }], data: [{ device: '汇流箱 12', alarm: '通讯中断', level: '提示' }, { device: '逆变器 3#', alarm: '效率偏低', level: '提示' }, { device: '风机 F-05', alarm: '偏航偏差', level: '预警' }, { device: '3# 方阵', alarm: '断串 2 路', level: '预警' }, { device: '储能舱 3#', alarm: '电芯温差', level: '提示' }, { device: '1# 主变', alarm: '油温偏高', level: '预警' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时出力', options: { chartType: 'bar', categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'], series: [{ name: 'MW', data: [64, 92, 116, 142, 130, 104, 72] }] } },
      ],
    },
    notes: '能源一张图：电站/变电站/储能站/线路；新能源出力联动预测曲线',
  },
  {
    key: 'campus',
    name: '智慧校园',
    industry: ['校园', 'campus', '学校', '教育'],
    description: '智慧校园：师生态势、教室、能耗、安防、一卡通、教学资源',
    theme: 'emerald-tech',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧校园管理平台',
    home: {
      title: '校园总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:school', title: '师生态势', options: { dataPolicy: 'source-first', items: [{ label: '在校学生', value: '12,860', unit: '人' }, { label: '今日在校', value: '11,326', unit: '人' }, { label: '今日出勤率', value: '98.2%' }] }, binding: { type: 'rest', url: '/api/campus/analytics/home/m1', method: 'GET', poll: 15000 } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '近 7 日进出校', options: { dataPolicy: 'source-first', chartType: 'line', categories: ['12-18', '12-19', '12-20', '12-21', '12-22', '12-23', '12-24'], series: [{ name: '入校', data: [7862, 8124, 7986, 8210, 8012, 8086, 8198] }, { name: '出校', data: [7586, 7840, 7706, 7922, 7732, 7803, 7912] }], axisMin: 7400 }, binding: { type: 'rest', url: '/api/campus/analytics/home/m2', method: 'GET', poll: 15000 } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '教学楼运行', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'bld', label: '楼栋' }, { prop: 'rooms', label: '教室' }, { prop: 'courses', label: '今日课时' }, { prop: 'rate', label: '到课率' }], data: [{ bld: '教一楼', rooms: '32 间', courses: '152 节', rate: '96.4%' }, { bld: '教二楼', rooms: '28 间', courses: '134 节', rate: '95.8%' }, { bld: '教三楼', rooms: '62 间', courses: '96 节', rate: '94.6%' }, { bld: '教四楼', rooms: '46 间', courses: '38 节', rate: '97.2%' }, { bld: '未来学习大楼', rooms: '18 间', courses: '92 节', rate: '97.6%' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/analytics/home/m3', method: 'GET', poll: 15000 } },
        { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '校园总览', options: { industry: 'campus', title: '北京邮电大学 · 西土城校区 / 教一·教二·教三·教四 / 体育馆 / 食堂 / 校门' } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '用电分区', options: { dataPolicy: 'source-first', chartType: 'pie', series: [{ name: 'kWh', data: [{ name: '教学楼', value: 15860 }, { name: '学生宿舍', value: 18240 }, { name: '食堂', value: 4860 }, { name: '公共服务', value: 3900 }] }] }, binding: { type: 'rest', url: '/api/campus/analytics/home/m5', method: 'GET', poll: 15000 } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:credit-card-outline', title: '一卡通与快递', options: { dataPolicy: 'source-first', items: [{ label: '今日消费', value: '28.6', unit: '万元' }, { label: '食堂就餐', value: '8,620', unit: '人次' }, { label: '快递到件', value: '6,842', unit: '件' }] }, binding: { type: 'rest', url: '/api/campus/analytics/home/m6', method: 'GET', poll: 15000 } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:cctv', title: '实时安防事件', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, dataPath: 'items', columns: [{ prop: 'at', label: '时间' }, { prop: 'where', label: '位置', width: 104 }, { prop: 'what', label: '事件', width: 80 }, { prop: 'status', label: '状态', width: 60 }], data: [{ at: '09:46', where: '西门 3 号闸机', what: '尾随进入', status: '待处置' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/security/events?limit=6', method: 'GET', poll: 15000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '各楼栋用电', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['学5楼', '综合食堂', '学6公寓', '教一楼', '体育馆', '其他 25 栋'], series: [{ name: 'kWh', data: [4860, 4860, 4420, 3860, 3860, 21000] }] }, binding: { type: 'rest', url: '/api/campus/analytics/home/m8', method: 'GET', poll: 15000 } },
      ],
    },
    notes: '校园一张图：教学楼 / 宿舍 / 食堂 / 体育馆 / 5 个校门；门禁与周界事件联动视频',
  },
  {
    key: 'park',
    name: '智慧园区',
    industry: ['园区', 'park', '产业园', '开发区'],
    description: '智慧园区：楼宇、企业、能耗、停车、安防、招商运营',
    theme: 'city-blue',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧园区管理平台',
    home: {
      title: '园区总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:office-building', title: '园区态势', options: { items: [{ label: '入驻企业', value: 286 }, { label: '在园人数', value: '1.86万' }, { label: '入驻率', value: '92.4%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '人流量趋势', options: { chartType: 'line', series: [{ name: '在园人数', data: [15000, 16800, 18200, 19000, 18600, 17800, 18400] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '楼宇状态', options: { variant: 'table', fontSize: 12, pageSize: 6, columns: [{ prop: 'building', label: '楼宇' }, { prop: 'area', label: '建面' }, { prop: 'occupancy', label: '入驻率' }, { prop: 'status', label: '状态' }], data: [{ building: 'A栋', area: '2.6万㎡', occupancy: '96%', status: '正常' }, { building: 'B栋', area: '3.2万㎡', occupancy: '88%', status: '正常' }, { building: 'C栋', area: '1.8万㎡', occupancy: '0%', status: '招商中' }, { building: 'D栋', area: '2.1万㎡', occupancy: '54%', status: '预警' }, { building: 'E栋', area: '1.6万㎡', occupancy: '92%', status: '正常' }, { building: 'F栋', area: '1.2万㎡', occupancy: '100%', status: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', icon: 'mdi:map-marker-radius', title: '园区 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '能耗分布', options: { chartType: 'pie', series: [{ name: '能耗', data: [{ name: 'A栋', value: 32 }, { name: 'B栋', value: 28 }, { name: 'C栋', value: 18 }, { name: '公共区域', value: 22 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:office-building', title: '停车运营', options: { items: [{ label: '车位总数', value: 2860 }, { label: '占用率', value: '76%' }, { label: '今日收入', value: '8.6万' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '告警事件', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'event', label: '事件' }, { prop: 'level', label: '级别' }], data: [{ area: 'B栋车库', event: '烟雾报警', level: '严重' }, { area: 'C栋配电', event: '温度偏高', level: '预警' }, { area: 'A栋大厅', event: '门禁异常', level: '提示' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时能耗', options: { chartType: 'bar', series: [{ name: '能耗', data: [3200, 4100, 3800, 5200, 4600, 5900, 5400] }] } },
      ],
    },
    notes: '园区一张图：楼宇/车库/配电房；能耗超标联动楼宇详情',
  },
  {
    key: 'aerospace',
    name: '航天航空',
    industry: ['航天', 'aerospace', '航空', '卫星', '飞行'],
    description: '航天航空：飞行器、任务、遥测、发射场、空域态势、天气',
    theme: 'aurora-purple',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '飞行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '航天航空管控平台',
    home: {
      title: '航天总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:rocket', title: '任务态势', options: { items: [{ label: '在轨飞行器', value: 86 }, { label: '今日任务', value: 12 }, { label: '在飞航班', value: 486 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '遥测趋势', options: { chartType: 'line', series: [{ name: '遥测点数', data: [4200, 4600, 4800, 5200, 5600, 5400, 5800] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '飞行器状态', options: { columns: [{ prop: 'craft', label: '飞行器' }, { prop: 'orbit', label: '轨道' }, { prop: 'status', label: '状态' }], data: [{ craft: '卫星-A', orbit: 'LEO', status: '正常' }, { craft: '卫星-B', orbit: 'GEO', status: '正常' }, { craft: '星舰-01', orbit: '—', status: '任务中' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', icon: 'mdi:map-marker-radius', title: '空域 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '任务类型', options: { chartType: 'pie', series: [{ name: '任务', data: [{ name: '发射', value: 3 }, { name: '在轨测控', value: 6 }, { name: '对地观测', value: 2 }, { name: '科研实验', value: 1 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:rocket', title: '地面设施', options: { items: [{ label: '测控站', value: 12 }, { label: '发射工位', value: 4 }, { label: '数据接收站', value: 8 }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '天气预警', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'warn', label: '天气' }, { prop: 'level', label: '级别' }], data: [{ area: '发射场', warn: '强风', level: '橙色' }, { area: '回收区', warn: '多云', level: '正常' }, { area: '测控站', warn: '雷暴', level: '黄色' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '任务时间线', options: { chartType: 'bar', series: [{ name: '任务时长', data: [420, 380, 460, 520, 410, 590, 540] }] } },
      ],
    },
    notes: '空域一张图：发射场/测控站/轨迹；飞行器点击联动遥测弹窗',
  },
  {
    key: 'smart-home',
    name: '智能家居',
    industry: ['家居', 'smart-home', '家庭', '智能家居'],
    description: '智能家居：设备、场景、能耗、安防、家庭成员、告警',
    theme: 'tech-blue',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '设备监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '家庭安防' },
    ],
    projectName: '智能家居管控平台',
    home: {
      title: '家居总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:rocket', title: '家居态势', options: { items: [{ label: '在线设备', value: 86 }, { label: '活跃场景', value: 12 }, { label: '今日能耗', value: '18.6kWh' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '能耗趋势', options: { chartType: 'line', series: [{ name: '日能耗', data: [16.2, 17.8, 18.4, 19.2, 18.6, 17.4, 18.8] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '设备状态', options: { columns: [{ prop: 'device', label: '设备' }, { prop: 'room', label: '位置' }, { prop: 'status', label: '状态' }], data: [{ device: '空调', room: '客厅', status: '运行中' }, { device: '智能门锁', room: '入户', status: '正常' }, { device: '扫地机器人', room: '书房', status: '工作中' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', icon: 'mdi:map-marker-radius', title: '户型 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '能耗结构', options: { chartType: 'pie', series: [{ name: '能耗', data: [{ name: '空调', value: 42 }, { name: '照明', value: 18 }, { name: '厨电', value: 24 }, { name: '其他', value: 16 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:rocket', title: '场景联动', options: { items: [{ label: '离家模式', value: '已开启' }, { label: '睡眠模式', value: '已开启' }, { label: '安防模式', value: '布防' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '安防告警', options: { columns: [{ prop: 'point', label: '点位' }, { prop: 'event', label: '事件' }, { prop: 'level', label: '级别' }], data: [{ point: '入户门', event: '门磁触发', level: '提示' }, { point: '客厅', event: '人体移动', level: '提示' }, { point: '阳台', event: '门窗告警', level: '预警' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时能耗', options: { chartType: 'bar', series: [{ name: '能耗', data: [320, 410, 380, 520, 460, 590, 540] }] } },
      ],
    },
    notes: '户型一张图：按房间布置设备点位；设备点击联动控制弹窗',
  },
];

/** 通用工业兜底（无匹配行业时的默认骨架） */
export const INDUSTRY_FALLBACK: IndustryTemplate = INDUSTRY_TEMPLATES[0];

/** 按行业关键词匹配模板（支持中文/英文/别名） */
export function matchIndustryTemplate(keyword: string): IndustryTemplate | undefined {
  const k = keyword.toLowerCase();
  return INDUSTRY_TEMPLATES.find(
    (t) =>
      t.key === k ||
      t.name.includes(keyword) ||
      t.description.includes(keyword) ||
      t.industry.some((i) => i.toLowerCase() === k || keyword.includes(i) || i.includes(keyword)),
  );
}

/** 列出全部行业模板（供工作台/资产检索） */
export function listIndustryTemplates(): Array<Pick<IndustryTemplate, 'key' | 'name' | 'industry' | 'theme' | 'layout' | 'ratio' | 'description' | 'projectName' | 'menu'>> {
  return INDUSTRY_TEMPLATES.map((t) => ({
    key: t.key,
    name: t.name,
    industry: t.industry,
    theme: t.theme,
    layout: t.layout,
    ratio: t.ratio,
    description: t.description,
    projectName: t.projectName,
    menu: t.menu,
  }));
}
/* ============================================================
 * 扩展行业模板（2026-11-27）：化工 / 矿山 / 港口 / 机场 / 轨道 / 环保 / 新能源 / 管廊
 * 用紧凑 seed + 统一生成器，保证 8 区骨架与既有模板完全一致（左右中底、组件与绑定契约不变）。
 * ============================================================ */
interface TplSeed {
  key: string;
  name: string;
  industry: string[];
  description: string;
  theme: string;
  projectName: string;
  title: string;
  notes: string;
  mapTitle: string;
  kpi1: Array<[string, string | number]>;
  kpi1Title?: string;
  /** 指定首页主视觉使用的 2D 行业场景（IndustryScene）；不填则用三维 GisFactory3D */
  sceneKey?: string;
  trend: { title: string; name: string; data: number[] };
  table1: { title: string; cols: Array<[string, string]>; rows: Array<Array<string | number>> };
  pie: { title: string; data: Array<{ name: string; value: number }> };
  kpi2: Array<[string, string | number]>;
  table2: { title: string; cols: Array<[string, string]>; rows: Array<Array<string | number>> };
  bar: { title: string; name: string; data: number[] };
}

const tableOf = (t: TplSeed['table1']) => ({
  columns: t.cols.map(([prop, label]) => ({ prop, label })),
  data: t.rows.map((r) => Object.fromEntries(t.cols.map(([prop], i) => [prop, r[i]]))),
  scroll: true,
  poll: 5000,
});

const defaultMenu = [
  { key: 'home', label: '首页总览' },
  { key: 'run', label: '运行监视' },
  { key: 'video', label: '视频监视' },
  { key: 'diagnosis', label: '设备诊断' },
  { key: 'security', label: '综合安防' },
];

function buildIndustryTemplate(s: TplSeed): IndustryTemplate {
  return {
    key: s.key,
    name: s.name,
    industry: s.industry,
    description: s.description,
    theme: s.theme,
    layout: 'screen-main',
    ratio: '332',
    menu: defaultMenu,
    projectName: s.projectName,
    home: {
      title: s.title,
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:gauge', title: s.kpi1Title ?? s.kpi1[0]?.[0] ?? '运行指标', options: { items: s.kpi1.map(([label, value]) => ({ label, value })) } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: s.trend.title, options: { chartType: 'line', series: [{ name: s.trend.name, data: s.trend.data }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: s.table1.title, options: tableOf(s.table1) },
        s.sceneKey
          ? { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:map-legend', title: s.mapTitle, options: { scene: s.sceneKey } }
          : { id: 'm4', zone: 'center', component: 'GisFactory3D', icon: 'mdi:map-marker-radius', title: s.mapTitle, options: { industry: s.key, title: s.mapTitle, autoRotate: true } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: s.pie.title, options: { chartType: 'pie', series: [{ name: s.pie.title, data: s.pie.data }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:gauge', title: s.kpi2[0]?.[0] ?? '设备状态', options: { items: s.kpi2.map(([label, value]) => ({ label, value })) } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: s.table2.title, options: tableOf(s.table2) },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: s.bar.title, options: { chartType: 'bar', series: [{ name: s.bar.name, data: s.bar.data }] } },
      ],
    },
    notes: s.notes,
  };
}

const EXTRA_SEEDS: TplSeed[] = [
  {
    key: 'chemical', name: '智慧化工', theme: 'factory-steel',
    industry: ['化工', 'chemical', '危化'],
    description: '化工园区一张图：装置负荷、蒸汽/电力平衡、罐区液位、危化品出入库、报警分级',
    projectName: '智慧化工园区管控平台', title: '化工园区运行总览',
    notes: '重点做装置负荷与罐区液位；报警按红/橙/黄/蓝分级；地图标注装置区、罐区、装卸台',
    mapTitle: '化工园区 3D', kpi1: [['在产装置', 12], ['一级报警', 2], ['园区负荷', '86%']],
    trend: { title: '蒸汽平衡趋势', name: '外供蒸汽', data: [128, 136, 142, 138, 150, 146, 152] },
    table1: { title: '装置运行状态', cols: [['unit', '装置'], ['load', '负荷'], ['state', '状态']], rows: [['常减压', '92%', '正常'], ['催化裂化', '85%', '正常'], ['乙烯裂解', '78%', '正常'], ['连续重整', '88%', '正常'], ['柴油加氢', '81%', '关注'], ['公用工程', '95%', '正常']] },
    pie: { title: '报警等级分布', data: [{ name: '一级', value: 2 }, { name: '二级', value: 5 }, { name: '三级', value: 9 }, { name: '提示', value: 14 }] },
    kpi2: [['安全联锁投用', '98%'], ['可燃气体探测器', '126/130'], ['消防水压', '0.86MPa']],
    table2: { title: '危化品罐区', cols: [['tank', '罐号'], ['level', '液位'], ['status', '状态']], rows: [['T-101', '72%', '正常'], ['T-205', '88%', '高液位'], ['T-308', '45%', '检修'], ['S-01', '64%', '泄漏报警']] },
    bar: { title: '分时能耗', name: '综合能耗', data: [320, 280, 260, 300, 340, 380, 360] },
  },
  {
    key: 'mine', name: '智慧矿山', theme: 'power-amber',
    industry: ['矿山', 'mine', '煤矿', '露天矿'],
    description: '露天矿台阶采剥、卡车运输调度、破碎与选煤、边坡与粉尘监测',
    projectName: '智慧矿山安全生产平台', title: '矿区生产运行总览',
    notes: '露天矿口径：产量/剥采比/在岗人数是核心指标；主视觉是台阶采场，不要井下巷道与瓦斯',
    mapTitle: '矿区总览', kpi1Title: '产运指标', kpi1: [['今日产量', '3.2万t'], ['剥采比', '4.6m³/t'], ['在岗人数', 386]],
    trend: { title: '原煤产量趋势', name: '产量(万t)', data: [2.8, 3.1, 2.95, 3.3, 3.5, 3.2, 3.4] },
    table1: { title: '采区作业状态', cols: [['area', '采区'], ['advance', '推进'], ['status', '状态']], rows: [['北帮 +510', '18 m', '正常'], ['东帮 +510', '12 m', '过断层'], ['南帮 +495', '9 m', '正常'], ['西帮 +495', '7 m', '正常'], ['深部 +480', '待验收', '停产']] },
    pie: { title: '设备状态占比', data: [{ name: '运行', value: 42 }, { name: '待机', value: 9 }, { name: '检修', value: 6 }, { name: '故障', value: 3 }] },
    kpi2: [['在运卡车', '24/28'], ['电铲', '6/6 运行'], ['边坡监测', '12/12 在线']],
    table2: { title: '边坡监测告警', cols: [['point', '点位'], ['value', '位移'], ['status', '状态']], rows: [['G-02 北帮', '12.4 mm', '超阈'], ['G-04 西帮', '9.1 mm', '关注'], ['D-02 排土场', '渗水', '处置中']] },
    bar: { title: '分时产量', name: '产量(吨)', data: [1200, 980, 1340, 1150, 1260, 1080, 1400] },
  },
  {
    key: 'port', name: '智慧港口', theme: 'iot-cyan',
    industry: ['港口', 'port', '码头'],
    description: '泊位计划、岸桥场桥作业、堆场占用、集卡调度、船舶在港与吞吐',
    projectName: '智慧港口生产调度平台', title: '港口生产总览',
    notes: '地图用港区平面（航道/泊位/箱区/闸口）；岸桥作业效率是核心 KPI',
    mapTitle: '港区生产平面', sceneKey: 'port-overview', kpi1Title: '吞吐与在泊',
    kpi1: [['在泊船舶', 5], ['今日吞吐', '4.6万TEU'], ['堆场占用', '73%']],
    trend: { title: '集装箱吞吐趋势', name: '吞吐量', data: [3200, 3600, 3100, 4200, 4500, 3900, 4400] },
    table1: { title: '泊位作业计划', cols: [['berth', '泊位'], ['ship', '船舶'], ['status', '状态']], rows: [['1#', '中远希望', '装卸中'], ['2#', '长荣恒星', '装卸中'], ['3#', '马士基', '待泊'], ['4#', '东方宁波', '待泊'], ['5#', '地中海莱拉', '计划']] },
    pie: { title: '货种结构', data: [{ name: '集装箱', value: 62 }, { name: '散货', value: 21 }, { name: '件杂', value: 11 }, { name: '液体', value: 6 }] },
    kpi2: [['岸桥', '32/36 作业'], ['场桥', '48/52 作业'], ['集卡平均周转', '28min']],
    table2: { title: '集卡调度', cols: [['plate', '车牌'], ['task', '任务'], ['status', '状态']], rows: [['鲁A·8821', '3#→堆场C', '在途'], ['鲁B·3302', '闸口→1#', '排队'], ['鲁C·9915', '堆场D→5#', '完成']] },
    bar: { title: '分时集疏港', name: '集疏港量', data: [820, 640, 560, 900, 1120, 980, 860] },
  },
  {
    key: 'airport', name: '智慧机场', theme: 'city-blue',
    industry: ['机场', 'airport', '民航'],
    description: '航班起降、延误分析、机位廊桥、旅客吞吐、行李分拣、安检流量',
    projectName: '智慧机场运行指挥平台', title: '机场运行总览',
    notes: '航班正常性是核心；延误原因用饼图；地图用机场场面平面（双跑道/航站楼/机位）',
    mapTitle: '机场场面平面', sceneKey: 'airport-overview', kpi1Title: '航班与正常性',
    kpi1: [['今日航班', 486], ['放行正常率', '91%'], ['旅客吞吐', '6.8万']],
    trend: { title: '航班起降趋势', name: '架次', data: [42, 56, 68, 62, 74, 86, 78] },
    table1: { title: '延误航班', cols: [['flight', '航班'], ['delay', '延误'], ['reason', '原因']], rows: [['CA1234', '45min', '流量控制'], ['MU5678', '32min', '天气'], ['HU9012', '28min', '机务'], ['CZ3102', '22min', '流量控制'], ['MF8021', '18min', '旅客']] },
    pie: { title: '延误原因分布', data: [{ name: '流量控制', value: 11 }, { name: '天气', value: 8 }, { name: '机务', value: 5 }, { name: '旅客', value: 3 }] },
    kpi2: [['廊桥占用', '38/42'], ['远机位', '16'], ['行李分拣线', '6/6 运行']],
    table2: { title: '行李分拣告警', cols: [['line', '分拣线'], ['code', '告警'], ['status', '状态']], rows: [['L1', '堵包', '已处理'], ['L3', '读码失败', '处理中'], ['L5', '正常', '—'], ['L2', '滑槽满', '已处理']] },
    bar: { title: '分时客流', name: '旅客人数', data: [3200, 2800, 4100, 6200, 5800, 4600, 3900] },
  },
  {
    key: 'rail', name: '智慧轨道', theme: 'emerald-tech',
    industry: ['轨道', 'rail', '地铁', '轨道交通'],
    description: '在线列车、正点率、线路客流、信号设备、车站客流、故障处置',
    projectName: '智慧轨道交通运营平台', title: '线网运营总览',
    notes: '线网图/车站客流是重点；正点率与故障处置时长是核心指标',
    mapTitle: '线网运行 3D', kpi1: [['在线列车', 42], ['正点率', '99.2%'], ['今日客流', '128万']],
    trend: { title: '线网客流趋势', name: '客流量(万)', data: [86, 102, 118, 96, 124, 132, 110] },
    table1: { title: '线路运行状态', cols: [['line', '线路'], ['trains', '在线'], ['status', '状态']], rows: [['1号线', '12', '正常'], ['2号线', '10', '限速'], ['4号线', '9', '正常']] },
    pie: { title: '故障类型分布', data: [{ name: '信号', value: 3 }, { name: '车辆', value: 2 }, { name: '供电', value: 2 }, { name: '其他', value: 4 }] },
    kpi2: [['信号设备在线', '99.6%'], ['闸机', '428/432'], ['平均故障处置', '12min']],
    table2: { title: '车站客流 TOP', cols: [['station', '车站'], ['flow', '客流'], ['trend', '趋势']], rows: [['西直门', '3.2万', '↑'], ['国贸', '2.9万', '↑'], ['东直门', '2.6万', '→']] },
    bar: { title: '分时客流', name: '进站客流', data: [620, 1820, 2480, 1560, 980, 2140, 1760] },
  },
  {
    key: 'env', name: '智慧环保', theme: 'agri-green',
    industry: ['环保', 'env', '生态环境'],
    description: '空气质量、水质监测、污染源在线、超标预警、污水处理厂运行',
    projectName: '智慧生态环境监测平台', title: '生态环境总览',
    notes: 'AQI/PM2.5 与超标点位是核心；地图按行政区着色；超标联动执法',
    mapTitle: '区域环境 3D', kpi1: [['AQI', 62], ['超标点位', 3], ['优良天数', '286天']],
    trend: { title: 'PM2.5 趋势', name: 'PM2.5(μg/m³)', data: [38, 42, 35, 46, 32, 28, 34] },
    table1: { title: '污染源超标', cols: [['site', '企业'], ['type', '因子'], ['status', '状态']], rows: [['某化工', 'SO₂', '超标1.2倍'], ['某热电', 'NOx', '超标0.8倍'], ['某污水厂', 'COD', '正常']] },
    pie: { title: '污染类型', data: [{ name: '废气', value: 8 }, { name: '废水', value: 5 }, { name: '固废', value: 3 }, { name: '噪声', value: 2 }] },
    kpi2: [['污水厂', '12/12 运行'], ['在线监测站', '86/88'], ['处理率', '98.4%']],
    table2: { title: '监测站状态', cols: [['station', '站点'], ['aqi', 'AQI'], ['status', '状态']], rows: [['城东站', '58', '正常'], ['工业园站', '96', '轻度污染'], ['河湾站', '72', '正常']] },
    bar: { title: '分时浓度', name: 'PM2.5', data: [30, 28, 34, 42, 38, 32, 29] },
  },
  {
    key: 'new-energy', name: '智慧新能源', theme: 'aurora-purple',
    industry: ['新能源', 'new-energy', '风电', '光伏', '储能'],
    description: '风光储一体：实时出力、储能 SOC、场站负荷、弃风弃光率、设备可利用率',
    projectName: '风光储一体化运营平台', title: '新能源场站总览',
    notes: '出力曲线与 SOC 是核心；地图按场站分布；弃风弃光是考核指标',
    mapTitle: '场站分布 3D', kpi1: [['实时出力', '142MW'], ['储能 SOC', '68%'], ['弃风率', '2.1%']],
    trend: { title: '风光出力曲线', name: '总出力(MW)', data: [86, 112, 138, 152, 146, 124, 98] },
    table1: { title: '场站运行', cols: [['site', '场站'], ['power', '出力'], ['status', '状态']], rows: [['张北风电', '62MW', '正常'], ['察北光伏', '48MW', '正常'], ['尚义储能', '充 12MW', '充电']] },
    pie: { title: '能源构成', data: [{ name: '风电', value: 58 }, { name: '光伏', value: 34 }, { name: '储能', value: 8 }] },
    kpi2: [['逆变器', '412/420'], ['风机', '86/88'], ['可利用率', '99.1%']],
    table2: { title: '储能簇状态', cols: [['cluster', '簇'], ['soc', 'SOC'], ['temp', '温度']], rows: [['C1', '72%', '28℃'], ['C2', '65%', '31℃'], ['C3', '58%', '35℃']] },
    bar: { title: '分时出力', name: '出力(MW)', data: [62, 78, 96, 118, 132, 108, 84] },
  },
  {
    key: 'corridor', name: '智慧管廊', theme: 'night-black',
    industry: ['管廊', 'corridor', '地下管廊'],
    description: '地下综合管廊：舱室环境、入侵告警、风机水泵、消防、巡检与能耗',
    projectName: '地下综合管廊监控平台', title: '管廊运行总览',
    notes: '舱室分区图是重点；入侵/火灾是最高优先级；环境四参（温度/湿度/氧气/甲烷）常驻',
    mapTitle: '管廊分段 3D', kpi1: [['投运舱室', 24], ['入侵告警', 1], ['环境达标率', '99.6%']],
    trend: { title: '舱室温度趋势', name: '温度(℃)', data: [24, 26, 28, 27, 29, 31, 28] },
    table1: { title: '舱室状态', cols: [['bay', '舱室'], ['temp', '温度'], ['status', '状态']], rows: [['A-12', '29℃', '正常'], ['B-08', '34℃', '偏高'], ['C-05', '26℃', '正常']] },
    pie: { title: '告警类型', data: [{ name: '入侵', value: 3 }, { name: '环境', value: 5 }, { name: '设备', value: 4 }, { name: '通信', value: 1 }] },
    kpi2: [['风机', '36/40 运行'], ['排水泵', '18/20'], ['消防主机', '在线']],
    table2: { title: '巡检任务', cols: [['task', '任务'], ['owner', '人员'], ['status', '状态']], rows: [['A 段日巡', '张工', '进行中'], ['B 段周检', '李工', '待开始'], ['C 段维修', '王工', '已完成']] },
    bar: { title: '分时能耗', name: '用电(kWh)', data: [820, 640, 560, 720, 880, 960, 900] },
  },
];

INDUSTRY_TEMPLATES.push(...EXTRA_SEEDS.map(buildIndustryTemplate));

/* 智慧医疗 · 互联网医院：首页总览（院区场景 + 数智员工辅助诊疗任务） */
const MEDICAL_TEMPLATE: IndustryTemplate = {
  key: 'medical',
  name: '智慧医疗',
  industry: ['医疗', 'medical', '互联网医院', '智慧医院', 'healthcare'],
  description: '互联网医院与智慧医院：在线诊疗、门诊住院、AI 辅助诊疗（影像分析 / 报告解读）、慢病随访',
  theme: 'medical-teal',
  layout: 'screen-main',
  ratio: '332',
  menu: [
    { key: 'home', label: '运行总览' },
    { key: 'run', label: '在线诊疗' },
    { key: 'video', label: '门诊住院' },
    { key: 'diagnosis', label: 'AI 辅助诊疗' },
    { key: 'security', label: '慢病随访' },
  ],
  projectName: '智慧医疗 · 互联网医院平台',
  home: {
    title: '智慧医疗 · 互联网医院运行总览',
    regions: [
      // 运营态势直接吃患者端实时事件（/api/medical/live/cards），挂号/问诊/报告一落地此卡即跳动
      { id: 'm1', zone: 'left-top', component: 'MedicalLiveStat', icon: 'mdi:hospital-building', title: '运营态势 · 实时', options: {} },
      { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '近 7 日业务量', options: { dataPolicy: 'source-first', chartType: 'dual', categories: ['12-17', '12-18', '12-19', '12-20', '12-21', '12-22', '12-23'], series: [{ name: '门诊量', data: [8206, 8364, 8412, 8288, 8530, 8420, 8642] }, { name: '在线问诊', data: [2684, 2740, 2712, 2658, 2796, 2764, 2860] }] } , binding: { type: 'rest', url: '/api/medical/analytics/home/m2', method: 'GET', poll: 15000 } },
      { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '科室接诊 TOP', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'dept', label: '科室' }, { prop: 'online', label: '在线问诊' }, { prop: 'offline', label: '门诊量' }, { prop: 'wait', label: '候诊' }], data: [{ dept: '呼吸内科', online: 296, offline: 1268, wait: '46 分钟' }, { dept: '心血管内科', online: 412, offline: 1086, wait: '38 分钟' }, { dept: '儿科', online: 264, offline: 968, wait: '42 分钟' }, { dept: '内分泌科', online: 368, offline: 786, wait: '22 分钟' }, { dept: '全科医学', online: 486, offline: 642, wait: '14 分钟' }, { dept: '皮肤科', online: 218, offline: 386, wait: '12 分钟' }], scroll: true, poll: 5000 } , binding: { type: 'rest', url: '/api/medical/analytics/home/m3', method: 'GET', poll: 15000 } },
      { id: 'm4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '院区总览 · 门诊 / 急诊 / 医技 / 住院 / 互联网医院', options: { industry: 'med-overview', title: '院区总览 · 门诊 / 急诊 / 医技 / 住院 / 互联网医院' } },
      { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '线上服务构成', options: { showLegend: false, dataPolicy: 'source-first', chartType: 'pie', series: [{ name: '单', data: [{ name: '在线问诊', value: 2860 }, { name: '预约挂号', value: 4120 }, { name: '报告查询', value: 1860 }, { name: '在线续方', value: 412 }] }] } , binding: { type: 'rest', url: '/api/medical/analytics/home/m5', method: 'GET', poll: 15000 } },
      { id: 'm6', zone: 'right-middle', component: 'MedicalAiFunnel', icon: 'mdi:robot', title: 'AI 当日处理量 · 五条业务线', options: {} },
      { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:robot', title: '数智员工 · 今日任务', options: { dataPolicy: 'source-first', columns: [{ prop: 'time', label: '时间' }, { prop: 'task', label: '任务' }, { prop: 'scope', label: '覆盖' }, { prop: 'status', label: '状态' }], data: [{ time: '08:20', task: '影像 AI 初筛', scope: '1,204 例', status: '已完成' }, { time: '09:40', task: '检验结果异常解读', scope: '1,180 份', status: '进行中' }, { time: '10:15', task: '危急值闭环提醒', scope: '9 例', status: '已通知' }, { time: '14:10', task: '病历内涵质控', scope: '218 份', status: '进行中' }, { time: '16:30', task: '慢病 AI 外呼随访', scope: '1,286 次', status: '已完成' }], scroll: true, poll: 5000 } , binding: { type: 'rest', url: '/api/medical/analytics/home/m7', method: 'GET', poll: 15000 } },
      { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时业务量', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], series: [{ name: '门诊', data: [1268, 1586, 1086, 862, 796, 328, 96] }, { name: '在线问诊', data: [186, 342, 268, 396, 452, 386, 268] }] } , binding: { type: 'rest', url: '/api/medical/analytics/home/m8', method: 'GET', poll: 15000 } },
    ],
  },
  notes: '院区用 bld 块做门诊/医技/住院楼、gate 做院区主入口；线上链路与 AI 影像用 block 卡片 + flow 连线；慢病随访用 nodes 做社区网点、dashed flow 做网格连线',
};

INDUSTRY_TEMPLATES.push(MEDICAL_TEMPLATE);

/* ============================================================
 * 行业首页档案（2026-11-27）
 *
 * 问题：早期模板统一套用「首页总览 / 运行监视 / 视频监视 / 设备诊断 / 综合安防」，
 * 中央主视觉绝大多数走 GisFactory3D（只程序化生成油气场站的储罐/球罐/管线），
 * 于是电力、机场、港口、矿山也显示油气罐区——行业错位。
 *
 * 修复：按行业给出「头部菜单 + 中央主视觉」两份档案，模板装配后统一覆盖：
 *  - scene: 'xxx' → 换 IndustryScene（2D 行业平面/接线图，行业各自不同）
 *  - scene: 'keep' → 保留模板原组件（GisFactory3D 油气 / GisCity3D 城市 / FreeMap 地理）
 * ============================================================ */
interface IndustryProfile {
  /** 头部菜单（5 项，首页固定第一项 key=home，其余 nav1..nav4） */
  menu: string[];
  /** 中央主视觉：IndustryScene 的行业 key，或 keep / map */
  scene?: string;
  /** 主视觉标题 */
  sceneTitle?: string;
}

const INDUSTRY_PROFILES: Record<string, IndustryProfile> = {
  traffic: {
    menu: ['路网总览', '交通流量', '信号控制', '事件处置', '视频卡口'],
    scene: 'traffic-overview',
    sceneTitle: '城市路网 · 快速路环线 / 主干道 / 高速出入口',
  },
  water: {
    menu: ['供水总览', '管网运行', '泵站调度', '水质监测', '巡检工单'],
    scene: 'water-overview',
    sceneTitle: '城市供水 · 水源 / 水厂 / 主干环 / DMA 分区',
  },
  city: {
    menu: ['城市总览', '运行监视', '视频监视', '设备诊断', '综合安防'],
    scene: 'city-overview',
    sceneTitle: '城市一张图 · 快速路 / 轨道 / 街区 / 市政设施',
  },
  agri: {
    menu: ['农场总览', '环境监测', '灌溉控制', '农机作业', '产量分析'],
    scene: 'agri-overview',
    sceneTitle: '农场一张图 · 田块 / 大棚 / 机井 / 渠系',
  },
  'power-factory': {
    menu: ['电厂总览', '机组运行', '电网潮流', '能耗分析', '告警中心'],
    scene: 'power-plant',
    sceneTitle: '厂区总平面 · 机组 / 冷却塔 / 升压站',
  },
  gas: {
    menu: ['燃气总览', '管网运行', '场站监控', '施工监护', '应急指挥'],
    scene: 'cg-city',
  },
  oil: {
    menu: ['油田总览', '采油生产', '集输管网', '联合站', '安全应急'],
    scene: 'oil-field',
    sceneTitle: '油田一张图 · 井排 / 联合站',
  },
  'natural-gas': {
    menu: ['管网总览', '场站监控', '输气运行', '泄漏监测', '能效分析'],
    scene: 'gas-longhaul',
    sceneTitle: '长输管网与流向 · 蒙西线 / 陕京线',
  },
  forest: {
    menu: ['林场总览', '火险监测', '巡护管理', '畜牧存栏', '生态分析'],
    scene: 'forest-overview',
    sceneTitle: '林场林班与瞭望塔分布',
  },
  safety: {
    menu: ['安全总览', '风险分区', '隐患排查', '特殊作业', '应急演练'],
    scene: 'generic',
    sceneTitle: '风险分区平面',
  },
  iot: {
    menu: ['设备总览', '设备在线', '告警中心', '场景联动', '数据分析'],
    scene: 'generic',
    sceneTitle: '设备点位分布',
  },
  'power-energy': {
    menu: ['能源总览', '发电监视', '电网运行', '能耗分析', '告警中心'],
    scene: 'nre-overview',
    sceneTitle: '风光储场站 · 光伏 / 风电 / 储能 / 升压站',
  },
  campus: {
    menu: ['校园总览', '教学运行', '安防监控', '能耗管理', '后勤保障'],
    scene: 'campus',
    sceneTitle: '北京邮电大学西土城校区',
  },
  park: {
    menu: ['园区总览', '企业运行', '能耗监测', '安防通行', '招商服务'],
    scene: 'park-overview',
    sceneTitle: '园区总平面 · 建筑 / 道路 / 视频点位',
  },
  aerospace: {
    menu: ['任务总览', '飞行监视', '测控网', '载荷状态', '安全管控'],
    scene: 'map',
  },
  'smart-home': {
    menu: ['家居总览', '设备监视', '场景联动', '能耗分析', '家庭安防'],
    scene: 'generic',
    sceneTitle: '户型点位平面',
  },
  chemical: {
    menu: ['园区总览', '装置运行', '罐区监控', '危化品管理', '报警处置'],
    scene: 'chem-park',
    sceneTitle: '园区总平面 · 装置区 / 罐区 / 管廊',
  },
  mine: {
    menu: ['矿区总览', '采剥作业', '运输调度', '选煤生产', '安全监测'],
    scene: 'mine-overview',
    sceneTitle: '露天矿区 · 台阶采场 / 破碎站 / 选煤厂 / 排土场',
  },
  port: {
    menu: ['港口总览', '泊位计划', '岸桥作业', '堆场管理', '集卡调度'],
    scene: 'port-overview',
    sceneTitle: '港区一张图 · 航道 / 泊位 / 箱区 / 闸口',
  },
  airport: {
    menu: ['机场总览', '航班动态', '机位资源', '行李系统', '场面监视'],
    scene: 'airport-overview',
    sceneTitle: '空港一张图 · 跑道 / 航站楼 / 机位 / 围界',
  },
  rail: {
    menu: ['线路总览', '列车运行', '站台客流', '信号设备', '应急处置'],
    scene: 'rail',
    sceneTitle: '线路运行图',
  },
  env: {
    menu: ['环保总览', '排放监测', '污水处理', '空气质量', '执法检查'],
    scene: 'generic',
    sceneTitle: '环保设施分布',
  },
  'new-energy': {
    menu: ['场站总览', '发电监视', '储能管理', '并网质量', '运维工单'],
    scene: 'energy-station',
    sceneTitle: '新能源场站平面',
  },
  corridor: {
    menu: ['管廊总览', '管线运行', '泄漏监测', '巡检管理', '应急处置'],
    scene: 'generic',
    sceneTitle: '管廊分段平面',
  },
};

/** 装配后统一覆盖菜单与中央主视觉（必须在所有 push 之后执行） */
function applyIndustryProfiles(): void {
  for (const t of INDUSTRY_TEMPLATES) {
    const p = INDUSTRY_PROFILES[t.key];
    if (!p) continue;
    t.menu = p.menu.map((label, i) => ({ key: i === 0 ? 'home' : `nav${i}`, label }));
    if (!p.scene || p.scene === 'keep' || p.scene === 'map') continue;
    const center = t.home.regions.find((r) => r.zone === 'center');
    if (!center) continue;
    center.component = 'IndustryScene';
    center.icon = 'mdi:vector-square';
    center.title = p.sceneTitle ?? center.title;
    center.options = { industry: p.scene, title: p.sceneTitle ?? center.title };
  }
}

applyIndustryProfiles();


/* ============================================================
 * 二级页面（2026-11-27）：菜单能真的切页
 *
 * 之前模板只有首页，点「航班动态 / 机位资源 / 电网潮流…」只高亮不跳转
 * （ScreenPage.onMenu 找不到 menuKey 对应页面）。这里为主要行业补 4 个二级页，
 * 每页沿用 screen-main 八区骨架 + 通用组件，内容按行业语义各自不同。
 * ============================================================ */
function subPage(menuKey: string, title: string, regions: IndustryPageRegion[]) {
  return { menuKey, title, layout: 'screen-main', regions };
}

const AIRPORT_PAGES = [
  subPage('nav1', '航班动态', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:airplane', title: '今日航班', options: { items: [{ label: '计划', value: 486 }, { label: '已执行', value: 412 }, { label: '延误', value: 27 }] } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '进出港架次', options: { chartType: 'line', series: [{ name: '进港', data: [28, 34, 41, 38, 45, 52, 47] }, { name: '出港', data: [26, 31, 44, 40, 48, 50, 44] }] } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '延误航班', options: { columns: [{ prop: 'flight', label: '航班' }, { prop: 'delay', label: '延误' }, { prop: 'reason', label: '原因' }], data: [{ flight: 'CA1234', delay: '45min', reason: '流量控制' }, { flight: 'MU5678', delay: '32min', reason: '天气' }, { flight: 'HU9012', delay: '28min', reason: '机务' }], scroll: true, poll: 5000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '机场场面图', options: { industry: 'airport', title: '机场场面图' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '延误原因分布', options: { chartType: 'pie', series: [{ name: '原因', data: [{ name: '流量控制', value: 11 }, { name: '天气', value: 8 }, { name: '机务', value: 5 }, { name: '旅客', value: 3 }] }] } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:gauge', title: '运行品质', options: { items: [{ label: '放行正常率', value: '91%' }, { label: '靠桥率', value: '78%' }, { label: '平均滑出', value: '12min' }] } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '航班动态', options: { columns: [{ prop: 'flight', label: '航班' }, { prop: 'time', label: '计划' }, { prop: 'status', label: '状态' }], data: [{ flight: 'CA1234', time: '10:20', status: '延误' }, { flight: 'MU5678', time: '10:45', status: '登机' }, { flight: 'HU9012', time: '11:05', status: '起飞' }], scroll: true, poll: 5000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时客流', options: { chartType: 'bar', series: [{ name: '旅客', data: [3200, 4100, 5200, 4800, 5600, 6200, 5400] }] } },
  ]),
  subPage('nav2', '机位资源', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:parking', title: '机位利用', options: { items: [{ label: '机位总数', value: 240 }, { label: '占用中', value: 168 }, { label: '靠桥率', value: '78%' }] } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '机位周转', options: { chartType: 'line', series: [{ name: '周转架次', data: [142, 156, 168, 172, 165, 178, 186] }] } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '机位占用', options: { columns: [{ prop: 'stand', label: '机位' }, { prop: 'flight', label: '航班' }, { prop: 'status', label: '状态' }], data: [{ stand: 'A12', flight: 'CA1234', status: '占用' }, { stand: 'B07', flight: 'MU5678', status: '即将出港' }, { stand: 'C21', flight: '—', status: '空闲' }], scroll: true, poll: 5000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '机位分布', options: { industry: 'airport', title: '机位分布' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '机位类型', options: { chartType: 'pie', series: [{ name: '类型', data: [{ name: '近机位', value: 96 }, { name: '远机位', value: 108 }, { name: '货运', value: 36 }] }] } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:gauge', title: '廊桥状态', options: { items: [{ label: '可用廊桥', value: '88/96' }, { label: '对接中', value: 72 }, { label: '维修', value: 8 }] } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '指廊占用', options: { columns: [{ prop: 'pier', label: '指廊' }, { prop: 'used', label: '占用' }, { prop: 'rate', label: '占用率' }], data: [{ pier: 'A 指廊', used: '28/32', rate: '88%' }, { pier: 'B 指廊', used: '26/32', rate: '81%' }, { pier: 'C 卫星厅', used: '18/24', rate: '75%' }], scroll: true, poll: 5000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '机位释放', options: { chartType: 'bar', series: [{ name: '释放数', data: [12, 18, 22, 16, 20, 24, 19] }] } },
  ]),
  subPage('nav3', '行李系统', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:bag-suitcase', title: '行李处理', options: { items: [{ label: '今日行李', value: '3.2万' }, { label: '分拣成功', value: '99.2%' }, { label: '堵包', value: 2 }] } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '行李处理量', options: { chartType: 'line', series: [{ name: '件/小时', data: [1800, 2200, 2600, 3100, 2800, 3200, 2900] }] } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '分拣告警', options: { columns: [{ prop: 'line', label: '分拣线' }, { prop: 'alarm', label: '告警' }, { prop: 'status', label: '状态' }], data: [{ line: 'L1', alarm: '堵包', status: '已处理' }, { line: 'L3', alarm: '读码失败', status: '处理中' }, { line: 'L5', alarm: '正常', status: '—' }], scroll: true, poll: 5000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '行李分拣布局', options: { industry: 'generic', title: '行李分拣布局' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '行李状态', options: { chartType: 'pie', series: [{ name: '状态', data: [{ name: '已装载', value: 62 }, { name: '分拣中', value: 26 }, { name: '待提取', value: 9 }, { name: '异常', value: 3 }] }] } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:gauge', title: '转盘占用', options: { items: [{ label: '转盘', value: '12/14' }, { label: '平均等待', value: '6.4min' }, { label: '超时行李', value: 14 }] } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '转盘状态', options: { columns: [{ prop: 'carousel', label: '转盘' }, { prop: 'flight', label: '航班' }, { prop: 'status', label: '状态' }], data: [{ carousel: 'B1', flight: 'CA1234', status: '投放中' }, { carousel: 'B3', flight: 'MU5678', status: '等待' }, { carousel: 'B5', flight: '—', status: '空闲' }], scroll: true, poll: 5000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时行李量', options: { chartType: 'bar', series: [{ name: '件', data: [1200, 1600, 2100, 2400, 2200, 2600, 2300] }] } },
  ]),
  subPage('nav4', '场面监视', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:radar', title: '场面态势', options: { items: [{ label: '在場航空器', value: 38 }, { label: '场内车辆', value: 126 }, { label: '机坪事件', value: 2 }] } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '场面流量', options: { chartType: 'line', series: [{ name: '滑行架次', data: [22, 26, 31, 28, 33, 36, 30] }] } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '车辆动态', options: { columns: [{ prop: 'vehicle', label: '车辆' }, { prop: 'area', label: '区域' }, { prop: 'status', label: '状态' }], data: [{ vehicle: '牵引车 12', area: 'T2 机坪', status: '作业中' }, { vehicle: '摆渡车 03', area: 'A 指廊', status: '运行' }, { vehicle: '加油车 07', area: 'B 机坪', status: '待命' }], scroll: true, poll: 5000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '场面监视', options: { industry: 'airport', title: '场面监视' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '区域密度', options: { chartType: 'pie', series: [{ name: '区域', data: [{ name: 'T2 机坪', value: 38 }, { name: 'A 指廊', value: 42 }, { name: 'B 指廊', value: 36 }, { name: '货运区', value: 10 }] }] } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:gauge', title: '运行效率', options: { items: [{ label: '平均滑行', value: '8.6min' }, { label: '机坪拥堵', value: '低' }, { label: '车辆准点', value: '96%' }] } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '机坪事件', options: { columns: [{ prop: 'event', label: '事件' }, { prop: 'area', label: '位置' }, { prop: 'level', label: '等级' }], data: [{ event: '车辆越界', area: 'B 机坪', level: '提示' }, { event: 'FOD 报警', area: '跑道 18L', level: '预警' }, { event: '违规停车', area: 'T2 廊桥', level: '提示' }], scroll: true, poll: 5000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '滑行时长', options: { chartType: 'bar', series: [{ name: '分钟', data: [7, 9, 8, 11, 8, 7, 9] }] } },
  ]),
];

/* ---------- 港口：四页四套布局，不再是同一张 332 骨架 ---------- */
const PORT_PAGES = [
  // 泊位计划：整页内容（顶部头部 + 全宽计划表 + 占用柱图），不用左中右浮层
  { menuKey: 'nav1', title: '泊位计划', layout: 'screen-bottom', regions: [
    { id: 's1', zone: 'main', component: 'FreeTable', icon: 'mdi:table-large', title: '泊位作业计划', options: { scroll: true, poll: 5000, columns: [{ prop: 'berth', label: '泊位' }, { prop: 'ship', label: '船舶' }, { prop: 'eta', label: 'ETA' }, { prop: 'etd', label: 'ETD' }, { prop: 'status', label: '状态' }], data: [
      { berth: '1# 泊位', ship: 'COSCO SHIPPING ARIES', eta: '11-27 08:20', etd: '11-27 18:40', status: '作业中' },
      { berth: '2# 泊位', ship: 'MSC VEGA', eta: '11-27 12:10', etd: '11-28 02:30', status: '待靠泊' },
      { berth: '3# 泊位', ship: 'EVER GLORY', eta: '11-27 14:45', etd: '11-28 06:10', status: '待靠泊' },
      { berth: '4# 泊位', ship: 'OOCL NINGBO', eta: '11-27 16:30', etd: '11-28 09:00', status: '计划中' },
      { berth: '5# 泊位', ship: 'CMA CGM LYRA', eta: '11-28 02:00', etd: '11-28 15:20', status: '计划中' },
    ] } },
    { id: 's2', zone: 'main', component: 'FreeChart', icon: 'mdi:chart-bar', title: '泊位占用（未来 12 小时）', options: { chartType: 'bar', series: [{ name: '占用泊位', data: [4, 3, 2, 3, 4, 5, 4, 3] }] } },
  ] },
  // 岸桥作业：三栏、无底部图，中区更高
  subPage('nav2', '岸桥作业', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:crane', title: '岸桥作业', options: { items: [{ label: '在役岸桥', value: '18/20' }, { label: '平均台时效率', value: '28.4 箱/h' }, { label: '作业中断', value: 1 }] } },
    { id: 's2', zone: 'left-middle', component: 'FreeTable', icon: 'mdi:table-large', title: '岸桥清单', options: { scroll: true, poll: 5000, columns: [{ prop: 'crane', label: '岸桥' }, { prop: 'ship', label: '作业船舶' }, { prop: 'eff', label: '效率' }, { prop: 'status', label: '状态' }], data: [
      { crane: 'QC01', ship: 'COSCO ARIES', eff: '31.2', status: '作业中' },
      { crane: 'QC04', ship: 'COSCO ARIES', eff: '29.6', status: '作业中' },
      { crane: 'QC09', ship: 'EVER GLORY', eff: '26.8', status: '作业中' },
      { crane: 'QC12', ship: '—', eff: '—', status: '保养' },
    ] } },
    { id: 's3', zone: 'left-bottom', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '台时效率趋势', options: { chartType: 'line', series: [{ name: '箱/h', data: [26, 28, 30, 29, 31, 28, 30] }] } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '岸桥作业面', options: { industry: 'port', title: '岸桥作业面' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-bar', title: '各泊位装卸量', options: { chartType: 'bar', series: [{ name: 'TEU', data: [1820, 2400, 1560, 980, 460] }] } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:gauge', title: '船舶在港', options: { items: [{ label: '在港船舶', value: 6 }, { label: '平均等泊', value: '2.4h' }, { label: '准班率', value: '94%' }] } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '作业异常', options: { scroll: true, poll: 5000, columns: [{ prop: 'time', label: '时间' }, { prop: 'item', label: '异常' }, { prop: 'status', label: '处理' }], data: [
      { time: '10:12', item: 'QC09 大车行走故障', status: '已修复' },
      { time: '11:40', item: 'QC04 吊具故障', status: '处理中' },
      { time: '13:05', item: '1# 泊位 涌浪偏大', status: '监控中' },
    ] } },
  ]),
  // 堆场管理：左整列大表 + 中央堆场 + 右侧一个饼 + 底部周转柱图
  subPage('nav3', '堆场管理', [
    { id: 's1', zone: 'left', component: 'FreeTable', icon: 'mdi:table-large', title: '箱区堆存', options: { scroll: true, poll: 5000, columns: [{ prop: 'yard', label: '箱区' }, { prop: 'used', label: '堆存' }, { prop: 'rate', label: '利用率' }, { prop: 'status', label: '状态' }], data: [
      { yard: 'A 区', used: '1820/2400', rate: '76%', status: '正常' },
      { yard: 'B 区', used: '2140/2400', rate: '89%', status: '紧张' },
      { yard: 'C 区', used: '1260/2000', rate: '63%', status: '正常' },
      { yard: 'D 区', used: '960/1600', rate: '60%', status: '正常' },
      { yard: 'E 区', used: '1480/1600', rate: '93%', status: '告警' },
      { yard: '危险品区', used: '86/120', rate: '72%', status: '受控' },
      { yard: '冷藏区', used: '240/300', rate: '80%', status: '正常' },
    ] } },
    { id: 's2', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '堆场箱区分布', options: { industry: 'port', title: '堆场箱区分布' } },
    { id: 's3', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '箱型结构', options: { chartType: 'pie', series: [{ name: '箱型', data: [{ name: '20GP', value: 4200 }, { name: '40GP', value: 3100 }, { name: '40HQ', value: 2650 }, { name: '冷藏', value: 240 }, { name: '危险品', value: 86 }] }] } },
    { id: 's5', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:gauge', title: '堆场效率', options: { items: [{ label: '平均堆存', value: '4.2 天' }, { label: '翻箱率', value: '8.6%' }, { label: '提箱等待', value: '26min' }] } },
    { id: 's6', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '待提箱区', options: { scroll: true, poll: 5000, columns: [{ prop: 'yard', label: '箱区' }, { prop: 'cnt', label: '待提' }, { prop: 'age', label: '最长' }], data: [{ yard: 'A 区', cnt: 128, age: '6 天' }, { yard: 'B 区', cnt: 96, age: '4 天' }, { yard: 'E 区', cnt: 42, age: '9 天' }] } },
    { id: 's4', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '堆场周转', options: { chartType: 'line', series: [{ name: '进场', data: [820, 960, 1040, 980, 1120, 1060, 990] }, { name: '出场', data: [760, 900, 1010, 1020, 1080, 1120, 1040] }] } },
  ]),
  // 集卡调度：抽屉式（左侧车辆队列 + 右侧调度大屏）
  { menuKey: 'nav4', title: '集卡调度', layout: 'screen-drawer', regions: [
    { id: 's1', zone: 'drawer', component: 'FreeTable', icon: 'mdi:table-large', title: '集卡队列', options: { scroll: true, poll: 5000, columns: [{ prop: 'truck', label: '集卡' }, { prop: 'status', label: '状态' }], data: [
      { truck: 'T-102', task: 'A区-闸口', status: '运输中' },
      { truck: 'T-118', task: 'B区-岸桥', status: '等待' },
      { truck: 'T-126', task: 'C区-闸口', status: '运输中' },
      { truck: 'T-133', task: 'A区-岸桥', status: '空闲' },
      { truck: 'T-141', task: 'E区-闸口', status: '运输中' },
    ] } },
    { id: 's2', zone: 'main', component: 'IndustryScene', icon: 'mdi:vector-square', title: '集卡调度路径', options: { industry: 'port', title: '集卡调度路径' } },
    { id: 's3', zone: 'main', component: 'FreeChart', icon: 'mdi:chart-bar', title: '集卡任务量（近 7 小时）', options: { chartType: 'bar', series: [{ name: '任务', data: [128, 146, 162, 154, 138, 152, 168] }] } },
  ] },
];

/* ============================================================
 * 智慧医疗 · 互联网医院（2026-12-18）
 * 四个二级页：在线诊疗 / 门诊住院 / AI 辅助诊疗 / 慢病随访
 * 中区主视觉分别用 med-net / med-clinic / med-ai / med-follow 四套场景
 * ============================================================ */
const MED_PAGES = [
  subPage('nav1', '在线诊疗', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:stethoscope', title: '在线问诊态势', options: { dataPolicy: 'source-first', dataPath: 'counters', items: [{ label: '今日问诊', value: '2,860 单' }, { label: '在线医生', value: '128 人' }, { label: '平均响应', value: '3.2 分钟' }] }, binding: { type: 'rest', url: '/api/medical/live', method: 'GET', poll: 15000 } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '分时问诊量', options: { dataPolicy: 'source-first', chartType: 'line', categories: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], series: [{ name: '图文问诊', data: [186, 342, 268, 396, 452, 386, 268] }, { name: '视频问诊', data: [42, 86, 64, 112, 138, 96, 58] }] }, binding: { type: 'rest', url: '/api/medical/analytics/nav1/s2', method: 'GET', poll: 15000 } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '科室接诊量', options: { dataPolicy: 'source-first', columns: [{ prop: 'dept', label: '科室' }, { prop: 'count', label: '问诊量' }, { prop: 'resp', label: '平均响应' }, { prop: 'rate', label: '好评率' }], data: [{ dept: '全科医学', count: 486, resp: '2.1 分钟', rate: '98.6%' }, { dept: '心血管内科', count: 412, resp: '3.6 分钟', rate: '97.2%' }, { dept: '内分泌科', count: 368, resp: '4.2 分钟', rate: '96.8%' }, { dept: '呼吸内科', count: 296, resp: '4.8 分钟', rate: '95.4%' }, { dept: '儿科', count: 264, resp: '2.8 分钟', rate: '98.1%' }, { dept: '皮肤科', count: 218, resp: '3.4 分钟', rate: '97.6%' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/medical/analytics/nav1/s3', method: 'GET', poll: 15000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '互联网医院线上链路', options: { industry: 'med-net', title: '患者端 → 平台 → 医生 / 药师 / 配送' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '问诊类型', options: { dataPolicy: 'source-first', chartType: 'pie', series: [{ name: '单', data: [{ name: '图文', value: 1658 }, { name: '视频', value: 772 }, { name: '电话', value: 430 }] }] }, binding: { type: 'rest', url: '/api/medical/analytics/nav1/s5', method: 'GET', poll: 15000 } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:prescription', title: '处方与药品', options: { dataPolicy: 'source-first', items: [{ label: '电子处方', value: '412 张' }, { label: '药师审方', value: '412 张' }, { label: '配送发药', value: '386 单' }] }, binding: { type: 'rest', url: '/api/medical/analytics/nav1/s6', method: 'GET', poll: 15000 } },
    { id: 's7', zone: 'right-bottom', component: 'MedicalLiveQueue', icon: 'mdi:bell-ring', title: '实时诊疗事件 · 患者端 / 医生端联动', options: {} },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时处方量', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], series: [{ name: '处方', data: [26, 58, 42, 76, 92, 68, 50] }] }, binding: { type: 'rest', url: '/api/medical/analytics/nav1/s8', method: 'GET', poll: 15000 } },
    { id: 's9', zone: 'bottom', component: 'MedicalQcCard', icon: 'mdi:clipboard-check-outline', title: '报告质控', options: {} },
  ]),
  subPage('nav2', '门诊住院', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:hospital-building', title: '门诊态势', options: { dataPolicy: 'source-first', items: [{ label: '今日门诊', value: '8,642 人次' }, { label: '预约就诊率', value: '76%' }, { label: '平均等候', value: '23 分钟' }] } , binding: { type: 'rest', url: '/api/medical/analytics/nav2/s1', method: 'GET', poll: 15000 } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '近 7 日门诊量', options: { dataPolicy: 'source-first', chartType: 'line', categories: ['12-17', '12-18', '12-19', '12-20', '12-21', '12-22', '12-23'], series: [{ name: '门诊量', data: [8206, 8364, 8412, 8288, 8530, 8420, 8642] }], axisMin: 7600 } , binding: { type: 'rest', url: '/api/medical/analytics/nav2/s2', method: 'GET', poll: 15000 } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '科室门诊 TOP', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'dept', label: '科室' }, { prop: 'count', label: '门诊量' }, { prop: 'appt', label: '预约率' }, { prop: 'wait', label: '候诊' }], data: [{ dept: '呼吸内科', count: 1268, appt: '82%', wait: '46 分钟' }, { dept: '心血管内科', count: 1086, appt: '79%', wait: '38 分钟' }, { dept: '儿科', count: 968, appt: '74%', wait: '42 分钟' }, { dept: '骨科', count: 842, appt: '76%', wait: '28 分钟' }, { dept: '消化内科', count: 786, appt: '81%', wait: '24 分钟' }, { dept: '眼科', count: 642, appt: '72%', wait: '18 分钟' }], scroll: true, poll: 5000 } , binding: { type: 'rest', url: '/api/medical/analytics/nav2/s3', method: 'GET', poll: 15000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '门诊住院平面', options: { industry: 'med-clinic', title: '门诊大厅 / 诊区 / 检验 / 日间手术 / 住院病区' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '挂号渠道', options: { showLegend: false, dataPolicy: 'source-first', chartType: 'pie', series: [{ name: '人次', data: [{ name: '手机端', value: 5012 }, { name: '自助机', value: 1748 }, { name: '人工窗口', value: 1542 }, { name: '诊间加号', value: 340 }] }] } , binding: { type: 'rest', url: '/api/medical/analytics/nav2/s5', method: 'GET', poll: 15000 } },
    { id: 's6', zone: 'right-middle', component: 'MedicalWardFlow', icon: 'mdi:bed', title: '门诊 → 住院转化 · 床位与周转', options: { height: 152 } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '病区床位动态', options: { dataPolicy: 'source-first', columns: [{ prop: 'ward', label: '病区' }, { prop: 'bed', label: '床位' }, { prop: 'used', label: '使用率' }, { prop: 'status', label: '状态' }], data: [{ ward: '心内科 A 区', bed: '50', used: '100%', status: '满床' }, { ward: '神内科 B 区', bed: '50', used: '96%', status: '加床' }, { ward: '呼吸科 C 区', bed: '50', used: '92%', status: '正常' }, { ward: '普外科 D 区', bed: '50', used: '84%', status: '正常' }, { ward: '骨科 E 区', bed: '50', used: '88%', status: '正常' }], scroll: true, poll: 5000 } , binding: { type: 'rest', url: '/api/medical/analytics/nav2/s7', method: 'GET', poll: 15000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时门诊量', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00'], series: [{ name: '人次', data: [1268, 1642, 1586, 1086, 862, 796, 622] }] } , binding: { type: 'rest', url: '/api/medical/analytics/nav2/s8', method: 'GET', poll: 15000 } },
  ]),
  subPage('nav3', 'AI 辅助诊疗', [
    { id: 's1', zone: 'left-top', component: 'MedicalAiLoop', icon: 'mdi:check-decagram-outline', title: 'AI 阅片闭环', options: { height: 188 } },
    { id: 's2', zone: 'left-middle', component: 'MedicalLisLoop', icon: 'mdi:flask-outline', title: '检验 AI 分析 · LIS 流水线', options: { height: 156 } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: 'AI 辅助诊断建议', options: { dataPolicy: 'source-first', columns: [{ prop: 'case', label: '病例' }, { prop: 'concl', label: 'AI 结论' }, { prop: 'conf', label: '置信度' }, { prop: 'adopt', label: '医生处置' }], data: [{ case: 'CT-2086', concl: '肺结节 6mm', conf: '0.94', adopt: '已采纳' }, { case: 'CT-2071', concl: '钙化 312 CTA', conf: '0.88', adopt: '已采纳' }, { case: 'MR-1042', concl: '腰突 L4-L5', conf: '0.91', adopt: '已采纳' }, { case: 'DR-3368', concl: '桡骨骨折', conf: '0.76', adopt: '人工复核' }, { case: 'CT-2069', concl: '未见明显异常', conf: '0.97', adopt: '已采纳' }], scroll: true, poll: 5000 } , binding: { type: 'rest', url: '/api/medical/analytics/nav3/s3', method: 'GET', poll: 15000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: 'AI 影像中心', options: { industry: 'med-ai', title: 'CT / MR / PACS / AI 推理 / 阅片 / 报告' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: 'AI 调用构成', options: { showLegend: false, dataPolicy: 'source-first', chartType: 'pie', series: [{ name: '次', data: [{ name: '影像分析', value: 1286 }, { name: '报告解读', value: 1204 }, { name: '辅助诊断', value: 486 }, { name: '病历质控', value: 218 }] }] } , binding: { type: 'rest', url: '/api/medical/analytics/nav3/s5', method: 'GET', poll: 15000 } },
    { id: 's6', zone: 'right-middle', component: 'FreeTable', icon: 'mdi:hub-outline', title: 'AI + HIS 五能力', options: { dataPolicy: 'source-first', columns: [{ prop: 'name', label: '能力' }, { prop: 'where', label: '嵌入环节' }, { prop: 'count', label: '今日调用' }, { prop: 'adopt', label: '采纳率' }], data: [{ name: '辅助诊疗', where: '门诊接诊', count: '486 次', adopt: '86%' }, { name: '智能病历', where: '病历书写', count: '2,140 份', adopt: '92%' }, { name: '检验分析', where: 'LIS 初审', count: '4,286 管', adopt: '96.5%' }, { name: '影像诊断', where: 'PACS 阅片', count: '1,286 例', adopt: '86%' }, { name: '智能随访', where: '出院 / 慢病', count: '1,286 次', adopt: '92%' }], scroll: true, poll: 5000 } , binding: { type: 'rest', url: '/api/medical/analytics/nav3/s6', method: 'GET', poll: 15000 } },
    // 真实 CT 轴位 + AI 病灶标注，替代表格式的「待复核」清单，用于讲清影像 AI 落在哪一步
    { id: 's7', zone: 'right-bottom', component: 'MedicalCtViewer', icon: 'mdi:radiology-box', title: '影像 AI 阅片 · CT-2086', options: { url: '/medical/ct-lung-gw.png', x: 24.1, y: 40.5, size: 4.6, label: '磨玻璃结节 6.2 mm', badge: 'Lung-RADS 3 · 置信度 92%', hud: 'CT-2086 · 胸部 CT 平扫 · 层 26 / 64' } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时 AI 调用', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], series: [{ name: '次', data: [328, 474, 430, 542, 580, 412, 180] }] } , binding: { type: 'rest', url: '/api/medical/analytics/nav3/s8', method: 'GET', poll: 15000 } },
  ]),
  subPage('nav4', '慢病随访', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:heart-pulse', title: '慢病管理态势', options: { dataPolicy: 'source-first', items: [{ label: '在管患者', value: '12,470 人' }, { label: '血压达标率', value: '78.6%' }, { label: '血糖达标率', value: '64.2%' }] } , binding: { type: 'rest', url: '/api/medical/analytics/nav4/s1', method: 'GET', poll: 15000 } },
    { id: 's2', zone: 'left-middle', component: 'MedicalBpControl', icon: 'mdi:chart-timeline-variant', title: '血压达标率 · 口径与缺口', options: { height: 244 } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '今日随访任务', options: { dataPolicy: 'source-first', columns: [{ prop: 'patient', label: '患者' }, { prop: 'disease', label: '病种' }, { prop: 'plan', label: '随访方式' }, { prop: 'status', label: '状态' }], data: [{ patient: '赵**', disease: '高血压', plan: 'AI 外呼 + 血压复测', status: '已完成' }, { patient: '孙**', disease: '2 型糖尿病', plan: '家庭医生上门', status: '进行中' }, { patient: '周**', disease: '冠心病', plan: '门诊复诊提醒', status: '待执行' }, { patient: '吴**', disease: 'COPD', plan: '肺功能复查提醒', status: '待执行' }, { patient: '郑**', disease: '高血压', plan: '用药依从性回访', status: '已完成' }], scroll: true, poll: 5000 } , binding: { type: 'rest', url: '/api/medical/analytics/nav4/s3', method: 'GET', poll: 15000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '慢病随访网格', options: { industry: 'med-follow', title: '慢病中心 / 社区网点 / 家庭医生 / AI 外呼' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '病种构成', options: { showLegend: false, dataPolicy: 'source-first', chartType: 'pie', series: [{ name: '人', data: [{ name: '高血压', value: 5736 }, { name: '糖尿病', value: 3990 }, { name: '冠心病', value: 1746 }, { name: 'COPD', value: 998 }] }] } , binding: { type: 'rest', url: '/api/medical/analytics/nav4/s5', method: 'GET', poll: 15000 } },
    { id: 's6', zone: 'right-middle', component: 'MedicalFollowLoop', icon: 'mdi:phone-in-talk', title: 'AI 随访闭环 · 外呼到处置', options: { height: 152 } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '失访与处置', options: { dataPolicy: 'source-first', columns: [{ prop: 'community', label: '社区' }, { prop: 'lost', label: '失访' }, { prop: 'reason', label: '原因' }, { prop: 'action', label: '处置' }], data: [{ community: '丰台社区', lost: 38, reason: '电话变更', action: '网格员上门' }, { community: '朝阳社区', lost: 12, reason: '多次未接', action: '短信 + 复呼' }, { community: '通州社区', lost: 9, reason: '外出务工', action: '家属代管' }, { community: '西城社区', lost: 6, reason: '拒绝随访', action: '转门诊沟通' }], scroll: true, poll: 5000 } , binding: { type: 'rest', url: '/api/medical/analytics/nav4/s7', method: 'GET', poll: 15000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时外呼量', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00'], series: [{ name: '次', data: [186, 268, 242, 216, 198, 168, 108] }] } , binding: { type: 'rest', url: '/api/medical/analytics/nav4/s8', method: 'GET', poll: 15000 } },
  ]),
];

/* ============================================================
 * 智慧校园 · 北京邮电大学西土城校区（2026-12-24）
 * 四个二级页：教学运行 / 安防监控 / 能耗管理 / 后勤保障
 * 中区主视觉分别是 campus-teach / campus-gate / campus-energy / campus-logistics
 * 五套场景的楼栋矩形全部来自 OSM 实测 bbox（教一~教四 / 体育馆 / 食堂 / 各公寓 / 5 个校门），
 * 数据全部走 /api/campus/analytics/<页>/<区>，source-first，没有一条是内联壳数据
 * ============================================================ */
const CAMPUS_PAGES = [
  subPage('nav1', '教学运行', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:book-open-page-variant', title: '今日教学态势', options: { dataPolicy: 'source-first', items: [{ label: '今日排课', value: '512', unit: '节' }, { label: '教室在用', value: '153/186', unit: '间' }, { label: '到课率', value: '96.2%' }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav1/s1', method: 'GET', poll: 15000 } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '分时教室占用', options: { dataPolicy: 'source-first', chartType: 'line', axisMax: 30, categories: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], series: [{ name: '普通教室', data: [26, 25, 14, 25, 23, 15, 10] }, { name: '智慧教室', data: [10, 9, 5, 9, 9, 6, 4] }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav1/s2', method: 'GET', poll: 15000 } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '教室实时明细', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'room', label: '教室' }, { prop: 'cap', label: '容量' }, { prop: 'use', label: '实到' }, { prop: 'status', label: '状态' }], data: [{ room: '教一-101', cap: 120, use: 118, status: '使用中' }, { room: '教一-204', cap: 90, use: 86, status: '使用中' }, { room: '教二-305', cap: 90, use: 74, status: '使用中' }, { room: '教三-102', cap: 180, use: 0, status: '空闲' }, { room: '未来-A203', cap: 48, use: 46, status: '研讨中' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/analytics/nav1/s3', method: 'GET', poll: 15000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '教学区', options: { industry: 'campus-teach', title: '教一 / 教二 / 教三 / 教四 / 未来学习大楼' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '教室类型', options: { showLegend: false, dataPolicy: 'source-first', chartType: 'pie', series: [{ name: '间', data: [{ name: '多媒体教室', value: 118 }, { name: '普通教室', value: 32 }, { name: '智慧教室', value: 22 }, { name: '研讨型教室', value: 14 }] }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav1/s5', method: 'GET', poll: 15000 } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:projector', title: '教学资源', options: { dataPolicy: 'source-first', items: [{ label: '多媒体在线', value: '182/186', unit: '间' }, { label: '课表冲突', value: '0', unit: '起' }, { label: '自习室开放', value: '36', unit: '间' }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav1/s6', method: 'GET', poll: 15000 } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:door-open', title: '空置与设备异常', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'room', label: '教室' }, { prop: 'cap', label: '容量' }, { prop: 'status', label: '状态' }], data: [{ room: '教三-102', cap: 180, status: '空闲' }, { room: '教四-201', cap: 90, status: '空闲' }, { room: '教二-207', cap: 90, status: '设备离线' }, { room: '未来-A203', cap: 48, status: '研讨中' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/analytics/nav1/s7', method: 'GET', poll: 15000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时进出教学楼', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], series: [{ name: '人次', data: [432, 408, 228, 408, 384, 252, 168] }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav1/s8', method: 'GET', poll: 15000 } },
  ]),
  subPage('nav2', '安防监控', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:shield-account', title: '校园安防态势', options: { dataPolicy: 'source-first', items: [{ label: '视频在线', value: '481/486', unit: '路' }, { label: '今日事件', value: '12', unit: '起' }, { label: '处置率', value: '91.7%' }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav2/s1', method: 'GET', poll: 15000 } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '分时出入校', options: { dataPolicy: 'source-first', chartType: 'line', categories: ['07:00', '08:00', '09:00', '11:00', '12:00', '17:00', '18:00'], series: [{ name: '入校', data: [1311, 2131, 1148, 738, 984, 1066, 820] }, { name: '出校', data: [396, 475, 712, 1108, 1503, 2136, 1582] }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav2/s2', method: 'GET', poll: 15000 } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '今日安防事件 · 处置状态', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, dataPath: 'items', columns: [{ prop: 'at', label: '时间', width: 46 }, { prop: 'where', label: '位置', width: 112 }, { prop: 'what', label: '事件', width: 74 }, { prop: 'status', label: '处置', width: 58 }], data: [{ at: '09:46', where: '西门（西土城路）', what: '尾随进入', status: '待处置' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/security/events?limit=12', method: 'GET', poll: 10000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '门禁与周界', options: { industry: 'campus-gate', title: '西门 / 南门 / 小西门 · 周界 486 路视频' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '事件类型', options: { showLegend: false, dataPolicy: 'source-first', chartType: 'pie', series: [{ name: '起', data: [{ name: '门禁异常', value: 5 }, { name: '滞留/行为', value: 3 }, { name: '周界触发', value: 2 }, { name: '消防告警', value: 2 }] }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav2/s5', method: 'GET', poll: 15000 } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:boom-gate', title: '门禁设备', options: { dataPolicy: 'source-first', items: [{ label: '人脸闸机', value: '28', unit: '台' }, { label: '在线', value: '27', unit: '台' }, { label: '车行道闸', value: '8/8', unit: '台' }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav2/s6', method: 'GET', poll: 15000 } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:gate', title: '校门通行', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'gate', label: '校门' }, { prop: 'people', label: '人行' }, { prop: 'car', label: '车行' }, { prop: 'status', label: '状态' }], data: [{ gate: '西门', people: '4,286', car: '1,246', status: '正常' }, { gate: '南门', people: '2,486', car: '862', status: '正常' }, { gate: '东门', people: '862', car: '148', status: '正常' }, { gate: '北门', people: '486', car: '96', status: '正常' }, { gate: '小西门', people: '78', car: '0', status: '限时开放' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/analytics/nav2/s7', method: 'GET', poll: 15000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '近 7 日安防事件', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['12-18', '12-19', '12-20', '12-21', '12-22', '12-23', '12-24'], series: [{ name: '起', data: [8, 13, 11, 14, 9, 12, 12] }], axisMin: 0 }, binding: { type: 'rest', url: '/api/campus/analytics/nav2/s8', method: 'GET', poll: 15000 } },
  ]),
  subPage('nav3', '能耗管理', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:lightning-bolt', title: '今日能耗态势', options: { dataPolicy: 'source-first', items: [{ label: '今日用电', value: '42,860', unit: 'kWh' }, { label: '今日用水', value: '1,286', unit: '吨' }, { label: '单位面积', value: '0.153', unit: 'kWh/㎡' }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav3/s1', method: 'GET', poll: 15000 } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '24h 负荷曲线', options: { dataPolicy: 'source-first', chartType: 'line', categories: ['02:00', '06:00', '08:00', '10:00', '14:00', '18:00', '20:00', '22:00'], series: [{ name: 'kW', data: [1929, 2143, 5143, 7286, 7715, 6858, 7286, 4929] }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav3/s2', method: 'GET', poll: 15000 } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '楼栋用电 TOP', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'bld', label: '楼栋' }, { prop: 'kwh', label: '今日 kWh' }, { prop: 'share', label: '占比' }, { prop: 'yoy', label: '同比' }], data: [{ bld: '学5楼', kwh: '4,860', share: '11.3%', yoy: '-2.4%' }, { bld: '综合食堂', kwh: '4,860', share: '11.3%', yoy: '-5.2%' }, { bld: '学6公寓', kwh: '4,420', share: '10.3%', yoy: '+1.6%' }, { bld: '教一楼', kwh: '3,860', share: '9.0%', yoy: '-6.8%' }, { bld: '北邮体育馆', kwh: '3,860', share: '9.0%', yoy: '-1.2%' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/analytics/nav3/s3', method: 'GET', poll: 15000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '能耗热点', options: { industry: 'campus-energy', title: '宿舍区 / 教一楼 / 食堂 · 分区计量' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '用电分项', options: { showLegend: false, dataPolicy: 'source-first', chartType: 'pie', series: [{ name: 'kWh', data: [{ name: '空调', value: 19286 }, { name: '照明', value: 9860 }, { name: '插座设备', value: 8214 }, { name: '动力', value: 5500 }] }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav3/s5', method: 'GET', poll: 15000 } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:leaf', title: '节能指标', options: { dataPolicy: 'source-first', items: [{ label: '同比', value: '-3.8%' }, { label: '峰值负荷', value: '2,860', unit: 'kW' }, { label: '超限', value: '2', unit: '项' }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav3/s6', method: 'GET', poll: 15000 } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:alert-outline', title: '超限与异常', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'bld', label: '楼栋', width: 74 }, { prop: 'item', label: '项目', width: 82 }, { prop: 'now', label: '实测', width: 96 }, { prop: 'status', label: '处置', width: 56 }], data: [{ bld: '科研楼', item: '空调用电', now: '86.4 kWh/h', status: '待复核' }, { bld: '学5楼', item: '夜间基荷', now: '18.6 kWh/h', status: '已关灯' }, { bld: '教三楼', item: '照明时长', now: '22:30 未关', status: '已提醒' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/analytics/nav3/s7', method: 'GET', poll: 15000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '近 7 日用电', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['12-18', '12-19', '12-20', '12-21', '12-22', '12-23', '12-24'], series: [{ name: 'kWh', data: [43860, 44120, 42680, 43250, 44860, 43120, 42860] }], axisMin: 42000 }, binding: { type: 'rest', url: '/api/campus/analytics/nav3/s8', method: 'GET', poll: 15000 } },
  ]),
  subPage('nav4', '后勤保障', [
    { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:tools', title: '后勤保障态势', options: { dataPolicy: 'source-first', items: [{ label: '今日报修', value: '186', unit: '单' }, { label: '完工率', value: '87.1%' }, { label: '平均完工', value: '2.4', unit: '小时' }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav4/s1', method: 'GET', poll: 15000 } },
    { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '近 7 日工单', options: { dataPolicy: 'source-first', chartType: 'line', categories: ['12-18', '12-19', '12-20', '12-21', '12-22', '12-23', '12-24'], series: [{ name: '工单', data: [168, 186, 174, 192, 186, 172, 186] }], axisMin: 150 }, binding: { type: 'rest', url: '/api/campus/analytics/nav4/s2', method: 'GET', poll: 15000 } },
    { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '工单明细', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'no', label: '单号', width: 80 }, { prop: 'where', label: '位置', width: 104 }, { prop: 'type', label: '类型', width: 78 }, { prop: 'status', label: '状态', width: 58 }], data: [{ no: 'HQ-0186', where: '学 5 楼 417', type: '水电', status: '处理中' }, { no: 'HQ-0172', where: '教二楼 207', type: '网络', status: '已完工' }, { no: 'HQ-0151', where: '综合食堂 3 层', type: '空调暖通', status: '已完工' }, { no: 'HQ-0118', where: '学 6 公寓 206', type: '家具门窗', status: '已完工' }, { no: 'HQ-0092', where: '教三楼 305', type: '水电', status: '超时' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/analytics/nav4/s3', method: 'GET', poll: 15000 } },
    { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '后勤服务区', options: { industry: 'campus-logistics', title: '食堂 / 公寓 / 综合服务楼 / 快递驿站' } },
    { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '工单类型', options: { showLegend: false, dataPolicy: 'source-first', chartType: 'pie', series: [{ name: '单', data: [{ name: '水电', value: 68 }, { name: '网络', value: 42 }, { name: '家具门窗', value: 36 }, { name: '空调暖通', value: 24 }, { name: '其他', value: 16 }] }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav4/s5', method: 'GET', poll: 15000 } },
    { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:silverware-fork-knife', title: '生活服务', options: { dataPolicy: 'source-first', items: [{ label: '食堂就餐', value: '8,620', unit: '人次' }, { label: '快递到件', value: '6,842', unit: '件' }, { label: '滞留件', value: '882', unit: '件' }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav4/s6', method: 'GET', poll: 15000 } },
    { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:package-variant-closed', title: '库房与备件', options: { dataPolicy: 'source-first', variant: 'table', fontSize: 12, columns: [{ prop: 'item', label: '物资' }, { prop: 'qty', label: '库存' }, { prop: 'state', label: '状态' }], data: [{ item: '食堂留样', qty: '48 份', state: '合格' }, { item: '冷链库存', qty: '1.2 吨', state: '正常' }, { item: '保洁耗材', qty: '286 件', state: '偏低' }, { item: '维修备件', qty: '142 件', state: '正常' }], scroll: true, poll: 5000 }, binding: { type: 'rest', url: '/api/campus/analytics/nav4/s7', method: 'GET', poll: 15000 } },
    { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时报修', options: { dataPolicy: 'source-first', chartType: 'bar', categories: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], series: [{ name: '单', data: [35, 33, 19, 33, 32, 20, 14] }] }, binding: { type: 'rest', url: '/api/campus/analytics/nav4/s8', method: 'GET', poll: 15000 } },
  ]),
];

const SUB_PAGES: Record<string, ReturnType<typeof subPage>[]> = {};
SUB_PAGES.medical = MED_PAGES;
SUB_PAGES.campus = CAMPUS_PAGES;

/* ---------- 横切页：专题分析 / 设备运维 / 告警处置 ----------
 * 这三页是工业大屏的通用运营视角（任何行业都要看趋势、看设备、看告警），
 * 但指标名、对象名、场景全部由该行业的 INDUSTRY_NOUNS 与场景 id 决定，
 * 不是一份文案套 25 个行业。它们只补充页面池，默认生成仍只取前 5 页。
 */

/** 稳定散列：同一行业每次生成同一组数，重建项目不会数字乱跳 */
function hashOf(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  return h;
}

const DAY_LABELS = ['12-18', '12-19', '12-20', '12-21', '12-22', '12-23', '12-24'];

/**
 * 少数行业有真实闭环接口（校园接 event 表、医疗接就诊聚合），
 * 它们的告警页必须读同一份数据，否则同一校园两个页面告警数对不上。
 */
/** 横切页的业务主体词：优先用行业自己的说法，缺省回落到“业务” */
const CROSS_BIZ: Record<string, string> = {
  campus: '校园业务量',
  medical: '诊疗业务量',
  traffic: '通行',
  forest: '林区作业量',
  farm: '农业生产量',
  water: '供水量',
  power: '发电量',
  chem: '装置处理量',
  gas: '输气量',
  oil: '产液量',
  port: '吞吐',
  mine: '采掘',
  airport: '旅客保障',
  park: '园区服务量',
};

const CROSS_OVERRIDE: Record<
  string,
  {
    alarms: number;
    pending: number;
    flow?: number;
    /** 告警位置名：医疗机构报的是院区点位，不是"医生 01" */
    places?: string[];
    /** 告警事件名 */
    events?: string[];
    /** 告警类型环图的四类名 */
    types?: string[];
    /** 处置记录里的处置人角色 */
    actors?: string[];
    bind?: Record<string, string>;
  }
> = {
  medical: {
    alarms: 9,
    pending: 1,
    // 与医疗首页「近 7 日业务量」末点 8,642 对齐，横切页不能另起一套量级
    flow: 8642,
    places: ['急诊中心', '影像中心', '住院 1 号楼', '门诊大厅', '检验科', '药学部'],
    events: ['危急值', '设备离线', '超时未接诊', '危急值', '设备离线', '超时未接诊'],
    types: ['危急值', '设备', '超时', '其他'],
    actors: ['信息科', '医工科', '值班护士', '科室主任'],
  },
  campus: {
    alarms: 12,
    pending: 1,
    bind: {
      s1: '/api/campus/security/summary',
      s3: '/api/campus/security/events?limit=6',
      s5: '/api/campus/analytics/nav2/s5',
    },
  },
};

function buildCrossPages(key: string, nouns: [string, string, string, string]): ReturnType<typeof subPage>[] {
  const h = hashOf(key);
  const ov = CROSS_OVERRIDE[key];
  const bind = (id: string) => {
    const url = ov?.bind?.[id];
    return url ? { dataPolicy: 'source-first' as const, ...(id === 's3' ? { dataPath: 'items' } : {}), binding: { type: 'rest' as const, url, method: 'GET' as const, poll: 15000 } } : { dataPolicy: 'inline-first' as const };
  };
  const [o1, o2, o3] = nouns;
  const scene = SUBPAGE_SCENE[key] ?? 'generic';
  const sceneIds = SUBPAGE_SCENES[key] ?? [scene, scene, scene, scene];
  // 三页各用行业不同的子场景，避免"专题/运维/告警"三页共用一张图
  const sceneA = sceneIds[0] ?? scene;
  const sceneB = sceneIds[1] ?? sceneA;
  const sceneC = sceneIds[0] ?? sceneA; // 告警页要"全院区点位"，用总览场景比第四个子场景更贴
  // >>> 而不是 >>：位移量超过 31 位时 >> 会把数变成负数，图上出现 -20/-40 的柱
  const v = (base: number, span: number, n: number) => base + ((h >>> ((n * 3) % 28)) % span);
  /** 最大余数法：把 total 按权重切成 n 个整数，合计恒等于 total */
  const split = (total: number, weights: number[]): number[] => {
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    const raw = weights.map((w) => (total * w) / sum);
    const base = raw.map((x) => Math.floor(x));
    let rest = total - base.reduce((a, b) => a + b, 0);
    const order = raw
      .map((x, i) => ({ i, frac: x - Math.floor(x) }))
      .sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < order.length && rest > 0; k += 1, rest -= 1) base[order[k].i] += 1;
    return base;
  };

  // —— 专题分析 ——
  const flow = ov?.flow ?? v(1180, 420, 1); // 今日业务量：有行业口径时以行业为准
  const flowYoy = (v(8, 120, 2) / 10 - 6).toFixed(1); // -6.0 ~ +6.0
  const pass = 92 + (v(0, 60, 3) / 10); // 92.0 ~ 98.0
  const flow7 = DAY_LABELS.map((_, i) => Math.round(flow * (0.88 + ((h >>> ((i * 2) % 28)) % 15) / 100)));
  flow7[6] = flow;
  const obj7 = flow7.map((x, i) => Math.round(x * (0.42 + (i % 3) * 0.04)));

  const devices = v(240, 90, 4);
  // 今日曾故障 / 当前离线是两个口径：故障表与故障类型环图都按"今日故障"算，避免图和表互相打架
  const failed = 5;
  const offline = 2 + (v(0, 2, 5)); // 当前仍离线（failed 中未恢复的部分）
  const online = devices - offline;
  const onlineRate = Number(((online / devices) * 100).toFixed(1));

  const alarms = ov?.alarms ?? v(10, 6, 6);
  const pending = ov?.pending ?? 1;
  const handled = alarms - pending;
  const alarmRate = ((handled / alarms) * 100).toFixed(1);
  const typeA = Math.round(alarms * 0.42);
  const typeB = Math.round(alarms * 0.25);
  const typeC = Math.round(alarms * 0.17);
  const typeD = alarms - typeA - typeB - typeC;

  // TOP 5 只占总量 78%，剩下的归集到"其他"，避免 TOP 表加起来比总量还大
  const top5Sum = Math.round(flow * 0.78);
  const top5 = split(top5Sum, [26, 22, 19, 17, 16]).sort((a, b) => b - a);

  const tickets = v(64, 56, 7);
  const done = Math.round(tickets * 0.87);
  const doing = Math.round(tickets * 0.1);
  const over = tickets - done - doing;

  const rows = (n: number, f: (i: number) => Record<string, string | number>) =>
    Array.from({ length: n }, (_, i) => f(i));

  // 横切页的业务主体：行业二级对象名（如校园的“教室”）在这里读不通，单独取词
  const bizWord = CROSS_BIZ[key] ?? '业务';

  return [
    subPage('nav5', `${o1}专题分析`, [
      { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:gauge', title: '运行概况', options: { items: [{ label: bizWord, value: `${flow.toLocaleString('en-US')}`, unit: '项' }, { label: '同比', value: `${Number(flowYoy) > 0 ? '+' : ''}${flowYoy}%` }, { label: '达标率', value: `${pass.toFixed(1)}%` }] } },
      { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: `近 7 日${bizWord}`, options: { chartType: 'line', categories: DAY_LABELS, series: [{ name: bizWord, data: flow7 }] } },
      { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: `${o1} TOP 5`, options: { dataPolicy: 'inline-first', variant: 'table', fontSize: 12, scroll: true, poll: 5000, columns: [{ prop: 'name', label: o1, width: 110 }, { prop: 'val', label: '业务量', width: 84 }, { prop: 'yoy', label: '环比', width: 56 }, { prop: 'state', label: '状态', width: 52 }], data: rows(5, (i) => ({ name: `${o1} ${String(i + 1).padStart(2, '0')}#`, val: top5[i], yoy: `${i % 2 ? '-' : '+'}${(1 + (i % 4) * 0.7).toFixed(1)}%`, state: ['正常', '正常', '关注', '正常', '偏低'][i] })) } },
      { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: `${o1}运行分布`, options: { industry: sceneA, title: `${o1}运行分布 · ${o2} / ${o3}` } },
      { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '业务构成', options: { showLegend: false, chartType: 'pie', series: [{ name: '项', data: [{ name: '常规', value: Math.round(flow * 0.4) }, { name: '计划', value: Math.round(flow * 0.27) }, { name: '临时', value: Math.round(flow * 0.19) }, { name: '其他', value: flow - Math.round(flow * 0.4) - Math.round(flow * 0.27) - Math.round(flow * 0.19) }] }] } },
      { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:timer-outline', title: '处理效率', options: { items: [{ label: '平均时长', value: `${(1.6 + (h % 9) / 10).toFixed(1)}`, unit: '小时' }, { label: '准时率', value: `${(88 + (h % 8)).toFixed(1)}%` }, { label: '覆盖率', value: '100%' }] } },
      { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:alert-outline', title: '告警等级分布', options: { dataPolicy: 'inline-first', variant: 'table', fontSize: 12, scroll: true, poll: 5000, columns: [{ prop: 'lv', label: '等级', width: 96 }, { prop: 'num', label: '数量', width: 68 }, { prop: 'pct', label: '占比', width: 62 }, { prop: 'state', label: '状态', width: 68 }], data: (() => { const lv = split(alarms, [30, 42, 28]); return [0, 1, 2].map((i) => ({ lv: ['紧急', '重要', '一般'][i], num: lv[i], pct: `${Math.round((lv[i] / alarms) * 1000) / 10}%`, state: ['已派发', '处置中', '已归档'][i] })); })() } },
      { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: `分时${bizWord}`, options: { chartType: 'bar', categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'], series: [{ name: bizWord, data: split(flow, [42, 86, 100, 92, 88, 94, 78, 46]) }] } },
    ]),

    subPage('nav6', '设备运维', [
      { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:server-network', title: `${o2}资产`, options: { items: [{ label: '总数', value: devices, unit: '台' }, { label: '在线', value: online, unit: '台' }, { label: '在线率', value: `${onlineRate}%` }] } },
      { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-line', title: '近 7 日在线率', options: { chartType: 'line', categories: DAY_LABELS, series: [{ name: '在线率', data: DAY_LABELS.map((_, i) => (i === 6 ? onlineRate : Number((onlineRate - 1.2 + ((h >>> i) % 24) / 10).toFixed(1)))) }], axisMin: 90, axisMax: 100 } },
      { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '故障与离线', options: { dataPolicy: 'inline-first', variant: 'table', fontSize: 12, scroll: true, poll: 5000, columns: [{ prop: 'dev', label: o2, width: 100 }, { prop: 'fault', label: '故障', width: 78 }, { prop: 'down', label: '时长', width: 54 }, { prop: 'state', label: '状态', width: 52 }], data: rows(5, (i) => ({ dev: `${o2} ${String(i + 1).padStart(3, '0')}`, fault: ['通信中断', '电源异常', '采集漂移', '通信中断', '固件异常'][i], down: `${8 + i * 7} 分`, state: ['待派工', '处理中', '已恢复', '已恢复', '已恢复'][i] })) } },
      { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: `${o2}布点与状态`, options: { industry: sceneB, title: `${o2}布点与状态 · 点位在线 ${online} / ${devices}` } },
      { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '故障类型', options: { showLegend: false, chartType: 'pie', series: [{ name: '台', data: (() => { const c = split(failed, [40, 25, 20, 15]); return [{ name: '通信', value: c[0] }, { name: '电源', value: c[1] }, { name: '采集', value: c[2] }, { name: '固件', value: c[3] }]; })() }] } },
      { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:clipboard-check-outline', title: '巡检工单', options: { items: [{ label: '今日巡检', value: tickets, unit: '单' }, { label: '已完成', value: done, unit: '单' }, { label: '超时', value: over, unit: '单' }] } },
      { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:package-variant-closed', title: '备件与耗材', options: { dataPolicy: 'inline-first', variant: 'table', fontSize: 12, scroll: true, poll: 5000, columns: [{ prop: 'item', label: '备件', width: 92 }, { prop: 'qty', label: '库存', width: 62 }, { prop: 'state', label: '状态', width: 52 }], data: rows(4, (i) => ({ item: ['通信模块', '电源模块', '采集板卡', '线缆组件'][i], qty: `${28 - i * 6} 件`, state: ['正常', '正常', '偏低', '告急'][i] })) } },
      { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '近 7 日工单', options: { chartType: 'bar', categories: DAY_LABELS, series: [{ name: '单', data: DAY_LABELS.map((_, i) => (i === 6 ? tickets : v(60, 100, i + 1))) }] } },
    ]),

    subPage('nav7', `告警与处置`, [
      { id: 's1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:bell-alert', title: '告警态势', options: { ...bind('s1'), items: [{ label: '今日告警', value: alarms, unit: '起' }, { label: '待处置', value: pending, unit: '起' }, { label: '处置率', value: `${alarmRate}%` }] } },
      { id: 's2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '近 7 日告警', options: { chartType: 'line', categories: DAY_LABELS, series: [{ name: '告警', data: [...DAY_LABELS.slice(0, 6).map((_, i) => v(8, 10, i + 1)), alarms] }] } },
      { id: 's3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '实时告警', options: { ...bind('s3'), variant: 'table', fontSize: 12, scroll: true, poll: 5000, columns: [{ prop: 'at', label: '时间', width: 46 }, { prop: 'where', label: '位置', width: 92 }, { prop: 'what', label: '事件', width: 74 }, { prop: 'status', label: '处置', width: 56 }], data: rows(6, (i) => ({ at: ['09:46', '09:12', '08:52', '08:31', '08:06', '07:48'][i], where: ov?.places?.[i] ?? `${o2} ${String(i + 1).padStart(2, '0')}`, what: ov?.events?.[i] ?? ['越限', '离线', '超时', '越限', '离线', '超时'][i], status: ['待处置', '处置中', '已接单', '已接单', '已归档', '已归档'][i] })) } },
      { id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title: '告警点位分布', options: { industry: sceneC, title: `告警点位分布 · 今日 ${alarms} 起` } },
      { id: 's5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '告警类型', options: { ...bind('s5'), showLegend: false, chartType: 'pie', series: [{ name: '起', data: [{ name: ov?.types?.[0] ?? '越限', value: typeA }, { name: ov?.types?.[1] ?? '离线', value: typeB }, { name: ov?.types?.[2] ?? '超时', value: typeC }, { name: ov?.types?.[3] ?? '其他', value: typeD }] }] } },
      { id: 's6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:timer-sand', title: '响应与处置', options: { items: [{ label: '平均响应', value: `${2 + (h % 5)}`, unit: '分钟' }, { label: '平均处置', value: `${24 + (h % 30)}`, unit: '分钟' }, { label: '一次解决', value: `${86 + (h % 9)}%` }] } },
      { id: 's7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:history', title: '处置记录', options: { dataPolicy: 'inline-first', variant: 'table', fontSize: 12, scroll: true, poll: 5000, columns: [{ prop: 'no', label: '编号', width: 72 }, { prop: 'by', label: '处置人', width: 64 }, { prop: 'act', label: '动作', width: 62 }, { prop: 'state', label: '结果', width: 56 }], data: rows(4, (i) => ({ no: `OP-${String(h % 900 + i).padStart(3, '0')}`, by: ov?.actors?.[i] ?? ['值班员', '运维组', '安保', '值班员'][i], act: ['接单', '派工', '复核', '归档'][i], state: ['已确认', '已派工', '误报', '已闭环'][i] })) } },
      { id: 's8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时告警', options: { chartType: 'bar', categories: ['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00'], series: [{ name: '起', data: split(alarms, [4, 2, 8, 30, 18, 16, 14, 8]) }] } },
    ]),
  ];
}

/** options 里的 binding 是构建期写法，落库前必须提到 region 层，否则取数永远走内联 */
function hoistBinding(p: ReturnType<typeof subPage>): ReturnType<typeof subPage> {
  return {
    ...p,
    regions: p.regions.map((r) => {
      const opt = (r.options ?? {}) as Record<string, unknown>;
      const b = opt.binding as IndustryPageRegion['binding'] | undefined;
      if (!b) return r;
      const { binding: _drop, ...rest } = opt;
      return { ...r, options: rest, binding: b };
    }),
  };
}

/** 页面池扩到 8 页（home + 4 个行业子页 + 3 个横切页）；默认生成仍只取前 5 页 */
function applyCrossPages(): void {
  for (const t of INDUSTRY_TEMPLATES) {
    const nouns = INDUSTRY_NOUNS[t.key];
    if (!nouns) continue;
    const extra = buildCrossPages(t.key, nouns).map(hoistBinding);
    t.subPages = [...(t.subPages ?? []), ...extra];
    t.menu = [...t.menu, { key: 'nav5', label: '专题分析' }, { key: 'nav6', label: '设备运维' }, { key: 'nav7', label: '告警处置' }];
  }
}

/* ---------- 其余行业的二级页：统一骨架 + 行业名词，避免只有首页能看 ---------- */
/** 每个行业四个业务对象名词：[对象, 对象, 对象, 对象]，用于生成各页标题与列名 */
const INDUSTRY_NOUNS: Record<string, [string, string, string, string]> = {
  traffic: ['路段', '车辆', '事件', '巡检'],
  water: ['管网', '泵站', '水质测点', '工单'],
  city: ['网格', '事件', '视频点位', '应急资源'],
  agri: ['大棚', '灌溉设备', '农机', '地块'],
  gas: ['调压站', '管线', '施工点', '告警'],
  oil: ['井站', '管线', '计量点', '应急资源'],
  'natural-gas': ['管线', '场站', '阀室', '泄漏点'],
  forest: ['林班', '火险点位', '巡护员', '监测站'],
  'power-factory': ['机组', '出线', '计量点', '告警'],
  safety: ['风险单元', '隐患', '作业票', '演练'],
  iot: ['设备', '网关', '告警', '联动规则'],
  'power-energy': ['场站', '逆变器', '储能单元', '并网点'],
  campus: ['教室', '监控点', '能耗表', '后勤工单'],
  medical: ['科室', '医疗设备', '终端', '随访任务'],
  park: ['企业', '能耗表', '门禁', '招商项目'],
  aerospace: ['测控站', '载荷', '发射工位', '安全区'],
  'smart-home': ['房间', '设备', '场景', '安防点'],
  chemical: ['装置', '罐区', '危化品', '报警'],
  mine: ['采区', '设备', '卡车', '告警'],
  port: ['泊位', '岸桥', '堆场', '集卡'],
  airport: ['航班', '机位', '行李', '车辆'],
  rail: ['车站', '列车', '信号设备', '客流'],
  env: ['排口', '污水站', '空气站', '执法单'],
  'new-energy': ['场站', '逆变器', '储能', '工单'],
  corridor: ['管廊段', '管线', '泄漏点', '巡检'],
};

/** 子页中心场景（首页主视觉不变，子页用同风格的 2D 行业平面） */
const SUBPAGE_SCENE: Record<string, string> = {
  mine: 'mine',
  port: 'port',
  rail: 'rail',
  'power-factory': 'power',
  'power-energy': 'energy',
  airport: 'airport',
  'new-energy': 'energy-station',
};

/** 同一行业不同页面必须换主视觉：总览看全景，能耗看馈线，安防看门禁与视频 */
const SUBPAGE_SCENES: Record<string, string[]> = {
  park: ['park-enterprise', 'park-energy', 'park-security', 'park-investment'],
  gas: ['cg-network', 'cg-station', 'cg-work', 'cg-emergency'],
  'natural-gas': ['gas-station', 'gas-overview', 'gas-safety', 'gas-efficiency'],
  chemical: ['chem-unit', 'chem-tank', 'chem-hazmat', 'chem-alarm'],
  forest: ['forest-fire', 'forest-patrol', 'forest-livestock', 'forest-ecology'],
  'power-factory': ['power-unit', 'power-grid', 'power-energy', 'power-alarm'],
  traffic: ['traffic-flow', 'traffic-signal', 'traffic-incident', 'traffic-security'],
  water: ['water-network', 'water-pump', 'water-quality', 'water-workorder'],
  mine: ['mine-strip', 'mine-haul', 'mine-plant', 'mine-safety'],
  airport: ['airport-flight', 'airport-stand', 'airport-baggage', 'airport-apron'],
  port: ['port-berth', 'port-crane', 'port-yard', 'port-truck'],
  'power-energy': ['nre-array', 'nre-grid', 'nre-analysis', 'nre-alarm'],
  city: ['city-run', 'city-video', 'city-diagnosis', 'city-security'],
  agri: ['agri-env', 'agri-irrigation', 'agri-machine', 'agri-yield'],
  oil: ['oil-wellsite', 'oil-gathering', 'oil-plant', 'oil-safety'],
  // 校园 / 医疗是真实 geo 场景，横切页必须沿用同一批场景，否则会掉回"厂区总平面"通用示意
  campus: ['campus', 'campus-gate', 'campus-energy', 'campus-logistics'],
  medical: ['med-overview', 'med-clinic', 'med-ai', 'med-follow'],
};

const D7 = [82, 96, 108, 101, 118, 126, 112];
const D7B = [22, 28, 34, 31, 38, 42, 36];

function buildSubPages(key: string, menu: Array<{ key: string; label: string }>): ReturnType<typeof subPage>[] {
  const nouns = INDUSTRY_NOUNS[key];
  const labels = menu.slice(1, 5).map((m) => m.label);
  if (!nouns || labels.length < 4) return [];
  const scene = SUBPAGE_SCENE[key] ?? 'generic';
  const sceneIds = SUBPAGE_SCENES[key] ?? [scene, scene, scene, scene];
  const [n1, n2, n3, n4] = nouns;

  // id 必须透传：早前硬编码 id='s1'/zone='left-top'，导致 s6 也变成 s1，页面出现重复 region 与错位叠加
  const statCard = (id: string, title: string, items: Array<{ label: string; value: string | number }>) => ({
    id, zone: id === 's6' ? 'right-middle' : 'left-top', component: 'FreeStatCard', icon: 'mdi:gauge', title, options: { items },
  });
  const chart = (zone: string, id: string, title: string, chartType: string, series: Array<{ name: string; data: Array<number | { name: string; value: number }> }>, extra?: Record<string, unknown>) => ({
    id, zone, component: 'FreeChart', icon: chartType === 'pie' ? 'mdi:chart-donut' : chartType === 'bar' ? 'mdi:chart-bar' : 'mdi:chart-timeline-variant',
    title, options: { chartType, series, ...(extra ?? {}) },
  });
  // 表格只给 3 行会在整页布局里显得空，补齐到 6 行（编号递推、状态轮换，保持可信）
  const fillRows = (rows: Array<Array<string | number>>, total = Math.max(4, rows.length)) => {
    const pool = ['正常', '正常', '告警', '正常', '检修', '预警', '正常', '正常'];
    const out: Array<Array<string | number>> = [];
    for (let i = 0; i < total; i += 1) {
      const src = rows[i % rows.length];
      const row = [...src];
      if (i >= rows.length) {
        const first = String(row[0]);
        // 允许尾缀（如 "01#"），否则编号列完全不变、多行撞成同一个值
        const m = first.match(/^(.*?)(\d+)([^\d]*)$/);
        // 序号按行序递增（旧写法 Number(原编号)+i 会得到 04/06/08/07/09 这类乱序）
        if (m) row[0] = m[1] + String(i + 1).padStart(m[2].length, '0') + m[3];
        if (row.length > 2) row[row.length - 1] = pool[i % pool.length];
      }
      out.push(row);
    }
    return out;
  };
  const table = (zone: string, id: string, title: string, columns: string[], rows: Array<Array<string | number>>) => ({
    id, zone, component: 'FreeTable', icon: 'mdi:table-large', title,
    options: { variant: 'table', fontSize: 12, pageSize: Math.max(4, rows.length), columns: columns.map((c) => ({ prop: c, label: c })), data: fillRows(rows).map((r) => Object.fromEntries(r.map((v, i) => [columns[i], v]))), scroll: true, poll: 5000 },
  });
  const sceneRegion = (title: string, sceneId: string) => ({ id: 's4', zone: 'center', component: 'IndustryScene', icon: 'mdi:vector-square', title, options: { industry: sceneId, title } });

  if (key === 'agri') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    const cats = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '环境总览', [{ label: '棚温（℃）', value: 26.4 }, { label: '土壤含水', value: '18.6%' }, { label: '空气湿度', value: '62%' }]),
        chart('left-middle', 's2', '墒情趋势', 'line', [{ name: 'A-1 田块', data: [21, 20, 19, 19, 18, 19, 18.6] }, { name: '适宜下限', data: [20, 20, 20, 20, 20, 20, 20] }], { categories: cats }),
        table('left-bottom', 's3', '环境告警', ['对象', '指标', '阈值', '状态'], [['A-1 田块', '含水 18.6%', '20%', '偏低'], ['2# 大棚', '温度 31.2℃', '30℃', '超限'], ['B-2 果园', '冰雹预警', '-', '预警'], ['3# 大棚', 'CO₂ 480ppm', '500ppm', '偏低'], ['西区', '风速 6.8m/s', '6.0', '超限']]),
        s('环境监测 · 土壤剖面 / 大棚小气候 / 田间气象', sceneIds[0]),
        chart('right-top', 's5', '棚区状态', 'pie', [{ name: '栋', data: [{ name: '正常', value: 286 }, { name: '高温', value: 26 }, { name: '低温', value: 14 }] }]),
        statCard('s6', '采集质量', [{ label: '在线', value: '128/132' }, { label: '完整率', value: '99.2%' }, { label: '时延', value: '1.2 s' }]),
        table('right-bottom', 's7', '大棚环境', ['大棚', '温度', '湿度', '状态'], [['1# 大棚', '26.4℃', '68%', '正常'], ['2# 大棚', '31.2℃', '82%', '高温'], ['3# 大棚', '24.8℃', '71%', '正常'], ['4# 大棚', '25.6℃', '66%', '正常'], ['5# 大棚', '29.8℃', '74%', '偏高']]),
        chart('bottom', 's8', '分时棚温', 'bar', [{ name: '℃', data: [22.4, 24.6, 27.8, 30.2, 29.4, 26.8, 24.2] }], { categories: cats }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '灌溉总览', [{ label: '今日用水（m³）', value: '5,860' }, { label: '机井在线', value: '124/128' }, { label: '轮灌组', value: 6 }]),
        chart('left-middle', 's2', '用水趋势', 'line', [{ name: '东区', data: [320, 480, 620, 740, 660, 520, 380] }, { name: '西区', data: [260, 380, 520, 610, 540, 430, 320] }], { categories: cats }),
        table('left-bottom', 's3', '灌溉工单', ['工单', '地块', '方式', '状态'], [['IR-2087', 'A-1 玉米', '畦灌 12mm', '执行中'], ['IR-2086', 'B-1 蔬菜', '滴灌 8mm', '待执行'], ['IR-2085', 'A-2 小麦', '喷灌 10mm', '已完成'], ['IR-2084', 'B-2 果园', '滴灌 6mm', '已完成'], ['IR-2083', 'C-1 大豆', '畦灌 9mm', '已取消']]),
        s('灌溉控制 · 机井 / 干渠 / 支管 / 田块', sceneIds[1]),
        chart('right-top', 's5', '水源构成', 'pie', [{ name: 'm³', data: [{ name: '井水', value: 3980 }, { name: '渠水', value: 1420 }, { name: '蓄水池', value: 460 }] }]),
        statCard('s6', '灌溉效率', [{ label: '水利用系数', value: 0.68 }, { label: '亩均用水', value: '46 m³' }, { label: '同比节水', value: '9.2%' }]),
        table('right-bottom', 's7', '机井运行', ['机井', '流量', '压力', '状态'], [['1# 井', '40 m³/h', '0.28 MPa', '运行'], ['2# 井', '36 m³/h', '0.27 MPa', '运行'], ['3# 井', '0', '0', '停机'], ['4# 井', '42 m³/h', '0.29 MPa', '运行'], ['5# 井', '38 m³/h', '0.26 MPa', '运行']]),
        chart('bottom', 's8', '分时用水', 'bar', [{ name: 'm³', data: [420, 680, 760, 820, 740, 560, 380] }], { categories: cats }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '农机总览', [{ label: '在线（台）', value: 86 }, { label: '今日作业', value: '1.2 万亩' }, { label: '故障待修', value: 3 }]),
        chart('left-middle', 's2', '机型作业量', 'bar', [{ name: '亩', data: [4200, 3600, 2600, 1600] }], { categories: ['收割机', '拖拉机', '植保机', '运输车'] }),
        table('left-bottom', 's3', '农机状态', ['农机', '地块', '速度', '状态'], [['收割机 03', 'A-1 玉米', '4.2 亩/h', '作业中'], ['收割机 05', 'A-1 玉米', '3.8 亩/h', '作业中'], ['拖拉机 09', 'A-2 小麦', '-', '待派'], ['打捆机 01', '牧草地', '12 捆/h', '作业中'], ['拖拉机 12', 'B-1 蔬菜', '-', '故障']]),
        s('农机作业 · 机耕道 / 轨迹 / 地块进度', sceneIds[2]),
        chart('right-top', 's5', '机型构成', 'pie', [{ name: '台', data: [{ name: '收割机', value: 26 }, { name: '拖拉机', value: 32 }, { name: '植保机', value: 18 }, { name: '其他', value: 10 }] }]),
        statCard('s6', '作业效率', [{ label: '亩均油耗', value: '2.4 L' }, { label: '台均日作业', value: '139 亩' }, { label: '达标率', value: '94%' }]),
        table('right-bottom', 's7', '作业任务', ['任务', '地块', '机具', '进度'], [['T-201', 'A-1 玉米', '收割机 ×2', '68%'], ['T-202', 'A-2 小麦', '收割机 ×2', '待开始'], ['T-203', 'B-1 蔬菜', '运输车 ×3', '100%'], ['T-204', '牧草地', '打捆机 ×1', '42%'], ['T-205', 'C-1 大豆', '拖拉机 ×2', '待派']]),
        chart('bottom', 's8', '分时作业', 'bar', [{ name: '亩', data: [860, 1420, 1680, 1520, 1740, 1480, 1100] }], { categories: cats }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '产量总览', [{ label: '总产（万 t）', value: 10.0 }, { label: '亩均', value: '794 kg' }, { label: '商品率', value: '86%' }]),
        chart('left-middle', 's2', '产量趋势', 'line', [{ name: '总产（万 t）', data: [7.2, 7.8, 8.4, 8.9, 9.4, 9.8, 10.0] }], { categories: ['20', '21', '22', '23', '24', '25', '26'] }),
        table('left-bottom', 's3', '地块产量', ['地块', '作物', '亩产', '分级'], [['A-1', '玉米', '680 kg', '高产'], ['A-2', '小麦', '520 kg', '高产'], ['B-1', '蔬菜', '3.2 t', '高产'], ['B-2', '果园', '2.6 t', '中产'], ['C-1', '大豆', '180 kg', '低产']]),
        s('产量分析 · 地块分级 / 仓储 / 销售', sceneIds[3]),
        chart('right-top', 's5', '作物产量构成', 'pie', [{ name: '万 t', data: [{ name: '玉米', value: 4.2 }, { name: '小麦', value: 2.8 }, { name: '蔬菜', value: 1.9 }, { name: '水果', value: 1.1 }] }]),
        statCard('s6', '品质指标', [{ label: '水分', value: '13.5%' }, { label: '杂质', value: '1.2%' }, { label: '达标率', value: '96%' }]),
        table('right-bottom', 's7', '销售订单', ['客户', '品种', '数量', '状态'], [['中粮', '玉米', '8,000 t', '已发运'], ['益海', '小麦', '4,200 t', '执行中'], ['本地商超', '蔬菜', '1,600 t', '执行中'], ['果品公司', '苹果', '900 t', '待发货'], ['饲料厂', '玉米', '2,400 t', '已签约']]),
      ]),
    ];
  }

  if (key === 'city') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    const cats = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '生命线运行', [{ label: '供水（万 t）', value: 38.6 }, { label: '用电负荷', value: '862 MW' }, { label: '供气', value: '214 万 m³' }]),
        chart('left-middle', 's2', '供水压力趋势', 'line', [{ name: '东城', data: [0.31, 0.32, 0.33, 0.32, 0.31, 0.32, 0.32] }, { name: '西城', data: [0.29, 0.3, 0.31, 0.3, 0.29, 0.28, 0.28] }], { categories: cats }),
        table('left-bottom', 's3', '管网告警', ['对象', '指标', '阈值', '状态'], [['西城分区', '压力 0.28MPa', '0.30', '偏低'], ['东城 DMA', '漏损 9.8%', '8.0', '预警'], ['配变 TR-118', '温度 82℃', '80', '越限'], ['内涝点 2', '液位 0.62m', '0.50', '告警'], ['燃气 GL-09', '压力 0.21MPa', '0.24', '偏低']]),
        s('城市生命线 · 供水 / 供电 / 燃气 / 排水', sceneIds[0]),
        chart('right-top', 's5', '能源构成', 'pie', [{ name: '占比', data: [{ name: '电力', value: 46 }, { name: '燃气', value: 28 }, { name: '供水', value: 16 }, { name: '污水', value: 10 }] }]),
        statCard('s6', '运行质量', [{ label: '压力合格率', value: '99.1%' }, { label: '供电可靠率', value: '99.98%' }, { label: '漏损率', value: '6.2%' }]),
        table('right-bottom', 's7', '泵站运行', ['泵站', '流量', '压力', '状态'], [['城北加压站', '1.24 万 m³', '0.46 MPa', '正常'], ['中环加压站', '0.98 万 m³', '0.45 MPa', '正常'], ['城南加压站', '0.62 万 m³', '0.43 MPa', '正常'], ['西郊提升泵站', '0.41 万 m³', '0.38 MPa', '告警'], ['东坝泵站', '0.55 万 m³', '0.44 MPa', '正常']]),
        chart('bottom', 's8', '分时用电', 'bar', [{ name: 'MW', data: [620, 740, 810, 862, 840, 790, 720] }], { categories: cats }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '视频运行', [{ label: '在线（路）', value: '2,860' }, { label: 'AI 事件', value: 1246 }, { label: '离线', value: '18 路' }]),
        chart('left-middle', 's2', 'AI 事件趋势', 'line', [{ name: '识别事件', data: [142, 186, 224, 198, 236, 268, 242] }], { categories: cats }),
        table('left-bottom', 's3', 'AI 事件明细', ['时间', '点位', '类型', '状态'], [['10:42', 'CAM-01 中山路口', '违停', '已复核'], ['10:18', 'CAM-08 环线匝道', '逆行', '处置中'], ['09:56', 'CAM-02 政务广场', '人群聚集', '已派单'], ['09:24', 'CAM-04 商圈东口', '占道经营', '已办结'], ['08:48', 'CAM-06 水源地', '人员闯入', '已核销']]),
        s('视频一张屏 · 视频墙 / 路口渠化 / AI 事件', sceneIds[1]),
        chart('right-top', 's5', '事件类型', 'pie', [{ name: '起', data: [{ name: '违停', value: 386 }, { name: '占道', value: 262 }, { name: '逆行', value: 184 }, { name: '其他', value: 414 }] }]),
        statCard('s6', '调阅效率', [{ label: '在线率', value: '99.4%' }, { label: '平均调阅', value: '0.8 s' }, { label: '复核通过', value: '92%' }]),
        table('right-bottom', 's7', '离线点位', ['点位', '原因', '时长', '状态'], [['CAM-05 环线匝道', '逆光', '2 h', '调试中'], ['CAM-11 老城街口', '施工遮挡', '6 h', '待处理'], ['CAM-16 产业园区', '断电', '8 h', '已派单'], ['CAM-19 大学城北门', '断电', '8 h', '已派单'], ['CAM-23 污水厂', '设备故障', '12 h', '待更换']]),
        chart('bottom', 's8', '分时抓拍', 'bar', [{ name: '起', data: [96, 142, 186, 224, 198, 168, 132] }], { categories: cats }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '设备总览', [{ label: '设备（万台）', value: 4.6 }, { label: '在线率', value: '99.2%' }, { label: '待修', value: '18 件' }]),
        chart('left-middle', 's2', '故障趋势', 'line', [{ name: '新增工单', data: [22, 26, 18, 24, 20, 16, 19] }], { categories: cats }),
        table('left-bottom', 's3', '故障工单', ['设备', '故障', '等级', '状态'], [['井盖 JC-2087', '盖体破损', '高', '处置中'], ['泵站 PS-03', '振动 4.6mm/s', '中', '待检修'], ['配变 TR-118', '温升 12K', '高', '降载中'], ['路灯 LD-0452', '通信失联', '低', '已派单'], ['燃气 GL-09', '压力下降', '中', '核查中']]),
        s('设备诊断 · 设备树 / 故障清单 / 结论', sceneIds[2]),
        chart('right-top', 's5', '故障设备构成', 'pie', [{ name: '件', data: [{ name: '路灯', value: 42 }, { name: '井盖', value: 36 }, { name: '配变', value: 18 }, { name: '泵站', value: 6 }] }]),
        statCard('s6', '健康指标', [{ label: '完好率', value: '98.6%' }, { label: 'MTBF', value: '2,860 h' }, { label: '预测命中', value: '86%' }]),
        table('right-bottom', 's7', '预测清单', ['设备', '征兆', '剩余寿命', '建议'], [['路灯 LD-0452', '模块失效 76%', '内 7 天', '更换模块'], ['配变 TR-118', '温升持续', '内 30 天', '降载/增容'], ['泵站 PS-03', '轴承磨损', '内 45 天', '停机检修'], ['井盖 JC-3312', '位移 6mm', '内 60 天', '复紧'], ['污水泵 WP-07', '电流波动', '内 90 天', '观察']]),
        chart('bottom', 's8', '工单闭环', 'bar', [{ name: '件', data: [18, 22, 16, 20, 18, 14, 12] }], { categories: cats }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '安防态势', [{ label: '重点单位', value: 168 }, { label: '今日事件', value: 3 }, { label: '应急资源', value: 39 }]),
        chart('left-middle', 's2', '安防事件趋势', 'line', [{ name: '告警', data: [4, 6, 3, 5, 2, 4, 3] }], { categories: cats }),
        table('left-bottom', 's3', '安防事件', ['时间', '位置', '类型', '状态'], [['10:26', '西门', '非法入侵', '处置中'], ['10:04', '政务广场', '人群聚集', '已疏导'], ['09:38', '库房', '消防告警', '已核查'], ['09:12', '燃气门站', '周界报警', '误报核销'], ['08:40', '水源地', '人员闯入', '已劝离']]),
        s('综合安防 · 重点单位 / 应急资源 / 处置', sceneIds[3]),
        chart('right-top', 's5', '事件等级', 'pie', [{ name: '起', data: [{ name: '一级', value: 1 }, { name: '二级', value: 2 }, { name: '三级', value: 6 }, { name: '误报', value: 5 }] }]),
        statCard('s6', '处置时效', [{ label: '平均到场', value: '6.2 min' }, { label: '平均处置', value: '18 min' }, { label: '结案率', value: '98%' }]),
        table('right-bottom', 's7', '联动处置', ['单位', '力量', '到位', '状态'], [['公安分局', '4 人', '5 min', '已到位'], ['消防中队', '2 车 10 人', '6 min', '机动'], ['急救中心', '1 车 3 人', '7 min', '待命'], ['应急管理局', '2 人', '8 min', '已到位'], ['街道办', '4 人', '10 min', '配合']]),
      ]),
    ];
  }

  if (key === 'park') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '企业运行', [{ label: '在册企业', value: 286 }, { label: '在产', value: 268 }, { label: '停产', value: 18 }]),
        chart('left-middle', 's2', '企业产值趋势', 'line', [{ name: '产值', data: [168, 182, 176, 196, 208, 214, 226] }]),
        table('left-bottom', 's3', '企业运行明细', ['企业', '地块', '产值', '状态'], [['精工制造', 'A', '682万', '正常'], ['新材料', 'B', '514万', '正常'], ['生物医药', 'D', '386万', '预警'], ['智能装备', 'C', '428万', '正常']]),
        s('企业地块 · 产线 / 排放 / 物流', sceneIds[0]),
        chart('right-top', 's5', '产业类型占比', 'pie', [{ name: '类型', data: [{ name: '精工制造', value: 96 }, { name: '新材料', value: 62 }, { name: '智能装备', value: 74 }, { name: '生物医药', value: 36 }] }]),
        statCard('s6', '运行质量', [{ label: '亩均产值', value: '286万' }, { label: '订单交付', value: '96.2%' }, { label: '用能强度', value: '0.42' }]),
        table('right-middle', 's7', '企业诉求', ['企业', '事项', '状态'], [['精工', '用电扩容', '处理中'], ['新材料', '物流通道', '已办结'], ['医药', '排放预警', '核查中'], ['装备', '产线调试', '正常']]),
        chart('bottom', 's8', '分时产值', 'bar', [{ name: '万元', data: [860, 1020, 1180, 980, 1260, 1340, 1180] }]),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '能耗监测', [{ label: '总负荷', value: '6.8MW' }, { label: '今日用电', value: '82.6MWh' }, { label: '绿电占比', value: '18%' }]),
        chart('left-middle', 's2', '负荷曲线', 'line', [{ name: '实际', data: [4.2, 4.8, 5.6, 6.1, 6.8, 6.4, 5.2] }, { name: '计划', data: [4.4, 5, 5.4, 5.8, 6.4, 6.2, 5.2] }]),
        table('left-bottom', 's3', '馈线负荷', ['馈线', '回路', '负荷', '状态'], [['F1', 'A栋', '1,240kW', '正常'], ['F2', 'B栋', '1,860kW', '重载'], ['F3', '工厂', '2,420kW', '正常'], ['F4', 'IDC', '980kW', '正常']]),
        s('能耗监测 · 变电站 / 馈线 / 楼宇负荷', sceneIds[1]),
        chart('right-top', 's5', '能耗构成', 'pie', [{ name: '构成', data: [{ name: '生产', value: 46 }, { name: '空调', value: 24 }, { name: '照明', value: 18 }, { name: 'IDC', value: 12 }] }]),
        statCard('s6', '能效指标', [{ label: '单位产值能耗', value: '0.42' }, { label: '峰谷差', value: '2.4MW' }, { label: '储能 SOC', value: '68%' }]),
        table('right-middle', 's7', '表计告警', ['表计', '异常', '等级'], [['B栋', '负荷超 12%', '预警'], ['F2', '电压波动', '提示'], ['F4', '通信恢复', '正常']]),
        chart('bottom', 's8', '分时用电', 'bar', [{ name: 'MWh', data: [3.2, 3.8, 4.5, 5.1, 6.2, 5.8, 4.6] }]),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '安防通行', [{ label: '今日入园', value: 1280 }, { label: '在园人数', value: 860 }, { label: '通行告警', value: 12 }]),
        chart('left-middle', 's2', '入园趋势', 'bar', [{ name: '今日', data: [820, 1010, 1180, 1260, 1280, 1160, 980] }, { name: '昨日', data: [760, 940, 1100, 1180, 1220, 1080, 920] }]),
        table('left-bottom', 's3', '门禁记录', ['门禁', '方向', '时间', '结果'], [['北门', '入', '08:12', '通过'], ['南门', '入', '08:26', '通过'], ['东门', '出', '09:04', '通过'], ['西门', '入', '09:18', '核验']]),
        s('安防通行 · 门禁 / 周界 / 视频覆盖', sceneIds[2]),
        chart('right-top', 's5', '通行构成', 'pie', [{ name: '构成', data: [{ name: '员工', value: 600 }, { name: '访客', value: 120 }, { name: '车辆', value: 500 }, { name: '物流', value: 60 }] }]),
        statCard('s6', '安防效率', [{ label: '平均核验', value: '6.2s' }, { label: '周界在线', value: '100%' }, { label: '视频在线', value: '96%' }]),
        table('right-middle', 's7', '安防事件', ['时间', '位置', '类型', '状态'], [['09:42', '东门', '车辆滞留', '已处理'], ['10:06', '北门', '访客超时', '处理中'], ['10:28', '周界', '翻越告警', '已派单']]),
        chart('bottom', 's8', '分时通行', 'bar', [{ name: '人次', data: [260, 420, 560, 480, 380, 620, 540] }]),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '招商服务', [{ label: '整体去化', value: '92.4%' }, { label: '在谈项目', value: 18 }, { label: '可租面积', value: '1.2万㎡' }]),
        chart('left-middle', 's2', '去化趋势', 'line', [{ name: '去化率', data: [84, 86, 88, 89, 91, 92, 92.4] }]),
        table('left-bottom', 's3', '招商项目', ['项目', '面积', '阶段', '负责人'], [['C栋 3F', '1,200㎡', '在谈', '张经理'], ['D栋 5F', '860㎡', '意向', '李经理'], ['E栋 2F', '420㎡', '已签约', '王经理'], ['F栋 1F', '260㎡', '带看']]),
        s('招商服务 · 楼宇去化 / 租户 / 看房动线', sceneIds[3]),
        chart('right-top', 's5', '租户结构', 'pie', [{ name: '租户', data: [{ name: '研发办公', value: 48 }, { name: '智能制造', value: 26 }, { name: '企业服务', value: 18 }, { name: '商业配套', value: 8 }] }]),
        statCard('s6', '招商效率', [{ label: '成交周期', value: '21天' }, { label: '平均租金', value: '3.6元' }, { label: '续租率', value: '88%' }]),
        table('right-middle', 's7', '招商待办', ['客户', '事项', '状态'], [['某科技', 'C栋看房', '今日'], ['某新材料', '合同评审', '处理中'], ['某服务商', 'E栋签约', '已办结']]),
        chart('bottom', 's8', '月度签约', 'bar', [{ name: '家', data: [2, 3, 5, 4, 6, 8, 7] }]),
      ]),
    ];
  }

  if (key === 'forest') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '火险监测', [{ label: '火险等级', value: 'Ⅰ 级' }, { label: '热点', value: '0 处' }, { label: '瞭望塔在线', value: '2/2' }]),
        chart('left-middle', 's2', '火险等级趋势', 'line', [{ name: '火险指数', data: [62, 68, 74, 72, 78, 71, 66] }]),
        table('left-bottom', 's3', '火险点位', ['林班', '等级', '可燃物', '措施'], [['北山 A-03', 'Ⅰ 级', '18 t/hm²', '加派巡护'], ['南岭 B-12', 'Ⅰ 级', '16 t/hm²', '已清隔离带'], ['西源 C-07', 'Ⅱ 级', '12 t/hm²', '正常'], ['北山 A-06', 'Ⅲ 级', '9 t/hm²', '正常']]),
        s('火险分区 · 隔离带与防火资源', sceneIds[0]),
        chart('right-top', 's5', '林班火险构成', 'pie', [{ name: '林班', data: [{ name: 'Ⅰ 级', value: 46 }, { name: 'Ⅱ 级', value: 78 }, { name: 'Ⅲ 级', value: 62 }] }]),
        statCard('s6', '防火资源', [{ label: '扑火队', value: '2 支 42 人' }, { label: '水车', value: '6 辆' }, { label: '隔离带', value: '96%' }]),
        table('right-middle', 's7', '扑火队待命', ['队伍', '人数', '装备', '状态'], [['北山一队', '22', '水车 4 辆', '待命'], ['南岭二队', '20', '水车 2 辆', '待命'], ['机动组', '8', '无人机 2 架', '巡查'], ['—', '—', '—', '—']]),
        chart('bottom', 's8', '分时热点', 'bar', [{ name: '点', data: [0, 0, 1, 0, 0, 0, 0] }]),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '巡护管理', [{ label: '护林员', value: '46 人' }, { label: '出勤率', value: '96.2%' }, { label: '今日事件', value: '3 起' }]),
        chart('left-middle', 's2', '巡护里程趋势', 'line', [{ name: 'km', data: [320, 348, 366, 352, 386, 370, 342] }]),
        table('left-bottom', 's3', '巡护员在线', ['编号', '区域', '打卡', '状态'], [['巡护员 01', '北山', '07:12', '在岗'], ['巡护员 02', '北山', '07:20', '在岗'], ['巡护员 05', '西源', '—', '迟到'], ['巡护员 06', '南岭', '07:05', '在岗']]),
        s('巡护路线 · 打卡点与事件', sceneIds[1]),
        chart('right-top', 's5', '事件类型', 'pie', [{ name: '起', data: [{ name: '盗伐', value: 1 }, { name: '火情疑点', value: 1 }, { name: '野保救助', value: 1 }, { name: '其他', value: 2 }] }]),
        statCard('s6', '巡护装备', [{ label: '无人机', value: '4 架' }, { label: '对讲机', value: '52 台' }, { label: 'GPS 终端', value: '46 台' }]),
        table('right-middle', 's7', '卡口通行', ['卡口', '进山', '出山', '状态'], [['卡口 01', '26', '22', '正常'], ['卡口 02', '18', '18', '正常'], ['卡口 07', '9', '7', '正常'], ['卡口 12', '4', '3', '正常']]),
        chart('bottom', 's8', '分时打卡', 'bar', [{ name: '次', data: [6, 4, 8, 6, 9, 5, 3] }]),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '畜牧存栏', [{ label: '存栏', value: '12,480' }, { label: '今日出栏', value: '126' }, { label: '耳标在线', value: '98.6%' }]),
        chart('left-middle', 's2', '月度出栏量', 'bar', [{ name: '头只', data: [3800, 4200, 4600, 4400, 4800, 5200, 4900] }]),
        table('left-bottom', 's3', '畜群存栏', ['畜群', '数量', '均重', '状态'], [['牛群 A', '1,860 头', '486 kg', '正常'], ['牛群 B', '2,000 头', '472 kg', '正常'], ['羊群 A', '4,320 只', '58 kg', '正常'], ['羊群 B', '4,300 只', '56 kg', '关注']]),
        s('存栏分布 · 棚圈与检疫', sceneIds[2]),
        chart('right-top', 's5', '畜种构成', 'pie', [{ name: '头只', data: [{ name: '肉牛', value: 31 }, { name: '奶牛', value: 8 }, { name: '肉羊', value: 57 }, { name: '其他', value: 4 }] }]),
        statCard('s6', '防疫与检疫', [{ label: '免疫率', value: '100%' }, { label: '检疫合格', value: '100%' }, { label: '隔离观察', value: '2 头' }]),
        table('right-middle', 's7', '棚圈环境', ['棚圈', '温度', '氨气', '状态'], [['牛舍 B-1', '18℃', '8 ppm', '正常'], ['牛舍 B-2', '19℃', '9 ppm', '正常'], ['羊舍 Y-1', '17℃', '7 ppm', '正常'], ['羊舍 Y-2', '21℃', '14 ppm', '关注']]),
        chart('bottom', 's8', '分时产奶', 'bar', [{ name: 't', data: [28, 26, 24, 22, 24, 27, 29] }]),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '生态分析', [{ label: '森林覆盖率', value: '68.4%' }, { label: '蓄积', value: '286万m³' }, { label: '年碳汇', value: '4.2万t' }]),
        chart('left-middle', 's2', '覆盖率变化', 'line', [{ name: '%', data: [64.2, 65.1, 66.0, 66.8, 67.5, 68.0, 68.4] }]),
        table('left-bottom', 's3', '固定样地', ['样地', '树种', '蓄积', '状态'], [['P-01', '落叶松', '18.6 m³/亩', '正常'], ['P-02', '油松', '16.2 m³/亩', '正常'], ['P-03', '栎类', '14.8 m³/亩', '关注'], ['P-04', '混交', '17.4 m³/亩', '正常']]),
        s('林种结构 · 碳汇与生态监测', sceneIds[3]),
        chart('right-top', 's5', '林种构成', 'pie', [{ name: 'hm²', data: [{ name: '针叶林', value: 38 }, { name: '阔叶林', value: 34 }, { name: '混交林', value: 22 }, { name: '其他', value: 6 }] }]),
        statCard('s6', '生态指标', [{ label: '湿地水质', value: 'Ⅲ 类' }, { label: '生物多样性', value: '3.86' }, { label: '修复成活', value: '88%' }]),
        table('right-middle', 's7', '监测站状态', ['站点', '类型', '在线', '状态'], [['生态中心', '综合', '24 h', '正常'], ['气象站', '气象', '24 h', '正常'], ['墒情站', '土壤', '24 h', '正常'], ['水文站', '水质', '—', '离线']]),
        chart('bottom', 's8', '月度碳汇', 'bar', [{ name: 'tCO₂e', data: [2600, 2800, 3200, 3600, 3900, 4200, 3800] }]),
      ]),
    ];
  }

  if (key === 'traffic') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    const cats = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '流量总览', [{ label: '断面流量', value: '6.8万/时' }, { label: '平均车速', value: '38km/h' }, { label: '拥堵指数', value: '6.4' }]),
        chart('left-middle', 's2', '断面流量趋势', 'line', [{ name: '快速路', data: [4600, 6200, 5800, 5400, 5600, 6800, 6400] }, { name: '主干道', data: [2800, 4100, 3600, 3300, 3500, 4400, 4200] }], { categories: cats }),
        table('left-bottom', 's3', '断面监测', ['断面', '流量', '车速', '状态'], [['北四环 · 健翔桥', '6,820', '46km/h', '正常'], ['东三环 · 国贸', '5,640', '18km/h', '拥堵'], ['长安街 · 西单', '3,280', '32km/h', '缓行'], ['G6 · 清河', '4,860', '52km/h', '正常'], ['京通 · 四惠', '3,940', '36km/h', '正常'], ['南二环 · 陶然桥', '4,120', '40km/h', '正常']]),
        s('断面检测 · 三类道路 · 四类检测器', sceneIds[0]),
        chart('right-top', 's5', '车型构成', 'pie', [{ name: '辆', data: [{ name: '小客车', value: 52600 }, { name: '货车', value: 8600 }, { name: '其他', value: 6800 }] }]),
        statCard('s6', '检测设备', [{ label: '检测器', value: '1,182' }, { label: '在线率', value: '98.6%' }, { label: '故障点位', value: 6 }]),
        table('right-bottom', 's7', '检测器状态', ['编号', '类型', '断面', '状态'], [['JC-0142', '微波', '北四环', '正常'], ['DC-0318', '地磁', '长安街', '正常'], ['SP-0286', '视频', '东三环', '告警'], ['KK-0107', '卡口', 'G6 京藏', '故障'], ['JC-0195', '微波', '京通快速', '正常']]),
        chart('bottom', 's8', '分时流量', 'bar', [{ name: '辆', data: [4200, 6100, 5400, 4800, 5200, 6800, 6400] }], { categories: cats }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '路口指标', [{ label: '周期', value: '120s' }, { label: '绿信比', value: '64%' }, { label: '延误', value: '32s' }]),
        chart('left-middle', 's2', '延误与排队趋势', 'line', [{ name: '延误 s', data: [38, 46, 34, 28, 30, 42, 36] }, { name: '排队 m', data: [92, 118, 86, 72, 78, 104, 88] }], { categories: cats }),
        table('left-bottom', 's3', '关键路口', ['路口', '周期', '绿信比', '延误', '状态'], [['建国门桥', '120s', '64%', '32s', '正常'], ['国贸桥', '140s', '58%', '64s', '拥堵'], ['西单路口', '110s', '66%', '28s', '正常'], ['四惠桥', '130s', '60%', '46s', '缓行'], ['德胜门桥', '120s', '62%', '38s', '正常']]),
        s('建国路口 · 四进口道渠化 / 相位 / 绿波', sceneIds[1]),
        chart('right-top', 's5', '相位时长', 'pie', [{ name: 's', data: [{ name: '相位 A', value: 42 }, { name: '相位 B', value: 18 }, { name: '相位 C', value: 36 }, { name: '相位 D', value: 24 }] }]),
        statCard('s6', '绿波协调', [{ label: '绿波路段', value: 18 }, { label: '停车次数', value: '0.6' }, { label: '带宽', value: '42s' }]),
        table('right-bottom', 's7', '信号机状态', ['路口', '型号', '联网', '状态'], [['建国门桥', 'XHJ-2000', '在线', '正常'], ['国贸桥', 'XHJ-2000', '在线', '告警'], ['西单路口', 'XHJ-1800', '在线', '正常'], ['四惠桥', 'XHJ-1800', '在线', '正常'], ['德胜门桥', 'XHJ-2000', '在线', '正常']]),
        chart('bottom', 's8', '分时延误', 'bar', [{ name: 's', data: [26, 42, 34, 28, 30, 46, 38] }], { categories: cats }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '事件总览', [{ label: '今日事件', value: 27 }, { label: '未闭环', value: 4 }, { label: '平均响应', value: '3.2min' }]),
        chart('left-middle', 's2', '事件趋势', 'line', [{ name: '起', data: [6, 12, 9, 7, 11, 14, 8] }], { categories: cats }),
        table('left-bottom', 's3', '实时事件', ['时间', '位置', '类型', '状态'], [['10:42', '东三环 K12+300', '追尾事故', '处置中'], ['10:18', 'G6 清河段', '车辆故障', '处置中'], ['09:56', '京通四惠', '施工占道', '已闭环'], ['09:24', '长安街西单', '交通管制', '已闭环'], ['08:52', '南二环陶然桥', '抛洒物', '已闭环'], ['08:16', '机场高速五元桥', '追尾事故', '已闭环']]),
        s('事件点位 · 管控 / 力量 / 流程', sceneIds[2]),
        chart('right-top', 's5', '事件构成', 'pie', [{ name: '起', data: [{ name: '事故', value: 9 }, { name: '故障', value: 8 }, { name: '施工', value: 6 }, { name: '管制', value: 4 }] }]),
        statCard('s6', '处置效率', [{ label: '平均响应', value: '3.2min' }, { label: '平均处置', value: '18min' }, { label: '闭环率', value: '85%' }]),
        table('right-bottom', 's7', '处置记录', ['时间', '动作', '处置人', '状态'], [['10:42', '现场警戒', '张伟', '进行中'], ['10:43', '清障派单', '李强', '进行中'], ['09:56', '撤除围挡', '王磊', '完成'], ['09:24', '解除管制', '赵敏', '完成'], ['08:52', '路面清理', '周涛', '完成']]),
        chart('bottom', 's8', '分时事件', 'bar', [{ name: '起', data: [2, 5, 3, 2, 4, 6, 3] }], { categories: cats }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '点位总览', [{ label: '点位', value: '2,186' }, { label: '在线率', value: '98.6%' }, { label: '故障', value: 6 }]),
        chart('left-middle', 's2', '离线点位趋势', 'line', [{ name: '处', data: [12, 18, 9, 22, 15, 8, 6] }], { categories: cats }),
        table('left-bottom', 's3', '离线点位', ['点位', '类型', '位置', '状态'], [['SP-0862', '视频杆', '东二环 K3+200', '离线'], ['KK-0147', '卡口', 'G6 清河', '告警'], ['WP-0326', '违停抓拍', '朝阳北路', '离线'], ['DG-0091', '电警', '平安大街', '告警'], ['LK-0042', '高空瞭望', '国贸桥', '离线']]),
        s('前端点位 · 卡口 / 电警 / 违停 / 瞭望', sceneIds[3]),
        chart('right-top', 's5', '点位类型', 'pie', [{ name: '路', data: [{ name: '视频杆', value: 862 }, { name: '电警与卡口', value: 738 }, { name: '其他', value: 586 }] }]),
        statCard('s6', '存储与算力', [{ label: '集中存储', value: '12PB' }, { label: 'AI 解析', value: '320 路' }, { label: '留存', value: '30 天' }]),
        table('right-bottom', 's7', '卡口过车', ['时间', '卡口', '车牌', '状态'], [['10:52', 'KK-0107', '京A·12345', '正常'], ['10:51', 'KK-0112', '京B·67890', '布控命中'], ['10:49', 'KK-0107', '京C·24680', '正常'], ['10:47', 'KK-0121', '京D·13579', '正常'], ['10:45', 'KK-0107', '京E·97531', '正常']]),
      ]),
    ];
  }

  if (key === 'airport') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    const cats = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '航班总览', [{ label: '计划', value: 486 }, { label: '已执行', value: 412 }, { label: '延误', value: 27 }]),
        chart('left-middle', 's2', '进出港架次', 'line', [{ name: '架次', data: [54, 65, 85, 78, 93, 102, 91] }], { categories: cats }),
        table('left-bottom', 's3', '延误航班', ['航班', '计划', '延误', '原因'], [['CA1234', '10:20', '45 min', '流量控制'], ['MU5678', '10:45', '32 min', '天气'], ['HU9012', '11:05', '28 min', '机务'], ['CZ3102', '09:12', '22 min', '流量控制'], ['MF8021', '11:40', '18 min', '旅客']]),
        s('进近与跑道 · 起飞队列 / 航班波', sceneIds[0]),
        chart('right-top', 's5', '延误原因', 'pie', [{ name: '班', data: [{ name: '流量控制', value: 11 }, { name: '天气', value: 8 }, { name: '机务', value: 5 }, { name: '旅客', value: 3 }] }]),
        statCard('s6', '运行品质', [{ label: '放行正常率', value: '91%' }, { label: '靠桥率', value: '78%' }, { label: '平均滑出', value: '12 min' }]),
        table('right-bottom', 's7', '航班动态', ['时间', '航班', '机位', '状态'], [['10:20', 'CA1234', 'A01', '延误'], ['10:45', 'MU5678', 'A02', '登机'], ['11:05', 'HU9012', 'B01', '登机'], ['11:20', 'CZ3102', 'B03', '到港'], ['11:40', 'MF8021', 'C01', '计划']]),
        chart('bottom', 's8', '分时客流', 'bar', [{ name: '人次', data: [3200, 2800, 4100, 6200, 5800, 4600, 3900] }], { categories: cats }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '机位利用', [{ label: '机位总数', value: 240 }, { label: '占用中', value: 168 }, { label: '靠桥率', value: '78%' }]),
        chart('left-middle', 's2', '机位周转', 'line', [{ name: '周转架次', data: [142, 156, 168, 172, 165, 178, 186] }], { categories: cats }),
        table('left-bottom', 's3', '机位占用', ['机位', '航班', '机型', '状态'], [['A01', 'CA1234', 'A330', '占用'], ['A02', 'MU5678', 'B738', '占用'], ['A03', 'HU9012', 'A321', '即将出港'], ['B01', 'CZ3102', 'A320', '占用'], ['C01', 'MF8021', 'B789', '占用']]),
        s('机位排布 · 指廊走廊 / 卫星厅', sceneIds[1]),
        chart('right-top', 's5', '机位类型', 'pie', [{ name: '个', data: [{ name: '近机位', value: 96 }, { name: '远机位', value: 108 }, { name: '货运', value: 36 }] }]),
        statCard('s6', '廊桥状态', [{ label: '可用廊桥', value: '88/96' }, { label: '对接中', value: 72 }, { label: '维修', value: 8 }]),
        table('right-bottom', 's7', '指廊占用', ['指廊', '占用', '机位', '占用率'], [['A 指廊', '28/32', '32', '88%'], ['B 指廊', '26/32', '32', '81%'], ['C 指廊', '22/28', '28', '79%'], ['卫星厅 S1', '14/18', '18', '78%'], ['远机位', '78/108', '108', '72%']]),
        chart('bottom', 's8', '机位释放', 'bar', [{ name: '架', data: [12, 18, 22, 16, 20, 24, 19] }], { categories: cats }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '行李处理', [{ label: '今日行李', value: '3.2 万件' }, { label: '分拣成功', value: '99.2%' }, { label: '堵包', value: 2 }]),
        chart('left-middle', 's2', '行李处理量', 'line', [{ name: '件/小时', data: [1800, 2200, 2600, 3100, 2800, 3200, 2900] }], { categories: cats }),
        table('left-bottom', 's3', '分拣告警', ['分拣线', '告警', '时长', '状态'], [['L1', '堵包', '3 min', '已处理'], ['L3', '读码失败', '8 min', '处理中'], ['L5', '正常', '—', '运行'], ['L2', '滑槽满', '2 min', '已处理'], ['L4', '正常', '—', '运行']]),
        s('行李系统 · 值机 / 安检 / 分拣 / 转盘', sceneIds[2]),
        chart('right-top', 's5', '行李状态', 'pie', [{ name: '占比', data: [{ name: '已装载', value: 62 }, { name: '分拣中', value: 26 }, { name: '待提取', value: 9 }, { name: '异常', value: 3 }] }]),
        statCard('s6', '转盘占用', [{ label: '转盘', value: '12/14' }, { label: '平均等待', value: '6.4 min' }, { label: '超时行李', value: 14 }]),
        table('right-bottom', 's7', '转盘状态', ['转盘', '航班', '行李', '状态'], [['B1', 'CA1234', '186 件', '投放中'], ['B3', 'MU5678', '142 件', '等待'], ['B5', '—', '—', '空闲'], ['B7', 'HU9012', '96 件', '投放中'], ['B9', 'CZ3102', '118 件', '等待']]),
        chart('bottom', 's8', '分时行李量', 'bar', [{ name: '件', data: [1200, 1600, 2100, 2400, 2200, 2600, 2300] }], { categories: cats }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '场面态势', [{ label: '在场航空器', value: 38 }, { label: '场内车辆', value: 126 }, { label: '机坪事件', value: 2 }]),
        chart('left-middle', 's2', '场面流量', 'line', [{ name: '滑行架次', data: [22, 26, 31, 28, 33, 36, 30] }], { categories: cats }),
        table('left-bottom', 's3', '车辆动态', ['车辆', '区域', '任务', '状态'], [['牵引车 12', 'T2 机坪', 'A01 推出', '作业中'], ['摆渡车 03', 'A 指廊', '远机位摆渡', '运行'], ['加油车 07', '加油位 2', 'A03 加注', '待命'], ['餐车 05', 'B 指廊', 'B01 配餐', '作业中'], ['FOD 巡检车', '跑道 18L', '例行巡检', '运行']]),
        s('场面监视 · 机位 / 服务道 / 车辆', sceneIds[3]),
        chart('right-top', 's5', '区域密度', 'pie', [{ name: '辆', data: [{ name: 'T2 机坪', value: 38 }, { name: 'A 指廊', value: 42 }, { name: 'B 指廊', value: 36 }, { name: '货运区', value: 10 }] }]),
        statCard('s6', '运行效率', [{ label: '平均滑行', value: '8.6 min' }, { label: '机坪拥堵', value: '低' }, { label: '车辆准点', value: '96%' }]),
        table('right-bottom', 's7', '机坪事件', ['时间', '事件', '位置', '状态'], [['10:42', '车辆越界', 'B 机坪', '已纠正'], ['10:16', 'FOD 报警', '跑道 18L', '处置中'], ['09:52', '违规停车', 'T2 廊桥', '已清理'], ['09:18', '超速告警', 'A 指廊', '已提醒'], ['08:46', '围界误报', '东侧围界', '已核销']]),
        chart('bottom', 's8', '滑行时长', 'bar', [{ name: 'min', data: [7, 9, 8, 11, 8, 7, 9] }], { categories: cats }),
      ]),
    ];
  }

  if (key === 'port') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    const cats = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '泊位占用', [{ label: '在泊', value: '5 艘' }, { label: '待泊', value: '3 艘' }, { label: '平均等泊', value: '2.4 h' }]),
        chart('left-middle', 's2', '在泊与等泊趋势', 'line', [{ name: '在泊 艘', data: [4, 5, 6, 5, 6, 5, 5] }, { name: '待泊 艘', data: [2, 3, 4, 3, 3, 4, 3] }], { categories: cats }),
        table('left-bottom', 's3', '靠泊计划', ['泊位', '船舶', '靠泊', '状态'], [['1#', '中远希望', '08:20', '装卸中'], ['2#', '长荣恒星', '12:10', '装卸中'], ['3#', '马士基', '14:45', '待泊'], ['4#', '东方宁波', '16:30', '待泊'], ['5#', '地中海莱拉', '次日02:00', '计划']]),
        s('泊位计划 · 靠泊窗口 / 船舶 / 取箱', sceneIds[0]),
        chart('right-top', 's5', '船型结构', 'pie', [{ name: '艘', data: [{ name: '2 万箱级', value: 2 }, { name: '1.4 万箱级', value: 3 }, { name: '8 千箱级', value: 5 }, { name: '支线船', value: 6 }] }]),
        statCard('s6', '作业效率', [{ label: '平均在泊', value: '8.4 h' }, { label: '台时效率', value: '28.4 箱/h' }, { label: '准班率', value: '94%' }]),
        table('right-bottom', 's7', '锚地待泊', ['船舶', '船型', '等泊', '状态'], [['MV 长荣恒星', '1.4 万箱', '1.2 h', '待泊'], ['MV 马士基', '2 万箱', '3.6 h', '待泊'], ['MV 东方宁波', '8 千箱', '4.8 h', '待泊'], ['MV 新锦程', '支线', '0.8 h', '靠泊中'], ['MV 中谷之星', '支线', '2.2 h', '待泊']]),
        chart('bottom', 's8', '分时靠离泊', 'bar', [{ name: '艘次', data: [2, 3, 2, 1, 3, 2, 1] }], { categories: cats }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '岸桥总览', [{ label: '在役', value: '18/20' }, { label: '台时效率', value: '28.4 箱/h' }, { label: '中断', value: '1 次' }]),
        chart('left-middle', 's2', '台时效率趋势', 'line', [{ name: 'QC 平均', data: [26.8, 27.4, 28.2, 28.6, 28.4, 29.1, 28.4] }, { name: '标杆机', data: [31.2, 31.8, 32.4, 33.1, 32.8, 33.4, 32.6] }], { categories: cats }),
        table('left-bottom', 's3', '岸桥状态', ['岸桥', '泊位', '台时', '状态'], [['QC01', '1#', '29.6 箱/h', '作业'], ['QC04', '2#', '28.8 箱/h', '作业'], ['QC09', '3#', '27.4 箱/h', '作业'], ['QC12', '4#', '—', '待工'], ['QC15', '5#', '31.2 箱/h', '作业']]),
        s('岸桥作业 · 船舶贝位 / 岸桥 / 集卡', sceneIds[1]),
        chart('right-top', 's5', '作业类型', 'pie', [{ name: 'TEU', data: [{ name: '装船', value: 2860 }, { name: '卸船', value: 3120 }, { name: '中转', value: 620 }, { name: '空箱', value: 240 }] }]),
        statCard('s6', '集卡配套', [{ label: '在途集卡', value: '128 台' }, { label: '平均周转', value: '28 min' }, { label: '空驶比', value: '22%' }]),
        table('right-bottom', 's7', '作业异常', ['时间', '岸桥', '异常', '状态'], [['09:42', 'QC09', '大车行走限位', '已恢复'], ['10:16', 'QC12', '待工（无集卡）', '调度中'], ['11:04', 'QC15', '吊具开闭锁异常', '已处置'], ['13:28', 'QC04', '舱内作业降速', '作业中'], ['15:10', 'QC01', '电源切换', '已恢复']]),
        chart('bottom', 's8', '分时装卸量', 'bar', [{ name: 'TEU', data: [620, 780, 860, 740, 820, 880, 760] }], { categories: cats }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '堆存总览', [{ label: '总堆存', value: '6,540TEU' }, { label: '利用率', value: '73%' }, { label: '翻箱率', value: '8.6%' }]),
        chart('left-middle', 's2', '分区利用率趋势', 'line', [{ name: 'A 区', data: [72, 74, 76, 78, 76, 74, 76] }, { name: 'B 区', data: [86, 88, 89, 88, 90, 89, 89] }, { name: 'E 区', data: [88, 90, 93, 92, 94, 93, 93] }], { categories: cats }),
        table('left-bottom', 's3', '箱区利用', ['箱区', '堆存', '利用率', '状态'], [['A 区', '1,320TEU', '76%', '正常'], ['B 区', '1,860TEU', '89%', '偏高'], ['C 区', '980TEU', '63%', '正常'], ['D 区', '860TEU', '60%', '正常'], ['E 区', '1,520TEU', '93%', '预警']]),
        s('堆场管理 · 箱区贝位 / 堆高 / 提箱道', sceneIds[2]),
        chart('right-top', 's5', '箱型结构', 'pie', [{ name: 'TEU', data: [{ name: '40GP', value: 2860 }, { name: '40HC', value: 2140 }, { name: '20GP', value: 1180 }, { name: '45HC', value: 360 }] }]),
        statCard('s6', '特殊箱', [{ label: '危险品', value: '86 TEU' }, { label: '冷藏', value: '186 台' }, { label: '超限箱', value: '24 箱' }]),
        table('right-bottom', 's7', '提箱预约', ['预约号', '箱区', '箱量', '状态'], [['AP-2087', 'A 区', '12 箱', '已提'], ['AP-2088', 'B 区', '8 箱', '进行中'], ['AP-2089', 'E 区', '16 箱', '排队'], ['AP-2090', 'C 区', '6 箱', '已提'], ['AP-2091', 'D 区', '10 箱', '待提']]),
        chart('bottom', 's8', '分时进出场', 'bar', [{ name: '箱', data: [420, 560, 620, 540, 680, 720, 580] }], { categories: cats }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '集卡总览', [{ label: '在途', value: '128 台' }, { label: '平均周转', value: '28 min' }, { label: '超时', value: '2 台' }]),
        chart('left-middle', 's2', '周转时间趋势', 'line', [{ name: '平均 min', data: [32, 30, 29, 31, 28, 27, 28] }, { name: '峰值 min', data: [46, 44, 42, 48, 40, 38, 41] }], { categories: cats }),
        table('left-bottom', 's3', '车辆状态', ['车牌', '任务', '周转', '状态'], [['鲁A·8821', 'B3→堆场C', '26 min', '在途'], ['鲁B·3302', '闸口→B1', '38 min', '排队'], ['鲁C·9915', '堆场D→B5', '28 min', '完成'], ['鲁D·6677', 'B2→堆场A', '31 min', '在途'], ['鲁E·1203', '查验场→B4', '—', '加油']]),
        s('集卡调度 · 港区路网 / 闸口 / 场桥', sceneIds[3]),
        chart('right-top', 's5', '任务类型', 'pie', [{ name: '次', data: [{ name: '进口提箱', value: 420 }, { name: '出口送箱', value: 386 }, { name: '中转倒箱', value: 168 }, { name: '空箱调运', value: 72 }] }]),
        statCard('s6', '闸口运行', [{ label: '通道', value: '3 条' }, { label: '通过', value: '3,240 车' }, { label: '等待', value: '5.4 min' }]),
        table('right-bottom', 's7', '超时与异常', ['车牌', '异常', '时长', '状态'], [['鲁B·3302', '闸口排队', '38 min', '疏导中'], ['鲁F·5521', '路径偏离', '12 min', '已纠正'], ['鲁A·8821', '等待场桥', '26 min', '作业中'], ['鲁G·7788', '超速告警', '1 次', '已提醒'], ['鲁D·6677', '空驶返场', '—', '调度中']]),
      ]),
    ];
  }

  if (key === 'mine') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    const cats = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '采剥总览', [{ label: '今日穿孔', value: '1,280 m' }, { label: '爆破量', value: '12 万m³' }, { label: '铲装量', value: '18.6万m³' }]),
        chart('left-middle', 's2', '采剥量趋势', 'line', [{ name: '剥岩', data: [10.8, 11.6, 12.4, 11.8, 12.6, 13.2, 12.4] }, { name: '出煤', data: [8.2, 8.6, 8.4, 8.8, 9.1, 8.6, 8.9] }], { categories: cats }),
        table('left-bottom', 's3', '台阶作业面', ['台阶', '平盘宽', '推进', '状态'], [['+540', '58 m', '18 m/d', '正常'], ['+525', '62 m', '16 m/d', '正常'], ['+510', '60 m', '12 m/d', '过断层'], ['+495', '56 m', '—', '待验收'], ['+480', '64 m', '20 m/d', '正常']]),
        s('台阶采场 · 钻爆 / 铲装 / 运输', sceneIds[0]),
        chart('right-top', 's5', '爆破效果', 'pie', [{ name: '占比', data: [{ name: '块度合格', value: 86 }, { name: '大块率', value: 9 }, { name: '根底', value: 5 }] }]),
        statCard('s6', '设备效率', [{ label: '电铲台效', value: '1,200 t/班' }, { label: '钻机', value: '3 台' }, { label: '综合 OEE', value: '76%' }]),
        table('right-bottom', 's7', '设备状态', ['设备', '类型', '台时', '状态'], [['WK-10B 1#', '电铲', '18.6 h', '正常'], ['WK-10B 2#', '电铲', '17.2 h', '正常'], ['DR-01', '钻机', '19.4 h', '正常'], ['DR-02', '钻机', '16.8 h', '检修'], ['TR-100 3#', '卡车', '18.1 h', '正常']]),
        chart('bottom', 's8', '分时穿孔进尺', 'bar', [{ name: 'm', data: [96, 128, 142, 118, 136, 120, 104] }], { categories: cats }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '运力总览', [{ label: '在运卡车', value: '24 台' }, { label: '台班效率', value: '1,240 t' }, { label: '循环时间', value: '28 min' }]),
        chart('left-middle', 's2', '日运量趋势', 'line', [{ name: '万t', data: [7.8, 8.2, 8.6, 8.4, 8.8, 8.6, 8.2] }], { categories: cats }),
        table('left-bottom', 's3', '车辆状态', ['车号', '状态', '载重', '司机'], [['T-01', '重载', '220 t', '张强'], ['T-05', '空返', '0 t', '李伟'], ['T-09', '待装', '0 t', '王磊'], ['T-12', '重载', '216 t', '赵敏'], ['T-18', '排队', '0 t', '周涛']]),
        s('坑内环线 · 出坑道 / 卸载点', sceneIds[1]),
        chart('right-top', 's5', '运量去向', 'pie', [{ name: '占比', data: [{ name: '破碎站', value: 52 }, { name: '储煤场', value: 26 }, { name: '排土场', value: 18 }, { name: '外运', value: 4 }] }]),
        statCard('s6', '道路与信控', [{ label: '路口', value: '6 处' }, { label: '信控', value: '3 处' }, { label: '平均运距', value: '3.2 km' }]),
        table('right-bottom', 's7', '卸载点排队', ['卸载点', '排队', '平均等待'], [['破碎站', '2 台', '4.2 min'], ['储煤场', '1 台', '3.6 min'], ['排土场', '3 台', '6.8 min'], ['外运门岗', '1 台', '5.4 min'], ['装车站', '0 台', '—']]),
        chart('bottom', 's8', '分时运量', 'bar', [{ name: '万t', data: [1.02, 1.28, 1.34, 1.18, 1.26, 1.32, 1.16] }], { categories: cats }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '入选与产出', [{ label: '日入选', value: '1.2 万t' }, { label: '精煤产率', value: '68.4%' }, { label: '精煤灰分', value: '9.2%' }]),
        chart('left-middle', 's2', '精煤产率趋势', 'line', [{ name: '精煤', data: [67.2, 68.1, 68.6, 68.4, 68.8, 68.2, 68.4] }, { name: '中煤', data: [13.8, 13.6, 13.2, 13.4, 13.1, 13.5, 13.4] }], { categories: cats }),
        table('left-bottom', 's3', '产品仓料位', ['仓号', '产品', '料位', '状态'], [['S-01', '精煤', '76%', '正常'], ['S-02', '精煤', '82%', '正常'], ['S-03', '中煤', '64%', '正常'], ['S-04', '矸石', '58%', '正常'], ['S-05', '煤泥', '42%', '低料位']]),
        s('选煤工艺链 · 重介 / 脱水 / 装车', sceneIds[2]),
        chart('right-top', 's5', '产品结构', 'pie', [{ name: '占比', data: [{ name: '精煤', value: 68.4 }, { name: '中煤', value: 13.4 }, { name: '矸石', value: 18.2 }] }]),
        statCard('s6', '介质与能耗', [{ label: '介耗', value: '0.9 kg/t' }, { label: '药耗', value: '12 g/t' }, { label: '电耗', value: '5.8 kWh/t' }]),
        table('right-bottom', 's7', '工艺参数', ['环节', '参数', '实测', '状态'], [['重介', '密度 1.45', '1.44', '正常'], ['重介', '入料 1,200t/h', '1,186t/h', '正常'], ['脱水', '精煤水分 8.6%', '8.4%', '正常'], ['压滤', '滤饼 18%', '19%', '关注'], ['煤泥', '灰分 32%', '31.6%', '正常']]),
        chart('bottom', 's8', '分时入选量', 'bar', [{ name: 't/h', data: [1080, 1180, 1240, 1190, 1220, 1260, 1160] }], { categories: cats }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '监测总览', [{ label: '监测点', value: 48 }, { label: '超阈', value: 2 }, { label: '在线率', value: '97.9%' }]),
        chart('left-middle', 's2', '边坡位移趋势', 'line', [{ name: '北帮 mm', data: [6.2, 7.4, 8.8, 9.6, 10.8, 11.6, 12.4] }, { name: '西帮 mm', data: [4.1, 4.8, 5.6, 6.2, 7.1, 8.2, 9.1] }], { categories: cats }),
        table('left-bottom', 's3', '监测告警', ['点位', '类型', '数值', '状态'], [['G-02 北帮', '位移', '12.4 mm', '超阈'], ['D-02 排土场', '渗水', '—', '处置中'], ['G-04 西帮', '位移', '9.1 mm', '关注'], ['CF-02', '裂缝', '2.4 mm', '正常'], ['PM-03', '粉尘', '86 μg/m³', '正常']]),
        s('边坡与排土场 · 监测点 / 应急资源', sceneIds[3]),
        chart('right-top', 's5', '告警类型', 'pie', [{ name: '起', data: [{ name: '边坡位移', value: 2 }, { name: '粉尘', value: 3 }, { name: '人员越界', value: 1 }, { name: '设备', value: 2 }] }]),
        statCard('s6', '环境与人员', [{ label: 'PM10', value: '86 μg/m³' }, { label: '噪声', value: '62 dB' }, { label: '在岗', value: '186 人' }]),
        table('right-bottom', 's7', '处置记录', ['时间', '事件', '处置', '状态'], [['09:42', 'G-02 位移超阈', '加密监测', '进行中'], ['09:16', 'D-02 渗水', '导排 + 反压', '处置中'], ['08:52', 'PM-03 粉尘偏高', '洒水降尘', '已闭环'], ['08:30', '人员越界', '广播撤离', '已闭环'], ['07:58', '爆破警戒', '清场确认', '已闭环']]),
      ]),
    ];
  }

  if (key === 'water') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    const cats = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '管网总览', [{ label: '管网长度', value: '1,286km' }, { label: '主干压力', value: '0.34MPa' }, { label: '漏损率', value: '8.2%' }]),
        chart('left-middle', 's2', '分区压力趋势', 'line', [{ name: '高压区', data: [0.36, 0.35, 0.37, 0.38, 0.36, 0.34, 0.35] }, { name: '中压区', data: [0.32, 0.32, 0.33, 0.33, 0.32, 0.31, 0.32] }, { name: '低压区', data: [0.28, 0.28, 0.29, 0.29, 0.28, 0.27, 0.28] }], { categories: cats }),
        table('left-bottom', 's3', '分区漏损', ['分区', '供水量', '漏损率', '状态'], [['西城 DMA', '2.1万m³', '9.8%', '预警'], ['东城 DMA', '1.8万m³', '7.4%', '正常'], ['海淀 DMA', '1.6万m³', '6.2%', '正常'], ['朝阳 DMA', '2.4万m³', '11.3%', '严重'], ['丰台 DMA', '1.2万m³', '5.8%', '正常']]),
        s('三级管网 · 阀门 / 流量计 / 漏点', sceneIds[0]),
        chart('right-top', 's5', '管材构成', 'pie', [{ name: 'km', data: [{ name: '球墨铸铁', value: 620 }, { name: 'PE 管', value: 380 }, { name: '钢管', value: 180 }, { name: '水泥管', value: 106 }] }]),
        statCard('s6', '阀门与消火栓', [{ label: '阀门井', value: '3,842' }, { label: '消火栓', value: '6,120' }, { label: '在线率', value: '98.1%' }]),
        table('right-bottom', 's7', '漏点工单', ['编号', '位置', '口径', '状态'], [['L-07', '西三环辅路', 'DN300', '处置中'], ['L-12', '朝阳北路', 'DN200', '待派'], ['L-15', '海淀南路', 'DN400', '已修复'], ['L-19', '丰台路', 'DN150', '处置中'], ['L-22', '东直门内', 'DN300', '已修复']]),
        chart('bottom', 's8', '分时供水量', 'bar', [{ name: 'm³/h', data: [3200, 4100, 3800, 3500, 3700, 4600, 4400] }], { categories: cats }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '泵站总览', [{ label: '泵站', value: '12 座' }, { label: '开泵', value: '7 台' }, { label: '出水压力', value: '0.45MPa' }]),
        chart('left-middle', 's2', '出水流量趋势', 'line', [{ name: 'm³/h', data: [3100, 3300, 3200, 3050, 3150, 3600, 3400] }], { categories: cats }),
        table('left-bottom', 's3', '泵组运行', ['泵组', '流量', '扬程', '状态'], [['1# 泵', '3,200m³/h', '42m', '运行'], ['2# 泵', '3,150m³/h', '41m', '运行'], ['3# 泵', '3,280m³/h', '43m', '运行'], ['4# 泵', '—', '—', '备用'], ['5# 泵', '2,900m³/h', '38m', '检修']]),
        s('泵站布置 · 吸水井 / 泵组 / 出水总管', sceneIds[1]),
        chart('right-top', 's5', '能耗构成', 'pie', [{ name: '%', data: [{ name: '泵组', value: 68 }, { name: '加药', value: 9 }, { name: '照明', value: 7 }, { name: '其他', value: 16 }] }]),
        statCard('s6', '机组效率', [{ label: '平均效率', value: '82%' }, { label: '电耗', value: '0.42kWh/m³' }, { label: '可用率', value: '99.2%' }]),
        table('right-bottom', 's7', '泵站状态', ['泵站', '开泵', '出水压力', '状态'], [['城北加压站', '2 台', '0.46MPa', '正常'], ['中环加压站', '3 台', '0.45MPa', '正常'], ['城南加压站', '2 台', '0.43MPa', '正常'], ['西郊泵站', '1 台', '0.38MPa', '告警'], ['东坝泵站', '2 台', '0.44MPa', '正常']]),
        chart('bottom', 's8', '分时供水流量', 'bar', [{ name: 'm³/h', data: [2900, 3400, 3200, 3000, 3100, 3800, 3600] }], { categories: cats }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '水质总览', [{ label: '出厂浊度', value: '0.12NTU' }, { label: '余氯', value: '0.42mg/L' }, { label: '达标率', value: '99.6%' }]),
        chart('left-middle', 's2', '浊度与余氯', 'line', [{ name: '浊度 NTU', data: [0.14, 0.12, 0.11, 0.13, 0.1, 0.12, 0.11] }, { name: '余氯 mg/L', data: [0.45, 0.43, 0.42, 0.4, 0.44, 0.42, 0.41] }], { categories: cats }),
        table('left-bottom', 's3', '在线仪表', ['点位', '指标', '数值', '状态'], [['出厂口', '浊度', '0.12NTU', '正常'], ['滤后水', '浊度', '0.15NTU', '正常'], ['清水池', '余氯', '0.45mg/L', '正常'], ['管网末梢', '余氯', '0.28mg/L', '预警'], ['原水', '耗氧量', '3.2mg/L', '正常']]),
        s('净水工艺链 · 混凝 / 沉淀 / 过滤 / 消毒', sceneIds[2]),
        chart('right-top', 's5', '水质等级', 'pie', [{ name: '点', data: [{ name: '优', value: 148 }, { name: '良', value: 32 }, { name: '合格', value: 6 }] }]),
        statCard('s6', '采样与检测', [{ label: '采样点', value: 28 }, { label: '在线仪表', value: 46 }, { label: '日检项目', value: 126 }]),
        table('right-bottom', 's7', '水质预警', ['时间', '点位', '指标', '状态'], [['09:20', '管网末梢', '余氯偏低', '处理中'], ['08:40', '滤池 3#', '浊度 0.22', '已恢复'], ['07:55', '清水池', '余氯 0.31', '已恢复'], ['06:30', '原水', '耗氧量 3.8', '关注'], ['05:10', '出厂口', 'pH 7.6', '已恢复']]),
        chart('bottom', 's8', '工艺段停留时间', 'bar', [{ name: 'min', data: [32, 108, 18, 30] }], { categories: ['混凝', '沉淀', '过滤', '消毒'] }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '工单总览', [{ label: '今日工单', value: 147 }, { label: '待派', value: 6 }, { label: '闭环', value: 128 }]),
        chart('left-middle', 's2', '工单趋势', 'line', [{ name: '单', data: [12, 18, 15, 22, 19, 26, 21] }], { categories: cats }),
        table('left-bottom', 's3', '待办工单', ['工单号', '位置', '类型', '状态'], [['WO-2087', '朝阳北路', '漏点维修', '待派'], ['WO-2086', '西三环辅路', '阀门更换', '处理中'], ['WO-2085', '海淀南路', '消火栓缺失', '处理中'], ['WO-2084', '丰台路', '管段巡检', '待复核'], ['WO-2083', '东直门内', '水质投诉', '待派']]),
        s('巡检路线 · 四片网格 / 点位 / 工单', sceneIds[3]),
        chart('right-top', 's5', '工单类型', 'pie', [{ name: '单', data: [{ name: '巡检', value: 76 }, { name: '维修', value: 38 }, { name: '投诉', value: 21 }, { name: '隐患', value: 12 }] }]),
        statCard('s6', '巡检绩效', [{ label: '到位率', value: '97.4%' }, { label: '平均处置', value: '42min' }, { label: '超期', value: 3 }]),
        table('right-bottom', 's7', '巡检人员', ['姓名', '片区', '今日点位', '状态'], [['张伟', '北片', '18 个', '正常'], ['李强', '东片', '22 个', '正常'], ['王磊', '中南片', '16 个', '缺检'], ['赵敏', '西片', '20 个', '正常'], ['周涛', '北片', '14 个', '正常']]),
      ]),
    ];
  }
  if (key === 'power-energy') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '发电监视', [{ label: '实时出力', value: '142MW' }, { label: '直流侧', value: '108MW' }, { label: 'PR', value: '82.4%' }]),
        chart('left-middle', 's2', '日出力曲线', 'line', [{ name: '光伏', data: [0, 18, 46, 74, 96, 82, 42] }, { name: '风电', data: [38, 42, 46, 48, 44, 40, 36] }], { categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'] }),
        table('left-bottom', 's3', '逆变器运行', ['逆变器', '直流功率', '效率', '状态'], [['逆变器 1#', '36.2MW', '98.6%', '正常'], ['逆变器 2#', '35.4MW', '98.4%', '正常'], ['逆变器 3#', '24.6MW', '97.2%', '告警'], ['逆变器 4#', '11.8MW', '98.5%', '正常'], ['环网柜', '—', '—', '正常']]),
        s('发电监视 · 组串 / 逆变器 / 风机集电', sceneIds[0]),
        chart('right-top', 's5', '出力构成', 'pie', [{ name: 'MW', data: [{ name: '光伏', value: 96 }, { name: '风电', value: 38 }, { name: '储能放电', value: 8 }] }]),
        statCard('s6', '发电质量', [{ label: '断串', value: '3 路' }, { label: '弃光率', value: '1.2%' }, { label: '设备告警', value: 6 }]),
        table('right-bottom', 's7', '风机运行', ['风机', '风速', '功率', '状态'], [['F-01', '6.8m/s', '5.2MW', '正常'], ['F-02', '7.2m/s', '5.4MW', '正常'], ['F-03', '6.4m/s', '4.9MW', '正常'], ['F-05', '5.8m/s', '4.2MW', '偏航'], ['F-07', '6.1m/s', '4.6MW', '正常']]),
        chart('bottom', 's8', '分时发电量', 'bar', [{ name: 'MWh', data: [64, 92, 116, 142, 130, 104, 72] }], { categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'] }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '潮流监视', [{ label: '全站出力', value: '142MW' }, { label: '110kV 送出', value: '142MW' }, { label: '功率因数', value: '0.99' }]),
        chart('left-middle', 's2', '110kV 出线潮流', 'line', [{ name: '电网 A 线', data: [70, 72, 74, 73, 72, 71, 70] }, { name: '电网 B 线', data: [68, 69, 70, 71, 70, 69, 68] }], { categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'] }),
        table('left-bottom', 's3', '主变运行', ['主变', '容量', '负载', '油温', '状态'], [['1# 主变', '120MVA', '62%', '58℃', '正常'], ['2# 主变', '120MVA', '60%', '56℃', '正常'], ['接地变', '1,600kVA', '—', '46℃', '热备'], ['站用变', '800kVA', '48%', '52℃', '正常']]),
        s('110kV 升压站 · 主接线与潮流', sceneIds[1]),
        chart('right-top', 's5', '送出构成', 'pie', [{ name: 'MW', data: [{ name: '电网 A 线', value: 72 }, { name: '电网 B 线', value: 70 }] }]),
        statCard('s6', '电压质量', [{ label: '110kV 母线', value: '112.8kV' }, { label: '35kV 母线', value: '36.4kV' }, { label: '合格率', value: '100%' }]),
        table('right-bottom', 's7', '断路器状态', ['开关', '位置', '电流', '状态'], [['1012 母联', '合位', '—', '正常'], ['1101 电网 A', '合位', '368A', '正常'], ['1102 电网 B', '合位', '356A', '正常'], ['3012 母联', '合位', '—', '正常'], ['3501 储能', '合位', '62A', '正常']]),
        chart('bottom', 's8', '分时送出电量', 'bar', [{ name: 'MWh', data: [58, 86, 110, 138, 126, 98, 66] }], { categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'] }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '能耗总览', [{ label: 'PR', value: '82.4%' }, { label: '厂用电率', value: '0.9%' }, { label: '弃光率', value: '1.2%' }]),
        chart('left-middle', 's2', 'PR 趋势', 'line', [{ name: '%', data: [80.2, 81.4, 82.6, 83.1, 82.4, 81.8, 82.4] }], { categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'] }),
        table('left-bottom', 's3', '损耗分项', ['分项', '占比', '同比'], [['逆变器损耗', '1.6%', '-0.1'], ['线路损耗', '0.8%', '—'], ['主变损耗', '0.6%', '—'], ['厂用电', '0.9%', '+0.1'], ['储能损耗', '1.2%', '—'], ['弃光', '1.2%', '-0.4']]),
        s('能量流与损耗 · 辐照 / 逆变 / 升压', sceneIds[2]),
        chart('right-top', 's5', '上网与损耗', 'pie', [{ name: 'MWh', data: [{ name: '上网电量', value: 1254 }, { name: '损耗合计', value: 29 }] }]),
        statCard('s6', '行业对标', [{ label: '同类先进', value: '84.6%' }, { label: '本站', value: '82.4%' }, { label: '差距', value: '-2.2%' }]),
        table('right-bottom', 's7', '计量表计', ['表号', '位置', '读数', '状态'], [['P-01', '并网点', '142MW', '正常'], ['G-01', '关口表', '142MW', '正常'], ['S-01', '储能并网', '12MW', '正常'], ['S-02', '储能 PCS', '8MW', '正常'], ['M-01', '气象站', '876W/m²', '正常'], ['M-02', '组件温度', '42℃', '正常'], ['P-02', '1# 箱变', '104MW', '正常']]),
        chart('bottom', 's8', '分时 PR', 'bar', [{ name: '%', data: [78, 81, 84, 86, 83, 80, 79] }], { categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'] }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '告警总览', [{ label: '今日告警', value: 18 }, { label: '一级', value: 1 }, { label: '未闭环', value: 4 }]),
        chart('left-middle', 's2', '告警趋势', 'line', [{ name: '起', data: [8, 12, 16, 11, 18, 14, 9] }], { categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'] }),
        table('left-bottom', 's3', '实时告警', ['时间', '设备', '类型', '状态'], [['10:12', '汇流箱 12', '通讯中断', '处置中'], ['09:48', 'F-05 风机', '偏航偏差', '处置中'], ['09:20', '1# 主变', '油温偏高', '已闭环'], ['08:56', '储能舱 3#', '电芯温差', '已闭环'], ['08:30', 'PCS 2#', '直流侧过压', '已闭环'], ['08:02', '逆变器 3#', '效率偏低', '已闭环']]),
        s('告警点位 · 四区与应急资源', sceneIds[3]),
        chart('right-top', 's5', '告警等级', 'pie', [{ name: '起', data: [{ name: '一级', value: 1 }, { name: '二级', value: 5 }, { name: '三级', value: 12 }] }]),
        statCard('s6', '处置效率', [{ label: '平均响应', value: '2.8min' }, { label: '平均处置', value: '11min' }, { label: '闭环率', value: '91%' }]),
        table('right-bottom', 's7', '处置记录', ['时间', '动作', '处置人', '状态'], [['10:12', '重启通讯模块', '王强', '进行中'], ['09:48', '偏航复位', '李伟', '进行中'], ['09:20', '投入备用冷却', '赵敏', '完成'], ['08:56', '限功率运行', '周涛', '完成'], ['08:30', 'PCS 重启', '孙磊', '完成']]),
        chart('bottom', 's8', '分时告警', 'bar', [{ name: '起', data: [2, 3, 2, 4, 2, 1, 2] }], { categories: ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'] }),
      ]),
    ];
  }

  if (key === 'power-factory') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '机组运行', [{ label: '在运机组', value: '6 台' }, { label: '总负荷', value: '2,860MW' }, { label: '负荷率', value: '95.3%' }]),
        chart('left-middle', 's2', '全厂负荷曲线', 'line', [{ name: '总负荷', data: [2600, 2700, 2780, 2860, 2820, 2900, 2860] }]),
        table('left-bottom', 's3', '机组运行状态', ['机组', '容量', '负荷', '状态'], [['1# 机组', '300MW', '286MW', '正常'], ['2# 机组', '300MW', '292MW', '正常'], ['3# 机组', '600MW', '572MW', '正常'], ['4# 机组', '600MW', '568MW', '正常'], ['5# 机组', '600MW', '586MW', '正常'], ['6# 机组', '600MW', '556MW', '正常']]),
        s('汽水流程 · 1# 机组', sceneIds[0]),
        chart('right-top', 's5', '机组出力构成', 'pie', [{ name: 'MW', data: [{ name: '1# 机组', value: 286 }, { name: '2# 机组', value: 292 }, { name: '3# 机组', value: 572 }, { name: '4# 机组', value: 568 }, { name: '5# 机组', value: 586 }, { name: '6# 机组', value: 556 }] }]),
        statCard('s6', '能耗指标', [{ label: '供电煤耗', value: '292g/kWh' }, { label: '厂用电率', value: '5.8%' }, { label: '发电水耗', value: '2.1kg/kWh' }]),
        table('right-middle', 's7', '主要辅机', ['辅机', '电流', '振动', '状态'], [['1# 给水泵', '486A', '2.6mm/s', '正常'], ['1# 送风机', '318A', '3.1mm/s', '正常'], ['1# 引风机', '642A', '7.8mm/s', '告警'], ['1# 磨煤机', '96A', '2.2mm/s', '正常'], ['2# 循环水泵', '284A', '3.4mm/s', '正常']]),
        chart('bottom', 's8', '分时发电量', 'bar', [{ name: 'MWh', data: [420, 450, 438, 470, 460, 485, 472] }]),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '潮流监视', [{ label: '全厂出力', value: '2,860MW' }, { label: '220kV 送出', value: '2,860MW' }, { label: '功率因数', value: '0.98' }]),
        chart('left-middle', 's2', '220kV 出线潮流', 'line', [{ name: '京西 I/II', data: [1420, 1440, 1430, 1450, 1430, 1440, 1430] }, { name: '津南 I/II', data: [1400, 1410, 1420, 1430, 1410, 1430, 1420] }]),
        table('left-bottom', 's3', '主变运行', ['主变', '容量', '负载', '油温', '状态'], [['1# 主变', '240MVA', '78%', '62℃', '正常'], ['2# 主变', '240MVA', '76%', '60℃', '正常'], ['启备变', '40MVA', '—', '48℃', '热备'], ['厂用变', '25MVA', '64%', '56℃', '正常'], ['站用变', '8MVA', '42%', '58℃', '正常']]),
        s('220kV 主接线 · 潮流方向', sceneIds[1]),
        chart('right-top', 's5', '送出潮流构成', 'pie', [{ name: 'MW', data: [{ name: '京西 I 回', value: 720 }, { name: '京西 II 回', value: 710 }, { name: '津南 I 回', value: 700 }, { name: '津南 II 回', value: 730 }] }]),
        statCard('s6', '电压质量', [{ label: '220kV 母线', value: '228.6kV' }, { label: '110kV 母线', value: '115.2kV' }, { label: '合格率', value: '100%' }]),
        table('right-middle', 's7', '断路器状态', ['开关', '位置', '电流', '状态'], [['2012 母联', '合位', '—', '正常'], ['2201 京西 I', '合位', '712A', '正常'], ['2202 京西 II', '合位', '706A', '正常'], ['2203 津南 I', '合位', '698A', '正常'], ['1101 厂用', '合位', '386A', '正常']]),
        chart('bottom', 's8', '分时送出电量', 'bar', [{ name: 'MWh', data: [1980, 2020, 1990, 2060, 2040, 2080, 2010] }]),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '能耗总览', [{ label: '供电煤耗', value: '292g/kWh' }, { label: '厂用电率', value: '5.8%' }, { label: '发电水耗', value: '2.1kg/kWh' }]),
        chart('left-middle', 's2', '供电煤耗趋势', 'line', [{ name: 'g/kWh', data: [296, 294, 293, 292, 291, 292, 292] }]),
        table('left-bottom', 's3', '厂用电分项', ['分项', '占比', '同比'], [['给水泵', '1.6%', '+0.1'], ['磨煤机', '1.2%', '—'], ['一次风机', '0.9%', '+0.1'], ['循环水泵', '0.8%', '—'], ['照明办公', '0.7%', '—'], ['输煤除灰', '0.6%', '-0.1']]),
        s('能源计量拓扑 · 燃料 / 厂用电', sceneIds[2]),
        chart('right-top', 's5', '能耗构成', 'pie', [{ name: '折标煤 t/d', data: [{ name: '燃煤', value: 19240 }, { name: '厂用电', value: 620 }, { name: '燃油', value: 96 }, { name: '水耗', value: 87 }] }]),
        statCard('s6', '行业对标', [{ label: '同类先进', value: '285g/kWh' }, { label: '本厂', value: '292g/kWh' }, { label: '差距', value: '+7g' }]),
        table('right-middle', 's7', '计量表计', ['表号', '位置', '读数', '状态'], [['P-01', '关口表', '2,860MW', '正常'], ['G-01', '发电机出口', '2,884MW', '正常'], ['F-01', '入炉煤', '12,600t/d', '正常'], ['W-01', '工业水', '2.1kg/kWh', '正常']]),
        chart('bottom', 's8', '分时厂用电率', 'bar', [{ name: '%', data: [5.6, 5.8, 5.9, 5.8, 5.7, 5.9, 5.8] }]),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '告警总览', [{ label: '今日告警', value: 26 }, { label: '一级', value: 2 }, { label: '未闭环', value: 3 }]),
        chart('left-middle', 's2', '告警趋势', 'line', [{ name: '起', data: [12, 18, 22, 16, 26, 20, 14] }]),
        table('left-bottom', 's3', '实时告警', ['时间', '设备', '类型', '状态'], [['10:12', '1# 引风机', '振动超限', '处置中'], ['09:48', '发电机 G1', '轴瓦振动', '处置中'], ['09:20', '1# 主变', '油温偏高', '已闭环'], ['08:56', '2# 凝汽器', '真空下降', '已闭环'], ['08:30', '空压机 1#', '压力低', '已闭环'], ['08:02', '220kV 母差', '保护告警', '已闭环']]),
        s('告警点位 · 四区与应急资源', sceneIds[3]),
        chart('right-top', 's5', '告警等级', 'pie', [{ name: '起', data: [{ name: '一级', value: 2 }, { name: '二级', value: 8 }, { name: '三级', value: 16 }] }]),
        statCard('s6', '处置效率', [{ label: '平均响应', value: '3.2min' }, { label: '平均处置', value: '12min' }, { label: '闭环率', value: '88%' }]),
        table('right-middle', 's7', '处置记录', ['时间', '动作', '处置人', '状态'], [['10:12', '降负荷 20MW', '王强', '进行中'], ['09:48', '切换备用泵', '李伟', '进行中'], ['09:20', '投入冷却风扇', '赵敏', '完成'], ['08:56', '清洗滤网', '周涛', '完成'], ['08:30', '启备机', '孙磊', '完成']]),
        chart('bottom', 's8', '分时告警', 'bar', [{ name: '起', data: [3, 5, 4, 6, 3, 2, 3] }]),
      ]),
    ];
  }

  if (key === 'gas') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    const cats = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '压力级制', [{ label: '次高压 A', value: '0.78MPa' }, { label: '中压 A', value: '0.38MPa' }, { label: '中压 B', value: '0.19MPa' }]),
        chart('left-middle', 's2', '中压 A 压力趋势', 'line', [{ name: '城东', data: [0.37, 0.38, 0.39, 0.38, 0.37, 0.38, 0.38] }, { name: '城西', data: [0.35, 0.36, 0.37, 0.36, 0.35, 0.35, 0.36] }], { categories: cats, axisMin: 0.3 }),
        table('left-bottom', 's3', '调压站出口压力', ['调压站', '进口', '出口', '户数', '状态'], [['城东', '0.38', '0.21', '8,642', '偏低'], ['城西', '0.36', '0.24', '6,318', '正常'], ['高新', '0.37', '0.26', '5,286', '正常'], ['城南', '0.35', '0.25', '7,104', '正常'], ['工业', '0.42', '0.32', '186', '正常'], ['老城', '0.33', '0.23', '4,928', '正常']]),
        s('压力级制与调压站分布', sceneIds[0]),
        chart('right-top', 's5', '管网里程构成', 'pie', [{ name: 'km', data: [{ name: '中压环网', value: 328 }, { name: '干管', value: 152 }, { name: '支线', value: 208 }] }]),
        statCard('s6', '运行质量', [{ label: '压力合格率', value: '99.4%' }, { label: '漏损率', value: '1.2%' }, { label: '远控率', value: '89%' }]),
        table('right-middle', 's7', '阀室状态', ['阀室', '阀位', '通信', '状态'], [['V-01', '全开', '光纤', '正常'], ['V-02', '全开', '光纤', '正常'], ['V-03', '全开', '4G', '正常'], ['V-04', '半开', '4G', '关注'], ['V-05', '全开', '光纤', '正常'], ['V-06', '全开', '4G', '正常']]),
        chart('bottom', 's8', '分时供气量', 'bar', [{ name: '万 m³/h', data: [6.2, 8.4, 9.6, 11.2, 12.6, 10.8, 9.4] }], { categories: cats }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '场站总览', [{ label: '门站', value: '2 座' }, { label: '储配站', value: '1 座' }, { label: '进站压力', value: '1.62MPa' }]),
        chart('left-middle', 's2', '进出站压力趋势', 'line', [{ name: '进站（MPa）', data: [1.58, 1.6, 1.62, 1.6, 1.58, 1.61, 1.62] }, { name: '出站（MPa）', data: [0.39, 0.4, 0.4, 0.39, 0.4, 0.4, 0.4] }], { categories: cats }),
        table('left-bottom', 's3', '工艺设备状态', ['设备', '参数', '数值', '状态'], [['计量撬 2 路', '工况流量', '12,600 m³/h', '正常'], ['调压撬 A', '出口压力', '0.40 MPa', '正常'], ['调压撬 B', '出口压力', '0.39 MPa', '备用'], ['加臭装置', '加臭量', '18 mg/m³', '正常'], ['LNG 罐 1#', '液位', '82.4 %', '正常'], ['LNG 罐 2#', '液位', '76.8 %', '正常']]),
        s('门站工艺流程 · 过滤 / 计量 / 调压 / 加臭', sceneIds[1]),
        chart('right-top', 's5', '场站构成', 'pie', [{ name: '座', data: [{ name: '调压站', value: 46 }, { name: '门站', value: 2 }, { name: '储配站', value: 1 }] }], { labelMin: 3 }),
        statCard('s6', '安防资源', [{ label: '视频通道', value: '128 路' }, { label: '周界防区', value: 12 }, { label: '气体探测', value: '148 点' }]),
        table('right-middle', 's7', '视频通道', ['通道', '位置', 'AI 事件', '状态'], [['CH-01', '门站进站', '0 起', '在线'], ['CH-05', '计量撬', '0 起', '在线'], ['CH-08', 'LNG 罐区', '1 起', '在线'], ['CH-11', '放散塔', '0 起', '在线'], ['CH-15', '东侧周界', '0 起', '在线'], ['CH-18', '西侧周界', '0 起', '离线']]),
        chart('bottom', 's8', '分时进气量', 'bar', [{ name: '万 m³/h', data: [5.8, 7.6, 9.2, 10.4, 11.6, 10.2, 8.8] }], { categories: cats }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '作业总览', [{ label: '今日作业', value: '12 项' }, { label: '一级监护', value: '3 项' }, { label: '旁站人员', value: '8 人' }]),
        chart('left-middle', 's2', '近 7 日作业量', 'line', [{ name: '项', data: [8, 9, 11, 10, 12, 9, 12] }], { categories: ['12-02', '12-03', '12-04', '12-05', '12-06', '12-07', '12-08'] }),
        table('left-bottom', 's3', '今日作业计划', ['作业票', '施工方', '内容', '等级', '进度'], [['JP-0871', '中铁十四局', '地铁穿越', '一级', '45%'], ['JP-0864', '市政三公司', '道路开挖', '一级', '60%'], ['JP-0879', '华燃安装', '立管改造', '二级', '30%'], ['JP-0882', '城建集团', '顶管施工', '一级', '20%'], ['JP-0886', '华燃安装', '表具更换', '一般', '80%'], ['JP-0890', '市政三公司', '回填恢复', '一般', '待开始']]),
        s('第三方施工监护 · 作业面与管线路由', sceneIds[2]),
        chart('right-top', 's5', '作业类型', 'pie', [{ name: '项', data: [{ name: '穿越', value: 3 }, { name: '开挖', value: 4 }, { name: '立管', value: 3 }, { name: '抢修', value: 2 }] }]),
        statCard('s6', '监护资源', [{ label: '移动布控球', value: '6 台' }, { label: '待闭环整改', value: '3 张' }, { label: '无事故天数', value: 186 }]),
        table('right-middle', 's7', '数智员工 · 日报推送', ['时间', '对象', '渠道', '状态'], [['08:00', '值班长', '飞书', '已读'], ['08:00', '分管领导', '飞书', '已读'], ['08:00', '调度中心', '短信', '已读'], ['12:00', '值班长', '飞书', '已读'], ['18:00', '分管领导', '飞书', '待读'], ['18:00', '总经理', '短信', '待读']]),
        chart('bottom', 's8', '分时在监作业', 'bar', [{ name: '项', data: [4, 7, 9, 11, 12, 10, 8] }], { categories: cats }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '接警信息', [{ label: '事件', value: '中压泄漏' }, { label: '接警时间', value: '15:16' }, { label: '已处置', value: '72min' }]),
        chart('left-middle', 's2', '处置时长趋势', 'line', [{ name: '分钟', data: [96, 88, 80, 76, 72, 74, 72] }], { categories: ['12-02', '12-03', '12-04', '12-05', '12-06', '12-07', '12-08'], axisMin: 60 }),
        table('left-bottom', 's3', '应急资源', ['资源', '数量', '位置', '状态'], [['抢修队', '2 支 18 人', '城西基地', '已到场'], ['应急库房', '1 座', '高新路', '已启用'], ['消防中队', '1 个', '建设路', '待命'], ['抢修车', '4 辆', '现场', '作业中'], ['发电机', '2 台', '现场', '备用'], ['检测仪', '6 台', '现场', '在用']]),
        s('接警定位 · 影响范围 · 处置节点', sceneIds[3]),
        chart('right-top', 's5', '事件分级', 'pie', [{ name: '起', data: [{ name: '一级', value: 1 }, { name: '二级', value: 2 }, { name: '三级', value: 3 }] }]),
        statCard('s6', '数智员工播报', [{ label: '已推送', value: '7 人' }, { label: '已读', value: '5 人' }, { label: '回复', value: '2 条' }]),
        table('right-middle', 's7', '处置记录', ['时间', '动作', '处置人', '状态'], [['15:16', '接警并定位', '值班员', '完成'], ['15:24', '关阀降压', '张强', '完成'], ['15:41', '首次应急会', '李伟', '完成'], ['16:05', '疏散 34 人', '赵敏', '完成'], ['16:28', '现场控制', '周涛', '完成']]),
        chart('bottom', 's8', '分时告警', 'bar', [{ name: '起', data: [2, 3, 2, 4, 2, 1, 2] }], { categories: cats }),
      ]),
    ];
  }

  if (key === 'oil') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    const cats = ['06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00'];
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '生产指标', [{ label: '日产液', value: '5,420t' }, { label: '日产油', value: '1,860t' }, { label: '综合含水', value: '65.7%' }]),
        chart('left-middle', 's2', '单井产量趋势', 'line', [{ name: '老井（t/d）', data: [1420, 1456, 1488, 1502, 1476, 1462, 1450] }, { name: '新井（t/d）', data: [320, 352, 386, 402, 410, 416, 420] }], { categories: cats }),
        table('left-bottom', 's3', '单井日报', ['井号', '日产液', '日产油', '含水', '泵效', '状态'], [['W-102', '86t', '42.6t', '50.5%', '64%', '正常'], ['W-104', '72t', '26.4t', '63.3%', '58%', '正常'], ['W-203', '68t', '18.6t', '72.6%', '52%', '关注'], ['W-211', '54t', '11.2t', '79.3%', '46%', '高含水'], ['W-213', '—', '—', '—', '—', '躺井'], ['W-215', '76t', '34.8t', '54.2%', '61%', '正常']]),
        s('W-102 井场 · 抽油机 / 井口 / 计量间', sceneIds[0]),
        chart('right-top', 's5', '举升方式', 'pie', [{ name: '口', data: [{ name: '抽油机', value: 862 }, { name: '电泵', value: 278 }, { name: '螺杆泵', value: 128 }] }], { labelMin: 3 }),
        statCard('s6', '采油质量', [{ label: '检泵周期', value: '682d' }, { label: '平均泵效', value: '62.4%' }, { label: '躺井', value: '8 口' }]),
        table('right-middle', 's7', '作业井动态', ['井号', '作业类型', '施工队', '进度', '状态'], [['W-213', '检泵', '作业一队', '60%', '施工中'], ['W-118', '压裂', '压裂队', '35%', '施工中'], ['W-077', '堵水', '作业二队', '80%', '施工中'], ['W-045', '换管', '作业一队', '—', '待开工'], ['W-302', '补孔', '作业三队', '20%', '施工中']]),
        chart('bottom', 's8', '分时产油量', 'bar', [{ name: 't/h', data: [68, 74, 82, 86, 84, 78, 72] }], { categories: cats }),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '管网总览', [{ label: '转油站', value: '12 座' }, { label: '集输管线', value: '386km' }, { label: '外输量', value: '3.86万t/d' }]),
        chart('left-middle', 's2', '外输压力趋势', 'line', [{ name: '首站（MPa）', data: [1.58, 1.6, 1.62, 1.6, 1.58, 1.6, 1.62] }, { name: '末站（MPa）', data: [0.78, 0.8, 0.82, 0.8, 0.78, 0.8, 0.82] }], { categories: cats, axisMin: 0.4 }),
        table('left-bottom', 's3', '站间运行', ['站间', '起压', '终压', '温降', '状态'], [['1#→联合站', '1.62', '0.82', '6℃', '正常'], ['2#→联合站', '1.58', '0.78', '7℃', '正常'], ['联合站→首站', '0.82', '0.46', '4℃', '正常'], ['3#→2#', '1.46', '1.28', '5℃', '关注'], ['4#→联合站', '1.52', '0.74', '8℃', '正常']]),
        s('集输管网 · 转油站 / 阀组 / 外输', sceneIds[1]),
        chart('right-top', 's5', '集输方式', 'pie', [{ name: 'km', data: [{ name: '双管掺水', value: 186 }, { name: '单管环状', value: 142 }, { name: '拉油', value: 58 }] }]),
        statCard('s6', '管网健康', [{ label: '泄漏事件', value: '1 处' }, { label: '巡线到位率', value: '96.2%' }, { label: '阀室在线', value: '24/24' }]),
        table('right-middle', 's7', '阀组状态', ['阀组', '阀位', '压差', '状态'], [['V-01', '全开', '0.02MPa', '正常'], ['V-02', '全开', '0.03MPa', '正常'], ['V-03', '半开', '0.12MPa', '关注'], ['V-04', '全开', '0.02MPa', '正常'], ['V-05', '全开', '0.04MPa', '正常']]),
        chart('bottom', 's8', '分时外输量', 'bar', [{ name: '万 t', data: [142, 156, 168, 176, 182, 174, 162] }], { categories: cats }),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '处理总览', [{ label: '进站量', value: '3.2万t/d' }, { label: '外输量', value: '3.86万t/d' }, { label: '脱水合格率', value: '99.6%' }]),
        chart('left-middle', 's2', '加热炉出口温度', 'line', [{ name: '1# 炉（℃）', data: [84, 86, 88, 87, 86, 87, 86] }, { name: '2# 炉（℃）', data: [82, 84, 86, 85, 84, 85, 84] }], { categories: cats, axisMin: 70 }),
        table('left-bottom', 's3', '设备运行', ['设备', '参数', '数值', '状态'], [['三相分离器', '出口含水', '12.4%', '正常'], ['加热炉 1#', '出口温度', '86℃', '正常'], ['电脱', '电流', '68A', '正常'], ['外输泵 A', '出口压力', '1.62MPa', '运行'], ['外输泵 B', '出口压力', '—', '备用'], ['污水泵', '流量', '186m³/h', '正常']]),
        s('联合站 · 分离 / 加热 / 沉降 / 外输', sceneIds[2]),
        chart('right-top', 's5', '污水去向', 'pie', [{ name: 'm³/d', data: [{ name: '回注', value: 4680 }, { name: '达标外排', value: 1320 }] }], { labelMin: 3 }),
        statCard('s6', '能耗与药剂', [{ label: '吨油耗气', value: '12.6m³' }, { label: '破乳剂', value: '18g/t' }, { label: '罐位', value: '72%' }]),
        table('right-middle', 's7', '储罐液位', ['罐号', '介质', '液位', '状态'], [['T-101', '净化油', '72%', '正常'], ['T-102', '净化油', '68%', '正常'], ['T-103', '净化油', '76%', '正常'], ['T-104', '净化油', '64%', '检修'], ['W-01', '污水', '82%', '高液位']]),
        chart('bottom', 's8', '分时处理量', 'bar', [{ name: 't/h', data: [128, 132, 136, 140, 138, 134, 130] }], { categories: cats }),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '事件信息', [{ label: '事件', value: '管线穿孔' }, { label: '接警', value: '15:16' }, { label: '已控制', value: '15:58' }]),
        chart('left-middle', 's2', '处置时长趋势', 'line', [{ name: '分钟', data: [72, 66, 58, 52, 46, 44, 42] }], { categories: ['12-02', '12-03', '12-04', '12-05', '12-06', '12-07', '12-08'], axisMin: 30 }),
        table('left-bottom', 's3', '应急资源', ['资源', '数量', '位置', '状态'], [['抢修队', '2 支 16 人', '采油一队', '已到场'], ['消防车', '2 辆', '现场', '作业中'], ['应急物资库', '1 座', '联合站', '已启用'], ['封堵设备', '4 套', '现场', '在用'], ['监测车', '1 辆', '下风向', '监测中'], ['医疗点', '1 个', '集结点', '待命']]),
        s('泄漏处置 · 警戒圈 / 消防 / 疏散', sceneIds[3]),
        chart('right-top', 's5', '事件类型', 'pie', [{ name: '起', data: [{ name: '管线穿孔', value: 4 }, { name: '井口刺漏', value: 3 }, { name: '储罐冒顶', value: 1 }, { name: '其他', value: 2 }] }]),
        statCard('s6', '处置结果', [{ label: '疏散', value: '34 人' }, { label: '关阀', value: '3 座' }, { label: '伤亡', value: '0' }]),
        table('right-middle', 's7', '处置节点', ['时间', '动作', '处置人', '状态'], [['15:16', '接警并定位', '值班员', '完成'], ['15:24', '关阀截断', '张强', '完成'], ['15:36', '警戒 100m', '李伟', '完成'], ['15:44', '疏散 34 人', '赵敏', '完成'], ['15:58', '现场控制', '周涛', '完成']]),
        chart('bottom', 's8', '分时告警', 'bar', [{ name: '起', data: [2, 3, 1, 4, 2, 1, 2] }], { categories: cats }),
      ]),
    ];
  }

  if (key === 'chemical') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '装置运行', [{ label: '在产装置', value: '12 套' }, { label: '总负荷', value: '86%' }, { label: '平稳率', value: '98.6%' }]),
        chart('left-middle', 's2', '装置负荷趋势', 'line', [{ name: '常减压', data: [88, 90, 92, 91, 92, 93, 92] }, { name: '乙烯', data: [74, 76, 78, 77, 78, 79, 78] }]),
        table('left-bottom', 's3', '装置运行状态', ['装置', '负荷', '进料', '状态'], [['常减压', '92%', '1,860 t/d', '正常'], ['催化裂化', '85%', '1,240 t/d', '正常'], ['乙烯裂解', '78%', '620 t/d', '正常'], ['芳烃联合', '90%', '480 t/d', '关注']]),
        s('三套装置 · 加热炉与机泵', sceneIds[0]),
        chart('right-top', 's5', '产品结构', 'pie', [{ name: '产量', data: [{ name: '汽油', value: 34 }, { name: '柴油', value: 28 }, { name: '乙烯', value: 22 }, { name: '芳烃', value: 16 }] }]),
        statCard('s6', '公用工程', [{ label: '蒸汽', value: '1.2MPa' }, { label: '循环水', value: '32℃' }, { label: '电负荷', value: '86MW' }]),
        table('right-middle', 's7', '加热炉', ['炉号', '出口温度', '热效率', '状态'], [['F-101', '365℃', '91.2%', '正常'], ['F-102', '368℃', '90.4%', '正常'], ['F-201', '352℃', '88.6%', '关注'], ['F-202', '358℃', '90.8%', '正常']]),
        chart('bottom', 's8', '分时加工量', 'bar', [{ name: 't/h', data: [168, 172, 176, 180, 182, 178, 174] }]),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '罐区监控', [{ label: '储罐', value: '46 座' }, { label: '总库容', value: '18.6万m³' }, { label: '高液位', value: '2 座' }]),
        chart('left-middle', 's2', '罐区总液位趋势', 'line', [{ name: '液位%', data: [68, 70, 72, 74, 76, 78, 76] }]),
        table('left-bottom', 's3', '储罐液位', ['罐号', '介质', '液位', '状态'], [['T-101', '汽油', '72%', '正常'], ['T-105', '甲醇', '88%', '高液位'], ['S-01', '液氨', '64%', '泄漏报警'], ['T-402', '丙酮', '63%', '检修']]),
        s('罐区液位 · 防火堤与装卸', sceneIds[1]),
        chart('right-top', 's5', '介质构成', 'pie', [{ name: '库容', data: [{ name: '汽油', value: 32 }, { name: '柴油', value: 26 }, { name: '甲醇', value: 22 }, { name: '液氨', value: 20 }] }]),
        statCard('s6', '罐区安全', [{ label: '氮封压力', value: '0.6kPa' }, { label: '可燃气体', value: '0 点' }, { label: '防火堤', value: '完好' }]),
        table('right-middle', 's7', '装卸鹤位', ['鹤位', '车辆', '介质', '状态'], [['1#', '京A·8F21', '汽油', '装车中'], ['2#', '冀B·3K76', '甲醇', '待装'], ['3#', '—', '—', '空闲'], ['4#', '京C·7Q09', '柴油', '装车中']]),
        chart('bottom', 's8', '分时外发量', 'bar', [{ name: 't', data: [280, 320, 360, 340, 380, 360, 300] }]),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '危化品管理', [{ label: '在库品种', value: '38' }, { label: '重大危险源', value: '3 处' }, { label: '超期', value: '0 项' }]),
        chart('left-middle', 's2', '出入库量趋势', 'line', [{ name: '入库', data: [86, 92, 78, 96, 88, 102, 94] }, { name: '出库', data: [92, 88, 96, 84, 90, 86, 98] }]),
        table('left-bottom', 's3', '危化品台账', ['品名', '类别', '库存', '状态'], [['液氨', '毒性', '86 t', '正常'], ['甲醇', '易燃', '420 t', '正常'], ['硫酸', '腐蚀', '160 t', '正常'], ['氯气', '毒性', '12 t', '关注']]),
        s('危化品分区 · 出入库与洗消', sceneIds[2]),
        chart('right-top', 's5', '类别构成', 'pie', [{ name: '库存', data: [{ name: '易燃液体', value: 46 }, { name: '毒性气体', value: 22 }, { name: '腐蚀品', value: 18 }, { name: '氧化剂', value: 14 }] }]),
        statCard('s6', '合规状态', [{ label: '双人双锁', value: '100%' }, { label: 'MSDS 齐全', value: '100%' }, { label: '资质待检', value: '2 车' }]),
        table('right-middle', 's7', '出入库单据', ['单号', '品名', '数量', '状态'], [['CK-2081', '甲醇', '32 t', '已放行'], ['RK-1142', '液氨', '18 t', '待检'], ['CK-2083', '硫酸', '24 t', '已放行'], ['RK-1145', '氯气', '6 t', '待检']]),
        chart('bottom', 's8', '分时出入库', 'bar', [{ name: '车次', data: [4, 3, 6, 5, 7, 4, 3] }]),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '报警处置', [{ label: '今日报警', value: 14 }, { label: '一级', value: 2 }, { label: '未闭环', value: 3 }]),
        chart('left-middle', 's2', '报警趋势', 'line', [{ name: '起', data: [6, 9, 12, 8, 14, 10, 7] }]),
        table('left-bottom', 's3', '实时报警', ['时间', '点位', '类型', '状态'], [['09:42', '乙烯压缩机组', 'GDS 一级', '处置中'], ['09:15', 'T-105 甲醇', '高液位', '已闭环'], ['08:50', '管廊 B-03', '温度', '已闭环'], ['08:12', '污水站', 'COD', '已闭环']]),
        s('报警点位 · 扩散与应急资源', sceneIds[3]),
        chart('right-top', 's5', '报警等级', 'pie', [{ name: '等级', data: [{ name: '一级', value: 2 }, { name: '二级', value: 5 }, { name: '三级', value: 7 }] }]),
        statCard('s6', '应急资源', [{ label: '消防车', value: '6 辆' }, { label: '泡沫储备', value: '42 t' }, { label: '应急池', value: '8,000m³' }]),
        table('right-middle', 's7', '处置记录', ['时间', '动作', '处置人', '状态'], [['09:42', '联锁切泵', '王强', '进行中'], ['09:15', '降量转罐', '李伟', '完成'], ['08:50', '管廊巡检', '赵敏', '完成'], ['08:12', '投加药剂', '周涛', '完成']]),
        chart('bottom', 's8', '分时报警', 'bar', [{ name: '起', data: [1, 2, 3, 1, 3, 2, 1] }]),
      ]),
    ];
  }

  if (key === 'natural-gas') {
    const s = (title: string, sceneId: string) => sceneRegion(title, sceneId);
    return [
      subPage('nav1', labels[0], [
        statCard('s1', '场站监控', [{ label: '储气能力', value: '4,200m³' }, { label: '外输流量', value: '42.6万m³/d' }, { label: '压缩机', value: '2/2 运行' }]),
        chart('left-middle', 's2', '外输流量', 'line', [{ name: '万m³/d', data: [38, 41, 43, 42, 45, 44, 42] }]),
        table('left-bottom', 's3', '设备状态', ['设备', '压力', '温度', '状态'], [['进站阀组', '6.80MPa', '18.2℃', '正常'], ['过滤分离器', '6.72MPa', '18.6℃', '正常'], ['计量橇', '6.70MPa', '19.0℃', '正常'], ['调压橇', '1.56MPa', '12.4℃', '关注']]),
        { id: 's4', zone: 'center', component: 'GisFactory3D', icon: 'mdi:cube-outline', title: '储配站三维 · 储罐 / 球罐 / 装车区', options: { industry: 'oilgas', tanks: 4, spheres: 2, cameraHeight: 150, autoRotate: false, title: '储配站三维 · 储罐 / 球罐 / 装车区' } },
        chart('right-top', 's5', '外输去向', 'pie', [{ name: '去向', data: [{ name: '城北', value: 14.2 }, { name: '城南', value: 11.6 }, { name: '工业园', value: 9.8 }, { name: '热电厂', value: 6.4 }] }]),
        statCard('s6', '气质与压力', [{ label: '出站压力', value: '1.56MPa' }, { label: '露点', value: '-58℃' }, { label: '热值', value: '36.2MJ' }]),
        table('right-middle', 's7', '压缩机运行', ['机组', '电流', '排温', '状态'], [['1#', '186A', '78℃', '正常'], ['2#', '182A', '81℃', '正常'], ['3#', '—', '—', '备用'], ['4#', '184A', '79℃', '正常']]),
        chart('bottom', 's8', '分时外输', 'bar', [{ name: '万m³', data: [1.6, 1.5, 1.8, 1.9, 2.0, 1.9, 1.7] }]),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '输气运行', [{ label: '进站压力', value: '6.80MPa' }, { label: '出站压力', value: '1.54MPa' }, { label: '处理能力', value: '60万m³/d' }]),
        chart('left-middle', 's2', '压力曲线', 'line', [{ name: '进站', data: [6.78, 6.8, 6.82, 6.79, 6.8, 6.81, 6.8] }, { name: '出站', data: [1.54, 1.55, 1.56, 1.55, 1.54, 1.55, 1.54] }]),
        table('left-bottom', 's3', '工艺节点', ['节点', '压力', '温度', '状态'], [['进站阀组', '6.80MPa', '18.2℃', '正常'], ['过滤分离', '6.72MPa', '18.6℃', '正常'], ['计量', '6.70MPa', '19.0℃', '正常'], ['调压', '1.56MPa', '12.4℃', '关注']]),
        s('站内工艺链 · 过滤 / 计量 / 调压 / 加臭', sceneIds[1]),
        chart('right-top', 's5', '分输构成', 'pie', [{ name: '构成', data: [{ name: '城市燃气', value: 26.4 }, { name: '工业直供', value: 9.8 }, { name: '热电厂', value: 4.2 }, { name: 'CNG', value: 2.2 }] }]),
        statCard('s6', '运行能效', [{ label: '自用气率', value: '0.8%' }, { label: '压缩电耗', value: '0.42kWh' }, { label: '加臭浓度', value: '18mg' }]),
        table('right-middle', 's7', '调压支路', ['支路', '设定值', '实际值', '状态'], [['1#', '1.60MPa', '1.56MPa', '正常'], ['2#', '1.60MPa', '1.58MPa', '正常'], ['3#', '0.40MPa', '0.44MPa', '关注'], ['4#', '0.40MPa', '0.41MPa', '正常']]),
        chart('bottom', 's8', '分时处理量', 'bar', [{ name: '万m³', data: [2.1, 2.0, 2.4, 2.6, 2.7, 2.5, 2.2] }]),
      ]),
      subPage('nav3', labels[2], [
        statCard('s1', '泄漏监测', [{ label: '今日报警', value: 6 }, { label: '未处置', value: 2 }, { label: '可燃气体', value: 1 }]),
        chart('left-middle', 's2', '报警趋势', 'line', [{ name: '报警', data: [4, 3, 6, 2, 5, 1, 3] }]),
        table('left-bottom', 's3', '报警列表', ['时间', '点位', '类型', '状态'], [['09:42', 'T-102', '可燃气体', '待处理'], ['09:05', '调压橇', '超压', '完成'], ['08:31', 'RV-07', '第三方', '进行中'], ['07:50', '压缩机房', '设备', '完成']]),
        s('风险点位 · 泄漏扩散与布控', sceneIds[2]),
        chart('right-top', 's5', '报警类型', 'pie', [{ name: '类型', data: [{ name: '泄漏', value: 2 }, { name: '超压', value: 1 }, { name: '第三方', value: 1 }, { name: '设备', value: 2 }] }]),
        statCard('s6', '处置效率', [{ label: '确认及时率', value: '93%' }, { label: '闭环率', value: '87%' }, { label: '平均处置', value: '14min' }]),
        table('right-middle', 's7', '处置记录', ['时间', '动作', '处置人', '状态'], [['09:42', '法兰紧固', '王强', '进行中'], ['09:05', '自动放散', '李伟', '完成'], ['08:31', '旁站布控', '赵敏', '进行中'], ['07:50', '切换备用', '周涛', '完成']]),
        chart('bottom', 's8', '分时报警', 'bar', [{ name: '起', data: [1, 0, 2, 1, 2, 0, 0] }]),
      ]),
      subPage('nav4', labels[3], [
        statCard('s1', '能效分析', [{ label: '供销差率', value: '1.8%' }, { label: '管损率', value: '0.6%' }, { label: '单位气耗', value: '0.42kWh' }]),
        chart('left-middle', 's2', '供销差趋势', 'line', [{ name: '差率%', data: [2.4, 2.2, 2.1, 1.9, 2.0, 1.8, 1.8] }]),
        table('left-bottom', 's3', '分区计量', ['分区', '售气', '占比', '状态'], [['居民A', '6.8万', '16.3%', '正常'], ['商业B', '9.4万', '22.5%', '正常'], ['工业C', '21.2万', '50.7%', '关注'], ['CNG', '4.4万', '10.5%', '正常']]),
        s('计量拓扑 · 供销差与管损', sceneIds[3]),
        chart('right-top', 's5', '能耗构成', 'pie', [{ name: '构成', data: [{ name: '压缩', value: 46 }, { name: '加热', value: 28 }, { name: '放散', value: 12 }, { name: '自用', value: 14 }] }]),
        statCard('s6', '计量质量', [{ label: '覆盖率', value: '96%' }, { label: '远传率', value: '100%' }, { label: '异常表计', value: 3 }]),
        table('right-middle', 's7', '计量异常', ['表计', '偏差', '原因', '状态'], [['C-3#', '-2.6%', '差压偏高', '核查中'], ['B-7#', '+1.2%', '温补偏差', '已校准'], ['A-9#', '0', '通信恢复', '正常'], ['D-1#', '+0.4%', '通信延时', '已恢复']]),
        chart('bottom', 's8', '月度管损', 'bar', [{ name: '%', data: [0.8, 0.7, 0.7, 0.6, 0.6, 0.6, 0.6] }]),
      ]),
    ];
  }

  return [
    subPage('nav1', labels[0], [
      statCard('s1', labels[0], [{ label: `${n1}总数`, value: 186 }, { label: '在线 / 正常', value: 172 }, { label: '异常', value: 14 }]),
      chart('left-middle', 's2', `${labels[0]}趋势`, 'line', [{ name: n1, data: D7 }]),
      table('left-bottom', 's3', `${n1}明细`, [n1, '位置', '状态'], [['A-01', '东区', '正常'], ['A-05', '东区', '告警'], ['B-12', '西区', '正常']]),
      sceneRegion(labels[0], sceneIds[0]),
      chart('right-top', 's5', `${n1}类型占比`, 'pie', [{ name: '类型', data: [{ name: '一类', value: 62 }, { name: '二类', value: 74 }, { name: '三类', value: 50 }] }]),
      statCard('s6', '关键指标', [{ label: '运行率', value: '92.5%' }, { label: `${n2}完好`, value: '96%' }, { label: '平均处置', value: '18min' }]),
      table('right-bottom', 's7', `${n2}状态`, [n2, '负荷', '状态'], [['01', '68%', '正常'], ['02', '86%', '重载'], ['03', '—', '检修']]),
      chart('bottom', 's8', '分时变化', 'bar', [{ name: '数量', data: D7B }]),
    ]),
    subPage('nav2', labels[1], [
      statCard('s1', labels[1], [{ label: `${n2}数量`, value: 96 }, { label: '投运', value: 88 }, { label: '停机', value: 8 }]),
      chart('left-middle', 's2', `${labels[1]}走势`, 'line', [{ name: n2, data: D7 }, { name: '计划', data: D7.map((v) => v - 4) }]),
      table('left-bottom', 's3', `${n2}清单`, [n2, '投运日期', '状态'], [['01#', '2023-06', '运行'], ['02#', '2024-03', '运行'], ['03#', '2021-11', '停机']]),
      sceneRegion(labels[1], sceneIds[1]),
      chart('right-top', 's5', `${n2}构成`, 'pie', [{ name: '构成', data: [{ name: '主用', value: 56 }, { name: '备用', value: 28 }, { name: '其他', value: 12 }] }]),
      statCard('s6', '运行质量', [{ label: '可利用率', value: '98.2%' }, { label: '故障率', value: '1.4%' }, { label: '响应时长', value: '22min' }]),
      table('right-bottom', 's7', `${n2}告警`, [n2, '告警', '等级'], [['01#', '温度偏高', '预警'], ['05#', '通信中断', '提示'], ['08#', '—', '正常']]),
      chart('bottom', 's8', `${n2}分时`, 'bar', [{ name: '数量', data: D7B }]),
    ]),
    subPage('nav3', labels[2], [
      statCard('s1', labels[2], [{ label: `${n3}今日`, value: 1280 }, { label: '完成', value: 1206 }, { label: '超时', value: 12 }]),
      chart('left-middle', 's2', `${labels[2]}趋势`, 'bar', [{ name: '今日', data: D7 }, { name: '昨日', data: D7.map((v) => v - 9) }]),
      table('left-bottom', 's3', `${n3}记录`, [n3, '计划', '实际'], [['T-01', '08:00', '07:56'], ['T-02', '10:30', '10:34'], ['T-03', '14:00', '14:02']]),
      sceneRegion(labels[2], sceneIds[2]),
      chart('right-top', 's5', `${n3}分布`, 'pie', [{ name: '分布', data: [{ name: '班次一', value: 42 }, { name: '班次二', value: 38 }, { name: '班次三', value: 24 }] }]),
      statCard('s6', '效率指标', [{ label: '准点率', value: '96.4%' }, { label: '平均耗时', value: '6.2min' }, { label: '环比', value: '+3.1%' }]),
      table('right-bottom', 's7', `${n3}异常`, [n3, '异常', '处理'], [['T-04', '延迟 8min', '已处理'], ['T-05', '缺料', '处理中'], ['T-06', '—', '—']]),
      chart('bottom', 's8', '分时完成量', 'bar', [{ name: '完成', data: D7B }]),
    ]),
    subPage('nav4', labels[3], [
      statCard('s1', labels[3], [{ label: '今日告警', value: 36 }, { label: '未处理', value: 5 }, { label: '平均处置', value: '15min' }]),
      chart('left-middle', 's2', '告警趋势', 'line', [{ name: '告警', data: D7B }]),
      table('left-bottom', 's3', '实时告警', [n4, '告警', '等级'], [['A-01', '超限', '紧急'], ['B-03', '波动', '预警'], ['C-07', '离线', '提示']]),
      sceneRegion(labels[3], sceneIds[3]),
      chart('right-top', 's5', '告警等级', 'pie', [{ name: '等级', data: [{ name: '紧急', value: 3 }, { name: '预警', value: 9 }, { name: '提示', value: 18 }, { name: '已恢复', value: 6 }] }]),
      statCard('s6', '处置效率', [{ label: '确认及时率', value: '93%' }, { label: '闭环率', value: '87%' }, { label: '重复告警', value: 4 }]),
      table('right-bottom', 's7', '处置记录', [n4, '处理人', '状态'], [['A-01', '张工', '处理中'], ['B-03', '李工', '已处理'], ['C-07', '王工', '已派单']]),
      chart('bottom', 's8', '分时告警', 'bar', [{ name: '条', data: [3, 5, 7, 4, 9, 6, 4] }]),
    ]),
  ];
}

/**
 * 每个行业的四页骨架（nav1..nav4）：
 *   M = 八区标准屏（左三 / 中场景 / 右三 / 底图）
 *   T = 三栏无底（去掉底部图，中区更高）
 *   B = 整页（全宽大表 + 趋势图，screen-bottom）
 *   D = 抽屉（左侧队列 + 右侧场景与柱图，screen-drawer）
 *   L = 左整列（左侧一张通高大表 + 中场景 + 右侧两块）
 * 手写页（airport / power-factory / port）不走这张表。
 */
type PagePattern = 'M' | 'T' | 'B' | 'D' | 'L';

const PAGE_PATTERN: Record<string, [PagePattern, PagePattern, PagePattern, PagePattern]> = {
  traffic: ['M', 'M', 'M', 'T'],
  water: ['M', 'M', 'M', 'T'],
  city: ['M', 'M', 'M', 'T'],
  agri: ['M', 'M', 'M', 'T'],
  gas: ['M', 'M', 'M', 'T'],
  'natural-gas': ['T', 'B', 'M', 'M'],
  forest: ['M', 'B', 'M', 'T'],
  'power-factory': ['M', 'M', 'M', 'T'],
  safety: ['D', 'M', 'B', 'T'],
  iot: ['M', 'B', 'T', 'D'],
  'power-energy': ['M', 'M', 'M', 'T'],
  // 校园 4 个子页全部手写（CAMPUS_PAGES 已是八区标准屏），不要走 B/T/D 改造
  campus: ['M', 'M', 'M', 'M'],
  park: ['M', 'B', 'M', 'T'],
  aerospace: ['T', 'B', 'M', 'D'],
  'smart-home': ['B', 'T', 'M', 'D'],
  chemical: ['M', 'B', 'M', 'T'],
  mine: ['M', 'M', 'M', 'T'],
  port: ['M', 'M', 'M', 'T'],
  airport: ['M', 'M', 'M', 'T'],
  rail: ['M', 'B', 'T', 'D'],
  env: ['B', 'M', 'D', 'T'],
  'new-energy': ['M', 'B', 'T', 'D'],
  oil: ['M', 'M', 'M', 'T'],
  corridor: ['M', 'B', 'D', 'T'],
};

function pickRegion(page: ReturnType<typeof subPage>, ids: string[], zone: string) {
  const r = page.regions.find((x) => x.id === ids[0]) ?? page.regions[0];
  return r ? { ...r, zone } : undefined;
}

function reshapeSubPages(key: string, subs: ReturnType<typeof subPage>[]): ReturnType<typeof subPage>[] {
  const pattern = PAGE_PATTERN[key];
  if (!pattern) return subs;
  const pick = (p: ReturnType<typeof subPage>, ids: string[], zone: string) =>
    pickRegion(p, ids, zone) as IndustryPageRegion | undefined;

  return subs.map((p, i) => {
    const pat = pattern[i] ?? 'M';
    if (pat === 'M') return p;
    if (pat === 'T') {
      // 三栏无底：保留左中右，去掉底部图，中区自动变高
      return { ...p, regions: p.regions.filter((r) => r.zone !== 'bottom') };
    }
    if (pat === 'B') {
      // 整页明细：不再砍成"一张表 + 一条曲线"（2 块撑满整屏会空得发假），
      // 改为保留三栏骨架、去掉右下重复表，形成 6 块：左 KPI+趋势+明细 / 中场景 / 右环图+指标 / 底柱图
      const keep = ['s1', 's2', 's3', 's4', 's5', 's7', 's8'];
      const regions = keep
        .map((id) => p.regions.find((r) => r.id === id))
        .filter((r): r is IndustryPageRegion => Boolean(r));
      return { ...p, layout: 'screen-main', regions };
    }
    if (pat === 'D') {
      // 抽屉 + 大屏：抽屉放逐条队列，主区仍保留左/中/右/底完整骨架（6 块）
      // 旧版只给"队列 + 场景 + 柱图"3 块，场景被撑到 600px 高、四周大片空白
      const keep: Array<[string, string]> = [
        ['s1', 'left'], ['s2', 'left'], ['s7', 'left'],
        ['s3', 'drawer'],
        ['s4', 'center'], ['s5', 'right'], ['s6', 'right'], ['s8', 'bottom'],
      ];
      const regions = keep
        .map(([id, zone]) => {
          const r = p.regions.find((x) => x.id === id);
          return r ? ({ ...r, zone } as IndustryPageRegion) : undefined;
        })
        .filter((r): r is IndustryPageRegion => Boolean(r));
      return { ...p, layout: 'screen-drawer-main', regions };
    }
    // L：左列通高大表 + 趋势，中场景，右列环图 + 指标 + 明细（6 块）
    const regions = [
      pick(p, ['s3'], 'left'), pick(p, ['s2'], 'left'),
      pick(p, ['s4'], 'center'),
      pick(p, ['s5'], 'right'), pick(p, ['s6'], 'right'), pick(p, ['s7'], 'right'),
    ].filter((r): r is IndustryPageRegion => Boolean(r));
    return { ...p, regions };
  });
}

/**
 * 列表样式归一（样式库 v1，见 docs §34）：
 * 按标题语义 + 列结构给 FreeTable 指定 variant，避免“什么都用同一张表”。
 */
function inferListVariant(r: IndustryPageRegion): string | undefined {
  if (r.component !== 'FreeTable') return undefined;
  const opts = (r.options ?? {}) as { columns?: Array<{ label?: string; prop?: string; type?: string }>; variant?: string };
  if (opts.variant) return opts.variant;
  const cols = opts.columns ?? [];
  const title = r.title ?? '';
  const labels = cols.map((c) => c.label ?? '').join(' ');

  // 只有 2 个字段：键值列表，不要表头
  if (cols.length <= 2) return 'kv';
  // 排名 / 进度要有可比数值，否则柱条无意义（列里全文本时降级为表）
  const rows = (opts as { data?: Array<Record<string, unknown>> }).data ?? [];
  const numOf = (row: Record<string, unknown>, c: { label?: string; prop?: string } | undefined) => {
    if (!c) return NaN;
    const raw = row[c.prop ?? c.label ?? ''];
    return Number(String(raw ?? '').replace(/[^0-9.\-]/g, ''));
  };
  const hasNum = cols.length >= 2 && rows.some((row) => Number.isFinite(numOf(row, cols[1])) && numOf(row, cols[1]) > 0);
  // 排名 / TOP
  if (/(TOP|top|排名|排行|榜单)/.test(title) && hasNum) return 'rank';
  // 目标达成 / 进度
  if ((/(达成|完成率|进度|计划完成|负荷率)/.test(title) || /(率|完成|达成)/.test(labels) && cols.length === 3) && hasNum) return 'progress';
  // 告警 / 预警 / 隐患 / 事件：一条一状态，用卡片
  if (/(告警|预警|报警|隐患|事件|故障|工单)/.test(title)) return 'card';
  // 三列短表在窄列里用键值更清爽
  return 'table';
}

function applyListVariants(): void {
  const apply = (regions?: IndustryPageRegion[]) => {
    for (const r of regions ?? []) {
      const v = inferListVariant(r);
      if (v) r.options = { ...(r.options ?? {}), variant: v };
    }
  };
  for (const t of INDUSTRY_TEMPLATES) {
    apply(t.home?.regions);
    for (const p of t.subPages ?? []) apply(p.regions);
  }
}

/**
 * 图表样式归一（样式库 v1，见 docs §34）：
 * 只做“同一份数据换形态”的安全映射，避免改坏数据结构。
 */
function inferChartType(r: IndustryPageRegion): string | undefined {
  if (r.component !== 'FreeChart') return undefined;
  const o = (r.options ?? {}) as { chartType?: string; series?: Array<{ data?: unknown[] }> };
  const title = r.title ?? '';
  const ct = o.chartType ?? 'bar';
  // 构成类：环形比实心饼更符合工业大屏（中间可留白/放总数）
  if (ct === 'pie') return 'ring';
  // 排行类竖柱改横条，长名称不挤在一起
  if (ct === 'bar' && /(TOP|top|排名|排行|榜单|最高|前\s*\d+)/.test(title)) return 'hbar';
  return undefined;
}

/**
 * 面板图标归一（自绘 HUD 图标集，见 docs §37）：
 * 按标题语义映射到 `hud:*`，前端 ScreenPage 用 HudIcon 渲染，离线可用、线宽统一。
 */
function inferIcon(title: string | undefined, fallback = 'chart'): string {
  const t = title ?? '';
  const rules: Array<[RegExp, string]> = [
    // 走势/变化类标题含实体词（如"人员趋势"），必须先判，否则会被实体词抢先
    [/(趋势|走势|变化|曲线|增长)/, 'trend'],
    // 效率类先于告警：'处置效率'应是时钟而不是告警
    [/(效率|时长|响应|平均|耗时|时效|计划)/, 'clock'],
    [/(告警|报警|预警|隐患|事件|故障|异常|处置|工单)/, 'alarm'],
    [/(人员|人数|在岗|班组|考勤|队伍)/, 'people'],
    // 形态类（构成/占比/分布/类型）先于实体词：'巷道构成'应是环形图而不是地图
    [/(构成|结构|占比|分布|分时|统计|类型)/, 'chart'],
    [/(设备|机组|泵|压缩机|风机|电机|仪表)/, 'device'],
    [/(阀|阀组|调压|计量|撬)/, 'valve'],
    [/(管道|管线|管廊|输送|输气|输油|水击)/, 'pipe'],
    [/(罐|储罐|库存|液位|储量)/, 'tank'],
    [/(能耗|用电|电量|能源|功率|发电|负荷)/, 'energy'],
    [/(质量|合格|缺陷|达标|完好)/, 'quality'],
    [/(产量|生产|采掘|开采|出煤|进尺|运量)/, 'factory'],
    [/(压力|压差|压降)/, 'gauge'],
    [/(温度|气温|水温|温升)/, 'temp'],
    [/(巡检|巡查|监控|视频|现场)/, 'eye'],
    [/(安全|风险|防护|隔离|消防)/, 'shield'],
    [/(地图|位置|区域|点位|采区|巷道|场站)/, 'map'],
  ];
  for (const [re, name] of rules) if (re.test(t)) return `hud:${name}`;
  return `hud:${fallback}`;
}

function applyRegionIcons(): void {
  const apply = (regions?: IndustryPageRegion[]) => {
    for (const r of regions ?? []) {
      if (r.zone === 'center') continue; // 中区不出标题栏，不需要图标
      r.icon = inferIcon(r.title);
    }
  };
  for (const t of INDUSTRY_TEMPLATES) {
    apply(t.home?.regions);
    for (const p of t.subPages ?? []) apply(p.regions);
  }
}

/**
 * 单值主卡：子页第一个指标区若有多项指标，改 layout=hero。
 * 主卡承担"大数字 + 光晕/刻度弧"，其余指标降为右侧小行；
 * 首页/横向 KPI 条保持 row，避免整屏都是巨型数字。
 */
function applyHeroCards(): void {
  for (const t of INDUSTRY_TEMPLATES) {
    for (const p of t.subPages ?? []) {
      const regions = p.regions ?? [];
      const sc = regions.find((r) => r.component === 'FreeStatCard');
      const o = sc?.options as { cards?: unknown[]; items?: unknown[] } | undefined;
      const cards = o?.cards ?? o?.items;
      if (!sc || !Array.isArray(cards) || cards.length < 2) continue;
      sc.options = { ...(sc.options ?? {}), layout: 'hero' };

      // 主卡迷你趋势线：只认同页真实序列，且序列名与主指标同义（互相包含、至少 2 字）
      const hero = cards[0] as { label?: string; spark?: number[] };
      // 去掉括号注释与"今日/总数/数量"这类通用词，只留指标本体（采区/巷道/告警/皮带…），
      // 否则"皮带今日"会被"今日"串到无关序列上
      const label = `${hero?.label ?? ''}`
        .replace(/[（(].*?[)）]/g, '')
        .replace(/(今日|当日|本月|累计|合计|总数|总量|数量|个数|次数|占比|构成|总)$/g, '');
      if (label.length < 2) continue;
      for (const r of regions) {
        if (r.component !== 'FreeChart') continue;
        const series = ((r.options ?? {}) as { series?: { name?: string; data?: unknown[] }[] }).series;
        const hit = (series ?? []).find((x) => {
          const n = `${x?.name ?? ''}`.replace(/[（(].*?[)）]/g, '').replace(/(今日|当日|本月|累计|合计|总数|总量|数量|个数|次数|占比|构成|总)$/g, '');
          if (n.length < 2) return false;
          return label === n || label.includes(n) || n.includes(label);
        });
        const nums = (hit?.data ?? []).filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
        if (nums.length >= 2) {
          hero.spark = nums.slice(-8);
          break;
        }
      }
    }
  }
}

function applyChartVariants(): void {
  const apply = (regions?: IndustryPageRegion[]) => {
    for (const r of regions ?? []) {
      const v = inferChartType(r);
      if (v) r.options = { ...(r.options ?? {}), chartType: v };
    }
  };
  for (const t of INDUSTRY_TEMPLATES) {
    apply(t.home?.regions);
    for (const p of t.subPages ?? []) apply(p.regions);
  }
}

function applySubPages(): void {
  for (const t of INDUSTRY_TEMPLATES) {
    const raw = SUB_PAGES[t.key] ?? buildSubPages(t.key, t.menu ?? []);
    if (!raw.length) continue;
    t.subPages = reshapeSubPages(t.key, raw);
  }
}

applySubPages();
applyCrossPages();
applyListVariants();
applyChartVariants();
applyRegionIcons();
applyHeroCards();

/* ============================================================
 * 智慧 HR（2026-12-25）
 *
 * 放在所有 apply* 之后 push，是刻意的：applySubPages 会用 buildSubPages()
 * 按菜单批量生成通用子页，applyChartVariants 还会按标题猜形态；
 * HR 的 5 个子页每个区域都绑了 /api/hr/page/<key> 和独立 dataPath，
 * 一旦被通用逻辑覆盖，取数就全串了（正中 18.4 那次"跟随模板"的坑）。
 * ============================================================ */
INDUSTRY_TEMPLATES.push(HR_TEMPLATE);
