<script setup lang="ts">
/**
 * 患者端 · 影像 AI 初筛（胸部 CT）
 * 对标小荷健康 / 联影智能：原始影像 + AI 病灶标注 + 结构化结论 + 历史对比 + 随访建议
 * 阅片能力：多序列（平扫 / 增强双期）切换、窗宽窗位预设、按层滑动浏览、随访体积与倍增时间
 */
const props = defineProps<{ onBack: () => void; onOpen?: (view: 'register' | 'imreport') => void }>();

import { computed, onMounted, onUnmounted, ref } from 'vue';
import { emitMedicalEvent } from './live';
onMounted(() => emitMedicalEvent('report', { patient: '李*明', dept: '影像科', detail: '打开胸部 CT 影像 AI 初筛' }));

/** 病灶标注（按影像百分比定位，便于随容器缩放） */
const lesion = { x: 24.1, y: 40.5, size: 4.6 };

const exam = {
  no: 'CT20261218026',
  at: '2026-12-18 10:26',
  device: 'SOMATOM go.Top 64 排',
  thick: 1,
  layers: 64,
  dose: 'CTDIvol 3.2 mGy · 有效剂量 1.7 mSv',
  contrast: '平扫未用对比剂；增强静脉期碘普罗胺 80 mL',
};

/** 同一次检查的三个序列：平扫 + 增强双期，层厚与层数一致，差别在重建算法与对比剂 */
const seqs = [
  { key: 'plain', label: '平扫', note: '标准算法 · 10:26', filter: 'brightness(1)' },
  { key: 'art', label: '增强·动脉期', note: '碘剂 35 s · 10:41', filter: 'brightness(1.06) contrast(1.12) saturate(0.85)' },
  { key: 'ven', label: '增强·静脉期', note: '碘剂 70 s · 10:46', filter: 'brightness(1.12) contrast(1.22) saturate(0.72)' },
] as const;
const activeSeq = ref<'plain' | 'art' | 'ven'>('plain');
const curSeq = computed(() => seqs.find((s) => s.key === activeSeq.value)!);

/** 窗宽窗位预设：肺窗看磨玻璃、纵隔窗看血管与淋巴结、骨窗看骨质破坏 */
const wins = [
  { key: 'lung', label: '肺窗', ww: 1500, wl: -600, filter: 'none' },
  { key: 'medi', label: '纵隔窗', ww: 350, wl: 40, filter: 'brightness(1.02) contrast(1.62) saturate(0.95)' },
  { key: 'bone', label: '骨窗', ww: 2000, wl: 400, filter: 'brightness(0.72) contrast(2.6) saturate(0.35)' },
] as const;
const activeWin = ref<'lung' | 'medi' | 'bone'>('lung');
const curWin = computed(() => wins.find((w) => w.key === activeWin.value)!);

/** 磨玻璃病灶只在肺窗可见，切到纵隔窗 / 骨窗时给说明，而不是继续画框 */
const showLesion = computed(() => activeWin.value === 'lung');
const stageFilter = computed(() => {
  const f = [curSeq.value.filter, curWin.value.filter].filter((v) => v && v !== 'none');
  return f.length ? f.join(' ') : 'none';
});

/** 层号 1–64 连续可滑，缩略图只展示当前层邻近 5 层 */
const slice = ref(26);
const slices = computed(() =>
  [-2, -1, 0, 1, 2].map((d) => {
    const no = Math.min(exam.layers, Math.max(1, slice.value + d));
    return { no, bright: 1 - Math.abs(d) * 0.09, zoom: 1 + Math.abs(d) * 0.05 };
  }),
);

const findings = [
  { k: '位置', v: '右肺上叶尖段（S1）' },
  { k: '长径', v: '6.2 mm（层厚 1 mm 薄层测量）' },
  { k: '短径', v: '5.4 mm' },
  { k: '体积', v: '106.9 mm³（AI 三维勾画）' },
  { k: '密度', v: '纯磨玻璃，平均 CT 值 −612 HU' },
  { k: '边缘', v: '边界清，无分叶、无毛刺、无胸膜牵拉' },
];

/** 随访两点：体积与随访间隔由三维勾画换算，切换基线后全部重算 */
const NOW = { date: '2026-12-18', long: 6.2, short: 5.4, vol: 106.9, img: '/medical/ct-lung-gw.png' };

/** 历次影像基线：选哪一次，间隔、体积变化与倍增时间都跟着变 */
const history = [
  { key: 'h1', date: '2026-03-12', no: 'CT20260312114', long: 6.1, short: 5.2, vol: 101.3, days: 281, img: '/medical/ct-lung-prior.png', note: '本院 CT 平扫 · 薄层 1 mm' },
  { key: 'h2', date: '2025-06-20', no: 'CT20250620087', long: 5.8, short: 4.9, vol: 86.4, days: 546, img: '/medical/ct-lung-prior2.png', note: '本院 CT 平扫 · 薄层 1 mm' },
];
const baseIdx = ref(0);
const base = computed(() => history[baseIdx.value]);

/** 与所选基线的差值 + 体积倍增时间（VDT = ln2 / ln(V1/V0) × 间隔天数） */
const cmp = computed(() => {
  const b = base.value;
  const dLong = Math.round((NOW.long - b.long) * 10) / 10;
  const volPct = Math.round((NOW.vol / b.vol - 1) * 1000) / 10;
  const vdtDays = Math.round((Math.log(2) / Math.log(NOW.vol / b.vol)) * b.days);
  return {
    dLong: dLong > 0 ? `+${dLong.toFixed(1)}` : dLong.toFixed(1),
    volPct: volPct > 0 ? `+${volPct.toFixed(1)}` : volPct.toFixed(1),
    months: Math.round(b.days / 30.4),
    vdtDays,
    vdtYears: (vdtDays / 365).toFixed(1),
    indolent: vdtDays > 400,
  };
});

/** 柱状图：基线 + 本次，按 8 mm 报警线归一 */
const trendMax = 8;
const trend = computed(() => [
  { d: base.value.date, mm: base.value.long, now: false },
  { d: NOW.date, mm: NOW.long, now: true },
]);

/** 对比方式：并排 / 擦除（拖动分割线逐层看变化） */
const cmpMode = ref<'side' | 'wipe'>('side');
const wipe = ref(50);
let wipeRect: DOMRect | null = null;
function setWipe(clientX: number) {
  if (!wipeRect || !wipeRect.width) return;
  const p = ((clientX - wipeRect.left) / wipeRect.width) * 100;
  wipe.value = Math.min(97, Math.max(3, Math.round(p)));
}
function wipeDown(e: PointerEvent) {
  wipeRect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  setWipe(e.clientX);
  window.addEventListener('pointermove', wipeMove);
  window.addEventListener('pointerup', wipeUp, { once: true });
}
function wipeMove(e: PointerEvent) {
  setWipe(e.clientX);
}
function wipeUp() {
  window.removeEventListener('pointermove', wipeMove);
  wipeRect = null;
}
onUnmounted(() => window.removeEventListener('pointermove', wipeMove));

/** 病灶所在的 5 层（薄层 1 mm 上磨玻璃跨 24–28 层），缩略图与 HUD 同步标记 */
const LESION_FROM = 24;
const LESION_TO = 28;
const onLesionSlice = computed(() => slice.value >= LESION_FROM && slice.value <= LESION_TO);
</script>

<template>
  <div class="im-page">
    <header class="im-head">
      <div class="im-nav">
        <span class="im-back" @click="onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <div class="im-nav-title">
          <b>影像 AI 初筛</b>
          <small>胸部 CT · {{ curSeq.label }} · {{ curWin.label }} · 12 月 18 日 10:26</small>
        </div>
        <span class="im-nav-ic"><SvgIcon icon="mdi:cloud-download-outline" :size="18" color="#fff" /></span>
      </div>
      <div class="im-patient">
        <span class="im-avatar">李</span>
        <div class="im-pinfo">
          <b>李 * 明 <i>男 · 42 岁</i></b>
          <small>检查号 {{ exam.no }} · {{ exam.layers }} 层 · 层厚 {{ exam.thick }} mm</small>
        </div>
        <span class="im-ai-chip"><SvgIcon icon="mdi:robot-outline" :size="13" color="#0d6f68" />AI 已阅片</span>
      </div>
    </header>

    <div class="im-rpt" @click="props.onOpen?.('imreport')">
      <span class="im-rpt-ic"><SvgIcon icon="mdi:file-certificate-outline" :size="15" color="#0d6f68" /></span>
      <div class="im-rpt-txt">
        <b>影像诊断报告 · 已签发</b>
        <small>2026-12-18 11:05 · 张建国 主任医师 · RPT20261218026-01</small>
      </div>
      <span class="im-rpt-go">查看报告<SvgIcon icon="mdi:chevron-right" :size="14" color="#0d6f68" /></span>
    </div>

    <section class="im-card im-viewer">
      <div class="im-viewer-top">
        <b>{{ showLesion ? 'AI 标注 · 1 处可疑病灶' : '当前窗位未见确切实性病灶' }}</b>
        <small>{{ showLesion ? '置信度 92%' : '磨玻璃需切回肺窗观察' }}</small>
      </div>

      <div class="im-stage">
        <img class="im-ct" src="/medical/ct-lung-gw.png" alt="胸部 CT 轴位" :style="{ filter: stageFilter }" />
        <div
          v-if="showLesion"
          class="im-box"
          :style="{
            left: `${lesion.x - lesion.size / 2}%`,
            top: `${lesion.y - lesion.size / 2}%`,
            width: `${lesion.size}%`,
            height: `${lesion.size}%`,
          }"
        >
          <i class="im-corner tl" /><i class="im-corner tr" /><i class="im-corner bl" /><i class="im-corner br" />
          <span class="im-cross-h" /><span class="im-cross-v" />
        </div>
        <span
          v-if="showLesion"
          class="im-callout"
          :style="{ left: `${lesion.x + lesion.size / 2 + 1.5}%`, top: `${lesion.y - lesion.size}%` }"
        >
          磨玻璃结节 6.2 mm
        </span>
        <div class="im-hud">
          <span>窗宽 {{ curWin.ww }} / 窗位 {{ curWin.wl }}</span>
          <span>
            <i v-if="onLesionSlice && showLesion" class="im-hud-dot" />
            层 {{ slice }}/{{ exam.layers }} · {{ exam.thick }} mm
          </span>
        </div>
      </div>

      <div class="im-wins">
        <button
          v-for="w in wins"
          :key="w.key"
          class="im-win"
          :class="{ on: activeWin === w.key }"
          @click="activeWin = w.key"
        >
          <b>{{ w.label }}</b>
          <small>{{ w.ww }} / {{ w.wl }}</small>
        </button>
      </div>

      <div class="im-seqs">
        <button
          v-for="s in seqs"
          :key="s.key"
          class="im-seq"
          :class="{ on: activeSeq === s.key }"
          @click="activeSeq = s.key"
        >
          <b>{{ s.label }}</b>
          <small>{{ s.note }}</small>
        </button>
      </div>

      <div class="im-slider">
        <span class="im-slider-ic"><SvgIcon icon="mdi:layers-triple-outline" :size="14" color="#0d6f68" /></span>
        <input v-model.number="slice" type="range" min="1" :max="exam.layers" step="1" aria-label="层面" />
        <b>{{ slice }}</b>
      </div>

      <div class="im-slices">
        <button
          v-for="s in slices"
          :key="s.no"
          class="im-slice"
          :class="{ on: slice === s.no }"
          @click="slice = s.no"
        >
          <img
            src="/medical/ct-lung-gw.png"
            :style="{ filter: `brightness(${s.bright})`, transform: `scale(${s.zoom})` }"
            alt=""
          />
          <i v-if="s.no >= LESION_FROM && s.no <= LESION_TO" class="im-slice-dot" />
          <small>#{{ s.no }}</small>
        </button>
        <div class="im-slice-more">
          <b>{{ exam.layers }}</b>
          <small>层</small>
        </div>
      </div>
    </section>

    <section class="im-card im-verdict">
      <div class="im-vd-left">
        <span class="im-tag">AI 结论</span>
        <p><b>右肺上叶纯磨玻璃结节，Lung-RADS 3 类</b>，倾向良性／可能良性，建议 6 个月后复查。</p>
      </div>
      <div class="im-vd-lrads">
        <b>3</b>
        <small>Lung-RADS</small>
      </div>
    </section>

    <section class="im-card">
      <div class="im-sec"><b>结构化测量</b><small>AI 自动勾画 · 可复核</small></div>
      <div v-for="f in findings" :key="f.k" class="im-row">
        <span class="im-k">{{ f.k }}</span>
        <span class="im-v">{{ f.v }}</span>
      </div>
      <div class="im-bar">
        <div class="im-bar-track"><i :style="{ width: '92%' }" /></div>
        <small>模型置信度 92% · 与 2 位影像医师复核一致</small>
      </div>
    </section>

    <section class="im-card">
      <div class="im-sec"><b>与既往对比</b><small>{{ base.date }} 同层薄层</small></div>

      <div class="im-bases">
        <button
          v-for="(h, i) in history"
          :key="h.key"
          class="im-base"
          :class="{ on: baseIdx === i }"
          @click="baseIdx = i"
        >
          <b>{{ h.date }}</b>
          <small>{{ h.long }} mm · {{ h.vol }} mm³</small>
        </button>
        <button class="im-mode" @click="cmpMode = cmpMode === 'side' ? 'wipe' : 'side'">
          <SvgIcon :icon="cmpMode === 'side' ? 'mdi:compare-horizontal' : 'mdi:view-grid-outline'" :size="13" color="#0d6f68" />
          {{ cmpMode === 'side' ? '擦除对比' : '并排查看' }}
        </button>
      </div>

      <div v-if="cmpMode === 'side'" class="im-compare">
        <div class="im-cmp-col">
          <span class="im-cmp-date">{{ base.date }}</span>
          <img :src="base.img" alt="" />
          <small>{{ base.long }} × {{ base.short }} mm</small>
        </div>
        <span class="im-cmp-arrow"><SvgIcon icon="mdi:arrow-right-thin" :size="20" color="#0d6f68" /></span>
        <div class="im-cmp-col now">
          <span class="im-cmp-date">{{ NOW.date }}</span>
          <img :src="NOW.img" alt="" />
          <small>{{ NOW.long }} × {{ NOW.short }} mm</small>
        </div>
      </div>

      <div v-else class="im-wipe" @pointerdown="wipeDown">
        <img class="im-wipe-img" :src="NOW.img" alt="本次" />
        <img
          class="im-wipe-img im-wipe-old"
          :src="base.img"
          alt="既往"
          :style="{ clipPath: `inset(0 ${100 - wipe}% 0 0)` }"
        />
        <span class="im-wipe-marks" :style="{ clipPath: `inset(0 ${100 - wipe}% 0 0)` }">
          <i class="im-mark old" :style="{ left: `${lesion.x}%`, top: `${lesion.y}%` }">{{ base.long }} mm</i>
        </span>
        <span class="im-wipe-marks" :style="{ clipPath: `inset(0 0 0 ${wipe}%)` }">
          <i class="im-mark now" :style="{ left: `${lesion.x}%`, top: `${lesion.y}%` }">{{ NOW.long }} mm</i>
        </span>
        <span class="im-wipe-tag left">{{ base.date }}</span>
        <span class="im-wipe-tag right">{{ NOW.date }}</span>
        <span class="im-wipe-line" :style="{ left: `${wipe}%` }">
          <i><SvgIcon icon="mdi:drag-horizontal-variant" :size="13" color="#0d6f68" /></i>
        </span>
      </div>
      <small v-if="cmpMode === 'wipe'" class="im-wipe-cap">
        左右拖动分割线，对比 {{ cmp.months }} 个月间同一层面的结节变化
      </small>

      <div class="im-trend">
        <div class="im-tr-rule"><span>增长报警线 8 mm</span></div>
        <div v-for="t in trend" :key="t.d" class="im-tr-col">
          <b :class="{ now: t.now }">{{ t.mm }} mm</b>
          <div class="im-tr-bar">
            <i :style="{ height: `${(t.mm / trendMax) * 100}%` }" :class="{ now: t.now }" />
          </div>
          <small>{{ t.d }}</small>
        </div>
      </div>

      <p class="im-cmp-note">
        {{ cmp.months }} 个月随访：长径 {{ cmp.dLong }} mm，体积由 {{ base.vol }} → {{ NOW.vol }} mm³（{{ cmp.volPct }}%），
        体积倍增时间约 {{ cmp.vdtYears }} 年，
        <b :class="{ warn: !cmp.indolent }">
          {{ cmp.indolent ? '远大于 400 天的惰性阈值，暂无需手术评估' : '已低于 400 天，建议胸外科评估' }}。
        </b>
      </p>
    </section>

    <section class="im-card">
      <div class="im-sec"><b>检查信息</b><small>与院内 PACS 同源</small></div>
      <div class="im-info">
        <div><em>检查号</em><b>{{ exam.no }}</b></div>
        <div><em>检查时间</em><b>{{ exam.at }}</b></div>
        <div><em>设备</em><b>{{ exam.device }}</b></div>
        <div><em>层厚 / 层数</em><b>{{ exam.thick }} mm · {{ exam.layers }} 层</b></div>
        <div class="wide"><em>剂量</em><b>{{ exam.dose }}</b></div>
        <div class="wide"><em>对比剂</em><b>{{ exam.contrast }}</b></div>
      </div>
    </section>

    <section class="im-card im-advice">
      <div class="im-sec"><b>就诊建议</b><small>依据 Lung-RADS 3 类</small></div>
      <div class="im-adv-item">
        <span class="im-adv-no">1</span>
        <div><b>6 个月后复查低剂量 HRCT</b><small>同层厚 1 mm，便于体积精确对比</small></div>
      </div>
      <div class="im-adv-item">
        <span class="im-adv-no">2</span>
        <div><b>戒烟与避免粉尘暴露</b><small>结节为纯磨玻璃，暂无穿刺指征</small></div>
      </div>
      <div class="im-adv-item">
        <span class="im-adv-no">3</span>
        <div><b>如增大 &gt; 2 mm 或出现实性成分，转胸外科</b><small>可在线预约 MDT 多学科会诊</small></div>
      </div>
      <button class="im-btn" @click="props.onOpen?.('register')">预约复查 · 影像科</button>
    </section>

    <p class="im-disclaimer">
      AI 初筛仅作辅助，不替代影像医师诊断；标注位置与测量值以正式报告为准。
    </p>
  </div>
</template>

<style scoped>
.im-rpt { display: flex; align-items: center; gap: 8px; margin: 10px 12px 0; padding: 9px 10px; border-radius: 10px; background: #eef8f7; border: 1px solid #d6ece9; cursor: pointer; }
.im-rpt-ic { flex: none; width: 26px; height: 26px; border-radius: 8px; background: #fff; display: flex; align-items: center; justify-content: center; }
.im-rpt-txt { flex: 1; min-width: 0; }
.im-rpt-txt b { display: block; font-size: 11px; color: #17343c; font-weight: 600; }
.im-rpt-txt small { display: block; font-size: 8.5px; color: #7d979c; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.im-rpt-go { flex: none; display: inline-flex; align-items: center; font-size: 9.5px; color: #0d6f68; }
.im-page { padding: 0 0 28px; background: #f3f6f7; width: 100%; max-width: 430px; margin: 0 auto; overflow-x: hidden; box-sizing: border-box; }
.im-head { background: linear-gradient(160deg, #0fa3a3, #0b837f 78%); padding: 6px 14px 14px; color: #fff; }
.im-nav { display: flex; align-items: center; gap: 8px; padding: 4px 0 10px; }
.im-back, .im-nav-ic { width: 26px; display: flex; justify-content: center; cursor: pointer; }
.im-nav-title { flex: 1; min-width: 0; }
.im-nav-title b { display: block; font-size: 16px; letter-spacing: 0.3px; }
.im-nav-title small { display: block; font-size: 10.5px; opacity: 0.82; margin-top: 3px; }
.im-patient { display: flex; align-items: center; gap: 9px; background: rgba(255, 255, 255, 0.16); border-radius: 10px; padding: 9px 11px; }
.im-avatar { width: 30px; height: 30px; border-radius: 50%; background: #eafffb; color: #0b837f; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px; flex: none; }
.im-pinfo { flex: 1; min-width: 0; }
.im-pinfo b { font-size: 12.5px; }
.im-pinfo i { font-style: normal; font-weight: 400; opacity: 0.8; font-size: 11px; margin-left: 4px; }
.im-pinfo small { display: block; font-size: 10px; opacity: 0.78; margin-top: 2px; }
.im-ai-chip { display: inline-flex; align-items: center; gap: 3px; background: #eafffb; color: #0d6f68; font-size: 10px; padding: 4px 7px; border-radius: 999px; flex: none; }

.im-card { margin: 12px 12px 0; background: #fff; border-radius: 12px; padding: 12px 12px 14px; box-shadow: 0 1px 3px rgba(16, 46, 60, 0.06); }
.im-viewer { padding: 10px 10px 12px; }
.im-viewer-top { display: flex; align-items: baseline; justify-content: space-between; padding: 2px 2px 8px; gap: 8px; }
.im-viewer-top b { font-size: 12.5px; color: #17323b; }
.im-viewer-top small { font-size: 10.5px; color: #0fa3a3; flex: none; }
.im-stage { position: relative; width: 100%; aspect-ratio: 1 / 1; background: #000; border-radius: 8px; overflow: hidden; }
.im-ct { width: 100%; height: 100%; object-fit: cover; display: block; transition: filter 0.18s ease; }
.im-box { position: absolute; border: 1.5px dashed #57e3c6; border-radius: 2px; box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35) inset; }
.im-corner { position: absolute; width: 8px; height: 8px; border: 2px solid #57e3c6; }
.im-corner.tl { left: -2px; top: -2px; border-right: 0; border-bottom: 0; }
.im-corner.tr { right: -2px; top: -2px; border-left: 0; border-bottom: 0; }
.im-corner.bl { left: -2px; bottom: -2px; border-right: 0; border-top: 0; }
.im-corner.br { right: -2px; bottom: -2px; border-left: 0; border-top: 0; }
.im-cross-h, .im-cross-v { position: absolute; background: rgba(87, 227, 198, 0.55); }
.im-cross-h { left: 50%; top: -18%; width: 1px; height: 136%; }
.im-cross-v { top: 50%; left: -18%; height: 1px; width: 136%; }
.im-callout { position: absolute; color: #eafffb; font-size: 10px; background: rgba(11, 131, 127, 0.82); border: 1px solid rgba(87, 227, 198, 0.7); border-radius: 3px; padding: 2px 5px; white-space: nowrap; }
.im-stage::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 48px; background: linear-gradient(180deg, rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.72)); pointer-events: none; }
.im-hud { z-index: 2; }
.im-hud { position: absolute; left: 10px; right: 10px; bottom: 8px; display: flex; justify-content: space-between; gap: 6px; font-size: 10px; color: #9fb6b8; letter-spacing: 0.2px; text-shadow: 0 1px 2px #000; }

.im-wins { display: flex; gap: 6px; margin-top: 9px; }
.im-win { flex: 1; min-width: 0; border: 1px solid #dbe7e9; background: #f7fbfb; border-radius: 6px; padding: 5px 4px 4px; cursor: pointer; text-align: center; font-family: inherit; }
.im-win b { display: block; font-size: 11px; color: #2f4b54; font-weight: 500; }
.im-win small { display: block; font-size: 8.5px; color: #93aaae; margin-top: 1px; }
.im-win.on { border-color: #0fa3a3; background: #e9f7f5; box-shadow: 0 0 0 1px #0fa3a3 inset; }
.im-win.on b { color: #0d6f68; font-weight: 600; }
.im-win.on small { color: #4d8b8e; }

.im-seqs { display: flex; gap: 6px; margin-top: 8px; }
.im-seq { flex: 1; min-width: 0; border: 1px solid #dbe7e9; background: #fff; border-radius: 6px; padding: 5px 5px 4px; cursor: pointer; text-align: left; font-family: inherit; }
.im-seq b { display: block; font-size: 10.5px; color: #2f4b54; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.im-seq small { display: block; font-size: 8.5px; color: #93aaae; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.im-seq.on { border-color: #0fa3a3; background: #e9f7f5; }
.im-seq.on b { color: #0d6f68; font-weight: 600; }

.im-slider { display: flex; align-items: center; gap: 7px; margin-top: 9px; }
.im-slider-ic { display: flex; }
.im-slider input { flex: 1; min-width: 0; height: 4px; appearance: none; border-radius: 99px; background: linear-gradient(90deg, #0fa3a3, #9fded8); outline: 0; }
.im-slider input::-webkit-slider-thumb { appearance: none; width: 15px; height: 15px; border-radius: 50%; background: #fff; border: 2px solid #0fa3a3; box-shadow: 0 1px 3px rgba(13, 111, 104, 0.35); cursor: pointer; }
.im-slider b { width: 22px; text-align: right; font-size: 11px; color: #0d6f68; font-family: 'DIN Alternate', sans-serif; }

.im-slices { display: flex; gap: 6px; margin-top: 9px; align-items: stretch; min-width: 0; }
.im-slice { position: relative; flex: 1; min-width: 0; padding: 0; border: 1px solid #d8e4e6; border-radius: 5px; overflow: hidden; background: #000; cursor: pointer; aspect-ratio: 1 / 0.86; }
.im-slice.on { border-color: #0fa3a3; box-shadow: 0 0 0 1px #0fa3a3 inset; }
.im-slice img { width: 100%; height: 100%; object-fit: cover; display: block; }
.im-slice small { position: absolute; left: 0; right: 0; bottom: 0; font-size: 8.5px; color: #dff6f2; background: rgba(0, 0, 0, 0.5); text-align: center; line-height: 1.5; }
.im-slice-more { width: 34px; flex: none; border-radius: 5px; background: #edf5f5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; }
.im-slice-dot { position: absolute; top: 4px; right: 4px; width: 5px; height: 5px; border-radius: 50%; background: #ffb43a; box-shadow: 0 0 0 1.5px rgba(0, 0, 0, 0.45); }
.im-hud-dot { display: inline-block; width: 5px; height: 5px; border-radius: 50%; background: #ffb43a; margin-right: 4px; vertical-align: middle; }
.im-slice-more b { font-size: 13px; color: #0d6f68; }
.im-slice-more small { font-size: 8.5px; color: #809a9e; }

.im-verdict { display: flex; align-items: center; gap: 10px; }
.im-vd-left { flex: 1; min-width: 0; }
.im-tag { display: inline-block; font-size: 9.5px; color: #0d6f68; background: #e6f6f4; border-radius: 3px; padding: 2px 5px; }
.im-vd-left p { font-size: 11.5px; line-height: 1.7; color: #3d5a63; margin: 6px 0 0; }
.im-vd-left p b { color: #17323b; }
.im-vd-lrads { width: 56px; flex: none; text-align: center; border-left: 1px dashed #dbe7e9; padding-left: 10px; }
.im-vd-lrads b { display: block; font-size: 26px; color: #0fa3a3; line-height: 1.1; font-family: 'DIN Alternate', sans-serif; }
.im-vd-lrads small { font-size: 9px; color: #809a9e; }

.im-sec { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 8px; }
.im-sec b { font-size: 12.5px; color: #17323b; }
.im-sec small { font-size: 10px; color: #93aaae; }
.im-row { display: flex; gap: 8px; padding: 7px 0; border-top: 1px solid #f0f4f5; font-size: 11px; }
.im-k { width: 36px; flex: none; color: #7d979c; }
.im-v { color: #2f4b54; }
.im-bar { margin-top: 8px; }
.im-bar-track { height: 5px; border-radius: 99px; background: #e6eff0; overflow: hidden; }
.im-bar-track i { display: block; height: 100%; background: linear-gradient(90deg, #0fa3a3, #57e3c6); border-radius: 99px; }
.im-bar small { display: block; font-size: 9.5px; color: #93aaae; margin-top: 5px; }

/* 基线切换 + 对比方式 */
.im-bases { display: flex; align-items: stretch; gap: 6px; margin: 0 0 10px; }
.im-base { flex: 1; min-width: 0; padding: 6px 4px; border: 1px solid #dbe7e8; border-radius: 7px; background: #fff; cursor: pointer; text-align: left; }
.im-base b { display: block; font-size: 10px; color: #2f4b54; font-weight: 600; letter-spacing: 0.2px; }
.im-base small { display: block; font-size: 8.5px; color: #8ba3a7; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.im-base.on { border-color: #0fa3a3; background: #eaf7f5; }
.im-base.on b { color: #0d6f68; }
.im-mode { flex: none; display: flex; align-items: center; gap: 3px; padding: 0 8px; border: 1px solid #dbe7e8; border-radius: 7px; background: #f6fbfb; color: #0d6f68; font-size: 9.5px; cursor: pointer; }

.im-compare { display: flex; align-items: center; gap: 8px; }
.im-cmp-col { flex: 1; min-width: 0; }
.im-cmp-col img { width: 100%; aspect-ratio: 1 / 0.8; object-fit: cover; border-radius: 6px; background: #000; display: block; filter: saturate(0.9); }
.im-cmp-col.now img { box-shadow: 0 0 0 1.5px #0fa3a3; }
.im-cmp-date { display: block; font-size: 9.5px; color: #7d979c; margin-bottom: 4px; }
.im-cmp-col.now .im-cmp-date { color: #0d6f68; font-weight: 600; }
.im-cmp-col small { display: block; font-size: 9.5px; color: #2f4b54; margin-top: 4px; text-align: center; }
.im-cmp-arrow { flex: none; }
.im-cmp-note { font-size: 10.5px; line-height: 1.7; color: #5b757c; margin: 9px 0 0; }
.im-cmp-note b { font-weight: 600; color: #0d6f68; }
.im-cmp-note b.warn { color: #d2603c; }

/* 擦除对比：同一位置叠放两次检查，拖动分割线逐像素看变化 */
.im-wipe { position: relative; border-radius: 8px; overflow: hidden; background: #000; touch-action: none; cursor: ew-resize; }
.im-wipe-img { display: block; width: 100%; aspect-ratio: 1 / 0.8; object-fit: cover; }
.im-wipe-old { position: absolute; inset: 0; }
.im-wipe-tag { position: absolute; top: 6px; padding: 1px 6px; border-radius: 999px; font-size: 9px; color: #fff; background: rgba(10, 40, 44, 0.62); backdrop-filter: blur(2px); }
.im-wipe-tag.left { left: 7px; }
.im-wipe-tag.right { right: 7px; background: rgba(13, 111, 104, 0.82); }
.im-wipe-line { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1.5px solid #7bf0dc; box-shadow: 0 0 6px rgba(0, 0, 0, 0.5); }
.im-wipe-line i { position: absolute; top: 50%; left: 0; transform: translate(-50%, -50%); width: 26px; height: 26px; border-radius: 50%; background: rgba(255, 255, 255, 0.94); display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 5px rgba(0, 0, 0, 0.35); }
.im-wipe-marks { position: absolute; inset: 0; pointer-events: none; }
.im-mark { position: absolute; transform: translate(-50%, -50%); font-style: normal; font-size: 9px; line-height: 1; padding: 3px 5px; border-radius: 3px; white-space: nowrap; }
.im-mark.old { color: #e8f2f2; background: rgba(12, 30, 34, 0.62); box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.18) inset; }
.im-mark.now { color: #04211f; background: rgba(87, 227, 198, 0.92); }
.im-wipe-cap { display: block; font-size: 9px; color: #8ba3a7; margin-top: 5px; text-align: center; }

.im-trend { position: relative; display: flex; gap: 26px; height: 130px; margin: 10px 0 0; padding: 0 6px; }
.im-tr-col { flex: 1; display: flex; flex-direction: column; align-items: center; height: 100%; }
.im-tr-col b { height: 16px; line-height: 16px; font-size: 10.5px; color: #2f4b54; font-weight: 600; }
.im-tr-col b.now { color: #0d6f68; }
.im-tr-bar { height: 92px; display: flex; align-items: flex-end; }
.im-tr-bar i { width: 34px; border-radius: 3px 3px 0 0; background: #cfe4e2; display: block; }
.im-tr-bar i.now { background: linear-gradient(180deg, #0fa3a3, #57e3c6); }
.im-tr-col small { height: 14px; line-height: 14px; font-size: 9px; color: #93aaae; margin-top: 3px; }
.im-tr-rule { position: absolute; left: 0; right: 0; top: 16px; border-top: 1px dashed #e3a24b; }
.im-tr-rule span { position: absolute; right: 0; top: -12px; font-size: 8.5px; color: #c8873a; background: #fff; padding: 0 3px; }

.im-info { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 10px; }
.im-info div { min-width: 0; }
.im-info div.wide { grid-column: 1 / -1; }
.im-info em { display: block; font-style: normal; font-size: 9.5px; color: #93aaae; }
.im-info b { display: block; font-size: 11px; color: #2f4b54; font-weight: 500; margin-top: 2px; }

.im-adv-item { display: flex; gap: 8px; padding: 8px 0; border-top: 1px solid #f0f4f5; }
.im-adv-no { width: 17px; height: 17px; flex: none; border-radius: 50%; background: #e6f6f4; color: #0d6f68; font-size: 9.5px; display: flex; align-items: center; justify-content: center; margin-top: 2px; }
.im-adv-item b { display: block; font-size: 11.5px; color: #17323b; font-weight: 500; }
.im-adv-item small { display: block; font-size: 10px; color: #7d979c; margin-top: 3px; }
.im-btn { width: 100%; margin-top: 10px; height: 38px; border: 0; border-radius: 999px; background: linear-gradient(90deg, #0fa3a3, #12b3a8); color: #fff; font-size: 12.5px; letter-spacing: 0.5px; }
.im-disclaimer { font-size: 9.5px; line-height: 1.7; color: #93aaae; margin: 12px 16px 0; }
</style>
