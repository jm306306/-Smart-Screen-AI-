<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { deviceApi, type CreatedDeviceKey, type DeviceKeyRow } from './device-api';

const keys = ref<DeviceKeyRow[]>([]);
const gateways = ref<Array<{ gatewayId: string; assetCount: number; keyCount: number }>>([]);
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const toast = ref('');

const dlg = ref(false);
const created = ref<CreatedDeviceKey | null>(null);
const form = reactive({ gatewayId: '', name: '' });

const enabledCount = computed(() => keys.value.filter((k) => k.status === 'enabled').length);
const orphanGateways = computed(() => gateways.value.filter((g) => g.keyCount === 0));

onMounted(load);

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const [k, g] = await Promise.all([deviceApi.listKeys(), deviceApi.keyGateways()]);
    keys.value = k.items;
    gateways.value = g.items;
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败';
  } finally {
    loading.value = false;
  }
}

function flash(msg: string) {
  toast.value = msg;
  window.setTimeout(() => { if (toast.value === msg) toast.value = ''; }, 2600);
}

function openCreate() {
  form.gatewayId = orphanGateways.value[0]?.gatewayId ?? gateways.value[0]?.gatewayId ?? '';
  form.name = form.gatewayId ? `${form.gatewayId} 接入凭证` : '';
  created.value = null;
  dlg.value = true;
}

async function submit() {
  if (!form.gatewayId) { error.value = '请选择网关'; return; }
  if (!form.name.trim()) { error.value = '凭证名称不能为空'; return; }
  saving.value = true;
  error.value = '';
  try {
    created.value = await deviceApi.createKey({ gatewayId: form.gatewayId, name: form.name.trim() });
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : '生成失败';
  } finally {
    saving.value = false;
  }
}

async function toggle(k: DeviceKeyRow) {
  try {
    await deviceApi.updateKey(k.id, { status: k.status === 'enabled' ? 'disabled' : 'enabled' });
    flash(k.status === 'enabled' ? '已停用，网关推数会立即被拒' : '已启用');
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : '操作失败';
  }
}

async function remove(k: DeviceKeyRow) {
  if (!window.confirm(`删除凭证「${k.name}」？使用该凭证的网关会立刻推数失败。`)) return;
  try {
    await deviceApi.deleteKey(k.id);
    flash('凭证已删除');
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : '删除失败';
  }
}

async function copyKey() {
  if (!created.value) return;
  try {
    await navigator.clipboard.writeText(created.value.key);
    flash('已复制到剪贴板');
  } catch {
    error.value = '浏览器不允许自动复制，请手动选中';
  }
}

function fmtTime(v: string | null): string {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v).replace('T', ' ');
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
</script>

<template>
  <div class="page">
    <div class="banner">
      <b>每个网关一把独立凭证，走 X-Device-Key 推数，只认自己名下的点位</b>
      <p>
        现场网关没有“人”的账号，不能共用管理员令牌——一台设备被拿走就等于整个后台。凭证只能写读数，不能读台账、改配置；
        库里只存 sha256 与前缀，明文只在生成时显示一次。
      </p>
      <pre class="code">curl -X POST http://&lt;平台&gt;/api/v1/ingest/&lt;pointId&gt; \
  -H "X-Device-Key: dkey_xxx" -H "Content-Type: application/json" \
  -d '{"value":0.62,"quality":"good"}'</pre>
    </div>

    <div v-if="error" class="err">{{ error }}</div>
    <div v-if="toast" class="toast">{{ toast }}</div>

    <div class="toolbar">
      <span class="sum">
        凭证 {{ keys.length }} · 启用 {{ enabledCount }} · 已登记网关 {{ gateways.length }} · 无凭证网关 {{ orphanGateways.length }}
      </span>
      <span class="spacer"></span>
      <button class="btn primary" @click="openCreate">生成凭证</button>
    </div>

    <div class="card">
      <div class="card-h">
        <b>网关凭证</b>
        <span v-if="loading">加载中…</span>
        <span v-else>停用后网关推数立即返回 403</span>
      </div>
      <table class="tbl">
        <thead>
          <tr>
            <th style="width:180px">名称</th>
            <th style="width:150px">绑定网关</th>
            <th style="width:150px">Key 前缀</th>
            <th style="width:88px">状态</th>
            <th style="width:120px">最近使用</th>
            <th style="width:120px">创建</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="k in keys" :key="k.id">
            <td class="nowrap">{{ k.name }}<span class="sub">{{ k.id }}</span></td>
            <td class="mono nowrap">{{ k.gateway_id }}</td>
            <td class="mono nowrap">{{ k.prefix }}…</td>
            <td class="nowrap">
              <span class="badge" :class="k.status === 'enabled' ? 'st-ok' : 'st-offline'">
                {{ k.status === 'enabled' ? '启用' : '停用' }}
              </span>
            </td>
            <td class="dim nowrap">{{ fmtTime(k.last_used) }}</td>
            <td class="dim nowrap">{{ fmtTime(k.created_at) }}<span class="sub">{{ k.created_by || '—' }}</span></td>
            <td class="nowrap">
              <button class="btn mini" @click="toggle(k)">{{ k.status === 'enabled' ? '停用' : '启用' }}</button>
              <button class="btn mini danger" @click="remove(k)">删除</button>
            </td>
          </tr>
          <tr v-if="!keys.length && !loading">
            <td colspan="7" class="empty">还没有凭证。点右上「生成凭证」，选一台网关即可</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="card">
      <div class="card-h"><b>网关登记情况</b><span>来自设备台账里配了 gateway_id 的设备</span></div>
      <table class="tbl">
        <thead>
          <tr><th style="width:220px">网关</th><th style="width:140px">设备数</th><th style="width:140px">已有凭证</th><th>状态</th></tr>
        </thead>
        <tbody>
          <tr v-for="g in gateways" :key="g.gatewayId">
            <td class="mono nowrap">{{ g.gatewayId }}</td>
            <td>{{ g.assetCount }}</td>
            <td>{{ g.keyCount }}</td>
            <td>
              <span class="badge" :class="g.keyCount ? 'st-ok' : 'st-wait'">
                {{ g.keyCount ? '可推数' : '未发凭证，网关无法接入' }}
              </span>
            </td>
          </tr>
          <tr v-if="!gateways.length"><td colspan="4" class="empty">设备台账里还没有登记网关</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="dlg" class="mask" @click.self="dlg = false">
      <div class="dlg">
        <div class="dlg-h">
          <b>{{ created ? '凭证已生成' : '生成网关凭证' }}</b>
          <button class="btn mini" @click="dlg = false">关闭</button>
        </div>

        <template v-if="!created">
          <div class="form">
            <label class="wide">
              <span>绑定网关</span>
              <select v-model="form.gatewayId" @change="form.name = form.gatewayId ? `${form.gatewayId} 接入凭证` : ''">
                <option v-for="g in gateways" :key="g.gatewayId" :value="g.gatewayId">
                  {{ g.gatewayId }}（{{ g.assetCount }} 台设备{{ g.keyCount ? `，已有 ${g.keyCount} 把凭证` : '' }}）
                </option>
              </select>
              <em>凭证只能推这台网关名下设备的点位</em>
            </label>
            <label class="wide">
              <span>凭证名称</span>
              <input v-model="form.name" placeholder="如 1# 泵站网关" />
            </label>
          </div>
          <div class="dlg-foot">
            <p>明文只显示一次；丢了只能重新生成。</p>
            <button class="btn primary" :disabled="saving" @click="submit">{{ saving ? '生成中…' : '生成' }}</button>
          </div>
        </template>

        <template v-else>
          <div class="keybox">
            <p class="warn">这是唯一一次能看到完整密钥的机会，请现在复制到网关配置里。</p>
            <div class="keyline">
              <code>{{ created.key }}</code>
            </div>
            <div class="keymeta">
              网关 <b>{{ created.gatewayId }}</b> · 名称 {{ created.name }} · 前缀 {{ created.prefix }}
            </div>
          </div>
          <div class="dlg-foot">
            <p>{{ created.note }}</p>
            <div>
              <button class="btn" @click="copyKey">复制密钥</button>
              <button class="btn primary" @click="dlg = false">我已保存</button>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; }
.banner { padding: 12px 14px; border: 1px solid rgba(46, 229, 160, 0.32); background: rgba(46, 229, 160, 0.05); }
.banner b { font-size: 13px; color: #9ff0cd; }
.banner p { margin: 6px 0 0; font-size: 11.5px; color: #8fb0a6; line-height: 1.7; }
.code { margin: 10px 0 0; padding: 8px 10px; font-size: 10.5px; line-height: 1.7; color: #9fd8ff; background: rgba(4, 14, 24, 0.8); border: 1px solid rgba(80, 130, 200, 0.28); white-space: pre-wrap; }
.err { padding: 8px 12px; border: 1px solid rgba(255, 90, 110, 0.5); color: #ff8f9c; font-size: 12px; }
.toast { position: fixed; right: 22px; top: 72px; z-index: 120; padding: 8px 14px; font-size: 12px; color: #2ee5a0; border: 1px solid rgba(46, 229, 160, 0.5); background: rgba(8, 30, 24, 0.92); }

.toolbar { display: flex; align-items: center; gap: 8px; }
.spacer { flex: 1; }
.sum { font-size: 11px; color: #7d9dc4; }

.card { border: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.6); }
.card-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.2); font-size: 13px; }
.card-h span { font-size: 11px; color: #7d9dc4; }

.tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.tbl th { padding: 9px 10px; text-align: left; font-weight: 500; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border-bottom: 1px solid rgba(80, 130, 200, 0.22); }
.tbl td { padding: 8px 10px; border-bottom: 1px solid rgba(80, 130, 200, 0.12); color: #cfe3fa; vertical-align: top; }
.tbl td:last-child { white-space: nowrap; }
.mono { font-family: ui-monospace, Menlo, monospace; color: #9fd8ff; }
.sub { display: block; font-size: 9.5px; color: #6f8fb6; margin-top: 2px; font-weight: 400; }
.dim { color: #7d9dc4; }
.nowrap { white-space: nowrap; }
.badge { display: inline-block; padding: 1px 6px; border-radius: 2px; font-size: 10px; border: 1px solid transparent; white-space: nowrap; }
.st-ok { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.4); background: rgba(46, 229, 160, 0.08); }
.st-wait { color: #ffb020; border-color: rgba(255, 176, 32, 0.4); background: rgba(255, 176, 32, 0.08); }
.st-offline { color: #8fa6be; border-color: rgba(143, 166, 190, 0.4); background: rgba(143, 166, 190, 0.08); }
.empty { padding: 24px; text-align: center; color: #6f8fb6; font-size: 11.5px; }

.btn { height: 26px; padding: 0 10px; color: #cfe3fa; background: rgba(28, 60, 96, 0.6); border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 2px; font-size: 11px; cursor: pointer; }
.btn.mini { height: 22px; font-size: 10px; padding: 0 7px; margin-right: 4px; }
.btn.primary { height: 28px; color: #04121c; background: #39d6f6; border-color: #39d6f6; }
.btn.primary:disabled { opacity: 0.6; cursor: default; }
.btn.danger { color: #ff8f9c; border-color: rgba(255, 90, 110, 0.45); }

.mask { position: fixed; inset: 0; background: rgba(2, 8, 16, 0.68); display: flex; align-items: center; justify-content: center; z-index: 90; }
.dlg { width: 640px; max-height: 92vh; overflow: auto; background: #0c1e34; border: 1px solid rgba(57, 214, 246, 0.4); }
.dlg-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.25); font-size: 13px; }
.form { display: grid; gap: 10px 14px; padding: 14px; }
.form label { display: flex; flex-direction: column; gap: 4px; }
.form label > span { font-size: 10.5px; color: #8fb0d8; }
.form input, .form select { height: 28px; padding: 0 8px; font-size: 11.5px; color: #cfe3fa; background: rgba(6, 18, 32, 0.9); border: 1px solid rgba(80, 130, 200, 0.4); border-radius: 2px; outline: none; }
.form em { font-style: normal; font-size: 9.5px; color: #6f8fb6; }
.dlg-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-top: 1px solid rgba(80, 130, 200, 0.2); }
.dlg-foot p { margin: 0; font-size: 10px; color: #6f8fb6; }

.keybox { padding: 14px; }
.keybox .warn { margin: 0 0 10px; font-size: 11.5px; color: #ffb020; }
.keyline { padding: 12px; background: rgba(4, 14, 24, 0.9); border: 1px dashed rgba(57, 214, 246, 0.5); }
.keyline code { font-family: ui-monospace, Menlo, monospace; font-size: 12.5px; color: #7ff0c0; word-break: break-all; user-select: all; }
.keymeta { margin-top: 8px; font-size: 10.5px; color: #7d9dc4; }
</style>
