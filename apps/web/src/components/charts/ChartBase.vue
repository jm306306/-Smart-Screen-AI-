<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts';
import type { DataSource } from '@/core/data-bridge';

/**
 * 通用图表：支持两种配置形态
 *  1) option（完整 ECharts option）——直接渲染
 *  2) chartType + data/source + 字段映射（AI 生成风格）——内部自动构造 option
 *     支持 chartType: bar | line | pie | ring | gauge
 *     字段映射: xField / yField(逗号多系列) / valueField / targetField
 */
interface ChartSeries {
  name?: string;
  data?: Array<number | { name: string; value: number }>;
  categories?: string[];
}
interface ChartOpts {
  option?: Record<string, unknown>;
  chartType?: string;
  /** 行业模板/历史页面通用写法：series 数组（饼图 data 元素为 {name,value}） */
  series?: ChartSeries[];
  categories?: string[];
  data?: unknown;
  source?: DataSource | null;
  title?: string;
  xField?: string;
  yField?: string;
  valueField?: string;
  targetField?: string;
  unit?: string;
  colors?: string[];
  showLegend?: boolean;
  centerText?: string;
  color?: string;
}
const props = withDefaults(defineProps<ChartOpts>(), {
  chartType: 'bar',
  showLegend: true,
});

const el = ref<HTMLDivElement>();
let chart: echarts.ECharts | undefined;

/** 归一化数据：兼容 data 数组 / {categories,series} / source.value 各种形态 */
function normalizeData(raw: unknown): { categories: string[]; series: Array<{ name: string; data: number[] }> } {
  // 解包常见接口包装：{code,data:{...}} / {data:[...]}
  let src = raw;
  if (src && typeof src === 'object' && !Array.isArray(src)) {
    const wrapped = (src as { data?: unknown }).data;
    if (wrapped && typeof wrapped === 'object') src = wrapped;
  }
  const v = (src as { list?: unknown })?.list ?? src;
  if (Array.isArray(v)) {
    const isPie = props.chartType === 'pie' || props.chartType === 'ring';
    if (isPie) {
      // pie：数组元素 {name,value}
      const items = v as Array<{ name: string; value: number }>;
      return { categories: [], series: [{ name: '', data: items.map((i) => i.value ?? 0) }] };
    }
    // 数组元素可能是 {xField,yField...} 或 {name,value}
    const cats = v.map((it: Record<string, unknown>) => String(it[props.xField ?? 'name'] ?? it.name ?? ''));
    const yFields = (props.yField ?? 'value').split(',').map((s) => s.trim());
    const series = yFields.map((f) => ({
      name: f,
      data: v.map((it: Record<string, unknown>) => Number(it[f] ?? 0)),
    }));
    return { categories: cats, series };
  }
  if (v && typeof v === 'object') {
    const o = v as { categories?: unknown[]; xAxis?: { data?: unknown[] }; series?: Array<{ name: string; data: number[] }>; value?: unknown };
    if (Array.isArray(o.series) && o.series.length) {
      return { categories: (o.categories ?? o.xAxis?.data) as string[] ?? [], series: o.series };
    }
    // gauge：直接 value
    const val = Number(o.value ?? 0);
    return { categories: [], series: [{ name: '', data: [val] }] };
  }
  return { categories: [], series: [] };
}

const activeData = computed(() => {
  if (props.option) return { useOption: true as const };
  const raw = props.source?.data.value ?? props.data;
  return { useOption: false as const, raw };
});

/** 没有显式 categories 时，按「近 N 小时」生成刻度，避免柱/折线图 x 轴空白 */
function timeAxis(len: number): string[] {
  const end = 18;
  const out: string[] = [];
  for (let i = len - 1; i >= 0; i -= 1) {
    const h = (end - i + 24) % 24;
    out.push(`${String(h).padStart(2, '0')}:00`);
  }
  return out;
}

/** 兼容页面通用的 series 形态（模板里 81 处都是这种） */
function optionFromSeries(users: ChartSeries[]): Record<string, unknown> {
  const colors = props.colors?.length ? props.colors : ['#3AD6F6', '#1B7BE6', '#2BD9B0', '#F7B731'];
  const textColor = '#cfe3ff';
  const axis = {
    axisLabel: { color: textColor, fontSize: 11 },
    axisLine: { lineStyle: { color: 'rgba(140,180,230,0.35)' } },
  };
  if (props.chartType === 'pie' || props.chartType === 'ring') {
    const items = (users[0]?.data ?? []) as Array<{ name?: string; value?: number } | number>;
    const pieData = items.map((it, i) =>
      typeof it === 'number'
        ? { name: `分类${i + 1}`, value: it }
        : { name: String(it.name ?? ''), value: Number(it.value ?? 0) },
    );
    return {
      color: colors,
      tooltip: { trigger: 'item' },
      legend: { show: props.showLegend, textStyle: { color: textColor, fontSize: 11 }, bottom: 0 },
      series: [{
        type: 'pie',
        radius: props.chartType === 'ring' ? ['36%', '54%'] : '44%',
        center: ['50%', '46%'],
        label: { color: textColor, fontSize: 11, formatter: '{b}\n{c}' },
        data: pieData,
      }],
    };
  }
  const cats = props.categories?.length ? props.categories : users[0]?.categories?.length ? users[0].categories : timeAxis(users[0]?.data?.length ?? 7);
  const showLegend = Boolean(props.showLegend && users.length > 1);
  return {
    color: colors,
    tooltip: { trigger: 'axis', confine: true },
    // 图例放顶部：底部留给 x 轴刻度，避免两者叠在一起
    legend: { show: showLegend, top: 0, textStyle: { color: textColor, fontSize: 11 } },
    grid: { left: 44, right: 18, top: showLegend ? 34 : 28, bottom: 26, containLabel: true },
    xAxis: { type: 'category', data: cats, ...axis },
    yAxis: { type: 'value', name: props.unit ?? '', ...axis },
    series: users.map((u) => ({
      name: u.name ?? '',
      type: props.chartType === 'line' ? 'line' : 'bar',
      smooth: props.chartType === 'line',
      barMaxWidth: 46,
      barMinWidth: 8,
      barCategoryGap: '28%',
      itemStyle: { borderRadius: props.chartType === 'line' ? 0 : [4, 4, 0, 0] },
      areaStyle: props.chartType === 'line' ? { opacity: 0.12 } : undefined,
      data: (u.data ?? []).map((d) => (typeof d === 'number' ? d : d.value)),
    })),
  };
}

function buildOption(): Record<string, unknown> {
  if (props.option) return props.option as Record<string, unknown>;
  if (props.series?.length && props.chartType !== 'gauge') return optionFromSeries(props.series);
  const raw = props.source?.data.value ?? props.data;
  const { categories, series } = normalizeData(raw);
  const colors = props.colors?.length ? props.colors : ['#3AD6F6', '#1B7BE6', '#2BD9B0', '#F7B731'];
  const textColor = '#cfe3ff';
  const axis = {
    axisLabel: { color: textColor, fontSize: 11 },
    axisLine: { lineStyle: { color: 'rgba(140,180,230,0.35)' } },
  };

  if (props.chartType === 'pie' || props.chartType === 'ring') {
    const pieData = Array.isArray(raw)
      ? raw.map((it: Record<string, unknown>) => ({ name: String(it.name ?? it[props.xField ?? 'name'] ?? ''), value: Number(it.value ?? it[props.valueField ?? 'value'] ?? 0) }))
      : [];
    return {
      color: colors,
      tooltip: { trigger: 'item' },
      legend: { show: props.showLegend, textStyle: { color: textColor, fontSize: 11 }, bottom: 0 },
      series: [{
        type: 'pie',
        radius: props.chartType === 'ring' ? ['36%', '54%'] : '44%',
        center: ['50%', '46%'],
        label: { color: textColor, fontSize: 11, formatter: '{b}\n{c}' },
        data: pieData,
      }],
    };
  }

  if (props.chartType === 'gauge') {
    const value = Number((raw as { value?: unknown } | undefined)?.value ?? 0);
    const max = Number((raw as { max?: unknown } | undefined)?.max ?? 100);
    return {
      series: [{
        type: 'gauge',
        min: 0,
        max,
        progress: { show: true, width: 14 },
        axisLine: { lineStyle: { width: 14, color: [[1, 'rgba(59,130,246,0.25)']] } },
        pointer: { itemStyle: { color: props.color ?? '#2BD9B0' } },
        axisTick: { show: false },
        splitLine: { length: 10, lineStyle: { color: 'rgba(140,180,230,0.4)' } },
        detail: {
          valueAnimation: true,
          formatter: `{value}${props.unit ?? ''}`,
          color: props.color ?? '#2BD9B0',
          fontSize: 18,
        },
        data: [{ value }],
        title: { show: Boolean(props.centerText), offsetCenter: [0, '70%'], color: textColor, fontSize: 12 },
      }],
    };
  }

  // bar / line
  const yFields = (props.yField ?? 'value').split(',').map((s) => s.trim());
  return {
    color: colors,
    tooltip: { trigger: 'axis', confine: true },
    legend: { show: props.showLegend && yFields.length > 1, textStyle: { color: textColor, fontSize: 11 }, bottom: 0 },
    grid: { left: 44, right: 18, top: 28, bottom: 30, containLabel: true },
    xAxis: { type: 'category', data: categories, ...axis },
    yAxis: { type: 'value', name: props.unit ?? '', ...axis },
    series: series.map((s, i) => ({
      name: s.name,
      type: props.chartType === 'line' ? 'line' : 'bar',
      smooth: props.chartType === 'line',
      barMaxWidth: 46,
      barMinWidth: 8,
      barCategoryGap: '28%',
      itemStyle: { borderRadius: props.chartType === 'line' ? 0 : [4, 4, 0, 0] },
      areaStyle: props.chartType === 'line' ? { opacity: 0.12 } : undefined,
      data: s.data,
    })),
  };
}

function render() {
  if (!chart) return;
  try {
    const opt = buildOption();
    if (!opt || (opt.series as unknown[] | undefined)?.length === 0) {
      chart.clear();
      return;
    }
    // 大屏常驻后台/内嵌窗口时 rAF 会被节流，动画停在首帧（柱高 0、饼半径 0），
    // 所以图表统一关闭首帧动画，直接绘制终态。
    chart.setOption({ ...opt, animation: false }, true);
  } catch (e) {
    console.warn('[ChartBase] render error', e);
    chart.clear();
  }
}

let ro: ResizeObserver | undefined;
onMounted(() => {
  if (!el.value) return;
  chart = echarts.init(el.value, 'ssai-dark');
  render();
  window.addEventListener('resize', resize);
  // 容器尺寸变化（拖拽/自由布局改宽高）自动重绘，解决模块变宽图表不变问题
  ro = new ResizeObserver(() => chart?.resize());
  ro.observe(el.value);
});

function resize() {
  chart?.resize();
}

watch(() => [props.option, props.chartType, props.series, props.categories, props.source?.data.value, props.data, props.xField, props.yField], render, { deep: true });

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize);
  ro?.disconnect();
  chart?.dispose();
});
</script>

<template>
  <div class="free-chart-box">
    <div ref="el" class="free-chart-inner"></div>
  </div>
</template>

<style scoped>
/* 图表与面板边框留白：上下左右保持呼吸，避免图表贴边 */
.free-chart-box {
  width: 100%;
  height: 100%;
  padding: 8px 12px 12px;
  box-sizing: border-box;
}
.free-chart-inner {
  width: 100%;
  height: 100%;
}
</style>
