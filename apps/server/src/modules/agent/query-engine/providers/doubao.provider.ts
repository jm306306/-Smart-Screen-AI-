import { Injectable, Logger } from '@nestjs/common';
import type { ChatChunk, ChatParams, LlmProvider } from '../query-engine.interface';

/**
 * 豆包（Doubao）大模型 Provider
 * API 兼容 OpenAI 格式：https://www.doubao.com/docs
 */
@Injectable()
export class DoubaoProvider implements LlmProvider {
  private readonly logger = new Logger(DoubaoProvider.name);
  private readonly apiKey = process.env.DOUBAO_API_KEY ?? '';
  private readonly baseUrl = process.env.DOUBAO_BASE_URL ?? 'https://ark.cn-beijing.volces.com/api/v3';
  private readonly model = process.env.DOUBAO_MODEL ?? 'doubao-1.5-pro-256k';

  async *chatStream(params: ChatParams, signal?: AbortSignal): AsyncIterable<ChatChunk> {
    if (!this.apiKey) {
      throw new Error('DOUBAO_API_KEY not set');
    }

    const body = {
      model: params.model ?? this.model,
      messages: params.messages.map((m) => ({
        role: m.role,
        content: m.content,
        // tool 消息必须携带 tool_call_id，否则 API 报 MissingParameter
        ...(m.toolCallId ? { tool_call_id: m.toolCallId } : {}),
      })),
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
      throw new Error(`Doubao API error ${res.status}: ${text.slice(0, 300)}`);
    }

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    // 流式 tool_calls 是增量拼接的：按 index 累积 name + arguments，流结束时统一 flush
    const toolCalls = new Map<number, { name?: string; args: string; id?: string }>();
    const toolOrder: number[] = [];

    const flushToolCalls = function* (): Generator<ChatChunk, void, void> {
      for (const idx of toolOrder) {
        const tc = toolCalls.get(idx);
        if (!tc?.name) continue;
        yield {
          type: 'tool_call',
          toolCall: { name: tc.name, args: tc.args || '{}', id: tc.id ?? `call-${idx}` },
        };
      }
    };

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
        if (data === '[DONE]') {
          yield* flushToolCalls();
          return;
        }

        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta;
          if (!delta) continue;

          // 文本增量
          if (delta.content) {
            yield { type: 'text', content: delta.content };
          }

          // 工具调用增量（OpenAI 流式：首 chunk 含 id/name，后续 chunk 只带 arguments，按 index 累积）
          if (delta.tool_calls) {
            for (const tc of delta.tool_calls) {
              const idx = tc.index ?? 0;
              if (!toolCalls.has(idx)) {
                toolCalls.set(idx, { args: '' });
                toolOrder.push(idx);
              }
              const cur = toolCalls.get(idx)!;
              if (tc.id) cur.id = tc.id;
              if (tc.function?.name) cur.name = tc.function.name;
              if (tc.function?.arguments) cur.args += tc.function.arguments;
            }
          }

          // usage 信息（部分模型流式返回 null，缺省由上层兜底）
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
    // 流结束（未遇 [DONE]）也 flush 未完成的工具调用
    yield* flushToolCalls();
  }
}