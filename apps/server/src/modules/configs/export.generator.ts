import { Injectable } from '@nestjs/common';
import type { BuildConfig, ProxyRule, DesignSystem } from '@ssai/core-schema';
import { getDesignSystem } from '@ssai/core-schema';
import { ViteConfigGenerator } from './vite-config.generator';

export interface ExportProjectInput {
  projectId: string;
  projectName: string;
  tenantId: string;
  envName: string;
  build: BuildConfig;
  /** AI 组装的页面配置（project.json 内容） */
  pages: unknown;
  /** 统一登录契约（与 AssetsService.resolveAuthEndpoints 返回结构一致） */
  auth?: {
    loginBase: string;
    endpoints: { name: string; method: string; path: string; url: string; noToken?: boolean; description?: string }[];
    authEnv?: { name: string; gatewayOrigin: string } | undefined;
    token: { header: string; scheme: string; storageKey: string; cloudTokenKey?: string; innerTokenKey?: string };
  };
  /** 组件资产源码（按需带出到独立工程 src/components/，来自平台组件资产库） */
  components?: { name: string; file: string; content: string }[];
  /** 设计系统（UI 智能层）：缺省科技蓝 tech-blue；导出主题文件按 tokens 渲染 */
  designSystem?: DesignSystem;
}

/**
 * 独立工程导出生成器
 * 把「工程模板骨架 + AI 组装的页面配置 + vite/环境 + 统一登录」渲染为一份
 * 可独立部署的 Vue3 工程文件树（path → content），再由 ConfigsService 落盘为 zip。
 *
 * 定位：平台 = 编译器，独立工程 = 编译产物（每客户一套、单独部署、可独立演进）。
 */
@Injectable()
export class ExportGenerator {
  constructor(private readonly viteGenerator: ViteConfigGenerator) {}

  buildExportFiles(input: ExportProjectInput): Record<string, string> {
    const { projectId, projectName, tenantId, envName, build, pages, auth } = input;
    const dir = `${projectId}-screen`;
    const files: Record<string, string> = {};

    // ---------- 根配置（依赖清单对齐真实项目常用包：vite 插件 + echarts/cesium/mqtt/g6 等全量） ----------
    files[`${dir}/package.json`] = JSON.stringify(
      {
        name: `${projectId}-screen`,
        version: '1.0.0',
        private: true,
        type: 'module',
        scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
        pnpm: { onlyBuiltDependencies: ['esbuild', '@parcel/watcher', 'core-js'] },
        dependencies: {
          vue: '^3.5.13',
          'vue-router': '^4.5.0',
          pinia: '^3.0.1',
          'pinia-plugin-persistedstate': '^4.2.0',
          axios: '^1.8.4',
          mqtt: '^5.10.4',
          echarts: '^5.6.0',
          'element-plus': '^2.9.7',
          '@element-plus/icons-vue': '^2.3.1',
          '@antv/g6': '^5.0.51',
          cesium: '1.136.0',
          '@meta2d/core': '^1.0.99',
          '@joyday/vue-loop-scroll': '^1.1.4',
          '@vueuse/core': '^13.0.0',
          dayjs: '^1.11.13',
          'lodash-es': '^4.17.21',
          mitt: '^3.0.1',
          qs: '^6.14.0',
          tinycolor2: '^1.6.0',
          jsencrypt: '^3.5.4',
          jspdf: '^2.5.2',
          html2canvas: '^1.4.1',
          'normalize.css': '^8.0.1',
          nprogress: '^0.2.0',
          leaflet: '^1.9.4',
          'vue3-colorpicker': '^2.3.0',
        },
        devDependencies: {
          vite: '^6.2.1',
          '@vitejs/plugin-vue': '^5.2.1',
          '@vitejs/plugin-vue-jsx': '^4.1.1',
          typescript: '^5.5.4',
          'vue-tsc': '^2.2.0',
          sass: '^1.86.0',
          'postcss-px-to-viewport-8-plugin': '^1.2.5',
          'unplugin-auto-import': '^19.1.1',
          'unplugin-icons': '^22.1.0',
          'unplugin-vue-components': '^28.4.1',
          'vite-plugin-compression': '^0.5.1',
          'vite-plugin-externals': '^0.6.2',
          'vite-plugin-insert-html': '^1.0.3',
          'vite-plugin-static-copy': '^2.3.0',
          'vite-svg-loader': '^5.1.0',
        },
      },
      null,
      2,
    );
    files[`${dir}/vite.config.js`] = this.viteGenerator.render(build);
    files[`${dir}/.env`] = this.viteGenerator.renderEnv(build.env ?? {});
    files[`${dir}/.env.example`] = this.viteGenerator.renderEnv(build.env ?? {});
    files[`${dir}/index.html`] = `<!doctype html>\n<html lang="zh-CN">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>${projectName} · 智慧大屏</title>\n</head>\n<body>\n  <div id="app"></div>\n  <script type="module" src="/src/main.ts"></script>\n</body>\n</html>\n`;

    // ---------- README ----------
    files[`${dir}/README.md`] = this.renderReadme({ projectId, projectName, tenantId, envName, build, auth });

    // ---------- 配置注入（AI 组装产物） ----------
    files[`${dir}/src/config/project.json`] = JSON.stringify(pages, null, 2);

    // ---------- 主题（UI 智能层：按设计系统 tokens 渲染，缺省科技蓝） ----------
    const ds = input.designSystem ?? getDesignSystem();
    const t = ds.tokens;
    files[`${dir}/src/theme/index.css`] = `/* 主题 Token（UI 智能层 · 设计系统「${ds.name}」生成，换客户=换 Token） */
:root {
  --bg: ${t.background};
  --panel: ${t.panelBg};
  --header: ${t.headerBg};
  --border: ${t.borderColor};
  --primary: ${t.primary};
  --accent: ${t.accent};
  --glow: ${t.glow};
  --grid-line: ${t.gridLine};
  --stat-value: ${t.statValue};
  --warn: ${t.warn};
  --danger: ${t.danger};
  --success: ${t.success};
  --text: ${t.textColor};
  --text2: ${t.textSecondary};
  --radius: ${t.borderRadius}px;
  --chart-palette: ${t.chartPalette.join(',')};
}
html, body { margin:0; padding:0; height:100%; background: var(--bg); color: var(--text); font-family: ${t.fontFamily}; }
`;
    // SCSS 变量：配合 vite additionalData 注入，element-plus 深蓝主题覆盖（缺失会导致 sass 编译失败）
    files[`${dir}/src/styles/variables.scss`] = `// 主题 SCSS 变量（UI 智能层 · 设计系统「${ds.name}」生成，换客户 = 换变量，配合 vite additionalData 注入）
$primary-color: ${t.primary};
$accent-color: ${t.accent};
$bg-color: ${t.background};
$panel-color: ${t.panelBg};
$border-color: ${t.borderColor};
$text-color: ${t.textColor};
$text-color-secondary: ${t.textSecondary};
$warn-color: ${t.warn};
$danger-color: ${t.danger};

// element-plus 主题覆盖（深蓝科技风）
$--el-color-primary: ${t.primary};
$--el-border-radius-base: ${t.borderRadius}px;
$--el-bg-color: ${t.background};
$--el-text-color-primary: ${t.textColor};
`;

    // ---------- 入口 ----------
    files[`${dir}/src/env.d.ts`] = `/// <reference types="vite/client" />\ndeclare module '*.vue' {\n  import type { DefineComponent } from 'vue';\n  const component: DefineComponent<{}, {}, any>;\n  export default component;\n}\n`;
    files[`${dir}/src/main.ts`] = `import { createApp } from 'vue';
import { createPinia } from 'pinia';
import ElementPlus from 'element-plus';
import 'element-plus/dist/index.css';
import App from './App.vue';
import router from './router';
import './theme/index.css';

createApp(App).use(createPinia()).use(router).use(ElementPlus).mount('#app');
`;
    files[`${dir}/src/router.ts`] = `import { createRouter, createWebHashHistory } from 'vue-router';\nimport ScreenPage from './pages/ScreenPage.vue';\n\nexport default createRouter({\n  history: createWebHashHistory(),\n  routes: [{ path: '/', name: 'screen', component: ScreenPage }],\n});\n`;

    // ---------- 数据桥接（REST + MQTT，简化实现） ----------
    files[`${dir}/src/core/data-bridge.ts`] = this.renderDataBridge();
    // ---------- 统一登录客户端（简化实现） ----------
    files[`${dir}/src/core/auth-client.ts`] = this.renderAuthClient(auth);

    // ---------- 配置驱动渲染骨架 ----------
    files[`${dir}/src/pages/ScreenPage.vue`] = this.renderScreenPage();
    files[`${dir}/src/App.vue`] = `<template>\n  <router-view />\n</template>\n`;

    // ---------- 组件资产（按需带出源码到独立工程 src/components/） ----------
    for (const c of input.components ?? []) {
      files[`${dir}/src/components/${c.file}`] = c.content;
    }
    files[`${dir}/src/components/README.md`] = `# 组件资产

本工程已按需带入组件资产（src/components/ 下），由平台组件资产库导出时复制。
组件清单与数据绑定见 \`src/config/project.json\` 的 \`regions[].component\`。

新增/更新组件：在平台组件资产库（apps/web/src/components/registry.ts + 对应实现）登记后重新导出即可。
`;

    // ---------- 生产部署（Dockerfile + Nginx + compose，开箱即用） ----------
    files[`${dir}/Dockerfile`] = this.renderDockerfile();
    files[`${dir}/nginx.conf`] = this.renderNginxConf(build.proxy ?? []);
    files[`${dir}/docker-compose.yml`] = this.renderDockerCompose(projectId);
    files[`${dir}/.dockerignore`] = `node_modules\ndist\n.git\n*.log\n`;

    return files;
  }

  // ==================== 生产部署文件 ====================

  /** 多阶段 Dockerfile：Node 构建 → Nginx 运行（国内镜像源加速） */
  private renderDockerfile(): string {
    return `# 多阶段构建：Node 22 编译 → Nginx 运行
FROM node:22-alpine AS build
WORKDIR /app
# 国内网络使用镜像源，加速依赖安装
RUN npm config set registry https://registry.npmmirror.com
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
`;
  }

  /** nginx.conf：静态资源 + SPA 路由 + 后端 API 反代（环境资产库 proxy 转译） */
  private renderNginxConf(proxy: ProxyRule[], root = '/usr/share/nginx/html'): string {
    const lines: string[] = [];
    lines.push(`server {`);
    lines.push(`  listen 80;`);
    lines.push(`  server_name _;`);
    lines.push(`  root ${root};`);
    lines.push(`  index index.html;`);
    lines.push(``);
    lines.push(`  gzip on;`);
    lines.push(`  gzip_types text/plain text/css application/javascript application/json image/svg+xml;`);
    lines.push(``);
    for (const rule of proxy ?? []) {
      const active = rule.targets.find((t) => t.name === rule.active) ?? rule.targets[0];
      const location = rule.prefix.startsWith('/') ? rule.prefix : `/${rule.prefix}`;
      const target = active.target.replace(/\/+$/, '');
      const stripPrefix = !!rule.rewrite; // vite rewrite 去掉前缀 → nginx proxy_pass 带 URI 替换
      lines.push(`  # ${active.name}（vite proxy ${rule.prefix} → ${target}）`);
      lines.push(`  location ${location} {`);
      lines.push(`    proxy_pass ${stripPrefix ? `${target}/` : target};`);
      lines.push(`    proxy_set_header Host $host;`);
      lines.push(`    proxy_set_header X-Real-IP $remote_addr;`);
      lines.push(`    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`);
      lines.push(`    proxy_set_header X-Forwarded-Proto $scheme;`);
      if (rule.ws) {
        lines.push(`    proxy_http_version 1.1;`);
        lines.push(`    proxy_set_header Upgrade $http_upgrade;`);
        lines.push(`    proxy_set_header Connection "upgrade";`);
      }
      lines.push(`    proxy_read_timeout 60s;`);
      lines.push(`  }`);
      lines.push(``);
    }
    lines.push(`  location / {`);
    lines.push(`    try_files $uri $uri/ /index.html;`);
    lines.push(`  }`);
    lines.push(`}`);
    return lines.join('\n');
  }

  private renderDockerCompose(projectId: string): string {
    return `services:
  screen:
    build: .
    image: ${projectId}-screen
    container_name: ${projectId}-screen
    ports:
      - "8080:80"
    restart: unless-stopped
`;
  }

  // ==================== Windows 手动部署包 ====================

  /** Windows nginx 配置：root 用相对 html（nginx -p 前缀），proxy 反代与 Linux 版一致 */
  renderWindowsNginxConf(proxy: ProxyRule[]): string {
    return this.renderNginxConf(proxy, 'html');
  }

  /** deploy.bat：把构建产物拷贝进 Windows nginx、覆盖配置并重启（手动部署核心脚本） */
  renderDeployBat(projectName: string): string {
    return `@echo off
setlocal
chcp 65001 >nul
REM ==========================================================
REM  ${projectName} · Windows 一键部署脚本
REM  前置：已安装 Windows 版 nginx（http://nginx.org/en/download.html）
REM       解压后目录名改为 nginx，默认放 D:\\nginx
REM  用法：解压本部署包 → 先跑 build.bat 生成 dist → 双击 deploy.bat
REM ==========================================================
set NGINX_DIR=D:\\nginx
set PKG_DIR=%~dp0

if not exist "%NGINX_DIR%\\nginx.exe" (
  echo [错误] 未找到 %NGINX_DIR%\\nginx.exe
  echo 请下载 Windows 版 nginx 并解压到 D:\\nginx（或修改本脚本 NGINX_DIR）
  pause
  exit /b 1
)

if not exist "%PKG_DIR%app\\dist" (
  echo [错误] 未找到 app\\dist，请先运行 build.bat 构建
  pause
  exit /b 1
)

echo [1/3] 拷贝前端产物到 nginx/html ...
xcopy /E /Y /I "%PKG_DIR%app\\dist" "%NGINX_DIR%\\html" >nul

echo [2/3] 覆盖 nginx 配置 ...
copy /Y "%PKG_DIR%nginx-windows.conf" "%NGINX_DIR%\\conf\\nginx.conf" >nul

echo [3/3] 重启 nginx ...
"%NGINX_DIR%\\nginx.exe" -s stop 2>nul
timeout /t 1 /nobreak >nul
start "" /D "%NGINX_DIR%" "%NGINX_DIR%\\nginx.exe"

echo.
echo ============ 部署完成 ============
echo 本机访问  : http://localhost
echo 局域网访问: http://本机IP  （需防火墙放行 80 端口）
echo ==================================
pause
`;
  }

  /** build.bat：Windows 上一键安装依赖并构建出 dist */
  renderBuildBat(): string {
    return `@echo off
setlocal
chcp 65001 >nul
REM  Windows 一键构建脚本：安装依赖 + 构建 dist
cd /d "%~dp0app"
echo [1/2] 安装依赖（npmmirror 镜像）...
call pnpm install --ignore-workspace --registry=https://registry.npmmirror.com
if errorlevel 1 (
  echo [错误] 依赖安装失败
  pause
  exit /b 1
)
echo [2/2] 构建...
call pnpm build
if errorlevel 1 (
  echo [错误] 构建失败
  pause
  exit /b 1
)
echo.
echo 构建完成！dist 已生成在 app\\dist，请运行 deploy.bat 部署
pause
`;
  }

  /** Windows 手动部署说明（README） */
  renderDeployReadme(projectId: string, envName: string, proxy: ProxyRule[]): string {
    const targets = (proxy ?? [])
      .map((r) => {
        const a = r.targets.find((t) => t.name === r.active) ?? r.targets[0];
        return `| ${r.prefix} | ${a.name} | ${a.target} | ${r.ws ? '是' : '否'} |`;
      })
      .join('\n');
    return `# ${projectId} · Windows 手动部署说明（环境：${envName}）

> 由 AI-Agent 大屏中台生成。适合 Windows 服务器手动打包部署场景。

## 部署流程（三步）

\`\`\`text
开发机/服务器: 解压本包
    │
    ▼
① build.bat      （Windows 一键：安装依赖 + 构建 dist → app\\dist）
    │
    ▼
② 安装 nginx      （Windows 版 nginx，解压为 D:\\nginx，见下方）
    │
    ▼
③ deploy.bat     （拷贝 dist → nginx/html，覆盖 conf，重启 nginx）
    │
    ▼
  访问 http://localhost 或 http://服务器IP
\`\`\`

## 1. 安装 Windows 版 nginx

1. 下载：http://nginx.org/en/download.html （选 Stable 稳定版）
2. 解压后把目录改名为 \`nginx\`，放到 \`D:\\\` 下（即 \`D:\\nginx\\nginx.exe\`）
3. 若想放别处，改 \`deploy.bat\` 里的 \`set NGINX_DIR=...\`

## 2. 后端接口反代（已自动生成）

本包已按所选环境 \`${envName}\` 生成 \`nginx-windows.conf\`，后端代理规则如下：

| 前缀 | 环境 | 目标地址 | WebSocket |
| --- | --- | --- | --- |
${targets}

> 换环境：在平台工作台重新选择环境并重新导出部署包即可，无需手改配置。

## 4. Docker 部署（可选，Linux/云服务器通用）

本包同时附带 \`Dockerfile\` / \`nginx.conf\` / \`docker-compose.yml\`（位于 app/ 目录内），Linux 服务器可一键容器化：

\`\`\`bash
cd app
# 一键构建 + 启动（Nginx 托管静态资源 + 反代后端接口）
docker compose up -d --build
# 查看日志 / 停止
docker compose logs -f
docker compose down
\`\`\`

> nginx.conf 已按所选环境 \`${envName}\` 生成后端代理规则，与 Windows 方式规则一致；换环境重新导出即可。

## 5. 常见问题

- **80 端口被占用**：改 \`nginx-windows.conf\` 的 \`listen 80;\` 为其他端口（如 8080），并同步防火墙。
- **改完配置不生效**：\`nginx.exe -s reload\` 重载，或 \`nginx.exe -s stop\` 后重新 \`start nginx.exe\`。
- **局域网访问不了**：检查 Windows 防火墙是否放行所用端口。
- **跨域**：前端页面与后端接口同源（经 nginx 反代），无跨域问题。
`;
  }

  private renderReadme(o: { projectId: string; projectName: string; tenantId: string; envName: string; build: BuildConfig; auth?: ExportProjectInput['auth'] }): string {
    const authLines = o.auth
      ? [
          `## 统一登录`,
          `- 登录接口：${o.auth.loginBase}（同一契约，随 vite 代理环境切换）`,
          `- 网关鉴权：${o.auth.authEnv ? o.auth.authEnv.gatewayOrigin : '(未命中网关环境)'}`,
          `- Token 存储：${o.auth.token.storageKey}，请求头 ${o.auth.token.header}: ${o.auth.token.scheme}<token>`,
          ``,
        ]
      : [];
    return `# ${o.projectName} · 智慧大屏（AI Agent 导出 · 独立工程）\n\n由 AI-Agent 大屏中台自动生成：\n\n- 项目：${o.projectId}（tenant ${o.tenantId}）\n- 环境：${o.envName}\n- 页面配置：src/config/project.json（AI 组装产物，可审查/可回滚）\n\n## 启动\n\n\`\`\`bash\n# 在平台 Monorepo（ai-screen-platform）内时加 --ignore-workspace 独立安装\n# 国内网络建议用 npmmirror 镜像（官方源下载 esbuild 等易超时）\npnpm install --ignore-workspace --registry=https://registry.npmmirror.com\npnpm dev     # 默认 ${o.build.devServer?.port ?? 5173}\npnpm build   # 产物在 dist/\n\`\`\`\n\n> 已内置全部 vite 插件与常用依赖（echarts / cesium / mqtt / @antv/g6 / element-plus 等），开箱即装。\n> 若放在平台仓库之外（独立目录），可去掉 --ignore-workspace。\n\n## 环境切换\n\n改 \`vite.config.js\` 中 \`server.proxy\` 的 target 即可切环境（当前为 ${o.envName}）。\n\n## 生产部署（Docker）\n\n\`\`\`bash\n# 本地构建验证\npnpm build\n\n# 容器化部署（已内置 Dockerfile + nginx.conf + docker-compose.yml）\ndocker compose up -d --build\n# 访问 http://localhost:8080\n\`\`\`\n\n- nginx.conf 已按环境资产库 proxy 自动生成后端 API 反代（含 WebSocket）\n- 修改端口：编辑 docker-compose.yml 的 \`8080:80\` 映射\n\n${authLines.join('\n')}\n## 结构\n\n- src/config/project.json —— 页面/模块/组件绑定配置\n- src/pages/ScreenPage.vue —— 配置驱动大屏骨架（左右/中/下）\n- src/core/data-bridge.ts —— REST 轮询 + MQTT 订阅桥接\n- src/core/auth-client.ts —— 统一登录客户端\n- src/components/ —— 组件资产（由平台资产库按需带入）\n`;
  }

  private renderDataBridge(): string {
    return `// 数据桥接：REST 轮询 + MQTT 订阅（简化实现，生产可换成 axios + mqtt@5）
import { reactive } from 'vue';
import { authHeader } from './auth-client';

export interface DataSource {
  kind: 'rest' | 'mqtt';
  url?: string;
  topic?: string;
  poll?: number;
  data: { value: unknown };
  destroy: () => void;
}

/** 模拟数据：REST 走 vite proxy（同源）并注入统一登录 Token，MQTT 直连 */
export function createDataSource(binding: { type: 'rest' | 'mqtt'; url?: string; topic?: string; poll?: number }): DataSource {
  const data = reactive({ value: null });
  let timer: ReturnType<typeof setInterval> | undefined;

  if (binding.type === 'rest' && binding.url) {
    const fetchData = () =>
      fetch(binding.url!, { headers: authHeader() })
        .then((r) => r.json())
        .then((d) => (data.value = d))
        .catch(() => {});
    fetchData();
    if (binding.poll) timer = setInterval(fetchData, binding.poll);
  } else if (binding.type === 'mqtt' && binding.topic) {
    // 生产：mqtt.connect(import.meta.env.VITE_MQTT_URL) + subscribe(topic)
    data.value = { topic: binding.topic, note: 'MQTT 待接入（见 mqtt 依赖）' };
  }

  return { kind: binding.type, url: binding.url, topic: binding.topic, poll: binding.poll, data, destroy: () => timer && clearInterval(timer) };
}
`;
  }

  private renderAuthClient(auth?: ExportProjectInput['auth']): string {
    const storageKey = auth?.token.storageKey ?? 'inner_business_token';
    const header = auth?.token.header ?? 'Authorization';
    const scheme = auth?.token.scheme ?? 'Bearer';
    return `// 统一登录客户端（简化实现；三级 Token 由平台登录契约下发）
const STORAGE_KEY = '${storageKey}';

export function getToken(): string | null {
  return sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(STORAGE_KEY);
}
export function setToken(t: string): void {
  sessionStorage.setItem(STORAGE_KEY, t);
}
export function clearToken(): void {
  sessionStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(STORAGE_KEY);
}

/** 请求头注入（与数据桥接配合：所有 REST 请求带上 ${header}） */
export function authHeader(): Record<string, string> {
  const t = getToken();
  return t ? { '${header}': '${scheme} ' + t } : {};
}

/** 登录（接口走 vite proxy loginBase=${auth?.loginBase ?? '/yapi'}） */
export async function login(username: string, password: string, captcha?: string): Promise<void> {
  const res = await fetch(\`\${'${auth?.loginBase ?? '/yapi'}'}/user/login\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, captcha }),
  });
  const d = await res.json();
  setToken(d.data?.token ?? d.token ?? '');
}
`;
  }

  private renderScreenPage(): string {
    return `<script setup lang="ts">
// 配置驱动大屏骨架：读取 AI 组装的 project.json，按 regions 真正渲染组件资产
// 布局：screen-main / screen-drawer-main / screen-map-overlay = 地图铺底浮层
//       （center 地图铺满整屏 + left/right/bottom 半透明浮层带方向性阴影，抽屉大屏左侧 200px 菜单）
//       其他布局 = 左列 / 中列(GIS) / 右列 + 底部横条（工业大屏通用骨架）
import { onBeforeUnmount, onMounted, ref } from 'vue';
import project from '../config/project.json';
import { createDataSource, type DataSource } from '../core/data-bridge';

interface Region {
  id: string;
  zone: string;
  component: string;
  title?: string;
  binding: { type: 'rest' | 'mqtt'; url?: string; topic?: string; poll?: number };
}

const pages = (project as any).pages ?? [];
const regions: Region[] = pages[0]?.regions ?? [];
const layout: string = (project as any)?.pages?.[0]?.layout ?? 'screen-main';
// 地图铺底浮层布局（center 铺满整屏为底图，左右/底部浮层叠加）
const isOverlay = ['screen-main', 'screen-map-overlay', 'screen-drawer-main'].includes(layout);
// 抽屉大屏：左侧 200px 菜单，地图与左/底部浮层右移 200px
const isDrawer = layout === 'screen-drawer-main';

const leftRegions = regions.filter((r) => r.zone === 'left');
const rightRegions = regions.filter((r) => r.zone === 'right');
const centerRegions = regions.filter((r) => r.zone === 'center');
const bottomRegions = regions.filter((r) => r.zone === 'bottom');
const drawerRegions = regions.filter((r) => r.zone === 'drawer');
const mainRegions = regions.filter((r) => r.zone === 'main');

// 动态加载组件资产（导出时已按需带入 src/components/）
const comps = import.meta.glob('../components/**/*.vue', { eager: true });
function resolveComp(name: string) {
  for (const [p, m] of Object.entries(comps)) {
    if (p.endsWith('/' + name + '.vue')) return (m as any).default;
  }
  return null;
}

const sources = ref<Record<string, DataSource | null>>({});
onMounted(() => {
  for (const r of regions) sources.value[r.id] = createDataSource(r.binding);
});
onBeforeUnmount(() => Object.values(sources.value).forEach((s) => s?.destroy?.()));

const title = (project as any)?.project?.name || (project as any)?.name || '智慧大屏';
const envName = (project as any)?.project?.env || '';
</script>

<template>
  <div class="screen">
    <header class="top">
      <span class="t">{{ title }}</span>
      <span class="e">{{ envName }}</span>
    </header>

    <!-- 地图铺底浮层布局：center 地图铺满整屏，左右/底部浮层叠加带阴影 -->
    <main v-if="isOverlay" class="body overlay" :class="{ 'with-drawer': isDrawer }">
      <section v-if="isDrawer && drawerRegions.length" class="drawer">
        <component v-for="r in drawerRegions" :key="r.id" :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
      </section>
      <section class="map-layer">
        <component v-for="r in centerRegions" :key="r.id" :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
      </section>
      <section v-if="leftRegions.length" class="float left">
        <component v-for="r in leftRegions" :key="r.id" :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
      </section>
      <section v-if="rightRegions.length" class="float right">
        <component v-for="r in rightRegions" :key="r.id" :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
      </section>
      <section v-if="bottomRegions.length" class="float bottom">
        <component v-for="r in bottomRegions" :key="r.id" :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
      </section>
    </main>

    <!-- 普通网格布局：左列 / 中列(GIS) / 右列 + 底部横条 -->
    <main v-else class="body">
      <div v-if="mainRegions.length" class="col center">
        <section v-for="r in mainRegions" :key="r.id" class="panel">
          <component :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
        </section>
      </div>
      <template v-else>
        <div v-if="leftRegions.length" class="col">
          <section v-for="r in leftRegions" :key="r.id" class="panel">
            <component :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
          </section>
        </div>
        <div v-if="centerRegions.length" class="col center">
          <section v-for="r in centerRegions" :key="r.id" class="panel">
            <component :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
          </section>
        </div>
        <div v-if="rightRegions.length" class="col">
          <section v-for="r in rightRegions" :key="r.id" class="panel">
            <component :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
          </section>
        </div>
      </template>
    </main>
    <footer v-if="!isOverlay && bottomRegions.length" class="bottom">
      <section v-for="r in bottomRegions" :key="r.id" class="panel">
        <component :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
      </section>
    </footer>
  </div>
</template>

<style scoped>
.screen { height: 100vh; display: flex; flex-direction: column; overflow: hidden; background: #081c3d; }
.top { height: 52px; flex: none; display: flex; align-items: center; justify-content: center; background: var(--panel); border-bottom: 1px solid var(--border); position: relative; z-index: 5; }
.top .t { font-size: 22px; font-weight: 700; letter-spacing: 4px; color: var(--text); }
.top .e { position: absolute; right: 16px; font-size: 12px; color: var(--text2); }

/* ===== 地图铺底浮层 ===== */
.body.overlay { position: relative; flex: 1; min-height: 0; padding: 0; }
.map-layer { position: absolute; inset: 0; z-index: 0; }
.map-layer > :deep(*) { width: 100%; height: 100%; }
.float { position: absolute; z-index: 1; display: flex; flex-direction: column; gap: 8px; padding: 8px; box-sizing: border-box;
  background: rgba(6, 18, 40, 0.5); border: 1px solid rgba(56, 120, 190, 0.35); border-radius: 10px; backdrop-filter: blur(3px); overflow: hidden; }
.float > :deep(*) { flex: 1; min-height: 0; }
.float.left { left: 0; top: 0; bottom: 0; width: 27.6%; box-shadow: 14px 0 28px rgba(0, 0, 0, 0.6), 0 10px 24px rgba(0, 0, 0, 0.5), inset 0 0 28px rgba(57, 214, 246, 0.06); }
.float.right { right: 0; top: 0; bottom: 0; width: 27.6%; box-shadow: -14px 0 28px rgba(0, 0, 0, 0.6), 0 10px 24px rgba(0, 0, 0, 0.5), inset 0 0 28px rgba(57, 214, 246, 0.06); }
.float.bottom { bottom: 0; left: 27.6%; width: 44.8%; flex-direction: row; box-shadow: 0 -14px 28px rgba(0, 0, 0, 0.6), 0 8px 20px rgba(0, 0, 0, 0.4), inset 0 0 28px rgba(57, 214, 246, 0.06); }
.float.bottom > :deep(*) { flex: 1; }
.drawer { position: absolute; left: 0; top: 0; bottom: 0; width: 200px; z-index: 2; box-sizing: border-box; overflow: hidden;
  background: rgba(8, 26, 56, 0.92); border-right: 1px solid rgba(56, 120, 190, 0.32); }
/* 抽屉大屏：地图与左/底部浮层右移 200px */
.with-drawer .map-layer { left: 200px; }
.with-drawer .float.left { left: 200px; }
.with-drawer .float.bottom { left: calc(27.6% + 200px); width: calc(44.8% - 200px); }

/* ===== 普通网格 ===== */
.body { flex: 1; display: flex; gap: 12px; padding: 12px 12px 6px; min-height: 0; }
.col { flex: none; width: 340px; display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.col.center { flex: 1; width: auto; }
.bottom { flex: none; height: 220px; display: flex; gap: 12px; padding: 6px 12px 12px; min-height: 0; }
.bottom .panel { flex: 1; }
.panel { background: var(--panel); border: 1px solid var(--border); border-radius: 8px; display: flex; flex-direction: column; min-height: 0; overflow: hidden; flex: 1; }
.panel > :deep(*) { flex: 1; min-height: 0; }
</style>
`;
  }
}
