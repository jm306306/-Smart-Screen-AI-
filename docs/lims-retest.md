# LIMS 超标复检与报告采用依据

## 适用场景

检测结果按项目限值自动判定。原任务批准后，超标项目进入工作台待评估列表。复检是可选流程，未申请或已驳回时仍可按原值出报告。已生成有效报告的委托不可发起复检。质控不合格的处理仍遵循独立的质控复核规则。

## 操作与验收

1. 在检测管理的检测任务中找到已批准的超标项目，点击「复检 · 待评估」，填写申请原因。工作台「超标复检」也能定位对应任务。
2. 另一位审核人填写意见，选择驳回或批准。驳回后可重新申请。批准后生成 FJ 编号的复检子任务，具备录入权限的人员从待办领取工作，当前采用共享待办，不单独派工。
3. 按原项目单位直接输入复测值，填写测定说明。服务器执行修约、检出限处理和限值判定。此流程支持数值录入，不直接引用第二条标准曲线。
4. 原检测人、复检人以外的批准人员对照原值与新值，按实验室制度填写依据，明确选择原值或复检值。确认后不能改选。最终确认通过权限与身份校验，报告仍走原有三级签名。
5. 生成报告后核对结果、结论和采用来源。示例中氨氮限值为 15 mg/L，原值 16.40，复检值 12.10。选择复检值时报告显示 12.10，原任务仍显示 16.40。工作台原始超标数量保留，另统计处理中和已确认数量。

## API

登录后 POST /api/admin/lims/tasks/{taskId}/retest/{action}，需要 lims:task 和下表所列权限。每步传入 note（1 至 500 字），申请以外的操作还要传入当前申请返回的 id。任务详情通过 GET /api/admin/lims/tasks?taskId={taskId} 查询，读取 rows[0].retest。

| action | 权限 | 额外参数与结果 |
| --- | --- | --- |
| request | lims:task:enter | 生成申请，状态 requested |
| approve 或 reject | lims:task:review | assigned 或 rejected |
| measure | lims:task:enter | value 为测定值，返回 measured |
| confirm | lims:task:approve | choice 取 original 或 retest，返回 confirmed |

确认请求示例为 {"id":"当前申请ID","choice":"retest","note":"复核原始记录及复测条件后采用复测结果"}。冲突或过期申请返回 409，越权返回 403。申请、审批、测定及确认均写入原任务审计记录。处理中禁止生成报告。

## 升级

备份数据库并拉取 main，使用 pnpm 9.0.0 在两个终端运行 corepack pnpm dev:server 和 corepack pnpm dev:web。服务启动时自动补充 lims_task.retest_json，无需清空历史数据。运行 python3 scripts/lims-regression.py 进行隔离回归。
