import { createApp } from 'vue';
import { createPinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import './styles/element-dark.css';
import './styles/lims-light.css';
import './styles/screen-system.css';
import App from './App.vue';
import router from './router';

/**
 * 现场端 PWA：Service Worker 只缓存应用壳与静态资源，业务接口不缓存。
 * 生产环境自动注册；开发环境加 `?pwa=1` 才注册，避免热更新被缓存挡住。
 */
if ('serviceWorker' in navigator) {
  const want = import.meta.env.PROD || new URLSearchParams(location.search).has('pwa');
  if (want) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* 注册失败不影响业务，只是不能离线打开 */
      });
    });
  }
}
import './core/chart-theme';
import { registerComponent } from './core/component-registry';
import SvgIcon from './components/SvgIcon.vue';

document.documentElement.classList.add('dark');

/**
 * 会话引导：后端已启用全局鉴权，页面需要先换一个 httpOnly 签名会话再发业务请求。
 *  - 大屏/嵌入页：POST /api/auth/inner（URL 上的 innerToken 一并带上）
 *  - 医生端：POST /api/auth/doctor
 *  - 患者端：POST /api/auth/patient
 *  - 管理端：不自动换，由登录页用账号口令换取（避免后台出现"静默匿名会话"）
 */
async function ensureSession(): Promise<void> {
  const hash = location.hash || '';
  if (hash.startsWith('#/lims') || hash.startsWith('#/admin/lims')) return;
  const q = new URLSearchParams(location.search);
  const post = (url: string, body: Record<string, unknown> = {}) =>
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    if (hash.includes('/doctor')) {
      await post('/api/auth/doctor', { doctorToken: q.get('doctorToken') ?? undefined });
    } else if (hash.includes('/m') || hash.includes('/mobile')) {
      await post('/api/auth/patient', { patientToken: q.get('patientToken') ?? undefined });
    } else if (!hash.includes('/admin') && !hash.includes('/login')) {
      await post('/api/auth/inner', { innerToken: q.get('innerToken') ?? undefined });
    }
  } catch {
    /* 会话拿不到时页面自会显示空态，不阻塞挂载 */
  }
}

const app = createApp(App);
const pinia = createPinia();
pinia.use(piniaPluginPersistedstate);

app.use(pinia);
app.use(router);
app.use(ElementPlus);
app.component('SvgIcon', SvgIcon);
ensureSession().finally(() => app.mount('#app'));

// 动态加载本地业务组件资产（客户项目真实组件，已 gitignore）
// 用 import.meta.glob：本地有文件则加载注册；开源构建环境缺文件时 glob 匹配为空自动跳过，不报错。
const bjgdLoaders = import.meta.glob('./assets/bjgd/registry.ts');
const bjgdLoader = bjgdLoaders['./assets/bjgd/registry.ts'];
if (bjgdLoader) {
  void bjgdLoader()
    .then((m) => {
      const mod = m as { registerBjgdComponents?: (reg: (key: string, loader: () => Promise<unknown>) => void) => void };
      mod.registerBjgdComponents?.((key, loader) => registerComponent(key, loader));
    })
    .catch(() => {
      /* 本地业务资产加载失败，跳过 */
    });
}
