<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { getBootstrap, type Bootstrap } from './admin-api';
import { getProject } from './studio-api';

const boot = ref<Bootstrap | null>(null);
const error = ref('');
/** 站点角色（operator）打后台：整页换成提示，别让 RouterView 一格格吃 403 横幅 */
const noAccess = ref(false);
const route = useRoute();
const projectId = computed(() => String(route.query.projectId ?? ''));
const projectName = ref('');
const projectPages = ref<Array<{ pageId: string; title: string; menuKey: string }>>([]);

onMounted(async () => {
  try {
    boot.value = await getBootstrap();
  } catch (e: any) {
    const msg = String(e?.message ?? '加载失败');
    // 403 是守卫给的：站点角色（operator）进不了后台。别显示一串接口报错，直接告诉他去哪。
    noAccess.value = /无权访问|没有权限|403/.test(msg);
    error.value = noAccess.value ? '当前账号没有后台权限，请回到大屏使用' : msg;
  }
  if (projectId.value) {
    try {
      const p = await getProject(projectId.value, String(route.query.tenantId ?? 'local-bjgd'));
      projectName.value = p.name;
      projectPages.value = p.pages.map((x) => ({ pageId: x.pageId, title: x.title, menuKey: x.menuKey }));
    } catch { /* 项目上下文失效时保持平台菜单 */ }
  }
});

const visibleGroups = computed(() => {
  const groups = boot.value?.menuTree ?? [];
  // 项目上下文里隐藏平台级的化工报警/视频中心，避免和项目业务页面混在一起
  return projectId.value ? groups.filter((g) => !['报警中心', '视频中心'].includes(g.group)) : groups;
});
const title = computed(() => (route.meta?.title as string) ?? '管理后台');
const counts = computed(() => boot.value?.counts);
/** 后台 → 前台：项目页携带上下文返回；其它页面回大屏首页 */
const returnTo = computed(() => {
  const projectId = String(route.query.projectId ?? '');
  const pageId = String(route.query.pageId ?? '');
  const tenantId = String(route.query.tenantId ?? 'local-bjgd');
  return projectId
    ? { path: '/', query: { tenantId, projectId, ...(pageId ? { pageId } : {}), innerToken: 'mock-inner-admin' } }
    : { path: '/' };
});
</script>

<template>
  <div class="admin-shell">
    <aside class="ad-side">
      <div class="brand">
        <span class="brand-mark" />
        <div>
          <b>SSAI 管理中台</b>
          <small>工业可视化后台</small>
        </div>
      </div>

      <RouterLink to="/admin" class="side-item home" :class="{ on: route.path === '/admin' }">
        <i class="ico" />总览
      </RouterLink>

      <template v-if="boot">
        <div v-for="g in visibleGroups" :key="g.group" class="side-group">
          <div class="group-title">{{ g.group }}</div>
          <RouterLink v-for="m in g.items" :key="m.key" :to="m.path" class="side-item" :class="{ on: route.path === m.path }">
            <i class="ico" />{{ m.title }}
          </RouterLink>
        </div>
      </template>
      <div v-else-if="error" class="side-err">
        <div>{{ error }}</div>
        <RouterLink to="/" class="side-err-back">← 回到大屏</RouterLink>
      </div>

      <div v-if="projectId && projectPages.length" class="side-group project-group">
        <div class="group-title">项目 · {{ projectName }}</div>
        <RouterLink
          v-for="p in projectPages"
          :key="p.pageId"
          :to="{ path: '/admin/project', query: { projectId, tenantId: route.query.tenantId, tab: 'records', pageId: p.pageId } }"
          class="side-item"
          :class="{ on: route.path === '/admin/project' && route.query.pageId === p.pageId }"
        ><i class="ico" />{{ p.title }}</RouterLink>
        <RouterLink :to="{ path: '/admin/project', query: { projectId, tenantId: route.query.tenantId, tab: 'data' } }" class="side-item" :class="{ on: route.path === '/admin/project' && route.query.tab === 'data' }">
          <i class="ico" />页面与数据源
        </RouterLink>
      </div>

      <div class="side-foot">
        <RouterLink :to="projectId ? { path: '/help', query: { projectId, tenantId: route.query.tenantId } } : '/help'" class="side-item"><i class="ico" />帮助中心</RouterLink>
        <RouterLink :to="returnTo" class="side-item"><i class="ico" />返回大屏</RouterLink>
      </div>
    </aside>

    <main v-if="noAccess" class="ad-main ad-denied">
      <div class="denied-card">
        <b>这个账号进不了管理后台</b>
        <p>{{ error }}</p>
        <p class="denied-hint">值班员 / HSE / 值班长这些站点角色只能在大屏上处置报警，后台归管理员和 HR 专员。</p>
        <RouterLink to="/" class="denied-btn">回到大屏</RouterLink>
      </div>
    </main>

    <main v-else class="ad-main">
      <header class="ad-top">
        <div class="crumb">
          <span>管理后台</span><em>/</em><b>{{ title }}</b>
        </div>
        <div class="top-right">
          <span v-if="counts && !projectId" class="pill warn">未确认 {{ counts.alarm.active }}</span>
          <span v-if="counts && !projectId" class="pill">L1 {{ counts.alarm.l1 }}</span>
          <span class="user">{{ boot?.user.name ?? '—' }} · {{ boot?.user.role ?? '' }}</span>
        </div>
      </header>
      <div class="ad-body">
        <RouterView />
      </div>
    </main>
  </div>
</template>

<style scoped>
.ad-denied { display: flex; align-items: center; justify-content: center; }
.denied-card {
  max-width: 460px; padding: 28px 30px; border-radius: 12px; line-height: 1.9;
  border: 1px solid rgba(255, 143, 156, 0.35); background: rgba(255, 143, 156, 0.06);
}
.denied-card b { color: #ffb3bc; font-size: 15px; }
.denied-card p { margin: 8px 0 0; font-size: 12px; color: #a9bdd6; }
.denied-hint { color: #7f95ae !important; }
.denied-btn {
  display: inline-block; margin-top: 16px; padding: 7px 16px; border-radius: 6px; font-size: 12px;
  color: #04121f; background: linear-gradient(135deg, #48e0ff, #2ea6ff); text-decoration: none; font-weight: 600;
}
.admin-shell {
  display: flex;
  height: 100vh;
  background: radial-gradient(ellipse at 30% 0%, #0d2038 0%, #071120 60%, #050c16 100%);
  color: #cfe3fa;
  font-family: var(--font-family, 'PingFang SC', 'Microsoft YaHei', sans-serif);
}
.ad-side {
  width: 218px; flex: 0 0 218px; display: flex; flex-direction: column; overflow-y: auto;
  border-right: 1px solid rgba(80, 130, 200, 0.22);
  background: linear-gradient(180deg, rgba(10, 24, 44, 0.96), rgba(6, 14, 26, 0.98));
  padding: 14px 10px 10px;
}
.brand { display: flex; align-items: center; gap: 10px; padding: 4px 8px 16px; }
.brand-mark { width: 24px; height: 24px; transform: rotate(45deg); border: 1px solid #39d6f6; box-shadow: 0 0 12px rgba(57, 214, 246, 0.4); }
.brand b { display: block; font-size: 13px; letter-spacing: 1px; }
.brand small { font-size: 10px; color: #7d9dc4; letter-spacing: 1px; }
.side-group { margin-top: 12px; }
.group-title { font-size: 10.5px; color: #6f8fb6; letter-spacing: 1.6px; padding: 6px 10px; }
.side-item {
  display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 10px;
  color: #a9c6e8; font-size: 12.5px; text-decoration: none; border-left: 2px solid transparent;
  transition: background 0.15s, color 0.15s;
}
.side-item:hover { background: rgba(57, 214, 246, 0.06); color: #dff2ff; }
.side-item.on { color: #eaf7ff; background: linear-gradient(90deg, rgba(57, 214, 246, 0.14), transparent); border-left-color: #39d6f6; }
.ico { width: 5px; height: 5px; background: #39d6f6; transform: rotate(45deg); opacity: 0.7; }
.side-item.on .ico { opacity: 1; box-shadow: 0 0 8px #39d6f6; }
.project-group { border-top: 1px solid rgba(80,130,200,0.16); padding-top: 10px; }
.side-foot { margin-top: auto; padding-top: 12px; border-top: 1px solid rgba(80, 130, 200, 0.18); }
.ad-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.ad-top {
  height: 56px; flex: 0 0 56px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 20px; border-bottom: 1px solid rgba(80, 130, 200, 0.2);
  background: linear-gradient(90deg, rgba(12, 30, 54, 0.8), rgba(8, 18, 32, 0.6));
}
.crumb { font-size: 13px; color: #cfe3fa; display: flex; gap: 8px; align-items: center; }
.crumb em { color: #4f6f94; font-style: normal; }
.crumb b { font-weight: 600; letter-spacing: 0.5px; }
.top-right { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: #9dbcdd; }
.pill { padding: 2px 8px; border: 1px solid rgba(80, 130, 200, 0.35); border-radius: 2px; }
.pill.warn { color: #ffc94d; border-color: rgba(255, 176, 32, 0.45); background: rgba(255, 176, 32, 0.08); }
.user { margin-left: 6px; color: #cfe3fa; }
.ad-body { flex: 1; min-height: 0; overflow: auto; padding: 16px 18px 24px; }
.side-err { color: #ff8f9c; font-size: 11px; padding: 10px; line-height: 1.7; }
.side-err-back { display: inline-block; margin-top: 6px; color: #6fe3ff; text-decoration: none; }
.side-err-back:hover { text-decoration: underline; }
</style>
