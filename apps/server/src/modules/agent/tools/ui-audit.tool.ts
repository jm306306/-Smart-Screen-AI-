import { auditPage, getDesignSystem, listDesignSystems } from '@ssai/core-schema';
import type { Tool } from './tool.interface';

/** UI 审校工具（Phase 2）：生成页面配置后自动做设计系统合规审计 */
export function createUiAuditTool(): Tool {
  return {
    name: 'ui_audit',
    description:
      '对页面配置做 UI 质量审校（设计系统约束）：主题/布局/绑定/颜色/圆角/间距/反模式，输出评分与问题清单。config_generate 之后必须调用，不通过则修正。',
    schema: {
      type: 'object',
      properties: {
        config: { type: 'string', description: '待审校页面配置的 JSON 字符串（必填）' },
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
          ],
          description: '设计系统 id（缺省从 config.theme 推断，再缺省 tech-blue）',
        },
      },
      required: ['config'],
    },
    permission: 'read',
    async execute(_ctx, args) {
      let cfg: unknown = args.config;
      if (typeof args.config === 'string') {
        try {
          cfg = JSON.parse(args.config);
        } catch {
          return { ok: true, designSystem: getDesignSystem(args.style ? String(args.style) : undefined).id, pass: false, score: 0, issues: [{ severity: 'error', rule: 'json-parse', message: 'config 不是合法 JSON 字符串', path: 'config' }] };
        }
      }
      const report = auditPage(cfg, args.style ? String(args.style) : undefined);
      return {
        ok: true,
        designSystem: getDesignSystem(args.style ? String(args.style) : undefined).id,
        available: listDesignSystems().map((a) => a.id),
        ...report,
      };
    },
  };
}
