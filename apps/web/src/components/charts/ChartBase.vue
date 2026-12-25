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
  /**
   * 数据取值策略：
   *  - auto（默认）：option > 内联 series > 绑定数据源。保持历史页面外观不变
   *  - source-first：绑定数据源有数据时以接口为准（后台"改绑定"后自动写这个值）
   *  - inline-first：显式锁定内联数据，接口只做兜底
   */
  dataPolicy?: 'auto' | 'source-first' | 'inline-first';
  /** 取值路径（点号）：接口字段不标准时显式指定，如 “trend”、“data.series” */
  dataPath?: string;
  title?: string;
  xField?: string;
  yField?: string;
  valueField?: string;
  targetField?: string;
  unit?: string;
  /** 双轴图右轴单位：左轴（折线）用 unit，右轴（柱）用 unit2，两轴数量级差 50 倍时没有轴标就是误读 */
  unit2?: string;
  colors?: string[];
  /** 数值轴最小值：趋势波动小（如供气量 268—286）时避免曲线贴顶变成直线 */
  axisMin?: number;
  /** 数值轴最大值：与 axisMin 配对使用，固定量程便于跨页对比同一指标 */
  axisMax?: number;
  /** 饼/环图：数值小于该阈值的扇区不显示引线标签（小扇区标签易挤成一团，可看图例） */
  labelMin?: number;
  showLegend?: boolean;
  centerText?: string;
  color?: string;
}
function pieLabelFmt(p: { name?: string; value?: number }): string {
  const v = Number(p.value ?? 0);
  if (props.labelMin != null && v < props.labelMin) return '';
  return `${p.name ?? ''}\n${v}`;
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

function pickPath(root: unknown, path?: string): unknown {
  if (!path) return undefined;
  return path.split('.').reduce<unknown>((acc, k) => {
    if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[k.trim()];
    return undefined;
  }, root);
}

/** 接口常把数据包在 {code,data:{...}} 里：路径先在 data 上试，再回到根上试 */
function pickFromPayload(payload: unknown, path?: string): unknown {
  if (!path) return undefined;
  const wrapped =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>).data
      : undefined;
  const hit =
    wrapped && typeof wrapped === 'object' ? pickPath(wrapped, path) : undefined;
  return hit !== undefined ? hit : pickPath(payload, path);
}

const sourceSeries = computed(() => {
  const raw = props.source?.data?.value;
  if (raw == null) return null;
  const picked = pickFromPayload(raw, props.dataPath);
  if (picked != null) {
    const n0 = normalizeData(picked);
    if (n0.series.some((it) => it.data.length)) return n0;
  }
  const n = normalizeData(raw);
  return n.series.some((it) => it.data.length) ? n : null;
});
const preferSource = computed(
  () => props.dataPolicy === 'source-first' && props.chartType !== 'gauge' && !!sourceSeries.value,
);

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

/** #rgb/#rrggbb → rgba，用于生成系列渐变（顶部实色、底部透色） */
function hexA(hex: string, a: number): string {
  const h = String(hex).replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return `rgba(79,212,255,${a})`;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** 系列样式：折线带发光+渐变面积，柱状用竖向渐变（参考真实工业大屏的图表观感） */
function seriesStyle(type: 'line' | 'bar', c: string): Record<string, unknown> {
  if (type === 'line') {
    return {
      smooth: true,
      symbol: 'circle',
      symbolSize: 4,
      lineStyle: { width: 2, color: c, shadowBlur: 10, shadowColor: hexA(c, 0.45) },
      itemStyle: { color: c },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [{ offset: 0, color: hexA(c, 0.32) }, { offset: 1, color: hexA(c, 0.02) }],
        },
      },
    };
  }
  return {
    barMaxWidth: 30,
    barMinWidth: 6,
    barCategoryGap: '38%',
    itemStyle: {
      borderRadius: [3, 3, 0, 0],
      color: {
        type: 'linear',
        x: 0, y: 0, x2: 0, y2: 1,
        colorStops: [{ offset: 0, color: c }, { offset: 1, color: hexA(c, 0.16) }],
      },
    },
  };
}

/** 状态词的语义色：状态类数据（运行/待机/检修/故障）必须用语义色，不能占用系列色板 */
function stateColorOf(name: string): string | undefined {
  if (/(运行|正常|在线|已恢复|已处理|完成|投产|已办结)/.test(name)) return '#2EE5A0';
  if (/(待机|离线|停用|已确认|忽略|闲置|未启用)/.test(name)) return '#8FA6BE';
  if (/(检修|维护|预警|待派|超时|逾期|偏高|待验收)/.test(name)) return '#FFB020';
  if (/(故障|停机|告警|异常|泄漏|停运|严重|越界|断链)/.test(name)) return '#FF5A6E';
  return undefined;
}

/** 兼容页面通用的 series 形态（模板里 81 处都是这种）
 *  catsOverride：接口返回的 categories 优先于模板内联 categories。
 *  否则接口换了时间维度（如近 7 日从 12-12~12-18 变成 12-17~12-23），
 *  数字是新的、轴标签还是旧的 —— 这是最难被发现的数据错位。
 */
/** 轴量程只允许“收窄”，不允许把数据裁掉：
 *  axisMin 高于本组最小值、或 axisMax 低于最大值时一律忽略，回退自动量程。
 *  否则后台填错一个数（如把 8,642 的门诊分时轴写成 min=2000），整块图会变成空白，
 *  而且页面不报错——这类静默失效必须在组件层兜住。
 */
function axisRange(vals: number[]): { min?: number; max?: number } {
  const clean = vals.filter((v) => Number.isFinite(v));
  if (!clean.length) return {};
  const lo = Math.min(...clean);
  const hi = Math.max(...clean);
  const out: { min?: number; max?: number } = {};
  if (props.axisMin != null && Number.isFinite(props.axisMin) && props.axisMin <= lo) out.min = props.axisMin;
  if (props.axisMax != null && Number.isFinite(props.axisMax) && props.axisMax >= hi) out.max = props.axisMax;
  return out;
}

function optionFromSeries(users: ChartSeries[], catsOverride?: string[]): Record<string, unknown> {
  // 环形图例竖排在右侧要占 ~90px；格子窄于 420px 时图例会被裁掉、还挤扁饼体，
  // 这种格子直接不出图例，靠扇区外侧标签（带数值）说明，信息不丢
  const colors = props.colors?.length ? props.colors : ['#3AD6F6', '#1B7BE6', '#2BD9B0', '#F7B731'];
  const textColor = '#cfe3ff';
  const axis = {
    axisLabel: { color: 'rgba(180, 210, 240, 0.78)', fontSize: 11 },
    axisLine: { lineStyle: { color: 'rgba(96, 158, 226, 0.26)' } },
    axisTick: { show: false },
    splitLine: { show: true, lineStyle: { color: 'rgba(96, 158, 226, 0.09)', type: 'dashed' } },
  };
  // 具名对象序列（[{name:'反复修订', value:1}]）没有 categories，
  // 必须用 name 当类目轴，否则横向条形会退化成一个空轴 + 一根本地坐标数字。
  const namedCats = (() => {
    const d = users[0]?.data ?? [];
    if (!d.length) return [] as string[];
    return d.every((it) => it && typeof it === 'object' && 'name' in it)
      ? d.map((it) => String((it as { name?: unknown }).name ?? ''))
      : ([] as string[]);
  })();
  const cats = catsOverride?.length
    ? catsOverride
    : props.categories?.length
      ? props.categories
      : users[0]?.categories?.length
        ? users[0].categories
        : namedCats.length
          ? namedCats
          : timeAxis(users[0]?.data?.length ?? 7);
  const nums = (u: ChartSeries) => (u.data ?? []).map((d) => (typeof d === 'number' ? d : d.value));
  const vals = users.flatMap(nums);
  const peak = Math.max(1, ...vals);
  const yMin = axisRange(vals);

  // C4 堆叠柱（总量构成横向堆叠，看结构不看单值）
  if (props.chartType === 'stack') {
    return {
      color: colors,
      tooltip: { trigger: 'axis', confine: true },
      legend: { show: users.length > 1, top: 0, textStyle: { color: textColor, fontSize: 11 }, itemWidth: 8, itemHeight: 8, icon: 'circle' },
      grid: { left: 44, right: 18, top: users.length > 1 ? 34 : 24, bottom: 24, containLabel: true },
      xAxis: { type: 'category', data: cats, ...axis, splitLine: { show: false } },
      yAxis: { type: 'value', name: props.unit ?? '', ...axis, ...yMin },
      series: users.map((u, i) => ({
        name: u.name ?? '', type: 'bar', stack: 'total',
        ...seriesStyle('bar', colors[i % colors.length]),
        barMaxWidth: 26,
        data: nums(u),
      })),
    };
  }

  // C5 横向条形（长标签 + 排序对比）
  if (props.chartType === 'hbar') {
    return {
      color: colors,
      tooltip: { trigger: 'axis', confine: true, axisPointer: { type: 'shadow' } },
      legend: { show: false },
      grid: { left: 8, right: density().compact ? 18 : 30, top: 12, bottom: 8, containLabel: true },
      xAxis: { type: 'value', ...axis },
      yAxis: { type: 'category', data: cats, inverse: true, ...axis, splitLine: { show: false },
        axisLabel: { color: 'rgba(180, 210, 240, 0.78)', fontSize: 11 } },
      series: users.map((u, i) => ({
        name: u.name ?? '', type: 'bar',
        ...seriesStyle('bar', colors[i % colors.length]),
        barMaxWidth: 12,
        data: nums(u),
      })),
    };
  }

  // C8 雷达（多维评分/健康度）
  if (props.chartType === 'radar') {
    return {
      color: colors,
      tooltip: { trigger: 'item' },
      legend: { show: users.length > 1, bottom: 0, textStyle: { color: textColor, fontSize: 11 }, itemWidth: 8, itemHeight: 8, icon: 'circle' },
      radar: {
        indicator: cats.map((c) => ({ name: c, max: Math.round(peak * 1.15) || 100 })),
        radius: '60%', center: ['50%', users.length > 1 ? '46%' : '52%'], splitNumber: 4,
        axisName: { color: 'rgba(180, 210, 240, 0.82)', fontSize: 10.5 },
        splitLine: { lineStyle: { color: 'rgba(96, 158, 226, 0.18)' } },
        splitArea: { areaStyle: { color: ['rgba(20, 50, 95, 0.26)', 'rgba(14, 36, 68, 0.16)'] } },
        axisLine: { lineStyle: { color: 'rgba(96, 158, 226, 0.2)' } },
      },
      series: [{
        type: 'radar', symbolSize: 4,
        data: users.map((u, i) => ({
          name: u.name ?? '', value: nums(u),
          lineStyle: { width: 1.6, color: colors[i % colors.length] },
          itemStyle: { color: colors[i % colors.length] },
          areaStyle: { color: hexA(colors[i % colors.length], 0.16) },
        })),
      }],
    };
  }

  // C9 双轴柱线（趋势对量级，左线右柱）
  if (props.chartType === 'dual') {
    return {
      color: colors,
      tooltip: { trigger: 'axis', confine: true },
      legend: { show: true, top: 0, textStyle: { color: textColor, fontSize: 11 }, itemWidth: 8, itemHeight: 8, icon: 'circle' },
      grid: { left: 44, right: 44, top: 34, bottom: 24, containLabel: true },
      xAxis: { type: 'category', data: cats, ...axis, splitLine: { show: false } },
      yAxis: [
        { type: 'value', name: props.unit ?? '', ...axis },
        { type: 'value', name: props.unit2 ?? '', ...axis, splitLine: { show: false } },
      ],
      series: users.map((u, i) => ({
        name: u.name ?? '',
        type: i === 0 ? 'line' : 'bar',
        yAxisIndex: i === 0 ? 0 : 1,
        ...seriesStyle(i === 0 ? 'line' : 'bar', colors[i % colors.length]),
        data: nums(u),
      })),
    };
  }

  if (props.chartType === 'pie' || props.chartType === 'ring') {
    const items = (users[0]?.data ?? []) as Array<{ name?: string; value?: number } | number>;
    const pieData = items.map((it, i) =>
      typeof it === 'number'
        ? { name: `分类${i + 1}`, value: it }
        : { name: String(it.name ?? ''), value: Number(it.value ?? 0) },
    ).map((d) => (props.labelMin != null && d.value < props.labelMin
      // 小扇区连标签带引线一起隐藏，否则会留下两条指向空白的引线
      ? { ...d, label: { show: false }, labelLine: { show: false } }
      : d));
    const total = pieData.reduce((a, b) => a + b.value, 0);
    // 总数带千分位：42860 这种裸数字在大屏上要读两遍
    const totalText = Number.isInteger(total)
      ? total.toLocaleString('en-US')
      : total.toFixed(1);
    return {
      color: colors,
      tooltip: { trigger: 'item' },
      // 环形中心：有语义标题时显示标题，否则显示格式化后的总数，避免浮点尾数外露
      ...(props.chartType === 'ring'
        ? {
            title: {
              text: props.centerText ? String(props.centerText) : totalText,
              subtext: props.centerText ? '分类占比' : '总数',
              left: props.showLegend ? '38%' : '50%',
              // 总数模式是「数字 + 总数」两行，正中对齐会把副标题压到内环上，整体上移一点
              top: props.centerText ? '50%' : '44%',
              textAlign: 'center',
              textVerticalAlign: 'middle',
              textStyle: { color: '#e8f3ff', fontSize: props.centerText ? 15 : 18, fontFamily: 'DIN Alternate, monospace', fontWeight: 700, lineHeight: 22 },
              subtextStyle: { color: 'rgba(180, 210, 240, 0.62)', fontSize: 10.5, lineHeight: 16 },
            },
          }
        : {}),
      // 图例竖排在右侧、饼体左移：比底部横排图例更接近工业大屏的比例观感
      legend: {
        show: props.showLegend,
        orient: 'vertical',
        right: 4,
        top: 'middle',
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 8,
        icon: 'circle',
        textStyle: { color: textColor, fontSize: 11 },
      },
      series: [{
        type: 'pie',
        radius: props.chartType === 'ring' ? ['32%', '46%'] : '42%',
        center: props.showLegend ? ['38%', '50%'] : ['50%', '50%'],
        itemStyle: { borderColor: 'rgba(6, 18, 38, 0.9)', borderWidth: 2 },
        label: { color: textColor, fontSize: 11, formatter: pieLabelFmt },
        labelLine: { length: 6, length2: 8, smooth: true },
        // 小扇区标签之前会被 hideOverlap 直接吞掉（4 类里常见只显示 3 个，像 bug）；
        // 改为上下错位排布，宁可靠近也不丢标签
        labelLayout: { moveOverlap: 'shiftY' },
        // 全部命中状态词 → 整组改用语义色（运行绿/待机灰/检修橙/故障红），不与系列色板混用
        color: pieData.every((d) => stateColorOf(d.name)) ? pieData.map((d) => stateColorOf(d.name) as string) : colors,
        data: pieData.every((d) => stateColorOf(d.name))
          ? pieData.map((d) => ({ ...d, itemStyle: { color: stateColorOf(d.name) } }))
          : pieData,
      }],
    };
  }
  const showLegend = Boolean(props.showLegend && users.length > 1);
  const isArea = props.chartType === 'area';
  const type: 'line' | 'bar' = props.chartType === 'line' || isArea ? 'line' : 'bar';
  return {
    color: colors,
    tooltip: { trigger: 'axis', confine: true },
    // 图例放顶部：底部留给 x 轴刻度，避免两者叠在一起
    legend: { show: showLegend, top: 0, textStyle: { color: textColor, fontSize: 11 } },
    grid: { left: 44, right: 18, top: showLegend ? 34 : 28, bottom: 26, containLabel: true },
    xAxis: { type: 'category', data: cats, ...axis, splitLine: { show: false } },
    yAxis: { type: 'value', name: props.unit ?? '', ...axis, ...yMin },
    series: users.map((u, i) => ({
      name: u.name ?? '',
      type,
      ...seriesStyle(type, colors[i % colors.length]),
      ...(isArea ? { areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
        colorStops: [{ offset: 0, color: hexA(colors[i % colors.length], 0.42) },
                     { offset: 1, color: hexA(colors[i % colors.length], 0.04) }] } } } : {}),
      data: (u.data ?? []).map((d) => (typeof d === 'number' ? d : d.value)),
    })),
  };
}

function buildOption(): Record<string, unknown> {
  // source-first：人工在后台改过绑定，就以接口为准；否则维持 option > series > source 的历史优先级
  if (!preferSource.value) {
    if (props.option) return props.option as Record<string, unknown>;
    if (props.series?.length && props.chartType !== 'gauge') return optionFromSeries(props.series);
  }
  // 一页一个接口（{m1..m8}）时，必须先用 dataPath 取出本区那一段再归一化。
  // 这里以前直接 normalize 整包，结果 bar/line/dual 拿到的是 8 个对象、series 恒空：
  // 图只剩坐标轴，饼图退回"分类1"，而卡片/表格因为各自单独实现 dataPath 又是好的，
  // 看上去像"只有图表坏了"。取不到再回落整包，保持旧行为。
  const rawAll = preferSource.value ? props.source?.data.value : (props.source?.data.value ?? props.data);
  const picked = pickFromPayload(rawAll, props.dataPath);
  const raw = picked ?? rawAll;
  const { categories, series } = normalizeData(raw);
  const colors = props.colors?.length ? props.colors : ['#3AD6F6', '#1B7BE6', '#2BD9B0', '#F7B731'];
  const textColor = '#cfe3ff';
  const axis = {
    axisLabel: { color: 'rgba(180, 210, 240, 0.78)', fontSize: 11 },
    axisLine: { lineStyle: { color: 'rgba(96, 158, 226, 0.26)' } },
    axisTick: { show: false },
    splitLine: { show: true, lineStyle: { color: 'rgba(96, 158, 226, 0.09)', type: 'dashed' } },
  };

  if (props.chartType === 'pie' || props.chartType === 'ring') {
    // source-first + 环形：接口常把扇区放在 { series:[{ data:[{name,value}] }] } 里，
    // 只认裸数组会让环图变成空环（中心显示 0），这里统一从 normalizeData 后的首条序列取
    const pieSrc: unknown[] = Array.isArray(raw) ? raw : ((series[0]?.data ?? []) as unknown[]);
    const pieData = pieSrc
      .map((it: unknown, i: number) =>
        typeof it === 'number'
          ? { name: String(categories[i] ?? `分类${i + 1}`), value: it }
          : {
              name: String((it as Record<string, unknown>).name ?? categories[i] ?? `分类${i + 1}`),
              value: Number((it as Record<string, unknown>).value ?? 0),
            },
      )
      .map((d: { name: string; value: number }) => (props.labelMin != null && d.value < props.labelMin
        ? { ...d, label: { show: false }, labelLine: { show: false } }
        : d));
    const total = pieData.reduce((a, b) => a + b.value, 0);
    // 总数带千分位：42860 这种裸数字在大屏上要读两遍
    const totalText = Number.isInteger(total)
      ? total.toLocaleString('en-US')
      : total.toFixed(1);
    return {
      color: colors,
      tooltip: { trigger: 'item' },
      // 环形中心：有语义标题时显示标题，否则显示格式化后的总数，避免浮点尾数外露
      ...(props.chartType === 'ring'
        ? {
            title: {
              text: props.centerText ? String(props.centerText) : totalText,
              subtext: props.centerText ? '分类占比' : '总数',
              left: props.showLegend ? '38%' : '50%',
              // 总数模式是「数字 + 总数」两行，正中对齐会把副标题压到内环上，整体上移一点
              top: props.centerText ? '50%' : '44%',
              textAlign: 'center',
              textVerticalAlign: 'middle',
              textStyle: { color: '#e8f3ff', fontSize: props.centerText ? 15 : 18, fontFamily: 'DIN Alternate, monospace', fontWeight: 700, lineHeight: 22 },
              subtextStyle: { color: 'rgba(180, 210, 240, 0.62)', fontSize: 10.5, lineHeight: 16 },
            },
          }
        : {}),
      // 图例竖排在右侧、饼体左移：比底部横排图例更接近工业大屏的比例观感
      legend: {
        show: props.showLegend,
        orient: 'vertical',
        right: 4,
        top: 'middle',
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 8,
        icon: 'circle',
        textStyle: { color: textColor, fontSize: 11 },
      },
      series: [{
        type: 'pie',
        radius: props.chartType === 'ring' ? ['32%', '46%'] : '42%',
        center: props.showLegend ? ['38%', '50%'] : ['50%', '50%'],
        itemStyle: { borderColor: 'rgba(6, 18, 38, 0.9)', borderWidth: 2 },
        label: { color: textColor, fontSize: 11, formatter: pieLabelFmt },
        // 全部命中状态词 → 整组改用语义色（运行绿/待机灰/检修橙/故障红），不与系列色板混用
        color: pieData.every((d) => stateColorOf(d.name)) ? pieData.map((d) => stateColorOf(d.name) as string) : colors,
        data: pieData.every((d) => stateColorOf(d.name))
          ? pieData.map((d) => ({ ...d, itemStyle: { color: stateColorOf(d.name) } }))
          : pieData,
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

  // 多序列扩展：堆叠/横向/雷达/双轴统一走 series 分支，避免两套 option 逻辑分叉
  if (['stack', 'hbar', 'radar', 'dual'].includes(props.chartType ?? '')) {
    // 第三个坑：接口换了时间维度时，双轴/堆叠/横条/雷达也必须吃到接口的 categories，
    // 否则数值是新的、x 轴还印着模板旧日期（12-12~12-18），是最隐蔽的数据错位。
    return optionFromSeries(
      series.map((it) => ({ name: it.name, data: it.data, categories })),
      categories,
    );
  }

  // bar / line
  const yFields = (props.yField ?? 'value').split(',').map((s) => s.trim());
  const isArea2 = props.chartType === 'area';
  const type: 'line' | 'bar' = props.chartType === 'line' || isArea2 ? 'line' : 'bar';
  const dn = density();
  const showLegend2 = props.showLegend !== false && (yFields.length > 1 || series.length > 1);
  // 类目一多（部门/岗位这类 10~12 项）、或类目名偏长（培训项目名 5 字以上），
  // hideOverlap 会把标签吃掉一半、只留 3~4 个，看的人根本对不上是哪根柱子：
  // 超过 7 类、或 4 类以上且名字较长时，整体斜排 30° 全量显示，牺牲一点高度换可读性
  // 时间序列（近 30 天/90 天）另走一条路：类目是日期、可能有 30 个，
  // 全量斜排 30 个日期会糊成一片黑边，改为按"每隔几个取一个"抽稀，标签保持水平
  const denseDates = categories.length > 16 && categories.every((c) => /^\d{1,2}[-/]\d{1,2}$/.test(String(c ?? '')));
  const manyCats =
    !denseDates && (categories.length > 7 || (categories.length > 3 && categories.some((c) => String(c ?? '').length >= 5)));
  return {
    color: colors,
    tooltip: { trigger: 'axis', confine: true },
    legend: { show: showLegend2, textStyle: { color: textColor, fontSize: 11 }, bottom: 0 },
    grid: { ...dn.grid, bottom: showLegend2 ? dn.grid.bottom + 6 : dn.grid.bottom },
    xAxis: {
      type: 'category',
      data: categories,
      ...axis,
      splitLine: { show: false },
      axisLabel: denseDates
        ? {
            ...(axis.axisLabel as Record<string, unknown>),
            fontSize: Math.max(9, dn.fontSize - 1),
            rotate: 0,
            interval: Math.max(0, Math.ceil(categories.length / 6) - 1),
            hideOverlap: false,
          }
        : manyCats
          ? { ...(axis.axisLabel as Record<string, unknown>), fontSize: Math.max(9, dn.fontSize - 1), rotate: 30, interval: 0, hideOverlap: false }
          : { ...(axis.axisLabel as Record<string, unknown>), fontSize: dn.fontSize, hideOverlap: true },
    },
    // 单序列但数值量大（近 7 日门诊 8200~8642）时，从 0 起算就是一条直线，
    // 后台可传 axisMin 收窄量程；不传则保持 0 基线，不做偷偷截断
    yAxis: {
      type: 'value',
      name: props.unit ?? '',
      ...axis,
      splitNumber: dn.splitNumber,
      axisLabel: { ...(axis.axisLabel as Record<string, unknown>), fontSize: dn.fontSize },
      ...axisRange(series.flatMap((s) => s.data.map((v) => Number(v)))),
    },
    series: series.map((s, i) => ({
      name: s.name,
      type,
      ...seriesStyle(type, colors[i % colors.length]),
      ...(isArea2 ? { areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
        colorStops: [{ offset: 0, color: hexA(colors[i % colors.length], 0.42) },
                     { offset: 1, color: hexA(colors[i % colors.length], 0.04) }] } } } : {}),
      data: s.data,
    })),
  };
}

let boxW = 0;
let boxH = 0;

/** 小格子密度：nav5 / 台账类页面常把趋势图塞进 150px 高的格子，
 *  默认 5 段刻度 + 30px 轴留白会直接把柱体挤出面板（底部被裁）。
 *  这里只对“矮格子”收紧刻度与留白，正常格子沿用原参数，避免回归其它行业首页。
 */
function density() {
  const h = boxH;
  const compact = h > 0 && h < 150;
  return {
    compact,
    splitNumber: compact ? 2 : h > 0 && h < 210 ? 4 : 5,
    fontSize: compact ? 9 : 11,
    grid: {
      left: compact ? 34 : 44,
      right: compact ? 10 : 18,
      top: compact ? 14 : 28,
      bottom: compact ? 16 : 30,
      containLabel: true,
    },
  };
}

function render() {
  if (!chart) return;
  try {
    // 大屏整块画布可能被 transform 缩放：图例阈值要按**视觉宽度**判断，否则 300px 的格子会被当成 500px
    boxW = Math.round(el.value?.getBoundingClientRect().width || el.value?.clientWidth || 0);
    boxH = Math.round(el.value?.getBoundingClientRect().height || el.value?.clientHeight || 0);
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
let roRaf = 0;
let settleTimer: ReturnType<typeof setTimeout> | undefined;
onMounted(() => {
  if (!el.value) return;
  chart = echarts.init(el.value, 'ssai-dark');
  render();
  window.addEventListener('resize', resize);
  // 容器尺寸变化（拖拽/自由布局改宽高）自动重绘，解决模块变宽图表不变问题
  ro = new ResizeObserver(() => {
    chart?.resize();
    // 首次 render 常常发生在格子还没布局完（center 铺底区尤其明显）：
    // 画布尺寸后来对了，但 grid/类目轴仍按旧尺寸算，柱子会溢出面板、横条铺满整屏。
    // 因此尺寸只要有 2px 以上变化就合并到下一帧重算 option（阈值 20px 会漏掉 300→600 这种中间态）。
    if (roRaf) return;
    roRaf = requestAnimationFrame(() => {
      roRaf = 0;
      const rect = el.value?.getBoundingClientRect();
      const w = Math.round(rect?.width || 0);
      const h = Math.round(rect?.height || 0);
      if (Math.abs(w - boxW) > 2 || Math.abs(h - boxH) > 2) render();
    });
  });
  ro.observe(el.value);
  // 布局落定后再无条件重绘一次：center 区/自由布局首帧拿到的尺寸不可信
  settleTimer = setTimeout(() => render(), 180);
});

function resize() {
  chart?.resize();
}

watch(() => [props.option, props.chartType, props.series, props.categories, props.source?.data.value, props.data, props.dataPolicy, props.xField, props.yField], render, { deep: true });

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize);
  if (roRaf) cancelAnimationFrame(roRaf);
  if (settleTimer) clearTimeout(settleTimer);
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
