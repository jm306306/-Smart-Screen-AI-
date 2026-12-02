<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { adminApi } from '../admin/admin-api';

interface HelpDomain {
  key: string; name: string; status: string; summary: string;
  sections: Array<{ title: string; steps: string[] }>;
  fields: Array<{ key: string; label: string; type: string }>;
  workflow: Array<{ from: string; to: string; on: string; note: string }>;
  notify?: { channels: string[]; delaySec: number; escalate: Array<{ afterSec: number; to: string }>; template: string };
  sources: Array<{ name: string; protocol: string; note: string }>;
}

const domains = ref<HelpDomain[]>([]);
const active = ref('');
const q = ref('');
const route = useRoute();
const error = ref('');
const projectId = ref(String(route.query.projectId || ''));
const tenantId = ref(String(route.query.tenantId || 'local-bjgd'));

onMounted(async () => {
  try {
    if (projectId.value) {
      const res = await fetch(`/api/studio/projects/${encodeURIComponent(projectId.value)}/help?tenantId=${encodeURIComponent(tenantId.value)}`);
      if (!res.ok) throw new Error(`项目帮助加载失败：${res.status}`);
      domains.value = (await res.json()) as HelpDomain[];
    } else {
      domains.value = await adminApi.help();
    }
    const wanted = String(route.query.domain || '');
    active.value = domains.value.some((d) => d.key === wanted) ? wanted : domains.value[0]?.key ?? '';
  } catch (e: any) { error.value = e.message; }
});

const current = computed(() => domains.value.find((d) => d.key === active.value));
const filtered = computed(() => {
  const kw = q.value.trim();
  if (!kw) return current.value?.sections ?? [];
  return (current.value?.sections ?? []).filter((s) => s.title.includes(kw) || s.steps.join('').includes(kw));
});

function manualMarkdown() {
  const lines = ['# 工业可视化中台操作手册', '', `> 生成时间：${new Date().toLocaleString()}`, ''];
  for (const d of domains.value) {
    lines.push(`## ${d.name}${d.status === 'planned' ? '（待接入）' : ''}`, '', d.summary, '');
    for (const s of d.sections) {
      lines.push(`### ${s.title}`, '');
      s.steps.forEach((st, i) => lines.push(`${i + 1}. ${st}`));
      lines.push('');
    }
    if (d.fields.length) {
      lines.push('#### 字段字典', '', '| 字段 | 名称 | 类型 |', '|---|---|---|');
      d.fields.forEach((f) => lines.push(`| ${f.key} | ${f.label} | ${f.type} |`));
      lines.push('');
    }
  }
  return lines.join('\n');
}

function download(name: string, content: string, type = 'text/markdown') {
  const blob = new Blob(['\ufeff' + content], { type: `${type};charset=utf-8` });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function downloadManual() { download('工业可视化中台操作手册.md', manualMarkdown()); }

function apiMarkdown() {
  const lines = ['# 工业可视化平台 API 文档', '', `> 生成时间：${new Date().toLocaleString()}`, ''];
  if (projectId.value) lines.push(`项目：${projectId.value}`, '');
  lines.push('## 通用约定', '', '- 所有接口走 `/api` 前缀，返回 JSON。', '- 项目上下文：`tenantId + projectId`；页面上下文再带 `pageId`。', '- 列表数据以后台业务记录为准，前台刷新即同步。', '');
  for (const d of domains.value) {
    const apiSteps = d.sections.flatMap((s) => s.steps).filter((x) => x.includes('/api/'));
    if (!apiSteps.length) continue;
    lines.push(`## ${d.name}`, '', d.summary, '', '### 接口', '');
    apiSteps.forEach((x) => lines.push(`- ${x}`));
    lines.push('');
    if (d.fields.length) {
      lines.push('### 字段', '', '| 字段 | 名称 | 类型 |', '|---|---|---|');
      d.fields.forEach((f) => lines.push(`| ${f.key} | ${f.label} | ${f.type} |`));
      lines.push('');
    }
  }
  lines.push('## 数据返回结构', '', '```json', '{ "items": [] }  // KPI', '[ { "name": "肉牛", "value": 42 } ]  // 结构', '{ "nodes": [] }  // 地图', '{ "list": [] }  // 列表/台账', '```');
  return lines.join('\n');
}
function downloadApi() { download('工业可视化平台-API文档.md', apiMarkdown()); }

function downloadFields() {
  const d = current.value;
  if (!d) return;
  const csv = ['字段,名称,类型', ...d.fields.map((f) => `${f.key},${f.label},${f.type}`)].join('\n');
  download(`${d.name}-字段字典.csv`, csv, 'text/csv');
}
</script>

<template>
  <div class="help">
    <header class="hp-top">
      <div class="brand"><span class="mark" /><b>SSAI 帮助中心</b><em>工业可视化中台 · 操作文档</em></div>
      <div class="tools">
        <input v-model="q" class="inp" placeholder="搜索操作步骤 / 字段" />
        <button class="btn" @click="downloadManual">下载操作手册</button>
        <button class="btn" @click="downloadApi">下载 API 文档</button>
        <button class="btn" @click="downloadFields">下载字段字典</button>
        <RouterLink :to="projectId ? { path: '/admin/project', query: { projectId, tenantId } } : '/admin'" class="btn ghost">进入后台</RouterLink>
      </div>
    </header>

    <div class="hp-body">
      <nav class="hp-nav">
        <div class="nav-title">文档目录</div>
        <button v-for="d in domains" :key="d.key" class="nav-item" :class="{ on: active === d.key }" @click="active = d.key">
          {{ d.name }}<i v-if="d.status === 'planned'">待接入</i>
        </button>
        <div class="nav-title">更多</div>
        <RouterLink to="/" class="nav-item">返回大屏</RouterLink>
      </nav>

      <main class="hp-main">
        <div v-if="error" class="err">{{ error }}</div>
        <template v-if="current">
          <div class="doc-h">
            <div><h1>{{ current.name }}</h1><p>{{ current.summary }}</p></div>
            <span v-if="current.status === 'planned'" class="badge st-warn">待接入</span>
          </div>

          <article v-for="s in filtered" :key="s.title" class="sec">
            <h2>{{ s.title }}</h2>
            <ol><li v-for="(st, i) in s.steps" :key="i">{{ st }}</li></ol>
          </article>
          <div v-if="!filtered.length" class="empty">没有匹配的步骤，换个关键词试试。</div>

          <section v-if="current.workflow.length" class="sec">
            <h2>处置流程</h2>
            <table class="tbl">
              <thead><tr><th>当前状态</th><th>动作</th><th>目标状态</th><th>说明</th></tr></thead>
              <tbody><tr v-for="w in current.workflow" :key="w.from + w.on"><td>{{ w.from }}</td><td>{{ w.on }}</td><td>{{ w.to }}</td><td>{{ w.note }}</td></tr></tbody>
            </table>
          </section>

          <section v-if="current.sources.length" class="sec">
            <h2>数据从哪来</h2>
            <table class="tbl">
              <thead><tr><th>来源</th><th>协议</th><th>说明</th></tr></thead>
              <tbody><tr v-for="s in current.sources" :key="s.name"><td>{{ s.name }}</td><td>{{ s.protocol }}</td><td>{{ s.note }}</td></tr></tbody>
            </table>
          </section>

          <section v-if="current.fields.length" class="sec">
            <h2>字段字典</h2>
            <table class="tbl">
              <thead><tr><th>字段</th><th>名称</th><th>类型</th></tr></thead>
              <tbody><tr v-for="f in current.fields" :key="f.key"><td class="mono">{{ f.key }}</td><td>{{ f.label }}</td><td>{{ f.type }}</td></tr></tbody>
            </table>
          </section>
        </template>
      </main>
    </div>
  </div>
</template>

<style scoped>
.help { display: flex; flex-direction: column; height: 100vh; background: radial-gradient(ellipse at 50% 0%, #0d2038 0%, #071120 60%, #050c16 100%); color: #cfe3fa; }
.hp-top { height: 64px; flex: 0 0 64px; display: flex; align-items: center; justify-content: space-between; padding: 0 24px; border-bottom: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.7); }
.brand { display: flex; align-items: center; gap: 12px; }
.brand .mark { width: 22px; height: 22px; border: 1px solid #39d6f6; transform: rotate(45deg); box-shadow: 0 0 12px rgba(57, 214, 246, 0.4); }
.brand b { font-size: 15px; letter-spacing: 1px; color: #eaf7ff; }
.brand em { font-style: normal; font-size: 11px; color: #7d9dc4; }
.tools { display: flex; gap: 8px; align-items: center; }
.inp { height: 30px; width: 240px; padding: 0 10px; color: #cfe3fa; background: rgba(10, 24, 43, 0.9); border: 1px solid rgba(80, 130, 200, 0.35); border-radius: 2px; font-size: 12px; outline: none; }
.inp:focus { border-color: #39d6f6; }
.btn { height: 30px; padding: 0 12px; color: #cfe3fa; background: rgba(28, 60, 96, 0.6); border: 1px solid rgba(80, 130, 200, 0.45); border-radius: 2px; font-size: 12px; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
.btn:hover { border-color: #39d6f6; }
.btn.ghost { background: transparent; }
.hp-body { flex: 1; min-height: 0; display: flex; }
.hp-nav { width: 210px; flex: 0 0 210px; border-right: 1px solid rgba(80, 130, 200, 0.2); padding: 14px 10px; overflow: auto; }
.nav-title { font-size: 10.5px; color: #6f8fb6; letter-spacing: 1.4px; padding: 8px 10px; }
.nav-item { display: flex; align-items: center; justify-content: space-between; width: 100%; height: 34px; padding: 0 10px; background: transparent; border: none; border-left: 2px solid transparent; color: #a9c6e8; font-size: 12.5px; text-align: left; cursor: pointer; text-decoration: none; }
.nav-item:hover { background: rgba(57, 214, 246, 0.06); color: #eaf7ff; }
.nav-item.on { color: #eaf7ff; border-left-color: #39d6f6; background: linear-gradient(90deg, rgba(57, 214, 246, 0.12), transparent); }
.nav-item i { font-style: normal; font-size: 9.5px; color: #ffb020; border: 1px solid rgba(255, 176, 32, 0.4); padding: 0 4px; }
.hp-main { flex: 1; min-width: 0; overflow: auto; padding: 26px 40px 60px; }
.doc-h { display: flex; align-items: flex-start; justify-content: space-between; padding-bottom: 16px; border-bottom: 1px solid rgba(80, 130, 200, 0.2); }
.doc-h h1 { margin: 0; font-size: 22px; color: #eaf7ff; letter-spacing: 1px; }
.doc-h p { margin: 8px 0 0; max-width: 760px; font-size: 12.5px; color: #8fb0d8; line-height: 1.8; }
.badge { padding: 2px 8px; font-size: 10.5px; border: 1px solid rgba(255, 176, 32, 0.4); color: #ffb020; }
.sec { margin-top: 26px; }
.sec h2 { font-size: 14px; color: #39d6f6; letter-spacing: 1px; margin: 0 0 10px; padding-left: 8px; border-left: 2px solid #39d6f6; }
.sec ol { margin: 0; padding-left: 20px; font-size: 12.5px; line-height: 2; color: #b9d2ec; }
.sec ol li { margin-bottom: 4px; }
.tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
.tbl th { text-align: left; padding: 8px 10px; color: #8fb0d8; background: rgba(16, 36, 60, 0.6); border-bottom: 1px solid rgba(80, 130, 200, 0.22); font-weight: 500; }
.tbl td { padding: 7px 10px; border-bottom: 1px solid rgba(80, 130, 200, 0.12); color: #cfe3fa; }
.mono { font-family: ui-monospace, Menlo, monospace; color: #9fd8ff; }
.empty { color: #6f8fb6; font-size: 12px; padding: 20px 0; }
.err { padding: 8px 12px; border: 1px solid rgba(255, 90, 110, 0.5); color: #ff8f9c; font-size: 12px; }
@media (max-width: 1000px) { .hp-nav { display: none; } .hp-main { padding: 18px; } .tools .inp { width: 140px; } }
</style>
