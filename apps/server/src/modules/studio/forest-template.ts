/**
 * 智慧林牧业 · 行业项目模板（6 页面）
 *
 * 这是"一键创建项目"的样板：项目清单（页面 + 每页模块 + 数据源地址）与
 * 页面配置（Scene 大屏 JSON）由同一份模板生成，后台按清单管理数据来源。
 * 模板不写死到某个客户：projectId 由创建时注入，数据接口统一走项目命名空间。
 */

type Column = {
  prop: string;
  label: string;
  width?: number;
  align?: 'left' | 'center' | 'right';
  type?: 'text' | 'tag' | 'progress';
  tagMap?: Record<string, { text?: string; color?: string }>;
};

type Kpi = { label: string; value: string | number; unit?: string; trend?: string; color?: string; decor?: string };
type MixItem = { name: string; value: number };
type AxisData = { categories: string[]; series: Array<{ name: string; data: number[] }> };
type Row = Record<string, string | number>;

export interface PageSeed {
  key: string;
  pageId: string;
  title: string;
  subtitle: string;
  menuKey: string;
  icon: string;
  kpi: Kpi[];
  mix: MixItem[];
  trend: AxisData;
  rank: AxisData;
  listColumns: Column[];
  list: Row[];
  detailColumns: Column[];
  detail: Row[];
}

const STATUS_TAG = {
  正常: { text: '正常', color: '#2BD9B0' },
  关注: { text: '关注', color: '#F5A623' },
  预警: { text: '预警', color: '#FFB020' },
  告警: { text: '告警', color: '#F0483E' },
  离线: { text: '离线', color: '#7A8FA6' },
  完成: { text: '完成', color: '#2BD9B0' },
  进行中: { text: '进行中', color: '#39D6F6' },
  待处理: { text: '待处理', color: '#FFB020' },
};

const MENUS = [
  { key: 'home', label: '首页总览', icon: 'mdi:view-dashboard-outline' },
  { key: 'resource', label: '森林资源', icon: 'mdi:forest' },
  { key: 'livestock', label: '畜牧养殖', icon: 'mdi:cow' },
  { key: 'fire', label: '防火应急', icon: 'mdi:fire-alert' },
  { key: 'video', label: '视频监控', icon: 'mdi:cctv' },
  { key: 'analysis', label: '经营分析', icon: 'mdi:chart-box-outline' },
];

/** 深林蓝绿主题：保留工业大屏的深底/发光语言，用林牧业的青绿作强调色 */
const FOREST_THEME = {
  id: 'forest-cyan',
  name: '深林青',
  tokens: {
    primary: '#2E9E7E',
    accent: '#47E0B0',
    background: 'linear-gradient(135deg, #030C0F 0%, #06191C 48%, #07221F 100%)',
    panelBg: 'rgba(7, 28, 30, 0.80)',
    textColor: '#E7FFF8',
    textSecondary: '#8FC9BC',
    borderColor: 'rgba(71, 224, 176, 0.24)',
    borderRadius: 8,
    backgroundImage:
      'radial-gradient(ellipse at 50% 0%, rgba(46,158,126,0.20) 0%, transparent 56%), radial-gradient(ellipse at 82% 92%, rgba(71,224,176,0.10) 0%, transparent 48%)',
    titleColor: '#FFFFFF',
    headerGradient: 'linear-gradient(90deg, rgba(46,158,126,0.40) 0%, rgba(71,224,176,0.14) 52%, transparent 100%)',
    panelOpacity: 0.92,
    panelShadow: '0 8px 32px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.05)',
    glowColor: 'rgba(71, 224, 176, 0.55)',
    chartPalette: ['#47E0B0', '#39D6F6', '#2E9E7E', '#F5C451', '#8AD9FF', '#F08A5D', '#F0483E'],
  },
};

/** 林区监测点：中心分布图的数据来源（坐标与 IndustryScene 的 viewBox 一致） */
const FOREST_MAP_NODES = [
  { name: '北山瞭望塔', x: 226, y: 152, status: 'warn' },
  { name: '南岭瞭望塔', x: 704, y: 138, status: 'ok' },
  { name: '二牧场', x: 218, y: 468, status: 'ok' },
  { name: '防火物资库', x: 572, y: 470, status: 'warn' },
  { name: '中心苗圃', x: 900, y: 330, status: 'ok' },
  { name: '东湖卡口', x: 502, y: 320, status: 'fault' },
];

export const FOREST_PAGES: PageSeed[] = [
  {
    key: 'home',
    pageId: 'page-forest-home',
    title: '智慧林牧业总览',
    subtitle: '林、牧、防火、视频与经营一张图',
    menuKey: 'home',
    icon: 'mdi:view-dashboard-outline',
    kpi: [
      { label: '经营林地', value: '12.86', unit: '万亩', trend: 'up', color: '#47E0B0', decor: 'glow' },
      { label: '活立木蓄积', value: '86.4', unit: '万m³', trend: 'up', color: '#39D6F6' },
      { label: '牲畜在栏', value: '3,860', unit: '头', trend: 'up', color: '#F5C451' },
      { label: '今日火险', value: 'Ⅲ', unit: '级', trend: 'flat', color: '#F08A5D' },
    ],
    mix: [
      { name: '防护林', value: 5.2 },
      { name: '用材林', value: 3.8 },
      { name: '经济林', value: 2.1 },
      { name: '灌木林地', value: 1.76 },
    ],
    trend: {
      categories: ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00'],
      series: [
        { name: '林区温度(℃)', data: [18.2, 20.6, 23.1, 25.4, 24.8, 22.1, 19.6] },
        { name: '空气湿度(%)', data: [62, 58, 51, 46, 49, 56, 64] },
      ],
    },
    rank: {
      categories: ['北山林场', '南岭林场', '东湖林场', '西源林场', '中心苗圃'],
      series: [{ name: '今日巡护完成率(%)', data: [98, 96, 92, 88, 84] }],
    },
    listColumns: [
      { prop: 'time', label: '时间', width: 62 },
      { prop: 'type', label: '类型', width: 66 },
      { prop: 'title', label: '事件' },
      { prop: 'level', label: '级别', width: 62, type: 'tag', tagMap: STATUS_TAG },
      { prop: 'owner', label: '责任人', width: 72 },
    ],
    list: [
      { time: '09:42', type: '巡护', title: '北山 03 林班发现疑似火点烟柱', level: '关注', owner: '周成' },
      { time: '09:18', type: '畜牧', title: '二牧场 7 号圈舍温度偏高', level: '预警', owner: '王敏' },
      { time: '08:55', type: '资源', title: '南岭 11 小班完成抚育间伐验收', level: '完成', owner: '李强' },
      { time: '08:20', type: '视频', title: '东湖卡口 AI 识别车辆异常停留', level: '告警', owner: '赵宁' },
      { time: '07:46', type: '防火', title: '西源防火通道 2 号门禁离线', level: '离线', owner: '陈涛' },
    ],
    detailColumns: [
      { prop: 'stand', label: '林班', width: 84 },
      { prop: 'area', label: '面积(亩)', width: 84, align: 'right' },
      { prop: 'species', label: '优势树种' },
      { prop: 'stock', label: '蓄积(m³)', width: 96, align: 'right' },
      { prop: 'health', label: '健康度', width: 88 },
      { prop: 'task', label: '本月任务', width: 104, type: 'tag', tagMap: STATUS_TAG },
    ],
    detail: [
      { stand: '北山-03', area: 1_260, species: '油松 + 栎类', stock: 8_420, health: '良好', task: '完成' },
      { stand: '北山-07', area: 980, species: '杉木', stock: 6_150, health: '良好', task: '进行中' },
      { stand: '南岭-11', area: 1_540, species: '马尾松', stock: 11_260, health: '关注', task: '完成' },
      { stand: '东湖-05', area: 760, species: '毛竹', stock: 3_180, health: '良好', task: '进行中' },
      { stand: '西源-02', area: 1_120, species: '华山松', stock: 7_890, health: '预警', task: '待处理' },
      { stand: '中心-苗圃', area: 210, species: '良种苗木', stock: 620, health: '良好', task: '完成' },
    ],
  },
  {
    key: 'resource',
    pageId: 'page-forest-resource',
    title: '森林资源一张图',
    subtitle: '林地、林班、树种结构与生长量',
    menuKey: 'resource',
    icon: 'mdi:forest',
    kpi: [
      { label: '森林覆盖率', value: '63.8', unit: '%', trend: 'up', color: '#47E0B0', decor: 'arc' },
      { label: '公益林面积', value: '8.20', unit: '万亩', trend: 'flat', color: '#39D6F6' },
      { label: '本年蓄积增长', value: '4.2', unit: '%', trend: 'up', color: '#2E9E7E' },
      { label: '退化林修复', value: '1,260', unit: '亩', trend: 'up', color: '#F5C451' },
    ],
    mix: [
      { name: '松类', value: 38 },
      { name: '杉类', value: 24 },
      { name: '栎类', value: 18 },
      { name: '竹类', value: 12 },
      { name: '其他阔叶', value: 8 },
    ],
    trend: {
      categories: ['2019', '2020', '2021', '2022', '2023', '2024', '2025'],
      series: [
        { name: '森林覆盖率(%)', data: [58.2, 59.4, 60.1, 61.3, 62.2, 63.1, 63.8] },
        { name: '蓄积量(万m³)', data: [70.8, 73.2, 76.5, 79.1, 81.6, 84.0, 86.4] },
      ],
    },
    rank: {
      categories: ['北山林场', '南岭林场', '西源林场', '东湖林场', '中心苗圃'],
      series: [{ name: '林地面积(万亩)', data: [3.86, 3.42, 2.98, 2.14, 0.46] }],
    },
    listColumns: [
      { prop: 'stand', label: '林班', width: 82 },
      { prop: 'area', label: '面积(亩)', width: 78, align: 'right' },
      { prop: 'species', label: '树种' },
      { prop: 'age', label: '林龄', width: 64 },
      { prop: 'stock', label: '蓄积(m³)', width: 88, align: 'right' },
      { prop: 'status', label: '状态', width: 70, type: 'tag', tagMap: STATUS_TAG },
    ],
    list: [
      { stand: '北山-03', area: 1_260, species: '油松', age: '32年', stock: 8_420, status: '正常' },
      { stand: '南岭-11', area: 1_540, species: '马尾松', age: '26年', stock: 11_260, status: '关注' },
      { stand: '西源-02', area: 1_120, species: '华山松', age: '29年', stock: 7_890, status: '预警' },
      { stand: '东湖-05', area: 760, species: '毛竹', age: '8年', stock: 3_180, status: '正常' },
      { stand: '北山-07', area: 980, species: '杉木', age: '21年', stock: 6_150, status: '正常' },
    ],
    detailColumns: [
      { prop: 'task', label: '任务', width: 130 },
      { prop: 'stand', label: '林班', width: 86 },
      { prop: 'plan', label: '计划量', width: 90, align: 'right' },
      { prop: 'done', label: '完成量', width: 90, align: 'right' },
      { prop: 'progress', label: '进度', width: 92, align: 'right' },
      { prop: 'owner', label: '班组', width: 90 },
    ],
    detail: [
      { task: '抚育间伐', stand: '南岭-11', plan: 1_540, done: 1_540, progress: '100%', owner: '南岭一组' },
      { task: '退化林修复', stand: '西源-02', plan: 860, done: 612, progress: '71%', owner: '西源二组' },
      { task: '补植补造', stand: '北山-07', plan: 420, done: 386, progress: '92%', owner: '北山三组' },
      { task: '森林抚育', stand: '东湖-05', plan: 760, done: 418, progress: '55%', owner: '东湖一组' },
      { task: '苗木出圃', stand: '中心-苗圃', plan: 12_000, done: 9_640, progress: '80%', owner: '苗圃班' },
    ],
  },
  {
    key: 'livestock',
    pageId: 'page-forest-livestock',
    title: '畜牧养殖监管',
    subtitle: '存栏、出栏、防疫与圈舍环境',
    menuKey: 'livestock',
    icon: 'mdi:cow',
    kpi: [
      { label: '牲畜在栏', value: '3,860', unit: '头', trend: 'up', color: '#47E0B0' },
      { label: '今日出栏', value: '126', unit: '头', trend: 'up', color: '#39D6F6' },
      { label: '平均日增重', value: '0.82', unit: 'kg', trend: 'up', color: '#F5C451' },
      { label: '疫病发生', value: '0', unit: '例', trend: 'flat', color: '#2BD9B0' },
    ],
    mix: [
      { name: '肉牛', value: 1_680 },
      { name: '奶牛', value: 920 },
      { name: '山羊', value: 860 },
      { name: '生猪', value: 400 },
    ],
    trend: {
      categories: ['11-20', '11-22', '11-24', '11-26', '11-28', '11-30', '12-02'],
      series: [
        { name: '出栏(头)', data: [98, 112, 105, 131, 118, 124, 126] },
        { name: '存栏(百头)', data: [38.2, 38.5, 38.1, 38.7, 38.9, 38.4, 38.6] },
      ],
    },
    rank: {
      categories: ['一牧场', '二牧场', '三牧场', '育肥场', '种畜场'],
      series: [{ name: '存栏(头)', data: [1_260, 980, 860, 520, 240] }],
    },
    listColumns: [
      { prop: 'time', label: '时间', width: 62 },
      { prop: 'farm', label: '场区', width: 72 },
      { prop: 'pen', label: '圈舍', width: 66 },
      { prop: 'title', label: '异常/事件' },
      { prop: 'level', label: '等级', width: 64, type: 'tag', tagMap: STATUS_TAG },
    ],
    list: [
      { time: '09:18', farm: '二牧场', pen: '7号', title: '圈舍温度 31.6℃ 超上限', level: '预警' },
      { time: '08:52', farm: '一牧场', pen: '12号', title: '个体 1042 采食量下降 18%', level: '关注' },
      { time: '08:20', farm: '三牧场', pen: '3号', title: '饮水线流量异常，已派巡检', level: '待处理' },
      { time: '07:58', farm: '育肥场', pen: '5号', title: '氨气浓度 18ppm 接近阈值', level: '关注' },
      { time: '07:30', farm: '种畜场', pen: '1号', title: '晨检完成，无异常个体', level: '正常' },
    ],
    detailColumns: [
      { prop: 'pen', label: '圈舍', width: 72 },
      { prop: 'farm', label: '场区', width: 82 },
      { prop: 'temp', label: '温度(℃)', width: 78, align: 'right' },
      { prop: 'hum', label: '湿度(%)', width: 76, align: 'right' },
      { prop: 'nh3', label: '氨气(ppm)', width: 88, align: 'right' },
      { prop: 'count', label: '在栏', width: 64, align: 'right' },
      { prop: 'status', label: '状态', width: 64, type: 'tag', tagMap: STATUS_TAG },
    ],
    detail: [
      { pen: '7号', farm: '二牧场', temp: 31.6, hum: 72, nh3: 12, count: 186, status: '预警' },
      { pen: '12号', farm: '一牧场', temp: 24.8, hum: 65, nh3: 8, count: 214, status: '正常' },
      { pen: '3号', farm: '三牧场', temp: 25.2, hum: 68, nh3: 10, count: 168, status: '待处理' },
      { pen: '5号', farm: '育肥场', temp: 26.4, hum: 70, nh3: 18, count: 240, status: '关注' },
      { pen: '1号', farm: '种畜场', temp: 23.6, hum: 62, nh3: 6, count: 96, status: '正常' },
    ],
  },
  {
    key: 'fire',
    pageId: 'page-forest-fire',
    title: '森林防火应急',
    subtitle: '火险等级、热点监测、队伍与物资',
    menuKey: 'fire',
    icon: 'mdi:fire-alert',
    kpi: [
      { label: '当前火险', value: 'Ⅲ', unit: '级', trend: 'flat', color: '#F08A5D', decor: 'arc' },
      { label: '卫星热点', value: '0', unit: '个', trend: 'flat', color: '#47E0B0' },
      { label: '应急队伍', value: '6', unit: '支 / 86人', trend: 'flat', color: '#39D6F6' },
      { label: '物资完备率', value: '98', unit: '%', trend: 'up', color: '#F5C451' },
    ],
    mix: [
      { name: '可燃物载量', value: 34 },
      { name: '坡度风险', value: 26 },
      { name: '人为活动', value: 22 },
      { name: '气象条件', value: 18 },
    ],
    trend: {
      categories: ['12-02 08时', '14时', '20时', '12-03 08时', '14时', '20时', '12-04 08时'],
      series: [{ name: '火险指数', data: [3.2, 3.8, 3.1, 3.6, 4.1, 3.4, 2.8] }],
    },
    rank: {
      categories: ['北山林场', '西源林场', '南岭林场', '东湖林场', '中心苗圃'],
      series: [{ name: '火险等级(级)', data: [3, 3, 2, 2, 1] }],
    },
    listColumns: [
      { prop: 'time', label: '时间', width: 64 },
      { prop: 'source', label: '来源', width: 76 },
      { prop: 'place', label: '位置', width: 118 },
      { prop: 'title', label: '事件' },
      { prop: 'status', label: '状态', width: 70, type: 'tag', tagMap: STATUS_TAG },
    ],
    list: [
      { time: '09:42', source: '视频AI', place: '北山 03 林班', title: '疑似烟柱，已派无人机复核', status: '进行中' },
      { time: '09:05', source: '塔台瞭望', place: '西源 02 林班', title: '无关烟雾，确认为农户焚烧秸秆', status: '完成' },
      { time: '08:31', source: '卫星', place: '南岭 11 林班', title: '热点像元，地面核查无明火', status: '完成' },
      { time: '07:50', source: '门禁', place: '西源防火通道', title: '2 号门禁离线，巡护队已前往', status: '待处理' },
      { time: '07:12', source: '气象站', place: '北山气象站', title: '连续 5 日无有效降水，火险升级', status: '预警' },
    ],
    detailColumns: [
      { prop: 'item', label: '物资', width: 120 },
      { prop: 'total', label: '应配', width: 64, align: 'right' },
      { prop: 'ready', label: '可用', width: 64, align: 'right' },
      { prop: 'rate', label: '完备率', width: 74, align: 'right' },
      { prop: 'place', label: '存放点', width: 108 },
      { prop: 'status', label: '状态', width: 64, type: 'tag', tagMap: STATUS_TAG },
    ],
    detail: [
      { item: '风力灭火机', total: 48, ready: 47, rate: '98%', place: '北山物资库', status: '正常' },
      { item: '高压细水雾', total: 24, ready: 24, rate: '100%', place: '西源物资库', status: '正常' },
      { item: '灭火水枪', total: 60, ready: 58, rate: '97%', place: '南岭物资库', status: '关注' },
      { item: '防火服', total: 120, ready: 120, rate: '100%', place: '中心库', status: '正常' },
      { item: '无人机', total: 8, ready: 7, rate: '88%', place: '指挥中心', status: '待处理' },
    ],
  },
  {
    key: 'video',
    pageId: 'page-forest-video',
    title: '视频监控与 AI 识别',
    subtitle: '卡口、林区、圈舍与周界智能事件',
    menuKey: 'video',
    icon: 'mdi:cctv',
    kpi: [
      { label: '在线摄像机', value: '126', unit: '/ 132', trend: 'up', color: '#47E0B0' },
      { label: 'AI 实时识别', value: '3', unit: '路', trend: 'flat', color: '#39D6F6' },
      { label: '离线点位', value: '6', unit: '个', trend: 'down', color: '#F08A5D' },
      { label: '今日事件', value: '9', unit: '条', trend: 'down', color: '#F5C451' },
    ],
    mix: [
      { name: '林区卡口', value: 42 },
      { name: '防火瞭望', value: 22 },
      { name: '畜牧圈舍', value: 38 },
      { name: '周界围界', value: 30 },
    ],
    trend: {
      categories: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '24:00'],
      series: [{ name: '在线率(%)', data: [94.2, 94.6, 95.4, 96.1, 95.8, 95.2, 94.8] }],
    },
    rank: {
      categories: ['北山林场', '南岭林场', '东湖林场', '西源林场', '畜牧场区'],
      series: [{ name: '在线率(%)', data: [98, 96, 95, 92, 94] }],
    },
    listColumns: [
      { prop: 'time', label: '时间', width: 62 },
      { prop: 'camera', label: '点位', width: 112 },
      { prop: 'type', label: '识别类型', width: 88 },
      { prop: 'title', label: '事件描述' },
      { prop: 'status', label: '状态', width: 66, type: 'tag', tagMap: STATUS_TAG },
    ],
    list: [
      { time: '09:37', camera: '北山卡口-03', type: '车辆', title: '非授权车辆进入林区道路', status: '进行中' },
      { time: '09:12', camera: '东湖瞭望-02', type: '烟火', title: '远景烟柱识别，置信度 92%', status: '待处理' },
      { time: '08:48', camera: '二牧场-07', type: '人员', title: '未戴安全帽进入圈舍作业区', status: '完成' },
      { time: '08:06', camera: '西源周界-05', type: '越界', title: '周界人员越界，已语音驱离', status: '完成' },
      { time: '07:22', camera: '南岭卡口-01', type: '车牌', title: '运输车辆未登记入山', status: '预警' },
    ],
    detailColumns: [
      { prop: 'camera', label: '点位', width: 126 },
      { prop: 'area', label: '区域', width: 86 },
      { prop: 'protocol', label: '协议', width: 72 },
      { prop: 'ip', label: '地址', width: 124 },
      { prop: 'status', label: '状态', width: 64, type: 'tag', tagMap: STATUS_TAG },
    ],
    detail: [
      { camera: '北山卡口-03', area: '北山林场', protocol: 'HLS', ip: '10.20.3.13', status: '正常' },
      { camera: '东湖瞭望-02', area: '东湖林场', protocol: 'WebRTC', ip: '10.20.5.22', status: '正常' },
      { camera: '二牧场-07', area: '二牧场', protocol: 'FLV', ip: '10.30.7.17', status: '正常' },
      { camera: '西源周界-05', area: '西源林场', protocol: 'HLS', ip: '10.20.8.35', status: '关注' },
      { camera: '南岭卡口-01', area: '南岭林场', protocol: 'HLS', ip: '10.20.4.11', status: '离线' },
    ],
  },
  {
    key: 'analysis',
    pageId: 'page-forest-analysis',
    title: '经营分析与碳汇',
    subtitle: '营收、成本、产业板块与碳汇资产',
    menuKey: 'analysis',
    icon: 'mdi:chart-box-outline',
    kpi: [
      { label: '本年营收', value: '1,286', unit: '万元', trend: 'up', color: '#47E0B0' },
      { label: '经营成本', value: '842', unit: '万元', trend: 'down', color: '#39D6F6' },
      { label: '综合毛利率', value: '34.5', unit: '%', trend: 'up', color: '#F5C451', decor: 'arc' },
      { label: '碳汇储量', value: '12.6', unit: '万吨', trend: 'up', color: '#2E9E7E' },
    ],
    mix: [
      { name: '木材销售', value: 38 },
      { name: '畜牧产品', value: 27 },
      { name: '林下经济', value: 16 },
      { name: '碳汇交易', value: 12 },
      { name: '生态旅游', value: 7 },
    ],
    trend: {
      categories: ['1月', '3月', '5月', '7月', '9月', '11月'],
      series: [
        { name: '营收(万元)', data: [86, 92, 108, 124, 136, 148] },
        { name: '成本(万元)', data: [62, 66, 74, 82, 88, 94] },
      ],
    },
    rank: {
      categories: ['木材', '畜牧', '林下经济', '碳汇', '旅游'],
      series: [{ name: '毛利率(%)', data: [32, 38, 41, 68, 46] }],
    },
    listColumns: [
      { prop: 'item', label: '指标', width: 120 },
      { prop: 'target', label: '年度目标', width: 92, align: 'right' },
      { prop: 'done', label: '当前完成', width: 92, align: 'right' },
      { prop: 'rate', label: '完成率', width: 74, align: 'right' },
      { prop: 'status', label: '状态', width: 66, type: 'tag', tagMap: STATUS_TAG },
    ],
    list: [
      { item: '营业收入', target: '1,500 万', done: '1,286 万', rate: '85.7%', status: '进行中' },
      { item: '木材采伐', target: '8.6 万m³', done: '7.9 万m³', rate: '91.9%', status: '进行中' },
      { item: '畜牧出栏', target: '4.2 万头', done: '3.86 万头', rate: '91.9%', status: '进行中' },
      { item: '碳汇交易', target: '10 万吨', done: '12.6 万吨', rate: '126%', status: '完成' },
      { item: '成本控制', target: '≤ 860 万', done: '842 万', rate: '97.9%', status: '完成' },
    ],
    detailColumns: [
      { prop: 'cost', label: '成本项', width: 110 },
      { prop: 'budget', label: '预算(万元)', width: 86, align: 'right' },
      { prop: 'actual', label: '实际(万元)', width: 86, align: 'right' },
      { prop: 'diff', label: '偏差', width: 76, align: 'right' },
      { prop: 'owner', label: '归口部门', width: 96 },
      { prop: 'status', label: '状态', width: 64, type: 'tag', tagMap: STATUS_TAG },
    ],
    detail: [
      { cost: '人工成本', budget: 286, actual: 274, diff: '-4.2%', owner: '综合部', status: '正常' },
      { cost: '物资采购', budget: 198, actual: 206, diff: '+4.0%', owner: '采购部', status: '关注' },
      { cost: '设备运维', budget: 126, actual: 118, diff: '-6.3%', owner: '装备部', status: '正常' },
      { cost: '防疫检疫', budget: 86, actual: 92, diff: '+7.0%', owner: '畜牧部', status: '关注' },
      { cost: '碳汇核证', budget: 72, actual: 68, diff: '-5.6%', owner: '经营部', status: '正常' },
    ],
  },
];

/** 页面语境化标题：同一个表格/环图在不同业务页应说本页的话 */
const PAGE_COPY: Record<string, { mix: string; mixCenter: string; list: string; detail: string }> = {
  home: { mix: '结构占比', mixCenter: '结构', list: '实时事件', detail: '明细台账' },
  resource: { mix: '树种结构', mixCenter: '树种', list: '资源变更', detail: '林班台账' },
  livestock: { mix: '畜种结构', mixCenter: '畜种', list: '存栏动态', detail: '圈舍台账' },
  fire: { mix: '火险构成', mixCenter: '火险', list: '火情动态', detail: '物资台账' },
  video: { mix: '点位结构', mixCenter: '点位', list: 'AI 识别事件', detail: '点位台账' },
  analysis: { mix: '营收构成', mixCenter: '营收', list: '经营指标', detail: '成本台账' },
};

/** 渲染模块（页面配置与后台数据源清单由同一份定义派生） */
function moduleDefs(page: PageSeed, projectId: string) {
  const url = (dataset: string) =>
    `/api/studio/projects/${encodeURIComponent(projectId)}/data/${encodeURIComponent(page.pageId)}/${dataset}`;
  const copy = PAGE_COPY[page.key] ?? PAGE_COPY.home;

  return [
    {
      id: `${page.key}-kpi`,
      zone: 'left',
      component: 'FreeStatCard',
      title: '核心指标',
      icon: 'mdi:gauge',
      binding: { type: 'rest', url: url('kpi'), method: 'GET', poll: 15000 },
      options: { columns: 2, gap: 8, layout: 'row', decor: 'auto' },
      dataset: 'kpi',
    },
    {
      id: `${page.key}-mix`,
      zone: 'left',
      component: 'FreeChart',
      title: copy.mix,
      icon: 'mdi:chart-donut-variant',
      binding: { type: 'rest', url: url('mix'), method: 'GET', poll: 30000 },
      options: { chartType: 'ring', showLegend: true, centerText: copy.mixCenter },
      dataset: 'mix',
    },
    {
      id: `${page.key}-map`,
      zone: 'center',
      component: 'IndustryScene',
      title: page.subtitle,
      icon: 'mdi:map-outline',
      binding: { type: 'rest', url: url('map'), method: 'GET', poll: 20000 },
      options: { industry: 'forest', title: page.subtitle },
      dataset: 'map',
    },
    {
      id: `${page.key}-rank`,
      zone: 'right',
      component: 'FreeChart',
      title: '分场对比',
      icon: 'mdi:chart-bar',
      binding: { type: 'rest', url: url('rank'), method: 'GET', poll: 30000 },
      options: { chartType: 'bar', showLegend: false },
      dataset: 'rank',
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
      options: { columns: page.detailColumns, fontSize: 12, variant: 'table', pageSize: 10 },
      dataset: 'detail',
    },
  ];
}

/** 6 个完整页面配置：同一套页面骨架，不同标题/指标/图表/台账 */
export function buildForestPages(projectId: string): Array<Record<string, unknown>> {
  return FOREST_PAGES.map((p) => {
    const modules = moduleDefs(p, projectId);
    return {
      id: p.pageId,
      title: p.title,
      menuKey: p.menuKey,
      path: `/screen/forest/${p.key}`,
      menu: MENUS,
      layout: 'screen-main',
      theme: FOREST_THEME,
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

/** 后台数据源清单：不是另建六张表，而是项目清单里对页面模块的引用 */
export function buildForestManifestPages(projectId: string) {
  return FOREST_PAGES.map((p) => ({
    pageId: p.pageId,
    key: p.key,
    title: p.title,
    subtitle: p.subtitle,
    menuKey: p.menuKey,
    route: `/screen/forest/${p.key}`,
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

/** 项目数据接口的种子数据：键 = `<pageId>:<dataset>` */
export function buildForestDatasets(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of FOREST_PAGES) {
    out[`${p.pageId}:kpi`] = { items: p.kpi };
    out[`${p.pageId}:mix`] = p.mix;
    out[`${p.pageId}:map`] = { nodes: FOREST_MAP_NODES };
    out[`${p.pageId}:rank`] = p.rank;
    out[`${p.pageId}:list`] = { list: p.list };
    out[`${p.pageId}:detail`] = { list: p.detail };
  }
  return out;
}
