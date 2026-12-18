<script setup lang="ts">
/**
 * 智慧医疗 · 运营态势实时指标
 * 与患者端共用同一份事件计数（GET /api/medical/live）：
 * 患者挂号 / 问诊 / 报告解读一落地，这里 3 秒内自行更新，不需要大屏重载。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue';

interface Counter { label: string; value: string; unit?: string }
const counters = ref<Counter[]>([
  { label: '今日门诊', value: '—', unit: '人次' },
  { label: '在线问诊', value: '—', unit: '单' },
  { label: 'AI 报告解读', value: '—', unit: '份' },
]);
const updatedAt = ref('');
let timer: number | undefined;

async function load(): Promise<void> {
  try {
    const res = await fetch('/api/medical/live', { cache: 'no-store' });
    const body = (await res.json()) as { data?: { counters?: Counter[]; updatedAt?: string } };
    if (body?.data?.counters?.length) counters.value = body.data.counters.slice(0, 4);
    if (body?.data?.updatedAt) updatedAt.value = body.data.updatedAt;
  } catch {
    /* 演示环境允许失败，保留上一次值 */
  }
}

onMounted(() => {
  void load();
  timer = window.setInterval(load, 3000);
});
onBeforeUnmount(() => { if (timer) window.clearInterval(timer); });
</script>

<template>
  <div class="med-live">
    <div v-for="c in counters" :key="c.label" class="ml-item">
      <div class="ml-label">{{ c.label }}</div>
      <div class="ml-value">
        <span class="ml-num">{{ c.value }}</span>
        <span v-if="c.unit" class="ml-unit">{{ c.unit }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.med-live { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: 8px; width: 100%; height: 100%; padding: 2px; box-sizing: border-box; }
.ml-item { position: relative; display: flex; flex-direction: column; justify-content: center; padding: 8px 10px 8px; border-radius: 6px; background: radial-gradient(ellipse at 50% 120%, rgba(87, 227, 198, 0.2), rgba(8, 26, 40, 0.2) 70%); border: 1px solid rgba(87, 227, 198, 0.16); min-width: 0; }
.ml-label { font-size: 11px; color: #7fb7b2; letter-spacing: 0.4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ml-value { display: flex; align-items: baseline; gap: 4px; margin-top: 4px; min-width: 0; }
.ml-num { font-family: 'DIN Alternate', 'Bebas Neue', sans-serif; font-size: 26px; line-height: 1.15; font-weight: 600; color: #57e3c6; text-shadow: 0 0 12px rgba(87, 227, 198, 0.45); }
.ml-unit { font-size: 10px; color: #6f8b98; }
</style>
