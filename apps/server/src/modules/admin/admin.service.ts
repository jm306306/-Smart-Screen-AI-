import { Injectable, OnModuleInit, BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../data-platform/db/database.service';
import { DOMAINS, allMenus, allPerms, ALARM_DOMAIN, VIDEO_DOMAIN } from './domains';

const TENANT = 'local-bjgd';
const HOUR = 3600_000;

function nowDb(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString().slice(0, 19).replace('T', ' ');
}

const ADMIN_SCHEMA = `
CREATE TABLE IF NOT EXISTS admin_user (
  id TEXT PRIMARY KEY, account TEXT NOT NULL, name TEXT NOT NULL, org TEXT,
  phone TEXT, role_ids TEXT, status TEXT DEFAULT 'enabled', created_at TEXT NOT NULL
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
    this.normalizeAlarmStatus();
    this.seedAdmin();
    this.seedChemical();
    this.seedVideoCameras();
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

    this.db.run('INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
      'r-admin', 'admin', '系统管理员', perms, 'enabled', nowDb());
    this.db.run('INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
      'r-duty', 'duty', '值班员', JSON.stringify(['alarm:list', 'alarm:ack', 'alarm:dispatch', 'alarm:record', 'alarm:export', 'video:list', 'video:preview']), 'enabled', nowDb());
    this.db.run('INSERT INTO admin_role (id, code, name, perms, status, created_at) VALUES (?,?,?,?,?,?)',
      'r-hse', 'hse', 'HSE 安全员', JSON.stringify(['alarm:list', 'alarm:ack', 'alarm:close', 'alarm:suppress', 'alarm:record', 'alarm:rule', 'system:audit']), 'enabled', nowDb());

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

  audit(actor: string, action: string, targetType: string, targetId: string, params: unknown, result: string, ip = '-') {
    this.db.run(
      'INSERT INTO admin_audit (id, actor, action, target_type, target_id, params, result, ip, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      randomUUID(), actor, action, targetType, targetId, JSON.stringify(params ?? {}), result, ip, nowDb(),
    );
  }

  bootstrap(roleCode = 'admin') {
    const role = this.db.get<{ perms: string }>('SELECT perms FROM admin_role WHERE code = ?', roleCode);
    const perms = new Set<string>(role ? (JSON.parse(role.perms) as string[]) : allPerms());
    const menus = allMenus().filter((m) => perms.has(m.perm));
    const groups = [...new Set(menus.map((m) => m.group))];
    const menuTree = groups.map((g) => ({ group: g, items: menus.filter((m) => m.group === g) }));
    const dicts: Record<string, Array<{ value: string; label: string; color?: string }>> = {};
    for (const d of DOMAINS) for (const dict of d.dictionaries) dicts[dict.key] = dict.items;
    return {
      productName: 'Smart-Screen-AI 工业可视化中台',
      user: { id: 'u-admin', name: '系统管理员', role: roleCode, perms: [...perms] },
      menuTree,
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

  users() {
    return this.db.all(`SELECT id, account, name, org, phone, status, created_at AS createdAt FROM admin_user ORDER BY created_at`);
  }

  roles() {
    return this.db.all<{ id: string; code: string; name: string; perms: string; status: string }>(
      'SELECT id, code, name, perms, status FROM admin_role ORDER BY created_at',
    ).map((r) => ({ ...r, perms: JSON.parse(r.perms || '[]') as string[] }));
  }

  dicts() {
    return this.db.all('SELECT id, dict_type AS dictType, label, value, color, sort_no AS sortNo FROM sys_dict ORDER BY dict_type, sort_no');
  }

  configs() {
    return this.db.all('SELECT config_key AS key, config_value AS value, label, grp, updated_at AS updatedAt FROM sys_config ORDER BY grp, config_key');
  }

  saveConfig(key: string, value: string, actor = 'admin') {
    const row = this.db.get(`SELECT config_key FROM sys_config WHERE config_key = ?`, key);
    if (!row) throw new NotFoundException(`配置不存在：${key}`);
    this.db.run('UPDATE sys_config SET config_value = ?, updated_at = ? WHERE config_key = ?', value, nowDb(), key);
    this.audit(actor, 'system.config.update', 'config', key, { value }, 'ok');
    return { ok: true };
  }

  auditList(q: Record<string, string | undefined>) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.actor) { where.push('actor LIKE ?'); params.push(`%${q.actor}%`); }
    if (q.action) { where.push('action LIKE ?'); params.push(`%${q.action}%`); }
    if (q.targetType) { where.push('target_type = ?'); params.push(q.targetType); }
    const sql = `SELECT id, actor, action, target_type AS targetType, target_id AS targetId, params, result, ip, created_at AS createdAt
                 FROM admin_audit ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC LIMIT 200`;
    return this.db.all(sql, ...params);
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
