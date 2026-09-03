# proj-hhht · 智慧大屏（AI Agent 导出 · 独立工程）

由 AI-Agent 大屏中台自动生成：

- 项目：proj-hhht（tenant hhht）
- 环境：118现场
- 页面配置：src/config/project.json（AI 组装产物，可审查/可回滚）

## 启动

```bash
# 在平台 Monorepo（ai-screen-platform）内时加 --ignore-workspace 独立安装
# 国内网络建议用 npmmirror 镜像（官方源下载 esbuild 等易超时）
pnpm install --ignore-workspace --registry=https://registry.npmmirror.com
pnpm dev     # 默认 5173
pnpm build   # 产物在 dist/
```

> 已内置全部 vite 插件与常用依赖（echarts / cesium / mqtt / @antv/g6 / element-plus 等），开箱即装。
> 若放在平台仓库之外（独立目录），可去掉 --ignore-workspace。

## 环境切换

改 `vite.config.js` 中 `server.proxy` 的 target 即可切环境（当前为 118现场）。

## 生产部署（Docker）

```bash
# 本地构建验证
pnpm build

# 容器化部署（已内置 Dockerfile + nginx.conf + docker-compose.yml）
docker compose up -d --build
# 访问 http://localhost:8080
```

- nginx.conf 已按环境资产库 proxy 自动生成后端 API 反代（含 WebSocket）
- 修改端口：编辑 docker-compose.yml 的 `8080:80` 映射

## 统一登录
- 登录接口：/yapi（同一契约，随 vite 代理环境切换）
- 网关鉴权：https://gateway.xxx.com
- Token 存储：inner_business_token，请求头 Authorization: Bearer<token>

## 结构

- src/config/project.json —— 页面/模块/组件绑定配置
- src/pages/ScreenPage.vue —— 配置驱动大屏骨架（左右/中/下）
- src/core/data-bridge.ts —— REST 轮询 + MQTT 订阅桥接
- src/core/auth-client.ts —— 统一登录客户端
- src/components/ —— 组件资产（由平台资产库按需带入）
