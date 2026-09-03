import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { Memory, MemoryStorePort } from './memory.interface';

/** 内存版记忆存储（骨架阶段；生产换 SQLite+pgvector+FTS） */
@Injectable()
export class MemoryService implements MemoryStorePort {
  private readonly logger = new Logger(MemoryService.name);
  private readonly store = new Map<string, Memory>();

  async create(m: Omit<Memory, 'id' | 'createdAt'>): Promise<Memory> {
    const mem: Memory = {
      ...m,
      id: randomUUID(),
      createdAt: Date.now(),
      decayAt:
        m.type === 'long' && m.importance < 5
          ? Date.now() + 7 * 24 * 3600 * 1000 // 低重要性长期记忆 7 天衰减
          : undefined,
    };
    this.store.set(mem.id, mem);
    this.logger.log(`memory created: type=${mem.type} importance=${mem.importance}`);
    return mem;
  }

  /** 简易关键词匹配检索（生产用向量 + FTS） */
  async retrieve(tenantId: string, query: string): Promise<Memory[]> {
    await this.removeExpired();
    const q = query.toLowerCase();
    return [...this.store.values()].filter(
      (m) =>
        m.tenantId === tenantId &&
        (m.content.toLowerCase().includes(q) ||
          m.keywords.some((k) => q.includes(k.toLowerCase()))),
    );
  }

  async removeExpired(now = Date.now()): Promise<void> {
    for (const [id, m] of this.store) {
      if (m.decayAt && m.decayAt < now) this.store.delete(id);
    }
  }
}
