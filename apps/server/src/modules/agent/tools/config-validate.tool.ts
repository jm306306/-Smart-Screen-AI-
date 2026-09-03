import { safeValidate } from '@isms/core-schema';
import type { Tool } from './tool.interface';

/** 配置校验工具：质检 Agent 使用 */
export function createConfigValidateTool(): Tool {
  return {
    name: 'config_validate',
    description: '对一份项目/页面配置做 Schema 与绑定完整性校验，返回报告',
    schema: {
      type: 'object',
      properties: {
        config: { type: 'object', description: '待校验的项目配置' },
      },
      required: ['config'],
    },
    permission: 'read',
    async execute(_ctx, args) {
      const r = safeValidate(args.config);
      if (r.ok) return { pass: true, message: '配置合法' };
      return {
        pass: false,
        issues: r.error.map((i) => ({ path: i.path.join('.'), message: i.message })),
      };
    },
  };
}
