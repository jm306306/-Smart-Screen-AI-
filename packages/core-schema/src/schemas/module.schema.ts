/**
 * 页面模块 Schema
 * 描述一个区域里的一个功能模块（组件 + 数据绑定 + 配置项）。
 */
import { z } from 'zod';
import { bindingSchema } from './binding.schema';

export const moduleSchema: z.ZodType<Module, z.ZodTypeDef, unknown> = z.lazy(() =>
  z.object({
    id: z.string().describe('模块唯一 ID，如 m-fault-list'),
    zone: z.string().describe('布局区域：left-top / left-bottom / center / right-top / right-bottom / bottom'),
    component: z.string().min(1).describe('组件注册 key，如 DeviceFaultList'),
    title: z.string().optional().describe('模块标题'),
    options: z.record(z.unknown()).optional().describe('组件专属配置（滚动、列数、图表类型等）'),
    binding: bindingSchema.optional().describe('数据绑定'),
    children: z.array(moduleSchema).optional().describe('嵌套子模块（如 Tabs 内多图表）'),
  })
);

export type Module = {
  id: string;
  zone: string;
  component: string;
  title?: string;
  options?: Record<string, unknown>;
  binding?: z.infer<typeof bindingSchema>;
  children?: Module[];
};
