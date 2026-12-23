import { Injectable, Logger } from '@nestjs/common';
import { execSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  validatePage,
  validateBuildConfig,
  getDesignSystem,
  type BuildConfig,
  type Environment,
  type DesignSystem,
} from '@ssai/core-schema';
import { ViteConfigGenerator } from './vite-config.generator';
import { ExportGenerator } from './export.generator';
import { AssetsService } from '../assets/assets.service';

/** 页面版本快照（配置级版本管理：每次保存自动快照上一版，可回滚） */
interface PageSnapshot {
  v: number;
  page: unknown;
  at: string;
  note?: string;
}
export interface PageItem {
  tenantId: string;
  projectId: string;
  page: unknown;
  version: number;
  versions?: PageSnapshot[];
}
const MAX_SNAPSHOTS = 10;

/** 配置中心（内存 + 文件持久化：server 重启后自动恢复；生产换 PostgreSQL + 版本管理） */
@Injectable()
export class ConfigsService {
  private readonly logger = new Logger(ConfigsService.name);
  private readonly pages = new Map<string, PageItem>();
  private readonly builds = new Map<string, { tenantId: string; projectId: string; build: BuildConfig; version: number }>();
  /** 持久化文件：<server 工作目录>/.data/configs.json（.gitignore 已忽略，不随仓库上传） */
  private readonly dataFile = path.resolve(process.cwd(), '.data/configs.json');
  private loaded = false;

  constructor(
    private readonly viteGenerator: ViteConfigGenerator,
    private readonly exportGenerator: ExportGenerator,
    private readonly assets: AssetsService,
  ) {
    this.load();
  }

  private load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      if (!fs.existsSync(this.dataFile)) return;
      const raw = JSON.parse(fs.readFileSync(this.dataFile, 'utf8')) as {
        pages?: Array<[string, unknown]>;
        builds?: Array<[string, unknown]>;
      };
      for (const [k, v] of raw.pages ?? []) this.pages.set(k, v as never);
      for (const [k, v] of raw.builds ?? []) this.builds.set(k, v as never);
      this.logger.log(`configs loaded from disk: pages=${this.pages.size} builds=${this.builds.size}`);
    } catch (e) {
      this.logger.warn(`configs persist load failed: ${(e as Error).message}`);
    }
  }

  private persist() {
    try {
      fs.mkdirSync(path.dirname(this.dataFile), { recursive: true });
      const tmp = `${this.dataFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ pages: [...this.pages.entries()], builds: [...this.builds.entries()] }));
      fs.renameSync(tmp, this.dataFile);
    } catch (e) {
      this.logger.warn(`configs persist failed: ${(e as Error).message}`);
    }
  }

  savePage(tenantId: string, projectId: string, page: unknown): { id: string } {
    const valid = validatePage(page); // Schema 强校验
    const id = `${projectId}:${valid.id}`;
    const prev = this.pages.get(id);
    // 自动快照：保存新版本前，把上一版压入 versions（最多保留 MAX_SNAPSHOTS 条）
    const versions = [...(prev?.versions ?? [])];
    if (prev) {
      versions.push({ v: prev.version, page: prev.page, at: new Date().toISOString(), note: `v${prev.version}` });
      if (versions.length > MAX_SNAPSHOTS) versions.splice(0, versions.length - MAX_SNAPSHOTS);
    }
    const version = (prev?.version ?? 0) + 1;
    this.pages.set(id, { tenantId, projectId, page: valid, version, versions });
    this.logger.log(`page saved: ${id} v${version} (snapshots=${versions.length})`);
    this.persist();
    return { id };
  }

  /** 列出页面全部版本（当前版 + 历史快照） */
  listPageVersions(tenantId: string, projectId: string, pageId: string) {
    const item = this.pages.get(`${projectId}:${pageId}`);
    if (!item || item.tenantId !== tenantId) return undefined;
    const list = [...(item.versions ?? [])].map((s) => ({ v: s.v, at: s.at, note: s.note }));
    list.push({ v: item.version, at: '', note: `v${item.version}（当前）` });
    return { pageId, current: item.version, versions: list.sort((a, b) => b.v - a.v) };
  }

  /** 回滚页面到指定版本（覆盖当前配置，历史快照保留可继续回溯） */
  rollbackPage(tenantId: string, projectId: string, pageId: string, targetVersion: number) {
    const item = this.pages.get(`${projectId}:${pageId}`);
    if (!item || item.tenantId !== tenantId) return undefined;
    const snap = (item.versions ?? []).find((s) => s.v === targetVersion);
    if (!snap) return undefined;
    const valid = validatePage(snap.page); // 回滚内容同样过 Schema 校验
    const versions = [...(item.versions ?? [])];
    // 回滚前保存当前版，保证可再次回滚
    versions.push({ v: item.version, page: item.page, at: new Date().toISOString(), note: `v${item.version}（回滚前）` });
    if (versions.length > MAX_SNAPSHOTS) versions.splice(0, versions.length - MAX_SNAPSHOTS);
    const version = Math.max(...versions.map((s) => s.v), item.version) + 1;
    this.pages.set(`${projectId}:${pageId}`, { tenantId, projectId, page: valid, version, versions });
    this.logger.log(`page rolled back: ${projectId}:${pageId} -> v${targetVersion} (now v${version})`);
    this.persist();
    return { pageId, version, rolledBackTo: targetVersion };
  }

  /**
   * 新增页面（页面数量不再由模板写死）
   *
   * 行业模板只给"起步页数"，真实项目 4 / 6 / 7 / 8 页都可能：
   *  - 新页以某一页为蓝本复制结构（区域、组件、尺寸），避免从空白页开始配；
   *  - 菜单是全项目共享的，必须一次性同步到所有页，否则大屏切页会漏项；
   *  - 页面 id / menuKey 由服务端生成并查重，不接受前端随便传的 id。
   */
  addPage(
    tenantId: string,
    projectId: string,
    input: { title?: string; menuKey?: string; label?: string; copyFromPageId?: string; layout?: string },
  ): { pageId: string; menu: { key: string; label: string }[]; total: number } | { error: string } {
    const all = this.listPages(tenantId, projectId);
    if (!all.length) return { error: '项目下还没有页面，无法新增；请先创建项目' };
    const cur = all[0].page as Record<string, any>;
    const menu: { key: string; label: string }[] = Array.isArray(cur.menu) ? cur.menu.map((m: any) => ({ key: m.key, label: m.label })) : [];
    // 入参校验：标题只允许单行短文本，页数设硬上限。
    // 原实现"200 个超字也能建页成功"，会直接把大屏 tab 撑爆，这里在服务端拦死。
    const rawTitle = String(input.title ?? '');
    if (/[\u0000-\u001f\u007f]/.test(rawTitle)) return { error: '页面标题不能包含换行或控制字符' };
    const title = rawTitle.replace(/\s+/g, ' ').trim();
    if (!title) return { error: '页面标题不能为空' };
    if (title.length > 24) return { error: `页面标题最长 24 个字（当前 ${title.length} 字），大屏导航放不下` };
    if (all.length >= 12) return { error: `单个项目最多 12 页（当前 ${all.length} 页），超出请拆分项目` };
    if (menu.some((m) => m.label === title)) return { error: `菜单里已有同名页面「${title}」` };

    // menuKey：优先用传入值，其次按序生成 nav5/nav6…
    let key = (input.menuKey ?? '').trim();
    if (!key) {
      let n = menu.length;
      do {
        key = `nav${n}`;
        n += 1;
      } while (menu.some((m) => m.key === key));
    }
    if (menu.some((m) => m.key === key)) return { error: `菜单 key「${key}」已被占用` };

    const src = all.find((p) => ((p.page as Record<string, any>).id ?? '') === input.copyFromPageId) ?? all[0];
    const srcPage = src.page as Record<string, any>;
    const nextMenu = [...menu, { key, label: input.label?.trim() || title }];

    const page: Record<string, any> = {
      ...JSON.parse(JSON.stringify(srcPage)),
      id: `page-${projectId.replace(/^proj-/, '')}-${key}`,
      title,
      menuKey: key,
      menu: nextMenu,
      layout: input.layout || srcPage.layout || 'screen-main',
    };
    // 新页标题进页面标题栏；区域内容沿用蓝本，后台再改数据
    delete page.menuEnabled;
    this.savePage(tenantId, projectId, page);

    // 菜单同步：其余页面的 menu 一起更新，否则大屏导航看不到新页
    for (const item of all) {
      const p = item.page as Record<string, any>;
      if (p.id === page.id) continue;
      this.savePage(tenantId, projectId, { ...p, menu: nextMenu });
    }
    return { pageId: page.id, menu: nextMenu, total: all.length + 1 };
  }

  /** 删除页面：首页不可删，至少要留一页；删完同步其余页面菜单 */
  removePage(tenantId: string, projectId: string, pageId: string): { removed: string; menu: { key: string; label: string }[]; total: number } | { error: string } {
    const all = this.listPages(tenantId, projectId);
    const target = all.find((p) => ((p.page as Record<string, any>).id ?? '') === pageId);
    if (!target) return { error: `页面不存在：${pageId}` };
    const tPage = target.page as Record<string, any>;
    if (tPage.menuKey === 'home') return { error: '首页（运行总览）不可删除，可改内容' };
    if (all.length <= 1) return { error: '项目至少要保留一页' };

    const menu = (Array.isArray(tPage.menu) ? tPage.menu : []).filter((m: any) => m.key !== tPage.menuKey);
    this.pages.delete(`${projectId}:${pageId}`);
    for (const item of all) {
      const p = item.page as Record<string, any>;
      if (p.id === pageId) continue;
      this.savePage(tenantId, projectId, { ...p, menu });
    }
    this.persist();
    return { removed: pageId, menu, total: all.length - 1 };
  }

  /** 菜单整体更新：改名 / 排序，一次写回所有页面，避免各页菜单不一致 */
  saveMenu(tenantId: string, projectId: string, menu: { key: string; label: string }[]): { menu: { key: string; label: string }[]; total: number } | { error: string } {
    const all = this.listPages(tenantId, projectId);
    if (!all.length) return { error: '项目下没有页面' };
    const input = (menu ?? []).filter((m) => m && typeof m.key === 'string');
    // 契约按"位置"绑定：第 i 个菜单 = 第 i 个页面（大屏导航按下标切换）。
    // 历史项目的菜单 key（home/run/video…）与页面 menuKey（home/nav1…）不同名，
    // 若按 key 反查会判定"缺少页面"，导致任何改名/排序请求永久 400 —— 因此只校验条数与标题，
    // 并把 key 归一为对应页面的 menuKey，保证点击能按 menuKey 精确命中。
    if (input.length !== all.length) {
      return { error: `菜单条数（${input.length}）必须与页面数（${all.length}）一致，否则会出现进不去的页面或空导航` };
    }
    const labels = input.map((m) => String(m.label ?? '').replace(/\s+/g, ' ').trim());
    if (labels.some((l) => !l)) return { error: '菜单名称不能为空' };
    if (labels.some((l) => l.length > 12)) return { error: '菜单名称最长 12 个字，超出会挤占大屏导航' };
    if (new Set(labels).size !== labels.length) return { error: '菜单名称重复' };
    const next = all.map((item, i) => {
      const p = item.page as Record<string, any>;
      return { key: String(p.menuKey ?? input[i].key), label: labels[i] };
    });
    for (const item of all) {
      const p = item.page as Record<string, any>;
      this.savePage(tenantId, projectId, { ...p, menu: next });
    }
    return { menu: next, total: all.length };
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
    this.persist();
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
   * 选择环境（如 演示环境）→ 解析该环境各代理前缀 target → 组装 proxy → 落库。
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
    this.persist();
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
      designSystem: this.resolveDesignSystem(pageItems.map((p) => p.page)),
    });

    // 落盘到导出目录，系统 zip 打包（mac/linux 均自带 zip）
    const dir = path.resolve('/tmp/ssai-exports');
    fs.mkdirSync(dir, { recursive: true });
    const outDir = path.join(dir, `${projectId}-screen`);
    fs.rmSync(outDir, { recursive: true, force: true });
    for (const [p, content] of Object.entries(files)) {
      const abs = path.join('/tmp/ssai-exports', p);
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
      designSystem: this.resolveDesignSystem(pageItems.map((p) => p.page)),
    });

    // 落盘：部署包根目录 /tmp/ssai-deploy/<project>-screen/{app, 脚本, 配置, README}
    const dir = path.resolve('/tmp/ssai-deploy');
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
        // 现场构建失败 → 仅交付源码；清理 node_modules，避免交付包体积失控
        fs.rmSync(path.join(outDir, 'app/node_modules'), { recursive: true, force: true });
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
   * P2 · 一键导出交付包（统一入口，按 mode 路由到已有导出链路）：
   *   docker  → exportProject（独立工程 + Dockerfile/nginx.conf/docker-compose.yml）
   *   source  → exportProject（同上，语义等价源码工程）
   *   windows → deployProject（build.bat/deploy.bat/nginx-windows.conf + 构建产物）
   */
  deliveryProject(tenantId: string, projectId: string, envName: string, mode: string) {
    if (mode === 'windows') {
      const r = this.deployProject(tenantId, projectId, envName, { build: true });
      if (!r) return undefined;
      return { mode, ...r, kind: 'windows' };
    }
    const r = this.exportProject(tenantId, projectId, envName);
    if (!r) return undefined;
    return { mode: mode === 'source' ? 'source' : 'docker', ...r, kind: mode === 'source' ? 'source' : 'docker' };
  }

  /**
   * 从页面配置解析设计系统（UI 智能层）：页面 theme 字段 → 设计系统资产；缺省回退科技蓝。
   * 换客户 = 换 theme id = 换整套 Token 与导出主题。
   */
  private resolveDesignSystem(pages: unknown[]): DesignSystem {
    for (const p of pages) {
      const themeId = (p as { theme?: string } | undefined)?.theme;
      if (themeId) return getDesignSystem(themeId);
    }
    return getDesignSystem();
  }

  /**
   * 收集页面用到的组件资产源码（来自组件资产库 apps/web/src/components/{business,charts,gis}）。
   * 开发环境 monorepo 下按 __dirname 定位；生产分离部署时目录不存在则优雅降级（仅带 README 清单）。
   */
  private collectComponents(pages: unknown[]): { name: string; file: string; content: string }[] {    const base = path.resolve(__dirname, '../../../../web/src/components');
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
