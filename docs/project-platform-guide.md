# 工业可视化项目平台：使用、接入与 AI 建项手册

> 一个项目 = 一个前台（多页面）+ 一个项目后台（按页面业务集合）+ 一个项目帮助中心。
> 切换行业时，页面、页面模块、中心 GIS/2D 主视觉、后台业务模块、帮助中心同步变化。

## 1. 这套系统解决什么问题

传统大屏常见的问题是：换一个行业，只换标题和演示数据，页面布局、中心模型、后台报警列表还是原来那一套。  
本平台把“行业/项目”作为第一等概念：

- 前台页面由项目模板生成，每页有自己的业务标题、模块、中心主视觉场景。
- 后台按页面生成对应的业务数据集合，不再只有一套化工报警。
- 帮助中心按项目页面生成说明，并说明每个页面的数据接口怎么接。
- 列表/台账右上角“详情”是可点击按钮，打开当前数据源的明细抽屉，形成“前台查看 → 详情 → 后台处置”的闭环。

当前内置 `forest`（智慧林牧业）模板，包含 6 个页面：

| 页面 | 中心主视觉 | 后台业务集合 | 说明 |
|---|---|---|---|
| 林场总览 | 林场资源分布 | 实时报警 | 林场资源、火险、巡护、畜牧、生态一张图 |
| 火险监测 | 火险分区 / 隔离带 / 瞭望塔 / 水源 | 火险点位状态 | 火险等级、热点、队伍与物资 |
| 巡护管理 | 巡护线路 / 打卡点 / 护林站 | 巡护事件 | 任务、线路、人员、事件处置 |
| 畜牧存栏 | 牧场分区 / 圈舍 / 饮水点 / 转场 | 存栏动态 | 存栏、出栏、防疫、圈舍环境 |
| 生态分析 | 生态用地 / 湿地 / 碳汇样地 | 生态指标 | 碳汇、生物多样性、修复成效 |
| 视频监控 | 视频点位分布 | AI 识别事件 | 多协议视频与 AI 事件联动 |

前台顶部菜单默认展示前 5 个业务页，视频监控作为扩展页保留在项目后台。

### 1.1 第二个行业模板：智慧天然气（`gas`）

天然气模板不是林牧业改标题，而是另一套页面清单、指标口径、中心主视觉和后台业务集合：

| 页面 | 中心主视觉 | 后台业务集合 |
|---|---|---|
| 场站总览 | 门站/储配站/球罐/压缩机房工艺组态 | 场站实时报警 |
| 管网监测 | 主干管/支线/阀室/调压站拓扑 | 管段异常 |
| 用气负荷 | 居民/商业/工业/CNG 分区与流向 | 大用户负荷 |
| 安全报警 | 场站可燃气体/超压/泄漏点位 | 实时报警记录 |
| 能效分析 | 计量/压缩/调压/放散节点 | 能效异常 |

演示项目：`proj-gas`，5 页、30 模块、30 数据源，已发布。  
前台：`/?tenantId=local-bjgd&projectId=proj-gas&pageId=page-gas-home&innerToken=mock-inner-admin#/`

新增行业时，在 `TEMPLATES` 注册模板并实现 `buildXxxPages / buildXxxManifestPages / buildXxxDatasets / buildXxxBusinessCollections` 四件套，页面、后台、帮助中心即自动跟随。

## 2. 一键创建项目

1. 进入 `项目管理`。
2. 点 `一键创建项目`，填写项目名称，选择行业模板。
3. 系统自动生成：
   - 前台页面配置（`pageSchema`，含菜单、布局、模块、数据源绑定）
   - 项目页面清单（`studio_project.pages_json`）
   - 每页模块的演示数据（`studio_project.datasets_json`）
   - 每页业务集合种子记录（`studio_record`）
   - 项目帮助中心内容
4. 点 `发布项目`，前台即可用 `tenantId + projectId + pageId` 打开。

创建项目后，前台和后台通过 URL 参数共享上下文：

- 前台：`/?tenantId=local-bjgd&projectId=proj-forest&pageId=page-forest-home&innerToken=mock-inner-admin#/`
- 后台：`/#/admin/project?projectId=proj-forest&pageId=page-forest-home&tenantId=local-bjgd`
- 帮助：`/#/help?projectId=proj-forest&tenantId=local-bjgd`

## 3. 页面与模块

每个页面固定六类模块，保证不同行业有统一的交付骨架，但内容和主视觉完全不同：

| 模块 | 组件 | dataset | 作用 |
|---|---|---|---|
| KPI | `FreeStatCard` | `kpi` | 核心指标卡 |
| 结构 | `FreeChart` | `mix` | 环图/占比 |
| 主视觉 | `IndustryScene` | `map` | 中心 GIS/2D 场景 |
| 排行 | `FreeChart` | `rank` | 分场/分队对比 |
| 业务列表 | `FreeTable` | `list` | 报警/事件/动态 |
| 明细台账 | `FreeTable` | `detail` | 任务/物资/成本台账 |

中心主视觉不是一张固定底图，而是按页面传入不同 `options.industry`：

- `forest-overview`
- `forest-fire`
- `forest-patrol`
- `forest-livestock`
- `forest-ecology`

`IndustryScene.vue` 内置对应场景，并通过 `source.nodes` 接收本页监测点。新增行业时只需要新增场景 key 和模板数据，不需要改页面骨架。

## 4. 后台业务数据

后台 `项目管理 → 业务数据` 按页面展示业务集合，支持新增、编辑、删除：

- 左侧：项目页面列表（林场总览、火险监测、巡护管理、畜牧存栏、生态分析、视频监控）。
- 右侧：当前页面的业务表格，列定义来自页面模板。
- 保存后写入 `studio_record`，前台 `list` 数据源读取同一份记录，刷新即同步。

后台侧边栏在带 `projectId` 时会动态显示项目页面入口，每个入口直接进入对应页面的业务数据，不再只有平台级的化工报警列表。

## 5. 接口清单

### 项目与页面

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/studio/templates` | 行业模板列表 |
| GET | `/api/studio/projects?tenantId=` | 项目列表 |
| POST | `/api/studio/projects` | 创建项目 `{name,industry?,template?,tenantId?}` |
| GET | `/api/studio/projects/:id?tenantId=` | 项目详情（页面 + 模块 + 绑定） |
| POST | `/api/studio/projects/:id/publish` | 发布项目 |
| GET | `/api/studio/projects/:id/help?tenantId=` | 项目帮助中心 |
| GET | `/api/studio/projects/:id/data/:pageId/:dataset` | 页面数据（前台绑定） |

### 数据源绑定

`PATCH /api/studio/projects/:id/pages/:pageId/modules/:moduleId/binding`

```json
{
  "binding": {
    "type": "rest",
    "url": "/api/forest/fire/points",
    "method": "GET",
    "poll": 15000
  },
  "tenantId": "local-bjgd"
}
```

MQTT 示例：

```json
{
  "binding": {
    "type": "mqtt",
    "topic": "forest/fire/points/+/status",
    "qos": 0
  },
  "tenantId": "local-bjgd"
}
```

`poll` 单位毫秒，范围 1000 ~ 3600000；后台表单按秒展示。

### 业务记录

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/studio/projects/:id/collections?tenantId=` | 按页面返回业务集合 |
| POST | `/api/studio/projects/:id/collections/:pageId/:moduleId/records` | 新增记录 |
| PATCH | `/api/studio/projects/:id/collections/:pageId/:moduleId/records/:recordId` | 修改记录 |
| DELETE | `/api/studio/projects/:id/collections/:pageId/:moduleId/records/:recordId` | 删除记录 |

新增/修改请求体：

```json
{ "record": { "time": "09:32", "route": "北山 1 号线", "ranger": "张伟" }, "tenantId": "local-bjgd" }
```

### 数据返回结构

| dataset | 结构 |
|---|---|
| `kpi` | `{ "items": [{label,value,unit,trend,color}] }` |
| `mix` | `[{ "name": "肉牛", "value": 42 }]` |
| `map` | `{ "nodes": [{name,x,y,status}] }` |
| `rank` / `trend` | `{ "categories": [], "series": [{name,data}] }` |
| `list` / `detail` | `{ "list": [{...}] }` |

接真实系统时保持结构不变，只替换绑定地址；字段名按页面列定义映射。

## 5.1 现场接口接入（REST / MQTT）

后台项目卡新增「现场接入」：一次把该项目全部页面模块接到同一现场网关，不再逐模块手填。

**REST 网关**

- 填基地址，例如 `http://10.10.20.5:8080/field`，系统按
  `/<projectId>/<pageId>/<dataset>` 自动拼出每个模块的现场地址。
- 前台仍请求本地 `/api/studio/projects/:id/data/:pageId/:dataset`；服务端代理请求现场地址，浏览器不跨域。
- 绑定中同时保存 `url`（本地代理）与 `fieldUrl`（现场真实地址），后台列表展示 `fieldUrl`。
- `poll` 默认 5 秒；服务端在轮询周期内复用最近值。

**MQTT 接入层**

- 填 Topic 前缀，系统按 `/<projectId>/<pageId>/<dataset>` 生成每个模块的 Topic。
- MQTT Broker / 物联平台通过桥接程序把消息 POST 到
  `/api/studio/projects/:id/ingest/:pageId/:dataset`，body 为 `{ "data": ... }`。
- 没有推送时回退模板演示数据，页面不空白。

**联调与状态**

- 面板逐模块显示「已连通 / 待联调 / 异常」、最近一次耗时与错误原因。
- 「联调」立即请求一次接口；「刷新状态」读取 `GET .../data-sources/status`。
- 现场接口超时（3.5 秒）或 HTTP 非 2xx 时，`data()` 回退种子数据，并在状态里保留错误，不阻塞大屏。
- 本地联调可使用 `tools/field-gateway/server.mjs`（`node tools/field-gateway/server.mjs`，默认 `:4010`），它按标准路径返回带时变模拟量的 JSON；生产接入时把基地址换成客户 SCADA/API 网关即可。

## 6. 用 AI 实现一个工业项目的操作流程

1. **定业务**：明确行业、监测对象、报警规则、处置角色、统计口径。
2. **生成骨架**：让 AI 选择/生成行业模板，输出页面清单、每页六模块、中心主视觉场景、后台业务集合、帮助中心。
3. **生成数据契约**：为每页每个 dataset 生成字段、示例数据、REST/MQTT 绑定，先用模拟数据跑通。
4. **接现场数据**：后台「现场接入」一次绑定全项目 REST 基地址或 MQTT Topic 前缀，再逐模块联调；断流自动回退演示数据。
5. **补业务闭环**：在 `业务数据` 维护记录，验证前台报警 → 详情 → 后台处置 → 前台回显。
6. **逐页验收**：主视觉是否属于本行业、模块标题与数据是否匹配、详情是否可点、后台是否有对应集合、帮助中心是否有本页说明。
7. **沉淀模板**：验收通过后固化为行业模板，下次一键创建。

## 7. 新增一个行业要改什么

1. 新增模板文件（参考 `apps/server/src/modules/studio/gas-template.ts` / `chem-template.ts`）：
   - `MENUS`：顶部菜单
   - `PAGES`：页面标题、副标题、KPI/MIX/RANK/LIST/DETAIL
   - `MAP_NODES`：每页监测点
   - `BUSINESS_COLLECTIONS`：后台业务集合
   - `buildXxxPages / buildXxxManifestPages / buildXxxDatasets / buildXxxBusinessCollections` 四件套
2. 在 `apps/web/src/components/scene/IndustryScene.vue` 新增该行业每页场景 key，配置区域、道路、建筑、节点、文字。
3. 在模板 `moduleDefs` 里按页面传入不同 `options.industry`，不要所有页面共用同一个场景。
4. 在 `TEMPLATES` 注册模板，并在 `ProjectStudioService` 的模板分支里接入数据集/业务集合/帮助中心。
5. 补该行业 API 接入手册：字段字典、接口地址、MQTT Topic、报警处置流程。

## 8. 验收清单

- [ ] 前台顶部菜单与项目页面一致，切换页面不丢 `tenantId/projectId`。
- [ ] 每页中心主视觉属于本页业务，不是通用厂房/通用地图。
- [ ] 每页模块标题与数据匹配，指标、结构、排行、列表、台账口径一致。
- [ ] 列表/台账“详情”可点击，能打开明细抽屉。
- [ ] 后台侧边栏有项目页面入口，每个页面有对应业务数据集合。
- [ ] 新增/编辑/删除记录后，前台列表刷新同步。
- [ ] 后台数据源可切换 REST/MQTT，保存后前台按新地址取数。
- [ ] 帮助中心有项目接入指南 + 每页说明 + API 文档下载。
- [ ] 发布后从外网/内网地址访问，页面与后台均可用。

## 9. 当前边界

- 正式模板三套：`forest`（6 页 / 48 数据源，生态分析 8 模块）
- 生态分析页按 3/3/1 布点：左列 KPI + 用地结构环图 + 用地明细表，右列分场对比 + 生态指标 + 修复台账，底部生态项目台账；环图中心显示业务语义标题，不再显示浮点总数。、`gas`（5 页 / 30 数据源）、`chem`（5 页 / 30 数据源）；同一套创建、后台、帮助、现场接入接口通用。
- REST 现场接入已打通「批量绑定 → 服务端代理 → 缓存/超时/回退 → 逐模块联调」；MQTT 采用「网关桥接 + `/ingest` 推送最近值」，服务端未内置 MQTT Broker 客户端。
- 业务记录是通用键值记录，复杂主数据（设备台账、组织权限）后续可接独立业务表。
- 私有化按项目导出独立包尚未实现；当前同一平台内按 `tenantId + projectId` 隔离。
