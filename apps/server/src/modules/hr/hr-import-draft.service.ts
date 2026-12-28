import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../data-platform/db/database.service';

const TENANT = 'local-bjgd';

/**
 * 导入试算留痕。
 *
 * 为什么要有这张表：客户在验收会上问"上周这个文件试算过吗、当时报了几行错、谁看的"，
 * 之前只有"真导了"的批次可查，试算是一次性的、什么都没留下。试算又是导入前唯一的
 * 检查动作——没有留痕，出了问题只能靠人回忆。
 *
 * 只记结论（行数/新增/更新/错误/列白名单/文件指纹），不存整份行数据：
 * 一是体积（2000 行×几十列），二是客户花名册属于敏感数据，能少存一份就少存一份。
 */
@Injectable()
export class HrImportDraftService {
  private readonly logger = new Logger(HrImportDraftService.name);

  constructor(private readonly db: DatabaseService) {
    this.ensure();
  }

  private ensure() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS hr_import_draft (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        file_name TEXT NOT NULL DEFAULT '',
        mode TEXT NOT NULL DEFAULT '',
        fields TEXT NOT NULL DEFAULT '',
        rows INTEGER NOT NULL DEFAULT 0,
        create_n INTEGER NOT NULL DEFAULT 0,
        update_n INTEGER NOT NULL DEFAULT 0,
        noop_n INTEGER NOT NULL DEFAULT 0,
        error_n INTEGER NOT NULL DEFAULT 0,
        rows_hash TEXT NOT NULL DEFAULT '',
        hits INTEGER NOT NULL DEFAULT 1,
        created_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_hr_draft_time ON hr_import_draft(tenant_id, kind, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_hr_draft_sig ON hr_import_draft(tenant_id, kind, created_by, rows_hash);
    `);
  }

  /**
   * 记一次试算。
   *
   * 去重：同一个人、同一个文件指纹、同样的模式，30 分钟内视为"同一份文件的试算会话"，
   * 只更新计数、时间与最新的白名单（勾一列就重算一次，不去重的话一次上传能刷出十几条噪音）。
   * 白名单不进匹配键：客户在同一份文件上反复调列是很正常的动作，不该在记录里长出一排。
   */
  record(input: {
    kind: 'employee' | 'plan';
    actor: string;
    fileName?: string;
    mode?: string;
    fields?: string[] | null;
    rows: unknown[];
    summary: { create?: number; insert?: number; update?: number; noop?: number; same?: number; error?: number };
  }) {
    try {
      const now = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
      const hash = this.hashRows(input.rows);
      const fields = Array.isArray(input.fields) ? [...input.fields].sort().join(',') : '';
      const fileName = (input.fileName ?? '').slice(0, 160);
      const mode = input.mode ?? '';
      const s = input.summary;
      // 编制导入用 insert/same，员工导入用 create/noop：统一落到同一组列上，查询侧不用再分支
      const createN = s.create ?? s.insert ?? 0;
      const noopN = s.noop ?? s.same ?? 0;

      const existed = this.db.get<any>(
        `SELECT id FROM hr_import_draft
          WHERE tenant_id = ? AND kind = ? AND created_by = ? AND rows_hash = ?
            AND file_name = ? AND mode = ?
            AND updated_at >= datetime('now','+8 hours','-30 minutes')
          ORDER BY updated_at DESC LIMIT 1`,
        TENANT, input.kind, input.actor, hash, fileName, mode,
      );
      if (existed) {
        this.db.run(
          `UPDATE hr_import_draft
              SET hits = hits + 1, rows = ?, create_n = ?, update_n = ?, noop_n = ?, error_n = ?,
                  fields = ?, updated_at = ?
            WHERE id = ?`,
          input.rows.length, createN, s.update ?? 0, noopN, s.error ?? 0, fields, now, existed.id,
        );
        return existed.id;
      }

      const id = `DR${Date.now().toString(36).toUpperCase()}${randomUUID().slice(0, 4).toUpperCase()}`;
      this.db.run(
        `INSERT INTO hr_import_draft
           (id, tenant_id, kind, file_name, mode, fields, rows, create_n, update_n, noop_n, error_n,
            rows_hash, hits, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, TENANT, input.kind, fileName, mode, fields, input.rows.length,
        createN, s.update ?? 0, noopN, s.error ?? 0, hash, 1, input.actor, now, now,
      );
      // 只留最近 200 条：试算记录是"最近发生过什么"，不是归档账本
      this.db.run(
        `DELETE FROM hr_import_draft WHERE tenant_id = ? AND id NOT IN (
           SELECT id FROM hr_import_draft WHERE tenant_id = ? ORDER BY updated_at DESC LIMIT 200
         )`,
        TENANT, TENANT,
      );
      return id;
    } catch (e: any) {
      // 留痕失败不能把试算本身弄挂：试算没有副作用，记录是附加能力
      this.logger.warn(`试算留痕写入失败：${e?.message ?? e}`);
      return '';
    }
  }

  /**
   * 行数据指纹：记的时候、比的时候必须是同一个函数，否则"核验"只是自欺。
   * 用 JSON 字符串的 sha1 前 16 位——不需要密码学强度，只需要"改了就变"。
   */
  private hashRows(rows: unknown[]): string {
    return createHash('sha1').update(JSON.stringify(rows)).digest('hex').slice(0, 16);
  }

  /**
   * 导入时核验：这份行数据，是不是它声称的那次试算？
   *
   * 只比 id 不够——客户完全可能"试算旧文件、导入新文件"，两次都合法，结果写的是没人看过的值。
   * 所以重算一次指纹：对不上就要求重新试算。
   */
  verify(id: string, kind: 'employee' | 'plan', rows: unknown[]) {
    const row = this.db.get<any>(
      `SELECT * FROM hr_import_draft WHERE tenant_id = ? AND id = ? AND kind = ?`, TENANT, id, kind,
    );
    if (!row) throw new BadRequestException('这次导入对应的试算记录不存在（可能已被清理），请重新试算');
    if (this.hashRows(rows) !== row.rows_hash) {
      throw new BadRequestException('这份表和你试算的不是同一份内容（文件被改过），请重新试算再导入');
    }
    return row;
  }

  /** 批次上反查该次试算：批次列表里直接看到"试算过几次、最后一版勾了几列" */
  byId(id: string) {
    return this.db.get<any>(
      `SELECT id, kind, file_name, fields, rows, create_n, update_n, noop_n, error_n, hits,
              created_by, created_at, updated_at
         FROM hr_import_draft WHERE tenant_id = ? AND id = ?`,
      TENANT, id,
    ) || null;
  }

  list(kind?: string, limit = 30) {
    const n = Math.max(1, Math.min(100, Number(limit) || 30));
    const rows = kind
      ? this.db.all<any>(
        `SELECT * FROM hr_import_draft WHERE tenant_id = ? AND kind = ? ORDER BY updated_at DESC LIMIT ?`,
        TENANT, kind, n,
      )
      : this.db.all<any>(
        `SELECT * FROM hr_import_draft WHERE tenant_id = ? ORDER BY updated_at DESC LIMIT ?`, TENANT, n,
      );
    return {
      rows: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        fileName: r.file_name,
        mode: r.mode,
        fields: r.fields ? r.fields.split(',') : [],
        rows: r.rows,
        summary: { create: r.create_n, update: r.update_n, noop: r.noop_n, error: r.error_n },
        hits: r.hits,
        createdBy: r.created_by,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    };
  }
}
