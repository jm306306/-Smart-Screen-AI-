<script setup lang="ts">
/**
 * 患者端 · 电子报告查验（对外公开页）
 * 业务语义：纸质/PDF 报告只要离开医院系统，就存在被改数、被套模板伪造的可能，
 * 所以报告不只是"打印出来"，还要能被第三方（外院、单位、保险）独立验真。
 * 判定只有两种结果——通过 / 不通过，不给"疑似"这种糊口结论。
 */
const props = defineProps<{ onBack: () => void }>();

import { computed, onMounted, ref } from 'vue';

interface VerifyData {
  valid: boolean;
  reason: string | null;
  reportNo: string;
  examNo: string;
  hospital: string;
  dept: string;
  patient: string;
  examAt: string;
  issuedAt: string;
  device: string;
  part: string;
  reportDoctor: string;
  reviewDoctor: string;
  digest: string;
  checkDigest: string;
  /** 版本与作废信息：旧版 PDF 扫码必须落到"已作废"，而不是"报告真实有效" */
  version?: number;
  latestReportNo?: string;
  latestDigest?: string;
  voidedAt?: string;
  voidReason?: string;
}

const qs = new URLSearchParams(window.location.search);
const no = qs.get('no') ?? '';
const given = (qs.get('d') ?? '').replace(/\s/g, '').toUpperCase();

const loading = ref(true);
const data = ref<VerifyData | null>(null);
const failed = ref(false);

/** 签发医师称谓：影像报告由影像科医师出具，其余按检查科室表述 */
/** 四种结论各自一套文案：有效 / 旧版作废 / 整份撤回 / 摘要不符，别混成一句"查验未通过" */
const verdict = computed(() => {
  const d = data.value;
  if (!d) return { tone: 'bad', icon: 'mdi:alert-octagon', color: '#c0392b', title: '', text: '' };
  if (d.valid) {
    return {
      tone: 'ok',
      icon: 'mdi:check-decagram',
      color: '#0d8f74',
      title: '报告真实有效',
      text: `该报告由本院${deptDoctor.value}签发，内容摘要与本报告一致，未被改动。`,
    };
  }
  if (d.reason === 'SUPERSEDED') {
    return {
      tone: 'warn',
      icon: 'mdi:file-replace-outline',
      color: '#b87333',
      title: '该版本已作废',
      text: d.latestReportNo
        ? `${d.reportNo} 已被修订版 ${d.latestReportNo} 替代，不再作为诊疗依据。请以现行版本为准。`
        : `${d.reportNo} 已随整份报告作废，不再作为诊疗依据。`,
    };
  }
  if (d.reason === 'REPORT_VOIDED') {
    return {
      tone: 'bad',
      icon: 'mdi:close-octagon-outline',
      color: '#c0392b',
      title: '报告已撤回',
      text: `${d.reportNo} 已由出具医师撤回作废${d.voidReason ? `（${d.voidReason}）` : ''}，该报告不能用于任何用途，请重新检查出具。`,
    };
  }
  if (d.reason === 'REPORT_NOT_ISSUED') {
    return {
      tone: 'warn',
      icon: 'mdi:clock-outline',
      color: '#b87333',
      title: '报告尚未签发',
      text: '该检查已完成，报告正在医师签发流程中，签发后本页才会显示有效结论。',
    };
  }
  if (d.reason === 'REPORT_NOT_FOUND') {
    return {
      tone: 'bad',
      icon: 'mdi:alert-octagon',
      color: '#c0392b',
      title: '查验未通过',
      text: '未查到该报告号。请确认报告编号是否抄录有误，或该报告并非本院出具。',
    };
  }
  return {
    tone: 'bad',
    icon: 'mdi:alert-octagon',
    color: '#c0392b',
    title: '查验未通过',
    text: '报告号存在，但内容摘要不匹配——报告正文可能被修改，请联系出具机构核实。',
  };
});

const deptDoctor = computed(() => ((data.value?.dept ?? '').includes('影像') ? '影像医师' : '报告医师'));

/** 摘要按 4 位一组显示，肉眼核对时才不会数错位 */
function group(hex: string) {
  const h = hex.replace(/\s/g, '').toUpperCase();
  return h.replace(/(.{4})/g, '$1 ').trim();
}

onMounted(async () => {
  try {
    const q = new URLSearchParams({ no, d: given });
    const res = await fetch(`/api/medical/report/verify?${q.toString()}`);
    const json = await res.json();
    data.value = json.data;
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="vf-page">
    <header class="vf-head">
      <button class="vf-back" @click="props.onBack()">
        <SvgIcon icon="mdi:chevron-left" :size="18" color="#e8fffb" />
      </button>
      <div class="vf-head-txt">
        <b>电子报告查验</b>
        <span>智慧医疗 · 互联网医院</span>
      </div>
      <SvgIcon icon="mdi:shield-check-outline" :size="22" color="#9fe8dd" />
    </header>

    <div v-if="loading" class="vf-loading">正在核验报告签名与内容摘要…</div>

    <template v-else-if="data">
      <!-- 结论：一眼可读，不留模糊地带 -->
      <section class="vf-verdict" :class="verdict.tone">
        <div class="vf-badge">
          <SvgIcon :icon="verdict.icon" :size="30" :color="verdict.color" />
        </div>
        <h2>{{ verdict.title }}</h2>
        <p>{{ verdict.text }}</p>
        <a
          v-if="data.reason === 'SUPERSEDED' && data.latestReportNo"
          class="vf-latest"
          :href="`/?view=verify&no=${encodeURIComponent(data.latestReportNo)}&d=${encodeURIComponent((data.latestDigest ?? '').replace(/\s/g, ''))}`"
        >
          查看现行版本 {{ data.latestReportNo }}
        </a>
      </section>

      <!-- 两项比对：把"凭什么说它是真的"摊开给用户看 -->
      <section class="vf-checks">
        <div class="vf-check">
          <span class="vf-ck-name">报告编号</span>
          <code class="vf-ck-val">{{ data.reportNo }}</code>
          <span
            class="vf-ck-tag"
            :class="data.reason === 'REPORT_NOT_FOUND' ? 'no' : data.reason === 'SUPERSEDED' || data.reason === 'REPORT_VOIDED' ? 'void' : 'yes'"
          >
            {{
              data.reason === 'REPORT_NOT_FOUND'
                ? '未匹配'
                : data.reason === 'SUPERSEDED'
                  ? '已作废'
                  : data.reason === 'REPORT_VOIDED'
                    ? '已撤回'
                    : '已匹配'
            }}
          </span>
        </div>
        <div class="vf-check">
          <span class="vf-ck-name">内容摘要</span>
          <code class="vf-ck-val">{{ group(data.digest) }}</code>
          <span class="vf-ck-tag" :class="data.reason === 'DIGEST_MISMATCH' ? 'no' : 'yes'">
            {{ data.reason === 'DIGEST_MISMATCH' ? '不一致' : '一致' }}
          </span>
        </div>
        <div v-if="given && data.reason === 'DIGEST_MISMATCH'" class="vf-mismatch">
          <em>报告上印的摘要</em>
          <code>{{ group(given) }}</code>
          <em>本院系统计算摘要</em>
          <code>{{ group(data.digest) }}</code>
        </div>
      </section>

      <!-- 报告信息：只露脱敏后的必要字段，不外泄病情 -->
      <section class="vf-card">
        <h3>报告信息</h3>
        <div class="vf-row"><span>患者</span><b>{{ data.patient }}</b></div>
        <div class="vf-row"><span>检查项目</span><b>{{ data.part }}</b></div>
        <div class="vf-row"><span>检查号</span><b class="mono">{{ data.examNo }}</b></div>
        <div class="vf-row"><span>检查时间</span><b>{{ data.examAt }}</b></div>
        <div v-if="(data.version ?? 1) > 1 || data.reason === 'SUPERSEDED'" class="vf-row">
          <span>报告版本</span><b>第 {{ data.version ?? 1 }} 版{{ data.reason === 'SUPERSEDED' ? ' · 已作废' : '' }}</b>
        </div>
        <div class="vf-row"><span>签发时间</span><b>{{ data.issuedAt }}</b></div>
        <div v-if="data.reason === 'REPORT_VOIDED' && data.voidedAt" class="vf-row">
          <span>撤回时间</span><b>{{ data.voidedAt }}</b>
        </div>
        <div class="vf-row"><span>报告医师</span><b>{{ data.reportDoctor }}</b></div>
        <div v-if="data.reviewDoctor" class="vf-row"><span>审核医师</span><b>{{ data.reviewDoctor }}</b></div>
        <div class="vf-row"><span>出具机构</span><b>{{ data.hospital }} · {{ data.dept }}</b></div>
      </section>

      <section class="vf-tips">
        <h3>查验说明</h3>
        <p>· 摘要由报告号、检查时间、患者信息与报告正文共同计算，正文改动一个字摘要即变化。</p>
        <p>· 纸质报告页脚印有同一串摘要，PDF 报告内嵌同款二维码，两者都指向本页。</p>
        <p>· 本页展示的是脱敏信息，用于核对真伪；完整报告请在互联网医院「我的报告」中查看。</p>
        <p>· 报告修订会出新版本并作废旧版：旧版扫码显示「该版本已作废」，不会判为真实有效。</p>
      </section>

      <p class="vf-foot">智慧医疗 · 互联网医院　电子报告查验服务</p>
    </template>

    <div v-else class="vf-loading bad">查验服务暂时不可用，请稍后重试或联系出具机构。</div>
  </div>
</template>

<style scoped>
.vf-page { min-height: 100vh; background: #f2f7f7; padding-bottom: 28px; }
.vf-head { display: flex; align-items: center; gap: 8px; padding: 12px 14px 14px; background: linear-gradient(135deg, #0d6f68, #12a294); color: #eafcf8; }
.vf-back { border: 0; background: rgba(255, 255, 255, 0.12); width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.vf-head-txt { flex: 1; min-width: 0; }
.vf-head-txt b { display: block; font-size: 14px; letter-spacing: 0.3px; }
.vf-head-txt span { font-size: 9.5px; opacity: 0.78; }

.vf-loading { margin: 14px; padding: 26px 16px; text-align: center; font-size: 11.5px; color: #6a8a8f; background: #fff; border-radius: 14px; }
.vf-loading.bad { color: #c0392b; }

.vf-verdict { margin: -6px 12px 0; padding: 18px 16px 16px; border-radius: 16px; text-align: center; background: #fff; box-shadow: 0 6px 18px rgba(13, 111, 104, 0.08); position: relative; }
.vf-verdict.ok { border-top: 3px solid #12a294; }
.vf-verdict.bad { border-top: 3px solid #d0554b; }
.vf-badge { width: 46px; height: 46px; margin: 0 auto 8px; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.vf-verdict.ok .vf-badge { background: rgba(18, 162, 148, 0.1); }
.vf-verdict.bad .vf-badge { background: rgba(208, 85, 75, 0.1); }
.vf-verdict h2 { margin: 0 0 6px; font-size: 16px; color: #143a3a; letter-spacing: 0.4px; }
.vf-verdict.bad h2 { color: #a8332a; }
.vf-verdict.warn { border-top: 3px solid #c98a45; }
.vf-verdict.warn .vf-badge { background: rgba(201, 138, 69, 0.12); }
.vf-verdict.warn h2 { color: #a86a2a; }
.vf-latest { display: inline-block; margin-top: 8px; padding: 6px 12px; border-radius: 999px; background: #fff; border: 1px solid #e0d3c1; color: #96703c; font-size: 10px; text-decoration: none; }
.vf-ck-tag.void { color: #a86a2a; background: rgba(201, 138, 69, 0.12); }
.vf-verdict p { margin: 0; font-size: 10.5px; line-height: 1.7; color: #5f7f84; }

.vf-checks { margin: 10px 12px 0; padding: 4px 12px; background: #fff; border-radius: 14px; box-shadow: 0 2px 10px rgba(13, 111, 104, 0.05); }
.vf-check { display: flex; align-items: center; gap: 8px; padding: 10px 0; border-bottom: 1px solid #eef5f5; }
.vf-check:last-child { border-bottom: 0; }
.vf-ck-name { flex: none; width: 54px; font-size: 10px; color: #8aa3a8; }
.vf-ck-val { flex: 1; min-width: 0; font-size: 11px; color: #1c4147; letter-spacing: 0.6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.vf-ck-tag { flex: none; font-size: 9px; padding: 2px 7px; border-radius: 999px; }
.vf-ck-tag.yes { color: #0d8f74; background: rgba(13, 143, 116, 0.1); }
.vf-ck-tag.no { color: #c0392b; background: rgba(192, 57, 43, 0.1); }
.vf-mismatch { padding: 8px 10px 10px; margin-bottom: 8px; background: rgba(192, 57, 43, 0.05); border-radius: 10px; }
.vf-mismatch em { display: block; font-style: normal; font-size: 9px; color: #a06b66; margin-bottom: 2px; }
.vf-mismatch code { display: block; font-size: 10.5px; color: #8d2f26; letter-spacing: 0.6px; margin-bottom: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.vf-mismatch code:last-child { margin-bottom: 0; }

.vf-card, .vf-tips { margin: 10px 12px 0; padding: 12px 14px; background: #fff; border-radius: 14px; box-shadow: 0 2px 10px rgba(13, 111, 104, 0.05); }
.vf-card h3, .vf-tips h3 { margin: 0 0 8px; font-size: 11.5px; color: #0d6f68; letter-spacing: 0.3px; }
.vf-row { display: flex; align-items: baseline; gap: 10px; padding: 4px 0; }
.vf-row span { flex: none; width: 56px; font-size: 10px; color: #8aa3a8; }
.vf-row b { font-size: 10.5px; color: #24474d; font-weight: 500; line-height: 1.5; }
.vf-row b.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.4px; }

.vf-tips p { margin: 0 0 5px; font-size: 10px; line-height: 1.75; color: #6b8a8f; }
.vf-tips p:last-child { margin-bottom: 0; }
.vf-foot { margin: 14px 0 0; text-align: center; font-size: 9px; color: #a6bcbf; }
</style>
