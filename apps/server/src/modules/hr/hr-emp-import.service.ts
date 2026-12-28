import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AdminService } from '../admin/admin.service';
import { DatabaseService } from '../data-platform/db/database.service';
import { HrSnapshotService } from './hr-snapshot.service';
import { HrImportDraftService } from './hr-import-draft.service';

/**
 * 员工台账批量导入（CSV / 粘贴）
 *
 * 为什么单独一个 service：
 *  - 员工导入是"多字段、多行、可能既有新增又有改档"的混合操作，和编制导入（单列数字）不是一类；
 *  - 但骨架必须和编制导入一致：**试算 → 确认 → 批次记录 → 可回退**，否则客户会问"为什么这里导错了只能找你们改库"。
 *
 * 四条硬规则：
 *  1. 空单元格 = 不改（更新时），不是清空；新建时用默认值。客户的表经常只有几列。
 *  2. 有工号按工号认人；没工号按「姓名 + 部门」唯一匹配，匹配到多个直接报歧义，不猜。
 *  3. 试算不写库、不审计；确认才落库，并留 before/after 快照，回退才有依据。
 *  4. 回退只撤"之后没人再改过"的行：当前值和导入后的值不一致就跳过并说明，绝不覆盖别人的修改。
 */

const TENANT = 'local-bjgd';

const EMP_STATUS = ['active', 'probation', 'resigned'];
const HR_LEVELS = ['P4', 'P5', 'P6', 'P7', 'P8', 'M1', 'M2'];
const HR_PERFS = ['A', 'B+', 'B', 'C'];
const HR_EDUS = ['大专', '本科', '硕士', '博士'];

const STATUS_ALIAS: Record<string, string> = {
  在职: 'active', 在岗: 'active', 正式: 'active', active: 'active',
  试用: 'probation', 试用期: 'probation', probation: 'probation',
  离职: 'resigned', 已离职: 'resigned', resigned: 'resigned',
};

const DDL = `
CREATE TABLE IF NOT EXISTS hr_emp_import_batch (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  file_name TEXT,
  total INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'applied',
  created_by TEXT,
  created_at TEXT NOT NULL,
  draft_id TEXT
);
CREATE TABLE IF NOT EXISTS hr_emp_import_row (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  line_no INTEGER NOT NULL,
  emp_id TEXT,
  emp_no TEXT,
  name TEXT,
  dept_name TEXT,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  status TEXT NOT NULL DEFAULT 'applied',
  note TEXT
);
CREATE INDEX IF NOT EXISTS idx_emp_import_row_batch ON hr_emp_import_row(batch_id);
`;

interface EmpRow {
  id: string; emp_no: string; name: string; dept_id: string; dept_name: string | null;
  position: string | null; level: string | null; status: string; hire_date: string; leave_date: string | null;
  gender: string | null; birth_year: number | null; edu: string | null; salary_band: number | null; perf: string | null;
  updated_at: string | null;
}

interface Parsed {
  line: number;
  empNo: string;
  name: string;
  deptId: string;
  deptName: string;
  position: string;
  level: string;
  status: string;
  hireDate: string;
  leaveDate: string;
  gender: string;
  birthYear: number | null;
  edu: string;
  salaryBand: number;
  perf: string;
  errors: string[];
  /** 哪些字段是 CSV 里真写了的：更新时只有"写了"的字段才允许改，空单元格=不动 */
  present: Record<string, boolean>;
}

export type EmpImportMode = 'upsert' | 'update-only';

export interface EmpImportPreviewRow {
  line: number;
  action: 'create' | 'update' | 'noop' | 'error';
  empId: string | null;
  empNo: string;
  name: string;
  deptName: string;
  changes: Array<{ field: string; label: string; before: string; after: string }>;
  /** 表里有、但这次白名单没勾的列：不写库，只在界面上说清楚 */
  ignored: string[];
  /** 试算这一刻库里的 updated_at；导入时拿它比对，就能发现"你试算完有人动过" */
  matchedAt: string | null;
  errors: string[];
}

/** 白名单里字段被忽略时，界面用中文说清是哪一列 */
const FIELD_LABEL: Record<string, string> = {
  deptName: '部门', position: '岗位', level: '职级', status: '状态', hireDate: '入职日期',
  leaveDate: '离职日期', edu: '学历', salaryBand: '薪资档位', perf: '绩效', gender: '性别', birthYear: '出生年份',
};

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isDate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00`).getTime());
}

/**
 * Excel 序列号日期（45000 这种）还原成 YYYY-MM-DD。
 * 编制导入踩过一次，员工表同样会踩：客户从 Excel 复制出来的日期经常是数字。
 */
function normDate(v: string): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^\d{5}$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  const m = /^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return s.slice(0, 10);
}

@Injectable()
export class HrEmpImportService {
  private ready = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly admin: AdminService,
    private readonly snap: HrSnapshotService,
    private readonly drafts: HrImportDraftService,
  ) {}

  private ensure(): void {
    if (this.ready) return;
    this.db.exec(DDL);
    // §37：把批次和它对应的那次试算绑起来（老库补列）
    try { this.db.run('ALTER TABLE hr_emp_import_batch ADD COLUMN draft_id TEXT'); } catch { /* 已有该列 */ }
    this.ready = true;
  }

  /* ============================ 解析与校验 ============================ */

  private defs(): Array<{ key: keyof Parsed; labels: string[]; label: string }> {
    return [
      { key: 'empNo', labels: ['工号', '员工编号', 'empNo'], label: '工号' },
      { key: 'name', labels: ['姓名', '名字', 'name'], label: '姓名' },
      { key: 'deptName', labels: ['部门', '所属部门', 'dept', 'deptName'], label: '部门' },
      { key: 'position', labels: ['岗位', '职位', 'position'], label: '岗位' },
      { key: 'level', labels: ['职级', 'level'], label: '职级' },
      { key: 'status', labels: ['状态', '在职状态', 'status'], label: '状态' },
      { key: 'hireDate', labels: ['入职日期', '入职时间', 'hireDate'], label: '入职日期' },
      { key: 'leaveDate', labels: ['离职日期', 'leaveDate'], label: '离职日期' },
      { key: 'edu', labels: ['学历', 'edu'], label: '学历' },
      { key: 'salaryBand', labels: ['薪资档位', '档位', '薪资等级', 'salaryBand'], label: '薪资档位' },
      { key: 'perf', labels: ['绩效', '绩效等级', 'perf'], label: '绩效' },
      { key: 'gender', labels: ['性别', 'gender'], label: '性别' },
      { key: 'birthYear', labels: ['出生年份', '出生年', 'birthYear'], label: '出生年份' },
    ];
  }

  /** 把一行原始对象（可能是中文表头、也可能是拼音 key）归一到内部字段 */
  private pick(raw: Record<string, unknown>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const d of this.defs()) {
      for (const label of d.labels) {
        if (raw[label] !== undefined && raw[label] !== null && String(raw[label]).trim() !== '') {
          out[d.key as string] = String(raw[label]).trim();
          break;
        }
      }
    }
    return out;
  }

  private deptIndex(): Map<string, { id: string; name: string }> {
    const rows = this.db.all<{ id: string; name: string }>(
      'SELECT id, name FROM hr_department WHERE tenant_id = ?', TENANT,
    );
    const map = new Map<string, { id: string; name: string }>();
    for (const r of rows) { map.set(r.name, r); map.set(r.id, r); }
    return map;
  }

  private nextEmpNo(): string {
    const rows = this.db.all<{ emp_no: string }>('SELECT emp_no FROM hr_employee WHERE tenant_id = ?', TENANT);
    let max = 0;
    for (const r of rows) {
      const m = /^([A-Za-z]+)(\d+)$/.exec(String(r.emp_no));
      if (m && Number(m[2]) > max) max = Number(m[2]);
    }
    return `E${String(max + 1).padStart(5, '0')}`;
  }

  /**
   * 逐行解析 + 校验。
   * 这里**只读**：试算和确认共用同一份结果，避免"试算通过、确认却报错"。
   */
  private parse(rows: Array<Record<string, unknown>>, forApply: boolean): Parsed[] {
    const depts = this.deptIndex();
    const out: Parsed[] = [];
    rows.forEach((raw, idx) => {
      const line = Number(raw.line ?? idx + 2);
      const f = this.pick(raw);
      const errors: string[] = [];

      const name = f.name ?? '';
      if (!name) errors.push('姓名必填');
      else if (name.length < 2 || name.length > 32) errors.push('姓名长度应为 2~32 字');

      const deptKey = f.deptName ?? '';
      // 部门只在"新增"时是必填：按工号改一个老员工，部门库里有，不必让客户再填一遍
      const dept = deptKey ? depts.get(deptKey) : undefined;
      if (deptKey && !dept) errors.push(`部门不存在：${deptKey}`);

      const status = f.status ? STATUS_ALIAS[f.status] ?? '' : 'active';
      if (f.status && !status) errors.push(`状态无法识别：${f.status}（在职 / 试用 / 离职）`);
      if (status && !EMP_STATUS.includes(status)) errors.push(`状态无法识别：${f.status}`);

      const hireDate = f.hireDate ? normDate(f.hireDate) : '';
      if (hireDate && !isDate(hireDate)) errors.push(`入职日期格式不对：${f.hireDate}`);
      const leaveDate = f.leaveDate ? normDate(f.leaveDate) : '';
      if (leaveDate && !isDate(leaveDate)) errors.push(`离职日期格式不对：${f.leaveDate}`);
      if (status === 'resigned' && !leaveDate && forApply) {
        // 离职但没填日期：落库时补今天，试算阶段只提示不算错
        errors.push('状态为离职时建议填离职日期（留空按今天记）');
      }

      const level = f.level ?? 'P5';
      if (!HR_LEVELS.includes(level)) errors.push(`职级不在允许范围：${level}`);
      const perf = f.perf ?? 'B';
      if (!HR_PERFS.includes(perf)) errors.push(`绩效不在允许范围：${perf}`);
      const edu = f.edu ?? '本科';
      if (!HR_EDUS.includes(edu)) errors.push(`学历不在允许范围：${edu}`);

      const bandRaw = f.salaryBand ?? '4';
      const band = Number(bandRaw);
      if (!Number.isInteger(band) || band < 1 || band > 8) errors.push(`薪资档位应为 1~8：${bandRaw}`);

      const genderRaw = f.gender ?? '';
      const gender = genderRaw === '女' || /^f$/i.test(genderRaw) ? 'F' : 'M';
      const by = f.birthYear ? Number(f.birthYear) : null;
      if (by !== null && (!Number.isInteger(by) || by < 1950 || by > new Date().getFullYear() - 16)) {
        errors.push(`出生年份不合理：${f.birthYear}`);
      }

      out.push({
        line,
        empNo: f.empNo ?? '',
        name,
        deptId: dept?.id ?? '',
        deptName: dept?.name ?? deptKey,
        position: f.position ?? '',
        level,
        status: status || 'active',
        hireDate,
        leaveDate,
        gender,
        birthYear: by,
        edu,
        salaryBand: Number.isFinite(band) ? band : 4,
        perf,
        errors,
        present: Object.fromEntries(Object.keys(f).map((k) => [k, true])),
      });
    });
    // 文件内重复：同一工号、或同一「姓名+部门」出现两次，导进去就是两个人，必须拦
    const seen = new Map<string, number>();
    for (const r of out) {
      const key = r.empNo ? `no:${r.empNo}` : `nd:${r.name}@${r.deptId}`;
      if (seen.has(key)) r.errors.push(`与第 ${seen.get(key)} 行重复（同工号或同姓名同部门）`);
      else seen.set(key, r.line);
    }
    return out;
  }

  /** 认人：工号优先；否则姓名 + 部门唯一匹配 */
  private match(row: Parsed): { emp: EmpRow | null; ambiguous: number } {
    if (row.empNo) {
      const emp = this.db.get<EmpRow>(
        `SELECT id, emp_no, name, dept_id, status, hire_date, leave_date, position, level, gender, birth_year, edu,
                salary_band, perf, updated_at,
                (SELECT name FROM hr_department d WHERE d.id = e.dept_id) AS dept_name
           FROM hr_employee e WHERE tenant_id = ? AND emp_no = ?`, TENANT, row.empNo,
      );
      return { emp: emp ?? null, ambiguous: 0 };
    }
    if (!row.name || !row.deptId) return { emp: null, ambiguous: 0 };
    const found = this.db.all<EmpRow>(
      `SELECT id, emp_no, name, dept_id, status, hire_date, leave_date, position, level, gender, birth_year, edu,
              salary_band, perf, updated_at,
              (SELECT name FROM hr_department d WHERE d.id = e.dept_id) AS dept_name
         FROM hr_employee e WHERE tenant_id = ? AND name = ? AND dept_id = ? AND status <> 'resigned'`,
      TENANT, row.name, row.deptId,
    );
    return { emp: found[0] ?? null, ambiguous: found.length > 1 ? found.length : 0 };
  }

  private diff(
    emp: EmpRow,
    row: Parsed,
    allowed: Set<string>,
  ): Array<{ field: string; label: string; before: string; after: string }> {
    const changes: Array<{ field: string; label: string; before: string; after: string }> = [];
    const add = (field: string, label: string, before: unknown, after: unknown) => {
      const b = before === null || before === undefined ? '' : String(before);
      const a = after === null || after === undefined ? '' : String(after);
      if (b !== a) changes.push({ field, label, before: b, after: a });
    };
    // 空单元格 = 不改；没勾进白名单的列 = 也不改。两条都必须有，否则"问我改哪几列"就是假的
    const on = (k: string) => row.present[k] && allowed.has(k);
    if (on('deptName') && row.deptId && emp.dept_id !== row.deptId) {
      add('dept_id', '部门', emp.dept_name, row.deptName);
    }
    if (on('position')) add('position', '岗位', emp.position, row.position);
    if (on('level')) add('level', '职级', emp.level, row.level);
    if (on('status')) add('status', '状态', emp.status, row.status);
    if (on('hireDate')) add('hire_date', '入职日期', emp.hire_date, row.hireDate);
    if (on('leaveDate')) add('leave_date', '离职日期', emp.leave_date, row.leaveDate);
    if (on('edu')) add('edu', '学历', emp.edu, row.edu);
    if (on('salaryBand')) add('salary_band', '薪资档位', emp.salary_band, row.salaryBand);
    if (on('perf')) add('perf', '绩效', emp.perf, row.perf);
    if (on('gender')) add('gender', '性别', emp.gender, row.gender);
    if (on('birthYear')) add('birth_year', '出生年份', emp.birth_year, row.birthYear);
    return changes;
  }

  /* ============================ 试算 ============================ */

  /**
   * mode=upsert：匹配不到就新建（默认，适合首次交接花名册）
   * mode=update-only：匹配不到直接报错，不新建（适合"以我的表为准维护，但别给我造人"）
   */
  preview(
    raw: Array<Record<string, unknown>>,
    mode: EmpImportMode = 'upsert',
    fields?: string[] | null,
  ): {
    rows: EmpImportPreviewRow[];
    summary: { create: number; update: number; noop: number; error: number; total: number };
    fields: string[];
  } {
    this.ensure();
    const parsed = this.parse(raw, false);
    const allowed = this.allowedFields(fields);
    const rows: EmpImportPreviewRow[] = parsed.map((p) => {
      const { emp, ambiguous } = this.match(p);
      const errors = [...p.errors];
      // 写了部门但对不上，上面已经报「部门不存在」，这里不再叠一条"没填部门"让人误会
      if (!emp && mode === 'update-only') {
        errors.push('仅更新模式：没匹配到在职员工（要新建一个人请切回「允许新增」）');
      } else if (!emp && !p.deptId && !p.deptName) {
        errors.push('新增员工必须填部门（按工号改老员工可留空）');
      }
      if (ambiguous) errors.push(`「${p.name}」在${p.deptName}有 ${ambiguous} 条在职记录，请补工号再导`);
      // 表里填了、但不在本次白名单里的列：不写库，列出来让客户知道"这一列这次没生效"
      const ignored = Object.keys(p.present)
        .filter((k) => !['name', 'deptName', 'empNo'].includes(k) && !allowed.has(k))
        .map((k) => FIELD_LABEL[k] ?? k);
      let action: EmpImportPreviewRow['action'] = 'error';
      let changes: EmpImportPreviewRow['changes'] = [];
      if (!errors.length) {
        if (!emp) action = 'create';
        else {
          changes = this.diff(emp, p, allowed);
          action = changes.length ? 'update' : 'noop';
        }
      }
      return {
        line: p.line,
        action,
        empId: emp?.id ?? null,
        empNo: p.empNo || emp?.emp_no || '(自动)',
        name: p.name,
        // 按工号改人时 CSV 里通常不写部门，展示库里这个人现在的部门，别显示成"—"让人以为要失业了
        deptName: p.deptName || emp?.dept_name || '',
        changes,
        ignored,
        matchedAt: emp?.updated_at ?? null,
        errors,
      };
    });
    const summary = {
      create: rows.filter((r) => r.action === 'create').length,
      update: rows.filter((r) => r.action === 'update').length,
      noop: rows.filter((r) => r.action === 'noop').length,
      error: rows.filter((r) => r.action === 'error').length,
      total: rows.length,
    };
    return { rows, summary, fields: Array.from(allowed) };
  }

  /** 白名单：不传=全部可改；传了就只允许这些字段，其余列即使表里有值也不写 */
  private allowedFields(fields?: string[] | null): Set<string> {
    const all = ['deptName', 'position', 'level', 'status', 'hireDate', 'leaveDate', 'edu', 'salaryBand', 'perf', 'gender', 'birthYear'];
    // 不传（null/undefined）= 全部可改；传了空数组 = 一列都不改（界面明确取消全部勾选时，不能偷偷全量写）
    if (!Array.isArray(fields)) return new Set(all);
    return new Set(all.filter((f) => fields.includes(f)));
  }

  /* ============================ 应用 ============================ */

  apply(
    raw: Array<Record<string, unknown>>,
    fileName: string,
    actor: string,
    ip: string,
    mode: EmpImportMode = 'upsert',
    opts: { fields?: string[] | null; seen?: Record<string, string> | null; force?: boolean; draftId?: string } = {},
  ): {
    batchId: string;
    summary: { create: number; update: number; noop: number; error: number; total: number };
  } {
    this.ensure();
    // §37：先核验"你导入的是不是刚试算的那份内容"，再谈写不写
    if (opts.draftId) this.drafts.verify(opts.draftId, 'employee', raw);
    const allowed = this.allowedFields(opts.fields);
    const preview = this.preview(raw, mode, opts.fields);
    if (!preview.rows.length) throw new BadRequestException('没有可导入的行');
    if (preview.summary.error) {
      throw new BadRequestException(`还有 ${preview.summary.error} 行校验不通过，先把错误改完再导入（试算里能看到具体行号）`);
    }
    if (!preview.summary.create && !preview.summary.update) {
      throw new BadRequestException('这批数据没有产生任何变化（全部与库里一致），不需要导入');
    }

    // 冲突：试算时记下每个人的 updated_at，导入前再核一遍。中间有人改过就停下来问，
    // 因为"客户表里的旧值盖掉后台刚改的值"是这类功能最典型的翻车方式（force 用于用户确认后强制覆盖）
    if (!opts.force) {
      const seen = opts.seen ?? {};
      const stale = preview.rows.filter((r) => {
        if (r.action !== 'update') return false;
        const at = seen[r.empId ?? ''];
        return at !== undefined && at !== r.matchedAt;
      });
      if (stale.length) {
        const names = stale.slice(0, 5).map((r) => `${r.name}(${r.empNo})`).join('、');
        throw new ConflictException(
          `有 ${stale.length} 人在你试算之后被改过：${names}${stale.length > 5 ? ' 等' : ''}。` +
          '继续导入会覆盖这些修改，请重新试算，或确认后强制覆盖。',
        );
      }
    }

    const batchId = `EI${Date.now().toString(36).toUpperCase()}${randomUUID().slice(0, 4).toUpperCase()}`;
    const parsed = this.parse(raw, true);
    let created = 0; let updated = 0;
    this.db.exec('BEGIN');
    try {
      this.db.run(
        `INSERT INTO hr_emp_import_batch (id, tenant_id, file_name, total, created, updated, skipped, status, created_by, created_at, draft_id)
         VALUES (?,?,?,?,?,?,?, 'applied', ?, datetime('now','+8 hours'), ?)`,
        batchId, TENANT, fileName || 'manual', parsed.length, 0, 0, preview.summary.noop, actor,
        opts.draftId ?? null,
      );
      parsed.forEach((p, idx) => {
        const pv = preview.rows[idx];
        if (pv.action === 'error' || pv.action === 'noop') return;
        if (pv.action === 'create') {
          const id = `emp-${randomUUID().slice(0, 8)}`;
          const empNo = p.empNo || this.nextEmpNo();
          const status = p.status;
          const hireDate = p.hireDate || todayStr();
          const after = {
            empNo, name: p.name, deptId: p.deptId, position: p.position, level: p.level, status,
            hireDate, leaveDate: p.leaveDate || (status === 'resigned' ? todayStr() : ''),
            edu: p.edu, salaryBand: p.salaryBand, perf: p.perf, gender: p.gender, birthYear: p.birthYear,
          };
          this.db.run(
            `INSERT INTO hr_employee (id, tenant_id, emp_no, name, dept_id, position, level, status, hire_date, leave_date,
                                      gender, birth_year, edu, salary_band, perf, risk, risk_reason)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now','+8 hours'))`,
            id, TENANT, empNo, p.name, p.deptId,
            // 新建时白名单同样要生效：没勾的列即使表里有值也用默认，不能悄悄写进去
            allowed.has('position') ? p.position : '',
            allowed.has('level') ? p.level : 'P5',
            allowed.has('status') ? status : 'active',
            allowed.has('hireDate') ? hireDate : todayStr(),
            (allowed.has('status') ? status : 'active') === 'resigned' ? (p.leaveDate || todayStr()) : null,
            allowed.has('gender') ? p.gender : '',
            allowed.has('birthYear') ? p.birthYear : null,
            allowed.has('edu') ? p.edu : '本科',
            allowed.has('salaryBand') ? p.salaryBand : 4,
            allowed.has('perf') ? p.perf : 'B', 10,
            (allowed.has('status') ? status : 'active') === 'resigned' ? '导入登记离职' : '',
          );
          this.db.run(
            `INSERT INTO hr_emp_import_row (id, batch_id, line_no, emp_id, emp_no, name, dept_name, action, before_json, after_json, status)
             VALUES (?,?,?,?,?,?,?, 'create', NULL, ?, 'applied')`,
            `er-${randomUUID().slice(0, 8)}`, batchId, p.line, id, empNo, p.name, p.deptName,
            JSON.stringify({ ...after, id }),
          );
          created += 1;
          return;
        }
        // update：只写 changes 里出现过的字段
        const emp = this.db.get<EmpRow>(
          `SELECT id, emp_no, name, dept_id, status, hire_date, leave_date, position, level, gender, birth_year, edu,
                  salary_band, perf, (SELECT name FROM hr_department d WHERE d.id = hr_employee.dept_id) AS dept_name
             FROM hr_employee WHERE id = ?`, pv.empId,
        );
        if (!emp) return;
        const before = {
          empNo: emp.emp_no, name: emp.name, deptId: emp.dept_id, position: emp.position, level: emp.level,
          status: emp.status, hireDate: emp.hire_date, leaveDate: emp.leave_date, edu: emp.edu,
          salaryBand: emp.salary_band, perf: emp.perf, gender: emp.gender, birthYear: emp.birth_year,
        };
        const sets: string[] = [];
        const params: unknown[] = [];
        const map: Record<string, string> = {
          dept_id: 'dept_id', position: 'position', level: 'level', status: 'status', hire_date: 'hire_date',
          leave_date: 'leave_date', edu: 'edu', salary_band: 'salary_band', perf: 'perf',
          gender: 'gender', birth_year: 'birth_year',
        };
        for (const c of pv.changes) {
          const col = map[c.field];
          if (!col) continue;
          sets.push(`${col} = ?`);
          params.push(c.field === 'leave_date' ? (c.after || null) : c.after);
        }
        if (p.status === 'resigned' && !emp.leave_date && !pv.changes.some((c) => c.field === 'leave_date')) {
          sets.push('leave_date = ?');
          params.push(todayStr());
        }
        if (!sets.length) return;
        sets.push("updated_at = datetime('now','+8 hours')");
        this.db.run(`UPDATE hr_employee SET ${sets.join(', ')} WHERE id = ?`, ...params, emp.id);
        const afterRow = this.db.get<EmpRow>(
          `SELECT id, emp_no, name, dept_id, status, hire_date, leave_date, position, level, gender, birth_year, edu,
                  salary_band, perf FROM hr_employee WHERE id = ?`, emp.id,
        );
        const after = {
          empNo: afterRow?.emp_no, name: afterRow?.name, deptId: afterRow?.dept_id, position: afterRow?.position,
          level: afterRow?.level, status: afterRow?.status, hireDate: afterRow?.hire_date,
          leaveDate: afterRow?.leave_date, edu: afterRow?.edu, salaryBand: afterRow?.salary_band,
          perf: afterRow?.perf, gender: afterRow?.gender, birthYear: afterRow?.birth_year,
        };
        this.db.run(
          `INSERT INTO hr_emp_import_row (id, batch_id, line_no, emp_id, emp_no, name, dept_name, action, before_json, after_json, status)
           VALUES (?,?,?,?,?,?,?, 'update', ?, ?, 'applied')`,
          `er-${randomUUID().slice(0, 8)}`, batchId, p.line, emp.id, emp.emp_no, p.name, p.deptName || emp.dept_name,
          JSON.stringify(before), JSON.stringify(after),
        );
        updated += 1;
      });
      this.db.run('UPDATE hr_emp_import_batch SET created = ?, updated = ? WHERE id = ?', created, updated, batchId);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw new BadRequestException(`导入失败，整批已回滚：${(e as Error).message}`);
    }

    try { this.snap.refreshToday(true); } catch { console.warn('[hr] 员工导入后刷新今日快照失败'); }
    this.admin.audit(actor, 'hr.employee.import', 'hr_emp_import_batch', batchId,
      { file: fileName || 'manual', total: parsed.length, created, updated, noop: preview.summary.noop }, 'ok', ip);
    return { batchId, summary: { ...preview.summary, create: created, update: updated } };
  }

  /* ============================ 批次与回退 ============================ */

  listBatches(limit = 20): Array<Record<string, unknown>> {
    this.ensure();
    const batches = this.db.all<any>(
      `SELECT * FROM hr_emp_import_batch WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?`, TENANT, limit,
    );
    return batches.map((b) => {
      const rows = this.db.all<any>('SELECT * FROM hr_emp_import_row WHERE batch_id = ? ORDER BY line_no', b.id);
      return {
        id: b.id,
        fileName: b.file_name,
        total: b.total,
        created: b.created,
        updated: b.updated,
        skipped: b.skipped,
        status: b.status,
        createdBy: b.created_by,
        createdAt: b.created_at,
        rejectable: b.status === 'applied',
        // 这一批是照哪次试算导的：试算了多少次、最后一版勾了哪几列、试算时报了几行错
        draft: b.draft_id
          ? (() => {
            const d = this.drafts.byId(b.draft_id);
            if (!d) return null;
            return {
              id: d.id, hits: d.hits, fields: d.fields ? String(d.fields).split(',') : [],
              rows: d.rows, error: d.error_n, previewedAt: d.updated_at, previewedBy: d.created_by,
            };
          })()
          : null,
        rows: rows.map((r) => ({
          line: r.line_no, action: r.action, empNo: r.emp_no, name: r.name,
          // 老批次存的是 CSV 里的空部门，列表按当前员工补齐，别让记录看起来"不知道改的是谁"
          deptName: r.dept_name || (r.emp_id
            ? this.db.get<{ name: string }>(
              'SELECT (SELECT name FROM hr_department d WHERE d.id = e.dept_id) AS name FROM hr_employee e WHERE e.id = ?',
              r.emp_id,
            )?.name ?? ''
            : ''),
          status: r.status,
          note: r.note ?? '',
        })),
      };
    });
  }

  /**
   * 回退整批。勾选行级回退对员工导入价值不大（一行就是一个人，客户要么全撤要么认了），
   * 所以只做整批，但每行都校验"之后有没有人改过"。
   */
  revert(batchId: string, actor: string, ip: string) {
    this.ensure();
    const batch = this.db.get<any>('SELECT * FROM hr_emp_import_batch WHERE id = ? AND tenant_id = ?', batchId, TENANT);
    if (!batch) throw new BadRequestException(`导入批次不存在：${batchId}`);
    if (batch.status !== 'applied') throw new BadRequestException('这一批已经回退过了');
    const rows = this.db.all<any>(
      `SELECT * FROM hr_emp_import_row WHERE batch_id = ? AND status = 'applied' ORDER BY line_no`, batchId,
    );
    let deleted = 0; let restored = 0;
    const skipped: Array<{ line: number; name: string; reason: string }> = [];

    this.db.exec('BEGIN');
    try {
      for (const r of rows) {
        const before = r.before_json ? JSON.parse(r.before_json) : null;
        const after = r.after_json ? JSON.parse(r.after_json) : null;
        if (r.action === 'create') {
          const cur = this.db.get<EmpRow>(
            `SELECT id, emp_no, name, dept_id, position, level, status, hire_date FROM hr_employee WHERE id = ?`, r.emp_id,
          );
          if (!cur) {
            skipped.push({ line: r.line_no, name: r.name, reason: '该员工已被删除' });
          } else if (
            cur.emp_no !== after.empNo || cur.name !== after.name || cur.dept_id !== after.deptId ||
            (cur.position ?? '') !== (after.position ?? '') || (cur.level ?? '') !== (after.level ?? '') ||
            cur.status !== after.status
          ) {
            skipped.push({ line: r.line_no, name: r.name, reason: '导入后有人改过这条记录，回退会覆盖别人的修改' });
          } else {
            this.db.run('DELETE FROM hr_employee WHERE id = ?', r.emp_id);
            deleted += 1;
          }
        } else {
          const cur = this.db.get<any>(
            `SELECT emp_no, name, dept_id, position, level, status, hire_date, leave_date, edu, salary_band, perf
               FROM hr_employee WHERE id = ?`, r.emp_id,
          );
          if (!cur) {
            skipped.push({ line: r.line_no, name: r.name, reason: '该员工已被删除' });
          } else {
            // 库里的列名是 snake_case，快照里是 camelCase：不映射就会拿 cur.emp_no 去比 after.emp_no(undefined)，
            // 结果"更新行永远判定被改过"，回退全跳过（这个 bug 只有真跑一次回退才看得见）
            const SNAP_KEY: Record<string, string> = {
              emp_no: 'empNo', dept_id: 'deptId', hire_date: 'hireDate', leave_date: 'leaveDate', salary_band: 'salaryBand',
            };
            const same = (['emp_no', 'name', 'dept_id', 'position', 'level', 'status', 'hire_date', 'leave_date', 'edu', 'salary_band', 'perf'] as const)
              .every((k) => String(cur[k] ?? '') === String(after?.[SNAP_KEY[k] ?? k] ?? ''));
            if (!same) {
              skipped.push({ line: r.line_no, name: r.name, reason: '导入后有人改过这条记录，回退会覆盖别人的修改' });
            } else if (!before) {
              skipped.push({ line: r.line_no, name: r.name, reason: '缺少导入前快照，无法还原' });
            } else {
              this.db.run(
                `UPDATE hr_employee SET emp_no = ?, name = ?, dept_id = ?, position = ?, level = ?, status = ?,
                        hire_date = ?, leave_date = ?, edu = ?, salary_band = ?, perf = ? WHERE id = ?`,
                before.empNo, before.name, before.deptId, before.position ?? '', before.level ?? '', before.status,
                before.hireDate, before.leaveDate || null, before.edu ?? '', before.salaryBand ?? 4, before.perf ?? 'B',
                r.emp_id,
              );
              restored += 1;
            }
          }
        }
      }
      for (const r of rows) {
        const bad = skipped.find((s) => s.line === r.line_no);
        this.db.run('UPDATE hr_emp_import_row SET status = ?, note = ? WHERE id = ?',
          bad ? 'skipped' : 'reverted', bad?.reason ?? '', r.id);
      }
      const remaining = Number(this.db.get<{ c: number }>(
        `SELECT COUNT(*) AS c FROM hr_emp_import_row WHERE batch_id = ? AND status = 'applied'`, batchId,
      )?.c ?? 0);
      this.db.run('UPDATE hr_emp_import_batch SET status = ? WHERE id = ?',
        remaining ? 'partial' : 'reverted', batchId);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw new BadRequestException(`回退失败，整批已回滚：${(e as Error).message}`);
    }

    try { this.snap.refreshToday(true); } catch { console.warn('[hr] 员工回退后刷新今日快照失败'); }
    this.admin.audit(actor, 'hr.employee.import.revert', 'hr_emp_import_batch', batchId,
      { deleted, restored, skipped: skipped.length }, 'ok', ip);
    return { ok: true, deleted, restored, skipped };
  }
}
