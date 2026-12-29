<script setup lang="ts">
/**
 * 编号规则（LIMS 后台）
 *
 * 为什么要做成可配：客户的单号习惯是评审时会被翻出来看的"制度"。
 * A 家要 WT202612290001，B 家要 WT-2026-0001（按年重置），C 家要"合同前缀 + 年月 + 3 位"。
 * 写死在代码里，每换一个客户就得改一次代码重新发版，私有化交付时根本扛不住。
 *
 * 三条不能破的底线：
 *  1. 改规则只影响之后新建的单据，历史单号一个字符都不改（否则已发的报告和台账对不上）。
 *  2. 必须有且只有一个流水号段，否则一定撞号。
 *  3. 取号时如果撞上已有单号，服务端会顺延——这里把预览和"撞号提示"提前露出来，别等真取号才发现。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { limsNumberingApi, type CodeRule, type CodeRules, type CodeSegment } from './lims-api';

const toast = reactive({ text: '', kind: 'info' as 'info' | 'ok' | 'err' });
let toastTimer = 0;
function say(text: string, kind: 'info' | 'ok' | 'err' = 'info') {
  toast.text = text; toast.kind = kind;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.text = ''; }, 4600);
}

const meta = ref<CodeRules | null>(null);
const loading = ref(false);
const saving = ref(false);
const active = ref('entrust');

/** 编辑态：和选中规则一一对应，切对象时整体替换（不做"未保存提示"的拦截，点保存才算数） */
const draft = reactive({
  kind: '',
  label: '',
  enabled: true,
  segments: [] as CodeSegment[],
  separator: '',
  resetPeriod: 'day',
  seqLength: 4,
  startSeq: 1,
  lastNo: null as string | null,
});
const dirty = ref(false);

const current = computed<CodeRule | undefined>(() => meta.value?.kinds.find((k) => k.kind === active.value));

function pick(kind: string) {
  active.value = kind;
  const rule = meta.value?.kinds.find((k) => k.kind === kind);
  if (!rule) return;
  draft.kind = rule.kind;
  draft.label = rule.label;
  draft.enabled = rule.enabled;
  draft.segments = rule.segments.map((s) => ({ ...s }));
  draft.separator = rule.separator;
  draft.resetPeriod = rule.resetPeriod;
  draft.seqLength = rule.seqLength;
  draft.startSeq = rule.startSeq;
  draft.lastNo = rule.lastNo;
  dirty.value = false;
  void loadIssued(kind);
}

const issued = ref<{ label: string; total: number; rows: Array<{ no: string; title: string; client: string; at: string; by: string }> } | null>(null);
async function loadIssued(kind = draft.kind) {
  try { issued.value = await limsNumberingApi.issued(kind, 12); } catch { issued.value = null; }
}

async function load() {
  loading.value = true;
  try {
    const res = await limsNumberingApi.rules();
    meta.value = res;
    pick(res.kinds.some((k) => k.kind === active.value) ? active.value : res.kinds[0]?.kind ?? 'entrust');
  } catch (e) { say((e as Error).message, 'err'); }
  finally { loading.value = false; }
}

// ── 编辑器 ──────────────────────────────────────────────────
const SEG_LABEL: Record<string, string> = { text: '固定文本', date: '日期', seq: '流水号' };

function addSegment(type: 'text' | 'date' | 'seq') {
  if (type === 'seq' && draft.segments.some((s) => s.type === 'seq')) { say('已经有流水号段了，一个规则只能有一个', 'err'); return; }
  if (draft.segments.length >= 6) { say('最多 6 段，单据上印不下', 'err'); return; }
  draft.segments.push(type === 'text' ? { type, value: '' } : type === 'date' ? { type, format: 'yyyyMMdd' } : { type });
  dirty.value = true;
}

function removeSegment(i: number) {
  if (draft.segments.length <= 1) { say('至少要留一个段', 'err'); return; }
  draft.segments.splice(i, 1);
  dirty.value = true;
}

function move(i: number, dir: -1 | 1) {
  const j = i + dir;
  if (j < 0 || j >= draft.segments.length) return;
  const [s] = draft.segments.splice(i, 1);
  draft.segments.splice(j, 0, s);
  dirty.value = true;
}

function touch() { dirty.value = true; }

// ── 预览：本地按同一套规则拼，跟服务端算法一一对应（保存后以服务端返回为准）──────────
function pad2(n: number) { return String(n).padStart(2, '0'); }

function formatDate(format: string) {
  const d = new Date();
  const yy = String(d.getFullYear());
  const mm = pad2(d.getMonth() + 1);
  const dd = pad2(d.getDate());
  switch (format) {
    case 'yyyy': return yy;
    case 'yyyyMM': return `${yy}${mm}`;
    case 'yyMM': return `${yy.slice(2)}${mm}`;
    case 'yyMMdd': return `${yy.slice(2)}${mm}${dd}`;
    case 'MMdd': return `${mm}${dd}`;
    default: return `${yy}${mm}${dd}`;
  }
}

function render(seq: number) {
  const parts = draft.segments.map((s) => {
    if (s.type === 'text') return s.value ?? '';
    if (s.type === 'seq') return String(seq).padStart(Math.min(Math.max(draft.seqLength, 1), 8), '0');
    return formatDate(s.format ?? 'yyyyMMdd');
  });
  return parts.join(draft.separator);
}

const localPreview = computed(() => {
  const base = Math.max(1, Number(draft.startSeq) || 1);
  return [0, 1, 2].map((i) => render(base + i));
});
const seqMissing = computed(() => !draft.segments.some((s) => s.type === 'seq'));
/** 启用的规则预览由服务端算：它知道库里哪些号已被占用，会顺延，和真实取号一致 */
const serverPreview = ref<{ preview: string[]; previewSkipped?: number } | null>(null);
const previewNums = computed(() => {
  if (!draft.enabled) return current.value?.preview ?? [];
  return serverPreview.value?.preview?.length ? serverPreview.value.preview : localPreview.value;
});
const previewSkipped = computed(() => serverPreview.value?.previewSkipped ?? 0);

let previewTimer: ReturnType<typeof setTimeout> | null = null;
watch(
  () => [draft.kind, draft.enabled, draft.separator, draft.seqLength, draft.startSeq, draft.resetPeriod, JSON.stringify(draft.segments)],
  () => {
    if (previewTimer) clearTimeout(previewTimer);
    if (!draft.enabled || !draft.segments.some((s) => s.type === 'seq')) { serverPreview.value = null; return; }
    // 起始号只在流水为空时生效：已有流水时从真实下一个号接着预演
    const base = Math.max(1, Number(draft.startSeq) || 1, Number(current.value?.nextSeq) || 0);
    previewTimer = setTimeout(async () => {
      try {
        const res = await limsNumberingApi.preview(draft.kind, { ...draft, startSeq: base });
        serverPreview.value = res;
      } catch { serverPreview.value = null; }
    }, 220);
  },
  { immediate: true },
);
const textEmpty = computed(() => draft.segments.some((s) => s.type === 'text' && !String(s.value ?? '').trim()));

async function save() {
  if (saving.value) return;
  if (seqMissing.value) { say('必须有一个流水号段', 'err'); return; }
  if (textEmpty.value) { say('固定文本段不能为空', 'err'); return; }
  saving.value = true;
  try {
    const res = await limsNumberingApi.save(draft.kind, {
      enabled: draft.enabled,
      segments: draft.segments,
      separator: draft.separator,
      resetPeriod: draft.resetPeriod,
      seqLength: draft.seqLength,
      startSeq: draft.startSeq,
    });
    const idx = meta.value?.kinds.findIndex((k) => k.kind === res.kind) ?? -1;
    if (meta.value && idx >= 0) meta.value.kinds.splice(idx, 1, res);
    pick(res.kind);
    say(`「${res.label}」规则已保存，下一个号：${res.preview[0]}${res.enabled ? '' : '（停用，按旧格式）'}`, 'ok');
    void loadIssued(res.kind);
    void load();
  } catch (e) { say((e as Error).message, 'err'); }
  finally { saving.value = false; }
}

onMounted(load);
</script>

<template>
  <div class="num-page">
    <header class="num-head">
      <div>
        <div class="eyebrow">LAB / NUMBERING</div>
        <h2>编号规则</h2>
        <p>委托单号、样品编号、报告编号按客户习惯拼装：固定前缀 + 日期 + 流水号，可设分隔符与重置周期。改规则只影响之后新建的单据，历史单号不改。</p>
      </div>
      <button v-if="dirty || saving" class="btn primary" type="button" :disabled="saving" @click="save">
        {{ saving ? '保存中…' : '保存规则' }}
      </button>
      <span v-else class="num-saved">已与服务端一致</span>
    </header>

    <div class="num-body">
      <aside class="num-nav">
        <button
          v-for="k in meta?.kinds ?? []"
          :key="k.kind"
          type="button"
          class="num-nav__item"
          :class="{ active: active === k.kind }"
          @click="pick(k.kind)"
        >
          <span class="num-nav__txt">
            <b>{{ k.label }}</b>
            <small :class="{ 'is-off': !k.enabled }">{{ k.preview[0] }}</small>
          </span>
          <i v-if="!k.enabled" class="num-nav__off">停</i>
        </button>
        <p v-if="!meta && loading" class="num-nav__empty">加载中…</p>
      </aside>

      <section class="num-main">
        <!-- 段编辑器：点"加一段"就往里塞，顺序即拼装顺序 -->
        <div class="card">
          <div class="card-head">
            <b>号码构成</b>
            <label class="switch">
              <input v-model="draft.enabled" type="checkbox" @change="touch" />
              <span>{{ draft.enabled ? '启用（新建单据按此规则取号）' : '停用（回退旧格式 ' + (current?.legacyKey ?? '') + ' + 日期 + 4 位）' }}</span>
            </label>
          </div>

          <div class="segs">
            <div v-for="(s, i) in draft.segments" :key="i" class="seg" :class="'seg--' + s.type">
              <span class="seg__tag">{{ SEG_LABEL[s.type] }}</span>
              <input
                v-if="s.type === 'text'"
                v-model="s.value"
                class="seg__input"
                maxlength="12"
                placeholder="如 WT"
                @input="touch"
              />
              <select v-else-if="s.type === 'date'" v-model="s.format" class="seg__input" @change="touch">
                <option v-for="f in meta?.dateFormats ?? ['yyyyMMdd']" :key="f" :value="f">{{ f }}</option>
              </select>
              <span v-else class="seg__seq">
                流水号 {{ draft.seqLength }} 位
                <em>（{{ draft.resetPeriod === 'never' ? '不重置' : draft.resetPeriod === 'year' ? '每年' : draft.resetPeriod === 'month' ? '每月' : '每日' }}从 {{ draft.startSeq }} 起）</em>
              </span>
              <span class="seg__ops">
                <button type="button" class="mini" title="前移" @click="move(i, -1)">↑</button>
                <button type="button" class="mini" title="后移" @click="move(i, 1)">↓</button>
                <button type="button" class="mini danger" title="删除" @click="removeSegment(i)">✕</button>
              </span>
            </div>
            <p v-if="!draft.segments.length" class="seg-empty">还没有段，先加一个前缀</p>
          </div>

          <div class="seg-actions">
            <button type="button" class="btn ghost" @click="addSegment('text')">＋ 固定文本</button>
            <button type="button" class="btn ghost" @click="addSegment('date')">＋ 日期</button>
            <button type="button" class="btn ghost" :disabled="draft.segments.some((s) => s.type === 'seq')" @click="addSegment('seq')">＋ 流水号</button>
            <span v-if="seqMissing" class="hint hint--bad">缺流水号段，会撞号，保存不了</span>
          </div>
        </div>

        <!-- 参数：分隔符 / 重置周期 / 位数 / 起始号 -->
        <div class="card">
          <div class="card-head"><b>流水与分隔</b></div>
          <div class="params">
            <label class="field">
              <span>段间连接符</span>
              <input v-model="draft.separator" class="input" maxlength="2" placeholder="留空即不加" @input="touch" />
              <small>选填：- _ 或不填</small>
            </label>
            <label class="field">
              <span>重置周期</span>
              <select v-model="draft.resetPeriod" class="input" @change="touch">
                <option v-for="o in meta?.resetOptions ?? []" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
              <small>按日重置＝每天从 1 开始</small>
            </label>
            <label class="field">
              <span>流水位数</span>
              <input v-model.number="draft.seqLength" class="input" type="number" min="1" max="8" @input="touch" />
              <small>1–8 位，不足补 0</small>
            </label>
            <label class="field">
              <span>起始流水号</span>
              <input v-model.number="draft.startSeq" class="input" type="number" min="1" max="99999999" @input="touch" />
              <small>迁库或有旧号时从这里接上</small>
            </label>
          </div>
        </div>

        <!-- 实时预览 -->
        <div class="card preview">
          <div class="card-head">
            <b>实时预览</b>
            <span v-if="current?.lastNo" class="muted">最近实际生成：<b>{{ current.lastNo }}</b></span>
          </div>
          <div class="preview__nums">
            <span v-for="(n, i) in previewNums" :key="i" class="preview__no" :class="{ first: i === 0 }">{{ n }}</span>
          </div>
          <p v-if="!draft.enabled" class="hint hint--warn">当前为停用：新建单据仍按旧格式取号（{{ current?.legacyKey }} + yyyyMMdd + 4 位），上面的号就是旧格式的下一个号；启用并保存后才会按本页规则拼。</p>
          <p v-if="current?.previewConflict" class="hint hint--warn">预览号在台账里已存在：服务端取号时会自动顺延，不会重复。</p>
          <p v-else-if="previewSkipped" class="hint">有 {{ previewSkipped }} 个号已被历史单据占用，预览与服务端取号都自动跳过了，不会重号。</p>
          <p class="hint">保存后以服务端返回为准；历史单据号不回溯修改。</p>
        </div>

        <div class="card">
          <div class="card-head">
            <b>已发出的号</b>
            <span class="muted">{{ issued?.label ?? '' }} 共 {{ issued?.total ?? 0 }} 条，取最近 12 条</span>
          </div>
          <table class="issued">
            <thead>
              <tr><th>单号</th><th>对象 / 客户</th><th>生成时间</th><th>创建人</th></tr>
            </thead>
            <tbody>
              <tr v-for="r in issued?.rows ?? []" :key="r.no">
                <td class="mono">{{ r.no }}</td>
                <td>{{ r.title || '—' }}<small v-if="r.client && r.client !== r.title"> · {{ r.client }}</small></td>
                <td class="muted">{{ r.at }}</td>
                <td class="muted">{{ r.by || '—' }}</td>
              </tr>
              <tr v-if="!issued?.rows?.length"><td colspan="4" class="muted">还没有发出过号，建第一张单就会出现在这里。</td></tr>
            </tbody>
          </table>
        </div>

        <div class="note">
          <b>私有化交付时的口径</b>
          <ul>
            <li>新客户实施：先在"编号规则"里按客户制度建好单号，再开始录单。</li>
            <li>老系统迁移：起始流水号填老系统最后一位 + 1，历史单号随数据一起导入，不重编。</li>
            <li>规则变化要留痕：每次保存都写入哈希链审计（numbering.update，含改前改后）。</li>
          </ul>
        </div>
      </section>
    </div>

    <div v-if="toast.text" class="toast" :class="'toast--' + toast.kind">{{ toast.text }}</div>
  </div>
</template>

<style scoped>
.num-page { padding: 20px 24px 40px; color: #0f172a; }
.num-saved { font-size: 12px; color: #64748b; align-self: flex-start; margin-top: 6px; }
.num-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.num-head h2 { margin: 4px 0 6px; font-size: 20px; }
.num-head p { margin: 0; color: #64748b; font-size: 13px; max-width: 760px; line-height: 1.6; }
.eyebrow { font-size: 11px; letter-spacing: .14em; color: #2563eb; font-weight: 700; }

.num-body { display: grid; grid-template-columns: 232px 1fr; gap: 16px; align-items: start; }
.num-nav { display: flex; flex-direction: column; gap: 8px; position: sticky; top: 12px; }
.num-nav__item {
  position: relative; display: flex; align-items: center; gap: 8px; text-align: left;
  padding: 12px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; cursor: pointer; color: #0f172a;
}
.num-nav__item:hover { border-color: #93c5fd; }
.num-nav__item.active { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.12); background: #f8fbff; }
.num-nav__txt { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.num-nav__txt b { font-size: 13.5px; }
.num-nav__txt small { color: #94a3b8; font-size: 11.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.num-nav__txt small.is-off { color: #b45309; }
.num-nav__off { position: absolute; top: 8px; right: 8px; font-style: normal; font-size: 10px; background: #f1f5f9; color: #64748b; padding: 1px 6px; border-radius: 6px; }
.num-nav__empty { color: #94a3b8; font-size: 12px; padding: 10px; }

.num-main { display: flex; flex-direction: column; gap: 14px; }
.issued { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.issued th { text-align: left; color: #64748b; font-weight: 500; padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
.issued td { padding: 7px 8px; border-bottom: 1px solid #f1f5f9; }
.issued td.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #1e293b; }
.issued small { color: #94a3b8; }
.card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; font-size: 13.5px; }
.switch { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: #475569; cursor: pointer; }
.switch input { width: 16px; height: 16px; accent-color: #2563eb; }

.segs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; min-height: 52px; padding: 10px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px; }
.seg { display: flex; align-items: center; gap: 8px; padding: 7px 10px; border-radius: 9px; background: #fff; border: 1px solid #e2e8f0; }
.seg--text { border-color: #bfdbfe; background: #eff6ff; }
.seg--date { border-color: #ddd6fe; background: #f5f3ff; }
.seg--seq { border-color: #bbf7d0; background: #f0fdf4; }
.seg__tag { font-size: 11px; font-weight: 700; color: #475569; }
.seg__input { height: 28px; min-width: 96px; border: 1px solid #cbd5e1; border-radius: 7px; padding: 0 8px; font-size: 12.5px; background: #fff; color: #0f172a; }
.seg__seq { font-size: 12.5px; color: #166534; font-weight: 700; }
.seg__seq em { font-style: normal; font-weight: 400; color: #64748b; font-size: 11.5px; }
.seg__ops { display: flex; gap: 2px; }
.mini { width: 22px; height: 22px; border: 1px solid #e2e8f0; background: #fff; border-radius: 6px; cursor: pointer; font-size: 11px; color: #64748b; line-height: 1; }
.mini:hover { border-color: #93c5fd; color: #2563eb; }
.mini.danger:hover { border-color: #fca5a5; color: #dc2626; }
.seg-empty { color: #94a3b8; font-size: 12.5px; margin: 4px; }
.seg-actions { display: flex; align-items: center; gap: 8px; margin-top: 10px; flex-wrap: wrap; }

.params { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
.field { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; color: #475569; }
.field span { font-weight: 600; }
.field small { color: #94a3b8; font-size: 11px; }
.input { height: 32px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0 10px; font-size: 13px; background: #fff; color: #0f172a; outline: none; }
.input:focus { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.12); }

.preview__nums { display: flex; gap: 10px; flex-wrap: wrap; padding: 6px 0 4px; }
.preview__no {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 15px; font-weight: 700;
  padding: 8px 14px; border-radius: 9px; background: #f1f5f9; color: #334155; letter-spacing: .02em;
}
.preview__no.first { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
.muted { color: #94a3b8; font-size: 12px; }
.hint { margin: 6px 0 0; font-size: 12px; color: #94a3b8; }
.hint--warn { color: #b45309; }
.hint--bad { color: #b91c1c; }

.note { border-left: 3px solid #2563eb; background: #f8fbff; padding: 12px 14px; border-radius: 0 10px 10px 0; font-size: 12.5px; color: #475569; }
.note b { color: #0f172a; display: block; margin-bottom: 6px; }
.note ul { margin: 0; padding-left: 18px; line-height: 1.7; }

.btn { height: 32px; padding: 0 14px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-size: 13px; cursor: pointer; color: #0f172a; }
.btn:disabled { opacity: .55; cursor: not-allowed; }
.btn.primary { background: #2563eb; border-color: #2563eb; color: #fff; font-weight: 600; }
.btn.primary:disabled { background: #94a3b8; border-color: #94a3b8; }
.btn.ghost:hover { border-color: #93c5fd; color: #2563eb; }

.toast { position: fixed; right: 24px; bottom: 24px; padding: 10px 16px; border-radius: 10px; font-size: 13px; color: #fff; background: #334155; box-shadow: 0 8px 24px rgba(15,23,42,.18); z-index: 40; }
.toast--ok { background: #047857; }
.toast--err { background: #b91c1c; }
</style>
