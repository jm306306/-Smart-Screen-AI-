import { createRouter, createWebHashHistory } from 'vue-router';
import ScreenPage from './views/screen/ScreenPage.vue';

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'screen', component: ScreenPage, meta: { title: '大屏预览' } },
    {
      path: '/assemble',
      name: 'assemble',
      component: () => import('./views/assemble/AssemblePage.vue'),
      meta: { title: '对话装配' },
    },
    {
      path: '/workbench',
      name: 'workbench',
      component: () => import('./views/workbench/WorkbenchPage.vue'),
      meta: { title: '工作台' },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('./views/login/LoginPage.vue'),
      meta: { title: '统一登录' },
    },
  ],
});

export default router;
