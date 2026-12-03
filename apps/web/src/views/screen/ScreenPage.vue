<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import HudIcon from '@/components/charts/HudIcon.vue';
import type { CSSProperties } from 'vue';
import { ElMessage } from 'element-plus';
import { useRoute } from 'vue-router';
import { useScreenStore } from '@/stores/screen';
import { renderEngine } from '@/core/render-engine';
import { hideDuplicatePanelTitle } from '@/core/panel-title';
import { themeManager } from '@/core/theme-manager';
import { perfGuard } from '@/core/perf-guard';
import { resolveEffectiveTheme } from '@/core/theme-presets';
import ScreenHeader from '@/components/layout/ScreenHeader.vue';
import ErrorBoundary from '@/components/ErrorBoundary.vue';
import type { ResolvedLayout, ResolvedModule, FreeBounds } from '@/core/render-engine';
import { getFreeBounds } from '@/core/render-engine';
import type { PageConfig, ProjectConfig } from '@ssai/core-schema';

const store = useScreenStore();
const route = useRoute();

/** 低代码拖拽微调（?edit=1 进入编辑模式）：模块可拖动换位置、右下角手柄调大小，保存写回页面配置 */
const editMode = ref(new URLSearchParams(window.location.search).get('edit') === '1');
/** 全屏展示模式（?fullscreen=1，客户交付/导出环境）隐藏编辑入口，保证成品纯净 */
const isFullscreen = ref(new URLSearchParams(window.location.search).get('fullscreen') === '1');
const editingBounds = ref<Record<string, FreeBounds>>({});
/** 拖动/缩放状态 */
const dragging = ref<{ id: string; mode: 'move' | 'resize'; startX: number; startY: number; orig: FreeBounds } | null>(null);
const dragPanelRef = ref<HTMLElement | null>(null);

/** 编辑模式初始化：为所有非 center 模块分配默认 bounds（3 列瀑布排布），进入即可拖 */
function initEditingBounds() {
  if (!editMode.value) return;
  // 以当前 grid 布局的实际渲染位置为基准初始化 bounds（所见即所得：左右下布局保持不变）
  const container = document.querySelector('.screen-body');
  const cr = container?.getBoundingClientRect();
  const list = resolved.value.filter((r) => r.group !== 'center');
  list.forEach((r) => {
    if (editingBounds.value[r.module.id]) return;
    let el: Element | null = null;
    if (cr && cr.width > 0 && cr.height > 0) {
      el = document.querySelector(`.panel[data-module="${CSS.escape(r.module.id)}"]`);
    }
    if (el && cr) {
      const r0 = el.getBoundingClientRect();
      editingBounds.value[r.module.id] = {
        x: +(((r0.left - cr.left) / cr.width) * 100).toFixed(2),
        y: +(((r0.top - cr.top) / cr.height) * 100).toFixed(2),
        w: +((r0.width / cr.width) * 100).toFixed(2),
        h: +((r0.height / cr.height) * 100).toFixed(2),
      };
    } else {
      // DOM 未就绪时兜底：瀑布排布（不阻塞进入编辑）
      const idx = list.findIndex((x) => x.module.id === r.module.id);
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      editingBounds.value[r.module.id] = { x: 2 + col * 32, y: 4 + row * 34, w: 30, h: 30 };
    }
  });
}
onMounted(() => {
  initEditingBounds();
  window.addEventListener('ssai:toggle-edit', onToggleEdit as EventListener);
  // 直链 ?edit=1 进入时同步导航栏按钮文案
  if (editMode.value) window.dispatchEvent(new CustomEvent('ssai:edit-change', { detail: true }));
});

/** 自由布局下当前生效 bounds：编辑态渲染页已合并 editingBounds，直接取配置 */
function boundsOf(r: ResolvedModule): FreeBounds | undefined {
  return getFreeBounds(r.module);
}

import CustomLayoutDialog from './CustomLayoutDialog.vue';
import BaseDragDialog from '@/components/base/BaseDragDialog.vue';
import AiAssistantOverlay from '@/components/ai/AiAssistantOverlay.vue';
import type { GisStation, GisRegion } from '@/components/gis/gis-data';

/** 对齐参考线（编辑模式拖动时显示，吸附其他模块边缘/中心） */
const guideLines = ref<Array<{ axis: 'v' | 'h'; pos: number }>>([]);
/** 自定义布局对话框可见性 */
const customLayoutVisible = ref(false);

/** 地图场站点击联动弹窗：点击地图场站后按页面上下文弹出对应弹窗 */
/** 面板详情弹窗：列表模块的“详情”入口，数据来自同一数据源 */
const detailDialog = ref<{ visible: boolean; title: string; columns: Array<Record<string, unknown>>; rows: Array<Record<string, unknown>>; dataset: string }>({
  visible: false,
  title: '',
  columns: [],
  rows: [],
  dataset: '',
});
function detailRowsOf(r: any): Array<Record<string, unknown>> {
  const raw = r?.source?.data?.value as { list?: unknown[] } | null;
  const list = raw?.list;
  return Array.isArray(list) ? (list as Array<Record<string, unknown>>) : [];
}
function canOpenDetail(r: any): boolean {
  return detailRowsOf(r).length > 0;
}
function openDetail(r: any) {
  const opts = r?.options as { columns?: Array<Record<string, unknown>> } | undefined;
  detailDialog.value = {
    visible: true,
    title: r?.title ?? '详情',
    columns: Array.isArray(opts?.columns) ? opts!.columns! : [],
    rows: detailRowsOf(r),
    dataset: String(r?.dataset ?? r?.module?.dataset ?? 'list'),
  };
}
const detailAdminHref = computed(() => {
  const q = new URLSearchParams(window.location.search);
  const projectId = q.get('projectId');
  if (!projectId) return '';
  const tenantId = q.get('tenantId') ?? 'local-bjgd';
  const pageId = store.currentPage?.id ?? '';
  return `/#/admin/project?tenantId=${encodeURIComponent(tenantId)}&projectId=${encodeURIComponent(projectId)}&tab=records${pageId ? `&pageId=${encodeURIComponent(pageId)}` : ''}`;
});
const mapDialog = ref<{ visible: boolean; station: GisStation | null; mode: 'device' | 'video' | 'info' }>({
  visible: false,
  station: null,
  mode: 'info',
});
const REGION_DESC: Record<string, string> = {
  'rg-neimeng': '内蒙古区域：G6 京藏 / G7 京新等干线途径区域',
  'rg-beijing': '北京区域：核心枢纽与城市环线覆盖区',
  'rg-zhangjiakou': '张家口区域：京藏/京新高速交汇节点',
  'rg-shanxi': '山西区域：G5 京昆等线路延伸区域',
};
function onMapStationClick(station: GisStation) {
  const page = store.currentPage;
  const id = page?.id ?? '';
  // 页面上下文判定：优先取地图模块 options.stationMode，其次按页面 id 语义推断
  const mapRegion = page?.regions.find((r) => /map/i.test(r.id) || /map/i.test(r.component ?? ''));
  const stationMode = (mapRegion?.options as { stationMode?: string } | undefined)?.stationMode;
  let mode: 'device' | 'video' | 'info' = 'info';
  if (stationMode === 'device' || /device|equip|diagnos/i.test(id)) mode = 'device';
  else if (stationMode === 'video' || /video|monitor|camera|visual/i.test(id)) mode = 'video';
  else if (/video/i.test(station.type ?? '')) mode = 'video';
  mapDialog.value = { visible: true, station, mode };
}
function onMapRegionClick(region: GisRegion) {
  ElMessage?.info?.(REGION_DESC[region.id] ?? `${region.name}区域已高亮`);
}
function closeMapDialog() {
  mapDialog.value = { visible: false, station: null, mode: 'info' };
}
/** 拖动/缩放时的实时尺寸（px），用于保证左右两侧宽度一致 */
const dragSize = ref<{ w: number; h: number } | null>(null);

/** 按当前 bounds 换算 px 尺寸并更新标签 */
function updateDragSize(b: FreeBounds) {
  const box = document.querySelector('.screen-body')?.getBoundingClientRect();
  if (box && box.width > 0 && box.height > 0) {
    dragSize.value = { w: Math.round((b.w / 100) * box.width), h: Math.round((b.h / 100) * box.height) };
  }
}

/** 拖拽开始：move=整个面板 / resize=右下角手柄 */
function onDragStart(r: ResolvedModule, mode: 'move' | 'resize', e: MouseEvent) {
  if (!editMode.value) return;
  const orig = boundsOf(r) ?? { x: 0, y: 0, w: 30, h: 40 };
  // 首次进入编辑模式：无 bounds 的模块自动分配默认位置（避免全部叠在左上）
  if (!editingBounds.value[r.module.id]) {
    const idx = resolved.value.findIndex((x) => x.module.id === r.module.id);
    const col = (idx % 3) * 32;
    const row = Math.floor(idx / 3) * 40;
    editingBounds.value[r.module.id] = { x: 2 + col, y: 3 + row, w: 30, h: 38 };
  }
  const b = editingBounds.value[r.module.id] ?? orig;
  dragging.value = { id: r.module.id, mode, startX: e.clientX, startY: e.clientY, orig: { ...b } };
  guideLines.value = [];
  e.preventDefault();
  e.stopPropagation();
}

/** 拖动中：按屏幕比例换算百分比增量（容器坐标近似全屏，1% ≈ 窗口 1%）；移动时吸附对齐 */
function onDragMove(e: MouseEvent) {
  const d = dragging.value;
  if (!d) return;
  const dx = ((e.clientX - d.startX) / window.innerWidth) * 100;
  const dy = ((e.clientY - d.startY) / window.innerHeight) * 100;
  const b = { ...d.orig };
  if (d.mode === 'move') {
    b.x = Math.min(95, Math.max(0, b.x + dx));
    b.y = Math.min(92, Math.max(0, b.y + dy));
    // 对齐吸附：取所有候选中最接近的一对（单点最佳吸附，避免多线同时吸附导致鼠标不听使唤）
    const snap = 0.35;
    const lines: Array<{ axis: 'v' | 'h'; pos: number }> = [];
    const selfV = [b.x, b.x + b.w, b.x + b.w / 2];
    const selfH = [b.y, b.y + b.h, b.y + b.h / 2];
    let bestV: { self: number; other: number } | null = null;
    let bestH: { self: number; other: number } | null = null;
    for (const [id, ob] of Object.entries(editingBounds.value)) {
      if (id === d.id) continue;
      const oV = [ob.x, ob.x + ob.w, ob.x + ob.w / 2];
      const oH = [ob.y, ob.y + ob.h, ob.y + ob.h / 2];
      for (const sv of selfV) {
        for (const ov of oV) {
          const dl = Math.abs(sv - ov);
          if (dl < snap && (!bestV || dl < Math.abs(bestV.self - bestV.other))) bestV = { self: sv, other: ov };
        }
      }
      for (const sv of selfH) {
        for (const oh of oH) {
          const dl = Math.abs(sv - oh);
          if (dl < snap && (!bestH || dl < Math.abs(bestH.self - bestH.other))) bestH = { self: sv, other: oh };
        }
      }
    }
    if (bestV) {
      b.x += bestV.other - bestV.self;
      lines.push({ axis: 'v', pos: +bestV.other.toFixed(2) });
    }
    if (bestH) {
      b.y += bestH.other - bestH.self;
      lines.push({ axis: 'h', pos: +bestH.other.toFixed(2) });
    }
    guideLines.value = lines;
  } else {
    b.w = Math.min(100 - b.x, Math.max(10, b.w + dx));
    b.h = Math.min(100 - b.y, Math.max(8, b.h + dy));
  }
  editingBounds.value[d.id] = b;
  updateDragSize(b);
}

function onDragEnd() {
  dragging.value = null;
  guideLines.value = [];
  dragSize.value = null;
}

/** 保存拖拽结果：把 bounds 写回页面配置并落库 */
async function saveFreeLayout() {
  const page = store.currentPage;
  if (!page) return;
  const regions = page.regions.map((m) => {
    const b = editingBounds.value[m.id];
    if (!b) return { ...m };
    return { ...m, options: { ...(m.options ?? {}), bounds: { x: +b.x.toFixed(2), y: +b.y.toFixed(2), w: +b.w.toFixed(2), h: +b.h.toFixed(2) } } };
  });
  const next = { ...page, regions };
  const q = new URLSearchParams(window.location.search);
  const projectId = q.get('projectId');
  const tenantId = q.get('tenantId') ?? 'local-bjgd';
  if (!projectId) return;
  try {
    const res = await fetch(`/api/configs/pages/${encodeURIComponent(projectId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId, page: next }),
    });
    const r = await res.json();
    if (res.ok) {
      // loadProject 会把 currentPage 重置为第一页（智慧大屏），保存后必须恢复原页面
      const currentId = store.currentPage?.id;
      store.loadProject({
        ...store.project!,
        pages: store.project!.pages.map((p) => (p.id === next.id ? (next as PageConfig) : p)),
      });
      if (currentId) store.switchPage(currentId);
      ElMessage?.success?.(`布局已保存：${r.id}`);
      editMode.value = false;
      editingBounds.value = {};
      syncEditUrl();
      window.dispatchEvent(new CustomEvent('ssai:edit-change', { detail: false }));
    } else {
      ElMessage?.error?.(r.message ?? '保存失败');
    }
  } catch (e) {
    ElMessage?.error?.('保存失败：' + (e as Error).message);
  }
}

window.addEventListener('mousemove', onDragMove as EventListener);
window.addEventListener('mouseup', onDragEnd);

/** 头部菜单当前高亮项：默认首页，点击后若项目内有对应页面则切换 */
const activeMenu = ref('home');
// 直接带 pageId 打开或切页后，头部高亮要跟随当前页的 menuKey
watch(
  () => store.currentPage,
  (p) => {
    const mk = (p as (PageConfig & { menuKey?: string }) | null)?.menuKey;
    if (mk) activeMenu.value = mk;
  },
  { immediate: true },
);
function onMenu(key: string) {
  activeMenu.value = key;
  // 尝试匹配项目内页面：page.menuKey 或 title 含菜单名
  const pages = store.project?.pages ?? [];
  const match =
    pages.find((p) => (p as PageConfig & { menuKey?: string }).menuKey === key) ??
    pages.find((p) => {
      const t = p.title ?? '';
      const map: Record<string, string[]> = {
        run: ['运行监视', '运行'],
        video: ['视频监视', '视频'],
        diagnosis: ['设备诊断', '诊断'],
        security: ['综合安防', '安防'],
        home: ['首页', '总览', '综合管控'],
      };
      return (map[key] ?? []).some((k) => t.includes(k));
    });
  if (match) {
    store.switchPage(match.id);
    // URL 跟着走：刷新 / 分享链接仍停在当前页（hash 路由下只能改 location.search，不能塞进 hash）
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('pageId', match.id);
      window.history.replaceState({}, '', url.toString());
    } catch {
      /* 非标准环境忽略 */
    }
  }
}

/** 演示项目兜底：无 URL 参数（projectId）时用内置示例 */
function loadDemo(): void {
  store.loadProject({
    id: 'proj-demo-a',
    tenantId: 'demo-a',
    name: '演示项目',
    theme: 'pipeline-blue',
    layout: 'screen-main',
    pages: [
      {
        id: 'page-device-diagnosis',
        title: '设备诊断',
        layout: 'screen-main',
        layoutSpec: {
          canvas: { width: 1920, height: 1080, scaleMode: 'scale-fit' },
          grid: { columns: ['360px', '1fr', '360px'], rows: ['1fr', '260px'], gap: 12, padding: 10 },
          zones: {
            'left-top': { col: 1, row: 1, style: { titlebar: true, background: 'rgba(15,34,64,0.85)' } },
            center: { col: 2, row: 1, rowSpan: 2, style: { titlebar: false, background: 'rgba(8,24,48,0.6)' } },
            'right-top': { col: 3, row: 1, style: { titlebar: true, background: 'rgba(15,34,64,0.85)' } },
            'right-bottom': { col: 3, row: 2, style: { titlebar: true, background: 'rgba(15,34,64,0.85)' } },
          },
        },
        regions: [
          { id: 'm1', zone: 'left-top', component: 'DeviceFaultList', title: '设备故障列表', binding: { type: 'rest', url: '/api/faults/list', method: 'GET', poll: 5000 } },
          { id: 'm2', zone: 'center', component: 'PipelineMap', title: '管网 GIS', binding: { type: 'mqtt', topic: 'demo/device/status/#', qos: 0 } },
          { id: 'm3', zone: 'right-top', component: 'ChartBase', title: '故障排名', options: { chartType: 'bar' } },
        ],
      },
    ],
  });
}

/** 从后端拉取项目配置（登录后直达大屏 / 分享链接直达） */
async function loadFromServer(): Promise<boolean> {
  // hash 模式下 ?query 在 # 之外，路由拿不到；从 location.search 兜底解析
  const q = new URLSearchParams(window.location.search);
  const projectId = (route.query.projectId as string) || q.get('projectId') || undefined;
  if (!projectId) return false;
  const tenantId = ((route.query.tenantId as string) || q.get('tenantId') || 'local-bjgd') as string;
  try {
    const res = await fetch(`/api/configs/pages?tenantId=${encodeURIComponent(tenantId)}&projectId=${encodeURIComponent(projectId)}`);
    if (!res.ok) return false;
    const items: Array<{ tenantId: string; projectId: string; page: PageConfig }> = await res.json();
    if (!items.length) return false;
    const pages = items.map((it) => it.page);
    // 项目名来自项目清单（不是首页标题）；老项目清单不存在时回退首页标题
    let projectName = pages[0]?.title ?? projectId;
    let industry: string | undefined;
    let template: string | undefined;
    try {
      const metaRes = await fetch(`/api/studio/projects/${encodeURIComponent(projectId)}?tenantId=${encodeURIComponent(tenantId)}`);
      if (metaRes.ok) {
        const meta = (await metaRes.json()) as { name?: string; industry?: string; template?: string };
        if (meta.name) projectName = meta.name;
        industry = meta.industry;
        template = meta.template;
      }
    } catch {
      /* 老项目无项目清单，沿用首页标题 */
    }
    const project: ProjectConfig = {
      id: projectId,
      tenantId,
      name: projectName,
      industry,
      template,
      theme: (pages[0]?.theme as string) || 'pipeline-blue',
      layout: pages[0]?.layout ?? 'screen-main',
      pages,
    };
    store.loadProject(project);
    // 指定 pageId 时切换到对应页（hash 模式下 query 在 # 之外，从 location.search 兜底）
    const pageId = (route.query.pageId as string) || q.get('pageId') || undefined;
    if (pageId) store.switchPage(pageId);
    return true;
  } catch {
    return false;
  }
}

onMounted(async () => {
  const ok = await loadFromServer();
  if (!ok && !store.project) loadDemo();
});

/** 主题应用：全局选择（顶栏）> 页面 theme（key 或内嵌对象） → CSS 变量 */
function applyPageTheme() {
  const theme = resolveEffectiveTheme(store.currentPage);
  if (theme) themeManager.apply(theme);
}
watch(() => store.currentPage, applyPageTheme, { immediate: true });
onMounted(() => window.addEventListener('ssai:theme-reset', applyPageTheme));
onBeforeUnmount(() => window.removeEventListener('ssai:theme-reset', applyPageTheme));

/**
 * 渲染用页面配置：过滤"未放置"（options.hidden）的组件——组件保留在页面资产里，
 * 但不在布局中渲染；编辑模式下把拖拽中的 bounds 合并进 regions（临时副本），
 * 使渲染引擎的自由定位 / center 铺底 / 分组判断在编辑态与成品态完全一致 ——
 * 编辑时中间地图自动铺底，可在地图上排版其它模块。
 */
const renderPage = computed(() => {
  const page = store.currentPage;
  if (!page) return page;
  const regions = page.regions
    .filter((m) => !(m.options && m.options.hidden))
    .map((m) => {
      const b = editingBounds.value[m.id];
      if (!b) return m;
      return { ...m, options: { ...(m.options ?? {}), bounds: { ...b } } };
    });
  return { ...page, regions };
});

const layout = computed<ResolvedLayout>(() =>
  renderPage.value ? renderEngine.resolveLayout(renderPage.value) : { containerStyle: {}, canvasStyle: {} },
);
const resolved = computed<ResolvedModule[]>(() =>
  renderPage.value ? renderEngine.resolve(renderPage.value) : [],
);

/** 是否自由布局（任一模块带 bounds 或编辑模式已分配默认位置 → 绝对定位浮动） */
const isFree = computed(
  () =>
    resolved.value.some((r) => getFreeBounds(r.module)) ||
    (editMode.value && Object.keys(editingBounds.value).length > 0),
);

// 页面配置异步加载完成后（resolved 就绪）再初始化编辑 bounds
// 页面配置异步加载完成后（resolved 就绪、grid 渲染完成）再按当前位置初始化编辑 bounds
watch(
  resolved,
  () => {
    if (editMode.value && resolved.value.length && !Object.keys(editingBounds.value).length) {
      nextTick(() => initEditingBounds());
    }
  },
  { flush: 'post' },
);
// 点「编辑布局」按钮进入编辑：先读取当前 grid 布局位置，再转自由布局
watch(editMode, (v) => {
  if (v) nextTick(() => initEditingBounds());
});

/** 自定义布局保存：按对话框配置生成 bounds；未放置的组件不删除，标记 hidden 保留在页面资产（可随时加回） */
async function applyCustomLayout(
  payload: {
    bounds: Record<string, { x: number; y: number; w: number; h: number }>;
    keepIds: string[];
    canvasH?: number;
    bottomH?: number;
    zones?: Record<string, string>;
  },
) {
  const page = store.currentPage;
  if (!page) return;
  const regions = page.regions.map((m) => {
    const isCenter = String(m.zone || '').toLowerCase().includes('center');
    const b = payload.bounds[m.id];
    if (!isCenter && !payload.keepIds.includes(m.id)) {
      // 未放置：保留组件，标记隐藏（渲染引擎自动过滤）
      return { ...m, options: { ...(m.options ?? {}), hidden: true } };
    }
    if (!b) {
      // center 或无需 bounds 的模块：保持原样，清除未放置标记
      return { ...m, options: { ...(m.options ?? {}), hidden: false } };
    }
    // 回写 zone：优先采用弹窗推导的最终区域（所见即所得），缺失时按实际位置推导兜底
    const RH = (payload.canvasH ?? 1080) - 56;
    const bottomStartY = ((RH - 15 - (payload.bottomH ?? 200)) / RH) * 100;
    const zone =
      (payload.zones && payload.zones[m.id]) ||
      (b.y >= bottomStartY - 0.5 ? 'bottom' : b.x < 50 ? 'left' : 'right');
    return { ...m, zone, options: { ...(m.options ?? {}), bounds: { x: b.x, y: b.y, w: b.w, h: b.h }, hidden: false } };
  });
  const next = { ...page, regions };
  // 统计布局实际变化数（hidden 状态或 bounds 变化），让"保存后页面没反应"不再困惑
  let changed = 0;
  for (const r of regions) {
    const o = page.regions.find((x) => x.id === r.id);
    if (!o) continue;
    const h1 = !!(o.options?.hidden);
    const h2 = !!(r.options?.hidden);
    const b1 = o.options?.bounds;
    const b2 = (r.options as { bounds?: { x: number; y: number; w: number; h: number } } | undefined)?.bounds;
    if (h1 !== h2 || JSON.stringify(b1) !== JSON.stringify(b2)) changed++;
  }
  const q = new URLSearchParams(window.location.search);
  const projectId = q.get('projectId');
  const tenantId = q.get('tenantId') ?? 'local-bjgd';
  if (!projectId) return;
  try {
    const res = await fetch(`/api/configs/pages/${encodeURIComponent(projectId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId, page: next }),
    });
    const r = await res.json();
    if (res.ok) {
      // loadProject 会把 currentPage 重置为第一页（智慧大屏），保存后必须恢复原页面
      const currentId = store.currentPage?.id;
      store.loadProject({
        ...store.project!,
        pages: store.project!.pages.map((p) => (p.id === next.id ? (next as PageConfig) : p)),
      });
      if (currentId) store.switchPage(currentId);
      if (changed === 0) {
        ElMessage?.info?.(`布局无变化（当前配比与模板一致），未做调整`);
      } else {
        ElMessage?.success?.(`自定义布局已保存：${r.id}（${changed} 个模块布局更新）`);
      }
      editMode.value = false;
      editingBounds.value = {};
      syncEditUrl();
      window.dispatchEvent(new CustomEvent('ssai:edit-change', { detail: false }));
    } else {
      ElMessage?.error?.(r.message ?? '保存失败');
    }
  } catch (e) {
    ElMessage?.error?.('保存失败：' + (e as Error).message);
  }
}

/** 进入编辑模式（导航栏「编辑布局」按钮 / ?edit=1 直链） */
function enterEditMode() {
  editMode.value = true;
  initEditingBounds();
}

/** 退出编辑（丢弃未保存的拖拽调整） */
function exitEditMode() {
  editMode.value = false;
  editingBounds.value = {};
  syncEditUrl();
  window.dispatchEvent(new CustomEvent('ssai:edit-change', { detail: false }));
}

/** 把编辑状态同步到 URL query（?edit=1），刷新/分享后状态保持 */
function syncEditUrl() {
  const q = new URLSearchParams(window.location.search);
  if (editMode.value) q.set('edit', '1');
  else q.delete('edit');
  const qs = q.toString();
  history.replaceState(null, '', (qs ? `?${qs}` : '') + window.location.hash);
}

/** 导航栏「编辑布局」按钮切换事件 */
function onToggleEdit() {
  if (editMode.value) {
    exitEditMode();
  } else {
    enterEditMode();
    syncEditUrl();
    window.dispatchEvent(new CustomEvent('ssai:edit-change', { detail: true }));
  }
}

/** 自由布局面板样式：center 地图始终铺底（无论 layoutSpec 是否定义 center zone），其余模块按 bounds 浮动 */
function freeStyle(r: ResolvedModule): Record<string, string> {
  if (r.group === 'center') {
    return { position: 'absolute', top: '0', left: '0', width: '100%', height: '100%', zIndex: '0' };
  }
  const b = boundsOf(r);
  if (!b) return {};
  return {
    position: 'absolute',
    left: `${b.x}%`,
    top: `${b.y}%`,
    width: `${b.w}%`,
    height: `${b.h}%`,
    zIndex: r.group === 'center' ? '0' : '1',
    cursor: editMode.value && r.group !== 'center' ? 'move' : 'default',
  };
}
/** 地图铺底浮层模式 */
const isOverlay = computed(() => resolved.value.some((r) => r.zoneSpec?.position === 'overlay'));

/** overlay 模式下 group 容器只取绝对定位样式（背景/阴影由每个面板承担） */
function overlayPosition(style: CSSProperties): CSSProperties {
  const { background, border, borderRadius, boxShadow, backdropFilter, padding, ...rest } = style;
  return rest;
}

/** 按容器分组：同一组（left/right/bottom/center）模块在一个容器内堆叠，避免互相覆盖 */
const groups = computed(() => {
  const map = new Map<string, ResolvedModule[]>();
  for (const r of resolved.value) {
    if (!map.has(r.group)) map.set(r.group, []);
    map.get(r.group)!.push(r);
  }
  return Array.from(map.entries()).map(([group, modules]) => ({
    group,
    modules,
    style: isOverlay.value
      ? overlayPosition(modules[0]?.zoneStyle ?? {})
      : (modules[0]?.zoneStyle ?? {}),
    stack: modules[0]?.stack ?? (group === 'bottom' ? 'row' : 'column'),
  }));
});

/** 面板样式：options.height 指定固定高度（flex 不拉伸），未指定则均分容器；
 * 浮层模式合并 zone.style 的半透明背景/边框/阴影，让地图透出。
 * 指标卡在纵向堆叠时按"窄条"处理（真实大屏左列是 KPI 条 + 图表 + 表格），
 * 否则均分会把 3 个数字撑成一整块 300px 高的空面板——这是页面"不真实"的主因之一。 */
const STATCARD_HEIGHT = 108;
function panelStyle(r: ResolvedModule, stack?: string, siblings?: ResolvedModule[]): Record<string, string> {
  const opts = (r.options as { height?: number | string } | undefined) ?? {};
  const st: Record<string, string> = {};
  const h = opts.height;
  if (h) {
    const v = typeof h === 'number' ? `${h}px` : h;
    st.flex = '0 0 auto';
    st.height = v;
  } else if (stack === 'column' && r.module?.component === 'FreeStatCard') {
    st.flex = '0 0 auto';
    // 单值主卡要撑起大数字与装饰，给更高一档；横排指标条维持 108
    st.height = `${(r.options as { layout?: string } | undefined)?.layout === 'hero' ? 176 : STATCARD_HEIGHT}px`;
  } else if (
    stack === 'column' &&
    r.module?.component === 'FreeChart' &&
    // 同列有表格时：图表定高（约四成），把剩余高度留给表格，避免折线图被拉成 600px 高的大空图
    (siblings ?? []).some((m) => m.module?.component === 'FreeTable' && m.module?.id !== r.module?.id)
  ) {
    st.flex = '0 0 auto';
    st.height = '40%';
  }
  if (isOverlay.value && r.zoneSpec?.style) {
    const s = r.zoneSpec.style;
    // 背景只合并 颜色/渐变，保留平台统一模块背景图（le5le）：zone 自定义背景做叠加层，不覆盖 background-image
    if (s.background) {
      if (/gradient/i.test(s.background)) {
        st.backgroundImage = `${s.background}, var(--panel-bg-image, url('/le5le-panel.png'))`;
        st.backgroundSize = `auto, var(--panel-bg-size, cover)`;
      } else {
        st.backgroundColor = s.background;
      }
    }
    if (s.border) st.border = s.border;
    if (s.borderRadius != null) st.borderRadius = `${s.borderRadius}px`;
    if (s.boxShadow) st.boxShadow = s.boxShadow;
    if (s.backdropFilter) st.backdropFilter = s.backdropFilter;
  }
  return st;
}

const disposers: Array<() => void> = [];
function onMountedModule(r: ResolvedModule) {
  if (r.source) disposers.push(r.source.dispose);
  // 组件自带标题栏时隐藏外层重复标题
  hideDuplicatePanelTitle(r.module.id);
}
onMounted(() => {
  perfGuard.start();
  measureViewport();
  nextTick(measureViewport);
  const el = scaleBoxRef.value;
  if (el && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => measureViewport());
    ro.observe(el);
  }
  window.addEventListener('resize', measureViewport);
});

onBeforeUnmount(() => {
  perfGuard.stop();
  ro?.disconnect();
  ro = null;
  window.removeEventListener('resize', measureViewport);
  // 卸载防御：单个资源清理异常不得中断整体卸载（否则页面切换后渲染可能冻结）
  for (const fn of disposers) {
    try { fn(); } catch { /* ignore */ }
  }
  window.removeEventListener('ssai:toggle-edit', onToggleEdit as EventListener);
  window.removeEventListener('mousemove', onDragMove as EventListener);
  window.removeEventListener('mouseup', onDragEnd);
});

/** 画布等比适配（scale-fit）：
 *  设计稿 1920×1080（头部 56 独立），内容区 1920×1024。按可用区域等比缩放，
 *  用 CSS zoom（矢量重排、文字清晰）而不是 transform（放大后发糊）。
 *  这样任何窗口尺寸都看到完整、不变形的整屏，模块不会被拉高后留下大片空白。 */
const scaleBoxRef = ref<HTMLElement | null>(null);
let ro: ResizeObserver | null = null;
/** 头部菜单：优先用页面自带 menu（行业模板已按行业下发），无则交给 ScreenHeader 默认值 */
const pageMenus = computed(() => {
  const m = (store.currentPage as (PageConfig & { menu?: Array<{ key: string; label: string; icon?: string }> }) | null)?.menu;
  return Array.isArray(m) && m.length ? m : undefined;
});

const DESIGN_W = 1920;
const DESIGN_H = 1080;
const viewport = ref({ w: 1920, h: 1080 });
function measureViewport() {
  const el = scaleBoxRef.value;
  if (!el) return;
  viewport.value = { w: el.clientWidth, h: el.clientHeight };
}
const canvasStyle = computed(() => {
  const s = Math.min(viewport.value.w / DESIGN_W, viewport.value.h / DESIGN_H) || 1;
  return {
    width: `${DESIGN_W}px`,
    height: `${DESIGN_H}px`,
    zoom: String(s.toFixed(4)),
    left: `${Math.max(0, (viewport.value.w - DESIGN_W * s) / 2)}px`,
    top: `${Math.max(0, (viewport.value.h - DESIGN_H * s) / 2)}px`,
  };
});

</script>

<template>
  <div class="screen-main">
    <!-- key=当前页面 id：切换页面时强制整树重建，彻底规避动态组件（Cesium 等）卸载异常导致的渲染冻结 -->
    <div :key="store.currentPage?.id ?? 'none'" class="screen-content">
    <!-- 画布层：1920×1080 整屏（含头部）等比缩放，保证任何窗口都看到完整、不变形的大屏 -->
    <div ref="scaleBoxRef" class="scale-box">
      <div class="scale-canvas" :style="canvasStyle">
      <ScreenHeader :title="store.projectName || store.title" :menus="pageMenus" :active-key="activeMenu" @menu="onMenu" />
      <!-- 编辑工具栏（右上角，仅编辑态；入口按钮在导航栏与登录同区） -->
      <div v-if="editMode" class="edit-toolbar">
        <span class="edit-tip">拖拽模块移动 · 右下角手柄调大小 · 或使用自定义布局精确配置</span>
        <el-button size="small" @click="customLayoutVisible = true">自定义布局</el-button>
        <el-button size="small" type="primary" @click="saveFreeLayout">保存布局</el-button>
        <el-button size="small" @click="exitEditMode()">退出编辑</el-button>
      </div>
      <!-- 布局由 layoutSpec 的 CSS Grid 驱动：左右下区域的宽度/高度/样式来自配置 -->
      <div class="screen-body" :style="layout.containerStyle" :class="{ 'free-body': isFree }">
      <!-- 自由布局（低代码拖拽微调）：center 铺底 + 模块按 bounds 绝对定位浮动 -->
      <template v-if="isFree">
        <!-- 编辑模式对齐参考线 -->
        <div
          v-for="(l, li) in guideLines"
          :key="'g' + li"
          class="guide-line"
          :class="l.axis === 'v' ? 'guide-v' : 'guide-h'"
          :style="l.axis === 'v' ? { left: l.pos + '%' } : { top: l.pos + '%' }"
        ></div>
        <section
          v-for="r in resolved"
          :key="r.module.id"
          class="panel free-panel"
          :data-module="r.module.id"
          :class="{ 'overlay-panel': r.group !== 'center' }"
          :style="[panelStyle(r), freeStyle(r)]"
          @mousedown="editMode && r.group !== 'center' ? onDragStart(r, 'move', $event) : null"
        >
          <div v-if="r.group !== 'center' && r.zoneSpec?.style?.titlebar !== false" class="panel-title" :class="`align-${r.zoneSpec?.style?.titleAlign ?? 'left'}`">
            <HudIcon v-if="r.icon?.startsWith('hud:')" :name="r.icon" :size="15" class="panel-title-icon" />
            <SvgIcon v-else-if="r.icon" :icon="r.icon" :size="16" class="panel-title-icon" />
            <span class="panel-title-text">{{ r.title }}</span>
            <button v-if="canOpenDetail(r)" class="panel-title-detail" @click.stop="openDetail(r)">详情 ›</button>
          </div>
          <div class="panel-body">
            <ErrorBoundary :key="`${r.module.id}-${store.currentPage?.id ?? 'x'}`">
              <component
                :is="r.component"
                v-bind="r.options"
                :source="r.source"
                @station-click="onMapStationClick"
                @region-click="onMapRegionClick"
                @vue:mounted="onMountedModule(r)"
              />
            </ErrorBoundary>
          </div>
          <div v-if="editMode && r.group !== 'center'" class="resize-handle" title="拖拽调整大小" @mousedown.stop="onDragStart(r, 'resize', $event)"></div>
          <div v-if="editMode && r.group !== 'center' && dragging?.id === r.module.id && dragSize" class="drag-size-tag">
            {{ dragSize.w }} × {{ dragSize.h }} px
          </div>
        </section>
      </template>
      <!-- 容器型分组：同一组模块在一个容器内堆叠（stack-column 纵向 / stack-row 横向） -->
      <template v-else>
      <section
        v-for="g in groups"
        :key="g.group"
        class="panel-group"
        :class="[`stack-${g.stack}`, `group-${g.group}`]"
        :style="g.style"
      >
        <section
          v-for="r in g.modules"
          :key="r.module.id"
          class="panel"
          :data-module="r.module.id"
          :class="{ 'overlay-panel': isOverlay && g.group !== 'center' }"
          :style="panelStyle(r, g.stack, g.modules)"
        >
          <!-- 地图区（center）恒不显示标题栏；其余区域按配置 -->
          <div v-if="g.group !== 'center' && r.zoneSpec?.style?.titlebar !== false" class="panel-title" :class="`align-${r.zoneSpec?.style?.titleAlign ?? 'left'}`">
            <HudIcon v-if="r.icon?.startsWith('hud:')" :name="r.icon" :size="15" class="panel-title-icon" />
            <SvgIcon v-else-if="r.icon" :icon="r.icon" :size="16" class="panel-title-icon" />
            <span class="panel-title-text">{{ r.title }}</span>
            <button v-if="canOpenDetail(r)" class="panel-title-detail" @click.stop="openDetail(r)">详情 ›</button>
          </div>
          <div class="panel-body">
            <ErrorBoundary :key="`${r.module.id}-${store.currentPage?.id ?? 'x'}`">
              <component
                :is="r.component"
                v-bind="r.options"
                :source="r.source"
                @station-click="onMapStationClick"
                @region-click="onMapRegionClick"
                @vue:mounted="onMountedModule(r)"
              />
            </ErrorBoundary>
          </div>
        </section>
      </section>
      </template>
      </div>
      <!-- AI 数智员工全局浮层：悬浮入口 / 对话面板 / 研判抽屉 / 动作确认 -->
      <AiAssistantOverlay />
      </div>
    </div>
      <!-- 自定义布局对话框 -->
      <CustomLayoutDialog
        v-model="customLayoutVisible"
        :regions="store.currentPage?.regions ?? []"
        @save="applyCustomLayout"
      />
      <!-- 地图场站联动弹窗：按页面上下文展示设备/视频/场站信息 -->
      <BaseDragDialog
        v-if="mapDialog.station"
        v-model:visible="mapDialog.visible"
        :title="`${mapDialog.station.name}${mapDialog.station.type ? ' · ' + mapDialog.station.type : ''}`"
        :styles="{ width: mapDialog.mode === 'info' ? '760px' : '980px', height: mapDialog.mode === 'info' ? 'auto' : '800px' }"
        @handle-close="closeMapDialog"
      >
        <div v-if="mapDialog.mode === 'device'" class="map-dialog-body">
          <div class="map-dialog-head">
            <span>场站设备详情</span>
            <span class="map-dialog-status" :class="'st-' + (mapDialog.station.status ?? 'normal')">
              {{ { normal: '运行正常', warning: '存在告警', fault: '故障/离线' }[mapDialog.station.status ?? 'normal'] }}
            </span>
          </div>
          <div class="map-dialog-desc">场站 {{ mapDialog.station.name }} 接入设备清单：</div>
          <table class="map-dialog-table">
            <thead><tr><th>设备名称</th><th>类型</th><th>状态</th></tr></thead>
            <tbody>
              <tr><td>压力变送器 PT-01</td><td>监测仪表</td><td class="st-normal">正常</td></tr>
              <tr><td>流量计 FM-02</td><td>计量设备</td><td class="st-normal">正常</td></tr>
              <tr><td>阀门执行器 VA-03</td><td>控制设备</td><td :class="(mapDialog.station.status ?? 'normal') === 'fault' ? 'st-fault' : 'st-normal'">运行中</td></tr>
              <tr><td>温度传感器 TT-04</td><td>监测仪表</td><td class="st-normal">正常</td></tr>
            </tbody>
          </table>
        </div>
        <div v-else-if="mapDialog.mode === 'video'" class="map-dialog-body">
          <div class="map-dialog-head">
            <span>场站视频报警</span>
            <span class="map-dialog-status" :class="'st-' + (mapDialog.station.status ?? 'normal')">
              {{ { normal: '视频正常', warning: '有报警', fault: '离线' }[mapDialog.station.status ?? 'normal'] }}
            </span>
          </div>
          <div class="map-dialog-desc">场站 {{ mapDialog.station.name }} 监控通道报警记录：</div>
          <table class="map-dialog-table">
            <thead><tr><th>通道</th><th>位置</th><th>报警类型</th><th>时间</th></tr></thead>
            <tbody>
              <tr><td>CH-01</td><td>入口广场</td><td class="st-warning">车辆拥堵</td><td>10:24:16</td></tr>
              <tr><td>CH-02</td><td>出口车道</td><td class="st-normal">正常</td><td>—</td></tr>
              <tr><td>CH-03</td><td>匝道口</td><td class="st-warning">逆行告警</td><td>10:12:03</td></tr>
              <tr><td>CH-04</td><td>服务区</td><td class="st-normal">正常</td><td>—</td></tr>
            </tbody>
          </table>
        </div>
        <div v-else class="map-dialog-body">
          <div class="map-dialog-head">
            <span>场站信息</span>
            <span class="map-dialog-status" :class="'st-' + (mapDialog.station.status ?? 'normal')">
              {{ { normal: '运行正常', warning: '存在告警', fault: '故障/离线' }[mapDialog.station.status ?? 'normal'] }}
            </span>
          </div>
          <div class="map-dialog-grid">
            <div class="map-dialog-kv"><span>场站名称</span><b>{{ mapDialog.station.name }}</b></div>
            <div class="map-dialog-kv"><span>场站类型</span><b>{{ mapDialog.station.type }}</b></div>
            <div class="map-dialog-kv"><span>经纬度</span><b>{{ mapDialog.station.position?.[0]?.toFixed(3) }}, {{ mapDialog.station.position?.[1]?.toFixed(3) }}</b></div>
            <div class="map-dialog-kv"><span>运行状态</span><b>{{ { normal: '运行正常', warning: '存在告警', fault: '故障/离线' }[mapDialog.station.status ?? 'normal'] }}</b></div>
          </div>
          <div v-if="mapDialog.station.detail" class="map-dialog-detail">
            <div class="map-dialog-detail-title">场站指标</div>
            <div class="map-dialog-grid">
              <template v-for="(v, k) in mapDialog.station.detail" :key="k">
                <div class="map-dialog-kv"><span>{{ k }}</span><b>{{ v }}</b></div>
              </template>
            </div>
          </div>
        </div>
      </BaseDragDialog>
      <!-- 面板详情：点击“详情”后展示同一数据源的明细台账/报警列表 -->
      <BaseDragDialog
        v-if="detailDialog.visible"
        v-model:visible="detailDialog.visible"
        :title="detailDialog.title + ' · 详情'"
        :styles="{ width: '1080px', height: '560px' }"
        @handle-close="detailDialog.visible = false"
      >
        <div class="map-dialog-body">
          <div class="map-dialog-head">
            <span>{{ detailDialog.title }}</span>
            <span class="map-dialog-status st-normal">数据源 {{ detailDialog.dataset === 'list' ? '业务列表' : detailDialog.dataset || '实时' }}</span>
            <a v-if="detailAdminHref" :href="detailAdminHref" class="map-dialog-link">到后台处置 ›</a>
          </div>
          <div class="detail-summary">
            <div><span>记录总数</span><b>{{ detailDialog.rows.length }}</b></div>
            <div><span>字段数</span><b>{{ detailDialog.columns.length || 1 }}</b></div>
            <div><span>数据源</span><b>{{ detailDialog.dataset === 'list' ? '业务列表' : detailDialog.dataset || '实时' }}</b></div>
            <div><span>处置通道</span><b>{{ detailAdminHref ? '后台可处置' : '只读查看' }}</b></div>
          </div>
          <table class="map-dialog-table">
            <thead>
              <tr>
                <th v-for="c in detailDialog.columns" :key="String(c.prop ?? c.label)">{{ c.label ?? c.prop }}</th>
                <th v-if="!detailDialog.columns.length">明细</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, i) in detailDialog.rows" :key="i">
                <template v-if="detailDialog.columns.length">
                  <td v-for="c in detailDialog.columns" :key="String(c.prop ?? c.label)">{{ row[String(c.prop ?? '')] ?? '—' }}</td>
                </template>
                <td v-else>{{ Object.values(row).join(' · ') }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </BaseDragDialog>
    </div>
  </div>
</template>

<style>
/* 大屏通用骨架（由 layoutSpec / screen-main 预设驱动，此处仅公共样式）
   原生自适应布局：容器 100%×100%，grid 百分比模板驱动，文字/图表 1:1 原生渲染（清晰锐利）。 */
.screen-main {
  width: 100%; flex: 1; min-height: 0;
  background: var(--bg, #0a1a33);
  background-image:
    linear-gradient(rgba(57, 214, 246, 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(57, 214, 246, 0.035) 1px, transparent 1px),
    radial-gradient(ellipse at 50% -10%, rgba(38, 120, 220, 0.30), transparent 62%),
    radial-gradient(ellipse at 50% 115%, rgba(20, 92, 190, 0.22), transparent 58%),
    radial-gradient(ellipse at 50% 50%, transparent 52%, rgba(0, 0, 0, 0.38) 100%),
    var(--bg-image-base, linear-gradient(180deg, #0a1a33 0%, #06122a 55%, #040c1e 100%));
  background-size: 44px 44px, 44px 44px, 100% 100%, 100% 100%, 100% 100%, 100% 100%;
  color: var(--text-color, #e6f1ff);
  display: flex; flex-direction: column;
  overflow: hidden;
}
/* 页面内容容器（key 重建区） */
.screen-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
/* 画布层：100%×100% 原生自适应（无 transform 缩放，避免文字发糊） */
.scale-box {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  position: relative;
}
.scale-canvas {
  position: absolute;
  transform-origin: top left;
}
.screen-body { display: grid; height: calc(100% - 62px); min-height: 0; }
/* 自由布局：absolute 容器承载浮动模块（center 铺底 + 模块按 bounds 定位） */
.free-body { position: relative; }
.free-panel { position: absolute; }
/* 编辑模式工具栏 */
.edit-toolbar {
  position: absolute; top: 8px; right: 12px; z-index: 100;
  display: flex; align-items: center; gap: 8px;
  padding: 6px 10px; background: rgba(6, 18, 40, 0.85); border: 1px solid #2f6db5; border-radius: 8px;
}
.edit-tip { color: #9fc0ec; font-size: 12px; }
/* 地图场站联动弹窗 */
.map-dialog-body { padding: 22px 26px 26px; color: #dcecff; font-size: 13px; }
.detail-summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 14px 0 12px; }
.detail-summary > div { padding: 10px 12px; border: 1px solid rgba(100, 187, 255, 0.2); background: rgba(30, 80, 140, 0.18); }
.detail-summary span { display: block; color: #7fa6d6; font-size: 11px; }
.detail-summary b { display: block; margin-top: 4px; color: #d8f2ff; font-size: 15px; }
.map-dialog-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 16px; font-size: 14px; font-weight: 600; color: #bde3ff; }
.map-dialog-status { font-size: 12px; font-weight: 500; padding: 2px 10px; border-radius: 10px; }
.map-dialog-status.st-normal { color: #4AD991; background: rgba(74, 217, 145, 0.14); }
.map-dialog-link { font-size: 12px; font-weight: 500; color: #39d6f6; text-decoration: none; padding: 2px 8px; border: 1px solid rgba(57, 214, 246, 0.35); border-radius: 4px; }
.map-dialog-link:hover { background: rgba(57, 214, 246, 0.12); }
.map-dialog-status.st-warning { color: #FACC15; background: rgba(250, 204, 21, 0.14); }
.map-dialog-status.st-fault { color: #F43F5E; background: rgba(244, 63, 94, 0.14); }
.map-dialog-desc { color: #8fb0d8; margin-bottom: 14px; font-size: 12px; line-height: 1.6; }
.map-dialog-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.map-dialog-table th { text-align: left; padding: 11px 14px; background: rgba(30, 80, 140, 0.35); color: #9fc0ec; font-weight: 500; border-bottom: 1px solid rgba(100, 187, 255, 0.25); white-space: nowrap; }
.map-dialog-table td { padding: 11px 14px; border-bottom: 1px solid rgba(100, 187, 255, 0.12); line-height: 1.5; }
.map-dialog-table { margin-bottom: 2px; }
.map-dialog-table .st-normal { color: #4AD991; }
.map-dialog-table .st-warning { color: #FACC15; }
.map-dialog-table .st-fault { color: #F43F5E; }
.map-dialog-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 24px; margin-top: 10px; }
.map-dialog-kv { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.map-dialog-kv span { font-size: 11px; color: #8fb0d8; }
.map-dialog-kv b { font-size: 13px; color: #e6f4ff; font-weight: 500; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.map-dialog-detail { margin-top: 14px; border-top: 1px solid rgba(100, 187, 255, 0.18); padding-top: 12px; }
.map-dialog-detail-title { font-size: 12px; color: #9fc0ec; margin-bottom: 4px; letter-spacing: 0.5px; }
/* 编辑模式 resize 手柄 */
.resize-handle {
  position: absolute; right: 0; bottom: 0; width: 18px; height: 18px;
  cursor: nwse-resize; z-index: 10;
  background: linear-gradient(135deg, transparent 0 50%, rgba(70, 216, 255, 0.9) 50% 62%, transparent 62%);
  border-top-left-radius: 4px;
}
/* 编辑模式对齐参考线（吸附其他模块边缘/中心） */
.guide-line { position: absolute; pointer-events: none; z-index: 50; background: rgba(70, 216, 255, 0.85); }
.guide-v { top: 0; bottom: 0; width: 1px; }
.guide-h { left: 0; right: 0; height: 1px; }
/* 编辑模式实时尺寸标签（拖动/缩放时显示 px 宽高） */
.drag-size-tag {
  position: absolute; right: 24px; bottom: 6px; z-index: 20;
  padding: 2px 10px; border-radius: 4px;
  background: rgba(10, 30, 60, 0.92); border: 1px solid #2f6db5; color: #46d8ff;
  font-size: 12px; font-weight: 600; white-space: nowrap; pointer-events: none;
}
/* 容器型分组：占一个 grid cell，内部堆叠，同 zone 多模块不再互相覆盖 */
.panel-group {
  display: flex;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.panel-group.stack-column { flex-direction: column; }
.panel-group.stack-row { flex-direction: row; }
.panel-group.stack-column .panel { flex: 1 1 0; min-height: 0; max-height: 100%; }
.panel-group.stack-row .panel { flex: 1 1 0; min-width: 0; max-width: 100%; }
/* 面板：浅一层的玻璃底 + 细描边 + 四角 HUD 角标（参考国家管网/风光储真实系统，
   不再用大圆角+重阴影，那会像"卡片式后台"而不是工业大屏） */
.panel {
  display: flex; flex-direction: column; min-height: 0; min-width: 0;
  position: relative;
  background-color: rgba(9, 24, 48, 0.66);
  background-image:
    linear-gradient(180deg, rgba(20, 48, 92, 0.30) 0%, rgba(5, 14, 30, 0.62) 100%),
    var(--panel-bg-image, url('/le5le-panel.png'));
  background-repeat: no-repeat, no-repeat;
  background-size: 100% 100%, var(--panel-bg-size, cover);
  background-position: center, center;
  border: 1px solid rgba(72, 158, 244, 0.36);
  border-radius: var(--radius, 3px);
  box-shadow:
    inset 0 0 26px rgba(40, 130, 240, 0.10),
    inset 0 1px 0 rgba(160, 220, 255, 0.08),
    0 6px 18px rgba(0, 0, 0, 0.30);
  overflow: hidden;
}
/* 四角角标：左上亮、右下弱，工业 HUD 的惯用手法 */
.panel::before,
.panel::after {
  content: '';
  position: absolute;
  width: 16px; height: 16px;
  pointer-events: none;
  z-index: 3;
}
.panel::before {
  left: -1px; top: -1px;
  border-left: 2px solid rgba(118, 224, 255, 0.92);
  border-top: 2px solid rgba(118, 224, 255, 0.92);
}
.panel::after {
  right: -1px; bottom: -1px;
  border-right: 2px solid rgba(118, 224, 255, 0.62);
  border-bottom: 2px solid rgba(118, 224, 255, 0.62);
}
/* 组件自带 PanelHeader 时，内层不再重复画底/描边，避免"双层边框"发闷 */
.panel :deep(.panel-container) {
  background: transparent;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  backdrop-filter: none;
}
/* 浮层模式：地图铺底，左右/底部面板半透明毛玻璃卡片 + 阴影叠加（背景/阴影优先由 zone.style 内联控制） */
.panel.overlay-panel {
  background-color: rgba(6, 18, 40, 0.45);
  background-image:
    linear-gradient(180deg, rgba(14, 36, 74, 0.25) 0%, rgba(6, 18, 40, 0.55) 100%),
    var(--panel-bg-image, url('/le5le-panel.png'));
  background-repeat: no-repeat, no-repeat;
  background-size: 100% 100%, var(--panel-bg-size, cover);
  background-position: center, center;
  border: 1px solid rgba(56, 120, 190, 0.35);
  box-shadow: inset 0 0 28px rgba(57, 214, 246, 0.06);
  backdrop-filter: blur(3px);
}
/* 标题栏：左侧亮条 + 左亮右隐渐变 + 右端「详情 ›」，对齐参考系统的模块头 */
.panel-title {
  flex: none; height: 38px; padding: 0 66px 0 14px;
  display: flex; align-items: center;
  font-size: 15px; font-weight: 600; letter-spacing: 1.2px;
  color: #e4f4ff;
  text-shadow: 0 0 12px rgba(70, 170, 255, 0.45);
  background: linear-gradient(90deg, rgba(44, 108, 188, 0.42) 0%, rgba(24, 66, 130, 0.20) 42%, rgba(10, 30, 64, 0.03) 100%);
  border-bottom: 1px solid rgba(84, 172, 255, 0.20);
  position: relative;
}
.panel-title-icon { margin-right: 8px; color: #4fd4ff; flex: none; filter: drop-shadow(0 0 5px rgba(79, 212, 255, 0.6)); }
.panel-title::before {
  content: '';
  flex: none;
  width: 4px; height: 15px; margin-right: 10px;
  border-radius: 1px;
  background: linear-gradient(180deg, #7ce9ff 0%, var(--primary, #2f7dff) 100%);
  box-shadow: 0 0 12px color-mix(in srgb, var(--accent, #4fd4ff) 70%, transparent);
}
.panel-title-detail {
  position: absolute;
  right: 12px; top: 50%;
  transform: translateY(-50%);
  padding: 3px 8px;
  border: 1px solid rgba(79, 212, 255, 0.26);
  border-radius: 4px;
  background: rgba(20, 82, 138, 0.30);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0.5px;
  color: #9ed8ff;
  cursor: pointer;
  transition: all 0.18s ease;
}
.panel-title-detail:hover {
  color: #e8f8ff;
  border-color: rgba(79, 212, 255, 0.62);
  background: rgba(32, 118, 186, 0.45);
  box-shadow: 0 0 10px rgba(79, 212, 255, 0.22);
}
.panel-title.align-center { justify-content: center; }
.panel-title.align-center::before { display: none; }

.panel-title.align-right { justify-content: flex-end; }
.panel-title.align-right::before { order: 2; margin: 0 0 0 10px; }

/* 双标题去重：组件自带 PanelHeader / 标记了 data-self-title 时，外层统一标题隐藏 */
.panel.has-own-title > .panel-title { display: none; }
.panel-body { flex: 1; min-height: 0; overflow: hidden; }
</style>
