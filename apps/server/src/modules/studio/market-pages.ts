export interface MarketPageRecommendation {
  key: string;
  title: string;
  purpose: string;
  priority: '必选' | '推荐' | '可选';
  components: string[];
}

const PAGE_FAMILIES: MarketPageRecommendation[] = [
  { key: 'overview', title: '综合总览', purpose: 'KPI、趋势、告警和 GIS 一张图', priority: '必选', components: ['FreeStatCard', 'FreeChart', 'FreeMap'] },
  { key: 'operation', title: '生产运行', purpose: '实时状态、负荷、产量和运行事件', priority: '推荐', components: ['FreeStatCard', 'FreeChart', 'FreeTable'] },
  { key: 'alarm', title: '报警与事件', purpose: '报警分级、处置进度、重复报警和闭环率', priority: '推荐', components: ['FreeTable', 'FreeChart', 'FreeMap'] },
  { key: 'equipment', title: '设备健康', purpose: '设备台账、故障排名、健康评分和诊断趋势', priority: '推荐', components: ['FreeStatCard', 'FreeChart', 'FreeTable'] },
  { key: 'video', title: '视频与安防', purpose: '视频墙、重点区域、周界事件和巡检', priority: '可选', components: ['FreeImage', 'FreeTable', 'FreeMap'] },
  { key: 'energy', title: '能耗与碳排', purpose: '能源消耗、效率、成本和碳排趋势', priority: '可选', components: ['FreeChart', 'FreeStatCard', 'FreeTable'] },
  { key: 'quality', title: '质量与环保', purpose: '质量指标、排放监测、超限事件和整改', priority: '可选', components: ['FreeChart', 'FreeTable', 'FreeMap'] },
  { key: 'safety', title: '安全生产', purpose: '风险分区、隐患清单、应急资源和演练', priority: '推荐', components: ['FreeMap', 'FreeTable', 'FreeChart'] },
  { key: 'report', title: '日报与领导驾驶舱', purpose: '日累计、计划完成率、重点事项和待决策事项', priority: '推荐', components: ['FreeStatCard', 'FreeChart', 'FreeTable'] },
];

const RULES: Array<{ terms: string[]; pages: string[] }> = [
  { terms: ['报警', '告警', '预警', '故障', '事件'], pages: ['alarm', 'safety'] },
  { terms: ['设备', '机组', '泵站', '阀室', '仪表', '资产'], pages: ['equipment'] },
  { terms: ['视频', '摄像', '安防', '周界', '巡检'], pages: ['video', 'safety'] },
  { terms: ['能耗', '能源', '碳', '排放', '环保'], pages: ['energy', 'quality'] },
  { terms: ['生产', '产量', '运行', '调度', '负荷'], pages: ['operation', 'report'] },
  { terms: ['日报', '领导', '驾驶舱', '汇报'], pages: ['report'] },
];

export function recommendMarketPages(input = ''): MarketPageRecommendation[] {
  const text = input.toLowerCase();
  const keys = new Set<string>(['overview']);
  for (const rule of RULES) if (rule.terms.some((term) => text.includes(term))) rule.pages.forEach((key) => keys.add(key));
  return PAGE_FAMILIES.filter((page) => keys.has(page.key));
}

export function marketPageFamilies() { return PAGE_FAMILIES; }
