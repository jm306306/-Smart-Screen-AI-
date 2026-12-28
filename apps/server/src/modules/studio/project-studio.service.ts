import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';
import { ConfigsService } from '../configs/configs.service';
import {
  buildForestBusinessCollections,
  buildForestDatasets,
  buildForestManifestPages,
  buildForestPages,
  StudioBusinessCollection,
} from './forest-template';
import {
  buildChemBusinessCollections,
  buildChemDatasets,
  buildChemManifestPages,
  buildChemPages,
} from './chem-template';
import { INDUSTRY_TEMPLATES, type IndustryTemplate } from '../agent/templates/industry-templates';
import { marketPageFamilies, recommendMarketPages } from './market-pages';
import {
  buildGasBusinessCollections,
  buildGasDatasets,
  buildGasManifestPages,
  buildGasPages,
} from './gas-template';

const DEFAULT_TENANT = 'local-bjgd';
const TEMPLATES: Record<string, { name: string; industry: string; pages: number; description: string }> = {
  forest: {
    name: '智慧林牧业',
    industry: '林牧业',
    pages: 6,
    description: '林、牧、防火、视频、经营六页面 + 页面级数据源后台',
  },
  gas: {
    name: '智慧天然气',
    industry: '天然气',
    pages: 5,
    description: '场站、管网、负荷、安全、能效五页面 + 页面级数据源后台',
  },
  chem: {
    name: '智慧化工园区',
    industry: '化工',
    pages: 5,
    description: '园区、危险源、管廊、环保、能耗五页面 + 页面级数据源后台',
  },
};

/** 行业目录：key → 模板（工作台与后台共用同一份，唯一真源） */
const INDUSTRY_BY_KEY = new Map<string, IndustryTemplate>(INDUSTRY_TEMPLATES.map((t) => [t.key, t]));
/** 行业目录项目的内部模板标记：与老的 forest/gas/chem 手工模板区分，避免同名 key 互相覆盖 */
const INDUSTRY_PREFIX = 'ind-';

function isIndustryTemplateId(template: string) {
  return template.startsWith(INDUSTRY_PREFIX);
}

function businessCollections(template: string): StudioBusinessCollection[] {
  if (isIndustryTemplateId(template)) return [];
  if (template === 'gas') return buildGasBusinessCollections();
  if (template === 'chem') return buildChemBusinessCollections();
  if (template === 'forest') return buildForestBusinessCollections();
  return [];
}

interface LegacyBuilders {
  manifest: (id: string) => unknown;
  datasets: () => Record<string, unknown>;
  pages: (id: string) => unknown[];
}

const LEGACY_BUILDERS: Record<string, LegacyBuilders> = {
  forest: { manifest: buildForestManifestPages, datasets: buildForestDatasets, pages: buildForestPages },
  gas: { manifest: buildGasManifestPages, datasets: buildGasDatasets, pages: buildGasPages },
  chem: { manifest: buildChemManifestPages, datasets: buildChemDatasets, pages: buildChemPages },
};

function templateBuilders(template: string): LegacyBuilders | null {
  if (isIndustryTemplateId(template)) return null;
  return LEGACY_BUILDERS[template] ?? null;
}

export interface StudioModuleBinding {
  [key: string]: unknown;
  type: 'rest' | 'mqtt';
  url?: string;
  method?: string;
  poll?: number;
  topic?: string;
  qos?: number;
  headers?: Record<string, string>;
  /** 现场接口真实地址；前台仍走本地 /api 代理，避免浏览器跨域 */
  fieldUrl?: string;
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

type DensityStudioModule = StudioModule & { options?: Record<string, unknown> };
type DensityStudioPage = StudioPage & { modules: DensityStudioModule[] };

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

CREATE TABLE IF NOT EXISTS studio_record (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  page_id TEXT NOT NULL,
  module_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_studio_record_project ON studio_record(project_id, page_id);
`;

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const CHART_TYPES = ['line', 'bar', 'area', 'stack', 'hbar', 'dual', 'pie', 'ring', 'gauge', 'radar'];

/**
 * 展示形态补丁（白名单）
 *
 * 为什么需要它：后台原来只能改「数据从哪来」，不能改「这块怎么画」。同一个聚合接口，
 * 单序列近 8000 的曲线从 0 起算就是一条直线，多序列量级差 3 倍挤一根轴也会失真，
 * 这些都属于展示决策，必须在后台可调、可回滚，而不是改代码发版。
 * 只放行展示相关的有限字段，业务数据（series / items / list）一律不允许从后台覆盖。
 */
function normalizeDisplayOptions(input: unknown): Record<string, unknown> {
  if (input == null) return {};
  if (typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestException('展示形态必须是对象，如 { "chartType": "dual" }');
  }
  const raw = input as Record<string, unknown>;
  const allowed = ['chartType', 'showLegend', 'axisMin', 'axisMax', 'labelMin', 'unit', 'centerText'];
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!allowed.includes(key)) {
      throw new BadRequestException({
        ok: false,
        code: 400,
        message: `不支持的展示字段「${key}」，可用：${allowed.join(' / ')}`,
      });
    }
    if (value === null) {
      out[key] = null; // 传 null 表示删掉这项覆盖，回到模板默认
      continue;
    }
    if (key === 'chartType') {
      const t = String(value);
      if (!CHART_TYPES.includes(t)) {
        throw new BadRequestException({
          ok: false,
          code: 400,
          message: `chartType 只能是 ${CHART_TYPES.join(' / ')}，收到「${t}」`,
        });
      }
      out.chartType = t;
    } else if (key === 'showLegend') {
      if (typeof value !== 'boolean') throw new BadRequestException('showLegend 只能是 true / false');
      out.showLegend = value;
    } else if (key === 'axisMin' || key === 'axisMax' || key === 'labelMin') {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new BadRequestException(`${key} 必须是数字`);
      out[key] = n;
    } else if (key === 'unit' || key === 'centerText') {
      const s = String(value).trim();
      if (s.length > 16) throw new BadRequestException(`${key} 最长 16 个字符`);
      out[key] = s;
    } else {
      // 枚举之外的 key 已在上面拦掉，这里不会再走到
      throw new BadRequestException(`不支持的展示字段「${key}」`);
    }
  }
  return out;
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
    const fieldUrl = String((b as Record<string, unknown>).fieldUrl ?? '').trim();
    if (fieldUrl && !/^https?:\/\//i.test(fieldUrl)) throw new BadRequestException('现场接口地址需为 http(s) 绝对地址');
    return {
      type: 'rest',
      url,
      method,
      ...(poll != null ? { poll } : {}),
      ...(fieldUrl ? { fieldUrl } : {}),
      ...((b as Record<string, unknown>).headers && typeof (b as Record<string, unknown>).headers === 'object'
        ? { headers: (b as Record<string, unknown>).headers as Record<string, string> }
        : {}),
    };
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
    // 已存在项目补齐业务记录（老库升级）
    const projects = this.db.all<{ id: string; tenant_id: string; template: string }>(
      'SELECT id, tenant_id, template FROM studio_project',
    );
    for (const p of projects) this.ensureBusinessSeeded(p.id, p.tenant_id, p.template);
    this.syncTemplatePages(projects);
  }

  /**
   * 模板升级幂等同步：只补当前项目缺失的页面模块/数据源，不覆盖已改过的绑定。
   * 用于模板新增模块后，已建项目无需删除重建即可生效。
   */
  private syncTemplatePages(projects: Array<{ id: string; tenant_id: string; template: string }>) {
    for (const p of projects) {
      const builders = templateBuilders(p.template);
      // 行业目录项目：页面由目录定义在创建时一次性生成，不参与手工模板的幂等同步（否则会串成林牧页）
      if (!builders) continue;
      const manifest = builders.manifest(p.id) as DensityStudioPage[];
      const seedDatasets = builders.datasets();
      const pageConfigs = builders.pages(p.id) as Array<Record<string, unknown> & { id: string; regions?: Array<Record<string, unknown>> }>;
      const row = this.db.get<{ pages_json: string; datasets_json: string }>(
        'SELECT pages_json, datasets_json FROM studio_project WHERE id = ?',
        p.id,
      );
      if (!row) continue;

      let pages: DensityStudioPage[];
      let datasets: Record<string, unknown>;
      try {
        pages = JSON.parse(row.pages_json || '[]') as DensityStudioPage[];
        datasets = JSON.parse(row.datasets_json || '{}') as Record<string, unknown>;
      } catch {
        this.logger.warn(`template sync skipped (invalid json): ${p.id}`);
        continue;
      }

      let manifestChanged = false;
      for (const page of manifest) {
        const current = pages.find((x) => x.pageId === page.pageId);
        if (!current) {
          pages.push(page);
          manifestChanged = true;
          continue;
        }
        // 清掉本轮密度调整前的过渡模块（构成明细表/旧趋势位），避免重启后残留成第 4 个模块
        current.modules = current.modules.filter((m) => !/(?:-mix-table|-trend)$/.test(m.moduleId));
        const byId = new Map<string, DensityStudioModule>();
        for (const m of current.modules) byId.set(m.moduleId, m);
        const ordered = page.modules.map((tmpl) => {
          const existing = byId.get(tmpl.moduleId);
          if (!existing) return tmpl;
          // 只同步模板中的布局高度，保留后台改过的绑定与标题
          const options = { ...(existing.options ?? {}) };
          const tplHeight = (tmpl as DensityStudioModule).options?.height;
          if (tplHeight) options.height = tplHeight;
          return { ...existing, options };
        });
        const extras = current.modules.filter((m) => !page.modules.some((t) => t.moduleId === m.moduleId));
        current.modules = [...ordered, ...extras];
        manifestChanged = true;
      }

      let datasetChanged = false;
      for (const [key, value] of Object.entries(seedDatasets)) {
        if (!(key in datasets)) {
          datasets[key] = value;
          datasetChanged = true;
        }
      }

      if (manifestChanged || datasetChanged) {
        const ts = nowDb();
        this.db.run(
          'UPDATE studio_project SET pages_json = ?, datasets_json = ?, updated_at = ? WHERE id = ?',
          JSON.stringify(pages),
          JSON.stringify(datasets),
          ts,
          p.id,
        );
      }

      for (const pageCfg of pageConfigs) {
        const pageItem = this.configs.listPages(p.tenant_id, p.id).find(
          (x) => (((x.page as { id?: string }).id ?? '') === pageCfg.id),
        );
        if (!pageItem) {
          // 新建页面同样固化模板默认值，后面「跟随模板」才有东西可恢复
          const seeded = {
            ...pageCfg,
            regions: ((pageCfg.regions ?? []) as Array<Record<string, unknown>>).map((r) => ({
              ...r,
              optionsBase: { ...((r.options as Record<string, unknown> | undefined) ?? {}) },
            })),
          };
          this.configs.savePage(p.tenant_id, p.id, seeded);
          continue;
        }
        const current = pageItem.page as Record<string, unknown> & { regions?: Array<Record<string, unknown>> };
        const regions = (current.regions ?? []).filter((r) => !/(?:-mix-table|-trend)$/.test(String(r.id)));
        const byRegionId = new Map(regions.map((r) => [String(r.id), r]));
        const tplRegions = (pageCfg.regions ?? []) as Array<Record<string, unknown>>;
        const orderedRegions = tplRegions.map((tmpl) => {
          const existing = byRegionId.get(String(tmpl.id));
          // optionsBase：模板默认值的固化物。后台把展示形态改回「跟随模板」时按它恢复，
          // 不能靠"删掉覆盖项"——删了渲染层就只剩 undefined，FreeChart 会回落成柱状。
          const base = { ...((tmpl.options as Record<string, unknown> | undefined) ?? {}) };
          if (!existing) return { ...tmpl, optionsBase: base };
          const options = { ...((existing.options as Record<string, unknown> | undefined) ?? {}) };
          const tplHeight = (tmpl.options as { height?: number } | undefined)?.height;
          if (tplHeight) options.height = tplHeight;
          return { ...existing, options, optionsBase: base };
        });
        const extraRegions = regions.filter((r) => !tplRegions.some((t) => String(t.id) === String(r.id)));
        this.configs.savePage(p.tenant_id, p.id, { ...current, regions: [...orderedRegions, ...extraRegions] });
      }

      if (manifestChanged || datasetChanged) {
        this.liveCache.clear();
        this.liveStatus.clear();
        this.logger.log(`template pages synced: ${p.id}`);
      }
    }
  }

  /** 模板列表与工作台同源：行业目录（24 个）+ 仍在服役的老手工模板（不含已由行业目录覆盖的 forest/gas） */
  templates() {
    const industry = INDUSTRY_TEMPLATES.map((t) => ({
      key: t.key,
      name: t.name,
      industry: t.industry.join(' / '),
      // 与 createIndustryProject 的默认页数保持一致，否则列表显示 5 页、建出来 6 页
      pages: Math.min(8, 1 + (t.subPages?.length ?? 0)),
      pagePool: 1 + (t.subPages?.length ?? 0),
      description: t.description,
      theme: t.theme,
      layout: t.layout,
      ratio: t.ratio,
      source: 'industry' as const,
    }));
    // 老手工模板不再出现在列表里（行业目录已全覆盖），但仍保留构建器以兼容历史项目
    return industry.map((item) => ({ ...item, marketPages: marketPageFamilies().filter((page) => page.priority !== '可选').map((page) => page.key) }));
  }

  marketRecommendations(input = '') {
    return { input, items: recommendMarketPages(input), source: 'platform-market-catalog' };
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
  async data(projectId: string, pageId: string, dataset: string, options: { seedOnly?: boolean } = {}): Promise<unknown> {
    const row = this.db.get<{ datasets_json: string; pages_json: string }>(
      'SELECT datasets_json, pages_json FROM studio_project WHERE id = ?',
      projectId,
    );
    if (!row) throw new NotFoundException(`项目不存在：${projectId}`);
    const datasets = parseJson<Record<string, unknown>>(row.datasets_json, {});
    const key = `${pageId}:${dataset}`;
    if (!(key in datasets)) throw new NotFoundException(`数据源不存在：${pageId}/${dataset}`);
    const pages = parseJson<StudioPage[]>(row.pages_json, []);
    const binding = pages
      .find((p) => p.pageId === pageId)
      ?.modules.find((m) => m.dataset === dataset)?.binding;
    if (!options.seedOnly && binding) {
      const live = await this.resolveLiveData(projectId, pageId, dataset, binding);
      if (live !== undefined) return live;
    }
    // 列表数据以后台业务记录为准：后台增删改后前台刷新即可看到
    if (dataset === 'list') {
      const records = this.db.all<{ payload_json: string }>(
        "SELECT payload_json FROM studio_record WHERE project_id = ? AND page_id = ? AND module_id LIKE 'records-%' ORDER BY rowid ASC",
        projectId,
        pageId,
      );
      if (records.length) return { list: records.map((r) => parseJson<Record<string, unknown>>(r.payload_json, {})) };
    }
    return datasets[key];
  }

  private liveCache = new Map<string, { at: number; data: unknown }>();
  private liveStatus = new Map<
    string,
    { at: number; ok: boolean; latency: number; source: 'rest' | 'mqtt'; error?: string }
  >();

  /**
   * 现场数据解析：
   * - rest：服务端代理请求现场接口，避免浏览器跨域；轮询周期内复用缓存。
   * - mqtt：由物联平台/网关通过 /ingest 推送最近值，无推送时回退演示数据。
   * 任何异常都不阻塞页面，回退到种子数据并在数据源状态里给出原因。
   */
  private async resolveLiveData(
    projectId: string,
    pageId: string,
    dataset: string,
    binding: StudioModuleBinding,
  ): Promise<unknown | undefined> {
    const key = `${projectId}:${pageId}:${dataset}`;
    const cached = this.liveCache.get(key);
    const ttl = binding.type === 'rest' ? Math.max(1000, Number(binding.poll ?? 15000)) : 3_600_000;
    if (cached && Date.now() - cached.at < ttl) {
      this.liveStatus.set(key, {
        at: cached.at,
        ok: true,
        latency: 0,
        source: binding.type,
      });
      return cached.data;
    }
    if (binding.type === 'mqtt') {
      if (cached) return cached.data;
      return undefined;
    }
    const url = String(binding.fieldUrl ?? binding.url ?? '');
    if (!/^https?:\/\//i.test(url)) return undefined;
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const method = String(binding.method ?? 'GET').toUpperCase();
      const res = await fetch(url, {
        method,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          ...(binding.headers ?? {}),
        },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = (await res.json()) as unknown;
      const data =
        raw && typeof raw === 'object' && 'data' in (raw as Record<string, unknown>)
          ? (raw as Record<string, unknown>).data
          : raw;
      const at = Date.now();
      this.liveCache.set(key, { at, data });
      this.liveStatus.set(key, { at, ok: true, latency: at - started, source: 'rest' });
      return data;
    } catch (e: unknown) {
      const at = Date.now();
      this.liveStatus.set(key, {
        at,
        ok: false,
        latency: at - started,
        source: 'rest',
        error: e instanceof Error ? e.message : '现场接口请求失败',
      });
      this.logger.warn(`field fetch failed ${key}: ${e instanceof Error ? e.message : e}`);
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }

  /** 批量把当前项目的全部模块接到现场网关：同一条基地址 + 页面/数据集路径 */
  applyFieldBindings(
    projectId: string,
    input: { baseUrl?: string; type?: 'rest' | 'mqtt'; topicPrefix?: string; token?: string; tenantId?: string },
  ) {
    const tenantId = input.tenantId ?? DEFAULT_TENANT;
    const project = this.get(projectId, tenantId);
    const type = input.type ?? 'rest';
    if (type === 'rest') {
      const baseUrl = String(input.baseUrl ?? '').trim().replace(/\/+$/, '');
      if (!/^https?:\/\//i.test(baseUrl)) throw new BadRequestException('现场网关地址需为 http(s) 绝对地址');
    } else if (!String(input.topicPrefix ?? '').trim()) {
      throw new BadRequestException('MQTT 接入需填写 Topic 前缀');
    }
    const headers = input.token ? { Authorization: `Bearer ${input.token}` } : undefined;
    let count = 0;
    for (const page of project.pages) {
      for (const m of page.modules) {
        const path = `${encodeURIComponent(projectId)}/${encodeURIComponent(page.pageId)}/${encodeURIComponent(m.dataset)}`;
        const localUrl = `/api/studio/projects/${encodeURIComponent(projectId)}/data/${encodeURIComponent(page.pageId)}/${encodeURIComponent(m.dataset)}`;
        const binding: StudioModuleBinding =
          type === 'rest'
            ? {
                type: 'rest',
                url: localUrl,
                fieldUrl: `${input.baseUrl!.trim().replace(/\/+$/, '')}/${path}`,
                method: 'GET',
                poll: 5000,
                ...(headers ? { headers } : {}),
              }
            : { type: 'mqtt', topic: `${String(input.topicPrefix).trim().replace(/\/+$/, '')}/${path}`, qos: 1 };
        m.binding = binding;
        count += 1;
      }
    }
    const ts = nowDb();
    this.db.run('UPDATE studio_project SET pages_json = ?, updated_at = ? WHERE id = ?', JSON.stringify(project.pages), ts, projectId);
    for (const page of project.pages) {
      const pageItem = this.configs.listPages(tenantId, projectId).find((p) => ((p.page as { id?: string }).id ?? '') === page.pageId);
      if (!pageItem) continue;
      const current = pageItem.page as Record<string, unknown> & { regions?: Array<Record<string, unknown>> };
      const regions = (current.regions ?? []).map((r) => {
        const mod = page.modules.find((m) => m.moduleId === String(r.id));
        return mod ? { ...r, binding: mod.binding } : r;
      });
      this.configs.savePage(tenantId, projectId, { ...current, regions });
    }
    this.liveCache.clear();
    this.liveStatus.clear();
    this.logger.log(`field bindings applied: ${projectId} ${count} modules → ${type}`);
    return { projectId, count, type, baseUrl: input.baseUrl, topicPrefix: input.topicPrefix };
  }

  /** 现场接入状态：逐模块列出绑定与最近一次取数结果，供后台“现场接入”面板展示 */
  dataSourceStatus(projectId: string, tenantId = DEFAULT_TENANT) {
    const project = this.get(projectId, tenantId);
    const items = project.pages.flatMap((p) =>
      p.modules.map((m) => {
        const key = `${projectId}:${p.pageId}:${m.dataset}`;
        const status = this.liveStatus.get(key);
        const cached = this.liveCache.get(key);
        return {
          pageId: p.pageId,
          pageTitle: p.title,
          moduleId: m.moduleId,
          title: m.title,
          dataset: m.dataset,
          binding: m.binding,
          connected: Boolean(status?.ok),
          lastAt: status?.at ? new Date(status.at).toISOString() : '',
          latency: status?.latency ?? null,
          error: status?.error ?? '',
          hasValue: Boolean(cached),
        };
      }),
    );
    return {
      items,
      total: items.length,
      rest: items.filter((x) => x.binding.type === 'rest').length,
      mqtt: items.filter((x) => x.binding.type === 'mqtt').length,
      live: items.filter((x) => x.connected).length,
      error: items.filter((x) => x.error).length,
    };
  }

  /** 单模块联调：立即请求一次现场接口并返回结果摘要 */
  async testBinding(projectId: string, pageId: string, moduleId: string, tenantId = DEFAULT_TENANT) {
    const project = this.get(projectId, tenantId);
    const page = project.pages.find((p) => p.pageId === pageId);
    const module = page?.modules.find((m) => m.moduleId === moduleId);
    if (!page || !module) throw new NotFoundException(`模块不存在：${pageId}/${moduleId}`);
    this.liveCache.delete(`${projectId}:${pageId}:${module.dataset}`);
    const started = Date.now();
    const value = await this.resolveLiveData(projectId, pageId, module.dataset, module.binding);
    const status = this.liveStatus.get(`${projectId}:${pageId}:${module.dataset}`);
    return {
      ok: value !== undefined && Boolean(status?.ok),
      pageId,
      moduleId,
      dataset: module.dataset,
      binding: module.binding,
      latency: Date.now() - started,
      error: status?.error ?? '',
      sample: value,
    };
  }

  /** MQTT/网关推送入口：写最近值，data() 优先返回推送数据 */
  ingest(projectId: string, pageId: string, dataset: string, payload: unknown, tenantId = DEFAULT_TENANT) {
    const project = this.get(projectId, tenantId);
    const exists = project.pages.some((p) => p.pageId === pageId && p.modules.some((m) => m.dataset === dataset));
    if (!exists) throw new NotFoundException(`数据源不存在：${pageId}/${dataset}`);
    if (payload === undefined || payload === null) throw new BadRequestException('推送数据不能为空');
    const key = `${projectId}:${pageId}:${dataset}`;
    this.liveCache.set(key, { at: Date.now(), data: payload });
    this.liveStatus.set(key, { at: Date.now(), ok: true, latency: 0, source: 'mqtt' });
    return { ok: true, key, at: new Date().toISOString() };
  }

  createProject(input: {
    id?: string;
    name?: string;
    industry?: string;
    template?: string;
    status?: 'draft' | 'published';
    tenantId?: string;
    /** 一键生成几页（2~8）：默认 5 页，超出页面池直接 400，不静默截断 */
    pageCount?: number;
  }): StudioProject {
    const template = String(input.template ?? 'forest');
    // 行业目录优先：工作台与后台一键创建都走这里，页面/菜单/主题与目录完全一致
    const catalog = INDUSTRY_BY_KEY.get(template);
    if (catalog) return this.createIndustryProject(catalog, input);
    if (!TEMPLATES[template]) throw new BadRequestException(`未知行业模板：${template}`);
    const name = String(input.name ?? '').trim() || TEMPLATES[template].name;
    if (name.length > 32) throw new BadRequestException('项目名称不能超过 32 个字符');
    const tenantId = input.tenantId ?? DEFAULT_TENANT;
    const id = input.id ?? this.nextProjectId(template);

    if (this.db.get('SELECT id FROM studio_project WHERE id = ?', id)) {
      throw new BadRequestException(`项目标识已存在：${id}`);
    }

    const builders = templateBuilders(template);
    if (!builders) throw new BadRequestException(`未知行业模板：${template}`);
    const pages = builders.manifest(id);
    const datasets = builders.datasets();
    const pageConfigs = builders.pages(id);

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

    this.ensureBusinessSeeded(id, tenantId, template);
    this.logger.log(`project created: ${name} (${id}) pages=${pageConfigs.length}`);
    return this.get(id, tenantId);
  }

  /** 行业目录页定义：首页 + 二级页，统一出 pageId / 标题 / 布局 / 区域 */
  private industryPageDefs(tpl: IndustryTemplate, pageCount = 1 + (tpl.subPages?.length ?? 0)) {
    const defs = [
      {
        pageId: `page-${tpl.key}-home`,
        menuKey: 'home',
        title: tpl.home.title,
        layout: tpl.layout,
        regions: tpl.home.regions,
      },
      ...(tpl.subPages ?? []).map((sp) => ({
        pageId: `page-${tpl.key}-${sp.menuKey}`,
        menuKey: sp.menuKey,
        title: sp.title,
        layout: sp.layout || tpl.layout,
        regions: sp.regions,
      })),
    ];
    return defs.filter((d) => (d.regions?.length ?? 0) > 0).slice(0, pageCount);
  }

  /** 由行业目录一键建项目：页配置 + manifest 一次成型，创建后后台可见、大屏可开 */
  private createIndustryProject(
    tpl: IndustryTemplate,
    input: { id?: string; name?: string; industry?: string; status?: 'draft' | 'published'; tenantId?: string; pageCount?: number },
  ): StudioProject {
    const templateId = `${INDUSTRY_PREFIX}${tpl.key}`;
    const name = String(input.name ?? '').trim() || tpl.projectName || tpl.name;
    if (name.length > 32) throw new BadRequestException('项目名称不能超过 32 个字符');
    const tenantId = input.tenantId ?? DEFAULT_TENANT;
    const id = input.id ?? this.nextProjectId(tpl.key);
    if (this.db.get('SELECT id FROM studio_project WHERE id = ?', id)) {
      throw new BadRequestException(`项目标识已存在：${id}`);
    }

    const pool = 1 + (tpl.subPages?.length ?? 0);
    // 默认把模板里有内容的页全部生成（上限 8 只是防脏数据）。
    // 以前写死 Math.min(5, pool)：智慧 HR 有 6 页就永远少一页，
    // 而且客户要"4 页就够 / 我要 7 页"时还得回头改代码。页数是入参，不是常量。
    const pageCount = input.pageCount == null ? Math.min(8, pool) : Number(input.pageCount);
    if (!Number.isInteger(pageCount) || pageCount < 2 || pageCount > pool) {
      throw new BadRequestException(`页数只能取 2~${pool}（该行业页面池共 ${pool} 页）`);
    }
    const defs = this.industryPageDefs(tpl, pageCount);
    if (defs.length < pageCount) throw new BadRequestException(`行业模板页面不足：${tpl.key}`);

    for (const d of defs) {
      this.configs.savePage(tenantId, id, {
        id: d.pageId,
        title: `${name} · ${d.title}`,
        menuKey: d.menuKey,
        layout: d.layout,
        theme: tpl.theme,
        // 导航只放实际生成的页：否则 tab 比页面多，点开就是空白
        menu: tpl.menu.slice(0, pageCount),
        options: { layoutRatio: tpl.ratio },
        regions: d.regions.map((r) => ({
          id: r.id,
          zone: r.zone,
          component: r.component,
          ...(r.icon ? { icon: r.icon } : {}),
          title: r.title,
          options: r.options ?? {},
          // 模板里显式声明的取数接口必须一起落库：漏了这一步，页面会静默回落到 mock，
          // 表面上看指标都"有数"，实际全是模板内联样例（校园/医疗都踩过）
          ...(r.binding ? { binding: r.binding } : {}),
        })),
      });
    }

    const pages = defs.map((d) => ({
      pageId: d.pageId,
      key: d.menuKey,
      title: d.title,
      subtitle: '',
      menuKey: d.menuKey,
      route: `/screen/${tpl.key}/${d.menuKey}`,
      modules: d.regions.map((r) => ({
        moduleId: r.id,
        title: r.title,
        component: r.component,
        zone: r.zone,
        dataset: r.id,
        // 模板可显式指定 binding（实时接口 / 自有网关），未指定才回落到 mock 源
        binding: (r as { binding?: unknown }).binding ?? {
          type: 'rest' as const,
          url: `/api/mock/${tpl.key}/${d.menuKey}/${r.id}`,
          method: 'GET',
          poll: 15000,
        },
      })),
    }));

    // 每个页面模块挂一个可接管的数据源位（默认空，接入方按 dataset 键 push 真实数据）
    const datasets: Record<string, unknown> = {};
    for (const d of defs) {
      for (const r of d.regions) datasets[`${d.pageId}:${r.id}`] = {};
    }

    const ts = nowDb();
    this.db.run(
      'INSERT INTO studio_project (id, tenant_id, name, industry, template, status, pages_json, datasets_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      tenantId,
      name,
      input.industry ?? tpl.industry.join(' / '),
      templateId,
      input.status ?? 'draft',
      JSON.stringify(pages),
      JSON.stringify(datasets),
      ts,
      ts,
    );

    this.logger.log(`industry project created: ${name} (${id}) template=${tpl.key} pages=${defs.length}`);
    return this.get(id, tenantId);
  }

  /**
   * 模块的模板默认 options。
   * 优先取页面快照里最早一版（versions 正序，只留最近 10 版，老页面可能取不到）。
   * 取不到返回 null —— 调用方按"没有默认值可恢复"处理，不抛错。
   */
  private templateBaseline(
    pageItem: { versions?: Array<{ page: unknown }> },
    moduleId: string,
  ): Record<string, unknown> | null {
    for (const snap of pageItem.versions ?? []) {
      const regions = ((snap.page as { regions?: Array<Record<string, unknown>> } | null)?.regions ?? []) as Array<
        Record<string, unknown>
      >;
      const hit = regions.find((r) => String(r.id) === moduleId);
      const opts = hit?.options as Record<string, unknown> | undefined;
      if (opts && Object.keys(opts).length) return { ...opts };
    }
    return null;
  }

  /**
   * 更新模块数据源绑定（接口 / MQTT），并同步写回页面配置与项目页面清单。
   *
   * `opts.dataPolicy` 决定"接口数据和内联样例数据谁优先"：
   *  - 不传 → source-first（人工动了绑定，默认就是要接口生效）
   *  - auto / inline-first → 按前台配置来，方便锁回样板数据
   * `opts.dataPath` 解决接口字段名不标准（counters / events / trend）的情况。
   */
  updateBinding(
    projectId: string,
    pageId: string,
    moduleId: string,
    binding: unknown,
    tenantId = DEFAULT_TENANT,
    opts: {
      dataPolicy?: string;
      dataPath?: string;
      options?: Record<string, unknown>;
    } = {},
  ) {
    const project = this.get(projectId, tenantId);
    const page = project.pages.find((p) => p.pageId === pageId);
    if (!page) throw new NotFoundException(`页面不存在：${pageId}`);
    const module = page.modules.find((m) => m.moduleId === moduleId);
    if (!module) throw new NotFoundException(`模块不存在：${moduleId}`);
    const nextBinding = normalizeBinding(binding);

    const policy = String(opts.dataPolicy ?? 'source-first').trim();
    if (!['auto', 'source-first', 'inline-first'].includes(policy)) {
      throw new BadRequestException({
        ok: false,
        code: 400,
        message: `dataPolicy 只能是 auto / source-first / inline-first，收到「${policy}」`,
      });
    }
    const dataPath = String(opts.dataPath ?? '').trim();
    if (dataPath) {
      if (dataPath.length > 80) {
        throw new BadRequestException({ ok: false, code: 400, message: '取值路径最长 80 个字符' });
      }
      if (!/^[A-Za-z0-9_.\-\[\]]+$/.test(dataPath)) {
        throw new BadRequestException({
          ok: false,
          code: 400,
          message: '取值路径只能用字母、数字、下划线、点、中划线（例：counters / data.list）',
        });
      }
    }

    const display = normalizeDisplayOptions(opts.options);

    const pageItem = this.configs
      .listPages(tenantId, projectId)
      .find((p) => ((p.page as { id?: string }).id ?? '') === pageId);
    if (!pageItem) throw new NotFoundException(`页面配置不存在：${pageId}`);

    const current = pageItem.page as Record<string, unknown> & {
      regions?: Array<Record<string, unknown>>;
    };
    // 模板默认值：存在 region.optionsBase（建页/模板同步时写入）优先，其次退回最早一版快照。
    // 老页面两者都可能没有，此时 null 仍按"删除覆盖"处理，行为与改版前一致。
    const fallbackBase = this.templateBaseline(pageItem, moduleId);
    const mergeOptions = (
      prev: Record<string, unknown> | undefined,
      base: Record<string, unknown> | null,
    ): Record<string, unknown> => {
      const o: Record<string, unknown> = { ...(prev ?? {}), dataPolicy: policy };
      if (dataPath) o.dataPath = dataPath;
      else delete o.dataPath;
      for (const [k, v] of Object.entries(display)) {
        if (v !== null) {
          o[k] = v;
          continue;
        }
        // 「跟随模板」≠ 删掉这个字段：删了渲染层就再也拿不到模板默认值，
        // FreeChart 会回落到 bar，折线页被静默改成柱状。这里恢复成模板值。
        if (base && k in base) o[k] = base[k];
        else delete o[k];
      }
      return o;
    };
    const regions = (current.regions ?? []).map((r) => {
      if (String(r.id) !== moduleId) return r;
      const base = (r.optionsBase as Record<string, unknown> | undefined) ?? fallbackBase;
      return {
        ...r,
        binding: nextBinding,
        // 老页面第一次被编辑时顺手把基线固化下来，之后不再依赖快照窗口（只留 10 版）
        ...(base ? { optionsBase: base } : {}),
        options: mergeOptions(r.options as Record<string, unknown> | undefined, base),
      };
    });
    this.configs.savePage(tenantId, projectId, { ...current, regions });

    module.binding = nextBinding;
    (module as DensityStudioModule).options = mergeOptions(
      (module as DensityStudioModule).options,
      fallbackBase,
    );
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

  /** 新增页面：配置中心建页 + 项目页面清单同步，后台与大屏两边一致 */
  addPage(projectId: string, input: { title?: string; menuKey?: string; label?: string; copyFromPageId?: string }, tenantId = DEFAULT_TENANT): StudioProject {
    const project = this.get(projectId, tenantId);
    const r = this.configs.addPage(tenantId, projectId, input);
    if ('error' in r) throw new BadRequestException(r.error);

    const item = this.configs.listPages(tenantId, projectId).find((x) => ((x.page as Record<string, unknown>).id ?? '') === r.pageId);
    const cfg = (item?.page ?? {}) as Record<string, any>;
    const menuKey = String(cfg.menuKey ?? '');
    const templateKey = project.template.replace(/^industry-/, '').replace(/^ind-/, '');
    const regions = Array.isArray(cfg.regions) ? (cfg.regions as Array<Record<string, any>>) : [];

    project.pages.push({
      pageId: r.pageId,
      key: menuKey,
      title: String(cfg.title ?? input.title ?? '').split(' · ').pop() ?? '',
      subtitle: '',
      menuKey,
      route: `/screen/${templateKey}/${menuKey}`,
      modules: regions.map((rg) => ({
        moduleId: String(rg.id),
        title: String(rg.title ?? ''),
        component: String(rg.component ?? ''),
        zone: String(rg.zone ?? ''),
        dataset: String(rg.id),
        binding: (rg.binding as StudioModule['binding']) ?? {
          type: 'rest' as const,
          url: `/api/mock/${templateKey}/${menuKey}/${rg.id}`,
          method: 'GET',
          poll: 15000,
        },
      })),
    });
    // 菜单由配置中心写回所有页面；这里只追加项目清单，不改已有页面标题
    this.persistPages(projectId, project.pages);
    this.logger.log(`page added: ${projectId}/${r.pageId} total=${project.pages.length}`);
    return this.get(projectId, tenantId);
  }

  /** 删除页面：首页与最后一页拒绝，配置中心与项目清单同删 */
  removePage(projectId: string, pageId: string, tenantId = DEFAULT_TENANT): StudioProject {
    const project = this.get(projectId, tenantId);
    const r = this.configs.removePage(tenantId, projectId, pageId);
    if ('error' in r) throw new BadRequestException(r.error);
    project.pages = project.pages.filter((p) => p.pageId !== pageId);
    this.persistPages(projectId, project.pages);
    this.logger.log(`page removed: ${projectId}/${pageId} total=${project.pages.length}`);
    return this.get(projectId, tenantId);
  }

  /** 菜单改名 / 排序：一次写回所有页面配置与项目清单 */
  saveMenu(projectId: string, menu: Array<{ key: string; label: string }>, tenantId = DEFAULT_TENANT): StudioProject {
    const project = this.get(projectId, tenantId);
    const r = this.configs.saveMenu(tenantId, projectId, menu);
    if ('error' in r) throw new BadRequestException(r.error);
    this.syncMenuToPages(project, r.menu, tenantId);
    this.persistPages(projectId, project.pages);
    return this.get(projectId, tenantId);
  }

  /** 菜单与项目清单对齐：位置一一对应（页面清单顺序 = 菜单顺序），只改标题，不动 pageId / 路由 */
  private syncMenuToPages(project: StudioProject, menu: Array<{ key: string; label: string }>, tenantId: string): void {
    // 菜单改名只动导航文案，不改页面标题：
    // 页面标题是"这页是什么"（如「互联网医院运行总览」），导航是"点到哪儿"（如「运行总览」），
    // 两者强行同步会把长标题截成短词，后台页面清单随之失去辨识度。
    if (menu.length !== project.pages.length) return;
    void tenantId;
  }

  private persistPages(projectId: string, pages: StudioPage[]): void {
    this.db.run('UPDATE studio_project SET pages_json = ?, updated_at = ? WHERE id = ?', JSON.stringify(pages), nowDb(), projectId);
  }

  /** 项目后台：按页面返回业务数据集合（列定义 + 当前记录） */
  collections(projectId: string, tenantId = DEFAULT_TENANT): { items: StudioBusinessCollection[] } {
    const project = this.get(projectId, tenantId);
    const defs = businessCollections(project.template);
    const items = defs.map((def) => {
      const records = this.db.all<{ id: string; payload_json: string; updated_at: string }>(
        "SELECT id, payload_json, updated_at FROM studio_record WHERE project_id = ? AND page_id = ? AND module_id = ? ORDER BY rowid ASC",
        projectId,
        def.pageId,
        def.moduleId,
      );
      const rows = records.length
        ? records.map((r) => ({ ...parseJson<Record<string, unknown>>(r.payload_json, {}), __id: r.id }))
        : def.rows;
      return {
        ...def,
        rows,
        updatedAt: records[0]?.updated_at ?? def.updatedAt,
      };
    });
    return { items };
  }

  createRecord(projectId: string, pageId: string, moduleId: string, record: unknown, tenantId = DEFAULT_TENANT) {
    this.get(projectId, tenantId);
    const def = this.collectionDef(projectId, pageId, moduleId, tenantId);
    const payload = this.normalizeRecord(record, def);
    const id = `rec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const ts = nowDb();
    this.db.run(
      'INSERT INTO studio_record (id, tenant_id, project_id, page_id, module_id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      tenantId,
      projectId,
      pageId,
      moduleId,
      JSON.stringify(payload),
      ts,
      ts,
    );
    return { id, record: payload };
  }

  updateRecord(projectId: string, pageId: string, moduleId: string, recordId: string, record: unknown, tenantId = DEFAULT_TENANT) {
    this.get(projectId, tenantId);
    const def = this.collectionDef(projectId, pageId, moduleId, tenantId);
    const payload = this.normalizeRecord(record, def);
    const row = this.db.get<{ id: string }>(
      'SELECT id FROM studio_record WHERE id = ? AND project_id = ? AND page_id = ? AND module_id = ?',
      recordId,
      projectId,
      pageId,
      moduleId,
    );
    if (!row) throw new NotFoundException(`记录不存在：${recordId}`);
    this.db.run(
      'UPDATE studio_record SET payload_json = ?, updated_at = ? WHERE id = ?',
      JSON.stringify(payload),
      nowDb(),
      recordId,
    );
    return { id: recordId, record: payload };
  }

  deleteRecord(projectId: string, pageId: string, moduleId: string, recordId: string, tenantId = DEFAULT_TENANT) {
    this.get(projectId, tenantId);
    const row = this.db.get<{ id: string }>(
      'SELECT id FROM studio_record WHERE id = ? AND project_id = ? AND page_id = ? AND module_id = ?',
      recordId,
      projectId,
      pageId,
      moduleId,
    );
    if (!row) throw new NotFoundException(`记录不存在：${recordId}`);
    this.db.run('DELETE FROM studio_record WHERE id = ?', recordId);
    return { ok: true };
  }

  private collectionDef(projectId: string, pageId: string, moduleId: string, tenantId: string) {
    const project = this.get(projectId, tenantId);
    const defs = businessCollections(project.template);
    const def = defs.find((d) => d.pageId === pageId && d.moduleId === moduleId);
    if (!def) throw new NotFoundException(`业务模块不存在：${pageId}/${moduleId}`);
    return def;
  }

  private normalizeRecord(input: unknown, def: StudioBusinessCollection): Record<string, unknown> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new BadRequestException('记录必须是键值对象');
    }
    const allowed = new Set(def.columns.map((c) => String(c.prop ?? '')).filter(Boolean));
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (!allowed.has(k)) continue;
      if (v == null) {
        out[k] = '';
        continue;
      }
      if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') {
        throw new BadRequestException(`字段 ${k} 仅支持字符串/数字/布尔值`);
      }
      out[k] = v;
    }
    if (!Object.keys(out).length) throw new BadRequestException('记录不能为空');
    return out;
  }

  private ensureBusinessSeeded(projectId: string, tenantId: string, template: string) {
    if (!businessCollections(template).length) return;
    const existing = this.db.get<{ c: number }>(
      'SELECT COUNT(*) AS c FROM studio_record WHERE project_id = ?',
      projectId,
    )?.c ?? 0;
    if (existing > 0) return;
    const defs = businessCollections(template);
    const ts = nowDb();
    for (const def of defs) {
      for (const row of def.rows) {
        const id = `rec-${projectId}-${def.moduleId}-${Math.random().toString(36).slice(2, 7)}`;
        this.db.run(
          'INSERT INTO studio_record (id, tenant_id, project_id, page_id, module_id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          id,
          tenantId,
          projectId,
          def.pageId,
          def.moduleId,
          JSON.stringify(row),
          ts,
          ts,
        );
      }
    }
    this.logger.log(`business records seeded: ${projectId} → ${defs.length} collections`);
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

  /** 项目级帮助中心：页面模块、数据接入、后台操作与 AI 建项流程 */
  help(projectId: string, tenantId = DEFAULT_TENANT) {
    const project = this.get(projectId, tenantId);
    const cols = buildForestBusinessCollections();
    const pageDomains = project.pages.map((page) => {
      const col = cols.find((c) => c.pageId === page.pageId);
      const modules = page.modules.map((m) => `${m.title}（${m.dataset}）`).join('、');
      return {
        key: `page-${page.key}`,
        name: page.title,
        status: 'ready',
        summary: `${page.subtitle}。本页共 ${page.modules.length} 个模块，数据从项目数据源接口获取。`,
        sections: [
          {
            title: '这个页面怎么用',
            steps: [
              `从顶部菜单进入「${page.title}」，中心主视觉随本页业务变化，不是通用模板底图。`,
              `左侧与右侧模块：${modules}。`,
              `列表/台账模块右上角「详情 ›」可点击，打开当前数据源的明细抽屉。`,
              `页面数据来自项目 ${project.name} 的页面数据源，后台改绑定或改记录后，前台刷新即生效。`,
            ],
          },
          {
            title: '数据接口怎么接',
            steps: [
              `页面配置接口：GET /api/studio/projects/${project.id}?tenantId=${tenantId}`,
              ...page.modules.map(
                (m) =>
                  `${m.title}：GET /api/studio/projects/${project.id}/data/${page.pageId}/${m.dataset}?tenantId=${tenantId}（当前绑定 ${m.binding.type.toUpperCase()}）`,
              ),
              `列表数据以后台业务记录为准；如需替换为真实系统，在「页面与数据源」里把 ${page.pageId} 对应模块改为 REST 地址或 MQTT Topic。`,
            ],
          },
          {
            title: '后台怎么管',
            steps: [
              `进入「项目管理 → ${project.name} → 业务数据」。`,
              `左侧选择「${page.title}」，右侧表格就是本页可管理的数据集合：${col?.title ?? '业务记录'}。`,
              `点「新增记录」「编辑」「删除」维护数据；保存后前台刷新，列表与详情同步更新。`,
              `如需调整取数地址，回到「页面与数据源」，编辑对应模块的 REST / MQTT 绑定。`,
            ],
          },
          {
            title: '业务闭环',
            steps: [
              `前台首页/列表出现报警或事件 → 点「详情」看台账 → 进入后台业务数据处置 → 前台刷新回显处置结果。`,
              `视频、地图、指标等模块共用项目上下文（tenantId + projectId + pageId），跨页跳转不丢项目。`,
            ],
          },
        ],
        fields: (col?.columns ?? []).map((c) => ({
          key: String(c.prop ?? ''),
          label: String(c.label ?? ''),
          type: 'string',
        })),
        workflow: [
          { from: '前台报警/事件', to: '详情台账', on: '点击详情', note: '展示当前页面数据源的明细记录' },
          { from: '详情台账', to: '后台业务数据', on: '进入项目管理', note: '按页面定位到对应业务集合' },
          { from: '后台记录', to: '前台列表', on: '保存并刷新', note: '列表数据接口读取 studio_record' },
          { from: '数据源绑定', to: '前台模块', on: '保存绑定', note: 'REST / MQTT 地址写回页面配置' },
        ],
        sources: [
          { name: '项目数据接口', protocol: 'REST', note: `/api/studio/projects/${project.id}/data/{pageId}/{dataset}` },
          { name: '实时数据', protocol: 'MQTT', note: '按页面模块绑定 Topic，前台订阅后实时刷新' },
        ],
      };
    });

    const guide = {
      key: 'project-guide',
      name: '平台接入与操作流程',
      status: 'ready',
      summary: `${project.name}（${project.industry}）的项目级帮助：从页面、后台、数据接入到 AI 建项的完整操作路径。`,
      sections: [
        {
          title: '一、一个工业项目怎么落地',
          steps: [
            '明确行业与业务对象：先把「监测对象、报警规则、处置角色、统计口径」四件事定下来。',
            '选行业模板创建项目：项目管理 → 一键创建项目 → 选择行业模板，系统同时生成前台页面、页面模块、中心主视觉、后台业务集合与帮助中心。',
            '按页面接数据：在「页面与数据源」逐模块把演示数据换成现场 REST 接口或 MQTT Topic。',
            '用后台补业务：在「业务数据」按页面新增/编辑/删除记录，形成报警—详情—处置—回显闭环。',
            '发布并验证：点「发布项目」，从前台逐页检查主视觉、模块、详情、后台数据是否一致。',
          ],
        },
        {
          title: '二、页面模块与后台的对应关系',
          steps: [
            '每个前台页面都有固定六类模块：指标卡 KPI、结构图 MIX、中心主视觉 MAP、排行 RANK、业务列表 LIST、明细台账 DETAIL。',
            '后台「页面与数据源」管理这六类模块的取数地址；后台「业务数据」管理列表/台账对应的业务记录。',
            '页面不是六张独立业务表，而是统一的 pageSchema；换行业时换的是模板、页面、模块、主视觉和后台集合，不是换一套代码。',
          ],
        },
        {
          title: '三、接口接入步骤',
          steps: [
            `读取项目：GET /api/studio/projects?tenantId=${tenantId}。`,
            `读取页面与模块：GET /api/studio/projects/${project.id}?tenantId=${tenantId}。`,
            `读取页面数据：GET /api/studio/projects/${project.id}/data/{pageId}/{dataset}。`,
            `修改模块绑定：PATCH /api/studio/projects/${project.id}/pages/{pageId}/modules/{moduleId}/binding，body { binding: { type: 'rest'|'mqtt', url/topic, poll/qos }, tenantId }。`,
            `后台业务记录：GET/POST/PATCH/DELETE /api/studio/projects/${project.id}/collections/{pageId}/{moduleId}/records。`,
            '接入真实系统时保持返回结构不变：KPI {items}、结构 [{name,value}]、地图 {nodes}、列表 {list}、台账 {list}。',
          ],
        },
        {
          title: '四、用 AI 实现一个工业项目的操作流程',
          steps: [
            `输入行业与业务目标：例如“${project.name}，要${project.pages.map((p) => p.title).join('、')}”。`,
            '让 AI 生成项目骨架：行业模板 → 页面清单 → 每页六模块 → 中心主视觉场景 → 后台业务集合 → 帮助中心。',
            '让 AI 生成数据契约：每页每个 dataset 的字段、示例数据、REST/MQTT 绑定；先用模拟数据跑通。',
            '接现场数据：把模拟地址替换为真实接口；在后台逐页验证列表、详情、报警处置。',
            '让 AI 做验收：逐页检查主视觉是否属于本行业、模块标题与数据是否匹配、详情是否可点、后台是否有对应集合、帮助中心是否有本页说明。',
            '沉淀模板：验收通过后把该行业页面/模块/数据契约固化为新模板，下次一键创建。',
          ],
        },
        {
          title: '五、新增一个行业要改什么',
          steps: [
            '新增行业模板定义：页面清单、每页模块、中心主视觉场景、演示数据、后台集合。',
            '前端新增对应 IndustryScene 场景（GIS/2D 主视觉），并在模板 map 模块里按页面传不同 industry key。',
            '后台自动读取模板生成业务集合与帮助中心，不需要再写一套后台页面。',
            '最后补该行业 API 接入手册：字段字典、接口地址、MQTT Topic、报警处置流程。',
          ],
        },
      ],
      fields: [],
      workflow: [
        { from: '新建项目', to: '页面 + 后台 + 帮助', on: '选择行业模板', note: '一次生成完整项目骨架' },
        { from: '演示数据', to: '现场数据', on: '修改模块绑定', note: 'REST / MQTT 按模块替换' },
        { from: '前台报警', to: '后台处置', on: '详情 / 业务数据', note: '形成业务闭环' },
        { from: '验收通过', to: '新行业模板', on: '沉淀模板', note: '复用页面、模块、主视觉与数据契约' },
      ],
      sources: [
        { name: '项目 API', protocol: 'REST', note: '/api/studio/projects' },
        { name: '实时数据', protocol: 'MQTT', note: '按模块 Topic 订阅' },
        { name: '操作手册', protocol: 'Markdown', note: '本页可下载操作手册 / API 文档' },
      ],
    };

    return [guide, ...pageDomains];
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
