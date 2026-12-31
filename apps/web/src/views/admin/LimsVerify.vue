<script setup lang="ts">
/**
 * 报告验真（对外公开页）
 *
 * 客户拿到的是一张纸/一份 PDF，扫右下角二维码就落到这里。所以这个页面：
 *  - 不登录、不要后台壳，手机上打开就要能看清结论
 *  - 只回答"真不真、还有效吗、谁签的"，不展示检测结果明细
 *  - 摘要对不上时把话说重一点：这通常意味着文件被改过，不是原件
 */
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { verifyPublicReport, type VerifyResult } from './lims-api';

const route = useRoute();
const no = ref(String(route.query.no ?? ''));
const d = ref(String(route.query.d ?? ''));
const receipt=String(route.query.receipt ?? '');
const signer=ref('');
const agree=ref(false);
const busy=ref(false);
const downloaded=ref(false);
const signed=ref(false);
async function claim(action:'pdf'|'receipt') {
  if (busy.value || !receipt || !result.value?.valid || result.value.no!==route.query.no) return;
  busy.value=true; error.value='';
  try {
    const res=await fetch('/api/public/lims/delivery/'+encodeURIComponent(result.value.no || '')+'/'+action,{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token:receipt,name:signer.value,agree:agree.value}),
    });
    if(!res.ok) throw new Error((await res.json()).message || '链接已失效，请联系出具机构');
    if(action==='pdf'){
      const url=URL.createObjectURL(await res.blob());
      const a=document.createElement('a'); a.href=url; a.download=result.value.no+'.pdf'; a.click();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      downloaded.value=true;
    } else signed.value=true;
  } catch(e:any) { error.value=e.message || '请求失败，请重试'; }
  finally { busy.value=false; }
}
const result = ref<VerifyResult | null>(null);
const loading = ref(false);
const error = ref('');

const tone = computed(() => {
  if (!result.value) return 'idle';
  if (!result.value.found) return 'miss';
  return result.value.valid ? 'ok' : 'bad';
});
const headline = computed(() => {
  const r = result.value;
  if (!r) return '等待查询';
  if (!r.found) return '没有这份报告';
  return r.valid ? '这份报告是真的，且仍然有效' : '这份报告不能作为有效报告使用';
});

async function lookup() {
  if (!no.value.trim()) { error.value = '请输入报告编号'; return; }
  loading.value = true; error.value = ''; result.value = null;
  try {
    result.value = await verifyPublicReport(no.value.trim(), d.value.trim() || undefined);
  } catch (e: any) {
    error.value = e?.message ?? '验真服务暂时不可用';
  } finally {
    loading.value = false;
  }
}

onMounted(() => { if (no.value.trim()) lookup(); });
</script>

<template>
  <div class="verify-page">
    <header class="v-head">
      <div class="v-brand"><b>屏智 LIMS</b><span>检验检测报告验真</span></div>
      <div class="v-sub">本页由出具机构提供，用于核验报告真伪与有效性；不展示检测结果明细。</div>
    </header>

    <section v-if="!receipt" class="v-search">
      <label>
        <span>报告编号</span>
        <input v-model="no" placeholder="例如 BG202612280002" @keyup.enter="lookup" />
      </label>
      <label class="d-field">
        <span>内容指纹（二维码自带，可留空）</span>
        <input v-model="d" class="mono" placeholder="16 位摘要" @keyup.enter="lookup" />
      </label>
      <button class="v-btn" :class="{ loading }" @click="lookup">验真</button>
    </section>

    <div v-if="error" class="v-err">{{ error }}</div>

    <section v-if="receipt && result?.valid && result.no===route.query.no" class="claim">
      <h2>领取检测报告 · {{ result.no }}</h2>
      <p v-if="signed">签收成功，领取链接已关闭。请妥善保管已下载的文件。</p>
      <template v-else>
        <p>请先下载并核对报告，确认文件可打开后再签收。签收后此链接失效。</p>
        <button class="v-btn" :disabled="busy" @click="claim('pdf')">下载正式 PDF</button>
        <template v-if="downloaded">
          <input class="signer" maxlength="60" v-model.trim="signer" placeholder="签收人姓名" aria-label="签收人姓名">
          <label><input type="checkbox" v-model="agree"> 我已收到这份报告并确认签收</label>
          <button class="v-btn" :disabled="busy || !agree || !signer" @click="claim('receipt')">确认签收</button>
        </template>
      </template>
    </section>
    <section v-if="result" class="v-card" :class="tone">
      <div class="v-banner">
        <span class="v-badge">{{ result.found ? (result.valid ? '有效' : '无效') : '未找到' }}</span>
        <b>{{ headline }}</b>
      </div>
      <ul v-if="result.reasons?.length" class="v-reasons">
        <li v-for="r in result.reasons" :key="r">{{ r }}</li>
      </ul>
      <p v-if="!result.found" class="v-reason-single">{{ result.reason }}</p>

      <template v-if="result.found">
        <dl class="v-meta">
          <div><dt>报告编号</dt><dd class="mono">{{ result.no }}</dd></div>
          <div><dt>委托单位</dt><dd>{{ result.client }}</dd></div>
          <div><dt>报告名称</dt><dd>{{ result.title }}</dd></div>
          <div><dt>合同编号</dt><dd>{{ result.contractNo || '—' }}</dd></div>
          <div><dt>样品类别</dt><dd>{{ result.categoryName || '—' }}</dd></div>
          <div><dt>执行标准</dt><dd>{{ result.standardCode || '—' }}</dd></div>
          <div><dt>签发时间</dt><dd>{{ result.issuedAt || '未签发' }}</dd></div>
          <div><dt>报告状态</dt><dd>{{ result.statusLabel }}</dd></div>
          <div v-if="result.supersedesNo"><dt>替代报告</dt><dd class="mono">{{ result.supersedesNo }}（已作废）</dd></div>
          <div v-if="result.voidedAt"><dt>作废时间</dt><dd>{{ result.voidedAt }}</dd></div>
        </dl>

        <div class="v-digest">
          <div>
            <span>内容指纹 SHA-1（前 16 位）</span>
            <b class="mono">{{ result.digest }}</b>
          </div>
          <div>
            <span>与二维码比对</span>
            <b>{{ result.digestMatch === null ? '未提供指纹，未比对' : result.digestMatch ? '一致' : '不一致' }}</b>
          </div>
          <div>
            <span>签名链</span>
            <b>{{ result.chainOk ? '完整' : '不完整，请立即联系出具机构' }}</b>
          </div>
          <div>
            <span>机构签章</span>
            <b v-if="result.seal?.ok === true">已签章 · {{ result.seal.provider }}</b>
            <b v-else-if="result.seal?.ok === false">签章不符，勿采信</b>
            <b v-else>未启用（仅手写签名 + 指纹）</b>
          </div>
        </div>

        <div class="v-signs">
          <div v-for="s in result.signs" :key="s.hash" class="v-sign">
            <span>{{ s.label }}</span>
            <b>{{ s.name }}</b>
            <i>{{ s.at }}</i>
            <code>{{ s.hash.slice(0, 8) }}</code>
          </div>
        </div>
        <p class="v-conclusion">{{ result.conclusion }}</p>
      </template>
    </section>

    <footer class="v-foot">
      <span>验真口径：服务端按签发时冻结的报告快照重算摘要，与二维码携带的摘要比对；同时校验签名链与报告状态。</span>
      <span>本页可公开访问，但不提供报告正文下载。</span>
    </footer>
  </div>
</template>

<style scoped>
.claim{display:grid;gap:12px;margin:18px 0;padding:20px;color:#173751;background:white;border:1px solid #d1deea;border-radius:12px}.claim h2{font-size:17px;margin:0;overflow-wrap:anywhere}.claim p{margin:0;line-height:1.6}.claim .signer{min-width:0;padding:10px;border:1px solid #bdd1e0;border-radius:6px}.claim button:disabled{opacity:.55}

.verify-page { min-height: 100vh; padding: 28px 16px 48px; background: #f2f6fa; color: #16324a; font-family: system-ui, -apple-system, 'PingFang SC', sans-serif; }
.v-head { max-width: 760px; margin: 0 auto 14px; }
.v-brand { display: flex; align-items: baseline; gap: 10px; }
.v-brand b { font-size: 18px; letter-spacing: .5px; }
.v-brand span { font-size: 13px; color: #5b7291; }
.v-sub { margin-top: 6px; font-size: 12px; color: #6b829c; line-height: 1.6; }
.v-search { max-width: 760px; margin: 0 auto; display: flex; gap: 10px; align-items: flex-end; padding: 14px; background: #fff; border: 1px solid #dbe6f0; border-radius: 10px; }
.v-search label { display: flex; flex-direction: column; gap: 5px; flex: 1; font-size: 12px; color: #5b7291; }
.v-search label.d-field { flex: 1.2; }
.v-search input { height: 36px; padding: 0 10px; border: 1px solid #cfdce8; border-radius: 6px; font-size: 14px; color: #16324a; background: #fbfdff; }
.v-search input:focus { outline: 2px solid #b9dcf5; border-color: #4b9fd8; }
.v-btn { height: 36px; padding: 0 22px; border: 0; border-radius: 6px; background: #1668a8; color: #fff; font-size: 14px; cursor: pointer; }
.v-btn.loading { opacity: .6; pointer-events: none; }
.v-err { max-width: 760px; margin: 12px auto 0; padding: 10px 12px; border-radius: 8px; background: #fdecee; color: #a02232; font-size: 13px; }
.v-card { max-width: 760px; margin: 14px auto 0; background: #fff; border: 1px solid #dbe6f0; border-radius: 12px; overflow: hidden; }
.v-banner { display: flex; align-items: center; gap: 12px; padding: 16px 18px; background: #eef4fa; }
.v-banner b { font-size: 16px; line-height: 1.45; }
.v-badge { flex: 0 0 auto; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: #6b829c; color: #fff; }
.v-card.ok .v-banner { background: #e9f7f0; }
.v-card.ok .v-badge { background: #1d8f5f; }
.v-card.bad .v-banner { background: #fdecee; }
.v-card.bad .v-badge { background: #b3261e; }
.v-card.miss .v-banner { background: #fdf3e6; }
.v-card.miss .v-badge { background: #a66300; }
.v-reasons { margin: 0; padding: 12px 18px 0 34px; color: #a02232; font-size: 13px; line-height: 1.7; }
.v-reason-single { margin: 12px 18px 18px; font-size: 13px; color: #a66300; }
.v-meta { margin: 0; padding: 16px 18px 6px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px 18px; }
.v-meta div { display: flex; flex-direction: column; gap: 2px; padding-bottom: 8px; border-bottom: 1px dashed #e3ebf3; }
.v-meta dt { font-size: 11px; color: #7c92a8; }
.v-meta dd { margin: 0; font-size: 13px; font-weight: 600; }
.v-digest { margin: 10px 18px 0; padding: 12px 14px; display: grid; grid-template-columns: 1.3fr 1fr 1fr 1.3fr; gap: 12px; background: #f6f9fc; border-radius: 8px; }
.v-digest div { display: flex; flex-direction: column; gap: 3px; }
.v-digest span { font-size: 11px; color: #7c92a8; }
.v-digest b { font-size: 13px; }
.v-signs { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; padding: 14px 18px 0; }
.v-sign { display: flex; flex-direction: column; gap: 2px; padding: 8px 10px; border: 1px solid #e3ebf3; border-radius: 8px; }
.v-sign span { font-size: 11px; color: #7c92a8; }
.v-sign b { font-size: 14px; }
.v-sign i { font-style: normal; font-size: 11px; color: #7c92a8; }
.v-sign code { font-size: 10px; color: #4b6f92; }
.v-conclusion { margin: 14px 18px 18px; padding: 10px 12px; background: #f6f9fc; border-left: 3px solid #4b9fd8; font-size: 13px; line-height: 1.7; }
.v-foot { max-width: 760px; margin: 16px auto 0; display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: #7c92a8; line-height: 1.6; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
@media (max-width: 640px) {
  .v-search { flex-direction: column; align-items: stretch; }
  .v-meta { grid-template-columns: 1fr; }
  .v-digest { grid-template-columns: 1fr; }
}
</style>
