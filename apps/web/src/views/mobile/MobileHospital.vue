<script setup lang="ts">
/**
 * 患者端 · 医院
 * 业务语义：互联网医院也要回答"实体医院在哪、能不能来、找谁"，
 * 所以这一页放院区、地址、科室速查与互联网医院资质，而不是一张宣传图。
 */
import MobileTabBar from './MobileTabBar.vue';
import type { TabKey } from './MobileTabBar.vue';
import { ref } from 'vue';

type Target = 'home' | 'notice' | 'hospital' | 'mine' | 'triage' | 'consult' | 'report' | 'register' | 'imaging';
const props = defineProps<{ onOpen: (view: Target) => void; onTab: (key: TabKey) => void }>();

const campusList = [
  { key: 'main', name: '本部院区', addr: '北京市朝阳区建国路 88 号', tag: '三甲综合' },
  { key: 'east', name: '东院区', addr: '北京市朝阳区东四环中路 12 号', tag: '肿瘤 / 康复' },
];
const campus = ref('main');

const depts = [
  { name: '心血管内科', count: 26 },
  { name: '呼吸与危重症', count: 19 },
  { name: '内分泌科', count: 14 },
  { name: '消化内科', count: 21 },
  { name: '神经内科', count: 18 },
  { name: '骨科', count: 23 },
  { name: '妇产科', count: 27 },
  { name: '儿科', count: 16 },
  { name: '眼科', count: 12 },
];

const credential = [
  { k: '执业许可', v: '互联网医院执业许可证（京·互医 2026-001）' },
  { k: '在线医师', v: '386 人（主任 / 副主任医师 142 人）' },
  { k: '驻院药师', v: '42 人 · 处方双审核' },
  { k: '服务时间', v: '图文问诊 7×24 · 视频问诊 08:00–21:00' },
];

const actions = [
  { label: '一键导航', icon: 'mdi:navigation-variant-outline', color: '#0f8f86', bg: '#e8f7f4' },
  { label: '总机电话', icon: 'mdi:phone-outline', color: '#2e8bea', bg: '#eaf3fd' },
  { label: '在线客服', icon: 'mdi:headset', color: '#d9822b', bg: '#fdf3e7' },
  { label: '投诉建议', icon: 'mdi:message-alert-outline', color: '#7a6be8', bg: '#f0edfd' },
];
</script>

<template>
  <div class="hp-page">
    <header class="hp-head">
      <div class="hp-brand">
        <span class="hp-logo"><SvgIcon icon="mdi:hospital-building" :size="20" color="#fff" /></span>
        <div class="hp-brand-text">
          <b>智慧医疗 · 互联网医院</b>
          <small>三级甲等综合医院 · 互联网医院</small>
        </div>
        <span class="hp-badge">三甲</span>
      </div>
      <div class="hp-campuses">
        <button
          v-for="c in campusList"
          :key="c.key"
          type="button"
          class="hp-campus"
          :class="{ on: campus === c.key }"
          @click="campus = c.key"
        >
          <b>{{ c.name }}</b>
          <small>{{ c.tag }}</small>
        </button>
      </div>
    </header>

    <section class="hp-card">
      <div class="hp-addr">
        <SvgIcon icon="mdi:map-marker-outline" :size="18" color="#0b8f96" />
        <div>
          <b>{{ campusList.find((c) => c.key === campus)?.name }}</b>
          <small>{{ campusList.find((c) => c.key === campus)?.addr }}</small>
        </div>
        <span class="hp-dist">距你 3.2 km</span>
      </div>
      <div class="hp-meta">
        <span><i>门诊</i>08:00–17:30</span>
        <span><i>急诊</i>24 小时</span>
        <span><i>总机</i>010-6688 1200</span>
      </div>
      <div class="hp-actions">
        <div v-for="a in actions" :key="a.label" class="hp-action">
          <span class="hp-action-ic" :style="{ background: a.bg, color: a.color }">
            <SvgIcon :icon="a.icon" :size="17" />
          </span>
          <small>{{ a.label }}</small>
        </div>
      </div>
    </section>

    <section class="hp-card">
      <div class="hp-sec-head">
        <b>科室速查</b>
        <span @click="props.onOpen('register')">全部 42 个科室 ›</span>
      </div>
      <div class="hp-depts">
        <button v-for="d in depts" :key="d.name" type="button" class="hp-dept" @click="props.onOpen('register')">
          <b>{{ d.name }}</b>
          <small>{{ d.count }} 位医生在线</small>
        </button>
      </div>
    </section>

    <section class="hp-card hp-cred">
      <div class="hp-sec-head">
        <b>互联网医院资质</b>
        <span>监管平台可查</span>
      </div>
      <ul>
        <li v-for="c in credential" :key="c.k">
          <i>{{ c.k }}</i>
          <span>{{ c.v }}</span>
        </li>
      </ul>
      <p class="hp-note">
        线上仅限常见病、慢性病复诊；首诊、急危重症请到院或拨打 120。处方由驻院药师审核后配送。
      </p>
    </section>

    <p class="hp-foot">智慧医疗互联网医院 · 京·互医 2026-001</p>
    <MobileTabBar active="hospital" @select="props.onTab" />
  </div>
</template>

<style scoped>
.hp-page {
  min-height: 100vh;
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding-bottom: 68px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
  overflow-x: hidden;
}
.hp-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 15px 16px 14px;
  color: #fff;
}
.hp-brand {
  display: flex;
  align-items: center;
  gap: 9px;
}
.hp-logo {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.18);
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.hp-brand-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.hp-brand-text b {
  font-size: 15px;
}
.hp-brand-text small {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.8);
}
.hp-badge {
  font-size: 10px;
  border: 1px solid rgba(255, 255, 255, 0.55);
  border-radius: 9px;
  padding: 2px 7px;
}
.hp-campuses {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 9px;
  margin-top: 13px;
}
.hp-campus {
  font-family: inherit;
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.28);
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.92);
  border-radius: 11px;
  padding: 8px 10px;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;
}
.hp-campus b {
  font-size: 12.5px;
}
.hp-campus small {
  font-size: 10px;
  opacity: 0.78;
}
.hp-campus.on {
  background: #fff;
  border-color: #fff;
  color: #0b8f96;
}
.hp-campus.on small {
  opacity: 0.9;
}
.hp-card {
  margin: 10px 12px 0;
  background: #fff;
  border-radius: 14px;
  padding: 13px 14px;
  box-shadow: 0 2px 10px rgba(18, 52, 74, 0.05);
}
.hp-addr {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.hp-addr div {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.hp-addr b {
  font-size: 13.5px;
}
.hp-addr small {
  font-size: 11px;
  color: #77848f;
  line-height: 1.5;
}
.hp-dist {
  flex: none;
  font-size: 10.5px;
  color: #0b8f96;
  background: #eaf7f5;
  border-radius: 9px;
  padding: 3px 8px;
}
.hp-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin: 11px 0 12px;
  padding: 9px 0;
  border-top: 1px solid #f1f4f7;
  border-bottom: 1px solid #f1f4f7;
  font-size: 11px;
  color: #46535f;
}
.hp-meta i {
  font-style: normal;
  color: #9aa6b2;
  margin-right: 5px;
}
.hp-actions {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}
.hp-action {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.hp-action-ic {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.hp-action small {
  font-size: 10.5px;
  color: #5b6875;
}
.hp-sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 11px;
}
.hp-sec-head b {
  font-size: 13.5px;
}
.hp-sec-head span {
  font-size: 10.5px;
  color: #0b8f96;
  cursor: pointer;
}
.hp-depts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.hp-dept {
  appearance: none;
  color: #17202b;
  border: 1px solid #eef2f5;
  background: #f8fbfc;
  border-radius: 10px;
  padding: 9px 8px;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;
}
.hp-dept b {
  font-size: 11.5px;
  font-weight: 600;
}
.hp-dept small {
  font-size: 9.5px;
  color: #8b97a4;
}
.hp-cred ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.hp-cred li {
  display: flex;
  gap: 9px;
  font-size: 11px;
  line-height: 1.55;
}
.hp-cred li i {
  flex: none;
  font-style: normal;
  color: #0b8f96;
  background: #eaf7f5;
  border-radius: 7px;
  padding: 1px 7px;
  align-self: flex-start;
}
.hp-cred li span {
  color: #4c5a67;
}
.hp-note {
  margin: 12px 0 0;
  padding-top: 11px;
  border-top: 1px solid #f1f4f7;
  font-size: 10.5px;
  line-height: 1.65;
  color: #8b97a4;
}
.hp-foot {
  margin: 12px 18px 4px;
  font-size: 10px;
  color: #9aa6b2;
  text-align: center;
}
</style>
