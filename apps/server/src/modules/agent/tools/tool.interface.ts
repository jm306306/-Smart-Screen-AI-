/** 工具权限级别（从低到高） */
export type PermissionLevel = 'read' | 'write' | 'exec' | 'network' | 'db';

/** 工具执行上下文 */
export interface ToolContext {
  tenantId: string;
  userId: string;
  projectId?: string;
  sessionId?: string;
  workspaceDir: string;
  requestId: string;
}

/** 工具定义 */
export interface Tool {
  name: string;
  description: string;
  /** JSON Schema 参数定义 */
  schema: Record<string, unknown>;
  permission: PermissionLevel;
  execute(ctx: ToolContext, args: Record<string, unknown>): Promise<unknown>;
}
