<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getBootstrap, type Bootstrap } from './admin-api';

const route = useRoute();
const router = useRouter();
const boot = ref<Bootstrap | null>(null);
const error = ref('');
onMounted(async () => {
  try { boot.value = await getBootstrap(); } catch (e: any) { error.value = e?.message ?? '目录加载失败'; }
});

type Status = 'ready' | 'partial' | 'planned';
const statusLabel: Record<Status, string> = { ready: '已可用', partial: '部分可用', planned: '规划中' };

// 只有已接入真实页面的能力才允许点击，规划项保留在目录中但不会制造空白页。
const routeMap: Record<string, string> = {
  standard: '/admin/lims/quality',
  'contract-plan': '/admin/lims/entrusts',
  'sampling-schedule': '/admin/lims/sampling',
  'task-order': '/admin/lims/entrusts',
  'task-query': '/admin/lims/entrusts',
  'sampling-plan': '/admin/lims/sampling',
  'sampling-review': '/admin/lims/sampling',
  'sampling-entry-mobile': '/lims/m',
  'sample-receive': '/admin/lims/samples',
  'sample-ledger': '/admin/lims/samples',
  'sample-transfer': '/admin/lims/samples',
  'task-assign': '/admin/lims/tasks',
  'result-entry': '/admin/lims/tasks',
  'result-review': '/admin/lims/tasks',
  'result-verify': '/admin/lims/tasks',
  'source-review': '/admin/lims/tasks',
  curve: '/admin/lims/curves',
  'report-compose': '/admin/lims/reports',
  'report-verify': '/admin/lims/reports',
  'report-review': '/admin/lims/reports',
  'report-approve': '/admin/lims/reports',
  'report-done': '/admin/lims/reports',
  'report-attachments': '/admin/lims/reports',
  organization: '/admin/lims/organization',
  people: '/admin/lims/resources?kind=certs',
  vehicles: '/admin/lims/resources?kind=vehicles',
  equipment: '/admin/lims/resources',
  clients: '/admin/lims/resources?kind=customers',
  suppliers: '/admin/lims/resources?kind=suppliers',
  'reagent-ledger': '/admin/lims/reagents',
  'reagent-outbound': '/admin/lims/reagents',
  'reagent-confirm': '/admin/lims/reagents',
  'data-import': '/admin/lims/master-import',
  numbering: '/admin/lims/numbering',
  'system-menu': '/admin/lims/system/configs',
  roles: '/admin/lims/system/roles',
  dictionaries: '/admin/lims/system/dicts',
  'login-log': '/admin/lims/system/audit',
};

const catalog = computed(() => boot.value?.limsCatalog ?? []);
function availablePath(key: string) {
  const path = routeMap[key];
  const allowed = boot.value?.menuTree.some(g => g.items.some(m => m.path === path?.split('?')[0]));
  if (path === '/lims/m') return boot.value?.user.perms.includes('lims:sampling') ? path : undefined;
  return allowed ? path : undefined;
}
const selected = computed(() => String(route.query.item ?? ''));
const selectedItem = computed(() => catalog.value.flatMap((g) => g.children).find((x) => x.key === selected.value));

function openItem(item: { key: string; status: Status }) {
  void router.replace({ path: '/admin/lims/catalog', query: { item: item.key } });
}
</script>

<template>
  <section class="catalog-page">
    <div class="catalog-head">
      <div>
        <span class="eyebrow">LIMS PRODUCT MAP</span>
        <h1>实验室产品目录</h1>
        <p>每个菜单都说明用途、上下游关系和交付状态。选择功能查看关联说明，已授权且有真实业务入口的功能可以进入操作。</p>
      </div>
      <div class="catalog-rule"><b>闭环规则</b><span>数据模型 · 状态流转 · 权限 · 审计 · 下一动作</span></div>
    </div>

    <p v-if="error" role="alert">{{ error }}</p>
    <div v-if="selectedItem" class="catalog-focus">
      <div><b>{{ selectedItem.title }}</b><span :class="['status', selectedItem.status]">{{ statusLabel[selectedItem.status] }}</span></div>
      <p>{{ selectedItem.purpose }}</p>
      <small>关联闭环：{{ selectedItem.closeLoop }}</small>
      <RouterLink v-if="availablePath(selectedItem.key)" :to="availablePath(selectedItem.key)!" class="open-business">进入业务页面 →</RouterLink>
      <p v-else-if="selectedItem.status !== 'planned'">该功能目前没有独立入口或当前账号无访问权限。</p>
    </div>

    <div class="catalog-grid">
      <article v-for="group in catalog" :key="group.key" class="catalog-group">
        <header><h2>{{ group.title }}</h2><span>{{ group.children.length }} 项</span></header>
        <button
          v-for="item in group.children"
          :key="item.key"
          type="button"
          class="catalog-item"
          :class="{ clickable: true, selected: item.key === selected }"
          @click="openItem(item)"
        >
          <div class="item-title"><b>{{ item.title }}</b><span :class="['status', item.status]">{{ statusLabel[item.status] }}</span></div>
          <p>{{ item.purpose }}</p>
          <small>闭环：{{ item.closeLoop }}</small>
        </button>
      </article>
    </div>
  </section>
</template>

<style scoped>
.catalog-page { padding: 24px; min-height: 100%; background: #f5f7fb; color: #17263d; }
.catalog-head { display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; padding: 24px 26px; border: 1px solid #e2e8f0; border-radius: 16px; background: linear-gradient(135deg, #fff 0%, #f2fbfa 100%); box-shadow: 0 8px 24px rgba(15, 44, 76, .05); }
.eyebrow { color: #0b8f80; font-size: 11px; font-weight: 700; letter-spacing: .12em; }
h1 { margin: 7px 0 8px; font-size: 27px; }
.catalog-head p { margin: 0; color: #6b7a90; line-height: 1.7; }
.catalog-rule { min-width: 220px; padding: 14px 16px; border-radius: 12px; background: #e8f7f3; color: #117567; line-height: 1.7; }
.catalog-rule b, .catalog-rule span { display: block; }
.catalog-rule span { font-size: 12px; }
.catalog-focus { margin-top: 16px; padding: 17px 20px; border: 1px solid #9eddd2; border-radius: 14px; background: #effbf8; }
.catalog-focus > div, .item-title { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.catalog-focus p { margin: 8px 0; color: #46566c; }
.catalog-focus small, .catalog-item small { color: #728197; line-height: 1.5; }
.catalog-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 16px; }
.catalog-group { border: 1px solid #e2e8f0; border-radius: 14px; background: #fff; overflow: hidden; }
.catalog-group > header { display: flex; align-items: center; justify-content: space-between; padding: 16px 18px; border-bottom: 1px solid #edf1f6; background: #fbfcfe; }
.catalog-group h2 { margin: 0; font-size: 17px; }
.catalog-group header span { color: #8b98aa; font-size: 12px; }
.catalog-item { display: block; width: 100%; padding: 13px 18px; border: 0; border-bottom: 1px solid #f0f3f7; background: #fff; text-align: left; color: inherit; }
.catalog-item:last-child { border-bottom: 0; }
.catalog-item.clickable { cursor: pointer; }
.open-business { display: inline-block; margin-left: 14px; color: #087d70; font-weight: 600; }
.catalog-item.clickable:hover, .catalog-item.selected { background: #f0fbf8; }
.catalog-item p { margin: 7px 0 5px; color: #56667b; font-size: 13px; line-height: 1.45; }
.status { flex: none; padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
.status.ready { background: #e7f8ef; color: #14804c; }
.status.partial { background: #fff5df; color: #a56a00; }
.status.planned { background: #eef1f5; color: #7c8795; }
@media (max-width: 900px) { .catalog-head { display: block; } .catalog-rule { margin-top: 16px; } .catalog-grid { grid-template-columns: 1fr; } }
</style>
