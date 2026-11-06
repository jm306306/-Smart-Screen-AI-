import type { DatabaseSync } from 'node:sqlite';
import { toDbTime } from './time.util';

/**
 * 基准库示例数据：北京管道 7 站 20 设备 40 测点 300 条报警。
 * 数据为确定性生成（固定随机种子），保证每次 seed 结果一致、评测可复现。
 */

const TENANT = 'local-bjgd';
const ORG = 'org-bjgd';
const HOUR = 60 * 60 * 1000;

let rndState = 20260917;
function rnd(): number {
  rndState = (rndState * 1103515245 + 12345) % 2147483648;
  return rndState / 2147483648;
}
function pick<T>(arr: T[]): T {
  return arr[Math.floor(rnd() * arr.length)];
}

interface SiteSeed {
  id: string;
  name: string;
  code: string;
  type: string;
  lng: number;
  lat: number;
  address: string;
}

const SITES: SiteSeed[] = [
  { id: 'S0231', name: '永乐站', code: 'YONGLE', type: 'station', lng: 116.402, lat: 39.702, address: '北京市通州区永乐店' },
  { id: 'S0232', name: '采气四厂', code: 'CQ4', type: 'plant', lng: 116.201, lat: 39.851, address: '北京市大兴区采气四厂' },
  { id: 'S0233', name: '亦庄站', code: 'YIZHUANG', type: 'station', lng: 116.506, lat: 39.753, address: '北京市大兴区亦庄' },
  { id: 'S0234', name: '琉璃河站', code: 'LIULIHE', type: 'station', lng: 116.052, lat: 39.621, address: '北京市房山区琉璃河' },
  { id: 'S0235', name: '良乡站', code: 'LIANGXIANG', type: 'station', lng: 116.152, lat: 39.705, address: '北京市房山区良乡' },
  { id: 'S0236', name: '衙门口站', code: 'YAMENKOU', type: 'station', lng: 116.281, lat: 39.884, address: '北京市石景山区衙门口' },
  { id: 'S0237', name: '次渠站', code: 'CIQU', type: 'station', lng: 116.561, lat: 39.802, address: '北京市通州区次渠' },
];

const LINKS: Array<[string, string, string, string, string, number, string]> = [
  // linkId, from, to, type, name, capacity(万方/日), direction
  ['L-01', 'S0232', 'S0231', 'pipeline', '采气四厂—永乐输气干线', 120, 'forward'],
  ['L-02', 'S0231', 'S0233', 'pipeline', '永乐—亦庄输气干线', 120, 'forward'],
  ['L-03', 'S0233', 'S0237', 'pipeline', '亦庄—次渠分输支线', 30, 'forward'],
  ['L-04', 'S0233', 'S0234', 'pipeline', '亦庄—琉璃河输气干线', 90, 'forward'],
  ['L-05', 'S0234', 'S0235', 'pipeline', '琉璃河—良乡输气干线', 90, 'forward'],
  ['L-06', 'S0235', 'S0236', 'pipeline', '良乡—衙门口输气干线', 80, 'forward'],
];

const ASSETS: Array<[string, string, string, string, string, number]> = [
  // id, siteId, name, type, vendor, health
  ['A-101', 'S0231', '1#压缩机组', 'compressor', 'GE', 92],
  ['A-102', 'S0231', '2#压缩机组', 'compressor', 'GE', 78],
  ['A-103', 'S0231', '计量橇', 'meter', 'Emerson', 95],
  ['A-104', 'S0231', '进站调节阀', 'valve', 'Fisher', 88],
  ['A-105', 'S0231', '站区摄像头', 'camera', 'Hikvision', 99],
  ['A-106', 'S0232', '脱水装置', 'separator', '中石油装备', 85],
  ['A-107', 'S0232', '计量橇', 'meter', 'Emerson', 94],
  ['A-108', 'S0232', '3#压缩机', 'compressor', 'GE', 90],
  ['A-109', 'S0233', '调压阀', 'valve', 'Fisher', 72],
  ['A-110', 'S0233', '计量橇', 'meter', 'Emerson', 96],
  ['A-111', 'S0233', 'UPS', 'ups', 'APC', 97],
  ['A-112', 'S0234', '清管器', 'pig', 'Rosemount', 83],
  ['A-113', 'S0234', '干线截断阀', 'valve', 'Fisher', 86],
  ['A-114', 'S0234', '站区摄像头', 'camera', 'Hikvision', 98],
  ['A-115', 'S0235', '阀室阀', 'valve', 'Fisher', 81],
  ['A-116', 'S0235', '计量橇', 'meter', 'Emerson', 93],
  ['A-117', 'S0236', '末站调压阀', 'valve', 'Fisher', 76],
  ['A-118', 'S0236', '计量橇', 'meter', 'Emerson', 95],
  ['A-119', 'S0237', '分输阀', 'valve', 'Fisher', 89],
  ['A-120', 'S0237', '计量橇', 'meter', 'Emerson', 94],
];

const POINT_SPEC: Record<string, Array<[string, string, number, number]>> = {
  compressor: [
    ['vibration', 'mm/s', 0, 7.1],
    ['pressure', 'MPa', 4.0, 6.5],
  ],
  meter: [
    ['flow', 'm³/h', 0, 5000],
    ['pressure', 'MPa', 4.0, 6.5],
  ],
  valve: [
    ['pressure', 'MPa', 3.5, 6.5],
    ['run_state', '', 0, 0],
  ],
  camera: [
    ['temperature', '℃', -10, 60],
    ['run_state', '', 0, 0],
  ],
  ups: [
    ['voltage', 'V', 210, 230],
    ['run_state', '', 0, 0],
  ],
  separator: [
    ['level', 'mm', 300, 1200],
    ['pressure', 'MPa', 4.0, 6.0],
  ],
  pig: [
    ['pressure', 'MPa', 3.5, 6.5],
    ['flow', 'm³/h', 0, 5000],
  ],
};

const ALARM_TYPES: Record<string, Array<[string, string]>> = {
  L1: [
    ['ESD_TRIP', 'ESD 触发'],
    ['LEAK_SUSPECT', '疑似泄漏'],
  ],
  L2: [
    ['PRESSURE_HIGH', '压力高'],
    ['PRESSURE_LOW', '压力低'],
    ['H2S_HIGH', '硫化氢超标'],
    ['VIBRATION_HIGH', '振动高'],
  ],
  L3: [
    ['TEMP_HIGH', '温度高'],
    ['FLOW_LOW', '流量低'],
  ],
  L4: [
    ['COMM_FAIL', '通信中断'],
    ['DOOR_OPEN', '门禁异常'],
  ],
};

const ASSIGNEES = ['仪表班', '压缩机班', '电气班', '管线巡检班', '站控值班'];

const KNOWLEDGE: Array<[string, string, string, string]> = [
  ['KD-01', 'sop', 'SOP-P-07 引压管积液处置', '当压力变送器出现同幅周期性跳变、冗余表稳定时，优先怀疑引压管积液。步骤：1) 关闭一次阀；2) 排污 30 秒；3) 重新投运并观察 15 分钟；4) 若仍跳变，安排仪表校验。'],
  ['KD-02', 'sop', 'SOP-C-02 压缩机组振动高处置', '振动值超过 6.0 mm/s 时：1) 核对同型机组振动；2) 检查润滑油温与油压；3) 降负荷至 70%；4) 24 小时内安排停机检查轴承。'],
  ['KD-03', 'sop', 'SOP-L-01 疑似泄漏先期处置', '1) 确认报警点位与相邻测点趋势；2) 通知值班长与巡检班；3) 携带便携式检测仪现场确认；4) 未确认前禁止动火与启停设备。'],
  ['KD-04', 'sop', 'SOP-V-03 干线截断阀操作票流程', '截断阀操作必须由值班长发起操作票，双人复核，调度批准后执行；执行前确认上下游压力与影响站点，执行后 10 分钟内复核压力变化。'],
  ['KD-05', 'sop', 'SOP-H2S-01 硫化氢超标处置', '浓度超过 10 ppm 时，人员撤离至上风向，佩戴正压式呼吸器方可进入；超过 100 ppm 立即启动站场疏散并上报。'],
  ['KD-06', 'regulation', 'Q/SY 1361 输气管道运行规程（节选）', '管道运行压力不得超过设计压力的 1.1 倍；一级报警须在 5 分钟内确认，30 分钟内处置或升级。'],
  ['KD-07', 'case', '历史案例 #231 永乐站 PT-102A 跳变', '2026-03 永乐站进站压力同幅跳变，最终确认为引压管积液，排污后恢复，耗时 30 分钟。'],
  ['KD-08', 'case', '历史案例 #318 亦庄站调压阀卡涩', '调压阀开度指令与反馈偏差持续扩大，确认为阀芯结垢，清洗后恢复，影响下游 2 站约 40 分钟。'],
];

export interface SeedStats {
  sites: number;
  assets: number;
  points: number;
  events: number;
  readings: number;
  workOrders: number;
}

export function buildSeed(db: DatabaseSync): SeedStats {
  const now = Date.now();
  const nowLocal = new Date(now + 8 * HOUR);
  const todayYmd = nowLocal.toISOString().slice(0, 10);

  const orgStmt = db.prepare(
    'INSERT INTO org (id, tenant_id, parent_id, name, code, org_type, sort_no, created_at) VALUES (?,?,?,?,?,?,?,?)',
  );
  const siteStmt = db.prepare(
    'INSERT INTO site (id, tenant_id, org_id, name, code, site_type, lng, lat, address, status, meta, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
  );
  const linkStmt = db.prepare(
    'INSERT INTO link (id, tenant_id, link_type, from_id, to_id, from_type, to_type, name, code, geometry, direction, capacity, capacity_unit, status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  );
  const assetStmt = db.prepare(
    'INSERT INTO asset (id, tenant_id, site_id, parent_id, name, code, asset_type, model, vendor, install_date, status, health, meta, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  );
  const pointStmt = db.prepare(
    'INSERT INTO point (id, tenant_id, asset_id, name, code, metric, unit, data_type, normal_min, normal_max, precision_, quality) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
  );
  const readingStmt = db.prepare(
    'INSERT OR IGNORE INTO reading (point_id, ts, value, value_text, quality, source) VALUES (?,?,?,?,?,?)',
  );
  const eventStmt = db.prepare(
    'INSERT INTO event (id, tenant_id, event_type, site_id, asset_id, point_id, level, type_code, type_name, status, occur_time, ack_time, close_time, title, detail, trigger_value, threshold, source_system, dedup_key, group_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  );
  const groupStmt = db.prepare(
    'INSERT INTO event_group (id, tenant_id, parent_event_id, rule, member_count, start_time, end_time, site_ids) VALUES (?,?,?,?,?,?,?,?)',
  );
  const woStmt = db.prepare(
    'INSERT INTO work_order (id, tenant_id, alarm_id, site_id, wo_type, priority, status, assignee, title, note, result, created_at, closed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
  );
  const kdStmt = db.prepare(
    'INSERT INTO knowledge_doc (id, tenant_id, industry, doc_type, title, content, version, tags) VALUES (?,?,?,?,?,?,?,?)',
  );

  const stats: SeedStats = { sites: 0, assets: 0, points: 0, events: 0, readings: 0, workOrders: 0 };

  db.exec('BEGIN');
  try {
    // 组织：一个根 + 一个管理处
    orgStmt.run(ORG, TENANT, null, '北京管道', 'BJGD', 'group', 0, toDbTime(new Date(now)));
    orgStmt.run('org-bjgd-1', TENANT, ORG, '输气管理处', 'BJGD-1', 'branch', 1, toDbTime(new Date(now)));

    for (const s of SITES) {
      siteStmt.run(
        s.id, TENANT, ORG, s.name, s.code, s.type, s.lng, s.lat, s.address, 'normal',
        JSON.stringify({ region: '北京' }), toDbTime(new Date(now)),
      );
      stats.sites++;
    }

    for (const [id, from, to, type, name, capacity, direction] of LINKS) {
      const a = SITES.find((s) => s.id === from)!;
      const b = SITES.find((s) => s.id === to)!;
      linkStmt.run(
        id, TENANT, type, from, to, 'site', 'site', name, id,
        JSON.stringify({ type: 'LineString', coordinates: [[a.lng, a.lat], [b.lng, b.lat]] }),
        direction, capacity, '万方/日', 'normal',
      );
    }

    for (const [id, siteId, name, type, vendor, health] of ASSETS) {
      assetStmt.run(
        id, TENANT, siteId, null, name, id, type, null, vendor, '2023-06-01',
        type === 'camera' || type === 'ups' ? 'online' : 'online', health,
        JSON.stringify({ critical: type === 'compressor' }), toDbTime(new Date(now)),
      );
      stats.assets++;
    }

    // 测点：每个设备 2 个
    const points: Array<{
      id: string; assetId: string; siteId: string; metric: string; unit: string; min: number; max: number;
    }> = [];
    for (const [assetId, siteId, , type] of ASSETS) {
      const specs = POINT_SPEC[type] ?? POINT_SPEC.meter;
      specs.forEach(([metric, unit, min, max], idx) => {
        const pid = `PT-${assetId.slice(2)}-${idx + 1}`;
        pointStmt.run(
          pid, TENANT, assetId, `${metric}`, pid, metric, unit,
          metric === 'run_state' ? 'enum' : 'float', min, max, 2, 'good',
        );
        points.push({ id: pid, assetId, siteId, metric, unit, min, max });
        stats.points++;
      });
    }

    // 时序：过去 7 天，每小时一条
    const sevenDaysAgo = now - 7 * 24 * HOUR;
    for (const p of points) {
      for (let t = sevenDaysAgo; t <= now; t += HOUR) {
        const d = new Date(t);
        if (p.metric === 'run_state') {
          const state = rnd() > 0.08 ? 'running' : 'standby';
          readingStmt.run(p.id, toDbTime(d), null, state, 'good', 'seed');
        } else {
          readingStmt.run(p.id, toDbTime(d), valueFor(p, t, now), null, 'good', 'seed');
        }
        stats.readings++;
      }
    }

    // 大屏演示场景：2# 压缩机振动 24 小时内从 4.2 升到 6.8
    const vibPoint = 'PT-102-1';
    for (let i = 0; i < 24; i++) {
      const ts = toDbTime(new Date(now - (23 - i) * HOUR));
      const v = 4.2 + (2.6 * i) / 23 + (rnd() - 0.5) * 0.1;
      readingStmt.run(vibPoint, ts, Number(v.toFixed(2)), null, 'good', 'seed-scenario');
    }

    // 事件：300 条报警
    const ids: Array<{ id: string; siteId: string; level: string; status: string; occur: number }> = [];
    const stormIds: Array<{ id: string; occur: number }> = [];
    const causalityIds: Array<{ id: string; occur: number }> = [];
    for (let i = 0; i < 300; i++) {
      let level: string;
      if (i < 9) level = 'L1';
      else if (i < 60) level = 'L2';
      else if (i < 210) level = 'L3';
      else level = 'L4';

      // 两段真实聚集：暴雨窗口 47 条（2 分钟一条），因果链 22 条（2 分钟一条）
      const isStorm = i >= 210 && i < 257;
      const isCausality = i >= 257 && i < 279;

      let occur: number;
      if (level === 'L1' && i < 3) {
        // 今天 3 条一级：08:12 / 11:05 / 14:02（本地时间）
        const hh = ['08:12:00', '11:05:00', '14:02:00'][i];
        occur = new Date(`${todayYmd}T${hh}+08:00`).getTime();
      } else if (isStorm) {
        occur = now - 26 * HOUR + (i - 210) * 2 * 60 * 1000;
      } else if (isCausality) {
        occur = now - 4 * 24 * HOUR + (i - 257) * 2 * 60 * 1000;
      } else if (level === 'L1') {
        occur = now - (2 + rnd() * 5) * 24 * HOUR;
      } else {
        occur = now - rnd() * 7 * 24 * HOUR;
      }
      occur = Math.min(occur, now - 60 * 1000);

      const site = level === 'L1' && i < 3
        ? SITES[0]
        : isStorm
          ? (i % 2 === 0 ? SITES[3] : SITES[4])
          : isCausality
            ? SITES[0]
            : pick(SITES);
      const siteAssets = ASSETS.filter((a) => a[1] === site.id);
      const asset = siteAssets.length ? pick(siteAssets) : ASSETS[0];
      const [typeCode, typeName] = pick(ALARM_TYPES[level]);
      const assetPoints = points.filter((p) => p.assetId === asset[0]);
      const point = assetPoints.length ? pick(assetPoints) : points[0];

      let status: string;
      if (level === 'L1' && i < 3) status = i === 0 ? 'active' : i === 1 ? 'active' : 'ack';
      else {
        const r = rnd();
        status = r < 0.6 ? 'closed' : r < 0.85 ? 'ack' : r < 0.93 ? 'active' : r < 0.96 ? 'shelved' : 'false_positive';
      }

      const ackTime = status === 'active' ? null
        : toDbTime(new Date(occur + (3 + rnd() * 12) * 60 * 1000));
      const closeTime = status === 'closed'
        ? toDbTime(new Date(occur + (20 + rnd() * 120) * 60 * 1000))
        : null;

      const id = `AL-${todayYmd.replace(/-/g, '')}-${String(i + 1).padStart(4, '0')}`;
      const value = point.metric === 'run_state' ? null : Number((valueFor(point, occur, now) ?? 0).toFixed(2));
      const threshold = point.max ? `> ${point.max}${point.unit}` : null;

      eventStmt.run(
        id, TENANT, 'alarm', site.id, asset[0], point.id, level, typeCode, typeName, status,
        toDbTime(new Date(occur)), ackTime, closeTime,
        `${site.name}${asset[2]}${typeName}`,
        `${point.metric} 越限，测点 ${point.id}`,
        value, threshold, 'seed', `${typeCode}-${site.id}-${i}`, null,
      );
      ids.push({ id, siteId: site.id, level, status, occur });
      if (isStorm) stormIds.push({ id, occur });
      if (isCausality) causalityIds.push({ id, occur });
      stats.events++;
    }

    // 两个事件组：成员真实落到 event.group_id
    const linkGroup = (groupId: string, members: Array<{ id: string; occur: number }>, siteIds: string[]) => {
      const upd = db.prepare('UPDATE event SET group_id = ? WHERE id = ?');
      for (const m of members) upd.run(groupId, m.id);
      const start = Math.min(...members.map((m) => m.occur));
      const end = Math.max(...members.map((m) => m.occur));
      groupStmt.run(
        groupId, TENANT, null, groupId === 'EG-001' ? 'storm' : 'causality', members.length,
        toDbTime(new Date(start)), toDbTime(new Date(end)), JSON.stringify(siteIds),
      );
    };

    linkGroup('EG-001', stormIds, ['S0234', 'S0235']);
    linkGroup('EG-002', causalityIds, ['S0231']);

    // 工单：已关闭报警的一部分
    const closed = ids.filter((e) => e.status === 'closed').slice(0, 30);
    closed.forEach((e, i) => {
      const woId = `WO-${String(i + 1).padStart(3, '0')}`;
      const assignee = pick(ASSIGNEES);
      woStmt.run(
        woId, TENANT, e.id, e.siteId, 'repair', e.level, 'done', assignee,
        `处置${e.level}报警 ${e.id}`, '按 SOP 处置完成',
        pick(['更换密封件', '排污后恢复', '参数复位', '清洗阀芯']),
        toDbTime(new Date(e.occur + 10 * 60 * 1000)),
        toDbTime(new Date(e.occur + 130 * 60 * 1000)),
      );
      stats.workOrders++;
    });

    for (const [id, docType, title, content] of KNOWLEDGE) {
      kdStmt.run(id, TENANT, 'oilgas', docType, title, content, 'v1', JSON.stringify(['油气', docType]));
    }

    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  return stats;
}

/** 测点取值：正常区间内波动，少量野值 */
function valueFor(
  p: { id: string; metric: string; min: number; max: number },
  t: number,
  now: number,
): number {
  const span = p.max - p.min;
  const phase = (t / HOUR) * 0.7 + p.id.length;
  const base = p.min + span * (0.45 + 0.08 * Math.sin(phase));
  const noise = (rnd() - 0.5) * span * 0.04;
  const spike = rnd() < 0.015 ? span * 0.12 : 0;
  const v = p.metric === 'vibration' ? 4.0 + noise + spike : base + noise + spike;

  // 今天的 3 条一级报警，让对应测点确实越限
  const isL1Point = p.id === 'PT-102-2' || p.id === 'PT-101-2';
  const isL1Window = t > now - 12 * HOUR;
  if (isL1Point && isL1Window) return p.max + span * 0.05;

  return v;
}
