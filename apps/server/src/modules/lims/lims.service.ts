import { reportPdf } from './report-pdf';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { ObjectStore } from '../../common/object-store';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as XLSX from 'xlsx';
import { AdminService, parseIds } from '../admin/admin.service';
import { DatabaseService } from '../data-platform/db/database.service';

/**
 * 检测实验室（LIMS）· 最小可交付闭环
 *
 * 这一版只做"一条链"：任务单 → 样品 → 检测项 → 录入 → 校核 → 审核 → 批准。
 * 不做采样排单、报告排版、仪器协议、试剂库存——那些是后续批次，见方案文档。
 *
 * 三条设计底线（也是 LIMS 和普通业务后台的区别）：
 *  1. 结果一旦签过字就锁死。改数只能走"变更申请"，不能在原记录上覆盖。
 *  2. 签名必须重新输密码，且签名绑定"当时的结果内容"哈希。事后改数会让签名对不上。
 *  3. 审计只追加、按哈希链串起来，任何一条被改/被删都能被 verify 检出来。
 */

// 私有化部署默认一套实例一个租户。共享 SaaS 模式将在后续把租户改为请求级上下文。
const TENANT = process.env.SSAI_TENANT_ID?.trim() || 'local-bjgd';

/** 报告二维码里写的对外地址（客户手机扫码要能打开；私有化部署改成对外的域名） */
const PUBLIC_BASE = (process.env.SSAI_PUBLIC_BASE?.trim() || 'http://localhost:5173').replace(/\/+$/, '');

// qrcode 没有自带类型声明，按 CommonJS 取，只用来把验真链接画成二维码
// eslint-disable-next-line @typescript-eslint/no-var-requires
const QRCode = require('qrcode') as {
  toDataURL(text: string, opts?: Record<string, unknown>): Promise<string>;
  toString(text: string, opts?: Record<string, unknown>): Promise<string>;
};

/**
 * 单位换算白名单：只做"同一量纲内"的换算，跨量纲（如 mg/L → mg/kg）一律拒绝。
 * 配置化是为了让客户能自己加，而不是每次找开发改代码；换算系数都写死在一处，评审时能逐条对。
 */
export const UNIT_CONVERSIONS: Array<{ from: string; to: string; factor: number }> = [
  { from: 'μg/L', to: 'mg/L', factor: 1e-3 },
  { from: 'ug/L', to: 'mg/L', factor: 1e-3 },
  { from: 'ng/L', to: 'mg/L', factor: 1e-6 },
  { from: 'g/L', to: 'mg/L', factor: 1e3 },
  { from: 'μg/m³', to: 'mg/m³', factor: 1e-3 },
  { from: 'ug/m³', to: 'mg/m³', factor: 1e-3 },
  { from: 'mg/m3', to: 'mg/m³', factor: 1 },
  { from: 'μg/m3', to: 'mg/m³', factor: 1e-3 },
];

/**
 * 人员授权项目按完整 token 匹配，避免项目代码 A12 错误命中 A123。
 */
export function staffCertificateCovers(items: unknown, itemCode: string, itemName: string): boolean {
  const tokens = String(items ?? '').split(/[，,、；;\n\r\t]+|\s{2,}/).map((x) => x.trim()).filter(Boolean);
  return tokens.includes(itemCode.trim()) || tokens.includes(itemName.trim());
}

/**
 * 数字修约按 GB/T 8170 的"四舍六入五成双"：
 * 5 后面没有有效数字时看前一位奇偶（银行家舍入），避免大量 0.5 一律进位造成的系统性偏高。
 */
export function roundHalfEven(x: number, decimals: number): number {
  if (!Number.isFinite(x)) return x;
  const d = Math.max(0, Math.min(6, Math.trunc(decimals)));
  const m = 10 ** d;
  const y = x * m;
  const sign = y < 0 ? -1 : 1;
  const abs = Math.abs(y);
  const floor = Math.floor(abs);
  const diff = abs - floor;
  let r: number;
  if (Math.abs(diff - 0.5) < 1e-9) r = floor % 2 === 0 ? floor : floor + 1;
  else r = Math.round(abs);
  return (sign * r) / m;
}

/** 检测项状态机：只允许沿这条线走，不允许回退或跳跃 */
export const TASK_FLOW = ['pending', 'entered', 'crossed', 'reviewed', 'approved'] as const;
export type TaskStatus = (typeof TASK_FLOW)[number];

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  pending: '待录入',
  entered: '待校核',
  crossed: '待审核',
  reviewed: '待批准',
  approved: '已批准',
};

/** 现场派工状态机：派出去 → 接单 / 拒单；接单 → 报完成；撤回是调度侧动作，任何时候都能收 */
export const FIELD_JOB_FLOW = ['dispatched', 'accepted', 'rejected', 'done', 'cancelled'] as const;
export type FieldJobStatus = (typeof FIELD_JOB_FLOW)[number];
export const FIELD_JOB_LABEL: Record<FieldJobStatus, string> = {
  dispatched: '待接单',
  accepted: '已接单',
  rejected: '已拒单',
  done: '已完成',
  cancelled: '已撤回',
};

/**
 * 签字步骤是"配置"不是"if 堆"：
 * 客户要加一级"技术负责人复核"，只在这张表里加一行，状态机、权限校验、界面按钮都跟着走。
 */
export const SIGN_STEPS: Array<{
  step: string; label: string; perm: string; from: TaskStatus; to: TaskStatus;
}> = [
  { step: 'cross', label: '校核', perm: 'lims:task:cross', from: 'entered', to: 'crossed' },
  { step: 'review', label: '审核', perm: 'lims:task:review', from: 'crossed', to: 'reviewed' },
  { step: 'approve', label: '批准', perm: 'lims:task:approve', from: 'reviewed', to: 'approved' },
];

/**
 * 质控规则：阈值是"配置"不是"硬编码"，客户评审时最常问的就是"你这个 20% 哪来的"。
 * 现在集中在这一张表里，改口径只改这里 + 审计里留版本号。
 */
export const QC_KINDS: Array<{ key: string; label: string; hint: string }> = [
  { key: 'blank', label: '空白样', hint: '空白测定值应低于方法检出限（未维护检出限时按限值 1/10 估算）' },
  { key: 'parallel', label: '平行样', hint: '两次平行测定，相对偏差 RPD 应 ≤ 20%' },
  { key: 'spike', label: '加标回收', hint: '回收率应在 80%–120% 之间' },
  { key: 'curve', label: '标准曲线', hint: '相关系数 r 应 ≥ 0.999' },
];

export const QC_RULES = {
  parallelMaxRpd: 20,
  spikeLow: 80,
  spikeHigh: 120,
  curveMinR: 0.999,
  /** 未维护检出限时，空白样按"限值的 1/10"作硬上限（并在 reason 里写明是估算） */
  blankLimitRatio: 0.1,
};

/** 标准曲线的一个浓度点：x=浓度，y=仪器响应值 */
export type CurvePoint = { level?: string; x: number; y: number };

/**
 * 多点线性拟合（最小二乘）。
 * - linear：普通最小二乘
 * - linear_1x：1/x 加权，低浓度点权重更大（痕量分析常用，避免高点把低点"吃掉"）
 * r 用未加权皮尔逊相关系数，和评审手上那把尺子一致；r² 直接由 r 平方得到。
 */
export function fitCurve(points: CurvePoint[], mode: 'linear' | 'linear_1x' = 'linear') {
  const pts = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length < 3) throw new BadRequestException('标准曲线至少要有 3 个浓度点（常规做法 5–7 个）');
  if (new Set(pts.map((p) => p.x)).size < 2) throw new BadRequestException('浓度点不能全一样，至少要有两个不同浓度');

  const w = pts.map((p) => (mode === 'linear_1x' && p.x > 0 ? 1 / p.x : 1));
  const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
  const sw = sum(w);
  const swx = sum(pts.map((p, i) => w[i] * p.x));
  const swy = sum(pts.map((p, i) => w[i] * p.y));
  const swxx = sum(pts.map((p, i) => w[i] * p.x * p.x));
  const swxy = sum(pts.map((p, i) => w[i] * p.x * p.y));
  const den = sw * swxx - swx * swx;
  if (Math.abs(den) < 1e-12) throw new BadRequestException('浓度点过于集中，无法拟合，请拉开浓度梯度');

  const slope = (sw * swxy - swx * swy) / den;
  const intercept = (swxx * swy - swx * swxy) / den;

  const mx = sum(pts.map((p) => p.x)) / pts.length;
  const my = sum(pts.map((p) => p.y)) / pts.length;
  const sxy = sum(pts.map((p) => (p.x - mx) * (p.y - my)));
  const sxx = sum(pts.map((p) => (p.x - mx) ** 2));
  const syy = sum(pts.map((p) => (p.y - my) ** 2));
  const r = sxx === 0 || syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);

  // 响应值偏差（残差）：评审会问"哪个点把 r 拉下来的"
  const residuals = pts.map((p) => {
    const fitted = slope * p.x + intercept;
    return { level: p.level ?? '', x: p.x, y: p.y, fitted: round6(fitted), residual: round6(p.y - fitted) };
  });

  const xs = pts.map((p) => p.x);
  return {
    slope, intercept, r: Math.round(r * 1e6) / 1e6, r2: Math.round(r * r * 1e6) / 1e6,
    eq: `${formatNum(slope)}x ${intercept >= 0 ? '+' : '−'} ${formatNum(Math.abs(intercept))}`,
    xMin: Math.min(...xs), xMax: Math.max(...xs),
    points: pts, residuals,
  };
}

function round6(n: number) { return Math.round(n * 1e6) / 1e6; }
/** 方程里不要出现 0.000012300004 这种尾巴：保留 6 位有效数字并去掉末尾 0 */
function formatNum(n: number) {
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs < 1e-6 || abs >= 1e6) return n.toExponential(4).replace(/e([+-])(\d)$/, 'e$10$2');
  return String(Number(n.toPrecision(6)));
}

/** 报告状态机：编制（本系统里"编制"就是生成）→ 校核 → 审核 → 签发 */
export const REPORT_FLOW = ['draft', 'checked', 'reviewed', 'approved'] as const;
export type ReportStatus = (typeof REPORT_FLOW)[number] | 'void';

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  draft: '待校核',
  checked: '待审核',
  reviewed: '待批准',
  approved: '已签发',
  void: '已作废',
};

/**
 * 报告签字步骤。和检测任务分表配置，因为报告签字看的是一整份"结果集合"，
 * 而且客户常要求"报告必须由授权签字人批"，权限口径和数据签字不一样。
 */
export const REPORT_STEPS: Array<{
  step: string; label: string; perm: string; from: ReportStatus; to: ReportStatus;
}> = [
  { step: 'check', label: '校核', perm: 'lims:report:check', from: 'draft', to: 'checked' },
  { step: 'review', label: '审核', perm: 'lims:report:review', from: 'checked', to: 'reviewed' },
  { step: 'approve', label: '批准', perm: 'lims:report:approve', from: 'reviewed', to: 'approved' },
];

const SCHEMA = `CREATE TABLE IF NOT EXISTS lims_standard (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  version TEXT,
  effective_date TEXT,
  issuer TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_category (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  matrix TEXT,                       -- 介质：空气 / 水 / 土壤 / 废气
  standard_id TEXT
);

CREATE TABLE IF NOT EXISTS lims_method (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  version TEXT,
  standard_id TEXT,
  principle TEXT
);

CREATE TABLE IF NOT EXISTS lims_item (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category_id TEXT,
  method_id TEXT,
  unit TEXT,
  limit_op TEXT,                     -- ≤ / ≥ / 区间（区间暂不支持）
  limit_value REAL,
  decimals INTEGER DEFAULT 2,
  sort INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lims_entrust (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  no TEXT NOT NULL,
  client TEXT NOT NULL,
  contract_no TEXT,
  biz_type TEXT NOT NULL DEFAULT 'sample',  -- sample=送样 / sampling=采样 / compare=比对
  status TEXT NOT NULL DEFAULT 'received',
  due_at TEXT,
  note TEXT,
  -- 商务/交付信息：对标一线 LIMS 的合同委托、开票、报告传递、分包与余样处置
  contact TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  salesperson TEXT,
  report_delivery TEXT DEFAULT 'pickup', -- pickup=自取 / email=电子 / mail=邮寄
  report_copies INTEGER DEFAULT 1,
  invoice_title TEXT,
  tax_no TEXT,
  amount REAL DEFAULT 0,
  paid_status TEXT DEFAULT 'unpaid',      -- unpaid / partial / paid
  invoice_status TEXT DEFAULT 'none',    -- none / issued
  subcontract TEXT DEFAULT 'none',      -- none / partial / full
  subcontract_org TEXT,
  residual_sample TEXT DEFAULT 'destroy', -- return / destroy / storage
  preservation TEXT,
  agreement TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_sample (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  entrust_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category_id TEXT,
  kind TEXT NOT NULL DEFAULT 'normal',      -- normal / 现场平行 / 运输空白 ...
  status TEXT NOT NULL DEFAULT 'received',
  received_at TEXT,
  container TEXT,                           -- 容器/包装：瓶、袋、吸收管等
  amount_text TEXT,                         -- 数量/规格，保留“2×500mL”这类业务口径
  preservation TEXT,                        -- 样品级保存条件；为空时继承委托单要求
  location TEXT,                            -- 库位/货架/冰箱编号
  anomaly TEXT,                             -- 接收或流转异常：破损、缺量、标签不清等
  stored_at TEXT,
  stored_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_task (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  entrust_id TEXT NOT NULL,
  sample_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  analyst_id TEXT,
  analyst TEXT,
  tester_id TEXT,                          -- 派工时指定的检测员；analyst 是实际录入人
  tester_name TEXT,
  cross_owner_id TEXT,                     -- 指定校核责任人
  cross_owner_name TEXT,
  review_owner_id TEXT,                    -- 指定审核责任人
  review_owner_name TEXT,
  approve_owner_id TEXT,                   -- 指定批准责任人
  approve_owner_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  result TEXT,
  unit TEXT,
  judge TEXT,                              -- pass / fail / na
  entered_at TEXT,
  crossed_at TEXT,
  reviewed_at TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 报告：签发时把当时的样品与结果"拍平"进 snapshot。
-- 之后再改检测数据，报告仍然是客户手上那一版（这是报告和任务表必须分开的原因）。
CREATE TABLE IF NOT EXISTS lims_report (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  no TEXT NOT NULL,
  entrust_id TEXT NOT NULL,
  title TEXT NOT NULL,
  client TEXT NOT NULL,
  contract_no TEXT,
  category_name TEXT,
  standard_code TEXT,
  status TEXT NOT NULL DEFAULT 'draft',    -- draft / checked / reviewed / approved
  conclusion TEXT,
  note TEXT,
  snapshot TEXT NOT NULL,                  -- 冻结的样品+结果 JSON
  issued_at TEXT,
  created_by TEXT,
  -- 作废与修订：签出去的报告只能是"作废 + 出修订版"，不能在原报告上改数
  supersedes TEXT,                          -- 本报告替代的旧报告 id（修订版才有）
  voided_at TEXT,
  voided_by TEXT,
  void_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_sign (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  target_type TEXT NOT NULL,               -- task / report / entrust
  target_id TEXT NOT NULL,
  step TEXT NOT NULL,
  signer_id TEXT NOT NULL,
  signer_account TEXT,
  signer_name TEXT NOT NULL,
  reason TEXT,
  payload_hash TEXT NOT NULL,              -- 签名时点的业务内容指纹
  prev_hash TEXT,
  hash TEXT NOT NULL,                      -- 链式哈希：prev + 本签名
  signed_at TEXT NOT NULL
);

-- 签字人签名档案：手写签名图（data:image/png;base64）。签名时会把当时的图"拍"进 lims_sign。
CREATE TABLE IF NOT EXISTS lims_sign_profile (
  tenant_id TEXT NOT NULL,
  account TEXT NOT NULL,
  name TEXT,
  image TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, account)
);

-- 检测任务派工/送审路由：每次指派、改派和提交意见追加一条；当前责任人冗余在 lims_task 列上便于列表筛选。
CREATE TABLE IF NOT EXISTS lims_task_route (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  stage TEXT NOT NULL,                      -- test / cross / review / approve
  action TEXT NOT NULL,                     -- assign / submit / reassign
  assignee_id TEXT,
  assignee_name TEXT,
  note TEXT,
  actor_id TEXT,
  actor_account TEXT,
  actor_name TEXT,
  created_at TEXT NOT NULL
);

-- 质控：一个检测任务可以挂多条（空白/平行/加标回收/曲线），判定结果决定这批数据能不能出报告。
-- 只追加不删除：判错了补一条新的，历史留在库里给评审看。
CREATE TABLE IF NOT EXISTS lims_qc (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  kind TEXT NOT NULL,                      -- blank / parallel / spike / curve
  data TEXT,                               -- 原始输入 JSON（复核用）
  metric REAL,                             -- 关键指标：空白测定值 / 平行 RPD% / 加标回收率% / 曲线 r
  verdict TEXT NOT NULL,                   -- pass / fail
  reason TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL
);

-- 报价明细：一张委托单的"项目 × 单价 × 数量"，总额回写 lims_entrust.amount（元）
CREATE TABLE IF NOT EXISTS lims_quote_item (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  entrust_id TEXT NOT NULL,
  item_id TEXT,                           -- 关联静态项目（可为空：自定义报价行）
  name TEXT NOT NULL,
  unit TEXT,
  price_fen INTEGER NOT NULL DEFAULT 0,   -- 单价（分），避免浮点误差
  qty REAL NOT NULL DEFAULT 1,
  note TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quote_item_entrust ON lims_quote_item(tenant_id, entrust_id);

-- QC 实物样：空白/平行/加标/标样等质控实物的"实物档案"，与母样、项目关联；质控记录引用它，报告带编号
CREATE TABLE IF NOT EXISTS lims_qc_sample (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  entrust_id TEXT NOT NULL,
  parent_sample_id TEXT,                   -- 母样（空白样/标样可以没有母样）
  item_id TEXT,
  kind TEXT NOT NULL,                      -- blank / parallel / spike / crm
  concentration TEXT,
  unit TEXT,
  prepared_by TEXT,
  prepared_at TEXT,
  status TEXT NOT NULL DEFAULT 'prepared', -- prepared / used / void
  used_at TEXT,
  void_reason TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_qc_sample_entrust ON lims_qc_sample(tenant_id, entrust_id);

-- 标准曲线：多点拟合的结果必须自己存一份，不能只存一个 r。
-- 评审要看的是"哪几个浓度点、什么拟合方式、方程是什么、有效期到哪天"，只有 r 是过不了评审的。
CREATE TABLE IF NOT EXISTS lims_curve (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  item_id TEXT NOT NULL,
  name TEXT,
  unit TEXT,
  points TEXT NOT NULL,                    -- JSON [{level:'STD-1', x:浓度, y:响应值}]
  fit TEXT NOT NULL DEFAULT 'linear',      -- linear / linear_1x（1/x 加权）
  slope REAL, intercept REAL, r REAL, r2 REAL,
  eq TEXT,
  x_min REAL, x_max REAL,
  status TEXT NOT NULL DEFAULT 'draft',    -- draft / active / retired
  instrument TEXT,
  reagent_batch TEXT,
  operator TEXT,
  prepared_at TEXT,
  expires_at TEXT,
  note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 原始记录 / 谱图 / 照片：只存哈希 + 文件落盘，报告生成时把附件摘要冻进快照。
-- 防篡改靠"上传时算 sha256 → 复核时重算对比"，文件被替换一个字节就露馅。
CREATE TABLE IF NOT EXISTS lims_attach (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  entity TEXT NOT NULL,                    -- task / report
  entity_id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT,
  size INTEGER,
  sha256 TEXT NOT NULL,
  note TEXT,
  uploader TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_audit (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  action TEXT NOT NULL,
  detail TEXT,
  actor TEXT,
  created_at TEXT NOT NULL,
  prev_hash TEXT,
  hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_seq (
  tenant_id TEXT NOT NULL,
  key TEXT NOT NULL,
  day TEXT NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, key, day)
);

-- 编号规则：委托单号/样品编号/报告编号以前写死成 "WT + 日期 + 4 位流水"。
-- 客户各有各的习惯（CMA 编号、合同号前缀、按年重置、带分隔符…），所以做成可配段：
--   segments = [{type:'text',value:'WT'} | {type:'date',format:'yyyyMMdd'} | {type:'seq'}]
-- 兼容底线：没有规则行（老库升级）时仍走旧的 nextNo，历史单号一个字都不改。
CREATE TABLE IF NOT EXISTS lims_code_rule (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL,                       -- entrust / sample / report
  label TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  segments TEXT NOT NULL,                   -- JSON 段数组
  separator TEXT NOT NULL DEFAULT '',       -- 段之间连接符（"" / "-" / "_"）
  reset_period TEXT NOT NULL DEFAULT 'day', -- day / month / year / never
  seq_length INTEGER NOT NULL DEFAULT 4,
  start_seq INTEGER NOT NULL DEFAULT 1,
  last_no TEXT,                             -- 最近一次真正生成的号，方便核对
  updated_by TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, kind)
);

CREATE TABLE IF NOT EXISTS lims_sampling_point (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  address TEXT,
  longitude REAL,
  latitude REAL,
  category_id TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_sampling_plan (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  no TEXT NOT NULL,
  entrust_id TEXT NOT NULL,
  plan_date TEXT NOT NULL,
  leader_id TEXT NOT NULL,
  leader_name TEXT NOT NULL,
  vehicle TEXT,
  start_time TEXT,                          -- 计划时间窗 HH:mm
  end_time TEXT,
  vehicle_id TEXT,                          -- 关联车辆台账，冲突校验用
  instrument_ids TEXT,                       -- 占用仪器 ID JSON
  instrument_names TEXT,                     -- 仪器编号/名称快照
  container_plan TEXT,                       -- 容器与保护剂方案
  preservation TEXT,                         -- 保存条件与保存期
  requirement TEXT,                          -- 现场注意事项
  conflict_override INTEGER NOT NULL DEFAULT 0,
  override_reason TEXT,
  status TEXT NOT NULL DEFAULT 'planned',
  field_confirm TEXT,
  submitted_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_sampling_member (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  is_leader INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS lims_sampling_plan_point (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  point_id TEXT NOT NULL
);

-- 采样计划 × 样品：样品是这张计划上的哪一个点、哪一管。
-- 没有这张表，"这个样品哪个点采的"只能靠人记；审核通过时也回写不了采集信息。
CREATE TABLE IF NOT EXISTS lims_sampling_plan_sample (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  plan_id TEXT NOT NULL,
  sample_id TEXT NOT NULL,
  point_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lims_plan_sample ON lims_sampling_plan_sample(tenant_id, plan_id);
CREATE INDEX IF NOT EXISTS idx_lims_sample_plan ON lims_sampling_plan_sample(tenant_id, sample_id);

-- 一次性数据迁移标记：迁移只跑一次，不靠"时间早于某天"这种猜测
CREATE TABLE IF NOT EXISTS lims_migration (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lims_task_status ON lims_task(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_lims_task_entrust ON lims_task(entrust_id);
CREATE INDEX IF NOT EXISTS idx_lims_task_route_task ON lims_task_route(task_id, created_at);
CREATE INDEX IF NOT EXISTS idx_lims_report_status ON lims_report(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_lims_sign_target ON lims_sign(target_type, target_id, signed_at);
CREATE INDEX IF NOT EXISTS idx_lims_qc_task ON lims_qc(tenant_id, task_id, created_at);
CREATE INDEX IF NOT EXISTS idx_lims_curve_item ON lims_curve(tenant_id, item_id, status);
CREATE INDEX IF NOT EXISTS idx_lims_attach_entity ON lims_attach(tenant_id, entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_lims_audit_time ON lims_audit(tenant_id, created_at);

-- 检测环境监控：温湿度/气压超限时，那段时间做的样，数据有效性要能解释。
-- 点位（实验室/房间）+ 读数两级，读数只追加不覆盖，曲线才有意义。
CREATE TABLE IF NOT EXISTS lims_env_point (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  room TEXT,
  temp_min REAL, temp_max REAL,
  hum_min REAL, hum_max REAL,
  status TEXT NOT NULL DEFAULT 'on',        -- on / off
  sort INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_env_reading (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  point_id TEXT NOT NULL,
  temp REAL, humidity REAL, pressure REAL,
  source TEXT NOT NULL DEFAULT 'manual',    -- manual / auto
  verdict TEXT NOT NULL,                    -- pass / fail / na
  reasons TEXT,
  recorder TEXT,
  note TEXT,
  recorded_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lims_env_reading ON lims_env_reading(tenant_id, point_id, recorded_at);

-- 现场派工：把"现场采样"这件事从"谁有空谁去"变成"派给谁、谁接的单"。
-- 委托是一张单，派工是这张单上的一个岗位；同一个委托可以先后派给不同人（换人留痕，不覆盖）。
CREATE TABLE IF NOT EXISTS lims_field_job (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  entrust_id TEXT NOT NULL,
  assignee_id TEXT,
  assignee TEXT NOT NULL,                   -- 派工对象的账号
  assignee_name TEXT,
  planned_at TEXT,                          -- 计划开始/到场时间
  planned_end_at TEXT,                      -- 计划结束时间（冲突校验用）
  site_address TEXT,                        -- 采样地点（派单时可先填，现场 GPS 再回填）
  vehicle_id TEXT,                          -- 车辆台账 ID
  vehicle_name TEXT,                        -- 车牌/车型快照，避免车辆改名后历史单跟着变
  instrument_ids TEXT,                      -- 占用仪器 ID JSON 数组
  instrument_names TEXT,                    -- 仪器编号/名称快照
  container_plan TEXT,                      -- 容器/包装/数量方案
  preservation TEXT,                        -- 样品保存条件/冷链要求
  requirement TEXT,                         -- 采样要求（容器/保存/注意事项）
  conflict_override INTEGER NOT NULL DEFAULT 0, -- 是否强制覆盖资源冲突
  override_reason TEXT,                     -- 强制排单原因
  priority TEXT NOT NULL DEFAULT 'normal',  -- normal / urgent
  status TEXT NOT NULL DEFAULT 'dispatched',-- dispatched / accepted / rejected / done / cancelled
  accepted_at TEXT, accept_lat REAL, accept_lng REAL, accept_addr TEXT,
  rejected_at TEXT, rejected_reason TEXT,
  done_at TEXT, done_note TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lims_field_job ON lims_field_job(tenant_id, status, assignee);

-- 资源管理：CMA 评审"人、机、料"里的人和机，外加客户档案。
-- 不做复杂库存，但评审必查的校准有效期、上岗证有效期、授权项目必须有地方落。
-- 组织架构与岗位：独立于登录角色，岗位描述职责，角色控制系统权限。
CREATE TABLE IF NOT EXISTS lims_department (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
  parent_id TEXT, manager TEXT, status TEXT NOT NULL DEFAULT '启用', note TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS lims_position (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
  department_id TEXT, responsibilities TEXT, permission_profile TEXT,
  status TEXT NOT NULL DEFAULT '启用', note TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lims_department_parent ON lims_department(tenant_id,parent_id);
CREATE INDEX IF NOT EXISTS idx_lims_position_dept ON lims_position(tenant_id,department_id);

CREATE TABLE IF NOT EXISTS lims_operation (
  id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL,
  action TEXT NOT NULL, note TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL,
  qty REAL, evidence TEXT, reading_mark INTEGER
);
CREATE INDEX IF NOT EXISTS idx_lims_operation_target ON lims_operation(tenant_id, kind, target);

CREATE TABLE IF NOT EXISTS lims_equipment (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,                       -- 资产编号 YQ-008-01
  name TEXT NOT NULL,                       -- 设备名称
  model TEXT,                               -- 规格型号
  category TEXT,                            -- 采样设备 / 分析仪器 / 辅助设备
  status TEXT NOT NULL DEFAULT '在用',       -- 在用 / 维修 / 停用 / 报废
  manufacturer TEXT,                        -- 品牌/厂家
  serial_no TEXT,                           -- 出厂编号
  location TEXT,                            -- 放置位置
  purchase_date TEXT,                       -- 购置日期
  calibrate_date TEXT,                      -- 上次校准/检定日期
  calibrate_due TEXT,                       -- 校准有效期至
  calibrate_org TEXT,                       -- 校准机构
  verify_due TEXT,                          -- 期间核查到期
  keeper TEXT,                              -- 保管人
  capability TEXT,                          -- 用途/可测项目
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_staff_cert (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,                       -- 姓名
  account TEXT,                             -- 关联登录账号（可空，历史人员可能无账号）
  title TEXT,                               -- 岗位/职称
  cert_no TEXT,                             -- 上岗证编号
  issued_by TEXT,                           -- 发证/授权机构
  issued_date TEXT,                         -- 授权日期
  expire_date TEXT,                         -- 有效期至（空=长期）
  items TEXT,                               -- 授权检测项目/标准（多行文本）
  status TEXT NOT NULL DEFAULT '有效',       -- 有效 / 过期 / 停用
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_customer (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,                       -- 客户/委托单位全称
  short_name TEXT,                          -- 简称
  industry TEXT,                            -- 行业类型
  level TEXT,                               -- 客户等级 A/B/C
  salesperson TEXT,                         -- 业务员
  contact TEXT,                             -- 联系人
  phone TEXT,
  email TEXT,
  address TEXT,
  invoice_title TEXT,                       -- 发票抬头
  tax_no TEXT,                              -- 税号
  bank_name TEXT,                           -- 开户行
  bank_account TEXT,                        -- 账号
  status TEXT NOT NULL DEFAULT '合作中',     -- 合作中 / 停用
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_vehicle (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  plate_no TEXT NOT NULL,                   -- 车牌号
  brand_model TEXT,                         -- 品牌车型
  vehicle_type TEXT,                        -- 采样车 / 冷链车 / 货车
  status TEXT NOT NULL DEFAULT '可用',       -- 可用 / 维修 / 停用
  seats INTEGER,                            -- 核载人数
  mileage INTEGER,                          -- 当前里程 km
  inspection_due TEXT,                      -- 年检有效期
  insurance_due TEXT,                       -- 保险有效期
  keeper TEXT,                              -- 保管人/驾驶员
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_supplier (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  supplier_type TEXT NOT NULL DEFAULT '服务供应商', -- 分包供应商 / 服务供应商 / 物料供应商
  contact TEXT,
  phone TEXT,
  email TEXT,
  qualification TEXT,
  address TEXT,
  status TEXT NOT NULL DEFAULT '合作中', -- 合作中 / 停用
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lims_equipment_due ON lims_equipment(tenant_id, calibrate_due);
CREATE INDEX IF NOT EXISTS idx_lims_cert_expire ON lims_staff_cert(tenant_id, expire_date);
CREATE INDEX IF NOT EXISTS idx_lims_customer_name ON lims_customer(tenant_id, name);
CREATE INDEX IF NOT EXISTS idx_lims_vehicle_due ON lims_vehicle(tenant_id, inspection_due);
CREATE INDEX IF NOT EXISTS idx_lims_supplier_name ON lims_supplier(tenant_id, name);

-- 试剂 / 标准物质 / 耗材：主档 + 批次。评审要看"这一瓶什么时候过期、用在哪批样品"，
-- 所以库存不放在主档上，而是按批次累加；领用单独留痕，不覆盖批次原始入库量。
CREATE TABLE IF NOT EXISTS lims_reagent (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'reagent',      -- reagent 试剂 / standard 标准物质 / consumable 耗材
  code TEXT,                                 -- 物料编号
  name TEXT NOT NULL,
  spec TEXT,                                 -- 规格 / 浓度
  grade TEXT,                                -- 级别：优级纯 / 色谱纯 / 标准品
  cas TEXT,
  supplier TEXT,
  catalog_no TEXT,
  unit TEXT NOT NULL DEFAULT '瓶',
  storage_cond TEXT,                         -- 保存条件
  hazard TEXT,                               -- 危化品类别 / 警示
  min_stock REAL DEFAULT 0,                  -- 低库存阈值（0=不预警）
  location TEXT,
  status TEXT NOT NULL DEFAULT '启用',        -- 启用 / 停用
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lims_reagent_batch (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  reagent_id TEXT NOT NULL,
  batch_no TEXT NOT NULL,                    -- 厂家批号 / 内部批号
  qty_in REAL NOT NULL DEFAULT 0,            -- 入库量（不随领用变化，用于核对）
  qty_left REAL NOT NULL DEFAULT 0,          -- 当前剩余
  unit TEXT,
  produced_at TEXT,
  expire_at TEXT,                            -- 有效期至；标准物质必填，耗材可空
  opened_at TEXT,
  coa_no TEXT,                               -- 证书 / COA 编号
  status TEXT NOT NULL DEFAULT 'in_stock',   -- in_stock / depleted / quarantine / scrapped
  location TEXT,
  received_by TEXT,
  received_at TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 领用流水：谁、何时、领多少、用在哪批样品/任务、用途。标准物质必须能倒查。
CREATE TABLE IF NOT EXISTS lims_reagent_use (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  reagent_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  qty REAL NOT NULL,
  purpose TEXT,
  sample_code TEXT,
  actor TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lims_reagent_kind ON lims_reagent(tenant_id, kind);
CREATE INDEX IF NOT EXISTS idx_lims_reagent_batch_exp ON lims_reagent_batch(tenant_id, reagent_id, expire_at);
CREATE INDEX IF NOT EXISTS idx_lims_reagent_use_batch ON lims_reagent_use(tenant_id, batch_id);

-- 仪器数据导入：仪器导出的 CSV/Excel 不能直接进报告，必须先"解析成预览、人工核对、再确认写入"
-- 所以一张表存两态：preview（解析完等人看）→ applied（已写入结果）/ discarded（放弃）
CREATE TABLE IF NOT EXISTS lims_import (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'instrument',  -- instrument=仪器导出 / excel=手工台账
  filename TEXT NOT NULL,
  mime TEXT,
  size INTEGER DEFAULT 0,
  sha256 TEXT,                             -- 原始文件指纹：换一台仪器重导同一文件，能认出是同一份
  source TEXT,                             -- 仪器型号 / 导出说明（自由文本，进审计）
  header_json TEXT,                        -- 识别到的表头与列映射
  rows_json TEXT,                          -- 解析后的每一行 + 匹配结果
  stats_json TEXT,                         -- {rows, matched, unmatched, blocked, applied, failed}
  status TEXT NOT NULL DEFAULT 'preview',  -- preview / applied / discarded
  applied_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lims_import ON lims_import(tenant_id, created_at DESC);
`;

const REVIEW_LABEL: Record<string, string> = { pending: '待提交评审', reviewing: '评审中', approved: '评审通过' };
// 变更申请允许改的字段：只开放商务/联系类，样品与检测项走各自模块
const ENTRUST_CHANGE_COLS: Record<string, string> = {
  client: 'client', contact: 'contact', phone: 'phone', email: 'email', address: 'address', salesperson: 'salesperson',
  dueAt: 'due_at', amount: 'amount', invoiceTitle: 'invoice_title', taxNo: 'tax_no', invoiceStatus: 'invoice_status',
  paidStatus: 'paid_status', subcontract: 'subcontract', subcontractOrg: 'subcontract_org',
  residualSample: 'residual_sample', preservation: 'preservation', agreement: 'agreement',
  reportDelivery: 'report_delivery', reportCopies: 'report_copies',
};
const ENTRUST_FIELD_LABEL: Record<string, string> = {
  client: '委托单位', contact: '联系人', phone: '联系电话', email: '邮箱', address: '地址', salesperson: '业务员',
  dueAt: '交期', amount: '金额', invoiceTitle: '发票抬头', taxNo: '税号', invoiceStatus: '发票状态',
  paidStatus: '付款状态', subcontract: '分包', subcontractOrg: '分包机构', residualSample: '余样处理',
  preservation: '保存条件', agreement: '约定条款', reportDelivery: '报告传递', reportCopies: '报告份数',
};
const COMMERCIAL_CHANGE_FIELDS = new Set(['client', 'amount', 'invoiceTitle', 'taxNo', 'agreement', 'subcontract', 'subcontractOrg', 'preservation', 'residualSample', 'reportCopies']);
const ENTRUST_ENUMS: Record<string, string[]> = {
  invoiceStatus: ['none', 'issued'], paidStatus: ['unpaid', 'partial', 'paid'],
  subcontract: ['none', 'partial', 'full'], residualSample: ['return', 'destroy', 'storage'],
  reportDelivery: ['pickup', 'email', 'mail'],
};
function normalizeEntrustChange(field: string, v: unknown): unknown {
  if (v === null || v === undefined || v === '') return null;
  if (field === 'amount') {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return undefined;
    return Math.round(n * 100) / 100;
  }
  if (field === 'reportCopies') {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 99) return undefined;
    return n;
  }
  const s = String(v).trim();
  const enumVals = ENTRUST_ENUMS[field];
  if (enumVals && !enumVals.includes(s)) return undefined;
  if (field === 'dueAt' && !/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  return s || null;
}

/** 快捷领用没填应还时间时的默认口径：3 天内归还，仍可在归还单里修正 */
function defaultDueBack(): string {
  const d = new Date(Date.now() + 3 * 86400000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function now(): string {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
}
function day(): string {
  return now().slice(0, 10);
}
function sha1(s: string): string {
  return createHash('sha1').update(s).digest('hex').slice(0, 24);
}
/** 附件完整性用 sha256：比 sha1 更难被碰撞，客户评审时这句能站住 */
function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

/**
 * 机构签章（本地密钥版）。
 * 口径必须说清楚：这不是 CA 数字证书，是"出具方服务端私钥对报告三要素做 HMAC"，
 * 能证明"这份报告是我们系统签发、内容没被改"，但举证责任仍在本机构。
 * 接第三方 CA 时把这里换成 CA 的 sign 接口即可，存储字段不用动。
 */
function sealOf(no: string, digest: string, issuedAt: string): { value: string; provider: string } | null {
  const key = process.env.SSAI_SIGN_KEY ?? '';
  if (key.length < 32) return null;
  const value = createHmac('sha256', key).update([no, digest, issuedAt].join('|')).digest('hex');
  return { value, provider: process.env.SSAI_SIGN_PROVIDER || 'local-hmac' };
}
/** 完整 40 位摘要：验真要比完整值，不能只比截断的前 24 位 */
function sha1Full(s: string): string {
  return createHash('sha1').update(s).digest('hex');
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

@Injectable()
export class LimsService implements OnModuleInit {
  constructor(private readonly db: DatabaseService, private readonly admin: AdminService) {}

  onModuleInit(): void {
    this.db.exec(SCHEMA);
    this.migrate();
    this.seedStatic();
    this.ensureLabOrg();
    this.ensureResources();
    this.ensureReagents();
    this.ensureCodeRules();
    this.seedDemo();
    this.seedSamplingPoints();
    this.ensureSamplingPlans();
    this.ensurePlanSamples();
  }

  /**
   * 一次性补齐：老计划是"只挂点位、不挂样品"的，这里按点位轮排把委托下样品补上。
   * 用 lims_migration 打标记，只跑一次；以后新计划一律由建单入参决定，
   * 否则"我故意只把一半样品排进这张计划"会被重启悄悄改回去。
   */
  private ensurePlanSamples(): void {
    const tag = 'plan-sample@2026-12-29';
    if (this.db.get('SELECT id FROM lims_migration WHERE id = ?', tag)) return;
    const plans = this.db.all<any>(
      `SELECT p.id, p.entrust_id AS entrustId FROM lims_sampling_plan p
        WHERE NOT EXISTS (SELECT 1 FROM lims_sampling_plan_sample ps WHERE ps.plan_id = p.id)`,
    );
    for (const p of plans) {
      const pointIds = this.db.all<any>('SELECT point_id FROM lims_sampling_plan_point WHERE plan_id = ? ORDER BY rowid', p.id).map((x) => String(x.point_id));
      const samples = this.db.all<any>('SELECT id FROM lims_sample WHERE entrust_id = ? ORDER BY code', p.entrustId);
      if (!pointIds.length || !samples.length) continue;
      const t = now();
      samples.forEach((s: any, idx: number) => this.db.run(
        'INSERT INTO lims_sampling_plan_sample (id, tenant_id, plan_id, sample_id, point_id, created_at) VALUES (?,?,?,?,?,?)',
        randomUUID(), TENANT, p.id, s.id, pointIds[idx % pointIds.length], t,
      ));
    }
    this.db.run('INSERT INTO lims_migration (id, applied_at) VALUES (?, ?)', tag, now());
  }

  /**
   * 老库补列。node:sqlite 没有 "ADD COLUMN IF NOT EXISTS"，
   * 演示库是长期在用的，直接改 CREATE TABLE 只对新库生效。
   */
  private migrate(): void {
    const has = (t: string) => new Set((this.db.all<any>(`PRAGMA table_info(${t})`) ?? []).map((c) => c.name));
    const cols = has('lims_report');
    const add: Array<[string, string]> = [
      ['supersedes', 'TEXT'], ['delivery_json','TEXT'], ['delivery_key','TEXT'],
      ['voided_at', 'TEXT'],
      ['voided_by', 'TEXT'],
      ['void_reason', 'TEXT'],
      // 机构签章：批准签发时用服务端密钥对"报告号+内容摘要+签发时间"做 HMAC，
      // 换掉快照里的一个字节就对不上。没有 CA 证书，但能证明"这份是我们系统签发的、没被改"
      ['seal', 'TEXT'],
      ['seal_provider', 'TEXT'],
    ];
    for (const [name, ddl] of add) if (!cols.has(name)) this.db.exec(`ALTER TABLE lims_report ADD COLUMN ${name} ${ddl}`);

    // 人员主档关联：资质档案关联组织部门、岗位，老数据保持 NULL 不强行猜测归属。
    const certCols = has('lims_staff_cert');
    const certAdd: Array<[string, string]> = [['department_id', 'TEXT'], ['position_id', 'TEXT']];
    for (const [name, ddl] of certAdd) if (!certCols.has(name)) this.db.exec(`ALTER TABLE lims_staff_cert ADD COLUMN ${name} ${ddl}`);
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_lims_staff_cert_org ON lims_staff_cert(tenant_id,department_id,position_id)');

    // 签名图快照：签的时候长什么样就存什么样，之后改档案不会改写历史签名
    const signCols = has('lims_sign');
    if (!signCols.has('signer_image')) this.db.exec('ALTER TABLE lims_sign ADD COLUMN signer_image TEXT');

    // 方法检出限：空白样判定要用（空白测定值应低于检出限），客户没维护就退化为限值的 1/10
    const itemCols = has('lims_item');
    if (!itemCols.has('lod')) this.db.exec('ALTER TABLE lims_item ADD COLUMN lod REAL');

    // 检测派工与送审责任人：老任务允许为空，空值表示按角色权限抢单/签发，不破坏历史演示流程。
    const qcCols = has('lims_qc');
    for (const col of ['author_id','previous_id','review_state','review_note','reviewed_by','reviewed_at','qc_sample_id']) {
      if (!qcCols.has(col)) this.db.exec('ALTER TABLE lims_qc ADD COLUMN '+col+' TEXT');
    }
    this.db.exec(`CREATE VIEW IF NOT EXISTS lims_qc_current AS
      SELECT * FROM (SELECT q.*, COUNT(*) OVER (PARTITION BY tenant_id,task_id,kind) AS historyCount, ROW_NUMBER() OVER (
        PARTITION BY tenant_id,task_id,kind ORDER BY created_at DESC,rowid DESC) AS rn FROM lims_qc q)
      WHERE rn=1`);
    const taskCols = has('lims_task');
    const taskAdd: Array<[string, string]> = [
      ['curve_source','TEXT'], ['equipment_id','TEXT'], ['resource_snapshot','TEXT'], ['retest_json','TEXT'],
      ['tester_id', 'TEXT'], ['tester_name', 'TEXT'],
      ['cross_owner_id', 'TEXT'], ['cross_owner_name', 'TEXT'],
      ['review_owner_id', 'TEXT'], ['review_owner_name', 'TEXT'],
      ['approve_owner_id', 'TEXT'], ['approve_owner_name', 'TEXT'],
    ];
    for (const [name, ddl] of taskAdd) if (!taskCols.has(name)) this.db.exec(`ALTER TABLE lims_task ADD COLUMN ${name} ${ddl}`);
    this.db.exec(`CREATE TABLE IF NOT EXISTS lims_task_route (
      id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      action TEXT NOT NULL,
      assignee_id TEXT,
      assignee_name TEXT,
      note TEXT,
      actor_id TEXT,
      actor_account TEXT,
      actor_name TEXT,
      created_at TEXT NOT NULL
    )`);
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_lims_task_route_task ON lims_task_route(task_id, created_at)');

    // 采样 / 接样留痕：现场到底在哪采的、谁接的、样品什么状态，这些是"链路上唯一空着的一段"
    const sampleCols = has('lims_sample');
    const sampleAdd: Array<[string, string]> = [
      ['collected_at', 'TEXT'], ['collected_by', 'TEXT'], ['collected_lat', 'REAL'], ['collected_lng', 'REAL'],
      ['collected_addr', 'TEXT'], ['received_by', 'TEXT'], ['received_lat', 'REAL'], ['received_lng', 'REAL'],
      ['cond', 'TEXT'], ['field_note', 'TEXT'], ['receive_note', 'TEXT'], ['retention_json', 'TEXT'],
      ['container', 'TEXT'], ['amount_text', 'TEXT'], ['preservation', 'TEXT'], ['location', 'TEXT'],
      ['anomaly', 'TEXT'], ['stored_at', 'TEXT'], ['stored_by', 'TEXT'],
    ];
    for (const [name, ddl] of sampleAdd) if (!sampleCols.has(name)) this.db.exec(`ALTER TABLE lims_sample ADD COLUMN ${name} ${ddl}`);

    // 委托商务字段：老库平滑加列，默认值保证历史委托单可打印、可流转
    const entrustCols = has('lims_entrust');
    const entrustAdd: Array<[string, string]> = [
      ['contact', 'TEXT'], ['phone', 'TEXT'], ['email', 'TEXT'], ['address', 'TEXT'], ['salesperson', 'TEXT'],
      ['report_delivery', "TEXT DEFAULT 'pickup'"], ['report_copies', 'INTEGER DEFAULT 1'],
      ['invoice_title', 'TEXT'], ['tax_no', 'TEXT'],
      ['amount', 'REAL DEFAULT 0'], ['paid_status', "TEXT DEFAULT 'unpaid'"], ['invoice_status', "TEXT DEFAULT 'none'"],
      ['subcontract', "TEXT DEFAULT 'none'"], ['subcontract_org', 'TEXT'],
      ['residual_sample', "TEXT DEFAULT 'destroy'"], ['preservation', 'TEXT'], ['agreement', 'TEXT'],
    ];
    for (const [name, ddl] of entrustAdd) if (!entrustCols.has(name)) this.db.exec(`ALTER TABLE lims_entrust ADD COLUMN ${name} ${ddl}`);

    // 派工完成时的位置与例外说明：接单有坐标，报完成也要有——"人到底在不在现场交的单"
    const jobCols = has('lims_field_job');
    const jobAdd: Array<[string, string]> = [
      ['done_lat', 'REAL'], ['done_lng', 'REAL'], ['done_addr', 'TEXT'],
      ['photo_exception', 'TEXT'],
      ['planned_end_at', 'TEXT'], ['site_address', 'TEXT'],
      ['vehicle_id', 'TEXT'], ['vehicle_name', 'TEXT'],
      ['instrument_ids', 'TEXT'], ['instrument_names', 'TEXT'],
      ['container_plan', 'TEXT'], ['preservation', 'TEXT'],
      ['conflict_override', 'INTEGER NOT NULL DEFAULT 0'], ['override_reason', 'TEXT'],
    ];
    for (const [name, ddl] of jobAdd) if (!jobCols.has(name)) this.db.exec(`ALTER TABLE lims_field_job ADD COLUMN ${name} ${ddl}`);
    // 采样计划从"只有日期"补成"日期+时间窗+车/仪器+容器保存"，老计划字段为空按整天占用
    const planCols = has('lims_sampling_plan');
    const planAdd: Array<[string, string]> = [
      ['start_time', 'TEXT'], ['end_time', 'TEXT'], ['vehicle_id', 'TEXT'],
      ['instrument_ids', 'TEXT'], ['instrument_names', 'TEXT'],
      ['container_plan', 'TEXT'], ['preservation', 'TEXT'], ['requirement', 'TEXT'],
      ['conflict_override', 'INTEGER NOT NULL DEFAULT 0'], ['override_reason', 'TEXT'],
    ];
    for (const [name, ddl] of planAdd) if (!planCols.has(name)) this.db.exec(`ALTER TABLE lims_sampling_plan ADD COLUMN ${name} ${ddl}`);

    // 老样品没有接样人，统一记成"历史导入"：否则新加的接样门禁会把已有数据全卡住
    this.db.exec("UPDATE lims_sample SET received_by = '历史导入' WHERE received_by IS NULL AND status <> 'sampled'");

    // 离线补传幂等：手机断网时先存本地，恢复后重放；同一个 clientReqId 只落一次
    this.db.exec(`CREATE TABLE IF NOT EXISTS lims_idem (
      key TEXT PRIMARY KEY,
      actor TEXT,
      action TEXT,
      payload TEXT,
      response TEXT,
      created_at TEXT NOT NULL
    )`);

    // 标准库版本管理：一个标准会换版、会废止，报告里引用的"当时那一版"必须留得住
    const stdCols = has('lims_standard');
    const stdAdd: Array<[string, string]> = [
      ['level', 'TEXT'],            // 国标 / 行标 / 地标 / 国际
      ['superseded_date', 'TEXT'],  // 废止（被替代）日期
      ['status', "TEXT DEFAULT 'on'"], // on 在用 / off 停用
      ['change_log', 'TEXT'],       // 换版/勘误留痕，JSON 数组
    ];
    for (const [name, ddl] of stdAdd) if (!stdCols.has(name)) this.db.exec(`ALTER TABLE lims_standard ADD COLUMN ${name} ${ddl}`);
    // 老库标准没有级别：按编号前缀回填一次，列表里"国标/行标"才有得筛
    this.db.exec(`UPDATE lims_standard SET level = CASE
        WHEN code LIKE 'GB%' THEN '国家标准'
        WHEN code LIKE 'HJ%' THEN '行业标准'
        WHEN code LIKE 'DB%' THEN '地方标准'
        ELSE '其他' END
      WHERE level IS NULL OR level = ''`);

    // 老库补一条"已废止的老版标准"，用于演示换版追溯（新库由 seedStatic 建）
    const hasOld = this.db.get<any>("SELECT id FROM lims_standard WHERE tenant_id = ? AND code = 'GB 8978-1988'", TENANT);
    const hasMain = this.db.get<any>("SELECT id FROM lims_standard WHERE tenant_id = ? AND code = 'GB 8978-1996'", TENANT);
    if (!hasOld && hasMain) {
      this.db.run(
        'INSERT INTO lims_standard (id, tenant_id, code, name, version, effective_date, issuer, created_at, level, superseded_date, status, change_log) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        'std-gb8978-old', TENANT, 'GB 8978-1988', '污水综合排放标准（已被 1996 版替代）', '1988', '1989-01-01',
        '生态环境部', now(), '国家标准', '1998-01-01', 'off',
        JSON.stringify([{ at: now(), by: '历史导入', changes: ['状态 on → off'], note: '被 GB 8978-1996 替代，保留供老报告回溯' }]),
      );
    }

    // 曲线原来只存一个手填批号字符串，跟试剂台账对不上：补一列真实批次 id，报表里能追到批次和效期。
    const curveCols = has('lims_curve');
    for (const [name, ddl] of [['reagent_batch_id', 'TEXT'], ['reagent_name', 'TEXT'],
      ['review_id','TEXT'], ['edited_by','TEXT'], ['submitted_by','TEXT'], ['submitted_at','TEXT'],
      ['reviewed_by','TEXT'], ['reviewed_at','TEXT'], ['review_note','TEXT']] as Array<[string, string]>) {
      if (!curveCols.has(name)) this.db.exec(`ALTER TABLE lims_curve ADD COLUMN ${name} ${ddl}`);
    }
    // 试剂领用要能答"这瓶用在哪张检测任务上"：补 task_id/task_no，老流水留空不追认。
    const batchColumns = has('lims_reagent_batch');
    if (!batchColumns.has('price_fen')) this.db.exec('ALTER TABLE lims_reagent_batch ADD COLUMN price_fen INTEGER');

    for (const col of ['supplier_id', 'supplier_name']) {
      if (!batchColumns.has(col)) this.db.exec(`ALTER TABLE lims_reagent_batch ADD COLUMN ${col} TEXT`);
    }
    const useCols = has('lims_reagent_use');
    for (const [name, ddl] of [['retest_id','TEXT'], ['task_id', 'TEXT'], ['task_no', 'TEXT'], ['sample_code', 'TEXT']] as Array<[string, string]>) {
      if (!useCols.has(name)) this.db.exec(`ALTER TABLE lims_reagent_use ADD COLUMN ${name} ${ddl}`);
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_task_use ON lims_reagent_use(tenant_id,task_id)');

    // 委托合同电子签署：状态、一次性签署令牌、签署完成时间与作废原因。
    // 单独一列而不是复用 status：受理状态（received/…）和签署状态是两条线，混在一起会让"已签但还没接样"没有表达。
    const esignCols = has('lims_entrust');
    const esignAdd: Array<[string, string]> = [
      ['sign_status', "TEXT DEFAULT 'none'"], ['sign_token', 'TEXT'], ['sign_token_exp', 'TEXT'],
      ['sign_sent_at', 'TEXT'], ['signed_at', 'TEXT'], ['sign_void_reason', 'TEXT'], ['sign_hash', 'TEXT'],
    ];
    for (const [name, ddl] of esignAdd) if (!esignCols.has(name)) this.db.exec(`ALTER TABLE lims_entrust ADD COLUMN ${name} ${ddl}`);
    // 签名证据：客户是在哪台设备、什么 IP 签的，事后举证要用；meta 存职务/手机号/同意时间等
    const signEvCols = has('lims_sign');
    for (const [name, ddl] of [['ip', 'TEXT'], ['ua', 'TEXT'], ['meta', 'TEXT']] as Array<[string, string]>) {
      if (!signEvCols.has(name)) this.db.exec(`ALTER TABLE lims_sign ADD COLUMN ${name} ${ddl}`);
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS idx_lims_sign_entrust ON lims_sign(target_type, target_id, signed_at)');

    // 委托评审：合同签署解决"对外效力"，评审解决"对内放行"。
    // review_status 与受理 status、签署 sign_status 三条线分开：评审通过前不允许排采样/派检测。
    // 历史单（迁移前已存在）直接视为 approved，否则上线第一天所有老委托都卡在待评审。
    const reviewCols = has('lims_entrust');
    const reviewAdd: Array<[string, string]> = [
      ['review_status', "TEXT DEFAULT 'approved'"], ['review_submitted_at', 'TEXT'], ['review_approved_at', 'TEXT'],
      ['review_reject_reason', 'TEXT'], ['change_status', "TEXT DEFAULT 'none'"],
    ];
    for (const [name, ddl] of reviewAdd) if (!reviewCols.has(name)) this.db.exec(`ALTER TABLE lims_entrust ADD COLUMN ${name} ${ddl}`);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS lims_entrust_review (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        entrust_id TEXT NOT NULL,
        kind TEXT NOT NULL,              -- review=合同/任务单评审, change=变更申请, change_review=变更审核
        round INTEGER NOT NULL DEFAULT 1,
        verdict TEXT NOT NULL,           -- submit / approve / reject / withdraw
        opinion TEXT,
        changes TEXT,                    -- 变更申请的 before/after JSON
        signer_id TEXT, signer_account TEXT, signer_name TEXT,
        sign_id TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_lims_entrust_review ON lims_entrust_review(tenant_id, entrust_id, created_at);
    `);

    // 样品流转单据（第七块）：领用出库 / 归还 / 销毁申请与审批，一张单可带多个样品；
    // 样品状态只在单据生效时改，单据本身留申请人、审批人、签名与原因，保证“谁把样品拿走了”有据可查。
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS lims_sample_doc (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        no TEXT NOT NULL,
        kind TEXT NOT NULL,             -- outbound 领用出库 / return 归还 / dispose 销毁
        status TEXT NOT NULL DEFAULT 'approved', -- pending 待审批 / approved 已生效 / rejected 已驳回 / void 已作废
        sample_ids TEXT NOT NULL,       -- JSON 数组
        sample_codes TEXT,              -- 冗余样品编号，列表不用再联表
        purpose TEXT,                    -- 领用用途 / 归还说明
        holder_id TEXT, holder TEXT,     -- 领用人
        due_back_at TEXT,                -- 应归还时间
        back_to TEXT,                    -- 归还去向：stored 回库 / completed 检测完毕
        cond TEXT,                       -- 归还时样品状况：intact 完好 / damaged 异常
        method TEXT,                     -- 销毁方式
        reason TEXT,
        note TEXT,
        applicant_id TEXT, applicant_account TEXT, applicant_name TEXT,
        approver_id TEXT, approver_account TEXT, approver_name TEXT,
        opinion TEXT,
        sign_id TEXT,
        decided_at TEXT,
        void_reason TEXT,
        voided_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_lims_sample_doc ON lims_sample_doc(tenant_id, created_at);
    `);
    const smpCols = has('lims_sample');
    for (const [name, ddl] of [
      ['holder_id', 'TEXT'], ['holder', 'TEXT'], ['out_at', 'TEXT'], ['due_back_at', 'TEXT'], ['returned_at', 'TEXT'],
      ['disposed_at', 'TEXT'], ['dispose_method', 'TEXT'], ['dispose_doc_id', 'TEXT'],
    ] as Array<[string, string]>) {
      if (!smpCols.has(name)) this.db.exec(`ALTER TABLE lims_sample ADD COLUMN ${name} ${ddl}`);
    }

    this.seedEnv();
  }

  /**
   * 环控点位与历史读数：演示库要能直接看到"一条超标 + 一条正常"的对比，
   * 否则曲线是空的、报警也没法演示。
   */
  private seedEnv(): void {
    const c = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM lims_env_point');
    if (c && Number(c.c) > 0) return;
    const t = now();
    const points: Array<[string, string, string, string, number, number, number, number]> = [
      ['envp-wet', 'DEMO-AREA-WET', '水质实验室（前处理间）', '一楼东', 18, 26, 30, 70],
      ['envp-balance', 'DEMO-AREA-BAL', '天平室', '二楼西', 18, 24, 35, 65],
      ['envp-fridge', 'DEMO-AREA-FRG', '样品冷藏室', '一楼北', 2, 8, 20, 60],
    ];
    points.forEach(([id, code, name, room, tmin, tmax, hmin, hmax], i) => {
      this.db.run(
        'INSERT INTO lims_env_point (id, tenant_id, code, name, room, temp_min, temp_max, hum_min, hum_max, status, sort, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        id, TENANT, code, name, room, tmin, tmax, hmin, hmax, 'on', i, t,
      );
    });
    // 近 24h，每 2h 一条；冷藏室故意给一条超标（压缩机故障），其余正常
    const base: Record<string, [number, number, number]> = {
      'envp-wet': [22.4, 44.5, 101.3],
      'envp-balance': [21.8, 41.2, 101.2],
      'envp-fridge': [4.6, 38.0, 101.4],
    };
    const iso = (offsetH: number) => {
      const d = new Date(Date.now() + 8 * 3600_000 - offsetH * 3600_000);
      return d.toISOString().slice(0, 19).replace('T', ' ');
    };
    for (const [pid, [t0, h0, p0]] of Object.entries(base)) {
      const p = this.db.get<any>('SELECT * FROM lims_env_point WHERE id = ?', pid);
      for (let k = 12; k >= 0; k -= 1) {
        const wob = Math.sin(k / 2) * 0.6;
        let temp = Number((t0 + wob).toFixed(1));
        const hum = Number((h0 + wob * 3).toFixed(1));
        const pressure = Number((p0 + wob / 8).toFixed(2));
        // 冷藏室 4 小时前那一条：温度 12.4℃，超上限 8℃，报警样本
        if (pid === 'envp-fridge' && k === 2) temp = 12.4;
        const v = this.envVerdict({ temp, humidity: hum }, p);
        this.db.run(
          'INSERT INTO lims_env_reading (id, tenant_id, point_id, temp, humidity, pressure, source, verdict, reasons, recorder, note, recorded_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          `envr-${pid.slice(-3)}-${12 - k}`, TENANT, pid, temp, hum, pressure, 'auto', v.verdict, v.reasons.join('；') || null,
          '环控采集器', null, iso(k * 2), iso(k * 2),
        );
      }
    }
  }

  /** 一条读数怎么判：有阈值才判，没阈值判 na；温湿度任一越界就算 fail */
  private envVerdict(
    reading: { temp: number | null; humidity: number | null },
    point: { temp_min: number | null; temp_max: number | null; hum_min: number | null; hum_max: number | null },
  ) {
    const reasons: string[] = [];
    if (reading.temp !== null && point.temp_min !== null && reading.temp < point.temp_min) reasons.push(`温度 ${reading.temp}℃ 低于下限 ${point.temp_min}℃`);
    if (reading.temp !== null && point.temp_max !== null && reading.temp > point.temp_max) reasons.push(`温度 ${reading.temp}℃ 高于上限 ${point.temp_max}℃`);
    if (reading.humidity !== null && point.hum_min !== null && reading.humidity < point.hum_min) reasons.push(`湿度 ${reading.humidity}%RH 低于下限 ${point.hum_min}%RH`);
    if (reading.humidity !== null && point.hum_max !== null && reading.humidity > point.hum_max) reasons.push(`湿度 ${reading.humidity}%RH 高于上限 ${point.hum_max}%RH`);
    const judged = reading.temp !== null || reading.humidity !== null;
    return { verdict: reasons.length ? 'fail' : judged ? 'pass' : 'na', reasons };
  }

  // ── 基础数据 ────────────────────────────────────────────────

  /**
   * 静态数据全部是"数据"不是"代码"：
   * 换一家检测公司，标准、项目、限值、方法通过后台维护或导入工具灌进来，不改代码。
   */
  private seedStatic(): void {
    const exists = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM lims_category');
    if (exists && Number(exists.c) > 0) return;
    const t = now();
    const standards: Array<[string, string, string, string, string, string]> = [
      ['std-gb3095', 'GB 3095-2012', '环境空气质量标准', '2012', '2016-01-01', '国家标准'],
      ['std-gb8978', 'GB 8978-1996', '污水综合排放标准', '1996', '1998-01-01', '国家标准'],
      ['std-hj644', 'HJ 644-2013', '环境空气 挥发性有机物的测定 吸附管采样-热脱附/气相色谱-质谱法', '2013', '2013-08-01', '行业标准'],
      ['std-gb37822', 'GB 37822-2019', '挥发性有机物无组织排放控制标准', '2019', '2019-07-01', '国家标准'],
      // 换版样本：老版已废止，新版在用。列表里两条并排，客户一眼看懂"为什么报告引用的是新那版"
      ['std-gb8978-old', 'GB 8978-1988', '污水综合排放标准（已被 1996 版替代）', '1988', '1989-01-01', '国家标准'],
    ];
    for (const [id, code, name, version, eff, level] of standards) {
      const superseded = id.endsWith('-old') ? '1998-01-01' : null;
      this.db.run(
        'INSERT INTO lims_standard (id, tenant_id, code, name, version, effective_date, issuer, created_at, level, superseded_date, status, change_log) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        id, TENANT, code, name, version, eff, '生态环境部', t, level, superseded,
        superseded ? 'off' : 'on',
        superseded ? JSON.stringify([{ at: t, by: '历史导入', changes: ['状态 on → off'], note: '被 GB 8978-1996 替代，保留供老报告回溯' }]) : null,
      );
    }

    const methods: Array<[string, string, string, string, string, string]> = [
      ['m-hj644', 'HJ 644-2013', '热脱附/气相色谱-质谱法', '2013', 'std-hj644', '吸附管富集，热脱附后 GC-MS 定性定量'],
      ['m-hj618', 'HJ 618-2011', '重量法', '2011', 'std-gb3095', '滤膜采集，恒温恒湿称重'],
      ['m-gb11914', 'GB 11914-1989', '重铬酸钾法', '1989', 'std-gb8978', '重铬酸钾氧化，滴定或比色'],
      ['m-hj535', 'HJ 535-2009', '纳氏试剂分光光度法', '2009', 'std-gb8978', '纳氏试剂显色，420nm 比色'],
      ['m-gb37822', 'GB 37822-2019', '气相色谱法（FID）', '2019', 'std-gb37822', '直接进样或吸附管，FID 检测'],
    ];
    for (const [id, code, name, version, stdId, principle] of methods) {
      this.db.run(
        'INSERT INTO lims_method (id, tenant_id, code, name, version, standard_id, principle) VALUES (?,?,?,?,?,?,?)',
        id, TENANT, code, name, version, stdId, principle,
      );
    }

    const cats: Array<[string, string, string, string, string]> = [
      ['cat-air', 'AIR', '环境空气', '空气', 'std-gb3095'],
      ['cat-water', 'WATER', '废水', '水', 'std-gb8978'],
      ['cat-gas', 'GAS', '无组织废气', '废气', 'std-gb37822'],
    ];
    for (const [id, code, name, matrix, stdId] of cats) {
      this.db.run('INSERT INTO lims_category (id, tenant_id, code, name, matrix, standard_id) VALUES (?,?,?,?,?,?)', id, TENANT, code, name, matrix, stdId);
    }

    const items: Array<[string, string, string, string, string, string, string, number, number, number | null]> = [
      ['item-benzene', 'BENZENE', '苯', 'cat-air', 'm-hj644', 'mg/m³', '≤', 0.1, 3, null],
      ['item-toluene', 'TOLUENE', '甲苯', 'cat-air', 'm-hj644', 'mg/m³', '≤', 0.2, 3, null],
      ['item-pm10', 'PM10', '颗粒物（PM10）', 'cat-air', 'm-hj618', 'mg/m³', '≤', 0.15, 3, null],
      ['item-cod', 'COD', '化学需氧量', 'cat-water', 'm-gb11914', 'mg/L', '≤', 100, 1, null],
      ['item-nh3n', 'NH3N', '氨氮', 'cat-water', 'm-hj535', 'mg/L', '≤', 15, 2, 0.5],
      ['item-nmhc', 'NMHC', '非甲烷总烃', 'cat-gb37822', 'm-gb37822', 'mg/m³', '≤', 60, 2, null],
    ];
    items.forEach(([id, code, name, catId, methodId, unit, op, limit, decimals, lod], i) => {
      this.db.run(
        'INSERT INTO lims_item (id, tenant_id, code, name, category_id, method_id, unit, limit_op, limit_value, decimals, lod, sort) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        id, TENANT, code, name, catId, methodId, unit, op, limit, decimals, lod, i,
      );
    });
  }

  /**
   * 实验室自己的角色与账号：LIMS 的四眼原则（录入人 ≠ 校核人 ≠ 审核人）必须靠"真人账号"落地。
   * 这三个是演示账号，权限只到 LIMS 域，和 HR 的 r-hr 互不越界。
   */
  private ensureLabOrg(): void {
    // admin:console 是"能不能进后台"的开关（/api/admin/bootstrap 要它），其余是实验室域菜单与动作权限
    // lims:job（派单/撤回）单独发给主管角色，普通检测员只拿 lims:job:accept；
    // 这样"能看全所派工"和"只能接自己的单"是两套权限，不是靠前端藏按钮。
    // lims:import 给到检测员：真正天天面对仪器导出文件的是他们，主管不该替他们点"确认写入"
    const perms = ['admin:console', 'lims:entrust', 'lims:entrust:create', 'lims:sample:move', 'lims:task', 'lims:task:enter', 'lims:task:cross', 'lims:task:review', 'lims:task:approve', 'lims:report', 'lims:report:create', 'lims:report:check', 'lims:report:review', 'lims:report:approve', 'lims:audit', 'lims:env', 'lims:env:config', 'lims:standard', 'lims:job:accept', 'lims:import', 'lims:curve'];
    // 商务信息、发票税号、资源台账和派工调度只发给主管/授权角色；普通检测员可建委托但不改商务条款
    // lims:curve 是"能看曲线、能用曲线反算"，lims:curve:manage 才是"能建/能启停"——曲线是受控文件，
    // 检测员天天要用，但不能自己改尺子。
    const mgrPerms = [...perms, 'lims:org', 'lims:entrust:update', 'lims:entrust:sign', 'lims:entrust:review', 'lims:entrust:review:decide', 'lims:sample:dispose:decide', 'lims:job', 'lims:resource', 'lims:task:assign', 'lims:resource:import', 'lims:resource:update', 'lims:numbering', 'lims:numbering:update', 'lims:sampling', 'lims:sampling:create', 'lims:sampling:submit', 'lims:sampling:check', 'lims:curve:manage'];
    const upsertRole = (id: string, code: string, name: string, list: string[]) => {
      const row = this.db.get<{ id: string }>('SELECT id FROM admin_role WHERE id = ?', id);
      if (!row) {
        this.db.run(
          'INSERT INTO admin_role (id, code, name, perms, status, data_scope, created_at) VALUES (?,?,?,?,?,?,?)',
          id, code, name, JSON.stringify(list), 'enabled', 'all', now(),
        );
      }
    };
    upsertRole('r-lab', 'lab', '实验室', perms);
    upsertRole('r-lab-mgr', 'lab-mgr', '实验室主管', mgrPerms);
    const users: Array<[string, string, string, string, string]> = [
      ['u-lab01', 'lab01', '李静', '13800000031', JSON.stringify(['lims:entrust', 'lims:task', 'lims:task:enter', 'lims:env'])],
      ['u-lab02', 'lab02', '张伟', '13800000032', JSON.stringify(['lims:entrust', 'lims:task', 'lims:task:cross'])],
      ['u-lab03', 'lab03', '王建国', '13800000033', JSON.stringify(['lims:entrust', 'lims:task', 'lims:task:review', 'lims:task:approve', 'lims:audit', 'lims:env', 'lims:env:config', 'lims:standard'])],
    ];
    for (const [id, account, name, phone, userPerms] of users) {
      const row = this.db.get<{ id: string }>('SELECT id FROM admin_user WHERE account = ?', account);
      if (row) continue;
      // 密码走 admin 域同一套 scrypt；这里直接调 AdminService 的重置能力，避免两套哈希
      this.db.run(
        'INSERT INTO admin_user (id, account, name, org, phone, role_ids, status, password_hash, dept_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        id, account, name, '实验室', phone, id === 'u-lab03' ? 'r-lab,r-lab-mgr' : 'r-lab', 'enabled', null, 'd-lab', now(),
      );
    }
    // 密码统一由 admin 域补：这里只声明"这些账号该有密码"，不自己算哈希
    this.admin.ensureLabPasswords?.(users.map((u) => u[0]));
  }

  private seedDemo(): void {
    const row = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM lims_entrust');
    if (row && Number(row.c) > 0) return;
    this.createEntrust(
      { client: '北京京诚环保科技有限公司', contractNo: 'HT-2026-0412', bizType: 'sampling', categoryId: 'cat-air', sampleCount: 2, itemIds: ['item-benzene', 'item-toluene', 'item-pm10'], dueAt: '2027-01-10', note: '季度例行监测' },
      { id: 'u-admin', account: 'admin', name: '系统管理员' },
    );
    const second = this.createEntrust(
      { client: '北方化工集团', contractNo: 'HT-2026-0418', bizType: 'sample', categoryId: 'cat-water', sampleCount: 1, itemIds: ['item-cod', 'item-nh3n'], dueAt: '2027-01-06', note: '送样，加急' },
      { id: 'u-admin', account: 'admin', name: '系统管理员' },
    );
    // 第二单预置一条已录入未校核的数据，方便一进系统就能看到"待校核"
    const task = this.db.get<{ id: string }>('SELECT id FROM lims_task WHERE entrust_id = ? AND item_id = ?', second.id, 'item-cod');
    if (task) {
      this.db.run("UPDATE lims_task SET result = '86', judge = 'pass', analyst = '李静', analyst_id = 'u-lab01', status = 'entered', entered_at = ?, updated_at = ? WHERE id = ?", now(), now(), task.id);
      this.audit('task', task.id, 'task.result', { result: '86', judge: 'pass' }, 'lab01');
    }
  }

  private seedSamplingPoints(): void {
    const row = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM lims_sampling_point WHERE tenant_id = ?', TENANT);
    if (row && Number(row.c) > 0) return;
    const points = [
      ['sp-bj-01', 'SP-001', '厂区总排口', '北京京诚环保科技有限公司厂区东门', 116.481, 39.985, 'cat-air'],
      ['sp-bj-02', 'SP-002', '污水总排口', '北京京诚环保科技有限公司污水处理站', 116.476, 39.981, 'cat-water'],
      ['sp-bj-03', 'SP-003', '北侧厂界', '北京京诚环保科技有限公司北侧边界', 116.472, 39.991, 'cat-air'],
    ];
    for (const [id, code, name, address, longitude, latitude, categoryId] of points) {
      this.db.run(
        'INSERT INTO lims_sampling_point (id, tenant_id, code, name, address, longitude, latitude, category_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        id, TENANT, code, name, address, longitude, latitude, categoryId, now(),
      );
    }
  }

  // ── 查询 ────────────────────────────────────────────────────

  meta() {
    const categories = this.db.all<any>(
      `SELECT c.id, c.code, c.name, c.matrix, s.code AS standardCode, s.name AS standardName
         FROM lims_category c LEFT JOIN lims_standard s ON s.id = c.standard_id
        WHERE c.tenant_id = ? ORDER BY c.code`, TENANT,
    );
    const items = this.db.all<any>(
      `SELECT i.id, i.code, i.name, i.category_id AS categoryId, i.unit, i.limit_op AS limitOp,
              i.limit_value AS limitValue, i.decimals, m.code AS methodCode, m.name AS methodName,
              c.name AS categoryName
         FROM lims_item i
         LEFT JOIN lims_method m ON m.id = i.method_id
         LEFT JOIN lims_category c ON c.id = i.category_id
        WHERE i.tenant_id = ? ORDER BY i.sort, i.code`, TENANT,
    );
    const stats = this.db.get<any>(
      `SELECT COUNT(*) AS tasks,
              SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
              SUM(CASE WHEN status = 'entered' THEN 1 ELSE 0 END) AS entered,
              SUM(CASE WHEN status = 'crossed' THEN 1 ELSE 0 END) AS crossed,
              SUM(CASE WHEN status = 'reviewed' THEN 1 ELSE 0 END) AS reviewed,
              SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
              SUM(CASE WHEN judge = 'fail' THEN 1 ELSE 0 END) AS fail
         FROM lims_task WHERE tenant_id = ?`, TENANT,
    );
    const counts = this.db.get<any>(
      `SELECT (SELECT COUNT(*) FROM lims_entrust WHERE tenant_id = ?) AS entrusts,
              (SELECT COUNT(*) FROM lims_sample WHERE tenant_id = ?) AS samples,
              (SELECT COUNT(*) FROM lims_sign WHERE tenant_id = ?) AS signs,
              (SELECT COUNT(*) FROM lims_report WHERE tenant_id = ? AND status <> 'void') AS reports,
              (SELECT COUNT(*) FROM lims_report WHERE tenant_id = ? AND status = 'approved') AS reportsApproved`,
      TENANT, TENANT, TENANT, TENANT, TENANT,
    );
    return {
      categories, items,
      standards: this.db.all<any>('SELECT id, code, name, version, effective_date AS effectiveDate FROM lims_standard WHERE tenant_id = ? ORDER BY code', TENANT),
      methods: this.db.all<any>('SELECT id, code, name, version FROM lims_method WHERE tenant_id = ? ORDER BY code', TENANT),
      flow: SIGN_STEPS,
      statusLabels: TASK_STATUS_LABEL,
      stats: { ...stats, ...counts },
      tenantId: TENANT,
      modules: [
        { key: 'entrust', name: '委托管理', status: 'ready' },
        { key: 'sampling', name: '采样管理', status: 'planned' },
        { key: 'sample', name: '样品管理', status: 'ready' },
        { key: 'testing', name: '检测管理', status: 'ready' },
        { key: 'report', name: '报告管理', status: 'ready' },
        { key: 'resource', name: '资源管理', status: 'planned' },
        { key: 'inventory', name: '试剂耗材', status: 'planned' },
        { key: 'system', name: '系统管理', status: 'planned' },
      ],
    };
  }

  /** LIMS 工作台数据只返回可解释的台账指标，后续大屏和 AI-Claw 复用同一接口。 */
  dashboard() {
    const kpi = this.db.get<any>(
      `SELECT
        (SELECT COUNT(*) FROM lims_entrust WHERE tenant_id = ?) AS entrusts,
        (SELECT COUNT(*) FROM lims_sample WHERE tenant_id = ?) AS samples,
        (SELECT COUNT(*) FROM lims_sample WHERE tenant_id = ? AND status = 'received') AS receivedSamples,
        (SELECT COUNT(*) FROM lims_task WHERE tenant_id = ? AND status = 'pending') AS testingTasks,
        (SELECT COUNT(*) FROM lims_task WHERE tenant_id = ? AND status IN ('entered','crossed','reviewed')) AS signingTasks,
        (SELECT COUNT(*) FROM lims_report WHERE tenant_id = ? AND status <> 'void') AS reports,
        (SELECT COUNT(*) FROM lims_report WHERE tenant_id = ? AND status = 'approved') AS approvedReports,
        (SELECT COUNT(*) FROM lims_task WHERE tenant_id = ? AND judge = 'fail') AS failedTasks,
        (SELECT COUNT(*) FROM lims_task WHERE tenant_id = ? AND json_extract(retest_json,'$.status') IN ('requested','assigned','measured')) AS retesting,
        (SELECT COUNT(*) FROM lims_task WHERE tenant_id = ? AND json_extract(retest_json,'$.status')='confirmed') AS retested,
        (SELECT COUNT(*) FROM lims_field_job WHERE tenant_id = ? AND status = 'dispatched') AS jobsDispatched,
        (SELECT COUNT(*) FROM lims_field_job WHERE tenant_id = ? AND status = 'accepted') AS jobsAccepted,
        (SELECT COUNT(*) FROM lims_field_job WHERE tenant_id = ? AND status = 'done' AND substr(done_at, 1, 10) = substr(?, 1, 10)) AS jobsDoneToday`,
      TENANT, TENANT, TENANT, TENANT, TENANT, TENANT, TENANT, TENANT, TENANT, TENANT, TENANT, TENANT, TENANT, now(),
    );
    Object.assign(kpi,{deliveryOpen:0,deliveryWaiting:0,deliveryReceived:0});
    for (const row of this.db.all<any>("SELECT delivery_json,status FROM lims_report WHERE tenant_id=? AND status='approved'",TENANT)) {
      const state=this.deliveryState(row).state;
      if(state==='received') kpi.deliveryReceived++;
      else if(state==='waiting') kpi.deliveryWaiting++;
      else kpi.deliveryOpen++;
    }
    Object.assign(kpi,{retentionPending:0,retentionActive:0,retentionSoon:0,retentionDue:0});
    for (const row of this.db.all<any>("SELECT retention_json,status FROM lims_sample WHERE tenant_id=? AND retention_json IS NOT NULL AND status<>'destroyed' AND dispose_doc_id IS NULL",TENANT)) {
      const info=this.retentionInfo(row.retention_json,row.status);
      if (info.phase==='pending') kpi.retentionPending++;
      if (info.phase==='active' || info.phase==='soon') kpi.retentionActive++;
      if (info.phase==='soon') kpi.retentionSoon++;
      if (info.phase==='due') kpi.retentionDue++;
    }
    const stages = this.db.all<any>(
      `SELECT status, COUNT(*) AS count FROM lims_task WHERE tenant_id = ? GROUP BY status ORDER BY status`, TENANT,
    );
    const recent = this.db.all<any>(
      `SELECT entity, entity_id AS entityId, action, actor, created_at AS createdAt
         FROM lims_audit WHERE tenant_id = ? ORDER BY rowid DESC LIMIT 8`, TENANT,
    );
    // ── 工作台图表数据：近 14 天受理/签发趋势、样品类别分布、检测员负载、质控通过率 ──
    // now() 落库是北京时间（+8），按天归组也必须用北京时间，否则零点前后会错一天
    const dayOf = (offsetMs: number) => new Date(Date.now() + 8 * 3600_000 - offsetMs).toISOString().slice(0, 10);
    const days: string[] = [];
    for (let i = 13; i >= 0; i -= 1) days.push(dayOf(i * 86400_000));
    const daySet = new Set(days);
    const countByDay = (rows: Array<{ d: string; c: number }>) => {
      const m = new Map<string, number>();
      for (const r of rows) if (daySet.has(r.d)) m.set(r.d, Number(r.c));
      return days.map((d) => m.get(d) ?? 0);
    };
    const entrustRows = this.db.all<any>("SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS c FROM lims_entrust WHERE tenant_id = ? AND created_at >= ? GROUP BY d", TENANT, days[0]);
    const reportRows = this.db.all<any>("SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS c FROM lims_report WHERE tenant_id = ? AND status = 'approved' AND created_at >= ? GROUP BY d", TENANT, days[0]);
    const categories = this.db.all<any>(
      `SELECT COALESCE(c.id, '') AS id, COALESCE(c.name, '未分类') AS name, COUNT(*) AS count
         FROM lims_sample s LEFT JOIN lims_category c ON c.id = s.category_id
        WHERE s.tenant_id = ? GROUP BY c.id, c.name ORDER BY count DESC`, TENANT,
    );
    const workload = this.db.all<any>(
      `SELECT COALESCE(NULLIF(tester_name, ''), analyst, '未指派') AS name, COUNT(*) AS total,
              SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
              SUM(CASE WHEN status IN ('entered','crossed','reviewed') THEN 1 ELSE 0 END) AS inProgress,
              SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS done
         FROM lims_task WHERE tenant_id = ? GROUP BY name ORDER BY total DESC LIMIT 8`, TENANT,
    );
    const qcTotals = this.db.get<any>(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN verdict = 'pass' THEN 1 ELSE 0 END) AS pass, SUM(CASE WHEN verdict = 'fail' THEN 1 ELSE 0 END) AS fail FROM lims_qc WHERE tenant_id = ?`, TENANT,
    );
    return {
      kpi: Object.fromEntries(Object.entries(kpi ?? {}).map(([key, value]) => [key, Number(value ?? 0)])),
      stages: stages.map((s) => ({ status: s.status, count: Number(s.count ?? 0), label: TASK_STATUS_LABEL[s.status as TaskStatus] ?? s.status })),
      recent,
      trend: { days: days.map((d) => d.slice(5)), entrusts: countByDay(entrustRows), reports: countByDay(reportRows) },
      categories: categories.map((c) => ({ id: c.id, name: c.name, count: Number(c.count ?? 0) })),
      workload: workload.map((w) => ({ name: String(w.name ?? '未指派'), total: Number(w.total ?? 0), pending: Number(w.pending ?? 0), inProgress: Number(w.inProgress ?? 0), done: Number(w.done ?? 0) })),
      qc: { total: Number(qcTotals?.total ?? 0), pass: Number(qcTotals?.pass ?? 0), fail: Number(qcTotals?.fail ?? 0) },
      deployment: this.deploymentStatus(),
      workflow: [
        { key: 'entrust', label: '委托受理', description: '客户、合同、样品类别和检测项目' },
        { key: 'sampling', label: '采样执行', description: '派工接单、到场坐标、现场参数、照片和样品标签' },
        { key: 'testing', label: '检测分析', description: '接样、指派、结果、质控和原始记录' },
        { key: 'report', label: '报告签发', description: '编制、校核、审核、批准和归档' },
      ],
    };
  }

  /**
   * 生产就绪检查只报告配置状态，不把密钥或连接串返回给前端。
   * demo 使用 SQLite，正式客户需要明确选择 PostgreSQL、对象存储、签章和备份策略。
   */
  async deploymentStatus() {
    // 这几项是"上线前必过"的自检。判断依据必须是**真跑一次**，不是"环境变量有没有"——
    // 配了对象存储但密钥错、配了备份但目录没写权限，这类问题只有探针能抓出来。
    const authSecret = process.env.SSAI_AUTH_SECRET ?? '';
    const dataDir = process.env.SSAI_DATA_DIR ?? path.join(process.cwd(), '.data');
    const dbFile = path.join(dataDir, 'app.db');
    let dbText = '未初始化';
    let dbOk = false;
    try {
      const st = fs.statSync(dbFile);
      const wal = fs.existsSync(`${dbFile}-wal`) ? 'WAL 开' : 'WAL 关';
      dbText = `sqlite · ${(st.size / 1048576).toFixed(1)}MB · ${wal}`;
      dbOk = fs.accessSync(dbFile, fs.constants.R_OK | fs.constants.W_OK) === undefined;
    } catch { dbOk = false; }
    if (process.env.SSAI_DB_DRIVER === 'postgres') { dbText = 'postgres · 已配置'; dbOk = true; }

    const storage = await this.store().probe();
    const backup = this.backupProbe(dataDir);
    const signer = this.signerProbe();

    const checks = [
      {
        key: 'tenant', label: '租户标识', required: true, ok: Boolean(process.env.SSAI_TENANT_ID),
        value: process.env.SSAI_TENANT_ID ? `已配置（${TENANT}）` : '演示默认租户',
        hint: '一家客户一个值，所有业务表按它隔离；上线后不要再改',
      },
      {
        key: 'database', label: '数据库', required: true, ok: dbOk, value: dbText,
        hint: 'SQLite 单文件，适合单机 <50 并发写；多节点请切 PostgreSQL（见部署文档 §4）',
      },
      {
        key: 'storage', label: '对象存储', required: true, ok: storage.ok,
        value: `${storage.driver === 's3' ? 'S3 兼容' : '本地目录'} · ${storage.detail} · ${storage.ms}ms`,
        hint: '探针会真写 1KB、读回逐字节比对再删；配了 S3 还会核对镜像是否真写进去',
      },
      {
        key: 'signature', label: '电子签章服务', required: false, ok: signer.ok, value: signer.detail,
        hint: '本地 HMAC 签章能证明"本系统签发、内容未改"，但没有 CA 法律效力；接 CA 只换实现',
      },
      {
        key: 'backup', label: '备份策略', required: true, ok: backup.ok, value: backup.detail,
        hint: '看最近一次备份的时间、清单和库完整性；超过 26 小时算过期',
      },
      {
        key: 'secret', label: '会话密钥', required: true, ok: authSecret.length >= 16,
        value: authSecret.length >= 16 ? '已配置（环境变量）' : '演示默认（数据目录 auth.secret）',
        hint: '多节点/重建容器必须用环境变量，否则会话会丢',
      },
    ];
    const blocking = checks.filter((c) => c.required && !c.ok).map((c) => c.label);
    return { mode: blocking.length ? 'demo-or-staging' : 'production-ready', blocking, checks, checkedAt: now() };
  }

  /** 备份探针：最近一次备份在不在、多久以前、清单与库完整性能不能过 */
  private backupProbe(dataDir: string): { ok: boolean; detail: string } {
    const root = process.env.SSAI_BACKUP_DIR || path.join(dataDir, '..', 'backups');
    try {
      if (!fs.existsSync(root)) return { ok: false, detail: `备份目录不存在（${root}），先跑 deploy/backup.sh` };
      const dirs = fs.readdirSync(root).filter((d) => /^20\d{6}-\d{6}$/.test(d)).sort();
      if (!dirs.length) return { ok: false, detail: '没有任何备份批次，先跑 deploy/backup.sh' };
      const latest = dirs[dirs.length - 1];
      const full = path.join(root, latest);
      const stat = fs.statSync(full);
      const ageH = (Date.now() - stat.mtimeMs) / 3600000;
      const hasSums = fs.existsSync(path.join(full, 'SHA256SUMS'));
      const dbPath = path.join(full, 'app.db');
      const size = fs.existsSync(dbPath) ? fs.statSync(dbPath).size : 0;
      // 库文件至少要能读出 sqlite 头，否则就是"备了个空壳"
      let header = false;
      try {
        const fd = fs.openSync(dbPath, 'r');
        const buf = Buffer.alloc(16);
        fs.readSync(fd, buf, 0, 16, 0);
        fs.closeSync(fd);
        header = buf.toString('utf8', 0, 15) === 'SQLite format 3';
      } catch { header = false; }
      const ok = hasSums && header && size > 0 && ageH <= 26;
      const parts = [
        `最近 ${latest}`,
        `${ageH.toFixed(1)}h 前`,
        `${(size / 1048576).toFixed(1)}MB`,
        header ? '库头正常' : '库文件异常',
        hasSums ? '清单齐全' : '缺 SHA256SUMS',
      ];
      if (ageH > 26) parts.push('已过期（>26h）');
      return { ok, detail: parts.join(' · ') };
    } catch (e) {
      return { ok: false, detail: `备份检查失败：${e instanceof Error ? e.message : String(e)}` };
    }
  }

  /** 签章探针：密钥够长、算法能跑出确定结果，才算"能用"，不是"配了" */
  private signerProbe(): { ok: boolean; detail: string } {
    const key = process.env.SSAI_SIGN_KEY ?? '';
    const provider = process.env.SSAI_SIGN_PROVIDER || 'local-hmac';
    if (!key) return { ok: false, detail: '未配置 SSAI_SIGN_KEY（当前只用手写签名图 + 内容指纹）' };
    if (key.length < 32) return { ok: false, detail: `SSAI_SIGN_KEY 太短（${key.length} 位，至少 32）` };
    const probe = createHmac('sha256', key).update('seal-probe').digest('hex');
    if (probe.length !== 64) return { ok: false, detail: 'HMAC 计算异常' };
    return { ok: true, detail: `${provider} · HMAC-SHA256 探针通过（${probe.slice(0, 8)}…）` };
  }

  // 展示端只读聚合数据，不返回姓名、客户、检测值或签字明细。
  board() {
    const counts = (source: 'lims_task' | 'lims_sample' | 'lims_report') =>
      Object.fromEntries(this.db.all<{ status: string; n: number }>(
        `SELECT status, count(*) AS n FROM ${source} WHERE tenant_id=? GROUP BY status`, TENANT,
      ).map(row => [row.status, row.n]));
    const trend = this.db.all<{ date: string; n: number }>(
      `WITH RECURSIVE days(d) AS (SELECT date(?, '-6 days') UNION ALL
       SELECT date(d,'+1 day') FROM days WHERE d < ?)
       SELECT d AS date, count(e.id) AS n FROM days LEFT JOIN lims_entrust e
       ON e.tenant_id=? AND substr(e.created_at,1,10)=d GROUP BY d ORDER BY d`, day(), day(), TENANT);
    const summary = this.db.get<any>(
      `SELECT count(*) AS total, count(CASE WHEN due_at < ? AND length(due_at)>=10 AND NOT EXISTS
       (SELECT 1 FROM lims_report r WHERE r.tenant_id=e.tenant_id AND r.entrust_id=e.id AND r.status='approved')
       THEN 1 END) AS overdue FROM lims_entrust e WHERE tenant_id=?`, day(), TENANT);
    return { asOf: now(), ...summary, trend, tasks: counts('lims_task'), samples: counts('lims_sample'), reports: counts('lims_report') };
  }

  listSamples(q: { status?: string; keyword?: string; limit?: string }) {
    const where = ['s.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.status) { where.push('s.status = ?'); params.push(q.status); }
    if (q.keyword) {
      const k = `%${q.keyword}%`;
      where.push('(s.code LIKE ? OR s.name LIKE ? OR e.no LIKE ? OR e.client LIKE ?)');
      params.push(k, k, k, k);
    }
    const limit = Math.min(500, Math.max(1, Number(q.limit) || 200));
    const rows = this.db.all<any>(
      `SELECT s.id, s.code, s.name, s.kind, s.status, s.received_at AS receivedAt, s.created_at AS createdAt,
              s.container, s.amount_text AS amountText, s.location, s.anomaly,
              s.holder, s.holder_id AS holderId, s.out_at AS outAt, s.due_back_at AS dueBackAt, s.returned_at AS returnedAt,
              s.disposed_at AS disposedAt, s.dispose_method AS disposeMethod, s.dispose_doc_id AS disposeDocId, s.retention_json AS retentionJson,
              COALESCE(s.preservation, e.preservation) AS preservation,
              e.id AS entrustId, e.no AS entrustNo, e.client,
              c.name AS categoryName,
              (SELECT COUNT(*) FROM lims_task t WHERE t.sample_id = s.id) AS taskCount,
              (SELECT COUNT(*) FROM lims_task t WHERE t.sample_id = s.id AND t.status = 'approved') AS approvedCount
         FROM lims_sample s JOIN lims_entrust e ON e.id = s.entrust_id
         LEFT JOIN lims_category c ON c.id = s.category_id
        WHERE ${where.join(' AND ')} ORDER BY s.created_at DESC LIMIT ${limit}`,
      ...params,
    );
    return { rows: rows.map(({retentionJson,...s}) => ({ ...s, retention:this.retentionInfo(retentionJson,s.status), taskCount: Number(s.taskCount), approvedCount: Number(s.approvedCount) })) };
  }

  samplingMeta() {
    return {
      points: this.db.all<any>('SELECT id, code, name, address, longitude, latitude, category_id AS categoryId FROM lims_sampling_point WHERE tenant_id = ? ORDER BY code', TENANT),
      entrusts: this.db.all<any>(
        `SELECT e.id, e.no, e.client, e.due_at AS dueAt,
                (SELECT COUNT(*) FROM lims_sample s WHERE s.entrust_id = e.id) AS sampleCount,
                (SELECT COUNT(*) FROM lims_sample s WHERE s.entrust_id = e.id AND s.status = 'sampled') AS pendingCount
           FROM lims_entrust e WHERE e.tenant_id = ? AND e.biz_type = 'sampling'
          ORDER BY e.created_at DESC`, TENANT,
      ).map((e) => ({ ...e, sampleCount: Number(e.sampleCount), pendingCount: Number(e.pendingCount) })),
      people: this.db.all<any>("SELECT id, account, name, phone FROM admin_user WHERE status = 'enabled' AND role_ids LIKE '%r-lab%' ORDER BY name"),
      vehicles: this.db.all<any>("SELECT id, plate_no AS plateNo, brand_model AS model, vehicle_type, status, inspection_due AS inspectionDue FROM lims_vehicle WHERE tenant_id = ? AND status = '可用' ORDER BY plate_no", TENANT),
      instruments: this.db.all<any>("SELECT id, code, name, model, calibrate_due AS calibrateDue FROM lims_equipment WHERE tenant_id = ? AND status = '在用' ORDER BY code", TENANT),
      statuses: { planned: '待执行', executing: '采样中', submitted: '待审核', checked: '已审核', cancelled: '已取消' },
    };
  }

  listSamplingPlans(q: { status?: string; keyword?: string; limit?: string }) {
    const where = ['p.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.status) { where.push('p.status = ?'); params.push(q.status); }
    if (q.keyword) { const k = `%${q.keyword}%`; where.push('(p.no LIKE ? OR e.no LIKE ? OR e.client LIKE ? OR p.leader_name LIKE ?)'); params.push(k, k, k, k); }
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
    const rows = this.db.all<any>(
      `SELECT p.id, p.no, p.plan_date AS planDate, p.start_time AS startTime, p.end_time AS endTime,
              p.status, p.vehicle, p.vehicle_id AS vehicleId, p.instrument_ids AS instrumentIds,
              p.instrument_names AS instrumentNames, p.container_plan AS containerPlan,
              p.preservation, p.requirement, p.conflict_override AS conflictOverride,
              p.override_reason AS overrideReason, p.leader_id AS leaderId,
              p.leader_name AS leaderName, p.field_confirm AS fieldConfirm, p.submitted_at AS submittedAt,
              e.id AS entrustId, e.no AS entrustNo, e.client,
              (SELECT COUNT(*) FROM lims_sampling_plan_sample ps WHERE ps.plan_id = p.id) AS sampleCount,
              (SELECT COUNT(*) FROM lims_sample s WHERE s.entrust_id = e.id) AS entrustSampleCount,
              (SELECT GROUP_CONCAT(s.code, '、') FROM lims_sampling_plan_sample ps JOIN lims_sample s ON s.id = ps.sample_id WHERE ps.plan_id = p.id) AS sampleCodes,
              (SELECT COUNT(*) FROM lims_sampling_plan_sample ps WHERE ps.plan_id = p.id AND ps.point_id IS NULL) AS unassignedSampleCount,
              (SELECT COUNT(*) FROM lims_sampling_member m WHERE m.plan_id = p.id) AS memberCount,
              (SELECT GROUP_CONCAT(m.user_name, '、') FROM lims_sampling_member m WHERE m.plan_id = p.id) AS memberNames,
              (SELECT COUNT(*) FROM lims_sampling_plan_point pp WHERE pp.plan_id = p.id) AS pointCount,
              (SELECT GROUP_CONCAT(sp.name, '、') FROM lims_sampling_plan_point pp JOIN lims_sampling_point sp ON sp.id = pp.point_id WHERE pp.plan_id = p.id) AS pointNames
         FROM lims_sampling_plan p JOIN lims_entrust e ON e.id = p.entrust_id
        WHERE ${where.join(' AND ')} ORDER BY p.plan_date DESC, p.created_at DESC LIMIT ${limit}`,
      ...params,
    );
    return {
      rows: rows.map((r) => ({
        ...r,
        memberCount: Number(r.memberCount), pointCount: Number(r.pointCount),
        sampleCount: r.sampleCount === null ? null : Number(r.sampleCount),
        entrustSampleCount: Number(r.entrustSampleCount ?? 0),
        unassignedSampleCount: Number(r.unassignedSampleCount ?? 0),
        conflictOverride: Number(r.conflictOverride ?? 0) === 1,
        instrumentIds: this.parseIdList(r.instrumentIds),
        fieldConfirm: r.fieldConfirm ? JSON.parse(r.fieldConfirm) : null,
      })),
    };
  }

  /** 排采样计划时选样品：列出这张委托下的样品，顺带标出已经被别的计划排过的，避免一管样品上两张计划 */
  samplingEntrustSamples(entrustId: string) {
    const entrust = this.db.get<any>("SELECT id, no, client, biz_type AS bizType FROM lims_entrust WHERE tenant_id = ? AND id = ?", TENANT, entrustId);
    if (!entrust) throw new NotFoundException('委托单不存在');
    const rows = this.db.all<any>(
      // 一件样品可能历史上有过几张计划（改排/取消过），这里只回"当前最该看的那张"：
      // 采样中 > 待执行 > 其他，同档取日期最近的，避免一件样品在弹窗里出现多行。
      `SELECT s.id, s.code, s.name, s.kind, s.status, s.container, s.amount_text AS amountText,
              (SELECT ps.plan_id FROM lims_sampling_plan_sample ps JOIN lims_sampling_plan p ON p.id = ps.plan_id
                WHERE ps.sample_id = s.id AND p.status <> 'cancelled'
                ORDER BY CASE p.status WHEN 'executing' THEN 0 WHEN 'planned' THEN 1 WHEN 'submitted' THEN 2 ELSE 3 END,
                         p.plan_date DESC, p.created_at DESC LIMIT 1) AS planId,
              (SELECT p.no FROM lims_sampling_plan_sample ps JOIN lims_sampling_plan p ON p.id = ps.plan_id
                WHERE ps.sample_id = s.id AND p.status <> 'cancelled'
                ORDER BY CASE p.status WHEN 'executing' THEN 0 WHEN 'planned' THEN 1 WHEN 'submitted' THEN 2 ELSE 3 END,
                         p.plan_date DESC, p.created_at DESC LIMIT 1) AS planNo,
              (SELECT p.status FROM lims_sampling_plan_sample ps JOIN lims_sampling_plan p ON p.id = ps.plan_id
                WHERE ps.sample_id = s.id AND p.status <> 'cancelled'
                ORDER BY CASE p.status WHEN 'executing' THEN 0 WHEN 'planned' THEN 1 WHEN 'submitted' THEN 2 ELSE 3 END,
                         p.plan_date DESC, p.created_at DESC LIMIT 1) AS planStatus
         FROM lims_sample s
        WHERE s.tenant_id = ? AND s.entrust_id = ? ORDER BY s.code`, TENANT, entrustId,
    );
    return { entrust, rows };
  }

  /** 计划详情：样品清单是这一版的重点，谁在哪个点、采没采到，一张表说清 */
  samplingPlanDetail(id: string) {
    const plan = this.db.get<any>(
      `SELECT p.*, e.no AS entrustNo, e.client FROM lims_sampling_plan p JOIN lims_entrust e ON e.id = p.entrust_id
        WHERE p.tenant_id = ? AND p.id = ?`, TENANT, id,
    );
    if (!plan) throw new NotFoundException('采样计划不存在');
    const members = this.db.all<any>('SELECT user_id AS userId, user_name AS userName, is_leader AS isLeader FROM lims_sampling_member WHERE plan_id = ?', id);
    const points = this.db.all<any>(
      `SELECT sp.id, sp.code, sp.name, sp.address, sp.longitude, sp.latitude
         FROM lims_sampling_plan_point pp JOIN lims_sampling_point sp ON sp.id = pp.point_id
        WHERE pp.plan_id = ? ORDER BY sp.code`, id,
    );
    const samples = this.db.all<any>(
      `SELECT s.id, s.code, s.name, s.kind, s.status, s.container, s.amount_text AS amountText,
              s.collected_at AS collectedAt, s.collected_by AS collectedBy, s.collected_addr AS collectedAddr,
              ps.point_id AS pointId, sp.code AS pointCode, sp.name AS pointName
         FROM lims_sampling_plan_sample ps
         JOIN lims_sample s ON s.id = ps.sample_id
         LEFT JOIN lims_sampling_point sp ON sp.id = ps.point_id
        WHERE ps.plan_id = ? ORDER BY sp.code, s.code`, id,
    );
    return {
      plan: {
        ...plan,
        instrumentIds: this.parseIdList(plan.instrument_ids),
        conflictOverride: Number(plan.conflict_override ?? 0) === 1,
        fieldConfirm: plan.field_confirm ? JSON.parse(plan.field_confirm) : null,
      },
      members: members.map((m) => ({ ...m, isLeader: Number(m.isLeader) === 1 })),
      points,
      samples,
    };
  }


  /**
   * 采样排单冲突预检：同一时间窗里，同一个人、同一辆车、同一台仪器只能出现在一张计划上。
   * 只比对待执行/采样中/待审核三种仍占资源的计划；已审核、已取消不占。
   * 老计划没有时间窗的按整天占用（宁可多拦一次，也不让两拨人同时到同一个点）。
   */
  samplingScheduleConflicts(body: any, excludeId?: string) {
    const planDate = String(body?.planDate ?? '').trim();
    const startTime = String(body?.startTime ?? '').trim();
    const endTime = String(body?.endTime ?? '').trim();
    const parse = (date: string, time: string, fallback: string) => {
      if (!date) return NaN;
      return this.parseScheduleTime(`${date} ${time || fallback}`);
    };
    const start = parse(planDate, startTime, '00:00');
    const end = parse(planDate, endTime, '23:59');
    if (start === null || Number.isNaN(start)) throw new BadRequestException('采样日期格式应为 yyyy-MM-dd');
    if (end === null || Number.isNaN(end)) throw new BadRequestException('采样时间窗格式应为 HH:mm');
    if (endTime && !startTime) throw new BadRequestException('填结束时间前先填开始时间');
    if (end <= start) throw new BadRequestException('结束时间必须晚于开始时间');

    const leaderId = String(body?.leaderId ?? '').trim();
    const memberIds = Array.isArray(body?.memberIds) ? body.memberIds.map(String).filter(Boolean) : [];
    if (leaderId && !memberIds.includes(leaderId)) memberIds.unshift(leaderId);
    const vehicleId = String(body?.vehicleId ?? '').trim();
    const instrumentIds = Array.from(new Set(this.parseIdList(body?.instrumentIds)));
    const warnings: string[] = [];

    if (vehicleId) {
      const car = this.db.get<any>('SELECT * FROM lims_vehicle WHERE tenant_id = ? AND id = ?', TENANT, vehicleId);
      if (!car) throw new BadRequestException('所选车辆不存在');
      if (car.status !== '可用') throw new BadRequestException(`车辆 ${car.plate_no} 当前为「${car.status}」，不能排单`);
    }
    for (const id of instrumentIds) {
      const eq = this.db.get<any>('SELECT * FROM lims_equipment WHERE tenant_id = ? AND id = ?', TENANT, id);
      if (!eq) throw new BadRequestException('所选仪器不存在');
      if (eq.status !== '在用') throw new BadRequestException(`仪器 ${eq.code} 当前为「${eq.status}」，不能安排采样`);
      if (!eq.calibrate_due || (eq.verify_due && eq.verify_due < day())) throw new BadRequestException('仪器缺少校准有效期或期间核查已逾期');
      if (eq.calibrate_due && eq.calibrate_due < day()) throw new BadRequestException(`仪器 ${eq.code} 校准有效期已于 ${eq.calibrate_due} 到期，不能带到现场`);
      const soon = new Date(Date.parse(day()) + 30 * 86400000).toISOString().slice(0, 10);
      if (eq.calibrate_due && eq.calibrate_due <= soon) warnings.push(`仪器 ${eq.code} 校准将于 ${eq.calibrate_due} 到期`);
    }

    const plans = this.db.all<any>(
      `SELECT p.id, p.no, p.plan_date, p.start_time, p.end_time, p.vehicle_id, p.vehicle,
              p.instrument_ids, p.leader_id, p.status, e.no AS entrustNo
         FROM lims_sampling_plan p JOIN lims_entrust e ON e.id = p.entrust_id
        WHERE p.tenant_id = ? AND p.status IN ('planned','executing','submitted')
          AND p.plan_date = ? AND (? = '' OR p.id <> ?)`,
      TENANT, planDate, excludeId ?? '', excludeId ?? '',
    );
    const toMs = (p: any) => {
      const ps = this.parseScheduleTime(`${p.plan_date} ${p.start_time || '00:00'}`);
      const pe = this.parseScheduleTime(`${p.plan_date} ${p.end_time || '23:59'}`);
      return { ps: Number.isNaN(ps) ? null : ps, pe: Number.isNaN(pe) ? null : pe };
    };
    const overlap = (p: any) => {
      const { ps, pe } = toMs(p);
      return ps !== null && pe !== null && ps < end && pe > start;
    };
    const brief = (p: any) => ({ id: p.id, no: p.no, entrustNo: p.entrustNo, planDate: p.plan_date, startTime: p.start_time, endTime: p.end_time, status: p.status });
    const conflicts: Array<{ type: 'staff' | 'vehicle' | 'instrument'; resource: string; plans: unknown[] }> = [];
    const hitPlans = plans.filter(overlap);

    if (memberIds.length && hitPlans.length) {
      const rows = this.db.all<any>(`SELECT plan_id, user_id, user_name FROM lims_sampling_member WHERE plan_id IN (${hitPlans.map(() => '?').join(',')})`, ...hitPlans.map((p) => p.id));
      const clash = new Map<string, any>();
      for (const r of rows) if (memberIds.includes(r.user_id)) clash.set(r.plan_id, r.user_name);
      for (const [planId, name] of clash) {
        const p = hitPlans.find((x) => x.id === planId);
        if (p) conflicts.push({ type: 'staff', resource: name, plans: [brief(p)] });
      }
    }
    if (vehicleId) {
      const js = hitPlans.filter((p) => p.vehicle_id === vehicleId);
      if (js.length) {
        const car = this.db.get<any>('SELECT plate_no FROM lims_vehicle WHERE tenant_id = ? AND id = ?', TENANT, vehicleId);
        conflicts.push({ type: 'vehicle', resource: car?.plate_no || vehicleId, plans: js.map(brief) });
      }
    }
    for (const id of instrumentIds) {
      const js = hitPlans.filter((p) => this.parseIdList(p.instrument_ids).includes(id));
      if (js.length) {
        const eq = this.db.get<any>('SELECT code, name FROM lims_equipment WHERE tenant_id = ? AND id = ?', TENANT, id);
        conflicts.push({ type: 'instrument', resource: eq ? `${eq.code} ${eq.name}` : id, plans: js.map(brief) });
      }
    }
    return { conflicts, warnings };
  }

  createSamplingPlan(body: any, actor: { id?: string; account?: string; name?: string }) {
    const entrustId = String(body?.entrustId ?? '').trim();
    const entrust = this.db.get<any>("SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ? AND biz_type = 'sampling'", TENANT, entrustId);
    if (!entrust) throw new BadRequestException('采样计划必须关联采样类委托单');
    this.assertEntrustApprovedForSampling(entrust);
    const planDate = String(body?.planDate ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(planDate)) throw new BadRequestException('采样日期格式应为 yyyy-MM-dd');
    const leaderId = String(body?.leaderId ?? '').trim();
    const leader = this.db.get<any>("SELECT id, name FROM admin_user WHERE status = 'enabled' AND id = ?", leaderId);
    if (!leader) throw new BadRequestException('采样组长不存在');
    const pointIds = Array.isArray(body?.pointIds) ? body.pointIds.map(String).filter(Boolean) : [];
    if (!pointIds.length) throw new BadRequestException('至少选择一个采样点');
    const validPoints = this.db.all<any>(`SELECT id FROM lims_sampling_point WHERE tenant_id = ? AND id IN (${pointIds.map(() => '?').join(',')})`, TENANT, ...pointIds);
    if (validPoints.length !== pointIds.length) throw new BadRequestException('采样点中存在无效数据');

    // 计划要落到"哪几管样品、各自哪个点"。没显式给就按所选点位轮着分，至少保证一管样品不会挂空。
    const entrustSamples = this.db.all<any>('SELECT id, code FROM lims_sample WHERE tenant_id = ? AND entrust_id = ? ORDER BY code', TENANT, entrustId);
    if (!entrustSamples.length) throw new BadRequestException('该委托下还没有样品，先接样再排采样计划');
    const rawSamples: any[] = Array.isArray(body?.samples) ? body.samples.filter((x: any) => x && x.sampleId) : [];
    let planSamples: Array<{ sampleId: string; pointId: string }>;
    let autoAssigned = false;
    if (rawSamples.length) {
      const byId = new Map(entrustSamples.map((s: any) => [String(s.id), s.code]));
      const seen = new Set<string>();
      planSamples = rawSamples.map((x: any, idx: number) => {
        const sampleId = String(x.sampleId);
        if (!byId.has(sampleId)) throw new BadRequestException(`样品 ${sampleId} 不属于该委托单`);
        if (seen.has(sampleId)) throw new BadRequestException(`样品 ${byId.get(sampleId)} 在同一张计划里重复出现`);
        seen.add(sampleId);
        const pointId = String(x.pointId ?? '').trim();
        if (pointId && !pointIds.includes(pointId)) throw new BadRequestException(`样品 ${byId.get(sampleId)} 选的采样点不在本计划里`);
        return { sampleId, pointId: pointId || pointIds[idx % pointIds.length] };
      });
    } else {
      autoAssigned = true;
      planSamples = entrustSamples.map((s: any, idx: number) => ({ sampleId: String(s.id), pointId: pointIds[idx % pointIds.length] }));
    }
    const unassigned = entrustSamples.length - planSamples.length;
    const memberIds = Array.isArray(body?.memberIds) ? [...new Set(body.memberIds.map(String).filter(Boolean))] : [leaderId];
    if (!memberIds.includes(leaderId)) memberIds.unshift(leaderId);
    const members = this.db.all<any>(`SELECT id, name FROM admin_user WHERE status = 'enabled' AND id IN (${memberIds.map(() => '?').join(',')})`, ...memberIds);
    if (members.length !== memberIds.length) throw new BadRequestException('采样人员中存在无效账号');
    // 时间窗、车辆、仪器、容器保存：评审看排单就是看这几列，缺一列页面就"空"
    const startTime = String(body?.startTime ?? '').trim();
    const endTime = String(body?.endTime ?? '').trim();
    if (startTime && !/^\d{2}:\d{2}$/.test(startTime)) throw new BadRequestException('开始时间格式应为 HH:mm');
    if (endTime && !/^\d{2}:\d{2}$/.test(endTime)) throw new BadRequestException('结束时间格式应为 HH:mm');
    const vehicleId = String(body?.vehicleId ?? '').trim();
    let vehicleName = String(body?.vehicle ?? '').trim();
    if (vehicleId) {
      const car = this.db.get<any>('SELECT * FROM lims_vehicle WHERE tenant_id = ? AND id = ?', TENANT, vehicleId);
      if (!car) throw new BadRequestException('所选车辆不存在');
      vehicleName = `${car.plate_no}${car.model ? `（${car.model}）` : ''}`;
    }
    const instrumentIds = Array.from(new Set(this.parseIdList(body?.instrumentIds)));
    const instrumentNames = instrumentIds.map((iid) => {
      const eq = this.db.get<any>('SELECT code, name FROM lims_equipment WHERE tenant_id = ? AND id = ?', TENANT, iid);
      return eq ? `${eq.code} ${eq.name}` : '';
    }).filter(Boolean);
    const schedule = this.samplingScheduleConflicts({ planDate, startTime, endTime, leaderId, memberIds, vehicleId, instrumentIds });
    const force = body?.force === true;
    const overrideReason = String(body?.overrideReason ?? '').trim();
    if (schedule.conflicts.length && !force) {
      throw new ConflictException({ message: '人员、车辆或仪器在该时间窗已有采样计划，请调整时间或填写调度说明后强制排单', conflicts: schedule.conflicts });
    }
    if (schedule.conflicts.length && force && overrideReason.length < 4) {
      throw new BadRequestException('强制覆盖排单冲突时必须填写至少 4 个字的调度说明');
    }
    const t = now();
    const id = `spl-${randomUUID().slice(0, 8)}`;
    const no = this.nextNo('CJ');
    this.db.transaction(() => {
      this.db.run(
        'INSERT INTO lims_sampling_plan (id, tenant_id, no, entrust_id, plan_date, start_time, end_time, leader_id, leader_name, vehicle, vehicle_id, instrument_ids, instrument_names, container_plan, preservation, requirement, status, conflict_override, override_reason, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id, TENANT, no, entrustId, planDate, startTime || null, endTime || null, leaderId, leader.name,
        vehicleName || null, vehicleId || null, JSON.stringify(instrumentIds), instrumentNames.join('；') || null,
        String(body?.containerPlan ?? '').trim() || null, String(body?.preservation ?? '').trim() || null,
        String(body?.requirement ?? '').trim() || null, 'planned',
        schedule.conflicts.length && force ? 1 : 0, schedule.conflicts.length && force ? overrideReason : null,
        actor?.name ?? '-', t, t,
      );
      for (const m of members) this.db.run('INSERT INTO lims_sampling_member (id, tenant_id, plan_id, user_id, user_name, is_leader) VALUES (?,?,?,?,?,?)', randomUUID(), TENANT, id, m.id, m.name, m.id === leaderId ? 1 : 0);
      for (const pointId of pointIds) this.db.run('INSERT INTO lims_sampling_plan_point (id, tenant_id, plan_id, point_id) VALUES (?,?,?,?)', randomUUID(), TENANT, id, pointId);
      for (const s of planSamples) this.db.run('INSERT INTO lims_sampling_plan_sample (id, tenant_id, plan_id, sample_id, point_id, created_at) VALUES (?,?,?,?,?,?)', randomUUID(), TENANT, id, s.sampleId, s.pointId, t);
    });
    this.audit('sampling', id, 'sampling.plan.create', {
      no, entrustNo: entrust.no, planDate, window: startTime && endTime ? `${startTime}-${endTime}` : null,
      leader: leader.name, points: pointIds.length, vehicle: vehicleName || null,
      instruments: instrumentNames, conflicts: schedule.conflicts.length, override: force,
      samples: planSamples.length, autoAssigned,
    }, actor?.account ?? '-');
    const warnings = [...schedule.warnings];
    if (autoAssigned) warnings.push(`未指定样品，已按点位轮排 ${planSamples.length} 件，可在详情里核对`);
    if (unassigned > 0) warnings.push(`还有 ${unassigned} 件样品没排进本计划`);
    return { id, no, status: 'planned', memberCount: members.length, pointCount: pointIds.length, sampleCount: planSamples.length, conflicts: schedule.conflicts, warnings };
  }

  /** 排单信息修改：只允许待执行的计划改时间/车/仪器/容器，开始采样后改的是现场事实，得走流程 */
  updateSamplingPlanInfo(id: string, body: any, actor: { id?: string; account?: string; name?: string; role?: string; perms?: string[] }) {
    const plan = this.db.get<any>('SELECT * FROM lims_sampling_plan WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!plan) throw new NotFoundException('采样计划不存在');
    if (plan.status !== 'planned') throw new BadRequestException('只有待执行的采样计划可以修改排单信息');
    const planDate = String(body?.planDate ?? plan.plan_date).trim();
    const startTime = String(body?.startTime ?? plan.start_time ?? '').trim();
    const endTime = String(body?.endTime ?? plan.end_time ?? '').trim();
    const vehicleId = String(body?.vehicleId ?? plan.vehicle_id ?? '').trim();
    const instrumentIds = body?.instrumentIds === undefined ? this.parseIdList(plan.instrument_ids) : Array.from(new Set(this.parseIdList(body.instrumentIds)));
    const leaderId = String(body?.leaderId ?? plan.leader_id).trim();
    const memberIds = Array.isArray(body?.memberIds)
      ? body.memberIds.map(String).filter(Boolean)
      : this.db.all<any>('SELECT user_id FROM lims_sampling_member WHERE plan_id = ?', id).map((m) => String(m.user_id));
    const schedule = this.samplingScheduleConflicts({ planDate, startTime, endTime, leaderId, memberIds, vehicleId, instrumentIds }, id);
    const force = body?.force === true;
    const overrideReason = String(body?.overrideReason ?? '').trim();
    if (schedule.conflicts.length && !force) throw new ConflictException({ message: '人员、车辆或仪器在该时间窗已有采样计划', conflicts: schedule.conflicts });
    if (schedule.conflicts.length && force && overrideReason.length < 4) throw new BadRequestException('强制覆盖排单冲突时必须填写至少 4 个字的调度说明');
    const car = vehicleId ? this.db.get<any>('SELECT * FROM lims_vehicle WHERE tenant_id = ? AND id = ?', TENANT, vehicleId) : null;
    const instrumentNames = instrumentIds.map((iid) => {
      const eq = this.db.get<any>('SELECT code, name FROM lims_equipment WHERE tenant_id = ? AND id = ?', TENANT, iid);
      return eq ? `${eq.code} ${eq.name}` : '';
    }).filter(Boolean);
    this.db.run(
      `UPDATE lims_sampling_plan SET plan_date = ?, start_time = ?, end_time = ?, vehicle = COALESCE(?, vehicle), vehicle_id = ?,
         instrument_ids = ?, instrument_names = ?, container_plan = COALESCE(?, container_plan), preservation = COALESCE(?, preservation),
         requirement = COALESCE(?, requirement), conflict_override = ?, override_reason = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`,
      planDate, startTime || null, endTime || null, car ? `${car.plate_no}${car.model ? `（${car.model}）` : ''}` : null, vehicleId || null,
      JSON.stringify(instrumentIds), instrumentNames.join('；') || null,
      body?.containerPlan === undefined ? null : String(body.containerPlan).trim() || null,
      body?.preservation === undefined ? null : String(body.preservation).trim() || null,
      body?.requirement === undefined ? null : String(body.requirement).trim() || null,
      schedule.conflicts.length && force ? 1 : 0, schedule.conflicts.length && force ? overrideReason : null,
      now(), TENANT, id,
    );
    // 排单时间/车/仪器改了以后，还要能改"这趟到底采哪几管、各去哪个点"：
    // 现场临时多带一管、少带一管、某管换点位都是常事，不能逼用户取消重排（取消就丢单号，客户对不上）。
    let pointIds = this.db.all<any>('SELECT point_id AS pointId FROM lims_sampling_plan_point WHERE plan_id = ?', id).map((r) => String(r.pointId));
    const pointChanged = Array.isArray(body?.pointIds);
    if (pointChanged) {
      const next: string[] = Array.from(new Set<string>((body.pointIds as any[]).map((x: any) => String(x)).filter(Boolean)));
      if (!next.length) throw new BadRequestException('至少保留一个采样点');
      const valid = this.db.all<any>(`SELECT id FROM lims_sampling_point WHERE tenant_id = ? AND id IN (${next.map(() => '?').join(',')})`, TENANT, ...next);
      if (valid.length !== next.length) throw new BadRequestException('采样点中存在无效数据');
      pointIds = next;
    }
    let sampleChange: { before: number; after: number; added: string[]; removed: string[] } | null = null;
    let planSamples: Array<{ sampleId: string; pointId: string }> = [];
    if (Array.isArray(body?.samples)) {
      const entrustSamples = this.db.all<any>('SELECT id, code FROM lims_sample WHERE tenant_id = ? AND entrust_id = ?', TENANT, plan.entrust_id);
      const codeOf = new Map(entrustSamples.map((s: any) => [String(s.id), String(s.code)]));
      const seen = new Set<string>();
      planSamples = body.samples.filter((x: any) => x && x.sampleId).map((x: any) => {
        const sampleId = String(x.sampleId);
        if (!codeOf.has(sampleId)) throw new BadRequestException(`样品 ${sampleId} 不属于该委托单`);
        if (seen.has(sampleId)) throw new BadRequestException(`样品 ${codeOf.get(sampleId)} 在本计划里重复出现`);
        seen.add(sampleId);
        const pointId = String(x.pointId ?? '').trim();
        if (pointId && !pointIds.includes(pointId)) throw new BadRequestException(`样品 ${codeOf.get(sampleId)} 选的采样点不在本计划里`);
        return { sampleId, pointId: pointId || pointIds[0] };
      });
      if (!planSamples.length) throw new BadRequestException('计划至少要保留 1 件样品，全部撤掉请改状态为已取消');
      // 同一管样品不能被两张还没采完的计划同时占着，否则两边现场都以为自己该采
      const busy = this.db.all<any>(
        `SELECT ps.sample_id AS sampleId, p.no FROM lims_sampling_plan_sample ps
           JOIN lims_sampling_plan p ON p.id = ps.plan_id
          WHERE ps.sample_id IN (${planSamples.map(() => '?').join(',')}) AND ps.plan_id <> ?
            AND p.status IN ('planned','executing','submitted')`,
        ...planSamples.map((s) => s.sampleId), id,
      );
      if (busy.length) throw new BadRequestException(`样品 ${codeOf.get(String(busy[0].sampleId))} 已排在 ${busy[0].no}，请先处理那张计划`);
      const before = this.db.all<any>('SELECT sample_id AS sampleId FROM lims_sampling_plan_sample WHERE plan_id = ?', id).map((r) => String(r.sampleId));
      const beforeSet = new Set(before);
      const afterSet = new Set(planSamples.map((s) => s.sampleId));
      sampleChange = {
        before: before.length,
        after: planSamples.length,
        added: planSamples.filter((s) => !beforeSet.has(s.sampleId)).map((s) => codeOf.get(s.sampleId) ?? s.sampleId),
        removed: before.filter((sid) => !afterSet.has(sid)).map((sid) => codeOf.get(sid) ?? sid),
      };
      this.db.transaction(() => {
        this.db.run('DELETE FROM lims_sampling_plan_sample WHERE plan_id = ?', id);
        for (const s of planSamples!) this.db.run('INSERT INTO lims_sampling_plan_sample (id, tenant_id, plan_id, sample_id, point_id, created_at) VALUES (?,?,?,?,?,?)', randomUUID(), TENANT, id, s.sampleId, s.pointId, now());
      });
    }
    if (pointChanged) {
      this.db.transaction(() => {
        this.db.run('DELETE FROM lims_sampling_plan_point WHERE plan_id = ?', id);
        for (const pid of pointIds) this.db.run('INSERT INTO lims_sampling_plan_point (id, tenant_id, plan_id, point_id) VALUES (?,?,?,?)', randomUUID(), TENANT, id, pid);
      });
    }
    this.audit('sampling', id, 'sampling.plan.update', {
      planDate, window: startTime && endTime ? `${startTime}-${endTime}` : null, conflicts: schedule.conflicts.length, override: force,
      points: pointChanged ? pointIds.length : undefined, samples: sampleChange ?? undefined,
    }, actor?.account ?? '-');
    return { id, conflicts: schedule.conflicts, warnings: schedule.warnings, samples: sampleChange, points: pointIds };
  }

  updateSamplingPlan(id: string, body: any, actor: { id?: string; account?: string; name?: string; role?: string; perms?: string[] }) {
    const plan = this.db.get<any>('SELECT * FROM lims_sampling_plan WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!plan) throw new NotFoundException('采样计划不存在');
    const next = String(body?.status ?? '').trim();
    const transitions: Record<string, string[]> = { planned: ['executing', 'cancelled'], executing: ['submitted'], submitted: ['checked'], checked: [] , cancelled: [] };
    if (!transitions[plan.status]?.includes(next)) throw new BadRequestException(`采样计划不能从「${plan.status}」流转到「${next}」`);
    const isAdmin = actor?.role === 'admin' || actor?.perms?.includes('*');
    if (next === 'executing' && !isAdmin && actor?.id !== plan.leader_id) throw new ForbiddenException('只有采样组长或管理员可以开始采样');
    if (next === 'checked' && !isAdmin && !actor?.perms?.includes('lims:sampling:check')) throw new ForbiddenException('没有采样审核权限');
    const confirm = body?.fieldConfirm && typeof body.fieldConfirm === 'object' ? body.fieldConfirm : null;
    if (next === 'submitted') {
      if (!confirm?.monitoringDate || !confirm?.confirmerName || !confirm?.samplerName) throw new BadRequestException('提交采样前必须填写监测日期、现场确认人和采样人员');
    }
    const t = now();
    this.db.run('UPDATE lims_sampling_plan SET status = ?, field_confirm = COALESCE(?, field_confirm), submitted_at = CASE WHEN ? = \'submitted\' THEN ? ELSE submitted_at END, updated_at = ? WHERE tenant_id = ? AND id = ?', next, confirm ? JSON.stringify(confirm) : null, next, t, t, TENANT, id);
    // 审核通过＝承认"这些样品确实是这趟采回来的"：把计划上的时间/点位/组长回写到样品，
    // 样品档案、报告和审计从此能答出"哪个点、几点、谁采的"。现场已经采过的（有 collected_at）不覆盖。
    const backfill = next === 'checked' ? this.backfillSampleCollection(id, plan, actor) : { filled: 0, skipped: 0 };
    this.audit('sampling', id, 'sampling.plan.status', { from: plan.status, to: next, fieldConfirm: Boolean(confirm), collectedBackfill: backfill }, actor?.account ?? '-');
    return { id, status: next, collection: backfill };
  }

  /** 审核通过时把计划上的采集事实回写到样品；只补空值，现场已采的以现场为准 */
  private backfillSampleCollection(planId: string, plan: any, actor: { id?: string; account?: string; name?: string }) {
    const rows = this.db.all<any>(
      `SELECT ps.sample_id AS sampleId, s.code, s.collected_at AS collectedAt,
              sp.id AS pointId, sp.code AS pointCode, sp.name AS pointName, sp.address, sp.longitude, sp.latitude
         FROM lims_sampling_plan_sample ps JOIN lims_sample s ON s.id = ps.sample_id
         LEFT JOIN lims_sampling_point sp ON sp.id = ps.point_id
        WHERE ps.plan_id = ? ORDER BY sp.code, s.code`, planId,
    );
    let confirm: any = null;
    try { confirm = plan.field_confirm ? JSON.parse(plan.field_confirm) : null; } catch { confirm = null; }
    const date = confirm?.monitoringDate || plan.plan_date;
    const at = `${date} ${plan.start_time || '09:00'}`;
    const by = confirm?.samplerName || actor?.name || plan.leader_name || '-';
    let filled = 0;
    let skipped = 0;
    let unpointed = 0;
    for (const r of rows) {
      if (!r.pointId) { unpointed += 1; continue; }
      if (r.collectedAt) { skipped += 1; continue; }
      this.db.run(
        `UPDATE lims_sample SET collected_at = ?, collected_by = ?, collected_lat = ?, collected_lng = ?, collected_addr = ?,
                field_note = COALESCE(field_note, ?) WHERE tenant_id = ? AND id = ? AND collected_at IS NULL`,
        at, by, r.latitude === null || r.latitude === undefined ? null : Number(r.latitude),
        r.longitude === null || r.longitude === undefined ? null : Number(r.longitude),
        r.address ?? null, `采样计划 ${plan.no} · ${r.pointCode} ${r.pointName}`, TENANT, r.sampleId,
      );
      filled += 1;
      this.audit('sample', r.sampleId, 'sample.collect', {
        source: 'sampling_plan', planNo: plan.no, point: `${r.pointCode} ${r.pointName}`, at, by,
      }, actor?.account ?? '-');
    }
    return { filled, skipped, unpointed };
  }

  updateSampleStatus(sampleId: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const sample = this.db.get<any>('SELECT * FROM lims_sample WHERE tenant_id = ? AND id = ?', TENANT, sampleId);
    if (!sample) throw new NotFoundException('样品不存在');
    const next = String(body?.status ?? '').trim();
    const transitions: Record<string, string[]> = {
      received: ['stored', 'cancelled'],
      stored: ['outbound', 'destroyed'],
      outbound: ['stored', 'completed'],
      completed: ['destroyed'],
      cancelled: [],
      destroyed: [],
    };
    if (!Object.prototype.hasOwnProperty.call(transitions, next) || !transitions[sample.status]?.includes(next)) {
      throw new BadRequestException(`样品状态不能从「${sample.status}」流转到「${next}」`);
    }
    if (next === 'destroyed') throw new BadRequestException('销毁必须走「销毁申请」并经审批人签名确认，不能直接改状态');
    if (next === 'outbound' || (next === 'stored' && sample.status === 'outbound')) {
      // 一键领用/归还也落单据：老入口兼容，但领用人、用途、应还时间必须有单可查
      return next === 'outbound'
        ? this.createSampleDoc('outbound', { sampleIds: [sampleId], purpose: String(body?.purpose ?? body?.reason ?? '').trim() || '快捷领用', holderId: actor?.id, holder: actor?.name, dueBackAt: String(body?.dueBackAt ?? '').trim() || defaultDueBack() }, actor)
        : this.createSampleDoc('return', { sampleIds: [sampleId], backTo: 'stored', cond: 'intact', note: String(body?.reason ?? '') }, actor);
    }
    const t = now();
    this.db.run('UPDATE lims_sample SET status = ? WHERE tenant_id = ? AND id = ?', next, TENANT, sampleId);

    // 入库时允许顺手补齐库位/容器/保存条件；只在传了字段时更新，保留旧的一键入库和移动端调用方式。
    const extra: Record<string, string> = {};
    if (next === 'stored') {
      for (const [bodyKey, col] of [
        ['location', 'location'], ['container', 'container'], ['amountText', 'amount_text'],
        ['preservation', 'preservation'], ['anomaly', 'anomaly'],
      ] as const) {
        const v = typeof body?.[bodyKey] === 'string' ? body[bodyKey].trim() : '';
        if (v) extra[col] = v.slice(0, 500);
      }
      if (Object.keys(extra).length) {
        extra.stored_at = t;
        extra.stored_by = actor?.name ?? '-';
        const cols = Object.keys(extra);
        this.db.run(
          `UPDATE lims_sample SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE tenant_id = ? AND id = ?`,
          ...cols.map((c) => extra[c]), TENANT, sampleId,
        );
      }
    }

    this.audit('sample', sampleId, 'sample.status', {
      from: sample.status, to: next, reason: String(body?.reason ?? '').trim(), ...extra,
    }, actor?.account ?? '-');
    return this.sampleCard(sampleId);
  }

  /** 样品资料/库位/异常信息编辑：不改变状态机，只维护随样品流转的业务字段 */
  updateSampleInfo(sampleId: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const sample = this.db.get<any>('SELECT * FROM lims_sample WHERE tenant_id = ? AND id = ?', TENANT, sampleId);
    if (!sample) throw new NotFoundException('样品不存在');

    const fields: Array<[string, string, number]> = [
      ['container', 'container', 100],
      ['amountText', 'amount_text', 100],
      ['preservation', 'preservation', 500],
      ['location', 'location', 200],
      ['anomaly', 'anomaly', 1000],
    ];
    const changes: Record<string, { from: string | null; to: string | null }> = {};
    const sets: string[] = [];
    const params: unknown[] = [];

    for (const [bodyKey, col, max] of fields) {
      if (!(bodyKey in (body ?? {}))) continue;
      const raw = body[bodyKey];
      if (raw !== null && raw !== undefined && typeof raw !== 'string') {
        throw new BadRequestException(`${bodyKey} 必须是字符串`);
      }
      const nextValue = String(raw ?? '').trim().slice(0, max) || null;
      const oldValue = sample[col] ?? null;
      if (nextValue !== oldValue) {
        sets.push(`${col} = ?`);
        params.push(nextValue);
        changes[bodyKey] = { from: oldValue, to: nextValue };
      }
    }

    if (changes.location || changes.amountText) this.checkRetention([sample]);
    if (sets.length) {
      this.db.run(
        `UPDATE lims_sample SET ${sets.join(', ')} WHERE tenant_id = ? AND id = ?`,
        ...params, TENANT, sampleId,
      );
      this.audit('sample', sampleId, 'sample.info_update', { changes }, actor?.account ?? '-');
    }
    return { ok: true, id: sampleId, changed: Object.keys(changes).length, sample: this.sampleCard(sampleId) };
  }

  // ===== 样品流转单据：领用出库 / 归还 / 销毁申请与审批 =====

  static readonly SAMPLE_DOC_KIND: Record<string, string> = { outbound: '领用出库', return: '样品归还', dispose: '销毁申请' };
  static readonly SAMPLE_DISPOSE_METHODS = ['焚烧', '填埋', '回收处理', '退回客户', '中和/稀释后排放', '其他'];

  private sampleDocRow(d: any) {
    let ids: string[] = []; let codes: string[] = [];
    try { ids = JSON.parse(d.sample_ids || '[]'); } catch { ids = []; }
    try { codes = JSON.parse(d.sample_codes || '[]'); } catch { codes = []; }
    return {
      id: d.id, no: d.no, kind: d.kind, kindLabel: LimsService.SAMPLE_DOC_KIND[d.kind] ?? d.kind, status: d.status,
      sampleIds: ids, sampleCodes: codes, purpose: d.purpose, holderId: d.holder_id, holder: d.holder, dueBackAt: d.due_back_at,
      backTo: d.back_to, cond: d.cond, method: d.method, reason: d.reason, note: d.note,
      applicant: { id: d.applicant_id, account: d.applicant_account, name: d.applicant_name },
      approver: d.approver_id ? { id: d.approver_id, account: d.approver_account, name: d.approver_name } : null,
      opinion: d.opinion, signId: d.sign_id, decidedAt: d.decided_at, createdAt: d.created_at,
      voidReason: d.void_reason ?? null, voidedAt: d.voided_at ?? null,
    };
  }

  private retentionInfo(raw:string|null,status:string) {
    if (!raw) return null;
    const r=JSON.parse(raw);
    const remaining = r.until ? Math.round((Date.parse(r.until)-Date.parse(day()))/86400000) : null;
    const phase = status==='destroyed' ? 'closed' : r.pending ? 'pending' : remaining===null ? 'rejected'
      : remaining<=0 ? 'due' : remaining<=7 ? 'soon' : 'active';
    return {...r,phase,remaining,locked:['pending','active','soon'].includes(phase)};
  }

  private checkRetention(rows:any[], allowDue=false) {
    for (const row of rows) {
      const info=this.retentionInfo(row.retention_json,row.status);
      if (info?.locked || (!allowDue && info?.phase==='due'))
        throw new BadRequestException(`样品 ${row.code} 正在留样或等待审批，不能办理此操作`);
    }
  }

  retainSample(id:string, body:any, actor:{id:string;account:string}) {
    const [s]=this.pickSamples([id],['stored','completed'],'hold');
    const r=JSON.parse(s.retention_json || '{}');
    const note=String(body?.note ?? '').trim();
    if (!note || note.length>500) throw new BadRequestException('请填写 1–500 字申请原因或审批意见');
    const at=now();
    if (body?.action==='request' || body?.action==='extend') {
      if (r.pending || !!r.until !== (body.action==='extend') || (body.version ?? null)!==(r.version ?? null))
        throw new ConflictException('留样状态已变化，请刷新样品档案');
      const days=body.days;
      if (!Number.isInteger(days) || days<1 || days>36500) throw new BadRequestException('留样天数须为 1–36500 的整数');
      const location=String(body.location ?? '').trim();
      const quantity=body.quantity;
      const unit=String(body.unit ?? '').trim();
      if (!r.until && (!location || location.length>200 || !Number.isFinite(quantity) || quantity<=0 || !unit || unit.length>15))
        throw new BadRequestException('请填写留样库位、正数数量和单位');
      r.pending={id:randomUUID(),action:body.action,days,note,at,applicant:actor.account,applicantId:actor.id,
        ...(r.until ? {} : {location,quantity,unit})};
    } else if (['approve','reject'].includes(body?.action)) {
      const a=r.pending;
      if (!a || a.id!==body.requestId) throw new ConflictException('申请已处理或已变更');
      if (!actor.id || a.applicantId===actor.id) throw new ForbiddenException('申请人不能审批本人申请');
      if (!this.admin.verifyPassword(actor.account,String(body.password ?? ''))) throw new BadRequestException('审批密码不正确');
      if (body.action==='approve') {
        const start=r.until && r.until>day() ? r.until : day();
        r.until=new Date(Date.parse(start)+a.days*86400000).toISOString().slice(0,10);
        if (a.action==='request') {
          r.location=a.location;
          r.quantity=a.quantity;
          r.unit=a.unit;
          r.startedAt=at;
        }
      }
      r.decision={action:body.action,note,account:actor.account,at,request:a};
      r.pending=null;
    } else throw new BadRequestException('未知留样操作');
    r.version=randomUUID();
    this.db.transaction(()=>{
      this.db.run('UPDATE lims_sample SET retention_json=? WHERE tenant_id=? AND id=?',JSON.stringify(r),TENANT,id);
      if (body.action==='approve' && r.decision.request.action==='request')
        this.db.run('UPDATE lims_sample SET location=?,amount_text=? WHERE tenant_id=? AND id=?',r.location,r.quantity+' '+r.unit,TENANT,id);
      this.audit('sample',id,'retention.'+body.action,{request:r.pending || r.decision.request,note,until:r.until},actor.account);
    });
    return this.retentionInfo(JSON.stringify(r),s.status);
  }

  private pickSamples(ids: unknown, allowedStatus: string[], purpose:'move'|'hold'|'dispose'='move') {
    const list = Array.isArray(ids) ? [...new Set(ids.map(String).filter(Boolean))] : [];
    if (!list.length) throw new BadRequestException('请选择至少一个样品');
    if (list.length > 50) throw new BadRequestException('一张单据最多 50 个样品');
    const rows = list.map((id) => this.db.get<any>('SELECT * FROM lims_sample WHERE tenant_id = ? AND id = ?', TENANT, id));
    const missing = list.filter((_, i) => !rows[i]);
    if (missing.length) throw new BadRequestException(`样品不存在：${missing.join('、')}`);
    const bad = rows.filter((r) => !allowedStatus.includes(r.status));
    if (bad.length) throw new BadRequestException(`样品 ${bad.map((r) => r.code).join('、')} 当前为「${bad[0].status}」，不能办理本单据`);
    if (purpose!=='hold') this.checkRetention(rows,purpose==='dispose');
    const pending = rows.filter((r) => r.dispose_doc_id);
    if (pending.length) throw new BadRequestException(`样品 ${pending.map((r) => r.code).join('、')} 已有待审批的销毁申请`);
    return rows;
  }

  /** 领用出库 / 归还 / 销毁申请。出库与归还即时生效（样品管理员操作），销毁进入待审批 */
  createSampleDoc(kind: 'outbound' | 'return' | 'dispose', body: any, actor: { id?: string; account?: string; name?: string }) {
    const t = now();
    const note = String(body?.note ?? '').trim().slice(0, 1000) || null;
    const id = `sd-${randomUUID().slice(0, 8)}`;
    const no = this.nextNumberFor('sample_doc', 'SB');
    const applicant = [actor?.id ?? '-', actor?.account ?? '-', actor?.name ?? '-'];

    if (kind === 'outbound') {
      const rows = this.pickSamples(body?.sampleIds, ['stored']);
      const purpose = String(body?.purpose ?? '').trim();
      if (!purpose) throw new BadRequestException('请填写领用用途');
      const holderId = String(body?.holderId ?? actor?.id ?? '');
      const holderName = String(body?.holder ?? '').trim() || actor?.name || '';
      if (!holderId && !holderName) throw new BadRequestException('请选择领用人');
      const due = String(body?.dueBackAt ?? '').trim();
      if (!due) throw new BadRequestException('请填写应归还时间');
      this.db.transaction(() => {
        this.db.run(
          `INSERT INTO lims_sample_doc (id, tenant_id, no, kind, status, sample_ids, sample_codes, purpose, holder_id, holder, due_back_at, note, applicant_id, applicant_account, applicant_name, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          id, TENANT, no, kind, 'approved', JSON.stringify(rows.map((r) => r.id)), JSON.stringify(rows.map((r) => r.code)),
          purpose.slice(0, 500), holderId || null, holderName.slice(0, 100) || null, due, note, ...applicant, t,
        );
        for (const r of rows) {
          this.db.run("UPDATE lims_sample SET status = 'outbound', holder_id = ?, holder = ?, out_at = ?, due_back_at = ?, returned_at = NULL WHERE id = ?", holderId || null, holderName || null, t, due, r.id);
          this.audit('sample', r.id, 'sample.outbound', { docNo: no, holder: holderName, purpose, dueBackAt: due }, actor?.account ?? '-');
        }
      });
      return this.sampleDocDetail(id);
    }

    if (kind === 'return') {
      const rows = this.pickSamples(body?.sampleIds, ['outbound']);
      const backTo = body?.backTo === 'completed' ? 'completed' : 'stored';
      const cond = body?.cond === 'damaged' ? 'damaged' : 'intact';
      const location = String(body?.location ?? '').trim();
      this.db.transaction(() => {
        this.db.run(
          `INSERT INTO lims_sample_doc (id, tenant_id, no, kind, status, sample_ids, sample_codes, back_to, cond, note, applicant_id, applicant_account, applicant_name, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          id, TENANT, no, kind, 'approved', JSON.stringify(rows.map((r) => r.id)), JSON.stringify(rows.map((r) => r.code)),
          backTo, cond, note, ...applicant, t,
        );
        for (const r of rows) {
          // 逾期归还要留痕：应还时间早于现在就是逾期，审计里写清楚几天
          const lateDays = r.due_back_at ? Math.floor((Date.parse(t) - Date.parse(r.due_back_at)) / 86400000) : 0;
          const sets = ['status = ?', 'returned_at = ?', 'holder_id = NULL', 'holder = NULL'];
          const params: unknown[] = [backTo, t];
          if (backTo === 'stored' && location) { sets.push('location = ?'); params.push(location.slice(0, 200)); }
          if (cond === 'damaged') { sets.push("anomaly = TRIM(COALESCE(anomaly, '') || '；归还时样品异常', '；')"); }
          params.push(r.id);
          this.db.run(`UPDATE lims_sample SET ${sets.join(', ')} WHERE id = ?`, ...params);
          this.audit('sample', r.id, 'sample.return', { docNo: no, backTo, cond, location: location || undefined, lateDays: lateDays > 0 ? lateDays : 0, holder: r.holder }, actor?.account ?? '-');
        }
      });
      return this.sampleDocDetail(id);
    }

    // 销毁申请：样品留在原状态，但打上 dispose_doc_id 锁，审批通过才改 destroyed
    const rows = this.pickSamples(body?.sampleIds, ['sampled', 'received', 'stored', 'completed'],'dispose');
    const method = String(body?.method ?? '').trim();
    if (!method) throw new BadRequestException('请选择销毁方式');
    const reason = String(body?.reason ?? '').trim();
    if (!reason) throw new BadRequestException('请填写销毁原因');
    // 委托约定“余样退回客户”的，销毁方式只能是退回客户，否则需要备注说明
    const mustReturn = rows.filter((r) => this.db.get<any>('SELECT residual_sample FROM lims_entrust WHERE id = ?', r.entrust_id)?.residual_sample === 'return');
    if (mustReturn.length && method !== '退回客户' && !note) {
      throw new BadRequestException(`委托约定余样退回客户（${mustReturn.map((r) => r.code).join('、')}），销毁方式应为“退回客户”，否则请在备注说明`);
    }
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO lims_sample_doc (id, tenant_id, no, kind, status, sample_ids, sample_codes, method, reason, note, applicant_id, applicant_account, applicant_name, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, TENANT, no, kind, 'pending', JSON.stringify(rows.map((r) => r.id)), JSON.stringify(rows.map((r) => r.code)),
        method.slice(0, 50), reason.slice(0, 1000), note, ...applicant, t,
      );
      for (const r of rows) {
        this.db.run('UPDATE lims_sample SET dispose_doc_id = ? WHERE id = ?', id, r.id);
        this.audit('sample', r.id, 'sample.dispose.apply', { docNo: no, method, reason }, actor?.account ?? '-');
      }
    });
    this.audit('sample_doc', id, 'sample_doc.dispose.apply', { no, method, reason, count: rows.length }, actor?.account ?? '-');
    return this.sampleDocDetail(id);
  }

  /** 销毁审批：申请人≠审批人（四眼）+ 登录密码签名；通过后样品置 destroyed，驳回解锁样品 */
  decideSampleDoc(id: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const d = this.db.get<any>('SELECT * FROM lims_sample_doc WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!d) throw new NotFoundException('单据不存在');
    if (d.kind !== 'dispose') throw new BadRequestException('只有销毁申请需要审批；领用与归还单据即时生效');
    if (d.status !== 'pending') throw new BadRequestException(`单据当前为「${d.status}」，不能重复审批`);
    const approve = body?.verdict === 'approve';
    const reject = body?.verdict === 'reject';
    if (!approve && !reject) throw new BadRequestException('verdict 必须是 approve / reject');
    if (actor?.id && d.applicant_id === actor.id) throw new ForbiddenException('申请人和审批人不能是同一人（四眼原则）');
    const opinion = String(body?.opinion ?? '').trim();
    if (reject && !opinion) throw new BadRequestException('驳回必须填写意见');
    const password = String(body?.password ?? '');
    if (!password) throw new BadRequestException('审批签名需要重新输入登录密码');
    if (!actor?.account) throw new BadRequestException('会话信息不完整，请重新登录');
    if (!this.admin.verifyPassword(actor.account, password)) throw new BadRequestException('密码不正确，签名未生成');

    const t = now();
    const payloadHash = sha1(JSON.stringify({ docId: id, no: d.no, method: d.method, reason: d.reason, samples: d.sample_ids, verdict: approve ? 'approve' : 'reject' }));
    const lastSign = this.db.get<any>("SELECT hash FROM lims_sign WHERE target_type = 'sample_doc' AND target_id = ? ORDER BY signed_at DESC, rowid DESC LIMIT 1", id);
    const hash = sha1([lastSign?.hash ?? '', payloadHash, actor.id, t].join('|'));
    const sigId = `sig-${randomUUID().slice(0, 8)}`;
    let ids: string[] = [];
    try { ids = JSON.parse(d.sample_ids || '[]'); } catch { ids = []; }
    if (approve) this.checkRetention(ids.map(sid=>this.db.get<any>('SELECT * FROM lims_sample WHERE tenant_id=? AND id=?',TENANT,sid)).filter(Boolean),true);
    this.db.transaction(() => {
      this.db.run(
        'INSERT INTO lims_sign (id, tenant_id, target_type, target_id, step, signer_id, signer_account, signer_name, reason, payload_hash, prev_hash, hash, signed_at, signer_image) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        sigId, TENANT, 'sample_doc', id, 'dispose_review', actor.id ?? '-', actor.account ?? '-', actor.name ?? '-',
        opinion || null, payloadHash, lastSign?.hash ?? '', hash, t, this.signatureImage(actor.account),
      );
      this.db.run(
        `UPDATE lims_sample_doc SET status = ?, approver_id = ?, approver_account = ?, approver_name = ?, opinion = ?, sign_id = ?, decided_at = ? WHERE id = ?`,
        approve ? 'approved' : 'rejected', actor.id ?? '-', actor.account ?? '-', actor.name ?? '-', opinion || null, sigId, t, id,
      );
      for (const sid of ids) {
        if (approve) {
          this.db.run("UPDATE lims_sample SET status = 'destroyed', disposed_at = ?, dispose_method = ?, dispose_doc_id = NULL WHERE id = ? AND status <> 'destroyed'", t, d.method, sid);
          this.audit("sample", sid, "sample.dispose.approve", { docNo: d.no, method: d.method, reason: d.reason }, actor.account ?? "-");
        } else {
          this.db.run('UPDATE lims_sample SET dispose_doc_id = NULL WHERE id = ?', sid);
          this.audit("sample", sid, "sample.dispose.reject", { docNo: d.no, opinion }, actor.account ?? "-");
        }
      }
    });
    this.audit('sample_doc', id, `sample_doc.dispose.${approve ? 'approve' : 'reject'}`, { no: d.no, payloadHash, opinion }, actor.account);
    return { id, no: d.no, verdict: approve ? 'approve' : 'reject', status: approve ? 'approved' : 'rejected', hash };
  }

  /** 撤回待审批的销毁申请：申请人本人或具备审批权的人 */
  withdrawSampleDoc(id: string, actor: { id?: string; account?: string; name?: string }) {
    const d = this.db.get<any>('SELECT * FROM lims_sample_doc WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!d) throw new NotFoundException('单据不存在');
    if (d.status !== 'pending') throw new BadRequestException('只有待审批的销毁申请可以撤回');
    if (actor?.id && d.applicant_id !== actor.id && !this.hasPerm(actor, 'lims:sample:dispose:decide')) throw new ForbiddenException('只有申请人本人可以撤回');
    let ids: string[] = [];
    try { ids = JSON.parse(d.sample_ids || '[]'); } catch { ids = []; }
    const t = now();
    this.db.transaction(() => {
      this.db.run("UPDATE lims_sample_doc SET status = 'void', void_reason = '申请人撤回', voided_at = ? WHERE id = ?", t, id);
      for (const sid of ids) {
        this.db.run('UPDATE lims_sample SET dispose_doc_id = NULL WHERE id = ?', sid);
        this.audit('sample',sid,'sample.dispose.withdraw',{docNo:d.no},actor.account ?? '-');
      }
    });
    this.audit('sample_doc', id, 'sample_doc.withdraw', { no: d.no }, actor?.account ?? '-');
    return { id, status: 'void' };
  }

  /** 作废已生效的领用/归还单据：样品状态回滚到单据前（需密码） */
  voidSampleDoc(id: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const d = this.db.get<any>('SELECT * FROM lims_sample_doc WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!d) throw new NotFoundException('单据不存在');
    if (d.status !== 'approved' || d.kind === 'dispose') throw new BadRequestException('只有已生效的领用/归还单据可以作废');
    const reason = String(body?.reason ?? '').trim();
    if (!reason) throw new BadRequestException('作废必须填写原因');
    const password = String(body?.password ?? '');
    if (!password) throw new BadRequestException('作废需要重新输入登录密码');
    if (!actor?.account || !this.admin.verifyPassword(actor.account, password)) throw new BadRequestException('密码不正确，单据未作废');
    let ids: string[] = [];
    try { ids = JSON.parse(d.sample_ids || '[]'); } catch { ids = []; }
    const t = now();
    this.checkRetention(ids.map(sid=>this.db.get<any>('SELECT * FROM lims_sample WHERE tenant_id=? AND id=?',TENANT,sid)).filter(Boolean));
    this.db.transaction(() => {
      this.db.run("UPDATE lims_sample_doc SET status = 'void', void_reason = ?, voided_at = ? WHERE id = ?", reason.slice(0, 500), t, id);
      for (const sid of ids) {
        const s = this.db.get<any>('SELECT status FROM lims_sample WHERE id = ?', sid);
        if (!s) continue;
        if (d.kind === 'outbound' && s.status === 'outbound') {
          this.db.run("UPDATE lims_sample SET status = 'stored', holder = NULL, holder_id = NULL, out_at = NULL, due_back_at = NULL WHERE id = ?", sid);
        } else if (d.kind === 'return' && s.status === d.back_to) {
          this.db.run("UPDATE lims_sample SET status = 'outbound', returned_at = NULL WHERE id = ?", sid);
        }
        this.audit("sample", sid, "sample_doc.void", { docNo: d.no, kind: d.kind, reason }, actor.account ?? "-");
      }
    });
    this.audit("sample_doc", id, "sample_doc.void", { no: d.no, reason }, actor.account ?? "-");
    return { id, status: 'void' };
  }

  private hasPerm(actor: { account?: string } | undefined, perm: string): boolean {
    if (!actor?.account) return false;
    const u = this.db.get<any>("SELECT role_ids FROM admin_user WHERE status = 'enabled' AND account = ?", actor.account);
    if (!u) return false;
    const ids = parseIds(u.role_ids);
    if (!ids.length) return false;
    const rows = this.db.all<any>(`SELECT perms FROM admin_role WHERE status = 'enabled' AND id IN (${ids.map(() => '?').join(',')})`, ...ids);
    return rows.some((r) => { try { return JSON.parse(r.perms || '[]').includes(perm); } catch { return false; } });
  }

  listSampleDocs(q: Record<string, string | undefined>) {
    const where: string[] = ['tenant_id = ?']; const params: unknown[] = [TENANT];
    if (q.kind) { where.push('kind = ?'); params.push(q.kind); }
    if (q.status) { where.push('status = ?'); params.push(q.status); }
    if (q.q) { where.push('(no LIKE ? OR sample_codes LIKE ? OR holder LIKE ? OR reason LIKE ?)'); const k = `%${q.q}%`; params.push(k, k, k, k); }
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const rows = this.db.all<any>(`SELECT * FROM lims_sample_doc WHERE ${where.join(' AND ')} ORDER BY created_at DESC, rowid DESC LIMIT ?`, ...params, limit);
    const pending = Number(this.db.get<any>("SELECT COUNT(*) AS c FROM lims_sample_doc WHERE tenant_id = ? AND kind = 'dispose' AND status = 'pending'", TENANT)?.c ?? 0);
    const overdue = Number(this.db.get<any>("SELECT COUNT(*) AS c FROM lims_sample WHERE tenant_id = ? AND status = 'outbound' AND due_back_at IS NOT NULL AND due_back_at < ?", TENANT, now())?.c ?? 0);
    return { items: rows.map((d) => this.sampleDocRow(d)), pending, overdue };
  }

  sampleDocDetail(id: string) {
    const d = this.db.get<any>('SELECT * FROM lims_sample_doc WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!d) throw new NotFoundException('单据不存在');
    let ids: string[] = [];
    try { ids = JSON.parse(d.sample_ids || '[]'); } catch { ids = []; }
    const samples = ids.map((sid) => {
      const s = this.db.get<any>('SELECT id, code, name, status, holder, location, due_back_at, returned_at, disposed_at, entrust_id FROM lims_sample WHERE id = ?', sid);
      if (!s) return null;
      const e = this.db.get<any>('SELECT no, client FROM lims_entrust WHERE id = ?', s.entrust_id);
      return { id: s.id, code: s.code, name: s.name, status: s.status, holder: s.holder, location: s.location, dueBackAt: s.due_back_at, returnedAt: s.returned_at, disposedAt: s.disposed_at, entrustNo: e?.no ?? '', client: e?.client ?? '' };
    }).filter(Boolean);
    const sign = d.sign_id ? this.db.get<any>('SELECT hash, prev_hash, payload_hash, signed_at, signer_name FROM lims_sign WHERE id = ?', d.sign_id) : null;
    const timeline = this.db.all<any>(
      "SELECT action, detail, actor, created_at AS createdAt FROM lims_audit WHERE tenant_id = ? AND entity = 'sample_doc' AND entity_id = ? ORDER BY created_at ASC, rowid ASC", TENANT, id,
    ).map((r) => { let detail = {}; try { detail = JSON.parse(r.detail || '{}'); } catch { /* ignore */ } return { action: r.action, actor: r.actor, createdAt: r.createdAt, detail }; });
    return { ...this.sampleDocRow(d), samples, sign: sign ? { ...sign } : null, timeline };
  }

  /** 样品管理员看板：领用超期未还 + 待审批销毁 */
  sampleDocBoard() {
    const t = now();
    const overdue = this.db.all<any>(
      `SELECT s.id, s.code, s.name, s.holder, s.due_back_at, s.out_at, e.no AS entrustNo, e.client
         FROM lims_sample s JOIN lims_entrust e ON e.id = s.entrust_id
        WHERE s.tenant_id = ? AND s.status = 'outbound' AND s.due_back_at IS NOT NULL AND s.due_back_at < ?
        ORDER BY s.due_back_at LIMIT 50`, TENANT, t,
    ).map((r) => ({ ...r, lateDays: Math.max(0, Math.floor((Date.parse(t) - Date.parse(r.due_back_at)) / 86400000)) }));
    const pendingDispose = this.db.all<any>(
      `SELECT id, no, sample_codes, method, reason, applicant_name, created_at FROM lims_sample_doc WHERE tenant_id = ? AND kind = 'dispose' AND status = 'pending' ORDER BY created_at LIMIT 50`, TENANT,
    ).map((d) => this.sampleDocRow(d));
    return { asOf: t, overdue, pendingDispose };
  }

  sampleDetail(sampleId: string) {
    const sample = this.sampleCard(sampleId);
    const events = this.db.all<any>(
      `SELECT action, detail, actor, created_at AS createdAt
         FROM lims_audit
        WHERE tenant_id = ? AND entity = 'sample' AND entity_id = ?
        ORDER BY created_at DESC, rowid DESC`,
      TENANT, sampleId,
    ).map((row) => {
      let detail: unknown = {};
      try { detail = JSON.parse(row.detail || '{}'); } catch { detail = { raw: row.detail }; }
      return { action: row.action, actor: row.actor, createdAt: row.createdAt, detail };
    });
    // 采样来源：这个样品是哪张计划、哪个点采的；没有就明确 null，而不是给个空卡片
    const collection = this.db.get<any>(
      `SELECT p.id AS planId, p.no AS planNo, p.plan_date AS planDate, p.start_time AS startTime, p.status AS planStatus,
              ps.point_id AS pointId, sp.code AS pointCode, sp.name AS pointName, sp.address AS pointAddress
         FROM lims_sampling_plan_sample ps JOIN lims_sampling_plan p ON p.id = ps.plan_id
         LEFT JOIN lims_sampling_point sp ON sp.id = ps.point_id
        WHERE ps.sample_id = ? ORDER BY p.plan_date DESC, p.created_at DESC LIMIT 1`, sampleId,
    );
    return { sample, collection: collection ?? null, events };
  }

  listEntrusts(q: { status?: string; keyword?: string; limit?: string }) {
    const where = ['e.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.status) { where.push('e.status = ?'); params.push(q.status); }
    if (q.keyword) { where.push('(e.no LIKE ? OR e.client LIKE ? OR e.contract_no LIKE ?)'); const k = `%${q.keyword}%`; params.push(k, k, k); }
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
    const rows = this.db.all<any>(
      `SELECT e.*,
              (SELECT COUNT(*) FROM lims_sample s WHERE s.entrust_id = e.id) AS sampleCount,
              (SELECT COUNT(*) FROM lims_task t WHERE t.entrust_id = e.id) AS taskCount,
              (SELECT COUNT(*) FROM lims_task t WHERE t.entrust_id = e.id AND t.status = 'approved') AS approvedCount,
              (SELECT COUNT(*) FROM lims_task t WHERE t.entrust_id = e.id AND t.judge = 'fail') AS failCount,
              (SELECT r.no FROM lims_report r WHERE r.entrust_id = e.id AND r.status <> 'void'
                ORDER BY r.created_at DESC LIMIT 1) AS reportNo,
              (SELECT r.status FROM lims_report r WHERE r.entrust_id = e.id AND r.status <> 'void'
                ORDER BY r.created_at DESC LIMIT 1) AS reportStatus
         FROM lims_entrust e
        WHERE ${where.join(' AND ')}
        ORDER BY e.created_at DESC LIMIT ${limit}`, ...params,
    );
    return {
      rows: rows.map((r) => ({
        id: r.id, no: r.no, client: r.client, contractNo: r.contract_no, bizType: r.biz_type,
        status: r.status, dueAt: r.due_at, note: r.note, createdAt: r.created_at,
        sampleCount: r.sampleCount, taskCount: r.taskCount, approvedCount: r.approvedCount, failCount: r.failCount,
        signStatus: r.sign_status ?? 'none', signedAt: r.signed_at ?? null,
        reviewStatus: r.review_status ?? 'approved', changeStatus: r.change_status ?? 'none',
        // 已经有报告的单子不能再选：不然点进去才被 400 拦下来
        reportNo: r.reportNo ?? null, reportStatus: r.reportStatus ?? null,
      })),
    };
  }

  entrustDetail(id: string) {
    const e = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!e) throw new NotFoundException('任务单不存在');
    const samples = this.db.all<any>(
      `SELECT s.*, c.name AS categoryName, e.preservation AS entrustPreservation
         FROM lims_sample s
         JOIN lims_entrust e ON e.id = s.entrust_id
         LEFT JOIN lims_category c ON c.id = s.category_id
        WHERE s.entrust_id = ? ORDER BY s.code`, id,
    );
    const tasks = this.db.all<any>(
      `SELECT t.*, i.code AS itemCode, i.name AS itemName, i.unit AS itemUnit, i.limit_op AS limitOp, i.limit_value AS limitValue
         FROM lims_task t JOIN lims_item i ON i.id = t.item_id
        WHERE t.entrust_id = ? ORDER BY t.created_at, i.sort`, id,
    );
    return {
      entrust: this.mapEntrustRow(e),
      samples: samples.map((s) => ({
        id: s.id, code: s.code, name: s.name, kind: s.kind, categoryName: s.categoryName, status: s.status,
        receivedAt: s.received_at ?? null, receivedBy: s.received_by ?? null, cond: s.cond ?? null,
        container: s.container ?? null, amountText: s.amount_text ?? null, location: s.location ?? null,
        anomaly: s.anomaly ?? null, preservation: s.preservation ?? s.entrustPreservation ?? null,
        fieldNote: s.field_note ?? null, receiveNote:s.receive_note ?? null,
        // 手机端现场采样留痕：后台详情与手机端看到的是同一组字段
        collectedAt: s.collected_at ?? null, collectedBy: s.collected_by ?? null,
        collectedLat: s.collected_lat ?? null, collectedLng: s.collected_lng ?? null,
        collectedAddr: s.collected_addr ?? null,
      })),
      tasks: tasks.map((t) => ({
        id: t.id, sampleId: t.sample_id, itemCode: t.itemCode, itemName: t.itemName,
        unit: t.itemUnit, limitOp: t.limitOp, limitValue: t.limitValue,
        result: t.result, judge: t.judge, status: t.status, analyst: t.analyst,
      })),
    };
  }

  private mapEntrustRow(e: any) {
    return {
      id: e.id, no: e.no, client: e.client, contractNo: e.contract_no, bizType: e.biz_type,
      status: e.status, dueAt: e.due_at, note: e.note, createdAt: e.created_at, createdBy: e.created_by ?? null,
      contact: e.contact ?? '', phone: e.phone ?? '', email: e.email ?? '', address: e.address ?? '',
      salesperson: e.salesperson ?? '', reportDelivery: e.report_delivery ?? 'pickup',
      reportCopies: Number(e.report_copies ?? 1), invoiceTitle: e.invoice_title ?? '', taxNo: e.tax_no ?? '',
      amount: Number(e.amount ?? 0), paidStatus: e.paid_status ?? 'unpaid', invoiceStatus: e.invoice_status ?? 'none',
      subcontract: e.subcontract ?? 'none', subcontractOrg: e.subcontract_org ?? '',
      residualSample: e.residual_sample ?? 'destroy', preservation: e.preservation ?? '', agreement: e.agreement ?? '',
      signStatus: e.sign_status ?? 'none', signSentAt: e.sign_sent_at ?? null, signedAt: e.signed_at ?? null,
      signVoidReason: e.sign_void_reason ?? null,
      reviewStatus: e.review_status ?? 'approved', reviewSubmittedAt: e.review_submitted_at ?? null,
      reviewApprovedAt: e.review_approved_at ?? null, reviewRejectReason: e.review_reject_reason ?? null,
      changeStatus: e.change_status ?? 'none',
    };
  }

  /** 委托商务信息局部更新：只开放白名单字段，状态流转仍走原有业务接口，避免 PATCH 绕过流程 */
  updateEntrust(id: string, body: any, actor: { account?: string; name?: string }) {
    const existing = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!existing) throw new NotFoundException('任务单不存在');
    // 合同签完就锁定：改金额、改条款等于改已签的合同，必须走"作废签署 → 改 → 重新发起"，
    // 否则客户手里的 PDF 和库里的数据对不上，举证时说不清。
    const signState = existing.sign_status ?? 'none';
    if (['pending_client', 'pending_lab', 'signed'].includes(signState)) {
      const label = signState === 'signed' ? '已签署' : '签署流程中';
      throw new BadRequestException(`该委托单${label}，商务信息已锁定；如确需修改，请先作废签署再改并重新发起`);
    }
    // 评审通过后商务/联系字段同样锁定：改这些等于改已评审的委托，必须走"变更申请 → 审批"。
    // 历史单 review_status 默认 approved，所以老单子也走变更流程，保持口径一致。
    if ((existing.review_status ?? 'approved') === 'approved') {
      const locked = Object.keys(body ?? {}).filter((k) => k in ENTRUST_CHANGE_COLS);
      if (locked.length) {
        throw new BadRequestException(
          `该委托已通过评审，${locked.map((k) => ENTRUST_FIELD_LABEL[k] ?? k).join('、')} 已锁定；请在"评审与变更"页签发起变更申请`,
        );
      }
    }

    const textFields: Array<[string, string]> = [
      ['contact', 'contact'], ['phone', 'phone'], ['email', 'email'], ['address', 'address'],
      ['salesperson', 'salesperson'], ['invoiceTitle', 'invoice_title'], ['taxNo', 'tax_no'],
      ['subcontractOrg', 'subcontract_org'], ['preservation', 'preservation'], ['agreement', 'agreement'], ['note', 'note'],
    ];
    const enumFields: Record<string, { col: string; values: string[] }> = {
      reportDelivery: { col: 'report_delivery', values: ['pickup', 'email', 'mail'] },
      paidStatus: { col: 'paid_status', values: ['unpaid', 'partial', 'paid'] },
      invoiceStatus: { col: 'invoice_status', values: ['none', 'issued'] },
      subcontract: { col: 'subcontract', values: ['none', 'partial', 'full'] },
      residualSample: { col: 'residual_sample', values: ['return', 'destroy', 'storage'] },
    };
    const sets: string[] = [];
    const params: unknown[] = [];
    const changes: Record<string, { from: unknown; to: unknown }> = {};

    for (const [camel, col] of textFields) {
      if (body?.[camel] === undefined) continue;
      const value = String(body[camel] ?? '').trim() || null;
      if ((existing[col] ?? null) !== value) {
        sets.push(`${col} = ?`); params.push(value);
        changes[camel] = { from: existing[col] ?? null, to: value };
      }
    }
    for (const [camel, conf] of Object.entries(enumFields)) {
      if (body?.[camel] === undefined) continue;
      const value = String(body[camel]);
      if (!conf.values.includes(value)) throw new BadRequestException(`${camel} 取值不合法`);
      if (existing[conf.col] !== value) {
        sets.push(`${conf.col} = ?`); params.push(value);
        changes[camel] = { from: existing[conf.col], to: value };
      }
    }
    if (body?.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0) throw new BadRequestException('合同金额必须是非负数字');
      if (Number(existing.amount ?? 0) !== amount) {
        sets.push('amount = ?'); params.push(amount);
        changes.amount = { from: Number(existing.amount ?? 0), to: amount };
      }
    }
    if (body?.reportCopies !== undefined) {
      const copies = Math.floor(Number(body.reportCopies));
      if (!Number.isInteger(copies) || copies < 1 || copies > 99) throw new BadRequestException('报告份数需为 1–99 的整数');
      if (Number(existing.report_copies ?? 1) !== copies) {
        sets.push('report_copies = ?'); params.push(copies);
        changes.reportCopies = { from: Number(existing.report_copies ?? 1), to: copies };
      }
    }
    if (body?.dueAt !== undefined) {
      const dueAt = String(body.dueAt ?? '').trim() || null;
      if (dueAt && Number.isNaN(Date.parse(dueAt))) throw new BadRequestException('交期格式不正确');
      if ((existing.due_at ?? null) !== dueAt) {
        sets.push('due_at = ?'); params.push(dueAt);
        changes.dueAt = { from: existing.due_at ?? null, to: dueAt };
      }
    }

    if (!sets.length) return { ok: true, id, changed: 0 };
    sets.push('updated_at = ?'); params.push(now());
    params.push(TENANT, id);
    this.db.run(`UPDATE lims_entrust SET ${sets.join(', ')} WHERE tenant_id = ? AND id = ?`, ...params);
    this.audit('entrust', id, 'entrust.biz_update', { no: existing.no, changes }, actor?.account ?? '-');
    return { ok: true, id, changed: Object.keys(changes).length };
  }

  // ── 委托合同电子签署 ────────────────────────────────────────
  //
  // 纸面盖章的痛点不是"没有章"，而是"谁在什么时候同意了什么条款"没法举证。
  // 这里的做法：签署前把合同关键要素（金额、样品、项目、条款）做成一棵规范化的树并取 sha256，
  // 双方签的每一步都带上这棵树的摘要，签完把摘要钉在委托单上。
  // 事后只要重算一遍现有数据，摘要不一致就说明"签完之后数据被改过"——这比"我们内部有权限控制"有说服力。

  /** 合同快照：只纳入会影响双方权责的要素，备注之类的内部字段不进，避免内部改备注就"合同被篡改" */
  private entrustSnapshot(id: string): { payload: Record<string, unknown>; hash: string } {
    const e = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!e) throw new NotFoundException('委托单不存在');
    const samples = this.db.all<any>(
      `SELECT s.code, s.name, s.kind, c.name AS categoryName, s.status
         FROM lims_sample s LEFT JOIN lims_category c ON c.id = s.category_id
        WHERE s.tenant_id = ? AND s.entrust_id = ? ORDER BY s.code`, TENANT, id,
    ).map((x) => ({ code: x.code, name: x.name ?? null, kind: x.kind ?? null, category: x.categoryName ?? null }));
    const items = this.db.all<any>(
      `SELECT DISTINCT i.id AS id, i.name AS name, i.unit AS unit
         FROM lims_task t JOIN lims_item i ON i.id = t.item_id AND i.tenant_id = t.tenant_id
        WHERE t.tenant_id = ? AND t.entrust_id = ? ORDER BY i.name`, TENANT, id,
    ).map((x) => ({ id: x.id, name: x.name, unit: x.unit ?? null }));
    const payload = {
      contractNo: e.contract_no ?? null,
      entrustNo: e.no,
      client: e.client,
      bizType: e.biz_type ?? null,
      amount: Number(e.amount ?? 0),
      paidStatus: e.paid_status ?? null,
      invoiceStatus: e.invoice_status ?? null,
      invoiceTitle: e.invoice_title ?? null,
      taxNo: e.tax_no ?? null,
      contact: e.contact ?? null,
      phone: e.phone ?? null,
      email: e.email ?? null,
      address: e.address ?? null,
      salesperson: e.salesperson ?? null,
      reportDelivery: e.report_delivery ?? null,
      reportCopies: Number(e.report_copies ?? 1),
      subcontract: e.subcontract ?? null,
      subcontractOrg: e.subcontract_org ?? null,
      residualSample: e.residual_sample ?? null,
      preservation: e.preservation ?? null,
      agreement: e.agreement ?? null,
      dueAt: e.due_at ?? null,
      samples,
      items,
    };
    return { payload, hash: sha256(Buffer.from(JSON.stringify(payload), 'utf-8')) };
  }

  private signUrlFor(token: string): string {
    return `${PUBLIC_BASE}/#/lims/sign/${token}`;
  }

  private newSignToken(): string {
    return `${randomUUID().replace(/-/g, '')}${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }

  // ───────────────────────── 委托评审 / 变更申请 ─────────────────────────
  // 评审线：pending →(提交) reviewing →(通过) approved / (驳回) pending。
  // 评审通过后关键字段锁定，要改必须走"变更申请 → 审批生效"，并留 before/after 快照。
  // 与合同签署线（none→pending_client→pending_lab→signed）正交：签了合同不等于内部放行。

  private requireEntrust(id: string) {
    const e = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!e) throw new NotFoundException('任务单不存在');
    return e;
  }

  /** 评审与变更时间线：按时间正序，附每条记录的签名哈希 */
  entrustReviewTimeline(id: string) {
    const e = this.requireEntrust(id);
    const rows = this.db.all<any>(
      'SELECT * FROM lims_entrust_review WHERE tenant_id = ? AND entrust_id = ? ORDER BY created_at, rowid', TENANT, id,
    );
    const signIds = rows.map((r) => r.sign_id).filter(Boolean) as string[];
    const signs = signIds.length
      ? this.db.all<any>(`SELECT * FROM lims_sign WHERE id IN (${signIds.map(() => '?').join(',')})`, ...signIds)
      : [];
    const signMap = new Map(signs.map((s) => [s.id, s]));
    return {
      reviewStatus: e.review_status ?? 'approved',
      changeStatus: e.change_status ?? 'none',
      submittedAt: e.review_submitted_at ?? null,
      approvedAt: e.review_approved_at ?? null,
      rejectReason: e.review_reject_reason ?? null,
      timeline: rows.map((r) => ({
        id: r.id, kind: r.kind, round: Number(r.round), verdict: r.verdict, opinion: r.opinion ?? '',
        changes: r.changes ? JSON.parse(r.changes) : null,
        signerName: r.signer_name ?? '', signerAccount: r.signer_account ?? '', createdAt: r.created_at,
        hash: signMap.get(r.sign_id)?.hash ?? null,
      })),
    };
  }

  /** 提交评审：pending → reviewing。提交不签名，审核签名才落证据。 */
  submitEntrustReview(id: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const e = this.requireEntrust(id);
    const st = e.review_status ?? 'approved';
    if (st === 'reviewing') throw new BadRequestException('委托已在评审中，请等待评审结论');
    if (st === 'approved') throw new BadRequestException('委托已通过评审，如需修改请发起变更申请');
    const t = now();
    const round = Number(this.db.get<any>(
      "SELECT COALESCE(MAX(round), 0) AS r FROM lims_entrust_review WHERE entrust_id = ? AND kind = 'review'", id,
    )?.r ?? 0) + 1;
    const rid = `rev-${randomUUID().slice(0, 8)}`;
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO lims_entrust_review (id, tenant_id, entrust_id, kind, round, verdict, opinion, signer_id, signer_account, signer_name, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        rid, TENANT, id, 'review', round, 'submit', String(body?.note ?? '').trim() || null,
        actor?.id ?? '-', actor?.account ?? '-', actor?.name ?? '-', t,
      );
      this.db.run("UPDATE lims_entrust SET review_status = 'reviewing', review_submitted_at = ?, review_reject_reason = NULL, updated_at = ? WHERE id = ?", t, t, id);
    });
    this.audit('entrust', id, 'entrust.review.submit', { round }, actor?.account ?? '-');
    return { id: rid, round, reviewStatus: 'reviewing' };
  }

  /** 评审结论：通过 / 驳回。审核人不能是提交人（四眼），签名绑定委托快照哈希。 */
  decideEntrustReview(id: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const e = this.requireEntrust(id);
    if ((e.review_status ?? 'approved') !== 'reviewing') throw new BadRequestException('委托当前不在评审中');
    const approve = body?.verdict === 'approve';
    const reject = body?.verdict === 'reject';
    if (!approve && !reject) throw new BadRequestException('verdict 必须是 approve / reject');
    const lastSubmit = this.db.get<any>(
      "SELECT * FROM lims_entrust_review WHERE entrust_id = ? AND kind = 'review' AND verdict = 'submit' ORDER BY created_at DESC, rowid DESC LIMIT 1", id,
    );
    if (lastSubmit && actor?.id && lastSubmit.signer_id === actor.id) {
      throw new ForbiddenException('提交人和评审人不能是同一人（四眼原则）');
    }
    const opinion = String(body?.opinion ?? '').trim();
    if (reject && !opinion) throw new BadRequestException('驳回必须填写意见');
    const password = String(body?.password ?? '');
    if (!password) throw new BadRequestException('评审签名需要重新输入登录密码');
    if (!actor?.account) throw new BadRequestException('会话信息不完整，请重新登录');
    if (!this.admin.verifyPassword(actor.account, password)) throw new BadRequestException('密码不正确，签名未生成');

    const t = now();
    const snap = this.entrustSnapshot(id);
    const payloadHash = sha1(JSON.stringify({ entrustId: id, step: 'contract_review', snapshot: snap.hash }));
    const lastSign = this.db.get<any>(
      "SELECT hash FROM lims_sign WHERE target_type = 'entrust_review' AND target_id = ? ORDER BY signed_at DESC, rowid DESC LIMIT 1", id,
    );
    const hash = sha1([lastSign?.hash ?? '', payloadHash, actor.id, t].join('|'));
    const sigId = `sig-${randomUUID().slice(0, 8)}`;
    this.db.transaction(() => {
      this.db.run(
        'INSERT INTO lims_sign (id, tenant_id, target_type, target_id, step, signer_id, signer_account, signer_name, reason, payload_hash, prev_hash, hash, signed_at, signer_image) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        sigId, TENANT, 'entrust_review', id, 'contract_review', actor.id ?? '-', actor.account ?? '-', actor.name ?? '-',
        opinion || null, payloadHash, lastSign?.hash ?? '', hash, t, this.signatureImage(actor.account),
      );
      // 结论单独成行：时间线要能同时看到"谁提交"和"谁审的"，不能把提交行覆盖掉
      this.db.run(
        `INSERT INTO lims_entrust_review (id, tenant_id, entrust_id, kind, round, verdict, opinion, signer_id, signer_account, signer_name, sign_id, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        `rev-${randomUUID().slice(0, 8)}`, TENANT, id, 'review', lastSubmit?.round ?? 1, approve ? 'approve' : 'reject',
        opinion || null, actor.id ?? '-', actor.account ?? '-', actor.name ?? '-', sigId, t,
      );
      if (approve) {
        this.db.run("UPDATE lims_entrust SET review_status = 'approved', review_approved_at = ?, review_reject_reason = NULL, updated_at = ? WHERE id = ?", t, t, id);
      } else {
        this.db.run("UPDATE lims_entrust SET review_status = 'pending', review_reject_reason = ?, updated_at = ? WHERE id = ?", opinion, t, id);
      }
    });
    this.audit('entrust', id, `entrust.review.${approve ? 'approve' : 'reject'}`, { round: lastSubmit?.round, payloadHash }, actor.account);
    return { id: lastSubmit?.id ?? null, round: lastSubmit?.round ?? 1, verdict: approve ? 'approve' : 'reject', reviewStatus: approve ? 'approved' : 'pending', hash };
  }

  /** 发起变更申请：仅评审通过后的单子；记录 before/after，批准后才真正写回主表。 */
  submitEntrustChange(id: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const e = this.requireEntrust(id);
    if ((e.review_status ?? 'approved') !== 'approved') throw new BadRequestException('委托尚未通过评审，直接编辑即可，无需变更申请');
    if ((e.change_status ?? 'none') === 'pending') throw new BadRequestException('已有待审批的变更申请，请等待审批结果或撤回');
    const reason = String(body?.reason ?? '').trim();
    if (!reason) throw new BadRequestException('请填写变更原因');
    const diff: Array<{ field: string; label: string; from: unknown; to: unknown }> = [];
    for (const [field, col] of Object.entries(ENTRUST_CHANGE_COLS)) {
      if (!(field in (body ?? {}))) continue;
      const next = normalizeEntrustChange(field, body[field]);
      if (next === undefined) throw new BadRequestException(`字段 ${field} 的取值不合法`);
      const cur = e[col];
      if (String(cur ?? '') === String(next ?? '')) continue;
      diff.push({ field, label: ENTRUST_FIELD_LABEL[field] ?? field, from: cur ?? null, to: next });
    }
    if (!diff.length) throw new BadRequestException('没有检测到任何字段变化');
    const round = Number(this.db.get<any>(
      "SELECT COALESCE(MAX(round), 0) AS r FROM lims_entrust_review WHERE entrust_id = ? AND kind = 'change'", id,
    )?.r ?? 0) + 1;
    const rid = `chr-${randomUUID().slice(0, 8)}`;
    const t = now();
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO lims_entrust_review (id, tenant_id, entrust_id, kind, round, verdict, opinion, changes, signer_id, signer_account, signer_name, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        rid, TENANT, id, 'change', round, 'submit', reason, JSON.stringify({ reason, diff }),
        actor?.id ?? '-', actor?.account ?? '-', actor?.name ?? '-', t,
      );
      this.db.run("UPDATE lims_entrust SET change_status = 'pending', updated_at = ? WHERE id = ?", t, id);
    });
    this.audit('entrust', id, 'entrust.change.submit', { round, fields: diff.map((d) => d.field) }, actor?.account ?? '-');
    return { id: rid, round, changes: { reason, diff }, changeStatus: 'pending' };
  }

  /** 变更审批：批准=把 after 写回主表；商务字段变更同时作废合同签署。申请人不能自审。 */
  decideEntrustChange(id: string, changeId: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const e = this.requireEntrust(id);
    const r = this.db.get<any>(
      "SELECT * FROM lims_entrust_review WHERE id = ? AND entrust_id = ? AND kind = 'change' AND verdict = 'submit'", changeId, id,
    );
    if (!r) throw new NotFoundException('变更申请不存在或已处理');
    if ((e.change_status ?? 'none') !== 'pending') throw new BadRequestException('当前没有待审批的变更');
    if (actor?.id && r.signer_id === actor.id) throw new ForbiddenException('变更申请人和审批人不能是同一人（四眼原则）');
    const approve = body?.verdict === 'approve';
    const reject = body?.verdict === 'reject';
    if (!approve && !reject) throw new BadRequestException('verdict 必须是 approve / reject');
    const opinion = String(body?.opinion ?? '').trim();
    if (reject && !opinion) throw new BadRequestException('驳回必须填写意见');
    const password = String(body?.password ?? '');
    if (!password) throw new BadRequestException('审批签名需要重新输入登录密码');
    if (!actor?.account) throw new BadRequestException('会话信息不完整，请重新登录');
    if (!this.admin.verifyPassword(actor.account, password)) throw new BadRequestException('密码不正确，签名未生成');

    const t = now();
    const payloadHash = sha1(JSON.stringify({ entrustId: id, changeId, verdict: body.verdict, changes: r.changes }));
    const lastSign = this.db.get<any>(
      "SELECT hash FROM lims_sign WHERE target_type = 'entrust_change' ORDER BY signed_at DESC, rowid DESC LIMIT 1",
    );
    const hash = sha1([lastSign?.hash ?? '', payloadHash, actor.id, t].join('|'));
    const sigId = `sig-${randomUUID().slice(0, 8)}`;
    this.db.transaction(() => {
      this.db.run(
        'INSERT INTO lims_sign (id, tenant_id, target_type, target_id, step, signer_id, signer_account, signer_name, reason, payload_hash, prev_hash, hash, signed_at, signer_image) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        sigId, TENANT, 'entrust_change', changeId, 'change_review', actor.id ?? '-', actor.account ?? '-', actor.name ?? '-',
        opinion || null, payloadHash, lastSign?.hash ?? '', hash, t, this.signatureImage(actor.account),
      );
      const signerCols = [opinion || r.opinion, actor.id ?? '-', actor.account ?? '-', actor.name ?? '-', sigId, changeId];
      if (approve) {
        const diff = (JSON.parse(r.changes)?.diff ?? []) as Array<{ field: string; to: unknown }>;
        const sets: string[] = [];
        const vals: unknown[] = [];
        for (const d of diff) {
          const col = ENTRUST_CHANGE_COLS[d.field];
          if (!col) continue;
          sets.push(`${col} = ?`); vals.push(d.to);
        }
        sets.push("change_status = 'none'", 'updated_at = ?'); vals.push(t, id);
        this.db.run(`UPDATE lims_entrust SET ${sets.join(', ')} WHERE id = ?`, ...vals);
        const commercial = diff.some((d) => COMMERCIAL_CHANGE_FIELDS.has(d.field));
        if (commercial && (e.sign_status ?? 'none') !== 'none') {
          this.db.run(
            "UPDATE lims_entrust SET sign_status = 'voided', sign_void_reason = ?, sign_token = NULL, sign_token_exp = NULL WHERE id = ?",
            `变更申请 #${r.round} 批准导致合同内容变化，原签署作废`, id,
          );
        }
        this.db.run(
          "UPDATE lims_entrust_review SET verdict = 'approve', opinion = ?, signer_id = ?, signer_account = ?, signer_name = ?, sign_id = ? WHERE id = ?",
          ...signerCols,
        );
      } else {
        this.db.run(
          "UPDATE lims_entrust_review SET verdict = 'reject', opinion = ?, signer_id = ?, signer_account = ?, signer_name = ?, sign_id = ? WHERE id = ?",
          ...signerCols,
        );
        this.db.run("UPDATE lims_entrust SET change_status = 'none', updated_at = ? WHERE id = ?", t, id);
      }
    });
    this.audit('entrust', id, `entrust.change.${approve ? 'approve' : 'reject'}`, { changeId, round: r.round, payloadHash }, actor.account);
    return { id: changeId, verdict: approve ? 'approve' : 'reject', hash };
  }

  /** 撤回待审批的变更申请（仅申请人本人） */
  withdrawEntrustChange(id: string, changeId: string, actor: { id?: string; account?: string; name?: string }) {
    const e = this.requireEntrust(id);
    const r = this.db.get<any>(
      "SELECT * FROM lims_entrust_review WHERE id = ? AND entrust_id = ? AND kind = 'change' AND verdict = 'submit'", changeId, id,
    );
    if (!r) throw new NotFoundException('变更申请不存在或已处理');
    if ((e.change_status ?? 'none') !== 'pending') throw new BadRequestException('当前没有待审批的变更');
    if (actor?.id && r.signer_id !== actor.id) throw new ForbiddenException('只有申请人本人可以撤回');
    const t = now();
    this.db.transaction(() => {
      this.db.run("UPDATE lims_entrust_review SET verdict = 'withdraw' WHERE id = ?", changeId);
      this.db.run("UPDATE lims_entrust SET change_status = 'none', updated_at = ? WHERE id = ?", t, id);
    });
    this.audit('entrust', id, 'entrust.change.withdraw', { changeId, round: r.round }, actor?.account ?? '-');
    return { id: changeId, verdict: 'withdraw' };
  }

  /** 评审通过前不允许排采样计划 */
  private assertEntrustApprovedForSampling(e: any, action = '创建采样计划') {
    const st = e.review_status ?? 'approved';
    if (st === 'pending' || st === 'reviewing') {
      throw new BadRequestException(`委托 ${e.no} 尚未通过评审（${REVIEW_LABEL[st]}），不能${action}`);
    }
  }
  /** 发起客户签署：补合同号（没有才补，已有不覆盖）→ 生成一次性令牌 → 等客户在手机上签 */
  sendEntrustSign(id: string, body: any, actor: { account?: string; name?: string }) {
    const e = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!e) throw new NotFoundException('委托单不存在');
    const status = e.sign_status ?? 'none';
    if (status === 'signed') throw new BadRequestException('该合同已生效，无需再次发起；如需重签请先作废签署');
    // 客户已经签了还"重新发起"，会把客户那一步的签名从流程里抹掉、逼客户重签一遍。
    // 要么等我方签，要么明确作废后再发起。
    if (status === 'pending_lab') throw new BadRequestException('客户已签署，正在等我方受理方签署；如确需换流程，请先作废签署');
    const days = Math.min(30, Math.max(1, Number(body?.days) || 7));
    let contractNo = e.contract_no ?? null;
    if (!contractNo) {
      contractNo = this.nextNumberFor('contract', 'HT');
      this.db.run('UPDATE lims_entrust SET contract_no = ? WHERE tenant_id = ? AND id = ?', contractNo, TENANT, id);
    }
    const token = this.newSignToken();
    const t = now();
    const exp = new Date(Date.now() + days * 86400000).toISOString();
    // 重新发起＝换一条新链接：老链接必须立刻失效，否则客户手上会有两条都能签的链接
    this.db.run(
      `UPDATE lims_entrust SET sign_status = 'pending_client', sign_token = ?, sign_token_exp = ?, sign_sent_at = ?,
              signed_at = NULL, sign_void_reason = NULL, updated_at = ? WHERE tenant_id = ? AND id = ?`,
      token, exp, t, t, TENANT, id,
    );
    const { hash } = this.entrustSnapshot(id);
    this.audit('entrust', id, 'entrust.sign.send', { contractNo, days, snapshotHash: hash, priorStatus: status }, actor?.account ?? '-');
    return {
      ok: true, id, contractNo, signStatus: 'pending_client', expiresAt: exp, days,
      signUrl: this.signUrlFor(token), snapshotHash: hash,
      note: '链接给客户本人签；后台只能看到签署结果，不能代客户签',
    };
  }

  /** 签署状态与证据链：时间线、双方签名图、快照是否被改过（重算摘要） */
  entrustSignState(id: string) {
    const e = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!e) throw new NotFoundException('委托单不存在');
    const signs = this.db.all<any>(
      `SELECT step, signer_id AS signerId, signer_account AS signerAccount, signer_name AS signerName, reason,
              payload_hash AS payloadHash, prev_hash AS prevHash, hash, signed_at AS signedAt, signer_image AS signerImage,
              ip, ua, meta
         FROM lims_sign WHERE tenant_id = ? AND target_type = 'entrust' AND target_id = ?
        ORDER BY signed_at, rowid`, TENANT, id,
    ).map((r) => {
      let meta: any = {};
      try { meta = JSON.parse(r.meta || '{}'); } catch { meta = {}; }
      return { ...r, meta };
    });
    const status = e.sign_status ?? 'none';
    const exp = e.sign_token_exp ?? null;
    const expired = !!exp && Date.parse(exp) < Date.now() && status === 'pending_client';
    // 重算当前数据摘要：签完还有人改库，这里就能看出来。没签过的单子不做比对，免得吓人。
    const current = this.entrustSnapshot(id).hash;
    const snapshotChanged = status === 'signed' && !!e.sign_hash && e.sign_hash !== current;
    return {
      id, no: e.no, client: e.client, contractNo: e.contract_no ?? null, amount: Number(e.amount ?? 0),
      signStatus: status, signSentAt: e.sign_sent_at ?? null, signedAt: e.signed_at ?? null,
      expiresAt: exp, expired, voidReason: e.sign_void_reason ?? null,
      signUrl: status === 'pending_client' && e.sign_token ? this.signUrlFor(e.sign_token) : null,
      snapshotHash: e.sign_hash ?? null, currentHash: current, snapshotChanged,
      parties: { clientSigned: signs.some((x) => x.step === 'client'), labSigned: signs.some((x) => x.step === 'lab') },
      steps: signs,
    };
  }

  /** 客户打开链接看到的内容：只给合同要素，不给内部备注、成本、其他客户 */
  publicSignView(token: string) {
    const e = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND sign_token = ?', TENANT, token);
    if (!e) throw new NotFoundException('签署链接不存在或已失效，请联系业务员重新发起');
    const status = e.sign_status ?? 'none';
    const expired = status === 'pending_client' && !!e.sign_token_exp && Date.parse(e.sign_token_exp) < Date.now();
    const { payload } = this.entrustSnapshot(e.id);
    const signedBy = this.db.get<any>(
      `SELECT signer_name AS signerName, signed_at AS signedAt FROM lims_sign
        WHERE tenant_id = ? AND target_type = 'entrust' AND target_id = ? AND step = 'client'
        ORDER BY signed_at DESC LIMIT 1`, TENANT, e.id,
    );
    return {
      no: e.no, contractNo: e.contract_no ?? null, client: e.client, amount: payload.amount,
      bizType: payload.bizType, dueAt: payload.dueAt, agreement: payload.agreement,
      contact: payload.contact, phone: payload.phone, address: payload.address,
      samples: payload.samples, items: payload.items,
      signStatus: status, expired, canSign: status === 'pending_client' && !expired,
      expiresAt: e.sign_token_exp ?? null,
      signedAt: signedBy?.signedAt ?? null, signedBy: signedBy?.signerName ?? null,
      voidReason: e.sign_void_reason ?? null,
      snapshotHash: this.entrustSnapshot(e.id).hash,
    };
  }

  /** 客户签署（免登录，凭令牌）：手写签名 + 姓名 + 同意条款，落快照摘要与 IP/UA */
  signByClientToken(token: string, body: any, ctx: { ip?: string; ua?: string }) {
    const e = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND sign_token = ?', TENANT, token);
    if (!e) throw new NotFoundException('签署链接不存在或已失效，请联系业务员重新发起');
    const status = e.sign_status ?? 'none';
    if (status === 'signed') throw new BadRequestException('该合同已完成双方签署，无需重复签署');
    if (status === 'voided') throw new BadRequestException(`该签署已被作废：${e.sign_void_reason ?? '原因未记录'}，请联系业务员重新发起`);
    if (status !== 'pending_client') throw new BadRequestException('当前状态不允许客户签署，请联系业务员');
    if (e.sign_token_exp && Date.parse(e.sign_token_exp) < Date.now()) throw new BadRequestException('签署链接已过期，请联系业务员重新发起');

    const name = String(body?.name ?? '').trim();
    if (name.length < 2 || name.length > 20) throw new BadRequestException('请填写签署人姓名（2–20 个字）');
    const title = String(body?.title ?? '').trim().slice(0, 20);
    const phone = String(body?.phone ?? '').trim();
    if (phone && !/^1\d{10}$/.test(phone)) throw new BadRequestException('手机号格式不正确');
    const image = String(body?.signatureImage ?? '');
    if (!/^data:image\/(png|jpeg);base64,/.test(image)) throw new BadRequestException('请先手写签名');
    if (image.length > 700000) throw new BadRequestException('签名图片过大，请重新签一次');
    if (body?.consent !== true) throw new BadRequestException('请先阅读并勾选同意委托条款');

    const t = now();
    const { payload, hash: payloadHash } = this.entrustSnapshot(e.id);
    const prevHash = '';
    const hash = sha1([prevHash, payloadHash, `client:${name}`, t, token.slice(-12)].join('|'));
    const meta = { title, phone, consentAt: t, amount: payload.amount, contractNo: payload.contractNo, tokenTail: token.slice(-8) };
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO lims_sign (id, tenant_id, target_type, target_id, step, signer_id, signer_account, signer_name, reason,
                                payload_hash, prev_hash, hash, signed_at, signer_image, ip, ua, meta)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        `sig-${randomUUID().slice(0, 8)}`, TENANT, 'entrust', e.id, 'client', 'client', 'public', name,
        title || '客户在线签署', payloadHash, prevHash, hash, t, image, ctx.ip ?? null, ctx.ua ?? null, JSON.stringify(meta),
      );
      this.db.run(
        `UPDATE lims_entrust SET sign_status = 'pending_lab', updated_at = ? WHERE tenant_id = ? AND id = ?`,
        t, TENANT, e.id,
      );
    });
    this.audit('entrust', e.id, 'entrust.sign.client', {
      signer: name, title, phone: phone || null, payloadHash, ip: ctx.ip ?? null,
    }, 'public');
    return { ok: true, signStatus: 'pending_lab', signedAt: t, payloadHash, next: '等待受理方签署后合同生效' };
  }

  /** 受理方签署：必须本人签名档案 + 登录密码二次校验，与任务签名同一口径 */
  labSignEntrust(id: string, body: any, actor: { id?: string; account?: string; name?: string; role?: string; perms?: string[] }) {
    const e = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!e) throw new NotFoundException('委托单不存在');
    const status = e.sign_status ?? 'none';
    if (status === 'signed') throw new BadRequestException('该合同已生效，无需重复签署');
    if (status !== 'pending_lab') throw new BadRequestException(status === 'pending_client' ? '客户尚未签署，请等客户先签' : '请先发起签署并等客户签署');
    const password = String(body?.password ?? '');
    if (!password) throw new BadRequestException('签名需要重新输入登录密码');
    if (!actor?.account) throw new BadRequestException('会话信息不完整，请重新登录');
    if (!this.admin.verifyPassword(actor.account, password)) throw new BadRequestException('密码不正确，签名未生成');
    const image = this.signatureImage(actor.account);
    if (!image) throw new BadRequestException('还没有手写签名档案，请先在「签名档案」里上传本人签名');

    const t = now();
    const { payload, hash: payloadHash } = this.entrustSnapshot(id);
    const last = this.db.get<any>(
      `SELECT hash FROM lims_sign WHERE tenant_id = ? AND target_type = 'entrust' AND target_id = ? AND step = 'client'
        ORDER BY signed_at DESC LIMIT 1`, TENANT, id,
    );
    const prevHash = last?.hash ?? '';
    const hash = sha1([prevHash, payloadHash, actor.id ?? '-', t].join('|'));
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO lims_sign (id, tenant_id, target_type, target_id, step, signer_id, signer_account, signer_name, reason,
                                payload_hash, prev_hash, hash, signed_at, signer_image, meta)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        `sig-${randomUUID().slice(0, 8)}`, TENANT, 'entrust', id, 'lab', actor.id ?? '-', actor.account ?? '-',
        actor.name ?? '-', String(body?.reason ?? '').trim() || '受理方签署', payloadHash, prevHash, hash, t, image,
        JSON.stringify({ contractNo: payload.contractNo, amount: payload.amount }),
      );
      this.db.run(
        `UPDATE lims_entrust SET sign_status = 'signed', signed_at = ?, sign_hash = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`,
        t, payloadHash, t, TENANT, id,
      );
    });
    this.audit('entrust', id, 'entrust.sign.lab', { signer: actor.name, payloadHash, hash, contractNo: payload.contractNo }, actor.account ?? '-');
    return { ok: true, signStatus: 'signed', signedAt: t, payloadHash, hash };
  }

  /** 作废签署：合同改条款、客户反悔、发错对象都要能退；签名记录不删，只标记作废与原因 */
  voidEntrustSign(id: string, body: any, actor: { account?: string; name?: string }) {
    const e = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!e) throw new NotFoundException('委托单不存在');
    const status = e.sign_status ?? 'none';
    if (status === 'none' || status === 'voided') throw new BadRequestException('该委托单当前没有可作废的签署');
    const reason = String(body?.reason ?? '').trim();
    if (reason.length < 4) throw new BadRequestException('作废必须写清原因（至少 4 个字），否则以后没人知道为什么重签');
    const t = now();
    // 令牌一并清掉：作废之后旧链接不能再打开签署页，避免"已作废还能签"
    this.db.run(
      `UPDATE lims_entrust SET sign_status = 'voided', sign_void_reason = ?, sign_token = NULL, sign_token_exp = NULL, updated_at = ?
        WHERE tenant_id = ? AND id = ?`, reason, t, TENANT, id,
    );
    this.audit('entrust', id, 'entrust.sign.void', { priorStatus: status, reason, signedAt: e.signed_at ?? null }, actor?.account ?? '-');
    return { ok: true, signStatus: 'voided', reason, note: '签名记录已保留，重新发起会生成新链接' };
  }

  listTasks(q: { taskId?: string; status?: string; entrustId?: string; mine?: string; keyword?: string; limit?: string; offset?: string }, viewer?: { id?: string }) {
    const where = ['t.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.taskId) { where.push('t.id = ?'); params.push(q.taskId); }
    if (q.status) { where.push('t.status = ?'); params.push(q.status); }
    if (q.entrustId) { where.push('t.entrust_id = ?'); params.push(q.entrustId); }
    if (q.mine === '1' && viewer?.id) { where.push('t.analyst_id = ?'); params.push(viewer.id); }
    if (q.keyword) {
      where.push('(s.code LIKE ? OR s.name LIKE ? OR i.name LIKE ? OR e.no LIKE ? OR e.client LIKE ?)');
      const k = `%${q.keyword}%`; params.push(k, k, k, k, k);
    }
    const limit = Math.min(500, Math.max(1, Number(q.limit) || 200));
    const offset = Math.max(0, Number((q as any).offset) || 0);
    const total = Number(this.db.get<any>(
      `SELECT COUNT(*) AS n FROM lims_task t
         JOIN lims_sample s ON s.id = t.sample_id
         JOIN lims_entrust e ON e.id = t.entrust_id
         JOIN lims_item i ON i.id = t.item_id
        WHERE ${where.join(' AND ')}`, ...params)?.n ?? 0);
    const rows = this.db.all<any>(
      `SELECT t.*, s.code AS sampleCode, s.name AS sampleName, s.kind AS sampleKind,
              e.no AS entrustNo, e.client, e.due_at AS dueAt,
              i.code AS itemCode, i.name AS itemName, i.unit AS itemUnit,
              i.limit_op AS limitOp, i.limit_value AS limitValue,
              (SELECT COUNT(*) FROM lims_sign g WHERE g.target_type = 'task' AND g.target_id = t.id) AS signCount,
              (SELECT g.signer_name FROM lims_sign g WHERE g.target_type = 'task' AND g.target_id = t.id ORDER BY g.signed_at DESC, g.rowid DESC LIMIT 1) AS lastSigner,
              (SELECT g.step FROM lims_sign g WHERE g.target_type = 'task' AND g.target_id = t.id ORDER BY g.signed_at DESC, g.rowid DESC LIMIT 1) AS lastStep
         FROM lims_task t
         JOIN lims_sample s ON s.id = t.sample_id
         JOIN lims_entrust e ON e.id = t.entrust_id
         JOIN lims_item i ON i.id = t.item_id
        WHERE ${where.join(' AND ')}
        ORDER BY CASE t.status WHEN 'pending' THEN 0 WHEN 'entered' THEN 1 WHEN 'crossed' THEN 2 WHEN 'reviewed' THEN 3 ELSE 4 END,
                 e.due_at, s.code, i.sort
        LIMIT ${limit} OFFSET ${offset}`, ...params,
    );
    return {
      total, limit, offset, hasMore: offset + rows.length < total,
      rows: rows.map((t) => ({
        id: t.id, entrustId: t.entrust_id, entrustNo: t.entrustNo, client: t.client, dueAt: t.dueAt,
        sampleId: t.sample_id, sampleCode: t.sampleCode, sampleName: t.sampleName, sampleKind: t.sampleKind,
        itemId: t.item_id, itemCode: t.itemCode, itemName: t.itemName,
        unit: t.itemUnit ?? t.unit, limitOp: t.limitOp, limitValue: t.limitValue,
        equipmentId:t.equipment_id, resources:t.resource_snapshot ? JSON.parse(t.resource_snapshot) : null, retest: t.retest_json ? JSON.parse(t.retest_json) : null, analyst: t.analyst, analystId: t.analyst_id, curveSource: t.curve_source ? JSON.parse(t.curve_source) : null, result: t.result, judge: t.judge, status: t.status,
        testerId: t.tester_id, testerName: t.tester_name,
        crossOwnerId: t.cross_owner_id, crossOwnerName: t.cross_owner_name,
        reviewOwnerId: t.review_owner_id, reviewOwnerName: t.review_owner_name,
        approveOwnerId: t.approve_owner_id, approveOwnerName: t.approve_owner_name,
        signCount: t.signCount, lastSigner: t.lastSigner, lastStep: t.lastStep,
        enteredAt: t.entered_at, updatedAt: t.updated_at,
      })),
      staff: this.taskStaff(),
      labels: TASK_STATUS_LABEL,
      steps: SIGN_STEPS,
    };
  }

  /** 可作为检测/校核/审核/批准责任人的账号；候选资格按真实角色权限合并，不看前端传参。 */
  taskStaff() {
    const roleRows = this.db.all<{ id: string; perms: string | null }>("SELECT id, perms FROM admin_role WHERE status = 'enabled'");
    const rolePerms = new Map(roleRows.map((r) => {
      try { return [r.id, JSON.parse(r.perms ?? '[]') as string[]]; } catch { return [r.id, [] as string[]]; }
    }));
    return this.db.all<any>(
      `SELECT id, account, name, role_ids FROM admin_user WHERE status = 'enabled' ORDER BY account`,
    ).map((u) => {
      const roleIds = parseIds(u.role_ids);
      const perms = new Set<string>();
      for (const rid of roleIds) for (const p of rolePerms.get(rid) ?? []) perms.add(p);
      return {
        id: u.id, account: u.account, name: u.name,
        canEnter: perms.has('lims:task:enter'),
        canCross: perms.has('lims:task:cross'),
        canReview: perms.has('lims:task:review'),
        canApprove: perms.has('lims:task:approve'),
        canAssign: perms.has('lims:task:assign'),
      };
    }).filter((u) => u.canEnter || u.canCross || u.canReview || u.canApprove || u.canAssign);
  }

  /** 按检测项目推荐检测员：权限、证书有效期、授权范围均由服务端计算。 */
  suggestTaskAssignees(itemId: string) {
    const item = this.db.get<any>('SELECT id,code,name FROM lims_item WHERE tenant_id=? AND id=?', TENANT, String(itemId ?? '').trim());
    if (!item) throw new NotFoundException('检测项目不存在');
    const staff = this.taskStaff().filter(u => u.canEnter);
    const today = day();
    const rows = staff.map((u) => {
      const certs = this.db.all<any>(
        `SELECT c.id,c.cert_no,c.items,c.expire_date,c.status,c.department_id,c.position_id,
                d.name AS department_name,p.name AS position_name
           FROM lims_staff_cert c
           LEFT JOIN lims_department d ON d.id=c.department_id AND d.tenant_id=c.tenant_id
           LEFT JOIN lims_position p ON p.id=c.position_id AND p.tenant_id=c.tenant_id
          WHERE c.tenant_id=? AND c.account=? ORDER BY c.updated_at DESC`,
        TENANT, u.account,
      );
      const valid = certs.filter(c => c.status === '有效' && (!c.expire_date || c.expire_date >= today));
      const covered = valid.filter(c => String(c.items ?? '').trim() && staffCertificateCovers(c.items, item.code, item.name));
      const noScope = valid.filter(c => !String(c.items ?? '').trim());
      const eligible = covered.length > 0;
      const noCert = certs.length === 0;
      const expiredOnly = certs.length > 0 && valid.length === 0;
      const reason = eligible ? '有效资质覆盖该检测项目'
        : noCert ? '未登记上岗证，需人工核实'
        : expiredOnly ? '没有有效期内的资质'
        : noScope.length ? '资质未维护授权项目范围，需人工核实'
        : '有效资质未覆盖该检测项目';
      const selected = covered[0] ?? noScope[0] ?? certs[0] ?? null;
      return {
        id:u.id, account:u.account, name:u.name, departmentId:selected?.department_id ?? null,
        departmentName:selected?.department_name ?? null, positionId:selected?.position_id ?? null,
        positionName:selected?.position_name ?? null, eligible, reason,
        certificateNo:selected?.cert_no ?? null, expireDate:selected?.expire_date ?? null,
        score: eligible ? 100 : noScope.length ? 45 : noCert ? 20 : 0,
      };
    }).sort((a,b) => b.score-a.score || a.name.localeCompare(b.name,'zh-CN'));
    return { item:{id:item.id,code:item.code,name:item.name}, candidates:rows,
      summary:{ total:rows.length, eligible:rows.filter(x=>x.eligible).length, manualReview:rows.filter(x=>!x.eligible && x.score>0).length, unavailable:rows.filter(x=>x.score===0).length } };
  }

  /**
   * 检测派工 / 送审选人。
   * test=主管派检测员；cross/review/approve=上一环节责任人提交下一环节，也允许有派工权限的主管改派。
   * 指定责任人后，签名接口只放行被指定人（管理员保留兜底），但四眼原则仍不可绕过。
   */
  assignTasks(body: any, actor: { id?: string; account?: string; name?: string; role?: string; perms?: string[] }) {
    const stage = String(body?.stage ?? '');
    const config = {
      test: { label: '检测', perm: 'lims:task:enter', status: 'pending', ownerId: 'tester_id', ownerName: 'tester_name' },
      cross: { label: '校核', perm: 'lims:task:cross', status: 'entered', ownerId: 'cross_owner_id', ownerName: 'cross_owner_name' },
      review: { label: '审核', perm: 'lims:task:review', status: 'crossed', ownerId: 'review_owner_id', ownerName: 'review_owner_name' },
      approve: { label: '批准', perm: 'lims:task:approve', status: 'reviewed', ownerId: 'approve_owner_id', ownerName: 'approve_owner_name' },
    }[stage as 'test' | 'cross' | 'review' | 'approve'];
    if (!config) throw new BadRequestException('未知的派工环节');

    const ids = Array.isArray(body?.ids)
      ? body.ids.map((x: unknown) => String(x ?? '').trim()).filter(Boolean)
      : [String(body?.id ?? '').trim()].filter(Boolean);
    if (!ids.length) throw new BadRequestException('请选择检测任务');
    if (ids.length > 100) throw new BadRequestException('一次最多派工 100 条');

    const assigneeId = String(body?.assigneeId ?? '').trim();
    if (!assigneeId) throw new BadRequestException(`请选择${config.label}责任人`);
    const note = String(body?.note ?? '').trim().slice(0, 500);
    const staff = this.taskStaff();
    const assignee = staff.find((u) => u.id === assigneeId);
    if (!assignee) throw new BadRequestException('责任人不存在或已停用');
    const candidatePerm = {
      test: assignee.canEnter, cross: assignee.canCross, review: assignee.canReview, approve: assignee.canApprove,
    }[stage as 'test' | 'cross' | 'review' | 'approve'];
    if (!candidatePerm) throw new BadRequestException(`${assignee.name}没有${config.label}权限`);

    // 上岗证闸门：检测环节不派给"证过期/停用"的人；未登记证或项目不覆盖的放行但记警告，
    // 因为老客户的历史人员往往还没补录证书，硬拦会让系统上线第一天就派不出工。
    const certWarnings: string[] = [];
    if (stage === 'test') {
      const certs = this.db.all<any>(
        `SELECT cert_no, items, expire_date, status FROM lims_staff_cert
          WHERE tenant_id = ? AND account = ? ORDER BY (expire_date IS NULL) DESC, expire_date DESC`,
        TENANT, assignee.account,
      );
      const valid = certs.filter((c) => c.status === '有效' && (!c.expire_date || c.expire_date >= day()));
      if (!certs.length) {
        certWarnings.push(`${assignee.name} 未登记上岗证，建议在「资源台账 → 人员资质」补录后再派检测`);
      } else if (!valid.length) {
        const worst = certs[0];
        throw new BadRequestException(
          `${assignee.name} 的上岗证${worst.status !== '有效' ? `已${worst.status}` : `已于 ${worst.expire_date} 过期`}，不能派检测；先更新资质或换人`,
        );
      }
    }

    const isAdmin = actor.role === 'admin' || (actor.perms ?? []).includes('*');
    const canAssign = isAdmin || (actor.perms ?? []).includes('lims:task:assign');
    const handoffPerm = {
      test: null, cross: 'lims:task:enter', review: 'lims:task:cross', approve: 'lims:task:review',
    }[stage as 'test' | 'cross' | 'review' | 'approve'];
    if (!canAssign) {
      if (!handoffPerm || !(actor.perms ?? []).includes(handoffPerm)) {
        throw new ForbiddenException(`没有${config.label}派工/提交权限`);
      }
    }

    const t = now();
    const updated: string[] = [];
    this.db.transaction(() => {
      for (const id of ids) {
        const task = this.db.get<any>(
          `SELECT t.*, s.code AS sample_code, i.name AS item_name, i.code AS item_code
             FROM lims_task t JOIN lims_sample s ON s.id = t.sample_id JOIN lims_item i ON i.id = t.item_id
            WHERE t.tenant_id = ? AND t.id = ?`,
          TENANT, id,
        );
        if (!task) throw new NotFoundException(`检测任务 ${id} 不存在`);
        if (task.status !== config.status) {
          throw new BadRequestException(`${task.sample_code}/${task.item_name} 当前不是「${TASK_STATUS_LABEL[config.status as TaskStatus]}」状态，不能安排${config.label}`);
        }

        let previousSignerId: string | null = null;
        if (stage !== 'test') {
          const previousStep = stage === 'cross' ? null : stage === 'review' ? 'cross' : 'review';
          if (previousStep) {
            previousSignerId = this.db.get<{ signer_id: string }>(
              `SELECT signer_id FROM lims_sign WHERE target_type='task' AND target_id=? AND step=?
               ORDER BY signed_at DESC, rowid DESC LIMIT 1`,
              id, previousStep,
            )?.signer_id ?? null;
          } else {
            previousSignerId = task.analyst_id ?? null;
          }

          if (!canAssign && previousSignerId && actor.id && previousSignerId !== actor.id) {
            throw new ForbiddenException(`只有上一环节处理人可以提交${config.label}，或由主管改派`);
          }
          if (previousSignerId && previousSignerId === assigneeId) {
            throw new BadRequestException(`${config.label}责任人不能与上一环节为同一人（四眼原则）`);
          }
          if (actor.id && assigneeId === actor.id && !canAssign) {
            throw new BadRequestException(`不能提交给自己做${config.label}，下一步必须换人`);
          }
        }

        let certCovered: boolean | null = null;
        if (stage === 'test') {
          const certs = this.db.all<any>(
            `SELECT items FROM lims_staff_cert WHERE tenant_id = ? AND account = ? AND status = '有效'
               AND (expire_date IS NULL OR expire_date >= ?)`,
            TENANT, assignee.account, day(),
          );
          const itemsText = certs.map((c) => String(c.items ?? '')).filter((x) => x.trim()).join('；');
          if (itemsText.trim()) {
            certCovered = certs.some((c) => staffCertificateCovers(c.items, task.item_code, task.item_name));
            if (!certCovered) {
              throw new BadRequestException(`${assignee.name} 的有效资质未明确授权「${task.item_name}（${task.item_code}）」；请补齐资质授权范围或更换检测人员`);
            }
          } else {
            certWarnings.push(`${assignee.name} 的资质未维护授权项目范围，本次派工需人工核实`);
          }
        }

        const oldAssigneeId = task[config.ownerId];
        const action = oldAssigneeId && oldAssigneeId !== assigneeId ? 'reassign' : stage === 'test' ? 'assign' : 'submit';
        this.db.run(
          `UPDATE lims_task SET ${config.ownerId} = ?, ${config.ownerName} = ?, updated_at = ? WHERE id = ?`,
          assignee.id, assignee.name, t, id,
        );
        this.db.run(
          `INSERT INTO lims_task_route
             (id, tenant_id, task_id, stage, action, assignee_id, assignee_name, note,
              actor_id, actor_account, actor_name, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          `route-${randomUUID().slice(0, 10)}`, TENANT, id, stage, action,
          assignee.id, assignee.name, note || null,
          actor.id ?? null, actor.account ?? null, actor.name ?? null, t,
        );
        this.audit('task', id, `task.route.${stage}`, {
          action, assigneeId: assignee.id, assignee: assignee.name, note: note || null,
          sampleCode: task.sample_code, itemName: task.item_name,
          certCovered,
        }, actor.account ?? '-');
        updated.push(id);
      }
    });
    return { ok: true, updated: updated.length, ids: updated, warnings: [...new Set(certWarnings)] };
  }

  signs(targetId: string, targetType = 'task') {
    const rows = this.db.all<any>(
      `SELECT * FROM lims_sign WHERE tenant_id = ? AND target_type = ? AND target_id = ? ORDER BY signed_at, rowid`, TENANT, targetType, targetId,
    );
    let prev = '';
    let ok = true;
    for (const r of rows) {
      if (r.prev_hash !== prev) ok = false;
      prev = r.hash;
    }
    const routes = targetType === 'task' ? this.db.all<any>(
      `SELECT stage, action, assignee_name, note, actor_name, created_at
         FROM lims_task_route WHERE tenant_id = ? AND task_id = ? ORDER BY created_at, rowid`,
      TENANT, targetId,
    ).map((r) => ({
      stage: r.stage, action: r.action, assigneeName: r.assignee_name,
      note: r.note, actorName: r.actor_name, createdAt: r.created_at,
    })) : [];
    return {
      rows: rows.map((r) => ({
        id: r.id, step: r.step, signerName: r.signer_name, signerAccount: r.signer_account,
        reason: r.reason, payloadHash: r.payload_hash, hash: r.hash, signedAt: r.signed_at,
        /** 签名时点拍下来的手写签名图（可能为空：只用账号+密码签，不带手写体） */
        image: r.signer_image ?? null,
      })),
      routes,
      chainOk: ok,
    };
  }

  /** 我的签名档案：手写签名图只有本人能看、能改 */
  mySignature(account: string) {
    const row = this.db.get<any>(
      'SELECT image, name, updated_at FROM lims_sign_profile WHERE tenant_id = ? AND account = ?', TENANT, account,
    );
    return { has: !!row, image: row?.image ?? null, updatedAt: row?.updated_at ?? null };
  }

  saveSignature(body: any, actor: { account?: string; name?: string }) {
    if (!actor?.account) throw new BadRequestException('会话信息不完整，请重新登录');
    const image = String(body?.image ?? '');
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(image)) {
      throw new BadRequestException('签名图必须是手写生成的 PNG');
    }
    // 白底 600×200 的线稿 PNG 一般在 6–15KB；300KB 已经远超正常手写
    if (image.length > 400_000) throw new BadRequestException('签名图太大（约 300KB 上限），请重新手写');
    const t = now();
    this.db.run(
      `INSERT INTO lims_sign_profile (tenant_id, account, name, image, updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(tenant_id, account) DO UPDATE SET image = excluded.image, name = excluded.name, updated_at = excluded.updated_at`,
      TENANT, actor.account, actor.name ?? '-', image, t,
    );
    this.audit('sign', actor.account, 'sign.profile.save', { bytes: image.length }, actor.account);
    return { has: true, image, updatedAt: t };
  }

  clearSignature(actor: { account?: string; name?: string }) {
    if (!actor?.account) throw new BadRequestException('会话信息不完整，请重新登录');
    this.db.run('DELETE FROM lims_sign_profile WHERE tenant_id = ? AND account = ?', TENANT, actor.account);
    this.audit('sign', actor.account, 'sign.profile.clear', {}, actor.account);
    return { has: false, image: null, updatedAt: null };
  }

  listAudit(q: { entityId?: string; action?: string; limit?: string }) {
    const where = ['tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.entityId) { where.push('entity_id = ?'); params.push(q.entityId); }
    if (q.action) { where.push('action LIKE ?'); params.push(`${q.action}%`); }
    const limit = Math.min(500, Math.max(1, Number(q.limit) || 100));
    const rows = this.db.all<any>(
      `SELECT * FROM lims_audit WHERE ${where.join(' AND ')} ORDER BY created_at DESC, rowid DESC LIMIT ${limit}`, ...params,
    );
    return {
      rows: rows.map((r) => ({
        id: r.id, entity: r.entity, entityId: r.entity_id, action: r.action,
        detail: r.detail, actor: r.actor, createdAt: r.created_at, hash: r.hash,
      })),
      verify: this.verifyAudit(),
    };
  }

  /** 审计链校验：从最早一条重算，任何改写/删除都会让后续哈希对不上 */
  verifyAudit() {
    const rows = this.db.all<any>('SELECT * FROM lims_audit WHERE tenant_id = ? ORDER BY rowid', TENANT);
    let prev = '';
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const expect = sha1([prev, r.entity, r.entity_id ?? '', r.action, r.detail ?? '', r.actor ?? '', r.created_at].join('|'));
      if (r.prev_hash !== prev || r.hash !== expect) {
        return { ok: false, total: rows.length, brokenAt: r.id, brokenIndex: i + 1 };
      }
      prev = r.hash;
    }
    return { ok: true, total: rows.length, brokenAt: null as string | null, brokenIndex: 0 };
  }

  // ── 写操作 ──────────────────────────────────────────────────

  createEntrust(body: any, actor: { id?: string; account?: string; name?: string }) {
    const client = String(body?.client ?? '').trim();
    if (!client) throw new BadRequestException('客户名称必填');
    const categoryId = String(body?.categoryId ?? '').trim();
    const cat = this.db.get<any>('SELECT * FROM lims_category WHERE tenant_id = ? AND id = ?', TENANT, categoryId);
    if (!cat) throw new BadRequestException('样品类别不存在');
    const itemIds: string[] = Array.isArray(body?.itemIds) ? body.itemIds.map(String) : [];
    if (!itemIds.length) throw new BadRequestException('至少选一个检测项目');
    const itemRows = this.db.all<any>(
      `SELECT * FROM lims_item WHERE tenant_id = ? AND id IN (${itemIds.map(() => '?').join(',')})`, TENANT, ...itemIds,
    );
    if (itemRows.length !== itemIds.length) throw new BadRequestException('检测项目里有已下线的项');
    const sampleCount = Math.min(50, Math.max(1, Number(body?.sampleCount) || 1));
    // 现场采样：样品先落成"待接样"，回到实验室扫码接样后才允许录结果
    // 业务类型为「采样」的委托，样品从待接样起步，由手机端现场采样留痕后再接样；桌面建单不必再显式传 fieldSampling
    const fieldSampling = body?.fieldSampling === true || String(body?.bizType) === 'sampling';
    const t = now();
    const no = this.nextNumberFor('entrust', 'WT');
    const id = `ent-${randomUUID().slice(0, 8)}`;
    this.db.transaction(() => {
      this.db.run(
        'INSERT INTO lims_entrust (id, tenant_id, no, client, contract_no, biz_type, status, due_at, note, created_by, created_at, updated_at, review_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id, TENANT, no, client, String(body?.contractNo ?? '').trim() || null,
        ['sample', 'sampling', 'compare'].includes(String(body?.bizType)) ? String(body.bizType) : 'sample',
        'received', body?.dueAt ? String(body.dueAt) : null, String(body?.note ?? '').trim() || null,
        actor?.name ?? '-', t, t,
        // 评审状态由服务端控制。
        'pending',
      );
      for (let i = 1; i <= sampleCount; i += 1) {
        const sampleId = `sam-${randomUUID().slice(0, 8)}`;
        const code = this.nextNumberFor('sample', 'YP');
        this.db.run(
          `INSERT INTO lims_sample (id, tenant_id, entrust_id, code, name, category_id, kind, status, received_at, received_by,
                                    collected_at, collected_by, collected_lat, collected_lng, collected_addr, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          sampleId, TENANT, id, code, `${cat.name}-${i}`, cat.id, 'normal',
          fieldSampling ? 'sampled' : 'received',
          fieldSampling ? null : t,
          fieldSampling ? null : (actor?.name ?? '-'),
          // 委托只创建样品，采样记录由现场人员或采样计划确认后写入。
          null, null, null, null, null,
          t,
        );
        for (const item of itemRows) {
          this.db.run(
            'INSERT INTO lims_task (id, tenant_id, entrust_id, sample_id, item_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)',
            `tsk-${randomUUID().slice(0, 8)}`, TENANT, id, sampleId, item.id, 'pending', t, t,
          );
        }
      }
    });
    this.audit('entrust', id, 'entrust.create', { no, client, sampleCount, items: itemRows.map((i) => i.code) }, actor?.account ?? '-');
    return { id, no, sampleCount, taskCount: sampleCount * itemRows.length, reviewStatus: 'pending' };
  }

  /**
   * 结果计算：换算 → 修约 → 检出限 → 判定，一步都不跳。
   *
   * 为什么拆成单独方法：客户最常问"你这个合格是怎么判的"。
   * 把每一步写成可读的 explanation，前端直接展示，审计也能只看这几行。
   */
  calcResult(taskId: string, body: any) {
    const task = this.db.get<any>(
      `SELECT t.*, i.code AS itemCode, i.name AS itemName, i.limit_op AS limitOp, i.limit_value AS limitValue,
              i.unit AS unit, i.decimals AS decimals, i.lod AS lod
         FROM lims_task t JOIN lims_item i ON i.id = t.item_id
        WHERE t.tenant_id = ? AND t.id = ?`, TENANT, taskId,
    );
    if (!task) throw new NotFoundException('检测任务不存在');
    const raw = String(body?.value ?? '').trim();
    if (!raw) throw new BadRequestException('填一下测定值');
    const input = num(raw);
    if (input === null) throw new BadRequestException('测定值必须是数字（未检出请填 0 并在备注里说明）');
    const unitIn = String(body?.unit ?? task.unit ?? '').trim();
    const unit = String(task.unit ?? '').trim();
    const steps: string[] = [];

    // 1) 单位换算（同量纲白名单）
    let value = input;
    if (unitIn && unit && unitIn !== unit) {
      const rule = UNIT_CONVERSIONS.find((r) => r.from === unitIn && r.to === unit);
      if (!rule) throw new BadRequestException(`单位「${unitIn}」不能换算成「${unit}」，请按项目单位录入或先在静态数据里补换算规则`);
      value = input * rule.factor;
      steps.push(`单位换算：${input} ${unitIn} × ${rule.factor} = ${Number(value.toPrecision(8))} ${unit}`);
    } else {
      steps.push(`单位：${unit || '无量纲'}`);
    }

    // 2) 修约（GB/T 8170 四舍六入五成双）
    const decimals = Number.isFinite(Number(task.decimals)) ? Number(task.decimals) : 2;
    const rounded = roundHalfEven(value, decimals);
    steps.push(`修约：${Number(value.toPrecision(10))} → ${rounded.toFixed(decimals)}（${decimals} 位小数，四舍六入五成双）`);

    // 3) 检出限：低于 LOD 按"未检出"报，不参与数值比较
    const lod = task.lod === null || task.lod === undefined ? null : Number(task.lod);
    const belowLod = lod !== null && rounded < lod;
    let display = rounded.toFixed(decimals);
    let judge: 'pass' | 'fail' | 'na' = 'na';
    if (belowLod) {
      display = `＜${Number(lod).toFixed(decimals)}（未检出）`;
      steps.push(`检出限：${rounded.toFixed(decimals)} ＜ LOD ${Number(lod).toFixed(decimals)} ${unit}，按"未检出"报出`);
    }

    // 4) 判定
    const limit = task.limitValue === null || task.limitValue === undefined ? null : Number(task.limitValue);
    if (limit !== null) {
      const op = task.limitOp === '≥' ? '≥' : '≤';
      if (belowLod) {
        // 未检出对上限型限值天然合格；对下限型（要求不低于某值）视为不合格
        judge = op === '≤' ? 'pass' : 'fail';
        steps.push(`判定：限值 ${op} ${limit} ${unit}；未检出 → ${judge === 'pass' ? '合格' : '不合格'}（${op === '≤' ? '上限型，未检出必然低于限值' : '下限型，未检出达不到最低要求'}）`);
      } else {
        judge = op === '≥' ? (rounded >= limit ? 'pass' : 'fail') : (rounded <= limit ? 'pass' : 'fail');
        steps.push(`判定：${rounded.toFixed(decimals)} ${op} ${limit} ${unit} → ${judge === 'pass' ? '合格' : '超标'}`);
      }
    } else {
      steps.push('判定：这个项目没有限值，只出数据不做判定（na）');
    }

    return {
      taskId, itemCode: task.itemCode, itemName: task.itemName,
      input, unitIn, unit, converted: value, decimals, rounded,
      lod, belowLod, display, judge, steps,
    };
  }

  private credential(account?:string, requireRecord=false) {
    if (!account) throw new ForbiddenException('缺少实名账号');
    const certs=this.db.all<any>(`SELECT cert_no AS code,issued_date AS issued,expire_date AS expires,items,status
      FROM lims_staff_cert WHERE tenant_id=? AND account=? ORDER BY expire_date IS NULL DESC,expire_date DESC`,TENANT,account);
    if (!certs.length && !requireRecord) return {account,certs:[]};
    const valid=certs.filter(c=>c.status==='有效' && (!c.issued || c.issued<=day()) && (!c.expires || c.expires>=day()));
    if (!valid.length) throw new ForbiddenException('人员资质缺失、未生效、已过期或停用，请先核对人员资质');
    return {account,certs:valid};
  }

  private taskInstrument(id:string) {
    if (!id) return null;
    const eq=this.db.get<any>(`SELECT id,code,name,model,status,calibrate_due AS calibration,verify_due AS verification
      FROM lims_equipment WHERE tenant_id=? AND id=?`,TENANT,id);
    if (!eq || eq.status!=='在用' || !eq.calibration || eq.calibration<day() || (eq.verification && eq.verification<day()))
      throw new BadRequestException('仪器未在用、校准过期或期间核查失效，请核对资源台账');
    return eq;
  }

  taskInstruments() {
    return this.db.all<any>(`SELECT id,code,name,calibrate_due AS calibration FROM lims_equipment
      WHERE tenant_id=? AND status='在用' AND calibrate_due>=? AND (COALESCE(verify_due,'')='' OR verify_due>=?) ORDER BY code`,TENANT,day(),day());
  }

  bindInstrument(id:string,body:any,actor:{account:string}) {
    const task=this.db.get<any>('SELECT status,equipment_id FROM lims_task WHERE tenant_id=? AND id=?',TENANT,id);
    if (!task || task.status!=='pending') throw new ConflictException('仅待录入任务可设置检测仪器');
    if ((task.equipment_id || '')!==(body?.previous || '')) throw new ConflictException('仪器已变更，请刷新任务');
    const equipment=this.taskInstrument(String(body?.equipmentId ?? ''));
    if (!equipment) throw new BadRequestException('请选择仪器');
    this.db.transaction(()=>{
      this.db.run('UPDATE lims_task SET equipment_id=?,updated_at=? WHERE tenant_id=? AND id=?',equipment.id,now(),TENANT,id);
      this.audit('task',id,'task.instrument',{previous:task.equipment_id,equipment},actor.account);
    });
    return equipment;
  }

  private taskResources(task:any,account?:string,retestId:string|null=null) {
    const person=this.credential(account,true);
    const equipment=this.taskInstrument(task.equipment_id);
    const uses=this.db.all<any>(`SELECT u.id,u.qty,u.actor,b.batch_no AS batch,b.unit,b.expire_at AS expires,b.status,b.price_fen AS price,
      b.supplier_name AS supplier,r.name,r.status AS materialStatus,
      (SELECT COALESCE(SUM(o.qty),0) FROM lims_operation o WHERE o.kind='returns' AND o.tenant_id=u.tenant_id AND o.target=u.id) AS returned
      FROM lims_reagent_use u LEFT JOIN lims_reagent_batch b ON b.id=u.batch_id AND b.tenant_id=u.tenant_id
      LEFT JOIN lims_reagent r ON r.id=u.reagent_id AND r.tenant_id=u.tenant_id
      WHERE u.tenant_id=? AND u.task_id=? AND u.retest_id IS ? ORDER BY u.rowid`,TENANT,task.id,retestId);
    const materials=uses.map(u=>({...u,qty:Math.round((u.qty-u.returned)*1000)/1000})).filter(u=>u.qty>0)
      .map(u=>{
        // 领用时库存已扣除。最后一笔可耗尽整批，不能再次扣减或将耗尽误判为无效。
        if (!u.name || u.materialStatus==='停用' || !['in_stock','depleted'].includes(u.status) || (u.expires && u.expires<day()))
          throw new BadRequestException('任务关联批次 '+(u.batch || u.id)+' 已过期、停用或隔离，请核查领用记录');
        return {useId:u.id,name:u.name,batch:u.batch,qty:u.qty,unit:u.unit,expires:u.expires,supplier:u.supplier,
          operator:u.actor,priceFen:u.price,costFen:u.price==null?null:Math.round(u.qty*u.price)};
      });
    return {at:now(),person,equipment,materials,costFen:materials.reduce((n,x)=>n+(x.costFen??0),0),
      unpriced:materials.filter(x=>x.priceFen==null).length};
  }

  /**
   * 结果录入。只允许 pending / entered 两个状态写——签过字再改就是篡改。
   * 判定按限值自动算，算不出来（比如"未检出"这种文字结果）记 na，不硬判。
   */
  enterResult(taskId: string, body: any, actor: { id?: string; account?: string; name?: string; role?: string; perms?: string[] }) {
    if (body?.curveId !== undefined) {
      if (actor.role !== 'admin' && !actor.perms?.includes('lims:curve')) throw new ForbiddenException('无标准曲线引用权限');
      return this.db.transaction(() => this.storeResult(taskId, body, actor));
    }
    return this.storeResult(taskId, body, actor);
  }

  private storeResult(taskId: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    // 离线补传：手机可能把同一条重放好几次（网络抖、切后台、用户手点两下），
    // 同一个 clientReqId 只落一次；内容不一样就明确拒绝，而不是悄悄覆盖
    const clientReqId = String(body?.clientReqId ?? '').trim();
    const payloadHash = sha1(JSON.stringify({ taskId, result: String(body?.result ?? ''), unit: body?.unit ?? null, curveId:body?.curveId, response:body?.response }));
    const idemKey = clientReqId ? `${actor?.account ?? '-'}:task.result:${clientReqId}` : '';
    if (idemKey) {
      const hit = this.db.get<any>('SELECT payload, response FROM lims_idem WHERE key = ?', idemKey);
      if (hit) {
        if (hit.payload !== payloadHash) throw new ConflictException('同一个补传号的内容和第一次不一致，拒绝覆盖');
        return { ...JSON.parse(hit.response), replay: true };
      }
    }

    const task = this.db.get<any>(
      `SELECT t.*, i.limit_op AS limitOp, i.limit_value AS limitValue, i.unit AS itemUnit,
              e.no, e.review_status, s.received_at AS sampleReceivedAt, s.status AS sampleStatus, s.code AS sampleCode
         FROM lims_task t JOIN lims_item i ON i.id = t.item_id
         JOIN lims_sample s ON s.id = t.sample_id
         JOIN lims_entrust e ON e.id = t.entrust_id
        WHERE t.tenant_id = ? AND t.id = ?`, TENANT, taskId,
    );
    if (!task) throw new NotFoundException('检测任务不存在');
    this.assertEntrustApprovedForSampling(task,'录入检测结果');
    // 接样门禁：现场采回来的样品没做接样确认，不许直接录结果（否则"样品到没到实验室"永远说不清）
    if (!task.sampleReceivedAt) {
      throw new BadRequestException(`样品 ${task.sampleCode} 还没接样确认，先在移动端扫码接样`);
    }
    if (task.status !== 'pending' && task.status !== 'entered') {
      throw new ForbiddenException(`当前已到「${TASK_STATUS_LABEL[task.status as TaskStatus]}」，结果已锁定；如需改数请提交变更申请`);
    }
    const resources=this.taskResources(task,actor.account);
    let result = String(body?.result ?? '').trim();
    let curveSource = null;
    if (body?.curveId !== undefined) {
      const cv = this.db.get<any>('SELECT * FROM lims_curve WHERE tenant_id=? AND id=?',TENANT,String(body.curveId));
      if (!cv || cv.item_id !== task.item_id) throw new BadRequestException('曲线与检测项目不匹配');
      if (body.unit && body.unit !== task.itemUnit) throw new BadRequestException('曲线结果必须使用项目单位');
      const calc = this.applyCurve(cv.id, {response:body.response}, actor);
      const point = calc.results[0];
      if (!point.inRange || point.belowZero) throw new BadRequestException('响应值超出曲线范围，请稀释或复测');
      result = String(point.concentration);
      curveSource = {id:cv.id,code:cv.code,eq:cv.eq,r:cv.r,slope:cv.slope,intercept:cv.intercept,range:calc.range,
        response:point.response,concentration:point.concentration,unit:calc.unit,reviewedBy:cv.reviewed_by,revision:cv.review_id,
        instrument:cv.instrument,reagentBatch:cv.reagent_batch};
    }
    if (!result) throw new BadRequestException('结果不能为空');
    if (result.length > 40) throw new BadRequestException('结果过长');
    // 录入即走计算引擎（换算 → 修约 → 检出限 → 判定），保证"存下来的就是判定过的"
    const calc = this.calcResult(taskId, { value: result, unit: body?.unit });
    const judge = calc.judge;
    const stored = calc.display;
    const t = now();
    this.db.run(
      "UPDATE lims_task SET resource_snapshot = ?, curve_source = ?, result = ?, judge = ?, analyst_id = ?, analyst = ?, status = 'entered', entered_at = ?, updated_at = ? WHERE id = ?",
      JSON.stringify(resources),curveSource ? JSON.stringify(curveSource) : null, stored, judge, actor?.id ?? null, actor?.name ?? '-', t, t, taskId,
    );
    this.audit('task', taskId, 'task.result', { result: stored, judge, resources, curveSource, calc: calc.steps, clientReqId: clientReqId || null }, actor?.account ?? '-');
    const out = { id: taskId, result: stored, judge, resources, curveSource, status: 'entered', calc };
    if (idemKey) {
      this.db.run(
        'INSERT OR REPLACE INTO lims_idem (key, actor, action, payload, response, created_at) VALUES (?,?,?,?,?,?)',
        idemKey, actor?.account ?? '-', 'task.result', payloadHash, JSON.stringify(out), now(),
      );
    }
    return out;
  }

  /**
   * 电子签名。
   *
   * 做对了三件事才算"能卖"：
   *  - 重新验密码（不是靠已登录的会话，签名是独立的法律意思表示）
   *  - 四眼原则：同一人不能连签两步；录入人不能自校核
   *  - 签名绑定内容哈希：签完再改数，签名验证直接对不上
   */
  sign(taskId: string, body: any, actor: { id?: string; account?: string; name?: string; perms?: string[] }) {
    const stepKey = String(body?.step ?? '');
    const rule = SIGN_STEPS.find((s) => s.step === stepKey);
    if (!rule) throw new BadRequestException('未知的签字步骤');
    const isAdmin = Array.isArray(actor?.perms) && actor!.perms!.includes('*');
    if (!isAdmin && actor?.perms && !actor.perms.includes(rule.perm)) {
      throw new ForbiddenException(`没有「${rule.label}」权限`);
    }
    const task = this.db.get<any>(
      `SELECT t.*, i.limit_op AS limitOp, i.limit_value AS limitValue FROM lims_task t
         JOIN lims_item i ON i.id = t.item_id WHERE t.tenant_id = ? AND t.id = ?`, TENANT, taskId,
    );
    if (!task) throw new NotFoundException('检测任务不存在');
    if (task.status !== rule.from) {
      throw new BadRequestException(`当前状态是「${TASK_STATUS_LABEL[task.status as TaskStatus]}」，${rule.label}要求先到「${TASK_STATUS_LABEL[rule.from]}」`);
    }
    if (stepKey === 'cross' && task.analyst_id && actor?.id && task.analyst_id === actor.id) {
      throw new ForbiddenException('录入人不能自己校核（四眼原则）');
    }
    const last = this.db.get<any>(
      "SELECT * FROM lims_sign WHERE target_type = 'task' AND target_id = ? ORDER BY signed_at DESC, rowid DESC LIMIT 1", taskId,
    );
    if (last && actor?.id && last.signer_id === actor.id) {
      const lastLabel = SIGN_STEPS.find((x) => x.step === last.step)?.label ?? last.step;
      throw new ForbiddenException(`「${lastLabel}」和「${rule.label}」不能由同一人签（四眼原则）`);
    }
    const ownerColumn = { cross: 'cross_owner_id', review: 'review_owner_id', approve: 'approve_owner_id' }[stepKey as 'cross' | 'review' | 'approve'];
    if (ownerColumn && !isAdmin && task[ownerColumn] && actor?.id && task[ownerColumn] !== actor.id) {
      const ownerName = { cross: task.cross_owner_name, review: task.review_owner_name, approve: task.approve_owner_name }[stepKey as 'cross' | 'review' | 'approve'];
      throw new ForbiddenException(`该任务已指定由${ownerName ?? '其他责任人'}${rule.label}，请由指定账号签名或由主管改派`);
    }
    const password = String(body?.password ?? '');
    if (!password) throw new BadRequestException('签名需要重新输入登录密码');
    if (!actor?.account) throw new BadRequestException('会话信息不完整，请重新登录');
    const ok = this.admin.verifyPassword(actor.account, password);
    if (!ok) throw new BadRequestException('密码不正确，签名未生成');

    const t = now();
    const payload = {
      signerCredential:this.credential(actor.account),resources:task.resource_snapshot ?? undefined,taskId, step: stepKey, curveSource: task.curve_source ?? undefined, result: task.result, unit: task.unit ?? null, judge: task.judge, analyst: task.analyst ?? null,
    };
    const payloadHash = sha1(JSON.stringify(payload));
    const prevHash = last?.hash ?? '';
    const hash = sha1([prevHash, payloadHash, actor.id, t].join('|'));
    const image = this.signatureImage(actor.account);
    this.db.transaction(() => {
      this.db.run(
        'INSERT INTO lims_sign (id, tenant_id, target_type, target_id, step, signer_id, signer_account, signer_name, reason, payload_hash, prev_hash, hash, signed_at, signer_image) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        `sig-${randomUUID().slice(0, 8)}`, TENANT, 'task', taskId, stepKey, actor.id ?? '-', actor.account ?? '-',
        actor.name ?? '-', String(body?.reason ?? '').trim() || null, payloadHash, prevHash, hash, t, image,
      );
      const col = stepKey === 'cross' ? 'crossed_at' : stepKey === 'review' ? 'reviewed_at' : 'approved_at';
      this.db.run(`UPDATE lims_task SET status = ?, ${col} = ?, updated_at = ? WHERE id = ?`, rule.to, t, t, taskId);
    });
    this.audit('task', taskId, `task.sign.${stepKey}`, {
      from: rule.from, to: rule.to, signer: actor.name, payloadHash,
      assignedOwner: ownerColumn ? task[ownerColumn.replace('_id', '_name')] ?? null : null,
    }, actor.account ?? '-');
    return { id: taskId, step: stepKey, status: rule.to, payloadHash, hash };
  }

  // ── 质控 ────────────────────────────────────────────────────

  /**
   * 质控是"数据能不能用"的前置判断，不是报告里的一张附表：
   * 空白超标 → 整批作废；平行超差 → 复测；加标回收超范围 → 方法失效；曲线 r 不够 → 重做曲线。
   * 所以它挂在任务上，而不是挂在报告上——报告生成时只看"有没有未通过的质控"。
   */
  listQc(q: { taskId?: string; entrustId?: string; verdict?: string; limit?: string }) {
    const where = ['q.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.taskId) { where.push('q.task_id = ?'); params.push(q.taskId); }
    if (q.entrustId) { where.push('t.entrust_id = ?'); params.push(q.entrustId); }
    if (q.verdict) { where.push('q.verdict = ?'); params.push(q.verdict); }
    const limit = Math.min(500, Math.max(1, Number(q.limit) || 200));
    const rows = this.db.all<any>(
      `SELECT q.*, s.code AS sampleCode, s.name AS sampleName, i.name AS itemName, i.unit AS unit, t.entrust_id AS entrustId, qs.code AS qcSampleCode
         FROM lims_qc q
         JOIN lims_task t ON t.id = q.task_id
         JOIN lims_sample s ON s.id = t.sample_id
         JOIN lims_item i ON i.id = q.item_id
         LEFT JOIN lims_qc_sample qs ON qs.id = q.qc_sample_id
        WHERE ${where.join(' AND ')}
        ORDER BY q.created_at DESC, q.rowid DESC LIMIT ${limit}`, ...params,
    );
    return {
      rows: rows.map((r) => ({
        id: r.id, taskId: r.task_id, entrustId: r.entrustId, sampleCode: r.sampleCode, sampleName: r.sampleName,
        itemName: r.itemName, unit: r.unit ?? '', kind: r.kind,
        kindLabel: QC_KINDS.find((k) => k.key === r.kind)?.label ?? r.kind,
        metric: r.metric, verdict: r.verdict, reason: r.reason,
        previousId:r.previous_id, authorId:r.author_id, reviewState:r.review_state,
        reviewNote:r.review_note, reviewedBy:r.reviewed_by, reviewedAt:r.reviewed_at,
        data: r.data ? JSON.parse(r.data) : null, createdBy: r.created_by, createdAt: r.created_at,
        qcSampleId: r.qc_sample_id ?? null, qcSampleCode: r.qcSampleCode ?? null,
      })),
      kinds: QC_KINDS,
      rules: QC_RULES,
    };
  }

  /** 报告页要显示的那一句"为什么点不了生成报告"。
   *  口径：同一任务 + 同一质控类型，**以最新一条为准**（超差复测后补一条通过记录，旧记录留档但不影响判定）。
   */
  qcSummary(entrustId?: string) {
    const where = ['q.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (entrustId) { where.push('t.entrust_id = ?'); params.push(entrustId); }
    const rows = this.db.all<any>(
      `SELECT q.*, t.entrust_id, s.code AS sampleCode, i.name AS itemName
         FROM lims_qc_current q JOIN lims_task t ON t.id = q.task_id
         JOIN lims_sample s ON s.id = t.sample_id JOIN lims_item i ON i.id = q.item_id
        WHERE ${where.join(' AND ')}
        ORDER BY q.created_at DESC, q.id DESC`, ...params,
    );
    const effective = rows;
    const fails = effective.filter((r) => r.verdict === 'fail' || r.review_state === 'pending' || r.review_state === 'returned').map((r) => ({
      id: r.id, taskId: r.task_id, sampleCode: r.sampleCode, itemName: r.itemName,
      kind: r.kind, kindLabel: QC_KINDS.find((k) => k.key === r.kind)?.label ?? r.kind,
      reviewState:r.review_state, metric: r.metric, reason: r.review_state === 'pending' ? '复测待复核' : r.review_state === 'returned' ? r.review_note : r.reason, createdAt: r.created_at,
    }));
    return {
      total: effective.length,
      pass: effective.length - fails.length,
      fail: fails.length,
      fails,
      records: rows.reduce((n,r)=>n+r.historyCount,0),
      current: rows.map(r=>({taskId:r.task_id,entrustId:r.entrust_id,kind:r.kind,verdict:r.verdict,reviewState:r.review_state})),
    };
  }

  retest(taskId:string, action:string, body:any, actor:{id:string; account:string; role:string; perms:string[]}) {
    const permission:Record<string,string> = {request:'enter',approve:'review',reject:'review',measure:'enter',confirm:'approve'};
    if (!Object.hasOwn(permission,action) || !actor.id || (actor.role !== 'admin' && !actor.perms.includes('lims:task:'+permission[action]))) {
      throw new ForbiddenException('无此复检操作权限');
    }
    const note = String(body?.note ?? '').trim();
    if (!note || note.length > 500) throw new BadRequestException('请填写 1–500 字操作依据');
    const task = this.db.get<any>('SELECT * FROM lims_task WHERE tenant_id=? AND id=?',TENANT,taskId);
    if (!task || task.status !== 'approved' || task.judge !== 'fail') throw new BadRequestException('仅已批准的超标任务可复检');
    if (this.db.get("SELECT id FROM lims_report WHERE tenant_id=? AND entrust_id=? AND status<>'void'",TENANT,task.entrust_id))
      throw new ConflictException('已有有效报告，不能再变更结果');
    const prev = task.retest_json ? JSON.parse(task.retest_json) : null;
    const event = {actorId:actor.id,account:actor.account,at:now(),note,credential:this.credential(actor.account)};
    let next;
    if (action === 'request') {
      if (prev && prev.status !== 'rejected') throw new ConflictException('已有复检申请或已确认最终结果');
      next = {id:randomUUID(),status:'requested',original:task.result,request:event};
    } else {
      if (!prev || body.id !== prev.id) throw new ConflictException('请刷新复检任务');
      if (action === 'approve' || action === 'reject') {
        if (prev.status !== 'requested') throw new ConflictException('该申请已处理');
        if (actor.id === prev.request.actorId) throw new ForbiddenException('申请人不能自行审批');
        next = {...prev,decision:event,status:action==='approve'?'assigned':'rejected',
          code:action==='approve'?'FJ-'+prev.id.slice(0,8):null};
      } else if (action === 'measure') {
        if (prev.status !== 'assigned') throw new ConflictException('当前不可录入复检值');
        const calc = this.calcResult(taskId,{value:body.value});
        if (calc.judge === 'na') throw new BadRequestException('复检结果缺少有效判定依据');
        next = {...prev,status:'measured',measurement:{...event,resources:this.taskResources({...task,equipment_id:body.equipmentId || task.equipment_id},actor.account,prev.id),raw:String(body.value),result:calc.display,unit:calc.unit,judge:calc.judge}};
      } else {
        if (prev.status !== 'measured') throw new ConflictException('没有待确认的复检值');
        if (actor.id === prev.measurement.actorId || actor.id === task.analyst_id) throw new ForbiddenException('原检测人和复检人不能确认最终结果');
        if (!['original','retest'].includes(body.choice)) throw new BadRequestException('请选择结果来源');
        next = {...prev,status:'confirmed',confirmation:event,choice:body.choice};
      }
    }
    this.db.transaction(()=>{
      this.db.run('UPDATE lims_task SET retest_json=?,updated_at=? WHERE tenant_id=? AND id=?',JSON.stringify(next),event.at,TENANT,taskId);
      this.audit('task',taskId,'retest.'+action,next,actor.account);
    });
    return next;
  }

  reviewQc(id: string, body: any, actor: {id?: string; account?: string}) {
    const note = String(body?.note ?? '').trim();
    const state = body?.decision;
    if (!note || note.length > 500 || !['approved','returned'].includes(state)) throw new BadRequestException('请选择复核结论并填写 1–500 字意见');
    const row = this.db.get<any>('SELECT * FROM lims_qc_current WHERE tenant_id=? AND id=?',TENANT,id);
    if (row?.review_state !== 'pending') throw new ConflictException('复测记录已处理或不是最新记录');
    if (!actor.id || actor.id === row.author_id) throw new ForbiddenException('复测人不能复核本人记录');
    const at = now();
    this.db.transaction(() => {
      this.db.run('UPDATE lims_qc SET review_state=?,review_note=?,reviewed_by=?,reviewed_at=? WHERE id=? AND tenant_id=?',
        state,note,actor.account,at,id,TENANT);
      this.audit('task',row.task_id,'qc.review',{id,previousId:row.previous_id,state,note},actor.account ?? '-');
    });
    return {id,reviewState:state};
  }

  createQc(body: any, actor: { id?: string; account?: string; name?: string }) {
    this.credential(actor.account);
    const taskId = String(body?.taskId ?? '').trim();
    const task = this.db.get<any>(
      `SELECT t.*, i.name AS itemName, i.unit AS unit, i.limit_op AS limitOp, i.limit_value AS limitValue, i.lod AS lod,
              s.code AS sampleCode
         FROM lims_task t JOIN lims_item i ON i.id = t.item_id JOIN lims_sample s ON s.id = t.sample_id
        WHERE t.tenant_id = ? AND t.id = ?`, TENANT, taskId,
    );
    if (!task) throw new BadRequestException('检测任务不存在');
    const kind = String(body?.kind ?? '').trim();
    if (!QC_KINDS.some((k) => k.key === kind)) throw new BadRequestException('质控类型只能是 空白样 / 平行样 / 加标回收 / 标准曲线');
    let data = { ...((body?.data ?? {}) as Record<string, unknown>) };
    // 标准曲线勾了"引用曲线库"就用库里的那把尺子，r 取拟合值，顺手把方程冻进质控记录
    if (kind === 'curve' && data.curveId) {
      const cv = this.db.get<any>('SELECT * FROM lims_curve WHERE tenant_id = ? AND id = ?', TENANT, String(data.curveId));
      if (!cv) throw new BadRequestException('引用的标准曲线不存在');
      if (cv.item_id !== task.item_id) throw new BadRequestException('曲线与质控任务项目不匹配');
      if (cv.status !== 'active') throw new BadRequestException('只能引用"启用中"的标准曲线；草稿或已停用的曲线不能作为判定依据');
      if (cv.expires_at && cv.expires_at < day()) throw new BadRequestException(`标准曲线 ${cv.code} 已于 ${cv.expires_at} 过期，请重新配制后再启用`);
      data = { ...data, curveCode: cv.code, eq: cv.eq, slope: cv.slope, intercept: cv.intercept, r: cv.r };
    }
    const { metric, verdict, reason } = this.evaluateQc(kind, data, task);
    const t = now();
    const previous = this.db.get<any>('SELECT * FROM lims_qc_current WHERE tenant_id=? AND task_id=? AND kind=?',TENANT,taskId,kind);
    if (previous?.review_state === 'pending') throw new ConflictException('本类型复测待复核，请先处理');
    const previousId = previous?.verdict === 'fail' || previous?.review_state === 'returned' ? previous.id : null;
    const reviewState = previousId && verdict === 'pass' ? 'pending' : null;
    // 引用 QC 实物样：同一委托、同一项目、类型一致。同一瓶可以复测多次引用（复测是同一瓶样重做），首次引用后状态记为"已使用"
    let qcSampleId: string | null = null;
    if (body?.qcSampleId) {
      const qs = this.db.get<any>('SELECT * FROM lims_qc_sample WHERE tenant_id = ? AND id = ?', TENANT, String(body.qcSampleId));
      if (!qs) throw new BadRequestException('QC 实物样不存在');
      if (qs.status === 'void') throw new BadRequestException(`QC 实物样 ${qs.code} 已作废，不能再引用`);
      if (qs.entrust_id !== task.entrust_id) throw new BadRequestException('QC 实物样与检测任务不属于同一张委托单');
      if (qs.item_id && qs.item_id !== task.item_id) throw new BadRequestException('QC 实物样项目与检测任务项目不一致');
      if (qs.kind !== kind) throw new BadRequestException(`QC 实物样类型是「${(QC_KINDS.find((k) => k.key === qs.kind)?.label) ?? qs.kind}」，与本次质控类型不一致`);
      qcSampleId = qs.id;
    }
    const id = `qc-${randomUUID().slice(0, 8)}`;
    this.db.run(
      'INSERT INTO lims_qc (id, tenant_id, task_id, item_id, kind, data, metric, verdict, reason, created_by, created_at, author_id, previous_id, review_state, qc_sample_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, TENANT, taskId, task.item_id, kind, JSON.stringify(data), metric, verdict, reason, actor?.name ?? '-', t, actor.id ?? null, previousId, reviewState, qcSampleId,
    );
    if (qcSampleId) this.db.run("UPDATE lims_qc_sample SET status = 'used', used_at = ? WHERE tenant_id = ? AND id = ?", t, TENANT, qcSampleId);
    this.audit('task', taskId, 'qc.create', { id, previousId, reviewState, kind, metric, verdict, reason, sample: task.sampleCode, item: task.itemName, qcSampleId }, actor?.account ?? '-');
    return { id, kind, metric, verdict, reason, reviewState, previousId, qcSampleId, createdAt: t };
  }

  /* ── QC 实物样：评审必查"质控样与母样关联" ───────────────────────── */

  private mapQcSample(r: any) {
    return {
      id: r.id, code: r.code, entrustId: r.entrust_id, entrustNo: r.entrustNo ?? null, client: r.client ?? null,
      parentSampleId: r.parent_sample_id ?? null, parentCode: r.parentCode ?? null, parentName: r.parentName ?? null,
      itemId: r.item_id ?? null, itemCode: r.itemCode ?? null, itemName: r.itemName ?? null,
      kind: r.kind, kindLabel: QC_KINDS.find((k) => k.key === r.kind)?.label ?? r.kind,
      concentration: r.concentration ?? null, unit: r.unit ?? null, preparedBy: r.prepared_by ?? null, preparedAt: r.prepared_at ?? null,
      status: r.status, statusLabel: ({ prepared: '已制备', used: '已使用', void: '已作废' } as Record<string, string>)[r.status] ?? r.status,
      usedAt: r.used_at ?? null, voidReason: r.void_reason ?? null, note: r.note ?? null, createdAt: r.created_at,
      usedCount: Number(r.usedCount ?? 0),
    };
  }

  listQcSamples(q: { entrustId?: string; status?: string; keyword?: string; limit?: number } = {}) {
    const where = ['q.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.entrustId) { where.push('q.entrust_id = ?'); params.push(q.entrustId); }
    if (q.status) { where.push('q.status = ?'); params.push(q.status); }
    if (q.keyword) {
      where.push('(q.code LIKE ? OR s.code LIKE ? OR e.no LIKE ? OR q.note LIKE ?)');
      const k = `%${q.keyword}%`; params.push(k, k, k, k);
    }
    const rows = this.db.all<any>(
      `SELECT q.*, s.code AS parentCode, s.name AS parentName, e.no AS entrustNo, e.client, i.code AS itemCode, i.name AS itemName,
              (SELECT COUNT(*) FROM lims_qc c WHERE c.qc_sample_id = q.id AND c.tenant_id = q.tenant_id) AS usedCount
         FROM lims_qc_sample q
         LEFT JOIN lims_sample s ON s.id = q.parent_sample_id
         LEFT JOIN lims_entrust e ON e.id = q.entrust_id
         LEFT JOIN lims_item i ON i.id = q.item_id
        WHERE ${where.join(' AND ')} ORDER BY q.created_at DESC, q.rowid DESC LIMIT ?`,
      ...params, Math.min(Math.max(Number(q.limit) || 200, 1), 500),
    );
    const all = this.db.all<any>('SELECT status, COUNT(*) AS c FROM lims_qc_sample WHERE tenant_id = ? GROUP BY status', TENANT);
    const summary = { total: 0, prepared: 0, used: 0, void: 0 };
    for (const r of all) { if (r.status !== 'void') summary.total += Number(r.c); if (r.status in summary) (summary as any)[r.status] = Number(r.c); }
    return { rows: rows.map((r) => this.mapQcSample(r)), summary };
  }

  createQcSample(body: any, actor: { id?: string; account?: string; name?: string }) {
    this.credential(actor.account);
    const entrustId = String(body?.entrustId ?? '').trim();
    const entrust = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, entrustId);
    if (!entrust) throw new BadRequestException('先选一张委托单');
    const kind = String(body?.kind ?? '').trim();
    if (!QC_KINDS.some((k) => k.key === kind)) throw new BadRequestException('质控类型只能是 空白样 / 平行样 / 加标回收 / 标准曲线');
    let parentSampleId: string | null = null;
    if (body?.parentSampleId) {
      const ps = this.db.get<any>('SELECT * FROM lims_sample WHERE tenant_id = ? AND id = ?', TENANT, String(body.parentSampleId));
      if (!ps) throw new BadRequestException('母样不存在');
      if (ps.entrust_id !== entrustId) throw new BadRequestException('母样与 QC 实物样必须属于同一张委托单');
      parentSampleId = ps.id;
    }
    if ((kind === 'parallel' || kind === 'spike') && !parentSampleId) throw new BadRequestException(`${QC_KINDS.find((k) => k.key === kind)?.label}必须指定母样`);
    let itemId: string | null = null;
    if (body?.itemId) {
      const it = this.db.get<any>('SELECT id FROM lims_item WHERE id = ?', String(body.itemId));
      if (!it) throw new BadRequestException('检测项目不存在');
      itemId = it.id;
    }
    const t = now();
    // 浏览器 datetime-local 给的是 2026-12-31T16:27，统一落成库里的"YYYY-MM-DD HH:MM:SS"
    const preparedAtRaw = String(body?.preparedAt ?? '').trim();
    const preparedAt = !preparedAtRaw ? t : /^[0-9]{4}-[0-9]{2}-[0-9]{2}T/.test(preparedAtRaw) ? `${preparedAtRaw.slice(0, 10)} ${preparedAtRaw.slice(11, 16)}:00` : preparedAtRaw;
    const id = `qcs-${randomUUID().slice(0, 8)}`;
    const code = this.nextNumberFor('qc_sample', 'QC');
    this.db.run(
      `INSERT INTO lims_qc_sample (id, tenant_id, code, entrust_id, parent_sample_id, item_id, kind, concentration, unit, prepared_by, prepared_at, status, note, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, TENANT, code, entrustId, parentSampleId, itemId, kind,
      String(body?.concentration ?? '').trim() || null, String(body?.unit ?? '').trim() || null,
      actor?.name ?? '-', preparedAt, 'prepared', String(body?.note ?? '').trim() || null, t,
    );
    this.audit('qc_sample', id, 'qc_sample.create', { code, entrustNo: entrust.no, kind, parentSampleId, itemId }, actor?.account ?? '-');
    return this.listQcSamples({ entrustId }).rows.find((r: any) => r.id === id);
  }

  voidQcSample(id: string, body: any, actor: { account?: string; name?: string }) {
    this.credential(actor.account);
    const row = this.db.get<any>('SELECT * FROM lims_qc_sample WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!row) throw new NotFoundException('QC 实物样不存在');
    if (row.status === 'void') throw new BadRequestException('该 QC 实物样已作废');
    const reason = String(body?.reason ?? '').trim();
    if (reason.length < 2) throw new BadRequestException('作废要写清原因');
    const t = now();
    this.db.run("UPDATE lims_qc_sample SET status = 'void', void_reason = ?, used_at = COALESCE(used_at, ?) WHERE tenant_id = ? AND id = ?", reason, t, TENANT, id);
    this.audit('qc_sample', id, 'qc_sample.void', { code: row.code, reason }, actor?.account ?? '-');
    return { id, status: 'void', reason };
  }

  /** 报告快照用：这张委托单的 QC 实物样及被质控记录引用的结果 */
  private qcSamplesOf(entrustId: string) {
    const rows = this.db.all<any>(
      `SELECT q.code, q.kind, q.concentration, q.unit, q.status, s.code AS parentCode, i.name AS itemName,
              (SELECT c.verdict FROM lims_qc c WHERE c.qc_sample_id = q.id AND c.tenant_id = q.tenant_id ORDER BY c.created_at DESC LIMIT 1) AS verdict
         FROM lims_qc_sample q
         LEFT JOIN lims_sample s ON s.id = q.parent_sample_id
         LEFT JOIN lims_item i ON i.id = q.item_id
        WHERE q.tenant_id = ? AND q.entrust_id = ? AND q.status <> 'void'
        ORDER BY q.created_at`,
      TENANT, entrustId,
    );
    return rows.map((r) => ({
      code: r.code, kind: r.kind, kindLabel: QC_KINDS.find((k) => k.key === r.kind)?.label ?? r.kind,
      concentration: r.concentration ?? null, unit: r.unit ?? null, parentCode: r.parentCode ?? null,
      itemName: r.itemName ?? null, verdict: r.verdict ?? null,
    }));
  }

  /* ── 报价明细：项目 × 单价 × 数量，总额回写委托金额 ───────────────── */

  quoteOf(entrustId: string) {
    const entrust = this.db.get<any>('SELECT id FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, entrustId);
    if (!entrust) throw new NotFoundException('任务单不存在');
    const rows = this.db.all<any>(
      `SELECT q.*, i.code AS itemCode FROM lims_quote_item q LEFT JOIN lims_item i ON i.id = q.item_id
        WHERE q.tenant_id = ? AND q.entrust_id = ? ORDER BY q.sort, q.rowid`,
      TENANT, entrustId,
    );
    const items = rows.map((r) => ({
      id: r.id, itemId: r.item_id ?? null, itemCode: r.itemCode ?? null, name: r.name, unit: r.unit ?? null,
      priceFen: Number(r.price_fen ?? 0), qty: Number(r.qty ?? 1), note: r.note ?? null,
      amountFen: Math.round(Number(r.price_fen ?? 0) * Number(r.qty ?? 1)),
    }));
    const totalFen = items.reduce((a, b) => a + b.amountFen, 0);
    return { items, totalFen, totalYuan: Math.round(totalFen) / 100, count: items.length };
  }

  saveQuote(entrustId: string, body: any, actor: { account?: string; name?: string }) {
    const existing = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, entrustId);
    if (!existing) throw new NotFoundException('任务单不存在');
    if (['pending_client', 'pending_lab', 'signed'].includes(existing.sign_status ?? 'none')) {
      throw new BadRequestException('该委托单已签署或签署中，报价已锁定；如需修改请先作废签署');
    }
    const list = Array.isArray(body?.items) ? body.items : [];
    if (!list.length) throw new BadRequestException('报价至少要有一行');
    if (list.length > 200) throw new BadRequestException('报价明细超过 200 行');
    const t = now();
    const rows = list.map((raw: any, idx: number) => {
      const name = String(raw?.name ?? '').trim();
      if (!name) throw new BadRequestException(`第 ${idx + 1} 行名称必填`);
      if (name.length > 60) throw new BadRequestException(`第 ${idx + 1} 行名称过长`);
      const priceFen = Math.round(Number(raw?.priceFen));
      if (!Number.isFinite(priceFen) || priceFen < 0 || priceFen > 1_000_000_000) throw new BadRequestException(`第 ${idx + 1} 行单价不合法`);
      const qty = Number(raw?.qty ?? 1);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 100000) throw new BadRequestException(`第 ${idx + 1} 行数量不合法`);
      let itemId: string | null = null;
      if (raw?.itemId) {
        const it = this.db.get<any>('SELECT id FROM lims_item WHERE id = ?', String(raw.itemId));
        if (!it) throw new BadRequestException(`第 ${idx + 1} 行检测项目不存在`);
        itemId = it.id;
      }
      return [`qi-${randomUUID().slice(0, 8)}`, TENANT, entrustId, itemId, name, String(raw?.unit ?? '').trim() || null, priceFen, qty, String(raw?.note ?? '').trim() || null, idx, t] as const;
    });
    const totalFen = rows.reduce((a: number, r: readonly unknown[]) => a + Math.round((r[6] as number) * (r[7] as number)), 0);
    this.db.transaction(() => {
      this.db.run('DELETE FROM lims_quote_item WHERE tenant_id = ? AND entrust_id = ?', TENANT, entrustId);
      for (const r of rows) {
        this.db.run(
          `INSERT INTO lims_quote_item (id, tenant_id, entrust_id, item_id, name, unit, price_fen, qty, note, sort, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          ...(r as unknown as unknown[]),
        );
      }
      this.db.run("UPDATE lims_entrust SET amount = ?, updated_at = ? WHERE tenant_id = ? AND id = ?", Math.round(totalFen) / 100, t, TENANT, entrustId);
    });
    this.audit('entrust', entrustId, 'entrust.quote', { count: rows.length, totalFen }, actor?.account ?? '-');
    return this.quoteOf(entrustId);
  }

  /** 四类规则集中在这里：阈值来自 QC_RULES，判定理由写成人话，别让客户猜 */
  private evaluateQc(kind: string, data: Record<string, unknown>, item: any): { metric: number; verdict: 'pass' | 'fail'; reason: string } {
    const unit = item.unit ?? '';
    const r2 = (n: number) => Math.round(n * 100) / 100;
    if (kind === 'blank') {
      const v = num(data.value);
      if (v === null) throw new BadRequestException('填一下空白样的测定值');
      const lod = num(item.lod);
      const estimated = lod === null;
      const threshold = estimated
        ? (num(item.limitValue) === null ? null : r2(Number(item.limitValue) * QC_RULES.blankLimitRatio))
        : lod;
      if (threshold === null) {
        throw new BadRequestException('这个项目既没维护检出限也没限值，空白样没有判定依据；先在静态数据里补检出限');
      }
      const pass = v <= Number(threshold);
      return {
        metric: v,
        verdict: pass ? 'pass' : 'fail',
        reason: `空白测定值 ${v}${unit} ${pass ? '≤' : '＞'} ${estimated ? '估算检出限' : '检出限'} ${threshold}${unit}${estimated ? '（按限值 1/10 估算，建议维护真实检出限）' : ''}${pass ? '' : '，本批次结果不可用'}`,
      };
    }
    if (kind === 'parallel') {
      const a = num(data.a); const b = num(data.b);
      if (a === null || b === null) throw new BadRequestException('平行样要填两次测定值');
      const mean = (a + b) / 2;
      if (mean === 0) throw new BadRequestException('两次平行值平均为 0，无法计算相对偏差；请核对数据');
      const rpd = r2((Math.abs(a - b) / Math.abs(mean)) * 100);
      const pass = rpd <= QC_RULES.parallelMaxRpd;
      return {
        metric: rpd,
        verdict: pass ? 'pass' : 'fail',
        reason: `平行测定 ${a} / ${b}${unit}，相对偏差 RPD ${rpd}% ${pass ? '≤' : '＞'} ${QC_RULES.parallelMaxRpd}%${pass ? '' : '，超差需复测'}`,
      };
    }
    if (kind === 'spike') {
      // 单点走老口径，多水平（低/中/高）一次性判：任一档超差即整条不通过
      const rawLevels = Array.isArray(data.levels) && data.levels.length
        ? (data.levels as any[])
        : [{ level: '单点', base: data.base, spiked: data.spiked, added: data.added }];
      const rows = rawLevels.map((lv, idx) => {
        const base = num(lv?.base); const spiked = num(lv?.spiked); const added = num(lv?.added);
        if (base === null || spiked === null || added === null) {
          throw new BadRequestException(`加标第 ${idx + 1} 档要填本底值、加标后测定值、加标量`);
        }
        if (added <= 0) throw new BadRequestException(`加标第 ${idx + 1} 档的加标量必须大于 0`);
        const recovery = r2(((spiked - base) / added) * 100);
        return {
          level: String(lv?.level ?? `第 ${idx + 1} 档`), base, spiked, added, recovery,
          pass: recovery >= QC_RULES.spikeLow && recovery <= QC_RULES.spikeHigh,
        };
      });
      const metric = r2(rows.reduce((acc, r) => acc + r.recovery, 0) / rows.length);
      const pass = rows.every((r) => r.pass);
      const brief = rows.map((r) => `${r.level} ${r.recovery}%${r.pass ? '' : '（超差）'}`).join('、');
      return {
        metric,
        verdict: pass ? 'pass' : 'fail',
        reason: `${rows.length > 1 ? `${rows.length} 个加标水平：` : ''}${brief}，合格区间 ${QC_RULES.spikeLow}–${QC_RULES.spikeHigh}%，平均回收率 ${metric}%${pass ? '' : '，方法回收异常需查加标量与基体效应'}`,
      };
    }
    // curve
    const r = num(data.r);
    if (r === null) throw new BadRequestException('填标准曲线的相关系数 r');
    if (r < 0 || r > 1) throw new BadRequestException('相关系数 r 的取值应在 0–1 之间');
    const pass = r >= QC_RULES.curveMinR;
    return {
      metric: r,
      verdict: pass ? 'pass' : 'fail',
      reason: `标准曲线相关系数 r = ${r} ${pass ? '≥' : '＜'} ${QC_RULES.curveMinR}${pass ? '' : '，曲线不可用，需重做'}`,
    };
  }

  // ── 标准曲线（多点拟合 → 启用 → 反算浓度） ───────────────────

  /** 曲线页的下拉与阈值：项目、拟合方式、判定口径一次给全，前端不再自己编 */
  curveMeta(perms: string[] = []) {
    const items = this.db.all<any>(
      `SELECT id, name, unit, decimals, lod, limit_op AS limitOp, limit_value AS limitValue, method_id AS methodId
         FROM lims_item WHERE tenant_id = ? ORDER BY sort, name`, TENANT,
    );
    const cnt = this.db.get<any>(
      `SELECT SUM(CASE WHEN status='active' THEN 1 ELSE 0 END) AS active,
              SUM(CASE WHEN status='draft' THEN 1 ELSE 0 END) AS draft,
              COUNT(*) AS total FROM lims_curve WHERE tenant_id = ?`, TENANT,
    );
    return {
      items: items.map((i) => ({
        id: i.id, name: i.name, unit: i.unit ?? '', decimals: i.decimals ?? 2,
        lod: i.lod, limitOp: i.limitOp, limitValue: i.limitValue,
        label: `${i.name}${i.unit ? `（${i.unit}）` : ''}`,
      })),
      fits: [
        { key: 'linear', label: '线性 y = ax + b', hint: '普通最小二乘，适用浓度跨度不大的常规项目' },
        { key: 'linear_1x', label: '1/x 加权线性', hint: '低浓度点权重更高，痕量项目用这个' },
      ],
      minPoints: 3,
      minR: QC_RULES.curveMinR,
      canManage: perms.includes('*') || perms.includes('lims:curve:manage'),
      summary: { total: cnt?.total ?? 0, active: cnt?.active ?? 0, draft: cnt?.draft ?? 0 },
    };
  }

  listCurves(q: { itemId?: string; status?: string; keyword?: string; limit?: string }) {
    const where = ['c.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.itemId) { where.push('c.item_id = ?'); params.push(q.itemId); }
    if (q.status) { where.push('c.status = ?'); params.push(q.status); }
    if (q.keyword) {
      where.push('(c.code LIKE ? OR c.name LIKE ? OR i.name LIKE ?)');
      const k = `%${q.keyword}%`; params.push(k, k, k);
    }
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 100));
    const rows = this.db.all<any>(
      `SELECT c.*, i.name AS itemName, i.unit AS itemUnit, i.decimals AS decimals
         FROM lims_curve c JOIN lims_item i ON i.id = c.item_id
        WHERE ${where.join(' AND ')}
        ORDER BY CASE c.status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, c.created_at DESC
        LIMIT ${limit}`, ...params,
    );
    const today = day();
    const mapped = rows.map((r) => this.curveRow(r, today));
    return {
      rows: mapped,
      summary: {
        total: mapped.length,
        active: mapped.filter((r) => r.status === 'active').length,
        draft: mapped.filter((r) => r.status === 'draft').length,
        retired: mapped.filter((r) => r.status === 'retired').length,
        expiring: mapped.filter((r) => r.daysLeft !== null && r.daysLeft >= 0 && r.daysLeft <= 30).length,
        expired: mapped.filter((r) => r.isExpired).length,
        lowR: mapped.filter((r) => Number(r.r) < QC_RULES.curveMinR).length,
      },
    };
  }

  /** 曲线引用的标准物质批次：必须存在、没过期、还有量；返回展示用的批号与试剂名 */
  private resolveCurveBatch(rawId: any): { id: string; batchNo: string; reagentName: string | null } | null {
    const batchId = String(rawId ?? '').trim();
    if (!batchId) return null;
    const row = this.db.get<any>(
      `SELECT b.id, b.batch_no, b.expire_at, b.qty_left, b.status, r.name AS reagent_name, r.status AS materialStatus
         FROM lims_reagent_batch b JOIN lims_reagent r ON r.id = b.reagent_id
        WHERE b.tenant_id = ? AND b.id = ?`, TENANT, batchId,
    );
    if (!row) throw new BadRequestException('所选试剂批次不存在');
    if (row.materialStatus === '停用') throw new BadRequestException('标准物料已停用');
    if (!['in_stock', 'in_use'].includes(String(row.status))) throw new BadRequestException(`批次 ${row.batch_no} 当前为「${row.status}」，不能用于配曲线`);
    if (Number(row.qty_left ?? 0) <= 0) throw new BadRequestException(`批次 ${row.batch_no} 已用完，请换新批次`);
    if (row.expire_at && row.expire_at < day()) throw new BadRequestException(`批次 ${row.batch_no} 已于 ${row.expire_at} 过期，不能用于配曲线`);
    return { id: String(row.id), batchNo: String(row.batch_no), reagentName: row.reagent_name ?? null };
  }

  private curveRow(r: any, today = day()) {
    const points = r.points ? JSON.parse(r.points) : [];
    const daysLeft = r.expires_at ? Math.round((new Date(`${r.expires_at}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime()) / 86400000) : null;
    return {
      id: r.id, code: r.code, name: r.name, itemId: r.item_id,
      itemName: r.itemName, itemUnit: r.itemUnit ?? r.unit ?? '', unit: r.unit ?? r.itemUnit ?? '',
      decimals: r.decimals ?? 2,
      pointCount: Array.isArray(points) ? points.length : 0,
      fit: r.fit, fitLabel: r.fit === 'linear_1x' ? '1/x 加权线性' : '线性',
      slope: r.slope, intercept: r.intercept, r: r.r, r2: r.r2, eq: r.eq,
      xMin: r.x_min, xMax: r.x_max,
      status: r.status,
      version: r.review_id ?? '', submittedBy:r.submitted_by, submittedAt:r.submitted_at, editedBy:r.edited_by,
      reviewedBy:r.reviewed_by, reviewedAt:r.reviewed_at, reviewNote:r.review_note,
      statusLabel: { draft: '草稿', pending: '待审核', active: '启用中', retired: '已停用' }[r.status as string] ?? r.status,
      instrument: r.instrument, reagentBatch: r.reagent_batch, reagentBatchId: r.reagent_batch_id, reagentName: r.reagent_name, operator: r.operator,
      preparedAt: r.prepared_at, expiresAt: r.expires_at, daysLeft,
      isExpired: !!(r.expires_at && r.expires_at < today),
      note: r.note, createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }

  curveDetail(id: string) {
    const row = this.db.get<any>(
      `SELECT c.*, i.name AS itemName, i.unit AS itemUnit, i.decimals AS decimals, i.lod AS lod
         FROM lims_curve c JOIN lims_item i ON i.id = c.item_id
        WHERE c.tenant_id = ? AND c.id = ?`, TENANT, id,
    );
    if (!row) throw new BadRequestException('标准曲线不存在');
    const base = this.curveRow(row);
    const points = row.points ? JSON.parse(row.points) : [];
    const fit = points.length >= 3 ? fitCurve(points, (row.fit as 'linear' | 'linear_1x') ?? 'linear') : null;
    return { ...base, points, residuals: fit?.residuals ?? [], canActivate: Number(row.r) >= QC_RULES.curveMinR && row.status === 'pending' };
  }

  createCurve(body: any, actor: any) {
    this.assertCurveEditor(actor);
    const itemId = String(body?.itemId ?? '').trim();
    const item = this.db.get<any>('SELECT * FROM lims_item WHERE tenant_id = ? AND id = ?', TENANT, itemId);
    if (!item) throw new BadRequestException('先选一个检测项目，曲线要挂在项目上');
    const fit = String(body?.fit ?? 'linear');
    if (!['linear', 'linear_1x'].includes(fit)) throw new BadRequestException('拟合方式只能是线性或 1/x 加权线性');
    const points = this.normalizeCurvePoints(body?.points);
    const res = fitCurve(points, fit as 'linear' | 'linear_1x');
    const t = now();
    const id = `cv-${randomUUID().slice(0, 8)}`;
    const code = this.nextNo('CUR');
    const name = String(body?.name ?? '').trim() || `${item.name} 标准曲线`;
    // 批号优先按批次台账选：选错/过期/用完的批次不能用来做曲线，否则曲线背后的"标准物质"没法追。
    const batch = this.resolveCurveBatch(body?.reagentBatchId);
    this.db.run(
      `INSERT INTO lims_curve (id, tenant_id, code, item_id, name, unit, points, fit, slope, intercept, r, r2, eq, x_min, x_max,
        status, instrument, reagent_batch, reagent_batch_id, reagent_name, operator, prepared_at, expires_at, note, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'draft',?,?,?,?,?,?,?,?,?,?,?)`,
      id, TENANT, code, itemId, name, item.unit ?? '', JSON.stringify(res.points), fit,
      res.slope, res.intercept, res.r, res.r2, res.eq, res.xMin, res.xMax,
      body?.instrument ? String(body.instrument) : null,
      batch ? `${batch.batchNo}${batch.reagentName ? ` ${batch.reagentName}` : ''}` : (body?.reagentBatch ? String(body.reagentBatch) : null),
      batch?.id ?? null,
      batch?.reagentName ?? null,
      body?.operator ? String(body.operator) : (actor?.name ?? null),
      body?.preparedAt ? String(body.preparedAt) : t.slice(0, 10),
      body?.expiresAt ? String(body.expiresAt) : null,
      body?.note ? String(body.note) : null,
      actor?.account ?? '-', t, t,
    );
    this.audit('curve', id, 'curve.create', {
      code, item: item.name, fit, points: res.points.length, slope: res.slope, intercept: res.intercept, r: res.r, eq: res.eq,
    }, actor?.account ?? '-');
    return this.curveDetail(id);
  }

  /** 只允许改草稿：启用中的曲线是"当时的尺子"，改了不及时的曲线就成两张皮了 */
  updateCurve(id: string, body: any, actor: any) {
    this.assertCurveEditor(actor);
    const row = this.db.get<any>('SELECT * FROM lims_curve WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!row) throw new BadRequestException('标准曲线不存在');
    if (row.status !== 'draft') throw new ConflictException('只有草稿允许修改');
    if (body?.version !== (row.review_id ?? '')) throw new ConflictException('草稿已变化，请重新打开');
    const itemId = body?.itemId ? String(body.itemId) : row.item_id;
    const item = this.db.get<any>('SELECT * FROM lims_item WHERE tenant_id = ? AND id = ?', TENANT, itemId);
    if (!item) throw new BadRequestException('检测项目不存在');
    const fit = body?.fit ? String(body.fit) : row.fit;
    if (!['linear', 'linear_1x'].includes(fit)) throw new BadRequestException('拟合方式只能是线性或 1/x 加权线性');
    const points = body?.points ? this.normalizeCurvePoints(body.points) : JSON.parse(row.points);
    const res = fitCurve(points, fit as 'linear' | 'linear_1x');
    const batch = this.resolveCurveBatch(body?.reagentBatchId);
    const t = now();
    this.db.run(
      `UPDATE lims_curve SET edited_by=?, review_id=?, item_id=?, name=?, unit=?, points=?, fit=?, slope=?, intercept=?, r=?, r2=?, eq=?, x_min=?, x_max=?,
        instrument=?, reagent_batch=?, reagent_batch_id=?, reagent_name=?, operator=?, prepared_at=?, expires_at=?, note=?, updated_at=?
        WHERE tenant_id=? AND id=?`,
      actor.account, randomUUID(), itemId,
      body?.name !== undefined ? String(body.name) : row.name,
      item.unit ?? '',
      JSON.stringify(res.points), fit, res.slope, res.intercept, res.r, res.r2, res.eq, res.xMin, res.xMax,
      body?.instrument !== undefined ? String(body.instrument) : row.instrument,
      batch ? `${batch.batchNo}${batch.reagentName ? ` ${batch.reagentName}` : ''}` : (body?.reagentBatch !== undefined ? String(body.reagentBatch) : row.reagent_batch),
      batch ? batch.id : (body?.reagentBatchId !== undefined ? (body.reagentBatchId ? String(body.reagentBatchId) : null) : row.reagent_batch_id),
      batch ? batch.reagentName : (body?.reagentBatchId !== undefined ? null : row.reagent_name),
      body?.operator !== undefined ? String(body.operator) : row.operator,
      body?.preparedAt !== undefined ? String(body.preparedAt) : row.prepared_at,
      body?.expiresAt !== undefined ? (body.expiresAt ? String(body.expiresAt) : null) : row.expires_at,
      body?.note !== undefined ? String(body.note) : row.note,
      t, TENANT, id,
    );
    this.audit('curve', id, 'curve.update', { code: row.code, r: res.r, eq: res.eq, points: res.points.length }, actor?.account ?? '-');
    return this.curveDetail(id);
  }

  private validateCurve(row: any) {
    if (!Number.isFinite(row.r) || row.r < QC_RULES.curveMinR || !(row.slope > 0)) {
      throw new BadRequestException('拟合未达标，不能提交或启用');
    }
    for (const date of [row.prepared_at, row.expires_at]) {
      if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0,10) !== date)) throw new BadRequestException('曲线日期无效');
    }
    if (row.prepared_at > day() || (row.expires_at && row.expires_at < day())) throw new BadRequestException('曲线尚未生效或已过期');
    this.resolveCurveBatch(row.reagent_batch_id);
  }

  reviewCurve(id: string, step: 'submit' | 'reject' | 'activate', body: any, actor: any) {
    this.assertCurveEditor(actor);
    return this.db.transaction(() => {
      const row = this.db.get<any>('SELECT * FROM lims_curve WHERE tenant_id=? AND id=?', TENANT, id);
      if (!row) throw new NotFoundException('标准曲线不存在');
      const t = now();
      if (step === 'submit') {
        if (row.status !== 'draft') throw new ConflictException('只有草稿能提交审核');
        if (body?.version !== (row.review_id ?? '')) throw new ConflictException('草稿已更新，请重新打开');
        this.validateCurve(row);
        const revision = randomUUID();
        this.db.run(`UPDATE lims_curve SET status='pending', review_id=?, submitted_by=?, submitted_at=?,
          reviewed_by=NULL, reviewed_at=NULL, review_note=NULL, updated_at=? WHERE tenant_id=? AND id=?`,
          revision, actor.account, t, t, TENANT, id);
        this.audit('curve',id,'curve.submit',{revision,code:row.code,eq:row.eq,r:row.r},actor.account);
      } else {
        if (row.status !== 'pending' || !row.review_id || body?.version !== row.review_id) {
          throw new ConflictException('待审核版本已变化，请重新打开');
        }
        if ([row.created_by,row.edited_by,row.submitted_by].includes(actor.account)) {
          throw new ForbiddenException('创建人、最后编辑人和提交人均不能审核这条曲线');
        }
        const note = String(body?.note ?? '').trim();
        if (!note || note.length > 500) throw new BadRequestException('请填写 1 至 500 字审核意见');
        const retired: string[] = [];
        if (step === 'activate') {
          this.validateCurve(row);
          const old = this.db.all<{id:string;code:string}>(
            "SELECT id,code FROM lims_curve WHERE tenant_id=? AND item_id=? AND status='active'", TENANT, row.item_id);
          for (const other of old) {
            this.db.run("UPDATE lims_curve SET status='retired',updated_at=? WHERE tenant_id=? AND id=?",t,TENANT,other.id);
            this.audit('curve',other.id,'curve.retire',{replacement:row.code},actor.account);
            retired.push(other.code);
          }
        }
        this.db.run('UPDATE lims_curve SET status=?,reviewed_by=?,reviewed_at=?,review_note=?,updated_at=? WHERE tenant_id=? AND id=?',
          step === 'activate' ? 'active' : 'draft',actor.account,t,note,t,TENANT,id);
        this.audit('curve',id,'curve.'+step,{code:row.code,revision:row.review_id,submittedBy:row.submitted_by,note,retired},actor.account);
      }
      return this.curveDetail(id);
    });
  }

  retireCurve(id: string, body: any, actor: any) {
    this.assertCurveEditor(actor);
    const row = this.db.get<any>('SELECT * FROM lims_curve WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!row) throw new BadRequestException('标准曲线不存在');
    if (row.status !== 'active') throw new BadRequestException('只有启用中的曲线需要停用');
    this.db.run(`UPDATE lims_curve SET status = 'retired', updated_at = ? WHERE tenant_id = ? AND id = ?`, now(), TENANT, id);
    this.audit('curve', id, 'curve.retire', { code: row.code, reason: body?.reason ?? '' }, actor?.account ?? '-');
    return this.curveDetail(id);
  }

  /** 用曲线把仪器响应反算成浓度：一线最常用的动作，必须给出是否落在曲线范围内 */
  applyCurve(id: string, body: any, actor: any) {
    const row = this.db.get<any>(
      `SELECT c.*, i.name AS itemName, i.decimals AS decimals, i.unit AS itemUnit
         FROM lims_curve c JOIN lims_item i ON i.id = c.item_id
        WHERE c.tenant_id = ? AND c.id = ?`, TENANT, id,
    );
    if (!row) throw new BadRequestException('标准曲线不存在');
    if (row.status !== 'active') throw new BadRequestException('只有启用中的曲线能做反算；草稿曲线请先启用');
    if (row.expires_at && row.expires_at < day()) throw new BadRequestException('标准曲线已过期');
    const raw = Array.isArray(body?.responses) ? body.responses : [body?.response];
    const responses: number[] = raw.map((v: unknown) => num(v)).filter((v: number | null): v is number => v !== null);
    if (!responses.length || responses.length !== raw.length || raw.some((v:unknown) =>
        typeof v !== 'number' && (typeof v !== 'string' || !v.trim()))) throw new BadRequestException('请输入有效的仪器响应值');
    if (Math.abs(Number(row.slope)) < 1e-12) throw new BadRequestException('曲线斜率为 0，无法反算');
    const dec = Number(row.decimals ?? 2);
    const unit = row.itemUnit ?? row.unit ?? '';
    const results = responses.map((y: number) => {
      const x = (y - Number(row.intercept)) / Number(row.slope);
      const concentration = Number(x.toFixed(dec));
      return {
        response: y, concentration,
        inRange: x >= Number(row.x_min) && x <= Number(row.x_max),
        belowZero: concentration < 0,
      };
    });
    this.audit('curve', id, 'curve.apply', { code: row.code, responses, results }, actor?.account ?? '-');
    const outCount = results.filter((item) => !item.inRange).length;
    return {
      curveCode: row.code, eq: row.eq, r: row.r, unit, decimals: dec,
      range: [row.x_min, row.x_max], results,
      notice: outCount ? `有 ${outCount} 个响应值反算后超出曲线范围 ${row.x_min}–${row.x_max}${unit}，需要稀释后重测` : '',
    };
  }

  private normalizeCurvePoints(input: unknown): CurvePoint[] {
    if (!Array.isArray(input)) throw new BadRequestException('曲线点要是数组：每行一个浓度和响应值');
    const pts = input
      .map((p: any, idx) => {
        const x = num(p?.x); const y = num(p?.y);
        if (x === null || y === null) return null;
        if (x < 0) throw new BadRequestException(`第 ${idx + 1} 个点浓度为负，请核对`);
        return { level: String(p?.level ?? `STD-${idx + 1}`), x, y } as CurvePoint;
      })
      .filter((p): p is CurvePoint => !!p);
    if (pts.length < 3) throw new BadRequestException('填完整的浓度点至少要 3 个（空行会被忽略）');
    const dup = pts.map((p) => p.x).filter((x, i, arr) => arr.indexOf(x) !== i);
    if (dup.length) throw new BadRequestException(`浓度 ${dup[0]} 出现了两次，同一浓度只能有一个点`);
    return pts.sort((a, b) => a.x - b.x);
  }

  private assertCurveEditor(actor: any) {
    const perms: string[] = actor?.perms ?? [];
    const ok = actor?.role === 'admin' || perms.includes('*') || perms.includes('lims:curve:manage');
    if (!ok) throw new ForbiddenException('标准曲线属于受控文件，只有质量负责人（lims:curve:manage）能新建、改点、启用和停用');
  }

  // ── 原始记录 / 附件 ──────────────────────────────────────────

  /** 附件目录跟着库走：库在哪，附件就在旁边，备份时一起打包 */
  private attachDir(): string {
    const dir = path.join(path.dirname(this.db.path), 'lims-attach');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  /** 存储适配层：默认本地；配了 S3 端点+密钥就镜像到对象存储 */
  private storeInst?: ObjectStore;
  private store(): ObjectStore {
    if (!this.storeInst) {
      this.storeInst = new ObjectStore({
        root: this.attachDir(),
        endpoint: process.env.SSAI_OBJECT_STORAGE_ENDPOINT,
        bucket: process.env.SSAI_OBJECT_STORAGE_BUCKET,
        accessKey: process.env.SSAI_OBJECT_STORAGE_KEY,
        secretKey: process.env.SSAI_OBJECT_STORAGE_SECRET,
        region: process.env.SSAI_OBJECT_STORAGE_REGION,
        prefix: process.env.SSAI_OBJECT_STORAGE_PREFIX,
      });
    }
    return this.storeInst;
  }

  listAttach(q: { entity?: string; entityId?: string }) {
    const entity = String(q.entity ?? 'task').trim();
    const entityId = String(q.entityId ?? '').trim();
    if (!entityId) throw new BadRequestException('要指定附件挂在哪个对象上（entityId）');
    const rows = this.db.all<any>(
      'SELECT * FROM lims_attach WHERE tenant_id = ? AND entity = ? AND entity_id = ? ORDER BY created_at DESC, rowid DESC',
      TENANT, entity, entityId,
    );
    return {
      rows: rows.map((r) => ({
        id: r.id, entity: r.entity, entityId: r.entity_id, name: r.name, mime: r.mime,
        size: r.size, sha256: r.sha256, note: r.note, uploader: r.uploader, createdAt: r.created_at,
      })),
    };
  }

  /**
   * 上传走"原始字节流"：前端 fetch 直接把 File 当 body POST 过来，不套 base64、不引 multer。
   * 好处是大文件不膨胀 33%，也不用给 express 调 body limit（octet-stream 不经 json 解析）。
   */
  createAttach(input: { entity?: string; entityId?: string; name?: string; mime?: string; note?: string; buf: Buffer },
    actor: { id?: string; account?: string; name?: string }) {
    const entity = String(input.entity ?? 'task').trim();
    if (!['task', 'report', 'sample', 'job'].includes(entity)) throw new BadRequestException('附件只能挂在检测任务、样品、派工单或报告上');
    const entityId = String(input.entityId ?? '').trim();
    if (!entityId) throw new BadRequestException('要指定附件挂在哪个对象上');
    const table = entity === 'task' ? 'lims_task' : entity === 'report' ? 'lims_report' : entity === 'job' ? 'lims_field_job' : 'lims_sample';
    const target = this.db.get<any>(`SELECT id FROM ${table} WHERE tenant_id = ? AND id = ?`, TENANT, entityId);
    if (!target) {
      const label = entity === 'task' ? '检测任务不存在' : entity === 'report' ? '报告不存在' : entity === 'job' ? '派工单不存在' : '样品不存在';
      throw new BadRequestException(label);
    }
    const name = String(input.name ?? '').trim();
    if (!name) throw new BadRequestException('文件要有名字');
    const buf = input.buf;
    if (!buf?.length) throw new BadRequestException('文件是空的');
    if (buf.length > 8 * 1024 * 1024) throw new BadRequestException('单个附件不能超过 8MB，大文件请先压缩或拆分');
    const mime = String(input.mime ?? 'application/octet-stream');
    const id = `att-${randomUUID().slice(0, 8)}`;
    const ext = (path.extname(name) || '').slice(0, 12).replace(/[^.\w]/g, '') || '';
    // 走存储适配层：本地照旧（同目录同名），配了 S3 会同时镜像一份
    this.store().put(`${id}${ext}`, buf);
    const digest = sha256(buf);
    const t = now();
    this.db.run(
      'INSERT INTO lims_attach (id, tenant_id, entity, entity_id, name, mime, size, sha256, note, uploader, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id, TENANT, entity, entityId, name, mime, buf.length, digest,
      String(input.note ?? '').trim() || null, actor?.name ?? '-', t,
    );
    this.audit(entity, entityId, 'attach.create', { name, size: buf.length, sha256: digest.slice(0, 16), uploader: actor?.name }, actor?.account ?? '-');
    return { id, name, size: buf.length, sha256: digest, createdAt: t };
  }

  /** 复核：重新读盘算哈希，跟库里那条比。文件被换过、被截断，这里立刻报不一致 */
  verifyAttach(id: string, actor: { id?: string; account?: string; name?: string }) {
    const row = this.db.get<any>('SELECT * FROM lims_attach WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!row) throw new NotFoundException('附件不存在');
    const dir = this.attachDir();
    const hit = fs.readdirSync(dir).find((f) => f.startsWith(row.id));
    const buf = hit ? this.store().get(hit) : null;
    if (!buf) {
      this.audit(row.entity, row.entity_id, 'attach.verify', { name: row.name, ok: false, why: '文件缺失' }, actor?.account ?? '-');
      return { id, ok: false, actual: null, expected: row.sha256, reason: '文件在磁盘上找不到了' };
    }
    const actual = sha256(buf);
    const ok = actual === row.sha256;
    this.audit(row.entity, row.entity_id, 'attach.verify', { name: row.name, ok, actual: actual.slice(0, 16) }, actor?.account ?? '-');
    return { id, ok, actual, expected: row.sha256, size: buf.length, reason: ok ? '字节一致，未被改动' : '内容与登记时的哈希不一致' };
  }

  /** 预览/下载用：直接给二进制，前端 img/src 或 a/href 打开 */
  readAttach(id: string): { buf: Buffer; mime: string; name: string } {
    const row = this.db.get<any>('SELECT * FROM lims_attach WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!row) throw new NotFoundException('附件不存在');
    const dir = this.attachDir();
    const hit = fs.readdirSync(dir).find((f) => f.startsWith(row.id));
    const buf = hit ? this.store().get(hit) : null;
    if (!buf) throw new NotFoundException('附件文件缺失');
    return { buf, mime: row.mime || 'application/octet-stream', name: row.name };
  }

  // ── 报告 ────────────────────────────────────────────────────

  /**
   * 生成报告 = 把任务单下的样品与结果"拍平"成快照。
   *
   * 为什么必须冻结：客户拿到的报告是纸/PDF，它描述的是"签发那一刻的数据"。
   * 如果报告页每次实时去查任务表，等哪天真走了变更申请，老报告会跟着变——
   * 那客户手里的那份就对不上了。所以 snapshot 存 JSON，签发后不再回查。
   */
  createReport(body: any, actor: { id?: string; account?: string; name?: string }) {
    const entrustId = String(body?.entrustId ?? '').trim();
    const entrust = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, entrustId);
    if (!entrust) throw new BadRequestException('任务单不存在');
    const tasks = this.db.all<any>(
      `SELECT t.*, s.code AS sampleCode, s.name AS sampleName, s.kind AS sampleKind,
              i.code AS itemCode, i.name AS itemName, i.unit AS itemUnit,
              i.limit_op AS limitOp, i.limit_value AS limitValue,
              m.code AS methodCode, m.name AS methodName,
              c.name AS categoryName, st.code AS standardCode
         FROM lims_task t
         JOIN lims_sample s ON s.id = t.sample_id
         JOIN lims_item i ON i.id = t.item_id
         LEFT JOIN lims_method m ON m.id = i.method_id
         LEFT JOIN lims_category c ON c.id = i.category_id
         LEFT JOIN lims_standard st ON st.id = c.standard_id
        WHERE t.entrust_id = ? ORDER BY s.code, i.sort`, entrustId,
    );
    if (!tasks.length) throw new BadRequestException('这个任务单下没有检测任务');
    // 一张单只能有一份有效报告：再出就是"修订版"，得先把旧的作废，否则客户手里会同时有两份内容不同的正式报告
    const exist = this.db.get<any>(
      "SELECT no, status FROM lims_report WHERE tenant_id = ? AND entrust_id = ? AND status <> 'void' ORDER BY created_at DESC LIMIT 1",
      TENANT, entrustId,
    );
    if (exist) {
      throw new BadRequestException(`这张单已经有报告 ${exist.no}（${exist.status === 'approved' ? '已签发' : '在签'}），同一张单不能出第二份；要重出先作废旧报告`);
    }
    // 质控不过 -> 数据不可用 -> 不许出报告。这条比"批准"更硬：批准是人对了，质控是数对了。
    // 先查质控再查批准：数据本身不成立的话，讨论"谁批的"没有意义。
    // 判定按"同任务同类型最新一条"算，超差复测后补的通过记录可以把这条挡住。
    const blocked = this.qcSummary(entrustId).fails;
    if (blocked.length) throw new BadRequestException(`有 ${blocked.length} 条质控未通过或复测未完成复核（${blocked[0].sampleCode}/${blocked[0].itemName}），不能出报告`);
    const notApproved = tasks.filter((t) => t.status !== 'approved');
    if (notApproved.length) {
      throw new BadRequestException(
        `还有 ${notApproved.length} 条检测任务未批准（${notApproved.slice(0, 3).map((t) => `${t.sampleCode}/${t.itemName}`).join('、')}${notApproved.length > 3 ? ' 等' : ''}），报告不能先于数据签发`,
      );
    }
    for (const task of tasks) {
      if (!task.retest_json) continue;
      const record = JSON.parse(task.retest_json);
      if (!['confirmed','rejected'].includes(record.status)) throw new BadRequestException('存在未完成的超标复检，暂不能出报告');
      task.retest = record;
      // 只调整报告快照的副本，不回写原始签名任务。
      if (record.status === 'confirmed' && record.choice === 'retest') {
        task.result = record.measurement.result;
        task.judge = record.measurement.judge;
        task.analyst = record.measurement.account;
        task.itemUnit = record.measurement.unit;
        task.curve_source = null;
      }
    }
    const sampleMap = new Map<string, any>();
    for (const t of tasks) {
      if (!sampleMap.has(t.sample_id)) {
        sampleMap.set(t.sample_id, { sampleId: t.sample_id, code: t.sampleCode, name: t.sampleName, kind: t.sampleKind, rows: [] });
      }
      sampleMap.get(t.sample_id).rows.push({
        itemCode: t.itemCode, itemName: t.itemName, methodCode: t.methodCode, methodName: t.methodName,
        unit: t.itemUnit, limitOp: t.limitOp, limitValue: t.limitValue,
        resources:t.resource_snapshot ? JSON.parse(t.resource_snapshot) : null, retest:t.retest, curveSource: t.curve_source ? JSON.parse(t.curve_source) : null, result: t.result, judge: t.judge, analyst: t.analyst,
      });
    }
    const pass = tasks.filter((t) => t.judge === 'pass').length;
    const fail = tasks.filter((t) => t.judge === 'fail').length;
    const na = tasks.length - pass - fail;
    // 质控结论也进快照：报告签发后，客户看到的"这批数据做过哪些质控"不能再变
    const qcAll = this.db.all<any>(
      `SELECT q.kind, q.metric, q.verdict, q.task_id FROM lims_qc q JOIN lims_task t ON t.id = q.task_id
        WHERE t.entrust_id = ? ORDER BY q.created_at DESC, q.rowid DESC`, entrustId,
    );
    const qcLatest = new Map<string, any>();
    for (const q of qcAll) {
      const key = `${q.task_id}|${q.kind}`;
      if (!qcLatest.has(key)) qcLatest.set(key, q);
    }
    const qcEffective = [...qcLatest.values()];
    const qcPass = qcEffective.filter((q) => q.verdict === 'pass').length;
    const qcFailCount = qcEffective.filter((q) => q.verdict === 'fail').length;
    const conclusion = `共检 ${tasks.length} 项：合格 ${pass} 项${fail ? `，超标 ${fail} 项` : ''}${na ? `，未判定 ${na} 项` : ''}。`
      + (fail ? '超标项见结果表，建议按合同约定启动复检或整改。' : na ? '存在未判定项目，详见结果表。' : '所检项目均符合所依据标准的限值要求。');
    const usage=tasks.flatMap(t=>[t.resource_snapshot ? JSON.parse(t.resource_snapshot) : null,
      ...(t.retest?.measurement ? [t.retest.measurement.resources] : [])]);
    const snapshot = {
      materialCosts:{costFen:usage.reduce((n,x)=>n+(x?.costFen??0),0),unpriced:usage.reduce((n,x)=>n+(x?.unpriced??0),0),
        missing:usage.filter(x=>!x?.materials?.length).length},
      entrustNo: entrust.no,
      client: entrust.client,
      contractNo: entrust.contract_no,
      bizType: entrust.biz_type,
      dueAt: entrust.due_at,
      categoryName: tasks[0].categoryName,
      standardCode: tasks[0].standardCode,
      samples: [...sampleMap.values()],
      stats: { total: tasks.length, pass, fail, na },
      qc: { total: qcEffective.length, pass: qcPass, fail: qcFailCount },
      qcSamples: this.qcSamplesOf(entrust.id),
      // 原始记录一起冻进快照：报告签发后，"当时附了哪些物证"不能再变
      attachments: this.db.all<any>(
        `SELECT a.name, a.sha256, a.size, a.created_at FROM lims_attach a
          WHERE a.tenant_id = ? AND a.entity = 'task' AND a.entity_id IN (${tasks.map(() => '?').join(',')})
          ORDER BY a.created_at`, TENANT, ...tasks.map((t) => t.id),
      ).map((a) => ({ name: a.name, sha256: a.sha256, size: a.size, createdAt: a.created_at })),
      // 采样照片也进快照：绿色那几行是"样品在客户现场长什么样"，报告被质疑时这是第一手物证
      samplePhotos: this.db.all<any>(
        `SELECT a.id, a.entity_id, a.name, a.mime, a.sha256, a.size, a.created_at FROM lims_attach a
          WHERE a.tenant_id = ? AND a.entity = 'sample' AND a.entity_id IN (${[...sampleMap.keys()].map(() => '?').join(',')})
          ORDER BY a.created_at`, TENANT, ...sampleMap.keys(),
      ).map((a) => ({ id: a.id, sampleId: a.entity_id, name: a.name, mime: a.mime, sha256: a.sha256, size: a.size, createdAt: a.created_at })),
      // 检测环境：出报告当天各点位的最近读数。超标的照样写进去，让客户看到"那天空调坏了"而不是藏起来
      env: (() => {
        const d = day();
        const pts = this.db.all<any>('SELECT * FROM lims_env_point WHERE tenant_id = ? AND status = \'on\' ORDER BY sort', TENANT);
        const list = pts.map((p) => {
          const r = this.db.get<any>(
            'SELECT * FROM lims_env_reading WHERE tenant_id = ? AND point_id = ? AND recorded_at <= ? ORDER BY recorded_at DESC LIMIT 1',
            TENANT, p.id, `${d} 23:59:59`,
          );
          return r ? {
            code: p.code, name: p.name, temp: r.temp, humidity: r.humidity, pressure: r.pressure,
            verdict: r.verdict, recordedAt: r.recorded_at,
            tempMin: p.temp_min, tempMax: p.temp_max, humMin: p.hum_min, humMax: p.hum_max,
          } : null;
        }).filter(Boolean);
        const fail = this.db.get<any>(
          "SELECT COUNT(*) AS c FROM lims_env_reading WHERE tenant_id = ? AND verdict = 'fail' AND recorded_at LIKE ?",
          TENANT, `${d}%`,
        )?.c ?? 0;
        return { date: d, points: list, failToday: Number(fail) };
      })(),
    };
    const t = now();
    const no = this.nextNumberFor('report', 'BG');
    const id = `rpt-${randomUUID().slice(0, 8)}`;
    // 这张单历史上作废过报告 → 这一份是修订版，记下被替代的那一份，报告链才连得起来
    const prev = this.db.get<any>(
      "SELECT id, no FROM lims_report WHERE tenant_id = ? AND entrust_id = ? AND status = 'void' ORDER BY created_at DESC LIMIT 1",
      TENANT, entrustId,
    );
    this.db.run(
      'INSERT INTO lims_report (id, tenant_id, no, entrust_id, title, client, contract_no, category_name, standard_code, status, conclusion, note, snapshot, supersedes, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, TENANT, no, entrustId, `${entrust.client} 检测报告${prev ? '（修订版）' : ''}`, entrust.client, entrust.contract_no,
      snapshot.categoryName, snapshot.standardCode, 'draft', conclusion,
      String(body?.note ?? '').trim() || null, JSON.stringify(snapshot), prev?.id ?? null, actor?.name ?? '-', t, t,
    );
    this.audit('report', id, 'report.create', { no, entrustNo: entrust.no, client: entrust.client, total: tasks.length, fail, supersedes: prev?.no ?? null }, actor?.account ?? '-');
    return { id, no, conclusion, stats: snapshot.stats, supersedes: prev?.no ?? null };
  }

  private deliveryState(row:any) {
    const meta=JSON.parse(row.delivery_json || '{}');
    const state=row.status!=='approved'?'inactive':meta.receivedAt?'received':!meta.expiresAt?'open':
      meta.expiresAt<=Date.now()?'expired':'waiting';
    return {...meta,state};
  }

  private issuedReport(id:string) {
    const r=this.db.get<any>('SELECT * FROM lims_report WHERE tenant_id=? AND id=?',TENANT,id);
    if (!r) throw new NotFoundException('报告不存在');
    if (r.status!=='approved' || !this.verifyReport(r.no).valid) throw new ConflictException('仅有效的已签发报告可供领取');
    return r;
  }

  issueDelivery(id:string,body:any,actor:string) {
    const r=this.issuedReport(id);
    const previous=this.deliveryState(r);
    if (previous.state==='received') throw new ConflictException('客户已签收');
    if ((body?.version ?? null)!==(previous.version ?? null)) throw new ConflictException('链接已更新，请刷新');
    const recipient=String(body?.recipient ?? '').trim();
    if(!recipient || recipient.length>100) throw new BadRequestException('请登记收件单位或联系人');
    const token=randomUUID()+randomUUID();
    const meta={version:randomUUID(),recipient,createdAt:now(),expiresAt:Date.now()+7*86400000,by:actor};
    this.db.transaction(()=>{
      this.db.run('UPDATE lims_report SET delivery_json=?,delivery_key=? WHERE tenant_id=? AND id=?',
        JSON.stringify(meta),createHash('sha256').update(token).digest('hex'),TENANT,id);
      this.audit('report',id,'delivery.issue',meta,actor);
    });
    return {url:this.verifyUrl(r.no,sha1Full(r.snapshot).slice(0,16))+'&receipt='+token,expiresAt:meta.expiresAt};
  }

  revokeDelivery(id:string,body:any,actor:string) {
    const row=this.issuedReport(id);
    const current=this.deliveryState(row);
    if (current.state!=='waiting' || current.version!==body?.version) throw new ConflictException('领取状态已变化，请刷新');
    const version=randomUUID();
    this.db.transaction(()=>{
      this.db.run('UPDATE lims_report SET delivery_json=?,delivery_key=NULL WHERE tenant_id=? AND id=?',
        JSON.stringify({version}),TENANT,id);
      this.audit('report',id,'delivery.revoke',{version:current.version},actor);
    });
    return {ok:true};
  }

  private customerReport(no:string,token:unknown) {
    if(typeof token!=='string' || token.length!==72) throw new ForbiddenException('领取链接无效或已失效');
    const r=this.db.get<any>('SELECT * FROM lims_report WHERE tenant_id=? AND no=? AND delivery_key=?',
      TENANT,no,createHash('sha256').update(token).digest('hex'));
    if (!r || this.deliveryState(r).state!=='waiting') throw new ForbiddenException('领取链接无效或已失效');
    return this.issuedReport(r.id);
  }

  async officialPdf(id:string,actor:string,access?:{no:string;token:unknown}) {
    const row=access?this.customerReport(access.no,access.token):this.issuedReport(id);
    const detail=await this.reportDetail(row.id);
    const file=await reportPdf(detail);
    // 生成期间可能作废报告或换发领取链接，发送前重新核实。
    const current=access?this.customerReport(access.no,access.token):this.issuedReport(id);
    const meta=this.deliveryState(current);
    this.db.transaction(()=>{
      if (access) {
        meta.downloadedAt=now();
        this.db.run('UPDATE lims_report SET delivery_json=? WHERE tenant_id=? AND id=?',JSON.stringify(meta),TENANT,current.id);
      }
      this.audit('report',current.id,access?'delivery.download':'delivery.pdf',{version:meta.version,code:detail.verify.code},actor);
    });
    return {file,no:current.no};
  }

  receiveReport(no:string,body:any) {
    const row=this.customerReport(no,body?.token);
    const meta=this.deliveryState(row);
    const name=String(body?.name ?? '').trim();
    if (!meta.downloadedAt || !name || name.length>60 || body.agree!==true)
      throw new BadRequestException('请先下载报告，填写签收人并确认收到');
    meta.receivedAt=now();
    meta.receivedBy=name;
    this.db.transaction(()=>{
      this.db.run('UPDATE lims_report SET delivery_json=?,delivery_key=NULL WHERE tenant_id=? AND id=?',JSON.stringify(meta),TENANT,row.id);
      this.audit('report',row.id,'delivery.receipt',{version:meta.version,name},'客户签收');
    });
    return {receivedAt:meta.receivedAt};
  }

  recordPrint(id:string,actor:string) {
    const row=this.issuedReport(id);
    this.audit('report',row.id,'delivery.print',{no:row.no},actor);
    return {ok:true};
  }

  private revisionChanges(r:any) {
    if(!r.supersedes) return [];
    const old=this.db.get<any>('SELECT snapshot FROM lims_report WHERE tenant_id=? AND id=?',TENANT,r.supersedes);
    if(!old) return [];
    const index=(snapshot:string)=>{
      const map=new Map<string,string>();
      for(const sample of JSON.parse(snapshot).samples) for(const item of sample.rows) {
        map.set(sample.code+' / '+item.itemCode, [item.result,item.unit,item.judge==='pass'?'合格':item.judge==='fail'?'超标':'未判定',item.methodCode,item.limitOp,item.limitValue].filter(x=>x!=null).join(' '));
      }
      return map;
    };
    const before=index(old.snapshot),after=index(r.snapshot);
    return [...new Set([...before.keys(),...after.keys()])].filter(k=>before.get(k)!==after.get(k))
      .map(key=>({key,before:before.get(key)??'无',after:after.get(key)??'无'}));
  }

  listReports(q: { status?: string; keyword?: string; limit?: string }) {
    const where = ['r.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.status) { where.push('r.status = ?'); params.push(q.status); }
    if (q.keyword) {
      where.push('(r.no LIKE ? OR r.client LIKE ? OR r.contract_no LIKE ? OR e.no LIKE ?)');
      const k = `%${q.keyword}%`; params.push(k, k, k, k);
    }
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
    const rows = this.db.all<any>(
      `SELECT r.*, e.no AS entrustNo,
              (SELECT COUNT(*) FROM lims_sign g WHERE g.target_type = 'report' AND g.target_id = r.id) AS signCount,
              (SELECT g.signer_name FROM lims_sign g WHERE g.target_type = 'report' AND g.target_id = r.id ORDER BY g.signed_at DESC, g.rowid DESC LIMIT 1) AS lastSigner
         FROM lims_report r LEFT JOIN lims_entrust e ON e.id = r.entrust_id
        WHERE ${where.join(' AND ')}
        ORDER BY r.created_at DESC LIMIT ${limit}`, ...params,
    );
    return {
      rows: rows.map((r) => {
        const snap = JSON.parse(r.snapshot || '{}');
        const supersedesNo = r.supersedes ? (this.db.get<any>('SELECT no FROM lims_report WHERE id = ?', r.supersedes)?.no ?? null) : null;
        return {
          id: r.id, no: r.no, entrustId: r.entrust_id, entrustNo: r.entrustNo,
          title: r.title, client: r.client, contractNo: r.contract_no,
          categoryName: r.category_name, standardCode: r.standard_code,
          status: r.status, conclusion: r.conclusion, issuedAt: r.issued_at,
          createdAt: r.created_at, signCount: r.signCount, lastSigner: r.lastSigner,
          supersedes: r.supersedes ?? null,
          supersedesNo,
          voidedAt: r.voided_at ?? null, voidedBy: r.voided_by ?? null, voidReason: r.void_reason ?? null,
          deliveryState:this.deliveryState(r).state,
          stats: snap.stats ?? null,
        };
      }),
      labels: REPORT_STATUS_LABEL,
      steps: REPORT_STEPS,
    };
  }

  async reportDetail(id: string) {
    const r = this.db.get<any>('SELECT * FROM lims_report WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!r) throw new NotFoundException('报告不存在');
    const signs = this.signs(id, 'report').rows;
    const digest = sha1Full(r.snapshot);
    const code = digest.slice(0, 16).toUpperCase();
    const url = this.verifyUrl(r.no, code);
    return {
      id: r.id, no: r.no, entrustId: r.entrust_id, title: r.title, client: r.client,
      contractNo: r.contract_no, categoryName: r.category_name, standardCode: r.standard_code,
      status: r.status, conclusion: r.conclusion, note: r.note,
      issuedAt: r.issued_at, createdAt: r.created_at, createdBy: r.created_by,
      supersedes: r.supersedes ?? null,
      supersedesNo: r.supersedes ? (this.db.get<any>('SELECT no FROM lims_report WHERE id = ?', r.supersedes)?.no ?? null) : null,
      voidedAt: r.voided_at ?? null, voidedBy: r.voided_by ?? null, voidReason: r.void_reason ?? null,
      delivery:this.deliveryState(r),changes:this.revisionChanges(r),
      deliveryLog:this.db.all<any>(`SELECT action,actor,created_at AS at,detail FROM lims_audit
        WHERE tenant_id=? AND entity='report' AND entity_id=? AND action LIKE 'delivery.%' ORDER BY rowid DESC`,TENANT,id)
        .map(x=>({...x,detail:JSON.parse(x.detail)})),
      snapshot: JSON.parse(r.snapshot || '{}'),
      signs,
      labels: REPORT_STATUS_LABEL,
      steps: REPORT_STEPS,
      /** 纸面右下角的验真块：短码给人念，二维码给扫码，URL 给点不开二维码的邮件客户端 */
      verify: { code, digest: digest.slice(0, 16), url, qr: await this.qrDataUrl(url) },
      // 纸面上也要能看到"这份盖了机构章没有"，客户拿到纸第一眼就找得到
      seal: { provider: r.seal_provider ?? null, value: r.seal ?? null, at: r.issued_at ?? null },
    };
  }

  /**
   * 报告验真（对外，不需要登录）。
   *
   * 客户拿到 PDF 后扫码 → 打开验真页 → 服务端用"库里存的快照原文"重算摘要，
   * 和二维码里带的摘要比对：
   *  - 比对不一致 = 这份 PDF 的内容被改过（或者压根不是这里出的）
   *  - 状态已作废 = 内容真，但这份报告已经失效
   * 注意口径：这是"系统内可靠电子签名"的验真，不是 CA 证书验签；后接 CA 时在这里换实现即可。
   */
  verifyReport(no: string, d?: string) {
    const r = this.db.get<any>('SELECT * FROM lims_report WHERE tenant_id = ? AND no = ?', TENANT, String(no ?? '').trim());
    if (!r) {
      return { found: false, valid: false, reason: '报告编号不存在：请核对编号，或联系出具机构确认' };
    }
    const digest = sha1Full(r.snapshot).slice(0, 16);
    const claimed = String(d ?? '').trim().toUpperCase();
    const digestMatch = claimed ? claimed === digest.toUpperCase() : null;
    const signs = this.signs(r.id, 'report').rows.map((s) => ({
      step: s.step,
      label: REPORT_STEPS.find((x) => x.step === s.step)?.label ?? s.step,
      name: s.signerName,
      at: s.signedAt,
      hash: s.hash,
    }));
    const status = r.status as ReportStatus;
    const reasons: string[] = [];
    // 机构签章复核：库里三要素重算一遍，和签发时存的那条比
    let sealCheck: { provider: string; value: string | null; ok: boolean | null } = { provider: r.seal_provider ?? '', value: r.seal ?? null, ok: null };
    if (r.seal && r.issued_at) {
      const expect = sealOf(r.no, digest.slice(0, 16), r.issued_at);
      if (expect) sealCheck.ok = expect.value === r.seal;
      if (sealCheck.ok === false) reasons.push('机构签章校验不通过：签发时间或内容摘要与签章不符');
    }
    if (digestMatch === false) reasons.push('内容指纹与二维码不一致：这份文件被改动过，不是本系统签发的原件');
    if (status === 'void') reasons.push('这份报告已作废，内容仍可查，但不能再作为有效报告使用');
    if (status !== 'approved' && status !== 'void') reasons.push(`报告尚未签发（当前：${REPORT_STATUS_LABEL[status] ?? status}）`);
    if (!signs.length) reasons.push('没有签名记录：这份报告没走过签发流程');
    return {
      found: true,
      valid: reasons.length === 0,
      reasons,
      no: r.no,
      title: r.title,
      client: r.client,
      contractNo: r.contract_no,
      categoryName: r.category_name,
      standardCode: r.standard_code,
      status,
      statusLabel: REPORT_STATUS_LABEL[status] ?? status,
      issuedAt: r.issued_at,
      voidedAt: r.voided_at ?? null,
      voidReason: r.void_reason ?? null,
      supersedesNo: r.supersedes ? (this.db.get<any>('SELECT no FROM lims_report WHERE id = ?', r.supersedes)?.no ?? null) : null,
      conclusion: r.conclusion,
      digest,
      digestMatch,
      seal: sealCheck,
      signs,
      chainOk: this.signs(r.id, 'report').chainOk,
    };
  }

  /** 报告签名：与任务签名同一套规矩（重输密码 + 四眼 + 内容绑定），只是绑的是整份快照 */
  signReport(id: string, body: any, actor: { id?: string; account?: string; name?: string; perms?: string[] }) {
    const stepKey = String(body?.step ?? '');
    const rule = REPORT_STEPS.find((s) => s.step === stepKey);
    if (!rule) throw new BadRequestException('未知的报告签字步骤');
    const isAdmin = Array.isArray(actor?.perms) && actor!.perms!.includes('*');
    if (!isAdmin && actor?.perms && !actor.perms.includes(rule.perm)) {
      throw new ForbiddenException(`没有「${rule.label}」权限`);
    }
    const r = this.db.get<any>('SELECT * FROM lims_report WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!r) throw new NotFoundException('报告不存在');
    if (r.status !== rule.from) {
      throw new BadRequestException(`当前状态是「${REPORT_STATUS_LABEL[r.status as ReportStatus]}」，${rule.label}要求先到「${REPORT_STATUS_LABEL[rule.from]}」`);
    }
    const last = this.db.get<any>(
      "SELECT * FROM lims_sign WHERE target_type = 'report' AND target_id = ? ORDER BY signed_at DESC, rowid DESC LIMIT 1", id,
    );
    if (last && actor?.id && last.signer_id === actor.id) {
      const lastLabel = REPORT_STEPS.find((x) => x.step === last.step)?.label ?? last.step;
      throw new ForbiddenException(`「${lastLabel}」和「${rule.label}」不能由同一人签（四眼原则）`);
    }
    const password = String(body?.password ?? '');
    if (!password) throw new BadRequestException('签名需要重新输入登录密码');
    if (!actor?.account) throw new BadRequestException('会话信息不完整，请重新登录');
    if (!this.admin.verifyPassword(actor.account, password)) throw new BadRequestException('密码不正确，签名未生成');

    this.credential(actor.account);
    if (this.qcSummary(r.entrust_id).fail) throw new BadRequestException('质控未通过或复测待复核，暂停报告签批');
    const t = now();
    const payloadHash = sha1(JSON.stringify({ reportId: id, step: stepKey, snapshot: sha1(r.snapshot) }));
    const prevHash = last?.hash ?? '';
    const hash = sha1([prevHash, payloadHash, actor.id, t].join('|'));
    const image = this.signatureImage(actor.account);
    this.db.transaction(() => {
      this.db.run(
        'INSERT INTO lims_sign (id, tenant_id, target_type, target_id, step, signer_id, signer_account, signer_name, reason, payload_hash, prev_hash, hash, signed_at, signer_image) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        `sig-${randomUUID().slice(0, 8)}`, TENANT, 'report', id, stepKey, actor.id ?? '-', actor.account ?? '-',
        actor.name ?? '-', String(body?.reason ?? '').trim() || null, payloadHash, prevHash, hash, t, image,
      );
      const issuedAt = rule.to === 'approved' ? t : null;
      const seal = issuedAt ? sealOf(r.no, sha1Full(r.snapshot).slice(0, 16), issuedAt) : null;
      this.db.run(
        'UPDATE lims_report SET status = ?, issued_at = ?, updated_at = ?, seal = COALESCE(?, seal), seal_provider = COALESCE(?, seal_provider) WHERE id = ?',
        rule.to, issuedAt, t, seal?.value ?? null, seal?.provider ?? null, id,
      );
    });
    this.audit('report', id, `report.sign.${stepKey}`, { from: rule.from, to: rule.to, signer: actor.name, payloadHash }, actor?.account ?? '-');
    const sealed = this.db.get<any>('SELECT seal, seal_provider FROM lims_report WHERE id = ?', id);
    return { id, step: stepKey, status: rule.to, hash, seal: sealed?.seal ?? null, sealProvider: sealed?.seal_provider ?? null };
  }

  /**
   * 作废已签发的报告。
   *
   * 报告出纸之后只有两条路：作废重出，或者不改。绝不允许在原报告上改数——
   * 客户手上那一份和系统里那一份必须是同一份。所以作废单独一个动作：
   * 要写原因（进审计）、要重输密码（认人），作废后原报告只读保留，供追溯。
   */
  voidReport(id: string, body: any, actor: { id?: string; account?: string; name?: string; perms?: string[] }) {
    const isAdmin = Array.isArray(actor?.perms) && actor!.perms!.includes('*');
    if (!isAdmin && actor?.perms && !actor.perms.includes('lims:report:void')) {
      throw new ForbiddenException('没有「报告作废」权限');
    }
    const r = this.db.get<any>('SELECT * FROM lims_report WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!r) throw new NotFoundException('报告不存在');
    if (r.status === 'void') throw new BadRequestException('这份报告已经作废过了');
    if (r.status !== 'approved') {
      throw new BadRequestException(
        `只有已签发的报告需要作废；当前是「${REPORT_STATUS_LABEL[r.status as ReportStatus]}」，` +
        '还在流程里的话直接作废会留下一份没走完的报告，请先签完再作废',
      );
    }
    const reason = String(body?.reason ?? '').trim();
    if (reason.length < 4) throw new BadRequestException('作废要写清楚原因（至少 4 个字），这条会进审计');
    const password = String(body?.password ?? '');
    if (!password) throw new BadRequestException('作废需要重新输入登录密码');
    if (!actor?.account) throw new BadRequestException('会话信息不完整，请重新登录');
    if (!this.admin.verifyPassword(actor.account, password)) throw new BadRequestException('密码不正确，报告未作废');

    const t = now();
    this.db.run(
      "UPDATE lims_report SET status = 'void', voided_at = ?, voided_by = ?, void_reason = ?, updated_at = ? WHERE id = ?",
      t, actor.name ?? '-', reason, t, id,
    );
    this.audit('report', id, 'report.void', { no: r.no, reason, issuedAt: r.issued_at, by: actor.name }, actor?.account ?? '-');
    return { id, status: 'void', no: r.no, voidedAt: t, voidedBy: actor.name ?? '-', reason };
  }

  // ── 移动端：总览 / 扫码 / 采样 / 接样 ──────────────────────

  /**
   * 移动端首页：驾驶舱 + 样品生命线 + 我的待办，一次给齐。
   * 现场网络差，能少一次往返就少一次；离线时前端直接吃本地缓存。
   */
  mobileHome(perms: string[] = []) {
    const can = (p: string) => perms.includes('*') || perms.includes(p);
    const one = (sql: string) => Number(this.db.get<any>(sql, TENANT)?.c ?? 0);

    const kpi = {
      inLab: one("SELECT COUNT(*) AS c FROM lims_sample WHERE tenant_id = ? AND status IN ('received','stored','outbound')"),
      pendingReceive: one("SELECT COUNT(*) AS c FROM lims_sample WHERE tenant_id = ? AND status = 'sampled'"),
      pendingEnter: one(`SELECT COUNT(*) AS c FROM lims_task t JOIN lims_sample s ON s.id = t.sample_id
                          WHERE t.tenant_id = ? AND t.status = 'pending' AND s.received_at IS NOT NULL`),
      pendingCross: one("SELECT COUNT(*) AS c FROM lims_task WHERE tenant_id = ? AND status = 'entered'"),
      pendingReview: one("SELECT COUNT(*) AS c FROM lims_task WHERE tenant_id = ? AND status = 'crossed'"),
      pendingApprove: one("SELECT COUNT(*) AS c FROM lims_task WHERE tenant_id = ? AND status = 'reviewed'"),
      fail: one("SELECT COUNT(*) AS c FROM lims_task WHERE tenant_id = ? AND judge = 'fail'"),
      qcFail: this.qcSummary().fail,
      reportsPending: one("SELECT COUNT(*) AS c FROM lims_report WHERE tenant_id = ? AND status IN ('draft','checked','reviewed')"),
      reportsToday: one("SELECT COUNT(*) AS c FROM lims_report WHERE tenant_id = ? AND status = 'approved' AND substr(issued_at,1,10) = substr(datetime('now','localtime'),1,10)"),
    };

    // 样品生命线：现场采了没送、送了没接、接了没检、检完没出报告——四段一目了然
    const lifecycle = [
      { key: 'sampled', label: '待接样', count: kpi.pendingReceive },
      {
        key: 'testing',
        label: '待检测',
        count: one(`SELECT COUNT(DISTINCT s.id) AS c FROM lims_sample s
                      WHERE s.tenant_id = ? AND s.received_at IS NOT NULL AND s.status <> 'cancelled'
                        AND EXISTS (SELECT 1 FROM lims_task t WHERE t.sample_id = s.id AND t.status = 'pending')`),
      },
      {
        key: 'running',
        label: '检测中',
        count: one(`SELECT COUNT(DISTINCT s.id) AS c FROM lims_sample s
                      WHERE s.tenant_id = ? AND EXISTS (SELECT 1 FROM lims_task t WHERE t.sample_id = s.id
                        AND t.status IN ('entered','crossed','reviewed'))`),
      },
      {
        key: 'done',
        label: '已出结果',
        count: one(`SELECT COUNT(DISTINCT s.id) AS c FROM lims_sample s
                      WHERE s.tenant_id = ? AND EXISTS (SELECT 1 FROM lims_task t WHERE t.sample_id = s.id)
                        AND NOT EXISTS (SELECT 1 FROM lims_task t WHERE t.sample_id = s.id AND t.status <> 'approved')`),
      },
    ];

    // 待办按"我能不能做"给，不是把全库任务铺出来——手机上只该看到自己要动手的那几条
    const groups: Array<{ key: string; label: string; perm: string; status: string }> = [
      { key: 'enter', label: '待录入', perm: 'lims:task:enter', status: 'pending' },
      { key: 'cross', label: '待校核', perm: 'lims:task:cross', status: 'entered' },
      { key: 'review', label: '待审核', perm: 'lims:task:review', status: 'crossed' },
      { key: 'approve', label: '待批准', perm: 'lims:task:approve', status: 'reviewed' },
    ];
    const todos = groups
      .filter((g) => can(g.perm))
      .map((g) => {
        const rows = this.db.all<any>(
          `SELECT t.id, t.status, t.result, t.judge, t.updated_at AS updatedAt,
                  s.code AS sampleCode, s.name AS sampleName, s.received_at AS sampleReceivedAt,
                  e.no AS entrustNo, e.client, e.due_at AS dueAt,
                  i.name AS itemName, i.code AS itemCode, i.unit,
                  t.sample_id AS sampleId
             FROM lims_task t
             JOIN lims_sample s ON s.id = t.sample_id
             JOIN lims_entrust e ON e.id = t.entrust_id
             JOIN lims_item i ON i.id = t.item_id
            WHERE t.tenant_id = ? AND t.status = ?
              AND (? <> 'pending' OR s.received_at IS NOT NULL)
            ORDER BY COALESCE(e.due_at, '9999') ASC, t.updated_at ASC LIMIT 20`,
          TENANT, g.status, g.status,
        );
        return {
          key: g.key, label: g.label, status: g.status,
          count: Number(this.db.get<any>(
            `SELECT COUNT(*) AS c FROM lims_task t JOIN lims_sample s ON s.id = t.sample_id
              WHERE t.tenant_id = ? AND t.status = ? AND (? <> 'pending' OR s.received_at IS NOT NULL)`,
            TENANT, g.status, g.status,
          )?.c ?? 0),
          rows,
        };
      });

    const reports = this.db.all<any>(
      `SELECT r.id, r.no, r.status, r.conclusion, r.issued_at AS issuedAt, e.client
         FROM lims_report r JOIN lims_entrust e ON e.id = r.entrust_id
        WHERE r.tenant_id = ? AND r.status <> 'void' ORDER BY r.created_at DESC LIMIT 3`, TENANT,
    );
    // 手机上也要知道"我能签哪一步"：核/审/批在手机端各自只看到自己能做的那一段
    const limsPerms = perms.includes('*') ? ['*'] : perms.filter((x) => x.startsWith('lims:'));
    return { kpi, lifecycle, todos, reports, perms: limsPerms, serverTime: now() };
  }

  /**
   * 移动端"我的待录入/待校核…"列表（分页 + 搜索 + 单位选项）。
   *
   * 为什么不复用 mobileHome 里的 todos：首页是"一眼看全"，每组建 20 条是有意的，
   * 但录入页只给 20 条且不说"还有 51 条"，检测员干完这 20 条会以为活干完了。
   * 所以录入列表单独给：总数、翻页、按样品/单号/客户/项目搜，并且按权限门禁。
   */
  mobileTasks(q: { status?: string; keyword?: string; limit?: string; offset?: string }, perms: string[] = []) {
    const can = (p: string) => perms.includes('*') || perms.includes(p);
    const status = q.status || 'pending';
    const gate: Record<string, string> = {
      pending: 'lims:task:enter', entered: 'lims:task:cross',
      crossed: 'lims:task:review', reviewed: 'lims:task:approve',
    };
    const perm = gate[status];
    if (!perm) throw new BadRequestException('这个状态没有移动端列表');
    if (!can(perm)) throw new ForbiddenException('你的角色没有这一步的权限');

    const where = ['t.tenant_id = ?', 't.status = ?'];
    const params: unknown[] = [TENANT, status];
    // 与首页同一口径：待录入必须样品已接样，没接样的样品不该出现在手机上"能填"的列表里
    if (status === 'pending') where.push('s.received_at IS NOT NULL');
    if (q.keyword) {
      where.push('(s.code LIKE ? OR e.no LIKE ? OR e.client LIKE ? OR i.name LIKE ?)');
      const k = `%${q.keyword}%`; params.push(k, k, k, k);
    }

    const from = `FROM lims_task t
      JOIN lims_sample s ON s.id = t.sample_id
      JOIN lims_entrust e ON e.id = t.entrust_id
      JOIN lims_item i ON i.id = t.item_id
     WHERE ${where.join(' AND ')}`;
    const total = Number(this.db.get<any>(`SELECT COUNT(*) AS c ${from}`, ...params)?.c ?? 0);
    const limit = Math.min(50, Math.max(1, Number(q.limit) || 20));
    const offset = Math.max(0, Number(q.offset) || 0);
    const rows = this.db.all<any>(
      `SELECT t.id, t.status, t.result, t.judge, t.updated_at AS updatedAt,
              s.id AS sampleId, s.code AS sampleCode, s.name AS sampleName, s.received_at AS sampleReceivedAt,
              e.no AS entrustNo, e.client, e.due_at AS dueAt,
              i.name AS itemName, i.code AS itemCode, i.unit,
              i.limit_op AS limitOp, i.limit_value AS limitValue, i.decimals,
              (SELECT g.signer_name FROM lims_sign g WHERE g.target_type = 'task' AND g.target_id = t.id
                ORDER BY g.signed_at DESC, g.rowid DESC LIMIT 1) AS lastSigner,
              (SELECT g.step FROM lims_sign g WHERE g.target_type = 'task' AND g.target_id = t.id
                ORDER BY g.signed_at DESC, g.rowid DESC LIMIT 1) AS lastStep,
              (SELECT g.signer_id FROM lims_sign g WHERE g.target_type = 'task' AND g.target_id = t.id
                ORDER BY g.signed_at DESC, g.rowid DESC LIMIT 1) AS lastSignerId
         ${from}
       ORDER BY COALESCE(e.due_at, '9999') ASC, s.code, i.sort
       LIMIT ${limit} OFFSET ${offset}`, ...params,
    ).map((r: any) => ({
      ...r,
      // 手机上不让人记"μ"和"u"的区别：能换算到项目单位的都列出来，选错量纲服务端会拦
      unitOptions: this.unitOptionsFor(r.unit),
    }));
    return { rows, total, limit, offset, status, hasMore: offset + rows.length < total };
  }

  /** 项目单位 → 可接受的输入单位（含自身），来自 UNIT_CONVERSIONS 白名单 */
  private unitOptionsFor(unit: string): string[] {
    if (!unit) return [];
    const from = UNIT_CONVERSIONS.filter((c) => c.to === unit).map((c) => c.from);
    return [unit, ...from.filter((u) => u !== unit)];
  }

  /** 样品卡片：扫码/点开都走它，字段和移动端一屏对得上 */
  private sampleCard(sampleId: string) {
    const s = this.db.get<any>(
      `SELECT s.*, e.review_status AS reviewStatus, e.no AS entrustNo, e.client, e.biz_type AS bizType, e.preservation AS entrustPreservation,
              c.name AS categoryName
         FROM lims_sample s JOIN lims_entrust e ON e.id = s.entrust_id
         LEFT JOIN lims_category c ON c.id = s.category_id
        WHERE s.tenant_id = ? AND s.id = ?`, TENANT, sampleId,
    );
    if (!s) throw new NotFoundException('样品不存在');
    const tasks = this.db.all<any>(
      `SELECT t.id, t.status, t.result, t.judge, t.updated_at AS updatedAt,
              i.code AS itemCode, i.name AS itemName, i.unit, i.limit_op AS limitOp, i.limit_value AS limitValue
         FROM lims_task t JOIN lims_item i ON i.id = t.item_id
        WHERE t.sample_id = ? ORDER BY i.sort, i.code`, sampleId,
    );
    return {
      id: s.id, code: s.code, name: s.name, status: s.status, kind: s.kind, cond: s.cond,
      createdAt: s.created_at, receivedAt: s.received_at, receivedBy: s.received_by,
      receivedLat: s.received_lat, receivedLng: s.received_lng,
      collectedAt: s.collected_at, collectedBy: s.collected_by,
      collectedLat: s.collected_lat, collectedLng: s.collected_lng, collectedAddr: s.collected_addr,
      receiveNote: s.receive_note, reviewStatus:s.reviewStatus ?? 'approved', fieldNote: s.field_note,
      container: s.container ?? null, amountText: s.amount_text ?? null, location: s.location ?? null,
      anomaly: s.anomaly ?? null, preservation: s.preservation ?? s.entrustPreservation ?? null,
      storedAt: s.stored_at ?? null, storedBy: s.stored_by ?? null,
      holder: s.holder ?? null, holderId: s.holder_id ?? null, outAt: s.out_at ?? null, dueBackAt: s.due_back_at ?? null,
      returnedAt: s.returned_at ?? null, disposedAt: s.disposed_at ?? null, disposeMethod: s.dispose_method ?? null, disposeDocId: s.dispose_doc_id ?? null, retention:this.retentionInfo(s.retention_json,s.status),
      categoryName: s.categoryName,
      entrust: { id: s.entrust_id, no: s.entrustNo, client: s.client, bizType: s.bizType },
      tasks,
    };
  }

  /**
   * 扫码解析：样品码 / 委托单号 都能认。
   * 现场贴的就是样品码，扫到只回一张卡，不做"猜你要干嘛"。
   */
  scan(code: string) {
    const raw = String(code ?? '').trim().toUpperCase().replace(/\s+/g, '');
    if (!raw) throw new BadRequestException('扫码内容为空');
    const s = this.db.get<any>('SELECT id FROM lims_sample WHERE tenant_id = ? AND UPPER(code) = ?', TENANT, raw);
    if (s) return { kind: 'sample', sample: this.sampleCard(s.id) };
    const e = this.db.get<any>('SELECT id FROM lims_entrust WHERE tenant_id = ? AND UPPER(no) = ?', TENANT, raw);
    if (e) {
      const samples = this.db.all<any>('SELECT id FROM lims_sample WHERE entrust_id = ? ORDER BY code', e.id)
        .map((x) => this.sampleCard(x.id));
      return { kind: 'entrust', entrust: { id: e.id, no: raw }, samples };
    }
    const r = this.db.get<any>("SELECT id FROM lims_report WHERE tenant_id = ? AND UPPER(no) = ? AND status <> 'void'", TENANT, raw);
    if (r) return { kind: 'report', report: { id: r.id, no: raw } };
    return { kind: 'none', hint: `没找到「${raw}」：确认贴的是样品码（YP 开头）或委托单号（WT 开头）` };
  }

  /** 现场采样留痕：GPS 是"确实到过现场"的最低成本证据，采不到就明确记 null，不编坐标 */
  private samplePosition(body:any) {
    const lat = body?.lat == null ? null : Number(body.lat);
    const lng = body?.lng == null ? null : Number(body.lng);
    if ((lat===null)!==(lng===null) || (lat!==null && lng!==null &&
        (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat)>90 || Math.abs(lng)>180 ||
        !String(body.lat).trim() || !String(body.lng).trim()))) throw new BadRequestException('经纬度必须成对且在有效范围内');
    return {lat,lng};
  }

  collectSample(sampleId: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const card = this.sampleCard(sampleId);
    if (card.status !== 'sampled') throw new BadRequestException(`样品当前是「${card.status}」，只有待接样的样品能补采采样信息`);
    this.assertEntrustApprovedForSampling({no:card.entrust.no,review_status:card.reviewStatus},'采样登记');
    if (card.collectedAt) throw new ConflictException('已有采样记录，不能覆盖');
    const {lat,lng} = this.samplePosition(body);
    const t = body?.takenAt ? String(body.takenAt).replace('T',' ') : now();
    const stamp = Date.parse(t.replace(' ','T')+'+08:00');
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(t) || !Number.isFinite(stamp) ||
        new Date(stamp+28800000).toISOString().slice(0,19).replace('T',' ') !== t || t > now())
      throw new BadRequestException('采样时间无效或晚于当前时间');
    this.db.run(
      `UPDATE lims_sample SET collected_at = ?, collected_by = ?, collected_lat = ?, collected_lng = ?,
              collected_addr = ?, field_note = ? WHERE tenant_id = ? AND id = ?`,
      t, actor?.name ?? '-', lat, lng, String(body?.addr ?? '').trim() || null, String(body?.note ?? '').trim() || null, TENANT, sampleId,
    );
    this.audit('sample', sampleId, 'sample.collect', { at: t, lat, lng, addr: body?.addr ?? null, note:body?.note ?? null, by: actor?.name }, actor?.account ?? '-');
    return this.sampleCard(sampleId);
  }

  /**
   * 接样确认：现场采的样品到了实验室，扫一下就入库。
   * 它是"样品到底进没进实验室"的唯一凭证，也是录结果的前置条件。
   */
  receiveSample(sampleId: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const card = this.sampleCard(sampleId);
    if (card.status !== 'sampled') throw new BadRequestException(`样品当前是「${card.status}」，不需要重复接样`);
    this.assertEntrustApprovedForSampling({no:card.entrust.no,review_status:card.reviewStatus},'接样');
    if (!card.collectedAt || !card.collectedBy) throw new BadRequestException('请先完成现场采样登记');
    if (card.collectedAt > now()) throw new BadRequestException('采样时间晚于接样时间');
    const {lat,lng} = this.samplePosition(body);
    const cond = String(body?.cond ?? 'normal').trim();
    if (!['normal', 'cold', 'frozen', 'damaged', 'leak', 'insufficient', 'label_missing'].includes(cond)) {
      throw new BadRequestException('样品状态/运输条件取值不合法');
    }
    const cleanText = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 1000) || null : null);
    const preservation = cleanText(body?.preservation);
    const container = cleanText(body?.container);
    const amountText = cleanText(body?.amountText ?? body?.amount_text);
    const anomaly = cleanText(body?.anomaly);
    const fieldNote = cleanText(body?.note ?? body?.fieldNote);
    const t = now();
    this.db.run(
      `UPDATE lims_sample SET status = 'received', received_at = ?, received_by = ?, received_lat = ?, received_lng = ?,
              cond = ?, preservation = COALESCE(?, preservation), container = COALESCE(?, container),
              amount_text = COALESCE(?, amount_text), anomaly = COALESCE(?, anomaly),
              receive_note = ?
        WHERE tenant_id = ? AND id = ?`,
      t, actor?.name ?? '-', lat, lng, cond, preservation, container, amountText, anomaly, fieldNote, TENANT, sampleId,
    );
    this.audit('sample', sampleId, 'sample.receive', {
      at: t, lat, lng, cond, preservation, container, amountText, anomaly, note: fieldNote,
      by: actor?.name, collectedAt: card.collectedAt,
    }, actor?.account ?? '-');
    return this.sampleCard(sampleId);
  }

  /** 样品二维码：贴标签用，扫出来就是样品码本身（不是链接，换域名也不失效） */
  async sampleQrSvg(sampleId: string) {
    const card = this.sampleCard(sampleId);
    const svg = await QRCode.toString(card.code, { type: 'svg', margin: 1, width: 240, errorCorrectionLevel: 'M' });
    return { code: card.code, svg };
  }

  // ── 检测环境监控 ────────────────────────────────────────────

  // 三种流程统一保存追加式履历。版本由最后一条操作 ID 表示，拒绝重复提交和过期表单。
  operationHistory(kind: string, id: string) {
    return this.db.all<{id:string; action:string; note:string; actor:string; at:string; qty:number|null; evidence:string|null}>(
      `SELECT id, action, note, actor, created_at AS at, qty, evidence FROM lims_operation
        WHERE tenant_id=? AND kind=? AND target=? ORDER BY rowid DESC`, TENANT, kind, id);
  }

  recordOperation(kind: string, id: string, body: any, actor: { account?: string; role?: string; perms?: string[] }) {
    const account = actor.account;
    if (!account) throw new ForbiddenException('需要实名账号');
    const action = String(body?.action ?? '');
    const note = String(body?.note ?? '').trim();
    if (!note || note.length > 500) throw new BadRequestException('请填写 1 至 500 字操作说明');
    return this.db.transaction(() => {
      const last = this.operationHistory(kind, id)[0];
      if (body?.version !== (last?.id ?? '')) throw new ConflictException('记录已更新，请关闭后重新打开');
      let evidence = '';
      let readingMark: number | null = null;
      let qty: number | null = null;
      const at = now();
      if (kind === 'equipment') {
        const eq = this.db.get<any>('SELECT * FROM lims_equipment WHERE tenant_id=? AND id=?', TENANT, id);
        if (!eq) throw new NotFoundException('设备不存在');
        if (eq.status === '报废') throw new BadRequestException('报废设备不能操作');
        if (action === 'use') {
          if (eq.status !== '在用' || !eq.calibrate_due || eq.calibrate_due < day() || (eq.verify_due && eq.verify_due < day())) {
            throw new BadRequestException('请检查在用状态、校准有效期和期间核查期限');
          }
          evidence = '操作时校准有效期至 ' + eq.calibrate_due;
        } else if (action === 'repair' || action === 'restore') {
          if (action === 'repair' ? eq.status === '维修' : eq.status !== '维修') throw new ConflictException('设备状态已改变');
          const status = action === 'repair' ? '维修' : '在用';
          this.db.run('UPDATE lims_equipment SET status=?, updated_at=? WHERE tenant_id=? AND id=?', status, at, TENANT, id);
          evidence = eq.status + ' → ' + status;
        } else if (action === 'calibrate' || action === 'verify') {
          const due = String(body.due ?? '');
          if (!/^\d{4}-\d\d-\d\d$/.test(due) || !Number.isFinite(Date.parse(due)) ||
              new Date(due).toISOString().slice(0,10) !== due || due <= day()) throw new BadRequestException('下次到期日必须是未来的有效日期');
          if (action === 'calibrate') {
            const org = String(body.org ?? '').trim();
            if (!org || org.length > 100) throw new BadRequestException('请填写校准机构');
            this.db.run('UPDATE lims_equipment SET calibrate_org=?, calibrate_date=?, calibrate_due=?, updated_at=? WHERE tenant_id=? AND id=?',
              org, day(), due, at, TENANT, id);
            evidence = org + ' · 校准有效期至 ' + due;
          } else {
            this.db.run('UPDATE lims_equipment SET verify_due=?, updated_at=? WHERE tenant_id=? AND id=?', due, at, TENANT, id);
            evidence = '下次核查 ' + due;
          }
        } else throw new BadRequestException('设备操作无效');
      } else if (kind === 'returns' && action === 'return') {
        if (this.db.get(`SELECT 1 FROM lims_reagent_use u JOIN lims_task t ON t.id=u.task_id AND t.tenant_id=u.tenant_id
          WHERE u.tenant_id=? AND u.id=? AND t.status<>'pending' AND NOT (u.retest_id IS NOT NULL AND
          json_extract(t.retest_json,'$.id') IS u.retest_id AND json_extract(t.retest_json,'$.status') IS 'assigned')`,TENANT,id)) throw new ConflictException('任务已录入，使用记录已冻结');
        const row = this.db.get<any>(`SELECT u.qty, b.*, r.status AS material_status FROM lims_reagent_use u
          JOIN lims_reagent_batch b ON b.id=u.batch_id AND b.tenant_id=u.tenant_id
          JOIN lims_reagent r ON r.id=u.reagent_id AND r.tenant_id=u.tenant_id
          WHERE u.tenant_id=? AND u.id=?`, TENANT, id);
        if (!row) throw new NotFoundException('领用流水不存在');
        if (!['in_stock','depleted'].includes(row.status) || row.material_status === '停用' || (row.expire_at && row.expire_at < day())) {
          throw new BadRequestException('停用、过期、隔离或报废的批次不能退回可用库存');
        }
        qty = this.stockQuantity(body.qty);
        const returned = this.db.get<{n:number}>("SELECT COALESCE(SUM(qty),0) AS n FROM lims_operation WHERE tenant_id=? AND kind='returns' AND target=?", TENANT, id)!.n;
        const left = Math.round((row.qty_left + qty) * 1000) / 1000;
        if (Math.round((qty + returned)*1000) > Math.round(row.qty*1000) || left > row.qty_in) throw new BadRequestException('退库量超过该笔可退数量');
        this.db.run("UPDATE lims_reagent_batch SET qty_left=?, status='in_stock', updated_at=? WHERE tenant_id=? AND id=?", left, at, TENANT, row.id);
        evidence = row.batch_no + ' · 退库后库存 ' + left + ' ' + row.unit;
      } else if (kind === 'alarms') {
        const alarm = this.db.get<any>("SELECT * FROM lims_env_reading WHERE tenant_id=? AND id=? AND verdict='fail'", TENANT, id);
        if (!alarm) throw new NotFoundException('超标记录不存在');
        if (action === 'correct') {
          // 记录提交整改时的读数边界，防止同一秒内的旧数据被当作复测。
          readingMark = this.db.get<{n:number}>('SELECT MAX(rowid) AS n FROM lims_env_reading WHERE tenant_id=? AND point_id=?', TENANT, alarm.point_id)!.n;
          if (last && last.action !== 'reject') throw new ConflictException('该报警不在待整改状态');
        } else if (action === 'close' || action === 'reject') {
          if (actor.role !== 'admin' && !actor.perms?.includes('lims:env:config')) throw new ForbiddenException('需要环境复核权限');
          if (last?.action !== 'correct') throw new ConflictException('请先提交整改');
          if (account === last.actor) throw new ForbiddenException('整改人不能复核本人提交的整改');
          if (action === 'close') {
            const reading = this.db.get<any>(`SELECT * FROM lims_env_reading WHERE tenant_id=? AND point_id=? AND recorded_at<=?
              AND rowid > (SELECT reading_mark FROM lims_operation WHERE id=?)
              ORDER BY recorded_at DESC, rowid DESC LIMIT 1`, TENANT, alarm.point_id, at, last.id);
            if (!reading || reading.verdict !== 'pass' || reading.recorded_at < last.at || reading.recorded_at < alarm.recorded_at ||
                (alarm.temp != null && reading.temp == null) || (alarm.humidity != null && reading.humidity == null)) {
              throw new BadRequestException('请先在同一点位补录整改后的合格复测，覆盖原温湿度项目');
            }
            evidence = '复测 ' + reading.recorded_at + ' · ' + reading.id;
          }
        } else throw new BadRequestException('整改操作无效');
      } else throw new BadRequestException('未知流程');
      const opId = randomUUID();
      this.db.run('INSERT INTO lims_operation (id, tenant_id, kind, target, action, note, actor, created_at, qty, evidence, reading_mark) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        opId, TENANT, kind, id, action, note, account, at, qty, evidence, readingMark);
      this.audit(kind, id, kind + '.' + action, {opId, note, qty, evidence}, account);
      return { id: opId };
    });
  }

  private stockQuantity(raw: unknown) {
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0 || !Number.isSafeInteger(Math.round(value * 1000)) || Math.round(value * 1000) / 1000 !== value) {
      throw new BadRequestException('数量必须大于零，最多三位小数');
    }
    return value;
  }

  /**
   * 点位 + 最新读数 + 近 N 小时曲线。判定在写入时算好落库（verdict 列），
   * 阈值后来被改也不会把历史结论改掉——审计要的是"当时怎么判的"。
   */
  envOverview(hours = 24) {
    const points = this.db.all<any>('SELECT * FROM lims_env_point WHERE tenant_id = ? ORDER BY sort, code', TENANT);
    const since = new Date(Date.now() + 8 * 3600_000 - hours * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
    const today = day();
    const rows = this.db.all<any>(
      'SELECT * FROM lims_env_reading WHERE tenant_id = ? AND recorded_at >= ? ORDER BY recorded_at', TENANT, since,
    );
    const byPoint = new Map<string, any[]>();
    for (const r of rows) {
      if (!byPoint.has(r.point_id)) byPoint.set(r.point_id, []);
      byPoint.get(r.point_id)!.push(r);
    }
    const cards = points.map((p) => {
      const list = byPoint.get(p.id) ?? [];
      const latest = list.length ? list[list.length - 1] : null;
      const todayList = list.filter((r) => String(r.recorded_at).slice(0, 10) === today);
      const failToday = todayList.filter((r) => r.verdict === 'fail').length;
      return {
        id: p.id, code: p.code, name: p.name, room: p.room, status: p.status,
        tempMin: p.temp_min, tempMax: p.temp_max, humMin: p.hum_min, humMax: p.hum_max,
        latest: latest ? {
          temp: latest.temp, humidity: latest.humidity, pressure: latest.pressure,
          source: latest.source, verdict: latest.verdict, reasons: latest.reasons,
          recorder: latest.recorder, recordedAt: latest.recorded_at,
        } : null,
        todayTotal: todayList.length,
        todayFail: failToday,
        series: list.map((r) => ({ t: r.recorded_at, temp: r.temp, humidity: r.humidity, pressure: r.pressure })),
      };
    });
    // 报警记录：超标的那几条，按时间倒序，带处理状态（现在只做"看到"，处置留到 v2）
    const alarms = this.db.all<any>(
      `SELECT r.*, p.name AS pointName, p.code AS pointCode,
         (SELECT action FROM lims_operation o WHERE o.kind='alarms' AND o.target=r.id AND o.tenant_id=r.tenant_id ORDER BY o.rowid DESC LIMIT 1) AS stage
         FROM lims_env_reading r
         JOIN lims_env_point p ON p.id = r.point_id
        WHERE r.tenant_id = ? AND r.verdict = 'fail' ORDER BY r.recorded_at DESC, r.rowid DESC`, TENANT,
    ).map((r) => ({
      id: r.id, stage: r.stage ?? 'open', pointId: r.point_id, pointName: r.pointName, pointCode: r.pointCode,
      temp: r.temp, humidity: r.humidity, pressure: r.pressure,
      reasons: r.reasons, recorder: r.recorder, recordedAt: r.recorded_at,
    }));
    return {
      hours,
      points: cards,
      alarms,
      summary: {
        points: points.length,
        online: points.filter((p) => p.status === 'on').length,
        failToday: cards.reduce((s, c) => s + c.todayFail, 0),
        readingsToday: cards.reduce((s, c) => s + c.todayTotal, 0),
      },
    };
  }

  /** 录一条读数：手机端现场录、后台补录都走这里，判定和审计一次做完 */
  recordEnv(body: any, actor: { id?: string; account?: string; name?: string }) {
    const pointId = String(body?.pointId ?? '').trim();
    const p = this.db.get<any>('SELECT * FROM lims_env_point WHERE tenant_id = ? AND id = ?', TENANT, pointId);
    if (!p) throw new BadRequestException('环境监测点不存在');
    if (p.status !== 'on') throw new BadRequestException(`监测点「${p.name}」已停用，不能再录读数`);
    const temp = num(body?.temp);
    const humidity = num(body?.humidity);
    const pressure = num(body?.pressure);
    if (temp === null && humidity === null && pressure === null) throw new BadRequestException('温度、湿度、气压 至少填一个');
    if (temp !== null && (temp < -80 || temp > 120)) throw new BadRequestException('温度超出合理范围（-80 ~ 120℃）');
    if (humidity !== null && (humidity < 0 || humidity > 100)) throw new BadRequestException('湿度应在 0 ~ 100%RH');
    if (pressure !== null && (pressure < 50 || pressure > 120)) throw new BadRequestException('气压应在 50 ~ 120kPa');
    const v = this.envVerdict({ temp, humidity }, p);
    const t = now();
    const at = String(body?.recordedAt ?? '').trim() || t;
    const id = `envr-${randomUUID().slice(0, 8)}`;
    this.db.run(
      'INSERT INTO lims_env_reading (id, tenant_id, point_id, temp, humidity, pressure, source, verdict, reasons, recorder, note, recorded_at, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, TENANT, pointId, temp, humidity, pressure, String(body?.source ?? 'manual'), v.verdict,
      v.reasons.join('；') || null, actor?.name ?? '-', String(body?.note ?? '').trim() || null, at, t,
    );
    this.audit('env_point', pointId, 'env.record', { at, temp, humidity, pressure, verdict: v.verdict, reasons: v.reasons }, actor?.account ?? '-');
    return { id, verdict: v.verdict, reasons: v.reasons, recordedAt: at, point: { id: p.id, name: p.name, code: p.code } };
  }

  /** 改阈值/改点位：温湿度限值属于方法条件，改一次要留痕 */
  updateEnvPoint(id: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const p = this.db.get<any>('SELECT * FROM lims_env_point WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!p) throw new NotFoundException('环境监测点不存在');
    const n = (v: unknown, cur: number | null) => (v === undefined ? cur : num(v));
    const tempMin = n(body?.tempMin, p.temp_min);
    const tempMax = n(body?.tempMax, p.temp_max);
    const humMin = n(body?.humMin, p.hum_min);
    const humMax = n(body?.humMax, p.hum_max);
    if (tempMin !== null && tempMax !== null && tempMin >= tempMax) throw new BadRequestException('温度下限要小于上限');
    if (humMin !== null && humMax !== null && humMin >= humMax) throw new BadRequestException('湿度下限要小于上限');
    const status = String(body?.status ?? p.status).trim();
    if (!['on', 'off'].includes(status)) throw new BadRequestException('点位状态只能是在用/停用');
    this.db.run(
      'UPDATE lims_env_point SET temp_min = ?, temp_max = ?, hum_min = ?, hum_max = ?, status = ? WHERE tenant_id = ? AND id = ?',
      tempMin, tempMax, humMin, humMax, status, TENANT, id,
    );
    this.audit('env_point', id, 'env.point.update', { before: { tempMin: p.temp_min, tempMax: p.temp_max, humMin: p.hum_min, humMax: p.hum_max, status: p.status }, after: { tempMin, tempMax, humMin, humMax, status } }, actor?.account ?? '-');
    return { ok: true };
  }

  // ── 标准库版本 ──────────────────────────────────────────────

  /** 标准库列表：带在用方法数、类别数，停用的排后面——"这条标准还用不用"一眼看出来 */
  listStandards(q: { keyword?: string; status?: string } = {}) {
    const where = ['tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.keyword) { where.push('(code LIKE ? OR name LIKE ?)'); params.push(`%${q.keyword}%`, `%${q.keyword}%`); }
    if (q.status) { where.push('COALESCE(status, \'on\') = ?'); params.push(q.status); }
    const rows = this.db.all<any>(
      `SELECT * FROM lims_standard WHERE ${where.join(' AND ')} ORDER BY COALESCE(status,'on') DESC, code`, ...params,
    ).map((s) => ({
      id: s.id, code: s.code, name: s.name, version: s.version, level: s.level,
      effectiveDate: s.effective_date, supersededDate: s.superseded_date, issuer: s.issuer,
      status: s.status ?? 'on',
      changeLog: s.change_log ? JSON.parse(s.change_log) : [],
      methods: this.db.get<any>('SELECT COUNT(*) AS c FROM lims_method WHERE standard_id = ?', s.id)?.c ?? 0,
      categories: this.db.get<any>('SELECT COUNT(*) AS c FROM lims_category WHERE standard_id = ?', s.id)?.c ?? 0,
    }));
    return {
      rows,
      summary: {
        total: rows.length,
        on: rows.filter((r) => r.status === 'on').length,
        off: rows.filter((r) => r.status !== 'on').length,
        superseded: rows.filter((r) => r.supersededDate).length,
      },
    };
  }

  /** 改标准：换版/勘误/停用。每次改动写一条 change_log，报告引用旧版时能解释 */
  patchStandard(id: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const s = this.db.get<any>('SELECT * FROM lims_standard WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!s) throw new NotFoundException('标准不存在');
    const pick = (k: string, cur: string | null) => (body?.[k] === undefined ? cur : (String(body[k]).trim() || null));
    const next = {
      version: pick('version', s.version),
      level: pick('level', s.level),
      effectiveDate: pick('effectiveDate', s.effective_date),
      supersededDate: pick('supersededDate', s.superseded_date),
      status: String(body?.status ?? s.status ?? 'on').trim(),
    };
    if (!['on', 'off'].includes(next.status)) throw new BadRequestException('标准状态只能是在用/停用');
    const changed: string[] = [];
    if (next.version !== s.version) changed.push(`版本 ${s.version ?? '-'} → ${next.version ?? '-'}`);
    if (next.level !== s.level) changed.push(`级别 ${s.level ?? '-'} → ${next.level ?? '-'}`);
    if (next.effectiveDate !== s.effective_date) changed.push(`实施日期 ${s.effective_date ?? '-'} → ${next.effectiveDate ?? '-'}`);
    if (next.supersededDate !== s.superseded_date) changed.push(`废止日期 ${s.superseded_date ?? '-'} → ${next.supersededDate ?? '-'}`);
    if (next.status !== (s.status ?? 'on')) changed.push(`状态 ${s.status ?? 'on'} → ${next.status}`);
    const note = String(body?.note ?? '').trim();
    if (!changed.length && !note) throw new BadRequestException('没有要改的内容');
    const log = s.change_log ? JSON.parse(s.change_log) : [];
    log.push({ at: now(), by: actor?.name ?? '-', changes: changed, note: note || null });
    this.db.run(
      'UPDATE lims_standard SET version = ?, level = ?, effective_date = ?, superseded_date = ?, status = ?, change_log = ? WHERE tenant_id = ? AND id = ?',
      next.version, next.level, next.effectiveDate, next.supersededDate, next.status, JSON.stringify(log), TENANT, id,
    );
    this.audit('standard', id, 'standard.update', { code: s.code, changes: changed, note: note || null }, actor?.account ?? '-');
    return { ok: true, changes: changed, changeLog: log };
  }

  /** 启用/停用：停用不删，历史报告还引着它 */
  toggleStandard(id: string, actor: { id?: string; account?: string; name?: string }) {
    const s = this.db.get<any>('SELECT * FROM lims_standard WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!s) throw new NotFoundException('标准不存在');
    const next = (s.status ?? 'on') === 'on' ? 'off' : 'on';
    const log = s.change_log ? JSON.parse(s.change_log) : [];
    log.push({ at: now(), by: actor?.name ?? '-', changes: [`状态 ${s.status ?? 'on'} → ${next}`], note: null });
    this.db.run('UPDATE lims_standard SET status = ?, change_log = ? WHERE tenant_id = ? AND id = ?', next, JSON.stringify(log), TENANT, id);
    this.audit('standard', id, 'standard.toggle', { code: s.code, status: next }, actor?.account ?? '-');
    return { ok: true, status: next };
  }

  // ── 资源台账：仪器设备 / 人员上岗证 / 客户档案 ───────────────
  // 三类都是"评审必查 + 演示要显得有家底"的主数据。统一走字段白名单 CRUD，
  // 前端不能通过 body 改 tenant_id / id / created_at，列名也不接受拼接。
  private readonly RESOURCE_CONF: Record<string, {
    table: string; label: string; idPrefix: string; defaultStatus: string;
    fields: Array<[string, string]>; search: string[]; dueCol?: string;
  }> = {
    departments: {
      table: 'lims_department', label: '部门', idPrefix: 'dept', defaultStatus: '启用',
      search: ['code', 'name', 'manager'],
      fields: [['code','code'],['name','name'],['parentId','parent_id'],['manager','manager'],['status','status'],['note','note']],
    },
    positions: {
      table: 'lims_position', label: '岗位', idPrefix: 'pos', defaultStatus: '启用',
      search: ['code', 'name', 'responsibilities'],
      fields: [['code','code'],['name','name'],['departmentId','department_id'],['responsibilities','responsibilities'],['permissionProfile','permission_profile'],['status','status'],['note','note']],
    },
    equipment: {
      table: 'lims_equipment', label: '仪器设备', idPrefix: 'eq', defaultStatus: '在用', dueCol: 'calibrate_due',
      search: ['code', 'name', 'model', 'keeper'],
      fields: [
        ['code', 'code'], ['name', 'name'], ['model', 'model'], ['category', 'category'], ['status', 'status'],
        ['manufacturer', 'manufacturer'], ['serialNo', 'serial_no'], ['location', 'location'],
        ['purchaseDate', 'purchase_date'], ['calibrateDate', 'calibrate_date'], ['calibrateDue', 'calibrate_due'],
        ['calibrateOrg', 'calibrate_org'], ['verifyDue', 'verify_due'], ['keeper', 'keeper'],
        ['capability', 'capability'], ['note', 'note'],
      ],
    },
    certs: {
      table: 'lims_staff_cert', label: '人员资质', idPrefix: 'cert', defaultStatus: '有效', dueCol: 'expire_date',
      search: ['name', 'account', 'certNo', 'items'],
      fields: [
        ['name', 'name'], ['account', 'account'], ['departmentId', 'department_id'], ['positionId', 'position_id'], ['title', 'title'], ['certNo', 'cert_no'],
        ['issuedBy', 'issued_by'], ['issuedDate', 'issued_date'], ['expireDate', 'expire_date'],
        ['items', 'items'], ['status', 'status'], ['note', 'note'],
      ],
    },
    customers: {
      table: 'lims_customer', label: '客户档案', idPrefix: 'cus', defaultStatus: '合作中',
      search: ['name', 'shortName', 'contact', 'phone', 'salesperson'],
      fields: [
        ['name', 'name'], ['shortName', 'short_name'], ['industry', 'industry'], ['level', 'level'],
        ['salesperson', 'salesperson'], ['contact', 'contact'], ['phone', 'phone'], ['email', 'email'],
        ['address', 'address'], ['invoiceTitle', 'invoice_title'], ['taxNo', 'tax_no'],
        ['bankName', 'bank_name'], ['bankAccount', 'bank_account'], ['status', 'status'], ['note', 'note'],
      ],
    },
    vehicles: {
      table: 'lims_vehicle', label: '采样车辆', idPrefix: 'car', defaultStatus: '可用', dueCol: 'inspection_due',
      search: ['plateNo', 'brandModel', 'vehicleType', 'keeper'],
      fields: [
        ['plateNo', 'plate_no'], ['brandModel', 'brand_model'], ['vehicleType', 'vehicle_type'],
        ['status', 'status'], ['seats', 'seats'], ['mileage', 'mileage'],
        ['inspectionDue', 'inspection_due'], ['insuranceDue', 'insurance_due'],
        ['keeper', 'keeper'], ['note', 'note'],
      ],
    },
    suppliers: {
      table: 'lims_supplier', label: '供应商档案', idPrefix: 'sup', defaultStatus: '合作中',
      search: ['name', 'supplierType', 'contact', 'phone'],
      fields: [
        ['name', 'name'], ['supplierType', 'supplier_type'], ['contact', 'contact'], ['phone', 'phone'],
        ['email', 'email'], ['qualification', 'qualification'], ['address', 'address'],
        ['status', 'status'], ['note', 'note'],
      ],
    },
  };

  private mapResourceRow(kind: string, r: any) {
    const conf = this.RESOURCE_CONF[kind];
    const out: Record<string, unknown> = { id: r.id };
    for (const [camel, snake] of conf.fields) out[camel] = r[snake] ?? null;
    if (conf.dueCol) {
      const due = r[conf.dueCol] ? String(r[conf.dueCol]).slice(0, 10) : null;
      const today = day();
      const limit = new Date(Date.parse(day()) + 30 * 86400000).toISOString().slice(0, 10);
      if (kind === 'equipment') out.verifyState = !r.verify_due ? 'none' : r.verify_due < today ? 'expired' : r.verify_due <= limit ? 'soon' : 'ok';
      out.dueDate = due;
      out.expiryState = !due ? 'none' : due < today ? 'expired' : due <= limit ? 'soon' : 'ok';
    }
    out.createdAt = r.created_at;
    out.updatedAt = r.updated_at;
    return out;
  }

  listResources(kind: string, keyword?: string) {
    const conf = this.RESOURCE_CONF[kind];
    if (!conf) throw new BadRequestException('资源类型不存在');
    const where = ['tenant_id = ?'];
    const params: unknown[] = [TENANT];
    const kw = String(keyword ?? '').trim();
    if (kw) {
      where.push(`(${conf.search.map((c) => `${c.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)} LIKE ?`).join(' OR ')})`);
      for (let i = 0; i < conf.search.length; i++) params.push(`%${kw}%`);
    }
    const joins = kind === 'certs' ? ' LEFT JOIN lims_department d ON d.id=t.department_id AND d.tenant_id=t.tenant_id LEFT JOIN lims_position p ON p.id=t.position_id AND p.tenant_id=t.tenant_id ' : '';
    const select = kind === 'certs' ? 'SELECT t.*, d.name AS department_name, p.name AS position_name FROM lims_staff_cert t' : `SELECT * FROM ${conf.table}`;
    const tenantWhere = kind === 'certs' ? where.map(x => x.replaceAll('tenant_id','t.tenant_id').replaceAll('name','t.name').replaceAll('account','t.account').replaceAll('cert_no','t.cert_no').replaceAll('items','t.items')).join(' AND ') : where.join(' AND ');
    // 行 = 通用字段映射（含 dueCol 类型的 expiryState）+ 证书类型的部门/岗位名；统一按索引签名取值，避免联合类型推断丢失 expiryState
    const rows: Array<Record<string, unknown> & { expiryState?: string }> = this.db.all<any>(
      `${select}${joins} WHERE ${tenantWhere} ORDER BY ${kind === 'certs' ? 't.updated_at' : 'updated_at'} DESC`, ...params,
    ).map((r) => ({ ...this.mapResourceRow(kind, r), ...(kind === 'certs' ? { departmentName: r.department_name ?? null, positionName: r.position_name ?? null } : {}) }));
    const summary: Record<string, number> = { total: rows.length };
    if (conf.dueCol) {
      summary.expired = rows.filter((r) => r.expiryState === 'expired' || r.verifyState === 'expired').length;
      summary.soon = rows.filter((r) => r.expiryState !== 'expired' && r.verifyState !== 'expired' && (r.expiryState === 'soon' || r.verifyState === 'soon')).length;
    }
    return { kind, label: conf.label, rows, summary };
  }

  upsertResource(kind: string, id: string | null, body: any, actor: { account?: string; name?: string }) {
    const conf = this.RESOURCE_CONF[kind];
    if (!conf) throw new BadRequestException('资源类型不存在');

    const existing = id
      ? this.db.get<any>(`SELECT * FROM ${conf.table} WHERE tenant_id = ? AND id = ?`, TENANT, id)
      : null;
    if (id && !existing) throw new NotFoundException(`${conf.label}记录不存在`);

    // PATCH 是局部更新：undefined 表示“不改”，空串表示“清空可空字段”；
    // 前端抽屉每次提交全量字段，因此清空备注/日期必须能落 NULL，不能被旧值吞掉。
    const merged: Record<string, string | null> = {};
    for (const [camel, snake] of conf.fields) {
      if (body && Object.prototype.hasOwnProperty.call(body, camel) && body[camel] !== undefined) {
        const s = String(body[camel] ?? '').trim();
        merged[camel] = s || (snake === 'status' ? (existing?.[snake] ?? conf.defaultStatus) : null);
      } else if (existing) {
        merged[camel] = existing[snake] != null ? String(existing[snake]) : null;
      } else {
        merged[camel] = snake === 'status' ? conf.defaultStatus : null;
      }
    }

    if (kind === 'certs') {
      if (merged.account) {
        const user = this.db.get<any>('SELECT id,name FROM admin_user WHERE account=?', merged.account);
        if (!user) throw new BadRequestException('关联登录账号不存在，请先在用户管理中创建账号');
        if (String(user.name ?? '').trim() !== String(merged.name ?? '').trim()) throw new BadRequestException('人员姓名与登录账号姓名不一致');
      }
      if (merged.departmentId && !this.db.get("SELECT id FROM lims_department WHERE tenant_id=? AND id=? AND status='启用'", TENANT, merged.departmentId)) throw new BadRequestException('请选择有效的所属部门');
      if (merged.positionId) {
        const pos=this.db.get<any>("SELECT id,department_id FROM lims_position WHERE tenant_id=? AND id=? AND status='启用'",TENANT,merged.positionId);
        if(!pos) throw new BadRequestException('请选择有效的岗位');
        if(merged.departmentId && pos.department_id && pos.department_id!==merged.departmentId) throw new BadRequestException('岗位所属部门与人员所属部门不一致');
        if(!merged.departmentId && pos.department_id) merged.departmentId=pos.department_id;
      }
      for (const date of [merged.issuedDate,merged.expireDate]) {
        if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date))
          throw new BadRequestException('资质日期无效');
      }
      if (merged.issuedDate && merged.expireDate && merged.issuedDate>merged.expireDate) throw new BadRequestException('资质到期日早于授权日');
      if (!['有效','过期','停用'].includes(merged.status ?? '')) throw new BadRequestException('人员资质状态无效');
    }
    if (kind === 'vehicles') {
      if (!merged.plateNo) throw new BadRequestException('车牌号必填');
      merged.name = merged.plateNo;
    } else if (!merged.name) {
      throw new BadRequestException('名称必填');
    }
    if (kind === 'equipment') {
      if (!merged.code) throw new BadRequestException('资产编号必填');
      if (!['在用','维修','停用','报废'].includes(merged.status ?? '')) throw new BadRequestException('仪器状态无效');
      if (existing?.status === '报废' && merged.status !== '报废') throw new BadRequestException('已报废仪器不可恢复');
      for (const date of [merged.calibrateDue, merged.calibrateDate, merged.verifyDue]) {
        if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date)) {
          throw new BadRequestException('请输入有效的校准、核查日期');
        }
      }
    }
    if (['departments','positions'].includes(kind) && !merged.code) throw new BadRequestException('编码必填');
    if (kind === 'departments' && merged.parentId) {
      if (merged.parentId === id) throw new BadRequestException('部门不能将自身设为上级部门');
      const parent = this.db.get('SELECT id FROM lims_department WHERE tenant_id=? AND id=? AND status=\'启用\'', TENANT, merged.parentId);
      if (!parent) throw new BadRequestException('上级部门不存在或已停用');
    }
    if (kind === 'positions' && merged.departmentId) {
      const dept = this.db.get('SELECT id FROM lims_department WHERE tenant_id=? AND id=? AND status=\'启用\'', TENANT, merged.departmentId);
      if (!dept) throw new BadRequestException('所属部门不存在或已停用');
    }
    if (['departments','positions'].includes(kind) && this.db.get(`SELECT id FROM ${conf.table} WHERE tenant_id=? AND code=? AND id<>?`, TENANT, merged.code, id ?? '')) {
      throw new ConflictException('编码已存在');
    }


    if (kind === 'suppliers') {
      if (!['物料供应商', '分包供应商', '服务供应商'].includes(merged.supplierType ?? '')) throw new BadRequestException('请选择有效的供应商类型');
      if (!['合作中', '停用'].includes(merged.status ?? '')) throw new BadRequestException('供应商状态无效');
      if (this.db.get('SELECT id FROM lims_supplier WHERE tenant_id=? AND supplier_type=? AND name=? AND id<>?', TENANT, merged.supplierType, merged.name, id ?? '')) {
        throw new ConflictException('同类供应商已存在');
      }
    }
    const values = conf.fields.map(([camel]) => merged[camel] ?? null);
    const t = now();

    if (existing) {
      const sets = conf.fields.map(([, snake]) => `${snake} = ?`).join(', ');
      this.db.run(
        `UPDATE ${conf.table} SET ${sets}, updated_at = ? WHERE tenant_id = ? AND id = ?`,
        ...values, t, TENANT, id,
      );
      this.audit(kind, id!, 'resource.update', { name: merged.name }, actor?.account ?? '-');
      return { ok: true, id };
    }
    const newId = `${conf.idPrefix}-${randomUUID().slice(0, 8)}`;
    const cols = ['id', 'tenant_id', ...conf.fields.map(([, s]) => s), 'created_at', 'updated_at'];
    const marks = cols.map(() => '?').join(', ');
    this.db.run(
      `INSERT INTO ${conf.table} (${cols.join(', ')}) VALUES (${marks})`,
      newId, TENANT, ...values, t, t,
    );
    this.audit(kind, newId, 'resource.create', { name: merged.name, code: merged.code ?? null }, actor?.account ?? '-');
    return { ok: true, id: newId };
  }

  // ── 试剂 / 标准物质 / 耗材：主档 + 批次 + 领用流水 ─────────────────
  private readonly REAGENT_KIND_LABEL: Record<string, string> = {
    reagent: '试剂', standard: '标准物质', consumable: '耗材',
  };

  private mapReagent(r: any, batches: any[]) {
    const today = day();
    const soonLimit = new Date(Date.parse(day()) + 30 * 86400000).toISOString().slice(0, 10);
    const live = batches.filter((b) => b.status === 'in_stock');
    const available = live.filter(b => r.status !== '停用' && (!b.expire_at || b.expire_at >= today));
    const stock = available.reduce((n, b) => n + Number(b.qty_left ?? 0), 0);
    const qtyIn = batches.reduce((n, b) => n + Number(b.qty_in ?? 0), 0);
    const expired = live.filter((b) => b.expire_at && String(b.expire_at).slice(0, 10) < today).length;
    const soon = live.filter((b) => {
      const d = b.expire_at ? String(b.expire_at).slice(0, 10) : '';
      return d && d >= today && d <= soonLimit;
    }).length;
    const nearest = live
      .map((b) => (b.expire_at ? String(b.expire_at).slice(0, 10) : ''))
      .filter(Boolean)
      .sort()[0] ?? null;
    const minStock = Number(r.min_stock ?? 0);
    return {
      id: r.id, kind: r.kind, kindLabel: this.REAGENT_KIND_LABEL[r.kind] ?? r.kind,
      code: r.code, name: r.name, spec: r.spec, grade: r.grade, cas: r.cas,
      supplier: r.supplier, catalogNo: r.catalog_no, unit: r.unit || '瓶',
      storageCond: r.storage_cond, hazard: r.hazard, minStock, location: r.location,
      status: r.status, note: r.note,
      stock: Math.round(stock * 1000) / 1000, qtyIn: Math.round(qtyIn * 1000) / 1000,
      batchCount: live.length, totalBatches: batches.length,
      expiredBatches: expired, soonBatches: soon,
      nearestExpire: nearest,
      expiryState: !nearest ? 'none' : nearest < today ? 'expired' : nearest <= soonLimit ? 'soon' : 'ok',
      lowStock: minStock > 0 && stock <= minStock,
      emptyStock: stock <= 0,
      createdAt: r.created_at, updatedAt: r.updated_at,
    };
  }

  listReagents(q: { keyword?: string; kind?: string; alert?: string }) {
    const where = ['tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.kind && this.REAGENT_KIND_LABEL[q.kind]) { where.push('kind = ?'); params.push(q.kind); }
    const kw = String(q.keyword ?? '').trim();
    if (kw) {
      where.push('(code LIKE ? OR name LIKE ? OR spec LIKE ? OR supplier LIKE ? OR cas LIKE ?)');
      for (let i = 0; i < 5; i++) params.push(`%${kw}%`);
    }
    const masters = this.db.all<any>(
      `SELECT * FROM lims_reagent WHERE ${where.join(' AND ')} ORDER BY status, name`, ...params,
    );
    const allBatches = this.db.all<any>(
      'SELECT * FROM lims_reagent_batch WHERE tenant_id = ? ORDER BY expire_at', TENANT,
    );
    const byReagent = new Map<string, any[]>();
    for (const b of allBatches) {
      const arr = byReagent.get(b.reagent_id) ?? [];
      arr.push(b);
      byReagent.set(b.reagent_id, arr);
    }
    const all = masters.map((r) => this.mapReagent(r, byReagent.get(r.id) ?? []));
    // 预警角标始终按全量算，切到"只看临期"时顶栏数字不会跟着缩水
    const summary = {
      total: all.length,
      reagents: all.filter((r) => r.kind === 'reagent').length,
      standards: all.filter((r) => r.kind === 'standard').length,
      consumables: all.filter((r) => r.kind === 'consumable').length,
      expiredBatches: all.reduce((n, r) => n + r.expiredBatches, 0),
      soonBatches: all.reduce((n, r) => n + r.soonBatches, 0),
      lowStock: all.filter((r) => r.lowStock).length,
      emptyStock: all.filter((r) => r.emptyStock).length,
    };
    let rows = all;
    const alert = String(q.alert ?? '').trim();
    if (alert === 'expired') rows = all.filter((r) => r.expiredBatches > 0);
    else if (alert === 'soon') rows = all.filter((r) => r.soonBatches > 0);
    else if (alert === 'low') rows = all.filter((r) => r.lowStock);
    else if (alert === 'empty') rows = all.filter((r) => r.emptyStock);
    return { rows, summary, alert };
  }

  reagentDetail(id: string) {
    const r = this.db.get<any>('SELECT * FROM lims_reagent WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!r) throw new NotFoundException('物料不存在');
    const batches = this.db.all<any>(
      'SELECT * FROM lims_reagent_batch WHERE tenant_id = ? AND reagent_id = ? ORDER BY expire_at, created_at', TENANT, id,
    );
    const today = day();
    const soonLimit = new Date(Date.parse(day()) + 30 * 86400000).toISOString().slice(0, 10);
    const mapped = batches.map((b) => {
      const exp = b.expire_at ? String(b.expire_at).slice(0, 10) : null;
      return {
        id: b.id, unitPrice:b.price_fen==null?null:b.price_fen/100, supplierId: b.supplier_id, supplierName: b.supplier_name, batchNo: b.batch_no, qtyIn: Number(b.qty_in), qtyLeft: Number(b.qty_left), unit: b.unit,
        producedAt: b.produced_at, expireAt: exp, openedAt: b.opened_at, coaNo: b.coa_no,
        status: b.status, location: b.location, receivedBy: b.received_by, receivedAt: b.received_at, note: b.note,
        expiryState: !exp ? 'none' : exp < today ? 'expired' : exp <= soonLimit ? 'soon' : 'ok',
      };
    });
    const uses = this.db.all<any>(
      `SELECT u.*, b.batch_no, b.unit,
       (SELECT COALESCE(SUM(qty),0) FROM lims_operation o WHERE o.kind='returns' AND o.target=u.id AND o.tenant_id=u.tenant_id) AS returned
       FROM lims_reagent_use u JOIN lims_reagent_batch b ON b.id = u.batch_id
       WHERE u.tenant_id = ? AND u.reagent_id = ? ORDER BY u.created_at DESC, u.rowid DESC`, TENANT, id,
    ).map((u) => ({
      id: u.id, batchNo: u.batch_no, qty: Number(u.qty), unit: u.unit, returned: Math.round(u.returned * 1000) / 1000, purpose: u.purpose,
      sampleCode: u.sample_code, taskId: u.task_id, taskNo: u.task_no, actor: u.actor, createdAt: u.created_at,
    }));
    return { reagent: this.mapReagent(r, batches), batches: mapped, uses };
  }

  upsertReagent(id: string | null, body: any, actor: { account?: string; name?: string }) {
    const existing = id
      ? this.db.get<any>('SELECT * FROM lims_reagent WHERE tenant_id = ? AND id = ?', TENANT, id)
      : null;
    if (id && !existing) throw new NotFoundException('物料不存在');
    const pick = (camel: string, snake: string, fallback: string | null = null) => {
      if (body && Object.prototype.hasOwnProperty.call(body, camel) && body[camel] !== undefined) {
        const v = String(body[camel] ?? '').trim();
        return v || fallback;
      }
      return existing ? (existing[snake] != null ? existing[snake] : fallback) : fallback;
    };
    const kind = pick('kind', 'kind', 'reagent') as string;
    if (!this.REAGENT_KIND_LABEL[kind]) throw new BadRequestException('物料类型只能是试剂 / 标准物质 / 耗材');
    const name = pick('name', 'name');
    if (!name) throw new BadRequestException('物料名称必填');
    const minStock = Number(pick('minStock', 'min_stock', '0') ?? 0);
    if (!Number.isFinite(minStock) || minStock < 0) throw new BadRequestException('低库存阈值必须是非负数字');
    const vals = [
      kind, pick('code', 'code'), name, pick('spec', 'spec'), pick('grade', 'grade'), pick('cas', 'cas'),
      pick('supplier', 'supplier'), pick('catalogNo', 'catalog_no'), pick('unit', 'unit', '瓶') || '瓶',
      pick('storageCond', 'storage_cond'), pick('hazard', 'hazard'), minStock,
      pick('location', 'location'), pick('status', 'status', '启用') || '启用', pick('note', 'note'),
    ];
    const t = now();
    if (existing) {
      this.db.run(
        `UPDATE lims_reagent SET kind=?, code=?, name=?, spec=?, grade=?, cas=?, supplier=?, catalog_no=?,
           unit=?, storage_cond=?, hazard=?, min_stock=?, location=?, status=?, note=?, updated_at=?
         WHERE tenant_id=? AND id=?`,
        ...vals, t, TENANT, id,
      );
      this.audit('reagent', id!, 'reagent.update', { name, kind, minStock }, actor?.account ?? '-');
      return { ok: true, id };
    }
    const newId = `rg-${randomUUID().slice(0, 8)}`;
    this.db.run(
      `INSERT INTO lims_reagent (id, tenant_id, kind, code, name, spec, grade, cas, supplier, catalog_no, unit,
         storage_cond, hazard, min_stock, location, status, note, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      newId, TENANT, ...vals, t, t,
    );
    this.audit('reagent', newId, 'reagent.create', { name, kind, minStock }, actor?.account ?? '-');
    return { ok: true, id: newId };
  }

  addReagentBatch(reagentId: string, body: any, actor: { account?: string; name?: string }) {
    const r = this.db.get<any>('SELECT * FROM lims_reagent WHERE tenant_id = ? AND id = ?', TENANT, reagentId);
    if (!r) throw new NotFoundException('物料不存在');
    if (r.status === '停用') throw new BadRequestException('物料已停用，不能入库');
    const batchNo = String(body?.batchNo ?? '').trim();
    if (!batchNo) throw new BadRequestException('批号必填');
    const qty = this.stockQuantity(body?.qtyIn ?? body?.qty);
    if (!Number.isFinite(qty) || qty <= 0) throw new BadRequestException('入库量必须大于 0');
    const expireAt = String(body?.expireAt ?? '').trim() || null;
    if (expireAt && (!/^\d{4}-\d{2}-\d{2}$/.test(expireAt) || !Number.isFinite(Date.parse(expireAt)) || new Date(expireAt).toISOString().slice(0,10) !== expireAt)) throw new BadRequestException('有效期格式应为 YYYY-MM-DD');
    if (r.kind === 'standard' && !expireAt) throw new BadRequestException('标准物质必须填有效期');
    const dup = this.db.get<any>(
      'SELECT id FROM lims_reagent_batch WHERE tenant_id = ? AND reagent_id = ? AND batch_no = ?', TENANT, reagentId, batchNo,
    );
    if (dup) throw new BadRequestException('该物料下已有相同批号，请核对后再入库');
    const supplier = this.db.get<{ id: string; name: string }>(
      "SELECT id,name FROM lims_supplier WHERE tenant_id=? AND id=? AND status='合作中' AND supplier_type='物料供应商'",
      TENANT, String(body?.supplierId ?? '').trim(),
    );
    if (!supplier) throw new BadRequestException('请在资源台账建立并选择合作中的物料供应商');
    const t = now();
    const price=String(body?.unitPrice ?? '').trim();
    if (price && !/^\d{1,8}(?:\.\d{1,2})?$/.test(price)) throw new BadRequestException('单价须为非负金额，最多两位小数');
    const priceFen=price ? Math.round(Number(price)*100) : null;
    const newId = `rb-${randomUUID().slice(0, 8)}`;
    this.db.run(
      `INSERT INTO lims_reagent_batch (id, tenant_id, reagent_id, batch_no, qty_in, qty_left, unit, produced_at,
         expire_at, coa_no, status, location, received_by, received_at, note, created_at, updated_at, supplier_id, supplier_name,price_fen)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      newId, TENANT, reagentId, batchNo, qty, qty, String(body?.unit ?? r.unit ?? '瓶'),
      String(body?.producedAt ?? '').trim() || null, expireAt, String(body?.coaNo ?? '').trim() || null,
      'in_stock', String(body?.location ?? '').trim() || r.location || null,
      actor?.name ?? actor?.account ?? '-', t, String(body?.note ?? '').trim() || null, t, t, supplier.id, supplier.name, priceFen,
    );
    this.audit('reagent_batch', newId, 'reagent.batch_in', { reagentId, name: r.name, batchNo, qty, expireAt, supplier, priceFen }, actor?.account ?? '-');
    return { ok: true, id: newId };
  }

  /** 可选的试剂/标准物质批次：配曲线、配标液时只该看到"还能用"的，过期和用完的别让人选 */
  usableReagentBatches() {
    const rows = this.db.all<any>(
      `SELECT b.id, b.batch_no, b.qty_left, b.unit, b.expire_at, b.status,
              r.id AS reagent_id, r.name AS reagent_name, r.kind, r.grade, r.spec
         FROM lims_reagent_batch b JOIN lims_reagent r ON r.id = b.reagent_id
        WHERE b.tenant_id = ? AND r.status <> '停用' AND b.status = 'in_stock' AND b.qty_left > 0
          AND (b.expire_at IS NULL OR b.expire_at >= ?)
        ORDER BY CASE WHEN b.expire_at IS NULL THEN 1 ELSE 0 END, b.expire_at, b.batch_no`,
      TENANT, day(),
    );
    return {
      rows: rows.map((b) => ({
        id: b.id, batchNo: b.batch_no, qtyLeft: Number(b.qty_left), unit: b.unit,
        expireAt: b.expire_at, reagentId: b.reagent_id, reagentName: b.reagent_name,
        kind: b.kind, grade: b.grade, spec: b.spec,
      })),
    };
  }

  consumeReagentBatch(batchId: string, body: any, actor: { account?: string; name?: string }) {
    return this.db.transaction(() => {
      const b = this.db.get<any>('SELECT * FROM lims_reagent_batch WHERE tenant_id = ? AND id = ?', TENANT, batchId);
      if (!b) throw new NotFoundException('批次不存在');
      if (this.db.get("SELECT id FROM lims_reagent WHERE tenant_id=? AND id=? AND status='停用'", TENANT, b.reagent_id)) throw new BadRequestException('物料已停用');
      if (b.status !== 'in_stock') throw new BadRequestException('该批次已停用或已耗尽，不能领用');
      const today = day();
      if (b.expire_at && String(b.expire_at).slice(0, 10) < today) throw new BadRequestException('该批次已过期，不能领用');
      const qty = this.stockQuantity(body?.qty);
      if (!Number.isFinite(qty) || qty <= 0) throw new BadRequestException('领用量必须大于 0');
      if (qty > Number(b.qty_left)) throw new BadRequestException(`领用量超过剩余库存（剩余 ${b.qty_left}）`);
      const purpose = String(body?.purpose ?? '').trim();
      if (!purpose) throw new BadRequestException('领用用途必填，便于追溯用在哪批样品');
      const left = Math.round((Number(b.qty_left) - qty) * 1000) / 1000;
      const t = now();
      const useId = `ru-${randomUUID().slice(0, 8)}`;
      // 领用必须能答"这瓶用在哪张检测任务上"：选中任务就带出任务号与样品编号，
      // 账上不再只有一句自由文本用途，成本核算和追溯都能按任务归集。
      const taskId = String(body?.taskId ?? '').trim() || null;
      let retestId:string|null=null;
      let taskNo: string | null = null;
      let sampleCode = String(body?.sampleCode ?? '').trim() || null;
      if (taskId) {
        const task = this.db.get<any>(
          `SELECT t.id,t.status,t.retest_json, s.code AS sampleCode, i.code AS itemCode, e.no AS entrustNo
             FROM lims_task t JOIN lims_sample s ON s.id = t.sample_id
             JOIN lims_item i ON i.id = t.item_id JOIN lims_entrust e ON e.id = t.entrust_id
            WHERE t.tenant_id = ? AND t.id = ?`, TENANT, taskId,
        );
        if (!task) throw new BadRequestException('所选检测任务不存在');
        const retest=task.retest_json ? JSON.parse(task.retest_json) : null;
        if (body.retestId) {
          if (retest?.status!=='assigned' || retest.id!==body.retestId) throw new ConflictException('复检任务不可领用');
          retestId=retest.id;
        } else if (task.status!=='pending') throw new ConflictException('任务已录入，不能追加检测领用');
        if (sampleCode && sampleCode!==task.sampleCode) throw new BadRequestException('样品编号与任务不一致');
        // 检测任务本身没有独立单号，对外就用"样品编号 · 项目编号"当它的账页标签
        taskNo = `${task.sampleCode}·${task.itemCode}`+(retestId ? "·"+retest.code : "");
        sampleCode = sampleCode || task.sampleCode || null;
      }
      this.db.run(
        'UPDATE lims_reagent_batch SET qty_left = ?, status = ?, opened_at = COALESCE(opened_at, ?), updated_at = ? WHERE tenant_id = ? AND id = ?',
        left, left <= 0 ? 'depleted' : 'in_stock', t, t, TENANT, batchId,
      );
      this.db.run(
        `INSERT INTO lims_reagent_use (id, tenant_id, reagent_id, batch_id, qty, purpose, sample_code, task_id, task_no, actor, created_at,retest_id)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        useId, TENANT, b.reagent_id, batchId, qty, purpose, sampleCode, taskId, taskNo, actor?.account ?? '-', t,retestId,
      );
      this.audit('reagent_batch', batchId, 'reagent.consume', { qty, left, purpose, sampleCode, taskId, taskNo }, actor?.account ?? '-');
      return { ok: true, id: useId, left };
    });
  }

  patchReagentBatch(batchId: string, body: any, actor: { account?: string; name?: string }) {
    const b = this.db.get<any>('SELECT * FROM lims_reagent_batch WHERE tenant_id = ? AND id = ?', TENANT, batchId);
    if (!b) throw new NotFoundException('批次不存在');
    const status = String(body?.status ?? '').trim();
    if (b.status === 'scrapped') throw new BadRequestException('报废批次不能重新启用');
    if (status === 'in_stock' && (b.qty_left <= 0 || (b.expire_at && b.expire_at < day()))) throw new BadRequestException('耗尽或过期批次不可恢复为在库');
    if (!['quarantine', 'scrapped', 'in_stock'].includes(status)) throw new BadRequestException('批次状态只能是隔离 / 报废 / 恢复可用');
    const note = String(body?.note ?? '').trim();
    if (status !== 'in_stock' && !note) throw new BadRequestException('隔离或报废必须填写原因');
    const t = now();
    this.db.run(
      'UPDATE lims_reagent_batch SET status = ?, note = COALESCE(?, note), updated_at = ? WHERE tenant_id = ? AND id = ?',
      status, note || null, t, TENANT, batchId,
    );
    this.audit('reagent_batch', batchId, 'reagent.batch_status', { from: b.status, to: status, note }, actor?.account ?? '-');
    return { ok: true };
  }

  /** 演示台账：对标第三方环境实验室常见设备/人员/客户，空库才灌，不覆盖客户改过的数据 */
  private ensureResources(): void {
    const t = now();
    const deptCount = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM lims_department WHERE tenant_id=?', TENANT);
    if (!deptCount || Number(deptCount.c) === 0) {
      this.db.run('INSERT INTO lims_department (id,tenant_id,code,name,parent_id,manager,status,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)', 'd-lab', TENANT, 'LAB', '实验室', null, '王建国', '启用', '默认实验室部门', t, t);
      this.db.run('INSERT INTO lims_department (id,tenant_id,code,name,parent_id,manager,status,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)', 'd-test', TENANT, 'TEST', '检测分析组', 'd-lab', '张伟', '启用', '负责样品检测与数据录入', t, t);
      this.db.run('INSERT INTO lims_department (id,tenant_id,code,name,parent_id,manager,status,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)', 'd-field', TENANT, 'FIELD', '现场采样组', 'd-lab', '李静', '启用', '负责现场采样与样品交接', t, t);
    }
    const posCount = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM lims_position WHERE tenant_id=?', TENANT);
    if (!posCount || Number(posCount.c) === 0) {
      const rows = [
        ['pos-manager','MGR','实验室主管','d-lab','组织协调、资源调度与质量责任'],
        ['pos-analyst','ANL','检测员','d-test','按授权项目执行检测、记录原始数据'],
        ['pos-reviewer','REV','校核员','d-test','独立复核检测数据与原始记录'],
        ['pos-sampler','SMP','采样员','d-field','执行现场采样、保存与交接'],
      ];
      for (const [id,code,name,departmentId,responsibilities] of rows) this.db.run(
        'INSERT INTO lims_position (id,tenant_id,code,name,department_id,responsibilities,permission_profile,status,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        id,TENANT,code,name,departmentId,responsibilities,null,'启用',null,t,t,
      );
    }
    this.db.run("UPDATE admin_user SET dept_id='d-lab', org='实验室' WHERE dept_id IS NULL AND org='实验室'");
    const seed = (kind: string, rows: Array<Record<string, string>>) => {
      const conf = this.RESOURCE_CONF[kind];
      const c = this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM ${conf.table} WHERE tenant_id = ?`, TENANT);
      if (c && c.c > 0) return;
      for (const r of rows) {
        const id = `${conf.idPrefix}-seed-${randomUUID().slice(0, 8)}`;
        const cols = ['id', 'tenant_id', ...conf.fields.map(([, s]) => s), 'created_at', 'updated_at'];
        const vals = conf.fields.map(([camel]) => r[camel] ?? null);
        this.db.run(
          `INSERT INTO ${conf.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
          id, TENANT, ...vals, t, t,
        );
      }
    };
    seed('equipment', [
      { code: 'YQ-008-01', name: '多功能声级计', model: 'AWA6228+', category: '采样设备', status: '在用', manufacturer: '爱华', serialNo: 'AWA2281903', location: '采样设备间 A-02', calibrateDate: '2026-06-18', calibrateDue: '2027-06-17', calibrateOrg: '中国计量科学研究院', verifyDue: '2027-01-15', keeper: '李静', capability: '噪声/环境噪声现场测量', note: '配声校准器，每次使用前后声压校准' },
      { code: 'YQ-016-01', name: '大流量低浓度烟尘/气测试仪', model: '崂应3012H-D', category: '采样设备', status: '在用', manufacturer: '崂应', serialNo: 'LY3012D-7721', location: '采样设备间 A-05', calibrateDate: '2026-05-09', calibrateDue: '2027-05-08', calibrateOrg: '北京市计量检测科学研究院', verifyDue: '2027-01-05', keeper: '王建国', capability: '固定污染源颗粒物/烟气采样' },
      { code: 'YQ-029-04', name: '可见分光光度计', model: '723N', category: '分析仪器', status: '在用', manufacturer: '上海精科', serialNo: 'JK723N-4410', location: '理化分析室 B-12', calibrateDate: '2026-03-22', calibrateDue: '2026-12-31', calibrateOrg: '北京市计量检测科学研究院', verifyDue: '2026-12-20', keeper: '张伟', capability: '氨氮、总磷、六价铬等比色分析', note: '校准即将到期，已约现场检定' },
      { code: 'YQ-035-01', name: '紫外可见分光光度计', model: 'UV-1800', category: '分析仪器', status: '在用', manufacturer: '岛津', serialNo: 'UV1800-CN-2298', location: '理化分析室 B-11', calibrateDate: '2026-01-15', calibrateDue: '2027-01-14', calibrateOrg: '中国计量科学研究院', verifyDue: '2027-02-01', keeper: '张伟', capability: 'COD、总氮、硝酸盐氮等紫外法' },
      { code: 'YQ-045-1', name: '便携式pH计', model: 'PHS-3C', category: '采样设备', status: '维修', manufacturer: '雷磁', serialNo: 'PHS3C-991', location: '送修中', calibrateDate: '2025-11-02', calibrateDue: '2026-11-01', calibrateOrg: '上海市计量测试技术研究院', keeper: '李静', capability: '现场 pH/水温', note: '电极漂移，更换电极后重新检定' },
      { code: 'YQ-094', name: '便携式气相色谱仪', model: 'GC-430', category: '分析仪器', status: '停用', manufacturer: 'VICI', serialNo: 'GC430-018', location: '仪器库 C-03', calibrateDate: '2025-04-10', calibrateDue: '2026-04-09', keeper: '王建国', capability: 'VOCs 现场分析', note: '待报废评估，停用期间不得出数' },
    ]);
    seed('certs', [
      { name: '李静', account: 'lab01', title: '检测员/采样组长', certNo: 'SXJY-2024-013', issuedBy: '技术负责人授权', issuedDate: '2024-03-01', expireDate: '2027-02-28', items: '水质：COD、氨氮、总磷、pH；废气：颗粒物、噪声；现场采样与样品交接', status: '有效' },
      { name: '张伟', account: 'lab02', title: '检测员/校核人', certNo: 'SXJY-2023-007', issuedBy: '技术负责人授权', issuedDate: '2023-06-15', expireDate: '2026-12-31', items: '水质：COD、氨氮、总氮、硝酸盐氮；分光光度法、滴定法', status: '有效', note: '授权即将到期，需完成年度考核与盲样验证后续期' },
      { name: '王建国', account: 'lab03', title: '技术负责人/授权签字人', certNo: 'SXJY-2021-002', issuedBy: '最高管理者任命', issuedDate: '2021-09-01', expireDate: '', items: '全部水和废水、废气项目；报告批准签发；质控判定与异常数据裁决', status: '有效' },
      { name: '陈晓敏', account: '', title: '采样员', certNo: 'SXJY-2025-021', issuedBy: '技术负责人授权', issuedDate: '2025-05-20', expireDate: '2028-05-19', items: '现场采样、样品保存与交接、GPS 与采样记录填写（在李静监督下）', status: '有效' },
    ]);
    seed('vehicles', [
      { plateNo: '京L·S031', brandModel: '江铃福特全顺', vehicleType: '采样车', status: '可用', seats: '6', mileage: '48620', inspectionDue: '2027-03-31', insuranceDue: '2027-01-20', keeper: '李静', note: '配便携冰箱、电源逆变器和采样箱固定位' },
      { plateNo: '京N·H118', brandModel: '福田风景G7冷链车', vehicleType: '冷链车', status: '可用', seats: '3', mileage: '31280', inspectionDue: '2026-12-31', insuranceDue: '2027-05-16', keeper: '王建国', note: '车厢 2–8℃，出车前记录温度' },
      { plateNo: '京Q·C720', brandModel: '长城皮卡', vehicleType: '辅助运输车', status: '维修', seats: '5', mileage: '72105', inspectionDue: '2026-11-30', insuranceDue: '2026-12-25', keeper: '张伟', note: '轮胎与刹车保养，暂停长途派单' },
    ]);
    seed('customers', [
      { name: '北京京诚环保科技有限公司', shortName: '京诚环保', industry: '环保技术服务', level: 'A', salesperson: '高远', contact: '李工', phone: '13800000031', email: 'li@jingcheng-demo.cn', address: '北京市朝阳区建国路 88 号', invoiceTitle: '北京京诚环保科技有限公司', taxNo: '91110105MA00JC001X', bankName: '中国建设银行北京朝阳支行', bankAccount: '1100 1000 0000 0001', status: '合作中' },
      { name: '北京清源水务集团有限公司', shortName: '清源水务', industry: '水务/污水处理', level: 'A', salesperson: '高远', contact: '王科长', phone: '13900000042', email: 'wang@qingyuan-water.cn', address: '北京市海淀区云水北路 12 号', invoiceTitle: '北京清源水务集团有限公司', taxNo: '91110108MA00QY002Y', bankName: '中国工商银行北京海淀支行', bankAccount: '0200 0000 0000 0002', status: '合作中' },
      { name: '华能北京热电有限责任公司', shortName: '华能热电', industry: '电力/热力', level: 'B', salesperson: '周敏', contact: '赵工', phone: '13700000077', address: '北京市朝阳区王四营路 1 号', invoiceTitle: '华能北京热电有限责任公司', taxNo: '91110000MA00HN003Z', status: '合作中' },
      { name: '北京国贸物业管理有限公司', shortName: '国贸物业', industry: '商业物业', level: 'C', salesperson: '周敏', contact: '孙经理', phone: '13600000088', address: '北京市朝阳区建国门外大街 1 号', status: '合作中' },
    ]);
  }

  /** 试剂/标准物质演示数据：含临期、过期、低库存三种典型状态，空库才灌 */

  /** 采样计划演示数据：只在新库灌一次，避免评审打开是空白页 */
  private ensureSamplingPlans(): void {
    const eqs = this.db.all<any>("SELECT id, code, name FROM lims_equipment WHERE tenant_id = ? AND status = '在用' ORDER BY code LIMIT 2", TENANT);
    const car = this.db.get<any>("SELECT id, plate_no, brand_model AS model FROM lims_vehicle WHERE tenant_id = ? ORDER BY plate_no LIMIT 1", TENANT);
    // 老演示库已经灌过卡片版计划，这里把时间窗/仪器/容器补齐一次，避免截图里一排"—"
    const enrich = this.db.get<{ c: number }>("SELECT COUNT(*) AS c FROM lims_sampling_plan WHERE tenant_id = ? AND start_time IS NULL", TENANT);
    if (enrich && Number(enrich.c) > 0) {
      const fill = [
        ['CJ-2026-0001', '09:00', '12:20', '500mL 玻璃瓶 ×6（硝酸酸化至 pH<2）；现场空白 1 瓶', '4℃ 避光，24h 内送检', '厂界上风向先采空白，风机运行稳定后开始'],
        ['CJ-2026-0002', '08:30', '15:40', '1L 聚乙烯瓶 ×4（现场加固定剂）；平行样 1 瓶', '4℃ 冷藏，48h 内完成分析', '进出水口同时采样，记录流量与水温'],
      ] as Array<[string, string, string, string, string, string]>;
      for (const [no, st, et, container, keep, req] of fill) {
        this.db.run(
          `UPDATE lims_sampling_plan SET start_time = ?, end_time = ?, vehicle_id = COALESCE(vehicle_id, ?),
             instrument_ids = ?, instrument_names = ?, container_plan = ?, preservation = ?, requirement = ?
           WHERE tenant_id = ? AND no = ? AND start_time IS NULL`,
          st, et, car?.id ?? null, JSON.stringify(eqs.map((e) => e.id)),
          eqs.map((e) => `${e.code} ${e.name}`).join('；') || null, container, keep, req, TENANT, no,
        );
      }
    }
    const row = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM lims_sampling_plan WHERE tenant_id = ?', TENANT);
    if (row && Number(row.c) > 0) return;
    const entrust = this.db.get<any>("SELECT id, no FROM lims_entrust WHERE tenant_id = ? AND biz_type = 'sampling' ORDER BY created_at LIMIT 1", TENANT);
    const points = this.db.all<any>('SELECT id FROM lims_sampling_point WHERE tenant_id = ? ORDER BY code LIMIT 3', TENANT);
    const leader = this.db.get<any>("SELECT id, name FROM admin_user WHERE account = 'lab01'");
    const member = this.db.get<any>("SELECT id, name FROM admin_user WHERE account = 'lab03'");
    if (!entrust || !points.length || !leader || !member) return;
    const t = now();
    const seedOne = (no: string, planDate: string, status: string, confirm: any) => {
      const id = `spl-${randomUUID().slice(0, 8)}`;
      const isFirst = planDate === '2026-12-30';
      this.db.run(
        `INSERT INTO lims_sampling_plan (id, tenant_id, no, entrust_id, plan_date, start_time, end_time, leader_id, leader_name,
           vehicle, vehicle_id, instrument_ids, instrument_names, container_plan, preservation, requirement, status,
           field_confirm, submitted_at, created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, TENANT, no, entrust.id, planDate, isFirst ? '09:00' : '08:30', isFirst ? '12:20' : '15:40', leader.id, leader.name,
        car ? `${car.plate_no}（${car.model || '采样车'}）` : '京A·5F271（采样车）', car?.id ?? null,
        JSON.stringify(eqs.map((e) => e.id)), eqs.map((e) => `${e.code} ${e.name}`).join('；') || null,
        isFirst ? '500mL 玻璃瓶 ×6（硝酸酸化至 pH<2）；现场空白 1 瓶' : '1L 聚乙烯瓶 ×4（现场加固定剂）；平行样 1 瓶',
        isFirst ? '4℃ 避光，24h 内送检' : '4℃ 冷藏，48h 内完成分析',
        isFirst ? '厂界上风向先采空白，风机运行稳定后开始' : '进出水口同时采样，记录流量与水温',
        status, confirm ? JSON.stringify(confirm) : null, confirm ? `${planDate} 16:40` : null, '王建国', t, t,
      );
      for (const [u, isLeader] of [[leader, 1], [member, 0]] as Array<[any, number]>) {
        this.db.run('INSERT INTO lims_sampling_member (id, tenant_id, plan_id, user_id, user_name, is_leader) VALUES (?,?,?,?,?,?)', randomUUID(), TENANT, id, u.id, u.name, isLeader);
      }
      for (const p of points) this.db.run('INSERT INTO lims_sampling_plan_point (id, tenant_id, plan_id, point_id) VALUES (?,?,?,?)', randomUUID(), TENANT, id, p.id);
    };
    seedOne(this.nextNo('CJ'), '2026-12-30', 'planned', null);
    seedOne(this.nextNo('CJ'), '2026-12-26', 'submitted', {
      monitoringDate: '2026-12-26', confirmerName: '李静', samplerName: '李静、王建国',
      weather: '晴，4℃，北风 2 级', note: '现场确认点位与委托一致，样品已冷藏保存并贴标签交付。',
    });
  }

  private ensureReagents(): void {
    const c = this.db.get<{ c: number }>('SELECT COUNT(*) AS c FROM lims_reagent WHERE tenant_id = ?', TENANT);
    if (c && c.c > 0) return;
    const t = now();
    const d = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
    const items: Array<{ m: any; batches: any[] }> = [
      {
        m: { kind: 'reagent', code: 'SJ-001', name: '重铬酸钾标准溶液', spec: '0.2500 mol/L', grade: '基准试剂', cas: '7778-50-9', supplier: '国药集团化学试剂', catalogNo: '10012018', unit: '瓶', storageCond: '常温避光', hazard: '氧化性/有毒', minStock: 2, location: '试剂柜 A-01', status: '启用' },
        batches: [
          { batchNo: '20260712-A', qty: 4, expire: d(120), coa: 'COA-2026-0712-A' },
          { batchNo: '20250630-B', qty: 1, expire: d(-15), coa: 'COA-2025-0630-B' },
        ],
      },
      {
        m: { kind: 'standards', code: 'BZ-002', name: 'COD 标准溶液', spec: '500 mg/L', grade: '有证标准物质', supplier: '生态环境部标准样品研究所', catalogNo: 'GSB 07-3161-2014', unit: '支', storageCond: '2–8℃ 冷藏', hazard: '腐蚀性', minStock: 3, location: '标物冰箱 R-02', status: '启用' },
        batches: [
          { batchNo: 'GSB3161-2601', qty: 2, expire: d(18), coa: '证书 3161-2601' },
        ],
      },
      {
        m: { kind: 'reagent', code: 'SJ-014', name: '纳氏试剂', spec: '分析纯 500mL', grade: '分析纯', supplier: '天津科密欧化学试剂', unit: '瓶', storageCond: '常温避光', hazard: '剧毒（汞）', minStock: 1, location: '危化品柜 B-03', status: '启用' },
        batches: [
          { batchNo: 'KM-20260901', qty: 1, expire: d(200), coa: 'COA-260901' },
        ],
      },
      {
        m: { kind: 'standard', code: 'BZ-006', name: '氨氮标准贮备液', spec: '1000 mg/L', grade: '有证标准物质', supplier: '中国计量科学研究院', unit: '支', storageCond: '2–8℃ 冷藏', minStock: 2, location: '标物冰箱 R-01', status: '启用' },
        batches: [
          { batchNo: 'NIM-2605-11', qty: 1, expire: d(60), coa: 'NIM-Cert-2605' },
        ],
      },
      {
        m: { kind: 'consumable', code: 'HC-021', name: '0.45μm 水系滤膜', spec: '直径 47mm，50 片/盒', grade: '色谱级', supplier: '安谱实验科技', unit: '盒', storageCond: '干燥常温', minStock: 5, location: '耗材架 C-02', status: '启用' },
        batches: [
          { batchNo: 'AP-260810', qty: 12, expire: '', coa: '' },
          { batchNo: 'AP-260415', qty: 3, expire: '', coa: '' },
        ],
      },
      {
        m: { kind: 'consumable', code: 'HC-033', name: '一次性无菌采样瓶', spec: '500mL 螺旋盖', grade: '灭菌', supplier: '海门实验器材', unit: '箱', storageCond: '常温干燥', minStock: 10, location: '耗材架 C-05', status: '启用' },
        batches: [
          { batchNo: 'HM-260901', qty: 6, expire: '', coa: '' },
        ],
      },
    ];
    for (const it of items) {
      const id = `rg-seed-${randomUUID().slice(0, 8)}`;
      const m = it.m;
      this.db.run(
        `INSERT INTO lims_reagent (id, tenant_id, kind, code, name, spec, grade, cas, supplier, catalog_no, unit,
           storage_cond, hazard, min_stock, location, status, note, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        id, TENANT, m.kind === 'standards' ? 'standard' : m.kind, m.code, m.name, m.spec, m.grade, m.cas ?? null,
        m.supplier, m.catalogNo ?? null, m.unit, m.storageCond, m.hazard ?? null, m.minStock, m.location, m.status, null, t, t,
      );
      for (const b of it.batches) {
        this.db.run(
          `INSERT INTO lims_reagent_batch (id, tenant_id, reagent_id, batch_no, qty_in, qty_left, unit, produced_at,
             expire_at, coa_no, status, location, received_by, received_at, note, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          `rb-seed-${randomUUID().slice(0, 8)}`, TENANT, id, b.batchNo, b.qty, b.qty, m.unit, null,
          b.expire || null, b.coa || null, 'in_stock', m.location, '王建国', t, null, t, t,
        );
      }
    }
  }

  // ── 现场派工 ────────────────────────────────────────────────

  /**
   * 派工列表：后台看全部，现场端只看派给自己的。
   * 这不是"过滤参数"，是数据边界——现场端不该看到别人的单。
   */
  fieldJobs(q: { status?: string; assignee?: string; date?: string }, actor?: { account?: string; perms?: string[] }) {
    const where = ['j.tenant_id = ?'];
    const params: unknown[] = [TENANT];
    if (q.status) { where.push('j.status = ?'); params.push(q.status); }
    if (q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date)) {
      where.push('substr(j.planned_at, 1, 10) = ?');
      params.push(q.date);
    }
    const canAll = (actor?.perms ?? []).some((p) => p === '*' || p === 'lims:job');
    if (!canAll && actor?.account) { where.push('j.assignee = ?'); params.push(actor.account); }
    if (q.assignee) { where.push('j.assignee = ?'); params.push(q.assignee); }
    const rows = this.db.all<any>(
      `SELECT j.*, e.no AS entrustNo, e.client, e.biz_type AS bizType, e.due_at AS dueAt,
              (SELECT COUNT(*) FROM lims_sample s WHERE s.entrust_id = j.entrust_id) AS sampleCount,
              (SELECT COUNT(*) FROM lims_sample s WHERE s.entrust_id = j.entrust_id AND s.status = 'sampled') AS pendingReceive,
              (SELECT MAX(s.collected_addr) FROM lims_sample s WHERE s.entrust_id = j.entrust_id) AS addr,
              (SELECT MAX(s.cond) FROM lims_sample s WHERE s.entrust_id = j.entrust_id) AS cond
         FROM lims_field_job j JOIN lims_entrust e ON e.id = j.entrust_id
        WHERE ${where.join(' AND ')}
        ORDER BY CASE j.status WHEN 'dispatched' THEN 0 WHEN 'accepted' THEN 1 WHEN 'done' THEN 2 ELSE 3 END,
                 CASE j.priority WHEN 'urgent' THEN 0 ELSE 1 END, j.created_at DESC`,
      ...params,
    );
    const count = (st: string) => Number(this.db.get<any>(
      `SELECT COUNT(*) AS c FROM lims_field_job WHERE tenant_id = ? AND status = ?${canAll ? '' : ' AND assignee = ?'}`,
      ...(canAll ? [TENANT, st] : [TENANT, st, actor?.account ?? '']),
    )?.c ?? 0);
    return {
      rows: rows.map((j) => ({
        id: j.id, entrustId: j.entrust_id, entrustNo: j.entrustNo, client: j.client, bizType: j.bizType,
        dueAt: j.dueAt, addr: j.addr, cond: j.cond, sampleCount: Number(j.sampleCount ?? 0),
        pendingReceive: Number(j.pendingReceive ?? 0),
        assignee: j.assignee, assigneeName: j.assignee_name, plannedAt: j.planned_at, plannedEndAt: j.planned_end_at,
        siteAddress: j.site_address, vehicleId: j.vehicle_id, vehicleName: j.vehicle_name,
        instrumentIds: this.parseIdList(j.instrument_ids), instrumentNames: j.instrument_names,
        containerPlan: j.container_plan, preservation: j.preservation,
        requirement: j.requirement, priority: j.priority, status: j.status,
        conflictOverride: Number(j.conflict_override ?? 0) === 1, overrideReason: j.override_reason,
        acceptedAt: j.accepted_at, acceptLat: j.accept_lat, acceptLng: j.accept_lng, acceptAddr: j.accept_addr,
        rejectedAt: j.rejected_at, rejectedReason: j.rejected_reason,
        doneAt: j.done_at, doneNote: j.done_note, createdBy: j.created_by, createdAt: j.created_at,
      })),
      summary: { dispatched: count('dispatched'), accepted: count('accepted'), rejected: count('rejected'), done: count('done') },
      staff: this.fieldStaff(),
      options: canAll ? this.scheduleOptions() : undefined,
      labels: FIELD_JOB_LABEL,
    };
  }

  private parseIdList(raw: unknown): string[] {
    if (Array.isArray(raw)) return raw.map((x) => String(x)).filter(Boolean);
    if (typeof raw !== 'string' || !raw.trim()) return [];
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : [];
    } catch {
      return raw.split(',').map((x) => x.trim()).filter(Boolean);
    }
  }

  private parseScheduleTime(v: unknown): number | null {
    const s = String(v ?? '').trim();
    if (!s) return null;
    if (!/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.test(s)) return NaN;
    const ms = new Date(`${s.slice(0, 10)}T${(s.slice(11) || '00:00').slice(0, 5)}:00+08:00`).getTime();
    return Number.isFinite(ms) ? ms : NaN;
  }

  private scheduleOptions() {
    return {
      vehicles: this.db.all<any>(
        `SELECT id, plate_no AS plateNo, brand_model AS brandModel, vehicle_type AS vehicleType,
                status, seats, keeper, inspection_due AS inspectionDue
           FROM lims_vehicle WHERE tenant_id = ? ORDER BY status, plate_no`, TENANT,
      ),
      instruments: this.db.all<any>(
        `SELECT id, code, name, model, category, status, keeper, calibrate_due AS calibrateDue
           FROM lims_equipment
          WHERE tenant_id = ? AND (category = '采样设备' OR capability LIKE '%现场%' OR capability LIKE '%采样%')
          ORDER BY CASE status WHEN '在用' THEN 0 ELSE 1 END, code`, TENANT,
      ),
    };
  }

  /**
   * 排单冲突预检：只拦截仍占用资源的待接单/已接单任务；完成、拒单、撤回不占车和仪器。
   * 没填结束时间时按开始后 2 小时估算占用窗口，兼容历史派工单。
   */
  scheduleConflicts(body: any, excludeId?: string) {
    const start = this.parseScheduleTime(body?.plannedAt);
    const end = this.parseScheduleTime(body?.plannedEndAt);
    if (Number.isNaN(start)) throw new BadRequestException('计划开始时间格式应为 2026-12-29 09:00');
    if (Number.isNaN(end)) throw new BadRequestException('计划结束时间格式不正确');
    if (start !== null && end !== null && end <= start) throw new BadRequestException('结束时间必须晚于开始时间');

    const vehicleId = String(body?.vehicleId ?? '').trim();
    const instrumentIds = Array.from(new Set(this.parseIdList(body?.instrumentIds)));
    const assignee = String(body?.assignee ?? '').trim();
    const warnings: string[] = [];

    if (vehicleId) {
      const car = this.db.get<any>('SELECT * FROM lims_vehicle WHERE tenant_id = ? AND id = ?', TENANT, vehicleId);
      if (!car) throw new BadRequestException('所选车辆不存在');
      if (car.status !== '可用') throw new BadRequestException(`车辆 ${car.plate_no} 当前为「${car.status}」，不能排单`);
      if (car.inspection_due && car.inspection_due < day()) warnings.push(`车辆 ${car.plate_no} 年检已到期，请先更新台账`);
    }
    const plannedDay = String(body?.plannedEndAt || body?.plannedAt || day()).slice(0, 10);
    const validThrough = plannedDay > day() ? plannedDay : day();
    for (const id of instrumentIds) {
      const eq = this.db.get<any>('SELECT * FROM lims_equipment WHERE tenant_id = ? AND id = ?', TENANT, id);
      if (!eq) throw new BadRequestException('所选仪器不存在');
      if (eq.status !== '在用') throw new BadRequestException(`仪器 ${eq.code} 当前为「${eq.status}」，不能安排采样`);
      if (!eq.calibrate_due || (eq.verify_due && eq.verify_due < validThrough)) throw new BadRequestException('仪器缺少校准有效期或期间核查已逾期');
      if (eq.calibrate_due && eq.calibrate_due < validThrough) {
        throw new BadRequestException(`仪器 ${eq.code} 校准有效期于 ${eq.calibrate_due} 到期，无法覆盖排单时间`);
      }
      if (eq.calibrate_due && eq.calibrate_due <= new Date(Date.parse(day()) + 30 * 86400000).toISOString().slice(0, 10)) {
        warnings.push(`仪器 ${eq.code} 校准将于 ${eq.calibrate_due} 到期`);
      }
    }

    const conflicts: Array<{ type: 'staff' | 'vehicle' | 'instrument'; resource: string; jobs: unknown[] }> = [];
    if (start === null) return { startAt: null, endAt: null, conflicts, warnings };

    const effectiveEnd = end ?? start + 2 * 3600_000;
    const jobs = this.db.all<any>(
      `SELECT j.id, j.assignee, j.assignee_name, j.planned_at, j.planned_end_at, j.status,
              j.vehicle_id, j.vehicle_name, j.instrument_ids, e.no AS entrustNo
         FROM lims_field_job j JOIN lims_entrust e ON e.id = j.entrust_id
        WHERE j.tenant_id = ? AND j.status IN ('dispatched','accepted') AND j.planned_at IS NOT NULL
          AND (? = '' OR j.id <> ?)`,
      TENANT, excludeId ?? '', excludeId ?? '',
    );

    const hit = (js: any[]) => js.map((j) => ({
      id: j.id, entrustNo: j.entrustNo, plannedAt: j.planned_at, plannedEndAt: j.planned_end_at,
      status: j.status, assigneeName: j.assignee_name,
    }));
    const overlap = (j: any) => {
      const js = this.parseScheduleTime(j.planned_at);
      if (js === null || Number.isNaN(js)) return false;
      const je = this.parseScheduleTime(j.planned_end_at) ?? js + 2 * 3600_000;
      return js < effectiveEnd && je > start;
    };

    if (assignee) {
      const js = jobs.filter((j) => j.assignee === assignee && overlap(j));
      if (js.length) conflicts.push({ type: 'staff', resource: js[0].assignee_name || assignee, jobs: hit(js) });
    }
    if (vehicleId) {
      const js = jobs.filter((j) => j.vehicle_id === vehicleId && overlap(j));
      if (js.length) conflicts.push({ type: 'vehicle', resource: js[0].vehicle_name || vehicleId, jobs: hit(js) });
    }
    if (instrumentIds.length) {
      for (const id of instrumentIds) {
        const js = jobs.filter((j) => overlap(j) && this.parseIdList(j.instrument_ids).includes(id));
        if (js.length) {
          const eq = this.db.get<any>('SELECT code, name FROM lims_equipment WHERE tenant_id = ? AND id = ?', TENANT, id);
          conflicts.push({ type: 'instrument', resource: eq ? `${eq.code} ${eq.name}` : id, jobs: hit(js) });
        }
      }
    }
    return { startAt: new Date(start).toISOString(), endAt: new Date(effectiveEnd).toISOString(), conflicts, warnings };
  }

  /** 可派工的人：实验室角色且启用的账号。不让人派给一个不存在的账号，是派工这一步最低的校验 */
  private fieldStaff() {
    return this.db.all<any>(
      `SELECT u.id, u.account, u.name, u.phone FROM admin_user u
        WHERE u.status = 'enabled' AND u.role_ids LIKE '%r-lab%' ORDER BY u.account`,
    ).map((u) => ({ id: u.id, account: u.account, name: u.name, phone: u.phone ?? null }));
  }

  dispatchFieldJob(body: any, actor: { account?: string; name?: string }) {
    const entrustId = String(body?.entrustId ?? '').trim();
    const assignee = String(body?.assignee ?? '').trim();
    if (!entrustId) throw new BadRequestException('先选一张委托单');
    if (!assignee) throw new BadRequestException('派工要指定人');
    const entrust = this.db.get<any>('SELECT * FROM lims_entrust WHERE tenant_id = ? AND id = ?', TENANT, entrustId);
    if (!entrust) throw new NotFoundException('委托单不存在');
    this.assertEntrustApprovedForSampling(entrust,'现场派工');
    const staff = this.fieldStaff().find((x) => x.account === assignee);
    if (!staff) throw new BadRequestException(`${assignee} 不是实验室的在用账号，派不了工`);
    const open = this.db.get<any>(
      "SELECT id, status FROM lims_field_job WHERE tenant_id = ? AND entrust_id = ? AND assignee = ? AND status IN ('dispatched','accepted')",
      TENANT, entrustId, assignee,
    );
    if (open) {
      throw new BadRequestException(`${staff.name} 手上这张单还没结束（${FIELD_JOB_LABEL[open.status as FieldJobStatus] ?? open.status}），不用重复派`);
    }

    const cleanTime = (v: unknown, label: string) => {
      const s = String(v ?? '').trim().replace('T', ' ');
      if (!s) return null;
      if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)) throw new BadRequestException(`${label}格式应为 2026-12-29 09:00`);
      return s.length === 16 ? `${s}:00` : s;
    };
    const plannedAt = cleanTime(body?.plannedAt, '计划开始时间');
    const plannedEndAt = cleanTime(body?.plannedEndAt, '计划结束时间');
    if (plannedAt && plannedEndAt && plannedEndAt <= plannedAt) throw new BadRequestException('结束时间必须晚于开始时间');

    const vehicleId = String(body?.vehicleId ?? '').trim();
    const instrumentIds = Array.from(new Set(this.parseIdList(body?.instrumentIds)));
    const schedule = this.scheduleConflicts({ ...body, plannedAt, plannedEndAt, vehicleId, instrumentIds });
    const force = body?.force === true || body?.force === 'true';
    const overrideReason = String(body?.overrideReason ?? '').trim();
    if (schedule.conflicts.length && !force) {
      throw new ConflictException({ message: '人员、车辆或仪器在该时段已有排单，请调整时间或填写原因后强制排单', conflicts: schedule.conflicts });
    }
    if (schedule.conflicts.length && force && overrideReason.length < 4) {
      throw new BadRequestException('强制覆盖排单冲突时必须填写至少 4 个字的调度说明');
    }

    const vehicle = vehicleId
      ? this.db.get<any>('SELECT plate_no, brand_model FROM lims_vehicle WHERE tenant_id = ? AND id = ?', TENANT, vehicleId)
      : null;
    const instrumentNames = instrumentIds.map((id) => {
      const eq = this.db.get<any>('SELECT code, name FROM lims_equipment WHERE tenant_id = ? AND id = ?', TENANT, id);
      return eq ? `${eq.code} ${eq.name}` : id;
    });
    const text = (v: unknown, max = 500) => String(v ?? '').trim().slice(0, max) || null;
    const siteAddress = text(body?.siteAddress, 300);
    const containerPlan = text(body?.containerPlan, 500);
    const preservation = text(body?.preservation, 500);
    const requirement = text(body?.requirement, 1000);
    const priority = String(body?.priority ?? 'normal');
    if (!['normal', 'urgent'].includes(priority)) throw new BadRequestException('优先级只能是普通/加急');

    const id = `job-${randomUUID().slice(0, 8)}`;
    const t = now();
    this.db.run(
      `INSERT INTO lims_field_job (
        id, tenant_id, entrust_id, assignee_id, assignee, assignee_name, planned_at, planned_end_at,
        site_address, vehicle_id, vehicle_name, instrument_ids, instrument_names,
        container_plan, preservation, requirement, conflict_override, override_reason,
        priority, status, created_by, created_at, updated_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, TENANT, entrustId, staff.id, assignee, staff.name, plannedAt, plannedEndAt,
      siteAddress, vehicleId || null, vehicle ? `${vehicle.plate_no} ${vehicle.brand_model ?? ''}`.trim() : null,
      JSON.stringify(instrumentIds), instrumentNames.join('；') || null,
      containerPlan, preservation, requirement, schedule.conflicts.length && force ? 1 : 0,
      schedule.conflicts.length && force ? overrideReason : null,
      priority, 'dispatched', actor?.name ?? '-', t, t,
    );
    this.audit('job', id, 'job.dispatch', {
      entrustNo: entrust.no, assignee, plannedAt, plannedEndAt, vehicleId, instrumentIds,
      containerPlan, preservation, conflicts: schedule.conflicts, force, overrideReason: overrideReason || null,
    }, actor?.account ?? '-');
    return { id, status: 'dispatched', assignee, assigneeName: staff.name, entrustNo: entrust.no, conflicts: schedule.conflicts };
  }

  acceptFieldJob(id: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const job = this.requireJob(id);
    if (job.status !== 'dispatched') {
      throw new BadRequestException(`当前是「${FIELD_JOB_LABEL[job.status as FieldJobStatus] ?? job.status}」，不是待接单`);
    }
    if (job.assignee !== actor?.account) throw new ForbiddenException('这张单派给别人了，接不了');
    let {lat,lng} = this.samplePosition(body);
    // (0,0) 是浏览器拿不到真实定位时的默认值（几内亚湾），存下来就是假坐标。
    // 宁可留空让审计知道"这次没定位到"，也不能在留痕里写一个不存在的位置。
    if (lat !== null && lng !== null && Math.abs(lat) < 0.5 && Math.abs(lng) < 0.5) { lat = null; lng = null; }
    const t = now();
    this.db.run(
      `UPDATE lims_field_job SET status = 'accepted', accepted_at = ?, accept_lat = ?, accept_lng = ?,
        accept_addr = ?, updated_at = ? WHERE tenant_id = ? AND id = ?`,
      t, lat, lng, String(body?.addr ?? '').trim() || null, t, TENANT, id,
    );
    this.audit('job', id, 'job.accept', { lat, lng, addr: body?.addr ?? null }, actor?.account ?? '-');
    return { id, status: 'accepted', acceptedAt: t, lat, lng };
  }

  rejectFieldJob(id: string, body: any, actor: { account?: string; name?: string }) {
    const job = this.requireJob(id);
    if (job.status !== 'dispatched') {
      throw new BadRequestException(`当前是「${FIELD_JOB_LABEL[job.status as FieldJobStatus] ?? job.status}」，不能拒单`);
    }
    if (job.assignee !== actor?.account) throw new ForbiddenException('这张单不是派给你的');
    const reason = String(body?.reason ?? '').trim();
    if (reason.length < 4) throw new BadRequestException('拒单要写清楚原因（至少 4 个字），调度要据此改派');
    const t = now();
    this.db.run(
      "UPDATE lims_field_job SET status = 'rejected', rejected_at = ?, rejected_reason = ?, updated_at = ? WHERE tenant_id = ? AND id = ?",
      t, reason, t, TENANT, id,
    );
    this.audit('job', id, 'job.reject', { reason }, actor?.account ?? '-');
    return { id, status: 'rejected', rejectedAt: t, reason };
  }

  finishFieldJob(id: string, body: any, actor: { account?: string; name?: string }) {
    const job = this.requireJob(id);
    if (job.status !== 'accepted') {
      throw new BadRequestException(`当前是「${FIELD_JOB_LABEL[job.status as FieldJobStatus] ?? job.status}」，先接单再报完成`);
    }
    if (job.assignee !== actor?.account) throw new ForbiddenException('这张单不是派给你的');
    const t = now();
    this.db.run(
      "UPDATE lims_field_job SET status = 'done', done_at = ?, done_note = ?, updated_at = ? WHERE tenant_id = ? AND id = ?",
      t, String(body?.note ?? '').trim() || null, t, TENANT, id,
    );
    // 完成不等于"实验室收到了"：还没接样的样品照样拦录入，这里只把话说明白
    const pending = Number(this.db.get<any>(
      "SELECT COUNT(*) AS c FROM lims_sample WHERE tenant_id = ? AND entrust_id = ? AND status = 'sampled'",
      TENANT, job.entrust_id,
    )?.c ?? 0);
    this.audit('job', id, 'job.done', { pendingReceive: pending }, actor?.account ?? '-');
    return { id, status: 'done', doneAt: t, pendingReceive: pending };
  }

  cancelFieldJob(id: string, body: any, actor: { account?: string; name?: string }) {
    const job = this.requireJob(id);
    if (!['dispatched', 'accepted'].includes(job.status)) {
      throw new BadRequestException(`当前是「${FIELD_JOB_LABEL[job.status as FieldJobStatus] ?? job.status}」，撤不了`);
    }
    const reason = String(body?.reason ?? '').trim();
    if (reason.length < 4) throw new BadRequestException('撤回要写清楚原因（至少 4 个字）');
    const t = now();
    this.db.run(
      "UPDATE lims_field_job SET status = 'cancelled', rejected_at = ?, rejected_reason = ?, updated_at = ? WHERE tenant_id = ? AND id = ?",
      t, `撤回：${reason}`, t, TENANT, id,
    );
    this.audit('job', id, 'job.cancel', { reason, prev: job.status }, actor?.account ?? '-');
    return { id, status: 'cancelled', reason };
  }

  private requireJob(id: string) {
    const job = this.db.get<any>('SELECT * FROM lims_field_job WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!job) throw new NotFoundException('派工单不存在');
    return job;
  }

  // ── 仪器数据导入 ────────────────────────────────────────────
  //
  // 仪器导出的文件（液相/气相/分光/滴定仪常见）：表头不统一、列顺序不固定、样品号还常常带空格。
  // 所以这里不做"一键直写"，而是三段式：
  //   1) 上传 → 解析 → 逐行匹配到「样品 + 检测项」，落成 preview（任何人可复核）
  //   2) 人工核对预览（哪行没匹配、哪行样品没接样）
  //   3) 确认写入 → 逐行走 enterResult（同一套判定/修约/审计，和手录完全同一条路）
  // 直接跳过预览把仪器文件写进结果库，是 LIMS 里最常见的造假入口。

  /** 上传即解析：只落预览，不动结果表 */
  previewImport(input: { filename?: string; mime?: string; source?: string; buf: Buffer }, actor: { account?: string; name?: string }) {
    const filename = String(input.filename ?? '').trim() || 'instrument.csv';
    if (!input.buf?.length) throw new BadRequestException('文件是空的');
    if (input.buf.length > 8 * 1024 * 1024) throw new BadRequestException('单个文件不能超过 8MB');
    const ext = filename.toLowerCase().split('.').pop() ?? '';
    if (!['csv', 'txt', 'tsv', 'xls', 'xlsx'].includes(ext)) {
      throw new BadRequestException('只认 CSV / TXT / XLSX：仪器导出的原始文件，不要传截图或 PDF');
    }

    const parsed = this.parseInstrument(input.buf, ext);
    const rows = parsed.rows.map((r) => this.matchImportRow(r));
    const ok = rows.filter((r) => r.status === 'ok').length;
    const blocked = rows.filter((r) => r.status === 'blocked').length;
    const unmatched = rows.filter((r) => r.status === 'unmatched').length;
    const stats = { rows: rows.length, ok, unmatched, blocked, applied: 0, failed: 0 };
    const id = `imp-${randomUUID().slice(0, 8)}`;
    const t = now();
    this.db.run(
      `INSERT INTO lims_import (id, tenant_id, kind, filename, mime, size, sha256, source, header_json, rows_json, stats_json, status, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, TENANT, ext === 'xlsx' || ext === 'xls' ? 'excel' : 'instrument',
      filename, String(input.mime ?? ''), input.buf.length, sha256(input.buf).slice(0, 32),
      String(input.source ?? '').trim() || null,
      JSON.stringify(parsed.header), JSON.stringify(rows), JSON.stringify(stats),
      'preview', actor?.account ?? '-', t, t,
    );
    this.audit('import', id, 'import.preview', { filename, rows: stats.rows, ok, unmatched, blocked }, actor?.account ?? '-');
    return { id, filename, status: 'preview', header: parsed.header, rows, stats };
  }

  listImports(limit?: string, scope?: string) {
    const n = Math.min(Math.max(Number(limit) || 20, 1), 100);
    // 结果导入和基础资料导入共用批次表：按 kind 前缀分开列，互不干扰
    const where = ['tenant_id = ?'];
    if (scope === 'master') where.push("kind LIKE 'master:%'");
    else if (scope === 'instrument') where.push("kind NOT LIKE 'master:%'");
    const rows = this.db.all<any>(
      `SELECT id, kind, filename, mime, size, sha256, source, header_json, stats_json, status, applied_at, created_by, created_at
         FROM lims_import WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`, TENANT, n,
    );
    return {
      rows: rows.map((r) => ({
        id: r.id, kind: r.kind, filename: r.filename, size: r.size, sha256: r.sha256, source: r.source,
        header: JSON.parse(r.header_json || '{}'), stats: JSON.parse(r.stats_json || '{}'),
        status: r.status, appliedAt: r.applied_at, createdBy: r.created_by, createdAt: r.created_at,
      })),
      labels: { preview: '待核对', applied: '已写入', discarded: '已放弃' },
    };
  }

  importDetail(id: string) {
    const row = this.requireImport(id);
    return {
      id: row.id, filename: row.filename, source: row.source, status: row.status,
      header: JSON.parse(row.header_json || '{}'), rows: JSON.parse(row.rows_json || '[]'),
      stats: JSON.parse(row.stats_json || '{}'), appliedAt: row.applied_at, createdAt: row.created_at,
    };
  }

  /** 确认写入：只写 status=ok 的行；每行仍走 enterResult（未接样的样品照样会被拦下） */
  applyImport(id: string, body: any, actor: { id?: string; account?: string; name?: string }) {
    const row = this.requireImport(id);
    // 基础资料批次（master:xxx）走另一条写入路径：写主数据而不是检测结果
    if (String(row.kind).startsWith('master:')) return this.applyMasterImport(row, body, actor);
    if (row.status !== 'preview') {
      throw new ConflictException(`这批是「${row.status === 'applied' ? '已写入' : '已放弃'}」，不能重复写；要再导请重新上传`);
    }
    const lines = Array.isArray(body?.lines) ? new Set(body.lines.map((n: unknown) => Number(n))) : null;
    const rows = JSON.parse(row.rows_json || '[]') as any[];
    let applied = 0;
    const failed: Array<{ line: number; sampleCode: string; itemName: string; reason: string }> = [];
    for (const r of rows) {
      if (r.status !== 'ok') continue;
      if (lines && !lines.has(r.line)) continue;
      try {
        const assigned=this.db.get<any>('SELECT equipment_id FROM lims_task WHERE tenant_id=? AND id=?',TENANT,r.taskId);
        if (!assigned?.equipment_id) throw new BadRequestException('请先在检测任务关联仪器，再确认导入');
        const out = this.enterResult(r.taskId, { result: r.result, unit: r.unit || undefined }, { id: actor.id, account: actor.account, name: actor.name });
        r.status = 'applied';
        r.stored = out.result;
        r.judge = out.judge;
        applied += 1;
      } catch (e) {
        r.status = 'failed';
        r.reason = (e as Error).message;
        failed.push({ line: r.line, sampleCode: r.sampleCode, itemName: r.itemName, reason: r.reason });
      }
    }
    const stats = {
      rows: rows.length,
      ok: rows.filter((r) => r.status === 'ok').length,
      applied: rows.filter((r) => r.status === 'applied').length,
      failed: rows.filter((r) => r.status === 'failed').length,
      unmatched: rows.filter((r) => r.status === 'unmatched').length,
      blocked: rows.filter((r) => r.status === 'blocked').length,
    };
    const t = now();
    this.db.run(
      "UPDATE lims_import SET rows_json = ?, stats_json = ?, status = 'applied', applied_at = ?, updated_at = ? WHERE id = ?",
      JSON.stringify(rows), JSON.stringify(stats), t, t, id,
    );
    this.audit('import', id, 'import.apply', { filename: row.filename, applied, failed: failed.length }, actor?.account ?? '-');
    return { id, status: 'applied', applied, failed, stats, rows };
  }

  discardImport(id: string, body: any, actor: { account?: string; name?: string }) {
    const row = this.requireImport(id);
    if (row.status === 'applied') throw new ConflictException('已写入的批次不能放弃；要纠正请对结果走变更申请');
    const reason = String(body?.reason ?? '').trim();
    if (reason && reason.length < 4) throw new BadRequestException('放弃原因至少 4 个字，写清楚为什么不采信这份文件');
    const t = now();
    this.db.run("UPDATE lims_import SET status = 'discarded', updated_at = ? WHERE id = ?", t, id);
    this.audit('import', id, 'import.discard', { filename: row.filename, reason: reason || null }, actor?.account ?? '-');
    return { id, status: 'discarded' };
  }

  private requireImport(id: string) {
    const row = this.db.get<any>('SELECT * FROM lims_import WHERE tenant_id = ? AND id = ?', TENANT, id);
    if (!row) throw new NotFoundException('导入批次不存在');
    return row;
  }

  // ── 基础资料导入：客户 / 人员资质 / 仪器设备 / 采样车辆 ──────
  //
  // 一线最常见的开局动作：把客户历年 Excel、人员上岗证台账、仪器清单整表搬进来。
  // 和仪器结果导入一样走"上传 → 预览 → 确认写入"，差别在于这里写的是主数据：
  //  · 按自然键去重（客户名称 / 证件编号 / 资产编号 / 车牌号），已存在就是"更新"而不是新建；
  //  · 字段走 RESOURCE_CONF 白名单，Excel 里多出来的列一律不落库；
  //  · 每行仍走 upsertResource，审计和台账里手工改是同一条链。

  private readonly MASTER_IMPORT: Record<string, {
    label: string; keyField: string; keyLabel: string; required: string[];
    fields: Array<[string, RegExp]>;
  }> = {
    customers: {
      label: '客户档案', keyField: 'name', keyLabel: '客户名称', required: ['name'],
      fields: [
        ['name', /^(客户名称|单位名称|公司名称|客户|委托单位|单位)$/],
        ['shortName', /^(客户简称|简称|缩写)$/],
        ['industry', /^(行业|行业类型|所属行业)$/],
        ['level', /^(客户等级|等级)$/],
        ['salesperson', /^(业务员|销售员|销售|客户经理)$/],
        ['contact', /^(联系人|对接人)$/],
        ['phone', /^(联系电话|电话|手机|手机号|联系方式)$/],
        ['email', /^(邮箱|电子邮箱|邮件)$/],
        ['address', /^(地址|单位地址|通讯地址)$/],
        ['invoiceTitle', /^(发票抬头|开票抬头|开票名称|发票名称|抬头)$/],
        ['taxNo', /^(税号|纳税人识别号|统一社会信用代码|信用代码)$/],
        ['bankName', /^(开户行|开户银行)$/],
        ['bankAccount', /^(银行账号|账号|开户账号)$/],
        ['status', /^(状态|客户状态)$/],
        ['note', /^(备注|说明)$/],
      ],
    },
    certs: {
      label: '人员资质', keyField: 'certNo', keyLabel: '上岗证编号', required: ['name', 'certNo'],
      fields: [
        ['name', /^(姓名|人员姓名|检测人员|人员)$/],
        ['account', /^(账号|登录账号|工号)$/],
        ['title', /^(岗位|职称|职务)$/],
        ['certNo', /^(上岗证编号|证书编号|证件编号|资质编号|上岗证号)$/],
        ['issuedBy', /^(发证机构|授权机构|颁发机构)$/],
        ['issuedDate', /^(授权日期|发证日期|颁发日期)$/],
        ['expireDate', /^(有效期至|到期日期|失效日期|有效期)$/],
        ['items', /^(授权项目|检测项目|授权范围|项目)$/],
        ['status', /^(状态)$/],
        ['note', /^(备注|说明)$/],
      ],
    },
    equipment: {
      label: '仪器设备', keyField: 'code', keyLabel: '资产编号', required: ['code', 'name'],
      fields: [
        ['code', /^(资产编号|仪器编号|设备编号|编号)$/],
        ['name', /^(设备名称|仪器名称|名称)$/],
        ['model', /^(规格型号|型号|规格)$/],
        ['category', /^(设备类别|类别|分类)$/],
        ['status', /^(状态|设备状态)$/],
        ['manufacturer', /^(品牌|厂家|制造商|生产厂家)$/],
        ['serialNo', /^(出厂编号|序列号)$/],
        ['location', /^(放置位置|位置|存放地点)$/],
        ['purchaseDate', /^(购置日期|采购日期)$/],
        ['calibrateDate', /^(上次校准日期|校准日期|检定日期)$/],
        ['calibrateDue', /^(校准有效期至|有效期至|检定有效期)$/],
        ['calibrateOrg', /^(校准机构|检定机构)$/],
        ['verifyDue', /^(期间核查到期|核查到期)$/],
        ['keeper', /^(保管人|责任人|使用人)$/],
        ['capability', /^(用途|可测项目|检测能力)$/],
        ['note', /^(备注|说明)$/],
      ],
    },
    vehicles: {
      label: '采样车辆', keyField: 'plateNo', keyLabel: '车牌号', required: ['plateNo'],
      fields: [
        ['plateNo', /^(车牌号|车牌|车号)$/],
        ['brandModel', /^(品牌车型|车型|车辆型号)$/],
        ['vehicleType', /^(车辆类型|用途|类型)$/],
        ['status', /^(状态|车辆状态)$/],
        ['seats', /^(核载人数|座位数|核载)$/],
        ['mileage', /^(当前里程|里程|公里数)$/],
        ['inspectionDue', /^(年检有效期|年检到期|检验有效期)$/],
        ['insuranceDue', /^(保险有效期|保险到期)$/],
        ['keeper', /^(保管人|驾驶员|司机)$/],
        ['note', /^(备注|说明)$/],
      ],
    },
  };

  /** 字段中文名：既用于导入模板，也用于报错文案（"缺必填：车牌号"比 "plateNo" 有用） */
  private masterColumnTitle(kind: string, camel: string): string {
    const map: Record<string, string> = {
      name: kind === 'customers' ? '客户名称' : kind === 'certs' ? '姓名' : '设备名称',
      shortName: '客户简称', industry: '行业', level: '客户等级', salesperson: '业务员',
      contact: '联系人', phone: '联系电话', email: '邮箱', address: '地址',
      invoiceTitle: '发票抬头', taxNo: '税号', bankName: '开户行', bankAccount: '银行账号',
      status: '状态', note: '备注',
      account: '登录账号', title: '岗位', certNo: '上岗证编号', issuedBy: '发证机构',
      issuedDate: '授权日期', expireDate: '有效期至', items: '授权项目',
      code: '资产编号', model: '规格型号', category: '设备类别', manufacturer: '厂家',
      serialNo: '出厂编号', location: '放置位置', purchaseDate: '购置日期',
      calibrateDate: '上次校准日期', calibrateDue: '校准有效期至', calibrateOrg: '校准机构',
      verifyDue: '期间核查到期', keeper: kind === 'vehicles' ? '保管人/驾驶员' : '保管人', capability: '用途/可测项目',
      plateNo: '车牌号', brandModel: '品牌车型', vehicleType: '车辆类型', seats: '核载人数',
      mileage: '当前里程', inspectionDue: '年检有效期', insuranceDue: '保险有效期',
    };
    return map[camel] ?? camel;
  }

  masterImportMeta() {
    return {
      kinds: Object.entries(this.MASTER_IMPORT).map(([kind, conf]) => ({
        kind,
        label: conf.label,
        keyLabel: conf.keyLabel,
        required: conf.required,
        columns: this.RESOURCE_CONF[kind].fields.map(([camel]) => ({
          camel,
          title: this.masterColumnTitle(kind, camel),
          required: conf.required.includes(camel),
        })),
      })),
      note: '表头按中文名识别，带括号说明或 * 号也能认出来；认不出的列会列出来但不写入。',
    };
  }

  /** 表头标准化：去掉括号说明、星号和空格，"客户名称(*)" 也能对上 "客户名称" */
  private normHeader(cell: string): string {
    return String(cell ?? '').replace(/[（(][^）)]*[）)]/g, '').replace(/[*＊\s]/g, '').trim();
  }

  private parseMasterMatrix(buf: Buffer, ext: string): string[][] {
    let matrix: string[][] = [];
    if (ext === 'xlsx' || ext === 'xls') {
      const wb = XLSX.read(buf, { type: 'buffer' });
      const first = wb.SheetNames[0];
      const sheet = first ? wb.Sheets[first] : null;
      const json = sheet ? XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: '' }) : [];
      matrix = (json as unknown as string[][]).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []));
    } else {
      const text = buf.toString('utf8').replace(/^\uFEFF/, '');
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const delim = this.pickDelimiter(lines.slice(0, 5).join('\n'));
      matrix = lines.map((l) => this.splitLine(l, delim).map((c) => c.trim()));
    }
    return matrix.filter((r) => r.some((c) => c.length > 0));
  }

  /** 解析 + 对照现有台账 → 预览（不写库） */
  previewMasterImport(input: { kind?: string; filename?: string; mime?: string; buf: Buffer }, actor: { account?: string; name?: string }) {
    const kind = String(input.kind ?? '').trim();
    const conf = this.MASTER_IMPORT[kind];
    if (!conf) throw new BadRequestException('导入对象只能是客户档案 / 人员资质 / 仪器设备 / 采样车辆');
    const filename = String(input.filename ?? '').trim() || 'master.csv';
    if (!input.buf?.length) throw new BadRequestException('文件是空的');
    if (input.buf.length > 8 * 1024 * 1024) throw new BadRequestException('单个文件不能超过 8MB');
    const ext = filename.toLowerCase().split('.').pop() ?? '';
    if (!['csv', 'txt', 'tsv', 'xls', 'xlsx'].includes(ext)) {
      throw new BadRequestException('只认 CSV / TXT / XLSX：Excel 请另存为 xlsx 或 csv，不要传截图');
    }

    const matrix = this.parseMasterMatrix(input.buf, ext);
    if (!matrix.length) throw new BadRequestException('文件里没有内容');
    const headerRow = matrix[0];
    const map: Record<string, number> = {};
    const recognized: string[] = [];
    const unrecognized: string[] = [];
    headerRow.forEach((cell, ci) => {
      const h = this.normHeader(cell);
      if (!h) return;
      const hit = conf.fields.find(([camel, re]) => map[camel] === undefined && re.test(h));
      if (hit) { map[hit[0]] = ci; recognized.push(h); } else unrecognized.push(String(cell).trim());
    });
    for (const req of conf.required) {
      if (map[req] === undefined) {
        throw new BadRequestException(`没认出「${this.masterColumnTitle(kind, req)}」这一列，表头里必须有它`);
      }
    }

    const table = this.RESOURCE_CONF[kind];
    const existing = this.db.all<any>(`SELECT * FROM ${table.table} WHERE tenant_id = ?`, TENANT);
    const keyCol = table.fields.find(([camel]) => camel === conf.keyField)?.[1] ?? 'name';
    const byKey = new Map<string, any>();
    for (const r of existing) {
      const k = String(r[keyCol] ?? '').trim();
      if (k) byKey.set(k.toLowerCase(), r);
    }

    const seen = new Set<string>();
    const rows: any[] = [];
    for (let i = 1; i < matrix.length; i += 1) {
      const cells = matrix[i];
      const data: Record<string, string> = {};
      for (const [camel, ci] of Object.entries(map)) data[camel] = String(cells[ci] ?? '').trim();
      const key = String(data[conf.keyField] ?? '').trim();
      const base = { line: i + 1, key, keyLabel: conf.keyLabel, data, id: null as string | null, action: 'new' as string, status: 'new' as string, reason: '' };
      if (!key) { rows.push({ ...base, status: 'error', reason: `${conf.keyLabel}为空，这一行不写` }); continue; }
      const missing = conf.required.filter((f) => !String(data[f] ?? '').trim());
      if (missing.length) {
        rows.push({ ...base, status: 'error', reason: `缺必填：${missing.map((f) => this.masterColumnTitle(kind, f)).join('、')}` });
        continue;
      }
      const lower = key.toLowerCase();
      if (seen.has(lower)) { rows.push({ ...base, status: 'error', reason: `文件内重复的${conf.keyLabel}：${key}` }); continue; }
      seen.add(lower);
      const old = byKey.get(lower);
      if (old) rows.push({ ...base, id: old.id, action: 'update', status: 'update', reason: `已存在，按${conf.keyLabel}更新` });
      else rows.push({ ...base, status: 'new' });
    }
    if (!rows.length) throw new BadRequestException('文件里只有表头，没有数据行');

    const stats = {
      rows: rows.length,
      created: rows.filter((r) => r.status === 'new').length,
      updated: rows.filter((r) => r.status === 'update').length,
      error: rows.filter((r) => r.status === 'error').length,
      applied: 0,
      failed: 0,
    };
    const id = `imp-${randomUUID().slice(0, 8)}`;
    const t = now();
    this.db.run(
      `INSERT INTO lims_import (id, tenant_id, kind, filename, mime, size, sha256, source, header_json, rows_json, stats_json, status, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, TENANT, `master:${kind}`, filename, String(input.mime ?? ''), input.buf.length, sha256(input.buf).slice(0, 32),
      null, JSON.stringify({ found: true, columns: headerRow.map((c) => String(c)), map, recognized, unrecognized }),
      JSON.stringify(rows), JSON.stringify(stats), 'preview', actor?.account ?? '-', t, t,
    );
    this.audit('import', id, 'master.preview', { kind, filename, rows: stats.rows, created: stats.created, updated: stats.updated, error: stats.error }, actor?.account ?? '-');
    return {
      id, filename, kind, label: conf.label, status: 'preview',
      header: { found: true, columns: headerRow.map((c) => String(c)), map, recognized, unrecognized },
      rows, stats,
    };
  }

  /** 确认写入：逐行 upsertResource；一行失败不影响其它行，失败原因写回预览表 */
  private applyMasterImport(row: any, body: any, actor: { account?: string; name?: string }) {
    const kind = String(row.kind).replace(/^master:/, '');
    const conf = this.MASTER_IMPORT[kind];
    if (!conf) throw new BadRequestException('导入对象不存在');
    if (row.status !== 'preview') {
      throw new ConflictException(`这批是「${row.status === 'applied' ? '已写入' : '已放弃'}」，不能重复写；要再导请重新上传`);
    }
    const lines = Array.isArray(body?.lines) ? new Set(body.lines.map((n: unknown) => Number(n))) : null;
    const rows = JSON.parse(row.rows_json || '[]') as any[];
    let applied = 0;
    const failed: Array<{ line: number; key: string; reason: string }> = [];
    for (const r of rows) {
      if (r.status !== 'new' && r.status !== 'update') continue;
      if (lines && !lines.has(r.line)) continue;
      try {
        // 预览到写入之间台账可能被人改过：更新时按 id 再确认一次，没了就按新建走
        const existing = r.id
          ? this.db.get<any>(`SELECT id FROM ${this.RESOURCE_CONF[kind].table} WHERE tenant_id = ? AND id = ?`, TENANT, r.id)
          : null;
        const out = this.upsertResource(kind, existing ? r.id : null, r.data, actor);
        r.status = 'applied';
        r.action = existing ? 'updated' : 'created';
        r.id = out.id;
        applied += 1;
      } catch (e) {
        r.status = 'failed';
        r.reason = (e as Error).message;
        failed.push({ line: r.line, key: r.key, reason: r.reason });
      }
    }
    const stats = {
      rows: rows.length,
      created: rows.filter((r) => r.action === 'created').length,
      updated: rows.filter((r) => r.action === 'updated').length,
      error: rows.filter((r) => r.status === 'error').length,
      applied,
      failed: rows.filter((r) => r.status === 'failed').length,
    };
    const t = now();
    this.db.run(
      "UPDATE lims_import SET rows_json = ?, stats_json = ?, status = 'applied', applied_at = ?, updated_at = ? WHERE id = ?",
      JSON.stringify(rows), JSON.stringify(stats), t, t, row.id,
    );
    this.audit('import', row.id, 'master.apply', { kind, filename: row.filename, applied, failed: failed.length }, actor?.account ?? '-');
    return { id: row.id, status: 'applied', kind, label: conf.label, applied, failed, stats, rows };
  }

  /** 解析成二维表：xlsx 走库，csv/txt 走自己拆（仪器的 txt 常是 tab 分隔 + 引号包裹） */
  private parseInstrument(buf: Buffer, ext: string): {
    header: { found: boolean; columns: string[]; map: Record<string, number>; sheet?: string };
    rows: Array<{ line: number; sampleCode: string; sampleName: string; itemName: string; result: string; unit: string }>;
  } {
    let matrix: string[][] = [];
    let sheetName = '';
    if (ext === 'xlsx' || ext === 'xls') {
      const wb = XLSX.read(buf, { type: 'buffer' });
      const first = wb.SheetNames[0];
      sheetName = first ?? '';
      const sheet = first ? wb.Sheets[first] : null;
      const json = sheet ? XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: '' }) : [];
      matrix = (json as unknown as string[][]).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []));
    } else {
      const text = buf.toString('utf8').replace(/^\uFEFF/, '');
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const delim = this.pickDelimiter(lines.slice(0, 5).join('\n'));
      matrix = lines.map((l) => this.splitLine(l, delim).map((c) => c.trim()));
    }
    matrix = matrix.filter((r) => r.some((c) => c.length > 0));

    const headKeys: Array<[string, RegExp]> = [
      ['sampleCode', /样品(编号|号|编码)|sample\s*(id|no|code)|^编号$/i],
      ['sampleName', /样品名称|sample\s*name/i],
      ['itemName', /检测?(项目|参数)|分析项|项目|参数|item|analyte|parameter/i],
      ['result', /结果|测定值|检测值|浓度|含量|result|value|conc/i],
      ['unit', /单位|unit/i],
    ];
    // 表头行 = 前 10 行里同时认出"样品号"和"结果"的那行；仪器文件常在前几行写仪器名/日期
    let headIdx = -1;
    let map: Record<string, number> = {};
    for (let i = 0; i < Math.min(matrix.length, 10); i += 1) {
      const found: Record<string, number> = {};
      matrix[i].forEach((cell, ci) => {
        for (const [key, re] of headKeys) {
          if (found[key] === undefined && re.test(cell)) { found[key] = ci; break; }
        }
      });
      if (found.sampleCode !== undefined && found.result !== undefined) { headIdx = i; map = found; break; }
    }
    const hasHeader = headIdx >= 0;
    // 没表头就按"样品号 / 项目 / 结果 / 单位"的固定列位读，并在预览里明确告诉用户"没认到表头"
    if (!hasHeader) map = { sampleCode: 0, itemName: 1, result: 2, unit: 3 };

    const headerRow = hasHeader ? matrix[headIdx] : [];
    const body = matrix.slice(hasHeader ? headIdx + 1 : 0);
    const rows = body
      .map((cells, i) => ({
        line: (hasHeader ? headIdx + 1 : 0) + i + 1,
        sampleCode: String(cells[map.sampleCode] ?? '').trim(),
        sampleName: map.sampleName !== undefined ? String(cells[map.sampleName] ?? '').trim() : '',
        itemName: String(cells[map.itemName ?? 1] ?? '').trim(),
        result: String(cells[map.result] ?? '').trim(),
        unit: map.unit !== undefined ? String(cells[map.unit] ?? '').trim() : '',
      }))
      .filter((r) => r.sampleCode || r.itemName || r.result);
    if (!rows.length) throw new BadRequestException('文件里没解析出数据行：确认这份是仪器导出的原始结果文件，不是空白模板');

    return {
      header: { found: hasHeader, columns: headerRow.map((c) => String(c)), map, sheet: sheetName || undefined },
      rows,
    };
  }

  private pickDelimiter(sample: string): string {
    const count = (ch: string) => sample.split(ch).length - 1;
    const tab = count('\t');
    const semi = count(';');
    const comma = count(',');
    if (tab >= semi && tab >= comma && tab > 0) return '\t';
    if (semi > comma) return ';';
    return ',';
  }

  /** 拆一行：支持双引号包裹（仪器导出的样品名里常带逗号）、"" 转义 */
  private splitLine(line: string, delim: string): string[] {
    const out: string[] = [];
    let cur = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
        else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delim) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  /** 一行 → 匹配到「样品 + 检测项 + 任务」，并把不能写的原因说清楚 */
  private matchImportRow(r: { line: number; sampleCode: string; sampleName: string; itemName: string; result: string; unit: string }) {
    const base = { ...r, taskId: null as string | null, entrustNo: '', sampleStatus: '', status: 'unmatched' as string, reason: '' };
    if (!r.sampleCode) return { ...base, reason: '没有样品编号' };
    if (!r.itemName) return { ...base, reason: '没有检测项目' };
    if (!r.result) return { ...base, reason: '结果为空' };

    const sample = this.db.get<any>(
      'SELECT s.*, e.no AS entrustNo FROM lims_sample s JOIN lims_entrust e ON e.id = s.entrust_id WHERE s.tenant_id = ? AND s.code = ?',
      TENANT, r.sampleCode,
    );
    if (!sample) return { ...base, reason: `样品 ${r.sampleCode} 不在这套台账里` };
    const items = this.db.all<any>('SELECT * FROM lims_item WHERE tenant_id = ?', TENANT);
    const hit = this.matchItem(items, r.itemName);
    if (!hit) return { ...base, entrustNo: sample.entrustNo, sampleStatus: sample.status, reason: `项目「${r.itemName}」不在项目库里` };
    const item = hit.item;
    const task = this.db.get<any>(
      'SELECT * FROM lims_task WHERE tenant_id = ? AND sample_id = ? AND item_id = ?', TENANT, sample.id, item.id,
    );
    if (!task) {
      // 把"这个样品到底有哪些项"直接说出来：检测员看到提示就能自己判断是加项还是导错文件，
      // 不用再翻任务单列表对一遍（这一步每天要重复几十次，省下来的就是人效）。
      const have = this.db
        .all<any>(
          `SELECT i.name FROM lims_task t JOIN lims_item i ON i.id = t.item_id
            WHERE t.tenant_id = ? AND t.sample_id = ? ORDER BY i.sort`, TENANT, sample.id,
        )
        .map((x) => x.name);
      return {
        ...base, entrustNo: sample.entrustNo, sampleStatus: sample.status,
        reason: `样品 ${r.sampleCode} 没有「${item.name}」这个检测项（现有：${have.length ? have.join('、') : '还没建项'}），先在任务单里加项`,
      };
    }
    const common = { ...base, taskId: task.id, itemName: item.name, matchHow: hit.how, entrustNo: sample.entrustNo, sampleStatus: sample.status };
    if (!sample.received_at) return { ...common, status: 'blocked', reason: `样品 ${r.sampleCode} 还没接样，先在移动端扫码接样` };
    if (task.status !== 'pending' && task.status !== 'entered') {
      return { ...common, status: 'blocked', reason: `该检测项已到「${TASK_STATUS_LABEL[task.status as TaskStatus] ?? task.status}」，结果锁定` };
    }
    // 单位：文件里带了就用文件里的，没带就沿用项目默认单位（calcResult 内部会再换算）
    // 但"能不能换算"必须在预览阶段就说清楚：mg/L（水质）和 μg/m³（空气）不同量纲，
    // 硬写进去只会得到一条失败记录，让人以为系统坏了。这里提前挡，并说明白为什么。
    const unitIn = String(r.unit ?? '').trim();
    const unit = String(item.unit ?? '').trim();
    if (unitIn && unit && unitIn !== unit && !UNIT_CONVERSIONS.some((x) => x.from === unitIn && x.to === unit)) {
      return {
        ...common, status: 'unmatched', unit: unitIn,
        reason: `文件单位「${unitIn}」不能换算成项目单位「${unit}」（不同量纲，例如水的 mg/L 与空气的 μg/m³），确认是不是同一类样品`,
      };
    }
    return { ...common, status: 'ok', unit: unitIn || unit, reason: '' };
  }

  /**
   * 项目名匹配：仪器导出的项目名常带方法/介质后缀（"苯（活性炭管）"、"COD-重铬酸钾法"）。
   * 这里只放宽"名称后面跟了分界符"，绝不做模糊包含——否则"苯乙烯"会被写进"苯"的结果里，
   * 这种串项错误在报告上是致命缺陷，宁可判未匹配让人来选。
   */
  private matchItem(items: any[], raw: string): { item: any; how: 'exact' | 'code' | 'prefix' } | null {
    const name = raw.trim();
    if (!name) return null;
    for (const it of items) if (String(it.name ?? '').trim() === name) return { item: it, how: 'exact' };
    for (const it of items) if (String(it.code ?? '').trim().toLowerCase() === name.toLowerCase()) return { item: it, how: 'code' };
    const esc = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const boundary = '(\\s|[-_/·,，:：0-9]|[（(\\[])';
    for (const it of items) {
      const n = String(it.name ?? '').trim();
      if (!n) continue;
      if (new RegExp(`^${esc(n)}${boundary}`).test(name)) return { item: it, how: 'prefix' };
      if (new RegExp(`^${esc(name)}${boundary}`).test(n)) return { item: it, how: 'prefix' };
    }
    return null;
  }

  // ── 内部工具 ────────────────────────────────────────────────

  /** 取签名档案里的手写图；签的瞬间复制进 lims_sign，之后改档案不影响历史签名 */
  private signatureImage(account?: string): string | null {
    if (!account) return null;
    const row = this.db.get<any>(
      'SELECT image FROM lims_sign_profile WHERE tenant_id = ? AND account = ?', TENANT, account,
    );
    return row?.image ?? null;
  }

  private verifyUrl(no: string, code: string): string {
    return `${PUBLIC_BASE}/#/lims/verify?no=${encodeURIComponent(no)}&d=${code}`;
  }

  private async qrDataUrl(text: string): Promise<string | null> {
    try {
      return await QRCode.toDataURL(text, { margin: 0, width: 200, errorCorrectionLevel: 'M' });
    } catch {
      return null; // 二维码画不出来不阻断出报告，纸面还有短码和网址
    }
  }

  // ── 编号规则 ────────────────────────────────────────────────
  //
  // 三家客户三个编号习惯：A 家要 WT202612290001，B 家要 WT-2026-0001（按年重置），
  // C 家要"合同前缀 + 年月 + 3 位"。所以编号不能写死在代码里。
  // 但"可配置"有个坑：改规则不能动历史单号，也不能让新旧号撞车。
  // 所以这里只改"下一次取号怎么拼"，历史行一律不重写；取号后还会对目标表查一次重号。

  /** 编号对象：决定取号落在哪张表、哪个字段，也决定"无规则时"回退到旧格式的 key */
  private readonly CODE_KINDS: Array<{ kind: string; label: string; legacyKey: string; table: string; col: string }> = [
    { kind: 'entrust', label: '委托单号', legacyKey: 'WT', table: 'lims_entrust', col: 'no' },
    { kind: 'contract', label: '合同号', legacyKey: 'HT', table: 'lims_entrust', col: 'contract_no' },
    { kind: 'sample', label: '样品编号', legacyKey: 'YP', table: 'lims_sample', col: 'code' },
    { kind: 'report', label: '报告编号', legacyKey: 'BG', table: 'lims_report', col: 'no' },
    { kind: 'sample_doc', label: '样品流转单号', legacyKey: 'SB', table: 'lims_sample_doc', col: 'no' },
    { kind: 'qc_sample', label: 'QC实物样编号', legacyKey: 'QC', table: 'lims_qc_sample', col: 'code' },
  ];

  private readonly CODE_DATE_FORMATS = ['yyyyMMdd', 'yyyyMM', 'yyyy', 'yyMMdd', 'yyMM', 'MMdd'];
  private readonly CODE_RESET_LABELS: Record<string, string> = { day: '按日', month: '按月', year: '按年', never: '不重置' };

  /** 首次启动给三类编号各灌一条"和老格式完全等价"的规则；已有规则不覆盖 */
  private ensureCodeRules(): void {
    const t = now();
    const defaults: Record<string, string> = { entrust: 'WT', sample: 'YP', report: 'BG', contract: 'HT', sample_doc: 'SB', qc_sample: 'QC' };
    for (const conf of this.CODE_KINDS) {
      const exists = this.db.get<{ id: string }>('SELECT id FROM lims_code_rule WHERE tenant_id = ? AND kind = ?', TENANT, conf.kind);
      if (exists) continue;
      const segments = [
        { type: 'text', value: defaults[conf.kind] },
        { type: 'date', format: 'yyyyMMdd' },
        { type: 'seq' },
      ];
      this.db.run(
        `INSERT INTO lims_code_rule (id, tenant_id, kind, label, enabled, segments, separator, reset_period, seq_length, start_seq, updated_by, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        `cdr-${randomUUID().slice(0, 8)}`, TENANT, conf.kind, conf.label, 1,
        JSON.stringify(segments), '', 'day', 4, 1, 'system', t,
      );
    }
    // 开发期曾把 sample_doc 规则以空前缀初始化：补上 SB 前缀，不改用户已维护过的规则
    this.db.run(
      `UPDATE lims_code_rule SET segments = ? WHERE tenant_id = ? AND kind = 'sample_doc' AND segments LIKE '%{"type":"text"}%'`,
      JSON.stringify([{ type: 'text', value: 'SB' }, { type: 'date', format: 'yyyyMMdd' }, { type: 'seq' }]), TENANT,
    );
  }

  /** 一条规则的当前配置 + 未来 3 个示例号（预览不吃号，只看） */
  private codeRuleView(row: any) {
    const segments = this.parseSegments(row.segments);
    const enabled = row.enabled === 1;
    const legacyKey = this.CODE_KINDS.find((k) => k.kind === row.kind)?.legacyKey ?? 'XX';
    // 停用 ≠ 没号：走的是旧格式，预览也必须给旧格式的下一个号，否则页面上会骗人
    let preview: string[];
    let next = 0;
    let skipped = 0;
    const takenOf = (no: string) => (this.db.get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM ${this.codeKindTable(row.kind)} WHERE tenant_id = ? AND ${this.codeKindCol(row.kind)} = ?`, TENANT, no,
    )?.c ?? 0) > 0;
    if (enabled) {
      const period = this.codePeriod(row.reset_period);
      const used = this.db.get<{ seq: number }>(
        'SELECT seq FROM lims_seq WHERE tenant_id = ? AND key = ? AND day = ?', TENANT, `rule:${row.kind}`, period,
      )?.seq;
      // 预览要和真实取号同口径：撞上已有单号就顺延，否则页面上给的号和实际发出去的号不一样
      let cursor = used ? used + 1 : Math.max(1, Number(row.start_seq) || 1);
      let first = 0;
      const list: string[] = [];
      for (let guard = 0; guard < 200 && list.length < 3; guard++, cursor++) {
        const code = this.renderCode(segments, row.separator, cursor, Number(row.seq_length) || 4);
        if (takenOf(code)) { skipped++; continue; }
        if (!list.length) first = cursor;
        list.push(code);
      }
      preview = list;
      next = first || cursor;
    } else {
      const d = day().replace(/-/g, '');
      const used = this.db.get<{ seq: number }>(
        'SELECT seq FROM lims_seq WHERE tenant_id = ? AND key = ? AND day = ?', TENANT, legacyKey, d,
      )?.seq;
      next = (used ?? 0) + 1;
      preview = [0, 1, 2].map((i) => `${legacyKey}${d}${String(next + i).padStart(4, '0')}`);
    }
    return {
      kind: row.kind,
      label: row.label,
      enabled,
      segments,
      separator: row.separator ?? '',
      resetPeriod: row.reset_period,
      resetLabel: this.CODE_RESET_LABELS[row.reset_period] ?? row.reset_period,
      seqLength: Number(row.seq_length) || 4,
      startSeq: Number(row.start_seq) || 1,
      nextSeq: next,
      lastNo: row.last_no ?? null,
      updatedBy: row.updated_by ?? null,
      updatedAt: row.updated_at,
      preview,
      /** 预览号来自规则还是旧格式回退：前端据此把"停用后按旧格式取号"说清楚 */
      previewSource: enabled ? 'rule' : 'legacy',
      /** 预览时被跳过的已占用号个数：让用户知道起始号改小也不会重复发号 */
      previewSkipped: skipped,
      /** 预览号和已有单据撞了：保存前就该提示，别等取号才发现 */
      previewConflict: enabled && preview.length > 0 && takenOf(preview[0]),
      legacyKey,
    };
  }

  private codeKindTable(kind: string): string {
    return this.CODE_KINDS.find((k) => k.kind === kind)?.table ?? 'lims_entrust';
  }
  private codeKindCol(kind: string): string {
    return this.CODE_KINDS.find((k) => k.kind === kind)?.col ?? 'no';
  }

  /** 规则段：最多 6 段、必须有且只有一个流水号段；不合法直接 400，别让坏规则进库 */
  private parseSegments(raw: unknown): Array<{ type: string; value?: string; format?: string }> {
    let arr: any = raw;
    if (typeof raw === 'string') {
      try { arr = JSON.parse(raw); } catch { throw new BadRequestException('编号段不是合法 JSON'); }
    }
    if (!Array.isArray(arr) || !arr.length) throw new BadRequestException('编号规则至少要有一个段');
    if (arr.length > 6) throw new BadRequestException('编号规则最多 6 段，太长了单据上印不下');
    let seqCount = 0;
    const out = arr.map((s: any, i: number) => {
      const type = String(s?.type ?? '');
      if (type === 'text') {
        const value = String(s?.value ?? '').trim();
        if (!value) throw new BadRequestException(`第 ${i + 1} 段是固定文本，但不能为空`);
        if (value.length > 12) throw new BadRequestException(`第 ${i + 1} 段固定文本最长 12 个字符`);
        if (/\s/.test(value)) throw new BadRequestException(`第 ${i + 1} 段固定文本里不能有空格`);
        return { type, value };
      }
      if (type === 'date') {
        const format = String(s?.format ?? 'yyyyMMdd');
        if (!this.CODE_DATE_FORMATS.includes(format)) throw new BadRequestException(`不支持的日期格式：${format}`);
        return { type, format };
      }
      if (type === 'seq') { seqCount += 1; return { type }; }
      throw new BadRequestException(`第 ${i + 1} 段的类型不认识`);
    });
    if (seqCount !== 1) throw new BadRequestException('编号规则里必须有且只有一个流水号段（否则会撞号）');
    return out;
  }

  private codePeriod(reset: string): string {
    const d = day();
    if (reset === 'month') return d.slice(0, 7).replace('-', '');
    if (reset === 'year') return d.slice(0, 4);
    if (reset === 'never') return 'all';
    return d.replace(/-/g, '');
  }

  private renderCode(segments: Array<{ type: string; value?: string; format?: string }>, separator: string, seq: number, seqLength: number): string {
    const [yy, mm, dd] = day().split('-');
    const parts = segments.map((s) => {
      if (s.type === 'text') return s.value ?? '';
      if (s.type === 'seq') return String(seq).padStart(Math.min(Math.max(seqLength, 1), 8), '0');
      switch (s.format) {
        case 'yyyy': return yy;
        case 'yyyyMM': return `${yy}${mm}`;
        case 'yyMM': return `${yy.slice(2)}${mm}`;
        case 'yyMMdd': return `${yy.slice(2)}${mm}${dd}`;
        case 'MMdd': return `${mm}${dd}`;
        default: return `${yy}${mm}${dd}`;
      }
    });
    return parts.join(separator ?? '');
  }

  /** 取号：有启用规则按规则拼，没规则回退旧格式；撞到已有单号就顺延，最多试 50 次 */
  private nextNumberFor(kind: string, legacyKey: string): string {
    const rule = this.db.get<any>(
      'SELECT * FROM lims_code_rule WHERE tenant_id = ? AND kind = ? AND enabled = 1', TENANT, kind,
    );
    if (!rule) return this.nextNo(legacyKey); // 老库/停用：保持原样

    const segments = this.parseSegments(rule.segments);
    const period = this.codePeriod(rule.reset_period);
    const seqLength = Math.min(Math.max(Number(rule.seq_length) || 4, 1), 8);
    const startAt = Math.max(1, Number(rule.start_seq) || 1);
    const key = `rule:${kind}`;
    let seq = this.db.get<{ seq: number }>('SELECT seq FROM lims_seq WHERE tenant_id = ? AND key = ? AND day = ?', TENANT, key, period)?.seq ?? startAt - 1;
    const table = this.codeKindTable(kind);
    const col = this.codeKindCol(kind);
    for (let guard = 0; guard < 50; guard += 1) {
      seq += 1;
      const no = this.renderCode(segments, rule.separator ?? '', seq, seqLength);
      const dup = this.db.get<{ c: number }>(`SELECT COUNT(*) AS c FROM ${table} WHERE tenant_id = ? AND ${col} = ?`, TENANT, no);
      if ((dup?.c ?? 0) > 0) continue; // 手工改过号/规则换过：顺延一个，别撞
      this.db.run(
        `INSERT INTO lims_seq (tenant_id, key, day, seq) VALUES (?,?,?,?)
         ON CONFLICT(tenant_id, key, day) DO UPDATE SET seq = excluded.seq`,
        TENANT, key, period, seq,
      );
      this.db.run('UPDATE lims_code_rule SET last_no = ?, updated_at = ? WHERE tenant_id = ? AND kind = ?', no, now(), TENANT, kind);
      return no;
    }
    throw new ConflictException('连续 50 个编号都已存在，请调整编号规则的起始流水号再取号');
  }

  codeRules() {
    const rows = this.db.all<any>('SELECT * FROM lims_code_rule WHERE tenant_id = ?', TENANT);
    const order = this.CODE_KINDS.map((k) => k.kind);
    rows.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    return {
      kinds: rows.map((r) => this.codeRuleView(r)),
      tokens: [
        { type: 'text', label: '固定文本', hint: '如 WT、HT、客户前缀，最长 12 个字符' },
        { type: 'date', label: '日期', hint: '按当天日期拼，支持 yyyyMMdd / yyyyMM / yyMMdd / yyyy / MMdd' },
        { type: 'seq', label: '流水号', hint: '按重置周期递增，位数可配' },
      ],
      dateFormats: this.CODE_DATE_FORMATS,
      resetOptions: Object.entries(this.CODE_RESET_LABELS).map(([value, label]) => ({ value, label })),
      note: '改规则只影响之后新建的单据，历史单号不改；取号时若撞上已有单号会自动顺延。',
    };
  }

  saveCodeRule(kind: string, body: any, actor: { account?: string; name?: string }) {
    const conf = this.CODE_KINDS.find((k) => k.kind === kind);
    if (!conf) throw new BadRequestException('编号对象不存在');
    const row = this.db.get<any>('SELECT * FROM lims_code_rule WHERE tenant_id = ? AND kind = ?', TENANT, kind);
    if (!row) throw new NotFoundException('编号规则不存在，请重启服务初始化默认规则');

    const segments = this.parseSegments(body?.segments ?? row.segments);
    const separator = String(body?.separator ?? row.separator ?? '');
    if (separator.length > 2) throw new BadRequestException('段间连接符最多 2 个字符');
    const resetPeriod = String(body?.resetPeriod ?? row.reset_period);
    if (!Object.prototype.hasOwnProperty.call(this.CODE_RESET_LABELS, resetPeriod)) throw new BadRequestException('重置周期只能是按日/按月/按年/不重置');
    const seqLength = Math.min(Math.max(Number(body?.seqLength ?? row.seq_length) || 4, 1), 8);
    const startSeq = Math.min(Math.max(Number(body?.startSeq ?? row.start_seq) || 1, 1), 99999999);
    const enabled = body?.enabled === undefined ? row.enabled === 1 : (body.enabled === true || body.enabled === 1);
    this.db.run(
      `UPDATE lims_code_rule SET enabled = ?, segments = ?, separator = ?, reset_period = ?, seq_length = ?, start_seq = ?, updated_by = ?, updated_at = ?
       WHERE tenant_id = ? AND kind = ?`,
      enabled ? 1 : 0, JSON.stringify(segments), separator, resetPeriod, seqLength, startSeq,
      actor?.name ?? actor?.account ?? '-', now(), TENANT, kind,
    );
    const after = this.db.get<any>('SELECT * FROM lims_code_rule WHERE tenant_id = ? AND kind = ?', TENANT, kind);
    const view = this.codeRuleView(after);
    this.audit('numbering', kind, 'numbering.update', {
      label: conf.label,
      before: { segments: JSON.parse(row.segments || '[]'), separator: row.separator, resetPeriod: row.reset_period, seqLength: row.seq_length, startSeq: row.start_seq, enabled: row.enabled === 1 },
      after: { segments: view.segments, separator: view.separator, resetPeriod: view.resetPeriod, seqLength: view.seqLength, startSeq: view.startSeq, enabled: view.enabled },
    }, actor?.account ?? '-');
    return view;
  }

  /** 已发出去的号：证明"改规则不动历史号"，评审和客户迁移都要看这个 */
  issuedNumbers(kind: string, limit = 12) {
    const conf = this.CODE_KINDS.find((k) => k.kind === kind);
    if (!conf) throw new BadRequestException('编号对象不存在');
    const lim = Math.min(Math.max(Number(limit) || 12, 1), 100);
    let rows: any[];
    if (kind === 'sample') {
      rows = this.db.all<any>(
        `SELECT s.code AS no, s.name AS title, s.created_at AS at, e.client AS client, e.created_by AS by
           FROM lims_sample s LEFT JOIN lims_entrust e ON e.id = s.entrust_id AND e.tenant_id = s.tenant_id
          WHERE s.tenant_id = ? ORDER BY s.created_at DESC LIMIT ${lim}`, TENANT,
      );
    } else if (kind === 'report') {
      rows = this.db.all<any>(
        `SELECT no, title, client, created_at AS at, created_by AS by FROM lims_report
          WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ${lim}`, TENANT,
      );
    } else {
      rows = this.db.all<any>(
        `SELECT no, client, client AS title, created_at AS at, created_by AS by FROM lims_entrust
          WHERE tenant_id = ? ORDER BY created_at DESC LIMIT ${lim}`, TENANT,
      );
    }
    const total = this.db.get<{ c: number }>(
      `SELECT COUNT(*) AS c FROM ${conf.table} WHERE tenant_id = ?`, TENANT,
    )?.c ?? 0;
    return {
      kind,
      label: conf.label,
      total,
      rows: rows.map((r) => ({ no: r.no ?? '', title: r.title ?? '', client: r.client ?? '', at: r.at ?? '', by: r.by ?? '' })),
    };
  }

  /** 只预览不落库：前端拖段/改位数时联动显示，不用先保存 */
  previewCodeRule(kind: string, body: any) {
    const conf = this.CODE_KINDS.find((k) => k.kind === kind);
    const segments = this.parseSegments(body?.segments);
    const separator = String(body?.separator ?? '');
    if (separator.length > 2) throw new BadRequestException('段间连接符最多 2 个字符');
    const resetPeriod = String(body?.resetPeriod ?? 'day');
    if (!Object.prototype.hasOwnProperty.call(this.CODE_RESET_LABELS, resetPeriod)) throw new BadRequestException('重置周期不认识');
    const seqLength = Math.min(Math.max(Number(body?.seqLength) || 4, 1), 8);
    const startSeq = Math.min(Math.max(Number(body?.startSeq) || 1, 1), 99999999);
    // 预览和真实取号同口径：撞上已有单号自动顺延，页面上给的号就是真会发出去的号
    const preview: string[] = [];
    let skipped = 0;
    for (let cursor = startSeq, guard = 0; guard < 200 && preview.length < 3; guard++, cursor++) {
      const code = this.renderCode(segments, separator, cursor, seqLength);
      const taken = conf
        ? (this.db.get<{ c: number }>(
            `SELECT COUNT(*) AS c FROM ${conf.table} WHERE tenant_id = ? AND ${conf.col} = ?`, TENANT, code,
          )?.c ?? 0) > 0
        : false;
      if (taken) { skipped++; continue; }
      preview.push(code);
    }
    return { segments, separator, resetPeriod, seqLength, startSeq, preview, previewSkipped: skipped };
  }

  private nextNo(key: string) {
    const d = day().replace(/-/g, '');
    const row = this.db.get<any>('SELECT seq FROM lims_seq WHERE tenant_id = ? AND key = ? AND day = ?', TENANT, key, d);
    const seq = (row?.seq ?? 0) + 1;
    if (row) this.db.run('UPDATE lims_seq SET seq = ? WHERE tenant_id = ? AND key = ? AND day = ?', seq, TENANT, key, d);
    else this.db.run('INSERT INTO lims_seq (tenant_id, key, day, seq) VALUES (?,?,?,?)', TENANT, key, d, seq);
    return `${key}${d}${String(seq).padStart(4, '0')}`;
  }

  private assertOrgPermission(actor: { role?: string; perms?: string[] }) {
    if (actor?.role !== 'admin' && !(actor?.perms ?? []).includes('*') && !(actor?.perms ?? []).includes('lims:org')) {
      throw new ForbiddenException('没有组织架构管理权限');
    }
  }

  /** 组织架构：部门与岗位主数据，所有读写均限定当前租户。 */
  organization(actor: { role?: string; perms?: string[] }) {
    this.assertOrgPermission(actor);
    const departments = this.db.all<any>(
      `SELECT d.*, p.name AS parent_name FROM lims_department d
       LEFT JOIN lims_department p ON p.id=d.parent_id AND p.tenant_id=d.tenant_id
       WHERE d.tenant_id=? ORDER BY d.code,d.name`, TENANT,
    ).map((r) => ({ id:r.id, code:r.code, name:r.name, parentId:r.parent_id, parentName:r.parent_name, manager:r.manager, status:r.status, note:r.note, createdAt:r.created_at, updatedAt:r.updated_at }));
    const positions = this.db.all<any>(
      `SELECT p.*, d.name AS department_name FROM lims_position p
       LEFT JOIN lims_department d ON d.id=p.department_id AND d.tenant_id=p.tenant_id
       WHERE p.tenant_id=? ORDER BY d.name,p.code,p.name`, TENANT,
    ).map((r) => ({ id:r.id, code:r.code, name:r.name, departmentId:r.department_id, departmentName:r.department_name, responsibilities:r.responsibilities, status:r.status, note:r.note }));
    return { departments, positions, summary:{ departments:departments.length, positions:positions.length, enabledDepartments:departments.filter(x=>x.status==='启用').length, enabledPositions:positions.filter(x=>x.status==='启用').length } };
  }

  upsertDepartment(id: string | null, body: any, actor: { account?: string; name?: string; role?: string; perms?: string[] }) {
    this.assertOrgPermission(actor);
    const code=String(body?.code??'').trim(), name=String(body?.name??'').trim();
    if(!code || !name) throw new BadRequestException('部门编码和名称必填');
    const parentId=String(body?.parentId??'').trim()||null;
    if(parentId && (!this.db.get('SELECT id FROM lims_department WHERE tenant_id=? AND id=?',TENANT,parentId))) throw new BadRequestException('上级部门不存在');
    if(id && !this.db.get('SELECT id FROM lims_department WHERE tenant_id=? AND id=?',TENANT,id)) throw new NotFoundException('部门不存在');
    if(parentId && !this.db.get("SELECT id FROM lims_department WHERE tenant_id=? AND id=? AND status='启用'",TENANT,parentId)) throw new BadRequestException('上级部门必须处于启用状态');
    if(parentId===id) throw new BadRequestException('部门不能设置自己为上级');
    let cursor=parentId; const seen=new Set<string>(id?[id]:[]);
    while(cursor){if(seen.has(cursor)) throw new BadRequestException('部门层级不能形成循环');seen.add(cursor);cursor=this.db.get<any>('SELECT parent_id FROM lims_department WHERE tenant_id=? AND id=?',TENANT,cursor)?.parent_id??null;}
    if(this.db.get('SELECT id FROM lims_department WHERE tenant_id=? AND code=? AND id<>?',TENANT,code,id??'')) throw new ConflictException('部门编码已存在');
    const isCreate=!id;
    const nextStatus=['启用','停用'].includes(body?.status)?body.status:'启用';
    if(id && nextStatus==='停用') {
      const activeChild=this.db.get("SELECT id FROM lims_department WHERE tenant_id=? AND parent_id=? AND status='启用' LIMIT 1",TENANT,id);
      const activePosition=this.db.get("SELECT id FROM lims_position WHERE tenant_id=? AND department_id=? AND status='启用' LIMIT 1",TENANT,id);
      if(activeChild || activePosition) throw new BadRequestException('部门下仍有启用的子部门或岗位，请先调整其状态');
    }
    const values=[code,name,parentId,String(body?.manager??'').trim()||null,nextStatus,String(body?.note??'').trim()||null,now()];
    if(id) this.db.run('UPDATE lims_department SET code=?,name=?,parent_id=?,manager=?,status=?,note=?,updated_at=? WHERE tenant_id=? AND id=?',...values,TENANT,id);
    else {id='dept-'+randomUUID().slice(0,10);this.db.run('INSERT INTO lims_department (id,tenant_id,code,name,parent_id,manager,status,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',id,TENANT,code,name,parentId,values[3],values[4],values[5],now(),now());}
    this.audit('department',id,isCreate?'department.create':'department.update',{code,name,parentId,status:nextStatus},actor?.account??'-'); return {ok:true,id};
  }

  upsertPosition(id: string | null, body: any, actor: { account?: string; name?: string; role?: string; perms?: string[] }) {
    this.assertOrgPermission(actor);
    const code=String(body?.code??'').trim(), name=String(body?.name??'').trim();
    if(!code || !name) throw new BadRequestException('岗位编码和名称必填');
    const departmentId=String(body?.departmentId??'').trim()||null;
    if(departmentId && !this.db.get('SELECT id FROM lims_department WHERE tenant_id=? AND id=? AND status=\'启用\'',TENANT,departmentId)) throw new BadRequestException('请选择有效的所属部门');
    if(id && !this.db.get('SELECT id FROM lims_position WHERE tenant_id=? AND id=?',TENANT,id)) throw new NotFoundException('岗位不存在');
    if(this.db.get('SELECT id FROM lims_position WHERE tenant_id=? AND code=? AND id<>?',TENANT,code,id??'')) throw new ConflictException('岗位编码已存在');
    const vals=[code,name,departmentId,String(body?.responsibilities??'').trim()||null,['启用','停用'].includes(body?.status)?body.status:'启用',String(body?.note??'').trim()||null];
    if(id) this.db.run('UPDATE lims_position SET code=?,name=?,department_id=?,responsibilities=?,status=?,note=?,updated_at=? WHERE tenant_id=? AND id=?',...vals,now(),TENANT,id);
    else {id='pos-'+randomUUID().slice(0,10);this.db.run('INSERT INTO lims_position (id,tenant_id,code,name,department_id,responsibilities,permission_profile,status,note,created_at,updated_at) VALUES (?,?,?,?,?,?,NULL,?,?,?,?)',id,TENANT,...vals,now(),now());}
    this.audit('position',id,'position.save',{code,name,departmentId},actor?.account??'-'); return {ok:true,id};
  }

  /** 只追加的审计：每条的 hash = f(上一条 hash + 本条内容)，verify 时逐条重算 */
  private audit(entity: string, entityId: string, action: string, detail: unknown, actor: string) {
    const prev = this.db.get<any>('SELECT hash FROM lims_audit WHERE tenant_id = ? ORDER BY rowid DESC LIMIT 1', TENANT)?.hash ?? '';
    const t = now();
    const body = JSON.stringify(detail ?? {});
    const hash = sha1([prev, entity, entityId ?? '', action, body, actor ?? '', t].join('|'));
    this.db.run(
      'INSERT INTO lims_audit (id, tenant_id, entity, entity_id, action, detail, actor, created_at, prev_hash, hash) VALUES (?,?,?,?,?,?,?,?,?,?)',
      randomUUID(), TENANT, entity, entityId, action, body, actor, t, prev, hash,
    );
  }
}
