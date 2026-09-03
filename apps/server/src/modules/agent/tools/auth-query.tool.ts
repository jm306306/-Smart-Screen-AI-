import type { Tool } from './tool.interface';

/** 登录/鉴权契约访问端口（由 AssetsService 注入） */
export interface AuthRepoPort {
  resolveAuthEndpoints(projectId: string, envName: string): {
    loginBase: string;
    endpoints: Array<{ name: string; method: string; path: string; url: string; noToken?: boolean }>;
    authEnv?: { name: string; gatewayOrigin: string; cloudOrigin?: string; edgeOrigin?: string; controlOrigin?: string };
    token: { header: string; scheme: string; storageKey: string; cloudTokenKey: string; innerTokenKey: string };
  } | undefined;
}

/**
 * 统一登录解析工具：按"项目 + 环境"返回登录/鉴权服务地址。
 * 业务事实：所有项目同一登录接口契约，仅服务地址（gateway/环境）不同 ——
 * 登录走 loginBase（proxy 同源），网关鉴权三接口（verifyCloudToken/refreshInnerToken/checkInnerToken）走 gatewayOrigin。
 */
export function createAuthResolveTool(repo: AuthRepoPort): Tool {
  return {
    name: 'auth_resolve',
    description:
      '解析某项目在指定环境下的统一登录/鉴权服务地址：登录接口（login/logout/getInfo/captcha）与网关鉴权三接口（verifyCloudToken/refreshInnerToken/checkInnerToken），含三级 Token 模型（cloudToken→innerToken）',
    schema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: '项目 ID，如 proj-demo-a' },
        envName: { type: 'string', description: '环境名，如 dev / test / prod 或 演示环境' },
      },
      required: ['projectId', 'envName'],
    },
    permission: 'read',
    async execute(_ctx, args) {
      const projectId = String(args.projectId ?? '');
      const envName = String(args.envName ?? '');
      if (!projectId || !envName) return { ok: false, message: '需要 projectId 与 envName' };
      const r = repo.resolveAuthEndpoints(projectId, envName);
      if (!r) return { ok: false, message: `未找到项目 ${projectId} 的登录契约` };
      return {
        ok: true,
        loginBase: r.loginBase,
        endpoints: r.endpoints,
        authEnv: r.authEnv,
        token: r.token,
        hint: '前端登录页可直接使用 endpoints.login.url（经 loginBase proxy 转发）；云平台嵌套场景先 verifyCloudToken 换 innerToken，再注入 Authorization: Bearer <innerToken>',
      };
    },
  };
}
