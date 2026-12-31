<template>
  <div class="rg-page">
    <LimsOperationDialog v-if="operation" kind="returns" :target="operation.id" :title="operation.batchNo + ' · 退库'"
      :issued="operation.qty" :unit="operation.unit" @close="operation = undefined" @saved="refreshDetail" />
    <header class="rg-head">
      <div>
        <div class="eyebrow">LAB / REAGENTS</div>
        <h2>试剂耗材与标准物质</h2>
        <p>按批次管库存与有效期：临期、过期、低于安全库存直接露出来；每次领用记录用途和样品，标准物质能倒查到用在哪批样。</p>
      </div>
      <div class="rg-head-ops">
        <span v-if="summary.total" class="rg-total">共 {{ summary.total }} 项物料</span>
        <button class="btn primary" type="button" v-if="writable" @click="openMaterial()">＋ 新建物料</button>
      </div>
    </header>

    <div class="rg-body">
      <aside class="rg-nav">
        <div class="rg-nav__group">
          <div class="rg-nav__title">物料类别</div>
          <button
            v-for="k in KIND_TABS"
            :key="k.key"
            type="button"
            class="rg-nav__item"
            :class="{ active: kindFilter === k.key }"
            @click="kindFilter = k.key"
          >
            <span>{{ k.ico }} {{ k.label }}</span>
            <b>{{ k.count }}</b>
          </button>
        </div>
        <div class="rg-nav__group">
          <div class="rg-nav__title">预警</div>
          <button
            v-for="a in ALERT_TABS"
            :key="a.key"
            type="button"
            class="rg-nav__item"
            :class="{ active: alertFilter === a.key, bad: a.bad && a.count }"
            @click="alertFilter = a.key"
          >
            <span>{{ a.label }}</span>
            <b>{{ a.count }}</b>
          </button>
        </div>
        <p class="rg-nav__note">可用库存只统计启用物料的有效在库批次。过期、隔离和报废批次保留记录。</p>
      </aside>

      <section class="rg-main">
        <div class="rg-toolbar">
          <div class="rg-chips">
            <span class="chip">在库 {{ shown.length }} 项</span>
            <span class="chip bad" v-if="summary.expiredBatches">过期批次 {{ summary.expiredBatches }}</span>
            <span class="chip warn" v-if="summary.soonBatches">30 天内到期 {{ summary.soonBatches }}</span>
            <span class="chip warn" v-if="summary.lowStock">低于安全库存 {{ summary.lowStock }}</span>
            <span class="chip ok" v-if="!summary.expiredBatches && !summary.soonBatches && !summary.lowStock">效期与库存正常</span>
          </div>
          <div class="rg-search">
            <input v-model="keyword" class="input" placeholder="搜编号、名称、规格、供应商、CAS" @keyup.enter="load" />
            <button class="btn ghost" type="button" @click="load">查询</button>
          </div>
        </div>

        <div class="tbl-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>物料编号</th><th>名称 / 规格</th><th>类别</th><th>级别</th>
                <th>可用库存</th><th>安全库存</th><th>最近效期</th><th>批次</th><th>存放</th><th>状态</th><th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="loading"><td colspan="11" class="tbl-empty">加载中…</td></tr>
              <tr v-else-if="!shown.length"><td colspan="11" class="tbl-empty">这一组没有物料，点右上角新建，或先入库一个批次</td></tr>
              <tr v-for="r in shown" :key="r.id" class="rg-row" @click="openDetail(r.id)">
                <td class="mono">{{ r.code || '—' }}</td>
                <td class="rg-name">
                  <b>{{ r.name }}</b>
                  <small>{{ r.spec || '未填规格' }}<template v-if="r.cas"> · CAS {{ r.cas }}</template></small>
                </td>
                <td><span class="tag">{{ r.kindLabel }}</span></td>
                <td class="muted">{{ r.grade || '—' }}</td>
                <td><b :class="{ danger: r.emptyStock, warnText: r.lowStock && !r.emptyStock }">{{ r.stock }}</b> {{ r.unit }}</td>
                <td class="muted">{{ r.minStock || '—' }}</td>
                <td>
                  <span v-if="r.nearestExpire" class="mono" :class="{ danger: r.expiryState === 'expired', warnText: r.expiryState === 'soon' }">{{ r.nearestExpire }}</span>
                  <span v-else class="muted">长期/未填</span>
                  <small v-if="r.expiredBatches" class="danger"> · 过期 {{ r.expiredBatches }}</small>
                  <small v-else-if="r.soonBatches" class="warnText"> · 临期 {{ r.soonBatches }}</small>
                </td>
                <td class="mono">{{ r.batchCount }}</td>
                <td class="muted">{{ r.location || '—' }}</td>
                <td><span class="badge" :class="r.status === '启用' ? 'st-ok' : 'st-idle'">{{ r.status }}</span></td>
                <td class="ops" @click.stop>
                  <button class="link-btn" type="button" @click="openDetail(r.id)">批次</button>
                  <button class="link-btn" type="button" v-if="writable" @click="openMaterial(r)">编辑</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <!-- 批次抽屉：物料信息 + 批次 + 领用流水 -->
    <div v-if="detailOpen" class="drawer-mask" @click.self="detailOpen = false">
      <div class="drawer">
        <header class="drawer__hd">
          <div>
            <h3>{{ detail?.reagent.name || '批次明细' }}</h3>
            <p class="mono">{{ detail?.reagent.code || '—' }} · {{ detail?.reagent.kindLabel }}</p>
          </div>
          <button class="icon-btn" type="button" @click="detailOpen = false">✕</button>
        </header>

        <div class="drawer__bd">
          <div v-if="detailLoading" class="tbl-empty">加载中…</div>
          <template v-else-if="detail">
            <div class="rg-meta">
              <div><label>规格</label><span>{{ detail.reagent.spec || '—' }}</span></div>
              <div><label>级别</label><span>{{ detail.reagent.grade || '—' }}</span></div>
              <div><label>可用库存 / 单位</label><span><b>{{ detail.reagent.stock }}</b> {{ detail.reagent.unit }}</span></div>
              <div><label>安全库存</label><span>{{ detail.reagent.minStock || '不预警' }}</span></div>
              <div><label>存放条件</label><span>{{ detail.reagent.storageCond || '—' }}</span></div>
              <div><label>存放位置</label><span>{{ detail.reagent.location || '—' }}</span></div>
              <div><label>供应商</label><span>{{ detail.reagent.supplier || '—' }}</span></div>
              <div><label>目录号</label><span class="mono">{{ detail.reagent.catalogNo || '—' }}</span></div>
              <div class="wide"><label>危化品警示</label><span :class="{ danger: !!detail.reagent.hazard }">{{ detail.reagent.hazard || '无' }}</span></div>
            </div>

            <div class="rg-sec">
              <div class="rg-sec__hd">
                <b>批次与效期</b>
                <button class="btn mini primary" type="button" v-if="writable" @click="openBatchIn()">＋ 入库批次</button>
              </div>
              <table class="tbl sub">
                <thead><tr><th>批号 / 到货供应商</th><th>入库</th><th>剩余</th><th>有效期</th><th>证书/COA</th><th>状态</th><th>操作</th></tr></thead>
                <tbody>
                  <tr v-for="b in detail.batches" :key="b.id">
                    <td class="mono">{{ b.batchNo }}<br><small>{{ b.supplierName || '未记录' }}</small></td>
                    <td>{{ b.qtyIn }}<small class="rg-sub">{{ b.unitPrice == null ? '未计价' : '¥'+b.unitPrice.toFixed(2)+' / '+b.unit }}</small></td>
                    <td><b>{{ b.qtyLeft }}</b></td>
                    <td>
                      <span v-if="b.expireAt" class="mono" :class="{ danger: b.expiryState === 'expired', warnText: b.expiryState === 'soon' }">{{ b.expireAt }}</span>
                      <span v-else class="muted">长期</span>
                    </td>
                    <td class="muted">{{ b.coaNo || '—' }}</td>
                    <td><span class="badge" :class="batchTone(b)">{{ batchLabel(b) }}</span></td>
                    <td class="ops">
                      <button class="link-btn" type="button" :disabled="detail.reagent.status === '停用' || b.status !== 'in_stock' || b.expiryState === 'expired'" v-if="writable" @click="openConsume(b)">领用</button>
                      <button class="link-btn" type="button" :disabled="b.status === 'depleted' || b.status === 'scrapped'" v-if="writable" @click="openBatchStatus(b)">隔离/报废</button>
                    </td>
                  </tr>
                  <tr v-if="!detail.batches.length"><td colspan="7" class="tbl-empty">还没有批次，先入库</td></tr>
                </tbody>
              </table>
            </div>

            <div class="rg-sec">
              <div class="rg-sec__hd"><b>领用与退库流水</b></div>
              <table class="tbl sub">
                <thead><tr><th>时间</th><th>批号</th><th>数量</th><th>用途</th><th>任务 / 样品</th><th>领用人</th><th>已退 / 操作</th></tr></thead>
                <tbody>
                  <tr v-for="u in detail.uses" :key="u.id">
                    <td class="muted">{{ u.createdAt }}</td>
                    <td class="mono">{{ u.batchNo }}</td>
                    <td>{{ u.qty }}</td>
                    <td>{{ u.purpose || '—' }}</td>
                    <td><span v-if="u.taskNo" class="mono">{{ u.taskNo }}</span><small v-if="u.sampleCode" class="rg-sub">{{ u.sampleCode }}</small><span v-if="!u.taskNo && !u.sampleCode">—</span></td>
                    <td>{{ u.actor || '—' }}</td>
                    <td>{{ u.returned }} {{ u.unit }} <button type="button" class="link-btn" @click="operation = u">{{ writable && u.returned < u.qty ? '退库' : '履历' }}</button></td>
                  </tr>
                  <tr v-if="!detail.uses.length"><td colspan="7" class="tbl-empty">还没有领用记录</td></tr>
                </tbody>
              </table>
            </div>
          </template>
        </div>

        <footer class="drawer__ft">
          <span class="spacer" />
          <button class="btn ghost" type="button" @click="detailOpen = false">关闭</button>
        </footer>
      </div>
    </div>

    <!-- 物料新建/编辑 -->
    <div v-if="materialOpen" class="drawer-mask" @click.self="materialOpen = false">
      <div class="drawer drawer--sm">
        <header class="drawer__hd">
          <div><h3>{{ materialForm.id ? '编辑物料' : '新建物料' }}</h3><p>物料主档：类别、规格、安全库存和存放条件</p></div>
          <button class="icon-btn" type="button" @click="materialOpen = false">✕</button>
        </header>
        <div class="drawer__bd">
          <div class="rg-form">
            <label class="field"><span>类别<em>*</em></span>
              <select v-model="materialForm.kind" class="input">
                <option value="reagent">试剂</option><option value="standard">标准物质</option><option value="consumable">耗材</option>
              </select>
            </label>
            <label class="field"><span>物料编号</span><input v-model="materialForm.code" class="input" placeholder="如 SJ-001" /></label>
            <label class="field field--full"><span>名称<em>*</em></span><input v-model="materialForm.name" class="input" placeholder="如 重铬酸钾标准溶液" /></label>
            <label class="field"><span>规格 / 浓度</span><input v-model="materialForm.spec" class="input" placeholder="如 0.2500 mol/L" /></label>
            <label class="field"><span>级别</span><input v-model="materialForm.grade" class="input" placeholder="优级纯 / 色谱纯 / 有证标准物质" /></label>
            <label class="field"><span>CAS 号</span><input v-model="materialForm.cas" class="input" /></label>
            <label class="field"><span>单位</span><input v-model="materialForm.unit" class="input" placeholder="瓶 / 支 / 盒" /></label>
            <label class="field"><span>历史供货信息（备注）</span><input v-model="materialForm.supplier" class="input" /></label>
            <label class="field"><span>目录号</span><input v-model="materialForm.catalogNo" class="input" /></label>
            <label class="field"><span>安全库存</span><input v-model="materialForm.minStock" class="input" type="number" min="0" step="0.001" /></label>
            <label class="field"><span>存放位置</span><input v-model="materialForm.location" class="input" /></label>
            <label class="field"><span>存放条件</span><input v-model="materialForm.storageCond" class="input" placeholder="2–8℃ 冷藏 / 常温避光" /></label>
            <label class="field"><span>危化品警示</span><input v-model="materialForm.hazard" class="input" placeholder="如 剧毒（汞）" /></label>
            <label class="field"><span>状态</span>
              <select v-model="materialForm.status" class="input"><option>启用</option><option>停用</option></select>
            </label>
            <label class="field field--full"><span>备注</span><textarea v-model="materialForm.note" class="input area" rows="2" /></label>
          </div>
        </div>
        <footer class="drawer__ft">
          <span v-if="err" class="form-err">{{ err }}</span>
          <span class="spacer" />
          <button class="btn ghost" type="button" @click="materialOpen = false">取消</button>
          <button class="btn primary" type="button" :disabled="saving" @click="saveMaterial">{{ saving ? '保存中…' : '保存并留痕' }}</button>
        </footer>
      </div>
    </div>

    <!-- 入库 -->
    <div v-if="batchOpen" class="drawer-mask" @click.self="batchOpen = false">
      <div class="drawer drawer--sm">
        <header class="drawer__hd">
          <div><h3>入库批次</h3><p>{{ detail?.reagent.name }} · 同一批号不能重复入库</p></div>
          <button class="icon-btn" type="button" @click="batchOpen = false">✕</button>
        </header>
        <div class="drawer__bd">
          <div class="rg-form">
            <label class="field"><span>物料供应商<em>*</em></span>
              <select v-model="batchForm.supplierId" class="input">
                <option value="" disabled>请选择合作中的物料供应商</option>
                <option v-for="s in vendors" :key="s.id" :value="s.id">{{ s.name }}</option>
              </select>
              <RouterLink to="/admin/lims/resources?kind=suppliers">维护供应商档案</RouterLink>
            </label>
            <label class="field"><span>批号<em>*</em></span><input v-model="batchForm.batchNo" class="input" placeholder="厂家批号 / 内部批号" /></label>
            <label class="field"><span>采购单价（元 / {{ detail?.reagent.unit }}）</span><input class="input" type="number" v-model="batchForm.unitPrice" min="0" step="0.01" placeholder="留空为未计价" /></label>
            <label class="field"><span>入库量<em>*</em></span><input v-model="batchForm.qtyIn" class="input" type="number" min="0" step="0.001" /></label>
            <label class="field"><span>生产日期</span><input v-model="batchForm.producedAt" class="input" type="date" /></label>
            <label class="field"><span>有效期至{{ detail?.reagent.kind === 'standard' ? '（标准物质必填）' : '' }}</span><input v-model="batchForm.expireAt" class="input" type="date" /></label>
            <label class="field"><span>证书 / COA 编号</span><input v-model="batchForm.coaNo" class="input" /></label>
            <label class="field"><span>存放位置</span><input v-model="batchForm.location" class="input" :placeholder="detail?.reagent.location || '同主档'" /></label>
            <label class="field field--full"><span>备注</span><input v-model="batchForm.note" class="input" /></label>
          </div>
        </div>
        <footer class="drawer__ft">
          <span v-if="err" class="form-err">{{ err }}</span>
          <span class="spacer" />
          <button class="btn ghost" type="button" @click="batchOpen = false">取消</button>
          <button class="btn primary" type="button" :disabled="saving" @click="saveBatch">{{ saving ? '入库中…' : '确认入库' }}</button>
        </footer>
      </div>
    </div>

    <!-- 领用 -->
    <div v-if="consumeOpen" class="drawer-mask" @click.self="consumeOpen = false">
      <div class="drawer drawer--sm">
        <header class="drawer__hd">
          <div><h3>领用</h3><p class="mono">{{ consumeBatch?.batchNo }} · 剩余 {{ consumeBatch?.qtyLeft }} {{ consumeBatch?.unit }}</p></div>
          <button class="icon-btn" type="button" @click="consumeOpen = false">✕</button>
        </header>
        <div class="drawer__bd">
          <div class="rg-form">
            <label class="field"><span>领用量<em>*</em></span><input v-model="consumeForm.qty" class="input" type="number" min="0" step="0.001" /></label>
            <label class="field field--full"><span>用于检测任务</span>
              <select v-model="consumeForm.taskId" class="input" @change="onPickTask">
                <option value="">不指定（仅记用途）</option>
                <option v-for="t in taskOptions" :key="t.id" :value="t.id">{{ taskLabel(t) }}</option>
              </select>
              <small class="rg-hint">{{ taskLoading ? '任务加载中…' : '选中后自动带出样品编号，领用流水按任务可查' }}</small>
            </label>
            <label class="field"><span>关联样品编号</span><input v-model="consumeForm.sampleCode" :readonly="!!consumeForm.taskId" class="input" placeholder="如 YP202612290012" /></label>
            <label class="field field--full"><span>用途<em>*</em></span><input v-model="consumeForm.purpose" class="input" placeholder="如 COD 标准曲线配制 / 氨氮显色" /></label>
          </div>
        </div>
        <footer class="drawer__ft">
          <span v-if="err" class="form-err">{{ err }}</span>
          <span class="spacer" />
          <button class="btn ghost" type="button" @click="consumeOpen = false">取消</button>
          <button class="btn primary" type="button" :disabled="saving" @click="saveConsume">{{ saving ? '提交中…' : '确认领用' }}</button>
        </footer>
      </div>
    </div>

    <!-- 隔离 / 报废 -->
    <div v-if="statusOpen" class="drawer-mask" @click.self="statusOpen = false">
      <div class="drawer drawer--sm">
        <header class="drawer__hd">
          <div><h3>批次状态</h3><p class="mono">{{ statusBatch?.batchNo }}</p></div>
          <button class="icon-btn" type="button" @click="statusOpen = false">✕</button>
        </header>
        <div class="drawer__bd">
          <div class="rg-form">
            <label class="field"><span>目标状态</span>
              <select v-model="statusForm.status" class="input">
                <option value="quarantine">隔离（待查，不参与领用）</option>
                <option value="scrapped">报废</option>
                <option value="in_stock">恢复可用</option>
              </select>
            </label>
            <label class="field field--full"><span>原因{{ statusForm.status === 'in_stock' ? '' : '（必填）' }}</span>
              <textarea v-model="statusForm.note" class="input area" rows="2" placeholder="如 复标不合格 / 瓶体破损 / 超期报废" />
            </label>
          </div>
        </div>
        <footer class="drawer__ft">
          <span v-if="err" class="form-err">{{ err }}</span>
          <span class="spacer" />
          <button class="btn ghost" type="button" @click="statusOpen = false">取消</button>
          <button class="btn primary" type="button" :disabled="saving" @click="saveStatus">确认</button>
        </footer>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useRoute } from 'vue-router';
import LimsOperationDialog from './LimsOperationDialog.vue';
import { getBootstrap } from './admin-api';
import { computed, onMounted, reactive, ref } from 'vue';
import {
  limsApi, limsReagentApi, limsResourceApi, type ResourceRow,
  type ReagentBatch, type ReagentDetail, type ReagentRow, type ReagentSummary,
  type TaskRow,
} from './lims-api';

const route = useRoute();
const operation = ref<import('./lims-api').ReagentUse>();
const writable = ref(false);
const BATCH_LABEL: Record<string, string> = {
  in_stock: '在库', depleted: '已用完', quarantine: '隔离', scrapped: '已报废',
};

const rows = ref<ReagentRow[]>([]);
const summary = ref<ReagentSummary>({ total: 0, reagents: 0, standards: 0, consumables: 0, expiredBatches: 0, soonBatches: 0, lowStock: 0, emptyStock: 0 });
const loading = ref(false);
const keyword = ref('');
const kindFilter = ref<'' | 'reagent' | 'standard' | 'consumable'>('');
const alertFilter = ref<'' | 'expired' | 'soon' | 'low' | 'empty'>('');
const saving = ref(false);
const err = ref('');

const KIND_TABS = computed(() => [
  { key: '' as const, label: '全部物料', ico: '▤', count: summary.value.total },
  { key: 'reagent' as const, label: '试剂', ico: '⚗', count: summary.value.reagents },
  { key: 'standard' as const, label: '标准物质', ico: '◎', count: summary.value.standards },
  { key: 'consumable' as const, label: '耗材', ico: '▢', count: summary.value.consumables },
]);
const ALERT_TABS = computed(() => [
  { key: 'expired' as const, label: '有过期批次', count: summary.value.expiredBatches, bad: true },
  { key: 'soon' as const, label: '30 天内到期', count: summary.value.soonBatches, bad: false },
  { key: 'low' as const, label: '低于安全库存', count: summary.value.lowStock, bad: false },
  { key: 'empty' as const, label: '已用完', count: summary.value.emptyStock, bad: true },
]);

const shown = computed(() => rows.value.filter((r) => {
  if (kindFilter.value && r.kind !== kindFilter.value) return false;
  if (alertFilter.value === 'expired') return r.expiredBatches > 0;
  if (alertFilter.value === 'soon') return r.soonBatches > 0;
  if (alertFilter.value === 'low') return r.lowStock;
  if (alertFilter.value === 'empty') return r.emptyStock;
  return true;
}));

/** 圆角数字来自服务端，但过滤在前端做，切分组不会重新打接口 */
async function load() {
  loading.value = true;
  err.value = '';
  try {
    const res = await limsReagentApi.list({ keyword: keyword.value });
    rows.value = res.rows;
    summary.value = res.summary;
  } catch (e) {
    err.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}

function batchLabel(b: ReagentBatch) {
  if (b.status === 'in_stock' && b.expiryState === 'expired') return '已过期';
  if (b.status === 'in_stock' && b.expiryState === 'soon') return '在库·临期';
  return BATCH_LABEL[b.status] ?? b.status;
}

function batchTone(b: ReagentBatch) {
  if (b.status === 'scrapped' || b.status === 'quarantine') return 'st-idle';
  if (b.status === 'depleted') return 'st-idle';
  if (b.expiryState === 'expired') return 'st-alarm';
  if (b.expiryState === 'soon') return 'st-warn';
  return 'st-ok';
}

// ── 明细抽屉 ────────────────────────────────────────────────
const detailOpen = ref(false);
const detailLoading = ref(false);
const detail = ref<ReagentDetail | null>(null);

async function openDetail(id: string) {
  detailOpen.value = true;
  detailLoading.value = true;
  detail.value = null;
  try {
    detail.value = await limsReagentApi.detail(id);
  } catch (e) {
    err.value = (e as Error).message;
  } finally {
    detailLoading.value = false;
  }
}

async function refreshDetail() {
  if (detail.value) await openDetail(detail.value.reagent.id);
  await load();
}

// ── 物料主档 ────────────────────────────────────────────────
const materialOpen = ref(false);
const materialForm = reactive<Record<string, any>>({});

function openMaterial(row?: ReagentRow) {
  err.value = '';
  const base: Record<string, any> = {
    id: '', kind: 'reagent', code: '', name: '', spec: '', grade: '', cas: '', unit: '瓶',
    supplier: '', catalogNo: '', minStock: 0, location: '', storageCond: '', hazard: '', status: '启用', note: '',
  };
  Object.assign(materialForm, base, row ? {
    id: row.id, kind: row.kind, code: row.code ?? '', name: row.name, spec: row.spec ?? '', grade: row.grade ?? '',
    cas: row.cas ?? '', unit: row.unit, supplier: row.supplier ?? '', catalogNo: row.catalogNo ?? '',
    minStock: row.minStock, location: row.location ?? '', storageCond: row.storageCond ?? '',
    hazard: row.hazard ?? '', status: row.status, note: row.note ?? '',
  } : {});
  materialOpen.value = true;
}

async function saveMaterial() {
  saving.value = true;
  err.value = '';
  try {
    const body = { ...materialForm };
    delete body.id;
    if (materialForm.id) await limsReagentApi.update(materialForm.id, body);
    else await limsReagentApi.create(body);
    materialOpen.value = false;
    await load();
    if (detail.value) await openDetail(detail.value.reagent.id);
  } catch (e) {
    err.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}

// ── 入库 ────────────────────────────────────────────────────
const batchOpen = ref(false);
const batchForm = reactive<Record<string, any>>({});

const vendors = ref<ResourceRow[]>([]);
async function openBatchIn() {
  vendors.value = [];
  err.value = '';
  Object.assign(batchForm, { supplierId: '', batchNo: '', qtyIn: '', unitPrice:'', producedAt: '', expireAt: '', coaNo: '', location: '', note: '' });
  batchOpen.value = true;
  try {
    const { rows } = await limsResourceApi.list('suppliers');
    vendors.value = rows.filter(s => s.supplierType === '物料供应商' && s.status === '合作中');
  } catch (e) {
    err.value = e instanceof Error ? e.message : '供应商加载失败';
  }
}

async function saveBatch() {
  if (!detail.value) return;
  saving.value = true;
  err.value = '';
  try {
    await limsReagentApi.addBatch(detail.value.reagent.id, { ...batchForm, unit: detail.value.reagent.unit });
    batchOpen.value = false;
    await refreshDetail();
  } catch (e) {
    err.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}

// ── 领用 ────────────────────────────────────────────────────
const consumeOpen = ref(false);
const consumeBatch = ref<ReagentBatch | null>(null);
const consumeForm = reactive<Record<string, any>>({});
const taskOptions = ref<TaskRow[]>([]);
const taskLoading = ref(false);
// 领用落到具体检测任务上：成本可按任务归集，也能反查“这瓶用在哪个样品的哪个项目”
async function loadTaskOptions() {
  taskOptions.value=[];
  taskLoading.value = true;
  try {
    const list:TaskRow[]=[];
    for(let offset=0;;) {
      const page=await limsApi.tasks({limit:500,offset});
      list.push(...page.rows.filter(t=>t.status==='pending' || t.retest?.status==='assigned'));
      if (!page.hasMore || !page.rows.length) break;
      offset+=page.rows.length;
    }
    taskOptions.value=list;
  } catch {
    taskOptions.value = [];
  } finally {
    taskLoading.value = false;
  }
}
function taskLabel(t: TaskRow) {
  return `${t.sampleCode} · ${t.itemName}`+(t.retest?.status==="assigned"?" · 复检 "+t.retest.code:"");
}
function onPickTask() {
  const t = taskOptions.value.find((x) => x.id === consumeForm.taskId);
  consumeForm.sampleCode=t?.sampleCode || '';
  consumeForm.retestId=t?.retest?.status==='assigned' ? t.retest.id : undefined;
}

function openConsume(b: ReagentBatch) {
  err.value = '';
  consumeBatch.value = b;
  Object.assign(consumeForm, { qty: '', sampleCode: '', purpose: '', taskId: '',retestId:undefined });
  consumeOpen.value = true;
  void loadTaskOptions();
}

async function saveConsume() {
  if (!consumeBatch.value) return;
  saving.value = true;
  err.value = '';
  try {
    await limsReagentApi.consume(consumeBatch.value.id, { ...consumeForm });
    consumeOpen.value = false;
    await refreshDetail();
  } catch (e) {
    err.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}

// ── 隔离 / 报废 ─────────────────────────────────────────────
const statusOpen = ref(false);
const statusBatch = ref<ReagentBatch | null>(null);
const statusForm = reactive({ status: 'quarantine', note: '' });

function openBatchStatus(b: ReagentBatch) {
  err.value = '';
  statusBatch.value = b;
  statusForm.status = 'quarantine';
  statusForm.note = '';
  statusOpen.value = true;
}

async function saveStatus() {
  if (!statusBatch.value) return;
  saving.value = true;
  err.value = '';
  try {
    await limsReagentApi.patchBatch(statusBatch.value.id, { ...statusForm });
    statusOpen.value = false;
    await refreshDetail();
  } catch (e) {
    err.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  const { user } = await getBootstrap();
  writable.value = user.role === 'admin' || user.perms.includes('lims:resource:update');
  await load();
  if (typeof route.query.focus === 'string' && rows.value.some(r=>r.id===route.query.focus)) await openDetail(route.query.focus);
});
</script>

<style scoped>
.rg-hint { display: block; margin-top: 4px; color: #7c93a8; font-size: 11px; }
.rg-sub { display: block; margin-top: 2px; color: #7c93a8; font-size: 11px; }
.rg-page{color:#163854}
.eyebrow{font-size:11px;letter-spacing:.14em;color:#7c93a8;margin-bottom:6px}
.rg-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:14px}
.rg-head h2{margin:0 0 6px;font-size:22px}
.rg-head p{margin:0;max-width:760px;color:#5c7183;font-size:13px;line-height:1.7}
.rg-head-ops{display:flex;align-items:center;gap:10px}
.rg-total{font-size:12px;color:#7c93a8}
.rg-body{display:grid;grid-template-columns:196px minmax(0,1fr);gap:14px;align-items:start}
.rg-nav{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:10px}
.rg-nav__group+.rg-nav__group{margin-top:10px;border-top:1px dashed #e6edf4;padding-top:10px}
.rg-nav__title{font-size:11.5px;color:#94a3b8;letter-spacing:.06em;padding:2px 6px 6px}
.rg-nav__item{display:flex;justify-content:space-between;align-items:center;width:100%;border:0;background:transparent;border-radius:8px;padding:7px 8px;font-size:13px;color:#334155;cursor:pointer;text-align:left}
.rg-nav__item:hover{background:#f1f7fe}
.rg-nav__item.active{background:#eaf3fe;color:#0b5cad;font-weight:600}
.rg-nav__item.bad b{color:#b42318}
.rg-nav__item b{font-size:12px;color:#64748b}
.rg-nav__note{margin:10px 4px 2px;font-size:11.5px;color:#94a3b8;line-height:1.7}
.rg-main{min-width:0}
.rg-toolbar{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap}
.rg-chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{font-size:12px;padding:3px 9px;border-radius:999px;background:#f1f5f9;color:#475569}
.chip.bad{background:#fee4e2;color:#b42318}
.chip.warn{background:#fef0c7;color:#b54708}
.chip.ok{background:#e7f6ec;color:#067647}
.rg-search{display:flex;gap:8px}
.input{height:32px;border:1px solid #d7e4ee;border-radius:8px;padding:0 10px;font-size:13px;color:#163854;background:#fff;min-width:120px}
.input:focus{outline:2px solid #cfe4fb;border-color:#7cb3ec}
.area{height:auto;padding:8px 10px;line-height:1.6;resize:vertical}
.tbl-wrap{background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:auto}
.tbl{width:100%;border-collapse:collapse;font-size:12.5px}
.tbl th{background:#f8fafc;text-align:left;font-weight:600;color:#5c7183;padding:8px;border-bottom:1px solid #e6edf4;white-space:nowrap}
.tbl td{padding:8px;border-bottom:1px solid #f0f4f8;vertical-align:top}
/* 操作列吸在右侧：宽屏窄屏都不用横向找按钮 */
.tbl th:last-child,.tbl td:last-child{position:sticky;right:0;background:#fff;box-shadow:-6px 0 8px -8px rgba(15,32,48,.18)}
.tbl thead th:last-child{background:#f8fafc;z-index:2}
.tbl-empty{text-align:center;color:#94a3b8;padding:26px 10px!important}
.rg-row{cursor:pointer}
.rg-row:hover{background:#f6faff}
.rg-name b{display:block;color:#163854;font-weight:600}
.rg-name small{color:#7c93a8;font-size:11.5px}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.muted{color:#7c93a8}
.danger{color:#b42318;font-weight:600}
.warnText{color:#b54708;font-weight:600}
.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11.5px;background:#f1f5f9;color:#475569}
.badge.st-ok{background:#e7f6ec;color:#067647}
.badge.st-warn{background:#fef0c7;color:#b54708}
.badge.st-alarm{background:#fee4e2;color:#b42318}
.badge.st-idle{background:#eef2f6;color:#64748b}
.tag{display:inline-block;padding:1px 7px;border-radius:6px;background:#eef4fb;color:#2b5f8f;font-size:11.5px}
.link-btn{border:0;background:transparent;color:#2563eb;font-size:12.5px;cursor:pointer;padding:0 4px}
.link-btn:disabled{color:#b6c2cd;cursor:not-allowed}
.ops{white-space:nowrap}
.btn{height:30px;padding:0 12px;border-radius:8px;border:1px solid #d7e4ee;background:#fff;color:#2b4a66;font-size:13px;cursor:pointer}
.btn.primary{background:#2563eb;border-color:#2563eb;color:#fff}
.btn.ghost{background:#fff}
.btn.mini{height:26px;padding:0 9px;font-size:12px}
.btn:disabled{opacity:.6;cursor:default}
.drawer-mask{position:fixed;inset:0;background:rgba(15,32,48,.42);display:flex;justify-content:flex-end;z-index:60}
.drawer{width:min(920px,94vw);background:#fff;height:100%;display:flex;flex-direction:column;box-shadow:-8px 0 24px rgba(16,38,58,.16)}
.drawer--sm{width:min(520px,94vw)}
.drawer__hd{display:flex;justify-content:space-between;align-items:flex-start;padding:14px 16px;border-bottom:1px solid #e6edf4}
.drawer__hd h3{margin:0 0 4px;font-size:16px}
.drawer__hd p{margin:0;font-size:12px;color:#7c93a8}
.drawer__bd{padding:14px 16px;overflow:auto;flex:1}
.drawer__ft{display:flex;align-items:center;gap:8px;padding:10px 16px;border-top:1px solid #e6edf4}
.spacer{flex:1}
.icon-btn{border:0;background:transparent;font-size:16px;color:#7c93a8;cursor:pointer}
.form-err{color:#b42318;font-size:12px}
.rg-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 14px;margin-bottom:14px}
.rg-meta>div{background:#fbfdff;border:1px solid #eef2f7;border-radius:8px;padding:7px 9px}
.rg-meta label{display:block;font-size:11.5px;color:#94a3b8;margin-bottom:2px}
.rg-meta span{font-size:13px;color:#1e293b}
.rg-meta .wide{grid-column:span 3}
.rg-sec{margin-top:14px}
.rg-sec__hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:13px}
.tbl.sub td,.tbl.sub th{padding:7px 8px;font-size:12px}
.rg-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}
.field{display:flex;flex-direction:column;gap:5px;font-size:12.5px;color:#5c7183}
.field--full{grid-column:span 2}
.field em{color:#b42318;font-style:normal;margin-left:3px}
@media (max-width:1180px){.rg-body{grid-template-columns:1fr}.rg-meta{grid-template-columns:repeat(2,minmax(0,1fr))}.rg-meta .wide{grid-column:span 2}}
</style>
