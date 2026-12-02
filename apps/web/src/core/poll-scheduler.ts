/**
 * 公共轮询调度器（与具体业务无关，任何绑定 binding.poll 的组件共用）
 *
 * 解决工业大屏三类老问题：
 * 1. 数据不刷新：页面隐藏 / 浏览器节流时 setInterval 停摆，回来不补拉
 * 2. 接口被打爆：同一 URL 被多个面板同时轮询，N 个定时器各拉一次
 * 3. 弱网雪崩：接口连续失败仍按原频率重试，越打越卡
 *
 * 规则：
 * - 单一时序源（500ms tick），所有任务共用一个定时器
 * - key 相同（method+url+params）且上一轮未返回时跳过本次，天然去重
 * - 连续失败按 1/2/4/8/16 倍间隔退避，封顶 6 倍；一次成功立即复位
 * - document 不可见时暂停；恢复可见时对已过期任务立即补拉一次
 * - 任务级超时由调用方自己带（fetch 侧已有 abort），这里只负责节拍
 */

export interface PollHandle {
  /** 立即执行一次 */
  kick: () => void;
  /** 取消注册 */
  dispose: () => void;
}

interface Task {
  id: number;
  key: string;
  interval: number;
  nextAt: number;
  fails: number;
  running: boolean;
  run: () => Promise<unknown> | unknown;
}

const TICK = 500;
const MAX_BACKOFF = 6;

const tasks = new Set<Task>();
let timer: ReturnType<typeof setTimeout> | undefined;
let visible = typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';
let seq = 0;

/** 同一批次内并发去重：key → 正在进行的 promise */
const inflight = new Map<string, Promise<unknown>>();

function loop() {
  timer = setTimeout(() => {
    if (visible) {
      const now = Date.now();
      for (const t of tasks) {
        if (t.running || now < t.nextAt) continue;
        void fire(t);
      }
    }
    loop();
  }, TICK);
}

async function fire(t: Task) {
  t.running = true;
  let shared = inflight.get(t.key);
  if (!shared) {
    shared = Promise.resolve(t.run()).finally(() => inflight.delete(t.key));
    inflight.set(t.key, shared);
  }
  try {
    await shared;
    t.fails = 0;
    t.nextAt = Date.now() + t.interval;
  } catch {
    t.fails = Math.min(MAX_BACKOFF, 2 ** (t.fails + 1));
    t.nextAt = Date.now() + t.interval * t.fails;
  } finally {
    t.running = false;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    const wasHidden = !visible;
    visible = document.visibilityState !== 'hidden';
    // 回到前台：把所有已过期任务的 nextAt 拨到当下，下一拍统一补拉
    if (!wasHidden && visible) {
      const now = Date.now();
      for (const t of tasks) if (t.nextAt <= now) t.fails = 0;
    }
  });
}

/**
 * 注册一个轮询任务。
 * @param run 实际拉取函数，抛错即视为失败（触发退避）
 * @param interval 成功后的基础间隔（毫秒）
 * @param key 去重键，建议 `method url?params`
 */
export function poll(run: () => Promise<unknown> | unknown, interval: number, key?: string): PollHandle {
  const id = ++seq;
  const task: Task = {
    id,
    key: key ?? `task:${id}`,
    interval: Math.max(1000, interval),
    nextAt: Date.now(),
    fails: 0,
    running: false,
    run,
  };
  tasks.add(task);
  if (!timer) loop();
  return {
    kick: () => void fire(task),
    dispose: () => tasks.delete(task),
  };
}

/** 供调试面板 / 单测使用：当前在册任务数与降级情况 */
export function pollStats() {
  let running = 0;
  let backoff = 0;
  for (const t of tasks) {
    if (t.running) running += 1;
    if (t.fails > 1) backoff += 1;
  }
  return { total: tasks.size, running, backoff };
}
