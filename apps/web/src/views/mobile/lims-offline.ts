/**
 * 移动端离线补传 + 定位（LIMS 现场采样用）
 *
 * 现场经常没信号，所以三个写动作（采样留痕 / 接样 / 录结果）走同一条通道：
 *   在线 → 直接发；离线或发失败 → 落到 localStorage，联网后按顺序补传。
 * 每条操作都带一个本地生成的 key，服务端拿它做幂等：
 * 同一 key 同内容返回第一次的结果（replay），同 key 不同内容直接 409 拒绝覆盖。
 * 这样"补传"永远不会把一条结果写成两条，也不会用旧值盖掉别人刚改的新值。
 */
import { limsApi, limsMobileApi } from '../admin/lims-api';

export type OpKind = 'collect' | 'receive' | 'result';

export interface QueuedOp {
  key: string;
  kind: OpKind;
  label: string;
  at: string;
  sampleId?: string;
  taskId?: string;
  unit?: string;
  body: Record<string, unknown>;
}

const KEY = 'lims.m.queue.v1';

export function loadQueue(): QueuedOp[] {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? (arr as QueuedOp[]) : [];
  } catch { return []; }
}

export function saveQueue(list: QueuedOp[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 存储满/隐私模式：忽略，界面仍有内存态 */ }
}

export function newKey(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function send(op: QueuedOp): Promise<unknown> {
  if (op.kind === 'receive') return limsMobileApi.receive(op.sampleId!, op.body);
  if (op.kind === 'collect') return limsMobileApi.collect(op.sampleId!, op.body);
  return limsApi.enterResult(
    op.taskId!, String(op.body.result ?? ''), op.unit, String(op.body.clientReqId ?? op.key),
  );
}

export interface FlushResult { sent: number; left: number; conflict: number }

/**
 * 顺序补传。返回已发送数 / 剩余数 / 冲突数。
 * 失败分两类：内容和第一次不一致（409）—— 保留在队列里等人工处理；
 * 其他（断网、5xx）—— 停止本轮，剩下的下次联网再传，避免把队列搅乱。
 */
export async function flushQueue(onChange?: (list: QueuedOp[]) => void): Promise<FlushResult> {
  let list = loadQueue();
  let sent = 0;
  let conflict = 0;
  for (const op of [...list]) {
    try {
      await send(op);
      sent += 1;
      list = list.filter((x) => x.key !== op.key);
      saveQueue(list);
      onChange?.(list);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('不一致')) {
        conflict += 1;
        continue;
      }
      break;
    }
  }
  return { sent, left: list.length, conflict };
}

export interface Geo { lat: number; lng: number; acc: number | null }

/**
 * 取一次定位。采不到就返回 null——宁可字段空着，也不编一个坐标进审计链。
 * 超时 8 秒：现场等太久不如先干活，后面可以在样品卡上补。
 */
export function locate(timeoutMs = 8000): Promise<Geo | null> {
  return new Promise((resolve) => {
    const nav = navigator as Navigator & { geolocation?: Geolocation };
    if (!nav.geolocation) return resolve(null);
    let done = false;
    const finish = (v: Geo | null) => { if (!done) { done = true; resolve(v); } };
    const timer = setTimeout(() => finish(null), timeoutMs);
    nav.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(timer);
        finish({
          lat: Number(p.coords.latitude.toFixed(6)),
          lng: Number(p.coords.longitude.toFixed(6)),
          acc: p.coords.accuracy ? Math.round(p.coords.accuracy) : null,
        });
      },
      () => { clearTimeout(timer); finish(null); },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    );
  });
}

export function geoText(g: Geo | null): string {
  if (!g) return '未取到定位';
  return `${g.lat.toFixed(5)}, ${g.lng.toFixed(5)}${g.acc ? ` ±${g.acc}m` : ''}`;
}
