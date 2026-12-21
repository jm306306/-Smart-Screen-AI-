<script setup lang="ts">
/**
 * 患者端 · 诊间支付
 * 场景：医生开完检查单，患者还在诊室里，先付掉再去抽血/做心电图，省一次排队。
 * 演示重点是账单口径（医保统筹 / 个人自付分开算）+ 支付结果回传大屏。
 */
import { ref } from 'vue';
import { emitMedicalEvent } from './live';

const props = defineProps<{ onBack: () => void; onOpen?: (v: 'lab') => void }>();

type Stage = 'bill' | 'paying' | 'done';
const stage = ref<Stage>('bill');
const method = ref<'insure' | 'wechat' | 'alipay'>('insure');

const items = [
  { name: '血常规 + 血生化（12 项）', dept: '检验科', price: 148.0, tag: '检验' },
  { name: '常规心电图', dept: '心功能室', price: 30.0, tag: '检查' },
  { name: '门诊诊查费（主治）', dept: '心血管内科', price: 34.6, tag: '诊查' },
];
const total = 212.6;
const insurePay = 148.82;
const selfPay = 63.78;

const pay = () => {
  stage.value = 'paying';
  window.setTimeout(() => {
    stage.value = 'done';
    emitMedicalEvent('pay', {
      patient: '李*明',
      dept: '门诊收费',
      detail: `诊间支付完成，自付 ${selfPay.toFixed(2)} 元，医保统筹 ${insurePay.toFixed(2)} 元`,
    });
  }, 900);
};
</script>

<template>
  <div class="py">
    <header class="py-head">
      <div class="py-nav">
        <span class="py-back" @click="props.onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <div>
          <b>诊间支付</b>
          <small>就诊号 2026-12-18-0842 · 心血管内科 张医生</small>
        </div>
      </div>
    </header>

    <template v-if="stage === 'bill'">
      <section class="py-body">
        <div class="py-card">
          <div class="py-sec"><b>待缴费用</b><small>1 张待支付单</small></div>
          <div v-for="i in items" :key="i.name" class="py-item">
            <div>
              <b>{{ i.name }}</b>
              <small>{{ i.dept }}</small>
            </div>
            <em>{{ i.tag }}</em>
            <span>¥{{ i.price.toFixed(2) }}</span>
          </div>
          <div class="py-sum">
            <div><small>合计</small><b>¥{{ total.toFixed(2) }}</b></div>
            <div><small>医保统筹</small><b class="gin">-¥{{ insurePay.toFixed(2) }}</b></div>
          <div><small>个人自付</small><b class="red">¥{{ selfPay.toFixed(2) }}</b></div>
          </div>
        </div>

        <div class="py-card">
          <div class="py-sec"><b>支付方式</b><small>医保移动支付需人脸授权</small></div>
          <div class="py-m" :class="{ on: method === 'insure' }" @click="method = 'insure'">
            <span class="py-m-ic insure">医</span>
            <div>
              <b>医保移动支付</b>
              <small>统筹报销 148.82 元，自付 63.78 元</small>
            </div>
            <span class="py-radio" :class="{ on: method === 'insure' }"></span>
          </div>
          <div class="py-m" :class="{ on: method === 'wechat' }" @click="method = 'wechat'">
            <span class="py-m-ic wechat">微</span>
            <div>
              <b>微信支付</b>
              <small>全额 212.60 元，事后可到窗口补报销</small>
            </div>
            <span class="py-radio" :class="{ on: method === 'wechat' }"></span>
          </div>
          <div class="py-m" :class="{ on: method === 'alipay' }" @click="method = 'alipay'">
            <span class="py-m-ic alipay">支</span>
            <div>
              <b>支付宝</b>
              <small>全额 212.60 元</small>
            </div>
            <span class="py-radio" :class="{ on: method === 'alipay' }"></span>
          </div>
        </div>

        <p class="py-tip">支付成功后检查单自动生效，可直接去 3 楼检验科抽血，无需再排队缴费。</p>
      </section>

      <div class="py-bar">
        <div>
          <small>{{ method === 'insure' ? '医保支付自付部分' : '需支付' }}</small>
          <b>¥{{ method === 'insure' ? selfPay.toFixed(2) : total.toFixed(2) }}</b>
        </div>
        <button type="button" @click="pay">立即支付</button>
      </div>
    </template>

    <template v-else-if="stage === 'paying'">
      <div class="py-paying">
        <span class="py-spin"></span>
        <b>正在支付…</b>
        <small>{{ method === 'insure' ? '正在向医保平台发起结算，请勿关闭页面' : '正在跳转第三方支付' }}</small>
      </div>
    </template>

    <template v-else>
      <section class="py-body">
        <div class="py-done">
          <span class="py-done-ic">✓</span>
          <b>支付成功</b>
          <span class="py-amount">¥{{ selfPay.toFixed(2) }}</span>
          <small>医保统筹支付 148.82 元 · 个人账户支付 63.78 元</small>
          <p class="py-code" @click="props.onOpen?.('lab')">检验科取号 <b>A 1 0 4 2</b> <i>查看进度 ›</i></p>
        </div>

        <div class="py-card">
          <div class="py-sec"><b>接下来</b><small>全程可在“消息”里查</small></div>
          <div class="py-tl">
            <div class="on"><i></i><div><b>缴费完成</b><small>12:06 · 医保结算成功</small></div></div>
            <div class="cur"><i></i><div><b>凭码检查</b><small>3 楼检验科 · 前面 7 人 · 约 12 分钟</small></div></div>
            <div><i></i><div><b>报告出具</b><small>预计 2 小时内，AI 自动解读并推送</small></div></div>
          </div>
        </div>

        <div class="py-actions">
          <button type="button" class="ghost" @click="props.onBack">返回首页</button>
          <button type="button" class="primary" @click="props.onBack">查看电子票据</button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.py {
  width: 100%;
  max-width: 430px;
  min-height: 100vh;
  margin: 0 auto;
  box-sizing: border-box;
  background: #f4f7f8;
  overflow-x: hidden;
}
.py-head {
  padding: 10px 14px 12px;
  background: linear-gradient(150deg, #0d7f8c, #13a79e);
  color: #fff;
}
.py-nav {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 0 4px;
}
.py-back {
  width: 26px;
  display: flex;
  justify-content: center;
  cursor: pointer;
}
.py-nav b {
  display: block;
  font-size: 16px;
}
.py-nav small {
  display: block;
  margin-top: 2px;
  font-size: 10.5px;
  opacity: 0.82;
}
.py-body {
  padding: 12px 14px 76px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.py-card {
  padding: 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.py-sec {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.py-sec b {
  font-size: 13.5px;
  color: #12232b;
}
.py-sec small {
  font-size: 10px;
  color: #8b97a4;
}
.py-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 0;
  border-bottom: 1px dashed #e8eff1;
}
.py-item:last-of-type {
  border-bottom: none;
}
.py-item div {
  flex: 1;
  min-width: 0;
}
.py-item b {
  display: block;
  font-size: 12px;
  color: #1b2a33;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.py-item small {
  display: block;
  margin-top: 2px;
  font-size: 9.5px;
  color: #8b97a4;
}
.py-item em {
  flex: 0 0 auto;
  font-style: normal;
  font-size: 9px;
  padding: 2px 6px;
  border-radius: 4px;
  background: #f0f7f8;
  color: #0d8f8a;
}
.py-item span {
  flex: 0 0 62px;
  text-align: right;
  font-size: 12px;
  color: #1b2a33;
}
.py-sum {
  margin-top: 4px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #f6fafa;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.py-sum > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.py-sum small {
  font-size: 10.5px;
  color: #7b8895;
}
.py-sum b {
  font-size: 13px;
  color: #1b2a33;
}
.py-sum b.gin {
  color: #2b8a5b;
}
.py-sum b.red {
  color: #c0261a;
}
.py-m {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px dashed #e8eff1;
  cursor: pointer;
}
.py-m:last-child {
  border-bottom: none;
}
.py-m-ic {
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  color: #fff;
}
.py-m-ic.insure {
  background: #1f7ae0;
}
.py-m-ic.wechat {
  background: #24b36b;
}
.py-m-ic.alipay {
  background: #1177e8;
}
.py-m div {
  flex: 1;
  min-width: 0;
}
.py-m b {
  display: block;
  font-size: 12.5px;
  color: #1b2a33;
}
.py-m small {
  display: block;
  margin-top: 2px;
  font-size: 9.5px;
  color: #8b97a4;
}
.py-radio {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1px solid #cfdde0;
}
.py-radio.on {
  border-color: #14a8a0;
  background: #14a8a0;
  box-shadow: inset 0 0 0 3px #fff;
}
.py-tip {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.6;
  color: #8b97a4;
  padding: 0 2px;
}
.py-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 5;
  max-width: 430px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 14px 12px;
  background: #fff;
  border-top: 1px solid #e5edee;
  box-sizing: border-box;
}
.py-bar div {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 5px;
}
.py-bar small {
  font-size: 10px;
  color: #8b97a4;
}
.py-bar b {
  font-size: 17px;
  color: #c0261a;
}
.py-bar button {
  flex: 0 0 auto;
  padding: 10px 22px;
  border: none;
  border-radius: 999px;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.py-paying {
  min-height: 60vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
}
.py-spin {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 3px solid #dbeceb;
  border-top-color: #14a8a0;
  animation: pyspin 0.9s linear infinite;
}
@keyframes pyspin {
  to { transform: rotate(360deg); }
}
.py-paying b {
  font-size: 14px;
  color: #12232b;
}
.py-paying small {
  font-size: 10.5px;
  color: #8b97a4;
}
.py-done {
  padding: 18px 12px 16px;
  border-radius: 10px;
  background: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
}
.py-done-ic {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  color: #fff;
  font-size: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 12px rgba(13, 127, 140, 0.25);
}
.py-done b {
  font-size: 15px;
  color: #12232b;
}
.py-amount {
  font-size: 22px;
  font-weight: 700;
  color: #12232b;
  line-height: 1.1;
}
.py-done small {
  font-size: 10.5px;
  color: #8b97a4;
}
.py-code {
  cursor: pointer;
  margin: 6px 0 0;
  padding: 6px 14px;
  border-radius: 8px;
  background: #f0f9f8;
  font-size: 11px;
  color: #0b5d63;
}
.py-code i {
  font-style: normal;
  font-size: 10px;
  color: #0b8f96;
  margin-left: 4px;
}
.py-code b {
  font-size: 14px;
  letter-spacing: 1px;
  margin-left: 4px;
}
.py-tl {
  display: flex;
  flex-direction: column;
}
.py-tl > div {
  display: flex;
  gap: 9px;
  padding: 6px 0;
}
.py-tl i {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 50%;
  background: #d7e3e6;
}
.py-tl .on i {
  background: #14a8a0;
}
.py-tl .cur i {
  background: #f2b93c;
  box-shadow: 0 0 0 3px rgba(242, 185, 60, 0.18);
}
.py-tl b {
  display: block;
  font-size: 12.5px;
  color: #1b2a33;
}
.py-tl small {
  display: block;
  margin-top: 2px;
  font-size: 10.5px;
  color: #8b97a4;
}
.py-tl .cur b {
  color: #b4761a;
}
.py-actions {
  display: flex;
  gap: 9px;
}
.py-actions button {
  flex: 1;
  padding: 11px 0;
  border-radius: 9px;
  font-size: 13px;
  cursor: pointer;
}
.py-actions .ghost {
  border: 1px solid #dbe7ea;
  background: #fff;
  color: #58696f;
}
.py-actions .primary {
  border: none;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  color: #fff;
  font-weight: 600;
}
</style>
