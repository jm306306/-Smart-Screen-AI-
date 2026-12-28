/**
 * 智慧 HR 后台台账 API（/api/admin/hr）
 *
 * 与 device-api 同一套约定：带后台登录态，写操作失败把后端 message 原样抛给用户
 * （后端已经把可读原因写好了，前端再用「操作失败」盖掉就白瞎了）。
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

export interface HrMeta {
  departments: Array<{ id: string; name: string; kind: string; city: string | null; headcount_plan: number }>;
  dicts: {
    empStatus: string[]; levels: string[]; perfs: string[]; edus: string[];
    deptKinds: string[]; trainKinds: string[]; trainStatus: string[];
  };
  stats: {
    onDuty: number; resigned: number; headcountPlan: number; gap: number; achievePct: number;
    jobs: number; jobHeadcount: number; trainings: number; tenantId: string;
  };
}

export interface EmployeeRow {
  id: string; empNo: string; name: string; deptId: string; deptName: string; position: string;
  level: string; status: string; hireDate: string; leaveDate: string; gender: string;
  birthYear: number | null; age: number | null; edu: string; salaryBand: number | null;
  perf: string; risk: number; riskReason: string; tenureYears: number;
}

export interface DepartmentRow {
  id: string; name: string; kind: string; kindLabel: string; city: string;
  headcountPlan: number; onDuty: number; gap: number; achievePct: number; jobOpen: number;
}

export interface JobRow {
  id: string; title: string; deptId: string; deptName: string; headcount: number;
  openedDay: string; daysOpen: number; owner: string; applied: number; screened: number;
  interviewed: number; offered: number; onboarded: number; fillPct: number;
}

export interface TrainingRow {
  id: string; name: string; kind: string; planCnt: number; doneCnt: number; passRate: number;
  donePct: number; startDay: string; endDay: string; status: string;
}

export interface SnapshotDayRow {
  day: string; onDuty: number; plan: number; planSrc?: 'version' | 'current'; gap: number; achieve: number;
  hires: number; leaves: number; riskHigh: number | null; riskMid: number | null; attendRate: number | null;
}

export interface SnapshotOverview {
  range: { days: number; from: string | null; to: string | null };
  planSrc: 'version' | 'current' | 'mixed';
  rows: SnapshotDayRow[];
  kpi: {
    onDutyNow: number; onDutyDelta: number; gapNow: number; gapDelta: number;
    hiresSum: number; leavesSum: number; achieveNow: number;
  };
  depts: Array<{ deptId: string; deptName: string; onDutyFrom: number; onDutyNow: number; delta: number; planNow: number; gapNow: number }>;
}

export interface PlanVersionRow {
  deptId: string; deptName: string; effectiveDay: string; plan: number;
  note: string; operator: string; createdAt: string;
}

/** 批量导入的一行（行号指回文件，方便用户按行改） */
export interface PlanImportRowInput {
  line: number;
  dept: string;
  effectiveDay: string;
  plan: number | string;
  note?: string;
}

export interface PlanImportItem {
  line: number;
  dept: string;
  effectiveDay: string;
  note: string;
  deptId?: string; deptName?: string; plan?: number;
  action: 'insert' | 'update' | 'same' | 'duplicate' | 'error';
  message?: string;
  /** 差异对照：这天原本生效的编制（exact=当天有版本；before=取更早版本；none=之前没有） */
  oldPlan?: number | null;
  oldNote?: string;
  oldSrc?: 'exact' | 'before' | 'none';
}

export interface PlanImportPreview {
  items: PlanImportItem[];
  summary: {
    total: number; insert: number; update: number;
  /** 明细表里真正落库的行数（0 = 重试时与库内一致，仅留痕） */
  written: number; same: number;
    duplicate: number; error: number;
    minDay: string | null; maxDay: string | null;
  };
}

export interface PlanRequestSummary {
  pending: number;
  approved: number;
  rejected: number;
  /** 我提交过的单量 */
  mine: number;
}

/** 一张变更单据：调编制或退导入，都要有人提、有人批，通过了才生效 */
export interface PlanRequest {
  id: string;
  kind: 'adjust' | 'revert';
  title: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  submitBy: string;
  submitAt: string;
  reviewBy: string | null;
  reviewAt: string | null;
  reviewNote: string | null;
  appliedAt: string | null;
  result: Record<string, unknown> | null;
  batchId: string | null;
  picks: Array<{ deptId: string; effectiveDay: string }> | null;
  /** 当前会话能否审批（提交人不能自审，且要有"当前这一级"的权限） */
  canReview?: boolean;
  canApprove?: boolean;
  isMine?: boolean;
  /** 审批链：一级 HR 负责人，二级总经理（大额变更） */
  steps: Array<{
    level: number;
    perm: string;
    roleLabel: string;
    status: 'pending' | 'approved' | 'rejected';
    reviewer: string | null;
    reviewNote: string | null;
    reviewAt: string | null;
  }>;
  currentStep: {
    level: number; perm: string; roleLabel: string; status: 'pending' | 'approved' | 'rejected';
  } | null;
  chainNote: string;
  items: Array<{
    deptId: string; deptName: string; effectiveDay: string;
    action: 'insert' | 'update' | 'delete';
    oldPlan: number | null; newPlan: number | null; note: string;
  }>;
}

/** 一次导入 = 一个批次，可整批回退 */
export interface PlanImportBatch {
  id: string;
  fileName: string;
  operator: string;
  createdAt: string;
  /** applied=全在生效；partial=退了一部分；reverted=整批退完 */
  status: 'applied' | 'partial' | 'reverted';
  total: number; insert: number; update: number;
  /** 明细表里真正落库的行数（0 = 重试时与库内一致，仅留痕） */
  written: number;
  /** 已回退的行数 */
  reverted: number;
  minDay: string | null; maxDay: string | null;
  revertAt: string | null; revertBy: string | null;
  /** 这一批是"退回—改表—再导"的重试，指向上一次被退掉的批次 */
  retryOf: string | null;
  /** 反过来：这一批被哪一批重试过 */
  retriedBy: string | null;
  skipped: string[];
  items: Array<{
    deptId: string; deptName: string; effectiveDay: string; action: string;
    oldPlan: number | null; newPlan: number | null; reverted: boolean;
  }>;
}

export type EmpImportMode = 'upsert' | 'update-only';

export interface EmpImportChange { field: string; label: string; before: unknown; after: unknown }
export interface EmpImportItem {
  line: number; action: 'create' | 'update' | 'noop' | 'error';
  empId?: string; empNo: string; name: string; deptName: string;
  changes: EmpImportChange[]; errors: string[];
  /** 表里有值、但这列没勾进白名单，本次不写库 */
  ignored?: string[];
  /** 试算那一刻库里的 updated_at，导入时回传，用来发现"试算后有人改过" */
  matchedAt?: string | null;
}
export interface EmpImportPreview {
  rows: EmpImportItem[];
  summary: { create: number; update: number; noop: number; error: number; total: number };
  /** 这次真正允许写库的列（服务端回显，界面按它说"哪几列生效"） */
  fields?: string[];
  /** 本次试算的留痕 id：导入时带回去，批次就能反查"照哪次试算导的"，也用来核验内容没被换 */
  draftId?: string;
}
export interface ImportDraft {
  id: string; kind: 'employee' | 'plan'; fileName: string; mode: string; fields: string[];
  rows: number; summary: { create: number; update: number; noop: number; error: number };
  hits: number; createdBy: string; createdAt: string; updatedAt: string;
}
export interface EmpImportBatchRow {
  line: number; action: string; empNo: string; name: string; deptName: string; status: string; note: string;
}
export interface EmpImportBatchDraft {
  id: string; hits: number; fields: string[]; rows: number; error: number; previewedAt: string; previewedBy: string;
}
export interface EmpImportBatch {
  id: string; fileName: string; total: number; created: number; updated: number; skipped: number;
  draft?: EmpImportBatchDraft | null;
  status: 'applied' | 'reverted' | 'partial'; createdBy: string; createdAt: string;
  rejectable: boolean; rows: EmpImportBatchRow[];
}

export const hrApi = {
  meta: () => req<HrMeta>('/api/admin/hr/meta'),

  snapshots: (days = 30, deptId = '') =>
    req<SnapshotOverview>(`/api/admin/hr/snapshots?days=${days}${deptId ? `&deptId=${encodeURIComponent(deptId)}` : ''}`),

  employees: (params: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') q.set(k, String(v)); });
    return req<{ total: number; page: number; pageSize: number; salaryMasked: boolean; rows: EmployeeRow[] }>(`/api/admin/hr/employees?${q}`);
  },
  employee: (id: string, revealSalary = false) =>
    req<EmployeeRow & { attendanceCount: number; attendance: Array<{ day: string; status: string; lateMin: number; workHours: number }> }>(
      `/api/admin/hr/employees/${encodeURIComponent(id)}?revealSalary=${revealSalary ? '1' : '0'}`,
    ),
  createEmployee: (body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string; empNo: string; risk: number }>('/api/admin/hr/employees', { method: 'POST', body: JSON.stringify(body) }),
  updateEmployee: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string; risk: number }>(`/api/admin/hr/employees/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteEmployee: (id: string) =>
    req<{ ok: boolean; deletedAttendance: number }>(`/api/admin/hr/employees/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  /** 展开薪资档位：先写审计再取数，前端必须在这里点过才有值 */
  revealSalary: () => req<{ ok: boolean; actor: string }>('/api/admin/hr/employees/reveal-salary', { method: 'POST' }),

  departments: () => req<{ rows: DepartmentRow[]; stats: { plan: number; onDuty: number; gap: number; achievePct: number } }>('/api/admin/hr/departments'),
  createDepartment: (body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>('/api/admin/hr/departments', { method: 'POST', body: JSON.stringify(body) }),
  updateDepartment: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/hr/departments/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteDepartment: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/hr/departments/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  /** 编制变更史：新的在前，可按部门过滤 */
  planVersions: (deptId = '') =>
    req<{ rows: PlanVersionRow[] }>(`/api/admin/hr/plan-versions${deptId ? `?deptId=${encodeURIComponent(deptId)}` : ''}`),
  createPlanVersion: (body: Record<string, unknown>) =>
    req<{ ok: boolean; row: PlanVersionRow }>('/api/admin/hr/plan-versions', { method: 'POST', body: JSON.stringify(body) }),

  /** 批量导入：dryRun 只试算（不写库），用于"先给我看错误清单" */
  previewPlanImport: (rows: PlanImportRowInput[], fileName: string) =>
    req<{ ok: boolean; dryRun: true; preview: PlanImportPreview; draftId?: string }>('/api/admin/hr/plan-versions/import',
      { method: 'POST', body: JSON.stringify({ rows, fileName, dryRun: true }) }),
  importPlanVersions: (rows: PlanImportRowInput[], fileName: string, retryOf?: string | null, draftId?: string) =>
    req<{ ok: boolean; dryRun: false; preview: PlanImportPreview; batchId: string | null; retryOf: string | null; draftId?: string | null }>('/api/admin/hr/plan-versions/import',
      { method: 'POST', body: JSON.stringify({ rows, fileName, dryRun: false, ...(retryOf ? { retryOf } : {}), ...(draftId ? { draftId } : {}) }) }),

  /** 导入批次：新的在前，用于"导错了 → 退回（整批或勾选的行）" */
  planImports: (limit = 20) => req<{ rows: PlanImportBatch[] }>(`/api/admin/hr/plan-imports?limit=${limit}`),
  revertPlanImport: (id: string, picks?: Array<{ deptId: string; effectiveDay: string }>) =>
    req<{
      ok: boolean; batchId: string; mode: 'all' | 'selected';
      deleted: number; restored: number; skipped: string[]; minDay: string | null;
      status: PlanImportBatch['status']; remaining: number;
    }>(
      `/api/admin/hr/plan-imports/${encodeURIComponent(id)}/revert`,
      { method: 'POST', body: JSON.stringify(picks && picks.length ? { items: picks } : {}) },
    ),

  /* ---------- 编制变更审批（提报 — 审核 — 生效） ---------- */

  /** 变更单据概要：待审数量给按钮角标用 */
  planRequestSummary: () =>
    req<{ pending: number; approved: number; rejected: number; mine: number }>('/api/admin/hr/plan-requests/summary'),

  /** 单据列表；status 为空时给最近的（待审的排前面由后端按时间倒序保证） */
  planRequests: (status?: string, limit = 30) =>
    req<{ rows: PlanRequest[]; summary: PlanRequestSummary }>(
      `/api/admin/hr/plan-requests?${status ? `status=${encodeURIComponent(status)}&` : ''}limit=${limit}`,
    ),

  /** 提交变更申请：kind=adjust 给 items，kind=revert 给 batchId(+picks) */
  submitPlanRequest: (body: {
    kind: 'adjust' | 'revert';
    reason: string;
    title?: string;
    items?: Array<{ deptId: string; effectiveDay: string; plan: number; note?: string }>;
    batchId?: string;
    picks?: Array<{ deptId: string; effectiveDay: string }>;
  }) => req<PlanRequest>('/api/admin/hr/plan-requests', { method: 'POST', body: JSON.stringify(body) }),

  /** 通过并生效（只有这一步会真正写版本表 / 执行回退） */
  /** force=true 表示审批人已确认"覆盖别人后改的值"，只用于并发冲突后的二次确认 */
  approvePlanRequest: (id: string, note = '', force = false) =>
    req<PlanRequest>(`/api/admin/hr/plan-requests/${encodeURIComponent(id)}/approve`,
      { method: 'POST', body: JSON.stringify({ note, force }) }),

  /** 驳回：必须写原因，后端同样校验 */
  rejectPlanRequest: (id: string, note: string) =>
    req<PlanRequest>(`/api/admin/hr/plan-requests/${encodeURIComponent(id)}/reject`,
      { method: 'POST', body: JSON.stringify({ note }) }),

  /** 撤销：只能撤自己提的、仍在待审的单 */
  cancelPlanRequest: (id: string) =>
    req<PlanRequest>(`/api/admin/hr/plan-requests/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),

  /** 员工导入：试算（只读）与落库是同一套判定，预览说几行、导入就几行 */
  /** mode：upsert=匹配不到就新建（首次交接）；update-only=只维护老员工，不给人凭空造人 */
  previewEmpImport: (
    rows: Array<Record<string, unknown>>, mode: EmpImportMode = 'upsert',
    fields?: string[] | null, fileName = '',
  ) =>
    req<EmpImportPreview>('/api/admin/hr/employees/import/preview',
      { method: 'POST', body: JSON.stringify({ rows, mode, fields: fields ?? null, fileName }) }),
  /** seen：试算时每人的 updated_at（empId→时间戳），后端拿它判断"试算后有没有人改过"；force=用户已确认覆盖 */
  importEmployees: (
    rows: Array<Record<string, unknown>>, fileName: string, mode: EmpImportMode = 'upsert',
    opts: { fields?: string[] | null; seen?: Record<string, string>; force?: boolean; draftId?: string } = {},
  ) =>
    req<{ batchId: string; summary: EmpImportPreview['summary'] }>('/api/admin/hr/employees/import',
      { method: 'POST', body: JSON.stringify({ rows, fileName, mode, ...opts }) }),
  /** 试算留痕：kind 可选 employee / plan，不传=两类都看 */
  importDrafts: (kind?: 'employee' | 'plan', limit = 30) =>
    req<{ rows: ImportDraft[] }>(`/api/admin/hr/import-drafts?limit=${limit}${kind ? `&kind=${kind}` : ''}`),
  empImportBatches: (limit = 20) =>
    req<{ rows: EmpImportBatch[] }>(`/api/admin/hr/employee-imports?limit=${limit}`),
  revertEmpImport: (id: string) =>
    req<{ ok: boolean; deleted: number; restored: number; skipped: Array<{ line: number; name: string; reason: string }> }>(
      `/api/admin/hr/employee-imports/${encodeURIComponent(id)}/revert`, { method: 'POST' }),

  jobs: (params: Record<string, string | undefined> = {}) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v) q.set(k, String(v)); });
    return req<{ rows: JobRow[] }>(`/api/admin/hr/jobs?${q}`);
  },
  createJob: (body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>('/api/admin/hr/jobs', { method: 'POST', body: JSON.stringify(body) }),
  updateJob: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/hr/jobs/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteJob: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/hr/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  trainings: () => req<{ rows: TrainingRow[] }>('/api/admin/hr/trainings'),
  createTraining: (body: Record<string, unknown>) =>
    req<{ ok: boolean; id: string }>('/api/admin/hr/trainings', { method: 'POST', body: JSON.stringify(body) }),
  updateTraining: (id: string, body: Record<string, unknown>) =>
    req<{ ok: boolean }>(`/api/admin/hr/trainings/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteTraining: (id: string) =>
    req<{ ok: boolean }>(`/api/admin/hr/trainings/${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
