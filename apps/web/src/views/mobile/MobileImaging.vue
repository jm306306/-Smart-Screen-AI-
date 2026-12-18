<script setup lang="ts">
/**
 * 患者端 · 影像 AI 初筛（胸部 CT）
 * 对标小荷健康 / 联影智能：原始影像 + AI 病灶标注 + 结构化结论 + 历史对比 + 随访建议
 */
defineProps<{ onBack: () => void }>();

import { onMounted, ref } from 'vue';
import { emitMedicalEvent } from './live';
onMounted(() => emitMedicalEvent('report', { patient: '李*明', dept: '影像科', detail: '打开胸部 CT 影像 AI 初筛' }));

/** 病灶标注（按影像百分比定位，便于随容器缩放） */
const lesion = { x: 24.1, y: 40.5, size: 4.6 };

/** 序列缩略图：同一轴位的邻近层面，用亮度/缩放差异表现层间距 */
const slices = [
  { no: 24, bright: 0.78, zoom: 1.12 },
  { no: 25, bright: 0.9, zoom: 1.06 },
  { no: 26, bright: 1, zoom: 1 },
  { no: 27, bright: 1.06, zoom: 1.06 },
  { no: 28, bright: 0.86, zoom: 1.12 },
];
const activeSlice = ref(26);

const findings = [
  { k: '位置', v: '右肺上叶尖段（S1）' },
  { k: '大小', v: '6.2 × 5.4 mm（层厚 1 mm）' },
  { k: '密度', v: '纯磨玻璃（平均 CT 值 −612 HU）' },
  { k: '边缘', v: '边界清，未见分叶与毛刺' },
];
</script>

<template>
  <div class="im-page">
    <header class="im-head">
      <div class="im-nav">
        <span class="im-back" @click="onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <div class="im-nav-title">
          <b>影像 AI 初筛</b>
          <small>胸部 CT 平扫 · 肺窗 · 12 月 18 日 10:26</small>
        </div>
        <span class="im-nav-ic"><SvgIcon icon="mdi:cloud-download-outline" :size="18" color="#fff" /></span>
      </div>
      <div class="im-patient">
        <span class="im-avatar">李</span>
        <div class="im-pinfo">
          <b>李 * 明 <i>男 · 42 岁</i></b>
          <small>检查号 CT20261218026 · 64 层 · 层厚 1 mm</small>
        </div>
        <span class="im-ai-chip"><SvgIcon icon="mdi:robot-outline" :size="13" color="#0d6f68" />AI 已阅片</span>
      </div>
    </header>

    <section class="im-card im-viewer">
      <div class="im-viewer-top">
        <b>AI 标注 · 1 处可疑病灶</b>
        <small>置信度 92%</small>
      </div>

      <div class="im-stage">
        <img class="im-ct" src="/medical/ct-lung-gw.png" alt="胸部 CT 轴位肺窗" />
        <div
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
          class="im-callout"
          :style="{ left: `${lesion.x + lesion.size / 2 + 1.5}%`, top: `${lesion.y - lesion.size}%` }"
        >
          磨玻璃结节 6.2 mm
        </span>
        <div class="im-hud">
          <span>轴位 · 窗宽 1500 / 窗位 −600</span>
          <span>层 26 / 64</span>
        </div>
      </div>

      <div class="im-slices">
        <button
          v-for="s in slices"
          :key="s.no"
          class="im-slice"
          :class="{ on: activeSlice === s.no }"
          @click="activeSlice = s.no"
        >
          <img src="/medical/ct-lung-gw.png" :style="{ filter: `brightness(${s.bright})`, transform: `scale(${s.zoom})` }" alt="" />
          <small>#{{ s.no }}</small>
        </button>
        <div class="im-slice-more">
          <b>64</b>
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
      <div class="im-sec"><b>与既往对比</b><small>2025-03-12 同层</small></div>
      <div class="im-compare">
        <div class="im-cmp-col">
          <span class="im-cmp-date">2025-03-12</span>
          <img src="/medical/ct-lung-normal.png" alt="" />
          <small>6.1 × 5.2 mm</small>
        </div>
        <span class="im-cmp-arrow"><SvgIcon icon="mdi:arrow-right-thin" :size="20" color="#0d6f68" /></span>
        <div class="im-cmp-col now">
          <span class="im-cmp-date">2026-12-18</span>
          <img src="/medical/ct-lung-gw.png" alt="" />
          <small>6.2 × 5.4 mm</small>
        </div>
      </div>
      <p class="im-cmp-note">9 个月随访，体积增长 2.4%，低于临床有意义变化阈值（&gt; 2 mm），暂无需手术评估。</p>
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
      <button class="im-btn">预约复查 · 影像科</button>
    </section>

    <p class="im-disclaimer">
      AI 初筛仅作辅助，不替代影像医师诊断；标注位置与测量值以正式报告为准。
    </p>
  </div>
</template>

<style scoped>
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
.im-viewer-top { display: flex; align-items: baseline; justify-content: space-between; padding: 2px 2px 8px; }
.im-viewer-top b { font-size: 12.5px; color: #17323b; }
.im-viewer-top small { font-size: 10.5px; color: #0fa3a3; }
.im-stage { position: relative; width: 100%; aspect-ratio: 1 / 1; background: #000; border-radius: 8px; overflow: hidden; }
.im-ct { width: 100%; height: 100%; object-fit: cover; display: block; }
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
.im-hud { position: absolute; left: 10px; right: 10px; bottom: 8px; display: flex; justify-content: space-between; font-size: 10px; color: #9fb6b8; letter-spacing: 0.2px; text-shadow: 0 1px 2px #000; }
.im-slices { display: flex; gap: 6px; margin-top: 9px; align-items: stretch; min-width: 0; }
.im-slice { position: relative; flex: 1; min-width: 0; padding: 0; border: 1px solid #d8e4e6; border-radius: 5px; overflow: hidden; background: #000; cursor: pointer; aspect-ratio: 1 / 0.86; }
.im-slice.on { border-color: #0fa3a3; box-shadow: 0 0 0 1px #0fa3a3 inset; }
.im-slice img { width: 100%; height: 100%; object-fit: cover; display: block; }
.im-slice small { position: absolute; left: 0; right: 0; bottom: 0; font-size: 8.5px; color: #dff6f2; background: rgba(0, 0, 0, 0.5); text-align: center; line-height: 1.5; }
.im-slice-more { width: 34px; flex: none; border-radius: 5px; background: #edf5f5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; }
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

.im-compare { display: flex; align-items: center; gap: 8px; }
.im-cmp-col { flex: 1; min-width: 0; }
.im-cmp-col img { width: 100%; aspect-ratio: 1 / 0.8; object-fit: cover; border-radius: 6px; background: #000; display: block; filter: saturate(0.9); }
.im-cmp-col.now img { box-shadow: 0 0 0 1.5px #0fa3a3; }
.im-cmp-date { display: block; font-size: 9.5px; color: #7d979c; margin-bottom: 4px; }
.im-cmp-col.now .im-cmp-date { color: #0d6f68; font-weight: 600; }
.im-cmp-col small { display: block; font-size: 9.5px; color: #2f4b54; margin-top: 4px; text-align: center; }
.im-cmp-arrow { flex: none; }
.im-cmp-note { font-size: 10.5px; line-height: 1.7; color: #5b757c; margin: 9px 0 0; }

.im-adv-item { display: flex; gap: 8px; padding: 8px 0; border-top: 1px solid #f0f4f5; }
.im-adv-no { width: 17px; height: 17px; flex: none; border-radius: 50%; background: #e6f6f4; color: #0d6f68; font-size: 9.5px; display: flex; align-items: center; justify-content: center; margin-top: 2px; }
.im-adv-item b { display: block; font-size: 11.5px; color: #17323b; font-weight: 500; }
.im-adv-item small { display: block; font-size: 10px; color: #7d979c; margin-top: 3px; }
.im-btn { width: 100%; margin-top: 10px; height: 38px; border: 0; border-radius: 999px; background: linear-gradient(90deg, #0fa3a3, #12b3a8); color: #fff; font-size: 12.5px; letter-spacing: 0.5px; }
.im-disclaimer { font-size: 9.5px; line-height: 1.7; color: #93aaae; margin: 12px 16px 0; }
</style>
