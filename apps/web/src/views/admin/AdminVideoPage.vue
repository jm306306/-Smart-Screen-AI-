<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { adminApi } from './admin-api';
import VideoPlayer from '@/components/media/VideoPlayer.vue';

const rows = ref<any[]>([]);
const preview = ref<any | null>(null);
const error = ref('');
const toast = ref('');
const editor = ref(false);
const saving = ref(false);
const status = ref<{ protocol: string; state: string; error?: string; ms?: number }>({ protocol: '', state: 'idle' });
const STATUS_LABEL: Record<string, string> = { active: '未确认', acked: '已确认', dispatched: '已派工', closed: '已关闭', suppressed: '已屏蔽' };
const only = ref<'' | 'webrtc' | 'hls' | 'flv' | 'mp4'>('');
const form = reactive({ webrtc: '', hls: '', flv: '', mp4: '', preferred: '' });
const route = useRoute();
const router = useRouter();
const mode = computed(() => (route.path.endsWith('/events') ? 'events' : 'cameras'));
const events = ref<any[]>([]);

const PROTOCOLS = [
  { key: 'webrtc', label: 'WebRTC', hint: '低延时 200~500ms' },
  { key: 'hls', label: 'HLS', hint: '兼容最好 3~10s' },
  { key: 'flv', label: 'HTTP-FLV', hint: '低延时 1~3s' },
  { key: 'mp4', label: 'MP4', hint: '演示/录像文件' },
] as const;

watch(() => route.path, () => { load(); });
onMounted(async () => {
  await load();
  const focus = route.query.focus;
  if (focus) {
    const cam = rows.value.find((c) => c.id === focus);
    if (cam) {
      openPreview(cam);
      const proto = String(route.query.proto || '');
      if (['webrtc', 'hls', 'flv', 'mp4'].includes(proto)) pick(proto as any);
      if (route.query.edit === '1') editor.value = true;
    }
  }
});

async function load() {
  error.value = '';
  try {
    if (mode.value === 'events') {
      const res = await adminApi.alarms({ pageSize: 60 });
      const VIDEO_TYPES = ['SMOKE_FIRE', 'PERIMETER_INTRUSION', 'HELMET', 'FIRE', 'INTRUSION'];
      events.value = (res.items ?? []).filter((e: any) => VIDEO_TYPES.includes(e.typeCode) || /视频|周界|烟火|入侵/.test(e.typeName ?? ''));
    } else {
      rows.value = await adminApi.cameras();
    }
  } catch (e: any) { error.value = e.message; }
}

function openPreview(c: any) {
  preview.value = c;
  only.value = '';
  editor.value = false;
  status.value = { protocol: '', state: 'idle' };
  form.webrtc = c.streams?.webrtc ?? '';
  form.hls = c.streams?.hls ?? '';
  form.flv = c.streams?.flv ?? '';
  form.mp4 = c.streams?.mp4 ?? '';
  form.preferred = (c.preferred ?? []).join(',');
}

const configured = computed(() => PROTOCOLS.filter((p) => preview.value?.streams?.[p.key]));
const isDemo = computed(() => Object.values(preview.value?.streams ?? {}).some((u: any) => String(u).includes('/video-demo/')));
const canSwitch = computed(() => configured.value.map((p) => p.key));

async function saveStreams() {
  if (!preview.value) return;
  saving.value = true; error.value = '';
  try {
    const res = await adminApi.updateStreams(preview.value.id, {
      webrtc: form.webrtc.trim(), hls: form.hls.trim(), flv: form.flv.trim(), mp4: form.mp4.trim(),
      preferred: form.preferred.trim(),
    });
    Object.assign(preview.value, {
      streams: res.streams,
      preferred: res.preferred,
      protocols: PROTOCOLS.filter((p) => res.streams?.[p.key]).map((p) => p.label).join(' / ') || '未配置',
    });
    toast.value = `${preview.value.id} 流地址已保存`;
    editor.value = false;
    await load();
    setTimeout(() => { toast.value = ''; }, 2200);
  } catch (e: any) { error.value = e.message; }
  finally { saving.value = false; }
}

function pick(k: '' | 'webrtc' | 'hls' | 'flv' | 'mp4') {
  only.value = k;
  status.value = { protocol: k || '', state: 'loading' };
}
</script>

<template>
  <div class="page">
    <div class="banner">
      <b>视频域已就绪：WebRTC / HLS / FLV / MP4 同一套播放器，按优先级自动降级</b>
      <p>平台不落流、不转码，只保存目录与流地址。WebRTC 支持标准 WHEP 端点与 ZLMediaKit 的 webrtc://host/app/stream 两种信令；RTSP 需网关转码后接入。</p>
    </div>
    <div v-if="error" class="err">{{ error }}</div>
    <div v-if="toast" class="toast">{{ toast }}</div>

    <div v-if="mode === 'events'" class="card">
      <div class="card-h"><b>视频 AI 事件</b><span>来自视频域与周界报警 · 共 {{ events.length }} 条</span></div>
      <table class="tbl">
        <thead><tr><th>时间</th><th>等级</th><th>事件类型</th><th>区域</th><th>点位/设备</th><th>描述</th><th>状态</th><th style="width:110px">操作</th></tr></thead>
        <tbody>
          <tr v-for="e in events" :key="e.id">
            <td class="mono">{{ String(e.occurTime || '').replace('T', ' ') }}</td>
            <td><span class="badge" :class="e.level === 'L1' ? 'st-err' : e.level === 'L2' ? 'st-wait' : 'st-offline'">{{ e.level }}</span></td>
            <td>{{ e.typeName }}</td><td>{{ e.siteName }}</td><td>{{ e.assetName }} · {{ e.pointName }}</td>
            <td class="ell">{{ e.title }}</td><td>{{ STATUS_LABEL[e.status] ?? e.status }}</td>
            <td><button class="btn mini" @click="router.push({ path: '/admin/alarm/list', query: { focus: e.id } })">查看报警</button></td>
          </tr>
          <tr v-if="!events.length"><td colspan="8" class="empty">暂无视频 AI 事件</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="mode === 'cameras'" class="card">
      <div class="card-h"><b>视频点位</b><span>{{ rows.length }} 路 · 在线 {{ rows.filter((r) => r.status === 'online').length }}</span></div>
      <table class="tbl">
        <thead><tr><th>点位编号</th><th>点位名称</th><th>区域</th><th>在线</th><th>可用协议</th><th>码流</th><th>延时</th><th>录像</th><th>AI 能力</th><th style="width:104px">操作</th></tr></thead>
        <tbody>
          <tr v-for="c in rows" :key="c.id">
            <td class="mono">{{ c.id }}</td><td>{{ c.name }}</td><td>{{ c.siteName }}</td>
            <td><span class="badge" :class="c.status === 'online' ? 'st-ok' : 'st-offline'">{{ c.status === 'online' ? '在线' : '离线' }}</span></td>
            <td><span v-for="p in (c.protocols || '').split(' / ')" :key="p" class="pchip" :class="{ dim: p === '未配置' }">{{ p }}</span></td>
            <td>{{ c.stream }}</td><td>{{ c.latency ?? '—' }}</td><td>{{ c.record }}</td><td class="ell">{{ c.aiCap }}</td>
            <td><button class="btn mini" @click="openPreview(c)">实时预览</button></td>
          </tr>
          <tr v-if="!rows.length"><td colspan="10" class="empty">暂无视频点位</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="preview" class="mask" @click.self="preview = null">
      <div class="dlg">
        <div class="dlg-h">
          <b>{{ preview.name }} · {{ preview.id }}</b>
          <button class="btn mini" @click="preview = null">关闭</button>
        </div>

        <div class="proto-bar">
          <button class="pbtn" :class="{ on: only === '' }" @click="pick('')">自动降级</button>
          <button v-for="p in configured" :key="p.key" class="pbtn" :class="{ on: only === p.key }" @click="pick(p.key)">
            {{ p.label }}<small>{{ p.hint }}</small>
          </button>
          <span v-if="isDemo" class="demo-tag">演示片源，非现场实时流</span>
          <button class="btn mini ghost" @click="editor = !editor">{{ editor ? '收起配置' : '流地址配置' }}</button>
        </div>

        <div class="player">
          <VideoPlayer
            :streams="preview.streams ?? {}"
            :preferred="preview.preferred ?? []"
            :only="only"
            @status="(s) => (status = s)"
          />
        </div>

        <div class="stat-line">
          <span class="badge" :class="status.state === 'playing' ? 'st-ok' : status.state === 'error' ? 'st-err' : 'st-wait'">
            {{ status.state === 'playing' ? '播放中' : status.state === 'error' ? '失败' : status.state === 'loading' ? '连接中' : '待播放' }}
          </span>
          <span v-if="status.protocol">协议 {{ status.protocol.toUpperCase() }}</span>
          <span v-if="status.ms && status.state === 'playing'">首帧 {{ status.ms }}ms</span>
          <span v-else-if="status.ms">失败耗时 {{ status.ms }}ms</span>
          <span v-if="status.error" class="stat-err">{{ status.error }}</span>
          <span v-else-if="status.state === 'playing'" class="stat-ok">当前协议可用</span>
        </div>

        <div v-if="editor" class="editor">
          <label v-for="p in PROTOCOLS" :key="p.key">
            <span>{{ p.label }}<em>{{ p.hint }}</em></span>
            <input v-model="form[p.key]" :placeholder="p.key === 'webrtc' ? 'https://host/whep 或 webrtc://host/app/stream' : p.key === 'hls' ? 'https://host/live/cam.m3u8' : p.key === 'flv' ? 'https://host/live/cam.flv' : 'https://host/demo.mp4'" />
          </label>
          <label>
            <span>优先级<em>逗号分隔，自动降级顺序</em></span>
            <input v-model="form.preferred" placeholder="webrtc,hls,flv,mp4" />
          </label>
          <div class="editor-foot">
            <p>地址只存平台，不落视频流、不做转码；变更写入操作日志。</p>
            <button class="btn primary" :disabled="saving" @click="saveStreams">{{ saving ? '保存中…' : '保存并重试' }}</button>
          </div>
        </div>

        <div class="meta">
          <div><span>区域</span><b>{{ preview.siteName }}</b></div>
          <div><span>厂商</span><b>{{ preview.vendor }}</b></div>
          <div><span>码流</span><b>{{ preview.stream }}</b></div>
          <div><span>录像</span><b>{{ preview.record }}</b></div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; }
.banner { padding: 12px 14px; border: 1px solid rgba(46, 229, 160, 0.32); background: rgba(46, 229, 160, 0.05); }
.banner b { font-size: 13px; color: #9ff0cd; }
.banner p { margin: 6px 0 0; font-size: 11.5px; color: #8fb0a6; line-height: 1.7; }
.err { padding: 8px 12px; border: 1px solid rgba(255, 90, 110, 0.5); color: #ff8f9c; font-size: 12px; }
.toast { position: fixed; right: 22px; top: 72px; z-index: 120; padding: 8px 14px; font-size: 12px; color: #2ee5a0; border: 1px solid rgba(46, 229, 160, 0.5); background: rgba(8, 30, 24, 0.92); }
.card { border: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.6); }
.card-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.2); font-size: 13px; }
.card-h span { font-size: 11px; color: #7d9dc4; }
.tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.tbl th { padding: 9px 12px; text-align: left; font-weight: 500; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border-bottom: 1px solid rgba(80, 130, 200, 0.22); }
.tbl td { padding: 8px 12px; border-bottom: 1px solid rgba(80, 130, 200, 0.12); color: #cfe3fa; }
.mono { font-family: ui-monospace, Menlo, monospace; color: #9fd8ff; }
.ell { max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge { display: inline-block; padding: 1px 7px; border-radius: 2px; font-size: 10.5px; border: 1px solid transparent; }
.st-ok { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.4); background: rgba(46, 229, 160, 0.08); }
.st-offline { color: #8fa6be; border-color: rgba(143, 166, 190, 0.4); background: rgba(143, 166, 190, 0.08); }
.st-err { color: #ff8f9c; border-color: rgba(255, 90, 110, 0.45); background: rgba(255, 90, 110, 0.08); }
.st-wait { color: #ffb020; border-color: rgba(255, 176, 32, 0.4); background: rgba(255, 176, 32, 0.08); }
.pchip { display: inline-block; margin-right: 4px; padding: 0 5px; font-size: 10px; color: #9fd8ff; border: 1px solid rgba(57, 214, 246, 0.3); }
.pchip.dim { color: #6f8fb6; border-color: rgba(111, 143, 182, 0.3); }
.btn { height: 26px; padding: 0 10px; color: #cfe3fa; background: rgba(28, 60, 96, 0.6); border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 2px; font-size: 11px; cursor: pointer; }
.btn.mini { height: 24px; font-size: 10.5px; }
.btn.ghost { background: transparent; }
.btn.primary { height: 28px; color: #04121c; background: #39d6f6; border-color: #39d6f6; }
.btn.primary:disabled { opacity: 0.6; cursor: default; }
.empty { padding: 24px; text-align: center; color: #6f8fb6; }
.mask { position: fixed; inset: 0; background: rgba(2, 8, 16, 0.68); display: flex; align-items: center; justify-content: center; z-index: 90; }
.dlg { width: 1040px; max-height: 94vh; overflow: auto; background: #0c1e34; border: 1px solid rgba(57, 214, 246, 0.4); }
.dlg-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.25); font-size: 13px; }
.proto-bar { display: flex; align-items: center; gap: 6px; padding: 8px 12px; border-bottom: 1px solid rgba(80, 130, 200, 0.18); }
.pbtn { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; padding: 3px 9px; color: #a9c6e8; background: rgba(20, 44, 72, 0.6); border: 1px solid rgba(80, 130, 200, 0.35); border-radius: 2px; font-size: 11px; cursor: pointer; }
.pbtn small { font-size: 9px; color: #6f8fb6; }
.pbtn.on { color: #eaf7ff; border-color: #39d6f6; background: rgba(57, 214, 246, 0.12); }
.demo-tag { margin-left: auto; font-size: 10px; color: #ffb020; border: 1px solid rgba(255, 176, 32, 0.35); padding: 1px 6px; }
.player { aspect-ratio: 16/9; background: #040b14; border-bottom: 1px solid rgba(80, 130, 200, 0.2); }
.stat-line { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 8px 14px; font-size: 10.5px; color: #8fb0d8; border-bottom: 1px solid rgba(80, 130, 200, 0.16); }
.stat-err { color: #ff8f9c; }
.stat-ok { color: #2ee5a0; }
.editor { padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.2); background: rgba(10, 26, 44, 0.7); }
.editor label { display: flex; align-items: center; gap: 10px; margin-bottom: 7px; }
.editor label > span { width: 108px; flex: 0 0 108px; font-size: 11px; color: #a9c6e8; }
.editor em { display: block; font-style: normal; font-size: 9px; color: #6f8fb6; margin-top: 2px; }
.editor input { flex: 1; height: 26px; padding: 0 8px; font-size: 11px; color: #cfe3fa; background: rgba(6, 18, 32, 0.9); border: 1px solid rgba(80, 130, 200, 0.4); border-radius: 2px; outline: none; }
.editor input:focus { border-color: #39d6f6; }
.editor-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 4px; }
.editor-foot p { margin: 0; font-size: 10px; color: #6f8fb6; }
.meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; padding: 12px 14px; }
.meta span { display: block; font-size: 10px; color: #7d9dc4; margin-bottom: 3px; }
.meta b { font-size: 12px; color: #cfe3fa; font-weight: 500; }
</style>
