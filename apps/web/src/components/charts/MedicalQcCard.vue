<script setup lang="ts">
/**
 * 智慧医疗 · 报告质控（修订率 / 撤回率 / 待处理条目）
 *
 * 与医生端同一份数据（GET /api/medical/qc）：
 * 医生端关掉一条质控，这里 3 秒内待处理数跟着减 —— 大屏反映的是"账有人认"，不是独立编的数。
 * 版面：底部 zone 只有百来像素，所以指标做成一行小签，条目只留最新一条。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

interface QcItem {
  id: number;
  rule: 'REPEAT_REVISE' | 'QUICK_RETRACT' | 'RETRACT';
  level: 'high' | 'mid';
  exam: string;
  patient: string;
  reportNo: string;
  title: string;
  at: string;
  status: 'open' | 'closed';
}
interface QcStats {
  issuedReports: number;
  revisedReports: number;
  voidedReports: number;
  reviseRate: number;
  voidRate: number;
  openCount: number;
  closedCount: number;
}

const stats = ref<QcStats>({
  issuedReports: 0,
  revisedReports: 0,
  voidedReports: 0,
  reviseRate: 0,
  voidRate: 0,
  openCount: 0,
  closedCount: 0,
});
const items = ref<QcItem[]>([]);
let timer: number | undefined;

async function load(): Promise<void> {
  try {
    const res = await fetch('/api/medical/qc', { cache: 'no-store' });
    const body = (await res.json()) as { data?: { list?: QcItem[]; stats?: QcStats } };
    items.value = body?.data?.list ?? [];
    if (body?.data?.stats) stats.value = body.data.stats;
  } catch {
    /* 演示环境允许失败，保留上一次值 */
  }
}

onMounted(() => {
  void load();
  timer = window.setInterval(load, 3000);
});
onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer);
});

const openItems = computed(() => items.value.filter((i) => i.status === 'open').slice(0, 2));
const ruleText = (r: QcItem['rule']) =>
  r === 'REPEAT_REVISE' ? '反复修订' : r === 'QUICK_RETRACT' ? '签发即撤' : '报告撤回';
</script>

<template>
  <div class="mqc">
    <div class="mqc-kpi">
      <div class="mqc-k">
        <span>修订率</span>
        <div><b>{{ stats.reviseRate }}</b><i>%</i></div>
        <em>{{ stats.revisedReports }}/{{ stats.issuedReports }} 份修订</em>
      </div>
      <div class="mqc-k">
        <span>撤回率</span>
        <div><b>{{ stats.voidRate }}</b><i>%</i></div>
        <em>{{ stats.voidedReports }}/{{ stats.issuedReports }} 份撤回</em>
      </div>
      <div class="mqc-k" :class="{ alert: stats.openCount > 0 }">
        <span>待处理</span>
        <div><b>{{ stats.openCount }}</b><i>条</i></div>
        <em>已闭环 {{ stats.closedCount }} 条</em>
      </div>
    </div>

    <div class="mqc-list">
      <div v-for="i in openItems" :key="i.id" class="mqc-row" :class="i.level">
        <span class="mqc-tag">{{ ruleText(i.rule) }}</span>
        <span class="mqc-txt">
          <b>{{ i.exam }} · {{ i.patient }}</b>
          <em>{{ i.title }} · {{ i.at.slice(11, 16) }}</em>
        </span>
      </div>
      <p v-if="!openItems.length" class="mqc-empty">质控队列已清空，修订与撤回均在阈值内</p>
      <p class="mqc-note">入队口径：同一报告 ≥2 次修订、签发后 30 min 内撤回自动进队；关闭须写处理说明并留痕，条目只归档不删除。</p>
    </div>
  </div>
</template>

<style scoped>
.mqc { display: flex; flex-direction: column; gap: 6px; width: 100%; height: 100%; box-sizing: border-box; overflow: hidden; }
.mqc-kpi { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; flex: none; }
.mqc-k { padding: 4px 7px; border-radius: 5px; background: rgba(87, 227, 198, 0.07); border: 1px solid rgba(87, 227, 198, 0.14); min-width: 0; overflow: hidden; }
.mqc-k.alert { background: rgba(255, 138, 108, 0.09); border-color: rgba(255, 138, 108, 0.26); }
.mqc-k > span { display: block; font-size: 9px; color: #7fb7b2; letter-spacing: 0.3px; white-space: nowrap; }
.mqc-k div { display: flex; align-items: baseline; gap: 1px; }
.mqc-k b { font-family: 'DIN Alternate', 'Bebas Neue', sans-serif; font-size: 18px; line-height: 1.1; font-weight: 600; color: #57e3c6; text-shadow: 0 0 10px rgba(87, 227, 198, 0.4); }
.mqc-k.alert b { color: #ff8a6c; text-shadow: 0 0 10px rgba(255, 138, 108, 0.4); }
.mqc-k i { font-style: normal; font-size: 9px; color: #6f8b98; }
.mqc-k em { display: block; font-size: 8.5px; font-style: normal; color: #647f8c; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mqc-list { display: flex; flex-direction: column; gap: 5px; flex: 1; min-height: 0; overflow: hidden; }
.mqc-row { display: flex; align-items: center; gap: 6px; padding: 4px 7px; border-radius: 5px; background: rgba(255, 190, 92, 0.07); border-left: 2px solid rgba(255, 190, 92, 0.7); min-width: 0; }
.mqc-row.high { background: rgba(255, 138, 108, 0.09); border-left-color: #ff8a6c; }
.mqc-tag { flex: none; align-self: center; font-size: 8.5px; padding: 1px 5px; border-radius: 3px; color: #ffbe5c; background: rgba(255, 190, 92, 0.16); }
.mqc-row.high .mqc-tag { color: #ff9f86; background: rgba(255, 138, 108, 0.18); }
.mqc-txt { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
.mqc-txt b { font-size: 9.5px; font-weight: 500; color: #cfe9e5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mqc-txt em { font-size: 8.5px; font-style: normal; color: #7f9aa4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mqc-empty { margin: 0; padding: 2px; font-size: 9.5px; color: #6f8b98; }
.mqc-note { margin: auto 0 0; padding-top: 4px; border-top: 1px dashed rgba(87, 227, 198, 0.14); font-size: 8.5px; line-height: 1.5; color: #5d7784; white-space: normal; }
</style>
