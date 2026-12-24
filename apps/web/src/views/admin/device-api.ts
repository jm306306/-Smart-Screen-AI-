/**
 * 设备台账 / 点位映射 API（/api/v1）。
 *
 * 与大屏取数用的 /api/v1 只读查询共用同一套契约，区别是这里带写操作，
 * 所以必须带后台登录态（authHeaders 统一注入 Authorization）。
 */
import { authHeaders } from './admin-api';

export interface DeviceMeta {
  protocols: string[];
  assetStatus: string[];
  dataTypes: string[];
  freshMs: number;
}

export interface DeviceRow {
  id: string;
  site_id: string;
  site_name: string;
  name: string;
  code: string | null;
  asset_type: string | null;
  model: string | null;
  vendor: string | null;
  status: string;
  protocol: string | null;
  gateway_id: string | null;
  ip: string | null;
  last_seen: string | null;
  heartbeatAt: string | null;
  point_count: number;
  point_enabled: number;
  point_fresh: number;
  /** 严格以心跳为准，不含台账 status 兜底 */
  online: boolean;
  /** 配了协议 + 网关才算登记接入 */
  linked: boolean;
}

export interface PointRow {
  id: string;
  asset_id: string;
  asset_name: string;
  name: string;
  code: string | null;
  metric: string;
  unit: string | null;
  data_type: string;
  normal_min: number | null;
  normal_max: number | null;
  precision_: number;
  protocol: string | null;
  address: string | null;
  params: string | null;
  sampling: number | null;
  enabled: number;
  last_value: number | null;
  last_ts: string | null;
  fresh: boolean;
  mapped: boolean;
}

export interface DeviceKeyRow {
  id: string;
  tenant_id: string;
  gateway_id: string;
  name: string;
  /** 明文前 12 位，用于列表辨识；完整明文只在创建时返回一次 */
  prefix: string;
  status: 'enabled' | 'disabled' | string;
  last_used: string | null;
  created_at: string | null;
  created_by: string | null;
}

export interface CreatedDeviceKey {
  id: string;
  gatewayId: string;
  name: string;
  prefix: string;
  key: string;
  note: string;
}

interface Envelope<T> {
  code: number;
  message: string;
  requestId: string;
  data: T;
}

const BASE = '/api/v1';

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: authHeaders(init?.headers),
  });
  let body: Envelope<T> | null = null;
  try {
    body = (await res.json()) as Envelope<T>;
  } catch {
    body = null;
  }
  if (!res.ok || !body || body.code !== 0) {
    throw new Error(body?.message ?? `请求失败（${res.status}）`);
  }
  return body.data;
}

export const deviceApi = {
  meta: () => req<DeviceMeta>(`${BASE}/devices/meta`),

  listAssets: (params: { siteId?: string; keyword?: string; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.siteId) q.set('siteId', params.siteId);
    if (params.keyword) q.set('keyword', params.keyword);
    if (params.limit) q.set('limit', String(params.limit));
    return req<{ items: DeviceRow[]; total: number }>(`${BASE}/devices?${q}`);
  },

  getAsset: (id: string) => req<DeviceRow & { points: PointRow[] }>(`${BASE}/devices/${encodeURIComponent(id)}`),

  createAsset: (body: Record<string, unknown>) =>
    req<DeviceRow>(`${BASE}/devices`, { method: 'POST', body: JSON.stringify(body) }),

  updateAsset: (id: string, body: Record<string, unknown>) =>
    req<DeviceRow>(`${BASE}/devices/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),

  deleteAsset: (id: string) =>
    req<{ id: string; removedPoints: number }>(`${BASE}/devices/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listPoints: (params: { assetId?: string; keyword?: string; limit?: number } = {}) => {
    const q = new URLSearchParams();
    if (params.assetId) q.set('assetId', params.assetId);
    if (params.keyword) q.set('keyword', params.keyword);
    if (params.limit) q.set('limit', String(params.limit));
    return req<{ items: PointRow[]; total: number }>(`${BASE}/points?${q}`);
  },

  /** 大屏度量契约：扁平 {label,value,unit,status}，回显点位名与校验绑定都用它 */
  metrics: (ids: string[]) =>
    req<{ count: number; items: Array<{ pointId: string; label: string; value: string; unit: string | null; status: string; assetName: string | null }> }>(
      `${BASE}/points/metric?ids=${ids.map((x) => encodeURIComponent(x)).join(',')}`,
    ),

  createPoint: (assetId: string, body: Record<string, unknown>) =>
    req<PointRow>(`${BASE}/devices/${encodeURIComponent(assetId)}/points`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updatePoint: (id: string, body: Record<string, unknown>) =>
    req<PointRow>(`${BASE}/points/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),

  deletePoint: (id: string) =>
    req<{ id: string }>(`${BASE}/points/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  latest: (id: string) =>
    req<{
      pointId: string; value: number | null; ts: string | null; quality: string;
      overLimit: boolean; fresh: boolean; normalMin: number | null; normalMax: number | null;
    }>(`${BASE}/points/${encodeURIComponent(id)}/latest`),

  /** 模拟网关回填一个读数（联调/演示用，生产由边缘网关调用） */
  pushReading: (id: string, value: number, source = 'console') =>
    req<{ pointId: string; ts: string; value: number; overLimit: boolean }>(
      `${BASE}/points/${encodeURIComponent(id)}/reading`,
      { method: 'POST', body: JSON.stringify({ value, source }) },
    ),

  sites: () => req<{ items: Array<{ id: string; name: string }> }>(`${BASE}/sites`),

  /* ---------------- 网关凭证 ---------------- */

  listKeys: () => req<{ items: DeviceKeyRow[] }>(`${BASE}/device-keys`),

  keyGateways: () =>
    req<{ items: Array<{ gatewayId: string; assetCount: number; keyCount: number }> }>(
      `${BASE}/device-keys/gateways`,
    ),

  createKey: (body: { gatewayId: string; name: string }) =>
    req<CreatedDeviceKey>(`${BASE}/device-keys`, { method: 'POST', body: JSON.stringify(body) }),

  updateKey: (id: string, body: { name?: string; status?: string }) =>
    req<{ ok: boolean; id: string; status: string }>(`${BASE}/device-keys/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteKey: (id: string) =>
    req<{ ok: boolean; id: string }>(`${BASE}/device-keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
