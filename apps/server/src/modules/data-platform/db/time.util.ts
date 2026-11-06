/** 时间统一口径：库内 UTC（YYYY-MM-DD HH:MM:SS），接口输出 +08:00 */

export const LOCAL_OFFSET_MS = 8 * 60 * 60 * 1000;

/** Date -> 库内 UTC 字符串 */
export function toDbTime(d: Date): string {
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/** 库内 UTC 字符串 -> Date */
export function fromDbTime(s: string): Date {
  return new Date(`${s.replace(' ', 'T')}Z`);
}

/** 库内 UTC -> 接口输出（+08:00） */
export function toLocalIso(s?: string | null): string | null {
  if (!s) return null;
  const d = new Date(`${s.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getTime() + LOCAL_OFFSET_MS).toISOString().replace('Z', '+08:00');
}

/** 本地时区今天 00:00 */
export function startOfTodayLocal(): Date {
  const shifted = new Date(Date.now() + LOCAL_OFFSET_MS);
  const ymd = shifted.toISOString().slice(0, 10);
  return new Date(`${ymd}T00:00:00+08:00`);
}

/** 解析接口时间参数（ISO 8601，可带时区），非法则回退 */
export function parseTimeInput(input: string | undefined, fallback: Date): Date {
  if (!input) return fallback;
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

/** 分桶键：hour -> 2026-09-17T14:00；day -> 2026-09-17 */
export function bucketExpr(interval: 'hour' | 'day'): string {
  return interval === 'hour'
    ? "strftime('%Y-%m-%dT%H:00:00', occur_time)"
    : "strftime('%Y-%m-%dT00:00:00', occur_time)";
}
