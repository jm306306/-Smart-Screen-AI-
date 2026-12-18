<script setup lang="ts">
/**
 * 患者端 · AI 报告解读
 * 对标：自动读取解析 / 智能分析解读 / 个性化建议 / 历史趋势对比
 */
defineProps<{ onBack: () => void }>();

import { onMounted } from 'vue';
import { emitMedicalEvent } from './live';
onMounted(() => emitMedicalEvent('report', { patient: '李*明', dept: '检验科', detail: '打开血常规报告 AI 解读' }));

const abilities = [
  { icon: 'mdi:file-import-outline', label: '自动读取解析' },
  { icon: 'mdi:brain', label: '智能分析解读' },
  { icon: 'mdi:lightbulb-on-outline', label: '个性化建议' },
  { icon: 'mdi:chart-line', label: '历史趋势对比' },
];

const abnormal = [
  {
    name: '白细胞计数',
    value: '11.2',
    unit: '10⁹/L',
    ref: '3.5 – 9.5',
    dir: 'up',
    level: '轻度升高',
    read: '较参考上限高 18%，常见于细菌感染早期或应激反应；若伴发热、咽痛，建议结合 CRP 一并判断。',
  },
  {
    name: '中性粒细胞比例',
    value: '78.4',
    unit: '%',
    ref: '40 – 75',
    dir: 'up',
    level: '轻度升高',
    read: '与白细胞同步升高，提示急性炎症可能，符合感染早期表现。',
  },
  {
    name: '血红蛋白',
    value: '118',
    unit: 'g/L',
    ref: '130 – 175',
    dir: 'down',
    level: '轻度偏低',
    read: '低于参考下限 9%，多为近期失血、营养摄入不足或慢性炎症所致，暂不需处理，建议 1 个月后复查。',
  },
];

const trend = [
  { date: '10-18', v: 8.6 },
  { date: '11-17', v: 9.4 },
  { date: '12-17', v: 11.2 },
];

const suggestions = [
  { icon: 'mdi:calendar-refresh-outline', text: '3–5 天后复查血常规 + C 反应蛋白', level: '优先' },
  { icon: 'mdi:thermometer', text: '每日早晚测温，体温 ≥ 38.5 ℃ 或持续 3 天就诊', level: '观察' },
  { icon: 'mdi:food-apple-outline', text: '增加红肉、动物肝脏摄入，配合维生素 C 促进铁吸收', level: '生活' },
];
</script>

<template>
  <div class="rp-page">
    <header class="rp-head">
      <div class="rp-nav">
        <span class="rp-back" @click="onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <div class="rp-title">
          <b>AI 报告解读</b>
          <small>血常规 · 12 月 17 日 · 检验科</small>
        </div>
        <span class="rp-share"><SvgIcon icon="mdi:share-variant-outline" :size="18" color="#fff" /></span>
      </div>

      <div class="rp-abilities">
        <div v-for="a in abilities" :key="a.label" class="rp-ability">
          <SvgIcon :icon="a.icon" :size="16" color="#eafffb" />
          <small>{{ a.label }}</small>
        </div>
      </div>
    </header>

    <section class="rp-card rp-summary">
      <div class="rp-sum-left">
        <span class="rp-tag">AI 结论</span>
        <p><b>12 项指标中 3 项轻度异常</b>，整体风险偏低，以感染早期与轻度贫血倾向为主。</p>
      </div>
      <span class="rp-risk">低风险</span>
    </section>

    <section class="rp-card">
      <div class="rp-sec"><b>异常项解读</b><small>3 / 12 项</small></div>
      <div v-for="item in abnormal" :key="item.name" class="rp-item">
        <div class="rp-item-top">
          <b>{{ item.name }}</b>
          <span class="rp-val" :class="item.dir">
            {{ item.value }}<small>{{ item.unit }}</small>
            <SvgIcon :icon="item.dir === 'up' ? 'mdi:arrow-up' : 'mdi:arrow-down'" :size="12" />
          </span>
        </div>
        <div class="rp-item-meta">
          <span>参考 {{ item.ref }}</span>
          <em :class="item.dir">{{ item.level }}</em>
        </div>
        <p class="rp-item-read"><SvgIcon icon="mdi:robot-outline" :size="13" color="#0b8f96" />{{ item.read }}</p>
      </div>
      <div class="rp-more">其余 9 项均在参考范围内，未发现需要关注的异常。</div>
    </section>

    <section class="rp-card">
      <div class="rp-sec"><b>历史趋势对比</b><small>近 3 次 · 白细胞</small></div>
      <div class="rp-trend">
        <div v-for="(t, i) in trend" :key="t.date" class="rp-trend-col">
          <span class="rp-trend-v">{{ t.v }}</span>
          <div class="rp-bar" :style="{ height: `${28 + i * 14}px` }"></div>
          <small>{{ t.date }}</small>
        </div>
        <div class="rp-trend-note">
          <SvgIcon icon="mdi:trending-up" :size="15" color="#d9694f" />
          <span>白细胞连续 2 次上升，本次越过参考上限 18%，建议与感染症状一并复核。</span>
        </div>
      </div>
    </section>

    <section class="rp-card">
      <div class="rp-sec"><b>个性化建议</b><small>按优先级排序</small></div>
      <div v-for="s in suggestions" :key="s.text" class="rp-sug">
        <span class="rp-sug-icon"><SvgIcon :icon="s.icon" :size="18" color="#0b8f96" /></span>
        <p>{{ s.text }}</p>
        <em>{{ s.level }}</em>
      </div>
    </section>

    <p class="rp-note">本解读由 AI 生成并经检验医师规则库校验，仅作参考，不替代门诊诊断。</p>

    <div class="rp-actions">
      <span class="rp-btn ghost">保存报告</span>
      <span class="rp-btn" @click="onBack">问医生</span>
    </div>
  </div>
</template>

<style scoped>
.rp-page {
  min-height: 100vh;
  width: 100vw;
  max-width: 430px;
  margin: 0 auto;
  overflow-x: hidden;
  padding-bottom: 82px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.rp-head {
  background: linear-gradient(150deg, #10b3ae 0%, #0b8f96 62%, #0a7f8b 100%);
  padding: 14px 16px 40px;
  border-radius: 0 0 18px 18px;
}
.rp-nav { display: flex; align-items: center; gap: 10px; }
.rp-back { width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; }
.rp-title { display: flex; flex-direction: column; gap: 3px; flex: 1; }
.rp-title b { font-size: 16px; color: #fff; }
.rp-title small { font-size: 11px; color: rgba(255, 255, 255, 0.72); }
.rp-share { width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; }
.rp-abilities { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-top: 16px; }
.rp-ability {
  display: flex; flex-direction: column; align-items: center; gap: 5px;
  padding: 8px 4px; border-radius: 10px;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.2);
}
.rp-ability small { font-size: 9.5px; color: #eafffb; text-align: center; }

.rp-card {
  margin: 10px 12px 0; background: #fff; border-radius: 15px; padding: 14px;
  box-shadow: 0 4px 14px rgba(16, 60, 80, 0.06);
}
.rp-summary { margin-top: -26px; display: flex; align-items: flex-start; gap: 10px; box-shadow: 0 10px 22px rgba(16, 60, 80, 0.12); }
.rp-sum-left { flex: 1; }
.rp-tag {
  display: inline-block; font-size: 10px; color: #0b8f96; background: #e3f6f4;
  border-radius: 6px; padding: 2px 7px; margin-bottom: 8px;
}
.rp-summary p { margin: 0; font-size: 12.5px; line-height: 1.7; color: #3b4755; }
.rp-summary p b { color: #12190f; }
.rp-risk {
  flex: none; font-size: 11px; color: #48b368; border: 1px solid #ccead7;
  background: #f2faf4; border-radius: 9px; padding: 4px 8px;
}

.rp-sec { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 10px; }
.rp-sec b { font-size: 14px; }
.rp-sec small { font-size: 10.5px; color: #97a3b0; }

.rp-item { padding: 10px 0; border-top: 1px dashed #eef2f6; }
.rp-item:first-of-type { border-top: 0; padding-top: 2px; }
.rp-item-top { display: flex; align-items: baseline; justify-content: space-between; }
.rp-item-top b { font-size: 13px; }
.rp-val { font-size: 17px; font-weight: 700; display: inline-flex; align-items: baseline; gap: 2px; }
.rp-val small { font-size: 10px; font-weight: 400; color: #97a3b0; margin-left: 2px; }
.rp-val.up { color: #d9694f; }
.rp-val.down { color: #c58a2a; }
.rp-item-meta { display: flex; align-items: center; gap: 8px; margin-top: 3px; font-size: 10.5px; color: #97a3b0; }
.rp-item-meta em { font-style: normal; padding: 1px 6px; border-radius: 6px; }
.rp-item-meta em.up { color: #d9694f; background: #fdf1ed; }
.rp-item-meta em.down { color: #c58a2a; background: #fdf6e9; }
.rp-item-read {
  margin: 8px 0 0; font-size: 11.5px; line-height: 1.65; color: #5c6975;
  background: #f5fbfa; border-left: 2px solid #9fe0d8; border-radius: 0 8px 8px 0;
  padding: 7px 9px; display: flex; gap: 5px;
}
.rp-item-read :deep(svg) { flex: none; margin-top: 2px; }
.rp-more { margin-top: 8px; font-size: 11px; color: #8b97a4; background: #f7f9fb; border-radius: 8px; padding: 8px 10px; }

.rp-trend { display: flex; align-items: flex-end; gap: 14px; padding: 4px 2px 0; }
.rp-trend-col { display: flex; flex-direction: column; align-items: center; gap: 5px; }
.rp-trend-v { font-size: 12px; font-weight: 600; color: #0b8f96; }
.rp-bar { width: 26px; border-radius: 6px 6px 0 0; background: linear-gradient(180deg, #6fd8cd, #d9f3f0); }
.rp-trend-col small { font-size: 9.5px; color: #97a3b0; }
.rp-trend-note { flex: 1; display: flex; gap: 6px; font-size: 11px; line-height: 1.6; color: #5c6975; padding-left: 6px; }
.rp-trend-note :deep(svg) { flex: none; margin-top: 2px; }

.rp-sug { display: flex; align-items: flex-start; gap: 9px; padding: 9px 0; border-top: 1px solid #f2f5f8; }
.rp-sug:first-of-type { border-top: 0; padding-top: 2px; }
.rp-sug-icon {
  width: 30px; height: 30px; border-radius: 9px; background: #e9f7f5;
  display: flex; align-items: center; justify-content: center; flex: none;
}
.rp-sug p { flex: 1; margin: 0; font-size: 12px; line-height: 1.6; color: #3b4755; }
.rp-sug em { font-style: normal; font-size: 10px; color: #0b8f96; background: #edf8f6; padding: 2px 7px; border-radius: 6px; flex: none; }

.rp-note { margin: 12px 18px 0; font-size: 10px; color: #9aa6b2; line-height: 1.6; text-align: center; }
.rp-actions {
  position: fixed; bottom: 0; left: 50%; transform: translateX(-50%);
  width: 100%; max-width: 430px; display: flex; gap: 10px;
  padding: 10px 14px 14px; background: rgba(255, 255, 255, 0.96);
  border-top: 1px solid #e8edf2; backdrop-filter: blur(8px);
}
.rp-btn {
  flex: 1; height: 42px; border-radius: 21px; font-size: 13.5px;
  display: flex; align-items: center; justify-content: center;
  background: #0fa3a3; color: #fff; font-weight: 600;
}
.rp-btn.ghost { background: #fff; color: #0b8f96; border: 1px solid #b7e5df; font-weight: 500; flex: 0 0 40%; }
</style>
