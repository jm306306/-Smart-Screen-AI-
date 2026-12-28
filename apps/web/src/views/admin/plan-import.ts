/**
 * 编制历史批量导入的「文件 → 结构化行」这一层（纯前端，零依赖）。
 *
 * 为什么不用 xlsx 库：为了一个后台导入功能往主包里塞几百 KB 的解析库不划算，
 * 而且客户给的表往往只是「部门 / 生效日 / 编制」三列。这里用浏览器自带的
 * DecompressionStream('deflate-raw') 解 zip，再用 DOMParser 拆 sheet1.xml，
 * 只支持 .xlsx 的常规形态（共享字符串 + 内联字符串 + 数值），足够覆盖 Excel 另存的表。
 *
 * 解析失败不抛死：返回 { ok:false, message }，让页面提示"请另存为 CSV 再试"。
 */

export interface ParsedSheet {
  ok: boolean;
  message?: string;
  rows: string[][];
  /** 识别到的列映射，用于页面显示"已识别：部门/生效日/编制" */
  columns?: { dept: number; day: number; plan: number; note: number };
}

const DECODER = new TextDecoder('utf-8');

/* ============================== CSV ============================== */

/** 猜分隔符：先看第一行（引号外）谁出现得多 */
function guessDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuote = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuote = !inQuote;
    else if (!inQuote && ch in counts) counts[ch] += 1;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] > 0 ? best[0] : ',';
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const delim = guessDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuote = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuote) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 1; } else inQuote = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') inQuote = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch === '\r') { /* 交给 \n 处理 */ }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  // 去掉完全空白的行，但保留行号语义（调用方按数组下标 + 表头偏移算行号）
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

/* ============================== XLSX（最小实现） ============================== */

function u16(b: Uint8Array, o: number): number { return b[o] | (b[o + 1] << 8); }
function u32(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  // 复制成独立 ArrayBuffer：Uint8Array 可能挂在 SharedArrayBuffer 上，BlobPart 不接受
  const copy = new Uint8Array(data.length);
  copy.set(data);
  const stream = new Blob([copy.buffer]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** 读 zip 目录，把需要的小文件解出来（store 或 deflate） */
async function unzip(buf: Uint8Array, wanted: (name: string) => boolean): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  // 从尾部找 EOCD（0x06054b50），最多扫 64KB
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i -= 1) {
    if (u32(buf, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 xlsx（缺少 zip 目录）');
  const count = u16(buf, eocd + 10);
  let p = u32(buf, eocd + 16);
  for (let n = 0; n < count; n += 1) {
    if (u32(buf, p) !== 0x02014b50) break;
    const method = u16(buf, p + 10);
    const csize = u32(buf, p + 20);
    const nameLen = u16(buf, p + 28);
    const extraLen = u16(buf, p + 30);
    const commentLen = u16(buf, p + 32);
    const localOff = u32(buf, p + 42);
    const name = DECODER.decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!wanted(name)) continue;
    // 本地头：30 字节 + 文件名 + 扩展字段，之后才是压缩数据
    const lNameLen = u16(buf, localOff + 26);
    const lExtraLen = u16(buf, localOff + 28);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(start, start + csize);
    const plain = method === 0 ? raw : await inflateRaw(raw);
    out.set(name, DECODER.decode(plain));
  }
  return out;
}

/** "AB12" → 27（0 基列号） */
function colIndex(ref: string): number {
  const m = ref.match(/^([A-Z]+)/);
  if (!m) return 0;
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function xmlText(el: Element | null): string {
  if (!el) return '';
  return el.textContent ?? '';
}

export async function parseXlsx(file: File): Promise<string[][]> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const files = await unzip(buf, (n) =>
    n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n),
  );
  const sharedXml = files.get('xl/sharedStrings.xml');
  const shared: string[] = [];
  if (sharedXml) {
    const doc = new DOMParser().parseFromString(sharedXml, 'application/xml');
    for (const si of Array.from(doc.getElementsByTagName('si'))) {
      // 一个 si 里可能有多个 t（富文本分片），拼起来才是完整文案
      shared.push(Array.from(si.getElementsByTagName('t')).map((t) => xmlText(t)).join(''));
    }
  }
  const sheetName = Array.from(files.keys()).filter((n) => n.startsWith('xl/worksheets/')).sort()[0];
  if (!sheetName) throw new Error('xlsx 里没有工作表');
  const sheetXml = files.get(sheetName)!;
  const doc = new DOMParser().parseFromString(sheetXml, 'application/xml');

  // 按真实行号建表：合并单元格是按坐标（A2:A6）描述的，一旦丢掉 r 属性就没法对位
  const byRow = new Map<number, string[]>();
  let fallbackRow = 0;
  for (const rowEl of Array.from(doc.getElementsByTagName('row'))) {
    fallbackRow += 1;
    const rowNo = Number(rowEl.getAttribute('r') ?? fallbackRow) || fallbackRow;
    const cells: string[] = [];
    for (const c of Array.from(rowEl.getElementsByTagName('c'))) {
      const idx = colIndex(c.getAttribute('r') ?? 'A1');
      const type = c.getAttribute('t');
      let val = '';
      if (type === 's') {
        const v = c.getElementsByTagName('v')[0];
        const si = Number(xmlText(v));
        val = shared[si] ?? '';
      } else if (type === 'inlineStr') {
        val = Array.from(c.getElementsByTagName('t')).map((t) => xmlText(t)).join('');
      } else {
        val = xmlText(c.getElementsByTagName('v')[0]);
      }
      cells[idx] = val;
    }
    byRow.set(rowNo, cells);
  }

  /**
   * 合并单元格：客户表最常见的形态是"部门名只写一次，往下合并 5 行"。
   * 不展开合并区域，下面 4 行就是空部门 → 全部判"部门不存在"，客户会以为系统坏了。
   * 规范行为是按左上角的值填充整个合并区（Excel 里肉眼看到的也是这样）。
   */
  for (const m of Array.from(doc.getElementsByTagName('mergeCell'))) {
    const ref = m.getAttribute('ref') ?? '';
    const parts = ref.split(':');
    if (parts.length !== 2) continue;
    const r1 = Number(parts[0].replace(/^[A-Z]+/, ''));
    const c1 = colIndex(parts[0]);
    const r2 = Number(parts[1].replace(/^[A-Z]+/, ''));
    const c2 = colIndex(parts[1]);
    if (!r1 || !r2 || r2 < r1) continue;
    const anchor = byRow.get(r1)?.[c1] ?? '';
    if (String(anchor).trim() === '') continue;
    for (let r = r1; r <= r2; r += 1) {
      const line = byRow.get(r) ?? [];
      for (let c = c1; c <= c2; c += 1) {
        if (String(line[c] ?? '').trim() === '') line[c] = anchor;
      }
      byRow.set(r, line);
    }
  }

  const rows: string[][] = [];
  for (const rowNo of Array.from(byRow.keys()).sort((a, b) => a - b)) {
    const cells = byRow.get(rowNo)!;
    if (cells.some((v) => String(v ?? '').trim() !== '')) rows.push(Array.from(cells, (v) => String(v ?? '')));
  }
  return rows;
}

/* ============================== 表头映射 ============================== */

const HEADER_ALIASES = {
  dept: ['部门', '部门名称', '组织', '组织名称', 'dept', 'department'],
  day: ['生效日', '生效日期', '日期', '时间', 'effectiveday', 'day', 'date'],
  plan: ['编制', '编制人数', '人数', '计划编制', 'plan', 'headcount'],
  note: ['备注', '说明', '原因', 'note', 'remark'],
};

function normHeader(s: string): string {
  return String(s ?? '').replace(/[\s\u3000（）()*＊:：]/g, '').toLowerCase();
}

/**
 * Excel 把日期存成"1899-12-30 起的序列号"（2026-10-01 = 46297 这种），
 * 客户直接用 Excel 填的日期列十有八九是数字，不是字符串。不转就会全部校验失败。
 */
function serialToDay(raw: string): string | null {
  const s = String(raw ?? '').trim();
  if (!/^\d{4,5}(\.\d+)?$/.test(s)) return null;
  const n = Math.round(Number(s));
  if (!Number.isFinite(n) || n < 20000 || n > 80000) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function dayCell(raw: string): string {
  return serialToDay(raw) ?? String(raw ?? '');
}

export function mapColumns(rows: string[][]): ParsedSheet {
  if (!rows.length) return { ok: false, message: '文件是空的', rows: [] };
  const find = (row: string[], keys: string[]) => {
    const cells = row.map(normHeader);
    for (const k of keys) {
      const hit = cells.findIndex((c) => c === k || c.startsWith(k));
      if (hit >= 0) return hit;
    }
    return -1;
  };
  // 前 5 行里找表头
  let headerRow = -1;
  let cols = { dept: -1, day: -1, plan: -1, note: -1 };
  for (let i = 0; i < Math.min(rows.length, 5); i += 1) {
    const c = {
      dept: find(rows[i], HEADER_ALIASES.dept),
      day: find(rows[i], HEADER_ALIASES.day),
      plan: find(rows[i], HEADER_ALIASES.plan),
      note: find(rows[i], HEADER_ALIASES.note),
    };
    if (c.dept >= 0 && c.day >= 0 && c.plan >= 0) { headerRow = i; cols = c; break; }
  }
  if (headerRow < 0) {
    // 没表头就按「部门, 生效日, 编制, 备注」的固定顺序解释——客户手工表常常省略表头
    return {
      ok: rows[0].length >= 3,
      message: rows[0].length >= 3 ? undefined : '没找到表头，且列数不足 3 列（部门 / 生效日 / 编制）',
      rows: rows.map((r, i) => [String(i + 1), r[0] ?? '', dayCell(r[1] ?? ''), r[2] ?? '', r[3] ?? '']),
      columns: { dept: 1, day: 2, plan: 3, note: 4 },
    };
  }
  const body = rows.slice(headerRow + 1).map((r, i) => [
    String(headerRow + 2 + i), // 行号：表头占第 1 行，数据从第 2 行开始
    r[cols.dept] ?? '',
    dayCell(r[cols.day] ?? ''),
    r[cols.plan] ?? '',
    cols.note >= 0 ? (r[cols.note] ?? '') : '',
  ]);
  return { ok: true, rows: body, columns: { dept: 1, day: 2, plan: 3, note: 4 } };
}

/** 入口：按扩展名选解析器，统一产出「行号, 部门, 生效日, 编制, 备注」五列 */
export async function parseSheetFile(file: File): Promise<ParsedSheet> {
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith('.xlsx')) return mapColumns(await parseXlsx(file));
    if (name.endsWith('.xls')) return { ok: false, message: '不支持老版 .xls，请用 Excel 另存为 .xlsx 或 CSV', rows: [] };
    return mapColumns(parseCsv(await file.text()));
  } catch (e: any) {
    return { ok: false, message: e?.message ?? '文件解析失败', rows: [] };
  }
}

/** 给用户一个能直接改的模板（Excel 打开另存即可） */
export function templateCsv(depts: Array<{ name: string; plan: number }>): string {
  const head = '部门,生效日,编制,备注';
  const body = depts.slice(0, 3).map((d) => `${d.name},2025-12-01,${d.plan},基线（系统初始化）`);
  return `\uFEFF${[head, ...body, '研发中心,2026-06-01,74,扩编 2 人'].join('\r\n')}\r\n`;
}
