<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getBootstrap, leaveLab, inboxApi, type Bootstrap, type LabReminder } from './admin-api';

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
  rows: [] as LabReminder[],
  unread: 0,
  total: 0,
  error: '',
});
let bellTimer: ReturnType<typeof setInterval> | null = null;

const filters = { all:'全部', equipment:'设备到期', stock:'库存预警', alarm:'环境整改', certificate:'人员资质', batch:'批次效期', delivery:'报告交付', retention:'样品留样', retest:'超标复检', qc:'质控异常', curve:'曲线审核', report:'报告签批' };
const filter = ref<keyof typeof filters>('all');
const unreadOnly = ref(false);
const page = ref(1);
const items = computed(() => bell.rows.filter(n =>
  (filter.value === 'all' || n.kind === filter.value) && (!unreadOnly.value || !n.readAt)));
const pages = computed(() => Math.max(1, Math.ceil(items.value.length/5)));
const visibleItems = computed(() => items.value.slice((page.value-1)*5, page.value*5));
watch([filter,unreadOnly], () => { page.value = 1; });
watch(pages, n => { page.value = Math.min(page.value,n); });
const focusVersion = ref(0);
let sequence = 0;
async function loadNotices(silent = false) {
  if (!boot.value) return;
  const current = ++sequence;
  if (!silent) bell.loading = true;
  try {
    const res = await inboxApi.list();
    if (current !== sequence || !mounted) return;
    bell.rows = res.rows;
    bell.unread = res.summary.unread;
    bell.total = res.summary.total;
    bell.error = '';
  } catch (e: any) {
    if (current === sequence) bell.error = e?.message ?? '通知加载失败';
  } finally {
    if (current === sequence) bell.loading = false;
  }
}
function refreshInbox() { void loadNotices(true); }
async function toggleBell() {
  bell.open = !bell.open;
  if (bell.open) await loadNotices();
}
async function markRead(rows: LabReminder[]) {
  const ids = rows.filter(n => !n.readAt).map(n=>n.id);
  if (!ids.length) return;
  const userId = boot.value?.user.id;
  try {
    for (let i=0;i<ids.length;i+=200) await inboxApi.read(ids.slice(i,i+200));
    if (userId === boot.value?.user.id) await loadNotices(true);
  } catch (e: any) { bell.error = e?.message ?? '标记已读失败'; }
}
async function openNotice(n: LabReminder) {
  const owner = boot.value?.user.id;
  bell.open = false;
  await markRead([n]);
  const [path, qs] = n.link.split('?');
  if (owner !== boot.value?.user.id || !allowed(path)) return;
  if (route.path === path && route.query.focus === n.refId) focusVersion.value++;
  else await router.push({path, query:{focus:new URLSearchParams(qs).get('focus')}});
}
function readAllNotices() { return markRead(bell.rows); }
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
    const previousKey = accessKey.value;
    boot.value = data;
    error.value = '';
    if (previousKey !== accessKey.value) {
      sequence++;
      bell.loading = false;
      bell.total = 0;
      bell.rows = [];
      filter.value = 'all';
      unreadOnly.value = false;
      page.value = 1;
      bell.unread = 0;
      bell.open = false;
      if (switched) loadTabs();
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
    refreshInbox();
  } catch (e: any) {
    error.value = e?.message ?? '加载失败';
    if (error.value.includes('没有后台访问权限')) { sequence++; boot.value = null; tabs.value = []; bell.rows = []; bell.unread = 0; bell.total = 0; bell.open = false; }
  } finally { pending = false; }
}
onMounted(() => {
  mounted = true;
  window.addEventListener('lims-permissions', syncAccess);
  window.addEventListener('focus', syncAccess);
  window.addEventListener('lims-inbox-refresh', refreshInbox);
  void syncAccess();
  bellTimer = setInterval(() => { void syncAccess(); }, 60000);
});
onBeforeUnmount(() => {
  mounted = false;
  window.removeEventListener('lims-inbox-refresh', refreshInbox);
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
/** 能否回到 SSAI 中台：只有平台管理员才有中台权限，实验室账号看不到这个入口；
 *  LIMS 独立产品包（VITE_PRODUCT=lims）没有中台路由，这个入口整体不出现 */
const limsStandalone = import.meta.env.VITE_PRODUCT === 'lims';
const canOpenPlatform = computed(() => !limsStandalone && boot.value?.user.role === 'admin');
</script>

<template>
  <div class="lims-shell">
    <aside ref="side" class="ad-side">
      <div class="brand">
        <img class="brand-logo" src="/lims/mark.png" alt="屏智 LIMS" />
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
                <b>实验室待办</b>
                <span class="bell-sub">{{ bell.unread }} 未读 / 共 {{ bell.total }}</span>
                <button class="bell-all" :disabled="!bell.unread" @click="readAllNotices">全部已读</button>
              </div>
              <div v-if="bell.error" class="bell-err">{{ bell.error }}</div>
              <div v-if="bell.loading" class="bell-empty">加载中…</div>
              <div v-else-if="!bell.rows.length" class="bell-empty">暂时没有通知</div>
              <button
                v-for="n in bell.rows.slice(0,20)"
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
              <RouterLink class="inbox-all" to="/admin/lims/dashboard" @click="bell.open = false; filter = 'all'; unreadOnly = false; page = 1">工作台查看全部待办 →</RouterLink>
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
        <section v-if="route.path === '/admin/lims/dashboard' && allowed(route.path)" class="inbox">
          <header>
            <b>我的待办 · {{ bell.total }}</b>
            <span>{{ bell.unread }} 条未读</span>
            <label><input type="checkbox" v-model="unreadOnly"> 只看未读</label>
            <button :disabled="!bell.unread" @click="readAllNotices">全部已读</button>
            <button :disabled="bell.loading" @click="loadNotices()">刷新</button>
          </header>
          <nav aria-label="待办分类">
            <button v-for="(label,key) in filters" :key="key" :aria-pressed="filter === key" @click="filter = key">
              {{ label }} {{ bell.rows.filter(n => (key === 'all' || key === n.kind) && (!unreadOnly || !n.readAt)).length }}
            </button>
          </nav>
          <p role="alert" v-if="bell.error">{{ bell.error }}</p>
          <p v-else-if="bell.loading">正在同步待办…</p>
          <p v-else-if="!items.length">{{ unreadOnly ? '没有未读提醒' : '当前分类暂无待办' }}</p>
          <button v-for="n in visibleItems" :key="n.id" class="todo" @click="openNotice(n)">
            <i :class="{fresh: !n.readAt}" :title="n.readAt ? '已读' : '未读'"></i>
            <strong :class="{urgent:n.urgent}">{{ n.title }}</strong>
            <span>{{ n.body }}</span><time>{{ fmtAt(n.createdAt) }}</time><b>查看 →</b>
          </button>
          <footer>
            <span>已读事项处理完成后自动移除</span>
            <template v-if="pages > 1">
              <button :disabled="page <= 1" @click="page--">上一页</button>{{ page }} / {{ pages }}
              <button :disabled="page >= pages" @click="page++">下一页</button>
            </template>
          </footer>
        </section>
        <RouterView v-if="allowed(route.path)" :key="accessKey + route.path + (route.query.focus || '') + focusVersion" />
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
.brand-logo { width: 38px; height: 38px; object-fit: contain; filter: drop-shadow(0 2px 6px rgba(0,0,0,.35)); }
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
.inbox { background:#fff; padding:16px 20px 10px; margin-bottom:18px; border:1px solid #dce5ef; border-radius:12px; color:#163854; font-size:13px; }
.inbox header,.inbox nav,.inbox footer,.todo { display:flex; align-items:center; gap:12px; flex-wrap:wrap; }
.inbox header b { font-size:17px; }
.inbox header label,.inbox footer span { margin-right:auto; }
.inbox button,.inbox-all { border:0; color:#1d4ed8; background:none; cursor:pointer; font-size:13px; padding:6px 8px; border-radius:6px; }
.inbox button:disabled { color:#94a3b8; cursor:default; }
.inbox nav { gap:6px; margin:12px 0; }
.inbox nav button { color:#475569; background:#f1f5f9; }
.inbox nav button[aria-pressed=true] { color:white; background:#1d4ed8; }
.inbox .todo { text-align:left; width:100%; padding:11px 4px; border-top:1px solid #edf2f7; border-radius:0; }
.todo i { width:7px; height:7px; border-radius:50%; background:#d5dfeb; }
.todo i.fresh { background:#2563eb; }
.todo strong { color:#164e83; min-width:122px; }
.todo strong.urgent { color:#b45309; }
.todo span { flex:1 1 160px; overflow-wrap:anywhere; color:#334155; }
.inbox footer,.inbox time,.inbox p { color:#64748b; font-size:12px; }
.inbox footer { margin-top:6px; min-height:26px; }
.inbox p[role=alert] { color:#b91c1c; }
.inbox button:enabled:hover,.inbox-all:hover { background:#eaf2ff; color:#1e40af; }
.inbox-all { display:block; text-align:center; text-decoration:none; padding:10px; }
</style>
