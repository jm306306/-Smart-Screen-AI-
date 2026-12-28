import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { AdminNoticeService } from '../admin/admin-notice.service';
import { AdminService } from '../admin/admin.service';
import { DatabaseService } from '../data-platform/db/database.service';
import { HrPlanService, PlanImportPick } from './hr-plan.service';
import { HrSnapshotService } from './hr-snapshot.service';

/**
 * 智慧 HR · 编制变更审批（提报 — 审核 — 生效）
 *
 * 前面几节（§21~§25）解决的是"改错了能不能收拾"：版本化、快照、导入批次、按行回退、重试链。
 * 这一节解决的是"谁有权力改"——审批前，任何能进后台的人都能直接把编制从 20 改成 8，
 * 审计只能事后看到"某人改过"，业务上既拦不住也追不回。
 *
 * 这里的建模很克制：只做一件事——**把"改编制"和"改编制生效"拆成两个动作、两个人**。
 *  - 提交（submit）：只落一张待审单据，不动版本表、不动部门投影、不动快照；
 *  - 审批（approve）：由另一个账号执行真正的写入（复用 HrPlanService.record / revertImportBatch），
 *    所以审批通过后的副作用与以前完全一致，不会出现"审批路径"和"直接改路径"两套数据。
 *
 * 两条硬规矩（私有化部署里客户一定会问）：
 *  1. **提交人不能审批自己的单据**：一个人既提又批，等于没有审批；
 *  2. **驳回必须写原因**：没有原因的驳回，等于把责任留给提交人猜。
 */

const TENANT = 'local-bjgd';

const DDL = `
-- 一张单据 = 一次"要改什么"的申请，不是一个具体动作
CREATE TABLE IF NOT EXISTS hr_plan_request (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL,                       -- adjust=编制调整 | revert=回退导入批次
  title TEXT,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | approved | rejected | cancelled
  submit_by TEXT,
  submit_at TEXT,
  review_by TEXT,
  review_at TEXT,
  review_note TEXT,
  applied_at TEXT,
  result TEXT,                              -- JSON：生效结果摘要（回退的 deleted/restored/skipped）
  batch_id TEXT,                            -- kind=revert 时指向被退的导入批次
  picks TEXT,                               -- kind=revert 时勾选的行（JSON），整批退为 NULL
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hr_plan_req_status
  ON hr_plan_request(tenant_id, status, submit_at);

-- 单据明细：申请改哪几行，改前改后各是多少（审批人看的不是"1 条申请"，是"这几个数要变"）
CREATE TABLE IF NOT EXISTS hr_plan_request_item (
  request_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  dept_id TEXT NOT NULL,
  dept_name TEXT,
  effective_day TEXT NOT NULL,
  action TEXT NOT NULL,                     -- insert | update | delete
  old_plan INTEGER,
  new_plan INTEGER,
  note TEXT,
  PRIMARY KEY (request_id, seq)
);

-- 审批链：一张单据有几个审批环节，逐个留痕（谁在哪一级、什么时候、什么意见）
CREATE TABLE IF NOT EXISTS hr_plan_request_step (
  request_id TEXT NOT NULL,
  level INTEGER NOT NULL,
  perm TEXT NOT NULL,                       -- 这一级需要什么权限项
  role_label TEXT,                          -- 这一步在人话里叫什么角色
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | approved | rejected
  reviewer TEXT,
  review_note TEXT,
  review_at TEXT,
  PRIMARY KEY (request_id, level)
);
`;

export type PlanRequestKind = 'adjust' | 'revert';
export type PlanRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface PlanRequestItemRow {
  deptId: string;
  deptName: string;
  effectiveDay: string;
  action: 'insert' | 'update' | 'delete';
  oldPlan: number | null;
  newPlan: number | null;
  note: string;
}

export interface PlanRequestStepRow {
  level: number;
  perm: string;
  roleLabel: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewer: string | null;
  reviewNote: string | null;
  reviewAt: string | null;
}

export interface PlanRequestRow {
  id: string;
  kind: PlanRequestKind;
  title: string;
  reason: string;
  status: PlanRequestStatus;
  submitBy: string;
  submitAt: string;
  reviewBy: string | null;
  reviewAt: string | null;
  reviewNote: string | null;
  appliedAt: string | null;
  result: Record<string, unknown> | null;
  batchId: string | null;
  picks: PlanImportPick[] | null;
  /** 当前会话能不能审这一单（提交人不能自审；由 controller 按会话填） */
  canReview?: boolean;
  isMine?: boolean;
  /** 审批链：1 级是 HR 负责人，2 级是总经理（大额变更才需要） */
  steps: PlanRequestStepRow[];
  /** 现在卡在第几级（已通过/驳回的单据为 null） */
  currentStep: PlanRequestStepRow | null;
  /** 为什么这么分级，写给人看 */
  chainNote: string;
  items: PlanRequestItemRow[];
}

export interface PlanRequestSummary {
  pending: number;
  approved: number;
  rejected: number;
  /** 最近 30 天内我提的单子，用于"我的申请"角标 */
  mine: number;
}

@Injectable()
export class HrPlanRequestService {
  private readonly log = new Logger(HrPlanRequestService.name);
  private ready = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly admin: AdminService,
    private readonly planSvc: HrPlanService,
    private readonly snap: HrSnapshotService,
    private readonly notice: AdminNoticeService,
  ) {}

  /** 阈值读 sys_config：客户在后台改数字即可，不用发版；读不到就用默认值 */
  private cfgInt(key: string, fallback: number): number {
    const v = Number(this.db.get<{ config_value: string }>(
      'SELECT config_value FROM sys_config WHERE config_key = ?', key,
    )?.config_value);
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  }

  private today(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private ensure(): void {
    if (this.ready) return;
    this.db.exec(DDL);
    this.ready = true;
  }

  private newId(): string {
    // PR + 时间 + 随机：单据号要能口头念、能贴到群里
    return `PR${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString('hex').toUpperCase()}`;
  }

  private row(r: any, items: PlanRequestItemRow[] = [], steps: PlanRequestStepRow[] = []): PlanRequestRow {
    const current = steps.find((s) => s.status === 'pending') ?? null;
    return {
      id: r.id,
      kind: r.kind as PlanRequestKind,
      title: r.title ?? '',
      reason: r.reason ?? '',
      status: (r.status ?? 'pending') as PlanRequestStatus,
      submitBy: r.submit_by ?? '',
      submitAt: r.submit_at ?? '',
      reviewBy: r.review_by ?? null,
      reviewAt: r.review_at ?? null,
      reviewNote: r.review_note ?? null,
      appliedAt: r.applied_at ?? null,
      result: r.result ? this.safeJson(r.result) : null,
      batchId: r.batch_id ?? null,
      picks: r.picks ? (this.safeJson(r.picks) as unknown as PlanImportPick[]) : null,
      items,
      steps,
      currentStep: current,
      chainNote: this.chainNoteOf(steps, items, (r.kind ?? 'adjust') as PlanRequestKind),
    };
  }

  private safeJson(s: string): any {
    try { return JSON.parse(s); } catch { return null; }
  }

  private loadSteps(requestId: string): PlanRequestStepRow[] {
    return this.db.all<any>(
      `SELECT level, perm, role_label, status, reviewer, review_note, review_at
         FROM hr_plan_request_step WHERE request_id = ? ORDER BY level`,
      requestId,
    ).map((s) => ({
      level: Number(s.level),
      perm: String(s.perm ?? ''),
      roleLabel: String(s.role_label ?? ''),
      status: (s.status ?? 'pending') as PlanRequestStepRow['status'],
      reviewer: s.reviewer ?? null,
      reviewNote: s.review_note ?? null,
      reviewAt: s.review_at ?? null,
    }));
  }

  /**
   * 分级规则（写死但可解释，不搞"配置中心"这种半成品）：
   *  - 一级：HR 负责人（hr:plan:approve）—— 小改动，一个人签字即可；
   *  - 二级：总经理 / 平台管理员（hr:plan:approve:final）—— 单部门一次增减 ≥3 人、
   *    或一单合计增减 ≥5 人、或整批回退 ≥5 行时，必须再过一道手。
   * 阈值是业务口径，不是技术限制；客户要改就改这三个数字。
   */
  private chainFor(
    kind: PlanRequestKind,
    items: Array<{ oldPlan: number | null; newPlan: number | null }>,
    picks: PlanImportPick[] | null,
  ): Array<{ level: number; perm: string; roleLabel: string }> {
    const deltas = items.map((i) =>
      i.oldPlan === null || i.newPlan === null ? 0 : Math.abs(Number(i.newPlan) - Number(i.oldPlan)),
    );
    const maxDelta = deltas.length ? Math.max(...deltas) : 0;
    const totalDelta = deltas.reduce((a, b) => a + b, 0);
    const revertRows = picks && picks.length ? picks.length : items.length;
    const single = this.cfgInt('hr.plan.approve.singleDelta', 3);
    const total = this.cfgInt('hr.plan.approve.totalDelta', 5);
    const revert = this.cfgInt('hr.plan.approve.revertRows', 5);
    const needFinal =
      maxDelta >= single || totalDelta >= total || (kind === 'revert' && revertRows >= revert);
    const chain: Array<{ level: number; perm: string; roleLabel: string }> = [
      { level: 1, perm: 'hr:plan:approve', roleLabel: 'HR 负责人' },
    ];
    if (needFinal) chain.push({ level: 2, perm: 'hr:plan:approve:final', roleLabel: '总经理 / 管理员' });
    return chain;
  }

  private chainNoteOf(steps: PlanRequestStepRow[], items: PlanRequestItemRow[], kind?: PlanRequestKind): string {
    if (!steps.length) return '';
    const deltas = items.map((i) =>
      i.oldPlan === null || i.newPlan === null ? 0 : Math.abs(Number(i.newPlan) - Number(i.oldPlan)),
    );
    const maxDelta = deltas.length ? Math.max(...deltas) : 0;
    const totalDelta = deltas.reduce((a, b) => a + b, 0);
    // 阈值是可配置的，说明文案必须跟着配置走：写死 3/5 会在客户改阈值后自相矛盾
    const single = this.cfgInt('hr.plan.approve.singleDelta', 3);
    const total = this.cfgInt('hr.plan.approve.totalDelta', 5);
    const revert = this.cfgInt('hr.plan.approve.revertRows', 5);
    const head = `本次变动合计 ${totalDelta} 人（单部门最大 ${maxDelta} 人）`;
    const tail = kind === 'revert' ? `；回退 ${items.length} 行（≥${revert} 行加签二级）` : '';
    if (steps.length >= 2) {
      return `${head}${tail}，已达两级阈值（单部门 ≥${single} 或合计 ≥${total}），需 HR 负责人 + 总经理两级签字`;
    }
    return `${head}${tail}，未达两级阈值（单部门 ≥${single} 或合计 ≥${total}），一级审批即可生效`;
  }

  private writeSteps(requestId: string, chain: Array<{ level: number; perm: string; roleLabel: string }>): void {
    for (const c of chain) {
      this.db.run(
        `INSERT INTO hr_plan_request_step (request_id, level, perm, role_label, status)
         VALUES (?, ?, ?, ?, 'pending')`,
        requestId, c.level, c.perm, c.roleLabel,
      );
    }
  }

  private loadItems(requestId: string): PlanRequestItemRow[] {
    return this.db.all<any>(
      `SELECT dept_id, dept_name, effective_day, action, old_plan, new_plan, note
         FROM hr_plan_request_item WHERE request_id = ? ORDER BY seq`,
      requestId,
    ).map((i) => ({
      deptId: i.dept_id,
      deptName: i.dept_name ?? '',
      effectiveDay: i.effective_day,
      action: i.action as PlanRequestItemRow['action'],
      oldPlan: i.old_plan === null ? null : Number(i.old_plan),
      newPlan: i.new_plan === null ? null : Number(i.new_plan),
      note: i.note ?? '',
    }));
  }

  /* ---------------- 提交 ---------------- */

  /**
   * 提交一张编制变更申请。
   *
   * adjust：直接给要改的行（部门 + 生效日 + 目标编制）。这里就把"那天原本是多少"算好存进明细，
   *   否则审批人打开单据只看到"22"，不知道它是从 20 涨上来还是从 24 降下去。
   * revert：指向一个导入批次（可带勾选行）。整批与勾选都走同一张单据，审批中心不必区分两种操作。
   */
  submit(input: {
    kind: PlanRequestKind;
    reason: string;
    operator: string;
    title?: string;
    items?: Array<{ deptId?: string; effectiveDay?: string; plan?: number | string; note?: string }>;
    batchId?: string;
    picks?: PlanImportPick[] | null;
    /** 会话数据范围：部门主管只能给本部门提报 */
    scope?: { dataScope?: string; deptId?: string; deptName?: string };
  }): PlanRequestRow {
    this.ensure();
    const operator = String(input.operator || 'unknown');
    const reason = String(input.reason ?? '').trim();
    if (reason.length < 4) throw new BadRequestException('请填写变更原因（至少 4 个字），审批人要据此判断该不该批');
    if (reason.length > 200) throw new BadRequestException('变更原因最多 200 字');

    if (input.kind === 'adjust') return this.submitAdjust(input, operator, reason);
    if (input.kind === 'revert') return this.submitRevert(input, operator, reason);
    throw new BadRequestException('不支持的变更类型');
  }

  private submitAdjust(
    input: {
      items?: Array<{ deptId?: string; effectiveDay?: string; plan?: number | string; note?: string }>;
      title?: string;
      scope?: { dataScope?: string; deptId?: string; deptName?: string };
    },
    operator: string,
    reason: string,
  ): PlanRequestRow {
    const raw = Array.isArray(input.items) ? input.items : [];
    if (!raw.length) throw new BadRequestException('没有要提交的调整行');
    if (raw.length > 50) throw new BadRequestException('单张单据最多 50 行，请拆分后提交');

    const today = this.today();
    const depts = new Map(
      this.db.all<{ id: string; name: string }>(
        'SELECT id, name FROM hr_department WHERE tenant_id = ?', TENANT,
      ).map((d) => [d.id, d.name]),
    );
    const seen = new Set<string>();
    const items: PlanRequestItemRow[] = [];
    const scopedDept = input.scope?.dataScope === 'dept' ? String(input.scope?.deptId ?? '') : '';

    for (const it of raw) {
      const deptId = String(it.deptId ?? '');
      const deptName = depts.get(deptId);
      if (!deptName) throw new BadRequestException(`部门不存在：${deptId || '(空)'}`);
      // 部门主管只能为自己部门提报：范围在服务端判，不指望前端不下发别人的 deptId
      if (scopedDept && deptId !== scopedDept) {
        throw new ForbiddenException(`你的数据范围只有「${input.scope?.deptName || scopedDept}」，不能为「${deptName}」提报编制`);
      }
      const day = String(it.effectiveDay ?? '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new BadRequestException(`${deptName}：生效日期格式应为 YYYY-MM-DD`);
      if (day > today) throw new BadRequestException(`${deptName}：生效日期不能晚于今天（还没到那天，编制也没生效）`);
      const plan = Math.round(Number(it.plan));
      if (!Number.isFinite(plan) || plan < 0 || plan > 9999) throw new BadRequestException(`${deptName}：编制人数应在 0~9999 之间`);
      const key = `${deptId}@${day}`;
      if (seen.has(key)) throw new BadRequestException(`${deptName} ${day}：同一张单据里重复提交了同一天`);
      seen.add(key);

      // 那天原本是多少：plansOn 是"该日各版本已生效"的全量视图，一次算完整张单据
      const onDay = this.planSvc.plansOn(day).get(deptId);
      const oldPlan = onDay ? Number(onDay.plan) : null;
      const exists = !!this.db.get<{ c: number }>(
        'SELECT COUNT(*) AS c FROM hr_plan_version WHERE tenant_id = ? AND dept_id = ? AND effective_day = ?',
        TENANT, deptId, day,
      )?.c;
      // 编制没变化就不该形成单据：审批人翻半天发现"26 → 26"，
      // 既浪费审批动作，也会让历史里多出一条无意义的版本。
      if (oldPlan !== null && oldPlan === plan) {
        throw new BadRequestException(`${deptName} ${day}：编制仍是 ${plan} 人，没有变化，不需要提交变更`);
      }
      items.push({
        deptId, deptName, effectiveDay: day,
        action: exists ? 'update' : 'insert',
        oldPlan, newPlan: plan, note: String(it.note ?? '').slice(0, 80),
      });
    }

    const id = this.newId();
    const ts = new Date().toISOString();
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO hr_plan_request (id, tenant_id, kind, title, reason, status, submit_by, submit_at, created_at)
         VALUES (?, ?, 'adjust', ?, ?, 'pending', ?, ?, ?)`,
        id, TENANT, String(input.title ?? `编制调整 ${items.length} 行`), reason, operator, ts, ts,
      );
      items.forEach((it, idx) => {
        this.db.run(
          `INSERT INTO hr_plan_request_item
             (request_id, seq, dept_id, dept_name, effective_day, action, old_plan, new_plan, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id, idx + 1, it.deptId, it.deptName, it.effectiveDay, it.action,
          it.oldPlan ?? null, it.newPlan ?? null, it.note,
        );
      });
      this.writeSteps(id, this.chainFor('adjust', items, null));
    });

    this.audit(operator, 'hr.plan.request.submit', id, {
      kind: 'adjust', reason, rows: items.length,
      items: items.map((i) => `${i.deptName} ${i.effectiveDay} ${i.oldPlan ?? '—'}→${i.newPlan}`),
    });
    this.notifyStep(id, operator, reason);
    return this.get(id)!;
  }

  private submitRevert(
    input: { batchId?: string; picks?: PlanImportPick[] | null; title?: string },
    operator: string,
    reason: string,
  ): PlanRequestRow {
    const batchId = String(input.batchId ?? '').trim();
    if (!batchId) throw new BadRequestException('未指定要回退的导入批次');
    const batch = this.planSvc.listImportBatches(100).find((b) => b.id === batchId);
    if (!batch) throw new BadRequestException('导入批次不存在');
    if (batch.status === 'reverted') throw new BadRequestException('这一批已经全部回退，无需再申请');
    if (batch.written === 0) throw new BadRequestException('这一批没有落库的改动，无需回退');

    const picks = Array.isArray(input.picks) ? input.picks : null;
    // 待退行 = 这批里还没退过的明细；勾选时必须落在待退行里，否则审批通过后才发现退不动
    const live = batch.items.filter((i) => !i.reverted);
    if (!live.length) throw new BadRequestException('这一批已经没有可回退的行');
    let target = live;
    if (picks && picks.length) {
      const keys = new Set(picks.map((p) => `${p.deptId}@${p.effectiveDay}`));
      const unknown = [...keys].filter((k) => !live.some((i) => `${i.deptId}@${i.effectiveDay}` === k));
      if (unknown.length) throw new BadRequestException(`勾选的行已不在可回退范围内：${unknown.join('、')}`);
      target = live.filter((i) => keys.has(`${i.deptId}@${i.effectiveDay}`));
    }

    const id = this.newId();
    const ts = new Date().toISOString();
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO hr_plan_request (id, tenant_id, kind, title, reason, status, submit_by, submit_at, batch_id, picks, created_at)
         VALUES (?, ?, 'revert', ?, ?, 'pending', ?, ?, ?, ?, ?)`,
        id, TENANT, String(input.title ?? `回退导入批次 ${batchId}`), reason, operator, ts, batchId,
        picks && picks.length ? JSON.stringify(picks) : null, ts,
      );
      target.forEach((it, idx) => {
        const action = it.action === 'insert' ? 'delete' : 'update';
        this.db.run(
          `INSERT INTO hr_plan_request_item
             (request_id, seq, dept_id, dept_name, effective_day, action, old_plan, new_plan, note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id, idx + 1, it.deptId, it.deptName, it.effectiveDay, action,
          it.newPlan, it.oldPlan, `回退 ${batch.fileName}`.slice(0, 80),
        );
      });
      this.writeSteps(
        id,
        this.chainFor(
          'revert',
          target.map((it) => ({ oldPlan: it.newPlan ?? null, newPlan: it.oldPlan ?? null })),
          picks,
        ),
      );
    });

    this.audit(operator, 'hr.plan.request.submit', id, {
      kind: 'revert', reason, batchId, rows: target.length, picks: picks ?? 'all',
    });
    this.notifyStep(id, operator, reason);
    return this.get(id)!;
  }

  /* ---------------- 查询 ---------------- */

  get(id: string): PlanRequestRow | null {
    this.ensure();
    const r = this.db.get<any>('SELECT * FROM hr_plan_request WHERE id = ? AND tenant_id = ?', id, TENANT);
    return r ? this.row(r, this.loadItems(id), this.loadSteps(id)) : null;
  }

  list(status: string | undefined, limit = 30): PlanRequestRow[] {
    this.ensure();
    const lim = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const rows = status && ['pending', 'approved', 'rejected', 'cancelled'].includes(status)
      ? this.db.all<any>(
        'SELECT * FROM hr_plan_request WHERE tenant_id = ? AND status = ? ORDER BY submit_at DESC LIMIT ?',
        TENANT, status, lim,
      )
      : this.db.all<any>(
        'SELECT * FROM hr_plan_request WHERE tenant_id = ? ORDER BY submit_at DESC LIMIT ?', TENANT, lim,
      );
    return rows.map((r) => this.row(r, this.loadItems(r.id), this.loadSteps(r.id)));
  }

  summary(operator: string): PlanRequestSummary {
    this.ensure();
    const c = (status: string) => Number(this.db.get<{ c: number }>(
      'SELECT COUNT(*) AS c FROM hr_plan_request WHERE tenant_id = ? AND status = ?', TENANT, status,
    )?.c ?? 0);
    return {
      pending: c('pending'),
      approved: c('approved'),
      rejected: c('rejected'),
      mine: Number(this.db.get<{ c: number }>(
        'SELECT COUNT(*) AS c FROM hr_plan_request WHERE tenant_id = ? AND submit_by = ?', TENANT, operator,
      )?.c ?? 0),
    };
  }

  /* ---------------- 审批 ---------------- */

  /**
   * 通过并生效。
   *
   * force=false 时先做一次"提交时 vs 现在"的比对：审批人看到的是提交那刻的 oldPlan，
   * 如果等待期间这一天已经被别的单据改过，直接覆盖等于悄悄抹掉别人的结果 —— 必须让审批人
   * 明确知道并选择是否覆盖（force=true）。
   */
  approve(
    id: string,
    reviewer: string,
    note?: string,
    force = false,
    ctx?: { role?: string; perms?: string[] },
  ): PlanRequestRow {
    this.ensure();
    const req = this.get(id);
    if (!req) throw new BadRequestException('单据不存在');
    if (req.status !== 'pending') throw new BadRequestException(`这一单已经处理过（${this.statusText(req.status)}），不能重复审批`);
    if (req.submitBy === reviewer) {
      throw new BadRequestException('提交人不能审批自己的单据：请由另一位有权限的账号审核');
    }

    const cur = req.steps.find((st) => st.status === 'pending') ?? null;
    if (!cur) throw new BadRequestException('这一单没有待处理的审批环节');
    if (!this.hasPerm(cur.perm, ctx)) {
      throw new ForbiddenException({
        code: 403,
        message: `当前是第 ${cur.level} 级（${cur.roleLabel}），需要权限：${cur.perm}`,
      });
    }
    const prevApproved = req.steps.filter((st) => st.status === 'approved').sort((a, b) => b.level - a.level)[0];
    if (prevApproved && prevApproved.reviewer === reviewer) {
      throw new BadRequestException('同一人不能连续审批两级：第二级需要另一位账号签字');
    }

    const reviewNote = String(note ?? '').trim().slice(0, 200);
    const remaining = req.steps.filter((st) => st.status === 'pending');

    // 不是最后一级：只往前走一格，单据仍然待审，不写版本、不动快照
    if (remaining.length > 1) {
      const ts0 = new Date().toISOString();
      this.db.run(
        `UPDATE hr_plan_request_step SET status = 'approved', reviewer = ?, review_note = ?, review_at = ?
          WHERE request_id = ? AND level = ? AND status = 'pending'`,
        reviewer, reviewNote, ts0, id, cur.level,
      );
      this.audit(reviewer, 'hr.plan.request.approve.step', id, {
        level: cur.level, perm: cur.perm, reviewer, note: reviewNote,
        nextLevel: cur.level + 1,
      });
      // 一级签完，立刻把待办推给二级：单据不该靠人自己去翻
      this.notifyStep(id, reviewer, req.reason);
      return this.get(id)!;
    }
    let result: Record<string, unknown> = {};
    const minDay = req.items.reduce<string | null>(
      (acc, i) => (acc === null || i.effectiveDay < acc ? i.effectiveDay : acc), null,
    );

    if (req.kind === 'adjust') {
      const drifted = req.items
        .map((it) => {
          const cur = this.planSvc.plansOn(it.effectiveDay).get(it.deptId);
          const current = cur ? Number(cur.plan) : null;
          return { it, current };
        })
        .filter(({ it, current }) => current !== (it.oldPlan ?? null));
      if (drifted.length && !force) {
        const detail = drifted
          .slice(0, 5)
          .map(({ it, current }) => `${it.deptName} ${it.effectiveDay}：提交时 ${it.oldPlan ?? '未设'}，现为 ${current ?? '未设'}`)
          .join('；');
        throw new ConflictException({
          message: `提交后这 ${drifted.length} 行已被别的单据改动，直接通过会覆盖：${detail}`,
          conflicts: drifted.map(({ it, current }) => ({
            deptId: it.deptId, deptName: it.deptName, effectiveDay: it.effectiveDay,
            submitOld: it.oldPlan, current, requestNew: it.newPlan,
          })),
        });
      }
      // 逐个写版本；record 内部会同步部门投影（最新一条版本即当前编制）
      for (const it of req.items) {
        this.planSvc.record({
          deptId: it.deptId,
          plan: Number(it.newPlan ?? 0),
          effectiveDay: it.effectiveDay,
          note: it.note || req.reason.slice(0, 80),
          operator: reviewer,
        });
      }
      result = { applied: req.items.length };
    } else if (req.kind === 'revert') {
      const r = this.planSvc.revertImportBatch(req.batchId!, reviewer, req.picks);
      result = {
        batchId: r.batchId, mode: r.mode, deleted: r.deleted, restored: r.restored,
        skipped: r.skipped, status: r.status, remaining: r.remaining,
      };
    }

    // 生效后一定要重算历史快照：审批流不该改变数字口径，只该改变"谁有权让它变"
    if (minDay && minDay < this.today()) {
      try {
        const rows = this.snap.rebuildFrom(minDay);
        result.rebuilt = rows;
      } catch (e) {
        this.log.warn(`审批生效后重算快照失败：${(e as Error).message}`);
      }
    }

    const ts = new Date().toISOString();
    this.db.run(
      `UPDATE hr_plan_request
          SET status = 'approved', review_by = ?, review_at = ?, review_note = ?, applied_at = ?, result = ?
        WHERE id = ? AND tenant_id = ? AND status = 'pending'`,
      reviewer, ts, reviewNote, ts, JSON.stringify(result), id, TENANT,
    );

    this.db.run(
      `UPDATE hr_plan_request_step SET status = 'approved', reviewer = ?, review_note = ?, review_at = ?
        WHERE request_id = ? AND level = ? AND status = 'pending'`,
      reviewer, reviewNote, ts, id, cur.level,
    );
    // 单据已经终审：其它人（含二级候选）手上的待办一并收口，再给提交人发结果
    this.notice.dismissByRef(id);
    this.notifySubmitter(req, reviewer, 'passed', reviewNote);
    this.audit(reviewer, 'hr.plan.request.approve', id, {
      force: force === true,
      submitBy: req.submitBy, kind: req.kind, rows: req.items.length, note: reviewNote, result,
    });
    return this.get(id)!;
  }

  reject(id: string, reviewer: string, note: string, ctx?: { role?: string; perms?: string[] }): PlanRequestRow {
    this.ensure();
    const req = this.get(id);
    if (!req) throw new BadRequestException('单据不存在');
    if (req.status !== 'pending') throw new BadRequestException(`这一单已经处理过（${this.statusText(req.status)}），不能再驳回`);
    if (req.submitBy === reviewer) throw new BadRequestException('提交人不能审批自己的单据：请由另一位有权限的账号驳回');
    const cur = req.steps.find((st) => st.status === 'pending') ?? null;
    if (!cur) throw new BadRequestException('这一单没有待处理的审批环节');
    if (!this.hasPerm(cur.perm, ctx)) {
      throw new ForbiddenException({
        code: 403,
        message: `当前是第 ${cur.level} 级（${cur.roleLabel}），需要权限：${cur.perm}`,
      });
    }
    const reviewNote = String(note ?? '').trim();
    if (reviewNote.length < 4) throw new BadRequestException('驳回必须写明原因（至少 4 个字）');

    const ts = new Date().toISOString();
    this.db.run(
      `UPDATE hr_plan_request_step SET status = 'rejected', reviewer = ?, review_note = ?, review_at = ?
        WHERE request_id = ? AND level = ? AND status = 'pending'`,
      reviewer, reviewNote.slice(0, 200), ts, id, cur.level,
    );
    this.db.run(
      `UPDATE hr_plan_request SET status = 'rejected', review_by = ?, review_at = ?, review_note = ?
        WHERE id = ? AND tenant_id = ? AND status = 'pending'`,
      reviewer, ts, reviewNote.slice(0, 200), id, TENANT,
    );
    this.notice.dismissByRef(id);
    this.notifySubmitter(req, reviewer, 'rejected', reviewNote);
    this.audit(reviewer, 'hr.plan.request.reject', id, { submitBy: req.submitBy, note: reviewNote });
    return this.get(id)!;
  }

  cancel(id: string, operator: string): PlanRequestRow {
    this.ensure();
    const req = this.get(id);
    if (!req) throw new BadRequestException('单据不存在');
    if (req.status !== 'pending') throw new BadRequestException(`这一单已经处理过（${this.statusText(req.status)}），不能撤销`);
    if (req.submitBy !== operator) throw new BadRequestException('只能撤销自己提交的单据');

    const ts = new Date().toISOString();
    this.db.run(
      `UPDATE hr_plan_request SET status = 'cancelled', review_at = ? WHERE id = ? AND tenant_id = ? AND status = 'pending'`,
      ts, id, TENANT,
    );
    // 撤销后还挂着"待你审批"的通知就是误导：直接收口
    this.notice.dismissByRef(id);
    this.audit(operator, 'hr.plan.request.cancel', id, { kind: req.kind });
    return this.get(id)!;
  }

  /** 待办通知：发给"当前这一步权限"的所有持有者，谁先签都行 */
  private notifyStep(id: string, actor: string, reason: string): void {
    try {
      const row = this.get(id);
      const cur = row?.currentStep;
      if (!row || !cur) return;
      const accounts = this.notice.accountsByPerm(cur.perm)
        .filter((a) => a !== this.accountOf(actor));
      this.notice.pushMany(accounts, {
        title: `编制变更待你审批（第 ${cur.level} 级 · ${cur.roleLabel}）`,
        body: `${row.submitBy} 提交：${reason.slice(0, 80)}｜单号 ${row.id}`,
        link: `#/admin/hr/departments?req=${row.id}`,
        refType: 'hr_plan_request',
        refId: row.id,
      });
    } catch (e) {
      // 通知失败不能让审批流程失败：单据已经落库，消息只是提醒
      this.log.warn(`待办通知发送失败：${(e as Error).message}`);
    }
  }

  /** 结果通知：告诉提交人这一单过了还是被驳回、意见是什么 */
  private notifySubmitter(req: PlanRequestRow, reviewer: string, kind: 'passed' | 'rejected', note: string): void {
    try {
      const accounts = this.notice.accountsByName(req.submitBy);
      this.notice.pushMany(accounts, {
        title: kind === 'passed' ? '你的编制变更已生效' : '你的编制变更被驳回',
        body: `${reviewer} 已处理：${note || '（无意见）'}｜单号 ${req.id}`,
        link: `#/admin/hr/departments?req=${req.id}`,
        refType: 'hr_plan_request',
        refId: req.id,
      });
    } catch (e) {
      this.log.warn(`结果通知发送失败：${(e as Error).message}`);
    }
  }

  /** 审批人传进来的是"姓名"，通知里要按账号去重 */
  private accountOf(name: string): string {
    return this.notice.accountsByName(name)[0] ?? name;
  }

  private hasPerm(perm: string, ctx?: { role?: string; perms?: string[] }): boolean {
    if (!perm) return true;
    if (ctx?.role === 'admin') return true;
    return Array.isArray(ctx?.perms) && ctx!.perms!.includes(perm);
  }

  private statusText(s: PlanRequestStatus): string {
    return s === 'approved' ? '已通过' : s === 'rejected' ? '已驳回' : s === 'cancelled' ? '已撤销' : '待审批';
  }

  private audit(actor: string, action: string, id: string, params: unknown): void {
    try {
      this.admin.audit(actor, action, 'hr_plan_request', id, params, 'ok', '-');
    } catch (e) {
      this.log.warn(`审计写入失败：${(e as Error).message}`);
    }
  }
}
