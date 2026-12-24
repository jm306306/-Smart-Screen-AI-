<script setup lang="ts">
/**
 * 项目管理：一个项目 = 一个前台（多页面）+ 一个项目后台。
 * 后台在这里维护页面清单与每页模块的数据来源；数据源修改后前台刷新即生效。
 */
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  applyFieldBindings,
  buildPreviewUrl,
  createProject,
  createRecord,
  deleteRecord,
  getDataSourceStatus,
  addProjectPage,
  getProject,
  removeProjectPage,
  listCollections,
  listProjectTemplates,
  listProjects,
  previewDataset,
  publishProject,
  testModuleBinding,
  updateModuleBinding,
  updateRecord,
  type BusinessCollection,
  type DataSourceStatus,
  type ProjectTemplate,
  type ProjectSummary,
  type StudioBinding,
  type StudioModule,
  type StudioPage,
  type StudioProject,
} from './studio-api';
import { deviceApi, type DeviceRow, type PointRow } from './device-api';

const route = useRoute();
const router = useRouter();

const projects = ref<ProjectSummary[]>([]);
const project = ref<StudioProject | null>(null);
const templates = ref<ProjectTemplate[]>([]);
const selectedId = ref('');
const selectedPageId = ref('');
const tab = ref<'pages' | 'data' | 'records'>('pages');
const collections = ref<BusinessCollection[]>([]);
const recordsLoading = ref(false);
const recordEditor = reactive({
  open: false,
  recordId: '',
  collection: null as BusinessCollection | null,
  form: {} as Record<string, unknown>,
});
const recordSaving = ref(false);
const loading = ref(false);
const error = ref('');
const notice = ref('');
let noticeTimer: number | undefined;

const createOpen = ref(false);
const createForm = reactive({ name: '智慧林牧业', template: 'forest', pageCount: 5 });
const creating = ref(false);

const fieldOpen = ref(false);
const fieldBusy = ref(false);
const fieldStatus = ref<DataSourceStatus | null>(null);
const fieldForm = reactive({
  type: 'rest' as 'rest' | 'mqtt',
  baseUrl: 'http://127.0.0.1:4010/field',
  topicPrefix: 'field',
  token: '',
});
const testingId = ref('');

const editor = reactive({
  open: false,
  moduleId: '',
  title: '',
  type: 'rest' as 'rest' | 'mqtt',
  url: '',
  method: 'GET',
  pollSec: 15,
  topic: '',
  qos: 0,
  // 回填用 auto：模块没配过策略时，UI 必须如实显示"跟随模板"，
  // 否则点开抽屉随手保存一次，就会把内联样例数据顶掉
  dataPolicy: 'auto' as 'auto' | 'source-first' | 'inline-first',
  dataPath: '',
  // 展示形态：不改数据、只改这一格怎么画。空串=跟随模板/组件默认
  chartType: '',
  showLegend: '' as '' | 'show' | 'hide',
  axisMin: '',
  axisMax: '',
  // 设备点位：保存时落成 type=rest + 平台点位度量接口，render-engine 不用认新类型
  mode: 'rest' as 'rest' | 'mqtt' | 'device',
  pointIds: [] as string[],
  pointLabels: {} as Record<string, string>,
  // 取值形态：最近值（指标卡/台账）或时序（趋势图）
  shape: 'value' as 'value' | 'series',
  seriesWindow: '24h',
});
const saving = ref(false);

/** 从绑定地址反解点位 id：一个模块可能绑一个点，也可能绑一组的指标卡 */
function parsePointIds(url: string): string[] {
  const one = /^\/api\/v1\/points\/([^/?]+)\/metric$/.exec(url);
  if (one) return [decodeURIComponent(one[1])];
  const ser = /^\/api\/v1\/points\/([^/?]+)\/series(\?|$)/.exec(url);
  if (ser) return [decodeURIComponent(ser[1])];
  const many = /^\/api\/v1\/points\/metric\?ids=([^&]+)/.exec(url);
  if (many) return many[1].split(',').map((x) => decodeURIComponent(x)).filter(Boolean);
  return [];
}

/** 点位数 → 绑定地址：1 个走单点契约，多个走批量契约（items 直接喂指标卡组） */
function pointUrl(ids: string[], shape: 'value' | 'series' = 'value', win = '24h'): string {
  if (!ids.length) return '';
  if (shape === 'series') {
    // 趋势图要的是时序，桶宽跟着窗口走：1 小时看分钟、7 天看小时、默认 5 分钟
    const bucket = win === '1h' ? '1m' : win === '7d' ? '1h' : '5m';
    return `/api/v1/points/${encodeURIComponent(ids[0])}/series?window=${win}&bucket=${bucket}`;
  }
  return ids.length === 1
    ? `/api/v1/points/${encodeURIComponent(ids[0])}/metric`
    : `/api/v1/points/metric?ids=${ids.map((x) => encodeURIComponent(x)).join(',')}`;
}

/** 选点器：左设备、右该设备点位，多选后一次绑定 */
const picker = reactive({
  open: false,
  keyword: '',
  loading: false,
  devices: [] as DeviceRow[],
  activeId: '',
  points: [] as PointRow[],
  pointLoading: false,
  selected: {} as Record<string, string>,
});
const pickerDevices = computed(() => {
  const kw = picker.keyword.trim().toLowerCase();
  if (!kw) return picker.devices;
  return picker.devices.filter((d) =>
    `${d.name} ${d.code ?? ''} ${d.gateway_id ?? ''} ${d.site_name ?? ''}`.toLowerCase().includes(kw),
  );
});
const pickerSelectedIds = computed(() => Object.keys(picker.selected));

/** 取值策略三态：含义写进前台组件的 dataPolicy 属性 */
const policyOptions: Array<{ value: 'source-first' | 'inline-first' | 'auto'; label: string }> = [
  { value: 'source-first', label: '接口优先' },
  { value: 'inline-first', label: '锁定内联' },
  { value: 'auto', label: '跟随模板' },
];

/** 展示形态可选项：与后端 normalizeDisplayOptions 的白名单保持一致 */
const chartTypeOptions: Array<{ value: string; label: string }> = [
  // 空值 = 恢复模板默认（服务端按 optionsBase 还原，不是简单删字段）
  { value: '', label: '跟随模板（按模板默认图形）' },
  { value: 'line', label: '折线' },
  { value: 'bar', label: '柱状' },
  { value: 'area', label: '面积' },
  { value: 'stack', label: '堆叠柱' },
  { value: 'hbar', label: '横向条形' },
  { value: 'dual', label: '双轴（线+柱）' },
  { value: 'pie', label: '饼图' },
  { value: 'ring', label: '环形' },
  { value: 'gauge', label: '仪表盘' },
  { value: 'radar', label: '雷达' },
];
const policyDesc = computed(() => {
  if (editor.dataPolicy === 'source-first')
    return '接口有数据就用接口，接口为空/失败才回退模板样例值。适合已联调通的真实数据源。';
  if (editor.dataPolicy === 'inline-first')
    return '画面固定用模板里的样例数据，接口只做兜底。适合对外演示、防止接口抖动把页面变空。';
  return '沿用模板默认（内联优先）。只有接口、没有内联数据的模块表现不受影响。';
});

const previewOpen = ref(false);
const previewTitle = ref('');
const previewText = ref('');
const previewLoading = ref(false);

const activePage = computed<StudioPage | undefined>(
  () => project.value?.pages.find((p) => p.pageId === selectedPageId.value) ?? project.value?.pages[0],
);
const modules = computed<StudioModule[]>(() => activePage.value?.modules ?? []);
const activeCollection = computed<BusinessCollection | undefined>(
  () => collections.value.find((c) => c.pageId === selectedPageId.value) ?? collections.value[0],
);
const currentTemplate = computed(() => templates.value.find((t) => t.key === createForm.template));
/** 行业页面池上限：后端 templates() 返回 pagePool，缺省按 5 页 */
const createPool = computed(() => currentTemplate.value?.pagePool ?? 5);
/** 可选页数：2~pool，固定给 4/5/6/7/8 中不超上限的档位 */
const pageCountOptions = computed(() => {
  const pool = createPool.value;
  const base = [4, 5, 6, 7, 8].filter((n) => n <= pool);
  return base.length ? base : [pool];
});

function toast(msg: string) {
  notice.value = msg;
  if (noticeTimer) window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (notice.value = ''), 3200);
}

/* ---------------- 页面增删：页数由业务定，不跟模板死绑 ---------------- */
const pageAddOpen = ref(false);
const pageBusy = ref(false);
const pageForm = reactive({ title: '', copyFromPageId: '' });

function openPageAdd() {
  pageForm.title = '';
  pageForm.copyFromPageId = project.value?.pages[0]?.pageId ?? '';
  pageAddOpen.value = true;
}

async function submitPageAdd() {
  if (!project.value || pageBusy.value) return;
  const title = pageForm.title.trim();
  if (!title) {
    toast('请填写新页面标题');
    return;
  }
  pageBusy.value = true;
  try {
    const next = await addProjectPage(project.value.id, { title, copyFromPageId: pageForm.copyFromPageId || undefined });
    pageAddOpen.value = false;
    setProject(next);
    selectedPageId.value = next.pages[next.pages.length - 1]?.pageId ?? selectedPageId.value;
    toast(`已新增页面「${title}」，现在共 ${next.pages.length} 页，菜单已同步到所有页面`);
  } catch (e: unknown) {
    toast(e instanceof Error ? e.message : '新增页面失败');
  } finally {
    pageBusy.value = false;
  }
}

async function onRemovePage(p: StudioPage) {
  if (!project.value || pageBusy.value) return;
  const ok = window.confirm(`删除页面「${p.title}」？该页的模块与数据源会一起移除，菜单会同步更新。`);
  if (!ok) return;
  pageBusy.value = true;
  try {
    const next = await removeProjectPage(project.value.id, p.pageId);
    setProject(next);
    toast(`已删除页面「${p.title}」，现在共 ${next.pages.length} 页`);
  } catch (e: unknown) {
    toast(e instanceof Error ? e.message : '删除页面失败');
  } finally {
    pageBusy.value = false;
  }
}

function setProject(p: StudioProject) {
  project.value = p;
  selectedId.value = p.id;
  collections.value = [];
  const fromQuery = String(route.query.pageId ?? '');
  selectedPageId.value = p.pages.some((x) => x.pageId === fromQuery) ? fromQuery : (p.pages[0]?.pageId ?? '');
}

async function loadProjects(preferId?: string) {
  const items = await listProjects();
  projects.value = items;
  const wanted = preferId || selectedId.value;
  // 链接里的项目可能已被删除（工作台早期只写页面不建项目）：先兜底到清单第一项，别卡在「项目不存在」
  const target =
    (wanted && items.some((x) => x.id === wanted) ? wanted : '') || items[0]?.id || '';
  if (!target) {
    project.value = null;
    return;
  }
  await loadProject(target);
  if (wanted && target !== wanted) {
    router.replace({ path: '/admin/project', query: { projectId: target } });
    toast(`链接中的项目 ${wanted} 不存在，已切到「${project.value?.name ?? target}」`);
  }
}

async function loadProject(id: string) {
  loading.value = true;
  error.value = '';
  try {
    setProject(await getProject(id));
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '项目加载失败';
  } finally {
    loading.value = false;
  }
}

function onSwitchProject(e: Event) {
  const id = (e.target as HTMLSelectElement).value;
  if (id && id !== project.value?.id) loadProject(id);
}

async function refreshAll() {
  try {
    await loadProjects(project.value?.id);
    toast('项目清单已刷新');
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '刷新失败';
  }
}

function openFront(pageId?: string) {
  if (!project.value) return;
  window.open(buildPreviewUrl(project.value, pageId || activePage.value?.pageId), '_blank', 'noopener');
}

function openHelp(pageId?: string) {
  if (!project.value) return;
  const q = new URLSearchParams({ projectId: project.value.id, tenantId: project.value.tenantId });
  if (pageId) q.set('pageId', pageId);
  router.push({ path: '/help', query: Object.fromEntries(q.entries()) });
}

async function loadCollections() {
  if (!project.value) return;
  recordsLoading.value = true;
  try {
    collections.value = await listCollections(project.value.id, project.value.tenantId);
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '业务数据加载失败';
  } finally {
    recordsLoading.value = false;
  }
}

async function openRecords(pageId?: string) {
  if (pageId) selectedPageId.value = pageId;
  tab.value = 'records';
  if (!collections.value.length) await loadCollections();
}

function openRecordEditor(collection: BusinessCollection, row?: Record<string, unknown>) {
  const form: Record<string, unknown> = {};
  for (const c of collection.columns) form[c.prop] = row?.[c.prop] ?? '';
  recordEditor.collection = collection;
  recordEditor.recordId = row ? String(row.__id ?? '') : '';
  recordEditor.form = form;
  recordEditor.open = true;
}

async function saveRecord() {
  if (!project.value || !recordEditor.collection) return;
  const c = recordEditor.collection;
  recordSaving.value = true;
  error.value = '';
  try {
    if (recordEditor.recordId) {
      await updateRecord(project.value.id, c.pageId, c.moduleId, recordEditor.recordId, recordEditor.form);
    } else {
      await createRecord(project.value.id, c.pageId, c.moduleId, recordEditor.form);
    }
    recordEditor.open = false;
    await loadCollections();
    toast('业务记录已保存，前台刷新后同步更新');
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '保存失败';
  } finally {
    recordSaving.value = false;
  }
}

async function removeRecord(collection: BusinessCollection, row: Record<string, unknown>) {
  if (!project.value) return;
  const id = String(row.__id ?? '');
  if (!id) {
    error.value = '该演示记录没有持久化 ID，请重新加载项目后台';
    return;
  }
  if (!window.confirm('确认删除这条记录？前台列表会同步移除。')) return;
  try {
    await deleteRecord(project.value.id, collection.pageId, collection.moduleId, id);
    await loadCollections();
    toast('记录已删除');
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '删除失败';
  }
}

function editActive(row: Record<string, unknown>) {
  if (activeCollection.value) openRecordEditor(activeCollection.value, row);
}
function removeActive(row: Record<string, unknown>) {
  if (activeCollection.value) removeRecord(activeCollection.value, row);
}

function openCreate() {
  // 默认值取模板清单第一项，避免固定成林牧业（模板源已与工作台统一）
  const first = templates.value[0];
  createForm.template = first?.key ?? 'forest';
  createForm.name = first?.name ?? '智慧林牧业';
  createForm.pageCount = first?.pages ?? 5;
  createOpen.value = true;
}

/** 切换模板时把项目名同步成模板推荐名，减少手工输入 */
function onCreateTemplateChange(e: Event) {
  const key = (e.target as HTMLSelectElement).value;
  createForm.template = key;
  const t = templates.value.find((x) => x.key === key);
  if (t && (!createForm.name.trim() || templates.value.some((x) => x.name === createForm.name))) {
    createForm.name = t.name;
  }
  // 换模板时页数跟着新模板的默认值走，避免带着上个行业的页数越界
  createForm.pageCount = t?.pages ?? 5;
}

async function submitCreate() {
  if (!createForm.name.trim()) {
    error.value = '请填写项目名称';
    return;
  }
  creating.value = true;
  error.value = '';
  try {
    const p = await createProject({
      name: createForm.name.trim(),
      template: createForm.template,
      pageCount: createForm.pageCount,
    });
    createOpen.value = false;
    await loadProjects(p.id);
    prefetchProjectDetail(p.id);
    router.replace({ path: '/admin/project', query: { projectId: p.id, pageId: p.pages[0]?.pageId } });
    toast(`已生成「${p.name}」：${p.pageCount} 个页面 / ${p.dataSourceCount} 个数据源`);
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '创建失败';
  } finally {
    creating.value = false;
  }
}

function prefetchProjectDetail(id: string) {
  getProject(id).then((p) => {
    if (project.value?.id === p.id) project.value = p;
  }).catch(() => { /* ignore */ });
}

function onPublish() {
  if (!project.value) return;
  publishProject(project.value.id)
    .then((p) => {
      project.value = p;
      const item = projects.value.find((x) => x.id === p.id);
      if (item) item.status = 'published';
      toast('项目已发布');
    })
    .catch((e: unknown) => (error.value = e instanceof Error ? e.message : '发布失败'));
}

async function openField() {
  if (!project.value) return;
  fieldOpen.value = true;
  fieldStatus.value = null;
  await refreshFieldStatus();
}

async function refreshFieldStatus() {
  if (!project.value) return;
  try {
    fieldStatus.value = await getDataSourceStatus(project.value.id);
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '现场接入状态读取失败';
  }
}

async function submitFieldBindings() {
  if (!project.value) return;
  if (fieldForm.type === 'rest' && !/^https?:\/\//i.test(fieldForm.baseUrl.trim())) {
    error.value = '请填写现场网关的 http(s) 地址';
    return;
  }
  if (fieldForm.type === 'mqtt' && !fieldForm.topicPrefix.trim()) {
    error.value = '请填写 MQTT Topic 前缀';
    return;
  }
  fieldBusy.value = true;
  error.value = '';
  try {
    const r = await applyFieldBindings(project.value.id, {
      type: fieldForm.type,
      baseUrl: fieldForm.type === 'rest' ? fieldForm.baseUrl.trim() : undefined,
      topicPrefix: fieldForm.type === 'mqtt' ? fieldForm.topicPrefix.trim() : undefined,
      token: fieldForm.token.trim() || undefined,
    });
    project.value = await getProject(project.value.id);
    await refreshFieldStatus();
    toast(`已把 ${r.count} 个页面数据源接到${r.type === 'rest' ? '现场 REST 网关' : ' MQTT 接入层'}`);
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '现场接入失败';
  } finally {
    fieldBusy.value = false;
  }
}

async function testSource(item: { pageId: string; moduleId: string }) {
  if (!project.value) return;
  testingId.value = item.moduleId;
  try {
    const r = await testModuleBinding(project.value.id, item.pageId, item.moduleId);
    if (r.ok) toast(`连通正常，${r.latency} ms`);
    else toast(`未取到数据：${r.error || '接口返回为空'}`);
    await refreshFieldStatus();
    project.value = await getProject(project.value.id);
  } catch (e: unknown) {
    toast(e instanceof Error ? e.message : '联调失败');
  } finally {
    testingId.value = '';
  }
}

function sourceText(m: StudioModule): string {
  const b = m.binding;
  if (b.type === 'rest') return `${b.method ?? 'GET'} ${b.fieldUrl ?? b.url ?? ''}`;
  return `MQTT ${b.topic ?? ''}`;
}

function pollText(m: StudioModule): string {
  const b = m.binding;
  if (b.type !== 'rest') return `QoS ${b.qos ?? 0}`;
  return b.poll ? `${Math.round(b.poll / 1000)} 秒` : '仅加载';
}

function typeText(m: StudioModule): string {
  return m.binding.type === 'rest' ? 'REST' : 'MQTT';
}

function editModule(m: StudioModule) {
  const b = m.binding;
  editor.open = true;
  editor.moduleId = m.moduleId;
  editor.title = `${activePage.value?.title ?? ''} / ${m.title}`;
  editor.type = b.type;
  editor.url = b.fieldUrl ?? b.url ?? '';
  editor.method = b.method ?? 'GET';
  editor.pollSec = b.poll ? Math.round(b.poll / 1000) : 15;
  editor.topic = b.topic ?? '';
  editor.qos = b.qos ?? 0;
  const bindingUrl = b.fieldUrl ?? b.url ?? '';
  const ids = parsePointIds(bindingUrl);
  editor.mode = ids.length ? 'device' : b.type;
  editor.shape = /\/series(\?|$)/.test(bindingUrl) ? 'series' : 'value';
  editor.seriesWindow = /window=(1h|7d)/.exec(bindingUrl)?.[1] ?? '24h';
  editor.pointIds = ids;
  editor.pointLabels = {};
  if (ids.length) {
    // 回显点位名：绑定地址里只有 id，名字要问度量接口，否则抽屉里只剩一串 pt-xxx
    deviceApi
      .metrics(ids)
      .then((r) => {
        const map: Record<string, string> = {};
        r.items.forEach((it) => {
          map[it.pointId] = `${it.assetName ?? '未登记设备'} / ${it.label}`;
        });
        editor.pointLabels = map;
      })
      .catch(() => {
        editor.pointLabels = Object.fromEntries(ids.map((x) => [x, x]));
      });
  }
  const o = m.options ?? {};
  const p = String(o.dataPolicy ?? 'auto');
  editor.dataPolicy = p === 'source-first' || p === 'inline-first' ? p : 'auto';
  editor.dataPath = String(o.dataPath ?? '');
  editor.chartType = typeof o.chartType === 'string' ? o.chartType : '';
  editor.showLegend = o.showLegend === true ? 'show' : o.showLegend === false ? 'hide' : '';
  editor.axisMin = typeof o.axisMin === 'number' ? String(o.axisMin) : '';
  editor.axisMax = typeof o.axisMax === 'number' ? String(o.axisMax) : '';
}

async function openPicker() {
  editor.mode = 'device';
  picker.open = true;
  picker.selected = Object.fromEntries(editor.pointIds.map((id) => [id, editor.pointLabels[id] || id]));
  if (!picker.devices.length) {
    picker.loading = true;
    try {
      picker.devices = (await deviceApi.listAssets({ limit: 200 })).items;
    } catch {
      picker.devices = [];
    } finally {
      picker.loading = false;
    }
  }
  if (!picker.activeId) {
    const first = picker.devices.find((d) => d.point_count > 0) ?? picker.devices[0];
    if (first) await pickDevice(first.id);
  }
}

async function pickDevice(assetId: string) {
  picker.activeId = assetId;
  picker.pointLoading = true;
  try {
    picker.points = (await deviceApi.listPoints({ assetId, limit: 200 })).items;
  } catch {
    picker.points = [];
  } finally {
    picker.pointLoading = false;
  }
}

function togglePoint(p: PointRow) {
  if (picker.selected[p.id]) delete picker.selected[p.id];
  else picker.selected[p.id] = `${p.asset_name || '未登记设备'} / ${p.name}${p.unit ? `（${p.unit}）` : ''}`;
}

function confirmPicker() {
  editor.pointIds = Object.keys(picker.selected);
  editor.pointLabels = { ...picker.selected };
  picker.open = false;
}

function removePoint(id: string) {
  editor.pointIds = editor.pointIds.filter((x) => x !== id);
  const m = { ...editor.pointLabels };
  delete m[id];
  editor.pointLabels = m;
}

function closeEditor() {
  editor.open = false;
  editor.shape = 'value';
  editor.seriesWindow = '24h';
  saving.value = false;
}

async function saveBinding() {
  if (!project.value || !activePage.value) return;
  if (editor.mode === 'rest' && !editor.url.trim()) {
    error.value = 'REST 数据源需要填写接口地址';
    return;
  }
  if (editor.mode === 'device' && !editor.pointIds.length) {
    error.value = '请先从设备台账里选点';
    return;
  }
  if (editor.mode === 'device' && editor.shape === 'series' && editor.pointIds.length > 1) {
    error.value = '趋势序列只能绑 1 个点位，多曲线请用多个模块或选「最近值」';
    return;
  }
  if (editor.mode === 'mqtt' && !editor.topic.trim()) {
    error.value = 'MQTT 数据源需要填写 Topic';
    return;
  }
  // 前台只认 binding.url（render-engine 不会读 fieldUrl）。
  // 所以相对路径（/api/xxx）必须原样写进 url；只有跨域绝对地址才落 fieldUrl + 走内部 dataset 代理，
  // 否则用户在后台填一条 /api/... 接口，保存后会被替换成空数据集，等于把绑定悄悄改坏。
  const rawUrl = editor.url.trim();
  const isAbsolute = /^https?:\/\//i.test(rawUrl);
  const binding: StudioBinding =
    editor.mode === 'device'
      ? {
          type: 'rest',
          url: pointUrl(editor.pointIds, editor.shape, editor.seriesWindow),
          method: 'GET',
          poll: editor.pollSec > 0 ? Math.round(editor.pollSec * 1000) : undefined,
        }
      : editor.mode === 'rest'
      ? {
          type: 'rest',
          url: isAbsolute
            ? `/api/studio/projects/${encodeURIComponent(project.value.id)}/data/${encodeURIComponent(activePage.value.pageId)}/${encodeURIComponent(
                modules.value.find((m) => m.moduleId === editor.moduleId)?.dataset ?? 'kpi',
              )}`
            : rawUrl,
          fieldUrl: isAbsolute ? rawUrl : undefined,
          method: editor.method,
          poll: editor.pollSec > 0 ? Math.round(editor.pollSec * 1000) : undefined,
        }
      : { type: 'mqtt', topic: editor.topic.trim(), qos: Number(editor.qos) };

  // 展示形态：空值传 null，服务端据此删除该项覆盖，回到模板默认
  const num = (v: string): number | null => {
    const t = v.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  };
  const displayOptions = {
    chartType: editor.chartType || null,
    showLegend: editor.showLegend === '' ? null : editor.showLegend === 'show',
    axisMin: num(editor.axisMin),
    axisMax: num(editor.axisMax),
  };

  saving.value = true;
  error.value = '';
  try {
    const p = await updateModuleBinding(project.value.id, activePage.value.pageId, editor.moduleId, binding, {
      // 设备点位绑定必须接口优先：选点却仍走内联样例，等于绑了个寂寞
      dataPolicy: editor.mode === 'device' ? 'source-first' : editor.dataPolicy,
      dataPath: editor.mode === 'device' ? '' : editor.dataPath.trim(),
      options: displayOptions,
    });
    project.value = p;
    selectedPageId.value = activePage.value.pageId;
    closeEditor();
    toast(
      editor.mode === 'device'
        ? editor.shape === 'series'
          ? `已绑定点位时序：${editor.pointLabels[editor.pointIds[0]] || editor.pointIds[0]} · 近 ${editor.seriesWindow}`
          : `已绑定 ${editor.pointIds.length} 个设备点位：前台按 ${editor.pollSec || 0} 秒轮询最近值`
        : editor.dataPolicy === 'source-first'
          ? '数据源已保存：接口优先，前台刷新后以接口数据为准'
          : editor.dataPolicy === 'inline-first'
            ? '数据源已保存：已锁定内联样例数据，接口仅作兜底'
            : '数据源已保存：跟随模板默认取值顺序（内联优先）',
    );
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

async function showPreview(m: StudioModule) {
  if (m.binding.type !== 'rest' || !m.binding.url) {
    toast('MQTT 数据源请到消息总线或物联平台查看实时数据');
    return;
  }
  previewOpen.value = true;
  previewTitle.value = `${m.title} · ${m.binding.url}`;
  previewText.value = '';
  previewLoading.value = true;
  try {
    const data = await previewDataset(m.binding.url);
    previewText.value = JSON.stringify(data, null, 2);
  } catch (e: unknown) {
    previewText.value = e instanceof Error ? e.message : '读取失败';
  } finally {
    previewLoading.value = false;
  }
}

function closePreview() {
  previewOpen.value = false;
  previewLoading.value = false;
}

onMounted(async () => {
  try {
    templates.value = await listProjectTemplates();
  } catch {
    templates.value = [{ key: 'forest', name: '智慧林牧业', industry: '林牧业', pages: 6, description: '林牧业六页面模板' }];
  }
  const prefer = String(route.query.projectId ?? '');
  if (prefer) selectedId.value = prefer;
  try {
    await loadProjects(prefer);
    const tabWant = String(route.query.tab ?? '');
    if (tabWant === 'records') await openRecords(String(route.query.pageId ?? '') || undefined);
    else if (tabWant === 'data') tab.value = 'data';
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '项目加载失败';
  }
});
</script>

<template>
  <section class="pj-page">
    <div class="pj-head">
      <div>
        <h2>项目管理</h2>
        <p>一个项目 = 一个前台（多页面）+ 一个项目后台；页面数据来源在后台统一维护。</p>
      </div>
      <div class="head-actions">
        <select class="pj-select" :value="selectedId" @change="onSwitchProject">
          <option v-for="p in projects" :key="p.id" :value="p.id">
            {{ p.name }} · {{ p.pageCount }} 页
          </option>
        </select>
        <button class="btn ghost" @click="refreshAll">刷新</button>
        <button class="btn primary" @click="openCreate">一键创建项目</button>
      </div>
    </div>

    <div v-if="notice" class="toast">{{ notice }}</div>
    <div v-if="error" class="err-bar">{{ error }}</div>

    <div v-if="project" class="project-shell">
      <div class="project-hero">
        <div class="hero-main">
          <div class="hero-title">
            <span class="hero-mark" />
            <div>
              <b>{{ project.name }}</b>
              <small>{{ project.industry }} · {{ project.id }}</small>
            </div>
          </div>
          <div class="hero-status" :class="project.status">
            {{ project.status === 'published' ? '已发布' : project.status === 'draft' ? '草稿' : '已归档' }}
          </div>
        </div>
        <div class="hero-metrics">
          <div class="metric"><b>{{ project.pageCount }}</b><span>前台页面</span></div>
          <div class="metric"><b>{{ project.moduleCount }}</b><span>页面模块</span></div>
          <div class="metric"><b>{{ project.dataSourceCount }}</b><span>数据源</span></div>
          <div class="metric"><b>1</b><span>项目后台</span></div>
        </div>
        <div class="hero-actions">
          <button class="btn ghost" @click="openField()">现场接入</button>
          <button class="btn ghost" @click="openHelp()">帮助中心</button>
          <button class="btn ghost" @click="onPublish">发布项目</button>
          <button class="btn primary" @click="openFront()">前台预览</button>
        </div>
      </div>

      <div class="tabs">
        <button class="tab" :class="{ on: tab === 'pages' }" @click="tab = 'pages'">页面清单</button>
        <button class="tab" :class="{ on: tab === 'data' }" @click="tab = 'data'">页面与数据源</button>
        <button class="tab" :class="{ on: tab === 'records' }" @click="openRecords()">业务数据</button>
        <span class="tab-tip">每个前台页面在这里都有对应业务模块，可增删改记录；数据源页面负责接口 / MQTT 绑定。</span>
      </div>

      <div v-if="tab === 'pages'" class="page-bar">
        <span class="page-count">共 <b>{{ project.pages.length }}</b> 页 · 菜单 {{ project.pages.length }} 项</span>
        <span class="page-bar-tip">页数不跟模板绑定：4 页、6 页、7 页、8 页都可以，新增页以现有页为蓝本复制结构</span>
        <button class="btn ghost" :disabled="pageBusy" @click="openPageAdd">新增页面</button>
      </div>

      <div v-if="tab === 'pages'" class="page-grid">
        <article v-for="p in project.pages" :key="p.pageId" class="page-card">
          <div class="page-card-head">
            <span class="page-index">{{ p.menuKey }}</span>
            <span class="page-badge">{{ p.modules.length }} 个模块</span>
            <button
              v-if="p.menuKey !== 'home'"
              class="page-del"
              :disabled="pageBusy"
              title="删除该页面（菜单会同步移除）"
              @click="onRemovePage(p)"
            >
              ×
            </button>
          </div>
          <h3>{{ p.title }}</h3>
          <p>{{ p.subtitle }}</p>
          <div class="page-card-foot">
            <span class="route">{{ p.route }}</span>
            <div>
              <button class="mini" @click="openFront(p.pageId)">前台预览</button>
              <button class="mini solid" @click="openRecords(p.pageId)">业务数据</button>
            </div>
          </div>
        </article>
      </div>

      <div v-else-if="tab === 'data'" class="data-layout">
        <aside class="page-aside">
          <button
            v-for="p in project.pages"
            :key="p.pageId"
            class="aside-item"
            :class="{ on: activePage?.pageId === p.pageId }"
            @click="selectedPageId = p.pageId"
          >
            <b>{{ p.title }}</b>
            <span>{{ p.modules.length }} 个数据源</span>
          </button>
        </aside>

        <div class="data-main">
          <div class="data-head">
            <div>
              <b>{{ activePage?.title }}</b>
              <span>{{ activePage?.subtitle }} · {{ activePage?.route }}</span>
            </div>
            <button class="btn ghost" @click="openFront(activePage?.pageId)">预览当前页</button>
          </div>

          <table class="src-table">
            <thead>
              <tr>
                <th>页面模块</th>
                <th>组件</th>
                <th>类型</th>
                <th>数据来源</th>
                <th>刷新</th>
                <th class="act">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in modules" :key="m.moduleId">
                <td>
                  <b>{{ m.title }}</b>
                  <small>{{ m.moduleId }}</small>
                </td>
                <td><span class="chip">{{ m.component }}</span></td>
                <td><span class="type-chip" :class="m.binding.type">{{ typeText(m) }}</span></td>
                <td class="source-cell">{{ sourceText(m) }}</td>
                <td>{{ pollText(m) }}</td>
                <td class="act">
                  <button class="link" @click="editModule(m)">编辑</button>
                  <button class="link" @click="showPreview(m)">数据预览</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-else class="data-layout">
        <aside class="page-aside">
          <button
            v-for="c in collections"
            :key="c.id"
            class="aside-item"
            :class="{ on: activeCollection?.pageId === c.pageId }"
            @click="selectedPageId = c.pageId"
          >
            <b>{{ c.pageTitle }}</b>
            <span>{{ c.title }} · {{ c.rows.length }} 条</span>
          </button>
        </aside>

        <div class="data-main">
          <div class="data-head">
            <div>
              <b>{{ activeCollection?.pageTitle }} · {{ activeCollection?.title }}</b>
              <span>{{ activeCollection?.moduleId }} · 后台保存后前台刷新即同步</span>
            </div>
            <div class="record-actions">
              <button class="btn ghost" @click="openFront(activeCollection?.pageId)">预览当前页</button>
              <button class="btn primary" :disabled="recordsLoading || !activeCollection" @click="activeCollection && openRecordEditor(activeCollection)">新增记录</button>
            </div>
          </div>

          <div v-if="recordsLoading" class="rec-empty">读取业务数据中…</div>
          <div v-else-if="!activeCollection" class="rec-empty">这个页面还没有可管理的业务集合。</div>
          <table v-else class="src-table record-table">
            <thead>
              <tr>
                <th v-for="c in activeCollection.columns" :key="c.prop">{{ c.label }}</th>
                <th class="act">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, i) in activeCollection.rows" :key="String(row.__id ?? i)">
                <td v-for="c in activeCollection.columns" :key="c.prop">{{ row[c.prop] ?? '—' }}</td>
                <td class="act">
                  <button class="link" @click="editActive(row)">编辑</button>
                  <button class="link danger" @click="removeActive(row)">删除</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <div v-else-if="!loading" class="empty">
      <b>还没有项目</b>
      <p>点击“一键创建项目”，选择一个行业模板，系统会同时生成前台页面与项目后台。</p>
      <button class="btn primary" @click="openCreate">一键创建项目</button>
    </div>

    <Teleport to="body">
      <div v-if="pageAddOpen" class="mask" @click.self="pageAddOpen = false">
        <div class="dialog create-dialog">
          <header>
            <b>新增页面</b>
            <button class="x" @click="pageAddOpen = false">×</button>
          </header>
          <div class="dialog-body">
            <label class="field">
              <span>页面标题</span>
              <input v-model="pageForm.title" maxlength="24" placeholder="如：报告质控台 / 设备诊断 / 应急指挥" />
            </label>
            <label class="field">
              <span>结构蓝本</span>
              <select v-model="pageForm.copyFromPageId">
                <option v-for="p in project?.pages ?? []" :key="p.pageId" :value="p.pageId">{{ p.title }}（{{ p.modules.length }} 个模块）</option>
              </select>
            </label>
            <div class="gen-preview">
              <div class="gen-title">新增后会发生什么</div>
              <ul>
                <li>新页复制蓝本的区域与组件结构，数据可在「页面与数据源」里逐项替换</li>
                <li>菜单新增一项，并<b>同步写入所有页面</b>，大屏导航立刻能切到新页</li>
                <li>页面数变为 <b>{{ (project?.pages.length ?? 0) + 1 }}</b> 页，后续可继续增删到 4 / 6 / 8 页</li>
              </ul>
            </div>
          </div>
          <footer>
            <button class="btn ghost" @click="pageAddOpen = false">取消</button>
            <button class="btn primary" :disabled="pageBusy" @click="submitPageAdd">
              {{ pageBusy ? '创建中…' : '确认新增' }}
            </button>
          </footer>
        </div>
      </div>

      <div v-if="createOpen" class="mask" @click.self="createOpen = false">
        <div class="dialog create-dialog">
          <header>
            <b>一键创建项目</b>
            <button class="x" @click="createOpen = false">×</button>
          </header>
          <div class="dialog-body">
            <label class="field">
              <span>项目名称</span>
              <input v-model="createForm.name" maxlength="32" placeholder="如：智慧林牧业" />
            </label>
            <label class="field">
              <span>行业模板</span>
              <select v-model="createForm.template" @change="onCreateTemplateChange">
                <option v-for="t in templates" :key="t.key" :value="t.key">{{ t.name }}（{{ t.pages }} 页）</option>
              </select>
            </label>
            <label class="field">
              <span>页面数量</span>
              <select v-model.number="createForm.pageCount">
                <option v-for="n in pageCountOptions" :key="n" :value="n">{{ n }} 页</option>
              </select>
            </label>
            <div class="gen-preview">
              <div class="gen-title">将自动生成</div>
              <ul>
                <li><b>{{ createForm.pageCount }}</b> 个前台页面：按所选行业模板生成页面清单与菜单</li>
                <li><b>{{ createForm.pageCount }}</b> 个项目内页面菜单，前后台可互相跳转并保留项目上下文</li>
                <li><b>{{ createForm.pageCount * 6 }}</b> 个页面模块数据源：指标卡 / 结构图 / 行业场景 / 事件表 / 明细台账</li>
                <li><b>1</b> 个项目后台入口：页面清单与每页数据来源统一管理</li>
              </ul>
              <p v-if="currentTemplate">{{ currentTemplate.description }}</p>
            </div>
          </div>
          <footer>
            <button class="btn ghost" @click="createOpen = false">取消</button>
            <button class="btn primary" :disabled="creating" @click="submitCreate">
              {{ creating ? '正在生成…' : '生成前台 + 后台' }}
            </button>
          </footer>
        </div>
      </div>

      <div v-if="fieldOpen" class="mask" @click.self="fieldOpen = false">
        <div class="dialog field-dialog">
          <header>
            <b>现场接入 · {{ project?.name }}</b>
            <button class="x" @click="fieldOpen = false">×</button>
          </header>
          <div class="dialog-body">
            <div class="field-head">
              <div class="binding-switch">
                <button :class="{ on: fieldForm.type === 'rest' }" @click="fieldForm.type = 'rest'">REST 网关</button>
                <button :class="{ on: fieldForm.type === 'mqtt' }" @click="fieldForm.type = 'mqtt'">MQTT 接入层</button>
              </div>
              <span class="field-count">
                {{ fieldStatus?.live ?? 0 }} / {{ fieldStatus?.total ?? project?.dataSourceCount ?? 0 }} 已连通
              </span>
            </div>

            <template v-if="fieldForm.type === 'rest'">
              <label class="field">
                <span>现场网关基地址（每个模块自动拼接 /项目/页面/数据集）</span>
                <input v-model="fieldForm.baseUrl" placeholder="http://10.10.20.5:8080/field" />
              </label>
            </template>
            <template v-else>
              <label class="field">
                <span>Topic 前缀（自动拼接 /项目/页面/数据集）</span>
                <input v-model="fieldForm.topicPrefix" placeholder="field" />
              </label>
            </template>
            <label class="field">
              <span>Bearer Token（可选，仅保存在本地配置）</span>
              <input v-model="fieldForm.token" placeholder="现场网关鉴权 token" />
            </label>

            <div class="field-note">
              REST 由服务端代理取数，浏览器不跨域；MQTT 由现场网关把消息推到
              <code>/api/studio/projects/{{ project?.id }}/ingest/&#123;pageId&#125;/&#123;dataset&#125;</code>。
              接口超时或断流时自动回退演示数据，不阻塞大屏。
            </div>

            <div v-if="fieldStatus" class="field-list">
              <div v-for="s in fieldStatus.items" :key="s.moduleId" class="field-row-item">
                <div class="field-row-main">
                  <b>{{ s.title }}</b>
                  <span>{{ s.pageTitle }} · {{ s.dataset }}</span>
                </div>
                <span class="field-badge" :class="{ ok: s.connected, err: s.error }">
                  {{ s.connected ? `${s.latency ?? 0} ms` : s.error ? '异常' : '待联调' }}
                </span>
                <button class="link" :disabled="testingId === s.moduleId" @click="testSource(s)">
                  {{ testingId === s.moduleId ? '请求中…' : '联调' }}
                </button>
              </div>
            </div>
            <p v-if="fieldStatus?.error" class="hint err-text">{{ fieldStatus.error }} 个数据源最近一次取数失败，已回退演示数据。</p>
          </div>
          <footer>
            <button class="btn ghost" @click="fieldOpen = false">关闭</button>
            <button class="btn ghost" :disabled="fieldBusy" @click="refreshFieldStatus">刷新状态</button>
            <button class="btn primary" :disabled="fieldBusy" @click="submitFieldBindings">
              {{ fieldBusy ? '写入中…' : `应用到 ${project?.dataSourceCount ?? 0} 个数据源` }}
            </button>
          </footer>
        </div>
      </div>

      <div v-if="editor.open" class="mask" @click.self="closeEditor">
        <div class="dialog">
          <header>
            <b>编辑数据源</b>
            <button class="x" @click="closeEditor">×</button>
          </header>
          <div class="dialog-body">
            <div class="edit-title">{{ editor.title }}</div>
            <div class="binding-switch">
              <button :class="{ on: editor.mode === 'rest' }" @click="editor.mode = 'rest'">REST 接口</button>
              <button :class="{ on: editor.mode === 'mqtt' }" @click="editor.mode = 'mqtt'">MQTT Topic</button>
              <button :class="{ on: editor.mode === 'device' }" @click="openPicker">设备点位</button>
            </div>

            <template v-if="editor.mode === 'device'">
              <div class="pt-shape">
                <span class="pt-shape-label">取值形态</span>
                <button :class="{ on: editor.shape === 'value' }" @click="editor.shape = 'value'">最近值</button>
                <button :class="{ on: editor.shape === 'series' }" @click="editor.shape = 'series'">趋势序列</button>
                <select v-if="editor.shape === 'series'" v-model="editor.seriesWindow" class="pt-win">
                  <option value="1h">近 1 小时（1 分钟一点）</option>
                  <option value="24h">近 24 小时（5 分钟一点）</option>
                  <option value="7d">近 7 天（1 小时一点）</option>
                </select>
                <span v-if="editor.shape === 'series'" class="pt-shape-tip">只能绑 1 个点位</span>
              </div>
              <div v-if="editor.pointIds.length" class="pt-chips">
                <span v-for="id in editor.pointIds" :key="id" class="pt-chip">
                  {{ editor.pointLabels[id] || id }}
                  <b class="pt-x" @click="removePoint(id)">×</b>
                </span>
              </div>
              <p v-else class="hint">
                还没有选点。指标卡组可一次绑多个点位，表格模块绑多个会变成多行；趋势序列只能绑 1 个点位。
              </p>
              <div class="pt-actions">
                <button class="btn ghost" @click="openPicker">从设备台账选点</button>
                <label class="field pt-poll">
                  <span>轮询间隔（秒）</span>
                  <input v-model.number="editor.pollSec" type="number" min="1" max="600" />
                </label>
              </div>
              <label class="field">
                <span>生效接口（自动生成，勿手改）</span>
                <input :value="pointUrl(editor.pointIds, editor.shape, editor.seriesWindow) || '—'" readonly />
              </label>
            </template>

            <template v-else-if="editor.mode === 'rest'">
              <label class="field">
                <span>接口地址</span>
                <input v-model="editor.url" placeholder="/api/studio/projects/xxx/data/..." />
              </label>
              <div class="field-row">
                <label class="field">
                  <span>请求方法</span>
                  <select v-model="editor.method">
                    <option>GET</option>
                    <option>POST</option>
                    <option>PUT</option>
                  </select>
                </label>
                <label class="field">
                  <span>轮询间隔（秒，0=仅加载）</span>
                  <input v-model.number="editor.pollSec" type="number" min="0" max="3600" />
                </label>
              </div>
            </template>

            <template v-else>
              <label class="field">
                <span>订阅 Topic</span>
                <input v-model="editor.topic" placeholder="forest/pen/+/environment" />
              </label>
              <label class="field">
                <span>QoS</span>
                <select v-model.number="editor.qos">
                  <option :value="0">0 · 最多一次</option>
                  <option :value="1">1 · 至少一次</option>
                  <option :value="2">2 · 恰好一次</option>
                </select>
              </label>
            </template>

            <div class="policy-block">
              <div class="policy-head">
                <b>取值策略</b>
                <span>接口有数据时，画面用接口还是用模板里的样例数据</span>
              </div>
              <div class="policy-switch">
                <button
                  v-for="opt in policyOptions"
                  :key="opt.value"
                  :class="{ on: editor.dataPolicy === opt.value }"
                  @click="editor.dataPolicy = opt.value"
                >
                  {{ opt.label }}
                </button>
              </div>
              <p class="policy-desc">{{ policyDesc }}</p>
              <label class="field">
                <span>取值路径（可选，接口字段不是 items/list 时填）</span>
                <input v-model="editor.dataPath" placeholder="例：counters、data.list、events" />
              </label>
            </div>

            <div class="policy-block">
              <div class="policy-head">
                <b>展示形态</b>
                <span>只改这一格怎么画，不动取数；对图表类模块生效</span>
              </div>
              <label class="field">
                <span>图形类型</span>
                <select v-model="editor.chartType">
                  <option v-for="opt in chartTypeOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
                </select>
              </label>
              <div class="policy-switch">
                <button
                  v-for="opt in [
                    { value: '', label: '跟随模板' },
                    { value: 'show', label: '显示图例' },
                    { value: 'hide', label: '隐藏图例' },
                  ]"
                  :key="opt.value"
                  :class="{ on: editor.showLegend === opt.value }"
                  @click="editor.showLegend = opt.value as '' | 'show' | 'hide'"
                >
                  {{ opt.label }}
                </button>
              </div>
              <div class="axis-row">
                <label class="field">
                  <span>数值轴最小值（可选）</span>
                  <input v-model="editor.axisMin" placeholder="留空=自动，例：7600" />
                </label>
                <label class="field">
                  <span>数值轴最大值（可选）</span>
                  <input v-model="editor.axisMax" placeholder="留空=自动" />
                </label>
              </div>
            </div>
            <p class="hint">保存后同步写回页面配置与项目清单，不另建页面业务表；前台下一次加载直接使用新绑定。</p>
          </div>
          <footer>
            <button class="btn ghost" @click="closeEditor">取消</button>
            <button class="btn primary" :disabled="saving" @click="saveBinding">{{ saving ? '保存中…' : '保存并生效' }}</button>
          </footer>
        </div>
      </div>

      <div v-if="recordEditor.open" class="mask" @click.self="recordEditor.open = false">
        <div class="dialog record-dialog">
          <header>
            <b>{{ recordEditor.recordId ? '编辑记录' : '新增记录' }}</b>
            <button class="x" @click="recordEditor.open = false">×</button>
          </header>
          <div class="dialog-body">
            <div class="edit-title">{{ recordEditor.collection?.pageTitle }} · {{ recordEditor.collection?.title }}</div>
            <label v-for="c in recordEditor.collection?.columns ?? []" :key="c.prop" class="field">
              <span>{{ c.label }}</span>
              <input v-model="recordEditor.form[c.prop]" :placeholder="`填写${c.label}`" />
            </label>
          </div>
          <footer>
            <button class="btn ghost" @click="recordEditor.open = false">取消</button>
            <button class="btn primary" :disabled="recordSaving" @click="saveRecord">{{ recordSaving ? '保存中…' : '保存记录' }}</button>
          </footer>
        </div>
      </div>

      <div v-if="picker.open" class="mask" @click.self="picker.open = false">
        <div class="dialog picker">
          <header>
            <b>从设备台账选点</b>
            <button class="x" @click="picker.open = false">×</button>
          </header>
          <div class="dialog-body picker-body">
            <aside class="pk-left">
              <input v-model="picker.keyword" class="pk-search" placeholder="搜设备名 / 编号 / 网关" />
              <div v-if="picker.loading" class="pk-empty">加载设备中…</div>
              <div v-else-if="!pickerDevices.length" class="pk-empty">没有匹配的设备</div>
              <button
                v-for="d in pickerDevices"
                :key="d.id"
                class="pk-dev"
                :class="{ on: picker.activeId === d.id }"
                @click="pickDevice(d.id)"
              >
                <span class="pk-dev-name">{{ d.name }}</span>
                <span class="pk-dev-meta">{{ d.code || d.id }} · {{ d.point_count }} 点</span>
                <i class="pk-dot" :class="d.online ? 'ok' : d.linked ? 'warn' : 'idle'" />
              </button>
            </aside>
            <section class="pk-right">
              <div v-if="picker.pointLoading" class="pk-empty">加载点位中…</div>
              <div v-else-if="!picker.points.length" class="pk-empty">该设备还没有测点，先去「设备台账」加一条</div>
              <label v-for="p in picker.points" :key="p.id" class="pk-pt" :class="{ on: !!picker.selected[p.id] }">
                <input type="checkbox" :checked="!!picker.selected[p.id]" @change="togglePoint(p)" />
                <span class="pk-pt-name">{{ p.name }}</span>
                <span class="pk-pt-meta">
                  {{ p.unit || '—' }}
                  <template v-if="p.address"> · {{ p.protocol }} {{ p.address }}</template>
                  <template v-else> · 未映射地址</template>
                </span>
                <span class="pk-pt-val">{{ p.last_value ?? '—' }}</span>
              </label>
            </section>
          </div>
          <footer>
            <span class="pk-count">已选 {{ pickerSelectedIds.length }} 个点位</span>
            <button class="btn ghost" @click="picker.open = false">取消</button>
            <button class="btn primary" @click="confirmPicker">确定绑定</button>
          </footer>
        </div>
      </div>

      <div v-if="previewOpen" class="mask" @click.self="closePreview">
        <div class="dialog preview-dialog">
          <header>
            <b>数据预览</b>
            <button class="x" @click="closePreview">×</button>
          </header>
          <div class="dialog-body">
            <div class="preview-url">{{ previewTitle }}</div>
            <pre v-if="!previewLoading" class="preview-json">{{ previewText }}</pre>
            <div v-else class="preview-loading">读取数据中…</div>
          </div>
          <footer>
            <button class="btn ghost" @click="closePreview">关闭</button>
          </footer>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.pj-page { color: #d5e7f7; max-width: 1440px; }
.pj-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
.pj-head h2 { margin: 0; font-size: 19px; letter-spacing: 0.5px; color: #f2fbff; }
.pj-head p { margin: 5px 0 0; color: #88a8c8; font-size: 12px; }
.head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pj-select {
  min-width: 214px; height: 34px; padding: 0 10px; color: #d8ebfd;
  background: rgba(10, 28, 46, 0.9); border: 1px solid rgba(80, 140, 200, 0.35); border-radius: 3px; outline: none;
}
.btn {
  height: 34px; padding: 0 14px; border-radius: 3px; border: 1px solid rgba(80, 150, 210, 0.4);
  background: rgba(10, 28, 46, 0.8); color: #cfe7fb; font-size: 12.5px; cursor: pointer;
}
.btn:hover { border-color: rgba(71, 224, 176, 0.5); color: #fff; }
.btn.primary {
  color: #04221d; border-color: #47e0b0; background: linear-gradient(90deg, #47e0b0, #2e9e7e);
  font-weight: 700; box-shadow: 0 0 16px rgba(71, 224, 176, 0.22);
}
.btn.ghost { background: rgba(10, 28, 46, 0.5); }
.btn:disabled { opacity: 0.55; cursor: wait; }
.toast {
  position: fixed; top: 74px; left: 50%; transform: translateX(-50%); z-index: 50;
  padding: 9px 18px; color: #06261f; background: #7ff0cc; border-radius: 3px; font-size: 12.5px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.4);
}
.err-bar {
  margin-bottom: 12px; padding: 8px 12px; color: #ffb9c2; font-size: 12px;
  background: rgba(240, 72, 62, 0.12); border: 1px solid rgba(240, 72, 62, 0.32); border-radius: 3px;
}
.project-shell { border: 1px solid rgba(71, 224, 176, 0.18); background: rgba(6, 22, 24, 0.55); }
.project-hero { padding: 16px 18px; border-bottom: 1px solid rgba(71, 224, 176, 0.14); background: linear-gradient(90deg, rgba(46, 158, 126, 0.10), transparent 55%); }
.hero-main { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.hero-title { display: flex; align-items: center; gap: 12px; }
.hero-mark { width: 30px; height: 30px; border: 1px solid #47e0b0; transform: rotate(45deg); box-shadow: 0 0 18px rgba(71, 224, 176, 0.3); }
.hero-title b { display: block; font-size: 18px; color: #f5fffc; letter-spacing: 0.6px; }
.hero-title small { display: block; margin-top: 4px; color: #82b9ad; font-size: 11px; }
.hero-status { padding: 3px 9px; border-radius: 2px; font-size: 11px; }
.hero-status.published { color: #7ff0cc; border: 1px solid rgba(71, 224, 176, 0.45); background: rgba(71, 224, 176, 0.08); }
.hero-status.draft { color: #ffc94d; border: 1px solid rgba(255, 176, 32, 0.4); background: rgba(255, 176, 32, 0.08); }
.hero-metrics { display: flex; gap: 34px; margin-top: 15px; }
.metric b { font-size: 20px; color: #c9ffef; font-family: 'DIN Alternate', 'Bebas Neue', sans-serif; }
.metric span { margin-left: 7px; color: #7fa49d; font-size: 11.5px; }
.hero-actions { position: absolute; right: 18px; bottom: 16px; display: flex; gap: 8px; }
.project-hero { position: relative; }
.hero-actions .btn { height: 30px; padding: 0 12px; font-size: 12px; }
.tabs { display: flex; align-items: center; gap: 4px; padding: 10px 14px 0; border-bottom: 1px solid rgba(71, 224, 176, 0.12); }
.tab { height: 32px; padding: 0 14px; border: 0; border-bottom: 2px solid transparent; background: transparent; color: #83a59f; font-size: 12.5px; cursor: pointer; }
.tab.on { color: #eafff9; border-bottom-color: #47e0b0; }
.tab-tip { margin-left: auto; color: #718b86; font-size: 11px; }
.page-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; padding: 16px; }
.page-card {
  padding: 14px; border: 1px solid rgba(71, 224, 176, 0.16); border-radius: 4px;
  background: linear-gradient(160deg, rgba(10, 34, 36, 0.85), rgba(6, 20, 24, 0.6));
}
.page-card:hover { border-color: rgba(71, 224, 176, 0.44); box-shadow: 0 0 24px rgba(71, 224, 176, 0.07); }
.page-card-head { display: flex; justify-content: space-between; align-items: center; }
.page-index { color: #47e0b0; font-size: 10.5px; letter-spacing: 1.6px; text-transform: uppercase; }
.page-badge { color: #8fb8ad; font-size: 10.5px; }
.page-card h3 { margin: 10px 0 4px; font-size: 14.5px; color: #f0fffa; }
.page-card p { margin: 0 0 14px; color: #86a9a0; font-size: 11.5px; min-height: 16px; }
.page-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.route { color: #5f837a; font-size: 10px; font-family: ui-monospace, monospace; }
.mini.danger { color: #ff9a8a; border-color: rgba(255, 122, 96, 0.34); }
.mini.danger:hover { color: #fff; background: rgba(255, 122, 96, 0.18); border-color: #ff7a60; }
.page-card-head .page-badge { margin-left: auto; }
.page-del { margin-left: 8px; flex: none; width: 20px; height: 20px; line-height: 18px; padding: 0; text-align: center; font-size: 14px; color: #7f9c96; background: transparent; border: 1px solid rgba(255, 122, 96, 0.28); border-radius: 2px; cursor: pointer; }
.page-del:hover { color: #fff; background: rgba(255, 122, 96, 0.22); border-color: #ff7a60; }
.page-bar { display: flex; align-items: center; gap: 12px; margin: 0 0 12px; padding: 9px 12px; border: 1px solid rgba(71, 224, 176, 0.16); border-radius: 3px; background: rgba(10, 32, 40, 0.55); }
.page-count { color: #cfe9e1; font-size: 12px; white-space: nowrap; }
.page-count b { color: #47e0b0; font-size: 15px; margin: 0 2px; }
.page-bar-tip { flex: 1; min-width: 0; color: #7f9c96; font-size: 11px; line-height: 1.5; }
.mini { height: 26px; padding: 0 9px; margin-left: 5px; color: #a9cec4; background: transparent; border: 1px solid rgba(71, 224, 176, 0.26); border-radius: 2px; font-size: 11px; cursor: pointer; }
.mini:hover { color: #fff; border-color: #47e0b0; }
.mini.solid { color: #04221d; background: #47e0b0; border-color: #47e0b0; font-weight: 700; }
.data-layout { display: grid; grid-template-columns: 220px 1fr; min-height: 440px; }
.page-aside { border-right: 1px solid rgba(71, 224, 176, 0.12); padding: 10px; }
.aside-item { display: block; width: 100%; padding: 9px 10px; margin-bottom: 5px; text-align: left; border: 1px solid transparent; border-radius: 2px; background: transparent; color: #a8c7be; cursor: pointer; }
.aside-item:hover { background: rgba(71, 224, 176, 0.05); }
.aside-item.on { border-color: rgba(71, 224, 176, 0.32); background: rgba(71, 224, 176, 0.09); }
.aside-item b { display: block; font-size: 12px; }
.aside-item span { display: block; margin-top: 3px; color: #6f9289; font-size: 10.5px; }
.data-main { padding: 12px 14px 16px; min-width: 0; }
.data-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.data-head b { font-size: 14px; color: #f0fffa; }
.data-head span { display: block; margin-top: 4px; color: #789b92; font-size: 11px; }
.src-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.src-table th { padding: 8px; text-align: left; color: #75a197; border-bottom: 1px solid rgba(71, 224, 176, 0.2); font-weight: 500; }
.src-table td { padding: 9px 8px; border-bottom: 1px solid rgba(71, 224, 176, 0.08); color: #b8d6cd; vertical-align: middle; }
.src-table td b { display: block; color: #e3fff7; font-weight: 500; }
.src-table td small { color: #5f8179; font-size: 10px; }
.src-table .act { text-align: right; white-space: nowrap; }
.record-dialog { width: 900px; }
.record-actions { display: flex; gap: 8px; }
.record-table { table-layout: fixed; }
.record-table td { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.record-table .act { max-width: none; width: 108px; }
.link.danger { color: #ff9aa2; }
.rec-empty { padding: 46px 20px; text-align: center; color: #78a096; font-size: 12px; border: 1px dashed rgba(71, 224, 176, 0.22); }
.chip { padding: 2px 6px; color: #9ad3ff; border: 1px solid rgba(57, 214, 246, 0.28); border-radius: 2px; font-size: 10.5px; }
.type-chip { padding: 2px 6px; border-radius: 2px; font-size: 10.5px; border: 1px solid; }
.type-chip.rest { color: #7ff0cc; border-color: rgba(71, 224, 176, 0.35); background: rgba(71, 224, 176, 0.07); }
.type-chip.mqtt { color: #ffc94d; border-color: rgba(255, 201, 77, 0.35); background: rgba(255, 201, 77, 0.07); }
.source-cell { color: #8fc4b7; font-family: ui-monospace, monospace; font-size: 10.5px; max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.link { border: 0; background: transparent; color: #64d9bb; font-size: 11.5px; cursor: pointer; padding: 2px 5px; }
.link:hover { color: #fff; text-decoration: underline; }
.empty { padding: 60px 20px; text-align: center; border: 1px dashed rgba(71, 224, 176, 0.25); color: #8fb4aa; }
.empty b { font-size: 16px; color: #d8fff4; }
.empty p { margin: 8px 0 16px; font-size: 12px; }
.mask { position: fixed; inset: 0; z-index: 100; display: flex; align-items: center; justify-content: center; background: rgba(1, 7, 12, 0.72); backdrop-filter: blur(3px); }
.dialog {
  width: 760px; max-width: calc(100vw - 30px); max-height: calc(100vh - 50px); display: flex; flex-direction: column;
  color: #d9ece6; background: linear-gradient(160deg, #082226, #06161c);
  border: 1px solid rgba(71, 224, 176, 0.32); box-shadow: 0 22px 70px rgba(0, 0, 0, 0.6);
}
.dialog header { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid rgba(71, 224, 176, 0.18); }
.dialog header b { font-size: 13.5px; color: #effffb; }
.x { border: 0; background: transparent; color: #79a398; font-size: 20px; cursor: pointer; }
.dialog-body { padding: 16px; overflow: auto; }
.dialog footer { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid rgba(71, 224, 176, 0.16); }
.field { display: block; margin-bottom: 12px; }
.field > span { display: block; margin-bottom: 5px; color: #8fb8ad; font-size: 11px; }
.field input, .field select {
  width: 100%; height: 34px; padding: 0 10px; color: #e5fff8; background: rgba(2, 14, 17, 0.8);
  border: 1px solid rgba(71, 224, 176, 0.25); border-radius: 2px; outline: none; font-size: 12px; box-sizing: border-box;
}
.field input:focus, .field select:focus { border-color: #47e0b0; }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.binding-switch { display: flex; gap: 6px; margin-bottom: 14px; }
.pt-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.pt-chip { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px; border: 1px solid rgba(71, 224, 176, 0.3); border-radius: 4px; background: rgba(71, 224, 176, 0.08); color: #9fe8cf; font-size: 12px; }
.pt-x { cursor: pointer; color: #6f9a8b; font-weight: 400; }
.pt-x:hover { color: #ff7b7b; }
.pt-shape { display: flex; align-items: center; gap: 6px; margin-bottom: 12px; }
.pt-shape-label { font-size: 12px; color: #6f9a8b; margin-right: 2px; }
.pt-shape button { height: 28px; padding: 0 12px; border: 1px solid rgba(71, 224, 176, 0.22); background: transparent; color: #88ac9f; font-size: 12px; cursor: pointer; }
.pt-shape button.on { color: #04221d; background: #47e0b0; border-color: #47e0b0; font-weight: 700; }
.pt-win { height: 28px; padding: 0 8px; border: 1px solid rgba(71, 224, 176, 0.22); background: rgba(4, 20, 18, 0.6); color: #d7f3e8; font-size: 12px; }
.pt-shape-tip { font-size: 11px; color: #f0b429; }
.pt-actions { display: flex; align-items: flex-end; gap: 12px; margin-bottom: 12px; }
.pt-poll { width: 160px; margin-bottom: 0; }
.dialog.picker { width: 860px; }
.picker-body { display: grid; grid-template-columns: 280px 1fr; gap: 14px; min-height: 360px; }
.pk-left { border-right: 1px solid rgba(71, 224, 176, 0.14); padding-right: 12px; display: flex; flex-direction: column; gap: 6px; max-height: 420px; overflow: auto; }
.pk-search { height: 30px; padding: 0 10px; margin-bottom: 4px; border: 1px solid rgba(71, 224, 176, 0.22); background: rgba(4, 20, 18, 0.6); color: #d7f3e8; font-size: 12px; }
.pk-dev { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 7px 10px; border: 1px solid transparent; background: transparent; color: #a9c9bd; text-align: left; cursor: pointer; }
.pk-dev.on { border-color: rgba(71, 224, 176, 0.35); background: rgba(71, 224, 176, 0.08); }
.pk-dev-name { font-size: 13px; color: #e6fff7; }
.pk-dev-meta { font-size: 11px; color: #6f9a8b; }
.pk-dot { position: absolute; right: 10px; top: 12px; width: 7px; height: 7px; border-radius: 50%; background: #40514c; }
.pk-dot.ok { background: #35e08a; } .pk-dot.warn { background: #f0b429; } .pk-dot.idle { background: #4b5f59; }
.pk-right { display: flex; flex-direction: column; gap: 4px; max-height: 420px; overflow: auto; }
.pk-pt { display: grid; grid-template-columns: 18px 1fr auto 70px; align-items: center; gap: 8px; padding: 7px 10px; border: 1px solid transparent; cursor: pointer; }
.pk-pt.on { border-color: rgba(71, 224, 176, 0.35); background: rgba(71, 224, 176, 0.06); }
.pk-pt-name { font-size: 13px; color: #e6fff7; }
.pk-pt-meta { font-size: 11px; color: #6f9a8b; }
.pk-pt-val { font-size: 12px; color: #9fe8cf; text-align: right; }
.pk-empty { padding: 20px 10px; color: #6f9a8b; font-size: 12px; }
.pk-count { margin-right: auto; font-size: 12px; color: #9fe8cf; }
.binding-switch button { flex: 1; height: 32px; border: 1px solid rgba(71, 224, 176, 0.22); background: transparent; color: #88ac9f; font-size: 12px; cursor: pointer; }
.binding-switch button.on { color: #04221d; background: #47e0b0; border-color: #47e0b0; font-weight: 700; }
.policy-block { margin: 4px 0 14px; padding: 12px; border: 1px solid rgba(71, 224, 176, 0.16); background: rgba(12, 32, 28, 0.5); }
.policy-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 10px; }
.policy-head b { font-size: 13px; color: #d8f5ec; }
.policy-head span { font-size: 11px; color: #6f8f86; }
.policy-switch { display: flex; gap: 6px; margin-bottom: 8px; }
.policy-switch button { flex: 1; height: 30px; border: 1px solid rgba(71, 224, 176, 0.22); background: transparent; color: #88ac9f; font-size: 12px; cursor: pointer; }
.policy-switch button.on { color: #04221d; background: #47e0b0; border-color: #47e0b0; font-weight: 700; }
.policy-desc { margin: 0 0 10px; font-size: 11px; line-height: 1.6; color: #7fa79c; }
.axis-row { display: flex; gap: 8px; }
.axis-row .field { flex: 1; }
.edit-title { margin-bottom: 12px; color: #cffff2; font-size: 12.5px; }
.hint { margin: 4px 0 0; color: #72968b; font-size: 11px; line-height: 1.6; }
.gen-preview { padding: 12px; border: 1px solid rgba(71, 224, 176, 0.18); background: rgba(71, 224, 176, 0.04); }
.gen-title { color: #7fe6cb; font-size: 11px; letter-spacing: 1px; margin-bottom: 8px; }
.gen-preview ul { margin: 0; padding-left: 16px; }
.gen-preview li { margin: 6px 0; color: #9dc3b8; font-size: 11.5px; line-height: 1.5; }
.gen-preview li b { color: #cffff2; }
.gen-preview p { margin: 8px 0 0; color: #6f9289; font-size: 10.5px; }
.preview-dialog { width: 1040px; }
.preview-url { margin-bottom: 8px; color: #8db7ac; font-family: ui-monospace, monospace; font-size: 10.5px; word-break: break-all; }
.preview-json {
  margin: 0; max-height: 58vh; overflow: auto; padding: 12px; color: #bfe8dc; background: rgba(1, 9, 12, 0.75);
  border: 1px solid rgba(71, 224, 176, 0.14); font-size: 11px; line-height: 1.6;
}
.preview-loading { padding: 30px; text-align: center; color: #7b9f94; font-size: 12px; }
.field-dialog { width: 960px; }
.field-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.field-head .binding-switch { flex: 1; margin-bottom: 12px; }
.field-count { color: #7fe6cb; font-size: 11px; white-space: nowrap; }
.field-note { margin: 2px 0 12px; padding: 9px 10px; color: #8fb6aa; background: rgba(71, 224, 176, 0.05); border-left: 2px solid rgba(71, 224, 176, 0.4); font-size: 11px; line-height: 1.65; }
.field-note code { color: #bff5e6; font-family: ui-monospace, monospace; font-size: 10.5px; word-break: break-all; }
.field-list { max-height: 260px; overflow: auto; border: 1px solid rgba(71, 224, 176, 0.16); }
.field-row-item { display: grid; grid-template-columns: 1fr 80px 58px; align-items: center; gap: 10px; padding: 8px 10px; border-bottom: 1px solid rgba(71, 224, 176, 0.1); }
.field-row-item:last-child { border-bottom: 0; }
.field-row-main b { display: block; color: #d8fff4; font-size: 11.5px; }
.field-row-main span { display: block; margin-top: 2px; color: #769a8f; font-size: 10px; }
.field-badge { padding: 3px 6px; text-align: center; border: 1px solid rgba(130, 160, 150, 0.35); color: #8ea89f; font-size: 10px; }
.field-badge.ok { color: #47e0b0; border-color: rgba(71, 224, 176, 0.45); }
.field-badge.err { color: #ff9d7a; border-color: rgba(255, 126, 92, 0.45); }
.err-text { color: #ff9d7a; }
@media (max-width: 1050px) {
  .page-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .data-layout { grid-template-columns: 180px 1fr; }
  .tab-tip { display: none; }
}
</style>
