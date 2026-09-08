import type { Tool } from './tool.interface';

export interface AssetRepo {
  search(category: string, keyword?: string, module?: string, tenantId?: string): Promise<unknown[]>;
}

/** 资产检索工具：让 AI 查组件/接口/主题/模块资产 */
export function createAssetSearchTool(repo: AssetRepo): Tool {
  return {
    name: 'asset_search',
    description: '检索大屏资产库中的组件、接口契约、主题、业务模块、历史案例',
    schema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['component', 'contract', 'theme', 'module', 'case'],
          description: '资产类别',
        },
        keyword: { type: 'string', description: '关键词' },
        module: { type: 'string', description: '业务模块，如 device-diagnosis' },
      },
      required: ['category'],
    },
    permission: 'read',
    async execute(ctx, args) {
      const list = await repo.search(String(args.category), args.keyword as string, args.module as string, ctx.tenantId);
      // 结果裁剪：只返回关键字段，避免撑爆 Context（Context 第 1 层压缩）
      return { total: list.length, items: list.slice(0, 20) };
    },
  };
}
