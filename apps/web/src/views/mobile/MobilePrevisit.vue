<script setup lang="ts">
/**
 * 患者端 · AI 预问诊（多轮对话）
 * 用固定话术树模拟真实预问诊采集：主诉 → 起病 → 伴随症状 → 既往史 → 摘要。
 * 关键在"红旗症状"分支：一旦命中肢体无力/言语不清，立即中止采集并转急诊，
 * 避免 AI 为了走完流程把急症患者留在线上问诊里。
 */
import { nextTick, onMounted, ref } from 'vue';
import { emitMedicalEvent } from './live';

defineProps<{ onBack: () => void; onOpen?: (v: 'register' | 'triage' | 'consult') => void }>();

type Msg = { role: 'ai' | 'me'; text: string; alert?: boolean };
type Step = { key: string; q: string; opts: string[]; ack: (ans: string) => string };

const steps: Step[] = [
  {
    key: 'chief',
    q: '您主要哪里不舒服？',
    opts: ['头晕、头痛', '胸闷、心慌', '腹部不适', '咳嗽、发热'],
    ack: (a) => `了解，${a}。我再问两个问题就能帮您分诊。`,
  },
  {
    key: 'onset',
    q: '这个症状从什么时候开始的？',
    opts: ['今天早上开始', '2–3 天', '一周以上'],
    ack: (a) => `记下了：${a}起病。`,
  },
  {
    key: '伴随',
    q: '有没有下面这些情况？（伴随症状很关键）',
    opts: ['心慌、出汗', '恶心、视物旋转', '肢体无力 / 言语不清', '都没有'],
    ack: () => '',
  },
  {
    key: 'history',
    q: '既往有没有确诊过这些疾病？',
    opts: ['高血压，未规律服药', '糖尿病', '都没有'],
    ack: (a) => `已记录既往史：${a}。最后确认一下用药情况。`,
  },
];

const msgs = ref<Msg[]>([
  { role: 'ai', text: '您好，我是互联网医院 AI 助手。先花 1 分钟问几个问题，帮您挂对科室、少排队。' },
  { role: 'ai', text: steps[0].q },
]);
const stepIdx = ref(0);
const typing = ref(false);
const done = ref(false);
const emergency = ref(false);
const picked = ref<Record<string, string>>({});
const draft = ref('');
const recording = ref(false);
const recSec = ref(0);
const recTimer = ref<number | null>(null);
const voiceText = '这两天早上起来头晕，自己量血压 152/96，平时没吃过药';
const area = ref<HTMLElement | null>(null);

const scrollToEnd = () => {
  const el = area.value;
  if (el) el.scrollTop = el.scrollHeight + 200;
};

const pushAi = (text: string, alert = false) => {
  typing.value = true;
  scrollToEnd();
  window.setTimeout(() => {
    typing.value = false;
    if (text) msgs.value.push({ role: 'ai', text, alert });
    if (!alert) msgs.value.push({ role: 'ai', text: steps[stepIdx.value]?.q ?? '' });
    void nextTick(scrollToEnd);
  }, 620);
};

const answer = (opt: string) => {
  const step = steps[stepIdx.value];
  if (!step || typing.value) return;
  msgs.value.push({ role: 'me', text: opt });
  if (step.key === 'chief') picked.value.chief = opt;
  if (step.key === 'onset') picked.value.onset = opt;
  if (step.key === '伴随') picked.value.side = opt;
  if (step.key === 'history') picked.value.history = opt;

  // 红旗症状：立即中止，转急诊
  if (step.key === '伴随' && opt.includes('肢体无力')) {
    emergency.value = true;
    typing.value = true;
    scrollToEnd();
    window.setTimeout(() => {
      typing.value = false;
      msgs.value.push({
        role: 'ai',
        alert: true,
        text: '⚠ 您描述的情况属于卒中可疑信号（FAST 阳性）。请不要继续线上问诊，立即拨打 120 或前往最近医院急诊，途中保持平卧、勿自行服药。',
      });
      done.value = true;
      scrollToEnd();
    }, 700);
    return;
  }

  stepIdx.value += 1;
  if (stepIdx.value >= steps.length) {
    typing.value = true;
    scrollToEnd();
    window.setTimeout(() => {
      typing.value = false;
      msgs.value.push({
        role: 'ai',
        text: '信息够了，我给您整理了一份预问诊摘要，已同步给接诊医生。',
      });
      done.value = true;
      void nextTick(scrollToEnd);
      emitMedicalEvent('triage', {
        patient: '李*明',
        dept: '心血管内科',
        detail: 'AI 预问诊完成，主诉头晕 2 天，血压 152/96，推荐心血管内科',
      });
      scrollToEnd();
    }, 700);
    return;
  }
  pushAi(step.ack(opt));
};

const send = () => {
  const t = draft.value.trim();
  if (!t || done.value) return;
  msgs.value.push({ role: 'me', text: t });
  draft.value = '';
  stepIdx.value = Math.min(stepIdx.value + 1, steps.length - 1);
  pushAi('收到，我记下来了。为了分诊准确，还是请您选一个更接近的选项。');
};

const startRec = () => {
  if (done.value || recording.value) return;
  recording.value = true;
  recSec.value = 0;
  recTimer.value = window.setInterval(() => {
    recSec.value += 1;
    if (recSec.value >= 6) stopRec();
  }, 1000);
};

const stopRec = () => {
  if (!recording.value) return;
  recording.value = false;
  if (recTimer.value) window.clearInterval(recTimer.value);
  recTimer.value = null;
  if (recSec.value < 1) return;
  // 演示用：固定返回一段与"头晕"主诉匹配的转写结果
  const t = voiceText;
  msgs.value.push({ role: 'me', text: `（语音）${t}` });
  if (stepIdx.value === 0) {
    picked.value.chief = '头晕、头痛';
    stepIdx.value = 1;
    pushAi('听到您说头晕、血压 152/96，我先按“头晕”来分诊，后面两个问题和它相关。');
  } else {
    pushAi('收到您补充的描述，我已记入病史。');
  }
};

const restart = () => {
  msgs.value = msgs.value.slice(0, 1);
  stepIdx.value = 0;
  done.value = false;
  emergency.value = false;
  picked.value = {};
};

onMounted(() => emitMedicalEvent('consult', { patient: '李*明', detail: '进入 AI 预问诊' }));
</script>

<template>
  <div class="pv">
    <header class="pv-head">
      <span class="pv-back" @click="onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
      <div class="pv-title">
        <b>AI 预问诊</b>
        <small>数智员工 · 平均 1 分 40 秒完成</small>
      </div>
      <span class="pv-step">{{ Math.min(stepIdx + 1, steps.length) }}/{{ steps.length }}</span>
    </header>

    <div ref="area" class="pv-body">
      <div v-for="(m, i) in msgs" :key="i" class="pv-row" :class="m.role">
        <span v-if="m.role === 'ai'" class="pv-avatar"><SvgIcon icon="mdi:robot-outline" :size="16" color="#fff" /></span>
        <p class="pv-bubble" :class="{ alert: m.alert }">{{ m.text }}</p>
      </div>

      <div v-if="typing" class="pv-row ai">
        <span class="pv-avatar"><SvgIcon icon="mdi:robot-outline" :size="16" color="#fff" /></span>
        <p class="pv-bubble typing"><i></i><i></i><i></i></p>
      </div>

      <section v-if="!done && !typing" class="pv-opts">
        <button v-for="o in steps[stepIdx]?.opts ?? []" :key="o" type="button" class="pv-opt" @click="answer(o)">
          {{ o }}
          <SvgIcon icon="mdi:chevron-right" :size="16" color="#8b97a4" />
        </button>
      </section>

      <section v-if="done" class="pv-sum">
        <div class="pv-sum-head">
          <b>{{ emergency ? '急诊优先 · 已转人工' : '预问诊摘要 · 已同步医生' }}</b>
          <em :class="{ danger: emergency }">{{ emergency ? '红色通道' : '待医生确认' }}</em>
        </div>

        <template v-if="!emergency">
          <dl>
            <div><dt>主诉</dt><dd>{{ picked.chief || '—' }} · {{ picked.onset || '—' }}</dd></div>
            <div><dt>伴随</dt><dd>{{ picked.side || '—' }}</dd></div>
            <div><dt>既往史</dt><dd>{{ picked.history || '—' }}</dd></div>
            <div><dt>自测体征</dt><dd>血压 152/96 mmHg · 心率 88 次/分</dd></div>
            <div><dt>红旗症状</dt><dd class="ok">未命中（FAST 阴性）</dd></div>
          </dl>
          <div class="pv-dept">
            <div class="pv-dept-line"><b>建议科室：心血管内科</b><em>匹配度 92%</em></div>
            <small>依据：晨起头晕 + 血压 152/96 + 未规律服降压药 + 家族史</small>
            <div class="pv-bar"><i style="width: 92%"></i></div>
            <p class="pv-slot">今日余号 8 · 预计候诊 12 分钟 · 可转线下首诊</p>
          </div>
          <div class="pv-actions">
            <button type="button" class="pv-btn primary" @click="onOpen?.('register')">去挂号</button>
            <button type="button" class="pv-btn" @click="onOpen?.('triage')">查看导诊报告</button>
          </div>
        </template>

        <template v-else>
          <p class="pv-emg">
            已按红色通道通知急诊分诊台，并将对话与体征一并推送。请在 10 分钟内到达急诊，避免自行驾车。
          </p>
          <div class="pv-actions">
            <button type="button" class="pv-btn primary" @click="onOpen?.('consult')">呼叫急诊医生</button>
            <button type="button" class="pv-btn" @click="restart">重新描述</button>
          </div>
        </template>
      </section>
    </div>

    <footer class="pv-foot">
      <transition name="pv-up">
        <div v-if="recording" class="pv-rec">
          <div class="pv-wave">
            <i v-for="n in 5" :key="n" :style="{ animationDelay: `${n * 0.12}s` }"></i>
          </div>
          <div class="pv-rec-txt">
            <b>正在听…</b>
            <small>口述症状即可，如“这两天头晕，血压 152/96”</small>
          </div>
          <em>{{ String(Math.floor(recSec / 60)).padStart(2, '0') }}:{{ String(recSec % 60).padStart(2, '0') }}</em>
          <button type="button" class="pv-rec-stop" @click="stopRec">结束</button>
        </div>
      </transition>
      <div class="pv-composer">
        <button type="button" class="pv-mic" :disabled="done" @click="startRec" aria-label="语音输入">
          <SvgIcon icon="mdi:microphone" :size="18" color="#0d7f8c" />
        </button>
        <input v-model="draft" type="text" placeholder="补充描述，或点左侧麦克风说话" @keyup.enter="send" />
        <button type="button" :disabled="done" @click="send">发送</button>
      </div>
      <p class="pv-note">AI 预问诊仅用于分诊，不提供诊断与处方 · 急危重症请拨 120</p>
    </footer>
  </div>
</template>

<style scoped>
.pv {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 430px;
  min-height: 100vh;
  margin: 0 auto;
  box-sizing: border-box;
  background: #f4f7f8;
  overflow-x: hidden;
}
.pv-head {
  position: sticky;
  top: 0;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 14px 12px;
  background: linear-gradient(135deg, #0d7f8c, #14a8a0);
  color: #fff;
}
.pv-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  cursor: pointer;
}
.pv-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pv-title b {
  font-size: 16px;
  font-weight: 700;
}
.pv-title small {
  font-size: 11px;
  opacity: 0.82;
}
.pv-step {
  font-size: 11px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
}
.pv-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 14px 8px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pv-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.pv-row.me {
  justify-content: flex-end;
}
.pv-avatar {
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(13, 127, 140, 0.28);
}
.pv-bubble {
  margin: 0;
  max-width: 280px;
  padding: 9px 12px;
  border-radius: 4px 12px 12px 12px;
  background: #fff;
  font-size: 13.5px;
  line-height: 1.6;
  color: #1b2a33;
  box-shadow: 0 1px 4px rgba(18, 54, 66, 0.07);
}
.pv-row.me .pv-bubble {
  border-radius: 12px 4px 12px 12px;
  background: #d8f2ef;
  color: #0b5d63;
}
.pv-bubble.alert {
  background: #fff1ef;
  border: 1px solid #ffc9c2;
  color: #b3261e;
  font-weight: 600;
}
.pv-bubble.typing {
  display: flex;
  gap: 4px;
  padding: 12px;
}
.pv-bubble.typing i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #14a8a0;
  animation: pvdot 1s infinite ease-in-out;
}
.pv-bubble.typing i:nth-child(2) {
  animation-delay: 0.15s;
}
.pv-bubble.typing i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes pvdot {
  0%, 60%, 100% { opacity: 0.35; transform: translateY(0); }
  30% { opacity: 1; transform: translateY(-3px); }
}
.pv-opts {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 2px;
}
.pv-opt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid #dbe7ea;
  border-radius: 8px;
  background: #fff;
  font-size: 13px;
  color: #1b2a33;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.pv-opt:active {
  border-color: #14a8a0;
  box-shadow: 0 0 0 2px rgba(20, 168, 160, 0.14);
}
.pv-sum {
  margin-top: 4px;
  padding: 12px;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 10px rgba(18, 54, 66, 0.08);
}
.pv-sum-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.pv-sum-head b {
  font-size: 13.5px;
  color: #12232b;
}
.pv-sum-head em {
  font-style: normal;
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 999px;
  background: #eaf6f4;
  color: #0d7f8c;
}
.pv-sum-head em.danger {
  background: #ffeae7;
  color: #c0261a;
}
.pv-sum dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pv-sum dl > div {
  display: flex;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.5;
}
.pv-sum dt {
  flex: 0 0 56px;
  color: #7b8895;
}
.pv-sum dd {
  flex: 1;
  margin: 0;
  color: #1b2a33;
}
.pv-sum dd.ok {
  color: #2b8a5b;
  font-weight: 600;
}
.pv-dept {
  margin-top: 10px;
  padding: 10px;
  border-radius: 8px;
  background: #f3faf9;
  border: 1px solid #d3ecea;
}
.pv-dept-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.pv-dept-line b {
  font-size: 13px;
  color: #0b5d63;
}
.pv-dept-line em {
  font-style: normal;
  font-size: 11px;
  color: #0d8f8a;
  font-weight: 700;
}
.pv-dept small {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: #6b7b86;
  line-height: 1.5;
}
.pv-bar {
  height: 4px;
  margin-top: 7px;
  border-radius: 2px;
  background: #e0eeec;
  overflow: hidden;
}
.pv-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #14a8a0, #46c9b6);
}
.pv-slot {
  margin: 7px 0 0;
  font-size: 11px;
  color: #0b5d63;
}
.pv-emg {
  margin: 0 0 10px;
  font-size: 12.5px;
  line-height: 1.7;
  color: #8a2018;
}
.pv-actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}
.pv-btn {
  flex: 1;
  padding: 10px 0;
  border: 1px solid #d3e2e5;
  border-radius: 8px;
  background: #fff;
  font-size: 13px;
  color: #1b2a33;
  cursor: pointer;
}
.pv-btn.primary {
  flex: 1.2;
  border: none;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  color: #fff;
  font-weight: 600;
}
.pv-foot {
  position: sticky;
  bottom: 0;
  padding: 8px 14px 12px;
  background: #fff;
  border-top: 1px solid #e5edee;
}
.pv-composer {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pv-composer .pv-mic {
  flex: 0 0 auto;
  width: 36px;
  min-width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid #dbe7ea;
  border-radius: 50%;
  background: #f2f9f8;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.pv-composer .pv-mic:disabled {
  opacity: 0.5;
}
.pv-rec {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 8px;
  padding: 9px 12px;
  border-radius: 12px;
  background: linear-gradient(120deg, #0d7f8c, #16b0a4);
  color: #fff;
}
.pv-wave {
  display: flex;
  align-items: center;
  gap: 3px;
  flex: 0 0 auto;
}
.pv-wave i {
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.9);
  animation: pvwave 0.9s infinite ease-in-out;
}
.pv-wave i:nth-child(2) {
  height: 20px;
}
.pv-wave i:nth-child(4) {
  height: 18px;
}
@keyframes pvwave {
  0%, 100% { transform: scaleY(0.4); opacity: 0.6; }
  50% { transform: scaleY(1); opacity: 1; }
}
.pv-rec-txt {
  flex: 1;
  min-width: 0;
}
.pv-rec-txt b {
  display: block;
  font-size: 12px;
}
.pv-rec-txt small {
  display: block;
  margin-top: 2px;
  font-size: 9.5px;
  opacity: 0.82;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.pv-rec em {
  font-style: normal;
  font-size: 11px;
  opacity: 0.9;
  flex: 0 0 auto;
}
.pv-rec-stop {
  flex: 0 0 auto;
  padding: 5px 11px;
  border: none;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  color: #0d7f8c;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}
.pv-up-enter-active,
.pv-up-leave-active {
  transition: all 0.18s ease;
}
.pv-up-enter-from,
.pv-up-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
.pv-composer input {
  flex: 1;
  min-width: 0;
  padding: 9px 12px;
  border: 1px solid #dbe7ea;
  border-radius: 999px;
  background: #f5f8f9;
  font-size: 12.5px;
  outline: none;
}
.pv-composer button {
  flex: 0 0 auto;
  padding: 0 16px;
  border: none;
  border-radius: 999px;
  background: #14a8a0;
  color: #fff;
  font-size: 12.5px;
  cursor: pointer;
}
.pv-composer button:disabled {
  background: #c3d4d6;
}
.pv-note {
  margin: 7px 0 0;
  font-size: 10px;
  color: #97a4ae;
  text-align: center;
}
</style>
