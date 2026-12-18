/**
 * 患者端动作 → 大屏联动的埋点通道
 * 任何一次真实动作都会 POST 到 /api/medical/events，大屏与联动页轮询同一份计数。
 */
export type MedicalEventType = 'register' | 'consult' | 'report' | 'triage' | 'pay' | 'aiRead';

export function emitMedicalEvent(
  type: MedicalEventType,
  payload: { patient?: string; dept?: string; detail?: string } = {},
): void {
  try {
    void fetch('/api/medical/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, ...payload }),
      keepalive: true,
    });
  } catch {
    /* 演示环境允许失败，不阻断页面流程 */
  }
}
