<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { adminApi } from './admin-api';

const rows = ref<any[]>([]);
const preview = ref<any | null>(null);
const error = ref('');

onMounted(async () => {
  try { rows.value = await adminApi.cameras(); } catch (e: any) { error.value = e.message; }
});
</script>

<template>
  <div class="page">
    <div class="banner">
      <b>视频域：目录与联动已就绪，视频流由厂商平台提供</b>
      <p>平台不落视频流、不做转码。接入需厂商提供 GB/T 28181 设备目录或 SDK 流地址；点位、AI 事件、报警联动已纳入统一域模型。</p>
    </div>
    <div v-if="error" class="err">{{ error }}</div>
    <div class="card">
      <div class="card-h"><b>视频点位</b><span>{{ rows.length }} 路</span></div>
      <table class="tbl">
        <thead><tr><th>点位编号</th><th>点位名称</th><th>区域</th><th>在线</th><th>码流</th><th>延时</th><th>录像</th><th>AI 能力</th><th style="width:130px">操作</th></tr></thead>
        <tbody>
          <tr v-for="c in rows" :key="c.id">
            <td class="mono">{{ c.id }}</td><td>{{ c.name }}</td><td>{{ c.siteName }}</td>
            <td><span class="badge" :class="c.status === 'online' ? 'st-ok' : 'st-offline'">{{ c.status === 'online' ? '在线' : '离线' }}</span></td>
            <td>{{ c.stream }}</td><td>{{ c.latency ?? '—' }}</td><td>{{ c.record }}</td><td class="ell">{{ c.aiCap }}</td>
            <td><button class="btn mini" @click="preview = c">实时预览</button></td>
          </tr>
          <tr v-if="!rows.length"><td colspan="9" class="empty">暂无视频点位</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="preview" class="mask" @click.self="preview = null">
      <div class="dlg">
        <div class="dlg-h"><b>{{ preview.name }} · {{ preview.id }}</b><button class="btn mini" @click="preview = null">关闭</button></div>
        <div class="player">
          <div class="placeholder">
            <span>视频流未接入</span>
            <p>现场需厂商提供 GB/T 28181 目录或 HLS/WebRTC 地址；平台侧只做点位编目、AI 事件接收与报警联动。</p>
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
.banner { padding: 12px 14px; border: 1px solid rgba(255, 176, 32, 0.35); background: rgba(255, 176, 32, 0.06); }
.banner b { font-size: 13px; color: #ffd489; }
.banner p { margin: 6px 0 0; font-size: 11.5px; color: #b9a37c; line-height: 1.7; }
.err { padding: 8px 12px; border: 1px solid rgba(255, 90, 110, 0.5); color: #ff8f9c; font-size: 12px; }
.card { border: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.6); }
.card-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.2); font-size: 13px; }
.card-h span { font-size: 11px; color: #7d9dc4; }
.tbl { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.tbl th { padding: 9px 12px; text-align: left; font-weight: 500; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border-bottom: 1px solid rgba(80, 130, 200, 0.22); }
.tbl td { padding: 8px 12px; border-bottom: 1px solid rgba(80, 130, 200, 0.12); color: #cfe3fa; }
.mono { font-family: ui-monospace, Menlo, monospace; color: #9fd8ff; }
.ell { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge { display: inline-block; padding: 1px 7px; border-radius: 2px; font-size: 10.5px; border: 1px solid transparent; }
.st-ok { color: #2ee5a0; border-color: rgba(46, 229, 160, 0.4); background: rgba(46, 229, 160, 0.08); }
.st-offline { color: #8fa6be; border-color: rgba(143, 166, 190, 0.4); background: rgba(143, 166, 190, 0.08); }
.btn { height: 26px; padding: 0 10px; color: #cfe3fa; background: rgba(28, 60, 96, 0.6); border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 2px; font-size: 11px; cursor: pointer; }
.btn.mini { height: 24px; font-size: 10.5px; }
.empty { padding: 24px; text-align: center; color: #6f8fb6; }
.mask { position: fixed; inset: 0; background: rgba(2, 8, 16, 0.65); display: flex; align-items: center; justify-content: center; z-index: 90; }
.dlg { width: 640px; background: #0c1e34; border: 1px solid rgba(57, 214, 246, 0.4); }
.dlg-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.25); font-size: 13px; }
.player { aspect-ratio: 16/9; background: #06111f; display: flex; align-items: center; justify-content: center; border-bottom: 1px solid rgba(80, 130, 200, 0.2); }
.placeholder { text-align: center; max-width: 460px; }
.placeholder span { font-size: 13px; color: #9fd8ff; letter-spacing: 1px; }
.placeholder p { font-size: 11.5px; color: #7d9dc4; line-height: 1.7; margin: 8px 0 0; }
.meta { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; padding: 12px 14px; }
.meta span { display: block; font-size: 10px; color: #7d9dc4; margin-bottom: 3px; }
.meta b { font-size: 12px; color: #cfe3fa; font-weight: 500; }
</style>
