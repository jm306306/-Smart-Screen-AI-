import type { Tool } from './tool.interface';
import type { ScanGate } from '../../security/security.types';

export interface SecurityPort {
  scan(req: { projectId: string; target: string; strategy?: string; tenantId: string }): Promise<unknown>;
  gate(projectId: string): Promise<ScanGate>;
}

/** 安全扫描工具：AI 驱动渗透测试（strix），发现 + 修复导向 */
export function createSecurityScanTool(security: SecurityPort): Tool {
  return {
    name: 'security_scan',
    description:
      '对生成的项目/目标执行 AI 驱动安全扫描（strix 渗透代理），返回漏洞清单与修复路径；' +
      '发布前应调用 gate 做安全门禁，存在高危漏洞时阻断部署',
    schema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: '项目 ID' },
        target: { type: 'string', description: '扫描目标 URL（生产/预发布地址）或本地源码目录' },
        strategy: {
          type: 'string',
          enum: ['appsec', 'api', 'auth', 'full'],
          description: '扫描策略：appsec=应用安全 / api=接口 / auth=鉴权 / full=全量渗透',
        },
      },
      required: ['projectId', 'target'],
    },
    permission: 'exec',
    async execute(ctx, args) {
      return security.scan({
        tenantId: ctx.tenantId,
        projectId: String(args.projectId),
        target: String(args.target),
        strategy: args.strategy ? String(args.strategy) : undefined,
      });
    },
  };
}
