import { Logger } from '@nestjs/common';
import type { ChatChunk, ChatParams, LlmProvider } from '../query-engine.interface';
import { MockLlmProvider } from '../query-engine';
import { DoubaoProvider } from './doubao.provider';
import { KimiProvider } from './kimi.provider';

/**
 * LLM Provider 注册表（多 LLM 效果评估基础）：
 * 同时持有 mock / doubao / kimi 三个 provider，按名称取用；
 * 真实 provider 缺少 API Key 时自动回退 mock（不会中断链路）。
 * QueryEngine.chat 通过 params.provider 选择模型，同一次请求可并行对比多家。
 */
export class LlmProviderRegistry {
  private readonly logger = new Logger(LlmProviderRegistry.name);
  private readonly providers = new Map<string, LlmProvider>();
  private readonly fallbacks = new Map<string, string>(); // providerName -> 回退原因

  constructor() {
    this.providers.set('mock', new MockLlmProvider());
    this.tryRegister('doubao', () => new DoubaoProvider(), 'DOUBAO_API_KEY');
    this.tryRegister('kimi', () => new KimiProvider(), 'KIMI_API_KEY');
    this.logger.log(
      `LLM provider registry ready: ${[...this.providers.keys()].join(', ')}` +
        (this.fallbacks.size ? `（回退 mock：${[...this.fallbacks.entries()].map(([k, v]) => `${k}(${v})`).join('、')}）` : ''),
    );
  }

  private tryRegister(name: string, factory: () => LlmProvider, keyEnv: string): void {
    try {
      if (!process.env[keyEnv]) {
        this.fallbacks.set(name, `未配置 ${keyEnv}`);
        return;
      }
      this.providers.set(name, factory());
      this.logger.log(`LLM provider registered: ${name}`);
    } catch (e) {
      this.fallbacks.set(name, String((e as Error).message));
    }
  }

  /** 取 provider；未知名称或已回退 → mock（保证链路不断） */
  get(name?: string): LlmProvider {
    if (!name || name === 'mock') return this.providers.get('mock')!;
    return this.providers.get(name) ?? this.providers.get('mock')!;
  }

  /** 当前可用的 provider 清单（供对比 UI 展示） */
  list(): Array<{ name: string; available: boolean; fallbackReason?: string }> {
    return ['mock', 'doubao', 'kimi'].map((n) => ({
      name: n,
      available: this.providers.has(n),
      fallbackReason: this.fallbacks.get(n),
    }));
  }
}
