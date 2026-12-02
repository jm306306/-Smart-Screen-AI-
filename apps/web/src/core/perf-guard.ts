/**
 * 大屏性能守护（公共能力，任何页面/场景可挂）
 *
 * 工业现场的机器差异极大：工控机、瘦客户端、远程桌面、老笔记本，
 * 同一套 HUD 效果在开发机 60fps，到现场常常掉到 20fps 以下。
 * 这里用"实测帧率"而不是"设备猜型号"来决定降级，避免一刀切。
 *
 * 分级（写进 <html data-perf>，样式与 3D 各自响应）：
 *   0 high  全效果
 *   1 mid   停装饰动画、停时钟秒级刷新（CSS 侧处理）
 *   2 low   关混合模式/阴影，3D 降 pixelRatio 到 1，停自动旋转
 *   3 min   3D 进一步降到 0.75 pixelRatio，装饰层整体隐藏
 *
 * 升降规则：2.5s 一个窗口
 *   fps < 40 连续 2 窗 → 降 1 级（到 3 封顶）
 *   fps > 52 连续 3 窗 → 升 1 级（到 0 封底）
 * 帧率回升需要更长的观察，避免来回抖。
 */
import { readonly, ref } from 'vue';

export type PerfLevel = 0 | 1 | 2 | 3;

const level = ref<PerfLevel>(0);
const fps = ref(60);
let running = false;
let raf = 0;
let windowStart = 0;
let frames = 0;
let lowStreak = 0;
let highStreak = 0;

const WINDOW = 2500;

function apply(next: PerfLevel) {
  if (next === level.value) return;
  level.value = next;
  const label = ['high', 'mid', 'low', 'min'][next];
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.perf = label;
    window.dispatchEvent(new CustomEvent('ssai:perf', { detail: { level: next, fps: fps.value } }));
  }
}

function tick(ts: number) {
  if (!windowStart) windowStart = ts;
  frames += 1;
  const elapsed = ts - windowStart;
  if (elapsed >= WINDOW) {
    const measured = Math.round((frames / elapsed) * 1000);
    fps.value = measured;
    frames = 0;
    windowStart = ts;
    if (measured < 40) {
      lowStreak += 1;
      highStreak = 0;
      if (lowStreak >= 2 && level.value < 3) {
        apply((level.value + 1) as PerfLevel);
        lowStreak = 0;
      }
    } else if (measured > 52) {
      highStreak += 1;
      lowStreak = 0;
      if (highStreak >= 3 && level.value > 0) {
        apply((level.value - 1) as PerfLevel);
        highStreak = 0;
      }
    } else {
      lowStreak = 0;
      highStreak = 0;
    }
  }
  raf = requestAnimationFrame(tick);
}

export const perfGuard = {
  level: readonly(level),
  fps: readonly(fps),
  start() {
    if (running || typeof window === 'undefined') return;
    // 现场/验收用：?perf=0..3 直接锁定级别，方便同屏对比降级效果
    const forced = Number(new URLSearchParams(window.location.search).get('perf'));
    if (forced >= 0 && forced <= 3 && !Number.isNaN(forced)) {
      apply(forced as PerfLevel);
      return;
    }
    running = true;
    windowStart = 0;
    frames = 0;
    lowStreak = 0;
    highStreak = 0;
    raf = requestAnimationFrame(tick);
  },
  stop() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  },
  /** 现场排查用：手动锁定级别，便于录屏对比 */
  lock(next: PerfLevel) {
    apply(next);
  },
};
