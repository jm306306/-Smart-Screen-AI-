import { validatePage } from '@ssai/core-schema';
import type { Tool } from './tool.interface';

export interface ConfigServicePort {
  savePage(tenantId: string, projectId: string, page: unknown): Promise<{ id: string }>;
}

/** 生成页面配置工具：AI 按模块清单产出结构化页面配置 */
export function createConfigGenerateTool(service: ConfigServicePort): Tool {
  return {
    name: 'config_generate',
    description: '根据模块清单生成大屏页面配置（JSON），并做 Schema 校验',
    schema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        page: {
          type: 'object',
          description: '页面配置对象（含 regions 模块列表）',
        },
      },
      required: ['projectId', 'page'],
    },
    permission: 'write',
    async execute(ctx, args) {
      const page = validatePage(args.page); // 强校验，防 AI 幻觉
      const saved = await service.savePage(ctx.tenantId, String(args.projectId), page);
      return { ok: true, id: saved.id, message: '页面配置已生成并通过 Schema 校验' };
    },
  };
}
