<script setup lang="ts">
/**
 * 大屏 · AI 当日处理量（总口径）
 * 各业务线自己那块闭环只讲自己，这里把四条线合成一个总量：
 * 检验 4,286 + 影像 1,286 + 随访 1,286 + 解读 1,204 + 辅诊 486 = 8,548 次/日。
 * 采纳按各线自己的采纳率加权，7,999 / 8,548 = 93.6%。
 */
withDefaults(
  defineProps<{
    total?: string;
    adopted?: string;
    rate?: string;
    items?: { name: string; value: number; label: string; color: string }[];
    foot?: { left: string; mid: string; right: string };
  }>(),
  {
    total: '8,548',
    adopted: '7,999',
    rate: '93.6%',
    items: () => [
      { name: '检验', value: 4286, label: '4,286', color: '#3fd6c0' },
      { name: '影像', value: 1286, label: '1,286', color: '#4fa8e8' },
      { name: '随访', value: 1286, label: '1,286', color: '#7a8cf0' },
      { name: '解读', value: 1204, label: '1,204', color: '#c79ae8' },
      { name: '辅诊', value: 486, label: '486', color: '#f0b46a' },
    ],
    foot: () => ({ left: '危急值 65', mid: '30 min 内通报 100%', right: '医生改写 328' }),
  },
);

const pctOf = (v: number) => `${((v / 8548) * 100).toFixed(1)}%`;
</script>

<template>
  <div class="af">
    <div class="af-head">
      <div class="af-num">
        <b>{{ total }}</b>
        <em>次 / 日</em>
      </div>
      <div class="af-rate">
        <span>采纳 <i>{{ adopted }}</i></span>
        <span class="pct">{{ rate }}</span>
      </div>
    </div>

    <div class="af-bar">
      <span
        v-for="it in items"
        :key="it.name"
        class="af-seg"
        :style="{ width: ((it.value / 8548) * 100).toFixed(2) + '%', background: it.color }"
      ></span>
    </div>

    <div class="af-legend">
      <div v-for="it in items" :key="it.name" class="af-leg">
        <span class="af-dot" :style="{ background: it.color }"></span>
        <b>{{ it.name }}</b>
        <span class="af-lead"></span>
        <em>{{ it.label }}</em>
        <i class="af-share">{{ pctOf(it.value) }}</i>
      </div>
    </div>

    <div class="af-foot">
      <span>{{ foot.left }}</span>
      <span>{{ foot.mid }}</span>
      <span>{{ foot.right }}</span>
    </div>
  </div>
</template>

<style scoped>
.af {
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 4px;
  padding: 2px 4px 0;
  box-sizing: border-box;
}
.af-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 6px;
}
.af-num {
  display: flex;
  align-items: baseline;
  gap: 4px;
}
.af-num b {
  font-size: 24px;
  line-height: 1;
  font-weight: 700;
  color: #6fe3c8;
  text-shadow: 0 0 14px rgba(80, 220, 190, 0.28);
}
.af-num em {
  font-style: normal;
  font-size: 9px;
  color: #8fb4bb;
}
.af-rate {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 9px;
  color: #8fb4bb;
  white-space: nowrap;
}
.af-rate i {
  font-style: normal;
  color: #cfe4e8;
  font-weight: 600;
}
.af-rate .pct {
  font-size: 11px;
  font-weight: 700;
  color: #6fe3c8;
}
.af-bar {
  display: flex;
  height: 9px;
  border-radius: 5px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.06);
  gap: 1px;
}
.af-seg {
  height: 100%;
}
.af-legend {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-evenly;
  gap: 1px;
}
.af-leg {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  white-space: nowrap;
}
.af-lead {
  flex: 1;
  height: 1px;
  background: repeating-linear-gradient(90deg, rgba(120, 190, 200, 0.18) 0 2px, transparent 2px 5px);
}
.af-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  flex: none;
}
.af-leg b {
  font-size: 9px;
  font-weight: 500;
  color: #9fbcc3;
  white-space: nowrap;
}
.af-leg em {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 600;
  color: #d6e8ec;
}
.af-share {
  font-style: normal;
  font-size: 8.5px;
  color: #6f8f99;
  flex: 0 0 34px;
  text-align: right;
}
.af-foot {
  display: flex;
  justify-content: space-between;
  font-size: 8.5px;
  color: #6f8f99;
  white-space: nowrap;
  border-top: 1px dashed rgba(120, 190, 200, 0.18);
  padding-top: 4px;
}
</style>
