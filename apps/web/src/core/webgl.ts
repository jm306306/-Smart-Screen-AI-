/**
 * WebGL 能力探测（大屏三维场景降级用）
 *
 * 场景：无 GPU 的容器/无头浏览器/老旧国产化终端上，THREE.WebGLRenderer 创建会抛
 * "Error creating WebGL context"，模块被 ErrorBoundary 隔离成大块"模块渲染异常"。
 * 装配阶段先探测一次，不可用时把三维场景换成二维组态（S2），页面仍然完整可读。
 */
let cached: boolean | null = null;

/** 是否具备可用的 WebGL 上下文（结果缓存，一次探测全局复用） */
export function isWebGLUsable(): boolean {
  if (cached !== null) return cached;
  try {
    const cv = document.createElement('canvas');
    const gl = (cv.getContext('webgl2') ||
      cv.getContext('webgl') ||
      cv.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    cached = Boolean(gl);
    if (gl) {
      // 探测用的上下文立即释放，避免占用浏览器有限的 WebGL context 名额
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    cached = false;
  }
  return cached;
}

/** 需要 WebGL 的三维组件名（与 component-registry 中的 key 对齐） */
export const THREE_D_COMPONENTS = new Set([
  'GisFactory3D',
  'GisStation3D',
  'Station3D',
  'PipeStation3D',
]);

/** 该组件在 WebGL 不可用时替换成的二维组件 */
export const FALLBACK_2D_COMPONENT = 'IndustryScene';
