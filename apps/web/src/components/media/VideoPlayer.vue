<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

type Protocol = 'webrtc' | 'hls' | 'flv' | 'mp4';
const LABEL: Record<Protocol, string> = { webrtc: 'WebRTC', hls: 'HLS', flv: 'HTTP-FLV', mp4: 'MP4' };

const props = defineProps<{
  streams: Record<string, string>;
  preferred?: string[];
  only?: Protocol | '';
  muted?: boolean;
}>();
const emit = defineEmits<{
  (e: 'status', v: { protocol: Protocol | ''; state: string; error?: string; ms?: number }): void;
}>();

const video = ref<HTMLVideoElement | null>(null);
const protocol = ref<Protocol | ''>('');
const state = ref<'idle' | 'loading' | 'playing' | 'error'>('idle');
const error = ref('');
const elapsed = ref(0);
const tries = ref<string[]>([]);

let hls: any = null;
let flv: any = null;
let pc: RTCPeerConnection | null = null;
let timer: number | null = null;
let watchdog: number | null = null;
let startedAt = 0;
let seq = 0;

const order = computed<Protocol[]>(() => {
  const configured = new Set(Object.keys(props.streams).filter((k) => props.streams[k]));
  const list = (props.preferred ?? []).filter((p) => configured.has(p)) as Protocol[];
  for (const p of ['webrtc', 'hls', 'flv', 'mp4'] as Protocol[]) if (configured.has(p) && !list.includes(p)) list.push(p);
  return props.only ? list.filter((p) => p === props.only) : list;
});

function setState(s: typeof state.value, msg = '') {
  state.value = s;
  error.value = msg;
  emit('status', { protocol: protocol.value, state: s, error: msg || undefined, ms: startedAt ? Date.now() - startedAt : undefined });
}

function clearTimers() {
  if (timer) { window.clearTimeout(timer); timer = null; }
  if (watchdog) { window.clearTimeout(watchdog); watchdog = null; }
}

function cleanup() {
  clearTimers();
  if (hls) { try { hls.destroy(); } catch { /* noop */ } hls = null; }
  if (flv) { try { flv.pause(); flv.unload(); flv.detachMediaElement(); flv.destroy(); } catch { /* noop */ } flv = null; }
  if (pc) {
    try { pc.getSenders().forEach((s) => s.track?.stop()); pc.close(); } catch { /* noop */ }
    pc = null;
  }
  const v = video.value;
  if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch { /* noop */ } }
}

function watchdogFail(msg: string) {
  clearTimers();
  setState('error', msg);
  tries.value.push(msg + (protocol.value ? ` [${LABEL[protocol.value]}]` : ''));
  const i = order.value.indexOf(protocol.value as Protocol);
  if (props.only) return;
  const next = order.value[i + 1];
  if (next) {
    protocol.value = next;
    start(next);
  } else {
    setState('error', tries.value.join('；'));
  }
}

async function start(p: Protocol) {
  cleanup();
  seq += 1;
  const my = seq;
  protocol.value = p;
  setState('loading');
  startedAt = Date.now();
  const url = props.streams[p];
  if (!url) return watchdogFail('未配置地址');

  // 统一看门狗：8 秒内没有进入 playing 就降级（WebRTC 握手多给 2 秒）
  watchdog = window.setTimeout(() => {
    if (my === seq && state.value !== 'playing') watchdogFail('连接超时');
  }, p === 'webrtc' ? 10_000 : 8_000);

  try {
    if (p === 'mp4') await startMp4(url);
    else if (p === 'hls') await startHls(url);
    else if (p === 'flv') await startFlv(url);
    else await startWebrtc(url);
  } catch (e: any) {
    if (my !== seq) return;
    watchdogFail(e?.message ?? '播放失败');
  }
}

async function startMp4(url: string) {
  const v = video.value!;
  v.src = url;
  v.loop = true;
  await v.play().catch(() => { /* 等 canplay 再试 */ });
}

async function startHls(url: string) {
  const v = video.value!;
  v.loop = false;
  if (v.canPlayType('application/vnd.apple.mpegurl')) {
    v.src = url;
    await v.play().catch(() => { /* noop */ });
    return;
  }
  const mod: any = await import('hls.js');
  const Hls = mod.default ?? mod.Hls;
  if (!Hls?.isSupported?.()) throw new Error('浏览器不支持 HLS');
  await new Promise<void>((resolve, reject) => {
    hls = new Hls({ lowLatencyMode: true, maxLiveSyncPlaybackRate: 1.5 });
    hls.on(Hls.Events.ERROR, (_evt: any, data: any) => {
      if (data?.fatal) reject(new Error(`HLS ${data.type}/${data.details}`));
    });
    hls.on(Hls.Events.MANIFEST_PARSED, () => resolve());
    hls.loadSource(url);
    hls.attachMedia(v);
  });
  await v.play().catch(() => { /* noop */ });
}

async function startFlv(url: string) {
  const mod: any = await import('mpegts.js');
  const mpegts = mod.default ?? mod;
  if (!mpegts?.isSupported?.()) throw new Error('浏览器不支持 FLV');
  const v = video.value!;
  const abs = /^https?:|^wss?:/i.test(url) ? url : new URL(url, location.href).href;
  flv = mpegts.createPlayer(
    { type: 'flv', url: abs, isLive: !url.includes('/video-demo/'), hasAudio: true, hasVideo: true },
    { enableWorker: true, enableStashBuffer: false, lazyLoad: false, autoCleanupSourceBuffer: true },
  );
  v.loop = false;
  flv.attachMediaElement(v);
  flv.load();
  await flv.play().catch(() => { /* noop */ });
}

/** WebRTC：标准 WHEP（POST SDP）或 ZLMediaKit（webrtc://host/app/stream） */
async function startWebrtc(url: string) {
  if (typeof RTCPeerConnection === 'undefined') throw new Error('当前环境不支持 WebRTC');
  let endpoint = url;
  let init: RequestInit = { method: 'POST', headers: { 'Content-Type': 'application/sdp' } };
  if (url.startsWith('webrtc://')) {
    const m = url.match(/^webrtc:\/\/([^/]+)\/([^/]+)\/(.+)$/);
    if (!m) throw new Error('webrtc:// 地址应形如 webrtc://host/app/stream');
    const base = `${location.protocol === 'https:' ? 'https' : 'http'}://${m[1]}`;
    endpoint = `${base}/index/api/webrtc?app=${encodeURIComponent(m[2])}&stream=${encodeURIComponent(m[3])}&type=play`;
  }
  pc = new RTCPeerConnection({ iceServers: [] });
  const v = video.value!;
  v.loop = false;
  pc.addTransceiver('video', { direction: 'recvonly' });
  pc.addTransceiver('audio', { direction: 'recvonly' });
  pc.ontrack = (ev) => { v.srcObject = ev.streams[0]; v.play().catch(() => { /* noop */ }); };
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitIce(pc);
  const res = await fetch(endpoint, { ...init, body: (pc.localDescription as RTCSessionDescription).sdp });
  if (!res.ok) throw new Error(`WebRTC 信令 ${res.status}`);
  const answer = await res.text();
  await pc.setRemoteDescription({ type: 'answer', sdp: answer });
}

function waitIce(pc: RTCPeerConnection) {
  return new Promise<void>((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve();
    const done = () => { pc.removeEventListener('icegatheringstatechange', on); resolve(); };
    const on = () => { if (pc.iceGatheringState === 'complete') done(); };
    pc.addEventListener('icegatheringstatechange', on);
    window.setTimeout(done, 1500);
  });
}

function onVideoError() {
  if (state.value === 'loading' && !flv && !pc && protocol.value !== 'hls') watchdogFail('视频解码或网络错误');
}

onMounted(() => { if (order.value[0]) start(order.value[0]); });
watch(() => props.only, () => { tries.value = []; if (order.value[0]) start(order.value[0]); });
watch(() => props.streams, () => { tries.value = []; if (order.value[0]) start(order.value[0]); }, { deep: true });

function onPlaying() {
  clearTimers();
  startedAt = startedAt || Date.now();
  tries.value = [];
  setState('playing');
  const tick = () => {
    if (state.value === 'playing' && startedAt) elapsed.value = Math.round((Date.now() - startedAt) / 1000);
  };
  timer = window.setInterval(tick, 1000);
}
</script>

<template>
  <div class="vp">
    <video ref="video" class="vp-video" :muted="muted !== false" playsinline controls @playing="onPlaying" @error="onVideoError" />
    <div v-if="state !== 'playing'" class="vp-mask">
      <div v-if="state === 'loading'" class="spin" />
      <div v-else-if="state === 'error'" class="vp-err">
        <b>播放失败</b>
        <p>{{ error || '无可用流' }}</p>
      </div>
      <div v-else class="vp-idle">待播放</div>
      <span v-if="protocol" class="vp-badge">{{ LABEL[protocol] }}</span>
    </div>
    <span v-if="state === 'playing'" class="vp-badge on">{{ LABEL[protocol as Protocol] }} · {{ elapsed }}s</span>
  </div>
</template>

<style scoped>
.vp { position: relative; width: 100%; height: 100%; background: #040b14; overflow: hidden; }
.vp-video { width: 100%; height: 100%; object-fit: contain; background: #040b14; }
.vp-mask { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: radial-gradient(ellipse at 50% 40%, rgba(12, 32, 54, 0.6), rgba(4, 11, 20, 0.92)); }
.spin { width: 26px; height: 26px; border: 2px solid rgba(57, 214, 246, 0.25); border-top-color: #39d6f6; border-radius: 50%; animation: sp 0.9s linear infinite; }
@keyframes sp { to { transform: rotate(360deg); } }
.vp-err { text-align: center; max-width: 78%; }
.vp-err b { font-size: 12px; color: #ff8f9c; letter-spacing: 1px; }
.vp-err p { margin: 6px 0 0; font-size: 11px; color: #8fb0d8; line-height: 1.7; }
.vp-idle { font-size: 11px; color: #7d9dc4; }
.vp-badge { position: absolute; left: 8px; top: 8px; padding: 1px 6px; font-size: 10px; color: #9fd8ff; border: 1px solid rgba(57, 214, 246, 0.45); background: rgba(6, 20, 34, 0.8); }
.vp-badge.on { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.5); }
</style>
