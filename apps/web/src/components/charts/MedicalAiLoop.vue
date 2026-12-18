<script setup lang="ts">
/**
 * 大屏 · AI 阅片闭环（初筛 → 医生复核 → 签发）
 * 目的：回答"AI 是减负还是替代医生"——三段都有量、有时效，且复核环节保留医生签字。
 */
withDefaults(
  defineProps<{
    steps?: { label: string; value: string; sub?: string; tone?: 'ai' | 'doc' | 'sign' }[];
    metrics?: { label: string; value: string; tone?: 'ok' | 'warn' | 'risk' }[];
    adopt?: { rate: string; adopted: string; rewritten: string; pct: number };
  }>(),
  {
    steps: () => [
      { label: 'AI 初筛', value: '1,286', sub: '平均 0.8 s/例', tone: 'ai' },
      { label: '医生复核', value: '1,286', sub: '待处理 118 · 3.2 min/例', tone: 'doc' },
      { label: '报告签发', value: '1,168', sub: '平均 1.4 min/例', tone: 'sign' },
    ],
    adopt: () => ({ rate: '86%', adopted: '1,106', rewritten: '180', pct: 86 }),
    metrics: () => [
      { label: '待复核', value: '118', tone: 'warn' },
      { label: '阳性检出率', value: '32.6%', tone: 'ok' },
      { label: '平均周转', value: '8.4 min', tone: 'ok' },
      { label: '危急值', value: '3 例', tone: 'risk' },
    ],
  },
);
</script>

<template>
  <div class="mal">
    <div class="mal-flow">
      <template v-for="(s, i) in steps" :key="s.label">
        <div class="mal-step" :class="`t-${s.tone ?? 'ai'}`">
          <span class="mal-step-label">{{ s.label }}</span>
          <b>{{ s.value }}</b>
          <small v-if="s.sub">{{ s.sub }}</small>
        </div>
        <span v-if="i < steps.length - 1" class="mal-arrow">→</span>
      </template>
    </div>

    <div class="mal-adopt">
      <div class="mal-adopt-top">
        <small>AI 建议采纳率</small>
        <b>{{ adopt.rate }}</b>
        <em>采纳 {{ adopt.adopted }} · 医生改写 {{ adopt.rewritten }}</em>
      </div>
      <div class="mal-bar"><i :style="{ width: `${adopt.pct}%` }" /></div>
    </div>

    <div class="mal-metrics">
      <div v-for="m in metrics" :key="m.label" class="mal-metric" :class="`m-${m.tone ?? 'ok'}`">
        <small>{{ m.label }}</small>
        <b>{{ m.value }}</b>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mal {
  display: flex;
  flex-direction: column;
  gap: 5px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 2px 4px 0;
  box-sizing: border-box;
  overflow: hidden;
}
.mal-flow {
  display: flex;
  align-items: stretch;
  gap: 4px;
}
.mal-step {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 4px 6px 5px;
  border-radius: 4px;
  background: rgba(18, 60, 92, 0.5);
  border-left: 2px solid #57e3c6;
}
.mal-step.t-doc {
  border-left-color: #f2b93c;
}
.mal-step.t-sign {
  border-left-color: #3fa9f5;
}
.mal-step-label {
  font-size: 9.5px;
  color: #8fb4bb;
  letter-spacing: 0.3px;
}
.mal-step b {
  font-size: 16px;
  line-height: 1.1;
  color: #eaf7ff;
  font-weight: 700;
}
.mal-step.t-doc b {
  color: #f7cf7a;
}
.mal-step small {
  font-size: 8.5px;
  color: #7899a2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mal-arrow {
  flex: none;
  align-self: center;
  font-size: 11px;
  color: #4d7f8c;
}
.mal-adopt {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.mal-adopt-top {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.mal-adopt-top small {
  font-size: 9.5px;
  color: #8fb4bb;
}
.mal-adopt-top b {
  font-size: 12px;
  color: #6fe3c8;
}
.mal-adopt-top em {
  margin-left: auto;
  font-style: normal;
  font-size: 9px;
  color: #7899a2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mal-bar {
  height: 4px;
  border-radius: 2px;
  background: rgba(242, 185, 60, 0.28);
  overflow: hidden;
}
.mal-bar i {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: linear-gradient(90deg, #2fb3a4, #6fe3c8);
}
.mal-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.mal-metric {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 3px 2px;
  border-radius: 4px;
  background: rgba(10, 32, 52, 0.6);
  border: 1px solid rgba(56, 120, 190, 0.24);
}
.mal-metric small {
  font-size: 9px;
  color: #7fa3ad;
  white-space: nowrap;
}
.mal-metric b {
  font-size: 12.5px;
  color: #6fe3c8;
  font-weight: 700;
}
.mal-metric.m-warn b {
  color: #f2b93c;
}
.mal-metric.m-risk b {
  color: #ff7a6b;
}
</style>
