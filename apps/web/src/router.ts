import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router';

/**
 * 产品构建开关：`VITE_PRODUCT=lims` 只打 LIMS（屏智 LIMS 独立产品）。
 * LIMS 与 SSAI（工业大屏中台）是两个产品，LIMS 产物不携带大屏/医疗/行业模板路由与静态资源。
 */
const limsOnly = import.meta.env.VITE_PRODUCT === 'lims';

// ── LIMS 路由（两个产品共用，路径不变）──────────────────────────
const limsRoutes: RouteRecordRaw[] = [
    { path: '/lims', redirect: '/admin/lims/dashboard' },
    { path: '/lims/login', component: () => import('./views/admin/LabLogin.vue') },
    // 报告验真页：客户扫码打开，不需要登录，所以放在 /admin/lims 之外
    { path: '/lims/verify', component: () => import('./views/admin/LimsVerify.vue') },
    // 客户在线签署委托合同：同样不在后台壳里，客户拿手机打开链接就能签
    { path: '/lims/sign/:token', component: () => import('./views/admin/LimsSign.vue') },
    { path: '/lims/board', component: () => import('./views/admin/LabBoard.vue') },
    // 移动端：现场采样员 / 接样员用手机打开，独立 H5，不与后台同布局
    { path: '/lims/m', component: () => import('./views/mobile/LimsMobile.vue') },
    {
      path: '/admin/lims',
      component: () => import('./views/admin/LimsLayout.vue'),
      children: [
        { path: 'dashboard', name: 'admin-lims-dashboard', component: () => import('./views/admin/AdminLimsPage.vue'), meta: { title: '工作台' } },
        { path: 'catalog', name: 'admin-lims-catalog', component: () => import('./views/admin/AdminLimsCatalog.vue'), meta: { title: 'LIMS 产品目录' } },
        { path: 'entrusts', name: 'admin-lims-entrusts', component: () => import('./views/admin/AdminLimsPage.vue'), meta: { title: '委托任务单' } },
        { path: 'samples', name: 'admin-lims-samples', component: () => import('./views/admin/AdminLimsPage.vue'), meta: { title: '样品管理' } },
        { path: 'sampling', name: 'admin-lims-sampling', component: () => import('./views/admin/AdminLimsSamplingPage.vue'), meta: { title: '采样管理' } },
        { path: 'tasks', name: 'admin-lims-tasks', component: () => import('./views/admin/AdminLimsPage.vue'), meta: { title: '检测任务' } },
        { path: 'reports', name: 'admin-lims-reports', component: () => import('./views/admin/AdminLimsPage.vue'), meta: { title: '报告管理' } },
        { path: 'jobs', name: 'admin-lims-jobs', component: () => import('./views/admin/AdminLimsJobs.vue'), meta: { title: '现场派工' } },
        { path: 'import', name: 'admin-lims-import', component: () => import('./views/admin/AdminLimsImport.vue'), meta: { title: '仪器数据导入' } },
        { path: 'quality', name: 'admin-lims-quality', component: () => import('./views/admin/AdminLimsQuality.vue'), meta: { title: '质量与环境' } },
        { path: 'curves', name: 'admin-lims-curves', component: () => import('./views/admin/AdminLimsCurves.vue'), meta: { title: '标准曲线' } },
        { path: 'audit', name: 'admin-lims-audit', component: () => import('./views/admin/AdminLimsPage.vue'), meta: { title: '审计与签名' } },
        { path: 'resources', name: 'admin-lims-resources', component: () => import('./views/admin/AdminLimsResources.vue'), meta: { title: '资源台账' } },
        { path: 'organization', name: 'admin-lims-organization', component: () => import('./views/admin/AdminLimsOrganization.vue'), meta: { title: '组织架构' } },
        { path: 'master-import', name: 'admin-lims-master-import', component: () => import('./views/admin/AdminLimsMasterImport.vue'), meta: { title: '基础资料导入' } },
        { path: 'numbering', name: 'admin-lims-numbering', component: () => import('./views/admin/AdminLimsNumbering.vue'), meta: { title: '编号规则' } },
        { path: 'reagents', name: 'admin-lims-reagents', component: () => import('./views/admin/AdminLimsReagents.vue'), meta: { title: '试剂耗材' } },
        { path: 'entrusts/:id/print', name: 'admin-lims-entrust-print', component: () => import('./views/admin/AdminLimsEntrustPrint.vue'), meta: { title: '委托单据' } },
        { path: 'system/users', name: 'lims-users', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '用户管理' } },
        { path: 'system/roles', name: 'lims-roles', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '角色权限' } },
        { path: 'system/dicts', name: 'lims-dicts', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '数据字典' } },
        { path: 'system/audit', name: 'lims-audit-log', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '操作日志' } },
        { path: 'system/configs', name: 'lims-configs', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '系统配置' } },
      ],
    },
];

// ── SSAI 中台路由（大屏、装配、后台、医疗）──────────────────────
// 用函数体而非顶层常量：LIMS 独立产物不调用它，Rollup 才不会沿动态 import 把大屏/医疗模块拉进来
function ssaiRoutes(): RouteRecordRaw[] {
  return [
    { path: '/', name: 'screen', component: () => import('./views/screen/ScreenPage.vue'), meta: { title: '大屏预览', requiresAuth: true } },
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
    // LIMS 独立产品壳：路径保持 /admin/lims/*（深链、打印页、脚本不改），但菜单/品牌/登录与 SSAI 中台分离
    {
      path: '/admin',
      component: () => import('./views/admin/AdminLayout.vue'),
      children: [
        { path: '', name: 'admin-home', component: () => import('./views/admin/AdminHome.vue'), meta: { title: '总览' } },
        { path: 'alarm/list', name: 'admin-alarm-list', component: () => import('./views/admin/AdminAlarmPage.vue'), meta: { title: '实时报警' } },
        { path: 'alarm/records', name: 'admin-alarm-records', component: () => import('./views/admin/AdminAlarmPage.vue'), meta: { title: '报警记录' } },
        { path: 'alarm/suppress', name: 'admin-alarm-suppress', component: () => import('./views/admin/AdminAlarmPage.vue'), meta: { title: '报警屏蔽' } },
        { path: 'alarm/rules', name: 'admin-alarm-rules', component: () => import('./views/admin/AdminAlarmPage.vue'), meta: { title: '报警规则' } },
        { path: 'project', name: 'admin-project', component: () => import('./views/admin/AdminProjectPage.vue'), meta: { title: '项目管理' } },
        { path: 'device/assets', name: 'admin-device-assets', component: () => import('./views/admin/AdminDevicePage.vue'), meta: { title: '设备台账' } },
        { path: 'device/points', name: 'admin-device-points', component: () => import('./views/admin/AdminDevicePage.vue'), meta: { title: '点位映射' } },
        { path: 'device/keys', name: 'admin-device-keys', component: () => import('./views/admin/AdminDeviceKeyPage.vue'), meta: { title: '网关凭证' } },
        { path: 'hr/employees', name: 'admin-hr-employees', component: () => import('./views/admin/AdminHrPage.vue'), meta: { title: '员工台账' } },
        { path: 'hr/departments', name: 'admin-hr-departments', component: () => import('./views/admin/AdminHrPage.vue'), meta: { title: '组织编制' } },
        { path: 'hr/jobs', name: 'admin-hr-jobs', component: () => import('./views/admin/AdminHrPage.vue'), meta: { title: '招聘岗位' } },
        { path: 'hr/trainings', name: 'admin-hr-trainings', component: () => import('./views/admin/AdminHrPage.vue'), meta: { title: '培训项目' } },
        { path: 'hr/snapshots', name: 'admin-hr-snapshots', component: () => import('./views/admin/AdminHrPage.vue'), meta: { title: '历史快照' } },
        { path: 'video/cameras', name: 'admin-video-cameras', component: () => import('./views/admin/AdminVideoPage.vue'), meta: { title: '视频点位' } },
        { path: 'video/events', name: 'admin-video-events', component: () => import('./views/admin/AdminVideoPage.vue'), meta: { title: '视频事件' } },
        { path: 'system/users', name: 'admin-users', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '用户管理' } },
        { path: 'system/roles', name: 'admin-roles', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '角色权限' } },
        { path: 'system/dicts', name: 'admin-dicts', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '数据字典' } },
        { path: 'system/audit', name: 'admin-audit', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '操作日志' } },
        { path: 'system/configs', name: 'admin-configs', component: () => import('./views/admin/AdminSystemPage.vue'), meta: { title: '系统配置' } },
      ],
    },
    {
      path: '/m',
      name: 'mobile-patient',
      component: () => import('./views/mobile/MobilePatient.vue'),
      meta: { title: '患者端 · 互联网医院' },
    },
    {
      path: '/doctor',
      name: 'mobile-doctor',
      component: () => import('./views/mobile/MobileDoctor.vue'),
      meta: { title: '医生端 · 互联网医院接诊台' },
    },
    {
      path: '/live',
      name: 'medical-live',
      component: () => import('./views/mobile/LiveLink.vue'),
      meta: { title: '医疗联动演示' },
    },
    {
      path: '/help',
      name: 'help',
      component: () => import('./views/help/HelpPage.vue'),
      meta: { title: '帮助中心' },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('./views/login/LoginPage.vue'),
      meta: { title: '统一登录' },
    },
  ];
}

// LIMS 独立产物：未注册的路径一律回 LIMS 工作台
const routes: RouteRecordRaw[] = limsOnly
  ? [...limsRoutes, { path: '/', redirect: '/admin/lims/dashboard' }, { path: '/:pathMatch(.*)*', redirect: '/admin/lims/dashboard' }]
  : [...limsRoutes, ...ssaiRoutes()];

const router = createRouter({
  history: createWebHashHistory(),
  routes,
});

/**
 * 登录守卫：大屏页（/）需登录后直达。
 * 未登录访问大屏 → 跳登录页并携带 redirect（登录后原路返回，保留 hash 外的 ?query），
 * 保证"登录进去直接看到智慧大屏"。
 *
 * 登录态双源判定：sessionStorage（登录会话）与 localStorage（auth store persist 恢复）
 * 任一有效即视为已登录，避免刷新/重开会话后 store 有 token 但守卫误踢回登录页。
 */
function getAuthedToken(): string {
  const st = sessionStorage.getItem('inner_business_token');
  if (st) return st;
  try {
    const ls = JSON.parse(localStorage.getItem('auth') ?? '{}');
    if (ls?.token) return ls.token;
  } catch {
    /* ignore */
  }
  return '';
}

router.beforeEach(async (to) => {
  if (to.path.startsWith('/admin/lims/') || to.path === '/lims/board' || to.path === '/lims/m') {
    try {
      const res = await fetch('/api/auth/me');
      const user = res.ok && (await res.json()).data?.user;
      if (user && (user.role === 'admin' || (user.perms?.includes('admin:console') && user.perms?.includes('lims:entrust')))) return true;
      const { clearBootstrap } = await import('./views/admin/admin-api');
      clearBootstrap();
      if (user) return { path: '/lims/login', query: { denied: '1' } };
    } catch { /* 登录页提供重新连接入口 */ }
    return { path: '/lims/login', query: { next: to.path } };
  }
  if (to.meta.requiresAuth) {
    const token = getAuthedToken();
    if (!token) {
      // hash 模式下 ?query 位于 # 之外（location.search），redirect 需保留它，登录后原样带回
      const redirect = to.path + window.location.search;
      return { path: '/login', query: { redirect } };
    }
  }
  return true;
});

export default router;
