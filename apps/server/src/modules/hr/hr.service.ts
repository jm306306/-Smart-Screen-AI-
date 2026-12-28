import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';
import { HrSnapshotService } from './hr-snapshot.service';

/**
 * 智慧 HR · 人力数字化的"可视化外挂"数据层
 *
 * 定位说清楚，免得越做越像 ERP：
 *  - 这边只做 **编制 / 在岗 / 流动 / 考勤 / 招聘 / 培训 / 离职风险** 的聚合与呈现
 *  - 不存个人薪资金额，只存 `salary_band`（1~8 档）。薪资明细属于客户原有 HR 系统，
 *    大屏接口一旦能取到具体数字，就是一次合规事故（谁调的、截屏传出去，公司解释不清）
 *  - 不做薪酬核算、个税社保、合同签署——这些"算钱算税要自证"的活，永远回原系统
 */

const DEPTS: Array<{ id: string; name: string; plan: number; kind: 'fn' | 'biz'; city: string }> = [
  { id: 'd-gm', name: '总经理办公室', plan: 8, kind: 'fn', city: '北京' },
  { id: 'd-hr', name: '人力资源部', plan: 16, kind: 'fn', city: '北京' },
  { id: 'd-fin', name: '财务部', plan: 20, kind: 'fn', city: '北京' },
  { id: 'd-legal', name: '法务合规部', plan: 10, kind: 'fn', city: '北京' },
  { id: 'd-it', name: '信息技术部', plan: 26, kind: 'fn', city: '北京' },
  { id: 'd-buy', name: '采购部', plan: 14, kind: 'fn', city: '北京' },
  { id: 'd-rd', name: '研发中心', plan: 72, kind: 'biz', city: '北京' },
  { id: 'd-pd', name: '产品部', plan: 24, kind: 'biz', city: '北京' },
  { id: 'd-s1', name: '销售一部', plan: 26, kind: 'biz', city: '上海' },
  { id: 'd-s2', name: '销售二部', plan: 20, kind: 'biz', city: '深圳' },
  { id: 'd-cs', name: '客户成功部', plan: 18, kind: 'biz', city: '上海' },
  { id: 'd-del', name: '交付服务部', plan: 14, kind: 'biz', city: '北京' },
];

const SURNAMES = '王李张刘陈杨赵黄周吴徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董潘袁蔡蒋余杜叶程苏魏吕丁任沈姚卢姜'.split('');
const GIVEN = '伟芳娜秀英敏静丽强磊洋艳勇军杰娟涛明超秀霞平刚桂英建国文博宇轩浩然思远雨欣子涵佳怡若曦'.split('');

/** 确定性伪随机：seed 每次灌出来的数据一致，截图与文档里的数字才对得上 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DDL = `
CREATE TABLE IF NOT EXISTS hr_department (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  city TEXT,
  headcount_plan INTEGER NOT NULL DEFAULT 0,
  sort_no INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS hr_employee (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  emp_no TEXT NOT NULL,
  name TEXT NOT NULL,
  dept_id TEXT NOT NULL,
  position TEXT,
  level TEXT,
  status TEXT NOT NULL,
  hire_date TEXT NOT NULL,
  leave_date TEXT,
  gender TEXT,
  birth_year INTEGER,
  edu TEXT,
  salary_band INTEGER,
  perf TEXT,
  risk INTEGER NOT NULL DEFAULT 0,
  risk_reason TEXT,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_hr_emp_dept ON hr_employee(dept_id);
CREATE INDEX IF NOT EXISTS idx_hr_emp_status ON hr_employee(status);
CREATE TABLE IF NOT EXISTS hr_attendance (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  emp_id TEXT NOT NULL,
  day TEXT NOT NULL,
  status TEXT NOT NULL,
  late_min INTEGER NOT NULL DEFAULT 0,
  work_hours REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS hr_job (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  title TEXT NOT NULL,
  dept_id TEXT NOT NULL,
  headcount INTEGER NOT NULL DEFAULT 1,
  opened_day TEXT NOT NULL,
  owner TEXT,
  applied INTEGER NOT NULL DEFAULT 0,
  screened INTEGER NOT NULL DEFAULT 0,
  interviewed INTEGER NOT NULL DEFAULT 0,
  offered INTEGER NOT NULL DEFAULT 0,
  onboarded INTEGER NOT NULL DEFAULT 0,
  days_open INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS hr_training (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  plan_cnt INTEGER NOT NULL DEFAULT 0,
  done_cnt INTEGER NOT NULL DEFAULT 0,
  pass_rate REAL NOT NULL DEFAULT 0,
  start_day TEXT NOT NULL,
  end_day TEXT NOT NULL,
  status TEXT NOT NULL
);
`;

const TENANT = 'local-bjgd';

function dayShift(base: Date, days: number): string {
  // 必须用本地年月日：toISOString 是 UTC，东八区 00:00 会退到前一天，
  // 考勤表里的"今天"就会变成昨天，首页今日出勤率永远 0
  const d = new Date(base.getTime() + days * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

@Injectable()
export class HrService implements OnModuleInit {
  private readonly logger = new Logger(HrService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly snap: HrSnapshotService,
  ) {}

  onModuleInit(): void {
    this.db.exec(DDL);
    this.migrate();
    this.seed();
  }

  /** 老库补列：updated_at 是员工导入的"试算快照 vs 当前值"冲突检测依据 */
  private migrate(): void {
    const cols = this.db.all<{ name: string }>('PRAGMA table_info(hr_employee)');
    if (!cols.some((c) => c.name === 'updated_at')) {
      this.db.exec('ALTER TABLE hr_employee ADD COLUMN updated_at TEXT');
      this.logger.log('hr_employee 补列 updated_at');
    }
  }

  /* ============================ 种子数据 ============================ */

  private seed(): void {
    const row = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM hr_employee');
    if (row && Number(row.c) > 0) return;

    const rnd = mulberry32(20261225);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const used = new Set<string>();
    let empSeq = 0;
    let attSeq = 0;
    let leaveSeq = 0;

    // 一次性事务：3300+ 条考勤逐条 run，不包事务的话 SQLite 每条一个 fsync，起服务要卡十几秒
    this.db.transaction(() => {

    DEPTS.forEach((d, i) =>
      this.db.run(
        'INSERT INTO hr_department (id, tenant_id, name, kind, city, headcount_plan, sort_no) VALUES (?, ?, ?, ?, ?, ?, ?)',
        d.id,
        TENANT,
        d.name,
        d.kind,
        d.city,
        d.plan,
        i,
      ),
    );

    const eduPick = (): string => {
      const r = rnd();
      if (r < 0.04) return '博士';
      if (r < 0.3) return '硕士';
      if (r < 0.92) return '本科';
      return '大专';
    };
    const levelOf = (kind: 'fn' | 'biz', idx: number): string => {
      // 每 18 人出一个主管，每部门首个是负责人；其余按序列定级
      if (idx === 0) return 'M2';
      if (idx % 18 === 0) return 'M1';
      return `P${4 + (idx % 5)}`;
    };
    const perfPick = (): string => {
      const r = rnd();
      if (r < 0.15) return 'A';
      if (r < 0.45) return 'B+';
      if (r < 0.85) return 'B';
      return 'C';
    };

    for (const d of DEPTS) {
      // 缺口 0~6 人，编制越大缺口越可能大，但不允许负数在岗
      const gap = Math.min(6, Math.floor(rnd() * 7));
      const actual = Math.max(2, d.plan - gap);
      for (let k = 0; k < actual; k += 1) {
        empSeq += 1;
        const id = `emp-${String(empSeq).padStart(4, '0')}`;
        // 姓名去重：同姓同名不允许出现，HR 台账里重名会让预警名单看起来像重复数据
        let name = '';
        for (let t = 0; t < 200; t += 1) {
          name = SURNAMES[Math.floor(rnd() * SURNAMES.length)] + GIVEN[Math.floor(rnd() * GIVEN.length)];
          if (!used.has(name)) break;
        }
        used.add(name);

        // 司龄分档：4% 最近 20 天入职（首页"本月入职"才有数）；18% 近 1~6 个月；
        // 其余按 1 年 / 0.6~3 年 / 3~6 年 / 6 年以上。
        // "近 1~6 个月"这档不能省：原来只有 fresh(0~20 天) 和 0.5 年起，
        // 中间 1~6 个月没有取值，结果入职日期只落在当月和半年前，中间 4~5 个月零入职，
        // 趋势曲线就成了"平两个月再跳一格"，客户第一眼就会问是不是假数据。
        const fresh = rnd() < 0.04;
        const tenureRoll = rnd();
        const tenureY = fresh
          ? 0
          : tenureRoll < 0.18
            ? 0.12 + rnd() * 0.4
            : tenureRoll < 0.28
              ? 1
              : tenureRoll < 0.72
                ? 0.6 + rnd() * 2.4
                : tenureRoll < 0.9
                  ? 3 + rnd() * 3
                  : 6 + rnd() * 4;
        const hireOffset = fresh ? -Math.floor(rnd() * 20) : -Math.round(tenureY * 365);
        const probation = fresh || tenureY < 0.25;
        const status = probation ? 'probation' : 'active';
        const perf = perfPick();
        const band = 1 + Math.floor(rnd() * 8);
        // 风险分构成：绩效偏低 + 年限短 + 薪资档位低 + 随机扰动
        // 目标分布：高（70+）约 8~12 人、中（60-69）约 10 人，预警名单才有分析价值
        const riskBase = (perf === 'C' ? 46 : perf === 'B' ? 20 : 8) + (tenureY < 1 ? 20 : 0) + (band <= 2 ? 14 : 0) + Math.floor(rnd() * 20);
        const risk = Math.min(96, riskBase);
        const reason =
          perf === 'C' ? '绩效连续偏低' : tenureY < 1 ? '入职未满一年、融入期' : band <= 2 ? '薪资档位低于同级' : risk >= 70 ? '晋升停滞 2 年以上' : '';

        this.db.run(
          `INSERT INTO hr_employee (id, tenant_id, emp_no, name, dept_id, position, level, status, hire_date, leave_date, gender, birth_year, edu, salary_band, perf, risk, risk_reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id,
          TENANT,
          `${d.id === 'd-rd' ? 'RD' : 'HR'}${String(empSeq).padStart(4, '0')}`,
          name,
          d.id,
          d.kind === 'biz' ? (d.id === 'd-rd' ? '研发工程师' : '业务经理') : '职能专员',
          levelOf(d.kind, k),
          status,
          dayShift(today, hireOffset),
          null,
          rnd() < 0.42 ? 'F' : 'M',
          1982 + Math.floor(rnd() * 21),
          eduPick(),
          band,
          perf,
          risk,
          risk ? reason : '',
        );

        // 近 14 天考勤：只在在职人员上生成；异常率控制在 ~8%
        for (let day = 13; day >= 0; day -= 1) {
          if (rnd() < 0.03) continue; // 当天没打卡（请假未登记/补卡），不进分母
          attSeq += 1;
          const r = rnd();
          const st = r < 0.055 ? 'late' : r < 0.075 ? 'leave' : r < 0.085 ? 'absent' : 'normal';
          const late = st === 'late' ? 5 + Math.floor(rnd() * 40) : 0;
          const hours = st === 'absent' ? 0 : st === 'leave' ? 4 : 8 + Math.round(rnd() * 2 * 10) / 10;
          this.db.run(
            'INSERT INTO hr_attendance (id, tenant_id, emp_id, day, status, late_min, work_hours) VALUES (?, ?, ?, ?, ?, ?, ?)',
            `att-${attSeq}`,
            TENANT,
            id,
            dayShift(today, -day),
            st,
            late,
            hours,
          );
        }
      }
    }

    // 历史离职：过去 12 个月每月 2~5 人，本月 3 人（离职率有分子）
    for (let m = 11; m >= 0; m -= 1) {
      const cnt = m === 0 ? 3 : 2 + Math.floor(rnd() * 4);
      for (let k = 0; k < cnt; k += 1) {
        leaveSeq += 1;
        const d = DEPTS[Math.floor(rnd() * DEPTS.length)];
        const leaveDate = dayShift(today, -(m * 30 + Math.floor(rnd() * 25)));
        this.db.run(
          `INSERT INTO hr_employee (id, tenant_id, emp_no, name, dept_id, position, level, status, hire_date, leave_date, gender, birth_year, edu, salary_band, perf, risk, risk_reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          `emp-left-${String(leaveSeq).padStart(3, '0')}`,
          TENANT,
          `OLD${String(leaveSeq).padStart(4, '0')}`,
          `离${String(leaveSeq).padStart(3, '0')}`,
          d.id,
          '已离职',
          'P5',
          'resigned',
          dayShift(today, -(m * 30 + 400 + Math.floor(rnd() * 500))),
          leaveDate,
          rnd() < 0.4 ? 'F' : 'M',
          1985 + Math.floor(rnd() * 16),
          '本科',
          3,
          'B',
          0,
          '',
        );
      }
    }

    // 在招岗位：人数与上面各部门缺口大致对齐（缺口 41 → 在招 30，剩 11 走内部调配）
    // [岗位, 部门, 需求, 在招天数, 投递, 初筛, 面试, offer, 已入职]
    // 已入职不得超过需求，否则"岗位满足率"会算出 130% 这种一眼假的数据
    const jobs: Array<[string, string, number, number, number, number, number, number, number]> = [
      ['高级前端工程师', 'd-rd', 8, 40, 96, 52, 18, 9, 5],
      ['Java 后端工程师', 'd-rd', 6, 62, 138, 74, 26, 11, 6],
      ['算法工程师（NLP）', 'd-rd', 3, 18, 44, 22, 9, 3, 1],
      ['产品经理（B 端）', 'd-pd', 3, 32, 68, 34, 12, 4, 2],
      ['解决方案经理', 'd-s1', 4, 26, 58, 30, 14, 6, 3],
      ['大客户销售', 'd-s2', 3, 44, 82, 40, 16, 7, 3],
      ['客户成功经理', 'd-cs', 3, 22, 46, 24, 10, 4, 2],
      ['交付实施工程师', 'd-del', 2, 18, 36, 18, 7, 3, 1],
    ];
    jobs.forEach((j, i) => {
      const [title, dept, hc, days, applied, screened, interviewed, offered, onboarded] = j;
      this.db.run(
        `INSERT INTO hr_job (id, tenant_id, title, dept_id, headcount, opened_day, owner, applied, screened, interviewed, offered, onboarded, days_open)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `job-${i + 1}`,
        TENANT,
        title,
        dept,
        hc,
        dayShift(today, -days),
        'HRBP',
        applied,
        screened,
        interviewed,
        offered,
        // 双保险：入职人数不得超过需求，否则"岗位满足率"会算出 133% 这种一眼假的数据
        Math.min(hc, onboarded),
        days,
      );
    });

    const trainings: Array<[string, string, number, number, number, number, number, string]> = [
      ['新员工入职培训（第 12 期）', 'onboarding', 42, 42, 0.95, -20, -12, 'done'],
      ['管理者领导力训练营', 'leadership', 36, 28, 0.89, -30, 6, 'running'],
      ['安全生产与合规必修', 'compliance', 243, 231, 0.97, -60, 30, 'running'],
      ['数据分析实战（SQL + BI）', 'skill', 60, 38, 0.84, -14, 14, 'running'],
      ['销售方法论与客户拜访', 'skill', 46, 46, 0.91, -45, -8, 'done'],
      ['信息安全意识年度认证', 'compliance', 243, 198, 0.93, -90, 20, 'running'],
    ];
    trainings.forEach((t, i) => {
      const [name, kind, plan, done, pass, s, e, st] = t;
      this.db.run(
        `INSERT INTO hr_training (id, tenant_id, name, kind, plan_cnt, done_cnt, pass_rate, start_day, end_day, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `tr-${i + 1}`,
        TENANT,
        name,
        kind,
        plan,
        done,
        pass,
        dayShift(today, s),
        dayShift(today, e),
        st,
      );
    });
    });

    this.logger.log(`HR seed 完成：部门 ${DEPTS.length} / 员工 ${empSeq} / 离职 ${leaveSeq} / 考勤 ${attSeq}`);
  }

  /* ============================ 聚合查询 ============================ */

  private scalar(sql: string, ...args: unknown[]): number {
    const row = this.db.get<{ v: number }>(sql, ...args);
    return Number(row?.v ?? 0);
  }

  private activeCount(): number {
    return this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation')", TENANT);
  }

  /** 某月的入职 / 离职人数（月份键 yyyy-mm），用于"本月 vs 上月"的环比 */
  private countMonth(kind: 'hire' | 'leave', month: string): number {
    return kind === 'hire'
      ? this.scalar('SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND substr(hire_date,1,7) = ?', TENANT, month)
      : this.scalar(
          "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status = 'resigned' AND substr(leave_date,1,7) = ?",
          TENANT,
          month,
        );
  }

  /** 首页：人力态势 */
  pageHome(): Record<string, unknown> {
    const now = new Date();
    const thisMonth = monthKey(now);
    const onBoard = this.activeCount();
    const plan = this.scalar('SELECT SUM(headcount_plan) AS v FROM hr_department WHERE tenant_id = ?', TENANT);
    const joined = this.scalar(
      "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND substr(hire_date,1,7) = ?",
      TENANT,
      thisMonth,
    );
    const left = this.scalar(
      "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status = 'resigned' AND substr(leave_date,1,7) = ?",
      TENANT,
      thisMonth,
    );
    const avgTenure = this.scalar(
      `SELECT ROUND(AVG((julianday('now') - julianday(hire_date)) / 365.0), 1) AS v
         FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation')`,
      TENANT,
    );

    const deptRows = this.db.all<{ id: string; name: string; plan: number; actual: number }>(
      `SELECT d.id, d.name, d.headcount_plan AS plan,
              (SELECT COUNT(*) FROM hr_employee e
                WHERE e.dept_id = d.id AND e.status IN ('active','probation')) AS actual
         FROM hr_department d WHERE d.tenant_id = ? ORDER BY actual DESC`,
      TENANT,
    );

    // 近 12 个月：在册人数用"当时在职"口径推，不能直接拿当前人数糊上去
    const months: string[] = [];
    const headcountSeries: number[] = [];
    const leaveSeries: number[] = [];
    for (let i = 11; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = monthKey(d);
      months.push(key.slice(5) + '月');
      const hc = this.scalar(
        `SELECT COUNT(*) AS v FROM hr_employee
          WHERE tenant_id = ? AND substr(hire_date,1,7) <= ?
            AND (status <> 'resigned' OR substr(leave_date,1,7) > ?)`,
        TENANT,
        key,
        key,
      );
      headcountSeries.push(hc);
      leaveSeries.push(
        this.scalar(
          "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status = 'resigned' AND substr(leave_date,1,7) = ?",
          TENANT,
          key,
        ),
      );
    }

    const ageBuckets: Array<[string, number]> = [
      ['25 岁以下', this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND (strftime('%Y','now') - birth_year) < 25", TENANT)],
      ['25-29 岁', this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND (strftime('%Y','now') - birth_year) BETWEEN 25 AND 29", TENANT)],
      ['30-34 岁', this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND (strftime('%Y','now') - birth_year) BETWEEN 30 AND 34", TENANT)],
      ['35-39 岁', this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND (strftime('%Y','now') - birth_year) BETWEEN 35 AND 39", TENANT)],
      ['40 岁以上', this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND (strftime('%Y','now') - birth_year) >= 40", TENANT)],
    ];

    const eduRows = this.db.all<{ edu: string; v: number }>(
      "SELECT edu, COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') GROUP BY edu ORDER BY v DESC",
      TENANT,
    );
    const bachelorPlus = this.scalar(
      "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND edu IN ('本科','硕士','博士')",
      TENANT,
    );
    const female = this.scalar(
      "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND gender = 'F'",
      TENANT,
    );
    const riskRows = this.db.all<{ name: string; dname: string; risk: number; reason: string }>(
      `SELECT e.name, d.name AS dname, e.risk, e.risk_reason AS reason
         FROM hr_employee e JOIN hr_department d ON d.id = e.dept_id
        WHERE e.tenant_id = ? AND e.status IN ('active','probation') AND e.risk >= 70
        ORDER BY e.risk DESC LIMIT 8`,
      TENANT,
    );
    const riskCount = this.scalar(
      "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND risk >= 70",
      TENANT,
    );
    const gap = Math.max(0, plan - onBoard);

    // 环比取"上月最后一天"的快照：编制被改过的历史只有快照记得住，
    // 直接从 hr_department 现算会把今天的编制套到上个月，delta 永远等于 0
    const momOnDuty = this.snap.deltaSince(this.snap.lastMonthEnd(), 'onDuty');
    const momJoined = joined - this.countMonth('hire', monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
    const momLeft = left - this.countMonth('leave', monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
    const signed = (n: number | null, unit = ' 人'): string => {
      if (n == null) return '较上月 —';
      if (n === 0) return '较上月持平';
      return `较上月 ${n > 0 ? '+' : ''}${n}${unit}`;
    };

    return {
      m1: {
        items: [
          { label: '在册人数', value: onBoard, unit: '人', trend: signed(momOnDuty) },
          { label: '编制达成率', value: `${Math.round((onBoard / Math.max(1, plan)) * 100)}%`, trend: `缺口 ${gap} 人` },
          { label: '本月入职', value: joined, unit: '人', trend: signed(momJoined) },
          { label: '本月离职', value: left, unit: '人', trend: `流失率 ${((left / Math.max(1, onBoard)) * 100).toFixed(1)}%` },
        ],
      },
      m2: {
        categories: months,
        series: [
          { name: '在册人数', data: headcountSeries },
          { name: '当月离职', data: leaveSeries },
        ],
      },
      m3: {
        columns: [
          { prop: 'dept', label: '部门' },
          { prop: 'plan', label: '编制', align: 'right' },
          { prop: 'actual', label: '在岗', align: 'right' },
          { prop: 'rate', label: '达成率', align: 'right' },
        ],
        rows: deptRows.map((r) => ({
          dept: r.name,
          plan: r.plan,
          actual: r.actual,
          rate: `${Math.round((r.actual / Math.max(1, r.plan)) * 100)}%`,
        })),
      },
      m5: { series: [{ name: '年龄', data: ageBuckets.map(([name, value]) => ({ name, value })) }] },
      m6: {
        items: [
          { label: '平均司龄', value: avgTenure, unit: '年' },
          { label: '本科及以上', value: `${Math.round((bachelorPlus / Math.max(1, onBoard)) * 100)}%` },
          { label: '女性占比', value: `${Math.round((female / Math.max(1, onBoard)) * 100)}%` },
          { label: '离职风险', value: riskCount, unit: '人', status: 'alarm' },
        ],
      },
      m7: {
        columns: [
          { prop: 'name', label: '姓名' },
          { prop: 'dept', label: '部门' },
          { prop: 'risk', label: '风险分', align: 'right' },
          { prop: 'reason', label: '主要原因' },
        ],
        rows: riskRows.map((r) => ({ name: r.name, dept: r.dname, risk: r.risk, reason: r.reason || '综合评估' })),
      },
      m8: {
        categories: eduRows.map((r) => r.edu),
        series: [{ name: '人数', data: eduRows.map((r) => r.v) }],
      },
    };
  }

  /** 组织与编制 */
  pageOrg(): Record<string, unknown> {
    const rows = this.db.all<{ id: string; name: string; kind: string; city: string; plan: number; actual: number; leads: number }>(
      `SELECT d.id, d.name, d.kind, d.city, d.headcount_plan AS plan,
              (SELECT COUNT(*) FROM hr_employee e WHERE e.dept_id = d.id AND e.status IN ('active','probation')) AS actual,
              (SELECT COUNT(*) FROM hr_employee e WHERE e.dept_id = d.id AND e.status IN ('active','probation') AND e.level LIKE 'M%') AS leads
         FROM hr_department d WHERE d.tenant_id = ? ORDER BY d.sort_no`,
      TENANT,
    );
    const plan = rows.reduce((s, r) => s + r.plan, 0);
    const actual = rows.reduce((s, r) => s + r.actual, 0);
    const fnActual = rows.filter((r) => r.kind === 'fn').reduce((s, r) => s + r.actual, 0);
    const bizActual = rows.filter((r) => r.kind === 'biz').reduce((s, r) => s + r.actual, 0);
    const managers = rows.reduce((s, r) => s + r.leads, 0);
    const levelRows = this.db.all<{ level: string; v: number }>(
      "SELECT level, COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') GROUP BY level ORDER BY level",
      TENANT,
    );
    const probation = this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status = 'probation'", TENANT);

    return {
      m1: {
        items: [
          { label: '编制总数', value: plan, unit: '人' },
          { label: '在岗总数', value: actual, unit: '人' },
          { label: '组织缺口', value: plan - actual, unit: '人', status: plan - actual > 0 ? 'alarm' : 'normal' },
          { label: '管理幅度', value: `${(actual / Math.max(1, managers)).toFixed(1)}`, unit: '人/主管' },
        ],
      },
      m2: {
        categories: rows.map((r) => r.name),
        series: [
          { name: '编制', data: rows.map((r) => r.plan) },
          { name: '在岗', data: rows.map((r) => r.actual) },
        ],
      },
      m3: {
        columns: [
          { prop: 'dept', label: '部门' },
          { prop: 'city', label: '驻地' },
          { prop: 'plan', label: '编制', align: 'right' },
          { prop: 'actual', label: '在岗', align: 'right' },
          { prop: 'gap', label: '缺口', align: 'right' },
        ],
        rows: rows.map((r) => ({ dept: r.name, city: r.city, plan: r.plan, actual: r.actual, gap: Math.max(0, r.plan - r.actual) })),
      },
      // 中心大图：部门编制达成率（缺口一眼可见，比"编制/在岗"两根柱子更适合大区域横条）
      m4: {
        categories: rows.map((r) => r.name),
        series: [
          {
            name: '达成率',
            data: rows.map((r) => (r.plan ? Math.round((r.actual / r.plan) * 1000) / 10 : 0)),
          },
        ],
      },
      m5: {
        series: [
          {
            name: '职能 / 业务',
            data: [
              { name: '职能', value: fnActual },
              { name: '业务', value: bizActual },
            ],
          },
        ],
      },
      m6: {
        items: [
          { label: '管理岗', value: managers, unit: '人' },
          { label: '试用期', value: probation, unit: '人' },
          { label: '职能占比', value: `${Math.round((fnActual / Math.max(1, actual)) * 100)}%` },
          { label: '业务占比', value: `${Math.round((bizActual / Math.max(1, actual)) * 100)}%` },
        ],
      },
      // 近 30 天缺口：从日快照读，不从部门表现算——现算只能得到"今天"，
      // 而这条线的意义恰恰是"上个月缺口是多少、现在是在收窄还是扩大"
      m7: (() => {
        const snap = this.snap.range(30);
        return {
          categories: snap.map((r) => r.day.slice(5)),
          series: [{ name: '组织缺口', data: snap.map((r) => r.gap) }],
          summary: {
            from: snap[0]?.gap ?? null,
            to: snap[snap.length - 1]?.gap ?? null,
            max: snap.length ? Math.max(...snap.map((r) => r.gap)) : null,
            min: snap.length ? Math.min(...snap.map((r) => r.gap)) : null,
          },
        };
      })(),
      m8: {
        categories: levelRows.map((r) => r.level),
        series: [{ name: '人数', data: levelRows.map((r) => r.v) }],
      },
    };
  }

  /** 考勤与在岗 */
  pageAttendance(): Record<string, unknown> {
    const today = dayShift(new Date(), 0);
    const onBoard = this.activeCount();
    const todayRows = this.db.all<{ status: string; v: number }>(
      'SELECT status, COUNT(*) AS v FROM hr_attendance WHERE tenant_id = ? AND day = ? GROUP BY status',
      TENANT,
      today,
    );
    const get = (k: string) => todayRows.find((r) => r.status === k)?.v ?? 0;
    const normal = get('normal');
    const late = get('late');
    const leave = get('leave');
    const absent = get('absent');
    const marked = normal + late + leave + absent;

    const days: string[] = [];
    const rate: number[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = dayShift(new Date(), -i);
      const total = this.scalar('SELECT COUNT(*) AS v FROM hr_attendance WHERE tenant_id = ? AND day = ?', TENANT, d);
      const ok = this.scalar(
        "SELECT COUNT(*) AS v FROM hr_attendance WHERE tenant_id = ? AND day = ? AND status IN ('normal','late')",
        TENANT,
        d,
      );
      days.push(d.slice(5).replace('-', '/'));
      rate.push(total ? Math.round((ok / total) * 1000) / 10 : 0);
    }

    const deptAtt = this.db.all<{ dept: string; total: number; ok: number; late: number }>(
      `SELECT d.name AS dept, COUNT(a.id) AS total,
              SUM(CASE WHEN a.status IN ('normal','late') THEN 1 ELSE 0 END) AS ok,
              SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) AS late
         FROM hr_attendance a
         JOIN hr_employee e ON e.id = a.emp_id
         JOIN hr_department d ON d.id = e.dept_id
        WHERE a.tenant_id = ? AND a.day >= ?
        GROUP BY d.name ORDER BY total DESC`,
      TENANT,
      dayShift(new Date(), -6),
    );

    const abnormal = this.db.all<{ name: string; dept: string; day: string; status: string; late: number }>(
      `SELECT e.name, d.name AS dept, a.day, a.status, a.late_min AS late
         FROM hr_attendance a
         JOIN hr_employee e ON e.id = a.emp_id
         JOIN hr_department d ON d.id = e.dept_id
        WHERE a.tenant_id = ? AND a.status <> 'normal' AND a.day >= ?
        ORDER BY a.day DESC, a.late_min DESC LIMIT 10`,
      TENANT,
      dayShift(new Date(), -6),
    );
    const statusText: Record<string, string> = { late: '迟到', absent: '缺勤', leave: '请假', normal: '正常' };

    return {
      m1: {
        items: [
          { label: '今日出勤率', value: `${marked ? ((normal + late) / marked * 100).toFixed(1) : '0.0'}%` },
          { label: '迟到', value: late, unit: '人次', status: late > 0 ? 'alarm' : 'normal' },
          { label: '缺勤', value: absent, unit: '人次' },
          { label: '请假', value: leave, unit: '人次' },
        ],
      },
      m2: { categories: days, series: [{ name: '出勤率', data: rate }] },
      m3: {
        columns: [
          { prop: 'dept', label: '部门' },
          { prop: 'total', label: '应出勤', align: 'right' },
          { prop: 'ok', label: '实出勤', align: 'right' },
          { prop: 'rate', label: '出勤率', align: 'right' },
        ],
        rows: deptAtt.map((r) => ({
          dept: r.dept,
          total: r.total,
          ok: r.ok,
          rate: `${((Number(r.ok) / Math.max(1, Number(r.total))) * 100).toFixed(1)}%`,
        })),
      },
      m4: {
        series: [
          {
            name: '今日考勤',
            data: [
              { name: '正常', value: normal },
              { name: '迟到', value: late },
              { name: '请假', value: leave },
              { name: '缺勤', value: absent },
            ],
          },
        ],
      },
      // 迟到部门分布：按部门聚合迟到人次，只保留前 4 个部门，其余并入"其他"，饼图不出长尾
      m5: (() => {
        const ranked = deptAtt
          .map((r) => ({ dept: r.dept, late: Number(r.late) || 0 }))
          .filter((r) => r.late > 0)
          .sort((a, b) => b.late - a.late);
        const top = ranked.slice(0, 4);
        const restLate = ranked.slice(4).reduce((s2, r) => s2 + r.late, 0);
        const data = top.map((r) => ({ name: r.dept, value: r.late }));
        if (restLate > 0) data.push({ name: '其他部门', value: restLate });
        return { series: [{ name: '迟到人次', data }] };
      })(),
      m6: {
        items: [
          { label: '在册', value: onBoard, unit: '人' },
          { label: '已打卡', value: marked, unit: '人次' },
          { label: '未登记', value: Math.max(0, onBoard - marked), unit: '人' },
          { label: '平均工时', value: this.scalar('SELECT ROUND(AVG(work_hours), 1) AS v FROM hr_attendance WHERE tenant_id = ? AND day = ? AND status <> ?', TENANT, today, 'absent'), unit: 'h' },
        ],
      },
      m7: {
        columns: [
          { prop: 'name', label: '姓名' },
          { prop: 'dept', label: '部门' },
          { prop: 'day', label: '日期' },
          { prop: 'status', label: '异常' },
        ],
        rows: abnormal.map((r) => ({
          name: r.name,
          dept: r.dept,
          day: String(r.day).slice(5),
          status: statusText[r.status] ?? r.status,
        })),
      },
      m8: {
        categories: deptAtt.slice(0, 8).map((r) => r.dept),
        series: [{ name: '迟到人次', data: deptAtt.slice(0, 8).map((r) => Number(r.late)) }],
      },
    };
  }

  /** 招聘 */
  pageRecruit(): Record<string, unknown> {
    const jobs = this.db.all<{
      title: string;
      dept: string;
      headcount: number;
      applied: number;
      screened: number;
      interviewed: number;
      offered: number;
      onboarded: number;
      days: number;
    }>(
      `SELECT j.title, d.name AS dept, j.headcount, j.applied, j.screened, j.interviewed, j.offered, j.onboarded, j.days_open AS days
         FROM hr_job j JOIN hr_department d ON d.id = j.dept_id
        WHERE j.tenant_id = ? ORDER BY j.headcount DESC`,
      TENANT,
    );
    const sum = (k: keyof (typeof jobs)[number]) => jobs.reduce((s, j) => s + Number(j[k] ?? 0), 0);
    const applied = sum('applied');
    const screened = sum('screened');
    const interviewed = sum('interviewed');
    const offered = sum('offered');
    const onboarded = sum('onboarded');
    const hc = sum('headcount');
    const avgDays = jobs.length ? Math.round(jobs.reduce((s, j) => s + j.days, 0) / jobs.length) : 0;

    return {
      m1: {
        items: [
          { label: '在招岗位', value: jobs.length, unit: '个' },
          { label: '需求人数', value: hc, unit: '人' },
          { label: '已入职', value: onboarded, unit: '人' },
          { label: '平均招聘周期', value: avgDays, unit: '天', trend: offered ? `offer 接受 ${Math.round((onboarded / Math.max(1, offered)) * 100)}%` : '' },
        ],
      },
      m2: {
        categories: ['投递', '初筛', '面试', 'Offer', '入职'],
        series: [{ name: '人数', data: [applied, screened, interviewed, offered, onboarded] }],
      },
      m4: {
        categories: jobs.map((j) => j.title),
        series: [
          { name: '投递', data: jobs.map((j) => j.applied) },
          { name: '入职', data: jobs.map((j) => j.onboarded) },
        ],
      },
      m3: {
        columns: [
          { prop: 'title', label: '岗位' },
          { prop: 'dept', label: '部门' },
          { prop: 'hc', label: '需求', align: 'right' },
          { prop: 'onboarded', label: '已入职', align: 'right' },
          { prop: 'days', label: '在招天数', align: 'right' },
        ],
        rows: jobs.map((j) => ({ title: j.title, dept: j.dept, hc: j.headcount, onboarded: j.onboarded, days: j.days })),
      },
      m5: {
        series: [
          {
            name: '漏斗转化',
            data: [
              { name: '投递→初筛', value: Math.round((screened / Math.max(1, applied)) * 100) },
              { name: '初筛→面试', value: Math.round((interviewed / Math.max(1, screened)) * 100) },
              { name: '面试→Offer', value: Math.round((offered / Math.max(1, interviewed)) * 100) },
              { name: 'Offer→入职', value: Math.round((onboarded / Math.max(1, offered)) * 100) },
            ],
          },
        ],
      },
      m6: {
        items: [
          { label: '累计投递', value: applied, unit: '份' },
          { label: '初筛通过率', value: `${Math.round((screened / Math.max(1, applied)) * 100)}%` },
          { label: '待入职', value: Math.max(0, offered - onboarded), unit: '人' },
          { label: '岗位满足率', value: `${Math.round((onboarded / Math.max(1, hc)) * 100)}%` },
        ],
      },
      m7: {
        columns: [
          { prop: 'dept', label: '部门' },
          { prop: 'hc', label: '需求', align: 'right' },
          { prop: 'applied', label: '投递', align: 'right' },
          { prop: 'offer', label: 'Offer', align: 'right' },
        ],
        rows: jobs.map((j) => ({ dept: j.dept, hc: j.headcount, applied: j.applied, offer: j.offered })),
      },
      // 页脚这张图问的是"每个岗位卡了多久"，不是投递量（投递/入职在 center 已经画过）
      m8: {
        categories: jobs.map((j) => j.title.replace(/(工程师|经理|（.*?）)/g, '')),
        series: [{ name: '在招天数', data: jobs.map((j) => j.days) }],
      },
    };
  }

  /** 培训与发展 */
  pageTraining(): Record<string, unknown> {
    const rows = this.db.all<{
      name: string;
      kind: string;
      plan: number;
      done: number;
      pass: number;
      status: string;
    }>('SELECT name, kind, plan_cnt AS plan, done_cnt AS done, pass_rate AS pass, status FROM hr_training WHERE tenant_id = ?', TENANT);
    const plan = rows.reduce((s, r) => s + r.plan, 0);
    const done = rows.reduce((s, r) => s + r.done, 0);
    const avgPass = rows.length ? rows.reduce((s, r) => s + r.pass, 0) / rows.length : 0;
    const kindText: Record<string, string> = { onboarding: '入职', leadership: '领导力', compliance: '合规', skill: '技能' };

    return {
      m1: {
        items: [
          { label: '培训计划', value: rows.length, unit: '项' },
          { label: '覆盖人次', value: plan, unit: '人次' },
          { label: '完成人次', value: done, unit: '人次' },
          { label: '完成率', value: `${Math.round((done / Math.max(1, plan)) * 100)}%` },
        ],
      },
      m2: {
        categories: rows.map((r) => r.name.slice(0, 6)),
        series: [
          { name: '计划', data: rows.map((r) => r.plan) },
          { name: '完成', data: rows.map((r) => r.done) },
        ],
      },
      m4: {
        categories: rows.map((r) => r.name),
        series: [{ name: '通过率', data: rows.map((r) => Math.round(r.pass * 100)) }],
      },
      m3: {
        columns: [
          { prop: 'name', label: '培训项目' },
          { prop: 'kind', label: '类型' },
          { prop: 'rate', label: '完成率', align: 'right' },
          { prop: 'pass', label: '通过率', align: 'right' },
        ],
        rows: rows.map((r) => ({
          name: r.name,
          kind: kindText[r.kind] ?? r.kind,
          rate: `${Math.round((r.done / Math.max(1, r.plan)) * 100)}%`,
          pass: `${Math.round(r.pass * 100)}%`,
        })),
      },
      m5: {
        series: [
          {
            name: '培训类型',
            data: ['onboarding', 'leadership', 'compliance', 'skill'].map((k) => ({
              name: kindText[k],
              value: rows.filter((r) => r.kind === k).reduce((s, r) => s + r.done, 0),
            })),
          },
        ],
      },
      m6: {
        items: [
          { label: '平均通过率', value: `${Math.round(avgPass * 100)}%` },
          { label: '合规必修', value: `${rows.filter((r) => r.kind === 'compliance').length}`, unit: '项' },
          { label: '进行中', value: rows.filter((r) => r.status === 'running').length, unit: '项' },
          { label: '人均学时', value: '18.6', unit: 'h' },
        ],
      },
      m7: {
        columns: [
          { prop: 'name', label: '项目' },
          { prop: 'plan', label: '计划', align: 'right' },
          { prop: 'done', label: '完成', align: 'right' },
        ],
        rows: rows.map((r) => ({ name: r.name, plan: r.plan, done: r.done })),
      },
      m8: {
        categories: rows.map((r) => r.name.slice(0, 6)),
        series: [{ name: '通过率', data: rows.map((r) => Math.round(r.pass * 100)) }],
      },
    };
  }

  /** 离职风险与继任 */
  pageRisk(): Record<string, unknown> {
    const risk = this.db.all<{ name: string; dept: string; level: string; risk: number; reason: string; tenure: number }>(
      `SELECT e.name, d.name AS dept, e.level, e.risk, e.risk_reason AS reason,
              ROUND((julianday('now') - julianday(e.hire_date)) / 365.0, 1) AS tenure
         FROM hr_employee e JOIN hr_department d ON d.id = e.dept_id
        WHERE e.tenant_id = ? AND e.status IN ('active','probation') AND e.risk >= 60
        ORDER BY e.risk DESC LIMIT 12`,
      TENANT,
    );
    const buckets: Array<[string, string]> = [
      ['70-100', '高'],
      ['60-69', '中'],
      ['40-59', '低'],
    ];
    const dist = buckets.map(([range]) => {
      const [lo, hi] = range.split('-').map(Number);
      return this.scalar(
        "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND risk BETWEEN ? AND ?",
        TENANT,
        lo,
        hi,
      );
    });
    const high = this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND risk >= 70", TENANT);
    const onBoard = this.activeCount();
    const resigned12 = this.scalar(
      "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status = 'resigned' AND leave_date >= date('now','-12 months')",
      TENANT,
    );
    const keyPosts = this.db.all<{ dept: string; leads: number; plan: number }>(
      `SELECT d.name AS dept,
              (SELECT COUNT(*) FROM hr_employee e WHERE e.dept_id = d.id AND e.status IN ('active','probation') AND e.level LIKE 'M%') AS leads,
              d.headcount_plan AS plan
         FROM hr_department d WHERE d.tenant_id = ? ORDER BY d.sort_no`,
      TENANT,
    );

    return {
      m1: {
        items: [
          { label: '高风险', value: high, unit: '人', status: 'alarm' },
          { label: '风险占比', value: `${((high / Math.max(1, onBoard)) * 100).toFixed(1)}%` },
          { label: '近 12 月离职', value: resigned12, unit: '人' },
          { label: '年化流失率', value: `${((resigned12 / Math.max(1, onBoard)) * 100).toFixed(1)}%` },
        ],
      },
      m2: {
        categories: ['高（70+）', '中（60-69）', '低（40-59）'],
        series: [{ name: '人数', data: dist }],
      },
      m4: {
        categories: risk.slice(0, 8).map((r) => `${r.name}·${r.dept}`),
        series: [{ name: '风险分', data: risk.slice(0, 8).map((r) => r.risk) }],
      },
      m3: {
        columns: [
          { prop: 'name', label: '姓名' },
          { prop: 'dept', label: '部门' },
          { prop: 'tenure', label: '司龄', align: 'right' },
          { prop: 'risk', label: '风险', align: 'right' },
        ],
        rows: risk.map((r) => ({ name: r.name, dept: r.dept, tenure: `${r.tenure} 年`, risk: r.risk })),
      },
      m5: {
        series: [
          {
            name: '风险原因',
            data: [
              { name: '绩效偏低', value: this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND perf = 'C'", TENANT) },
              { name: '入职未满一年', value: this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND hire_date >= date('now','-1 year')", TENANT) },
              { name: '薪资档位偏低', value: this.scalar("SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND salary_band <= 2", TENANT) },
              {
                name: '司龄 4 年以上未晋升',
                value: this.scalar(
                  "SELECT COUNT(*) AS v FROM hr_employee WHERE tenant_id = ? AND status IN ('active','probation') AND hire_date <= date('now','-4 years') AND level LIKE 'P4'",
                  TENANT,
                ),
              },
            ],
          },
        ],
      },
      m6: {
        items: [
          { label: '关键岗位', value: keyPosts.reduce((s, r) => s + r.leads, 0), unit: '个' },
          { label: '无继任', value: keyPosts.filter((r) => r.leads <= 1).length, unit: '个', status: 'alarm' },
          { label: '预警名单', value: risk.length, unit: '人' },
          { label: '年化流失率', value: `${((resigned12 / Math.max(1, onBoard)) * 100).toFixed(1)}%` },
        ],
      },
      m7: {
        columns: [
          { prop: 'dept', label: '部门' },
          { prop: 'leads', label: '管理岗', align: 'right' },
          { prop: 'plan', label: '编制', align: 'right' },
        ],
        rows: keyPosts.map((r) => ({ dept: r.dept, leads: r.leads, plan: r.plan })),
      },
      // 各部门年化流失率 = 近 12 月离职人数 / 当前在册，按部门排序取前 8
      m8: {
        categories: (() => this.db.all<{ dept: string; rate: number }>(
          `SELECT d.name AS dept,
                  ROUND(
                    100.0 * (SELECT COUNT(*) FROM hr_employee e2 WHERE e2.dept_id = d.id AND e2.status = 'resigned'
                               AND e2.leave_date >= date('now','-12 months'))
                    / MAX(1, (SELECT COUNT(*) FROM hr_employee e3 WHERE e3.dept_id = d.id AND e3.status IN ('active','probation'))),
                  1) AS rate
             FROM hr_department d WHERE d.tenant_id = ? ORDER BY rate DESC LIMIT 8`,
          TENANT,
        ))().map((r) => r.dept),
        series: [
          {
            name: '年化流失率',
            data: (() => this.db.all<{ dept: string; rate: number }>(
              `SELECT d.name AS dept,
                      ROUND(
                        100.0 * (SELECT COUNT(*) FROM hr_employee e2 WHERE e2.dept_id = d.id AND e2.status = 'resigned'
                                   AND e2.leave_date >= date('now','-12 months'))
                        / MAX(1, (SELECT COUNT(*) FROM hr_employee e3 WHERE e3.dept_id = d.id AND e3.status IN ('active','probation'))),
                      1) AS rate
                 FROM hr_department d WHERE d.tenant_id = ? ORDER BY rate DESC LIMIT 8`,
              TENANT,
            ))().map((r) => r.rate),
          },
        ],
      },
    };
  }

  page(key: string): Record<string, unknown> | null {
    switch (key) {
      case 'home':
        return this.pageHome();
      case 'org':
        return this.pageOrg();
      case 'attendance':
        return this.pageAttendance();
      case 'recruit':
        return this.pageRecruit();
      case 'training':
        return this.pageTraining();
      case 'risk':
        return this.pageRisk();
      default:
        return null;
    }
  }
}
