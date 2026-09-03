import type { Tool } from './tool.interface';

/** 环境资产库访问端口（由 AssetsService 注入） */
export interface EnvRepoPort {
  listEnvs(projectId: string): Array<{ id: string; name: string; description?: string }>;
  resolveEnv(projectId: string, envName: string): {
    ok: boolean;
    env?: { name: string; targets: Array<{ prefix: string; target: string; ws?: boolean; rewrite?: string }> };
    proxy?: Array<Record<string, unknown>>;
    message?: string;
  };
}

/**
 * 环境目标解析工具：从环境资产库按"项目 + 环境"解析代理目标，
 * 供 Agent 在生成 BuildConfig 前直接取用，避免手抄 vite.config 里的注释切换。
 */
export function createEnvResolveTool(repo: EnvRepoPort): Tool {
  return {
    name: 'env_targets_resolve',
    description:
      '从环境资产库解析某项目指定环境的代理目标清单（/yapi、/yapi/websocket、/model、/tianditu 等），返回 proxy 规则，可直接用于生成 BuildConfig',
    schema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: '项目 ID，如 proj-demo-a' },
        envName: { type: 'string', description: '环境名，如 演示环境 / 现场测试机 / 演示管网 / 远程服务器' },
      },
      required: ['projectId', 'envName'],
    },
    permission: 'read',
    async execute(_ctx, args) {
      const projectId = String(args.projectId ?? '');
      const envName = String(args.envName ?? '');
      if (!projectId || !envName) return { ok: false, message: '需要 projectId 与 envName' };
      const r = repo.resolveEnv(projectId, envName);
      if (!r.ok) return { ok: false, message: r.message };
      return {
        ok: true,
        env: r.env?.name,
        targets: r.env?.targets,
        proxy: r.proxy,
        hint: '可用上述 proxy 作为 BuildConfig.proxy，再调用 vite_config_generate 生成 vite.config.js',
      };
    },
  };
}
