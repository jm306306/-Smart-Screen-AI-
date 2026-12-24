import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseSync } from 'node:sqlite';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { SCHEMA_SQL } from './schema';
import { buildSeed } from './seed';

/**
 * 平台基准库：Node 22 内置 SQLite（零原生依赖，随包分发）。
 * 库文件默认 apps/server/.data/app.db，可用 SSAI_DB_PATH 覆盖。
 */
@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private db!: DatabaseSync;

  get path(): string {
    return process.env.SSAI_DB_PATH ?? path.resolve(__dirname, '../../../../.data/app.db');
  }

  onModuleInit(): void {
    if (this.db) return;
    fs.mkdirSync(path.dirname(this.path), { recursive: true });
    this.db = new DatabaseSync(this.path);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA_SQL);
    this.migrate();

    const row = this.db.prepare('SELECT COUNT(*) AS c FROM event').get() as { c: number } | undefined;
    if (!row || Number(row.c) === 0) {
      this.logger.log(`基准库为空，开始灌入示例数据 → ${this.path}`);
      const stats = buildSeed(this.db);
      this.logger.log(
        `seed 完成：site=${stats.sites} asset=${stats.assets} point=${stats.points} ` +
          `event=${stats.events} reading=${stats.readings} wo=${stats.workOrders}`,
      );
    } else {
      this.logger.log(`基准库就绪 → ${this.path}（event=${row.c}）`);
    }
  }

  onModuleDestroy(): void {
    this.db?.close();
  }

  /**
   * 台账增量列（幂等）。
   *
   * 存量客户库已经有 asset/point 数据，不能重建表，只能补列。
   * SQLite 没有 ADD COLUMN IF NOT EXISTS，所以按 PRAGMA 判一遍再 ALTER。
   * 这里只加可空列，不改已有列的类型与约束，老数据的读路径完全不受影响。
   */
  private migrate(): void {
    const added: string[] = [];
    const columns: Array<[string, string, string]> = [
      // 设备台账：协议、所属网关、现场地址、心跳
      ['asset', 'protocol', 'TEXT'],
      ['asset', 'gateway_id', 'TEXT'],
      ['asset', 'ip', 'TEXT'],
      ['asset', 'last_seen', 'TEXT'],
      // 点位映射：协议地址、采集参数、采样周期、启停、最近值快照
      ['point', 'protocol', 'TEXT'],
      ['point', 'address', 'TEXT'],
      ['point', 'params', 'TEXT'],
      ['point', 'sampling', 'INTEGER DEFAULT 5000'],
      ['point', 'enabled', 'INTEGER DEFAULT 1'],
      ['point', 'last_value', 'REAL'],
      ['point', 'last_ts', 'TEXT'],
    ];
    for (const [table, column, ddl] of columns) {
      const cols = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
      if (cols.some((c) => c.name === column)) continue;
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
      added.push(`${table}.${column}`);
    }
    if (added.length) this.logger.log(`台账列迁移完成：${added.join(', ')}`);

    // 网关凭证表：老库也要补上，SCHEMA_SQL 只对新库首次生效
    this.db.exec(`CREATE TABLE IF NOT EXISTS device_key (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, gateway_id TEXT NOT NULL, name TEXT NOT NULL,
      prefix TEXT NOT NULL, key_hash TEXT NOT NULL, status TEXT DEFAULT 'enabled',
      last_used TEXT, created_at TEXT, created_by TEXT
    )`);
  }

  /** 访问前自愈：模块初始化钩子的执行顺序不保证，谁先用到库谁负责把它建起来 */
  private ensure(): void {
    if (!this.db) this.onModuleInit();
  }

  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[] {
    this.ensure();
    return this.db.prepare(sql).all(...params) as T[];
  }

  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T | undefined {
    this.ensure();
    return this.db.prepare(sql).get(...params) as T | undefined;
  }

  run(sql: string, ...params: unknown[]): void {
    this.ensure();
    this.db.prepare(sql).run(...params);
  }

  exec(sql: string): void {
    this.ensure();
    this.db.exec(sql);
  }

  transaction<T>(fn: () => T): T {
    this.ensure();
    this.db.exec('BEGIN');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
}
