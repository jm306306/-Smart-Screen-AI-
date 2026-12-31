<script setup lang="ts">
import { useRoute } from 'vue-router';
import LimsOperationDialog from './LimsOperationDialog.vue';
import { getBootstrap } from './admin-api';
/**
 * 质量与环境（LIMS 后台）
 *
 * 两块竞品有、我们之前缺的能力，放在同一页是因为它们回答同一个问题：
 * "这份报告背后的检测条件，到底有没有被证明是成立的"。
 *  - 环境监控：温湿度/气压超限时，那段时间做的样要能解释；曲线 + 报警 + 阈值留痕
 *  - 标准库：标准会换版、会废止，报告引用的"当时那一版"必须留得住
 *
 * 产品决定：
 *  - 判定在写入时算好落库，之后改阈值不会改写历史结论（审计要的是"当时怎么判的"）
 *  - 停用不删：老报告还引着它，删了就成了断链
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import ChartBase from '@/components/charts/ChartBase.vue';
import { limsApi, limsQualityApi, type EnvOverview, type QcSampleRow, type StdRow } from './lims-api';

type Tab = 'env' | 'qc' | 'std';
const route = useRoute();
const operation = ref<import('./lims-api').EnvAlarm>();
const canConfigure = ref(false);
const canStandard = ref(false);
const showClosed = ref(false);
const stages = {open:'待整改',correct:'待复核',reject:'已退回',close:'已关闭'};
const tab = ref<Tab>('env');
const canQcSample = ref(false);

const toast = reactive({ text: '', kind: 'info' as 'info' | 'ok' | 'err' });
let toastTimer = 0;
function say(text: string, kind: 'info' | 'ok' | 'err' = 'info') {
  toast.text = text; toast.kind = kind;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toast.text = ''; }, 4200);
}

/* ── QC 实物样：空白/平行/加标/标样的实物档案 ──
 * 评审要看"这瓶质控样是哪来的、母样是谁、什么时候制备、用在哪条质控上"。
 * 首次被质控引用后记为"已使用"（复测可再次引用同一瓶），作废必须写原因。
 */
const qcSamples = ref<{ rows: QcSampleRow[]; summary: { total: number; prepared: number; used: number; void: number } } | null>(null);
const qcLoading = ref(false);
const qcStatus = ref<'' | 'prepared' | 'used' | 'void'>('');
const qcKeyword = ref('');
const qcFormOpen = ref(false);
const qcSaving = ref(false);
const qcForm = reactive({ entrustId: '', kind: 'blank', parentSampleId: '', concentration: '', unit: '', preparedAt: '', note: '' });
const qcEntrusts = ref<Array<{ id: string; no: string; client: string }>>([]);
const qcFormSamples = ref<Array<{ id: string; code: string; name: string }>>([]);
const QC_KIND_OPTIONS = [{ key: 'blank', label: '空白样' }, { key: 'parallel', label: '平行样' }, { key: 'spike', label: '加标回收' }, { key: 'crm', label: '标准样 / 有证标准物质' }];
const kindLabel = (k: string) => QC_KIND_OPTIONS.find((o) => o.key === k)?.label ?? k;
async function loadQcSamples() {
  qcLoading.value = true;
  try { qcSamples.value = await limsApi.qcSamples({ status: qcStatus.value || undefined, keyword: qcKeyword.value.trim() || undefined }); }
  catch (e) { say((e as Error).message, 'err'); }
  finally { qcLoading.value = false; }
}
async function openQcSampleForm() {
  qcForm.entrustId = ''; qcForm.kind = 'blank'; qcForm.parentSampleId = ''; qcForm.concentration = ''; qcForm.unit = ''; qcForm.preparedAt = ''; qcForm.note = ''; qcFormSamples.value = [];
  qcFormOpen.value = true;
  try { const list = await limsApi.entrusts(); qcEntrusts.value = list.rows.map((e) => ({ id: e.id, no: e.no, client: e.client })); }
  catch { qcEntrusts.value = []; }
}
async function onQcEntrustChange() {
  qcForm.parentSampleId = ''; qcFormSamples.value = [];
  if (!qcForm.entrustId) return;
  try { const d = await limsApi.entrustDetail(qcForm.entrustId); qcFormSamples.value = d.samples.map((x) => ({ id: x.id, code: x.code, name: x.name })); }
  catch { qcFormSamples.value = []; }
}
async function saveQcSample() {
  if (!qcForm.entrustId) { say('先选委托单', 'err'); return; }
  if ((qcForm.kind === 'parallel' || qcForm.kind === 'spike') && !qcForm.parentSampleId) { say(`${kindLabel(qcForm.kind)}必须指定母样`, 'err'); return; }
  qcSaving.value = true;
  try {
    const row = await limsApi.createQcSample({ entrustId: qcForm.entrustId, kind: qcForm.kind, parentSampleId: qcForm.parentSampleId || null, concentration: qcForm.concentration.trim() || undefined, unit: qcForm.unit.trim() || undefined, preparedAt: qcForm.preparedAt || undefined, note: qcForm.note.trim() || undefined });
    qcFormOpen.value = false;
    await loadQcSamples();
    say(`已制备 QC 实物样 ${row.code}`, 'ok');
  } catch (e) { say((e as Error).message, 'err'); }
  finally { qcSaving.value = false; }
}
const voidingQc = ref('');
const voidReason = ref('');
async function voidQcSample(row: QcSampleRow) {
  if (voidReason.value.trim().length < 2) { say('作废原因至少 2 个字', 'err'); return; }
  try { await limsApi.voidQcSample(row.id, voidReason.value.trim()); voidingQc.value = ''; voidReason.value = ''; await loadQcSamples(); say(`已作废 ${row.code}`, 'ok'); }
  catch (e) { say((e as Error).message, 'err'); }
}

/* ── 环境监控 ── */
const env = ref<EnvOverview | null>(null);
const alarms = computed(() => (env.value?.alarms ?? []).filter(a => showClosed.value || a.stage !== 'close'));
const envLoading = ref(false);
const hours = ref(24);
const activePointId = ref('');
const activePoint = computed(() => {
  const list = env.value?.points ?? [];
  return list.find((p) => p.id === activePointId.value) ?? list[0] ?? null;
});

async function loadEnv() {
  envLoading.value = true;
  try {
    env.value = await limsQualityApi.env(hours.value);
    if (!activePointId.value && env.value.points.length) activePointId.value = env.value.points[0].id;
  } catch (e) { say((e as Error).message, 'err'); }
  finally { envLoading.value = false; }
}

const chartOption = computed(() => {
  const p = activePoint.value;
  const rows = p?.series ?? [];
  const labels = rows.map((r) => String(r.t).slice(5, 16));
  const line = (name: string, data: Array<number | null>, color: string, axis = 0) => ({
    name, type: 'line', smooth: true, showSymbol: rows.length <= 20, symbolSize: 4,
    data, yAxisIndex: axis,
    itemStyle: { color }, lineStyle: { color, width: 2 },
    areaStyle: axis === 0 ? { color, opacity: 0.05 } : undefined,
  });
  return {
    grid: { left: 44, right: 44, top: 34, bottom: 26 },
    tooltip: { trigger: 'axis', textStyle: { fontSize: 11 } },
    legend: { top: 4, itemWidth: 14, itemHeight: 8, textStyle: { color: '#506981', fontSize: 11 } },
    xAxis: {
      type: 'category', data: labels, boundaryGap: false,
      axisLabel: { color: '#7d9ab5', fontSize: 10 },
      axisLine: { lineStyle: { color: '#d8e4ee' } },
    },
    yAxis: [
      { type: 'value', name: '℃ / %RH', nameTextStyle: { color: '#7d9ab5', fontSize: 10 }, axisLabel: { color: '#7d9ab5', fontSize: 10 }, splitLine: { lineStyle: { color: '#eef4f9' } } },
      { type: 'value', name: 'kPa', nameTextStyle: { color: '#7d9ab5', fontSize: 10 }, axisLabel: { color: '#7d9ab5', fontSize: 10 }, splitLine: { show: false } },
    ],
    series: [
      line('温度', rows.map((r) => r.temp), '#e05252'),
      line('湿度', rows.map((r) => r.humidity), '#2fa36b'),
      line('气压', rows.map((r) => r.pressure), '#2a7fd4', 1),
    ],
  };
});

const tempRange = (p: { tempMin: number | null; tempMax: number | null } | null) =>
  p ? `${p.tempMin ?? '-'} ~ ${p.tempMax ?? '-'}℃` : '-';
const humRange = (p: { humMin: number | null; humMax: number | null } | null) =>
  p ? `${p.humMin ?? '-'} ~ ${p.humMax ?? '-'}%RH` : '-';

/* 录读数 */
const envForm = reactive({ open: false, pointId: '', temp: '', humidity: '', pressure: '', note: '' });
const envSaving = ref(false);
function openEnvForm() {
  envForm.open = true;
  envForm.pointId = activePoint.value?.id ?? '';
  envForm.temp = ''; envForm.humidity = ''; envForm.pressure = ''; envForm.note = '';
}
async function submitEnv() {
  if (!envForm.pointId) return say('先选监测点', 'err');
  const n = (v: string) => (v.trim() === '' ? null : Number(v));
  envSaving.value = true;
  try {
    const r = await limsQualityApi.recordEnv({
      pointId: envForm.pointId, temp: n(envForm.temp), humidity: n(envForm.humidity),
      pressure: n(envForm.pressure), note: envForm.note.trim(), source: 'manual',
    });
    envForm.open = false;
    say(r.verdict === 'fail' ? `已记录：${r.reasons.join('；')}` : `已记录：${r.point.name} ${r.verdict === 'na' ? '未设阈值' : '达标'}`, r.verdict === 'fail' ? 'err' : 'ok');
    activePointId.value = r.point.id;
    await loadEnv();
  } catch (e) { say((e as Error).message, 'err'); }
  finally { envSaving.value = false; }
}

/* 阈值 */
const pointForm = reactive({ open: false, id: '', name: '', tempMin: '', tempMax: '', humMin: '', humMax: '', status: 'on' });
function openPointForm() {
  const p = activePoint.value;
  if (!p) return;
  pointForm.open = true;
  pointForm.id = p.id; pointForm.name = p.name; pointForm.status = p.status;
  pointForm.tempMin = p.tempMin === null ? '' : String(p.tempMin);
  pointForm.tempMax = p.tempMax === null ? '' : String(p.tempMax);
  pointForm.humMin = p.humMin === null ? '' : String(p.humMin);
  pointForm.humMax = p.humMax === null ? '' : String(p.humMax);
}
async function submitPoint() {
  const n = (v: string) => (v.trim() === '' ? null : Number(v));
  try {
    await limsQualityApi.updatePoint(pointForm.id, {
      tempMin: n(pointForm.tempMin), tempMax: n(pointForm.tempMax),
      humMin: n(pointForm.humMin), humMax: n(pointForm.humMax), status: pointForm.status,
    });
    pointForm.open = false;
    say('阈值已更新，之后的新读数按新阈值判；历史记录不改', 'ok');
    await loadEnv();
  } catch (e) { say((e as Error).message, 'err'); }
}

/* ── 标准库 ── */
const std = ref<{ rows: StdRow[]; summary: { total: number; on: number; off: number; superseded: number } } | null>(null);
const stdLoading = ref(false);
const keyword = ref('');
const statusFilter = ref('');
const expanded = ref('');
async function loadStd() {
  stdLoading.value = true;
  try {
    std.value = await limsQualityApi.standards({ keyword: keyword.value.trim(), status: statusFilter.value });
  } catch (e) { say((e as Error).message, 'err'); }
  finally { stdLoading.value = false; }
}

const stdForm = reactive({ open: false, id: '', code: '', name: '', version: '', level: '', effectiveDate: '', supersededDate: '', status: 'on', note: '' });
function openStdForm(row: StdRow) {
  stdForm.open = true;
  stdForm.id = row.id; stdForm.code = row.code; stdForm.name = row.name;
  stdForm.version = row.version ?? ''; stdForm.level = row.level ?? '';
  stdForm.effectiveDate = row.effectiveDate ?? ''; stdForm.supersededDate = row.supersededDate ?? '';
  stdForm.status = row.status; stdForm.note = '';
}
async function submitStd() {
  try {
    const r = await limsQualityApi.patchStandard(stdForm.id, {
      version: stdForm.version, level: stdForm.level,
      effectiveDate: stdForm.effectiveDate, supersededDate: stdForm.supersededDate,
      status: stdForm.status, note: stdForm.note.trim(),
    });
    stdForm.open = false;
    say(r.changes.length ? `已记 ${r.changes.length} 项变更：${r.changes.join('；')}` : '已写入修改记录', 'ok');
    expanded.value = stdForm.id;
    await loadStd();
  } catch (e) { say((e as Error).message, 'err'); }
}
async function toggleStd(row: StdRow) {
  try {
    const r = await limsQualityApi.toggleStandard(row.id);
    say(`${row.code} 已${r.status === 'on' ? '启用' : '停用'}；历史报告引用不受影响`, 'ok');
    await loadStd();
  } catch (e) { say((e as Error).message, 'err'); }
}

const fmtSize = (n: number) => (n >= 1024 ? `${(n / 1024).toFixed(0)}KB` : `${n}B`);

onMounted(async () => {
  const { user } = await getBootstrap();
  canConfigure.value = user.role === 'admin' || user.perms.includes('lims:env:config');
  canStandard.value = user.role === 'admin' || user.perms.includes('lims:standard');
  canQcSample.value = user.role === 'admin' || user.perms.includes('lims:task:enter');
  await Promise.all([loadEnv(), canStandard.value && loadStd()]);
  if (route.query.focus) {
    operation.value = env.value?.alarms.find(a=>a.id===route.query.focus);
    if (operation.value) activePointId.value = operation.value.pointId;
  }
});
watch(tab, (t) => { if (t === 'qc' && !qcSamples.value) loadQcSamples(); });
onBeforeUnmount(() => window.clearTimeout(toastTimer));
</script>

<template>
  <div class="page">
    <LimsOperationDialog v-if="operation" kind="alarms" :target="operation.id" :title="operation.pointName + ' · ' + stages[operation.stage]"
      @close="operation = undefined" @saved="loadEnv" />
    <div class="head">
      <div class="head-copy">
        <b>{{ tab === 'env' ? '检测环境监控' : tab === 'qc' ? 'QC 实物样' : '标准库与版本' }}</b>
        <p v-if="tab === 'env'">温湿度、气压超限会影响检测有效性。这里记录每个点位的实时值、历史曲线和超标报警，出报告时把当天环境一并冻结进快照。</p>
        <p v-else-if="tab === 'qc'">空白样、平行样、加标样、标准样都要有一瓶真实的实物：编号、母样、浓度、制备人和制备时间。质控记录引用实物样后，报告快照会带上它的编号。</p>
        <p v-else>标准会换版、会废止。这里维护级别、实施/废止日期与修改记录，报告引用的"当时那一版"永远查得到。</p>
      </div>
      <div class="head-actions">
        <div class="seg">
          <button class="chip" :class="{ on: tab === 'env' }" @click="tab = 'env'">环境监控<em v-if="env">{{ env.summary.failToday }}</em></button>
          <button v-if="canQcSample" class="chip" :class="{ on: tab === 'qc' }" @click="tab = 'qc'">QC 实物样<em v-if="qcSamples">{{ qcSamples.summary.total }}</em></button>
          <button v-if="canStandard" class="chip" :class="{ on: tab === 'std' }" @click="tab = 'std'">标准库<em v-if="std">{{ std.summary.total }}</em></button>
        </div>
        <template v-if="tab === 'env'">
          <select v-model.number="hours" class="sel" @change="loadEnv">
            <option :value="24">近 24 小时</option>
            <option :value="72">近 3 天</option>
            <option :value="168">近 7 天</option>
          </select>
          <button class="btn ghost" :class="{ loading: envLoading }" @click="loadEnv">刷新</button>
          <button class="btn primary" @click="openEnvForm">＋ 录读数</button>
        </template>
        <template v-else-if="tab === 'qc'">
          <button class="btn ghost" :class="{ loading: qcLoading }" @click="loadQcSamples">刷新</button>
          <button class="btn primary" :disabled="!canQcSample" @click="openQcSampleForm">＋ 制备实物样</button>
        </template>
        <button v-else class="btn ghost" :class="{ loading: stdLoading }" @click="loadStd">刷新</button>
      </div>
    </div>

    <div v-if="toast.text" class="toast" :class="toast.kind">{{ toast.text }}</div>

    <!-- 环境监控 -->
    <template v-if="tab === 'env'">
      <div class="kpis" v-if="env">
        <div class="kpi"><span>监测点位</span><b>{{ env.summary.online }}<i>/{{ env.summary.points }}</i></b><small>在用 / 全部</small></div>
        <div class="kpi"><span>今日读数</span><b>{{ env.summary.readingsToday }}</b><small>自动 + 手工</small></div>
        <div class="kpi" :class="{ bad: env.summary.failToday > 0 }"><span>今日超标</span><b>{{ env.summary.failToday }}</b><small>温湿度越界次数</small></div>
        <div class="kpi"><span>报警记录</span><b>{{ env.alarms.length }}</b><small>含已关闭记录</small></div>
      </div>

      <div class="cards">
        <button
          v-for="p in env?.points ?? []"
          :key="p.id"
          class="pcard"
          :class="{ active: activePoint?.id === p.id, alarm: p.todayFail > 0, off: p.status !== 'on' }"
          @click="activePointId = p.id"
        >
          <div class="pcard-top">
            <div class="pname">
              <i class="dot" :class="p.todayFail > 0 ? 'danger' : p.status === 'on' ? 'ok' : 'idle'"></i>
              <b>{{ p.name }}</b>
              <small>{{ p.code }}{{ p.room ? ` · ${p.room}` : '' }}</small>
            </div>
            <span class="tag" :class="p.todayFail > 0 ? 'red' : p.status === 'on' ? 'green' : 'grey'">
              {{ p.todayFail > 0 ? '报警' : p.status === 'on' ? '正常' : '停用' }}
            </span>
          </div>
          <div class="pvals">
            <div><b>{{ p.latest?.temp ?? '-' }}</b><small>℃</small></div>
            <div><b>{{ p.latest?.humidity ?? '-' }}</b><small>%RH</small></div>
            <div><b>{{ p.latest?.pressure ?? '-' }}</b><small>kPa</small></div>
          </div>
          <div class="pmeta">
            <span>限值 {{ tempRange(p) }} / {{ humRange(p) }}</span>
            <span>{{ p.latest ? `${p.latest.recordedAt.slice(5, 16)} · ${p.latest.source === 'auto' ? '采集器' : '手工'}` : '暂无读数' }}</span>
          </div>
          <div class="pfoot">
            <span>今日 {{ p.todayTotal }} 条<em v-if="p.todayFail"> · 超标 {{ p.todayFail }}</em></span>
            <span class="link">看曲线 →</span>
          </div>
        </button>
      </div>

      <div class="split">
        <section class="panel">
          <header>
            <b>{{ activePoint?.name ?? '历史曲线' }}</b>
            <span class="muted">温度 / 湿度 / 气压 · 近 {{ hours }} 小时</span>
            <button class="btn mini ghost" v-if="canConfigure" @click="openPointForm">改阈值</button>
          </header>
          <div class="chart-box">
            <ChartBase v-if="activePoint" :option="chartOption" />
            <div v-else class="empty">还没有监测点</div>
          </div>
        </section>

        <section class="panel alarm-panel">
          <header>
            <b>报警记录</b>
            <label class="muted"><input v-model="showClosed" type="checkbox"> 显示已关闭</label>
          </header>
          <div class="alarm-list">
            <div v-for="a in alarms" :key="a.id" class="alarm-row">
              <div class="alarm-head">
                <i class="dot danger"></i>
                <b>{{ a.pointName }}</b>
                <span class="muted">{{ a.recordedAt.slice(5, 16) }}</span>
              </div>
              <button type="button" class="btn mini ghost" @click="operation = a">{{ stages[a.stage] }} · 处理记录</button>
              <p>{{ a.reasons || '超限' }}</p>
              <small>{{ a.temp ?? '-' }}℃ / {{ a.humidity ?? '-' }}%RH / {{ a.pressure ?? '-' }}kPa · {{ a.recorder || '-' }}</small>
            </div>
            <div v-if="!alarms.length" class="empty">没有符合条件的超标记录</div>
          </div>
        </section>
      </div>
    </template>

    <!-- QC 实物样 -->
    <template v-else-if="tab === 'qc'">
      <div class="kpis" v-if="qcSamples">
        <div class="kpi"><span>实物样总数</span><b>{{ qcSamples.summary.total }}</b><small>不含已作废</small></div>
        <div class="kpi"><span>已制备待用</span><b>{{ qcSamples.summary.prepared }}</b><small>可被质控引用</small></div>
        <div class="kpi"><span>已使用</span><b>{{ qcSamples.summary.used }}</b><small>已被质控记录引用</small></div>
        <div class="kpi"><span>已作废</span><b>{{ qcSamples.summary.void }}</b><small>作废需写原因</small></div>
      </div>

      <div class="toolbar">
        <input v-model="qcKeyword" class="search" placeholder="搜实物样编号 / 母样编号 / 委托单号" @keyup.enter="loadQcSamples" />
        <div class="seg">
          <button class="chip" :class="{ on: qcStatus === '' }" @click="qcStatus = ''; loadQcSamples()">全部</button>
          <button class="chip" :class="{ on: qcStatus === 'prepared' }" @click="qcStatus = 'prepared'; loadQcSamples()">待用</button>
          <button class="chip" :class="{ on: qcStatus === 'used' }" @click="qcStatus = 'used'; loadQcSamples()">已使用</button>
          <button class="chip" :class="{ on: qcStatus === 'void' }" @click="qcStatus = 'void'; loadQcSamples()">已作废</button>
        </div>
      </div>

      <div class="tbl-wrap">
        <table class="tbl">
          <thead><tr>
            <th style="width: 150px">实物样编号</th><th>类型 / 浓度</th><th>母样</th><th>委托单</th><th style="width: 150px">制备</th><th style="width: 80px">引用</th><th style="width: 80px">状态</th><th style="width: 200px">操作</th>
          </tr></thead>
          <tbody>
            <tr v-for="r in qcSamples?.rows ?? []" :key="r.id" :class="{ gone: r.status === 'void' }">
              <td><span class="mono">{{ r.code }}</span></td>
              <td class="name">{{ r.kindLabel }}<small v-if="r.concentration"> · {{ r.concentration }}{{ r.unit ?? '' }}</small><small v-if="r.itemName"> · {{ r.itemName }}</small></td>
              <td>{{ r.parentCode ? `${r.parentCode} ${r.parentName ?? ''}` : '—' }}</td>
              <td>{{ r.entrustNo }}<small v-if="r.client"> · {{ r.client }}</small></td>
              <td>{{ r.preparedAt }}<small> · {{ r.preparedBy }}</small></td>
              <td>{{ r.usedCount }}</td>
              <td><span class="tag" :class="r.status === 'prepared' ? 'green' : r.status === 'used' ? 'grey' : 'red'">{{ r.statusLabel }}</span><small v-if="r.status === 'void' && r.voidReason"> {{ r.voidReason }}</small></td>
              <td class="ops">
                <button v-if="r.status === 'prepared' && voidingQc !== r.id" class="btn mini danger" :disabled="!canQcSample" @click="voidingQc = r.id">作废</button>
                <template v-if="voidingQc === r.id">
                  <input v-model="voidReason" class="inp sm" placeholder="作废原因（必填）" style="width: 120px" />
                  <button class="btn mini danger" @click="voidQcSample(r)">确认</button>
                  <button class="btn mini ghost" @click="voidingQc = ''">取消</button>
                </template>
              </td>
            </tr>
            <tr v-if="!(qcSamples?.rows ?? []).length"><td colspan="8" class="empty">{{ qcLoading ? '加载中…' : '还没有 QC 实物样，点右上角"制备实物样"' }}</td></tr>
          </tbody>
        </table>
      </div>

      <div v-if="qcFormOpen" class="mask" @click.self="qcFormOpen = false">
        <div class="dlg">
          <header><b>制备 QC 实物样</b><span class="muted sm">编号按编号规则自动生成</span><button class="x" @click="qcFormOpen = false">×</button></header>
          <div class="dlg-body">
            <label>委托单 *
              <select v-model="qcForm.entrustId" class="inp" @change="onQcEntrustChange">
                <option value="">选择委托单</option>
                <option v-for="e in qcEntrusts" :key="e.id" :value="e.id">{{ e.no }} · {{ e.client }}</option>
              </select>
            </label>
            <label>类型 *
              <select v-model="qcForm.kind" class="inp"><option v-for="k in QC_KIND_OPTIONS" :key="k.key" :value="k.key">{{ k.label }}</option></select>
            </label>
            <label>母样{{ qcForm.kind === 'parallel' || qcForm.kind === 'spike' ? ' *' : '' }}
              <select v-model="qcForm.parentSampleId" class="inp" :disabled="!qcForm.entrustId">
                <option value="">无母样</option>
                <option v-for="ps in qcFormSamples" :key="ps.id" :value="ps.id">{{ ps.code }} · {{ ps.name }}</option>
              </select>
            </label>
            <div class="dlg-row">
              <label>浓度 / 含量<input v-model="qcForm.concentration" placeholder="例如 1.00" /></label>
              <label>单位<input v-model="qcForm.unit" placeholder="mg/L" /></label>
            </div>
            <label>制备时间（留空按当前时间）<input v-model="qcForm.preparedAt" type="datetime-local" /></label>
            <label>备注<input v-model="qcForm.note" maxlength="200" placeholder="批次号、有效期等" /></label>
          </div>
          <footer class="dlg-foot">
            <button class="btn ghost" @click="qcFormOpen = false">取消</button>
            <button class="btn primary" :class="{ loading: qcSaving }" :disabled="qcSaving" @click="saveQcSample">制备</button>
          </footer>
        </div>
      </div>
    </template>

    <!-- 标准库 -->
    <template v-else>
      <div class="kpis" v-if="std">
        <div class="kpi"><span>标准总数</span><b>{{ std.summary.total }}</b><small>含已废止</small></div>
        <div class="kpi"><span>在用</span><b>{{ std.summary.on }}</b><small>报告可引用</small></div>
        <div class="kpi"><span>停用</span><b>{{ std.summary.off }}</b><small>保留供回溯</small></div>
        <div class="kpi"><span>已废止</span><b>{{ std.summary.superseded }}</b><small>有废止日期</small></div>
      </div>

      <div class="toolbar">
        <input v-model="keyword" class="search" placeholder="搜标准编号 / 名称" @keyup.enter="loadStd" />
        <div class="seg">
          <button class="chip" :class="{ on: statusFilter === '' }" @click="statusFilter = ''; loadStd()">全部</button>
          <button class="chip" :class="{ on: statusFilter === 'on' }" @click="statusFilter = 'on'; loadStd()">在用</button>
          <button class="chip" :class="{ on: statusFilter === 'off' }" @click="statusFilter = 'off'; loadStd()">停用</button>
        </div>
      </div>

      <div class="tbl-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th style="width: 150px">标准编号</th>
              <th>名称</th>
              <th style="width: 90px">级别</th>
              <th style="width: 76px">版本</th>
              <th style="width: 100px">实施日期</th>
              <th style="width: 100px">废止日期</th>
              <th style="width: 92px">引用</th>
              <th style="width: 78px">状态</th>
              <th style="width: 178px">操作</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="r in std?.rows ?? []" :key="r.id">
              <tr :class="{ gone: r.status !== 'on' }">
                <td><span class="mono">{{ r.code }}</span></td>
                <td class="name">{{ r.name }}</td>
                <td>{{ r.level || '-' }}</td>
                <td>{{ r.version || '-' }}</td>
                <td>{{ r.effectiveDate || '-' }}</td>
                <td>{{ r.supersededDate || '-' }}</td>
                <td>{{ r.methods }} 方法 / {{ r.categories }} 类</td>
                <td><span class="tag" :class="r.status === 'on' ? 'green' : 'grey'">{{ r.status === 'on' ? '在用' : '停用' }}</span></td>
                <td class="ops">
                  <button class="btn mini ghost" @click="expanded = expanded === r.id ? '' : r.id">
                    修改记录{{ r.changeLog.length ? ` ${r.changeLog.length}` : '' }}
                  </button>
                  <button class="btn mini ghost" @click="openStdForm(r)">编辑</button>
                  <button class="btn mini" :class="r.status === 'on' ? 'danger' : 'primary'" @click="toggleStd(r)">{{ r.status === 'on' ? '停用' : '启用' }}</button>
                </td>
              </tr>
              <tr v-if="expanded === r.id" class="log-row">
                <td colspan="9">
                  <div class="log">
                    <div v-for="(c, i) in r.changeLog" :key="i" class="log-item">
                      <span class="muted">{{ c.at }} · {{ c.by }}</span>
                      <span>{{ c.changes.join('；') || '—' }}</span>
                      <em v-if="c.note">备注：{{ c.note }}</em>
                    </div>
                    <div v-if="!r.changeLog.length" class="empty">这条标准还没有改动记录</div>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
        <div v-if="!(std?.rows ?? []).length" class="empty">没有匹配的标准</div>
      </div>
    </template>

    <!-- 录读数 -->
    <div v-if="envForm.open" class="mask" @click.self="envForm.open = false">
      <div class="dlg">
        <header><b>录一条环境读数</b><button class="x" @click="envForm.open = false">×</button></header>
        <div class="dlg-body">
          <label>监测点
            <select v-model="envForm.pointId" class="sel wide">
              <option v-for="p in env?.points ?? []" :key="p.id" :value="p.id">{{ p.name }}（{{ p.code }}）</option>
            </select>
          </label>
          <div class="grid3">
            <label>温度 ℃<input v-model="envForm.temp" type="number" step="0.1" placeholder="22.4" /></label>
            <label>湿度 %RH<input v-model="envForm.humidity" type="number" step="0.1" placeholder="44.5" /></label>
            <label>气压 kPa<input v-model="envForm.pressure" type="number" step="0.01" placeholder="101.3" /></label>
          </div>
          <label>备注<input v-model="envForm.note" placeholder="如：空调故障，已报修 / 手工温湿度计读数" /></label>
          <p class="hint">判定按该点位当前阈值即时算；超标会立刻进报警记录，出报告时一并冻结。</p>
        </div>
        <footer>
          <button class="btn ghost" @click="envForm.open = false">取消</button>
          <button class="btn primary" :class="{ loading: envSaving }" @click="submitEnv">保存读数</button>
        </footer>
      </div>
    </div>

    <!-- 阈值 -->
    <div v-if="pointForm.open" class="mask" @click.self="pointForm.open = false">
      <div class="dlg">
        <header><b>阈值与状态 · {{ pointForm.name }}</b><button class="x" @click="pointForm.open = false">×</button></header>
        <div class="dlg-body">
          <div class="grid2">
            <label>温度下限 ℃<input v-model="pointForm.tempMin" type="number" step="0.1" /></label>
            <label>温度上限 ℃<input v-model="pointForm.tempMax" type="number" step="0.1" /></label>
            <label>湿度下限 %RH<input v-model="pointForm.humMin" type="number" step="1" /></label>
            <label>湿度上限 %RH<input v-model="pointForm.humMax" type="number" step="1" /></label>
          </div>
          <label>点位状态
            <select v-model="pointForm.status" class="sel wide">
              <option value="on">在用</option>
              <option value="off">停用（不再录读数）</option>
            </select>
          </label>
          <p class="hint">改了阈值只影响之后的新读数，历史记录按当时的阈值判定，不会被改写。</p>
        </div>
        <footer>
          <button class="btn ghost" @click="pointForm.open = false">取消</button>
          <button class="btn primary" @click="submitPoint">保存</button>
        </footer>
      </div>
    </div>

    <!-- 编辑标准 -->
    <div v-if="stdForm.open" class="mask" @click.self="stdForm.open = false">
      <div class="dlg">
        <header><b>编辑标准 · {{ stdForm.code }}</b><button class="x" @click="stdForm.open = false">×</button></header>
        <div class="dlg-body">
          <p class="code-line">{{ stdForm.code }}　{{ stdForm.name }}</p>
          <div class="grid2">
            <label>版本<input v-model="stdForm.version" placeholder="2012" /></label>
            <label>级别<input v-model="stdForm.level" placeholder="国家标准 / 行业标准" /></label>
            <label>实施日期<input v-model="stdForm.effectiveDate" placeholder="2016-01-01" /></label>
            <label>废止日期<input v-model="stdForm.supersededDate" placeholder="留空表示仍在用" /></label>
          </div>
          <label>状态
            <select v-model="stdForm.status" class="sel wide">
              <option value="on">在用</option>
              <option value="off">停用</option>
            </select>
          </label>
          <label>变更说明<input v-model="stdForm.note" placeholder="如：被 GB xxx-2024 替代 / 勘误表第 1 号" /></label>
          <p class="hint">保存后会在"修改记录"里留一条：谁、什么时候、改了什么。只追加，不可编辑。</p>
        </div>
        <footer>
          <button class="btn ghost" @click="stdForm.open = false">取消</button>
          <button class="btn primary" @click="submitStd">保存变更</button>
        </footer>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 14px; color: #183750; }
.head { display: flex; align-items: flex-start; gap: 16px; }
.head-copy { flex: 1; min-width: 0; }
.head-copy b { display: block; font-size: 20px; color: #102f49; }
.head-copy p { margin: 5px 0 0; font-size: 12px; color: #506981; line-height: 1.55; }
.head-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.btn { height: 30px; padding: 0 12px; border-radius: 6px; border: 1px solid #c8dcea; background: #fff; color: #126397; font-size: 12px; cursor: pointer; }
.btn:hover { border-color: #38b3e0; color: #0b4f78; }
.btn.primary { background: linear-gradient(180deg, #2b9ed0, #1477a5); border-color: #2aa6d6; color: #f4fcff; }
.btn.ghost { background: #f6fbff; }
.btn.danger { color: #b23b4a; border-color: #ecc6cc; background: #fff6f7; }
.btn.mini { height: 24px; padding: 0 8px; font-size: 11px; }
.btn:disabled, .btn.loading { opacity: .55; pointer-events: none; }
.seg { display: flex; gap: 6px; }
.chip { height: 28px; padding: 0 11px; border-radius: 999px; font-size: 12px; cursor: pointer; background: #f4f9fd; border: 1px solid #d5e5f1; color: #4a6b83; }
.chip.on { background: #e3f1fb; border-color: #38b3e0; color: #0f5f8d; font-weight: 600; }
.chip em { font-style: normal; margin-left: 5px; color: #7a97ad; }
.sel { height: 30px; border-radius: 7px; border: 1px solid #d5e5f1; background: #fff; color: #1c3f58; font-size: 12.5px; padding: 0 9px; color-scheme: light; }
.sel.wide { width: 100%; }
.toast { border-radius: 8px; padding: 9px 12px; font-size: 12.5px; border: 1px solid #b9e0f5; background: #eff9ff; color: #0d5a84; }
.toast.ok { border-color: #bfe3cd; background: #f1fbf5; color: #1f6b45; }
.toast.err { border-color: #f2c9cf; background: #fff5f6; color: #a83242; }
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.kpi { background: #fff; border: 1px solid #dce8f1; border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; box-shadow: 0 2px 6px #12385708; }
.kpi span { font-size: 12px; color: #5b7c93; }
.kpi b { font-size: 24px; color: #10314b; font-weight: 700; line-height: 1.15; }
.kpi b i { font-style: normal; font-size: 13px; color: #8aa3b6; margin-left: 2px; }
.kpi small { font-size: 11px; color: #8aa3b6; }
.kpi.bad { border-color: #f0c3c9; background: #fff8f9; }
.kpi.bad b { color: #c0392b; }
.cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.pcard { text-align: left; background: #fff; border: 1px solid #dce8f1; border-radius: 12px; padding: 13px 14px; display: flex; flex-direction: column; gap: 9px; cursor: pointer; box-shadow: 0 2px 8px #12385708; }
.pcard:hover { border-color: #9fd4ec; }
.pcard.active { border-color: #2aa6d6; box-shadow: 0 0 0 2px #2aa6d622; }
.pcard.alarm { background: #fffafb; border-color: #f0c3c9; }
.pcard.off { opacity: .62; }
.pcard-top { display: flex; align-items: flex-start; gap: 8px; }
.pname { flex: 1; min-width: 0; display: grid; grid-template-columns: auto 1fr; column-gap: 6px; align-items: center; }
.pname b { font-size: 13.5px; color: #14344c; }
.pname small { grid-column: 2; font-size: 11px; color: #8aa3b6; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #9bb3c4; }
.dot.ok { background: #2fa36b; box-shadow: 0 0 0 3px #2fa36b18; }
.dot.danger { background: #d9455f; box-shadow: 0 0 0 3px #d9455f18; }
.dot.idle { background: #a8bccb; }
.pvals { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.pvals div { background: #f7fbfe; border-radius: 8px; padding: 6px 8px; display: flex; align-items: baseline; gap: 3px; }
.pvals b { font-size: 17px; color: #10314b; }
.pvals small { font-size: 10.5px; color: #7d9ab5; }
.pmeta { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; color: #7d9ab5; }
.pfoot { display: flex; justify-content: space-between; font-size: 11.5px; color: #4a6b83; border-top: 1px dashed #e3edf5; padding-top: 8px; }
.pfoot em { font-style: normal; color: #c0392b; }
.link { color: #1477a5; }
.split { display: grid; grid-template-columns: 1.55fr 1fr; gap: 12px; align-items: start; }
.panel { background: #fff; border: 1px solid #dce8f1; border-radius: 12px; padding: 12px 14px; box-shadow: 0 2px 8px #12385708; }
.panel header { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
.panel header b { font-size: 13.5px; color: #14344c; }
.panel header .btn { margin-left: auto; }
.muted { color: #8aa3b6; font-size: 11.5px; }
.chart-box { height: 268px; }
.alarm-list { display: flex; flex-direction: column; gap: 8px; max-height: 300px; overflow: auto; }
.alarm-row { border: 1px solid #f2d2d7; background: #fff8f9; border-radius: 9px; padding: 9px 10px; display: flex; flex-direction: column; gap: 3px; }
.alarm-head { display: flex; align-items: center; gap: 7px; }
.alarm-head b { font-size: 12.5px; color: #7c2232; }
.alarm-head .muted { margin-left: auto; }
.alarm-row p { margin: 0; font-size: 12px; color: #b23b4a; }
.alarm-row small { font-size: 11px; color: #9a7b80; }
.toolbar { display: flex; gap: 10px; align-items: center; }
.search { flex: 1; height: 30px; border-radius: 8px; border: 1px solid #d5e5f1; padding: 0 10px; font-size: 12.5px; color: #1c3f58; background: #fff; }
.tbl-wrap { background: #fff; border: 1px solid #dce8f1; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px #12385708; }
.tbl { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.tbl th { text-align: left; background: #e9f4fb; color: #105686; font-weight: 600; padding: 10px; font-size: 12px; white-space: nowrap; }
.tbl td { padding: 10px; border-top: 1px solid #e6eef5; color: #274b64; vertical-align: middle; }
.tbl tr:hover td { background: #f7fbfe; }
.tbl tr.gone td { color: #8ea3b4; }
.tbl .name { max-width: 380px; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #0f5f8d; }
.ops { display: flex; gap: 5px; }
.tag { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 999px; font-size: 11px; }
.tag.green { background: #e8f7ee; color: #1f7a4d; }
.tag.red { background: #fdecef; color: #b4293f; }
.tag.grey { background: #eef2f5; color: #6b879b; }
.log-row td { background: #fafdff; }
.log { display: flex; flex-direction: column; gap: 6px; padding: 2px 0 4px; }
.log-item { display: flex; gap: 12px; font-size: 12px; color: #33556d; }
.log-item em { font-style: normal; color: #7d9ab5; }
.empty { padding: 22px; text-align: center; color: #8aa3b6; font-size: 12.5px; }
.dlg-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.dlg header .muted { margin-left: auto; margin-right: 12px; }
.dlg-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 16px; border-top: 1px solid #e7eff6; }
.tbl td small { display: block; color: #7d9ab5; font-size: 11px; }
.mask { position: fixed; inset: 0; background: #0a1c2a66; display: flex; align-items: center; justify-content: center; z-index: 60; }
.dlg { width: 520px; max-width: 94vw; background: #fff; border-radius: 12px; box-shadow: 0 18px 48px #0b223366; overflow: hidden; }
.dlg header { display: flex; align-items: center; padding: 13px 16px; border-bottom: 1px solid #e7eff6; }
.dlg header b { font-size: 14px; color: #10314b; flex: 1; }
.dlg header .x { border: 0; background: none; font-size: 20px; color: #7d9ab5; cursor: pointer; }
.dlg-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 11px; font-size: 12.5px; color: #33556d; }
.dlg-body label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: #4a6b83; }
.dlg-body input, .dlg-body select, .dlg-body textarea { height: 30px; border-radius: 7px; border: 1px solid #d5e5f1; padding: 0 9px; font-size: 12.5px; color: #1c3f58; background: #fff; color-scheme: light; font-family: inherit; }
.dlg-body select { height: 32px; padding: 0 30px 0 10px; line-height: normal; appearance: none; -webkit-appearance: none;
  background-image: url("data:image/svg+xml;charset=utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.4 6 6.4l5-5' fill='none' stroke='%236b8ba5' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 10px center; }
.dlg-body select option { color: #1c3f58; background: #fff; }
.dlg-body input:focus, .dlg-body select:focus { outline: 2px solid #cfe4fb; border-color: #7cb3ec; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.hint { margin: 0; font-size: 11.5px; color: #7d9ab5; line-height: 1.5; }
.code-line { margin: 0; font-size: 12.5px; color: #0f5f8d; }
.dlg footer { display: flex; justify-content: flex-end; gap: 8px; padding: 11px 16px; border-top: 1px solid #e7eff6; background: #fbfdff; }
@media (max-width: 1180px) {
  .cards { grid-template-columns: 1fr; }
  .split { grid-template-columns: 1fr; }
  .kpis { grid-template-columns: repeat(2, 1fr); }
}
</style>
