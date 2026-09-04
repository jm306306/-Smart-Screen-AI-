/**
 * 设计系统 Schema —— UI 智能层核心
 * 借鉴 ui-ux-pro-max-skill 的"检索→推理→设计系统→反模式→交付清单"机制，
 * 针对工业大屏可视化定制：深色科技风、GIS、ECharts、高信息密度。
 *
 * 用途：AI 生成页面配置前，先取一套设计系统（主题 Token + 图表色板 + GIS 配色 +
 * 组件视觉基线 + 反模式清单 + 交付清单），注入生成约束；导出时按 tokens 渲染主题文件。
 */
import { z } from 'zod';

/** 大屏扩展主题 Token（含图表/GIS/语义色，供前端 theme-manager 与导出主题渲染） */
export const screenTokensSchema = z.object({
  primary: z.string().describe('主色（科技蓝）'),
  accent: z.string().describe('强调色（青色/光效）'),
  background: z.string().describe('大屏背景色'),
  panelBg: z.string().describe('面板背景色'),
  headerBg: z.string().describe('顶部/标题栏背景色'),
  textColor: z.string().describe('主文本色'),
  textSecondary: z.string().describe('次文本色'),
  borderColor: z.string().describe('边框色'),
  fontFamily: z.string().describe('字体栈（数字建议 DIN 类字体）'),
  borderRadius: z.number().describe('基础圆角'),
  glow: z.string().describe('光晕/辉光色'),
  gridLine: z.string().describe('图表网格线色'),
  statValue: z.string().describe('大数字/指标值色'),
  success: z.string().describe('成功/正常语义色'),
  warn: z.string().describe('警告语义色'),
  danger: z.string().describe('告警/危险语义色'),
  chartPalette: z.array(z.string()).describe('ECharts 系列色板（按序取色）'),
});

export const designSystemSchema = z.object({
  id: z.string().describe('设计系统 key，如 tech-blue'),
  name: z.string().describe('设计系统名称，如 科技蓝'),
  style: z.string().describe('风格家族：tech-blue / dark-space / industrial-orange'),
  industry: z.string().optional().describe('面向行业，默认 industrial'),
  keywords: z.array(z.string()).optional().describe('风格关键词，用于检索'),
  tokens: screenTokensSchema.describe('主题 Token（换客户=换 Token）'),
  gis: z
    .object({
      base: z.string(),
      line: z.string(),
      lineSelected: z.string(),
      marker: z.string(),
      station: z.string(),
      normal: z.string(),
      alarm: z.string(),
    })
    .describe('GIS 地图配色'),
  componentBaseline: z
    .object({
      panel: z.object({
        bg: z.string(),
        border: z.string(),
        radius: z.number(),
        titleBar: z.object({
          h: z.number(),
          bg: z.string(),
          titleColor: z.string(),
          titleSize: z.number(),
          corner: z.string(),
        }),
      }),
      table: z.object({
        headerBg: z.string(),
        headerColor: z.string(),
        rowHover: z.string(),
        font: z.number(),
      }),
      numberStat: z.object({ fontSize: z.number(), color: z.string(), labelColor: z.string() }),
      chart: z.object({ textColor: z.string(), splitLine: z.string(), legend: z.string() }),
      button: z.object({ primary: z.string(), hover: z.string() }),
    })
    .describe('组件视觉基线（面板/表格/大数字/图表/按钮）'),
  antiPatterns: z.array(z.string()).describe('反模式清单（AI 味黑名单，生成时禁止）'),
  checklist: z.array(z.string()).describe('交付前检查清单'),
});

export type ScreenTokens = z.infer<typeof screenTokensSchema>;
export type DesignSystem = z.infer<typeof designSystemSchema>;
export type GisPalette = z.infer<typeof designSystemSchema>['gis'];
export type ComponentBaseline = z.infer<typeof designSystemSchema>['componentBaseline'];
