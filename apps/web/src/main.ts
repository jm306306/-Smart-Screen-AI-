import { createApp } from 'vue';
import { createPinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';
import App from './App.vue';
import router from './router';
import { registerComponent } from './core/component-registry';

const app = createApp(App);
const pinia = createPinia();
pinia.use(piniaPluginPersistedstate);

app.use(pinia);
app.use(router);
app.use(ElementPlus);
app.mount('#app');

// 动态加载本地业务组件资产（客户项目真实组件，已 gitignore；开源构建环境缺失时跳过）
// 用 @vite-ignore + 变量路径，避免 vite 静态分析在开源环境缺文件时构建失败
const localRegistry = './assets/bjgd/registry';
void import(/* @vite-ignore */ localRegistry)
  .then(({ registerBjgdComponents }) =>
    registerBjgdComponents((key: string, loader: () => Promise<unknown>) => registerComponent(key, loader)),
  )
  .catch(() => {
    /* 本地业务资产未安装（开源构建环境），跳过 */
  });
