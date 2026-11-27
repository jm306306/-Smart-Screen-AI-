<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import * as echarts from 'echarts';
import type { DataSource } from '@/core/data-bridge';

const props = defineProps<{ title?: string; source?: DataSource | null }>();
const el = ref<HTMLDivElement>();
let chart: echarts.ECharts | null = null;

function data() {
  return (props.source?.data.value as { list?: unknown[] } | undefined)?.list ?? [];
}

function resize() { chart?.resize(); }

let ro: ResizeObserver | undefined;
onMounted(() => {
  chart = echarts.init(el.value!, 'ssai-dark');
  render();
  window.addEventListener('resize', resize);
  ro = new ResizeObserver(() => chart?.resize());
  if (el.value) ro.observe(el.value);
});
watch(() => props.source?.data.value, () => { render(); });
onBeforeUnmount(() => { window.removeEventListener('resize', resize); chart?.dispose(); chart = null; });

function render() {
  const list = data() as { name?: string; value?: number }[];
  chart?.setOption({
    backgroundColor: 'transparent',
    grid: { left: 24, right: 16, top: 24, bottom: 24, containLabel: true },
    tooltip: { trigger: 'axis', backgroundColor: 'rgba(9,30,55,.9)', textStyle: { color: '#dff0ff', fontSize: 11 }, borderColor: 'rgba(255,255,255,.15)' },
    xAxis: { type: 'category', data: list.map((i) => i.name ?? ''), axisLabel: { color: '#8fb6d9', fontSize: 10 } },
    yAxis: { type: 'value', axisLabel: { color: '#8fb6d9', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(255,255,255,.08)' } } },
    series: [{
      type: 'line', smooth: true, data: list.map((i) => i.value ?? 0),
      symbolSize: 4, lineStyle: { width: 2, color: '#39d6f6' },
      itemStyle: { color: '#39d6f6' },
      areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: 'rgba(57,214,246,.35)' }, { offset: 1, color: 'rgba(57,214,246,.02)' }]) },
    }],
  });
}
</script>

<template>
  <div class="panel">
    <div class="hd">{{ title ?? '故障趋势' }}</div>
    <div ref="el" class="chart" />
  </div>
</template>

<style scoped>
.panel { display: flex; flex-direction: column; height: 100%; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); padding: 4px 8px; flex: none; }
.chart { flex: 1; min-height: 0; }
</style>
