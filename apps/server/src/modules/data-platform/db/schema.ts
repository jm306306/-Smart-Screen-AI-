/**
 * 平台基准库表结构（SQLite，与 Postgres 兼容的字段类型）
 * 说明：时间统一以 UTC 存储为 `YYYY-MM-DD HH:MM:SS`，接口层再转 +08:00。
 */
export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS org (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  parent_id   TEXT,
  name        TEXT NOT NULL,
  code        TEXT,
  org_type    TEXT,
  sort_no     INTEGER DEFAULT 0,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_org_tenant ON org(tenant_id, parent_id);

CREATE TABLE IF NOT EXISTS site (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  org_id      TEXT NOT NULL,
  name        TEXT NOT NULL,
  code        TEXT,
  site_type   TEXT,
  lng         REAL,
  lat         REAL,
  address     TEXT,
  status      TEXT DEFAULT 'normal',
  meta        TEXT,
  updated_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_site_org ON site(tenant_id, org_id);

CREATE TABLE IF NOT EXISTS asset (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL,
  site_id      TEXT NOT NULL,
  parent_id    TEXT,
  name         TEXT NOT NULL,
  code         TEXT,
  asset_type   TEXT,
  model        TEXT,
  vendor       TEXT,
  install_date TEXT,
  status       TEXT DEFAULT 'online',
  health       REAL,
  meta         TEXT,
  updated_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_asset_site ON asset(tenant_id, site_id, asset_type);

CREATE TABLE IF NOT EXISTS point (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  asset_id    TEXT NOT NULL,
  name        TEXT NOT NULL,
  code        TEXT,
  metric      TEXT NOT NULL,
  unit        TEXT,
  data_type   TEXT DEFAULT 'float',
  normal_min  REAL,
  normal_max  REAL,
  precision_  INTEGER DEFAULT 2,
  quality     TEXT DEFAULT 'good',
  meta        TEXT
);
CREATE INDEX IF NOT EXISTS idx_point_asset ON point(tenant_id, asset_id, metric);

-- 网关接入凭证：现场网关用 X-Device-Key 推数，一个 key 绑一个 gateway_id
CREATE TABLE IF NOT EXISTS device_key (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  gateway_id  TEXT NOT NULL,
  name        TEXT NOT NULL,
  prefix      TEXT NOT NULL,
  key_hash    TEXT NOT NULL,
  status      TEXT DEFAULT 'enabled',
  last_used   TEXT,
  created_at  TEXT,
  created_by  TEXT
);
CREATE INDEX IF NOT EXISTS idx_device_key_gateway ON device_key(tenant_id, gateway_id);

CREATE TABLE IF NOT EXISTS reading (
  point_id   TEXT NOT NULL,
  ts         TEXT NOT NULL,
  value      REAL,
  value_text TEXT,
  quality    TEXT DEFAULT 'good',
  source     TEXT,
  PRIMARY KEY (point_id, ts)
);
CREATE INDEX IF NOT EXISTS idx_reading_ts ON reading(ts);

CREATE TABLE IF NOT EXISTS event (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  site_id       TEXT,
  asset_id      TEXT,
  point_id      TEXT,
  link_id       TEXT,
  level         TEXT NOT NULL,
  type_code     TEXT,
  type_name     TEXT,
  status        TEXT NOT NULL,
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
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_dedup ON event(tenant_id, dedup_key);
CREATE INDEX IF NOT EXISTS idx_event_query ON event(tenant_id, event_type, occur_time, level, status);
CREATE INDEX IF NOT EXISTS idx_event_object ON event(tenant_id, site_id, asset_id);

CREATE TABLE IF NOT EXISTS event_group (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL,
  parent_event_id TEXT,
  rule            TEXT,
  member_count    INTEGER DEFAULT 0,
  start_time      TEXT,
  end_time        TEXT,
  site_ids        TEXT
);

CREATE TABLE IF NOT EXISTS link (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  link_type     TEXT NOT NULL,
  from_id       TEXT NOT NULL,
  to_id         TEXT NOT NULL,
  from_type     TEXT DEFAULT 'site',
  to_type       TEXT DEFAULT 'site',
  name          TEXT,
  code          TEXT,
  geometry      TEXT,
  direction     TEXT DEFAULT 'forward',
  capacity      REAL,
  capacity_unit TEXT,
  status        TEXT DEFAULT 'normal',
  meta          TEXT
);
CREATE INDEX IF NOT EXISTS idx_link_from ON link(tenant_id, from_id);
CREATE INDEX IF NOT EXISTS idx_link_to   ON link(tenant_id, to_id);

CREATE TABLE IF NOT EXISTS work_order (
  id          TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL,
  alarm_id    TEXT,
  site_id     TEXT,
  wo_type     TEXT,
  priority    TEXT,
  status      TEXT DEFAULT 'open',
  assignee    TEXT,
  title       TEXT,
  note        TEXT,
  result      TEXT,
  created_at  TEXT NOT NULL,
  closed_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_wo_query ON work_order(tenant_id, status, created_at);

CREATE TABLE IF NOT EXISTS knowledge_doc (
  id         TEXT PRIMARY KEY,
  tenant_id  TEXT NOT NULL,
  industry   TEXT,
  doc_type   TEXT,
  title      TEXT NOT NULL,
  content    TEXT,
  version    TEXT,
  tags       TEXT
);

CREATE TABLE IF NOT EXISTS action_log (
  id               TEXT PRIMARY KEY,
  tenant_id        TEXT NOT NULL,
  actor_id         TEXT,
  actor_type       TEXT,
  action           TEXT NOT NULL,
  target_type      TEXT,
  target_id        TEXT,
  params           TEXT,
  rollback_payload TEXT,
  status           TEXT,
  executed_at      TEXT,
  rolled_back_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_action_target ON action_log(tenant_id, target_id, executed_at);

-- AI 强化样本五元组：上下文 / AI 结论 / 人工结论 / 处置动作 / 结果。
-- 回流前必须脱敏评审；原始测点时序与台账明细不入此表（§28.3 / §28.5）。
CREATE TABLE IF NOT EXISTS ai_trace (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  kind          TEXT NOT NULL,
  context_json  TEXT NOT NULL,
  ai_result     TEXT,
  human_result  TEXT,
  action        TEXT,
  outcome       TEXT,
  model_version TEXT,
  tool_version  TEXT,
  event_id      TEXT,
  status        TEXT DEFAULT 'pending',
  created_at    TEXT NOT NULL,
  reviewed_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_trace_tenant ON ai_trace(tenant_id, kind, created_at);

-- 兼容视图：报警是事件的一种；对象统一寻址只读视图
CREATE VIEW IF NOT EXISTS alarm AS
  SELECT * FROM event WHERE event_type = 'alarm';

CREATE VIEW IF NOT EXISTS object_ref AS
  SELECT tenant_id, 'site' AS object_type, id, name FROM site
  UNION ALL SELECT tenant_id, 'asset', id, name FROM asset
  UNION ALL SELECT tenant_id, 'link',  id, name FROM link
  UNION ALL SELECT tenant_id, 'point', id, name FROM point;
`;
