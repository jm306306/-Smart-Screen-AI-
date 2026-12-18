<script setup lang="ts">
/**
 * 大屏 · AI 随访闭环（外呼 → 接通 → 闭环）
 * 慢病随访最怕"打了个电话就算完成"，所以把接通率、闭环率、转人工处置分开摆，
 * 并交代未接通的那部分去哪了，而不是直接把接通数当随访量。
 */
withDefaults(
  defineProps<{
    steps?: { label: string; value: string; note: string }[];
    stats?: { label: string; value: string; extra?: string; tone?: 'ok' | 'warn' }[];
  }>(),
  {
    steps: () => [
      { label: 'AI 外呼发起', value: '1,286', note: '次/日 · 3 路并发' },
      { label: '接通', value: '874', note: '接通率 68%' },
      { label: '随访闭环', value: '806', note: '闭环率 92% · 2.6min/次' },
    ],
    stats: () => [
      { label: '未接通', value: '412', extra: '二次外呼 370', tone: 'ok' },
      { label: '未闭环', value: '68', extra: '转网格员 42', tone: 'warn' },
    ],
  },
);
</script>

<template>
  <div class="mfl">
    <div class="mfl-flow">
      <template v-for="(s, i) in steps" :key="s.label">
        <div class="mfl-step">
          <small>{{ s.label }}</small>
          <b>{{ s.value }}</b>
          <i>{{ s.note }}</i>
        </div>
        <span v-if="i < steps.length - 1" class="mfl-arrow">→</span>
      </template>
    </div>
    <div class="mfl-stats">
      <span v-for="s in stats" :key="s.label" :class="['mfl-stat', `t-${s.tone ?? 'ok'}`]">
        <em>{{ s.label }}</em>
        <b>{{ s.value }}</b>
        <i v-if="s.extra">{{ s.extra }}</i>
      </span>
    </div>
  </div>
</template>

<style scoped>
.mfl {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 4px 4px 3px;
  box-sizing: border-box;
  overflow: hidden;
}
.mfl-flow {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: stretch;
  gap: 4px;
}
.mfl-step {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  padding: 4px 7px;
  border-radius: 4px;
  background: rgba(10, 32, 52, 0.55);
  border: 1px solid rgba(64, 158, 190, 0.28);
}
.mfl-step small {
  font-size: 9.5px;
  color: #8fb4bb;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mfl-step b {
  font-size: 17px;
  line-height: 1.05;
  color: #6fe3c8;
  font-weight: 700;
}
.mfl-step i {
  font-style: normal;
  font-size: 8.5px;
  color: #71939c;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mfl-arrow {
  align-self: center;
  flex: 0 0 auto;
  font-size: 11px;
  color: #3f9ab0;
}
.mfl-stats {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 4px;
  background: rgba(8, 26, 44, 0.5);
}
.mfl-stat {
  display: flex;
  align-items: baseline;
  gap: 4px;
  white-space: nowrap;
}
.mfl-stat em {
  font-style: normal;
  font-size: 9px;
  color: #7fa3ab;
}
.mfl-stat b {
  font-size: 11.5px;
  color: #cfeef0;
  font-weight: 700;
}
.mfl-stat i {
  font-style: normal;
  font-size: 8.5px;
  color: #71939c;
  margin-left: 2px;
}
.mfl-stat.t-warn b {
  color: #f2b93c;
}
</style>
