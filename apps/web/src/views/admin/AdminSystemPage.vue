<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { adminApi, getBootstrap, type Bootstrap } from './admin-api';

const boot = ref<Bootstrap | null>(null);
const route = useRoute();
const resource = computed(() => route.path.split('/').pop() ?? 'users');
const rows = ref<any[]>([]);
const loading = ref(false);
const error = ref('');
const filter = ref({ q: '' });
const editing = ref<Record<string, string>>({});
const toast = ref('');

onMounted(async () => { boot.value = await getBootstrap(); await load(); });
watch(resource, () => { filter.value.q = ''; load(); });

async function load() {
  loading.value = true; error.value = '';
  try {
    if (resource.value === 'users') rows.value = await adminApi.users();
    else if (resource.value === 'roles') rows.value = await adminApi.roles();
    else if (resource.value === 'dicts') rows.value = await adminApi.dicts();
    else if (resource.value === 'configs') {
      rows.value = await adminApi.configs();
      const map: Record<string, string> = {};
      rows.value.forEach((r) => (map[r.key] = r.value));
      editing.value = map;
    } else if (resource.value === 'audit') rows.value = await adminApi.audit({ actor: filter.value.q || undefined, action: filter.value.q || undefined });
  } catch (e: any) { error.value = e.message; } finally { loading.value = false; }
}

const dictGroups = computed(() => {
  const g: Record<string, any[]> = {};
  rows.value.forEach((r) => { (g[r.dictType] ??= []).push(r); });
  return g;
});

const title = computed(() => ({ users: '用户管理', roles: '角色权限', dicts: '数据字典', audit: '操作日志', configs: '系统配置' }[resource.value] ?? '系统管理'));
const desc = computed(() => ({
  users: '账号与组织归属；角色决定可见菜单与可执行动作。',
  roles: '权限码来自各业务域能力清单，新增功能自动出现在权限树。',
  dicts: '业务字典统一维护，前端筛选与状态色从这里取。',
  audit: '所有处置动作与配置变更落库，含操作参数与结果。',
  configs: '运行参数：报警确认超时、升级对象、通知渠道、视频协议。',
}[resource.value] ?? ''));

async function saveConfig(key: string) {
  try {
    await adminApi.saveConfig(key, editing.value[key]);
    toast.value = '配置已保存';
    setTimeout(() => (toast.value = ''), 2000);
    await load();
  } catch (e: any) { error.value = e.message; }
}

function permSummary(p: string[]) {
  const groups: Record<string, number> = {};
  p.forEach((x) => { const g = x.split(':')[0]; groups[g] = (groups[g] ?? 0) + 1; });
  return Object.entries(groups).map(([g, n]) => `${g} ${n}`).join(' · ');
}
</script>

<template>
  <div class="page">
    <div class="head">
      <div><b>{{ title }}</b><p>{{ desc }}</p></div>
      <span v-if="resource === 'audit'" class="spacer" />
      <input v-if="resource === 'audit'" v-model="filter.q" class="inp" placeholder="按操作人或动作过滤" @keyup.enter="load" />
    </div>
    <div v-if="error" class="err">{{ error }}</div>

    <div class="card">
      <table v-if="resource === 'users'" class="tbl">
        <thead><tr><th>账号</th><th>姓名</th><th>组织</th><th>手机</th><th>状态</th></tr></thead>
        <tbody><tr v-for="u in rows" :key="u.id"><td class="mono">{{ u.account }}</td><td>{{ u.name }}</td><td>{{ u.org }}</td><td>{{ u.phone }}</td><td><span class="badge st-ok">{{ u.status === 'enabled' ? '启用' : '停用' }}</span></td></tr></tbody>
      </table>

      <table v-else-if="resource === 'roles'" class="tbl">
        <thead><tr><th style="width:160px">角色</th><th style="width:120px">编码</th><th>权限码</th></tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id">
            <td>{{ r.name }}</td><td class="mono">{{ r.code }}</td>
            <td><div class="perms"><span>{{ permSummary(r.perms) }}</span><div class="chips"><i v-for="p in r.perms" :key="p">{{ p }}</i></div></div></td>
          </tr>
        </tbody>
      </table>

      <template v-else-if="resource === 'dicts'">
        <div v-for="(items, type) in dictGroups" :key="type" class="dict">
          <div class="dict-h"><b>{{ type }}</b><span>{{ items.length }} 项</span></div>
          <div class="dict-items">
            <div v-for="i in items" :key="i.id" class="dict-item"><span class="badge" :class="'st-' + (i.color || 'idle')">{{ i.label }}</span><em>{{ i.value }}</em></div>
          </div>
        </div>
      </template>

      <table v-else-if="resource === 'configs'" class="tbl">
        <thead><tr><th style="width:300px">配置键</th><th style="width:220px">说明</th><th>值</th><th style="width:80px">操作</th></tr></thead>
        <tbody>
          <tr v-for="c in rows" :key="c.key">
            <td class="mono">{{ c.key }}</td><td>{{ c.label }}</td>
            <td><input v-model="editing[c.key]" class="inp wide" /></td>
            <td><button class="btn mini primary" @click="saveConfig(c.key)">保存</button></td>
          </tr>
        </tbody>
      </table>

      <table v-else class="tbl">
        <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>参数</th><th>结果</th></tr></thead>
        <tbody>
          <tr v-for="a in rows" :key="a.id">
            <td class="mono">{{ a.createdAt }}</td><td>{{ a.actor }}</td><td class="act">{{ a.action }}</td>
            <td>{{ a.targetType }} · {{ a.targetId }}</td><td class="ell">{{ a.params }}</td><td><span class="badge st-ok">{{ a.result }}</span></td>
          </tr>
          <tr v-if="!rows.length"><td colspan="6" class="empty">暂无记录</td></tr>
        </tbody>
      </table>
    </div>
    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; }
.head { display: flex; align-items: flex-end; gap: 12px; }
.head b { font-size: 15px; color: #eaf7ff; }
.head p { margin: 4px 0 0; font-size: 11.5px; color: #8fb0d8; }
.spacer { flex: 1; }
.inp { height: 30px; padding: 0 10px; color: #cfe3fa; background: rgba(10, 24, 43, 0.9); border: 1px solid rgba(80, 130, 200, 0.35); border-radius: 2px; font-size: 12px; }
.inp.wide { width: 100%; }
.err { padding: 8px 12px; border: 1px solid rgba(255, 90, 110, 0.5); color: #ff8f9c; font-size: 12px; }
.card { border: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.6); }
.tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.tbl th { padding: 9px 12px; text-align: left; font-weight: 500; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border-bottom: 1px solid rgba(80, 130, 200, 0.22); }
.tbl td { padding: 8px 12px; border-bottom: 1px solid rgba(80, 130, 200, 0.12); color: #cfe3fa; vertical-align: top; }
.mono { font-family: ui-monospace, Menlo, monospace; color: #9fd8ff; }
.act { color: #39d6f6; }
.ell { max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge { display: inline-block; padding: 1px 7px; border-radius: 2px; font-size: 10.5px; border: 1px solid transparent; }
.st-ok { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.4); background: rgba(46, 229, 160, 0.08); }
.st-warn { color: #ffb020; border-color: rgba(255, 176, 32, 0.4); background: rgba(255, 176, 32, 0.08); }
.st-alarm { color: #ff5a6e; border-color: rgba(255, 90, 110, 0.45); background: rgba(255, 90, 110, 0.1); }
.st-offline { color: #8fa6be; border-color: rgba(143, 166, 190, 0.4); background: rgba(143, 166, 190, 0.08); }
.st-idle { color: #39d6f6; border-color: rgba(57, 214, 246, 0.4); background: rgba(57, 214, 246, 0.08); }
.btn { height: 26px; padding: 0 10px; color: #cfe3fa; background: rgba(28, 60, 96, 0.6); border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 2px; font-size: 11px; cursor: pointer; }
.btn.primary { background: rgba(57, 214, 246, 0.18); border-color: rgba(57, 214, 246, 0.6); }
.perms span { color: #39d6f6; font-size: 11px; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.chips i { font-style: normal; font-size: 10px; color: #9dbcdd; border: 1px solid rgba(80, 130, 200, 0.28); padding: 1px 6px; }
.dict { padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.14); }
.dict-h { display: flex; gap: 10px; align-items: baseline; font-size: 12px; color: #eaf7ff; }
.dict-h span { font-size: 10.5px; color: #7d9dc4; }
.dict-items { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 8px; }
.dict-item { display: flex; align-items: center; gap: 6px; }
.dict-item em { font-style: normal; font-size: 10px; color: #6f8fb6; font-family: ui-monospace, Menlo, monospace; }
.empty { padding: 24px; text-align: center; color: #6f8fb6; }
.toast { position: fixed; right: 24px; top: 72px; padding: 8px 14px; background: rgba(46, 229, 160, 0.14); border: 1px solid rgba(46, 229, 160, 0.5); color: #9ff5cd; font-size: 12px; z-index: 100; }
</style>
