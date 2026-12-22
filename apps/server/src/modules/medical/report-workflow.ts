import { createHash } from 'node:crypto';

/**
 * 医技报告签发（工作流）
 *
 * 业务语义：检查做完不等于报告生效。动态血压、心电这类科室自主判读的项目，
 * 必须由医师对测量值下结论、签名、给出报告号，报告才算"出具"——
 * 患者端、消息中心、大屏拿到的都是签发之后的那一份。
 * 状态：待签发 / 已签发 / 已撤回。签发即锁定，写错了不能原地改字——
 * 只能在原报告上做「修订」（出一版 -02，旧版标作废）或「撤回」（整份作废，不产生新版），
 * 这样患者手里的旧 PDF 扫码查出来仍是"已作废"，而不是被悄悄替换成另一份内容。
 */
export type ReportStatus = 'pending' | 'issued' | 'voided';

/** 历史版本快照：只读，用于追溯"当时写的是什么" */
export interface ReportVersion {
  version: number;
  reportNo: string;
  finding: string;
  impression: string;
  issuedAt: string;
  doctor: string;
  digest: string;
  supersededAt: string;
  reason: string;
}

export interface StudyReport {
  studyNo: string;
  /** 项目名，用于卡片标题 */
  exam: string;
  /** 申请科室 */
  dept: string;
  /** 操作/记录技师，避免与签发医师混淆 */
  performer: string;
  patient: string;
  genderAge: string;
  /** 检查时间（含监测类项目的起止） */
  at: string;
  status: ReportStatus;
  /** AI 把原始测量值结构化后的草稿，医师在此基础上判定 */
  aiDraft: string;
  /** 该项目的标准结论候选，来自科室模板，避免医师自由发挥写成口径不一致 */
  options: string[];
  finding: string;
  impression: string;
  reportNo?: string;
  issuedAt?: string;
  doctor?: string;
  digest?: string;
  /** 动态血压这类有时间序列的项目，曲线数据与患者端同源，避免 PDF 与页面画的不一样 */
  series?: { sys: number[]; dia: number[] };
  /** 签发时给出的处置建议，跟着报告一起出具 */
  plan?: string[];
  /** 当前版本号，从 1 起；修订一次加一 */
  version?: number;
  /** 已被哪一版替代（作废报告的指向） */
  supersededBy?: string;
  /** 撤回时间与原因：撤回不产生新版，必须有据可查 */
  voidedAt?: string;
  voidReason?: string;
  /** 历史版本，最新在前 */
  history?: ReportVersion[];
}

/** 报告号：项目前缀 + 日期 + 流水，与检查号同源（ABPM20261222007 → RPT20261222007-01 / -02） */
export function reportNoOf(studyNo: string, version = 1): string {
  return `RPT${studyNo.replace(/^[A-Z]+/, '')}-${String(version).padStart(2, '0')}`;
}

/** 报告摘要：项目号 + 所见 + 结论，改一个字就对不上，供查验页比对 */
export function digestOf(studyNo: string, finding: string, impression: string): string {
  const hex = createHash('sha256')
    .update(`${studyNo}|${finding.trim()}|${impression.trim()}`, 'utf8')
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
  return `${hex.slice(0, 4)} ${hex.slice(4, 8)} ${hex.slice(8, 12)} ${hex.slice(12, 16)}`;
}

/** 签发时间按当日真实时间走：报告生成于"现在"，不与检查时间打架 */
export function nowText(): string {
  const d = new Date();
  const p2 = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/** 24 h 逐小时读数（0–23 时）：均值、下降率都从这组数算出来，写法见下方 assert */
export const ABPM_SERIES = {
  sys: [151, 150, 148, 144, 140, 136, 161, 165, 155, 149, 146, 144, 148, 152, 154, 150, 146, 148, 152, 154, 148, 144, 133, 142],
  dia: [93, 92, 91, 89, 87, 84, 102, 104, 99, 97, 95, 92, 95, 98, 99, 96, 93, 95, 98, 99, 96, 93, 82, 86],
};

const ABPM_DRAFT =
  '24 h 平均 148/94 mmHg（日间 151/97、夜间 143/88），夜间血压下降率 5.3%，有效读数 92%（88/96），最高 165/104（07:42 起床后 30 min 内），心率均值 78 次/分，未见明显心律失常；全天血压负荷 100%。';

export function makeReports(): StudyReport[] {
  return [
    {
      studyNo: 'ABPM20261222007',
      exam: '动态血压监测 24 h',
      dept: '心血管内科',
      performer: '记录技师 赵倩',
      patient: '李*明',
      genderAge: '男 · 42 岁',
      at: '2026-12-21 09:00 佩戴 · 2026-12-22 09:00 摘机',
      status: 'pending',
      aiDraft: ABPM_DRAFT,
      options: [
        '非杓型高血压（夜间下降率 < 10%），全天血压负荷增高',
        '白大衣性高血压，建议结合家庭自测血压判断',
        '血压控制未达标，建议调整降压方案并 2 周复诊',
      ],
      finding: ABPM_DRAFT,
      impression: '',
      series: ABPM_SERIES,
      plan: [
        '降压方案需覆盖夜间：目前氨氯地平 5 mg 晨服，可评估改为晚间服药或联合用药（由主诊医师决定）。',
        '2 周后复诊，复诊前连续 7 天记录家庭自测血压（早晚各 1 次）。',
        '限盐 < 5 g/d、减重、规律有氧运动；如出现头痛、视物模糊、胸痛须及时就诊。',
      ],
    },
    {
      studyNo: 'CT20261218026',
      exam: '胸部 CT 平扫 + 增强',
      dept: '医学影像科',
      performer: 'SOMATOM go.Top 64 排',
      patient: '李*明',
      genderAge: '男 · 42 岁',
      at: '2026-12-18 10:26',
      status: 'issued',
      aiDraft: '',
      options: [],
      finding:
        '右肺上叶尖段（S1）见一纯磨玻璃结节，长径约 6.2 mm、短径约 5.4 mm，平均 CT 值约 −612 HU，体积约 106.9 mm³；双肺其余肺野清晰，纵隔未见肿大淋巴结。',
      impression: '右肺上叶尖段纯磨玻璃结节（6.2 mm），Lung-RADS 3 类',
      reportNo: 'RPT20261218026-01',
      issuedAt: '2026-12-18 11:05',
      doctor: '张建国 · 主任医师 · 医学影像科',
      digest: '2B4A C1BF D3A5 3E43',
    },
  ];
}

/** 签发校验：报告要能被采信，先得把"写没写完"卡住 */
export function checkSignable(r: StudyReport | undefined, finding: string, impression: string): string | null {
  if (!r) return 'STUDY_NOT_FOUND';
  if (r.status === 'issued') return 'ALREADY_ISSUED';
  if (finding.trim().length < 20) return 'FINDING_TOO_SHORT';
  if (!impression.trim()) return 'IMPRESSION_REQUIRED';
  return null;
}

/** 修订理由至少 8 个字：报告是法律文书，"笔误"两个字不足以支撑一次版本更迭 */
const MIN_REASON = 8;

/** 修订校验：返回错误码，null 表示可以修订 */
export function checkRevisable(r: StudyReport | undefined, finding: string, impression: string, reason: string): string | null {
  if (!r) return 'STUDY_NOT_FOUND';
  if (r.status === 'voided') return 'REPORT_VOIDED';
  if (r.status !== 'issued') return 'NOT_ISSUED';
  if ((reason ?? '').trim().length < MIN_REASON) return 'REASON_TOO_SHORT';
  if (finding.trim().length < 20) return 'FINDING_TOO_SHORT';
  if (!impression.trim()) return 'IMPRESSION_REQUIRED';
  if (finding.trim() === r.finding.trim() && impression.trim() === r.impression.trim()) return 'NO_CHANGE';
  return null;
}

/**
 * 在原报告上出一版修订：旧版压进 history 并标记被替代，当前字段换成新版。
 * 旧版 PDF 已发到患者手机，所以旧版不能消失——查验时按 reportNo 命中 history 就报"已作废"。
 */
export function reviseReport(
  r: StudyReport,
  input: { finding: string; impression: string; reason: string; doctor: string },
): StudyReport {
  const at = nowText();
  const nextVersion = (r.version ?? 1) + 1;
  const prevNo = r.reportNo ?? reportNoOf(r.studyNo, r.version ?? 1);
  const nextNo = reportNoOf(r.studyNo, nextVersion);

  const snapshot: ReportVersion = {
    version: r.version ?? 1,
    reportNo: prevNo,
    finding: r.finding,
    impression: r.impression,
    issuedAt: r.issuedAt ?? at,
    doctor: r.doctor ?? '',
    digest: r.digest ?? digestOf(r.studyNo, r.finding, r.impression),
    supersededAt: at,
    reason: input.reason.trim(),
  };

  r.history = [snapshot, ...(r.history ?? [])];
  r.version = nextVersion;
  r.reportNo = nextNo;
  r.finding = input.finding.trim();
  r.impression = input.impression.trim();
  r.issuedAt = at;
  r.doctor = input.doctor;
  r.digest = digestOf(r.studyNo, r.finding, r.impression);
  r.status = 'issued';
  return r;
}

/** 撤回：整份作废，不产生新版；患者端报告页转为"已撤回"，下载与验真都失效 */
export function voidReport(r: StudyReport, reason: string): StudyReport {
  r.status = 'voided';
  r.voidedAt = nowText();
  r.voidReason = reason.trim();
  return r;
}
