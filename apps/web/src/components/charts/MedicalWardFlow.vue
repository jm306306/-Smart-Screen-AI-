<script setup lang="ts">
/**
 * 大屏 · 门诊住院转化与床位效率
 * 院长追问的两句话必须能当场回答：
 * ① 门诊这么多，到底转成了多少住院？—— 门诊→到诊→收住院→手术→出院 的逐级转化；
 * ② 床位紧不紧、周转快不快？—— 使用率与住院日、周转、术前待床并排。
 * 口径与 nav2「门诊态势 8,642」、右列「在院 1,728 / 使用率 92.4%」同源。
 */
withDefaults(
  defineProps<{
    usage?: number;
    openBeds?: string;
    inBed?: string;
    steps?: { label: string; value: string; rate?: string }[];
    metrics?: { label: string; value: string; unit?: string; tone?: 'ok' | 'warn' | 'risk' }[];
  }>(),
  {
    usage: 92.4,
    openBeds: '1,860',
    inBed: '1,719',
    steps: () => [
      { label: '门诊', value: '8,642' },
      { label: '到诊', value: '7,724', rate: '89.4%' },
      { label: '收住院', value: '286', rate: '3.7%' },
      { label: '手术', value: '118', rate: '41.3%' },
      { label: '出院', value: '196', rate: '—' },
    ],
    metrics: () => [
      { label: '平均住院日', value: '6.2', unit: '天', tone: 'ok' },
      { label: '床位周转', value: '4.3', unit: '次/月', tone: 'ok' },
      { label: '术前待床', value: '1.8', unit: '天', tone: 'warn' },
    ],
  },
);
</script>

<template>
  <div class="mwf">
    <div class="mwf-top">
      <div class="mwf-bed">
        <small>床位使用率</small>
        <b>{{ usage }}<i>%</i></b>
        <div class="mwf-track">
          <div class="mwf-fill" :style="{ width: `${usage}%` }" />
          <span class="mwf-mark" :style="{ left: `${usage}%` }" />
        </div>
        <em>开放 {{ openBeds }} 张 · 在院 {{ inBed }} 人</em>
      </div>
      <div class="mwf-metrics">
        <div v-for="m in metrics" :key="m.label" class="mwf-metric" :class="`t-${m.tone ?? 'ok'}`">
          <small>{{ m.label }}</small>
          <span><b>{{ m.value }}</b><i>{{ m.unit }}</i></span>
        </div>
      </div>
    </div>

    <div class="mwf-chain">
      <template v-for="(s, i) in steps" :key="s.label">
        <div class="mwf-step">
          <small>{{ s.label }}</small>
          <b>{{ s.value }}</b>
        </div>
        <div v-if="i < steps.length - 1" class="mwf-arrow">
          <em v-if="steps[i + 1]?.rate && steps[i + 1]?.rate !== '—'">{{ steps[i + 1]?.rate }}</em>
          <span class="mwf-line"><i>›</i></span>
        </div>
      </template>
    </div>

  </div>
</template>

<style scoped>
.mwf {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 3px 5px 4px;
  box-sizing: border-box;
  overflow: hidden;
}
.mwf-top {
  display: flex;
  gap: 12px;
  align-items: stretch;
}
.mwf-bed {
  flex: 0 0 42%;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-right: 10px;
  border-right: 1px solid rgba(56, 120, 190, 0.22);
}
.mwf-bed small {
  font-size: 10px;
  color: #8fb4bb;
}
.mwf-bed b {
  font-size: 24px;
  line-height: 1;
  color: #6fe3c8;
  font-weight: 700;
}
.mwf-bed b i {
  font-style: normal;
  font-size: 11px;
  margin-left: 1px;
  color: #9fc4c9;
}
.mwf-track {
  position: relative;
  height: 5px;
  border-radius: 3px;
  background: rgba(56, 120, 190, 0.24);
}
.mwf-fill {
  height: 100%;
  border-radius: 3px;
  background: linear-gradient(90deg, #2fb3a4, #6fe3c8);
}
.mwf-mark {
  position: absolute;
  top: -3px;
  width: 2px;
  height: 11px;
  border-radius: 1px;
  background: #f2b93c;
}
.mwf-bed em {
  font-style: normal;
  font-size: 9px;
  color: #7899a2;
  white-space: nowrap;
}
.mwf-metrics {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.mwf-metric {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 4px 8px;
  border-radius: 4px;
  background: rgba(10, 32, 52, 0.5);
  border-left: 2px solid #3fa9f5;
}
.mwf-metric.t-warn {
  border-left-color: #f2b93c;
}
.mwf-metric small {
  font-size: 9px;
  color: #8fb4bb;
  white-space: nowrap;
}
.mwf-metric span {
  display: flex;
  align-items: baseline;
  gap: 2px;
}
.mwf-metric b {
  font-size: 14px;
  line-height: 1.1;
  color: #eaf7ff;
  font-weight: 700;
}
.mwf-metric i {
  font-style: normal;
  font-size: 8.5px;
  color: #7899a2;
}
.mwf-chain {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 5px 8px;
  border-radius: 5px;
  background: rgba(10, 32, 52, 0.42);
  border: 1px solid rgba(56, 120, 190, 0.18);
}
.mwf-step {
  flex: 1 1 0;
  min-width: 0;
  text-align: center;
}
.mwf-step small {
  display: block;
  font-size: 9px;
  color: #8fb4bb;
}
.mwf-step b {
  display: block;
  font-size: 14px;
  line-height: 1.2;
  color: #eaf7ff;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.mwf-arrow {
  flex: 0 0 34px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}
.mwf-arrow em {
  font-style: normal;
  font-size: 8px;
  color: #6fe3c8;
  line-height: 1;
}
.mwf-line {
  position: relative;
  display: block;
  width: 100%;
  height: 1px;
  background: linear-gradient(90deg, rgba(111, 227, 200, 0.2), rgba(111, 227, 200, 0.7));
}
.mwf-line i {
  position: absolute;
  right: -1px;
  top: -5px;
  font-style: normal;
  font-size: 10px;
  line-height: 1;
  color: rgba(111, 227, 200, 0.8);
}
</style>
