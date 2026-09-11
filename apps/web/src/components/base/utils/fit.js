/**
 * 等比单位转换工具（适配版，供 base 组件使用）
 * 基准 1920×1080；无全局 config 依赖，独立可用。
 */

const DESIGN_WIDTH = 1920;
const DESIGN_HEIGHT = 1080;

/** px 转 vw（保留百分比原样） */
export const px2vw = (px) => {
  if (/%/.test(px)) return px;
  return `${((parseFloat(px) / DESIGN_WIDTH) * 100).toFixed(5)}vw`;
};

/** px 转 vh（保留百分比原样） */
export const px2vh = (px) => {
  if (/%/.test(px)) return px;
  return `${((parseFloat(px) / DESIGN_HEIGHT) * 100).toFixed(5)}vh`;
};

/** 根据属性名智能判断使用 vw 还是 vh */
export const px2viewport = (px, prop) => {
  const verticalProps = [
    'height',
    'min-height',
    'max-height',
    'top',
    'bottom',
    'margin-top',
    'margin-bottom',
    'padding-top',
    'padding-bottom',
    'border-top',
    'border-bottom',
    'line-height',
  ];
  const isVertical = verticalProps.some((p) => prop.includes(p));
  return isVertical ? px2vh(px) : px2vw(px);
};

/** 等比缩放因子：min(宽比, 高比)，1920×1080 下 === 1 */
const SCALE =
  typeof window === 'undefined' || !window.innerWidth
    ? 1
    : Math.min(window.innerWidth / DESIGN_WIDTH, window.innerHeight / DESIGN_HEIGHT);

/** 等比像素转纯数字（ECharts fontSize / symbolSize 等） */
export function rpx(n) {
  return n * SCALE;
}

/** 设计稿横向像素转当前屏幕物理像素 */
export function px2vwNumber(px) {
  return px * (typeof window === 'undefined' || !window.innerWidth ? 1 : window.innerWidth / DESIGN_WIDTH);
}

/** 设计稿纵向像素转当前屏幕物理像素 */
export function px2vhNumber(px) {
  return px * (typeof window === 'undefined' || !window.innerHeight ? 1 : window.innerHeight / DESIGN_HEIGHT);
}
