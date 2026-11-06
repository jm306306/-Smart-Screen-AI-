import { BadRequestException, Controller, Get, Param, Query, UseFilters } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from './db/database.service';
import { V1ExceptionFilter } from './data-platform.filter';
import { startOfTodayLocal, parseTimeInput, toDbTime, toLocalIso } from './db/time.util';
import { StatsService, type StatsFilter } from './stats/stats.service';
import { TopologyService, type Direction } from './topology.service';

const LEVEL_TEXT: Record<string, string> = { L1: '紧急', L2: '重要', L3: '其他', L4: '其他' };

interface Envelope<T> {
  code: number;
  message: string;
  requestId: string;
  data: T;
}

/**
 * 公用数据底座 v1。
 * 所有响应统一 { code, message, requestId, data }；time 输出 +08:00。
 */
@Controller('v1')
@UseFilters(V1ExceptionFilter)
export class DataPlatformController {
  constructor(
    private readonly db: DatabaseService,
    private readonly stats: StatsService,
    private readonly topology: TopologyService,
  ) {}

  private ok<T>(data: T): Envelope<T> {
    return { code: 0, message: 'ok', requestId: randomUUID(), data };
  }

  private filters(q: Record<string, string>): StatsFilter {
    const from = parseTimeInput(q.from, startOfTodayLocal());
    const to = parseTimeInput(q.to, new Date());
    return {
      tenantId: q.tenantId,
      siteId: q.siteId,
      assetId: q.assetId,
      level: q.level,
      from,
      to,
    };
  }

  // ---------- 基础资源 ----------

  @Get('health')
  health() {
    const tables = ['org', 'site', 'asset', 'point', 'reading', 'event', 'link', 'work_order', 'knowledge_doc'];
    const counts: Record<string, number> = {};
    for (const t of tables) {
      counts[t] = Number(this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM ${t}`)?.c ?? 0);
    }
    return this.ok({ status: 'ok', counts });
  }

  @Get('orgs')
  orgs(@Query() q: Record<string, string>) {
    const rows = this.db.all(
      'SELECT id, parent_id, name, code, org_type FROM org WHERE tenant_id = ? ORDER BY sort_no, name',
      q.tenantId ?? 'local-bjgd',
    );
    return this.ok({ items: rows });
  }

  @Get('sites')
  sites(@Query() q: Record<string, string>) {
    const rows = this.db.all<{ id: string; name: string; code: string; lng: number; lat: number; status: string }>(
      `SELECT id, name, code, site_type, lng, lat, address, status FROM site
       WHERE tenant_id = ? ${q.orgId ? 'AND org_id = ?' : ''} ORDER BY id`,
      ...(q.orgId ? [q.tenantId ?? 'local-bjgd', q.orgId] : [q.tenantId ?? 'local-bjgd']),
    );
    return this.ok({ items: rows, total: rows.length });
  }

  @Get('assets')
  assets(@Query() q: Record<string, string>) {
    const limit = this.limit(q.limit, 100, 500);
    const rows = this.db.all(
      `SELECT a.id, a.site_id, s.name AS site_name, a.name, a.code, a.asset_type, a.vendor,
              a.status, a.health, a.updated_at
       FROM asset a LEFT JOIN site s ON s.id = a.site_id
       WHERE a.tenant_id = ? ${q.siteId ? 'AND a.site_id = ?' : ''}
       ORDER BY a.id LIMIT ?`,
      ...(q.siteId ? ['local-bjgd', q.siteId, limit] : ['local-bjgd', limit]),
    );
    return this.ok({ items: rows, total: rows.length });
  }

  @Get('points')
  points(@Query() q: Record<string, string>) {
    const limit = this.limit(q.limit, 100, 500);
    const rows = this.db.all(
      `SELECT p.id, p.asset_id, a.name AS asset_name, p.name, p.metric, p.unit,
              p.normal_min, p.normal_max, p.quality
       FROM point p LEFT JOIN asset a ON a.id = p.asset_id
       WHERE p.tenant_id = ? ${q.assetId ? 'AND p.asset_id = ?' : ''}
       ORDER BY p.id LIMIT ?`,
      ...(q.assetId ? ['local-bjgd', q.assetId, limit] : ['local-bjgd', limit]),
    );
    return this.ok({ items: rows, total: rows.length });
  }

  /** 报警列表：兼容现有 AlarmTable 契约（time / deviceName / alarmType / level） */
  @Get('alarms')
  alarms(@Query() q: Record<string, string>) {
    const from = parseTimeInput(q.from, new Date(Date.now() - 7 * 24 * 3600 * 1000));
    const to = parseTimeInput(q.to, new Date());
    const limit = this.limit(q.limit, 50, 200);
    const offset = Math.max(Number(q.offset ?? 0) || 0, 0);

    const parts = ["e.tenant_id = ?", "e.event_type = 'alarm'", 'e.occur_time >= ?', 'e.occur_time <= ?'];
    const params: unknown[] = ['local-bjgd', from.toISOString().slice(0, 19).replace('T', ' '), to.toISOString().slice(0, 19).replace('T', ' ')];
    if (q.level) { parts.push('e.level = ?'); params.push(q.level); }
    if (q.siteId) { parts.push('e.site_id = ?'); params.push(q.siteId); }
    if (q.status) { parts.push('e.status = ?'); params.push(q.status); }

    const where = parts.join(' AND ');
    const total = Number(this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM event e WHERE ${where}`, ...params)?.c ?? 0);
    const rows = this.db.all<Record<string, unknown>>(
      `SELECT e.id, e.level, e.type_code, e.type_name, e.status, e.occur_time, e.title,
              e.site_id, s.name AS site_name, e.asset_id, a.name AS asset_name
       FROM event e
       LEFT JOIN site s ON s.id = e.site_id
       LEFT JOIN asset a ON a.id = e.asset_id
       WHERE ${where}
       ORDER BY e.occur_time DESC
       LIMIT ? OFFSET ?`,
      ...params, limit, offset,
    );

    const items = rows.map((r) => ({
      id: r.id,
      time: toLocalIso(r.occur_time as string),
      occurTime: toLocalIso(r.occur_time as string),
      deviceName: r.asset_name ?? r.site_name ?? '',
      siteName: r.site_name ?? '',
      alarmType: r.type_name ?? r.type_code ?? '',
      typeCode: r.type_code,
      level: r.level,
      levelText: LEVEL_TEXT[r.level as string] ?? '其他',
      status: r.status,
      title: r.title,
    }));

    return this.ok({
      items,
      total,
      limit,
      offset,
      nextCursor: offset + items.length < total ? String(offset + items.length) : null,
    });
  }

  @Get('events')
  events(@Query() q: Record<string, string>) {
    const from = parseTimeInput(q.from, new Date(Date.now() - 7 * 24 * 3600 * 1000));
    const to = parseTimeInput(q.to, new Date());
    const limit = this.limit(q.limit, 50, 200);
    const parts = ['tenant_id = ?', 'occur_time >= ?', 'occur_time <= ?'];
    const params: unknown[] = ['local-bjgd', from.toISOString().slice(0, 19).replace('T', ' '), to.toISOString().slice(0, 19).replace('T', ' ')];
    if (q.eventType) { parts.push('event_type = ?'); params.push(q.eventType); }
    if (q.level) { parts.push('level = ?'); params.push(q.level); }
    if (q.siteId) { parts.push('site_id = ?'); params.push(q.siteId); }

    const rows = this.db.all(
      `SELECT id, event_type, level, type_code, type_name, status, occur_time, site_id, asset_id, title
       FROM event WHERE ${parts.join(' AND ')} ORDER BY occur_time DESC LIMIT ?`,
      ...params, limit,
    );
    return this.ok({ items: rows.map((r) => ({ ...r, occurTime: toLocalIso((r as { occur_time: string }).occur_time) })), total: rows.length });
  }

  // ---------- 事件聚合（报警风暴降噪） ----------

  @Get('event-groups')
  eventGroups(@Query() q: Record<string, string>) {
    const limit = this.limit(q.limit, 10, 50);
    const rows = this.db.all<{
      id: string;
      rule: string;
      start_time: string;
      end_time: string;
      site_ids: string;
      live_members: number;
      l1: number;
      top_type: string | null;
    }>(
      `SELECT g.id, g.rule, g.start_time, g.end_time, g.site_ids,
              COUNT(e.id) AS live_members,
              SUM(CASE WHEN e.level = 'L1' THEN 1 ELSE 0 END) AS l1,
              (SELECT type_name FROM event WHERE group_id = g.id GROUP BY type_name ORDER BY COUNT(*) DESC LIMIT 1) AS top_type
       FROM event_group g LEFT JOIN event e ON e.group_id = g.id
       WHERE g.tenant_id = ?
       GROUP BY g.id
       ORDER BY g.start_time DESC LIMIT ?`,
      q.tenantId ?? 'local-bjgd', limit,
    );

    const items = rows.map((r) => ({
      id: r.id,
      rule: r.rule,
      title: r.top_type ? `${r.top_type}（聚合 ${r.live_members} 条）` : `事件组 ${r.id}`,
      memberCount: Number(r.live_members),
      l1Count: Number(r.l1 ?? 0),
      siteIds: r.site_ids ? JSON.parse(r.site_ids) : [],
      startTime: toLocalIso(r.start_time),
      endTime: toLocalIso(r.end_time),
    }));

    return this.ok({ items, total: items.length });
  }

  @Get('event-groups/:id')
  eventGroup(@Param('id') id: string) {
    const group = this.db.get<Record<string, unknown>>('SELECT * FROM event_group WHERE id = ?', id);
    if (!group) throw new BadRequestException(`事件组不存在：${id}`);
    const members = this.db.all(
      `SELECT id, level, type_name, status, occur_time, site_id, asset_id, title
       FROM event WHERE group_id = ? ORDER BY occur_time`,
      id,
    );
    return this.ok({
      group: { ...group, start_time: toLocalIso(group.start_time as string) },
      members: members.map((m) => ({
        ...m,
        occurTime: toLocalIso((m as { occur_time: string }).occur_time),
      })),
    });
  }

  /** 降噪比：原始报警条数 → 聚合事件数 */
  @Get('stats/denoise')
  denoise(@Query() q: Record<string, string>) {
    const from = parseTimeInput(q.from, new Date(Date.now() - 7 * 24 * 3600 * 1000));
    const to = parseTimeInput(q.to, new Date());
    const range = { from: toLocalIso(toDbTime(from)), to: toLocalIso(toDbTime(to)) };

    const raw = this.db.get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM event
       WHERE tenant_id = ? AND event_type = 'alarm' AND occur_time >= ? AND occur_time <= ?`,
      'local-bjgd', toDbTime(from), toDbTime(to),
    );
    const grouped = this.db.get<{ members: number; groups: number }>(
      `SELECT COUNT(*) AS members, COUNT(DISTINCT group_id) AS groups FROM event
       WHERE tenant_id = ? AND event_type = 'alarm' AND group_id IS NOT NULL
         AND occur_time >= ? AND occur_time <= ?`,
      'local-bjgd', toDbTime(from), toDbTime(to),
    );

    const rawCount = Number(raw?.c ?? 0);
    const groupedMembers = Number(grouped?.members ?? 0);
    const groupCount = Number(grouped?.groups ?? 0);
    // 只对被聚合的报警计算降噪，避免把未聚合的孤立报警算成收益
    const ratio = groupedMembers ? Number((1 - groupCount / groupedMembers).toFixed(4)) : 0;
    const coverage = rawCount ? Number((groupedMembers / rawCount).toFixed(4)) : 0;

    return this.ok({
      range,
      rawEvents: rawCount,
      groupedMembers,
      groups: groupCount,
      denoiseRatio: ratio,
      coverage,
      card: {
        metrics: ['denoise_ratio'],
        definition: '降噪比 = 1 - 事件组数 / 被聚合报警条数；覆盖率 = 被聚合条数 / 原始报警条数',
        range: `${range.from} ~ ${range.to}`,
        sources: ['event', 'event_group'],
        hits: groupedMembers,
        generatedAt: toLocalIso(toDbTime(new Date())),
      },
    });
  }

  // ---------- 对象与消歧 ----------

  @Get('objects')
  objects(@Query() q: Record<string, string>) {
    const limit = this.limit(q.limit, 20, 100);
    const parts = ['tenant_id = ?'];
    const params: unknown[] = ['local-bjgd'];
    if (q.type) { parts.push('object_type = ?'); params.push(q.type); }
    if (q.keyword) { parts.push('(name LIKE ? OR id LIKE ?)'); params.push(`%${q.keyword}%`, `%${q.keyword}%`); }
    const rows = this.db.all(
      `SELECT object_type, id, name FROM object_ref WHERE ${parts.join(' AND ')} ORDER BY object_type, id LIMIT ?`,
      ...params, limit,
    );
    return this.ok({ items: rows, total: rows.length });
  }

  @Get('objects/:type/:id')
  objectDetail(@Param('type') type: string, @Param('id') id: string) {
    if (type === 'site') {
      const site = this.db.get('SELECT * FROM site WHERE id = ?', id);
      if (!site) throw new BadRequestException(`站点不存在：${id}`);
      const assets = this.db.all('SELECT id, name, asset_type, status, health FROM asset WHERE site_id = ? ORDER BY id', id);
      return this.ok({ type, object: site, assets });
    }
    if (type === 'asset') {
      const asset = this.db.get(
        'SELECT a.*, s.name AS site_name FROM asset a LEFT JOIN site s ON s.id = a.site_id WHERE a.id = ?',
        id,
      );
      if (!asset) throw new BadRequestException(`设备不存在：${id}`);
      const points = this.db.all('SELECT id, name, metric, unit FROM point WHERE asset_id = ? ORDER BY id', id);
      return this.ok({ type, object: asset, points });
    }
    if (type === 'point') {
      const point = this.db.get(
        'SELECT p.*, a.name AS asset_name FROM point p LEFT JOIN asset a ON a.id = p.asset_id WHERE p.id = ?',
        id,
      );
      if (!point) throw new BadRequestException(`测点不存在：${id}`);
      return this.ok({ type, object: point });
    }
    if (type === 'link') {
      const link = this.db.get('SELECT * FROM link WHERE id = ?', id);
      if (!link) throw new BadRequestException(`链路不存在：${id}`);
      return this.ok({ type, object: link });
    }
    throw new BadRequestException(`type 仅支持 site / asset / point / link`);
  }

  /** 口语 → 对象（站名/编码/设备名模糊匹配，供 AI 调 resolve_entity） */
  @Get('entities/resolve')
  resolve(@Query() q: Record<string, string>) {
    const text = (q.text ?? '').trim();
    if (!text) throw new BadRequestException('text 不能为空');
    const rows = this.db.all(
      `SELECT object_type, id, name FROM object_ref
       WHERE tenant_id = ? AND (name LIKE ? OR id LIKE ? OR name LIKE ?)
       ORDER BY CASE object_type WHEN 'site' THEN 1 WHEN 'asset' THEN 2 WHEN 'link' THEN 3 ELSE 4 END, id
       LIMIT 8`,
      'local-bjgd', `%${text}%`, `%${text}%`, `%${text.replace(/[#号]/g, '')}%`,
    );
    return this.ok({
      query: text,
      candidates: rows,
      ambiguous: rows.length > 1,
      hint: rows.length > 1 ? '存在多个候选，需要用户确认' : null,
    });
  }

  @Get('topology/trace')
  trace(@Query() q: Record<string, string>) {
    if (!q.start) throw new BadRequestException('start 不能为空');
    const direction = (q.direction === 'upstream' ? 'upstream' : 'downstream') as Direction;
    const hops = Math.min(Math.max(Number(q.hops ?? 3) || 3, 1), 6);
    return this.ok(this.topology.trace(q.start, direction, hops, q.tenantId ?? 'local-bjgd'));
  }

  // ---------- 统计 ----------

  @Get('stats/catalog')
  catalog() {
    return this.ok({ items: this.stats.catalog() });
  }

  @Get('stats/summary')
  summary(@Query() q: Record<string, string>) {
    const keys = (q.metrics ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!keys.length) throw new BadRequestException('metrics 不能为空，例如 metrics=alarm_l1');
    return this.ok(this.stats.summary(keys, this.filters(q)));
  }

  @Get('stats/alarm-panel')
  alarmPanel(@Query() q: Record<string, string>) {
    return this.ok(this.stats.alarmPanel(q.tenantId ?? 'local-bjgd', q.siteId));
  }

  @Get('stats/alarm-ranking')
  alarmRanking(@Query() q: Record<string, string>) {
    return this.ok(this.stats.alarmRanking(q.tenantId ?? 'local-bjgd', q.siteId, this.limit(q.limit, 8, 20)));
  }

  @Get('stats/series')
  series(@Query() q: Record<string, string>) {
    if (!q.metric) throw new BadRequestException('metric 不能为空');
    const interval = q.interval === 'day' ? 'day' : 'hour';
    return this.ok(this.stats.series(q.metric, interval, q.splitBy, this.filters(q)));
  }

  @Get('stats/breakdown')
  breakdown(@Query() q: Record<string, string>) {
    if (!q.metric) throw new BadRequestException('metric 不能为空');
    const dim = q.dim ?? 'site';
    return this.ok(this.stats.breakdown(q.metric, dim, this.filters(q), this.limit(q.limit, 10, 50)));
  }

  private limit(raw: string | undefined, def: number, max: number): number {
    const n = Number(raw ?? def) || def;
    return Math.min(Math.max(n, 1), max);
  }
}
