import { defineStore } from 'pinia';
import { createAuthService, clearToken, getToken, readUrlTokens, resolveAuthEndpoints, setToken, type ResolvedAuth } from '@/core/auth/auth-client';

/**
 * 统一登录态（与真实项目一致：同一登录接口、服务随环境切换）。
 * token 持久化使用 pinia-plugin-persistedstate（sessionStorage 由 auth-client 管理）。
 */
export const useAuthStore = defineStore('auth', {
  state: () => ({
    projectId: 'proj-demo-a',
    envName: 'prod',
    resolved: null as ResolvedAuth | null,
    token: '' as string,
    user: null as Record<string, unknown> | null,
    loading: false as boolean,
  }),
  getters: {
    authed: (s) => Boolean(s.token),
    service: (s) => (s.resolved ? createAuthService(s.resolved) : null),
  },
  actions: {
    /** 初始化：解析登录契约（可从云平台/管控 iframe URL 直接带 token 进入） */
    async init(projectId: string, envName: string) {
      this.projectId = projectId;
      this.envName = envName;
      const resolved = await resolveAuthEndpoints(projectId, envName);
      this.resolved = resolved;
      // 管控 iframe 透传 innerToken / 已有会话
      const cached = getToken(resolved);
      const url = readUrlTokens(resolved);
      if (url.innerToken) {
        this.token = url.innerToken;
        setToken(resolved, url.innerToken);
      } else if (cached) {
        this.token = cached;
      }
      return resolved;
    },
    async login(username: string, password: string, captcha?: string) {
      if (!this.service) throw new Error('登录契约未初始化');
      this.loading = true;
      try {
        const data: Record<string, unknown> = { username, password };
        if (captcha) data.captcha = captcha;
        const res: any = await this.service.login(data);
        // 兼容两种返回体：{data:{token}}（一层）与 {code,data:{token}}（axios 包装 + 业务包装）
        const body = res?.data ?? res;
        const token = body?.token ?? body?.data?.token ?? body?.innerToken ?? body?.data?.innerToken;
        console.log('[auth-debug] login res=', JSON.stringify(res)?.slice(0, 200), '=> token=', token);
        if (token) {
          this.token = token;
          if (this.resolved) setToken(this.resolved, token);
          console.log('[auth-debug] setToken ok, storage=', sessionStorage.getItem(this.resolved?.token.storageKey ?? ''));
        } else {
          console.warn('[auth-debug] no token in login response');
        }
        return body?.data ?? body;
      } finally {
        this.loading = false;
      }
    },
    async fetchUserInfo() {
      if (!this.service) return;
      const res: any = await this.service.getInfo();
      this.user = res?.data ?? res;
      return this.user;
    },
    logout() {
      this.token = '';
      this.user = null;
      if (this.resolved) clearToken(this.resolved);
    },
  },
  persist: true,
});
