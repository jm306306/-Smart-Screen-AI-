import { Module } from '@nestjs/common';
import { QueryEngine } from './query-engine/query-engine';
import { ToolRegistry } from './tools/tool-registry';
import { SkillLoader } from './skills/skill-loader';
import { SessionService } from './session/session.service';
import { ContextCompressor } from './context/context-compressor';
import { MemoryService } from './memory/memory.service';
import { PermissionService } from './permission/permission.service';
import { HookService } from './hook/hook.service';
import { SubAgentService } from './subagent/subagent.service';
import { CommandService } from './command/command.service';
import { McpServer } from './mcp/mcp-server';
import { AgentService } from './agent.service';
import { AgentController } from './agent.controller';
import { AssetsService } from '../assets/assets.service';
import { ConfigsService } from '../configs/configs.service';
import { ViteConfigGenerator } from '../configs/vite-config.generator';
import { SecurityModule } from '../security/security.module';
import { SecurityService } from '../security/security-scan.service';
import { AssetsModule } from '../assets/assets.module';
import { ConfigsModule } from '../configs/configs.module';
import { createToolsBundle } from './tools/index.tools';
import { createIndustryTemplateTool } from './tools/industry-template.tool';
import type { ViteConfigPort } from './tools/vite-config.tool';
import { DoubaoProvider, KimiProvider } from './query-engine/providers';
import { LlmProviderRegistry } from './query-engine/providers/registry';
import { createPreDeployHook } from './hook/hooks/pre-deploy.hook';
import { AssemblePipeline } from './pipeline/assemble.pipeline';
import { PipelineRunner } from './pipeline/pipeline-runner';
import { PipelineController } from './pipeline/pipeline.controller';
import type { LlmProvider } from './query-engine/query-engine.interface';
import { MockLlmProvider } from './query-engine/query-engine';
import type { EnvRepoPort } from './tools/env-query.tool';
import type { AuthRepoPort } from './tools/auth-query.tool';
import type { TemplateRepo } from './tools/industry-template.tool';

@Module({
  // 复用 AssetsModule/ConfigsModule 导出的单例，避免 Agent 侧另起实例导致数据不同步
  imports: [SecurityModule, AssetsModule, ConfigsModule],
  controllers: [AgentController, PipelineController],
  providers: [
    ToolRegistry,
    SkillLoader,
    SessionService,
    ContextCompressor,
    MemoryService,
    PermissionService,
    HookService,
    SubAgentService,
    CommandService,
    McpServer,
    AgentService,
    AssemblePipeline,
    {
      provide: PipelineRunner,
      useFactory: (a: AssemblePipeline) => new PipelineRunner(a.handlers()),
      inject: [AssemblePipeline],
    },
    {
      provide: 'ASSET_REPO',
      useFactory: (a: AssetsService) => ({
        search: (category: string, keyword?: string, module?: string) => a.search(category, keyword, module),
      }),
      inject: [AssetsService],
    },
    {
      provide: 'CONFIG_PORT',
      useFactory: (c: ConfigsService) => ({
        savePage: (tenantId: string, projectId: string, page: unknown) => c.savePage(tenantId, projectId, page),
      }),
      inject: [ConfigsService],
    },
    {
      provide: 'CONTRACT_REPO',
      useFactory: (a: AssetsService) => ({
        findByModule: (module: string) => a.findContractsByModule(module),
      }),
      inject: [AssetsService],
    },
    {
      provide: 'VITE_CONFIG_PORT',
      useFactory: (gen: ViteConfigGenerator) => ({
        render: (build: unknown) => ({
          filename: 'vite.config.js',
          content: gen.render(build as never),
          env: gen.renderEnv((build as { env?: Record<string, string> })?.env ?? {}),
        }),
      }),
      inject: [ViteConfigGenerator],
    },
    {
      provide: 'ENV_REPO',
      useFactory: (a: AssetsService) => ({
        listEnvs: (projectId: string) =>
          a.findEnvsByProject(projectId).map((e) => ({ id: e.id, name: e.name, description: e.description })),
        resolveEnv: (projectId: string, envName: string) => {
          const env = a.resolveEnvTargets(projectId, envName);
          if (!env) return { ok: false as const, message: `未找到环境：${envName}（项目 ${projectId}）` };
          return {
            ok: true as const,
            env: { name: env.name, targets: env.targets },
            proxy: a.envToProxyRules(env),
          };
        },
      }),
      inject: [AssetsService],
    },
    {
      provide: 'TEMPLATE_REPO',
      useFactory: (a: AssetsService) => ({
        listIndustryTemplates: (tenantId?: string, industry?: string, keyword?: string) => a.listIndustryTemplates(tenantId, industry, keyword),
        sinkIndustryTemplate: (tpl: Record<string, unknown>, tenantId: string) => a.sinkIndustryTemplate(tpl, tenantId),
      }),
      inject: [AssetsService],
    },
    {
      provide: 'AUTH_REPO',
      useFactory: (a: AssetsService) => ({
        resolveAuthEndpoints: (projectId: string, envName: string) => a.resolveAuthEndpoints(projectId, envName),
      }),
      inject: [AssetsService],
    },
    {
      provide: 'BUSINESS_TOOLS',
      useFactory: (
        assetRepo: never,
        configPort: never,
        contractRepo: never,
        security: SecurityService,
        viteConfigPort: never,
        envRepo: EnvRepoPort,
        authRepo: AuthRepoPort,
        templateRepo: TemplateRepo,
      ) => createToolsBundle(assetRepo, configPort, contractRepo, security, viteConfigPort, envRepo, authRepo, templateRepo),
      inject: ['ASSET_REPO', 'CONFIG_PORT', 'CONTRACT_REPO', SecurityService, 'VITE_CONFIG_PORT', 'ENV_REPO', 'AUTH_REPO', 'TEMPLATE_REPO'],
    },
    // LLM Provider 注册表：同时持有 mock/doubao/kimi（多 LLM 对比）；无 key 自动回退 mock
    {
      provide: LlmProviderRegistry,
      useFactory: () => new LlmProviderRegistry(),
    },
    {
      provide: QueryEngine,
      useFactory: (registry: LlmProviderRegistry) => new QueryEngine(registry),
      inject: [LlmProviderRegistry],
    },
    {
      provide: 'TOOL_BOOTSTRAP',
      useFactory: (
        registry: ToolRegistry,
        hooks: HookService,
        tools: ReturnType<typeof createToolsBundle>,
        mcp: McpServer,
        security: SecurityService,
        viteConfigPort: ViteConfigPort,
        envRepo: EnvRepoPort,
        authRepo: AuthRepoPort,
        templateRepo: TemplateRepo,
        skills: SkillLoader,
      ) => {
        registry.registerMany(tools);
        // 发布前安全门禁（AppSec）：存在 critical/high 漏洞阻断部署
        hooks.register(createPreDeployHook(security));
        // 对外能力（MCP 标准化暴露）
        mcp.registerTool('ssai.security_scan', (args) =>
          security.scan({
            tenantId: String(args.tenantId ?? ''),
            projectId: String(args.projectId),
            target: String(args.target),
            strategy: args.strategy ? String(args.strategy) : undefined,
          }),
        );
        mcp.registerTool('ssai.generate_vite_config', async (args) => viteConfigPort.render(args.build));
        mcp.registerTool('ssai.env_targets_resolve', async (args) => {
          const r = envRepo.resolveEnv(String(args.projectId), String(args.envName));
          return r.ok ? { ok: true, env: r.env?.name, proxy: r.proxy } : { ok: false, message: r.message };
        });
        mcp.registerTool('ssai.auth_resolve', async (args) => {
          const r = authRepo.resolveAuthEndpoints(String(args.projectId), String(args.envName));
          return r ? { ok: true, loginBase: r.loginBase, endpoints: r.endpoints, authEnv: r.authEnv, token: r.token } : { ok: false, message: '未找到登录契约' };
        });
        // P2 · 行业模板对外能力（list / sink）：外部 Agent / IDE / CI 可直接调用生成行业大屏
        const industryTool = createIndustryTemplateTool(templateRepo);
        mcp.registerTool('ssai.industry_template', async (args) => industryTool.execute(
          { tenantId: String(args.tenantId ?? 'local-bjgd'), projectId: String(args.projectId ?? '') } as never,
          { operation: String(args.operation ?? 'list'), key: args.key ? String(args.key) : undefined, name: args.name ? String(args.name) : undefined, industry: Array.isArray(args.industry) ? args.industry.map(String) : undefined, home: (args.home as Record<string, unknown>) ?? undefined },
        ));
        // P2 · 技能清单查询：外部 Agent 可枚举本平台技能
        mcp.registerTool('ssai.list_skills', async () => ({ ok: true, skills: skills.list().map((s) => ({ name: s.name, description: s.description, triggers: s.triggers })) }));
        return { ok: true, count: tools.length, hooks: 1, mcp: 6 };
      },
      inject: [ToolRegistry, HookService, 'BUSINESS_TOOLS', McpServer, SecurityService, 'VITE_CONFIG_PORT', 'ENV_REPO', 'AUTH_REPO', 'TEMPLATE_REPO', SkillLoader],
    },
  ],
  exports: [AgentService, QueryEngine, ToolRegistry, McpServer, SessionService],
})
export class AgentModule {}
