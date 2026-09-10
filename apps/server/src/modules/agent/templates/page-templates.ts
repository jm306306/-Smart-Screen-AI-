/**
 * P1 · 行业模板一键生成 —— 高频页面模板骨架
 *
 * 覆盖 5 个高频菜单页面：首页总览 / 运行监视 / 视频监视 / 设备诊断 / 综合安防。
 * 模板只引用开源可用的通用渲染组件（FreeStatCard / FreeChart / FreeTable / FreeMap / FreeImage / FreeText），
 * 不依赖任何客户私有组件 —— 在任何环境都能渲染。
 *
 * 使用方式（agent 侧）：
 *  1) 命中 templateIntent（"按模板/标准版/一键生成 XX 页"）时，把对应模板 page 注入上下文；
 *  2) 要求 AI 按项目行业/主题微调（title/模块标题/部分 options），再调用 config_generate 落库；
 *  3) 落库后自动资产沉淀（组件/接口/页面回收到资产库），越用越聪明。
 */

export interface PageTemplate {
  /** 模板 key（home/run/video/diagnosis/security） */
  key: string;
  /** 对应头部菜单 key */
  menuKey: string;
  /** 模板标题（落库时可替换为项目名前缀，如"XX智慧管网首页总览"） */
  title: string;
  /** 一句话描述（用于 agent 匹配与资产检索） */
  description: string;
  /** 适用行业标签（用于资产检索与推荐） */
  industry: string[];
  /** 页面骨架（PageConfig 结构；id 落库时替换为唯一值） */
  page: {
    id: string;
    title: string;
    menuKey: string;
    layout: string;
    theme: string;
    regions: Array<Record<string, unknown>>;
  };
}

const mock = {
  rest: (path: string, poll?: number) => ({
    type: 'rest',
    url: `/api/mock${path}`,
    method: 'GET',
    ...(poll ? { poll } : {}),
  }),
  mqtt: (topic: string) => ({ type: 'mqtt', topic, qos: 0 }),
};

export const PAGE_TEMPLATES: PageTemplate[] = [
  {
    key: 'home',
    menuKey: 'home',
    title: '首页总览',
    description: '综合管控总览：关键指标、运行趋势、实时告警、地图总览',
    industry: ['通用', '管网', '交通', '水务', '能源'],
    page: {
      id: 'tpl-home',
      title: '首页总览',
      menuKey: 'home',
      layout: 'screen-main',
      theme: 'pipeline-blue',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', title: '关键指标', options: { items: [{ label: '在线设备', value: 1286 }, { label: '今日告警', value: 37 }, { label: '综合完好率', value: '98.6%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', title: '运行趋势', options: { chartType: 'line', series: [{ name: '运行负荷', data: [42, 55, 60, 58, 70, 82, 90] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', title: '最新告警', options: { columns: [{ prop: 'time', label: '时间' }, { prop: 'message', label: '内容' }, { prop: 'level', label: '级别' }], data: [{ time: '14:32:05', message: '1#压缩机排气温度偏高', level: '预警' }, { time: '14:28:41', message: '2#泵站流量波动', level: '提示' }, { time: '14:21:18', message: '3#阀室压力异常', level: '预警' }], scroll: true, poll: 5000 } },
        { id: 'm4', zone: 'center', component: 'FreeMap', title: '管网 GIS', options: { center: [116.39, 39.9], zoom: 7 } },
        { id: 'm5', zone: 'right-top', component: 'FreeStatCard', title: '态势指标', options: { items: [{ label: '管道里程', value: '1260km' }, { label: '场站数量', value: 38 }, { label: '在线率', value: '99.2%' }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeChart', title: '告警分布', options: { chartType: 'pie', series: [{ name: '告警类型', data: [{ name: '压力', value: 12 }, { name: '温度', value: 9 }, { name: '流量', value: 8 }, { name: '设备', value: 8 }] }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', title: '场站排行', options: { columns: [{ prop: 'name', label: '场站' }, { prop: 'value', label: '指标' }], data: [{ name: '呼和浩特站', value: 96.2 }, { name: '包头站', value: 94.8 }, { name: '张家口站', value: 93.5 }], scroll: true } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', title: '实时流量', options: { chartType: 'bar', series: [{ name: '小时流量', data: [320, 410, 380, 520, 460, 590, 540] }] } },
      ],
    },
  },
  {
    key: 'run',
    menuKey: 'run',
    title: '运行监视',
    description: '生产运行实时监视：运行状态、负荷曲线、动态列表、趋势告警',
    industry: ['通用', '管网', '能源', '水务'],
    page: {
      id: 'tpl-run',
      title: '运行监视',
      menuKey: 'run',
      layout: 'screen-main',
      theme: 'pipeline-blue',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', title: '运行状态', options: { items: [{ label: '运行机组', value: 12 }, { label: '待机', value: 3 }, { label: '故障', value: 1 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeChart', title: '负荷曲线', options: { chartType: 'line', series: [{ name: '1#线负荷', data: [60, 72, 68, 80, 88, 76, 92] }, { name: '2#线负荷', data: [45, 52, 60, 55, 66, 70, 64] }] } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', title: '动态信息', options: { columns: [{ prop: 'time', label: '时间' }, { prop: 'content', label: '动态' }], data: [{ time: '14:35', content: '4#泵站切换至备用泵' }, { time: '14:22', content: '2#阀室远程开启' }, { time: '14:05', content: '调度指令已确认' }], scroll: true } },
        { id: 'm4', zone: 'center', component: 'FreeMap', title: '运行 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', title: '告警趋势', options: { chartType: 'line', series: [{ name: '告警数', data: [8, 12, 6, 15, 9, 11, 7] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeChart', title: '能耗占比', options: { chartType: 'pie', series: [{ name: '能耗', data: [{ name: '电耗', value: 46 }, { name: '气耗', value: 34 }, { name: '水耗', value: 20 }] }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', title: '实时告警', options: { columns: [{ prop: 'device', label: '设备' }, { prop: 'level', label: '级别' }], data: [{ device: '1#压缩机', level: '预警' }, { device: '3#泵站', level: '提示' }, { device: '5#阀室', level: '预警' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', title: '分时产量', options: { chartType: 'bar', series: [{ name: '产量', data: [210, 260, 240, 300, 280, 330, 310] }] } },
      ],
    },
  },
  {
    key: 'video',
    menuKey: 'video',
    title: '视频监视',
    description: '视频监控总览：多路视频墙、重点区域、视频状态列表',
    industry: ['通用', '安防', '管网', '园区'],
    page: {
      id: 'tpl-video',
      title: '视频监视',
      menuKey: 'video',
      layout: 'screen-main',
      theme: 'pipeline-blue',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', title: '视频状态', options: { items: [{ label: '在线路数', value: 156 }, { label: '离线', value: 3 }, { label: '在线率', value: '98.1%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeTable', title: '重点区域', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'cams', label: '摄像机' }, { prop: 'status', label: '状态' }], data: [{ area: '输气站场', cams: 24, status: '正常' }, { area: '阀室', cams: 12, status: '正常' }, { area: '穿越段', cams: 8, status: '告警' }], scroll: true } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeTable', title: '离线列表', options: { columns: [{ prop: 'name', label: '摄像机' }, { prop: 'loc', label: '位置' }], data: [{ name: 'CAM-012', loc: '3#阀室' }, { name: 'CAM-045', loc: '2#泵站' }, { name: 'CAM-078', loc: '穿越段' }], scroll: true } },
        { id: 'm4', zone: 'center', component: 'FreeImage', title: '主画面', options: { src: '', placeholder: '主视频画面', fit: 'cover' } },
        { id: 'm5', zone: 'right-top', component: 'FreeImage', title: '画面一', options: { src: '', placeholder: '1#站场', fit: 'cover' } },
        { id: 'm6', zone: 'right-middle', component: 'FreeImage', title: '画面二', options: { src: '', placeholder: '2#站场', fit: 'cover' } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeChart', title: '巡检完成率', options: { chartType: 'pie', series: [{ name: '巡检', data: [{ name: '已完成', value: 86 }, { name: '待巡检', value: 14 }] }] } },
        { id: 'm8', zone: 'bottom', component: 'FreeTable', title: '事件记录', options: { columns: [{ prop: 'time', label: '时间' }, { prop: 'event', label: '事件' }], data: [{ time: '14:30', event: '2#泵站移动侦测触发' }, { time: '14:12', event: '穿越段区域闯入告警' }, { time: '13:58', event: '1#站场周界报警' }], scroll: true, poll: 5000 } },
      ],
    },
  },
  {
    key: 'diagnosis',
    menuKey: 'diagnosis',
    title: '设备诊断',
    description: '设备健康诊断：故障列表、故障排名、故障趋势、分类分级统计',
    industry: ['通用', '管网', '能源', '制造'],
    page: {
      id: 'tpl-diagnosis',
      title: '设备诊断',
      menuKey: 'diagnosis',
      layout: 'screen-main',
      theme: 'pipeline-blue',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', title: '设备概况', options: { items: [{ label: '设备总数', value: 328 }, { label: '故障设备', value: 7 }, { label: '健康率', value: '97.9%' }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeTable', title: '设备故障列表', options: { columns: [{ prop: 'device', label: '设备' }, { prop: 'fault', label: '故障' }, { prop: 'level', label: '级别' }], data: [{ device: '1#压缩机', fault: '排气温度偏高', level: '严重' }, { device: '2#泵', fault: '振动异常', level: '警告' }, { device: '3#阀', fault: '密封泄漏', level: '警告' }, { device: '4#泵', fault: '电流波动', level: '提示' }], scroll: true, poll: 5000 } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeChart', title: '故障趋势', options: { chartType: 'line', series: [{ name: '故障数', data: [12, 9, 15, 8, 11, 7, 6] }] } },
        { id: 'm4', zone: 'center', component: 'FreeMap', title: '设备 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', title: '故障排名', options: { chartType: 'bar', series: [{ name: '故障次数', data: [18, 14, 11, 9, 6] }], xAxis: { data: ['压缩机', '泵', '阀', '仪表', '其他'] } } },
        { id: 'm6', zone: 'right-middle', component: 'FreeChart', title: '故障分类', options: { chartType: 'pie', series: [{ name: '分类', data: [{ name: '机械', value: 38 }, { name: '电气', value: 27 }, { name: '仪表', value: 21 }, { name: '通信', value: 14 }] }] } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', title: '分级统计', options: { columns: [{ prop: 'level', label: '级别' }, { prop: 'count', label: '数量' }], data: [{ level: '严重', count: 2 }, { level: '警告', count: 3 }, { level: '提示', count: 2 }], scroll: true } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', title: '故障分布', options: { chartType: 'bar', series: [{ name: '故障数', data: [5, 8, 3, 6, 4] }], xAxis: { data: ['压缩机', '泵', '阀', '仪表', '通信'] } } },
      ],
    },
  },
  {
    key: 'security',
    menuKey: 'security',
    title: '综合安防',
    description: '综合安防管控：安防事件、门禁状态、周界告警、区域态势',
    industry: ['通用', '安防', '管网', '园区'],
    page: {
      id: 'tpl-security',
      title: '综合安防',
      menuKey: 'security',
      layout: 'screen-main',
      theme: 'pipeline-blue',
      regions: [
        { id: 'm1', zone: 'left-top', component: 'FreeStatCard', title: '安防态势', options: { items: [{ label: '今日事件', value: 23 }, { label: '处理中', value: 4 }, { label: '周界告警', value: 7 }] } },
        { id: 'm2', zone: 'left-middle', component: 'FreeTable', title: '门禁状态', options: { columns: [{ prop: 'gate', label: '门禁点' }, { prop: 'status', label: '状态' }], data: [{ gate: '1#站场大门', status: '正常' }, { gate: '2#泵站大门', status: '正常' }, { gate: '3#阀室', status: '异常' }], scroll: true } },
        { id: 'm3', zone: 'left-bottom', component: 'FreeChart', title: '事件趋势', options: { chartType: 'line', series: [{ name: '安防事件', data: [4, 6, 3, 8, 5, 7, 4] }] } },
        { id: 'm4', zone: 'center', component: 'FreeMap', title: '安防 GIS', options: { center: [111.6, 40.8], zoom: 8 } },
        { id: 'm5', zone: 'right-top', component: 'FreeChart', title: '事件类型', options: { chartType: 'pie', series: [{ name: '类型', data: [{ name: '闯入', value: 9 }, { name: '烟火', value: 5 }, { name: '移动侦测', value: 6 }, { name: '其他', value: 3 }] }] } },
        { id: 'm6', zone: 'right-middle', component: 'FreeTable', title: '区域风险', options: { columns: [{ prop: 'area', label: '区域' }, { prop: 'risk', label: '风险' }], data: [{ area: '穿越段', risk: '高' }, { area: '1#站场', risk: '中' }, { area: '2#泵站', risk: '低' }], scroll: true } },
        { id: 'm7', zone: 'right-bottom', component: 'FreeTable', title: '告警列表', options: { columns: [{ prop: 'time', label: '时间' }, { prop: 'event', label: '事件' }, { prop: 'level', label: '级别' }], data: [{ time: '14:31', event: '穿越段闯入', level: '严重' }, { time: '14:05', event: '1#站场烟火', level: '警告' }, { time: '13:40', event: '3#阀室门禁异常', level: '警告' }], scroll: true, poll: 5000 } },
        { id: 'm8', zone: 'bottom', component: 'FreeChart', title: '巡检打卡', options: { chartType: 'bar', series: [{ name: '完成数', data: [42, 38, 45, 40, 36, 44, 41] }], xAxis: { data: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'] } } },
      ],
    },
  },
];

/** 按菜单/标题/关键词匹配模板 */
export function matchTemplate(keyword: string): PageTemplate | undefined {
  const k = keyword.toLowerCase();
  return PAGE_TEMPLATES.find(
    (t) =>
      t.key === k ||
      t.menuKey === k ||
      t.title.includes(keyword) ||
      t.description.includes(keyword) ||
      t.industry.some((i) => keyword.includes(i)),
  );
}
