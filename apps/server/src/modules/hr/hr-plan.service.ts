import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';

/**
 * 智慧 HR · 编制版本
 *
 * §21 建了日快照，但编制那一列当时只能取"当前值"（plan_src='current'）。
 * 这是把口径搞错了：拿今天的 268 去算三个月前的缺口，等于假设这三个月没人改过编制。
 * 客户真改过编制、还恰好在那张快照表上看过一眼，就会发现历史数字对不上。
 *
 * 这一版把编制变成"带生效日的版本序列"：
 *  - 每个部门一条基线版本（2025-12-01），之后每次调整追加一条，不改历史
 *  - 读某天的编制 = 该部门在该日之前（含）最后一条版本
 *  - 一条版本都没有的部门，回退到 hr_department.headcount_plan，并把 plan_src 标成 'current'
 *
 * 谁写版本：
 *  - 后台改部门编制（hr-admin.updateDepartment）→ 自动记一条，operator 是当前登录人
 *  - 后台"编制变更史"里手工补录 → 允许指定生效日，用于导入客户历史
 */

const TENANT = 'local-bjgd';

const DDL = `
CREATE TABLE IF NOT EXISTS hr_plan_version (
  tenant_id TEXT NOT NULL,
  dept_id TEXT NOT NULL,
  effective_day TEXT NOT NULL,
  plan INTEGER NOT NULL,
  note TEXT,
  operator TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, dept_id, effective_day)
);
CREATE INDEX IF NOT EXISTS idx_hr_plan_dept ON hr_plan_version(dept_id, effective_day);

-- 导入批次：一次导入是一件事，不是几百件小事。要能整批退回去，就得先把它记成一件事。
CREATE TABLE IF NOT EXISTS hr_plan_import_batch (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  file_name TEXT,
  operator TEXT,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'applied',   -- applied | partial | reverted
  revert_at TEXT,
  revert_by TEXT,
  row_total INTEGER NOT NULL DEFAULT 0,
  row_insert INTEGER NOT NULL DEFAULT 0,
  row_update INTEGER NOT NULL DEFAULT 0,
  row_reverted INTEGER NOT NULL DEFAULT 0,  -- 已回退的行数（按行回退时不会一次退完）
  retry_of TEXT,                            -- 这一批是"改完表重导"时，指向被退掉的那一批
  min_day TEXT,
  max_day TEXT,
  skipped TEXT,                             -- 回退时被后续修改覆盖、因而没动的行（JSON 数组）
  draft_id TEXT                             -- 这一批照哪次试算导的（§37）
);
CREATE INDEX IF NOT EXISTS idx_hr_plan_batch_time ON hr_plan_import_batch(tenant_id, created_at);

-- 批次明细带 before 值：回退不是"重导旧数"，是"把这次写过的位置按原样放回去"
CREATE TABLE IF NOT EXISTS hr_plan_import_item (
  batch_id TEXT NOT NULL,
  dept_id TEXT NOT NULL,
  dept_name TEXT,
  effective_day TEXT NOT NULL,
  action TEXT NOT NULL,                     -- insert | update
  old_plan INTEGER,                         -- NULL = 导入前该日没有版本（回退就删掉）
  old_note TEXT,
  new_plan INTEGER,
  new_note TEXT,
  reverted_at TEXT,                         -- 这一行退过没有：整批回退是一次性全标，按行回退只标选中的
  reverted_by TEXT,
  PRIMARY KEY (batch_id, dept_id, effective_day)
);
`;

/**
 * 演示用的历史编制调整。真客户的历史由"补录"导入，这里只是让版本机制在样例库里跑得起来：
 * 三个部门在过去两个月各扩过一次编，于是"上个月的缺口"和"今天的缺口"不能再用同一个分母。
 * 基线 = 当前编制 - 这些增量之和，保证最后一条版本一定等于当前 hr_department.headcount_plan。
 */
const SEED_VERSIONS: Array<{ deptId: string; effectiveDay: string; delta: number; note: string }> = [
  { deptId: 'd-rd', effectiveDay: '2026-11-01', delta: 2, note: '研发中心扩编（两条产品线立项）' },
  { deptId: 'd-it', effectiveDay: '2026-10-15', delta: 2, note: '信息技术部扩编（自建运维值班）' },
  { deptId: 'd-fin', effectiveDay: '2026-12-01', delta: 2, note: '财务部扩编（共享中心分账）' },
];

export interface PlanVersionRow {
  deptId: string;
  deptName: string;
  effectiveDay: string;
  plan: number;
  note: string;
  operator: string;
  createdAt: string;
}

export interface PlanOnDay {
  plan: number;
  src: 'version' | 'current';
}

/** 批量导入的一行（来自 CSV / Excel，行号用于把错误指回文件） */
export interface PlanImportRow {
  line: number;
  dept: string;
  effectiveDay: string;
  plan: number | string;
  note?: string;
}

export type PlanImportAction = 'insert' | 'update' | 'same' | 'duplicate' | 'error';

export interface PlanImportItem {
  line: number;
  dept: string;
  deptId?: string;
  deptName?: string;
  effectiveDay: string;
  plan?: number;
  note: string;
  action: PlanImportAction;
  message?: string;
  /**
   * 差异对照：该部门在"这一天的编制"原本是多少。
   * 客户经理看一行 `10 → 8` 就知道这条会改什么，只看"覆盖 1 行"等于没告诉他要改什么。
   */
  oldPlan?: number | null;
  oldNote?: string;
  /** oldPlan 的出处：exact=当天已有一条版本；before=取的是更早的那条；none=这天之前没有任何版本 */
  oldSrc?: 'exact' | 'before' | 'none';
}

export type PlanImportBatchStatus = 'applied' | 'partial' | 'reverted';

export interface PlanImportBatchRow {
  id: string;
  fileName: string;
  operator: string;
  createdAt: string;
  status: PlanImportBatchStatus;
  total: number;
  /** 明细表里真正落库的行数（0 = 这次重试与库内一致，仅留痕） */
  written: number;
  insert: number;
  update: number;
  /** 已回退的行数：按行回退时一批可能只退了一部分 */
  reverted: number;
  minDay: string | null;
  maxDay: string | null;
  revertAt: string | null;
  revertBy: string | null;
  /** 这一批是"退回—改表—再导"的重试，指向上一次被退掉的批次 */
  retryOf: string | null;
  /** 反过来：这一批后来被哪一批重试过。不给这个，"重试"只是单向箭头，看历史仍是一地碎片 */
  retriedBy: string | null;
  skipped: string[];
  /** 明细（列表接口只带前 40 条，够前端预览"这批动了谁"） */
  items: Array<{
    deptId: string; deptName: string; effectiveDay: string; action: string;
    oldPlan: number | null; newPlan: number | null; reverted: boolean;
  }>;
}

export interface PlanImportRevertResult {
  ok: boolean;
  batchId: string;
  /** all=整批退回；selected=只退勾选的行 */
  mode: 'all' | 'selected';
  deleted: number;
  restored: number;
  skipped: string[];
  minDay: string | null;
  status: PlanImportBatchStatus;
  /** 退完之后这一批还剩几行仍生效 */
  remaining: number;
}

/** 按行回退的选中项：批次明细的主键是 (部门, 生效日) */
export interface PlanImportPick {
  deptId: string;
  effectiveDay: string;
}

export interface PlanImportPreview {
  items: PlanImportItem[];
  summary: {
    total: number;
    insert: number;
    update: number;
    same: number;
    duplicate: number;
    error: number;
    minDay: string | null;
    maxDay: string | null;
  };
}

@Injectable()
export class HrPlanService {
  private readonly logger = new Logger(HrPlanService.name);
  private ready = false;

  constructor(private readonly db: DatabaseService) {}

  private today(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** 惰性初始化：同 HrSnapshotService，不能放 onModuleInit——那时部门表可能还是空的 */
  ensure(): void {
    if (this.ready) return;
    this.db.exec(DDL);
    this.ensureColumns();
    const row = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM hr_plan_version WHERE tenant_id = ?', TENANT);
    if (!row || Number(row.c) === 0) this.seedBaseline();
    this.ready = true;
  }

  /**
   * 老库补列：DDL 里的 CREATE TABLE IF NOT EXISTS 只对新库生效，
   * 客户已经装好的库不会因为加了一列就重建表——不加这一步，升级后按行回退会直接报 no such column。
   */
  private ensureColumns(): void {
    const cols: Array<[string, string, string]> = [
      ['hr_plan_import_batch', 'row_reverted', 'INTEGER NOT NULL DEFAULT 0'],
      ['hr_plan_import_batch', 'retry_of', 'TEXT'],
      ['hr_plan_import_batch', 'draft_id', 'TEXT'],
      ['hr_plan_import_item', 'reverted_at', 'TEXT'],
      ['hr_plan_import_item', 'reverted_by', 'TEXT'],
    ];
    const added: string[] = [];
    for (const [table, column, ddl] of cols) {
      const exist = this.db.all<{ name: string }>(`PRAGMA table_info(${table})`);
      if (exist.some((c) => c.name === column)) continue;
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
      added.push(`${table}.${column}`);
    }
    if (added.length) this.logger.log(`编制导入表列迁移：${added.join(', ')}`);
    // 幂等：只处理"状态已退、但行上没有回退标记"的批次，正常批次不会命中
    this.backfillRevertedItems();
  }

  /**
   * 老批次补痕：加 reverted_at 之前退过的批次，行上没有回退标记、批次上也没有 row_reverted。
   * 不回填的话，这些批次在页面上会显示成"已回退 · 已回退 0 行"，还会被再次当成可退的行。
   */
  private backfillRevertedItems(): void {
    const rows = this.db.all<{ id: string; revert_at: string | null; revert_by: string | null }>(
      `SELECT id, revert_at, revert_by FROM hr_plan_import_batch
        WHERE tenant_id = ? AND status IN ('reverted', 'partial') AND row_reverted = 0`,
      TENANT,
    );
    if (!rows.length) return;
    const ts = new Date().toISOString();
    for (const r of rows) {
      this.db.run(
        'UPDATE hr_plan_import_item SET reverted_at = ?, reverted_by = ? WHERE batch_id = ? AND reverted_at IS NULL',
        r.revert_at ?? ts, r.revert_by ?? 'system', r.id,
      );
      const c = Number(this.db.get<{ c: number }>(
        'SELECT COUNT(*) AS c FROM hr_plan_import_item WHERE batch_id = ?', r.id,
      )?.c ?? 0);
      this.db.run('UPDATE hr_plan_import_batch SET row_reverted = ? WHERE id = ?', c, r.id);
    }
    this.logger.log(`编制导入批次补痕：${rows.length} 个历史批次回填回退标记`);
  }

  /** 基线：每个部门一条 2025-12-01 的版本；样例库里再叠三次历史调整 */
  private seedBaseline(): void {
    const depts = this.db.all<{ id: string; plan: number }>(
      'SELECT id, headcount_plan AS plan FROM hr_department WHERE tenant_id = ?',
      TENANT,
    );
    if (!depts.length) return;
    const delta = new Map<string, number>();
    for (const v of SEED_VERSIONS) delta.set(v.deptId, (delta.get(v.deptId) ?? 0) + v.delta);
    const ts = new Date().toISOString();
    this.db.transaction(() => {
      for (const d of depts) {
        const base = Math.max(0, Number(d.plan) - (delta.get(d.id) ?? 0));
        this.db.run(
          `INSERT OR IGNORE INTO hr_plan_version (tenant_id, dept_id, effective_day, plan, note, operator, created_at)
           VALUES (?, ?, '2025-12-01', ?, '基线（系统初始化）', 'system', ?)`,
          TENANT, d.id, base, ts,
        );
      }
      // 让样例库的三次扩编落在基线和今天之间，且最后一步正好回到当前编制
      const grouped = new Map<string, typeof SEED_VERSIONS>();
      for (const v of SEED_VERSIONS) {
        const list = grouped.get(v.deptId) ?? [];
        list.push(v);
        grouped.set(v.deptId, list);
      }
      for (const [deptId, list] of grouped) {
        const cur = depts.find((d) => d.id === deptId);
        if (!cur) continue;
        const base = Math.max(0, Number(cur.plan) - (delta.get(deptId) ?? 0));
        let acc = base;
        for (const v of list.sort((a, b) => a.effectiveDay.localeCompare(b.effectiveDay))) {
          acc += v.delta;
          this.db.run(
            `INSERT OR IGNORE INTO hr_plan_version (tenant_id, dept_id, effective_day, plan, note, operator, created_at)
             VALUES (?, ?, ?, ?, ?, 'system', ?)`,
            TENANT, deptId, v.effectiveDay, acc, v.note, ts,
          );
        }
      }
    });
    this.logger.log(`hr_plan_version 初始化 ${depts.length} 个部门 + ${SEED_VERSIONS.length} 条历史调整`);
  }

  /**
   * 某天的编制：部门 → { plan, src }
   * 一天 13 个部门各查一次 = 13 条 SQL，回填 90 天就是 1170 条，所以一次把版本表全捞进内存再二分。
   */
  plansOn(day: string): Map<string, PlanOnDay> {
    this.ensure();
    const cur = this.db.all<{ id: string; plan: number }>(
      'SELECT id, headcount_plan AS plan FROM hr_department WHERE tenant_id = ?',
      TENANT,
    );
    const versions = this.db.all<{ dept_id: string; effective_day: string; plan: number }>(
      'SELECT dept_id, effective_day, plan FROM hr_plan_version WHERE tenant_id = ? ORDER BY dept_id, effective_day',
      TENANT,
    );
    const byDept = new Map<string, Array<{ day: string; plan: number }>>();
    for (const v of versions) {
      const list = byDept.get(v.dept_id) ?? [];
      list.push({ day: v.effective_day, plan: Number(v.plan) });
      byDept.set(v.dept_id, list);
    }
    const out = new Map<string, PlanOnDay>();
    for (const d of cur) {
      const list = byDept.get(d.id);
      let hit: number | null = null;
      if (list) {
        for (const v of list) {
          if (v.day <= day) hit = v.plan;
          else break;
        }
      }
      out.set(
        d.id,
        hit == null ? { plan: Number(d.plan), src: 'current' } : { plan: hit, src: 'version' },
      );
    }
    return out;
  }

  /** 追加一条版本；同一天重复提交视为修正（覆盖），并同步部门当前编制 */
  record(input: { deptId: string; plan: number; effectiveDay?: string; note?: string; operator?: string }): PlanVersionRow {
    this.ensure();
    const dept = this.db.get<{ name: string; plan: number }>(
      'SELECT name, headcount_plan AS plan FROM hr_department WHERE id = ? AND tenant_id = ?',
      input.deptId, TENANT,
    );
    if (!dept) throw new Error('部门不存在');
    const day = (input.effectiveDay ?? this.today()).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('生效日期格式应为 YYYY-MM-DD');
    if (day > this.today()) throw new Error('生效日期不能晚于今天（还没到那一天，编制也还没生效）');
    const plan = Math.round(Number(input.plan));
    if (!Number.isFinite(plan) || plan < 0 || plan > 9999) throw new Error('编制人数应在 0~9999 之间');

    const ts = new Date().toISOString();
    this.db.run(
      `INSERT INTO hr_plan_version (tenant_id, dept_id, effective_day, plan, note, operator, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, dept_id, effective_day) DO UPDATE SET
         plan = excluded.plan, note = excluded.note, operator = excluded.operator`,
      TENANT, input.deptId, day, plan, input.note ?? '', input.operator ?? 'system', ts,
    );
    // 未来日期已被上面的校验挡掉，所以"最新一条版本"就是当前编制
    const latest = this.db.get<{ plan: number }>(
      `SELECT plan FROM hr_plan_version WHERE tenant_id = ? AND dept_id = ? AND effective_day <= ?
        ORDER BY effective_day DESC LIMIT 1`,
      TENANT, input.deptId, this.today(),
    );
    if (latest) {
      this.db.run(
        'UPDATE hr_department SET headcount_plan = ? WHERE id = ? AND tenant_id = ?',
        Number(latest.plan), input.deptId, TENANT,
      );
    }
    return {
      deptId: input.deptId,
      deptName: dept.name,
      effectiveDay: day,
      plan,
      note: input.note ?? '',
      operator: input.operator ?? 'system',
      createdAt: ts,
    };
  }

  /* ============================== 批量导入 ============================== */

  /**
   * 客户上线第一件事就是把历史编制表导进来。
   * 这里把"校验"和"写入"分开：preview 是纯函数式的试算（不写库），导入前前端先跑一遍，
   * 用户能看到哪一行错、哪一行会覆盖旧值，确认后再写——避免导错一次要手工回滚几十行。
   */
  private normDeptKey(s: string): string {
    return String(s ?? '').replace(/[\s\u3000]/g, '').replace(/[（(]/g, '(').replace(/[）)]/g, ')');
  }

  /** 部门解析：先按 id，再按名称；全角空格/括号先归一，客户给的 Excel 常常带看不见的空格 */
  private resolveDept(key: string): { id: string; name: string } | null {
    const raw = String(key ?? '').trim();
    if (!raw) return null;
    const byId = this.db.get<{ id: string; name: string }>(
      'SELECT id, name FROM hr_department WHERE tenant_id = ? AND id = ?', TENANT, raw,
    );
    if (byId) return byId;
    const target = this.normDeptKey(raw);
    const all = this.db.all<{ id: string; name: string }>(
      'SELECT id, name FROM hr_department WHERE tenant_id = ?', TENANT,
    );
    return all.find((d) => this.normDeptKey(d.name) === target) ?? null;
  }

  private validateDay(day: string): string | null {
    const d = String(day ?? '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '生效日期格式应为 YYYY-MM-DD';
    // 允许 2026/1/5 这种手填格式：转成标准的
    if (Number.isNaN(new Date(`${d}T00:00:00`).getTime())) return `生效日期不存在：${d}`;
    if (d > this.today()) return '生效日期不能晚于今天';
    return null;
  }

  /** 宽松日期：2026/1/5、2026.1.5、20260105 都认，统一成 YYYY-MM-DD */
  private normalizeDay(day: string): string {
    const s = String(day ?? '').trim();
    const plain = s.replace(/[年./]/g, '-').replace(/[月]/g, '-').replace(/日/g, '');
    const m = plain.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
    if (/^\d{8}$/.test(plain)) return `${plain.slice(0, 4)}-${plain.slice(4, 6)}-${plain.slice(6, 8)}`;
    return s.slice(0, 10);
  }

  previewImport(rows: PlanImportRow[]): PlanImportPreview {
    this.ensure();
    const versions = this.db.all<{ dept_id: string; effective_day: string; plan: number; note: string }>(
      'SELECT dept_id, effective_day, plan, note FROM hr_plan_version WHERE tenant_id = ? ORDER BY dept_id, effective_day',
      TENANT,
    );
    const existing = new Map(versions.map((v) => [`${v.dept_id}@${v.effective_day}`, { plan: Number(v.plan), note: v.note ?? '' }]));
    // 按部门归集，一次扫完内存里做"某天生效哪一版"，不要每行一条 SQL（几百行就是几百条）
    const byDept = new Map<string, Array<{ day: string; plan: number; note: string }>>();
    for (const v of versions) {
      const list = byDept.get(v.dept_id) ?? [];
      list.push({ day: v.effective_day, plan: Number(v.plan), note: v.note ?? '' });
      byDept.set(v.dept_id, list);
    }
    const inEffect = (deptId: string, day: string) => {
      const list = byDept.get(deptId);
      if (!list) return null;
      let hit: { day: string; plan: number; note: string } | null = null;
      for (const v of list) { if (v.day <= day) hit = v; else break; }
      return hit;
    };

    const items: PlanImportItem[] = [];
    const seen = new Map<string, number>(); // key → items 下标，用于"同批次重复按最后一行"
    for (const r of rows) {
      const line = Number(r.line) || items.length + 2;
      const dept = this.resolveDept(r.dept);
      const day = this.normalizeDay(String(r.effectiveDay ?? ''));
      const note = String(r.note ?? '').trim().slice(0, 80);
      const rawPlan = String(r.plan ?? '').trim();
      const plan = Math.round(Number(rawPlan));

      const item: PlanImportItem = {
        line, dept: String(r.dept ?? '').trim(), effectiveDay: day, note, action: 'insert',
        ...(dept ? { deptId: dept.id, deptName: dept.name } : {}),
        ...(Number.isFinite(plan) ? { plan } : {}),
      };

      if (!dept) item.action = 'error', item.message = `部门不存在：${item.dept || '(空)'}`;
      else if (!rawPlan) item.action = 'error', item.message = '编制人数为空';
      else if (!Number.isFinite(plan) || plan < 0 || plan > 9999) item.action = 'error', item.message = '编制人数应为 0~9999 的整数';
      else {
        const bad = this.validateDay(day);
        if (bad) item.action = 'error', item.message = bad;
      }

      if (item.action !== 'error') {
        const key = `${item.deptId}@${item.effectiveDay}`;
        const prev = seen.get(key);
        if (prev !== undefined) {
          // 同部门同生效日出现两次：前一条作废，后一条为准（客户表里常有一行手改过的重复行）
          items[prev].action = 'duplicate';
          items[prev].message = `同批次重复：以第 ${line} 行为准`;
        }
        seen.set(key, items.length);
        const old = existing.get(key);
        if (old) {
          item.oldPlan = old.plan;
          item.oldNote = old.note;
          item.oldSrc = 'exact';
          item.action = old.plan === plan && old.note === note ? 'same' : 'update';
        } else {
          // 这一天没有版本，但"那天生效的编制"仍有个确定值——来自更早的那条版本。
          // 客户看到的"原来 72 → 74"用的就是这个数，而不是今天的 72 或某个空白。
          const eff = inEffect(String(item.deptId), item.effectiveDay);
          item.oldPlan = eff ? eff.plan : null;
          item.oldNote = eff?.note ?? '';
          item.oldSrc = eff ? 'before' : 'none';
        }
      }
      items.push(item);
    }

    const days = items.filter((i) => i.action !== 'error').map((i) => i.effectiveDay).sort();
    return {
      items,
      summary: {
        total: items.length,
        insert: items.filter((i) => i.action === 'insert').length,
        update: items.filter((i) => i.action === 'update').length,
        same: items.filter((i) => i.action === 'same').length,
        duplicate: items.filter((i) => i.action === 'duplicate').length,
        error: items.filter((i) => i.action === 'error').length,
        minDay: days[0] ?? null,
        maxDay: days[days.length - 1] ?? null,
      },
    };
  }

  /**
   * 真正落库：只写 insert/update，整批一个事务；随后把受影响部门的当前编制同步成最新版本值。
   *
   * 同时落一条"批次"和逐行 before 值：客户导错一次，要能一键整批退回去。
   * 没有 before 值的导入，回退只能靠"再导一遍旧数"——而旧数在客户手里往往已经没有了。
   *
   * retryOf：这条链是"退回 → 改表 → 再导"。客户实际上就是这么干的，
   * 但系统里若不记下父子关系，历史里只剩三个互不相干的批次，事后没人说得清哪次是修正。
   */
  importBatch(
    rows: PlanImportRow[],
    operator: string,
    fileName = '',
    retryOf?: string,
    draftId?: string,
  ): { preview: PlanImportPreview; batchId: string | null } {
    const preview = this.previewImport(rows);
    const writable = preview.items.filter((i) => i.action === 'insert' || i.action === 'update');
    const parent = retryOf ? this.assertRetryable(retryOf) : null;
    // 没有可写的行、也不是重试：不留批次记录，免得历史里堆一串空批次
    // 但"重试"必须留痕——客户说"我重导了"，这一条 0 行记录就是证据（表改对了、确实没差异）
    if (!writable.length && !parent) return { preview, batchId: null };
    const ts = new Date().toISOString();
    const batchId = `IB${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO hr_plan_import_batch
           (id, tenant_id, file_name, operator, created_at, status, row_total, row_insert, row_update, min_day, max_day, retry_of, draft_id)
         VALUES (?, ?, ?, ?, ?, 'applied', ?, ?, ?, ?, ?, ?, ?)`,
        batchId, TENANT, fileName || 'manual', operator, ts,
        preview.summary.total, preview.summary.insert, preview.summary.update,
        preview.summary.minDay, preview.summary.maxDay, parent?.id ?? null, draftId ?? null,
      );
      for (const i of writable) {
        this.db.run(
          `INSERT INTO hr_plan_version (tenant_id, dept_id, effective_day, plan, note, operator, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(tenant_id, dept_id, effective_day) DO UPDATE SET
             plan = excluded.plan, note = excluded.note, operator = excluded.operator`,
          TENANT, i.deptId, i.effectiveDay, i.plan, i.note, operator, ts,
        );
        // 只有 update 才有"原来那一行"；insert 的 old_plan 必须留 NULL，回退时才知道该删而不是该还原
        const hadRow = i.action === 'update';
        this.db.run(
          `INSERT INTO hr_plan_import_item
             (batch_id, dept_id, dept_name, effective_day, action, old_plan, old_note, new_plan, new_note)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          batchId, i.deptId, i.deptName ?? '', i.effectiveDay, i.action,
          hadRow ? i.oldPlan ?? null : null, hadRow ? i.oldNote ?? '' : null,
          i.plan, i.note,
        );
      }
      // 补齐"部门当前编制"：一批导入可能改了某部门最新一条历史版本
      for (const deptId of new Set(writable.map((i) => String(i.deptId)))) {
        this.syncDeptPlan(deptId);
      }
    });
    this.logger.log(`编制批量导入：${writable.length} 行（operator=${operator}，batch=${batchId}）`);
    return { preview, batchId };
  }

  /**
   * 重试的前置条件：被重试的那批必须已经退过。
   * 如果它还全在生效，再导一遍同一张表等于把同一批数据写第二次——
   * 这时真正该做的是先回退，而不是叠一层。
   */
  private assertRetryable(batchId: string): { id: string; status: string } {
    const b = this.db.get<{ id: string; status: string }>(
      'SELECT id, status FROM hr_plan_import_batch WHERE tenant_id = ? AND id = ?', TENANT, batchId,
    );
    if (!b) throw new Error(`要重试的批次不存在：${batchId}`);
    if (String(b.status) === 'applied') {
      throw new Error('该批次仍在生效，先把要改的行回退，再从修正后的表重试');
    }
    return b;
  }

  /** 部门当前编制 = 最新一条 ≤ 今天的版本 */
  private syncDeptPlan(deptId: string): void {
    const latest = this.db.get<{ plan: number }>(
      `SELECT plan FROM hr_plan_version WHERE tenant_id = ? AND dept_id = ? AND effective_day <= ?
        ORDER BY effective_day DESC LIMIT 1`,
      TENANT, deptId, this.today(),
    );
    if (!latest) return; // 一条版本都不剩（回退把基线也删了）→ 保持部门现值不动
    this.db.run(
      'UPDATE hr_department SET headcount_plan = ? WHERE id = ? AND tenant_id = ?',
      Number(latest.plan), deptId, TENANT,
    );
  }

  /* ============================== 导入批次与回退 ============================== */

  listImportBatches(limit = 20): PlanImportBatchRow[] {
    this.ensure();
    const rows = this.db.all<any>(
      `SELECT * FROM hr_plan_import_batch WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ?`,
      TENANT, Math.min(Math.max(limit, 1), 100),
    );
    // 反查"被谁重试过"：一次查询拿全部 retry_of，别在 map 里逐条再查
    const links = this.db.all<{ id: string; retry_of: string }>(
      'SELECT id, retry_of FROM hr_plan_import_batch WHERE tenant_id = ? AND retry_of IS NOT NULL ORDER BY created_at DESC',
      TENANT,
    );
    const retriedBy = new Map<string, string>();
    for (const l of links) if (!retriedBy.has(l.retry_of)) retriedBy.set(l.retry_of, l.id);
    // 真正落库的明细行数：重试时若与库内一致，会有一个 0 行的批次（仅留痕），不能被当成"可回退"
    const written = new Map<string, number>();
    for (const c of this.db.all<{ batch_id: string; c: number }>(
      'SELECT batch_id, COUNT(*) AS c FROM hr_plan_import_item GROUP BY batch_id',
    )) written.set(c.batch_id, Number(c.c));
    return rows.map((r) => ({
      id: r.id,
      fileName: r.file_name ?? '',
      operator: r.operator ?? '',
      createdAt: r.created_at,
      status: (r.status ?? 'applied') as PlanImportBatchStatus,
      total: Number(r.row_total ?? 0),
      written: written.get(r.id) ?? 0,
      insert: Number(r.row_insert ?? 0),
      update: Number(r.row_update ?? 0),
      reverted: Number(r.row_reverted ?? 0),
      minDay: r.min_day ?? null,
      maxDay: r.max_day ?? null,
      revertAt: r.revert_at ?? null,
      revertBy: r.revert_by ?? null,
      retryOf: r.retry_of ?? null,
      draftId: r.draft_id ?? null,
      retriedBy: retriedBy.get(r.id) ?? null,
      skipped: this.parseSkipped(r.skipped),
      items: this.db.all<any>(
        `SELECT dept_id, dept_name, effective_day, action, old_plan, new_plan, reverted_at
           FROM hr_plan_import_item WHERE batch_id = ? ORDER BY effective_day, dept_name LIMIT 40`,
        r.id,
      ).map((it) => ({
        deptId: it.dept_id,
        deptName: it.dept_name ?? '',
        effectiveDay: it.effective_day,
        action: it.action,
        oldPlan: it.old_plan === null ? null : Number(it.old_plan),
        newPlan: it.new_plan === null ? null : Number(it.new_plan),
        reverted: !!it.reverted_at,
      })),
    }));
  }

  private parseSkipped(raw: unknown): string[] {
    if (!raw) return [];
    try {
      const v = JSON.parse(String(raw));
      return Array.isArray(v) ? v.map((x) => String(x)) : [];
    } catch {
      return [];
    }
  }

  /**
   * 回退导入批次：picks 为空 = 整批退，否则只退勾选的行。
   *
   * 两条规矩，决定了它不能是"把库改回去"这么简单：
   *  1. 只退这次写过、且**之后没人再改过**的行。同一 (部门, 生效日) 若已被后续导入/补录覆盖，
   *     说明有人在这之后做过决定，回退不能把别人的修改一起抹掉 → 记为 skipped 并向用户报告。
   *  2. 回退要重算快照。否则版本退了、历史曲线还停在错的口径上，比不回退更糟。
   *
   * 为什么要有"只退几行"：客户那批 30 行里往往只有 5 行错（旧模板多出来的部门、手改过的编制），
   * 整批退会把另外 25 行对的也退掉，再让他重导一遍——风险远大于收益。
   */
  revertImportBatch(
    batchId: string,
    operator: string,
    picks?: PlanImportPick[] | null,
  ): PlanImportRevertResult {
    this.ensure();
    const batch = this.db.get<any>(
      'SELECT * FROM hr_plan_import_batch WHERE tenant_id = ? AND id = ?', TENANT, batchId,
    );
    if (!batch) throw new Error(`导入批次不存在：${batchId}`);
    if (String(batch.status) === 'reverted') throw new Error('该批次已经整批回退过了，不能重复回退');
    const all = this.db.all<any>(
      'SELECT * FROM hr_plan_import_item WHERE batch_id = ? ORDER BY effective_day, dept_name', batchId,
    );
    if (!all.length) throw new Error('该批次没有可回退的明细');

    const mode: 'all' | 'selected' = picks && picks.length ? 'selected' : 'all';
    let items = all;
    if (mode === 'selected') {
      const want = new Set(picks!.map((p) => `${p.deptId}@${p.effectiveDay}`));
      items = all.filter((it) => want.has(`${it.dept_id}@${it.effective_day}`));
      if (!items.length) throw new Error('选中的行不在这个批次里，请重新打开导入记录再试');
      if (items.length !== want.size) throw new Error(`有 ${want.size - items.length} 行已不在批次里（可能被其它操作改过），请刷新后重选`);
    }

    let deleted = 0;
    let restored = 0;
    /** 本次真正退掉的行数：0 意味着这次是空操作（全都跳过了），不该改写批次上的回退时间与跳过清单 */
    let okCount = 0;
    const skipped: string[] = [];
    const days: string[] = [];
    const touchedDepts = new Set<string>();
    const ts = new Date().toISOString();

    this.db.transaction(() => {
      for (const it of items) {
        const label = `${it.dept_name || it.dept_id} ${it.effective_day}`;
        if (it.reverted_at) { skipped.push(`${label}：该行之前已回退过`); continue; }
        const cur = this.db.get<{ plan: number; note: string }>(
          'SELECT plan, note FROM hr_plan_version WHERE tenant_id = ? AND dept_id = ? AND effective_day = ?',
          TENANT, it.dept_id, it.effective_day,
        );
        if (!cur) { skipped.push(`${label}：该版本已被删除`); continue; }
        if (Number(cur.plan) !== Number(it.new_plan) || (cur.note ?? '') !== (it.new_note ?? '')) {
          skipped.push(`${label}：已被后续修改（现为 ${Number(cur.plan)}），未动`);
          continue;
        }
        if (it.old_plan === null || it.old_plan === undefined) {
          this.db.run(
            'DELETE FROM hr_plan_version WHERE tenant_id = ? AND dept_id = ? AND effective_day = ?',
            TENANT, it.dept_id, it.effective_day,
          );
          deleted += 1;
        } else {
          this.db.run(
            'UPDATE hr_plan_version SET plan = ?, note = ?, operator = ?, created_at = ? WHERE tenant_id = ? AND dept_id = ? AND effective_day = ?',
            Number(it.old_plan), it.old_note ?? '', operator, ts,
            TENANT, it.dept_id, it.effective_day,
          );
          restored += 1;
        }
        // 逐行留痕：退过哪几行必须记在行上，否则"部分回退"再点一次整批，会把退过又退一遍
        this.db.run(
          'UPDATE hr_plan_import_item SET reverted_at = ?, reverted_by = ? WHERE batch_id = ? AND dept_id = ? AND effective_day = ?',
          ts, operator, batchId, it.dept_id, it.effective_day,
        );
        okCount += 1;
        days.push(it.effective_day);
        touchedDepts.add(it.dept_id);
      }
      for (const deptId of touchedDepts) this.syncDeptPlan(deptId);

      // 批次状态由"还剩几行没退"决定：全退完=reverted，退了一部分=partial
      const remaining = Number(this.db.get<{ c: number }>(
        'SELECT COUNT(*) AS c FROM hr_plan_import_item WHERE batch_id = ? AND reverted_at IS NULL', batchId,
      )?.c ?? 0);
      const done = all.length - remaining;
      if (okCount > 0) {
        const status: PlanImportBatchStatus = remaining === 0 ? 'reverted' : 'partial';
        this.db.run(
          'UPDATE hr_plan_import_batch SET status = ?, revert_at = ?, revert_by = ?, skipped = ?, row_reverted = ? WHERE id = ?',
          status, ts, operator, JSON.stringify(skipped), done, batchId,
        );
      }
    });

    const after = this.db.get<{ status: string; row_reverted: number }>(
      'SELECT status, row_reverted FROM hr_plan_import_batch WHERE id = ?', batchId,
    );
    const minDay = days.length ? days.slice().sort()[0] : null;
    this.logger.log(
      `编制导入回退（${mode}）：batch=${batchId} 删 ${deleted} 还原 ${restored} 跳过 ${skipped.length} 状态 ${after?.status ?? 'applied'}`,
    );
    return {
      ok: true,
      batchId,
      mode,
      deleted,
      restored,
      skipped,
      minDay,
      status: (after?.status ?? 'applied') as PlanImportBatchStatus,
      remaining: Math.max(0, all.length - Number(after?.row_reverted ?? 0)),
    };
  }

  /** 某部门（或全部）的版本序列，新的在前 */
  list(deptId?: string, limit = 200): PlanVersionRow[] {
    this.ensure();
    const rows = deptId
      ? this.db.all<{ dept_id: string; name: string; effective_day: string; plan: number; note: string; operator: string; created_at: string }>(
        `SELECT v.dept_id, d.name, v.effective_day, v.plan, v.note, v.operator, v.created_at
           FROM hr_plan_version v JOIN hr_department d ON d.id = v.dept_id
          WHERE v.tenant_id = ? AND v.dept_id = ?
          ORDER BY v.effective_day DESC LIMIT ?`,
        TENANT, deptId, limit,
      )
      : this.db.all<{ dept_id: string; name: string; effective_day: string; plan: number; note: string; operator: string; created_at: string }>(
        `SELECT v.dept_id, d.name, v.effective_day, v.plan, v.note, v.operator, v.created_at
           FROM hr_plan_version v JOIN hr_department d ON d.id = v.dept_id
          WHERE v.tenant_id = ?
          ORDER BY v.effective_day DESC, d.sort_no LIMIT ?`,
        TENANT, limit,
      );
    return rows.map((r) => ({
      deptId: r.dept_id,
      deptName: r.name,
      effectiveDay: r.effective_day,
      plan: Number(r.plan),
      note: r.note ?? '',
      operator: r.operator ?? '',
      createdAt: r.created_at,
    }));
  }
}
