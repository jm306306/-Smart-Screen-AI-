<script setup lang="ts">
/**
 * 智慧医疗 · 患者端（H5 / 小程序同套页面）
 * 形态对标：医院公众号小程序首页 —— 顶部医院名、四宫格入口、门诊/住院双 Tab、
 * 服务图标矩阵、在线问诊与推荐医生、底部四 Tab。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue';
import MobileConsult from './MobileConsult.vue';
import MobileReport from './MobileReport.vue';
import MobileTriage from './MobileTriage.vue';
import MobilePrevisit from './MobilePrevisit.vue';
import MobileRefill from './MobileRefill.vue';
import MobilePay from './MobilePay.vue';
import MobileLab from './MobileLab.vue';
import MobileRecord from './MobileRecord.vue';
import MobileRegister from './MobileRegister.vue';
import MobileImaging from './MobileImaging.vue';
import MobileImagingReport from './MobileImagingReport.vue';
import MobileReportVerify from './MobileReportVerify.vue';
import MobileAbpmReport from './MobileAbpmReport.vue';
import MobileNotice from './MobileNotice.vue';
import MobileHospital from './MobileHospital.vue';
import MobileMine from './MobileMine.vue';
import MobileOrders from './MobileOrders.vue';
import MobileInpatient from './MobileInpatient.vue';
import MobileFamily from './MobileFamily.vue';
import MobileFavorites from './MobileFavorites.vue';
import MobileSettings from './MobileSettings.vue';
import MobileCode from './MobileCode.vue';
import MobileResults from './MobileResults.vue';
import MobilePrescription from './MobilePrescription.vue';
import MobileTabBar from './MobileTabBar.vue';
import { fetchNotices, fetchPrescription } from './live';
import type { RxStage } from './live';

type Tab = 'outpatient' | 'inpatient';
type View =
  | 'home'
  | 'notice'
  | 'hospital'
  | 'mine'
  | 'triage'
  | 'consult'
  | 'report'
  | 'register'
  | 'imaging'
  | 'imreport'
  | 'verify'
  | 'abpm'
  | 'previsit'
  | 'refill'
  | 'pay'
  | 'record'
  | 'lab'
  | 'orders'
  | 'inpatient'
  | 'family'
  | 'fav'
  | 'settings'
  | 'code'
  | 'results'
  | 'rx';
const tab = ref<Tab>('outpatient');
const initial = new URLSearchParams(window.location.search).get('view');
const view = ref<View>(
  [
    'notice',
    'hospital',
    'mine',
    'triage',
    'consult',
    'report',
    'register',
    'imaging',
    'imreport',
    'verify',
    'abpm',
    'previsit',
    'refill',
    'pay',
    'record',
    'lab',
    'orders',
    'inpatient',
    'family',
    'fav',
    'settings',
    'code',
    'results',
    'rx',
  ].includes(initial ?? '')
    ? (initial as View)
    : 'home',
);
const back = () => (view.value = 'home');

/** 消息 Tab 未读：原有 3 条 + 医生端新回传的提醒（每 3 s 同步一次） */
const unread = ref(4);
/** 首页「电子处方」入口与进行中列表跟随真实处方环节，避免首页写死"待支付"与实际不同步 */
const rxStage = ref<RxStage | null>(null);
const RX_HOME: Record<RxStage, { tile: string; status: string }> = {
  unpaid: { tile: '待支付 1 张', status: '待支付药费' },
  reviewing: { tile: '审方中 1 张', status: '药师审方中' },
  dispensing: { tile: '配药中 1 张', status: '药房配药中' },
  shipped: { tile: '在途 1 单', status: '已发货 · 配送中' },
  delivering: { tile: '派送中 1 单', status: '派送中 · 今日 18:00 前送达' },
  done: { tile: '已签收 1 单', status: '已签收' },
};
const rxHome = computed(() => (rxStage.value ? RX_HOME[rxStage.value] : RX_HOME.unpaid));
let noticeTimer: ReturnType<typeof setInterval> | null = null;
const syncUnread = async () => {
  const [list, rx] = await Promise.all([fetchNotices(), fetchPrescription()]);
  unread.value = 4 + list.length;
  if (rx) rxStage.value = rx.stage;
};
onMounted(() => {
  void syncUnread();
  noticeTimer = setInterval(syncUnread, 3000);
});
onUnmounted(() => {
  if (noticeTimer) clearInterval(noticeTimer);
});
/** 底部 Tab / 站内跳转统一入口：切页后回到顶部，避免残留滚动位置 */
const go = (next: View) => {
  view.value = next;
  window.scrollTo({ top: 0, behavior: 'auto' });
};

type Entry = { label: string; desc: string; icon: string; view: View };
const quick: (Entry & { tone: string })[] = [
  { label: '预约挂号', desc: '按科室 / 专家', icon: 'mdi:calendar-month-outline', tone: 'teal', view: 'register' },
  { label: '当日挂号', desc: '余号 1,246', icon: 'mdi:clock-outline', tone: 'green', view: 'register' },
  { label: '诊间支付', desc: '待缴 1 笔', icon: 'mdi:wallet-outline', tone: 'blue', view: 'pay' },
  { label: '在线问诊', desc: '2,860 单/日', icon: 'mdi:chat-processing-outline', tone: 'purple', view: 'consult' },
];

const services = computed<(Entry & { color: string })[]>(() => [
  { label: '就诊人', icon: 'mdi:account-plus-outline', color: '#0FA3A3', desc: '3 位就诊人', view: 'mine' },
  { label: '就诊码', icon: 'mdi:qrcode', color: '#2E8BEA', desc: '亮码通行', view: 'code' },
  { label: '报告查询', icon: 'mdi:file-document-outline', color: '#48B368', desc: '12 份报告', view: 'results' },
  { label: '缴费记录', icon: 'mdi:receipt-text-outline', color: '#F2A33C', desc: '1 笔待缴', view: 'orders' },
  { label: '挂号记录', icon: 'mdi:calendar-check-outline', color: '#7A6BE8', desc: '今日 A 1042', view: 'register' },
  { label: '健康档案', icon: 'mdi:folder-heart-outline', color: '#E2618B', desc: '血压 · 血糖', view: 'record' },
  { label: '慢病续方', icon: 'mdi:pill', color: '#0FA3A3', desc: '最长 12 周', view: 'refill' },
  { label: '检验结果', icon: 'mdi:flask-outline', color: '#3F9BD8', desc: '血常规已出', view: 'lab' },
  { label: '电子处方', icon: 'mdi:pill', color: '#5AA469', desc: rxHome.value.tile, view: 'rx' },
  { label: '护理上门', icon: 'mdi:home-heart', color: '#D9822B', desc: '换药 · 抽血', view: 'family' },
]);

const aiSkills = [
  { title: 'AI 报告解读', desc: '异常项释义 + 复查建议', icon: 'mdi:file-search-outline' },
  { title: '辅助诊疗', desc: '症状自查 → 推荐科室', icon: 'mdi:stethoscope' },
  { title: '影像初筛', desc: '肺结节 / 骨折 秒级标注', icon: 'mdi:radiology-box-outline' },
];

const doctors = [
  { name: '李慧敏', title: '主任医师', dept: '心血管内科', good: '高血压、冠心病、心律失常', reply: '3 分钟内回复', online: true },
  { name: '周世安', title: '副主任医师', dept: '呼吸与危重症', good: '慢阻肺、肺结节随访、咳嗽', reply: '5 分钟内回复', online: true },
  { name: '陈晓彤', title: '主治医师', dept: '内分泌科', good: '糖尿病、甲状腺、体重管理', reply: '今日 14:00 出诊', online: false },
];

const orders = computed<{ title: string; meta: string; status: string; view: View }[]>(() => [
  { title: '在线复诊 · 高血压续方', meta: '李慧敏 · 图文问诊 · 12:40', status: '待医生接诊', view: 'consult' },
  { title: '电子处方 · 氨氯地平片 28 片', meta: '心血管内科 · 12:41', status: rxHome.value.status, view: 'rx' },
  { title: '检验报告 · 血常规 12 项', meta: '检验科 · 10:26', status: 'AI 已解读', view: 'lab' },
]);
</script>

<template>
  <MobileRegister v-if="view === 'register'" :on-back="back" />
  <MobilePrevisit v-else-if="view === 'previsit'" :on-back="back" :on-open="go" />
  <MobileRefill v-else-if="view === 'refill'" :on-back="back" :on-open="go" />
  <MobilePay v-else-if="view === 'pay'" :on-back="back" :on-open="go" />
  <MobileLab v-else-if="view === 'lab'" :on-back="back" :on-open="go" />
  <MobileRecord v-else-if="view === 'record'" :on-back="back" />
  <MobileTriage v-else-if="view === 'triage'" :on-back="back" />
  <MobileConsult v-else-if="view === 'consult'" :on-back="back" :on-open="go" />
  <MobileReport v-else-if="view === 'report'" :on-back="back" />
  <MobileImaging v-else-if="view === 'imaging'" :on-back="back" :on-open="go" />
  <MobileImagingReport v-else-if="view === 'imreport'" :on-back="back" :on-open="go" />
  <MobileReportVerify v-else-if="view === 'verify'" :on-back="back" />
  <MobileAbpmReport v-else-if="view === 'abpm'" :on-back="back" />
  <MobileNotice v-else-if="view === 'notice'" :on-open="go" :on-tab="go" />
  <MobileHospital v-else-if="view === 'hospital'" :on-open="go" :on-tab="go" />
  <MobileMine v-else-if="view === 'mine'" :on-open="go" :on-tab="go" />
  <MobileOrders v-else-if="view === 'orders'" :on-back="back" :on-open="go" />
  <MobileInpatient v-else-if="view === 'inpatient'" :on-back="back" :on-open="go" />
  <MobileFamily v-else-if="view === 'family'" :on-back="back" :on-open="go" />
  <MobileFavorites v-else-if="view === 'fav'" :on-back="back" :on-open="go" />
  <MobileSettings v-else-if="view === 'settings'" :on-back="back" />
  <MobileCode v-else-if="view === 'code'" :on-back="back" :on-open="go" />
  <MobileResults v-else-if="view === 'results'" :on-back="back" :on-open="go" />
  <MobilePrescription v-else-if="view === 'rx'" :on-back="back" :on-open="go" />

  <div v-else class="mp-page">
    <div class="mp-shell">
      <header class="mp-head">
        <div class="mp-head-top">
          <div class="mp-brand">
            <span class="mp-logo"><SvgIcon icon="mdi:hospital-building" :size="18" color="#0FA3A3" /></span>
            <div class="mp-brand-text">
              <strong>智慧医疗 · 互联网医院</strong>
              <small>三甲综合 · 在线服务 7 × 24</small>
            </div>
          </div>
          <div class="mp-head-actions">
            <span class="mp-head-btn" @click="go('settings')"><SvgIcon icon="mdi:headset" :size="20" color="#fff" /></span>
            <span class="mp-head-btn" @click="go('notice')">
              <SvgIcon icon="mdi:message-text-outline" :size="20" color="#fff" />
              <i v-if="unread > 0" class="mp-dot" />
            </span>
          </div>
        </div>

        <div class="mp-case">
          <div class="mp-case-left">
            <span>本院就诊卡</span>
            <b>李 * 明 · 男 · 42 岁</b>
          </div>
          <div class="mp-case-right">
            <em>余额 ¥ 1,268.40</em>
            <span class="mp-case-btn">切换</span>
          </div>
        </div>
      </header>

      <section class="mp-quick">
        <div
          v-for="q in quick"
          :key="q.label"
          class="mp-quick-item"
          :class="q.tone"
          @click="go(q.view)"
        >
          <span class="mp-quick-icon"><SvgIcon :icon="q.icon" :size="22" /></span>
          <b>{{ q.label }}</b>
          <small>{{ q.desc }}</small>
        </div>
      </section>

      <section class="mp-card mp-tabs">
        <div class="mp-switch">
          <button :class="{ on: tab === 'outpatient' }" @click="tab = 'outpatient'">门诊</button>
          <button :class="{ on: tab === 'inpatient' }" @click="tab = 'inpatient'">住院</button>
        </div>
        <p v-if="tab === 'outpatient'" class="mp-tip">
          今日门诊 <b>8,642</b> 人次，平均候诊 <b>23</b> 分钟 · 预约就诊率 76%
        </p>
        <p v-else class="mp-tip">
          在院 <b>1,728</b> 人，床位使用率 <b>92.4%</b> · 住院预交金可线上续缴
        </p>
      </section>

      <section class="mp-card mp-services">
        <div
          v-for="s in services"
          :key="s.label"
          class="mp-service"
          @click="go(s.view)"
        >
          <span class="mp-service-icon" :style="{ color: s.color, background: s.color + '14' }">
            <SvgIcon :icon="s.icon" :size="21" />
          </span>
          <small>{{ s.label }}</small>
          <em>{{ s.desc }}</em>
        </div>
      </section>

      <section class="mp-guide" @click="go('previsit')">
        <span class="mp-guide-icon"><SvgIcon icon="mdi:stethoscope" :size="20" color="#0b8f96" /></span>
        <div>
          <b>AI 智能导诊</b>
          <small>AI 多轮问诊 · 1 分钟出分诊建议</small>
        </div>
        <span class="mp-guide-btn">开始</span>
      </section>

      <section class="mp-card mp-ai">
        <div class="mp-ai-head">
          <span class="mp-ai-badge"><SvgIcon icon="mdi:robot-outline" :size="15" color="#0FA3A3" /> 数智员工</span>
          <b>AI 健康助手</b>
          <em>今日已服务 1,286 人次</em>
        </div>
        <div class="mp-ai-grid">
          <div
            v-for="a in aiSkills"
            :key="a.title"
            class="mp-ai-item"
            @click="a.title === 'AI 报告解读' ? (view = 'report') : a.title === '影像初筛' ? (view = 'imaging') : go('previsit')"
          >
            <SvgIcon :icon="a.icon" :size="20" color="#0FA3A3" />
            <strong>{{ a.title }}</strong>
            <small>{{ a.desc }}</small>
          </div>
        </div>
        <div class="mp-ai-note">
          <SvgIcon icon="mdi:shield-check-outline" :size="14" color="#7A8AA0" />
          辅助医生判断，不替代面诊；危急值自动转人工。
        </div>
      </section>

      <section class="mp-card mp-orders">
        <div class="mp-sec-head"><b>进行中</b><span class="link" @click="go('consult')">全部 ›</span></div>
        <div v-for="o in orders" :key="o.title" class="mp-order" @click="go(o.view)">
          <div>
            <strong>{{ o.title }}</strong>
            <small>{{ o.meta }}</small>
          </div>
          <em>{{ o.status }}</em>
        </div>
      </section>

      <section class="mp-card mp-doctors">
        <div class="mp-sec-head"><b>推荐医生</b><span>在线 12 位 ›</span></div>
        <div v-for="d in doctors" :key="d.name" class="mp-doc">
          <span class="mp-doc-avatar">{{ d.name.slice(0, 1) }}</span>
          <div class="mp-doc-main">
            <div class="mp-doc-line">
              <b>{{ d.name }}</b>
              <small>{{ d.title }}</small>
              <i v-if="d.online" class="mp-online">在线</i>
            </div>
            <small class="mp-doc-dept">{{ d.dept }} · 擅长：{{ d.good }}</small>
            <em>{{ d.reply }}</em>
          </div>
          <span
            class="mp-doc-btn"
            :class="{ ghost: !d.online }"
            @click="view = d.online ? 'consult' : 'register'"
          >{{ d.online ? '问诊' : '预约' }}</span>
        </div>
      </section>

      <p class="mp-foot">互联网诊疗仅限常见病、慢性病复诊 · 急危重症请拨打 120</p>
    </div>

    <MobileTabBar active="home" :unread="unread" @select="go" />
  </div>
</template>

<style scoped>
.mp-page {
  min-height: 100vh;
  width: 100vw;
  max-width: 100vw;
  overflow-x: hidden;
  background: #eef2f5;
  display: flex;
  flex-direction: column;
  align-items: center;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.mp-shell {
  width: 100vw;
  max-width: 430px;
  margin: 0 auto;
  overflow-x: hidden;
  padding-bottom: 74px;
}
.mp-head {
  background: linear-gradient(150deg, #10b3ae 0%, #0b8f96 62%, #0a7f8b 100%);
  padding: 16px 16px 44px;
  border-radius: 0 0 20px 20px;
}
.mp-head-top { display: flex; align-items: center; justify-content: space-between; }
.mp-brand { display: flex; align-items: center; gap: 9px; }
.mp-logo {
  width: 34px; height: 34px; border-radius: 10px; background: #fff;
  display: flex; align-items: center; justify-content: center;
}
.mp-brand-text { display: flex; flex-direction: column; gap: 2px; }
.mp-brand-text strong { font-size: 16px; color: #fff; letter-spacing: 0.3px; }
.mp-brand-text small { font-size: 11px; color: rgba(255, 255, 255, 0.72); }
.mp-head-actions { display: flex; align-items: center; gap: 6px; opacity: 0.95; }
.mp-head-btn {
  position: relative; display: flex; align-items: center; justify-content: center;
  width: 30px; height: 30px; border-radius: 10px; cursor: pointer;
}
.mp-head-btn:active { background: rgba(255, 255, 255, 0.16); }
.mp-dot {
  position: absolute; top: 5px; right: 5px; width: 6px; height: 6px;
  border-radius: 50%; background: #ffd9a8; border: 1px solid rgba(11, 143, 150, 0.5);
}

.mp-case {
  margin-top: 16px; display: flex; align-items: center; justify-content: space-between;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: 12px; padding: 10px 12px;
  backdrop-filter: blur(6px);
}
.mp-case-left { display: flex; flex-direction: column; gap: 3px; }
.mp-case-left span { font-size: 11px; color: rgba(255, 255, 255, 0.7); }
.mp-case-left b { font-size: 13px; color: #fff; font-weight: 600; }
.mp-case-right { text-align: right; display: flex; flex-direction: column; gap: 4px; align-items: flex-end; }
.mp-case-right em { font-style: normal; font-size: 12px; color: #d9ffef; }
.mp-case-btn {
  font-size: 10px; color: #fff; padding: 2px 8px; border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.4);
}

.mp-quick {
  margin: -32px 12px 0;
  background: #fff; border-radius: 16px;
  box-shadow: 0 8px 20px rgba(16, 60, 80, 0.1);
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
  padding: 14px 6px 12px;
}
.mp-quick-item { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.mp-quick-icon {
  width: 40px; height: 40px; border-radius: 12px;
  display: flex; align-items: center; justify-content: center;
}
.mp-quick-item b { font-size: 12.5px; font-weight: 600; }
.mp-quick-item small { font-size: 10px; color: #8a97a6; white-space: nowrap; }
.mp-quick-item.teal .mp-quick-icon { background: #e3f6f4; color: #0fa3a3; }
.mp-quick-item.green .mp-quick-icon { background: #e6f6ec; color: #48b368; }
.mp-quick-item.blue .mp-quick-icon { background: #e6f0fd; color: #2e8bea; }
.mp-quick-item.purple .mp-quick-icon { background: #eeebfd; color: #7a6be8; }

.mp-card {
  margin: 10px 12px 0; background: #fff; border-radius: 16px; padding: 14px;
  box-shadow: 0 4px 14px rgba(16, 60, 80, 0.06);
}
.mp-switch { display: flex; gap: 6px; background: #f2f5f8; padding: 4px; border-radius: 11px; }
.mp-switch button {
  flex: 1; border: 0; background: transparent; padding: 8px 0; border-radius: 9px;
  font-size: 13px; color: #68727f; font-family: inherit;
}
.mp-switch button.on { background: #fff; color: #0b8f96; font-weight: 600; box-shadow: 0 2px 6px rgba(16, 60, 80, 0.1); }
.mp-tip { margin: 10px 2px 0; font-size: 11.5px; color: #7b8794; line-height: 1.6; }
.mp-tip b { color: #0b8f96; }

.mp-services { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); row-gap: 14px; }
.mp-service { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.mp-service-icon { width: 38px; height: 38px; border-radius: 11px; display: flex; align-items: center; justify-content: center; }
.mp-service small { font-size: 11px; color: #43505f; }
.mp-service em { font-style: normal; font-size: 9px; color: #98a4b1; margin-top: -2px; }
.mp-sec-head span.link { color: #0b8f96; font-weight: 600; cursor: pointer; }

.mp-guide {
  margin: 10px 12px 0; display: flex; align-items: center; gap: 10px; cursor: pointer;
  background: linear-gradient(120deg, #ffffff 0%, #f1fbf9 100%);
  border: 1px solid #d9efeb; border-radius: 14px; padding: 12px 14px;
  box-shadow: 0 4px 14px rgba(16, 60, 80, 0.06);
}
.mp-guide-icon {
  width: 34px; height: 34px; border-radius: 10px; flex: none;
  background: #e3f6f4; display: flex; align-items: center; justify-content: center;
}
.mp-guide div { flex: 1; display: flex; flex-direction: column; gap: 3px; }
.mp-guide b { font-size: 13px; }
.mp-guide small { font-size: 10.5px; color: #7f8c9b; }
.mp-guide-btn { font-size: 11.5px; color: #fff; background: #0fa3a3; border-radius: 12px; padding: 5px 13px; }

.mp-ai-head { display: flex; align-items: center; gap: 8px; }
.mp-ai-badge {
  display: inline-flex; align-items: center; gap: 3px; font-size: 10px; color: #0b8f96;
  background: #e3f6f4; border-radius: 7px; padding: 2px 7px;
}
.mp-ai-head b { font-size: 14px; }
.mp-ai-head em { margin-left: auto; font-style: normal; font-size: 10.5px; color: #97a3b0; }
.mp-ai-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 11px; }
.mp-ai-item {
  background: linear-gradient(180deg, #f2fbfa 0%, #ffffff 100%);
  border: 1px solid #e2f2ef; border-radius: 11px; padding: 10px 8px;
  display: flex; flex-direction: column; gap: 5px;
}
.mp-ai-item strong { font-size: 12px; }
.mp-ai-item small { font-size: 10px; color: #7f8c9b; line-height: 1.5; }
.mp-ai-note { display: flex; align-items: center; gap: 5px; margin-top: 10px; font-size: 10.5px; color: #8b97a4; }

.mp-sec-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 10px; }
.mp-sec-head b { font-size: 14px; }
.mp-sec-head span { font-size: 11px; color: #98a4b1; }
.mp-order { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 0; border-top: 1px solid #f0f3f6; }
.mp-order:first-of-type { border-top: 0; padding-top: 2px; }
.mp-order div { display: flex; flex-direction: column; gap: 4px; }
.mp-order strong { font-size: 12.5px; font-weight: 600; }
.mp-order small { font-size: 10.5px; color: #8b97a4; }
.mp-order em { font-style: normal; font-size: 11px; color: #0b8f96; background: #e9f7f5; padding: 3px 8px; border-radius: 8px; white-space: nowrap; }

.mp-doc { display: flex; align-items: flex-start; gap: 10px; padding: 11px 0; border-top: 1px solid #f0f3f6; }
.mp-doc:first-of-type { border-top: 0; padding-top: 2px; }
.mp-doc-avatar {
  width: 40px; height: 40px; border-radius: 12px; flex: none;
  background: linear-gradient(160deg, #d9f3f0, #eaf7f6); color: #0b8f96;
  font-size: 16px; font-weight: 700; display: flex; align-items: center; justify-content: center;
}
.mp-doc-main { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.mp-doc-line { display: flex; align-items: center; gap: 6px; }
.mp-doc-line b { font-size: 13.5px; }
.mp-doc-line small { font-size: 10.5px; color: #7f8c9b; }
.mp-online { font-style: normal; font-size: 9.5px; color: #48b368; border: 1px solid #ccead7; background: #f0faf3; padding: 1px 5px; border-radius: 6px; }
.mp-doc-dept { font-size: 10.5px; color: #8b97a4; line-height: 1.5; }
.mp-doc-main em { font-style: normal; font-size: 10.5px; color: #0b8f96; }
.mp-doc-btn {
  align-self: center; font-size: 11.5px; color: #fff; background: #0fa3a3;
  padding: 6px 13px; border-radius: 14px; white-space: nowrap;
}
.mp-doc-btn.ghost { color: #0b8f96; background: #fff; border: 1px solid #b7e5df; }

.mp-foot { margin: 14px 18px 4px; font-size: 10px; color: #9aa6b2; text-align: center; line-height: 1.6; }

</style>
