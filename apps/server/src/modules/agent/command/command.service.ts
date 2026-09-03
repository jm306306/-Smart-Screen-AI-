import { Injectable, Logger } from '@nestjs/common';
import { SessionService } from '../session/session.service';
import { ContextCompressor } from '../context/context-compressor';
import type { ChatMessage } from '../query-engine/query-engine.interface';

export interface CommandResult {
  text: string;
  action?: 'new-session' | 'compact' | 'switch-project';
}

/**
 * Command —— slash 指令解析
 * /new /sessions /rewind /compact /project /help
 */
@Injectable()
export class CommandService {
  private readonly logger = new Logger(CommandService.name);

  constructor(
    private readonly sessions: SessionService,
    private readonly context: ContextCompressor,
  ) {}

  parse(raw: string, tenantId: string): CommandResult {
    const line = raw.trim();
    if (!line.startsWith('/')) return { text: '' };

    const [cmd, ...rest] = line.split(' ');

    switch (cmd) {
      case '/new': {
        const s = this.sessions.create({ tenantId, userId: 'current' });
        return { text: `已开启新会话 ${s.threadId}`, action: 'new-session' };
      }
      case '/sessions': {
        const list = this.sessions.list(tenantId, 10);
        const text =
          list.map((s) => `${s.threadId}  ${s.messages.at(-1)?.content ?? '(空)'}`).join('\n') || '暂无会话';
        return { text: `最近会话：\n${text}` };
      }
      case '/rewind': {
        const id = rest[0];
        const s = id ? this.sessions.rewind(id) : undefined;
        return s ? { text: `已恢复会话 ${id}` } : { text: `会话 ${id} 不存在` };
      }
      case '/compact':
        return { text: '上下文已压缩（由 ContextCompressor 执行）', action: 'compact' };
      case '/project':
        return { text: `已切换项目上下文：${rest[0] ?? ''}`, action: 'switch-project' };
      case '/help':
        return {
          text: '/new 新会话  /sessions 列表  /rewind 恢复  /compact 压缩  /project 切项目',
        };
      default:
        return { text: `未知指令 ${cmd}` };
    }
  }
}
