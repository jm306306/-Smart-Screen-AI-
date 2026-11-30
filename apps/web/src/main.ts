import { createApp } from 'vue';
import { createPinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import './styles/element-dark.css';
import './styles/screen-system.css';
import App from './App.vue';
import router from './router';
import './core/chart-theme';
import { registerComponent } from './core/component-registry';
import SvgIcon from './components/SvgIcon.vue';

document.documentElement.classList.add('dark');

const app = createApp(App);
const pinia = createPinia();
pinia.use(piniaPluginPersistedstate);

app.use(pinia);
app.use(router);
app.use(ElementPlus);
app.component('SvgIcon', SvgIcon);
app.mount('#app');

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
