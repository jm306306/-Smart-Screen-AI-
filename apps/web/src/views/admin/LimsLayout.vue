<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getBootstrap, leaveLab, noticeApi, type Bootstrap, type NoticeRow } from './admin-api';

/**
 * 屏智 LIMS 独立后台壳。
 * 与 SSAI 中台（AdminLayout）是两个产品：各自品牌、各自菜单、各自登录页，只共用一个服务与账号体系。
 * 菜单只来自服务端 product=lims 的 bootstrap（LIMS 域 + 系统管理），壳层不再按路径做 if/else 切换。
 */
const boot = ref<Bootstrap | null>(null);
const error = ref('');
const route = useRoute();
const router = useRouter();

/* ---------- 站内通知：铃铛 + 抽屉（审批结果、待办从这里进） ---------- */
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
  if (!silent) bell.loading = true;
  try {
    const res = await noticeApi.list(false, 20);
    bell.rows = res.rows;
    bell.unread = res.summary.unread;
    bell.total = res.summary.total;
    bell.error = '';
  } catch (e: any) {
    bell.error = e?.message ?? '通知加载失败';
  } finally {
    bell.loading = false;
  }
}
async function toggleBell() {
  bell.open = !bell.open;
  if (bell.open) await loadNotices();
}
async function openNotice(n: NoticeRow) {
  if (!n.readAt) {
    try {
      await noticeApi.read(n.id);
      n.readAt = new Date().toISOString();
      bell.unread = Math.max(0, bell.unread - 1);
    } catch { /* 标已读失败也让他跳 */ }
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
  if (!s) return '';
  const d = new Date(s.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return s;
  const pad = (n: number) => String(n).padStart(2, '0');
  const today = new Date();
  const sameDay = d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate();
  return sameDay ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

let mounted = false;
let pending = false;
const accessKey = computed(() => JSON.stringify([boot.value?.user.id, boot.value?.user.role, boot.value?.user.perms]));
const folded = ref<string[]>([]);
const side = ref<HTMLElement>();
const key = (name: string) => 'lims_' + name + ':' + boot.value?.user.id;

function toggleGroup(name: string) {
  folded.value = folded.value.includes(name) ? folded.value.filter(n => n !== name) : [...folded.value, name];
  try { localStorage.setItem(key('folded'), JSON.stringify(folded.value)); } catch { /* private browsing */ }
}
function allowed(path: string) {
  if (!boot.value) return false;
  if (path === '/admin/lims/catalog') return true;
  const menuPath = /^\/admin\/lims\/entrusts\/[^/]+\/print$/.test(path) ? '/admin/lims/entrusts' : path;
  return groups.value.some(g => g.items.some(item => item.path === menuPath));
}
function selectPath(path: string, reveal = true) {
  if (!allowed(path)) return;
  const group = groups.value.find(g => g.items.some(m => m.path === path));
  if (reveal && group && folded.value.includes(group.group)) toggleGroup(group.group);
  pushTab(path);
  void nextTick(() => {
    side.value?.querySelector('.side-item.on')?.scrollIntoView({ block: 'nearest' });
    document.querySelector('.ad-tabs .ad-tab.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  });
}
async function syncAccess() {
  if (pending || !mounted) return;
  pending = true;
  try {
    const data = await getBootstrap(true, 'lims');
    if (!mounted) return;
    const switched = boot.value?.user.id !== data.user.id;
    boot.value = data;
    error.value = '';
    if (switched) {
      bell.rows = [];
      bell.unread = 0;
      bell.open = false;
      loadTabs();
      folded.value = [];
      try {
        const names = JSON.parse(localStorage.getItem(key('folded')) || '[]');
        if (Array.isArray(names)) folded.value = names.filter(n => typeof n === 'string');
      } catch { /* ignore invalid preferences */ }
    }
    tabs.value = tabs.value.filter(t => allowed(t.path));
    reloadTabs();
    saveTabs();
    selectPath(route.path, false);
  } catch (e: any) {
    error.value = e?.message ?? '加载失败';
    if (error.value.includes('没有后台访问权限')) { boot.value = null; tabs.value = []; }
  } finally { pending = false; }
}
onMounted(() => {
  mounted = true;
  window.addEventListener('lims-permissions', syncAccess);
  window.addEventListener('focus', syncAccess);
  void syncAccess().then(() => { if (mounted && boot.value) void loadNotices(true); });
  bellTimer = setInterval(() => { void syncAccess(); if (boot.value) void loadNotices(true); }, 60000);
});
onBeforeUnmount(() => {
  mounted = false;
  if (bellTimer) clearInterval(bellTimer);
  window.removeEventListener('lims-permissions', syncAccess);
  window.removeEventListener('focus', syncAccess);
});

/* ---------- 多页签：开过的页面留在页签条上，一线按单据来回切 ---------- */
type LimsTab = { path: string; title: string };
const tabs = ref<LimsTab[]>([]);
const tabPath = computed(() => route.path);

function loadTabs() {
  try {
    const raw = sessionStorage.getItem(key('tabs'));
    const arr = raw ? (JSON.parse(raw) as LimsTab[]) : [];
    tabs.value = Array.isArray(arr) ? arr.filter((t) => t && typeof t.path === 'string' && t.path.startsWith('/admin/lims/')) : [];
  } catch { tabs.value = []; }
}
function saveTabs() {
  try { sessionStorage.setItem(key('tabs'), JSON.stringify(tabs.value)); } catch { /* 隐私模式 */ }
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
  if (path.endsWith('/print') || path.endsWith('/catalog')) return;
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
  if (!boot.value) return;
  let changed = false;
  tabs.value = tabs.value.map((t) => {
    const title = menuTitle(t.path);
    if (title !== t.title) changed = true;
    return { ...t, title };
  });
  if (changed) saveTabs();
}
watch(() => route.path, path => {
  selectPath(path);
  void syncAccess().then(() => selectPath(route.path));
});

async function exitLab() {
  try {
    const res = await fetch('/api/auth/logout', { method: 'POST' });
    if (!res.ok && res.status !== 401) throw new Error();
    try { sessionStorage.removeItem(key('tabs')); } catch { /* private browsing */ }
    leaveLab();
  } catch { error.value = '退出失败，请检查网络后重试'; }
}

function reload() { location.reload(); }
const groups = computed(() => boot.value?.menuTree ?? []);
const title = computed(() => (route.meta?.title as string) ?? '工作台');
/** 能否回到 SSAI 中台：只有平台管理员才有中台权限，实验室账号看不到这个入口 */
const canOpenPlatform = computed(() => boot.value?.user.role === 'admin');
</script>

<template>
  <div class="lims-shell">
    <aside ref="side" class="ad-side">
      <div class="brand">
        <span class="brand-mark" />
        <div>
          <b>屏智 LIMS</b>
          <small>实验室信息管理系统</small>
        </div>
      </div>

      <RouterLink to="/admin/lims/dashboard" class="side-item home" :class="{ on: route.path === '/admin/lims/dashboard' }">
        <i class="ico" />工作台
      </RouterLink>

      <template v-if="boot">
        <div v-for="g in groups.filter(g => g.group !== '总览')" :key="g.group" class="side-group">
          <button type="button" class="group-title" :aria-expanded="!folded.includes(g.group)" @click="toggleGroup(g.group)">
            {{ g.group }}<span aria-hidden="true">⌄</span>
          </button>
          <RouterLink v-for="m in g.items" v-show="!folded.includes(g.group)" :key="m.key" :to="m.path" class="side-item" :class="{ on: route.path === m.path }">
            <i class="ico" />{{ m.title }}
          </RouterLink>
        </div>
      </template>
      <div v-else-if="error" class="side-err">
        <div>{{ error }}</div>
        <a href="javascript:void(0)" class="side-err-back" @click="reload">重新加载</a>
      </div>

      <div class="side-foot">
        <RouterLink to="/admin/lims/catalog" class="side-item" :class="{ on: route.path === '/admin/lims/catalog' }"><i class="ico" />产品目录与闭环</RouterLink>
        <RouterLink to="/lims/board" class="side-item">运营大屏 ↗</RouterLink>
        <RouterLink v-if="canOpenPlatform" to="/admin" class="side-item">SSAI 中台 ↗</RouterLink>
      </div>
    </aside>

    <main class="ad-main">
      <header class="ad-top">
        <div class="crumb">
          <span>LIMS</span><em>/</em><b>{{ title }}</b>
        </div>
        <div class="top-right">
          <div class="bell-wrap">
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
          <button class="pill pill-btn" @click="exitLab">退出登录</button>
          <span class="user">{{ boot?.user.name ?? '—' }} · {{ boot?.user.role ?? '' }}</span>
        </div>
      </header>
      <div v-if="tabs.length" class="ad-tabs">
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
      <div class="ad-body" :class="{ 'has-tabs': tabs.length }">
        <p v-if="error" role="alert">{{ error }}</p>
        <RouterView v-if="allowed(route.path)" :key="accessKey + route.path" />
        <p v-else-if="boot" role="alert">当前账号无权访问此页面，请从左侧选择已授权的菜单。</p>
      </div>
    </main>
  </div>
</template>

<style scoped>
/* LIMS 壳统一浅色工作区：白顶栏、浅灰底、深色侧栏；页面内的弹窗/表单也按这套浅色走 */
.lims-shell {
  display: flex; height: 100vh;
  background: #f2f6fa; color: #163854;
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
.brand b { display: block; font-size: 17px; color: #eaf7ff; letter-spacing: 1px; }
.brand small { font-size: 10px; color: #7d9dc4; letter-spacing: 1px; }
.side-group { margin-top: 12px; }
.group-title { display: flex; justify-content: space-between; align-items: center; width: 100%; background: transparent; border: 0; cursor: pointer; }
.group-title:hover, .group-title:focus-visible { color: #39d6f6; }
.group-title[aria-expanded="false"] span { transform: rotate(-90deg); }
.group-title { font-size: 16px; font-weight: 600; line-height: 24px; color: #d5e8ff; padding: 6px 10px; }
.side-item {
  display: flex; align-items: center; gap: 8px; min-height: 42px; padding: 0 10px;
  color: #a9c6e8; font-size: 14px; text-decoration: none; border-left: 2px solid transparent;
  transition: background 0.15s, color 0.15s;
}
.side-item.home { font-size: 16px; font-weight: 600; }
.side-group .side-item { padding: 4px 8px 4px 18px; line-height: 20px; overflow-wrap: anywhere; box-sizing: border-box; }
.side-item .ico { flex-shrink: 0; }
.side-item:hover { background: rgba(57, 214, 246, 0.06); color: #dff2ff; }
.side-item.on { color: #eaf7ff; background: linear-gradient(90deg, rgba(57, 214, 246, 0.14), transparent); border-left-color: #39d6f6; }
.ico { width: 5px; height: 5px; background: #39d6f6; transform: rotate(45deg); opacity: 0.7; }
.side-item.on .ico { opacity: 1; box-shadow: 0 0 8px #39d6f6; }
.side-foot { margin-top: auto; padding-top: 12px; border-top: 1px solid rgba(80, 130, 200, 0.18); }
.side-err { color: #ff8f9c; font-size: 11px; padding: 10px; line-height: 1.7; }
.side-err-back { display: inline-block; margin-top: 6px; color: #6fe3ff; text-decoration: none; }
.ad-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.ad-top {
  height: 56px; flex: 0 0 56px; display: flex; align-items: center; justify-content: space-between;
  padding: 0 20px; border-bottom: 1px solid #d7e4ee; background: #fff;
}
.crumb { font-size: 13px; color: #174368; display: flex; gap: 8px; align-items: center; }
.crumb em { color: #8ea6bb; font-style: normal; }
.crumb b { font-weight: 600; letter-spacing: 0.5px; }
.top-right { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: #3b5773; }
.pill { padding: 2px 8px; border: 1px solid #c9d8e6; border-radius: 2px; }
.pill-btn { cursor: pointer; background: #fff; color: #174368; }
.pill-btn:hover { border-color: #2563eb; color: #0b5cad; }
.user { margin-left: 6px; color: #174368; }
.bell-wrap { position: relative; display: flex; align-items: center; }
.bell {
  position: relative; width: 26px; height: 22px; display: grid; place-items: center;
  border: 1px solid #c9d8e6; border-radius: 3px; background: #fff; cursor: pointer; color: #3b5773;
}
.bell:hover, .bell.on { border-color: #2563eb; color: #0b5cad; background: #eef5fc; }
.bell-ico { width: 11px; height: 12px; border: 1.4px solid currentColor; border-bottom: 0; border-radius: 6px 6px 2px 2px; position: relative; }
.bell-ico::after { content: ''; position: absolute; left: 50%; bottom: -4px; width: 4px; height: 2px; border-radius: 0 0 3px 3px; background: currentColor; transform: translateX(-50%); }
.bell-dot {
  position: absolute; top: -5px; right: -6px; min-width: 14px; height: 14px; padding: 0 3px;
  border-radius: 7px; background: #ff6b6b; color: #fff; font-size: 9px; font-style: normal; line-height: 14px; text-align: center; font-weight: 700;
}
.bell-mask { position: fixed; inset: 0; z-index: 40; }
.bell-panel {
  position: absolute; top: 30px; right: 0; width: 340px; max-height: 420px; overflow: auto; z-index: 41;
  background: #fff; border: 1px solid #d7e4ee; border-radius: 6px; box-shadow: 0 12px 32px rgba(16, 40, 70, 0.18); padding: 4px 0;
}
.bell-h { display: flex; align-items: center; gap: 8px; padding: 8px 12px 8px; font-size: 12px; border-bottom: 1px solid #e6eef5; }
.bell-h b { color: #163854; }
.bell-sub { color: #7c93a8; font-size: 10.5px; }
.bell-all { margin-left: auto; background: none; border: 0; color: #0b5cad; font-size: 10.5px; cursor: pointer; }
.bell-all:disabled { color: #a9bccd; cursor: default; }
.bell-empty, .bell-err { padding: 14px 12px; font-size: 11px; color: #7c93a8; }
.bell-err { color: #b4483a; }
.bell-item {
  width: 100%; display: flex; gap: 8px; align-items: flex-start; text-align: left;
  padding: 9px 12px; background: none; border: 0; border-bottom: 1px solid #eef3f8; cursor: pointer; color: #3b5773;
}
.bell-item:hover { background: #f4f8fb; }
.bell-item .dot { width: 5px; height: 5px; margin-top: 5px; border-radius: 50%; background: #c9d8e6; flex: none; }
.bell-item.unread .dot { background: #ff6b6b; }
.bell-txt { flex: 1; min-width: 0; }
.bell-txt b { display: block; font-size: 11.5px; color: #163854; font-weight: 600; }
.bell-txt p { margin: 3px 0 0; font-size: 10.5px; line-height: 1.55; color: #6b8399; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.bell-time { flex: none; font-size: 10px; color: #93a9bd; }
.ad-tabs { display: flex; align-items: center; gap: 6px; padding: 8px 18px 0; background: #fff; border-bottom: 1px solid #d7e4ee; overflow-x: auto; }
.ad-tab {
  display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 10px; border: 1px solid #d7e4ee; border-bottom: none;
  border-radius: 8px 8px 0 0; background: #f4f8fb; color: #3b5773; font-size: 13px; cursor: pointer; white-space: nowrap;
}
.ad-tab.on { background: #fff; color: #0b5cad; font-weight: 600; box-shadow: 0 -2px 0 #2563eb inset; }
.ad-tab .ad-tab-x { font-style: normal; color: #93a9bd; font-size: 14px; line-height: 1; padding: 1px 3px; border-radius: 4px; }
.ad-tab .ad-tab-x:hover { background: #e2edf7; color: #b4483a; }
.ad-tabs-home { margin-left: auto; color: #7c93a8; font-size: 15px; padding: 0 4px 4px; }
.ad-body { flex: 1; min-height: 0; overflow: auto; padding: 24px; }
.ad-body.has-tabs { padding-top: 16px; }
</style>
