/** 记忆条目 */
export interface Memory {
  id: string;
  type: 'short' | 'long' | 'profile';
  content: string;
  keywords: string[];
  importance: number; // 1-5，5 永久保留
  tenantId: string;
  createdAt: number;
  decayAt?: number; // 过期时间（long 型记忆衰减）
}

export interface MemoryStorePort {
  create(m: Omit<Memory, 'id' | 'createdAt'>): Promise<Memory>;
  retrieve(tenantId: string, query: string): Promise<Memory[]>;
  removeExpired(now?: number): Promise<void>;
}
