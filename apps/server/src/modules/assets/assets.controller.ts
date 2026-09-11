import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { AssetsService } from './assets.service';

@Controller('assets')
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Get()
  search(
    @Query('category') category?: string,
    @Query('keyword') keyword?: string,
    @Query('module') module?: string,
    @Query('tenantId') tenantId?: string,
    @Query('industry') industry?: string,
  ) {
    return this.assets.search(category, keyword, module, tenantId, industry);
  }

  @Post()
  register(@Body() body: any) {
    return this.assets.register(body);
  }

  /** 环境资产库：某项目的全部环境 */
  @Get('env/:projectId')
  listEnvs(@Param('projectId') projectId: string) {
    return this.assets.findEnvsByProject(projectId);
  }

  /** 环境资产库：解析某环境的目标清单（AI 生成 BuildConfig 用） */
  @Get('env/:projectId/resolve')
  resolveEnv(@Param('projectId') projectId: string, @Query('env') env: string) {
    const resolved = this.assets.resolveEnvTargets(projectId, env);
    if (!resolved) return { ok: false, message: `未找到环境：${env}（项目 ${projectId}）` };
    return { ok: true, env: resolved, proxy: this.assets.envToProxyRules(resolved) };
  }

  /** P1 · 行业模板库：内置 17 大行业模板 + 已沉淀模板（AI 一键生成后沉淀） */
  @Get('industry-templates')
  industryTemplates(@Query('tenantId') tenantId?: string) {
    return this.assets.listIndustryTemplateCatalog(tenantId);
  }

  /** P1 · 行业模板完整骨架（含首页 regions），供一键创建项目 */
  @Get('industry-templates/full')
  industryTemplateFull(@Query('key') key?: string) {
    return this.assets.getIndustryTemplateFull(key);
  }

  /** 统一登录：某项目的登录/鉴权契约（同一接口、服务不同） */
  @Get('auth/:projectId/endpoints')
  resolveAuth(@Param('projectId') projectId: string, @Query('env') env: string) {
    const resolved = this.assets.resolveAuthEndpoints(projectId, env);
    if (!resolved) return { ok: false, message: `未找到项目 ${projectId} 的登录契约` };
    return { ok: true, ...resolved };
  }
}
