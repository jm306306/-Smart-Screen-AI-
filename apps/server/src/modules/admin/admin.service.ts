import { Injectable, OnModuleInit, BadRequestException, NotFoundException } from '@nestjs/common';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseService } from '../data-platform/db/database.service';
import { DOMAINS, LIMS_DOMAIN, LIMS_MENU_CATALOG, allMenus, allPerms, ALARM_DOMAIN, DEVICE_DOMAIN, VIDEO_DOMAIN, SYSTEM_PERMS } from './domains';

const TENANT = 'local-bjgd';
const HOUR = 3600_000;

function nowDb(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString().slice(0, 19).replace('T', ' ');
}

/** 口令只落 salt:hash，不落明文；演示环境默认口令在首次初始化时写入 */
function hashPassword(password: string, salt = randomBytes(16).toString('hex')): string {
  return `${salt}:${scryptSync(password, salt, 32).toString('hex')}`;
}

export function parseIds(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  const text = String(raw).trim();
  if (!text) return [];
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) ? v.map(String).filter(Boolean) : [String(v)];
  } catch {
    return text.split(',').map((x) => x.trim()).filter(Boolean);
  }
}

const DEMO_PASSWORDS: Array<[string, string]> = [
  ['u-admin', 'Admin@123'],
  ['u-duty', 'Duty@123'],
  ['u-hse', 'Hse@123'],
  ['u-zhaoyun', 'Zhao@1234'],
];

const DICT_COLORS = ['ok', 'warn', 'alarm', 'offline', 'idle'];

const ADMIN_SCHEMA = `
CREATE TABLE IF NOT EXISTS admin_user (
  id TEXT PRIMARY KEY, account TEXT NOT NULL, name TEXT NOT NULL, org TEXT,
  phone TEXT, role_ids TEXT, status TEXT DEFAULT 'enabled', password_hash TEXT, created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_user_account ON admin_user(account);
CREATE TABLE IF NOT EXISTS admin_role (
  id TEXT PRIMARY KEY, code TEXT NOT NULL, name TEXT NOT NULL, perms TEXT, status TEXT DEFAULT 'enabled', created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_role_code ON admin_role(code);
CREATE TABLE IF NOT EXISTS sys_dict (
  id TEXT PRIMARY KEY, dict_type TEXT NOT NULL, label TEXT NOT NULL, value TEXT NOT NULL,
  color TEXT, sort_no INTEGER DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_sys_dict ON sys_dict(dict_type, value);
CREATE TABLE IF NOT EXISTS sys_config (
  config_key TEXT PRIMARY KEY, config_value TEXT, label TEXT, grp TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS admin_audit (
  id TEXT PRIMARY KEY, actor TEXT, action TEXT NOT NULL, target_type TEXT, target_id TEXT,
  params TEXT, result TEXT, ip TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_time ON admin_audit(created_at);
CREATE TABLE IF NOT EXISTS alarm_suppress (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, scope TEXT, reason TEXT NOT NULL,
  until TEXT NOT NULL, created_by TEXT, status TEXT DEFAULT 'active', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS video_stream (
  camera_id TEXT PRIMARY KEY, webrtc TEXT, hls TEXT, flv TEXT, mp4 TEXT,
  preferred TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS notify_record (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, alarm_id TEXT, channel TEXT NOT NULL,
  target TEXT, content TEXT, status TEXT DEFAULT 'sent', sent_at TEXT NOT NULL
);
`;

/** 化工园区演示数据：让报警域一眼是"化工"，不是管道站 */
const CHEM_SITES = [
  ['CH-01', '乙烯装置区'],
  ['CH-02', '罐区（丙烯/苯）'],
  ['CH-03', '公用工程区'],
  ['CH-04', '园区周界西段'],
];
const CHEM_ASSETS: Array<[string, string, string, string, string]> = [
  ['CA-01', 'CH-01', '裂解气压缩机 K-201', 'compressor', '沈鼓'],
  ['CA-02', 'CH-01', '反应器 R-101', 'reactor', '中石化装备'],
  ['CA-03', 'CH-02', '丙烯球罐 T-301', 'tank', '中集'],
  ['CA-04', 'CH-02', '苯输送泵 P-402', 'pump', '凯泉'],
  ['CA-05', 'CH-03', '火炬系统 FL-01', 'flare', '火炬装备'],
  ['CA-06', 'CH-04', '周界摄像机 CAM-W12', 'camera', '海康'],
];
const CHEM_CAMERAS: Array<[string, string, string, string]> = [
  ['CA-06', 'CH-04', '周界摄像机 CAM-W12', '海康'],
  ['CA-07', 'CH-01', '乙烯装置摄像机 CAM-E01', '海康'],
  ['CA-08', 'CH-02', '罐区摄像机 CAM-T01', '大华'],
  ['CA-09', 'CH-03', '公用工程摄像机 CAM-U01', '宇视'],
];
const CHEM_ALARMS: Array<[string, string, string, string, string, string, string, string, number | null, string]> = [
  // level, typeCode, typeName, siteId, assetId, pointId, title, status, value, threshold
  ['L1', 'GAS_HIGH', '可燃气体高报', 'CH-01', 'CA-01', 'CP-01', '压缩机厂房可燃气体浓度高', 'active', 42, '> 25%LEL'],
  ['L1', 'H2S_HIGH', '硫化氢超标', 'CH-02', 'CA-03', 'CP-03', '丙烯球罐区硫化氢超标', 'active', 18, '> 10ppm'],
  ['L1', 'TEMP_HIGH', '反应器超温', 'CH-01', 'CA-02', 'CP-02', 'R-101 床层温度超限', 'acked', 412, '> 400℃'],
  ['L2', 'PRESS_HIGH', '压力高报', 'CH-01', 'CA-01', 'CP-01', 'K-201 出口压力高', 'dispatched', 3.8, '> 3.6MPa'],
  ['L2', 'PERIMETER_INTRUSION', '周界入侵', 'CH-04', 'CA-06', 'CP-06', '西段周界检测到人员翻越', 'active', null, '电子围栏'],
  ['L2', 'SMOKE_FIRE', '烟火识别', 'CH-03', 'CA-05', 'CP-05', '火炬区视频识别到烟雾', 'acks', null, '视频AI'],
  ['L3', 'FLOW_LOW', '流量低', 'CH-02', 'CA-04', 'CP-04', '苯输送流量低', 'closed', 1.2, '< 2.0m³/h'],
  ['L3', 'LEVEL_HIGH', '液位高报', 'CH-02', 'CA-03', 'CP-03', 'T-301 液位高', 'closed', 88, '> 85%'],
  ['L3', 'VIB_HIGH', '振动高', 'CH-01', 'CA-01', 'CP-01', 'K-201 振动上升', 'closed', 7.2, '> 6.0mm/s'],
  ['L4', 'DOOR_OPEN', '门禁异常', 'CH-01', 'CA-02', 'CP-02', '装置区门禁长时间未关', 'closed', null, '> 5min'],
  ['L2', 'TEMP_HIGH', '反应器超温', 'CH-01', 'CA-02', 'CP-02', 'R-101 二次超温', 'suppressed', 405, '> 400℃'],
  ['L1', 'GAS_HIGH', '可燃气体高报', 'CH-02', 'CA-03', 'CP-03', '球罐区可燃气体高报', 'closed', 31, '> 25%LEL'],
];

@Injectable()
export class AdminService implements OnModuleInit {
  constructor(private readonly db: DatabaseService) {}

  onModuleInit(): void {
    this.db.exec(ADMIN_SCHEMA);
    this.db.exec(`CREATE TABLE IF NOT EXISTS admin_session (
      sid TEXT PRIMARY KEY, user_id TEXT NOT NULL, exp INTEGER NOT NULL
    ); CREATE INDEX IF NOT EXISTS admin_session_user ON admin_session(user_id);`);
    this.ensureColumn('admin_user', 'password_hash', 'TEXT');
    // 行级数据范围：角色上声明"能看多少"，用户上绑定"属于哪个部门"
    this.ensureColumn('admin_role', 'data_scope', "TEXT DEFAULT 'all'");
    this.ensureColumn('admin_user', 'dept_id', 'TEXT');
    this.normalizeAlarmStatus();
    this.seedAdmin();
    this.seedPasswords();
    this.ensureAdminPerms();
    this.seedChemical();
    this.seedVideoCameras();
  }

  private ensureColumn(table: string, column: string, ddl: string) {
    try { this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`); } catch { /* 已存在 */ }
  }

  private seedPasswords() {
    for (const [id, password] of DEMO_PASSWORDS) {
      const row = this.db.get<{ password_hash: string | null }>('SELECT password_hash FROM admin_user WHERE id = ?', id);
      if (row && !row.password_hash) {
        this.db.run('UPDATE admin_user SET password_hash = ? WHERE id = ?', hashPassword(password), id);
      }
    }
    this.ensureApprovalUser();
    this.ensureHrRole();
    this.ensureDeptManager();
    this.ensureGm();
    this.ensureHrApprovalConfig();
    this.ensureStationRoles();
    // 新增权限项后，管理员角色要跟着长：否则"角色管理"里看不到 hr:plan:approve 这类新权限
    this.db.run("UPDATE admin_role SET perms = ? WHERE id = 'r-admin'", JSON.stringify(allPerms()));
    const hr01 = this.db.get<{ role_ids: string }>("SELECT role_ids FROM admin_user WHERE id = 'u-hr01'");
    if (hr01 && hr01.role_ids === 'r-admin') {
      this.db.run("UPDATE admin_user SET role_ids = 'r-hr' WHERE id = 'u-hr01'");
    }
  }

  /**
   * 审批流的演示账号：HR 专员。
   *
   * 不是多余的账号——"提交人不能审批自己的单据"是审批的底线，
   * 如果系统里只有一个管理员，这条规则会让所有编制变更卡在待审。
   * 老库也要补：seedAdmin 只在用户表为空时执行，新账号得单独 ensure。
   */
  private ensureApprovalUser(): void {
    const exists = this.db.get<{ id: string }>("SELECT id FROM admin_user WHERE id = 'u-hr01'");
    if (exists) return;
    this.db.run(
      `INSERT INTO admin_user (id, account, name, org, phone, role_ids, status, password_hash, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      'u-hr01', 'hr01', '王敏', '人力资源部', '13800000005', 'r-hr', 'enabled', hashPassword('Hr@1234'), nowDb(),
    );
    this.ensureHrRole();
  }

  /**
   * HR 专员角色：能看 HR 台账、能提交编制变更，但不能审批。
   * 这条角色存在的意义就是让"提交人 ≠ 审批人"在真实权限层面成立，
   * 而不是靠一句界面提示。
   */
  private ensureHrRole(): void {
    const perms = JSON.stringify([
      'hr:employee', 'hr:employee:create', 'hr:employee:update', 'hr:employee:delete',
      'hr:department', 'hr:department:create', 'hr:department:update', 'hr:department:delete',
      'hr:job', 'hr:job:create', 'hr:job:update', 'hr:job:delete',
      'hr:training', 'hr:training:create', 'hr:training:update', 'hr:training:delete',
      'hr:snapshot', 'hr:plan:submit', 'hr:plan:history',
      // 后台外壳（bootstrap / help / domains）：不给的话 HR 登录后连菜单都拿不到
      'admin:console',
    ]);
    const exists = this.db.get<{ id: string }>("SELECT id FROM admin_role WHERE id = 'r-hr'");
    if (exists) {
      this.db.run("UPDATE admin_role SET perms = ? WHERE id = 'r-hr'", perms);
      return;
    }
    this.db.run(
      'INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
      'r-hr', 'hr', 'HR 专员', perms, 'enabled', nowDb(),
    );
  }

  /** 内置管理员始终拥有全部权限；其余角色保持自定义结果 */
  /**
   * 审批加签阈值的默认值。
   *
   * 放 sys_config 而不是写死在代码里：客户验收时一定会问"这个 3 人能不能改"，
   * 后台改一个数字就生效，不用发版。老库也要补：INSERT OR IGNORE 不会覆盖客户改过的值。
   */
  private ensureHrApprovalConfig(): void {
    const rows: Array<[string, string, string]> = [
      ['hr.plan.approve.singleDelta', '3', '单部门一次变动达此值加签二级（人）'],
      ['hr.plan.approve.totalDelta', '5', '一单合计变动达此值加签二级（人）'],
      ['hr.plan.approve.revertRows', '5', '回退导入达此值加签二级（行）'],
    ];
    for (const [k, v, label] of rows) {
      this.db.run(
        'INSERT OR IGNORE INTO sys_config (config_key, config_value, label, grp, updated_at) VALUES (?,?,?,?,?)',
        k, v, label, 'hr', nowDb(),
      );
    }
  }

  /**
   * 总经理：两级审批里的第二级签字人。
   *
   * 为什么必须有这张脸：一级（HR 负责人）和二级（总经理）不能是同一个人，
   * 否则"两级审批"只是让同一个人点两次按钮，等于自欺欺人。
   * 所以演示库里 admin 当 HR 负责人、gm01 当总经理，两个账号才能真正走完链路。
   */
  private ensureGm(): void {
    const perms = JSON.stringify([
      'admin:console', 'hr:employee', 'hr:department', 'hr:job', 'hr:snapshot',
      'hr:plan:history', 'hr:plan:approve:final',
    ]);
    const role = this.db.get<{ id: string }>("SELECT id FROM admin_role WHERE id = 'r-gm'");
    if (role) {
      this.db.run("UPDATE admin_role SET perms = ?, data_scope = 'all' WHERE id = 'r-gm'", perms);
    } else {
      this.db.run(
        'INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
        'r-gm', 'gm', '总经理', perms, 'enabled', nowDb(),
      );
    }
    const user = this.db.get<{ id: string }>("SELECT id FROM admin_user WHERE id = 'u-gm01'");
    if (!user) {
      this.db.run(
        `INSERT INTO admin_user (id, account, name, org, phone, role_ids, status, password_hash, dept_id, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        'u-gm01', 'gm01', '陈建国', '总经理办公室', '13800000006', 'r-gm', 'enabled',
        hashPassword('Gm@12345'), 'd-gm', nowDb(),
      );
    }
  }

  /**
   * 部门主管：只读自己部门的台账。
   * 「只看本部门」不是前端筛一下就算，data_scope='dept' 会进 token，
   * 服务端每个读接口都按 dept_id 收口——看不见的部门，连详情接口都 404。
   */
  private ensureDeptManager(): void {
    const perms = JSON.stringify([
      'admin:console', 'hr:employee', 'hr:department', 'hr:job', 'hr:training', 'hr:snapshot',
      // 主管能提报本部门编制调整，但批不了（批是 HR 负责人 / 总经理的事）
      'hr:plan:submit', 'hr:plan:history',
    ]);
    const role = this.db.get<{ id: string }>("SELECT id FROM admin_role WHERE id = 'r-deptmgr'");
    if (role) {
      this.db.run("UPDATE admin_role SET perms = ?, data_scope = 'dept' WHERE id = 'r-deptmgr'", perms);
    } else {
      this.db.run(
        'INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
        'r-deptmgr', 'dept-mgr', '部门主管', perms, 'enabled', nowDb(),
      );
      this.db.run("UPDATE admin_role SET data_scope = 'dept' WHERE id = 'r-deptmgr'");
    }
    const user = this.db.get<{ id: string }>("SELECT id FROM admin_user WHERE id = 'u-mgr01'");
    if (!user) {
      this.db.run(
        `INSERT INTO admin_user (id, account, name, org, phone, role_ids, status, password_hash, dept_id, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        'u-mgr01', 'mgr01', '周明', '研发中心', '13800000006', 'r-deptmgr', 'enabled', hashPassword('Mgr@1234'), 'd-rd', nowDb(),
      );
    }
  }

  /**
   * 站点角色（值班、HSE、值班长）补一个 alarm:handle。
   * 它们的旧权限项是 alarm:ack/dispatch 这种展示用清单，接口层从来没有校验过；
   * 现在 /api/v1/alarms/:id/actions 认 alarm:handle，不补就会把大屏的处置按钮打回 403。
   * 只补这一项：它们仍然进不了后台（/api/admin 要 admin 或 hr）。
   */
  private ensureStationRoles(): void {
    for (const id of ['r-duty', 'r-hse', 'r-shift']) {
      const row = this.db.get<{ perms: string }>('SELECT perms FROM admin_role WHERE id = ?', id);
      if (!row) continue;
      const perms = parseIds(row.perms);
      if (!perms.includes('alarm:handle')) {
        this.db.run('UPDATE admin_role SET perms = ? WHERE id = ?', JSON.stringify([...perms, 'alarm:handle']), id);
      }
    }
  }

  private ensureAdminPerms() {
    const row = this.db.get<{ perms: string }>("SELECT perms FROM admin_role WHERE code = 'admin'");
    if (!row) return;
    const current = parseIds(row.perms);
    const merged = [...new Set([...current, ...allPerms()])];
    if (merged.length !== current.length) {
      this.db.run('UPDATE admin_role SET perms = ? WHERE code = ?', JSON.stringify(merged), 'admin');
    }
  }

  private normalizeAlarmStatus() {
    const map: Record<string, string> = { ack: 'acked', shelved: 'suppressed', false_positive: 'closed' };
    for (const [from, to] of Object.entries(map)) {
      this.db.run(`UPDATE event SET status = ? WHERE status = ?`, to, from);
    }
  }

  private seedVideoCameras() {
    for (const [id, siteId, name, vendor] of CHEM_CAMERAS) {
      this.db.run(
        'INSERT OR IGNORE INTO asset (id, tenant_id, site_id, parent_id, name, code, asset_type, model, vendor, install_date, status, health, meta, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id, TENANT, siteId, null, name, id, 'camera', null, vendor, '2024-03-01', 'online', 96, '{}', nowDb(),
      );
      this.db.run(
        'INSERT OR IGNORE INTO video_stream (camera_id, webrtc, hls, flv, mp4, preferred, updated_at) VALUES (?,?,?,?,?,?,?)',
        id, '', '/video-demo/hls/index.m3u8', '/video-demo/demo.flv', '/video-demo/demo.mp4', 'hls,flv,mp4', nowDb(),
      );
    }
  }

  private seedAdmin() {
    const users = this.db.all<{ c: number }>('SELECT COUNT(*) AS c FROM admin_user');
    if (Number(users[0]?.c ?? 0) > 0) return;

    const perms = JSON.stringify(allPerms());
    this.db.run(
      'INSERT INTO admin_user (id, account, name, org, phone, role_ids, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
      'u-admin', 'admin', '系统管理员', '园区信息中心', '13800000001', 'r-admin', 'enabled', nowDb(),
    );
    this.db.run(
      'INSERT INTO admin_user (id, account, name, org, phone, role_ids, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
      'u-duty', 'duty01', '张值班', '生产调度', '13800000002', 'r-duty', 'enabled', nowDb(),
    );
    this.db.run(
      'INSERT INTO admin_user (id, account, name, org, phone, role_ids, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
      'u-hse', 'hse01', '李安环', 'HSE 部', '13800000003', 'r-hse', 'enabled', nowDb(),
    );
    this.db.run(
      'INSERT INTO admin_user (id, account, name, org, phone, role_ids, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
      'u-zhaoyun', 'zhaoyun', '赵云', '生产调度', '13800000004', 'r-shift', 'enabled', nowDb(),
    );

    this.db.run('INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
      'r-admin', 'admin', '系统管理员', perms, 'enabled', nowDb());
    this.db.run('INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
      'r-duty', 'duty', '值班员', JSON.stringify(['alarm:list', 'alarm:ack', 'alarm:dispatch', 'alarm:record', 'alarm:export', 'video:list', 'video:preview']), 'enabled', nowDb());
    this.db.run('INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
      'r-hse', 'hse', 'HSE 安全员', JSON.stringify(['alarm:list', 'alarm:ack', 'alarm:close', 'alarm:suppress', 'alarm:record', 'alarm:rule', 'system:audit']), 'enabled', nowDb());
    this.db.run('INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
      'r-shift', 'shift-leader', '值班长', JSON.stringify(['alarm:list', 'alarm:ack', 'alarm:dispatch', 'alarm:close', 'alarm:record', 'alarm:export', 'video:list', 'video:preview']), 'enabled', nowDb());

    for (const d of DOMAINS) {
      for (const dict of d.dictionaries) {
        dict.items.forEach((item, i) => {
          this.db.run('INSERT OR IGNORE INTO sys_dict (id, dict_type, label, value, color, sort_no) VALUES (?,?,?,?,?,?)',
            `${dict.key}:${item.value}`, dict.key, item.label, item.value, item.color ?? null, i);
        });
      }
    }

    const configs: Array<[string, string, string, string]> = [
      ['alarm.ack_timeout_sec', '300', 'L1/L2 确认超时（秒）', 'alarm'],
      ['alarm.escalate_to', '值班长,装置主管', '升级通知对象', 'alarm'],
      ['alarm.notify_channels', 'inApp,sms,webhook', '通知渠道', 'alarm'],
      ['alarm.suppress_default_min', '30', '默认屏蔽时长（分钟）', 'alarm'],
      ['video.preview_protocol', 'GB28181', '视频预览协议', 'video'],
      ['system.product_name', 'Smart-Screen-AI 工业可视化中台', '产品名称', 'system'],
    ];
    for (const [k, v, label, grp] of configs) {
      this.db.run('INSERT OR IGNORE INTO sys_config (config_key, config_value, label, grp, updated_at) VALUES (?,?,?,?,?)', k, v, label, grp, nowDb());
    }
    this.audit('system', 'init', 'system', 'seed', { note: '初始化管理端' }, 'ok');
  }

  private seedChemical() {
    const exists = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM site WHERE id = ?', 'CH-01');
    if (Number(exists?.c ?? 0) === 0) {
      for (const [id, name] of CHEM_SITES) {
        this.db.run(
          'INSERT INTO site (id, tenant_id, org_id, name, code, site_type, lng, lat, address, status, meta, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          id, TENANT, 'org-bjgd-1', name, id, 'chemical', 116.4, 39.9, '北京化工园区', 'normal', '{}', nowDb(),
        );
      }
      for (const [id, siteId, name, type, vendor] of CHEM_ASSETS) {
        this.db.run(
          'INSERT INTO asset (id, tenant_id, site_id, parent_id, name, code, asset_type, model, vendor, install_date, status, health, meta, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
          id, TENANT, siteId, null, name, id, type, null, vendor, '2024-03-01', 'online', 88, '{}', nowDb(),
        );
        const metrics: Array<[string, string, string, number, number]> = type === 'camera'
          ? [['online', '状态', '', 0, 1], ['latency', 'ms', 'ms', 0, 500]]
          : [['gas', '%LEL', '%LEL', 0, 100], ['temp', '℃', '℃', 0, 500], ['press', 'MPa', 'MPa', 0, 5], ['flow', 'm³/h', 'm³/h', 0, 100]];
        metrics.forEach(([metric, unit, , min, max], i) => {
          this.db.run('INSERT OR IGNORE INTO point (id, tenant_id, asset_id, name, code, metric, unit, data_type, normal_min, normal_max, precision_, quality) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
            `CP-${String(CHEM_ASSETS.findIndex((a) => a[0] === id) + 1).padStart(2, '0')}-${i + 1}`, TENANT, id,
            `${name} ${metric}`, `CP-${id}-${i}`, metric, unit, 'float', min, max, 2, 'good');
        });
      }
      // 点位 id 与报警清单对齐：CP-01..CP-06 作为主测点
      const mainPoints: Array<[string, string]> = [['CP-01', 'CA-01'], ['CP-02', 'CA-02'], ['CP-03', 'CA-03'], ['CP-04', 'CA-04'], ['CP-05', 'CA-05'], ['CP-06', 'CA-06']];
      for (const [pid, aid] of mainPoints) {
        this.db.run('INSERT OR IGNORE INTO point (id, tenant_id, asset_id, name, code, metric, unit, data_type, normal_min, normal_max, precision_, quality) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
          pid, TENANT, aid, `${pid} 主测点`, pid, 'main', null, 'float', 0, 100, 2, 'good');
      }
    }

    const seedCount = this.db.get<{ c: number }>("SELECT COUNT(*) AS c FROM event WHERE source_system = 'CHEM-DEMO'");
    if (Number(seedCount?.c ?? 0) > 0) return;

    const now = Date.now();
    CHEM_ALARMS.forEach((row, i) => {
      const [level, typeCode, typeName, siteId, assetId, pointId, title, status, value, threshold] = row;
      const occur = now - (i * 47 + 8) * 60_000;
      const ackTime = ['active'].includes(status) ? null : nowDb(-(i * 47 + 3) * 60_000);
      const closeTime = status === 'closed' ? nowDb(-(i * 47 - 18) * 60_000) : null;
      this.db.run(
        'INSERT INTO event (id, tenant_id, event_type, site_id, asset_id, point_id, level, type_code, type_name, status, occur_time, ack_time, close_time, title, detail, trigger_value, threshold, source_system, dedup_key, meta) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        `AL-CH-${String(i + 1).padStart(4, '0')}`, TENANT, 'alarm', siteId, assetId, pointId, level, typeCode, typeName,
        status === 'acks' ? 'acked' : status, nowDb(-(i * 47 + 8) * 60_000), ackTime, closeTime, title,
        `${typeName}，对象 ${assetId} / ${pointId}`, value, threshold, 'CHEM-DEMO', `chem-${i}`, '{}',
      );
    });
  }

  /**
   * 单独的口令校验，给"电子签名"用：签名不能只认已登录的会话，
   * 必须让本人再输一次密码。逻辑与登录同源，避免两套哈希。
   */
  verifyPassword(account: string, password: string): boolean {
    if (!account || !password) return false;
    const row = this.db.get<{ password_hash: string | null; status: string }>(
      'SELECT password_hash, status FROM admin_user WHERE account = ?', account,
    );
    if (!row || row.status !== 'enabled' || !row.password_hash) return false;
    const [salt, hash] = row.password_hash.split(':');
    if (!salt || !hash) return false;
    const calc = scryptSync(password, salt, 32);
    const expect = Buffer.from(hash, 'hex');
    return calc.length === expect.length && timingSafeEqual(calc, expect);
  }

  /** LIMS 演示账号的初始口令：只补空哈希，不覆盖客户已改过的密码 */
  ensureLabPasswords(ids: string[]) {
    for (const id of ids) {
      const row = this.db.get<{ password_hash: string | null }>('SELECT password_hash FROM admin_user WHERE id = ?', id);
      if (row && !row.password_hash) {
        this.db.run('UPDATE admin_user SET password_hash = ? WHERE id = ?', hashPassword('Lab@1234'), id);
      }
    }
  }

  /**
   * 账号密码校验（供 AuthService 使用）：只认 enabled 用户 + scrypt 加盐哈希。
   * 失败一律返回 null，不区分"账号不存在 / 密码错误 / 用户禁用"，避免账号枚举。
   */
  verifyCredentials(account: string, password: string): {
    id: string; account: string; name: string;
    role: 'admin' | 'hr' | 'deptmgr' | 'gm' | 'lab' | 'operator';
    perms: string[];
    dataScope: 'all' | 'dept';
    deptId?: string;
    deptName?: string;
  } | null {
    if (!account || !password) return null;
    const row = this.db.get<{ id: string; account: string; name: string; role_ids: string; status: string; password_hash: string | null; dept_id: string | null }>(
      'SELECT id, account, name, role_ids, status, password_hash, dept_id FROM admin_user WHERE account = ?',
      account,
    );
    if (!row || row.status !== 'enabled' || !row.password_hash) return null;
    const [salt, hash] = row.password_hash.split(':');
    if (!salt || !hash) return null;
    const calc = scryptSync(password, salt, 32);
    const expect = Buffer.from(hash, 'hex');
    if (calc.length !== expect.length || !timingSafeEqual(calc, expect)) return null;
    return this.activeUser(row.id);
  }

  startSession(id: string, exp: number) {
    const sid = randomUUID();
    this.db.run('DELETE FROM admin_session WHERE exp <= ?', Math.floor(Date.now() / 1000));
    this.db.run('INSERT INTO admin_session VALUES (?, ?, ?)', sid, id, exp);
    return sid;
  }

  endSession(sid: string) {
    this.db.run('DELETE FROM admin_session WHERE sid = ?', sid);
  }

  sessionUser(id: string, sid: string) {
    if (!this.db.get('SELECT sid FROM admin_session WHERE user_id = ? AND sid = ? AND exp > ?', id, sid, Math.floor(Date.now() / 1000))) return null;
    return this.activeUser(id);
  }

  private activeUser(id: string): {
    id: string; account: string; name: string;
    role: 'admin' | 'hr' | 'deptmgr' | 'gm' | 'lab' | 'operator';
    perms: string[];
    dataScope: 'all' | 'dept';
    deptId?: string;
    deptName?: string;
  } | null {
    const row = this.db.get<{ id: string; account: string; name: string; role_ids: string; dept_id: string | null }>(
      "SELECT id, account, name, role_ids, dept_id FROM admin_user WHERE id = ? AND status = 'enabled'", id);
    if (!row) return null;
    const roleIds: string[] = [];
    const perms = new Set<string>();
    let dataScope: 'all' | 'dept' = 'all';
    for (const rid of parseIds(row.role_ids)) {
      const role = this.db.get<{ perms: string; data_scope: string | null }>("SELECT perms, data_scope FROM admin_role WHERE id = ? AND status = 'enabled'", rid);
      if (!role) continue;
      roleIds.push(rid);
      for (const p of parseIds(role.perms)) perms.add(p);
      // 多角色取最严：只要有一个角色是"本部门"，就按本部门算
      if (role.data_scope === 'dept') dataScope = 'dept';
    }
    if (!roleIds.length) return null;
    // 角色决定会话能进哪个域。这里必须显式白名单：
    // 旧写法是「不是 r-hr 就当 admin」，等于把 r-duty / r-hse / r-shift 这些站点角色
    // 全部升格成超级管理员——值班员能删员工、能看审计，这是售卖前必须堵的洞。
    const role: 'admin' | 'hr' | 'deptmgr' | 'gm' | 'lab' | 'operator' = roleIds.includes('r-admin')
      ? 'admin'
      : roleIds.includes('r-hr')
        ? 'hr'
        : roleIds.includes('r-deptmgr')
          ? 'deptmgr'
          : roleIds.includes('r-gm')
            ? 'gm'
            : roleIds.includes('r-lab') || (perms.has('admin:console') && perms.has('lims:entrust'))
              ? 'lab'
              : 'operator';
    const deptId = dataScope === 'dept' ? (row.dept_id ?? '__none__') : undefined;
    const deptName = deptId
      ? (this.db.get<{ name: string }>('SELECT name FROM hr_department WHERE id = ?', deptId)?.name ?? '未绑定部门')
      : undefined;
    return { id: row.id, account: row.account, name: row.name, role, perms: [...perms], dataScope, deptId, deptName };
  }

  audit(actor: string, action: string, targetType: string, targetId: string, params: unknown, result: string, ip = '-') {
    this.db.run(
      'INSERT INTO admin_audit (id, actor, action, target_type, target_id, params, result, ip, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      randomUUID(), actor, action, targetType, targetId, JSON.stringify(params ?? {}), result, ip, nowDb(),
    );
  }

  /**
   * 后台首屏数据。
   * 登录人取自会话：多账号演示时右上角写死"系统管理员"会让"提交人不能审自己"
   * 这条规则在界面上看不出所以然。
   */
  bootstrap(
    roleCode = 'admin',
    viewer?: { sub?: string; name?: string; perms?: string[]; dataScope?: string; deptId?: string; deptName?: string },
    product: 'ssai' | 'lims' = 'ssai',
  ) {
    // 菜单以会话权限为准：部门主管这类角色的 code 和 role 不是一一对应，
    // 再按 role 反查角色表会把菜单放大成全集。
    const role = this.db.get<{ perms: string }>('SELECT perms FROM admin_role WHERE code = ?', roleCode);
    const perms = new Set<string>(
      Array.isArray(viewer?.perms) ? viewer!.perms! : role ? (JSON.parse(role.perms) as string[]) : allPerms(),
    );
    // 两个产品各自出菜单：SSAI 中台不出 LIMS 域；LIMS 只出 LIMS 域 + 共用的系统管理（用户/角色/字典/日志），并归入"系统设置"分组
    const systemDomain = DOMAINS.find((d) => d.key === 'system')!;
    const source = product === 'lims'
      ? [...LIMS_DOMAIN.menus, ...systemDomain.menus.map((m) => ({ ...m, group: '系统设置', path: m.path.replace('/admin/system/', '/admin/lims/system/') }))]
      : DOMAINS.filter((d) => d.key !== 'lims').flatMap((d) => d.menus);
    const menus = source.filter((m) => perms.has(m.perm));
    const groups = [...new Set(menus.map((m) => m.group))];
    const menuTree = groups.map((g) => ({ group: g, items: menus.filter((m) => m.group === g) }));
    const dicts: Record<string, Array<{ value: string; label: string; color?: string }>> = {};
    for (const d of DOMAINS) for (const dict of d.dictionaries) dicts[dict.key] = dict.items;
    return {
      product,
      productName: product === 'lims' ? '屏智 LIMS 实验室信息管理系统' : 'Smart-Screen-AI 工业可视化中台',
      user: {
        id: viewer?.sub ?? 'u-admin',
        name: viewer?.name ?? '系统管理员',
        role: roleCode,
        perms: [...perms],
        // 前端据此显示"数据范围：XX部"，并锁掉跨部门筛选
        dataScope: viewer?.dataScope ?? 'all',
        deptId: viewer?.deptId ?? '',
        deptName: viewer?.deptName ?? '',
      },
      menuTree,
      limsCatalog: product === 'lims' ? LIMS_MENU_CATALOG : undefined,
      domains: DOMAINS,
      dicts,
      counts: this.counts(),
    };
  }

  counts() {
    const today = nowDb().slice(0, 10);
    const alarm = this.db.get<{ total: number; active: number; l1: number; today: number }>(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
              SUM(CASE WHEN level = 'L1' THEN 1 ELSE 0 END) AS l1,
              SUM(CASE WHEN substr(occur_time,1,10) = ? THEN 1 ELSE 0 END) AS today
       FROM event WHERE event_type = 'alarm'`, today) ?? { total: 0, active: 0, l1: 0, today: 0 };
    const cameras = this.db.get<{ total: number; online: number }>(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status='online' THEN 1 ELSE 0 END) AS online FROM asset WHERE asset_type='camera'`,
    ) ?? { total: 0, online: 0 };
    return { alarm, cameras };
  }

  alarms(q: Record<string, string | undefined>) {
    const page = Math.max(1, Number(q.page ?? 1) || 1);
    const pageSize = Math.min(200, Math.max(5, Number(q.pageSize ?? 20) || 20));
    const where: string[] = ["e.event_type = 'alarm'"];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => { where.push(sql); params.push(v); };
    if (q.status) add('e.status = ?', q.status);
    if (q.level) add('e.level = ?', q.level);
    if (q.typeCode) add('e.type_code = ?', q.typeCode);
    if (q.siteId) add('e.site_id = ?', q.siteId);
    if (q.from) add('e.occur_time >= ?', q.from);
    if (q.to) add('e.occur_time <= ?', q.to);
    if (q.keyword) {
      where.push('(e.id LIKE ? OR e.title LIKE ? OR e.asset_id LIKE ? OR e.point_id LIKE ?)');
      const k = `%${q.keyword}%`;
      params.push(k, k, k, k);
    }
    const total = this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM event e WHERE ${where.join(' AND ')}`, ...params)?.c ?? 0;
    const rows = this.db.all<Record<string, unknown>>(
      `SELECT e.id, e.occur_time AS occurTime, e.level, e.type_code AS typeCode, e.type_name AS typeName,
              e.title, e.trigger_value AS triggerValue, e.threshold, e.status, e.source_system AS sourceSystem,
              s.name AS siteName, a.name AS assetName, p.name AS pointName,
              e.ack_time AS ackTime, e.close_time AS closeTime, e.meta
       FROM event e
       LEFT JOIN site s ON s.id = e.site_id
       LEFT JOIN asset a ON a.id = e.asset_id
       LEFT JOIN point p ON p.id = e.point_id
       WHERE ${where.join(' AND ')}
       ORDER BY CASE e.level WHEN 'L1' THEN 0 WHEN 'L2' THEN 1 WHEN 'L3' THEN 2 ELSE 3 END,
                e.occur_time DESC
       LIMIT ? OFFSET ?`,
      ...params, pageSize, (page - 1) * pageSize,
    );
    const items = rows.map((r) => {
      const meta = safeJson(r.meta);
      return { ...r, meta: undefined, ackBy: meta.ackBy ?? null, assignee: meta.assignee ?? null, result: meta.result ?? null, suppressUntil: meta.suppressUntil ?? null };
    });
    return { items, total, page, pageSize };
  }

  alarmDetail(id: string) {
    const row = this.db.get<Record<string, unknown>>(
      `SELECT e.*, s.name AS siteName, a.name AS assetName, p.name AS pointName
       FROM event e LEFT JOIN site s ON s.id=e.site_id LEFT JOIN asset a ON a.id=e.asset_id LEFT JOIN point p ON p.id=e.point_id
       WHERE e.id = ? AND e.event_type='alarm'`, id,
    );
    if (!row) throw new NotFoundException(`报警不存在：${id}`);
    const meta = safeJson(row.meta as string);
    const similar = this.db.all<Record<string, unknown>>(
      `SELECT id, occur_time AS occurTime, level, status FROM event WHERE event_type='alarm' AND type_code = ? AND id <> ? ORDER BY occur_time DESC LIMIT 5`,
      row.type_code, id,
    );
    return {
      ...row, meta: undefined, ackBy: meta.ackBy ?? null, assignee: meta.assignee ?? null, result: meta.result ?? null,
      suppressUntil: meta.suppressUntil ?? null, similar, notify: this.db.all(
        'SELECT channel, target, status, sent_at AS sentAt, content FROM notify_record WHERE alarm_id = ? ORDER BY sent_at DESC LIMIT 6', id),
    };
  }

  action(id: string, body: { action: string; note?: string; actor?: string; assignee?: string; minutes?: number }) {
    const row = this.db.get<Record<string, unknown>>(`SELECT * FROM event WHERE id = ? AND event_type='alarm'`, id);
    if (!row) throw new NotFoundException(`报警不存在：${id}`);
    const actor = body.actor || 'admin';
    const meta = safeJson(row.meta as string);
    const action = body.action;
    const def = ALARM_DOMAIN.actions.find((a) => a.key === action);
    if (!def) throw new BadRequestException(`不支持的动作：${action}`);
    const from = String(row.status);
    const visible = def.visibleIn ?? [];
    if (visible.length && !visible.includes(from)) throw new BadRequestException(`当前状态 ${from} 不允许「${def.label}」`);
    if (def.requireNote && !body.note?.trim()) throw new BadRequestException(`「${def.label}」必须填写说明/原因`);

    let to = from;
    if (action === 'ack') { to = 'acked'; meta.ackBy = actor; meta.ackTime = nowDb(); }
    else if (action === 'dispatch') { to = 'dispatched'; meta.assignee = body.assignee || '值班班组'; }
    else if (action === 'close') { to = 'closed'; meta.result = body.note; }
    else if (action === 'suppress') {
      to = 'suppressed';
      const minutes = Math.max(5, Math.min(24 * 60, Number(body.minutes ?? 30)));
      meta.suppressUntil = nowDb(minutes * 60_000);
      const siteName = this.db.get<{ name: string }>(`SELECT name FROM site WHERE id = ?`, row.site_id)?.name ?? String(row.site_id);
      const typeLabel = String(row.type_name ?? row.type_code);
      this.db.run('INSERT INTO alarm_suppress (id, tenant_id, scope, reason, until, created_by, status, created_at) VALUES (?,?,?,?,?,?,?,?)',
        randomUUID(), TENANT, `${siteName} · ${typeLabel}`, body.note!, meta.suppressUntil, actor, 'active', nowDb());
    }

    this.db.run(
      `UPDATE event SET status = ?, meta = ?, ack_time = CASE WHEN ?='ack' THEN ? ELSE ack_time END,
        close_time = CASE WHEN ?='close' THEN ? ELSE close_time END WHERE id = ?`,
      to, JSON.stringify(meta), action, nowDb(), action, nowDb(), id,
    );

    if (action === 'dispatch' || action === 'ack') {
      this.db.run('INSERT INTO notify_record (id, tenant_id, alarm_id, channel, target, content, status, sent_at) VALUES (?,?,?,?,?,?,?,?)',
        randomUUID(), TENANT, id, 'inApp', body.assignee || '值班班组',
        `【${row.level}】${row.title} → ${def.label}`, 'sent', nowDb());
    }
    this.audit(actor, `alarm.${action}`, 'alarm', id, { note: body.note, assignee: body.assignee, from, to }, 'ok');
    return { ok: true, id, from, to, message: `已${def.label}` };
  }

  suppressList() {
    return this.db.all(
      `SELECT id, scope, reason, until, created_by AS createdBy, status, created_at AS createdAt FROM alarm_suppress ORDER BY created_at DESC LIMIT 50`,
    );
  }

  private roleRows() {
    return this.db.all<{ id: string; code: string; name: string; perms: string; status: string; created_at: string }>(
      'SELECT id, code, name, perms, status, created_at FROM admin_role ORDER BY created_at',
    );
  }

  private roleMemberCount(roleId: string) {
    return this.db.all<{ role_ids: string }>('SELECT role_ids FROM admin_user')
      .filter((u) => parseIds(u.role_ids).includes(roleId)).length;
  }

  users(q = '') {
    const roles = this.roleRows();
    const roleMap = new Map(roles.map((r) => [r.id, r.name]));
    const rows = this.db.all<Record<string, any>>(
      `SELECT id, account, name, org, phone, role_ids, status, created_at AS createdAt FROM admin_user ORDER BY created_at`,
    ).map((u): Record<string, any> => {
      const roleIds = parseIds(u.role_ids);
      return {
        ...u, role_ids: undefined, roleIds,
        roleNames: roleIds.map((id) => roleMap.get(id)).filter(Boolean),
        hasPassword: !!this.db.get('SELECT password_hash FROM admin_user WHERE id = ?', u.id)?.password_hash,
      };
    });
    const kw = q.trim().toLowerCase();
    if (!kw) return rows;
    return rows.filter((u) => [u.account, u.name, u.org, u.phone, u.status, u.roleNames.join(' ')]
      .some((v) => String(v ?? '').toLowerCase().includes(kw)));
  }

  private assertRoleIds(input: unknown): string[] {
    const ids = [...new Set(parseIds(input))];
    if (!ids.length) throw new BadRequestException('至少为用户分配一个角色');
    const existing = new Set(this.roleRows().map((r) => r.id));
    const missing = ids.filter((id) => !existing.has(id));
    if (missing.length) throw new BadRequestException(`角色不存在：${missing.join('、')}`);
    return ids;
  }

  private validatePassword(password: unknown) {
    const value = String(password ?? '').trim();
    if (value.length < 6 || value.length > 64) throw new BadRequestException('密码长度需为 6~64 位');
    if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) throw new BadRequestException('密码需同时包含字母和数字');
    return value;
  }

  private validatePhone(phone: unknown) {
    const value = String(phone ?? '').trim();
    if (value && !/^1[3-9]\d{9}$/.test(value)) throw new BadRequestException('手机号格式不正确');
    return value;
  }

  createUser(body: { account?: string; name?: string; org?: string; phone?: string; roleIds?: string[]; status?: string; password?: string; actor?: string }) {
    const account = String(body.account ?? '').trim();
    const name = String(body.name ?? '').trim();
    if (!/^[A-Za-z][A-Za-z0-9_.-]{2,31}$/.test(account)) throw new BadRequestException('账号需以字母开头，3~32 位字母/数字/._-');
    if (name.length < 2 || name.length > 32) throw new BadRequestException('姓名长度需为 2~32 位');
    if (this.db.get('SELECT id FROM admin_user WHERE LOWER(account) = LOWER(?)', account)) throw new BadRequestException(`账号已存在：${account}`);
    const roleIds = this.assertRoleIds(body.roleIds);
    const status = body.status === 'disabled' ? 'disabled' : 'enabled';
    const password = this.validatePassword(body.password);
    const id = `u-${randomUUID().slice(0, 8)}`;
    this.db.run(
      'INSERT INTO admin_user (id, account, name, org, phone, role_ids, status, password_hash, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      id, account, name, String(body.org ?? '').trim(), this.validatePhone(body.phone), JSON.stringify(roleIds), status, hashPassword(password), nowDb(),
    );
    this.audit(body.actor || 'admin', 'system.user.create', 'user', id, { account, name, roleIds, status }, 'ok');
    return { ok: true, id, account };
  }

  updateUser(id: string, body: { name?: string; org?: string; phone?: string; roleIds?: string[]; status?: string; actor?: string }) {
    const row = this.db.get<{ id: string; name: string; status: string; org: string; phone: string }>('SELECT id, name, status, org, phone FROM admin_user WHERE id = ?', id);
    if (!row) throw new NotFoundException(`用户不存在：${id}`);
    const name = body.name === undefined ? row.name : String(body.name).trim();
    if (name.length < 2 || name.length > 32) throw new BadRequestException('姓名长度需为 2~32 位');
    const status = body.status === undefined ? row.status : (body.status === 'disabled' ? 'disabled' : 'enabled');
    if (id === 'u-admin' && status === 'disabled') throw new BadRequestException('内置管理员不可停用');
    const roleIds = body.roleIds === undefined ? undefined : this.assertRoleIds(body.roleIds);
    if (id === 'u-admin' && roleIds && !roleIds.includes('r-admin')) throw new BadRequestException('内置管理员必须保留管理员角色');
    const currentRoleIds = parseIds(this.db.get<{ role_ids: string }>('SELECT role_ids FROM admin_user WHERE id = ?', id)?.role_ids);
    this.db.run(
      'UPDATE admin_user SET name = ?, org = ?, phone = ?, role_ids = ?, status = ? WHERE id = ?',
      name, String(body.org ?? row.org ?? '').trim(), body.phone === undefined ? row.phone : this.validatePhone(body.phone), JSON.stringify(roleIds ?? currentRoleIds), status, id,
    );
    if (status === 'disabled') this.db.run('DELETE FROM admin_session WHERE user_id = ?', id);
    this.audit(body.actor || 'admin', 'system.user.update', 'user', id, { name, roleIds: roleIds ?? currentRoleIds, status }, 'ok');
    return { ok: true, id };
  }

  deleteUser(id: string, actor = 'admin') {
    if (id === 'u-admin') throw new BadRequestException('内置管理员不可删除');
    const row = this.db.get<{ role_ids: string; status: string }>('SELECT role_ids, status FROM admin_user WHERE id = ?', id);
    if (!row) throw new NotFoundException(`用户不存在：${id}`);
    const isAdmin = parseIds(row.role_ids).includes('r-admin');
    const adminCount = this.db.all<{ id: string; role_ids: string; status: string }>("SELECT id, role_ids, status FROM admin_user WHERE status = 'enabled'")
      .filter((u) => parseIds(u.role_ids).includes('r-admin')).length;
    if (isAdmin && adminCount <= 1) throw new BadRequestException('不能删除最后一个启用中的管理员');
    this.db.run('DELETE FROM admin_user WHERE id = ?', id);
    this.audit(actor, 'system.user.delete', 'user', id, {}, 'ok');
    return { ok: true, id };
  }

  resetPassword(id: string, password: string, actor = 'admin') {
    if (!this.db.get('SELECT id FROM admin_user WHERE id = ?', id)) throw new NotFoundException(`用户不存在：${id}`);
    const value = this.validatePassword(password);
    this.db.run('UPDATE admin_user SET password_hash = ? WHERE id = ?', hashPassword(value), id);
    this.db.run('DELETE FROM admin_session WHERE user_id = ?', id);
    // 审计只记“已重置”，不记录口令本身
    this.audit(actor, 'system.user.reset_password', 'user', id, { reset: true }, 'ok');
    return { ok: true, id };
  }

  roles() {
    return this.roleRows().map((r) => ({
      id: r.id, code: r.code, name: r.name, status: r.status,
      perms: parseIds(r.perms),
      memberCount: this.roleMemberCount(r.id),
    }));
  }

  createRole(body: { code?: string; name?: string; perms?: string[]; status?: string; actor?: string }) {
    const code = String(body.code ?? '').trim();
    const name = String(body.name ?? '').trim();
    if (!/^[a-z][a-z0-9_-]{1,31}$/.test(code)) throw new BadRequestException('角色编码需为小写字母开头，2~32 位小写字母/数字/_-');
    if (name.length < 2 || name.length > 32) throw new BadRequestException('角色名称长度需为 2~32 位');
    if (this.db.get('SELECT id FROM admin_role WHERE code = ?', code)) throw new BadRequestException(`角色编码已存在：${code}`);
    const perms = this.validatePerms(body.perms);
    const id = `r-${randomUUID().slice(0, 8)}`;
    this.db.run('INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
      id, code, name, JSON.stringify(perms), body.status === 'disabled' ? 'disabled' : 'enabled', nowDb());
    this.audit(body.actor || 'admin', 'system.role.create', 'role', id, { code, name, perms }, 'ok');
    return { ok: true, id, code };
  }

  private validatePerms(input: unknown): string[] {
    const known = new Set(allPerms());
    const perms = [...new Set(parseIds(input))];
    const invalid = perms.filter((p) => !known.has(p));
    if (invalid.length) throw new BadRequestException(`未知权限码：${invalid.join('、')}`);
    if (!perms.length) throw new BadRequestException('至少勾选一个权限');
    return perms;
  }

  updateRole(id: string, body: { name?: string; perms?: string[]; status?: string; actor?: string }) {
    const row = this.db.get<{ code: string; name: string; perms: string; status: string }>(
      'SELECT code, name, perms, status FROM admin_role WHERE id = ?', id,
    );
    if (!row) throw new NotFoundException(`角色不存在：${id}`);
    if (row.code === 'admin') throw new BadRequestException('内置管理员角色不可修改，始终拥有全部权限');
    const name = body.name === undefined ? row.name : String(body.name).trim();
    if (name.length < 2 || name.length > 32) throw new BadRequestException('角色名称长度需为 2~32 位');
    const perms = body.perms === undefined ? parseIds(row.perms) : this.validatePerms(body.perms);
    const status = body.status === undefined ? row.status : (body.status === 'disabled' ? 'disabled' : 'enabled');
    this.db.run('UPDATE admin_role SET name = ?, perms = ?, status = ? WHERE id = ?', name, JSON.stringify(perms), status, id);
    this.audit(body.actor || 'admin', 'system.role.update', 'role', id, { name, perms, status }, 'ok');
    return { ok: true, id };
  }

  deleteRole(id: string, actor = 'admin') {
    const row = this.db.get<{ code: string; name: string }>('SELECT code, name FROM admin_role WHERE id = ?', id);
    if (!row) throw new NotFoundException(`角色不存在：${id}`);
    if (row.code === 'admin') throw new BadRequestException('内置管理员角色不可删除');
    const members = this.roleMemberCount(id);
    if (members > 0) throw new BadRequestException(`该角色仍有 ${members} 个用户在使用，请先调整用户角色`);
    this.db.run('DELETE FROM admin_role WHERE id = ?', id);
    this.audit(actor, 'system.role.delete', 'role', id, {}, 'ok');
    return { ok: true, id };
  }

  permissions() {
    const collect = (defs: Array<{ value: string; label: string }>) => {
      const map = new Map<string, string>();
      defs.forEach((d) => { if (!map.has(d.value)) map.set(d.value, d.label); });
      return [...map].map(([value, label]) => ({ value, label }));
    };
    const alarm = collect([
      ...ALARM_DOMAIN.menus.map((m) => ({ value: m.perm, label: m.title })),
      ...ALARM_DOMAIN.actions.map((a) => ({ value: a.perm, label: a.label })),
    ]);
    const video = collect([
      ...VIDEO_DOMAIN.menus.map((m) => ({ value: m.perm, label: m.title })),
      ...VIDEO_DOMAIN.actions.map((a) => ({ value: a.perm, label: a.label })),
    ]);
    const system = collect([
      ...DOMAINS.find((d) => d.key === 'system')!.menus.map((m) => ({ value: m.perm, label: `${m.title}（查看）` })),
      ...SYSTEM_PERMS.map(([value, label]) => ({ value, label })),
    ]);
    const device = collect([
      ...DEVICE_DOMAIN.menus.map((m) => ({ value: m.perm, label: m.title })),
      ...DEVICE_DOMAIN.actions.map((a) => ({ value: a.perm, label: a.label })),
    ]);
    return [
      { key: 'device', name: '设备接入', items: device },
      { key: 'alarm', name: '报警中心', items: alarm },
      { key: 'video', name: '视频中心', items: video },
      { key: 'system', name: '系统管理', items: system },
    ];
  }

  dicts(q = '') {
    const rows = this.db.all<Record<string, any>>(
      'SELECT id, dict_type AS dictType, label, value, color, sort_no AS sortNo FROM sys_dict ORDER BY dict_type, sort_no',
    );
    const kw = q.trim().toLowerCase();
    if (!kw) return rows;
    return rows.filter((d) => [d.dictType, d.label, d.value, d.color].some((v) => String(v ?? '').toLowerCase().includes(kw)));
  }

  createDict(body: { dictType?: string; label?: string; value?: string; color?: string; sortNo?: number; actor?: string }) {
    const dictType = String(body.dictType ?? '').trim();
    const label = String(body.label ?? '').trim();
    const value = String(body.value ?? '').trim();
    if (!/^[a-z][a-z0-9_]{1,31}$/.test(dictType)) throw new BadRequestException('字典类型需为小写字母开头，2~32 位小写字母/数字/_');
    if (!label || label.length > 24) throw new BadRequestException('字典标签需为 1~24 位');
    if (!/^[A-Za-z0-9_.:-]{1,32}$/.test(value)) throw new BadRequestException('字典值需为 1~32 位字母/数字/_.:-');
    if (this.db.get('SELECT id FROM sys_dict WHERE dict_type = ? AND value = ?', dictType, value)) throw new BadRequestException('同一字典类型下值不能重复');
    const color = DICT_COLORS.includes(String(body.color)) ? String(body.color) : '';
    const id = `d-${randomUUID().slice(0, 8)}`;
    this.db.run('INSERT INTO sys_dict (id, dict_type, label, value, color, sort_no) VALUES (?,?,?,?,?,?)',
      id, dictType, label, value, color || null, Number(body.sortNo ?? 99));
    this.audit(body.actor || 'admin', 'system.dict.create', 'dict', id, { dictType, label, value }, 'ok');
    return { ok: true, id };
  }

  updateDict(id: string, body: { label?: string; value?: string; color?: string; sortNo?: number; actor?: string }) {
    const row = this.db.get<{ id: string; dict_type: string; label: string; value: string; color: string | null; sort_no: number }>(
      'SELECT id, dict_type, label, value, color, sort_no FROM sys_dict WHERE id = ?', id,
    );
    if (!row) throw new NotFoundException(`字典项不存在：${id}`);
    const label = body.label === undefined ? row.label : String(body.label).trim();
    const value = body.value === undefined ? row.value : String(body.value).trim();
    if (!label || label.length > 24) throw new BadRequestException('字典标签需为 1~24 位');
    if (!/^[A-Za-z0-9_.:-]{1,32}$/.test(value)) throw new BadRequestException('字典值需为 1~32 位字母/数字/_.:-');
    if (value !== row.value && this.db.get('SELECT id FROM sys_dict WHERE dict_type = ? AND value = ?', row.dict_type, value)) {
      throw new BadRequestException('同一字典类型下值不能重复');
    }
    const color = body.color === undefined ? (row.color ?? '') : (DICT_COLORS.includes(body.color) ? body.color : '');
    this.db.run('UPDATE sys_dict SET label = ?, value = ?, color = ?, sort_no = ? WHERE id = ?',
      label, value, color || null, Number(body.sortNo ?? row.sort_no ?? 0), id);
    this.audit(body.actor || 'admin', 'system.dict.update', 'dict', id, { dictType: row.dict_type, label, value }, 'ok');
    return { ok: true, id };
  }

  deleteDict(id: string, actor = 'admin') {
    const row = this.db.get<{ dict_type: string; value: string }>('SELECT dict_type, value FROM sys_dict WHERE id = ?', id);
    if (!row) throw new NotFoundException(`字典项不存在：${id}`);
    this.db.run('DELETE FROM sys_dict WHERE id = ?', id);
    this.audit(actor, 'system.dict.delete', 'dict', id, { dictType: row.dict_type, value: row.value }, 'ok');
    return { ok: true, id };
  }

  configs() {
    return this.db.all('SELECT config_key AS key, config_value AS value, label, grp, updated_at AS updatedAt FROM sys_config ORDER BY grp, config_key');
  }

  saveConfig(key: string, value: string, actor = 'admin') {
    const row = this.db.get(`SELECT config_key FROM sys_config WHERE config_key = ?`, key);
    if (!row) throw new NotFoundException(`配置不存在：${key}`);
    if (String(value).length > 200) throw new BadRequestException('配置值不能超过 200 字符');
    this.db.run('UPDATE sys_config SET config_value = ?, updated_at = ? WHERE config_key = ?', value, nowDb(), key);
    this.audit(actor, 'system.config.update', 'config', key, { value }, 'ok');
    return { ok: true };
  }

  auditList(q: Record<string, string | undefined>) {
    const page = Math.max(1, Number(q.page ?? 1) || 1);
    const pageSize = Math.min(200, Math.max(10, Number(q.pageSize ?? 30) || 30));
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.actor) { where.push('actor LIKE ?'); params.push(`%${q.actor}%`); }
    if (q.action) { where.push('action LIKE ?'); params.push(`%${q.action}%`); }
    if (q.targetType) { where.push('target_type = ?'); params.push(q.targetType); }
    if (q.result) { where.push('result = ?'); params.push(q.result); }
    if (q.from) { where.push('created_at >= ?'); params.push(q.from); }
    if (q.to) { where.push('created_at <= ?'); params.push(q.to); }
    if (q.keyword) {
      where.push('(actor LIKE ? OR action LIKE ? OR target_id LIKE ? OR params LIKE ?)');
      const k = `%${q.keyword}%`; params.push(k, k, k, k);
    }
    const sqlWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM admin_audit ${sqlWhere}`, ...params)?.c ?? 0;
    const items = this.db.all(
      `SELECT id, actor, action, target_type AS targetType, target_id AS targetId, params, result, ip, created_at AS createdAt
       FROM admin_audit ${sqlWhere} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      ...params, pageSize, (page - 1) * pageSize,
    );
    return { items, total, page, pageSize };
  }

  cameras() {
    const rows = this.db.all<Record<string, unknown>>(
      `SELECT a.id, a.name, s.name AS siteName, a.status, a.health, a.vendor,
              v.webrtc, v.hls, v.flv, v.mp4, v.preferred
       FROM asset a LEFT JOIN site s ON s.id = a.site_id
       LEFT JOIN video_stream v ON v.camera_id = a.id
       WHERE a.asset_type = 'camera' ORDER BY a.id`,
    );
    const LABEL: Record<string, string> = { webrtc: 'WebRTC', hls: 'HLS', flv: 'FLV', mp4: 'MP4' };
    return rows.map((r, i) => {
      const streams = {
        webrtc: String(r.webrtc ?? ''), hls: String(r.hls ?? ''),
        flv: String(r.flv ?? ''), mp4: String(r.mp4 ?? ''),
      };
      const configured = (Object.keys(streams) as Array<keyof typeof streams>).filter((k) => streams[k]);
      const preferred = String(r.preferred ?? '').split(',').map((x) => x.trim()).filter((x) => x && streams[x as keyof typeof streams]);
      return {
        ...r,
        streams,
        protocols: configured.map((k) => LABEL[k]).join(' / ') || '未配置',
        preferred,
        stream: r.status === 'online' ? (configured.length ? 'H.264 1080P' : '未配置') : '—',
        latency: r.status === 'online' ? 40 + (i % 5) * 12 : null,
        record: '7 天',
        aiCap: i % 2 ? '周界入侵 / 安全帽' : '烟火识别',
      };
    });
  }

  updateStreams(id: string, body: { webrtc?: string; hls?: string; flv?: string; mp4?: string; preferred?: string; actor?: string }) {
    const cam = this.db.get<{ id: string }>(`SELECT id FROM asset WHERE id = ? AND asset_type = 'camera'`, id);
    if (!cam) throw new NotFoundException(`视频点位不存在：${id}`);
    const streams: Record<string, string> = { webrtc: '', hls: '', flv: '', mp4: '' };
    for (const key of Object.keys(streams)) {
      const raw = String((body as Record<string, unknown>)[key] ?? '').trim();
      if (!raw) continue;
      const ok = raw.startsWith('/') || /^https?:\/\//i.test(raw) || /^wss?:\/\//i.test(raw) || (key === 'webrtc' && /^webrtc:\/\//i.test(raw));
      if (!ok) throw new BadRequestException(`${key} 地址不合法：只支持 http(s)/ws(s)/相对路径${key === 'webrtc' ? '/webrtc://' : ''}`);
      streams[key] = raw;
    }
    const configured = Object.keys(streams).filter((k) => streams[k]);
    if (!configured.length) throw new BadRequestException('至少配置一种流地址');
    const wanted = String(body.preferred ?? configured.join(','))
      .split(',').map((x) => x.trim()).filter((x) => configured.includes(x));
    const preferred = wanted.length ? wanted : configured;
    this.db.run(
      `INSERT INTO video_stream (camera_id, webrtc, hls, flv, mp4, preferred, updated_at) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(camera_id) DO UPDATE SET webrtc=excluded.webrtc, hls=excluded.hls, flv=excluded.flv, mp4=excluded.mp4, preferred=excluded.preferred, updated_at=excluded.updated_at`,
      id, streams.webrtc, streams.hls, streams.flv, streams.mp4, preferred.join(','), nowDb(),
    );
    this.audit(body.actor || 'admin', 'video.stream.update', 'camera', id, { protocols: configured, preferred }, 'ok');
    return { ok: true, id, streams, preferred };
  }

  help() {
    return DOMAINS.map((d) => ({
      key: d.key, name: d.name, status: d.status, summary: d.summary,
      sections: d.help, fields: d.fields, workflow: d.workflow, notify: d.notify, sources: d.sources,
    }));
  }

  videoDomain() { return VIDEO_DOMAIN; }
}

function safeJson(v: unknown): Record<string, any> {
  if (!v || typeof v !== 'string') return {};
  try { return JSON.parse(v); } catch { return {}; }
}
