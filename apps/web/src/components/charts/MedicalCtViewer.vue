<script setup lang="ts">
/**
 * 大屏 · 影像 AI 阅片面板（CT / MR 轴位）
 * 布局按 PACS 阅片台：左侧方形影像 + AI 病灶标注，右侧结构化结论，
 * 避免"图居中、四周大片空白、HUD 压在影像上"这种假大屏。
 * 与患者端「影像 AI 初筛」共用同一套标注口径。
 */
withDefaults(
  defineProps<{
    url?: string;
    x?: number;
    y?: number;
    size?: number;
    label?: string;
    badge?: string;
    hud?: string;
    findings?: { k: string; v: string }[];
  }>(),
  {
    url: '/medical/ct-lung-gw.png',
    x: 24.1,
    y: 40.5,
    size: 4.6,
    label: '磨玻璃结节 6.2 mm',
    badge: 'Lung-RADS 3 · 置信度 92%',
    hud: 'CT20261218026 · 胸部 CT 平扫 · 层 26 / 64',
    findings: () => [
      { k: '位置', v: '右肺上叶尖段 S1' },
      { k: '大小', v: '6.2 × 5.4 mm' },
      { k: '密度', v: '纯磨玻璃 −612 HU' },
      { k: '既往', v: '2026-03-12 · 6.1 × 5.2 mm' },
      { k: '随访', v: '6 个月复查' },
    ],
  },
);

/** 窗宽窗位预设：肺窗看结节、纵隔窗看淋巴结、骨窗看骨质破坏，真实阅片必切 */
import { computed, ref } from 'vue';
const wins = [
  { key: 'lung', label: '肺窗', wl: 'W 1500 / L −600', filter: 'contrast(1.04)' },
  { key: 'medi', label: '纵隔窗', wl: 'W 350 / L 40', filter: 'brightness(0.86) contrast(0.82)' },
  { key: 'bone', label: '骨窗', wl: 'W 2000 / L 400', filter: 'contrast(1.55) brightness(0.66)' },
];
const win = ref('lung');
const cur = computed(() => wins.find((w) => w.key === win.value) ?? wins[0]);
</script>

<template>
  <div class="mct">
    <div class="mct-stage">
      <img :src="url" class="mct-img" :style="{ filter: cur.filter }" alt="CT 轴位影像" />
      <div class="mct-wins">
        <button
          v-for="w in wins"
          :key="w.key"
          type="button"
          class="mct-win-btn"
          :class="{ on: win === w.key }"
          @click="win = w.key"
        >
          {{ w.label }}
        </button>
      </div>
      <span
        class="mct-box"
        :style="{
          left: `${x - size / 2}%`,
          top: `${y - size / 2}%`,
          width: `${size}%`,
          height: `${size}%`,
        }"
      >
        <i class="c tl" /><i class="c tr" /><i class="c bl" /><i class="c br" />
        <span class="ch" /><span class="cv" />
      </span>
      <span class="mct-tag" :style="{ left: `${x + size / 2 + 1}%`, top: `${y - size * 1.35}%` }">{{ label }}</span>
      <span class="mct-win">{{ cur.label }} · {{ cur.wl }}</span>
    </div>

    <aside class="mct-side">
      <p class="mct-grade">{{ badge }}</p>
      <ul class="mct-rows">
        <li v-for="f in findings" :key="f.k">
          <i>{{ f.k }}</i>
          <span>{{ f.v }}</span>
        </li>
      </ul>
      <p class="mct-hud">{{ hud }}</p>
    </aside>
  </div>
</template>

<style scoped>
.mct {
  display: flex;
  gap: 10px;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 4px 2px 2px;
  box-sizing: border-box;
  overflow: hidden;
  background: #05101a;
}
.mct-stage {
  position: relative;
  flex: 0 0 auto;
  height: 100%;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  border-radius: 4px;
  background: #000;
}
.mct-wins {
  position: absolute;
  left: 5px;
  top: 5px;
  display: flex;
  gap: 3px;
}
.mct-win-btn {
  appearance: none;
  border: 1px solid rgba(87, 227, 198, 0.3);
  background: rgba(4, 20, 28, 0.7);
  color: #9fc4c9;
  font-family: inherit;
  font-size: 9px;
  line-height: 1;
  padding: 3px 5px;
  border-radius: 3px;
  cursor: pointer;
}
.mct-win-btn.on {
  color: #04141c;
  background: #57e3c6;
  border-color: #57e3c6;
  font-weight: 600;
}
.mct-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  filter: contrast(1.04);
}
.mct-box {
  position: absolute;
  border: 1px dashed #57e3c6;
  border-radius: 2px;
  box-shadow: 0 0 12px rgba(87, 227, 198, 0.35);
}
.c {
  position: absolute;
  width: 7px;
  height: 7px;
  border: 2px solid #57e3c6;
}
.c.tl { left: -2px; top: -2px; border-right: 0; border-bottom: 0; }
.c.tr { right: -2px; top: -2px; border-left: 0; border-bottom: 0; }
.c.bl { left: -2px; bottom: -2px; border-right: 0; border-top: 0; }
.c.br { right: -2px; bottom: -2px; border-left: 0; border-top: 0; }
.ch,
.cv {
  position: absolute;
  background: rgba(87, 227, 198, 0.45);
}
.ch { left: 50%; top: -22%; width: 1px; height: 144%; }
.cv { top: 50%; left: -22%; height: 1px; width: 144%; }
.mct-tag {
  position: absolute;
  white-space: nowrap;
  font-size: 10px;
  color: #eafffb;
  background: rgba(11, 131, 127, 0.9);
  border: 1px solid rgba(87, 227, 198, 0.8);
  border-radius: 3px;
  padding: 2px 6px;
}
.mct-win {
  position: absolute;
  left: 6px;
  bottom: 5px;
  font-size: 9.5px;
  color: #9fc4c9;
  letter-spacing: 0.3px;
  text-shadow: 0 1px 3px #000;
}
.mct-side {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 2px 4px 0 0;
}
.mct-grade {
  margin: 0;
  font-size: 10.5px;
  color: #57e3c6;
  background: rgba(11, 131, 127, 0.22);
  border: 1px solid rgba(87, 227, 198, 0.34);
  border-radius: 4px;
  padding: 3px 7px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mct-rows {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.mct-rows li {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 10px;
  line-height: 1.45;
}
.mct-rows li i {
  flex: none;
  font-style: normal;
  color: #6f98a0;
}
.mct-rows li span {
  color: #dceff1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mct-hud {
  margin-top: auto;
  font-size: 9.5px;
  color: #6f98a0;
  line-height: 1.5;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
