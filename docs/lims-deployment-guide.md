# LIMS 部署与数据库说明（一线交付版）

> 适用版本：Smart-Screen-AI · LIMS 竖切（§38–§48）
> 代码根：`ai-screen-platform`，分支 `main`
> 本文所有配置项与数字都来自代码和本机实测，不写"建议值"充数；没实现的能力会明确标成"未实现"。

---

## 1. 这套系统到底是什么形态

一句话：**一个 Node 进程 + 一个 SQLite 文件 + 一个 nginx**，三件东西就能对外提供完整的 LIMS 闭环。

```
              ┌────────────── 用户侧 ──────────────┐
              │ 实验室后台（PC 浏览器，hash 路由）  │
              │ 移动端 H5（手机浏览器，扫码接样）    │
              │ 客户验真页（公开，扫码打开）        │
              └───────────────┬───────────────────┘
                              │ HTTPS
                    ┌─────────▼─────────┐
                    │      nginx        │  443/80 → 静态 + 反代
                    │  /  → web/dist    │
                    │  /api/ → :3000    │
                    └─────────┬─────────┘
                              │ 127.0.0.1:3000
                    ┌─────────▼──────────────────────────┐
                    │  Node 22 · NestJS 10（单进程）      │
                    │  modules/lims · auth · admin ...   │
                    └─────────┬──────────────────────────┘
                              │ node:sqlite（同步 API，WAL）
                    ┌─────────▼──────────────────────────┐
                    │ /var/lib/ssai/                     │
                    │   app.db       业务库（单文件）     │
                    │   app.db-wal   写前日志（自动）     │
                    │   lims-attach/ 原始记录/照片/签名图 │
                    │   auth.secret  会话密钥（未下发时） │
                    │   configs.json 大屏页面配置         │
                    └────────────────────────────────────┘
```

**为什么不做"前后端两个容器 + 数据库容器"**：一线实验室的日委托量普遍在几十到一两百单，SQLite 单文件在这个量级上比 PG 更快、更省运维，而且"备份 = 拷一个文件 + 一个目录"，客户自己的 IT 就能干。多节点、读写分离才需要 PG（见 §4.3，当前**未实现**，不要被 `SSAI_DB_DRIVER` 误导）。

---

## 2. 技术栈（后端到底是什么）

| 层 | 选型 | 版本 | 说明 |
|---|---|---|---|
| 运行时 | Node.js | **22.x（必须 ≥22.5）** | 数据库用的是内置 `node:sqlite`，Node 20 没有 `DatabaseSync`，起服务直接 `Cannot find module 'node:sqlite'` |
| 框架 | NestJS | `^10.4.15` | `@nestjs/common/core/platform-express/config`，Express 适配器 |
| 入口 | `apps/server/src/main.ts` | — | `enableCors({origin:true, credentials:true})` + `setGlobalPrefix('api')`，`PORT` 默认 3000 |
| 数据库 | `node:sqlite` `DatabaseSync` | 内置 | 文件 `$SSAI_DATA_DIR/app.db`，WAL 模式，**同步 API**（无连接池概念） |
| 文档产物 | `pdfkit` 0.21 / `docx` 9.16 / `xlsx` 0.18.5 | — | 报告 PDF、Word、导入解析 |
| 二维码 | `qrcode` | — | 报告验真码，内容是 `${SSAI_PUBLIC_BASE}/#/lims/verify?no=...` |
| 校验 | `zod` | — | 入参校验 |
| 前端 | Vue 3 + TypeScript + Vite | — | `apps/web`，构建产物 `apps/web/dist`，hash 路由 |
| 包管理 | pnpm 9 workspace | `packageManager: pnpm@9.0.0` | monorepo：`apps/web`、`apps/server`、`packages/*` |

**数据访问方式**：`DatabaseService`（`modules/data-platform/db/database.service.ts`）包一层 `DatabaseSync`，对外只暴露 `all/get/run/exec`。所有业务 SQL 都是手写 SQLite 方言（`substr`、`||` 拼串、`WITH RECURSIVE` 造日历）。这一点决定了迁移 PG 不是"改个驱动名"（见 §4.3）。

**模块清单**（`apps/server/src/modules/`）：`admin`（菜单/权限/用户）、`auth`（账号密码 + 会话）、`lims`（本文主角）、`agent`、`assets`、`basemap`、`campus`、`configs`、`data-platform`、`gateway`、`hr`、`medical`、`mock`、`projects`、`security`、`studio`。

---

## 3. 端口与目录

| 项 | 值 | 备注 |
|---|---|---|
| 后端 HTTP | `3000` | `PORT` 可改；只监听回环，由 nginx 暴露 |
| 前端 dev | `5173` | `pnpm dev:web`，仅开发用 |
| nginx | `80 / 443` | 生产入口 |
| 数据目录 | `/var/lib/ssai` | `SSAI_DATA_DIR`；**这块盘就是备份对象** |
| 附件目录 | `/var/lib/ssai/lims-attach` | 原始记录、现场照片、签名图，按 `sha256` 存 |
| 代码目录 | `/opt/ssai` | systemd `WorkingDirectory` |
| 备份目录 | `/var/backups/ssai/<时间戳>/` | `backup.sh` 产出 |
| 环境变量文件 | `/etc/ssai/ssai.env` | 权限 `600`，属主 root |

**数据目录必须独立挂盘**：和代码同盘时，一次 `rm -rf /opt/ssai` 会把库一起带走。

---

## 4. 数据库：现状、边界、迁移

### 4.1 现状

- 引擎：SQLite 3（Node 内置），**WAL 模式**，`synchronous` 默认。
- 单文件：`app.db`（本机当前 **4.1 MB**：11 委托 / 17 样品 / 35 任务 / 10 报告 / 222 条审计 / 5 个导入批次）。
- 连接数：1 个进程 1 个连接，所有请求串行写入。这是 SQLite 的硬约束，也是它在这个规模下"不会写坏"的原因。
- 事务：写操作按业务语义分组（如"导入写入"整批一个事务，中途失败整批回滚）。

### 4.2 表清单（LIMS 域）

| 表 | 作用 | 关键列 |
|---|---|---|
| `lims_entrust` | 委托单 | `client / biz_type / category_id / status / due_at`；商务扩展见 §4.2.1 |
| `lims_sample` | 样品 | `code / status(sampled→received→stored→outbound→completed) / received_at / lat,lng / container / amount_text / preservation / location / anomaly / stored_at,by` |
| `lims_task` | 检测任务（样品 × 项目） | `status(pending→entered→crossed→reviewed→approved) / result / unit / judge / lod` |
| `lims_report` | 报告 | `no / status(draft→checked→reviewed→approved→void) / snapshot / verify_code / fingerprint / supersedes / void_reason` |
| `lims_sign` | 签名（任务三级 + 报告三级） | `step / user_id / pwd_hash / content_hash / signed_at` |
| `lims_sign_profile` | 手写签名图 | `user_id / image(png base64)` |
| `lims_qc` | 质控 | `task_id / kind(blank\|parallel\|spike\|curve) / data / rpd / pass` |
| `lims_attach` | 附件（原始记录/照片） | `entity(task\|report\|sample) / entity_id / sha256 / bytes` |
| `lims_audit` | 审计链 | `seq / actor / action / payload / prev_hash / hash` |
| `lims_standard` / `lims_method` / `lims_category` / `lims_item` | 标准库 / 方法 / 类别 / 检测项 | `lims_item`: `unit / limit_value / lod / decimals / judge_type` |
| `lims_env_point` / `lims_env_reading` | 环境点位与读数 | `temp / humidity / pressure / alarm` |
| `lims_field_job` | 采样排单/现场派工 | `planned_at/end_at / vehicle_id / instrument_ids(JSON) / container_plan / preservation / conflict_override / status / lat,lng` |
| `lims_import` | 仪器文件导入批次 | `status(preview→applied/discarded) / fingerprint / header_json / rows_json / stats_json` |
| `lims_idem` | 移动端离线幂等键 | `key / response` |
| `lims_equipment` | 仪器设备台账 | 编号/型号/厂家/位置/校准日期/校准机构/保管人/能力 |
| `lims_vehicle` | 采样车辆台账 | 车牌/车型/类型/状态/核载/里程/年检/保险/保管人 |
| `lims_staff_cert` | 人员资质与上岗证 | 人员/职称/证书号/发证机构/有效期/授权项目 |
| `lims_customer` | 客户档案与商务开票信息 | 联系人/业务员/地址/发票抬头/税号/开户行/账号/等级 |

#### 4.2.1 委托商务字段与单据打印（2026-12-28 P0）

`lims_entrust` 在原有委托、状态、交期字段上平滑增加以下列；服务启动时通过 `ALTER TABLE ... ADD COLUMN` 补列，老库无需手工迁移，历史单据新字段为空时打印页显示 `—` 或按默认口径展示：

- 客户联系：`contact / phone / email / address / salesperson`
- 报告交付：`report_delivery(pickup|email|mail) / report_copies`
- 费用发票：`amount / paid_status(unpaid|partial|paid) / invoice_status(none|issued) / invoice_title / tax_no`
- 分包与样品：`subcontract(none|partial|full) / subcontract_org / residual_sample(return|destroy|storage) / preservation / agreement`

接口：

- `GET /api/admin/lims/entrusts/:id` 返回 `{ entrust, samples, tasks }`，样品含接样人、接样时间、状态条件和保存要求，可直接驱动委托书、样品标签、交接单。
- `PATCH /api/admin/lims/entrusts/:id` 仅允许商务/交付/备注/交期字段；枚举、金额、份数在服务端校验，局部更新按旧值合并，变更写入 `lims_audit`，动作 `entrust.biz_update`。状态流转仍走原有业务动作接口，不能通过该 PATCH 改状态。
- 前端路由：`#/admin/lims/entrusts/:id/print`，含“委托书 / 样品标签 / 交接单 / 商务信息”四个页签和浏览器打印/另存 PDF；打印样式隐藏后台侧边栏、顶栏和操作按钮。

权限口径：`lims:entrust:update`、`lims:resource`、`lims:job` 只发给主管/授权管理角色；普通检测员可处理检测任务和原有委托创建，但不能改发票、税号、金额、分包约定等商务条款。实测 admin 全量放行；`lab01` PATCH 委托商务返回 403，`lab03`（实验室主管）可访问资源台账和商务更新。

#### 4.2.2 样品实物信息、库位与异常闭环（2026-12-28 P0）

`lims_sample` 在采样、接样、状态流转字段上平滑增加：

- 包装数量：`container`（容器/包装）、`amount_text`（数量/规格，保留 `2×500mL` 这类业务文本）
- 保存与库位：`preservation`（样品级保存要求；为空时详情和打印回退委托单保存要求）、`location`（冷库/样品架/格口）
- 异常与入库：`anomaly`（破损、泄漏、缺量、标签或冷链异常）、`stored_at / stored_by`

接口：

- `GET /api/admin/lims/samples` 列表直接返回容器、数量、保存条件、库位和异常，支持关键字与状态筛选。
- `GET /api/admin/lims/samples/:id` 返回样品卡片和最近 30 条样品审计事件；前端“档案/库位”抽屉展示资料表单与流转履历。
- `PATCH /api/admin/lims/samples/:id` 仅允许 `container / amountText / preservation / location / anomaly`，字符串长度服务端截断，空字符串可清空样品级覆盖值；变更写 `sample.info_update`，记录字段前后值。
- `POST /api/admin/lims/samples/:id/status` 保持原状态机；`received → stored` 时可顺带提交库位/容器/数量/保存条件/异常，写入 `stored_at / stored_by` 和 `sample.status` 审计。未传库位的旧一键入库仍可执行，不强制历史数据补录。
- `POST /api/admin/lims/samples/:id/receive` 支持移动端接样时登记运输/外观状态、容器、数量、保存要求、异常和接样备注；异常枚举扩展为 `normal/cold/frozen/damaged/leak/insufficient/label_missing`。
- 样品标签展示包装、样品级或委托级保存条件、库位；样品交接单展示包装数量与异常/外观说明。

权限口径：样品资料和入库属于一线样品流转，接口使用 `lims:sample:move`，检测员、收样员和主管可操作；商务金额、资源台账、派工调度仍按更高权限收口。2026-12-28 本地实测：admin PATCH 正常写入，非字符串字段返回 400；`lab01` 具备 `lims:sample:move`，可更新库位；`lab03` 空 PATCH 返回 `changed:0`；样品详情可读取 `sample.status` 与 `sample.info_update`，审计表 `lims_audit` 有对应前后值记录。

#### 4.2.3 采样排单、车辆仪器与冲突校验（2026-12-28 P0）

`lims_field_job` 在原派工状态机上平滑增加计划结束时间、采样地点、车辆、仪器集合、容器/数量方案、保存条件和强制冲突原因；新增 `lims_vehicle` 车辆台账，并复用 `lims_equipment` 作为仪器资源。

接口：

- `GET /api/admin/lims/field-jobs?date=YYYY-MM-DD&status=`：按日期查看排单；有 `lims:job` 的调度角色同时获得 `staff/options.vehicles/options.instruments`，现场账号仍只看自己的派工单。
- `POST /api/admin/lims/field-jobs/schedule-conflicts`：按人员、车辆、仪器和时间窗口预检冲突，返回冲突资源、占用派工单和校准/年检预警。
- `POST /api/admin/lims/field-jobs`：正式排单。待接单/已接单任务参与时间重叠计算；未填结束时间的历史单按开始后 2 小时估算。维修/停用车辆、非在用仪器、校准过期仪器直接拦截；时间冲突默认返回 `409`，只有传 `force=true` 且填写至少 4 个字调度原因时允许强制排单。
- `POST /api/admin/lims/resources/vehicles`、`PATCH /api/admin/lims/resources/vehicles/:id`：车辆台账维护，权限同为 `lims:resource`。
- 排单审计动作仍为 `job.dispatch`，detail 中记录时间、车辆、仪器、容器方案、保存条件、冲突列表、是否强制和原因；接单、拒单、完成、撤回状态机不变。

2026-12-28 本地实测：同一人员/车辆/仪器在 `2027-01-15 09:00–11:00` 重复排单时，预检返回 3 类冲突，正式提交返回 `409`；无强制原因返回 `400`；填写原因后强制成功且审计包含 `conflicts=3,force=true`；维修车辆返回 `400`；`lab01` 调用调度预检返回 `403`；`?date=2027-01-16` 只返回当日两条排单。

#### 4.2.4 检测派工、提交校核/审核/批准选人（2026-12-29 P0）

检测任务在原状态机 `pending → entered → crossed → reviewed → approved` 上增加当前责任人冗余字段：检测员、校核人、审核人、批准人；每次指派、改派、提交送审和交接意见追加到 `lims_task_route`，并写 `task.route.test/cross/review/approve` 审计。

接口：

- `GET /api/admin/lims/tasks`：任务行返回 `analystId` 与四类责任人 ID/姓名，同时返回 `staff` 候选账号及 `canEnter/canCross/canReview/canApprove/canAssign` 聚合权限标记。候选资格来自用户全部角色的 `admin_role.perms`，不采信前端传参。
- `POST /api/admin/lims/tasks/assign` 或 `POST /api/admin/lims/tasks/:id/assign`：支持 `{ids?: string[], id?: string, stage, assigneeId, note}`；`stage` 为 `test/cross/review/approve`，批量上限 100 条，整批事务，任一任务状态或四眼规则不满足则整批回滚。
- `POST /api/admin/lims/tasks/:id/sign`：签名仍校验步骤状态、签名密码、录入人不自校和相邻签名不能同一人；若该环节已指定责任人，非指定账号（超级管理员除外）返回 `403`。历史任务责任人为空时保持“有环节权限即可签”，避免升级锁死旧演示数据。

授权口径：`lims:task:assign` 只默认发给实验室主管/管理角色；普通检测员可在自己完成录入后选择校核人，校核人可提交审核人，审核人可提交批准人。服务层还会校验上一实际处理人：非主管账号不能代替上一环节提交；提交给录入人、上一签名人或自己时返回 `400`。

2026-12-29 云主机全新 SQLite 库实测：`lab01` 派检测员返回 `403`；`lab03` 指派 `lab01` 后，`lab01` 录入结果并尝试自校核返回 `400`，改派 `lab02` 成功；`lab03` 虽有签名权限但不是指定校核人，校核返回 `403`；错误签名密码返回 `400`；`lab02` 校核、`lab03` 审核成功；审核人自批准返回 `400`，改派 `lab02` 后批准成功。最终任务为 `approved`、3 条签名，审计顺序包含 `task.route.*`、`task.result` 和 `task.sign.*`。`nest build`、`vue-tsc --noEmit`、`vite build` 均通过。

#### 4.2.5 可配置编号规则、基础资料导入与已发号追溯（2026-12-29 P0）

新表 `lims_code_rule`（`kind/label/enabled/segments/separator/reset_period/seq_length/start_seq/last_no/updated_by/updated_at`，`UNIQUE(tenant_id,kind)`）。首次启动为委托单号、样品编号、报告编号各灌一条与旧格式**完全等价**的默认规则（`WT/YP/BG` + `yyyyMMdd` + 4 位、按日重置），已有规则不被覆盖，所以升级不会改变现场单号观感。

接口：

- `GET /api/admin/lims/numbering`：三类规则的当前配置、未来 3 个示例号、`previewSource=rule|legacy`、`previewSkipped`、`legacyKey`、`lastNo`。
- `POST /api/admin/lims/numbering/preview?kind=`：只预览不落库；**与真实取号同口径**，撞上历史单号自动顺延，返回 `previewSkipped` 告知跳过了几个号。
- `PATCH /api/admin/lims/numbering/:kind`：保存规则，写 `numbering.update` 审计（含改前改后完整配置）。
- `GET /api/admin/lims/numbering/issued?kind=&limit=`：已发出的号清单（单号 / 对象或客户 / 生成时间 / 创建人），用于向客户证明"改规则不动历史号"。
- `GET /api/admin/lims/import/master/meta`、`POST /api/admin/lims/import/master?kind=&filename=`：客户档案 / 人员资质 / 仪器设备 / 采样车辆四类基础资料的 CSV、TXT、XLSX 导入（原始流上传），先预览 `master.preview` 再勾选写入 `master.apply`，落 `lims_import` 批次（`kind=master:<kind>`）。

规则约束：最多 6 段、必须有且只有一个流水号段、固定文本非空且 ≤12 字符、日期格式限 `yyyyMMdd/yyyyMM/yyyy/yyMMdd/yyMM/MMdd`；停用规则立即回退旧格式取号并如实预览，不会显示"会自动拼规则"的假象。

导入口径：表头按中文名识别，自动去掉括号说明、`*` 号和空格，`开票抬头/开票名称/发票名称`、`统一社会信用代码` 等别名都能认；认不出的列在预览里列明但不写入。自然键为客户名称 / 上岗证编号 / 资产编号 / 车牌号，同键视为更新（只覆盖表里出现的字段），文件内重复与已知必填缺失逐行给出原因，单行失败不影响其它行。

权限与菜单：新增 `lims:numbering`（读编号规则与已发号）、`lims:numbering:update`（改规则）、`lims:resource:import`（基础资料导入），`mgrPerms` 默认包含三项；后台"资源管理"分组新增"基础资料导入""编号规则"两个菜单。

2026-12-29 云主机全新 SQLite 库实测：默认规则预览 `WT202612290003` 与实际取号一致；改成 `WT-2026-0001`（`yyyy` + `-` + 4 位、按年重置）后连续发出 `WT-2026-0001`、`WT-2026-0002`；两个流水段或空文本段返回 `400` 且文案可读；样品规则改 `YP-{yyMM}-3 位` 后样品号 `YP-2612-001`、`YP-2612-002`；停用样品规则后新建委托的样品号回退为 `YP202612290001/0002`，同时预览也显示旧格式；把起始号改回 1 时预览跳到 `WT202612290006` 并提示"5 个号已被占用"（与随后实际取号一致，不重号）；`lab01` 读编号规则、已发号和类目元数据均 `403`，`lab03` 均 `200` 且 PATCH 成功；客户 CSV 预览 `4 行 / 新增 2 / 错行 2`，文中重复行与缺客户名称行给出行级原因，写入 `applied=2`，同文件二次导入变为 `updated=2`；车辆 CSV 写入后回读车牌、座位与里程；审计 `audit/verify` 返回 `ok:true`。

**客户迁移口径**：老系统切过来时，先把历史单号随数据导入，再把"起始流水号"填成老系统当日最后一位 + 1；起始号只在当前周期流水为空时生效，已有流水时一律从真实下一个号继续，所以不会出现重号或回头重编。

#### 4.2.6 工作台外壳：多页签、左树、主从表（2026-12-29 P0）

评审和一线对成熟商业 LIMS 的第一印象来自"壳"：左边树、上面一排页签、列表点一行下面出明细。本版按这个习惯改造，只改交互组织方式，不改数据口径和权限。

- **多页签**：登录后进入 `/admin/lims/*` 时，访问过的页面写入 `sessionStorage['lims_tabs']`，页签标题优先取后台菜单标题（避免刷新后显示路由旧名），`/print` 打印页不进页签。关闭当前页签跳相邻页签，全关回工作台。页签条在 `AdminLayout.vue` 的 `.ad-tabs`，仅在 LIMS 域出现，不影响其它行业后台。
- **左树**：委托页左树分两组，第一组按事实进度（待接样 / 检测中 / 已出报告，由"有无报告、已批准数"推导，不依赖库里可能滞后的 `status`），第二组是重点关注（已逾交期、有超标项、可出待出报告、已出报告）。左树只做视图过滤，不产生查询副作用，计数来自当前已加载列表，断网或无权限时不会额外打接口。
- **主从表**：上方列表限高滚动、表头吸顶，列含任务单号 / 委托单位 / 类型 / 样品 / 检测项 / 已批准 / 超标 / 交期 / 报告 / 状态；点行展开下方明细，四个页签为基本信息、样品、检测项、商务与单据。样品页签可直接进样品档案抽屉改库位/异常，商务页签给委托书、标签、交接单打印入口。再次点击同一行收起，刷新列表会同步刷新已选明细，选中单被删除时自动清空。

口径说明：`lims_entrust.status` 仍由后端在关键节点推进，前端展示用"事实进度"是为了让已出报告的单不再显示"待接样"；这不改动数据库状态机，也不影响报告拦截和签名规则。

2026-12-29 Mac 本地实测（lab03，headless Chrome + 真实接口）：委托页 30 行、左树"全部 30 / 待接样 15 / 已出报告 13 / 检测中 2"与列表一致；点"有超标项"过滤为 12 行；选中行后明细 17 个字段、样品 2 条、检测项 4 条均正确渲染；访问资源台账后页签条为"LIMS 工作台 / 委托任务单 / 资源台账"；控制台零报错，`vue-tsc --noEmit` 与 `vite build` 通过。

踩坑记录：页签恢复逻辑必须在 `tabs` 与 `loadTabs` 定义之后执行，否则 setup 阶段命中 TDZ 直接白屏（`Cannot access 'tabs' before initialization`）；明细区不要复用任务抽屉的深色 `.kv` 类，改独立 `.dkv`，否则浅色主题下灰底黑字不可读。

#### 4.2.7 试剂 / 标准物质 / 耗材：批次账与出入库（2026-12-29 P0）

评审看"料"这一本账时，问的不是"有没有试剂列表"，而是"这瓶什么时候过期、还剩多少、上次用在哪批样品"。所以库存不写在主档上，主档只存物料属性，库存和效期全部落在批次上，领用单独记流水。

三张表：

- `lims_reagent`：物料主档（`kind=reagent|standard|consumable`、编号、名称、规格、级别、CAS、供应商、目录号、单位、保存条件、危化警示、安全库存、存放位置、启停状态）。
- `lims_reagent_batch`：批次（批号、入库量 `qty_in`、剩余 `qty_left`、生产/有效期、开封时间、证书 COA 编号、状态 `in_stock|depleted|quarantine|scrapped`、入库人与时间）。
- `lims_reagent_use`：领用流水（批次、数量、用途、关联样品编号、领用人、时间）。

接口：

- `GET /api/admin/lims/reagents?keyword=&kind=&alert=`：列表返回每项库存合计、在库批次数、过期/临期批次数、最近效期、低库存与已用完标记；`summary` 始终按全量算，切"只看临期"时顶栏数字不缩水。
- `GET /api/admin/lims/reagents/:id`：主档 + 批次（带 `expiryState`）+ 最近 30 条领用流水。
- `POST /api/admin/lims/reagents`、`PATCH /api/admin/lims/reagents/:id`：建/改主档，名称必填、安全库存必须非负。
- `POST /api/admin/lims/reagents/:id/batches`：入库，批号必填且同物料下不可重复，入库量 > 0；标准物质必须填有效期。
- `POST /api/admin/lims/reagents/batches/:id/consume`：领用，校验批次在库、未过期、数量不超过剩余，用途必填；扣减后为 0 自动置 `depleted`，同时写流水与审计。
- `PATCH /api/admin/lims/reagents/batches/:id`：隔离 / 报废 / 恢复可用，隔离和报废必须填原因。

权限与审计：读（列表/明细）走 `lims:resource`，写（建改、入库、领用、隔离报废）走新增的 `lims:resource:update`，默认只给实验室主管/管理角色；动作分别写 `reagent.create`、`reagent.update`、`reagent.batch_in`、`reagent.consume`、`reagent.batch_status`，`reagent.consume` 的 detail 含扣减前后数量、用途和样品编号。菜单在"资源管理 → 试剂耗材"。

口径说明：过期批次仍保留在账上（状态 `in_stock` 但展示"已过期"），不计入可用库存也不允许领用，等走报废流程；这与评审"过期物料要能看见、要有处置记录"的要求一致，不做静默删除。

2026-12-29 Mac 本地实测：演示库 6 项物料共 8 个批次，其中 1 个过期、1 个 18 天内到期、5 项低于安全库存；`lab01` 调入库返回 `403`，`lab03` 建"总磷标准溶液"成功；标准物质不填有效期返回 `400`；正常入库 `3 支` 后领用 `99` 返回 `400`、缺用途返回 `400`、领用 `1.5 支` 成功且明细剩余为 `1.5`、领用流水 1 条；批次过期后"领用"按钮禁用、状态显示"已过期"。浏览器实测列表 7 行、左树 8 个分组计数与列表一致、"有过期批次"过滤为 1 行、批次抽屉正常渲染，控制台零报错，`vue-tsc --noEmit` 与 `vite build` 通过。

**客户迁移口径**：老系统的试剂台账如果只有"当前库存"没有批次，导入时按"一个物料一个期初批次"落库（批号填 `期初-迁移`，有效期按客户提供的最早到期日），后续再按真实批次入库；领用流水从迁移时点开始记，历史领用不补造。

#### 4.2.8 采样排单：时间窗 / 人车仪器 / 容器保存 → 现场确认 → 审核（2026-12-29）

采样类委托（`biz_type=sampling`）转成采样计划后，一张排单表就能看全：哪天几点、谁去、开哪辆车、带哪些仪器、采哪些点、用什么容器怎么保存。计划状态机 `planned → executing → submitted → checked`，`cancelled` 可从待执行直接终止。

- 表字段（`lims_sampling_plan` 增量）：`start_time`、`end_time`（HH:mm）、`vehicle_id`、`instrument_ids/names`、`container_plan`、`preservation`、`requirement`、`conflict_override`、`override_reason`。老计划没有时间窗的按整天占用，不做静默迁移。
- 接口：`GET /sampling/meta`（采样点、采样类委托、人员、可用车辆、在用仪器）、`GET/POST /sampling/plans`、`PATCH /sampling/plans/:id`（只允许待执行改排单信息）、`POST /sampling/plans/:id/status`。
- 排单冲突：同一时间窗内，同一人、同一车、同一仪器只能出现在一张仍占资源的计划上（待执行/采样中/待审核）；命中返回 `409` 并列出冲突计划，确需排则带 `force=true` + 至少 4 个字的调度说明，落 `conflict_override=1` 与原因，审计记 `sampling.plan.create` 的 conflicts/override。
- 资源校验：车辆必须"可用"；仪器必须"在用"且校准未过期，30 天内到期给 warning 不拦。
- 现场确认：提交 `submitted` 必须填监测日期、现场确认人、采样人员（另有 GPS、生产设备、环保设施、设计/实际负荷可选），确认 JSON 与提交时间留痕；审核 `checked` 需 `lims:sampling:check`，开始采样只有组长或管理员能点。
- 权限：`lims:sampling`（查看）、`:create`、`:submit`、`:check`；主管全给，检测员只给查看。`lab01` 建计划实测 403。
- 前端：`AdminLimsSamplingPage.vue` 由卡片改为高密度主表（9 列：单号、客户/样品、计划时间、组长·人员、车辆/仪器、采样点、容器/保存、状态、操作）+ 右侧明细抽屉（排单信息 11 项、现场确认 9 项、取消计划/现场确认/审核按钮）+ 新建计划弹窗（委托、日期、起止时间、组长、随行、车辆、仪器、采样点、容器、保存、要求），冲突时弹窗内直接展示冲突清单并要求填调度说明后才能强制排单。

演示数据：两支计划（2026-12-30 09:00–12:20 待执行；2026-12-26 08:30–15:40 待审核含现场确认），单号走编号规则 `CJ` 前缀，均挂在采样委托 `WT202612280001` 下，3 个采样点、2 名人员、车辆 `京L·S031`、2 台仪器、容器与保存条件已填。空库首次启动自动灌入。

2026-12-29 Mac 实测：冲突排单返回 `409`，冲突项为 `staff 李静 / vehicle 京L·S031 / instrument YQ-008-01`；强制但不填原因 `400`；强制 + 原因 `201`；`lab01` 建计划 `403`；列表 2 行、状态 chips 与行数一致、明细抽屉与新建弹窗正常、控制台零报错。

与"现场派工"的分工：采样排单管"计划与现场确认、采样审核"；现场派工管"派给谁、接单/拒单、到场与完成"，两者共用采样点、车辆、仪器台账，后续批次合并成一个页面。

#### 4.2.9 界面样式约定：白色弹窗 + 浅色控件（2026-12-29）

背景：页面主体已是浅色，但弹窗、按钮、原生控件还留着早期深色主题的写法；macOS 深色模式下再叠加 element-plus 的 dark css-vars，就出现「白弹窗里一排黑输入框」「同一系统里有的弹窗黑、有的白」。

- **弹窗统一白色卡片**：`.modal` / `.dlg` 一律 `#fff` + `1px #dfe8f1` + 12px 圆角 + 轻投影；标题 `#102f49`，页脚 `#fbfdff`，遮罩 `rgba(15,23,42,.45)`。报告预览不再套深色壳，改为白壳 + 浅灰纸张区 `#eef2f7`。
- **控件统一浅色**：输入框、下拉、文本域一律白底 + `#d5e5f1` 描边，并显式声明 `color-scheme: light`。新增 `apps/web/src/styles/lims-light.css`，只在 `.admin-shell.laboratory` 与样品档案抽屉范围内生效，把原生控件（日期选择器、下拉箭头、数字微调、滚动条）拉回浅色，不改大屏与其它工业后台的深色主题。
- **按钮**：默认白底描边，主操作 `#2563eb`，危险操作红描边；表格行内按钮用 `#f8fbff` 浅底，避免白页上出现一排深灰块。
- **下拉不裁切**：统一下拉高度 32px、`padding: 0 30px 0 10px`、关闭原生外观改用内联 SVG 箭头，并清掉与 `height` 冲突的通用 `padding: 6px 9px`。此前「委托单 / 采样负责人 / 车辆」下拉正是被这组 padding 撑高 12px，文字下沿被裁、看起来像被下一行盖住。
- **附件弹窗**：改为「说明条 + 虚线拖拽区 + 已归档列表」三段。每件附件显示类型徽标（IMG/PDF/XLS/DOC/TXT）、文件名、大小、上传人、时间、sha256 首尾各 8 位；右侧「查看 / 复核哈希」，复核结论用绿/红胶囊直接落在行内；支持拖拽上传，点选与拖拽共用同一条上传逻辑。

审计口径：CDP 把 `prefers-color-scheme` 强制为 `dark` 后逐页扫描 14 个 LIMS 页面（dashboard / entrusts / samples / tasks / reports / jobs / quality / sampling / resources / reagents / numbering / master-import / import / audit），检查每个 input / select / textarea 的背景亮度与 `color-scheme`，以及 `.modal` / `.dlg` / `.drawer` / `.panel` / `.rpt-shell` 的表面色。修复前 9 个页面存在深色控件（检测任务页 201 个），修复后 14 页全部 `bad=0 panels=0`。

### 4.3 什么时候必须换 PostgreSQL（当前**未实现**）

**先说清楚**：`SSAI_DB_DRIVER=postgres` 目前只影响"部署自检"的显示（会显示"postgres · 已配置"并判绿），**代码里没有 PG 驱动**。真正切库要改 `DatabaseService` 的实现。这一点必须在报价/交付时说清楚，不能拿环境变量当承诺。

必须换的信号（任一命中）：

1. 需要 **2 个以上应用节点**（双活/灰度/滚动升级不断服）；
2. 需要把审计库、报表库**拆到独立实例**做分析查询；
3. 单日委托 **> 200 单**且并发录入人数 **> 20**（SQLite 写锁会开始出现毫秒级排队，表现为"点保存转一下"）;
4. 客户 DBA 明确要求"数据库必须是集中式、可做主从"。

迁移工作量（按现有代码估）：`DatabaseService` 加 PG 适配（1 人日）+ 全量 SQL 方言替换（`substr`→`substring`、`||` 保留、`WITH RECURSIVE` 保留、`PRAGMA` 全删、`datetime('now')`→`now()`）（3–5 人日）+ 数据搬迁脚本与双跑校验（1 人日）+ 回归（1 人日）。**约 1 周**，不含压测与运维交接。

### 4.4 备份与恢复（已实测）

脚本：`deploy/backup.sh`，产物长这样（本机实测）：

```
/var/backups/ssai/20261228-193215/
  app.db            4.4 MB（sqlite .backup 一致性快照）
  lims-attach.tgz   798 KB（原始记录/照片/签名图）
  meta.json         {"rows":"11 委托 / 17 样品 / 35 任务 / 10 报告 / 222 审计", "bytes":4595712}
  SHA256SUMS        app.db、lims-attach.tgz 的校验值
```

为什么不用 `cp`：库开着 WAL，`cp app.db` 会漏掉还没 checkpoint 的事务。`.backup` 走热备份 API，拿到的一致快照；脚本随后跑 `PRAGMA integrity_check`，不 `ok` 直接失败退出——**宁可这次备份报错，也不要留一份"看起来有、其实坏的"备份**。

**恢复不是"拷回去"**：`deploy/restore.sh` 把恢复拆成可验证的四步，先演练、再动手。

```
# 1) 演练（只校验，不动文件）
$ SSAI_DATA_DIR=.../apps/server/.data SSAI_BACKUP_DIR=.../.backups ./deploy/restore.sh 20261228-202709
[2026-12-28 20:27:25] 校验清单
app.db: OK
lims-attach.tgz: OK
[2026-12-28 20:27:25] 校验备份库
[2026-12-28 20:27:25] 备份内容：28 委托 / 304 任务 / 22 报告
[2026-12-28 20:27:25] 演练模式：校验全部通过，未改动任何文件。加 --apply 才真恢复

# 2) 真恢复（先停服务，再执行）
$ launchctl bootout gui/$(id -u)/com.ssai.dev.server     # 或 systemctl stop ssai-server
$ ... ./deploy/restore.sh 20261228-202709 --apply
[20:27:32] 现有库挪到 .../.data/.restore-20261228-202732
[20:27:32] 现有附件挪到 .../.data/.restore-20261228-202732
[20:27:33] 落库 → .../.data/app.db
[20:27:33] 解附件
[20:27:33] 恢复完成：28 委托 / 304 任务 / 22 报告
[20:27:33] 旧数据备份在 .../.data/.restore-20261228-202732（确认无误后可删）

# 3) 起服务、核对数据
$ launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.ssai.dev.server.plist
$ sqlite3 .data/app.db "SELECT (SELECT count(*) FROM lims_entrust),(SELECT count(*) FROM lims_task),(SELECT count(*) FROM lims_report);"
28|304|22
```

四条硬规矩，写进脚本里不是靠人记：

1. **没有 `SHA256SUMS` 不接受恢复**——无法证明备份完整的恢复等于赌博。
2. 恢复前的库和附件**挪到 `.restore-<时间戳>/`，不删**，恢复错了能退回去。
3. 拷回去的库必须**清掉 `-wal`/`-shm`**，否则 sqlite 会以为还有未归并事务。
4. 恢复后再做一次 `PRAGMA integrity_check`，不是 `ok` 直接告警留现场。

### 4.5 对象存储：本地目录 → S3 兼容（MinIO/OSS/COS）

附件（原始记录、现场照片、签名图）默认落 `SSAI_DATA_DIR/lims-attach`，单机够用。要"多节点共享 / 异地留存"，配四个环境变量即可切：

| 变量 | 说明 |
|---|---|
| `SSAI_OBJECT_STORAGE_ENDPOINT` | `http://minio:9000` 这类 S3 端点（path-style，MinIO/OSS/COS 都兼容） |
| `SSAI_OBJECT_STORAGE_BUCKET` | 桶名，默认 `ssai` |
| `SSAI_OBJECT_STORAGE_KEY` / `_SECRET` | 访问密钥；**端点给了但密钥没给，仍然按本地目录跑**，不会变成"配了 S3 一直在失败" |
| `SSAI_OBJECT_STORAGE_REGION` / `_PREFIX` | 区域（默认 `us-east-1`）/ 对象前缀 |

实现口径（`apps/server/src/common/object-store.ts`）：

- `put()` 先写本地（读优先本地，快），配了 S3 再异步镜像；镜像失败**不阻断业务**，但会在自检里暴露。
- `probe()` 是真探针：写 1KB → 读回 → **逐字节比对** → 删除；S3 模式下还会 `GET` 回来比一次。
- 老数据零迁移：key 就是原来的文件名，目录还是 `lims-attach`。

### 4.6 上线前自检：`deploy/preflight.sh`

一条命令把"到客户现场才发现"的坑提前打出来（本机实测 11 通过 / 3 提示 / 0 阻断）：

```
$ ... ./deploy/preflight.sh
== 运行时 ==   ✅ node v22.23.2   ✅ sqlite3 3.51.0
== 构建产物 == ✅ server dist 存在   ✅ web dist 存在
== 数据目录 == ✅ 可写   ✅ 现有库完整性 ok
== 磁盘 ==     ✅ 剩余 3GB
== 端口 ==     ⚠️  端口 3000 已被占用（若是本服务在跑，属正常）
== 密钥 ==     ✅ SSAI_AUTH_SECRET 64 位   ✅ SSAI_SIGN_KEY 64 位   ✅ SSAI_TENANT_ID=local-bjgd
== 备份目录 == ✅ 可写
== 对象存储 == ⚠️  未配对象存储，附件落本地目录（单机可用）
== nginx ==    ⚠️  单独 -c 校验不通过（缺 http 上下文属正常，需并入主配置后再 nginx -t）
结果：通过 11 项 / 提示 3 项 / 阻断 0 项
```

### 4.7 部署自检（`GET /admin/lims/deployment`）：从"看变量"改成"真跑一次"

原来六项只判"环境变量有没有设"，`storage/signature/backup` 全是空判——上线评审一问就穿。现在：

| key | 判定方式 | 本机实测值 |
|---|---|---|
| tenant | 环境变量非空 | 已配置（local-bjgd） |
| database | `statSync` + 读写权限 + WAL 探测 | sqlite · 5.4MB · WAL 开 |
| storage | `store().probe()` 真写回读（S3 还核镜像） | 本地目录 · 回写校验通过（1020B） · 1ms |
| signature | `SSAI_SIGN_KEY` ≥32 且 HMAC 探针出 64 位 | local-hmac · 探针通过（43118f99…） |
| backup | 最近批次时间 + `SHA256SUMS` + sqlite 库头 + ≤26h | 最近 20261228-202709 · 0.0h 前 · 5.8MB · 库头正常 · 清单齐全 |
| secret | `SSAI_AUTH_SECRET` ≥16 | 已配置（环境变量） |

返回里新增 `blocking: string[]`（required 项里没过的）与 `checkedAt`；六项全过才是 `production-ready`，否则 `demo-or-staging`。

**踩过的坑（务必写进交付手册）**：`SSAI_TENANT_ID` 不是"随便起个名字"——所有业务表按它过滤，改成库里没有的值，数据会**整体消失**（接口 200 但列表空）。本机首次配成 `bjgd-lab` 就中招，改回库里实际值 `local-bjgd` 才恢复。切换租户只能在新库上做，不许在老库改。

**备份策略建议**（写进客户运维手册）：

| 项 | 值 |
|---|---|
| 频率 | 每日 02:30（`SSAI_BACKUP_SCHEDULE`），业务低峰 |
| 保留 | 14 天（`SSAI_BACKUP_KEEP_DAYS`） |
| 异地 | 脚本末尾一行 `rsync` 到 NAS/对象存储，**必须打开**，否则机房丢了就全丢 |
| 演练 | 每季度按 §4.4 恢复一次到测试机，比对 `meta.json` 行数 |
| RPO/RTO | RPO 24h（要更短就加 `sqlite3 .backup` 每小时增量目录）；RTO ≈ 10 分钟（拷回 + 起服务） |

---

## 5. 部署步骤

### 5.1 方式 A：裸机 + systemd + nginx（推荐，客户现场最常见）

```bash
# 0) 前置：Node 22.x、pnpm 9、nginx、sqlite3、git
node -v            # 必须 v22.5+
corepack enable && corepack prepare pnpm@9.0.0 --activate

# 1) 建用户与目录
useradd -r -m -s /bin/bash ssai
mkdir -p /opt/ssai /var/lib/ssai /var/backups/ssai /etc/ssai
chown -R ssai:ssai /opt/ssai /var/lib/ssai /var/backups/ssai

# 2) 拉代码、装依赖、构建（用 ssai 用户，避免产物属主是 root）
su - ssai
git clone <repo> /opt/ssai && cd /opt/ssai
pnpm install --frozen-lockfile
pnpm --filter @ssai/server build      # → apps/server/dist
pnpm --filter @ssai/web build         # → apps/web/dist
exit

# 3) 配置环境变量
cp /opt/ssai/deploy/ssai.env.example /etc/ssai/ssai.env
chmod 600 /etc/ssai/ssai.env
vi /etc/ssai/ssai.env      # 至少填：SSAI_TENANT_ID / SSAI_AUTH_SECRET / SSAI_AUTH_MODE=strict / SSAI_PUBLIC_BASE / SSAI_COOKIE_SECURE=1

# 4) 起服务
cp /opt/ssai/deploy/ssai-server.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now ssai-server
journalctl -u ssai-server -n 50 --no-pager

# 5) nginx
cp /opt/ssai/deploy/nginx-ssai.conf /etc/nginx/conf.d/ssai.conf
vi /etc/nginx/conf.d/ssai.conf   # 改 server_name 与证书路径
nginx -t && systemctl reload nginx

# 6) 备份定时
crontab -u ssai -e
30 2 * * * /opt/ssai/deploy/backup.sh >> /var/log/ssai-backup.log 2>&1
```

### 5.2 方式 B：Docker Compose（内网单机）

```bash
pnpm --filter @ssai/web build                 # nginx 容器 bind mount 这份产物
cp deploy/ssai.env.example deploy/ssai.env && vi deploy/ssai.env
docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml ps
curl -s localhost:8080/api/auth/health        # {"ok":true,...}
```

镜像要点（`deploy/Dockerfile`）：两阶段构建，base 用 `node:22-bookworm-slim`；运行阶段以 uid 10001 非 root 跑；`HEALTHCHECK` 打 `/api/auth/health`；数据落在命名卷 `ssai-data`。TLS 交给外层（云 LB 或宿主 nginx），compose 内是 http，别把证书塞进容器。

### 5.3 配置校验（本机执行结果）

- `bash -n deploy/backup.sh` → 通过；实跑一次 → 正常产出 4 个文件并打印行数。
- `nginx -t`（`deploy/nginx-docker.conf`）→ `syntax is ok`；随后报 `host not found in upstream "server:3000"`，这是**预期**：`server` 只在 compose 网络里能解析，宿主机测不到。
- `nginx -t`（`deploy/nginx-ssai.conf`，去掉证书行、换端口后）→ `syntax is ok`，仅因本机 nginx pid 目录权限报错，与配置无关。
- `apps/server` 构建：`npx nest build` EXIT=0。

---

## 6. 环境变量总表

| 变量 | 默认 | 生产建议 | 作用 |
|---|---|---|---|
| `PORT` | `3000` | 3000 | Node 监听端口 |
| `NODE_ENV` | — | `production` | 生产标记 |
| `SSAI_DATA_DIR` | `<cwd>/.data` | `/var/lib/ssai` | 库、附件、密钥、配置的根 |
| `SSAI_TENANT_ID` | `local-bjgd` | 客户唯一值 | 全表数据隔离键，**上线后不可改** |
| `SSAI_PUBLIC_BASE` | `http://localhost:5173` | `https://lims.客户域名` | 验真二维码里的对外地址 |
| `SSAI_AUTH_SECRET` | 自动生成落盘 | `openssl rand -hex 32` | 会话签名密钥，≥16 字符才生效；换了所有人重新登录 |
| `SSAI_AUTH_MODE` | `demo` | **`strict`** | strict 下内部令牌必须显式下发，否则等于后门 |
| `SSAI_AUTH_TTL` | `28800` | 8h 或按客户要求 | 会话有效期（秒） |
| `SSAI_COOKIE_SECURE` | 未设置 | **`1`** | 会话 cookie 加 `Secure`；HTTPS 必开，http 开发必关 |
| `SSAI_INNER_TOKEN` / `SSAI_DOCTOR_TOKEN` / `SSAI_PATIENT_TOKEN` | — | 各自随机 | strict 模式下的内部/医生/患者令牌 |
| `SSAI_DB_DRIVER` | — | `sqlite` | **仅影响自检显示**，不切驱动（见 §4.3） |
| `SSAI_OBJECT_STORAGE_ENDPOINT` | — | 私有化多节点时配 | S3 端点；留空则附件落本地目录 |
| `SSAI_OBJECT_STORAGE_BUCKET` | `ssai` | 按客户桶规范 | 桶名 |
| `SSAI_OBJECT_STORAGE_KEY` / `_SECRET` | — | 单独发一个只读写该桶的账号 | 访问密钥；**只有端点没有密钥＝仍走本地** |
| `SSAI_OBJECT_STORAGE_REGION` / `_PREFIX` | `us-east-1` / 空 | MinIO 随意，云厂商按区域填 | 签名区域与前缀 |
| `SSAI_SIGN_KEY` | — | `openssl rand -hex 32`，≥32 字符 | 机构签章密钥（HMAC-SHA256）；**只在批准签发时用**，泄露要全量重签 |
| `SSAI_SIGN_PROVIDER` | `local-hmac` | 有 CA 时改 `ca-xxx` | 签章实现标识；接 CA 只换实现，存储字段不变 |
| `SSAI_BACKUP_SCHEDULE` | — | `02:30` | 备份窗口，自检项读它 |
| `SSAI_BACKUP_DIR` / `SSAI_BACKUP_KEEP_DAYS` | `/var/backups/ssai` / `14` | 按客户盘量 | 备份脚本用 |
| `BASEMAP_TDT_TK` / `KIMI_*` / `DOUBAO_*` | — | 按需 | 大屏/AI 用，LIMS 核心不依赖 |

> 曾经的自检 bug：`secret` 项读的是 `SSAI_JWT_SECRET`，而真正生效的是 `SSAI_AUTH_SECRET`——配了也会显示"演示默认"。已修正为读 `SSAI_AUTH_SECRET` 且校验长度 ≥16（`lims.service.ts#deploymentStatus`）。

---

## 7. 上线自检清单（逐项打勾，别跳）

**服务与入口**

- [ ] `curl -s https://域名/api/auth/health` 返回 `{"ok":true,...}` 且 `mode:"strict"`
- [ ] `http://` 自动 301 到 `https://`
- [ ] 登录后浏览器 cookie 带 `Secure; HttpOnly; SameSite=Lax`
- [ ] 后台 `#/admin/lims/dashboard` 部署自检六项：数据库 ok、会话密钥 ok；对象存储/签章/备份按合同如实标"未配置"
- [ ] 移动端 H5 `#/lims/m` 手机 4G 下能打开、能扫码
- [ ] 验真页 `#/lims/verify?no=真实报告号` 手机扫码能出结果

**数据与备份**

- [ ] `/var/lib/ssai` 独立挂盘，`df -h` 余量 > 6 个月预估增长
- [ ] 手动跑一次 `backup.sh`，`meta.json` 行数非 0
- [ ] 从备份恢复到一个临时目录，`sqlite3` 查得到最新报告号
- [ ] 异地同步那一行 `rsync` 已打开并验证过一次
- [ ] `lims-attach` 与 `app.db` 在同一次备份里（分开备会出现"库有记录、附件丢了"）

**权限与账号**

初始化演示账号（仅用于交付演示，正式上线必须改密或停用）：

| 账号 | 姓名/角色 | 权限边界 |
|---|---|---|
| `admin` / `Admin@123` | 系统管理员 | 超级管理员，全部菜单、接口、角色与系统配置；不得作为客户日常业务账号 |
| `lab01` / `Lab@1234` | 李静·检测员 | 委托只读/创建、样品流转、检测录入、仪器导入、录入后提交校核选人；无商务字段修改、资源台账、排单调度、检测派工、编号规则和基础资料导入权限（编号读取与已发号同样 403，避免检测员自助改号） |
| `lab02` / `Lab@1234` | 张伟·检测/复核 | 检测录入、校核及后续送审选人；商务、客户税号、资源台账、检测派工同样收口 |
| `lab03` / `Lab@1234` | 王建国·实验室主管 | 合并 `r-lab` 与 `r-lab-mgr`，含 `lims:entrust:update`、`lims:resource`、`lims:resource:import`、`lims:numbering`、`lims:numbering:update`、`lims:job`、`lims:task:assign`、审核/审计等管理权限；也可在送审环节改派责任人 |

权限模型是“全局会话守卫 + 方法/路径权限表 + 服务层状态机/数据归属二次校验”：前端隐藏按钮只做体验，真正的接口授权在 `AuthGuard`；任务签发、报告审核、派工接单等还会在 service 内校验当前环节、本人归属和签名密码。客户私有化时应按实际组织架构新建角色，不建议直接让客户全员共用 `lab03`。

- [ ] 删除/禁用 `admin`、`lab01`、`lab02`、`lab03` 演示账号，或至少全部改为强密码并登记交付负责人
- [ ] 实验员、校核、审核、批准四类角色分别建号，**不要一人多角色**（四眼原则靠人分开才成立）
- [ ] 商务/开票/客户档案权限只给商务、实验室负责人或客户管理员；检测员账号不授予 `lims:entrust:update`、`lims:resource`、`lims:resource:import`
- [ ] 编号规则属"制度级"配置：`lims:numbering`（看规则与已发号）给主管和质量管理，`lims:numbering:update` 只给质量负责人或系统管理员，交付后第一时间按客户编号制度定稿并留审计
- [ ] 每个角色只给到职责内的 perm（`lims:task:enter` / `lims:task:cross` / `lims:task:review` / `lims:task:approve` / `lims:task:assign` / `lims:report:approve` 等）
- [ ] `lims:task:assign` 只给实验室主管或调度岗；校核、审核、批准账号按四眼原则分人，避免主管一人持有全部签核权并代替所有环节签名
- [ ] 客户方管理员账号单独建，不复用实施人员账号；离职/外包人员账号停用并保留审计记录

**业务冒烟（30 分钟跑完）**

- [ ] 建一张现场采样委托 → 补全联系人/费用/发票/保存要求 → 打印委托书、样品标签、样品交接单各一份，核对编号、保存条件和签字位
- [ ] 用 `lab01` 尝试 PATCH 委托商务信息应返回 403；用主管账号保存成功且审计页可查 `entrust.biz_update`
- [ ] 样品库核对容器/数量、保存条件、库位、异常列；打开“档案/库位”修改库位和异常，确认流转履历出现 `sample.info_update`；待入库样品执行“保存并确认入库”后状态、入库人和入库时间正确
- [ ] 资源台账维护车辆；采样排单选择人员、起止时间、车辆、采样仪器、容器和保存条件；制造同一时段冲突，确认默认拦截、强制排单需原因且 `job.dispatch` 审计含冲突信息
- [ ] 移动端接单到场 → 扫码接样，登记包装数量、冷链/破损/缺量等状态 → 录 4 条结果（含单位换算、未检出、超标各 1 条）
- [ ] 质控做一次平行样，故意超差 → 出报告被拦 → 复测通过 → 出报告
- [ ] 任务三级签名（校核/审核/批准，三个不同人），错密码被拒
- [ ] 报告三级签发 → 打印 A4 单页 → 扫码验真 → 改一位指纹验真显示无效
- [ ] 作废（原因 ≥4 字 + 密码）→ 出修订版，修订版 `supersedes` 指回旧报告
- [ ] 上传一份仪器导出文件 → 预览 → 确认写入 → 结果回填正确
- [ ] 审计页验签通过，条目数 = 当天操作数

---

## 8. 升级与回滚

```bash
# 升级（不停服做不到，维护窗口 2 分钟）
sudo -u ssai /opt/ssai/deploy/backup.sh          # 1. 先备份，永远第一步
cd /opt/ssai && sudo -u ssai git pull
sudo -u ssai pnpm install --frozen-lockfile
sudo -u ssai pnpm --filter @ssai/server build
sudo -u ssai pnpm --filter @ssai/web build
systemctl restart ssai-server
curl -s localhost:3000/api/auth/health           # 2. 健康检查

# 回滚
cd /opt/ssai && git checkout <上一个 tag/commit>
sudo -u ssai pnpm install --frozen-lockfile && sudo -u ssai pnpm --filter @ssai/server build && sudo -u ssai pnpm --filter @ssai/web build
# 库结构有变更时：停服 → 换回备份 app.db → 起服
systemctl stop ssai-server
cp /var/backups/ssai/<时间戳>/app.db /var/lib/ssai/app.db
systemctl start ssai-server
```

**DDL 策略**：所有建表都是 `CREATE TABLE IF NOT EXISTS`，加列用 `ALTER TABLE ... ADD COLUMN`（幂等），服务启动时 `OnModuleInit` 自动执行。所以"升级不炸库"靠的是幂等 DDL，不是迁移框架——**这意味着删列/改类型不会自动发生**，真要做结构变更必须写一次性脚本 + 备份。

---

## 9. 监控与排障

| 现象 | 先看什么 | 常见原因 |
|---|---|---|
| 502 | `journalctl -u ssai-server -n 100` | Node 挂了/端口被占；`ss -lntp \| grep 3000` |
| 登录成功但立刻掉线 | 浏览器 Application → Cookie 有无 `Secure` | HTTPS 下没开 `SSAI_COOKIE_SECURE`，或 http 下开了它 |
| 移动端提交 409 | 响应体 `duplicated` | 离线补传重复提交，幂等键命中，属正常 |
| 出报告报"质控" | 报告页顶部红条 | 同任务同类质控最新一条 fail，去复测 |
| 导入"没有这个检测项" | 预览行原因 | 项目名不完全一致（系统只认精确名/code/带分隔符前缀），或量纲不同 |
| 验真页"无效" | 详情页指纹与验真页指纹 | 报告内容被改过，或抄错编号/验真码 |
| 磁盘涨得快 | `du -sh /var/lib/ssai/*` | 附件是大头（照片原图），按需加清理策略 |

**健康检查**：`GET /api/auth/health`（无需登录，只回 `{ok, service, mode}`，不泄露配置）。
**日志**：systemd → journald，`journalctl -u ssai-server -f`；nginx 单独 `ssai.access.log / ssai.error.log`。
**审计即监控**：`#/admin/lims/audit` 的"验签通过 + 条数"就是业务侧最硬的一条健康指标——链断了一定是有人绕过接口动了库。

---

## 10. 容量与性能（本机量级，供报价参考）

| 指标 | 实测/估算 |
|---|---|
| 单文件体积 | 4.1 MB / 11 委托 / 35 任务 / 222 审计 → 线性外推 **1 万任务 ≈ 60–80 MB**，10 万任务 ≈ 600 MB |
| 附件 | 798 KB / 现有多件；现场照片按 2 MB/张估，1000 张 ≈ 2 GB |
| 单次接口耗时 | 列表/详情 10–30 ms；PDF 报告生成 150–400 ms（含签名图与二维码） |
| 导入解析 | 8 行 CSV < 20 ms；1000 行 xlsx ≈ 200–400 ms（预览与写入各一次） |
| 建议配置 | 2 vCPU / 4 GB / 100 GB SSD，单机足够 50 人以内实验室 |
| 并发上限 | 写操作串行；20 人同时录结果会看到个别请求排队，不报错 |

---

## 11. 明确"没做"的部分（避免验收扯皮）

1. **PostgreSQL 驱动**：未实现，`SSAI_DB_DRIVER` 只是显示开关（§4.3）。
2. **对象存储上传**：附件只落本地目录；`SSAI_OBJECT_STORAGE_ENDPOINT` 目前仅作自检项。
3. **CA 电子签章**：未对接；现有的是"手写签名图 + 报告内容 SHA-256 + 验真码"，能自证、不能对抗法律意义上的伪造争议。
4. **HTTPS 证书自动续期**：需客户自备证书或另配 certbot，不在仓库内。
5. **限流 / WAF / 防爆破锁定**：登录失败只做统一报错（防枚举），**没有失败次数锁定**，公网暴露前建议在 nginx 加 `limit_req`。
6. **多租户切换**：`SSAI_TENANT_ID` 是"一套部署一个租户"，不是 SaaS 多租户。
7. **高可用**：单进程单机，无主从、无自动故障转移。

---

## 12. 一页纸交付话术（给客户 IT）

> 系统是单机部署：一台 2C4G 的 Linux（或一台内网服务器），Node 22 跑业务，SQLite 存数据，nginx 做入口。数据全部在 `/var/lib/ssai` 一个目录里，每天凌晨自动热备到 `/var/backups/ssai`，保留 14 天，再同步到你们的 NAS。恢复就是把备份里的 `app.db` 拷回去重启，10 分钟内完成，我们每季度陪你们演练一次。**如果要上双机或多节点，需要改数据库为 PostgreSQL，这是单独的一次改造（约 1 周），不在本次交付范围内。**
