/**
 * 环境资产库 Schema（Environment Asset）
 *
 * 沉淀"每个客户项目下、每个环境（现场测试机/演示管网/演示环境…）的代理目标清单"，
 * 作为 P0 资产盘点的一部分。AI 装配时直接"选环境 → 解析 target → 生成 BuildConfig"，
 * 不再每次手抄 vite.config 里的注释切换。
 *
 * 数据来源：真实项目 vite.config.js（internal-pipeline-project）中
 * /yapi、/yapi/websocket、/model、/tianditu 的多环境 target。
 */
import { z } from 'zod';

/** 单个代理前缀在某个环境下的目标 */
export const envTargetSchema = z.object({
  prefix: z.string().describe('代理前缀，如 /yapi、/yapi/websocket、/model、/tianditu'),
  target: z.string().describe('该环境下的代理目标，如 http://internal-host:8080'),
  ws: z.boolean().default(false).describe('是否 WebSocket 代理'),
  rewrite: z.string().optional().describe('路径重写正则字符串，如 ^/yapi'),
  secure: z.boolean().default(false).describe('后端 https 自签证书时置 false'),
  changeOrigin: z.boolean().default(true),
});

/** 一个环境 = 项目维度的一组代理目标 */
export const environmentSchema = z.object({
  id: z.string().describe('环境资产 ID，如 env-demo-a-1'),
  projectId: z.string().describe('所属项目，如 proj-demo-a（演示项目）'),
  tenantId: z.string().default('*'),
  name: z.string().describe('环境名，如 演示环境 / 现场测试机 / 演示管网 / 远程服务器'),
  description: z.string().optional().describe('环境说明，如"演示环境服务器"'),
  targets: z.array(envTargetSchema).describe('该环境下的全部代理目标'),
  source: z.string().optional().describe('数据来源（如 vite.config.js 路径），便于追溯'),
});

export type Environment = z.infer<typeof environmentSchema>;
export type EnvTarget = z.infer<typeof envTargetSchema>;

export const validateEnvironment = (e: unknown) => environmentSchema.safeParse(e);
