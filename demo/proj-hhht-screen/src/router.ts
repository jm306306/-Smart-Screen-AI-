import { createRouter, createWebHashHistory } from 'vue-router';
import ScreenPage from './pages/ScreenPage.vue';

export default createRouter({
  history: createWebHashHistory(),
  routes: [{ path: '/', name: 'screen', component: ScreenPage }],
});
