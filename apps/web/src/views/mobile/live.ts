/**
 * 患者端动作 → 大屏联动的埋点通道
 * 任何一次真实动作都会 POST 到 /api/medical/events，大屏与联动页轮询同一份计数。
 */
export type MedicalEventType = 'register' | 'consult' | 'report' | 'triage' | 'pay' | 'aiRead' | 'critical';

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

export interface LiveNotice {
  id: number;
  level: 'critical' | 'info';
  title: string;
  desc: string;
  patient: string;
  at: string;
}

export interface LiveQueueRow {
  time: string;
  patient: string;
  dept: string;
  action: string;
  status: string;
}

/** 医生端接诊台：拉取同一条事件流的最近到达记录（与大屏 nav1 队列同源） */
export async function fetchLiveQueue(): Promise<LiveQueueRow[]> {
  try {
    const r = await fetch('/api/medical/live/queue', { cache: 'no-store' });
    const j = await r.json();
    return (j?.data?.list ?? []) as LiveQueueRow[];
  } catch {
    return [];
  }
}

/** 患者端消息中心：拉取医生端回传的提醒（危急值处置等） */
export async function fetchNotices(): Promise<LiveNotice[]> {
  try {
    const r = await fetch('/api/medical/notices', { cache: 'no-store' });
    const j = await r.json();
    return (j?.data?.notices ?? []) as LiveNotice[];
  } catch {
    return [];
  }
}

/** 医生端：处置后回传患者一条提醒，同时在大屏事件流留痕 */
export async function pushNotice(payload: {
  level?: 'critical' | 'info';
  title?: string;
  desc?: string;
  patient?: string;
}): Promise<number> {
  try {
    const r = await fetch('/api/medical/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const j = await r.json();
    return Number(j?.data?.notices ?? 0);
  } catch {
    return 0;
  }
}
