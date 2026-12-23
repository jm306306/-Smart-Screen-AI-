import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../data-platform/db/database.service';

/**
 * 医疗演示态持久化。
 *
 * 现状与取舍：医疗域的业务对象（报告 / 质控条目 / 处方 / 消息 / 事件流）目前是单租户演示数据，
 * 体量在几十条量级。这里用"整态快照"落库（一张 medical_state 表，一次写入一个 JSON），
 * 换来的是：进程重启不清零、写入原子、读回简单；代价是不能按行做并发增量更新。
 * 一旦要支持多租户/多医院并发，应换成 report / qc_item / prescription 的行级表 + 版本号乐观锁。
 */
@Injectable()
export class MedicalStoreService implements OnModuleInit {
  private readonly logger = new Logger('MedicalStore');
  private readonly key = 'medical';

  constructor(private readonly db: DatabaseService) {}

  private ready = false;

  onModuleInit(): void {
    this.ensureSchema();
  }

  /** 建表自愈：控制器与存储的初始化顺序不确定，读/写前先保证表在 */
  private ensureSchema(): void {
    if (this.ready) return;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS medical_state (
        id TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    this.ready = true;
  }

  /** 把库里保存的字段合并回内存态（只覆盖确有值的键，避免旧快照缺字段时把种子打空） */
  hydrate(target: Record<string, any>): boolean {
    this.ensureSchema();
    const row = this.db.get<{ payload: string }>('SELECT payload FROM medical_state WHERE id = ?', this.key);
    if (!row?.payload) return false;
    try {
      const saved = JSON.parse(row.payload) as Record<string, unknown>;
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined || v === null) continue;
        target[k] = v;
      }
      const reports = Array.isArray(target.reports) ? target.reports.length : 0;
      const qc = Array.isArray(target.qc) ? target.qc.length : 0;
      this.logger.log(`已从库中恢复医疗态：报告 ${reports} 份 / 质控 ${qc} 条 / 事件 ${(target.events ?? []).length} 条`);
      return true;
    } catch (e) {
      this.logger.error(`医疗态快照解析失败，回退种子数据：${(e as Error).message}`);
      return false;
    }
  }

  save(state: Record<string, unknown>): void {
    this.ensureSchema();
    this.db.run(
      'INSERT INTO medical_state (id, payload, updated_at) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at',
      this.key,
      JSON.stringify(state),
      new Date().toISOString(),
    );
  }
}
