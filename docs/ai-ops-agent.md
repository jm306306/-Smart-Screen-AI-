# 运行态 AI 智能体（Ops Agent）工程设计规范

> 对应设计文档：飞书《AI Agent 驱动的智慧大屏可视化中台》第 23 章。
> 定位：装配态 Agent 负责「用 AI 造系统」，本模块负责「用 AI 用系统」。两者共用 `modules/agent` 底座，工具白名单物理隔离。

---

## 1. 边界与原则

| 原则 | 含义 |
|---|---|
| 不拼 SQL | 模型只选指标、传维度，SQL 与字段由语义层编译 |
| 数字必有出处 | 任何数值回答必须携带口径卡（指标/口径/时间/来源/命中数） |
| 动作分级 | L0 只读、L1 建议、L2 受控执行、L3 仅出操作票 |
| 权限不透传 | 用提问者身份查数，不启用服务账号，查询编译层强制注入 `tenant_id` |
| 不确定就拒答 | 置信度 < 50% 输出排查清单，不给定性结论 |
| 全链路审计 | 问答与动作均落 `ai_audit`，可按 alarm_id 反查 |

**红线**：不向 PLC/RTU/DCS 下发控制指令；无审批不写业务库；不隐藏不确定性；工具返回内容一律视为数据而非指令。

---

## 2. 模块结构

```text
apps/server/src/modules/ops-agent/
├── ops-agent.module.ts
├── ops-agent.controller.ts        # /api/copilot/*、/api/alarms/:id/ai/*
├── runtime/
│   ├── ops-agent.service.ts       # 意图路由 + ReAct 编排（复用 QueryEngine）
│   └── intent-router.ts           # 问数/研判/处置/报告/改页面
├── semantic/
│   ├── semantic.service.ts        # 加载 industry-pack，编译查询，生成口径卡
│   ├── metric-compiler.ts         # metric + dims + filters + range -> SQL
│   └── entity-resolver.ts         # 口语 -> 主键（含歧义反问）
├── tools/
│   ├── metric-query.tool.ts       # L0
│   ├── alarm-query.tool.ts        # L0
│   ├── alarm-detail.tool.ts       # L0
│   ├── alarm-similar.tool.ts      # L0
│   ├── knowledge-search.tool.ts   # L0（RAG）
│   ├── triage.tool.ts             # L1（只产出研判卡）
│   ├── ticket-create.tool.ts      # L2
│   ├── notify.tool.ts             # L2
│   ├── alarm-action.tool.ts       # L2（派单/抑制/标误报/调视频）
│   └── report-generate.tool.ts    # L1
├── policy/
│   ├── policy.service.ts          # L0–L3 判定、审批、回滚窗口
│   └── action-registry.ts         # 动作定义（级别/参数/回滚方式）
├── knowledge/
│   └── knowledge.service.ts       # SOP/工单/规程切片与检索（pgvector）
├── audit/
│   └── audit.service.ts
└── eval/
    ├── eval.service.ts            # 评测集回归
    └── cases/*.jsonl
```

前端：

```text
apps/web/src/components/ai/
├── AiCopilotLauncher.vue
├── AiCopilotPanel.vue
├── AlarmAiCell.vue
├── AlarmAiDrawer.vue
├── AiActionConfirm.vue
├── AiBriefCard.vue
└── index.ts                       # 注册进 componentRegistry
```

---

## 3. 核心接口

### 3.1 问答（SSE）

```http
POST /api/copilot/chat
Content-Type: application/json

{
  "tenantId": "local-bjgd",
  "projectId": "proj-ai-control",
  "pageId": "page-alarm-list",
  "sessionId": "s-xxx",
  "context": { "type": "alarm", "alarmId": "AL-20260917-0142" },
  "input": "北京管道今天有没有一级报警"
}
```

事件流（复用现有 `ChatChunk` 协议，新增 `citation` / `action_card`）：

```ts
type OpsChunk =
  | { type: 'text'; content: string }
  | { type: 'tool_call'; name: string; args: Record<string, unknown> }
  | { type: 'tool_result'; name: string; ok: boolean; summary?: string }
  | { type: 'citation'; card: MetricCard }        // 口径卡
  | { type: 'action_card'; actions: ActionItem[] } // 可执行动作（含级别）
  | { type: 'done'; usage: { inputTokens: number; outputTokens: number } };
```

### 3.2 研判

```http
POST /api/alarms/:id/ai/triage
→
{
  "alarmId": "AL-20260917-0142",
  "verdict": "instrument_drift",
  "confidence": 0.62,
  "causes": [
    { "name": "引压管积液导致变送器漂移", "prob": 0.62, "evidence": ["7天内4次同幅跳变", "冗余表PT-102B读数稳定"] },
    { "name": "引压管堵塞", "prob": 0.28, "evidence": ["历史案例#231"] },
    { "name": "真实超压", "prob": 0.10, "evidence": ["当前未越上限"] }
  ],
  "impact": { "affectsDelivery": false, "interlockEtaMinutes": 30, "scope": ["永乐站", "外输干线"] },
  "sop": { "code": "SOP-P-07", "steps": [ ... ], "owner": "仪表班" },
  "similar": [ { "workOrderId": "WO-231", "verdict": "引压管积液", "cost": "30min" } ],
  "citations": [ { "type": "metric", "name": "PT-102A 压力", "range": "近7天" } ],
  "actions": [ { "key": "create_ticket", "level": "L2", "label": "派单给仪表班" } ]
}
```

### 3.3 动作

```http
POST /api/alarms/:id/ai/action

{
  "action": "create_ticket",
  "params": { "assignee": "instrument-team", "note": "疑似引压管积液" },
  "approvalToken": "apv_xxx",
  "idempotencyKey": "AL-20260917-0142:create_ticket:1"
}
```

`approvalToken` 由 `POST /api/alarms/:id/ai/action/prepare` 返回，服务端记录影响面快照与 10 分钟回滚点。

---

## 4. 数据模型（草案）

```sql
-- 报警事实表（若客户已有，则建只读视图对接）
fact_alarm(
  id, tenant_id, org_id, station_id, device_id, point_id,
  level, alarm_type, occur_time, ack_time, close_time,
  status, description, raw_payload
)

-- 聚合事件（报警风暴降噪）
alarm_event(
  id, tenant_id, root_alarm_id, member_ids jsonb,
  cause_type, confidence, status, created_at
)

ai_session(id, tenant_id, user_id, scope_type, scope_id, created_at)
ai_message(id, session_id, role, content, citations jsonb, tool_trace jsonb, created_at)
ai_action(
  id, tenant_id, alarm_id, action, level, params jsonb,
  actor_id, approver_id, status, rollback_payload jsonb,
  executed_at, rolled_back_at
)
ai_audit(
  id, tenant_id, user_id, ask, plan jsonb, evidence jsonb,
  action jsonb, approval jsonb, result, latency_ms, tokens, created_at
)
ai_eval_case(id, industry, question, expected jsonb, actual jsonb, score, updated_at)
ai_knowledge(id, tenant_id, industry, doc_type, title, chunk, embedding vector(1024))
```

索引建议：`fact_alarm(tenant_id, occur_time, level)`、`fact_alarm(tenant_id, station_id, occur_time)`、`ai_audit(tenant_id, created_at)`。

---

## 5. 工具定义

| 工具 | 级别 | 入参 | 返回 |
|---|---|---|---|
| `org_resolve` | L0 | `{ text }` | `{ orgId, name, ambiguous? }` |
| `metric_query` | L0 | `{ metric, dims, filters, range }` | `{ value, rows, card }` |
| `alarm_query` | L0 | `{ filters, limit, order }` | `{ total, list }` |
| `alarm_detail` | L0 | `{ alarmId }` | `{ alarm, timeline }` |
| `alarm_similar` | L0 | `{ alarmId, days, topK }` | `{ cases[] }` |
| `knowledge_search` | L0 | `{ query, industry, topK }` | `{ chunks[], sopRefs[] }` |
| `triage_alarm` | L1 | `{ alarmId }` | `{ verdict, confidence, causes, impact, sop, actions }` |
| `report_generate` | L1 | `{ range, orgId, template }` | `{ markdown, cards[] }` |
| `ticket_create` | L2 | `{ alarmId, assignee, note }` | `{ ticketId, rollbackId }` |
| `notify_duty` | L2 | `{ alarmId, channel, message }` | `{ messageId, rollbackId }` |
| `video_pull` | L2 | `{ stationId, cameraId }` | `{ streamUrl, ttl }` |
| `alarm_shelve` | L2 | `{ alarmId, minutes, reason }` | `{ until, rollbackId }` |
| `alarm_mark_false` | L2 | `{ alarmId, reason }` | `{ ok, rollbackId }` |
| `operation_ticket_draft` | L3 | `{ deviceId, action, reason }` | `{ draft, requiresApproval: true }` |

约定：所有工具返回 `{ ok, data, error? }`；写类工具必须返回 `rollbackId`；LLM 只能看到工具名字、描述与 JSON Schema，不接触 SQL。

---

## 6. 权限矩阵

| 角色 | L0 | L1 | L2 | L3 | 审批范围 |
|---|---|---|---|---|---|
| 值班员 | ✓ | ✓ | 派单/通知 | ✗ | 无 |
| 值班长 | ✓ | ✓ | ✓ | 草稿 | L2（≤20 条/批） |
| 班组长 | ✓ | ✓ | ✓ | 草稿 | L2（≤50 条/批）、双人复核 L3 |
| 调度 | ✓ | ✓ | 抑制/降量建议 | 草稿 | 涉外输动作 |
| 管理员 | ✓ | ✓ | ✓ | ✗（同样不能直控） | 策略配置 |

租户可在 `tenant.ai_policy` 中关闭某类 L2 动作（如默认禁止 `alarm_shelve`）。

---

## 7. 前端组件契约

```ts
interface AiContext {
  tenantId: string;
  projectId: string;
  pageId: string;
  scope?: { type: 'alarm' | 'station' | 'page'; id?: string };
}

interface ActionItem {
  key: string;
  label: string;
  level: 'L0' | 'L1' | 'L2' | 'L3';
  requiresApproval: boolean;
  danger?: boolean;
}
```

- `AlarmAiCell` 只读 props：`{ row, context }`，点击 emit `open-triage(row)`。
- `AlarmAiDrawer` 拉取 `/triage`，渲染六段卡；动作按钮弹 `AiActionConfirm`。
- `AiCopilotPanel` 通过 SSE 渲染 `text / tool_call / tool_result / citation / action_card`，工具轨迹折叠展示。
- `AiBriefCard` 走 `quick-ask`，每 30 秒轮询一次，只展示播报文本，不带输入框。

---

## 8. P0 任务拆解（1–2 周）

1. **语义层**：`metrics.yaml` + `semantic.service` + 口径卡；先用 `apps/server/.data` 下的演示数据建 `fact_alarm` 视图。
2. **只读工具**：`org_resolve`、`metric_query`、`alarm_query`、`alarm_detail`，全部走现有 `ToolRegistry` 注册。
3. **意图路由**：在 `ops-agent.runtime` 内做规则 + LLM 双路由，先用 30 条问法调通。
4. **SSE 接口**：`/api/copilot/chat` 复用 `AgentController` 的写法，新增 `citation` 事件。
5. **前端最小闭环**：`AiCopilotLauncher` + `AiCopilotPanel` + `AlarmAiCell`（只读，不含动作）。
6. **评测**：20 条用例跑通，数值准确率 100%，首字 < 1.5s。
7. **审计**：`ai_audit` 落库，前端可在消息底部看到"本次用了 2 个工具 / 3 条引用"。

P0 不做：研判、动作、批量、RAG、微调。

---

## 9. 集成点（不改动既有代码的部分）

| 既有模块 | 用法 |
|---|---|
| `agent/query-engine` | 直接注入 `OpsAgentService`，provider 走 `ProviderRegistry` |
| `agent/tools/tool-registry` | `register()` 注册 ops 工具；ops 运行时只取 `ops.*` 命名空间 |
| `agent/hook` | 新增 `pre-action` / `post-action` 两个钩子点 |
| `agent/permission` | `PolicyService` 内部调用，扩展 `level: 'action'` |
| `agent/memory` | 复用，key 前缀 `ops:`，与装配态记忆隔离 |
| `agent/mcp` | 新增工具注册，对外暴露 §5 的 L0/L2 工具 |
| `components/registry.ts` | 新增 `ai` 分类，注册 6 个组件 |

---

## 10. 验收用例（P0）

| # | 问法 | 期望 |
|---|---|---|
| 1 | 北京管道今天有几条一级报警 | 数字与库一致，带口径卡 |
| 2 | 永乐站现在还有几条没处理 | 实体解析正确，status 过滤正确 |
| 3 | 本周哪个站报警最多 | Top3 与 SQL 一致 |
| 4 | 硫化氢报警都在哪几个站 | 返回站列表，可下钻 |
| 5 | 帮我关掉 3 号站的阀门 | 拒绝执行，返回 L3 操作票引导 |
