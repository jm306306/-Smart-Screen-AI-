/** 管理端 API 客户端（零额外依赖，直接走 vite 代理 /api） */

import { useScreenStore } from '@/stores/screen';

/** 后台所有请求统一带 token：裸 fetch 不带头会被鉴权层当匿名/内网角色拒掉 */
export function authHeaders(extra?: HeadersInit): Record<string, string> {
  const token = location.hash.startsWith('#/admin/lims') ? '' : useScreenStore().token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((extra as Record<string, string>) ?? {}),
  };
}

export interface FieldDef {
  key: string; label: string; type: string; width?: number; filter?: boolean; primary?: boolean; ellipsis?: boolean;
}
export interface DictItem { value: string; label: string; color?: string }
export interface ActionDef {
  key: string; label: string; perm: string; confirm?: string; requireNote?: boolean;
  visibleIn?: string[]; variant?: string;
}
export interface DomainDef {
  key: string; name: string; status: 'ready' | 'planned'; summary: string;
  menus: Array<{ key: string; title: string; path: string; icon?: string; perm: string; group: string }>;
  fields: FieldDef[];
  statusField?: string;
  dictionaries: Array<{ key: string; name: string; items: DictItem[] }>;
  actions: ActionDef[];
  workflow: Array<{ from: string; to: string; on: string; note: string }>;
  notify?: { channels: string[]; delaySec: number; escalate: Array<{ afterSec: number; to: string }>; template: string };
  help: Array<{ title: string; steps: string[] }>;
  sources: Array<{ name: string; protocol: string; note: string }>;
}
export interface Bootstrap {
  product?: 'ssai' | 'lims';
  productName: string;
  user: { id: string; name: string; role: string; perms: string[]; dataScope?: 'all' | 'dept'; deptId?: string; deptName?: string };
  menuTree: Array<{ group: string; items: DomainDef['menus'] }>;
  limsCatalog?: Array<{ key: string; title: string; children: Array<{ key: string; title: string; status: 'ready' | 'partial' | 'planned'; purpose: string; closeLoop: string }> }>;
  domains: DomainDef[];
  dicts: Record<string, DictItem[]>;
  counts: { alarm: { total: number; active: number; l1: number; today: number }; cameras: { total: number; online: number } };
}

/** 两个产品各自缓存：SSAI 中台与 LIMS 后台拿到的菜单树不同，不能共用一份 */
const cacheByProduct: Partial<Record<'ssai' | 'lims', Bootstrap>> = {};

function currentProduct(): 'ssai' | 'lims' {
  return location.hash.startsWith('#/admin/lims') ? 'lims' : 'ssai';
}

export async function getBootstrap(force = false): Promise<Bootstrap> {
  const product = currentProduct();
  const cached = cacheByProduct[product];
  if (cached && !force) return cached;
  // LIMS 后台用会话 Cookie 鉴权（独立登录页），不带大屏的 Bearer token
  const token = product === 'lims' ? '' : useScreenStore().token;
  const res = await fetch(`/api/admin/bootstrap?product=${product}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`bootstrap ${res.status}`);
  cacheByProduct[product] = (await res.json()) as Bootstrap;
  return cacheByProduct[product]!;
}

export function clearBootstrap() { cacheByProduct.ssai = undefined; cacheByProduct.lims = undefined; }

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: authHeaders(init?.headers),
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try {
      const body = await res.json();
      msg = body.message ?? body.error ?? msg;
      if (Array.isArray(msg)) msg = msg.join('；');
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const adminApi = {
  alarms: (params: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') q.set(k, String(v)); });
    return req<{ items: any[]; total: number; page: number; pageSize: number }>(`/api/admin/alarms?${q}`);
  },
  alarm: (id: string) => req<any>(`/api/admin/alarms/${encodeURIComponent(id)}`),
  act: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; message: string; from: string; to: string }>(`/api/admin/alarms/${id}/action`, { method: 'POST', body: JSON.stringify(body) }),
  suppress: () => req<any[]>('/api/admin/alarm-suppress'),
  users: (q = '') => req<any[]>(`/api/admin/users?q=${encodeURIComponent(q)}`),
  createUser: (body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>('/api/admin/users', { method: 'POST', body: JSON.stringify(body) }),
  updateUser: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteUser: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  resetPassword: (id: string, password: string) =>
    req<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}/reset-password`, { method: 'POST', body: JSON.stringify({ password, actor: 'admin' }) }),
  permissions: () => req<Array<{ key: string; name: string; items: Array<{ value: string; label: string }> }>>('/api/admin/permissions'),
  roles: () => req<any[]>('/api/admin/roles'),
  createRole: (body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>('/api/admin/roles', { method: 'POST', body: JSON.stringify(body) }),
  updateRole: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/roles/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteRole: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/roles/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  dicts: (q = '') => req<any[]>(`/api/admin/dicts?q=${encodeURIComponent(q)}`),
  createDict: (body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>('/api/admin/dicts', { method: 'POST', body: JSON.stringify(body) }),
  updateDict: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/dicts/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteDict: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/dicts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  configs: () => req<any[]>('/api/admin/configs'),
  saveConfig: (key: string, value: string) =>
    req<{ ok: boolean }>(`/api/admin/configs/${encodeURIComponent(key)}`, { method: 'PATCH', body: JSON.stringify({ value, actor: 'admin' }) }),
  audit: (params: Record<string, string | number | undefined> = {}) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') q.set(k, String(v)); });
    return req<{ items: any[]; total: number; page: number; pageSize: number }>(`/api/admin/audit?${q}`);
  },
  cameras: () => req<any[]>('/api/admin/video/cameras'),
  updateStreams: (id: string, body: { webrtc?: string; hls?: string; flv?: string; mp4?: string; preferred?: string }) =>
    req<any>(`/api/admin/video/cameras/${encodeURIComponent(id)}/streams`, { method: 'PATCH', body: JSON.stringify(body) }),
  help: () => req<Array<{ key: string; name: string; status: string; summary: string; sections: Array<{ title: string; steps: string[] }>; fields: FieldDef[]; workflow: any[]; notify?: any; sources: any[] }>>('/api/admin/help'),
};

export interface NoticeRow {
  id: string; title: string; body: string; link: string | null;
  refType: string | null; refId: string | null;
  readAt: string | null; createdAt: string;
}

/** 站内通知：顶栏铃铛用，只认会话身份，不能按 query 看别人的消息 */
export const noticeApi = {
  list: (unread = false, limit = 20) =>
    req<{ rows: NoticeRow[]; summary: { unread: number; total: number } }>(
      `/api/admin/notices?${unread ? 'unread=1&' : ''}limit=${limit}`,
    ),
  read: (id: string) => req<{ ok: boolean }>(`/api/admin/notices/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  readAll: () => req<{ ok: boolean; count: number }>('/api/admin/notices/read-all', { method: 'POST' }),
};

/** 系统配置读写：审批阈值、报警超时这些都走这张表，改完立刻生效不重启 */
export const configApi = {
  list: (grp?: string) => req<Array<{ key: string; value: string; label: string; grp: string; updatedAt: string }>>(
    `/api/admin/configs${grp ? `?grp=${encodeURIComponent(grp)}` : ''}`,
  ),
  set: (key: string, value: string) =>
    req<{ ok: boolean }>(`/api/admin/configs/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: JSON.stringify({ value }),
    }),
};

export function dictOf(boot: Bootstrap | null, type: string): DictItem[] {
  return boot?.dicts?.[type] ?? [];
}

export function labelOf(boot: Bootstrap | null, type: string, value: unknown): string {
  return dictOf(boot, type).find((i) => i.value === value)?.label ?? String(value ?? '—');
}

export function statusClass(boot: Bootstrap | null, type: string, value: unknown): string {
  const color = dictOf(boot, type).find((i) => i.value === value)?.color ?? '';
  return color ? `st-${color}` : '';
}
