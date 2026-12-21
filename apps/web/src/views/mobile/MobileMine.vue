<script setup lang="ts">
/**
 * 患者端 · 我的
 * 业务语义：这一页是患者的"资料柜 + 账单夹"，
 * 就诊卡、报告、处方、住院、家庭就诊人都要在这里能直达。
 */
import MobileTabBar from './MobileTabBar.vue';
import type { TabKey } from './MobileTabBar.vue';

type Target =
  | 'home'
  | 'notice'
  | 'hospital'
  | 'mine'
  | 'triage'
  | 'consult'
  | 'report'
  | 'register'
  | 'imaging'
  | 'record'
  | 'orders'
  | 'inpatient'
  | 'family'
  | 'fav'
  | 'settings'
  | 'results';
const props = defineProps<{ onOpen: (view: Target) => void; onTab: (key: TabKey) => void }>();

const stats: { label: string; value: number; view: Target }[] = [
  { label: '待就诊', value: 2, view: 'register' },
  { label: '报告', value: 5, view: 'report' },
  { label: '处方', value: 3, view: 'consult' },
  { label: '随访', value: 1, view: 'consult' },
];

const services: { label: string; icon: string; view: Target }[] = [
  { label: '我的挂号', icon: 'mdi:calendar-check-outline', view: 'register' },
  { label: '检查报告', icon: 'mdi:file-document-outline', view: 'results' },
  { label: '影像资料', icon: 'mdi:radiology-box-outline', view: 'results' },
  { label: '电子处方', icon: 'mdi:pill', view: 'consult' },
  { label: '住院记录', icon: 'mdi:bed-outline', view: 'inpatient' },
  { label: '缴费票据', icon: 'mdi:receipt-text-outline', view: 'orders' },
  { label: '健康档案', icon: 'mdi:folder-heart-outline', view: 'record' },
  { label: '我的收藏', icon: 'mdi:bookmark-outline', view: 'fav' },
  { label: '家庭医生签约', icon: 'mdi:account-heart-outline', view: 'family' },
  { label: '设置', icon: 'mdi:cog-outline', view: 'settings' },
];

const family = [
  { name: '李 * 明', rel: '本人', age: '42 岁', tone: '#0fa3a3' },
  { name: '王 * 芬', rel: '母亲', age: '68 岁', tone: '#2e8bea' },
  { name: '李 * 一', rel: '儿子', age: '4 岁', tone: '#d9822b' },
];

const cards = [
  { k: '就诊卡号', v: '6201 8823 4471', tip: '支持院内自助机扫码' },
  { k: '预存余额', v: '¥ 1,268.40', tip: '可退可转，实时到账' },
];
</script>

<template>
  <div class="mn-page">
    <header class="mn-head">
      <div class="mn-user">
        <span class="mn-avatar">李</span>
        <div class="mn-user-main">
          <b>李 * 明 <i>男 · 42 岁</i></b>
          <small>已实名认证 · 医保电子凭证已绑定</small>
        </div>
        <span class="mn-chip">本人在诊</span>
      </div>
      <div class="mn-stats">
        <div v-for="s in stats" :key="s.label" class="mn-stat" @click="props.onOpen(s.view)">
          <b>{{ s.value }}</b>
          <small>{{ s.label }}</small>
        </div>
      </div>
    </header>

    <section class="mn-card mn-cardlist">
      <div v-for="c in cards" :key="c.k" class="mn-card-row">
        <div>
          <small>{{ c.k }}</small>
          <b>{{ c.v }}</b>
        </div>
        <em>{{ c.tip }}</em>
      </div>
    </section>

    <section class="mn-card">
      <div class="mn-sec-head"><b>我的服务</b><span>全部 ›</span></div>
      <div class="mn-services">
        <div v-for="s in services" :key="s.label" class="mn-service" @click="props.onOpen(s.view)">
          <SvgIcon :icon="s.icon" :size="19" color="#0b8f96" />
          <small>{{ s.label }}</small>
        </div>
      </div>
    </section>

    <section class="mn-card">
      <div class="mn-sec-head"><b>家庭就诊人</b><span>最多 8 位</span></div>
      <div class="mn-family">
        <div v-for="f in family" :key="f.name" class="mn-fam">
          <span class="mn-fam-av" :style="{ background: f.tone }">{{ f.name.slice(0, 1) }}</span>
          <b>{{ f.name }}</b>
          <small>{{ f.rel }} · {{ f.age }}</small>
        </div>
        <div class="mn-fam mn-fam-add">
          <span class="mn-fam-av add"><SvgIcon icon="mdi:plus" :size="18" color="#0b8f96" /></span>
          <b>添加</b>
          <small>绑定亲情账号</small>
        </div>
      </div>
    </section>

    <section class="mn-card mn-tips">
      <span><SvgIcon icon="mdi:shield-check-outline" :size="16" color="#48b368" />健康数据加密存储，仅本人与接诊医师可见</span>
      <span><SvgIcon icon="mdi:information-outline" :size="16" color="#9aa6b2" />在线诊断仅限复诊，急危重症请拨打 120</span>
    </section>

    <MobileTabBar active="mine" @select="props.onTab" />
  </div>
</template>

<style scoped>
.mn-page {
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
.mn-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 16px 16px 0;
  color: #fff;
}
.mn-user {
  display: flex;
  align-items: center;
  gap: 10px;
}
.mn-avatar {
  width: 46px;
  height: 46px;
  border-radius: 15px;
  flex: none;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.36);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 17px;
  font-weight: 700;
}
.mn-user-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.mn-user-main b {
  font-size: 15px;
}
.mn-user-main b i {
  font-style: normal;
  font-size: 10.5px;
  font-weight: 400;
  color: rgba(255, 255, 255, 0.82);
  margin-left: 5px;
}
.mn-user-main small {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.78);
}
.mn-chip {
  flex: none;
  font-size: 10px;
  border: 1px solid rgba(255, 255, 255, 0.5);
  border-radius: 10px;
  padding: 3px 8px;
}
.mn-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-top: 15px;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 12px 12px 0 0;
  padding: 10px 0 11px;
}
.mn-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  cursor: pointer;
  border-right: 1px solid rgba(255, 255, 255, 0.16);
}
.mn-stat:last-child {
  border-right: 0;
}
.mn-stat b {
  font-size: 16px;
  font-weight: 700;
}
.mn-stat small {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.8);
}
.mn-card {
  margin: 10px 12px 0;
  background: #fff;
  border-radius: 14px;
  padding: 13px 14px;
  box-shadow: 0 2px 10px rgba(18, 52, 74, 0.05);
}
.mn-card:first-of-type {
  margin-top: 10px;
}
.mn-cardlist {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
}
.mn-card-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.mn-card-row div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.mn-card-row small {
  font-size: 10px;
  color: #9aa6b2;
}
.mn-card-row b {
  font-size: 13px;
  letter-spacing: 0.6px;
}
.mn-card-row em {
  font-style: normal;
  font-size: 10px;
  color: #8b97a4;
  text-align: right;
}
.mn-sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 11px;
}
.mn-sec-head b {
  font-size: 13.5px;
}
.mn-sec-head span {
  font-size: 10.5px;
  color: #9aa6b2;
}
.mn-services {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px 4px;
}
.mn-service {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
.mn-service small {
  font-size: 9.8px;
  color: #5b6875;
  text-align: center;
  white-space: nowrap;
}
.mn-family {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.mn-fam {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.mn-fam-av {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}
.mn-fam-av.add {
  background: #f2fbfa;
  border: 1px dashed #9dd8d2;
  color: #0b8f96;
}
.mn-fam b {
  font-size: 11px;
  font-weight: 600;
}
.mn-fam small {
  font-size: 9.5px;
  color: #8b97a4;
}
.mn-tips {
  display: flex;
  flex-direction: column;
  gap: 9px;
  background: #fbfdfd;
}
.mn-tips span {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 10.5px;
  color: #7f8c9b;
  line-height: 1.5;
}
</style>
