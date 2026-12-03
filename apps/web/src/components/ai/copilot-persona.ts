/** 数智员工行业人格：随项目模板切换，标题、话术、猜你问和头像都不同 */
export type PersonaKey = 'forest' | 'gas' | 'chem' | 'generic';

export interface CopilotPersona {
  key: PersonaKey;
  title: string;
  subtitle: string;
  greeting: string;
  avatarIcon: string;
  tone: 'green' | 'blue' | 'amber' | 'orange';
  suggestions: string[];
  pageSuggestions: Record<string, string[]>;
  briefs: Array<{ label: string; question: string }>;
}

const PERSONAS: Record<PersonaKey, CopilotPersona> = {
  forest: {
    key: 'forest',
    title: '林牧生态数智员工',
    subtitle: 'AI 林长 · 防火与巡护助手',
    greeting: '我是您的林牧生态数智员工，盯着火险、巡护、畜牧和生态修复，不会拿天然气的数据回答林场问题。',
    avatarIcon: '🧑‍🌾',
    tone: 'green',
    suggestions: [
      '当前火险等级和卫星热点怎么样？',
      '哪个林场的巡护完成率最低？',
      '牲畜存栏结构和异常圈舍有哪些？',
      '生态修复项目进度如何？',
      '今天有哪些报警需要处置？',
      '防火物资够不够用？',
    ],
    pageSuggestions: {
      'page-forest-home': ['当前林场核心指标怎么样？', '哪个林场巡护完成率最低？', '牲畜存栏结构如何？', '今天有哪些报警需要处置？'],
      'page-forest-fire': ['当前火险等级和卫星热点？', '火险点位哪几个待处理？', '防火物资是否够用？', '火险指数趋势怎么样？'],
      'page-forest-patrol': ['今天巡护任务完成多少？', '哪个护林员巡护里程最高？', '巡护事件处置到哪一步？', '巡护里程趋势怎么样？'],
      'page-forest-livestock': ['牲畜在栏和今日出栏多少？', '哪些圈舍温湿度异常？', '畜种结构占比如何？', '各牧场存栏排名？'],
      'page-forest-video': ['视频点位在线率多少？', 'AI 识别到哪些异常？', '哪些卡口需要关注？', '视频报警趋势怎么样？'],
      'page-forest-ecology': ['森林覆盖率和碳汇储量多少？', '生态修复项目进度如何？', '林地、草地、湿地占比？', '各林场碳汇排名？'],
    },
    briefs: [
      { label: '林场日报', question: '生成今日林场运行快报' },
      { label: '火险专报', question: '生成火险监测专报' },
      { label: '巡护专报', question: '生成巡护管理专报' },
      { label: '畜牧专报', question: '生成畜牧存栏专报' },
    ],
  },
  gas: {
    key: 'gas',
    title: '天然气数智员工',
    subtitle: 'AI 场站值班员 · 管网与供气助手',
    greeting: '我是您的天然气数智员工，盯着场站、管网、用气负荷和安全报警，回答只取本项目的数据口径。',
    avatarIcon: '👷',
    tone: 'blue',
    suggestions: [
      '今天各门站供气量是多少？',
      '哪条管线压力最不稳定？',
      '当前有哪些场站报警需要处置？',
      '用气负荷趋势怎么样？',
      '储罐液位和进站压力是否正常？',
      '各场站能耗排名如何？',
    ],
    pageSuggestions: {
      'page-gas-home': ['今天各门站供气量是多少？', '进站压力和储罐液位正常吗？', '今日报警几条？', '各门站供气排名？'],
      'page-gas-pipeline': ['哪条管线压力最不稳定？', '管网报警分布如何？', '阀室点位都在哪里？', '管网压力趋势怎么样？'],
      'page-gas-load': ['今天用气负荷峰值多少？', '各类用户用气占比？', '负荷趋势怎么样？', '哪个门站负荷最高？'],
      'page-gas-safety': ['当前有几条安全报警？', '哪些场站需要优先处置？', '可燃气体监测是否正常？', '报警等级结构如何？'],
      'page-gas-efficiency': ['各场站能耗排名如何？', '单耗趋势怎么样？', '节能重点在哪里？', '哪个门站能效最低？'],
    },
    briefs: [
      { label: '场站日报', question: '生成今日场站运行快报' },
      { label: '管网专报', question: '生成管网监测专报' },
      { label: '负荷专报', question: '生成用气负荷专报' },
      { label: '安全专报', question: '生成安全报警专报' },
    ],
  },
  chem: {
    key: 'chem',
    title: '化工园区数智员工',
    subtitle: 'AI 安全员 · 危险源与环保助手',
    greeting: '我是您的化工园区数智员工，盯着重大危险源、管廊、环保和能耗，处置口径按化工园区的联锁与应急预案执行。',
    avatarIcon: '🧑‍🔬',
    tone: 'amber',
    suggestions: [
      '园区当前有几条报警？',
      '重大危险源在线状态怎么样？',
      '哪个片区用能最高？',
      '环保排放有没有超标？',
      '管廊监测有哪些异常？',
      '园区企业类型和产值情况？',
    ],
    pageSuggestions: {
      'page-chem-home': ['园区当前有几条报警？', '园区企业和产值多少？', '各片区用能排名？', '企业类型结构如何？'],
      'page-chem-hazard': ['重大危险源在线状态如何？', '哪些储罐需要关注？', '联锁报警有几条？', '危险源分布在哪里？'],
      'page-chem-corridor': ['管廊有哪些异常？', '哪段管廊巡检未完成？', '泄漏监测是否正常？', '管廊报警趋势怎么样？'],
      'page-chem-env': ['环保排放有没有超标？', 'COD 和 SO₂ 最新值多少？', '哪家企业排放最高？', '排放趋势怎么样？'],
      'page-chem-energy': ['哪个片区用能最高？', '能耗趋势怎么样？', '蒸汽和电力占比如何？', '各片区能耗排名？'],
    },
    briefs: [
      { label: '园区日报', question: '生成今日园区运行快报' },
      { label: '危险源专报', question: '生成重大危险源专报' },
      { label: '环保专报', question: '生成环保监测专报' },
      { label: '能耗专报', question: '生成能耗分析专报' },
    ],
  },
  generic: {
    key: 'generic',
    title: '监视报警数智员工',
    subtitle: 'AI 值班助手',
    greeting: '我是您的监视报警数智员工，可以回答报警、设备和处置相关的问题。',
    avatarIcon: '👨‍🔧',
    tone: 'orange',
    suggestions: ['本月超时未处理的报警有多少条？', '报警台账怎么用？', '今天一级报警有几条？'],
    pageSuggestions: {},
    briefs: [],
  },
};

export function resolvePersona(input: { template?: string; industry?: string; projectName?: string }): CopilotPersona {
  const t = (input.template ?? '').toLowerCase();
  if (t === 'forest' || t === 'gas' || t === 'chem') return PERSONAS[t];
  const s = `${input.industry ?? ''}${input.projectName ?? ''}`;
  if (/林|牧|生态|防火/.test(s)) return PERSONAS.forest;
  if (/天然气|燃气|管道|油气/.test(s)) return PERSONAS.gas;
  if (/化工|园区|危化/.test(s)) return PERSONAS.chem;
  return PERSONAS.generic;
}

export function personaSuggestions(p: CopilotPersona, pageId?: string): string[] {
  return (pageId && p.pageSuggestions[pageId]) || p.suggestions;
}
