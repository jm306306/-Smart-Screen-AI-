import { Injectable, Logger } from '@nestjs/common';
import type { ChatMessage } from '../query-engine/query-engine.interface';

/**
 * Context —— 4 层压缩机制（对齐主流 Agent 设计）
 * 1. 大工具输入落盘/落库，只给路径
 * 2. 压缩 tool message（冗余精简）
 * 3. 整会话 AI 总结（带模板约束）
 * 4. 裁剪保底（保留最近 N 条）
 */
@Injectable()
export class ContextCompressor {
  private readonly logger = new Logger(ContextCompressor.name);
  private readonly maxMessages = 60;
  private readonly compactThreshold = 0.8;

  /** 预估 token 数（中文约 1 字 ~= 1.5 token） */
  estimateTokens(messages: ChatMessage[]): number {
    return messages.reduce((n, m) => n + Math.ceil(m.content.length * 1.5), 0);
  }

  /** 是否需要压缩 */
  shouldCompact(messages: ChatMessage[], tokenLimit = 256_000): boolean {
    return this.estimateTokens(messages) > tokenLimit * this.compactThreshold;
  }

  /** 层4 保底：裁剪最旧消息，保留最近 N 条（始终保留首条 system） */
  truncate(messages: ChatMessage[], keep = this.maxMessages): ChatMessage[] {
    if (messages.length <= keep) return messages;
    const system = messages.filter((m) => m.role === 'system');
    const rest = messages.filter((m) => m.role !== 'system').slice(-keep);
    return [...system, ...rest];
  }

  /** 层2：压缩 tool 消息（只保留名称与摘要） */
  compactToolMessages(messages: ChatMessage[]): ChatMessage[] {
    return messages.map((m) => {
      if (m.role === 'tool' && m.content.length > 200) {
        return { ...m, content: `[tool 结果已精简] ${m.content.slice(0, 200)}...` };
      }
      return m;
    });
  }

  /** 层1+层3 说明：大输入落盘 + 会话总结由 LLM 生成（此处留接口） */
  buildCompactionPrompt(messages: ChatMessage[]): string {
    return (
      `请用模板总结以下会话的核心信息（用户目标、已确认的页面/模块、关键约束、未完成事项），` +
      `不超过 300 字，不得添加会话中不存在的信息：\n\n` +
      messages.map((m) => `${m.role}: ${m.content}`).join('\n')
    );
  }
}
