<script setup lang="ts">
/**
 * 客户在线签署委托合同（免登录，凭链接里的令牌）
 *
 * 这是"客户侧"页面，不是后台：手机打开、单手操作、不要求注册。
 * 因此只做四件事——看清楚要签什么、写名字、签个名、勾同意。
 * 客户签完只进入"待受理方签署"，合同还没生效；生效由实验室那边完成。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { limsPublicSignApi, type PublicSignView } from './lims-api';

const token = computed(() => {
  const h = window.location.hash.replace(/^#/, '');
  const m = h.match(/^\/lims\/sign\/(.+)$/);
  return m ? decodeURIComponent(m[1]) : '';
});

const view = ref<PublicSignView | null>(null);
const loading = ref(true);
const error = ref('');
const submitting = ref(false);
const done = ref<{ signedAt: string; hash: string } | null>(null);

const name = ref('');
const title = ref('');
const phone = ref('');
const consent = ref(false);
const formError = ref('');

const canvasRef = ref<HTMLCanvasElement | null>(null);
let ctx: CanvasRenderingContext2D | null = null;
let drawing = false;
let hasInk = false;

function setupCanvas() {
  const c = canvasRef.value;
  if (!c) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = c.getBoundingClientRect();
  c.width = Math.max(1, Math.floor(rect.width * dpr));
  c.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx = c.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';
  // 重新进页面/旋转屏幕都把底清掉：半截签名比没签更糟
  ctx.clearRect(0, 0, rect.width, rect.height);
  hasInk = false;
}

function pos(e: PointerEvent) {
  const c = canvasRef.value!;
  const r = c.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function ensureCanvas() {
  // 首次布局可能还没拿到宽度（0 宽会让 canvas 变成 1px，怎么写都看不见），
  // 所以落笔前再兜一次：没初始化或尺寸异常就重建。
  const c = canvasRef.value;
  if (!ctx || !c || c.width < 10) setupCanvas();
}

function down(e: PointerEvent) {
  ensureCanvas();
  if (!ctx) return;
  drawing = true;
  hasInk = true;
  canvasRef.value?.setPointerCapture(e.pointerId);
  const p = pos(e);
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
}

function move(e: PointerEvent) {
  if (!drawing || !ctx) return;
  const p = pos(e);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
}

function up() { drawing = false; }

function clearPad() {
  const c = canvasRef.value;
  if (!c || !ctx) return;
  const r = c.getBoundingClientRect();
  ctx.clearRect(0, 0, r.width, r.height);
  hasInk = false;
}

async function load() {
  loading.value = true; error.value = '';
  try {
    view.value = await limsPublicSignApi.view(token.value);
    if (view.value.canSign) {
      await nextTick();
      setupCanvas();
      // 字体/布局落定后尺寸还会变一次，再等一帧校正
      requestAnimationFrame(() => setupCanvas());
    }
  } catch (e: any) {
    error.value = e?.message ?? '无法加载签署内容';
  } finally {
    loading.value = false;
  }
}

async function submit() {
  formError.value = '';
  if (!view.value?.canSign) return;
  const n = name.value.trim();
  if (n.length < 2) { formError.value = '请填写签署人真实姓名（2–20 个字）'; return; }
  if (phone.value && !/^1\d{10}$/.test(phone.value.trim())) { formError.value = '手机号格式不正确'; return; }
  if (!hasInk || !canvasRef.value) { formError.value = '请先在签名区手写签名'; return; }
  if (!consent.value) { formError.value = '请先勾选同意委托条款'; return; }
  const image = canvasRef.value.toDataURL('image/png');
  if (image.length < 2000) { formError.value = '签名太短，请重新签一次'; return; }
  submitting.value = true;
  try {
    const r = await limsPublicSignApi.submit(token.value, {
      name: n, title: title.value.trim(), phone: phone.value.trim(), signatureImage: image, consent: true,
    });
    done.value = { signedAt: r.signedAt, hash: r.payloadHash };
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e: any) {
    formError.value = e?.message ?? '提交失败，请重试或联系业务员';
  } finally {
    submitting.value = false;
  }
}

function fmt(v?: string | null) {
  if (!v) return '—';
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  return v;
}
const money = computed(() => Number(view.value?.amount || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2 }));

onMounted(load);
onBeforeUnmount(() => { ctx = null; });
</script>

<template>
  <div class="sign-page">
    <div class="sign-card">
      <header class="brand">
        <div class="logo">LIMS</div>
        <div>
          <b>检测委托合同 · 在线签署</b>
          <p>请在手机上核对合同要素后签署；签署完成后需实验室受理方签署，合同才正式生效。</p>
        </div>
      </header>

      <div v-if="loading" class="state">加载中…</div>
      <div v-else-if="error" class="state bad">
        <b>{{ error }}</b>
        <p>链接可能已过期或被业务员作废。请联系对接业务员重新发起签署。</p>
      </div>

      <template v-else-if="view">
        <div v-if="done" class="state ok">
          <div class="ok-icon">✓</div>
          <b>你已签署完成</b>
          <p>签署时间 {{ fmt(done.signedAt) }}。合同进入「待受理方签署」，实验室签署后会以正式文本给你留档。</p>
          <p class="mono">合同快照 {{ done.hash.slice(0, 16) }}…</p>
        </div>

        <template v-else>
          <div v-if="view.signStatus === 'signed'" class="state ok">
            <div class="ok-icon">✓</div>
            <b>本合同已完成双方签署</b>
            <p>客户签署人：{{ view.signedBy || '—' }}，签署时间 {{ fmt(view.signedAt) }}。无需再次操作。</p>
          </div>
          <div v-else-if="view.signStatus === 'pending_lab'" class="state wait">
            <b>你已签署，等待实验室受理方签署</b>
            <p>客户签署人：{{ view.signedBy || '—' }}，签署时间 {{ fmt(view.signedAt) }}。</p>
          </div>
          <div v-else-if="view.signStatus === 'voided'" class="state bad">
            <b>本次签署已作废</b>
            <p>{{ view.voidReason || '未记录原因' }}</p>
            <p>如需重新签署，请联系业务员发起新链接。</p>
          </div>
          <div v-else-if="view.expired" class="state bad">
            <b>签署链接已过期</b>
            <p>原有效期至 {{ fmt(view.expiresAt) }}。请联系业务员重新发起签署。</p>
          </div>

          <!-- 合同要素：客户要先看清楚签的是什么 -->
          <section class="block">
            <div class="block-head">
              <h3>合同要素</h3>
              <span v-if="view.canSign" class="tag">待签署</span>
            </div>
            <div class="kv">
              <div><span>合同号</span><b class="mono">{{ view.contractNo || '待生成' }}</b></div>
              <div><span>委托单号</span><b class="mono">{{ view.no }}</b></div>
              <div class="wide"><span>委托单位</span><b>{{ view.client }}</b></div>
              <div><span>合同金额</span><b class="amount">￥{{ money }}</b></div>
              <div><span>业务类型</span><b>{{ view.bizType === 'sampling' ? '现场采样' : view.bizType === 'compare' ? '比对检测' : '送样检测' }}</b></div>
              <div v-if="view.dueAt"><span>约定交期</span><b>{{ view.dueAt }}</b></div>
              <div v-if="view.contact"><span>联系人</span><b>{{ view.contact }}</b></div>
              <div v-if="view.phone"><span>联系电话</span><b class="mono">{{ view.phone }}</b></div>
              <div v-if="view.address" class="wide"><span>地址</span><b>{{ view.address }}</b></div>
            </div>
          </section>

          <section class="block">
            <div class="block-head"><h3>检测样品与项目</h3><span class="muted">共 {{ view.samples.length }} 件样品 / {{ view.items.length }} 个检测项目</span></div>
            <div class="samples">
              <span v-for="s in view.samples" :key="s.code" class="sample">{{ s.code }}<i v-if="s.name"> · {{ s.name }}</i></span>
            </div>
            <div class="items">
              <span v-for="i in view.items" :key="i.id">{{ i.name }}<i v-if="i.unit">（{{ i.unit }}）</i></span>
            </div>
          </section>

          <section class="block">
            <div class="block-head"><h3>约定条款</h3></div>
            <p class="agreement">{{ view.agreement || '按双方确认的检测方案与标准方法执行；电子签名与手写签名、盖章具有同等效力。' }}</p>
          </section>

          <template v-if="view.canSign">
            <section class="block sign-area">
              <div class="block-head"><h3>签署人信息</h3><span class="muted">带 * 为必填</span></div>
              <div class="form">
                <label>姓名 *<input v-model="name" maxlength="20" placeholder="请输入本人真实姓名" /></label>
                <label>职务<input v-model="title" maxlength="20" placeholder="如：采购经理（选填）" /></label>
                <label>手机号<input v-model="phone" maxlength="11" inputmode="numeric" placeholder="用于接收签署回执（选填）" /></label>
              </div>
            </section>

            <section class="block">
              <div class="block-head"><h3>手写签名 *</h3><button class="link" @click="clearPad">清空重签</button></div>
              <canvas
                ref="canvasRef"
                class="pad"
                @pointerdown.prevent="down"
                @pointermove.prevent="move"
                @pointerup="up"
                @pointerleave="up"
                @pointercancel="up"
              />
              <p class="pad-tip">在框内用手指书写签名，签完确认无误再提交。</p>
            </section>

            <label class="consent">
              <input v-model="consent" type="checkbox" />
              <span>我已阅读并同意上述合同要素、检测项目与约定条款；我确认以上签名由本人书写，并同意以电子形式签署本合同。</span>
            </label>

            <div v-if="formError" class="form-error">{{ formError }}</div>

            <button class="submit" :disabled="submitting" @click="submit">
              {{ submitting ? '提交中…' : '确认签署' }}
            </button>
            <p class="legal">签署会记录签署时间、IP 与设备信息，并与合同内容摘要绑定，作为双方履约凭证。</p>
          </template>
        </template>
      </template>
    </div>
  </div>
</template>

<style scoped>
.sign-page { min-height: 100vh; background: #f1f5f9; padding: 18px 12px 40px; box-sizing: border-box; color: #0f172a; font-size: 14px; }
.sign-card { max-width: 640px; margin: 0 auto; background: #fff; border-radius: 14px; padding: 18px 18px 22px; box-shadow: 0 8px 30px rgba(15, 23, 42, .08); }
.brand { display: flex; gap: 12px; align-items: flex-start; padding-bottom: 14px; border-bottom: 1px solid #eef2f7; }
.logo { width: 42px; height: 42px; border-radius: 10px; background: #0f172a; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 12px; letter-spacing: .5px; flex: none; }
.brand b { font-size: 16px; }
.brand p { margin: 4px 0 0; font-size: 12px; color: #64748b; line-height: 1.6; }
.state { padding: 26px 8px; text-align: center; }
.state b { display: block; font-size: 15px; margin-bottom: 6px; }
.state p { margin: 4px 0; font-size: 12.5px; color: #64748b; line-height: 1.7; }
.state.bad b { color: #b91c1c; }
.state.ok { color: #166534; }
.state.ok p { color: #4b7a5c; }
.state.wait { background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; padding: 18px 12px; margin-bottom: 12px; }
.state.wait b { color: #92400e; }
.ok-icon { width: 42px; height: 42px; border-radius: 50%; background: #dcfce7; color: #166534; display: flex; align-items: center; justify-content: center; font-size: 22px; margin: 0 auto 8px; }
.block { margin-top: 16px; }
.block-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.block-head h3 { margin: 0; font-size: 13.5px; }
.block-head .tag { font-size: 11px; padding: 1px 8px; border-radius: 9px; background: #fef3c7; color: #92400e; }
.block-head .muted, .muted { font-size: 11.5px; color: #94a3b8; }
.kv { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 14px; }
.kv > div { display: flex; gap: 8px; font-size: 12.5px; line-height: 1.5; }
.kv span { width: 62px; flex: none; color: #94a3b8; }
.kv b { font-weight: 500; }
.kv .wide { grid-column: 1 / -1; }
.kv .amount { color: #b91c1c; font-weight: 700; }
.samples { display: flex; flex-wrap: wrap; gap: 6px; }
.sample { font-size: 11.5px; background: #f1f5f9; border-radius: 6px; padding: 3px 7px; color: #334155; }
.sample i, .items i { font-style: normal; color: #94a3b8; }
.items { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: #475569; }
.agreement { margin: 0; font-size: 12.5px; line-height: 1.8; color: #334155; background: #f8fafc; border-radius: 8px; padding: 10px 12px; }
.form { display: grid; gap: 10px; }
.form label { display: block; font-size: 12px; color: #475569; }
.form input { display: block; width: 100%; box-sizing: border-box; margin-top: 5px; padding: 9px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; background: #fff; color: #0f172a; }
.pad { display: block; width: 100%; height: 170px; background: repeating-linear-gradient(0deg, #fff, #fff 32px, #f1f5f9 32px, #f1f5f9 33px); border: 1px dashed #94a3b8; border-radius: 10px; touch-action: none; cursor: crosshair; }
.pad-tip { margin: 6px 0 0; font-size: 11.5px; color: #94a3b8; }
.link { border: 0; background: transparent; color: #2563eb; font-size: 12px; cursor: pointer; padding: 0; }
.consent { display: flex; gap: 8px; align-items: flex-start; margin: 14px 0 8px; font-size: 12.5px; line-height: 1.7; color: #334155; }
.consent input { margin-top: 2px; width: 16px; height: 16px; flex: none; }
.form-error { color: #b91c1c; font-size: 12.5px; background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 8px 10px; margin-bottom: 8px; }
.submit { width: 100%; border: 0; border-radius: 10px; padding: 13px; font-size: 15px; font-weight: 600; color: #fff; background: #0f172a; cursor: pointer; }
.submit:disabled { opacity: .6; cursor: default; }
.legal { margin: 10px 0 0; font-size: 11px; color: #94a3b8; line-height: 1.6; text-align: center; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
</style>
