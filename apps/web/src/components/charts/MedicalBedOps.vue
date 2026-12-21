<script setup lang="ts">
/**
 * 大屏 · 住院运营（床位 / 周转 / 住院日）
 * 院长最关心的四件事：床位够不够用、周转快不快、住院日长不长、手术前等床多久。
 * 单纯一个"使用率"没有决策价值，所以并排放效率指标与当日入出院流向。
 */
withDefaults(
  defineProps<{
    usage?: number;
    openBeds?: string;
    inBed?: string;
    metrics?: { label: string; value: string; unit?: string; tone?: 'ok' | 'warn' | 'risk' }[];
  }>(),
  {
    usage: 92.4,
    openBeds: '1,870',
    inBed: '1,728',
    metrics: () => [
      { label: '平均住院日', value: '6.8', unit: '天', tone: 'ok' },
      { label: '床位周转', value: '4.2', unit: '次/月', tone: 'ok' },
      { label: '术前待床', value: '1.8', unit: '天', tone: 'warn' },
      { label: '今日出院', value: '196', unit: '人', tone: 'ok' },
    ],
  },
);
</script>

<template>
  <div class="mbo">
    <div class="mbo-left">
      <div class="mbo-head">
        <small>床位使用率</small>
        <b>{{ usage }}<i>%</i></b>
      </div>
      <div class="mbo-track">
        <div class="mbo-fill" :style="{ width: `${usage}%` }" />
        <span class="mbo-mark" :style="{ left: `${usage}%` }" />
      </div>
      <p class="mbo-sub">开放 {{ openBeds }} 张 · 在院 {{ inBed }} 人</p>
    </div>

    <div class="mbo-grid">
      <div v-for="m in metrics" :key="m.label" class="mbo-item" :class="`t-${m.tone ?? 'ok'}`">
        <small>{{ m.label }}</small>
        <span>
          <b>{{ m.value }}</b>
          <i v-if="m.unit">{{ m.unit }}</i>
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mbo {
  display: flex;
  gap: 12px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 3px 4px 3px;
  box-sizing: border-box;
  overflow: hidden;
}
.mbo-left {
  flex: 0 0 44%;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 10px;
  border-right: 1px solid rgba(56, 120, 190, 0.22);
}
.mbo-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}
.mbo-head small {
  font-size: 10px;
  color: #8fb4bb;
}
.mbo-head b {
  font-size: 26px;
  line-height: 1;
  color: #6fe3c8;
  font-weight: 700;
  letter-spacing: 0.5px;
}
.mbo-head b i {
  font-style: normal;
  font-size: 11px;
  margin-left: 1px;
  color: #9fc4c9;
}
.mbo-track {
  position: relative;
  height: 6px;
  border-radius: 3px;
  background: rgba(56, 120, 190, 0.24);
  overflow: visible;
}
.mbo-fill {
  height: 100%;
  border-radius: 3px;
  background: linear-gradient(90deg, #2fb3a4, #6fe3c8);
}
.mbo-mark {
  position: absolute;
  top: -3px;
  width: 2px;
  height: 12px;
  background: #f2b93c;
  border-radius: 1px;
}
.mbo-sub {
  margin: 0;
  font-size: 9.5px;
  color: #7899a2;
  white-space: nowrap;
}
.mbo-grid {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  gap: 5px;
}
.mbo-item {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 3px 8px;
  border-radius: 4px;
  background: rgba(10, 32, 52, 0.5);
  border-left: 2px solid #3fa9f5;
}
.mbo-item.t-warn {
  border-left-color: #f2b93c;
}
.mbo-item.t-risk {
  border-left-color: #ff7a6b;
}
.mbo-item small {
  font-size: 9.5px;
  color: #8fb4bb;
  white-space: nowrap;
}
.mbo-item span {
  display: flex;
  align-items: baseline;
  gap: 2px;
}
.mbo-item b {
  font-size: 15px;
  line-height: 1.1;
  color: #eaf7ff;
  font-weight: 700;
}
.mbo-item i {
  font-style: normal;
  font-size: 9px;
  color: #7899a2;
}
</style>
