import { safeValidatePage } from '@ssai/core-schema';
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

/** 生成页面配置工具：AI 按模块清单产出结构化页面配置 */
export function createConfigGenerateTool(service: ConfigServicePort): Tool {
  return {
    name: 'config_generate',
    description: '根据模块清单生成大屏页面配置（JSON），并做 Schema 校验',
    schema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        page: {
          type: 'object',
          description:
            '页面配置对象，必含 id、title、layout（布局模板：screen-main 经典大屏/左右定宽全高+中间GIS+底部、screen-bottom 整页内容、screen-drawer 抽屉菜单）、theme、canvas{width,height,scaleMode}、layoutSpec{grid, zones}、regions 数组；每个 region 必含 id、title、zone、component、binding{type,url|topic,mapper}；zone 用容器 zone：screen-main 用 left/right/bottom/center（同一 zone 可放多个 region 自动堆叠：左右面板数量 2~4 不定，底部最多 2 个），screen-bottom 用 main，screen-drawer 用 drawer/main；数值一律用 number（不要带 px 后缀）；screen-main 左右定宽 530 由布局预设决定，无需在 layoutSpec 重复指定；面板高度按需分配：可在 region.options 加 height（如 242/412，贴近真实业务大屏）指定固定高度，未指定则同组均分；GIS 地图组件 PipelineMap 在 region.options 里加 center:[纬度,经度] 与 zoom 指定城市中心点；region 可选 interactions（交互动作，如 [{id,event:"row-click",action:"open-dialog",dialog:{title,width,fields}}] 实现"点击查看详情弹窗"）',
        },
      },
      required: ['projectId', 'page'],
    },
    permission: 'write',
    async execute(ctx, args) {
      // 温和容错：模型常把 col/row 写成 0（数组习惯，按 1 基归一）；把 "12px"/"12" 字符串数值转 number
      const page = args.page as Record<string, unknown>;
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
      return { ok: true, id: saved.id, message: '页面配置已生成并通过 Schema 校验' };
    },
  };
}
