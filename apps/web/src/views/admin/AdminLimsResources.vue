<template>
  <div class="res-page">
    <LimsOperationDialog v-if="operation" kind="equipment" :target="operation.id" :status="operation.status || ''"
      :title="operation.code + ' · ' + operation.name" @close="operation = undefined" @saved="reload" />
    <header class="res-head">
      <div>
        <div class="eyebrow">LAB / RESOURCES</div>
        <h2>资源台账</h2>
        <p>仪器设备校准与核查、人员上岗证与授权范围、客户与开票信息——CMA 评审“人、机、料”必查账本。</p>
      </div>
      <button v-if="writable" class="btn primary" type="button" @click="openCreate">＋ 新建{{ current.label }}</button>
    </header>

    <div class="res-body">
      <!-- 左侧台账分类：切换不换页，计数和到期预警直接露出来 -->
      <aside class="res-nav">
        <button
          v-for="k in KINDS"
          :key="k.key"
          type="button"
          class="res-nav__item"
          :class="{ active: kind === k.key }"
          @click="switchKind(k.key)"
        >
          <span class="res-nav__ico">{{ k.ico }}</span>
          <span class="res-nav__txt">
            <b>{{ k.label }}</b>
            <small>{{ k.desc }}</small>
          </span>
          <span class="res-nav__num">{{ summaries[k.key]?.total ?? 0 }}</span>
          <i v-if="warnCount(k.key)" class="res-nav__dot">{{ warnCount(k.key) }}</i>
        </button>
      </aside>

      <section class="res-main">
        <div class="res-toolbar">
          <div class="res-chips">
            <span class="chip chip--plain">共 {{ data.length }} 条</span>
            <template v-if="kind === 'equipment' || kind === 'certs' || kind === 'vehicles'">
              <span class="chip chip--bad" v-if="summary.expired">已过期 {{ summary.expired }}</span>
              <span class="chip chip--warn" v-if="summary.soon">30 天内到期 {{ summary.soon }}</span>
              <span class="chip chip--ok" v-if="!summary.expired && !summary.soon">有效期正常</span>
            </template>
            <span class="chip chip--ok" v-else>{{ current.label }}</span>
          </div>
          <div class="res-search">
            <input v-model="keyword" class="input" :placeholder="searchPlaceholder" @keyup.enter="reload" />
            <button class="btn ghost" type="button" @click="reload">查询</button>
          </div>
        </div>

        <div class="tbl-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th v-for="c in current.columns" :key="c.key" :style="c.width ? { width: c.width } : undefined">{{ c.label }}</th>
                <th class="col-op">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="loading">
                <td :colspan="current.columns.length + 1" class="tbl-empty">加载中…</td>
              </tr>
              <tr v-else-if="!data.length">
                <td :colspan="current.columns.length + 1" class="tbl-empty">暂无数据，点右上角“新建{{ current.label }}”录入</td>
              </tr>
              <tr v-for="row in data" :key="row.id">
                <td v-for="c in current.columns" :key="c.key">
                  <CellView :row="row" :col="c" />
                </td>
                <td class="col-op">
                  <button v-if="kind === 'equipment'" type="button" class="link-btn" @click="operation = row">操作履历</button>
                  <button v-if="writable" class="link-btn" type="button" @click="openEdit(row)">编辑</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <!-- 新建/编辑抽屉：字段由配置驱动，三类台账一套表单 -->
    <div v-if="formOpen" class="drawer-mask" @click.self="closeForm">
      <div class="drawer">
        <header class="drawer__hd">
          <div>
            <h3>{{ editingId ? '编辑' : '新建' }}{{ current.label }}</h3>
            <p>{{ current.hint }}</p>
          </div>
          <button class="icon-btn" type="button" @click="closeForm">✕</button>
        </header>

        <div class="drawer__bd">
          <label v-for="f in current.fields" :key="f.key" class="field" :class="{ 'field--full': f.span === 2 }">
            <span>{{ f.label }}<em v-if="f.required">*</em></span>
            <textarea
              v-if="f.type === 'textarea'"
              v-model="form[f.key]"
              class="input area"
              :placeholder="f.placeholder"
              rows="3"
            />
            <select v-else-if="f.type === 'select'" v-model="form[f.key]" class="input">
              <option value="" disabled>请选择</option>
              <option v-if="f.key === 'departmentId'" value="">请选择部门</option>
              <option v-if="f.key === 'positionId'" value="">请选择岗位</option>
              <option v-for="o in (f.key === 'departmentId' ? departments.map(x => ({value:x.id,label:x.name})) : f.key === 'positionId' ? positions.filter(x => !form.departmentId || !x.departmentId || x.departmentId === form.departmentId).map(x => ({value:x.id,label:x.name})) : (f.options ?? []).map(x => ({value:x,label:x})))" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
            <input
              v-else
              v-model="form[f.key]"
              class="input"
              :type="f.type === 'date' ? 'date' : 'text'"
              :placeholder="f.placeholder"
            />
          </label>
        </div>

        <footer class="drawer__ft">
          <span v-if="formError" class="form-err">{{ formError }}</span>
          <span class="spacer" />
          <button class="btn ghost" type="button" @click="closeForm">取消</button>
          <button class="btn primary" type="button" :disabled="saving" @click="save">
            {{ saving ? '保存中…' : '保存并留痕' }}
          </button>
        </footer>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import LimsOperationDialog from './LimsOperationDialog.vue';
import { getBootstrap } from './admin-api';
import { computed, defineComponent, h, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { limsResourceApi, limsOrganizationApi, type ResourceKind, type ResourceRow, type LimsDepartment, type LimsPosition } from './lims-api';

interface Col { key: string; label: string; width?: string; kind?: 'status' | 'date' | 'strong' | 'muted' | 'multiline' }
interface Field {
  key: string; label: string; type?: 'text' | 'date' | 'select' | 'textarea';
  required?: boolean; span?: 2; options?: string[]; placeholder?: string;
}
interface KindConf {
  key: ResourceKind; label: string; ico: string; desc: string; hint: string;
  columns: Col[]; fields: Field[]; searchPlaceholder: string;
}

const KINDS: KindConf[] = [
  {
    key: 'equipment', label: '仪器设备', ico: '⚙', desc: '校准 / 核查 / 领用',
    hint: '校准有效期与期间核查到期会在列表标红；停用/维修设备不得用于出数。',
    searchPlaceholder: '搜资产编号、名称、型号、保管人',
    columns: [
      { key: 'code', label: '资产编号', width: '110px', kind: 'strong' },
      { key: 'name', label: '设备名称', width: '170px' },
      { key: 'model', label: '规格型号', width: '130px', kind: 'muted' },
      { key: 'category', label: '类别', width: '90px' },
      { key: 'status', label: '状态', width: '80px', kind: 'status' },
      { key: 'keeper', label: '保管人', width: '80px' },
      { key: 'dueDate', label: '校准有效期', width: '150px', kind: 'date' },
      { key: 'verifyDue', label: '期间核查', width: '150px', kind: 'date' },
      { key: 'manufacturer', label: '厂家', width: '110px', kind: 'muted' },
      { key: 'location', label: '位置', width: '130px', kind: 'muted' },
    ],
    fields: [
      { key: 'code', label: '资产编号', required: true, placeholder: '如 YQ-008-01' },
      { key: 'name', label: '设备名称', required: true },
      { key: 'model', label: '规格型号' },
      { key: 'category', label: '设备类别', type: 'select', options: ['采样设备', '分析仪器', '辅助设备'] },
      { key: 'status', label: '状态', type: 'select', options: ['在用', '维修', '停用', '报废'] },
      { key: 'keeper', label: '保管人' },
      { key: 'manufacturer', label: '品牌/厂家' },
      { key: 'serialNo', label: '出厂编号' },
      { key: 'location', label: '放置位置' },
      { key: 'purchaseDate', label: '购置日期', type: 'date' },
      { key: 'calibrateDate', label: '上次校准日期', type: 'date' },
      { key: 'calibrateDue', label: '校准有效期至', type: 'date' },
      { key: 'calibrateOrg', label: '校准机构' },
      { key: 'verifyDue', label: '期间核查到期', type: 'date' },
      { key: 'capability', label: '用途/可测项目', span: 2, type: 'textarea' },
      { key: 'note', label: '备注', span: 2, type: 'textarea' },
    ],
  },
  {
    key: 'certs', label: '人员资质', ico: '🪪', desc: '上岗证 / 授权项目',
    hint: '授权范围决定该人员可录入/签发的项目；过期前 30 天黄色预警。',
    searchPlaceholder: '搜姓名、账号、证号、授权项目',
    columns: [
      { key: 'name', label: '姓名', width: '90px', kind: 'strong' },
      { key: 'account', label: '登录账号', width: '90px', kind: 'muted' },
      { key: 'departmentName', label: '所属部门', width: '120px' },
      { key: 'positionName', label: '所属岗位', width: '120px' },
      { key: 'title', label: '职称', width: '110px' },
      { key: 'certNo', label: '上岗证编号', width: '140px', kind: 'muted' },
      { key: 'issuedDate', label: '授权日期', width: '110px', kind: 'muted' },
      { key: 'dueDate', label: '有效期至', width: '150px', kind: 'date' },
      { key: 'items', label: '授权检测项目 / 标准', kind: 'multiline' },
      { key: 'status', label: '状态', width: '80px', kind: 'status' },
    ],
    fields: [
      { key: 'name', label: '姓名', required: true },
      { key: 'account', label: '登录账号', placeholder: '需先在用户管理中创建，姓名必须一致' },
      { key: 'departmentId', label: '所属部门', type: 'select' },
      { key: 'positionId', label: '所属岗位', type: 'select' },
      { key: 'title', label: '职称/专业技术职务' },
      { key: 'certNo', label: '上岗证编号' },
      { key: 'issuedBy', label: '授权/发证机构' },
      { key: 'issuedDate', label: '授权日期', type: 'date' },
      { key: 'expireDate', label: '有效期至（空=长期）', type: 'date' },
      { key: 'status', label: '状态', type: 'select', options: ['有效', '过期', '停用'] },
      { key: 'items', label: '授权检测项目 / 标准', span: 2, type: 'textarea', placeholder: '如：水质 COD、氨氮；废气颗粒物……' },
      { key: 'note', label: '备注', span: 2, type: 'textarea' },
    ],
  },
  {
    key: 'customers', label: '客户档案', ico: '🏢', desc: '联系人 / 开票信息',
    hint: '委托单可直接带出客户联系人与发票抬头；税号、账号仅授权角色可见。',
    searchPlaceholder: '搜客户简称、联系人、电话、业务员',
    columns: [
      { key: 'name', label: '客户全称', width: '240px', kind: 'strong' },
      { key: 'shortName', label: '简称', width: '110px' },
      { key: 'industry', label: '行业', width: '120px', kind: 'muted' },
      { key: 'level', label: '等级', width: '70px', kind: 'status' },
      { key: 'salesperson', label: '业务员', width: '90px' },
      { key: 'contact', label: '联系人', width: '90px' },
      { key: 'phone', label: '电话', width: '130px', kind: 'muted' },
      { key: 'invoiceTitle', label: '发票抬头 / 税号', kind: 'multiline' },
      { key: 'status', label: '状态', width: '80px', kind: 'status' },
    ],
    fields: [
      { key: 'name', label: '客户全称', required: true, span: 2 },
      { key: 'shortName', label: '简称' },
      { key: 'industry', label: '行业类型' },
      { key: 'level', label: '客户等级', type: 'select', options: ['A', 'B', 'C'] },
      { key: 'salesperson', label: '业务员' },
      { key: 'contact', label: '联系人' },
      { key: 'phone', label: '联系电话' },
      { key: 'email', label: '邮箱' },
      { key: 'address', label: '地址', span: 2 },
      { key: 'invoiceTitle', label: '发票抬头', span: 2 },
      { key: 'taxNo', label: '纳税人识别号' },
      { key: 'bankName', label: '开户行' },
      { key: 'bankAccount', label: '银行账号', span: 2 },
      { key: 'status', label: '状态', type: 'select', options: ['合作中', '停用'] },
      { key: 'note', label: '备注', span: 2, type: 'textarea' },
    ],
  },
  {
    key: 'vehicles', label: '采样车辆', ico: '🚐', desc: '车牌 / 年检 / 保险',
    hint: '排单时只能选择“可用”车辆；年检、保险和里程用于出车前检查与私有化交付演示。',
    searchPlaceholder: '搜车牌、车型、驾驶员',
    columns: [
      { key: 'plateNo', label: '车牌号', width: '120px', kind: 'strong' },
      { key: 'brandModel', label: '品牌车型', width: '170px' },
      { key: 'vehicleType', label: '类型', width: '100px' },
      { key: 'status', label: '状态', width: '80px', kind: 'status' },
      { key: 'seats', label: '核载', width: '70px', kind: 'muted' },
      { key: 'mileage', label: '里程(km)', width: '100px', kind: 'muted' },
      { key: 'inspectionDue', label: '年检有效期', width: '130px', kind: 'date' },
      { key: 'insuranceDue', label: '保险有效期', width: '120px', kind: 'muted' },
      { key: 'keeper', label: '保管/驾驶员', width: '110px' },
    ],
    fields: [
      { key: 'plateNo', label: '车牌号', required: true, placeholder: '如 京L·S031' },
      { key: 'brandModel', label: '品牌车型' },
      { key: 'vehicleType', label: '车辆类型', type: 'select', options: ['采样车', '冷链车', '辅助运输车', '其他'] },
      { key: 'status', label: '状态', type: 'select', options: ['可用', '维修', '停用'] },
      { key: 'seats', label: '核载人数' },
      { key: 'mileage', label: '当前里程(km)' },
      { key: 'inspectionDue', label: '年检有效期', type: 'date' },
      { key: 'insuranceDue', label: '保险有效期', type: 'date' },
      { key: 'keeper', label: '保管人/驾驶员' },
      { key: 'note', label: '备注', span: 2, type: 'textarea' },
    ],
  },
  {
    key: 'suppliers', label: '供应商档案', ico: '🤝', desc: '分包 / 服务 / 物料',
    hint: '试剂耗材入库只能选择合作中的物料供应商。停用或更名后，已有批次保留入库时的名称。',
    searchPlaceholder: '搜供应商名称、类型、联系人、电话',
    columns: [
      { key: 'name', label: '供应商名称', width: '220px', kind: 'strong' },
      { key: 'supplierType', label: '供应商类型', width: '120px', kind: 'status' },
      { key: 'contact', label: '联系人', width: '100px' },
      { key: 'phone', label: '电话', width: '130px', kind: 'muted' },
      { key: 'qualification', label: '资质/能力', kind: 'multiline' },
      { key: 'status', label: '状态', width: '90px', kind: 'status' },
    ],
    fields: [
      { key: 'name', label: '供应商名称', required: true, span: 2 },
      { key: 'supplierType', label: '供应商类型', type: 'select', options: ['分包供应商', '服务供应商', '物料供应商'] },
      { key: 'status', label: '状态', type: 'select', options: ['合作中', '停用'] },
      { key: 'contact', label: '联系人' },
      { key: 'phone', label: '联系电话' },
      { key: 'email', label: '邮箱' },
      { key: 'qualification', label: '资质/服务能力', span: 2, type: 'textarea', placeholder: '如 CMA 资质范围、维修品牌、物料类别……' },
      { key: 'address', label: '地址', span: 2 },
      { key: 'note', label: '备注', span: 2, type: 'textarea' },
    ],
  },
];

const operation = ref<ResourceRow>();
const writable = ref(false);
const route = useRoute();
const kind = ref<ResourceKind>(KINDS.find(k => k.key === route.query.kind)?.key ?? 'equipment');
const keyword = ref('');
const loading = ref(false);
const data = ref<ResourceRow[]>([]);
const departments = ref<LimsDepartment[]>([]);
const positions = ref<LimsPosition[]>([]);
const summaries = reactive<Record<string, Record<string, number>>>({
  equipment: {}, certs: {}, customers: {}, vehicles: {}, suppliers: {},
});

const current = computed(() => KINDS.find((k) => k.key === kind.value)!);
const summary = computed(() => summaries[kind.value] ?? {});
const searchPlaceholder = computed(() => current.value.searchPlaceholder);

function warnCount(k: ResourceKind) {
  const s = summaries[k];
  return (s?.expired ?? 0) + (s?.soon ?? 0);
}

async function syncKind(k: ResourceKind, kw = '') {
  const res = await limsResourceApi.list(k, kw);
  summaries[k] = res.summary;
  if (k === kind.value) data.value = res.rows;
}

async function reload() {
  loading.value = true;
  try {
    await syncKind(kind.value, keyword.value);
  } finally {
    loading.value = false;
  }
}

/** 首屏把另外两类的总数/到期角标也取回来，避免左侧导航先显示 0 */
async function prefetchSummaries() {
  await Promise.all(KINDS.map((k) => syncKind(k.key).catch(() => undefined)));
}

function switchKind(k: ResourceKind) {
  if (kind.value === k) return;
  data.value = [];
  kind.value = k;
  keyword.value = '';
  formOpen.value = false;
  reload();
}

// ── 表单抽屉 ────────────────────────────────────────────────
const formOpen = ref(false);
const saving = ref(false);
const formError = ref('');
const editingId = ref<string | null>(null);
const form = reactive<Record<string, string>>({});

function blankForm() {
  for (const f of current.value.fields) form[f.key] = '';
  // 新建时给高频状态默认值，评审台账不允许出现“未选择状态”
  if (kind.value === 'equipment') form.status = '在用';
  if (kind.value === 'certs') form.status = '有效';
  if (kind.value === 'vehicles') form.status = '可用';
  if (kind.value === 'customers') { form.status = '合作中'; form.level = 'B'; }
  if (kind.value === 'suppliers') { form.status = '合作中'; form.supplierType = '服务供应商'; }
  formError.value = '';
}
function openCreate() {
  editingId.value = null;
  blankForm();
  formOpen.value = true;
}
function openEdit(row: ResourceRow) {
  editingId.value = row.id;
  blankForm();
  for (const f of current.value.fields) form[f.key] = String(row[f.key] ?? '');
  formOpen.value = true;
}
function closeForm() {
  if (saving.value) return;
  formOpen.value = false;
}
async function save() {
  formError.value = '';
  for (const f of current.value.fields) {
    if (f.required && !form[f.key]?.trim()) {
      formError.value = `请填写「${f.label}」`;
      return;
    }
  }
  saving.value = true;
  try {
    const body: Record<string, string> = {};
    for (const f of current.value.fields) body[f.key] = form[f.key]?.trim() ?? '';
    if (editingId.value) await limsResourceApi.update(kind.value, editingId.value, body);
    else await limsResourceApi.create(kind.value, body);
    formOpen.value = false;
    await reload();
  } catch (e) {
    formError.value = e instanceof Error ? e.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

/** 单元格：状态/到期/多行省略统一渲染，避免模板里一长串 v-if */
const CellView = defineComponent({
  name: 'CellView',
  props: { row: { type: Object, required: true }, col: { type: Object, required: true } },
  setup(props) {
    return () => {
      const { row, col } = props as { row: ResourceRow; col: Col };
      const raw = col.key === 'dueDate' ? (row.dueDate ?? '') : String(row[col.key] ?? '');
      if (!raw) return h('span', { class: 'muted' }, '—');

      if (col.kind === 'status') {
        const tone = ['在用', '有效', '合作中', '可用', 'A'].includes(raw) ? 'ok'
          : ['维修', '过期', '停用', 'C'].includes(raw) ? 'bad'
            : raw === 'B' ? 'warn' : 'plain';
        return h('span', { class: `st st--${tone}` }, raw);
      }
      const expiry = col.key === 'verifyDue' ? row.verifyState : row.expiryState;
      if (col.kind === 'date' && expiry && expiry !== 'none' && raw) {
        const tone = expiry === 'expired' ? 'bad' : expiry === 'soon' ? 'warn' : 'ok';
        const tip = expiry === 'expired' ? '已过期' : expiry === 'soon' ? '30 天内到期' : '正常';
        return h('span', { class: 'date-cell' }, [
          h('span', raw),
          h('i', { class: `st st--${tone} st--mini` }, tip),
        ]);
      }
      if (col.kind === 'multiline') return h('span', { class: 'ellipsis-2', title: raw }, raw);
      return h('span', { class: col.kind === 'strong' ? 'strong' : col.kind === 'muted' ? 'muted' : '' }, raw);
    };
  },
});

onMounted(async () => {
  const { user } = await getBootstrap();
  writable.value = user.role === 'admin' || user.perms.includes('lims:resource:update');
  const org = user.role === 'admin' || user.perms.includes('lims:org');
  await Promise.all([reload(), org && limsOrganizationApi.get().then(x => { departments.value=x.departments; positions.value=x.positions; }).catch(() => undefined)]);
  if (route.query.focus && kind.value==='certs' && writable.value) {
    const row=data.value.find(x=>x.id===route.query.focus);
    if (row) openEdit(row);
  }
  if (route.query.focus && kind.value === 'equipment') operation.value = data.value.find(row=>row.id === route.query.focus);
  await Promise.all(KINDS.filter((k) => k.key !== kind.value).map((k) => syncKind(k.key).catch(() => undefined)));
});
</script>

<style scoped>
.res-page { padding: 20px 24px 40px; color: #0f172a; }
.res-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.res-head h2 { margin: 4px 0 6px; font-size: 20px; }
.res-head p { margin: 0; color: #64748b; font-size: 13px; max-width: 720px; line-height: 1.6; }
.eyebrow { font-size: 11px; letter-spacing: .14em; color: #2563eb; font-weight: 700; }

.res-body { display: grid; grid-template-columns: 232px 1fr; gap: 16px; align-items: start; }
.res-nav { display: flex; flex-direction: column; gap: 8px; position: sticky; top: 12px; }
.res-nav__item {
  position: relative; display: flex; align-items: center; gap: 10px; text-align: left;
  padding: 12px 12px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; cursor: pointer;
  color: #0f172a;
  transition: border-color .15s, box-shadow .15s;
}
.res-nav__item:hover { border-color: #93c5fd; }
.res-nav__item.active { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37, 99, 235, .12); background: #f8fbff; }
.res-nav__ico { width: 34px; height: 34px; border-radius: 8px; background: #eff6ff; display: grid; place-items: center; font-size: 16px; flex: none; }
.res-nav__txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.res-nav__txt b { font-size: 13.5px; color: #0f172a; font-weight: 700; }
.res-nav__txt small { color: #94a3b8; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.res-nav__num { margin-left: auto; font-weight: 700; font-size: 13px; color: #334155; }
.res-nav__dot {
  position: absolute; top: -6px; right: -6px; min-width: 18px; height: 18px; padding: 0 5px;
  border-radius: 9px; background: #dc2626; color: #fff; font-style: normal; font-size: 11px;
  display: grid; place-items: center; border: 2px solid #fff;
}

.res-main { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
.res-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-bottom: 1px solid #eef2f7; flex-wrap: wrap; }
.res-chips { display: flex; gap: 8px; flex-wrap: wrap; }
.chip { font-size: 12px; padding: 3px 10px; border-radius: 999px; font-weight: 600; }
.chip--plain { background: #f1f5f9; color: #475569; }
.chip--ok { background: #ecfdf5; color: #047857; }
.chip--warn { background: #fffbeb; color: #b45309; }
.chip--bad { background: #fef2f2; color: #b91c1c; }
.res-search { display: flex; gap: 8px; }
.input { height: 32px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0 10px; font-size: 13px; background: #fff; color: #0f172a; outline: none; }
.input:focus { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.12); }
.res-search .input { width: 240px; }
.area { height: auto; padding: 8px 10px; resize: vertical; font-family: inherit; }

.tbl-wrap { overflow: auto; max-height: calc(100vh - 250px); }
.tbl { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.tbl th {
  position: sticky; top: 0; z-index: 1; background: #f8fafc; color: #475569; font-weight: 700;
  text-align: left; padding: 9px 12px; border-bottom: 1px solid #e2e8f0; white-space: nowrap;
}
.tbl td { padding: 9px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; max-width: 260px; }
.tbl tbody tr:hover { background: #f8fbff; }
.tbl-empty { text-align: center; color: #94a3b8; padding: 40px 0 !important; }
.col-op { width: 126px; text-align: right; white-space: nowrap; }
.link-btn { border: 0; background: none; color: #2563eb; cursor: pointer; font-size: 12.5px; padding: 2px 4px; }
.link-btn:hover { text-decoration: underline; }
.strong { font-weight: 700; color: #0f172a; }
.muted { color: #94a3b8; }
.ellipsis-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: #475569; line-height: 1.5; }
.date-cell { display: flex; flex-direction: column; gap: 3px; }
.st { display: inline-block; font-size: 11.5px; font-style: normal; font-weight: 700; padding: 2px 9px; border-radius: 999px; white-space: nowrap; }
.st--ok { background: #ecfdf5; color: #047857; }
.st--warn { background: #fffbeb; color: #b45309; }
.st--bad { background: #fef2f2; color: #b91c1c; }
.st--plain { background: #f1f5f9; color: #475569; }
.st--mini { font-size: 10.5px; padding: 1px 7px; width: fit-content; }

.btn { height: 34px; padding: 0 14px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
.btn.primary { background: #1d4ed8; color: #fff; }
.btn.primary:hover { background: #1e40af; }
.btn.primary:disabled { opacity: .6; cursor: not-allowed; }
.btn.ghost { background: #fff; border-color: #cbd5e1; color: #334155; }
.btn.ghost:hover { border-color: #94a3b8; }

.drawer-mask { position: fixed; inset: 0; background: rgba(15,23,42,.42); z-index: 80; display: flex; justify-content: flex-end; }
.drawer { width: min(720px, 94vw); height: 100%; background: #fff; display: flex; flex-direction: column; box-shadow: -12px 0 40px rgba(15,23,42,.2); }
.drawer__hd { display: flex; justify-content: space-between; align-items: flex-start; padding: 18px 22px; border-bottom: 1px solid #eef2f7; }
.drawer__hd h3 { margin: 0 0 4px; font-size: 17px; }
.drawer__hd p { margin: 0; color: #94a3b8; font-size: 12px; }
.icon-btn { border: 0; background: #f1f5f9; width: 30px; height: 30px; border-radius: 8px; cursor: pointer; color: #475569; }
.drawer__bd { padding: 18px 22px; display: grid; grid-template-columns: 1fr 1fr; gap: 14px 16px; overflow: auto; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field--full { grid-column: 1 / -1; }
.field span { font-size: 12.5px; font-weight: 600; color: #334155; }
.field em { color: #dc2626; font-style: normal; margin-left: 2px; }
.drawer__ft { display: flex; align-items: center; gap: 10px; padding: 14px 22px; border-top: 1px solid #eef2f7; }
.spacer { flex: 1; }
.form-err { color: #b91c1c; font-size: 12.5px; }
</style>
