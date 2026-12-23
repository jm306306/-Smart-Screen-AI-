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
