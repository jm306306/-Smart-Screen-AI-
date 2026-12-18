<script setup lang="ts">
/**
 * 大屏 · 血压达标率的"算法口径"
 * 慢病随访最容易糊弄人的一个数：达标率。分母是谁？只算有记录的人还是全体在管？
 * 这里把分母拆开——在管 → 有近 14 天记录 → 达标，再把未达标 / 未记录的去向交代清楚，
 * 数字才对得上患者端健康档案里的自测血压。
 */
const props = withDefaults(
  defineProps<{
    hero?: { label: string; value: string; unit: string; delta: string; goal: string };
    steps?: { label: string; value: string; note: string }[];
    gaps?: { label: string; total: string; items: { k: string; v: string }[]; tone?: 'warn' | 'ok' }[];
    trend?: { t: string; v: number }[];
  }>(),
  {
    hero: () => ({
      label: '血压控制达标率',
      value: '78.6',
      unit: '%',
      delta: '环比 +1.0 pct',
      goal: '目标 80%',
    }),
    steps: () => [
      { label: '在管高血压', value: '5,736', note: '建档人群' },
      { label: '近 14 天有记录', value: '4,112', note: '覆盖率 71.7%' },
      { label: '血压达标', value: '3,232', note: '< 140 / 90' },
    ],
    gaps: () => [
      { label: '未达标', total: '880', tone: 'warn', items: [{ k: '调药', v: '318' }, { k: '复诊', v: '404' }, { k: '失访', v: '158' }] },
      { label: '无记录', total: '1,624', tone: 'ok', items: [{ k: '外呼补录', v: '1,180' }, { k: '待补', v: '444' }] },
    ],
    trend: () => [
      { t: '7月', v: 72.4 },
      { t: '8月', v: 73.8 },
      { t: '9月', v: 75.2 },
      { t: '10月', v: 76.4 },
      { t: '11月', v: 77.6 },
      { t: '12月', v: 78.6 },
    ],
  },
);

</script>

<template>
  <div class="bc">
    <div class="bc-hero">
      <div class="bc-hero-l">
        <small>{{ hero.label }}</small>
        <b>{{ hero.value }}<i>{{ hero.unit }}</i></b>
      </div>
      <div class="bc-hero-r">
        <em>目标 80%</em>
        <small>环比 +1.0 pct</small>
      </div>
    </div>
    <div class="bc-cap">口径：近 14 天有血压记录人群 · 未记录不计入分母</div>

    <div class="bc-flow">
      <template v-for="(s, i) in steps" :key="s.label">
        <div class="bc-step" :class="`s${i}`">
          <small>{{ s.label }}</small>
          <b>{{ s.value }}</b>
          <i>{{ s.note }}</i>
        </div>
        <span v-if="i < steps.length - 1" class="bc-arrow">›</span>
      </template>
    </div>

    <div class="bc-gaps">
      <div v-for="g in gaps" :key="g.label" class="bc-gap" :class="`t-${g.tone}`">
        <div class="bc-gap-h">
          <em>{{ g.label }}</em>
          <b>{{ g.total }}</b>
        </div>
        <div class="bc-gap-i">
          <span v-for="it in g.items" :key="it.k">{{ it.k }} <b>{{ it.v }}</b></span>
        </div>
      </div>
    </div>

  </div>
</template>

<style scoped>
.bc {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 4px 6px 3px;
  box-sizing: border-box;
  overflow: hidden;
}
.bc-hero {
  flex: 0 0 auto;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
}
.bc-hero-l small {
  display: block;
  font-size: 9.5px;
  color: #8fb4bb;
}
.bc-hero-l b {
  display: block;
  font-size: 26px;
  line-height: 1;
  font-weight: 700;
  color: #6fe3c8;
  text-shadow: 0 0 14px rgba(80, 220, 190, 0.35);
}
.bc-hero-l b i {
  font-style: normal;
  font-size: 12px;
  margin-left: 1px;
  color: #8fb4bb;
}
.bc-hero-r {
  text-align: right;
  padding-bottom: 1px;
}
.bc-hero-r em {
  font-style: normal;
  font-size: 9.5px;
  color: #f0b96a;
  white-space: nowrap;
}
.bc-hero-r small {
  display: block;
  margin-top: 3px;
  font-size: 8.5px;
  color: #6fe3c8;
  white-space: nowrap;
}
.bc-cap {
  flex: 0 0 auto;
  margin-top: -2px;
  font-size: 8px;
  color: #6f8f99;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-flow {
  flex: 1.15 1 0;
  min-height: 0;
  display: flex;
  align-items: stretch;
  gap: 3px;
}
.bc-step {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 1px;
  padding: 3px 7px;
  border-radius: 4px;
  background: rgba(10, 32, 52, 0.55);
  border: 1px solid rgba(64, 158, 190, 0.28);
}
.bc-step small {
  font-size: 9.5px;
  color: #8fb4bb;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-step b {
  font-size: 17px;
  line-height: 1.05;
  color: #7fd8ea;
  font-weight: 700;
}
.bc-step i {
  font-style: normal;
  font-size: 8.5px;
  color: #7b9aa3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-step.s0 b {
  color: #a9c9d3;
}
.bc-step.s2 b {
  color: #6fe3c8;
}
.bc-arrow {
  flex: 0 0 auto;
  align-self: center;
  font-size: 11px;
  color: #4f8fa3;
}
.bc-gaps {
  flex: 1.55 1 0;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 6px;
}
.bc-gap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 3px 8px;
  border-radius: 4px;
  background: rgba(10, 32, 52, 0.4);
  border-left: 2px solid #4f8fa3;
}
.bc-gap.t-warn {
  border-left-color: #e0864a;
}
.bc-gap.t-ok {
  border-left-color: #3f9c8a;
}
.bc-gap-h {
  display: flex;
  align-items: baseline;
  gap: 5px;
}
.bc-gap-h em {
  font-style: normal;
  font-size: 9.5px;
  color: #8fb4bb;
}
.bc-gap-h b {
  font-size: 14px;
  font-weight: 700;
  color: #e0864a;
}
.bc-gap.t-ok .bc-gap-h b {
  color: #6fe3c8;
}
.bc-gap-i {
  display: flex;
  gap: 6px;
  overflow: hidden;
}
.bc-gap-i span {
  font-size: 8px;
  color: #7b9aa3;
  white-space: nowrap;
}
.bc-gap-i b {
  color: #b7d2da;
  font-weight: 600;
}
</style>
