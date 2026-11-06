import { Injectable } from '@nestjs/common';
import { DatabaseService } from './db/database.service';

export type Direction = 'downstream' | 'upstream';

export interface TraceNode {
  id: string;
  name: string | null;
  depth: number;
}

@Injectable()
export class TopologyService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * 沿链路追溯。downstream / upstream 由 link.direction 决定，
   * 双向链路在两侧都可通行；depth 上限用于防止环。
   */
  trace(startId: string, direction: Direction, hops: number, tenantId = 'local-bjgd') {
    const fwd = direction === 'downstream'
      ? [`'forward'`, `'reverse'`]
      : [`'reverse'`, `'forward'`];

    const rows = this.db.all<{ node: string; depth: number }>(
      `WITH RECURSIVE edges(src, dst) AS (
         SELECT from_id, to_id FROM link
         WHERE tenant_id = ? AND direction IN (${fwd[0]}, 'bidirectional')
         UNION ALL
         SELECT to_id, from_id FROM link
         WHERE tenant_id = ? AND direction IN (${fwd[1]}, 'bidirectional')
       ),
       walk(node, depth) AS (
         SELECT dst, 1 FROM edges WHERE src = ?
         UNION ALL
         SELECT e.dst, w.depth + 1
         FROM edges e JOIN walk w ON e.src = w.node
         WHERE w.depth < ?
       )
       SELECT node, MIN(depth) AS depth FROM walk GROUP BY node ORDER BY depth`,
      tenantId, tenantId, startId, Math.min(Math.max(hops, 1), 6),
    );

    const start = this.db.get<{ id: string; name: string }>(
      'SELECT id, name FROM site WHERE id = ?',
      startId,
    );

    const ids = [startId, ...rows.map((r) => r.node)];
    const placeholders = ids.map(() => '?').join(',');
    const sites = this.db.all<{ id: string; name: string }>(
      `SELECT id, name FROM site WHERE id IN (${placeholders})`,
      ...ids,
    );
    const nameMap = new Map(sites.map((s) => [s.id, s.name]));

    const nodes: TraceNode[] = [
      { id: startId, name: start?.name ?? startId, depth: 0 },
      ...rows.map((r) => ({ id: r.node, name: nameMap.get(r.node) ?? r.node, depth: r.depth })),
    ];

    const links = this.db.all<{ id: string; from_id: string; to_id: string; name: string; capacity: number }>(
      `SELECT id, from_id, to_id, name, capacity FROM link
       WHERE tenant_id = ? AND from_id IN (${placeholders}) AND to_id IN (${placeholders})`,
      tenantId, ...ids, ...ids,
    );

    return {
      start: { id: startId, name: start?.name ?? startId },
      direction,
      hops,
      nodes,
      links,
      summary: `${start?.name ?? startId} ${direction === 'downstream' ? '下游' : '上游'} ${Math.max(rows.length, 0)} 个节点`,
    };
  }
}
