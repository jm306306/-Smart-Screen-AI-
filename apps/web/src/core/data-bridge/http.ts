import axios from 'axios';
import { useScreenStore } from '@/stores/screen';

/** REST 统一封装：baseURL 随项目、token 注入、统一错误 */
export const http = axios.create({ baseURL: '/api' });

// 防止 /api/api 双前缀：配置里的 url 可能已带 /api（AI 生成习惯），去掉后再拼 baseURL
http.interceptors.request.use((config) => {
  if (typeof config.url === 'string' && config.url.startsWith('/api')) {
    config.url = config.url.replace(/^\/api/, '');
  }
  const store = useScreenStore();
  if (store.token) config.headers.Authorization = `Bearer ${store.token}`;
  return config;
});

http.interceptors.response.use(
  (res) => res.data,
  (err) => {
    // 401 未授权/登录态失效 → 清除会话并跳统一登录页
    if (err?.response?.status === 401) {
      sessionStorage.removeItem('inner_business_token');
      if (!window.location.hash.includes('/login')) window.location.hash = '#/login';
    }
    return Promise.reject(err);
  },
);
