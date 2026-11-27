/**
 * 页面 Schema
 * 一个页面 = 布局骨架 + 主题 + 各区域模块列表。
 */
import { z } from 'zod';
import { moduleSchema } from './module.schema';
import { layoutSpecSchema } from './layout.schema';
import { themeSchema } from './theme.schema';

/**
 * 主题引用：主题资产 key（如 pipeline-blue）或内嵌完整主题（AI 自由设计模式直接给出 Design Tokens）
 */
export const themeRefSchema = z.union([z.string().describe('主题资产 key，缺省继承项目主题'), themeSchema.describe('内嵌主题对象（自由设计）')]);

export const pageSchema = z.object({
  id: z.string().describe('页面 ID，如 page-device-diagnosis（同一项目多页面时每个页面 id 唯一，不可与已有页面重复）'),
  title: z.string().describe('页面标题'),
  menuKey: z
    .string()
    .optional()
    .describe('头部菜单映射 key：home(首页)/run(运行监视)/video(视频监视)/diagnosis(设备诊断)/security(综合安防)。一个项目多个页面时每页用不同 menuKey；不传则按标题匹配菜单'),
  path: z.string().optional().describe('路由路径，如 /screen/device-diagnosis'),
  menu: z
    .array(z.object({ key: z.string(), label: z.string(), icon: z.string().optional() }))
    .optional()
    .describe('头部菜单：行业模板按行业下发（如机场=机场总览/航班动态/机位资源/行李系统/场面监视）；缺省时前端用默认菜单'),
  layout: z
    .enum(['screen-main', 'screen-bottom', 'screen-drawer', 'screen-drawer-main', 'screen-map-overlay'])
    .default('screen-main')
    .describe('布局模板：screen-main 经典大屏（左右定宽全高+中间GIS+底部）；screen-bottom 整页内容（下方整块列表/图表）；screen-drawer 抽屉菜单（左侧200px菜单+主内容）；screen-drawer-main 抽屉+经典大屏（左侧抽屉菜单，右侧内嵌经典大屏）；screen-map-overlay 地图铺底（GIS 铺满整屏，左右/底部模块浮在地图之上）'),
  theme: themeRefSchema.optional().describe('主题：主题资产 key 或内嵌完整主题对象（自由设计）'),
  layoutSpec: layoutSpecSchema
    .optional()
    .describe('布局规格：画布/网格模板/各区域宽度高度样式（缺省用 screen-main 预设）'),
  regions: z.array(moduleSchema).describe('各区域模块'),
  polling: z
    .object({
      enabled: z.boolean().default(false),
      interval: z.number().int().positive().default(5000),
    })
    .optional()
    .describe('页面级统一轮询'),
});

export type PageConfig = z.infer<typeof pageSchema>;
