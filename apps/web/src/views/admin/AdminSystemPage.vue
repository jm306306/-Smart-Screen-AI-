<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { adminApi, getBootstrap, type Bootstrap } from './admin-api';

type PermissionGroup = { key: string; name: string; items: Array<{ value: string; label: string }> };
type ModalState = { open: boolean; type: '' | 'user' | 'role' | 'dict' | 'password'; mode: 'create' | 'edit'; row: any };
type ConfirmState = { open: boolean; title: string; message: string; danger: boolean };

const boot = ref<Bootstrap | null>(null);
const route = useRoute();
const lims = computed(() => String(route.name).startsWith('lims-'));
const resource = computed(() => route.path.split('/').pop() ?? 'users');
const rows = ref<any[]>([]);
const roleOptions = ref<any[]>([]);
const permissionGroups = ref<PermissionGroup[]>([]);
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const formError = ref('');
const toast = ref('');
const keyword = ref('');
const page = ref(1);
const pageSize = ref(10);
const auditTotal = ref(0);
const auditResult = ref('');
const editingConfig = ref<Record<string, string>>({});

const modal = ref<ModalState>({ open: false, type: '', mode: 'create', row: null });
const form = ref<Record<string, any>>({});
const confirmState = ref<ConfirmState>({ open: false, title: '', message: '', danger: false });
let pendingConfirm: null | (() => Promise<void>) = null;

function can(permission: string) {
  const user = boot.value?.user;
  return !!user && (user.role === 'admin' || user.perms.includes(permission));
}
const createPerm = computed(() => ({ users: 'system:user:create', roles: 'system:role:create', dicts: 'system:dict:create' }[resource.value] ?? ''));
const canAssign = computed(() => can('system:role'));
const canCreate = computed(() => can(createPerm.value) && (resource.value !== 'users' || canAssign.value));
onMounted(load);

watch(resource, () => {
  modal.value.open = false;
  confirmState.value.open = false;
  rows.value = [];
  keyword.value = '';
  auditResult.value = '';
  page.value = 1;
  pageSize.value = resource.value === 'audit' ? 30 : 10;
  load();
});

const title = computed(() => ({
  users: '用户管理', roles: '角色权限', dicts: '数据字典', audit: '操作日志', configs: '系统配置',
}[resource.value] ?? '系统管理'));

const desc = computed(() => ({
  users: '账号、组织、状态与角色分配；支持新增、编辑、重置密码、启停与删除。',
  roles: '角色决定可见菜单与可执行动作；权限码来自各业务域能力清单。',
  dicts: '业务字典统一维护，前端筛选与状态色从这里取；支持新增、编辑、删除。',
  audit: '处置动作与配置变更全量留痕；日志只读，支持按人、动作、对象、结果检索。',
  configs: '运行参数：报警确认超时、升级对象、通知渠道、视频协议。',
}[resource.value] ?? ''));

const createLabel = computed(() => ({ users: '新增用户', roles: '新增角色', dicts: '新增字典项' }[resource.value] ?? ''));
const searchPlaceholder = computed(() => ({
  users: '搜索账号、姓名、组织、手机号或角色',
  roles: '搜索角色名称、编码或权限码',
  dicts: '搜索字典类型、标签或值',
  audit: '搜索操作人、动作、对象或参数',
  configs: '搜索配置键或说明',
}[resource.value] ?? '搜索'));

const filteredRows = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return rows.value;
  return rows.value.filter((r) => Object.entries(r)
    .filter(([k]) => k !== 'id')
    .some(([, v]) => String(Array.isArray(v) ? v.join(' ') : (v ?? '')).toLowerCase().includes(kw)));
});

const visibleRows = computed(() => {
  if (resource.value === 'audit' || resource.value === 'dicts') return rows.value.filter((r) => {
    const kw = keyword.value.trim().toLowerCase();
    return !kw || [r.dictType, r.label, r.value, r.color].some((v) => String(v ?? '').toLowerCase().includes(kw));
  });
  return filteredRows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value);
});

const totalCount = computed(() => (resource.value === 'audit' ? auditTotal.value : filteredRows.value.length));
const pageCount = computed(() => Math.max(1, Math.ceil(totalCount.value / (resource.value === 'audit' ? 30 : pageSize.value))));

const userStats = computed(() => ({
  enabled: rows.value.filter((u) => u.status === 'enabled').length,
  disabled: rows.value.filter((u) => u.status === 'disabled').length,
}));

const dictGroups = computed(() => {
  const groups: Record<string, any[]> = {};
  visibleRows.value.forEach((r) => { (groups[r.dictType] ??= []).push(r); });
  return groups;
});

const allDictTypes = computed(() => [...new Set(rows.value.map((r) => r.dictType))]);

const selectedRoleCount = computed(() => (form.value.roleIds ?? []).length);
const selectedPermCount = computed(() => (form.value.perms ?? []).length);

const modalTitle = computed(() => {
  if (modal.value.type === 'password') return `重置密码 · ${modal.value.row?.name ?? ''}`;
  const action = modal.value.mode === 'create' ? '新增' : '编辑';
  return `${action}${({ user: '用户', role: '角色', dict: '字典项' } as Record<string, string>)[modal.value.type] ?? ''}`;
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    boot.value = await getBootstrap();
    if (resource.value === 'users') {
      rows.value = await adminApi.users();
      roleOptions.value = canAssign.value && (can('system:user:create') || can('system:user:update')) ? await adminApi.roles() : [];
    } else if (resource.value === 'roles') {
      rows.value = await adminApi.roles();
      if (can('system:role:create') || can('system:role:update')) permissionGroups.value = await adminApi.permissions();
    } else if (resource.value === 'dicts') {
      rows.value = await adminApi.dicts();
    } else if (resource.value === 'configs') {
      rows.value = await adminApi.configs();
      const map: Record<string, string> = {};
      rows.value.forEach((r) => (map[r.key] = r.value));
      editingConfig.value = map;
    } else if (resource.value === 'audit') {
      const res = await adminApi.audit({
        keyword: keyword.value || undefined,
        result: auditResult.value || undefined,
        page: page.value,
        pageSize: 30,
      });
      rows.value = res.items;
      auditTotal.value = res.total;
      pageSize.value = 30;
    }
  } catch (e: any) {
    error.value = e?.message ?? '加载失败';
  } finally {
    loading.value = false;
  }
}

function applySearch() {
  page.value = 1;
  if (resource.value === 'audit') load();
}

function resetSearch() {
  keyword.value = '';
  auditResult.value = '';
  page.value = 1;
  if (resource.value === 'audit') load();
}

function notify(text: string) {
  toast.value = text;
  setTimeout(() => { if (toast.value === text) toast.value = ''; }, 2400);
}

function openCreate() {
  formError.value = '';
  if (resource.value === 'users') {
    form.value = { account: '', name: '', org: '', phone: '', roleIds: [], status: 'enabled', password: '', password2: '' };
    modal.value = { open: true, type: 'user', mode: 'create', row: null };
  } else if (resource.value === 'roles') {
    form.value = { code: '', name: '', perms: ['alarm:list'], status: 'enabled' };
    modal.value = { open: true, type: 'role', mode: 'create', row: null };
  } else if (resource.value === 'dicts') {
    form.value = { dictType: 'custom_dict', label: '', value: '', color: 'idle', sortNo: 99 };
    modal.value = { open: true, type: 'dict', mode: 'create', row: null };
  }
}

function openEdit(row: any) {
  formError.value = '';
  if (resource.value === 'users') {
    form.value = {
      account: row.account, name: row.name, org: row.org ?? '', phone: row.phone ?? '',
      roleIds: [...(row.roleIds ?? [])], status: row.status, password: '', password2: '',
    };
    modal.value = { open: true, type: 'user', mode: 'edit', row };
  } else if (resource.value === 'roles') {
    form.value = { code: row.code, name: row.name, perms: [...row.perms], status: row.status };
    modal.value = { open: true, type: 'role', mode: 'edit', row };
  } else if (resource.value === 'dicts') {
    form.value = { dictType: row.dictType, label: row.label, value: row.value, color: row.color ?? '', sortNo: row.sortNo ?? 0 };
    modal.value = { open: true, type: 'dict', mode: 'edit', row };
  }
}

function openPassword(row: any) {
  formError.value = '';
  form.value = { password: '', password2: '' };
  modal.value = { open: true, type: 'password', mode: 'edit', row };
}

function closeModal() {
  if (saving.value) return;
  modal.value.open = false;
}

function toggleRole(id: string) {
  const list: string[] = form.value.roleIds ?? [];
  form.value.roleIds = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

function groupChecked(group: PermissionGroup) {
  return group.items.every((i) => (form.value.perms ?? []).includes(i.value));
}

function toggleGroup(group: PermissionGroup) {
  const current: string[] = form.value.perms ?? [];
  const values = group.items.map((i) => i.value);
  if (values.every((v) => current.includes(v))) {
    form.value.perms = current.filter((p) => !values.includes(p));
  } else {
    form.value.perms = [...new Set([...current, ...values])];
  }
}

function togglePerm(value: string) {
  const current: string[] = form.value.perms ?? [];
  form.value.perms = current.includes(value) ? current.filter((p) => p !== value) : [...current, value];
}

function validateForm(): string {
  if (modal.value.type === 'user') {
    if (modal.value.mode === 'create' && !/^[A-Za-z][A-Za-z0-9_.-]{2,31}$/.test(form.value.account)) return '账号需以字母开头，3~32 位字母/数字/._-';
    if (form.value.name.trim().length < 2 || form.value.name.trim().length > 32) return '姓名需为 2~32 位';
    if (form.value.phone && !/^1[3-9]\d{9}$/.test(form.value.phone)) return '手机号格式不正确';
    if (!form.value.roleIds?.length) return '请至少选择一个角色';
    if (modal.value.mode === 'create') {
      if (!validPassword(form.value.password)) return '密码需 6~64 位，且同时包含字母和数字';
      if (form.value.password !== form.value.password2) return '两次输入的密码不一致';
    }
  }
  if (modal.value.type === 'role') {
    if (modal.value.mode === 'create' && !/^[a-z][a-z0-9_-]{1,31}$/.test(form.value.code)) return '编码需为小写字母开头，2~32 位';
    if (form.value.name.trim().length < 2) return '角色名称至少 2 位';
    if (!form.value.perms?.length) return '至少勾选一个权限';
  }
  if (modal.value.type === 'dict') {
    if (!/^[a-z][a-z0-9_]{1,31}$/.test(form.value.dictType)) return '字典类型需为小写字母开头，2~32 位';
    if (!form.value.label.trim()) return '请填写字典标签';
    if (!/^[A-Za-z0-9_.:-]{1,32}$/.test(form.value.value)) return '字典值需为 1~32 位字母/数字/_.:-';
  }
  if (modal.value.type === 'password') {
    if (!validPassword(form.value.password)) return '密码需 6~64 位，且同时包含字母和数字';
    if (form.value.password !== form.value.password2) return '两次输入的密码不一致';
  }
  return '';
}

function validPassword(value: string) {
  return value.length >= 6 && value.length <= 64 && /[A-Za-z]/.test(value) && /\d/.test(value);
}

async function save() {
  const msg = validateForm();
  if (msg) { formError.value = msg; return; }
  saving.value = true;
  formError.value = '';
  try {
    if (modal.value.type === 'user') {
      if (modal.value.mode === 'create') {
        await adminApi.createUser({
          account: form.value.account.trim(), name: form.value.name.trim(), org: form.value.org.trim(),
          phone: form.value.phone.trim(), roleIds: form.value.roleIds, status: form.value.status,
          password: form.value.password,
        });
        notify(`用户 ${form.value.account} 已创建`);
      } else {
        await adminApi.updateUser(modal.value.row.id, {
          name: form.value.name.trim(), org: form.value.org.trim(), phone: form.value.phone.trim(),
          ...(canAssign.value ? { roleIds: form.value.roleIds } : {}), status: form.value.status,
        });
        notify('用户信息已更新');
      }
    } else if (modal.value.type === 'role') {
      if (modal.value.mode === 'create') {
        await adminApi.createRole({ code: form.value.code.trim(), name: form.value.name.trim(), perms: form.value.perms, status: form.value.status });
        notify(`角色 ${form.value.name} 已创建`);
      } else {
        await adminApi.updateRole(modal.value.row.id, { name: form.value.name.trim(), perms: form.value.perms, status: form.value.status });
        notify('角色权限已更新');
      }
    } else if (modal.value.type === 'dict') {
      if (modal.value.mode === 'create') {
        await adminApi.createDict({
          dictType: form.value.dictType.trim(), label: form.value.label.trim(),
          value: form.value.value.trim(), color: form.value.color, sortNo: Number(form.value.sortNo),
        });
        notify('字典项已新增');
      } else {
        await adminApi.updateDict(modal.value.row.id, {
          label: form.value.label.trim(), value: form.value.value.trim(), color: form.value.color,
          sortNo: Number(form.value.sortNo),
        });
        notify('字典项已更新');
      }
    } else if (modal.value.type === 'password') {
      await adminApi.resetPassword(modal.value.row.id, form.value.password);
      notify(`已重置 ${modal.value.row.name} 的密码`);
    }
    modal.value.open = false;
    await load();
    if (lims.value) window.dispatchEvent(new Event('lims-permissions'));
  } catch (e: any) {
    formError.value = e?.message ?? '保存失败';
  } finally {
    saving.value = false;
  }
}

async function toggleUserStatus(row: any) {
  try {
    await adminApi.updateUser(row.id, { status: row.status === 'enabled' ? 'disabled' : 'enabled' });
    notify(row.status === 'enabled' ? '用户已停用' : '用户已启用');
    await load();
  } catch (e: any) { error.value = e?.message ?? '操作失败'; }
}

async function toggleRoleStatus(row: any) {
  try {
    await adminApi.updateRole(row.id, { status: row.status === 'enabled' ? 'disabled' : 'enabled' });
    notify(row.status === 'enabled' ? '角色已停用' : '角色已启用');
    await load();
  } catch (e: any) { error.value = e?.message ?? '操作失败'; }
}

function askDelete(kind: 'user' | 'role' | 'dict', row: any) {
  const name = kind === 'user' ? row.name : row.name;
  confirmState.value = {
    open: true, danger: true,
    title: `删除${kind === 'user' ? '用户' : kind === 'role' ? '角色' : '字典项'} · ${name}`,
    message: kind === 'user'
      ? `将删除账号 ${row.account}，其登录与权限立即失效。该操作写入操作日志。`
      : kind === 'role'
        ? `将删除角色「${row.name}」。若仍有用户使用会被拒绝。`
        : `将删除「${row.dictType} / ${row.value}」。引用该值的筛选与配色将回退为默认。`,
  };
  pendingConfirm = async () => {
    if (kind === 'user') await adminApi.deleteUser(row.id);
    else if (kind === 'role') await adminApi.deleteRole(row.id);
    else await adminApi.deleteDict(row.id);
    notify('已删除');
    await load();
  };
}

async function runConfirm() {
  if (!pendingConfirm) return;
  saving.value = true;
  try {
    await pendingConfirm();
    confirmState.value.open = false;
  } catch (e: any) {
    error.value = e?.message ?? '删除失败';
  } finally {
    pendingConfirm = null;
    saving.value = false;
  }
}

async function saveConfig(key: string) {
  try {
    await adminApi.saveConfig(key, editingConfig.value[key]);
    notify('配置已保存');
    await load();
  } catch (e: any) { error.value = e?.message ?? '保存失败'; }
}

function permSummary(perms: string[]) {
  const groups: Record<string, number> = {};
  perms.forEach((x) => { const g = x.split(':')[0]; groups[g] = (groups[g] ?? 0) + 1; });
  return Object.entries(groups).map(([g, n]) => `${g} ${n}`).join(' · ');
}

function goPage(next: number) {
  page.value = Math.min(pageCount.value, Math.max(1, next));
  if (resource.value === 'audit') load();
}
</script>

<template>
  <div class="page" :class="{ lims }">
    <div class="head">
      <div class="head-copy">
        <div class="eyebrow">SYSTEM / {{ resource.toUpperCase() }}</div>
        <b>{{ title }}</b>
        <p>{{ desc }}</p>
      </div>
      <div class="head-actions">
        <div class="search">
          <span class="search-ico">⌕</span>
          <input v-model="keyword" :placeholder="searchPlaceholder" @keyup.enter="applySearch" @input="page = 1" />
          <button v-if="keyword" class="clear" title="清空" @click="resetSearch">×</button>
        </div>
        <button class="btn ghost" :class="{ loading }" @click="load">刷新</button>
        <button v-if="createLabel && canCreate" class="btn primary" @click="openCreate">＋ {{ createLabel }}</button>
      </div>
    </div>

    <div v-if="error" class="err"><span>{{ error }}</span><button @click="error = ''">×</button></div>

    <div class="meta-line">
      <template v-if="resource === 'users'">
        <span>共 <b>{{ rows.length }}</b> 个账号</span><i />
        <span class="ok">启用 {{ userStats.enabled }}</span><i />
        <span class="muted">停用 {{ userStats.disabled }}</span>
      </template>
      <template v-else-if="resource === 'roles'">
        <span>共 <b>{{ rows.length }}</b> 个角色</span><i />
        <span class="muted">权限点来自能力清单，修改即时生效</span>
      </template>
      <template v-else-if="resource === 'dicts'">
        <span><b>{{ allDictTypes.length }}</b> 类字典</span><i />
        <span><b>{{ rows.length }}</b> 个字典项</span>
      </template>
      <template v-else-if="resource === 'configs'">
        <span><b>{{ rows.length }}</b> 项运行参数</span><i />
        <span class="muted">保存即写入操作日志</span>
      </template>
      <template v-else>
        <div class="audit-filters">
          <select v-model="auditResult" class="inp mini" @change="applySearch">
            <option value="">全部结果</option>
            <option value="ok">成功</option>
            <option value="fail">失败</option>
          </select>
          <span>共 <b>{{ auditTotal }}</b> 条日志</span>
        </div>
      </template>
      <span class="grow" />
      <span v-if="loading" class="loading">加载中…</span>
    </div>

    <div class="card">
      <!-- 用户 -->
      <table v-if="resource === 'users'" class="tbl">
        <thead>
          <tr><th style="width:132px">账号</th><th style="width:110px">姓名</th><th style="width:150px">组织</th><th style="width:130px">手机</th><th>角色</th><th style="width:96px">状态</th><th style="width:220px">操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="u in visibleRows" :key="u.id">
            <td><span class="mono">{{ u.account }}</span><em v-if="u.id === 'u-admin'" class="tag">内置</em></td>
            <td>{{ u.name }}</td>
            <td class="dim">{{ u.org || '—' }}</td>
            <td class="mono dim">{{ u.phone || '—' }}</td>
            <td><div class="chips"><i v-for="r in u.roleNames" :key="r">{{ r }}</i><span v-if="!u.roleNames?.length" class="dim">未分配</span></div></td>
            <td><button class="status-btn" :disabled="!can('system:user:update') || u.id === 'u-admin'" :class="u.status === 'enabled' ? 'on' : 'off'" @click="toggleUserStatus(u)"><span />{{ u.status === 'enabled' ? '启用' : '停用' }}</button></td>
            <td><div class="ops">
              <button class="op" v-if="can('system:user:update')" @click="openEdit(u)">编辑</button>
              <button class="op" v-if="can('system:user:reset')" @click="openPassword(u)">重置密码</button>
              <button class="op danger" :disabled="u.id === 'u-admin'" v-if="can('system:user:delete')" @click="askDelete('user', u)">删除</button>
            </div></td>
          </tr>
          <tr v-if="!visibleRows.length"><td colspan="7" class="empty">没有匹配的账号，试试调整关键词</td></tr>
        </tbody>
      </table>

      <!-- 角色 -->
      <table v-else-if="resource === 'roles'" class="tbl">
        <thead>
          <tr><th style="width:160px">角色</th><th style="width:110px">编码</th><th style="width:88px">成员</th><th>权限</th><th style="width:96px">状态</th><th style="width:190px">操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in visibleRows" :key="r.id">
            <td><b class="role-name">{{ r.name }}</b><em v-if="r.code === 'admin'" class="tag">内置</em></td>
            <td class="mono">{{ r.code }}</td>
            <td><span class="num">{{ r.memberCount }}</span> 人</td>
            <td>
              <div class="perm-cell">
                <span class="perm-count">{{ r.perms.length }} 项 · {{ permSummary(r.perms) }}</span>
                <div class="chips"><i v-for="p in r.perms.slice(0, 6)" :key="p">{{ p }}</i><b v-if="r.perms.length > 6" class="more">+{{ r.perms.length - 6 }}</b></div>
              </div>
            </td>
            <td><button class="status-btn" :class="r.status === 'enabled' ? 'on' : 'off'" :disabled="!can('system:role:update') || r.code === 'admin'" @click="toggleRoleStatus(r)"><span />{{ r.status === 'enabled' ? '启用' : '停用' }}</button></td>
            <td><div class="ops">
              <button class="op" :disabled="r.code === 'admin'" v-if="can('system:role:update')" @click="openEdit(r)">编辑权限</button>
              <button class="op danger" :disabled="r.code === 'admin' || r.memberCount > 0" :title="r.memberCount > 0 ? '仍有用户使用，不能删除' : ''" v-if="can('system:role:delete')" @click="askDelete('role', r)">删除</button>
            </div></td>
          </tr>
          <tr v-if="!visibleRows.length"><td colspan="6" class="empty">没有匹配的角色</td></tr>
        </tbody>
      </table>

      <!-- 字典 -->
      <template v-else-if="resource === 'dicts'">
        <div v-for="(items, type) in dictGroups" :key="type" class="dict">
          <div class="dict-h">
            <b>{{ type }}</b><span>{{ items.length }} 项</span>
            <span class="grow" />
            <button class="op" v-if="can('system:dict:create')" @click="form = { dictType: type, label: '', value: '', color: 'idle', sortNo: 99 }; modal = { open: true, type: 'dict', mode: 'create', row: null }">＋ 新增项</button>
          </div>
          <div class="dict-items">
            <div v-for="i in items" :key="i.id" class="dict-item">
              <span class="dot" :class="'dot-' + (i.color || 'idle')" />
              <span class="dict-label">{{ i.label }}</span>
              <em>{{ i.value }}</em>
              <span class="dict-ops">
                <button class="op" v-if="can('system:dict:update')" @click="openEdit(i)">编辑</button>
                <button class="op danger" v-if="can('system:dict:delete')" @click="askDelete('dict', i)">删除</button>
              </span>
            </div>
          </div>
        </div>
        <div v-if="!visibleRows.length" class="empty">没有匹配的字典项</div>
      </template>

      <!-- 配置 -->
      <table v-else-if="resource === 'configs'" class="tbl">
        <thead><tr><th style="width:280px">配置键</th><th style="width:220px">说明</th><th>值</th><th style="width:88px">操作</th></tr></thead>
        <tbody>
          <tr v-for="c in visibleRows" :key="c.key">
            <td class="mono">{{ c.key }}</td>
            <td class="dim">{{ c.label }}</td>
            <td><input :disabled="!can('system:config:update')" v-model="editingConfig[c.key]" class="inp wide" /></td>
            <td><button class="btn mini primary" v-if="can('system:config:update')" @click="saveConfig(c.key)">保存</button></td>
          </tr>
          <tr v-if="!visibleRows.length"><td colspan="4" class="empty">没有匹配的配置项</td></tr>
        </tbody>
      </table>

      <!-- 日志 -->
      <table v-else class="tbl">
        <thead><tr><th style="width:148px">时间</th><th style="width:100px">操作人</th><th style="width:190px">动作</th><th style="width:180px">对象</th><th>参数</th><th style="width:76px">结果</th></tr></thead>
        <tbody>
          <tr v-for="a in visibleRows" :key="a.id">
            <td class="mono dim">{{ a.createdAt }}</td><td>{{ a.actor }}</td><td class="act">{{ a.action }}</td>
            <td>{{ a.targetType }} <span class="mono">· {{ a.targetId }}</span></td>
            <td class="ell">{{ a.params }}</td>
            <td><span class="badge" :class="a.result === 'ok' ? 'st-ok' : 'st-alarm'">{{ a.result === 'ok' ? '成功' : a.result }}</span></td>
          </tr>
          <tr v-if="!visibleRows.length"><td colspan="6" class="empty">没有匹配的操作日志</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="resource !== 'dicts'" class="pager">
      <span>共 {{ totalCount }} 条 · 第 {{ page }} / {{ pageCount }} 页</span>
      <span class="grow" />
      <button class="btn mini" :disabled="page <= 1" @click="goPage(page - 1)">上一页</button>
      <button class="btn mini" :disabled="page >= pageCount" @click="goPage(page + 1)">下一页</button>
    </div>

    <!-- 新增 / 编辑 -->
    <Teleport to="body">
      <div v-if="modal.open" class="dlg-mask" :class="{ lims }" @click.self="closeModal">
        <div class="dlg" :class="'dlg-' + modal.type">
          <header class="dlg-h">
            <div><b>{{ modalTitle }}</b><small>{{ modal.type === 'user' ? '账号、组织与角色分配' : modal.type === 'role' ? '权限按能力域分组勾选' : modal.type === 'dict' ? '同类型下字典值唯一' : '新密码需同时包含字母与数字' }}</small></div>
            <button class="dlg-close" @click="closeModal">×</button>
          </header>

          <div class="dlg-body">
            <div v-if="formError" class="form-err">{{ formError }}</div>

            <div v-if="modal.type === 'user'" class="form-grid">
              <label class="field"><span>账号 <em>*</em></span><input v-model="form.account" class="inp" :disabled="modal.mode === 'edit'" placeholder="如 zhangsan" /></label>
              <label class="field"><span>姓名 <em>*</em></span><input v-model="form.name" class="inp" placeholder="真实姓名" /></label>
              <label class="field"><span>所属组织</span><input v-model="form.org" class="inp" placeholder="如 生产调度" /></label>
              <label class="field"><span>手机号</span><input v-model="form.phone" class="inp" maxlength="11" placeholder="11 位手机号" /></label>
              <label class="field span2"><span>账号状态</span>
                <div class="seg">
                  <button :class="{ on: form.status === 'enabled' }" @click="form.status = 'enabled'">启用</button>
                  <button :class="{ on: form.status === 'disabled' }" @click="form.status = 'disabled'">停用</button>
                </div>
              </label>
              <div v-if="canAssign" class="field span2">
                <span>角色分配 <em>*</em><i class="field-note">已选 {{ selectedRoleCount }} 个</i></span>
                <div class="role-pick">
                  <button v-for="r in roleOptions" :key="r.id" class="role-opt" :class="{ on: (form.roleIds ?? []).includes(r.id) }" @click="toggleRole(r.id)">
                    <span class="tick">{{ (form.roleIds ?? []).includes(r.id) ? '✓' : '' }}</span>
                    <b>{{ r.name }}</b><em>{{ r.perms.length }} 项权限</em>
                  </button>
                </div>
              </div>
              <template v-if="modal.mode === 'create'">
                <label class="field"><span>初始密码 <em>*</em></span><input v-model="form.password" type="password" class="inp" placeholder="至少 6 位，含字母与数字" /></label>
                <label class="field"><span>确认密码 <em>*</em></span><input v-model="form.password2" type="password" class="inp" placeholder="再次输入" /></label>
              </template>
            </div>

            <div v-else-if="modal.type === 'role'" class="form-grid">
              <label class="field"><span>角色编码 <em>*</em></span><input v-model="form.code" class="inp" :disabled="modal.mode === 'edit'" placeholder="如 shift-leader" /></label>
              <label class="field"><span>角色名称 <em>*</em></span><input v-model="form.name" class="inp" placeholder="如 值班长" /></label>
              <label class="field span2"><span>状态</span>
                <div class="seg"><button :class="{ on: form.status === 'enabled' }" @click="form.status = 'enabled'">启用</button><button :class="{ on: form.status === 'disabled' }" @click="form.status = 'disabled'">停用</button></div>
              </label>
              <div class="field span2">
                <span>权限点 <em>*</em><i class="field-note">已选 {{ selectedPermCount }} 项 · 点击分组可全选</i></span>
                <div class="perm-groups">
                  <section v-for="g in permissionGroups" :key="g.key" class="perm-group">
                    <header @click="toggleGroup(g)">
                      <span class="tick" :class="{ on: groupChecked(g) }">{{ groupChecked(g) ? '✓' : '' }}</span>
                      <b>{{ g.name }}</b><em>{{ g.items.length }}</em>
                    </header>
                    <div class="perm-list">
                      <button v-for="p in g.items" :key="p.value" class="perm-opt" :class="{ on: (form.perms ?? []).includes(p.value) }" @click="togglePerm(p.value)">
                        <span class="tick">{{ (form.perms ?? []).includes(p.value) ? '✓' : '' }}</span>{{ p.label }}<em>{{ p.value }}</em>
                      </button>
                    </div>
                  </section>
                </div>
              </div>
            </div>

            <div v-else-if="modal.type === 'dict'" class="form-grid">
              <label class="field"><span>字典类型 <em>*</em></span><input v-model="form.dictType" class="inp" :disabled="modal.mode === 'edit'" placeholder="如 alarm_level" /><i class="hint">{{ allDictTypes.length }} 个已有类型</i></label>
              <label class="field"><span>字典值 <em>*</em></span><input v-model="form.value" class="inp" :disabled="modal.mode === 'edit'" placeholder="如 L5" /></label>
              <label class="field"><span>显示标签 <em>*</em></span><input v-model="form.label" class="inp" placeholder="如 重大风险" /></label>
              <label class="field"><span>排序</span><input v-model.number="form.sortNo" type="number" class="inp" /></label>
              <div class="field span2"><span>状态色</span>
                <div class="color-pick">
                  <button v-for="c in ['', 'ok', 'warn', 'alarm', 'offline', 'idle']" :key="c" class="color-opt" :class="[{ on: form.color === c }, 'dot-' + (c || 'none')]" :title="c || '无颜色'" @click="form.color = c"><span class="dot" :class="'dot-' + (c || 'none')" /><em>{{ c || '默认' }}</em></button>
                </div>
              </div>
              <div class="dict-preview span2"><span>预览</span><b class="badge" :class="'st-' + (form.color || 'idle')">{{ form.label || '标签' }}</b><em>{{ form.value || 'value' }}</em></div>
            </div>

            <div v-else-if="modal.type === 'password'" class="form-grid one">
              <label class="field"><span>新密码 <em>*</em></span><input v-model="form.password" type="password" class="inp" placeholder="至少 6 位，含字母与数字" autocomplete="new-password" /></label>
              <label class="field"><span>确认新密码 <em>*</em></span><input v-model="form.password2" type="password" class="inp" placeholder="再次输入" autocomplete="new-password" /></label>
              <p class="pwd-tip">重置后旧密码立即失效；操作日志只记录“已重置”，不保存密码本身。</p>
            </div>
          </div>

          <footer class="dlg-f">
            <span class="dlg-note">{{ modal.type === 'role' ? '权限保存后，用户下次进入后台即按新权限渲染菜单。' : '所有变更写入操作日志。' }}</span>
            <button class="btn ghost" @click="closeModal">取消</button>
            <button class="btn primary" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存' }}</button>
          </footer>
        </div>
      </div>

      <!-- 删除确认 -->
      <div v-if="confirmState.open" class="dlg-mask" :class="{ lims }" @click.self="confirmState.open = false">
        <div class="dlg dlg-confirm">
          <header class="dlg-h"><div><b>{{ confirmState.title }}</b><small>不可撤销，请确认影响范围</small></div><button class="dlg-close" @click="confirmState.open = false">×</button></header>
          <div class="dlg-body"><p class="confirm-text">{{ confirmState.message }}</p></div>
          <footer class="dlg-f"><button class="btn ghost" @click="confirmState.open = false">取消</button><button class="btn danger" :disabled="saving" @click="runConfirm">{{ saving ? '处理中…' : '确认删除' }}</button></footer>
        </div>
      </div>
    </Teleport>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; color: #cfe3fa; }
.head { display: flex; align-items: flex-end; gap: 16px; }
.head-copy { min-width: 0; }
.eyebrow { font-size: 9.5px; letter-spacing: 2px; color: #4f7ba6; margin-bottom: 4px; }
.head-copy b { font-size: 17px; color: #eaf7ff; letter-spacing: 0.4px; }
.head-copy p { margin: 5px 0 0; font-size: 11.5px; color: #8fb0d8; }
.head-actions { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.search { display: flex; align-items: center; height: 32px; width: 300px; padding: 0 4px 0 10px; border: 1px solid rgba(80, 130, 200, 0.38); background: rgba(9, 22, 40, 0.9); }
.search:focus-within { border-color: rgba(57, 214, 246, 0.6); box-shadow: 0 0 0 1px rgba(57, 214, 246, 0.15); }
.search-ico { color: #4f9bc4; font-size: 15px; margin-right: 6px; }
.search input { flex: 1; min-width: 0; height: 100%; background: transparent; border: 0; outline: 0; color: #cfe3fa; font-size: 12px; }
.search input::placeholder { color: #5f7fa4; }
.clear { width: 20px; height: 20px; border: 0; background: transparent; color: #6f8fb6; cursor: pointer; font-size: 15px; }
.btn { height: 30px; padding: 0 12px; color: #cfe3fa; background: rgba(28, 60, 96, 0.55); border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 2px; font-size: 11.5px; cursor: pointer; white-space: nowrap; }
.btn:hover { border-color: rgba(57, 214, 246, 0.55); color: #eaf7ff; }
.btn.primary { color: #062231; background: linear-gradient(180deg, #4ce1ff, #22b8d8); border-color: #4ce1ff; font-weight: 600; }
.btn.primary:hover { background: linear-gradient(180deg, #74ebff, #35c6e3); }
.btn.ghost { background: rgba(10, 24, 43, 0.75); }
.btn.danger { color: #ffd7dc; background: rgba(255, 90, 110, 0.18); border-color: rgba(255, 90, 110, 0.58); }
.btn.mini { height: 26px; padding: 0 10px; font-size: 11px; }
.btn:disabled, .btn.primary:disabled { opacity: 0.45; cursor: not-allowed; }
.err { display: flex; align-items: center; justify-content: space-between; padding: 7px 12px; border: 1px solid rgba(255, 90, 110, 0.5); background: rgba(255, 90, 110, 0.08); color: #ff8f9c; font-size: 12px; }
.err button { border: 0; background: transparent; color: #ff8f9c; cursor: pointer; }
.meta-line { display: flex; align-items: center; gap: 8px; height: 22px; font-size: 11px; color: #7d9dc4; }
.meta-line b { color: #dfefff; font-weight: 600; }
.meta-line i { width: 1px; height: 10px; background: rgba(80, 130, 200, 0.32); }
.meta-line .ok { color: #2ee5a0; }
.meta-line .muted { color: #6f8fb6; }
.grow { flex: 1; }
.loading { color: #4f9bc4; }
.audit-filters { display: flex; align-items: center; gap: 8px; }
.inp { height: 30px; padding: 0 10px; color: #cfe3fa; background: rgba(10, 24, 43, 0.9); border: 1px solid rgba(80, 130, 200, 0.35); border-radius: 2px; font-size: 12px; outline: 0; }
.inp:focus { border-color: rgba(57, 214, 246, 0.6); }
.inp.wide { width: 100%; }
.inp.mini { height: 24px; font-size: 11px; }
.inp:disabled { color: #8fb0d8; background: rgba(16, 36, 60, 0.55); cursor: not-allowed; }
.card { border: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.6); min-height: 420px; }
.tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.tbl th { padding: 10px 12px; text-align: left; font-weight: 500; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border-bottom: 1px solid rgba(80, 130, 200, 0.22); white-space: nowrap; }
.tbl td { padding: 9px 12px; border-bottom: 1px solid rgba(80, 130, 200, 0.12); color: #cfe3fa; vertical-align: middle; }
.tbl tbody tr:hover { background: rgba(57, 214, 246, 0.035); }
.mono { font-family: ui-monospace, Menlo, monospace; color: #9fd8ff; }
.dim { color: #8fb0d8; }
.act { color: #39d6f6; }
.ell { max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #8fb0d8; }
.tag { display: inline-block; margin-left: 6px; padding: 0 5px; font-size: 9.5px; font-style: normal; color: #ffc94d; border: 1px solid rgba(255, 176, 32, 0.4); background: rgba(255, 176, 32, 0.08); border-radius: 2px; vertical-align: 1px; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; }
.chips i { font-style: normal; font-size: 10px; color: #9dbcdd; border: 1px solid rgba(80, 130, 200, 0.28); padding: 1px 6px; }
.chips .more { font-size: 10px; color: #39d6f6; padding: 1px 3px; }
.num { color: #eaf7ff; font-weight: 600; }
.role-name { color: #eaf7ff; font-weight: 500; }
.perm-count { display: block; color: #39d6f6; font-size: 11px; margin-bottom: 4px; }
.perm-cell .chips i { color: #8fa9c9; }
.status-btn { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 2px; font-size: 10.5px; cursor: pointer; border: 1px solid transparent; background: transparent; }
.status-btn.on { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.35); background: rgba(46, 229, 160, 0.07); }
.status-btn.off { color: #8fa6be; border-color: rgba(143, 166, 190, 0.35); background: rgba(143, 166, 190, 0.06); }
.status-btn span { width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
.status-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.ops { display: flex; gap: 2px; }
.op { padding: 3px 6px; border: 0; background: transparent; color: #7fc7e8; font-size: 11px; cursor: pointer; border-radius: 2px; white-space: nowrap; }
.op:hover { color: #d9f6ff; background: rgba(57, 214, 246, 0.1); }
.op.danger:hover { color: #ff8f9c; background: rgba(255, 90, 110, 0.12); }
.op:disabled { color: #536f92; cursor: not-allowed; background: transparent; }
.badge { display: inline-block; padding: 1px 7px; border-radius: 2px; font-size: 10.5px; border: 1px solid transparent; }
.st-ok { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.4); background: rgba(46, 229, 160, 0.08); }
.st-warn { color: #ffb020; border-color: rgba(255, 176, 32, 0.4); background: rgba(255, 176, 32, 0.08); }
.st-alarm { color: #ff5a6e; border-color: rgba(255, 90, 110, 0.45); background: rgba(255, 90, 110, 0.1); }
.st-offline { color: #8fa6be; border-color: rgba(143, 166, 190, 0.4); background: rgba(143, 166, 190, 0.08); }
.st-idle { color: #39d6f6; border-color: rgba(57, 214, 246, 0.4); background: rgba(57, 214, 246, 0.08); }
.dot { width: 7px; height: 7px; border-radius: 50%; background: #7d9dc4; display: inline-block; }
.dot-ok { background: #2ee5a0; box-shadow: 0 0 6px rgba(46, 229, 160, 0.55); }
.dot-warn { background: #ffb020; box-shadow: 0 0 6px rgba(255, 176, 32, 0.55); }
.dot-alarm { background: #ff5a6e; box-shadow: 0 0 6px rgba(255, 90, 110, 0.55); }
.dot-offline { background: #8fa6be; }
.dot-idle { background: #39d6f6; box-shadow: 0 0 6px rgba(57, 214, 246, 0.5); }
.dot-none { background: transparent; border: 1px solid #536f92; box-shadow: none; }
.dict { padding: 12px 14px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.14); }
.dict:last-child { border-bottom: 0; }
.dict-h { display: flex; align-items: center; gap: 10px; font-size: 12px; color: #eaf7ff; }
.dict-h b { font-family: ui-monospace, Menlo, monospace; color: #39d6f6; font-weight: 500; }
.dict-h span { font-size: 10.5px; color: #7d9dc4; }
.dict-items { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.dict-item { display: flex; align-items: center; gap: 8px; min-width: 230px; padding: 6px 8px 6px 10px; border: 1px solid rgba(80, 130, 200, 0.18); background: rgba(10, 24, 43, 0.45); }
.dict-item:hover { border-color: rgba(57, 214, 246, 0.38); }
.dict-label { font-size: 11.5px; color: #dfefff; }
.dict-item em { font-style: normal; font-size: 10px; color: #6f8fb6; font-family: ui-monospace, Menlo, monospace; }
.dict-ops { margin-left: auto; display: flex; gap: 1px; }
.empty { padding: 44px 24px; text-align: center; color: #6f8fb6; }
.pager { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #7d9dc4; }
.pager .grow { flex: 1; }
.toast { position: fixed; right: 26px; top: 72px; padding: 9px 16px; background: rgba(46, 229, 160, 0.14); border: 1px solid rgba(46, 229, 160, 0.5); color: #9ff5cd; font-size: 12px; z-index: 300; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); }
/* 弹窗 */
.dlg-mask { position: fixed; inset: 0; z-index: 250; display: flex; align-items: center; justify-content: center; background: rgba(3, 8, 16, 0.66); backdrop-filter: blur(3px); }
.dlg { width: 760px; max-height: calc(100vh - 64px); display: flex; flex-direction: column; border: 1px solid rgba(57, 214, 246, 0.38); background: linear-gradient(180deg, #0d2038, #081728 60%, #071120); box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(57, 214, 246, 0.08) inset; }
.dlg-user, .dlg-role { width: 900px; }
.dlg-role { width: 1000px; }
.dlg-confirm { width: 680px; }
.dlg-h { display: flex; align-items: flex-start; justify-content: space-between; padding: 14px 18px 12px; border-bottom: 1px solid rgba(80, 130, 200, 0.24); background: linear-gradient(90deg, rgba(57, 214, 246, 0.08), transparent); }
.dlg-h b { display: block; font-size: 14px; color: #eaf7ff; letter-spacing: 0.4px; }
.dlg-h small { display: block; margin-top: 4px; font-size: 10.5px; color: #7d9dc4; }
.dlg-close { width: 24px; height: 24px; border: 0; background: transparent; color: #7d9dc4; font-size: 18px; cursor: pointer; line-height: 1; }
.dlg-close:hover { color: #eaf7ff; }
.dlg-body { padding: 16px 18px; overflow: auto; }
.form-err { margin-bottom: 12px; padding: 7px 10px; border: 1px solid rgba(255, 90, 110, 0.48); background: rgba(255, 90, 110, 0.09); color: #ff9aa7; font-size: 11.5px; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 14px; }
.form-grid.one { grid-template-columns: 1fr; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field > span { font-size: 11px; color: #9dbcdd; display: flex; align-items: baseline; gap: 6px; }
.field em { color: #ff7d8c; font-style: normal; }
.field-note { margin-left: auto; font-style: normal; font-size: 10px; color: #4f9bc4; }
.hint { font-style: normal; font-size: 10px; color: #5f7fa4; }
.span2 { grid-column: span 2; }
.seg { display: inline-flex; width: 180px; border: 1px solid rgba(80, 130, 200, 0.35); }
.seg button { flex: 1; height: 30px; border: 0; background: rgba(10, 24, 43, 0.9); color: #7d9dc4; font-size: 11.5px; cursor: pointer; }
.seg button.on { color: #062231; background: linear-gradient(180deg, #4ce1ff, #22b8d8); font-weight: 600; }
.role-pick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.role-opt { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; padding: 9px 10px; border: 1px solid rgba(80, 130, 200, 0.28); background: rgba(10, 24, 43, 0.65); cursor: pointer; text-align: left; }
.role-opt.on { border-color: rgba(57, 214, 246, 0.6); background: rgba(57, 214, 246, 0.1); box-shadow: 0 0 0 1px rgba(57, 214, 246, 0.1) inset; }
.tick { display: inline-flex; width: 13px; height: 13px; align-items: center; justify-content: center; font-size: 9px; border: 1px solid rgba(80, 130, 200, 0.45); color: #2ee5a0; }
.role-opt b { font-size: 11.5px; color: #dfefff; font-weight: 500; }
.role-opt em { font-style: normal; font-size: 10px; color: #6f8fb6; }
.perm-groups { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.perm-group { border: 1px solid rgba(80, 130, 200, 0.22); }
.perm-group header { display: flex; align-items: center; gap: 7px; padding: 7px 9px; cursor: pointer; background: rgba(16, 36, 60, 0.6); }
.perm-group header b { font-size: 11.5px; color: #dfefff; font-weight: 500; }
.perm-group header em { margin-left: auto; font-style: normal; font-size: 10px; color: #6f8fb6; }
.perm-list { display: flex; flex-direction: column; }
.perm-opt { display: flex; align-items: center; gap: 6px; padding: 5px 9px; border: 0; background: transparent; color: #9dbcdd; font-size: 10.5px; text-align: left; cursor: pointer; }
.perm-opt:hover { background: rgba(57, 214, 246, 0.06); }
.perm-opt.on { color: #dfefff; }
.perm-opt em { margin-left: auto; font-style: normal; font-size: 9px; color: #5f7fa4; font-family: ui-monospace, Menlo, monospace; }
.color-pick { display: flex; flex-wrap: wrap; gap: 6px; }
.color-opt { display: flex; align-items: center; gap: 5px; height: 26px; padding: 0 8px; border: 1px solid rgba(80, 130, 200, 0.28); background: rgba(10, 24, 43, 0.65); color: #9dbcdd; font-size: 10px; cursor: pointer; }
.color-opt.on { border-color: #39d6f6; background: rgba(57, 214, 246, 0.12); box-shadow: 0 0 0 1px rgba(57, 214, 246, 0.25) inset, 0 0 8px rgba(57, 214, 246, 0.15); color: #eaf7ff; }
.color-opt em { font-style: normal; }
.dict-preview { display: flex; align-items: center; gap: 10px; padding: 10px; border: 1px dashed rgba(80, 130, 200, 0.28); }
.dict-preview span { font-size: 10.5px; color: #6f8fb6; }
.dict-preview em { font-style: normal; font-size: 10px; color: #6f8fb6; font-family: ui-monospace, Menlo, monospace; }
.pwd-tip { margin: 2px 0 0; font-size: 10.5px; color: #7d9dc4; line-height: 1.6; }
.dlg-f { display: flex; align-items: center; gap: 8px; padding: 11px 18px; border-top: 1px solid rgba(80, 130, 200, 0.22); background: rgba(8, 18, 32, 0.6); }
.dlg-note { flex: 1; font-size: 10.5px; color: #6f8fb6; }
.confirm-text { margin: 4px 0; font-size: 12px; line-height: 1.8; color: #cfe3fa; }

/* LIMS 与中台共享页面，两个 Teleport 遮罩也需要独立的主题入口。 */
.lims { color-scheme: light; color: #334155; }
.lims .head, .lims .head-actions { flex-wrap: wrap; }
.lims .head-actions { max-width: 100%; }
.lims :is(.head-copy b, .meta-line b, .role-name, .dict-h b, .dict-label, .dlg-h b, .role-opt b, .perm-group header b) { color: #0f172a; }
.lims :is(.head-copy p, .meta-line, .muted, .dim, .loading, .empty, .pager, .dict-h span, .dict-item em, .dlg-h small, .field-note, .hint, .role-opt em, .perm-group header em, .perm-opt em, .dict-preview span, .dict-preview em, .pwd-tip, .dlg-note, .clear, .dlg-close, .search-ico, .chips .more) { color: #475569; font-size: 12px; }
.lims :is(.mono, .eyebrow, .act, .num, .perm-count, .op, .tick) { color: #1d4ed8; }
.lims :is(.search, .inp, .btn, .role-opt, .color-opt, .dict-item, .seg button) {
  background: #fff; color: #334155; border-color: #cbd5e1; border-radius: 8px; font-size: 13px;
}
.lims :is(.search, .inp, .btn:not(.mini)) { height: 34px; box-sizing: border-box; max-width: 100%; }
.lims .search input { color: #334155; font-size: 13px; }
.lims .search input::placeholder, .lims .inp::placeholder { color: #64748b; }
.lims .search:focus-within, .lims .inp:focus { border-color: #2563eb; box-shadow: 0 0 0 3px #dbeafe; }
.lims .inp:disabled { color: #64748b; background: #f1f5f9; }
.lims .dlg-close { font-size: 18px; }
.lims .dict-h { color: #334155; }
.lims .btn { font-weight: 600; }
.lims .btn.primary, .lims .seg button.on { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }
.lims .btn.primary:hover { background: #1e40af; }
.lims .btn.danger { color: #fff; background: #b91c1c; border-color: #b91c1c; }
.lims .btn:not(.primary,.danger):enabled:hover, .lims .op:hover, .lims .dlg-close:hover, .lims .perm-opt:hover { color: #1e40af; background: #eff6ff; }
.lims .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: auto; }
.lims .tbl { font-size: 12.5px; }
.lims .tbl th, .lims .perm-group header, .lims .dlg-f { background: #f8fafc; color: #475569; border-color: #e2e8f0; font-weight: 600; }
.lims .tbl td { color: #334155; border-color: #f1f5f9; }
.lims .tbl tbody tr:hover { background: #f8fbff; }
.lims .chips i, .lims .status-btn.off, .lims .st-offline { background: #f1f5f9; color: #475569; border-color: #cbd5e1; border-radius: 5px; }
.lims .perm-cell .chips i, .lims .st-idle { color: #1e40af; background: #eff6ff; border-color: #bfdbfe; }
.lims .status-btn.on, .lims .st-ok, .lims .toast { color: #047857; background: #ecfdf5; border-color: #a7f3d0; }
.lims .meta-line .ok { color: #047857; }
.lims .tag, .lims .st-warn { color: #92400e; background: #fffbeb; }
.lims .op { font-size: 12px; white-space: nowrap; }
.lims .op.danger, .lims .op.danger:hover, .lims :is(.err, .err button, .field em, .form-err, .st-alarm) { color: #b91c1c; }
.lims .op:disabled { color: #94a3b8; background: transparent; }
.lims.dlg-mask { background: rgba(15,23,42,.42); }
.lims .dlg { background: #fff; border: 0; border-radius: 12px; overflow: hidden; max-width: 94vw; box-shadow: 0 20px 60px rgba(15,23,42,.2); }
.lims .dlg-h { background: #fff; border-color: #e2e8f0; }
.lims .dlg-h b { font-size: 17px; }
.lims :is(.field > span, .confirm-text, .perm-opt) { color: #334155; font-size: 12.5px; }
.lims :is(.seg, .perm-group) { border-radius: 8px; border-color: #cbd5e1; overflow: hidden; }
.lims .role-opt.on, .lims .color-opt.on, .lims .perm-opt.on, .lims .dict-item:hover {
  background: #eff6ff; color: #1e40af; border-color: #2563eb; box-shadow: none;
}
</style>
