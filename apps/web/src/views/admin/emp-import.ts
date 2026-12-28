/**
 * 员工台账批量导入：表头识别与模板。
 *
 * 和编制导入的区别：员工表列多、列序不固定，所以这里不做「固定 5 列」的位置映射，
 * 而是认表头（中文别名），只把认出来的列送去后端；
 * 后端按同一份别名表复认一次，前端多认一列、后端不认也不会写错字段。
 */
import { parseCsv, parseXlsx } from './plan-import';

/** 字段 → 表头别名（与后端 hr-emp-import.service.ts 的 defs() 保持一致） */
const ALIASES: Record<string, string[]> = {
  empNo: ['工号', '员工编号', 'empno', 'emp_no'],
  name: ['姓名', '名字', 'name'],
  deptName: ['部门', '所属部门', 'dept', 'deptname', 'dept_name'],
  position: ['岗位', '职位', 'position'],
  level: ['职级', 'level'],
  status: ['状态', '在职状态', 'status'],
  hireDate: ['入职日期', '入职时间', 'hiredate', 'hire_date'],
  leaveDate: ['离职日期', 'leavedate', 'leave_date'],
  edu: ['学历', 'edu'],
  salaryBand: ['薪资档位', '档位', '薪资等级', 'salaryband', 'salary_band'],
  perf: ['绩效', '绩效等级', 'perf'],
  gender: ['性别', 'gender'],
  birthYear: ['出生年份', '出生年', 'birthyear', 'birth_year'],
};

export const EMP_TEMPLATE_HEAD = '工号,姓名,部门,岗位,职级,状态,入职日期,离职日期,学历,薪资档位,绩效,性别,出生年份';

const norm = (s: string) => String(s ?? '').replace(/^\uFEFF/, '').replace(/\s+/g, '').toLowerCase();

/** 表头行 → {列下标: 字段名}；前 5 行里找，必须认出「姓名」 */
function mapHeader(row: string[]): Record<number, string> | null {
  const out: Record<number, string> = {};
  let hasName = false;
  row.forEach((cell, i) => {
    const k = norm(cell);
    if (!k) return;
    for (const [field, aliases] of Object.entries(ALIASES)) {
      if (aliases.includes(k)) {
        if (out[i] === undefined) out[i] = field;
        if (field === 'name') hasName = true;
        break;
      }
    }
  });
  return hasName ? out : null;
}

export interface EmpImportRowInput {
  line: number;
  [key: string]: string | number;
}

export interface EmpParseResult {
  ok: boolean;
  message?: string;
  rows: EmpImportRowInput[];
  /** 认出来的列，给页面说人话："已识别：工号 / 姓名 / 部门 …" */
  fields: string[];
}

export async function parseEmpFile(file: File): Promise<EmpParseResult> {
  const name = file.name.toLowerCase();
  let raw: string[][] = [];
  try {
    if (name.endsWith('.xlsx')) raw = await parseXlsx(file);
    else if (name.endsWith('.xls')) return { ok: false, message: '不支持老版 .xls，请另存为 .xlsx 或 CSV', rows: [], fields: [] };
    else raw = parseCsv(await file.text());
  } catch (e: any) {
    return { ok: false, message: e?.message ?? '文件解析失败', rows: [], fields: [] };
  }
  if (!raw.length) return { ok: false, message: '文件是空的', rows: [], fields: [] };

  let headerRow = -1;
  let cols: Record<number, string> | null = null;
  for (let i = 0; i < Math.min(raw.length, 5); i += 1) {
    const m = mapHeader(raw[i]);
    if (m) { headerRow = i; cols = m; break; }
  }
  if (!cols) {
    return { ok: false, message: '没认出表头（至少要有一列「姓名」），点「下载模板」对照一下', rows: [], fields: [] };
  }

  const rows: EmpImportRowInput[] = [];
  for (let i = headerRow + 1; i < raw.length; i += 1) {
    const r = raw[i];
    const obj: EmpImportRowInput = { line: i + 1 };
    let any = false;
    for (const [idx, field] of Object.entries(cols)) {
      const v = String(r[Number(idx)] ?? '').trim();
      if (!v) continue; // 空单元格 = 不改，不要传空串
      obj[field] = v;
      any = true;
    }
    if (any) rows.push(obj);
  }
  if (!rows.length) return { ok: false, message: '表头认出来了，但下面没有数据行', rows: [], fields: [] };
  return { ok: true, rows, fields: Array.from(new Set(Object.values(cols))) };
}

/** 模板：带上两个示例行，客户照填即可；工号留空=新建，填了=改这个人 */
export function empTemplateCsv(): string {
  const body = [
    'RD0099,示例-新建员工,研发中心,前端工程师,P6,在职,2026-12-01,,本科,5,B,男,1996',
    'RD0072,韩雨,,高级前端,,,,,,,,',
  ];
  return `\uFEFF${[EMP_TEMPLATE_HEAD, ...body].join('\r\n')}\r\n`;
}
