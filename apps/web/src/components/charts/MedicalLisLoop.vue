<script setup lang="ts">
/**
 * 大屏 · 检验结果 AI 分析（LIS）
 * 与影像那条闭环并列，但检验的瓶子更多、单管更快，所以重点不是"复核多久"，
 * 而是三件事：AI 先看一遍能挑出多少异常与危急值、医生改了多少、报告多久能出去。
 * 每一行都带量，且能顺着往下减：4,286 → 4,286 → 4,224（62 管退回重采）。
 */
withDefaults(
  defineProps<{
    head?: { value: string; unit: string; coverage: string; adopt: string; critical: string };
    rows?: { label: string; note: string; value: string; tag?: string; tone?: 'ok' | 'warn' | 'risk' }[];
    foot?: { left: string; mid: string; right: string };
  }>(),
  {
    head: () => ({
      value: '4,286',
      unit: '管/日',
      coverage: 'AI 覆盖 100%',
      adopt: '采纳 96.5%',
      critical: '危急值 62',
    }),
    rows: () => [
      { label: '标本接收', note: '条码核收 · 到检及时率 96.4%', value: '4,286', tone: 'ok' },
      { label: 'AI 初审', note: '0.6 s/管 · 异常提示 1,180', value: '4,286', tag: '62 危急值', tone: 'risk' },
      { label: '医师复核', note: '改写 148 · 1.2 min/管', value: '4,286', tone: 'warn' },
      { label: '报告发布', note: 'TAT 2.4 h · 危急值 30 min 内通报', value: '4,224', tone: 'ok' },
    ],
    foot: () => ({ left: '退回重采 62', mid: '复检 90', right: 'AI 误报率 1.8%' }),
  },
);
</script>

<template>
  <div class="ml">
    <div class="ml-head">
      <div class="ml-head-l">
        <b>{{ head.value }}</b>
        <em>{{ head.unit }}</em>
      </div>
      <div class="ml-head-r">
        <span>{{ head.coverage }}</span>
        <span>{{ head.adopt }}</span>
        <span class="risk">{{ head.critical }}</span>
      </div>
    </div>

    <div class="ml-rows">
      <div v-for="r in rows" :key="r.label" class="ml-row" :class="`t-${r.tone ?? 'ok'}`">
        <span class="ml-dot"></span>
        <div class="ml-row-main">
          <b>{{ r.label }}</b>
          <small>{{ r.note }}</small>
        </div>
        <span v-if="r.tag" class="ml-tag">{{ r.tag }}</span>
        <em>{{ r.value }}</em>
      </div>
    </div>

    <div class="ml-foot">
      <span>{{ foot.left }}</span>
      <span>{{ foot.mid }}</span>
      <span>{{ foot.right }}</span>
    </div>
  </div>
</template>

<style scoped>
.ml {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 3px 5px 1px;
  box-sizing: border-box;
  overflow: hidden;
}
.ml-head {
  flex: 0 0 auto;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}
.ml-head-l b {
  font-size: 20px;
  line-height: 1;
  font-weight: 700;
  color: #6fe3c8;
  text-shadow: 0 0 12px rgba(80, 220, 190, 0.3);
}
.ml-head-l em {
  font-style: normal;
  font-size: 9px;
  color: #8fb4bb;
  margin-left: 3px;
}
.ml-head-r {
  display: flex;
  gap: 5px;
  flex-shrink: 1;
  min-width: 0;
  font-size: 8.5px;
  color: #8fb4bb;
  white-space: nowrap;
  letter-spacing: 0.2px;
}
.ml-head-r .risk {
  color: #ef8a6d;
}
.ml-rows {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ml-row {
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(10, 32, 52, 0.5);
  border-left: 2px solid #3f9c8a;
}
.ml-row.t-warn {
  border-left-color: #c8a24a;
}
.ml-row.t-risk {
  border-left-color: #d3684a;
}
.ml-dot {
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #6fe3c8;
}
.ml-row.t-warn .ml-dot {
  background: #e8c168;
}
.ml-row.t-risk .ml-dot {
  background: #ef8a6d;
}
.ml-row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.ml-row-main b {
  font-size: 10.5px;
  color: #cfe4e8;
  font-weight: 600;
  white-space: nowrap;
}
.ml-row-main small {
  flex: 1;
  min-width: 0;
  font-size: 8.5px;
  color: #7b9aa3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ml-tag {
  flex: 0 0 auto;
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 8px;
  color: #ef8a6d;
  background: rgba(211, 104, 74, 0.16);
  border: 1px solid rgba(211, 104, 74, 0.35);
  white-space: nowrap;
}
.ml-row em {
  flex: 0 0 46px;
  text-align: right;
  font-style: normal;
  font-size: 12px;
  font-weight: 600;
  color: #7fd8ea;
}
.ml-row.t-risk em {
  color: #ef8a6d;
}
.ml-foot {
  flex: 0 0 auto;
  display: flex;
  justify-content: space-between;
  font-size: 8.5px;
  color: #6f8f99;
  padding: 0 2px;
}
</style>
