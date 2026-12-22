/**
 * 影像诊断报告 PDF（A4 单页）
 *
 * 为什么放服务端渲染：报告要能被下载、打印、递交给外院，前端截图不是"报告原件"。
 * 内容与患者端报告页同源（检查号 CT20261218026 / 6.2×5.4 mm / 106.9 mm³ / Lung-RADS 3），
 * 改数值时两处一起改，避免线上报告与页面各说一套。
 */
import PDFDocument = require('pdfkit');
import { existsSync } from 'node:fs';

interface FontCandidate {
  path: string;
  family?: string;
}

/** 中文字体候选：单 face 优先（TTC 在 pdfkit 下字形/宽度表可能错位） */
function fontCandidates(): FontCandidate[] {
  const out: FontCandidate[] = [];
  const envPath = process.env.REPORT_PDF_FONT;
  if (envPath) {
    out.push({
      path: envPath,
      ...(process.env.REPORT_PDF_FONT_FAMILY ? { family: process.env.REPORT_PDF_FONT_FAMILY } : {}),
    });
  }
  out.push(
    { path: '/Library/Fonts/Arial Unicode.ttf' },
    { path: '/System/Library/Fonts/Supplemental/Arial Unicode.ttf' },
    { path: '/usr/share/fonts/opentype/noto/NotoSansCJKsc-Regular.otf' },
    { path: '/usr/share/fonts/noto-cjk/NotoSansCJKsc-Regular.otf' },
    { path: '/System/Library/Fonts/Supplemental/Songti.ttc', family: 'STSongti-SC-Regular' },
    { path: '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', family: 'NotoSansCJK-Regular' },
  );
  return out;
}

function useCjkFont(doc: PDFKit.PDFDocument): void {
  for (const c of fontCandidates()) {
    if (!existsSync(c.path)) continue;
    try {
      if (c.family) doc.registerFont('cjk', c.path, c.family);
      else doc.registerFont('cjk', c.path);
      doc.font('cjk');
      return;
    } catch {
      // 继续下一个候选
    }
  }
  throw new Error('PDF_FONT_UNAVAILABLE：未找到可用的中文字体，可用 REPORT_PDF_FONT 指定 .ttf/.otf');
}

const RPT = {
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
};

const FINDINGS: { k: string; v: string }[] = [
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

const DIAGNOSIS: { lead: string; body: string }[] = [
  {
    lead: '右肺上叶尖段纯磨玻璃结节（6.2 mm），Lung-RADS 3 类',
    body: '倾向良性／可能良性，建议 6 个月后复查低剂量薄层 HRCT，比对生长与实性成分变化；暂不穿刺、不手术。',
  },
  {
    lead: '双肺及纵隔未见其他明确活动性病变',
    body: '未见实性结节、浸润影、胸腔积液及肿大淋巴结。',
  },
];

/** 生成报告 PDF（A4 单页），返回完整 Buffer */
export async function renderImagingReportPdf(): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 42, bottom: 40, left: 46, right: 46 },
    info: { Title: `影像诊断报告 ${RPT.rpt}`, Author: RPT.hospital, Creator: 'Smart-Screen-AI' },
  });
  useCjkFont(doc);

  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const x = 46;
  const w = doc.page.width - x * 2;
  const teal = '#0d6f68';
  const ink = '#1b3138';
  const sub = '#5b757c';
  const light = '#93aaae';

  // ── 页眉
  doc.fontSize(9).fillColor(light).text(RPT.hospital, x, 40, { width: w * 0.6 });
  doc.fontSize(9).fillColor(light).text(`报告号 ${RPT.rpt}`, x, 40, { width: w, align: 'right' });
  doc.moveTo(x, 56).lineTo(x + w, 56).lineWidth(0.8).strokeColor('#cfe0e1').stroke();

  doc.fontSize(18).fillColor(ink).text('医学影像诊断报告', x, 68, { width: w, align: 'center' });
  doc.fontSize(9).fillColor(sub).text(`${RPT.dept} · 电子签发报告`, x, 94, { width: w, align: 'center' });

  // ── 患者信息
  let y = 116;
  doc.roundedRect(x, y, w, 92, 6).lineWidth(0.8).strokeColor('#dbe7e8').stroke();
  const col = w / 2;
  const info: [string, string][] = [
    ['姓名', `${RPT.patient.name}　${RPT.patient.sex} · ${RPT.patient.age} 岁`],
    ['检查号', RPT.no],
    ['科室', `${RPT.patient.dept}（${RPT.patient.type}）`],
    ['检查时间', RPT.examAt],
    ['设备', RPT.device],
    ['检查部位', RPT.part],
    ['层厚 / 层数', RPT.thick],
    ['报告状态', '已签发（电子）'],
  ];
  info.forEach(([k, v], i) => {
    const cx = x + 12 + (i % 2) * col;
    const cy = y + 12 + Math.floor(i / 2) * 21;
    doc.fontSize(8).fillColor(light).text(k, cx, cy, { width: 52, continued: false });
    doc.fontSize(9.5).fillColor(ink).text(v, cx + 54, cy - 0.5, { width: col - 70 });
  });
  y += 92 + 6;

  // ── 检查所见
  y += 14;
  const section = (title: string, note: string) => {
    doc.rect(x, y + 1, 3, 12).fillColor(teal).fill();
    doc.fontSize(11).fillColor(ink).text(title, x + 9, y);
    doc.fontSize(8).fillColor(light).text(note, x, y + 1.5, { width: w, align: 'right' });
    y += 20;
  };

  section('检查所见', '平扫 + 增强静脉期');
  FINDINGS.forEach((f) => {
    doc.fontSize(9.5).fillColor(ink).text(`${f.k}：`, x, y, { width: w, continued: true });
    doc.fillColor(sub).text(f.v, { width: w - 2, align: 'justify', lineGap: 2.5 });
    y = doc.y + 6;
  });

  // ── 与既往比较
  section('与既往比较', '2026-03-12 · CT20260312114');
  doc.roundedRect(x, y - 4, w, 46, 5).fillColor('#f5fbfa').fill();
  doc.fontSize(9).fillColor(sub).text('长径　6.1 × 5.2 mm → 6.2 × 5.4 mm', x + 12, y + 4, { width: w - 24 });
  doc.fontSize(9).fillColor(sub).text('体积　101.3 → 106.9 mm³（+5.5%）　体积倍增时间 ≈ 9.9 年', x + 12, y + 20, { width: w - 24 });
  y += 56;

  // ── 影像诊断
  section('影像诊断', '签发稿');
  DIAGNOSIS.forEach((d, i) => {
    doc.fontSize(9.5).fillColor(teal).text(`${i + 1}.`, x, y, { width: 16 });
    doc.fillColor(ink).text(d.lead, x + 16, y, { width: w - 16 });
    y = doc.y + 2;
    doc.fontSize(9).fillColor(sub).text(d.body, x + 16, y, { width: w - 22, align: 'justify', lineGap: 2 });
    y = doc.y + 7;
  });

  // ── 建议：报告落到"下一步做什么"，避免只有结论没有动作
  y += 2;
  doc.roundedRect(x, y, w, 54, 5).lineWidth(0.8).strokeColor('#dbe7e8').stroke();
  doc.fontSize(9).fillColor(teal).text('建议', x + 12, y + 8, { width: 30 });
  doc
    .fontSize(8.8)
    .fillColor(sub)
    .text(
      '① 6 个月后复查低密度薄层 HRCT（同层厚 1 mm，便于体积精确对比）；② 戒烟、避免粉尘暴露；\n③ 如结节增大 > 2 mm 或出现实性成分，建议胸外科评估。',
      x + 42,
      y + 8,
      { width: w - 56, lineGap: 2.5 },
    );
  y += 54 + 10;

  // ── 签名区
  y += 4;
  doc.moveTo(x, y).lineTo(x + w, y).lineWidth(0.8).strokeColor('#e3ecee').stroke();
  y += 12;
  doc.fontSize(9).fillColor(light).text('报告医师', x, y, { width: 50 });
  doc.fontSize(9.5).fillColor(ink).text('张建国　主任医师 · 医学影像科', x + 52, y - 0.5, { width: w * 0.55 });
  y += 16;
  doc.fontSize(9).fillColor(light).text('审核医师', x, y, { width: 50 });
  doc.fontSize(9.5).fillColor(ink).text('刘敏　副主任医师 · 医学影像科', x + 52, y - 0.5, { width: w * 0.55 });
  y += 16;
  doc.fontSize(9).fillColor(light).text('签发时间', x, y, { width: 50 });
  doc.fontSize(9.5).fillColor(ink).text(RPT.issuedAt, x + 52, y - 0.5, { width: w * 0.55 });

  // 电子签章
  const cx = x + w - 44;
  const cy = y - 18;
  doc.circle(cx, cy, 34).lineWidth(1.2).strokeColor('#c9564f').stroke();
  doc.fontSize(8).fillColor('#c9564f').text('医学影像科', cx - 34, cy - 12, { width: 68, align: 'center' });
  doc.fontSize(6.8).fillColor('#c9564f').text('诊断报告专用章', cx - 34, cy, { width: 68, align: 'center' });

  // ── 页脚
  const footY = doc.page.height - 84;
  doc.moveTo(x, footY).lineTo(x + w, footY).lineWidth(0.6).strokeColor('#e3ecee').stroke();
  doc.fontSize(7.5).fillColor(light).text(
    'AI 初筛结果已由影像医师复核，病灶标注与测量值以本报告为准；如影像与临床表现不符，请结合临床随诊。',
    x,
    footY + 8,
    { width: w, lineGap: 1.5 },
  );
  doc.fontSize(7.5).fillColor(light).text(
    '本报告为电子签发报告，可在互联网医院「我的报告」中查验真伪。',
    x,
    footY + 24,
    { width: w * 0.7 },
  );
  doc.text('第 1 页 / 共 1 页', x, footY + 24, { width: w, align: 'right' });

  doc.end();
  return done;
}
