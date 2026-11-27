<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { resolveLayoutSpec, toGridTemplate, zoneToGridArea } from '@/core/layout-presets';

const projectId = ref('proj-demo-a');
const envs = ref<Array<{ id: string; name: string; description?: string }>>([]);
const buildJson = ref('');

const defaultBuild = {
  devServer: { host: 'http://internal-host:8080', port: 5173, open: true, allowedHosts: ['localhost', 'http://internal-host:8080'] },
  proxy: [
    {
      prefix: '/yapi',
      targets: [{ name: '演示环境', target: 'http://internal-host:8080' }],
      active: '演示环境',
      changeOrigin: true,
      secure: false,
      rewrite: '^/yapi',
    },
  ],
  base: '/',
  build: { outDir: 'dist', chunkSizeWarningLimit: 1048576, sourcemap: false },
  env: { VITE_APP_PORT: '5173', VITE_API_BASE: '/yapi', VITE_CESIUM_BASE_URL: '/libs/cesium/' },
  extras: { cesium: true, pxToViewport: { enabled: true, viewportWidth: 1920, viewportHeight: 1080 } },
};

const pageJson = ref(
  JSON.stringify(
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
          'right-top': { col: 3, row: 1, style: { titlebar: true } },
          'right-bottom': { col: 3, row: 2, style: { titlebar: true } },
        },
      },
      regions: [
        { id: 'm1', zone: 'left-top', component: 'DeviceFaultList', title: '设备故障列表', binding: { type: 'rest', url: '/api/faults/list', poll: 5000 } },
        { id: 'm2', zone: 'center', component: 'PipelineMap', title: '管网 GIS', binding: { type: 'mqtt', topic: 'demo/device/status/#' } },
        { id: 'm3', zone: 'right-top', component: 'ChartBase', title: '故障排名', options: { chartType: 'bar' } },
      ],
    },
    null,
    2,
  ),
);

const preview = ref('');
const previewTitle = ref('');
const envTargets = ref<Array<{ prefix: string; target: string; ws?: boolean }>>([]);
const authEndpoints = ref<Array<{ name: string; method: string; path: string; url: string; noToken?: boolean }>>([]);
const authEnvName = ref('');
const activeTab = ref('build');

/* ---------- P1 · 行业模板库（一键创建项目） ---------- */
interface IndustryTpl {
  key: string;
  name: string;
  industry: string[];
  theme: string;
  layout: string;
  ratio: string;
  description: string;
  projectName: string;
  menu: Array<{ key: string; label: string }>;
  builtin?: boolean;
}
const industryTemplates = ref<IndustryTpl[]>([]);
const selectedTpl = ref<IndustryTpl | null>(null);
const creatingTpl = ref(false);

async function loadIndustryTemplates() {
  try {
    const r = await api('/api/assets/industry-templates');
    if (Array.isArray(r)) industryTemplates.value = r as IndustryTpl[];
  } catch {
    /* 后端未就绪时静默 */
  }
}
onMounted(() => {
  loadEnvs();
  loadIndustryTemplates();
});
function pickTpl(t: IndustryTpl) {
  selectedTpl.value = t;
}
/** 一键创建项目：用行业模板首页骨架写入新项目，并跳转预览 */
async function createFromTpl() {
  const t = selectedTpl.value;
  if (!t) {
    ElMessage.warning('请先选择一个行业模板');
    return;
  }
  creatingTpl.value = true;
  let lastRes: { id?: string; ok?: boolean; message?: string } | undefined;
  try {
    // 1) 从内置目录取完整模板（含首页 regions）——后端目录接口只返回摘要
    const dir = await api('/api/assets/industry-templates/full');
    const full = (Array.isArray(dir) ? dir : []).find((x: Record<string, unknown>) => x.key === t.key);
    const regions = full?.home?.regions ?? [];
    if (!regions.length) throw new Error('模板首页骨架为空');
    const projectId = `proj-${t.key}-${Date.now().toString(36).slice(-6)}`;
    const mapRegions = (list: Array<Record<string, unknown>>) =>
      list.map((r) => ({ id: r.id, zone: r.zone, component: r.component, title: r.title, options: r.options ?? {} }));
    // 首页 + 二级页（模板给出 subPages 时一并创建，菜单才能真的切页）
    const subPages = (full?.subPages as Array<{ menuKey: string; title: string; layout?: string; regions?: Array<Record<string, unknown>> }>) ?? [];
    const pageDefs = [
      { key: 'home', title: String(full?.home?.title ?? '首页总览'), layout: t.layout || 'screen-main', regions },
      ...subPages.map((sp) => ({ key: sp.menuKey, title: sp.title, layout: sp.layout || t.layout || 'screen-main', regions: sp.regions ?? [] })),
    ];
    let firstPageId = '';
    for (const def of pageDefs) {
      if (!def.regions.length) continue;
      const page = {
        id: `page-${t.key}-${def.key}`,
        title: t.projectName + ' · ' + def.title,
        menuKey: def.key,
        layout: def.layout,
        theme: t.theme || 'pipeline-blue',
        // 行业模板自带头部菜单（不同行业不应都是「首页/运行监视/视频监视/设备诊断/综合安防」）
        menu: (full?.menu as Array<{ key: string; label: string }>) ?? [],
        options: { layoutRatio: t.ratio },
        regions: mapRegions(def.regions),
      };
      const r = await api(`/api/configs/pages/${encodeURIComponent(projectId)}`, {
        method: 'POST',
        body: JSON.stringify({ tenantId: 'local-bjgd', page }),
      });
      if (!firstPageId) firstPageId = page.id;
      lastRes = r as { id?: string; ok?: boolean; message?: string };
      if (!lastRes?.id && lastRes?.ok === false) throw new Error(lastRes.message ?? '保存失败');
    }
    // 后端成功返回 { id: 'projectId:pageId' }，没有 ok 字段；
    // 之前用 !r.ok 判定 → undefined 被当成失败，项目其实已创建，却提示「创建失败：undefined」且不再跳转预览。
    ElMessage.success(`「${t.name}」项目已创建：${projectId}（${pageDefs.length} 页），正在打开大屏预览`);
    window.open(`/?tenantId=local-bjgd&projectId=${projectId}&pageId=${encodeURIComponent(firstPageId)}#/`, '_blank');
  } catch (e) {
    ElMessage.error('创建失败：' + (e as Error).message);
  } finally {
    creatingTpl.value = false;
  }
}

/** 主题色预览（与 THEME_PRESETS 主色保持一致，供卡片展示） */
const THEME_COLORS: Record<string, string> = {
  'pipeline-blue': 'linear-gradient(135deg,#071B38,#0A2C5B)',
  'tech-blue': 'linear-gradient(135deg,#0B1F3A,#12407F)',
  'emerald-tech': 'linear-gradient(135deg,#062B22,#0E5C46)',
  'aurora-purple': 'linear-gradient(135deg,#1B1035,#3B1D6E)',
  'city-blue': 'linear-gradient(135deg,#082A4A,#1A5FB4)',
  'traffic-blue': 'linear-gradient(135deg,#082A4A,#1A5FB4)',
  'water-cyan': 'linear-gradient(135deg,#052E3A,#0E7C8C)',
  'agri-green': 'linear-gradient(135deg,#0A2E1A,#1E7A3C)',
  'iot-cyan': 'linear-gradient(135deg,#052A33,#0E7287)',
  'power-amber': 'linear-gradient(135deg,#2A1D05,#7A520E)',
  'factory-steel': 'linear-gradient(135deg,#14161A,#3A4658)',
};
function themeBg(theme: string) {
  return THEME_COLORS[theme] ?? 'linear-gradient(135deg,#071B38,#0A2C5B)';
}

/* ---------- P2 · 交付导出（一键打包部署） ---------- */
const deliveryMode = ref('docker');
const deliveryEnv = ref('');
const delivering = ref(false);
interface DeliveryResult {
  mode?: string;
  env?: string;
  pageCount?: number;
  fileCount?: number;
  zipPath?: string;
  downloadUrl?: string;
  summary?: { contents?: string[] };
}
const deliveryResult = ref<DeliveryResult | null>(null);

async function createDelivery() {
  if (!deliveryEnv.value) {
    ElMessage.warning('请先选择部署环境');
    return;
  }
  delivering.value = true;
  deliveryResult.value = null;
  try {
    const r = await api(`/api/configs/delivery/${projectId.value}`, {
      method: 'POST',
      body: JSON.stringify({ tenantId: '*', env: deliveryEnv.value, mode: deliveryMode.value }),
    });
    if (!r.ok) throw new Error(r.message);
    deliveryResult.value = r;
    ElMessage.success(`交付包生成成功（${r.mode} · ${r.env}）`);
  } catch (e) {
    ElMessage.error('生成交付包失败：' + (e as Error).message);
  } finally {
    delivering.value = false;
  }
}

function downloadDelivery() {
  const url = (deliveryResult.value?.downloadUrl as string) ?? '';
  if (!url) {
    ElMessage.warning('请先生成交付包');
    return;
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = `${projectId.value}-screen.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function api(path: string, opts: RequestInit = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadEnvs() {
  try {
    const data = await api(`/api/configs/build/${projectId.value}/envs`);
    envs.value = data.map((e: any) => ({ id: e.id, name: e.name, description: e.description }));
  } catch (e) {
    ElMessage.error('加载环境资产失败：' + (e as Error).message);
  }
}

async function buildFromEnv(env: string) {
  try {
    const r = await api(`/api/configs/build/${projectId.value}/from-env`, {
      method: 'POST',
      body: JSON.stringify({ tenantId: '*', env }),
    });
    if (!r.ok) throw new Error(r.message);
    buildJson.value = JSON.stringify(r.build, null, 2);
    envTargets.value = r.build.proxy.map((p: any) => ({
      prefix: p.prefix,
      target: p.targets[0]?.target,
      ws: p.ws,
    }));
    // 同一登录接口、服务随环境切换：一并解析登录/鉴权端点
    if (r.auth?.endpoints) {
      authEndpoints.value = r.auth.endpoints;
      authEnvName.value = env;
    }
    ElMessage.success(`已从环境「${env}」一键生成 BuildConfig (v${r.version})`);
  } catch (e) {
    ElMessage.error((e as Error).message);
  }
}

async function previewVite() {
  try {
    const build = JSON.parse(buildJson.value);
    const r = await api('/api/configs/vite-config/generate', {
      method: 'POST',
      body: JSON.stringify({ build }),
    });
    previewTitle.value = 'vite.config.js（预览）';
    preview.value = r.content;
  } catch (e) {
    ElMessage.error('预览失败：' + (e as Error).message);
  }
}

async function saveBuild() {
  try {
    const build = JSON.parse(buildJson.value);
    const r = await api(`/api/configs/build/${projectId.value}`, {
      method: 'POST',
      body: JSON.stringify({ tenantId: '*', build }),
    });
    ElMessage.success(`BuildConfig 已保存 (v${r.version})`);
  } catch (e) {
    ElMessage.error('保存失败：' + (e as Error).message);
  }
}

async function generateFiles() {
  try {
    const r = await api(`/api/configs/build/${projectId.value}/generate?tenantId=*`);
    const files = r.files;
    previewTitle.value = '生成落盘文件（vite.config.js + .env）';
    preview.value = [
      '// ===== vite.config.js =====',
      files['vite.config.js'],
      '',
      '// ===== .env =====',
      files['.env'],
    ].join('\n');
  } catch (e) {
    ElMessage.error('生成失败：' + (e as Error).message);
  }
}

async function savePage() {
  try {
    const page = JSON.parse(pageJson.value);
    const r = await api(`/api/configs/pages/${projectId.value}`, {
      method: 'POST',
      body: JSON.stringify({ tenantId: '*', page }),
    });
    ElMessage.success(`页面配置已校验并保存：${r.id}`);
  } catch (e) {
    ElMessage.error('页面配置校验失败：' + (e as Error).message);
  }
}

// ---- 布局预览 ----
const layoutSpec = computed(() => {
  try {
    const page = JSON.parse(pageJson.value);
    // 传参修正：第一参是布局模板 key，第二参才是 layoutSpec 覆盖；之前只传了 spec → 落到默认单列预设
    return resolveLayoutSpec(page.layout, page.layoutSpec);
  } catch {
    return resolveLayoutSpec(undefined);
  }
});
const containerStyle = computed(() => ({
  display: 'grid',
  gridTemplateColumns: toGridTemplate(layoutSpec.value.grid.columns),
  gridTemplateRows: toGridTemplate(layoutSpec.value.grid.rows),
  gap: `${layoutSpec.value.grid.gap}px`,
  padding: `${layoutSpec.value.grid.padding}px`,
}));
const zoneKeys = computed(() => Object.keys(layoutSpec.value.zones ?? {}));

/** 布局预览定位：overlay 浮层预设（地图铺底）按 anchor 还原左右下浮层比例，
 *  容器型预设（整页内容/抽屉）才走 grid-area。之前一律用 gridArea → 四个 zone 全叠在 1/1。 */
function zonePreviewStyle(z: unknown): Record<string, string> {
  const zone = z as {
    col: number;
    row: number;
    rowSpan?: number;
    colSpan?: number;
    position?: string;
    overlay?: { anchor?: string; width?: string; left?: string; top?: string; right?: string; bottom?: string; height?: string };
  };
  if (zone.position === 'overlay') {
    const o = zone.overlay ?? {};
    const st: Record<string, string> = { position: 'absolute', zIndex: o.anchor === 'full' ? '0' : '1' };
    if (o.anchor === 'full') {
      st.inset = '0';
    } else if (o.anchor === 'left') {
      st.left = '0';
      st.top = '0';
      st.bottom = '0';
      st.width = o.width ?? '27.6%';
    } else if (o.anchor === 'right') {
      st.right = '0';
      st.top = '0';
      st.bottom = '0';
      st.width = o.width ?? '27.6%';
    } else if (o.anchor === 'bottom') {
      st.bottom = '0';
      st.left = o.left ?? '27.6%';
      st.width = o.width ?? '44.8%';
    }
    if (o.top) st.top = o.top;
    if (o.bottom) st.bottom = o.bottom;
    if (o.height) st.height = o.height;
    return st;
  }
  return { gridArea: zoneToGridArea(zone) };
}

function zoneLabel(z: { col: number; row: number; rowSpan?: number; colSpan?: number }): string {
  const span = z.colSpan && z.colSpan > 1 ? ` 跨${z.colSpan}列` : z.rowSpan && z.rowSpan > 1 ? ` 跨${z.rowSpan}行` : '';
  return `(${z.col},${z.row})${span}`;
}

onMounted(() => {
  buildJson.value = JSON.stringify(defaultBuild, null, 2);
  loadEnvs();
  loadPages();
  loadProviders();
  loadIndustryTemplates();
});

/* ---------- ④ 版本管理（项目级快照 + 一键回滚） ---------- */
const projectPages = ref<Array<{ tenantId: string; projectId: string; page: { id: string; title?: string; menuKey?: string } }>>([]);
const versionsMap = ref<Record<string, Array<{ v: number; at: string; note?: string }>>>({});
const versionLoading = ref<Record<string, boolean>>({});
const rollbacking = ref<Record<string, boolean>>({});

async function loadPages() {
  try {
    const data = await api(`/api/configs/pages?tenantId=local-bjgd&projectId=${projectId.value}`);
    projectPages.value = data as any;
  } catch (e) {
    ElMessage.error('加载页面失败：' + (e as Error).message);
  }
}

async function loadVersions(pageId: string) {
  versionLoading.value[pageId] = true;
  try {
    const r = await api(`/api/configs/pages/${projectId.value}/versions?tenantId=local-bjgd&pageId=${pageId}`);
    versionsMap.value[pageId] = r.versions ?? [];
  } catch (e) {
    ElMessage.error('加载版本失败：' + (e as Error).message);
  } finally {
    versionLoading.value[pageId] = false;
  }
}

async function rollback(pageId: string, version: number) {
  rollbacking.value[`${pageId}:${version}`] = true;
  try {
    const r = await api(`/api/configs/pages/${projectId.value}/rollback`, {
      method: 'POST',
      body: JSON.stringify({ tenantId: 'local-bjgd', pageId, version }),
    });
    if (!r.ok) throw new Error(r.message);
    ElMessage.success(`已回滚到 v${version}（当前 v${r.version}）`);
    await loadVersions(pageId);
  } catch (e) {
    ElMessage.error('回滚失败：' + (e as Error).message);
  } finally {
    rollbacking.value[`${pageId}:${version}`] = false;
  }
}

/* ---------- ⑤ 多模型对比（同一需求跑豆包/Kimi，按评分采纳） ---------- */
const providerList = ref<Array<{ name: string; available: boolean; fallbackReason?: string }>>([]);
const compareInput = ref('');
const compareProviders = ref<string[]>(['doubao', 'kimi']);
const comparing = ref(false);
interface CompareResult {
  provider: string;
  ok?: boolean;
  score?: number;
  pass?: boolean;
  error?: string;
  pageId?: string;
  issues?: Array<{ severity: string; message: string }>;
}
const compareResults = ref<CompareResult[] | null>(null);

async function loadProviders() {
  try {
    const r = await api('/api/agent/providers', { method: 'POST' });
    providerList.value = r.providers ?? [];
    compareProviders.value = providerList.value.filter((p) => p.available && p.name !== 'mock').map((p) => p.name);
  } catch {
    /* ignore */
  }
}

async function runCompare() {
  if (!compareInput.value.trim()) {
    ElMessage.warning('请输入需求描述');
    return;
  }
  if (!compareProviders.value.length) {
    ElMessage.warning('请至少选择一个模型');
    return;
  }
  comparing.value = true;
  compareResults.value = null;
  try {
    const r = await api('/api/agent/compare', {
      method: 'POST',
      body: JSON.stringify({
        tenantId: 'local-bjgd',
        userId: 'workbench',
        projectId: projectId.value,
        sessionId: `cmp-${Date.now()}`,
        input: compareInput.value,
        workspaceDir: '/tmp',
        providers: compareProviders.value,
      }),
    });
    if (!r.ok) throw new Error('对比失败');
    compareResults.value = r.results;
    ElMessage.success('多模型对比完成');
  } catch (e) {
    ElMessage.error('对比失败：' + (e as Error).message);
  } finally {
    comparing.value = false;
  }
}

/* ---------- ⑥ 拖拽微调（低代码编辑入口） ---------- */
function openDragEditor() {
  window.open(`/?tenantId=local-bjgd&projectId=${projectId.value}&edit=1#/`, '_blank');
}
</script>

<template>
  <div class="workbench">
    <el-tabs v-model="activeTab" class="wb-tabs">
      <!-- Tab 1：工程配置 -->
      <el-tab-pane label="① 工程配置（vite 服务器/代理）" name="build">
        <div class="wb-row">
          <div class="wb-main">
            <div class="toolbar">
              <el-input v-model="projectId" style="width: 180px" placeholder="项目 ID" />
              <el-select placeholder="选择环境 → 一键生成 BuildConfig" style="width: 260px" @change="buildFromEnv">
                <el-option v-for="e in envs" :key="e.id" :label="`${e.name}${e.description ? ' · ' + e.description : ''}`" :value="e.name" />
              </el-select>
              <el-button type="primary" @click="previewVite">预览 vite.config.js</el-button>
              <el-button @click="saveBuild">保存确认</el-button>
              <el-button @click="generateFiles">生成落盘文件</el-button>
            </div>

            <div class="cols">
              <div class="col-editor">
                <div class="sec-title">BuildConfig（AI 生成 / 编辑）</div>
                <el-input v-model="buildJson" type="textarea" :rows="18" class="code-area" spellcheck="false" />
              </div>
              <div class="col-preview">
                <div class="sec-title">{{ previewTitle || '预览 / 落盘输出' }}</div>
                <pre class="code-out">{{ preview || '（点击「预览」或「生成落盘文件」查看）' }}</pre>
              </div>
            </div>
          </div>
        </div>

        <div class="env-table" v-if="envTargets.length">
          <div class="sec-title">当前 BuildConfig 代理目标（来自环境资产库）</div>
          <el-table :data="envTargets" size="small" border>
            <el-table-column prop="prefix" label="前缀" width="160" />
            <el-table-column prop="target" label="target" />
            <el-table-column prop="ws" label="WebSocket" width="100">
              <template #default="{ row }"><el-tag v-if="row.ws" type="warning">ws</el-tag></template>
            </el-table-column>
          </el-table>
        </div>

        <div class="env-table" v-if="authEndpoints.length">
          <div class="sec-title">统一登录端点（同一接口契约 · 服务随「{{ authEnvName }}」切换）</div>
          <el-table :data="authEndpoints" size="small" border>
            <el-table-column prop="name" label="接口" width="150" />
            <el-table-column prop="method" label="方法" width="70" />
            <el-table-column prop="url" label="地址（随环境解析）" />
            <el-table-column prop="noToken" label="免Token" width="80">
              <template #default="{ row }"><el-tag v-if="row.noToken" type="info">noToken</el-tag></template>
            </el-table-column>
          </el-table>
        </div>
      </el-tab-pane>

      <!-- Tab 2：布局设计 -->
      <el-tab-pane label="② 布局设计（区域宽度/大小/样式）" name="layout">
        <div class="cols">
          <div class="col-editor">
            <div class="sec-title">页面配置（PageConfig + layoutSpec）</div>
            <el-input v-model="pageJson" type="textarea" :rows="18" class="code-area" spellcheck="false" />
            <div class="toolbar" style="margin-top: 8px">
              <el-button type="primary" @click="savePage">校验并保存页面配置</el-button>
            </div>
          </div>
          <div class="col-preview">
            <div class="sec-title">布局预览（由 layoutSpec 驱动）</div>
            <div class="grid-canvas" :style="containerStyle">
              <div
                v-for="k in zoneKeys"
                :key="k"
                class="zone-box"
                :style="[{ background: layoutSpec.zones![k].style?.background ?? 'rgba(15,34,64,0.85)' }, zonePreviewStyle(layoutSpec.zones![k])]"
              >
                <div class="zone-name">{{ k }} <span class="zone-pos">{{ zoneLabel(layoutSpec.zones![k]) }}</span></div>
              </div>
            </div>
            <div class="legend">
              <div><b>画布：</b>{{ layoutSpec.canvas.width }} × {{ layoutSpec.canvas.height }}（{{ layoutSpec.canvas.scaleMode }}）</div>
              <div><b>列：</b>{{ layoutSpec.grid.columns.join(' | ') }}</div>
              <div><b>行：</b>{{ layoutSpec.grid.rows.join(' | ') }}</div>
              <div><b>间距：</b>{{ layoutSpec.grid.gap }}px · 内边距 {{ layoutSpec.grid.padding }}px</div>
              <div class="tip">左右下区域的位置(col,row)、跨行列、宽度高度、背景边框标题栏都由 layoutSpec.zones 定义——改配置即改版式，AI 生成页面时一并产出。</div>
            </div>
          </div>
        </div>
      </el-tab-pane>

      <!-- Tab 3：交付导出（一键打包部署） -->
      <el-tab-pane label="③ 交付导出（一键打包部署）" name="delivery">
        <div class="toolbar">
          <el-input v-model="projectId" style="width: 180px" placeholder="项目 ID" />
          <el-select v-model="deliveryEnv" placeholder="选择部署环境" style="width: 230px">
            <el-option v-for="e in envs" :key="e.id" :label="`${e.name}${e.description ? ' · ' + e.description : ''}`" :value="e.name" />
          </el-select>
          <el-radio-group v-model="deliveryMode">
            <el-radio-button value="docker">Docker 部署包</el-radio-button>
            <el-radio-button value="windows">Windows 部署包</el-radio-button>
            <el-radio-button value="source">源码工程</el-radio-button>
          </el-radio-group>
          <el-button type="primary" :loading="delivering" @click="createDelivery">一键生成交付包</el-button>
          <el-button v-if="deliveryResult" @click="downloadDelivery">下载 zip</el-button>
        </div>

        <div v-if="deliveryResult" class="delivery-result">
          <div class="sec-title">交付包已生成</div>
          <ul>
            <li><b>模式：</b>{{ deliveryResult.mode }} · <b>环境：</b>{{ deliveryResult.env }} · <b>页面数：</b>{{ deliveryResult.pageCount }} · <b>文件数：</b>{{ deliveryResult.fileCount }}</li>
            <li><b>位置：</b><code>{{ deliveryResult.zipPath }}</code></li>
            <li v-if="deliveryResult.summary?.contents"><b>内容：</b>{{ (deliveryResult.summary.contents as string[]).join('、') }}</li>
          </ul>
        </div>

        <div class="tip" style="margin-top: 10px">
          <b>部署方式：</b>
          Docker 包（含 Dockerfile / nginx.conf / docker-compose.yml）解压后 <code>docker compose up -d --build</code> 即可，nginx 已按所选环境反代后端接口；
          Windows 包解压后依次运行 <code>build.bat</code> → <code>deploy.bat</code>（含 nginx-windows.conf 与详细部署说明）；
          源码工程适合二次开发。
        </div>
      </el-tab-pane>

      <!-- Tab 4：版本管理（项目级快照 + 一键回滚） -->
      <el-tab-pane label="④ 版本管理（快照/回滚）" name="versions">
        <div class="toolbar">
          <el-input v-model="projectId" style="width: 180px" placeholder="项目 ID" />
          <el-button type="primary" @click="loadPages">加载项目页面</el-button>
          <span class="tip">每次 AI 保存页面自动快照上一版（最多 10 条），可一键回滚。</span>
        </div>
        <div v-if="projectPages.length" class="version-list">
          <div v-for="p in projectPages" :key="p.page.id" class="version-item">
            <div class="version-head">
              <b>{{ p.page.title ?? p.page.id }}</b>
              <span class="tip">菜单：{{ p.page.menuKey ?? '-' }} · {{ p.page.id }}</span>
              <el-button size="small" :loading="versionLoading[p.page.id]" @click="loadVersions(p.page.id)">查看版本</el-button>
            </div>
            <div v-if="versionsMap[p.page.id]?.length" class="version-rows">
              <div v-for="v in versionsMap[p.page.id]" :key="v.v" class="version-row">
                <span class="tag-v">v{{ v.v }}</span>
                <span class="tip">{{ v.note ?? '' }}{{ v.at ? ' · ' + new Date(v.at).toLocaleString() : '' }}</span>
                <el-button size="small" type="warning" :loading="rollbacking[`${p.page.id}:${v.v}`]" @click="rollback(p.page.id, v.v)">回滚</el-button>
              </div>
            </div>
          </div>
        </div>
        <div v-else class="tip" style="margin-top: 10px">暂无页面（先让 AI 生成页面，或在 ② 布局设计保存页面配置）。</div>
      </el-tab-pane>

      <!-- Tab 5：多模型对比（同一需求跑豆包/Kimi，按评分采纳） -->
      <el-tab-pane label="⑤ 多模型对比（豆包 vs Kimi）" name="compare">
        <div class="toolbar">
          <el-input v-model="projectId" style="width: 180px" placeholder="项目 ID" />
          <el-checkbox-group v-model="compareProviders">
            <el-checkbox v-for="p in providerList" :key="p.name" :value="p.name" :disabled="!p.available">
              {{ p.name }}<span v-if="p.fallbackReason" class="tip">（{{ p.fallbackReason }}）</span>
            </el-checkbox>
          </el-checkbox-group>
        </div>
        <div class="cols">
          <div class="col-editor">
            <div class="sec-title">需求描述（同一需求分别交给多个模型装配）</div>
            <el-input v-model="compareInput" type="textarea" :rows="6" placeholder="例：做一个智慧交通总览大屏，左侧车流量指标与拥堵排行，中间路网地图，右侧实时事件列表与车流趋势" />
            <div class="toolbar" style="margin-top: 8px">
              <el-button type="primary" :loading="comparing" @click="runCompare">开始对比</el-button>
            </div>
          </div>
          <div class="col-preview">
            <div class="sec-title">对比结果（自检评分：满分 100）</div>
            <div v-if="compareResults" class="compare-results">
              <div v-for="r in compareResults" :key="String(r.provider)" class="compare-card" :class="{ best: r.score === Math.max(...compareResults.map((x) => Number(x.score ?? 0))) }">
                <div class="compare-head">
                  <b>{{ r.provider }}</b>
                  <el-tag :type="r.ok ? 'success' : 'danger'" size="small">{{ r.ok ? `已生成 · 评分 ${r.score ?? '-'}` : '失败' }}</el-tag>
                  <el-tag v-if="r.pass === true" size="small" type="primary">自检通过</el-tag>
                </div>
                <div v-if="r.error" class="compare-err">{{ r.error }}</div>
                <div v-if="r.pageId" class="compare-page">已落库页面：<code>{{ r.pageId }}</code>（左侧预览 / 分享链接可直接查看）</div>
                <div v-if="r.issues?.length" class="compare-issues">
                  <div v-for="(it, i) in r.issues" :key="i" class="issue"><span class="sev">{{ it.severity }}</span>{{ it.message }}</div>
                </div>
              </div>
            </div>
            <div v-else class="tip">选择模型并输入需求后开始对比；每个模型独立会话装配，返回各自页面配置与自检评分，得分高者可优先采用。</div>
          </div>
        </div>
      </el-tab-pane>

      <!-- Tab 6：拖拽微调（低代码编辑） -->
      <el-tab-pane label="⑥ 拖拽微调（低代码编辑）" name="drag">
        <div class="toolbar">
          <el-input v-model="projectId" style="width: 180px" placeholder="项目 ID" />
          <el-button type="primary" @click="openDragEditor">打开拖拽编辑器（新窗口）</el-button>
        </div>
        <div class="delivery-result" style="margin-top: 10px">
          <b>使用方式：</b>
          <ol style="margin: 8px 0 0 18px; line-height: 1.9">
            <li>打开后进入该项目的首屏大屏（如已登录则直接显示）；</li>
            <li>页面右上出现「拖拽模块移动 · 右下角手柄调大小」工具栏；</li>
            <li>按住任意模块标题栏拖动换位置，拖右下角手柄调整大小；</li>
            <li>点击「保存布局」→ 位置/大小以百分比写回页面配置（自由定位模式，地图始终铺底），预览与导出工程同步生效。</li>
          </ol>
        </div>
      </el-tab-pane>
      <!-- Tab 7：行业模板库 -->
      <el-tab-pane label="⑦ 行业模板库（一键创建项目）" name="industry">
        <div class="tpl-toolbar">
          <div class="tpl-tip">内置 {{ industryTemplates.length }} 大行业模板骨架；AI 生成的新项目可在对话中一键沉淀为行业模板，这里自动出现</div>
          <el-button type="primary" :disabled="!selectedTpl" :loading="creatingTpl" @click="createFromTpl">
            {{ selectedTpl ? `一键创建「${selectedTpl.name}」项目` : '先选择左侧行业模板' }}
          </el-button>
        </div>
        <div class="tpl-cols">
          <div class="tpl-list">
            <div
              v-for="t in industryTemplates"
              :key="t.key"
              class="tpl-card"
              :class="{ active: selectedTpl?.key === t.key }"
              @click="pickTpl(t)"
            >
              <div class="tpl-head">
                <span class="tpl-name">{{ t.name }}</span>
                <span class="tpl-ratio">{{ t.ratio }}</span>
              </div>
              <div class="tpl-desc">{{ t.description }}</div>
              <div class="tpl-meta">
                <el-tag v-for="i in (t.industry || []).slice(0, 3)" :key="i" size="small" effect="plain" class="tpl-tag">{{ i }}</el-tag>
              </div>
              <div class="tpl-menu">
                <span v-for="m in (t.menu || [])" :key="m.key" class="menu-chip">{{ m.label }}</span>
              </div>
            </div>
            <el-empty v-if="!industryTemplates.length" description="行业模板加载中…" :image-size="60" />
          </div>
          <div class="tpl-detail">
            <template v-if="selectedTpl">
              <div class="detail-title">{{ selectedTpl.name }}</div>
              <div class="detail-grid">
                <div class="kv"><span>主题</span><b>{{ selectedTpl.theme }}</b></div>
                <div class="kv"><span>布局</span><b>{{ selectedTpl.layout }}</b></div>
                <div class="kv"><span>配比</span><b>{{ selectedTpl.ratio }}</b></div>
                <div class="kv"><span>项目名</span><b>{{ selectedTpl.projectName }}</b></div>
              </div>
              <div class="detail-desc">{{ selectedTpl.description }}</div>
              <div class="detail-sec">头部菜单</div>
              <div class="detail-menus">
                <span v-for="m in selectedTpl.menu" :key="m.key" class="menu-chip big">{{ m.label }}</span>
              </div>
              <div class="detail-sec">主题预览</div>
              <div class="theme-preview" :style="{ background: themeBg(selectedTpl.theme) }">
                <span>科技蓝 · 大屏质感</span>
              </div>
              <div class="detail-tip">创建后将打开新项目大屏预览；AI 对话中也可直接说「做个{{ selectedTpl.name }}」按此骨架生成</div>
            </template>
            <el-empty v-else description="← 选择左侧行业模板查看详情" :image-size="80" />
          </div>
        </div>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<style scoped>
/* ---------- 工作台整体：与大屏同一套深色工业风 ---------- */
.workbench {
  padding: 12px 16px;
  height: calc(100% - 44px);
  overflow: auto;
  box-sizing: border-box;
  background: var(--bg, #06101f);
  background-image: var(--bg-image-base, radial-gradient(1200px 620px at 18% -10%, #0c2a4d 0%, #071527 52%, #040c17 100%));
  color: var(--text-color, #dbe8f7);
}
.wb-tabs { height: 100%; }
.wb-tabs :deep(.el-tabs__header) { margin-bottom: 10px; }
.wb-tabs :deep(.el-tabs__item) { color: #9fb6cf; font-size: 12.5px; height: 36px; padding: 0 12px; }
.wb-tabs :deep(.el-tabs__item:hover) { color: #cfe3ff; }
.wb-tabs :deep(.el-tabs__item.is-active) { color: var(--accent, #4fd4ff); font-weight: 600; }
.wb-tabs :deep(.el-tabs__active-bar) { background-color: var(--accent, #4fd4ff); }
.wb-tabs :deep(.el-tabs__nav-wrap::after) { background-color: rgba(79, 160, 255, 0.18); }
.toolbar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; align-items: center; }
.cols { display: flex; gap: 12px; flex-wrap: wrap; }
.col-editor, .col-preview { flex: 1 1 420px; min-width: 0; }
.sec-title { font-size: 13px; font-weight: 600; color: #dceafc; margin-bottom: 6px; }
.code-area :deep(.el-textarea__inner) {
  font-family: 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 12px;
  background: rgba(8, 24, 46, 0.9);
  color: #cfe3ff;
  box-shadow: 0 0 0 1px rgba(72, 158, 255, 0.2) inset;
}
.code-out {
  margin: 0; padding: 10px; min-height: 300px; max-height: 480px; overflow: auto;
  background: rgba(8, 24, 46, 0.9); color: #cfe3ff; border-radius: 10px;
  border: 1px solid rgba(72, 158, 255, 0.18);
  font-family: 'SFMono-Regular', Menlo, Consolas, monospace; font-size: 12px; white-space: pre-wrap;
}
.env-table { margin-top: 12px; }
.delivery-result {
  margin-top: 12px; padding: 12px 16px;
  background: rgba(13, 34, 63, 0.85); border: 1px solid rgba(72, 158, 255, 0.18); border-radius: 10px;
  font-size: 13px; color: #c8dcf2; line-height: 1.9;
}
.delivery-result code { background: rgba(79, 160, 255, 0.14); color: #9ee8ff; padding: 1px 6px; border-radius: 4px; font-size: 12px; }
.grid-canvas {
  background: #0a1a33; border-radius: 10px; min-height: 260px; border: 1px solid rgba(72, 158, 255, 0.18);
  position: relative; overflow: hidden;
}
.zone-box { border-radius: 8px; border: 1px solid rgba(79, 160, 255, 0.55); display: flex; align-items: center; justify-content: center; padding: 8px; min-width: 60px; background: rgba(15, 38, 70, 0.6); }
.zone-name { color: #e6f1ff; font-size: 13px; text-align: center; }
.zone-pos { display: block; font-size: 11px; color: #8fb6e0; margin-top: 2px; }
.legend { margin-top: 10px; font-size: 12px; color: #a9c0d8; line-height: 1.8; }
.tip { color: #7e94ad; margin-top: 6px; }

/* 卡片/列表：统一深色面板 */
.panel-card {
  background: linear-gradient(180deg, var(--panel-surface-top, rgba(17, 42, 76, 0.9)), var(--panel-surface-bottom, rgba(8, 22, 42, 0.86)));
  border: 1px solid rgba(72, 158, 255, 0.18);
  border-radius: 10px;
}

/* 版本管理 */
.version-list { display: flex; flex-direction: column; gap: 10px; }
.version-item {
  background: linear-gradient(180deg, var(--panel-surface-top, rgba(17, 42, 76, 0.9)), var(--panel-surface-bottom, rgba(8, 22, 42, 0.86)));
  border: 1px solid rgba(72, 158, 255, 0.18); border-radius: 10px; padding: 10px 14px;
}
.version-head { display: flex; align-items: center; gap: 10px; }
.version-rows { margin-top: 8px; display: flex; flex-direction: column; gap: 6px; }
.version-row {
  display: flex; align-items: center; gap: 10px;
  background: rgba(8, 24, 46, 0.7); border: 1px solid rgba(72, 158, 255, 0.1);
  padding: 6px 10px; border-radius: 6px;
}
.tag-v { background: rgba(47, 125, 255, 0.9); color: #fff; border-radius: 4px; padding: 1px 8px; font-size: 12px; font-weight: 600; }

/* 多模型对比 */
.compare-results { display: flex; flex-direction: column; gap: 10px; }
.compare-card {
  background: linear-gradient(180deg, var(--panel-surface-top, rgba(17, 42, 76, 0.9)), var(--panel-surface-bottom, rgba(8, 22, 42, 0.86)));
  border: 1px solid rgba(72, 158, 255, 0.18); border-radius: 10px; padding: 10px 14px;
}
.compare-card.best { border-color: rgba(46, 229, 160, 0.65); box-shadow: 0 0 0 1px rgba(46, 229, 160, 0.35); }
.compare-head { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
.compare-err { color: #ff5a6e; font-size: 12px; }
.compare-page { font-size: 12px; color: #6fb6ff; }
.compare-issues { margin-top: 6px; }
.issue { font-size: 12px; color: #a9c0d8; line-height: 1.7; }
.sev { display: inline-block; background: rgba(255, 90, 110, 0.14); color: #ff8b9b; border-radius: 3px; padding: 0 6px; margin-right: 6px; font-size: 11px; }

/* ---------- 行业模板库 ---------- */
.tpl-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
.tpl-tip { font-size: 12px; color: #7e94ad; }
.tpl-cols { display: flex; gap: 14px; align-items: flex-start; }
.tpl-list { flex: 1 1 420px; display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 10px; max-height: 560px; overflow: auto; padding: 2px; }
.tpl-card {
  background: linear-gradient(180deg, var(--panel-surface-top, rgba(17, 42, 76, 0.92)), var(--panel-surface-bottom, rgba(8, 22, 42, 0.88)));
  border: 1px solid rgba(72, 158, 255, 0.16); border-radius: 10px; padding: 12px 14px;
  cursor: pointer; transition: border-color .15s, box-shadow .15s, transform .15s;
}
.tpl-card:hover { border-color: rgba(79, 212, 255, 0.55); box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35); transform: translateY(-1px); }
.tpl-card.active { border-color: var(--accent, #4fd4ff); box-shadow: 0 0 0 1px rgba(79, 212, 255, 0.35), 0 6px 18px rgba(0, 0, 0, 0.35); }
.tpl-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.tpl-name { font-size: 14px; font-weight: 600; color: #e6f1ff; }
.tpl-ratio {
  background: rgba(79, 160, 255, 0.14); color: #8fc6ff; border: 1px solid rgba(79, 160, 255, 0.22);
  border-radius: 6px; padding: 1px 8px; font-size: 12px; font-weight: 600;
}
.tpl-desc { font-size: 12px; color: #9fb6cf; line-height: 1.6; min-height: 36px; }
.tpl-meta { display: flex; gap: 4px; flex-wrap: wrap; margin: 8px 0; }
.tpl-tag { font-size: 11px; }
.tpl-menu { display: flex; gap: 4px; flex-wrap: wrap; }
.menu-chip {
  background: rgba(79, 160, 255, 0.1); border: 1px solid rgba(79, 160, 255, 0.2); color: #a9c0d8;
  border-radius: 4px; padding: 1px 8px; font-size: 11px;
}
.menu-chip.big { font-size: 12px; padding: 2px 10px; }
.tpl-detail {
  flex: 1 1 300px; background: linear-gradient(180deg, var(--panel-surface-top, rgba(17, 42, 76, 0.92)), var(--panel-surface-bottom, rgba(8, 22, 42, 0.88)));
  border: 1px solid rgba(72, 158, 255, 0.18); border-radius: 10px; padding: 16px; min-width: 280px;
}
.detail-title { font-size: 16px; font-weight: 600; color: #e6f1ff; margin-bottom: 12px; }
.detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; }
.detail-grid .kv span { display: block; font-size: 11px; color: #7e94ad; }
.detail-grid .kv b { font-size: 13px; color: #dbe8f7; }
.detail-desc { font-size: 12px; color: #9fb6cf; line-height: 1.7; margin: 10px 0; }
.detail-sec { font-size: 12px; font-weight: 600; color: #dceafc; margin: 10px 0 6px; }
.detail-menus { display: flex; gap: 6px; flex-wrap: wrap; }
.theme-preview { height: 64px; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #cfe3ff; font-size: 13px; letter-spacing: 1px; border: 1px solid rgba(255,255,255,.15); }
.detail-tip {
  margin-top: 12px; font-size: 12px; color: #8fb6e0;
  background: rgba(8, 24, 46, 0.75); border: 1px solid rgba(72, 158, 255, 0.12);
  border-radius: 8px; padding: 8px 10px; line-height: 1.7;
}

/* ---------- 窄窗：列表与详情上下排列，卡片单/双列自适应 ---------- */
@media (max-width: 1180px) {
  .tpl-cols { flex-direction: column; align-items: stretch; }
  .tpl-list {
    width: 100%;
    flex: 1 1 auto;
    max-height: none;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  }
  .tpl-detail { width: 100%; min-width: 0; flex: 1 1 auto; }
  .cols { flex-direction: column; }
  .col-editor, .col-preview { flex: 1 1 auto; }
}
</style>
