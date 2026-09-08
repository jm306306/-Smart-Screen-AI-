import { safeValidate, safeValidatePage } from '@ssai/core-schema';
import type { Tool } from './tool.interface';

/**
 * 配置校验工具：质检 Agent 使用
 * 智能适配三种输入：
 *  1. 项目级配置（含 pages 数组）→ projectSchema 校验
 *  2. { projectId, tenantId, name, page } 包裹结构 → 自动聚合成项目配置后校验
 *  3. 单页配置（含 regions）→ pageSchema 校验
 */
export function createConfigValidateTool(): Tool {
  return {
    name: 'config_validate',
    description: '对一份项目/页面配置做 Schema 与绑定完整性校验，返回报告；支持传单页或项目配置',
    schema: {
      type: 'object',
      properties: {
        config: {
          type: 'string',
          description:
            '待校验配置的 JSON 字符串：可传项目级（{id,tenantId,name,pages:[]}）、或 {projectId, page} 包裹单页、或单页对象（含 regions）；兼容直接传对象',
        },
      },
      required: ['config'],
    },
    permission: 'read',
    async execute(_ctx, args) {
      let config = args.config as Record<string, unknown>;
      if (typeof args.config === 'string') {
        try {
          config = JSON.parse(args.config);
        } catch {
          return { pass: false, issues: [{ path: 'config', message: 'config 不是合法 JSON 字符串' }] };
        }
      }
      let target: unknown = config;

      // 含 pages 数组 → 项目级
      if (config && Array.isArray(config.pages)) {
        target = config;
      } else if (config) {
        // 单页或包裹结构
        const page =
          (config.page as unknown) ??
          ((config as { regions?: unknown }).regions ? config : undefined);
        if (page) {
          target = {
            id: (config.projectId as string) ?? (config.id as string) ?? 'proj',
            tenantId: (config.tenantId as string) ?? 'tenant',
            name: (config.name as string) ?? (config.title as string) ?? 'project',
            pages: [page],
          };
        } else {
          return { pass: false, issues: [{ path: 'config', message: '无法识别配置结构：缺少 pages 数组、page 字段或 regions' }] };
        }
      }

      // 单页优先走 pageSchema（错误更精确）
      const pageOnly =
        config && !Array.isArray(config.pages) && !(config as { page?: unknown }).page
          ? ((config as { regions?: unknown }).regions ? config : undefined)
          : undefined;
      if (pageOnly) {
        const pr = safeValidatePage(pageOnly);
        if (pr.ok) return { pass: true, message: '页面配置合法' };
        return {
          pass: false,
          issues: (pr.error as { path: string; message: string }[]).map((i) => ({ path: i.path, message: i.message })),
        };
      }

      const r = safeValidate(target);
      if (r.ok) return { pass: true, message: '配置合法' };
      return {
        pass: false,
        issues: r.error.map((i) => ({ path: i.path.join('.'), message: i.message })),
      };
    },
  };
}
