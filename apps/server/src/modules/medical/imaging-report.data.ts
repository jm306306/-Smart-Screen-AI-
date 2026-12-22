import { createHash } from 'node:crypto';

/**
 * 影像诊断报告的**唯一数据源**。
 * PDF、验真接口、患者端报告页三处口径必须一致——报告号改了却只有一处变，
 * 就会出现"纸质摘要与查验页对不上"的事故，所以这里集中定义、各端只引用。
 */
export const RPT = {
  hospital: '智慧医疗 · 互联网医院',
  dept: '医学影像科',
  rpt: 'RPT20261218026-01',
  no: 'CT20261218026',
  examAt: '2026-12-18 10:26',
  issuedAt: '2026-12-18 11:05',
  patient: { name: '李*明', sex: '男', age: 42, dept: '心血管内科', type: '门诊' },
  device: 'SOMATOM go.Top 64 排',
  part: '胸部 CT 平扫 + 增强',
  thick: '1 mm · 64 层',
  reportDoctor: '张建国　主任医师 · 医学影像科',
  reviewDoctor: '刘敏　副主任医师 · 医学影像科',
} as const;

export const FINDINGS: { k: string; v: string }[] = [
  {
    k: '胸廓',
    v: '胸廓对称，未见畸形；双侧肋骨、胸骨未见明确骨折征象，胸壁软组织未见异常。',
  },
  {
    k: '肺野',
    v: '右肺上叶尖段（S1）见一纯磨玻璃结节，边界清，无分叶、无毛刺、无胸膜凹陷征，长径约 6.2 mm、短径约 5.4 mm（层厚 1 mm 薄层测量），平均 CT 值约 −612 HU，AI 三维勾画体积约 106.9 mm³；双肺其余肺野清晰，未见明确实性结节、斑片或浸润影。',
  },
  {
    k: '纵隔',
    v: '气管居中，纵隔内未见肿大淋巴结；心影不大，主动脉及冠状动脉未见明确钙化；双侧肺门结构清晰。',
  },
  {
    k: '胸膜',
    v: '双侧胸膜腔未见积液，胸膜未见增厚。',
  },
];

export const DIAGNOSIS: { lead: string; body: string }[] = [
  {
    lead: '右肺上叶尖段纯磨玻璃结节（6.2 mm），Lung-RADS 3 类',
    body: '倾向良性／可能良性，建议 6 个月后复查低剂量薄层 HRCT，比对生长与实性成分变化；暂不穿刺、不手术。',
  },
  {
    lead: '双肺及纵隔未见其他明确活动性病变',
    body: '未见实性结节、浸润影、胸腔积液及肿大淋巴结。',
  },
];

/**
 * 报告内容摘要：对报告号、患者、检查时间与正文取 SHA-256 前 16 位。
 * 纸质件页脚与查验页展示同一串摘要，改一个字就对不上——这是防篡改的依据。
 */
export function reportDigest(): string {
  const canonical = [
    RPT.rpt,
    RPT.no,
    RPT.examAt,
    RPT.issuedAt,
    `${RPT.patient.name}/${RPT.patient.sex}/${RPT.patient.age}`,
    FINDINGS.map((f) => `${f.k}:${f.v}`).join('|'),
    DIAGNOSIS.map((d) => `${d.lead}:${d.body}`).join('|'),
  ].join('#');
  const hex = createHash('sha256').update(canonical, 'utf8').digest('hex').slice(0, 16).toUpperCase();
  return `${hex.slice(0, 4)} ${hex.slice(4, 8)} ${hex.slice(8, 12)} ${hex.slice(12, 16)}`;
}

/** 查验页地址（本机开发态）。部署后由 REPORT_VERIFY_BASE 指到公网域名。 */
export function verifyBaseUrl(): string {
  return (process.env.REPORT_VERIFY_BASE ?? 'http://localhost:5173').replace(/\/+$/, '');
}

/** 二维码里编的地址：报告号 + 摘要，扫码即比对，不靠人工核字 */
export function reportVerifyUrl(): string {
  return `${verifyBaseUrl()}/?view=verify&no=${encodeURIComponent(RPT.rpt)}&d=${encodeURIComponent(
    reportDigest().replace(/\s/g, ''),
  )}`;
}
