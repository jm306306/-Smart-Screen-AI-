import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from './db/database.service';
import { toDbTime, toLocalIso } from './db/time.util';

const KINDS = new Set(['copilot', 'diagnosis', 'report']);
const REVIEW_STATUS = new Set(['pending', 'accepted', 'corrected', 'rejected']);

export interface TraceInput {
  kind: string;
  context: Record<string, unknown>;
  aiResult?: string | null;
  action?: string | null;
  outcome?: string | null;
  modelVersion?: string | null;
  toolVersion?: string | null;
  eventId?: string | null;
}

/**
 * 强化样本五元组沉淀（§28.3）：上下文 / AI 结论 / 人工结论 / 处置动作 / 结果。
 * 现场默认只存本地；回流前必须脱敏评审，红线样本不入表（§28.5）。
 */
@Injectable()
export class AiTraceService {
  constructor(private readonly db: DatabaseService) {}

  record(input: TraceInput, tenantId = 'local-bjgd') {
    if (!KINDS.has(input.kind)) throw new BadRequestException(`kind 仅支持 ${Array.from(KINDS).join(' / ')}`);
    if (!input.context || typeof input.context !== 'object') throw new BadRequestException('context 必须为结构化对象');

    const id = `trace-${randomUUID()}`;
    const now = toDbTime(new Date());
    this.db.run(
      `INSERT INTO ai_trace
        (id, tenant_id, kind, context_json, ai_result, action, outcome, model_version, tool_version, event_id, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      id, tenantId, input.kind, JSON.stringify(input.context),
      input.aiResult ?? null, input.action ?? null, input.outcome ?? null,
      input.modelVersion ?? null, input.toolVersion ?? null, input.eventId ?? null, now,
    );
    return this.get(id, tenantId);
  }

  list(tenantId = 'local-bjgd', kind?: string, limit = 50) {
    const cap = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const rows = this.db.all<Record<string, unknown>>(
      `SELECT * FROM ai_trace WHERE tenant_id = ? ${kind ? 'AND kind = ?' : ''}
       ORDER BY created_at DESC LIMIT ?`,
      ...(kind ? [tenantId, kind, cap] : [tenantId, cap]),
    );
    return rows.map((r) => this.mapRow(r));
  }

  review(id: string, humanResult: string | null, status: string, tenantId = 'local-bjgd') {
    if (!REVIEW_STATUS.has(status)) throw new BadRequestException(`status 仅支持 ${Array.from(REVIEW_STATUS).join(' / ')}`);
    const existing = this.db.get<Record<string, unknown>>(
      'SELECT id FROM ai_trace WHERE id = ? AND tenant_id = ?', id, tenantId,
    );
    if (!existing) throw new NotFoundException('样本不存在');
    this.db.run(
      `UPDATE ai_trace SET human_result = ?, status = ?, reviewed_at = ? WHERE id = ? AND tenant_id = ?`,
      humanResult, status, toDbTime(new Date()), id, tenantId,
    );
    return this.get(id, tenantId);
  }

  private get(id: string, tenantId: string) {
    const row = this.db.get<Record<string, unknown>>(
      'SELECT * FROM ai_trace WHERE id = ? AND tenant_id = ?', id, tenantId,
    );
    if (!row) throw new NotFoundException('样本不存在');
    return this.mapRow(row);
  }

  private mapRow(r: Record<string, unknown>) {
    let context: Record<string, unknown> = {};
    try { context = JSON.parse((r.context_json as string) || '{}'); } catch { context = {}; }
    return {
      id: r.id,
      tenantId: r.tenant_id,
      kind: r.kind,
      context,
      aiResult: r.ai_result,
      humanResult: r.human_result,
      action: r.action,
      outcome: r.outcome,
      modelVersion: r.model_version,
      toolVersion: r.tool_version,
      eventId: r.event_id,
      status: r.status,
      createdAt: toLocalIso(r.created_at as string),
      reviewedAt: toLocalIso(r.reviewed_at as string | null),
    };
  }
}
