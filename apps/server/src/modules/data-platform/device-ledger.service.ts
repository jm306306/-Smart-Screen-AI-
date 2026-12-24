import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from './db/database.service';

/**
 * 设备台账与点位映射。
 *
 * 定位：把「现场有什么设备、每个设备有哪些测点、测点对应现场哪个地址」
 * 变成可在后台维护的数据，而不是散落在采集脚本与页面内联数据里。
 *
 * 边界：这里只做台账与映射的增删改查 + 最近值读写，不做协议驱动。
 * 协议转换由边缘网关完成，网关把读到的值 POST 到 /v1/points/:id/reading。
 */

/** 允许的接入协议（网关侧实现的协议名必须落在这个集合里，否则前端筛不出来） */
export const POINT_PROTOCOLS = [
  'modbus-rtu',
  'modbus-tcp',
  'opcua',
  's7',
  'iec104',
  'dlt645',
  'mqtt',
  'http',
  'manual',
] as const;
export type PointProtocol = (typeof POINT_PROTOCOLS)[number];

const ASSET_STATUS = ['online', 'offline', 'maintenance', 'retired'];
const DATA_TYPES = ['float', 'int', 'bool', 'string'];
/** 超过这个时间没有新数据，就认为该测点不新鲜（大屏上应显示离线/灰） */
export const FRESH_MS = 5 * 60 * 1000;

/**
 * 越限判定：上下限相等或倒挂视为「没配阈值」。
 * seed 里大量 0~0 占位，若照常判会把每个值都标成越限，反而淹没真报警。
 */
function judgeOverLimit(value: number | null, min: number | null, max: number | null): boolean {
  if (value === null) return false;
  if (min !== null && max !== null && min >= max) return false;
  return (min !== null && value < min) || (max !== null && value > max);
}

export interface AssetInput {
  siteId?: string;
  name?: string;
  code?: string;
  assetType?: string;
  model?: string;
  vendor?: string;
  status?: string;
  protocol?: string;
  gatewayId?: string;
  ip?: string;
}

export interface PointInput {
  name?: string;
  code?: string;
  metric?: string;
  unit?: string;
  dataType?: string;
  normalMin?: number | null;
  normalMax?: number | null;
  precision?: number;
  protocol?: string;
  address?: string;
  params?: Record<string, unknown> | string;
  sampling?: number;
  enabled?: boolean;
}

export interface ReadingInput {
  value?: number | string | null;
  ts?: string | number;
  quality?: string;
  source?: string;
}

const DEFAULT_TENANT = 'local-bjgd';

/** node:sqlite 不接受 undefined，统一转 null */
function nn<T>(v: T | undefined | null): T | null {
  return v === undefined ? null : v;
}

function str(v: unknown, field: string, max = 64): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') throw new BadRequestException(`${field} 必须是字符串`);
  const s = v.trim();
  if (s.length > max) throw new BadRequestException(`${field} 不能超过 ${max} 个字符`);
  return s;
}

function num(v: unknown, field: string): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new BadRequestException(`${field} 必须是数字`);
  return n;
}

function bool01(v: unknown): number | null {
  if (v === undefined || v === null) return null;
  return v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0;
}

function pickProtocol(v: unknown, field: string): string | null {
  const s = str(v, field, 16);
  if (!s) return null;
  if (!(POINT_PROTOCOLS as readonly string[]).includes(s)) {
    throw new BadRequestException(`${field} 只能是 ${POINT_PROTOCOLS.join(' / ')}`);
  }
  return s;
}

/** 相对窗口：24h / 7d / 30m / 60s；不合法返回 null 走默认 24h */
function parseWindow(v?: string): number | null {
  if (!v) return null;
  const m = /^(\d+)(s|m|h|d)$/i.exec(v.trim());
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  const mul = unit === 's' ? 1000 : unit === 'm' ? 60000 : unit === 'h' ? 3600000 : 86400000;
  const ms = n * mul;
  return ms > 0 && ms <= 90 * 86400000 ? ms : null;
}

/** 分桶宽度：5m / 1h；不合法返回 null 走默认 5 分钟 */
function parseBucket(v?: string): number | null {
  return parseWindow(v);
}

function iso(v: string | number | null | undefined): string | null {
  if (!v) return null;
  const t = typeof v === 'number' ? v : Date.parse(String(v));
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString();
}

@Injectable()
export class DeviceLedgerService {
  constructor(private readonly db: DatabaseService) {}

  /* ---------------- 设备台账 ---------------- */

  listAssets(q: { tenantId?: string; siteId?: string; keyword?: string; limit?: number }) {
    const tenantId = q.tenantId || DEFAULT_TENANT;
    const limit = Math.min(Math.max(Number(q.limit) || 200, 1), 1000);
    const kw = (q.keyword ?? '').trim();
    const freshSince = new Date(Date.now() - FRESH_MS).toISOString();
    const rows = this.db.all<Record<string, unknown>>(
      `SELECT a.id, a.site_id, s.name AS site_name, a.parent_id, a.name, a.code, a.asset_type,
              a.model, a.vendor, a.install_date, a.status, a.health, a.updated_at,
              a.protocol, a.gateway_id, a.ip, a.last_seen,
              (SELECT COUNT(*) FROM point p WHERE p.asset_id = a.id) AS point_count,
              (SELECT COUNT(*) FROM point p WHERE p.asset_id = a.id AND IFNULL(p.enabled, 1) = 1) AS point_enabled,
              (SELECT COUNT(*) FROM point p WHERE p.asset_id = a.id AND p.last_ts >= ?) AS point_fresh
       FROM asset a LEFT JOIN site s ON s.id = a.site_id
       WHERE a.tenant_id = ?
         ${q.siteId ? 'AND a.site_id = ?' : ''}
         ${kw ? 'AND (a.name LIKE ? OR a.code LIKE ? OR a.ip LIKE ? OR a.id LIKE ?)' : ''}
       ORDER BY a.site_id, a.name LIMIT ?`,
      freshSince,
      tenantId,
      ...(q.siteId ? [q.siteId] : []),
      ...(kw ? [`%${kw}%`, `%${kw}%`, `%${kw}%`, `%${kw}%`] : []),
      limit,
    );
    const items = rows.map((r) => {
      const lastSeen = r.last_seen as string | null;
      const alive = lastSeen ? Date.now() - Date.parse(lastSeen) <= FRESH_MS : false;
      return {
        ...r,
        /** 在线严格以心跳为准：台账里的 status 只是资产状态，不代表采集通没通 */
        online: alive,
        /** 已配协议 + 网关 = 已登记接入；否则就是台账里的一台「未接入」设备 */
        linked: Boolean(r.protocol && r.gateway_id),
        heartbeatAt: lastSeen,
      };
    });
    return { items, total: items.length };
  }

  getAsset(id: string, tenantId = DEFAULT_TENANT) {
    const row = this.db.get<Record<string, unknown>>(
      `SELECT a.*, s.name AS site_name FROM asset a LEFT JOIN site s ON s.id = a.site_id
       WHERE a.id = ? AND a.tenant_id = ?`,
      id,
      tenantId,
    );
    if (!row) throw new NotFoundException(`设备 ${id} 不存在`);
    const points = this.listPoints({ tenantId, assetId: id, limit: 500 }).items;
    const lastSeen = row.last_seen as string | null;
    const online = lastSeen ? Date.now() - Date.parse(lastSeen) <= FRESH_MS : false;
    return { ...row, online, linked: Boolean(row.protocol && row.gateway_id), heartbeatAt: lastSeen, points };
  }

  createAsset(input: AssetInput, tenantId = DEFAULT_TENANT) {
    const name = str(input.name, '设备名称');
    if (!name) throw new BadRequestException('设备名称不能为空');
    const siteId = str(input.siteId, '站点');
    if (!siteId) throw new BadRequestException('必须指定站点（siteId）');
    const site = this.db.get<{ id: string }>('SELECT id FROM site WHERE id = ? AND tenant_id = ?', siteId, tenantId);
    if (!site) throw new BadRequestException(`站点 ${siteId} 不存在`);

    const status = str(input.status, '状态', 16) ?? 'offline';
    if (!ASSET_STATUS.includes(status)) throw new BadRequestException(`状态只能是 ${ASSET_STATUS.join(' / ')}`);

    const id = `ast-${randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO asset (id, tenant_id, site_id, parent_id, name, code, asset_type, model, vendor,
                          install_date, status, health, meta, updated_at, protocol, gateway_id, ip, last_seen)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, tenantId, siteId, null,
      name, str(input.code, '设备编码'), str(input.assetType, '设备类型', 32),
      str(input.model, '型号', 64), str(input.vendor, '厂商', 64), null,
      status, 100, null, now,
      pickProtocol(input.protocol, '接入协议'), str(input.gatewayId, '所属网关', 64), str(input.ip, 'IP / 端口', 64), null,
    );
    return this.getAsset(id, tenantId);
  }

  updateAsset(id: string, input: AssetInput, tenantId = DEFAULT_TENANT) {
    const exists = this.db.get<{ id: string }>('SELECT id FROM asset WHERE id = ? AND tenant_id = ?', id, tenantId);
    if (!exists) throw new NotFoundException(`设备 ${id} 不存在`);

    const sets: string[] = [];
    const args: unknown[] = [];
    const put = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };

    if (input.name !== undefined) {
      const name = str(input.name, '设备名称');
      if (!name) throw new BadRequestException('设备名称不能为空');
      put('name', name);
    }
    if (input.siteId !== undefined) {
      const siteId = str(input.siteId, '站点');
      if (!siteId) throw new BadRequestException('必须指定站点（siteId）');
      const site = this.db.get<{ id: string }>('SELECT id FROM site WHERE id = ? AND tenant_id = ?', siteId, tenantId);
      if (!site) throw new BadRequestException(`站点 ${siteId} 不存在`);
      put('site_id', siteId);
    }
    if (input.code !== undefined) put('code', str(input.code, '设备编码'));
    if (input.assetType !== undefined) put('asset_type', str(input.assetType, '设备类型', 32));
    if (input.model !== undefined) put('model', str(input.model, '型号', 64));
    if (input.vendor !== undefined) put('vendor', str(input.vendor, '厂商', 64));
    if (input.status !== undefined) {
      const status = str(input.status, '状态', 16);
      if (!status || !ASSET_STATUS.includes(status)) throw new BadRequestException(`状态只能是 ${ASSET_STATUS.join(' / ')}`);
      put('status', status);
    }
    if (input.protocol !== undefined) put('protocol', pickProtocol(input.protocol, '接入协议'));
    if (input.gatewayId !== undefined) put('gateway_id', str(input.gatewayId, '所属网关', 64));
    if (input.ip !== undefined) put('ip', str(input.ip, 'IP / 端口', 64));

    if (sets.length) {
      put('updated_at', new Date().toISOString());
      this.db.run(`UPDATE asset SET ${sets.join(', ')} WHERE id = ? AND tenant_id = ?`, ...args, id, tenantId);
    }
    return this.getAsset(id, tenantId);
  }

  /** 删除设备：连带测点与历史读数，一个事务内完成，避免留下孤儿点位 */
  deleteAsset(id: string, tenantId = DEFAULT_TENANT) {
    const exists = this.db.get<{ id: string }>('SELECT id FROM asset WHERE id = ? AND tenant_id = ?', id, tenantId);
    if (!exists) throw new NotFoundException(`设备 ${id} 不存在`);
    const removed = this.db.transaction(() => {
      const points = this.db.all<{ id: string }>('SELECT id FROM point WHERE asset_id = ?', id);
      for (const p of points) this.db.run('DELETE FROM reading WHERE point_id = ?', p.id);
      this.db.run('DELETE FROM point WHERE asset_id = ?', id);
      this.db.run('DELETE FROM asset WHERE id = ? AND tenant_id = ?', id, tenantId);
      return points.length;
    });
    return { id, removedPoints: removed };
  }

  /* ---------------- 点位映射 ---------------- */

  listPoints(q: { tenantId?: string; assetId?: string; keyword?: string; limit?: number }) {
    const tenantId = q.tenantId || DEFAULT_TENANT;
    const limit = Math.min(Math.max(Number(q.limit) || 500, 1), 2000);
    const kw = (q.keyword ?? '').trim();
    const rows = this.db.all<Record<string, unknown>>(
      `SELECT p.id, p.asset_id, a.name AS asset_name, p.name, p.code, p.metric, p.unit, p.data_type,
              p.normal_min, p.normal_max, p.precision_, p.quality, p.meta,
              p.protocol, p.address, p.params, p.sampling, p.enabled, p.last_value, p.last_ts
       FROM point p LEFT JOIN asset a ON a.id = p.asset_id
       WHERE p.tenant_id = ?
         ${q.assetId ? 'AND p.asset_id = ?' : ''}
         ${kw ? 'AND (p.name LIKE ? OR p.code LIKE ? OR p.metric LIKE ? OR p.address LIKE ?)' : ''}
       ORDER BY p.asset_id, p.name LIMIT ?`,
      tenantId,
      ...(q.assetId ? [q.assetId] : []),
      ...(kw ? [`%${kw}%`, `%${kw}%`, `%${kw}%`, `%${kw}%`] : []),
      limit,
    );
    const items = rows.map((r) => {
      const lastTs = r.last_ts as string | null;
      return {
        ...r,
        enabled: r.enabled === null || r.enabled === undefined ? 1 : Number(r.enabled),
        fresh: lastTs ? Date.now() - Date.parse(lastTs) <= FRESH_MS : false,
        /** 有没有配现场地址（没配的只能在演示/手工录入模式下用） */
        mapped: Boolean(r.address),
      };
    });
    return { items, total: items.length };
  }

  getPoint(id: string, tenantId = DEFAULT_TENANT) {
    const row = this.db.get<Record<string, unknown>>(
      `SELECT p.*, a.name AS asset_name FROM point p LEFT JOIN asset a ON a.id = p.asset_id
       WHERE p.id = ? AND p.tenant_id = ?`,
      id,
      tenantId,
    );
    if (!row) throw new NotFoundException(`测点 ${id} 不存在`);
    return row;
  }

  createPoint(assetId: string, input: PointInput, tenantId = DEFAULT_TENANT) {
    const asset = this.db.get<{ id: string }>('SELECT id FROM asset WHERE id = ? AND tenant_id = ?', assetId, tenantId);
    if (!asset) throw new NotFoundException(`设备 ${assetId} 不存在`);

    const name = str(input.name, '测点名称');
    if (!name) throw new BadRequestException('测点名称不能为空');
    const metric = str(input.metric, '指标', 32);
    if (!metric) throw new BadRequestException('指标（metric）不能为空，如 temperature / level / power');

    const normalMin = num(input.normalMin, '正常下限');
    const normalMax = num(input.normalMax, '正常上限');
    if (normalMin !== null && normalMax !== null && normalMin > normalMax) {
      throw new BadRequestException('正常下限不能大于正常上限');
    }
    const sampling = num(input.sampling, '采样周期');
    if (sampling !== null && (sampling < 200 || sampling > 3600_000)) {
      throw new BadRequestException('采样周期取 200 ~ 3600000 毫秒');
    }
    const dataType = str(input.dataType, '数据类型', 12) ?? 'float';
    if (!DATA_TYPES.includes(dataType)) throw new BadRequestException(`数据类型只能是 ${DATA_TYPES.join(' / ')}`);

    const id = `pt-${randomUUID().slice(0, 8)}`;
    const params = typeof input.params === 'string' ? input.params : input.params ? JSON.stringify(input.params) : null;
    this.db.run(
      `INSERT INTO point (id, tenant_id, asset_id, name, code, metric, unit, data_type, normal_min, normal_max,
                          precision_, quality, meta, protocol, address, params, sampling, enabled, last_value, last_ts)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, tenantId, assetId, name, str(input.code, '测点编码'), metric, str(input.unit, '单位', 16),
      dataType, normalMin, normalMax, num(input.precision, '小数位') ?? 2, 'good', null,
      pickProtocol(input.protocol, '接入协议'), str(input.address, '协议地址', 128), params,
      sampling ?? 5000, bool01(input.enabled) ?? 1, null, null,
    );
    return this.getPoint(id, tenantId);
  }

  updatePoint(id: string, input: PointInput, tenantId = DEFAULT_TENANT) {
    const cur = this.getPoint(id, tenantId);

    const sets: string[] = [];
    const args: unknown[] = [];
    const put = (col: string, val: unknown) => { sets.push(`${col} = ?`); args.push(val); };

    if (input.name !== undefined) {
      const name = str(input.name, '测点名称');
      if (!name) throw new BadRequestException('测点名称不能为空');
      put('name', name);
    }
    if (input.code !== undefined) put('code', str(input.code, '测点编码'));
    if (input.metric !== undefined) {
      const metric = str(input.metric, '指标', 32);
      if (!metric) throw new BadRequestException('指标（metric）不能为空');
      put('metric', metric);
    }
    if (input.unit !== undefined) put('unit', str(input.unit, '单位', 16));
    if (input.dataType !== undefined) {
      const dt = str(input.dataType, '数据类型', 12) ?? 'float';
      if (!DATA_TYPES.includes(dt)) throw new BadRequestException(`数据类型只能是 ${DATA_TYPES.join(' / ')}`);
      put('data_type', dt);
    }
    if (input.normalMin !== undefined) put('normal_min', num(input.normalMin, '正常下限'));
    if (input.normalMax !== undefined) put('normal_max', num(input.normalMax, '正常上限'));
    if (input.precision !== undefined) put('precision_', num(input.precision, '小数位') ?? 2);
    if (input.protocol !== undefined) put('protocol', pickProtocol(input.protocol, '接入协议'));
    if (input.address !== undefined) put('address', str(input.address, '协议地址', 128));
    if (input.params !== undefined) {
      put('params', typeof input.params === 'string' ? input.params : JSON.stringify(input.params));
    }
    if (input.sampling !== undefined) {
      const sampling = num(input.sampling, '采样周期');
      if (sampling === null || sampling < 200 || sampling > 3600_000) {
        throw new BadRequestException('采样周期取 200 ~ 3600000 毫秒');
      }
      put('sampling', sampling);
    }
    if (input.enabled !== undefined) put('enabled', bool01(input.enabled) ?? 1);

    // 先合并出目标区间再校验：校验必须发生在写库之前，否则非法值会被写进去
    const nextMin = input.normalMin !== undefined ? num(input.normalMin, '正常下限') : (cur.normal_min as number | null);
    const nextMax = input.normalMax !== undefined ? num(input.normalMax, '正常上限') : (cur.normal_max as number | null);
    if (nextMin !== null && nextMax !== null && nextMin > nextMax) {
      throw new BadRequestException('正常下限不能大于正常上限');
    }

    if (sets.length) this.db.run(`UPDATE point SET ${sets.join(', ')} WHERE id = ? AND tenant_id = ?`, ...args, id, tenantId);
    return this.getPoint(id, tenantId);
  }

  deletePoint(id: string, tenantId = DEFAULT_TENANT) {
    this.getPoint(id, tenantId);
    this.db.transaction(() => {
      this.db.run('DELETE FROM reading WHERE point_id = ?', id);
      this.db.run('DELETE FROM point WHERE id = ? AND tenant_id = ?', id, tenantId);
    });
    return { id };
  }

  /* ---------------- 最近值：网关写入 / 大屏读取 ---------------- */

  /** 网关推送一个测点的读数：落 reading、更新点位快照、刷新设备心跳 */
  ingestReading(pointId: string, input: ReadingInput, tenantId = DEFAULT_TENANT) {
    const point = this.getPoint(pointId, tenantId);

    const ts = iso(input.ts) ?? new Date().toISOString();
    const rawValue = input.value;
    let value: number | null = null;
    let valueText: string | null = null;
    if (typeof rawValue === 'number' && Number.isFinite(rawValue)) value = rawValue;
    else if (typeof rawValue === 'string' && rawValue.trim() !== '' && Number.isFinite(Number(rawValue))) value = Number(rawValue);
    else if (rawValue !== undefined && rawValue !== null) valueText = String(rawValue);
    if (value === null && valueText === null) throw new BadRequestException('value 不能为空');

    const quality = str(input.quality, '质量码', 16) ?? 'good';
    const source = str(input.source, '来源', 32) ?? 'gateway';

    this.db.transaction(() => {
      this.db.run(
        'INSERT OR REPLACE INTO reading (point_id, ts, value, value_text, quality, source) VALUES (?,?,?,?,?,?)',
        pointId, ts, value, valueText, quality, source,
      );
      this.db.run(
        'UPDATE point SET last_value = ?, last_ts = ?, quality = ? WHERE id = ? AND tenant_id = ?',
        value ?? (valueText !== null && Number.isFinite(Number(valueText)) ? Number(valueText) : null),
        ts, quality, pointId, tenantId,
      );
      this.db.run('UPDATE asset SET last_seen = ?, updated_at = ? WHERE id = ?',
        ts, new Date().toISOString(), point.asset_id as string);
    });

    const min = point.normal_min as number | null;
    const max = point.normal_max as number | null;
    const overLimit = judgeOverLimit(value, min, max);
    return { pointId, ts, value, quality, overLimit };
  }

  /** 单点最近值（含阈值判定，大屏/后台共用） */
  latest(pointId: string, tenantId = DEFAULT_TENANT) {
    const point = this.getPoint(pointId, tenantId);
    const row = this.db.get<{ ts: string; value: number | null; value_text: string | null; quality: string; source: string }>(
      'SELECT ts, value, value_text, quality, source FROM reading WHERE point_id = ? ORDER BY ts DESC LIMIT 1',
      pointId,
    );
    return this.buildLatest(point, row);
  }

  /** 批量最近值：大屏一次取一页所需的点位，避免 N 个请求 */
  latestBatch(ids: string[], tenantId = DEFAULT_TENANT) {
    const list = ids.filter(Boolean).slice(0, 500);
    if (!list.length) return { items: [] };
    const out = list.map((id) => {
      try {
        return this.latest(id, tenantId);
      } catch {
        return { pointId: id, missing: true };
      }
    });
    return { items: out };
  }

  /**
   * 点位时序（趋势图用）：返回 {categories, series:[{name,data}]}，ChartBase 直接能画。
   *
   * 只输出「有数据的桶」，不补空桶——现场网关断线时图上就该是断的，
   * 补 0 会把"没采到"画成"掉到 0"，这在工业场景是事故级误导。
   */
  series(
    pointId: string,
    q: { window?: string; bucket?: string; from?: string; to?: string; limit?: string },
    tenantId = DEFAULT_TENANT,
  ) {
    const point = this.getPoint(pointId, tenantId);
    const toMs = Date.parse(iso(q.to) ?? '') || Date.now();
    const windowMs = parseWindow(q.window) ?? 24 * 3600 * 1000;
    const fromMs = Date.parse(iso(q.from) ?? '') || toMs - windowMs;
    const bucketMs = parseBucket(q.bucket) ?? 5 * 60 * 1000;
    const limit = Math.min(Math.max(Number(q.limit) || 2000, 1), 5000);

    const rows = this.db.all<{ ts: string; value: number | null; value_text: string | null }>(
      `SELECT ts, value, value_text FROM reading
        WHERE point_id = ? AND ts >= ? AND ts <= ?
        ORDER BY ts ASC LIMIT ?`,
      pointId, new Date(fromMs).toISOString(), new Date(toMs).toISOString(), limit,
    );

    // 桶内取最后一条：现场关心"这一格结束时是多少"，取平均会把尖峰抹平
    const buckets = new Map<number, { ts: string; value: number }>();
    for (const r of rows) {
      const t = Date.parse(r.ts);
      if (!Number.isFinite(t)) continue;
      const v = r.value !== null && r.value !== undefined ? Number(r.value) : Number(r.value_text);
      if (!Number.isFinite(v)) continue;
      const k = Math.floor(t / bucketMs) * bucketMs;
      buckets.set(k, { ts: new Date(k).toISOString(), value: v });
    }
    // 断档必须断线：两个点相隔 30 分钟时，若中间不插空值，折线会把"没采到"画成"连续变化"
    const raw = [...buckets.keys()].sort((a, b) => a - b);
    const keys: number[] = [];
    const values: Array<number | null> = [];
    for (let i = 0; i < raw.length; i += 1) {
      const k = raw[i];
      if (i > 0 && k - raw[i - 1] > bucketMs * 2) {
        // 空档只插一个 null 做断点，不为每一格补位，避免几千个空点把 x 轴拉扁
        keys.push(raw[i - 1] + bucketMs);
        values.push(null);
      }
      keys.push(k);
      values.push(buckets.get(k)!.value);
    }
    const hhmm = (ms: number) => {
      const d = new Date(ms);
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };
    // 跨天时 x 轴要带日期，否则 24 小时窗口里 10:00 会出现两次
    const spanDays = (toMs - fromMs) / 86400000;
    const label = (ms: number) => {
      const d = new Date(ms);
      if (spanDays > 1) return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${hhmm(ms)}`;
      return hhmm(ms);
    };

    const nums = values.filter((v): v is number => v !== null);
    const sum = nums.reduce((a, b) => a + b, 0);
    return {
      pointId,
      label: point.name as string,
      unit: point.unit as string | null,
      from: new Date(fromMs).toISOString(),
      to: new Date(toMs).toISOString(),
      bucket: q.bucket ?? '5m',
      count: nums.length,
      gaps: values.length - nums.length,
      categories: keys.map(label),
      series: [{ name: point.name as string, data: values }],
      items: keys.map((k, i) => ({ ts: new Date(k).toISOString(), value: values[i] })),
      stats: nums.length
        ? { min: Math.min(...nums), max: Math.max(...nums), avg: Number((sum / nums.length).toFixed(3)), last: nums[nums.length - 1] }
        : null,
    };
  }

  /**
   * 大屏取数契约（单点）：扁平字段，字段名对齐自由组件的 StatCardItem。
   *
   * 为什么不直接让大屏绑 /points/:id/latest：那个是台账契约（envelope + source/normalMin 等），
   * 指标卡要的是 {label,value,unit}，绑过去用户还得手填 dataPath，等于把"选点"做成了"配 JSON"。
   */
  metric(pointId: string, tenantId = DEFAULT_TENANT) {
    return this.toMetric(this.latest(pointId, tenantId));
  }

  /** 大屏取数契约（多点）：一次取一页所有点位，items 直接就是指标卡组的数据 */
  metricBatch(ids: string[], tenantId = DEFAULT_TENANT) {
    const list = [...new Set(ids.filter(Boolean))].slice(0, 50);
    const items = list.map((id) => {
      try {
        const m = this.toMetric(this.latest(id, tenantId));
        return {
          pointId: m.pointId, label: m.label, value: m.valueText, unit: m.unit,
          status: m.status, assetName: m.assetName, ts: m.ts,
        };
      } catch {
        return { pointId: id, label: id, value: '—', unit: null, status: 'missing', assetName: null, ts: null };
      }
    });
    return { count: items.length, items };
  }

  private toMetric(d: ReturnType<DeviceLedgerService['buildLatest']>) {
    // normal / alarm（越限）/ stale（有值但过了新鲜期）/ missing（从未有过值）
    const status = d.overLimit ? 'alarm' : d.value === null ? 'missing' : d.fresh ? 'normal' : 'stale';
    const p = Number.isFinite(d.precision) ? Math.min(Math.max(Number(d.precision), 0), 4) : 2;
    const text = d.valueText ?? (d.value === null ? '—' : String(Number(Number(d.value).toFixed(p))));
    return {
      pointId: d.pointId,
      label: d.name,
      value: d.value,
      valueText: text,
      unit: d.unit,
      ts: d.ts,
      status,
      overLimit: d.overLimit,
      fresh: d.fresh,
      quality: d.quality,
      assetId: d.assetId,
      assetName: d.assetName,
      protocol: d.protocol,
      address: d.address,
      normalMin: d.normalMin,
      normalMax: d.normalMax,
      items: [{ pointId: d.pointId, label: d.name, value: text, unit: d.unit, status }],
    };
  }

  private buildLatest(
    point: Record<string, unknown>,
    row?: { ts: string; value: number | null; value_text: string | null; quality: string; source: string },
  ) {
    const min = point.normal_min as number | null;
    const max = point.normal_max as number | null;
    const value = row?.value ?? (point.last_value as number | null) ?? null;
    const ts = row?.ts ?? (point.last_ts as string | null) ?? null;
    const overLimit = judgeOverLimit(value, min, max);
    return {
      pointId: point.id,
      assetId: point.asset_id,
      assetName: point.asset_name ?? null,
      name: point.name,
      metric: point.metric,
      unit: point.unit,
      protocol: point.protocol,
      address: point.address,
      enabled: point.enabled === null || point.enabled === undefined ? 1 : Number(point.enabled),
      value,
      valueText: row?.value_text ?? null,
      ts,
      quality: row?.quality ?? (point.quality as string) ?? 'good',
      source: row?.source ?? null,
      normalMin: min,
      normalMax: max,
      precision: (point.precision_ as number | null) ?? 2,
      overLimit,
      fresh: ts ? Date.now() - Date.parse(ts) <= FRESH_MS : false,
    };
  }
}
