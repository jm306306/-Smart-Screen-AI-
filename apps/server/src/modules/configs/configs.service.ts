import { Injectable, Logger } from '@nestjs/common';
import { execSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  validatePage,
  validateBuildConfig,
  type BuildConfig,
  type Environment,
} from '@isms/core-schema';
import { ViteConfigGenerator } from './vite-config.generator';
import { ExportGenerator } from './export.generator';
import { AssetsService } from '../assets/assets.service';

/** 配置中心（骨架：内存实现；生产换 PostgreSQL + 版本管理） */
@Injectable()
export class ConfigsService {
  private readonly logger = new Logger(ConfigsService.name);
  private readonly pages = new Map<string, { tenantId: string; projectId: string; page: unknown; version: number }>();
  private readonly builds = new Map<string, { tenantId: string; projectId: string; build: BuildConfig; version: number }>();

  constructor(
    private readonly viteGenerator: ViteConfigGenerator,
    private readonly exportGenerator: ExportGenerator,
    private readonly assets: AssetsService,
  ) {}

  savePage(tenantId: string, projectId: string, page: unknown): { id: string } {
    const valid = validatePage(page); // Schema 强校验
    const id = `${projectId}:${valid.id}`;
    const prev = this.pages.get(id);
    this.pages.set(id, { tenantId, projectId, page: valid, version: (prev?.version ?? 0) + 1 });
    this.logger.log(`page saved: ${id} v${this.pages.get(id)!.version}`);
    return { id };
  }

  getPage(tenantId: string, projectId: string, pageId: string) {
    const item = this.pages.get(`${projectId}:${pageId}`);
    if (!item || item.tenantId !== tenantId) return undefined;
    return item;
  }

  listPages(tenantId: string, projectId: string) {
    return [...this.pages.values()].filter((p) => p.tenantId === tenantId && p.projectId === projectId);
  }

  /** 保存项目工程配置（vite 服务器/代理/构建） */
  saveBuildConfig(tenantId: string, projectId: string, build: unknown): { id: string; version: number } {
    const valid = validateBuildConfig(build);
    const prev = this.builds.get(projectId);
    this.builds.set(projectId, { tenantId, projectId, build: valid, version: (prev?.version ?? 0) + 1 });
    this.logger.log(`build config saved: ${projectId} v${this.builds.get(projectId)!.version}`);
    return { id: projectId, version: this.builds.get(projectId)!.version };
  }

  getBuildConfig(tenantId: string, projectId: string) {
    const item = this.builds.get(projectId);
    if (!item || item.tenantId !== tenantId) return undefined;
    return item;
  }

  /** 生成可落盘的 vite.config.js + .env */
  generateViteConfig(tenantId: string, projectId: string) {
    const item = this.getBuildConfig(tenantId, projectId);
    if (!item) return undefined;
    return {
      projectId,
      version: item.version,
      files: {
        'vite.config.js': this.viteGenerator.render(item.build),
        '.env': this.viteGenerator.renderEnv(item.build.env ?? {}),
      },
    };
  }

  /**
   * 从环境资产库一键生成 BuildConfig 并保存：
   * 选择环境（如 118现场）→ 解析该环境各代理前缀 target → 组装 proxy → 落库。
   * 这就是"AI 装配"的关键一步：不再手抄 vite.config 注释切换。
   */
  buildFromEnv(tenantId: string, projectId: string, envName: string) {
    const env = this.assets.resolveEnvTargets(projectId, envName);
    if (!env) return undefined;
    const proxy = this.assets.envToProxyRules(env) as BuildConfig['proxy'];
    const build: BuildConfig = {
      devServer: { host: '0.0.0.0', port: 5173, open: true, allowedHosts: ['localhost', '127.0.0.1'] },
      proxy,
      base: '/',
      build: { outDir: 'dist', chunkSizeWarningLimit: 1024 * 1024, sourcemap: false },
      env: { VITE_APP_PORT: '5173', VITE_API_BASE: '/yapi', VITE_CESIUM_BASE_URL: '/libs/cesium/' },
      extras: { cesium: true, pxToViewport: { enabled: true, viewportWidth: 1920, viewportHeight: 1080 } },
    };
    const valid = validateBuildConfig(build);
    const prev = this.builds.get(projectId);
    const item: { tenantId: string; projectId: string; build: BuildConfig; version: number } = {
      tenantId,
      projectId,
      build: valid,
      version: (prev?.version ?? 0) + 1,
    };
    this.builds.set(projectId, item);
    this.logger.log(`build config generated from env: ${projectId} env=${envName} v${item.version} (proxy=${proxy.length})`);
    // 登录接口同一契约、服务随环境切换：随 BuildConfig 一并返回登录/鉴权端点
    const auth = this.assets.resolveAuthEndpoints(projectId, envName);
    return { projectId, env: envName, version: item.version, build: valid, auth };
  }

  /** 列出某项目可用环境（供工作台选择） */
  listEnvs(projectId: string): Environment[] {
    return this.assets.findEnvsByProject(projectId);
  }

  /** 查询某项目在指定环境下的统一登录/鉴权端点（供工作台"登录配置"展示） */
  resolveAuth(projectId: string, envName: string) {
    return this.assets.resolveAuthEndpoints(projectId, envName);
  }

  /**
   * 独立项目导出：把「工程模板骨架 + AI 组装的页面配置 + vite/环境 + 统一登录」
   * 生成一份独立 Vue3 工程，落盘并用系统 zip 打成可部署压缩包。
   * 定位：平台 = 编译器，导出 = 编译产物（每客户一套、单独部署、可独立演进）。
   */
  exportProject(tenantId: string, projectId: string, envName: string) {
    const built = this.buildFromEnv(tenantId, projectId, envName);
    if (!built) return undefined;

    const pageItems = this.listPages(tenantId, projectId);
    const pages = {
      project: { id: projectId, tenantId, name: projectId, env: envName, generatedBy: 'ai-screen-platform' },
      pages: pageItems.map((p) => p.page),
    };

    const files = this.exportGenerator.buildExportFiles({
      projectId,
      projectName: projectId,
      tenantId,
      envName,
      build: built.build,
      pages,
      auth: built.auth,
      components: this.collectComponents(pageItems.map((p) => p.page)),
    });

    // 落盘到导出目录，系统 zip 打包（mac/linux 均自带 zip）
    const dir = path.resolve('/tmp/isms-exports');
    fs.mkdirSync(dir, { recursive: true });
    const outDir = path.join(dir, `${projectId}-screen`);
    fs.rmSync(outDir, { recursive: true, force: true });
    for (const [p, content] of Object.entries(files)) {
      const abs = path.join('/tmp/isms-exports', p);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
    const zipPath = path.join(dir, `${projectId}-screen.zip`);
    fs.rmSync(zipPath, { force: true });
    execSync(`cd ${dir} && zip -rq ${projectId}-screen.zip ${projectId}-screen`);
    this.logger.log(`project exported: ${projectId} env=${envName} files=${Object.keys(files).length} -> ${zipPath}`);

    return {
      ok: true,
      projectId,
      env: envName,
      zipPath,
      fileCount: Object.keys(files).length,
      pageCount: pageItems.length,
      summary: { build: built.build, auth: built.auth, files: Object.keys(files) },
    };
  }

  /**
   * Windows 手动部署包：把「独立工程源码 + 部署脚本 + Windows nginx 配置 + 构建产物(若有)」
   * 打成一个部署包。用户在 Windows 服务器/开发机解压后：
   *   ① build.bat 构建 dist（若包内已带 dist 可跳过）② deploy.bat 一键拷贝到 nginx 并重启。
   */
  deployProject(tenantId: string, projectId: string, envName: string, opts: { build?: boolean } = {}) {
    const built = this.buildFromEnv(tenantId, projectId, envName);
    if (!built) return undefined;

    const pageItems = this.listPages(tenantId, projectId);
    const pages = {
      project: { id: projectId, tenantId, name: projectId, env: envName, generatedBy: 'ai-screen-platform' },
      pages: pageItems.map((p) => p.page),
    };
    const files = this.exportGenerator.buildExportFiles({
      projectId,
      projectName: projectId,
      tenantId,
      envName,
      build: built.build,
      pages,
      auth: built.auth,
      components: this.collectComponents(pageItems.map((p) => p.page)),
    });

    // 落盘：部署包根目录 /tmp/isms-deploy/<project>-screen/{app, 脚本, 配置, README}
    const dir = path.resolve('/tmp/isms-deploy');
    fs.mkdirSync(dir, { recursive: true });
    const outDir = path.join(dir, `${projectId}-screen`);
    fs.rmSync(outDir, { recursive: true, force: true });
    for (const [p, content] of Object.entries(files)) {
      // files 的 key 形如 `<project>-screen/src/...`，归入 app/ 子目录
      const rel = p.replace(new RegExp(`^${projectId}-screen/`), 'app/');
      const abs = path.join(outDir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }

    // 部署脚本与 Windows nginx 配置
    const proxy = built.build.proxy ?? [];
    fs.writeFileSync(path.join(outDir, 'nginx-windows.conf'), this.exportGenerator.renderWindowsNginxConf(proxy));
    fs.writeFileSync(path.join(outDir, 'deploy.bat'), this.exportGenerator.renderDeployBat(projectId));
    fs.writeFileSync(path.join(outDir, 'build.bat'), this.exportGenerator.renderBuildBat());
    fs.writeFileSync(
      path.join(outDir, 'README-DEPLOY.md'),
      this.exportGenerator.renderDeployReadme(projectId, envName, proxy),
    );

    // 构建产物：优先复用平台本地已构建的 dist（demo 目录），否则尝试在部署目录现场构建
    const demoDist = path.resolve(__dirname, `../../../../../demo/${projectId}-screen/dist`);
    let hasDist = false;
    if (opts.build !== false && fs.existsSync(demoDist)) {
      const appDist = path.join(outDir, 'app/dist');
      fs.mkdirSync(appDist, { recursive: true });
      fs.cpSync(demoDist, appDist, { recursive: true });
      hasDist = true;
      this.logger.log(`deploy: reuse prebuilt dist from demo/${projectId}-screen`);
    } else if (opts.build) {
      try {
        const appDir = path.join(outDir, 'app');
        execSync(`cd ${appDir} && pnpm install --ignore-workspace --registry=https://registry.npmmirror.com && pnpm build`, {
          timeout: 300_000,
          stdio: 'ignore',
        });
        hasDist = true;
      } catch (e) {
        this.logger.warn(`deploy: in-place build failed, ship source only: ${(e as Error).message}`);
      }
    }

    const zipPath = path.join(dir, `${projectId}-screen.zip`);
    fs.rmSync(zipPath, { force: true });
    execSync(`cd ${dir} && zip -rq ${projectId}-screen.zip ${projectId}-screen`);
    this.logger.log(`deploy package built: ${projectId} env=${envName} hasDist=${hasDist} -> ${zipPath}`);

    return {
      ok: true,
      projectId,
      env: envName,
      zipPath,
      hasDist,
      fileCount: Object.keys(files).length + 4,
      summary: {
        contents: ['app/（独立工程源码）', 'nginx-windows.conf', 'deploy.bat', 'build.bat', 'README-DEPLOY.md', ...(hasDist ? ['app/dist（生产构建产物）'] : [])],
        steps: ['build.bat（若无 dist）', 'deploy.bat'],
      },
    };
  }

  /**
   * 收集页面用到的组件资产源码（来自组件资产库 apps/web/src/components/{business,charts,gis}）。
   * 开发环境 monorepo 下按 __dirname 定位；生产分离部署时目录不存在则优雅降级（仅带 README 清单）。
   */
  private collectComponents(pages: unknown[]): { name: string; file: string; content: string }[] {
    const base = path.resolve(__dirname, '../../../../web/src/components');
    const dirs = ['business', 'charts', 'gis'];
    const names = new Set<string>();
    for (const p of pages) {
      for (const r of ((p as { regions?: { component?: string }[] })?.regions ?? [])) {
        if (r?.component) names.add(r.component);
      }
    }
    const out: { name: string; file: string; content: string }[] = [];
    for (const name of names) {
      for (const d of dirs) {
        const file = path.join(base, d, `${name}.vue`);
        if (fs.existsSync(file)) {
          out.push({ name, file: `${d}/${name}.vue`, content: fs.readFileSync(file, 'utf8') });
          break;
        }
      }
    }
    if (out.length) this.logger.log(`export: ${out.length} component sources carried out (${names.size} referenced)`);
    return out;
  }
}
