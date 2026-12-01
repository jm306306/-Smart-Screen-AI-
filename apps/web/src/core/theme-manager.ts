import type { ThemeConfig } from '@ssai/core-schema';
import { applyChartTheme, rethemeExistingCharts } from './chart-theme';

/**
 * 主题管理器：Design Token 驱动换肤。
 * 将主题 tokens 写入 CSS 变量，实现运行时换肤（vue3-colorpicker 可调色覆盖）。
 */
function hueOf(hex: string): number | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const r = parseInt(m[1].slice(0, 2), 16) / 255;
  const g = parseInt(m[1].slice(2, 4), 16) / 255;
  const b = parseInt(m[1].slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** 暖色（橙/黄/红）→ 统一回落品牌冷蓝；冷色原样使用 */
function decorColorOf(base: string): string {
  const h = hueOf(base);
  if (h === null) return '#39D6F6';
  return h >= 15 && h <= 200 ? '#39D6F6' : base;
}

export class ThemeManager {
  private current: ThemeConfig | null = null;

  apply(theme: ThemeConfig): void {
    this.current = theme;
    const root = document.documentElement;
    const t = theme.tokens;
    root.style.setProperty('--primary', t.primary);
    root.style.setProperty('--accent', t.accent);
    root.style.setProperty('--bg', t.background);
    root.style.setProperty('--panel-bg', t.panelBg);
    root.style.setProperty('--text-color', t.textColor);
    root.style.setProperty('--text-secondary', t.textSecondary);
    root.style.setProperty('--border-color', t.borderColor);
    if (t.fontFamily) root.style.setProperty('--font-family', t.fontFamily);
    root.style.setProperty('--radius', `${t.borderRadius}px`);
    /* 自由设计扩展 Token（可选） */
    root.style.setProperty('--bg-image', t.backgroundImage ?? 'none');
    if (t.titleColor) root.style.setProperty('--title-color', t.titleColor);
    if (t.headerGradient) root.style.setProperty('--header-gradient', t.headerGradient);
    if (t.panelOpacity != null) root.style.setProperty('--panel-opacity', String(t.panelOpacity));
    if (t.panelShadow) root.style.setProperty('--panel-shadow', t.panelShadow);
    if (t.panelRadius != null) root.style.setProperty('--panel-radius', `${t.panelRadius}px`);
    if (t.glowColor) root.style.setProperty('--glow-color', t.glowColor);
    /* 装饰色：数字用暖色（如电力橙）、装饰必须冷色，否则半透明暖色叠在深蓝上会发土黄，
       看着像脏污而不是光。暖色主题自动回落成品牌冷蓝。 */
    root.style.setProperty('--decor-color', decorColorOf(t.glowColor ?? t.accent));
    if (t.chartPalette?.length) root.style.setProperty('--chart-palette', t.chartPalette.join(','));
    /* 面板材质跟随主题：顶部/底部渐变 + 描边（业务组件改读这两个变量即可换肤） */
    root.style.setProperty('--panel-surface-top', t.panelBg);
    root.style.setProperty('--panel-surface-bottom', t.panelBg);
    root.style.setProperty('--panel-border', t.borderColor);
    /* 页面底：background 可能是纯色也可能是渐变，统一转成合法的 background-image 片段 */
    root.style.setProperty(
      '--bg-image-base',
      /gradient|url\(|image/i.test(t.background) ? t.background : `linear-gradient(0deg, ${t.background}, ${t.background})`,
    );
    /* 同步 Element Plus 主色，让表单/下拉/日期/对话框跟随主题 */
    root.style.setProperty('--el-color-primary', t.primary);
    root.style.setProperty('--el-color-primary-light-3', t.accent);
    root.style.setProperty('--el-color-primary-dark-2', t.primary);
    /* 图表主题色板跟随主题（换肤后页面重建，图表 init 时读取新主题） */
    applyChartTheme(t.chartPalette);
    /* 已初始化的图表：下一帧用新色板重绘（ECharts 不会自动跟随主题） */
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => rethemeExistingCharts(t.chartPalette));
      window.dispatchEvent(new CustomEvent('ssai:theme-applied', { detail: theme }));
    }
    /* 语义色（告警等级不受主题影响，只做可覆盖默认值） */
    root.style.setProperty('--warning', '#ffb020');
    root.style.setProperty('--danger', '#ff5a6e');
    root.style.setProperty('--success', '#2ee5a0');
    /* 模块面板背景（统一 le5le 材质，可替换：改 token 或换图 URL 即可全局生效） */
    // 变量值必须是合法 background-image 片段：裸路径自动包 url()，否则 background-image 整条声明会被 CSS 丢弃
    const panelBg = t.panelBackgroundImage;
    const panelBgImage = panelBg
      ? (/^(url|linear|radial|conic|image|repeating)/i.test(panelBg) ? panelBg : `url('${panelBg}')`)
      : "url('/le5le-panel.png')";
    root.style.setProperty('--panel-bg-image', panelBgImage);
    root.style.setProperty('--panel-bg-size', t.panelBackgroundSize ?? 'cover');
  }

  getTheme(): ThemeConfig | null {
    return this.current;
  }
}

export const themeManager = new ThemeManager();
