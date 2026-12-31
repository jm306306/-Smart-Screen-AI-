<template>
  <div class="ep-page">
    <!-- 操作条：打印时隐藏 -->
    <div class="ep-actions no-print">
      <button class="btn ghost" type="button" @click="back">← 返回委托列表</button>
      <div class="tabs">
        <button v-for="t in TABS" :key="t.key" type="button" :class="{ on: tab === t.key }" @click="tab = t.key">{{ t.label }}</button>
      </div>
      <div class="spacer" />
      <button v-if="tab !== 'biz'" class="btn ghost" type="button" @click="tab = 'biz'">商务信息</button>
      <button class="btn primary" type="button" @click="doPrint">打印 / 另存 PDF</button>
    </div>

    <div v-if="loading" class="ep-state">加载委托数据…</div>
    <div v-else-if="error" class="ep-state err">{{ error }}</div>

    <template v-else-if="d">
      <!-- 商务信息编辑 -->
      <section v-if="tab === 'biz'" class="biz-card no-print">
        <header>
          <div>
            <h2>商务与交付信息</h2>
            <p>这些字段会带入委托书、交接单和后续报告交付；保存动作写入审计链。</p>
          </div>
          <button class="btn primary" :disabled="saving" @click="saveBiz">{{ saving ? '保存中…' : '保存商务信息' }}</button>
        </header>

        <div v-for="g in BIZ_GROUPS" :key="g.title" class="biz-group">
          <h3>{{ g.title }}</h3>
          <div class="biz-grid">
            <label v-for="f in g.fields" :key="f.key" class="field" :class="{ full: f.span === 2 }">
              <span>{{ f.label }}</span>
              <textarea v-if="f.type === 'textarea'" v-model="form[f.key]" class="inp area" rows="3" />
              <select v-else-if="f.type === 'select'" v-model="form[f.key]" class="inp">
                <option v-for="o in f.options" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
              <input v-else v-model="form[f.key]" class="inp" :type="f.type || 'text'" :placeholder="f.placeholder" />
            </label>
          </div>
        </div>
        <p v-if="saveMsg" class="save-msg">
          {{ saveMsg }}
          <a v-if="saveMsg.includes('变更申请')" class="save-link" :href="`#/admin/lims/entrusts?entrust=${e?.id ?? ''}&tab=review`">去「评审与变更」发起变更申请 →</a>
        </p>
      </section>

      <!-- 打印纸面 -->
      <main v-else class="sheet">
        <!-- 委托书 -->
        <article v-if="tab === 'entrust'" class="paper">
          <div class="doc-head">
            <div class="org">
              <b>屏智检测技术有限公司</b>
              <span>PINGZHI TESTING TECHNOLOGY CO., LTD.</span>
            </div>
            <h1>检测委托合同书</h1>
            <div class="doc-no">委托编号：{{ e.no }}<br />合同号：{{ e.contractNo || '—' }}</div>
          </div>

          <table class="form-table">
            <tbody>
              <tr>
                <th>委托单位</th><td colspan="3">{{ e.client }}</td>
              </tr>
              <tr>
                <th>联系人</th><td>{{ e.contact || '—' }}</td>
                <th>联系电话</th><td>{{ e.phone || '—' }}</td>
              </tr>
              <tr>
                <th>电子邮箱</th><td>{{ e.email || '—' }}</td>
                <th>业务员</th><td>{{ e.salesperson || '—' }}</td>
              </tr>
              <tr>
                <th>单位地址</th><td colspan="3">{{ e.address || '—' }}</td>
              </tr>
              <tr>
                <th>委托类型</th><td>{{ bizTypeText }}</td>
                <th>要求完成日期</th><td>{{ fmtDate(e.dueAt) || '—' }}</td>
              </tr>
              <tr>
                <th>报告交付</th><td>{{ deliveryText }}，{{ e.reportCopies || 1 }} 份</td>
                <th>费用金额</th><td class="money">¥ {{ money(e.amount) }}</td>
              </tr>
              <tr>
                <th>付款状态</th><td>{{ paidText }}</td>
                <th>发票状态</th><td>{{ invoiceText }}</td>
              </tr>
              <tr>
                <th>发票抬头</th><td>{{ e.invoiceTitle || '—' }}</td>
                <th>纳税人识别号</th><td>{{ e.taxNo || '—' }}</td>
              </tr>
              <tr>
                <th>分包安排</th><td>{{ subcontractText }}<template v-if="e.subcontractOrg">（{{ e.subcontractOrg }}）</template></td>
                <th>余样处理</th><td>{{ residualText }}</td>
              </tr>
              <tr>
                <th>保存/采样要求</th><td colspan="3">{{ e.preservation || '按实验室现行样品保存与采集规范执行。' }}</td>
              </tr>
            </tbody>
          </table>

          <h3 class="sec-title">检测样品与项目</h3>
          <table class="line-table">
            <thead>
              <tr><th style="width:42px">序号</th><th>样品编号/名称</th><th>样品类别</th><th>检测项目</th><th style="width:90px">数量</th></tr>
            </thead>
            <tbody>
              <tr v-for="(g, i) in sampleGroups" :key="g.code">
                <td>{{ i + 1 }}</td>
                <td><b>{{ g.code }}</b><br /><span class="muted">{{ g.name }}</span></td>
                <td>{{ g.categoryName || '—' }}</td>
                <td>{{ g.items.join('、') || '—' }}</td>
                <td>1</td>
              </tr>
            </tbody>
          </table>

          <div class="agreement">
            <h3>约定条款</h3>
            <p>{{ e.agreement || DEFAULT_AGREEMENT }}</p>
            <p class="muted">备注：{{ e.note || '无' }}</p>
          </div>

          <div class="sign-grid">
            <div>
              <b>委托方（盖章）：</b>
              <template v-if="clientSign">
                <img class="sign-img-print" :src="clientSign.signerImage || ''" alt="委托方签名" />
                <p>签署人：{{ clientSign.signerName }}<template v-if="clientSign.meta.title">（{{ clientSign.meta.title }}）</template></p>
                <p>签署时间：{{ clientSign.signedAt }}</p>
              </template>
              <template v-else>
                <span class="sign-line" />
                <p>经办人/日期：</p>
              </template>
            </div>
            <div>
              <b>受理方（盖章）：</b>
              <template v-if="labSign">
                <img class="sign-img-print" :src="labSign.signerImage || ''" alt="受理方签名" />
                <p>受理人：{{ labSign.signerName }}</p>
                <p>签署时间：{{ labSign.signedAt }}</p>
              </template>
              <template v-else>
                <span class="sign-line" />
                <p>受理人/日期：{{ e.createdBy || '' }}</p>
              </template>
            </div>
          </div>
          <p v-if="sign && sign.signStatus === 'signed'" class="sign-foot">
            本合同已电子签署生效；签署证据摘要 {{ (sign.snapshotHash || '').slice(0, 16) }}…，可凭合同号在系统中核验。
          </p>
        </article>

        <!-- 样品标签 -->
        <article v-else-if="tab === 'labels'" class="paper labels-paper">
          <div class="print-head">
            <h1>样品标签</h1>
            <span>{{ e.no }} · {{ e.client }}</span>
          </div>
          <div class="label-grid">
            <div v-for="s in d.samples" :key="s.id" class="label-card">
              <div class="label-top">
                <b>{{ e.client }}</b>
                <span>{{ s.categoryName || '检测样品' }}</span>
              </div>
              <div class="label-code">{{ s.code }}</div>
              <div class="barcode" />
              <div class="label-meta">
                <span>名称：{{ s.name }}</span>
                <span>委托单：{{ e.no }}</span>
                <span>包装：{{ [s.container, s.amountText].filter(Boolean).join(' / ') || '按样品规范' }}</span>
                <span>保存条件：{{ s.preservation || e.preservation || '常温/按规范' }}</span>
                <span v-if="s.location">库位：{{ s.location }}</span>
                <span>接样：{{ s.receivedBy || '待接样' }} {{ fmtDate(s.receivedAt) }}</span>
              </div>
            </div>
          </div>
        </article>

        <!-- 交接单 -->
        <article v-else-if="tab === 'handover'" class="paper">
          <div class="doc-head center">
            <div class="org"><b>样品交接单</b><span>SAMPLE HANDOVER RECORD</span></div>
            <div class="doc-no">委托编号：{{ e.no }}</div>
          </div>
          <table class="form-table">
            <tbody>
              <tr><th>委托单位</th><td>{{ e.client }}</td><th>联系人/电话</th><td>{{ e.contact || '—' }} {{ e.phone || '' }}</td></tr>
              <tr><th>交接地点</th><td>{{ e.address || '实验室收样室' }}</td><th>交接时间</th><td>　</td></tr>
              <tr><th>保存条件</th><td colspan="3">{{ e.preservation || '按样品类别执行常温、冷藏、避光或固定剂保存要求。' }}</td></tr>
            </tbody>
          </table>
          <table class="line-table">
            <thead>
              <tr>
                <th style="width:42px">序号</th><th>样品编号</th><th>样品名称</th><th>状态</th>
                <th>包装/数量</th><th>外观与异常</th><th>接收人</th><th>签字</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(s, i) in d.samples" :key="s.id">
                <td>{{ i + 1 }}</td><td class="mono">{{ s.code }}</td><td>{{ s.name }}</td>
                <td>{{ sampleStatusText(s.status) }}</td>
                <td>{{ [s.container, s.amountText].filter(Boolean).join(' / ') || '　' }}</td>
                <td>{{ s.anomaly || condText(s.cond) }}</td>
                <td>{{ s.receivedBy || '　' }}</td><td class="sign-cell" />
              </tr>
              <tr v-for="n in Math.max(0, 6 - d.samples.length)" :key="`blank-${n}`" class="blank-row">
                <td>{{ d.samples.length + n + 1 }}</td><td /><td /><td /><td /><td /><td /><td />
              </tr>
            </tbody>
          </table>
          <div class="handover-sign">
            <div>采样/送样人签字：<span class="sign-line" /></div>
            <div>接收人签字：<span class="sign-line" /></div>
            <div>日期：<span class="sign-line short" /></div>
          </div>
          <p class="muted tip">注：样品交接时应当场核对编号、包装、温度链、保存剂和异常状态；双方签字后进入实验室流转。</p>
        </article>
        <!-- 报价单：商务给客户的"项目 × 单价 × 数量"，合计必须等于委托金额 -->
        <article v-else class="paper quote-paper">
          <div class="doc-head">
            <div class="org">
              <b>屏智检测技术有限公司</b>
              <span>PINGZHI TESTING TECHNOLOGY CO., LTD.</span>
            </div>
            <h1>检测服务报价单</h1>
            <div class="doc-no">报价编号：BJ-{{ e.no.replace(/^WT/, '') }}<br />委托编号：{{ e.no }}<br />报价日期：{{ quoteDate }}</div>
          </div>
          <table class="form-table">
            <tbody>
              <tr><th>委托单位</th><td colspan="3">{{ e.client }}</td></tr>
              <tr><th>联系人</th><td>{{ e.contact || '—' }}</td><th>联系电话</th><td>{{ e.phone || '—' }}</td></tr>
              <tr><th>报告交付</th><td>{{ e.reportDelivery === 'email' ? '电子邮件' : e.reportDelivery === 'mail' ? '邮寄' : '自取' }}<template v-if="e.reportDelivery === 'pickup'">（{{ e.reportCopies ?? 1 }} 份）</template></td><th>完成期限</th><td>{{ (e.dueAt || '—').slice(0, 10) }}</td></tr>
            </tbody>
          </table>
          <table class="line-table quote-line-table">
            <thead><tr><th style="width:44px">序号</th><th>检测项目 / 费用项</th><th style="width:56px">单位</th><th style="width:88px">单价（元）</th><th style="width:60px">数量</th><th style="width:96px">小计（元）</th><th style="width:120px">备注</th></tr></thead>
            <tbody>
              <tr v-for="(it, i) in quote?.items ?? []" :key="it.id">
                <td>{{ i + 1 }}</td><td>{{ it.name }}</td><td>{{ it.unit || '项' }}</td>
                <td class="num">{{ moneyFen(it.priceFen) }}</td><td class="num">{{ it.qty }}</td><td class="num">{{ moneyFen(it.amountFen) }}</td><td>{{ it.note || '' }}</td>
              </tr>
              <tr v-for="n in Math.max(0, 6 - (quote?.items.length ?? 0))" :key="`q-blank-${n}`" class="blank-row"><td>{{ (quote?.items.length ?? 0) + n }}</td><td /><td /><td /><td /><td /><td /></tr>
            </tbody>
            <tfoot>
              <tr><td colspan="5" style="text-align:right"><b>合计（含税）</b></td><td class="num"><b>{{ moneyFen(quote?.totalFen ?? 0) }}</b></td><td /></tr>
              <tr><td colspan="7" style="text-align:left">人民币大写：<b>{{ rmbUpper(quote?.totalFen ?? 0) }}</b></td></tr>
            </tfoot>
          </table>
          <p class="quote-terms">
            说明：1. 报价按上述检测项目与数量计算，样品数量或项目变更时另行补充报价；2. 报价含检测费、报告编制费，不含加急、分包及差旅费用；
            3. 报告交付方式以上述约定为准；4. 本报价单有效期 30 天。
          </p>
          <div class="handover-sign">
            <div>报价人（业务员）：<span class="sign-line" /></div>
            <div>委托单位确认（盖章）：<span class="sign-line" /></div>
            <div>日期：<span class="sign-line short" /></div>
          </div>
        </article>
      </main>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { limsApi, type EntrustDetail, type EntrustSignState } from './lims-api';

const TABS = [
  { key: 'entrust', label: '委托书' },
  { key: 'labels', label: '样品标签' },
  { key: 'handover', label: '交接单' },
  { key: 'quote', label: '报价单' },
  { key: 'biz', label: '商务信息' },
] as const;
type TabKey = typeof TABS[number]['key'];

const route = useRoute();
const router = useRouter();
const loading = ref(true);
const saving = ref(false);
const error = ref('');
const saveMsg = ref('');
const tab = ref<TabKey>((TABS.find((t) => t.key === route.query.tab)?.key ?? 'entrust') as TabKey);
const d = ref<EntrustDetail | null>(null);
const quote = ref<import('./lims-api').QuoteSheet | null>(null);
const quoteDate = new Date().toISOString().slice(0, 10);
const moneyFen = (fen: number) => (Math.round(fen) / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** 人民币大写：财务对账认大写，不认小写 */
function rmbUpper(fen: number): string {
  const n = Math.round(fen);
  if (!n) return '零元整';
  const digits = '零壹贰叁肆伍陆柒捌玖'; const units = ['', '拾', '佰', '仟']; const bigUnits = ['', '万', '亿'];
  const intPart = Math.floor(n / 100); const jiao = Math.floor((n % 100) / 10); const fenPart = n % 10;
  let out = '';
  const str = String(intPart);
  let zero = false;
  for (let i = 0; i < str.length; i += 1) {
    const digit = Number(str[i]); const pos = str.length - 1 - i; const group = Math.floor(pos / 4); const idx = pos % 4;
    if (!digit) { zero = true; } else {
      if (zero && out) out += '零';
      out += digits[digit] + units[idx]; zero = false;
    }
    if (idx === 0 && group > 0 && !zero) out += bigUnits[group];
  }
  out = out.replace(/零+$/, '');
  let res = (out || '零') + '元';
  if (!jiao && !fenPart) res += '整'; else { if (jiao) res += digits[jiao] + '角'; if (fenPart) res += (!jiao ? '零' : '') + digits[fenPart] + '分'; else res += '整'; }
  return res;
}
const sign = ref<EntrustSignState | null>(null);

const DEFAULT_AGREEMENT = '委托方应保证提供的样品信息真实、样品具有代表性；检测方按现行有效标准和实验室质量体系开展检测，报告仅对来样/采样批次负责。报告一式约定份数，电子报告与纸质报告具有同等效力；对报告有异议应在收到报告之日起 15 个工作日内书面提出。';

interface BizOption { value: string; label: string }
interface BizField {
  key: string; label: string; type?: 'text' | 'date' | 'number' | 'select' | 'textarea';
  span?: 2; options?: BizOption[]; placeholder?: string;
}
interface BizGroup { title: string; fields: BizField[] }

const BIZ_GROUPS: BizGroup[] = [
  {
    title: '客户联系与业务归属',
    fields: [
      { key: 'contact', label: '联系人' }, { key: 'phone', label: '联系电话' },
      { key: 'email', label: '邮箱' }, { key: 'salesperson', label: '业务员' },
      { key: 'address', label: '地址', span: 2 as const },
    ],
  },
  {
    title: '交付、费用与发票',
    fields: [
      { key: 'dueAt', label: '要求完成日期', type: 'date' },
      { key: 'reportDelivery', label: '报告交付方式', type: 'select', options: [{ value: 'pickup', label: '自取' }, { value: 'email', label: '电子发送' }, { value: 'mail', label: '邮寄' }] },
      { key: 'reportCopies', label: '纸质报告份数', type: 'number' },
      { key: 'amount', label: '合同金额（元）', type: 'number' },
      { key: 'paidStatus', label: '付款状态', type: 'select', options: [{ value: 'unpaid', label: '未付款' }, { value: 'partial', label: '部分付款' }, { value: 'paid', label: '已结清' }] },
      { key: 'invoiceStatus', label: '发票状态', type: 'select', options: [{ value: 'none', label: '未开票' }, { value: 'issued', label: '已开票' }] },
      { key: 'invoiceTitle', label: '发票抬头', span: 2 as const },
      { key: 'taxNo', label: '纳税人识别号' },
    ],
  },
  {
    title: '分包、余样与保存要求',
    fields: [
      { key: 'subcontract', label: '分包安排', type: 'select', options: [{ value: 'none', label: '不分包' }, { value: 'partial', label: '部分分包' }, { value: 'full', label: '整体分包' }] },
      { key: 'subcontractOrg', label: '分包机构' },
      { key: 'residualSample', label: '余样处理', type: 'select', options: [{ value: 'destroy', label: '到期销毁' }, { value: 'return', label: '客户退回' }, { value: 'storage', label: '留样保存' }] },
      { key: 'preservation', label: '保存/采样要求' },
      { key: 'agreement', label: '约定条款', type: 'textarea', span: 2 as const },
      { key: 'note', label: '内部备注', type: 'textarea', span: 2 as const },
    ],
  },
];

const form = reactive<Record<string, string>>({});
const e = computed(() => d.value!.entrust);

const sampleGroups = computed(() => {
  if (!d.value) return [];
  return d.value.samples.map((s) => ({
    ...s,
    items: [...new Set(d.value!.tasks.filter((t) => t.sampleId === s.id).map((t) => t.itemName))],
  }));
});

const BIZ_TYPE_TEXT: Record<string, string> = { sample: '客户送样', sampling: '现场采样', compare: '比对检测' };
const DELIVERY_TEXT: Record<string, string> = { pickup: '客户自取', email: '电子发送', mail: '邮寄' };
const PAID_TEXT: Record<string, string> = { unpaid: '未付款', partial: '部分付款', paid: '已结清' };
const INVOICE_TEXT: Record<string, string> = { none: '未开票', issued: '已开票' };
const RESIDUAL_TEXT: Record<string, string> = { destroy: '到期销毁', return: '退回委托方', storage: '实验室留样' };
const SUBCONTRACT_TEXT: Record<string, string> = { none: '不分包', partial: '部分分包', full: '整体分包' };
const bizTypeText = computed(() => BIZ_TYPE_TEXT[e.value.bizType] || e.value.bizType);
const deliveryText = computed(() => DELIVERY_TEXT[e.value.reportDelivery || 'pickup']);
const paidText = computed(() => PAID_TEXT[e.value.paidStatus || 'unpaid']);
const invoiceText = computed(() => INVOICE_TEXT[e.value.invoiceStatus || 'none']);
const residualText = computed(() => RESIDUAL_TEXT[e.value.residualSample || 'destroy']);
const subcontractText = computed(() => SUBCONTRACT_TEXT[e.value.subcontract || 'none']);

function money(v: unknown) {
  return Number(v || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtDate(v?: string | null) {
  return v ? String(v).slice(0, 16).replace('T', ' ') : '';
}
function sampleStatusText(s: string) {
  return ({ sampled: '已采样', received: '已接收', stored: '在库', outbound: '已领用', completed: '已完成', destroyed: '已销毁' } as Record<string, string>)[s] || s;
}
function condText(v?: string | null) {
  if (!v) return '　';
  return ({
    normal: '包装完好、状态正常', abnormal: '状态异常', damaged: '包装破损', cold: '冷链正常',
    frozen: '冷冻正常', leak: '包装泄漏', insufficient: '样品量不足', label_missing: '标签缺失',
  } as Record<string, string>)[v] || v;
}
function doPrint() { window.print(); }
function back() { router.push('/admin/lims/entrusts'); }

async function load() {
  loading.value = true;
  try {
    d.value = await limsApi.entrustDetail(String(route.params.id));
    quote.value = await limsApi.quoteOf(String(route.params.id)).catch(() => null);
    // 签署状态单独拉：打印页要能印出"谁签的、什么时候签的、签名长什么样"
    sign.value = await limsApi.entrustSign(String(route.params.id)).catch(() => null);
    Object.assign(form, {
      contact: e.value.contact ?? '', phone: e.value.phone ?? '', email: e.value.email ?? '', address: e.value.address ?? '',
      salesperson: e.value.salesperson ?? '', dueAt: (e.value.dueAt || '').slice(0, 10),
      reportDelivery: e.value.reportDelivery ?? 'pickup', reportCopies: String(e.value.reportCopies ?? 1),
      amount: String(e.value.amount ?? 0), paidStatus: e.value.paidStatus ?? 'unpaid',
      invoiceStatus: e.value.invoiceStatus ?? 'none', invoiceTitle: e.value.invoiceTitle ?? '', taxNo: e.value.taxNo ?? '',
      subcontract: e.value.subcontract ?? 'none', subcontractOrg: e.value.subcontractOrg ?? '',
      residualSample: e.value.residualSample ?? 'destroy', preservation: e.value.preservation ?? '',
      agreement: e.value.agreement ?? '', note: e.value.note ?? '',
    });
  } catch (err) {
    error.value = err instanceof Error ? err.message : '委托详情加载失败';
  } finally {
    loading.value = false;
  }
}

async function saveBiz() {
  saving.value = true;
  saveMsg.value = '';
  try {
    const body: Record<string, unknown> = { ...form, reportCopies: Number(form.reportCopies), amount: Number(form.amount) };
    const r = await limsApi.updateEntrust(e.value.id, body);
    saveMsg.value = `已保存（${r.changed} 个字段变更），可切换到委托书/交接单查看。`;
    await load();
  } catch (err) {
    saveMsg.value = err instanceof Error ? err.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

// 重签会叠多轮，纸面只印最新一轮（历史轮次在系统证据链里查）
const clientSign = computed(() => [...(sign.value?.steps ?? [])].reverse().find((x) => x.step === 'client') ?? null);
const labSign = computed(() => [...(sign.value?.steps ?? [])].reverse().find((x) => x.step === 'lab') ?? null);

onMounted(load);
</script>

<style scoped>
.ep-page { padding: 18px 22px 40px; color: #0f172a; }
.ep-actions { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
.tabs { display: flex; flex: 0 0 auto; white-space: nowrap; background: #fff; border: 1px solid #e2e8f0; border-radius: 9px; padding: 3px; }
.tabs button { border: 0; background: transparent; padding: 7px 14px; border-radius: 7px; font-size: 13px; color: #475569; cursor: pointer; }
.tabs button.on { background: #1d4ed8; color: #fff; font-weight: 700; }
.spacer { flex: 1; }
.btn { height: 34px; padding: 0 14px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
.btn.primary { background: #1d4ed8; color: #fff; }
.btn.ghost { background: #fff; border-color: #cbd5e1; color: #334155; }
.ep-state { padding: 80px 0; text-align: center; color: #64748b; }
.ep-state.err { color: #b91c1c; }

.biz-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px 22px; }
.biz-card header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 18px; }
.biz-card h2 { margin: 0 0 5px; font-size: 18px; }
.biz-card header p { margin: 0; color: #64748b; font-size: 12.5px; }
.biz-group { margin-top: 20px; }
.biz-group h3 { font-size: 13px; color: #1d4ed8; margin: 0 0 12px; padding-left: 9px; border-left: 3px solid #2563eb; }
.biz-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 13px 16px; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field.full { grid-column: 1 / -1; }
.field span { font-size: 12.5px; font-weight: 600; color: #334155; }
.ep-page .inp { width: 100%; height: 34px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0 10px; font-size: 13px; box-sizing: border-box; background: #fff !important; color: #0f172a !important; color-scheme: light; }
.ep-page .inp::placeholder { color: #94a3b8; }
.ep-page .inp option { background: #fff; color: #0f172a; }
.ep-page textarea.inp { height: auto; padding: 8px 10px; resize: vertical; font-family: inherit; }
.save-msg { margin: 14px 0 0; color: #047857; font-size: 13px; }
.save-link { margin-left: 8px; color: #0b5cad; font-weight: 600; text-decoration: none; }
.save-link:hover { text-decoration: underline; }

.sheet { display: flex; justify-content: center; }
.paper { width: 900px; min-height: 1100px; background: #fff; padding: 46px 52px; box-shadow: 0 10px 34px rgba(15,23,42,.12); border-radius: 4px; }
.doc-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 18px; }
.doc-head.center { justify-content: center; text-align: center; position: relative; }
.org { display: flex; flex-direction: column; gap: 4px; }
.org b { font-size: 20px; letter-spacing: .04em; }
.org span { font-size: 10px; color: #64748b; letter-spacing: .08em; }
.doc-head h1 { font-size: 25px; margin: 4px 0 0; letter-spacing: .18em; }
.doc-no { font-size: 12px; color: #334155; line-height: 1.8; text-align: right; }
.center .doc-no { position: absolute; right: 0; top: 8px; }
.sec-title { font-size: 15px; margin: 22px 0 10px; }
.form-table, .line-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.form-table th, .form-table td { border: 1px solid #94a3b8; padding: 8px 10px; line-height: 1.55; vertical-align: middle; }
.form-table th { background: #f1f5f9; width: 110px; text-align: left; font-weight: 700; white-space: nowrap; }
.line-table th, .line-table td { border: 1px solid #94a3b8; padding: 8px 9px; line-height: 1.5; vertical-align: top; }
.line-table th { background: #f1f5f9; text-align: center; }
.quote-line-table td.num { text-align: right; font-variant-numeric: tabular-nums; }
.quote-line-table tfoot td { background: #f8fafc; font-size: 12.5px; }
.quote-terms { margin: 12px 0 0; font-size: 11.5px; color: #475569; line-height: 1.8; }
.line-table td:first-child, .line-table td:nth-child(5) { text-align: center; }
.muted { color: #64748b; font-size: 11.5px; }
.money { font-weight: 700; color: #b91c1c; }
.agreement { margin-top: 20px; font-size: 12.5px; line-height: 1.9; }
.agreement h3 { font-size: 14px; margin: 0 0 8px; }
.agreement p { margin: 6px 0; }
.sign-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 42px; margin-top: 44px; font-size: 13px; }
.sign-grid p { color: #475569; margin: 10px 0 0; }
.sign-line { display: inline-block; min-width: 190px; border-bottom: 1px solid #334155; height: 22px; }
/* 电子签名按纸面比例缩放：太高会把整页顶到第二张，太小又看不清是谁签的 */
.sign-img-print { display: block; max-width: 220px; height: 52px; object-fit: contain; margin: 6px 0 2px; border-bottom: 1px solid #cbd5e1; }
.sign-foot { margin: 14px 0 0; font-size: 11px; color: #64748b; }

.labels-paper { width: 900px; }
.print-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 22px; }
.print-head h1 { margin: 0; letter-spacing: .16em; }
.print-head span { color: #475569; font-size: 13px; }
.label-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px; }
.label-card { border: 2px solid #0f172a; border-radius: 6px; padding: 14px 16px; min-height: 210px; break-inside: avoid; }
.label-top { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; }
.label-code { font-size: 25px; font-weight: 800; letter-spacing: .06em; margin: 12px 0 8px; }
.barcode { height: 38px; background: repeating-linear-gradient(90deg,#0f172a 0 2px,transparent 2px 5px,#0f172a 5px 6px,transparent 6px 10px); opacity: .82; margin-bottom: 12px; }
.label-meta { display: grid; gap: 5px; font-size: 12px; color: #334155; }
.handover-sign { display: grid; grid-template-columns: 1.2fr 1.2fr .8fr; gap: 24px; margin-top: 34px; font-size: 13px; }
.handover-sign .sign-line { min-width: 130px; }
.handover-sign .short { min-width: 90px; }
.tip { margin-top: 18px; line-height: 1.7; }
.blank-row td { height: 34px; }
.sign-cell { height: 34px; }

@media print {
  :global(.ad-side), :global(.ad-top), .no-print { display: none !important; }
  :global(.ad-main) { padding: 0 !important; background: #fff !important; }
  .ep-page { padding: 0; }
  .paper { width: auto; min-height: auto; box-shadow: none; padding: 14mm 13mm; border-radius: 0; }
  .label-card, .line-table tr, .form-table tr { break-inside: avoid; }
}
</style>
