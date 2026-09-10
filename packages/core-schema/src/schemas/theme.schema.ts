/**
 * 主题 Schema
 * Design Token 驱动的大屏换肤。
 */
import { z } from 'zod';

export const themeSchema = z.object({
  id: z.string().describe('主题 key，如 pipeline-blue'),
  name: z.string().describe('主题名称'),
  tokens: z.object({
    primary: z.string().describe('主色'),
    accent: z.string().describe('强调色'),
    background: z.string().describe('大屏背景色（支持 CSS 渐变，如 linear-gradient(...)）'),
    panelBg: z.string().describe('面板背景色'),
    textColor: z.string().describe('主文本色'),
    textSecondary: z.string().describe('次文本色'),
    borderColor: z.string().describe('边框色'),
    fontFamily: z.string().optional(),
    borderRadius: z.number().default(8),
    /* ---- 自由设计扩展 Token（AI 自由设计模式使用，缺省继承基础值） ---- */
    backgroundImage: z.string().optional().describe('背景图/装饰 URL 或渐变叠加，如 url(...) / radial-gradient(...)'),
    titleColor: z.string().optional().describe('大屏主标题颜色'),
    headerGradient: z.string().optional().describe('面板标题栏渐变，如 linear-gradient(90deg, rgba(57,214,246,0.35), transparent)'),
    panelOpacity: z.number().min(0).max(1).optional().describe('面板透明度 0~1'),
    panelShadow: z.string().optional().describe('面板阴影，如 0 10px 32px rgba(0,0,0,0.55)'),
    panelRadius: z.number().optional().describe('面板圆角'),
    glowColor: z.string().optional().describe('发光/辉光色，用于标题与关键数字'),
    chartPalette: z.array(z.string()).optional().describe('图表色板（ECharts color 数组）'),
    panelBackgroundImage: z.string().optional().describe('模块面板背景图 URL（缺省用平台 le5le 材质图 /le5le-panel.png；换图=换 URL，支持 http(s) 或 / 开头本地路径）'),
    panelBackgroundSize: z.enum(['cover', 'stretch', 'repeat']).optional().describe('面板背景图渲染：cover 等比缩放不拉伸(默认推荐) / stretch 拉伸铺满 / repeat 原尺寸平铺'),
  }),
});

export type ThemeConfig = z.infer<typeof themeSchema>;
