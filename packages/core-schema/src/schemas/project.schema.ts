/**
 * 项目 Schema（顶层）
 * 一个客户项目 = 租户 + 主题 + 布局 + 页面集合。
 */
import { z } from 'zod';
import { pageSchema } from './page.schema';
import { buildConfigSchema } from './vite-build.schema';

export const projectSchema = z.object({
  id: z.string().describe('项目 ID，如 proj-demo-a'),
  tenantId: z.string().describe('客户租户 ID'),
  name: z.string().describe('项目名，如 演示项目'),
  /** 项目所属行业与模板（工作室项目用于数智员工人格与数据口径） */
  industry: z.string().optional(),
  template: z.string().optional(),
  theme: z.string().default('pipeline-blue').describe('默认主题'),
  layout: z.string().default('screen-main').describe('默认布局骨架'),
  /** 工程配置（vite 服务器/代理/构建/环境变量），用于生成可运行项目 */
  build: buildConfigSchema.optional(),
  pages: z.array(pageSchema),
  meta: z
    .object({
      version: z.string().default('0.1.0'),
      updatedAt: z.string().optional(),
    })
    .optional(),
});

export type ProjectConfig = z.infer<typeof projectSchema>;
