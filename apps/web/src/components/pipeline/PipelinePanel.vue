<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';

/**
 * 装配流水线面板：一句话 → 六个节点逐步执行 → 人审确认发布
 * 后端 POST /api/pipeline/assemble 返回 SSE（fetch 流式读取，EventSource 不支持 POST）
 */
const props = defineProps<{ visible: boolean; tenantId: string; projectId: string }>();
const emit = defineEmits<{
  (e: 'update:visible', v: boolean): void;
  (e: 'refreshed'): void;
}>();

function close() {
  if (running.value) return;
  emit('update:visible', false);
}

const NODES = [
  { id: 'intake', label: '识别意图' },
  { id: 'skeleton', label: '铺骨架' },
  { id: 'validate', label: '校验审计' },
  { id: 'repair', label: '自动修复' },
  { id: 'preview', label: '写入预览' },
  { id: 'publish', label: '人审发布' },
] as const;

type NodeState = 'idle' | 'running' | 'ok' | 'fail' | 'waiting';

const nodes = ref<Record<string, { state: NodeState; msg: string }>>(
  Object.fromEntries(NODES.map((n) => [n.id, { state: 'idle', msg: '' }])),
);
const logs = ref<Array<{ at: string; text: string }>>([]);
const input = ref('');
const running = ref(false);
const needConfirm = ref(false);
const errorMsg = ref('');
const runId = ref('');
const summary = ref('');
const pages = ref<Array<{ id: string; title?: string; score?: number; ok?: boolean }>>([]);
const mode = ref('');
const logBox = ref<HTMLElement | null>(null);
const templateName = ref('');

const canStart = computed(() => !!input.value.trim() && !!props.projectId && !running.value);

function now() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function pushLog(text: string) {
  logs.value.push({ at: now(), text });
  if (logs.value.length > 80) logs.value.shift();
  nextTick(() => {
    if (logBox.value) logBox.value.scrollTop = logBox.value.scrollHeight;
  });
}

function reset() {
  for (const n of NODES) nodes.value[n.id] = { state: 'idle', msg: '' };
  logs.value = [];
  errorMsg.value = '';
  needConfirm.value = false;
  runId.value = '';
  summary.value = '';
  pages.value = [];
  mode.value = '';
  templateName.value = '';
}

function handleEvent(ev: Record<string, any>) {
  const n = ev.node as string | undefined;
  switch (ev.type) {
    case 'node-start':
      if (n && nodes.value[n]) nodes.value[n] = { state: 'running', msg: '' };
      pushLog(`开始：${labelOf(n)}`);
      break;
    case 'node-end':
      if (n && nodes.value[n]) nodes.value[n] = { state: 'ok', msg: ev.message ?? '' };
      pushLog(`完成：${labelOf(n)}${ev.message ? ' · ' + ev.message : ''}`);
      break;
    case 'waiting': {
      const d = ev.data ?? {};
      needConfirm.value = true;
      runId.value = d.runId ?? '';
      summary.value = d.summary ?? '';
      mode.value = d.mode ?? '';
      templateName.value = d.templateName ?? '';
      pages.value = Array.isArray(d.pages) ? d.pages : [];
      if (n && nodes.value[n]) nodes.value[n] = { state: 'waiting', msg: '等待人工确认' };
      pushLog(`等待人审：${summary.value || '已就绪'}`);
      break;
    }
    case 'done':
      running.value = false;
      needConfirm.value = false;
      summary.value = (ev.data?.summary ?? summary.value) || summary.value;
      for (const node of NODES) {
        if (nodes.value[node.id].state === 'waiting') nodes.value[node.id] = { state: 'ok', msg: '已发布' };
      }
      pushLog('全部完成');
      emit('refreshed');
      break;
    case 'error':
      running.value = false;
      errorMsg.value = ev.message ?? '未知错误';
      if (n && nodes.value[n]) nodes.value[n] = { state: 'fail', msg: ev.message ?? '' };
      pushLog(`失败：${ev.message ?? '未知错误'}`);
      break;
    default:
      break;
  }
}

const rows = computed(() => pages.value);

function labelOf(id?: string) {
  return NODES.find((n) => n.id === id)?.label ?? id ?? '-';
}

async function streamPost(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const chunks = buf.split('\n\n');
    buf = chunks.pop() ?? '';
    for (const chunk of chunks) {
      const line = chunk.split('\n').find((l) => l.startsWith('data:'));
      if (!line) continue;
      try {
        handleEvent(JSON.parse(line.slice(5).trim()));
      } catch {
        /* 半包或非 JSON 片段，忽略 */
      }
    }
  }
}

async function start() {
  if (!canStart.value) return;
  reset();
  running.value = true;
  try {
    await streamPost('/api/pipeline/assemble', {
      tenantId: props.tenantId,
      userId: 'local',
      projectId: props.projectId,
      input: input.value.trim(),
    });
  } catch (e) {
    running.value = false;
    errorMsg.value = (e as Error).message;
    pushLog(`请求失败：${(e as Error).message}`);
  } finally {
    if (running.value) running.value = false;
  }
}

async function confirmPublish() {
  if (!runId.value) return;
  running.value = true;
  needConfirm.value = false;
  try {
    await streamPost(`/api/pipeline/runs/${encodeURIComponent(runId.value)}/resume`);
  } catch (e) {
    running.value = false;
    errorMsg.value = (e as Error).message;
    pushLog(`确认失败：${(e as Error).message}`);
  } finally {
    running.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="pipe-mask" @click.self="close">
      <div class="pipe-panel">
        <header class="pipe-head">
          <span class="ttl">AI 装配流水线</span>
          <span class="sub">目标项目：{{ projectId }}</span>
          <button class="x" :disabled="running" @click="close">×</button>
        </header>

        <div class="pipe-body">
          <el-input
            v-model="input"
            placeholder="一句话描述要什么大屏，例如：做一个智慧矿山综合管控大屏"
            :disabled="running"
            @keyup.enter="start"
          />
          <div class="ops">
            <el-button type="primary" :loading="running && !needConfirm" :disabled="!canStart" @click="start">
              {{ running ? '执行中…' : '开始装配' }}
            </el-button>
            <span v-if="mode" class="meta">
              {{ mode === 'template' ? `模板路径 · ${templateName || '命中模板'}` : 'LLM 生成路径' }}
            </span>
          </div>

          <div class="flow">
            <div v-for="(n, i) in NODES" :key="n.id" class="node" :class="nodes[n.id].state">
              <span class="dot" />
              <span class="name">{{ n.label }}</span>
              <span v-if="i < NODES.length - 1" class="arrow">›</span>
            </div>
          </div>

          <div v-if="pages.length" class="pages">
            <div class="pages-h">产出页面（{{ pages.length }}）</div>
            <div class="page-row" v-for="p in rows" :key="p.id">
              <span class="pid">{{ p.id }}</span>
              <span class="ptitle">{{ p.title }}</span>
              <span class="pscore" :class="{ warn: (p.score ?? 0) < 80 }">{{ p.score ?? '-' }}</span>
            </div>
          </div>

          <div v-if="summary" class="summary">{{ summary }}</div>

          <div class="logs" ref="logBox">
            <div v-for="(l, i) in logs" :key="i" class="log">
              <span class="at">{{ l.at }}</span>{{ l.text }}
            </div>
            <div v-if="!logs.length" class="log empty">等待开始…</div>
          </div>

          <div v-if="errorMsg" class="err">{{ errorMsg }}</div>
        </div>

        <footer class="pipe-foot">
          <span class="hint">页面在 preview 节点已写入项目；publish 停下等人确认后才结束本次运行。</span>
          <el-button v-if="needConfirm" type="success" :loading="running" @click="confirmPublish">
            确认发布
          </el-button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.pipe-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(4, 12, 26, 0.72);
  backdrop-filter: blur(2px);
}
.pipe-panel {
  width: min(760px, calc(100vw - 24px));
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  background: #0f2646;
  border: 1px solid #2b5480;
  border-radius: 10px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
  overflow: hidden;
}
.pipe-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: #123056;
  border-bottom: 1px solid #24466e;
}
.pipe-head .ttl {
  font-size: 13px;
  font-weight: 700;
  color: #e2f0ff;
  letter-spacing: 0.5px;
}
.pipe-head .sub {
  font-size: 11px;
  color: #7f9bbd;
}
.pipe-head .x {
  margin-left: auto;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: #7f9bbd;
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
}
.pipe-head .x:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}
.pipe-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
}
.pipe-foot {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 14px;
  border-top: 1px solid #24466e;
}
.err {
  font-size: 12px;
  color: #ffc2c2;
  background: rgba(255, 107, 107, 0.12);
  border-left: 2px solid #ff6b6b;
  padding: 6px 10px;
}
.ops {
  display: flex;
  align-items: center;
  gap: 10px;
}
.meta {
  font-size: 11px;
  color: #6d86a5;
}
.flow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 12px;
  background: rgba(24, 48, 78, 0.55);
  border: 1px solid #1c3a5f;
  border-radius: 8px;
}
.node {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid #24466e;
  background: rgba(10, 26, 51, 0.8);
  font-size: 12px;
  color: #8fa9c8;
  transition: all 0.2s;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #3c618c;
}
.node.running {
  border-color: #1b7be6;
  color: #cfe4ff;
  box-shadow: 0 0 0 1px rgba(27, 123, 230, 0.35);
}
.node.running .dot {
  background: #4fa0ff;
  box-shadow: 0 0 6px #4fa0ff;
}
.node.ok {
  border-color: #2ee5a0;
  color: #a9f3d2;
}
.node.ok .dot {
  background: #2ee5a0;
}
.node.fail {
  border-color: #ff6b6b;
  color: #ffc2c2;
}
.node.fail .dot {
  background: #ff6b6b;
}
.node.waiting {
  border-color: #f0b429;
  color: #ffe2a8;
}
.node.waiting .dot {
  background: #f0b429;
}
.arrow {
  color: #3c618c;
  font-size: 12px;
}
.pages {
  border: 1px solid #1c3a5f;
  border-radius: 8px;
  overflow: hidden;
}
.pages-h {
  font-size: 12px;
  padding: 6px 10px;
  background: rgba(24, 48, 78, 0.5);
  color: #9fb8d6;
}
.page-row {
  display: flex;
  gap: 10px;
  padding: 5px 10px;
  font-size: 12px;
  border-top: 1px solid rgba(28, 58, 95, 0.6);
}
.pid {
  color: #6d86a5;
  width: 150px;
  flex: none;
  font-family: ui-monospace, monospace;
}
.ptitle {
  flex: 1;
  color: #d5e5f8;
}
.pscore {
  width: 40px;
  text-align: right;
  color: #2ee5a0;
}
.pscore.warn {
  color: #f0b429;
}
.summary {
  font-size: 12px;
  color: #a9f3d2;
  background: rgba(46, 229, 160, 0.1);
  border-left: 2px solid #2ee5a0;
  padding: 6px 10px;
}
.logs {
  height: 150px;
  overflow: auto;
  background: rgba(8, 20, 40, 0.7);
  border: 1px solid #1c3a5f;
  border-radius: 8px;
  padding: 8px 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 1.7;
  color: #9fb8d6;
}
.log .at {
  color: #4c6c92;
  margin-right: 8px;
}
.log.empty {
  color: #4c6c92;
}
.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.hint {
  font-size: 11px;
  color: #6d86a5;
  text-align: left;
}
</style>
