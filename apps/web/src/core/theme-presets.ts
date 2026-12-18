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
  /* ===== 行业主题（智慧城市 / 交通 / 水务 / 农业 / 物联 / 电力 / 工厂）===== */
  'city-blue': {
    id: 'city-blue',
    name: '智慧城市·城市蓝',
    tokens: {
      primary: '#2F7BFF',
      accent: '#4FD8FF',
      background: 'linear-gradient(160deg, #041B3D 0%, #0A3A74 55%, #030D1E 100%)',
      panelBg: 'rgba(8, 32, 68, 0.78)',
      textColor: '#EAF4FF',
      textSecondary: '#8FB6E8',
      borderColor: 'rgba(79, 216, 255, 0.3)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 35%, rgba(47,123,255,0.3), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(79,216,255,0.4), rgba(47,123,255,0.14))',
      panelOpacity: 0.82,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#4FD8FF',
      chartPalette: ['#4FD8FF', '#2F7BFF', '#4AD991', '#F5C34A', '#F27A6B', '#B28BFF', '#7FD1FF'],
    },
  },
  'traffic-blue': {
    id: 'traffic-blue',
    name: '智慧交通·蓝绿',
    tokens: {
      primary: '#00B4D8',
      accent: '#48F0C8',
      background: 'linear-gradient(160deg, #021B2E 0%, #063A52 55%, #010C16 100%)',
      panelBg: 'rgba(4, 30, 46, 0.8)',
      textColor: '#E6F9FF',
      textSecondary: '#7FC4D9',
      borderColor: 'rgba(72, 240, 200, 0.3)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(0,180,216,0.28), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(72,240,200,0.38), rgba(0,180,216,0.14))',
      panelOpacity: 0.82,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#48F0C8',
      chartPalette: ['#48F0C8', '#00B4D8', '#2F7BFF', '#F5C34A', '#F27A6B', '#B28BFF', '#7FD1FF'],
    },
  },
  'medical-teal': {
    id: 'medical-teal',
    name: '智慧医疗·青蓝',
    tokens: {
      primary: '#0FA3A3',
      accent: '#57E3C6',
      background: 'linear-gradient(160deg, #031A24 0%, #06414E 55%, #010B12 100%)',
      panelBg: 'rgba(4, 34, 42, 0.8)',
      textColor: '#E7FBFF',
      textSecondary: '#86C6CC',
      borderColor: 'rgba(87, 227, 198, 0.3)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(15,163,163,0.3), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(87,227,198,0.4), rgba(15,163,163,0.14))',
      panelOpacity: 0.82,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#57E3C6',
      chartPalette: ['#57E3C6', '#0FA3A3', '#4FD8FF', '#7BB8FF', '#F5C34A', '#F27A6B', '#B28BFF'],
    },
  },
  'water-cyan': {
    id: 'water-cyan',
    name: '智慧水务·深青',
    tokens: {
      primary: '#17A8C9',
      accent: '#5BE8F5',
      background: 'linear-gradient(160deg, #031D2C 0%, #06445A 55%, #010D14 100%)',
      panelBg: 'rgba(4, 32, 46, 0.8)',
      textColor: '#E4FAFF',
      textSecondary: '#7CC2D8',
      borderColor: 'rgba(91, 232, 245, 0.3)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(23,168,201,0.3), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(91,232,245,0.4), rgba(23,168,201,0.14))',
      panelOpacity: 0.82,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#5BE8F5',
      chartPalette: ['#5BE8F5', '#17A8C9', '#2F7BFF', '#4AD991', '#F5C34A', '#F27A6B', '#B28BFF'],
    },
  },
  'agri-green': {
    id: 'agri-green',
    name: '智慧农业·生态绿',
    tokens: {
      primary: '#22B573',
      accent: '#7CF0A8',
      background: 'linear-gradient(160deg, #032313 0%, #074A2A 55%, #010F07 100%)',
      panelBg: 'rgba(4, 36, 20, 0.8)',
      textColor: '#E6FFF0',
      textSecondary: '#8CCFA8',
      borderColor: 'rgba(124, 240, 168, 0.3)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(34,181,115,0.28), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(124,240,168,0.38), rgba(34,181,115,0.14))',
      panelOpacity: 0.82,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#7CF0A8',
      chartPalette: ['#7CF0A8', '#22B573', '#3FCF8C', '#F5C34A', '#F59E4A', '#7FD1A0', '#B28BFF'],
    },
  },
  'iot-cyan': {
    id: 'iot-cyan',
    name: '智慧物联·极光青',
    tokens: {
      primary: '#00C2C7',
      accent: '#7DF9FF',
      background: 'linear-gradient(160deg, #02191F 0%, #06404A 55%, #010A0E 100%)',
      panelBg: 'rgba(3, 30, 38, 0.8)',
      textColor: '#E2FBFF',
      textSecondary: '#79C2CC',
      borderColor: 'rgba(125, 249, 255, 0.3)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(0,194,199,0.3), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(125,249,255,0.4), rgba(0,194,199,0.14))',
      panelOpacity: 0.82,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#7DF9FF',
      chartPalette: ['#7DF9FF', '#00C2C7', '#2F7BFF', '#4AD991', '#F5C34A', '#F27A6B', '#B28BFF'],
    },
  },
  'power-amber': {
    id: 'power-amber',
    name: '电力能源·蓝橙',
    tokens: {
      primary: '#F59E0B',
      accent: '#FFC94D',
      background: 'linear-gradient(160deg, #0F1B33 0%, #243A5E 55%, #060C18 100%)',
      panelBg: 'rgba(12, 26, 48, 0.8)',
      textColor: '#FFF6E4',
      textSecondary: '#B8C8E0',
      borderColor: 'rgba(255, 201, 77, 0.32)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(245,158,11,0.22), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(255,201,77,0.4), rgba(245,158,11,0.14))',
      panelOpacity: 0.82,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#FFC94D',
      chartPalette: ['#4FD8FF', '#2F7BFF', '#4AD991', '#FFC94D', '#F59E0B', '#F24B6A', '#B28BFF'],
    },
  },
  'factory-steel': {
    id: 'factory-steel',
    name: '智慧工厂·钢青',
    tokens: {
      primary: '#38B6FF',
      accent: '#8FD8FF',
      background: 'linear-gradient(160deg, #0A1220 0%, #16283F 55%, #04080F 100%)',
      panelBg: 'rgba(10, 22, 38, 0.82)',
      textColor: '#EAF4FF',
      textSecondary: '#93A9C4',
      borderColor: 'rgba(143, 216, 255, 0.28)',
      borderRadius: 10,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(56,182,255,0.22), transparent 65%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(143,216,255,0.38), rgba(56,182,255,0.14))',
      panelOpacity: 0.84,
      panelShadow: '0 12px 36px rgba(0,0,0,0.55)',
      panelRadius: 10,
      glowColor: '#8FD8FF',
      chartPalette: ['#8FD8FF', '#38B6FF', '#4AD991', '#F5C34A', '#F24B6A', '#B28BFF', '#7FD1FF'],
    },
  },
  'gov-gold': {
    id: 'gov-gold',
    name: '政务金',
    tokens: {
      primary: '#1B5FB4',
      accent: '#E8B84B',
      background: 'linear-gradient(150deg, #071B38 0%, #0A2A55 55%, #04101F 100%)',
      panelBg: 'rgba(8, 28, 58, 0.86)',
      textColor: '#F0F6FF',
      textSecondary: '#9FB6D8',
      borderColor: 'rgba(232, 184, 75, 0.3)',
      borderRadius: 6,
      backgroundImage: 'radial-gradient(circle at 50% 42%, rgba(232,184,75,0.14), transparent 62%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(232,184,75,0.32), rgba(27,95,180,0.12))',
      panelOpacity: 0.86,
      panelShadow: '0 12px 36px rgba(0,0,0,0.5)',
      panelRadius: 6,
      glowColor: '#E8B84B',
      chartPalette: ['#4F9DF8', '#3DDC97', '#B48EFF', '#E8B84B', '#F5B042', '#FF5D5D', '#7FD1FF', '#FFD47A'],
    },
  },
  'night-black': {
    id: 'night-black',
    name: '深空黑 Pro',
    tokens: {
      primary: '#6FA8FF',
      accent: '#9EE8FF',
      background: '#02060F',
      panelBg: 'rgba(6, 14, 30, 0.92)',
      textColor: '#EAF6FF',
      textSecondary: '#6E8CB0',
      borderColor: '#142B4F',
      borderRadius: 3,
      backgroundImage: 'radial-gradient(circle at 50% 40%, rgba(111,168,255,0.16), transparent 60%)',
      titleColor: '#FFFFFF',
      headerGradient: 'linear-gradient(90deg, rgba(111,168,255,0.28), rgba(2,6,15,0))',
      panelOpacity: 0.92,
      panelShadow: '0 14px 40px rgba(0,0,0,0.7)',
      panelRadius: 3,
      glowColor: '#9EE8FF',
      chartPalette: ['#9EE8FF', '#6FA8FF', '#3DDC97', '#F5B042', '#FF5D5D', '#B48EFF', '#62B6FF', '#9FE8C8'],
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


/* ------------------------------------------------------------------
 * 全局主题覆盖（顶栏「主题」选择器）
 * 与大屏页/装配预览的 page.theme 并存：显式选择优先，清空后回到「跟随页面」。
 * ------------------------------------------------------------------ */
const THEME_OVERRIDE_KEY = 'ssai.theme.override';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function getThemeOverride(): string | null {
  return storage()?.getItem(THEME_OVERRIDE_KEY) ?? null;
}

export function setThemeOverride(key: string | null): void {
  const s = storage();
  if (!s) return;
  if (key) s.setItem(THEME_OVERRIDE_KEY, key);
  else s.removeItem(THEME_OVERRIDE_KEY);
}

/** 生效主题：全局选择 > 页面 theme > 无 */
export function resolveEffectiveTheme(page: PageConfig | null | undefined): ThemeConfig | null {
  const override = getThemeOverride();
  if (override && THEME_PRESETS[override]) return THEME_PRESETS[override];
  return resolvePageTheme(page);
}

/** 主题下拉选项（按预设顺序） */
export function listThemeOptions(): Array<{ key: string; name: string }> {
  return Object.entries(THEME_PRESETS).map(([key, t]) => ({ key, name: t.name ?? key }));
}
