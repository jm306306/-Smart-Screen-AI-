import type { PageConfig, ThemeConfig } from '@ssai/core-schema';

/**
 * 主题预设库：内置 Design Token 主题（含自由设计扩展字段）。
 * 页面配置 theme 字段为 key 时查这里；为完整主题对象时直接使用（AI 自由设计模式）。
 */
export const THEME_PRESETS: Record<string, ThemeConfig> = {
  'pipeline-blue': {
    id: 'pipeline-blue',
    name: '科技蓝（默认）',
    tokens: {
      primary: '#1B7BE6',
      accent: '#39D6F6',
      background: '#0A1A33',
      panelBg: '#0F2240',
      textColor: '#E6F1FF',
      textSecondary: '#8FB0D8',
      borderColor: '#1C3A5F',
      borderRadius: 8,
      titleColor: '#E8F6FF',
      headerGradient: 'linear-gradient(90deg, rgba(57,214,246,0.35), rgba(30,96,190,0.12))',
      panelOpacity: 0.92,
      panelShadow: '0 10px 32px rgba(0,0,0,0.45)',
      panelRadius: 8,
      glowColor: '#39D6F6',
      chartPalette: ['#39D6F6', '#2F7BFF', '#4AD991', '#F5A623', '#F24B6A', '#9B6BFF', '#7FD1FF'],
    },
  },
  'tech-blue': {
    id: 'tech-blue',
    name: '科技蓝（设计系统）',
    tokens: {
      primary: '#1B7BE6',
      accent: '#39D6F6',
      background: 'linear-gradient(135deg, #071B38 0%, #0A2C5B 55%, #04101F 100%)',
      panelBg: 'rgba(10, 32, 66, 0.72)',
      textColor: '#E8F2FF',
      textSecondary: '#8FB0D8',
      borderColor: 'rgba(57, 214, 246, 0.25)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(30,96,190,0.25), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(57,214,246,0.4), rgba(27,123,230,0.15))',
      panelOpacity: 0.82,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#39D6F6',
      chartPalette: ['#39D6F6', '#2F7BFF', '#4AD991', '#F5A623', '#F24B6A', '#9B6BFF', '#7FD1FF'],
    },
  },
  'emerald-tech': {
    id: 'emerald-tech',
    name: '翡翠绿',
    tokens: {
      primary: '#0FA47F',
      accent: '#3DF0C4',
      background: 'linear-gradient(160deg, #04221D 0%, #064235 60%, #02100D 100%)',
      panelBg: 'rgba(5, 36, 30, 0.75)',
      textColor: '#E4FFF6',
      textSecondary: '#7FC9B6',
      borderColor: 'rgba(61, 240, 196, 0.28)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(15,164,127,0.28), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(61,240,196,0.38), rgba(15,164,127,0.12))',
      panelOpacity: 0.82,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#3DF0C4',
      chartPalette: ['#3DF0C4', '#0FA47F', '#7FD1A0', '#F5C34A', '#F27A6B', '#6BA7FF', '#B98BFF'],
    },
  },
  'aurora-purple': {
    id: 'aurora-purple',
    name: '极光紫',
    tokens: {
      primary: '#7B4DFF',
      accent: '#B28BFF',
      background: 'linear-gradient(150deg, #160A33 0%, #2B1660 55%, #0A0418 100%)',
      panelBg: 'rgba(26, 12, 60, 0.75)',
      textColor: '#F1E9FF',
      textSecondary: '#A994D8',
      borderColor: 'rgba(178, 139, 255, 0.3)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(123,77,255,0.3), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(178,139,255,0.4), rgba(123,77,255,0.14))',
      panelOpacity: 0.8,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#B28BFF',
      chartPalette: ['#B28BFF', '#7B4DFF', '#4AD991', '#F5C34A', '#F27A6B', '#6BA7FF', '#F58FE0'],
    },
  },
};

/** 解析页面主题：key → 预设；内嵌对象 → 直接使用 */
export function resolvePageTheme(page: PageConfig | null | undefined): ThemeConfig | null {
  if (!page?.theme) return null;
  const t = page.theme as unknown;
  if (typeof t === 'string') return THEME_PRESETS[t] ?? null;
  return (t as ThemeConfig) ?? null;
}
