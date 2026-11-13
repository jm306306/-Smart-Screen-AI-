/**
 * AI 数智员工共享类型（对齐后端 v1/copilot、v1/alarms/:id/diagnosis、v1/reports、v1/ai/traces）
 */

/** 语义问数回答（POST /v1/copilot/query） */
export interface CopilotAnswer {
  question: string;
  answer: string;
  intent: {
    metric: string;
    level: string | null;
    siteId: string | null;
    from?: string | null;
    to?: string | null;
  };
  numbers: Record<string, number>;
  breakdown: Array<{ key: string; name: string; value: number; ratio?: number }>;
  card: {
    metrics?: unknown[];
    definition?: string;
    range?: string;
    sources?: string[];
    hits?: number;
    generatedAt?: string | null;
  };
  suggestions: string[];
}

/** 单条报警 AI 研判（GET /v1/alarms/:id/diagnosis） */
export interface DiagnosisAction {
  action: string;
  allowed: boolean;
  requiresApproval: boolean;
}

export interface Diagnosis {
  alarm: {
    id: string;
    level: string;
    levelText: string;
    typeName: string | null;
    title: string | null;
    status: string;
    occurTime: string | null;
    site: string | null;
    asset: string | null;
    point: string | null;
  };
  conclusion: {
    text: string;
    confidence: number;
    confidenceText: string;
    checklistOnly: boolean;
    basis: string[];
  };
  rootCauses: Array<{ cause: string; probability: number; evidence: string[] }>;
  checklist: Array<{ item: string; owner: string }>;
  impact: {
    nodes: Array<{ id: string; name: string; hop: number }>;
    links: unknown[];
    link: { id: string; name: string; capacity: number | null } | null;
    summary: string;
  };
  sop: { source: string; steps: Array<{ step: number; text: string; limit: string }> };
  similar: Array<{
    id: string;
    occurTime: string | null;
    title: string | null;
    status: string;
    resolution: string;
  }>;
  actions: DiagnosisAction[];
  forbidden: Array<{ action: string; allowed: boolean; requiresOperationTicket: boolean; note: string }>;
  card: {
    sources: string[];
    pointId: string | null;
    readings: number;
    window: string;
    hits: number;
    generatedAt: string | null;
  };
  disclaimer: string;
}

/** 报告导出（GET /v1/reports/export） */
export interface ReportExport {
  meta: Record<string, unknown>;
  format: string;
  fileName: string;
  content: string;
}

/** 受控动作中文标签（与后端 ACTION_LABEL 对齐） */
export const ACTION_LABEL: Record<string, string> = {
  ack: '确认报警',
  close: '关闭报警',
  shelve: '暂缓处理',
  mark_false: '标记误报',
  assign: '派发工单',
};

/** 报警状态中文映射 */
export const STATUS_TEXT: Record<string, string> = {
  active: '未确认',
  open: '未确认',
  pending: '未确认',
  ack: '已确认',
  closed: '已关闭',
  shelved: '已搁置',
  false_positive: '误报',
};

/** 等级中文映射 */
export const LEVEL_TEXT: Record<string, string> = {
  L1: '一级',
  L2: '二级',
  L3: '三级',
  L4: '四级',
};
