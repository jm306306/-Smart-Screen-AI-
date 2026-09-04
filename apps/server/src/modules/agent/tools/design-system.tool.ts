import { getDesignSystem, listDesignSystems } from '@ssai/core-schema';
import type { Tool } from './tool.interface';

/** 设计系统生成/检索工具 —— AI 生成页面前第一步调用，注入设计约束 */
export function createDesignSystemTool(): Tool {
  return {
    name: 'design_system',
    description:
      '检索大屏设计系统（主题Token/图表色板/GIS配色/组件基线/反模式/交付清单）。生成任何页面配置前必须先调用，缺省科技蓝 tech-blue。',
    schema: {
      type: 'object',
      properties: {
        style: {
          type: 'string',
          enum: ['tech-blue', 'dark-space', 'industrial-orange'],
          description: '设计风格，缺省 tech-blue（科技蓝）',
        },
      },
      required: [],
    },
    permission: 'read',
    async execute(_ctx, args) {
      const ds = getDesignSystem(args.style ? String(args.style) : undefined);
      const all = listDesignSystems();
      return {
        ok: true,
        selected: { id: ds.id, name: ds.name, style: ds.style },
        available: all.map((a) => `${a.id}（${a.name}）`),
        usage: `将页面配置的 theme 设为 "${ds.id}"；组件配色/间距/圆角严格按 componentBaseline；图表取色只允许 chartPalette；GIS 用 gis 配色；逐条遵守 antiPatterns；交付前逐项核对 checklist。`,
        designSystem: {
          tokens: ds.tokens,
          chartPalette: ds.tokens.chartPalette,
          gis: ds.gis,
          componentBaseline: ds.componentBaseline,
          antiPatterns: ds.antiPatterns,
          checklist: ds.checklist,
        },
      };
    },
  };
}
