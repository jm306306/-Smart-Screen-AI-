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
    const row = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM hr_plan_version WHERE tenant_id = ?', TENANT);
    if (!row || Number(row.c) === 0) this.seedBaseline();
    this.ready = true;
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
