/**
 * @ssai/core-schema —— 配置 Schema 与类型（前后端共享）
 * 所有校验逻辑由 zod 承载，前后端通过同一包保证口径一致。
 */
export * from './schemas/binding.schema';
export * from './schemas/module.schema';
export * from './schemas/page.schema';
export * from './schemas/theme.schema';
export * from './schemas/design-system.schema';
export * from './schemas/project.schema';
export * from './schemas/vite-build.schema';
export * from './schemas/layout.schema';
export * from './schemas/environment.schema';
export * from './schemas/auth.schema';
export * from './assets/design-assets';
export * from './audit/ui-audit';
export * from './types';

import { projectSchema } from './schemas/project.schema';
import { pageSchema } from './schemas/page.schema';
import { moduleSchema } from './schemas/module.schema';
import { bindingSchema } from './schemas/binding.schema';
import { buildConfigSchema } from './schemas/vite-build.schema';
import { environmentSchema } from './schemas/environment.schema';
import { layoutSpecSchema } from './schemas/layout.schema';
import { authContractSchema } from './schemas/auth.schema';

/** 便捷校验函数：解析成功返回数据，失败抛出详细错误 */
export function validateProject(input: unknown) {
  return projectSchema.parse(input);
}
export function validatePage(input: unknown) {
  return pageSchema.parse(input);
}
/** Page 安全校验：失败不抛错，返回结构化 issues，便于 Agent 下一轮修正 */
export function safeValidatePage(input: unknown) {
  const r = pageSchema.safeParse(input);
  return r.success
    ? { ok: true as const, data: r.data }
    : { ok: false as const, error: r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) };
}
export function validateModule(input: unknown) {
  return moduleSchema.parse(input);
}
export function validateBinding(input: unknown) {
  return bindingSchema.parse(input);
}
export function validateBuildConfig(input: unknown) {
  return buildConfigSchema.parse(input);
}
export function validateEnvironment(input: unknown) {
  return environmentSchema.parse(input);
}
export function validateLayoutSpec(input: unknown) {
  return layoutSpecSchema.parse(input);
}
export function validateAuthContract(input: unknown) {
  return authContractSchema.parse(input);
}
export function safeValidate(input: unknown) {
  const r = projectSchema.safeParse(input);
  return r.success ? { ok: true as const, data: r.data } : { ok: false as const, error: r.error.issues };
}
