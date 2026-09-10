import { safeValidatePage, auditPage } from '@ssai/core-schema';
import type { Tool } from './tool.interface';

export interface ConfigServicePort {
  savePage(tenantId: string, projectId: string, page: unknown): Promise<{ id: string }>;
}

/** 把 "12px" / "12" 等字符串数值归一为 number；0 → 1（col/row 1 基） */
function normalizeNumber(value: unknown): unknown {
  if (typeof value === 'string') {
    const n = Number(value.replace(/px$/i, '').trim());
    if (!Number.isNaN(n)) return n;
  }
  return value;
}

/** 宽松 JSON 解析：LLM 大 JSON 文本常见 围栏包裹/尾逗号/多余空白，逐级容错修复 */
function parseJsonLoose(text: string): unknown {
  let s = text.trim();
  // 去掉 markdown 代码块围栏
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(s);
  } catch {
    /* 继续容错 */
  }
  // 修复尾逗号（,} / ,]）
  try {
    return JSON.parse(s.replace(/,\s*([}\]])/g, '$1'));
  } catch {
    /* 继续容错 */
  }
  // 截取首个 { 到最后一个 }，去掉前后噪声文本
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start > -1 && end > start) {
    const core = s.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(core);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** 生成页面配置工具：AI 按模块清单产出结构化页面配置
 * 参数约定：page 传【完整页面配置的 JSON 字符串】（模型对长 JSON 文本比深层嵌套对象更稳定），
 * 兼容直接传对象。 */
export function createConfigGenerateTool(service: ConfigServicePort): Tool {
  return {
    name: 'config_generate',
    description:
      '生成大屏页面配置（JSON）并做 Schema 校验。传 projectId 与 page（page 传完整页面配置的 JSON 字符串）。' +
      '若函数参数传递困难，可直接在回复中用 ```json 代码块输出完整页面配置，系统会自动提取补参。' +
      '页面结构：{id,title,layout,theme,regions}。layout：screen-main(经典大屏=地图铺底浮层，left/right 27.6% 全高、bottom 44.8% 最多2个)/screen-bottom(整页内容)/screen-drawer(抽屉菜单)/screen-drawer-main(抽屉+经典大屏)/screen-map-overlay(地图铺底)。' +
      'theme：自由设计传完整对象{tokens:{primary,accent,background,backgroundImage?,panelBg,panelOpacity,panelShadow,glowColor,chartPalette,titleColor,headerGradient?,textColor,textSecondary,borderColor,borderRadius}}；预设传字符串如"tech-blue"。' +
      'regions：每个{id,title,zone(容器区 left/right/bottom/center，同 zone 可多模块堆叠，左右2~4个、底部最多2个),component,options,interactions?}。' +
      'component 自由设计用 FreeChart(options.option 完整 echarts option)/FreeStatCard(options.cards+columns)/FreeTable(options.columns+data)/FreeText/FreeImage；GIS 用 PipelineMap(options.center+zoom)。' +
      '数据一律内联 mock（不配 binding），数值用 number。',
    schema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: '目标项目 ID（如 proj-ai-control）' },
        page: {
          type: 'string',
          description: '完整页面配置的 JSON 字符串（必填；也可在回复中用 ```json 代码块输出，系统自动提取）',
        },
      },
      required: ['projectId', 'page'],
    },
    permission: 'write',
    async execute(ctx, args) {
      // 兼容 JSON 字符串与对象两种传参
      let raw: unknown = args.page;
      if (typeof raw === 'string') {
        const parsed = parseJsonLoose(raw);
        if (parsed === undefined) {
          return {
            ok: false,
            errors: [{ path: 'page', message: 'page 参数不是合法 JSON 字符串' }],
            message:
              'page 参数 JSON 解析失败。请不要再通过函数参数传 page，改为在回复中用 ```json 代码块输出完整页面配置（系统会自动提取并保存），不要调用其他工具',
          };
        }
        raw = parsed;
      }
      // 温和容错：模型常把 col/row 写成 0（数组习惯，按 1 基归一）；把 "12px"/"12" 字符串数值转 number
      const page = raw as Record<string, unknown>;
      const layoutSpec = page?.layoutSpec as Record<string, unknown> | undefined;
      if (layoutSpec) {
        const grid = layoutSpec.grid as Record<string, unknown> | undefined;
        if (grid) {
          for (const key of ['gap', 'padding']) if (key in grid) grid[key] = normalizeNumber(grid[key]);
        }
        const zones = layoutSpec.zones as Record<string, Record<string, unknown>> | undefined;
        if (zones) {
          for (const key of Object.keys(zones)) {
            const z = zones[key];
            for (const f of ['col', 'row', 'colSpan', 'rowSpan', 'width', 'height', 'minWidth', 'maxWidth', 'minHeight']) {
              if (f in z) {
                const v = normalizeNumber(z[f]);
                z[f] = v;
                if (f === 'col' && v === 0) z.col = 1;
                if (f === 'row' && v === 0) z.row = 1;
              }
            }
            const style = z.style as Record<string, unknown> | undefined;
            if (style) {
              for (const sf of ['borderRadius', 'padding']) if (sf in style) style[sf] = normalizeNumber(style[sf]);
            }
          }
        }
      }

      const result = safeValidatePage(page); // 安全校验：失败回传错误给模型修正，不中断
      if (!result.ok) {
        return {
          ok: false,
          errors: result.error.slice(0, 10),
          message: '页面配置 Schema 校验失败，请直接修正 page 参数（regions/layoutSpec 等字段）后重新调用 config_generate，不要调用其他工具',
        };
      }
      const saved = await service.savePage(ctx.tenantId, String(args.projectId), result.data);
      // 生成自检闭环：落库后立即跑确定性 UI 审计，报告随结果返回（前端对话窗展示评分与问题清单）
      let audit: { pass: boolean; score: number; issues: Array<{ severity: string; message: string }> } | undefined;
      try {
        const rep = auditPage(result.data);
        audit = { pass: rep.pass, score: rep.score, issues: (rep.issues ?? []).slice(0, 6) };
      } catch {
        audit = undefined;
      }
      return { ok: true, id: saved.id, message: '页面配置已生成并通过 Schema 校验', audit };
    },
  };
}
