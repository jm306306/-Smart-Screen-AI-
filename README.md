# AI Screen Platform（大屏可视化中台）

> AI Agent 驱动的大屏可视化中台 Monorepo。核心思想：**AI 组装资产，配置即产品**。

## 目录结构

```
ai-screen-platform/
├── apps/
│   ├── web/            # Vue3 前端（大屏运行时 + 管理台 + AI 装配工作台）
│   └── server/         # NestJS 后端（资产/配置/项目 + AI Agent 编排）
├── packages/
│   ├── core-schema/    # 配置 Schema 与类型（前后端共享）
│   └── mcp-server/     # MCP Server（能力标准化暴露）
└── demo/               # 可运行原型 Demo
```

## 快速开始

```bash
pnpm install
pnpm dev:server   # 后端 :3000
pnpm dev:web      # 前端 :5173
```
