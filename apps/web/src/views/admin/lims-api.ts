/**
 * 检测实验室（LIMS）后台 API（/api/admin/lims）
 *
 * 与 hr-api 同一套约定：带后台登录态；失败把后端 message 原样抛出。
 * 这里特别重要的一点：签名请求只带"步骤 + 密码 + 意见"，不带签名人——
 * 签名人由服务端从会话取，前端说自己是谁不算数。
 */
import { adminFetch, authHeaders } from './admin-api';

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await adminFetch(url, { ...init, headers: authHeaders(init?.headers) });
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
  trend?: { days: string[]; entrusts: number[]; reports: number[] };
  categories?: Array<{ id: string; name: string; count: number }>;
  workload?: Array<{ name: string; total: number; pending: number; inProgress: number; done: number }>;
  qc?: { total: number; pass: number; fail: number };
  stages: Array<{ status: string; label: string; count: number }>;
  recent: Array<{ entity: string; entityId: string; action: string; actor: string; createdAt: string }>;
  workflow: Array<{ key: string; label: string; description: string }>;
}

export interface Retention {
  version:string; phase:'pending'|'active'|'soon'|'due'|'rejected'|'closed'; locked:boolean;
  until?:string; remaining?:number; location?:string; quantity?:number; unit?:string;
  pending?:{id:string;applicantId:string;applicant:string;days:number;at:string;note:string;location?:string;quantity?:number;unit?:string};
  decision?:{account:string;at:string;note:string;action:string};
}
export interface SampleRow {
  retention?:Retention|null;
  id: string; code: string; name: string; kind: string; status: string; receivedAt: string | null; createdAt: string;
  entrustId: string; entrustNo: string; client: string; categoryName: string | null;
  taskCount: number; approvedCount: number;
  container?: string | null; amountText?: string | null; preservation?: string | null;
  location?: string | null; anomaly?: string | null;
  holder?: string | null; holderId?: string | null; outAt?: string | null; dueBackAt?: string | null; returnedAt?: string | null;
  disposedAt?: string | null; disposeMethod?: string | null; disposeDocId?: string | null;
}

/** 样品流转单据：领用出库 / 归还 / 销毁申请与审批 */
export type SampleDocKind = 'outbound' | 'return' | 'dispose';
export type SampleDocStatus = 'pending' | 'approved' | 'rejected' | 'void';
export interface SampleDocRow {
  id: string; no: string; kind: SampleDocKind; kindLabel: string; status: SampleDocStatus;
  sampleIds: string[]; sampleCodes: string[]; purpose?: string | null; holderId?: string | null; holder?: string | null; dueBackAt?: string | null;
  backTo?: 'stored' | 'completed' | null; cond?: 'intact' | 'damaged' | null; method?: string | null; reason?: string | null; note?: string | null;
  applicant: { id: string; account: string; name: string }; approver: { id: string; account: string; name: string } | null;
  opinion?: string | null; signId?: string | null; decidedAt?: string | null; createdAt: string;
  voidReason?: string | null; voidedAt?: string | null;
}
export interface SampleDocDetail extends SampleDocRow {
  samples: Array<{ id: string; code: string; name: string; status: string; holder?: string | null; location?: string | null; dueBackAt?: string | null; returnedAt?: string | null; disposedAt?: string | null; entrustNo: string; client: string }>;
  sign: { hash: string; prev_hash: string; payload_hash: string; signed_at: string; signer_name: string } | null;
  timeline: Array<{ action: string; actor: string; createdAt: string; detail: Record<string, any> }>;
}
export interface SampleDocBoard {
  asOf: string;
  overdue: Array<{ id: string; code: string; name: string; holder: string | null; due_back_at: string; out_at: string | null; entrustNo: string; client: string; lateDays: number }>;
  pendingDispose: SampleDocRow[];
}

export interface SampleEvent {
  action: string; actor: string | null; createdAt: string;
  detail: Record<string, unknown>;
}

export interface SampleDetail {
  sample: SampleRow & {
    cond?: string | null; fieldNote?: string | null; receiveNote?: string | null; receivedBy?: string | null;
    collectedAt?: string | null; collectedBy?: string | null; collectedAddr?: string | null;
    storedAt?: string | null; storedBy?: string | null;
    entrust?: { id: string; no: string; client: string; bizType: string };
  };
  collection?: {
    planId: string; planNo: string; planDate?: string | null; startTime?: string | null; planStatus?: string;
    pointId?: string | null; pointCode?: string | null; pointName?: string | null; pointAddress?: string | null;
  } | null;
  events: SampleEvent[];
}

export interface EntrustRow {
  id: string; no: string; client: string; contractNo: string | null; bizType: string;
  status: string; dueAt: string | null; note: string | null; createdAt: string; createdBy?: string | null;
  sampleCount: number; taskCount: number; approvedCount: number; failCount: number;
  /** 已存在有效报告时回填单号，前端据此禁掉"再出一份" */
  reportNo?: string | null; reportStatus?: string | null;
  contact?: string; phone?: string; email?: string; address?: string; salesperson?: string;
  reportDelivery?: 'pickup' | 'email' | 'mail'; reportCopies?: number;
  invoiceTitle?: string; taxNo?: string; amount?: number;
  paidStatus?: 'unpaid' | 'partial' | 'paid'; invoiceStatus?: 'none' | 'issued';
  subcontract?: 'none' | 'partial' | 'full'; subcontractOrg?: string;
  residualSample?: 'return' | 'destroy' | 'storage'; preservation?: string; agreement?: string;
  signStatus?: EntrustSignStatus; signedAt?: string | null; signVoidReason?: string | null;
  /** 评审：pending 待提交 / reviewing 评审中 / approved 已通过（历史单默认通过） */
  reviewStatus?: EntrustReviewStatus; reviewSubmittedAt?: string | null; reviewApprovedAt?: string | null;
  reviewRejectReason?: string | null; changeStatus?: EntrustChangeStatus;
}
export type EntrustReviewStatus = 'pending' | 'reviewing' | 'approved';
export type EntrustChangeStatus = 'none' | 'pending';
export interface EntrustReviewRow {
  id: string; kind: 'review' | 'change'; round: number;
  verdict: 'submit' | 'approve' | 'reject' | 'withdraw'; opinion: string;
  changes: { reason: string; diff: Array<{ field: string; label: string; from: unknown; to: unknown }> } | null;
  signerName: string; signerAccount: string; createdAt: string; hash: string | null;
}
export interface EntrustReviewTimeline {
  reviewStatus: EntrustReviewStatus; changeStatus: EntrustChangeStatus;
  submittedAt: string | null; approvedAt: string | null; rejectReason: string | null;
  timeline: EntrustReviewRow[];
}

/** 委托合同签署状态：none 没发起 / pending_client 等客户 / pending_lab 等我们 / signed 生效 / voided 已作废 */
export type EntrustSignStatus = 'none' | 'pending_client' | 'pending_lab' | 'signed' | 'voided';

export interface EntrustSignStepRow {
  step: 'client' | 'lab' | string;
  signerId: string | null; signerAccount: string | null; signerName: string | null;
  reason: string | null; payloadHash: string; prevHash: string | null; hash: string;
  signedAt: string; signerImage: string | null; ip: string | null; ua: string | null;
  meta: { title?: string; phone?: string; consentAt?: string; contractNo?: string; amount?: number; tokenTail?: string };
}

export interface EntrustSignState {
  id: string; no: string; client: string; contractNo: string | null; amount: number;
  signStatus: EntrustSignStatus; signSentAt: string | null; signedAt: string | null;
  expiresAt: string | null; expired: boolean; voidReason: string | null;
  signUrl: string | null; snapshotHash: string | null; currentHash: string; snapshotChanged: boolean;
  parties: { clientSigned: boolean; labSigned: boolean };
  steps: EntrustSignStepRow[];
}

/** 客户签署页能看到的合同要素（不含内部备注、成本、其他客户） */
export interface PublicSignView {
  no: string; contractNo: string | null; client: string; amount: number; bizType: string | null;
  dueAt: string | null; agreement: string | null; contact: string | null; phone: string | null; address: string | null;
  samples: Array<{ code: string; name: string | null; kind: string | null; category: string | null }>;
  items: Array<{ id: string; name: string; unit: string | null }>;
  signStatus: EntrustSignStatus; expired: boolean; canSign: boolean; expiresAt: string | null;
  signedAt: string | null; signedBy: string | null; voidReason: string | null; snapshotHash: string;
}

export interface EntrustDetail {
  entrust: EntrustRow;
  samples: Array<{
    id: string; code: string; name: string; kind: string; categoryName: string | null; status: string;
    receivedAt?: string | null; receivedBy?: string | null; cond?: string | null;
    preservation?: string | null; fieldNote?: string | null; receiveNote?: string | null;
    container?: string | null; amountText?: string | null; location?: string | null; anomaly?: string | null;
    collectedAt?: string | null; collectedBy?: string | null; collectedAddr?: string | null;
    collectedLat?: number | null; collectedLng?: number | null;
  }>;
  tasks: Array<{
    id: string; sampleId: string; itemCode: string; itemName: string; unit: string | null;
    limitOp: string | null; limitValue: number | null; result: string | null; judge: string | null;
    status: string; analyst: string | null;
  }>;
}

export interface CurveSource {
  id: string; code: string; eq: string; r: number; unit: string; response: number; concentration: number;
  instrument: string | null; reagentBatch: string | null; reviewedBy: string | null;
}
interface RetestEvent {actorId:string;account:string;at:string;note:string}
export interface Retest {
  id:string;code?:string;status:'requested'|'assigned'|'measured'|'confirmed'|'rejected';
  original:string;request:RetestEvent;decision?:RetestEvent;confirmation?:RetestEvent;
  measurement?:RetestEvent & {resources?:TaskResources;result:string;judge:string;unit:string};choice?:'original'|'retest'
}
export interface TaskInstrument {id:string;code:string;name:string;calibration:string;verification?:string}
export interface TaskResources {
  at:string; person:{account:string;certs:{code?:string;expires?:string}[]}; equipment:TaskInstrument|null;
  materials:{useId:string;name:string;batch:string;qty:number;unit:string;expires?:string;supplier?:string;costFen:number|null}[];
  costFen:number;unpriced:number;
}
export interface TaskRow {
  equipmentId?:string|null; resources?:TaskResources|null;
  retest?:Retest | null;
  curveSource?: CurveSource | null;
  id: string; entrustId: string; entrustNo: string; client: string; dueAt: string | null;
  sampleId: string; sampleCode: string; sampleName: string; sampleKind: string;
  itemId: string; itemCode: string; itemName: string;
  unit: string | null; limitOp: string | null; limitValue: number | null;
  analyst: string | null; analystId?: string | null; result: string | null; judge: string | null; status: string;
  testerId?: string | null; testerName?: string | null;
  crossOwnerId?: string | null; crossOwnerName?: string | null;
  reviewOwnerId?: string | null; reviewOwnerName?: string | null;
  approveOwnerId?: string | null; approveOwnerName?: string | null;
  signCount: number; lastSigner: string | null; lastStep: string | null;
  enteredAt: string | null; updatedAt: string;
}

export interface TaskCandidate {
  id: string; account: string; name: string;
  canEnter: boolean; canCross: boolean; canReview: boolean; canApprove: boolean; canAssign: boolean;
}

export type TaskRouteStage = 'test' | 'cross' | 'review' | 'approve';

export interface TaskAssigneeSuggestion {
  id: string; account: string; name: string; departmentId: string | null; departmentName: string | null;
  positionId: string | null; positionName: string | null; eligible: boolean; reason: string;
  certificateNo: string | null; expireDate: string | null; score: number;
}
export interface TaskAssigneeSuggestionResult {
  item: { id: string; code: string; name: string };
  candidates: TaskAssigneeSuggestion[];
  summary: { total: number; eligible: number; manualReview: number; unavailable: number };
}

export interface AssignTasksBody {
  ids?: string[];
  id?: string;
  stage: TaskRouteStage;
  assigneeId: string;
  note?: string;
}

export interface SignRow {
  id: string; step: string; signerName: string; signerAccount: string;
  reason: string | null; payloadHash: string; hash: string; signedAt: string;
  /** 签名时点的手写签名图（data:image/png;base64）；没设签名的账号为空 */
  image?: string | null;
}

export interface TaskRouteRow {
  stage: TaskRouteStage;
  action: string;
  assigneeName: string;
  note: string | null;
  actorName: string | null;
  createdAt: string;
}

export type DeliveryState='open'|'waiting'|'expired'|'received'|'inactive';
export interface ReportRow {
  deliveryState?:DeliveryState;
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
  materialCosts?:{costFen:number;unpriced:number;missing:number};
  entrustNo: string; client: string; contractNo: string | null; bizType: string; dueAt: string | null;
  categoryName: string; standardCode: string; stats: { total: number; pass: number; fail: number; na: number };
  /** 生成报告时冻进快照的原始记录清单（之后再加附件也不会改写已签发报告） */
  attachments?: Array<{ name: string; sha256: string; size: number; createdAt: string }>;
  qc?: { total: number; pass: number; fail: number };
  /** 质控实物样（生成报告时冻结：编号 / 类型 / 浓度 / 母样 / 判定） */
  qcSamples?: Array<{ code: string; kind: string; kindLabel: string; concentration?: string | null; unit?: string | null; parentCode?: string | null; itemName?: string | null; verdict?: string | null }>;
  /** 采样现场照片（生成报告时冻结；id 用于回取缩略图，老报告没有 id 只显示清单） */
  samplePhotos?: Array<{ id?: string; sampleId: string; name: string; mime?: string | null; sha256: string; size: number; createdAt: string }>;
  /** 出报告当天的检测环境（各点位最近一条，超标的也如实写入） */
  env?: {
    date: string; failToday: number;
    points: Array<{
      code: string; name: string; temp: number | null; humidity: number | null; pressure: number | null;
      verdict: string; recordedAt: string; tempMin: number | null; tempMax: number | null;
      humMin: number | null; humMax: number | null;
    }>;
  } | null;
  samples: Array<{
    sampleId?: string; code: string; name: string; kind: string;
    rows: Array<{ resources?:TaskResources|null; retest?:Retest; curveSource?: CurveSource | null; itemCode: string; itemName: string; methodCode: string | null; methodName: string | null; unit: string | null; limitOp: string | null; limitValue: number | null; result: string | null; judge: string | null; analyst: string | null }>;
  }>;
}
export interface ReportDetail {
  delivery:{state:DeliveryState;recipient?:string;version?:string;expiresAt?:number;receivedBy?:string;receivedAt?:string;downloadedAt?:string};
  deliveryLog:Array<{at:string;actor:string;action:string;detail:{recipient?:string;name?:string}}>;
  changes:Array<{key:string;before:string;after:string}>;
  id: string; no: string; entrustId: string; title: string; client: string; contractNo: string | null;
  categoryName: string | null; standardCode: string | null; status: string; conclusion: string | null;
  note: string | null; issuedAt: string | null; createdAt: string; createdBy: string | null;
  supersedes: string | null; supersedesNo: string | null;
  voidedAt: string | null; voidedBy: string | null; voidReason: string | null;
  snapshot: ReportSnapshot; signs: SignRow[];
  labels: Record<string, string>; steps: LimsSignStep[];
  /** 纸面验真块：短码给人念、二维码给扫码、URL 给复制 */
  verify: { code: string; digest: string; url: string; qr: string | null };
  /** 机构签章（本地 HMAC 或 CA）。签发时未启用则为空值 */
  seal?: { provider: string | null; value: string | null; at: string | null };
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
  retain: (id:string,action:string,body:Record<string,unknown>) =>
    req<Retention>(`/api/admin/lims/samples/${id}/retention/${action}`,{method:'POST',body:JSON.stringify(body)}),
  sampleDetail: (id: string) => req<SampleDetail>(`/api/admin/lims/samples/${id}`),
  updateSample: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string; changed: number }>(`/api/admin/lims/samples/${id}`, {
      method: 'PATCH', body: JSON.stringify(body),
    }),
  sampleDocs: (q: { kind?: string; status?: string; q?: string; limit?: number } = {}) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') u.set(k, String(v));
    return req<{ items: SampleDocRow[]; pending: number; overdue: number }>(`/api/admin/lims/samples/docs?${u.toString()}`);
  },
  sampleDocBoard: () => req<SampleDocBoard>('/api/admin/lims/samples/docs/board'),
  sampleDoc: (id: string) => req<SampleDocDetail>(`/api/admin/lims/samples/docs/${id}`),
  createSampleDoc: (kind: SampleDocKind, body: Record<string, unknown>) =>
    req<SampleDocDetail>(`/api/admin/lims/samples/docs/${kind}`, { method: 'POST', body: JSON.stringify(body) }),
  decideSampleDoc: (id: string, verdict: 'approve' | 'reject', password: string, opinion = '') =>
    req<{ id: string; no: string; verdict: string; status: string; hash: string }>(`/api/admin/lims/samples/docs/${id}/decide`, { method: 'POST', body: JSON.stringify({ verdict, password, opinion }) }),
  withdrawSampleDoc: (id: string) => req<{ id: string; status: string }>(`/api/admin/lims/samples/docs/${id}/withdraw`, { method: 'POST' }),
  voidSampleDoc: (id: string, reason: string, password: string) =>
    req<{ id: string; status: string }>(`/api/admin/lims/samples/docs/${id}/void`, { method: 'POST', body: JSON.stringify({ reason, password }) }),
  sampleStatus: (id: string, status: string, reason?: string, extra: Record<string, unknown> = {}) =>
    req<{ id: string; status: string }>(`/api/admin/lims/samples/${id}/status`, {
      method: 'POST', body: JSON.stringify({ status, reason, ...extra }),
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
  entrustDetail: (id: string) => req<EntrustDetail>(`/api/admin/lims/entrusts/${id}`),
  updateEntrust: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string; changed: number }>(`/api/admin/lims/entrusts/${id}`, {
      method: 'PATCH', body: JSON.stringify(body),
    }),
  entrustSign: (id: string) => req<EntrustSignState>(`/api/admin/lims/entrusts/${id}/sign`),
  sendEntrustSign: (id: string, days = 7) =>
    req<{ ok: boolean; contractNo: string; signStatus: EntrustSignStatus; expiresAt: string; signUrl: string; snapshotHash: string; note: string }>(
      `/api/admin/lims/entrusts/${id}/sign/send`, { method: 'POST', body: JSON.stringify({ days }) },
    ),
  labSignEntrust: (id: string, password: string, reason = '') =>
    req<{ ok: boolean; signStatus: EntrustSignStatus; signedAt: string; payloadHash: string; hash: string }>(
      `/api/admin/lims/entrusts/${id}/sign/lab`, { method: 'POST', body: JSON.stringify({ password, reason }) },
    ),
  voidEntrustSign: (id: string, reason: string) =>
    req<{ ok: boolean; signStatus: EntrustSignStatus; reason: string; note: string }>(
      `/api/admin/lims/entrusts/${id}/sign/void`, { method: 'POST', body: JSON.stringify({ reason }) },
    ),
  // ── 委托评审 / 变更申请 ──
  entrustReview: (id: string) => req<EntrustReviewTimeline>(`/api/admin/lims/entrusts/${id}/review`),
  submitEntrustReview: (id: string, note = '') =>
    req<{ id: string; round: number; reviewStatus: EntrustReviewStatus }>(
      `/api/admin/lims/entrusts/${id}/review/submit`, { method: 'POST', body: JSON.stringify({ note }) },
    ),
  decideEntrustReview: (id: string, verdict: 'approve' | 'reject', password: string, opinion = '') =>
    req<{ id: string | null; round: number; verdict: string; reviewStatus: EntrustReviewStatus; hash: string }>(
      `/api/admin/lims/entrusts/${id}/review/decide`, { method: 'POST', body: JSON.stringify({ verdict, password, opinion }) },
    ),
  submitEntrustChange: (id: string, body: Record<string, unknown> & { reason: string }) =>
    req<{ id: string; round: number; changeStatus: EntrustChangeStatus; changes: { reason: string; diff: Array<{ field: string; label: string; from: unknown; to: unknown }> } }>(
      `/api/admin/lims/entrusts/${id}/changes`, { method: 'POST', body: JSON.stringify(body) },
    ),
  decideEntrustChange: (id: string, cid: string, verdict: 'approve' | 'reject', password: string, opinion = '') =>
    req<{ id: string; verdict: string; hash: string }>(
      `/api/admin/lims/entrusts/${id}/changes/${cid}/decide`, { method: 'POST', body: JSON.stringify({ verdict, password, opinion }) },
    ),
  withdrawEntrustChange: (id: string, cid: string) =>
    req<{ id: string; verdict: string }>(`/api/admin/lims/entrusts/${id}/changes/${cid}/withdraw`, { method: 'POST', body: '{}' }),
  tasks: (q: { taskId?:string; status?: string; entrustId?: string; keyword?: string; mine?: string; limit?: string | number; offset?: string | number } = {}) => {
    const p = new URLSearchParams();
    Object.entries(q).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') p.set(k, String(v)); });
    return req<{ rows: TaskRow[]; total: number; limit: number; offset: number; hasMore: boolean; labels: Record<string, string>; steps: LimsSignStep[]; staff: TaskCandidate[] }>(
      `/api/admin/lims/tasks${p.toString() ? `?${p}` : ''}`,
    );
  },
  instruments:()=>req<TaskInstrument[]>('/api/admin/lims/task-instruments'),
  bindInstrument:(id:string,equipmentId:string,previous?:string|null)=>req<TaskInstrument>(
    `/api/admin/lims/tasks/${id}/instrument`,{method:'POST',body:JSON.stringify({equipmentId,previous})}),
  retest: (id:string,step:string,body:Record<string,unknown>) =>
    req<Retest>(`/api/admin/lims/tasks/${id}/retest/${step}`,{method:'POST',body:JSON.stringify(body)}),
  calcResult: (id: string, value: string, unit?: string) =>
    req<CalcResult>(`/api/admin/lims/tasks/${id}/calc`, {
      method: 'POST', body: JSON.stringify({ value, unit }),
    }),
  enterResult: (id: string, result: string, unit?: string, clientReqId?: string, source?: {curveId:string; response:number}) =>
    req<{ result: string; judge: string; status: string; calc: CalcResult; resources:TaskResources; curveSource?: CurveSource | null; replay?: boolean }>(`/api/admin/lims/tasks/${id}/result`, {
      method: 'PATCH', body: JSON.stringify({ result, unit, clientReqId, ...source }),
    }),
  suggestTaskAssignees: (itemId: string) => req<TaskAssigneeSuggestionResult>(`/api/admin/lims/tasks/suggest-assignees?itemId=${encodeURIComponent(itemId)}`),
  assignTasks: (body: AssignTasksBody) =>
    req<{ ok: boolean; updated: number; ids: string[]; warnings?: string[] }>('/api/admin/lims/tasks/assign', {
      method: 'POST', body: JSON.stringify(body),
    }),
  sign: (id: string, step: string, password: string, reason: string) =>
    req<{ step: string; status: string; hash: string }>(`/api/admin/lims/tasks/${id}/sign`, {
      method: 'POST', body: JSON.stringify({ step, password, reason }),
    }),
  signs: (targetId: string) => req<{ rows: SignRow[]; routes?: TaskRouteRow[]; chainOk: boolean }>(`/api/admin/lims/signs?targetId=${encodeURIComponent(targetId)}`),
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
  revokeDelivery:(id:string,version?:string)=>req(`/api/admin/lims/reports/${id}/revoke`,{method:'POST',body:JSON.stringify({version})}),
  issueDelivery:(id:string,recipient:string,version?:string)=>req<{url:string;expiresAt:number}>(
    `/api/admin/lims/reports/${id}/delivery`,{method:'POST',body:JSON.stringify({recipient,version})}),
  reportPdf:async (id:string)=>{
    const res=await adminFetch(`/api/admin/lims/reports/${id}/pdf`,{headers:authHeaders()});
    if (!res.ok) throw new Error((await res.json()).message || 'PDF 生成失败');
    return res.blob();
  },
  recordPrint:(id:string)=>req(`/api/admin/lims/reports/${id}/print`,{method:'POST'}),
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
    req<{ total: number; pass: number; fail: number; fails: QcRow[]; current: Pick<QcRow, "taskId" | "entrustId" | "kind" | "verdict" | "reviewState">[] }>(
      `/api/admin/lims/qc/summary${entrustId ? `?entrustId=${encodeURIComponent(entrustId)}` : ''}`,
    ),
  reviewQc: (id:string,decision:'approved'|'returned',note:string) =>
    req(`/api/admin/lims/qc/${id}/review`,{method:'POST',body:JSON.stringify({decision,note})}),
  createQc: (body: { taskId: string; kind: string; data: Record<string, unknown>; qcSampleId?: string }) =>
    req<{ reviewState?:string; id: string; kind: string; metric: number; verdict: 'pass' | 'fail'; reason: string; qcSampleId?: string | null; createdAt: string }>(
      '/api/admin/lims/qc', { method: 'POST', body: JSON.stringify(body) },
    ),
  // ── QC 实物样：与母样关联的质控实物档案 ──
  qcSamples: (q: { entrustId?: string; status?: string; keyword?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.entrustId) p.set('entrustId', q.entrustId);
    if (q.status) p.set('status', q.status);
    if (q.keyword) p.set('keyword', q.keyword);
    return req<{ rows: QcSampleRow[]; summary: QcSampleSummary }>(`/api/admin/lims/qc/samples${p.toString() ? `?${p}` : ''}`);
  },
  createQcSample: (body: { entrustId: string; kind: string; parentSampleId?: string | null; itemId?: string | null; concentration?: string; unit?: string; preparedAt?: string; note?: string }) =>
    req<QcSampleRow>('/api/admin/lims/qc/samples', { method: 'POST', body: JSON.stringify(body) }),
  voidQcSample: (id: string, reason: string) =>
    req<{ id: string; status: 'void'; reason: string }>(`/api/admin/lims/qc/samples/${id}/void`, { method: 'POST', body: JSON.stringify({ reason }) }),
  // ── 报价明细：项目 × 单价 × 数量，总额回写委托金额 ──
  quoteOf: (entrustId: string) => req<QuoteSheet>(`/api/admin/lims/entrusts/${entrustId}/quote`),
  saveQuote: (entrustId: string, items: QuoteItemInput[]) =>
    req<QuoteSheet>(`/api/admin/lims/entrusts/${entrustId}/quote`, { method: 'PUT', body: JSON.stringify({ items }) }),
  // ── 原始记录 / 附件 ──
  attachments: (entity: 'task' | 'report', entityId: string) => {
    const p = new URLSearchParams({ entity, entityId });
    return req<{ rows: AttachRow[] }>(`/api/admin/lims/attachments?${p}`);
  },
  /** 直接把 File 当 body 发（octet-stream），不套 base64，8MB 以内都行 */
  uploadAttach: async (file: File, entity: 'task' | 'report', entityId: string, note?: string) => {
    const p = new URLSearchParams({ entity, entityId, name: file.name });
    if (note) p.set('note', note);
    const res = await adminFetch(`/api/admin/lims/attachments?${p}`, {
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
  previousId?:string; authorId?:string; reviewState?:'pending'|'returned'|'approved';
  reviewNote?:string; reviewedBy?:string; reviewedAt?:string;
  id: string; taskId: string; entrustId?: string; sampleCode?: string; sampleName?: string;
  itemName?: string; unit?: string; kind: string; kindLabel?: string;
  metric: number; verdict: 'pass' | 'fail'; reason: string;
  data?: Record<string, number> | null; createdBy?: string; createdAt: string;
  qcSampleId?: string | null; qcSampleCode?: string | null;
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
  /** 机构签章：本地 HMAC 或 CA；ok=null 表示这份报告签发时还没启用签章 */
  seal?: { provider: string; value: string | null; ok: boolean | null };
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

/** 移动端录入列表的行：比首页待办多两个字段——限值（手机上也要能看判没判超）和可选单位 */
export interface MobileTaskRow extends MobileTodoRow {
  limitOp: string; limitValue: number | null; decimals: number | null; unitOptions: string[];
  lastSigner?: string | null; lastStep?: string | null;
}
export interface MobileTaskList { rows: MobileTaskRow[]; total: number; limit: number; offset: number; status: string; hasMore: boolean }

export interface MobileHome {
  kpi: {
    inLab: number; pendingReceive: number; pendingEnter: number; pendingCross: number;
    pendingReview: number; pendingApprove: number; fail: number; qcFail: number;
    reportsPending: number; reportsToday: number;
  };
  lifecycle: Array<{ key: string; label: string; count: number }>;
  todos: MobileTodoGroup[];
  reports: Array<{ id: string; no: string; status: string; conclusion: string | null; issuedAt: string | null; client: string }>;
  /** 当前账号拥有的 LIMS 权限（'*' 表示管理员），手机端据此决定能签哪一步 */
  perms: string[];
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
  fieldNote: string | null; receiveNote: string | null; reviewStatus:string; categoryName: string | null;
  container?: string | null; amountText?: string | null; preservation?: string | null;
  location?: string | null; anomaly?: string | null;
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
  /** 录入列表：分页 + 搜索。limit 最大 50，offset 从 0 起 */
  tasks: (q: { status?: string; keyword?: string; limit?: number; offset?: number }) => {
    const p = new URLSearchParams();
    if (q.status) p.set('status', q.status);
    if (q.keyword) p.set('keyword', q.keyword);
    if (q.limit) p.set('limit', String(q.limit));
    if (q.offset) p.set('offset', String(q.offset));
    return req<MobileTaskList>(`/api/admin/lims/mobile/tasks?${p.toString()}`);
  },
  scan: (code: string) => req<ScanResult>('/api/admin/lims/scan', { method: 'POST', body: JSON.stringify({ code }) }),
  collect: (id: string, body: { lat?: number | null; lng?: number | null; addr?: string; note?: string; takenAt?: string }) =>
    req<MobileSample>(`/api/admin/lims/samples/${id}/collect`, { method: 'POST', body: JSON.stringify(body) }),
  receive: (id: string, body: { lat?: number | null; lng?: number | null; cond?: string; note?: string }) =>
    req<MobileSample>(`/api/admin/lims/samples/${id}/receive`, { method: 'POST', body: JSON.stringify(body) }),
  qr: (id: string) => req<{ code: string; svg: string }>(`/api/admin/lims/samples/${id}/qr`),
};

/* ── 质量与环境：环控点位 / 标准库版本 ─────────────────────── */

export interface EnvReading {
  temp: number | null; humidity: number | null; pressure: number | null;
  source: string; verdict: string; reasons: string | null;
  recorder: string | null; recordedAt: string;
}
export interface EnvPoint {
  id: string; code: string; name: string; room: string | null; status: string;
  tempMin: number | null; tempMax: number | null; humMin: number | null; humMax: number | null;
  latest: EnvReading | null;
  todayTotal: number; todayFail: number;
  series: Array<{ t: string; temp: number | null; humidity: number | null; pressure: number | null }>;
}
export interface EnvAlarm {
  stage: "open" | "correct" | "reject" | "close";
  id: string; pointId: string; pointName: string; pointCode: string;
  temp: number | null; humidity: number | null; pressure: number | null;
  reasons: string | null; recorder: string | null; recordedAt: string;
}
export interface EnvOverview {
  hours: number;
  points: EnvPoint[];
  alarms: EnvAlarm[];
  summary: { points: number; online: number; failToday: number; readingsToday: number };
}

export interface StdRow {
  id: string; code: string; name: string; version: string | null; level: string | null;
  effectiveDate: string | null; supersededDate: string | null; issuer: string | null;
  status: string;
  changeLog: Array<{ at: string; by: string; changes: string[]; note: string | null }>;
  methods: number; categories: number;
}
export interface StdList { rows: StdRow[]; summary: { total: number; on: number; off: number; superseded: number } }

export const limsQualityApi = {
  env: (hours = 24) => req<EnvOverview>(`/api/admin/lims/env?hours=${hours}`),
  recordEnv: (body: { pointId: string; temp?: number | null; humidity?: number | null; pressure?: number | null; note?: string; source?: string }) =>
    req<{ id: string; verdict: string; reasons: string[]; recordedAt: string; point: { id: string; name: string; code: string } }>(
      '/api/admin/lims/env/readings', { method: 'POST', body: JSON.stringify(body) },
    ),
  updatePoint: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/lims/env/points/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  standards: (q: { keyword?: string; status?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.keyword) p.set('keyword', q.keyword);
    if (q.status) p.set('status', q.status);
    return req<StdList>(`/api/admin/lims/standards${p.toString() ? `?${p}` : ''}`);
  },
  patchStandard: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; changes: string[]; changeLog: StdRow['changeLog'] }>(`/api/admin/lims/standards/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  toggleStandard: (id: string) => req<{ ok: boolean; status: string }>(`/api/admin/lims/standards/${id}/toggle`, { method: 'POST' }),
  /** 现场照片：二进制直传，文件名与挂载对象走 query，服务端算 sha256 后只追加 */
  uploadPhoto: (sampleId: string, blob: Blob, name: string, note = '') =>
    req<{ id: string; name: string; size: number; sha256: string; createdAt: string }>(
      `/api/admin/lims/attachments?entity=sample&entityId=${encodeURIComponent(sampleId)}&name=${encodeURIComponent(name)}&note=${encodeURIComponent(note)}`,
      { method: 'POST', headers: { 'Content-Type': blob.type || 'image/jpeg' }, body: blob },
    ),
  photoList: (sampleId: string) =>
    req<{ rows: Array<{ id: string; name: string; mime: string | null; size: number; sha256: string; note: string | null; uploader: string | null; createdAt: string }> }>(
      `/api/admin/lims/attachments?entity=sample&entityId=${encodeURIComponent(sampleId)}`,
    ),
  /** 缩略图：raw 接口要带登录态，`<img src>` 带不了 header，所以先取 blob 再转 objectURL */
  photoBlob: async (id: string): Promise<Blob> => {
    const res = await adminFetch(`/api/admin/lims/attachments/${id}/raw`, { headers: authHeaders() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  },
};

// ── 现场派工 ──────────────────────────────────────────────────

export type FieldJobStatus = 'dispatched' | 'accepted' | 'rejected' | 'done' | 'cancelled';

export interface FieldJobConflictHit {
  id: string; entrustNo: string; plannedAt: string | null; plannedEndAt: string | null;
  status: FieldJobStatus; assigneeName: string | null;
}
export interface FieldJobConflict {
  type: 'staff' | 'vehicle' | 'instrument';
  resource: string;
  jobs: FieldJobConflictHit[];
}
export interface ScheduleOptions {
  vehicles: Array<{ id: string; plateNo: string; brandModel: string | null; vehicleType: string | null; status: string; seats: number | null; keeper: string | null; inspectionDue: string | null }>;
  instruments: Array<{ id: string; code: string; name: string; model: string | null; category: string | null; status: string; keeper: string | null; calibrateDue: string | null }>;
}
export interface FieldJob {
  id: string; entrustId: string; entrustNo: string; client: string; bizType: string;
  dueAt: string | null; addr: string | null; cond: string | null;
  sampleCount: number; pendingReceive: number;
  assignee: string; assigneeName: string | null; plannedAt: string | null; plannedEndAt: string | null;
  siteAddress: string | null; vehicleId: string | null; vehicleName: string | null;
  instrumentIds: string[]; instrumentNames: string | null;
  containerPlan: string | null; preservation: string | null;
  requirement: string | null; priority: 'normal' | 'urgent'; status: FieldJobStatus;
  conflictOverride: boolean; overrideReason: string | null;
  acceptedAt: string | null; acceptLat: number | null; acceptLng: number | null; acceptAddr: string | null;
  rejectedAt: string | null; rejectedReason: string | null;
  doneAt: string | null; doneNote: string | null; createdBy: string | null; createdAt: string;
}
export interface FieldJobList {
  rows: FieldJob[];
  summary: { dispatched: number; accepted: number; rejected: number; done: number };
  staff: Array<{ id: string; account: string; name: string; phone: string | null }>;
  options?: ScheduleOptions;
  labels: Record<FieldJobStatus, string>;
}
export interface ScheduleConflictResult {
  startAt: string | null;
  endAt: string | null;
  conflicts: FieldJobConflict[];
  warnings: string[];
}
export interface DispatchJobBody {
  entrustId: string; assignee: string;
  plannedAt?: string; plannedEndAt?: string; siteAddress?: string;
  vehicleId?: string; instrumentIds?: string[];
  containerPlan?: string; preservation?: string; requirement?: string;
  priority?: 'normal' | 'urgent'; force?: boolean; overrideReason?: string;
}

export const limsJobApi = {
  list: (q: { status?: string; assignee?: string; date?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.status) p.set('status', q.status);
    if (q.assignee) p.set('assignee', q.assignee);
    if (q.date) p.set('date', q.date);
    return req<FieldJobList>(`/api/admin/lims/field-jobs${p.toString() ? `?${p}` : ''}`);
  },
  conflicts: (body: Partial<DispatchJobBody>) =>
    req<ScheduleConflictResult>('/api/admin/lims/field-jobs/schedule-conflicts', {
      method: 'POST', body: JSON.stringify(body),
    }),
  dispatch: (body: DispatchJobBody) =>
    req<{ id: string; status: FieldJobStatus; assignee: string; assigneeName: string; entrustNo: string; conflicts?: FieldJobConflict[] }>(
      '/api/admin/lims/field-jobs', { method: 'POST', body: JSON.stringify(body) },
    ),
  accept: (id: string, body: { lat?: number | null; lng?: number | null; addr?: string } = {}) =>
    req<{ id: string; status: FieldJobStatus; acceptedAt: string }>(`/api/admin/lims/field-jobs/${id}/accept`, { method: 'POST', body: JSON.stringify(body) }),
  reject: (id: string, reason: string) =>
    req<{ id: string; status: FieldJobStatus; reason: string }>(`/api/admin/lims/field-jobs/${id}/reject`, { method: 'POST', body: JSON.stringify({ reason }) }),
  done: (id: string, note = '') =>
    req<{ id: string; status: FieldJobStatus; doneAt: string; pendingReceive: number }>(`/api/admin/lims/field-jobs/${id}/done`, { method: 'POST', body: JSON.stringify({ note }) }),
  cancel: (id: string, reason: string) =>
    req<{ id: string; status: FieldJobStatus; reason: string }>(`/api/admin/lims/field-jobs/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }),
};

/* ── 仪器数据导入 ────────────────────────────────────────────
 * 三段式：上传解析（preview）→ 人工核对 → 确认写入（apply）。
 * 前端在这里只负责"把不能写的行标出来"，判定与写库仍在服务端（和手录同一条路）。
 */
export type ImportRowStatus = 'ok' | 'unmatched' | 'blocked' | 'applied' | 'failed';
export interface ImportRow {
  line: number;
  sampleCode: string;
  sampleName?: string;
  itemName: string;
  result: string;
  unit?: string;
  taskId?: string | null;
  matchHow?: 'exact' | 'code' | 'prefix';
  entrustNo?: string;
  sampleStatus?: string;
  status: ImportRowStatus;
  reason?: string;
  stored?: string;
  judge?: string;
}
export interface ImportStats {
  rows: number; ok: number; unmatched: number; blocked: number; applied: number; failed: number;
}
export interface ImportHeader {
  found: boolean; columns: string[]; map: Record<string, number>; sheet?: string;
}
export interface ImportBatch {
  id: string; filename: string; source?: string | null; status: 'preview' | 'applied' | 'discarded';
  header: ImportHeader; rows: ImportRow[]; stats: ImportStats;
  appliedAt?: string | null; createdAt?: string; createdBy?: string;
  size?: number; sha256?: string; kind?: string;
}
export interface ImportList {
  rows: Array<Omit<ImportBatch, 'rows'> & { header: ImportHeader; stats: ImportStats }>;
  labels: Record<string, string>;
}

export const limsImportApi = {
  /** 上传原始文件：走 body 原始流，和服务端附件同一套（不用 base64 白涨体积） */
  upload: async (file: File, source = ''): Promise<ImportBatch> => {
    const p = new URLSearchParams({ filename: file.name });
    if (source.trim()) p.set('source', source.trim());
    const res = await adminFetch(`/api/admin/lims/import/instrument?${p}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': file.type || 'application/octet-stream' }),
      body: file,
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { const b = await res.json(); msg = b.message ?? msg; } catch { /* 保留状态码 */ }
      throw new Error(msg);
    }
    return (await res.json()) as ImportBatch;
  },
  list: (limit = 20) => req<ImportList>(`/api/admin/lims/imports?limit=${limit}`),
  detail: (id: string) => req<ImportBatch>(`/api/admin/lims/imports/${id}`),
  apply: (id: string, lines?: number[]) =>
    req<{ id: string; status: string; applied: number; failed: Array<{ line: number; reason: string }>; stats: ImportStats; rows: ImportRow[] }>(
      `/api/admin/lims/imports/${id}/apply`, { method: 'POST', body: JSON.stringify(lines?.length ? { lines } : {}) },
    ),
  discard: (id: string, reason = '') =>
    req<{ id: string; status: string }>(`/api/admin/lims/imports/${id}/discard`, { method: 'POST', body: JSON.stringify({ reason }) }),
};

// ── 资源台账：仪器 / 人员资质 / 客户 ─────────────────────────
export type ResourceKind = 'equipment' | 'certs' | 'customers' | 'vehicles' | 'suppliers';
export type ResourceRow = { id: string; dueDate?: string | null; expiryState?: 'ok' | 'soon' | 'expired' | 'none' } & Record<string, string | null | undefined>;
export interface ResourceList { kind: ResourceKind; label: string; rows: ResourceRow[]; summary: Record<string, number> }

export const limsResourceApi = {
  list: (kind: ResourceKind, keyword = '') => {
    const p = new URLSearchParams();
    if (keyword.trim()) p.set('keyword', keyword.trim());
    const qs = p.toString();
    return req<ResourceList>(`/api/admin/lims/resources/${kind}${qs ? `?${qs}` : ''}`);
  },
  create: (kind: ResourceKind, body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>(`/api/admin/lims/resources/${kind}`, { method: 'POST', body: JSON.stringify(body) }),
  update: (kind: ResourceKind, id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>(`/api/admin/lims/resources/${kind}/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
};

export interface LimsDepartment { id:string; code:string; name:string; parentId:string|null; parentName:string|null; manager:string|null; status:string; note:string|null }
export interface LimsPosition { id:string; code:string; name:string; departmentId:string|null; departmentName:string|null; responsibilities:string|null; status:string; note:string|null }
export interface LimsOrganization { departments:LimsDepartment[]; positions:LimsPosition[]; summary:{departments:number;positions:number;enabledDepartments:number;enabledPositions:number} }
export const limsOrganizationApi = {
  get: () => req<LimsOrganization>('/api/admin/lims/organization'),
  createDepartment: (body:Record<string,unknown>) => req<{ok:boolean;id:string}>('/api/admin/lims/organization/departments',{method:'POST',body:JSON.stringify(body)}),
  updateDepartment: (id:string,body:Record<string,unknown>) => req<{ok:boolean;id:string}>(`/api/admin/lims/organization/departments/${id}`,{method:'PATCH',body:JSON.stringify(body)}),
  createPosition: (body:Record<string,unknown>) => req<{ok:boolean;id:string}>('/api/admin/lims/organization/positions',{method:'POST',body:JSON.stringify(body)}),
  updatePosition: (id:string,body:Record<string,unknown>) => req<{ok:boolean;id:string}>(`/api/admin/lims/organization/positions/${id}`,{method:'PATCH',body:JSON.stringify(body)}),
};

// ── 试剂 / 标准物质 / 耗材 ──────────────────────────────────
export type ReagentKind = 'reagent' | 'standard' | 'consumable';
export interface ReagentRow {
  id: string; kind: ReagentKind; kindLabel: string;
  code: string | null; name: string; spec: string | null; grade: string | null; cas: string | null;
  supplier: string | null; catalogNo: string | null; unit: string;
  storageCond: string | null; hazard: string | null; minStock: number; location: string | null;
  status: string; note: string | null;
  stock: number; qtyIn: number; batchCount: number; totalBatches: number;
  expiredBatches: number; soonBatches: number; nearestExpire: string | null;
  expiryState: 'ok' | 'soon' | 'expired' | 'none';
  lowStock: boolean; emptyStock: boolean;
  createdAt: string; updatedAt: string;
}
export interface ReagentBatch {
  unitPrice?:number|null;
  supplierId: string | null; supplierName: string | null;
  id: string; batchNo: string; qtyIn: number; qtyLeft: number; unit: string | null;
  producedAt: string | null; expireAt: string | null; openedAt: string | null; coaNo: string | null;
  status: 'in_stock' | 'depleted' | 'quarantine' | 'scrapped';
  location: string | null; receivedBy: string | null; receivedAt: string; note: string | null;
  expiryState: 'ok' | 'soon' | 'expired' | 'none';
}
export interface ReagentUse {
  returned: number; unit: string;
  id: string; batchNo: string; qty: number; purpose: string | null; sampleCode: string | null;
  taskId?: string | null; taskNo?: string | null;
  actor: string | null; createdAt: string;
}
export interface UsableBatch {
  id: string; batchNo: string; qtyLeft: number; unit: string | null; expireAt: string | null;
  reagentId: string; reagentName: string; kind: ReagentKind; grade: string | null; spec: string | null;
}
export interface ReagentDetail { reagent: ReagentRow; batches: ReagentBatch[]; uses: ReagentUse[] }
export interface ReagentSummary {
  total: number; reagents: number; standards: number; consumables: number;
  expiredBatches: number; soonBatches: number; lowStock: number; emptyStock: number;
}

export const limsReagentApi = {
  list: (q: { keyword?: string; kind?: string; alert?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.keyword?.trim()) p.set('keyword', q.keyword.trim());
    if (q.kind) p.set('kind', q.kind);
    if (q.alert) p.set('alert', q.alert);
    const qs = p.toString();
    return req<{ rows: ReagentRow[]; summary: ReagentSummary; alert: string }>(`/api/admin/lims/reagents${qs ? `?${qs}` : ''}`);
  },
  detail: (id: string) => req<ReagentDetail>(`/api/admin/lims/reagents/${id}`),
  usableBatches: () => req<{ rows: UsableBatch[] }>('/api/admin/lims/reagent-batches'),
  create: (body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>('/api/admin/lims/reagents', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>(`/api/admin/lims/reagents/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  addBatch: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>(`/api/admin/lims/reagents/${id}/batches`, { method: 'POST', body: JSON.stringify(body) }),
  consume: (batchId: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string; left: number }>(`/api/admin/lims/reagents/batches/${batchId}/consume`, { method: 'POST', body: JSON.stringify(body) }),
  patchBatch: (batchId: string, body: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/lims/reagents/batches/${batchId}`, { method: 'PATCH', body: JSON.stringify(body) }),
};


// ── 标准曲线（多点拟合）────────────────────────────────────────
export interface CurvePoint { level: string; x: number; y: number }
export interface CurveResidual { level: string; x: number; y: number; fitted: number; residual: number }
export interface CurveRow {
  id: string; code: string; name: string | null; itemId: string;
  itemName: string; itemUnit: string; unit: string; decimals: number;
  pointCount: number; fit: 'linear' | 'linear_1x'; fitLabel: string;
  slope: number; intercept: number; r: number; r2: number; eq: string;
  xMin: number; xMax: number;
  version: string; submittedBy: string | null; submittedAt: string | null; editedBy: string | null;
  reviewedBy: string | null; reviewedAt: string | null; reviewNote: string | null;
  status: 'draft' | 'pending' | 'active' | 'retired'; statusLabel: string;
  instrument: string | null; reagentBatch: string | null;
  reagentBatchId?: string | null; reagentName?: string | null; operator: string | null;
  preparedAt: string | null; expiresAt: string | null; daysLeft: number | null;
  isExpired: boolean; note: string | null; createdBy: string; createdAt: string; updatedAt: string;
}
export interface CurveDetail extends CurveRow {
  points: CurvePoint[]; residuals: CurveResidual[]; canActivate: boolean;
  lod?: number | null;
}
export interface CurveMeta {
  account: string;
  items: Array<{ id: string; name: string; unit: string; decimals: number; lod: number | null; label: string }>;
  fits: Array<{ key: 'linear' | 'linear_1x'; label: string; hint: string }>;
  minPoints: number; minR: number; canManage: boolean;
  summary: { total: number; active: number; draft: number };
}
export interface CurveApplyResult {
  curveCode: string; eq: string; r: number; unit: string; decimals: number;
  range: [number, number];
  results: Array<{ response: number; concentration: number; inRange: boolean; belowZero: boolean }>;
  notice: string;
}

export const limsCurveApi = {
  meta: () => req<CurveMeta>('/api/admin/lims/curves/meta'),
  list: (q: { itemId?: string; status?: string; keyword?: string; limit?: string } = {}) => {
    const p = new URLSearchParams();
    if (q.itemId) p.set('itemId', q.itemId);
    if (q.status) p.set('status', q.status);
    if (q.keyword?.trim()) p.set('keyword', q.keyword.trim());
    if (q.limit) p.set('limit', q.limit);
    return req<{ rows: CurveRow[]; summary: { total: number; active: number; draft: number; retired: number; expiring: number; expired: number; lowR: number } }>(
      `/api/admin/lims/curves${p.toString() ? `?${p}` : ''}`,
    );
  },
  detail: (id: string) => req<CurveDetail>(`/api/admin/lims/curves/${id}`),
  create: (body: Record<string, unknown>) =>
    req<CurveDetail>('/api/admin/lims/curves', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, body: Record<string, unknown>) =>
    req<CurveDetail>(`/api/admin/lims/curves/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  decide: (id: string, step: 'submit' | 'activate' | 'reject', version: string, note: string) =>
    req<CurveDetail>(`/api/admin/lims/curves/${id}/${step}`, { method: 'POST', body: JSON.stringify({version,note}) }),
  retire: (id: string, reason?: string) =>
    req<CurveDetail>(`/api/admin/lims/curves/${id}/retire`, { method: 'POST', body: JSON.stringify({ reason: reason ?? '' }) }),
  apply: (id: string, responses: number[]) =>
    req<CurveApplyResult>(`/api/admin/lims/curves/${id}/apply`, { method: 'POST', body: JSON.stringify({ responses }) }),
};

// ── 编号规则（委托单号 / 样品编号 / 报告编号）────────────────
export interface CodeSegment { type: 'text' | 'date' | 'seq'; value?: string; format?: string }
export interface CodeRule {
  kind: string; label: string; enabled: boolean;
  segments: CodeSegment[]; separator: string;
  resetPeriod: string; resetLabel: string;
  seqLength: number; startSeq: number; nextSeq: number;
  lastNo: string | null; updatedBy: string | null; updatedAt: string;
  preview: string[]; previewConflict: boolean; previewSkipped?: number; previewSource?: 'rule' | 'legacy'; legacyKey: string;
}
export interface CodeRules {
  kinds: CodeRule[];
  tokens: Array<{ type: string; label: string; hint: string }>;
  dateFormats: string[];
  resetOptions: Array<{ value: string; label: string }>;
  note: string;
}

export const limsNumberingApi = {
  rules: () => req<CodeRules>('/api/admin/lims/numbering'),
  preview: (kind: string, body: Record<string, unknown>) =>
    req<{ preview: string[]; previewSkipped?: number }>(`/api/admin/lims/numbering/preview?kind=${encodeURIComponent(kind)}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  issued: (kind: string, limit = 12) =>
    req<{ kind: string; label: string; total: number; rows: Array<{ no: string; title: string; client: string; at: string; by: string }> }>(
      `/api/admin/lims/numbering/issued?kind=${encodeURIComponent(kind)}&limit=${limit}`,
    ),
  save: (kind: string, body: Record<string, unknown>) =>
    req<CodeRule>(`/api/admin/lims/numbering/${kind}`, { method: 'PATCH', body: JSON.stringify(body) }),
};

// ── 基础资料导入（客户 / 人员资质 / 仪器 / 车辆）──────────────
export interface MasterImportRow {
  line: number; key: string; keyLabel: string;
  data: Record<string, string>; id: string | null;
  action: 'new' | 'update' | 'created' | 'updated'; status: 'new' | 'update' | 'applied' | 'failed' | 'error';
  reason: string;
}
export interface MasterImportBatch {
  id: string; filename: string; kind: string; label: string; status: 'preview' | 'applied' | 'discarded';
  header: { found: boolean; columns: string[]; map: Record<string, number>; recognized: string[]; unrecognized: string[] };
  rows: MasterImportRow[];
  stats: { rows: number; created: number; updated: number; error: number; applied: number; failed: number };
}
export interface MasterImportMeta {
  kinds: Array<{ kind: string; label: string; keyLabel: string; required: string[]; columns: Array<{ camel: string; title: string; required: boolean }> }>;
  note: string;
}

export const limsMasterImportApi = {
  meta: () => req<MasterImportMeta>('/api/admin/lims/import/master/meta'),
  upload: async (file: File, kind: string): Promise<MasterImportBatch> => {
    const p = new URLSearchParams({ kind, filename: file.name });
    const res = await adminFetch(`/api/admin/lims/import/master?${p}`, {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': file.type || 'application/octet-stream' }),
      body: file,
    });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { const b = await res.json(); msg = b.message ?? msg; } catch { /* 保留状态码 */ }
      throw new Error(msg);
    }
    return (await res.json()) as MasterImportBatch;
  },
  list: (limit = 20) => req<{ rows: Array<Omit<MasterImportBatch, 'rows'> & { stats: MasterImportBatch['stats'] }> }>(
    `/api/admin/lims/imports?limit=${limit}&scope=master`,
  ),
  apply: (id: string, lines?: number[]) =>
    req<{ id: string; status: string; applied: number; failed: Array<{ line: number; key: string; reason: string }>; stats: MasterImportBatch['stats']; rows: MasterImportRow[] }>(
      `/api/admin/lims/imports/${id}/apply`, { method: 'POST', body: JSON.stringify(lines?.length ? { lines } : {}) },
    ),
  discard: (id: string, reason = '') =>
    req<{ id: string; status: string }>(`/api/admin/lims/imports/${id}/discard`, { method: 'POST', body: JSON.stringify({ reason }) }),
};


/**
 * 客户签署页（免登录）
 *
 * 不能复用上面的 req：它带后台登录态。客户拿手机打开链接时没有账号、也不该有，
 * 凭证就是 URL 里的令牌本身。
 */
async function publicReq<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  let body: any = null;
  try { body = await res.json(); } catch { /* 非 JSON */ }
  if (!res.ok) throw new Error(body?.message ?? `HTTP ${res.status}`);
  return body as T;
}

export const limsPublicSignApi = {
  view: (token: string) => publicReq<PublicSignView>(`/api/public/lims/sign/${token}`),
  submit: (token: string, body: { name: string; title?: string; phone?: string; signatureImage: string; consent: true }) =>
    publicReq<{ ok: boolean; signStatus: EntrustSignStatus; signedAt: string; payloadHash: string; next: string }>(
      `/api/public/lims/sign/${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    ),
};

export type OperationKind = 'equipment' | 'returns' | 'alarms';
export interface LabOperation {
  id: string; action: string; actor: string; at: string; note: string;
  qty: number | null; evidence: string | null;
}
export const operationApi = {
  list: (kind: OperationKind, id: string) => req<LabOperation[]>(`/api/admin/lims/operations/${kind}/${encodeURIComponent(id)}`),
  add: (kind: OperationKind, id: string, data: Record<string, unknown>) =>
    req<{id: string}>(`/api/admin/lims/operations/${kind}/${encodeURIComponent(id)}`, {method:'POST',body:JSON.stringify(data)}),
};

export interface QuoteItemInput { itemId?: string | null; name: string; unit?: string | null; priceFen: number; qty: number; note?: string | null }
export interface QuoteItem extends QuoteItemInput { id: string; itemCode?: string | null; amountFen: number }
export interface QuoteSheet { items: QuoteItem[]; totalFen: number; totalYuan: number; count: number }

export interface QcSampleRow {
  id: string; code: string; entrustId: string; entrustNo?: string | null; client?: string | null;
  parentSampleId?: string | null; parentCode?: string | null; parentName?: string | null;
  itemId?: string | null; itemCode?: string | null; itemName?: string | null;
  kind: string; kindLabel?: string; concentration?: string | null; unit?: string | null;
  preparedBy?: string | null; preparedAt?: string | null; status: 'prepared' | 'used' | 'void'; statusLabel?: string;
  usedAt?: string | null; voidReason?: string | null; note?: string | null; createdAt: string; usedCount: number;
}
export interface QcSampleSummary { total: number; prepared: number; used: number; void: number }
