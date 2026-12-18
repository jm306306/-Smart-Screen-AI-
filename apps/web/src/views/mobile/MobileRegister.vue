<script setup lang="ts">
/**
 * 患者端 · 预约挂号
 * 科室切选 → 医生号源时段 → 费用确认 → 预约成功（就诊码）
 */
import { ref, computed, watch, onMounted } from 'vue';
import { emitMedicalEvent } from './live';

const props = defineProps<{ onBack: () => void }>();

type Step = 'list' | 'confirm' | 'success';
const initialStep = new URLSearchParams(window.location.search).get('step');
const step = ref<Step>(
  ['list', 'confirm', 'success'].includes(initialStep ?? '') ? (initialStep as Step) : 'list',
);

const depts = ['心血管内科', '神经内科', '内分泌科', '全科医学'];
const activeDept = ref('心血管内科');

const slots = [
  { id: 'am', label: '上午', time: '08:30 – 11:00', left: 6 },
  { id: 'pm', label: '下午', time: '14:00 – 16:30', left: 3 },
];
const activeSlot = ref('am');

const doctors = computed(() => [
  {
    name: '李慧敏', title: '主任医师', dept: activeDept.value,
    good: '高血压、冠心病、心律失常', fee: 50, expert: true,
  },
  {
    name: '张启明', title: '副主任医师', dept: activeDept.value,
    good: '冠脉介入术后随访、高脂血症', fee: 30, expert: false,
  },
  { name: '王琳', title: '主治医师', dept: activeDept.value, good: '高血压初诊、心悸', fee: 20, expert: false },
]);

const picked = ref(0);
const slotText = computed(() => (activeSlot.value === 'am' ? '12-19 09:30' : '12-19 14:40'));

/** 预约成功即向大屏推送一条「预约挂号」事件（含直达成功页的演示路径） */
function reportBooked(): void {
  const doc = doctors.value[picked.value];
  if (!doc) return;
  emitMedicalEvent('register', {
    patient: '李*明',
    dept: activeDept.value,
    detail: `${doc.name} · ${slotText.value} 预约成功`,
  });
}
watch(step, (v) => {
  if (v === 'success') reportBooked();
});
onMounted(() => {
  if (step.value === 'success') reportBooked();
});
const fee = computed(() => doctors.value[picked.value].fee);
const insured = computed(() => Math.min(30, fee.value));
const selfPay = computed(() => fee.value - insured.value);

/** 就诊码：25×25 确定性图案（含三枚定位角），仅作视觉占位 */
const qr = computed(() => {
  const N = 25;
  const cells: number[] = [];
  const finder = (r: number, c: number, or: number, oc: number) => {
    if (r < 0 || c < 0 || r > 6 || c > 6) return -1;
    const ring = r === 0 || r === 6 || c === 0 || c === 6;
    const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
    return ring || core ? 1 : 0;
  };
  for (let i = 0; i < N * N; i++) {
    const r = Math.floor(i / N);
    const c = i % N;
    const f =
      finder(r, c, 0, 0) >= 0
        ? finder(r, c, 0, 0)
        : finder(r, c - (N - 7), 0, 0) >= 0
          ? finder(r, c - (N - 7), 0, 0)
          : finder(r - (N - 7), c, 0, 0) >= 0
            ? finder(r - (N - 7), c, 0, 0)
            : -1;
    if (f >= 0) {
      cells.push(f);
      continue;
    }
    cells.push((r * 7 + c * 13 + ((r * c) % 5)) % 7 < 3 ? 1 : 0);
  }
  return cells;
});
</script>

<template>
  <div class="rg-page">
    <header class="rg-head">
      <div class="rg-nav">
        <span class="rg-back" @click="step === 'list' ? props.onBack() : (step = 'list')">
          <SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" />
        </span>
        <div>
          <b>{{ step === 'success' ? '预约成功' : '预约挂号' }}</b>
          <small>{{ step === 'confirm' ? '确认订单信息' : '三甲专家 · 医保直结' }}</small>
        </div>
        <span class="rg-help"><SvgIcon icon="mdi:help-circle-outline" :size="19" color="#fff" /></span>
      </div>

      <div v-if="step === 'list'" class="rg-depts">
        <span
          v-for="d in depts"
          :key="d"
          :class="{ on: d === activeDept }"
          @click="activeDept = d"
        >{{ d }}</span>
      </div>
    </header>

    <!-- 第一步：选医生与号源 -->
    <template v-if="step === 'list'">
      <section class="rg-card">
        <div class="rg-sec"><b>号源时段</b><small>12 月 19 日 · 周六</small></div>
        <div class="rg-slots">
          <div
            v-for="s in slots"
            :key="s.id"
            class="rg-slot"
            :class="{ on: activeSlot === s.id }"
            @click="activeSlot = s.id"
          >
            <b>{{ s.label }}</b>
            <small>{{ s.time }}</small>
            <em>余 {{ s.left }} 号</em>
          </div>
        </div>
      </section>

      <section class="rg-card">
        <div class="rg-sec"><b>{{ activeDept }}</b><small>{{ doctors.length }} 位医生出诊</small></div>
        <div
          v-for="(d, i) in doctors"
          :key="d.name"
          class="rg-doc"
          :class="{ on: picked === i }"
          @click="picked = i"
        >
          <span class="rg-avatar">{{ d.name.slice(0, 1) }}</span>
          <div class="rg-doc-main">
            <div class="rg-doc-line">
              <b>{{ d.name }}</b>
              <small>{{ d.title }}</small>
              <i v-if="d.expert" class="rg-expert">专家号</i>
            </div>
            <small class="rg-doc-good">擅长：{{ d.good }}</small>
            <div class="rg-doc-foot">
              <em>挂号费 ¥{{ d.fee }}</em>
              <span>08:30–11:00 ：余 {{ 6 - i }} 号</span>
            </div>
          </div>
          <span class="rg-check"><SvgIcon icon="mdi:check" :size="14" color="#fff" /></span>
        </div>
      </section>

      <div class="rg-bar">
        <div class="rg-bar-info">
          <b>{{ doctors[picked].name }} · {{ slotText }}</b>
          <small>预计候诊 23 分钟 · 就诊前 30 分钟签到</small>
        </div>
        <span class="rg-cta" @click="step = 'confirm'">确认挂号</span>
      </div>
    </template>

    <!-- 第二步：费用确认 -->
    <template v-else-if="step === 'confirm'">
      <section class="rg-card rg-patient">
        <SvgIcon icon="mdi:account-circle-outline" :size="22" color="#0b8f96" />
        <div>
          <b>李 * 明</b>
          <small>男 · 42 岁 · 本院就诊卡 3200 1288</small>
        </div>
        <span class="rg-change">切换</span>
      </section>

      <section class="rg-card">
        <div class="rg-sec"><b>就诊信息</b></div>
        <div class="rg-kv"><span>就诊科室</span><b>{{ activeDept }}</b></div>
        <div class="rg-kv"><span>接诊医生</span><b>{{ doctors[picked].name }} · {{ doctors[picked].title }}</b></div>
        <div class="rg-kv"><span>就诊时间</span><b>12-19（周六）{{ activeSlot === 'am' ? '09:30' : '14:40' }}</b></div>
        <div class="rg-kv"><span>就诊地点</span><b>门诊楼 3 层 · 心血管诊区 B</b></div>
      </section>

      <section class="rg-card">
        <div class="rg-sec"><b>费用明细</b><small>医保直结</small></div>
        <div class="rg-kv"><span>挂号费</span><b>¥ {{ fee.toFixed(2) }}</b></div>
        <div class="rg-kv"><span>医保统筹支付</span><b class="rg-green">- ¥ {{ insured.toFixed(2) }}</b></div>
        <div class="rg-total"><span>个人自付</span><b>¥ {{ selfPay.toFixed(2) }}</b></div>
      </section>

      <div class="rg-bar">
        <div class="rg-bar-info">
          <b>自付 ¥ {{ selfPay.toFixed(2) }}</b>
          <small>医保账户余额 ¥ 1,268.40</small>
        </div>
        <span class="rg-cta" @click="step = 'success'">确认支付</span>
      </div>
    </template>

    <!-- 第三步：预约成功 -->
    <template v-else>
      <section class="rg-card rg-ok">
        <span class="rg-ok-icon"><SvgIcon icon="mdi:check-bold" :size="26" color="#fff" /></span>
        <b>预约成功</b>
        <small>已发送短信与消息提醒，请按时就诊</small>
      </section>

      <section class="rg-card rg-qr-card">
        <div class="rg-qr" :style="{ gridTemplateColumns: 'repeat(25, 1fr)' }">
          <i v-for="(c, i) in qr" :key="i" :class="{ dark: c === 1 }"></i>
        </div>
        <b class="rg-qr-no">就诊码 3200 1288 6642</b>
        <small>12-19（周六）09:30 · 门诊楼 3 层 心血管诊区 B</small>
        <span class="rg-qr-tip">自助机扫码签到 · 就诊前 30 分钟</span>
      </section>

      <section class="rg-card">
        <div class="rg-kv"><span>接诊医生</span><b>{{ doctors[picked].name }} · {{ doctors[picked].title }}</b></div>
        <div class="rg-kv"><span>订单号</span><b>RG2026121900327</b></div>
        <div class="rg-kv"><span>实付</span><b>¥ {{ selfPay.toFixed(2) }}</b></div>
      </section>

      <div class="rg-bar">
        <div class="rg-bar-info">
          <b>就诊前请完成血压记录</b>
          <small>已有 3 天记录可直接带入诊室</small>
        </div>
        <span class="rg-cta" @click="props.onBack()">查看订单</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.rg-page {
  min-height: 100vh; width: 100vw; max-width: 430px; margin: 0 auto;
  overflow-x: hidden; padding-bottom: 92px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.rg-head {
  background: linear-gradient(150deg, #10b3ae 0%, #0b8f96 62%, #0a7f8b 100%);
  padding: 14px 16px 14px;
  border-radius: 0 0 18px 18px;
}
.rg-nav { display: flex; align-items: center; gap: 8px; }
.rg-back { width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; }
.rg-nav div { flex: 1; }
.rg-nav b { font-size: 16px; color: #fff; display: block; }
.rg-nav small { font-size: 10.5px; color: rgba(255, 255, 255, 0.72); }
.rg-help { width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; }
.rg-depts { display: flex; gap: 8px; margin-top: 14px; overflow-x: auto; padding-bottom: 2px; }
.rg-depts span {
  flex: none; font-size: 11.5px; color: rgba(255, 255, 255, 0.78);
  padding: 5px 11px; border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.24);
}
.rg-depts span.on { background: #fff; color: #0b8f96; font-weight: 600; border-color: #fff; }

.rg-card {
  margin: 10px 12px 0; background: #fff; border-radius: 15px; padding: 14px;
  box-shadow: 0 4px 14px rgba(16, 60, 80, 0.06);
}
.rg-sec { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 10px; }
.rg-sec b { font-size: 14px; }
.rg-sec small { font-size: 10.5px; color: #97a3b0; }

.rg-slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
.rg-slot {
  border: 1px solid #e6ebf0; border-radius: 12px; padding: 10px 12px;
  display: flex; flex-direction: column; gap: 3px; background: #fbfcfd;
}
.rg-slot.on { border-color: #0fa3a3; background: #f2fbfa; }
.rg-slot b { font-size: 12.5px; }
.rg-slot small { font-size: 10px; color: #8b97a4; }
.rg-slot em { font-style: normal; font-size: 10.5px; color: #0b8f96; }

.rg-doc { display: flex; gap: 10px; padding: 11px 0; border-top: 1px solid #f2f5f8; position: relative; }
.rg-doc:first-of-type { border-top: 0; padding-top: 2px; }
.rg-doc.on .rg-check { opacity: 1; }
.rg-avatar {
  width: 40px; height: 40px; border-radius: 12px; flex: none;
  background: #eaf8f6; border: 1px solid #cfece7; color: #0b8f96;
  font-size: 16px; font-weight: 700; display: flex; align-items: center; justify-content: center;
}
.rg-doc-main { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.rg-doc-line { display: flex; align-items: center; gap: 6px; }
.rg-doc-line b { font-size: 13.5px; }
.rg-doc-line small { font-size: 10.5px; color: #7f8c9b; }
.rg-expert { font-style: normal; font-size: 9.5px; color: #c58a2a; background: #fdf6e9; border: 1px solid #f3e2c4; border-radius: 6px; padding: 1px 5px; }
.rg-doc-good { font-size: 10.5px; color: #8b97a4; }
.rg-doc-foot { display: flex; align-items: center; gap: 10px; margin-top: 2px; }
.rg-doc-foot em { font-style: normal; font-size: 11.5px; color: #d9694f; font-weight: 600; }
.rg-doc-foot span { font-size: 10px; color: #97a3b0; }
.rg-check {
  position: absolute; right: 0; top: 14px; width: 20px; height: 20px; border-radius: 50%;
  background: #0fa3a3; display: flex; align-items: center; justify-content: center;
  opacity: 0; transition: opacity 0.15s;
}

.rg-patient { display: flex; align-items: center; gap: 10px; }
.rg-patient div { flex: 1; }
.rg-patient b { font-size: 13px; }
.rg-patient small { display: block; font-size: 10.5px; color: #8b97a4; margin-top: 3px; }
.rg-change { font-size: 10.5px; color: #0b8f96; border: 1px solid #b7e5df; border-radius: 8px; padding: 2px 8px; }

.rg-kv { display: flex; align-items: center; justify-content: space-between; padding: 8px 0; border-top: 1px dashed #f0f4f7; font-size: 12px; }
.rg-kv:first-of-type { border-top: 0; }
.rg-kv span { color: #8b97a4; }
.rg-kv b { font-weight: 600; }
.rg-green { color: #48b368 !important; }
.rg-total { display: flex; align-items: center; justify-content: space-between; margin-top: 6px; padding-top: 10px; border-top: 1px solid #f0f4f7; }
.rg-total span { font-size: 12px; color: #8b97a4; }
.rg-total b { font-size: 16px; color: #d9694f; }

.rg-bar {
  position: fixed; bottom: 0; left: 50%; transform: translateX(-50%);
  width: 100%; max-width: 430px; display: flex; align-items: center; gap: 12px;
  padding: 10px 14px 14px; background: rgba(255, 255, 255, 0.97);
  border-top: 1px solid #e8edf2; backdrop-filter: blur(8px);
}
.rg-bar-info { flex: 1; display: flex; flex-direction: column; gap: 3px; }
.rg-bar-info b { font-size: 12.5px; }
.rg-bar-info small { font-size: 10px; color: #97a3b0; }
.rg-cta { flex: none; background: #0fa3a3; color: #fff; font-size: 13px; font-weight: 600; border-radius: 20px; padding: 11px 26px; }

.rg-ok { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 22px 14px; }
.rg-ok-icon {
  width: 52px; height: 52px; border-radius: 50%; background: linear-gradient(160deg, #38c6b8, #0fa3a3);
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 8px 18px rgba(15, 163, 163, 0.28);
}
.rg-ok b { font-size: 16px; }
.rg-ok small { font-size: 11px; color: #8b97a4; }

.rg-qr-card { display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 18px 14px; }
.rg-qr {
  width: 172px; height: 172px; display: grid; gap: 0;
  padding: 8px; background: #fff; border: 1px solid #eef2f5; border-radius: 10px;
}
.rg-qr i { border-radius: 1px; background: transparent; }
.rg-qr i.dark { background: #17202b; }
.rg-qr-no { font-size: 12.5px; letter-spacing: 0.4px; }
.rg-qr-card small { font-size: 10.5px; color: #8b97a4; }
.rg-qr-tip { font-size: 10px; color: #0b8f96; background: #edf8f6; border-radius: 8px; padding: 3px 9px; }
</style>
