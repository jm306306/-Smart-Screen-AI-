import { http } from '@/core/data-bridge/http';
import type { CopilotAnswer, Diagnosis, ReportExport } from './ai-types';

/** 解包统一响应包 {code,message,data}；非 0 抛错并带后端 message */
function unwrap<T>(envelope: unknown): T {
  const env = envelope as { code?: number; message?: string; data?: T };
  if (env && typeof env === 'object' && 'code' in env) {
    if (env.code === 0 || env.code === 200) return (env.data ?? (null as T)) as T;
    throw new Error(env.message ?? `请求失败（code=${env.code}）`);
  }
  return envelope as T;
}

/** 知识问答 / 智能问数：问题 → 语义解析 → 统一口径回答 */
export async function askCopilot(question: string, tenantId: string): Promise<CopilotAnswer> {
  const res = await http.post('/v1/copilot/query', { question, tenantId });
  return unwrap<CopilotAnswer>(res);
}

/** 单条报警 AI 研判 */
export async function fetchDiagnosis(alarmId: string, tenantId: string): Promise<Diagnosis> {
  const res = await http.get(`/v1/alarms/${encodeURIComponent(alarmId)}/diagnosis`, {
    params: { tenantId },
  });
  return unwrap<Diagnosis>(res);
}

/** 执行受控动作（确认/关闭/搁置/标误报/派单） */
export interface ActionPayload {
  action: string;
  actor: string;
  actorType?: 'human' | 'agent';
  reason?: string;
  approver?: string;
  assignee?: string;
}

export async function runAction(alarmId: string, payload: ActionPayload): Promise<unknown> {
  const res = await http.post(`/v1/alarms/${encodeURIComponent(alarmId)}/actions`, payload);
  return unwrap<unknown>(res);
}

/** 报告导出：返回文件名与成文内容 */
export async function exportReport(
  type: 'today' | 'daily',
  format: 'markdown' | 'csv',
  tenantId: string,
): Promise<ReportExport> {
  const res = await http.get('/v1/reports/export', { params: { type, format, tenantId } });
  return unwrap<ReportExport>(res);
}

/** 回流样本写入（pending，人工评审后再 accepted/corrected）；非阻塞 */
export async function recordTrace(input: {
  kind: 'copilot' | 'diagnosis' | 'report';
  context: Record<string, unknown>;
  aiResult?: string;
  eventId?: string;
}): Promise<void> {
  try {
    await http.post('/v1/ai/traces', input);
  } catch {
    // 样本沉淀失败不阻断主流程
  }
}

/** 触发浏览器下载成文产物 */
export function downloadText(fileName: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
