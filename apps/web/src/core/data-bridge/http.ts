import axios from 'axios';
import { useScreenStore } from '@/stores/screen';

/** REST 统一封装：baseURL 随项目、token 注入、统一错误 */
export const http = axios.create({ baseURL: '/api' });

http.interceptors.request.use((config) => {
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
