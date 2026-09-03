<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue';
import * as echarts from 'echarts';

const props = defineProps<{ option: Record<string, unknown> }>();
const el = ref<HTMLDivElement>();
let chart: echarts.ECharts | undefined;

onMounted(() => {
  chart = echarts.init(el.value!);
  chart.setOption(props.option);
  window.addEventListener('resize', resize);
});

function resize() {
  chart?.resize();
}

watch(() => props.option, (o) => chart?.setOption(o), { deep: true });

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize);
  chart?.dispose();
});
</script>

<template>
  <div ref="el" style="width: 100%; height: 100%;"></div>
</template>
