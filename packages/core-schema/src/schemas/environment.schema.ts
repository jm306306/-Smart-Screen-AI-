/**
 * 环境资产库 Schema（Environment Asset）
 *
 * 沉淀"每个客户项目下、每个环境（昌平测试机/贵州管网/118现场…）的代理目标清单"，
 * 作为 P0 资产盘点的一部分。AI 装配时直接"选环境 → 解析 target → 生成 BuildConfig"，
 * 不再每次手抄 vite.config 里的注释切换。
 *
 * 数据来源：真实项目 vite.config.js（ISMS-Visualization-BJGD-BYC）中
 * /yapi、/yapi/websocket、/model、/tianditu 的多环境 target。
 */
import { z } from 'zod';

/** 单个代理前缀在某个环境下的目标 */
export const envTargetSchema = z.object({
  prefix: z.string().describe('代理前缀，如 /yapi、/yapi/websocket、/model、/tianditu'),
  target: z.string().describe('该环境下的代理目标，如 http://10.168.239.101:5002'),
  ws: z.boolean().default(false).describe('是否 WebSocket 代理'),
  rewrite: z.string().optional().describe('路径重写正则字符串，如 ^/yapi'),
  secure: z.boolean().default(false).describe('后端 https 自签证书时置 false'),
  changeOrigin: z.boolean().default(true),
});

/** 一个环境 = 项目维度的一组代理目标 */
export const environmentSchema = z.object({
  id: z.string().describe('环境资产 ID，如 env-bjgd-118'),
  projectId: z.string().describe('所属项目，如 proj-bjgd（北京管道）'),
  tenantId: z.string().default('*'),
  name: z.string().describe('环境名，如 118现场 / 昌平测试机 / 贵州管网 / 远程服务器'),
  description: z.string().optional().describe('环境说明，如"118现场服务器"'),
  targets: z.array(envTargetSchema).describe('该环境下的全部代理目标'),
  source: z.string().optional().describe('数据来源（如 vite.config.js 路径），便于追溯'),
});

export type Environment = z.infer<typeof environmentSchema>;
export type EnvTarget = z.infer<typeof envTargetSchema>;

export const validateEnvironment = (e: unknown) => environmentSchema.safeParse(e);
