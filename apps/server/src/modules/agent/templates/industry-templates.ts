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

export interface IndustryPageRegion {
  id: string;
  zone: string;
  component: string;
  /** 标题图标（iconify 名，如 mdi:traffic-light），渲染在标题栏左侧 */
  icon?: string;
  title: string;
  options?: Record<string, unknown>;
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
    description: '交通运行态势：路网流量、拥堵指数、重点车辆、交通事件、信号控制',
    theme: 'traffic-blue',
    layout: 'screen-main',
    ratio: '332',
    menu: [
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧交通综合管控平台',
    home: {
      title: '交通运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:traffic-light', title: '路网态势', options: { items: [{ label: '在途车辆', value: 8623 }, { label: '平均车速', value: '38km/h' }, { label: '拥堵路段', value: 12 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '车流量趋势', options: { chartType: 'line', series: [{ name: '断面流量', data: [420, 560, 780, 690, 820, 950, 880] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '拥堵路段TOP', options: { columns: [{ prop: 'road', label: '路段' }, { prop: 'index', label: '拥堵指数' }, { prop: 'level', label: '等级' }], data: [{ road: 'G6京藏高速', index: 8.6, level: '严重拥堵' }, { road: '三环主路', index: 7.2, level: '拥堵' }, { road: '机场高速', index: 6.4, level: '缓行' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'GisFactory3D', icon: 'mdi:map-marker-radius', title: '3D 公交路口', options: { industry: 'traffic', title: '3D 公交路口', autoRotate: true } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '交通事件', options: { chartType: 'pie', series: [{ name: '事件类型', data: [{ name: '事故', value: 6 }, { name: '拥堵', value: 14 }, { name: '施工', value: 4 }, { name: '管制', value: 3 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:traffic-light', title: '信号控制', options: { items: [{ label: '联网路口', value: 326 }, { label: '绿波路段', value: 18 }, { label: '自适应比例', value: '72%' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '重点车辆', options: { columns: [{ prop: 'plate', label: '车牌' }, { prop: 'type', label: '类型' }, { prop: 'status', label: '状态' }], data: [{ plate: '京A·12345', type: '公交', status: '正常运行' }, { plate: '京B·67890', type: '危化品', status: '监控中' }, { plate: '京C·24680', type: '渣土车', status: '告警' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时流量', options: { chartType: 'bar', series: [{ name: '车流量', data: [320, 410, 380, 520, 460, 590, 540] }] } },
      ],
    },
    notes: '地图突出路网/收费站/服务区；事件联动视频弹窗；配比可切 422 增强路网视角',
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
      title: '水务运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:water-pump', title: '供水态势', options: { items: [{ label: '日供水量', value: '86.4万m³' }, { label: '供水压力', value: '0.32MPa' }, { label: '管网漏损率', value: '8.2%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '供水趋势', options: { chartType: 'line', series: [{ name: '供水量', data: [72, 78, 85, 90, 86, 82, 88] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '泵站运行', options: { columns: [{ prop: 'name', label: '泵站' }, { prop: 'flow', label: '流量' }, { prop: 'status', label: '状态' }], data: [{ name: '一水厂泵站', flow: '12.4万m³', status: '正常' }, { name: '二水厂泵站', flow: '9.8万m³', status: '正常' }, { name: '加压泵站', flow: '6.2万m³', status: '告警' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'GisFactory3D', icon: 'mdi:water', title: '3D 水厂', options: { industry: 'water', title: '3D 水厂', autoRotate: true } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '水质达标', options: { chartType: 'pie', series: [{ name: '水质', data: [{ name: '达标', value: 94 }, { name: '预警', value: 5 }, { name: '超标', value: 1 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:water-pump', title: '监测点', options: { items: [{ label: '水质监测点', value: 186 }, { label: '压力监测点', value: 342 }, { label: '流量监测点', value: 218 }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '漏损预警', options: { columns: [{ prop: 'area', label: '分区' }, { prop: 'loss', label: '漏损率' }, { prop: 'level', label: '级别' }], data: [{ area: '东城分区', loss: '12.4%', level: '预警' }, { area: '西城分区', loss: '9.8%', level: '提示' }, { area: '高新分区', loss: '6.1%', level: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分区供水量', options: { chartType: 'bar', series: [{ name: '供水量', data: [320, 410, 380, 520, 460, 590, 540] }] } },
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
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '事件趋势', options: { chartType: 'line', series: [{ name: '受理事件', data: [320, 380, 350, 420, 390, 460, 430] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '网格事件', options: { columns: [{ prop: 'grid', label: '网格' }, { prop: 'event', label: '事件' }, { prop: 'status', label: '状态' }], data: [{ grid: 'A-03网格', event: '井盖破损', status: '处理中' }, { grid: 'B-07网格', event: '占道经营', status: '已办结' }, { grid: 'C-02网格', event: '路灯故障', status: '待派单' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'GisCity3D', icon: 'mdi:map-marker-radius', title: '3D 城市', options: { buildings: 56, traffic: 140, autoRotate: true, color: 0x39d6f6, title: '3D 城市' } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '事件类型', options: { chartType: 'pie', series: [{ name: '类型', data: [{ name: '市容环境', value: 42 }, { name: '公共设施', value: 26 }, { name: '交通秩序', value: 18 }, { name: '其他', value: 14 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:city', title: '公共服务', options: { items: [{ label: '政务服务', value: '98.2%' }, { label: '一网通办', value: 1560 }, { label: '热线办结率', value: '95.6%' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '重点场所', options: { columns: [{ prop: 'place', label: '场所' }, { prop: 'people', label: '实时人流' }, { prop: 'level', label: '密度' }], data: [{ place: '高铁站', people: 12480, level: '较高' }, { place: '商业中心', people: 8620, level: '正常' }, { place: '景区', people: 5230, level: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '区县事件量', options: { chartType: 'bar', series: [{ name: '事件数', data: [42, 38, 45, 40, 36, 44, 41] }] } },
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
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '环境监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧农业管控平台',
    home: {
      title: '农业运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:sprout', title: '农田态势', options: { items: [{ label: '种植面积', value: '12.6万亩' }, { label: '墒情适宜', value: '86%' }, { label: '大棚数量', value: 326 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '墒情趋势', options: { chartType: 'line', series: [{ name: '土壤湿度', data: [42, 45, 40, 38, 46, 52, 48] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '气象预警', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'warn', label: '预警' }, { prop: 'level', label: '级别' }], data: [{ area: '河东基地', warn: '大风', level: '黄色' }, { area: '河西基地', warn: '霜冻', level: '蓝色' }, { area: '大棚区', warn: '高温', level: '提示' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', icon: 'mdi:map-marker-radius', title: '农场 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '作物分布', options: { chartType: 'pie', series: [{ name: '作物', data: [{ name: '玉米', value: 42 }, { name: '小麦', value: 26 }, { name: '蔬菜', value: 18 }, { name: '水果', value: 14 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:sprout', title: '农机作业', options: { items: [{ label: '在线农机', value: 86 }, { label: '今日作业', value: '1.2万亩' }, { label: '故障待修', value: 3 }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '大棚环境', options: { columns: [{ prop: 'shed', label: '大棚' }, { prop: 'temp', label: '温度' }, { prop: 'status', label: '状态' }], data: [{ shed: '1#大棚', temp: '26.4℃', status: '正常' }, { shed: '2#大棚', temp: '31.2℃', status: '高温' }, { shed: '3#大棚', temp: '24.8℃', status: '正常' }], scroll: true, poll: 5000 } },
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
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧电厂管控平台',
    home: {
      title: '电厂运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:sprout', title: '机组态势', options: { items: [{ label: '当前负荷', value: '2860MW' }, { label: '负荷率', value: '82.4%' }, { label: '运行机组', value: 6 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '负荷曲线', options: { chartType: 'line', series: [{ name: '发电负荷', data: [2600, 2700, 2780, 2860, 2820, 2900, 2860] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '机组运行', options: { columns: [{ prop: 'unit', label: '机组' }, { prop: 'load', label: '负荷' }, { prop: 'status', label: '状态' }], data: [{ unit: '1# 机组', load: '286MW', status: '正常' }, { unit: '2# 机组', load: '292MW', status: '正常' }, { unit: '3# 机组', load: '288MW', status: '正常' }, { unit: '4# 机组', load: '572MW', status: '正常' }, { unit: '5# 机组', load: '586MW', status: '正常' }, { unit: '6# 机组', load: '—', status: '检修' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'GisFactory3D', icon: 'mdi:map-marker-radius', title: '3D 厂区', options: { title: '3D 厂区', autoRotate: true } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '能耗占比', options: { chartType: 'pie', series: [{ name: '能耗', data: [{ name: '燃煤', value: 62 }, { name: '燃气', value: 24 }, { name: '厂用电', value: 14 }] }] } },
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
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧燃气管控平台',
    home: {
      title: '燃气运行总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:gas-station', title: '供气态势', options: { items: [{ label: '日供气量', value: '286万m³' }, { label: '管网压力', value: '0.38MPa' }, { label: '调压站', value: 46 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '供气趋势', options: { chartType: 'line', series: [{ name: '供气量', data: [220, 245, 260, 280, 286, 275, 290] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '调压站状态', options: { columns: [{ prop: 'station', label: '调压站' }, { prop: 'pressure', label: '出口压力' }, { prop: 'status', label: '状态' }], data: [{ station: '城东调压站', pressure: '0.32MPa', status: '正常' }, { station: '城西调压站', pressure: '0.28MPa', status: '正常' }, { station: '高新调压站', pressure: '0.21MPa', status: '偏低' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'GisFactory3D', icon: 'mdi:map-marker-radius', title: '3D 燃气场站', options: { industry: 'oilgas', title: '3D 燃气场站', autoRotate: true } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '用气结构', options: { chartType: 'pie', series: [{ name: '用气', data: [{ name: '居民', value: 48 }, { name: '商业', value: 28 }, { name: '工业', value: 24 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:gas-station', title: '安全监测', options: { items: [{ label: '泄漏监测点', value: 1280 }, { label: '阴极保护', value: '98.6%' }, { label: '巡检完成率', value: '96.2%' }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '泄漏预警', options: { columns: [{ prop: 'point', label: '监测点' }, { prop: 'conc', label: '浓度' }, { prop: 'level', label: '级别' }], data: [{ point: 'P-102', conc: '12%LEL', level: '预警' }, { point: 'P-238', conc: '6%LEL', level: '提示' }, { point: 'P-056', conc: '2%LEL', level: '正常' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '分时用气', options: { chartType: 'bar', series: [{ name: '用气量', data: [320, 410, 380, 520, 460, 590, 540] }] } },
      ],
    },
    notes: '管网一张图：调压站/阀室/泄漏点；泄漏联动紧急处置弹窗',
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
      { key: 'home', label: '首页总览' },
      { key: 'run', label: '运行监视' },
      { key: 'video', label: '视频监视' },
      { key: 'diagnosis', label: '设备诊断' },
      { key: 'security', label: '综合安防' },
    ],
    projectName: '智慧石油生产管控平台',
    home: {
      title: '石油生产总览',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:oil', title: '生产态势', options: { items: [{ label: '日产原油', value: '3.86万吨' }, { label: '开井数', value: 1268 }, { label: '综合含水率', value: '68.4%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '产量趋势', options: { chartType: 'line', series: [{ name: '日产油量', data: [3.6, 3.7, 3.8, 3.9, 3.86, 3.8, 3.9] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '油井状态', options: { columns: [{ prop: 'well', label: '井号' }, { prop: 'yield', label: '日产' }, { prop: 'status', label: '状态' }], data: [{ well: 'W-102', yield: '42.6t', status: '正常' }, { well: 'W-238', yield: '38.2t', status: '正常' }, { well: 'W-056', yield: '—', status: '停机' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'GisFactory3D', icon: 'mdi:map-marker-radius', title: '3D 油气场站', options: { industry: 'oilgas', title: '3D 油气场站', autoRotate: true } },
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
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:school', title: '师生态势', options: { items: [{ label: '在校学生', value: '12860' }, { label: '在校教师', value: 986 }, { label: '今日出勤率', value: '98.2%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: '出入校趋势', options: { chartType: 'line', series: [{ name: '进出人次', data: [3200, 4800, 5200, 6800, 5600, 6200, 4800] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '教室使用', options: { columns: [{ prop: 'room', label: '教室' }, { prop: 'use', label: '使用率' }, { prop: 'status', label: '状态' }], data: [{ room: 'A-101', use: '86%', status: '使用中' }, { room: 'B-203', use: '—', status: '空闲' }, { room: 'C-305', use: '92%', status: '使用中' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', icon: 'mdi:map-marker-radius', title: '校园 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', icon: 'mdi:chart-donut', title: '能耗结构', options: { chartType: 'pie', series: [{ name: '能耗', data: [{ name: '照明', value: 32 }, { name: '空调', value: 38 }, { name: '教学设备', value: 18 }, { name: '其他', value: 12 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeStatCard', icon: 'mdi:school', title: '一卡通', options: { items: [{ label: '今日消费', value: '28.6万' }, { label: '食堂就餐', value: 8620 }, { label: '图书馆入馆', value: 3260 }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: '安防事件', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'event', label: '事件' }, { prop: 'level', label: '级别' }], data: [{ area: '北门', event: '尾随进入', level: '预警' }, { area: '实验楼', event: '门禁异常', level: '提示' }, { area: '操场', event: '滞留提醒', level: '提示' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', icon: 'mdi:chart-bar', title: '各楼栋能耗', options: { chartType: 'bar', series: [{ name: '能耗(kWh)', data: [4200, 3800, 4600, 5200, 4100, 5900, 5400] }] } },
      ],
    },
    notes: '校园一张图：教学楼/宿舍/食堂/操场；学生异常行为联动视频',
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
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', icon: 'mdi:gauge', title: s.kpi1[0]?.[0] ?? '运行指标', options: { items: s.kpi1.map(([label, value]) => ({ label, value })) } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', icon: 'mdi:chart-timeline-variant', title: s.trend.title, options: { chartType: 'line', series: [{ name: s.trend.name, data: s.trend.data }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', icon: 'mdi:table-large', title: s.table1.title, options: tableOf(s.table1) },
        { id: 'm4', zone: 'center', component: 'GisFactory3D', icon: 'mdi:map-marker-radius', title: s.mapTitle, options: { industry: s.key, title: s.mapTitle, autoRotate: true } },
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
    industry: ['矿山', 'mine', '煤矿'],
    description: '井下人员定位、瓦斯与通风监测、采掘面产量、提升运输、皮带保护',
    projectName: '智慧矿山安全生产平台', title: '矿山生产运行总览',
    notes: '井下人数/瓦斯/风速是最敏感三指标；地图用剖面示意，不做真实井下 3D',
    mapTitle: '矿区总览', kpi1: [['井下人数', 186], ['瓦斯浓度', '0.42%'], ['今日产量', '3.2万吨']],
    trend: { title: '出煤量趋势', name: '原煤产量', data: [280, 310, 295, 330, 350, 320, 340] },
    table1: { title: '采掘面状态', cols: [['face', '工作面'], ['progress', '进度'], ['status', '状态']], rows: [['1301', '18m', '正常'], ['2305', '12m', '过断层'], ['4302', '待验收', '停产']] },
    pie: { title: '设备状态占比', data: [{ name: '运行', value: 42 }, { name: '待机', value: 9 }, { name: '检修', value: 6 }, { name: '故障', value: 3 }] },
    kpi2: [['主通风机', '2/2 运行'], ['排水泵', '4/5 运行'], ['皮带保护', '全部投用']],
    table2: { title: '人员定位告警', cols: [['name', '姓名'], ['area', '区域'], ['status', '状态']], rows: [['张工', '1301 回风巷', '超时停留'], ['李工', '2305 运输巷', '正常'], ['王工', '井底车场', '越界']] },
    bar: { title: '班次产量', name: '产量(吨)', data: [1200, 980, 1340, 1150, 1260, 1080, 1400] },
  },
  {
    key: 'port', name: '智慧港口', theme: 'iot-cyan',
    industry: ['港口', 'port', '码头'],
    description: '泊位计划、岸桥场桥作业、堆场占用、集卡调度、船舶在港与吞吐',
    projectName: '智慧港口生产调度平台', title: '港口生产总览',
    notes: '地图用码头平面（泊位/堆场/闸口）；岸桥作业效率是核心 KPI',
    mapTitle: '码头平面 3D', kpi1: [['在泊船舶', 18], ['今日吞吐', '4.6万TEU'], ['堆场占用', '73%']],
    trend: { title: '集装箱吞吐趋势', name: '吞吐量', data: [3200, 3600, 3100, 4200, 4500, 3900, 4400] },
    table1: { title: '泊位作业计划', cols: [['berth', '泊位'], ['ship', '船舶'], ['status', '状态']], rows: [['B1', '中远希望', '装卸中'], ['B3', '长荣恒星', '待泊'], ['B5', '马士基', '离泊']] },
    pie: { title: '货种结构', data: [{ name: '集装箱', value: 62 }, { name: '散货', value: 21 }, { name: '件杂', value: 11 }, { name: '液体', value: 6 }] },
    kpi2: [['岸桥', '32/36 作业'], ['场桥', '48/52 作业'], ['集卡平均周转', '28min']],
    table2: { title: '集卡调度', cols: [['plate', '车牌'], ['task', '任务'], ['status', '状态']], rows: [['鲁A·8821', 'B3→堆场C', '在途'], ['鲁B·3302', '闸口→B1', '排队'], ['鲁C·9915', '堆场D→B5', '完成']] },
    bar: { title: '分时集疏港', name: '集疏港量', data: [820, 640, 560, 900, 1120, 980, 860] },
  },
  {
    key: 'airport', name: '智慧机场', theme: 'city-blue',
    industry: ['机场', 'airport', '民航'],
    description: '航班起降、延误分析、机位廊桥、旅客吞吐、行李分拣、安检流量',
    projectName: '智慧机场运行指挥平台', title: '机场运行总览',
    notes: '航班正常性是核心；延误原因用饼图；地图用航站楼+机坪示意',
    mapTitle: '航站楼机坪 3D', kpi1: [['今日航班', 486], ['放行正常率', '91%'], ['旅客吞吐', '6.8万']],
    trend: { title: '航班起降趋势', name: '架次', data: [42, 56, 68, 62, 74, 86, 78] },
    table1: { title: '延误航班', cols: [['flight', '航班'], ['delay', '延误'], ['reason', '原因']], rows: [['CA1234', '45min', '流量控制'], ['MU5678', '32min', '天气'], ['HU9012', '28min', '机务']] },
    pie: { title: '延误原因分布', data: [{ name: '流量控制', value: 9 }, { name: '天气', value: 6 }, { name: '机务', value: 4 }, { name: '旅客', value: 2 }] },
    kpi2: [['廊桥占用', '38/42'], ['远机位', '16'], ['行李分拣线', '6/6 运行']],
    table2: { title: '行李分拣告警', cols: [['line', '分拣线'], ['code', '告警'], ['status', '状态']], rows: [['L1', '堵包', '已处理'], ['L3', '读码失败', '处理中'], ['L5', '正常', '—']] },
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
    menu: ['首页总览', '路网运行', '车辆管控', '事件处置', '视频巡检'],
    scene: 'keep',
  },
  water: {
    menu: ['首页总览', '供水管网', '泵站运行', '水质监测', '巡检工单'],
    scene: 'keep',
  },
  city: {
    menu: ['城市总览', '运行监测', '事件处置', '视频巡查', '应急指挥'],
    scene: 'keep',
  },
  agri: {
    menu: ['农场总览', '环境监测', '灌溉控制', '农机作业', '产量分析'],
    scene: 'map',
  },
  'power-factory': {
    menu: ['电厂总览', '机组运行', '电网潮流', '能耗分析', '告警中心'],
    scene: 'power-plant',
    sceneTitle: '厂区总平面 · 机组 / 冷却塔 / 升压站',
  },
  gas: {
    menu: ['燃气总览', '管网运行', '场站监控', '泄漏监测', '巡检工单'],
    scene: 'keep',
  },
  oil: {
    menu: ['油田总览', '井站运行', '管线输送', '计量交接', '应急指挥'],
    scene: 'keep',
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
    scene: 'generic',
    sceneTitle: '校园平面',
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
    menu: ['矿山总览', '井下人员', '通风瓦斯', '采掘生产', '皮带运输'],
    scene: 'mine',
    sceneTitle: '矿区台阶采场',
  },
  port: {
    menu: ['港口总览', '泊位计划', '岸桥作业', '堆场管理', '集卡调度'],
    scene: 'port',
    sceneTitle: '码头生产平面',
  },
  airport: {
    menu: ['机场总览', '航班动态', '机位资源', '行李系统', '场面监视'],
    scene: 'airport',
    sceneTitle: '机场场面图',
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
    scene: 'energy',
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

const SUB_PAGES: Record<string, ReturnType<typeof subPage>[]> = {
  airport: AIRPORT_PAGES,
  port: PORT_PAGES,
};

/* ---------- 其余行业的二级页：统一骨架 + 行业名词，避免只有首页能看 ---------- */
/** 每个行业四个业务对象名词：[对象, 对象, 对象, 对象]，用于生成各页标题与列名 */
const INDUSTRY_NOUNS: Record<string, [string, string, string, string]> = {
  traffic: ['路段', '车辆', '事件', '巡检'],
  water: ['管网', '泵站', '水质测点', '工单'],
  city: ['网格', '事件', '视频点位', '应急资源'],
  agri: ['大棚', '灌溉设备', '农机', '地块'],
  gas: ['管线', '场站', '泄漏点', '巡检'],
  oil: ['井站', '管线', '计量点', '应急资源'],
  'natural-gas': ['管线', '场站', '阀室', '泄漏点'],
  forest: ['林班', '火险点位', '巡护员', '监测站'],
  'power-factory': ['机组', '出线', '计量点', '告警'],
  safety: ['风险单元', '隐患', '作业票', '演练'],
  iot: ['设备', '网关', '告警', '联动规则'],
  'power-energy': ['场站', '逆变器', '储能单元', '并网点'],
  campus: ['教室', '监控点', '能耗表', '后勤工单'],
  park: ['企业', '能耗表', '门禁', '招商项目'],
  aerospace: ['测控站', '载荷', '发射工位', '安全区'],
  'smart-home': ['房间', '设备', '场景', '安防点'],
  chemical: ['装置', '罐区', '危化品', '报警'],
  mine: ['采区', '巷道', '皮带', '人员'],
  port: ['泊位', '岸桥', '堆场', '集卡'],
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
  'new-energy': 'energy',
};

/** 同一行业不同页面必须换主视觉：总览看全景，能耗看馈线，安防看门禁与视频 */
const SUBPAGE_SCENES: Record<string, string[]> = {
  park: ['park-enterprise', 'park-energy', 'park-security', 'park-investment'],
  'natural-gas': ['gas-station', 'gas-overview', 'gas-safety', 'gas-efficiency'],
  chemical: ['chem-unit', 'chem-tank', 'chem-hazmat', 'chem-alarm'],
  forest: ['forest-fire', 'forest-patrol', 'forest-livestock', 'forest-ecology'],
  'power-factory': ['power-unit', 'power-grid', 'power-energy', 'power-alarm'],
  'power-energy': ['nre-array', 'nre-grid', 'nre-analysis', 'nre-alarm'],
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
        statCard('s1', '机组运行', [{ label: '在运机组', value: '6 台' }, { label: '总负荷', value: '2,860MW' }, { label: '负荷率', value: '82.4%' }]),
        chart('left-middle', 's2', '全厂负荷曲线', 'line', [{ name: '总负荷', data: [2600, 2700, 2780, 2860, 2820, 2900, 2860] }]),
        table('left-bottom', 's3', '机组运行状态', ['机组', '容量', '负荷', '状态'], [['1# 机组', '300MW', '286MW', '正常'], ['2# 机组', '300MW', '292MW', '正常'], ['3# 机组', '300MW', '288MW', '正常'], ['4# 机组', '600MW', '572MW', '正常'], ['5# 机组', '600MW', '586MW', '正常'], ['6# 机组', '600MW', '—', '检修']]),
        s('汽水流程 · 1# 机组', sceneIds[0]),
        chart('right-top', 's5', '机组出力构成', 'pie', [{ name: 'MW', data: [{ name: '1# 机组', value: 286 }, { name: '2# 机组', value: 292 }, { name: '3# 机组', value: 288 }, { name: '4# 机组', value: 572 }, { name: '5# 机组', value: 586 }] }]),
        statCard('s6', '能耗指标', [{ label: '供电煤耗', value: '292g/kWh' }, { label: '厂用电率', value: '5.8%' }, { label: '发电水耗', value: '2.1kg/kWh' }]),
        table('right-middle', 's7', '主要辅机', ['辅机', '电流', '振动', '状态'], [['1# 给水泵', '486A', '2.6mm/s', '正常'], ['1# 送风机', '318A', '3.1mm/s', '正常'], ['1# 引风机', '642A', '7.8mm/s', '告警'], ['1# 磨煤机', '96A', '2.2mm/s', '正常'], ['2# 循环水泵', '284A', '3.4mm/s', '正常']]),
        chart('bottom', 's8', '分时发电量', 'bar', [{ name: 'MWh', data: [420, 450, 438, 470, 460, 485, 472] }]),
      ]),
      subPage('nav2', labels[1], [
        statCard('s1', '潮流监视', [{ label: '全厂出力', value: '2,860MW' }, { label: '220kV 送出', value: '2,860MW' }, { label: '功率因数', value: '0.98' }]),
        chart('left-middle', 's2', '220kV 出线潮流', 'line', [{ name: '京西 I/II', data: [1420, 1440, 1430, 1450, 1430, 1440, 1430] }, { name: '津南 I/II', data: [1400, 1410, 1420, 1430, 1410, 1430, 1420] }]),
        table('left-bottom', 's3', '主变运行', ['主变', '容量', '负载', '油温', '状态'], [['1# 主变', '240MVA', '78%', '62℃', '正常'], ['2# 主变', '240MVA', '76%', '60℃', '正常'], ['启备变', '40MVA', '—', '48℃', '热备'], ['厂用变', '25MVA', '64%', '56℃', '正常']]),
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
        chart('right-top', 's5', '能耗构成', 'pie', [{ name: '占比', data: [{ name: '燃煤', value: 86 }, { name: '厂用电', value: 9 }, { name: '燃油', value: 2 }, { name: '水耗', value: 3 }] }]),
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
  traffic: ['M', 'B', 'T', 'D'],
  water: ['T', 'B', 'D', 'M'],
  city: ['B', 'D', 'M', 'T'],
  agri: ['M', 'L', 'B', 'D'],
  gas: ['M', 'B', 'L', 'D'],
  oil: ['B', 'M', 'D', 'T'],
  'natural-gas': ['T', 'B', 'M', 'M'],
  forest: ['M', 'B', 'M', 'T'],
  'power-factory': ['M', 'B', 'M', 'T'],
  safety: ['D', 'M', 'B', 'T'],
  iot: ['M', 'B', 'T', 'D'],
  'power-energy': ['M', 'M', 'M', 'T'],
  campus: ['B', 'M', 'T', 'D'],
  park: ['M', 'B', 'M', 'T'],
  aerospace: ['T', 'B', 'M', 'D'],
  'smart-home': ['B', 'T', 'M', 'D'],
  chemical: ['M', 'B', 'M', 'T'],
  mine: ['B', 'M', 'T', 'D'],
  rail: ['M', 'B', 'T', 'D'],
  env: ['B', 'M', 'D', 'T'],
  'new-energy': ['M', 'B', 'T', 'D'],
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
applyListVariants();
applyChartVariants();
applyRegionIcons();
applyHeroCards();
