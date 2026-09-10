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

/** 智慧交通 —— 面向智慧交通场景的行业设计系统 */
const traffic_blue: DesignSystem = {
  id: 'traffic-blue',
  name: '智慧交通',
  style: 'traffic-blue',
  industry: 'industry',
  keywords: ['智慧交通', '交通', '路网', '卡口', '车流'],
  tokens: {
    primary: '#00B4D8',
    accent: '#48F0C8',
    background: '#021B2E',
    panelBg: 'rgba(4,30,46,0.8)',
    headerBg: 'rgba(2,27,46,0.9)',
    textColor: '#E6F9FF',
    textSecondary: '#7FC4D9',
    borderColor: '#0E4A5E',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 6,
    glow: 'rgba(72,240,200,0.4)',
    gridLine: 'rgba(127,196,217,0.2)',
    statValue: '#48F0C8',
    success: '#3DDC97',
    warn: '#F5C34A',
    danger: '#FF5D5D',
    chartPalette: ['#48F0C8', '#00B4D8', '#2F7BFF', '#F5C34A', '#F27A6B', '#B28BFF', '#7FD1FF', '#4AD991', '#FF8FC7', '#62B6FF'],
  },
  gis: {
    base: '#021B2E',
    line: '#48F0C8',
    lineSelected: '#FFE08A',
    marker: '#00B4D8',
    station: '#F5C34A',
    normal: '#48F0C8',
    alarm: '#FF5D5D',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(4,30,46,0.8)',
      border: '#0E4A5E',
      radius: 6,
      titleBar: { h: 36, bg: 'linear-gradient(90deg, rgba(72,240,200,0.4), rgba(7,26,51,0))', titleColor: '#E6F9FF', titleSize: 15, corner: '#48F0C8' },
    },
    table: { headerBg: 'rgba(27,123,230,0.2)', headerColor: '#E6F9FF', rowHover: 'rgba(72,240,200,0.4)', font: 12 },
    numberStat: { fontSize: 26, color: '#48F0C8', labelColor: '#7FC4D9' },
    chart: { textColor: '#7FC4D9', splitLine: 'rgba(127,196,217,0.2)', legend: '#E6F9FF' },
    button: { primary: '#00B4D8', hover: '#48F0C8' },
  },
  antiPatterns: GLOBAL_ANTI_PATTERNS,
  checklist: GLOBAL_CHECKLIST,
};

/** 智慧水务 —— 面向智慧水务场景的行业设计系统 */
const water_cyan: DesignSystem = {
  id: 'water-cyan',
  name: '智慧水务',
  style: 'water-cyan',
  industry: 'industry',
  keywords: ['智慧水务', '水务', '供水', '水利', '管网'],
  tokens: {
    primary: '#17A8C9',
    accent: '#5BE8F5',
    background: '#031D2C',
    panelBg: 'rgba(4,32,46,0.8)',
    headerBg: 'rgba(3,29,44,0.9)',
    textColor: '#E4FAFF',
    textSecondary: '#7CC2D8',
    borderColor: '#0E4A60',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 6,
    glow: 'rgba(91,232,245,0.4)',
    gridLine: 'rgba(124,194,216,0.2)',
    statValue: '#5BE8F5',
    success: '#3DDC97',
    warn: '#F5C34A',
    danger: '#FF5D5D',
    chartPalette: ['#5BE8F5', '#17A8C9', '#2F7BFF', '#4AD991', '#F5C34A', '#F27A6B', '#B28BFF', '#7FD1FF', '#FF8FC7', '#62B6FF'],
  },
  gis: {
    base: '#031D2C',
    line: '#5BE8F5',
    lineSelected: '#FFE08A',
    marker: '#17A8C9',
    station: '#F5C34A',
    normal: '#5BE8F5',
    alarm: '#FF5D5D',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(4,32,46,0.8)',
      border: '#0E4A60',
      radius: 6,
      titleBar: { h: 36, bg: 'linear-gradient(90deg, rgba(91,232,245,0.4), rgba(7,26,51,0))', titleColor: '#E4FAFF', titleSize: 15, corner: '#5BE8F5' },
    },
    table: { headerBg: 'rgba(27,123,230,0.2)', headerColor: '#E4FAFF', rowHover: 'rgba(91,232,245,0.4)', font: 12 },
    numberStat: { fontSize: 26, color: '#5BE8F5', labelColor: '#7CC2D8' },
    chart: { textColor: '#7CC2D8', splitLine: 'rgba(124,194,216,0.2)', legend: '#E4FAFF' },
    button: { primary: '#17A8C9', hover: '#5BE8F5' },
  },
  antiPatterns: GLOBAL_ANTI_PATTERNS,
  checklist: GLOBAL_CHECKLIST,
};

/** 智慧城市 —— 面向智慧城市场景的行业设计系统 */
const city_blue: DesignSystem = {
  id: 'city-blue',
  name: '智慧城市',
  style: 'city-blue',
  industry: 'industry',
  keywords: ['智慧城市', '城市', '治理', '网格'],
  tokens: {
    primary: '#2F7BFF',
    accent: '#4FD8FF',
    background: '#041B3D',
    panelBg: 'rgba(8,32,68,0.8)',
    headerBg: 'rgba(4,27,61,0.9)',
    textColor: '#EAF4FF',
    textSecondary: '#8FB6E8',
    borderColor: '#16406E',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 6,
    glow: 'rgba(79,216,255,0.4)',
    gridLine: 'rgba(143,182,232,0.2)',
    statValue: '#4FD8FF',
    success: '#3DDC97',
    warn: '#F5C34A',
    danger: '#FF5D5D',
    chartPalette: ['#4FD8FF', '#2F7BFF', '#4AD991', '#F5C34A', '#F27A6B', '#B28BFF', '#7FD1FF', '#62B6FF', '#FF8FC7', '#3DDC97'],
  },
  gis: {
    base: '#041B3D',
    line: '#4FD8FF',
    lineSelected: '#FFE08A',
    marker: '#2F7BFF',
    station: '#F5C34A',
    normal: '#4FD8FF',
    alarm: '#FF5D5D',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(8,32,68,0.8)',
      border: '#16406E',
      radius: 6,
      titleBar: { h: 36, bg: 'linear-gradient(90deg, rgba(79,216,255,0.4), rgba(7,26,51,0))', titleColor: '#EAF4FF', titleSize: 15, corner: '#4FD8FF' },
    },
    table: { headerBg: 'rgba(27,123,230,0.2)', headerColor: '#EAF4FF', rowHover: 'rgba(79,216,255,0.4)', font: 12 },
    numberStat: { fontSize: 26, color: '#4FD8FF', labelColor: '#8FB6E8' },
    chart: { textColor: '#8FB6E8', splitLine: 'rgba(143,182,232,0.2)', legend: '#EAF4FF' },
    button: { primary: '#2F7BFF', hover: '#4FD8FF' },
  },
  antiPatterns: GLOBAL_ANTI_PATTERNS,
  checklist: GLOBAL_CHECKLIST,
};

/** 智慧农业 —— 面向智慧农业场景的行业设计系统 */
const agri_green: DesignSystem = {
  id: 'agri-green',
  name: '智慧农业',
  style: 'agri-green',
  industry: 'industry',
  keywords: ['智慧农业', '农业', '大棚', '灌溉', '畜牧'],
  tokens: {
    primary: '#22B573',
    accent: '#7CF0A8',
    background: '#032313',
    panelBg: 'rgba(4,36,20,0.8)',
    headerBg: 'rgba(3,35,19,0.9)',
    textColor: '#E6FFF0',
    textSecondary: '#8CCFA8',
    borderColor: '#1E5A38',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 6,
    glow: 'rgba(124,240,168,0.4)',
    gridLine: 'rgba(140,207,168,0.2)',
    statValue: '#7CF0A8',
    success: '#3DDC97',
    warn: '#F5C34A',
    danger: '#FF5D5D',
    chartPalette: ['#7CF0A8', '#22B573', '#3FCF8C', '#F5C34A', '#F59E4A', '#7FD1A0', '#B28BFF', '#62B6FF', '#FF8FC7', '#3DDC97'],
  },
  gis: {
    base: '#032313',
    line: '#7CF0A8',
    lineSelected: '#FFE08A',
    marker: '#22B573',
    station: '#F5C34A',
    normal: '#7CF0A8',
    alarm: '#FF5D5D',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(4,36,20,0.8)',
      border: '#1E5A38',
      radius: 6,
      titleBar: { h: 36, bg: 'linear-gradient(90deg, rgba(124,240,168,0.4), rgba(7,26,51,0))', titleColor: '#E6FFF0', titleSize: 15, corner: '#7CF0A8' },
    },
    table: { headerBg: 'rgba(27,123,230,0.2)', headerColor: '#E6FFF0', rowHover: 'rgba(124,240,168,0.4)', font: 12 },
    numberStat: { fontSize: 26, color: '#7CF0A8', labelColor: '#8CCFA8' },
    chart: { textColor: '#8CCFA8', splitLine: 'rgba(140,207,168,0.2)', legend: '#E6FFF0' },
    button: { primary: '#22B573', hover: '#7CF0A8' },
  },
  antiPatterns: GLOBAL_ANTI_PATTERNS,
  checklist: GLOBAL_CHECKLIST,
};

/** 智慧物联 —— 面向智慧物联场景的行业设计系统 */
const iot_cyan: DesignSystem = {
  id: 'iot-cyan',
  name: '智慧物联',
  style: 'iot-cyan',
  industry: 'industry',
  keywords: ['智慧物联', '物联网', 'IoT', '设备接入'],
  tokens: {
    primary: '#00C2C7',
    accent: '#7DF9FF',
    background: '#02191F',
    panelBg: 'rgba(3,30,38,0.8)',
    headerBg: 'rgba(2,25,31,0.9)',
    textColor: '#E2FBFF',
    textSecondary: '#79C2CC',
    borderColor: '#0E4A52',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 6,
    glow: 'rgba(125,249,255,0.4)',
    gridLine: 'rgba(121,194,204,0.2)',
    statValue: '#7DF9FF',
    success: '#3DDC97',
    warn: '#F5C34A',
    danger: '#FF5D5D',
    chartPalette: ['#7DF9FF', '#00C2C7', '#2F7BFF', '#4AD991', '#F5C34A', '#F27A6B', '#B28BFF', '#62B6FF', '#FF8FC7', '#3DDC97'],
  },
  gis: {
    base: '#02191F',
    line: '#7DF9FF',
    lineSelected: '#FFE08A',
    marker: '#00C2C7',
    station: '#F5C34A',
    normal: '#7DF9FF',
    alarm: '#FF5D5D',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(3,30,38,0.8)',
      border: '#0E4A52',
      radius: 6,
      titleBar: { h: 36, bg: 'linear-gradient(90deg, rgba(125,249,255,0.4), rgba(7,26,51,0))', titleColor: '#E2FBFF', titleSize: 15, corner: '#7DF9FF' },
    },
    table: { headerBg: 'rgba(27,123,230,0.2)', headerColor: '#E2FBFF', rowHover: 'rgba(125,249,255,0.4)', font: 12 },
    numberStat: { fontSize: 26, color: '#7DF9FF', labelColor: '#79C2CC' },
    chart: { textColor: '#79C2CC', splitLine: 'rgba(121,194,204,0.2)', legend: '#E2FBFF' },
    button: { primary: '#00C2C7', hover: '#7DF9FF' },
  },
  antiPatterns: GLOBAL_ANTI_PATTERNS,
  checklist: GLOBAL_CHECKLIST,
};

/** 电力能源 —— 面向电力能源场景的行业设计系统 */
const power_amber: DesignSystem = {
  id: 'power-amber',
  name: '电力能源',
  style: 'power-amber',
  industry: 'industry',
  keywords: ['电力', '能源', '光伏', '风电', '电网'],
  tokens: {
    primary: '#F59E0B',
    accent: '#FFC94D',
    background: '#0F1B33',
    panelBg: 'rgba(12,26,48,0.8)',
    headerBg: 'rgba(15,27,51,0.9)',
    textColor: '#FFF6E4',
    textSecondary: '#B8C8E0',
    borderColor: '#4A3B22',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 6,
    glow: 'rgba(255,201,77,0.4)',
    gridLine: 'rgba(184,200,224,0.2)',
    statValue: '#FFC94D',
    success: '#3DDC97',
    warn: '#F5C34A',
    danger: '#FF5D5D',
    chartPalette: ['#FFC94D', '#F59E0B', '#2F7BFF', '#F24B6A', '#4AD991', '#B28BFF', '#7FD1FF', '#FF8FC7', '#62B6FF', '#3DDC97'],
  },
  gis: {
    base: '#0F1B33',
    line: '#FFC94D',
    lineSelected: '#FFE08A',
    marker: '#F59E0B',
    station: '#F59E0B',
    normal: '#FFC94D',
    alarm: '#FF5D5D',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(12,26,48,0.8)',
      border: '#4A3B22',
      radius: 6,
      titleBar: { h: 36, bg: 'linear-gradient(90deg, rgba(255,201,77,0.4), rgba(7,26,51,0))', titleColor: '#FFF6E4', titleSize: 15, corner: '#FFC94D' },
    },
    table: { headerBg: 'rgba(27,123,230,0.2)', headerColor: '#FFF6E4', rowHover: 'rgba(255,201,77,0.4)', font: 12 },
    numberStat: { fontSize: 26, color: '#FFC94D', labelColor: '#B8C8E0' },
    chart: { textColor: '#B8C8E0', splitLine: 'rgba(184,200,224,0.2)', legend: '#FFF6E4' },
    button: { primary: '#F59E0B', hover: '#FFC94D' },
  },
  antiPatterns: GLOBAL_ANTI_PATTERNS,
  checklist: GLOBAL_CHECKLIST,
};

/** 智慧工厂 —— 面向智慧工厂场景的行业设计系统 */
const factory_steel: DesignSystem = {
  id: 'factory-steel',
  name: '智慧工厂',
  style: 'factory-steel',
  industry: 'industry',
  keywords: ['智慧工厂', '工厂', '产线', '设备', '制造'],
  tokens: {
    primary: '#38B6FF',
    accent: '#8FD8FF',
    background: '#0A1220',
    panelBg: 'rgba(10,22,38,0.82)',
    headerBg: 'rgba(10,18,32,0.9)',
    textColor: '#EAF4FF',
    textSecondary: '#93A9C4',
    borderColor: '#1C3A5F',
    fontFamily: "'DIN Alternate','PingFang SC','Microsoft YaHei',sans-serif",
    borderRadius: 6,
    glow: 'rgba(143,216,255,0.4)',
    gridLine: 'rgba(147,169,196,0.2)',
    statValue: '#8FD8FF',
    success: '#3DDC97',
    warn: '#F5C34A',
    danger: '#FF5D5D',
    chartPalette: ['#8FD8FF', '#38B6FF', '#4AD991', '#F5C34A', '#F24B6A', '#B28BFF', '#7FD1FF', '#62B6FF', '#FF8FC7', '#3DDC97'],
  },
  gis: {
    base: '#0A1220',
    line: '#8FD8FF',
    lineSelected: '#FFE08A',
    marker: '#38B6FF',
    station: '#F5C34A',
    normal: '#8FD8FF',
    alarm: '#FF5D5D',
  },
  componentBaseline: {
    panel: {
      bg: 'rgba(10,22,38,0.82)',
      border: '#1C3A5F',
      radius: 6,
      titleBar: { h: 36, bg: 'linear-gradient(90deg, rgba(143,216,255,0.4), rgba(7,26,51,0))', titleColor: '#EAF4FF', titleSize: 15, corner: '#8FD8FF' },
    },
    table: { headerBg: 'rgba(27,123,230,0.2)', headerColor: '#EAF4FF', rowHover: 'rgba(143,216,255,0.4)', font: 12 },
    numberStat: { fontSize: 26, color: '#8FD8FF', labelColor: '#93A9C4' },
    chart: { textColor: '#93A9C4', splitLine: 'rgba(147,169,196,0.2)', legend: '#EAF4FF' },
    button: { primary: '#38B6FF', hover: '#8FD8FF' },
  },
  antiPatterns: GLOBAL_ANTI_PATTERNS,
  checklist: GLOBAL_CHECKLIST,
};

/** 预置设计系统注册表（id → DesignSystem），默认科技蓝 */
const REGISTRY: Record<string, DesignSystem> = {
  'tech-blue': techBlue,
  'dark-space': darkSpace,
  'industrial-orange': industrialOrange,
  'traffic-blue': traffic_blue,
  'water-cyan': water_cyan,
  'city-blue': city_blue,
  'agri-green': agri_green,
  'iot-cyan': iot_cyan,
  'power-amber': power_amber,
  'factory-steel': factory_steel,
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
