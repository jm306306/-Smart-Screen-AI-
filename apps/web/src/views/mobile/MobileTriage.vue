<script setup lang="ts">
/**
 * 患者端 · 智能导诊
 * 症状描述 → AI 追问 → 推荐科室与医生 → 就医路径建议
 */
defineProps<{ onBack: () => void }>();

import { onMounted } from 'vue';
import { emitMedicalEvent } from './live';
onMounted(() => emitMedicalEvent('triage', { patient: '李*明', dept: '心血管内科', detail: '智能导诊完成，推荐心血管内科 92%' }));

const answers = [
  { q: '是否伴胸闷、心慌？', a: '偶尔心慌' },
  { q: '最近是否熬夜或应酬较多？', a: '连续加班一周' },
  { q: '直系亲属有高血压吗？', a: '父亲有高血压' },
];

const ranked = [
  { dept: '心血管内科', match: 92, why: '晨起头晕 + 血压 152/96 + 家族史', tag: '首选' },
  { dept: '神经内科', match: 76, why: '头晕需排除颈源性与前庭因素', tag: '次选' },
  { dept: '全科医学', match: 68, why: '首诊筛查与慢病建档', tag: '备选' },
];

const warning = ['胸痛持续 > 15 分钟', '言语不清 / 一侧肢体无力', '血压 ≥ 180/110 伴视物模糊'];
</script>

<template>
  <div class="tz-page">
    <header class="tz-head">
      <div class="tz-nav">
        <span class="tz-back" @click="onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <div>
          <b>智能导诊</b>
          <small>AI 初筛 · 不替代急诊分诊</small>
        </div>
      </div>
    </header>

    <section class="tz-card tz-input">
      <span class="tz-label">您哪里不舒服</span>
      <p>这两天早上起来头晕，自己量血压 152/96，平时没吃过药，偶尔心慌。</p>
      <div class="tz-input-foot">
        <span><SvgIcon icon="mdi:microphone-outline" :size="15" color="#0b8f96" /> 语音补充</span>
        <span class="tz-reask"><SvgIcon icon="mdi:refresh" :size="14" color="#8b97a4" /> 重新描述</span>
      </div>
    </section>

    <section class="tz-card">
      <div class="tz-sec"><b>AI 追问</b><small>已自动补全病史</small></div>
      <div v-for="a in answers" :key="a.q" class="tz-qa">
        <p class="tz-q">{{ a.q }}</p>
        <span class="tz-a">{{ a.a }}</span>
      </div>
    </section>

    <section class="tz-card">
      <div class="tz-sec"><b>推荐科室</b><small>按匹配度排序</small></div>
      <div v-for="(d, i) in ranked" :key="d.dept" class="tz-dept" :class="{ top: i === 0 }">
        <div class="tz-dept-main">
          <div class="tz-dept-line">
            <b>{{ d.dept }}</b>
            <span class="tz-tag">{{ d.tag }}</span>
            <em>{{ d.match }}%</em>
          </div>
          <small>{{ d.why }}</small>
        </div>
        <div class="tz-bar"><i :style="{ width: d.match + '%' }"></i></div>
      </div>
    </section>

    <section class="tz-card tz-plan">
      <div class="tz-sec"><b>就医建议</b><small>72 小时内</small></div>
      <div class="tz-step">
        <span class="tz-step-no">1</span>
        <p>3 日内挂 <b>心血管内科</b> 门诊，同步预约 24 小时动态血压监测。</p>
      </div>
      <div class="tz-step">
        <span class="tz-step-no">2</span>
        <p>就诊前连续 3 天早晚各测一次血压并记录，供医生判断分级。</p>
      </div>
      <div class="tz-step">
        <span class="tz-step-no">3</span>
        <p>如需快速确认，可先发起 <b>在线问诊</b>，由医生决定是否提前用药。</p>
      </div>
    </section>

    <section class="tz-card tz-warn">
      <div class="tz-sec"><b>出现以下情况请立即急诊</b></div>
      <ul>
        <li v-for="w in warning" :key="w">{{ w }}</li>
      </ul>
    </section>

    <div class="tz-actions">
      <span class="tz-btn ghost">换个科室</span>
      <span class="tz-btn" @click="onBack">去挂号</span>
    </div>
  </div>
</template>

<style scoped>
.tz-page {
  min-height: 100vh; width: 100vw; max-width: 430px; margin: 0 auto;
  overflow-x: hidden; padding-bottom: 86px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.tz-head {
  background: linear-gradient(150deg, #10b3ae 0%, #0b8f96 62%, #0a7f8b 100%);
  padding: 14px 16px 36px;
  border-radius: 0 0 18px 18px;
}
.tz-nav { display: flex; align-items: center; gap: 8px; }
.tz-back { width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; }
.tz-nav b { font-size: 16px; color: #fff; display: block; }
.tz-nav small { font-size: 10.5px; color: rgba(255, 255, 255, 0.72); }

.tz-card {
  margin: 10px 12px 0; background: #fff; border-radius: 15px; padding: 14px;
  box-shadow: 0 4px 14px rgba(16, 60, 80, 0.06);
}
.tz-input { margin-top: -22px; box-shadow: 0 10px 22px rgba(16, 60, 80, 0.12); }
.tz-label { font-size: 10px; color: #0b8f96; background: #e3f6f4; border-radius: 6px; padding: 2px 7px; }
.tz-input p { margin: 9px 0 0; font-size: 13px; line-height: 1.75; color: #22303e; }
.tz-input-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; padding-top: 9px; border-top: 1px dashed #edf1f5; }
.tz-input-foot span { display: inline-flex; align-items: center; gap: 4px; font-size: 10.5px; color: #0b8f96; }
.tz-reask { color: #8b97a4 !important; }

.tz-sec { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 9px; }
.tz-sec b { font-size: 14px; }
.tz-sec small { font-size: 10.5px; color: #97a3b0; }

.tz-qa { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 0; border-top: 1px solid #f4f7f9; }
.tz-qa:first-of-type { border-top: 0; padding-top: 0; }
.tz-q { margin: 0; font-size: 11.5px; color: #5c6975; }
.tz-a { flex: none; font-size: 10.5px; color: #0b8f96; background: #edf8f6; border-radius: 7px; padding: 3px 8px; }

.tz-dept { padding: 9px 0; border-top: 1px solid #f4f7f9; }
.tz-dept:first-of-type { border-top: 0; padding-top: 0; }
.tz-dept-line { display: flex; align-items: center; gap: 7px; }
.tz-dept-line b { font-size: 13px; }
.tz-tag { font-size: 9.5px; color: #8b97a4; border: 1px solid #e6ebf0; border-radius: 6px; padding: 1px 6px; }
.tz-dept.top .tz-tag { color: #0b8f96; border-color: #b7e5df; background: #f2fbfa; }
.tz-dept-line em { margin-left: auto; font-style: normal; font-size: 12px; color: #0b8f96; font-weight: 600; }
.tz-dept small { display: block; font-size: 10.5px; color: #8b97a4; margin-top: 4px; line-height: 1.5; }
.tz-bar { height: 3px; border-radius: 2px; background: #f0f4f7; margin-top: 8px; overflow: hidden; }
.tz-bar i { display: block; height: 100%; border-radius: 2px; background: linear-gradient(90deg, #6fd8cd, #0fa3a3); }

.tz-step { display: flex; gap: 9px; align-items: flex-start; padding: 7px 0; border-top: 1px solid #f4f7f9; }
.tz-step:first-of-type { border-top: 0; padding-top: 0; }
.tz-step-no {
  width: 18px; height: 18px; border-radius: 50%; flex: none; margin-top: 1px;
  background: #e9f7f5; color: #0b8f96; font-size: 10px; font-weight: 700;
  display: flex; align-items: center; justify-content: center;
}
.tz-step p { margin: 0; font-size: 11.5px; line-height: 1.65; color: #3b4755; }
.tz-step p b { color: #0b8f96; }

.tz-warn ul { margin: 0; padding-left: 16px; }
.tz-warn li { font-size: 11.5px; color: #c0523c; line-height: 1.8; }

.tz-actions {
  position: fixed; bottom: 0; left: 50%; transform: translateX(-50%);
  width: 100%; max-width: 430px; display: flex; gap: 10px;
  padding: 10px 14px 14px; background: rgba(255, 255, 255, 0.96);
  border-top: 1px solid #e8edf2; backdrop-filter: blur(8px);
}
.tz-btn {
  flex: 1; height: 42px; border-radius: 21px; font-size: 13.5px; font-weight: 600;
  display: flex; align-items: center; justify-content: center;
  background: #0fa3a3; color: #fff;
}
.tz-btn.ghost { flex: 0 0 38%; background: #fff; color: #0b8f96; border: 1px solid #b7e5df; font-weight: 500; }
</style>
