import { Injectable, Logger, Optional } from '@nestjs/common';
import type { ChatChunk, ChatMessage, ChatParams, LlmProvider, QueryEnginePort, ToolSchema } from './query-engine.interface';
import { LlmProviderRegistry } from './providers/registry';

/**
 * 供应商适配器：对接具体 LLM（豆包 / DeepSeek / Kimi / 本地）
 * 骨架阶段提供 mock 实现，接真实模型时实现 chatStream 即可。
 */
/** Mock Provider：模拟流式输出与工具调用，便于本地跑通链路 */
export class MockLlmProvider implements LlmProvider {
  async *chatStream(params: ChatParams, _signal?: AbortSignal): AsyncIterable<ChatChunk> {
    const last = params.messages[params.messages.length - 1];
    if (params.tools?.length && (last.role === 'user' || last.role === 'tool')) {
      // 模拟：调用第一个工具
      const tool = params.tools[0];
      yield {
        type: 'tool_call',
        toolCall: { name: tool.name, args: '{}', id: 'mock-tool-call-1' },
      };
      yield { type: 'done', usage: { inputTokens: 100, outputTokens: 10 } };
      return;
    }
    yield { type: 'text', content: `（Mock）收到你的需求，本轮将据此装配大屏页面。` };
    yield { type: 'done', usage: { inputTokens: 100, outputTokens: 20 } };
  }
}

/**
 * Query Engine —— 统一封装 LLM 调用
 * 覆盖：stream 流式 / abort 取消 / error 错误处理 / retry 重试 / rate-limit / token-limit / cache
 */
@Injectable()
export class QueryEngine implements QueryEnginePort {
  private readonly logger = new Logger(QueryEngine.name);
  private readonly aborts = new Map<string, AbortController>();
  private readonly tokenLimit = 256_000;
  /** 简易限流：每 key 每分钟最大请求数 */
  private readonly rateBuckets = new Map<string, { count: number; resetAt: number }>();

  constructor(@Optional() providerOrRegistry?: LlmProvider | LlmProviderRegistry) {
    this.registry =
      providerOrRegistry instanceof LlmProviderRegistry
        ? providerOrRegistry
        : new LlmProviderRegistry();
    // 兼容旧用法：显式传入单个 provider 时优先（mock 之外只此一个）
    if (providerOrRegistry && !(providerOrRegistry instanceof LlmProviderRegistry)) {
      this.explicit = providerOrRegistry;
    }
  }
  private readonly registry: LlmProviderRegistry;
  private readonly explicit?: LlmProvider;

  private checkRateLimit(key: string, maxPerMinute = 60): void {
    const now = Date.now();
    const bucket = this.rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      this.rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      return;
    }
    bucket.count += 1;
    if (bucket.count > maxPerMinute) {
      throw new Error(`rate-limit exceeded for key=${key}`);
    }
  }

  private estimateTokens(msgs: ChatMessage[]): number {
    return msgs.reduce((n, m) => n + Math.ceil(m.content.length / 2), 0);
  }

  async *chat(params: ChatParams, signal?: AbortSignal): AsyncIterable<ChatChunk> {
    const threadId = params.cacheKey ?? 'default';
    this.checkRateLimit(threadId);

    // token-limit 预检
    if (this.estimateTokens(params.messages) > this.tokenLimit) {
      throw new Error(`token-limit exceeded: 需先压缩 Context（/compact）`);
    }

    // abort 支持
    const controller = new AbortController();
    this.aborts.set(threadId, controller);
    const merged = signal ? this.mergeSignals(signal, controller.signal) : controller.signal;

    // retry：最多 3 次，退避 5s/20s/60s（长生成断流后给 LLM 喘息，避免立即重试再次超时）
    // provider 选择：params.provider 指定（mock/doubao/kimi）；未指定时回退旧单例行为
    const selected = this.explicit ?? this.registry.get(params.provider);
    let attempt = 0;
    for (;;) {
      try {
        for await (const chunk of selected.chatStream(params, merged)) {
          yield chunk;
        }
        break;
      } catch (err) {
        attempt += 1;
        if (attempt >= 3 || merged.aborted) throw err;
        const delay = Math.min(5_000 * 3 ** attempt, 60_000);
        this.logger.warn(`retry(${attempt}) after ${delay}ms: ${String(err)}`);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
    this.aborts.delete(threadId);
  }

  abort(threadId: string): void {
    this.aborts.get(threadId)?.abort();
  }

  private mergeSignals(a: AbortSignal, b: AbortSignal): AbortSignal {
    const c = new AbortController();
    const onA = () => c.abort();
    const onB = () => c.abort();
    if (a.aborted) c.abort();
    else a.addEventListener('abort', onA, { once: true });
    if (b.aborted) c.abort();
    else b.addEventListener('abort', onB, { once: true });
    return c.signal;
  }
}
