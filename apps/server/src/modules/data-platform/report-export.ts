import { existsSync } from 'node:fs';
import { PassThrough } from 'node:stream';
// pdfkit 为 CJS `export =` 形态，服务端未开启 esModuleInterop，必须用 import = require
import PDFDocument = require('pdfkit');
import { Document, HeadingLevel, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import * as XLSX from 'xlsx';
import { chartPng, drawChart, textBar, type ReportChart } from './report-chart';

/** 报告多格式产物（§27）：由同一份结构化报告确定性渲染，口径与 markdown / csv 完全一致 */

export type BinaryFormat = 'xlsx' | 'docx' | 'pdf';

interface ReportTable {
  title: string;
  columns: string[];
  rows: string[][];
  /** 可选列宽权重（仅 PDF 生效）；缺省等分 */
  widths?: number[];
}
interface ReportSection {
  title: string;
  paragraphs: string[];
}

export interface ReportModel {
  meta: {
    reportId: string;
    type: string;
    tenantId: string;
    siteId: string | null;
    range: { from: string; to: string };
    generatedAt: string;
    templateVersion: string;
  };
  kpi: Record<string, number | null>;
  bySite: Array<{ key?: string; name: string; value: number; ratio: number }>;
  byLevel: Array<{ key: string; name: string; value: number; ratio: number }>;
  byType: Array<{ id: string; name: string; val1: number; val2: number; ratio: number }>;
  openItems: Array<{
    id: string;
    occurTime: string | null;
    site: string;
    asset: string;
    typeName: string;
    levelText: string;
    statusText: string;
    title: string | null;
  }>;
  risks: string[];
  suggestions: string[];
  sections: ReportSection[];
  tables: ReportTable[];
  charts?: ReportChart[];
  disclaimer: string;
}

export const MIME: Record<BinaryFormat, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
};

const EXT: Record<BinaryFormat, string> = { xlsx: 'xlsx', docx: 'docx', pdf: 'pdf' };

const TITLES: Record<string, string> = {
  today: '今日报警统计',
  daily: '生产日报',
  review: '报警处置复盘',
  topic: '报警专题分析',
};

function titleOf(type: string): string {
  return TITLES[type] ?? '报警统计报告';
}

function rangeText(meta: ReportModel['meta']): string {
  return `统计范围：${meta.range.from} ~ ${meta.range.to}　生成时间：${meta.generatedAt}　模板版本：${meta.templateVersion}`;
}

function kpiLine(kpi: ReportModel['kpi']): string {
  return `发生 ${kpi.occurred ?? 0} 条，未关闭 ${kpi.open ?? 0} 条，一级 ${kpi.l1 ?? 0} 条，待确认 ${kpi.pending ?? 0} 条，已关闭 ${kpi.closed ?? 0} 条，平均确认时长 ${kpi.ackAvgMinutes ?? 0} 分钟。`;
}

/** 文件名：ASCII 安全体 + 中文展示名（下载端按需使用） */
export function fileNameOf(type: string, format: BinaryFormat, date: string): { ascii: string; display: string } {
  const base =
    type === 'daily' ? 'daily-report' : type === 'review' ? 'alarm-review' : type === 'topic' ? 'alarm-topic' : 'today-alarm-stat';
  return { ascii: `${base}-${date}.${EXT[format]}`, display: `${titleOf(type)}-${date}.${EXT[format]}` };
}

// ---------------- XLSX ----------------

export function renderXlsx(report: ReportModel): Buffer {
  const wb = XLSX.utils.book_new();
  const aoa: (string | number)[][] = [
    [titleOf(report.meta.type)],
    [rangeText(report.meta)],
    [],
    ['关键指标', '数值'],
    ['发生报警', report.kpi.occurred ?? 0],
    ['未关闭', report.kpi.open ?? 0],
    ['一级未关闭', report.kpi.l1 ?? 0],
    ['待确认', report.kpi.pending ?? 0],
    ['已关闭', report.kpi.closed ?? 0],
    ['平均确认时长（分钟）', report.kpi.ackAvgMinutes ?? 0],
    ['昨日发生', report.kpi.yesterdayOccurred ?? 0],
    ['环比变化（%）', report.kpi.deltaRatio ?? ''],
    [],
    ['遗留风险'],
    ...report.risks.map((r) => [`· ${r}`]),
    [],
    ['后续建议'],
    ...report.suggestions.map((s) => [`· ${s}`]),
    [],
    ['图表'],
    ['图表数据见「图表数据」工作表；分布表内「图形」列为等宽方块条形，可直接看出相对大小'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 22 }, { wch: 62 }];
  XLSX.utils.book_append_sheet(wb, ws, '概览');

  for (const t of report.tables) {
    if (!t.rows.length) continue;
    // 数值列（第 2 列）可解析时补一列文本条，Excel 里一眼看出分布
    const barCol = t.rows.map((r) => Number(String(r[1] ?? '').replace(/[^\d.-]/g, '')));
    const usable = barCol.every((v) => Number.isFinite(v));
    const max = Math.max(...barCol.filter((v) => Number.isFinite(v)), 1);
    const header = usable ? [...t.columns, '图形'] : t.columns;
    const rows = t.rows.map((r, i) => (usable ? [...r, textBar(barCol[i], max, 14)] : r));
    const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
    sheet['!cols'] = header.map((c) => ({ wch: c.length >= 6 ? 24 : c === '图形' ? 20 : 16 }));
    // Excel sheet 名不超过 31 字符且禁用若干符号
    const name = t.title.replace(/[\\/*?[\]:]/g, '').slice(0, 31) || '明细';
    XLSX.utils.book_append_sheet(wb, sheet, name);
  }

  // 图表数据：一图一列，供用户在 Excel 内选中区域插入原生柱形 / 折线 / 饼图
  if (report.charts?.length) {
    const block: (string | number)[][] = [];
    for (const c of report.charts) {
      block.push([c.title, c.kind, c.unit]);
      block.push(['分类', '数值']);
      c.categories.forEach((cat, i) => block.push([cat, c.values[i] ?? 0]));
      block.push([]);
    }
    const sheet = XLSX.utils.aoa_to_sheet(block);
    sheet['!cols'] = [{ wch: 26 }, { wch: 14 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, sheet, '图表数据');
  }

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

// ---------------- DOCX ----------------

export async function renderDocx(report: ReportModel): Promise<Buffer> {
  const cellText = (t: string, bold = false) =>
    new Paragraph({ children: [new TextRun({ text: t, bold, size: 20 })], spacing: { before: 40, after: 40 } });

  const children: (Paragraph | Table)[] = [
    new Paragraph({ text: titleOf(report.meta.type), heading: HeadingLevel.HEADING_1 }),
    new Paragraph({
      children: [new TextRun({ text: rangeText(report.meta), italics: true, size: 18, color: '666666' })],
      spacing: { after: 120 },
    }),
    new Paragraph({ text: `关键指标：${kpiLine(report.kpi)}` }),
    new Paragraph({ text: '', spacing: { after: 60 } }),
  ];

  for (const s of report.sections) {
    children.push(new Paragraph({ text: s.title, heading: HeadingLevel.HEADING_2 }));
    for (const p of s.paragraphs) children.push(new Paragraph({ text: p }));
  }

  // 图表：优先插位图（pdfkit 矢量渲染 → 系统转换器）；无转换器时退化为文本条表格，不阻断成文
  if (report.charts?.length) {
    children.push(new Paragraph({ text: '图表', heading: HeadingLevel.HEADING_2 }));
    const picked = pickCjkFont();
    for (const c of report.charts) {
      children.push(new Paragraph({ text: c.title, spacing: { before: 120, after: 60 } }));
      const img = picked ? await chartPng(c, picked.path, picked.family ?? null) : null;
      if (img) {
        children.push(
          new Paragraph({
            children: [
              new ImageRun({
                type: 'png',
                data: img.buffer,
                transformation: { width: 600, height: Math.round((600 * img.height) / img.width) },
              }),
            ],
            spacing: { after: 120 },
          }),
        );
      } else {
        const max = Math.max(...c.values, 1);
        const rows = [
          new TableRow({
            tableHeader: true,
            children: ['分类', '数值', '图形'].map(
              (h) => new TableCell({ shading: { fill: 'DCE6F1' }, children: [cellText(h, true)] }),
            ),
          }),
          ...c.categories.map(
            (cat, i) =>
              new TableRow({
                children: [cat, String(c.values[i] ?? 0), textBar(c.values[i] ?? 0, max, 20)].map(
                  (v) => new TableCell({ children: [cellText(v)] }),
                ),
              }),
          ),
        ];
        children.push(
          new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }),
          new Paragraph({ text: '', spacing: { after: 80 } }),
        );
      }
    }
  }

  for (const t of report.tables) {
    if (!t.rows.length) continue;
    children.push(new Paragraph({ text: t.title, heading: HeadingLevel.HEADING_2 }));
    const rows = [
      new TableRow({
        tableHeader: true,
        children: t.columns.map(
          (c) =>
            new TableCell({
              shading: { fill: 'DCE6F1' },
              children: [cellText(c, true)],
            }),
        ),
      }),
      ...t.rows.map(
        (r) => new TableRow({ children: r.map((v) => new TableCell({ children: [cellText(v)] })) }),
      ),
    ];
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows,
      }),
      new Paragraph({ text: '', spacing: { after: 60 } }),
    );
  }

  children.push(
    new Paragraph({
      children: [new TextRun({ text: report.disclaimer, italics: true, size: 16, color: '888888' })],
      spacing: { before: 200 },
    }),
  );

  const doc = new Document({
    creator: 'Smart-Screen-AI',
    title: titleOf(report.meta.type),
    description: rangeText(report.meta),
    sections: [{ children }],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}

// ---------------- PDF ----------------

interface FontCandidate {
  path: string;
  family?: string;
}

/** 中文字体候选：环境变量优先，其次 macOS / 常见 Linux 发行版内置字体 */
function fontCandidates(): FontCandidate[] {
  // 单一 face 的 .ttf/.otf 优先：pdfkit 走 fontkit，TTC 多 face 集合在某些组合下
  // 取到的 face 与字形/宽度表不一致，会渲染出错位标点（逗号变撇号、括号变波浪线）。
  // 实测 macOS Arial Unicode.ttf 正常，Songti.ttc 错乱，故 TTC 一律排在单 face 之后。
  const out: FontCandidate[] = [];
  const envPath = process.env.REPORT_PDF_FONT;
  if (envPath) out.push({ path: envPath, ...(process.env.REPORT_PDF_FONT_FAMILY ? { family: process.env.REPORT_PDF_FONT_FAMILY } : {}) });
  out.push(
    // macOS：单 face 全字库，无 family 参数
    { path: '/Library/Fonts/Arial Unicode.ttf' },
    { path: '/System/Library/Fonts/Supplemental/Arial Unicode.ttf' },
    // Linux：Noto CJK 单地区 otf（每个文件是一个 face）
    { path: '/usr/share/fonts/opentype/noto/NotoSansCJKsc-Regular.otf' },
    { path: '/usr/share/fonts/noto-cjk/NotoSansCJKsc-Regular.otf' },
    { path: '/usr/share/fonts/opentype/noto/NotoSerifCJKsc-Regular.otf' },
    // 以下为 TTC 兜底，仅在无单 face 字体时使用，可能出现字形错位
    { path: '/System/Library/Fonts/Supplemental/Songti.ttc', family: 'STSongti-SC-Regular' },
    { path: '/System/Library/Fonts/Hiragino Sans GB.ttc', family: 'HiraginoSansGB-W3' },
    { path: '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', family: 'NotoSansCJK-Regular' },
    { path: '/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc', family: 'NotoSerifCJK-Regular' },
    { path: '/usr/share/fonts/truetype/arphic/uming.ttc', family: 'ARPLUMingTW' },
    { path: '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc', family: 'WenQuanYi Zen Hei' },
  );
  return out;
}

/** 取第一个存在的字体文件（Word 插图渲染时需要路径而非 pdfkit alias） */
function pickCjkFont(): FontCandidate | null {
  for (const c of fontCandidates()) {
    if (existsSync(c.path)) return c;
  }
  return null;
}

/** 注册中文字体；无可用字体时抛 PDF_FONT_UNAVAILABLE（由控制器转 400 明确说明） */
function registerCjkFont(doc: PDFKit.PDFDocument): string {
  const alias = 'cjk';
  for (const c of fontCandidates()) {
    if (!existsSync(c.path)) continue;
    try {
      if (c.family) doc.registerFont(alias, c.path, c.family);
      else doc.registerFont(alias, c.path);
      doc.font(alias);
      return alias;
    } catch {
      // 该字体不可用（family 名不匹配等），继续下一个候选
    }
  }
  throw new Error(
    'PDF_FONT_UNAVAILABLE：未找到可用的中文字体。请设置环境变量 REPORT_PDF_FONT 指向 .ttf/.otf/.ttc 字体文件（.ttc 需同时设置 REPORT_PDF_FONT_FAMILY）。',
  );
}

export async function renderPdf(report: ReportModel): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: titleOf(report.meta.type), Creator: 'Smart-Screen-AI' } });
  const font = registerCjkFont(doc);

  const margin = 48;
  const usable = doc.page.width - margin * 2;
  const bottom = doc.page.height - margin;
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => stream.on('end', () => resolve(Buffer.concat(chunks))));
  doc.pipe(stream);

  const text = (s: string, size: number, color = '#222222', gap = 4) => {
    doc.font(font).fontSize(size).fillColor(color).text(s, margin, doc.y, { width: usable, lineGap: 2 });
    doc.y += gap;
  };

  // 标题与口径
  doc.font(font).fontSize(20).fillColor('#0b2f6b').text(titleOf(report.meta.type), margin, doc.y, { width: usable });
  doc.y += 6;
  doc.font(font).fontSize(9).fillColor('#666666').text(rangeText(report.meta), margin, doc.y, { width: usable });
  doc.y += 10;
  doc.moveTo(margin, doc.y).lineTo(margin + usable, doc.y).strokeColor('#1b7be6').lineWidth(1).stroke();
  doc.y += 10;

  // KPI 卡片（3 列 2 行）
  const kpiItems: Array<[string, string]> = [
    ['发生报警', String(report.kpi.occurred ?? 0)],
    ['未关闭', String(report.kpi.open ?? 0)],
    ['一级未关闭', String(report.kpi.l1 ?? 0)],
    ['待确认', String(report.kpi.pending ?? 0)],
    ['已关闭', String(report.kpi.closed ?? 0)],
    ['平均确认时长', `${report.kpi.ackAvgMinutes ?? 0} 分钟`],
  ];
  const boxW = (usable - 12 * 2) / 3;
  const boxH = 46;
  // 固定基线：drawText 会推进 doc.y，逐格绘制必须用基准坐标，否则卡片会阶梯漂移
  const baseY = doc.y;
  kpiItems.forEach(([label, value], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = margin + col * (boxW + 12);
    const y = baseY + row * (boxH + 8);
    doc.rect(x, y, boxW, boxH).fillAndStroke('#f2f7fd', '#c9ddf2');
    doc.fillColor('#5b7a99').font(font).fontSize(9).text(label, x + 8, y + 7, { width: boxW - 16, lineBreak: false });
    doc.fillColor('#0b2f6b').fontSize(15).text(value, x + 8, y + 22, { width: boxW - 16, lineBreak: false });
  });
  doc.y = baseY + boxH * 2 + 8 + 12;

  // 章节
  for (const s of report.sections) {
    if (doc.y > bottom - 60) doc.addPage();
    doc.font(font).fontSize(12).fillColor('#0b2f6b').text(s.title, margin, doc.y, { width: usable });
    doc.y += 4;
    doc.moveTo(margin, doc.y).lineTo(margin + 60, doc.y).strokeColor('#1b7be6').lineWidth(1.5).stroke();
    doc.y += 6;
    for (const p of s.paragraphs) text(p, 10, '#333333', 3);
    doc.y += 6;
  }

  // 图表（矢量）：与表格同源数据，先看图再看明细
  if (report.charts?.length) {
    const chartH = (c: NonNullable<ReportModel['charts']>[number]): number =>
      c.kind === 'pie' ? 150 : c.kind === 'bar' ? Math.min(160, 28 + c.categories.length * 20) : 124;
    // 标题 + 首图章节标题 + 首图必须同页：预算 = 章节标题(含间距 34) + 图标题(14) + 图高 + 余量
    if (doc.y + 34 + 14 + chartH(report.charts[0]) + 10 > bottom) doc.addPage();
    doc.font(font).fontSize(12).fillColor('#0b2f6b').text('图表', margin, doc.y, { width: usable });
    doc.y += 4;
    doc.moveTo(margin, doc.y).lineTo(margin + 60, doc.y).strokeColor('#1b7be6').lineWidth(1.5).stroke();
    doc.y += 8;

    let firstChart = true;
    for (const c of report.charts) {
      const h = chartH(c);
      // 首图已在章节开头整块预留，不再二次判断（否则标题留在上页、图翻页）
      if (!firstChart && doc.y + h + 26 > bottom) doc.addPage();
      firstChart = false;
      doc.font(font).fontSize(9).fillColor('#0b2f6b').text(c.title, margin, doc.y, { width: usable });
      const boxY = doc.y + 14;
      doc.rect(margin, boxY, usable, h).fillAndStroke('#fbfdff', '#e4edf7');
      drawChart(doc, c, { x: margin + 10, y: boxY + 8, w: usable - 20, h: h - 16 }, font);
      doc.y = boxY + h + 10;
    }
    doc.y += 4;
  }

  // 表格
  for (const t of report.tables) {
    if (!t.rows.length) continue;
    if (doc.y > bottom - 100) doc.addPage();
    doc.font(font).fontSize(12).fillColor('#0b2f6b').text(t.title, margin, doc.y, { width: usable });
    doc.y += 6;

    const cols = t.columns.length;
    // 列宽支持权重：编号/时间这类定长字段需要更宽，等分会导致折行
    const weights = t.widths && t.widths.length === cols ? t.widths : t.columns.map(() => 1);
    const wsum = weights.reduce((a, b) => a + b, 0);
    const colWs = weights.map((w) => (usable * w) / wsum);
    const colX = (i: number) => margin + colWs.slice(0, i).reduce((a, b) => a + b, 0);
    const pad = 4;
    const fontSize = 8.5;
    const drawHeader = () => {
      const h = 22;
      const hy = doc.y;
      doc.rect(margin, hy, usable, h).fill('#dce6f1');
      t.columns.forEach((c, i) => {
        // 固定 hy：逐格 text 会推进 doc.y，必须用同一基线下笔
        doc.fillColor('#0b2f6b').font(font).fontSize(fontSize).text(c, colX(i) + pad, hy + 7, {
          width: colWs[i] - pad * 2,
          lineBreak: false,
          ellipsis: true,
        });
      });
      for (let i = 1; i < cols; i += 1) {
        doc.moveTo(colX(i), hy).lineTo(colX(i), hy + h).strokeColor('#b9cfe6').lineWidth(0.5).stroke();
      }
      doc.y = hy + h;
    };
    drawHeader();

    for (const row of t.rows) {
      doc.font(font).fontSize(fontSize);
      let rh = 0;
      row.forEach((cell, i) => {
        rh = Math.max(rh, doc.heightOfString(cell || '—', { width: colWs[i] - pad * 2 }));
      });
      rh += pad * 2;
      if (doc.y + rh > bottom) {
        doc.addPage();
        doc.y = margin;
        drawHeader();
      }
      const y = doc.y;
      doc.rect(margin, y, usable, rh).strokeColor('#d5e2f0').lineWidth(0.5).stroke();
      for (let i = 1; i < cols; i += 1) {
        doc.moveTo(colX(i), y).lineTo(colX(i), y + rh).strokeColor('#e4edf7').lineWidth(0.5).stroke();
      }
      row.forEach((cell, i) => {
        doc.fillColor('#333333').font(font).fontSize(fontSize).text(cell || '—', colX(i) + pad, y + pad, {
          width: colWs[i] - pad * 2,
        });
      });
      doc.y = y + rh;
    }
    doc.y += 12;
  }

  if (doc.y > bottom - 40) doc.addPage();
  doc.y += 6;
  doc.font(font).fontSize(8).fillColor('#888888').text(report.disclaimer, margin, doc.y, { width: usable, lineGap: 1 });

  doc.end();
  return done;
}

export async function renderBinary(report: ReportModel, format: BinaryFormat): Promise<Buffer> {
  if (format === 'xlsx') return renderXlsx(report);
  if (format === 'docx') return renderDocx(report);
  return renderPdf(report);
}
