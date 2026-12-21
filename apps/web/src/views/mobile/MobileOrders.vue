<script setup lang="ts">
/**
 * 患者端 · 缴费票据
 * 业务语义：不是一张金额流水，而是"每笔钱花在哪个环节、医保报了多少、票据在哪下载"。
 * 待缴的那一笔必须能直接跳去支付，已缴的那几笔必须能打开电子票据。
 */
import { computed, ref } from 'vue';

type View = 'pay' | 'report' | 'lab' | 'imaging';
const props = defineProps<{ onBack: () => void; onOpen: (v: View) => void }>();

type State = '待缴' | '已缴';
interface Bill {
  id: string;
  date: string;
  dept: string;
  items: string;
  total: number;
  insurance: number;
  self: number;
  state: State;
  channel: string;
  invoice: string;
  /** 已缴票据对应的可查看结果 */
  to?: View;
  toLabel?: string;
}

const bills: Bill[] = [
  {
    id: 'B20261220',
    date: '12-20',
    dept: '心血管内科 · 复诊',
    items: '门诊复诊挂号 + 心电图 + 血脂四项',
    total: 212.6,
    insurance: 148.82,
    self: 63.78,
    state: '待缴',
    channel: '待支付 · 医保移动支付可用',
    invoice: '缴费后自动开票',
  },
  {
    id: 'B20261102',
    date: '11-02',
    dept: '慢病门诊',
    items: '尿微量白蛋白 + 肾功 + 糖化血红蛋白',
    total: 139,
    insurance: 96.4,
    self: 42.6,
    state: '已缴',
    channel: '医保移动支付',
    invoice: '票据号 1100 2486 3312',
    to: 'lab',
    toLabel: '看检验结果',
  },
  {
    id: 'B20260918',
    date: '09-18',
    dept: '超声科',
    items: '颈动脉彩色多普勒超声',
    total: 183,
    insurance: 128,
    self: 55,
    state: '已缴',
    channel: '微信支付',
    invoice: '票据号 1100 2217 0845',
    to: 'imaging',
    toLabel: '看影像报告',
  },
  {
    id: 'B20260806',
    date: '08-06',
    dept: '药学部 · 配送',
    items: '氨氯地平片 5mg × 28 片',
    total: 38.5,
    insurance: 0,
    self: 38.5,
    state: '已缴',
    channel: '线上处方自费',
    invoice: '票据号 1100 1968 7720',
  },
];

const filter = ref<'all' | State>('all');
const tabs: { k: 'all' | State; label: string }[] = [
  { k: 'all', label: '全部' },
  { k: '待缴', label: '待缴' },
  { k: '已缴', label: '已缴' },
];

const list = computed(() => (filter.value === 'all' ? bills : bills.filter((b) => b.state === filter.value)));

const sum = computed(() => {
  const total = bills.reduce((a, b) => a + b.total, 0);
  const insurance = bills.reduce((a, b) => a + b.insurance, 0);
  const self = bills.reduce((a, b) => a + b.self, 0);
  const pending = bills.filter((b) => b.state === '待缴');
  return {
    total: total.toFixed(2),
    insurance: insurance.toFixed(2),
    self: self.toFixed(2),
    pendingCount: pending.length,
    pendingSelf: pending.reduce((a, b) => a + b.self, 0).toFixed(2),
  };
});

const expand = ref<string | null>('B20261220');
const toggle = (id: string) => (expand.value = expand.value === id ? null : id);
const money = (n: number) => n.toFixed(2);
</script>

<template>
  <div class="od">
    <header class="od-head">
      <div class="od-nav">
        <span class="od-back" @click="props.onBack"><svg class="ic-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" /></svg></span>
        <b>缴费票据</b>
      </div>
      <div class="od-sum">
        <div class="od-sum-main">
          <small>本年医疗费用合计</small>
          <b>¥ {{ sum.total }}</b>
          <em>共 {{ bills.length }} 张票据 · 医保已结算 {{ sum.insurance }}</em>
        </div>
        <div class="od-sum-side">
          <span><b>{{ sum.pendingCount }}</b><small>待缴笔数</small></span>
          <span><b>¥ {{ sum.pendingSelf }}</b><small>待缴自付</small></span>
        </div>
      </div>
    </header>

    <div class="od-tabs">
      <span v-for="t in tabs" :key="t.k" :class="{ on: filter === t.k }" @click="filter = t.k">{{ t.label }}</span>
      <em>电子票据与纸质同等效力</em>
    </div>

    <section class="od-list">
      <div v-for="b in list" :key="b.id" class="od-bill" :class="{ pending: b.state === '待缴' }">
        <div class="od-bill-top" @click="toggle(b.id)">
          <div class="od-bill-name">
            <b>{{ b.dept }}</b>
            <small>{{ b.date }} · {{ b.items }}</small>
          </div>
          <div class="od-bill-amt">
            <b>{{ money(b.total) }}</b>
            <span class="od-state" :class="b.state === '待缴' ? 'warn' : 'ok'">{{ b.state }}</span>
          </div>
        </div>

        <div v-if="expand === b.id" class="od-detail">
          <div class="od-dt">
            <span>费用总额</span><b>¥ {{ money(b.total) }}</b>
          </div>
          <div class="od-dt">
            <span>医保统筹支付</span><b class="ok">- ¥ {{ money(b.insurance) }}</b>
          </div>
          <div class="od-dt">
            <span>个人自付</span><b class="warn">¥ {{ money(b.self) }}</b>
          </div>
          <div class="od-dt">
            <span>支付方式</span><b>{{ b.channel }}</b>
          </div>
          <div class="od-dt">
            <span>电子票据</span><b>{{ b.invoice }}</b>
          </div>
          <div class="od-acts">
            <button v-if="b.state === '待缴'" type="button" class="primary" @click="props.onOpen('pay')">
              去支付 ¥ {{ money(b.self) }}
            </button>
            <button v-else-if="b.to" type="button" class="ghost" @click="props.onOpen(b.to)">{{ b.toLabel }}</button>
            <button v-else type="button" class="ghost" disabled>票据已归档</button>
          </div>
        </div>
      </div>
    </section>

    <section class="od-tip">
      <span><i class="od-dot" />电子票据可在结算后 24 h 内下载 PDF，支持单位报销</span>
      <span><i class="od-dot ok" />医保结算明细来自医保局回执，与院内 HIS 一致</span>
    </section>
  </div>
</template>

<style scoped>
.od {
  min-height: 100vh;
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding-bottom: 28px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.od-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 14px 16px 18px;
  color: #fff;
}
.od-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
}
.od-nav b {
  flex: 1 1 auto;
  font-size: 16px;
}
.od-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.16);
  cursor: pointer;
}
.od-sum {
  display: flex;
  gap: 12px;
  margin-top: 14px;
  align-items: flex-end;
}
.od-sum-main {
  flex: 1 1 auto;
  min-width: 0;
}
.od-sum-main small {
  display: block;
  font-size: 11px;
  opacity: 0.82;
}
.od-sum-main b {
  display: block;
  font-size: 27px;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}
.od-sum-main em {
  font-style: normal;
  font-size: 10.5px;
  opacity: 0.85;
}
.od-sum-side {
  display: flex;
  gap: 14px;
  text-align: right;
}
.od-sum-side span {
  display: block;
}
.od-sum-side b {
  display: block;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.od-sum-side small {
  font-size: 10px;
  opacity: 0.85;
}
.od-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px 4px;
}
.od-tabs span {
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 12px;
  color: #53626e;
  background: #fff;
  border: 1px solid #e2e9ee;
  cursor: pointer;
}
.od-tabs span.on {
  color: #0b8f96;
  border-color: #9fd8d6;
  background: #e8f7f6;
  font-weight: 600;
}
.od-tabs em {
  margin-left: auto;
  font-style: normal;
  font-size: 9.5px;
  color: #93a1ad;
}
.od-list {
  padding: 8px 14px 0;
}
.od-bill {
  margin-bottom: 10px;
  background: #fff;
  border-radius: 14px;
  border: 1px solid #e6edf1;
  overflow: hidden;
}
.od-bill.pending {
  border-color: #f3c9c2;
  box-shadow: 0 4px 12px rgba(192, 38, 26, 0.06);
}
.od-bill-top {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 12px;
  cursor: pointer;
}
.od-bill-name {
  flex: 1 1 auto;
  min-width: 0;
}
.od-bill-name b {
  display: block;
  font-size: 13.5px;
}
.od-bill-name small {
  display: block;
  margin-top: 3px;
  font-size: 10.5px;
  color: #7c8b97;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.od-bill-amt {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}
.od-bill-amt b {
  display: block;
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}

.od-state {
  flex: 0 0 auto;
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 10px;
  font-weight: 600;
}
.od-state.warn {
  color: #c0261a;
  background: #fdecea;
  border: 1px solid #f3c2bb;
}
.od-state.ok {
  color: #48b368;
  background: #f0f8f3;
  border: 1px solid #cfe6d6;
}
.od-detail {
  padding: 2px 12px 12px;
  border-top: 1px dashed #eef2f5;
}
.od-dt {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 0;
  font-size: 11.5px;
}
.od-dt span {
  color: #7c8b97;
}
.od-dt b {
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.od-dt b.ok {
  color: #2a9d63;
}
.od-dt b.warn {
  color: #c0261a;
  font-weight: 700;
}
.od-acts {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.od-acts button {
  flex: 1 1 0;
  padding: 9px 0;
  border-radius: 9px;
  font-size: 12.5px;
  font-weight: 600;
}
.od-acts .primary {
  border: 1px solid #0d7f8c;
  background: #0d7f8c;
  color: #fff;
}
.od-acts .ghost {
  border: 1px solid #cfe0e2;
  background: #fff;
  color: #0d7f8c;
}
.od-acts .ghost[disabled] {
  color: #a9b6bf;
  border-color: #e6edf1;
}
.od-tip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 18px 0;
}
.od-tip span {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 10px;
  line-height: 1.5;
  color: #93a1ad;
}
.od-dot {
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  margin-top: 5px;
  border-radius: 50%;
  background: #0b8f96;
}
.od-dot.ok {
  background: #48b368;
}
.ic-chev {
  width: 20px;
  height: 20px;
  fill: #fff;
}
</style>
