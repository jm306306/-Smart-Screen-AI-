import { getDesignSystem, listDesignSystems } from '@ssai/core-schema';
import type { Tool } from './tool.interface';

/** 设计系统生成/检索工具 —— AI 生成页面前第一步调用，注入设计约束 */
export function createDesignSystemTool(): Tool {
  return {
    name: 'design_system',
    description:
      '检索大屏设计系统（主题Token/图表色板/GIS配色/反模式/交付清单）。生成任何页面配置前必须先调用；按用户行业/风格选 style，缺省科技蓝 tech-blue。',
    schema: {
      type: 'object',
      properties: {
        style: {
          type: 'string',
          enum: [
            'tech-blue',
            'dark-space',
            'industrial-orange',
            'traffic-blue',
            'water-cyan',
            'city-blue',
            'agri-green',
            'iot-cyan',
            'power-amber',
            'factory-steel',
            'gov-gold',
            'night-black',
          ],
          description:
            '设计风格：tech-blue 科技蓝(默认)/dark-space 深空黑/industrial-orange 工业橙；行业主题：traffic-blue 智慧交通/water-cyan 智慧水务/city-blue 智慧城市/agri-green 智慧农业/iot-cyan 智慧物联/power-amber 电力能源/factory-steel 智慧工厂/gov-gold 政务金/night-black 深空黑 Pro',
        },
      },
      required: [],
    },
    permission: 'read',
    async execute(_ctx, args) {
      const ds = getDesignSystem(args.style ? String(args.style) : undefined);
      const all = listDesignSystems();
      // 精简返回体量（避免过长 tool_result 撑大下一轮上下文导致 LLM 首 token 慢）：
      // 只给关键 Token + 色板 + GIS 配色，反模式/基线按需由 skill 约束兜底
      return {
        ok: true,
        selected: { id: ds.id, name: ds.name, style: ds.style, industry: ds.industry },
        available: all.map((a) => `${a.id}（${a.name}）`),
        usage: `将页面配置的 theme 设为 "${ds.id}"；组件配色/间距/圆角严格按设计系统；图表取色只允许 chartPalette；GIS 用 gis 配色；交付前逐项核对 checklist。`,
        designSystem: {
          tokens: {
            primary: ds.tokens.primary,
            accent: ds.tokens.accent,
            background: ds.tokens.background,
            panelBg: ds.tokens.panelBg,
            textColor: ds.tokens.textColor,
            textSecondary: ds.tokens.textSecondary,
            borderColor: ds.tokens.borderColor,
            borderRadius: ds.tokens.borderRadius,
            glow: ds.tokens.glow,
            statValue: ds.tokens.statValue,
            success: ds.tokens.success,
            warn: ds.tokens.warn,
            danger: ds.tokens.danger,
          },
          chartPalette: ds.tokens.chartPalette,
          gis: ds.gis,
        },
      };
    },
  };
}
