import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';
import { ConfigsService } from '../configs/configs.service';
import { buildForestDatasets, buildForestManifestPages, buildForestPages } from './forest-template';

const DEFAULT_TENANT = 'local-bjgd';
const TEMPLATES: Record<string, { name: string; industry: string; pages: number; description: string }> = {
  forest: {
    name: '智慧林牧业',
    industry: '林牧业',
    pages: 6,
    description: '林、牧、防火、视频、经营六页面 + 页面级数据源后台',
  },
};

export interface StudioModuleBinding {
  [key: string]: unknown;
  type: 'rest' | 'mqtt';
  url?: string;
  method?: string;
  poll?: number;
  topic?: string;
  qos?: number;
}

export interface StudioModule {
  moduleId: string;
  title: string;
  component: string;
  zone: string;
  dataset: string;
  binding: StudioModuleBinding;
}

export interface StudioPage {
  pageId: string;
  key: string;
  title: string;
  subtitle: string;
  menuKey: string;
  route: string;
  modules: StudioModule[];
}

export interface StudioProject {
  id: string;
  tenantId: string;
  name: string;
  industry: string;
  template: string;
  status: 'draft' | 'published' | 'archived';
  pages: StudioPage[];
  pageCount: number;
  moduleCount: number;
  dataSourceCount: number;
  createdAt: string;
  updatedAt: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS studio_project (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  industry TEXT,
  template TEXT NOT NULL,
  status TEXT DEFAULT 'draft',
  pages_json TEXT,
  datasets_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_studio_project_tenant ON studio_project(tenant_id);
`;

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function nowDb(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function normalizeBinding(input: unknown): StudioModuleBinding {
  if (!input || typeof input !== 'object') throw new BadRequestException('数据源配置不能为空');
  const b = input as Record<string, unknown>;
  const type = String(b.type ?? 'rest');
  if (type !== 'rest' && type !== 'mqtt') throw new BadRequestException('数据源类型仅支持 rest / mqtt');

  if (type === 'rest') {
    const url = String(b.url ?? '').trim();
    if (!url) throw new BadRequestException('REST 数据源必须填写接口地址');
    if (!url.startsWith('/') && !/^https?:\/\//i.test(url)) {
      throw new BadRequestException('接口地址需以 / 开头，或使用 http(s) 绝对地址');
    }
    const method = String(b.method ?? 'GET').toUpperCase();
    if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) throw new BadRequestException('不支持的请求方法');
    const poll = b.poll == null || b.poll === '' ? undefined : Number(b.poll);
    if (poll != null && (!Number.isFinite(poll) || poll < 1000 || poll > 3_600_000)) {
      throw new BadRequestException('轮询间隔需在 1 秒 ~ 60 分钟之间');
    }
    return { type: 'rest', url, method, ...(poll != null ? { poll } : {}) };
  }

  const topic = String(b.topic ?? '').trim();
  if (!topic) throw new BadRequestException('MQTT 数据源必须填写订阅 Topic');
  const qos = Number(b.qos ?? 0);
  if (![0, 1, 2].includes(qos)) throw new BadRequestException('MQTT QoS 仅支持 0 / 1 / 2');
  return { type: 'mqtt', topic, qos };
}

/**
 * 项目工作室：项目清单 + 页面数据源。
 *
 * 设计要点：一个项目 = 一个前台（多页面）+ 一个项目后台（同一平台内按 projectId 隔离）。
 * 页面不是六张独立业务表，而是统一的 pageSchema；后台管理的是页面模块与数据源绑定。
 */
@Injectable()
export class ProjectStudioService implements OnModuleInit {
  private readonly logger = new Logger(ProjectStudioService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly configs: ConfigsService,
  ) {}

  onModuleInit(): void {
    this.db.exec(SCHEMA);
    const count = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM studio_project')?.c ?? 0;
    if (count === 0) {
      this.createProject({
        id: 'proj-forest',
        name: '智慧林牧业',
        industry: '林牧业',
        template: 'forest',
        status: 'published',
        tenantId: DEFAULT_TENANT,
      });
      this.logger.log('seed project created: 智慧林牧业 (proj-forest, 6 pages)');
    }
  }

  templates() {
    return Object.entries(TEMPLATES).map(([key, t]) => ({ key, ...t }));
  }

  list(tenantId = DEFAULT_TENANT) {
    const rows = this.db.all<{
      id: string;
      tenant_id: string;
      name: string;
      industry: string;
      template: string;
      status: string;
      pages_json: string;
      datasets_json: string;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM studio_project WHERE tenant_id = ? ORDER BY updated_at DESC', tenantId);
    return { items: rows.map((r) => this.toSummary(r)) };
  }

  get(id: string, tenantId = DEFAULT_TENANT): StudioProject {
    const row = this.db.get<{
      id: string;
      tenant_id: string;
      name: string;
      industry: string;
      template: string;
      status: string;
      pages_json: string;
      datasets_json: string;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM studio_project WHERE id = ? AND tenant_id = ?', id, tenantId);
    if (!row) throw new NotFoundException(`项目不存在：${id}`);
    return this.toProject(row);
  }

  /** 项目数据接口：页面模块的真实数据来源（管理后台可改绑定地址） */
  data(projectId: string, pageId: string, dataset: string): unknown {
    const row = this.db.get<{ datasets_json: string }>(
      'SELECT datasets_json FROM studio_project WHERE id = ?',
      projectId,
    );
    if (!row) throw new NotFoundException(`项目不存在：${projectId}`);
    const datasets = parseJson<Record<string, unknown>>(row.datasets_json, {});
    const key = `${pageId}:${dataset}`;
    if (!(key in datasets)) throw new NotFoundException(`数据源不存在：${pageId}/${dataset}`);
    return datasets[key];
  }

  createProject(input: {
    id?: string;
    name?: string;
    industry?: string;
    template?: string;
    status?: 'draft' | 'published';
    tenantId?: string;
  }): StudioProject {
    const template = String(input.template ?? 'forest');
    if (!TEMPLATES[template]) throw new BadRequestException(`未知行业模板：${template}`);
    const name = String(input.name ?? '').trim() || TEMPLATES[template].name;
    if (name.length > 32) throw new BadRequestException('项目名称不能超过 32 个字符');
    const tenantId = input.tenantId ?? DEFAULT_TENANT;
    const id = input.id ?? this.nextProjectId(template);

    if (this.db.get('SELECT id FROM studio_project WHERE id = ?', id)) {
      throw new BadRequestException(`项目标识已存在：${id}`);
    }

    const pages = buildForestManifestPages(id);
    const datasets = buildForestDatasets();
    const pageConfigs = buildForestPages(id);

    // 页面配置进入统一配置库：项目删除/导出时可按 projectId 整体取走
    for (const page of pageConfigs) {
      this.configs.savePage(tenantId, id, page);
    }

    const ts = nowDb();
    this.db.run(
      'INSERT INTO studio_project (id, tenant_id, name, industry, template, status, pages_json, datasets_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      tenantId,
      name,
      input.industry ?? TEMPLATES[template].industry,
      template,
      input.status ?? 'draft',
      JSON.stringify(pages),
      JSON.stringify(datasets),
      ts,
      ts,
    );

    this.logger.log(`project created: ${name} (${id}) pages=${pageConfigs.length}`);
    return this.get(id, tenantId);
  }

  /** 修改某个页面模块的数据源；同步写回页面配置，前台刷新即生效 */
  updateBinding(projectId: string, pageId: string, moduleId: string, binding: unknown, tenantId = DEFAULT_TENANT) {
    const project = this.get(projectId, tenantId);
    const page = project.pages.find((p) => p.pageId === pageId);
    if (!page) throw new NotFoundException(`页面不存在：${pageId}`);
    const module = page.modules.find((m) => m.moduleId === moduleId);
    if (!module) throw new NotFoundException(`模块不存在：${moduleId}`);
    const nextBinding = normalizeBinding(binding);

    const pageItem = this.configs
      .listPages(tenantId, projectId)
      .find((p) => ((p.page as { id?: string }).id ?? '') === pageId);
    if (!pageItem) throw new NotFoundException(`页面配置不存在：${pageId}`);

    const current = pageItem.page as Record<string, unknown> & {
      regions?: Array<Record<string, unknown>>;
    };
    const regions = (current.regions ?? []).map((r) =>
      String(r.id) === moduleId ? { ...r, binding: nextBinding } : r,
    );
    this.configs.savePage(tenantId, projectId, { ...current, regions });

    module.binding = nextBinding;
    const ts = nowDb();
    this.db.run(
      'UPDATE studio_project SET pages_json = ?, updated_at = ? WHERE id = ?',
      JSON.stringify(project.pages),
      ts,
      projectId,
    );
    this.logger.log(`binding updated: ${projectId}/${pageId}/${moduleId} → ${nextBinding.type}`);
    return this.get(projectId, tenantId);
  }

  publish(projectId: string, tenantId = DEFAULT_TENANT) {
    const project = this.get(projectId, tenantId);
    this.db.run(
      "UPDATE studio_project SET status = 'published', updated_at = ? WHERE id = ?",
      nowDb(),
      projectId,
    );
    return { ...project, status: 'published' as const, updatedAt: nowDb() };
  }

  private nextProjectId(template: string): string {
    const base = `proj-${template}`;
    let n = 1;
    while (this.db.get('SELECT id FROM studio_project WHERE id = ?', n === 1 ? base : `${base}-${n}`)) n += 1;
    return n === 1 ? base : `${base}-${n}`;
  }

  private toSummary(row: { pages_json: string; datasets_json: string; [key: string]: unknown }) {
    const pages = parseJson<StudioPage[]>(row.pages_json, []);
    const datasets = parseJson<Record<string, unknown>>(row.datasets_json, {});
    const moduleCount = pages.reduce((n, p) => n + (p.modules?.length ?? 0), 0);
    return {
      id: row.id,
      tenantId: row.tenant_id,
      name: row.name,
      industry: row.industry,
      template: row.template,
      status: row.status,
      pageCount: pages.length,
      moduleCount,
      dataSourceCount: Object.keys(datasets).length,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private toProject(row: { pages_json: string; datasets_json: string; [key: string]: unknown }): StudioProject {
    const pages = parseJson<StudioPage[]>(row.pages_json, []);
    const datasets = parseJson<Record<string, unknown>>(row.datasets_json, {});
    const summary = this.toSummary(row);
    return {
      ...(summary as unknown as StudioProject),
      pages,
      pageCount: pages.length,
      moduleCount: pages.reduce((n, p) => n + p.modules.length, 0),
      dataSourceCount: Object.keys(datasets).length,
    };
  }
}
