/**
 * 页面模块 Schema
 * 描述一个区域里的一个功能模块（组件 + 数据绑定 + 配置项）。
 */
import { z } from 'zod';
import { bindingSchema } from './binding.schema';

/** 模块交互动作：如"点击查看详情 → 弹窗" */
export const interactionSchema = z.object({
  id: z.string().describe('交互唯一 ID，如 int-detail'),
  event: z.enum(['click', 'dblclick', 'row-click']).default('click').describe('触发事件（row-click=点击数据行）'),
  action: z.enum(['open-dialog']).default('open-dialog').describe('动作类型：打开详情弹窗'),
  dialog: z
    .object({
      title: z.string().optional().describe('弹窗标题，如 设备故障详情'),
      component: z.string().optional().describe('详情组件 registry（如 FaultDetail），缺省自动用详情表格'),
      width: z.string().optional().describe('弹窗宽度，如 60% / 720px'),
      height: z.string().optional().describe('弹窗高度，如 60%'),
      dataSource: z
        .object({
          type: z.enum(['rest', 'mqtt', 'inherit']).default('inherit').describe('inherit=用当前行数据；rest/mqtt=按主键拉详情'),
          url: z.string().optional().describe('详情 REST 路径，如 /api/faults/{id}'),
          topic: z.string().optional().describe('详情 MQTT topic'),
        })
        .optional(),
      fields: z.array(z.string()).optional().describe('详情展示字段清单（inherit 模式展示这些列）'),
    })
    .optional()
    .describe('弹窗配置'),
});

export const moduleSchema: z.ZodType<Module, z.ZodTypeDef, unknown> = z.lazy(() =>
  z.object({
    id: z.string().describe('模块唯一 ID，如 m-fault-list'),
    zone: z.string().describe('布局区域：left-top / left-bottom / center / right-top / right-bottom / bottom'),
    component: z.string().min(1).describe('组件注册 key，如 DeviceFaultList'),
    title: z.string().optional().describe('模块标题'),
    icon: z.string().optional().describe('模块标题图标（iconify 名，如 mdi:traffic-light）'),
    options: z.record(z.unknown()).optional().describe('组件专属配置（滚动、列数、图表类型等）'),
    /**
     * 模板默认配置的固化物：后台把展示形态改回「跟随模板」时按它恢复。
     * 不写进 schema 会被 zod 直接 strip 掉，页面一保存基线就丢了。
     */
    optionsBase: z.record(z.unknown()).optional().describe('模板默认 options 快照（后台恢复「跟随模板」用）'),
    binding: bindingSchema.optional().describe('数据绑定'),
    children: z.array(moduleSchema).optional().describe('嵌套子模块（如 Tabs 内多图表）'),
    interactions: z
      .array(interactionSchema)
      .optional()
      .describe('模块交互动作（如点击查看详情弹窗；组件检测到 open-dialog 会渲染按钮/行点击并弹出详情）'),
  })
);

export type Module = {
  id: string;
  zone: string;
  component: string;
  title?: string;
  icon?: string;
  options?: Record<string, unknown>;
  /** 模板默认 options 快照 */
  optionsBase?: Record<string, unknown>;
  binding?: z.infer<typeof bindingSchema>;
  children?: Module[];
  interactions?: z.infer<typeof interactionSchema>[];
};
