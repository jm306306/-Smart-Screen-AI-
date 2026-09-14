<script setup lang="ts">
/**
 * 自定义布局对话框（与拖拽模式并行的第二种编辑方式）
 * 流程：列出大屏所有非 center 模块 → 按 左侧/右侧/底部 分组
 *  → 设置每个模块宽/高（区域内高度自动分配，超范围自动钳制）
 *  → 调整模块所在区域 / 移除模块 → 保存后按配置生成
 * 尺寸：默认 1920×1080，特殊画布（如 2080×1180）可修改
 */
import { computed, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';

interface CustomItem {
  id: string;
  title: string;
  zone: 'left' | 'right' | 'bottom';
  width: number;
  height: number;
  /** true = 未放置（组件仍在页面资产里，可从"未放置组件"区随时加回） */
  hidden?: boolean;
}
interface PageRegion {
  id: string;
  title?: string;
  zone?: string;
  module?: { name?: string };
  options?: { hidden?: boolean; bounds?: FreeBounds };
}
interface FreeBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

const props = defineProps<{
  modelValue: boolean;
  regions: PageRegion[];
  canvasW?: number;
  canvasH?: number;
}>();
const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
  (
    e: 'save',
    payload: {
      bounds: Record<string, FreeBounds>;
      keepIds: string[];
      canvasW: number;
      canvasH: number;
      bottomH: number;
      zones: Record<string, CustomItem['zone']>;
    },
  ): void;
}>();

/** 头部高度（与 ScreenHeader 真实高度一致：56px）——bounds 以 screen-body（画布高 - 头部）为基准 */
const HEAD_H = 56;
const GAP = 12;
/** 模块间距（可配置，统一作用于左右列垂直间距 / 底部模块水平间距 / 底部与左右列间距），默认 15px */
const MODULE_GAP = ref(15);

const canvasW = ref(props.canvasW || 1920);
const canvasH = ref(props.canvasH || 1080);
const bottomH = ref(200);
const defaultW = ref(530);

const items = reactive<CustomItem[]>([]);
const zoneOrder = ['left', 'right', 'bottom'] as const;
const ZONE_LABEL: Record<string, string> = { left: '左侧', right: '右侧', bottom: '底部' };

/** 布局模板：每区模块数量（left/right/bottom），一键套用 */
interface LayoutTemplate {
  name: string;
  left: number;
  right: number;
  bottom: number;
}
const templates: LayoutTemplate[] = [
  { name: '经典大屏', left: 3, right: 3, bottom: 2 },
  { name: '左重右轻', left: 4, right: 2, bottom: 2 },
  { name: '三二一', left: 3, right: 2, bottom: 1 },
  { name: '二三二', left: 2, right: 3, bottom: 2 },
  { name: '二三一', left: 2, right: 3, bottom: 1 },
  { name: '四二一', left: 4, right: 2, bottom: 1 },
  { name: '二四一', left: 2, right: 4, bottom: 1 },
  { name: '二四二', left: 2, right: 4, bottom: 2 },
];
/** 特殊场景配比（较少用，折叠展示）：左/右最多 5 个，底部最多 2 个 */
const extraTemplates: LayoutTemplate[] = [
  { name: '均衡', left: 1, right: 1, bottom: 1 },
  { name: '五二一', left: 5, right: 2, bottom: 1 },
  { name: '五四一', left: 5, right: 4, bottom: 1 },
  { name: '五三一', left: 5, right: 3, bottom: 1 },
  { name: '五三二', left: 5, right: 3, bottom: 2 },
  { name: '五四二', left: 5, right: 4, bottom: 2 },
  { name: '二五一', left: 2, right: 5, bottom: 1 },
  { name: '二五二', left: 2, right: 5, bottom: 2 },
  { name: '三五一', left: 3, right: 5, bottom: 1 },
  { name: '三五二', left: 3, right: 5, bottom: 2 },
  { name: '四五二', left: 4, right: 5, bottom: 2 },
  { name: '五五一', left: 5, right: 5, bottom: 1 },
  { name: '五五二', left: 5, right: 5, bottom: 2 },
];
const showExtra = ref(false);
const activeTemplate = ref<number>(-1);

function titleOf(r: PageRegion) {
  return r.title || r.module?.name || r.id;
}
function zoneOf(r: PageRegion): CustomItem['zone'] {
  const z = String(r.zone || '').toLowerCase();
  if (z.includes('right')) return 'right';
  if (z.includes('bottom')) return 'bottom';
  return 'left';
}
/** 根据已保存的 bounds 实际位置推导所在区域（拖拽移动后 zone 元数据可能未同步，以实际位置为准）
 *  底部判定加水平位置约束：底部模块横跨中部（左缘在左栏之后、右缘在右栏之前），
 *  排除左右通底列的低位模块（左列 x≈0、右列 x≥70），修复 331/421 等布局底部模块误判 */
function zoneFromBounds(b: { x: number; y: number; h?: number }): CustomItem['zone'] {
  const RH = bodyH.value;
  const bottomStartY = ((RH - GAP - bottomH.value) / RH) * 100;
  // 水平位置：左缘 15%–70% 视为中部区域（左侧通底 x<15，右侧通底 x≥70 均不判 bottom）
  const horizontalCenter = b.x >= 15 && b.x < 70;
  // 兜底（仅当 bottomH 推导异常时）：模块紧贴画布底部且起点极低才判 bottom
  if (horizontalCenter && b.h != null && b.y >= 78 && b.y + b.h >= 96) return 'bottom';
  if (horizontalCenter && b.y >= bottomStartY - 0.5) return 'bottom';
  return b.x < 50 ? 'left' : 'right';
}

/** 自定义配比（覆盖任意组合：左右 1–5，底部 0–2，如 332/321/521/552/000 等） */
const ratioL = ref(3);
const ratioR = ref(3);
const ratioB = ref(2);
/** 按数量套用配比（自定义配比 / 我的模板共用同一套"裁剪+补充、不丢组件"逻辑） */
function applyCounts(l: number, r: number, b: number) {
  const t = { left: l, right: r, bottom: b };
  activeTemplate.value = -1;
  for (const zone of zoneOrder) {
    const count = t[zone as keyof typeof t] as number;
    const placed = [...itemsIn(zone)];
    for (let k = count; k < placed.length; k++) {
      placed[k].hidden = true;
    }
    let need = Math.max(0, count - Math.min(count, placed.length));
    for (const u of unplaced()) {
      if (need <= 0) break;
      u.zone = zone;
      u.hidden = false;
      u.height = 0;
      need--;
    }
    redistributeZone(zone);
  }
  // 处理完成后统计真实缺口（裁剪出的模块会立即补进其他区，不应误报）
  const gaps = zoneOrder
    .filter((z) => itemsIn(z).length < t[z as keyof typeof t])
    .map((z) => `${ZONE_LABEL[z]} ${itemsIn(z).length}/${t[z as keyof typeof t]}`);
  if (gaps.length) {
    ElMessage?.warning?.(`组件不足：${gaps.join('，')}。模板仅做数量配比，组件不足时该区维持现有模块。`);
  }
}
/** 应用自定义配比 */
function applyRatio() {
  applyCounts(
    Math.min(5, Math.max(1, ratioL.value)),
    Math.min(5, Math.max(1, ratioR.value)),
    Math.min(2, Math.max(0, ratioB.value)),
  );
}
/** 我的模板：把调好的组合存为本地模板（localStorage），下次打开一键套用 */
interface MyTemplate {
  name: string;
  left: number;
  right: number;
  bottom: number;
}
const TMPL_KEY = 'ssai_custom_layout_templates';
const savedTemplates = ref<MyTemplate[]>([]);
const tmplName = ref('');
function loadSavedTemplates() {
  try {
    const raw = localStorage.getItem(TMPL_KEY);
    if (raw) savedTemplates.value = JSON.parse(raw);
  } catch {
    /* ignore */
  }
}
function persistTemplates() {
  try {
    localStorage.setItem(TMPL_KEY, JSON.stringify(savedTemplates.value.slice(0, 10)));
  } catch {
    /* ignore */
  }
}
function saveTemplate() {
  const name = (tmplName.value || '').trim();
  if (!name) return;
  // 名字是 3 位数字（如 232）时，自动按 左/右/底 解析配比并先套用，避免"输入232却保存成当前3/2/2"
  const m = /^([1-5])([1-5])([0-2])$/.exec(name);
  if (m) {
    applyCounts(+m[1], +m[2], +m[3]);
  }
  const l = itemsIn('left').length;
  const r = itemsIn('right').length;
  const b = itemsIn('bottom').length;
  savedTemplates.value = savedTemplates.value.filter((x) => x.name !== name);
  savedTemplates.value.push({ name, left: l, right: r, bottom: b });
  persistTemplates();
  tmplName.value = '';
  ElMessage?.success?.(`模板「${name}」已保存：左${l} · 右${r} · 底${b}`);
}
function removeTemplate(name: string) {
  savedTemplates.value = savedTemplates.value.filter((x) => x.name !== name);
  persistTemplates();
}
function applySavedTemplate(t: MyTemplate) {
  applyCounts(t.left, t.right, t.bottom);
}
/** 应用布局模板：仅做数量配比，任何模块都不丢失——
 *  某区已放置多于模板数量 → 多出的标记"未放置"（保留在资产清单，可随时加回）
 *  某区已放置少于模板数量 → 从"未放置组件"按顺序补充（补到满足或未放置用完为止） */
function allTemplates(): LayoutTemplate[] {
  return [...templates, ...extraTemplates];
}
function applyTemplate(idx: number) {
  const t = allTemplates()[idx];
  if (!t) return;
  activeTemplate.value = idx;
  for (const zone of zoneOrder) {
    const count = t[zone];
    const placed = [...itemsIn(zone)];
    // 多出的移入未放置（不删除，资产保留）
    for (let k = count; k < placed.length; k++) {
      placed[k].hidden = true;
    }
    // 不足的从未放置补充（不跨区搬动其它区已放置的模块）
    let need = Math.max(0, count - Math.min(count, placed.length));
    for (const u of unplaced()) {
      if (need <= 0) break;
      u.zone = zone;
      u.hidden = false;
      u.height = 0;
      need--;
    }
    redistributeZone(zone);
  }
  // 处理完成后统计真实缺口
  const gaps = zoneOrder
    .filter((z) => itemsIn(z).length < t[z])
    .map((z) => `${ZONE_LABEL[z]} ${itemsIn(z).length}/${t[z]}`);
  if (gaps.length) {
    ElMessage?.warning?.(`组件不足：${gaps.join('，')}。模板仅做数量配比，组件不足时该区维持现有模块。`);
  }
}

watch(
  () => props.modelValue,
  (v) => {
    if (!v) return;
    loadSavedTemplates();
    items.splice(0, items.length);
    // ① 先根据底部 zone 元数据模块的 bounds 推导底部高度，避免用默认 200 误判底部模块位置
    for (const r of props.regions) {
      if (!/bottom/.test(String(r.zone || '').toLowerCase())) continue;
      const b = r.options && r.options.bounds;
      if (b && b.h) {
        const bh = Math.round((b.h / 100) * bodyH.value);
        if (bh > bottomH.value) bottomH.value = bh;
      }
    }
    for (const r of props.regions) {
      const z = String(r.zone || '').toLowerCase();
      // 地图/整页列表/抽屉等非 左/右/底 区域组件不列入布局资产
      if (z.includes('center')) continue;
      if (!/left|right|bottom/.test(z)) continue;
      const b = r.options && r.options.bounds;
      // 有已保存 bounds：按实际位置推导区域、读取实际宽高（拖拽后 zone 元数据可能未同步）
      const zone = b ? zoneFromBounds(b) : zoneOf(r);
      const w = b ? Math.round((b.w / 100) * canvasW.value) : defaultW.value;
      const h = b ? Math.round((b.h / 100) * bodyH.value) : 0;
      items.push({
        id: r.id,
        title: titleOf(r),
        zone,
        width: w,
        height: h,
        hidden: !!(r.options && r.options.hidden),
      });
    }
    if (!items.length) return;
    for (const z of zoneOrder) redistributeZone(z);
    // 自定义配比下拉同步为当前页面实际配比（首次进入即显示 232 而非默认 332）
    ratioL.value = itemsIn('left').length;
    ratioR.value = itemsIn('right').length;
    ratioB.value = itemsIn('bottom').length;
  },
);

/** 渲染容器高 = 画布高 - 头部（bounds 的 y/h 百分比以 screen-body 为基准）
 *  左右区域可用高 = 渲染容器高 - 上下间距（左右两列通底，底部模块只占中间区域） */
const bodyH = computed(() => Math.max(300, canvasH.value - HEAD_H));
const sideAvailable = computed(() => Math.max(200, bodyH.value - MODULE_GAP.value * 2));
const bottomAvailable = computed(() => bottomH.value);
/** 左/右列宽度：取该区首个模块宽度（底部区域宽度 = 画布 - 左右列宽 - 间距） */
function sideWidth(zone: string) {
  const first = itemsIn(zone)[0];
  return first ? first.width : defaultW.value;
}

function itemsIn(zone: string) {
  return items.filter((i) => i.zone === zone && !i.hidden);
}
/** 未放置组件（hidden=true，资产保留在页面配置中） */
function unplaced() {
  return items.filter((i) => i.hidden);
}
/** 区域内可用高度 */
function zoneAvailable(zone: string) {
  return zone === 'bottom' ? bottomAvailable.value : sideAvailable.value;
}
/** 区域内模块分配：
 * 左/右列（竖排）：全部模块均分可用高度（减去模块间距占位，n 个模块 n-1 段间距）
 * 底部区（横排）：模块高度统一 = 底部区域高度（不存在一人一半），宽度横向均分 */
function redistributeZone(zone: string) {
  const list = itemsIn(zone);
  if (!list.length) return;
  if (zone === 'bottom') {
    list.forEach((i) => (i.height = bottomH.value));
    const W = canvasW.value;
    const lw = sideWidth('left');
    const rw = sideWidth('right');
    const midW = Math.max(200, W - GAP * 2 - lw - rw - MODULE_GAP.value * 2);
    const bW = Math.max(120, Math.floor((midW - MODULE_GAP.value * (list.length - 1)) / list.length));
    list.forEach((i) => (i.width = bW));
    return;
  }
  const gapTotal = (list.length - 1) * MODULE_GAP.value;
  const avg = Math.max(60, Math.floor((zoneAvailable(zone) - gapTotal) / list.length));
  list.forEach((i) => (i.height = avg));
}
/** 修改某模块高度：其余模块自动均分剩余空间（扣除间距）；超范围自动钳制（其他模块保留最小 60px） */
function onHeightChange(i: CustomItem) {
  if (i.zone === 'bottom') {
    i.height = bottomH.value;
    return;
  }
  const total = zoneAvailable(i.zone);
  const others = itemsIn(i.zone).filter((o) => o.id !== i.id);
  const max = total - others.length * 60 - others.length * MODULE_GAP.value;
  if (i.height > max) i.height = max;
  if (i.height < 60) i.height = 60;
  if (others.length) {
    const avg = Math.max(60, Math.floor((total - i.height - others.length * MODULE_GAP.value) / others.length));
    others.forEach((o) => (o.height = avg));
  }
}
function onWidthChange(i: CustomItem) {
  if (i.zone === 'bottom') {
    redistributeZone('bottom');
    return;
  }
  i.width = Math.min(1920, Math.max(180, Math.round(i.width) || defaultW.value));
}
function onBottomHChange() {
  bottomH.value = Math.min(canvasH.value - HEAD_H - 40, Math.max(120, Math.round(bottomH.value) || 200));
  redistributeZone('bottom');
}
/** 模块间距变化：左右/底部区域高度重算均分 */
function onGapChange() {
  MODULE_GAP.value = Math.min(40, Math.max(2, Math.round(MODULE_GAP.value) || 15));
  for (const z of zoneOrder) redistributeZone(z);
}
function onCanvasChange() {
  canvasW.value = Math.max(1280, Math.round(canvasW.value) || 1920);
  canvasH.value = Math.max(720, Math.round(canvasH.value) || 1080);
  for (const z of zoneOrder) redistributeZone(z);
}
function moveTo(i: CustomItem, zone: CustomItem['zone']) {
  if (i.zone === zone) return;
  const from = i.zone;
  i.zone = zone;
  i.height = 0;
  redistributeZone(zone);
  redistributeZone(from);
}
/** 移除 = 标记未放置（组件保留在资产清单，随时可加回），不再从页面配置删除 */
function removeItem(i: CustomItem) {
  i.hidden = true;
  redistributeZone(i.zone);
}
/** 把未放置组件添加回指定区域 */
function addTo(i: CustomItem, zone: CustomItem['zone']) {
  if (!i.hidden) return;
  i.hidden = false;
  i.zone = zone;
  i.height = 0;
  redistributeZone(zone);
}
/** 区内上移/下移：调整同区模块顺序（保存时按顺序排列） */
function moveInZone(i: CustomItem, dir: -1 | 1) {
  const list = itemsIn(i.zone);
  const idx = list.indexOf(i);
  const target = idx + dir;
  if (idx < 0 || target < 0 || target >= list.length) return;
  const a = items.indexOf(i);
  const b = items.indexOf(list[target]);
  if (a < 0 || b < 0) return;
  items.splice(a, 1);
  items.splice(b, 0, i);
}

function save() {
  const { bounds, keepIds } = computeLayout();
  // 每个模块最终区域（弹窗所见即所得）：保存时直接采用，避免二次推导与弹窗显示不一致
  const zones: Record<string, CustomItem['zone']> = {};
  for (const i of items) zones[i.id] = i.zone;
  emit('save', { bounds, keepIds, canvasW: canvasW.value, canvasH: canvasH.value, bottomH: bottomH.value, zones });
  emit('update:modelValue', false);
}

/**
 * 统一布局计算（保存与实时预览共用）：
 * 左右两列通底（y/h 以 screen-body 为基准），底部模块只占左右列之间的中间区域
 */
function computeLayout() {
  const bounds: Record<string, FreeBounds> = {};
  const keepIds: string[] = [];
  const W = canvasW.value;
  const RH = bodyH.value;
  const gap = MODULE_GAP.value;
  const lw = sideWidth('left');
  const rw = sideWidth('right');
  // 左侧：x=GAP，y 从 GAP 起通底
  let leftY = GAP;
  for (const i of itemsIn('left')) {
    bounds[i.id] = {
      x: +((GAP / W) * 100).toFixed(2),
      y: +((leftY / RH) * 100).toFixed(2),
      w: +((i.width / W) * 100).toFixed(2),
      h: +((i.height / RH) * 100).toFixed(2),
    };
    leftY += i.height + gap;
    keepIds.push(i.id);
  }
  // 右侧：x = W - GAP - 宽，y 从 GAP 起通底
  let rightY = GAP;
  for (const i of itemsIn('right')) {
    bounds[i.id] = {
      x: +(((W - GAP - i.width) / W) * 100).toFixed(2),
      y: +((rightY / RH) * 100).toFixed(2),
      w: +((i.width / W) * 100).toFixed(2),
      h: +((i.height / RH) * 100).toFixed(2),
    };
    rightY += i.height + gap;
    keepIds.push(i.id);
  }
  // 底部：只占左右两列之间的中间区域（左/右各留模块间距），模块横向均分、模块间留 gap
  const midX = GAP + lw + gap;
  const midW = Math.max(200, W - GAP * 2 - lw - rw - gap * 2);
  const bCount = Math.max(1, itemsIn('bottom').length);
  const bW = (midW - gap * (bCount - 1)) / bCount;
  itemsIn('bottom').forEach((i, idx) => {
    bounds[i.id] = {
      x: +(((midX + idx * (bW + gap)) / W) * 100).toFixed(2),
      y: +(((RH - GAP - bottomH.value) / RH) * 100).toFixed(2),
      w: +((bW / W) * 100).toFixed(2),
      h: +((bottomH.value / RH) * 100).toFixed(2),
    };
    keepIds.push(i.id);
  });
  return { bounds, keepIds };
}

/** 实时布局预览：把 computeLayout 结果转成缩略图色块（center 铺底在最底层） */
const previewBlocks = computed(() => {
  const { bounds } = computeLayout();
  return Object.entries(bounds).map(([id, b]) => {
    const it = items.find((i) => i.id === id);
    return { ...b, id, label: it?.title ?? '', zone: it?.zone ?? '' };
  });
});
const previewInfo = computed(() => {
  const { bounds } = computeLayout();
  const l = itemsIn('left').length;
  const r = itemsIn('right').length;
  const b = itemsIn('bottom').length;
  return `当前配比：左 ${l} · 右 ${r} · 底 ${b}（模块 ${Object.keys(bounds).length} 个 + 地图铺底）`;
});
function close() {
  emit('update:modelValue', false);
}
const zoneSummary = computed(() => {
  const placed = zoneOrder
    .map((z) => `${ZONE_LABEL[z]} ${itemsIn(z).length ? itemsIn(z).length + ' 个模块' : '（空）'}`)
    .join(' · ');
  return unplaced().length ? `${placed} · 未放置 ${unplaced().length} 个` : placed;
});
</script>

<template>
  <div v-if="modelValue" class="custom-layout-mask" @click.self="close">
    <div class="custom-layout-dialog">
      <header class="cl-header">
        <span class="cl-title">自定义布局</span>
        <button class="cl-close" @click="close">✕</button>
      </header>

      <div class="cl-body">
        <!-- 实时布局预览：按当前配置真实比例绘制（center 地图铺底 + 左右通底 + 底部中间） -->
        <section class="cl-preview">
          <h4 class="cl-preview-title">实时布局预览</h4>
          <div class="cl-preview-canvas" :style="{ aspectRatio: canvasW + ' / ' + canvasH }">
            <div class="cl-pv-center">地图铺底</div>
            <div
              v-for="blk in previewBlocks"
              :key="blk.id"
              class="cl-pv-block"
              :class="`pv-${blk.zone}`"
              :style="{ left: blk.x + '%', top: blk.y + '%', width: blk.w + '%', height: blk.h + '%' }"
            >
              <span class="cl-pv-label">{{ blk.label }}</span>
            </div>
          </div>
          <p class="cl-pv-info">{{ previewInfo }}</p>
        </section>

        <div class="cl-main">

      <section class="cl-config">
        <div class="cl-row">
          <span class="cl-row-label">常用配比</span>
          <button
            v-for="(t, ti) in templates"
            :key="t.name"
            class="cl-tpl"
            :class="{ 'is-active': activeTemplate === ti }"
            @click="applyTemplate(ti)"
          >
            {{ t.name }}<em>{{ t.left }}/{{ t.right }}/{{ t.bottom }}</em>
          </button>
          <button class="cl-tpl cl-extra-toggle" :class="{ 'is-open': showExtra }" @click="showExtra = !showExtra">
            {{ showExtra ? '收起' : '更多配比' }}<em>{{ showExtra ? '▲' : '▼' }}</em>
          </button>
          <template v-if="showExtra">
            <button
              v-for="(t, ti) in extraTemplates"
              :key="t.name"
              class="cl-tpl cl-extratpl"
              :class="{ 'is-active': activeTemplate === templates.length + ti }"
              @click="applyTemplate(templates.length + ti)"
            >
              {{ t.name }}<em>{{ t.left }}/{{ t.right }}/{{ t.bottom }}</em>
            </button>
          </template>
          <template v-if="savedTemplates.length">
            <span class="cl-tpl-sep">我的模板</span>
            <button
              v-for="t in savedTemplates"
              :key="t.name"
              class="cl-tpl cl-mytpl"
              :title="`套用「${t.name}」`"
              @click="applySavedTemplate(t)"
            >
              {{ t.name }}<em>{{ t.left }}/{{ t.right }}/{{ t.bottom }}</em>
              <span class="cl-tpl-del" title="删除该模板" @click.stop="removeTemplate(t.name)">✕</span>
            </button>
          </template>
          <span class="cl-row-label">存为模板</span>
          <input
            v-model="tmplName"
            class="cl-tmpl-input"
            placeholder="输入名称，保存当前左/右/底配比"
            maxlength="8"
            @keyup.enter="saveTemplate"
          />
          <button class="cl-tpl" :disabled="!tmplName.trim()" @click="saveTemplate">保存</button>
        </div>
        <div class="cl-row">
          <span class="cl-row-label">自定义配比</span>
          <select v-model.number="ratioL" class="cl-select">
            <option v-for="n in 5" :key="n" :value="n">{{ n }}</option>
          </select>
          左
          <select v-model.number="ratioR" class="cl-select">
            <option v-for="n in 5" :key="n" :value="n">{{ n }}</option>
          </select>
          右
          <select v-model.number="ratioB" class="cl-select">
            <option v-for="n in 3" :key="n" :value="n - 1">{{ n - 1 }}</option>
          </select>
          底
          <button class="cl-tpl" @click="applyRatio">应用</button>
        </div>
        <div class="cl-row">
          <span class="cl-row-label">画布与尺寸</span>
          <label class="cl-field">
            画布尺寸
            <input v-model.number="canvasW" type="number" min="1280" step="10" @change="onCanvasChange" />
            ×
            <input v-model.number="canvasH" type="number" min="720" step="10" @change="onCanvasChange" />
            px
          </label>
          <label class="cl-field">
            底部区域高度
            <input v-model.number="bottomH" type="number" min="120" step="10" @change="onBottomHChange" />
            px
          </label>
          <label class="cl-field">
            模块间距
            <input v-model.number="MODULE_GAP" type="number" min="2" max="40" step="1" @change="onGapChange" />
            px
          </label>
          <label class="cl-field">
            模块默认宽度
            <input v-model.number="defaultW" type="number" min="180" step="10" />
            px
          </label>
          <span class="cl-tip">{{ zoneSummary }}</span>
        </div>
      </section>

      <section class="cl-zones">
        <div v-for="z in zoneOrder" :key="z" class="cl-zone" :class="`zone-${z}`">
          <h4 class="cl-zone-title">
            {{ ZONE_LABEL[z] }}
            <em>{{ itemsIn(z).length }} 个模块 · 可用 {{ zoneAvailable(z) }}px</em>
          </h4>
          <div v-if="!itemsIn(z).length" class="cl-empty">暂无模块</div>
          <div v-for="i in itemsIn(z)" :key="i.id" class="cl-item">
            <span class="cl-item-name" :title="i.title">{{ i.title }}</span>
            <label class="cl-mini" :title="i.zone === 'bottom' ? '底部模块横向并排，宽度自动均分' : ''">
              宽
              <input
                v-model.number="i.width"
                type="number"
                min="180"
                step="10"
                :disabled="i.zone === 'bottom'"
                @change="onWidthChange(i)"
              />
            </label>
            <label class="cl-mini" :title="i.zone === 'bottom' ? '底部模块高度由「底部区域高度」统一控制' : ''">
              高
              <input
                v-model.number="i.height"
                type="number"
                min="60"
                step="10"
                :disabled="i.zone === 'bottom'"
                @change="onHeightChange(i)"
              />
            </label>
            <span class="cl-item-ops">
              <template v-if="i.zone !== 'bottom'">
                <button class="cl-op" title="上移" :disabled="itemsIn(i.zone).indexOf(i) === 0" @click="moveInZone(i, -1)">↑</button>
                <button
                  class="cl-op"
                  title="下移"
                  :disabled="itemsIn(i.zone).indexOf(i) === itemsIn(i.zone).length - 1"
                  @click="moveInZone(i, 1)"
                >
                  ↓
                </button>
              </template>
              <button v-if="i.zone !== 'left'" class="cl-op" title="移到左侧" @click="moveTo(i, 'left')">←左</button>
              <button v-if="i.zone !== 'right'" class="cl-op" title="移到右侧" @click="moveTo(i, 'right')">右→</button>
              <button v-if="i.zone !== 'bottom'" class="cl-op" title="移到底部" @click="moveTo(i, 'bottom')">底↓</button>
              <button class="cl-op cl-del" title="移出布局（保留组件，可随时加回）" @click="removeItem(i)">移出</button>
            </span>
          </div>
        </div>
      </section>

      <!-- 未放置组件（资产清单）：布局中未显示的组件，随时可加回，切模板/移除永不丢失 -->
      <section class="cl-unplaced">
        <h4 class="cl-zone-title">
          未放置组件
          <em>{{ unplaced().length }} 个 · 布局中未显示，可随时添加回来</em>
        </h4>
        <div v-if="!unplaced().length" class="cl-empty">全部组件都在布局中，无未放置组件</div>
        <div v-for="i in unplaced()" :key="i.id" class="cl-item cl-unplaced-item">
          <span class="cl-item-name" :title="i.title">{{ i.title }}</span>
          <span class="cl-item-ops">
            <button class="cl-op" title="添加到左侧" @click="addTo(i, 'left')">←左</button>
            <button class="cl-op" title="添加到右侧" @click="addTo(i, 'right')">右→</button>
            <button class="cl-op" title="添加到底部" @click="addTo(i, 'bottom')">底↓</button>
          </span>
        </div>
      </section>

    </div>
  </div>

  <footer class="cl-footer">
    <p class="cl-rule">
      高度自动分配：每区模块总高 ≤ 可用高度；修改某个模块高度后，其余模块自动均分剩余空间，超范围自动钳制。
    </p>
    <div class="cl-actions">
      <button class="cl-btn" @click="close">取消</button>
      <button class="cl-btn cl-primary" @click="save">保存布局</button>
    </div>
  </footer>
    </div>
  </div>
</template>

<style scoped>
.custom-layout-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(4, 12, 26, 0.72);
  backdrop-filter: blur(2px);
}
.custom-layout-dialog {
  width: min(1280px, 96vw);
  max-height: 98vh;
  display: flex;
  flex-direction: column;
  border: 1px solid rgba(70, 130, 210, 0.45);
  background: linear-gradient(180deg, #0c1f3d, #0a1830);
  border-radius: 10px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.5);
  color: #d7e8ff;
  font-size: 13px;
  overflow: hidden;
}
/* 主体：预览横条在上，配置/三区/未放置在下（任何窗口宽度稳定，不再横向挤压） */
.cl-body {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  overflow-y: auto;
}
.cl-preview {
  flex-shrink: 0;
  height: 196px;
  padding: 8px 16px 10px;
  border-bottom: 1px solid rgba(70, 130, 210, 0.25);
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.cl-preview-title {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: #bfe6ff;
}
.cl-preview-canvas {
  position: relative;
  align-self: center;
  width: 100%;
  max-width: calc(190px * 16 / 9);
  border: 1px solid rgba(90, 150, 220, 0.5);
  border-radius: 6px;
  background: rgba(6, 16, 36, 0.9);
  overflow: hidden;
}
.cl-pv-center {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(140, 185, 240, 0.28);
  font-size: 13px;
  letter-spacing: 2px;
  background: radial-gradient(ellipse at center, rgba(30, 80, 150, 0.35), rgba(8, 22, 50, 0.55));
}
.cl-pv-block {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 3px;
  border: 1px solid rgba(160, 210, 255, 0.55);
  overflow: hidden;
}
.pv-left { background: rgba(38, 108, 190, 0.55); }
.pv-right { background: rgba(30, 150, 170, 0.55); }
.pv-bottom { background: rgba(120, 80, 200, 0.55); }
.cl-pv-label {
  font-size: 10px;
  color: #eaf4ff;
  padding: 0 3px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: center;
  max-width: 100%;
}
.cl-pv-info {
  margin: 0;
  color: #6f9fd4;
  font-size: 12px;
}
.cl-main {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.cl-select {
  width: 52px;
  padding: 3px 4px;
  border: 1px solid rgba(70, 130, 210, 0.5);
  border-radius: 5px;
  background: rgba(8, 22, 46, 0.9);
  color: #e8f3ff;
  font-size: 13px;
}
.cl-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(70, 130, 210, 0.3);
}
.cl-title {
  font-size: 15px;
  font-weight: 700;
  color: #fff;
}
.cl-close {
  border: 1px solid rgba(120, 170, 230, 0.4);
  background: transparent;
  color: #9fc4ee;
  border-radius: 6px;
  width: 28px;
  height: 28px;
  cursor: pointer;
}
.cl-config {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(70, 130, 210, 0.25);
}
.cl-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  row-gap: 6px;
}
.cl-row-label {
  flex: none;
  color: #8fc7ff;
  font-size: 12px;
  font-weight: 700;
}
.cl-row-label2 {
  margin-left: 8px;
}
.cl-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #9fc4ee;
  white-space: nowrap;
}
.cl-field input {
  width: 74px;
  padding: 4px 8px;
  border: 1px solid rgba(70, 130, 210, 0.5);
  border-radius: 5px;
  background: rgba(8, 22, 46, 0.9);
  color: #e8f3ff;
  font-size: 13px;
}
.cl-tip {
  margin-left: auto;
  color: #6f9fd4;
  font-size: 12px;
}
.cl-templates {
  gap: 8px;
}
.cl-tpl {
  padding: 3px 10px;
  border: 1px solid rgba(70, 130, 210, 0.45);
  border-radius: 5px;
  background: rgba(14, 36, 74, 0.8);
  color: #a8cdf3;
  font-size: 12px;
  cursor: pointer;
}
.cl-tpl.is-active {
  border-color: #4aa8ff;
  color: #fff;
  background: rgba(30, 90, 170, 0.65);
}
.cl-tpl:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.cl-tpl-sep {
  color: #4f77a8;
  font-size: 11px;
  margin-left: 4px;
}
.cl-mytpl {
  border-color: rgba(120, 200, 170, 0.5);
  color: #b8e8d8;
}
.cl-tpl-del {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-left: 5px;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: rgba(255, 90, 90, 0.25);
  color: #ffb0b0;
  font-size: 9px;
  line-height: 1;
}
.cl-tpl-del:hover {
  background: rgba(255, 60, 60, 0.55);
  color: #fff;
}
.cl-tmpl-input {
  width: 150px;
  padding: 3px 8px;
  border: 1px solid rgba(70, 130, 210, 0.5);
  border-radius: 5px;
  background: rgba(8, 22, 46, 0.9);
  color: #e8f3ff;
  font-size: 12px;
}
.cl-tpl em {
  margin-left: 4px;
  font-style: normal;
  font-size: 11px;
  color: #6f9fd4;
}
.cl-tpl.is-active {
  border-color: #46d8ff;
  color: #46d8ff;
  background: rgba(28, 76, 140, 0.7);
}
.cl-tpl.is-active em { color: #8fe6ff; }
.cl-zones {
  flex: none;
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 10px;
  padding: 12px 16px;
  overflow-y: auto;
}
.cl-zone {
  border: 1px solid rgba(70, 130, 210, 0.3);
  border-radius: 8px;
  padding: 10px;
  background: rgba(10, 26, 54, 0.5);
}
/* 未放置组件区：独立区块，横跨底部，区别于三区 */
.cl-unplaced {
  flex-shrink: 0;
  border: 1px dashed rgba(110, 170, 240, 0.45);
  border-radius: 8px;
  padding: 8px 10px;
  margin: 8px 16px;
  background: rgba(8, 20, 44, 0.45);
}
.cl-unplaced .cl-zone-title {
  color: #8fc7ff;
}
.cl-unplaced-item {
  opacity: 0.9;
}
.cl-zone-title {
  margin: 0 0 8px;
  font-size: 13px;
  font-weight: 700;
  color: #bfe6ff;
}
.cl-zone-title em {
  margin-left: 6px;
  font-style: normal;
  font-size: 11px;
  color: #6f9fd4;
  font-weight: 400;
}
.cl-empty {
  padding: 18px 0;
  text-align: center;
  color: #4f77a8;
  font-size: 12px;
}
.cl-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  margin-bottom: 6px;
  border: 1px solid rgba(70, 130, 210, 0.25);
  border-radius: 6px;
  background: rgba(13, 34, 66, 0.8);
}
.cl-item-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #eaf4ff;
}
.cl-mini {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #7fa9d8;
  font-size: 12px;
}
.cl-mini input {
  width: 52px;
  padding: 3px 6px;
  border: 1px solid rgba(70, 130, 210, 0.45);
  border-radius: 4px;
  background: rgba(8, 22, 46, 0.9);
  color: #e8f3ff;
  font-size: 12px;
}
.cl-item-ops {
  display: inline-flex;
  gap: 4px;
}
.cl-op {
  padding: 2px 6px;
  border: 1px solid rgba(70, 130, 210, 0.45);
  border-radius: 4px;
  background: rgba(18, 48, 92, 0.7);
  color: #a8cdf3;
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
}
.cl-op:hover {
  border-color: #46d8ff;
  color: #46d8ff;
}
.cl-del {
  border-color: rgba(220, 90, 90, 0.5);
  color: #e89595;
}
.cl-footer {
  flex-shrink: 0;
  padding: 10px 16px 14px;
  border-top: 1px solid rgba(70, 130, 210, 0.25);
}
.cl-rule {
  margin: 0 0 10px;
  color: #6f9fd4;
  font-size: 12px;
}
.cl-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
.cl-btn {
  padding: 7px 20px;
  border: 1px solid rgba(70, 130, 210, 0.5);
  border-radius: 6px;
  background: rgba(14, 36, 74, 0.8);
  color: #cfe5ff;
  font-size: 13px;
  cursor: pointer;
}
.cl-primary {
  background: linear-gradient(180deg, #1f6fd6, #1554a8);
  border-color: #2f7bd6;
  color: #fff;
  font-weight: 600;
}
</style>
