<script setup lang="ts">
/**
 * 患者端 · 就诊码
 * 业务语义：患者在院内亮码，码面要能直接对上门诊号与余额，且必须能说明"码会过期"。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue';

const props = defineProps<{ onBack: () => void; onOpen: (v: 'pay' | 'record') => void }>();

/** 固定伪随机点阵：三个定位角 + 稳定数据点，同一患者每次进来码面一致，演示时不会"跳变" */
const grid = (() => {
  let seed = 20261220;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  /** 三个 7×7 定位块：外环黑、中间白环、内含 3×3 实心；其余位置返回 null 走随机 */
  const finder = (r: number, c: number): boolean | null => {
    const blocks: [number, number][] = [
      [0, 0],
      [0, 14],
      [14, 0],
    ];
    for (const [br, bc] of blocks) {
      const dr = r - br;
      const dc = c - bc;
      if (dr >= 0 && dr < 7 && dc >= 0 && dc < 7) {
        const ring = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        return ring || core;
      }
    }
    return null;
  };
  const cells: boolean[] = [];
  for (let r = 0; r < 21; r += 1) {
    for (let c = 0; c < 21; c += 1) {
      const fixed = finder(r, c);
      cells.push(fixed === null ? rand() > 0.52 : fixed);
    }
  }
  return cells;
})();

const left = ref(118);
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  timer = setInterval(() => {
    left.value = left.value <= 0 ? 120 : left.value - 1;
  }, 1000);
});
onUnmounted(() => {
  if (timer) clearInterval(timer);
});
const clock = computed(() => `${String(Math.floor(left.value / 60)).padStart(2, '0')}:${String(left.value % 60).padStart(2, '0')}`);
</script>

<template>
  <div class="cd">
    <header class="cd-head">
      <div class="cd-nav">
        <span class="cd-back" @click="props.onBack"><svg class="ic-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" /></svg></span>
        <b>就诊码</b>
      </div>
      <p>门诊楼、检查科室、药房通用 · 亮码即用</p>
    </header>

    <section class="cd-card">
      <div class="cd-who">
        <b>李 * 明</b>
        <span>男 · 42 岁 · 本院就诊卡</span>
        <em>余额 ¥ 1,268.40</em>
      </div>
      <div class="cd-code">
        <div class="cd-qr">
          <i v-for="(on, i) in grid" :key="i" :class="{ on }" />
        </div>
        <span class="cd-code-line"></span>
        <small>卡号 1100 2486 3312</small>
      </div>
      <div class="cd-meta">
        <span><b>A 1042</b><small>今日门诊号</small></span>
        <span><b>心血管内科</b><small>李慧敏 · 3 楼 12 诊室</small></span>
      </div>
      <div class="cd-refresh">
        <span>码面 {{ clock }} 后自动刷新，截图不可用</span>
        <button type="button" class="ghost" @click="left = 120">立即刷新</button>
      </div>
    </section>

    <section class="cd-card cd-acts">
      <div class="cd-row" @click="props.onOpen('pay')">
        <div><b>待缴费用</b><small>心血管内科复诊 ¥ 63.78</small></div>
        <span class="cd-chip warn">去缴费</span>
      </div>
      <div class="cd-row" @click="props.onOpen('record')">
        <div><b>本次就诊信息</b><small>主诉、既往用药已同步给接诊医生</small></div>
        <span class="cd-chip">看档案</span>
      </div>
    </section>

    <section class="cd-tip">
      <span><i class="cd-dot" />就诊码包含医保电子凭证身份，请勿转借他人使用</span>
      <span><i class="cd-dot ok" />叫号后请到分诊台签到，过号需重新取号</span>
    </section>
  </div>
</template>

<style scoped>
.cd {
  min-height: 100vh;
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding-bottom: 28px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.cd-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 14px 16px 18px;
  color: #fff;
}
.cd-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
}
.cd-nav b {
  font-size: 16px;
}
.cd-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.16);
  cursor: pointer;
}
.cd-head p {
  margin: 10px 0 0;
  font-size: 11px;
  opacity: 0.86;
}
.cd-card {
  margin: 12px 14px 0;
  padding: 14px;
  background: #fff;
  border-radius: 14px;
  border: 1px solid #e6edf1;
}
.cd-who b {
  font-size: 15px;
  margin-right: 8px;
}
.cd-who span {
  font-size: 10.5px;
  color: #7c8b97;
}
.cd-who em {
  display: block;
  margin-top: 3px;
  font-style: normal;
  font-size: 11px;
  color: #0b8f96;
}
.cd-code {
  margin-top: 12px;
  padding: 14px 0 10px;
  text-align: center;
  border-top: 1px dashed #eef2f5;
  border-bottom: 1px dashed #eef2f5;
}
.cd-qr {
  display: grid;
  grid-template-columns: repeat(21, 1fr);
  width: 176px;
  height: 176px;
  margin: 0 auto;
  padding: 6px;
  background: #fff;
  border: 1px solid #e6edf1;
  border-radius: 8px;
}
.cd-qr i {
  background: transparent;
}
.cd-qr i.on {
  background: #17202b;
}
.cd-code small {
  display: block;
  margin-top: 8px;
  font-size: 11px;
  letter-spacing: 0.5px;
  color: #53626e;
  font-variant-numeric: tabular-nums;
}
.cd-meta {
  display: flex;
  gap: 10px;
  padding: 12px 0 0;
}
.cd-meta span {
  flex: 1 1 0;
}
.cd-meta b {
  display: block;
  font-size: 15px;
  color: #0b8f96;
}
.cd-meta small {
  font-size: 10px;
  color: #7c8b97;
}
.cd-refresh {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.cd-refresh span {
  flex: 1 1 auto;
  font-size: 10px;
  color: #93a1ad;
}
.cd-refresh button {
  flex: 0 0 auto;
  padding: 5px 11px;
  border-radius: 8px;
  font-size: 11px;
  border: 1px solid #cfe0e2;
  background: #fff;
  color: #0d7f8c;
  cursor: pointer;
}
.cd-acts {
  padding: 4px 14px;
}
.cd-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 0;
  cursor: pointer;
}
.cd-row + .cd-row {
  border-top: 1px solid #f3f6f8;
}
.cd-row div {
  flex: 1 1 auto;
  min-width: 0;
}
.cd-row b {
  display: block;
  font-size: 12.5px;
}
.cd-row small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #8494a1;
}
.cd-chip {
  flex: 0 0 auto;
  padding: 4px 10px;
  border-radius: 7px;
  font-size: 10.5px;
  font-weight: 600;
  color: #0d7f8c;
  border: 1px solid #cfe0e2;
  background: #fff;
}
.cd-chip.warn {
  color: #c0261a;
  border-color: #f3c9c2;
  background: #fdecea;
}
.cd-tip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 18px 0;
}
.cd-tip span {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 10px;
  line-height: 1.5;
  color: #93a1ad;
}
.cd-dot {
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  margin-top: 5px;
  border-radius: 50%;
  background: #0b8f96;
}
.cd-dot.ok {
  background: #48b368;
}
.ic-chev {
  width: 20px;
  height: 20px;
  fill: #fff;
}
</style>
