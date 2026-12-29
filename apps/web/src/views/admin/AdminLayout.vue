<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getBootstrap, noticeApi, type Bootstrap, type NoticeRow } from './admin-api';
import { getProject } from './studio-api';

const boot = ref<Bootstrap | null>(null);
const error = ref('');
/** 站点角色（operator）打后台：整页换成提示，别让 RouterView 一格格吃 403 横幅 */
const noAccess = ref(false);
const route = useRoute();
const router = useRouter();

/* ---------- 站内通知：铃铛 + 抽屉 ---------- */
const bell = reactive({
  open: false,
  loading: false,
  rows: [] as NoticeRow[],
  unread: 0,
  total: 0,
  error: '',
});
let bellTimer: ReturnType<typeof setInterval> | null = null;

async function loadNotices(silent = false) {
  if (noAccess.value) return;
  if (!silent) bell.loading = true;
  try {
    const res = await noticeApi.list(false, 20);
    bell.rows = res.rows;
    bell.unread = res.summary.unread;
    bell.total = res.summary.total;
    bell.error = '';
  } catch (e: any) {
    // 通知拿不到不该把后台整个搞崩：角落里提示一下就够了
    bell.error = e?.message ?? '通知加载失败';
  } finally {
    bell.loading = false;
  }
}

async function toggleBell() {
  bell.open = !bell.open;
  if (bell.open) await loadNotices();
}

/** 点消息：先标已读，再按 link 跳过去（链到哪一页由后端按业务决定） */
async function openNotice(n: NoticeRow) {
  if (!n.readAt) {
    try {
      await noticeApi.read(n.id);
      n.readAt = new Date().toISOString();
      bell.unread = Math.max(0, bell.unread - 1);
    } catch { /* 标已读失败也让他跳，别卡住 */ }
  }
  bell.open = false;
  if (!n.link) return;
  const [path, qs] = n.link.replace(/^#/, '').split('?');
  const query: Record<string, string> = {};
  new URLSearchParams(qs ?? '').forEach((v, k) => { query[k] = v; });
  router.push({ path, query });
}

async function readAllNotices() {
  try {
    await noticeApi.readAll();
    bell.rows.forEach((r) => { r.readAt = r.readAt ?? new Date().toISOString(); });
    bell.unread = 0;
  } catch (e: any) {
    bell.error = e?.message ?? '全部已读失败';
  }
}

function fmtAt(s: string) {
  // 后端存的是 'YYYY-MM-DD HH:mm:ss'（UTC+8 本地），这里只做"今天/HH:mm"的粗显示
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return s;
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = new Date();
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  return sameDay ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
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
  // 有权限就拉一次未读，之后每 60s 轮询：站内信不是实时协议，够用且省连接
  if (!noAccess.value) {
    await loadNotices(true);
    bellTimer = setInterval(() => { void loadNotices(true); }, 60000);
  }
  if (projectId.value) {
    try {
      const p = await getProject(projectId.value, String(route.query.tenantId ?? 'local-bjgd'));
      projectName.value = p.name;
      projectPages.value = p.pages.map((x) => ({ pageId: x.pageId, title: x.title, menuKey: x.menuKey }));
    } catch { /* 项目上下文失效时保持平台菜单 */ }
  }
});

onBeforeUnmount(() => { if (bellTimer) clearInterval(bellTimer); });

const lab = computed(() => route.path.startsWith('/admin/lims/'));

/* ---------- 多页签：LIMS 后台按经典工作台习惯，开过的页面留在页签条上 ---------- */
type LimsTab = { path: string; title: string };
const TABS_KEY = 'lims_tabs';
const tabs = ref<LimsTab[]>([]);
const tabPath = computed(() => route.path);

function loadTabs() {
  try {
    const raw = sessionStorage.getItem(TABS_KEY);
    const arr = raw ? (JSON.parse(raw) as LimsTab[]) : [];
    tabs.value = Array.isArray(arr) ? arr.filter((t) => t && typeof t.path === 'string' && t.path.startsWith('/admin/lims/')) : [];
  } catch { tabs.value = []; }
}
function saveTabs() {
  try { sessionStorage.setItem(TABS_KEY, JSON.stringify(tabs.value)); } catch { /* 隐私模式下失败也不影响用 */ }
}
function menuTitle(path: string) {
  for (const g of boot.value?.menuTree ?? []) {
    const hit = g.items.find((m) => m.path === path);
    if (hit) return hit.title;
  }
  return (route.meta?.title as string) ?? '页面';
}
function pushTab(path: string) {
  if (!path.startsWith('/admin/lims/')) return;
  if (path.endsWith('/print')) return;
  if (tabs.value.some((t) => t.path === path)) return;
  tabs.value = [...tabs.value, { path, title: boot.value ? menuTitle(path) : ((route.meta?.title as string) ?? '页面') }];
  saveTabs();
}
function closeTab(path: string) {
  const idx = tabs.value.findIndex((t) => t.path === path);
  if (idx < 0) return;
  const next = tabs.value.filter((t) => t.path !== path);
  tabs.value = next;
  saveTabs();
  if (path === tabPath.value) {
    const fallback = next[idx - 1] ?? next[idx] ?? next[next.length - 1];
    void router.push(fallback ? fallback.path : '/admin/lims/dashboard');
  }
}
function reloadTabs() {
  // 菜单加载完后把占位标题换成菜单标题，避免刷新后页签显示 route.meta 的旧名
  if (!boot.value) return;
  let changed = false;
  tabs.value = tabs.value.map((t) => {
    const title = menuTitle(t.path);
    if (title !== t.title) changed = true;
    return { ...t, title };
  });
  if (changed) saveTabs();
}

watch(
  () => route.path,
  (p) => { if (p.startsWith('/admin/lims/')) pushTab(p); },
);
watch(boot, () => reloadTabs());

// 页面栈恢复：必须在 tabs/loadTabs 定义之后执行，否则命中 TDZ 直接白屏
loadTabs();
if (route.path.startsWith('/admin/lims/')) pushTab(route.path);
async function exitLab() {
  const res = await fetch('/api/auth/logout', { method: 'POST' });
  if (res.ok) location.replace(location.pathname + '#/lims/login');
}
const visibleGroups = computed(() => {
  const groups = boot.value?.menuTree ?? [];
  // LIMS 后台：一级分组按业务流转顺序排列；三级能力（页签/抽屉）不进左侧。
  // 顺序在服务端 menus 数组里定义，这里只决定"显示哪些组"。
  if (lab.value) {
    const order = ['总览', '委托管理', '采样管理', '样品管理', '检测管理', '报告管理', '资源管理', '系统设置'];
    return groups.filter(g => order.includes(g.group)).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group));
  }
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
  <div class="admin-shell" :class="{ laboratory: lab }">
    <aside class="ad-side">
      <div class="brand">
        <span class="brand-mark" />
        <div>
          <b>{{ lab ? '屏智 LIMS' : 'SSAI 管理中台' }}</b>
          <small>{{ lab ? '实验室信息管理系统' : '工业可视化后台' }}</small>
        </div>
      </div>

      <RouterLink v-if="!lab || boot?.user.role === 'admin'" to="/admin" class="side-item home" :class="{ on: route.path === '/admin' }">
        <i class="ico" />总览
      </RouterLink>

      <template v-if="boot && lab && boot.limsCatalog?.length">
        <RouterLink to="/admin/lims/catalog" class="side-item catalog-entry" :class="{ on: route.path === '/admin/lims/catalog' }"><i class="ico" />产品目录与闭环</RouterLink>
        <details v-for="g in boot.limsCatalog" :key="g.key" class="side-group catalog-side-group" :open="g.children.some(m => m.key === route.query.item) || undefined">
          <summary class="group-title catalog-summary">{{ g.title }}</summary>
          <RouterLink v-for="m in g.children" :key="m.key" :to="{ path: '/admin/lims/catalog', query: { item: m.key } }" class="side-item catalog-side-item" :class="{ on: route.path === '/admin/lims/catalog' && route.query.item === m.key }"><i class="ico" /><span>{{ m.title }}</span><em :class="['catalog-status', m.status]">{{ m.status === 'ready' ? '已用' : m.status === 'partial' ? '部分' : '规划' }}</em></RouterLink>
        </details>
        <div class="group-title">已授权业务入口</div>
      </template>
      <template v-else-if="boot">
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
        <RouterLink v-if="!lab" :to="projectId ? { path: '/help', query: { projectId, tenantId: route.query.tenantId } } : '/help'" class="side-item"><i class="ico" />帮助中心</RouterLink>
        <RouterLink v-if="lab" to="/lims/board" class="side-item">运营大屏 ↗</RouterLink>
        <RouterLink v-else :to="returnTo" class="side-item"><i class="ico" />返回大屏</RouterLink>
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
          <!-- 站内通知：待办、审批结果都从这里进；没权限的账号（operator）根本看不到后台，也不会请求 -->
          <div v-if="!noAccess" class="bell-wrap">
            <button class="bell" :class="{ on: bell.open }" :title="`未读 ${bell.unread} 条`" @click="toggleBell">
              <span class="bell-ico" />
              <i v-if="bell.unread" class="bell-dot">{{ bell.unread > 99 ? '99+' : bell.unread }}</i>
            </button>
            <div v-if="bell.open" class="bell-mask" @click="bell.open = false" />
            <div v-if="bell.open" class="bell-panel">
              <div class="bell-h">
                <b>通知</b>
                <span class="bell-sub">{{ bell.unread }} 未读 / 共 {{ bell.total }}</span>
                <button class="bell-all" :disabled="!bell.unread" @click="readAllNotices">全部已读</button>
              </div>
              <div v-if="bell.error" class="bell-err">{{ bell.error }}</div>
              <div v-if="bell.loading" class="bell-empty">加载中…</div>
              <div v-else-if="!bell.rows.length" class="bell-empty">暂时没有通知</div>
              <button
                v-for="n in bell.rows"
                :key="n.id"
                class="bell-item"
                :class="{ unread: !n.readAt }"
                @click="openNotice(n)"
              >
                <i class="dot" />
                <div class="bell-txt">
                  <b>{{ n.title }}</b>
                  <p>{{ n.body }}</p>
                </div>
                <span class="bell-time">{{ fmtAt(n.createdAt) }}</span>
              </button>
            </div>
          </div>
          <span v-if="counts && !projectId && !lab" class="pill warn">未确认 {{ counts.alarm.active }}</span>
          <span v-if="counts && !projectId && !lab" class="pill">L1 {{ counts.alarm.l1 }}</span>
          <button v-if="lab" class="pill" style="cursor:pointer" @click="exitLab">退出登录</button><span class="user">{{ boot?.user.name ?? '—' }} · {{ boot?.user.role ?? '' }}</span>
        </div>
      </header>
      <div v-if="lab && tabs.length" class="ad-tabs">
        <button
          v-for="t in tabs"
          :key="t.path"
          class="ad-tab"
          :class="{ on: tabPath === t.path }"
          :title="t.title"
          @click="router.push(t.path)"
        >
          <span>{{ t.title }}</span>
          <i class="ad-tab-x" title="关闭" @click.stop="closeTab(t.path)">×</i>
        </button>
        <RouterLink to="/admin/lims/dashboard" class="ad-tabs-home" title="回到工作台">⌂</RouterLink>
      </div>
      <div class="ad-body" :class="{ 'has-tabs': lab && tabs.length }">
        <RouterView />
      </div>
    </main>
  </div>
</template>

<style scoped>
.laboratory .ad-main {background:#f2f6fa;color:#163854}.laboratory .ad-top{background:white;border-bottom:1px solid #d7e4ee}.laboratory .ad-top :is(.crumb,.user,.pill,.bell){color:#174368}.laboratory .brand b{font-size:17px}.laboratory .side-item{height:42px;font-size:14px}.laboratory .ad-body{padding:24px}.laboratory .ad-body.has-tabs{padding-top:16px}
.laboratory .ad-tabs{display:flex;align-items:center;gap:6px;padding:8px 18px 0;background:#fff;border-bottom:1px solid #d7e4ee;overflow-x:auto}
.laboratory .ad-tab{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;border:1px solid #d7e4ee;border-bottom:none;border-radius:8px 8px 0 0;background:#f4f8fb;color:#3b5773;font-size:13px;cursor:pointer;white-space:nowrap}
.laboratory .ad-tab.on{background:#fff;color:#0b5cad;font-weight:600;box-shadow:0 -2px 0 #2563eb inset}
.laboratory .ad-tab .ad-tab-x{font-style:normal;color:#93a9bd;font-size:14px;line-height:1;padding:1px 3px;border-radius:4px}
.laboratory .ad-tab .ad-tab-x:hover{background:#e2edf7;color:#b4483a}
.laboratory .ad-tabs-home{margin-left:auto;color:#7c93a8;font-size:15px;padding:0 4px 4px}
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
.catalog-entry { margin-bottom: 8px; border: 1px solid rgba(57, 214, 246, 0.26); background: rgba(57, 214, 246, 0.08); }
.catalog-side-group { margin-top: 4px; }
.catalog-summary { cursor: pointer; font-weight: 600; }
.catalog-side-item { min-height: 27px; padding: 5px 10px; font-size: 11px; gap: 7px; }
.catalog-side-item span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.catalog-status { margin-left: auto; padding: 1px 4px; border-radius: 4px; font-size: 9px; font-style: normal; color: #92a9c1; background: rgba(255,255,255,.06); }
.catalog-status.ready { color: #76e2b0; }
.catalog-status.partial { color: #ffd27a; }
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

/* 通知铃铛：位置固定在顶栏右侧，面板向下展开，不挤布局 */
.bell-wrap { position: relative; display: flex; align-items: center; }
.bell {
  position: relative; width: 26px; height: 22px; display: grid; place-items: center;
  border: 1px solid rgba(80, 130, 200, 0.35); border-radius: 3px; background: rgba(18, 42, 72, 0.5);
  cursor: pointer; color: #9dbcdd;
}
.bell:hover, .bell.on { border-color: rgba(111, 227, 255, 0.6); color: #6fe3ff; background: rgba(111, 227, 255, 0.1); }
.bell-ico {
  width: 11px; height: 12px; border: 1.4px solid currentColor; border-bottom: 0;
  border-radius: 6px 6px 2px 2px; position: relative;
}
.bell-ico::after {
  content: ''; position: absolute; left: 50%; bottom: -4px; width: 4px; height: 2px;
  border-radius: 0 0 3px 3px; background: currentColor; transform: translateX(-50%);
}
.bell-dot {
  position: absolute; top: -5px; right: -6px; min-width: 14px; height: 14px; padding: 0 3px;
  border-radius: 7px; background: #ff6b6b; color: #fff; font-size: 9px; font-style: normal;
  line-height: 14px; text-align: center; font-weight: 700;
}
.bell-mask { position: fixed; inset: 0; z-index: 40; }
.bell-panel {
  position: absolute; top: 30px; right: 0; width: 340px; max-height: 420px; overflow: auto; z-index: 41;
  background: #0b1a2c; border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 6px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55); padding: 4px 0;
}
.bell-h {
  display: flex; align-items: center; gap: 8px; padding: 8px 12px 8px; font-size: 12px;
  border-bottom: 1px solid rgba(80, 130, 200, 0.22);
}
.bell-h b { color: #e6f2ff; }
.bell-sub { color: #7f95ae; font-size: 10.5px; }
.bell-all {
  margin-left: auto; background: none; border: 0; color: #6fe3ff; font-size: 10.5px; cursor: pointer;
}
.bell-all:disabled { color: #4d637a; cursor: default; }
.bell-empty, .bell-err { padding: 14px 12px; font-size: 11px; color: #7f95ae; }
.bell-err { color: #ff8f9c; }
.bell-item {
  width: 100%; display: flex; gap: 8px; align-items: flex-start; text-align: left;
  padding: 9px 12px; background: none; border: 0; border-bottom: 1px solid rgba(80, 130, 200, 0.12);
  cursor: pointer; color: #c7dcf2;
}
.bell-item:hover { background: rgba(111, 227, 255, 0.07); }
.bell-item .dot { width: 5px; height: 5px; margin-top: 5px; border-radius: 50%; background: #3d5873; flex: none; }
.bell-item.unread .dot { background: #ff6b6b; }
.bell-txt { flex: 1; min-width: 0; }
.bell-txt b { display: block; font-size: 11.5px; color: #dbe9f8; font-weight: 600; }
.bell-item.unread .bell-txt b { color: #fff; }
.bell-txt p {
  margin: 3px 0 0; font-size: 10.5px; line-height: 1.55; color: #8fa9c4;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.bell-time { flex: none; font-size: 10px; color: #5f748c; }
.ad-body { flex: 1; min-height: 0; overflow: auto; padding: 16px 18px 24px; }
.side-err { color: #ff8f9c; font-size: 11px; padding: 10px; line-height: 1.7; }
.side-err-back { display: inline-block; margin-top: 6px; color: #6fe3ff; text-decoration: none; }
.side-err-back:hover { text-decoration: underline; }
</style>
