/**
 * Smart-Screen-AI · MCP Server（系统 MCP 化）
 * ---------------------------------------------------------------
 * 把「AI Agent 驱动的智慧大屏可视化中台」能力封装为 MCP Server，
 * 外部工具 / CI / 其他 Agent（Claude Desktop、Cursor、豆包工作流等）
 * 可通过标准 Model Context Protocol 直接调用：
 *   - list_industry_templates  列出行业模板目录
 *   - match_industry_template  按关键词命中行业模板
 *   - generate_screen_page     用行业模板确定性生成首页/页面配置
 *   - search_assets            检索资产库（组件/接口/主题/页面模式/行业模板）
 *   - validate_page            页面配置自检（结构/区域/组件/中心区）
 * ---------------------------------------------------------------
 * 独立进程入口（不依赖 Nest DI）：assets/industry-templates 均为轻量复用。
 * 启动：
 *   node dist/mcp/mcp-server.js            # stdio 模式（MCP 客户端标准接入）
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  matchIndustryTemplate,
  listIndustryTemplates,
  INDUSTRY_FALLBACK,
} from '../modules/agent/templates/industry-templates.js';
import { AssetsService } from '../modules/assets/assets.service.js';

const REGISTERED_ZONES = new Set(['left', 'left-top', 'left-bottom', 'right', 'right-top', 'right-bottom', 'center', 'bottom', 'bottom-left', 'bottom-right']);
const REGISTERED_COMPONENTS = new Set([
  'FreeStatCard', 'FreeChart', 'FreeTable', 'FreeText', 'FreeImage', 'FreeList',
  'GisFactory3D', 'GisCity3D', 'PipelineMap', 'FreeMap',
]);

const server = new McpServer({
  name: 'smart-screen-ai',
  version: '1.0.0',
});

const assets = new AssetsService();

function text(content: string) {
  return { content: [{ type: 'text' as const, text: content }] };
}

/** 确定性页面组装：行业模板骨架 → 可落库 page 配置（非 AI 生成，纯模板化） */
function buildPageFromTemplate(
  tpl: ReturnType<typeof matchIndustryTemplate> | undefined,
  overrides: { pageId?: string; title?: string; menuKey?: string; pageSize?: number },
) {
  const base = tpl ?? INDUSTRY_FALLBACK;
  const home = base.home ?? (base as unknown as { home?: Record<string, unknown> }).home;
  const regions = Array.isArray(home?.regions)
    ? JSON.parse(JSON.stringify(home.regions)) as Array<Record<string, unknown>>
    : [];
  const size = overrides.pageSize ?? 0;
  const finalRegions = size > 0 ? regions.slice(0, size) : regions;
  // 非 center 区域缺 binding 时补 mock REST 绑定，保证可渲染
  for (const r of finalRegions) {
    const zone = String(r.zone ?? '');
    if (zone !== 'center' && !r.binding) {
      const comp = String(r.component ?? '');
      const title = String(r.title ?? '');
      r.binding = { type: 'rest', url: `/api/mock/${base.key}/${title}`, method: 'GET', mock: true };
      if (comp === 'FreeTable' || comp === 'FreeList') {
        r.binding = { type: 'rest', url: `/api/mock/${base.key}/${title}/list`, method: 'GET', mock: true };
      }
    }
    if (!r.id) r.id = `m-${Math.random().toString(36).slice(2, 8)}`;
  }
  const menu = Array.isArray(base.menu) ? base.menu : [{ key: 'home', label: base.name, icon: 'mdi:home' }];
  return {
    id: overrides.pageId ?? `page-${base.key}-home`,
    title: overrides.title ?? base.name,
    menuKey: overrides.menuKey ?? 'home',
    layout: base.layout,
    ratio: base.ratio,
    theme: base.theme,
    industry: base.industry,
    menu,
    regions: finalRegions,
  };
}

// --------------------------------------------------------------- tools

/**
 * registerTool 的类型包装
 * MCP SDK 对 zod schema 做泛型推导时，参数较复杂的工具会触发 TS2589（类型实例化过深），
 * 并连带把 handler 的参数推成 ShapeOutput<...> 导致 TS2339。工具本身是运行时校验的，
 * 这里收窄成统一的函数签名，避免每个工具都写一遍 @ts-expect-error。
 */
const registerTool = server.registerTool.bind(server) as unknown as (
  name: string,
  meta: { title: string; description: string; inputSchema: unknown },
  handler: (args: Record<string, any>) => unknown,
) => void;


registerTool(
  'list_industry_templates',
  {
    title: '列出行业模板目录',
    description:
      '列出装配中台已内置的全部行业模板（智慧交通/智慧水务/智慧城市/智慧农业/油气/电力工厂等），返回 key/name/industry/theme/layout/ratio/描述，供外部选择行业骨架。',
    inputSchema: z.object({
      keyword: z.string().optional().describe('按行业关键词过滤，如 交通/水务/城市'),
    }),
  },
  async ({ keyword }) => {
    const all = listIndustryTemplates();
    const list = keyword ? all.filter((t) => `${t.name}${t.industry.join('')}${t.key}`.includes(keyword)) : all;
    return text(
      JSON.stringify(
        { total: list.length, templates: list.map((t) => ({ key: t.key, name: t.name, industry: t.industry, theme: t.theme, layout: t.layout, ratio: t.ratio, description: t.description })) },
        null,
        2,
      ),
    );
  },
);

registerTool(
  'match_industry_template',
  {
    title: '命中行业模板',
    description:
      '按自然语言关键词命中行业模板（如"做一套智慧交通管控大屏"→ traffic），返回模板骨架信息（theme/layout/ratio/menu/中心区组件），供生成页面时确定主题与布局。',
    inputSchema: z.object({
      keyword: z.string().describe('行业关键词或一句话需求'),
    }),
  },
  async ({ keyword }) => {
    const hit = matchIndustryTemplate(keyword);
    const base = hit ?? INDUSTRY_FALLBACK;
    const home = base.home ?? {};
    const center = (Array.isArray(home.regions) ? home.regions : []).find((r) => (r as { zone?: string }).zone === 'center');
    return text(
      JSON.stringify(
        {
          matched: !!hit,
          key: base.key,
          name: base.name,
          industry: base.industry,
          theme: base.theme,
          layout: base.layout,
          ratio: base.ratio,
          projectName: base.projectName,
          menu: base.menu,
          center: center ?? null,
        },
        null,
        2,
      ),
    );
  },
);

registerTool(
  'generate_screen_page',
  {
    title: '生成大屏页面配置',
    description:
      '用行业模板确定性生成页面配置（page JSON）：选择行业关键词 + 页面类型（首页/运行监视/视频监视/设备诊断/综合安防等），返回可直接落库渲染的完整 page 配置（含主题/布局/菜单/左右下区域组件与 mock 接口绑定）。非 AI 生成，稳定可复现。',
    inputSchema: z.object({
      industry: z.string().describe('行业关键词，如 智慧交通/水务/城市/油气'),
      pageType: z
        .enum(['home', 'overview', 'operation', 'video', 'diagnosis', 'security'])
        .optional()
        .describe('页面类型：home 首页/overview 总览/operation 运行监视/video 视频监视/diagnosis 设备诊断/security 综合安防'),
      title: z.string().optional().describe('自定义页面标题，默认取模板名'),
      regionLimit: z.number().int().min(0).max(24).optional().describe('限制区域数量（0 表示全部）'),
    }),
  },
  async ({ industry, pageType, title, regionLimit }) => {
    const tpl = matchIndustryTemplate(industry);
    if (!tpl) return text(JSON.stringify({ ok: false, message: `未命中行业模板：${industry}（可用 list_industry_templates 查看全部）` }));
    const menu = Array.isArray(tpl.menu) ? tpl.menu : [];
    const key = pageType ?? 'home';
    const menuItem = menu.find((m) => (m as { key?: string }).key === key);
    const page = buildPageFromTemplate(tpl, {
      pageId: `page-${tpl.key}-${key}`,
      title: title ?? (menuItem ? (menuItem as { label?: string }).label : tpl.name),
      menuKey: key,
      pageSize: regionLimit,
    });
    return text(JSON.stringify({ ok: true, template: tpl.key, page }, null, 2));
  },
);

registerTool(
  'search_assets',
  {
    title: '检索资产库',
    description:
      '检索装配中台资产库：组件（component）/接口（contract）/主题（theme）/页面模式（case）/行业模板（template），可按行业/模块/关键词过滤，供生成页面时复用已沉淀资产。',
    inputSchema: z.object({
      category: z.enum(['component', 'contract', 'theme', 'module', 'case', 'env', 'auth', 'template']).optional().describe('资产类别'),
      keyword: z.string().optional().describe('关键词，支持空格/逗号分词'),
      industry: z.string().optional().describe('行业过滤'),
      module: z.string().optional().describe('模块过滤（如 device-diagnosis）'),
      tenantId: z.string().optional().describe('租户，默认 local-bjgd'),
      limit: z.number().int().min(1).max(50).optional().describe('返回条数上限'),
    }),
  },
  async (args) => {
    const list = assets.search(args.category, args.keyword, args.module, args.tenantId ?? 'local-bjgd', args.industry);
    const out = list.slice(0, args.limit ?? 20).map((a) => ({
      id: a.id, category: a.category, name: a.name, module: a.module,
      industry: a.industry ?? null, tags: (a.tags ?? []).slice(0, 6),
      payload: a.payload ?? null,
    }));
    return text(JSON.stringify({ total: list.length, assets: out }, null, 2));
  },
);

registerTool(
  'validate_page',
  {
    title: '页面配置自检',
    description:
      '对页面配置做结构自检：区域 zone 是否合法、组件是否在注册表、中心区是否必选、binding 是否完整，返回 pass/issues 报告，供生成或改稿后校验。',
    inputSchema: z.object({
      page: z.any().describe('待校验的 page 配置 JSON'),
    }),
  },
  async ({ page }) => {
    const issues: Array<{ severity: string; message: string }> = [];
    if (!page || typeof page !== 'object') return text(JSON.stringify({ pass: false, issues: [{ severity: 'error', message: 'page 不是合法对象' }] }));
    if (!page.id || !page.title) issues.push({ severity: 'error', message: '缺少 id 或 title' });
    const regions = Array.isArray(page.regions) ? page.regions : [];
    if (!regions.length) issues.push({ severity: 'error', message: 'regions 为空' });
    let hasCenter = false;
    for (const r of regions) {
      const zone = String(r.zone ?? '');
      if (!REGISTERED_ZONES.has(zone)) issues.push({ severity: 'warn', message: `未知区域 zone=${zone}（组件 ${r.component}）` });
      if (zone === 'center') hasCenter = true;
      const comp = String(r.component ?? '');
      if (!REGISTERED_COMPONENTS.has(comp)) issues.push({ severity: 'warn', message: `组件未注册：${comp}（zone=${zone}）` });
      if (!r.binding && zone !== 'center') issues.push({ severity: 'warn', message: `非中心区 ${comp} 缺少 binding` });
    }
    if (!hasCenter) issues.push({ severity: 'error', message: '缺少中心区（center）组件' });
    if (!page.theme) issues.push({ severity: 'warn', message: '未指定主题 theme' });
    const errors = issues.filter((i) => i.severity === 'error').length;
    return text(JSON.stringify({ pass: errors === 0, score: Math.max(0, 100 - issues.length * 10), issues }, null, 2));
  },
);

// --------------------------------------------------------------- 启动

const transport = new StdioServerTransport();
// 顶层 await 在 CommonJS 下不合法：用 void + 回调启动，进程仍在 stdio 上保持连接
void server.connect(transport).then(() => {
  // eslint-disable-next-line no-console
  console.error('[mcp] stdio transport connected');
});
// eslint-disable-next-line no-console
console.error(
  '[mcp] Smart-Screen-AI MCP Server ready (stdio) — tools: list_industry_templates / match_industry_template / generate_screen_page / search_assets / validate_page',
);
