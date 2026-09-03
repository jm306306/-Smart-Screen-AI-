import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ConfigsService } from './configs.service';
import { ViteConfigGenerator } from './vite-config.generator';

@Controller('configs')
export class ConfigsController {
  constructor(
    private readonly configs: ConfigsService,
    private readonly viteGenerator: ViteConfigGenerator,
  ) {}

  @Post('pages/:projectId')
  save(@Param('projectId') projectId: string, @Body() body: any) {
    return this.configs.savePage(body.tenantId, projectId, body.page);
  }

  @Get('pages')
  list(@Query('tenantId') tenantId: string, @Query('projectId') projectId: string) {
    return this.configs.listPages(tenantId, projectId);
  }

  /** 保存项目工程配置（vite 服务器/代理/构建/环境变量） */
  @Post('build/:projectId')
  saveBuild(@Param('projectId') projectId: string, @Body() body: any) {
    return this.configs.saveBuildConfig(body.tenantId, projectId, body.build);
  }

  /** 获取并生成 vite.config.js + .env */
  @Get('build/:projectId/generate')
  generate(@Param('projectId') projectId: string, @Query('tenantId') tenantId: string) {
    return this.configs.generateViteConfig(tenantId, projectId);
  }

  /** 直接按 BuildConfig 渲染 vite.config.js（供 AI 工具调用） */
  @Post('vite-config/generate')
  generateFromBody(@Body() body: { build: unknown }) {
    const cfg = this.viteGenerator.render(body.build as never);
    return { ok: true, filename: 'vite.config.js', content: cfg };
  }

  /** 从环境资产库一键生成 BuildConfig 并保存（AI 装配关键步骤） */
  @Post('build/:projectId/from-env')
  buildFromEnv(@Param('projectId') projectId: string, @Body() body: { tenantId?: string; env: string }) {
    const r = this.configs.buildFromEnv(body.tenantId ?? '*', projectId, body.env);
    if (!r) return { ok: false, message: `未找到环境：${body.env}（项目 ${projectId}）` };
    return { ok: true, ...r };
  }

  /** 列出某项目可用环境资产 */
  @Get('build/:projectId/envs')
  listEnvs(@Param('projectId') projectId: string) {
    return this.configs.listEnvs(projectId);
  }

  /** 统一登录：查询某项目某环境下的登录/鉴权端点（同一接口、服务不同） */
  @Get('build/:projectId/auth')
  resolveAuth(@Param('projectId') projectId: string, @Query('env') env: string) {
    const r = this.configs.resolveAuth(projectId, env);
    if (!r) return { ok: false, message: `未找到项目 ${projectId} 的登录契约` };
    return { ok: true, ...r };
  }

  /**
   * 独立项目导出：把 AI 组装的页面配置 + 工程模板 + vite/环境 + 统一登录
   * 打包成可独立部署的 Vue3 工程 zip（每客户一套、单独部署）。
   */
  @Post('export/:projectId')
  exportProject(@Param('projectId') projectId: string, @Body() body: { tenantId?: string; env: string }) {
    const r = this.configs.exportProject(body.tenantId ?? '*', projectId, body.env);
    if (!r) return { ok: false, message: `导出失败：环境 ${body.env} 不存在` };
    return r;
  }

  /**
   * Windows 手动部署包：独立工程源码 + 部署脚本(deploy.bat/build.bat) + Windows nginx 配置
   * + 构建产物(若有)。用户解压后 build.bat → deploy.bat 即可部署到 Windows 服务器。
   */
  @Post('deploy/:projectId')
  deployProject(@Param('projectId') projectId: string, @Body() body: { tenantId?: string; env: string; build?: boolean }) {
    const r = this.configs.deployProject(body.tenantId ?? '*', projectId, body.env, { build: body.build });
    if (!r) return { ok: false, message: `部署包生成失败：环境 ${body.env} 不存在` };
    return r;
  }
}
