/**
 * 报告质控 · 修订与撤回的"事后管理"
 *
 * 报告修订/撤回本身只是操作能力，真正需要被管理的是"谁在反复改、哪份报告刚签发就撤回"：
 *  - 同一份报告修订到第 3 版（即 ≥2 次修订）：说明初版复核不到位，必须进质控队列；
 *  - 签发后 30 分钟内撤回：大概率是签发前没核原始数据，属于流程问题而非患者问题；
 *  - 其余撤回记为常规条目，仍要留痕。
 * 质控条目可关闭（已复核 / 已整改），关闭动作同样留人留时间，不做"点一下消失"。
 */
import type { StudyReport } from './report-workflow';

export type QcRule = 'REPEAT_REVISE' | 'QUICK_RETRACT' | 'RETRACT';

export interface QcItem {
  id: number;
  rule: QcRule;
  level: 'high' | 'mid';
  studyNo: string;
  exam: string;
  patient: string;
  dept: string;
  reportNo: string;
  title: string;
  detail: string;
  at: string;
  status: 'open' | 'closed';
  closedAt?: string;
  closeNote?: string;
}

export interface QcStats {
  /** 曾签发过的报告（含已撤回）：质控率的分母，只在"已签发"里谈修订率才有意义 */
  issuedReports: number;
  revisedReports: number;
  voidedReports: number;
  reviseRate: number;
  voidRate: number;
  openCount: number;
  closedCount: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "HH:mm" 转当日分钟；跨零点按次日处理，避免 23:58 签发 00:05 撤回算出负数 */
function minutesOf(hm: string): number {
  const [h, m] = (hm.slice(-5) ?? '00:00').split(':').map((x) => Number(x) || 0);
  return h * 60 + m;
}

export function minutesBetween(from: string, to: string): number {
  const diff = minutesOf(to) - minutesOf(from);
  return diff < 0 ? diff + 24 * 60 : diff;
}

/** 修订即检查：到第 3 版说明同一份报告被改了两轮，初版复核质量要回头查 */
export function qcOnRevise(r: StudyReport, prevNo: string): Omit<QcItem, 'id'> | null {
  const ver = r.version ?? 1;
  if (ver < 3) return null;
  return {
    rule: 'REPEAT_REVISE',
    level: 'high',
    studyNo: r.studyNo,
    exam: r.exam,
    patient: r.patient,
    dept: r.dept,
    reportNo: r.reportNo ?? '',
    title: `同一报告已修订至第 ${ver} 版`,
    detail: `${prevNo} → ${r.reportNo}：累计 ${ver - 1} 次修订，初版复核与结论判定需回溯检查。`,
    at: r.issuedAt ?? '',
    status: 'open',
  };
}

/** 撤回即检查：签发后半小时内撤回，通常不是患者原因，而是签发前没核原始数据 */
export function qcOnVoid(r: StudyReport): Omit<QcItem, 'id'> {
  const mins = minutesBetween(r.issuedAt ?? '', r.voidedAt ?? '');
  const quick = mins <= 30;
  return {
    rule: quick ? 'QUICK_RETRACT' : 'RETRACT',
    level: quick ? 'high' : 'mid',
    studyNo: r.studyNo,
    exam: r.exam,
    patient: r.patient,
    dept: r.dept,
    reportNo: r.reportNo ?? '',
    title: quick ? `签发后 ${mins} 分钟即撤回` : '报告撤回',
    detail: quick
      ? `${r.reportNo} 于 ${r.issuedAt} 签发、${r.voidedAt} 撤回，签发前核片与结论复核流程需自查。原因：${r.voidReason ?? '—'}`
      : `${r.reportNo} 已撤回，原因：${r.voidReason ?? '—'}`,
    at: r.voidedAt ?? '',
    status: 'open',
  };
}

export function qcStats(reports: StudyReport[], items: QcItem[]): QcStats {
  const issued = reports.filter((r) => r.status === 'issued' || r.status === 'voided');
  const revised = issued.filter((r) => (r.version ?? 1) > 1);
  const voided = issued.filter((r) => r.status === 'voided');
  const rate = (n: number) => (issued.length ? Math.round((n / issued.length) * 1000) / 10 : 0);
  return {
    issuedReports: issued.length,
    revisedReports: revised.length,
    voidedReports: voided.length,
    reviseRate: rate(revised.length),
    voidRate: rate(voided.length),
    openCount: items.filter((i) => i.status === 'open').length,
    closedCount: items.filter((i) => i.status === 'closed').length,
  };
}

export function nowHm(d = new Date()): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
