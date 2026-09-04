/** LLM 统一消息结构 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCallId?: string;
  name?: string;
}

/** 暴露给 LLM 的函数定义（JSON Schema） */
export interface ToolSchema {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** 流式返回的分块 */
export interface ChatChunk {
  type: 'text' | 'tool_call' | 'done' | 'tool_result' | 'config_saved';
  content?: string;
  toolCall?: { name: string; args: string; id: string };
  usage?: { inputTokens: number; outputTokens: number };
  /** 工具执行轨迹（由 AgentService 包装后追加到流） */
  name?: string;
  args?: Record<string, unknown>;
  ok?: boolean;
  summary?: string;
  key?: string;
  projectId?: string;
}

export interface ChatParams {
  model?: string;
  messages: ChatMessage[];
  tools?: ToolSchema[];
  temperature?: number;
  maxTokens?: number;
  cacheKey?: string;
}

/** LLM 供应商接口（对接具体模型：豆包 / Kimi / DeepSeek 等） */
export interface LlmProvider {
  chatStream(params: ChatParams, signal?: AbortSignal): AsyncIterable<ChatChunk>;
}

/** Query Engine 对外端口 */
export interface QueryEnginePort {
  chat(params: ChatParams, signal?: AbortSignal): AsyncIterable<ChatChunk>;
  abort(threadId: string): void;
}
