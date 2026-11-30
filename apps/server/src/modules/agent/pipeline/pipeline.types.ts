/** 装配流水线：状态图执行的数据结构
 * 不引外部编排框架，节点复用现有 Tool / 模板 / Schema 校验；
 * 状态落盘到 .data/runs/<runId>.json，可中断后可恢复。 */

export type PipelineNodeId = 'intake' | 'skeleton' | 'validate' | 'repair' | 'preview' | 'publish' | 'END';

export type PipelineStatus = 'running' | 'waiting-human' | 'done' | 'failed';

export interface PipelineAudit {
  pass: boolean;
  score: number;
  issues: Array<{ severity: string; message: string }>;
}

export interface PipelinePage {
  /** 页面 id（同一项目内唯一，重跑覆盖，天然幂等） */
  id: string;
  title: string;
  menuKey: string;
  layout: string;
  /** 完整页面配置；LLM 模式下由模型产出 */
  page?: Record<string, unknown>;
  ok: boolean;
  errors?: string[];
  audit?: PipelineAudit;
  /** 该页被修复的次数 */
  repairs: number;
}

export interface PipelineRunNodeRecord {
  node: string;
  at: string;
  ok: boolean;
  message?: string;
}

export interface PipelineRun {
  runId: string;
  tenantId: string;
  userId: string;
  projectId: string;
  workspaceDir: string;
  input: string;
  provider?: string;
  mode: 'template' | 'llm';
  templateKey?: string;
  templateName?: string;
  pages: PipelinePage[];
  nodes: PipelineRunNodeRecord[];
  /** 下一个要跑的节点 */
  next: PipelineNodeId;
  status: PipelineStatus;
  /** 修复回边次数（有上限，防止烧 token） */
  attempts: number;
  /** 人审节点的确认标记 */
  confirmed: boolean;
  summary?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PipelineEvent {
  type: 'node-start' | 'node-end' | 'log' | 'waiting' | 'done' | 'error';
  node?: string;
  message?: string;
  data?: unknown;
}

/** 节点处理函数：直接修改 run，返回下一跳 */
export type PipelineNodeResult = {
  next?: PipelineNodeId;
  status?: PipelineStatus;
  message?: string;
  /** 返回 true 表示要停下来等人确认 */
  interrupt?: boolean;
};

export type PipelineNodeHandler = (run: PipelineRun) => Promise<PipelineNodeResult>;
