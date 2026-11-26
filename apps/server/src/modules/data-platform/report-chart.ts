import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
// pdfkit 为 CJS `export =` 形态，服务端未开启 esModuleInterop，必须用 import = require
import PDFDocument = require('pdfkit');

/**
 * 报告图表层（§27）：把同一份图表数据（类型 / 分类 / 数值）确定性渲染到三种载体。
 * - PDF：pdfkit 矢量绘制，缩放不糊；
 * - Word：先用同一套矢量代码渲染成单页 PDF，再由系统转换器转 PNG 插入（无转换器时降级文本条）；
 * - Excel：文本条 + 数据区（SheetJS 社区版不支持原生图表）。
 */

export interface ReportChart {
  id: string;
  title: string;
  kind: 'pie' | 'bar' | 'line';
  unit: string;
  categories: string[];
  values: number[];
}

/** 与大屏主题呼应的配色，顺序稳定，保证同一类目在不同载体同色 */
export const CHART_PALETTE = ['#1b7be6', '#46c2a4', '#f0a03e', '#f0483e', '#8b6cf0', '#26b5c6', '#7fa6cd', '#c9ddf2'];

/** 文本条：Excel / Word 降级表达，用实心方块长度体现相对大小 */
export function textBar(value: number, max: number, width = 16): string {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return '';
  const n = Math.max(1, Math.round((value / max) * width));
  return '█'.repeat(n);
}

function total(values: number[]): number {
  return values.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
}

function pct(v: number, t: number): string {
  return t > 0 ? `${((v / t) * 100).toFixed(1)}%` : '0.0%';
}

/** 在给定矩形内绘制图表本体（不含标题，标题由调用方决定位置） */
export function drawChart(
  doc: PDFKit.PDFDocument,
  chart: ReportChart,
  box: { x: number; y: number; w: number; h: number },
  font: string,
): void {
  if (!chart.values.length) return;
  if (chart.kind === 'pie') drawPie(doc, chart, box, font);
  else if (chart.kind === 'bar') drawBar(doc, chart, box, font);
  else drawLine(doc, chart, box, font);
}

/** 扇形路径（SVG path data）：pdfkit 类型未声明 arc，改用 path 精确绘制 */
function sectorPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const px = (a: number) => cx + r * Math.cos(a);
  const py = (a: number) => cy + r * Math.sin(a);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${px(a0).toFixed(2)} ${py(a0).toFixed(2)} A ${r} ${r} 0 ${large} 1 ${px(a1).toFixed(2)} ${py(a1).toFixed(2)} Z`;
}

function drawPie(
  doc: PDFKit.PDFDocument,
  chart: ReportChart,
  box: { x: number; y: number; w: number; h: number },
  font: string,
): void {
  const t = total(chart.values);
  const radius = Math.min(box.h / 2 - 8, box.w * 0.26);
  const nameW = 44;
  const valueW = 104;
  // 饼图 + 图例作为一组水平居中，避免超宽画布右侧出现大片空白
  const groupW = radius * 2 + 30 + nameW + valueW;
  const startX = box.x + Math.max(0, (box.w - groupW) / 2);
  const cx = startX + radius;
  const cy = box.y + box.h / 2;
  let angle = -Math.PI / 2;

  chart.values.forEach((v, i) => {
    if (v <= 0 || t <= 0) return;
    const sweep = (v / t) * Math.PI * 2;
    doc.path(sectorPath(cx, cy, radius, angle, angle + sweep)).fill(CHART_PALETTE[i % CHART_PALETTE.length]);
    angle += sweep;
  });
  // 中心留白做成环形，视觉更轻
  doc.circle(cx, cy, radius * 0.45).fill('#ffffff');
  doc.fillColor('#0b2f6b').font(font).fontSize(9).text(`${t}`, cx - radius * 0.45, cy - 8, {
    width: radius * 0.9,
    align: 'center',
    lineBreak: false,
  });
  doc.fillColor('#7a8fa6').fontSize(6.5).text(chart.unit, cx - radius * 0.45, cy + 2, {
    width: radius * 0.9,
    align: 'center',
    lineBreak: false,
  });

  // 右侧图例：色块 + 名称 + 值 + 占比（紧贴名称，不做整宽右对齐）
  const legendX = cx + radius + 30;
  const rowH = Math.min(20, (box.h - 8) / Math.max(chart.categories.length, 1));
  let ly = box.y + Math.max(4, (box.h - rowH * chart.categories.length) / 2);
  chart.categories.forEach((c, i) => {
    doc.rect(legendX, ly + 1, 8, 8).fill(CHART_PALETTE[i % CHART_PALETTE.length]);
    doc.fillColor('#333333').font(font).fontSize(8).text(c, legendX + 13, ly, {
      width: nameW,
      lineBreak: false,
      ellipsis: true,
    });
    doc.fillColor('#0b2f6b').text(`${chart.values[i]} ${chart.unit} · ${pct(chart.values[i], t)}`, legendX + 13 + nameW, ly, {
      width: valueW,
      align: 'left',
      lineBreak: false,
    });
    ly += rowH;
  });
}

function drawBar(
  doc: PDFKit.PDFDocument,
  chart: ReportChart,
  box: { x: number; y: number; w: number; h: number },
  font: string,
): void {
  const max = Math.max(...chart.values, 1);
  const labelW = Math.min(96, box.w * 0.32);
  const valueW = 56;
  const barW = box.w - labelW - valueW;
  const rowH = Math.min(32, box.h / Math.max(chart.categories.length, 1));
  let y = box.y + Math.max(2, (box.h - rowH * chart.categories.length) / 2);

  chart.categories.forEach((c, i) => {
    const v = chart.values[i] ?? 0;
    doc.fillColor('#333333').font(font).fontSize(8.5).text(c, box.x, y + rowH / 2 - 6, {
      width: labelW - 6,
      lineBreak: false,
      ellipsis: true,
    });
    // 0 值只留底槽、不画彩条：否则 1px 细线会被读成"有值"
    const len = v > 0 ? Math.max(2, (v / max) * barW) : 0;
    doc.rect(box.x + labelW, y + rowH / 2 - 5, barW, 10).fill('#eef4fb');
    if (len > 0) doc.rect(box.x + labelW, y + rowH / 2 - 5, len, 10).fill(CHART_PALETTE[i % CHART_PALETTE.length]);
    doc.fillColor('#0b2f6b').font(font).fontSize(8.5).text(`${v}`, box.x + labelW + barW + 4, y + rowH / 2 - 6, {
      width: valueW - 6,
      lineBreak: false,
    });
    y += rowH;
  });
}

function drawLine(
  doc: PDFKit.PDFDocument,
  chart: ReportChart,
  box: { x: number; y: number; w: number; h: number },
  font: string,
): void {
  const padL = 30;
  const padR = 16;
  const padB = 18;
  const padT = 8;
  const plotW = box.w - padL - padR;
  const plotH = box.h - padB - padT;
  // 上限取 5 的整数倍，Y 轴刻度都是整齐的整十数
  const max = Math.max(5, Math.ceil(Math.max(...chart.values, 1) / 5) * 5);
  const n = chart.values.length;

  // 网格与 Y 轴刻度（5 档）
  for (let i = 0; i <= 5; i += 1) {
    const gy = box.y + padT + (plotH / 5) * i;
    doc.moveTo(box.x + padL, gy).lineTo(box.x + padL + plotW, gy).strokeColor('#e8eff8').lineWidth(0.6).stroke();
    const v = Math.round(max - (max / 5) * i);
    // 0 刻度不标数字：与 X 轴首标签距离太近
    if (v > 0) doc.fillColor('#93a7bb').font(font).fontSize(6.5).text(String(v), box.x, gy - 4, { width: padL - 4, align: 'right', lineBreak: false });
  }

  const px = (i: number) => box.x + padL + (n === 1 ? plotW / 2 : (plotW / (n - 1)) * i);
  const py = (v: number) => box.y + padT + plotH - (v / max) * plotH;

  // 折线与数据点
  doc.moveTo(px(0), py(chart.values[0] ?? 0));
  chart.values.forEach((v, i) => doc.lineTo(px(i), py(v)));
  doc.strokeColor(CHART_PALETTE[0]).lineWidth(1.6).stroke();
  chart.values.forEach((v, i) => {
    doc.circle(px(i), py(v), 1.8).fill(CHART_PALETTE[0]);
  });

  // X 轴标签：过密时隔点抽样
  const step = Math.ceil(n / 8);
  chart.categories.forEach((c, i) => {
    if (i % step !== 0 && i !== n - 1) return;
    doc.fillColor('#93a7bb').font(font).fontSize(6.5).text(c, px(i) - 18, box.y + padT + plotH + 3, {
      width: 36,
      align: 'center',
      lineBreak: false,
    });
  });
}

/** 单页图表 PDF（白底、无页边距），供 PDF 章节插入或转 PNG */
function chartPdf(chart: ReportChart, fontPath: string | null, fontFamily: string | null, w: number, h: number): Promise<Buffer> {
  const doc = new PDFDocument({ size: [w, h], margin: 0, info: { Title: chart.title, Creator: 'Smart-Screen-AI' } });
  const stream = new PassThrough();
  const chunks: Buffer[] = [];
  stream.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => stream.on('end', () => resolve(Buffer.concat(chunks))));
  doc.pipe(stream);

  let font = 'Helvetica';
  if (fontPath && existsSync(fontPath)) {
    try {
      if (fontFamily) doc.registerFont('chart', fontPath, fontFamily);
      else doc.registerFont('chart', fontPath);
      font = 'chart';
    } catch {
      font = 'Helvetica';
    }
  }

  doc.rect(0, 0, w, h).fill('#ffffff');
  drawChart(doc, chart, { x: 12, y: 10, w: w - 24, h: h - 20 }, font);
  doc.end();
  return done;
}

/**
 * 把图表渲染成 PNG（Word 插图用）。
 * 依赖系统转换器：macOS 用内置 sips；Linux 用 poppler 的 pdftoppm。
 * 都不可用时返回 null，由调用方降级为文本条表格，不阻断报告生成。
 */
export async function chartPng(
  chart: ReportChart,
  fontPath: string | null,
  fontFamily: string | null,
  width = 1000,
  height?: number,
): Promise<{ buffer: Buffer; width: number; height: number } | null> {
  // 高度按图表类型自适应：条形图行数越多越高，避免插入文档后上下大片空白
  const h =
    height ??
    (chart.kind === 'pie' ? 400 : chart.kind === 'bar' ? Math.max(240, 96 + chart.categories.length * 42) : 340);
  const pdf = await chartPdf(chart, fontPath, fontFamily, width, h);
  let dir: string | null = null;
  try {
    dir = mkdtempSync(join(tmpdir(), 'ssai-chart-'));
    const pdfPath = join(dir, 'chart.pdf');
    const pngPath = join(dir, 'chart.png');
    writeFileSync(pdfPath, pdf);

    const converters: Array<{ cmd: string; args: string[] }> = [
      { cmd: 'sips', args: ['-s', 'format', 'png', pdfPath, '--out', pngPath] },
      { cmd: 'pdftoppm', args: ['-png', '-singlefile', '-r', '150', pdfPath, pngPath.replace(/\.png$/, '')] },
    ];
    for (const c of converters) {
      try {
        execFileSync(c.cmd, c.args, { stdio: 'ignore', timeout: 15_000 });
        // pdftoppm 的 -singlefile 会补 .png 后缀，统一按候选路径探测
        for (const p of [pngPath, pngPath.replace(/\.png$/, '-1.png')]) {
          if (existsSync(p)) return { buffer: readFileSync(p), width, height: h };
        }
      } catch {
        continue;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    if (dir) {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // 临时目录清理失败不影响报告
      }
    }
  }
}
