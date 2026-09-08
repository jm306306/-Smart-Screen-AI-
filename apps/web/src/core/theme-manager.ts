import type { ThemeConfig } from '@ssai/core-schema';

/**
 * 主题管理器：Design Token 驱动换肤。
 * 将主题 tokens 写入 CSS 变量，实现运行时换肤（vue3-colorpicker 可调色覆盖）。
 */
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
    if (t.chartPalette?.length) root.style.setProperty('--chart-palette', t.chartPalette.join(','));
  }

  getTheme(): ThemeConfig | null {
    return this.current;
  }
}

export const themeManager = new ThemeManager();
