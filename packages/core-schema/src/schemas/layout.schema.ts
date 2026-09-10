/**
 * 布局规格 Schema（LayoutSpec）
 *
 * 解决"大屏左右下区域怎么摆、多宽多高、长什么样"的问题：
 * 大屏区域宽度/高度/样式 由布局规格统一定义，AI 生成页面时一并产出，
 * 渲染引擎按 CSS Grid 落位，做到「配置即布局、改配置即改版式」。
 *
 * 设计要点：
 *  - canvas：设计基准画布（默认 1920×1080），scale-fit 缩放适配真实屏幕；
 *  - grid：CSS Grid 模板（列/行/间距），左中右 + 底部由模板列/行表达；
 *  - zones：区域→网格占位（col/row/跨行跨列）+ 尺寸约束 + 样式（背景/边框/标题栏）。
 *  - 未提供 zones 时使用内置 screen-main 预设（340px | 1fr | 340px × 1fr | 240px）。
 */
import { z } from 'zod';

/** 单个区域的外壳样式（背景/边框/标题栏） */
export const zoneStyleSchema = z.object({
  background: z.string().optional().describe('区域背景，如 rgba(15,34,64,0.85)'),
  border: z.string().optional().describe('区域边框，如 1px solid #1c3a5f'),
  borderRadius: z.number().optional().describe('圆角，px'),
  boxShadow: z.string().optional().describe('区域阴影，如 0 8px 24px rgba(0,0,0,0.45)'),
  backdropFilter: z.string().optional().describe('背景模糊，如 blur(2px)'),
  padding: z.number().optional().describe('内边距，px'),
  titlebar: z.boolean().optional().describe('是否显示标题栏（缺省 true）'),
  titleAlign: z.enum(['left', 'center', 'right']).optional().describe('标题栏对齐（缺省 left）'),
});

/** overlay 浮层锚定（position=overlay 时生效）：地图铺底时模块浮在地图之上 */
export const zoneOverlaySchema = z.object({
  anchor: z
    .enum(['full', 'left', 'right', 'bottom'])
    .optional()
    .describe('浮层锚定：full=铺满容器（地图底图）；left=左侧全高；right=右侧全高；bottom=底部'),
  /** 浮层宽度：如 "27.6%"（占容器宽比例）或 "530px" */
  width: z.string().optional().describe('浮层宽度，如 "27.6%" 或 "530px"'),
  /** 浮层高度：如 "240px" 或 "22%" */
  height: z.string().optional().describe('浮层高度，如 "240px" 或 "22%"'),
  /** 水平偏移（bottom 浮层相对左缘，如 "27.6%"） */
  left: z.string().optional().describe('水平偏移（相对容器左缘）'),
  /** 垂直偏移（相对容器顶缘） */
  top: z.string().optional().describe('垂直偏移（相对容器顶缘）'),
  /** 右偏移 */
  right: z.string().optional().describe('右偏移'),
  /** 下偏移 */
  bottom: z.string().optional().describe('下偏移'),
});

/** 单个区域（zone）的网格占位与尺寸约束 */
export const zoneSpecSchema = z.object({
  col: z.number().int().min(1).default(1).describe('起始列（1 起）'),
  row: z.number().int().min(1).default(1).describe('起始行（1 起）'),
  colSpan: z.number().int().min(1).optional().describe('跨列数（缺省 1）'),
  rowSpan: z.number().int().min(1).optional().describe('跨行数（缺省 1）'),
  /** 精确宽度/高度（px），优先级高于网格模板；留空则随模板列/行 */
  width: z.number().optional().describe('区域固定宽度（px），可选'),
  height: z.number().optional().describe('区域固定高度（px），可选'),
  minWidth: z.number().optional().describe('最小宽度（px）'),
  maxWidth: z.number().optional().describe('最大宽度（px）'),
  minHeight: z.number().optional().describe('最小高度（px）'),
  resizable: z.boolean().optional().describe('运行期是否可拖拽改宽高（缺省 false）'),
  draggable: z.boolean().optional().describe('运行期是否可拖动换位（缺省 false）'),
  /** 定位模式：grid=CSS Grid 网格占位（默认）；overlay=绝对定位浮层（地图铺底时叠在地图之上） */
  position: z.enum(['grid', 'overlay']).default('grid').optional().describe('定位模式：grid=网格占位（默认）；overlay=绝对定位浮层'),
  /** overlay 浮层定位（position=overlay 时生效） */
  overlay: zoneOverlaySchema.optional().describe('overlay 浮层定位'),
  /** 容器型 zone：同一 zone 多个模块在此堆叠（左右侧 column 纵向堆叠；底部 row 横向最多2个） */
  stack: z.enum(['column', 'row']).optional().describe('容器堆叠方向：column=纵向堆叠（左右侧面板，数量 2~4 不定）；row=横向并排（底部，最多 2 个）'),
  style: zoneStyleSchema.default({}).describe('区域外壳样式'),
});

/** CSS Grid 模板：列与行 */
export const layoutGridSchema = z.object({
  columns: z.array(z.union([z.string(), z.number()])).default(['340px', '1fr', '340px']).describe('列模板，如 ["340px","1fr","340px"]'),
  rows: z.array(z.union([z.string(), z.number()])).default(['1fr', '240px']).describe('行模板，如 ["1fr","240px"]'),
  gap: z.number().default(12).describe('网格间距（px）'),
  padding: z.number().default(10).describe('画布内边距（px）'),
});

/** 页面级布局规格 */
export const layoutSpecSchema = z.object({
  /** 设计基准画布 */
  canvas: z
    .object({
      width: z.number().default(1920),
      height: z.number().default(1080),
      scaleMode: z
        .enum(['fixed', 'scale-fit', 'scale-stretch', 'stretch', 'cover'])
        .default('scale-fit')
        .describe('fixed 固定尺寸；scale-fit 等比缩放适配窗口；scale-stretch/stretch 拉伸铺满；cover 裁切铺满'),
    })
    .default({}),
  /** 网格模板 */
  grid: layoutGridSchema.default({}),
  /** 区域规格：zoneKey → 网格占位/尺寸/样式 */
  zones: z.record(z.string(), zoneSpecSchema).optional().describe('例如 { "left-top": {...}, "center": {...} }'),
});

export type LayoutSpec = z.infer<typeof layoutSpecSchema>;
export type ZoneSpec = z.infer<typeof zoneSpecSchema>;
export type LayoutGrid = z.infer<typeof layoutGridSchema>;

export const validateLayoutSpec = (s: unknown) => layoutSpecSchema.safeParse(s);
