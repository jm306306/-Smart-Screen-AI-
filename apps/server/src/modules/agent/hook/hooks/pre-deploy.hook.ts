import type { Hook } from '../hook.interface';
import type { SecurityPort } from '../../tools/security-scan.tool';

/**
 * 发布前钩子：安全门禁（AppSec）
 * 发布/部署前必须通过安全扫描门禁 —— 存在 critical/high 漏洞时阻断。
 */
export function createPreDeployHook(security: SecurityPort): Hook {
  return {
    event: 'pre-deploy',
    name: 'pre-deploy-security-gate',
    async run(ctx) {
      if (!ctx.projectId) return { allowed: false, reason: '未指定项目，禁止发布' };
      const gate = await security.gate(ctx.projectId);
      if (!gate.passed) {
        return {
          allowed: false,
          reason: `安全门禁未通过：${gate.reason}（报告 ${gate.reportId ?? '无'}）`,
        };
      }
      return { allowed: true };
    },
  };
}
