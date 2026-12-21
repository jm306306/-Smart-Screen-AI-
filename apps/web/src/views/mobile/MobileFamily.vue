<script setup lang="ts">
/**
 * 患者端 · 家庭医生签约
 * 业务语义：签约不是一张合同图，而是"谁在管我、今年还能用几次、履约到哪了"。
 * 长处方、上门随访、优先转诊这些权益必须写清次数与剩余，不能只写"可享受"。
 */
type View = 'record' | 'consult' | 'refill';
const props = defineProps<{ onBack: () => void; onOpen: (v: View) => void }>();

const doctor = {
  name: '王 * 芬',
  title: '全科主治医师 · 家庭医生团队长',
  org: '丰台社区卫生服务中心 · 家庭医生第 3 团队',
  team: '全科医师 1 + 公卫医师 1 + 社区护士 1',
  phone: '010-6388 ****',
  period: '2026-01-01 → 2026-12-31',
  status: '生效中',
  pack: '高血压规范管理包',
  signedAt: '2026-01-04',
};

const rights: { name: string; quota: string; left: string; note: string }[] = [
  { name: '免门诊挂号费', quota: '12 次 / 年', left: '剩 8 次', note: '在本中心及下属站点通用' },
  { name: '长处方开药', quota: '最长 12 周', left: '已用 3 次', note: '病情稳定者免每月跑医院' },
  { name: '上门随访', quota: '4 次 / 年', left: '剩 1 次', note: '测量血压、调药、抽血代送' },
  { name: '优先转诊', quota: '不限次', left: '已用 1 次', note: '对口三级医院预留号源' },
];

const duty: { k: string; v: string; done: boolean }[] = [
  { k: '签约协议生效', v: '2026-01-04', done: true },
  { k: '首次健康评估', v: '2026-01-04', done: true },
  { k: '季度随访（Q1–Q3）', v: '3 / 4 次已完成', done: true },
  { k: '年度体检', v: '待预约 · 12 月 31 日前', done: false },
];

const control = [
  { k: '随访完成', v: '3 / 4 次' },
  { k: '血压上传', v: '26 条' },
  { k: '用药依从', v: '92%' },
];
</script>

<template>
  <div class="fm">
    <header class="fm-head">
      <div class="fm-nav">
        <span class="fm-back" @click="props.onBack"><svg class="ic-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" /></svg></span>
        <b>家庭医生签约</b>
      </div>
      <div class="fm-doc">
        <span class="fm-av">王</span>
        <div>
          <b>{{ doctor.name }} <i>{{ doctor.status }}</i></b>
          <small>{{ doctor.title }}</small>
          <small>{{ doctor.org }}</small>
        </div>
      </div>
      <div class="fm-meta">
        <span><b>{{ doctor.pack }}</b><small>服务包</small></span>
        <span><b>{{ doctor.period }}</b><small>协议期</small></span>
      </div>
    </header>

    <section class="fm-card">
      <div class="fm-sec"><b>本年履约</b><small>数据来自团队随访记录</small></div>
      <div class="fm-control">
        <div v-for="c in control" :key="c.k"><b>{{ c.v }}</b><small>{{ c.k }}</small></div>
      </div>
      <div class="fm-duty">
        <div v-for="d in duty" :key="d.k" class="fm-duty-row">
          <span class="fm-dot" :class="{ on: d.done }" />
          <b>{{ d.k }}</b>
          <small>{{ d.v }}</small>
        </div>
      </div>
    </section>

    <section class="fm-card">
      <div class="fm-sec"><b>签约权益</b><small>按包内额度计算</small></div>
      <div v-for="r in rights" :key="r.name" class="fm-right">
        <div class="fm-right-main">
          <b>{{ r.name }}</b>
          <small>{{ r.note }}</small>
        </div>
        <div class="fm-right-q">
          <em>{{ r.quota }}</em>
          <span>{{ r.left }}</span>
        </div>
      </div>
    </section>

    <section class="fm-card">
      <div class="fm-sec"><b>团队与服务</b><small>签约团队信息</small></div>
      <div class="fm-info">
        <div><span>团队构成</span><b>{{ doctor.team }}</b></div>
        <div><span>签约时间</span><b>{{ doctor.signedAt }} · 线上电子签</b></div>
        <div><span>联系电话</span><b>{{ doctor.phone }}</b></div>
        <div><span>服务范围</span><b>高血压、糖尿病、血脂异常、慢阻肺</b></div>
      </div>
      <div class="fm-acts">
        <button type="button" class="ghost" @click="props.onOpen('record')">健康档案</button>
        <button type="button" class="ghost" @click="props.onOpen('refill')">开长处方</button>
        <button type="button" class="primary" @click="props.onOpen('consult')">联系家庭医生</button>
      </div>
    </section>

    <section class="fm-tip">
      <span><i class="fm-dot" />协议到期前 30 天可一键续签，服务包与团队不变</span>
      <span><i class="fm-dot" />签约服务由医保基金与本中心共同支付，个人不额外付费</span>
    </section>
  </div>
</template>

<style scoped>
.fm {
  min-height: 100vh;
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding-bottom: 28px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.fm-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 14px 16px 18px;
  color: #fff;
}
.fm-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
}
.fm-nav b {
  flex: 1 1 auto;
  font-size: 16px;
}
.fm-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.16);
  cursor: pointer;
}
.fm-doc {
  display: flex;
  gap: 10px;
  margin-top: 14px;
  align-items: center;
}
.fm-av {
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 17px;
}
.fm-doc b {
  font-size: 15px;
}
.fm-doc b i {
  font-style: normal;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.22);
  font-size: 9.5px;
}
.fm-doc small {
  display: block;
  margin-top: 2px;
  font-size: 10.5px;
  opacity: 0.86;
}
.fm-meta {
  display: flex;
  gap: 18px;
  margin-top: 12px;
}
.fm-meta span {
  display: block;
}
.fm-meta b {
  display: block;
  font-size: 12.5px;
}
.fm-meta small {
  font-size: 9.5px;
  opacity: 0.82;
}
.fm-card {
  margin: 10px 14px 0;
  padding: 12px;
  background: #fff;
  border-radius: 14px;
  border: 1px solid #e6edf1;
}
.fm-sec {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.fm-sec b {
  font-size: 13px;
}
.fm-sec small {
  font-size: 9.5px;
  color: #93a1ad;
}
.fm-control {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 10px 0 4px;
}
.fm-control div {
  padding: 8px 6px;
  border-radius: 9px;
  background: #f6fafb;
  text-align: center;
}
.fm-control b {
  display: block;
  font-size: 14px;
  color: #0b8f96;
  font-variant-numeric: tabular-nums;
}
.fm-control small {
  font-size: 9.5px;
  color: #8a98a4;
}
.fm-duty {
  margin-top: 6px;
}
.fm-duty-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  font-size: 11.5px;
}
.fm-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #d6dfe6;
}
.fm-dot.on {
  background: #48b368;
  box-shadow: 0 0 0 3px rgba(72, 179, 104, 0.14);
}
.fm-duty-row b {
  flex: 1 1 auto;
  font-weight: 500;
}
.fm-duty-row small {
  color: #7c8b97;
  font-size: 10.5px;
}
.fm-right {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0;
  border-top: 1px dashed #eef2f5;
}
.fm-right:first-of-type {
  border-top: 0;
}
.fm-right-main {
  flex: 1 1 auto;
  min-width: 0;
}
.fm-right-main b {
  font-size: 12.5px;
}
.fm-right-main small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #8a98a4;
}
.fm-right-q {
  text-align: right;
  flex: 0 0 auto;
}
.fm-right-q em {
  display: block;
  font-style: normal;
  font-size: 11.5px;
  font-weight: 600;
  color: #0b8f96;
}
.fm-right-q span {
  font-size: 9.5px;
  color: #8a98a4;
}
.fm-info div {
  display: flex;
  gap: 10px;
  padding: 7px 0;
  font-size: 11.5px;
  line-height: 1.5;
}
.fm-info span {
  flex: 0 0 58px;
  color: #8a98a4;
}
.fm-info b {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 500;
}
.fm-acts {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
.fm-acts button {
  flex: 1 1 0;
  padding: 9px 0;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 600;
}
.fm-acts .ghost {
  border: 1px solid #cfe0e2;
  background: #fff;
  color: #0d7f8c;
}
.fm-acts .primary {
  border: 1px solid #0d7f8c;
  background: #0d7f8c;
  color: #fff;
}
.fm-tip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 18px 0;
}
.fm-tip span {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 10px;
  line-height: 1.5;
  color: #93a1ad;
}
.fm-dot {
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  margin-top: 5px;
  border-radius: 50%;
  background: #9aa6b2;
}
.ic-chev {
  width: 20px;
  height: 20px;
  fill: #fff;
}
</style>
