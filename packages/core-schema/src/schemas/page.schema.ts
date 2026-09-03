/**
 * 页面 Schema
 * 一个页面 = 布局骨架 + 主题 + 各区域模块列表。
 */
import { z } from 'zod';
import { moduleSchema } from './module.schema';
import { layoutSpecSchema } from './layout.schema';

export const pageSchema = z.object({
  id: z.string().describe('页面 ID，如 page-device-diagnosis'),
  title: z.string().describe('页面标题'),
  path: z.string().optional().describe('路由路径，如 /screen/device-diagnosis'),
  layout: z.string().default('screen-main').describe('布局骨架 key（左右+中部GIS+底部）'),
  theme: z.string().optional().describe('主题资产 key，缺省继承项目主题'),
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
