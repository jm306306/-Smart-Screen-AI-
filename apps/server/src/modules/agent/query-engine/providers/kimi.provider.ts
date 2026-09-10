import { Injectable, Logger } from '@nestjs/common';
import type { ChatChunk, ChatParams, LlmProvider } from '../query-engine.interface';

/**
 * Kimi（月之暗面 / Moonshot）大模型 Provider
 * API 兼容 OpenAI 格式：https://platform.moonshot.cn/docs
 */
@Injectable()
export class KimiProvider implements LlmProvider {
  private readonly logger = new Logger(KimiProvider.name);
  private readonly apiKey = process.env.KIMI_API_KEY ?? '';
  private readonly baseUrl = process.env.KIMI_BASE_URL ?? 'https://api.moonshot.cn/v1';
  private readonly model = process.env.KIMI_MODEL ?? 'moonshot-v1-32k';

  async *chatStream(params: ChatParams, signal?: AbortSignal): AsyncIterable<ChatChunk> {
    if (!this.apiKey) {
      throw new Error('KIMI_API_KEY not set');
    }

    const body = {
      model: params.model ?? this.model,
      messages: params.messages.map((m) => ({ role: m.role, content: m.content })),
      stream: true,
      tools: params.tools?.length
        ? params.tools.map((t) => ({
            type: 'function',
            function: { name: t.name, description: t.description, parameters: t.parameters },
          }))
        : undefined,
      temperature: params.temperature,
      max_tokens: params.maxTokens,
    };

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify(body),
      // 超时保护：LLM 流式响应 240s 无数据即中止（长 JSON 生成断流重试），避免 agent 循环无限挂死
      signal:
        typeof AbortSignal.any === 'function'
          ? AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(240_000)])
          : signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Kimi API error ${res.status}: ${text.slice(0, 300)}`);
    }

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop()!;

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data: ')) continue;
        const data = trimmed.slice(6);
        if (data === '[DONE]') return;

        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta;
          if (!delta) continue;

          // 文本增量
          if (delta.content) {
            yield { type: 'text', content: delta.content };
          }

          // 工具调用增量（OpenAI 格式）
          if (delta.tool_calls) {
            for (const tc of delta.tool_calls) {
              if (tc.id && tc.function?.name) {
                yield {
                  type: 'tool_call',
                  toolCall: { name: tc.function.name, args: tc.function.arguments ?? '{}', id: tc.id },
                };
              }
            }
          }

          // usage 信息
          if (parsed.usage) {
            yield {
              type: 'done',
              usage: {
                inputTokens: parsed.usage.prompt_tokens ?? 0,
                outputTokens: parsed.usage.completion_tokens ?? 0,
              },
            };
          }
        } catch {
          // 非 JSON 行忽略
        }
      }
    }
  }
}