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
    grid: { left: 20, right: 24, top: 20, bottom: 20, containLabel: true },
    xAxis: { type: 'value', axisLabel: { color: '#8fb6d9', fontSize: 10 }, splitLine: { lineStyle: { color: 'rgba(255,255,255,.08)' } } },
    yAxis: { type: 'category', data: list.map((i) => i.name ?? '').reverse(), axisLabel: { color: '#dff0ff', fontSize: 10 } },
    series: [{
      type: 'bar',
      data: list.map((i) => i.value ?? 0).reverse(),
      barWidth: 8,
      itemStyle: { color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: '#0e4d92' }, { offset: 1, color: '#39d6f6' }]), borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', color: '#7fb2dd', fontSize: 10 },
    }],
  });
}
</script>

<template>
  <div class="panel">
    <div class="hd">{{ title ?? '故障排名' }}</div>
    <div ref="el" class="chart" />
  </div>
</template>

<style scoped>
.panel { display: flex; flex-direction: column; height: 100%; }
.hd { font-size: 14px; font-weight: 600; color: var(--text-color, #e6f1ff); padding: 4px 8px; flex: none; }
.chart { flex: 1; min-height: 0; }
</style>
