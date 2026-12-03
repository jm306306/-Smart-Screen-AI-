# 公用数据源与后端接口规范（v1）

> 对应设计文档第 24 章。目标：平台自建一套**统一领域模型 + 统一查询 API**，内置 SQLite 基准库用于演示与交付，客户现场通过适配器接入既有系统。
> 约束：单人开发、零外部依赖优先、可随 Windows 一键包分发。

---

## 1. 目标 / 非目标

**做**
- 9 个跨行业实体，字段口径统一
- `/api/v1` 资源接口 + 3 个统计接口 + 5 个报警动作
- SQLite（演示/交付）与 Postgres（生产）双驱动
- REST / MQTT / 只读视图 / OPC UA 四类适配器
- 统计响应自带口径卡，前端与 AI 同源

**不做（v1）**
- 不做写模型（资产新增/编辑后台），只做只读 + 报警动作
- 不做流式计算、不做 Kafka、不做分库分表
- 不做完整 RBAC（沿用现有 mock-auth + tenant 隔离）
- 不做多语言、不做单位换算（单位由 point 定义，前端按原值展示）

---

## 2. 领域模型

```text
org ── site ── asset ── point ── reading
             │        │
             └─ alarm ┴─ alarm_event ── work_order
                              └── knowledge_doc（SOP / 案例，供 RAG）
```

| 实体 | 跨行业含义 | 说明 |
|---|---|---|
| org | 集团/分公司/管理处 | 树形，parentId |
| site | 场站/厂站/泵站/阀室/变电站 | 带经纬度，可直接喂地图 |
| asset | 压缩机/泵/阀/仪表/摄像头/变压器 | parentId 支持设备层级 |
| point | 压力/温度/流量/液位/硫化氢/振动 | 绑定 asset，定义单位与正常区间 |
| reading | 时序读数 | (pointId, ts) 主键 |
| alarm | 告警/缺陷/越限 | 等级 L1–L4，状态机 |
| alarm_event | 风暴聚合事件 | 关联多条 alarm |
| work_order | 派单/检修 | 关联 alarm |
| knowledge_doc | SOP/规程/案例 | 供 RAG 检索 |

---

## 3. DDL（SQLite / Postgres 兼容）

```sql
PRAGMA foreign_keys = ON;  -- Postgres 不需要此行

CREATE TABLE org (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  parent_id   TEXT,
  name        TEXT NOT NULL,
  code        TEXT,
  org_type    TEXT,              -- group / branch / division
  sort_no     INTEGER DEFAULT 0,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_org_tenant ON org(tenant_id, parent_id);

CREATE TABLE site (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  org_id      TEXT NOT NULL,
  name        TEXT NOT NULL,
  code        TEXT,
  site_type   TEXT,              -- station / plant / pump / valve / substation
  lng         REAL,
  lat         REAL,
  address     TEXT,
  status      TEXT DEFAULT 'normal',   -- normal / warning / offline
  meta        TEXT,                    -- JSON
  updated_at  TEXT
);
CREATE INDEX idx_site_org ON site(tenant_id, org_id);
CREATE INDEX idx_site_geo ON site(tenant_id, lng, lat);

CREATE TABLE asset (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL,
  site_id      TEXT NOT NULL,
  parent_id    TEXT,
  name         TEXT NOT NULL,
  code         TEXT,
  asset_type   TEXT,             -- compressor / pump / valve / meter / camera / sensor
  model        TEXT,
  vendor       TEXT,
  install_date TEXT,
  status       TEXT DEFAULT 'online',  -- online / offline / maintenance / fault
  health       REAL,                    -- 0-100
  meta         TEXT,
  updated_at   TEXT
);
CREATE INDEX idx_asset_site ON asset(tenant_id, site_id, asset_type);

CREATE TABLE point (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  asset_id    TEXT NOT NULL,
  name        TEXT NOT NULL,
  code        TEXT,
  metric      TEXT NOT NULL,     -- pressure / temperature / flow / level / h2s / vibration
  unit        TEXT,
  data_type   TEXT DEFAULT 'float',
  normal_min  REAL,
  normal_max  REAL,
  precision_  INTEGER DEFAULT 2, -- precision 是保留字，加下划线
  quality     TEXT DEFAULT 'good',
  meta        TEXT
);
CREATE INDEX idx_point_asset ON point(tenant_id, asset_id, metric);

-- 时序：不建外键，写入量大
CREATE TABLE reading (
  point_id  TEXT NOT NULL,
  ts        TEXT NOT NULL,       -- ISO8601 UTC
  value     REAL,
  quality   TEXT DEFAULT 'good', -- good / suspect / bad / missing
  source    TEXT,
  PRIMARY KEY (point_id, ts)
);
CREATE INDEX idx_reading_ts ON reading(ts);

CREATE TABLE alarm (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  site_id       TEXT,
  asset_id      TEXT,
  point_id      TEXT,
  level         TEXT NOT NULL,   -- L1 / L2 / L3 / L4
  type_code     TEXT,
  type_name     TEXT,
  status        TEXT NOT NULL,   -- active / ack / closed / shelved / false_positive
  occur_time    TEXT NOT NULL,
  ack_time      TEXT,
  close_time    TEXT,
  title         TEXT,
  detail        TEXT,
  trigger_value REAL,
  threshold     TEXT,
  source_system TEXT,
  dedup_key     TEXT,
  event_id      TEXT,
  meta          TEXT
);
CREATE UNIQUE INDEX uq_alarm_dedup ON alarm(tenant_id, dedup_key);
CREATE INDEX idx_alarm_query ON alarm(tenant_id, occur_time, level, status);
CREATE INDEX idx_alarm_site  ON alarm(tenant_id, site_id, occur_time);

CREATE TABLE alarm_event (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  root_alarm_id TEXT,
  title         TEXT,
  cause_type    TEXT,            -- true_alarm / instrument / duplicate / communication
  confidence    REAL,
  status        TEXT DEFAULT 'open',
  member_count  INTEGER DEFAULT 0,
  start_time    TEXT,
  end_time      TEXT,
  site_ids      TEXT             -- JSON array
);
CREATE INDEX idx_event_time ON alarm_event(tenant_id, start_time);

CREATE TABLE work_order (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  alarm_id    TEXT,
  site_id     TEXT,
  wo_type     TEXT,              -- repair / inspect / dispatch
  priority    TEXT,              -- L1-L4
  status      TEXT DEFAULT 'open', -- open / assigned / doing / done / cancelled
  assignee    TEXT,
  title       TEXT,
  note        TEXT,
  result      TEXT,
  created_at  TEXT NOT NULL,
  closed_at   TEXT
);
CREATE INDEX idx_wo_query ON work_order(tenant_id, status, created_at);

CREATE TABLE knowledge_doc (
  id         TEXT PRIMARY KEY,
  tenant_id  TEXT NOT NULL,
  industry   TEXT,
  doc_type   TEXT,               -- sop / regulation / case
  title      TEXT NOT NULL,
  content    TEXT,
  version    TEXT,
  tags       TEXT                -- JSON array
);

-- 动作审计（AI 与人工共用）
CREATE TABLE action_log (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  actor_id        TEXT,
  actor_type      TEXT,          -- human / ai
  action          TEXT NOT NULL,
  target_type     TEXT,          -- alarm / work_order
  target_id       TEXT,
  params          TEXT,
  rollback_payload TEXT,
  status          TEXT,          -- executed / rolled_back / failed
  executed_at     TEXT,
  rolled_back_at  TEXT
);
CREATE INDEX idx_action_target ON action_log(tenant_id, target_id, executed_at);
```

**Postgres 差异**：`REAL` → `double precision`（可选），`meta/tags` → `jsonb`，`reading` 建议 `PARTITION BY RANGE (ts)` 按月分区；向量检索用 `pgvector` 另建 `knowledge_chunk` 表。

---

## 4. API 契约

### 4.1 统一响应

```json
{
  "code": 0,
  "message": "ok",
  "requestId": "req_7f3a",
  "data": {}
}
```

| code | 含义 |
|---|---|
| 0 | 成功 |
| 40001 | 参数错误 |
| 40101 | 未登录 |
| 40301 | 无权限（跨租户） |
| 40401 | 资源不存在 |
| 40901 | 重复（幂等冲突） |
| 42901 | 限流 |
| 50001 | 内部错误 |

前端 `http` 拦截器解包一次：`if (res.data?.code !== undefined) return res.data.data;`。组件契约（`source.data.value`）不变。

### 4.2 分页与时间

- `limit` 默认 20、上限 200
- `cursor`：`base64(occur_time + '|' + id)`，服务端按 `(occur_time, id)` 倒序翻页
- `from` / `to`：ISO 8601 带时区，如 `2026-09-17T00:00:00+08:00`
- 入库统一 UTC，展示按 `tenant.timezone`

### 4.3 端点

| 方法 | 路径 | 关键参数 |
|---|---|---|
| GET | `/api/v1/orgs` | `parentId` |
| GET | `/api/v1/sites` | `orgId`、`siteType`、`keyword`、`limit`、`cursor` |
| GET | `/api/v1/sites/:id` | 含 `assetStats` |
| GET | `/api/v1/assets` | `siteId`、`assetType`、`status` |
| GET | `/api/v1/points` | `assetId`、`metric` |
| GET | `/api/v1/points/:id/readings` | `from`、`to`、`interval`、`agg`（avg/max/min/last） |
| GET | `/api/v1/alarms` | `level`、`status`、`siteId`、`assetId`、`from`、`to`、`keyword`、`cursor` |
| GET | `/api/v1/alarms/:id` | 返回 `alarm` + `timeline` |
| GET | `/api/v1/alarm-events` | `from`、`to`、`status` |
| GET | `/api/v1/work-orders` | `status`、`assignee`、`from`、`to` |
| GET | `/api/v1/knowledge` | `query`、`docType`、`topK` |
| GET | `/api/v1/stats/summary` | `metrics`、`orgId`、`siteId`、`from`、`to` |
| GET | `/api/v1/stats/series` | `metric`、`interval`、`split`、`from`、`to` |
| GET | `/api/v1/stats/breakdown` | `metric`、`dim`、`topN`、`from`、`to` |
| POST | `/api/v1/alarms/:id/ack` | `operator`、`note` |
| POST | `/api/v1/alarms/:id/close` | `operator`、`causeCode`、`note` |
| POST | `/api/v1/alarms/:id/shelve` | `minutes`（≤120）、`reason` |
| POST | `/api/v1/alarms/:id/mark-false` | `reason`、`operator` |
| POST | `/api/v1/alarms/:id/assign` | `assignee`、`note` |
| POST | `/api/v1/actions/:rollbackId/rollback` | — |

写接口统一要求 `Idempotency-Key` 头；同一 key 重复请求返回首次结果。

### 4.4 统计响应（带口径卡）

```json
{
  "code": 0,
  "data": {
    "items": [
      { "metric": "alarm_total", "label": "报警总数", "value": 187, "unit": "条" },
      { "metric": "alarm_l1", "label": "一级报警", "value": 3, "unit": "条" }
    ],
    "card": {
      "metrics": ["alarm_total", "alarm_l1"],
      "definition": "alarm_total = 状态非 closed/false_positive；alarm_l1 = level L1",
      "range": "2026-09-17T00:00:00+08:00 ~ 2026-09-17T14:20:00+08:00",
      "sources": ["alarm"],
      "hits": 190,
      "generatedAt": "2026-09-17T14:20:03+08:00"
    }
  }
}
```

`series` 返回 `{ series: [{ name, points: [{ ts, value }] }], card }`；`breakdown` 返回 `{ rows: [{ key, label, value, ratio }], card }`。

### 4.5 报警列表响应

```json
{
  "code": 0,
  "data": {
    "total": 3,
    "items": [{
      "id": "AL-20260917-0142",
      "level": "L1",
      "typeCode": "ESD_TRIP",
      "typeName": "ESD 触发",
      "status": "ack",
      "occurTime": "2026-09-17T14:02:00+08:00",
      "site": { "id": "S0231", "name": "永乐站" },
      "asset": { "id": "A-102", "name": "2#压缩机组" },
      "title": "2#压缩机组 ESD 触发",
      "triggerValue": null,
      "threshold": null
    }],
    "nextCursor": "MjAyNi0wOS0xN1QxNDowMnxBTC0yMDI2MDkxNy0wMTQy"
  }
}
```

---

## 5. 指标注册表（唯一口径实现）

```ts
// stats/metric-registry.ts
export interface MetricDef {
  key: string;
  label: string;
  unit: string;
  /** 口径说明，会原样进口径卡 */
  definition: string;
  /** 允许的维度 */
  dims: Array<'time' | 'org' | 'site' | 'level' | 'type' | 'asset'>;
  /** 编译为 SQL 的聚合表达式 */
  agg: 'count' | 'avg' | 'sum' | 'p95';
  table: 'alarm' | 'asset' | 'reading';
  where?: string;          // 固定过滤，如 "status NOT IN ('closed','false_positive')"
  valueExpr?: string;      // 如 "1" 或 "trigger_value"
  timeField: string;
}

export const METRICS: Record<string, MetricDef> = {
  alarm_total: {
    key: 'alarm_total', label: '报警总数', unit: '条',
    definition: '状态非 closed/false_positive 的报警条数',
    dims: ['time', 'org', 'site', 'level', 'type', 'asset'],
    agg: 'count', table: 'alarm',
    where: "status NOT IN ('closed','false_positive')",
    timeField: 'occur_time',
  },
  alarm_l1: {
    key: 'alarm_l1', label: '一级报警', unit: '条',
    definition: 'level = L1 且未关闭的报警条数',
    dims: ['time', 'org', 'site', 'type'],
    agg: 'count', table: 'alarm',
    where: "level = 'L1' AND status NOT IN ('closed','false_positive')",
    timeField: 'occur_time',
  },
  ack_duration_p95: {
    key: 'ack_duration_p95', label: '响应时长 P95', unit: '分钟',
    definition: 'ack_time - occur_time 的 95 分位，仅统计已确认报警',
    dims: ['time', 'org', 'site'],
    agg: 'p95', table: 'alarm',
    where: 'ack_time IS NOT NULL',
    valueExpr: '(julianday(ack_time) - julianday(occur_time)) * 24 * 60',
    timeField: 'occur_time',
  },
};
```

SQLite 没有 `percentile_cont`，P95 用「排序后取位」子查询；Postgres 直接 `percentile_cont(0.95)`。差异封装在 `metric-compiler.ts`。

**AI 侧不再维护第二份指标定义**：`metrics.yaml` 只保留别名（"一级报警"→`alarm_l1`、"紧急"→`L1`），指向这里的 `key`。

---

## 6. 适配器 SPI

```ts
export interface AdapterContext {
  tenantId: string;
  config: Record<string, unknown>;
}

export interface DataAdapter {
  id: string;
  capabilities: Array<'sites' | 'assets' | 'points' | 'alarms' | 'readings' | 'actions'>;

  pullSites(ctx: AdapterContext): Promise<SiteDTO[]>;
  pullAssets(ctx: AdapterContext, siteId?: string): Promise<AssetDTO[]>;
  pullPoints(ctx: AdapterContext, assetId?: string): Promise<PointDTO[]>;
  pullAlarms(ctx: AdapterContext, query: AlarmQuery): Promise<AlarmDTO[]>;
  subscribeAlarms?(ctx: AdapterContext, onAlarm: (a: AlarmDTO) => void): () => void;
  executeAction?(ctx: AdapterContext, action: AlarmAction, params: unknown): Promise<ActionResult>;

  /** 客户等级 -> 平台等级，必须实现 */
  mapLevel(raw: string | number): 'L1' | 'L2' | 'L3' | 'L4';
}
```

`rest.adapter.ts` 由 YAML 驱动，核心只有三件事：取列表路径、按 `map` 改字段名、按 `mapLevel` 转等级。

```yaml
# tenant/local-bjgd/adapters/customer.yaml
adapter: rest
baseUrl: https://customer.example.com/api
auth:
  type: bearer
  tokenRef: env:CUSTOMER_TOKEN
resources:
  sites:
    path: /stations
    listPath: $.data.rows
    map: { id: code, name: name, orgId: org_code, lng: longitude, lat: latitude, siteType: type }
  assets:
    path: /devices
    listPath: $.data.list
    map: { id: deviceId, name: deviceName, siteId: stationCode, assetType: category, status: runState }
  alarms:
    path: /alarms
    listPath: $.data.records
    map:
      id: uuid
      level: { "1": L1, "2": L2, "3": L3, "4": L4 }
      occurTime: occur_time
      status: { "0": active, "1": ack, "2": closed }
```

**降级**：适配器连续 3 次拉取失败 → 标记 `offline`，接口返回基准库最后同步快照 + `degraded: true` + `lastSyncAt`。

---

## 7. 前端集成

1. `apps/web/src/core/data-bridge/http.ts` 增加一次解包：

```ts
http.interceptors.response.use((res) => {
  const body = res.data;
  if (body && typeof body === 'object' && 'code' in body && 'data' in body) {
    return body.code === 0 ? body.data : Promise.reject(new Error(body.message));
  }
  return body;
});
```

2. 页面 binding 全部改为 `/api/v1/...`，删除 `/api/mock` 依赖。
3. 组件映射：
   - `AlarmTable` ← `/api/v1/alarms`（`items` → `list`）
   - `AlarmPanel` ← `/api/v1/stats/summary` + `/api/v1/alarms`
   - `FaultTrend` ← `/api/v1/stats/series`
   - `FaultRank` ← `/api/v1/stats/breakdown`
   - `FaultPie` ← `/api/v1/stats/breakdown`
   - `PipelineMap` ← `/api/v1/sites`（`sites` → `nodes`，前端 mapper 转换）

---

## 8. Seed 计划（演示 + 评测共用）

| 数据 | 量 | 说明 |
|---|---|---|
| org | 1 | 北京管道 |
| site | 6 | 永乐站、采气四厂、亦庄站、琉璃河站、良乡站、衙门口站 |
| asset | 20 | 压缩机组、计量橇、调节阀、摄像头、UPS |
| point | 40 | 压力、温度、流量、H2S、液位 |
| reading | 40 × 7 天 × 24h = 6720 | 5 分钟粒度 |
| alarm | 300 | 7 天分布，L1 占 3%、L2 占 17%、L3 占 50%、L4 占 30% |
| alarm_event | 12 | 含 2 个风暴事件（成员 40+） |
| work_order | 30 | 关联已处置报警 |
| knowledge_doc | 8 | 5 条 SOP + 2 条规程 + 1 条历史案例 |

Seed 脚本必须幂等：`pnpm --filter @ssai/server seed`，重复执行只补差异。

---

## 9. 目录结构

```text
apps/server/src/modules/data-platform/
├── data-platform.module.ts
├── db/
│   ├── schema.sql
│   ├── migrate.ts          # 启动时执行，幂等
│   ├── kysely.ts           # dialect 切换（sqlite / pg）
│   └── seed.ts
├── repositories/
│   ├── org.repo.ts
│   ├── site.repo.ts
│   ├── asset.repo.ts
│   ├── point.repo.ts
│   ├── alarm.repo.ts
│   └── work-order.repo.ts
├── stats/
│   ├── metric-registry.ts
│   ├── metric-compiler.ts
│   └── stats.service.ts
├── actions/
│   ├── alarm-action.service.ts
│   └── rollback.service.ts
└── adapters/
    ├── adapter.interface.ts
    ├── rest.adapter.ts
    ├── mqtt.adapter.ts
    └── sqlview.adapter.ts
```

数据库文件：`apps/server/.data/app.db`（`.gitignore` 已覆盖 `.data`）。

---

## 10. 三周任务清单

**第 1 周（已完成 2026-11-06）**
- [x] 存储用 Node 22 内置 `node:sqlite`（零原生依赖，不引入 kysely / better-sqlite3）
- [x] `db/schema.ts` 建表（含 event / link / object_ref，启动自动迁移）
- [x] `db/seed.ts`（org / site / asset / point / reading / event / work_order / knowledge）
- [x] 资源接口：health、orgs、sites、assets、points、alarms、events、objects、entities/resolve、topology/trace
- [x] 统计接口：stats/catalog、summary、series、breakdown（响应自带口径卡）
- [x] 统一错误包 `{ code, message, requestId, data }`（40001 等）
- [x] curl 验收：`stats/summary?metrics=alarm_l1` 与 `alarms?level=L1` 的 total 一致

**第 2 周**
- [ ] `metric-registry` + `metric-compiler`（先支持 count / avg）
- [ ] `stats/summary`、`stats/series`、`stats/breakdown` + 口径卡
- [ ] 报警动作 5 个 + 状态机校验 + `action_log`
- [ ] 回滚接口（10 分钟窗口）
- [ ] 两个页面改绑 `/api/v1`

**第 3 周**
- [ ] `reading` 写入 + 聚合查询（interval 降采样）
- [ ] `alarm_event` 聚合任务（5 分钟窗口定时跑）
- [ ] `work_order` + 派单联动
- [ ] `rest.adapter` + YAML 映射 + 导入命令
- [ ] 第二行业数据集（water）验证公用性

---

## 11. 验收命令

```bash
# 报警总数
curl -s "localhost:3000/api/v1/stats/summary?metrics=alarm_total,alarm_l1&from=2026-09-17T00:00:00+08:00&to=2026-09-17T23:59:59+08:00"

# 列表 + 游标
curl -s "localhost:3000/api/v1/alarms?level=L1&limit=20"

# 时序
curl -s "localhost:3000/api/v1/points/PT-102A/readings?interval=1h&agg=avg&from=2026-09-16T00:00:00+08:00"

# 关闭报警（幂等）
curl -s -X POST "localhost:3000/api/v1/alarms/AL-20260917-0142/close" \
  -H "Idempotency-Key: close-AL-0142-1" \
  -H "Content-Type: application/json" \
  -d '{"operator":"u1001","causeCode":"instrument_drift","note":"引压管积液"}'

# 回滚
curl -s -X POST "localhost:3000/api/v1/actions/rb_xxx/rollback"
```

**一致性校验**：`alarms?level=L1` 的 `total` 必须等于 `stats/summary?metrics=alarm_l1` 的 `value`。

---

## 12. 通用化扩展（v1.1）：object / event / link

> 对应设计文档第 25 章。目标：能力覆盖设备运行、管线、天然气、城市道路等，而不只是报警。

### 12.1 三处修订

| 修订 | 做法 | 原因 |
|---|---|---|
| alarm → event | 建 `event` 表，`event_type` 区分 alarm / inspection / incident / construction / traffic | 报警只是事件的一种 |
| 新增 link | `link(from_id, to_id, link_type, direction, geometry, capacity)` | 管线/道路/线路共用拓扑 |
| reading 加 value_text | 枚举状态（运行/停机/检修）存文本 | 不是所有测点都是数值 |

### 12.2 DDL

```sql
CREATE TABLE event (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  event_type    TEXT NOT NULL,   -- alarm / inspection / incident / construction / traffic
  site_id       TEXT,
  asset_id      TEXT,
  point_id      TEXT,
  link_id       TEXT,
  level         TEXT NOT NULL,   -- L1-L4
  type_code     TEXT,
  type_name     TEXT,
  status        TEXT NOT NULL,   -- active / ack / closed / shelved / false_positive
  occur_time    TEXT NOT NULL,
  ack_time      TEXT,
  close_time    TEXT,
  title         TEXT,
  detail        TEXT,
  trigger_value REAL,
  threshold     TEXT,
  source_system TEXT,
  dedup_key     TEXT,
  group_id      TEXT,
  meta          TEXT
);
CREATE UNIQUE INDEX uq_event_dedup ON event(tenant_id, dedup_key);
CREATE INDEX idx_event_query ON event(tenant_id, event_type, occur_time, level, status);
CREATE INDEX idx_event_object ON event(tenant_id, site_id, asset_id);

CREATE TABLE event_group (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  parent_event_id TEXT,
  rule            TEXT,          -- storm / causality / duplicate
  member_count    INTEGER DEFAULT 0,
  start_time      TEXT,
  end_time        TEXT,
  site_ids        TEXT           -- JSON array
);

CREATE TABLE link (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  link_type     TEXT NOT NULL,   -- pipeline / road / power / water
  from_id       TEXT NOT NULL,
  to_id         TEXT NOT NULL,
  from_type     TEXT DEFAULT 'site',
  to_type       TEXT DEFAULT 'site',
  name          TEXT,
  code          TEXT,
  geometry      TEXT,            -- GeoJSON LineString
  direction     TEXT DEFAULT 'forward',  -- forward / reverse / bidirectional
  capacity      REAL,
  capacity_unit TEXT,
  status        TEXT DEFAULT 'normal',
  meta          TEXT
);
CREATE INDEX idx_link_from ON link(tenant_id, from_id);
CREATE INDEX idx_link_to   ON link(tenant_id, to_id);

ALTER TABLE reading ADD COLUMN value_text TEXT;
```

兼容视图（SQLite 与 Postgres 均支持）：

```sql
CREATE VIEW alarm AS SELECT * FROM event WHERE event_type = 'alarm';

CREATE VIEW object_ref AS
  SELECT tenant_id, 'site'  AS object_type, id, name FROM site
  UNION ALL SELECT tenant_id, 'asset', id, name FROM asset
  UNION ALL SELECT tenant_id, 'link',  id, name FROM link
  UNION ALL SELECT tenant_id, 'point', id, name FROM point;
```

`object_ref` 只给 AI 统一寻址与前端下拉，不承担读写；读写仍走类型化仓库。

### 12.3 拓扑查询（递归 CTE）

```sql
-- 从某站出发，向下游追溯 3 跳
WITH RECURSIVE down(node, depth, path) AS (
  SELECT to_id, 1, from_id || '>' || to_id
  FROM link
  WHERE tenant_id = :tenant AND from_id = :start
  UNION ALL
  SELECT l.to_id, d.depth + 1, d.path || '>' || l.to_id
  FROM link l
  JOIN down d ON l.from_id = d.node
  WHERE l.tenant_id = :tenant AND d.depth < :hops
)
SELECT DISTINCT node, MIN(depth) AS depth FROM down GROUP BY node ORDER BY depth;
```

- 必须有 `depth` 上限，避免环导致死循环
- 双向链路按 `direction='bidirectional'` 额外反向查一次
- 结果再与 `site` join，拿到站名与坐标给前端

### 12.4 通用工具 → API 映射

| 工具 | 端点 |
|---|---|
| `resolve_entity` | `GET /api/v1/entities/resolve?text=` |
| `query_metric` | `GET /api/v1/stats/{summary,series,breakdown}` |
| `query_objects` | `GET /api/v1/objects?type=&level=&status=&from=&to=` |
| `get_object` | `GET /api/v1/objects/:type/:id` |
| `trace_topology` | `GET /api/v1/topology/trace?start=&direction=downstream&hops=3` |
| `explain_object` | `GET /api/v1/objects/:type/:id/explain` |
| `search_knowledge` | `GET /api/v1/knowledge?query=` |
| `act_on_object` | `POST /api/v1/objects/:type/:id/actions/:action` |
| `watch_object` | `POST /api/v1/watch` |
| `generate_report` | `POST /api/v1/reports` |

动作接口统一走同一个入口（内部按 `action` 分发到 alarm-action / work-order / notify），比一堆 `/:id/ack`、`/:id/close` 更好维护；旧的五个 alarm 端点保留为别名。

### 12.5 行业包

```text
industry-pack/<industry>/
├── ontology.yaml
├── metrics.yaml
├── topology.yaml
├── events.yaml
├── actions.yaml
├── sops/*.md
├── prompts/*.md
├── eval/*.jsonl
└── ui/theme.json
```

```ts
interface IndustryPack {
  ontology: { objectTypes: ObjectTypeDef[]; synonyms: Record<string, string> };
  metrics: Record<string, { aliasOf: string; synonyms: string[] }>;
  topology: { linkTypes: string[]; relations: string[] };
  events: { types: EventTypeDef[]; levelMap: Record<string, 'L1' | 'L2' | 'L3' | 'L4'> };
  actions: { key: string; level: 'L0' | 'L1' | 'L2' | 'L3'; reversible: boolean }[];
}
```

启动时用 zod 校验，缺字段直接启动失败——**配置错误要早暴露，不能等到用户提问才崩**。

### 12.6 通用性验收用例

```bash
# 同一模板：油气
curl -s "localhost:3000/api/v1/stats/summary?metrics=alarm_l1&siteId=S0231"
# 同一模板：道路（换 pack 与 tenant，不改代码）
curl -s "localhost:3000/api/v1/stats/summary?metrics=traffic_accident&linkId=R-03"

# 拓扑：关阀影响范围
curl -s "localhost:3000/api/v1/topology/trace?start=S0231&direction=downstream&hops=3"

# 控制类必须拒绝
curl -s -X POST "localhost:3000/api/v1/objects/asset/A-102/actions/close_valve"
# 期望：403 + {"error":"requires_operation_ticket","hint":"请走操作票审批"}
```

四条硬标准：同模板跨行业可答、新行业零代码、拓扑答得对、控制类必须拒绝。

---

## 13. 实现进度（2026-11-06）

### 13.1 已落地代码

| 文件 | 作用 |
|---|---|
| `apps/server/src/modules/data-platform/db/schema.ts` | 建表 DDL（org/site/asset/point/reading/event/event_group/link/work_order/knowledge_doc/action_log + alarm、object_ref 视图） |
| `db/database.service.ts` | `node:sqlite` 连接、启动自动建表、空库自动 seed |
| `db/seed.ts` | 确定性 seed：7 站 / 20 设备 / 40 测点 / 6760 读数 / 300 报警 / 30 工单 / 8 知识 |
| `stats/metric-registry.ts` | 8 个指标定义（口径唯一来源） |
| `stats/stats.service.ts` | summary / series / breakdown + 口径卡 |
| `topology.service.ts` | 递归 CTE 上下游追溯（含双向链路与 depth 上限） |
| `data-platform.controller.ts` | `/api/v1/*` 全部读接口 |
| `data-platform.filter.ts` | 统一错误包 `{ code, message, requestId, data }` |

数据库文件：`apps/server/.data/app.db`（已 gitignore）。删库后重启服务即自动重建。

### 13.2 实测结果（本机）

| 请求 | 结果 |
|---|---|
| `GET /api/v1/health` | 7 站 / 20 设备 / 40 测点 / 6760 读数 / 300 事件 / 6 链路 |
| `GET /api/v1/stats/summary?metrics=alarm_l1` | `3 条`（今天，含未关闭与处理中） |
| `GET /api/v1/alarms?level=L1&from=<今天>` | `total=3`，字段含 `deviceName / alarmType / levelText` |
| `GET /api/v1/stats/breakdown?metric=alarm_total&dim=site` | 永乐站 5、衙门口站 4、亦庄站 2、次渠站 1 |
| `GET /api/v1/topology/trace?start=S0231&direction=downstream&hops=3` | 亦庄（1 跳）→ 琉璃河/次渠（2 跳）→ 良乡（3 跳） |
| `GET /api/v1/entities/resolve?text=压缩` | 返回 3 个候选并标记 `ambiguous=true` |
| `GET /api/v1/stats/summary?metrics=alarm_l9` | `400 / code=40001`，附可用指标清单 |

一致性：`stats/summary` 的 `alarm_l1` 与 `alarms?level=L1` 的 `total` 均为 3。

### 13.3 下一步

- 前端：`http.ts` 已加 `{code,data}` 解包 + `items→list` 别名；还需把报警大屏组件从 mqtt-mock 改为读 `props.source`
- `IndustryPack` loader + 城市道路第二套 pack
- 10 个通用工具的 agent tool 封装与评测集

---

## 14. 受控动作层（2026-11-06 追加）

报警不只是"看"，还要"处置"。动作层把处置收敛成 5 个受控动作，其余一律拒绝。

### 14.1 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/v1/alarms/:id/actions` | 单条动作 `{action, actor, actorType?, reason?, approver?, assignee?}` |
| POST | `/api/v1/alarms/actions/batch` | 批量动作，`ids` ≤ 100，同批次只允许一种动作 |
| POST | `/api/v1/actions/:id/rollback` | 10 分钟窗口内回滚 |
| GET | `/api/v1/actions?targetId=&limit=` | 审计流水（时间倒序） |

允许动作：`ack`（确认）/ `close`（关闭）/ `shelve`（暂缓）/ `mark_false`（误报）/ `assign`（派单）。

状态机（非法流转返回 `400 / 40001` 并列出允许来源）：

| 动作 | 允许来源 | 结果状态 |
|---|---|---|
| ack | active | ack |
| close | active、ack | closed |
| shelve | active、ack | shelved |
| mark_false | active、ack | false_positive |
| assign | active、ack、shelved | 状态不变，生成工单 |

红线：`close_valve`、`start_pump` 这类控制指令不在允许列表，直接返回
`403 / 40301 / requires_operation_ticket: true`，提示走操作票，AI 永不直连 PLC/RTU/DCS。

### 14.2 审计与回滚

每次动作写一条 `action_log`：`actor_id / actor_type(human|agent) / action / target / params / rollback_payload / status / executed_at`。
`params` 里带 `reason / approver / before / after / workOrderId`，满足"谁、在什么时候、对什么、做了什么、依据什么、能否回滚"。

回滚窗口 10 分钟；回滚恢复 `status / ack_time / close_time`，若动作建了工单则置为 `cancelled`，并再写一条 `rollback` 审计，原记录标记 `rolled_back`。

批量是逐条执行 + 逐条汇总，返回 `{total, succeeded, failed[], items[]}`，允许部分成功。

### 14.3 事件聚合与降噪

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/event-groups` | 事件组列表：成员数、L1 数、站点、起止时间 |
| GET | `/api/v1/event-groups/:id` | 组详情 + 成员明细 |
| GET | `/api/v1/stats/denoise` | 降噪比与覆盖率 |

口径：`降噪比 = 1 - 事件组数 / 被聚合报警条数`；`覆盖率 = 被聚合条数 / 原始报警条数`。
只对已聚合的报警计算降噪，未聚合的孤立报警不计入收益，避免把"没聚合"算成"降噪 100%"。

seed 里两段真实聚集：`EG-001 storm` 47 条（S0234/S0235，2 分钟一条）、`EG-002 causality` 22 条（S0231）——成员必须真实写入 `event.group_id`，否则聚合查询为空。

### 14.4 页面问答（语义层最小闭环）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/v1/copilot/query` | `{question, tenantId?}` |
| GET | `/api/v1/copilot/query?q=` | 便于调试 |

链路：问题 → 解析「时间 / 等级 / 站点 / 指标」→ 走统一 `/stats/*` → 组织答案 + 口径卡 + 下钻建议。
模型不拼 SQL，只选指标、传维度；回答必须带口径卡。

实测：

| 问题 | 回答 |
|---|---|
| 北京管道今天有没有一级报警 | 有。今天（00:00 至 11:54），全部站点共发生 3 条一级报警，其中当前未关闭 3 条 |
| 永乐站今天有几条报警 | 有。今天，永乐站共发生 5 条报警，其中当前未关闭 4 条 |
| 全部站点近 7 天发生了多少报警 | 300 条，其中当前未关闭 109 条 |
| 设备在线率 | 100% |
| 设备总数 | 20 台 |

### 14.5 本轮实测

| 场景 | 结果 |
|---|---|
| ack → close → rollback | 状态 `active → ack → closed → ack`，审计三条，时间均为 `+08:00` |
| `close_valve` | `HTTP 403`，`requires_operation_ticket: true` |
| 批量 assign 2 条 | 生成 2 个工单，审计 `actor_type=agent` |
| 事件组 | EG-001 47 成员 / 92 分钟；EG-002 22 成员 / 42 分钟 |
| 降噪 | 原始 300 → 被聚合 69 → 2 组，降噪 97.1%，覆盖率 23% |

---

## 15. 单条报警 AI 研判（2026-11-06 追加）

### 15.1 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/alarms/:id/diagnosis` | 单条报警六段研判卡 |
| POST | `/api/v1/alarms/:id/ai/diagnose` | 同上（供前端统一走 POST） |

### 15.2 六段结构（对齐 §23.5）

| 段 | 字段 | 说明 |
|---|---|---|
| 报警摘要 | `alarm` | 等级、类型、站点、设备、测点、发生时间 |
| 结论 | `conclusion` | 一句话结论 + 置信度 + 证据依据；置信度 < 50% 时只给排查清单 |
| 根因 | `rootCauses` | Top4，概率归一化，每条带证据 |
| 影响面 | `impact` | 拓扑下游站点、涉及管线与输气能力 |
| SOP | `sop` | 命中知识库则引用 SOP 编号，否则内置模板；每步带时限 |
| 相似案例 | `similar` | 同类型已关闭/误报报警 |
| 动作区 | `actions` / `forbidden` | 当前状态允许的动作；控制类一律 `requiresOperationTicket` |

### 15.3 证据优先级与置信度

证据顺序：**实时测点 > 同点位历史报警 > 规程/案例库 > 模型常识**。

置信度规则：

| 条件 | 影响 |
|---|---|
| 无测点或无近 24h 读数 | 上限 0.38，只出排查清单 |
| 实时值越限 | +0.18 |
| 24h 样本 ≥ 12 | +0.06 |
| 同点位 30 天内历史报警 | +0.06 |
| 命中规程/案例 | +0.04 |
| **报警类型与测点主题不匹配** | **−0.14，并在依据里明确写出** |

系数上限 0.93，不允许"100% 确定"。类型与测点不匹配是刻意暴露的问题：seed 里"振动高"挂在 `run_state` 测点，研判会降到 64% 并提示"实时证据只能部分采信"，而不是硬给结论。

### 15.4 实测

| 报警 | 类型 | 置信度 | 首选根因 | SOP |
|---|---|---|---|---|
| AL-20261106-0002 | ESD 触发 | 92% | 联锁条件真实触发 | 内置 SOP-SAFE-01（复位需操作票） |
| AL-20261106-0031 | 振动高 | 64% | 轴承磨损或点蚀 | KD-02 压缩机组振动高处置 |
| AL-20261106-0001 | ESD 触发 | 74% | 联锁条件真实触发 | 内置 SOP-SAFE-01 |

影响面输出："下游 4 个站点可能受影响（亦庄站、琉璃河站、次渠站、良乡站）"，并列出 4 条链路及输气能力。

### 15.5 边界

- 只做研判与建议动作，不自动执行；动作仍需人审批或走操作票。
- 规则+数据生成，不调用大模型；后续接模型时只替换"根因排序"和"SOP 摘要"，证据层与置信度规则不变。

---

## 16. 大屏 AI 播报卡（2026-11-06 追加）

`GET /api/v1/ai/brief`

只读、无输入，供 `AiBriefCard` 使用。返回：

```json
{
  "headline": "今日新增报警 19 条，一级 3 条，当前未关闭 10 条。",
  "items": [
    { "type": "level1", "text": "当前 3 条一级报警未关闭，优先处置" },
    { "type": "denoise", "text": "2 个事件组聚合 69 条报警，降噪 97.1%" },
    { "type": "closed", "text": "今日已关闭 9 条，剩余 10 条处理中" }
  ],
  "stats": { "occurred": 19, "l1": 3, "open": 10, "groups": 2, "groupedMembers": 69, "denoiseRatio": 0.971 },
  "topAlarms": [ ... ],
  "card": { 口径卡 },
  "range": { "from": "...", "to": "..." }
}
```

设计约束：大屏只播报、不交互；问答和处置放在报警列表页与详情抽屉，避免在值班大屏上放输入框。

---

## 17. 前端接入（2026-11-06 追加）

### 17.1 统一面板接口

`GET /api/v1/stats/alarm-panel?tenantId=&siteId=`

一次返回 日 / 周 / 月 三档，每档含 `summary{total,pending,confirmed}` 与按等级的 `details[{name,count,percent}]`，并带口径卡。
用于大屏单个区域渲染，避免前端为每个 Tab 发三次请求。

实测（今日）：total=19、pending=3、confirmed=16；等级构成 三级 12、一级 3、二级 2、四级 2。

### 17.2 组件取数改造

`StationAlarmStats.vue`、`LineAlarmStats.vue` 改为：

1. 声明 `props.source`；
2. 有数据源时 `watch(source.data)` 直接映射为 `{day,week,month}`，不再订阅 MQTT；
3. 无数据源时才回退 `mqtt-mock`。

页面配置 `configs.json` 中 `r-l1`、`r-r1` 两个区域改绑 `/api/v1/stats/alarm-panel`。

### 17.3 验证

浏览器实测报警大屏：

| 区域 | 改造前 | 改造后 |
|---|---|---|
| 站场报警统计 | mock 随机数 | 报警数量 19 / 待确认 3 / 已确认 16，等级构成真实 |
| 线路报警统计 | mock 随机数 | 同上（19/3/16） |

首屏存在一次渲染时序差：线路区域首次截图仍是 0，约 2 秒后数据到达刷新为真实值，属异步请求正常表现。

### 17.4 其余区域接入（同日追加）

- `AlarmCategoryStats`：读 `alarm-panel` 的 `categories[{id,name,val1,val2}]`（按类型统计，val1=总量、val2=未关闭），类型编码在后端已转中文。
- `AlarmRankingStats` / `LineAlarmRankingStats`：新增 `GET /api/v1/stats/alarm-ranking?window=day|week|month|year`，按站点聚合返回 `{xAxis,series,total}`；同时修掉组件里写死的「1345」总量与错误的 Tab 映射（原 日/月/年，实际 Tab 是 日/周/月）。
- `LineAlarmHistoryTableStats`：直接读 `GET /api/v1/alarms?limit=8` 的 `items`，映射为 作业区/报警描述/时间/状态 四列，状态码转中文（active→未确认、closed→已关闭等）。

### 17.5 浏览器复验

| 区域 | 结果 |
|---|---|
| 站场报警统计 | 19 / 3 / 16 |
| 线路报警统计 | 19 / 3 / 16 |
| 站场报警分类 | 流量低 7｜1、温度高 5｜1、ESD 触发 3｜1、门禁异常 2｜0、硫化氢超标 1｜0、振动高 1｜0 |
| 站场报警排名 | 报警总量 19（原写死 1345） |
| 作业区报警考核 | 8 条真实报警，含站点、标题、时间、状态 |

### 17.6 仍待接入

`PipelineMap`（r-c）仍绑不存在的 `/api/bjgd/alarm/map/points`，需要新增「地图点位」接口后再接。

---

## 18. AI 报告与文档生成（2026-11-13 追加）

### 18.1 接口

- `GET /api/v1/reports/today?tenantId=&siteId=&from=&to=`：今日报警统计。
- `GET /api/v1/reports/daily?tenantId=&siteId=&from=&to=`：生产日报（比 today 多「后续关注与建议」章节）。
- `GET /api/v1/reports/export?type=today|daily&format=markdown|csv&tenantId=&siteId=&from=&to=`：导出成文产物。

查询参数：`tenantId` 默认 `local-bjgd`；`siteId` 可选；`from`/`to` 为 ISO 8601 可选窗口，缺省 `from=本地今日 00:00`、`to=当前时刻`。`type`/`format` 非法返回 `40001`。

### 18.2 返回结构

```json
{
  "meta": { "reportId": "...", "type": "daily", "tenantId": "local-bjgd", "siteId": null,
            "range": { "from": "...", "to": "..." }, "generatedAt": "...", "templateVersion": "report-v1" },
  "kpi": { "occurred": 300, "open": 109, "l1": 3, "pending": 25, "closed": 191,
           "ackAvgMinutes": 9.2, "yesterdayOccurred": 0, "deltaRatio": null },
  "bySite":  [{ "key": "...", "name": "永乐站", "value": 66, "ratio": 0.22 }],
  "byLevel": [{ "key": "L3", "name": "三级", "value": 150, "ratio": 0.5 }],
  "byType":  [{ "id": "FLOW_LOW", "name": "流量低", "val1": 87, "val2": 5, "ratio": 0.29 }],
  "openItems": [{ "id": "AL-...", "occurTime": "...", "site": "...", "asset": "...",
                  "typeName": "...", "level": "L1", "levelText": "一级", "status": "ack",
                  "statusText": "已确认", "title": "..." }],
  "risks": ["..."],
  "suggestions": ["..."],
  "sections": [{ "title": "运行概况", "paragraphs": ["..."] }],
  "tables": [{ "title": "类型分布", "columns": ["类型", "发生", "未关闭"], "rows": [["流量低", 87, 5]] }],
  "card": { "metrics": [], "definition": "", "range": "", "sources": [], "hits": 0, "generatedAt": "" },
  "disclaimer": "报告数字来自语义层口径卡，可下钻到明细条目；事实与推断分离，不替代现场判断。",
  "formats": { "markdown": "...", "csv": "..." }
}
```

### 18.3 口径与成文规则

- 取数全部走 `StatsService` 语义层（`summary` / `breakdown`），不拼业务 SQL；KPI 与大屏共用同一口径卡。
- `occurred`=发生总量；`open`=未关闭（非 `closed`/`false_positive`）；`l1`=一级未关闭；`pending`=待确认 `active`；`closed`=`occurred-open`（含误报闭环）；`ackAvgMinutes`=已确认平均确认时长。
- 成文为确定性规则：`risks`（一级未关闭 / 待确认 / 重复类型 ≥3）、`suggestions`（逐条派单 / 专项排查 / 误报回流）；模型仅参与后续润色，本服务内不调用大模型。
- Markdown：标题 + 口径引用块 + KPI 行 + sections + 有数据的 tables + 免责声明；CSV：未关闭清单明细，逗号 / 引号 / 换行转义。
- 空窗口显式成文（「本周期无分类报警」「本周期无标注遗留风险」）；事实与推断分离；导出受权限控制（接入鉴权后补齐）。
- 后续扩展：PDF / Word / Excel / 在线文档表格产物，以及处置复盘、专题分析两类模板。

### 18.4 实测（seed 窗口 2026-10-30 ~ 2026-11-07）

`occurred=300、open=109、l1=3、pending=25、closed=191、ackAvg=9.2`；站点 7、等级 4、类型 10；未关闭清单 10 条；risks 3 条规则触发；Markdown / CSV 导出均正常。

---

## 19. 强化样本五元组沉淀（2026-11-13 追加）

### 19.1 接口

- `POST /api/v1/ai/traces`：写入样本。
- `GET /api/v1/ai/traces?tenantId=&kind=&limit=`：列表（`limit` 夹在 1~200，默认 50）。
- `POST /api/v1/ai/traces/:id/review`：回填人工评审。

### 19.2 五元组与字段

上下文 `context`（结构化对象，JSON 存 `context_json`）/ AI 结论 `aiResult` / 人工最终结论 `humanResult` / 处置动作 `action` / 结果 `outcome`；另存 `modelVersion`、`toolVersion`、`eventId`、`kind`（`copilot` / `diagnosis` / `report`）、`status`（`pending` / `accepted` / `corrected` / `rejected`）、`createdAt`、`reviewedAt`。

### 19.3 安全约束

- 回流前必须脱敏评审；原始测点时序、台账明细、人名账号联系方式、未脱敏上下文 / 图纸、私有模型权重配置模板、未评审或冲突未裁决样本不入表（对应设计 §28.5 红线）。
- 样本默认只存本地；跨客户回流为单向、可关闭，经评审后再出域。

### 19.4 实测

POST 写入 `diagnosis` 样本 → GET 列表回显 `context` / `aiResult` / `eventId` → POST review 回填 `accepted` 与人工结论；非法 `kind` 返回 `40001`。

---

## 20. 前端 AI 数智员工组件（2026-11-13 追加）

前端目录 `apps/web/src/components/ai/`，与后端 §17 问答、§17 研判、§18 报告、§19 样本沉淀一一对应；类型与接口封装集中在 `ai-types.ts` / `ai-api.ts`。

### 20.1 组件清单

| 组件 | 角色 | 对接接口 | 说明 |
|---|---|---|---|
| `AiAssistantOverlay` | 全局浮层容器 | — | 挂在 `ScreenPage` 大屏画布内；汇总入口、面板、抽屉、确认弹窗；监听 `ssai:ai-diagnose` 事件 |
| `AiCopilotLauncher` | 悬浮入口 | — | 右下角头像按钮，点击展开/收起对话面板，可带未读角标 |
| `AiCopilotPanel` | 知识问答 / 智能问数面板 | `POST /v1/copilot/query`、`GET /v1/reports/export` | 双 Tab、建议问题轮转、回答含站点分布 breakdown 与追问 chips；底部「智能快报」导出今日统计 MD / 生产日报 MD / 未关闭清单 CSV |
| `AlarmAiDrawer` | 单条报警 AI 研判抽屉 | `GET /v1/alarms/:id/diagnosis` | 基本信息 / 研判结论（置信度降级标签）/ 根因排查 / 排查清单 / 影响面 / 处置 SOP / 相似案例 / 可执行动作 / 免责声明 |
| `AiActionConfirm` | 受控动作二次确认 | `POST /v1/alarms/:id/actions` | 执行人必填；原因（除确认外）、接收人（派单）、复核人（关闭/标误报）按动作条件展示；控制类动作提示必须走操作票 |
| `AlarmAiCell` | 行内 AI 研判入口 | — | 报警表行内小按钮，派发 `ssai:ai-diagnose` 事件 |
| `AiBriefCard` | 区域装配播报卡 | `GET /v1/ai/brief` | 可被页面装配的 region 组件：一句话头条 + 要点 + 重点一级报警 + 快报导出入口 |
| `AiAvatar` | 头像 | — | 确定性橙色渐变头像，不依赖外部图片资产 |

### 20.2 联动与约定

- 事件总线：`window.dispatchEvent(new CustomEvent('ssai:ai-diagnose', { detail: { alarmId } }))`；浮层监听后打开研判抽屉，页面内任意组件均可触发。
- 租户：`tenantId` 取 `screen` store 的 `project.tenantId`，兜底 `local-bjgd`，随请求透传后端。
- 样本回流：问答成功后写 `kind=copilot`，研判打开后写 `kind=diagnosis`（`eventId=alarmId`），非阻塞 try/catch，失败不阻断主流程；人工评审回填走 §19。
- 受控动作白名单：`ack 确认 / close 关闭 / shelve 搁置 / mark_false 标误报 / assign 派单`；开关阀、启停泵、复位 PLC 等控制类动作不在前端直连，后端 `requires_operation_ticket` 时弹窗提示走操作票。
- 注册：`core/component-registry.ts` 异步 `reg(...)` 注册；`components/registry.ts` 补装配目录元数据（`AiBriefCard` 为 ready region 组件，其余为 ready 浮层组件）。
- 主题：抽屉 / 确认弹窗挂载到 body，暗色主题走全局选择器（`.ai-diagnosis-drawer` / `.ai-action-dialog`），与既有 bjgd 弹窗一致。

### 20.3 实测

- `vue-tsc --noEmit` 0 报错；`/v1/ai/brief`、`/v1/copilot/query`、`/v1/alarms/:id/diagnosis`、`/v1/reports/export`（markdown / csv）均 `code:0`。
- 浏览器实测：悬浮入口与欢迎态渲染正常；问答返回正文 + 站点分布 + 追问 chips，copilot 样本已落库；研判抽屉各分区（结论 / 清单 / 影响面 / SOP / 相似案例 / 动作）渲染正常，深色主题在位。
- 动作确认弹窗已真机闭环：关闭/标误报显示复核人，派单显示接收人；空处置原因拦截「请填写处置原因」且不提交；10 分钟回滚窗口与审计提示在位。
- `AiBriefCard` 已接入报警大屏右栏首块（`r-r0`，绑定 `/v1/ai/brief`），头条 / 降噪要点 / 重点一级报警 / 导出按钮渲染正常。
- 待补：在线表格（飞书 sheet）产物、处置复盘 / 专题分析两类模板；审批 / 抑制 / 通知 / 调视频等扩展动作；seed 测点映射偏差修正。PDF / Word / Excel 已于 §21 落地。

### 20.4 项目级数智员工人格与口径（2026-12-03 追加）

数智员工不再使用全平台通用人格：同一套面板在 `forest / gas / chem` 项目中分别呈现不同标题、头像、欢迎语、页面级猜你问和处置口径。

**接口**

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/v1/copilot/query` | body `{question, tenantId, projectId, pageId}`；带 `projectId` 时优先走项目语义层 |

**人格与口径**

| 模板 | 标题 | 头像 | 关注对象 | 处置口径 |
| --- | --- | --- | --- | --- |
| `forest` | 林牧生态数智员工 | 🧑‍🌾 绿色 | 火险、卫星热点、巡护、畜牧、生态修复 | 视频 AI + 瞭望 + 卫星热点交叉复核，烟点转最近林班 |
| `gas` | 天然气数智员工 | 👷 蓝色 | 门站供气、进站压力、储罐液位、管网、安全报警 | 先核对压力流量与上下游，超压/可燃气超标先联锁切断 |
| `chem` | 化工园区数智员工 | 🧑‍🔬 琥珀 | 重大危险源、管廊、环保排放、能耗 | 先看 DCS 联锁与危险源，超标启动预案、疏散并联动切断 |

**数据来源**：`studio_project` 的 `pages_json / datasets_json`，按 `${pageId}:${dataset}` 取当前项目页面数据；无 `projectId` 时才回退中央 `site/alarm` 语义层。

**已覆盖意图**：能力介绍、处置流程、点位位置、趋势、排名最高/最低、构成占比、报警/未处理统计、KPI 指标、台账明细、页面态势摘要、项目快报（指标 + 待关注 + 趋势 + 处置建议）。

**前端**：`copilot-persona.ts` 存四套人格；`AiCopilotPanel` 标题、欢迎语、猜你问、消息头像、快报按钮全部随 `template/industry/projectName` 解析；`AiAssistantOverlay` 从 `screen` store 注入 `projectId/projectName/industry/template/pageId/pageTitle`。项目快报按钮直接向本项目提问，不再复用中央报警报表导出。

## 21. 报告多格式产物（PDF / Word / Excel，2026-11-26 追加）

### 21.1 二进制下载接口

- `GET /api/v1/reports/download?type=today|daily&format=pdf|docx|xlsx&tenantId=&siteId=&from=&to=`
- 直接写二进制流，不套 `{code,data}` 响应包：
  - `Content-Type`：`application/pdf` / `application/vnd.openxmlformats-officedocument.wordprocessingml.document` / `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
  - `Content-Disposition: attachment; filename="<ASCII 回退名>"; filename*=UTF-8''<中文名>`（同时兼容老浏览器与中文名）
  - `Content-Length`、`X-Report-Id`（同一次生成的报告 ID，便于与审计日志对账）
- 文本格式仍走 `GET /v1/reports/export`（markdown / csv，返回 JSON 内容字符串）；把 `pdf|docx|xlsx` 传给 export 会返回 `400` 并提示改用 download，避免两套入口混淆。
- 字体缺失时抛 `PDF_FONT_UNAVAILABLE`，控制器转 `400` 并给出配置指引，不静默降级成乱码。

### 21.2 三种格式的内容组织

| 格式 | 实现 | 结构 |
| --- | --- | --- |
| PDF | `pdfkit@0.21` | A4 / 48pt 边距；标题 + 统计口径 + 蓝色分隔线；KPI 六卡三列两行；章节标题带下划线；表格斑马表头 + 竖线 + 自动分页续头 |
| Word | `docx@9.16` | `heading1/2` 层级 + 正文段落；表格用 `Table`，表头 `DCE6F1` 底纹、`WidthType.PERCENTAGE 100` 自适应页宽；风险与建议用列表段落 |
| Excel | `xlsx@0.18.5` | 多 sheet：`概览 / 等级分布 / 类型分布 / 站点分布 / 未关闭清单`，`!cols` 预设列宽，概览页为 label-value 竖排 |

三者共用同一份 `ReportModel`（§18.2 的 meta / kpi / bySite / byLevel / byType / openItems / risks / suggestions / sections / tables），保证同一窗口、同一口径在不同载体上数字一致。

### 21.3 PDF 中文字体解析（关键坑）

候选顺序（`fontCandidates()`）：

1. 环境变量 `REPORT_PDF_FONT`（可配 `REPORT_PDF_FONT_FAMILY` 指定 TTC 里的 face）；
2. macOS 单 face：`/Library/Fonts/Arial Unicode.ttf`、`/System/Library/Fonts/Supplemental/Arial Unicode.ttf`；
3. Linux 单 face：`NotoSansCJKsc-Regular.otf`、`NotoSerifCJKsc-Regular.otf`（`opentype/noto` 与 `noto-cjk` 两处路径）；
4. TTC 兜底：`Songti.ttc`(STSongti-SC-Regular)、`Hiragino Sans GB.ttc`、`NotoSansCJK-Regular.ttc`、`uming.ttc`、`wqy-zenhei.ttc`。

**TTC 不能首选**：pdfkit → fontkit 对 TTC 多 face 集合取 face 时，字形索引与宽度表可能不匹配，实测 `Songti.ttc` 会把「，」渲染成撇号、「（）」渲染成波浪线，且每个标点前后多出空隙；同一文本换 `Arial Unicode.ttf`（单 face）完全正常。因此单 face 一律排在 TTC 之前，TTC 只在前者都缺失时兜底，并在 §21.6 记为已知风险。

其它编译期约束：
- 服务端 `tsconfig` 未开 `esModuleInterop`，pdfkit 为 `export =` 形态，必须 `import PDFDocument = require('pdfkit')`，否则运行时报 `not a constructor`。
- 未装 `@types/express`，控制器里用自定义最小 `FileResponse` 接口（`setHeader` / `end`）写流，不额外引依赖。

### 21.4 实测（seed 库，窗口 2026-10-30 ~ 2026-11-07）

| 场景 | 格式 | HTTP | 字节 | 产物结构 |
| --- | --- | --- | --- | --- |
| 生产日报 | pdf | 200 | 93,583 | 2 页，KPI 六卡规整、表头居中、竖线在位 |
| 生产日报 | docx | 200 | 11,926 | 178 段落 / 4 张表，标题与二级标题层级正确 |
| 生产日报 | xlsx | 200 | 28,848 | 5 个 sheet，未关闭清单 10 行明细 |
| 今日统计（空窗口） | pdf / docx / xlsx | 200 | 49,516 / 10,292 / 17,209 | 无数据时 KPI 全 0、无明细表，仅留免责说明 |

口径核对：发生 300、未关闭 109、一级未关闭 3、待确认 25、已关闭 191、平均确认时长 9.2 分钟；站点前三永乐 66 / 琉璃河 56 / 良乡 50；等级三级 150（50.0%）、四级 90（30.0%）、二级 51（17.0%）、一级 9（3.0%）。三种载体数字与 `GET /v1/reports/daily` 的 JSON 完全一致。

### 21.5 前端入口

新增 `ReportExportBar.vue`（`apps/web/src/components/ai/`），数智员工面板底部「智能快报」与大屏播报卡共用：

- `今日统计 ▾` / `生产日报 ▾` → 菜单含 `Markdown / PDF / Word / Excel`；
- `未关闭清单 CSV` 直出；
- 下载走 `downloadReportFile()`：`responseType: 'blob'`，文件名前端按类型 + 日期拼（响应拦截器只返回 `data`，拿不到响应头）；二进制出错时把错误 Blob 读回 JSON 取 `message` 展示。

实测：大屏播报卡点 `生产日报 → PDF` 触发真实下载 `~/Downloads/生产日报-20261126.pdf`（54,744 字节，`%PDF-1.3` 合法头）；浏览器对连续多文件下载有权限提示，属 Chrome 侧策略，非接口问题。

### 21.6 已知限制

- pdfkit 在中文标点附近的轻微字距空隙已随单 face 字体基本消除，但全角括号内仍略宽，属字体字形，未做逐字符字距微调。
- 处置复盘、专题分析两类模板已于 §22 实现；§27 规划的四类模板全部落地。
- 在线文档表格（飞书 sheet）产物未实现，当前仅本地文件。
- 生产 Linux 环境的字体落地方式待定：统一装 Noto CJK 单 face，或随包分发字体；未定前靠 `REPORT_PDF_FONT` 注入。

### 21.7 图表层：三类图 × 三种载体（2026-11-26 追加）

报告不只给表格，还把大屏里的图形视角带进产物：饼 / 条 / 折线三类，同一份数据走三种载体。

**数据模型 `ReportChart`**（`report-chart.ts`）

```
{ id, title, kind: 'pie' | 'bar' | 'line', unit, categories: string[], values: number[] }
```

由 `ReportService.charts()` 生成，与表格同源、不另算数字：

| 图 | 类型 | 数据来源 |
| --- | --- | --- |
| 等级分布 | 环形饼 | `byLevel`（三级/四级/二级/一级） |
| 站点分布（前 6） | 水平条 | `bySite` 取前 6 |
| 类型分布（前 6） | 水平条 | `byType` 按发生量取前 6 |
| 每日 / 每小时报警趋势 | 折线 | `StatsService.series('alarm_count', interval)`；窗口 >26h 走按日，否则按小时；点数 <2 不出图 |

**PDF（矢量）**：pdfkit 直绘，缩放不糊。扇形用 `doc.path(svgPath)` 画弧——@types/pdfkit 未声明 `arc`，直接调会编译失败。版式：章节内 500pt 宽，饼 150pt 高、条 160pt 高、折线 124pt 高；「图表」标题与第一张图强制同页，避免标题孤零零留在上一页底部。Y 轴上限取 5 的整数倍（46 → 50），刻度 50/40/30/20/10，0 刻度不标数字以免压住 X 轴首标签。

**Word（位图）**：Word 不能内嵌矢量图，所以复用同一套绘制代码渲染成单页 PDF，再转 PNG 插入：

- 转换器探测顺序：macOS 内置 `sips -s format png` → Linux `pdftoppm -png -singlefile`；
- 画布 1000 宽、高度按图类型自适应（饼 400 / 条 `96 + 6×42` / 折线 340），插入宽度 600px、高按原比例换算；
- 两个转换器都不可用时降级为「分类 + 数值 + █ 文本条」表格，报告照常生成，不阻断。

**Excel（数据 + 文本条）**：SheetJS 社区版只能写数据、写不了原生图表对象，因此：

- 各分布工作表补「图形」列，用 `█` 方块长度体现相对大小（不依赖字体，跨 Excel / WPS / Numbers 都显示）；
- 新增「图表数据」工作表，按图分块列出分类与数值，用户在 Excel 里选中区域即可一键插入柱形 / 折线 / 饼图；
- 概览页加一行说明，指向该工作表。

**实测（窗口 2026-10-30 ~ 2026-11-07）**

- PDF 4 页：第 1 页文字与 KPI，第 2 页 4 张图完整排布无重叠，第 3–4 页分布表与未关闭清单；文件 97,359 B。
- Word：内嵌 4 张 PNG（`word/media/image1~4.png`，1000×400 / 1000×348 / 1000×348 / 1000×340），插入尺寸 600×240 / 600×209 / 600×209 / 600×204，文件 76,016 B。
- Excel：6 个工作表（概览 / 等级分布 / 类型分布 / 站点分布 / 未关闭清单 / 图表数据），站点分布首行图形列 `██████████████`，文件 34,256 B。
- 空窗口「今日统计」：无任何图表数据时不输出「图表」章节，避免空图形框。

---

## 22. 处置复盘与专题分析（§27 四类模板的后两类）

`ReportType` 从两值扩到四值：`today | daily | review | topic`。四类共用同一套 `compose()` 收口生成 `meta / markdown / csv`，差异只在取数与成文口径，因此三种载体（PDF / Word / Excel）与 JSON 端点自动获得同样能力。

### 22.1 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/reports/review` | 处置复盘（JSON），参数 `tenantId`、可选 `siteId / from / to` |
| GET | `/v1/reports/topic` | 专题分析（JSON），参数同上 |
| GET | `/v1/reports/download?type=review\|topic&format=pdf\|docx\|xlsx` | 三载体下载 |
| GET | `/v1/reports/export?type=review\|topic&format=markdown\|csv` | 文本导出 |

`type` 统一经 `assertReportType()` 校验，非法值返回 400 并列出四个合法值；窗口缺省为「近 7 天」（`to` 缺省取请求时刻，`from` 缺省 `to - 7d`）。

### 22.2 口径（确定性规则，不调模型）

**处置复盘**以闭环质量为主线，取数与口径：

| 指标 | 口径 |
| --- | --- |
| 发生量 / 未关闭 | `event_type='alarm'` 且 `occur_time` 落在窗口；未关闭 = `status NOT IN ('closed','false_positive')`（含 active / ack / shelved） |
| 一级未关闭 | 同上再叠加 `level='L1'` |
| 平均确认时长 | `AVG((ack_time - occur_time) × 1440)` 分钟，仅取 `ack_time` 非空 |
| 平均关闭时长 | `AVG((close_time - occur_time) × 1440)` 分钟，仅取 `close_time` 非空 |
| 时长分档 | 固定四档 `1 小时内 / 1-4 小时 / 4-24 小时 / 超过 24 小时`，由 SQL `CASE` 归桶、JS 按常量顺序排列，避免桶序随数据漂移 |
| 典型案例 | 同一窗口内按闭环耗时取最快与最慢各 1 条，带编号、站点、类型、等级与起止时刻 |
| 动作审计 | `action_log` 按 `tenant_id + executed_at` 过滤后按 `action` 分组计数；无记录时文案直接说明「暂无受控动作记录」，不伪造 |

**专题分析**的选题是确定性规则：同一窗口内按 `type_code` 分组取发生量最大的类型作为专题对象；窗口内无数据时输出「暂无专题可分析」而不是报错或空表。选定后围绕该类型单独取：状态分布、平均确认时长、按日趋势、站点前 6、等级分布、最近 6 条明细。

### 22.3 结构

| 报告 | sections | tables | charts |
| --- | --- | --- | --- |
| 处置复盘 | 复盘概况 / 处置效率 / 典型案例 / 问题与改进 | 处置结果分布、处置时长分档、受控动作审计（有则列）、未关闭积压（有则列） | 处置结果构成（饼）、处置时长分档（条）、每日闭环量（折线） |
| 专题分析 | 选题说明 / 发生态势 / 分布特征 / 处置情况 / 结论与建议 | 站点分布、等级分布、典型明细（最近 6 条） | 该类型每日趋势（折线）、站点分布（条）、等级构成（饼，≥2 档才出） |

图表沿用 §21.7 的 `ReportChart` 与三载体渲染，不另写一套。等级只有单一档位时不画饼图（单色饼无信息量）。

### 22.4 实测（seed 库，窗口 2026-10-30 ~ 2026-11-07）

| 报告 | JSON | PDF | Word | Excel |
| --- | --- | --- | --- | --- |
| 处置复盘 | 200 / 12,127 B | 200 / 87,717 B，3 页 | 200 / 68,636 B，4 表 + 3 图 | 200 / 31,295 B |
| 专题分析 | 200 / 10,580 B | 200 / 88,882 B，2 页 | 200 / 38,446 B，3 表 + 2 图 | 200 / 27,149 B |

口径核对（与 sqlite 直查逐项一致）：

- 复盘：发生 300、未关闭 109（active 25 + ack 79 + shelved 5）、一级未关闭 3、已关闭 181、误报 10、平均确认 9.2 分钟、平均关闭 80.7 分钟；分档 63 / 118 / 0 / 0；最快闭环 0.3 小时、最慢 2.3 小时。
- 专题：共 300 条，`FLOW_LOW`（流量低）87 条占 29.0% 居首；该类型已闭环 55、误报 3、未关闭 29、平均确认 9.2 分钟；站点亦庄 18 / 永乐 16 / 采气四厂 13 / 琉璃河 12 / 良乡 11 / 衙门口 9，前三合计 54.0%。

空窗口（不传 `from/to`，即"今天"）两类型均正常出文：复盘 PDF 59,869 B、专题 PDF 37,522 B，KPI 全 0、无图表章节，复盘以「本周期无已关闭报警样本」说明数据不足，专题输出「本周期无报警数据，暂无专题可分析」。

### 22.5 本轮修掉的四处版式问题

1. **图表标题孤页**：原判断 `doc.y + 26 + 图高 > bottom` 时换页，但标题实际占位约 34pt（12pt 行高 + 4 + 8 间距），且首图在循环里又做了一次判断，导致「图表」标题留在上一页底部、图整体翻页。改为章节开头按「标题 34 + 图标题 14 + 图高 + 余量 10」整块预留，并用 `firstChart` 标记让首图跳过二次判断。
2. **时间戳不可读**：meta 原样输出 `2026-10-30T08:00:00.000+08:00`。`compose()` 现在统一格式化为 `2026-10-30 08:00`；`generatedAt` 改用真实生成时刻（`new Date()`），不再取窗口上界。
3. **宽表折行**：7 列的「未关闭积压」等分列宽 69pt，编号与时间被折成 2–3 行。`ReportTable` 新增可选 `widths`（列宽权重，仅 PDF 生效，缺省等分），复盘未关闭表设 `[1.5, 1.05, 1.0, 1.05, 0.95, 0.55, 0.6]`；同时 `OpenItem` 增 `occurTimeText`（`YYYY-MM-DD HH:mm`），表格统一用它，`occurTime` 仍保留原始 ISO 供精确解析。
4. **0 值条形像有值**：水平条对 0 值原会画 1px 彩线。改为 `v > 0` 才画填充条，0 值只留底槽。

### 22.6 前端入口

`ReportExportBar.vue` 的按钮组从 2 项扩到 4 项：`今日统计 / 生产日报 / 处置复盘 / 专题分析`，各带 `Markdown / PDF / Word / Excel`，`未关闭清单 CSV` 保持直出。按钮 `title` 给出一句话口径提示（如「闭环质量：时长分档、长尾案例与审计」）。`ai-api.ts` 导出 `ReportKind = 'today' | 'daily' | 'review' | 'topic'`，文件名按类型映射（今日报警统计 / 生产日报 / 报警处置复盘 / 报警专题分析）。

真机实测（`localhost:5173`，报警大屏 → 数智员工浮层 → 智能快报）：

- `处置复盘 → PDF`：`~/Downloads/报警处置复盘-20261126.pdf`，59,869 B；抓包 `type=review&format=pdf`。
- 刷新后 `专题分析 → PDF`：`~/Downloads/报警专题分析-20261126.pdf`，37,873 B。

连续第二次下载仍会触发 Chrome `multiple_downloads` 权限提示（站点级策略），刷新页面后单次下载正常；该限制与 §21.6 一致，非接口问题。

---

## 23. 大屏面板标题去重（2026-11-26）

现象：每个模块出现两个标题头——外层统一的 `panel-title`（配置里的 `region.title`）+ 组件内部自带标题（`PanelHeader` 的「站场报警统计 ⋮⋮⋮ 日 周 月」、`AiBriefCard` 的「AI 智能快报」）。

规则：组件自己画了标题栏时，外层不再渲染标题，避免重复。

- 判定不靠配置开关：装配配置里的 `title` 保留（导出、无障碍、搜索仍要用），只做视觉去重。
- 实现 `core/panel-title.ts` 的 `hideDuplicatePanelTitle(moduleId)`：模块 `@vue:mounted` 后查 `.panel[data-module]` 下的 `.panel-body`，若含 `.panel-header` 或 `[data-self-title]`，给 panel 加 `has-own-title`；样式 `.panel.has-own-title > .panel-title { display: none; }`。
- 三处渲染路径同步接入：`ScreenPage`（大屏运行）、`PreviewScreen`（装配预览）、`ScreenMainInner`（经典大屏内嵌容器）；`AiBriefCard` 根节点标 `data-self-title="true"`。
- 仅视觉隐藏，DOM 与外层标题文案仍在，编辑布局/无障碍不受影响。

实测（报警大屏 8 个 region）：7 个业务面板 `has-own-title=true` 且外层标题 `display:none`，地图区 `r-c` 本就无外层标题；页面只剩组件自带标题（含日/周/月切换），截图比对无重复。


## 24. 大屏视觉规范 v2（2026-11-27）

目标：AI 装配出来的大屏「先好看，再谈功能」。把散落在组件里的字号、间距、描边、用色收敛成一套可复用的视觉层。

### 24.1 设计 token

| 维度 | 取值 | 说明 |
|---|---|---|
| 画布 | 1920×1080（含 56px 头部） | 所有页面以设计稿为基准 |
| 主色 | `#4fd4ff` | 唯一重音色，用于标题光条、选中态、主 KPI |
| 次色 | `#2f7dff` | 渐变收尾，不做大面积铺色 |
| 警示 | `#ffb020` | 待确认、二级 |
| 危险 | `#ff5a6e` | 一级 |
| 面板底 | `linear-gradient(180deg,#0f2646e0,#071428d1)` | 半透明，透出底图 |
| 描边 | `1px rgba(72,158,255,.22)` | 只描一圈，不再叠内发光 |
| 圆角 | 面板 10 / 标签 6 | |
| 间距 | 面板间 16，内容 12 | 4pt 基数 |
| 标题 | 15px / 600 / 字距 .5 | 取消优设标题黑与 2px 黑阴影 |
| 数字 | 22px / 600 / tabular-nums | 单位 11px 次要色 `#7e99ba` |

### 24.2 面板骨架

- 标题栏固定 40px：左侧 3px 渐变光条 + 标题 + 右侧操作区（日/周/月）。
- 组件自带 `PanelHeader` 时，外层 `.panel` 内的 `.panel-container` 透明化（无底、无描边），只由外层提供一层视觉，避免双层描边发闷。
- 内容区统一 `padding: 10px 12px 12px`，不再用 `margin-top` 制造标题与内容的断层。

### 24.3 画布等比适配（scale-fit）

问题：原来画布 100%×100% 百分比自适应，窗口越高面板被拉得越胖，模块内容按固定尺寸绘制，下方留大片空白；窄窗口则被压扁，看起来「整页左移」。

做法：
- `.scale-canvas` 固定 1920×1080，`ScreenHeader` 一并放进画布内。
- `ResizeObserver` 量可用区域，`scale = min(w/1920, h/1080)`，用 CSS `zoom` 而非 `transform`（矢量重排，文字不发糊），并居中。
- 任何窗口都看到完整、比例正确的一屏；不足处留边，超出按比例缩小，不再挤压或拉伸。

### 24.4 顶栏与导航

- 大屏头部：18px/600 白字 + 18px 渐变方块 logo；菜单 13px/500、字距 0、选中用 14% 透明蓝底 + 2px 底部短线；去掉三色渐变字与强发光。
- 工作台导航（App.vue）：46px 深色条，tab 13px、圆角 6、间距 4，选中淡蓝底，解决「对话装配/工作台」竖排折行。

### 24.5 图表与色彩

- 报警等级色降低饱和度：`#ff5a6e / #ffa53d / #ffcf5c / #4fd4ff`，替换原先纯红/橙/黄/青。
- KPI 三项 `space-between` 等分，`white-space: nowrap` 防止「报警数量」被压成竖排单字。
- 主数字与单位拉开层级（22 vs 11），不再出现「0 条」与标签同重。

### 24.6 落地与边界

- 公共层改动（`App.vue`、`ScreenHeader.vue`、`ScreenPage.vue`、`PreviewScreen.vue`、`ScreenMainInner.vue`、`core/layout-presets.ts`）随仓库发布，提交 `617ca1b`。
- `assets/bjgd/components/*` 属内部客户资产，按既有约定 gitignore，不入 GitHub；样式改动仅在本机/客户环境生效。
- 布局默认间距改为 `gap 16 / padding 14`；报警页 `configs.json` 同步（需重启后端生效）。
- 演示数据：本地 `event` 表时间整体 +21 天（`app.db.bak-20261127` 已备份），使「今日」有 10 条、本周 291 条，便于视觉验收。

### 24.7 图表主题、卡片密度、空态（2026-11-27 第二批）

**图表统一主题**
- 新增 `core/chart-theme.ts`，注册 `ssai-dark`：字体 PingFang SC、轴标签 11px `#8ea9c9`、分割线 10% 蓝、图例 8px 圆点、tooltip 深底蓝边、系列色板 `#4fd4ff / #5b8cff / #2ee5a0 / #ffb020 / #ff5a6e / #9b8cff`。
- 12 个图表初始化（8 个 bjgd 业务组件 + 4 个公共图表）统一改为 `echarts.init(el, 'ssai-dark')`，入口 `main.ts` 一行注册。
- 组件内只保留与业务相关的特殊样式（渐变柱、环形中心文字），其余字号/轴/图例由主题兜底。

**分类卡片密度**
- 原结构：水波底座图 + 名称 + 上下两行数值，卡片 85px 高、利用率低。
- 新结构：卡片化（底 `rgba(28,62,108,.55)` 渐变、1px 淡蓝边、圆角 8、hover 提亮），名称 12.5px 次要色在上，数值在下单行；主值 22px/600 蓝、副值 18px/600 琥珀、单位 10px。
- 关闭 `img_报警底座.png`（`display:none`），避免底图与卡片双重装饰。
- 网格 4 列 × 2 行 `minmax(0,1fr)`，容器 `height:100%`，卡片随面板高度撑满，不再下半屏留白。

**空态**
- `chart-theme.ts` 导出 `emptyChartOption(hint)`：居中 12px 灰字 + 隐藏坐标轴，替代灰环/空图。
- 已接入：站场/线路报警统计（按 `summary.total`）、站场/线路报警排名（按 `xAxis/series` 是否有数据）。文案统一「当前时间范围暂无报警 / 暂无排名数据」。

验证：1:1 截图（画布 zoom=1）比对标题栏、KPI、环形图、分类卡片；分类 5 类时卡片撑满面板高度，第二行空位由面板底色承接。

### 24.8 表格与排名图收敛（第三批，2026-11-27）

**深色表格（PanelTableBox）**
- 描边 `rgb(110 166 255 / .45)` → `.14`，表头由强蓝左右渐变改为上下 55%→35% 深蓝渐变并强制 `background-color: transparent`，不再透着白底发灰。
- 表头字 `#cfdff5` / 11.5px / 500；单元格 11.5px、`tabular-nums`、padding 6px；斑马纹由 30% 蓝块改为 3% 白，避免整屏蓝色过载。
- 该组件被 9 个业务表格复用，改一处全部生效。

**考核表列宽**
- “作业区”64px、“报警时间”100px、“状态”56px，描述列自适应剩余宽度；状态列文案由“报警状态”缩为“状态”，4 列在 530px 面板内不再挤压。

**排名图（站场 / 线路）**
- 标题缩短为「站场报警排名」「线路报警排名」，去掉“年度下发…报警情况/报警排行”这类长句。
- 柱体颜色由橙红/亮蓝改为湖蓝 `#4fd4ff → #2f7dff` 渐变，柱宽 12→16、圆角 4。
- 去掉 y 轴悬浮的「条     」名称文字（单位已在左上汇总处），轴标签 11px `#8ea9c9`、去斜体；分割线 10% 蓝虚线。
- 容器补 `height:100%`：此前 `flex:1` 在 PanelHeader 的 block 级 body 内不生效，图表高度为 0，整块面板空着；现在图表撑满面板。

## 25. Element Plus 深色皮肤与主题联动（2026-11-27）

问题：大屏是深色，但 Element Plus 的日期面板、下拉浮层、对话框仍是白底，一块块白斑；同时主题只能换背景，主色/图表/图标不跟随。

### 25.1 深色皮肤

- 入口引入 `element-plus/theme-chalk/dark/css-vars.css`，`main.ts` 给 `html` 打 `dark` 类。
- 新增 `styles/element-dark.css` 覆盖变量：底色 `#0b1d36 / #0f2646`，文本 `#e6f1ff / #c8dcf2 / #8ea9c9`，描边 `rgba(79,160,255,.24)`，遮罩 `rgba(3,9,20,.72)`。
- 显式覆盖 `el-picker-panel`、`el-select__popper`、`el-dropdown__popper`、`el-dialog`、`el-drawer`、`el-message`、`el-input__wrapper`：深底 + 淡蓝描边 + 阴影，箭头 `::before` 同步改色。
- 验证：日期面板背景 `rgb(15,38,70)`、下拉浮层同色；原先白底弹层消失。

### 25.2 主题 → Element / 图表 / 强调色

- `ThemeManager.apply()` 新增：`--el-color-primary(-light-3/-dark-2)` 取主题 `primary`，表单、选中态、按钮随主题变。
- `applyChartTheme(palette)` 从 `chart-theme.ts` 导出，换肤时按主题 `chartPalette` 重新注册 `ssai-dark`，页面重建后图表取新色板。
- 关键强调色改为 `var(--accent, 兜底)`：面板标题 3px 光条、顶栏 logo、菜单选中下划线、KPI 主数字、标题光晕。没有主题时仍回落到现在的湖蓝。
- `SvgIcon` 默认 `color: inherit`，放在任何带 `color` 的容器里即自动继承主题色，无需逐个改 svg。

### 25.3 主题库

已有 13 套预设：`pipeline-blue / tech-blue / emerald-tech / aurora-purple / city-blue / traffic-blue / water-cyan / agri-green / iot-cyan / power-amber / factory-steel / gov-gold / night-black`。深黑对应 `night-black`（深空黑 Pro，圆角 3、7 色板）。切换方式：页面配置 `theme` 字段填预设 key。

> 说明：当前业务组件按深色底设计，浅色（白底）主题会导致白字白底，暂不提供纯浅色预设；需要浅色需同步改组件文字与面板底，属于单独一条工作线。

### 25.4 细节修正

- 图表 `grid`：`top 18 / bottom 22`，柱状图 x 轴标签不再贴面板底边。
- `AiBriefCard` 内容 `padding: 12px 14px 16px`，底部四个导出按钮不再压边。

---

## 26 对话装配预览（2026-11-27）

### 26.1 现象

装配页（`/assemble`）左侧预览区宽高比与设计稿不一致（宽屏约 1484×1020），每个面板只剩约 100px 高：KPI 行贴着底边、分类卡片只露半行数值、排名图不出现、考核表只剩表头、AI 快报只露一行。用户反馈为「对话装配页面显示有问题」。

### 26.2 根因（两处叠加）

1. **缩放分支写死**：`PreviewScreen.vue` 声明了 scale-fit 的 ref 与注释，但模板把 `.scale-box` / `.scale-canvas` 直接写成 `is-native`，CSS 强制 `width/height:100% !important` 与 `transform:none !important`，等比缩放实际从未生效。容器 1484×1020 时面板按百分比横向铺开、纵向被压。
2. **自由定位模块被错误归组**：该页 region 各自带 `options.bounds`（`r-l1 y1.17 h31.35`、`r-l2 y33.98`、`r-l3 y66.8`），本应各占 31.35% 高。`groups` 计算却把同 zone 的 3 个模块合并成一个组框，组高取首个模块的 31.35%（339px），组内 `.panel{flex:1 1 0}` 均分 → 每个面板只有 **103px**。

### 26.3 修复

- 固定 **1920×1080 设计画布**：`ResizeObserver` 量 `.scale-box`，`zoom = min(w/1920, h/1080)`，`left/top` 居中，与 `ScreenPage` 同一算法（用 `zoom` 而非 `transform`，不做无谓位图缩放）。
- **自由定位模式不归组**：检测到同 zone 多模块且首模块为 `position:absolute` + 百分比 `left` 时，逐个模块各自成组、用自身 `zoneStyle` 定位；容器型（grid/overlay）布局仍按 zone 归组堆叠。
- 移除画布内重复的预览标题条（装配页顶部已有页面名与「实时预览」标识，缩略后仅剩 9px 空带属噪音）。
- `AssemblePage` 窄窗（`max-width:1180px`）改为上下排列，右侧对话区不再以 420px 固定宽度把预览挤到不可读。

### 26.4 实测

- 454×620 视口：`.preview-wrap` 428×271、`zoom 0.2146`、面板 **525×334**，左 3 / 中地图 / 右 3 / 底部排名 7 个模块内容完整。
- 宽屏按 1484×1020 推算 `zoom≈0.773`、画布高 835，上下留白，比例与主大屏一致。
- 回归主大屏 `#/`：`zoom 0.2365`、面板 530×321，未受影响。
- `vue-tsc --noEmit` 0 报错。

---

## 27 工作台统一深色化（2026-11-27）

### 27.1 现象

工作台（`#/workbench`）整体是浅灰白底（`#f4f6fa` + 白卡片 + 深字），但全局已引入 Element Plus 深色皮肤，文本变量被改成浅色 → 浅底浅字，七个页签的内容（尤其⑦行业模板库）几乎不可读：文字淡到看不见、卡片没有边界、整页像一堆裸文本。

### 27.2 结构性问题

`WorkbenchPage.vue` 的 `<style scoped>` 在文件第 749 行就闭合了，**行业模板库（`.tpl-*`）整段 CSS 掉在 `<style>` 块外面**，既没有作用域也不会被编译，所以模板库这一页等于完全没有样式。

### 27.3 修复

- 合并两段样式到一个 `<style scoped>` 块（补回闭合标签），模板库样式重新生效。
- 全套改深色工业风，与大屏同一套 token：底色 `radial-gradient(#0c2a4d → #071527 → #040c17)`，卡片 `linear-gradient(rgba(17,42,76,.92), rgba(8,22,42,.88))` + `1px rgba(72,158,255,.18)` 描边 + 10 圆角；文字三级 `#e6f1ff / #9fb6cf / #7e94ad`；强调色取 `var(--accent, #4fd4ff)`。
- Element 组件随主题：`el-tabs` 页签文字/激活条/底部分隔线、`el-textarea` 代码框、`el-button` 全部走深色。
- 页签压缩到 12.5px / 左右 12px，七个长标题在 1440 宽内不再溢出。
- 窄窗（≤1180px）：模板库「列表 + 详情」上下排，工程配置两栏堆叠，卡片按 200px 最小列自适应。

### 27.4 顺带修掉的两个预览缺陷

- **布局预览四个区全叠在一起**：`resolveLayoutSpec(page.layoutSpec)` 传参错位（把 spec 当成了模板 key），实际落到默认单列预设（`1fr` + gap 0），四个 zone 全部落在 `1/1`。改为 `resolveLayoutSpec(page.layout, page.layoutSpec)`。
- **浮层预设没有还原**：`screen-main` 的四个 zone 是 `position: overlay`（center 铺满、左右 27.6%、底部 44.8%/left 27.6%），预览却一律套 `gridArea`。新增 `zonePreviewStyle()`：overlay 走 anchor 绝对定位，容器型预设才走 `grid-area`；画布补 `position: relative`。现在预览能正确看出「地图铺底 + 左右下浮层」的比例。

### 27.5 实测

- ⑦ 行业模板库：16 张模板卡片深色可读，标签「交通/traffic/智慧交通」为蓝底青字胶囊，选中态青色描边。
- ② 布局设计：预览区左/中/右/底四块比例正确（left≈27.6%、bottom≈44.8% 居中）。
- ①③④⑤⑥ 页签文字、按钮、代码框均为深色主题，无白底残留。
- `vue-tsc --noEmit` 0 报错。

---

## 28 行业模板扩展 · 一键创建修复 · 全局换肤（2026-11-27）

### 28.1 一键创建点了没反应（实际已创建）

`createFromTpl()` 用 `if (!r.ok) throw new Error(r.message)` 判断成功，但后端 `POST /api/configs/pages/:projectId` 成功返回的是 `{ id: 'projectId:pageId' }`，没有 `ok` 字段 → `!undefined` 为 `true`，被判为失败：项目已经写进配置，界面却弹「创建失败：undefined」，也不跳预览。用户连续点三次就多出三个空项目。

修复：改为校验 `id`（`!detail?.id && detail?.ok === false` 才抛错）；跳转 URL 补 `pageId`（之前只带 `projectId`，打开后取不到页面）。同时清理了此前误建的 4 条 `proj-power-factory-*` 记录（`configs.json.bak-20261127` 有备份）。

### 28.2 模板库 16 → 24

新增 8 个行业（`chemical / mine / port / airport / rail / env / new-energy / corridor`），用紧凑 seed + `buildIndustryTemplate()` 统一生成 8 区骨架（左三 / 中 GIS / 右三 / 底），组件与绑定契约与既有模板完全一致：

- 智慧化工（装置负荷、罐区液位、报警分级）
- 智慧矿山（井下人数、瓦斯、采掘面、人员定位）
- 智慧港口（泊位计划、岸桥场桥、集卡调度）
- 智慧机场（航班正常性、延误原因、行李分拣）
- 智慧轨道（在线列车、正点率、车站客流）
- 智慧环保（AQI/PM2.5、污染源超标、监测站）
- 智慧新能源（风光储出力、SOC、弃风率）
- 智慧管廊（舱室环境、入侵告警、巡检）

工作台模板页文案改为动态数量，不再写死「17 大行业」。

### 28.3 全局换肤（顶栏「主题」下拉）

13 套预设（`pipeline-blue / tech-blue / emerald-tech / aurora-purple / city-blue / traffic-blue / water-cyan / agri-green / iot-cyan / power-amber / factory-steel / gov-gold / night-black`）。

- `theme-presets.ts` 增加 `getThemeOverride / setThemeOverride / resolveEffectiveTheme / listThemeOptions`，选择存 localStorage（`ssai.theme.override`）。
- 顶栏右侧加主题下拉：「跟随页面」（用 `page.theme`）或强制某套；切换后 `themeManager.apply()` 立即写 CSS 变量，大屏页与装配预览都通过 `resolveEffectiveTheme()` 取主题，`ssai:theme-reset` 事件用于清空覆盖后回落到页面主题。
- 新增 token：`--panel-surface-top / --panel-surface-bottom / --panel-border / --bg-image-base`；`PanelHeader .panel-container` 的面板底与描边改读变量，`ScreenPage .screen-main` 的底层渐变改读 `--bg-image-base`（纯色/渐变都合法，避免 background-image 非法被丢弃）。
- Element Plus 主色、图表色板、标题光条、图标颜色此前已联动（§25）。

### 28.4 实测

- 一键创建「电力工厂」→ 提示「项目已创建：proj-power-factory-xxxx，正在打开大屏预览」并新开页签（带 pageId 可直接出图）。
- 模板接口返回 24 条。
- 切「深空黑 Pro」：页面底 `#02060F`、面板更黑、Element 主色 `#6FA8FF`；切「翡翠绿」：页面底变深绿渐变、强调色 `#3DF0C4`；切回「科技蓝」恢复。
- `vue-tsc` 0 报错。

### 28.5 尚未穿透的部分

图表（ECharts 实例在 init 时取色）与各行业写死色值的业务组件（KPI 数字、表头渐变、柱色）不会随主题即时重绘，需要「重建实例 / 改读变量」才能完全换肤，作为下一步。

---

## 29 换肤穿透：图表 · 面板 · 业务色（2026-11-27）

§28 只做到页面底/面板底/Element 跟随，图表与业务组件里写死的色值不会动。本节补齐。

### 29.1 ECharts 实例跟随

ECharts 只在 `init` 时读主题，切主题不重绘。做法：

- `chart-theme.ts` 新增 `rethemeExistingCharts(palette)`：遍历容器用 `echarts.getInstanceByDom` 找实例，`setOption({ color })` 增量换色，**不 dispose**（保住 tooltip formatter、交互状态与动画）。
- `themeManager.apply()` 末尾在下一帧调用，并派发 `ssai:theme-applied` 事件。
- 渐变柱色（站场/线路报警排名的 `LinearGradient`）无法用 CSS 变量，改为在 `buildChartOption()` 里用 `getComputedStyle` 读 `--accent / --primary`；两个排名组件监听 `ssai:theme-applied` 后 `setOption(option, true)` 重建。

### 29.2 面板与业务色改读变量

新增/使用 token：`--panel-surface-top / --panel-surface-bottom / --panel-border / --accent / --primary / --warning / --danger / --success`。

- `ScreenHeader`：头部底、左侧光带、指示条改读变量；翡翠绿主题下头部变墨绿，深空黑下近黑。
- `AlarmCategoryStats`：卡片底用 `color-mix(var(--accent) 14%/5%, transparent)`，主值 `var(--accent)`、副值 `var(--warning)`；切换后卡片带主题色调。
- `PanelTableBox`：表头渐变改 `color-mix(var(--accent) 22%/7%)`，吸顶行底色用 `--panel-surface-bottom`。
- 告警等级色（`LEVEL_COLORS`：红/橙/黄/蓝）保持语义固定，不随主题变化——这是安全语义，不应被换肤改写。

### 29.3 实测（1:1 与整屏）

- 翡翠绿：页面底深绿、头部墨绿、面板暗绿、分类卡墨绿+绿数值、排名柱转绿、环形图之外的折线/柱系列转绿。
- 深空黑：页面底 `#02060F`、头部近黑、面板更黑、柱色转浅蓝 `#9EE8FF`、Element 主色 `#6FA8FF`。
- 切回科技蓝恢复原色，图表无残留旧色。
- `vue-tsc` 0 报错。


## 30. 平台自身页面接入主题（对话装配页 / 工作台）

目标：大屏之外，平台自己的页面也不能是"浅色孤岛"。装配页外壳、右侧对话面板、工作台背景与卡片统一改读主题 token。

### 30.1 对话装配页（AssemblePage + AgentChatPanel）

`AgentChatPanel.vue` 原本是白底浅色一套（`#fff` 面板、`#f7f9fc` 头部、`#fbfcfe` 消息区、`#1b7be6` 蓝色气泡），放在深色大屏旁边明显割裂。重写 `<style scoped>` 为深色工业风：

| 元素 | 原值 | 现值 |
|---|---|---|
| 面板底 / 描边 | `#fff` / `#e4e9f0` | `var(--panel-surface-top)` / `var(--panel-border)` |
| 头部底 / 文字 | `#f7f9fc` / `#1f2d3d` | `rgba(8,24,46,.72)` / `var(--text-color)` |
| 消息区底 | `#fbfcfe` | `rgba(6,16,32,.55)` |
| 用户气泡 | `#1b7be6` | `var(--primary)` |
| 机器人气泡 | `#fff` + 描边 | `rgba(15,38,70,.92)` + `rgba(79,160,255,.18)` |
| 轨迹块 / 名称标签 | `#f4f8ff` / `#e8f0fd` | `rgba(79,160,255,.06)` / `rgba(79,160,255,.14)` |
| 布局按钮 | `#f7f9fc` / `#2f6db5` | `rgba(79,160,255,.08)` / `#9fc0ec` |
| active 按钮 / 在线点 | `#1b7be6` / `#3ad6f6` | `var(--primary)` / `var(--accent)` |

`AssemblePage.vue` 外壳：`.assemble` 由 `#eef2f7` → `var(--bg)`，`.preview-wrap` / `.is-fullscreen` 的 `#0a1a33` → `var(--bg)`，`.badge` / `.key` 浅色底改半透明主题色。

### 30.2 工作台（WorkbenchPage）

- `.workbench` 背景由写死 `radial-gradient(#0c2a4d…)` 改为 `background: var(--bg)` + `background-image: var(--bg-image-base)`，保留一层主题推导的底色图像。
- 5 处卡片渐变（`.panel-card` / `.tpl-card` 等）由固定 `rgba(17,42,76,.9)` → `var(--panel-surface-top)`、`rgba(8,22,42,.86)` → `var(--panel-surface-bottom)`，切到深空黑时卡片同步转黑，切到翡翠绿时同步转墨绿。

### 30.3 实测

- 装配页：默认科技蓝（跟随页面）为深蓝壳 + 深色对话面板；切翡翠绿外壳与气泡转绿；切深空黑整屏近黑，白色标题对比正常。
- 工作台：翡翠绿下页签/按钮/模板卡全部转绿；深空黑下背景 `#060F1D` 附近、卡片近黑。
- `vue-tsc` 0 报错。

### 30.4 顺带修两处密度问题

- `AiBriefCard`：快报正文行距 1.6 → 1.72、字号 12 → 12.5、条目间距 6 → 8、段落间距 10 → 12，标题行距 1.72 并加 0.2px 字距；长文不再挤成一团。
- `LineAlarmRankingStats`：x 轴标签加 `interval: 0 + hideOverlap`，5 个站点名（衙门口站/次渠站/亦庄站/琉璃河站/永乐站）在 530px 面板内不再互相压字。


## 31. 行业模板的主视觉与菜单行业化

### 31.1 问题

工作台「行业模板库」一键创建后，电力、机场、港口、矿山的孩子页面中央仍然渲染油气场站的储罐/球罐/黄色管线，头部菜单也清一色「首页总览 / 运行监视 / 视频监视 / 设备诊断 / 综合安防」。原因两条：

1. `GisFactory3D` 只程序化了三种场景（`oilgas / traffic / water`），模板里传的 `industry: 'airport' | 'power' | 'mine' …` 都被当成 `oilgas` 兜底 → 全是罐区。
2. 模板虽写了 `menu`，但 `pageSchema` 没有 `menu` 字段（zod 会 strip），且 `ScreenPage` 从未把菜单传给 `ScreenHeader`（用组件默认值）→ 菜单永远是一套。

### 31.2 修复一：IndustryScene（2D 行业平面/接线图）

新增 `components/scene/IndustryScene.vue`（SVG 数据驱动，不引 3D 依赖）：

| 场景 key | 画面内容 |
|---|---|
| `power` | 变电站一次主接线：110kV 双回进线 → 双母线 → 2 台主变（带散热片）→ 10kV 母线 → 8 条馈线（F1–F8），节点标正常/预警/故障，附负载率 |
| `airport` | 机场场面图：双跑道（18L/36R、18R/36L + 中线虚线）→ 滑行道 → T2 航站楼 + A/B 指廊 + 卫星厅 C → 廊桥机位 A1–B3、货运区、塔台 |
| `port` | 码头平面：左侧水域/锚地 → 岸线 → 3 个泊位（在泊/装卸/空闲）→ 3 台岸桥 STS → 4 个箱区 → 闸口/查验/调度中心 |
| `mine` | 矿区平面：三层台阶采场（同心多边形）→ 蛇形运输道路 → 破碎站/储料仓/调度室 → 卡车与主井点位 |
| `rail` | 线路运行图：双轨主线（曲线）→ 站台 → 3 节车厢 → 信号机 → 区间 |
| `energy` | 新能源场站：光伏方阵（三排）→ 风机区 → 升压站 → 储能柜 → 并网流动线 |
| `generic` | 通用厂区/园区/校园/家居平面：主厂房、车间、仓储、办公、动力站 + 道路 + 点位 |

统一渲染：径向深底 + 40px 网格 + 四角取景框 + 状态节点（呼吸光环，色值取 `--success/--warning/--danger/--accent`）+ 底部图例（正常/预警/故障/空闲，语义固定）+ 标题。发光线条用 SVG filter，不依赖 WebGL，多页签并存不会黑屏。

### 31.3 修复二：行业档案（菜单 + 主视觉）

`industry-templates.ts` 末尾新增 `INDUSTRY_PROFILES` 与 `applyIndustryProfiles()`，在所有模板 push 之后统一覆盖：

- `menu`：24 个行业各一套 5 项菜单（首页固定 `key=home`，其余 `nav1..nav4`）。例：机场=机场总览/航班动态/机位资源/行李系统/场面监视；电力工厂=电厂总览/机组运行/电网潮流/能耗分析/告警中心；矿山=矿山总览/井下人员/通风瓦斯/采掘生产/皮带运输；港口=港口总览/泊位计划/岸桥作业/堆场管理/集卡调度。
- `scene`：`IndustryScene` 行业 key；`keep` 保留原组件（油气/燃气/石油/天然气/化工仍用 `GisFactory3D oilgas`，城市用 `GisCity3D`，农业/林业/空域用 `FreeMap` 真实地图）。

| 行业 | 中央主视觉 | 行业 | 中央主视觉 |
|---|---|---|---|
| 智慧交通 | GisFactory3D traffic | 智慧化工 | GisFactory3D oilgas（罐区） |
| 智慧水务 | GisFactory3D water | 智慧矿山 | IndustryScene mine |
| 智慧城市 | GisCity3D | 智慧港口 | IndustryScene port |
| 智慧农业 | FreeMap | 智慧机场 | IndustryScene airport |
| 电力工厂 | IndustryScene power | 智慧轨道 | IndustryScene rail |
| 智慧燃气 | GisFactory3D oilgas | 智慧环保 | IndustryScene generic |
| 智慧石油 | GisFactory3D oilgas | 智慧新能源 | IndustryScene energy |
| 智慧天然气 | GisFactory3D oilgas | 智慧管廊 | IndustryScene generic |
| 林牧业 | FreeMap | 安全生产 | IndustryScene generic |
| 智慧物联 | IndustryScene generic | 智慧校园 | IndustryScene generic |
| 电力能源 | IndustryScene energy | 智慧园区 | IndustryScene generic |
| 航天航空 | FreeMap | 智能家居 | IndustryScene generic |

### 31.4 修复三：菜单落到页面上

- `pageSchema` 增加 `menu: [{ key, label, icon? }]`（不再被 strip）。
- `WorkbenchPage.createFromTpl()` 创建时把模板 `menu` 写进 page。
- `ScreenPage` 计算 `pageMenus` 并传给 `ScreenHeader`（无 menu 时回退默认值，不影响存量页面）。

### 31.5 验证

- 用模板接口重建 5 个测试项目（机场/电力工厂/港口/矿山/新能源），逐一打开：
  - 机场：双跑道 + T2 + 指廊 + 机位状态点；菜单「机场总览/航班动态/机位资源/行李系统/场面监视」。
  - 电力工厂：110kV 双母线 + 2 主变 + 8 馈线，负载率与故障节点可见；菜单「电厂总览/机组运行/电网潮流/能耗分析/告警中心」。
  - 港口：水域 + 3 泊位 + 岸桥 + 4 箱区；菜单「港口总览/泊位计划/岸桥作业/堆场管理/集卡调度」。
  - 矿山：三层台阶采场 + 运输道路；新能源：光伏方阵 + 风机 + 升压站。
- `vue-tsc` 0 报错；测试项目已清理（`configs.json.bak-20261127b` 备份）。

> 注意：主视觉与菜单在**创建时**写入页面配置，已建的旧项目不会自动变更，需要重新一键创建。

### 31.6 二级页面：让菜单真正能切页

主视觉与菜单行业化之后还差一步：菜单只是长得像，点下去仍然停在首页。原因是模板只有 `home` 一页，`ScreenPage.onMenu` 按 `menuKey` 找不到对应页面就只改高亮。

**数据侧**：`IndustryTemplate` 增加 `subPages?: Array<{ menuKey, title, layout, regions }>`，`applySubPages()` 在 `applyIndustryProfiles()` 之后统一落定。

- 机场、电力工厂手写 4 页（内容按行业语义，非同一套模板）：
  - 机场 `nav1` 航班动态 / `nav2` 机位资源 / `nav3` 行李系统 / `nav4` 场面监视
  - 电力 `nav1` 机组运行 / `nav2` 电网潮流 / `nav3` 能耗分析 / `nav4` 告警中心
- 其余 22 个行业由 `buildSubPages()` 生成：统一 8 区骨架（统计卡 / 折线 / 明细表 / 行业平面 / 饼图 / 指标卡 / 状态表 / 柱图），标题与列名取该行业的四个业务对象（`INDUSTRY_NOUNS`，如矿山=采区/巷道/皮带/人员、港口=泊位/岸桥/堆场/集卡）；中心主图用 `SUBPAGE_SCENE` 对应的 2D 行业场景，首页主视觉不受影响。

**前端侧**：

- `WorkbenchPage.createFromTpl()` 遍历 `[home, ...subPages]` 逐页 POST，page id 形如 `page-<key>-nav1`，菜单与主题每页一致；全部成功后打开首页。一个机场/电力项目现在一次创建 5 页。
- `ScreenPage` 用 `watch(store.currentPage)` 把 `menuKey` 同步到头部高亮，这样直接带 `pageId` 打开子页时高亮也是对的。
- 切页后同步改 `location.search` 的 `pageId`（hash 路由不能把参数塞进 `#` 后面），刷新或分享链接会停在当前子页。

**验证**：

- 一键创建「智慧机场」→ `configs.json` 出现 5 条页面（home + nav1..nav4，各 8 区）。
- 浏览器实测：首页点「航班动态」，页面标题变为「智慧机场运行指挥平台 · 航班动态」，左栏由今日航班统计切换为计划/已执行/延误，内容确实换页。
- `vue-tsc` 0 报错；后端 `tsc` 仅剩 `src/mcp/mcp-server.ts` 的 19 条历史错误，模板文件无新增错误。

> 存量项目仍旧只有一页，需重新一键创建才会带上二级页。

### 31.7 图表全站空白与「每页一套布局」

补二级页时发现两件事，都不是模板内容的问题，是渲染层的：

**一、图表画不出来（根因有两个）**

1. 模板与历史页面统一写 `options: { chartType, series: [{ name, data }] }`，而 `ChartBase` 只认 `data` / `option`，`series` 根本进不到 `buildOption` → 系列为空 → `chart.clear()`。全站 81 处图表因此是空壳，只剩标题。
2. ECharts 的入场动画依赖 `requestAnimationFrame`；大屏常驻后台或被内嵌窗口遮挡时 rAF 被节流，动画停在首帧（柱高 0、饼半径 0、折线未展开），只看得到坐标轴和文字。

修复：`ChartBase` 增加 `series` / `categories` 入参（饼图元素支持 `{name,value}`，无 `categories` 时按「近 N 小时」生成刻度）；`setOption` 统一带 `animation: false`，直接画终态。饼半径从 62% 收到 44%，避免窄高容器（如右侧 27.6% 列）把饼裁掉。

**二、底部图表高度为 0**

`screen-main` 的 `bottom` 浮层只有 `anchor / width / left`，没有高度 → 高度由内容撑开，图表 100% 高度算出 0。补 `height: 25.5%` 后，底部图恢复正常。

**三、港口四页四套布局（示范“每页不一样”）**

| 页 | layout | 骨架 |
|---|---|---|
| 泊位计划 | `screen-bottom` | 全宽泊位作业计划表 + 泊位占用柱图，无左右浮层 |
| 岸桥作业 | `screen-main` | 左 3（指标/岸桥清单/效率）+ 中作业面 + 右 3，无底部 |
| 堆场管理 | `screen-main` | 左整列箱区大表 + 中箱区 + 右 3（饼/效率/待提箱）+ 底周转 |
| 集卡调度 | `screen-drawer` | 左侧 200px 集卡队列 + 右侧调度场景 + 任务柱图 |

其余行业仍是统一八区骨架，后续按同样方式逐行业替换。

**验证**：港口四页与机场首页逐页截图，柱、折线、饼全部出现；`vue-tsc` 0 报错。

### 31.8 全行业四页四骨架（2026-11-30）

上一节只把港口、轨道、化工改出差异，其余 19 个行业仍是同一套八区骨架。这次把「每页一套骨架」做成对所有行业生效的规则，而不是逐页手改。

**机制**：在 `industry-templates.ts` 增加 `PAGE_PATTERN`，每个行业的 `nav1..nav4` 各标一个模式字母，`reshapeSubPages()` 按字母重排已有 8 个 region：

| 字母 | layout | 骨架 | 取哪些 region |
|---|---|---|---|
| `M` | `screen-main` | 左 3 / 中场景 / 右 3 / 底图 | 全部 8 个 |
| `T` | `screen-main` | 左 3 / 中场景 / 右 3，无底图 | 去掉 `bottom` |
| `B` | `screen-bottom` | 全宽明细表（40%）+ 趋势图（54%） | `s3` + `s2` |
| `D` | `screen-drawer` | 左侧队列 + 右侧场景（56%）+ 量柱图（36%） | `s3` + `s4` + `s8` |
| `L` | `screen-main` | 左整列通高大表 / 中场景 / 右饼 + 指标卡 | `s3` + `s4` + `s5` + `s6` |

24 个模板按业务语义分配，同一行业四页必用三种以上骨架；机场 / 电力工厂 / 港口仍是手写页，不参与该表。

**两个配套修正**

- 生成器的表只有 3 行，放进整页布局（占 40% 高）显得空；`fillRows()` 补齐到 6 行，第一列编号递推（`A-01`→`A-04`），末列状态轮换，保持数据可信。
- `ChartBase` 柱宽上限原为 18px，在 1920 基准下只有 4 个缩略像素，整页宽容器里像"细针"；改为 `barMaxWidth: 46` + `barMinWidth: 8` + `barCategoryGap: 28%`。

**验证**：24 模板 × 4 页 = 96 页，布局分布 `screen-main` 52 / `screen-bottom` 22 / `screen-drawer` 22；矿山、油气、管廊、燃气、新能源、电力能源六行业各 5 页实建并截图，柱、折线、饼全部出图；`vue-tsc` 0 报错。

### 31.9 装配流水线：状态图 + 检查点 + 人审（2026-11-30）

需求侧提出引入 LangGraph / CrewAI。评估结论是**只借思路、不引框架**：整条链只有一条装配流水线，节点就是现有工具，真正需要的只是「按节点推进 + 落盘检查点 + 停下等人确认 + 校验失败回边」。这几件事自研 300 行即可做对，零依赖、可离线部署；将来若要做跨天长任务，handler 签名与 node id 可平移成 LangGraph 的 graph node。

CrewAI 未采用：Python 双栈、角色扮演式协作不可复现，与工业客户的审计要求冲突，仅适合旁路内容生成。

**节点图**

```
intake ──> skeleton ──> validate ──(通过)──────────────> preview ──> publish ──> END
                ▲            │                                         │
                │        (不过，attempts<2)                            │
                └──── repair <┘                          (confirmed=false 则 interrupt)
```

| 节点 | 做什么 | 是否用 LLM |
|---|---|---|
| `intake` | 匹配行业模板，决定走模板还是 LLM 路径 | 否 |
| `skeleton` | 模板路径直接铺 home + 4 个子页；LLM 路径生成一页 | 仅 LLM 路径 |
| `validate` | `safeValidatePage` + `auditPage`，逐页记录 ok/errors/评分 | 否 |
| `repair` | 一次只修一页，回 `validate` 重判，最多 2 轮 | 是 |
| `preview` | 写 configs（同 id 覆盖，重跑幂等） | 否 |
| `publish` | 首次进来必定 `interrupt`，人工确认后才 `done` | 否 |

**状态与接口**

- 运行状态落盘：`apps/server/.data/runs/<runId>.json`，保留最近 200 次；进程重启后 `GET /api/pipeline/runs/:runId` 仍可读，`resume` 可继续。
- `POST /api/pipeline/assemble` SSE：`node-start / node-end / waiting / done / error` 六类事件。
- `POST /api/pipeline/runs/:runId/resume`：人审确认后继续（`confirmed` 置真）。
- 修复回边有上限（2 轮）和节点跳转上限（30 次），避免死循环烧 token。

**实测（智慧矿山，模板路径）**：intake 命中模板 → 5 页骨架 → Schema 全通过 → 写入 → 停等人审 → resume 结束；全程 0 token。UI 评分均值 86（首页 85、井下人员 97）。

**顺带修的审计 bug**：`ui-audit` 的合法 zone 白名单缺 `left-middle` / `right-middle`，而渲染引擎 `zoneGroup` 本来就把它们归到左右列，导致 24 个行业模板被批量误判为“非法布局区”、评分被压到 55~67。补齐后同一批页面升到 82~97。

**已知限制**：LLM 路径依赖 `DOUBAO_API_KEY` / `KIMI_API_KEY`；当前开发机未配 key，走 mock，因此该路径会明确报「LLM 未能产出合法 JSON」而不是静默写坏页面。模板路径不受影响。

#### 31.9.1 前端入口（对话装配页）

`AssemblePage.vue` 顶栏新增「流水线装配」按钮，打开 `components/pipeline/PipelinePanel.vue`：

- 一句话输入 → `POST /api/pipeline/assemble`，用 `fetch` 读响应体（EventSource 不支持 POST，必须手写 `getReader()` + `\n\n` 分帧）。
- 六个节点实时着色：灰（未到）/ 蓝（执行中）/ 绿（通过）/ 黄（等人审）/ 红（失败），底部滚动事件日志。
- 收到 `waiting` 时显示产出页面清单（id / 标题 / 评分）与「确认发布」按钮，点击后 `POST /api/pipeline/runs/:runId/resume`；收到 `done` 才刷新左侧预览并切到刚生成的首页。
- 文案口径：页面在 `preview` 节点已写入项目，`publish` 只是停下等人确认后结束运行，不要写成「确认前不落库」。

浮层没有用 `el-dialog`：Element 的弹窗过渡依赖 rAF 推进，在内嵌浏览器（后台/非激活 tab）里会停在 opacity:0 的起始帧，看着像没弹出来。自绘 `Teleport` + 固定定位浮层（`.pipe-mask` / `.pipe-panel`）不依赖动画，深色也更贴合大屏主题。

#### 31.10 布局预览（工作台 Tab ②）按画布坐标重写（2026-11-30）

现象：预览里 7 个区域框叠成一团，`left` 与 `left-top`、`center` 与 `right` 文字互相压住，图例还把列显示成 `1fr`。

根因两层：

1. `resolveLayoutSpec` 会把 `grid.columns/rows` 锁成模板预设的值——`screen-main` 是地图铺底（overlay）布局，预设本身只有 `1fr` 一列一行的占位，于是页面自己写的 `360px / 1fr / 360px` 被覆盖。
2. `zones` 是「预设 + 页面」合并后的结果，预设的 `left/right/bottom`（浮层）与页面的 `left-top/center/right-top/right-bottom`（网格）被同时画出来；而网格只有一列，`col=2/3` 的 zone 落到 CSS 隐式列上，尺寸全靠自动分配。

改法：预览不再交给 CSS Grid，改为按画布像素算位置再折百分比。

- 列行取页面自己的 `layoutSpec.grid`（没写才回退模板 grid）；zone 取页面自己的 `zones`（没写才回退模板骨架），不再混合两套。
- 解析列宽：`px` 直接取值，`fr` 分掉扣除内边距与间距后的剩余空间；zone 的 `col/row/colSpan/rowSpan` 换算成 `left/top/width/height`，输出百分比绝对定位。
- zone 超出已定义列数时按 `1fr` 均分补齐，不再产生隐式列。
- 浮层 zone 按 `anchor` 还原：左/右 27.6%、底 44.8% 居中、满屏整幅，直接用虚线边框区分。
- 标签排版：框宽小于画布 22% 时只显示 `(col,row)`，名称单行省略，避免压字。
- 新增两种体检提示：同格多 zone 标红并列出「区域重叠」，未被任何网格 zone 占用的格子列「未分配格子」；纯浮层布局不参与网格检查。

实测 `page-device-diagnosis`：7 个叠框恢复为三列 360 / 1156 / 360、两行 788 / 260，`center` 跨两行显示 1156×1060。图例同时报出「未分配格子 (1,2)」——左列第二行在配置里确实空着，属于页面本身的问题，现在能一眼看出来。

## §32 大屏视觉体系 v2：按真实工业大屏重做公共层

**问题定性**：页面“不真实”的主因不在数据与布局算法，而在三件事——(1) 视觉语言像后台卡片，不像工业 HUD；(2) 面板内容被撑满或大面积留白，比例失真；(3) 中部场景图在竖向容器里被拉伸变形。

### 32.1 对标来源

| 来源 | 关键特征 |
| --- | --- |
| 国家管网·北京管道集中监视平台 | 深蓝底透出底图、细边框小圆角面板、标题左箭头+右「详情 ›」、表格状态色点、底部渐变分隔线 |
| 风光储一体化运营平台·场站总览 | KPI 三联大号数字、面积折线、二维场站平面（光点+分区多边形）、竖排图例小环图、储能簇状态表、底部柱图 |
| 线上同类大屏共性 | 科技蓝高光+琥珀橙告警、HUD 四角角标、半透明信息面板、中心地图/工艺平面+站点光点、KPI 大数字、表格细线+状态点 |

### 32.2 公共层改动清单

- `ScreenHeader`：加高 62px，左菱形 logo，标题 20px/700/字距 3px，右侧时钟（DIN 19px 时间 + 10.5px 日期），顶部高光线与底部流光。
- `ScreenPage` 面板：3px 圆角 + 细边框（`rgba(72,158,244,.36)`）+ 左上/右下 HUD 角标 16px；标题栏 38px 高、渐变左浓右淡、右侧「详情 ›」；中部背景 6 层（网格/顶光晕/底光晕/暗角/base）。
- `FreeStatCard`：去卡片边框，改竖分隔线 + 菱形色标 + DIN 大数字 `clamp(22px,1.55vw,34px)` 发光。
- `FreeTable`：表头 36px 深蓝渐变 + 字距 1px，行高 36，偶数行淡色，状态列改「圆点 + 文字」。
- `ChartBase`：轴线/网格淡化（虚线 0.09），折线加发光与渐变面积，柱状竖向渐变 + 圆角 3px，饼/环缩小半径并改右侧竖排图例（饼体左移 38%）。
- `IndustryScene`：加坐标刻度、指北针、比例尺、状态图例与场景说明；矿山场景重写为五级台阶采场（环形 evenodd 填充）+ 排土场 + 破碎站/储料仓/主井/调度室/变电站 + 螺旋运输道路与两段皮带。

### 32.3 场景画布比例机制（解决“被拉扁”）

- `Scene` 新增可选 `vb`（viewBox），默认 `0 0 1000 600`；竖向布局的场景（矿山）用 `0 0 1000 1250`。
- 组件用 `ResizeObserver` 实测容器，按 `vb` 宽高比做 contain 计算，给 `.scene-frame` 写显式像素宽高，内部 `svg` 用 `preserveAspectRatio="none"`（因比例已一致，不会变形）。
- 结果：任何容器比例下场景都不再被纵向拉伸，也不再溢出被裁切；横向场景居中留白，竖向场景满铺。

### 32.4 已知限制与下一步

- 中部场景是 SVG 手绘组态，观感上限低于真实三维倾斜摄影底图；后续若要进一步逼近，建议接入离线航拍/倾斜模型截图作为底图，图形元素叠在其上。
- 行业“该有哪些模块/页面”的清单尚未系统重设，当前仍是 `PAGE_PATTERN` 的四页骨架 + `fillRows()` 补行；下一步按行业（矿山/管网/电力/港口/机场…）逐一定义模块清单与页面集合。

---

## §33 工业大屏视觉规范 v1（组件与语义标准）

规范不是“照抄某一张参考图”，而是把**每一类模块长什么样**定死，行业只换内容与主色倾向、不换规矩。可视样张见项目目录 `工业大屏视觉规范-v1.png`，数值唯一来源为 `apps/web/src/styles/screen-system.css`。

### 33.1 色与语义（全站唯一，不得挪作他用）

| 用途 | 取值 | 说明 |
| --- | --- | --- |
| 底（深/中） | `#040A16` / `#071A33` | 大屏底 + 面板区底 |
| 面板 / 描边 | `rgba(8,24,48,.72)` / `rgba(72,158,244,.30)` | 半透明面板 + 细描边 |
| 主色 / 强调 | `#2E7CF6` / `#4FD4FF` | 按钮、标题条、发光 |
| 文字 1/2/3/4 | `#E8F3FF` / `#A9C6E4` / `#8FA6BE` / `#6E8AA8` | 主/次/辅助/说明 |
| 正常·已恢复 | `#2EE5A0` | 绿 |
| 预警·未处理·未确认 | `#FFB020` | 橙 |
| 故障·未恢复 | `#FF5A6E` | 红 |
| 离线·已确认·已忽略 | `#8FA6BE` | 灰 |
| 图表序列 8 色 | `#4FD4FF #56A8FF #2EE5A0 #FFB020 #7A6BFF #FF6B8A #38D6C4 #FFD166` | 冷色为主，暖色只做对比项 |

规则：状态色**不得**用于表达品类/系列；图表色**不得**用于表达状态；一张图最多 5 个分类，超出合并为「其他」。

### 33.2 字阶（一屏最多 3 级层次）

| 层级 | 字号 / 字重 | 用途 |
| --- | --- | --- |
| 页面标题 | 20px / 700 / 字距 3px | 顶栏标题 |
| 面板标题 | 14.5px / 600 / 字距 1.2px | 面板标题栏 |
| KPI 数值 | 32px / DIN 700 | 指标主数字 |
| 正文 | 12.5px / 400 | 列表、说明正文 |
| 表格 | 12px / 表头 500、首列 600 | 数据表 |
| 辅助 | 11–11.5px | 单位、时间、图例 |

数值一律等宽 DIN + `tabular-nums`，保证纵向对齐；单位降一级灰度且小一号挂在数字后。

### 33.3 间距与栅格（8px 基准，禁止小于 8）

模块间距 12 / 面板内边距 12 / 标题栏 38 / 表格行高 34–36 / KPI 区 108 / 页面外边距 16。
左右列各 27.6%、中部 44.8%、底条 25.5% 高；中央场景按自身宽高比 contain，不允许拉伸；面板内两个标题不得叠成双层。

### 33.4 组件规范

- **面板**：`--sx-panel` 半透明 + 描边 + 左上/右下 14px HUD 角标；标题栏 38px 渐变（左浓右淡）+ 3px 竖条标识 + 右侧「详情 ›」。
- **KPI**：横排多列，列间竖分隔线，标签 11.5px 带菱形色标，数值 32px DIN 发光，异常值整块转语义色；下方可挂 4px 进度条。
- **表格**：表头深蓝渐变 34–36px、字距 1px；正文行 34–36px、偶数行 6% 蓝底；**首列 600 加粗**、数值列右对齐等宽；状态列用「圆点 + 文字」轻量表达，阈值超限数值转橙/红。
- **状态标签**：四态描边 + 8% 同色底，`未确认/未处理`橙、`已确认/已处理/已恢复`绿、`未恢复`红、`已忽略`灰；同一状态只允许一个色值。
- **按钮**：一屏只允许 1 个主按钮（实心主色 + 光晕）；次按钮描边、危险按钮红描边（永不红填充）、表格内操作一律小号幽灵按钮。
- **图表**：网格/轴线弱化（虚线 12%），折线加同色渐变面积与 2px 线宽，柱状竖向渐变 + 顶部圆角 3px（柱宽 6–30），环图半径 32%–46%、图例竖排右侧、扇区间留 2px 描边。

### 33.5 落地位置

- `apps/web/src/styles/screen-system.css`：全部 token（`--sx-*`）与通用类（`.sx-panel` / `.sx-tag` / `.sx-btn` / `.sx-table` / `.sx-chart-palette`），已在 `main.ts` 全局引入。
- `FreeTable`：首列加粗（`.col-key`）+ 全表 `tabular-nums`，与规范一致。
- 后续组件（KPI、筛选条、分页、报警页）按本规范逐块替换，不再各自定义样式。

### 33.6 待办

- 把 `theme-manager.ts` 中硬编码的语义色改为读取 `--sx-*`，保证换肤时语义色不漂移。
- 行业模块清单（每行业该有哪些面板/页面）仍待逐行业定义，替换当前 `PAGE_PATTERN` 通用骨架。

---

## §34 工业大屏样式库 v1（列表 / 图表 / 场景选型基准）

§33 定“每个样式长什么样”，§34 定“**什么时候用哪个样式**”。样张 `工业大屏样式库-v1.png`，代码 `apps/web/src/core/style-catalog.ts`（枚举 + 判定函数，后续装配直接调用）。

### 34.1 列表 6 种（按数据形态选）

| 样式 | 名称 | 适用 | 不合适会怎样 |
| --- | --- | --- | --- |
| L1 | 标准数据表 | ≥4 列可比字段、要排序对齐、明细台账 | 塞进窄卡片，字段被截断 |
| L2 | 紧凑键值列表 | 窄列 ≤360px、只 2 字段、高频刷新 | 表头占掉一半高度 |
| L3 | 卡片事项列表 | 每条带状态/责任人、工单待办 | 当普通表格读，状态看不出 |
| L4 | 进度达成列表 | 有目标值 + 完成值 | 只用数字，读不出进度 |
| L5 | 排名列表 | 同类可排序 Top N、能耗产量排名 | 柱状图类目名挤成竖排 |
| L6 | 事件时间轴 | 时序强、要溯源、报警流水 | 表格看不出先后 |

判定顺序（`pickListStyle`）：时间序列 → L6；有排名 → L5；有目标完成度 → L4；≤2 字段 → L2；有状态 → ≤3 列 L3、否则 L1；默认 L1。**一个面板只放一种列表样式。**

### 34.2 图表 9 种（按“要回答的问题”选）

| 样式 | 名称 | 回答的问题 | 上限 |
| --- | --- | --- | --- |
| C1 | 折线 | 单指标随时间怎么变 | — |
| C2 | 面积叠加 | 多类别构成怎么随时间变 | ≤3 层 |
| C3 | 柱状 | 离散分类谁大谁小 | ≤8 类 |
| C4 | 堆叠柱 | 总量与构成同时看 | ≤4 层 |
| C5 | 横向条形 | 类目名长的排名 | ≤12 项 |
| C6 | 环图 | 占比多少 | ≤5 类 |
| C7 | 仪表盘 | 单指标达成率 | — |
| C8 | 雷达 | 多维度评分 | — |
| C9 | 双轴柱线 | 两个量纲的关系 | ≤2 轴 |

`pickChartStyle(intent)` 直接映射 9 个 intent，不做“聪明”推断。**一张图只回答一个问题**，答不了就拆两张。

### 34.3 中区场景 4 种（按项目素材与业务问题定）

| 形态 | 表达什么 | 典型行业 | 前提 | 无素材时 |
| --- | --- | --- | --- | --- |
| S1 三维场景 | 空间体量与外观、资产分布 | 园区 / 矿区 / 港口 / 机场 / 场站 | 三维白模或倾斜摄影 | 降级 S2，**禁止假三维** |
| S2 二维工艺组态 | 流向与连接关系 | 管网 / 电力 / 水处理 / 产线 | 节点 + 连线配置 | — |
| S3 二维平面图 | 区域内部布局 | 车间 / 机房 / 井下巷道 | 平面图 / CAD | 降级 S2 简版 |
| S4 地理底图 + 点位 | 跨区域位置分布 | 长输管道 / 多站点 / 城市 | 经纬度 + 底图 | 降级 S2 拓扑 |

`pickSceneStyle` 优先级：有三维素材 → S1；跨区域 → S4；有平面图 → S3；否则 S2。性能上 S1 最重（WebGL/GPU），其余轻量。

### 34.4 装配总则（数据形态 → 组件 → 样式）

- 多字段明细 → `FreeTable` + L1；2 字段窄列 → L2；带状态事项 → L3；有完成度 → L4；要排名 → L5；时序事件 → L6。
- 单指标随时间 → `FreeChart` + C1；占比 ≤5 类 → C6；达成率 → C7；两量纲 → C9。
- 少量核心 KPI → `FreeStatCard` 横排条（≤4 项），不做卡片墙。
- 空间/流向主体 → `IndustryScene`，按 34.3 判定 S1~S4。

### 34.5 落地实现（2026-12-01，已接入）

- `FreeTable` 已实现 L1~L6 六种渲染变体（`options.variant`）：`table / kv / card / progress / rank / timeline`；首列 `is-key` 加粗、全表 `tabular-nums`。
- `ChartBase` 已实现 C1~C9 对应形态：`line / area / bar / stack / hbar / ring / gauge / radar / dual`；环图中心显示总数。
- 后端 `industry-templates.ts` 新增 `inferListVariant()` / `inferChartType()`，装配时按标题语义 + 列结构写 `options.variant` 与 `options.chartType`，见 §35。



## 35. 样式库落地记录（2026-12-01）

### 35.1 列表变体 L1~L6

| 变体 | 形态 | 判定条件（`inferListVariant`） | 关键实现 |
| --- | --- | --- | --- |
| `table` | 标准数据表 | 其余情况 | 表头 36 / 行 36 / 斑马纹 / 首列 600 |
| `kv` | 键值短列 | 列数 ≤ 2 | 行 30，键左值右，值 DIN |
| `card` | 卡片事项 | 标题含 告警/预警/报警/隐患/事件/故障/工单 | 卡高 50，标题 + 状态标签 + 副信息，整可滚动 |
| `progress` | 进度达成 | 标题含 达成/完成率/进度/计划完成/负荷率，或三列且含"率/完成/达成" | 名称 96 + 4px 发光条 + 百分比 |
| `rank` | 排名 | 标题含 TOP/排名/排行/榜单 | 序号方块（前三高亮）+ 名称 + 条 + 数值 |
| `timeline` | 事件时间轴 | 标题含 时间轴/处置/记录（后续接入） | 时间 42 + 竖轨 + 内容 + 状态 |

约束：`rank` / `progress` 要求第二列存在可比较数值（`hasNum`），纯文本数据自动降级 `table`，避免出现无意义的空进度条。

### 35.2 图表形态 C1~C9

`ChartBase` 支持的 `chartType`：`line`（C1）、`area`（C2）、`bar`（C3）、`stack`（C4）、`hbar`（C5）、`ring` / `pie`（C6）、`gauge`（C7）、`radar`（C8）、`dual`（C9）。

装配只做"同一份数据换形态"的安全映射：

- `pie → ring`：实心饼在大屏上占比观感弱，环图中心留白放合计（`60` 总数这类）。
- `bar` + 标题含 TOP/排名/榜单/最高/前 N → `hbar`：长名称不挤压。
- `stack / dual / radar` 需要多列数据，由页面显式指定，装配不自动改写（避免数据结构不匹配）。

### 35.3 语义状态色（强制）

- 列表状态标签：未处理/预警/超时 → 橙 `--sx-warn`；故障/停机/泄漏/严重/越界 → 红 `--sx-danger`；正常/运行/已处理/已恢复 → 绿 `--sx-ok`；离线/待机/已确认 → 灰 `--sx-idle`。
- 图表状态数据（运行/待机/检修/故障）整组改用语义色，图例与扇区同色，禁止占用系列色板。
- `theme-presets.ts` 的 `power-amber` / `gov-gold` 色板首色由黄改为青蓝，暖色后移到第 4 位（§33 的"冷色为主"）。

### 35.4 存量页面归一化

已装配的历史页面不会自动获得新样式，需按同一规则回填：对 `proj-demo-*`、`proj-pipe-ui`、`proj-pipeline-mine` 的既有 region 执行 `inferListVariant` / `inferChartType`，本次共归一化 104 个列表区、42 个图表区（备份 `configs.json` 于 `/tmp`）。

### 35.5 仍未解决（下一轮）

- 子页模块数与区域高度不匹配：`井下人员` 这类子页只有 2 个模块，表格 3 行撑满 400px 高，形成大片空白。应在 `reshapeSubPages` 阶段按区域高度补足模块数（每 300px 一块），或改为"表格高度自适应 + 中部场景"。
- 三维场景（`GisFactory3D` oilgas）仍是写实浅色：白色硬化地面、红砖围墙、灰罐红顶，与深色 HUD 冲突；需按 tech 色板重做材质与围墙（几何不变，改色/改贴图/去卡通树）。
- WebGL 不可用时（无 GPU/远程桌面）中区只显示"模块渲染异常"，应降级 S2 或给出场景缩略图。

## §36 落地 §35.5 三项：子页密度 / 三维科技板 / WebGL 降级

### 36.1 子页模块密度与区域高度匹配

`reshapeSubPages()`（`industry-templates.ts`）的 B / D / L 三种骨架重写，原则是"每个区域按高度放 2~3 块，整页 6~8 块"，不再让一块表或一个场景撑满整屏。

| 骨架 | 改前 | 改后 | 实测块数 |
| --- | --- | --- | --- |
| B 整页明细 | 底条 2 块（表 40% + 趋势 54%） | 三栏骨架：左 KPI/趋势/明细、中场景、右环图/指标、底柱图 | 7 |
| D 抽屉 | 抽屉 + 场景 + 柱图（3 块，场景被撑到 600px） | 抽屉 + 左 KPI/趋势/处置记录 + 中场景 + 右环图/指标 + 底柱图 | 8 |
| L 列表通栏 | 4 块 | 左表+趋势、中场景、右环图/指标/明细 | 6 |
| T 三栏 | — | 去掉底条，中区自动长高 | 5~6 |

配套修了三处隐性 bug：

1. `buildSubPages` 里的 `statCard` 辅助函数把 `id` / `zone` 硬编码成 `s1` / `left-top`，导致 `s6` 生成后与 `s1` 撞 id，页面出现两个同名模块、位置错位。改为透传 `id`，`s6` 固定映射 `right-middle`；复测 24 个模板无重复 id。
2. 表行补齐 `fillRows(rows, total = 6)` → `8`，且编号不再按原值递推（会产生 `01,02,03,04,06,08,07,09` 的乱序），改为按行序 `i + 1`；带尾缀的编号（`01#`）改用 `^(.*?)(\d+)([^\d]*)$` 回填尾缀。
3. `SCREEN_DRAWER_MAIN_PRESET` 的 bottom zone 缺 `height`，抽屉版底图被挤到画布外，补 `25.5%`。

### 36.2 列内高度规则（图表不再被拉成大空图）

`ScreenPage.panelStyle(r, stack, siblings)` 新增一条：同列存在 `FreeTable` 时，`FreeChart` 定为 `flex: 0 0 auto; height: 40%`，剩余高度留给表格；`FreeStatCard` 恒 108px。改前两三个模块 `flex: 1 1 0` 均分，折线图会被拉成 600px 高的空图。

画布统一内边距：`render-engine` 的 overlay 左右锚点由 `top/bottom: 0` 改为 `12px`，底条 `bottom: 12px`，避免模块贴死画布边缘、底部 HUD 角标被裁。

### 36.3 三维场景科技板（GisFactory3D）

- `const tech = opt.tech ?? true`：工业大屏默认科技板，写实浅色需显式 `tech: false`。
- 色板扩展 7 个字段：`wallBody / wallCap / wallTop / wallFoot / gateCol / pipeMetal / flange`，围墙、压顶、勒脚、门柱、管架、阀门、罐体、球罐、过滤器、调压、计量、放空全部走 `devMat(real, techColor, rough, metal)` 双轨（共 24 处）。
- 地面层：硬化区改深蓝、基础地面铺 `GridHelper(S*3.2, 48, 0x2f7bd6, 0x143a66)`，opacity 0.32，给 HUD 一个"基准面"。
- 建筑：实心体块 `visible = false`，只留 `EdgesGeometry` 青色轮廓线（实心顶面正对低机位时会变成一块突兀亮梯形）；体块压低后移（26 → 16 高）。
- 绿化：`hillCount = tech ? 0 : 46`（锥体投影会在中区上沿留深色梯形块）；树 `tech ? 18 : 34` 且锥体缩小到 3.2×9。
- 新增 `.scene-vignette` 远景渐隐层：顶部/底部压暗 + 径向暗角，把远处不参与表达的体块收进暗部，同时给出"监控摄像机"观感。

### 36.4 WebGL 不可用降级 S2

新增 `core/webgl.ts`：

```ts
export const THREE_D_COMPONENTS = new Set(['GisFactory3D', 'GisStation3D', 'Station3D', 'PipeStation3D']);
export const FALLBACK_2D_COMPONENT = 'IndustryScene';
export function isWebGLUsable(): boolean  // 结果缓存，创建临时 canvas 试取 webgl/webgl2 上下文
```

`render-engine.resolve()` 在渲染前判定：命中三维组件且 `!isWebGLUsable()` 时，把组件换成 `IndustryScene`，并透传 `{ __fallback2d: true, title: '', industry }`，保证降级后画的是"同一个场站"的平面组态，而不是空白或"模块渲染异常"。

`IndustryScene` 新增竖版 `OILGAS` 场景（`vb: '0 0 1000 1250'`）：进站阀组 → 过滤分离 → 计量橇 → 调压橇 → 分输出站 → 储罐区（4 罐）→ 计量间/压缩机房 → 综合调度楼 → 放空火炬。中区在 `screen-main` overlay 下是竖长区域，横版 viewBox 会被 contain 后铺到左右面板底部，必须用竖版。

### 36.5 覆盖率与残留

- 已重建：`proj-pipe-ui` / `proj-pipeline-mine` 的 `page-mine-home` + `nav1~4`（实测 7 / 8 / 7 / 8 块）。
- 未重建：`proj-demo-*` 13 个项目的旧子页仍是旧骨架，需要按同一模板重跑一次装配（脚本可复用）。
- 三维残留：远景中央仍有一块未定位的深色体块（已排除围墙、厂房、硬化地面、环山、站名牌）；程序化建模的写实上限也低于二维组态。若以"真实工业大屏"为准，建议中区默认走 S2 组态、三维作为有模型资产时的可选项。

## 37. 自绘图标与装饰资源（2026-12-01）

真实工业大屏的"高级感"有很大一部分来自**自绘图形资产**：面板标题前的符号、数字下方发光的地台、角落的半环刻度。这类东西用图标库或位图拼不出来——图标库线宽语汇不统一，位图在不同缩放下会糊，离线部署环境又不该依赖 CDN。所以这里统一走**内联 SVG 组件**：矢量、可换色、零网络依赖、随主题变色。

### 37.1 图标集 `HudIcon`

`apps/web/src/components/charts/HudIcon.vue` —— 18 枚 24×24 线框图标，`stroke-width 1.6`、方角收口（`stroke-linecap: square`），单色取 `currentColor`，跟随面板标题的 accent 色。

| name | 语义 | 典型标题 |
|---|---|---|
| alarm | 告警/故障 | 巷道告警、实时告警、告警等级 |
| device | 设备/机组 | 主通风机、设备状态占比 |
| people | 人员 | 井下人员、井下人数 |
| pipe | 管道 | 输气运行、管线明细 |
| tank | 储罐/库存 | 储罐液位、库存 |
| energy | 能耗/电力 | 能耗趋势、负荷 |
| quality | 质量 | 运行质量、合格率 |
| trend | 走势/变化 | 通风瓦斯走势、分时变化 |
| clock | 效率/时效 | 处置效率、调度计划 |
| shield | 安全 | 安全风险、消防 |
| chart | 构成/占比 | 巷道构成、采区类型占比 |
| flow | 流向/分支 | 管网流向 |
| map | 位置/区域 | 场站清单、巷道清单 |
| valve | 阀/调压 | 阀室记录 |
| factory | 生产/产量 | 采掘生产、班次产量 |
| gauge | 压力 | 管网压力、压差 |
| temp | 温度 | 环境温度、水温 |
| eye | 监控/巡检 | 场站监控、视频巡检 |

用法：`region.icon` 写 `hud:<name>`，`ScreenPage` 的面板标题与 `FreeStatCard` 的指标项都会路由到 `HudIcon`；非 `hud:` 前缀仍走原来的图标库解析。新增一枚图标只需在组件里加一个 `v-else-if` 分支并补类型。

### 37.2 装配端语义映射 `inferIcon`

`apps/server/src/modules/agent/templates/industry-templates.ts` 的 `inferIcon(title)` 按标题关键词判定图标，`applyRegionIcons()` 在装配链尾统一回填（`zone === 'center'` 跳过，中区没有标题栏）。

匹配**按顺序短路**，顺序本身就是规则，调整顺序会改变结果，因此把三条"形态优先"的规则放在前面：

1. 走势类（趋势/走势/变化/曲线/增长）——"人员趋势"应是趋势而非人员；
2. 效率类（效率/时长/响应/平均/耗时/时效/计划）——"处置效率"应是时钟而非告警；
3. 形态类（构成/结构/占比/分布/分时/统计/类型）——"巷道构成"应是环形图而非地图；
4. 之后才是实体类：告警 → 人员 → 设备 → 阀 → 管道 → 储罐 → 能耗 → 质量 → 生产 → 压力 → 温度 → 巡检 → 安全 → 地图。

实测 `proj-pipe-ui` 62 个非中区模块全部命中预期语义（如 `采掘生产趋势→trend`、`管线类型占比→chart`、`场站监控→eye`）。

### 37.3 装饰图形 `HudDecor`

`apps/web/src/components/charts/HudDecor.vue` —— 三种形态，`viewBox 0 0 240 140`，props：`variant` / `strength`(0~1) / `tone` / `ticks`。

- `glow`：椭圆光晕地台（径向渐变 + 内圈薄片 + 中线刻度 + 左右收边），用于"数字落地"；
- `arc`：半环刻度（26 段）+ 端点射线 + 发光点，用于百分比/评分/达成率；
- `grid`：角部刻线，用于角落定位。

**关键实现约束**：必须用**渐变填充**而不是纯描边。深蓝面板上 1px 半透明描边几乎不可见，只有填充出的光斑才有"发光"的读感。

**使用结论（实测）**：`glow` 适合 ≥200px 高的"单指标主卡"（参照线上大屏的"100 分"「0 万方」那种单值大卡）。当前 KPI 面板只有 108px 高、且普遍是三列横排，把 `glow` 塞进去只会得到一块糊在数字上的斑，因此**没有默认挂载**——`FreeStatCard.decorOf()` 在 `columns >= 3` 时返回 `none`，需要时通过 `options.decor` 或 item 级 `decor` 显式开启。

### 37.4 以后要加"自己的图片"时的口径

- **优先 SVG 组件**：一套资产能跟随主题换色、任意缩放不糊、离线可用；位图只在有真实照片/插画素材时用（如厂区实景、设备照片、客户 Logo）。
- 位图统一放 `apps/web/src/assets/hud/`，用 `import` 走 Vite 打包，不写公网地址。
- 统一 4 个色相的约束不变：装饰只用 accent 一个色相 + 透明度分层，不引入第二个主色，否则会和图表系列色打架。

## 38. 单值主卡（hero）规范（2026-12-01）

上一节给的 `HudDecor` 装饰要有地方落，否则只能做成"贴在数字上的斑"。参照线上真实大屏（「100 分」「0 万方」那种单值大卡），补一类**单值主卡**：左主指标大数字 + 右副指标竖排，装饰挂在主卡主区的底部。

### 38.1 形态与尺寸

- 组件：`FreeStatCard` 的 `layout: 'hero'`（默认 `row`，即原来的横排指标条）；数据仍走同一个 `items/cards` 数组，**首项自动升为主指标，其余降为右侧副指标**，不新增数据契约。
- 面板高度：`ScreenPage.panelStyle` 对 `layout==='hero'` 给 `176px`（横排条维持 `108px`）。176 是能同时装下 `56px` 数字 + 装饰底座的下限，再矮装饰就会压到数字。
- 横向比例：主区 `flex:1`，副区 `0 0 38%`，中间一条 1px 竖分隔线；主数字 `clamp(38px, 3.1vw, 56px)`，副指标 `clamp(18px, 1.35vw, 26px)`。
- 主区底部的光晕/刻度弧按数值语义自动选：含 `%|率|达成|完成|可用|质量|指数|评分` 给 `arc`，否则 `glow`。

### 38.2 装配规则 `applyHeroCards`

`industry-templates.ts` 在 `applyRegionIcons()` 之后调用：**子页里第一个 `FreeStatCard`**（多指标 ≥2）改 `layout='hero'`；首页与横向 KPI 条保持 `row`。理由：整屏都放巨型数字会失去层次，一页一个主卡刚好形成"焦点指标 → 趋势 → 明细"的阅读顺序。

实测 `proj-pipe-ui` / `proj-pipeline-mine` 共 10 个子页命中（`nav1~4` × 2 项目 + 天然气子页）。

### 38.3 装饰必须用冷色（`--decor-color`）

第一版把装饰直接取 `glowColor`，在 `power-amber` 主题下是橙色：橙色的 50% 透明叠在深蓝上发土黄，看着像污渍而不是光。所以 `ThemeManager` 新增一个派生 Token：

- `--decor-color` = 主题 `glowColor`，但**暖色（色相 15°~200° 之外判暖，实际命中橙/黄/红区间）一律回落 `#39D6F6`**；
- 数字保持主题暖色（橙/金），装饰用冷蓝 —— 冷暖对比才是工业大屏"发光感"的来源；
- `HudDecor` 默认取 `var(--decor-color, var(--accent))`，业务侧不再各自指定颜色。

一句话口径：**数字用主题色，光用冷色，两者不共用同一个变量。**

### 38.4 顺带修掉的一处遮挡

`AiCopilotLauncher` 原先 `right:20px; bottom:24px`，在 27.6% 右列 + 底部条的布局里正好压在"处置效率"第三个 KPI 上（把重复告警数盖住）。改为 `right:10px; bottom:12px`、头像 42px、标签宽度 44px，落进面板右边界到视口的留白里；实测 1024 宽度级别下不再遮挡数据。

## 39. 主卡二次增强：真实进度弧 + 迷你趋势线

### 39.1 刻度弧按真实数值填充
`HudDecor` 新增 `progress?: number | null`（0~1）。半环几何固定为圆心 `(120,78)`、半径 `60`，0 在左、1 在右，路径按 `a = π - π·p` 求端点，绘制三层：底层虚刻度（透明度 .45）、亮弧 `stroke-width 3.4`、同路径宽描边 `9 / .35` 做辉光，端点 4.4px 实心点 + 9px 光斑。

`FreeStatCard` 的 `heroProgress` 只在主指标是百分比时给值（`value` 或 `unit` 命中 `%|％`），其余为 `null` —— 绝对量（人数、条数、分钟）不画比例弧，避免"98 人占满弧"这种失真。

### 39.2 弧模式布局
- 弧不压在数字上：`.hero-decor.d-arc` 定位 `left:0; top:0; width:100%; height:76%;`，数字与标签落到弧下方（`justify-content:flex-end`）。
- 弧模式数字化：`clamp(30px, 2.35vw, 43px)`，因为右列面板内容宽约 210px，56px 的数字会把弧撑破。
- 弧模式整体居中（`align-items:center` + 标签 `justify-content:center`），数字落在半环正下方。

### 39.3 迷你趋势线（spark）
- 数据来源：装配端 `applyHeroCards()` 在同页 `FreeChart` 里找**同名指标序列**写入 `items[0].spark`（最近 8 点）。
- 匹配规则：先去掉括号注释，再去掉 `今日/当日/本月/累计/合计/总数/总量/数量/个数/次数/占比/构成/总` 这类通用尾词，只留指标本体（采区、巷道、告警、管线、场站…），要求互相包含且长度 ≥ 2。这条规则是为了挡住"皮带今日"被"今日"串到无关序列上。
- 渲染：绝对定位在 `.hero-main` 底部（`left 8 / right 10 / bottom 6 / height 30`），**线宽 1.1、无面积填充、颜色固定取 `--decor-color`**（冷色），透明度 .55，端点 1.7px 光点；弧模式不画 spark（会和弧打架）。没有真实序列就不画，不做随机走势。
- 实测命中 8 处（mine nav1 采区 / nav2 巷道 / nav4 今日告警，天然气 nav1 管线 / nav2 场站，两份项目各一套）；"皮带今日"因匹配不到同类序列被正确跳过。

### 39.4 顺带修掉的两个存量缺陷
- **同页重复 zone**：气体项目 `page-natural-gas-nav1/nav2` 的第二张 `FreeStatCard`（关键指标 / 运行质量）此前硬编码 `id=s1 + zone=left-top`，与首卡完全重叠，表现为左列面板错位、表格被压。已改为 `id=s6 / zone=right-middle`，右列变为 图表 + KPI 条 + 表格 三块。
- **中区组态走错场景**：气体项目子页 `industry` 被写成 `generic`（渲染出大块厂房板），改为 `gas`，走 `OILGAS` 竖向工艺链（进站阀组 → 过滤分离器 → 计量橇 → 调压橇 → 分输出站 → T-101~104 罐区）。

## 40. 公共工业级能力层（与具体项目解耦）

这一层不为某个客户/某张屏服务：它只依赖 `PageConfig`/`DataBinding` 这类通用契约，任何行业模板、任何被 AI 装配出来的页面都自动获得。判断标准是——**换一个项目、换一个行业，代码一行不改仍然成立**。

### 40.1 统一数据通道 `core/poll-scheduler.ts`

所有 `binding.poll` 的 REST 轮询不再各自 `setInterval`，统一注册到调度器：

| 问题（现场常见） | 处理 |
|---|---|
| 同一 URL 被多个面板轮询 | `method+url+params` 作去重键，上一轮未返回则本次跳过，共享同一个 in-flight promise |
| N 个定时器抖动、相位错乱 | 单一时序源 500ms tick，任务各自记 `nextAt` |
| 页面隐藏后回来数据是旧的 | `visibilitychange` 暂停；恢复可见时把过期任务的 `nextAt` 拨到当下，下一拍统一补拉 |
| 接口挂了仍按原频率重试 | 连续失败按 2/4/8/16 倍退避，封顶 6 倍；一次成功立即复位 |
| 定时器泄漏 | `dispose()` 从集合里摘掉，`data-bridge` 卸载时调用 |

`pollStats()` 暴露 `{total, running, backoff}`，可接到运维面板看"哪块屏在重试"。

### 40.2 大屏性能守护 `core/perf-guard.ts`

按**实测帧率**降级，而不是猜设备型号。2.5s 一个窗口，`fps<40` 连续两窗降一级，`fps>52` 连续三窗升一级（回升更保守，避免抖动）。

| 级别 | `<html data-perf>` | 关掉什么 |
|---|---|---|
| 0 | high | 全效果 |
| 1 | mid | CSS 动画/过渡（`animation-duration:0s`） |
| 2 | low | 混合模式、辉光文字阴影；3D `pixelRatio→1`、停自动旋转 |
| 3 | min | 再关面板阴影；3D `pixelRatio→0.75`；装饰层 `display:none` |

- 3D 侧监听 `ssai:perf` 事件按级别调 `setPixelRatio` 与 `controls.autoRotate`，不重建场景。
- 图表本来首帧就 `animation:false`（内嵌视口 rAF 被节流会停在首帧），这里不重复处理。
- 现场验收可 `?perf=0..3` 强制锁定级别同屏对比；`perfGuard.lock(n)` 亦可。

### 40.3 已沉淀的公共资产（换项目直接复用）

| 资产 | 位置 | 作用 |
|---|---|---|
| 设计 token 与通用类 | `styles/screen-system.css`（`--sx-*`） | 面板/标签/按钮/表格/图表色板，主题无关 |
| 布局预设 | `core/layout-presets.ts` | 三栏 overlay / 抽屉版，1920×1080 绝对定位 |
| 列表/图表/场景选型 | `core/style-catalog.ts` | 内容形态 → 组件变体，装配端统一判定 |
| 图标与装饰 | `components/charts/HudIcon.vue`、`HudDecor.vue` | 18 枚离线图标 + glow/arc/grid 装饰（含真实进度弧） |
| 数据通道 / 性能守护 | `core/poll-scheduler.ts`、`core/perf-guard.ts` | 见上文 |

### 40.4 边界口径（低代码配置 vs 前端定制 vs 厂商支持）

给需求评审用的判定顺序，已作为装配与验收的默认口径：

1. **配置可实现**：只动 `PageConfig`（region/component/options/binding/layout/theme），不改代码 —— 换列、换图表类型、换列表变体、调 KPI、换场景、接已有接口都属于这一档。
2. **需前端定制**：新增组件形态、新的交互（钻取/联动/图层控制）、新图元或着色逻辑、跨组件编排 —— 进组件库，一次开发全项目复用。
3. **需厂商/数据侧支持**：缺模型资产（glTF/3DTiles）、缺实时点位、缺权限或第三方 SDK 授权 —— 交付前必须落到接口/资产清单，不能用前端写死兜底。

## 41. 公共 GIS / 轨迹 / 契约能力层（跨项目复用）

这一层不绑行业、不绑某一个项目：化工园区、矿山、管网、农业、园区安防都只是换 `layers / points / track` 数据，不改组件与适配器。

### 41.1 分层结构

| 层 | 文件 | 职责 |
|---|---|---|
| 数据契约 | `core/gis/types.ts` | `GisPoint / GisPolygon / GisTrack / GisLayer / GisState / GisAdapter`，状态色统一 `STATUS_COLOR` |
| 二维适配器 | `core/gis/adapter-2d.ts` | 纯 SVG，零依赖、零外网瓦片：网格底图 + 多边形面 + 折线道路 + 测点 + 轨迹双描边 + 回放光点 + 图例 + 指北针/比例尺/HUD 角标 |
| 三维适配器 | `core/gis/adapter-3d.ts` | `import('three')` 按需加载：地面网格、拉伸体块 + 青色边线、管线 Tube、轨迹 Tube + 回放球、测点光柱 + 光环、Raycaster 拾取 |
| 工厂 | `core/gis/index.ts` | `createGisAdapter('2d'|'3d'|'auto')`：先探测 WebGL，不可用或加载失败自动回落二维，并回传实际类型 |
| 组件 | `components/gis/GisCanvas.vue` | `options` 既可整体传入，也兼容渲染引擎把 options 平铺成 props；deep watch 重绘、切适配器重挂、`pick` 事件、降级角标 |
| 组件 | `components/gis/TrackReplay.vue` | 轨迹回放：rAF 播放/暂停、1×/2×/4×、进度条 seek、时间标签、`duration` 独立于采样点时间 |

坐标口径：**不做地理投影**，坐标系由 `viewBox` 决定（米/像素皆可）。需要真实经纬度时只换适配器的 `paintBase`，上层接口不变。

### 41.2 中区安全区（overlay 布局的必修项）

三栏 overlay 布局里 center 面板实际覆盖整屏，地图如果直接铺满会被左右面板和底条压住。`GisCanvas` 新增 `options.safe`：

```json
"safe": { "top": "64px", "left": "27.6%", "right": "27.6%", "bottom": "25.5%" }
```

- `safe` 把整个图面（含回放工具条）收进可见中区；`viewBox` 比例应与安全区比例接近（约 1.16:1），否则会留黑边或压扁。
- 安全区数值不是组件写死的：左右 27.6%、底条 25.5% 来自 `layout-presets.ts`，换布局时同步改配置即可。

### 41.3 渲染引擎的 props 下发口径（踩坑记录）

`ScreenPage` 用 `v-bind="r.options"` 平铺下发，不是 `:options="r.options"`。所以组件既可能收到 `options` 对象，也可能收到 `layers/points/track/...` 一堆平铺 props。公共组件必须两种都认：

```ts
const attrs = useAttrs();
const DATA_KEYS = ['viewBox', 'layers', 'points', 'legend', 'caption', 'hint', 'adapter', 'track', 'duration', 'safe'];
const opts = computed(() => ({ ...(props.options ?? {}), ...pick(attrs, DATA_KEYS) }));
```

只声明 `options` 而不读 `attrs`，会出现「DOM 有 svg、画面空白」——数据根本没进 state。

### 41.4 组件契约文档自动生成

单一事实源是代码：注册表 `components/registry.ts`（注册名/分类/绑定/依赖/状态）+ 组件内 `defineProps`（真实参数）。

```bash
pnpm docs:components        # node scripts/gen-component-docs.mjs
```

产物 `docs/component-contracts.md`：总表（21 个注册组件）+ 每个组件的参数表。脚本会做两项阻断：`status: ready` 但找不到实现文件、或声明了 props 却解析不出来。文档随代码走，避免「文档写一套、组件是另一套」。

### 41.5 验收口径

1. 二维：`page-mine-track` 中区轨迹、测点、图例、指北针、比例尺全部落在安全区内，回放工具条不被底条遮挡。
2. 三维：同一份 `layers/points/track` 把 `adapter` 改 `3d` 即切换，无需改数据结构；无 GPU 环境自动降级并显示角标。
3. 契约：改任一组件 props 后重跑 `pnpm docs:components`，文档 diff 必须只反映真实变更。

## 42. 管理后台自动生成：Domain Manifest 单一事实源（2026-12-02）

### 42.1 问题与做法

前端不是一堆页面，而是一组业务域：报警、视频、人员、设备、工单……每个域都有字段、状态机、动作、权限、字典、通知、帮助。过去的做法是每加一个域就分别改菜单、权限表、字典、列表、文档，五处漂移。

本轮把「域」本身变成唯一事实源：`apps/server/src/modules/admin/domains.ts` 用 `DomainManifest` 描述一个域，后台的菜单树、权限点、字典项、列表列、处置动作、帮助页全部从它派生。新增一个域 = 往数组里加一个对象，不改前端页面。

```ts
interface DomainDef {
  key: string; name: string; status: 'ready' | 'planned'; summary: string;
  menus: Array<{ key: string; title: string; path: string; perm: string; group: string }>;
  fields: Array<{ key: string; label: string; type: FieldType; width?: number; filter?: boolean; primary?: boolean }>;
  statusField?: string;
  dictionaries: Array<{ key: string; name: string; items: Array<{ value: string; label: string; color?: string }> }>;
  actions: Array<{ key: ActionKey; label: string; perm: string; requireNote?: boolean; visibleIn?: string[]; variant?: string }>;
  workflow: Array<{ from: string; to: string; on: ActionKey; note: string }>;
  notify?: { channels: Array<'inApp' | 'sms' | 'voice' | 'webhook'>; delaySec: number; escalate: Array<{ afterSec: number; to: string }>; template: string };
  help: Array<{ title: string; steps: string[] }>;
  sources: Array<{ name: string; protocol: string; note: string }>;
  api?: { list: string; detail?: string; action?: string };
}
```

### 42.2 报警域：AI 应该替用户想到的东西

「智慧化工报警列表」这句话本身信息量不够，一个可交付的系统必须补全下面这些决策，而不是等用户逐条说：

| 维度 | 本平台的默认答案 | 依据 |
|---|---|---|
| 字段 | 编号 / 时间 / 等级 / 类型 / 区域装置 / 设备 / 测点 / 描述 / 触发值 / 阈值 / 状态 / 确认人 | 化工 DCS 报警台账通行列；触发值与阈值必须成对出现，否则无法判断真假 |
| 分级 | L1 紧急（联锁/可燃气体/硫化氢）、L2 重要（超温超压/周界入侵）、L3 一般、L4 提示 | L1 对应需要 5 分钟内确认并可能触发联锁的工况 |
| 类型 | 工艺 process / 设备 equipment / 安全 safety / 周界 perimeter / 视频 video / 环境 environment | 决定推送对象与处置班组，不只是标签 |
| 状态机 | active → acked → dispatched → closed；active → suppressed（限时屏蔽） | 确认与派工分离，避免「确认即关闭」丢失处置过程 |
| 动作 | ack 确认、dispatch 派工、close 关闭、suppress 屏蔽 | 每个动作校验前置状态 + 必填原因 + 写审计 |
| 推送 | 30s 首推值班班组；5min 未确认升级值班长；15min 再升级装置主管；通道 inApp/sms/webhook | 报警的价值在「叫醒人」，不是列表好看 |
| 数据来源 | DCS/SCADA（OPC UA/Modbus→MQTT 网关）、视频 AI（HTTP 回调/MQTT）、人工上报 | 三类来源对应三种可信度与三种去重策略 |
| 帮助 | 查看确认 / 派工关闭 / 屏蔽误报 三组步骤 | 直接由域清单生成帮助中心正文 |

字段、字典、状态机、推送策略全部落在 `ALARM_DOMAIN`，前端 `AdminAlarmPage.vue` 只负责渲染，不再硬编码列。

### 42.3 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/bootstrap?role=` | 产品名、当前用户、按角色过滤的菜单树、域摘要、字典、角标计数 |
| GET | `/api/admin/alarms` | 筛选：status/level/typeCode/siteId/keyword/from/to/page/pageSize |
| GET | `/api/admin/alarms/:id` | 详情 + 近 7 天同类报警 + 推送记录 |
| POST | `/api/admin/alarms/:id/action` | `{action, note?, assignee?, minutes?, actor?}`，状态校验失败返回 400 |
| GET | `/api/admin/alarm-suppress` | 屏蔽记录（域、范围、到期时间、原因、操作人） |
| GET/PATCH | `/api/admin/configs/:key` | 系统配置读写 |
| GET | `/api/admin/users` `/roles` `/dicts` `/audit` `/video/cameras` `/help` `/domains` | 系统域与帮助中心数据 |

数据落在独立表：`admin_user`、`admin_role`、`sys_dict`、`sys_config`、`admin_audit`、`alarm_suppress`、`notify_record`，与业务事件表 `event` 解耦。演示数据：4 个化工站点（乙烯装置区、罐区、公用工程区、园区周界西段）、6 台资产、12 条化工报警，历史管道报警保留以验证多项目共存。

### 42.4 前端

- `/admin` —— `AdminLayout`（侧栏按域分组、顶栏待确认/L1 计数、角色切换演示）+ 总览（4 KPI、域卡片、最近操作）。
- `/admin/alarm/{list,records,suppress,rules}` —— 同一页面四态：实时列表、关闭记录、屏蔽台账、规则说明。列表支持组合筛选、分页、CSV 导出、详情抽屉（同点位趋势、同类报警、推送记录）、动作弹窗（原因必填）。`?focus=AL-CH-0001` 可从大屏/通知直达单条。
- `/admin/video/{cameras,events}` —— 点位目录、在线状态、可用协议、录像天数、AI 能力；实时预览支持 WebRTC/HLS/FLV/MP4 自动降级与地址配置，视频事件来自报警域的周界/烟火/视频类报警。
- `/admin/system/{users,roles,dicts,audit,configs}` —— 用户、角色权限（权限码即域清单里的 key）、字典、操作日志、系统配置。
- `/help` —— 帮助中心站点：域目录、步骤搜索、处置流程表、数据来源表、字段字典，支持一键下载 Markdown 操作手册与 CSV 字段字典。

### 42.5 新增一个域的操作

1. 在 `domains.ts` 增加 `XXX_DOMAIN`（字段、字典、状态机、动作、通知、帮助、来源）。
2. 在 `DOMAINS` 数组注册；菜单/权限/字典自动进入 `bootstrap`。
3. 服务端补该域的数据查询与动作（沿用 `assertTransition` + `audit` + `notify`）。
4. 前端复用 `AdminListPage` 模式或新增一个页面，路由指向同一 Layout。
5. `/help` 自动出现该域，无需另写文档。

### 42.6 验收

1. `curl /api/admin/bootstrap` 返回 3 个域、菜单 3 组、计数字段齐全。
2. `ack` 一条 active 报警：状态变 `acked`、`admin_audit` 新增一条、`notify_record` 新增一条；对 `acked` 再次 `ack` 返回 400。
3. 前端 `vue-tsc --noEmit` EXIT 0；`/admin`、`/admin/alarm/list`、`/admin/system/roles`、`/help` 四页 headless 截图无空白、无溢出。
4. 帮助中心「下载操作手册」得到含全部域步骤与字段表的 Markdown。

## 43. 视频流：WebRTC / HLS / FLV / MP4 一套播放器（2026-12-02）

### 43.1 决策

现场视频协议不统一：新建园区倾向 GB/T 28181 + 流媒体网关，老站用海康/大华 SDK 出 HLS 或 FLV，指挥席要求低延时则走 WebRTC。平台不做「只支持一种」的赌注，也不在浏览器里做转码，而是**每种协议都存地址、同一套播放器按优先级自动降级**：

| 协议 | 地址形态 | 延时 | 依赖 | 适用 |
|---|---|---|---|---|
| WebRTC | 标准 WHEP（`https://host/whep`）或 `webrtc://host/app/stream`（ZLMediaKit） | 200~500ms | 浏览器原生 RTCPeerConnection；内网需放行 UDP/TCP 8000 或 TURN | 指挥席、联动弹窗、云台操作 |
| HLS | `https://host/live/cam.m3u8` | 3~10s | 原生 Safari，其他浏览器按需加载 `hls.js` | 大屏轮播、弱网、跨网段 |
| HTTP-FLV | `https://host/live/cam.flv` 或 `ws(s)://...flv` | 1~3s | 按需加载 `mpegts.js`，走 MSE | 值班室常看、低延时但兼容性略差 |
| MP4 | `https://host/demo.mp4` | 点播 | 浏览器原生 | 演示片源、录像片段、离线取证 |

`hls.js`、`mpegts.js` 都是本地 npm 依赖、随构建打包，不引外网 CDN。RTSP 不在浏览器兼容范围内，明确提示「需网关转 WebRTC/HLS/FLV」，避免给用户一个假装能播的地址框。

### 43.2 播放器行为（`components/media/VideoPlayer.vue`）

1. 读 `streams` 与 `preferred`，按优先级生成候选链；只保留已配置的协议。
2. 每个协议 8 秒看门狗（WebRTC 10 秒），未进入 `playing` 即判失败并自动尝试下一个；全部失败时汇总每一步的错误。
3. 左上角常驻协议角标与播放秒数；父组件收到 `status` 事件（protocol/state/ms/error），用于展示「首帧 35ms」「连接超时」等交付证据。
4. 切换协议、修改地址、关闭弹窗都会销毁 hls/mpegts 实例、停轨道、清 `srcObject`，避免句柄泄漏。
5. FLV 的相对地址会先转绝对 URL，否则 mpegts.js 的 Worker 里 `fetch` 解析失败（本轮实测踩到）。
6. WebRTC 为 recvonly 双 transceiver，等待 ICE 收集完成（最多 1.5s）后一次性 POST SDP，兼容不做 trickle 的 WHEP 服务端。

### 43.3 WebRTC 两种信令

- **WHEP**：直接把 `https://host/whep` 作为端点，`POST application/sdp` 发 offer，响应体作为 answer。适合 MediaMTX、SRS、Go2RTC 等。
- **ZLMediaKit**：填 `webrtc://host:port/app/stream`，播放器自动改写成 `http(s)://host:port/index/api/webrtc?app=...&stream=...&type=play`，同样 POST offer 拿 answer。现场用 ZLM 时不需要再让集成商拼 API 地址。

### 43.4 存储与接口

- 表 `video_stream(camera_id, webrtc, hls, flv, mp4, preferred, updated_at)`，与资产表分离；点位目录仍在 `asset.asset_type='camera'`。
- `GET /api/admin/video/cameras` 返回 `streams`、`protocols`、`preferred`，列表直接显示「HLS / FLV / MP4」。
- `PATCH /api/admin/video/cameras/:id/streams` 校验 scheme（`http(s)/ws(s)/相对路径`，WebRTC 额外允许 `webrtc://`），至少一种地址，写入 `admin_audit`，立即生效。
- 演示数据：CA-06..CA-09 四路化工点位，统一挂 `/video-demo/hls/index.m3u8`、`/video-demo/demo.flv`、`/video-demo/demo.mp4`；片源由 AI 生成的化工夜景图 + ffmpeg 8 秒缓慢推镜，明确标注「演示片源，非现场实时流」。

### 43.5 验收

1. HLS：`readyState=4`、`currentTime` 前进、角标显示 `HLS`，首帧 35ms。
2. FLV：mpegts.js 输出 `Parsed AVCDecoderConfigurationRecord` → `MediaSource` 播放，`readyState=4`、`currentTime` 前进。
3. MP4：原生播放，`readyState=4`。
4. 自动降级：未配 WebRTC 时直接从 HLS 开始；把 HLS 置空、FLV 置错，应降级到 MP4 并在失败汇总里列出各协议错误。
5. 配置接口：非法 `rtsp://` 返回 400；保存后操作日志出现 `video.stream.update`。
6. WebRTC 代码路径已实现但本轮未接真实信令服务器，现场联调时以 WHEP 或 ZLM 地址验证。

## 44. 系统管理：从「只读列表」补齐为完整操作闭环（2026-12-02）

### 44.1 结论

系统管理不再只是展示页。用户、角色、字典均支持新增 / 编辑 / 删除，用户额外支持重置密码、启停、角色分配；所有页面带关键词搜索与分页；配置项可改；操作日志只读但可按人、动作、对象、结果检索。所有写操作先做服务端校验，再落库、写 `admin_audit`，前端只做展示与二次确认。

| 对象 | 新增 | 编辑 | 删除 | 其他 | 搜索 |
|---|---|---|---|---|---|
| 用户 | 账号/姓名/组织/手机/角色/初始密码 | 姓名/组织/手机/角色/状态 | 有，内置管理员与最后一名管理员受保护 | 重置密码、启用/停用 | 账号、姓名、组织、手机、角色 |
| 角色 | 编码/名称/权限点/状态 | 名称/权限点/状态 | 有，仍有成员时拒绝 | 分组全选、权限码展示 | 名称、编码、权限码 |
| 字典 | 类型/标签/值/状态色/排序 | 标签/值/状态色/排序 | 有 | 按类型分组、组内新增 | 类型、标签、值 |
| 配置 | 预置 key，不开放随意新增 | 值 | 不开放删除，避免误删运行参数 | 保存即审计 | key、说明 |
| 日志 | — | — | — | 只读，分页 | 操作人、动作、对象、结果、参数 |

### 44.2 存储与口令

- `admin_user` 增列 `password_hash`；启动时用 `ALTER TABLE` 做幂等迁移，旧库无需重建。
- 口令使用 Node 内置 `scrypt`，按 `salt:hash` 存储，salt 为 16 字节随机值；接口与日志均不回传、不记录明文。
- 密码策略：6~64 位，必须同时包含字母和数字；重置密码写入 `system.user.reset_password` 审计，参数只记 `{reset:true}`。
- 演示库首次初始化会为 `admin/duty01/hse01` 写入初始口令；已有非空 hash 不会被覆盖，避免重启重置用户改过的密码。

### 44.3 权限点

`SYSTEM_PERMS` 在 Domain Manifest 中登记细粒度权限，`allPerms()` 一并纳入：

- `system:user` / `system:user:create` / `update` / `delete` / `reset`
- `system:role` / `system:role:create` / `update` / `delete`
- `system:dict` / `system:dict:create` / `update` / `delete`
- `system:audit`、`system:config`、`system:config:update`

`GET /api/admin/permissions` 返回「报警中心 / 视频中心 / 系统管理」三组权限树，角色弹窗直接按组渲染。内置 `admin` 角色每次启动自动补齐全部权限，且禁止改权限、停用、删除；普通角色可自由勾选。

### 44.4 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/users?q=` | 用户列表，含 `roleIds/roleNames/hasPassword` |
| POST | `/api/admin/users` | 新增用户；账号唯一（忽略大小写）、角色必须存在、手机号校验 |
| PATCH | `/api/admin/users/:id` | 编辑资料/角色/状态；账号不可改；内置管理员不可停用 |
| DELETE | `/api/admin/users/:id` | 删除；内置管理员、最后一名启用管理员拒绝 |
| POST | `/api/admin/users/:id/reset-password` | 重置密码，校验强度 |
| GET | `/api/admin/permissions` | 权限树 |
| GET/POST | `/api/admin/roles` | 角色列表（含成员数）/新增 |
| PATCH/DELETE | `/api/admin/roles/:id` | 编辑/删除；内置 admin 保护，有成员拒绝删除 |
| GET/POST | `/api/admin/dicts` | 字典列表/新增 |
| PATCH/DELETE | `/api/admin/dicts/:id` | 编辑/删除；同类型 value 唯一 |
| GET/PATCH | `/api/admin/configs`、`/configs/:key` | 配置查询/修改 |
| GET | `/api/admin/audit?keyword=&actor=&action=&targetType=&result=&page=&pageSize=` | 日志分页检索 |

### 44.5 前端

- `AdminSystemPage.vue` 统一页头：搜索框、刷新、按资源动态显示「新增用户 / 新增角色 / 新增字典项」。
- 列表操作列：编辑、重置密码、启停、删除；删除走自绘确认弹层，说明影响范围，不使用浏览器原生 `confirm`。
- 用户弹窗：账号/姓名/组织/手机/状态/角色卡片多选/初始密码；编辑态账号只读、不显示密码字段。
- 角色弹窗：编码/名称/状态 + 权限组树，支持组全选与逐项勾选；保存后提示「下次进入后台按新权限渲染菜单」。
- 字典弹窗：类型/值/标签/排序/状态色，带实时徽标预览；新增可从组头直接进入并预填类型。
- 日志页：结果筛选、关键词搜索、30 条/页分页；空结果与加载态均有明确提示。

### 44.6 验收

1. 新增用户返回 `{ok,id}`，重复账号返回 400；编辑角色、启停、重置弱口令均按预期拒绝或成功。
2. 删除内置 `u-admin` 返回 400；删除仍有成员的角色返回 400；删除普通用户成功。
3. 新增/编辑/删除角色与字典项均成功，审计出现 `system.role.*`、`system.dict.*`。
4. 日志接口返回 `{items,total,page,pageSize}`，关键词「赵云」能定位到新增用户记录。
5. 前端 UI 实际走通「新增用户 → 列表出现 → 删除确认 → 列表消失」，搜索「赵云」只留 1 行。
6. `vue-tsc --noEmit` EXIT 0；`pnpm --filter @ssai/web build` 成功；四页 1600×913 截图无空白、无溢出。

### 44.7 当前边界

- 后台仍是演示态鉴权：`bootstrap?role=` 按角色过滤菜单，接口未做 token 校验；密码已按生产可用方式存储，但登录拦截尚未接入。接入真实登录时，只需在 bootstrap/接口前加 Guard，并把当前用户角色替换为会话角色。
- 系统配置不允许任意新增/删除，避免误删 `alarm.*`、`video.*` 运行参数；确有扩展需求时应在 Manifest/启动项登记后再开放。
- 操作日志只读是刻意设计，不提供删除入口；需要归档时走数据库备份或外部日志平台。

## 45. 项目工作室：一个项目 = 一个前台 + 一个项目后台（2026-12-02）

### 45.1 设计结论

项目级交付不再拆成「大屏代码 + 六套后台表」，而是把**项目**作为平台内的一等对象：

- **一个项目** = 一个前台（多页面）+ 一个项目后台（同一管理端内的项目上下文）。前台与后台互相跳转，并携带 `tenantId / projectId / pageId`，不丢失当前项目。
- **物理上共用一套平台**：所有项目共用页面引擎、数据桥、管理端菜单与权限体系，按 `tenantId + projectId` 隔离；私有化交付时再按项目导出独立部署包。
- **页面数据源不是六张独立业务表**，而是项目清单里对「页面模块 → 数据接口」的引用。后台维护的是绑定关系，业务数据仍由现场接口 / MQTT / 第三方平台提供。
- **单一事实源**：`forest-template.ts` 同时派生前台页面配置（`regions`）与后台数据源清单（`pages[].modules[]`），避免前台改了、后台不知道。

### 45.2 项目对象

`studio_project` 表（SQLite，`apps/server/.data/app.db`）：

| 字段 | 说明 |
|---|---|
| `id` | 项目 ID，如 `proj-forest` |
| `tenant_id` | 租户，默认 `local-bjgd` |
| `name` | 项目名称，如「智慧林牧业」 |
| `industry` | 行业，如「林牧业」 |
| `template` | 模板键，当前 `forest` |
| `status` | `draft` / `published` |
| `pages_json` | 页面清单：页面、模块、数据源、绑定 |
| `datasets_json` | 演示数据：键为 `<pageId>:<dataset>` |
| `created_at / updated_at` | 时间戳 |

启动时若表为空，自动创建 `proj-forest`「智慧林牧业」，6 页全部发布。已存在项目不会被启动覆盖，避免现场改过的绑定被重置。

### 45.3 模板与页面

当前内置 `forest` 模板，6 个前台页面、每页 6 个模块、共 36 个页面级数据源：

| pageId | key | 页面 | 中心主视觉 |
|---|---|---|---|
| `page-forest-home` | `overview` | 林场总览 | `forest-overview`：林场资源分布 |
| `page-forest-fire` | `fire` | 火险监测 | `forest-fire`：火险分区 / 隔离带 / 瞭望塔 / 水源 |
| `page-forest-patrol` | `patrol` | 巡护管理 | `forest-patrol`：巡护线路 / 打卡点 / 护林站 |
| `page-forest-livestock` | `livestock` | 畜牧存栏 | `forest-livestock`：牧场分区 / 圈舍 / 饮水点 / 转场 |
| `page-forest-ecology` | `ecology` | 生态分析 | `forest-ecology`：生态用地 / 湿地 / 碳汇样地 |
| `page-forest-video` | `video` | 视频监控与 AI 识别 | `forest-video`：视频点位分布（扩展页） |

每页 6 个模块：`kpi`（指标卡）、`mix`（结构环图）、`map`（资源分布）、`rank`（分场对比）、`list`（实时事件）、`detail`（明细台账）。模块 ID 规则 `${pageKey}-kpi|mix|map|rank|list|detail`。

中心 `map` 按页面传入不同 `options.industry`（`forest-overview` / `forest-fire` / `forest-patrol` / `forest-livestock` / `forest-ecology`），每个场景有独立的分区、道路、建筑、监测点与文字标注，不再所有页面共用同一张林班图。节点由 `MAP_NODES[page.key]` 返回，与场景 `viewBox` 坐标对齐；纯 SVG，不依赖在线底图，断网私有化环境同样可显示。

顶部菜单 `MENUS` 展示 5 个业务页（林场总览、火险监测、巡护管理、畜牧存栏、生态分析），视频监控作为第 6 个扩展页保留在项目后台。

### 45.4 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/studio/templates` | 可用项目模板 |
| GET | `/api/studio/projects?tenantId=` | 项目列表与统计（页面/模块/数据源数） |
| POST | `/api/studio/projects` | 一键创建项目，body `{name, industry?, template?, tenantId?}`；同时写入项目清单与 6 页页面配置 |
| GET | `/api/studio/projects/:id?tenantId=` | 项目完整清单（`pages[].modules[].binding`） |
| PATCH | `/api/studio/projects/:id/pages/:pageId/modules/:moduleId/binding` | 修改单个模块数据源，body `{binding, tenantId?}` |
| POST | `/api/studio/projects/:id/publish` | 发布项目 |
| GET | `/api/studio/projects/:id/data/:pageId/:dataset` | 项目数据接口，公开只读、`no-store`；按 `kpi/mix/map/rank/list/detail` 返回不同形状；`list` 读 `studio_record` 记录 |
| GET | `/api/studio/projects/:id/help?tenantId=` | 项目帮助中心：接入指南 + 每页模块/接口/后台操作说明 |
| GET | `/api/studio/projects/:id/collections?tenantId=` | 按页面返回业务集合（列定义 + 记录） |
| POST | `/api/studio/projects/:id/collections/:pageId/:moduleId/records` | 新增业务记录 |
| PATCH | `/api/studio/projects/:id/collections/:pageId/:moduleId/records/:recordId` | 修改业务记录 |
| DELETE | `/api/studio/projects/:id/collections/:pageId/:moduleId/records/:recordId` | 删除业务记录 |

**绑定写回**：`PATCH .../binding` 同时做两件事——更新 `studio_project.pages_json`，并把新绑定写回 `ConfigsService` 的页面配置（`proj-forest:page-forest-*`）。前台刷新后由页面引擎按新地址取数，不需要重新发布前端代码。

**轮询单位**：接口层 `poll` 为毫秒（1000 ~ 3,600,000）；后台表单以「秒」展示，提交时乘 1000。

### 45.4.1 现场接入接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/studio/projects/:id/field-bindings` | 全项目批量绑定现场网关；body `{type:'rest', baseUrl, token?}` 或 `{type:'mqtt', topicPrefix}` |
| GET | `/api/studio/projects/:id/data-sources/status` | 逐模块返回绑定、是否连通、最近耗时、错误原因 |
| POST | `/api/studio/projects/:id/pages/:pageId/modules/:moduleId/test` | 单模块立即联调，返回 `{ok, latency, error, sample}` |
| POST | `/api/studio/projects/:id/ingest/:pageId/:dataset` | MQTT 桥接/网关推送最近值，body `{data}` |

REST 绑定写回结构：

```json
{
  "type": "rest",
  "url": "/api/studio/projects/proj-forest/data/page-forest-fire/kpi",
  "fieldUrl": "http://10.10.20.5:8080/field/proj-forest/page-forest-fire/kpi",
  "method": "GET",
  "poll": 5000
}
```

前台请求本地 `url`，服务端用 `fieldUrl` 向上游取数：轮询周期内复用缓存；3.5 秒超时、非 2xx 或网络错误时回退种子数据，并写入状态。MQTT 绑定没有内置 Broker 客户端，由现场网关把消息推进 `/ingest`。

### 45.5 后台页面

`AdminProjectPage.vue` 是项目后台入口（`/admin/project`）：

- 顶部项目选择 + 刷新 + 一键创建项目；项目卡展示前台页面数、页面模块数、数据源数、项目后台入口。
- 「页面清单」：六页卡片，每页显示模块数、路由、前台预览、业务数据。
- 「页面与数据源」：左侧页面列表，右侧当前页 6 个模块的数据源表格；列包含组件、类型、接口地址、轮询、编辑、数据预览。
- 「业务数据」：按页面展示 `studio_record` 业务集合，支持新增/编辑/删除；保存后前台 `list` 数据源同步。
- 后台侧边栏在带 `projectId` 时按项目的 `pages` 动态生成入口（林牧 6 页 / 天然气 5 页 / 化工 5 页），每个入口进入对应页面的业务数据。
- 项目卡新增「现场接入」：批量绑定 REST 基地址或 MQTT Topic 前缀，逐模块显示连通状态并支持联调。
- 编辑弹窗：REST / MQTT 二选一；REST 填地址、方法、轮询秒数；MQTT 填 Topic、QoS。保存后写回项目清单与页面配置。
- 数据预览：直接请求当前绑定地址，展示返回 JSON，便于现场联调。
- 发布项目：状态置为 `published`，前台与后台都能看到。
- 前台预览：携带 `tenantId / projectId / pageId` 打开大屏；`AdminLayout` 的「返回大屏」同样携带上下文。

### 45.6 前台与后台互通

- 大屏右上角「管理后台」调用 `goAdmin()`，携带当前 `projectId / pageId / tenantId` 跳到 `/admin/project`。
- 管理端「返回大屏」读取当前路由/项目上下文，回到对应项目页面。
- `ScreenPage` 通过 `/api/studio/projects/:id` 取项目名，`ScreenHeader` 显示「智慧林牧业」等项目名，而不是固定平台名。
- 项目内页面共享同一套租户 / 项目上下文；页面菜单的 `path` 只作为项目内路由，不跨项目复用。

### 45.7 验收

1. 启动日志出现 6 次 `page saved: proj-forest:page-forest-*`、`business records seeded: proj-forest → 6 collections` 与 `project created: 智慧林牧业 (proj-forest) pages=6`。
2. `GET /api/studio/projects/proj-forest` 返回 `pageCount=6`、`moduleCount=36`、`dataSourceCount=36`，中心模块为 `IndustryScene` + `map` 数据源，且每页 `industry` 不同。
3. `GET /api/studio/projects/proj-forest/data/page-forest-fire/map` 返回火险瞭望塔/取水点/物资库监测点；`page-forest-patrol/map` 返回巡护打卡点。
4. `PATCH .../home-kpi/binding` 传 `poll=15000` 成功；再查 `GET /api/configs/pages?tenantId=local-bjgd&projectId=proj-forest`，页面 `home-kpi` 的 `poll` 已变为 15000。
5. 1920×1080 截图：左栏指标 + 结构图、中心林牧资源分布、右栏分场对比 + 实时事件、底部明细台账，四区无空白、无溢出。
6. 管理端 1600×913 截图：项目卡、六页清单、36 行数据源表、业务数据表格（每页 5 条）、编辑弹窗均正常。
7. `vue-tsc --noEmit` EXIT 0；后端 `tsc` 除历史 `mcp-server.ts` 19 条外无新增错误。

### 45.8 天然气与化工模板

**天然气（`gas`）**

- 页面：`page-gas-home`（场站总览）、`page-gas-pipeline`（管网监测）、`page-gas-load`（用气负荷）、`page-gas-safety`（安全报警）、`page-gas-efficiency`（能效分析）。
- 中心场景：`gas-overview` 场站工艺组态、`gas-pipeline` 管网拓扑、`gas-load` 负荷分区；安全与能效复用场站组态。
- 业务集合：`records-overview / records-pipeline / records-load / records-safety / records-efficiency`，每套 5 条。
- 演示项目：`GET /api/studio/projects/proj-gas?tenantId=local-bjgd`，`pageCount=5`、`moduleCount=30`、`dataSourceCount=30`。

**化工园区（`chem`）**

- 页面：`page-chem-home`（园区总览）、`page-chem-hazard`（重大危险源）、`page-chem-corridor`（管廊监测）、`page-chem-env`（环保监测）、`page-chem-energy`（能耗分析）。
- 中心场景：`chem-overview` / `chem-hazard` / `chem-env` / `chem-energy` 为化工园区平面（标题按页覆盖），`chem-corridor` 为公共管廊。
- 业务集合：`records-overview / records-hazard / records-corridor / records-env / records-energy`，每套 5 条。
- 演示项目：`proj-chem`，5 页 / 30 模块 / 30 数据源，已发布。
- 三套模板都走同一套 `createProject / collections / records / help / field-bindings` 接口，新增模板不改控制器。

### 45.9 当前边界

- 模板当前有 `forest`（6 页 / 48 数据源，生态分析 8 模块）
- 生态分析页按 3/3/1 布点：左列 KPI + 用地结构环图 + 用地明细表，右列分场对比 + 生态指标 + 修复台账，底部生态项目台账；环图中心显示业务语义标题，不再显示浮点总数。、`gas`（5 页 / 30 数据源）、`chem`（5 页 / 30 数据源）；新增行业模板继续在 `forest-template.ts` 同级新增 `*-template.ts`，并注册到 `TEMPLATES` / `templateBuilders` / `businessCollections`。
- 页面数据接口支持种子数据、后台业务记录、现场 REST 代理和 MQTT 推送最近值四类来源；`?source=seed` 可强制读演示数据。
- 现场 REST 已实现服务端代理、5 秒级缓存、3.5 秒超时、失败回退和逐模块联调；MQTT 当前采用网关桥接 `/ingest`，未内置 Broker 客户端。
- 完整操作与接入手册见 `docs/project-platform-guide.md`；帮助中心可下载操作手册与 API 文档。
- 项目级权限目前复用管理端 `project:*` 权限；多租户细粒度授权（按项目分配角色）尚未落表。
- 私有化「按项目导出独立包」尚未实现；当前共用平台按 `tenantId + projectId` 隔离，导出时再裁剪页面配置、项目清单与运行依赖。
