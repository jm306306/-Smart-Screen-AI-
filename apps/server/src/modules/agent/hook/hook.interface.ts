/** 钩子事件枚举 */
export type HookEvent =
  | 'pre-tool'
  | 'post-tool'
  | 'session-start'
  | 'message-complete'
  | 'pre-generate'
  | 'post-generate'
  | 'pre-deploy'
  | 'post-deploy';

/** 钩子上下文 */
export interface HookContext {
  tenantId: string;
  projectId?: string;
  userId: string;
  toolName?: string;
  args?: Record<string, unknown>;
  result?: unknown;
}

/** 钩子函数：返回 {allowed:false, reason} 可阻断 */
export interface Hook {
  event: HookEvent;
  name: string;
  run(ctx: HookContext): Promise<{ allowed: boolean; reason?: string }>;
}
