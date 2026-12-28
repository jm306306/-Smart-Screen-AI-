/**
 * 检测实验室（LIMS）后台 API（/api/admin/lims）
 *
 * 与 hr-api 同一套约定：带后台登录态；失败把后端 message 原样抛出。
 * 这里特别重要的一点：签名请求只带"步骤 + 密码 + 意见"，不带签名人——
 * 签名人由服务端从会话取，前端说自己是谁不算数。
 */
import { authHeaders } from './admin-api';

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: authHeaders(init?.headers) });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      msg = body.message ?? body.error ?? msg;
      if (Array.isArray(msg)) msg = msg.join('；');
    } catch { /* 非 JSON 响应，保留状态码 */ }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export interface LimsCategory {
  id: string; code: string; name: string; matrix: string | null;
  standardCode: string | null; standardName: string | null;
}
export interface LimsItem {
  id: string; code: string; name: string; categoryId: string; categoryName: string | null;
  unit: string; limitOp: string; limitValue: number; decimals: number;
  methodCode: string | null; methodName: string | null;
}
export interface LimsSignStep { step: string; label: string; perm: string; from: string; to: string }

export interface LimsMeta {
  categories: LimsCategory[];
  items: LimsItem[];
  standards: Array<{ id: string; code: string; name: string; version: string; effectiveDate: string }>;
  methods: Array<{ id: string; code: string; name: string; version: string }>;
  flow: LimsSignStep[];
  statusLabels: Record<string, string>;
  stats: {
    tasks: number; pending: number; entered: number; crossed: number; reviewed: number; approved: number; fail: number;
    entrusts: number; samples: number; signs: number;
  };
  tenantId: string;
  modules: Array<{ key: string; name: string; status: string }>;
}

export interface LimsDashboard {
  kpi: Record<string, number>;
  stages: Array<{ status: string; label: string; count: number }>;
  recent: Array<{ entity: string; entityId: string; action: string; actor: string; createdAt: string }>;
  workflow: Array<{ key: string; label: string; description: string }>;
}

export interface SampleRow {
  id: string; code: string; name: string; kind: string; status: string; receivedAt: string | null; createdAt: string;
  entrustId: string; entrustNo: string; client: string; categoryName: string | null;
  taskCount: number; approvedCount: number;
}

export interface EntrustRow {
  id: string; no: string; client: string; contractNo: string | null; bizType: string;
  status: string; dueAt: string | null; note: string | null; createdAt: string;
  sampleCount: number; taskCount: number; approvedCount: number; failCount: number;
  /** 已存在有效报告时回填单号，前端据此禁掉"再出一份" */
  reportNo?: string | null; reportStatus?: string | null;
}

export interface TaskRow {
  id: string; entrustId: string; entrustNo: string; client: string; dueAt: string | null;
  sampleId: string; sampleCode: string; sampleName: string; sampleKind: string;
  itemId: string; itemCode: string; itemName: string;
  unit: string | null; limitOp: string | null; limitValue: number | null;
  analyst: string | null; result: string | null; judge: string | null; status: string;
  signCount: number; lastSigner: string | null; lastStep: string | null;
  enteredAt: string | null; updatedAt: string;
}

export interface SignRow {
  id: string; step: string; signerName: string; signerAccount: string;
  reason: string | null; payloadHash: string; hash: string; signedAt: string;
  /** 签名时点的手写签名图（data:image/png;base64）；没设签名的账号为空 */
  image?: string | null;
}

export interface ReportRow {
  id: string; no: string; entrustId: string; entrustNo: string; title: string;
  client: string; contractNo: string | null; categoryName: string | null; standardCode: string | null;
  status: string; conclusion: string | null; issuedAt: string | null; createdAt: string;
  signCount: number; lastSigner: string | null;
  /** 本份是修订版时，指向被替代的那份报告（作废后重出才会有） */
  supersedes: string | null; supersedesNo: string | null;
  voidedAt: string | null; voidedBy: string | null; voidReason: string | null;
  stats: { total: number; pass: number; fail: number; na: number } | null;
}
export interface CalcResult {
  taskId: string; itemCode: string; itemName: string;
  input: number; unitIn: string; unit: string; converted: number;
  decimals: number; rounded: number;
  lod: number | null; belowLod: boolean;
  display: string; judge: 'pass' | 'fail' | 'na';
  /** 每一步的口径，前端原样展示，客户问"怎么判的"就看这个 */
  steps: string[];
}
export interface AttachRow {
  id: string; entity: 'task' | 'report'; entityId: string; name: string; mime: string | null;
  size: number; sha256: string; note: string | null; uploader: string | null; createdAt: string;
}
export interface ReportSnapshot {
  entrustNo: string; client: string; contractNo: string | null; bizType: string; dueAt: string | null;
  categoryName: string; standardCode: string; stats: { total: number; pass: number; fail: number; na: number };
  /** 生成报告时冻进快照的原始记录清单（之后再加附件也不会改写已签发报告） */
  attachments?: Array<{ name: string; sha256: string; size: number; createdAt: string }>;
  qc?: { total: number; pass: number; fail: number };
  samples: Array<{
    code: string; name: string; kind: string;
    rows: Array<{ itemCode: string; itemName: string; methodCode: string | null; methodName: string | null; unit: string | null; limitOp: string | null; limitValue: number | null; result: string | null; judge: string | null; analyst: string | null }>;
  }>;
}
export interface ReportDetail {
  id: string; no: string; entrustId: string; title: string; client: string; contractNo: string | null;
  categoryName: string | null; standardCode: string | null; status: string; conclusion: string | null;
  note: string | null; issuedAt: string | null; createdAt: string; createdBy: string | null;
  supersedes: string | null; supersedesNo: string | null;
  voidedAt: string | null; voidedBy: string | null; voidReason: string | null;
  snapshot: ReportSnapshot; signs: SignRow[];
  labels: Record<string, string>; steps: LimsSignStep[];
  /** 纸面验真块：短码给人念、二维码给扫码、URL 给复制 */
  verify: { code: string; digest: string; url: string; qr: string | null };
}
export interface AuditRow {
  id: string; entity: string; entityId: string | null; action: string;
  detail: string | null; actor: string | null; createdAt: string; hash: string;
}

export const limsApi = {
  meta: () => req<LimsMeta>('/api/admin/lims/meta'),
  dashboard: () => req<LimsDashboard>('/api/admin/lims/dashboard'),
  samples: (q: { status?: string; keyword?: string } = {}) => {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => { if (v) p.set(k, v); });
    return req<{ rows: SampleRow[] }>(`/api/admin/lims/samples${p.toString() ? `?${p}` : ''}`);
  },
  sampleStatus: (id: string, status: string, reason?: string) =>
    req<{ id: string; status: string }>(`/api/admin/lims/samples/${id}/status`, {
      method: 'POST', body: JSON.stringify({ status, reason }),
    }),
  entrusts: (q: { status?: string; keyword?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.status) p.set('status', q.status);
    if (q.keyword) p.set('keyword', q.keyword);
    return req<{ rows: EntrustRow[] }>(`/api/admin/lims/entrusts${p.toString() ? `?${p}` : ''}`);
  },
  createEntrust: (body: Record<string, unknown>) =>
    req<{ id: string; no: string; sampleCount: number; taskCount: number }>('/api/admin/lims/entrusts', {
      method: 'POST', body: JSON.stringify(body),
    }),
  tasks: (q: { status?: string; entrustId?: string; keyword?: string; mine?: string } = {}) => {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => { if (v) p.set(k, v); });
    return req<{ rows: TaskRow[]; labels: Record<string, string>; steps: LimsSignStep[] }>(
      `/api/admin/lims/tasks${p.toString() ? `?${p}` : ''}`,
    );
  },
  calcResult: (id: string, value: string, unit?: string) =>
    req<CalcResult>(`/api/admin/lims/tasks/${id}/calc`, {
      method: 'POST', body: JSON.stringify({ value, unit }),
    }),
  enterResult: (id: string, result: string, unit?: string, clientReqId?: string) =>
    req<{ result: string; judge: string; status: string; calc: CalcResult; replay?: boolean }>(`/api/admin/lims/tasks/${id}/result`, {
      method: 'PATCH', body: JSON.stringify({ result, unit, clientReqId }),
    }),
  sign: (id: string, step: string, password: string, reason: string) =>
    req<{ step: string; status: string; hash: string }>(`/api/admin/lims/tasks/${id}/sign`, {
      method: 'POST', body: JSON.stringify({ step, password, reason }),
    }),
  signs: (targetId: string) => req<{ rows: SignRow[]; chainOk: boolean }>(`/api/admin/lims/signs?targetId=${encodeURIComponent(targetId)}`),
  audit: (q: { entityId?: string; action?: string; limit?: number } = {}) => {
    const p = new URLSearchParams();
    if (q.entityId) p.set('entityId', q.entityId);
    if (q.action) p.set('action', q.action);
    p.set('limit', String(q.limit ?? 100));
    return req<{ rows: AuditRow[]; verify: { ok: boolean; total: number; brokenAt: string | null; brokenIndex: number } }>(
      `/api/admin/lims/audit?${p}`,
    );
  },
  reports: (q: { status?: string; keyword?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.status) p.set('status', q.status);
    if (q.keyword) p.set('keyword', q.keyword);
    return req<{ rows: ReportRow[]; labels: Record<string, string>; steps: LimsSignStep[] }>(
      `/api/admin/lims/reports${p.toString() ? `?${p}` : ''}`,
    );
  },
  createReport: (body: { entrustId: string; note?: string }) =>
    req<{ id: string; no: string; conclusion: string; supersedes: string | null; stats: { total: number; pass: number; fail: number } }>(
      '/api/admin/lims/reports', { method: 'POST', body: JSON.stringify(body) },
    ),
  reportDetail: (id: string) => req<ReportDetail>(`/api/admin/lims/reports/${id}`),
  signReport: (id: string, step: string, password: string, reason: string) =>
    req<{ step: string; status: string; hash: string }>(`/api/admin/lims/reports/${id}/sign`, {
      method: 'POST', body: JSON.stringify({ step, password, reason }),
    }),
  /** 作废已签发的报告：必须写原因 + 重输密码，作废后原报告只读留档 */
  voidReport: (id: string, reason: string, password: string) =>
    req<{ id: string; status: string; no: string; voidedAt: string; voidedBy: string; reason: string }>(
      `/api/admin/lims/reports/${id}/void`, { method: 'POST', body: JSON.stringify({ reason, password }) },
    ),
  verifyAudit: () => req<{ ok: boolean; total: number; brokenAt: string | null; brokenIndex: number }>(
    '/api/admin/lims/audit/verify', { method: 'POST' },
  ),
  /** 我的签名档案：只有本人能读写 */
  mySignature: () => req<{ has: boolean; image: string | null; updatedAt: string | null }>('/api/admin/lims/signature'),
  saveSignature: (image: string) =>
    req<{ has: boolean; image: string; updatedAt: string }>('/api/admin/lims/signature', {
      method: 'PUT', body: JSON.stringify({ image }),
    }),
  clearSignature: () => req<{ has: boolean; image: null; updatedAt: null }>('/api/admin/lims/signature', { method: 'DELETE' }),
  // ── 质控 ──
  qc: (q: { taskId?: string; entrustId?: string; verdict?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.taskId) p.set('taskId', q.taskId);
    if (q.entrustId) p.set('entrustId', q.entrustId);
    if (q.verdict) p.set('verdict', q.verdict);
    return req<{ rows: QcRow[]; kinds: QcKind[]; rules: QcRules }>(`/api/admin/lims/qc${p.toString() ? `?${p}` : ''}`);
  },
  qcSummary: (entrustId?: string) =>
    req<{ total: number; pass: number; fail: number; fails: QcRow[] }>(
      `/api/admin/lims/qc/summary${entrustId ? `?entrustId=${encodeURIComponent(entrustId)}` : ''}`,
    ),
  createQc: (body: { taskId: string; kind: string; data: Record<string, number> }) =>
    req<{ id: string; kind: string; metric: number; verdict: 'pass' | 'fail'; reason: string; createdAt: string }>(
      '/api/admin/lims/qc', { method: 'POST', body: JSON.stringify(body) },
    ),
  // ── 原始记录 / 附件 ──
  attachments: (entity: 'task' | 'report', entityId: string) => {
    const p = new URLSearchParams({ entity, entityId });
    return req<{ rows: AttachRow[] }>(`/api/admin/lims/attachments?${p}`);
  },
  /** 直接把 File 当 body 发（octet-stream），不套 base64，8MB 以内都行 */
  uploadAttach: async (file: File, entity: 'task' | 'report', entityId: string, note?: string) => {
    const p = new URLSearchParams({ entity, entityId, name: file.name });
    if (note) p.set('note', note);
    const res = await fetch(`/api/admin/lims/attachments?${p}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': file.type || 'application/octet-stream' }),
      body: file,
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { const b = await res.json(); msg = b.message ?? b.error ?? msg; } catch { /* 忽略非 JSON */ }
      throw new Error(msg);
    }
    return (await res.json()) as { id: string; name: string; size: number; sha256: string; createdAt: string };
  },
  verifyAttach: (id: string) =>
    req<{ id: string; ok: boolean; actual: string | null; expected: string; size?: number; reason: string }>(
      `/api/admin/lims/attachments/${id}/verify`, { method: 'POST', body: '{}' },
    ),
  attachUrl: (id: string) => `/api/admin/lims/attachments/${id}/raw`,
};

export interface QcKind { key: string; label: string; hint: string }
export interface QcRules { parallelMaxRpd: number; spikeLow: number; spikeHigh: number; curveMinR: number; blankLimitRatio: number }
export interface QcRow {
  id: string; taskId: string; entrustId?: string; sampleCode?: string; sampleName?: string;
  itemName?: string; unit?: string; kind: string; kindLabel?: string;
  metric: number; verdict: 'pass' | 'fail'; reason: string;
  data?: Record<string, number> | null; createdBy?: string; createdAt: string;
}

export interface VerifyResult {
  found: boolean;
  valid: boolean;
  reasons?: string[];
  reason?: string;
  no?: string; title?: string; client?: string; contractNo?: string | null;
  categoryName?: string | null; standardCode?: string | null;
  status?: string; statusLabel?: string; issuedAt?: string | null;
  voidedAt?: string | null; voidReason?: string | null; supersedesNo?: string | null;
  conclusion?: string | null; digest?: string; digestMatch?: boolean | null;
  signs?: Array<{ step: string; label: string; name: string; at: string; hash: string }>;
  chainOk?: boolean;
}

/** 对外验真：公开接口，不带后台登录态（客户手机扫码打开的就是这个） */
export async function verifyPublicReport(no: string, d?: string): Promise<VerifyResult> {
  const p = new URLSearchParams();
  if (d) p.set('d', d);
  const res = await fetch(`/api/public/lims/verify/${encodeURIComponent(no)}${p.toString() ? `?${p}` : ''}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as VerifyResult;
}

/* ── 移动端（现场采样 / 扫码接样）─────────────────────────────
 * 手机端只认三个动作：看今天要干什么、扫一下、录一个值。
 * 每个写请求都由调用方带 clientReqId，断网补传重号时服务端按幂等处理，
 * 不会把同一条结果录成两条、也不会用旧值覆盖新值。
 */

export interface MobileTodoRow {
  id: string; status: string; result: string | null; judge: string | null; updatedAt: string;
  sampleId: string; sampleCode: string; sampleName: string; sampleReceivedAt: string | null;
  entrustNo: string; client: string; dueAt: string | null;
  itemName: string; itemCode: string; unit: string;
}
export interface MobileTodoGroup { key: string; label: string; status: string; count: number; rows: MobileTodoRow[] }

export interface MobileHome {
  kpi: {
    inLab: number; pendingReceive: number; pendingEnter: number; pendingCross: number;
    pendingReview: number; pendingApprove: number; fail: number; qcFail: number;
    reportsPending: number; reportsToday: number;
  };
  lifecycle: Array<{ key: string; label: string; count: number }>;
  todos: MobileTodoGroup[];
  reports: Array<{ id: string; no: string; status: string; conclusion: string | null; issuedAt: string | null; client: string }>;
  serverTime: string;
}

export interface MobileSampleTask {
  id: string; status: string; result: string | null; judge: string | null; updatedAt: string;
  itemCode: string; itemName: string; unit: string; limitOp: string; limitValue: number;
}
export interface MobileSample {
  id: string; code: string; name: string; status: string; kind: string; cond: string | null;
  createdAt: string; receivedAt: string | null; receivedBy: string | null;
  receivedLat: number | null; receivedLng: number | null;
  collectedAt: string | null; collectedBy: string | null;
  collectedLat: number | null; collectedLng: number | null; collectedAddr: string | null;
  fieldNote: string | null; categoryName: string | null;
  entrust: { id: string; no: string; client: string; bizType: string };
  tasks: MobileSampleTask[];
}
export type ScanResult =
  | { kind: 'sample'; sample: MobileSample }
  | { kind: 'entrust'; entrust: { id: string; no: string }; samples: MobileSample[] }
  | { kind: 'report'; report: { id: string; no: string } }
  | { kind: 'none'; hint: string };

export const limsMobileApi = {
  home: () => req<MobileHome>('/api/admin/lims/mobile/home'),
  scan: (code: string) => req<ScanResult>('/api/admin/lims/scan', { method: 'POST', body: JSON.stringify({ code }) }),
  collect: (id: string, body: { lat?: number | null; lng?: number | null; addr?: string; note?: string; takenAt?: string }) =>
    req<MobileSample>(`/api/admin/lims/samples/${id}/collect`, { method: 'POST', body: JSON.stringify(body) }),
  receive: (id: string, body: { lat?: number | null; lng?: number | null; cond?: string; note?: string }) =>
    req<MobileSample>(`/api/admin/lims/samples/${id}/receive`, { method: 'POST', body: JSON.stringify(body) }),
  qr: (id: string) => req<{ code: string; svg: string }>(`/api/admin/lims/samples/${id}/qr`),
};
