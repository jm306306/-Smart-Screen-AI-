/**
 * UI 审校器（UI 智能层 · Phase 2）—— 确定性规则审计
 *
 * 对 AI 生成的页面配置做设计系统合规审计（主题/布局/绑定/颜色/圆角/间距/反模式），
 * 输出可读报告与 0-100 评分。逻辑放 core-schema，前后端共享（工作台可实时审计）。
 *
 * 参考 ui-ux-pro-max-skill 的 Pro Audit 思路，但面向大屏可视化定制规则。
 */
import { getDesignSystem } from '../assets/design-assets';
import type { DesignSystem } from '../schemas/design-system.schema';

export type Severity = 'error' | 'warn' | 'info';

export interface AuditIssue {
  severity: Severity;
  rule: string;
  message: string;
  path?: string;
}

export interface AuditReport {
  pass: boolean;
  /** 0-100 */
  score: number;
  issues: AuditIssue[];
  summary: string;
}

/** 大屏骨架合法布局区 */
// 合法布局区：容器 zone（left/right/bottom/center 等，渲染引擎 zoneGroup 归一）与旧细粒度 zone 均合法
const VALID_ZONES = ['left', 'right', 'bottom', 'center', 'main', 'drawer', 'left-top', 'left-middle', 'left-bottom', 'right-top', 'right-middle', 'right-bottom'] as const;

/** AI 味反模式色（紫粉系黑名单，命中即 error） */
const AI_COLORS = ['#8B5CF6', '#8B5CF5', '#7C3AED', '#6D28D9', '#EC4899', '#D946EF', '#C084FC', '#A78BFA', '#A855F7', '#F472B6', '#E879F9'];

const WEIGHTS: Record<Severity, number> = { error: 15, warn: 8, info: 3 };

/** 从任意嵌套对象收集所有形如 #RRGGBB / #RGB 的颜色值 */
function collectColors(obj: unknown, out: Set<string>, path = ''): void {
  if (obj == null || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => collectColors(v, out, `${path}[${i}]`));
    return;
  }
  for (const [k, v] of Object.entries(obj)) {
    const p = path ? `${path}.${k}` : k;
    if (typeof v === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(v.trim())) {
      out.add(v.trim().toUpperCase());
    } else {
      collectColors(v, out, p);
    }
  }
}

/** 判断颜色是否在设计系统允许集合内（自由设计页面传页面自身 tokens，页面自洽即视为允许） */
function isAllowedColor(color: string, ds: DesignSystem, pageTokens?: Record<string, unknown>): boolean {
  const t = ds.tokens;
  const allowed = new Set<string>(
    [
      t.primary,
      t.accent,
      t.background,
      t.panelBg,
      t.headerBg,
      t.textColor,
      t.textSecondary,
      t.borderColor,
      t.glow,
      t.gridLine,
      t.statValue,
      t.success,
      t.warn,
      t.danger,
      ...t.chartPalette,
      ...Object.values(ds.gis),
    ].map((c) => c.toUpperCase().replace(/\s/g, '')),
  );
  if (pageTokens) {
    const self = new Set<string>();
    collectColors(pageTokens, self);
    for (const c of self) allowed.add(c.toUpperCase());
  }
  return allowed.has(color.toUpperCase());
}

interface RegionLike {
  zone?: string;
  component?: string;
  title?: string;
  binding?: { type?: string; url?: string; topic?: string };
  options?: Record<string, unknown>;
}

/**
 * 审计页面配置
 * @param page  页面配置（PageConfig 结构）
 * @param style 设计系统 id（缺省从 page.theme 推断，再缺省科技蓝）
 */
export function auditPage(page: unknown, style?: string): AuditReport {
  const p = page as { theme?: string | Record<string, unknown>; layout?: string; layoutSpec?: unknown; regions?: RegionLike[]; title?: string } | null;
  const ds = getDesignSystem(style ?? (typeof p?.theme === 'string' ? p.theme : undefined));
  const issues: AuditIssue[] = [];

  // 1. 主题合法性（内嵌主题对象 = 自由设计自定义设计系统，视为自洽，不做一致性检查）
  const themeIsObject = p?.theme != null && typeof p.theme === 'object';
  if (themeIsObject) {
    // 自由设计主题：校验关键 token 是否齐备（color 类必填）
    const tk = (p.theme as { tokens?: Record<string, unknown> }).tokens;
    const need = ['primary', 'accent', 'background', 'textColor'];
    const missing = need.filter((k) => !tk?.[k]);
    if (missing.length) {
      issues.push({
        severity: 'error',
        rule: 'theme-tokens-missing',
        message: `内嵌主题缺少关键 token：${missing.join('/')}（自由设计主题必须包含 primary/accent/background/textColor）`,
        path: 'theme.tokens',
      });
    }
  } else if (p?.theme && p.theme !== ds.id) {
    issues.push({
      severity: 'warn',
      rule: 'theme-consistency',
      message: `页面 theme「${p.theme}」与审计设计系统「${ds.id}」不一致；请统一（缺省 tech-blue）`,
      path: 'theme',
    });
  } else if (!p?.theme) {
    issues.push({
      severity: 'info',
      rule: 'theme-missing',
      message: `页面未指定 theme，将回退设计系统「${ds.name}（${ds.id}）」；建议显式设置`,
      path: 'theme',
    });
  }

  // 2. 布局骨架
  if (!p?.regions || !p.regions.length) {
    issues.push({ severity: 'error', rule: 'layout-regions', message: '页面没有 regions（大屏必须左中右+底部栅格布局）', path: 'regions' });
  } else {
    const zones = p.regions.map((r) => r.zone);
    for (const [i, r] of p.regions.entries()) {
      if (r.zone && !(VALID_ZONES as readonly string[]).includes(r.zone)) {
        issues.push({ severity: 'error', rule: 'layout-zone', message: `非法布局区 zone="${r.zone}"（合法：${VALID_ZONES.join('/')}）`, path: `regions[${i}].zone` });
      }
    }
    // 仅经典大屏（screen-main）需要中部 GIS；整页内容/抽屉菜单布局以 main 为主体
    const needCenter = (p.layout ?? 'screen-main') === 'screen-main';
    if (needCenter && !zones.includes('center')) {
      issues.push({ severity: 'warn', rule: 'layout-center', message: '大屏骨架缺少中部 GIS（center）区域；若无 GIS 请确认业务需求', path: 'regions' });
    }
    if (new Set(zones).size !== zones.length) {
      issues.push({ severity: 'info', rule: 'layout-duplicate', message: '同一 zone 放置多个模块（平台特性：同 zone 自动纵向/横向堆叠，左右 2~4 个、底部最多 2 个）', path: 'regions' });
    }
  }

  // 3. 绑定完整性（自由设计组件 Free* 内联数据/演示数据，豁免 binding 检查）
  const FREE_COMPS = ['FreeChart', 'FreeStatCard', 'FreeTable', 'FreeText', 'FreeImage', 'FreeMap'];
  for (const [i, r] of (p?.regions ?? []).entries()) {
    if (FREE_COMPS.includes(String(r.component ?? ''))) continue;
    const b = r.binding;
    if (!b) {
      issues.push({ severity: 'error', rule: 'binding-missing', message: `模块「${r.title ?? r.component ?? i}」缺少 binding（数据绑定）`, path: `regions[${i}].binding` });
      continue;
    }
    if (!b.type || !['rest', 'mqtt'].includes(b.type)) {
      issues.push({ severity: 'error', rule: 'binding-type', message: `binding.type 必须为 rest 或 mqtt（当前：${b.type ?? '空'}）`, path: `regions[${i}].binding.type` });
    } else if (b.type === 'rest' && !b.url) {
      issues.push({ severity: 'error', rule: 'binding-url', message: 'rest 绑定必须提供 url', path: `regions[${i}].binding.url` });
    } else if (b.type === 'mqtt' && !b.topic) {
      issues.push({ severity: 'error', rule: 'binding-topic', message: 'mqtt 绑定必须提供 topic', path: `regions[${i}].binding.topic` });
    }
  }

  // 4. 颜色合规 + 反模式色
  if (p?.regions) {
    const used = new Set<string>();
    collectColors(p, used);
    for (const c of used) {
      if (AI_COLORS.some((ai) => ai.toUpperCase() === c)) {
        issues.push({ severity: 'error', rule: 'color-ai-pattern', message: `检测到 AI 味反模式色 ${c}（紫粉系黑名单），请替换为设计系统色板`, path: 'regions' });
      } else if (!isAllowedColor(c, ds, themeIsObject ? (p.theme as { tokens?: Record<string, unknown> }).tokens : undefined)) {
        issues.push({ severity: 'info', rule: 'color-out-of-palette', message: `颜色 ${c} 不在设计系统「${ds.name}」色板内；建议优先用主题 chartPalette/语义色（自由设计可自定义，仅提示）`, path: 'regions' });
      }
    }
  }

  // 5. 圆角合规（反模式：装饰性大圆角）
  const radiusRaw = JSON.stringify(p ?? {}).match(/(?:radius|borderRadius)\s*[:\s]+(\d+)/g) ?? [];
  for (const m of radiusRaw) {
    const v = parseInt(m.match(/\d+/)![0], 10);
    if (v > 12) {
      issues.push({ severity: 'warn', rule: 'radius-large', message: `圆角 ${v}px > 12px（装饰性大圆角反模式），大屏建议 ≤8px 或贴合设计系统 borderRadius=${ds.tokens.borderRadius}`, path: 'layoutSpec' });
      break;
    }
  }

  // 6. 间距为 8 倍数
  const gapRaw = JSON.stringify(p?.layoutSpec ?? '').match(/(?:gap|padding|margin)\s*[:\s]+(\d+)/g) ?? [];
  for (const m of gapRaw) {
    const v = parseInt(m.match(/\d+/)![0], 10);
    if (v > 0 && v % 8 !== 0) {
      issues.push({ severity: 'warn', rule: 'spacing-multiple', message: `间距 ${v}px 不是 8 的倍数（8/16/24/32）`, path: 'layoutSpec' });
      break;
    }
  }

  // 7. 页面标题/无数据兜底提示
  if (!p?.title) {
    issues.push({ severity: 'info', rule: 'title-missing', message: '页面缺少 title', path: 'title' });
  }

  // 评分与结论
  let score = 100;
  for (const it of issues) score = Math.max(0, score - WEIGHTS[it.severity]);
  const errors = issues.filter((i) => i.severity === 'error').length;
  const warns = issues.filter((i) => i.severity === 'warn').length;
  const infos = issues.filter((i) => i.severity === 'info').length;
  const pass = errors === 0;
  const summary = pass
    ? `UI 审校通过：设计系统「${ds.name}」合规，评分 ${score}（warn ${warns} 条可优化，info ${infos} 条）`
    : `UI 审校未通过：发现 ${errors} 个错误（warn ${warns}、info ${infos}），评分 ${score}，请修正后重新生成`;

  return { pass, score, issues, summary };
}
