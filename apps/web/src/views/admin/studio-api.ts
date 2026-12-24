/** 项目管理 / 页面数据源 API（走 vite 代理 /api） */

import { useScreenStore } from '@/stores/screen';

export interface StudioBinding {
  type: 'rest' | 'mqtt';
  url?: string;
  method?: string;
  poll?: number;
  topic?: string;
  qos?: number;
  fieldUrl?: string;
}

export interface StudioModule {
  moduleId: string;
  title: string;
  component: string;
  zone: string;
  dataset: string;
  binding: StudioBinding;
  /** 前台取值配置：dataPolicy（接口/内联谁优先）、dataPath（点号取值路径）等 */
  options?: { dataPolicy?: string; dataPath?: string } & Record<string, unknown>;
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

export interface ProjectTemplate {
  key: string;
  name: string;
  industry: string;
  /** 默认生成的页数（向后兼容，仍是 5） */
  pages: number;
  /** 该行业可用的页面池上限，创建时可在此范围内选页数 */
  pagePool?: number;
  description: string;
}

export interface ProjectSummary extends Omit<StudioProject, 'pages'> {}

export interface BusinessColumn {
  prop: string;
  label: string;
  width?: number;
  align?: string;
  type?: string;
}

export interface BusinessCollection {
  id: string;
  pageId: string;
  pageTitle: string;
  moduleId: string;
  title: string;
  columns: BusinessColumn[];
  rows: Array<Record<string, unknown>>;
  updatedAt: string;
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  // 与 core/data-bridge/http 保持同一鉴权口径：token 来自 screen-store
  const token = useScreenStore().token;
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const body = await res.json();
      msg = body.message ?? body.error ?? msg;
      if (Array.isArray(msg)) msg = msg.join('；');
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function listProjectTemplates(): Promise<ProjectTemplate[]> {
  return (await req<{ items: ProjectTemplate[] }>('/api/studio/templates')).items;
}

export async function listProjects(tenantId = 'local-bjgd'): Promise<ProjectSummary[]> {
  return (await req<{ items: ProjectSummary[] }>(`/api/studio/projects?tenantId=${encodeURIComponent(tenantId)}`)).items;
}

export async function getProject(id: string, tenantId = 'local-bjgd'): Promise<StudioProject> {
  return req<StudioProject>(`/api/studio/projects/${encodeURIComponent(id)}?tenantId=${encodeURIComponent(tenantId)}`);
}

export async function createProject(body: {
  name: string;
  industry?: string;
  template?: string;
  tenantId?: string;
  /** 本次生成的页面数量，取值 2~pagePool */
  pageCount?: number;
}): Promise<StudioProject> {
  return req<StudioProject>('/api/studio/projects', {
    method: 'POST',
    body: JSON.stringify({ tenantId: 'local-bjgd', ...body }),
  });
}

/** 新增页面：配置中心 + 项目页面清单一次写回（4/6/7/8 页同理） */
export async function addProjectPage(
  projectId: string,
  input: { title: string; copyFromPageId?: string; menuKey?: string; label?: string; tenantId?: string },
): Promise<StudioProject> {
  return req(`/api/studio/projects/${encodeURIComponent(projectId)}/pages`, {
    method: 'POST',
    body: JSON.stringify({ tenantId: 'local-bjgd', ...input }),
  });
}

/** 删除页面：首页与最后一页服务端会拒 */
export async function removeProjectPage(
  projectId: string,
  pageId: string,
  tenantId = 'local-bjgd',
): Promise<StudioProject> {
  return req(
    `/api/studio/projects/${encodeURIComponent(projectId)}/pages/${encodeURIComponent(pageId)}?tenantId=${encodeURIComponent(tenantId)}`,
    { method: 'DELETE' },
  );
}

/** 菜单改名 / 排序：一次写回所有页面，保证大屏导航一致 */
export async function saveProjectMenu(
  projectId: string,
  menu: { key: string; label: string }[],
  tenantId = 'local-bjgd',
): Promise<StudioProject> {
  return req(`/api/studio/projects/${encodeURIComponent(projectId)}/menu`, {
    method: 'POST',
    body: JSON.stringify({ tenantId, menu }),
  });
}

export async function updateModuleBinding(
  projectId: string,
  pageId: string,
  moduleId: string,
  binding: StudioBinding,
  opts: { dataPolicy?: string; dataPath?: string; options?: Record<string, unknown> } = {},
): Promise<StudioProject> {
  return req<StudioProject>(
    `/api/studio/projects/${encodeURIComponent(projectId)}/pages/${encodeURIComponent(pageId)}/modules/${encodeURIComponent(moduleId)}/binding`,
    {
      method: 'PATCH',
      body: JSON.stringify({ binding, tenantId: 'local-bjgd', ...opts }),
    },
  );
}

export async function publishProject(projectId: string): Promise<StudioProject> {
  return req<StudioProject>(`/api/studio/projects/${encodeURIComponent(projectId)}/publish`, {
    method: 'POST',
    body: JSON.stringify({ tenantId: 'local-bjgd' }),
  });
}

export async function listCollections(projectId: string, tenantId = 'local-bjgd'): Promise<BusinessCollection[]> {
  return (
    await req<{ items: BusinessCollection[] }>(
      `/api/studio/projects/${encodeURIComponent(projectId)}/collections?tenantId=${encodeURIComponent(tenantId)}`,
    )
  ).items;
}

export async function createRecord(
  projectId: string,
  pageId: string,
  moduleId: string,
  record: Record<string, unknown>,
): Promise<{ id: string; record: Record<string, unknown> }> {
  return req<{ id: string; record: Record<string, unknown> }>(`/api/studio/projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(pageId)}/${encodeURIComponent(moduleId)}/records`, {
    method: 'POST',
    body: JSON.stringify({ record, tenantId: 'local-bjgd' }),
  });
}

export async function updateRecord(
  projectId: string,
  pageId: string,
  moduleId: string,
  recordId: string,
  record: Record<string, unknown>,
): Promise<{ id: string; record: Record<string, unknown> }> {
  return req<{ id: string; record: Record<string, unknown> }>(
    `/api/studio/projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(pageId)}/${encodeURIComponent(moduleId)}/records/${encodeURIComponent(recordId)}`,
    { method: 'PATCH', body: JSON.stringify({ record, tenantId: 'local-bjgd' }) },
  );
}

export async function deleteRecord(
  projectId: string,
  pageId: string,
  moduleId: string,
  recordId: string,
): Promise<{ ok: boolean }> {
  return req<{ ok: boolean }>(
    `/api/studio/projects/${encodeURIComponent(projectId)}/collections/${encodeURIComponent(pageId)}/${encodeURIComponent(moduleId)}/records/${encodeURIComponent(recordId)}?tenantId=local-bjgd`,
    { method: 'DELETE' },
  );
}

export async function previewDataset(url: string): Promise<unknown> {
  return req<unknown>(url);
}

export interface DataSourceStatusItem {
  pageId: string;
  pageTitle: string;
  moduleId: string;
  title: string;
  dataset: string;
  binding: StudioBinding;
  connected: boolean;
  lastAt: string;
  latency: number | null;
  error: string;
  hasValue: boolean;
}

export interface DataSourceStatus {
  items: DataSourceStatusItem[];
  total: number;
  rest: number;
  mqtt: number;
  live: number;
  error: number;
}

export async function applyFieldBindings(
  projectId: string,
  body: { baseUrl?: string; type: 'rest' | 'mqtt'; topicPrefix?: string; token?: string },
): Promise<{ count: number; type: string }> {
  return req<{ count: number; type: string }>(`/api/studio/projects/${encodeURIComponent(projectId)}/field-bindings`, {
    method: 'POST',
    body: JSON.stringify({ ...body, tenantId: 'local-bjgd' }),
  });
}

export async function getDataSourceStatus(projectId: string): Promise<DataSourceStatus> {
  return req<DataSourceStatus>(`/api/studio/projects/${encodeURIComponent(projectId)}/data-sources/status?tenantId=local-bjgd`);
}

export async function testModuleBinding(
  projectId: string,
  pageId: string,
  moduleId: string,
): Promise<{ ok: boolean; latency: number; error: string; sample?: unknown }> {
  return req<{ ok: boolean; latency: number; error: string; sample?: unknown }>(
    `/api/studio/projects/${encodeURIComponent(projectId)}/pages/${encodeURIComponent(pageId)}/modules/${encodeURIComponent(moduleId)}/test`,
    { method: 'POST', body: JSON.stringify({ tenantId: 'local-bjgd' }) },
  );
}

/** 前台预览地址（保留租户 / 项目 / 当前页上下文） */
export function buildPreviewUrl(project: StudioProject, pageId?: string): string {
  const q = new URLSearchParams({
    tenantId: project.tenantId,
    projectId: project.id,
    innerToken: 'mock-inner-admin',
  });
  if (pageId) q.set('pageId', pageId);
  return `/?${q.toString()}#/`;
}
