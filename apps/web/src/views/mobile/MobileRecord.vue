<script setup lang="ts">
/**
 * 患者端 · 健康档案
 * 业务语义：把"每次就诊的碎片"收成一条纵向档案——
 * 上面是能看趋势的慢病指标，中间是就诊足迹时间轴，下面是在吃的药。
 * 医生接诊前先看这一页，比问十个问题都准。
 */
import { computed, ref } from 'vue';

defineProps<{ onBack: () => void }>();

type MetricKey = 'bp' | 'glu' | 'weight';
interface Metric {
  key: MetricKey;
  label: string;
  unit: string;
  current: string;
  status: '正常高值' | '偏高' | '正常' | '达标' | '超重';
  tone: 'warn' | 'ok';
  goal: string;
  span: string;
  series: { t: string; v: number }[];
  range: [number, number];
  refLine?: number;
}

const metrics: Metric[] = [
  {
    key: 'bp',
    label: '血压',
    unit: 'mmHg',
    current: '139 / 86',
    status: '正常高值',
    tone: 'warn',
    goal: '目标 <140/90',
    span: '近 14 天 · 7 次',
    series: [
      { t: '12-05', v: 152 },
      { t: '12-07', v: 146 },
      { t: '12-09', v: 148 },
      { t: '12-11', v: 143 },
      { t: '12-13', v: 141 },
      { t: '12-15', v: 137 },
      { t: '12-17', v: 139 },
    ],
    range: [132, 158],
    refLine: 140,
  },
  {
    key: 'glu',
    label: '空腹血糖',
    unit: 'mmol/L',
    current: '5.8',
    status: '正常',
    tone: 'ok',
    goal: '目标 4.4–7.0',
    span: '近 3 个月 · 5 次',
    series: [
      { t: '09', v: 6.4 },
      { t: '10', v: 5.9 },
      { t: '11', v: 6.1 },
      { t: '12-05', v: 5.8 },
      { t: '12-16', v: 5.8 },
    ],
    range: [4.0, 7.5],
    refLine: 7.0,
  },
  {
    key: 'weight',
    label: '体重',
    unit: 'kg',
    current: '83.2',
    status: '超重',
    tone: 'warn',
    goal: '目标 ≤ 76（BMI 24）',
    span: '近 6 个月 · 6 次',
    series: [
      { t: '07', v: 86.5 },
      { t: '08', v: 85.8 },
      { t: '09', v: 85.0 },
      { t: '10', v: 84.4 },
      { t: '11', v: 83.8 },
      { t: '12', v: 83.2 },
    ],
    range: [74, 89],
    refLine: 76,
  },
];

const active = ref<MetricKey>('bp');
const cur = computed(() => metrics.find((m) => m.key === active.value)!);

/** 折线坐标：视口 320×110，留 8px 内边距 */
const pts = computed(() => {
  const m = cur.value;
  const n = m.series.length;
  const [lo, hi] = m.range;
  const w = 300;
  const h = 84;
  return m.series.map((p, i) => {
    const x = 10 + (i * w) / (n - 1);
    const y = 8 + h - ((p.v - lo) / (hi - lo)) * h;
    return { x, y, ...p };
  });
});
const line = computed(() => pts.value.map((p) => `${p.x},${p.y}`).join(' '));
const refY = computed(() => {
  const m = cur.value;
  if (!m.refLine) return null;
  const [lo, hi] = m.range;
  return 8 + 84 - ((m.refLine - lo) / (hi - lo)) * 84;
});
const avg = computed(() => {
  const m = cur.value;
  return (m.series.reduce((s, p) => s + p.v, 0) / m.series.length).toFixed(1);
});

const visits = [
  {
    date: '12-18',
    y: '2026',
    dept: '心血管内科 · 张医生',
    title: '门诊复诊 · 血压控制评估',
    tail: '今日 12:06 缴费 212.60 元，心电图待做',
    tone: 'now',
    diag: '原发性高血压 2 级（中危）',
  },
  {
    date: '11-20',
    y: '2026',
    dept: '检验科',
    title: '血常规 + 血生化 12 项',
    tail: '白细胞 11.2 ↑、同型半胱氨酸 13.5 ↑，AI 已解读',
    tone: 'lab',
  },
  {
    date: '10-12',
    y: '2026',
    dept: '影像科 · 胸部 CT',
    title: '肺结节随访（右肺上叶 6.2mm）',
    tail: 'Lung-RADS 3，建议 3 个月后复查',
    tone: 'img',
  },
  { date: '08-05', y: '2026', dept: '内分泌科', title: '糖耐量异常随访', tail: '空腹 6.1，生活方式干预 3 个月', tone: 'lab' },
  { date: '03-22', y: '2026', dept: '体检中心', title: '年度健康体检', tail: 'BMI 26.2、脂肪肝（轻度）', tone: 'lab' },
];

const meds = [
  { name: '苯磺酸氨氯地平片', spec: '5mg × 28 片', dose: '每日 1 次 · 每次 1 片', since: '2025-03 起', state: '在用', tone: 'on' },
  { name: '阿托伐他汀钙片', spec: '20mg × 7 片', dose: '每晚 1 次 · 每次 1 片', since: '2026-11 起', state: '在用', tone: 'on' },
  { name: '阿司匹林肠溶片', spec: '100mg × 30 片', dose: '每日 1 次', since: '2026-11 停用', state: '已停用', tone: 'off' },
];

const alerts = [
  { k: '同型半胱氨酸', v: '13.5 μmol/L', tip: '偏高 · 建议补叶酸 + B6/B12', tone: 'warn' },
  { k: '过敏史', v: '青霉素', tip: '已标注，开方自动拦截', tone: 'warn' },
  { k: '血型', v: 'A 型 Rh(+)', tip: '2026-03 体检确认', tone: 'ok' },
];
</script>

<template>
  <div class="rc">
    <header class="rc-head">
      <div class="rc-nav">
        <span class="rc-back" @click="onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <b>健康档案</b>
        <span class="rc-share"><SvgIcon icon="mdi:share-variant-outline" :size="17" color="#fff" /></span>
      </div>
      <div class="rc-id">
        <span class="rc-av">李</span>
        <div>
          <b>李 * 明 <i>男 · 42 岁</i></b>
          <small>就诊卡 6201 8823 4471 · 档案更新至 12-18</small>
        </div>
      </div>
      <div class="rc-meta">
        <span><b>5</b><small>就诊记录</small></span>
        <span><b>3</b><small>在用药物</small></span>
        <span><b>2</b><small>异常指标</small></span>
        <span><b>4</b><small>报告</small></span>
      </div>
    </header>

    <section class="rc-card">
      <div class="rc-sec">
        <b>慢病指标趋势</b>
        <small>近 14 天自我监测 · 复诊前自动同步医生</small>
      </div>
      <div class="rc-tabs">
        <span v-for="m in metrics" :key="m.key" :class="{ on: active === m.key }" @click="active = m.key">{{ m.label }}</span>
      </div>

      <div class="rc-now">
        <div>
          <b :class="cur.tone">{{ cur.current }}</b>
          <em>{{ cur.unit }}</em>
        </div>
        <div class="rc-now-r">
          <span class="rc-badge" :class="cur.tone">{{ cur.status }}</span>
          <small>{{ cur.goal }}</small>
        </div>
      </div>

      <div class="rc-chart">
        <svg viewBox="0 0 320 120" width="100%" preserveAspectRatio="none">
          <line v-for="i in 3" :key="i" :x1="10" :x2="310" :y1="8 + (i - 1) * 42" :y2="8 + (i - 1) * 42" stroke="#eef3f4" stroke-width="1" />
          <line v-if="refY" :x1="10" :x2="310" :y1="refY" :y2="refY" stroke="#e9b04a" stroke-width="1" stroke-dasharray="4 3" />
          <text v-if="refY" x="14" :y="refY - 3" font-size="7" fill="#c99a36" text-anchor="start">目标</text>
          <polyline :points="line" fill="none" stroke="#14a8a0" stroke-width="2" stroke-linejoin="round" />
          <g v-for="(p, i) in pts" :key="i">
            <circle :cx="p.x" :cy="p.y" r="3" fill="#fff" stroke="#14a8a0" stroke-width="1.6" />
            <text :x="p.x" y="113" font-size="7.5" fill="#94a3ae" text-anchor="middle">{{ p.t }}</text>
          </g>
        </svg>
      </div>
      <div class="rc-chart-foot">
        <span>均值 <b>{{ avg }}</b> {{ cur.unit }}</span>
        <span>{{ cur.span }}</span>
        <span class="rc-hint">手动 + 蓝牙设备同步</span>
      </div>
    </section>

    <section class="rc-card">
      <div class="rc-sec">
        <b>需要盯住的指标</b>
        <small>来自最近一次检验 / 体检</small>
      </div>
      <div v-for="a in alerts" :key="a.k" class="rc-alert" :class="a.tone">
        <div>
          <b>{{ a.k }}</b>
          <small>{{ a.tip }}</small>
        </div>
        <span>{{ a.v }}</span>
      </div>
    </section>

    <section class="rc-card">
      <div class="rc-sec">
        <b>就诊足迹</b>
        <small>按时间倒序 · 可点开原报告</small>
      </div>
      <div class="rc-tl">
        <div v-for="v in visits" :key="v.date + v.title" class="rc-visit" :class="v.tone">
          <div class="rc-when">
            <b>{{ v.date }}</b>
            <small>{{ v.y }}</small>
          </div>
          <div class="rc-dot"></div>
          <div class="rc-visit-main">
            <b>{{ v.title }}</b>
            <small>{{ v.dept }}</small>
            <p v-if="v.diag" class="rc-diag">{{ v.diag }}</p>
            <p class="rc-tail">{{ v.tail }}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="rc-card">
      <div class="rc-sec">
        <b>长期用药</b>
        <small>与处方、续方记录同源</small>
      </div>
      <div v-for="m in meds" :key="m.name" class="rc-med" :class="m.tone">
        <span class="rc-pill"><SvgIcon icon="mdi:pill" :size="15" :color="m.tone === 'on' ? '#0b8f96' : '#9aa6b2'" /></span>
        <div>
          <b>{{ m.name }}</b>
          <small>{{ m.spec }} · {{ m.dose }}</small>
          <em>{{ m.since }}</em>
        </div>
        <span class="rc-state" :class="m.tone">{{ m.state }}</span>
      </div>
      <p class="rc-note">用药调整须由医生开具新处方，本页仅作记录，不提供购药入口。</p>
    </section>

    <div class="rc-actions">
      <button type="button" class="ghost" @click="onBack">返回</button>
      <button type="button" class="primary">授权医生调阅</button>
    </div>
  </div>
</template>

<style scoped>
.rc {
  width: 100%;
  max-width: 430px;
  min-height: 100vh;
  margin: 0 auto;
  box-sizing: border-box;
  background: #f2f6f7;
  color: #17202b;
  overflow-x: hidden;
}
.rc-head {
  padding: 8px 14px 14px;
  background: linear-gradient(155deg, #0b6f7d, #14a89f);
  color: #fff;
}
.rc-nav {
  display: flex;
  align-items: center;
  gap: 6px;
}
.rc-back {
  width: 24px;
  display: flex;
  justify-content: center;
  cursor: pointer;
}
.rc-nav b {
  flex: 1;
  font-size: 16px;
}
.rc-share {
  width: 24px;
  display: flex;
  justify-content: center;
  cursor: pointer;
}
.rc-id {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: 8px;
}
.rc-av {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.22);
  border: 1px solid rgba(255, 255, 255, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  font-weight: 600;
}
.rc-id b {
  font-size: 14px;
}
.rc-id i {
  font-style: normal;
  font-size: 10.5px;
  opacity: 0.8;
  margin-left: 4px;
}
.rc-id small {
  display: block;
  margin-top: 3px;
  font-size: 10px;
  opacity: 0.85;
}
.rc-meta {
  display: flex;
  margin-top: 12px;
  padding: 8px 0 0;
  border-top: 1px solid rgba(255, 255, 255, 0.18);
}
.rc-meta span {
  flex: 1;
  text-align: center;
}
.rc-meta b {
  display: block;
  font-size: 15px;
  line-height: 1.2;
}
.rc-meta small {
  display: block;
  margin-top: 2px;
  font-size: 9.5px;
  opacity: 0.82;
}
.rc-card {
  margin: 10px 14px 0;
  padding: 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
}
.rc-sec {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.rc-sec b {
  font-size: 13.5px;
}
.rc-sec small {
  font-size: 9.5px;
  color: #8b97a4;
  text-align: right;
}
.rc-tabs {
  display: flex;
  gap: 6px;
  margin-top: 10px;
}
.rc-tabs span {
  flex: 1;
  padding: 6px 0;
  text-align: center;
  font-size: 11.5px;
  color: #5c6d76;
  background: #f3f7f8;
  border-radius: 7px;
  cursor: pointer;
}
.rc-tabs span.on {
  background: #e3f4f3;
  color: #0b7f86;
  font-weight: 600;
}
.rc-now {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-top: 10px;
}
.rc-now b {
  font-size: 24px;
  font-weight: 700;
  line-height: 1;
}
.rc-now b.warn {
  color: #c0261a;
}
.rc-now b.ok {
  color: #14855b;
}
.rc-now em {
  font-style: normal;
  font-size: 10px;
  color: #8b97a4;
  margin-left: 4px;
}
.rc-now-r {
  text-align: right;
}
.rc-badge {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 9.5px;
}
.rc-badge.warn {
  background: #fdecea;
  color: #c0261a;
}
.rc-badge.ok {
  background: #e8f6ef;
  color: #14855b;
}
.rc-now-r small {
  display: block;
  margin-top: 3px;
  font-size: 9.5px;
  color: #8b97a4;
}
.rc-chart {
  margin-top: 6px;
}
.rc-chart svg {
  display: block;
  height: 112px;
}
.rc-chart-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 9.5px;
  color: #8b97a4;
}
.rc-chart-foot b {
  color: #0b7f86;
  font-size: 11px;
}
.rc-hint {
  color: #a9b4bd;
}
.rc-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px dashed #e8eff1;
}
.rc-alert:last-child {
  border-bottom: none;
  padding-bottom: 2px;
}
.rc-alert b {
  font-size: 12px;
}
.rc-alert small {
  display: block;
  margin-top: 2px;
  font-size: 9.5px;
  color: #8b97a4;
}
.rc-alert span {
  flex: 0 0 auto;
  font-size: 12.5px;
  font-weight: 600;
}
.rc-alert.warn span {
  color: #c0261a;
}
.rc-alert.ok span {
  color: #14855b;
}
.rc-tl {
  margin-top: 4px;
  display: flex;
  flex-direction: column;
}
.rc-visit {
  display: flex;
  gap: 8px;
  padding: 7px 0;
}
.rc-when {
  flex: 0 0 44px;
  text-align: right;
}
.rc-when b {
  display: block;
  font-size: 11.5px;
  color: #37474f;
}
.rc-when small {
  display: block;
  font-size: 8.5px;
  color: #a9b4bd;
}
.rc-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  margin-top: 6px;
  border-radius: 50%;
  background: #cfdde0;
  position: relative;
}
.rc-visit.now .rc-dot {
  background: #14a8a0;
  box-shadow: 0 0 0 3px rgba(20, 168, 160, 0.16);
}
.rc-visit.img .rc-dot {
  background: #2e8bea;
}
.rc-visit-main {
  flex: 1;
  min-width: 0;
  padding-bottom: 6px;
  border-bottom: 1px dashed #eef3f4;
}
.rc-visit:last-child .rc-visit-main {
  border-bottom: none;
}
.rc-visit-main b {
  display: block;
  font-size: 12.5px;
}
.rc-visit-main small {
  display: block;
  margin-top: 2px;
  font-size: 9.5px;
  color: #8b97a4;
}
.rc-diag {
  display: inline-block;
  margin: 4px 0 0;
  padding: 1px 6px;
  border-radius: 4px;
  background: #fdf1e5;
  color: #b4761a;
  font-size: 9.5px;
}
.rc-tail {
  margin: 4px 0 0;
  font-size: 9.5px;
  line-height: 1.5;
  color: #6d7d86;
}
.rc-med {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px dashed #e8eff1;
}
.rc-med:last-of-type {
  border-bottom: none;
}
.rc-pill {
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: #eff7f7;
  display: flex;
  align-items: center;
  justify-content: center;
}
.rc-med div {
  flex: 1;
  min-width: 0;
}
.rc-med b {
  display: block;
  font-size: 12.5px;
}
.rc-med small {
  display: block;
  margin-top: 2px;
  font-size: 9.5px;
  color: #8b97a4;
}
.rc-med em {
  display: block;
  margin-top: 2px;
  font-style: normal;
  font-size: 9px;
  color: #a9b4bd;
}
.rc-med.off b {
  color: #8b97a4;
  text-decoration: line-through;
}
.rc-state {
  flex: 0 0 auto;
  font-size: 9.5px;
  padding: 2px 6px;
  border-radius: 4px;
}
.rc-state.on {
  background: #e8f6ef;
  color: #14855b;
}
.rc-state.off {
  background: #f0f3f5;
  color: #9aa6b2;
}
.rc-note {
  margin: 6px 0 0;
  font-size: 9.5px;
  line-height: 1.6;
  color: #a9b4bd;
}
.rc-actions {
  display: flex;
  gap: 9px;
  margin: 12px 14px 20px;
}
.rc-actions button {
  flex: 1;
  padding: 11px 0;
  border-radius: 9px;
  font-size: 13px;
  cursor: pointer;
}
.rc-actions .ghost {
  border: 1px solid #dbe7ea;
  background: #fff;
  color: #58696f;
}
.rc-actions .primary {
  border: none;
  background: linear-gradient(135deg, #14a8a0, #0b6f7d);
  color: #fff;
  font-weight: 600;
}
</style>
