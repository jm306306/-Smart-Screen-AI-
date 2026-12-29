# 屏智 LIMS 启动与验收手册

> 私有化部署、备份恢复、环境变量、租户与上线检查清单见 [LIMS 部署与数据库说明](./lims-deployment-guide.md)。

## 启动

在仓库根目录执行：

```bash
pnpm install
pnpm --filter @ssai/server build
pnpm --filter @ssai/web dev
```

另开终端启动后端：

```bash
SSAI_DB_PATH=./apps/server/.data/lims-demo.db pnpm --filter @ssai/server start
```

浏览器打开：

```text
http://localhost:5173/#/lims
```

## 演示账号

| 账号 | 密码 | 用途 |
| --- | --- | --- |
| lab01 | Lab@1234 | 李静·检测员：委托创建、样品流转、结果录入、仪器导入、提交校核选人；不能改商务字段/客户税号，不能派检测员 |
| lab02 | Lab@1234 | 张伟·检测/复核：结果录入、校核、提交审核选人 |
| lab03 | Lab@1234 | 王建国·实验室主管：检测派工/改派、审核、资源台账、商务信息、排单调度，也可在送审环节改派 |
| admin | Admin@123 | 平台超级管理员 |

演示账号用于本地环境。正式部署必须替换全部密码、停用不需要的演示账号，并按客户组织重新配置角色；权限以后端 `AuthGuard` 和服务层校验为准，不只依赖前端按钮隐藏。

## 后台流程

1. 进入 `LIMS 工作台` 查看全局指标
2. 进入 `委托任务单` 新建客户、样品类别、检测项目；保存后打开“委托书/标签”补全商务信息并打印委托书、样品标签、交接单
3. 进入 `现场派工` 按日期排采样计划，指定负责人、起止时间、车辆、采样仪器、容器数量和保存条件；冲突时改期，或填写调度原因后强制排单
4. 采样员在移动端接单、到场采样并回传样品；样品室进入 `样品库` 核对容器/数量、保存条件、库位和异常，通过“档案/库位”补录资料、查看履历，待入库样品可保存库位后确认入库
5. 进入 `检测任务`，主管 lab03 可勾选待录入任务批量指派检测员；lab01 录入结果后点 `提交校核` 选择 lab02
6. lab02 在任务行确认校核责任人后输入密码签名，并提交 lab03 审核
7. lab03 审核签名；审核后选择批准人（不能选择自己），由批准人完成批准
8. 主管可在各环节改派；若任务未指定责任人，拥有对应签名权限的账号仍可按旧流程签发，升级不会锁死历史任务
9. 进入 `报告管理` 生成报告
10. 报告依次完成校核、审核和批准
11. 进入 `审计与签名` 校验审计哈希链

## 独立运营大屏

在后台点击左侧 `运营大屏`，或者打开：

```text
http://localhost:5173/#/lims/board
```

运营大屏只显示聚合数据，不展示客户名称、人员信息和单项检测结果。它每 30 秒刷新一次，可单独部署在会议室或值班室屏幕。

## 关键验收点

- 基础资料导入需要 `lims:resource:import`，编号规则读 `lims:numbering`、改需要 `lims:numbering:update`
- 检测派工/改派需要 `lims:task:assign`；普通检测员只能在自己完成的环节提交下一责任人
- 指定校核/审核/批准人后，非指定账号签名返回 403，主管改派和送审意见写入 `lims_task_route` 与审计
- 录入人不能自己校核，同一人不能连续完成相邻签名；提交选人时前端可选不等于后端放行，目标人权限和四眼规则由服务端复核
- 签名必须重新输入密码
- 检测项未全部批准时不能生成报告
- 报告生成后固定快照
- 样品状态只能按允许路径流转；库位、包装、保存条件和异常修改写 `sample.info_update`，入库写 `sample.status`
- 样品异常（破损、泄漏、缺量、标签/冷链异常）必须能在列表、样品档案、标签/交接单或移动端接样记录中追溯
- 编号规则改动只影响之后新建的单据；预览必须与真实取号一致（撞号自动顺延并提示跳过了几个）
- 停用某类规则后，该类单据确实回退旧格式取号，页面预览同步显示旧格式号，不能只改开关不改预览
- "已发出的号"清单能同时看到规则改造前后的新老单号，证明历史号没有被重编
- 基础资料导入必须先预览再写入；重复客户、缺必填、表头认不出都要在预览阶段说清楚，写入后按自然键更新而不是新建
- 采样排单必须校验人员、车辆、仪器时间冲突；强制覆盖必须填写原因并在 `job.dispatch` 审计中保留冲突明细
- 维修/停用车辆、非在用仪器和校准过期仪器不能参与新排单
- `/api/admin/lims/board` 不返回客户、人员和检测值
- LIMS 后台顶部页签保存访问过的工作台页面，刷新后仍在，打印页不进页签；关闭当前页签回相邻页签
- 委托页左树计数与列表一致，"有超标项""已逾交期"等过滤只影响视图；选中行下方明细能看基本信息、样品、检测项、商务四页签
- 明细里点样品"档案/库位"能打开抽屉并保存，保存后列表与明细同步刷新
- 试剂耗材：`lab01` 入库/领用返回 403，`lab03` 可建物料、入库、领用；标准物质不填有效期被拒
- 领用不能超过剩余量、已过期批次不能领用、用途必填；领用后剩余量与流水一致，过期批次状态显示"已过期"
- 试剂列表的临期/过期/低库存角标与左树计数一致，切换预警分组不改变顶栏数字
- 界面主题：Mac 深色模式下逐页看弹窗是否白底、输入框是否白底浅描边；检测任务「附件」应显示拖拽区与文件卡片，上传后「复核哈希」得到绿色「一致」
- 下拉：现场派工弹窗的委托单 / 采样负责人 / 车辆下拉高 32px、箭头在框内、文字不被裁
- 采样排单：lab03 能看到 2 条计划（待执行/待审核），表内可见时间窗、车辆、仪器、容器与保存条件；详情抽屉字段齐全
- 排单冲突：同一时间窗同一人/车/仪器重复排单返回 409；强制排单必须写调度说明并落审计
- 权限：lab01 建采样计划 403；开始采样只有组长可点，审核通过需 `lims:sampling:check`
- 审计链校验通过

## 生产化前必须补齐

- PostgreSQL 数据库迁移和备份恢复
- 多租户数据隔离测试
- CA 电子签章适配
- 文件和原始记录对象存储
- 采样移动端离线缓存
- 仪器协议和谱图解析
- 报告模板和电子章验收
- 密码策略、单点登录和安全审计

## 标准曲线与加标回收验收点（2026-12-29）

- `lab03` 进「标准曲线」能新建、改草稿、启用、停用；`lab01` 只看得到，页面提示"只有质量负责人能建曲线"，新建接口返回 403 `lims:curve:manage`
- 少于 3 个浓度点被拒（`填完整的浓度点至少要 3 个`）；重复浓度被拒（`浓度 1 出现了两次`）；负浓度被拒
- 5 点氨氮 [0,0.5,1,2,4] / [0.0032,0.1041,0.2015,0.4022,0.8011] → 方程 `0.19942x + 0.00329`、r=0.999997，残差逐点可见
- r<0.999 的曲线能存草稿但「启用」按钮置灰；直接调 activate 返回 400 `相关系数 r = 0.851957 低于 0.999`
- 启用成功后同项目旧 active 自动转 retired 并写审计；启用中的曲线 PATCH 被拒（`启用中的曲线不能改点`）
- 反算：响应值 [0.205,3.2,1.0] → 浓度 [1.01,16.03,5]，超范围两条标"超范围"并给出稀释重测提示
- 质控「标准曲线」只能选启用中且未过期的曲线；引用草稿返回 400 `只能引用"启用中"的标准曲线`；引用后 reason 带 r 值
- 质控「加标回收」低/中/高三档分别判，任一档超 80–120% 即整体 fail，reason 逐档列出并给平均回收率
- 审计：曲线启用/停用/强制相关动作都在 `lims_audit` 里能按 `curve.*` 查到

## 结果录入内嵌曲线反算验收点（2026-12-29）

- 检测任务行内「曲线反算」（`lims:task:enter` 才有）只列该项目 `status=active` 且未过期的曲线；默认选中第一条并显示方程/范围/有效期
- 反算走 `POST /api/lims/curves/:id/apply`，响应值支持逗号/空格/换行分隔；浓度超出 `x_min/x_max` 标「超范围」，负值标红
- 「回填并保存」仅在恰好 1 条结果时回填，并复用结果保存接口（修约/判定/审计链不绕开），toast 带曲线编号；多条读数只提示逐条录
- 前端注意：弹窗内 `.tbl` 默认 `min-width` 会被 480px 弹窗裁掉第三列，已用 `.curve-entry-modal .tbl{min-width:0;table-layout:fixed}` 覆盖


## 菜单闭环与跨页跳转验收点（2026-12-29）

- 深链参数：`tasks?entrust=<id>&entrustNo=<no>`、`entrusts?entrust=…`、`sample=<id>`；页面顶部出现「仅看 … ×」，点 × 清除后回到全部
- 检测任务 → 点样品编号打开档案抽屉（任务页已挂载 `AdminLimsSampleDrawer`）；点委托号跳委托单并自动展开明细
- 样品库每行「检测任务」、报告行任务单号、采样抽屉「去检测任务」、派工卡「检测任务」均带同一套参数
- 指派检测员资质闸门：证过期/停用返回 400（`…的上岗证已于 … 过期，不能派检测…`）；未登记/项目未列明返回 200 + `warnings[]`，审计写 `certCovered`
- 全菜单作用与断点清单见仓库外《LIMS菜单闭环地图.md》

## 采样计划绑样品与采集信息回写验收点（2026-12-29）

- 新建采样计划弹窗第一步选委托，下面「本趟样品」自动列出该委托全部样品；已排过计划的样品标注「已排 CJ…（状态）」，避免一管样品上两张计划
- 勾样品后每行出现点位下拉：计划只选了 1 个点位时下拉只剩这 1 项；选了多个点位时可逐样品指定，提交前校验「样品点位必须在计划点位里」
- 一件不勾直接提交会被拦（`本趟至少要选 1 件样品`）；全部勾完不提示；只勾一部分时返回 201 + 警告「还有 N 件样品没排进本计划」
- `POST /api/admin/lims/sampling/plans` 的 `samples:[{sampleId,pointId}]` 会校验样品属于该委托、无重复；不传 `samples` 时按点位轮排全部委托样品，并在 `warnings` 里说明是自动分配
- 计划提交执行后 `GET /api/admin/lims/sampling/plans/:id` 返回 `samples[]`（编号/名称/点位/采集时间/采样人），前端抽屉「样品清单」按此渲染
- 计划状态置 `checked`（审核通过）时回写采集信息：只补 `collected_at IS NULL` 的样品，写采集时间＝计划日期+开始时间、采样人＝现场采样人/操作人/组长、经纬度与地址取点位；返回值 `collection:{filled,skipped,unpointed}` 可直接核对
- 已采集过的样品不会被覆盖（`skipped` 计数），历史计划不会被"审核一次重写一遍"
- 样品档案抽屉新增「采样来源」：计划号、计划状态、点位码+名称+地址、采集时间、采样人、现场地址，右上「去采样排单 ›」直达采样页
- 迁移：`lims_migration` 表打标记 `plan-sample@2026-12-29`，老计划（无样品）启动时按点位轮排补挂委托样品，只跑一次
- 演示数据：`CJ202612290002`（2026-12-30，采样中，挂 YP…162/163，未回写）与 `CJ202612290003`（2026-12-26，已审核，回写 08:30 李静、王建国）；两条计划已拆分到不同样品，不再共用一管

## 采样计划事后调整样品验收点（2026-12-29）

- 只有 `planned`（待执行）的计划在抽屉里出现「调整样品」；已开始采样/已提交/已审核不出现，接口直接返回 400 `只有待执行的采样计划可以修改排单信息`
- `PATCH /api/admin/lims/sampling/plans/:id` 传 `samples:[{sampleId,pointId}]` 为全量替换，返回 `samples:{before,after,added[],removed[]}`，前端 toast 直接念出"加入/移出 哪几管"
- 校验：样品必须属于该委托（`不属于该委托单`）、不能重复、点位必须是本计划已选的采样点（`选的采样点不在本计划里`）、不能为空（`至少要保留 1 件样品`）
- 跨计划占用：样品已在其它 `planned/executing/submitted` 计划上时返回 400 `样品 … 已排在 CJ…，请先处理那张计划`；前端行尾提前标黄提示
- 传动 `pointIds` 可一并换点位集合（全量替换），新点位外的样品点位会先被校验拦下
- 审计动作 `sampling.plan.update` 里带 `points` 数量与 `samples:{before,after,added,removed}`
- 修过一处查询缺陷：`GET sampling/entrusts/:id/samples` 原来用 LEFT JOIN 计划表，一件样品挂过两张计划就会在弹窗里出现两行；改为按"采样中 > 待执行 > 其它，同档取最近日期"取一张，一行一管
- 实测：`CJ202612290007` 加入 `YP202612280161` → `added:["YP202612280161"]`；非法点位 400；空样品 400；跨计划 400；详情复核只剩本计划样品

## 曲线绑批次与试剂领用挂任务验收点（2026-12-29）

- 标准曲线不再手填批号：`GET /api/admin/lims/reagent-batches` 只返回 `in_stock/in_use`、`qty_left>0`、未过期的批次，按效期升序（先用快到期的），返回 `batchNo/reagentName/qtyLeft/unit/expireAt`
  - 路由不能写成 `reagents/batches`：Express 里会被 `reagents/:id` 抢先匹配，实测返回 404「物料不存在」，故独立为 `reagent-batches`
- 曲线保存传 `reagentBatchId` 时，服务端 `resolveCurveBatch` 校验批次存在、状态可用、有量、未过期；过期批次 400「批次 … 已于 … 过期，不能用于配曲线」，不存在 400「所选试剂批次不存在」
- 落库同时写 `lims_curve.reagent_batch_id` 与展示值 `reagent_batch`（`批号 + 试剂名`）、`reagent_name`；列表卡片与详情都显示「标物 批号」，追溯链从曲线直接回到批次
- 老曲线绑定的批次若已用完/过期，不在可选清单里：前端补一条只读项显示原批号，避免下拉回落成「不指定」把绑定清空
- 试剂领用新增「用于检测任务」：`consumeReagentBatch` 校验 `taskId` 存在（关联 sample/item/entrust），写 `lims_reagent_use.task_id/task_no/sample_code`；`task_no` 形如 `YP202612280030·NH3N`（样品编号·项目编号）
- 选中任务后前端自动带出样品编号；领用流水表列变为「任务 / 样品」，显示 `task_no` 与样品编号两行
- 审计 `reagent.consume` 带 `taskId/taskNo`，可按任务归集试剂成本、也可反查「这瓶用在哪个样品的哪个项目」
- 实测：可用批次 8 条 → 建曲线 `CUR202612290017`（GSB3161-2601 · COD 标准溶液，r=0.999998）；过期批次 400、不存在批次 400、不存在任务 400；UI 建 `CUR202612290018` 成功；领用 0.3 后批次余量 3.1→2.8，流水出现任务号

## 委托合同电子签署验收点（2026-12-29）

### 业务流

`委托单 → 商务与单据（金额/条款/发票）→ 合同签署`：

1. `POST /api/admin/lims/entrusts/:id/sign/send` `{days:1..30}`：没有合同号才补（按编号规则 `contract`，默认 `HTyyyyMMdd0001`），已有合同号不覆盖；生成一次性令牌，返回 `signUrl`；状态 `pending_client`
2. 客户打开 `#/lims/sign/:token`（免登录），核对合同要素、手写签名、勾同意，`POST /api/public/lims/sign/:token` → 状态 `pending_lab`
3. `POST /api/admin/lims/entrusts/:id/sign/lab` `{password,reason}`：本人签名档案 + 登录密码二次校验 → 状态 `signed`，写 `sign_hash`
4. 作废 `POST .../sign/void` `{reason}`：原因至少 4 字，旧令牌立即置空，状态 `voided`；可重新发起

### 状态与约束

- `none / pending_client / pending_lab / signed / voided` 与受理状态 `status` 是两条线，互不覆盖
- `pending_client / pending_lab / signed` 期间 `PATCH entrusts/:id` 返回 400，商务字段锁定；要改必须作废签署
- `pending_lab` 时再次 `send` 返回 400（客户已签，不能静默把客户那一步抹掉）；`signed` 时 `send`/`lab` 均 400
- 客户重复提交 400「当前状态不允许客户签署」；作废后链接 404；过期链接打开返回 `expired:true`，提交 400
- 客户签署入参校验：姓名 2–20 字、手机号可选但必须 11 位手机号、签名图必须 `data:image/(png|jpeg);base64,` 且 < 700KB、`consent===true`

### 证据链

- 合同快照：合同号/委托号/客户/金额/付款/发票/联系人/报告交付/分包/余样/保存/条款/交期 + 样品编号清单 + 检测项目清单，规范化 JSON 取 sha256
- `lims_sign.step = client|lab`，`payload_hash` 为快照摘要；`prev_hash/hash` 按 `sha1(prev|payload|signer|time)` 串链
- `lims_sign` 新增 `ip/ua/meta`：客户 IP、UA、职务、手机号、同意时间、令牌尾号
- `lims_entrust.sign_hash` 钉住签署时摘要；`GET .../sign` 每次重算当前数据，`snapshotChanged=true` 即"签后改库"
- 签名图沿用 `lims_sign_profile`（`signatureImage(account)`），与任务签名同一份档案

### 权限

- `lims:entrust:sign` 单独授予实验室主管（`r-lab-mgr`）；普通检测员 `lab01` 实测 403
- 查看签署状态走 `lims:entrust`；公开接口仅挂在 `/api/public/lims/sign/:token`

### 实测记录（2026-12-29）

| 用例 | 结果 |
|---|---|
| 发起（无合同号） | 201，补 `HT202612290001`，返回 `signUrl` |
| 客户未勾同意 / 未签名 | 400「请先阅读并勾选同意委托条款」/「请先手写签名」 |
| 客户正常签署 | 201，`pending_lab`，写 `payloadHash` |
| 客户重复签 | 400「当前状态不允许客户签署」 |
| 客户签后改金额 | 400「签署流程中，商务信息已锁定」 |
| 我方错误密码 | 400「密码不正确，签名未生成」 |
| 我方正常签署 | 201，`signed`，`snapshotChanged=false` |
| 已生效后再发起 / 再签 | 400 |
| 作废 | 201，`voided`，旧链接 404 |
| 直接改库金额后查状态 | `snapshotChanged=true`；改回后 `false` |
| `lab01` 发起/作废/改商务 | 403（`lims:entrust:sign` / `lims:entrust:update`） |
| 打印页 | 合同号、双方签名图、签署人、签署时间、证据摘要正常输出 |
| 浏览器真实手写并提交 | 通过：`lims_sign` 落 `signer_image` 约 13KB、`ip=::1`、`ua` 有值、`hash` 串链，状态转 `pending_lab` |

### 已修的真实缺陷

1. `entrustSnapshot` 取了不存在的 `lims_sample.category_name` → 500；改为 `LEFT JOIN lims_category`。
2. `pending_lab` 时再次 `send` 会把客户已完成的签名静默重置 → 补 400 拦截。
3. 多轮签署原先用 `find` 取第一条 → 打印/面板显示已作废的旧签名；改为取最新一轮，时间线标「第 N 轮 / 已作废」。
4. **客户签署页画布首帧宽度为 0**：`canvas` 初始 `width=1`，手指能画但屏幕上看不见，提交上去是一张 1px 图。改为落笔前 `ensureCanvas()` 兜底 + 挂载后 `requestAnimationFrame` 再校正一次。已在浏览器里真实手写提交验证（签名图 13KB）。

### 演示数据

- `ent-04e4c071 / WT202612280001`：已签生效（第 1 轮作废重签，第 2 轮王敏 + 管理员），用于面板/打印截图
- `ent-a81f1fe0 / WT202612280029`：`pending_client`，客户链接可直接演示手机签署

## 委托评审与变更申请验收点（2026-12-29，第六块）

### 业务流

建单 `pending` → 提交评审 `reviewing` → 主管通过 `approved`（可排采样/派检测）或驳回回 `pending`（留意见）。评审通过后关键字段锁定 → 变更申请（before/after + 原因）→ 另一人审批 → 批准写回主表；商务字段变更同时作废合同签署。

### 状态与约束

- `lims_entrust.review_status ∈ {pending, reviewing, approved}`、`change_status ∈ {none, pending}`；历史单（迁移前）默认 `approved`。
- 评审结论与变更审批：密码二次校验、提交人≠评审人 / 申请人≠审批人（403）、驳回必填意见。
- 评审未通过：`POST /sampling/plans` 400；评审通过后 `PATCH /entrusts/:id` 白名单字段 400（提示走变更申请），`note` 可直接改。
- 变更字段白名单见 `lims.service.ts` `ENTRUST_CHANGE_COLS`；商务字段集合 `COMMERCIAL_CHANGE_FIELDS`。

### 证据链

- `lims_entrust_review`：提交/结论各一行（review），变更申请+审批合一行（change，`changes` JSON）。
- `lims_sign`：`target_type=entrust_review`（step `contract_review`）/ `entrust_change`（step `change_review`），`payload_hash` 绑定快照/变更内容，`prev_hash` 按类型串链，含签名图。
- `lims_audit`：`entrust.review.submit|approve|reject`、`entrust.change.submit|approve|reject|withdraw`。

### 权限

`lims:entrust:review`（提交评审 / 发起、撤回变更）、`lims:entrust:review:decide`（评审结论 / 变更审批）；守卫 `auth.guard.ts` 两条正则；`r-lab-mgr` 默认都有；`GET /entrusts/:id/review` 跟 `lims:entrust` 读权限。

### 实测记录（2026-12-29）

- HTTP 32 项断言全过（`scripts/e2e-lims-review.py`）：含四眼 403、错密码 400、无权限 403、锁字段 400、未评审建采样计划 400、二轮 round、变更批准写回/驳回保留/撤回。
- 商务变更批准后 `sign_status=voided`，`sign_void_reason` 写明变更轮次。
- 浏览器（headless Chrome + CDP，`scripts/lims-review-shots.mjs`）：提交→驳回→再提交→通过→发起变更（差异预览）→主管审批生效，截图 `验收-LIMS-141~149`。

### 已修的真实缺陷

1. 变更申请 INSERT 占位符 13/12 不匹配导致 500。
2. 评审结论曾改写"提交"行导致时间线丢失提交事件 → 改为结论单独成行。
3. `GET /entrusts/:id/review` 未进守卫白名单，主管角色打开评审页签 403 → 补规则。
4. `?tab=review` 深链被 `selectEntrust` 默认页签覆盖 → 明细加载后再应用目标页签并滚动到明细。

### 菜单重排

`domains.ts` LIMS 菜单改为 8 个一级分组（总览/委托管理/采样管理/样品管理/检测管理/报告管理/资源管理/系统设置），`AdminLayout.vue` 按该顺序过滤显示；三级能力在页内页签/抽屉。

## 样品流转单据验收点（2026-12-29，第七块）

### 业务流

接样入库（在库）→ 领用出库（单据即时生效，记领用人/用途/应还时间）→ 检测 → 归还（回库或检测完毕，可标异常，逾期天数进审计）→ 报告签发后销毁申请（样品锁定）→ 另一名主管密码签名审批 → 已销毁；驳回解锁，审批前申请人可撤回；领用/归还单可作废回滚。

### 状态与约束

- `lims_sample_doc.status ∈ {pending, approved, rejected, void}`；`kind ∈ {outbound, return, dispose}`。
- 出库只允许 `stored`；归还只允许 `outbound`；销毁申请允许 `sampled/received/stored/completed` 且无待审批申请（`dispose_doc_id` 为锁）。
- 旧接口 `POST /samples/:id/status` 的 `outbound` / 归还自动落单据，`destroyed` 返回 400。
- 销毁审批：申请人≠审批人（403）、密码签名、驳回必填意见；`lims_sign(target_type=sample_doc, step=dispose_review)`。
- 委托 `residual_sample=return` 的样品，销毁方式必须“退回客户”或备注说明。

### 实测记录（2026-12-29）

- `scripts/e2e-lims-sample-doc.py` 41/41 通过（admin 申请人、lab03 审批、lab01 无审批权）。
- 浏览器截图 `验收-LIMS-150~160`（`scripts/lims-sample-doc-shots.mjs`，CHROME_PATH 指向 chromium）。

### 已修的真实缺陷

1. 新编号种类 `sample_doc` 首次初始化为空前缀导致取号 400 → 默认 `SB` 并补修历史空规则行。
2. 单据弹窗/抽屉渲染在 `v-show` 隐藏的容器内导致不可见 → `Teleport` 到 body。
3. 抽屉内 `span` 被全局 `aside span` 白色文字规则覆盖 → 显式继承文字色。
4. 列表接口漏带 `holder/dueBackAt/disposeDocId` → 补列并映射到 `sampleCard`。
