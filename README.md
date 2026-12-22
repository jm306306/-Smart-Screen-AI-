# Smart Screen AI · 大屏可视化智能装配中台

> **对话式 AI Agent 驱动的数据可视化大屏装配中台** —— 用自然语言描述页面需求，AI 自动完成页面组合、接口绑定、主题适配与工程导出，把「每个项目从零开发」变成「配置即产品」。

```text
核心思想：AI 组装资产 · 配置即产品 · 人工在环 · 私有化部署
```

---

## 背景与定位

面向**工业类型的大屏可视化项目**（如油气、电力、水利、交通等行业），业务形态高度同质：左右功能模块 + 中间 GIS 地图 + 底部告警模块，涉及综合安防、视频监控、设备诊断、运行监视、报警管理等通用能力。传统模式下，每承接一个客户都要**新建一套工程、重写一遍模块、重复联调接口**，成本高、交付慢、难复用。

本平台把「反复开发的模块」沉淀为**可复用资产**，把「逐个项目写代码」转变为**让 AI Agent 理解需求、组装页面、绑定接口、输出可部署工程**，实现一次沉淀、多客户复用。

---

## 整体设计框架

### 一、技术架构

![技术架构](docs/diagrams/01-tech-architecture.png)

### 二、Agent 设计架构

![Agent 设计架构](docs/diagrams/02-agent-design.png)

### 三、技术流程

![技术流程](docs/diagrams/03-tech-flow.png)

### 四、能力全景

![能力全景](docs/diagrams/04-mindmap.png)

---

## 核心能力

### 🤖 AI Agent 编排（NestJS · Query Engine）

| 模块 | 说明 |
|---|---|
| **Tools 工具** | 8 个可组合工具：资产检索、配置生成、接口绑定、配置校验、安全扫描、工程配置生成、环境解析、登录解析 |
| **Query Engine** | 需求 → 意图 → 多轮追问澄清（布局/主题/环境/接口）→ 并行编排 → 产物合并 |
| **Skills 技能** | 7 个可命中技能：页面装配 / 安全扫描 / 工程配置 / 自由设计 / 地图渲染 / 行业模板 / UI 主题设计（instructions 注入模型，按触发词自动命中） |
| **MCP Server** | 6 个对外工具：security_scan / generate_vite_config / env_targets_resolve / auth_resolve / industry_template / list_skills，可对接 @modelcontextprotocol/sdk（stdio/SSE） |
| **SubAgent 子智能体** | 页面生成 / 接口绑定 / 布局计算 / 安全加固，并行执行、结果合并 |
| **基础支撑** | Session 会话（多轮状态）、Context 上下文（项目/环境/约束注入）、Memory 记忆（偏好/历史资产沉淀）、Permission 权限（工具 read/write 矩阵）、Hook 钩子（校验/审计/通知） |

### 🧩 组件资产库

预置通用大屏组件（Vue3 + TypeScript），统一契约 `props = { title, source }`：

- **业务组件**：设备故障列表、报警面板、报警列表、设备状态卡片、销售计划卡片
- **图表组件**：故障排名、故障趋势、故障分类分级（ECharts 封装）
- **GIS 组件**：业务地图（Leaflet，支持多源瓦片 / MQTT 实时点位）、**Cesium 3D 地图（PipelineMap）**：管线路由、场站点、区域高亮、弹窗联动、**三维模型（glTF/GLB）与 3D Tiles（倾斜摄影/BIM）**

组件资产通过权威注册表（`registry.ts`）统一管理，AI 检索、人工维护双通道。

### 📐 配置即产品

页面产物是**结构化配置 JSON**（非代码）：

```jsonc
{
  "id": "page-device-diagnosis",
  "title": "设备诊断",
  "layout": "screen-main",          // 大屏通用骨架：左右模块 + 中间GIS + 底部
  "theme": "pipeline-blue",         // 主题 Token 集
  "regions": [
    {
      "zone": "left-top",           // 左/右/中/底部区域定位
      "component": "DeviceFaultList",
      "binding": { "type": "rest", "url": "/api/faults/list", "params": { "pageSize": 10 } },
      "options": { "scroll": true, "poll": 5000 }   // 轮询 5s
    },
    {
      "zone": "center",             // 中部 GIS
      "component": "PipelineMap",
      "binding": { "type": "mqtt", "topic": "demo/device/status/#", "mapper": "deviceStatusMapper" }
    }
  ]
}
```

- **布局引擎**：页面配置中 `regions.zone` 定义模块落位（left-top / left-bottom / center / right-top / right-bottom / bottom-*），适配各类大屏骨架
- **数据绑定**：REST（轮询/滚动）与 MQTT（实时订阅 + mapper 映射）双通道，接口通过 AI 绑定；内置通用 mock 数据兜底（`/api/mock/*` 按路径返回列表/排行/趋势/占比/统计/地图点位），**真实接口未就绪时页面依然完整显示**
- **渲染兜底**：任意组件名（40+ 高频别名映射）、未知组件（fallback 占位）、任意数据格式（`{code,data}` 包装解包 / rows/key/items 兼容）、缺失表格列（自动推断）——**AI 生成什么配置都能渲染，绝不白屏**
- **主题系统**：设计 Token 集（色彩/字号/间距）由配置切换，多客户多风格无需改代码
- **工程导出**：配置 + 工程模板 → 独立可运行的 Vue3 工程（含 Vite 配置、环境代理、统一登录、Docker/Nginx 部署文件）

### 🔐 统一登录

所有项目复用同一套登录接口，仅服务配置不同：三级 Token 体系（云平台 Token / 业务 Token / 页面 Token），登录/信息/验证码走本地代理同源转发，网关鉴权按环境切换。**切换客户环境无需改登录代码，改配置即可。**

### 🌍 环境资产库

把真实项目的 Vite proxy target 清单沉淀为「环境资产」，AI 按当前项目自动注入目标环境：

- 多环境管理（演示 / 现场 / 在线地址）
- REST + WebSocket + MQTT 代理一键转译（Vite 配置 / Nginx 反代自动生成）
- 按租户隔离，切换即生效

### 🛡️ 安全扫描

集成 **strix**（AI 驱动安全测试框架）到工程配置生成链路：生成工程后自动跑 AppSec 扫描，输出漏洞清单与修复路径，支持 CI 集成。

### 🚀 部署交付

- **一键导出**：配置即产物，导出独立工程（源码 + 构建产物 + 部署脚本）
- **多部署形态**：Docker Compose / Nginx / Windows 手动拷贝部署（批处理脚本 + Nginx 配置自动生成）

---

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3 · TypeScript · Vite 6 · Element Plus · ECharts 5 · @antv/g6 · Leaflet · Cesium · MQTT.js · Pinia |
| 后端 | Node.js · NestJS · OpenAI 兼容 LLM SDK（豆包 / Kimi 可切换） |
| 工程 | pnpm Monorepo · ESLint / Stylelint / Prettier · Husky · Commitizen |
| 安全 | strix（AppSec CLI） |

---

## 目录结构

```
ai-screen-platform/
├── apps/
│   ├── web/                  # Vue3 前端（大屏运行时 + AI 装配工作台）
│   │   └── src/
│   │       ├── components/   # 组件资产库（业务/图表/GIS）
│   │       ├── core/         # 数据桥接（REST/MQTT）+ 认证客户端
│   │       ├── views/        # 登录 / 大屏 / 工作台
│   │       └── styles/       # 主题 Token
│   └── server/               # NestJS 后端（资产 / 配置 / 导出 / Agent 编排）
│       └── src/modules/
│           ├── assets/       # 组件资产 + 环境资产 + 登录契约 的权威 seed
│           ├── configs/      # 页面配置 CRUD + 导出 / 部署生成器
│           ├── agent/        # LLM Provider + Query Engine + Tools + MCP
│           └── projects/     # 项目（租户）管理
├── packages/
│   └── core-schema/          # 配置 Schema 与类型（前后端共享，zod 校验）
├── docs/
│   └── diagrams/             # 架构图（技术架构 / Agent 设计 / 技术流程 / 能力全景）
└── .github/                  # CI 工作流
```

---

## 快速开始

```bash
# 1. 安装依赖（Monorepo）
pnpm install

# 2. 启动后端 :3000
pnpm dev:server

# 3. 启动前端 :5173
pnpm dev:web
```

**使用流程（对话式装配）**：

```
我：给某工业客户做一套大屏，页面有设备诊断/运行监视/报警管理
AI：多轮追问澄清 → 布局 / 主题 / 环境 / 接口
AI：检索组件资产 → 组合页面 → 绑定 REST/MQTT → 生成工程配置 → 安全扫描
我：预览确认 / 微调 → 导出独立工程 → 部署
```

---

## Roadmap

- [x] 组件资产库 + 配置 Schema
- [x] AI 对话式页面装配（Tools / Query Engine / MCP）
- [x] 独立工程导出（含登录 / 环境代理 / 部署文件）
- [x] 环境资产库 + 多环境切换
- [x] strix AppSec 安全扫描集成
- [x] 大屏渲染引擎：1920×1080 画布等比缩放 + 行业主题（换客户 = 换 Token）
- [x] 自由设计模式：AI 直接产出完整页面（布局/主题/组件/数据内联），不依赖业务组件
- [x] 多页面体系（菜单级页面 + 页面切换 + 模块错误隔离）
- [x] 行业模板一键生成 + 资产自动沉淀（越用越聪明）
- [x] 交付链完善：一键导出交付包（Docker / Windows / 源码三模式）
- [x] 全链路渲染兜底：任意组件名 / 接口 / 数据格式都能显示，绝不白屏
- [ ] 更多行业组件资产沉淀（电力 / 水利 / 交通…）
- [ ] 可视化低代码编辑器（拖拽式布局微调）
- [ ] 多 LLM Provider 扩展与效果评估
- [ ] 项目级版本管理与回滚工作台

---

## 迭代版本记录

> 每个版本可在 GitHub Commits（`git log --oneline`）中溯源，commit 为对应提交号。

| 版本 | 里程碑 | 核心内容 | Commit |
|---|---|---|---|
| v0.1 | 基础骨架 | 组件资产库 + 配置 Schema（zod）+ Agent 骨架（Query Engine / Tools / MCP / Skills / Session / Context / Memory / Permission / Hook / SubAgent） | 早期提交 |
| v0.2 | 大屏渲染引擎 | 1920×1080 画布等比缩放（scale-fit/cover/stretch）+ 原生自适应 + 行业主题 Token + le5le 级视觉质感 | `95022be` `5bba99f` |
| v0.3 | 自由设计 + 地图铺底 | AI 直接产出完整页面（不依赖业务组件）+ 2D 管线地图 FreeMap + 经典/抽屉/地图铺底三布局 + 登录守卫 | `3afe95a` `c81bc2a` `c3d44fe` |
| v0.4 | 多页面 + 自检闭环 | 菜单级多页面体系 + 页面切换 + 模块错误隔离（ErrorBoundary）+ 生成自检闭环 + 多轮改稿 + 视觉收敛（模块背景/去投影/图表间距） | `9fe7fd5` `94a1994` `6e94c65` |
| v1.0 | P1 行业模板 + 资产沉淀 | 5 类高频页面模板（首页/运行/视频/诊断/安防）一句话生成 + 组件/接口/页面自动回收资产库（越用越聪明） | `978db63` |
| v1.1 | P2 交付链完善 | 一键导出交付包（Docker/Windows/源码三模式）+ zip 下载端点 + 部署文档双路径 + node_modules 体积治理（406MB→74K） | `afe5e14` |
| v1.2 | 全链路渲染兜底 | 通用 mock 数据服务（/api/mock/*）+ 未知组件 fallback + 40+ 组件别名 + source 数据消费/解包 + 自动推断表格列 —— **任何输入都能出完整页面** | `bde55fb` |
| v1.3 | 智慧医疗互联网医院 | 大屏 5 页（首诊/诊疗/资源/质量/运营）+ 患者端 H5 全流程（预问诊→分诊→问诊→支付→报告）+ 医生端接诊台（AI 摘要/检验/影像/开方）+ **电子处方→药品配送闭环**（六环节状态机、运单与配送进度、三端同源推送） | `a6541cc` |
| v1.6 | 报告可下载 | 服务端 pdfkit 渲染 A4 影像诊断报告（中文字体内嵌、单页版式）：页眉报告号、患者信息、检查所见四段、与既往比较、影像诊断、建议、双签与电子签章、页脚防伪说明；患者端「下载」按钮直连 `/api/medical/imaging-report.pdf` | `2533f18` |
| v1.7 | 报告可验真 | 报告内容摘要（SHA-256 前 16 位）统一由服务端计算：PDF 页脚印摘要 + 内嵌验真二维码，患者端报告页展示同款二维码与摘要，扫码进入公开查验页 `?view=verify`——报告号匹配且摘要一致才算通过，篡改直接判不通过 | `9b485f4` |
| v2.1 | 报告质控闭环 | 修订与撤回不只是能改，还要有人认账：`report-qc.ts` 定义三类规则（同一报告 ≥2 次修订 `REPEAT_REVISE`、签发后 30 min 内撤回 `QUICK_RETRACT`、其余撤回 `RETRACT`），`GET /api/medical/qc` 返回条目与口径（修订率 / 撤回率按“曾签发份数”为分母，撤回率不把从未签发的待检算进分母），`POST /api/medical/qc/close` 关闭须写 ≥6 字处理说明、留人留时间，条目只归档不删除；医生端新增「报告质控」块（三指标 + 待处理条目 + 复核关闭抽屉），关闭动作回写大屏事件「质控闭环 / 已闭环」；大屏 nav1 底部单开一格 `MedicalQcCard` 与分时处方量并排，医生端关掉一条，大屏待处理数 3 秒内跟着减，患者端同步补 132px 底部留白避免第 3 版修订记录被底栏压住 | 0c1be3c |
| v2.0 | 报告修订 / 撤回 | 签发即锁定，改内容只能出下一版：`POST /reports/revise`（修订原因 ≥8 字、所见 ≥20 字、内容未改直接拒）把旧版压进 `history` 并生成 `-02`，`POST /reports/void` 整份作废、不产生新版；`/report/verify` 按报告号区分当前版 / `SUPERSEDED`（旧版 PDF 扫码显示“该版本已作废”并指向现行版）/ `REPORT_VOIDED`；医生端卡片加「修订 / 撤回」与修订史，患者端加版本徽标、修订记录、撤回态（下载与验真置灰、印章改“已作废”）；消息中心按现行版显示报告号并给旧版消息标“该版已作废”，大屏实时事件区分「报告修订 / 已修订」「报告撤回 / 已撤回」 | `97ae22d` |
| v1.9 | 签发类报告出 PDF | 新增通用 A4 报告模板（`study-report.pdf.ts`）：正文来自医师签发时写的所见/结论，24 h 曲线用与患者端同一组读数绘制（夜间底纹、最高点标注、双线图例），签章 + 摘要 + 验真二维码同版式；`GET /api/medical/study-report.pdf?no=` 未签发直接 404；患者端报告页与消息卡片各加「下载报告」入口 | `377c594` |
| v1.8 | 医生端签发 + 患者端报告回看 | 医生端新增「报告签发」工作台：AI 结构化提示→写所见（≥20 字）→三条结论单选→必勾复核→签发，落库报告号/签发时间/医师/摘要并同步患者提醒与大屏事件（`GET /reports`、`POST /reports/sign`）；患者端新增动态血压监测报告页（24 h 双线曲线、夜间灰底、四项 KPI、检查信息卡），消息中心与检查检验结果两处入口直达；《报告查验》扩展支持签发类报告，未签发返回 `REPORT_NOT_ISSUED`，摘要为空一律判不通过 | `ea65f53` |
| v1.5 | 影像诊断报告（签发稿） | 新增患者端影像诊断报告页：电子签发状态（检查后 39 分钟出具）、检查所见四段式、与既往比较、两条影像诊断结论、医师/审核双签 + 电子签章、分享/下载/预约复查；报告号 RPT20261218026-01 与初筛数值同源；消息中心新增「影像诊断报告已签发」直达报告页，结果列表口径同步 | `fb2bc10` |
| v1.4 | 患者端影像阅片增强 | 多序列（平扫/增强双期）+ 窗宽窗位预设（肺窗/纵隔窗/骨窗）+ 1–64 层按层浏览 + 结节随访定量（体积 106.9 mm³、VDT 9.9 年）+ **历次基线切换与擦除对比**（换基线自动重算差值/倍增时间）+ 检查信息卡；患者端/医生端/大屏/收藏四处检查号口径统一为 CT20261218026 | `61e5186` |

**规划中（Roadmap）**：行业组件沉淀（电力/水利/交通）、可视化低代码编辑器、多 LLM 效果评估、项目级版本管理回滚。

---

## License

[MIT](LICENSE) © 2025 Smart Screen AI

---

> 本项目为**通用大屏装配能力框架**，不含任何客户业务数据。业务组件与接口绑定均以演示化配置呈现，可对接任意同构业务。

---
*[Maintainer note]: 2026-09-03 触发 raw CDN 缓存刷新*
