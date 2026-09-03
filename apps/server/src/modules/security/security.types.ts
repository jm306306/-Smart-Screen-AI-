/**
 * 安全扫描领域类型
 * 对齐 strix（AI 驱动渗透测试）的输出模型：发现 + 修复导向。
 */
export type ScanSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface ScanFinding {
  id: string;
  title: string;
  severity: ScanSeverity;
  category: string; // XSS / SQLi / SSRF / 敏感信息泄露 / 越权 ...
  description: string;
  evidence?: string; // PoC / 请求-响应
  remediation: string; // 修复路径（发现+修复导向）
  cwe?: string;
  cvss?: string; // CVSS 向量（strix 报告字段）
  source?: string; // 来源文件（strix_runs 报告文件）
}

export interface ScanSummary {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
}

export type ScanStatus = 'queued' | 'running' | 'done' | 'failed';

export interface ScanResult {
  id: string;
  projectId: string;
  target: string; // 目标 URL 或源码目录
  strategy: string; // 扫描策略：appsec / api / auth / full
  status: ScanStatus;
  engine: 'strix' | 'mock';
  startedAt: string;
  finishedAt?: string;
  summary: ScanSummary;
  findings: ScanFinding[];
  reportUrl?: string; // strix 生成报告链接
  error?: string;
}

export interface ScanRequest {
  projectId: string;
  target: string;
  strategy?: string;
  tenantId: string;
}

/** 扫描门禁结论（pre-deploy 用） */
export interface ScanGate {
  passed: boolean;
  blocking: number; // critical + high 数量
  reportId: string | null;
  reason?: string;
}
