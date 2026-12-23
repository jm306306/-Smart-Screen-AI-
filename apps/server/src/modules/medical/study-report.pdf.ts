/**
 * 医技报告 PDF（A4 单页）——签发类报告通用模板
 *
 * 与影像报告 PDF 的差别：影像报告的正文是固定四段解剖描述，这里正文来自医师签发时写下的
 * `finding / impression`，所以模板必须"任何长度都排得下"，不能靠写死人肉坐标。
 * 曲线也只对有时间序列的项目（动态血压）才画，没有 series 时自动让出这块版面。
 */
import PDFDocument = require('pdfkit');
import QRCode = require('qrcode');
import { existsSync } from 'node:fs';
import type { StudyReport } from './report-workflow';
import { verifyBaseUrl } from './imaging-report.data';

const HOSPITAL = '智慧医疗 · 互联网医院';

interface FontCandidate {
  path: string;
  family?: string;
}

/** 中文字体候选：与影像报告同一套链路，单 face 优先 */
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
      /* 换下一个候选 */
    }
  }
  throw new Error('PDF_FONT_UNAVAILABLE：未找到可用的中文字体，可用 REPORT_PDF_FONT 指定 .ttf/.otf');
}

/** 该报告在查验页的地址：报告号 + 摘要，扫码即比对 */
export function studyVerifyUrl(r: StudyReport): string {
  const base = verifyBaseUrl();
  const no = r.reportNo ?? r.studyNo;
  const d = (r.digest ?? '').replace(/\s/g, '');
  return `${base}/?view=verify&no=${encodeURIComponent(no)}&d=${encodeURIComponent(d)}`;
}

/** 生成报告 PDF，返回完整 Buffer；调用前须确认已签发（否则没有报告号与摘要） */
export async function renderStudyReportPdf(r: StudyReport): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    bufferPages: true,
    margins: { top: 42, bottom: 40, left: 46, right: 46 },
    info: {
      Title: `${r.exam} 报告 ${r.reportNo ?? ''}`,
      Author: HOSPITAL,
      Creator: 'Smart-Screen-AI',
    },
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
  const subText = '#5b757c';
  const light = '#93aaae';

  // ── 页眉
  doc.fontSize(9).fillColor(light).text(HOSPITAL, x, 40, { width: w * 0.6 });
  doc.fontSize(9).fillColor(light).text(`报告号 ${r.reportNo ?? '—'}`, x, 40, { width: w, align: 'right' });
  doc.moveTo(x, 56).lineTo(x + w, 56).lineWidth(0.8).strokeColor('#cfe0e1').stroke();

  doc.fontSize(18).fillColor(ink).text(`${r.exam}报告`, x, 68, { width: w, align: 'center' });
  // 修订版必须在纸面上留下痕迹：拿到旧 PDF 的人一眼能看出"这不是现行版本"
  const ver = r.version ?? 1;
  const prevNo = r.history?.[0]?.reportNo;
  const verNote = ver > 1 ? ` · 第 ${ver} 版${prevNo ? `（替代 ${prevNo}）` : ''}` : '';
  doc.fontSize(9).fillColor(subText).text(`${r.dept} · 电子签发报告${verNote}`, x, 94, { width: w, align: 'center' });

  // ── 患者与检查信息：检查时间是"佩戴 · 摘机"的长句，单独占整行，否则会把卡片撑破
  let y = 114;

  const bottomLimit = () => doc.page.height - 84;
  /** 另起一页：续页只保留院名 + 报告号，把版面全留给正文 */
  const newPage = () => {
    doc.addPage();
    doc.fontSize(8.5).fillColor(light).text(`${HOSPITAL} · ${r.exam}报告（续）`, x, 34, { width: w * 0.7 });
    doc.fontSize(8.5).fillColor(light).text(`报告号 ${r.reportNo ?? '—'}`, x, 34, { width: w, align: 'right' });
    doc.moveTo(x, 48).lineTo(x + w, 48).lineWidth(0.6).strokeColor('#cfe0e1').stroke();
    y = 62;
  };
  /** 版面不够就翻页——宁可多一页，也不让内容压到页脚或签名条 */
  const ensure = (need: number) => {
    if (y + need > bottomLimit()) newPage();
  };
  const infoRows: { k: string; v: string; full?: boolean }[] = [
    { k: '姓名', v: r.patient },
    { k: '性别 / 年龄', v: r.genderAge },
    { k: '检查号', v: r.studyNo },
    { k: '申请科室', v: r.dept },
    { k: '检查时间', v: r.at, full: true },
    { k: '记录技师', v: r.performer },
    { k: '签发时间', v: r.issuedAt ?? '—' },
    { k: '报告状态', v: '已签发（电子）' },
  ];
  const rowH = 20;

  /** 先算要占几行：成对的两列算一行、整行算一行，最后剩半行也算一行——卡片高度必须与内容一致，不能多留白也不能压字 */
  const layout: ('pair' | 'full' | 'left')[] = [];
  let pending = false;
  for (const it of infoRows) {
    if (it.full) {
      if (pending) {
        layout.push('pair');
        pending = false;
      }
      layout.push('full');
    } else if (pending) {
      layout.push('pair');
      pending = false;
    } else {
      pending = true;
    }
  }
  if (pending) layout.push('left');

  const cardH = layout.length * rowH + 16;
  doc.roundedRect(x, y, w, cardH, 6).lineWidth(0.8).strokeColor('#dbe7e8').stroke();

  const col = w / 2;
  let cursor = y + 10;
  let li = 0;
  let item = 0;
  while (li < layout.length) {
    const kind = layout[li];
    if (kind === 'full') {
      const it = infoRows[item];
      doc.fontSize(8).fillColor(light).text(it.k, x + 12, cursor, { width: 52 });
      doc.fontSize(9.3).fillColor(ink).text(it.v, x + 66, cursor - 0.5, { width: w - 84 });
      item += 1;
    } else if (kind === 'pair') {
      const a = infoRows[item];
      const b = infoRows[item + 1];
      doc.fontSize(8).fillColor(light).text(a.k, x + 12, cursor, { width: 52 });
      doc.fontSize(9.3).fillColor(ink).text(a.v, x + 66, cursor - 0.5, { width: col - 70 });
      doc.fontSize(8).fillColor(light).text(b.k, x + 12 + col, cursor, { width: 52 });
      doc.fontSize(9.3).fillColor(ink).text(b.v, x + 66 + col, cursor - 0.5, { width: col - 70 });
      item += 2;
    } else {
      const a = infoRows[item];
      doc.fontSize(8).fillColor(light).text(a.k, x + 12, cursor, { width: 52 });
      doc.fontSize(9.3).fillColor(ink).text(a.v, x + 66, cursor - 0.5, { width: col - 70 });
      item += 1;
    }
    cursor += rowH;
    li += 1;
  }
  y += cardH + 8;

  const section = (title: string, note: string) => {
    doc.rect(x, y + 1, 3, 12).fillColor(teal).fill();
    doc.fontSize(11).fillColor(ink).text(title, x + 9, y);
    if (note) doc.fontSize(8).fillColor(light).text(note, x, y + 1.5, { width: w, align: 'right' });
    y += 19;
  };

  // ── 检查所见
  y += 10;
  section('检查所见', '医师签发稿');
  // 所见可能很长（例如动态血压的完整判读），按当前页剩余高度切段，跨页续排
  {
    let rest = (r.finding ?? '').trim();
    let guard = 0;
    while (rest && guard < 8) {
      guard += 1;
      const avail = bottomLimit() - y;
      const h = doc.heightOfString(rest, { width: w, align: 'justify', lineGap: 3 });
      if (h <= avail) {
        doc.fontSize(9.4).fillColor(subText).text(rest, x, y, { width: w, align: 'justify', lineGap: 3 });
        y = doc.y + 10;
        break;
      }
      // 按比例估算可容纳字数，再回退一点避免半行断裂
      let cut = Math.max(20, Math.floor((rest.length * avail) / h) - 24);
      if (cut >= rest.length) cut = rest.length - 1;
      doc.fontSize(9.4).fillColor(subText).text(rest.slice(0, cut), x, y, { width: w, align: 'justify', lineGap: 3 });
      rest = rest.slice(cut).trimStart();
      newPage();
    }
  }

  // ── 24 h 曲线（仅时间序列项目）
  if (r.series && r.series.sys.length && r.series.dia.length) {
    const s = r.series.sys;
    const d = r.series.dia;
    const maxI = s.indexOf(Math.max(...s));
    const H = 108;
    const PAD_L = 26;
    const PAD_R = 10;
    const PAD_T = 10;
    const PAD_B = 16;
    const Y_MIN = 70;
    const Y_MAX = 175;
    const X = (i: number) => x + PAD_L + ((w - PAD_L - PAD_R) * i) / (s.length - 1);
    const Y = (v: number) => y + PAD_T + ((H - PAD_T - PAD_B) * (Y_MAX - v)) / (Y_MAX - Y_MIN);

    section('24 小时血压趋势', '灰底为夜间时段');
    // 夜间底纹：0–6 时、22–23 时
    doc.rect(X(0), y, X(6) - X(0), H - PAD_B + 2).fillColor('#f3f8f8').fill();
    doc.rect(X(22), y, X(23) - X(22), H - PAD_B + 2).fillColor('#f3f8f8').fill();

    // 网格与刻度
    for (const t of [90, 110, 130, 150, 170]) {
      doc.moveTo(x + PAD_L, Y(t)).lineTo(x + w - PAD_R, Y(t)).lineWidth(0.4).strokeColor('#e6eef0').stroke();
      doc.fontSize(6.5).fillColor('#a3b0bb').text(String(t), x + 2, Y(t) - 3, { width: 22, align: 'right' });
    }
    for (const h of [0, 6, 12, 18, 23]) {
      doc
        .fontSize(6.5)
        .fillColor('#a3b0bb')
        .text(`${String(h).padStart(2, '0')}:00`, h === 0 ? X(0) : X(h) - 14, y + H - PAD_B + 5, { width: 28, align: 'center' });
    }

    // 两条曲线：收缩压实线、舒张压虚线
    const line = (arr: number[], color: string, dash?: number[]) => {
      doc.save();
      doc.moveTo(X(0), Y(arr[0]));
      for (let i = 1; i < arr.length; i += 1) doc.lineTo(X(i), Y(arr[i]));
      doc.lineWidth(1.4).strokeColor(color);
      if (dash) doc.dash(dash[0], { space: dash[1] });
      doc.stroke();
      doc.restore();
    };
    line(s, teal);
    line(d, '#d9822b', [3, 2]);

    // 最高点标注
    doc.circle(X(maxI), Y(s[maxI]), 2.2).fillColor('#c0392b').fill();
    doc
      .fontSize(6.8)
      .fillColor('#c0392b')
      .text(`${s[maxI]}/${d[maxI]}`, X(maxI) - 20, Y(s[maxI]) - 11, { width: 40, align: 'center' });

    // 图例
    const ly = y + H + 2;
    doc.moveTo(x + PAD_L, ly + 3).lineTo(x + PAD_L + 12, ly + 3).lineWidth(1.4).strokeColor(teal).stroke();
    doc.fontSize(7).fillColor(subText).text('收缩压', x + PAD_L + 16, ly - 1);
    doc.save();
    doc.moveTo(x + PAD_L + 54, ly + 3).lineTo(x + PAD_L + 66, ly + 3).lineWidth(1.4).strokeColor('#d9822b').dash(3, { space: 2 }).stroke();
    doc.restore();
    doc.fontSize(7).fillColor(subText).text('舒张压', x + PAD_L + 70, ly - 1);
    doc.fontSize(7).fillColor('#c0392b').text(`最高 ${s[maxI]}/${d[maxI]} · 07:42`, x, ly - 1, { width: w, align: 'right' });
    y = ly + 16;
  }

  // ── 检查结论
  y += 8;
  section('检查结论', '医师判定');
  const impH = Math.max(34, doc.heightOfString(r.impression, { width: w - 24 }) + 18);
  doc.roundedRect(x, y, w, impH, 5).fillColor('#f4fbfa').fill();
  doc.rect(x, y, 3, impH).fillColor(teal).fill();
  doc.fontSize(10).fillColor(ink).text(r.impression, x + 14, y + 9, { width: w - 26, lineGap: 2 });
  y += impH + 10;

  // ── 处置建议
  if (r.plan?.length) {
    section('处置建议', '随报告出具');
    r.plan.forEach((p, i) => {
      doc.fontSize(8.4).fillColor(teal).text(`${i + 1}.`, x, y, { width: 14 });
      doc.fillColor(subText).text(p, x + 14, y, { width: w - 14, lineGap: 2.2 });
      y = doc.y + 3;
    });
    y += 4;
  }

  // ── 签名区
  // 签名条固定需要 224pt（三行签名 + 章 + 二维码 + 验真说明）：本页放不下就整体翻到下一页，
  // 绝不再用"压到页面底部"的方式硬塞（旧实现会把二维码顶到页脚文字上）。
  ensure(234);
  const signY = y + 10;
  doc.moveTo(x, signY).lineTo(x + w, signY).lineWidth(0.8).strokeColor('#e3ecee').stroke();

  let sy = signY + 12;
  doc.fontSize(9).fillColor(light).text('报告医师', x, sy, { width: 50 });
  doc.fontSize(9.5).fillColor(ink).text(r.doctor ?? '—', x + 52, sy - 0.5, { width: w * 0.55 });
  sy += 16;
  doc.fontSize(9).fillColor(light).text('签发时间', x, sy, { width: 50 });
  doc.fontSize(9.5).fillColor(ink).text(r.issuedAt ?? '—', x + 52, sy - 0.5, { width: w * 0.55 });
  sy += 16;
  doc.fontSize(9).fillColor(light).text('报告摘要', x, sy, { width: 50 });
  doc.fontSize(9.5).fillColor(ink).text(r.digest ?? '—', x + 52, sy - 0.5, { width: w * 0.55 });

  // 电子签章（科室章，不写医师私章）
  const cx = x + w - 46;
  const cy = signY + 30;
  doc.circle(cx, cy, 30).lineWidth(1.1).strokeColor('#c9564f').stroke();
  doc.fontSize(7.6).fillColor('#c9564f').text(r.dept, cx - 30, cy - 11, { width: 60, align: 'center' });
  doc.fontSize(6.4).fillColor('#c9564f').text('电子签发', cx - 30, cy + 1, { width: 60, align: 'center' });

  // ── 验真二维码：贴在印章正下方
  const qrPng = await QRCode.toBuffer(studyVerifyUrl(r), {
    type: 'png',
    margin: 1,
    width: 260,
    errorCorrectionLevel: 'M',
    color: { dark: '#123d3aff', light: '#ffffffff' },
  });
  const qrSize = 48;
  const qrX = cx - qrSize / 2;
  const qrY = cy + 36;
  doc.image(qrPng, qrX, qrY, { width: qrSize, height: qrSize });
  doc.fontSize(6.3).fillColor(light).text('扫码验真', qrX - 6, qrY + qrSize + 3, { width: qrSize + 12, align: 'center' });

  // ── 页脚：逐页落"第 N 页 / 共 M 页"，末页再补完整免责与摘要说明
  const range = doc.bufferedPageRange();
  const total = range.count;
  for (let i = 0; i < total; i += 1) {
    doc.switchToPage(range.start + i);
    const footY = doc.page.height - 84;
    doc.moveTo(x, footY).lineTo(x + w, footY).lineWidth(0.6).strokeColor('#e3ecee').stroke();
    if (i === total - 1) {
      doc.fontSize(7.5).fillColor(light).text(
        '本报告为电子签发报告，测量数据由本院设备回传，结论由签发医师判定；如与临床症状不符，请结合临床随诊。',
        x,
        footY + 8,
        { width: w, lineGap: 1.5 },
      );
      doc.fontSize(7.5).fillColor(light).text(
        `报告摘要 ${r.digest ?? '—'} · 可扫描二维码或在互联网医院「报告查验」核对真伪。`,
        x,
        footY + 24,
        { width: w * 0.72 },
      );
    }
    doc.fontSize(7.5).fillColor(light).text(`第 ${i + 1} 页 / 共 ${total} 页`, x, footY + 24, { width: w, align: 'right' });
  }

  doc.end();
  return done;
}
