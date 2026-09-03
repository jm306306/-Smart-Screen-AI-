/**
 * 统一登录客户端
 *
 * 业务事实：所有客户项目使用同一登录接口契约，仅服务（gateway/环境）不同。
 *  - 登录类接口（login/logout/getInfo/captcha）走 loginBase（由 vite proxy 转发，与环境资产库同源）；
 *  - 网关鉴权三接口（verifyCloudToken/refreshInnerToken/checkInnerToken）走 gatewayOrigin（我方后端）；
 *  - 三级 Token 链路：云平台 cloudToken（URL 参数）→ 我方后端统一校验下发 innerToken → 管控 iframe 透传。
 *
 * 用法：resolveAuthConfig() 从后端拿到契约 → createAuthService() 生成登录方法。
 */
import axios from 'axios';
import type { AuthEnv, AuthEndpoint } from '@ssai/core-schema';

/** 按环境解析出的登录/鉴权端点 */
export interface ResolvedAuth {
  loginBase: string;
  endpoints: Array<AuthEndpoint & { url: string }>;
  authEnv?: AuthEnv;
  token: { header: string; scheme: string; storageKey: string; cloudTokenKey: string; innerTokenKey: string };
}

/** 从后端资产接口解析登录端点（同一接口、服务随环境切换） */
export async function resolveAuthEndpoints(projectId: string, envName: string): Promise<ResolvedAuth> {
  const res = await axios.get(`/api/assets/auth/${projectId}/endpoints`, { params: { env: envName } });
  const d = res.data;
  if (!d?.ok) throw new Error(d?.message ?? '解析登录端点失败');
  return d as ResolvedAuth;
}

export interface AuthService {
  login(data: Record<string, unknown>): Promise<unknown>;
  logout(): Promise<unknown>;
  getInfo(): Promise<unknown>;
  captcha(data?: Record<string, unknown>): Promise<unknown>;
  /** 云平台 cloudToken → 我方后端校验 → innerToken（云嵌套边缘场景） */
  verifyCloud(cloudToken: string): Promise<unknown>;
  checkInner(): Promise<unknown>;
}

/** 依据契约创建登录服务实例（loginBase 走 proxy，token 按契约注入） */
export function createAuthService(cfg: ResolvedAuth): AuthService {
  const endpoint = (name: string) => cfg.endpoints.find((e) => e.name === name);
  const loginHttp = axios.create({ baseURL: cfg.loginBase });

  loginHttp.interceptors.request.use((config) => {
    // noToken 接口不携带 token（登录/验证码），其余注入 Authorization: Bearer <innerToken>
    const url = config.url ?? '';
    const ep = cfg.endpoints.find((e) => url.includes(e.path));
    if (ep?.noToken) return config;
    const token = getToken(cfg);
    if (token) config.headers[cfg.token.header] = `${cfg.token.scheme} ${token}`;
    return config;
  });

  return {
    login: (data) => loginHttp.post(endpoint('login')!.path, data),
    logout: () => loginHttp.post(endpoint('logout')!.path),
    getInfo: () => loginHttp.post(endpoint('getInfo')!.path),
    captcha: (data) => loginHttp.post(endpoint('captcha')!.path, data ?? {}),
    verifyCloud: (cloudToken) =>
      axios.post(`${cfg.authEnv!.gatewayOrigin}/api/auth/verifyCloudToken`, { cloudToken }),
    checkInner: () =>
      axios.post(`${cfg.authEnv!.gatewayOrigin}/api/auth/checkInnerToken`, {}, { headers: { [cfg.token.header]: `${cfg.token.scheme} ${getToken(cfg)}` } }),
  };
}

/* ---------- Token 存取（与真实项目 sessionStorage 对齐） ---------- */

export function getToken(cfg: Pick<ResolvedAuth, 'token'>): string {
  return sessionStorage.getItem(cfg.token.storageKey) ?? '';
}

export function setToken(cfg: Pick<ResolvedAuth, 'token'>, token: string): void {
  sessionStorage.setItem(cfg.token.storageKey, token);
}

export function clearToken(cfg: Pick<ResolvedAuth, 'token'>): void {
  sessionStorage.removeItem(cfg.token.storageKey);
}

/** 解析 URL 上的 cloudToken / innerToken（云平台嵌套、管控 iframe 透传场景） */
export function readUrlTokens(cfg: Pick<ResolvedAuth, 'token'>): { cloudToken?: string; innerToken?: string } {
  const search = new URLSearchParams(window.location.search);
  const cloudToken = search.get(cfg.token.cloudTokenKey) ?? undefined;
  const innerToken = search.get(cfg.token.innerTokenKey) ?? undefined;
  // 安全加固：清除地址栏明文 token
  if (cloudToken || innerToken) {
    const url = new URL(window.location.href);
    url.searchParams.delete(cfg.token.cloudTokenKey);
    url.searchParams.delete(cfg.token.innerTokenKey);
    window.history.replaceState({}, '', url.toString());
  }
  return { cloudToken, innerToken };
}
