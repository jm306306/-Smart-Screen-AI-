<script setup lang="ts">
/**
 * 医生端 · 互联网医院接诊台
 * 与患者端 AI 预问诊配对：患者答完的摘要直接落到医生队列里，
 * 医生看到的是"已整理好的主诉+体征+红旗筛查"，而不是从零问病史。
 * 关键动作：AI 建议可采纳/可改写，处方必须医生签名，AI 不落笔。
 */
import { computed, ref } from 'vue';
import { emitMedicalEvent } from './live';

interface Queue {
  id: string;
  name: string;
  meta: string;
  chief: string;
  wait: string;
  risk: '普通' | '关注' | '紧急';
  ai: string;
}

const queue: Queue[] = [
  {
    id: 'q1',
    name: '李*明',
    meta: '男 42 岁 · 首诊 · 图文问诊',
    chief: '晨起头晕 2 天，自测血压 152/96',
    wait: '已等待 3 分钟',
    risk: '关注',
    ai: 'AI 预问诊已完成 · 摘要 6 项',
  },
  {
    id: 'q2',
    name: '王*华',
    meta: '女 61 岁 · 复诊 · 高血压随访',
    chief: '血压波动 150–165/90，无头晕',
    wait: '已等待 8 分钟',
    risk: '普通',
    ai: 'AI 已比对近 3 月血压记录',
  },
  {
    id: 'q3',
    name: '赵*',
    meta: '男 35 岁 · 首诊 · 图文问诊',
    chief: '胸闷 1 小时，伴出汗',
    wait: '已等待 1 分钟',
    risk: '紧急',
    ai: '红旗命中：胸痛+出汗，建议转急诊',
  },
];

interface Archive {
  bp: string;
  bpNote: string;
  bpTrend: string;
  meds: string;
  allergy: string;
  flags: { k: string; v: string; tone: 'warn' | 'ok' }[];
  visits: { d: string; dept: string; txt: string }[];
  syncedAt: string;
}

/** 按患者挂"来诊前档案"：首诊有历史档案的才给，急诊新患者没有 */
const records: Record<string, Archive | null> = {
  q1: {
    bp: '143.7 / 86',
    bpNote: '近 14 天 7 次 · 最高 152/96',
    bpTrend: '较上月下降 8 mmHg',
    meds: '2 种在用（阿司匹林 2026-11 停用）',
    allergy: '青霉素（已拦截）',
    flags: [
      { k: '同型半胱氨酸', v: '13.5 ↑', tone: 'warn' },
      { k: '体重 / BMI', v: '83.2 · 26.2', tone: 'warn' },
      { k: '血脂 LDL-C', v: '3.4', tone: 'ok' },
    ],
    visits: [
      { d: '12-18', dept: '心血管内科', txt: '本次复诊 · 心电图待做' },
      { d: '11-20', dept: '检验科', txt: '血常规异常（WBC 11.2↑）' },
      { d: '10-12', dept: '影像科', txt: '肺结节 6.2mm · Lung-RADS 3' },
      { d: '08-05', dept: '内分泌科', txt: '糖耐量异常 · 生活方式干预' },
    ],
    syncedAt: '12-18 15:54',
  },
  q2: {
    bp: '152 / 92',
    bpNote: '近 3 月 12 次 · 晨峰明显',
    bpTrend: '波动 150–165/90',
    meds: '氨氯地平 5mg qd（依从性 68%）',
    allergy: '否认药物过敏',
    flags: [
      { k: '尿微量白蛋白', v: '32 mg/g ↑', tone: 'warn' },
      { k: 'eGFR', v: '78', tone: 'ok' },
      { k: '颈动脉超声', v: '内膜增厚', tone: 'warn' },
    ],
    visits: [
      { d: '11-02', dept: '心血管内科', txt: '调药为 5mg qd' },
      { d: '09-18', dept: '检验科', txt: '尿微量白蛋白升高' },
      { d: '06-10', dept: '超声科', txt: '颈动脉内膜增厚' },
    ],
    syncedAt: '12-18 15:42',
  },
  q3: null,
};

const active = ref<Queue | null>(null);
const showArchive = ref(false);
const adopted = ref(false);
const submitted = ref(false);
const signed = ref(false);

const summary = [
  ['主诉', '头晕、头痛 · 2–3 天'],
  ['伴随', '心慌、出汗；无肢体无力 / 言语不清'],
  ['既往', '高血压，未规律服药（近 1 年未复诊）'],
  ['体征', '血压 152/96 mmHg · 心率 88 次/分'],
  ['红旗', 'FAST 阴性 · 无胸痛 · 无呼吸困难'],
  ['用药', '未服降压药；否认药物过敏'],
];

const summaryBy: Record<string, [string, string][]> = {
  q3: [
    ['主诉', '胸闷 1 小时 · 压榨感，向左肩放射'],
    ['伴随', '大汗、恶心；无晕厥 / 无发热'],
    ['既往', '吸烟 15 年，否认高血压、糖尿病'],
    ['体征', '心率 102 · 血压 138/86 · 末梢湿冷'],
    ['红旗', '胸痛 + 出汗 + 放射痛：ACS 待排，红色通道已触发'],
    ['用药', '无长期用药；否认药物过敏'],
  ],
};

const aiPlan = [
  { t: '原发性高血压 2 级（中危）', c: 86, why: '多次 ≥150/95 + 未规律服药 + 家族史' },
  { t: '颈源性 / 前庭性头晕（待排）', c: 62, why: '体位相关，需查颈椎与耳石症' },
  { t: '焦虑相关血压升高', c: 34, why: '连续加班，但静息血压仍偏高' },
];

const planBy: Record<string, { t: string; c: number; why: string }[]> = {
  q3: [
    { t: '急性冠脉综合征（ACS）', c: 91, why: '压榨性胸痛 + 出汗 + 放射痛，符合高危特征' },
    { t: '主动脉夹层（待排）', c: 46, why: '需双上肢血压差与 D-二聚体排除' },
    { t: '胃食管反流（可能性低）', c: 12, why: '症状不随体位改变，无烧心' },
  ],
};

const checks = [
  { name: '动态血压监测（24h）', why: '确认非白大衣高血压' },
  { name: '血生化 + 血脂 + 同型半胱氨酸', why: '评估靶器官与危险分层' },
  { name: '心电图 + 心脏超声', why: '排查左室肥厚与心律失常' },
];

const rx = [
  { name: '苯磺酸氨氯地平片 5mg', dose: '1 片 / 日 · 晨服', days: '28 天' },
  { name: '阿托伐他汀钙片 20mg', dose: '1 片 / 晚服', days: '28 天' },
];

const checksBy: Record<string, { name: string; why: string }[]> = {
  q3: [
    { name: '心电图（即刻）+ 肌钙蛋白', why: '10 分钟内完成，判断是否 STEMI' },
    { name: '床旁胸片 + D-二聚体', why: '排除夹层与肺栓塞' },
    { name: '急诊留观 / 呼叫 120 转运', why: '不满足线上处置条件' },
  ],
};

const curSummary = computed(() => summaryBy[active.value?.id ?? ''] ?? summary);
const curPlan = computed(() => planBy[active.value?.id ?? ''] ?? aiPlan);
const curChecks = computed(() => checksBy[active.value?.id ?? ''] ?? checks);
const isEmergency = computed(() => active.value?.id === 'q3');

const open = (q: Queue) => {
  active.value = q;
  showArchive.value = false;
  adopted.value = false;
  submitted.value = false;
  signed.value = false;
};

const adopt = () => {
  adopted.value = true;
  emitMedicalEvent('aiRead', { dept: '心血管内科', detail: '张* 医生采纳 AI 诊断建议（高血压 2 级）' });
};

const submit = () => {
  submitted.value = true;
  emitMedicalEvent('consult', {
    patient: active.value?.name,
    detail: '医生接诊完成，开具处方 2 项并预约 2 周复诊',
  });
};
</script>

<template>
  <div class="dr">
    <header class="dr-head">
      <div class="dr-top">
        <div class="dr-who">
          <span class="dr-avatar">张</span>
          <div>
            <b>张医生 · 心血管内科</b>
            <small>主治医师 · 互联网医院出诊中</small>
          </div>
        </div>
        <span class="dr-online"><i></i>在线</span>
      </div>
      <div class="dr-kpi">
        <div><b>18</b><small>今日接诊</small></div>
        <div><b>3</b><small>待接诊</small></div>
        <div><b>2.4<em>min</em></b><small>平均响应</small></div>
        <div><b>96<em>%</em></b><small>AI 摘要采纳</small></div>
      </div>
    </header>

    <section v-if="!active" class="dr-list">
      <div class="dr-sec">
        <b>待接诊队列</b>
        <small>AI 预问诊摘要已就绪，点击接诊</small>
      </div>
      <div v-for="q in queue" :key="q.id" class="dr-card" @click="open(q)">
        <div class="dr-card-top">
          <span class="dr-name">{{ q.name }}</span>
          <em class="dr-risk" :class="q.risk === '紧急' ? 'high' : q.risk === '关注' ? 'mid' : ''">{{ q.risk }}</em>
          <span class="dr-wait">{{ q.wait }}</span>
        </div>
        <small class="dr-meta">{{ q.meta }}</small>
        <p class="dr-chief">{{ q.chief }}</p>
        <div class="dr-ai">
          <span class="dr-ai-tag"><SvgIcon icon="mdi:robot-outline" :size="13" color="#0d7f8c" /> 数智员工</span>
          {{ q.ai }}
        </div>
        <div class="dr-card-foot">
          <span v-if="records[q.id]" class="dr-has-archive">档案已同步</span>
          <span>接诊 →</span>
        </div>
      </div>
      <p class="dr-note">AI 只做整理与提示，诊断与处方须医生确认后生效</p>
    </section>

    <section v-else class="dr-work">
      <div class="dr-back" @click="active = null">
        <SvgIcon icon="mdi:chevron-left" :size="20" color="#0b5d63" /> 返回队列
      </div>

      <div class="dr-patient">
        <span class="dr-avatar big">{{ active.name.slice(0, 1) }}</span>
        <div>
          <b>{{ active.name }}</b>
          <small>{{ active.meta }}</small>
        </div>
        <em class="dr-risk" :class="active.risk === '紧急' ? 'high' : 'mid'">{{ active.risk }}</em>
      </div>

      <div class="dr-banner">
        <SvgIcon icon="mdi:clipboard-check-outline" :size="16" color="#0d7f8c" />
        <span>AI 预问诊摘要已同步 · 采集耗时 1 分 12 秒 · 患者未补充新症状</span>
      </div>

      <section class="dr-block dr-archive">
        <div class="dr-sec">
          <b>健康档案</b>
          <small v-if="records[active.id]">已同步 {{ records[active.id]!.syncedAt }}</small>
          <small v-else>无既往档案</small>
        </div>

        <template v-if="records[active.id]">
          <div class="ar-metrics">
            <div>
              <small>血压（14 天均值）</small>
              <b>{{ records[active.id]!.bp }}</b>
              <em>{{ records[active.id]!.bpNote }}</em>
            </div>
            <div>
              <small>用药</small>
              <b class="sm">{{ records[active.id]!.meds }}</b>
              <em>{{ records[active.id]!.bpTrend }}</em>
            </div>
          </div>

          <div class="ar-allergy">
            <SvgIcon icon="mdi:alert-outline" :size="14" color="#c0261a" />
            <span>过敏史：<b>{{ records[active.id]!.allergy }}</b></span>
          </div>

          <div class="ar-flags">
            <span v-for="f in records[active.id]!.flags" :key="f.k" :class="f.tone">
              {{ f.k }} <b>{{ f.v }}</b>
            </span>
          </div>

          <div class="ar-toggle" @click="showArchive = !showArchive">
            {{ showArchive ? '收起就诊记录' : '展开近 ' + records[active.id]!.visits.length + ' 次就诊记录' }}
            <SvgIcon :icon="showArchive ? 'mdi:chevron-up' : 'mdi:chevron-down'" :size="15" color="#6d7d86" />
          </div>

          <div v-if="showArchive" class="ar-visits">
            <div v-for="v in records[active.id]!.visits" :key="v.d + v.txt" class="ar-visit">
              <b>{{ v.d }}</b>
              <span>{{ v.dept }}</span>
              <small>{{ v.txt }}</small>
            </div>
            <p class="ar-note">档案由患者端同步，含自测血压、检验、影像与用药记录</p>
          </div>
        </template>
        <p v-else class="ar-empty">该患者无历史档案，按急诊流程先行处置，不做常规问诊。</p>
      </section>

      <section class="dr-block">
        <div class="dr-sec"><b>预问诊摘要</b><small>AI 整理 · 可直接写入病历</small></div>
        <dl>
          <div v-for="s in curSummary" :key="s[0]">
            <dt>{{ s[0] }}</dt>
            <dd>{{ s[1] }}</dd>
          </div>
        </dl>
      </section>

      <section class="dr-block">
        <div class="dr-sec">
          <b>AI 诊断建议</b>
          <small>按置信度排序 · 仅供参考</small>
        </div>
        <div v-for="(a, i) in curPlan" :key="a.t" class="dr-plan" :class="{ top: i === 0 }">
          <div class="dr-plan-line">
            <b>{{ a.t }}</b>
            <em>{{ a.c }}%</em>
          </div>
          <div class="dr-bar"><i :style="{ width: a.c + '%' }"></i></div>
          <small>{{ a.why }}</small>
        </div>
        <button type="button" class="dr-adopt" :class="{ done: adopted }" @click="adopt">
          {{ adopted ? '已采纳主要诊断，将写入病历' : isEmergency ? '采纳并转急诊绿色通道' : '采纳 AI 主要诊断' }}
        </button>
      </section>

      <section class="dr-block">
        <div class="dr-sec"><b>建议检查</b><small>按危险分层</small></div>
        <div v-for="c in curChecks" :key="c.name" class="dr-check">
          <span class="dr-check-ic">{{ isEmergency ? "急" : "检" }}</span>
          <div>
            <b>{{ c.name }}</b>
            <small>{{ c.why }}</small>
          </div>
          <em>开具</em>
        </div>
      </section>

      <section v-if="!isEmergency" class="dr-block">
        <div class="dr-sec"><b>电子处方</b><small>需医生签名后生效</small></div>
        <div v-for="r in rx" :key="r.name" class="dr-rx">
          <div>
            <b>{{ r.name }}</b>
            <small>{{ r.dose }}</small>
          </div>
          <em>{{ r.days }}</em>
        </div>
        <div class="dr-sign">
          <span>医师签名：张*（心血管内科）</span>
          <button type="button" :class="{ ok: signed }" @click="signed = true">
            {{ signed ? '已签名' : '签名并提交' }}
          </button>
        </div>
      </section>

      <section v-else class="dr-block dr-emg">
        <div class="dr-sec"><b>急诊处置</b><small>线上不开方，先救命</small></div>
        <p class="emg-line">已通知急诊科预留抢救单元，预计 6 分钟到院。院前处置：</p>
        <div class="emg-item"><b>嚼服阿司匹林 300mg</b><span>无过敏史，符合 STEMI 院前方案</span></div>
        <div class="emg-item"><b>静卧、禁食、持续心电监护</b><span>勿自行驾车，家属陪同或 120 转运</span></div>
        <div class="emg-item warn"><b>不在此开长期处方</b><span>线上问诊不满足急危重症处置条件</span></div>
      </section>

      <div v-if="submitted" class="dr-toast">
        接诊完成 · 处方已流转药房，2 周后自动随访
      </div>
      <button v-if="signed && !submitted" type="button" class="dr-submit" @click="submit">完成接诊</button>
      <button v-else-if="!signed" type="button" class="dr-submit ghost" @click="submit">转诊 / 结束会话</button>
    </section>
  </div>
</template>

<style scoped>
.dr {
  width: 100%;
  max-width: 430px;
  min-height: 100vh;
  margin: 0 auto;
  box-sizing: border-box;
  background: #f4f7f8;
  overflow-x: hidden;
}
.dr-head {
  padding: 16px 14px 14px;
  background: linear-gradient(140deg, #0d7f8c, #12a89f);
  color: #fff;
}
.dr-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.dr-who {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.dr-avatar {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 15px;
  flex: 0 0 auto;
}
.dr-avatar.big {
  width: 40px;
  height: 40px;
  background: #e7f6f4;
  color: #0b7d80;
}
.dr-who b {
  display: block;
  font-size: 15px;
}
.dr-who small {
  display: block;
  margin-top: 3px;
  font-size: 10.5px;
  opacity: 0.85;
}
.dr-online {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
}
.dr-online i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #7dffbf;
}
.dr-kpi {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-top: 14px;
}
.dr-kpi > div {
  padding: 7px 8px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.14);
  text-align: center;
}
.dr-kpi b {
  display: block;
  font-size: 17px;
  line-height: 1.1;
}
.dr-kpi b em {
  font-style: normal;
  font-size: 10px;
  margin-left: 1px;
  opacity: 0.8;
}
.dr-kpi small {
  font-size: 9.5px;
  opacity: 0.82;
}
.dr-list,
.dr-work {
  padding: 12px 14px 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.dr-sec {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.dr-sec b {
  font-size: 13.5px;
  color: #12232b;
}
.dr-sec small {
  font-size: 10.5px;
  color: #8b97a4;
}
.dr-card {
  padding: 11px 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
  cursor: pointer;
}
.dr-card-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.dr-name {
  font-size: 14px;
  font-weight: 700;
  color: #12232b;
}
.dr-risk {
  font-style: normal;
  font-size: 9.5px;
  padding: 2px 6px;
  border-radius: 4px;
  background: #eef3f5;
  color: #6b7b86;
}
.dr-risk.mid {
  background: #fff6e6;
  color: #b4761a;
}
.dr-risk.high {
  background: #ffeceb;
  color: #c0261a;
  font-weight: 700;
}
.dr-wait {
  margin-left: auto;
  font-size: 10px;
  color: #8b97a4;
}
.dr-meta {
  display: block;
  margin-top: 4px;
  font-size: 10.5px;
  color: #8b97a4;
}
.dr-chief {
  margin: 7px 0 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: #1b2a33;
}
.dr-ai {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  background: #f0f9f8;
  font-size: 11px;
  color: #0b5d63;
  line-height: 1.4;
}
.dr-ai-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex: 0 0 auto;
  font-size: 10px;
  font-weight: 700;
}
.dr-card-foot {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
  font-size: 11.5px;
  color: #0d8f8a;
  font-weight: 600;
}
.dr-note {
  margin: 4px 0 0;
  font-size: 10px;
  color: #97a4ae;
  text-align: center;
}
.dr-back {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12px;
  color: #0b5d63;
  cursor: pointer;
}
.dr-patient {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
}
.dr-patient b {
  display: block;
  font-size: 14.5px;
  color: #12232b;
}
.dr-patient small {
  display: block;
  margin-top: 3px;
  font-size: 10.5px;
  color: #8b97a4;
}
.dr-patient > em {
  margin-left: auto;
}
.dr-banner {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #eaf7f6;
  font-size: 10.5px;
  line-height: 1.5;
  color: #0b5d63;
}
.dr-block {
  padding: 12px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 1px 6px rgba(18, 54, 66, 0.07);
  display: flex;
  flex-direction: column;
  gap: 9px;
}
.dr-block dl {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dr-block dl > div {
  display: flex;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.5;
}
.dr-block dt {
  flex: 0 0 44px;
  color: #7b8895;
}
.dr-block dd {
  flex: 1;
  margin: 0;
  color: #1b2a33;
}
.dr-plan {
  padding: 8px 9px;
  border-radius: 7px;
  background: #f7fafa;
  border-left: 2px solid #cfdde0;
}
.dr-plan.top {
  border-left-color: #14a8a0;
  background: #f2faf9;
}
.dr-plan-line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.dr-plan-line b {
  font-size: 12.5px;
  color: #12232b;
}
.dr-plan-line em {
  font-style: normal;
  font-size: 11px;
  font-weight: 700;
  color: #0d8f8a;
}
.dr-bar {
  height: 3px;
  margin: 6px 0 5px;
  border-radius: 2px;
  background: #e4eeef;
  overflow: hidden;
}
.dr-bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #14a8a0, #57cdba);
}
.dr-plan small {
  font-size: 10.5px;
  color: #7b8895;
  line-height: 1.45;
}
.dr-adopt {
  padding: 9px 0;
  border: 1px solid #14a8a0;
  border-radius: 8px;
  background: #fff;
  color: #0d8f8a;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.dr-adopt.done {
  background: #eaf7f6;
  border-color: #bfe4e1;
  color: #0b5d63;
}
.dr-check {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 0;
  border-bottom: 1px dashed #e8eff1;
}
.dr-check:last-child {
  border-bottom: none;
}
.dr-check-ic {
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: #eff8f8;
  color: #0d7f8c;
  font-size: 11px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}
.dr-check div {
  flex: 1;
  min-width: 0;
}
.dr-check b {
  display: block;
  font-size: 12px;
  color: #1b2a33;
}
.dr-check small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #8b97a4;
}
.dr-check em {
  font-style: normal;
  flex: 0 0 auto;
  padding: 3px 10px;
  border-radius: 999px;
  background: #f0f7f8;
  font-size: 10.5px;
  color: #0d8f8a;
}
.dr-rx {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px dashed #e8eff1;
}
.dr-rx b {
  display: block;
  font-size: 12.5px;
  color: #1b2a33;
}
.dr-rx small {
  display: block;
  margin-top: 2px;
  font-size: 10px;
  color: #8b97a4;
}
.dr-rx em {
  font-style: normal;
  font-size: 10.5px;
  color: #7b8895;
}
.dr-sign {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 4px;
}
.dr-sign span {
  font-size: 10.5px;
  color: #7b8895;
}
.dr-sign button {
  padding: 7px 14px;
  border: none;
  border-radius: 999px;
  background: #14a8a0;
  color: #fff;
  font-size: 11.5px;
  cursor: pointer;
}
.dr-sign button.ok {
  background: #cfe9e6;
  color: #0b5d63;
}
.dr-submit {
  margin-top: 2px;
  padding: 12px 0;
  border: none;
  border-radius: 10px;
  background: linear-gradient(135deg, #14a8a0, #0d7f8c);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}
.dr-submit.ghost {
  background: #fff;
  color: #6b7b86;
  border: 1px solid #dbe7ea;
  font-weight: 500;
}
.dr-toast {
  padding: 11px 12px;
  border-radius: 8px;
  background: #eaf7f6;
  font-size: 12px;
  color: #0b5d63;
  line-height: 1.5;
}

/* 来诊前档案：先看纵向数据，再看本次主诉 */
.dr-archive {
  border: 1px solid #e3eff0;
  background: #fbfefe;
}
.ar-metrics {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.ar-metrics > div {
  flex: 1;
  min-width: 0;
  padding: 8px 9px;
  border-radius: 8px;
  background: #f2f9f9;
}
.ar-metrics small {
  display: block;
  font-size: 9.5px;
  color: #7b8895;
}
.ar-metrics b {
  display: block;
  margin-top: 2px;
  font-size: 17px;
  line-height: 1.15;
  color: #123b42;
}
.ar-metrics b.sm {
  font-size: 11px;
  line-height: 1.45;
  font-weight: 600;
  color: #1b2a33;
  white-space: normal;
}
.ar-metrics em {
  display: block;
  margin-top: 2px;
  font-style: normal;
  font-size: 9px;
  color: #8b97a4;
}
.ar-allergy {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: 7px;
  background: #fdeeee;
  font-size: 10.5px;
  color: #8c2f27;
}
.ar-allergy b {
  color: #c0261a;
}
.ar-flags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 8px;
}
.ar-flags span {
  padding: 3px 7px;
  border-radius: 5px;
  font-size: 9.5px;
  background: #f2f6f7;
  color: #55676f;
}
.ar-flags span.warn {
  background: #fdf3e6;
  color: #a2711f;
}
.ar-flags span b {
  font-weight: 600;
}
.ar-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px dashed #e6eeef;
  font-size: 10.5px;
  color: #0b7f86;
  cursor: pointer;
}
.ar-visits {
  margin-top: 6px;
  display: flex;
  flex-direction: column;
}
.ar-visit {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 4px 0;
  font-size: 10px;
  border-bottom: 1px dashed #f0f4f5;
}
.ar-visit b {
  flex: 0 0 38px;
  font-size: 10px;
  color: #37474f;
}
.ar-visit span {
  flex: 0 0 72px;
  color: #0b7f86;
}
.ar-visit small {
  flex: 1;
  color: #6d7d86;
}
.ar-note {
  margin: 6px 0 0;
  font-size: 9px;
  color: #a9b4bd;
}
.ar-empty {
  margin: 8px 0 0;
  padding: 8px;
  border-radius: 7px;
  background: #fdf6ec;
  font-size: 10px;
  line-height: 1.5;
  color: #a2711f;
}

.dr-has-archive {
  margin-right: 8px;
  padding: 1px 6px;
  border-radius: 4px;
  background: #eef8f7;
  color: #0b7f86 !important;
  font-size: 9.5px;
}

.dr-emg { border: 1px solid #f3d3cf; background: #fdf7f6; }
.emg-line { margin: 8px 0 4px; font-size: 10.5px; line-height: 1.6; color: #8c2f27; }
.emg-item { display: flex; align-items: baseline; gap: 8px; padding: 6px 0; border-bottom: 1px dashed #f0dcd9; }
.emg-item:last-child { border-bottom: none; }
.emg-item b { flex: 0 0 132px; font-size: 11px; color: #1b2a33; }
.emg-item span { flex: 1; font-size: 9.5px; color: #7d6a68; line-height: 1.5; }
.emg-item.warn b { color: #c0261a; }
</style>
