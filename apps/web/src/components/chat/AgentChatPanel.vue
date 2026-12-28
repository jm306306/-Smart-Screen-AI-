<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { LAYOUT_OPTIONS } from '@/core/layout-presets';

/**
 * AI 对话窗口（右侧）：像聊天一样描述需求，
 * SSE 流式接收 AI 答复 + 工具调用过程，页面生成成功后通知父级刷新左侧预览。
 */
const props = defineProps<{
  tenantId: string;
  projectId: string;
  userId?: string;
  sessionId?: string;
}>();

const emit = defineEmits<{ (e: 'page-saved', key: string): void }>();

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  time: string;
}
interface ToolTrace {
  name: string;
  ok: boolean;
  summary?: string;
  time: string;
}

const messages = ref<ChatMsg[]>([]);
const traces = ref<ToolTrace[]>([]);
const input = ref('');
const sending = ref(false);
/** 布局模板选择（对话装配时告诉 AI 用哪种布局） */
const layoutKey = ref(LAYOUT_OPTIONS[0].key);

const toolLabels: Record<string, string> = {
  design_system: '设计系统',
  asset_search: '资产检索',
  config_generate: '页面配置生成',
  api_bind: '接口绑定',
  ui_audit: 'UI 审校',
  config_validate: '配置校验',
  security_scan: '安全扫描',
  vite_config: '工程配置',
  env_resolve: '环境解析',
  auth_resolve: '登录解析',
};

function now() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function scrollToBottom() {
  nextTick(() => {
    const box = document.querySelector('.chat-body');
    if (box) box.scrollTop = box.scrollHeight;
  });
}

const PLACEHOLDER = '⏳ 正在生成大屏配置（约 1~4 分钟），请稍候…';

function handleEvent(evt: any) {
  if (evt.type === 'text' && evt.content) {
    const last = messages.value[messages.value.length - 1];
    if (last && last.role === 'assistant') {
      if (last.content === PLACEHOLDER) last.content = '';
      last.content += evt.content;
    } else messages.value.push({ role: 'assistant', content: evt.content, time: now() });
    scrollToBottom();
  } else if (evt.type === 'tool_call' && evt.name) {
    const last = messages.value[messages.value.length - 1];
    if (last && last.role === 'assistant' && last.content === PLACEHOLDER) last.content = '';
    traces.value.push({ name: evt.name, ok: true, summary: '执行中…', time: now() });
  } else if (evt.type === 'tool_result' && evt.name) {
    const t = traces.value[traces.value.length - 1];
    if (t && t.name === evt.name) {
      t.ok = evt.ok !== false;
      t.summary = evt.summary;
      t.time = now();
    }
  } else if (evt.type === 'config_saved') {
    traces.value.push({
      name: '页面已保存',
      ok: true,
      summary: `已生成并保存（${evt.key ?? ''}），刷新左侧预览`,
      time: now(),
    });
    // 生成自检闭环：展示 UI 审计评分与问题清单
    if (evt.audit && typeof evt.audit.score === 'number') {
      const a = evt.audit;
      const issues = Array.isArray(a.issues) ? a.issues : [];
      traces.value.push({
        name: 'UI 自检',
        ok: a.pass !== false,
        summary: `评分 ${a.score}${issues.length ? `，${issues.length} 个问题待关注` : '，无问题'} `,
        time: now(),
      });
      if (issues.length) {
        const msgs = issues
          .slice(0, 3)
          .map((i: any) => `• ${i.severity === 'error' ? '⚠️' : i.severity === 'warn' ? '🟡' : 'ℹ️'} ${i.message ?? ''}`)
          .join('\n');
        messages.value.push({ role: 'assistant', content: `📋 生成后 UI 自检（评分 ${a.score}）：\n${msgs}`, time: now() });
      }
    }
    emit('page-saved', evt.key ?? '');
  } else if (evt.type === 'error') {
    messages.value.push({ role: 'assistant', content: `⚠️ ${evt.content}`, time: now() });
  }
}

async function send() {
  const raw = input.value.trim();
  if (!raw || sending.value) return;
  const layout = LAYOUT_OPTIONS.find((l) => l.key === layoutKey.value) ?? LAYOUT_OPTIONS[0];
  // 布局要求附带到需求文本，AI 据此选择页面布局模板
    let marketHint = '';
    try {
      const r = await fetch(`/api/studio/market-recommendations?input=${encodeURIComponent(raw)}`);
      if (r.ok) {
        const data = await r.json();
        marketHint = `\n（平台市场建议：${(data.items ?? []).map((x: { title?: string }) => x.title).join('、')}。请按业务需求取舍，不要固定生成无关页面；中心区域保留 GIS 地图。）`;
      }
    } catch { /* 推荐接口不可用时不阻断 AI 装配 */ }
    const text = `${raw}\n（本次采用布局「${layout.label}」${layout.key}：${layout.desc}；页面配置的 layout 字段请设为 ${layout.key}）${marketHint}`;
  messages.value.push({ role: 'user', content: raw, time: now() });
  input.value = '';
  sending.value = true;
  messages.value.push({ role: 'assistant', content: PLACEHOLDER, time: now() });
  scrollToBottom();

  try {
    const res = await fetch('/api/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenantId: props.tenantId,
        projectId: props.projectId,
        userId: props.userId ?? 'workbench',
        sessionId: props.sessionId ?? `wb-${Date.now()}`,
        input: text,
      }),
    });
    if (!res.ok || !res.body) {
      messages.value.push({ role: 'assistant', content: `⚠️ 请求失败（${res.status}），请确认 dev:server 已启动`, time: now() });
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder('utf-8');
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        const raw = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        let evt: any;
        try {
          evt = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        handleEvent(evt);
      }
    }
    const last = messages.value[messages.value.length - 1];
    if (last && last.role === 'assistant' && (!last.content || last.content === PLACEHOLDER)) {
      last.content = '（AI 未返回文本，仅执行了工具）';
    }
  } catch (e) {
    ElMessage.error(`连接失败：${(e as Error).message}`);
    messages.value.push({
      role: 'assistant',
      content: `⚠️ 连接异常：${(e as Error).message}`,
      time: now(),
    });
  } finally {
    sending.value = false;
    scrollToBottom();
  }
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
}
</script>

<template>
  <div class="chat-panel">
    <div class="chat-head">
      <span class="dot" :class="{ live: sending }"></span>
      屏智中枢
      <span class="sub">｜用自然语言组装大屏</span>
    </div>

    <div class="chat-body">
      <!-- 工具过程 -->
      <div v-if="traces.length" class="trace-block">
        <div class="trace-title">🔧 工具调用过程</div>
        <div
          v-for="(t, i) in traces"
          :key="i"
          class="trace-item"
          :class="{ fail: !t.ok }"
        >
          <span class="trace-name">{{ toolLabels[t.name] ?? t.name }}</span>
          <span class="trace-summary">{{ t.summary }}</span>
          <span class="trace-time">{{ t.time }}</span>
        </div>
      </div>

      <!-- 消息流 -->
      <div
        v-for="(m, i) in messages"
        :key="i"
        class="msg"
        :class="m.role"
      >
        <div class="bubble">{{ m.content }}</div>
        <div class="msg-time">{{ m.time }}</div>
      </div>

      <div v-if="sending && !messages.length" class="typing">AI 正在思考…</div>
    </div>

    <div class="chat-foot">
      <div class="layout-row">
        <span class="layout-label">布局</span>
        <button
          v-for="l in LAYOUT_OPTIONS"
          :key="l.key"
          class="layout-btn"
          :class="{ active: layoutKey === l.key }"
          :title="l.desc"
          @click="layoutKey = l.key"
        >
          {{ l.label }}
        </button>
        <span class="layout-hint">{{ LAYOUT_OPTIONS.find((l) => l.key === layoutKey)?.desc }}</span>
      </div>
      <div class="tips">示例：做一个呼和浩特管道平台，中间 GIS 管网地图，左侧设备故障列表（支持点击查看详情弹窗），右侧故障统计</div>
      <div class="input-row">
        <el-input
          v-model="input"
          type="textarea"
          :rows="2"
          resize="none"
          placeholder="描述你的大屏页面需求…（Enter 发送，Shift+Enter 换行）"
          :disabled="sending"
          @keydown="onKey"
        />
        <el-button
          type="primary"
          class="send-btn"
          :loading="sending"
          @click="send"
        >
          发送
        </el-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 对话装配右侧面板：与大屏/工作台同一套深色主题，切肤时跟随 --panel-surface / --accent */
.chat-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--panel-surface-top, #0f2646);
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--panel-border, rgba(72, 158, 255, 0.18));
}
.chat-head {
  flex: none;
  height: 44px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
  font-weight: 700;
  font-size: 14px;
  color: var(--text-color, #e6f1ff);
  border-bottom: 1px solid rgba(79, 160, 255, 0.16);
  background: rgba(8, 24, 46, 0.72);
}
.chat-head .sub { font-weight: 400; font-size: 12px; color: #7e94ad; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #40536b; }
.dot.live { background: var(--accent, #3ad6f6); box-shadow: 0 0 6px var(--accent, #3ad6f6); animation: pulse 1.2s infinite; }
@keyframes pulse { 50% { opacity: 0.4; } }

.chat-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: rgba(6, 16, 32, 0.55);
}
.trace-block {
  border: 1px dashed rgba(79, 160, 255, 0.26);
  border-radius: 8px;
  padding: 8px 10px;
  background: rgba(79, 160, 255, 0.06);
}
.trace-title { font-size: 12px; font-weight: 700; color: var(--accent, #4fd4ff); margin-bottom: 6px; }
.trace-item {
  display: flex; align-items: center; gap: 8px;
  font-size: 12px; color: #a9c0d8; padding: 2px 0;
}
.trace-item.fail .trace-name { color: #ff7b88; }
.trace-name {
  flex: none; font-weight: 600; color: var(--accent, #4fd4ff);
  background: rgba(79, 160, 255, 0.14); border-radius: 4px; padding: 1px 6px;
}
.trace-summary { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.trace-time { flex: none; color: #66798f; font-size: 11px; }

.msg { display: flex; flex-direction: column; }
.msg.user { align-items: flex-end; }
.msg.assistant { align-items: flex-start; }
.bubble {
  max-width: 92%;
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.msg.user .bubble { background: var(--primary, #1b7be6); color: #fff; border-bottom-right-radius: 2px; }
.msg.assistant .bubble {
  background: rgba(15, 38, 70, 0.92); color: var(--text-color, #e6f1ff);
  border: 1px solid rgba(79, 160, 255, 0.18);
  border-bottom-left-radius: 2px;
}
.msg-time { font-size: 11px; color: #66798f; margin-top: 3px; }
.typing { font-size: 12px; color: #7e94ad; }

.chat-foot {
  flex: none;
  border-top: 1px solid rgba(79, 160, 255, 0.16);
  padding: 8px 12px 10px;
  background: rgba(8, 24, 46, 0.72);
}
.tips { font-size: 11px; color: #7e94ad; margin-bottom: 6px; line-height: 1.5; }
.layout-row { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; flex-wrap: wrap; }
.layout-label { font-size: 12px; color: #a9c0d8; font-weight: 600; }
.layout-btn {
  border: 1px solid rgba(79, 160, 255, 0.22); background: rgba(79, 160, 255, 0.08); color: #9fc0ec;
  font-size: 12px; padding: 2px 10px; border-radius: 12px; cursor: pointer;
  transition: all 0.15s;
}
.layout-btn.active { background: var(--primary, #1b7be6); border-color: var(--primary, #1b7be6); color: #fff; }
.layout-hint { font-size: 11px; color: #66798f; }
.input-row { display: flex; gap: 8px; align-items: flex-end; }
.input-row .el-input { flex: 1; }
.send-btn { width: 72px; }
</style>
