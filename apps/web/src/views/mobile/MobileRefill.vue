<script setup lang="ts">
/**
 * 患者端 · 慢病复诊续方
 * 慢病老人最怕为了开一盒降压药跑一趟医院。这里把续方拆成三步：
 * 选药 → 报近况 → AI 审方，最后仍由医生复核签发（互联网医院合规红线）。
 */
import { computed, ref } from 'vue';
import { emitMedicalEvent } from './live';

defineProps<{ onBack: () => void; onOpen?: (v: 'consult' | 'report') => void }>();

type Step = 1 | 2 | 3 | 4;
const step = ref<Step>(1);

const meds = [
  {
    id: 'm1',
    name: '苯磺酸氨氯地平片 5mg',
    usage: '1 片 / 日 · 晨服',
    left: '剩 5 天',
    price: 18.6,
    picked: true,
  },
  {
    id: 'm2',
    name: '阿托伐他汀钙片 20mg',
    usage: '1 片 / 晚服',
    left: '剩 9 天',
    price: 11.2,
    picked: true,
  },
  {
    id: 'm3',
    name: '阿司匹林肠溶片 100mg',
    usage: '1 片 / 日 · 餐后',
    left: '已停用（2025-11）',
    price: 6.4,
    picked: false,
  },
];

const picks = ref<string[]>(meds.filter((m) => m.picked).map((m) => m.id));
const toggle = (id: string) => {
  picks.value = picks.value.includes(id) ? picks.value.filter((x) => x !== id) : [...picks.value, id];
};

const condition = ref<string[]>([]);
const conds = ['近 2 周血压都在 130–145/80–90', '没有头晕、胸闷等不适', '没有加用其他药物'];
const toggleCond = (c: string) => {
  condition.value = condition.value.includes(c) ? condition.value.filter((x) => x !== c) : [...condition.value, c];
};

const total = computed(() =>
  meds
    .filter((m) => picks.value.includes(m.id))
    .reduce((sum, m) => sum + m.price, 0),
);
const selfPay = computed(() => +(total.value * 0.28).toFixed(1));

const review = [
  { label: '诊断与用药匹配', detail: '高血压 2 级 · 氨氯地平在适应范围内', ok: true },
  { label: '相互作用', detail: '氨氯地平 + 阿托伐他汀无禁忌配伍', ok: true },
  { label: '重复用药', detail: '近 30 天无同成分处方', ok: true },
  { label: '肝功能监测', detail: '他汀类连续使用 6 个月，建议复查 ALT', ok: false },
];

const submitting = ref(false);
const submit = () => {
  if (!picks.value.length) return;
  submitting.value = true;
  window.setTimeout(() => {
    submitting.value = false;
    step.value = 4;
    emitMedicalEvent('consult', {
      patient: '李*明',
      dept: '心血管内科',
      detail: '慢病续方提交，2 种药品，AI 审方 3 项通过 1 项提示',
    });
  }, 500);
};
</script>

<template>
  <div class="rf">
    <header class="rf-head">
      <div class="rf-nav">
        <span class="rf-back" @click="onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <div>
          <b>慢病复诊续方</b>
          <small>高血压 · 长期用药 · 每 28 天一次</small>
        </div>
      </div>
      <div class="rf-steps">
        <div v-for="(s, i) in ['选择药品', '病情确认', 'AI 审方', '医生复核']" :key="s" class="rf-st" :class="{ on: step > i + 1, cur: step === i + 1 }">
          <span>{{ i + 1 }}</span>
          <small>{{ s }}</small>
        </div>
      </div>
    </header>

    <section v-if="step === 1" class="rf-body">
      <div class="rf-card">
        <div class="rf-sec"><b>上次处方</b><small>2025-11-26 · 心血管内科 张医生</small></div>
        <div v-for="m in meds" :key="m.id" class="rf-med" :class="{ off: !picks.includes(m.id) }" @click="toggle(m.id)">
          <span class="rf-tick" :class="{ on: picks.includes(m.id) }">{{ picks.includes(m.id) ? '✓' : '' }}</span>
          <div class="rf-med-main">
            <b>{{ m.name }}</b>
            <small>{{ m.usage }}</small>
          </div>
          <div class="rf-med-side">
            <em>{{ m.left }}</em>
            <small>¥{{ m.price.toFixed(1) }}</small>
          </div>
        </div>
      </div>

      <div class="rf-card">
        <div class="rf-sec"><b>续方说明</b><small>医生审核时可见</small></div>
        <p class="rf-note">本次续方为同一诊断的延续治疗，若近 2 周出现头晕加重、血压 ≥ 160/100，请先线上问诊而不是直接续方。</p>
        <button type="button" class="rf-risk" @click="onOpen?.('consult')">我要先咨询医生 ›</button>
      </div>

      <div class="rf-bar">
        <div>
          <small>合计</small>
          <b>¥{{ total.toFixed(1) }}</b>
          <em>医保约报 ¥{{ (total - selfPay).toFixed(1) }}</em>
        </div>
        <button type="button" :disabled="!picks.length" @click="step = 2">下一步 · 报近况</button>
      </div>
    </section>

    <section v-else-if="step === 2" class="rf-body">
      <div class="rf-card">
        <div class="rf-sec"><b>近两周情况</b><small>勾选即确认，医生复核用</small></div>
        <div v-for="c in conds" :key="c" class="rf-cond" :class="{ on: condition.includes(c) }" @click="toggleCond(c)">
          <span class="rf-tick" :class="{ on: condition.includes(c) }">{{ condition.includes(c) ? '✓' : '' }}</span>
          <span>{{ c }}</span>
        </div>
      </div>

      <div class="rf-card">
        <div class="rf-sec"><b>最近血压记录</b><small>来自家用血压计 · 自动同步</small></div>
        <div class="rf-bp">
          <div v-for="d in [{ d: '12-14', v: '138/86' }, { d: '12-15', v: '142/88' }, { d: '12-16', v: '136/84' }, { d: '12-17', v: '140/86' }]" :key="d.d">
            <small>{{ d.d }}</small>
            <b>{{ d.v }}</b>
          </div>
        </div>
        <p class="rf-bp-note">4 次测量均值 139/86 · 达标（&lt; 140/90）</p>
      </div>

      <div class="rf-bar">
        <div>
          <small>已确认</small>
          <b>{{ condition.length }}/3</b>
          <em>项近况</em>
        </div>
        <button type="button" :disabled="condition.length < 2" @click="step = 3">AI 审方</button>
      </div>
    </section>

    <section v-else-if="step === 3" class="rf-body">
      <div class="rf-card">
        <div class="rf-sec">
          <b>AI 审方结果</b>
          <small>3 项通过 · 1 项提示</small>
        </div>
        <div v-for="r in review" :key="r.label" class="rf-chk" :class="{ warn: !r.ok }">
          <span class="rf-chk-ic" :class="{ warn: !r.ok }">{{ r.ok ? '✓' : '!' }}</span>
          <div>
            <b>{{ r.label }}</b>
            <small>{{ r.detail }}</small>
          </div>
        </div>
      </div>

      <div class="rf-card rf-amount">
        <div class="rf-sec"><b>费用</b><small>医保门诊慢病统筹</small></div>
        <div class="rf-amount-row"><span>药品合计</span><b>¥{{ total.toFixed(1) }}</b></div>
        <div class="rf-amount-row"><span>医保报销</span><b class="gin">-¥{{ (total - selfPay).toFixed(1) }}</b></div>
        <div class="rf-amount-row"><span>个人自付</span><b>¥{{ selfPay.toFixed(1) }}</b></div>
        <p class="rf-amount-note">配送费 0 元（满 29 元免运费），预计 24 小时内送达</p>
      </div>

      <div class="rf-bar">
        <div>
          <small>自付</small>
          <b>¥{{ selfPay.toFixed(1) }}</b>
          <em>提交后医生复核</em>
        </div>
        <button type="button" :disabled="submitting" @click="submit">{{ submitting ? '提交中…' : '提交续方申请' }}</button>
      </div>
    </section>

    <section v-else class="rf-body">
      <div class="rf-done">
        <span class="rf-done-ic">✓</span>
        <b>续方申请已提交</b>
        <small>心血管内科 张医生 预计 12 分钟内复核</small>
      </div>

      <div class="rf-card">
        <div class="rf-sec"><b>接下来</b><small>全程可在“消息”里跟踪</small></div>
        <div class="rf-tl">
          <div class="on"><i></i><div><b>提交申请</b><small>12:04 已完成</small></div></div>
          <div class="cur"><i></i><div><b>医生复核</b><small>在线 · 平均 12 分钟 · 需本人签名</small></div></div>
          <div><i></i><div><b>药房调剂</b><small>审核通过后自动流转</small></div></div>
          <div><i></i><div><b>配送到家</b><small>预计明日 10:00–14:00</small></div></div>
        </div>
        <p class="rf-done-note">如复核未通过（如血压控制不佳），医生会转成线上问诊，不产生费用。</p>
      </div>

      <div class="rf-actions">
        <button type="button" class="ghost" @click="onBack">返回首页</button>
        <button type="button" class="primary" @click="onOpen?.('consult')">联系医生</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.rf {
  width: 100%;
  max-width: 430px;
  min-height: 100vh;
  margin: 0 auto;
  box-sizing: border-box;
  background: #f4f7f8;
  overflow-x: hidden;
}
.rf-head {
  padding: 10px 14px 12px;
  background: linear-gradient(150deg, #0d7f8c, #13a79e);
  color: #fff;
}
.rf-nav {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 0 12px;
}
.rf-back {
  width: 26px;
  display: flex;
  justify-content: center;
  cursor: pointer;
}
.rf-nav b {
  display: block;
  font-size: 16px;
}
.rf-nav small {
  display: block;
  margin-top: 2px;
  font-size: 10.5px;
  opacity: 0.82;
}
.rf-steps {
  display: flex;
  align-items: center;
  gap: 4px;
}
.rf-st {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 4px;
  opacity: 0.55;
}
.rf-st span {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 9px;
}
.rf-st small {
  font-size: 9.5px;
  white-space: nowrap;
}
.rf-st.cur {
  opacity: 1;
}
.rf-st.cur span {
  background: #fff;
  color: #0d7f8c;
  border-color: #fff;
  font-weight: 700;
}
.rf-st.on {
  opacity: 0.9;
}
.rf-st.on span {
  background: rgba(255, 255, 255, 0.9);
  color: #0d7f8c;
  border-color: transparent;
}
.rf-body {
  padding: 12px 14px 76px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rf-card {
  padding: 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.rf-sec {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.rf-sec b {
  font-size: 13.5px;
  color: #12232b;
}
.rf-sec small {
  font-size: 10px;
  color: #8b97a4;
}
.rf-med {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px dashed #e8eff1;
  cursor: pointer;
}
.rf-med:last-child {
  border-bottom: none;
}
.rf-med.off {
  opacity: 0.55;
}
.rf-tick {
  flex: 0 0 auto;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1px solid #cfdde0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 11px;
  line-height: 1;
}
.rf-tick.on {
  background: #14a8a0;
  border-color: #14a8a0;
}
.rf-med-main {
  flex: 1;
  min-width: 0;
}
.rf-med-main b {
  display: block;
  font-size: 12.5px;
  color: #1b2a33;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rf-med-main small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #8b97a4;
}
.rf-med-side {
  flex: 0 0 auto;
  text-align: right;
}
.rf-med-side em {
  display: block;
  font-style: normal;
  font-size: 10px;
  color: #b4761a;
}
.rf-med-side small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #7b8895;
}
.rf-note {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.65;
  color: #58696f;
}
.rf-risk {
  align-self: flex-start;
  padding: 0;
  border: none;
  background: none;
  font-size: 11.5px;
  color: #0d8f8a;
  cursor: pointer;
}
.rf-cond {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 0;
  font-size: 12.5px;
  color: #1b2a33;
  cursor: pointer;
  border-bottom: 1px dashed #e8eff1;
}
.rf-cond:last-child {
  border-bottom: none;
}
.rf-cond.on {
  color: #0b5d63;
  font-weight: 600;
}
.rf-bp {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.rf-bp > div {
  padding: 7px 4px;
  border-radius: 7px;
  background: #f4f9f9;
  text-align: center;
}
.rf-bp small {
  display: block;
  font-size: 9px;
  color: #8b97a4;
}
.rf-bp b {
  display: block;
  margin-top: 3px;
  font-size: 12px;
  color: #1b2a33;
}
.rf-bp-note {
  margin: 2px 0 0;
  font-size: 10px;
  color: #2b8a5b;
}
.rf-chk {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 0;
  border-bottom: 1px dashed #e8eff1;
}
.rf-chk:last-child {
  border-bottom: none;
}
.rf-chk-ic {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  border-radius: 50%;
  background: #e6f5eb;
  color: #2b8a5b;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}
.rf-chk-ic.warn {
  background: #fff3dd;
  color: #b4761a;
}
.rf-chk div b {
  display: block;
  font-size: 12.5px;
  color: #1b2a33;
}
.rf-chk div small {
  display: block;
  margin-top: 2px;
  font-size: 10.5px;
  color: #8b97a4;
  line-height: 1.45;
}
.rf-chk.warn div b {
  color: #b4761a;
}
.rf-amount-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 12px;
  color: #58696f;
}
.rf-amount-row b {
  font-size: 13px;
  color: #1b2a33;
}
.rf-amount-row b.gin {
  color: #2b8a5b;
}
.rf-amount-note {
  margin: 2px 0 0;
  font-size: 10px;
  color: #97a4ae;
}
.rf-bar {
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
.rf-bar div {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 5px;
}
.rf-bar small {
  font-size: 10px;
  color: #8b97a4;
}
.rf-bar b {
  font-size: 17px;
  color: #c0261a;
}
.rf-bar em {
  font-style: normal;
  font-size: 9.5px;
  color: #8b97a4;
}
.rf-bar button {
  flex: 0 0 auto;
  padding: 10px 18px;
  border: none;
  border-radius: 999px;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.rf-bar button:disabled {
  background: #c3d4d6;
  cursor: not-allowed;
}
.rf-done {
  padding: 20px 12px 18px;
  border-radius: 10px;
  background: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
}
.rf-done-ic {
  width: 46px;
  color: #fff;
  font-size: 24px;
  line-height: 1;
  height: 46px;
  border-radius: 50%;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 12px rgba(13, 127, 140, 0.25);
}
.rf-done b {
  font-size: 15px;
  color: #12232b;
}
.rf-done small {
  font-size: 11px;
  color: #7b8895;
}
.rf-tl {
  display: flex;
  flex-direction: column;
  gap: 0;
}
.rf-tl > div {
  display: flex;
  gap: 9px;
  padding: 7px 0;
  position: relative;
}
.rf-tl i {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 50%;
  background: #d7e3e6;
}
.rf-tl .on i {
  background: #14a8a0;
}
.rf-tl .cur i {
  background: #f2b93c;
  box-shadow: 0 0 0 3px rgba(242, 185, 60, 0.18);
}
.rf-tl b {
  display: block;
  font-size: 12.5px;
  color: #1b2a33;
}
.rf-tl small {
  display: block;
  margin-top: 2px;
  font-size: 10.5px;
  color: #8b97a4;
}
.rf-tl .cur b {
  color: #b4761a;
}
.rf-done-note {
  margin: 2px 0 0;
  font-size: 10px;
  line-height: 1.6;
  color: #97a4ae;
}
.rf-actions {
  display: flex;
  gap: 9px;
}
.rf-actions button {
  flex: 1;
  padding: 11px 0;
  border-radius: 9px;
  font-size: 13px;
  cursor: pointer;
}
.rf-actions .ghost {
  border: 1px solid #dbe7ea;
  background: #fff;
  color: #58696f;
}
.rf-actions .primary {
  border: none;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  color: #fff;
  font-weight: 600;
}
</style>
