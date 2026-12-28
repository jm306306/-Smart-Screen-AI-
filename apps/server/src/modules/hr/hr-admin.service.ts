import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AdminService } from '../admin/admin.service';
import { DatabaseService } from '../data-platform/db/database.service';
import { HrPlanService, PlanImportRevertResult } from './hr-plan.service';
import { HrImportDraftService } from './hr-import-draft.service';
import { HrSnapshotService } from './hr-snapshot.service';

/**
 * 智慧 HR 后台台账（可写）
 *
 * 和前台的 HrService 分工：
 *  - HrService：只读聚合，一页一个接口，给大屏用
 *  - 这里：增删改查 + 校验 + 审计，给后台用
 *
 * 三条底线：
 *  1. 工资金额不落库，只有 1~8 档；档位默认脱敏，展开要单独请求并写审计。
 *  2. 写操作主体取自会话（req.user），不信请求体里的 actor。
 *  3. 删除是真删且级联（员工→考勤），所以前端要二次确认；"离职"应该改状态，不是删。
 */

const TENANT = 'local-bjgd';

const EMP_STATUS = ['active', 'probation', 'resigned'];
const HR_LEVELS = ['P4', 'P5', 'P6', 'P7', 'P8', 'M1', 'M2'];
const HR_PERFS = ['A', 'B+', 'B', 'C'];
const HR_EDUS = ['大专', '本科', '硕士', '博士'];
const DEPT_KINDS = ['fn', 'biz'];
const TRAIN_KINDS = ['onboarding', 'leadership', 'compliance', 'skill'];
const TRAIN_STATUS = ['planning', 'running', 'done'];

interface EmpDbRow {
  id: string; emp_no: string; name: string; dept_id: string; dept_name: string | null;
  position: string | null; level: string | null; status: string;
  hire_date: string; leave_date: string | null; gender: string | null; birth_year: number | null;
  edu: string | null; salary_band: number | null; perf: string | null; risk: number; risk_reason: string | null;
}

interface DeptDbRow {
  id: string; name: string; kind: string; city: string | null;
  headcount_plan: number; sort_no: number; on_duty: number; job_open: number;
}

interface JobDbRow {
  id: string; title: string; dept_id: string; dept_name: string | null; headcount: number;
  opened_day: string; owner: string | null; applied: number; screened: number; interviewed: number;
  offered: number; onboarded: number; days_open: number;
}

interface TrainDbRow {
  id: string; name: string; kind: string; plan_cnt: number; done_cnt: number;
  pass_rate: number; start_day: string; end_day: string; status: string;
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00`).getTime();
  const b = new Date(`${to}T00:00:00`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86400000);
}

function yearsBetween(from: string, to: string): number {
  return Math.max(0, Math.round((daysBetween(from, to) / 365) * 10) / 10);
}

function isDate(v: unknown): boolean {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00`).getTime());
}

/**
 * 离职风险的基础分（不含随机项）。
 * 和 HrService 种子灌数用的是同一套规则——后台新建/改档位后重算，不能和种子数据两套口径。
 */
function baseRisk(perf: string, hireDate: string, band: number): number {
  let base = perf === 'C' ? 46 : perf === 'B' ? 20 : perf === 'B+' ? 14 : 8;
  if (yearsBetween(hireDate, todayStr()) < 1) base += 20;
  if (band > 0 && band <= 2) base += 14;
  return base;
}

@Injectable()
export class HrAdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly admin: AdminService,
    private readonly snap: HrSnapshotService,
    private readonly planSvc: HrPlanService,
    private readonly drafts: HrImportDraftService,
  ) {}

  /* ============================ 工具 ============================ */

  /**
   * 写审计 + 失效当天快照
   *
   * 两件事必须绑在一起做：改了编制/人员，今天的快照如果还是旧值，
   * 客户第二天看历史曲线就会发现"昨天的大屏和今天的快照对不上"。
   * 审计本身不影响快照，但统一走一个口子比在 10 个地方各调一次靠谱。
   */
  private record(
    actor: string,
    action: string,
    targetType: string,
    targetId: string,
    params: unknown,
    result: string,
    ip: string,
  ): void {
    this.admin.audit(actor, action, targetType, targetId, params, result, ip);
    // 只有动到"人数/编制"的动作才需要重算；其余动作只是台账字段，重算一遍也无害但不必要
    if (/^hr\.(employee|department)\.(create|update|delete)$/.test(action) || action === 'hr.plan.version') {
      try {
        this.snap.refreshToday(true);
      } catch {
        // 快照失败不能把业务写操作带崩：数据已经落库了，下一轮轮询会补上
      }
    }
  }

  /** 审计主体只认会话，不认请求体（医疗模块同一套约定） */
  actorOf(req?: any): string {
    return req?.user?.name ?? req?.user?.sub ?? req?.user?.account ?? 'unknown';
  }

  ipOf(req?: any): string {
    return String(req?.ip ?? req?.headers?.['x-forwarded-for'] ?? '-').replace(/^::ffff:/, '');
  }

  private text(v: unknown, label: string, min: number, max: number, required = true): string {
    const s = String(v ?? '').trim();
    if (!s) {
      if (!required) return '';
      throw new BadRequestException(`${label}不能为空`);
    }
    if (s.length < min || s.length > max) throw new BadRequestException(`${label}长度需为 ${min}~${max} 个字符`);
    return s;
  }

  private num(v: unknown, label: string, min: number, max: number, fallback?: number): number {
    if (v === undefined || v === null || v === '') {
      if (fallback !== undefined) return fallback;
      throw new BadRequestException(`${label}不能为空`);
    }
    const n = Number(v);
    if (!Number.isFinite(n)) throw new BadRequestException(`${label}必须是数字`);
    if (n < min || n > max) throw new BadRequestException(`${label}需在 ${min}~${max} 之间`);
    return Math.round(n);
  }

  private oneOf(v: unknown, list: string[], label: string, fallback?: string): string {
    const s = String(v ?? '').trim();
    if (!s) {
      if (fallback !== undefined) return fallback;
      throw new BadRequestException(`${label}不能为空`);
    }
    if (!list.includes(s)) throw new BadRequestException(`${label}取值不合法：${s}（可选 ${list.join(' / ')}）`);
    return s;
  }

  private date(v: unknown, label: string): string {
    if (!isDate(v)) throw new BadRequestException(`${label}格式需为 YYYY-MM-DD`);
    return String(v);
  }

  private assertDept(deptId: string): void {
    if (!this.db.get('SELECT id FROM hr_department WHERE id = ? AND tenant_id = ?', deptId, TENANT)) {
      throw new BadRequestException(`部门不存在：${deptId}`);
    }
  }

  /* ============================ 元数据 ============================ */

  meta(scope?: { dataScope?: string; deptId?: string }) {
    const dept = this.scopeDept(scope);
    const depts = this.db.all<{ id: string; name: string; kind: string; city: string | null; headcount_plan: number }>(
      `SELECT id, name, kind, city, headcount_plan FROM hr_department WHERE tenant_id = ?${dept ? ' AND id = ?' : ''} ORDER BY sort_no, name`,
      ...(dept ? [TENANT, dept] : [TENANT]),
    );
    const onDuty = this.db.get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM hr_employee WHERE tenant_id = ? AND status <> 'resigned'${dept ? ' AND dept_id = ?' : ''}`,
      ...(dept ? [TENANT, dept] : [TENANT]),
    );
    const plan = depts.reduce((s, d) => s + Number(d.headcount_plan), 0);
    const resigned = this.db.get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM hr_employee WHERE tenant_id = ? AND status = 'resigned'${dept ? ' AND dept_id = ?' : ''}`,
      ...(dept ? [TENANT, dept] : [TENANT]),
    );
    const jobs = this.db.get<{ c: number; hc: number }>(
      `SELECT COUNT(*) AS c, COALESCE(SUM(headcount),0) AS hc FROM hr_job WHERE tenant_id = ?${dept ? ' AND dept_id = ?' : ''}`,
      ...(dept ? [TENANT, dept] : [TENANT]),
    );
    const trains = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM hr_training WHERE tenant_id = ?', TENANT);
    return {
      departments: depts,
      dicts: {
        empStatus: EMP_STATUS,
        levels: HR_LEVELS,
        perfs: HR_PERFS,
        edus: HR_EDUS,
        deptKinds: DEPT_KINDS,
        trainKinds: TRAIN_KINDS,
        trainStatus: TRAIN_STATUS,
      },
      stats: {
        onDuty: Number(onDuty?.c ?? 0),
        resigned: Number(resigned?.c ?? 0),
        headcountPlan: plan,
        gap: plan - Number(onDuty?.c ?? 0),
        achievePct: plan ? Math.round((Number(onDuty?.c ?? 0) / plan) * 1000) / 10 : 0,
        jobs: Number(jobs?.c ?? 0),
        jobHeadcount: Number(jobs?.hc ?? 0),
        trainings: Number(trains?.c ?? 0),
        tenantId: TENANT,
      },
    };
  }

  /**
   * 行级数据范围：只认会话里的 data_scope，不认 query 参数。
   * query 只能"缩小"，不能"放大"——传别人部门 id 也只会得到空列表。
   */
  private scopeDept(scope?: { dataScope?: string; deptId?: string }): string {
    return scope?.dataScope === 'dept' ? (scope.deptId ?? '__none__') : '';
  }

  /* ============================ 员工 ============================ */

  listEmployees(q: Record<string, string | undefined>, scope?: { dataScope?: string; deptId?: string }) {
    const page = Math.max(1, Number(q.page ?? 1) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(q.pageSize ?? 20) || 20));
    const reveal = q.revealSalary === '1';
    const where = ['e.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    // 会话范围优先：部门主管就算传别的 deptId，也只会在本部门里查
    const scopeDept = this.scopeDept(scope);
    if (scopeDept) { where.push('e.dept_id = ?'); params.push(scopeDept); }
    else if (q.deptId) { where.push('e.dept_id = ?'); params.push(q.deptId); }
    if (q.status) { where.push('e.status = ?'); params.push(q.status); }
    const kw = String(q.q ?? '').trim();
    if (kw) {
      where.push('(e.emp_no LIKE ? OR e.name LIKE ? OR e.position LIKE ?)');
      const like = `%${kw}%`;
      params.push(like, like, like);
    }
    const sql = where.join(' AND ');
    const total = Number(this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM hr_employee e WHERE ${sql}`, ...params)?.c ?? 0);
    const rows = this.db.all<EmpDbRow>(
      `SELECT e.id, e.emp_no, e.name, e.dept_id, d.name AS dept_name, e.position, e.level, e.status,
              e.hire_date, e.leave_date, e.gender, e.birth_year, e.edu, e.salary_band, e.perf, e.risk, e.risk_reason
         FROM hr_employee e LEFT JOIN hr_department d ON d.id = e.dept_id
        WHERE ${sql}
        ORDER BY CASE e.status WHEN 'resigned' THEN 2 WHEN 'probation' THEN 1 ELSE 0 END, e.emp_no
        LIMIT ? OFFSET ?`,
      ...params, pageSize, (page - 1) * pageSize,
    );
    return {
      total,
      page,
      pageSize,
      salaryMasked: !reveal,
      rows: rows.map((r) => ({
        id: r.id,
        empNo: r.emp_no,
        name: r.name,
        deptId: r.dept_id,
        deptName: r.dept_name ?? '—',
        position: r.position ?? '',
        level: r.level ?? '',
        status: r.status,
        hireDate: r.hire_date,
        leaveDate: r.leave_date ?? '',
        gender: r.gender ?? '',
        birthYear: r.birth_year,
        age: r.birth_year ? new Date().getFullYear() - Number(r.birth_year) : null,
        edu: r.edu ?? '',
        // 脱敏：不给值也不给 0，给 null，前端显示「••」而不是「第 0 档」
        salaryBand: reveal ? r.salary_band : null,
        perf: r.perf ?? '',
        risk: Number(r.risk ?? 0),
        riskReason: r.risk_reason ?? '',
        tenureYears: yearsBetween(r.hire_date, todayStr()),
      })),
    };
  }

  /** 员工详情（含该员工近 7 天考勤，编辑前先看清人） */
  employeeDetail(id: string, reveal: boolean, scope?: { dataScope?: string; deptId?: string }) {
    const r = this.db.get<EmpDbRow>(
      `SELECT e.id, e.emp_no, e.name, e.dept_id, d.name AS dept_name, e.position, e.level, e.status,
              e.hire_date, e.leave_date, e.gender, e.birth_year, e.edu, e.salary_band, e.perf, e.risk, e.risk_reason
         FROM hr_employee e LEFT JOIN hr_department d ON d.id = e.dept_id
        WHERE e.id = ? AND e.tenant_id = ?`, id, TENANT,
    );
    // 越权不是 403 而是 404：不告诉你"这个人存在但你看不到"
    if (!r || (this.scopeDept(scope) && r.dept_id !== this.scopeDept(scope))) {
      throw new NotFoundException(`员工不存在：${id}`);
    }
    const att = this.db.all<{ day: string; status: string; late_min: number; work_hours: number }>(
      'SELECT day, status, late_min, work_hours FROM hr_attendance WHERE emp_id = ? ORDER BY day DESC LIMIT 14', id,
    );
    const cnt = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM hr_attendance WHERE emp_id = ?', id);
    return {
      id: r.id, empNo: r.emp_no, name: r.name, deptId: r.dept_id, deptName: r.dept_name ?? '—',
      position: r.position ?? '', level: r.level ?? '', status: r.status,
      hireDate: r.hire_date, leaveDate: r.leave_date ?? '', gender: r.gender ?? '', birthYear: r.birth_year,
      edu: r.edu ?? '', salaryBand: reveal ? r.salary_band : null, perf: r.perf ?? '',
      risk: Number(r.risk ?? 0), riskReason: r.risk_reason ?? '',
      attendanceCount: Number(cnt?.c ?? 0),
      attendance: att.map((a) => ({ day: a.day, status: a.status, lateMin: a.late_min, workHours: a.work_hours })),
    };
  }

  /** 展开薪资档位：这不是"读接口"，是一次敏感访问，要留痕 */
  revealSalary(req?: any) {
    const actor = this.actorOf(req);
    this.record(actor, 'hr.employee.salary_reveal', 'hr_employee', '*', { scope: 'list' }, 'ok', this.ipOf(req));
    return { ok: true, actor };
  }

  /** 工号沿用已有格式（种子是 HR0001，就接着排 HR0256），不自己另发明一套前缀 */
  private nextEmpNo(): string {
    const rows = this.db.all<{ emp_no: string }>('SELECT emp_no FROM hr_employee WHERE tenant_id = ?', TENANT);
    let prefix = 'HR';
    let max = 0;
    for (const r of rows) {
      const m = /^([A-Za-z]+)(\d+)$/.exec(String(r.emp_no));
      if (!m) continue;
      if (max === 0) prefix = m[1];
      const n = Number(m[2]);
      if (Number.isFinite(n) && n > max) max = n;
    }
    return `${prefix}${String(max + 1).padStart(4, '0')}`;
  }

  createEmployee(body: Record<string, unknown>, req?: any) {
    const name = this.text(body.name, '姓名', 2, 32);
    const deptId = this.text(body.deptId, '所属部门', 1, 64);
    this.assertDept(deptId);
    const empNo = body.empNo === undefined || body.empNo === '' ? this.nextEmpNo() : this.text(body.empNo, '工号', 2, 24);
    if (this.db.get('SELECT id FROM hr_employee WHERE tenant_id = ? AND emp_no = ?', TENANT, empNo)) {
      throw new ConflictException(`工号已存在：${empNo}`);
    }
    const status = this.oneOf(body.status, EMP_STATUS, '在职状态', 'active');
    const hireDate = body.hireDate === undefined || body.hireDate === '' ? todayStr() : this.date(body.hireDate, '入职日期');
    const level = this.oneOf(body.level, HR_LEVELS, '职级', 'P5');
    const perf = this.oneOf(body.perf, HR_PERFS, '绩效', 'B');
    const band = this.num(body.salaryBand ?? 4, '薪资档位', 1, 8);
    const position = this.text(body.position, '岗位', 0, 40, false);
    const edu = this.oneOf(body.edu, HR_EDUS, '学历', '本科');
    const gender = body.gender === 'F' || body.gender === '女' ? 'F' : 'M';
    const birthYear = body.birthYear === undefined || body.birthYear === ''
      ? null : this.num(body.birthYear, '出生年份', 1950, new Date().getFullYear() - 16);
    const id = `emp-${randomUUID().slice(0, 8)}`;
    const risk = Math.min(100, baseRisk(perf, hireDate, band) + Math.floor(Math.random() * 20));
    this.db.run(
      `INSERT INTO hr_employee (id, tenant_id, emp_no, name, dept_id, position, level, status, hire_date, leave_date,
                                gender, birth_year, edu, salary_band, perf, risk, risk_reason, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now','+8 hours'))`,
      id, TENANT, empNo, name, deptId, position, level, status, hireDate,
      status === 'resigned' ? todayStr() : null,
      gender, birthYear, edu, band, perf, risk,
      status === 'resigned' ? '手工登记离职' : '',
    );
    const actor = this.actorOf(req);
    this.record(actor, 'hr.employee.create', 'hr_employee', id, { empNo, name, deptId, status, level, perf, band }, 'ok', this.ipOf(req));
    return { ok: true, id, empNo, risk };
  }

  updateEmployee(id: string, body: Record<string, unknown>, req?: any) {
    const cur = this.db.get<EmpDbRow>(
      `SELECT id, emp_no, name, dept_id, position, level, status, hire_date, leave_date, gender, birth_year, edu,
              salary_band, perf, risk, risk_reason FROM hr_employee WHERE id = ? AND tenant_id = ?`, id, TENANT,
    );
    if (!cur) throw new NotFoundException(`员工不存在：${id}`);

    const name = body.name === undefined ? cur.name : this.text(body.name, '姓名', 2, 32);
    const deptId = body.deptId === undefined ? cur.dept_id : String(body.deptId);
    if (deptId !== cur.dept_id) this.assertDept(deptId);
    const position = body.position === undefined ? (cur.position ?? '') : this.text(body.position, '岗位', 0, 40, false);
    const level = body.level === undefined ? (cur.level ?? 'P5') : this.oneOf(body.level, HR_LEVELS, '职级');
    const status = body.status === undefined ? cur.status : this.oneOf(body.status, EMP_STATUS, '在职状态');
    const hireDate = body.hireDate === undefined ? cur.hire_date : this.date(body.hireDate, '入职日期');
    const perf = body.perf === undefined ? (cur.perf ?? 'B') : this.oneOf(body.perf, HR_PERFS, '绩效');
    const band = body.salaryBand === undefined ? Number(cur.salary_band ?? 4) : this.num(body.salaryBand, '薪资档位', 1, 8);
    const edu = body.edu === undefined ? (cur.edu ?? '本科') : this.oneOf(body.edu, HR_EDUS, '学历');
    const gender = body.gender === undefined ? (cur.gender ?? 'M') : (body.gender === 'F' || body.gender === '女' ? 'F' : 'M');
    const birthYear = body.birthYear === undefined || body.birthYear === null || body.birthYear === ''
      ? cur.birth_year
      : this.num(body.birthYear, '出生年份', 1950, new Date().getFullYear() - 16);
    // 离职日期跟着状态走：改回在册就清空，改成离职就补今天（可显式指定）
    let leaveDate = cur.leave_date;
    if (status === 'resigned') {
      leaveDate = isDate(body.leaveDate) ? String(body.leaveDate) : (cur.leave_date ?? todayStr());
    } else {
      leaveDate = null;
    }
    if (leaveDate && daysBetween(hireDate, leaveDate) < 0) {
      throw new BadRequestException('离职日期不能早于入职日期');
    }
    // 风险分：绩效/档位/入职日期变了才重算，保留原来那点随机抖动，避免同一个人的分数忽上忽下
    let risk = Number(cur.risk ?? 0);
    if (perf !== cur.perf || band !== Number(cur.salary_band ?? 0) || hireDate !== cur.hire_date) {
      risk = Math.min(100, baseRisk(perf, hireDate, band) + (risk % 20));
    }
    if (body.risk !== undefined && body.risk !== '') risk = this.num(body.risk, '风险分', 0, 100);
    const riskReason = body.riskReason === undefined ? (cur.risk_reason ?? '') : this.text(body.riskReason, '风险说明', 0, 120, false);

    this.db.run(
      `UPDATE hr_employee SET name=?, dept_id=?, position=?, level=?, status=?, hire_date=?, leave_date=?,
              gender=?, birth_year=?, edu=?, salary_band=?, perf=?, risk=?, risk_reason=?,
              updated_at = datetime('now','+8 hours') WHERE id = ?`,
      name, deptId, position, level, status, hireDate, leaveDate, gender, birthYear, edu, band, perf, risk, riskReason, id,
    );
    const actor = this.actorOf(req);
    this.record(actor, 'hr.employee.update', 'hr_employee', id, {
      from: { deptId: cur.dept_id, status: cur.status, level: cur.level, perf: cur.perf },
      to: { deptId, status, level, perf, band },
    }, 'ok', this.ipOf(req));
    return { ok: true, id, risk };
  }

  removeEmployee(id: string, req?: any) {
    const cur = this.db.get<{ id: string; name: string; emp_no: string; status: string }>(
      'SELECT id, name, emp_no, status FROM hr_employee WHERE id = ? AND tenant_id = ?', id, TENANT,
    );
    if (!cur) throw new NotFoundException(`员工不存在：${id}`);
    if (cur.status !== 'resigned') {
      throw new ConflictException(`${cur.name} 仍是在册状态，请先把状态改为「已离职」；删除只用于录错。`);
    }
    const att = Number(this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM hr_attendance WHERE emp_id = ?', id)?.c ?? 0);
    this.db.transaction(() => {
      this.db.run('DELETE FROM hr_attendance WHERE emp_id = ?', id);
      this.db.run('DELETE FROM hr_employee WHERE id = ?', id);
    });
    const actor = this.actorOf(req);
    this.record(actor, 'hr.employee.delete', 'hr_employee', id, { empNo: cur.emp_no, name: cur.name, deletedAttendance: att }, 'ok', this.ipOf(req));
    return { ok: true, id, deletedAttendance: att };
  }

  /* ============================ 组织编制 ============================ */

  listDepartments(scope?: { dataScope?: string; deptId?: string }) {
    const dept = this.scopeDept(scope);
    const rows = this.db.all<DeptDbRow>(
      `SELECT d.id, d.name, d.kind, d.city, d.headcount_plan, d.sort_no,
              (SELECT COUNT(*) FROM hr_employee e WHERE e.dept_id = d.id AND e.status <> 'resigned') AS on_duty,
              (SELECT COUNT(*) FROM hr_job j WHERE j.dept_id = d.id) AS job_open
         FROM hr_department d WHERE d.tenant_id = ?${dept ? ' AND d.id = ?' : ''} ORDER BY d.sort_no, d.name`,
      ...(dept ? [TENANT, dept] : [TENANT]),
    );
    const plan = rows.reduce((s, r) => s + Number(r.headcount_plan), 0);
    const onDuty = rows.reduce((s, r) => s + Number(r.on_duty), 0);
    return {
      rows: rows.map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        kindLabel: r.kind === 'fn' ? '职能' : '业务',
        city: r.city ?? '',
        headcountPlan: Number(r.headcount_plan),
        onDuty: Number(r.on_duty),
        gap: Number(r.headcount_plan) - Number(r.on_duty),
        achievePct: Number(r.headcount_plan) ? Math.round((Number(r.on_duty) / Number(r.headcount_plan)) * 1000) / 10 : 0,
        jobOpen: Number(r.job_open),
      })),
      stats: { plan, onDuty, gap: plan - onDuty, achievePct: plan ? Math.round((onDuty / plan) * 1000) / 10 : 0 },
    };
  }

  createDepartment(body: Record<string, unknown>, req?: any) {
    const name = this.text(body.name, '部门名称', 2, 24);
    if (this.db.get('SELECT id FROM hr_department WHERE tenant_id = ? AND name = ?', TENANT, name)) {
      throw new ConflictException(`部门已存在：${name}`);
    }
    const kind = this.oneOf(body.kind, DEPT_KINDS, '部门类型', 'biz');
    const plan = this.num(body.headcountPlan ?? 0, '编制人数', 0, 9999);
    const city = this.text(body.city, '城市', 0, 16, false) || '北京';
    const maxSort = Number(this.db.get<{ m: number }>('SELECT COALESCE(MAX(sort_no),0) AS m FROM hr_department WHERE tenant_id = ?', TENANT)?.m ?? 0);
    const id = `d-${randomUUID().slice(0, 8)}`;
    this.db.run(
      'INSERT INTO hr_department (id, tenant_id, name, kind, city, headcount_plan, sort_no) VALUES (?,?,?,?,?,?,?)',
      id, TENANT, name, kind, city, plan, maxSort + 1,
    );
    const actor = this.actorOf(req);
    this.record(actor, 'hr.department.create', 'hr_department', id, { name, kind, plan }, 'ok', this.ipOf(req));
    return { ok: true, id };
  }

  updateDepartment(id: string, body: Record<string, unknown>, req?: any) {
    const cur = this.db.get<{ id: string; name: string; kind: string; city: string | null; headcount_plan: number }>(
      'SELECT id, name, kind, city, headcount_plan FROM hr_department WHERE id = ? AND tenant_id = ?', id, TENANT,
    );
    if (!cur) throw new NotFoundException(`部门不存在：${id}`);
    const name = body.name === undefined ? cur.name : this.text(body.name, '部门名称', 2, 24);
    if (name !== cur.name && this.db.get('SELECT id FROM hr_department WHERE tenant_id = ? AND name = ?', TENANT, name)) {
      throw new ConflictException(`部门已存在：${name}`);
    }
    const kind = body.kind === undefined ? cur.kind : this.oneOf(body.kind, DEPT_KINDS, '部门类型');
    // 编制不许在这里直接改：审批流的价值就在于"改数必须有人批"，
    // 留一个编辑弹窗能改编制，等于这条规则只在界面上成立。
    if (body.headcountPlan !== undefined && Number(body.headcountPlan) !== Number(cur.headcount_plan)) {
      throw new BadRequestException(
        '编制变更需走审批：请在组织编制页提交编制变更申请（变更审批），通过后才会写入版本',
      );
    }
    const plan = Number(cur.headcount_plan);
    const city = body.city === undefined ? (cur.city ?? '北京') : (this.text(body.city, '城市', 0, 16, false) || '北京');
    this.db.run(
      'UPDATE hr_department SET name=?, kind=?, city=?, headcount_plan=? WHERE id = ?',
      name, kind, city, plan, id,
    );
    const actor = this.actorOf(req);
    // 编制是"会变的历史事实"，改一次就得留一条版本，否则昨天的缺口明天就算不回去
    // （record 内部会把 headcount_plan 同步成最新版本值，这里再写一遍同一个数是幂等的）
    if (plan !== Number(cur.headcount_plan)) {
      try {
        this.planSvc.record({
          deptId: id,
          plan,
          note: `后台调整编制：${cur.headcount_plan} → ${plan}`,
          operator: actor,
        });
      } catch {
        // 版本写入失败不能把部门改名/改类型一起带崩；审计里仍有 fromPlan 可回溯
      }
    }
    this.record(actor, 'hr.department.update', 'hr_department', id, { name, kind, plan, fromPlan: cur.headcount_plan }, 'ok', this.ipOf(req));
    return { ok: true, id };
  }

  /**
   * 直接写一条编制版本的老接口（§26 起停止对外服务）。
   * 保留方法体是给导入/初始化这类系统内部用例，HTTP 层已经拦掉，避免绕过审批。
   */
  createPlanVersion(body: Record<string, unknown>, req?: any) {
    const deptId = this.text(body.deptId, '部门', 1, 40);
    const plan = this.num(body.plan, '编制人数', 0, 9999);
    const effectiveDay = body.effectiveDay === undefined
      ? undefined
      : (this.text(body.effectiveDay, '生效日期', 8, 10) || undefined);
    const note = this.text(body.note, '备注', 0, 80, false) || '';
    const actor = this.actorOf(req);
    const row = this.planSvc.record({ deptId, plan, effectiveDay, note, operator: actor });
    // 补录的是过去的生效日 → 那天到今天的历史快照口径已经变了，必须重算，否则曲线还是旧编制
    if (row.effectiveDay < todayStr()) {
      try {
        this.snap.rebuildFrom(row.effectiveDay);
      } catch {
        // 重算失败不回滚已落库的版本：下次刷新/重启后的 ensure 仍可修正
      }
    }
    this.record(
      actor, 'hr.plan.version', 'hr_plan_version', `${deptId}@${row.effectiveDay}`,
      { plan, note, deptName: row.deptName }, 'ok', this.ipOf(req),
    );
    return { ok: true, row };
  }

  /**
   * 批量导入历史编制。
   *
   * 一个客户的历史表通常是几百行（部门 × 生效日 × 编制），逐条走 createPlanVersion 会：
   * 每行一次事务 + 一次快照重算，几百行就是几百次回填。所以这里整批一个事务，
   * 最后按"最早生效日"合并成一个重算区间，只重算一次。
   *
   * dryRun：只回试算结果，不写库、不重算、不审计——前端点"导入"之前先看错误清单。
   */
  importPlanVersions(body: Record<string, unknown>, req?: any) {
    const raw = Array.isArray(body.rows) ? (body.rows as Array<Record<string, unknown>>) : [];
    if (!raw.length) throw new BadRequestException('没有可导入的行');
    if (raw.length > 2000) throw new BadRequestException('单次最多 2000 行，请拆分文件后分批导入');
    const rows = raw.map((r, idx) => ({
      line: Number(r.line ?? idx + 2),
      dept: String(r.dept ?? ''),
      effectiveDay: String(r.effectiveDay ?? ''),
      plan: r.plan as number | string,
      note: String(r.note ?? ''),
    }));
    const actor = this.actorOf(req);
    const dryRun = body.dryRun === true || body.dryRun === 'true';
    const fileName = this.text(body.fileName ?? '', '文件名', 0, 120, false) || '';
    const retryOf = this.text(body.retryOf ?? '', '重试批次', 0, 40, false) || '';
    const draftIdIn = body.draftId ? String(body.draftId) : '';
    if (dryRun) {
      const preview = this.planSvc.previewImport(rows);
      const draftId = this.drafts.record({
        kind: 'plan', actor, fileName, mode: 'upsert', fields: null, rows, summary: preview.summary,
      });
      return { ok: true, dryRun: true, preview, batchId: null, retryOf: retryOf || null, draftId };
    }
    // §37：导入前核验"这份表就是刚试算的那份"，不是同一份内容就要求重新试算
    if (draftIdIn) this.drafts.verify(draftIdIn, 'plan', rows);
    let preview: ReturnType<HrPlanService['previewImport']>;
    let batchId: string | null;
    try {
      ({ preview, batchId } = this.planSvc.importBatch(rows, actor, fileName, retryOf || undefined, draftIdIn || undefined));
    } catch (e: any) {
      // 重试关系不成立（父批次不存在/仍在生效）是业务规则，不是服务端故障
      throw new BadRequestException(e?.message ?? '导入失败');
    }

    const { summary } = preview;
    this.drafts.record({ kind: 'plan', actor, fileName, mode: 'upsert', fields: null, rows, summary });
    // 重试即使 0 行改动也要留审计：客户说"我改好了重导了"，这条记录就是证据
    if (summary.insert + summary.update > 0 || retryOf) {
      // 合并区间：一批里最早的生效日到最后一行，只重算一次
      if (summary.minDay && summary.minDay < todayStr()) {
        try {
          this.snap.rebuildFrom(summary.minDay);
        } catch {
          // 重算失败不回滚已导入的版本：数据是对的，只是历史行还停在旧口径，重启后 ensure 会再修正
          console.warn('[hr] 编制导入后重算历史快照失败');
        }
      }
      this.record(
        actor, 'hr.plan.import', 'hr_plan_import_batch', batchId ?? 'none',
        {
          file: fileName || 'manual', insert: summary.insert, update: summary.update,
          same: summary.same, error: summary.error, range: [summary.minDay, summary.maxDay],
          ...(retryOf ? { retryOf } : {}),
        },
        'ok', this.ipOf(req),
      );
    }
    return { ok: true, dryRun: false, preview, batchId, retryOf: retryOf || null };
  }

  /**
   * 从某天起重算历史快照（运维入口）。
   * 导入/回退/补录都会自动触发重算；这个入口只给"库被线下改过、或改完发现口径没对齐"的场景。
   */
  rebuildSnapshots(body: Record<string, unknown>, req?: any) {
    const from = this.text(body.from, '起始日', 8, 10) || '2025-12-01';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new BadRequestException('起始日格式应为 YYYY-MM-DD');
    const rows = this.snap.rebuildFrom(from);
    const actor = this.actorOf(req);
    this.record(actor, 'hr.snapshot.rebuild', 'hr_snapshot', from, { from, rows }, 'ok', this.ipOf(req));
    return { ok: true, from, rows };
  }

  listPlanImportBatches(q: Record<string, string | undefined>) {    const limit = Number(q.limit ?? 20);
    return { rows: this.planSvc.listImportBatches(Number.isFinite(limit) ? limit : 20) };
  }

  /**
   * 回退导入。整批退或只退勾选的行都走这里。
   * 「导错了」是客户一定会发生的事（选错文件、旧模板、少了一列），所以撤销必须是产品能力，
   * 而不是让我们 DBA 去 DELETE 几行。回退后同样重算历史快照，否则曲线还停在错的口径上。
   */
  revertPlanImportBatch(id: string, body: Record<string, unknown> = {}, req?: any) {
    const actor = this.actorOf(req);
    const rawPicks = Array.isArray(body.items) ? (body.items as Array<Record<string, unknown>>) : [];
    const picks = rawPicks
      .map((p) => ({ deptId: String(p.deptId ?? '').trim(), effectiveDay: String(p.effectiveDay ?? '').trim().slice(0, 10) }))
      .filter((p) => p.deptId && /^\d{4}-\d{2}-\d{2}$/.test(p.effectiveDay));
    if (rawPicks.length && !picks.length) throw new BadRequestException('勾选的行格式不对（需要 deptId + effectiveDay）');
    let res: PlanImportRevertResult;
    try {
      res = this.planSvc.revertImportBatch(id, actor, picks.length ? picks : null);
    } catch (e: any) {
      throw new BadRequestException(e?.message ?? '回退失败');
    }
    if (res.minDay && res.minDay < todayStr()) {
      try {
        this.snap.rebuildFrom(res.minDay);
      } catch {
        console.warn('[hr] 导入回退后重算历史快照失败');
      }
    }
    this.record(
      actor, 'hr.plan.revert', 'hr_plan_import_batch', id,
      {
        mode: res.mode, deleted: res.deleted, restored: res.restored,
        skipped: res.skipped.length, from: res.minDay,
        status: res.status, remaining: res.remaining,
        ...(res.mode === 'selected' ? { picks: picks.length } : {}),
      },
      'ok', this.ipOf(req),
    );
    return res;
  }

  removeDepartment(id: string, req?: any) {
    const cur = this.db.get<{ id: string; name: string }>('SELECT id, name FROM hr_department WHERE id = ? AND tenant_id = ?', id, TENANT);
    if (!cur) throw new NotFoundException(`部门不存在：${id}`);
    const emp = Number(this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM hr_employee WHERE dept_id = ?', id)?.c ?? 0);
    if (emp > 0) throw new ConflictException(`${cur.name} 下还有 ${emp} 名员工（含已离职），先把人员调走或改状态再删。`);
    const jobs = Number(this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM hr_job WHERE dept_id = ?', id)?.c ?? 0);
    if (jobs > 0) throw new ConflictException(`${cur.name} 下还有 ${jobs} 个在招岗位，先删岗位。`);
    this.db.run('DELETE FROM hr_department WHERE id = ?', id);
    const actor = this.actorOf(req);
    this.record(actor, 'hr.department.delete', 'hr_department', id, { name: cur.name }, 'ok', this.ipOf(req));
    return { ok: true, id };
  }

  /* ============================ 招聘岗位 ============================ */

  listJobs(q: Record<string, string | undefined>) {
    const where = ['j.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.deptId) { where.push('j.dept_id = ?'); params.push(q.deptId); }
    const rows = this.db.all<JobDbRow>(
      `SELECT j.id, j.title, j.dept_id, d.name AS dept_name, j.headcount, j.opened_day, j.owner,
              j.applied, j.screened, j.interviewed, j.offered, j.onboarded, j.days_open
         FROM hr_job j LEFT JOIN hr_department d ON d.id = j.dept_id
        WHERE ${where.join(' AND ')} ORDER BY j.days_open DESC, j.title`, ...params,
    );
    const today = todayStr();
    return {
      rows: rows.map((r) => ({
        id: r.id,
        title: r.title,
        deptId: r.dept_id,
        deptName: r.dept_name ?? '—',
        headcount: Number(r.headcount),
        openedDay: r.opened_day,
        // 在招天数按 opened_day 实时算，不读存量字段，免得跨天不刷新
        daysOpen: Math.max(0, daysBetween(r.opened_day, today)),
        owner: r.owner ?? '',
        applied: Number(r.applied),
        screened: Number(r.screened),
        interviewed: Number(r.interviewed),
        offered: Number(r.offered),
        onboarded: Number(r.onboarded),
        fillPct: Number(r.headcount) ? Math.round((Number(r.onboarded) / Number(r.headcount)) * 1000) / 10 : 0,
      })),
    };
  }

  private jobPayload(body: Record<string, unknown>, cur?: JobDbRow) {
    const title = body.title === undefined ? (cur?.title ?? '') : this.text(body.title, '岗位名称', 2, 40);
    if (!title) throw new BadRequestException('岗位名称不能为空');
    const deptId = body.deptId === undefined ? (cur?.dept_id ?? '') : String(body.deptId);
    if (!deptId) throw new BadRequestException('所属部门不能为空');
    this.assertDept(deptId);
    const headcount = body.headcount === undefined ? Number(cur?.headcount ?? 1) : this.num(body.headcount, '需求人数', 1, 999);
    const openedDay = body.openedDay === undefined
      ? (cur?.opened_day ?? todayStr()) : this.date(body.openedDay, '开启日期');
    const owner = body.owner === undefined ? (cur?.owner ?? '') : this.text(body.owner, '招聘负责人', 0, 24, false);
    const applied = body.applied === undefined ? Number(cur?.applied ?? 0) : this.num(body.applied, '累计投递', 0, 999999);
    const screened = body.screened === undefined ? Number(cur?.screened ?? 0) : this.num(body.screened, '初筛通过', 0, 999999);
    const interviewed = body.interviewed === undefined ? Number(cur?.interviewed ?? 0) : this.num(body.interviewed, '已面试', 0, 999999);
    const offered = body.offered === undefined ? Number(cur?.offered ?? 0) : this.num(body.offered, '已发 Offer', 0, 999999);
    const onboarded = body.onboarded === undefined ? Number(cur?.onboarded ?? 0) : this.num(body.onboarded, '已入职', 0, 999999);
    if (onboarded > headcount) throw new BadRequestException(`已入职 ${onboarded} 人不能超过需求 ${headcount} 人`);
    if (offered > applied) throw new BadRequestException('已发 Offer 不能大于累计投递');
    if (onboarded > offered) throw new BadRequestException('已入职不能大于已发 Offer');
    return { title, deptId, headcount, openedDay, owner, applied, screened, interviewed, offered, onboarded };
  }

  createJob(body: Record<string, unknown>, req?: any) {
    const p = this.jobPayload(body);
    const id = `job-${randomUUID().slice(0, 8)}`;
    this.db.run(
      `INSERT INTO hr_job (id, tenant_id, title, dept_id, headcount, opened_day, owner,
                           applied, screened, interviewed, offered, onboarded, days_open)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, TENANT, p.title, p.deptId, p.headcount, p.openedDay, p.owner,
      p.applied, p.screened, p.interviewed, p.offered, p.onboarded, Math.max(0, daysBetween(p.openedDay, todayStr())),
    );
    const actor = this.actorOf(req);
    this.record(actor, 'hr.job.create', 'hr_job', id, p, 'ok', this.ipOf(req));
    return { ok: true, id };
  }

  updateJob(id: string, body: Record<string, unknown>, req?: any) {
    const cur = this.db.get<JobDbRow>(
      `SELECT j.id, j.title, j.dept_id, d.name AS dept_name, j.headcount, j.opened_day, j.owner,
              j.applied, j.screened, j.interviewed, j.offered, j.onboarded, j.days_open
         FROM hr_job j LEFT JOIN hr_department d ON d.id = j.dept_id
        WHERE j.id = ? AND j.tenant_id = ?`,
      id, TENANT,
    );
    if (!cur) throw new NotFoundException(`岗位不存在：${id}`);
    const p = this.jobPayload(body, cur);
    this.db.run(
      `UPDATE hr_job SET title=?, dept_id=?, headcount=?, opened_day=?, owner=?, applied=?, screened=?,
              interviewed=?, offered=?, onboarded=?, days_open=? WHERE id = ?`,
      p.title, p.deptId, p.headcount, p.openedDay, p.owner, p.applied, p.screened,
      p.interviewed, p.offered, p.onboarded, Math.max(0, daysBetween(p.openedDay, todayStr())), id,
    );
    const actor = this.actorOf(req);
    this.record(actor, 'hr.job.update', 'hr_job', id, p, 'ok', this.ipOf(req));
    return { ok: true, id };
  }

  removeJob(id: string, req?: any) {
    const cur = this.db.get<{ id: string; title: string }>('SELECT id, title FROM hr_job WHERE id = ? AND tenant_id = ?', id, TENANT);
    if (!cur) throw new NotFoundException(`岗位不存在：${id}`);
    this.db.run('DELETE FROM hr_job WHERE id = ?', id);
    const actor = this.actorOf(req);
    this.record(actor, 'hr.job.delete', 'hr_job', id, { title: cur.title }, 'ok', this.ipOf(req));
    return { ok: true, id };
  }

  /* ============================ 培训项目 ============================ */

  listTrainings() {
    const rows = this.db.all<TrainDbRow>(
      `SELECT id, name, kind, plan_cnt, done_cnt, pass_rate, start_day, end_day, status
         FROM hr_training WHERE tenant_id = ? ORDER BY start_day DESC, name`, TENANT,
    );
    return {
      rows: rows.map((r) => ({
        id: r.id,
        name: r.name,
        kind: r.kind,
        planCnt: Number(r.plan_cnt),
        doneCnt: Number(r.done_cnt),
        passRate: Number(r.pass_rate),
        donePct: Number(r.plan_cnt) ? Math.round((Number(r.done_cnt) / Number(r.plan_cnt)) * 1000) / 10 : 0,
        startDay: r.start_day,
        endDay: r.end_day,
        status: r.status,
      })),
    };
  }

  private trainPayload(body: Record<string, unknown>, cur?: TrainDbRow) {
    const name = body.name === undefined ? (cur?.name ?? '') : this.text(body.name, '项目名称', 2, 48);
    if (!name) throw new BadRequestException('项目名称不能为空');
    const kind = body.kind === undefined ? (cur?.kind ?? 'skill') : this.oneOf(body.kind, TRAIN_KINDS, '培训类型');
    const planCnt = body.planCnt === undefined ? Number(cur?.plan_cnt ?? 0) : this.num(body.planCnt, '计划人次', 0, 99999);
    const doneCnt = body.doneCnt === undefined ? Number(cur?.done_cnt ?? 0) : this.num(body.doneCnt, '完成人次', 0, 99999);
    if (doneCnt > planCnt) throw new BadRequestException(`完成人次 ${doneCnt} 不能超过计划 ${planCnt}`);
    const passRate = body.passRate === undefined ? Number(cur?.pass_rate ?? 0) : Number(body.passRate);
    if (!Number.isFinite(passRate) || passRate < 0 || passRate > 1) {
      throw new BadRequestException('通过率需为 0~1 之间的小数（前端按百分比展示）');
    }
    const startDay = body.startDay === undefined ? (cur?.start_day ?? todayStr()) : this.date(body.startDay, '开始日期');
    const endDay = body.endDay === undefined ? (cur?.end_day ?? todayStr()) : this.date(body.endDay, '结束日期');
    if (daysBetween(startDay, endDay) < 0) throw new BadRequestException('结束日期不能早于开始日期');
    const status = body.status === undefined ? (cur?.status ?? 'planning') : this.oneOf(body.status, TRAIN_STATUS, '项目状态');
    return { name, kind, planCnt, doneCnt, passRate: Math.round(passRate * 1000) / 1000, startDay, endDay, status };
  }

  createTraining(body: Record<string, unknown>, req?: any) {
    const p = this.trainPayload(body);
    const id = `tr-${randomUUID().slice(0, 8)}`;
    this.db.run(
      `INSERT INTO hr_training (id, tenant_id, name, kind, plan_cnt, done_cnt, pass_rate, start_day, end_day, status)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      id, TENANT, p.name, p.kind, p.planCnt, p.doneCnt, p.passRate, p.startDay, p.endDay, p.status,
    );
    const actor = this.actorOf(req);
    this.record(actor, 'hr.training.create', 'hr_training', id, p, 'ok', this.ipOf(req));
    return { ok: true, id };
  }

  updateTraining(id: string, body: Record<string, unknown>, req?: any) {
    const cur = this.db.get<TrainDbRow>(
      `SELECT id, name, kind, plan_cnt, done_cnt, pass_rate, start_day, end_day, status
         FROM hr_training WHERE id = ? AND tenant_id = ?`, id, TENANT,
    );
    if (!cur) throw new NotFoundException(`培训项目不存在：${id}`);
    const p = this.trainPayload(body, cur);
    this.db.run(
      `UPDATE hr_training SET name=?, kind=?, plan_cnt=?, done_cnt=?, pass_rate=?, start_day=?, end_day=?, status=?
        WHERE id = ?`,
      p.name, p.kind, p.planCnt, p.doneCnt, p.passRate, p.startDay, p.endDay, p.status, id,
    );
    const actor = this.actorOf(req);
    this.record(actor, 'hr.training.update', 'hr_training', id, p, 'ok', this.ipOf(req));
    return { ok: true, id };
  }

  removeTraining(id: string, req?: any) {
    const cur = this.db.get<{ id: string; name: string }>('SELECT id, name FROM hr_training WHERE id = ? AND tenant_id = ?', id, TENANT);
    if (!cur) throw new NotFoundException(`培训项目不存在：${id}`);
    this.db.run('DELETE FROM hr_training WHERE id = ?', id);
    const actor = this.actorOf(req);
    this.record(actor, 'hr.training.delete', 'hr_training', id, { name: cur.name }, 'ok', this.ipOf(req));
    return { ok: true, id };
  }
}
