/**
 * 统一登录 / 鉴权契约 Schema
 *
 * 业务事实（来源：北京管道真实项目 src/api/login.js + src/utils/auth-sdk.js）：
 *  - 所有客户项目使用「同一个登录接口契约」，只是「服务地址」不同（随环境切换）；
 *  - 登录走 proxy 前缀（loginBase，如 /yapi），与环境资产库同源 —— 选环境即换登录服务；
 *  - 三级 Token 链路：云平台持 cloudToken（URL 参数传入，校验后清除）
 *      → 我方后端统一校验（{gateway}/api/auth/verifyCloudToken）下发 innerToken
 *      → 边缘打开管控 iframe 时 URL 透传 innerToken，管控只校验 innerToken，无需二次校验云身份；
 *  - 前端请求头注入：Authorization: Bearer <innerToken>。
 */
import { z } from 'zod';

/** 鉴权接口（统一契约，各环境仅服务地址不同） */
export const authEndpointSchema = z.object({
  name: z.string().describe('接口名，如 login / logout / getInfo / verifyCloudToken'),
  method: z.enum(['GET', 'POST']).default('POST'),
  path: z.string().describe('接口路径，如 /user/login 或 /api/auth/verifyCloudToken'),
  /** 登录/验证码等接口不需要 token（真实项目 login.js 中 noToken: true） */
  noToken: z.boolean().optional().describe('免 Token（缺省 false）'),
  description: z.string().optional(),
});

/** 鉴权环境：同一接口契约、不同服务（我方后端网关） */
export const authEnvSchema = z.object({
  name: z.string().describe('环境名，如 dev / test / prod 或 118现场'),
  /** 我方后端鉴权网关 Origin（verifyCloudToken / refreshInnerToken / checkInnerToken） */
  gatewayOrigin: z.string().describe('如 https://gateway.xxx.com 或 http://dev-gateway.xxx.com'),
  /** 三级 iframe 链路：云平台 / 边缘 / 管控 三端 Origin（白名单校验用） */
  cloudOrigin: z.string().optional(),
  edgeOrigin: z.string().optional(),
  controlOrigin: z.string().optional(),
});

/** 三级 Token 模型与注入规则 */
export const authTokenSchema = z.object({
  /** 业务请求头注入 */
  header: z.string().default('Authorization'),
  scheme: z.string().default('Bearer'),
  /** innerToken 存储 key（真实项目：inner_business_token） */
  storageKey: z.string().default('inner_business_token'),
  /** 云平台传入的 cloudToken（URL 参数名） */
  cloudTokenKey: z.string().default('cloudToken'),
  /** 管控 iframe 透传的 innerToken（URL 参数名） */
  innerTokenKey: z.string().default('innerToken'),
});

/** 统一登录 / 鉴权契约 */
export const authContractSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  tenantId: z.string(),
  /** 事实来源（可追溯） */
  source: z.string().optional(),
  /** 登录接口走哪个 proxy 前缀（默认 /yapi，与环境资产库同源） */
  loginBase: z.string().default('/yapi'),
  /** 统一登录接口契约（各项目相同） */
  endpoints: z.array(authEndpointSchema),
  /** Token 模型与注入规则 */
  token: authTokenSchema,
  /** 环境 map：同一接口、服务不同 */
  envs: z.array(authEnvSchema),
});

export type AuthEndpoint = z.infer<typeof authEndpointSchema>;
export type AuthEnv = z.infer<typeof authEnvSchema>;
export type AuthContract = z.infer<typeof authContractSchema>;
