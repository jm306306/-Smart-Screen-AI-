// 统一登录客户端（简化实现；三级 Token 由平台登录契约下发）
const STORAGE_KEY = 'inner_business_token';

export function getToken(): string | null {
  return sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY);
}
export function setToken(t: string): void {
  sessionStorage.setItem(STORAGE_KEY, t);
}
export function clearToken(): void {
  sessionStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_KEY);
}

/** 请求头注入（与数据桥接配合：所有 REST 请求带上 Authorization） */
export function authHeader(): Record<string, string> {
  const t = getToken();
  return t ? { 'Authorization': 'Bearer ' + t } : {};
}

/** 登录（接口走 vite proxy loginBase=/yapi） */
export async function login(username: string, password: string, captcha?: string): Promise<void> {
  const res = await fetch(`${'/yapi'}/user/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, captcha }),
  });
  const d = await res.json();
  setToken(d.data?.token ?? d.token ?? '');
}
