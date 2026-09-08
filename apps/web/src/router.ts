import { createRouter, createWebHashHistory } from 'vue-router';
import ScreenPage from './views/screen/ScreenPage.vue';

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'screen', component: ScreenPage, meta: { title: '大屏预览', requiresAuth: true } },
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

/**
 * 登录守卫：大屏页（/）需登录后直达。
 * 未登录访问大屏 → 跳登录页并携带 redirect（登录后原路返回，保留 hash 外的 ?query），
 * 保证"登录进去直接看到智慧大屏"。
 */
router.beforeEach((to) => {
  if (to.meta.requiresAuth) {
    const token = sessionStorage.getItem('inner_business_token');
    if (!token) {
      // hash 模式下 ?query 位于 # 之外（location.search），redirect 需保留它，登录后原样带回
      const redirect = to.path + window.location.search;
      return { path: '/login', query: { redirect } };
    }
  }
  return true;
});

export default router;
