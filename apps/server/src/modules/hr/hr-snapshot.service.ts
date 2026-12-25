import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';
import { HrPlanService } from './hr-plan.service';

/**
 * 智慧 HR · 人力日快照
 *
 * 为什么必须有这张表：
 *  - 编制数（hr_department.headcount_plan）是"可覆盖字段"，今天改成 80，昨天的 72 就没了。
 *    客户问一句"上个月缺口是多少"，我们只能答"不知道"——这不是能用"现在是多少"糊过去的。
 *  - 在册 / 入职 / 离职可以从 hire_date、leave_date 回推，但"编制、风险人数、出勤率"
 *    都是当下状态，回推不了。所以：能回推的先回填 90 天，回推不了的从今天开始每天留痕。
 *
 * 口径写死在这里，全站只此一份：
 *  - 某日"在册" = 该日之前入职 且（未离职 或 离职日期晚于该日）
 *  - 某日"入职/离职" = hire_date / leave_date 正好落在该日（日粒度，不是月度累计）
 *  - "编制"取当前值，plan_src='current' 明着标出来，不假装是历史真值
 *  - "风险人数""出勤率"回填时为 NULL（NULL 表示"那天没记"，不是 0）
 */

const TENANT = 'local-bjgd';

/** 全公司汇总行用空串做主键的一部分：SQLite 唯一索引里 NULL 互不相等，用 NULL 会插出重复行 */
const TOTAL = '';

const DDL = `
CREATE TABLE IF NOT EXISTS hr_snapshot (
  tenant_id TEXT NOT NULL,
  day TEXT NOT NULL,
  dept_id TEXT NOT NULL DEFAULT '',
  on_duty INTEGER NOT NULL DEFAULT 0,
  plan INTEGER NOT NULL DEFAULT 0,
  plan_src TEXT NOT NULL DEFAULT 'current',
  gap INTEGER NOT NULL DEFAULT 0,
  achieve REAL NOT NULL DEFAULT 0,
  hires INTEGER NOT NULL DEFAULT 0,
  leaves INTEGER NOT NULL DEFAULT 0,
  risk_high INTEGER,
  risk_mid INTEGER,
  attend_rate REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, day, dept_id)
);
CREATE INDEX IF NOT EXISTS idx_hr_snap_day ON hr_snapshot(day);
`;

interface SnapCalc {
  deptId: string; onDuty: number; plan: number; planSrc: 'version' | 'current'; gap: number; achieve: number;
  hires: number; leaves: number; riskHigh: number | null; riskMid: number | null; attendRate: number | null;
}

export interface SnapshotRow {
  day: string;
  deptId: string;
  onDuty: number;
  plan: number;
  planSrc: string;
  gap: number;
  achieve: number;
  hires: number;
  leaves: number;
  riskHigh: number | null;
  riskMid: number | null;
  attendRate: number | null;
}

interface DbSnapRow {
  day: string; dept_id: string; on_duty: number; plan: number; plan_src: string; gap: number;
  achieve: number; hires: number; leaves: number; risk_high: number | null; risk_mid: number | null;
  attend_rate: number | null;
}

function dayStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() + n);
  return dayStr(d);
}

function todayStr(): string {
  return dayStr(new Date());
}

@Injectable()
export class HrSnapshotService implements OnModuleInit {
  private readonly logger = new Logger(HrSnapshotService.name);
  private ready = false;
  /** 活跃的"当天"缓存：同一天内不重复重算，写操作会显式失效 */
  private lastRefresh: { day: string; at: number } = { day: '', at: 0 };

  /** 回填多长：90 天足够覆盖"这个季度"和"本月 vs 上月"，再长数据没意义也占库 */
  static readonly WINDOW = 90;

  constructor(
    private readonly db: DatabaseService,
    private readonly plan: HrPlanService,
  ) {}

  /**
   * 定时落当日快照：没人打开大屏的日子，历史里也不该留空洞。
   * 只做"今天"这一行，不碰回填（回填必须等员工种子灌完，交给 ensure）。
   */
  onModuleInit(): void {
    const tick = () => {
      try {
        const n = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM hr_employee WHERE tenant_id = ?', TENANT);
        if (!n || Number(n.c) === 0) return; // 种子还没灌，等下一轮
        this.refreshToday(true);
      } catch (e) {
        this.logger.warn(`定时快照失败（不影响业务）：${(e as Error).message}`);
      }
    };
    const timer = setInterval(tick, 10 * 60 * 1000);
    timer.unref?.();
  }

  /* ============================== 初始化 ============================== */

  /** 惰性初始化：不能放 onModuleInit——那时 HrService 的种子可能还没灌完，快照会建在空表上 */
  private ensure(): void {
    if (this.ready) return;
    this.db.exec(DDL);
    const row = this.db.get<{ c: number }>(
      'SELECT COUNT(*) AS c FROM hr_snapshot WHERE tenant_id = ? AND day >= ?',
      TENANT,
      shiftDay(todayStr(), -(HrSnapshotService.WINDOW - 1)),
    );
    if (!row || Number(row.c) < HrSnapshotService.WINDOW) {
      const n = this.backfill();
      this.logger.log(`hr_snapshot 回填 ${n} 天（含部门行）`);
    }
    this.refreshToday();
    this.ready = true;
  }

  /* ============================== 计算口径 ============================== */

  private onDutyOn(day: string): number {
    const r = this.db.get<{ v: number }>(
      `SELECT COUNT(*) AS v FROM hr_employee
        WHERE tenant_id = ?
          AND substr(hire_date,1,10) <= ?
          AND (status <> 'resigned' OR leave_date IS NULL OR substr(leave_date,1,10) > ?)`,
      TENANT,
      day,
      day,
    );
    return Number(r?.v ?? 0);
  }

  private onDutyByDeptOn(day: string): Map<string, number> {
    const rows = this.db.all<{ dept_id: string; v: number }>(
      `SELECT dept_id, COUNT(*) AS v FROM hr_employee
        WHERE tenant_id = ?
          AND substr(hire_date,1,10) <= ?
          AND (status <> 'resigned' OR leave_date IS NULL OR substr(leave_date,1,10) > ?)
        GROUP BY dept_id`,
      TENANT,
      day,
      day,
    );
    return new Map(rows.map((r) => [r.dept_id, Number(r.v)]));
  }

  private byDeptOn(column: 'hire_date' | 'leave_date', day: string): Map<string, number> {
    const rows = this.db.all<{ dept_id: string; v: number }>(
      `SELECT dept_id, COUNT(*) AS v FROM hr_employee
        WHERE tenant_id = ? AND substr(${column},1,10) = ? GROUP BY dept_id`,
      TENANT,
      day,
    );
    return new Map(rows.map((r) => [r.dept_id, Number(r.v)]));
  }

  /** 旧接口保留给"部门当前编制"以外的场景；快照一律走 HrPlanService.plansOn(day) */
  private plans(): Map<string, number> {
    const rows = this.db.all<{ id: string; plan: number }>(
      'SELECT id, headcount_plan AS plan FROM hr_department WHERE tenant_id = ?',
      TENANT,
    );
    return new Map(rows.map((r) => [r.id, Number(r.plan)]));
  }

  private attendRateOn(day: string): number | null {
    const r = this.db.get<{ marked: number; present: number }>(
      `SELECT COUNT(*) AS marked,
              SUM(CASE WHEN status IN ('normal','late','leave') THEN 1 ELSE 0 END) AS present
         FROM hr_attendance WHERE tenant_id = ? AND day = ?`,
      TENANT,
      day,
    );
    const marked = Number(r?.marked ?? 0);
    // 没有打卡记录就是"那天没采集"，不是"全员缺勤"
    if (!marked) return null;
    return Math.round((Number(r?.present ?? 0) / marked) * 1000) / 10;
  }

  /** 建一天的全公司 + 部门行；live=true 时才写风险人数（历史无法回推，宁缺毋假） */
  private build(day: string, live: boolean): SnapCalc[] {
    // 编制取"那一天生效的版本"，不是今天的编制——这是 §22 修掉的口径错误
    const plans = this.plan.plansOn(day);
    const duty = this.onDutyByDeptOn(day);
    const hires = this.byDeptOn('hire_date', day);
    const leaves = this.byDeptOn('leave_date', day);
    const attendRate = this.attendRateOn(day);

    const riskHigh = new Map<string, number>();
    const riskMid = new Map<string, number>();
    if (live) {
      for (const r of this.db.all<{ dept_id: string; v: number }>(
        `SELECT dept_id, COUNT(*) AS v FROM hr_employee
          WHERE tenant_id = ? AND status IN ('active','probation') AND risk >= 70 GROUP BY dept_id`,
        TENANT,
      )) riskHigh.set(r.dept_id, Number(r.v));
      for (const r of this.db.all<{ dept_id: string; v: number }>(
        `SELECT dept_id, COUNT(*) AS v FROM hr_employee
          WHERE tenant_id = ? AND status IN ('active','probation') AND risk >= 45 AND risk < 70 GROUP BY dept_id`,
        TENANT,
      )) riskMid.set(r.dept_id, Number(r.v));
    }

    const out: SnapCalc[] = [];
    let tOn = 0, tPlan = 0, tHire = 0, tLeave = 0, tRH = 0, tRM = 0;
    let allVersioned = true;
    for (const [id, p] of plans) {
      const on = duty.get(id) ?? 0;
      const h = hires.get(id) ?? 0;
      const l = leaves.get(id) ?? 0;
      const rh = live ? riskHigh.get(id) ?? 0 : null;
      const rm = live ? riskMid.get(id) ?? 0 : null;
      if (p.src !== 'version') allVersioned = false;
      tOn += on; tPlan += p.plan; tHire += h; tLeave += l;
      if (rh != null) tRH += rh;
      if (rm != null) tRM += rm;
      out.push({
        deptId: id,
        onDuty: on,
        plan: p.plan,
        planSrc: p.src,
        gap: Math.max(0, p.plan - on),
        achieve: p.plan ? Math.round((on / p.plan) * 1000) / 10 : 0,
        hires: h,
        leaves: l,
        riskHigh: rh,
        riskMid: rm,
        attendRate,
      });
    }
    out.unshift({
      deptId: TOTAL,
      onDuty: tOn,
      plan: tPlan,
      planSrc: allVersioned ? 'version' : 'current',
      gap: Math.max(0, tPlan - tOn),
      achieve: tPlan ? Math.round((tOn / tPlan) * 1000) / 10 : 0,
      hires: tHire,
      leaves: tLeave,
      riskHigh: live ? tRH : null,
      riskMid: live ? tRM : null,
      attendRate,
    });
    return out;
  }

  private write(day: string, live: boolean): void {
    const rows = this.build(day, live);
    const ts = new Date().toISOString();
    this.db.transaction(() => {
      for (const r of rows) {
        this.db.run(
          `INSERT INTO hr_snapshot
             (tenant_id, day, dept_id, on_duty, plan, plan_src, gap, achieve, hires, leaves,
              risk_high, risk_mid, attend_rate, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(tenant_id, day, dept_id) DO UPDATE SET
             on_duty = excluded.on_duty, plan = excluded.plan, plan_src = excluded.plan_src,
             gap = excluded.gap,
             achieve = excluded.achieve, hires = excluded.hires, leaves = excluded.leaves,
             risk_high = COALESCE(excluded.risk_high, hr_snapshot.risk_high),
             risk_mid  = COALESCE(excluded.risk_mid,  hr_snapshot.risk_mid),
             attend_rate = COALESCE(excluded.attend_rate, hr_snapshot.attend_rate),
             updated_at = excluded.updated_at`,
          TENANT, day, r.deptId, r.onDuty, r.plan, r.planSrc, r.gap, r.achieve, r.hires, r.leaves,
          r.riskHigh, r.riskMid, r.attendRate, ts, ts,
        );
      }
    });
  }

  private backfill(): number {
    const today = todayStr();
    for (let i = HrSnapshotService.WINDOW - 1; i >= 0; i -= 1) {
      this.write(shiftDay(today, -i), false);
    }
    return HrSnapshotService.WINDOW;
  }

  /** 当天重算：写操作（改编制 / 加人 / 离职）之后必须调，否则今天的快照是旧的 */
  refreshToday(force = false): void {
    const day = todayStr();
    // 读接口每 15s 轮询一次，不必每次都重算整张表；60s 内复用
    if (!force && this.lastRefresh.day === day && Date.now() - this.lastRefresh.at < 60_000) return;
    this.db.exec(DDL);
    this.write(day, true);
    this.lastRefresh = { day, at: Date.now() };
  }

  /**
   * 从某天起重算到昨天（今天另由 refreshToday 负责），返回重算的天数。
   *
   * 为什么需要：快照行是"按当时口径算出来的"，不是拍照。补录一条生效日在过去的编制版本后，
   * 那之后到昨天的 plan / gap / achieve 全部过期（还停留在旧编制），必须显式重算。
   * 重算只覆盖 plan 相关列，risk/attend 用 COALESCE 保留写过的真实留痕（write(day,false) 传 null）。
   * 上限 400 天，防止误传一个远古日期把库刷穿。
   */
  rebuildFrom(fromDay: string): number {
    const day0 = String(fromDay ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day0)) return 0;
    const today = todayStr();
    if (day0 > today) return 0;
    this.db.exec(DDL);
    let n = 0;
    for (let d = day0; d < today && n < 400; d = shiftDay(d, 1)) {
      this.write(d, false);
      n += 1;
    }
    this.refreshToday(true);
    return n;
  }

  /* ============================== 读 ============================== */

  private map(r: DbSnapRow): SnapshotRow {
    return {
      day: r.day,
      deptId: r.dept_id,
      onDuty: Number(r.on_duty),
      plan: Number(r.plan),
      planSrc: r.plan_src,
      gap: Number(r.gap),
      achieve: Number(r.achieve),
      hires: Number(r.hires),
      leaves: Number(r.leaves),
      riskHigh: r.risk_high == null ? null : Number(r.risk_high),
      riskMid: r.risk_mid == null ? null : Number(r.risk_mid),
      attendRate: r.attend_rate == null ? null : Number(r.attend_rate),
    };
  }

  /** 日区间（含首尾）。deptId 不传即全公司 */
  range(days: number, deptId = TOTAL): SnapshotRow[] {
    this.ensure();
    const d = Math.max(2, Math.min(HrSnapshotService.WINDOW, Math.round(days || 30)));
    const from = shiftDay(todayStr(), -(d - 1));
    return this.db
      .all<DbSnapRow>(
        'SELECT * FROM hr_snapshot WHERE tenant_id = ? AND dept_id = ? AND day >= ? ORDER BY day',
        TENANT,
        deptId,
        from,
      )
      .map((r) => this.map(r));
  }

  /** 某天的全公司行；没有就返回 null（不编数） */
  on(day: string, deptId = TOTAL): SnapshotRow | null {
    this.ensure();
    const r = this.db.get<DbSnapRow>(
      'SELECT * FROM hr_snapshot WHERE tenant_id = ? AND dept_id = ? AND day = ?',
      TENANT,
      deptId,
      day,
    );
    return r ? this.map(r) : null;
  }

  /** 上个月最后一天（"较上月"的比较基准） */
  lastMonthEnd(): string {
    const n = new Date();
    const d = new Date(n.getFullYear(), n.getMonth(), 0);
    return dayStr(d);
  }

  /** 环比：今天 vs 指定基准日，返回带符号的差值 */
  deltaSince(baseDay: string, key: 'onDuty' | 'plan' | 'gap' | 'riskHigh'): number | null {
    const today = this.on(todayStr()) ?? (this.refreshToday(true), this.on(todayStr()));
    const base = this.on(baseDay);
    if (!today || !base) return null;
    const a = today[key];
    const b = base[key];
    if (a == null || b == null) return null;
    return Math.round((a - b) * 10) / 10;
  }

  /** 后台「历史快照」页：区间行 + 期初期末对比 + 变化最大的部门 */
  overview(days: number, deptId = TOTAL) {
    const rows = this.range(days, deptId);
    const first = rows[0] ?? null; // 期初
    const last = rows[rows.length - 1] ?? null;
    const diff = (k: 'onDuty' | 'plan' | 'gap' | 'hires' | 'leaves') =>
      first && last ? Math.round((Number(last[k]) - Number(first[k])) * 10) / 10 : 0;

    // 部门环比：拿区间首尾两天的部门行做差，找出"补人最多 / 流失最多"的部门
    const head = this.deptRows(first?.day ?? todayStr());
    const tail = this.deptRows(last?.day ?? todayStr());
    const depts = head
      .filter((d) => d.deptId)
      .map((d) => {
        const now = tail.find((t) => t.deptId === d.deptId);
        const onDutyNow = now?.onDuty ?? 0;
        return {
          deptId: d.deptId,
          onDutyFrom: d.onDuty,
          onDutyNow,
          delta: onDutyNow - d.onDuty,
          planNow: now?.plan ?? 0,
          gapNow: now?.gap ?? 0,
        };
      })
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

    const deptNames = new Map(
      this.db
        .all<{ id: string; name: string }>('SELECT id, name FROM hr_department WHERE tenant_id = ?', TENANT)
        .map((r) => [r.id, r.name]),
    );

    return {
      range: { days: rows.length, from: rows[0]?.day ?? null, to: last?.day ?? null },
      // 逐日返回 planSrc：编制版本化之后，同一区间里可能前半个月是 version、后半个月是 current
      planSrc: rows.every((r) => r.planSrc === 'version') ? 'version' : rows.some((r) => r.planSrc === 'version') ? 'mixed' : 'current',
      rows: rows.map((r) => ({
        day: r.day,
        onDuty: r.onDuty,
        plan: r.plan,
        planSrc: r.planSrc,
        gap: r.gap,
        achieve: r.achieve,
        hires: r.hires,
        leaves: r.leaves,
        riskHigh: r.riskHigh,
        riskMid: r.riskMid,
        attendRate: r.attendRate,
      })),
      kpi: {
        onDutyNow: last?.onDuty ?? 0,
        onDutyDelta: diff('onDuty'),
        gapNow: last?.gap ?? 0,
        gapDelta: diff('gap'),
        hiresSum: rows.reduce((s, r) => s + r.hires, 0),
        leavesSum: rows.reduce((s, r) => s + r.leaves, 0),
        achieveNow: last?.achieve ?? 0,
      },
      depts: depts.slice(0, 12).map((d) => ({ ...d, deptName: deptNames.get(d.deptId) ?? d.deptId })),
    };
  }

  private deptRows(day: string): SnapshotRow[] {
    this.ensure();
    return this.db
      .all<DbSnapRow>("SELECT * FROM hr_snapshot WHERE tenant_id = ? AND day = ? AND dept_id <> ''", TENANT, day)
      .map((r) => this.map(r));
  }
}
