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

/* ---------- P2 · 交付导出（一键打包部署） ---------- */
const deliveryMode = ref('docker');
const deliveryEnv = ref('');
const delivering = ref(false);
const deliveryResult = ref<Record<string, unknown> | null>(null);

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
    return resolveLayoutSpec(page.layoutSpec);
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

function zoneLabel(z: { col: number; row: number; rowSpan?: number; colSpan?: number }): string {
  const span = z.colSpan && z.colSpan > 1 ? ` 跨${z.colSpan}列` : z.rowSpan && z.rowSpan > 1 ? ` 跨${z.rowSpan}行` : '';
  return `(${z.col},${z.row})${span}`;
}

onMounted(() => {
  buildJson.value = JSON.stringify(defaultBuild, null, 2);
  loadEnvs();
});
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
                :style="{ gridArea: zoneToGridArea(layoutSpec.zones![k]), background: layoutSpec.zones![k].style?.background ?? 'rgba(15,34,64,0.85)' }"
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
    </el-tabs>
  </div>
</template>

<style scoped>
.workbench { padding: 12px 16px; height: calc(100% - 44px); overflow: auto; background: #f4f6fa; box-sizing: border-box; }
.wb-tabs { height: 100%; }
.toolbar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; align-items: center; }
.cols { display: flex; gap: 12px; flex-wrap: wrap; }
.col-editor, .col-preview { flex: 1 1 420px; min-width: 0; }
.sec-title { font-size: 13px; font-weight: 600; color: #1f2d3d; margin-bottom: 6px; }
.code-area :deep(.el-textarea__inner) { font-family: 'SFMono-Regular', Menlo, Consolas, monospace; font-size: 12px; }
.code-out {
  margin: 0; padding: 10px; min-height: 300px; max-height: 480px; overflow: auto;
  background: #0f2240; color: #cfe3ff; border-radius: 8px;
  font-family: 'SFMono-Regular', Menlo, Consolas, monospace; font-size: 12px; white-space: pre-wrap;
}
.env-table { margin-top: 12px; }
.delivery-result {
  margin-top: 12px; padding: 12px 16px; background: #eef4ff; border: 1px solid #c9dcff; border-radius: 8px;
  font-size: 13px; color: #1f2d3d; line-height: 1.9;
}
.delivery-result code { background: #dbe7ff; padding: 1px 6px; border-radius: 4px; font-size: 12px; }
.grid-canvas { background: #0a1a33; border-radius: 10px; min-height: 260px; border: 1px solid #1c3a5f; }
.zone-box { border-radius: 8px; border: 1px solid #2f6db5; display: flex; align-items: center; justify-content: center; padding: 8px; min-width: 60px; }
.zone-name { color: #e6f1ff; font-size: 13px; text-align: center; }
.zone-pos { display: block; font-size: 11px; color: #9fc0ec; margin-top: 2px; }
.legend { margin-top: 10px; font-size: 12px; color: #46505c; line-height: 1.8; }
.tip { color: #8a94a0; margin-top: 6px; }
</style>
