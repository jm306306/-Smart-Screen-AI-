<script setup lang="ts">
/**
 * 患者端 · 设置
 * 业务语义：提醒开关要说明"关掉会漏掉什么"，授权项要区分"已授权/未授权"，
 * 因为互联网医院的合规点就在这两块。
 */
import { ref } from 'vue';

const props = defineProps<{ onBack: () => void }>();

interface Switch {
  k: string;
  label: string;
  desc: string;
  on: boolean;
}
const switches = ref<Switch[]>([
  { k: 'visit', label: '就诊提醒', desc: '挂号、取号、叫号前 30 分钟推送', on: true },
  { k: 'report', label: '检验报告与影像', desc: '报告发布、危急值通报立即推送', on: true },
  { k: 'drug', label: '用药提醒', desc: '按处方时间每日 2 次提醒服药', on: true },
  { k: 'follow', label: '随访与慢病外呼', desc: '家庭医生随访、血压未上传提醒', on: false },
]);
const toggle = (k: string) => {
  const s = switches.value.find((x) => x.k === k);
  if (s) s.on = !s.on;
};

const auths = ref([
  { k: 'yb', label: '医保电子凭证', desc: '用于在线结算与移动支付', state: '已授权' },
  { k: 'emr', label: '健康档案共享', desc: '医生接诊时调阅历史就诊与用药', state: '已授权' },
  { k: 'pacs', label: '影像原始数据调阅', desc: '外院会诊时调阅 DICOM 原片', state: '未授权' },
]);
const grant = (k: string) => {
  const a = auths.value.find((x) => x.k === k);
  if (a) a.state = '已授权';
};

const font = ref<'标准' | '大'>('标准');
const cache = ref('12.4 MB');
const cleared = ref(false);
const clear = () => {
  cache.value = '0 B';
  cleared.value = true;
};

const signed = ref(false);
</script>

<template>
  <div class="st">
    <header class="st-head">
      <div class="st-nav">
        <span class="st-back" @click="props.onBack"><svg class="ic-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" /></svg></span>
        <b>设置</b>
      </div>
    </header>

    <section class="st-card">
      <div class="st-sec"><b>通知与提醒</b><small>关闭后仅在消息中心可见</small></div>
      <div v-for="s in switches" :key="s.k" class="st-row" @click="toggle(s.k)">
        <div class="st-row-main">
          <b>{{ s.label }}</b>
          <small>{{ s.desc }}</small>
        </div>
        <span class="st-sw" :class="{ on: s.on }"><i /></span>
      </div>
    </section>

    <section class="st-card">
      <div class="st-sec"><b>隐私与授权</b><small>可随时撤回</small></div>
      <div v-for="a in auths" :key="a.k" class="st-row">
        <div class="st-row-main">
          <b>{{ a.label }}</b>
          <small>{{ a.desc }}</small>
        </div>
        <span v-if="a.state === '已授权'" class="st-chip ok">已授权</span>
        <span v-else class="st-chip warn" @click="grant(a.k)">去授权</span>
      </div>
    </section>

    <section class="st-card">
      <div class="st-sec"><b>通用</b><small>本机</small></div>
      <div class="st-row">
        <div class="st-row-main">
          <b>字体大小</b>
          <small>影响正文与报告字号</small>
        </div>
        <div class="st-seg">
          <span :class="{ on: font === '标准' }" @click="font = '标准'">标准</span>
          <span :class="{ on: font === '大' }" @click="font = '大'">大</span>
        </div>
      </div>
      <div class="st-row" @click="clear">
        <div class="st-row-main">
          <b>清理缓存</b>
          <small>{{ cleared ? '已清理，报告与影像原件不受影响' : '影像缩略图与历史报告缓存' }}</small>
        </div>
        <span class="st-val">{{ cache }}</span>
      </div>
    </section>

    <section class="st-card">
      <div class="st-sec"><b>关于</b><small>资质与客服</small></div>
      <div class="st-row">
        <div class="st-row-main"><b>版本</b><small>患者端 H5 v1.4.2</small></div>
        <span class="st-val">已是最新</span>
      </div>
      <div class="st-row">
        <div class="st-row-main"><b>执业许可</b><small>互联网医院执业许可证 京卫医网 [2024] 0186 号</small></div>
      </div>
      <div class="st-row">
        <div class="st-row-main"><b>客服</b><small>7×24 小时 · 400 118 6688</small></div>
        <span class="st-val link">拨打</span>
      </div>
    </section>

    <button type="button" class="st-out" :class="{ done: signed }" @click="signed = true">{{ signed ? '已退出登录' : '退出登录' }}</button>
    <p class="st-foot">本服务由丰台社区卫生服务中心互联网医院提供 · 在线诊疗仅限常见病与慢病复诊</p>
  </div>
</template>

<style scoped>
.st {
  min-height: 100vh;
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding-bottom: 28px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.st-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 14px 16px 18px;
  color: #fff;
}
.st-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
}
.st-nav b {
  font-size: 16px;
}
.st-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.16);
  cursor: pointer;
}
.st-card {
  margin: 12px 14px 0;
  padding: 12px 12px 4px;
  background: #fff;
  border-radius: 14px;
  border: 1px solid #e6edf1;
}
.st-sec {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-bottom: 6px;
}
.st-sec b {
  font-size: 13px;
}
.st-sec small {
  margin-left: auto;
  font-size: 9.5px;
  color: #9aa6b2;
}
.st-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid #f3f6f8;
  cursor: pointer;
}
.st-row-main {
  flex: 1 1 auto;
  min-width: 0;
}
.st-row-main b {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
}
.st-row-main small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #8494a1;
  line-height: 1.45;
}
.st-sw {
  flex: 0 0 auto;
  width: 38px;
  height: 21px;
  border-radius: 999px;
  background: #dde5ea;
  position: relative;
  transition: background 0.18s;
}
.st-sw i {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.14);
  transition: left 0.18s;
}
.st-sw.on {
  background: #0fa3a3;
}
.st-sw.on i {
  left: 19px;
}
.st-chip {
  flex: 0 0 auto;
  padding: 3px 9px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 600;
}
.st-chip.ok {
  color: #2a9d63;
  background: #f0f8f3;
  border: 1px solid #cfe6d6;
}
.st-chip.warn {
  color: #0d7f8c;
  background: #fff;
  border: 1px solid #cfe0e2;
}
.st-seg {
  display: flex;
  flex: 0 0 auto;
  border: 1px solid #dfe8ee;
  border-radius: 8px;
  overflow: hidden;
}
.st-seg span {
  padding: 4px 12px;
  font-size: 11px;
  color: #66757f;
  background: #fff;
  cursor: pointer;
}
.st-seg span.on {
  color: #fff;
  background: #0fa3a3;
}
.st-val {
  flex: 0 0 auto;
  font-size: 11px;
  color: #7c8b97;
  font-variant-numeric: tabular-nums;
}
.st-val.link {
  color: #0d7f8c;
  font-weight: 600;
}
.st-out {
  display: block;
  width: calc(100% - 28px);
  margin: 16px 14px 0;
  padding: 11px 0;
  border-radius: 10px;
  border: 1px solid #f0d3cf;
  background: #fff;
  color: #c0261a;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.st-out.done {
  color: #a9b6bf;
  border-color: #e6edf1;
}
.st-foot {
  margin: 12px 22px 0;
  font-size: 9.5px;
  line-height: 1.6;
  color: #9aa6b2;
  text-align: center;
}
.ic-chev {
  width: 20px;
  height: 20px;
  fill: #fff;
}
</style>
