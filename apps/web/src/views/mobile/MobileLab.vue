<script setup lang="ts">
/**
 * 患者端 · 检验报告进度（LIS 流转）
 * 打通"抽完血到报告出来"这段黑箱：采样 → 送检 → AI 初审 → 医师复核 → 发布。
 * 报告一发布就埋一个 aiRead 事件，大屏「AI 分析量」立刻 +1，三端闭环就看得见。
 */
const props = defineProps<{ onBack: () => void; onOpen?: (v: 'report') => void }>();

import { onMounted, onUnmounted, ref, computed } from 'vue';
import { emitMedicalEvent } from './live';

const step = ref(0); // 0..4，对应五个环节的「进行位置」
const published = ref(false);
let timers: ReturnType<typeof setTimeout>[] = [];

const steps = [
  { t: '11:42', name: '标本采集', note: '2 管 · 空腹 8 h 已核验', icon: 'mdi:needle' },
  { t: '11:58', name: '送检入库', note: '条码核收 · 到检及时率 96.4%', icon: 'mdi:barcode' },
  { t: '12:06', name: 'AI 初审', note: '0.6 s/管 · 3 项异常提示 · 无危急值', icon: 'mdi:robot-outline' },
  { t: '12:18', name: '医师复核', note: '采纳 AI 提示 · 未改写结论 · 1.2 min/管', icon: 'mdi:stethoscope' },
  { t: '12:26', name: '报告发布', note: 'TAT 2.4 h · 已同步院内与手机端', icon: 'mdi:file-check-outline' },
];

const pct = computed(() => [14, 36, 58, 80, 100][step.value]);

const stateText = computed(() => {
  if (step.value <= 1) return '标本已送检 · 等待上机';
  if (step.value === 2) return 'AI 初审中 · 单管 0.6 秒';
  if (step.value === 3) return '医师复核中 · 预计 12:26 发布';
  return '报告已发布 · 可查看 AI 解读';
});

const stateColor = computed(() => (published.value ? '#48b368' : '#0b8f96'));

onMounted(() => {
  // 演示用节流推进：每 2.4 s 走一个环节，最后一步发布时上报事件
  [1, 2, 3, 4].forEach((target) => {
    timers.push(
      setTimeout(() => {
        step.value = target;
        if (target === 4) {
          published.value = true;
          emitMedicalEvent('aiRead', { patient: '李*明', dept: '检验科', detail: '血常规报告 AI 初审 + 发布（3 项异常）' });
        }
      }, target * 2400),
    );
  });
});

onUnmounted(() => timers.forEach((t) => clearTimeout(t)));

const flags = [
  { name: '白细胞', v: '11.2', unit: '10⁹/L', dir: 'up', ref: '3.5 – 9.5' },
  { name: '中性粒细胞', v: '78.4', unit: '%', dir: 'up', ref: '40 – 75' },
  { name: '血红蛋白', v: '118', unit: 'g/L', dir: 'down', ref: '130 – 175' },
];
</script>

<template>
  <div class="lb-page">
    <header class="lb-head">
      <div class="lb-nav">
        <span class="lb-back" @click="props.onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <div class="lb-title">
          <b>检验报告进度</b>
          <small>检验号 A 1042 · 李*明 · 门诊</small>
        </div>
        <span class="lb-help"><SvgIcon icon="mdi:headset" :size="18" color="#fff" /></span>
      </div>
      <div class="lb-items">
        <span>血常规</span>
        <span>CRP</span>
        <span class="muted">2 管 · 紫帽 / 黄帽</span>
      </div>
    </header>

    <section class="lb-hero">
      <div class="lb-hero-top">
        <span class="lb-state" :style="{ color: stateColor, borderColor: stateColor + '55', background: stateColor + '14' }">
          {{ published ? '已发布' : '检验中' }}
        </span>
        <small>{{ published ? '12:26 出具 · 血常规 + CRP' : '预计 12:26 出具' }}</small>
      </div>
      <p class="lb-state-text">{{ stateText }}</p>
      <div class="lb-bar">
        <div class="lb-bar-fill" :style="{ width: pct + '%' }"></div>
      </div>
      <div class="lb-bar-meta">
        <span>采样 11:42</span>
        <span>TAT 2.4 h</span>
        <span>≤ 4 h 达标</span>
      </div>
    </section>

    <section class="lb-card">
      <div class="lb-sec"><b>流转节点</b><small>5 环节 · 实时同步</small></div>
      <div class="lb-line">
        <div
          v-for="(s, i) in steps"
          :key="s.name"
          class="lb-node"
          :class="{ done: i < step, active: i === step && !published, now: i === step && published }"
        >
          <div class="lb-node-rail">
            <span class="lb-dot"></span>
            <i v-if="i < steps.length - 1" class="lb-rail"></i>
          </div>
          <div class="lb-node-body">
            <div class="lb-node-top">
              <b>{{ s.name }}</b>
              <em>{{ s.t }}</em>
            </div>
            <small>{{ s.note }}</small>
          </div>
        </div>
      </div>
    </section>

    <section class="lb-card">
      <div class="lb-sec"><b>标本与检测信息</b><small>院内 LIS 已核对</small></div>
      <div class="lb-spec">
        <div><em>采样人</em><b>张* 护士 · 门诊采血室</b></div>
        <div><em>容器</em><b>紫帽 2 mL / 黄帽 3 mL</b></div>
        <div><em>检测项目</em><b>血常规 24 项 + CRP</b></div>
        <div><em>临床提示</em><b>发热待查 · 门诊</b></div>
      </div>
    </section>

    <section v-if="step >= 2" class="lb-card">
      <div class="lb-sec"><b>AI 初审发现</b><small>12 项中 3 项异常</small></div>
      <div class="lb-flags">
        <div v-for="f in flags" :key="f.name" class="lb-flag">
          <b>{{ f.name }}</b>
          <span :class="f.dir">{{ f.v }} <small>{{ f.unit }}</small></span>
          <em>参考 {{ f.ref }}</em>
        </div>
      </div>
      <p class="lb-flag-note">
        <SvgIcon icon="mdi:robot-outline" :size="13" color="#0b8f96" />
        AI 已标注 3 项轻度异常，医师复核未改写结论；本次无危急值，危急值按 30 min 内电话通报执行。
      </p>
    </section>

    <section class="lb-card lb-tip">
      <div class="lb-tip-row">
        <SvgIcon icon="mdi:shield-check-outline" :size="16" color="#0b8f96" />
        <p>报告经检验医师签名后自动解锁，AI 解读仅作参考，不替代门诊诊断。</p>
      </div>
    </section>

    <div class="lb-actions">
      <span class="lb-btn ghost" @click="props.onBack">回首页</span>
      <span class="lb-btn" :class="{ dim: !published }" @click="published ? props.onOpen?.('report') : null">
        {{ published ? '查看 AI 解读' : '报告生成中…' }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.lb-page {
  min-height: 100vh;
  width: 100vw;
  max-width: 430px;
  margin: 0 auto;
  overflow-x: hidden;
  padding-bottom: 84px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.lb-head {
  background: linear-gradient(150deg, #10b3ae 0%, #0b8f96 62%, #0a7f8b 100%);
  padding: 14px 16px 40px;
  border-radius: 0 0 18px 18px;
}
.lb-nav { display: flex; align-items: center; gap: 10px; }
.lb-back, .lb-help { width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; }
.lb-title { flex: 1; display: flex; flex-direction: column; gap: 3px; }
.lb-title b { font-size: 16px; color: #fff; }
.lb-title small { font-size: 11px; color: rgba(255, 255, 255, 0.74); }
.lb-items { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
.lb-items span {
  font-size: 10.5px; color: #eafffb; padding: 3px 9px; border-radius: 8px;
  background: rgba(255, 255, 255, 0.16); border: 1px solid rgba(255, 255, 255, 0.2);
}
.lb-items .muted { background: transparent; border-color: transparent; color: rgba(255, 255, 255, 0.6); padding-left: 0; }

.lb-hero {
  margin: -26px 12px 0; background: #fff; border-radius: 16px; padding: 14px;
  box-shadow: 0 10px 22px rgba(16, 60, 80, 0.12);
}
.lb-hero-top { display: flex; align-items: center; justify-content: space-between; }
.lb-state {
  font-size: 11px; padding: 3px 9px; border-radius: 8px; border: 1px solid; font-weight: 600;
}
.lb-hero-top small { font-size: 10.5px; color: #97a3b0; }
.lb-state-text { margin: 9px 0 11px; font-size: 16px; font-weight: 700; color: #17202b; }
.lb-bar { height: 6px; border-radius: 4px; background: #edf2f5; overflow: hidden; }
.lb-bar-fill { height: 100%; border-radius: 4px; background: linear-gradient(90deg, #6fd8cd, #0b8f96); transition: width 0.9s ease; }
.lb-bar-meta { display: flex; justify-content: space-between; margin-top: 7px; font-size: 10px; color: #97a3b0; }

.lb-card {
  margin: 10px 12px 0; background: #fff; border-radius: 15px; padding: 14px;
  box-shadow: 0 4px 14px rgba(16, 60, 80, 0.06);
}
.lb-sec { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 12px; }
.lb-sec b { font-size: 14px; }
.lb-sec small { font-size: 10.5px; color: #97a3b0; }

.lb-line { display: flex; flex-direction: column; }
.lb-node { display: flex; gap: 10px; }
.lb-node-rail { flex: none; width: 12px; display: flex; flex-direction: column; align-items: center; }
.lb-dot {
  width: 9px; height: 9px; border-radius: 50%; margin-top: 5px;
  background: #dbe3e8; border: 1px solid #dbe3e8; flex: none;
}
.lb-node.done .lb-dot { background: #9fe0d8; border-color: #9fe0d8; }
.lb-node.active .lb-dot { background: #0b8f96; border-color: #0b8f96; box-shadow: 0 0 0 4px rgba(11, 143, 150, 0.12); }
.lb-node.now .lb-dot { background: #48b368; border-color: #48b368; box-shadow: 0 0 0 4px rgba(72, 179, 104, 0.12); }
.lb-rail { flex: 1; width: 1px; background: #e9eff3; margin: 2px 0; }
.lb-node.done .lb-rail { background: #c9ece7; }
.lb-node-body { flex: 1; padding-bottom: 14px; }
.lb-node-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.lb-node-top b { font-size: 13px; font-weight: 600; }
.lb-node.active .lb-node-top b, .lb-node.now .lb-node-top b { color: #0b8f96; }
.lb-node-top em { font-style: normal; font-size: 10.5px; color: #97a3b0; flex: none; }
.lb-node-body small { display: block; margin-top: 3px; font-size: 10.5px; line-height: 1.55; color: #8b97a4; }
.lb-node:not(.done):not(.active):not(.now) .lb-node-body small { color: #b2bcc6; }

.lb-spec { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
.lb-spec div { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.lb-spec em { font-style: normal; font-size: 9.5px; color: #9aa6b2; }
.lb-spec b { font-size: 11.5px; font-weight: 600; color: #3b4755; line-height: 1.45; }

.lb-flags { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.lb-flag {
  padding: 9px 8px; border-radius: 10px; background: #f7fafc;
  border: 1px solid #edf2f6; display: flex; flex-direction: column; gap: 4px;
}
.lb-flag b { font-size: 11px; color: #3b4755; font-weight: 600; }
.lb-flag span { font-size: 15px; font-weight: 700; }
.lb-flag span.up { color: #d9694f; }
.lb-flag span.down { color: #c58a2a; }
.lb-flag span small { font-size: 9px; font-weight: 400; color: #97a3b0; margin-left: 1px; }
.lb-flag em { font-style: normal; font-size: 9px; color: #a3afbb; }
.lb-flag-note {
  margin: 10px 0 0; font-size: 11px; line-height: 1.65; color: #5c6975;
  background: #f5fbfa; border-left: 2px solid #9fe0d8; border-radius: 0 8px 8px 0;
  padding: 8px 10px; display: flex; gap: 5px;
}
.lb-flag-note :deep(svg) { flex: none; margin-top: 2px; }

.lb-tip { padding: 11px 13px; }
.lb-tip-row { display: flex; gap: 7px; align-items: flex-start; }
.lb-tip-row p { margin: 0; font-size: 10.5px; line-height: 1.6; color: #8b97a4; }

.lb-actions {
  position: fixed; bottom: 0; left: 50%; transform: translateX(-50%);
  width: 100%; max-width: 430px; display: flex; gap: 10px;
  padding: 10px 14px 14px; background: rgba(255, 255, 255, 0.96);
  border-top: 1px solid #e8edf2; backdrop-filter: blur(8px);
}
.lb-btn {
  flex: 1; height: 42px; border-radius: 21px; font-size: 13.5px;
  display: flex; align-items: center; justify-content: center;
  background: #0fa3a3; color: #fff; font-weight: 600;
}
.lb-btn.ghost { background: #fff; color: #0b8f96; border: 1px solid #b7e5df; font-weight: 500; flex: 0 0 36%; }
.lb-btn.dim { background: #dbe7e9; color: #8fa5ab; font-weight: 500; }
</style>
