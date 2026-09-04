/**
 * 大屏设计资产库（UI 智能层 · Phase 1）
 *
 * 借鉴 ui-ux-pro-max-skill 的设计智库机制：预置多套"大屏设计系统"，
 * AI 生成页面前按客户/行业检索一套，注入 theme + 反模式 + 组件基线约束。
 * 默认科技蓝（tech-blue），与真实项目深蓝科技风对齐。
 *
 * 定位：资产 = 可迭代扩充的"设计智库"，后续可按客户沉淀专属风格。
 */
import type { DesignSystem } from '../schemas/design-system.schema';

/** 全局反模式清单（AI 味黑名单）—— 大屏专属 */
export const GLOBAL_ANTI_PATTERNS: string[] = [
  '禁止紫粉/紫蓝 AI 渐变（#8B5CF6、#EC4899 等一律禁用）',
  '禁止无数据时编造假数据；接口未通必须呈现 No Data 空态',
  '禁止居中堆叠式页面布局；大屏必须按 左中右 + 底部 栅格布局',
  '禁止装饰性大圆角卡片（radius>12 且无信息承载的卡片一律去掉）',
  '禁止正文对比度过低（浅色文字 on 浅色底、深色文字 on 深色底）',
  '禁止 emoji 作为图标；统一用 @element-plus/icons-vue / SVG',
  '禁止与主题冲突的随机霓虹色点缀（品红、荧光绿等）',
  '禁止超过 28px 的正文与滥用加粗；数字统一用 DIN 类字体',
  '禁止组件间距随意；间距必须是 8 的倍数（8/16/24/32）',
  '禁止图表缺单位/缺图例/缺坐标轴说明',
];

/** 交付前检查清单（生成页面后逐项自查） */
export const GLOBAL_CHECKLIST: string[] = [
  '所有正文文本对比度 ≥ 4.5:1',
  '无文本溢出/截断（标题、大数字、表格列、标签）',
  '组件间距统一为 8 的倍数',
  '每个图表都有坐标轴/图例/单位',
  '面板对齐栅格（左中右 + 底部），无越界',
  '无数据区域有 No Data 空态占位',
  '主题 Token 完整（缺省回退 tech-blue 科技蓝）',
  '颜色只取自 chartPalette + 语义色（success/warn/danger）',
];

/** 科技蓝 —— 默认主题（对齐真实大屏深蓝科技风，更精致） */
const techBlue: DesignSystem = {
  id: 'tech-blue',
  name: '科技蓝',
  style: 'tech-blue',
  industry: 'industrial',
  keywords: ['科技蓝', '深蓝', '油气', '电力', '工业', '大屏', '默认'],
  tokens: {
    primary: '#1B7BE6',
    accent: '#3AD6F6',
    background: '#071A33',
    panelBg: 'rgba(12,38,68,0.92)',
    headerBg: 'rgba(7,26,51,0.85)',
    textColor: '#DFF0FF',
    textSecondary: '#7FB2DD',
    borderColor: '#16406E',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 6,
    glow: 'rgba(59,214,246,0.35)',
    gridLine: 'rgba(127,178,221,0.18)',
    statValue: '#3AD6F6',
    success: '#2BD9B0',
    warn: '#F5A623',
    danger: '#F0483E',
    chartPalette: ['#3AD6F6', '#1B7BE6', '#4F9DF8', '#7FD1FF', '#2BD9B0', '#F5A623', '#F0483E', '#A78BFA', '#F472B6', '#60A5FA'],
  },
  gis: {
    base: '#0A1A33',
    line: '#3AD6F6',
    lineSelected: '#FFD666',
    marker: '#1B7BE6',
    station: '#F5A623',
    normal: '#3AD6F6',
    alarm: '#F0483E',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(12,38,68,0.92)',
      border: '#16406E',
      radius: 6,
      titleBar: {
        h: 36,
        bg: 'linear-gradient(90deg, rgba(27,123,230,0.35), rgba(7,26,51,0))',
        titleColor: '#DFF0FF',
        titleSize: 15,
        corner: '#3AD6F6',
      },
    },
    table: { headerBg: 'rgba(27,123,230,0.2)', headerColor: '#DFF0FF', rowHover: 'rgba(59,214,246,0.08)', font: 12 },
    numberStat: { fontSize: 26, color: '#3AD6F6', labelColor: '#7FB2DD' },
    chart: { textColor: '#7FB2DD', splitLine: 'rgba(127,178,221,0.18)', legend: '#DFF0FF' },
    button: { primary: '#1B7BE6', hover: '#3A9DFF' },
  },
  antiPatterns: [
    ...GLOBAL_ANTI_PATTERNS,
    '禁止暖色调大面积抢镜（科技蓝主题下避免橙色/红色大面积背景）',
  ],
  checklist: GLOBAL_CHECKLIST,
};

/** 深空黑 —— 更高对比、更沉浸的暗色科技风 */
const darkSpace: DesignSystem = {
  id: 'dark-space',
  name: '深空黑',
  style: 'dark-space',
  industry: 'industrial',
  keywords: ['深空黑', '暗黑', '沉浸', '高对比'],
  tokens: {
    primary: '#4F9DF8',
    accent: '#7FD1FF',
    background: '#050B18',
    panelBg: 'rgba(10,18,36,0.94)',
    headerBg: 'rgba(5,11,24,0.9)',
    textColor: '#EAF4FF',
    textSecondary: '#7A96B8',
    borderColor: '#12294A',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 4,
    glow: 'rgba(127,209,255,0.4)',
    gridLine: 'rgba(122,150,184,0.2)',
    statValue: '#7FD1FF',
    success: '#3DDC97',
    warn: '#F5B042',
    danger: '#FF5D5D',
    chartPalette: ['#7FD1FF', '#4F9DF8', '#3DDC97', '#F5B042', '#FF5D5D', '#B48EFF', '#FF8FC7', '#62B6FF', '#9FE8C8', '#FFD47A'],
  },
  gis: {
    base: '#040A16',
    line: '#7FD1FF',
    lineSelected: '#FFE08A',
    marker: '#4F9DF8',
    station: '#F5B042',
    normal: '#7FD1FF',
    alarm: '#FF5D5D',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(10,18,36,0.94)',
      border: '#12294A',
      radius: 4,
      titleBar: {
        h: 34,
        bg: 'linear-gradient(90deg, rgba(79,157,248,0.3), rgba(5,11,24,0))',
        titleColor: '#EAF4FF',
        titleSize: 15,
        corner: '#7FD1FF',
      },
    },
    table: { headerBg: 'rgba(79,157,248,0.16)', headerColor: '#EAF4FF', rowHover: 'rgba(127,209,255,0.08)', font: 12 },
    numberStat: { fontSize: 28, color: '#7FD1FF', labelColor: '#7A96B8' },
    chart: { textColor: '#7A96B8', splitLine: 'rgba(122,150,184,0.2)', legend: '#EAF4FF' },
    button: { primary: '#4F9DF8', hover: '#6FB6FF' },
  },
  antiPatterns: [
    ...GLOBAL_ANTI_PATTERNS,
    '禁止灰蒙蒙的中间调；深空黑主题强调高对比明暗',
  ],
  checklist: GLOBAL_CHECKLIST,
};

/** 工业橙 —— 面向能源/制造/重工场景的暖色工业风 */
const industrialOrange: DesignSystem = {
  id: 'industrial-orange',
  name: '工业橙',
  style: 'industrial-orange',
  industry: 'industrial',
  keywords: ['工业橙', '能源', '制造', '重工', '暖色'],
  tokens: {
    primary: '#F5A623',
    accent: '#FFD666',
    background: '#12100B',
    panelBg: 'rgba(28,24,16,0.92)',
    headerBg: 'rgba(18,16,11,0.9)',
    textColor: '#FFF3E0',
    textSecondary: '#C9A87C',
    borderColor: '#4A3B22',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 6,
    glow: 'rgba(255,214,102,0.35)',
    gridLine: 'rgba(201,168,124,0.2)',
    statValue: '#FFD666',
    success: '#3DDC97',
    warn: '#F5A623',
    danger: '#FF5D5D',
    chartPalette: ['#FFD666', '#F5A623', '#E87A3E', '#3DDC97', '#5AA9F5', '#F5A8C5', '#C9A87C', '#FFB25C', '#8FBF7F', '#E0C068'],
  },
  gis: {
    base: '#0E0C08',
    line: '#FFD666',
    lineSelected: '#FFFFFF',
    marker: '#F5A623',
    station: '#E87A3E',
    normal: '#FFD666',
    alarm: '#FF5D5D',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(28,24,16,0.92)',
      border: '#4A3B22',
      radius: 6,
      titleBar: {
        h: 36,
        bg: 'linear-gradient(90deg, rgba(245,166,35,0.3), rgba(18,16,11,0))',
        titleColor: '#FFF3E0',
        titleSize: 15,
        corner: '#FFD666',
      },
    },
    table: { headerBg: 'rgba(245,166,35,0.16)', headerColor: '#FFF3E0', rowHover: 'rgba(255,214,102,0.08)', font: 12 },
    numberStat: { fontSize: 26, color: '#FFD666', labelColor: '#C9A87C' },
    chart: { textColor: '#C9A87C', splitLine: 'rgba(201,168,124,0.2)', legend: '#FFF3E0' },
    button: { primary: '#F5A623', hover: '#FFC04D' },
  },
  antiPatterns: [
    ...GLOBAL_ANTI_PATTERNS,
    '禁止冷色抢镜；工业橙主题以暖橙/琥珀为主',
  ],
  checklist: GLOBAL_CHECKLIST,
};

/** 预置设计系统注册表（id → DesignSystem），默认科技蓝 */
const REGISTRY: Record<string, DesignSystem> = {
  'tech-blue': techBlue,
  'dark-space': darkSpace,
  'industrial-orange': industrialOrange,
};

export const DEFAULT_STYLE = 'tech-blue';

/** 按风格 id 检索设计系统；缺省回退科技蓝 */
export function getDesignSystem(style?: string): DesignSystem {
  const id = (style ?? DEFAULT_STYLE).toLowerCase();
  return REGISTRY[id] ?? techBlue;
}

/** 列出全部可用设计系统（供工作台选择/展示） */
export function listDesignSystems(): Pick<DesignSystem, 'id' | 'name' | 'style' | 'keywords'>[] {
  return Object.values(REGISTRY).map((d) => ({ id: d.id, name: d.name, style: d.style, keywords: d.keywords }));
}
