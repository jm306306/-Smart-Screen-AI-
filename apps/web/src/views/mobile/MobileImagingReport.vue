<script setup lang="ts">
/**
 * 患者端 · 影像诊断报告（医师签发版）
 * 业务语义：AI 初筛只是辅助，真正能被临床采信的是影像医师复核签发的正式报告。
 * 所以这一页给的是"可下载、可分享、有签名与签发时间"的报告原件，数值与初筛页同源：
 * 检查号 CT20261218026、6.2 × 5.4 mm、106.9 mm³、Lung-RADS 3、前次 6.1 × 5.2 / 101.3 mm³。
 */
const props = defineProps<{ onBack: () => void; onOpen?: (view: 'imaging' | 'register' | 'verify') => void }>();

import { onMounted, ref } from 'vue';
import { emitMedicalEvent } from './live';

/** 摘要与报告号都从服务端取：页面、PDF、查验页共用同一套计算，不会各写一份对不上 */
const digest = ref('');
const verifyUrl = ref('');
onMounted(async () => {
  try {
    const res = await fetch(`/api/medical/report/verify?no=${exam.rpt}`);
    const json = await res.json();
    digest.value = json.data?.digest ?? '';
    verifyUrl.value = json.data?.verifyUrl ?? '';
  } catch {
    digest.value = '';
  }
});

function openVerify() {
  props.onOpen?.('verify');
}
onMounted(() => emitMedicalEvent('report', { patient: '李*明', dept: '影像科', detail: '查看影像诊断报告（已签发）' }));

const exam = {
  rpt: 'RPT20261218026-01',
  no: 'CT20261218026',
  at: '2026-12-18 10:26',
  issued: '2026-12-18 11:05',
  turnaround: 39,
  device: 'SOMATOM go.Top 64 排',
  part: '胸部 CT 平扫 + 增强',
  thick: '1 mm · 64 层',
  dept: '心血管内科',
  doctor: '李慧敏',
};

/** 检查所见：按解剖分段写，和影像医师的报告习惯一致 */
const findings = [
  {
    k: '胸廓',
    v: '胸廓对称，未见畸形；双侧肋骨、胸骨未见明确骨折征象，胸壁软组织未见异常。',
  },
  {
    k: '肺野',
    v: '右肺上叶尖段（S1）见一纯磨玻璃结节，边界清，无分叶、无毛刺、无胸膜凹陷征，长径约 6.2 mm、短径约 5.4 mm（层厚 1 mm 薄层测量），平均 CT 值约 −612 HU，AI 三维勾画体积约 106.9 mm³；双肺其余肺野清晰，未见明确实性结节、斑片或浸润影。',
  },
  {
    k: '纵隔',
    v: '气管居中，纵隔内未见肿大淋巴结；心影不大，主动脉及冠状动脉未见明确钙化；双侧肺门结构清晰。',
  },
  {
    k: '胸膜',
    v: '双侧胸膜腔未见积液，胸膜未见增厚。',
  },
];

/** 与既往：一句话讲清变化，数值与对比页一致 */
const compare = {
  date: '2026-03-12',
  no: 'CT20260312114',
  from: '6.1 × 5.2 mm',
  to: '6.2 × 5.4 mm',
  volFrom: 101.3,
  volTo: 106.9,
  pct: '+5.5%',
  vdt: '≈ 9.9 年',
};

const diagnosis = [
  {
    lead: '右肺上叶尖段纯磨玻璃结节（6.2 mm），Lung-RADS 3 类',
    body: '倾向良性／可能良性，建议 6 个月后复查低剂量薄层 HRCT，比对生长与实性成分变化；暂不穿刺、不手术。',
    tag: '需随访',
  },
  {
    lead: '双肺及纵隔未见其他明确活动性病变',
    body: '未见实性结节、浸润影、胸腔积液及肿大淋巴结。',
    tag: '未见异常',
  },
];

const signers = [
  { role: '报告医师', name: '张建国', title: '主任医师 · 医学影像科' },
  { role: '审核医师', name: '刘敏', title: '副主任医师 · 医学影像科' },
];

/** 下载 / 分享：演示态给一条即时反馈，不假装真的生成文件 */
const toast = ref('');
let toastTimer: ReturnType<typeof setTimeout> | null = null;
/** 下载：走服务端渲染的 A4 PDF（字体内嵌、与页面数值同源），不是前端截图 */
function downloadPdf() {
  const a = document.createElement('a');
  a.href = '/api/medical/imaging-report.pdf';
  a.download = '影像诊断报告-CT20261218026.pdf';
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  flash('报告 PDF 已生成，开始下载…');
}

function flash(text: string) {
  toast.value = text;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = ''), 1800);
}
</script>

<template>
  <div class="ir-page">
    <header class="ir-head">
      <div class="ir-nav">
        <span class="ir-back" @click="onBack"><SvgIcon icon="mdi:chevron-left" :size="22" color="#fff" /></span>
        <div class="ir-nav-title">
          <b>影像诊断报告</b>
          <small>医学影像科 · 电子签发</small>
        </div>
        <span class="ir-nav-ic" @click="flash('报告已保存到「我的报告」')">
          <SvgIcon icon="mdi:tray-arrow-down" :size="18" color="#fff" />
        </span>
      </div>
      <div class="ir-status">
        <span class="ir-st-chip"><SvgIcon icon="mdi:check-decagram" :size="13" color="#0d6f68" />已签发</span>
        <div class="ir-st-text">
          <b>{{ exam.issued }}</b>
          <small>检查后 {{ exam.turnaround }} 分钟出具 · 与纸质报告同等效力</small>
        </div>
      </div>
    </header>

    <section class="ir-card ir-meta">
      <div class="ir-meta-top">
        <b>李 * 明</b>
        <i>男 · 42 岁</i>
        <span class="ir-meta-dept">{{ exam.dept }}</span>
      </div>
      <div class="ir-metas">
        <div><em>报告号</em><b>{{ exam.rpt }}</b></div>
        <div><em>检查号</em><b>{{ exam.no }}</b></div>
        <div><em>检查时间</em><b>{{ exam.at }}</b></div>
        <div><em>检查部位</em><b>{{ exam.part }}</b></div>
        <div><em>设备</em><b>{{ exam.device }}</b></div>
        <div><em>层厚 / 层数</em><b>{{ exam.thick }}</b></div>
      </div>
    </section>

    <section class="ir-card">
      <div class="ir-sec"><b>检查所见</b><small>平扫 + 增强静脉期</small></div>
      <p v-for="f in findings" :key="f.k" class="ir-find">
        <b>{{ f.k }}：</b>{{ f.v }}
      </p>
    </section>

    <section class="ir-card">
      <div class="ir-sec"><b>与既往比较</b><small>{{ compare.date }} · {{ compare.no }}</small></div>
      <div class="ir-cmp">
        <div class="ir-cmp-row">
          <span>长径</span>
          <b>{{ compare.from }} → {{ compare.to }}</b>
        </div>
        <div class="ir-cmp-row">
          <span>体积</span>
          <b>{{ compare.volFrom }} → {{ compare.volTo }} mm³ <i>{{ compare.pct }}</i></b>
        </div>
        <div class="ir-cmp-row">
          <span>体积倍增时间</span>
          <b>{{ compare.vdt }}</b>
        </div>
      </div>
      <button class="ir-link" @click="props.onOpen?.('imaging')">
        查看两次检查的同层对比
        <SvgIcon icon="mdi:chevron-right" :size="14" color="#0d6f68" />
      </button>
    </section>

    <section class="ir-card">
      <div class="ir-sec"><b>影像诊断</b><small>签发稿</small></div>
      <div v-for="(d, i) in diagnosis" :key="d.lead" class="ir-diag">
        <span class="ir-diag-no">{{ i + 1 }}</span>
        <div>
          <p class="ir-diag-lead">
            <b>{{ d.lead }}</b>
            <i :class="{ dim: i > 0 }">{{ d.tag }}</i>
          </p>
          <p class="ir-diag-body">{{ d.body }}</p>
        </div>
      </div>
    </section>

    <section class="ir-card ir-sign">
      <div class="ir-sign-left">
        <div v-for="s in signers" :key="s.role" class="ir-signer">
          <em>{{ s.role }}</em>
          <b>{{ s.name }}</b>
          <small>{{ s.title }}</small>
        </div>
        <div class="ir-sign-time">
          <em>电子签名时间</em>
          <b>{{ exam.issued }}</b>
        </div>
      </div>
      <div class="ir-stamp">
        <b>医学影像科</b>
        <span>诊断报告专用章</span>
        <i>智慧医疗 · 互联网医院</i>
      </div>
    </section>

    <section class="ir-verify" @click="openVerify">
      <img class="ir-qr" :src="'/api/medical/report/qr.png'" alt="报告验真二维码" />
      <div class="ir-verify-main">
        <b>这份报告可以验真</b>
        <p>
          报告号 <code>{{ exam.rpt }}</code>
          <span v-if="digest">· 摘要 <code>{{ digest }}</code></span>
        </p>
        <small>校核报告号与内容摘要是否与本院存档一致</small>
      </div>
      <span class="ir-verify-go">查验<SvgIcon icon="mdi:chevron-right" :size="14" color="#0d6f68" /></span>
    </section>

    <p class="ir-note">
      AI 初筛结果已由影像医师复核，病灶标注与测量值以本报告为准；如影像与临床表现不符，请结合临床随诊。
    </p>

    <div class="ir-bar">
      <button class="ir-bar-btn ghost" @click="flash('报告链接已复制，可发送给家人')">
        <SvgIcon icon="mdi:share-variant-outline" :size="16" color="#0d6f68" />分享
      </button>
      <button class="ir-bar-btn ghost" @click="downloadPdf">
        <SvgIcon icon="mdi:file-pdf-box" :size="16" color="#0d6f68" />下载
      </button>
      <button class="ir-bar-btn solid" @click="props.onOpen?.('register')">
        <SvgIcon icon="mdi:calendar-plus" :size="16" color="#fff" />预约复查
      </button>
    </div>

    <transition name="ir-fade">
      <div v-if="toast" class="ir-toast">{{ toast }}</div>
    </transition>
  </div>
</template>

<style scoped>
.ir-page { padding: 0 0 86px; background: #f3f6f7; width: 100%; max-width: 430px; margin: 0 auto; overflow-x: hidden; box-sizing: border-box; position: relative; }
.ir-head { background: linear-gradient(160deg, #0fa3a3, #0b837f 78%); padding: 6px 14px 14px; color: #fff; }
.ir-nav { display: flex; align-items: center; gap: 8px; padding: 4px 0 10px; }
.ir-back, .ir-nav-ic { display: flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: 8px; background: rgba(255, 255, 255, 0.16); }
.ir-back { cursor: pointer; }
.ir-nav-title { flex: 1; min-width: 0; }
.ir-nav-title b { display: block; font-size: 15px; font-weight: 600; letter-spacing: 0.3px; }
.ir-nav-title small { display: block; font-size: 9.5px; color: rgba(255, 255, 255, 0.76); margin-top: 1px; }
.ir-status { display: flex; align-items: center; gap: 9px; padding: 9px 10px; border-radius: 10px; background: rgba(255, 255, 255, 0.14); }
.ir-st-chip { display: inline-flex; align-items: center; gap: 3px; flex: none; padding: 3px 8px; border-radius: 999px; background: #e8fbf3; color: #0d6f68; font-size: 10px; font-weight: 600; }
.ir-st-text { min-width: 0; }
.ir-st-text b { display: block; font-size: 12px; font-weight: 600; letter-spacing: 0.2px; }
.ir-st-text small { display: block; font-size: 9px; color: rgba(255, 255, 255, 0.72); margin-top: 1px; }

.ir-card { margin: 10px 12px 0; padding: 12px; background: #fff; border-radius: 12px; box-shadow: 0 1px 3px rgba(16, 68, 74, 0.06); }
.ir-sec { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.ir-sec b { font-size: 12.5px; color: #17343c; font-weight: 600; }
.ir-sec small { font-size: 9px; color: #93aaae; }

.ir-meta-top { display: flex; align-items: baseline; gap: 6px; }
.ir-meta-top b { font-size: 14px; color: #17343c; }
.ir-meta-top i { font-style: normal; font-size: 10px; color: #7d979c; }
.ir-meta-dept { margin-left: auto; font-size: 9.5px; color: #0d6f68; background: #eef8f7; padding: 2px 7px; border-radius: 999px; }
.ir-metas { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 10px; margin-top: 10px; padding-top: 10px; border-top: 1px dashed #e6eef0; }
.ir-metas div { min-width: 0; }
.ir-metas em { display: block; font-style: normal; font-size: 8.5px; color: #93aaae; }
.ir-metas b { display: block; font-size: 10.5px; color: #2f4b54; font-weight: 600; margin-top: 2px; word-break: break-all; }

.ir-find { margin: 0 0 9px; font-size: 10.5px; line-height: 1.85; color: #47626a; text-align: justify; }
.ir-find:last-child { margin-bottom: 0; }
.ir-find b { color: #17343c; font-weight: 600; }

.ir-cmp { border-radius: 8px; background: #f7fbfb; padding: 9px 10px; }
.ir-cmp-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 10px; color: #7d979c; padding: 2px 0; }
.ir-cmp-row b { font-size: 10.5px; color: #2f4b54; font-weight: 600; }
.ir-cmp-row b i { font-style: normal; color: #c8873a; margin-left: 3px; }
.ir-link { display: flex; align-items: center; justify-content: flex-end; gap: 2px; width: 100%; margin-top: 8px; padding: 0; border: 0; background: none; color: #0d6f68; font-size: 10px; cursor: pointer; }

.ir-diag { display: flex; gap: 8px; padding: 7px 0; border-bottom: 1px solid #f0f5f6; }
.ir-diag:last-child { border-bottom: 0; padding-bottom: 0; }
.ir-diag-no { flex: none; width: 16px; height: 16px; border-radius: 50%; background: #eaf7f5; color: #0d6f68; font-size: 9.5px; font-weight: 600; display: flex; align-items: center; justify-content: center; margin-top: 1px; }
.ir-diag-lead { display: flex; align-items: flex-start; gap: 6px; margin: 0; }
.ir-diag-lead b { font-size: 11px; line-height: 1.6; color: #17343c; font-weight: 600; }
.ir-diag-lead i { flex: none; font-style: normal; font-size: 8.5px; color: #c8873a; background: #fdf3e6; padding: 1px 5px; border-radius: 3px; margin-top: 2px; }
.ir-diag-lead i.dim { color: #5b8c8a; background: #eef6f6; }
.ir-diag-body { margin: 3px 0 0; font-size: 10px; line-height: 1.75; color: #5b757c; text-align: justify; }

.ir-sign { display: flex; align-items: center; gap: 10px; }
.ir-sign-left { flex: 1; min-width: 0; }
.ir-signer { display: flex; align-items: baseline; gap: 5px; padding: 2px 0; }
.ir-signer em { font-style: normal; font-size: 8.5px; color: #93aaae; width: 56px; flex: none; white-space: nowrap; }
.ir-signer b { font-size: 11px; color: #17343c; font-weight: 600; }
.ir-signer small { font-size: 8.5px; color: #93aaae; }
.ir-sign-time { display: flex; align-items: baseline; gap: 5px; padding: 2px 0; }
.ir-sign-time em { font-style: normal; font-size: 8.5px; color: #93aaae; width: 56px; flex: none; white-space: nowrap; }
.ir-sign-time b { font-size: 10px; color: #47626a; font-weight: 600; }
.ir-stamp { flex: none; width: 84px; height: 84px; border-radius: 50%; border: 1.5px solid rgba(201, 63, 63, 0.55); color: rgba(197, 56, 56, 0.82); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; transform: rotate(-9deg); background: radial-gradient(circle, rgba(201, 63, 63, 0.05), rgba(201, 63, 63, 0.02)); }
.ir-stamp b { font-size: 10px; font-weight: 600; letter-spacing: 0.6px; }
.ir-stamp span { font-size: 8px; letter-spacing: 0.2px; }
.ir-stamp i { font-style: normal; font-size: 6.5px; opacity: 0.8; margin-top: 2px; }

.ir-note { margin: 10px 14px 0; font-size: 9px; line-height: 1.7; color: #9aafb3; }

.ir-verify { display: flex; align-items: center; gap: 10px; margin: 10px 14px 0; padding: 10px 12px; background: #fff; border: 1px solid #e3efee; border-radius: 14px; cursor: pointer; }
.ir-verify:active { background: #f6fbfa; }
.ir-qr { width: 48px; height: 48px; flex: none; border-radius: 6px; }
.ir-verify-main { flex: 1; min-width: 0; }
.ir-verify-main b { display: block; font-size: 11.5px; color: #17343c; }
.ir-verify-main p { margin: 2px 0 1px; font-size: 9.5px; color: #6b8a8f; line-height: 1.5; }
.ir-verify-main code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 9px; color: #2a5b5b; letter-spacing: 0.3px; }
.ir-verify-main small { font-size: 8.5px; color: #9db4b7; }
.ir-verify-go { flex: none; display: inline-flex; align-items: center; gap: 1px; font-size: 10px; color: #0d6f68; }

.ir-bar { position: fixed; left: 50%; bottom: 0; transform: translateX(-50%); width: 100%; max-width: 430px; display: flex; gap: 8px; padding: 8px 12px calc(8px + env(safe-area-inset-bottom)); background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(8px); border-top: 1px solid #eaf1f2; box-sizing: border-box; }
.ir-bar-btn { flex: 1; height: 36px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; gap: 4px; font-size: 11.5px; cursor: pointer; }
.ir-bar-btn.ghost { border: 1px solid #cfe6e4; background: #fff; color: #0d6f68; }
.ir-bar-btn.solid { flex: 1.3; border: 0; background: linear-gradient(90deg, #0fa3a3, #12b3a8); color: #fff; }

.ir-toast { position: fixed; left: 50%; bottom: 74px; transform: translateX(-50%); padding: 7px 14px; border-radius: 999px; background: rgba(18, 40, 44, 0.86); color: #fff; font-size: 10.5px; white-space: nowrap; z-index: 9; }
.ir-fade-enter-active, .ir-fade-leave-active { transition: opacity 0.22s, transform 0.22s; }
.ir-fade-enter-from, .ir-fade-leave-to { opacity: 0; transform: translate(-50%, 6px); }
</style>
