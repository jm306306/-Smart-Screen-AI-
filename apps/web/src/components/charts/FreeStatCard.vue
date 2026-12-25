<script setup lang="ts">
/**
 * 自由设计 - 指标卡组（AI 自由设计模式）
 * 不依赖业务组件，由 options 全量驱动：
 *   cards: [{ label, value, unit?, icon?, trend?, color?, decor? }]
 *   columns: 每行列数（默认 3），gap 间距
 *   layout: 'row'（默认，横向 N 列）/ 'hero'（单值主卡：首项放大，其余降为右侧小行）
 *
 * layout=hero 是"大数字 + 光晕/刻度弧"的落点：参考线上真实大屏那种
 * 「96 / 万方」「100 分」式主卡，只有这个尺寸才撑得住 HudDecor 的装饰。
 */
import { computed } from 'vue';
import type { DataSource } from '@/core/data-bridge';
import HudDecor from './HudDecor.vue';
import HudIcon from './HudIcon.vue';

interface StatCardItem {
  label: string;
  value: string | number;
  unit?: string;
  icon?: string;
  trend?: string;
  color?: string;
  /** 单卡装饰：glow 光晕底座 / arc 刻度弧 / grid 刻线 / none */
  decor?: 'glow' | 'arc' | 'grid' | 'none';
  /** 主卡迷你趋势线：真实序列（同列趋势图尾部），没有就不画，不做随机生成 */
  spark?: number[];
  /**
   * 数据新鲜度（设备点位接口自带）：normal 实时 / alarm 越限 / stale 过期 / missing 无数据。
   * 只有带这个字段的卡片才画状态点，历史接口数据的行为完全不变。
   */
  status?: string;
}
interface Opts {
  cards?: StatCardItem[];
  /** 兼容别名：AI 可能生成 items 而非 cards */
  items?: StatCardItem[];
  columns?: number;
  gap?: number;
  accent?: string;
  /** 布局：row 横排指标条 / hero 单值主卡 */
  layout?: 'row' | 'hero';
  /** 接口绑定数据源：返回 { items|cards|list } 自动归一化 */
  source?: DataSource | null;
  /**
   * 数据取值策略：auto（默认，内联优先）/ source-first（接口优先）/ inline-first（锁死内联）。
   * 后台改绑定时服务端会写入 source-first，避免"绑了接口卡片却不动"。
   */
  dataPolicy?: 'auto' | 'source-first' | 'inline-first';
  /** 取值路径（点号）：接口字段不标准时显式指定，如 “counters”、“data.stats” */
  dataPath?: string;
  /**
   * 装饰策略：auto（默认）按数值语义选形态——百分比/评分用刻度弧，绝对量用光晕底座；
   * none 关闭（密集数据区用）。
   */
  decor?: 'auto' | 'glow' | 'arc' | 'grid' | 'none';
}
const props = withDefaults(defineProps<Opts>(), {
  cards: () => [],
  items: () => [],
  columns: 3,
  gap: 10,
  source: null,
  layout: 'row',
  decor: 'auto',
});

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

const sourceItems = computed<StatCardItem[]>(() => {
  const src = props.source?.data?.value;
  const picked = pickFromPayload(src, props.dataPath);
  if (Array.isArray(picked)) return picked as StatCardItem[];
  if (picked && typeof picked === 'object') {
    const p1 = picked as Record<string, unknown>;
    const c1 = p1.items ?? p1.cards ?? p1.list ?? p1.stats ?? p1.kpis ?? p1.counters;
    if (Array.isArray(c1)) return c1 as StatCardItem[];
  }
  // 解包常见接口包装：{code,data:{...}} / {data:[...]}
  let o = src;
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const wrapped = (o as Record<string, unknown>).data;
    if (wrapped && typeof wrapped === 'object') o = wrapped;
  }
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const obj = o as Record<string, unknown>;
    const cand = obj.items ?? obj.cards ?? obj.list ?? obj.stats ?? obj.kpis ?? obj.counters ?? obj.data;
    if (Array.isArray(cand)) return cand as StatCardItem[];
  }
  return [];
});

/**
 * 数据归一化：默认内联 cards/items 优先；
 * dataPolicy=source-first（后台改过绑定）时交换优先级，接口没返回才回退内联。
 */
const statItems = computed<StatCardItem[]>(() => {
  const inline = props.cards.length ? props.cards : props.items;
  if (props.dataPolicy === 'source-first') {
    if (sourceItems.value.length) return sourceItems.value;
    return inline;
  }
  if (inline.length) return inline;
  return sourceItems.value;
});

const gridStyle = computed(() => ({
  display: 'grid',
  gridTemplateColumns: `repeat(${Math.max(1, props.columns)}, minmax(0, 1fr))`,
  gap: `${props.gap}px`,
}));

const accent = computed(() => props.accent ?? 'var(--accent, #39d6f6)');

/** 主卡：首项为主指标，其余为右侧副指标 */
const heroMain = computed<StatCardItem | undefined>(() => statItems.value[0]);
const heroSide = computed<StatCardItem[]>(() => statItems.value.slice(1));

/** 主卡装饰：数值含百分比/达成语义给刻度弧，否则给光晕底座 */
const heroDecor = computed<'arc' | 'glow'>(() => {
  if (heroMain.value?.decor && heroMain.value.decor !== 'none') return heroMain.value.decor as 'arc' | 'glow';
  const text = `${heroMain.value?.value ?? ''}${heroMain.value?.unit ?? ''}`;
  return /%|率|分$|达成|完成|可用|质量|指数|评分/.test(text) ? 'arc' : 'glow';
});

/** 主卡进度：仅当主指标是百分比时给出 0~1，让刻度弧按真实比例填充 */
const heroProgress = computed<number | null>(() => {
  const v = `${heroMain.value?.value ?? ''}`;
  const u = `${heroMain.value?.unit ?? ''}`;
  if (!/%|％/.test(v + u)) return null;
  const n = Number.parseFloat(v.replace(/[^\d.\-]/g, ''));
  if (Number.isNaN(n)) return null;
  return Math.max(0, Math.min(1, n / 100));
});

/** 迷你趋势线路径：按序列极值归一到 24px 高、宽度自适应，末尾带光点 */
const heroSpark = computed(() => {
  const arr = (heroMain.value?.spark ?? []).filter((n) => typeof n === 'number' && !Number.isNaN(n));
  if (arr.length < 2) return null;
  const w = 100;
  const h = 22;
  const min = Math.min(...arr);
  const max = Math.max(...arr);
  const span = max - min || 1;
  const pts = arr.map((v, i) => [ (i / (arr.length - 1)) * w, h - ((v - min) / span) * h ]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
  const area = `${d} L${w} ${h} L0 ${h} Z`;
  return { d, area, last: pts[pts.length - 1] };
});

/** 按数值语义挑装饰形态：比例类给刻度弧，绝对量给光晕底座，避免"每个卡都挂同一个装饰" */
function decorOf(item: StatCardItem): 'glow' | 'arc' | 'grid' | 'none' {
  if (item.decor) return item.decor;
  const mode = props.decor;
  if (mode === 'none') return 'none';
  if (mode !== 'auto') return mode;
  // 三列以上的横排 KPI 条很矮（约 70px），塞装饰会变成碎片：交给面板级装饰，cell 内不画
  if (props.columns >= 3) return 'none';
  const text = `${item.value ?? ''}${item.unit ?? ''}`;
  if (/%|率|分$|分\b|达成|完成|可用|质量|指数|评分/.test(text)) return 'arc';
  return 'glow';
}
/** 状态点文案：不写英文，运维一眼能分清"值旧了"和"越限了" */
function statusText(st?: string): string {
  if (st === 'alarm') return '越限';
  if (st === 'stale') return '数据过期';
  if (st === 'missing') return '无数据';
  return '实时';
}
/** 过期/无数据的数值要压暗：不让旧值冒充实时值 */
function isStale(st?: string): boolean {
  return st === 'stale' || st === 'missing';
}

/** 趋势文案：接口里常见 up/down/flat，统一成箭头，避免大屏直接出现英文 */
function trendText(t?: string): string {
  if (!t) return '';
  const key = String(t).toLowerCase();
  if (key === 'up' || key === 'rise' || key === 'increase') return '↑';
  if (key === 'down' || key === 'fall' || key === 'decrease') return '↓';
  if (key === 'flat' || key === 'same') return '—';
  return String(t);
}
</script>

<template>
  <!-- 单值主卡：大数字落地 + 右侧副指标；装饰只在这里才撑得开 -->
  <div v-if="layout === 'hero'" class="free-stat-hero" :class="`is-${heroDecor}`">
    <div class="hero-main" :style="{ '--card-accent': heroMain?.color ?? accent }">
      <div class="hero-decor" :class="`d-${heroDecor}`">
        <HudDecor :variant="heroDecor" :strength="0.85" :progress="heroProgress" />
      </div>
      <div class="hero-label">
        <HudIcon v-if="heroMain?.icon?.startsWith('hud:')" :name="heroMain.icon" :size="13" class="fsc-icon" />
        <SvgIcon v-else-if="heroMain?.icon" :icon="heroMain.icon" :size="14" class="fsc-icon" />
        <i v-if="heroMain?.status" class="fsc-dot" :class="`s-${heroMain.status}`" :title="statusText(heroMain.status)" />
        {{ heroMain?.label }}
      </div>
      <div class="hero-value" :class="{ 'is-stale': isStale(heroMain?.status) }">
        {{ heroMain?.value }}<span v-if="heroMain?.unit" class="hero-unit">{{ heroMain.unit }}</span>
      </div>
      <div v-if="heroMain?.trend" class="hero-trend">{{ heroMain.trend }}</div>
      <svg v-if="heroSpark && heroDecor !== 'arc'" class="hero-spark" viewBox="0 0 100 22" preserveAspectRatio="none">
        <path :d="heroSpark.d" stroke="var(--decor-color, #39d6f6)" stroke-width="1.1" fill="none" stroke-linejoin="round" />
        <circle :cx="heroSpark.last[0]" :cy="heroSpark.last[1]" r="1.7" fill="var(--decor-color, #39d6f6)" />
      </svg>
    </div>
    <div v-if="heroSide.length" class="hero-side">
      <div
        v-for="(c, i) in heroSide"
        :key="i"
        class="side-item"
        :style="{ '--card-accent': c.color ?? accent }"
      >
        <div class="side-label">{{ c.label }}</div>
        <div class="side-value">{{ c.value }}<span v-if="c.unit" class="side-unit">{{ c.unit }}</span></div>
      </div>
    </div>
  </div>

  <div v-else class="free-stat-card" :class="{ 'is-dense': statItems.length > columns }" :style="gridStyle">
    <div
      v-for="(c, i) in statItems"
      :key="i"
      class="fsc-item"
      :style="{ '--card-accent': c.color ?? accent }"
    >
      <div v-if="decorOf(c) !== 'none'" class="fsc-decor" :class="`d-${decorOf(c)}`">
        <HudDecor :variant="(decorOf(c) as 'glow' | 'arc' | 'grid')" :strength="0.5" />
      </div>
      <div class="fsc-label">
        <HudIcon v-if="c.icon?.startsWith('hud:')" :name="c.icon" :size="13" class="fsc-icon" />
        <SvgIcon v-else-if="c.icon" :icon="c.icon" :size="14" class="fsc-icon" />
        <i v-if="c.status" class="fsc-dot" :class="`s-${c.status}`" :title="statusText(c.status)" />
        {{ c.label }}
      </div>
      <div class="fsc-value" :class="{ 'is-stale': isStale(c.status) }">
        {{ c.value }}<span v-if="c.unit" class="fsc-unit">{{ c.unit }}</span>
      </div>
      <div v-if="c.trend" class="fsc-trend">{{ trendText(c.trend) }}</div>
    </div>
  </div>
</template>

<style scoped>
.free-stat-card {
  height: 100%;
  align-content: stretch;
  overflow: hidden;
}
/* 指标数超过列数 → 卡片折成两行，行高只剩一半。
   若仍按"标签在上、数值在下"的竖排，两行指标就要占四行文字，
   108px 的卡片必然压字（HR 首页实测：上一行数字压到下一行标签）。
   所以密集模式把每项改成"标签左 + 数值右"的单行，两行指标 = 两行文字，
   行高由 grid-auto-rows 均分，溢出彻底消失；单行 KPI 条不受影响。 */
.free-stat-card.is-dense { grid-auto-rows: minmax(0, 1fr); }
.free-stat-card.is-dense .fsc-item {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 2px 10px;
}
.free-stat-card.is-dense .fsc-label { min-height: 0; line-height: 1.25; font-size: 11.5px; flex: 1 1 auto; min-width: 0; }
.free-stat-card.is-dense .fsc-value { margin-top: 0; font-size: clamp(16px, 1.16vw, 25px); flex: none; }
.free-stat-card.is-dense .fsc-trend { margin-top: 0; font-size: 10px; flex: none; opacity: 0.8; }
.fsc-item {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  text-align: left;
  padding: 6px 14px;
  min-height: 0;
  border-radius: 0;
  background: transparent;
  border: 0;
  position: relative;
}
.fsc-decor {
  position: absolute; z-index: 0; pointer-events: none;
  opacity: 0.55;
  /* 只保留暖/冷两端的一个色相，避免装饰比数据更抢眼 */
  mix-blend-mode: screen;
}
/* 光晕底座压在数值右下方，不抢数字可读性 */
.fsc-decor.d-glow { right: -14px; bottom: -12px; width: 136px; height: 78px; opacity: 0.62; }
/* 刻度弧铺在卡片右上，半环开口朝下 */
.fsc-decor.d-arc { right: -30px; top: -30px; width: 176px; height: 126px; opacity: 0.5; }
.fsc-decor.d-grid { right: -4px; bottom: -6px; width: 96px; height: 56px; opacity: 0.3; }
.fsc-item > :not(.fsc-decor) { position: relative; z-index: 1; }
/* 指标之间的竖向分隔线，替代"小卡片套小卡片"的观感 */
.fsc-item::after {
  content: '';
  position: absolute;
  right: 0; top: 20%;
  height: 60%;
  width: 1px;
  background: linear-gradient(180deg, transparent, rgba(96, 170, 240, 0.32), transparent);
}
.fsc-item:last-child::after { display: none; }
.fsc-dot {
  display: inline-block;
  width: 6px; height: 6px;
  margin-right: 5px;
  border-radius: 50%;
  vertical-align: middle;
  background: #35e08a;
  box-shadow: 0 0 6px rgba(53, 224, 138, 0.7);
}
.fsc-dot.s-alarm { background: #ff5c5c; box-shadow: 0 0 7px rgba(255, 92, 92, 0.85); }
.fsc-dot.s-stale { background: #7d8f8a; box-shadow: none; }
.fsc-dot.s-missing { background: #4b5f59; box-shadow: none; }
.fsc-value.is-stale, .hero-value.is-stale { opacity: 0.62; }
.fsc-label {
  flex: none;
  min-height: 18px;
  line-height: 18px;
  font-size: 12px;
  letter-spacing: 0.5px;
  color: var(--text-secondary, #8fb0d8);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: flex;
  align-items: center;
  gap: 5px;
}
.fsc-label::before {
  content: '';
  width: 4px;
  height: 4px;
  flex: none;
  transform: rotate(45deg);
  background: var(--card-accent, #39d6f6);
  box-shadow: 0 0 6px var(--card-accent, #39d6f6);
}
.fsc-label .fsc-icon {
  margin-right: 2px;
  color: var(--card-accent, #39d6f6);
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--card-accent, #39d6f6) 60%, transparent));
}
.fsc-value {
  flex: none;
  margin-top: 5px;
  font-size: clamp(22px, 1.55vw, 34px);
  line-height: 1.1;
  font-weight: 700;
  font-family: 'DIN Alternate', 'Bahnschrift', 'Arial Narrow', sans-serif;
  letter-spacing: 0.5px;
  color: var(--card-accent, #39d6f6);
  text-shadow: 0 0 16px color-mix(in srgb, var(--card-accent, #39d6f6) 50%, transparent);
  white-space: nowrap;
}
.fsc-unit {
  margin-left: 4px;
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--text-secondary, #8fb0d8);
  text-shadow: none;
}
.fsc-trend {
  flex: none;
  margin-top: 3px;
  font-size: 11px;
  color: var(--text-secondary, #8fb0d8);
}

/* ---------- hero：单值主卡 ---------- */
.free-stat-hero {
  display: flex;
  height: 100%;
  min-height: 0;
}
.hero-main {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 0 4px 0 8px;
}
.hero-decor {
  position: absolute;
  pointer-events: none;
  z-index: 0;
  mix-blend-mode: screen;
}
.hero-decor.d-glow { left: 0; bottom: -4%; width: 78%; height: 62%; opacity: 0.95; }
.hero-decor.d-arc { left: 0; top: 0; width: 100%; height: 54%; opacity: 0.75; }
.hero-main > :not(.hero-decor) { position: relative; z-index: 1; }
.hero-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  letter-spacing: 0.6px;
  color: var(--text-secondary, #8fb0d8);
}
.hero-label .fsc-icon {
  color: var(--card-accent, #39d6f6);
  filter: drop-shadow(0 0 5px color-mix(in srgb, var(--card-accent, #39d6f6) 60%, transparent));
}
.hero-value {
  margin-top: 4px;
  font-size: clamp(32px, 2.05vw, 42px);
  line-height: 1;
  font-weight: 700;
  font-family: 'DIN Alternate', 'Bahnschrift', 'Arial Narrow', sans-serif;
  letter-spacing: 1px;
  color: var(--card-accent, #39d6f6);
  text-shadow: 0 0 26px color-mix(in srgb, var(--card-accent, #39d6f6) 55%, transparent);
  white-space: nowrap;
}
.free-stat-hero.is-arc .hero-main { justify-content: flex-end; align-items: center; padding-bottom: 8px; }
.free-stat-hero.is-arc .hero-value { font-size: clamp(28px, 1.95vw, 38px); letter-spacing: 0.5px; }
.free-stat-hero.is-arc .hero-label { margin-bottom: 2px; justify-content: center; }
.free-stat-hero.is-arc .hero-value { text-align: center; }
.hero-unit {
  margin-left: 5px;
  font-size: 13px;
  font-weight: 400;
  letter-spacing: 0;
  color: var(--text-secondary, #8fb0d8);
  text-shadow: none;
}
.hero-spark {
  position: absolute;
  left: 8px;
  right: 10px;
  bottom: 6px;
  width: auto;
  height: 30px;
  opacity: 0.55;
  pointer-events: none;
}
.hero-trend {
  margin-top: 6px;
  font-size: 11px;
  color: var(--text-secondary, #8fb0d8);
}
.hero-side {
  flex: 0 0 42%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  padding-left: 14px;
  border-left: 1px solid rgba(96, 170, 240, 0.18);
}
.side-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.side-label {
  font-size: 11.5px;
  color: var(--text-secondary, #8fb0d8);
  letter-spacing: 0.4px;
  white-space: nowrap;
}
.side-label::before {
  content: '';
  display: inline-block;
  width: 4px;
  height: 4px;
  margin-right: 5px;
  vertical-align: middle;
  transform: rotate(45deg);
  background: var(--card-accent, #39d6f6);
}
.side-value {
  font-size: clamp(21px, 1.5vw, 29px);
  line-height: 1.1;
  font-weight: 700;
  font-family: 'DIN Alternate', 'Bahnschrift', 'Arial Narrow', sans-serif;
  color: var(--card-accent, #39d6f6);
  text-shadow: 0 0 14px color-mix(in srgb, var(--card-accent, #39d6f6) 45%, transparent);
}
.side-unit {
  margin-left: 3px;
  font-size: 11px;
  font-weight: 400;
  color: var(--text-secondary, #8fb0d8);
  text-shadow: none;
}
</style>
