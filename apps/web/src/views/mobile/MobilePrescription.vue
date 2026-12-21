<script setup lang="ts">
/**
 * 患者端 · 电子处方 → 药品配送
 * 把"医生开完方到药送到手"这段黑箱打开：支付 → 药师审方 → 药房配药 → 发货 → 派送 → 签收。
 * 状态由服务端统一持有，患者端每次推进都会落一条提醒，消息中心与医生端同步可见。
 */
const props = defineProps<{
  onBack: () => void;
  onOpen?: (view: 'refill' | 'consult' | 'notice') => void;
}>();

import { computed, onMounted, onUnmounted, ref } from 'vue';
import { advancePrescription, fetchPrescription } from './live';
import type { Prescription, RxStage } from './live';

const rx = ref<Prescription | null>(null);
const paying = ref(false);

const STEPS: { stage: RxStage; label: string; hint: string }[] = [
  { stage: 'unpaid', label: '医生开方', hint: '医师电子签名' },
  { stage: 'reviewing', label: '药师审方', hint: '双人复核' },
  { stage: 'dispensing', label: '药房配药', hint: '条码复核' },
  { stage: 'shipped', label: '已发货', hint: '同城揽收' },
  { stage: 'delivering', label: '派送中', hint: '骑手上门' },
  { stage: 'done', label: '已签收', hint: '用药提醒' },
];

const STATE: Record<RxStage, { label: string; text: string; color: string }> = {
  unpaid: { label: '待支付', text: '处方待支付 · 支付后药师开始审方', color: '#d9822b' },
  reviewing: { label: '审方中', text: '药师审方中 · 双人复核配伍与剂量', color: '#0b8f96' },
  dispensing: { label: '配药中', text: '药房配药中 · 预计 15 分钟出库', color: '#0b8f96' },
  shipped: { label: '已发货', text: '药品已出库 · 顺丰同城已揽收', color: '#2e8bea' },
  delivering: { label: '派送中', text: '骑手派送中 · 预计 30 分钟内送达', color: '#2e8bea' },
  done: { label: '已签收', text: '已签收 · 用药提醒已开启', color: '#48b368' },
};

const stage = computed<RxStage>(() => rx.value?.stage ?? 'unpaid');
const stageIndex = computed(() => STEPS.findIndex((s) => s.stage === stage.value));
const pct = computed(() => [12, 30, 50, 72, 88, 100][Math.max(stageIndex.value, 0)]);
const state = computed(() => STATE[stage.value]);
const shipped = computed(() => ['shipped', 'delivering', 'done'].includes(stage.value));

/** 时间线按环节取服务端落的时间，未到达的留空 */
const atOf = (s: RxStage) => rx.value?.timeline.find((n) => n.stage === s)?.at ?? '';

const fee = computed(() => {
  const r = rx.value;
  return {
    drug: r?.drugFee ?? 0,
    insure: r?.insureFee ?? 0,
    self: r?.selfFee ?? 0,
    delivery: r?.deliveryFee ?? 0,
  };
});

const sync = async () => {
  const next = await fetchPrescription();
  if (next) rx.value = next;
};

/** 演示用节流推进：支付之后每 4.5 s 走一个环节，直到签收 */
let pollTimer: ReturnType<typeof setInterval> | null = null;
let flowTimer: ReturnType<typeof setInterval> | null = null;

const tick = async () => {
  const cur = rx.value?.stage;
  if (!cur || cur === 'unpaid' || cur === 'done') return;
  const next = await advancePrescription();
  if (next) rx.value = next;
};

const pay = () => {
  if (paying.value) return;
  paying.value = true;
  window.setTimeout(async () => {
    const next = await advancePrescription('reviewing');
    if (next) rx.value = next;
    paying.value = false;
  }, 900);
};

const scrollTo = (id: string) => {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

onMounted(async () => {
  await sync();
  pollTimer = setInterval(sync, 3000);
  flowTimer = setInterval(tick, 4500);
});
onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
  if (flowTimer) clearInterval(flowTimer);
});
</script>

<template>
  <div class="rx-page">
    <header class="rx-head">
      <div class="rx-nav">
        <span class="rx-back" @click="props.onBack">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2">
            <path d="M15 5l-7 7 7 7" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        <div class="rx-title">
          <b>电子处方</b>
          <small>{{ rx?.no ?? 'RX 20261218 0086' }} · {{ rx?.patient ?? '李*明' }}</small>
        </div>
        <span class="rx-help" @click="props.onOpen?.('notice')">消息</span>
      </div>
    </header>

    <section class="rx-hero">
      <div class="rx-hero-top">
        <span
          class="rx-state"
          :style="{ color: state.color, borderColor: state.color + '55', background: state.color + '14' }"
        >{{ state.label }}</span>
        <small>{{ stage === 'done' ? `${atOf('done') || '刚刚'} 签收` : rx?.logistics.eta ?? '今日 18:00 前送达' }}</small>
      </div>
      <p class="rx-state-text">{{ state.text }}</p>
      <div class="rx-bar"><div class="rx-bar-fill" :style="{ width: pct + '%' }"></div></div>
      <div class="rx-bar-meta">
        <span>开方 {{ rx?.issuedAt ?? '--:--' }}</span>
        <span>{{ rx?.dept ?? '心血管内科' }}</span>
        <span>配送费 ¥{{ fee.delivery.toFixed(2) }}</span>
      </div>
      <p class="rx-sync">状态变更同步至消息中心与医生端 · 每 3 s 刷新</p>
    </section>

    <section class="rx-card">
      <div class="rx-sec"><b>处方流转</b><small>6 环节 · 药事全流程留痕</small></div>
      <div class="rx-flow">
        <div
          v-for="(s, i) in STEPS"
          :key="s.stage"
          class="rx-node"
          :class="{ done: i < stageIndex, active: i === stageIndex }"
        >
          <div class="rx-rail">
            <span class="rx-dot"></span>
            <i v-if="i < STEPS.length - 1" class="rx-line"></i>
          </div>
          <div class="rx-body">
            <div class="rx-body-top">
              <b>{{ s.label }}</b>
              <em>{{ atOf(s.stage) || '待流转' }}</em>
            </div>
            <small>{{ s.hint }}</small>
          </div>
        </div>
      </div>
    </section>

    <section v-if="shipped" id="rx-logi" class="rx-card">
      <div class="rx-sec"><b>配送进度</b><small>{{ rx?.logistics.carrier }}</small></div>
      <div class="rx-waybill">
        <div>
          <b>{{ rx?.logistics.waybill }}</b>
          <small>{{ rx?.logistics.courier }} · {{ rx?.logistics.phone }}</small>
        </div>
        <span>{{ stage === 'done' ? '已签收' : rx?.logistics.eta }}</span>
      </div>
      <div class="rx-logi">
        <div
          v-for="(n, i) in [
            { k: 'shipped', t: '已揽收', d: '药房出库 · 顺丰同城揽收' },
            { k: 'transit', t: '运输中', d: '同城分拨 · 全程 15–25 ℃' },
            { k: 'delivering', t: '派送中', d: '骑手 陈师傅 · 距您 2.4 km' },
            { k: 'done', t: '已签收', d: '本人签收 · 包装完好' },
          ]"
          :key="n.t"
          class="rx-logi-row"
          :class="{
            on:
              (n.k === 'shipped' && stageIndex >= 3) ||
              (n.k === 'transit' && stageIndex >= 3) ||
              (n.k === 'delivering' && stageIndex >= 4) ||
              (n.k === 'done' && stageIndex >= 5),
          }"
        >
          <span class="rx-logi-dot" :class="{ cur: (n.k === 'done' && stage === 'done') || (n.k === 'delivering' && stage === 'delivering') }"></span>
          <div>
            <b>{{ n.t }}</b>
            <small>{{ n.d }}</small>
          </div>
        </div>
      </div>
      <p class="rx-addr">收货地址：{{ rx?.logistics.address }}</p>
    </section>

    <section class="rx-card">
      <div class="rx-sec"><b>处方笺</b><small>药品明细 · 医保结算</small></div>
      <div v-for="d in rx?.drugs ?? []" :key="d.name" class="rx-drug">
        <div class="rx-drug-main">
          <b>{{ d.name }}</b>
          <small>{{ d.spec }}</small>
          <em>{{ d.usage }}</em>
        </div>
        <div class="rx-drug-side">
          <span>× {{ d.qty }}</span>
          <b>¥{{ d.price.toFixed(2) }}</b>
        </div>
      </div>
      <div class="rx-fee">
        <div><span>药品费</span><b>¥{{ fee.drug.toFixed(2) }}</b></div>
        <div><span>医保统筹</span><b class="green">-¥{{ fee.insure.toFixed(2) }}</b></div>
        <div><span>配送费（满 29 免运费）</span><b>¥{{ fee.delivery.toFixed(2) }}</b></div>
        <div class="total"><span>个人自付</span><b>¥{{ fee.self.toFixed(2) }}</b></div>
      </div>
      <div class="rx-stamp">
        <div><em>开方医师</em><b>{{ rx?.doctor ?? '李慧敏 · 主任医师' }}</b></div>
        <div><em>审方药师</em><b>{{ stageIndex >= 2 ? '王* · 主管药师（已双签）' : '待药师审核' }}</b></div>
      </div>
    </section>

    <section class="rx-card">
      <div class="rx-sec"><b>处方信息</b><small>与院内 HIS 同源</small></div>
      <div class="rx-info">
        <div><em>处方编号</em><b>{{ rx?.no ?? '—' }}</b></div>
        <div><em>开具时间</em><b>{{ rx?.issuedAt ?? '—' }}</b></div>
        <div><em>有效期</em><b>{{ rx?.validUntil ?? '—' }}</b></div>
        <div><em>临床诊断</em><b>{{ rx?.dx ?? '—' }}</b></div>
        <div><em>就诊人</em><b>{{ rx?.patient }} · {{ rx?.genderAge }}</b></div>
        <div><em>开具科室</em><b>{{ rx?.dept }}</b></div>
        <div class="rx-wide"><em>附带检查</em><b>动态血压监测 24h · ¥180.00（另单结算，不计入本处方）</b></div>
      </div>
    </section>

    <p class="rx-tip">
      处方药须经药师审核后方可调配；冷链药品全程温控，签收时请核对外包装与药品名称。
      如出现皮疹、明显头晕等不适，请停药并联系开方医师或就近就诊。
    </p>

    <div class="rx-actions">
      <span class="rx-btn ghost" @click="props.onOpen?.('consult')">联系医师</span>
      <span v-if="stage === 'unpaid'" class="rx-btn" :class="{ dim: paying }" @click="pay">
        {{ paying ? '支付中…' : `支付药费 ¥${fee.self.toFixed(2)}` }}
      </span>
      <span v-else-if="stage === 'done'" class="rx-btn" @click="props.onOpen?.('refill')">再次购买</span>
      <span v-else class="rx-btn" :class="{ dim: !shipped }" @click="shipped ? scrollTo('rx-logi') : null">
        {{ shipped ? '查看配送进度' : '药房处理中…' }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.rx-page {
  min-height: 100vh;
  width: 100vw;
  max-width: 430px;
  margin: 0 auto;
  overflow-x: hidden;
  padding-bottom: 88px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.rx-head {
  background: linear-gradient(150deg, #10b3ae 0%, #0b8f96 62%, #0a7f8b 100%);
  padding: 14px 16px 42px;
  border-radius: 0 0 18px 18px;
}
.rx-nav { display: flex; align-items: center; gap: 10px; }
.rx-back { width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; }
.rx-title { flex: 1; display: flex; flex-direction: column; gap: 3px; }
.rx-title b { font-size: 16px; color: #fff; }
.rx-title small { font-size: 11px; color: rgba(255, 255, 255, 0.74); }
.rx-help {
  font-size: 11px; color: #fff; border: 1px solid rgba(255, 255, 255, 0.4);
  border-radius: 12px; padding: 4px 10px;
}

.rx-hero {
  margin: -28px 12px 0; background: #fff; border-radius: 16px; padding: 14px;
  box-shadow: 0 10px 22px rgba(16, 60, 80, 0.12);
}
.rx-hero-top { display: flex; align-items: center; justify-content: space-between; }
.rx-state {
  font-size: 11px; padding: 3px 9px; border-radius: 8px; border: 1px solid; font-weight: 600;
}
.rx-hero-top small { font-size: 10.5px; color: #97a3b0; }
.rx-state-text { margin: 9px 0 11px; font-size: 15.5px; font-weight: 700; }
.rx-bar { height: 6px; border-radius: 4px; background: #edf2f5; overflow: hidden; }
.rx-bar-fill {
  height: 100%; border-radius: 4px;
  background: linear-gradient(90deg, #6fd8cd, #0b8f96);
  transition: width 0.9s ease;
}
.rx-bar-meta { display: flex; justify-content: space-between; margin-top: 8px; font-size: 10px; color: #97a3b0; }
.rx-sync { margin: 9px 0 0; font-size: 9.5px; color: #a3afbb; }

.rx-card {
  margin: 10px 12px 0; background: #fff; border-radius: 15px; padding: 14px;
  box-shadow: 0 4px 14px rgba(16, 60, 80, 0.06);
}
.rx-sec { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 12px; }
.rx-sec b { font-size: 14px; }
.rx-sec small { font-size: 10.5px; color: #97a3b0; }

.rx-flow { display: flex; flex-direction: column; }
.rx-node { display: flex; gap: 10px; }
.rx-rail { flex: none; width: 12px; display: flex; flex-direction: column; align-items: center; }
.rx-dot {
  width: 9px; height: 9px; border-radius: 50%; margin-top: 5px; flex: none;
  background: #dbe3e8; border: 1px solid #dbe3e8;
}
.rx-node.done .rx-dot { background: #9fe0d8; border-color: #9fe0d8; }
.rx-node.active .rx-dot { background: #0b8f96; border-color: #0b8f96; box-shadow: 0 0 0 4px rgba(11, 143, 150, 0.12); }
.rx-line { flex: 1; width: 1px; background: #e9eff3; margin: 2px 0; }
.rx-node.done .rx-line { background: #c9ece7; }
.rx-body { flex: 1; padding-bottom: 13px; }
.rx-body-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.rx-body-top b { font-size: 13px; font-weight: 600; }
.rx-node.active .rx-body-top b { color: #0b8f96; }
.rx-body-top em { font-style: normal; font-size: 10.5px; color: #97a3b0; flex: none; }
.rx-body small { display: block; margin-top: 3px; font-size: 10.5px; color: #8b97a4; }
.rx-node:not(.done):not(.active) .rx-body small { color: #b2bcc6; }

.rx-waybill {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  background: #f5fafb; border: 1px solid #e4f1f2; border-radius: 11px; padding: 10px 12px;
}
.rx-waybill b { font-size: 12.5px; letter-spacing: 0.4px; }
.rx-waybill small { display: block; margin-top: 3px; font-size: 10px; color: #8b97a4; }
.rx-waybill span { font-size: 10.5px; color: #2e8bea; background: #eaf3fd; border-radius: 8px; padding: 3px 8px; white-space: nowrap; }

.rx-logi { margin-top: 12px; display: flex; flex-direction: column; gap: 2px; }
.rx-logi-row { display: flex; gap: 10px; padding: 7px 0; opacity: 0.45; }
.rx-logi-row.on { opacity: 1; }
.rx-logi-dot {
  width: 8px; height: 8px; border-radius: 50%; margin-top: 5px; flex: none;
  background: #cfd9e0;
}
.rx-logi-row.on .rx-logi-dot { background: #6fd8cd; }
.rx-logi-dot.cur { background: #0b8f96; box-shadow: 0 0 0 4px rgba(11, 143, 150, 0.12); }
.rx-logi-row b { font-size: 12px; }
.rx-logi-row small { display: block; margin-top: 2px; font-size: 10px; color: #8b97a4; }
.rx-addr { margin: 10px 0 0; font-size: 10px; color: #9aa6b2; line-height: 1.6; }

.rx-drug { display: flex; gap: 10px; justify-content: space-between; padding: 10px 0; border-top: 1px dashed #eef2f6; }
.rx-drug:first-of-type { border-top: 0; padding-top: 0; }
.rx-drug-main { min-width: 0; }
.rx-drug-main b { font-size: 12.5px; }
.rx-drug-main small { display: block; margin-top: 3px; font-size: 10px; color: #8b97a4; }
.rx-drug-main em { display: block; margin-top: 3px; font-style: normal; font-size: 10px; color: #0b8f96; line-height: 1.5; }
.rx-drug-side { text-align: right; flex: none; display: flex; flex-direction: column; gap: 4px; }
.rx-drug-side span { font-size: 10.5px; color: #8b97a4; }
.rx-drug-side b { font-size: 12.5px; }

.rx-fee { margin-top: 6px; border-top: 1px solid #f1f4f7; padding-top: 10px; display: flex; flex-direction: column; gap: 7px; }
.rx-fee div { display: flex; justify-content: space-between; font-size: 11px; color: #6b7785; }
.rx-fee b { font-size: 11.5px; color: #22303e; }
.rx-fee b.green { color: #48b368; }
.rx-fee .total { border-top: 1px dashed #eef2f6; padding-top: 8px; margin-top: 2px; }
.rx-fee .total b { font-size: 15px; color: #d9694f; }

.rx-stamp { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-top: 12px; }
.rx-stamp div { background: #f7fafc; border: 1px solid #edf2f6; border-radius: 10px; padding: 8px 10px; }
.rx-stamp em { display: block; font-style: normal; font-size: 9.5px; color: #9aa6b2; margin-bottom: 3px; }
.rx-stamp b { font-size: 11px; color: #3b4755; }

.rx-info { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
.rx-info div { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.rx-info em { font-style: normal; font-size: 9.5px; color: #9aa6b2; }
.rx-info b { font-size: 11.5px; color: #3b4755; line-height: 1.45; }

.rx-tip { margin: 12px 16px 0; font-size: 10px; line-height: 1.7; color: #9aa6b2; }

.rx-actions {
  position: fixed; bottom: 0; left: 50%; transform: translateX(-50%);
  width: 100%; max-width: 430px; display: flex; gap: 10px;
  padding: 10px 14px 14px; background: rgba(255, 255, 255, 0.96);
  border-top: 1px solid #e8edf2; backdrop-filter: blur(8px);
}
.rx-btn {
  flex: 1; height: 42px; border-radius: 21px; font-size: 13.5px;
  display: flex; align-items: center; justify-content: center;
  background: #0fa3a3; color: #fff; font-weight: 600; cursor: pointer;
}
.rx-btn.ghost { flex: 0 0 34%; background: #fff; color: #0b8f96; border: 1px solid #b7e5df; font-weight: 500; }
.rx-btn.dim { background: #dbe7e9; color: #8fa5ab; font-weight: 500; }
.rx-wide {
  grid-column: 1 / -1;
}
</style>
