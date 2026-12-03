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
export async function askCopilot(
  question: string,
  tenantId: string,
  projectId?: string,
  pageId?: string,
): Promise<CopilotAnswer> {
  const res = await http.post('/v1/copilot/query', { question, tenantId, projectId, pageId });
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
export type ReportKind = 'today' | 'daily' | 'review' | 'topic';

export async function exportReport(
  type: ReportKind,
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
  saveBlob(blob, fileName);
}

/** 二进制报告格式（后端 /v1/reports/download 支持） */
export type ReportBinaryFormat = 'pdf' | 'docx' | 'xlsx';

const BINARY_MIME: Record<ReportBinaryFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** 二进制响应出错时后端返回 JSON（data 为 Blob），尽量还原可读 message */
async function readBinaryError(e: unknown): Promise<string> {
  const data = (e as { response?: { data?: unknown } })?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      try {
        const j = JSON.parse(text) as { message?: string | string[] };
        if (j?.message) return Array.isArray(j.message) ? j.message.join('；') : j.message;
      } catch {
        /* 非 JSON，落到下面截断 */
      }
      return text.slice(0, 160) || '下载失败';
    } catch {
      return '下载失败';
    }
  }
  if (data && typeof data === 'object' && 'message' in data) {
    const m = (data as { message?: string | string[] }).message;
    return Array.isArray(m) ? m.join('；') : String(m ?? '下载失败');
  }
  return (e as Error)?.message ?? '下载失败';
}

/**
 * 下载 PDF / Word / Excel 报告。
 * 拦截器已把响应替换为 data，故此处直接拿 Blob；文件名由前端按类型与日期拼（响应头不可见）。
 */
export async function downloadReportFile(
  type: ReportKind,
  format: ReportBinaryFormat,
  tenantId: string,
  extra?: { siteId?: string; from?: string; to?: string },
): Promise<string> {
  try {
    const data = (await http.get('/v1/reports/download', {
      params: { type, format, tenantId, ...extra },
      responseType: 'blob',
    })) as unknown as Blob | ArrayBuffer;
    const blob = data instanceof Blob ? data : new Blob([data as ArrayBuffer], { type: BINARY_MIME[format] });
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    // 四类报告各自起名，避免 review/topic 落回"今日报警统计"
    const STEM: Record<ReportKind, string> = {
      today: '今日报警统计',
      daily: '生产日报',
      review: '报警处置复盘',
      topic: '报警专题分析',
    };
    const stem = STEM[type];
    const fileName = `${stem}-${stamp}.${format}`;
    saveBlob(blob.type ? blob : new Blob([blob], { type: BINARY_MIME[format] }), fileName);
    return fileName;
  } catch (e) {
    throw new Error(await readBinaryError(e));
  }
}
