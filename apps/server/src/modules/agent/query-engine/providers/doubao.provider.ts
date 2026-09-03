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
      signal,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Doubao API error ${res.status}: ${text.slice(0, 300)}`);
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

          // 工具调用增量（doubao 返回 function_call）
          if (delta.tool_calls || delta.function_call) {
            // 标准 OpenAI 格式
            if (delta.tool_calls) {
              for (const tc of delta.tool_calls) {
                if (tc.id) {
                  // 新工具调用开始，先把之前的 yield 出去
                  if (tc.function?.name) {
                    yield {
                      type: 'tool_call',
                      toolCall: { name: tc.function.name, args: tc.function.arguments ?? '{}', id: tc.id },
                    };
                  }
                } else if (tc.function?.arguments) {
                  // 参数片段（若 delta.tool_call 有 new key 需 yield，但此处简化直接 yield 带 args 的完整 call）
                }
              }
            }
            // doubao 风格：function_call 字段（兼容）
            if (delta.function_call) {
              yield {
                type: 'tool_call',
                toolCall: { name: delta.function_call.name, args: delta.function_call.arguments ?? '{}', id: 'doubao-fc' },
              };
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