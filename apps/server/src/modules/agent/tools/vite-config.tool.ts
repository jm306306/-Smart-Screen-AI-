import type { Tool } from './tool.interface';

export interface ViteConfigPort {
  render(build: unknown): { filename: string; content: string; env?: string };
}

/** 工程配置生成工具：按项目 BuildConfig 渲染 vite.config.js（服务器/代理/构建/环境变量） */
export function createViteConfigTool(viteConfigPort: ViteConfigPort): Tool {
  return {
    name: 'vite_config_generate',
    description:
      '按项目工程配置（devServer/代理 target/构建/环境变量）生成可落盘的 vite.config.js 与 .env，' +
      '用于每个客户项目（如管道项目）的本地开发与部署；代理支持多环境切换',
    schema: {
      type: 'object',
      properties: {
        build: {
          type: 'object',
          description: '项目工程配置：{ devServer, proxy[{prefix,targets,active,...}], base, build, env, extras }',
        },
      },
      required: ['build'],
    },
    permission: 'write',
    async execute(_ctx, args) {
      return viteConfigPort.render(args.build);
    },
  };
}
