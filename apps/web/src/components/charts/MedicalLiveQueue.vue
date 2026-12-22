<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';

interface Row {
  time: string;
  patient: string;
  dept: string;
  action: string;
  status: string;
}

const rows = ref<Row[]>([]);
let timer: ReturnType<typeof setInterval> | null = null;

const load = async () => {
  try {
    const res = await fetch('/api/medical/live/queue', { cache: 'no-store' });
    const j = await res.json();
    rows.value = (j?.data?.rows ?? []) as Row[];
  } catch {
    rows.value = [];
  }
};

onMounted(() => {
  void load();
  timer = setInterval(load, 3000);
});
onUnmounted(() => {
  if (timer) clearInterval(timer);
});

const critCount = computed(() => rows.value.filter((r) => r.status === '已通报').length);

const tone = (s: string) => {
  if (s === '已通报' || s === '已撤回') return 'crit';
  if (s === '接诊中') return 'busy';
  if (s === '已解读' || s === '已签发' || s === '已修订' || s === '已闭环') return 'ok';
  return 'done';
};
</script>

<template>
  <div class="mlq">
    <div class="mlq-head">
      <span>时间</span>
      <span>患者</span>
      <span>科室</span>
      <span>动作</span>
      <span class="ta">状态</span>
    </div>
    <div class="mlq-body">
      <div v-for="(r, i) in rows" :key="i" class="mlq-row" :class="{ 'is-crit': r.status === '已通报' }">
        <span class="t">{{ r.time }}</span>
        <span class="p">{{ r.patient }}</span>
        <span class="d">{{ r.dept }}</span>
        <span class="a">{{ r.action }}</span>
        <span class="s" :class="tone(r.status)">{{ r.status }}</span>
      </div>
      <p v-if="!rows.length" class="mlq-empty">等待患者端与医生端事件…</p>
    </div>
    <div class="mlq-foot">
      <span>患者端 / 医生端同源 · 每 3 s 同步 · 危急值通报 <b>{{ critCount }}</b> 条 · 30 min 内 100% 到位</span>
    </div>
  </div>
</template>

<style scoped>
.mlq {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  font-size: 11.5px;
  color: #d7f2f1;
}
.mlq-head,
.mlq-row {
  display: grid;
  grid-template-columns: 46px 52px 1fr 1.15fr 48px;
  align-items: center;
  gap: 6px;
  padding: 0 4px;
}
.mlq-head {
  flex: 0 0 auto;
  height: 22px;
  color: #7fd6d0;
  font-size: 10.5px;
  border-bottom: 1px solid rgba(45, 212, 191, 0.22);
}
.mlq-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}
.mlq-row {
  /* 固定行高、自上而下排列：把右下角留给数智员工悬浮球，避免压住最后一行状态 */
  height: 30px;
  border-bottom: 1px dashed rgba(45, 212, 191, 0.13);
}
.mlq-row.is-crit {
  background: rgba(239, 82, 68, 0.13);
}
.mlq-row .t {
  color: #8fb9c4;
  font-variant-numeric: tabular-nums;
}
.mlq-row .p {
  color: #eafaf8;
}
.mlq-row .d {
  color: #9fd0d6;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mlq-row .a {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mlq-row .s {
  text-align: right;
  white-space: nowrap;
}
.s.ok {
  color: #43d39a;
}
.s.busy {
  color: #5fb6ff;
}
.s.done {
  color: #9fd0d6;
}
.s.crit {
  color: #ff8a7a;
  font-weight: 700;
}
.mlq-foot {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  height: 22px;
  padding: 0 4px;
  font-size: 9.5px;
  color: #6fb6bd;
  border-top: 1px solid rgba(45, 212, 191, 0.18);
}
.mlq-foot b {
  color: #ff8a7a;
}
.mlq-empty {
  margin: 10px 4px;
  color: #7fd6d0;
  font-size: 11px;
}
</style>
