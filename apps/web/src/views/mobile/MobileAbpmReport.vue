<script setup lang="ts">
/**
 * 患者端 · 动态血压监测报告（医师签发版）
 *
 * 与医生端签发结果同源：报告号 RPT20261222007-01、所见与结论都是医师签发时落库的那一份，
 * 曲线上的 24 个读数均值必须等于卡片上的 148/94、151/97、143/88——不然患者一眼就能看出是编的。
 */
const props = defineProps<{ onBack: () => void }>();

import { computed, onMounted, ref } from 'vue';
import { emitMedicalEvent } from './live';

/**
 * 曲线读数由服务端随报告一起下发（report.series），与 PDF 里画的是同一组数；
 * 这里的常量只在接口未返回时兜底，不进 PDF。
 */
const FALLBACK = {
  sys: [151, 150, 148, 144, 140, 136, 161, 165, 155, 149, 146, 144, 148, 152, 154, 150, 146, 148, 152, 154, 148, 144, 133, 142],
  dia: [93, 92, 91, 89, 87, 84, 102, 104, 99, 97, 95, 92, 95, 98, 99, 96, 93, 95, 98, 99, 96, 93, 82, 86],
};

interface AbpmReport {
  reportNo: string;
  issuedAt: string;
  doctor: string;
  impression: string;
  finding: string;
  digest: string;
  series?: { sys: number[]; dia: number[] };
  plan?: string[];
  /** 版本与修订史：报告被改过要留痕，患者手里旧 PDF 与现行版本的差异必须说清楚 */
  status?: 'pending' | 'issued' | 'voided';
  version?: number;
  history?: { version: number; reportNo: string; issuedAt: string; supersededAt: string; reason: string }[];
  voidedAt?: string;
  voidReason?: string;
}

const report = ref<AbpmReport | null>(null);
const voided = computed(() => report.value?.status === 'voided');
const version = computed(() => report.value?.version ?? 1);
/** 只有生效版本才有下载与验真入口：撤回报告的 PDF 服务端会 404，不给按钮更诚实 */
const live = computed(() => !!report.value && !voided.value);
const series = computed(() => report.value?.series ?? FALLBACK);
const DEFAULT_PLAN = [
  '降压方案需覆盖夜间：目前氨氯地平 5 mg 晨服，可评估改为晚间服药或联合用药（由主诊医师决定）。',
  '2 周后复诊，复诊前连续 7 天记录家庭自测血压（早晚各 1 次）。',
  '限盐 < 5 g/d、减重、规律有氧运动；如出现头痛、视物模糊、胸痛须及时就诊。',
];
const plan = computed(() => (report.value?.plan?.length ? report.value.plan : DEFAULT_PLAN));

/** 报告原件下载：与页面同源的 A4 PDF（含二维码），未签发时后端直接 404，不会给出半成品 */
const pdfHref = computed(() =>
  report.value ? `/api/medical/study-report.pdf?no=${encodeURIComponent(report.value.reportNo)}` : '',
);

onMounted(async () => {
  emitMedicalEvent('report', { patient: '李*明', dept: '心血管内科', detail: '查看动态血压监测报告' });
  try {
    const res = await fetch('/api/medical/reports');
    const json = await res.json();
    const hit = (json?.data?.list ?? []).find((r: { studyNo: string }) => r.studyNo === 'ABPM20261222007');
    if (hit && (hit.status === 'issued' || hit.status === 'voided')) report.value = hit;
  } catch {
    /* 离线时用页面内置口径兜底，不影响阅读 */
  }
});

/* ---- 曲线：24 h 轴，夜间（0–6、22–24）加灰底，收缩压与舒张压双线 ---- */
const H = 132;
const PAD_L = 26;
const PAD_R = 8;
const PAD_T = 10;
const PAD_B = 18;
const VW = 360;
const Y_MIN = 70;
const Y_MAX = 175;

const xOf = (h: number) => PAD_L + ((VW - PAD_L - PAD_R) * h) / 23;
const yOf = (v: number) => PAD_T + ((H - PAD_T - PAD_B) * (Y_MAX - v)) / (Y_MAX - Y_MIN);
const pathOf = (arr: number[]) => arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
const sysPath = computed(() => pathOf(series.value.sys));
const diaPath = computed(() => pathOf(series.value.dia));

const ticks = [90, 110, 130, 150, 170];

const bands = [
  { from: 0, to: 6 },
  { from: 22, to: 23.2 },
];

const maxPoint = computed(() => {
  const arr = series.value.sys;
  const h = arr.indexOf(Math.max(...arr));
  return { h, s: arr[h], d: series.value.dia[h] };
});

function group(hex: string) {
  return (hex ?? '').replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
}

const verifyHref = () =>
  `/?view=verify&no=${encodeURIComponent(report.value?.reportNo ?? 'RPT20261222007-01')}&d=${encodeURIComponent(
    (report.value?.digest ?? '').replace(/\s/g, ''),
  )}#/m`;
</script>

<template>
  <div class="bp-page">
    <header class="bp-head">
      <button class="bp-back" @click="props.onBack()">
        <SvgIcon icon="mdi:chevron-left" :size="20" color="#eafcf8" />
      </button>
      <div class="bp-head-txt">
        <b>动态血压监测报告</b>
        <small>心血管内科 · 医师签发报告</small>
      </div>
    </header>

    <div class="bp-status" :class="{ voided }">
      <template v-if="voided">
        <span class="bp-badge void"><SvgIcon icon="mdi:close-octagon-outline" :size="13" color="#fff" />已撤回</span>
        <div>
          <b>{{ report?.reportNo }} 已作废</b>
          <small>{{ report?.voidedAt }} 撤回 · {{ report?.voidReason }}</small>
        </div>
      </template>
      <template v-else-if="report">
        <span class="bp-badge"><SvgIcon icon="mdi:check-decagram" :size="13" color="#fff" />已签发</span>
        <div>
          <b>
            {{ report.reportNo }}
            <i v-if="version > 1" class="bp-ver">第 {{ version }} 版</i>
          </b>
          <small>{{ report.issuedAt }} 出具 · 24 h 有效读数 88/96（92%）</small>
        </div>
      </template>
      <template v-else>
        <span class="bp-badge wait"><SvgIcon icon="mdi:clock-outline" :size="13" color="#fff" />待签发</span>
        <div>
          <b>报告待医师签发</b>
          <small>数据已回传 · 签发后可在消息中心查看</small>
        </div>
      </template>
    </div>

    <section class="bp-card bp-kpi">
      <div class="kpi"><em>24 h 平均</em><b>148<small>/94</small></b></div>
      <div class="kpi"><em>日间</em><b>151<small>/97</small></b></div>
      <div class="kpi"><em>夜间</em><b>143<small>/88</small></b></div>
      <div class="kpi"><em>昼夜下降</em><b>5.3<small>%</small></b></div>
    </section>

    <section class="bp-card">
      <div class="bp-sec">
        <b>24 小时血压趋势</b>
        <small>灰底为夜间时段</small>
      </div>
      <svg class="bp-chart" :viewBox="`0 0 ${VW} ${H}`" role="img" aria-label="24 小时血压曲线">
        <rect
          v-for="(b, i) in bands"
          :key="i"
          :x="xOf(b.from)"
          :y="PAD_T"
          :width="xOf(b.to) - xOf(b.from)"
          :height="H - PAD_T - PAD_B"
          fill="#eef4f5"
        />
        <g v-for="t in ticks" :key="t">
          <line :x1="PAD_L" :x2="VW - PAD_R" :y1="yOf(t)" :y2="yOf(t)" stroke="#e6eef0" stroke-width="1" />
          <text :x="4" :y="yOf(t) + 3" font-size="7" fill="#9db4b7">{{ t }}</text>
        </g>
        <path :d="sysPath" fill="none" stroke="#0f8f86" stroke-width="1.8" stroke-linejoin="round" />
        <path :d="diaPath" fill="none" stroke="#d9822b" stroke-width="1.5" stroke-linejoin="round" stroke-dasharray="3 2" />
        <circle :cx="xOf(maxPoint.h)" :cy="yOf(maxPoint.s)" r="3" fill="#c0392b" />
        <text :x="xOf(maxPoint.h) - 6" :y="yOf(maxPoint.s) - 6" font-size="7.5" fill="#c0392b">
          {{ maxPoint.s }}/{{ maxPoint.d }}
        </text>
        <text
          v-for="h in [0, 6, 12, 18, 23]"
          :key="'x' + h"
          :x="xOf(h)"
          :y="H - 5"
          font-size="7"
          fill="#9db4b7"
          :text-anchor="h === 0 ? 'start' : h === 23 ? 'end' : 'middle'"
        >
          {{ String(h).padStart(2, '0') }}:00
        </text>
      </svg>
      <div class="bp-legend">
        <span><i class="dot teal" />收缩压</span>
        <span><i class="dot amber" />舒张压</span>
        <span class="bp-max">最高 {{ maxPoint.s }}/{{ maxPoint.d }} · 07:42</span>
      </div>
    </section>

    <section class="bp-card">
      <div class="bp-sec"><b>检查所见</b></div>
      <p class="bp-find">
        {{
          report?.finding ??
            '24 h 平均 148/94 mmHg（日间 151/97、夜间 143/88），夜间血压下降率 5.3%，有效读数 92%（88/96），最高 165/104（07:42 起床后 30 min 内），心率均值 78 次/分，未见明显心律失常；全天血压负荷 100%。'
        }}
      </p>
    </section>

    <section class="bp-card bp-imp">
      <div class="bp-sec"><b>检查结论</b><small>{{ voided ? '医师判定 · 已撤回' : '医师判定 · 已签发' }}</small></div>
      <p class="bp-imp-txt">{{ report?.impression ?? '非杓型高血压（夜间下降率 < 10%），全天血压负荷增高' }}</p>
      <ul class="bp-plan">
        <li v-for="(p, i) in plan" :key="i">{{ p }}</li>
      </ul>
    </section>

    <section class="bp-card">
      <div class="bp-sec"><b>检查信息</b><small>设备回传</small></div>
      <div class="bp-info">
        <div><em>检查号</em><b>ABPM20261222007</b></div>
        <div><em>佩戴 / 摘机</em><b>12-21 09:00 · 12-22 09:00（24 h）</b></div>
        <div><em>设备</em><b>动态血压记录仪 ABPM-05（上臂式）</b></div>
        <div><em>测量频次</em><b>日间 30 min / 夜间 60 min，共 96 次</b></div>
        <div><em>有效读数</em><b>88 / 96（92%）</b></div>
        <div><em>记录技师</em><b>赵倩</b></div>
      </div>
    </section>

    <section class="bp-card bp-sign">
      <div>
        <div class="bp-signer"><em>报告医师</em><b>{{ report?.doctor ?? '待签发' }}</b></div>
        <div class="bp-signer"><em>签发时间</em><b>{{ report?.issuedAt ?? '—' }}</b></div>
        <div class="bp-signer"><em>报告摘要</em><b class="mono">{{ report ? group(report.digest) : '—' }}</b></div>
      </div>
      <div class="bp-stamp" :class="{ void: voided }">
        <b>{{ voided ? '已作废' : '心血管内科' }}</b>
        <span>{{ voided ? '不作诊疗依据' : '电子签发' }}</span>
      </div>
    </section>

    <section v-if="report?.history?.length" class="bp-card bp-hist">
      <div class="bp-sec">
        <b>修订记录</b>
        <small>{{ report.history.length }} 次 · 旧版作废留档</small>
      </div>
      <div v-for="h in report.history" :key="h.reportNo" class="bp-hist-row">
        <div class="bp-hist-head">
          <b>{{ h.reportNo }}</b>
          <em>第 {{ h.version }} 版 · 已作废</em>
        </div>
        <small>{{ h.issuedAt }} 出具 · {{ h.supersededAt }} 被本版替代</small>
        <p>{{ h.reason }}</p>
      </div>
      <small class="bp-hist-tip">旧版 PDF 若仍在手机里，扫码查验会显示"已作废"并指向当前版本，不会再判为真实有效。</small>
    </section>

    <p class="bp-note">
      本报告为电子签发报告，可在互联网医院「报告查验」核对摘要真伪；报告内容以本院电子病历存档为准。
    </p>

    <div class="bp-bar">
      <a v-if="live" class="bp-bar-btn solid" :href="pdfHref" :download="`动态血压报告-${report?.reportNo}.pdf`">下载报告</a>
      <span v-else class="bp-bar-btn solid off">下载报告</span>
      <a v-if="live" class="bp-bar-btn ghost" :href="verifyHref()">报告验真</a>
      <span v-else class="bp-bar-btn ghost off">报告验真</span>
      <button class="bp-bar-btn ghost" @click="props.onBack()">返回</button>
    </div>
  </div>
</template>

<style scoped>
.bp-page { min-height: 100vh; background: #f2f7f7; /* 底栏固定：留出按钮 + 安全区，别让修订记录最后一行被压住 */ padding-bottom: 132px; }
.bp-head { display: flex; align-items: center; gap: 8px; padding: 12px 14px 14px; background: linear-gradient(135deg, #0d6f68, #12a294); color: #eafcf8; }
.bp-back { border: 0; background: rgba(255, 255, 255, 0.12); width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.bp-head-txt b { display: block; font-size: 14px; }
.bp-head-txt small { font-size: 9.5px; opacity: 0.78; }

.bp-status { display: flex; align-items: center; gap: 9px; margin: -8px 12px 0; padding: 10px 12px; background: #fff; border-radius: 14px; box-shadow: 0 6px 16px rgba(13, 111, 104, 0.08); }
.bp-badge.wait { background: linear-gradient(90deg, #b98a3c, #d0a052); }
.bp-badge { flex: none; display: inline-flex; align-items: center; gap: 3px; padding: 3px 8px; border-radius: 999px; background: linear-gradient(90deg, #12a294, #0f8f86); color: #fff; font-size: 9.5px; }
.bp-status b { display: block; font-size: 11px; color: #17343c; letter-spacing: 0.3px; }
.bp-status.voided { box-shadow: 0 6px 16px rgba(179, 75, 60, 0.12); }
.bp-badge.void { background: #c0503f; }
.bp-ver { margin-left: 5px; padding: 0 5px; border-radius: 5px; background: #eaf6f4; color: #0d7f8c; font-size: 8.5px; font-style: normal; line-height: 13px; }
.bp-hist-row { padding: 7px 0; border-bottom: 1px dashed #ecf2f2; }
.bp-hist-row:last-of-type { border-bottom: 0; }
.bp-hist-head { display: flex; align-items: center; justify-content: space-between; }
.bp-hist-head b { font-size: 10px; color: #7d8f93; font-weight: 600; text-decoration: line-through; }
.bp-hist-head em { font-size: 8.5px; color: #b3715f; font-style: normal; }
.bp-hist-row small { display: block; margin-top: 2px; font-size: 8.5px; color: #a3b6b9; }
.bp-hist-row p { margin: 4px 0 0; font-size: 9.5px; color: #6f878c; line-height: 1.55; }
.bp-hist-tip { display: block; margin-top: 8px; padding-top: 7px; border-top: 1px solid #eef4f4; font-size: 8.5px; color: #9db0b3; line-height: 1.55; }
.bp-status small { font-size: 9px; color: #8aa3a8; }

.bp-card { margin: 10px 12px 0; padding: 12px 13px; background: #fff; border-radius: 14px; box-shadow: 0 2px 10px rgba(13, 111, 104, 0.05); }
.bp-kpi { display: flex; justify-content: space-between; gap: 6px; }
.kpi { flex: 1; text-align: center; }
.kpi em { display: block; font-style: normal; font-size: 9px; color: #8aa3a8; margin-bottom: 3px; }
.kpi b { font-size: 16px; color: #14343a; font-weight: 650; letter-spacing: -0.3px; }
.kpi b small { font-size: 10px; color: #7d969b; font-weight: 500; }

.bp-sec { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 8px; }
.bp-sec b { font-size: 11.5px; color: #0d6f68; }
.bp-sec small { font-size: 8.5px; color: #a2b6b9; }
.bp-chart { width: 100%; height: auto; display: block; }
.bp-legend { display: flex; align-items: center; gap: 12px; margin-top: 4px; font-size: 8.5px; color: #7d969b; }
.bp-legend .dot { display: inline-block; width: 8px; height: 2px; margin-right: 3px; vertical-align: middle; border-radius: 2px; }
.dot.teal { background: #0f8f86; }
.dot.amber { background: #d9822b; }
.bp-max { margin-left: auto; color: #c0392b; }

.bp-info { display: grid; gap: 5px; }
.bp-info > div { display: flex; align-items: baseline; gap: 8px; }
.bp-info em { flex: none; width: 68px; font-style: normal; font-size: 8.5px; color: #93aaae; }
.bp-info b { font-size: 10px; font-weight: 500; color: #33545a; }
.bp-find { margin: 0; font-size: 10.5px; line-height: 1.85; color: #33545a; }
.bp-imp { border-left: 3px solid #12a294; }
.bp-imp-txt { margin: 0 0 8px; font-size: 11.5px; color: #14343a; font-weight: 600; line-height: 1.6; }
.bp-plan { margin: 0; padding-left: 15px; }
.bp-plan li { font-size: 10px; line-height: 1.8; color: #5b7c81; }

.bp-sign { display: flex; align-items: center; gap: 10px; }
.bp-sign > div:first-child { flex: 1; min-width: 0; }
.bp-signer { display: flex; align-items: baseline; gap: 6px; padding: 2px 0; }
.bp-signer em { font-style: normal; flex: none; width: 54px; font-size: 8.5px; color: #93aaae; }
.bp-signer b { font-size: 10.5px; color: #24474d; font-weight: 500; }
.bp-signer b.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.4px; font-size: 10px; }
.bp-stamp { flex: none; width: 66px; height: 66px; border-radius: 50%; border: 1.5px solid rgba(201, 63, 63, 0.55); color: rgba(197, 56, 56, 0.85); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; transform: rotate(-8deg); }
.bp-stamp.void { border-color: rgba(120, 132, 136, 0.6); color: rgba(110, 122, 126, 0.9); }
.bp-stamp.void b { font-size: 10px; letter-spacing: 0.5px; }
.bp-stamp b { font-size: 8.5px; font-weight: 600; }
.bp-stamp span { font-size: 6.5px; }

.bp-note { margin: 10px 14px 0; font-size: 8.5px; line-height: 1.7; color: #a2b6b9; }

.bp-bar { position: fixed; left: 50%; bottom: 0; transform: translateX(-50%); width: 100%; max-width: 430px; display: flex; gap: 8px; padding: 8px 12px calc(8px + env(safe-area-inset-bottom)); background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(8px); border-top: 1px solid #eaf1f2; box-sizing: border-box; }
.bp-bar-btn { flex: 1; height: 36px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; font-size: 12px; cursor: pointer; text-decoration: none; }
.bp-bar-btn.ghost { border: 1px solid #cfe6e4; background: #fff; color: #0d6f68; }
.bp-bar-btn.off { opacity: 0.45; cursor: not-allowed; }
.bp-bar-btn.solid { border: 0; background: linear-gradient(90deg, #0fa3a3, #12b3a8); color: #fff; }
</style>
