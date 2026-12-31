<template>
  <div class="cv-page">
    <header class="cv-head">
      <div>
        <div class="eyebrow">LAB / CALIBRATION</div>
        <h2>标准曲线</h2>
        <p>
          保存草稿后提交审核，由另一名有权限的人员审核通过并启用。同项目旧曲线自动停用。
          历史检测结果保留原曲线编号和响应值。
        </p>
      </div>
      <div class="cv-head-ops">
        <span v-if="summary.active" class="cv-chip ok">启用中 {{ summary.active }}</span>
        <span v-if="summary.expiring" class="cv-chip warn">30 天内到期 {{ summary.expiring }}</span>
        <span v-if="summary.expired" class="cv-chip bad">已过期 {{ summary.expired }}</span>
        <button v-if="meta?.canManage" class="btn primary" type="button" @click="newCurve">＋ 新建曲线</button>
        <span v-else class="cv-hint">只有质量负责人能建曲线，你可以查看和反算</span>
      </div>
    </header>

    <div v-if="toast.text" class="cv-toast" :class="toast.kind">{{ toast.text }}</div>

    <div class="cv-body">
      <aside class="cv-side">
        <input v-model="keyword" class="cv-input" placeholder="搜编号 / 名称 / 检测项目" @keyup.enter="load" />
        <div class="cv-status">
          <button
            v-for="f in STATUS_TABS"
            :key="f.key"
            type="button"
            class="cv-status__item"
            :class="{ on: status === f.key, bad: f.bad && f.count }"
            @click="status = f.key; load()"
          >
            <span>{{ f.label }}</span><b>{{ f.count }}</b>
          </button>
        </div>
        <div class="cv-list">
          <button
            v-for="c in rows"
            :key="c.id"
            type="button"
            class="cv-item"
            :class="{ on: editor.id === c.id }"
            @click="pick(c.id)"
          >
            <div class="cv-item__top">
              <b class="mono">{{ c.code }}</b>
              <span class="cv-badge" :class="c.status">{{ c.statusLabel }}</span>
            </div>
            <div class="cv-item__name">{{ c.name }}</div>
            <div class="cv-item__sub">{{ c.itemName }} · {{ c.pointCount }} 点 · {{ c.fitLabel }}</div>
            <div v-if="c.reagentBatch" class="cv-item__sub muted">标物 {{ c.reagentBatch }}</div>
            <div class="cv-item__eq mono">y = {{ c.eq }}</div>
            <div class="cv-item__foot">
              <span class="cv-r" :class="{ bad: c.r < minR }">r {{ c.r }}</span>
              <span v-if="c.expiresAt" class="cv-exp" :class="{ bad: c.isExpired, warn: !c.isExpired && c.daysLeft !== null && c.daysLeft <= 30 }">
                {{ c.expiresAt }}{{ c.isExpired ? ' 已过期' : c.daysLeft !== null ? ` · ${c.daysLeft} 天` : '' }}
              </span>
              <span v-else class="cv-exp muted">未设有效期</span>
            </div>
          </button>
          <div v-if="!rows.length" class="cv-empty">
            {{ meta?.canManage ? '还没有曲线，点右上角新建' : '还没有曲线，等质量负责人配制' }}
          </div>
        </div>
      </aside>

      <section class="cv-main">
        <div v-if="!editor.rows.length" class="cv-blank">
          <b>选一条曲线，或新建一条</b>
          <p>至少 3 个浓度点才能拟合，常规项目做 5–7 个点、覆盖 0.5–2 倍限值最稳；r 低于 {{ minR }} 的曲线不能启用。</p>
        </div>

        <template v-else>
          <div class="cv-card" @input="editable && (editor.dirty = true)" @change="editable && (editor.dirty = true)">
            <div class="cv-card__hd">
              <div class="cv-title">
                <b>{{ editor.id ? editor.code : '新建标准曲线' }}</b>
                <span class="cv-badge" :class="editor.status">{{ statusLabel(editor.status) }}</span>
                <small v-if="editor.dirty" class="cv-dirty">未保存</small>
              </div>
              <div class="cv-ops">
                <button v-if="editable || editor.dirty" class="btn ghost" type="button" @click="resetEditor">取消</button>
                <button
                  v-if="meta?.canManage && (editor.status === 'draft')"
                  class="btn"
                  type="button"
                  :disabled="saving"
                  @click="save"
                >{{ editor.id ? '保存修改' : '保存草稿' }}</button>
                <button
                  v-if="meta?.canManage && editor.id && editor.status === 'draft'"
                  class="btn primary"
                  type="button"
                  :disabled="saving || editor.dirty || !canActivate"
                  :title="editor.dirty ? '请先保存修改' : canActivate ? '提交后草稿锁定' : `r 需 ≥ ${minR} 才能启用`"
                  @click="decide('submit')"
                >提交审核</button>
                <button
                  v-if="meta?.canManage && editor.status === 'active'"
                  class="btn danger"
                  type="button"
                  :disabled="saving"
                  @click="retire"
                >停用</button>
              </div>
            </div>

            <div v-if="current?.submittedBy" class="cv-review">
              <span>提交人 {{ current.submittedBy }} · {{ current.submittedAt }}</span>
              <span v-if="current.reviewedBy">{{ editor.status === 'draft' ? '已退回' : '已通过' }} · {{ current.reviewedBy }} · {{ current.reviewedAt }} · {{ current.reviewNote }}</span>
              <template v-if="editor.status === 'pending' && meta?.canManage">
                <span v-if="!independent">请由创建人、最后编辑人和提交人以外的人员审核。</span>
                <template v-else>
                  <textarea v-model.trim="opinion" class="cv-inp" rows="2" maxlength="500" aria-label="审核意见" placeholder="填写审核意见或退回原因"></textarea>
                  <div><button class="btn ghost" :disabled="saving || !opinion" @click="decide('reject')">退回修改</button>
                  <button class="btn primary" :disabled="saving || !opinion || current.isExpired" @click="decide('activate')">审核通过并启用</button></div>
                </template>
              </template>
            </div>
            <div class="cv-form">
              <label class="cv-field">
                <span>检测项目 *</span>
                <select v-model="editor.itemId" class="cv-inp" :disabled="!editable">
                  <option v-for="it in meta?.items ?? []" :key="it.id" :value="it.id">{{ it.label }}</option>
                </select>
              </label>
              <label class="cv-field">
                <span>拟合方式</span>
                <select v-model="editor.fit" class="cv-inp" :disabled="!editable">
                  <option v-for="f in meta?.fits ?? []" :key="f.key" :value="f.key">{{ f.label }}</option>
                </select>
              </label>
              <label class="cv-field">
                <span>曲线名称</span>
                <input v-model="editor.name" class="cv-inp" :disabled="!editable" placeholder="例如 氨氮 2026Q4 标准曲线" />
              </label>
              <label class="cv-field">
                <span>仪器</span>
                <input v-model="editor.instrument" class="cv-inp" :disabled="!editable" placeholder="例如 UV-1800" />
              </label>
              <label class="cv-field">
                <span>标准物质批次</span>
                <select v-model="editor.reagentBatchId" class="cv-inp" :disabled="!editable">
                  <option value="">不指定（手工批号）</option>
                  <option v-for="b in batches" :key="b.id" :value="b.id">
                    {{ b.batchNo }} · {{ b.reagentName }}
                  </option>
                </select>
                <small v-if="selectedBatch" class="cv-hint">
                  余量 {{ selectedBatch.qtyLeft }}{{ selectedBatch.unit || '' }}<template v-if="selectedBatch.expireAt"> · 效期 {{ selectedBatch.expireAt }}</template>
                </small>
              </label>
              <label v-if="!editor.reagentBatchId" class="cv-field">
                <span>批号（手工）</span>
                <input v-model="editor.reagentBatch" class="cv-inp" :disabled="!editable" placeholder="例如 B-20261201" />
              </label>
              <label class="cv-field">
                <span>操作人</span>
                <input v-model="editor.operator" class="cv-inp" :disabled="!editable" placeholder="默认取当前登录人" />
              </label>
              <label class="cv-field">
                <span>制备日期</span>
                <input v-model="editor.preparedAt" class="cv-inp" type="date" :disabled="!editable" />
              </label>
              <label class="cv-field">
                <span>有效期至</span>
                <input v-model="editor.expiresAt" class="cv-inp" type="date" :disabled="!editable" />
              </label>
            </div>

            <div class="cv-points">
              <div class="cv-block-title">
                <b>浓度点</b>
                <span class="cv-sub">x = 浓度（{{ unitOf(editor.itemId) }}），y = 仪器响应值；空行会被忽略</span>
                <span v-if="!editable" class="cv-lock">受控文件，浓度点只读；要改就新建一条修订曲线</span>
                <button v-if="editable" class="btn mini" type="button" @click="addRow">＋ 加点</button>
              </div>
              <table class="cv-tbl">
                <thead>
                  <tr>
                    <th style="width:110px">级别</th>
                    <th style="width:150px">浓度 x</th>
                    <th style="width:150px">响应值 y</th>
                    <th>拟合值</th>
                    <th>偏差（相对满量程）</th>
                    <th v-if="editable" style="width:60px">操作</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(r, i) in editor.rows" :key="i">
                    <td><input v-model="r.level" class="cv-inp sm" :disabled="!editable" :placeholder="`STD-${i + 1}`" /></td>
                    <td><input v-model="r.x" class="cv-inp sm" type="number" step="any" :disabled="!editable" placeholder="浓度" /></td>
                    <td><input v-model="r.y" class="cv-inp sm" type="number" step="any" :disabled="!editable" placeholder="响应值" /></td>
                    <td class="mono">{{ preview?.residuals[i]?.fitted ?? '—' }}</td>
                    <td class="mono" :class="{ danger: preview && Math.abs(preview.residuals[i]?.rel ?? 0) > 1 }">
                      {{ preview?.residuals[i]?.residual ?? '—' }}<small v-if="preview" class="cv-pct">{{ preview.residuals[i]?.rel }}%</small>
                    </td>
                    <td v-if="editable">
                      <button class="cv-del" type="button" title="删掉这一行" @click="removeRow(i)">✕</button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div class="cv-fit">
              <div class="cv-fit__eq">
                <span class="cv-sub">拟合方程</span>
                <b class="mono">{{ preview ? `y = ${preview.eq}` : '—' }}</b>
              </div>
              <div class="cv-fit__grid">
                <div><span>相关系数 r</span><b :class="{ danger: preview && preview.r < minR }">{{ preview?.r ?? '—' }}</b></div>
                <div><span>r²</span><b>{{ preview?.r2 ?? '—' }}</b></div>
                <div><span>点数</span><b>{{ preview?.count ?? editor.rows.length }}</b></div>
                <div><span>线性范围</span><b>{{ preview ? `${preview.xMin}–${preview.xMax}` : '—' }} {{ unitOf(editor.itemId) }}</b></div>
              </div>
              <div v-if="preview && preview.r < minR" class="cv-warn">
                r = {{ preview.r }} 低于 {{ minR }}：这条曲线只能存草稿，不能启用。先看偏差列哪个点偏得最多。
              </div>
              <div v-else-if="preview" class="cv-ok">r = {{ preview.r }} ≥ {{ minR }}，满足启用条件。</div>
            </div>
          </div>

          <div v-if="editor.id && editor.status === 'active'" class="cv-card">
            <div class="cv-card__hd">
              <div class="cv-title"><b>用这条曲线反算浓度</b><span class="cv-sub">响应值 → 浓度，超出线性范围会直接标出来</span></div>
            </div>
            <div class="cv-apply">
              <textarea
                v-model="apply.text"
                class="cv-inp"
                rows="2"
                placeholder="粘贴仪器响应值，逗号、空格或换行分隔，例如 0.205, 0.4022 0.81"
              />
              <button class="btn primary" type="button" :disabled="apply.loading" @click="runApply">反算</button>
            </div>
            <div v-if="apply.error" class="cv-warn">{{ apply.error }}</div>
            <div v-if="apply.result" class="cv-apply-result">
              <div class="cv-apply-hd">
                <span class="mono">{{ apply.result.curveCode }} · y = {{ apply.result.eq }}</span>
                <span class="cv-sub">范围 {{ apply.result.range[0] }}–{{ apply.result.range[1] }}{{ apply.result.unit }}</span>
              </div>
              <table class="cv-tbl">
                <thead><tr><th>响应值</th><th>浓度（{{ apply.result.unit }}）</th><th>是否在线性范围</th></tr></thead>
                <tbody>
                  <tr v-for="(r, i) in apply.result.results" :key="i">
                    <td class="mono">{{ r.response }}</td>
                    <td class="mono"><b :class="{ danger: r.belowZero }">{{ r.concentration }}</b></td>
                    <td>
                      <span class="cv-badge" :class="r.inRange ? 'active' : 'retired'">{{ r.inRange ? '范围内' : '超范围' }}</span>
                      <small v-if="r.belowZero" class="danger"> 反算为负，低于曲线截距</small>
                    </td>
                  </tr>
                </tbody>
              </table>
              <div v-if="apply.result.notice" class="cv-warn">{{ apply.result.notice }}</div>
            </div>
          </div>

          <div v-if="editor.id && editor.note" class="cv-note">备注：{{ editor.note }}</div>
        </template>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
const route = useRoute();
import { limsCurveApi, limsReagentApi, type CurveApplyResult, type CurveDetail, type CurveMeta, type CurveRow, type UsableBatch } from './lims-api';

interface RowDraft { level: string; x: string; y: string }

const meta = ref<CurveMeta | null>(null);
const rows = ref<CurveRow[]>([]);
const summary = reactive({ pending: 0, total: 0, active: 0, draft: 0, retired: 0, expiring: 0, expired: 0, lowR: 0 });
const status = ref('');
const keyword = ref('');
const saving = ref(false);
const toast = reactive({ text: '', kind: 'info' as 'info' | 'ok' | 'err' });

const batches = ref<UsableBatch[]>([]);
const selectedBatch = computed(() => batches.value.find((b) => b.id === editor.reagentBatchId) || null);
const editor = reactive({
  id: '',
  code: '',
  status: 'draft' as 'draft' | 'pending' | 'active' | 'retired',
  itemId: '',
  name: '',
  fit: 'linear' as 'linear' | 'linear_1x',
  instrument: '',
  reagentBatch: '',
  reagentBatchId: '',
  operator: '',
  preparedAt: '',
  expiresAt: '',
  note: '',
  rows: [] as RowDraft[],
  dirty: false,
});

const apply = reactive({ text: '', result: null as CurveApplyResult | null, error: '', loading: false });

const minR = computed(() => meta.value?.minR ?? 0.999);
const current = ref<CurveDetail>();
const opinion = ref('');
const independent = computed(() => {
  const row = current.value;
  return !!row && ![row.createdBy,row.editedBy,row.submittedBy].includes(meta.value?.account ?? '');
});
const editable = computed(() => (meta.value?.canManage ?? false) && editor.status === 'draft');

const STATUS_TABS = computed(() => [
  { key: '', label: '全部', count: summary.total, bad: false },
  { key: 'active', label: '启用中', count: summary.active, bad: false },
  { key: 'pending', label: '待审核', count: summary.pending, bad: false },
  { key: 'draft', label: '草稿', count: summary.draft, bad: false },
  { key: 'retired', label: '已停用', count: summary.retired, bad: false },
  { key: 'expiring', label: '临期/过期', count: summary.expiring + summary.expired, bad: true },
]);

function say(text: string, kind: 'info' | 'ok' | 'err' = 'info') {
  toast.text = text;
  toast.kind = kind;
  window.setTimeout(() => { if (toast.text === text) toast.text = ''; }, 4200);
}

function statusLabel(s: string) {
  return { draft: '草稿', pending: '待审核', active: '启用中', retired: '已停用' }[s] ?? s;
}

function unitOf(itemId: string) {
  return meta.value?.items.find((i) => i.id === itemId)?.unit ?? '';
}

/** 前端即时拟合（与后端同一套最小二乘）：边填边看，不用等保存 */
const preview = computed(() => {
  const pts = editor.rows
    .filter((r) => String(r.x).trim() !== '' && String(r.y).trim() !== '')
    .map((r, i) => ({ level: r.level || `STD-${i + 1}`, x: Number(r.x), y: Number(r.y) }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length < 3 || new Set(pts.map((p) => p.x)).size < 2) return null;
  const w = pts.map((p) => (editor.fit === 'linear_1x' && p.x > 0 ? 1 / p.x : 1));
  const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
  const sw = sum(w);
  const swx = sum(pts.map((p, i) => w[i] * p.x));
  const swy = sum(pts.map((p, i) => w[i] * p.y));
  const swxx = sum(pts.map((p, i) => w[i] * p.x * p.x));
  const swxy = sum(pts.map((p, i) => w[i] * p.x * p.y));
  const den = sw * swxx - swx * swx;
  if (Math.abs(den) < 1e-12) return null;
  const slope = (sw * swxy - swx * swy) / den;
  const intercept = (swxx * swy - swx * swxy) / den;
  const mx = sum(pts.map((p) => p.x)) / pts.length;
  const my = sum(pts.map((p) => p.y)) / pts.length;
  const sxy = sum(pts.map((p) => (p.x - mx) * (p.y - my)));
  const sxx = sum(pts.map((p) => (p.x - mx) ** 2));
  const syy = sum(pts.map((p) => (p.y - my) ** 2));
  const r = sxx === 0 || syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
  const scale = Math.max(...pts.map((p) => Math.abs(p.y)), 1e-9);
  const residuals = pts.map((p) => {
    const residual = p.y - (slope * p.x + intercept);
    return {
      level: p.level,
      x: p.x,
      y: p.y,
      fitted: round6(slope * p.x + intercept),
      residual: round6(residual),
      // 相对满量程的百分比：跨项目可读，400mg/L 和 0.4mg/L 用同一把尺子
      rel: round6((residual / scale) * 100),
    };
  });
  const xs = pts.map((p) => p.x);
  return {
    slope, intercept,
    r: Math.round(r * 1e6) / 1e6,
    r2: Math.round(r * r * 1e6) / 1e6,
    eq: `${fmt(slope)}x ${intercept >= 0 ? '+' : '−'} ${fmt(Math.abs(intercept))}`,
    xMin: Math.min(...xs), xMax: Math.max(...xs),
    count: pts.length,
    residuals,
  };
});

const canActivate = computed(() => !!preview.value && preview.value.r >= minR.value && !saving.value);

function round6(n: number) { return Math.round(n * 1e6) / 1e6; }
function fmt(n: number) {
  if (n === 0) return '0';
  return String(Number(n.toPrecision(6)));
}

function today() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function blankRows(): RowDraft[] {
  return Array.from({ length: 5 }, (_, i) => ({ level: `STD-${i + 1}`, x: '', y: '' }));
}

function fillEditor(d: CurveDetail) {
  current.value = d;
  opinion.value = '';
  editor.id = d.id;
  editor.code = d.code;
  editor.status = d.status;
  editor.itemId = d.itemId;
  editor.name = d.name ?? '';
  editor.fit = d.fit;
  editor.instrument = d.instrument ?? '';
  editor.reagentBatch = d.reagentBatch ?? '';
  editor.reagentBatchId = d.reagentBatchId ?? '';
  // 老曲线绑的批次可能已用完/过期，不在可选清单里：补一条只读项，避免下拉显示成“不指定”把原绑定清掉
  if (editor.reagentBatchId && !batches.value.some((b) => b.id === editor.reagentBatchId)) {
    batches.value.push({
      id: editor.reagentBatchId, batchNo: d.reagentBatch || editor.reagentBatchId, qtyLeft: 0,
      unit: null, expireAt: null, reagentId: '', reagentName: d.reagentName || '（已不可用批次）',
      kind: 'standard', grade: null, spec: null,
    });
  }
  editor.operator = d.operator ?? '';
  editor.preparedAt = d.preparedAt ?? '';
  editor.expiresAt = d.expiresAt ?? '';
  editor.note = d.note ?? '';
  editor.rows = d.points.map((p) => ({ level: p.level, x: String(p.x), y: String(p.y) }));
  editor.dirty = false;
  apply.text = '';
  apply.result = null;
  apply.error = '';
}

function newCurve() {
  if (!meta.value?.canManage) { say('只有质量负责人能新建曲线', 'err'); return; }
  current.value = undefined;
  opinion.value = '';
  editor.id = '';
  editor.code = '';
  editor.status = 'draft';
  editor.itemId = meta.value.items[0]?.id ?? '';
  editor.name = '';
  editor.fit = 'linear';
  editor.instrument = '';
  editor.reagentBatch = '';
  editor.reagentBatchId = '';
  editor.operator = '';
  editor.preparedAt = today();
  editor.expiresAt = '';
  editor.note = '';
  editor.rows = blankRows();
  editor.dirty = true;
  apply.text = '';
  apply.result = null;
  apply.error = '';
}

function resetEditor() {
  if (!rows.value.length) { newCurve(); return; }
  pick(rows.value[0].id);
}

function addRow() {
  editor.rows.push({ level: `STD-${editor.rows.length + 1}`, x: '', y: '' });
  editor.dirty = true;
}

function removeRow(i: number) {
  editor.rows.splice(i, 1);
  editor.dirty = true;
}

function parsePoints() {
  // 空行不算点；只传填了数对的行
  return editor.rows
    .filter((r) => String(r.x).trim() !== '' && String(r.y).trim() !== '')
    .map((r, i) => ({ level: r.level || `STD-${i + 1}`, x: Number(r.x), y: Number(r.y) }));
}

async function save() {
  if (!meta.value?.canManage) return;
  if (!editor.itemId) { say('先选检测项目', 'err'); return; }
  const points = parsePoints();
  if (points.length < 3) { say('至少填 3 个浓度点（空行会被忽略）', 'err'); return; }
  saving.value = true;
  try {
    const body = {
      version: current.value?.version ?? '',
      itemId: editor.itemId,
      name: editor.name,
      fit: editor.fit,
      instrument: editor.instrument,
      reagentBatch: editor.reagentBatch,
      reagentBatchId: editor.reagentBatchId || null,
      operator: editor.operator,
      preparedAt: editor.preparedAt,
      expiresAt: editor.expiresAt,
      note: editor.note,
      points,
    };
    if (editor.id) {
      const d = await limsCurveApi.update(editor.id, body);
      fillEditor(d);
      say(`已保存 ${d.code}，r = ${d.r}`, 'ok');
    } else {
      const d = await limsCurveApi.create(body);
      fillEditor(d);
      say(`已建 ${d.code}（草稿），r = ${d.r}；确认无误后点「提交审核」`, 'ok');
    }
    await load();
  } catch (e: any) {
    say(e?.message ?? '保存失败', 'err');
  } finally {
    saving.value = false;
  }
}

async function decide(step: 'submit' | 'activate' | 'reject') {
  if (!current.value || saving.value) return;
  saving.value = true;
  try {
    const d = await limsCurveApi.decide(editor.id, step, current.value.version, opinion.value);
    fillEditor(d);
    say({submit:'已提交审核',activate:'已启用，同项目旧曲线已停用',reject:'已退回草稿'}[step], 'ok');
    status.value = '';
    await load();
  } catch (e: any) { say(e?.message ?? '操作失败', 'err'); }
  finally { saving.value = false; }
}

async function retire() {
  if (!editor.id) return;
  saving.value = true;
  try {
    const d = await limsCurveApi.retire(editor.id, '手工停用');
    fillEditor(d);
    say(`${d.code} 已停用，历史质控仍然引用得到`, 'ok');
    await load();
  } catch (e: any) {
    say(e?.message ?? '停用失败', 'err');
  } finally {
    saving.value = false;
  }
}

async function runApply() {
  if (!editor.id) return;
  const values = apply.text
    .split(/[\s,，;；]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => Number(t));
  if (!values.length || !values.every(Number.isFinite)) { apply.result = null; apply.error = '填一个或多个响应值再点反算'; return; }
  apply.loading = true;
  apply.error = '';
  try {
    apply.result = await limsCurveApi.apply(editor.id, values);
  } catch (e: any) {
    apply.result = null;
    apply.error = e?.message ?? '反算失败';
  } finally {
    apply.loading = false;
  }
}

async function load() {
  try {
    // 一次拉全量，侧栏计数和过滤都在本地算，切页签不会让数字跳
    const res = await limsCurveApi.list({ keyword: keyword.value, limit: '200' });
    const all = res.rows;
    summary.total = all.length;
    summary.active = all.filter((r) => r.status === 'active').length;
    summary.pending = all.filter(r=>r.status === 'pending').length;
    summary.draft = all.filter((r) => r.status === 'draft').length;
    summary.retired = all.filter((r) => r.status === 'retired').length;
    summary.expired = all.filter((r) => r.status === 'active' && r.isExpired).length;
    summary.expiring = all.filter((r) => r.status === 'active' && !r.isExpired && r.daysLeft !== null && r.daysLeft <= 30).length;
    summary.lowR = all.filter((r) => r.r < minR.value).length;
    if (!status.value) rows.value = all;
    else if (status.value === 'expiring') rows.value = all.filter((r) => r.status === 'active' && (r.isExpired || (r.daysLeft !== null && r.daysLeft <= 30)));
    else rows.value = all.filter((r) => r.status === status.value);
  } catch (e: any) {
    say(e?.message ?? '加载曲线失败', 'err');
  }
}

async function pick(id: string) {
  try {
    fillEditor(await limsCurveApi.detail(id));
  } catch (e: any) {
    say(e?.message ?? '读取曲线失败', 'err');
  }
}

async function loadBatches() {
  try {
    batches.value = (await limsReagentApi.usableBatches()).rows;
  } catch { batches.value = []; }
}

onMounted(async () => {
  try {
    meta.value = await limsCurveApi.meta();
  } catch (e: any) {
    say(e?.message ?? '读取曲线配置失败', 'err');
  }
  await Promise.all([load(), loadBatches()]);
  if (typeof route.query.focus === 'string') await pick(route.query.focus);
});
</script>

<style scoped>
.cv-hint { display: block; margin-top: 4px; color: #7c93a8; font-size: 11px; }
.cv-item__sub.muted { color: #8ea3b6; }
.cv-page { color: #163854; }
.eyebrow { font-size: 11px; letter-spacing: .14em; color: #7c93a8; margin-bottom: 6px; }
.cv-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 14px; }
.cv-head h2 { margin: 0 0 6px; font-size: 22px; }
.cv-head p { margin: 0; max-width: 820px; color: #5c7183; font-size: 13px; line-height: 1.7; }
.cv-head-ops { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.cv-hint { font-size: 12px; color: #7c93a8; max-width: 220px; text-align: right; line-height: 1.5; }
.cv-chip { font-size: 12px; padding: 3px 10px; border-radius: 999px; border: 1px solid #dbe6f0; background: #fff; color: #40607a; }
.cv-chip.ok { color: #067647; border-color: #b7e4c7; background: #f0fbf4; }
.cv-chip.warn { color: #b45309; border-color: #f3d9a4; background: #fffbf0; }
.cv-chip.bad { color: #b42318; border-color: #f5c2bd; background: #fef3f2; }

.cv-toast { margin-bottom: 10px; font-size: 12.5px; padding: 8px 12px; border-radius: 8px; border: 1px solid #dbe6f0; background: #f8fbff; color: #33556f; }
.cv-toast.ok { border-color: #b7e4c7; background: #f0fbf4; color: #067647; }
.cv-toast.err { border-color: #f5c2bd; background: #fef3f2; color: #b42318; }

.cv-body { display: grid; grid-template-columns: 292px minmax(0, 1fr); gap: 14px; align-items: start; }
.cv-side { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; position: sticky; top: 8px; }
.cv-input, .cv-inp { width: 100%; box-sizing: border-box; border: 1px solid #d5e5f1; border-radius: 8px; background: #fff; color: #12314a; font-size: 12.5px; padding: 7px 9px; color-scheme: light; }
.cv-input:focus, .cv-inp:focus { outline: 2px solid #cfe4fb; border-color: #7cb3ec; }
.cv-inp.sm { padding: 5px 7px; font-size: 12px; }
.cv-inp:disabled { background: #f5f8fb; color: #526b80; border-color: #e6edf4; cursor: not-allowed; }
.cv-tbl .cv-inp:disabled { background: transparent; border-color: transparent; padding-left: 2px; }
.cv-lock { font-size: 11.5px; color: #7c93a8; border-left: 2px solid #e2e8f0; padding-left: 8px; }
.cv-status { margin: 10px 0 8px; display: flex; flex-direction: column; gap: 2px; }
.cv-status__item { display: flex; justify-content: space-between; align-items: center; height: 30px; padding: 0 9px; border: 0; background: transparent; border-radius: 7px; color: #47657d; font-size: 12.5px; cursor: pointer; }
.cv-status__item:hover { background: #f4f9ff; }
.cv-status__item.on { background: #eaf4ff; color: #1d4ed8; font-weight: 600; }
.cv-status__item b { font-weight: 600; color: #7c93a8; }
.cv-status__item.bad b { color: #b42318; }

.cv-list { display: flex; flex-direction: column; gap: 6px; max-height: calc(100vh - 280px); overflow: auto; padding-right: 2px; }
.cv-item { text-align: left; border: 1px solid #e6edf4; background: #fff; border-radius: 10px; padding: 9px 10px; cursor: pointer; display: flex; flex-direction: column; gap: 4px; }
.cv-item:hover { border-color: #bfd8ee; background: #fafdff; }
.cv-item.on { border-color: #7cb3ec; box-shadow: 0 0 0 2px #e6f1fb inset; background: #f7fbff; }
.cv-item__top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.cv-item__top b { font-size: 12px; letter-spacing: .02em; color: #0f3a5f; }
.cv-item__name { font-size: 12px; color: #375a75; }
.cv-item__sub { font-size: 11px; color: #8ba2b6; }
.cv-item__eq { font-size: 11.5px; color: #7c93a8; }
.cv-item__foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 11px; color: #7c93a8; }
.cv-r { font-family: ui-monospace, Menlo, monospace; color: #5c7183; }
.cv-r.bad { color: #b42318; }
.cv-exp.warn { color: #b45309; }
.cv-exp.bad { color: #b42318; }
.cv-exp.muted { color: #9aafc0; }
.cv-empty { font-size: 12px; color: #7c93a8; padding: 18px 6px; text-align: center; line-height: 1.6; }

.cv-badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; border: 1px solid #dbe6f0; color: #5c7183; background: #f8fafc; }
.cv-badge.active { color: #067647; border-color: #b7e4c7; background: #f0fbf4; }
.cv-review { display:grid; gap:9px; padding:12px; margin:12px 0; font-size:13px; color:#1e40af; background:#eff6ff; border-radius:8px; overflow-wrap:anywhere; }
.cv-review .btn { margin-right:8px; }
.cv-badge.pending { background:#eff6ff; border-color:#bfdbfe; color:#1d4ed8; }
.cv-badge.draft { color: #b45309; border-color: #f3d9a4; background: #fffbf0; }
.cv-badge.retired { color: #667085; border-color: #e4e7ec; background: #f9fafb; }

.cv-main { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cv-blank { background: #fff; border: 1px dashed #cfdeeb; border-radius: 12px; padding: 40px; text-align: center; color: #5c7183; }
.cv-blank b { font-size: 15px; color: #163854; }
.cv-blank p { font-size: 12.5px; margin: 8px 0 0; }
.cv-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; }
.cv-card__hd { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.cv-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.cv-title b { font-size: 15px; }
.cv-dirty { font-size: 11px; color: #b45309; background: #fffbf0; border: 1px solid #f3d9a4; border-radius: 999px; padding: 1px 7px; }
.cv-ops { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.cv-ops .btn.danger { background: #fff; border: 1px solid #f5c2bd; color: #b42318; }
.cv-ops .btn.danger:hover { background: #fef3f2; }
.cv-pct { margin-left: 4px; font-size: 10.5px; color: #98a2b3; }

.cv-form { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px 12px; margin-bottom: 12px; }
.cv-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #5c7183; }
.cv-field span { color: #5c7183; }

.cv-points { border-top: 1px solid #eef3f8; padding-top: 10px; }
.cv-block-title { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.cv-block-title b { font-size: 13px; }
.cv-sub { font-size: 11.5px; color: #7c93a8; }
.cv-block-title .btn { margin-left: auto; }

.cv-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.cv-tbl th { background: #f8fafc; text-align: left; font-weight: 600; color: #5c7183; padding: 6px 8px; border-bottom: 1px solid #e6edf4; white-space: nowrap; }
.cv-tbl td { padding: 5px 8px; border-bottom: 1px solid #f0f4f8; color: #25415a; }
.cv-del { border: 0; background: transparent; color: #98a2b3; cursor: pointer; font-size: 12px; }
.cv-del:hover { color: #b42318; }
.danger { color: #b42318 !important; }

.cv-fit { margin-top: 12px; border-top: 1px solid #eef3f8; padding-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.cv-fit__eq { display: flex; align-items: baseline; gap: 10px; }
.cv-fit__eq b { font-size: 16px; color: #0f3a5f; }
.cv-fit__grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.cv-fit__grid > div { background: #f8fbff; border: 1px solid #e6eff8; border-radius: 8px; padding: 7px 9px; display: flex; flex-direction: column; gap: 3px; }
.cv-fit__grid span { font-size: 11px; color: #7c93a8; }
.cv-fit__grid b { font-size: 13.5px; font-family: ui-monospace, Menlo, monospace; }
.cv-warn { font-size: 12px; color: #b42318; background: #fef3f2; border: 1px solid #f5c2bd; border-radius: 8px; padding: 7px 10px; }
.cv-ok { font-size: 12px; color: #067647; background: #f0fbf4; border: 1px solid #b7e4c7; border-radius: 8px; padding: 7px 10px; }

.cv-apply { display: flex; gap: 10px; align-items: flex-start; }
.cv-apply textarea { flex: 1; min-height: 46px; resize: vertical; }
.cv-apply-result { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.cv-apply-hd { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: #47657d; }
.cv-apply-hd .mono { color: #33556f; }
.cv-note { font-size: 12px; color: #5c7183; background: #fff; border: 1px dashed #dbe6f0; border-radius: 10px; padding: 9px 12px; }

@media (max-width: 1180px) {
  .cv-body { grid-template-columns: 1fr; }
  .cv-side { position: static; }
  .cv-list { max-height: 260px; }
  .cv-form { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cv-fit__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
