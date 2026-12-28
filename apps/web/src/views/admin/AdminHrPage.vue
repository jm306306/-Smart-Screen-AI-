<script setup lang="ts">
/**
 * 智慧 HR 后台台账页
 *
 * 四个资源共用一套骨架：一个表格 + 一个弹窗表单 + 一次删除确认。
 * 差异全部收敛到 FIELDS / COLS 两张声明表里，加字段只改声明，不动机板逻辑。
 *
 * 几个刻意的产品决定：
 *  - 薪资档位默认脱敏，点「显示档位」才取数，且这次点击会写进操作日志
 *  - 员工删除只对「已离职」开放，删除会连带清考勤，所以确认文案必须写明
 *  - 保存成功后不整页刷新，只重载当前表；大屏那边是实时聚合，下一次轮询自己会变
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { hrApi, type DepartmentRow, type EmployeeRow, type HrMeta, type JobRow, type PlanImportBatch, type PlanImportItem, type PlanImportPreview, type PlanImportRowInput, type PlanRequest, type PlanRequestSummary, type PlanVersionRow, type SnapshotOverview, type TrainingRow,
  type EmpImportBatch, type EmpImportMode, type EmpImportPreview, type ImportDraft } from './hr-api';
import { parseSheetFile, templateCsv } from './plan-import';
import { empTemplateCsv, parseEmpFile, type EmpImportRowInput } from './emp-import';
import { configApi, getBootstrap } from './admin-api';

type Resource = 'employees' | 'departments' | 'jobs' | 'trainings' | 'snapshots';
type FieldType = 'text' | 'number' | 'date' | 'select' | 'textarea';

interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: Array<{ value: string | number; label: string }>;
  span?: 1 | 2;
  hint?: string;
  required?: boolean;
  disabledOnEdit?: boolean;
}

const route = useRoute();

/**
 * 会话权限：页面上的按钮跟着权限项走，别让 HR 专员点了才被 403。
 * 真正的拦截在后端（AuthGuard 的 PERM_RULES），这里只负责"别画出来"。
 */
const me = reactive<{ role: string; perms: string[]; dataScope: 'all' | 'dept'; deptName: string; name: string }>({
  role: '', perms: [], dataScope: 'all', deptName: '', name: '',
});
/** 部门主管：数据在服务端已按部门收口，这里只负责别让筛选器假装能跨部门 */
const scoped = computed(() => me.dataScope === 'dept');
const can = (perm: string) => me.role === 'admin' || me.perms.includes(perm);
const RES_PERM: Record<string, string> = {
  employees: 'hr:employee', departments: 'hr:department', jobs: 'hr:job', trainings: 'hr:training',
};
const canCreate = computed(() => !!RES_PERM[resource.value] && can(RES_PERM[resource.value] + ':create'));
const canUpdate = computed(() => !!RES_PERM[resource.value] && can(RES_PERM[resource.value] + ':update'));
const canDelete = computed(() => !!RES_PERM[resource.value] && can(RES_PERM[resource.value] + ':delete'));
const resource = computed<Resource>(() => {
  const seg = route.path.split('/').pop() ?? 'employees';
  return (['employees', 'departments', 'jobs', 'trainings', 'snapshots'].includes(seg) ? seg : 'employees') as Resource;
});

const meta = ref<HrMeta | null>(null);
const empRows = ref<EmployeeRow[]>([]);
const deptRows = ref<DepartmentRow[]>([]);
const jobRows = ref<JobRow[]>([]);
const trainRows = ref<TrainingRow[]>([]);
const empTotal = ref(0);

const loading = ref(false);
const saving = ref(false);
const error = ref('');
const formError = ref('');
const toast = ref('');
const keyword = ref('');
const deptFilter = ref('');
const statusFilter = ref('');
const page = ref(1);
const pageSize = ref(12);
const revealSalary = ref(false);
const snap = ref<SnapshotOverview | null>(null);
const snapDays = ref(30);

const modal = reactive<{ open: boolean; mode: 'create' | 'edit'; id: string }>({ open: false, mode: 'create', id: '' });
const form = ref<Record<string, any>>({});
const confirmState = reactive<{ open: boolean; title: string; message: string; run: null | (() => Promise<void>) }>({
  open: false, title: '', message: '', run: null,
});

/**
 * 编制变更史弹窗：列表 + 补录一条。
 * 编制是"会变的历史事实"，所以这里不是"改数"，是"追加一个生效版本"；
 * 同一天重复提交按修正处理（后端 upsert），历史那天不会多行。
 */
const planDlg = reactive({
  open: false,
  deptId: '',
  deptName: '',
  rows: [] as PlanVersionRow[],
  plan: 0,
  day: '',
  note: '',
  /** 变更原因：审批人据此判断该不该批，比"备注"重要，所以单列一个必填项 */
  reason: '',
  saving: false,
  error: '',
  today: (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })(),
});

async function openPlanHistory(r: DepartmentRow) {
  planDlg.open = true;
  planDlg.deptId = r.id;
  planDlg.deptName = r.name;
  planDlg.plan = r.headcountPlan;
  planDlg.day = planDlg.today;
  planDlg.note = '';
  planDlg.reason = '';
  planDlg.error = '';
  planDlg.rows = [];
  await loadPlanHistory();
}

/**
 * 部门编辑里的"编制人数"只读：从这儿跳到变更申请，把部门与当前值带上。
 * 编辑弹窗本来可以直接改编制（updateDepartment），那等于给审批流留了个后门。
 */
function requestPlanFromEdit() {
  const id = modal.id;
  const name = String(form.value.name ?? '');
  const plan = Number(form.value.headcountPlan ?? 0);
  modal.open = false;
  planDlg.open = true;
  planDlg.deptId = id;
  planDlg.deptName = name;
  planDlg.plan = plan;
  planDlg.day = planDlg.today;
  planDlg.note = '';
  planDlg.reason = '';
  planDlg.error = '';
  planDlg.rows = [];
  loadPlanHistory();
}

async function loadPlanHistory() {
  try {
    planDlg.rows = (await hrApi.planVersions(planDlg.deptId)).rows;
  } catch (e: any) {
    planDlg.error = e?.message ?? '变更史加载失败';
  }
}

/**
 * 批量导入：文件 → 行 → 试算 → 导入。
 * 关键产品决定：试算和导入走同一个后端入口（dryRun 开关），
 * 保证"预览会写什么"和"实际写了什么"是同一套判定，不会预览说 3 行、导入却写 5 行。
 */
const imp = reactive({
  open: false,
  fileName: '',
  rows: [] as PlanImportRowInput[],
  preview: null as PlanImportPreview | null,
  parsing: false,
  importing: false,
  error: '',
  note: '',
  /** 这一批是重试哪一次被退掉的导入：留空=普通导入 */
  retryOf: '',
  /** 被重试批次的文件名，只为在弹窗里说人话（"重试 编制历史0815.xlsx"） */
  retryFile: '',
  /** 这次试算的留痕 id：导入时带回去，批次才知道"照哪次试算导的" */
  draftId: '',
});

const IMP_TEXT: Record<string, string> = {
  insert: '新增', update: '覆盖', same: '无变化', duplicate: '重复跳过', error: '错误',
};
const IMP_CLASS: Record<string, string> = {
  insert: 'st-ok', update: 'st-warn', same: 'st-idle', duplicate: 'st-offline', error: 'st-alarm',
};

function downloadTemplate() {
  const csv = templateCsv(deptRows.value.map((d) => ({ name: d.name, plan: d.headcountPlan })));
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '编制历史导入模板.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function onPickFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  imp.parsing = true;
  imp.error = '';
  imp.preview = null;
  imp.fileName = file.name;
  try {
    const parsed = await parseSheetFile(file);
    if (!parsed.ok) throw new Error(parsed.message ?? '文件解析失败');
    const rows: PlanImportRowInput[] = parsed.rows.map((r) => ({
      line: Number(r[0]) || 0,
      dept: String(r[1] ?? '').trim(),
      effectiveDay: String(r[2] ?? '').trim(),
      plan: String(r[3] ?? '').trim(),
      note: String(r[4] ?? '').trim(),
    })).filter((r) => r.dept || r.effectiveDay || String(r.plan));
    if (!rows.length) throw new Error('没解析出数据行（检查表头是否包含 部门 / 生效日 / 编制）');
    imp.rows = rows;
    const pv = await hrApi.previewPlanImport(rows, file.name);
    imp.preview = pv.preview;
    imp.draftId = pv.draftId ?? '';
  } catch (err: any) {
    imp.error = err?.message ?? '解析失败';
    imp.rows = [];
    imp.preview = null;
  } finally {
    imp.parsing = false;
    input.value = ''; // 允许重复选同一个文件
  }
}

async function commitImport() {
  if (!imp.preview) return;
  imp.importing = true;
  imp.error = '';
  try {
    const retryOf = imp.retryOf;
    const res = await hrApi.importPlanVersions(imp.rows, imp.fileName || '粘贴导入', retryOf || null, imp.draftId || undefined);
    const s = res.preview.summary;
    if (retryOf) {
      toast.value = s.insert + s.update === 0
        ? `重试完成：与现有版本无差异（0 行改动），已记在 #${retryOf} 的重试链上`
        : `重试完成：新增 ${s.insert} 行、覆盖 ${s.update} 行，已接在 #${retryOf} 之后${s.error ? `，跳过 ${s.error} 行错误` : ''}`;
    } else {
      toast.value = `导入完成：新增 ${s.insert} 行、覆盖 ${s.update} 行${s.error ? `，跳过 ${s.error} 行错误` : ''}（批次 ${res.batchId ?? '—'}，可在导入记录里整批退回）`;
    }
    setTimeout(() => { toast.value = ''; }, 5200);
    imp.open = false;
    imp.preview = null;
    imp.rows = [];
    imp.retryOf = '';
    imp.retryFile = '';
    imp.draftId = '';
    // 编制变了，顶部「编制 / 缺口 / 达成率」也得跟着变——只 reload 表格会留下一个过期的汇总条
    await Promise.all([loadMeta(), load()]);
  } catch (err: any) {
    imp.error = err?.message ?? '导入失败';
  } finally {
    imp.importing = false;
  }
}


/**
 * 员工台账导入：客户接手系统时手上一定有一份人资导出的花名册，一条条敲不现实。
 * 判定规则写在服务端（空单元格=不改、有工号按工号认人、无工号按姓名+部门唯一匹配），
 * 前端只做「认表头 → 试算 → 让人看清差异 → 落库 → 可整批退回」，不重复实现判定。
 */
const empImp = reactive({
  open: false,
  /** 首次交接用 upsert；日常维护用 update-only，谁没在表里就报错，不悄无声息建人 */
  mode: 'upsert' as EmpImportMode,
  fileName: '',
  /** 文件里识别到的列名（只用于提示"认了几列"） */
  headers: [] as string[],
  /** 本次允许写库的列；空数组=全部允许。没勾的列即使表里有值也不写 */
  writeFields: [] as string[],
  rows: [] as EmpImportRowInput[],
  preview: null as EmpImportPreview | null,
  /** 试算后有人改过：后端 409，这里留着原文与"确认覆盖"入口 */
  stale: '',
  /** 这次试算的留痕 id：导入时带回去，批次才知道"照哪次试算导的"，也用来核验表没被换过 */
  draftId: '',
  parsing: false,
  importing: false,
  error: '',
});
const empBatches = reactive({
  open: false,
  /** 批次 = 真导进去的；试算 = 只看没导的（留痕表），两件事不能混在一个列表里 */
  tab: 'batch' as 'batch' | 'draft',
  rows: [] as EmpImportBatch[],
  drafts: [] as ImportDraft[],
  loading: false,
  busy: '',
  error: '',
});

const EMP_TEXT: Record<string, string> = { create: '新增', update: '更新', noop: '无变化', error: '错误' };
const EMP_CLASS: Record<string, string> = { create: 'st-ok', update: 'st-warn', noop: 'st-idle', error: 'st-alarm' };

/** 打开导入：默认"全部列可写"，用户从这一步开始收窄范围 */
function openEmpImport() {
  empImp.open = true;
  empImp.error = '';
  empImp.stale = '';
  empImp.preview = null;
  empImp.draftId = '';
  empImp.writeFields = EMP_WRITE_FIELDS.map((f) => f.key);
}

function downloadEmpTemplate() {
  const blob = new Blob([empTemplateCsv()], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '员工台账导入模板.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function onPickEmpFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  empImp.parsing = true;
  empImp.error = '';
  empImp.preview = null;
  empImp.fileName = file.name;
  try {
    const parsed = await parseEmpFile(file);
    if (!parsed.ok) throw new Error(parsed.message ?? '文件解析失败');
    empImp.headers = parsed.fields;
    empImp.writeFields = EMP_WRITE_FIELDS.map((f) => f.key);
    empImp.rows = parsed.rows;
    empImp.stale = '';
    empImp.preview = await hrApi.previewEmpImport(
      parsed.rows as unknown as Array<Record<string, unknown>>,
      empImp.mode,
      empImp.writeFields,
      file.name,
    );
    empImp.draftId = empImp.preview?.draftId ?? '';
  } catch (err: any) {
    empImp.error = err?.message ?? '解析失败';
    empImp.rows = [];
    empImp.preview = null;
  } finally {
    empImp.parsing = false;
    input.value = '';
  }
}

/** 可写列：和 server 的 allowedFields 同一份口径，界面只负责勾 */
const EMP_WRITE_FIELDS: Array<{ key: string; label: string }> = [
  { key: 'deptName', label: '部门' }, { key: 'position', label: '岗位' }, { key: 'level', label: '职级' },
  { key: 'status', label: '状态' }, { key: 'hireDate', label: '入职日期' }, { key: 'leaveDate', label: '离职日期' },
  { key: 'edu', label: '学历' }, { key: 'salaryBand', label: '薪资档位' }, { key: 'perf', label: '绩效' },
  { key: 'gender', label: '性别' }, { key: 'birthYear', label: '出生年份' },
];

/** 试算那一刻每个人的 updated_at：导入时回传，后端据此发现"你试算完有人改过这个人" */
function empSeen() {
  const seen: Record<string, string> = {};
  empImp.preview?.rows.forEach((r) => {
    if (r.empId && r.matchedAt) seen[r.empId] = r.matchedAt;
  });
  return seen;
}

async function commitEmpImport(force = false) {
  if (!empImp.preview) return;
  empImp.importing = true;
  empImp.error = '';
  try {
    const res = await hrApi.importEmployees(
      empImp.rows as unknown as Array<Record<string, unknown>>,
      empImp.fileName || '员工台账',
      empImp.mode,
      { fields: empImp.writeFields, seen: empSeen(), force, draftId: empImp.draftId || undefined },
    );
    const s = res.summary;
    toast.value = `导入完成：新增 ${s.create} 人、更新 ${s.update} 人（批次 ${res.batchId}，可在「导入记录」整批退回）`;
    setTimeout(() => { toast.value = ''; }, 5600);
    empImp.open = false;
    empImp.preview = null;
    empImp.rows = [];
    empImp.stale = '';
    await Promise.all([loadMeta(), load()]);
  } catch (err: any) {
    const msg = err?.message ?? '导入失败';
    // 409 不是"导失败"，是"要不要覆盖别人刚改的值"——交给用户决定，别默默重算后重导
    if (/被改过/.test(msg)) empImp.stale = msg;
    else empImp.error = msg;
  } finally {
    empImp.importing = false;
  }
}

/** 重新试算：拿到最新的值和时间戳，冲突自然消失 */
async function refreshEmpPreview() {
  if (!empImp.rows.length) return;
  empImp.stale = '';
  empImp.error = '';
  try {
    empImp.preview = await hrApi.previewEmpImport(
      empImp.rows as unknown as Array<Record<string, unknown>>,
      empImp.mode,
      empImp.writeFields,
      empImp.fileName,
    );
    empImp.draftId = empImp.preview?.draftId ?? '';
  } catch (err: any) {
    empImp.error = err?.message ?? '重新试算失败';
  }
}

/** 勾/取消一列：白名单变了必须重算，否则屏幕上还显示着"会改薪资"而实际不写 */
async function toggleEmpField(key: string) {
  const base = empImp.writeFields.length ? empImp.writeFields : EMP_WRITE_FIELDS.map((f) => f.key);
  // 至少留一列：全不勾等于"什么都不写"，应该用取消导入，而不是让人误以为导了
  if (base.includes(key) && base.length === 1) return;
  const next = base.includes(key) ? base.filter((k) => k !== key) : [...base, key];
  // 保持声明顺序，别让勾选顺序影响展示
  empImp.writeFields = EMP_WRITE_FIELDS.map((f) => f.key).filter((k) => next.includes(k));
  if (!empImp.rows.length) return;
  empImp.stale = '';
  try {
    empImp.preview = await hrApi.previewEmpImport(
      empImp.rows as unknown as Array<Record<string, unknown>>,
      empImp.mode,
      empImp.writeFields,
      empImp.fileName,
    );
    empImp.draftId = empImp.preview?.draftId ?? '';
  } catch (err: any) {
    empImp.error = err?.message ?? '重新试算失败';
  }
}

/** 切模式要重算：同一个文件在 upsert 下是"新增 1 人"，在 update-only 下可能是"1 行错误"，不能沿用旧试算 */
async function switchEmpMode(mode: EmpImportMode) {
  if (empImp.mode === mode) return;
  empImp.mode = mode;
  if (!empImp.rows.length) return;
  empImp.error = '';
  try {
    empImp.preview = await hrApi.previewEmpImport(
      empImp.rows as unknown as Array<Record<string, unknown>>,
      mode,
      empImp.writeFields,
      empImp.fileName,
    );
  } catch (err: any) {
    empImp.error = err?.message ?? '重新试算失败';
  }
}

/** 把这次试算导出成 CSV：几百行没人会逐行滚，客户要的是能拿去签字的差异表 */
function exportEmpDiff() {
  if (!empImp.preview) return;
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ['行号', '动作', '工号', '姓名', '部门', '改动', '问题'];
  const body = empImp.preview.rows.map((r) => [
    r.line,
    EMP_TEXT[r.action] ?? r.action,
    r.empNo,
    r.name,
    r.deptName,
    r.changes.map((c) => `${c.label} ${c.before ?? ''}→${c.after ?? ''}`).join('；'),
    r.errors.join('；'),
  ]);
  const summ = empImp.preview.summary;
  const meta = [`# 文件：${empImp.fileName || '未命名'}`, `# 模式：${empImp.mode === 'upsert' ? '允许新增' : '仅更新'}`, `# 新增 ${summ.create} / 更新 ${summ.update} / 无变化 ${summ.noop} / 错误 ${summ.error}`];
  // 注释行、表头、数据行各自是"一行"，别把字符串当数组去 map
  const lines = [...meta.map((m) => esc(m)), head.map((h) => esc(h)).join(','), ...body.map((r) => r.map((c) => esc(c)).join(','))];
  const csv = `\uFEFF${lines.join('\r\n')}\r\n`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `员工导入差异-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function openEmpBatches() {
  empBatches.open = true;
  empBatches.error = '';
  empBatches.tab = 'batch';
  empBatches.loading = true;
  try {
    empBatches.rows = (await hrApi.empImportBatches(20)).rows;
  } catch (err: any) {
    empBatches.error = err?.message ?? '导入记录加载失败';
  } finally {
    empBatches.loading = false;
  }
}

/** 试算记录：谁在什么时候拿哪个文件试算过、几行错、勾了哪些列 */
async function loadDrafts() {
  empBatches.tab = 'draft';
  empBatches.error = '';
  empBatches.loading = true;
  try {
    empBatches.drafts = (await hrApi.importDrafts(undefined, 40)).rows;
  } catch (err: any) {
    empBatches.error = err?.message ?? '试算记录加载失败';
  } finally {
    empBatches.loading = false;
  }
}

async function revertEmpBatch(b: EmpImportBatch) {
  empBatches.busy = b.id;
  empBatches.error = '';
  try {
    const r = await hrApi.revertEmpImport(b.id);
    const parts = [`删除新增 ${r.deleted} 人`, `还原更新 ${r.restored} 人`];
    if (r.skipped.length) parts.push(`跳过 ${r.skipped.length} 行（导入后又被改过）`);
    toast.value = `已回退批次 ${b.id}：${parts.join('，')}`;
    setTimeout(() => { toast.value = ''; }, 5600);
    empBatches.rows = (await hrApi.empImportBatches(20)).rows;
    await Promise.all([loadMeta(), load()]);
  } catch (err: any) {
    empBatches.error = err?.message ?? '回退失败';
  } finally {
    empBatches.busy = '';
  }
}

/**
 * 导入记录：一次导入是一个批次，可以整批退回。
 * 「导错了」是客户一定会发生的事（选错文件、旧模板、少一列），所以撤销得是产品能力，
 * 不能让客户去找运维删数据。
 */
const batches = reactive({
  open: false,
  loading: false,
  error: '',
  rows: [] as PlanImportBatch[],
  /** 第一次点「回退」只进入确认态，第二次才真的退——避免手滑把一批正经数据退掉 */
  confirming: '',
  /** 勾选退的确认态单独记，别跟"整批退"共用一个变量（否则先点整批再点勾选会直接执行） */
  confirmingSel: '',
  busy: '',
  /** 勾选的行：key = batchId|deptId@day */
  picked: {} as Record<string, boolean>,
});

async function openBatches() {
  batches.open = true;
  batches.error = '';
  batches.confirming = '';
  await loadBatches();
}

async function loadBatches() {
  batches.loading = true;
  try {
    batches.rows = (await hrApi.planImports(20)).rows;
    // 刷新后把已退掉/已不存在的行从勾选里剔除，避免拿着旧 key 去提交
    const alive = new Set<string>();
    for (const b of batches.rows) for (const it of b.items) if (!it.reverted) alive.add(pickKey(b.id, it));
    for (const k of Object.keys(batches.picked)) if (!alive.has(k)) delete batches.picked[k];
  } catch (e: any) {
    batches.error = e?.message ?? '导入记录加载失败';
  } finally {
    batches.loading = false;
  }
}

type BatchItem = PlanImportBatch['items'][number];

function pickKey(batchId: string, it: BatchItem): string {
  return `${batchId}|${it.deptId}@${it.effectiveDay}`;
}
function isPicked(b: PlanImportBatch, it: BatchItem): boolean {
  return !!batches.picked[pickKey(b.id, it)];
}
function togglePick(b: PlanImportBatch, it: BatchItem) {
  const k = pickKey(b.id, it);
  if (batches.picked[k]) delete batches.picked[k];
  else batches.picked[k] = true;
  batches.confirmingSel = '';
}
function pickedItems(b: PlanImportBatch): BatchItem[] {
  return b.items.filter((it) => !it.reverted && isPicked(b, it));
}
function allPicked(b: PlanImportBatch): boolean {
  const live = b.items.filter((it) => !it.reverted);
  return live.length > 0 && live.every((it) => isPicked(b, it));
}
function toggleAll(b: PlanImportBatch) {
  const live = b.items.filter((it) => !it.reverted);
  const on = allPicked(b);
  for (const it of live) {
    const k = pickKey(b.id, it);
    if (on) delete batches.picked[k];
    else batches.picked[k] = true;
  }
  batches.confirmingSel = '';
}

function statusText(b: PlanImportBatch): string {
  if (b.written === 0) return '无改动';
  return b.status === 'applied' ? '已生效' : b.status === 'partial' ? '部分回退' : '已回退';
}
function statusClass(b: PlanImportBatch): string {
  if (b.written === 0) return 'st-offline';
  return b.status === 'applied' ? 'st-ok' : b.status === 'partial' ? 'st-warn' : 'st-offline';
}

/** 按此表重试：把批次号带进导入弹窗，导入时作为 retry_of 记下来 */
function retryBatch(b: PlanImportBatch) {
  batches.open = false;
  imp.retryOf = b.id;
  imp.retryFile = b.fileName;
  imp.open = true;
  imp.error = '';
  imp.preview = null;
  imp.rows = [];
  imp.fileName = '';
}

/** 批次里每行改了什么：新增只报新值，覆盖才画 原→新（新增的"原值"不存在，画成 —→ 会让人以为丢了数据） */
function fmtBatchItem(i: PlanImportBatch['items'][number]): string {
  return i.action === 'update'
    ? `${i.deptName} ${i.effectiveDay} ${i.oldPlan ?? '—'}→${i.newPlan}`
    : `${i.deptName} ${i.effectiveDay} 新增 ${i.newPlan}`;
}

/**
 * 回退也要审批。
 *
 * 回退改的是历史版本表——客户现场"导错了退一下"看起来是小操作，
 * 但它会动到已经在用的大屏数字，所以和调编制一样：提申请，由别人批。
 * 弹窗里同时给出影响行清单和原因输入，省掉"点两次确认"这种糊弄式二次确认。
 */
const rv = reactive({
  open: false,
  batchId: '',
  fileName: '',
  mode: 'all' as 'all' | 'selected',
  rows: [] as PlanImportBatch['items'],
  reason: '',
  error: '',
  busy: false,
});

function openRevert(b: PlanImportBatch, mode: 'all' | 'selected') {
  const rows = mode === 'selected' ? pickedItems(b) : b.items.filter((it) => !it.reverted);
  if (!rows.length) return;
  rv.open = true;
  rv.batchId = b.id;
  rv.fileName = b.fileName;
  rv.mode = mode;
  rv.rows = rows;
  rv.reason = '';
  rv.error = '';
}

async function submitRevert() {
  rv.error = '';
  if (rv.reason.trim().length < 4) {
    rv.error = '请填写回退原因（至少 4 个字），审批人要据此判断该不该退';
    return;
  }
  rv.busy = true;
  try {
    const picks = rv.mode === 'selected'
      ? rv.rows.map((it) => ({ deptId: it.deptId, effectiveDay: it.effectiveDay }))
      : undefined;
    const r = await hrApi.submitPlanRequest({
      kind: 'revert',
      batchId: rv.batchId,
      reason: rv.reason.trim(),
      picks,
    });
    toast.value = `已提交回退申请 ${r.id}：${rv.mode === 'selected' ? `退回选中 ${rv.rows.length} 行` : `退回整批 ${rv.rows.length} 行`}，待审批后生效`;
    setTimeout(() => { toast.value = ''; }, 5200);
    rv.open = false;
    batches.open = false;
    await loadRequests();
  } catch (e: any) {
    rv.error = e?.message ?? '提交回退申请失败';
  } finally {
    rv.busy = false;
  }
}

/* ---------------- 审批中心 ---------------- */

/** 当前生效的审批阈值：弹窗说明、按钮文案都按配置来说，不能写死 3/5 */
const thresholds = reactive({ single: 3, total: 5, revert: 5 });

async function loadThresholds() {
  try {
    const rows = await configApi.list('hr');
    const get = (k: string, d: number) => Number(rows.find((r) => r.key === k)?.value ?? d);
    thresholds.single = get('hr.plan.approve.singleDelta', 3);
    thresholds.total = get('hr.plan.approve.totalDelta', 5);
    thresholds.revert = get('hr.plan.approve.revertRows', 5);
  } catch {
    // 没配置权限的账号（如 hr 专员、部门主管）读不到：保持默认值，他们只看单据
  }
}

/** 从站内通知带进来的单据号：审批中心里把这一单高亮出来 */
const focusReq = ref('');

const appr = reactive({
  open: false,
  loading: false,
  error: '',
  rows: [] as PlanRequest[],
  summary: { pending: 0, approved: 0, rejected: 0, mine: 0 } as PlanRequestSummary,
  filter: 'pending' as 'pending' | 'approved' | 'rejected' | 'cancelled' | 'all',
  busy: '',
  /** 正在填驳回原因的单据 id；空串表示没在填 */
  rejecting: '',
  rejectNote: '',
  /** 并发冲突：审批时发现这一天在提交之后被别人改过；id 为空表示没有冲突在展示 */
  conflict: { id: '', message: '' },
});

async function loadRequests() {
  appr.error = '';
  try {
    const res = await hrApi.planRequests(appr.filter === 'all' ? undefined : appr.filter, 40);
    appr.rows = res.rows;
    appr.summary = res.summary;
  } catch (e: any) {
    appr.error = e?.message ?? '单据加载失败';
  }
}

/* ---------------- 审批规则（阈值配置） ---------------- */

const rule = reactive({
  open: false,
  loading: false,
  saving: false,
  error: '',
  single: 3,
  total: 5,
  revert: 5,
  updatedAt: '',
});

async function openRules() {
  rule.open = true;
  rule.loading = true;
  rule.error = '';
  try {
    const rows = await configApi.list('hr');
    const get = (k: string) => rows.find((r) => r.key === k);
    rule.single = Number(get('hr.plan.approve.singleDelta')?.value ?? 3);
    rule.total = Number(get('hr.plan.approve.totalDelta')?.value ?? 5);
    rule.revert = Number(get('hr.plan.approve.revertRows')?.value ?? 5);
    rule.updatedAt = get('hr.plan.approve.singleDelta')?.updatedAt ?? '';
  } catch (e: any) {
    rule.error = e?.message ?? '审批规则加载失败';
  } finally {
    rule.loading = false;
  }
}

async function saveRules() {
  rule.error = '';
  // 阈值必须都是正整数：0 会让所有单据都走两级，负数和空值直接把分级判废
  const nums: Array<[string, number, string]> = [
    ['hr.plan.approve.singleDelta', rule.single, '单部门阈值'],
    ['hr.plan.approve.totalDelta', rule.total, '单量阈值'],
    ['hr.plan.approve.revertRows', rule.revert, '回退行数阈值'],
  ];
  for (const [, v, label] of nums) {
    if (!Number.isInteger(v) || v < 1) {
      rule.error = `${label}必须是 ≥1 的整数`;
      return;
    }
  }
  rule.saving = true;
  try {
    for (const [k, v] of nums) await configApi.set(k, String(v));
    rule.open = false;
    toast.value = `审批规则已保存：单部门 ≥${rule.single} 人、合计 ≥${rule.total} 人、回退 ≥${rule.revert} 行加签二级（下一单生效）`;
  } catch (e: any) {
    rule.error = e?.message ?? '保存失败';
  } finally {
    rule.saving = false;
  }
}

async function openApprovals() {
  appr.open = true;
  appr.loading = true;
  try {
    await loadRequests();
  } finally {
    appr.loading = false;
  }
}

/**
 * 通知点进来的深链：页面已经挂着时路由参数变化不会触发 onMounted，
 * 所以统一收敛到一个函数，挂载和 watch 各调一次。
 */
async function openFromQuery() {
  const reqId = String(route.query.req ?? '');
  if (!reqId) return;
  focusReq.value = reqId;
  appr.filter = 'all';
  appr.open = true;
  appr.loading = true;
  try { await loadRequests(); } finally { appr.loading = false; }
}

async function switchFilter(f: typeof appr.filter) {
  appr.filter = f;
  appr.rejecting = '';
  appr.loading = true;
  try {
    await loadRequests();
  } finally {
    appr.loading = false;
  }
}

async function refreshAfterApply() {
  await Promise.all([loadMeta(), load(), loadRequests()]);
  if (batches.open) await loadBatches();
  if (planDlg.open) await loadPlanHistory();
}

async function doApprove(r: PlanRequest, force = false) {
  appr.busy = r.id;
  appr.error = '';
  if (!force) appr.conflict = { id: '', message: '' };
  try {
    const out = await hrApi.approvePlanRequest(r.id, force ? '审批人确认覆盖并发改动' : '', force);
    const res = out.result ?? {};
    toast.value = r.kind === 'revert'
      ? `已通过 ${r.id}：删除 ${res.deleted ?? 0} 行、还原 ${res.restored ?? 0} 行${Array.isArray(res.skipped) && res.skipped.length ? `，跳过 ${(res.skipped as string[]).length} 行` : ''}`
      : `已通过 ${r.id}：${r.items.length} 行编制变更已生效`;
    setTimeout(() => { toast.value = ''; }, 5600);
    appr.conflict = { id: '', message: '' };
    await refreshAfterApply();
  } catch (e: any) {
    const msg = String(e?.message ?? '审批失败');
    // 409 并发冲突：不当成普通报错糊过去，单独摆出来让审批人做选择
    if (msg.includes('已被别的单据改动')) {
      appr.conflict = { id: r.id, message: msg };
    } else {
      appr.error = msg;
    }
  } finally {
    appr.busy = '';
  }
}

async function doReject(r: PlanRequest) {
  if (appr.rejecting !== r.id) {
    appr.rejecting = r.id;
    appr.rejectNote = '';
    return;
  }
  if (appr.rejectNote.trim().length < 4) {
    appr.error = '驳回必须写明原因（至少 4 个字）';
    return;
  }
  appr.busy = r.id;
  appr.error = '';
  try {
    await hrApi.rejectPlanRequest(r.id, appr.rejectNote.trim());
    toast.value = `已驳回 ${r.id}，编制未发生变化`;
    setTimeout(() => { toast.value = ''; }, 4200);
    appr.rejecting = '';
    await loadRequests();
  } catch (e: any) {
    appr.error = e?.message ?? '驳回失败';
  } finally {
    appr.busy = '';
  }
}

async function doCancel(r: PlanRequest) {
  appr.busy = r.id;
  appr.error = '';
  try {
    await hrApi.cancelPlanRequest(r.id);
    toast.value = `已撤销 ${r.id}`;
    setTimeout(() => { toast.value = ''; }, 3600);
    await loadRequests();
  } catch (e: any) {
    appr.error = e?.message ?? '撤销失败';
  } finally {
    appr.busy = '';
  }
}

const REQ_STATUS: Record<PlanRequest['status'], string> = {
  pending: '待审批', approved: '已通过', rejected: '已驳回', cancelled: '已撤销',
};
const REQ_BADGE: Record<PlanRequest['status'], string> = {
  pending: 'st-warn', approved: 'st-ok', rejected: 'st-offline', cancelled: 'st-offline',
};
function stepHint(r: PlanRequest): string {
  if (r.status !== 'pending') return '';
  const cur = r.currentStep;
  if (!cur) return '';
  if (r.isMine) return `这是你自己提的单：现在卡在第 ${cur.level} 级（${cur.roleLabel}），等该级负责人处理。`;
  if (!r.canApprove) return `当前是第 ${cur.level} 级（${cur.roleLabel}）：需要 ${cur.perm} 权限才能审这一单。`;
  const prev = (r.steps || []).filter((st) => st.status === 'approved').slice(-1)[0];
  if (prev && prev.reviewer && prev.reviewer === me.name && cur.level > 1) {
    return `第 ${cur.level - 1} 级已由你签字：同一人不能连审两级，第二级要换另一位账号。`;
  }
  return '';
}

/** 真正能点"通过/驳回"：有这一级权限 + 不是自己提的 + 不是刚签过上一级的那个人 */
function canAct(r: PlanRequest): boolean {
  if (r.status !== 'pending' || !r.canReview) return false;
  const cur = r.currentStep;
  if (!cur) return false;
  const prev = (r.steps || []).filter((st) => st.status === 'approved').slice(-1)[0];
  return !(prev && prev.reviewer && prev.reviewer === me.name && cur.level > 1);
}

function reqKind(r: PlanRequest): string {
  return r.kind === 'adjust' ? '编制调整' : '回退导入';
}
/**
 * 单据明细的展示口径：说"编制从多少变成多少"，而不是说版本表插了几行。
 * action 记的是版本行是新增还是覆盖（那天原本没有显式行就是 insert），
 * 但审批人关心的是 26→28；只要那天有生效值就按"变化"写，只有从未设过编制才叫"新增"。
 */
function fmtReqItem(it: PlanRequest['items'][number]): string {
  if (it.action === 'delete') return `${it.deptName} ${it.effectiveDay} 删除 ${it.oldPlan ?? '—'}`;
  if (it.oldPlan !== null && it.oldPlan !== undefined) {
    return `${it.deptName} ${it.effectiveDay} ${it.oldPlan}→${it.newPlan}`;
  }
  return `${it.deptName} ${it.effectiveDay} 新增 ${it.newPlan}`;
}

async function submitPlan() {
  planDlg.error = '';
  if (planDlg.reason.trim().length < 4) {
    planDlg.error = '请填写变更原因（至少 4 个字），审批人要据此判断该不该批';
    return;
  }
  planDlg.saving = true;
  try {
    const r = await hrApi.submitPlanRequest({
      kind: 'adjust',
      reason: planDlg.reason.trim(),
      title: `${planDlg.deptName} 编制调整`,
      items: [{
        deptId: planDlg.deptId,
        effectiveDay: planDlg.day,
        plan: Number(planDlg.plan),
        note: planDlg.note,
      }],
    });
    toast.value = `已提交变更申请 ${r.id}（${planDlg.deptName} ${planDlg.day} → ${planDlg.plan} 人），待审批后生效`;
    setTimeout(() => { toast.value = ''; }, 5200);
    planDlg.reason = '';
    await loadRequests();
  } catch (e: any) {
    planDlg.error = e?.message ?? '提交失败';
  } finally {
    planDlg.saving = false;
  }
}

const TITLE: Record<Resource, string> = {
  employees: '员工台账',
  departments: '组织编制',
  jobs: '招聘岗位',
  trainings: '培训项目',
  snapshots: '历史快照',
};

const DESC: Record<Resource, string> = {
  employees: '在册、试用、离职三种状态的统一台账；改完大屏下次轮询即生效。薪资只存档位，且默认脱敏。',
  departments: '编制与在岗按部门对账，缺口一眼可见；部门下还有人时禁止删除。',
  jobs: '在招岗位与招聘漏斗；在招天数按开启日期实时算，不读存量字段。',
  trainings: '培训项目的计划/完成/通过率；完成人次不能超过计划，通过率按 0~1 存、按百分比展示。',
  snapshots: '每天零点留一份人力水位：编制、在册、缺口、入职、离职、风险人数、出勤率。编制是可覆盖字段，改了历史就没了，只能靠快照记住。',
};

const searchHint = computed(() => ({
  employees: '搜索姓名 / 工号 / 岗位',
  departments: '搜索部门名称 / 城市',
  jobs: '搜索岗位名称 / 部门',
  trainings: '搜索项目名称',
  snapshots: '按日期搜索（如 2026-12）',
}[resource.value]));

const deptOptions = computed(() => (meta.value?.departments ?? []).map((d) => ({ value: d.id, label: d.name })));
const dict = computed(() => meta.value?.dicts);

/* ------------------------------ 字段声明 ------------------------------ */

const FIELDS = computed<Record<Resource, FieldDef[]>>(() => ({
  employees: [
    { key: 'name', label: '姓名', type: 'text', required: true },
    { key: 'empNo', label: '工号', type: 'text', hint: '留空自动生成，沿用现有 HR 前缀', disabledOnEdit: true },
    { key: 'deptId', label: '所属部门', type: 'select', options: deptOptions.value, required: true },
    { key: 'position', label: '岗位', type: 'text' },
    { key: 'level', label: '职级', type: 'select', options: (dict.value?.levels ?? []).map((v) => ({ value: v, label: v })) },
    {
      key: 'status', label: '在职状态', type: 'select',
      options: [
        { value: 'active', label: '在册' },
        { value: 'probation', label: '试用期' },
        { value: 'resigned', label: '已离职' },
      ],
    },
    { key: 'hireDate', label: '入职日期', type: 'date' },
    { key: 'leaveDate', label: '离职日期', type: 'date', hint: '状态为已离职时生效，留空取今天' },
    {
      key: 'perf', label: '绩效', type: 'select',
      options: (dict.value?.perfs ?? []).map((v) => ({ value: v, label: v })),
    },
    {
      key: 'salaryBand', label: '薪资档位', type: 'select',
      options: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: n, label: `第 ${n} 档` })),
      hint: '库里只有档位，没有金额',
    },
    {
      key: 'edu', label: '学历', type: 'select',
      options: (dict.value?.edus ?? []).map((v) => ({ value: v, label: v })),
    },
    {
      key: 'gender', label: '性别', type: 'select',
      options: [{ value: 'M', label: '男' }, { value: 'F', label: '女' }],
    },
    { key: 'birthYear', label: '出生年份', type: 'number', hint: '用于年龄分布，可留空' },
  ],
  departments: [
    { key: 'name', label: '部门名称', type: 'text', required: true },
    {
      key: 'kind', label: '部门类型', type: 'select',
      options: [{ value: 'fn', label: '职能' }, { value: 'biz', label: '业务' }],
    },
    { key: 'city', label: '所在城市', type: 'text' },
    { key: 'headcountPlan', label: '编制人数', type: 'number', hint: '大屏「编制达成率」的分母' },
  ],
  jobs: [
    { key: 'title', label: '岗位名称', type: 'text', required: true, span: 2 },
    { key: 'deptId', label: '所属部门', type: 'select', options: deptOptions.value, required: true },
    { key: 'headcount', label: '需求人数', type: 'number' },
    { key: 'openedDay', label: '开启日期', type: 'date', hint: '在招天数从这里算' },
    { key: 'owner', label: '招聘负责人', type: 'text' },
    { key: 'applied', label: '累计投递', type: 'number' },
    { key: 'screened', label: '初筛通过', type: 'number' },
    { key: 'interviewed', label: '已面试', type: 'number' },
    { key: 'offered', label: '已发 Offer', type: 'number' },
    { key: 'onboarded', label: '已入职', type: 'number', hint: '不能超过需求人数' },
  ],
  trainings: [
    { key: 'name', label: '项目名称', type: 'text', required: true, span: 2 },
    {
      key: 'kind', label: '培训类型', type: 'select',
      options: [
        { value: 'onboarding', label: '入职培训' },
        { value: 'leadership', label: '领导力' },
        { value: 'compliance', label: '合规必修' },
        { value: 'skill', label: '专业技能' },
      ],
    },
    {
      key: 'status', label: '项目状态', type: 'select',
      options: [
        { value: 'planning', label: '待开始' },
        { value: 'running', label: '进行中' },
        { value: 'done', label: '已完成' },
      ],
    },
    { key: 'planCnt', label: '计划人次', type: 'number' },
    { key: 'doneCnt', label: '完成人次', type: 'number' },
    { key: 'passRatePct', label: '通过率（%）', type: 'number', hint: '填 0~100，库里存 0~1' },
    { key: 'startDay', label: '开始日期', type: 'date' },
    { key: 'endDay', label: '结束日期', type: 'date' },
  ],
  snapshots: [],
}));

/* ------------------------------ 统计条 ------------------------------ */

const stats = computed(() => {
  const s = meta.value?.stats;
  if (!s) return [];
  if (resource.value === 'employees') {
    return [
      { label: '在册', value: s.onDuty, unit: '人', tone: 'ok' },
      { label: '编制', value: s.headcountPlan, unit: '人', tone: '' },
      { label: '缺口', value: s.gap, unit: '人', tone: s.gap > 0 ? 'warn' : 'ok' },
      { label: '已离职', value: s.resigned, unit: '人', tone: '' },
    ];
  }
  if (resource.value === 'departments') {
    return [
      { label: '编制', value: s.headcountPlan, unit: '人', tone: '' },
      { label: '在岗', value: s.onDuty, unit: '人', tone: 'ok' },
      { label: '缺口', value: s.gap, unit: '人', tone: s.gap > 0 ? 'warn' : 'ok' },
      { label: '达成率', value: `${s.achievePct}%`, unit: '', tone: '' },
    ];
  }
  if (resource.value === 'jobs') {
    const applied = jobRows.value.reduce((a, r) => a + r.applied, 0);
    const onboarded = jobRows.value.reduce((a, r) => a + r.onboarded, 0);
    return [
      { label: '在招岗位', value: jobRows.value.length, unit: '个', tone: 'idle' },
      { label: '需求合计', value: jobRows.value.reduce((a, r) => a + r.headcount, 0), unit: '人', tone: '' },
      { label: '累计投递', value: applied, unit: '份', tone: '' },
      { label: '已入职', value: onboarded, unit: '人', tone: 'ok' },
    ];
  }
  if (resource.value === 'snapshots') {
    const k = snap.value?.kpi;
    if (!k) return [];
    const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `${n}` : '持平');
    return [
      { label: '当前在册', value: k.onDutyNow, unit: `人（较区间初 ${signed(k.onDutyDelta)}）`, tone: 'ok' },
      { label: '当前缺口', value: k.gapNow, unit: `人（${signed(k.gapDelta)}）`, tone: k.gapNow > 0 ? 'warn' : 'ok' },
      { label: '区间入职', value: k.hiresSum, unit: '人次', tone: '' },
      { label: '区间离职', value: k.leavesSum, unit: '人次', tone: k.leavesSum > k.hiresSum ? 'warn' : '' },
    ];
  }
  const plan = trainRows.value.reduce((a, r) => a + r.planCnt, 0);
  const done = trainRows.value.reduce((a, r) => a + r.doneCnt, 0);
  const pass = trainRows.value.length
    ? Math.round((trainRows.value.reduce((a, r) => a + r.passRate, 0) / trainRows.value.length) * 1000) / 10
    : 0;
  return [
    { label: '项目数', value: trainRows.value.length, unit: '项', tone: 'idle' },
    { label: '计划人次', value: plan, unit: '人次', tone: '' },
    { label: '完成人次', value: done, unit: '人次', tone: 'ok' },
    { label: '平均通过率', value: `${pass}%`, unit: '', tone: '' },
  ];
});

/* ------------------------------ 加载 ------------------------------ */

async function load() {
  loading.value = true;
  error.value = '';
  try {
    if (resource.value === 'employees') {
      const res = await hrApi.employees({
        q: keyword.value.trim(),
        deptId: deptFilter.value,
        status: statusFilter.value,
        page: page.value,
        pageSize: pageSize.value,
        revealSalary: revealSalary.value ? '1' : '',
      });
      empRows.value = res.rows;
      empTotal.value = res.total;
    } else if (resource.value === 'departments') {
      deptRows.value = (await hrApi.departments()).rows;
    } else if (resource.value === 'jobs') {
      jobRows.value = (await hrApi.jobs({ deptId: deptFilter.value })).rows;
    } else if (resource.value === 'snapshots') {
      snap.value = await hrApi.snapshots(snapDays.value);
    } else {
      trainRows.value = (await hrApi.trainings()).rows;
    }
  } catch (e: any) {
    error.value = e?.message ?? '加载失败';
  } finally {
    loading.value = false;
  }
}

async function loadMeta() {
  try {
    meta.value = await hrApi.meta();
  } catch (e: any) {
    error.value = e?.message ?? '基础数据加载失败';
  }
}

onMounted(async () => {
  try {
    const boot = await getBootstrap();
    me.role = boot.user.role;
    me.name = boot.user.name ?? '';
    me.perms = boot.user.perms ?? [];
    me.dataScope = boot.user.dataScope === 'dept' ? 'dept' : 'all';
    me.deptName = boot.user.deptName ?? '';
  } catch {
    // 拿不到 bootstrap 就当作没有任何动作权限：页面只读，总比误触后一堆 403 好
    me.perms = [];
  }
  await loadMeta();
  await load();
  // 待审角标：进页面就让他知道有多少单在等着批
  await loadRequests();
  await loadThresholds();
  // 从站内通知点进来（#/admin/hr/departments?req=PR...）：直接开审批中心，别让人再找一遍
  await openFromQuery();
});

watch(() => route.query.req, () => { void openFromQuery(); });

watch(resource, () => {
  // 切 tab 必须把弹窗关掉：否则员工表单会套进部门字段，看着像数据错乱
  modal.open = false;
  confirmState.open = false;
  formError.value = '';
  keyword.value = '';
  deptFilter.value = '';
  statusFilter.value = '';
  page.value = 1;
  load();
});

/** 非员工表走前端分页；员工表后端已分页 */
const filteredRows = computed<any[]>(() => {
  const kw = keyword.value.trim().toLowerCase();
  const base: any[] =
    resource.value === 'departments' ? deptRows.value
      : resource.value === 'jobs' ? jobRows.value
        : resource.value === 'trainings' ? trainRows.value
          : resource.value === 'snapshots' ? [...(snap.value?.rows ?? [])].reverse()
            : empRows.value;
  if (!kw) return base;
  // 快照表的字段是日期/人数，没有名字可搜，不参与关键词过滤
  if (resource.value === 'snapshots') return base;
  return base.filter((r) => [r.name, r.title, r.deptName, r.city, r.kindLabel].some((v) => String(v ?? '').toLowerCase().includes(kw)));
});

const visibleRows = computed(() => {
  if (resource.value === 'employees') return empRows.value;
  return filteredRows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value);
});

// 之前 totalPages/rowCount 都取 visibleRows.length（只有一页的 12 条），
// 结果"近 30 天"只显示 12 行、右下角还写"共 12 天"，翻页按钮永远灰着
const rowCount = computed(() => (resource.value === 'employees' ? empTotal.value : filteredRows.value.length));

const totalPages = computed(() => {
  const total = rowCount.value;
  return Math.max(1, Math.ceil(total / pageSize.value));
});

/* ------------------------------ 表单 ------------------------------ */

function defaults(r: Resource): Record<string, any> {
  const today = new Date();
  const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  if (r === 'employees') {
    return { name: '', empNo: '', deptId: deptOptions.value[0]?.value ?? '', position: '', level: 'P5', status: 'active', hireDate: ymd, leaveDate: '', perf: 'B', salaryBand: 4, edu: '本科', gender: 'M', birthYear: '' };
  }
  if (r === 'departments') return { name: '', kind: 'biz', city: '北京', headcountPlan: 0 };
  if (r === 'jobs') return { title: '', deptId: deptOptions.value[0]?.value ?? '', headcount: 1, openedDay: ymd, owner: '', applied: 0, screened: 0, interviewed: 0, offered: 0, onboarded: 0 };
  return { name: '', kind: 'skill', status: 'planning', planCnt: 0, doneCnt: 0, passRatePct: 0, startDay: ymd, endDay: ymd };
}

function openCreate() {
  form.value = defaults(resource.value);
  modal.mode = 'create';
  modal.id = '';
  formError.value = '';
  modal.open = true;
}

function openEdit(row: any) {
  modal.mode = 'edit';
  modal.id = row.id;
  formError.value = '';
  if (resource.value === 'employees') {
    form.value = {
      name: row.name, empNo: row.empNo, deptId: row.deptId, position: row.position, level: row.level,
      status: row.status, hireDate: row.hireDate, leaveDate: row.leaveDate, perf: row.perf,
      salaryBand: row.salaryBand ?? 4, edu: row.edu, gender: row.gender || 'M', birthYear: row.birthYear ?? '',
    };
  } else if (resource.value === 'departments') {
    form.value = { name: row.name, kind: row.kind, city: row.city, headcountPlan: row.headcountPlan };
  } else if (resource.value === 'jobs') {
    form.value = {
      title: row.title, deptId: row.deptId, headcount: row.headcount, openedDay: row.openedDay,
      owner: row.owner, applied: row.applied, screened: row.screened, interviewed: row.interviewed,
      offered: row.offered, onboarded: row.onboarded,
    };
  } else {
    form.value = {
      name: row.name, kind: row.kind, status: row.status, planCnt: row.planCnt, doneCnt: row.doneCnt,
      passRatePct: Math.round(row.passRate * 1000) / 10, startDay: row.startDay, endDay: row.endDay,
    };
  }
  modal.open = true;
}

async function save() {
  saving.value = true;
  formError.value = '';
  try {
    const f = { ...form.value };
    if (resource.value === 'trainings') {
      f.passRate = Math.max(0, Math.min(1, Number(f.passRatePct ?? 0) / 100));
      delete f.passRatePct;
    }
    if (resource.value === 'employees' && !f.empNo) delete f.empNo;
    // 部门编辑不提交编制：编制走 /plan-requests 审批，后端也会拒绝直改
    if (resource.value === 'departments' && modal.mode === 'edit') delete f.headcountPlan;
    if (resource.value === 'employees' && f.status !== 'resigned') delete f.leaveDate;
    let msg = '';
    if (modal.mode === 'create') {
      const res: any = resource.value === 'employees' ? await hrApi.createEmployee(f)
        : resource.value === 'departments' ? await hrApi.createDepartment(f)
          : resource.value === 'jobs' ? await hrApi.createJob(f)
            : await hrApi.createTraining(f);
      msg = resource.value === 'employees'
        ? `已新增 ${res.empNo}，离职风险分 ${res.risk}`
        : '已新增';
    } else {
      if (resource.value === 'employees') await hrApi.updateEmployee(modal.id, f);
      else if (resource.value === 'departments') await hrApi.updateDepartment(modal.id, f);
      else if (resource.value === 'jobs') await hrApi.updateJob(modal.id, f);
      else await hrApi.updateTraining(modal.id, f);
      msg = '已保存，大屏下次轮询即更新';
    }
    modal.open = false;
    toast.value = msg;
    setTimeout(() => { toast.value = ''; }, 3200);
    await Promise.all([loadMeta(), load()]);
  } catch (e: any) {
    formError.value = e?.message ?? '保存失败';
  } finally {
    saving.value = false;
  }
}

function confirmDelete(row: any) {
  const name = row.name ?? row.title ?? row.id;
  let message = '';
  if (resource.value === 'employees') {
    message = `将删除员工「${name}」及其全部考勤记录，不可恢复。\n如果只是离职，请编辑状态为「已离职」，不要删除。`;
  } else if (resource.value === 'departments') {
    message = `将删除部门「${name}」。部门下还有员工或在招岗位时会被拒绝。`;
  } else if (resource.value === 'jobs') {
    message = `将删除岗位「${name}」及其漏斗数据。`;
  } else {
    message = `将删除培训项目「${name}」。`;
  }
  confirmState.title = `删除确认 · ${TITLE[resource.value]}`;
  confirmState.message = message;
  confirmState.run = async () => {
    try {
      if (resource.value === 'employees') {
        const res = await hrApi.deleteEmployee(row.id);
        toast.value = `已删除，连带清掉 ${res.deletedAttendance} 条考勤`;
      } else if (resource.value === 'departments') {
        await hrApi.deleteDepartment(row.id);
        toast.value = '部门已删除';
      } else if (resource.value === 'jobs') {
        await hrApi.deleteJob(row.id);
        toast.value = '岗位已删除';
      } else {
        await hrApi.deleteTraining(row.id);
        toast.value = '培训项目已删除';
      }
      setTimeout(() => { toast.value = ''; }, 3200);
      await Promise.all([loadMeta(), load()]);
    } catch (e: any) {
      error.value = e?.message ?? '删除失败';
    }
  };
  confirmState.open = true;
}

async function doDelete() {
  const run = confirmState.run;
  confirmState.open = false;
  if (run) await run();
}

async function toggleSalary() {
  if (revealSalary.value) {
    revealSalary.value = false;
    await load();
    return;
  }
  try {
    await hrApi.revealSalary();
    revealSalary.value = true;
    toast.value = '已展开薪资档位，本次操作已记入日志';
    setTimeout(() => { toast.value = ''; }, 3200);
    await load();
  } catch (e: any) {
    error.value = e?.message ?? '展开失败';
  }
}

function applyFilter() {
  page.value = 1;
  load();
}

/** 导出当前区间的快照：客户要拿去做周会材料，不给导出等于没做 */
function exportSnapCsv() {
  const rows = snap.value?.rows ?? [];
  if (!rows.length) return;
  const head = ['日期', '在册', '编制', '缺口', '达成率%', '当日入职', '当日离职', '高风险', '中风险', '出勤率%'];
  const lines = rows.map((r) => [
    r.day, r.onDuty, r.plan, r.gap, r.achieve, r.hires, r.leaves,
    r.riskHigh ?? '', r.riskMid ?? '', r.attendRate ?? '',
  ].join(','));
  // BOM：不加 Excel 打开中文表头是乱码
  const blob = new Blob(['\ufeff' + [head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `HR快照-${snap.value?.range.from ?? ''}至${snap.value?.range.to ?? ''}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

const riskTone = (v: number) => (v >= 70 ? 'st-alarm' : v >= 40 ? 'st-warn' : 'st-ok');
const statusTone = (v: string) => (v === 'active' ? 'st-ok' : v === 'probation' ? 'st-idle' : 'st-offline');
const statusLabel = (v: string) => (v === 'active' ? '在册' : v === 'probation' ? '试用期' : '已离职');
const trainKindLabel: Record<string, string> = { onboarding: '入职培训', leadership: '领导力', compliance: '合规必修', skill: '专业技能' };
const trainStatusLabel: Record<string, string> = { planning: '待开始', running: '进行中', done: '已完成' };
const trainStatusTone = (v: string) => (v === 'done' ? 'st-ok' : v === 'running' ? 'st-warn' : 'st-idle');
</script>

<template>
  <div class="page">
    <div class="head">
      <div class="head-copy">
        <div class="eyebrow">HR / {{ resource.toUpperCase() }}</div>
        <b>{{ TITLE[resource] }}</b>
        <p>{{ DESC[resource] }}</p>
      </div>
      <div class="head-actions">
        <div class="search">
          <span class="search-ico">⌕</span>
          <input v-model="keyword" :placeholder="searchHint" @keyup.enter="applyFilter" @input="page = 1" />
          <button v-if="keyword" class="clear" title="清空" @click="keyword = ''; applyFilter()">×</button>
        </div>
        <button class="btn ghost" :class="{ loading }" @click="load">刷新</button>
        <button
          v-if="can('hr:plan:approve') || can('hr:plan:approve:final') || can('hr:plan:submit')"
          class="btn ghost appr-btn"
          @click="openApprovals"
        >
          变更审批
          <span v-if="appr.summary.pending" class="appr-dot">{{ appr.summary.pending }}</span>
        </button>
        <button v-if="resource === 'departments' && can('hr:plan:history')" class="btn ghost" @click="openBatches">
          导入记录
        </button>
        <!-- 阈值是产品口径，不是代码常量：给管理员一个界面改，改完下一单就按新规则判级 -->
        <button v-if="resource === 'departments' && can('system:config:update')" class="btn ghost" @click="openRules">
          审批规则
        </button>
        <button v-if="resource === 'departments' && can('hr:plan:import')" class="btn ghost" @click="imp.open = true; imp.error = ''; imp.preview = null">
          批量导入编制
        </button>
        <button v-if="resource === 'employees' && can('hr:employee')" class="btn ghost" @click="openEmpBatches">
          导入记录
        </button>
        <button
          v-if="resource === 'employees' && can('hr:employee:create')"
          class="btn ghost"
          @click="openEmpImport"
        >
          批量导入员工
        </button>
        <button v-if="resource !== 'snapshots' && canCreate" class="btn primary" @click="openCreate">＋ 新增</button>
      </div>
    </div>

    <div v-if="error" class="err"><span>{{ error }}</span><button @click="error = ''">×</button></div>

    <div class="meta-line">
      <template v-for="(s, i) in stats" :key="s.label">
        <span v-if="i" class="sep" />
        <span :class="s.tone">{{ s.label }} <b>{{ s.value }}</b>{{ s.unit }}</span>
      </template>
      <span class="sep" />
      <span class="muted">租户 {{ meta?.stats.tenantId ?? '—' }}</span>
      <span v-if="scoped" class="scope-chip sm">只读 · {{ me.deptName }}</span>
      <span class="grow" />
      <button v-if="resource === 'employees' && can('hr:employee:salary')" class="btn mini ghost" :class="{ on: revealSalary }" @click="toggleSalary">
        {{ revealSalary ? '隐藏薪资档位' : '显示薪资档位' }}
      </button>
      <button v-if="resource === 'snapshots'" class="btn mini ghost" @click="exportSnapCsv">导出 CSV</button>
    </div>

    <div v-if="resource === 'employees'" class="filters">
      <span v-if="scoped" class="scope-chip">数据范围：{{ me.deptName }}（仅本部门）</span>
      <select v-else v-model="deptFilter" class="inp" @change="applyFilter">
        <option value="">全部部门</option>
        <option v-for="d in meta?.departments ?? []" :key="d.id" :value="d.id">{{ d.name }}</option>
      </select>
      <select v-model="statusFilter" class="inp" @change="applyFilter">
        <option value="">全部状态</option>
        <option value="active">在册</option>
        <option value="probation">试用期</option>
        <option value="resigned">已离职</option>
      </select>
      <span class="grow" />
      <span class="muted">共 {{ rowCount }} 条</span>
    </div>
    <div v-else-if="resource === 'snapshots'" class="filters">
      <select v-model.number="snapDays" class="inp" @change="load">
        <option :value="7">近 7 天</option>
        <option :value="30">近 30 天</option>
        <option :value="90">近 90 天</option>
      </select>
      <span class="muted">
        编制按「当天生效的版本」取；
        <b class="plan-ok" v-if="snap?.planSrc === 'version'">本区间全部有版本</b>
        <b class="plan-warn" v-else-if="snap?.planSrc === 'mixed'">本区间新旧口径混合</b>
        <b class="plan-warn" v-else>暂无版本，退化为当前编制</b>
      </span>
      <span class="grow" />
      <span class="muted">共 {{ rowCount }} 天</span>
    </div>
    <div v-else-if="resource === 'jobs'" class="filters">
      <span v-if="scoped" class="scope-chip">数据范围：{{ me.deptName }}（仅本部门）</span>
      <select v-else v-model="deptFilter" class="inp" @change="applyFilter">
        <option value="">全部部门</option>
        <option v-for="d in meta?.departments ?? []" :key="d.id" :value="d.id">{{ d.name }}</option>
      </select>
      <span class="grow" />
      <span class="muted">共 {{ rowCount }} 条</span>
    </div>

    <div class="card">
      <!-- 员工 -->
      <table v-if="resource === 'employees'" class="tbl">
        <thead>
          <tr>
            <th>工号</th><th>姓名</th><th>部门</th><th>岗位</th><th>职级</th><th>状态</th>
            <th>入职</th><th>司龄</th><th>绩效</th><th>离职风险</th><th>薪资档位</th><th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in visibleRows" :key="r.id">
            <td class="mono">{{ r.empNo }}</td>
            <td class="role-name">{{ r.name }}</td>
            <td>{{ r.deptName }}</td>
            <td class="dim">{{ r.position || '—' }}</td>
            <td>{{ r.level || '—' }}</td>
            <td><span class="badge" :class="statusTone(r.status)">{{ statusLabel(r.status) }}</span></td>
            <td class="mono dim">{{ r.hireDate }}</td>
            <td class="dim">{{ r.tenureYears }} 年</td>
            <td>{{ r.perf || '—' }}</td>
            <td><span class="badge" :class="riskTone(r.risk)">{{ r.risk }}</span></td>
            <td>
              <span v-if="r.salaryBand === null" class="masked" title="点击右上角「显示薪资档位」">••</span>
              <span v-else>第 {{ r.salaryBand }} 档</span>
            </td>
            <td class="ops">
              <button v-if="canUpdate" class="op" @click="openEdit(r)">编辑</button>
              <button v-if="canDelete" class="op danger" :disabled="r.status !== 'resigned'" :title="r.status !== 'resigned' ? '在册员工不允许删除，请先改状态为已离职' : ''" @click="confirmDelete(r)">删除</button>
            </td>
          </tr>
        </tbody>
      </table>

      <!-- 组织编制 -->
      <table v-else-if="resource === 'departments'" class="tbl">
        <thead>
          <tr><th>部门</th><th>类型</th><th>城市</th><th>编制</th><th>在岗</th><th>缺口</th><th>达成率</th><th>在招岗位</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in visibleRows" :key="r.id">
            <td class="role-name">{{ r.name }}</td>
            <td><span class="badge" :class="r.kind === 'fn' ? 'st-idle' : 'st-ok'">{{ r.kindLabel }}</span></td>
            <td class="dim">{{ r.city }}</td>
            <td class="num">{{ r.headcountPlan }}</td>
            <td class="num">{{ r.onDuty }}</td>
            <td><span class="badge" :class="r.gap > 0 ? 'st-warn' : 'st-ok'">{{ r.gap > 0 ? `缺 ${r.gap}` : '满编' }}</span></td>
            <td class="dim">{{ r.achievePct }}%</td>
            <td class="dim">{{ r.jobOpen }}</td>
            <td class="ops">
              <button v-if="can('hr:plan:history')" class="op" @click="openPlanHistory(r)">变更史</button>
              <button v-if="canUpdate" class="op" @click="openEdit(r)">编辑</button>
              <button v-if="canDelete" class="op danger" @click="confirmDelete(r)">删除</button>
            </td>
          </tr>
        </tbody>
      </table>

      <!-- 招聘岗位 -->
      <table v-else-if="resource === 'jobs'" class="tbl">
        <thead>
          <tr>
            <th>岗位</th><th>部门</th><th>需求</th><th>在招天数</th><th>投递</th><th>初筛</th>
            <th>面试</th><th>Offer</th><th>入职</th><th>满足率</th><th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in visibleRows" :key="r.id">
            <td class="role-name">{{ r.title }}</td>
            <td class="dim">{{ r.deptName }}</td>
            <td class="num">{{ r.headcount }}</td>
            <td><span class="badge" :class="r.daysOpen > 45 ? 'st-warn' : 'st-idle'">{{ r.daysOpen }} 天</span></td>
            <td class="dim">{{ r.applied }}</td>
            <td class="dim">{{ r.screened }}</td>
            <td class="dim">{{ r.interviewed }}</td>
            <td class="dim">{{ r.offered }}</td>
            <td class="num">{{ r.onboarded }}</td>
            <td class="dim">{{ r.fillPct }}%</td>
            <td class="ops">
              <button v-if="canUpdate" class="op" @click="openEdit(r)">编辑</button>
              <button v-if="canDelete" class="op danger" @click="confirmDelete(r)">删除</button>
            </td>
          </tr>
        </tbody>
      </table>

      <!-- 历史快照 -->
      <template v-else-if="resource === 'snapshots'">
        <table class="tbl">
          <thead>
            <tr>
              <th>日期</th><th>在册</th><th>编制</th><th>缺口</th><th>达成率</th>
              <th>入职</th><th>离职</th><th>高风险</th><th>中风险</th><th>出勤率</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in visibleRows" :key="r.day">
              <td class="mono">{{ r.day }}</td>
              <td class="num">{{ r.onDuty }}</td>
              <td class="num dim">
                {{ r.plan }}<i v-if="r.planSrc === 'current'" class="plan-flag" title="这天的编制取的是当前值：当时还没有版本留痕">*</i>
              </td>
              <td><span class="badge" :class="r.gap > 0 ? 'st-warn' : 'st-ok'">{{ r.gap }}</span></td>
              <td class="dim">{{ r.achieve }}%</td>
              <td class="dim">{{ r.hires || '—' }}</td>
              <td class="dim">{{ r.leaves || '—' }}</td>
              <td class="dim">{{ r.riskHigh ?? '—' }}</td>
              <td class="dim">{{ r.riskMid ?? '—' }}</td>
              <td class="dim">{{ r.attendRate == null ? '—' : r.attendRate + '%' }}</td>
            </tr>
          </tbody>
        </table>

        <p class="plan-note" v-if="snap?.planSrc === 'version'">
          <i class="plan-flag ok">✓</i>
          本区间编制全部按「当天生效的编制版本」计算 —— 历史缺口是当时的真缺口，不是拿今天的编制倒推的。
        </p>
        <p class="plan-note" v-else-if="snap?.planSrc === 'mixed'">
          <i class="plan-flag">*</i>
          标 * 的行没有版本记录，只能退化为当前编制（缺口会偏大）；其余行已按生效版本。
        </p>
        <p class="plan-note" v-else>
          <i class="plan-flag">*</i>
          所有行都没有编制版本，全部退化为当前编制；去「组织编制 → 变更史」补录生效日即可修正。
        </p>

        <div class="snap-sub">
          <b>部门环比</b>
          <span class="muted">区间首尾两天的在岗差；负数是净流失</span>
        </div>
        <table class="tbl">
          <thead>
            <tr><th>部门</th><th>区间初在岗</th><th>当前在岗</th><th>净变化</th><th>当前编制</th><th>当前缺口</th></tr>
          </thead>
          <tbody>
            <tr v-for="d in snap?.depts ?? []" :key="d.deptId">
              <td class="role-name">{{ d.deptName }}</td>
              <td class="num dim">{{ d.onDutyFrom }}</td>
              <td class="num">{{ d.onDutyNow }}</td>
              <td><span class="badge" :class="d.delta > 0 ? 'st-ok' : d.delta < 0 ? 'st-alarm' : 'st-idle'">{{ d.delta > 0 ? '+' : '' }}{{ d.delta }}</span></td>
              <td class="num dim">{{ d.planNow }}</td>
              <td class="dim">{{ d.gapNow }}</td>
            </tr>
          </tbody>
        </table>
      </template>

      <!-- 培训项目 -->
      <table v-else class="tbl">
        <thead>
          <tr><th>项目</th><th>类型</th><th>计划</th><th>完成</th><th>完成率</th><th>通过率</th><th>起止</th><th>状态</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in visibleRows" :key="r.id">
            <td class="role-name">{{ r.name }}</td>
            <td class="dim">{{ trainKindLabel[r.kind] ?? r.kind }}</td>
            <td class="num">{{ r.planCnt }}</td>
            <td class="num">{{ r.doneCnt }}</td>
            <td class="dim">{{ r.donePct }}%</td>
            <td class="dim">{{ Math.round(r.passRate * 1000) / 10 }}%</td>
            <td class="mono dim">{{ r.startDay }} ~ {{ r.endDay }}</td>
            <td><span class="badge" :class="trainStatusTone(r.status)">{{ trainStatusLabel[r.status] ?? r.status }}</span></td>
            <td class="ops">
              <button v-if="canUpdate" class="op" @click="openEdit(r)">编辑</button>
              <button v-if="canDelete" class="op danger" @click="confirmDelete(r)">删除</button>
            </td>
          </tr>
        </tbody>
      </table>

      <div v-if="!visibleRows.length && !loading" class="empty">
        {{ resource === 'snapshots' ? '这个区间还没有快照' : '没有数据；换个筛选条件，或点右上角「＋ 新增」' }}
      </div>
    </div>

    <div class="pager">
      <span class="grow" />
      <button class="btn mini ghost" :disabled="page <= 1" @click="page--; load()">上一页</button>
      <span>{{ page }} / {{ totalPages }}</span>
      <button class="btn mini ghost" :disabled="page >= totalPages" @click="page++; load()">下一页</button>
    </div>

    <!-- 表单弹窗 -->
    <div v-if="modal.open" class="dlg-mask" @click.self="modal.open = false">
      <div class="dlg">
        <div class="dlg-h">
          <div>
            <b>{{ modal.mode === 'create' ? '新增' : '编辑' }}{{ TITLE[resource] }}</b>
            <small>{{ modal.mode === 'create' ? '保存后大屏下次轮询即生效' : '改动会写进操作日志' }}</small>
          </div>
          <button class="dlg-close" @click="modal.open = false">×</button>
        </div>
        <div class="dlg-body">
          <div v-if="formError" class="form-err">{{ formError }}</div>
          <div class="form-grid">
            <label
              v-for="f in FIELDS[resource]"
              :key="f.key"
              class="field"
              :class="{ span2: f.span === 2 }"
            >
              <span>{{ f.label }}<em v-if="f.required">*</em><i v-if="f.hint" class="field-note">{{ f.hint }}</i></span>
              <select v-if="f.type === 'select'" v-model="form[f.key]" class="inp wide">
                <option v-for="o in f.options ?? []" :key="o.value" :value="o.value">{{ o.label }}</option>
              </select>
              <!-- 编制不是部门的一个属性，是会变的历史事实：编辑态只能看，要改得提申请 -->
              <div v-else-if="resource === 'departments' && f.key === 'headcountPlan' && modal.mode === 'edit'" class="plan-ro">
                <b>{{ form.headcountPlan }}</b><span>人</span>
                <button class="btn ghost sm" @click="requestPlanFromEdit">申请调整编制</button>
              </div>
              <input
                v-else
                v-model="form[f.key]"
                class="inp wide"
                :type="f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'"
                :disabled="modal.mode === 'edit' && f.disabledOnEdit"
              />
            </label>
          </div>
        </div>
        <div class="dlg-f">
          <span class="dlg-note">员工薪资只存档位不存金额；删除仅用于录错。</span>
          <button class="btn ghost" @click="modal.open = false">取消</button>
          <button class="btn primary" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存' }}</button>
        </div>
      </div>
    </div>

    <!-- 批量导入编制历史 -->
    <div v-if="imp.open" class="dlg-mask" @click.self="imp.open = false">
      <div class="dlg dlg-wide">
        <div class="dlg-h">
          <div>
            <b>批量导入编制历史</b>
            <small>支持 .xlsx / .csv，需含「部门 / 生效日 / 编制」三列；先试算，看清会写什么再落库</small>
          </div>
          <button class="dlg-close" @click="imp.open = false">×</button>
        </div>
        <div class="dlg-body">
          <div v-if="imp.error" class="form-err">{{ imp.error }}</div>
          <div v-if="imp.retryOf" class="imp-retrybar">
            <span>
              正在重试批次 <code>#{{ imp.retryOf }}</code>
              <template v-if="imp.retryFile">（原文件：{{ imp.retryFile }}）</template>：
              导入后会作为「重试」接在这条链上，导入记录里能看出"哪次是修正版"。
            </span>
            <button class="btn ghost imp-revert" @click="imp.retryOf = ''; imp.retryFile = ''">取消重试关联</button>
          </div>
          <div class="imp-bar">
            <label class="btn primary file-btn">
              {{ imp.parsing ? '解析中…' : '选择文件（.xlsx / .csv）' }}
              <input type="file" accept=".xlsx,.csv,.txt" hidden @change="onPickFile" />
            </label>
            <button class="btn ghost" @click="downloadTemplate">下载模板</button>
            <span class="imp-file">{{ imp.fileName || '未选择文件' }}</span>
          </div>
          <p class="imp-hint">
            生效日支持 <code>2026-06-01</code> / <code>2026/6/1</code> / <code>20260601</code>；部门可填名称或 id；
            同部门同生效日重复出现时，以最后一行生效。合并单元格的部门名会自动向下填充。
          </p>

          <template v-if="imp.preview">
            <div class="imp-sum">
              <span class="badge st-ok">新增 {{ imp.preview.summary.insert }}</span>
              <span class="badge st-warn">覆盖 {{ imp.preview.summary.update }}</span>
              <span class="badge st-idle">无变化 {{ imp.preview.summary.same }}</span>
              <span class="badge st-offline" v-if="imp.preview.summary.duplicate">重复 {{ imp.preview.summary.duplicate }}</span>
              <span class="badge st-alarm" v-if="imp.preview.summary.error">错误 {{ imp.preview.summary.error }}</span>
              <span class="muted" v-if="imp.preview.summary.minDay">
                影响 {{ imp.preview.summary.minDay }} ~ {{ imp.preview.summary.maxDay }}，导入后只重算一次这段历史快照
              </span>
            </div>
            <div class="imp-tbl-wrap">
              <table class="tbl imp-tbl">
                <thead>
                  <tr><th>行</th><th>部门</th><th>生效日</th><th>编制（原 → 新）</th><th>备注</th><th>结果</th></tr>
                </thead>
                <tbody>
                  <tr v-for="it in imp.preview.items" :key="it.line" :class="`imp-row-${it.action}`">
                    <td class="mono dim">{{ it.line }}</td>
                    <td>{{ it.deptName || it.dept || '—' }}</td>
                    <td class="mono">{{ it.effectiveDay }}</td>
                    <td class="num">
                      <span class="imp-old" :title="it.oldSrc === 'before' ? '这天原本生效的是更早版本的值' : ''">
                        {{ it.oldPlan ?? '—' }}
                      </span>
                      <span class="imp-arrow">→</span>
                      <b>{{ it.plan ?? '—' }}</b>
                    </td>
                    <td class="dim">{{ it.note || '—' }}</td>
                    <td>
                      <span class="badge" :class="IMP_CLASS[it.action]">{{ IMP_TEXT[it.action] }}</span>
                      <i v-if="it.message" class="imp-msg">{{ it.message }}</i>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
          <div v-else class="imp-empty">还没有文件。点「下载模板」拿到表头，填好另存为 .xlsx 或 CSV 再上传。</div>
        </div>
        <div class="dlg-f">
          <span class="dlg-note">导入会写审计（hr.plan.import），并按最早生效日重算一次历史快照。</span>
          <button class="btn ghost" @click="imp.open = false">取消</button>
          <button
            class="btn primary"
            :disabled="!imp.preview || imp.importing || ((imp.preview.summary.insert + imp.preview.summary.update) === 0 && !imp.retryOf)"
            @click="commitImport"
          >
            <template v-if="imp.importing">导入中…</template>
            <template v-else-if="!imp.preview">导入</template>
            <template v-else-if="imp.retryOf && imp.preview.summary.insert + imp.preview.summary.update === 0">记录重试（无差异）</template>
            <template v-else-if="imp.retryOf">重试导入 {{ imp.preview.summary.insert + imp.preview.summary.update }} 行并重算</template>
            <template v-else>导入 {{ imp.preview.summary.insert + imp.preview.summary.update }} 行并重算</template>
          </button>
        </div>
      </div>
    </div>

    <!-- 导入记录：一次导入是一个批次，可整批退回 -->
    <div v-if="batches.open" class="dlg-mask" @click.self="batches.open = false">
      <div class="dlg dlg-wide">
        <div class="dlg-h">
          <div>
            <b>编制导入记录</b>
            <small>每次导入是一个批次；导错了直接整批退回，不用手工删版本行</small>
          </div>
          <button class="dlg-close" @click="batches.open = false">×</button>
        </div>
        <div class="dlg-body">
          <div v-if="batches.error" class="form-err">{{ batches.error }}</div>
          <div v-if="batches.loading" class="imp-empty">加载中…</div>
          <div v-else-if="!batches.rows.length" class="imp-empty">
            还没有导入记录。用「批量导入编制」导入一次，这里就会出现批次。
          </div>
          <div v-else class="imp-tbl-wrap bat-wrap">
            <section v-for="b in batches.rows" :key="b.id" class="bat">
              <header class="bat-h">
                <div class="bat-t">
                  <span class="badge" :class="statusClass(b)">{{ statusText(b) }}</span>
                  <b class="bat-file">{{ b.fileName }}</b>
                </div>
                <div class="bat-a">
                  <span class="dim nowrap">改 {{ b.insert + b.update }} 行 · {{ b.minDay }} ~ {{ b.maxDay }}</span>
                  <button
                    v-if="b.status !== 'applied' && b.written > 0"
                    class="btn ghost imp-revert"
                    :disabled="batches.busy === b.id"
                    @click="retryBatch(b)"
                  >按此表重试</button>
                  <button
                    v-if="pickedItems(b).length"
                    class="btn ghost imp-revert"
                    :disabled="batches.busy === b.id"
                    @click="openRevert(b, 'selected')"
                  >申请回退选中 {{ pickedItems(b).length }} 行</button>
                  <button
                    v-if="b.status !== 'reverted' && b.written > 0"
                    class="btn ghost imp-revert"
                    :disabled="batches.busy === b.id"
                    @click="openRevert(b, 'all')"
                  >{{ b.status === 'partial' ? `申请回退剩余 ${b.total - b.reverted} 行` : '申请整批回退' }}</button>
                </div>
              </header>

              <div class="bat-meta">
                <span class="mono dim nowrap">{{ (b.createdAt || '').slice(0, 16).replace('T', ' ') }}</span>
                <span class="dim nowrap">{{ b.operator }}</span>
                <span v-if="b.retryOf" class="bat-link">重试自 <code>#{{ b.retryOf }}</code></span>
                <span v-if="b.retriedBy" class="bat-link">已被 <code>#{{ b.retriedBy }}</code> 重试导入</span>
                <span v-if="b.status !== 'applied'" class="dim">
                  已退 {{ b.reverted }} / {{ b.total }} 行<template v-if="b.revertBy"> · {{ b.revertBy }} {{ (b.revertAt || '').slice(0, 16).replace('T', ' ') }}</template>
                </span>
                <span v-if="b.written === 0" class="dim">这一批没有可执行的改动（重试时与库内一致），仅作留痕</span>
                <span v-if="b.skipped.length" class="imp-msg inline" :title="b.skipped.join('\n')">回退跳过 {{ b.skipped.length }} 行（已被后续修改或已退过，悬停看原因）</span>
              </div>

              <table class="tbl imp-tbl bat-items">
                <thead>
                  <tr>
                    <th class="imp-ck">
                      <input
                        type="checkbox"
                        :checked="allPicked(b)"
                        :disabled="b.items.every((it) => it.reverted)"
                        @change="toggleAll(b)"
                        title="全选可退的行"
                      />
                    </th>
                    <th>部门</th><th>生效日</th><th>改动</th><th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="it in b.items" :key="`${it.deptId}@${it.effectiveDay}`" :class="{ 'imp-row-reverted': it.reverted }">
                    <td class="imp-ck">
                      <input type="checkbox" :checked="isPicked(b, it)" :disabled="it.reverted" @change="togglePick(b, it)" />
                    </td>
                    <td>{{ it.deptName || it.deptId }}</td>
                    <td class="mono">{{ it.effectiveDay }}</td>
                    <td class="num">
                      <template v-if="it.action === 'update'">
                        <span class="imp-old">{{ it.oldPlan ?? '—' }}</span>
                        <span class="imp-arrow">→</span>
                        <b>{{ it.newPlan }}</b>
                      </template>
                      <template v-else>
                        <span class="imp-old">新增</span><span class="imp-arrow">→</span><b>{{ it.newPlan }}</b>
                      </template>
                    </td>
                    <td>
                      <span class="badge" :class="it.reverted ? 'st-offline' : 'st-ok'">{{ it.reverted ? '已退回' : '生效中' }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
          </div>
          <p class="imp-hint" style="margin-top: 10px">
            回退只撤回「这次写过、且之后没人再改过」的行；同一部门同一天若已被后续导入或补录覆盖，会跳过并在状态里说明，不会抹掉别人的修改。<br />
            一批里只错几行时，勾上那几行点「回退选中」即可，不用整批退；退完拿修正后的表点「按此表重试」，新批次会挂在原批次下面。
          </p>
        </div>
        <div class="dlg-f">
          <span class="dlg-note">回退会写审计（hr.plan.revert）并重算受影响区间的历史快照。</span>
          <button class="btn ghost" @click="batches.open = false">关闭</button>
        </div>
      </div>
    </div>


    <!-- 员工台账批量导入：试算 → 落库 → 可整批退回 -->
    <div v-if="empImp.open" class="dlg-mask" @click.self="empImp.open = false">
      <div class="dlg dlg-wide">
        <div class="dlg-h">
          <div>
            <b>批量导入员工台账</b>
            <small>支持 .xlsx / .csv，认表头（姓名必填，其余按列名自动识别）；先试算，看清每人「哪一列从什么改成什么」再落库</small>
          </div>
          <button class="dlg-close" @click="empImp.open = false">×</button>
        </div>
        <div class="dlg-body">
          <div v-if="empImp.error" class="form-err">{{ empImp.error }}</div>
          <div v-if="empImp.stale" class="imp-stale">
            <b>这批人有人被改过</b>
            <p>{{ empImp.stale }}</p>
            <div class="imp-stale-act">
              <button class="btn mini primary" :disabled="empImp.importing" @click="() => commitEmpImport(true)">
                以我这份表为准，强制覆盖
              </button>
              <button class="btn mini ghost" @click="refreshEmpPreview">先重新试算（推荐）</button>
            </div>
          </div>
          <div class="imp-bar">
            <label class="btn primary file-btn">
              {{ empImp.parsing ? '解析中…' : '选择文件（.xlsx / .csv）' }}
              <input type="file" accept=".xlsx,.csv,.txt" hidden @change="onPickEmpFile" />
            </label>
            <button class="btn ghost" @click="downloadEmpTemplate">下载模板</button>
            <span class="imp-file">{{ empImp.fileName || '未选择文件' }}</span>
            <span v-if="empImp.headers.length" class="muted">已识别：{{ empImp.headers.length }} 列</span>
          </div>
          <div class="imp-mode">
            <span class="dim">导入模式</span>
            <button
              class="btn mini"
              :class="empImp.mode === 'upsert' ? 'primary' : 'ghost'"
              @click="switchEmpMode('upsert')"
            >允许新增（首次交接）</button>
            <button
              class="btn mini"
              :class="empImp.mode === 'update-only' ? 'primary' : 'ghost'"
              @click="switchEmpMode('update-only')"
            >仅更新（不建人）</button>
            <span class="muted">
              {{ empImp.mode === 'upsert' ? '匹配不到的人会新建；适合第一次把花名册导进来' : '匹配不到直接报错；适合日常维护，防止表里多出几个人' }}
            </span>
          </div>
          <p class="imp-hint">
            <b>有工号按工号认人，没工号按「姓名 + 部门」唯一匹配</b>；<b>空单元格 = 不改</b>（新建时空着用默认值）。
            同一个人出现两次、部门不存在、新增缺部门、工号对不上都会在试算里标红，整批导入会被拒绝，不会导一半。
          <div class="imp-mode imp-fields">
            <span class="dim">本次写入的列</span>
            <button
              v-for="f in EMP_WRITE_FIELDS"
              :key="f.key"
              class="btn mini"
              :class="empImp.writeFields.includes(f.key) ? 'primary' : 'ghost'"
              @click="toggleEmpField(f.key)"
            >{{ f.label }}</button>
            <span class="muted">
              只有勾上的列会被写库：没勾的列即使表里有值也不动（
              {{ empImp.writeFields.length }} / {{ EMP_WRITE_FIELDS.length }}）
            </span>
          </div>

          </p>

          <template v-if="empImp.preview">
            <div class="imp-sum">
              <span class="badge st-ok">新增 {{ empImp.preview.summary.create }}</span>
              <span class="badge st-warn">更新 {{ empImp.preview.summary.update }}</span>
              <span class="badge st-idle">无变化 {{ empImp.preview.summary.noop }}</span>
              <span class="badge st-alarm" v-if="empImp.preview.summary.error">错误 {{ empImp.preview.summary.error }}</span>
              <span class="muted">共 {{ empImp.preview.summary.total }} 行</span>
              <button class="btn mini ghost imp-export" @click="exportEmpDiff">导出差异 CSV</button>
            </div>
            <div class="imp-tbl-wrap">
              <table class="tbl imp-tbl">
                <thead>
                  <tr><th>行</th><th>动作</th><th>工号</th><th>姓名</th><th>部门</th><th>改动（原 → 新）</th><th>问题</th></tr>
                </thead>
                <tbody>
                  <tr v-for="it in empImp.preview.rows" :key="it.line" :class="`imp-row-${it.action}`">
                    <td class="mono dim">{{ it.line }}</td>
                    <td><span class="badge" :class="EMP_CLASS[it.action]">{{ EMP_TEXT[it.action] }}</span></td>
                    <td class="mono nowrap">{{ it.empNo || '（新）' }}</td>
                    <td class="nowrap">{{ it.name || '—' }}</td>
                    <td class="nowrap">{{ it.deptName || '—' }}</td>
                    <td class="emp-diff">
                      <template v-if="it.changes.length">
                        <span v-for="c in it.changes" :key="c.field" class="emp-chg">
                          {{ c.label }} <span class="imp-old">{{ c.before ?? '—' }}</span>
                          <span class="imp-arrow">→</span><b>{{ c.after ?? '—' }}</b>
                        </span>
                      </template>
                      <span v-else class="dim">—</span>
                      <i v-if="it.ignored?.length" class="imp-ign">本次不写：{{ it.ignored.join('、') }}（未勾选）</i>
                    </td>
                    <td><i v-if="it.errors.length" class="imp-msg">{{ it.errors.join('；') }}</i><span v-else class="dim">—</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
          <div v-else class="imp-empty">还没有文件。点「下载模板」拿到表头（带两行示例），填好另存为 .xlsx 或 CSV 再上传。</div>
        </div>
        <div class="dlg-f">
          <span class="dlg-note">导入会写审计（hr.employee.import），并立刻反映到大屏在岗 / 缺口 / 达成率。</span>
          <button class="btn ghost" @click="empImp.open = false">取消</button>
          <button
            class="btn primary"
            :disabled="!empImp.preview || empImp.importing || empImp.preview.summary.error > 0 || (empImp.preview.summary.create + empImp.preview.summary.update) === 0"
            @click="() => commitEmpImport()"
          >
            <template v-if="empImp.importing">导入中…</template>
            <template v-else-if="!empImp.preview">导入</template>
            <template v-else-if="empImp.preview.summary.error > 0">先改完 {{ empImp.preview.summary.error }} 行错误</template>
            <template v-else>导入 {{ empImp.preview.summary.create + empImp.preview.summary.update }} 人</template>
          </button>
        </div>
      </div>
    </div>

    <!-- 员工导入记录：整批退回，跳过被人改过的行 -->
    <div v-if="empBatches.open" class="dlg-mask" @click.self="empBatches.open = false">
      <div class="dlg dlg-wide">
        <div class="dlg-h">
          <div>
            <b>导入记录</b>
            <small>批次 = 真写进库的（可退回）；试算 = 只看过没导的（留痕：谁、什么时候、拿哪个文件、错几行）</small>
          </div>
          <button class="dlg-close" @click="empBatches.open = false">×</button>
        </div>
        <div class="dlg-body">
          <div class="imp-tabs">
            <button class="btn mini" :class="empBatches.tab === 'batch' ? 'primary' : 'ghost'" @click="openEmpBatches">导入批次</button>
            <button class="btn mini" :class="empBatches.tab === 'draft' ? 'primary' : 'ghost'" @click="loadDrafts">试算记录</button>
            <span v-if="empBatches.tab === 'draft'" class="muted">只记结论，不存花名册原文</span>
          </div>
          <div v-if="empBatches.error" class="form-err">{{ empBatches.error }}</div>
          <div v-if="empBatches.loading" class="imp-empty">加载中…</div>
          <template v-else-if="empBatches.tab === 'draft'">
            <div v-if="!empBatches.drafts.length" class="imp-empty">
              还没有试算记录。选文件试算一次，这里就会出现；同一个文件反复重算会合并成一条，只累加次数。
            </div>
            <div v-else class="imp-tbl-wrap">
              <table class="tbl imp-tbl">
                <thead>
                  <tr><th>时间</th><th>类型</th><th>文件</th><th>模式</th><th>写入列</th><th>行数</th><th>结论</th><th>次数</th><th>操作人</th></tr>
                </thead>
                <tbody>
                  <tr v-for="d in empBatches.drafts" :key="d.id">
                    <td class="mono dim nowrap">{{ d.updatedAt }}</td>
                    <td><span class="badge" :class="d.kind === 'employee' ? 'st-ok' : 'st-warn'">{{ d.kind === 'employee' ? '员工' : '编制' }}</span></td>
                    <td>{{ d.fileName || '（未命名）' }}</td>
                    <td class="nowrap">{{ d.kind === 'plan' ? '—' : d.mode === 'update-only' ? '仅更新' : '允许新增' }}</td>
                    <td class="nowrap">{{ d.kind === 'plan' ? '编制数' : (d.fields.length ? d.fields.length + ' 列' : '全部') }}</td>
                    <td class="mono">{{ d.rows }}</td>
                    <td class="nowrap">
                      <span class="badge st-ok">新增 {{ d.summary.create }}</span>
                      <span class="badge st-warn">更新 {{ d.summary.update }}</span>
                      <span v-if="d.summary.error" class="badge st-alarm">错误 {{ d.summary.error }}</span>
                    </td>
                    <td class="mono dim">{{ d.hits }}</td>
                    <td class="nowrap">{{ d.createdBy }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
          <template v-else>
          <div v-if="!empBatches.rows.length" class="imp-empty">
            还没有导入记录。用「批量导入员工」导一次，这里就会出现批次。
          </div>
          <div v-else class="imp-tbl-wrap bat-wrap">
            <section v-for="b in empBatches.rows" :key="b.id" class="bat">
              <header class="bat-h">
                <div class="bat-t">
                  <span class="badge" :class="b.status === 'applied' ? 'st-ok' : b.status === 'partial' ? 'st-warn' : 'st-offline'">
                    {{ b.status === 'applied' ? '已生效' : b.status === 'partial' ? '部分回退' : '已回退' }}
                  </span>
                  <b class="bat-file">{{ b.fileName }}</b>
                </div>
                <div class="bat-a">
                  <span class="dim nowrap">新增 {{ b.created }} · 更新 {{ b.updated }} · 共 {{ b.total }} 行</span>
                  <button
                    v-if="b.rejectable"
                    class="btn ghost imp-revert"
                    :disabled="empBatches.busy === b.id"
                    @click="revertEmpBatch(b)"
                  >{{ empBatches.busy === b.id ? '回退中…' : '整批回退' }}</button>
                </div>
              </header>
              <div class="bat-meta">
                <span class="mono dim nowrap">{{ (b.createdAt || '').slice(0, 16).replace('T', ' ') }}</span>
                <span class="dim nowrap">{{ b.createdBy }}</span>
                <span class="mono dim nowrap">#{{ b.id }}</span>
                <span v-if="b.draft" class="imp-draft-chip">
                  照试算 {{ b.draft.hits }} 次 · 最后一版 {{ b.draft.fields.length }} 列 · 试算 {{ b.draft.error }} 错
                </span>
              </div>
              <table class="tbl imp-tbl bat-items">
                <thead><tr><th>行</th><th>动作</th><th>工号</th><th>姓名</th><th>部门</th><th>状态</th></tr></thead>
                <tbody>
                  <tr v-for="r in b.rows" :key="r.line" :class="{ 'imp-row-reverted': r.status !== 'applied' }">
                    <td class="mono dim">{{ r.line }}</td>
                    <td><span class="badge" :class="EMP_CLASS[r.action] || 'st-idle'">{{ EMP_TEXT[r.action] || r.action }}</span></td>
                    <td class="mono">{{ r.empNo || '—' }}</td>
                    <td>{{ r.name || '—' }}</td>
                    <td>{{ r.deptName || '—' }}</td>
                    <td>
                      <span class="badge" :class="r.status === 'applied' ? 'st-ok' : 'st-offline'">{{ r.status === 'applied' ? '生效中' : '已退回' }}</span>
                      <i v-if="r.note" class="imp-msg">{{ r.note }}</i>
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>
          </div>
          </template>
          <p v-if="empBatches.tab === 'batch'" class="imp-hint" style="margin-top: 10px">
            回退只撤「这次写过、且之后没人再改过」的记录：新增的删掉，更新的还原成导入前的值。当前值与导入后的快照不一致就跳过，避免抹掉别人的修改。
          </p>
        </div>
        <div class="dlg-f">
          <span class="dlg-note">
            {{ empBatches.tab === 'batch' ? '回退会写审计（hr.employee.import.revert）。' : '试算记录只存结论，保留最近 200 条。' }}
          </span>
          <button class="btn ghost" @click="empBatches.open = false">关闭</button>
        </div>
      </div>
    </div>

    <!-- 编制变更史（追加版本，不是改数） -->
    <div v-if="planDlg.open" class="dlg-mask" @click.self="planDlg.open = false">
      <div class="dlg dlg-wide">
        <div class="dlg-h">
          <div>
            <b>{{ planDlg.deptName }} · 编制变更史</b>
            <small>编制按生效日留版本，历史缺口用「那一天生效的编制」算，不是拿今天的数倒推</small>
          </div>
          <button class="dlg-close" @click="planDlg.open = false">×</button>
        </div>
        <div class="dlg-body">
          <div v-if="planDlg.error" class="form-err">{{ planDlg.error }}</div>
          <div class="plan-form">
            <label class="field"><span>生效日</span>
              <input v-model="planDlg.day" class="inp" type="date" :max="planDlg.today" />
            </label>
            <label class="field"><span>编制人数</span>
              <input v-model.number="planDlg.plan" class="inp" type="number" min="0" />
            </label>
            <label class="field"><span>备注</span>
              <input v-model="planDlg.note" class="inp" placeholder="例：Q1 预算批准，扩编 4 人" />
            </label>
            <label class="field plan-why"><span>变更原因<em class="req">*</em><i class="field-note">审批人看的就是这句：为什么要改、依据是什么</i></span>
              <textarea v-model="planDlg.reason" class="inp" rows="2" placeholder="例：Q1 预算批准，运维班组由 26 人扩到 28 人"></textarea>
            </label>
            <div class="plan-act">
              <span class="dlg-note">提交后不直接生效：由另一位有权限的账号在「变更审批」里通过，才会写入版本并重算快照。</span>
              <button class="btn primary" :disabled="planDlg.saving" @click="submitPlan">
                {{ planDlg.saving ? '提交中…' : '提交变更申请' }}
              </button>
            </div>
          </div>
          <table class="tbl plan-tbl">
            <thead><tr><th>生效日</th><th>编制</th><th>备注</th><th>操作人</th></tr></thead>
            <tbody>
              <tr v-for="v in planDlg.rows" :key="v.effectiveDay">
                <td class="dim">{{ v.effectiveDay }}</td>
                <td class="num">{{ v.plan }}</td>
                <td class="dim">{{ v.note || '—' }}</td>
                <td class="dim">{{ v.operator }}</td>
              </tr>
              <tr v-if="!planDlg.rows.length"><td colspan="4" class="dim">还没有版本记录</td></tr>
            </tbody>
          </table>
        </div>
        <div class="dlg-f">
          <span class="dlg-note">变更史按生效日留版本；提交后可在「变更审批」里看进度。</span>
          <button class="btn ghost" @click="planDlg.open = false">关闭</button>
        </div>
      </div>
    </div>

    <!-- 回退申请：回退也要走审批 -->
    <div v-if="rv.open" class="dlg-mask" @click.self="rv.open = false">
      <div class="dlg dlg-wide">
        <div class="dlg-h">
          <div>
            <b>{{ rv.mode === 'selected' ? '申请回退选中行' : '申请整批回退' }}</b>
            <small>回退不直接生效：审批通过后按行还原版本并重算快照</small>
          </div>
          <button class="dlg-close" @click="rv.open = false">×</button>
        </div>
        <div class="dlg-body">
          <div v-if="rv.error" class="form-err">{{ rv.error }}</div>
          <p class="appr-lead">
            批次 <code>{{ rv.batchId }}</code> · {{ rv.fileName }}
            <span class="dim">（{{ rv.rows.length }} 行）</span>
          </p>
          <table class="tbl">
            <thead><tr><th>部门</th><th>生效日</th><th>影响</th></tr></thead>
            <tbody>
              <tr v-for="it in rv.rows" :key="`${it.deptId}@${it.effectiveDay}`">
                <td>{{ it.deptName || it.deptId }}</td>
                <td class="mono">{{ it.effectiveDay }}</td>
                <td class="num">
                  <template v-if="it.action === 'update'">
                    <span class="imp-old">{{ it.newPlan }}</span><span class="imp-arrow">→</span><b>{{ it.oldPlan ?? '—' }}</b>
                  </template>
                  <template v-else>
                    <span class="imp-old">删除本次新增</span><span class="imp-arrow">→</span><b>{{ it.newPlan }}</b>
                  </template>
                </td>
              </tr>
            </tbody>
          </table>
          <label class="field field-wide"><span>回退原因<em class="req">*</em></span>
            <textarea v-model="rv.reason" class="inp" rows="2" placeholder="例：客户提供的表是旧模板，多出的 3 行部门已合并，需退回后重导"></textarea>
          </label>
        </div>
        <div class="dlg-f">
          <span class="dlg-note">提交后可在「变更审批」里看进度；只有通过才动数。</span>
          <button class="btn ghost" @click="rv.open = false">取消</button>
          <button class="btn primary" :disabled="rv.busy" @click="submitRevert">
            {{ rv.busy ? '提交中…' : '提交回退申请' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 审批规则：两级审批的阈值在这里改，改完写 sys_config，不重启服务 -->
    <div v-if="rule.open" class="dlg-mask" @click.self="rule.open = false">
      <div class="dlg">
        <div class="dlg-h">
          <div>
            <b>编制审批规则</b>
            <small>决定哪些单要总经理加签；改完对「之后提交的单」生效，在途单据按提交时的规则走完</small>
          </div>
          <button class="dlg-close" @click="rule.open = false">×</button>
        </div>
        <div class="dlg-body">
          <div v-if="rule.error" class="form-err">{{ rule.error }}</div>
          <div v-if="rule.loading" class="imp-empty">加载中…</div>
          <div v-else class="rule-form">
            <label class="field">
              <span>单部门一次变动达<em class="req">*</em></span>
              <input v-model.number="rule.single" class="inp" type="number" min="1" />
              <i class="field-note">人。同一部门一张单里最大增减达到这个数 → 加签总经理</i>
            </label>
            <label class="field">
              <span>一张单合计变动达<em class="req">*</em></span>
              <input v-model.number="rule.total" class="inp" type="number" min="1" />
              <i class="field-note">人。多部门合计达到这个数 → 加签总经理</i>
            </label>
            <label class="field">
              <span>回退导入达<em class="req">*</em></span>
              <input v-model.number="rule.revert" class="inp" type="number" min="1" />
              <i class="field-note">行。回退属于"往回改数"，门槛单独设，默认与合计一致</i>
            </label>
            <p class="rule-tip">
              当前口径：单部门 ≥{{ rule.single }} 人或合计 ≥{{ rule.total }} 人、回退 ≥{{ rule.revert }} 行，需要
              <b>HR 负责人 + 总经理</b>两级签字；其余的 HR 负责人一级即生效。<br />
              提交人不能自审、同一人不能连审两级，这两条是硬约束，不随配置变化。
              <span v-if="rule.updatedAt">最近修改：{{ rule.updatedAt }}</span>
            </p>
          </div>
        </div>
        <div class="dlg-f">
          <span class="dlg-note">保存写入系统配置（group=hr），并留下 config 审计。</span>
          <button class="btn ghost" @click="rule.open = false">取消</button>
          <button class="btn primary" :disabled="rule.loading || rule.saving" @click="saveRules">
            {{ rule.saving ? '保存中…' : '保存规则' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 审批中心 -->
    <div v-if="appr.open" class="dlg-mask" @click.self="appr.open = false">
      <div class="dlg dlg-wide">
        <div class="dlg-h">
          <div>
            <b>编制变更审批</b>
            <small>两级审批：一级 hr:plan:approve（HR 负责人），单部门 ≥{{ thresholds.single }} 人或合计 ≥{{ thresholds.total }} 人时加签二级 hr:plan:approve:final（总经理）；提交人不能自审，同一人不能连审两级</small>
          </div>
          <button class="dlg-close" @click="appr.open = false">×</button>
        </div>
        <div class="dlg-body">
          <div v-if="appr.error" class="form-err">{{ appr.error }}</div>
          <div class="appr-tabs">
            <button
              v-for="f in ([['pending','待审批'],['approved','已通过'],['rejected','已驳回'],['cancelled','已撤销'],['all','全部']] as const)"
              :key="f[0]"
              class="appr-tab"
              :class="{ on: appr.filter === f[0] }"
              @click="switchFilter(f[0])"
            >
              {{ f[1] }}<span v-if="f[0] === 'pending' && appr.summary.pending" class="appr-tab-n">{{ appr.summary.pending }}</span>
            </button>
          </div>
          <div v-if="appr.loading" class="imp-empty">加载中…</div>
          <div v-else-if="!appr.rows.length" class="imp-empty">这一类没有单据。</div>
          <section v-for="r in appr.rows" :key="r.id" class="appr-card" :class="{ focus: focusReq && r.id === focusReq }">
            <header class="appr-h">
              <div class="appr-t">
                <span class="badge" :class="REQ_BADGE[r.status]">{{ REQ_STATUS[r.status] }}</span>
                <b>{{ reqKind(r) }}</b>
                <code class="appr-id">#{{ r.id }}</code>
              </div>
              <div class="appr-a">
                <button
                  v-if="canAct(r)"
                  class="btn ghost"
                  :disabled="appr.busy === r.id"
                  @click="doReject(r)"
                >{{ appr.rejecting === r.id ? '确认驳回' : '驳回' }}</button>
                <button
                  v-if="canAct(r)"
                  class="btn primary"
                  :disabled="appr.busy === r.id"
                  @click="doApprove(r)"
                >  {{ appr.busy === r.id ? '处理中…' : (r.currentStep && r.currentStep.level < r.steps.length ? '通过 · 转下一级' : '通过并生效') }}
                </button>
                <button
                  v-if="r.status === 'pending' && r.isMine"
                  class="btn ghost"
                  :disabled="appr.busy === r.id"
                  @click="doCancel(r)"
                >撤销</button>
              </div>
            </header>
            <div class="appr-meta">
              <span class="mono dim">{{ (r.submitAt || '').slice(0, 16).replace('T', ' ') }}</span>
              <span class="dim">{{ r.submitBy }} 提交</span>
              <span class="dim">{{ r.items.length }} 行</span>
              <span v-if="r.batchId" class="bat-link">批次 <code>#{{ r.batchId }}</code></span>
              <span v-if="r.reviewBy" class="dim">{{ r.reviewBy }} {{ (r.reviewAt || '').slice(0, 16).replace('T', ' ') }} · {{ REQ_STATUS[r.status] }}</span>
            </div>
            <div class="appr-chain">
              <span
                v-for="st in r.steps"
                :key="st.level"
                class="appr-step"
                :class="[`is-${st.status}`, { cur: r.status === 'pending' && r.currentStep?.level === st.level }]"
              >
                <b>{{ st.level }}级 · {{ st.roleLabel }}</b>
                <span v-if="st.status === 'approved'">{{ st.reviewer }} 已签</span>
                <span v-else-if="st.status === 'rejected'">{{ st.reviewer }} 驳回</span>
                <span v-else-if="r.currentStep?.level === st.level">待签（{{ st.perm }}）</span>
                <span v-else>待签</span>
              </span>
              <span class="appr-chain-note">{{ r.chainNote }}</span>
            </div>
            <p class="appr-reason"><span class="appr-k">原因</span>{{ r.reason }}</p>
            <p v-if="r.reviewNote" class="appr-reason appr-review"><span class="appr-k">审批意见</span>{{ r.reviewNote }}</p>
            <p v-if="r.status === 'pending' && stepHint(r)" class="appr-self">{{ stepHint(r) }}</p>
            <div v-if="appr.conflict.id === r.id" class="appr-conflict">
              <b>并发冲突：这单提交后已被改动</b>
              <p>{{ appr.conflict.message }}</p>
              <div class="appr-cf-a">
                <button class="btn ghost" :disabled="appr.busy === r.id" @click="appr.conflict = { id: '', message: '' }">先不处理</button>
                <button class="btn ghost" :disabled="appr.busy === r.id" @click="doReject(r)">驳回后重提</button>
                <button class="btn primary" :disabled="appr.busy === r.id" @click="doApprove(r, true)">
                  {{ appr.busy === r.id ? '处理中…' : '确认覆盖并生效' }}
                </button>
              </div>
            </div>
            <div v-if="appr.rejecting === r.id" class="appr-reject">
              <input v-model="appr.rejectNote" class="inp" placeholder="驳回原因（必填，至少 4 个字）" />
            </div>
            <div class="appr-items">
              <span v-for="it in r.items" :key="`${it.deptId}@${it.effectiveDay}`" class="appr-chip">{{ fmtReqItem(it) }}</span>
            </div>
          </section>
        </div>
        <div class="dlg-f">
          <span class="dlg-note">通过后写审计（hr.plan.request.approve）；单据与明细都在库里，事后可查谁提的、谁批的、依据什么。</span>
          <button class="btn ghost" @click="appr.open = false">关闭</button>
        </div>
      </div>
    </div>

    <!-- 删除确认 -->
    <div v-if="confirmState.open" class="dlg-mask" @click.self="confirmState.open = false">
      <div class="dlg dlg-confirm">
        <div class="dlg-h">
          <div><b>{{ confirmState.title }}</b></div>
          <button class="dlg-close" @click="confirmState.open = false">×</button>
        </div>
        <div class="dlg-body"><p class="confirm-text">{{ confirmState.message }}</p></div>
        <div class="dlg-f">
          <span class="grow" />
          <button class="btn ghost" @click="confirmState.open = false">取消</button>
          <button class="btn danger" @click="doDelete">确认删除</button>
        </div>
      </div>
    </div>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
/* 员工导入：模式切换与差异导出贴在试算上方，避免用户不知道"这批会不会建人" */
.imp-mode {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  margin: 10px 0 6px; font-size: 12px;
}
.imp-export { margin-left: auto; }
.imp-mode .muted { flex-basis: 100%; line-height: 1.5; }

/* 员工导入：一行里常有多列变化，允许换行，别把表格撑成横向滚动 */
.emp-diff { min-width: 320px; }
.emp-chg {
  display: inline-block; margin: 0 10px 2px 0; padding: 1px 6px;
  border: 1px solid var(--bd, #2a3550); border-radius: 4px;
  font-size: 12px; color: var(--fg-2, #9fb0cc); white-space: nowrap;
}
.emp-chg b { color: var(--fg-0, #e8eefc); }


/* ---- 编制只读块 ---- */
.plan-ro { display: flex; align-items: center; gap: 6px; }
.plan-ro b { font-size: 18px; color: #cfe6ff; }
.plan-ro span { color: #8fb6dd; font-size: 12px; }
.plan-ro .btn { margin-left: auto; }
.btn.sm { padding: 2px 8px; font-size: 12px; }

/* ---- 审批 ---- */
.appr-btn { position: relative; }
.appr-dot {
  display: inline-block; min-width: 16px; height: 16px; padding: 0 4px; margin-left: 4px;
  border-radius: 8px; font-size: 11px; line-height: 16px; text-align: center;
  background: #d9751f; color: #0b1424; font-weight: 700;
}
.req { color: #d9751f; font-style: normal; margin-left: 2px; }
.appr-tabs { display: flex; gap: 6px; margin-bottom: 12px; flex-wrap: wrap; }
.appr-tab {
  padding: 4px 10px; border-radius: 999px; border: 1px solid rgba(120,180,255,.22);
  background: rgba(14,32,56,.6); color: #9fb6d4; font-size: 12px; cursor: pointer;
}
.appr-tab.on { color: #cfe6ff; border-color: rgba(120,180,255,.6); background: rgba(30,70,120,.55); }
.appr-tab-n {
  display: inline-block; min-width: 15px; height: 15px; margin-left: 4px; border-radius: 8px;
  background: #d9751f; color: #0b1424; font-size: 10px; line-height: 15px; text-align: center;
}
.appr-card {
  border: 1px solid rgba(120,180,255,.14); border-radius: 8px; padding: 10px 12px;
  margin-bottom: 10px; background: rgba(10,24,42,.55);
}
/* 从通知深链点进来的那一单：左侧亮一条竖线 + 轻底色，一眼找到自己为什么被叫来 */
.appr-card.focus {
  border-color: rgba(111, 227, 255, .55);
  background: rgba(111, 227, 255, .06);
  box-shadow: inset 3px 0 0 #6fe3ff;
}

/* 审批规则表单：三个数字一行排不下就换行，说明放在输入框下面 */
.rule-form { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 14px; }
.rule-form .field { display: flex; flex-direction: column; gap: 4px; }
.rule-form .field > span { font-size: 12px; color: #b9cfe6; }
.rule-form .field-note { font-size: 11px; color: #7f95ae; line-height: 1.6; font-style: normal; }
.rule-tip {
  grid-column: 1 / -1; margin: 2px 0 0; padding: 9px 11px; border-radius: 6px; font-size: 11.5px;
  line-height: 1.8; color: #9fb6cf; background: rgba(80, 130, 200, .1);
  border: 1px solid rgba(80, 130, 200, .25);
}
.rule-tip b { color: #cfe3fa; }
.rule-tip span { color: #6f8aa6; }

.appr-h { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.appr-t { display: flex; align-items: center; gap: 8px; min-width: 0; }
.appr-a { display: flex; gap: 6px; flex-shrink: 0; }
.appr-id { color: #7fa6cc; font-size: 11px; }
.appr-meta { display: flex; gap: 10px; flex-wrap: wrap; font-size: 11px; margin: 6px 0; }
.appr-reason { font-size: 12px; color: #cfe0f5; margin: 4px 0; }
.appr-k {
  display: inline-block; margin-right: 6px; padding: 0 5px; border-radius: 3px;
  background: rgba(120,180,255,.14); color: #8fb6dd; font-size: 11px;
}
.appr-review .appr-k { background: rgba(217,117,31,.18); color: #e0a76a; }
.appr-chain {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  margin: 6px 0 8px; padding: 8px 10px;
  border: 1px solid rgba(88, 132, 190, .22); border-radius: 6px;
  background: rgba(16, 30, 48, .45);
}
.appr-step {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 3px 8px; border-radius: 4px; font-size: 12px;
  border: 1px solid rgba(120, 150, 190, .28); color: #a8bdd6;
}
.appr-step b { font-weight: 600; }
.appr-step.is-approved { border-color: rgba(60, 190, 140, .45); color: #5fd3a1; }
.appr-step.is-rejected { border-color: rgba(210, 90, 90, .5); color: #e4797b; }
.appr-step.cur { border-color: rgba(240, 190, 80, .7); color: #f2c65a; box-shadow: 0 0 0 1px rgba(240, 190, 80, .18) inset; }
.appr-chain-note { font-size: 12px; color: #7d93ad; }

.appr-self { font-size: 11px; color: #d9a441; margin: 4px 0; }
.appr-conflict {
  margin: 8px 0 4px; padding: 10px 12px; border-radius: 6px;
  background: rgba(255,120,90,.08); border: 1px solid rgba(255,120,90,.28);
}
.appr-conflict b { font-size: 12px; color: #ffb0a0; }
.appr-conflict p { margin: 6px 0 0; font-size: 11px; line-height: 1.6; color: #e8cbc4; }
.appr-cf-a { display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }
.appr-reject { margin: 8px 0 4px; display: flex; align-items: center; gap: 8px; }
.appr-reject .inp { flex: 1; min-width: 0; }
.appr-reject::before { content: '驳回原因'; flex: 0 0 auto; font-size: 11px; color: #e0a76a; }
.appr-items { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.appr-chip {
  padding: 2px 8px; border-radius: 4px; font-size: 11px;
  background: rgba(120,180,255,.1); color: #b9d0e8; border: 1px solid rgba(120,180,255,.12);
}
.appr-lead { font-size: 12px; color: #b9d0e8; margin: 0 0 8px; }
.field-wide { display: block; margin-top: 10px; }
.field-wide textarea { width: 100%; }

.page { display: flex; flex-direction: column; gap: 12px; color: #cfe3fa; }
.head { display: flex; align-items: flex-end; gap: 16px; }
.head-copy { min-width: 0; }
.eyebrow { font-size: 9.5px; letter-spacing: 2px; color: #4f7ba6; margin-bottom: 4px; }
.head-copy b { font-size: 17px; color: #eaf7ff; letter-spacing: 0.4px; }
.head-copy p { margin: 5px 0 0; font-size: 11.5px; color: #8fb0d8; }
.head-actions { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.search { display: flex; align-items: center; height: 32px; width: 280px; padding: 0 4px 0 10px; border: 1px solid rgba(80, 130, 200, 0.38); background: rgba(9, 22, 40, 0.9); }
.search:focus-within { border-color: rgba(57, 214, 246, 0.6); }
.search-ico { color: #4f9bc4; font-size: 15px; margin-right: 6px; }
.search input { flex: 1; min-width: 0; height: 100%; background: transparent; border: 0; outline: 0; color: #cfe3fa; font-size: 12px; }
.search input::placeholder { color: #5f7fa4; }
.clear { width: 20px; height: 20px; border: 0; background: transparent; color: #6f8fb6; cursor: pointer; font-size: 15px; }
.btn { height: 30px; padding: 0 12px; color: #cfe3fa; background: rgba(28, 60, 96, 0.55); border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 2px; font-size: 11.5px; cursor: pointer; white-space: nowrap; }
.btn:hover { border-color: rgba(57, 214, 246, 0.55); color: #eaf7ff; }
.btn.primary { color: #062231; background: linear-gradient(180deg, #4ce1ff, #22b8d8); border-color: #4ce1ff; font-weight: 600; }
.btn.ghost { background: rgba(10, 24, 43, 0.75); }
.btn.danger { color: #ffd7dc; background: rgba(255, 90, 110, 0.18); border-color: rgba(255, 90, 110, 0.58); }
.btn.mini { height: 24px; padding: 0 9px; font-size: 10.5px; }
.btn.on { color: #062231; background: linear-gradient(180deg, #4ce1ff, #22b8d8); border-color: #4ce1ff; }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.err { display: flex; align-items: center; justify-content: space-between; padding: 7px 12px; border: 1px solid rgba(255, 90, 110, 0.5); background: rgba(255, 90, 110, 0.08); color: #ff8f9c; font-size: 12px; }
.err button { border: 0; background: transparent; color: #ff8f9c; cursor: pointer; }
.meta-line { display: flex; align-items: center; gap: 10px; height: 24px; font-size: 11px; color: #7d9dc4; }
.meta-line b { color: #dfefff; font-weight: 600; font-size: 12.5px; }
.meta-line .sep { width: 1px; height: 10px; background: rgba(80, 130, 200, 0.32); }
.meta-line .ok b { color: #2ee5a0; }
.meta-line .warn b { color: #ffb020; }
.meta-line .idle b { color: #39d6f6; }
.meta-line .muted { color: #6f8fb6; }
.grow { flex: 1; }
.filters { display: flex; align-items: center; gap: 8px; font-size: 11px; color: #7d9dc4; }
.inp { height: 30px; padding: 0 10px; color: #cfe3fa; background: rgba(10, 24, 43, 0.9); border: 1px solid rgba(80, 130, 200, 0.35); border-radius: 2px; font-size: 12px; outline: 0; }
.inp:focus { border-color: rgba(57, 214, 246, 0.6); }
.inp:disabled { color: #7d9dc4; background: rgba(16, 36, 60, 0.55); border-color: rgba(80, 130, 200, 0.22); cursor: not-allowed; }
.inp.wide { width: 100%; }
.card { border: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.6); min-height: 420px; }
.tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.tbl th { padding: 10px 12px; text-align: left; font-weight: 500; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border-bottom: 1px solid rgba(80, 130, 200, 0.22); white-space: nowrap; }
.tbl td { padding: 9px 12px; border-bottom: 1px solid rgba(80, 130, 200, 0.12); color: #cfe3fa; vertical-align: middle; }
.tbl tbody tr:hover { background: rgba(57, 214, 246, 0.035); }
.mono { font-family: ui-monospace, Menlo, monospace; color: #9fd8ff; }
.dim { color: #8fb0d8; }
.num { color: #eaf7ff; font-weight: 600; }
.role-name { color: #eaf7ff; font-weight: 500; }
.scope-chip {
  display: inline-flex; align-items: center; height: 28px; padding: 0 10px; border-radius: 4px;
  font-size: 12px; color: #7fe0ff; border: 1px solid rgba(80, 200, 255, 0.35); background: rgba(40, 140, 200, 0.12);
}
.scope-chip.sm { height: 20px; font-size: 11px; padding: 0 8px; }
.masked { letter-spacing: 2px; color: #5f7fa4; }
.ops { display: flex; gap: 2px; }
.op { padding: 3px 7px; border: 0; background: transparent; color: #7fc7e8; font-size: 11px; cursor: pointer; border-radius: 2px; white-space: nowrap; }
.op:hover { color: #d9f6ff; background: rgba(57, 214, 246, 0.1); }
.op.danger:hover { color: #ff8f9c; background: rgba(255, 90, 110, 0.12); }
.op:disabled { color: #536f92; cursor: not-allowed; background: transparent; }
.badge { display: inline-block; padding: 1px 7px; border-radius: 2px; font-size: 10.5px; border: 1px solid transparent; }
.st-ok { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.4); background: rgba(46, 229, 160, 0.08); }
.st-warn { color: #ffb020; border-color: rgba(255, 176, 32, 0.4); background: rgba(255, 176, 32, 0.08); }
.st-alarm { color: #ff5a6e; border-color: rgba(255, 90, 110, 0.45); background: rgba(255, 90, 110, 0.1); }
.st-offline { color: #8fa6be; border-color: rgba(143, 166, 190, 0.4); background: rgba(143, 166, 190, 0.08); }
.st-idle { color: #39d6f6; border-color: rgba(57, 214, 246, 0.4); background: rgba(57, 214, 246, 0.08); }
.empty { padding: 44px 24px; text-align: center; color: #6f8fb6; }
.pager { display: flex; align-items: center; gap: 8px; font-size: 11px; color: #7d9dc4; }
.toast { position: fixed; right: 26px; top: 72px; padding: 9px 16px; background: rgba(46, 229, 160, 0.14); border: 1px solid rgba(46, 229, 160, 0.5); color: #9ff5cd; font-size: 12px; z-index: 300; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); }
.dlg-mask { position: fixed; inset: 0; z-index: 250; display: flex; align-items: center; justify-content: center; background: rgba(3, 8, 16, 0.66); backdrop-filter: blur(3px); }
.dlg { width: 780px; max-height: calc(100vh - 64px); display: flex; flex-direction: column; border: 1px solid rgba(57, 214, 246, 0.38); background: linear-gradient(180deg, #0d2038, #081728 60%, #071120); box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55); }
.dlg-confirm { width: 620px; }
.dlg-wide { width: 900px; }
.dlg-h { display: flex; align-items: flex-start; justify-content: space-between; padding: 14px 18px 12px; border-bottom: 1px solid rgba(80, 130, 200, 0.24); background: linear-gradient(90deg, rgba(57, 214, 246, 0.08), transparent); }
.dlg-h b { display: block; font-size: 14px; color: #eaf7ff; letter-spacing: 0.4px; }
.dlg-h small { display: block; margin-top: 4px; font-size: 10.5px; color: #7d9dc4; }
.dlg-close { width: 24px; height: 24px; border: 0; background: transparent; color: #7d9dc4; font-size: 18px; cursor: pointer; line-height: 1; }
.dlg-close:hover { color: #eaf7ff; }
.dlg-body { padding: 16px 18px; overflow: auto; min-height: 0; }
.form-err { margin-bottom: 12px; padding: 7px 10px; border: 1px solid rgba(255, 90, 110, 0.48); background: rgba(255, 90, 110, 0.09); color: #ff9aa7; font-size: 11.5px; }
.form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 14px; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field > span { font-size: 11px; color: #9dbcdd; display: flex; align-items: baseline; gap: 6px; }
.field em { color: #ff7d8c; font-style: normal; }
.field-note { margin-left: auto; font-style: normal; font-size: 10px; color: #4f9bc4; }
.span2 { grid-column: span 2; }
.dlg-f { display: flex; align-items: center; gap: 8px; padding: 11px 18px; border-top: 1px solid rgba(80, 130, 200, 0.22); background: rgba(8, 18, 32, 0.6); }
.dlg-note { flex: 1; font-size: 10.5px; color: #6f8fb6; }
.confirm-text { margin: 4px 0; font-size: 12px; line-height: 1.9; color: #cfe3fa; white-space: pre-line; }
.loading { color: #4f9bc4; }
.snap-sub {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 14px 16px 6px;
  border-top: 1px solid rgba(120, 160, 220, 0.12);
}
.snap-sub b { font-size: 13px; }
.snap-sub .muted { font-size: 12px; }

/* 编制变更史弹窗 */
.plan-form {
  display: grid;
  grid-template-columns: 150px 120px minmax(260px, 1fr);
  align-items: end;
  gap: 10px 12px;
  margin-bottom: 14px;
  padding: 12px 14px;
  border: 1px solid rgba(80, 130, 200, 0.22);
  background: rgba(11, 30, 50, 0.5);
}
.plan-form .plan-why { grid-column: 1 / -1; }
.plan-form .plan-act {
  grid-column: 1 / -1; display: flex; align-items: center; justify-content: flex-end; gap: 12px;
}
.plan-form .plan-act .dlg-note { margin-right: auto; font-size: 11px; color: #7fa6cc; }
/* 原因整行后按钮自己一行，视觉上要跟上面的字段隔开一点 */
.plan-form textarea.inp { width: 100%; resize: vertical; }
.plan-form .span2 { grid-column: span 2; }
.plan-form .btn { height: 30px; }
.plan-tbl { max-height: 320px; }
.plan-tbl td { font-size: 12px; }
.plan-flag {
  margin-left: 3px;
  font-style: normal;
  font-size: 12px;
  color: #ffb454;
  cursor: help;
}
.plan-flag.ok { color: #35d6a4; }
.plan-ok { color: #35d6a4; font-weight: 600; }
.plan-warn { color: #ffb454; font-weight: 600; }
.plan-note {
  margin: 8px 0 0;
  font-size: 10.5px;
  line-height: 1.8;
  color: #7d9dc4;
}

/* 批量导入 */
.imp-bar { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
.file-btn { position: relative; display: inline-flex; align-items: center; height: 30px; padding: 0 14px; cursor: pointer; }
.imp-file { font-size: 11px; color: #8fb0cf; }
.imp-hint { margin: 0 0 12px; font-size: 10.5px; line-height: 1.9; color: #7d9dc4; }
.imp-hint code { padding: 1px 4px; border-radius: 2px; background: rgba(57, 214, 246, 0.1); color: #7fe3ff; font-size: 10px; }
.imp-sum { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.imp-sum .muted { font-size: 11px; }
.imp-tbl-wrap { max-height: 320px; overflow: auto; border: 1px solid rgba(80, 130, 200, 0.18); }
.imp-tbl { margin: 0; }
.imp-tbl td { font-size: 11.5px; vertical-align: top; }
.imp-msg { display: block; margin-top: 3px; font-style: normal; font-size: 10px; color: #ffb0a8; }
.imp-row-error { background: rgba(255, 90, 110, 0.06); }
.imp-row-duplicate td { opacity: 0.55; }
.imp-old { color: #7d9dc4; }
.imp-arrow { margin: 0 5px; color: #4f6b8c; }
.imp-revert { height: 24px; padding: 0 10px; font-size: 11px; }

/* 批次上标"照哪次试算导的"：一眼看出这批数据是不是有人看过 */
.imp-draft-chip {
  padding: 1px 6px; border-radius: 3px; font-size: 10px;
  border: 1px solid rgba(57, 214, 246, .35); color: #7fe3ff; background: rgba(57, 214, 246, .08);
}

/* 批次 / 试算两个 tab：同一个弹窗里的两种"记录"，别混成一列 */
.imp-tabs { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }

/* 白名单未勾的列：小字提示，不抢"改动"的视线 */
.imp-ign { display: block; margin-top: 4px; font-style: normal; font-size: 11px; color: var(--fg-3); }

/* 覆盖冲突：黄底红字，两个出路（重新试算 / 强制覆盖）摊开给用户选 */
.imp-stale {
  margin: 10px 0 0; padding: 10px 12px; border-radius: 8px;
  border: 1px solid rgba(240, 160, 40, .45); background: rgba(240, 160, 40, .08);
}
.imp-stale b { color: var(--warn, #f0a028); }
.imp-stale p { margin: 6px 0 8px; font-size: 12px; line-height: 1.6; }
.imp-stale-act { display: flex; gap: 8px; }

/* 重试横幅：导入弹窗顶上，明确"这次是修正版" */
.imp-retrybar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  margin-bottom: 12px; padding: 9px 12px; border-radius: 3px;
  border: 1px solid rgba(57, 214, 246, 0.32); background: rgba(57, 214, 246, 0.08);
  font-size: 11px; line-height: 1.7; color: #a9c8e6;
}
.imp-retrybar code { padding: 1px 4px; border-radius: 2px; background: rgba(57, 214, 246, 0.14); color: #7fe3ff; }

/* 批次卡片：一个批次 = 一件事，行级可退，所以不能再压在六列表格里 */
.bat-wrap { max-height: 520px; padding: 10px; display: flex; flex-direction: column; gap: 12px; }
.bat { border: 1px solid rgba(80, 130, 200, 0.22); border-radius: 3px; background: rgba(10, 24, 44, 0.45); }
.bat-h {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  flex-wrap: wrap; row-gap: 6px;
  padding: 8px 10px; border-bottom: 1px solid rgba(80, 130, 200, 0.14);
  background: rgba(30, 60, 100, 0.18);
}
.bat-t { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 auto; }
/* 徽标在卡片头里被 flex 压缩会竖着断字（"已生效"断成"已生/效"），必须禁换行 */
.bat .badge { white-space: nowrap; flex-shrink: 0; }
.bat-h .btn { flex-shrink: 0; }
.bat-file { font-size: 12px; color: #d7e7f8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 300px; }
.bat-a { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
.bat-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 6px 10px 2px; font-size: 10.5px; }
.bat-link { color: #7fe3ff; }
.bat-link code { padding: 1px 4px; border-radius: 2px; background: rgba(57, 214, 246, 0.12); }
.bat-items { border: 0; }
.bat-items th, .bat-items td { padding: 5px 8px; }
.bat-items thead th { position: sticky; top: 0; background: #0d1b2e; z-index: 1; }
.imp-ck { width: 30px; text-align: center; }
.imp-ck input { width: 13px; height: 13px; accent-color: #39d6f6; cursor: pointer; }
.imp-row-reverted td { opacity: 0.72; }
/* 退回的行在"改动"列打删除线：数字还在（历史要留痕），但一眼看出已经不是现行值 */
.imp-row-reverted td:nth-child(4) b { text-decoration: line-through; text-decoration-color: rgba(255, 141, 132, 0.8); }
.imp-row-reverted td:first-child { opacity: 1; }
.imp-msg.inline { display: inline; margin-top: 0; }
.imp-revert.danger { border-color: rgba(255, 90, 110, 0.55); color: #ff8d84; }
.nowrap { white-space: nowrap; }
.imp-tbl .badge { white-space: nowrap; }
.imp-empty {
  padding: 26px 14px;
  border: 1px dashed rgba(80, 130, 200, 0.28);
  text-align: center;
  font-size: 11.5px;
  color: #7d9dc4;
}
</style>
