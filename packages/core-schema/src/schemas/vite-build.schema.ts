/**
 * 项目工程配置 Schema（vite 服务器 / 代理 / 构建 / 环境变量）
 *
 * 痛点：每个客户项目 vite.config 各不相同（server.port、allowedHosts、
 * 以及 /yapi /model /tianditu 等代理 target 随环境切换），传统做法是
 * 在 vite.config 里手动注释/取消注释 target。
 *
 * 平台化思路：把「服务器 + 代理 + 构建 + 环境变量」提升为项目配置，
 * 由 AI Agent 按客户/环境自动生成，落盘为可运行的 vite.config.js。
 */
import { z } from 'zod';

/** 同一代理路径下的多环境目标（生成时 active 落地，其余保留为注释可切换） */
export const proxyTargetSchema = z.object({
  name: z.string().describe('环境标签，如 dev / test / prod / 118现场'),
  target: z.string().describe('代理目标地址，如 http://10.168.239.101:5002'),
});

export const proxyRuleSchema = z.object({
  prefix: z.string().describe('代理前缀，如 /yapi 或 /yapi/websocket'),
  targets: z.array(proxyTargetSchema).describe('多环境目标（生成时 active 落地，其余以注释保留）'),
  active: z.string().describe('当前激活的环境标签，须命中 targets[].name'),
  changeOrigin: z.boolean().default(true),
  secure: z.boolean().default(false).describe('后端为 https 自签证书时置 false'),
  ws: z.boolean().default(false).describe('是否启用 WebSocket 代理（如 /yapi/websocket）'),
  rewrite: z.string().optional().describe('路径重写正则字符串，如 ^/yapi'),
});

export const devServerSchema = z.object({
  host: z.string().default('0.0.0.0'),
  port: z.number().default(5173),
  open: z.boolean().default(true),
  allowedHosts: z.array(z.string()).default(['localhost', '127.0.0.1']),
});

export const buildConfigSchema = z.object({
  /** vite server 配置 */
  devServer: devServerSchema,
  /** 代理规则（每客户/每环境） */
  proxy: z.array(proxyRuleSchema).default([]),
  /** 部署基础路径（如 /bjgd/ 或 ./） */
  base: z.string().default('/'),
  /** 构建输出 */
  build: z
    .object({
      outDir: z.string().default('dist'),
      chunkSizeWarningLimit: z.number().default(1024 * 1024),
      sourcemap: z.boolean().default(false),
    })
    .default({}),
  /** 注入 .env 的环境变量（VITE_APP_PORT / VITE_API_BASE / VITE_MQTT_URL / VITE_CESIUM_BASE_URL 等） */
  env: z.record(z.string()).default({}),
  /** 工程特性开关（对应真实项目的插件体系） */
  extras: z
    .object({
      cesium: z.boolean().default(true).describe('启用 Cesium externals + 静态拷贝'),
      pxToViewport: z
        .object({
          enabled: z.boolean().default(true),
          viewportWidth: z.number().default(1920),
          viewportHeight: z.number().default(1080),
        })
        .default({}),
    })
    .default({}),
});

export type BuildConfig = z.infer<typeof buildConfigSchema>;
export type ProxyRule = z.infer<typeof proxyRuleSchema>;
export type DevServerConfig = z.infer<typeof devServerSchema>;

export const validateBuildConfig = (c: unknown) => buildConfigSchema.safeParse(c);
