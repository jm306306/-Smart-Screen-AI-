<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { deviceApi, type DeviceMeta, type DeviceRow, type PointRow } from './device-api';

const route = useRoute();
const mode = computed<'assets' | 'points'>(() => (route.path.endsWith('/points') ? 'points' : 'assets'));

const meta = ref<DeviceMeta>({ protocols: [], assetStatus: [], dataTypes: [], freshMs: 300000 });
const sites = ref<Array<{ id: string; name: string }>>([]);
const assets = ref<DeviceRow[]>([]);
const allPoints = ref<PointRow[]>([]);
const detail = ref<(DeviceRow & { points: PointRow[] }) | null>(null);
const selectedId = ref('');

const keyword = ref('');
const siteFilter = ref('');
const only = ref<'' | 'offline' | 'unmapped'>('');
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const toast = ref('');

const deviceDlg = ref(false);
const deviceMode = ref<'create' | 'edit'>('create');
const pointDlg = ref(false);
const editingPointId = ref('');

const deviceForm = reactive({
  siteId: '', name: '', code: '', assetType: 'pump', vendor: '', model: '',
  protocol: 'modbus-tcp', gatewayId: '', ip: '', status: 'offline',
});
const pointForm = reactive({
  name: '', metric: '', unit: '', dataType: 'float', protocol: 'modbus-tcp',
  address: '', sampling: 5000, normalMin: '' as string | number, normalMax: '' as string | number,
  precision: 2, params: '', enabled: true,
});

const PROTOCOL_HINT: Record<string, string> = {
  'modbus-rtu': '串口，填 从站号:寄存器（如 1:40001）',
  'modbus-tcp': '填 寄存器地址（如 40001），参数里写 slave/scale',
  opcua: '填 NodeId（如 ns=2;s=Device1.Temp）',
  s7: '填 DB 地址（如 DB1.DBD0）',
  iec104: '填 信息体地址（如 0x4001）',
  dlt645: '填 数据标识（如 02010100）',
  mqtt: '填 topic（如 plant/pump1/pressure）',
  http: '填 相对路径或 JSON 字段路径',
  manual: '手工录入，不需要现场地址',
};

const protocolHint = computed(() => PROTOCOL_HINT[pointForm.protocol] ?? '');

const filteredAssets = computed(() => {
  const rank = (a: DeviceRow) => (a.online ? 0 : a.linked ? 1 : 2);
  return assets.value
    .filter((a) => {
      if (only.value === 'offline' && a.online) return false;
      if (only.value === 'unmapped' && a.point_count > 0 && a.point_count === a.point_enabled) return false;
      return true;
    })
    .slice()
    .sort((x, y) => rank(x) - rank(y) || x.name.localeCompare(y.name, 'zh'));
});

const filteredPoints = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return allPoints.value.filter((p) => {
    if (only.value === 'unmapped' && p.mapped) return false;
    if (only.value === 'offline' && p.fresh) return false;
    if (!kw) return true;
    return [p.name, p.code, p.metric, p.address, p.asset_name, p.id]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(kw));
  });
});

const summary = computed(() => {
  const total = assets.value.length;
  const online = assets.value.filter((a) => a.online).length;
  const points = assets.value.reduce((s, a) => s + a.point_count, 0);
  const mapped = allPoints.value.filter((p) => p.mapped).length;
  return { total, online, points, mapped };
});

watch(() => route.path, () => { load(); });
onMounted(load);

async function load() {
  loading.value = true;
  error.value = '';
  try {
    if (!meta.value.protocols.length) meta.value = await deviceApi.meta();
    if (!sites.value.length) sites.value = (await deviceApi.sites()).items;
    const [dev, pts] = await Promise.all([
      deviceApi.listAssets({ siteId: siteFilter.value || undefined, keyword: keyword.value.trim() || undefined }),
      deviceApi.listPoints({ keyword: mode.value === 'points' ? keyword.value.trim() || undefined : undefined }),
    ]);
    assets.value = dev.items;
    allPoints.value = pts.items;
    if (mode.value === 'assets') {
      const keep = detail.value && assets.value.some((a) => a.id === detail.value?.id) ? detail.value.id : assets.value[0]?.id;
      if (keep) await select(keep);
      else detail.value = null;
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '加载失败';
  } finally {
    loading.value = false;
  }
}

async function select(id: string) {
  if (!id) return;
  selectedId.value = id;
  try {
    detail.value = await deviceApi.getAsset(id);
  } catch (e) {
    error.value = e instanceof Error ? e.message : '读取设备失败';
  }
}

function flash(msg: string) {
  toast.value = msg;
  window.setTimeout(() => { if (toast.value === msg) toast.value = ''; }, 2600);
}

function openCreateDevice() {
  Object.assign(deviceForm, {
    siteId: sites.value[0]?.id ?? '', name: '', code: '', assetType: '', vendor: '', model: '',
    protocol: 'modbus-tcp', gatewayId: '', ip: '', status: 'offline',
  });
  deviceMode.value = 'create';
  deviceDlg.value = true;
}

function openEditDevice() {
  const d = detail.value;
  if (!d) return;
  Object.assign(deviceForm, {
    siteId: d.site_id, name: d.name, code: d.code ?? '', assetType: d.asset_type ?? '',
    vendor: d.vendor ?? '', model: d.model ?? '', protocol: d.protocol ?? 'modbus-tcp',
    gatewayId: d.gateway_id ?? '', ip: d.ip ?? '', status: d.status,
  });
  deviceMode.value = 'edit';
  deviceDlg.value = true;
}

async function saveDevice() {
  if (!deviceForm.name.trim()) { error.value = '设备名称不能为空'; return; }
  if (!deviceForm.siteId) { error.value = '请选择站点'; return; }
  saving.value = true;
  error.value = '';
  try {
    const body = { ...deviceForm };
    if (deviceMode.value === 'edit' && detail.value) {
      await deviceApi.updateAsset(detail.value.id, body);
      deviceDlg.value = false;
      flash('设备信息已更新');
      await load();
      await select(detail.value.id);
    } else {
      const created = await deviceApi.createAsset(body);
      deviceDlg.value = false;
      flash(`已新增设备「${created.name}」`);
      await load();
      await select(created.id);
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

async function removeDevice(d: DeviceRow) {
  if (!window.confirm(`删除设备「${d.name}」将同时删除其 ${d.point_count} 个测点与历史读数，确认？`)) return;
  try {
    const r = await deviceApi.deleteAsset(d.id);
    flash(`已删除设备，连带清理 ${r.removedPoints} 个测点`);
    detail.value = null;
    await load();
  } catch (e) {
    error.value = e instanceof Error ? e.message : '删除失败';
  }
}

function openCreatePoint() {
  if (!detail.value) { error.value = '先选一台设备'; return; }
  editingPointId.value = '';
  Object.assign(pointForm, {
    name: '', metric: '', unit: '', dataType: 'float', protocol: detail.value.protocol ?? 'modbus-tcp',
    address: '', sampling: 5000, normalMin: '', normalMax: '', precision: 2, params: '', enabled: true,
  });
  pointDlg.value = true;
}

function openEditPoint(p: PointRow) {
  editingPointId.value = p.id;
  Object.assign(pointForm, {
    name: p.name, metric: p.metric, unit: p.unit ?? '', dataType: p.data_type,
    protocol: p.protocol ?? 'modbus-tcp', address: p.address ?? '', sampling: p.sampling ?? 5000,
    normalMin: p.normal_min ?? '', normalMax: p.normal_max ?? '', precision: p.precision_ ?? 2,
    params: p.params ?? '', enabled: p.enabled === 1,
  });
  pointDlg.value = true;
}

async function savePoint() {
  if (!pointForm.name.trim()) { error.value = '测点名称不能为空'; return; }
  if (!pointForm.metric.trim()) { error.value = '指标（metric）不能为空'; return; }
  if (!detail.value) return;
  saving.value = true;
  error.value = '';
  try {
    let params: unknown = undefined;
    if (pointForm.params.trim()) {
      try {
        params = JSON.parse(pointForm.params);
      } catch {
        throw new Error('采集参数必须是合法 JSON');
      }
    }
    const body: Record<string, unknown> = {
      name: pointForm.name.trim(),
      metric: pointForm.metric.trim(),
      unit: pointForm.unit.trim() || undefined,
      dataType: pointForm.dataType,
      protocol: pointForm.protocol,
      address: pointForm.address.trim(),
      sampling: Number(pointForm.sampling) || 5000,
      precision: Number(pointForm.precision) || 2,
      enabled: pointForm.enabled,
      normalMin: pointForm.normalMin === '' ? null : Number(pointForm.normalMin),
      normalMax: pointForm.normalMax === '' ? null : Number(pointForm.normalMax),
    };
    if (params !== undefined) body.params = params;

    if (editingPointId.value) {
      await deviceApi.updatePoint(editingPointId.value, body);
      flash('测点已更新');
    } else {
      await deviceApi.createPoint(detail.value.id, body);
      flash('测点已新增');
    }
    pointDlg.value = false;
    await load();
    await select(detail.value.id);
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

async function togglePoint(p: PointRow) {
  try {
    await deviceApi.updatePoint(p.id, { enabled: p.enabled !== 1 });
    flash(p.enabled === 1 ? '已停止采集' : '已启用采集');
    await load();
    if (detail.value) await select(detail.value.id);
  } catch (e) {
    error.value = e instanceof Error ? e.message : '操作失败';
  }
}

async function removePoint(p: PointRow) {
  if (!window.confirm(`删除测点「${p.name}」及其历史读数？`)) return;
  try {
    await deviceApi.deletePoint(p.id);
    flash('测点已删除');
    await load();
    if (detail.value) await select(detail.value.id);
  } catch (e) {
    error.value = e instanceof Error ? e.message : '删除失败';
  }
}

/** 联调用：模拟网关回填一个值，验证「台账→映射→最近值→大屏」链路 */
async function mockPush(p: PointRow) {
  const base = p.normal_min ?? 0;
  const span = p.normal_max !== null && p.normal_min !== null ? p.normal_max - p.normal_min : 10;
  const value = Number((base + span * (0.4 + Math.random() * 0.8)).toFixed(p.precision_ ?? 2));
  try {
    const r = await deviceApi.pushReading(p.id, value);
    flash(`已回填 ${value}${p.unit ?? ''}${r.overLimit ? '（越限）' : ''}`);
    await load();
    if (detail.value) await select(detail.value.id);
  } catch (e) {
    error.value = e instanceof Error ? e.message : '回填失败';
  }
}

/** 量程展示：0~0 这类占位当作「未配阈值」，不显示成有效区间 */
function rangeText(p: PointRow): string {
  if (p.normal_min === null && p.normal_max === null) return '—';
  if (p.normal_min !== null && p.normal_max !== null && p.normal_min >= p.normal_max) return '—';
  return `${p.normal_min ?? '—'} ~ ${p.normal_max ?? '—'}`;
}

function fmt(v: number | null, p?: PointRow | null): string {
  if (v === null || v === undefined) return '—';
  const digits = p?.precision_ ?? 2;
  return Number(v).toFixed(digits);
}

function fmtTime(v: string | null): string {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v).replace('T', ' ');
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function pointState(p: PointRow): { text: string; cls: string } {
  if (p.enabled !== 1) return { text: '已停采', cls: 'st-offline' };
  if (!p.address) return { text: '未映射', cls: 'st-wait' };
  if (!p.last_ts) return { text: '待数据', cls: 'st-offline' };
  if (!p.fresh) return { text: '不新鲜', cls: 'st-wait' };
  const hasRange = p.normal_min !== null && p.normal_max !== null && p.normal_min < p.normal_max;
  if (hasRange && p.last_value !== null && p.last_value! < p.normal_min!) return { text: '低于下限', cls: 'st-err' };
  if (hasRange && p.last_value !== null && p.last_value! > p.normal_max!) return { text: '超上限', cls: 'st-err' };
  if (!hasRange && (p.normal_min !== null || p.normal_max !== null)) {
    if (p.normal_min !== null && p.last_value !== null && p.last_value < p.normal_min) return { text: '低于下限', cls: 'st-err' };
    if (p.normal_max !== null && p.last_value !== null && p.last_value > p.normal_max) return { text: '超上限', cls: 'st-err' };
  }
  return { text: '正常', cls: 'st-ok' };
}
</script>

<template>
  <div class="page">
    <div class="banner">
      <b>设备台账与点位映射：现场协议在边缘网关落地，平台只保存台账、映射与最近值</b>
      <p>
        网关读一次 Modbus / OPC UA / S7，把值推到 <code>POST /api/v1/points/:id/reading</code>，大屏即可实时。
        没配「协议地址」的测点只能靠演示数据，不会进真实采集。
        现场网关用「网关凭证」签发的 X-Device-Key 推数，只能写自己网关下的点位；后台「回填」仍走管理员会话。
      </p>
    </div>

    <div v-if="error" class="err">{{ error }}</div>
    <div v-if="toast" class="toast">{{ toast }}</div>

    <div class="toolbar">
      <select v-model="siteFilter" class="sel" @change="load">
        <option value="">全部站点</option>
        <option v-for="s in sites" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select>
      <input v-model="keyword" class="kw" :placeholder="mode === 'points' ? '搜测点 / 地址 / 指标' : '搜设备名 / 编码 / IP'" @keyup.enter="load" />
      <button class="btn" @click="load">查询</button>
      <div class="seg">
        <button class="sg" :class="{ on: only === '' }" @click="only = ''">全部</button>
        <button class="sg" :class="{ on: only === 'offline' }" @click="only = 'offline'">离线</button>
        <button class="sg" :class="{ on: only === 'unmapped' }" @click="only = 'unmapped'">未映射</button>
      </div>
      <span class="spacer"></span>
      <span class="sum">
        设备 {{ summary.total }} · 在线 {{ summary.online }} · 测点 {{ summary.points }} · 已映射 {{ summary.mapped }}
      </span>
      <button v-if="mode === 'assets'" class="btn primary" @click="openCreateDevice">新增设备</button>
    </div>

    <!-- 设备台账 -->
    <div v-if="mode === 'assets'" class="split">
      <div class="col-left">
        <div v-for="a in filteredAssets" :key="a.id" class="dev" :class="{ on: a.id === selectedId }" @click="select(a.id)">
          <div class="dev-top">
            <span class="dot" :class="a.online ? 'ok' : a.linked ? 'warn' : 'off'"></span>
            <b class="dev-name">{{ a.name }}</b>
            <span class="mono">{{ a.code || a.id }}</span>
          </div>
          <div class="dev-meta">
            <span>{{ a.site_name }}</span>
            <span v-if="!a.linked" class="chip warn">未接入</span>
            <span class="chip">{{ a.protocol || '未配协议' }}</span>
            <span v-if="a.gateway_id" class="chip">{{ a.gateway_id }}</span>
          </div>
          <div class="dev-meta">
            <span>测点 {{ a.point_count }}</span>
            <span :class="a.point_fresh > 0 ? 'txt-ok' : 'txt-dim'">有数据 {{ a.point_fresh }}</span>
            <span class="txt-dim">心跳 {{ fmtTime(a.heartbeatAt) }}</span>
          </div>
        </div>
        <div v-if="!filteredAssets.length" class="empty">没有符合条件的设备</div>
      </div>

      <div class="col-right">
        <div v-if="!detail" class="empty big">左侧选一台设备</div>
        <template v-else>
          <div class="card">
            <div class="card-h">
              <b>{{ detail.name }}</b>
              <div class="acts">
                <button class="btn mini" :disabled="!detail.points.length" @click="detail.points[0] && mockPush(detail.points[0])">回填首点</button>
                <button class="btn mini" @click="openEditDevice">编辑</button>
                <button class="btn mini danger" @click="removeDevice(detail)">删除</button>
              </div>
            </div>
            <div class="meta">
              <div><span>站点</span><b>{{ detail.site_name }}</b></div>
              <div><span>类型 / 厂商</span><b>{{ detail.asset_type || '—' }} · {{ detail.vendor || '—' }}</b></div>
              <div><span>接入协议</span><b>{{ detail.protocol || '未配置' }}</b></div>
              <div><span>网关 / 地址</span><b>{{ detail.gateway_id || '—' }} · {{ detail.ip || '—' }}</b></div>
              <div><span>在线</span><b :class="detail.online ? 'txt-ok' : 'txt-dim'">{{ detail.online ? '在线' : '离线' }}</b></div>
              <div><span>最后心跳</span><b>{{ fmtTime(detail.heartbeatAt) }}</b></div>
            </div>
          </div>

          <div class="card">
            <div class="card-h">
              <b>测点映射</b>
              <div class="acts">
                <span class="hint">{{ detail.points.length }} 个 · 已映射 {{ detail.points.filter((p) => p.mapped).length }}</span>
                <button class="btn mini primary" @click="openCreatePoint">新增测点</button>
              </div>
            </div>
            <table class="tbl">
              <thead>
                <tr>
                  <th style="width:104px">测点</th>
                  <th style="width:86px">指标</th>
                  <th style="width:132px">协议地址</th>
                  <th style="width:112px">量程</th>
                  <th style="width:92px">最近值</th>
                  <th style="width:80px">状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in detail.points" :key="p.id">
                  <td class="nowrap">{{ p.name }}<span v-if="p.code" class="sub">{{ p.code }}</span></td>
                  <td class="mono nowrap">{{ p.metric }}<span v-if="p.unit" class="sub">{{ p.unit }}</span></td>
                  <td class="mono nowrap">
                    <span :class="{ 'txt-warn': !p.mapped }">{{ p.address || '未映射' }}</span>
                    <span v-if="p.protocol" class="sub">{{ p.protocol }}</span>
                  </td>
                  <td class="nowrap">
                    {{ rangeText(p) }}
                    <span class="sub">{{ p.sampling ? `${p.sampling}ms` : '无采样' }}</span>
                  </td>
                  <td class="nowrap">
                    <b :class="{ 'txt-err': pointState(p).cls === 'st-err' }">{{ fmt(p.last_value, p) }}</b>
                    <span class="sub">{{ fmtTime(p.last_ts) }}</span>
                  </td>
                  <td class="nowrap"><span class="badge" :class="pointState(p).cls">{{ pointState(p).text }}</span></td>
                  <td>
                    <button class="btn mini" @click="mockPush(p)">回填</button>
                    <button class="btn mini" @click="openEditPoint(p)">编辑</button>
                    <button class="btn mini" @click="togglePoint(p)">{{ p.enabled === 1 ? '停采' : '启用' }}</button>
                    <button class="btn mini danger" @click="removePoint(p)">删除</button>
                  </td>
                </tr>
                <tr v-if="!detail.points.length"><td colspan="7" class="empty">该设备还没有测点，先「新增测点」把现场地址配上</td></tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </div>

    <!-- 全量点位映射 -->
    <div v-if="mode === 'points'" class="card">
      <div class="card-h">
        <b>全部点位映射</b>
        <span>{{ filteredPoints.length }} / {{ allPoints.length }} 个测点 · 未映射 {{ allPoints.filter((p) => !p.mapped).length }}</span>
      </div>
      <table class="tbl">
        <thead>
          <tr>
            <th style="width:150px">设备</th>
            <th style="width:110px">测点</th>
            <th style="width:96px">指标</th>
            <th style="width:150px">协议 / 地址</th>
            <th style="width:112px">量程</th>
            <th style="width:96px">最近值</th>
            <th style="width:84px">状态</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in filteredPoints" :key="p.id">
            <td class="nowrap">{{ p.asset_name }}<span class="sub">{{ p.asset_id }}</span></td>
            <td class="nowrap">{{ p.name }}<span v-if="p.code" class="sub">{{ p.code }}</span></td>
            <td class="mono nowrap">{{ p.metric }}<span v-if="p.unit" class="sub">{{ p.unit }}</span></td>
            <td class="mono nowrap">
              <span class="sub">{{ p.protocol || '未配置' }}</span>
              <span :class="{ 'txt-warn': !p.mapped }">{{ p.address || '未映射' }}</span>
            </td>
            <td class="nowrap">{{ rangeText(p) }}<span class="sub">{{ p.sampling ? `${p.sampling}ms` : '无采样' }}</span></td>
            <td class="nowrap">
              <b :class="{ 'txt-err': pointState(p).cls === 'st-err' }">{{ fmt(p.last_value, p) }}</b>
              <span class="sub">{{ fmtTime(p.last_ts) }}</span>
            </td>
            <td class="nowrap"><span class="badge" :class="pointState(p).cls">{{ pointState(p).text }}</span></td>
            <td><button class="btn mini" @click="select(p.asset_id).then(() => openEditPoint(p))">编辑</button></td>
          </tr>
          <tr v-if="!filteredPoints.length"><td colspan="8" class="empty">没有符合条件的测点</td></tr>
        </tbody>
      </table>
    </div>

    <!-- 设备弹窗 -->
    <div v-if="deviceDlg" class="mask" @click.self="deviceDlg = false">
      <div class="dlg">
        <div class="dlg-h"><b>{{ deviceMode === 'edit' ? '编辑设备' : '新增设备' }}</b>
          <button class="btn mini" @click="deviceDlg = false">关闭</button>
        </div>
        <div class="form">
          <label><span>站点</span><select v-model="deviceForm.siteId"><option v-for="s in sites" :key="s.id" :value="s.id">{{ s.name }}</option></select></label>
          <label><span>设备名称</span><input v-model="deviceForm.name" placeholder="如 1# 循环水泵" /></label>
          <label><span>设备编码</span><input v-model="deviceForm.code" placeholder="P-1001" /></label>
          <label><span>设备类型</span><input v-model="deviceForm.assetType" placeholder="pump / plc / meter / camera" /></label>
          <label><span>厂商</span><input v-model="deviceForm.vendor" placeholder="格兰富" /></label>
          <label><span>型号</span><input v-model="deviceForm.model" placeholder="CR15-5" /></label>
          <label><span>接入协议</span>
            <select v-model="deviceForm.protocol">
              <option v-for="p in meta.protocols" :key="p" :value="p">{{ p }}</option>
            </select>
          </label>
          <label><span>所属网关</span><input v-model="deviceForm.gatewayId" placeholder="GW-EDGE-01" /></label>
          <label><span>IP / 端口</span><input v-model="deviceForm.ip" placeholder="192.168.10.21:502" /></label>
          <label><span>台账状态</span>
            <select v-model="deviceForm.status">
              <option v-for="s in meta.assetStatus" :key="s" :value="s">{{ s }}</option>
            </select>
          </label>
        </div>
        <div class="dlg-foot">
          <p>在线状态以网关心跳为准，台账状态仅在没有心跳时兜底。</p>
          <button class="btn primary" :disabled="saving" @click="saveDevice">{{ saving ? '保存中…' : deviceMode === 'edit' ? '保存' : '创建' }}</button>
        </div>
      </div>
    </div>

    <!-- 测点弹窗 -->
    <div v-if="pointDlg" class="mask" @click.self="pointDlg = false">
      <div class="dlg">
        <div class="dlg-h"><b>{{ editingPointId ? '编辑测点' : '新增测点' }}</b>
          <button class="btn mini" @click="pointDlg = false">关闭</button>
        </div>
        <div class="form">
          <label><span>测点名称</span><input v-model="pointForm.name" placeholder="出口压力" /></label>
          <label><span>指标</span><input v-model="pointForm.metric" placeholder="pressure / level / temperature / power" /></label>
          <label><span>单位</span><input v-model="pointForm.unit" placeholder="MPa" /></label>
          <label><span>数据类型</span>
            <select v-model="pointForm.dataType"><option v-for="t in meta.dataTypes" :key="t" :value="t">{{ t }}</option></select>
          </label>
          <label><span>接入协议</span>
            <select v-model="pointForm.protocol"><option v-for="p in meta.protocols" :key="p" :value="p">{{ p }}</option></select>
          </label>
          <label class="wide"><span>协议地址</span><input v-model="pointForm.address" :placeholder="protocolHint" /><em>{{ protocolHint }}</em></label>
          <label><span>采样周期(ms)</span><input v-model.number="pointForm.sampling" type="number" min="200" step="100" /></label>
          <label><span>小数位</span><input v-model.number="pointForm.precision" type="number" min="0" max="6" /></label>
          <label><span>正常下限</span><input v-model="pointForm.normalMin" placeholder="留空表示不判下限" /></label>
          <label><span>正常上限</span><input v-model="pointForm.normalMax" placeholder="留空表示不判上限" /></label>
          <label class="wide"><span>采集参数(JSON)</span><input v-model="pointForm.params" placeholder='{"slave":1,"scale":0.01,"offset":0}' /></label>
          <label class="wide inline"><input v-model="pointForm.enabled" type="checkbox" /><span>启用采集</span></label>
        </div>
        <div class="dlg-foot">
          <p>越限判定用「正常上下限」；地址为空表示还没接入现场，只用于演示或手工录入。</p>
          <button class="btn primary" :disabled="saving" @click="savePoint">{{ saving ? '保存中…' : '保存' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; }
.banner { padding: 12px 14px; border: 1px solid rgba(46, 229, 160, 0.32); background: rgba(46, 229, 160, 0.05); }
.banner b { font-size: 13px; color: #9ff0cd; }
.banner p { margin: 6px 0 0; font-size: 11.5px; color: #8fb0a6; line-height: 1.7; }
.banner code { color: #9fd8ff; font-family: ui-monospace, Menlo, monospace; }
.err { padding: 8px 12px; border: 1px solid rgba(255, 90, 110, 0.5); color: #ff8f9c; font-size: 12px; }
.toast { position: fixed; right: 22px; top: 72px; z-index: 120; padding: 8px 14px; font-size: 12px; color: #2ee5a0; border: 1px solid rgba(46, 229, 160, 0.5); background: rgba(8, 30, 24, 0.92); }

.toolbar { display: flex; align-items: center; gap: 8px; }
.sel, .kw { height: 28px; padding: 0 8px; font-size: 11.5px; color: #cfe3fa; background: rgba(6, 18, 32, 0.9); border: 1px solid rgba(80, 130, 200, 0.4); border-radius: 2px; outline: none; }
.kw { width: 220px; }
.spacer { flex: 1; }
.sum { font-size: 11px; color: #7d9dc4; }
.seg { display: flex; }
.sg { height: 28px; padding: 0 10px; font-size: 11px; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border: 1px solid rgba(80, 130, 200, 0.35); cursor: pointer; }
.sg + .sg { border-left: none; }
.sg.on { color: #04121c; background: #39d6f6; border-color: #39d6f6; }

.split { display: grid; grid-template-columns: 360px 1fr; gap: 12px; align-items: start; }
.col-left { display: flex; flex-direction: column; gap: 8px; max-height: 74vh; overflow: auto; padding-right: 2px; }
.dev { padding: 10px 12px; border: 1px solid rgba(80, 130, 200, 0.22); background: rgba(8, 18, 32, 0.55); cursor: pointer; display: flex; flex-direction: column; gap: 5px; }
.dev:hover { border-color: rgba(57, 214, 246, 0.5); }
.dev.on { border-color: #39d6f6; background: rgba(57, 214, 246, 0.08); }
.dev-top { display: flex; align-items: center; gap: 7px; }
.dev-name { font-size: 12.5px; color: #eaf7ff; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dev-top .mono { margin-left: auto; font-size: 10px; color: #6f8fb6; }
.dev-meta { display: flex; flex-wrap: wrap; gap: 8px; font-size: 10.5px; color: #7d9dc4; }
.dot { width: 6px; height: 6px; border-radius: 50%; flex: 0 0 6px; }
.dot.ok { background: #2ee5a0; box-shadow: 0 0 6px rgba(46, 229, 160, 0.8); }
.dot.off { background: #6f8fb6; }
.dot.warn { background: #ffb020; box-shadow: 0 0 6px rgba(255, 176, 32, 0.7); }
.chip.warn { color: #ffb020; border-color: rgba(255, 176, 32, 0.45); }
.chip { padding: 0 5px; font-size: 9.5px; color: #9fd8ff; border: 1px solid rgba(57, 214, 246, 0.3); }

.card { border: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.6); margin-bottom: 12px; }
.card-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.2); font-size: 13px; }
.card-h span { font-size: 11px; color: #7d9dc4; }
.acts { display: flex; align-items: center; gap: 6px; }
.hint { font-size: 10.5px; color: #7d9dc4; }
.meta { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; padding: 12px 14px; }
.meta span { display: block; font-size: 10px; color: #7d9dc4; margin-bottom: 3px; }
.meta b { font-size: 12px; color: #cfe3fa; font-weight: 500; }

.tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.tbl th { padding: 9px 10px; text-align: left; font-weight: 500; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border-bottom: 1px solid rgba(80, 130, 200, 0.22); }
.tbl td { padding: 8px 10px; border-bottom: 1px solid rgba(80, 130, 200, 0.12); color: #cfe3fa; }
.tbl td { vertical-align: top; }
.tbl td:last-child { white-space: nowrap; }
.nowrap { white-space: nowrap; }
.mono { font-family: ui-monospace, Menlo, monospace; color: #9fd8ff; }
.sub { display: block; font-size: 9.5px; color: #6f8fb6; margin-top: 2px; font-weight: 400; }
.dim { color: #7d9dc4; }
.badge { display: inline-block; padding: 1px 6px; border-radius: 2px; font-size: 10px; border: 1px solid transparent; white-space: nowrap; }
.st-ok { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.4); background: rgba(46, 229, 160, 0.08); }
.st-offline { color: #8fa6be; border-color: rgba(143, 166, 190, 0.4); background: rgba(143, 166, 190, 0.08); }
.st-err { color: #ff8f9c; border-color: rgba(255, 90, 110, 0.45); background: rgba(255, 90, 110, 0.08); }
.st-wait { color: #ffb020; border-color: rgba(255, 176, 32, 0.4); background: rgba(255, 176, 32, 0.08); }
.txt-ok { color: #2ee5a0; }
.txt-dim { color: #6f8fb6; }
.txt-err { color: #ff8f9c; }
.txt-warn { color: #ffb020; }

.btn { height: 26px; padding: 0 10px; color: #cfe3fa; background: rgba(28, 60, 96, 0.6); border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 2px; font-size: 11px; cursor: pointer; }
.btn.mini { height: 22px; font-size: 10px; padding: 0 7px; margin-right: 4px; }
.btn.primary { height: 28px; color: #04121c; background: #39d6f6; border-color: #39d6f6; }
.btn.primary:disabled { opacity: 0.6; cursor: default; }
.btn.danger { color: #ff8f9c; border-color: rgba(255, 90, 110, 0.45); }
.empty { padding: 24px; text-align: center; color: #6f8fb6; font-size: 11.5px; }
.empty.big { padding: 80px 0; }

.mask { position: fixed; inset: 0; background: rgba(2, 8, 16, 0.68); display: flex; align-items: center; justify-content: center; z-index: 90; }
.dlg { width: 720px; max-height: 92vh; overflow: auto; background: #0c1e34; border: 1px solid rgba(57, 214, 246, 0.4); }
.dlg-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.25); font-size: 13px; }
.form { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; padding: 14px; }
.form label { display: flex; flex-direction: column; gap: 4px; }
.form label > span { font-size: 10.5px; color: #8fb0d8; }
.form label.wide { grid-column: 1 / -1; }
.form label.inline { flex-direction: row; align-items: center; gap: 6px; }
.form input, .form select { height: 28px; padding: 0 8px; font-size: 11.5px; color: #cfe3fa; background: rgba(6, 18, 32, 0.9); border: 1px solid rgba(80, 130, 200, 0.4); border-radius: 2px; outline: none; }
.form input:focus, .form select:focus { border-color: #39d6f6; }
.form em { font-style: normal; font-size: 9.5px; color: #6f8fb6; }
.dlg-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-top: 1px solid rgba(80, 130, 200, 0.2); }
.dlg-foot p { margin: 0; font-size: 10px; color: #6f8fb6; }
</style>
