import { BadRequestException } from '@nestjs/common';
import { Body, Controller, Delete, Get, Param, Post, Query, Res } from '@nestjs/common';
import { createReadStream, existsSync } from 'fs';
import { join } from 'path';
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

  /** 新增页面：4 / 6 / 7 / 8 页都由这里决定，模板只给起步页数 */
  @Post('pages/:projectId/new')
  addPage(@Param('projectId') projectId: string, @Body() body: any) {
    const r = this.configs.addPage(body.tenantId, projectId, body ?? {});
    // 失败必须是 4xx：返回 201 + {ok:false} 会让调用方误以为建页成功
    if ('error' in r) throw new BadRequestException({ ok: false, code: 400, message: r.error });
    return { ok: true, ...r };
  }

  /** 删除页面：首页与最后一页不可删 */
  @Delete('pages/:projectId/:pageId')
  removePage(@Param('projectId') projectId: string, @Param('pageId') pageId: string, @Query('tenantId') tenantId: string) {
    const r = this.configs.removePage(tenantId, projectId, pageId);
    if ('error' in r) return { ok: false, message: r.error };
    return { ok: true, ...r };
  }

  /** 菜单更新：改名 / 排序，一次同步所有页面 */
  @Post('pages/:projectId/menu')
  saveMenu(@Param('projectId') projectId: string, @Body() body: any) {
    const r = this.configs.saveMenu(body.tenantId, projectId, body.menu ?? []);
    if ('error' in r) throw new BadRequestException({ ok: false, code: 400, message: r.error });
    return { ok: true, ...r };
  }

  /** 项目级版本管理：列出页面全部版本（当前版 + 历史快照） */
  @Get('pages/:projectId/versions')
  listVersions(
    @Param('projectId') projectId: string,
    @Query('tenantId') tenantId: string,
    @Query('pageId') pageId: string,
  ) {
    const r = this.configs.listPageVersions(tenantId ?? '*', projectId, pageId);
    if (!r) return { ok: false, message: `页面不存在：${pageId}` };
    return { ok: true, ...r };
  }

  /** 项目级版本管理：回滚页面到指定版本 */
  @Post('pages/:projectId/rollback')
  rollback(@Param('projectId') projectId: string, @Body() body: { tenantId?: string; pageId: string; version: number }) {
    const r = this.configs.rollbackPage(body.tenantId ?? '*', projectId, body.pageId, Number(body.version));
    if (!r) return { ok: false, message: `回滚失败：页面 ${body.pageId} 或版本 v${body.version} 不存在` };
    return { ok: true, ...r };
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

  /**
   * P2 · 一键导出交付包（统一入口）：
   *   mode=docker  → 独立工程 zip（含 Dockerfile / nginx.conf / docker-compose.yml，可一键 docker compose up）
   *   mode=windows → Windows 部署包（build.bat / deploy.bat / nginx-windows.conf / 构建产物）
   *   mode=source  → 纯源码工程 zip（同 docker，不含部署编排）
   * 返回 zipPath 与可直接下载的 URL。
   */
  @Post('delivery/:projectId')
  delivery(@Param('projectId') projectId: string, @Body() body: { tenantId?: string; env: string; mode?: string }) {
    const mode = body.mode ?? 'docker';
    const r = this.configs.deliveryProject(body.tenantId ?? '*', projectId, body.env, mode);
    if (!r) return { ok: false, message: `交付包生成失败：环境 ${body.env} 不存在（mode=${mode}）` };
    return { ...r, downloadUrl: `/api/configs/download/${encodeURIComponent(projectId)}/${mode}` };
  }

  /**
   * P2 · 下载已生成的交付包 zip（安全：仅允许导出目录内、白名单文件名）。
   */
  @Get('download/:projectId/:kind')
  download(@Param('projectId') projectId: string, @Param('kind') kind: string, @Res() res: any) {
    // 只允许白名单 kind，文件名由服务端拼装，杜绝目录穿越
    if (!['docker', 'source', 'windows', 'export', 'deploy'].includes(kind)) {
      res.status(400).json({ ok: false, message: `非法下载类型：${kind}` });
      return;
    }
    const isWindows = kind === 'windows' || kind === 'deploy';
    const base = isWindows ? '/tmp/ssai-deploy' : '/tmp/ssai-exports';
    const fileName = `${projectId}-screen.zip`;
    const abs = join(base, fileName);
    if (!abs.startsWith(base) || !existsSync(abs)) {
      res.status(404).json({ ok: false, message: `交付包不存在：${fileName}（请先调用 delivery 生成）` });
      return;
    }
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    createReadStream(abs).pipe(res);
  }
}
