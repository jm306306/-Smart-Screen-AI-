import type { Tool } from './tool.interface';

/**
 * 行业模板仓库端口：由 AssetsService 实现。
 * list：列出行业模板资产；sink：把一套行业骨架登记为模板资产（幂等）。
 */
export interface TemplateRepo {
  listIndustryTemplates(tenantId?: string, industry?: string, keyword?: string): Promise<unknown[]>;
  sinkIndustryTemplate(tpl: Record<string, unknown>, tenantId: string): Promise<{ asset: unknown; created: boolean }>;
}

/**
 * P1 · 行业模板工具：让 AI 一键把"本行业这套项目骨架"沉淀为行业模板资产，
 * 下次同类行业项目直接复用（越用越聪明）。也可检索已有行业模板。
 */
export function createIndustryTemplateTool(repo: TemplateRepo): Tool {
  return {
    name: 'industry_template',
    description:
      '行业模板资产：list 列出已沉淀的行业模板（可按行业/关键词过滤）；sink 把当前这套行业项目骨架（主题/布局/配比/菜单/首页）一键沉淀为行业模板资产，供同行业项目复用',
    schema: {
      type: 'object',
      properties: {
        operation: { type: 'string', enum: ['list', 'sink'], description: '操作类型' },
        industry: { type: 'string', description: '行业过滤（list 用）：traffic/water/city/agri/power/gas/oil/…' },
        keyword: { type: 'string', description: '关键词过滤（list 用）' },
        template: {
          type: 'object',
          description: '待沉淀的行业模板（sink 用）：{key,name,industry[],theme,layout,ratio,menu[],projectName,home}',
        },
      },
      required: ['operation'],
    },
    permission: 'read',
    async execute(ctx, args) {
      const op = String(args.operation ?? 'list');
      if (op === 'sink') {
        const tpl = (args.template ?? {}) as Record<string, unknown>;
        if (!tpl.key || !tpl.name) {
          return { ok: false, message: 'sink 需要 template.key 与 template.name（如 {key:"water",name:"智慧水务",theme:"water-cyan",...}）' };
        }
        const r = await repo.sinkIndustryTemplate(tpl, ctx.tenantId);
        return {
          ok: true,
          created: r.created,
          asset: { id: (r.asset as { id?: string })?.id, name: (r.asset as { name?: string })?.name, category: 'template' },
          message: r.created ? `行业模板「${String(tpl.name)}」已沉淀进资产库，下次同行业项目可一键复用` : `行业模板「${String(tpl.name)}」已存在，已合并更新`,
        };
      }
      // list
      const list = await repo.listIndustryTemplates(ctx.tenantId, args.industry as string, args.keyword as string);
      const slim = list.map((a) => {
        const p = (a as { payload?: Record<string, unknown> })?.payload ?? {};
        return {
          key: p.key ?? '',
          name: (a as { name?: string })?.name ?? '',
          industry: p.industry ?? [],
          theme: p.theme ?? '',
          layout: p.layout ?? '',
          ratio: p.ratio ?? '',
          projectName: p.projectName ?? '',
          description: p.description ?? '',
          menu: Array.isArray(p.menu) ? (p.menu as Array<{ key: string; label: string }>).map((m) => m.label) : [],
        };
      });
      return { total: list.length, items: slim.slice(0, 30) };
    },
  };
}
