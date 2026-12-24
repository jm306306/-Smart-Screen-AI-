import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';

/**
 * 智慧校园 · 安防事件处置闭环
 *
 * 闭环不是"再画一张事件表"，而是让同一条事件在三个地方是同一份数据：
 *   大屏（安防页事件表 / 首页实时事件） ← 读 event 表
 *   后台（报警中心 确认 / 派工 / 关闭）  → 写 event 表（状态机 + 通知 + 审计）
 *   复盘（今日事件数 / 处置率 / 平均处置时长）← 从 event 表统计
 *
 * 因此这里不另建一张"校园事件表"：直接复用平台 event 表（source_system=CAMPUS-DEMO），
 * 后台报警中心的 ack / dispatch / close 动作天然作用于它，大屏轮询就能看到状态流转。
 */
const TENANT = 'local-bjgd';
const SOURCE = 'CAMPUS-DEMO';

/** 校园场景点位：报警中心按 site 展示，必须与事件里的 site_id 对应 */
const SITES: Array<[string, string, number, number]> = [
  ['CP-WEST', '西门', 116.349089, 39.959793],
  ['CP-SOUTH', '南门', 116.351834, 39.956861],
  ['CP-XWEST', '小西门', 116.355215, 39.957926],
  ['CP-FENCE', '西侧周界 4 区', 116.3492, 39.9585],
  ['CP-CANTEEN', '综合食堂', 116.350393, 39.962598],
  ['CP-LAB', '科研楼实验区', 116.352898, 39.962722],
];

const ASSETS: Array<[string, string, string, string]> = [
  ['CA-WEST-G3', 'CP-WEST', '西门 3 号人脸闸机', 'face-gate'],
  ['CA-WEST-G1', 'CP-WEST', '西门 1 号人脸闸机', 'face-gate'],
  ['CA-SOUTH-L1', 'CP-SOUTH', '南门临停车道', 'barrier'],
  ['CA-XWEST-G1', 'CP-XWEST', '小西门闸机', 'face-gate'],
  ['CA-FENCE-4', 'CP-FENCE', '周界 4 区双鉴探测器', 'perimeter'],
  ['CA-CANTEEN-S2', 'CP-CANTEEN', '综合食堂 2 层烟感', 'smoke'],
  ['CA-LAB-HVAC', 'CP-LAB', '科研楼空调主机', 'hvac'],
];

/**
 * 12 起今日事件：门禁异常 5 / 滞留 3 / 周界 2 / 消防 2，合计必须等于 T.events。
 * 状态分布刻意对齐"处置率 91.7%"：1 起待处置 + 11 起已受理及以上（已接单/处置中/已归档）。
 */
const EVENTS: Array<[string, string, string, string, string, string, string, string, string]> = [
  // 时刻, level, 类别, 具体事件, siteId, assetId, 标题, status, typeCode
  ['09:46', 'L2', '门禁异常', '尾随进入', 'CP-WEST', 'CA-WEST-G3', '西门 3 号闸机检测到尾随进入', 'active', 'TAILGATING'],
  ['09:12', 'L2', '周界', '围栏触发', 'CP-FENCE', 'CA-FENCE-4', '西侧周界 4 区围栏触发', 'dispatched', 'PERIMETER_INTRUSION'],
  ['08:52', 'L2', '门禁异常', '非授权进入', 'CP-WEST', 'CA-WEST-G1', '西门 1 号闸机非授权人员进入', 'acked', 'UNAUTHORIZED'],
  ['08:31', 'L2', '门禁异常', '非授权进入', 'CP-XWEST', 'CA-XWEST-G1', '小西门非授权人员进入', 'dispatched', 'UNAUTHORIZED'],
  ['08:06', 'L1', '消防', '烟感告警', 'CP-CANTEEN', 'CA-CANTEEN-S2', '综合食堂 2 层烟感告警', 'closed', 'SMOKE_FIRE'],
  ['07:48', 'L3', '门禁异常', '临停超时', 'CP-SOUTH', 'CA-SOUTH-L1', '南门车行道闸临停超时 42 分钟', 'closed', 'PARKING_OVERTIME'],
  ['07:32', 'L3', '滞留', '人员滞留', 'CP-LAB', 'CA-LAB-HVAC', '科研楼实验区人员滞留 18 分钟', 'closed', 'LOITERING'],
  ['07:05', 'L3', '滞留', '人员滞留', 'CP-CANTEEN', 'CA-CANTEEN-S2', '综合食堂后场人员滞留 12 分钟', 'closed', 'LOITERING'],
  ['06:52', 'L2', '门禁异常', '尾随进入', 'CP-WEST', 'CA-WEST-G1', '西门 1 号闸机检测到尾随进入', 'closed', 'TAILGATING'],
  ['06:31', 'L3', '滞留', '人员滞留', 'CP-FENCE', 'CA-FENCE-4', '西侧周界 4 区人员滞留 9 分钟', 'closed', 'LOITERING'],
  ['06:12', 'L2', '周界', '围栏触发', 'CP-FENCE', 'CA-FENCE-4', '西侧周界 4 区树枝遮挡误报', 'closed', 'PERIMETER_INTRUSION'],
  ['05:48', 'L1', '消防', '烟感告警', 'CP-CANTEEN', 'CA-CANTEEN-S2', '综合食堂 3 层烟道温度异常', 'closed', 'SMOKE_FIRE'],
];

/** event 表统一存 UTC 文本，大屏按北京时间显示 */
function beijingHm(utc: string): string {
  if (!utc) return '';
  const d = new Date(`${utc.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return utc.slice(11, 16);
  return d.toLocaleTimeString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' }).slice(0, 5);
}

const STATUS_TEXT: Record<string, string> = {
  active: '待处置',
  acked: '已接单',
  dispatched: '处置中',
  closed: '已归档',
  suppressed: '已屏蔽',
};

/** 已受理及以上算"处置中或已处置"，用于处置率口径（与 NAV2 的 91.7% 对齐） */
const HANDLED = new Set(['acked', 'dispatched', 'closed']);

@Injectable()
export class CampusSecurityService implements OnModuleInit {
  private readonly logger = new Logger('CampusSecurity');

  constructor(private readonly db: DatabaseService) {}

  onModuleInit(): void {
    this.seed();
  }

  /** 幂等种子：没有 CAMPUS-DEMO 事件才写入，不覆盖后台已经改过的状态 */
  private seed(): void {
    const exists = this.db.get<{ c: number }>(
      'SELECT COUNT(*) AS c FROM event WHERE source_system = ?',
      SOURCE,
    )?.c ?? 0;
    if (Number(exists) > 0) return;

    for (const [id, name, lng, lat] of SITES) {
      this.db.run(
        'INSERT OR IGNORE INTO site (id, tenant_id, org_id, name, code, site_type, lng, lat, status, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        id, TENANT, 'org-campus', name, id, 'campus', lng, lat, 'normal', new Date().toISOString(),
      );
    }
    for (const [id, siteId, name, type] of ASSETS) {
      this.db.run(
        'INSERT OR IGNORE INTO asset (id, tenant_id, site_id, name, code, asset_type, status, updated_at) VALUES (?,?,?,?,?,?,?,?)',
        id, TENANT, siteId, name, id, type, 'online', new Date().toISOString(),
      );
    }

    const now = Date.now();
    EVENTS.forEach(([at, level, category, typeName, siteId, assetId, title, status, typeCode], i) => {
      const [hh, mm] = at.split(':').map(Number);
      const occur = new Date(`${CampusSecurityService.BIZ_DATE}T00:00:00+08:00`);
      occur.setHours(hh, mm, 0, 0);
      const occurIso = occur.toISOString();
      const ackAt = status === 'active' ? null : new Date(occur.getTime() + (3 + i) * 60_000).toISOString();
      const closeAt = status === 'closed' ? new Date(occur.getTime() + (26 + i * 4) * 60_000).toISOString() : null;
      this.db.run(
        'INSERT OR IGNORE INTO event (id, tenant_id, event_type, site_id, asset_id, point_id, level, type_code, type_name, status, occur_time, ack_time, close_time, title, detail, trigger_value, threshold, source_system, dedup_key, meta) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        `AL-BUPT-${String(i + 1).padStart(4, '0')}`, TENANT, 'alarm', siteId, assetId, null, level, typeCode,
        category, status, occurIso, ackAt, closeAt, title,
        `${category} · ${SITES.find((s) => s[0] === siteId)?.[1] ?? siteId}`,
        null, typeName, SOURCE, `bupt-${i}`, JSON.stringify({ campus: true, at, category, event: typeName }),
      );
    });
    this.logger.log(`campus security seeded: ${EVENTS.length} events (base=${now})`);
  }

  /** 大屏事件表：按发生时间倒序，带中文状态与位置名 */
  list(limit = 12) {
    const rows = this.db.all<Record<string, unknown>>(
      `SELECT e.id, e.occur_time AS occurTime, e.level, e.type_code AS category, e.meta,
              e.type_name AS typeName, e.status, e.title, s.name AS siteName, a.name AS assetName
       FROM event e LEFT JOIN site s ON s.id = e.site_id LEFT JOIN asset a ON a.id = e.asset_id
       WHERE e.event_type = 'alarm' AND e.source_system = ?
       ORDER BY e.occur_time DESC LIMIT ?`,
      SOURCE, Math.min(50, Math.max(1, limit)),
    );
    const items = rows.map((r) => {
      const status = String(r.status);
      let event = '';
      let at = '';
      try {
        const meta = JSON.parse(String(r.meta ?? '{}')) as { event?: string; at?: string };
        event = meta.event ?? '';
        at = meta.at ?? '';
      } catch {
        /* meta 坏了不影响主字段 */
      }
      return {
        at: at || beijingHm(String(r.occurTime ?? '')),
        where: String(r.siteName ?? '—'),
        what: event || String(r.typeName ?? r.title ?? '事件'),
        status: STATUS_TEXT[status] ?? status,
        level: r.level === 'L1' ? '严重' : r.level === 'L2' ? '报警' : r.level === 'L3' ? '提示' : '记录',
        raw: status,
        id: r.id,
      };
    });
    return { code: 200, data: { items, list: items } };
  }

  /** 复盘口径：全部由 event 表算，后台处置后下一次轮询就变 */
  summary() {
    const rows = this.db.all<{ status: string; type_name: string; occur_time: string; ack_time: string | null; close_time: string | null }>(
      `SELECT status, type_name, occur_time, ack_time, close_time FROM event
       WHERE event_type = 'alarm' AND source_system = ?`,
      SOURCE,
    );
    const total = rows.length;
    const handled = rows.filter((r) => HANDLED.has(r.status)).length;
    const closed = rows.filter((r) => r.status === 'closed').length;
    const opened = rows.filter((r) => r.status === 'active').length;
    const durations = rows
      .filter((r) => r.close_time && r.ack_time)
      .map((r) => (new Date(r.close_time as string).getTime() - new Date(r.occur_time).getTime()) / 60_000)
      .filter((n) => Number.isFinite(n) && n > 0);
    const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
    const byType = new Map<string, number>();
    for (const r of rows) byType.set(r.type_name, (byType.get(r.type_name) ?? 0) + 1);
    const rate = total ? Math.round((handled / total) * 1000) / 10 : 0;
    return {
      total,
      handled,
      closed,
      opened,
      rate,
      avgMinutes: Math.round(avg * 10) / 10,
      byType: [...byType.entries()].map(([name, value]) => ({ name, value })),
      // 大屏 FreeStatCard 可直接绑本接口，不必再套一层 analytics
      items: [
        { label: '今日告警', value: `${total}`, unit: '起' },
        { label: '待处置', value: `${opened}`, unit: '起' },
        { label: '处置率', value: `${rate}%` },
      ],
      categories: [...byType.keys()],
    };
  }

  static readonly BIZ_DATE = '2026-12-24';
}
