<script setup lang="ts">
/**
 * 患者端 · 住院记录
 * 业务语义：门诊患者也会有既往住院史，这一页要回答三件事——
 * 什么时候住的、住了几天花了多少、出院小结和费用清单在哪拿。
 */
import { ref } from 'vue';

type View = 'orders' | 'record' | 'consult';
const props = defineProps<{ onBack: () => void; onOpen: (v: View) => void }>();

interface Stay {
  id: string;
  range: string;
  days: number;
  dept: string;
  diagnosis: string;
  treat: string;
  ward: string;
  total: number;
  insurance: number;
  self: number;
  outcome: string;
  follow: string;
}

const stays: Stay[] = [
  {
    id: 'H20250312',
    range: '2025-03-12 → 03-17',
    days: 5,
    dept: '普外科 D 区',
    diagnosis: '胆囊结石伴急性胆囊炎',
    treat: '腹腔镜胆囊切除术（LC）· 术后 3 天出院',
    ward: 'D 区 08 床 · 三人间',
    total: 18642.3,
    insurance: 14218.6,
    self: 4423.7,
    outcome: '治愈',
    follow: '术后 2 周门诊拆线已完成 · 低脂饮食，无需长期用药',
  },
  {
    id: 'H20240903',
    range: '2024-09-03 → 09-07',
    days: 4,
    dept: '呼吸内科 C 区',
    diagnosis: '社区获得性肺炎（非重症）',
    treat: '头孢曲松抗感染 4 天 + 雾化祛痰',
    ward: 'C 区 21 床 · 双人间',
    total: 9268.4,
    insurance: 7102.2,
    self: 2166.2,
    outcome: '好转出院',
    follow: '出院带药 3 天 · 1 月后复查胸片已吸收',
  },
];

const open = ref<string>(stays[0].id);
const toggle = (id: string) => (open.value = open.value === id ? '' : id);
const money = (n: number) => n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const totals = {
  times: stays.length,
  days: stays.reduce((a, s) => a + s.days, 0),
  self: stays.reduce((a, s) => a + s.self, 0).toFixed(2),
};
</script>

<template>
  <div class="ip">
    <header class="ip-head">
      <div class="ip-nav">
        <span class="ip-back" @click="props.onBack"><svg class="ic-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" /></svg></span>
        <b>住院记录</b>
      </div>
      <div class="ip-state">
        <span class="ip-badge">当前无在院记录</span>
        <b>近 2 年住院 {{ totals.times }} 次 · 共 {{ totals.days }} 天</b>
        <small>病历与费用清单已同步至健康档案，出院后 30 天内可补打</small>
      </div>
    </header>

    <section class="ip-list">
      <div v-for="s in stays" :key="s.id" class="ip-card">
        <div class="ip-card-top" @click="toggle(s.id)">
          <div class="ip-main">
            <b>{{ s.diagnosis }}</b>
            <small>{{ s.range }} · {{ s.days }} 天 · {{ s.dept }}</small>
          </div>
          <span class="ip-out">{{ s.outcome }}</span>
        </div>

        <div class="ip-row">
          <span>诊疗经过</span>
          <b>{{ s.treat }}</b>
        </div>
        <div class="ip-row">
          <span>床位</span>
          <b>{{ s.ward }}</b>
        </div>

        <div v-if="open === s.id" class="ip-extra">
          <div class="ip-money">
            <div><small>住院总费用</small><b>{{ money(s.total) }}</b></div>
            <div><small>医保支付</small><b class="ok">{{ money(s.insurance) }}</b></div>
            <div><small>个人自付</small><b class="warn">{{ money(s.self) }}</b></div>
          </div>
          <p class="ip-follow"><b>出院医嘱</b>{{ s.follow }}</p>
          <div class="ip-acts">
            <button type="button" class="ghost" @click="props.onOpen('orders')">费用清单</button>
            <button type="button" class="ghost" @click="props.onOpen('record')">查看档案</button>
            <button type="button" class="primary" @click="props.onOpen('consult')">预约复诊</button>
          </div>
        </div>

        <div class="ip-fold" @click="toggle(s.id)">
          {{ open === s.id ? '收起明细' : '展开费用与出院医嘱' }}
          <i class="ip-caret" :class="{ up: open === s.id }" />
        </div>
      </div>
    </section>

    <section class="ip-tip">
      <span><i class="ip-dot" />住院费用日清单在院期间每日推送，出院结算后合并为总清单</span>
      <span><i class="ip-dot teal" />出院小结由主管医师签发，可在「健康档案 → 就诊足迹」中回看</span>
    </section>
  </div>
</template>

<style scoped>
.ip {
  min-height: 100vh;
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding-bottom: 28px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.ip-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 14px 16px 18px;
  color: #fff;
}
.ip-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
}
.ip-nav b {
  flex: 1 1 auto;
  font-size: 16px;
}
.ip-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.16);
  cursor: pointer;
}
.ip-state {
  margin-top: 12px;
}
.ip-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  border: 1px solid rgba(255, 255, 255, 0.3);
  font-size: 10px;
}
.ip-state b {
  display: block;
  margin-top: 8px;
  font-size: 15px;
}
.ip-state small {
  display: block;
  margin-top: 3px;
  font-size: 10.5px;
  opacity: 0.85;
}
.ip-list {
  padding: 12px 14px 0;
}
.ip-card {
  margin-bottom: 10px;
  padding: 12px 12px 6px;
  background: #fff;
  border-radius: 14px;
  border: 1px solid #e6edf1;
}
.ip-card-top {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  cursor: pointer;
}
.ip-main {
  flex: 1 1 auto;
  min-width: 0;
}
.ip-main b {
  font-size: 13.5px;
}
.ip-main small {
  display: block;
  margin-top: 3px;
  font-size: 10.5px;
  color: #7c8b97;
}
.ip-out {
  flex: 0 0 auto;
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 10px;
  color: #2a9d63;
  background: #f0f8f3;
  border: 1px solid #cfe6d6;
}
.ip-row {
  display: flex;
  gap: 10px;
  padding: 7px 0;
  font-size: 11.5px;
  line-height: 1.5;
}
.ip-row span {
  flex: 0 0 52px;
  color: #8a98a4;
}
.ip-row b {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 500;
}
.ip-extra {
  padding-top: 4px;
  border-top: 1px dashed #eef2f5;
}
.ip-money {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 8px 0 4px;
}
.ip-money div {
  padding: 8px 6px;
  border-radius: 9px;
  background: #f6fafb;
  text-align: center;
}
.ip-money small {
  display: block;
  font-size: 9.5px;
  color: #8a98a4;
}
.ip-money b {
  display: block;
  margin-top: 3px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.ip-money b.ok {
  color: #2a9d63;
}
.ip-money b.warn {
  color: #c0261a;
}
.ip-follow {
  margin: 6px 0 0;
  font-size: 11.5px;
  line-height: 1.6;
  color: #46595f;
}
.ip-follow b {
  display: inline-block;
  margin-right: 6px;
  padding: 0 5px;
  border-radius: 4px;
  background: #eaf6f6;
  color: #0d7f8c;
  font-size: 10px;
}
.ip-acts {
  display: flex;
  gap: 8px;
  margin: 10px 0 6px;
}
.ip-acts button {
  flex: 1 1 0;
  padding: 8px 0;
  border-radius: 8px;
  font-size: 12px;
  font-weight: 600;
}
.ip-acts .ghost {
  border: 1px solid #cfe0e2;
  background: #fff;
  color: #0d7f8c;
}
.ip-acts .primary {
  border: 1px solid #0d7f8c;
  background: #0d7f8c;
  color: #fff;
}
.ip-fold {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  height: 28px;
  font-size: 10.5px;
  color: #7c8b97;
  cursor: pointer;
}
.ip-tip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 18px 0;
}
.ip-tip span {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 10px;
  line-height: 1.5;
  color: #93a1ad;
}
.ip-dot {
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  margin-top: 5px;
  border-radius: 50%;
  background: #9aa6b2;
}
.ip-dot.teal {
  background: #0b8f96;
}
.ip-caret {
  width: 0;
  height: 0;
  border-left: 4px solid transparent;
  border-right: 4px solid transparent;
  border-top: 5px solid #a3afba;
  transition: transform 0.18s ease;
}
.ip-caret.up {
  transform: rotate(180deg);
}
.ic-chev {
  width: 20px;
  height: 20px;
  fill: #fff;
}
</style>
