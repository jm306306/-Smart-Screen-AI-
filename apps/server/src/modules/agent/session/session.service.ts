import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';

export interface Session {
  threadId: string;
  projectId?: string;
  tenantId: string;
  userId: string;
  messages: Array<{ role: string; content: string; at: number }>;
  createdAt: number;
}

/** Session 会话管理：create / list / get / rewind / append */
@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  private readonly store = new Map<string, Session>();

  create(params: { tenantId: string; userId: string; projectId?: string }): Session {
    const session: Session = {
      threadId: randomUUID(),
      tenantId: params.tenantId,
      userId: params.userId,
      projectId: params.projectId,
      messages: [],
      createdAt: Date.now(),
    };
    this.store.set(session.threadId, session);
    this.logger.log(`session created: ${session.threadId}`);
    return session;
  }

  get(threadId: string): Session | undefined {
    return this.store.get(threadId);
  }

  /** 最近 N 个会话 */
  list(tenantId: string, limit = 20): Session[] {
    return [...this.store.values()]
      .filter((s) => s.tenantId === tenantId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }

  /** 回滚到某会话（对应 /rewind） */
  rewind(threadId: string): Session | undefined {
    return this.get(threadId);
  }

  append(threadId: string, role: string, content: string): void {
    const s = this.get(threadId);
    if (s) s.messages.push({ role, content, at: Date.now() });
  }

  /** 重置为新会话（对应 /new） */
  clear(threadId: string): void {
    this.get(threadId)?.messages.splice(0);
  }
}
