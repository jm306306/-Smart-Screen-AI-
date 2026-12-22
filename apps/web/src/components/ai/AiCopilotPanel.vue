<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { askCopilot, recordTrace } from './ai-api';
import type { CopilotAnswer } from './ai-types';
import ClawDuty from './ClawDuty.vue';
import AiAvatar from './AiAvatar.vue';
import { personaSuggestions, resolvePersona } from './copilot-persona';
import ReportExportBar from './ReportExportBar.vue';

/**
 * 监视报警数智员工对话面板（§23）：
 * 左侧/右侧浮层，知识问答 + 智能问数双 Tab，问题经语义层走统一口径回答；
 * 底部「智能快报」可直接导出今日统计 / 生产日报（MD/PDF/Word/Excel）与未关闭清单 CSV。
 */
const props = defineProps<{
  tenantId: string;
  projectId?: string;
  projectName?: string;
  industry?: string;
  template?: string;
  pageId?: string;
  pageTitle?: string;
}>();
const emit = defineEmits<{ (e: 'close'): void }>();

type Mode = 'knowledge' | 'query';
const MODE_LABEL: Record<Mode, string> = { knowledge: '知识问答', query: '智能问数' };

interface Msg {
  id: number;
  role: 'user' | 'assistant';
  mode: Mode;
  text: string;
  time: string;
  breakdown?: CopilotAnswer['breakdown'];
  suggestions?: string[];
}

const duty = ref(false);
const enabled = import.meta.env.VITE_CLAW_ENABLED === '1';
const mode = ref<Mode>('knowledge');
const messages = ref<Msg[]>([]);
const input = ref('');
const sending = ref(false);
const bodyRef = ref<HTMLElement | null>(null);

const persona = computed(() => resolvePersona({
  template: props.template,
  industry: props.industry,
  projectName: props.projectName,
}));
const suggestionPool = computed(() => personaSuggestions(persona.value, props.pageId));
const rotIdx = ref(0);
const suggestions = computed(() => {
  const pool = suggestionPool.value;
  const start = rotIdx.value % pool.length;
  return [0, 1, 2].map((i) => pool[(start + i) % pool.length]);
});

let seq = 0;
function now(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

async function scrollBottom(): Promise<void> {
  await nextTick();
  const box = bodyRef.value;
  if (box) box.scrollTop = box.scrollHeight;
}

function rotate(): void {
  rotIdx.value += 3;
}

async function send(raw?: string): Promise<void> {
  const question = (raw ?? input.value).trim();
  if (!question || sending.value) return;
  input.value = '';
  sending.value = true;
  messages.value.push({ id: ++seq, role: 'user', mode: mode.value, text: question, time: now() });
  await scrollBottom();
  try {
    const ans = await askCopilot(question, props.tenantId, props.projectId, props.pageId);
    messages.value.push({
      id: ++seq,
      role: 'assistant',
      mode: mode.value,
      text: ans.answer,
      time: now(),
      breakdown: ans.breakdown,
      suggestions: ans.suggestions,
    });
    void recordTrace({
      kind: 'copilot',
      context: { question, mode: mode.value, projectId: props.projectId, pageId: props.pageId },
      aiResult: ans.answer,
    });
  } catch (e) {
    messages.value.push({
      id: ++seq,
      role: 'assistant',
      mode: mode.value,
      text: `⚠️ 回答失败：${(e as Error).message}`,
      time: now(),
    });
  } finally {
    sending.value = false;
    await scrollBottom();
  }
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    void send();
  }
}
</script>

<template>
  <aside class="copilot-panel">
    <header class="panel-head">
      <AiAvatar :size="30" :icon="persona.avatarIcon" :tone="persona.tone" />
      <div class="head-title">
        <span class="title">{{ persona.title }}</span>
        <span class="sub">{{ persona.subtitle }} · {{ props.pageTitle || '当前页面' }}</span>
      </div>
      <button class="collapse" title="收起" @click="emit('close')">⟨</button>
    </header>

    <ClawDuty v-if="enabled && duty && props.projectId && props.pageId"
      :key="JSON.stringify([props.tenantId,props.projectId,props.pageId])"
      :tenant-id="props.tenantId" :project-id="props.projectId" :page-id="props.pageId"
      @back="duty = false" />
    <template v-else>
    <div ref="bodyRef" class="panel-body">
      <!-- 欢迎态 -->
      <div v-if="!messages.length" class="welcome">
        <AiAvatar :size="72" :icon="persona.avatarIcon" :tone="persona.tone" />
        <div class="welcome-hi">Hi，欢迎使用 <b>{{ persona.title }}</b></div>
        <div class="welcome-sub">{{ persona.greeting }}</div>

        <div class="guess">
          <span class="guess-label">猜你问</span>
          <button class="refresh" @click="rotate">↻ 换一换</button>
        </div>
        <div class="chips">
          <button v-for="s in suggestions" :key="s" class="chip" @click="void send(s)">{{ s }}</button>
        </div>
      </div>

      <!-- 消息流 -->
      <div v-for="m in messages" :key="m.id" class="msg" :class="m.role">
        <AiAvatar v-if="m.role === 'assistant'" :size="28" :icon="persona.avatarIcon" :tone="persona.tone" class="msg-avatar" />
        <div class="msg-main">
          <div class="msg-tag">#{{ MODE_LABEL[m.mode] }}</div>
          <div class="bubble">{{ m.text }}</div>
          <div v-if="m.breakdown && m.breakdown.length" class="breakdown">
            <div v-for="b in m.breakdown" :key="b.key" class="bd-row">
              <span class="bd-name">{{ b.name }}</span>
              <span class="bd-value">{{ b.value }}{{ b.ratio != null ? `（${(b.ratio * 100).toFixed(0)}%）` : '' }}</span>
            </div>
          </div>
          <div v-if="m.suggestions && m.suggestions.length" class="msg-sugs">
            <button v-for="s in m.suggestions" :key="s" class="chip sm" @click="void send(s)">{{ s }}</button>
          </div>
          <div class="msg-time">{{ m.time }}</div>
        </div>
      </div>
    </div>

    <footer class="panel-foot">
      <div class="tabs">
        <button
          v-for="(label, key) in MODE_LABEL"
          :key="key"
          class="tab"
          :class="{ active: mode === key }"
          @click="mode = key as Mode"
        >
          {{ label }}
        </button>
        <button v-if="enabled && props.projectId && props.pageId" class="tab" @click="duty = true">岗位提醒</button>
      </div>

      <div class="input-row">
        <textarea
          v-model="input"
          rows="2"
          class="input"
          placeholder="请输入您的问题或点击语音说话～"
          :disabled="sending"
          @keydown="onKey"
        />
        <button class="send" :disabled="sending || !input.trim()" title="发送" @click="void send()">↑</button>
      </div>

      <div class="quick">
        <span class="quick-label">智能快报</span>
        <div v-if="persona.briefs.length" class="brief-btns">
          <button v-for="b in persona.briefs" :key="b.label" class="brief-btn" @click="void send(b.question)">{{ b.label }}</button>
        </div>
        <ReportExportBar v-else :tenant-id="props.tenantId" />
      </div>
    </footer>
    </template>
  </aside>
</template>

<style scoped>
.copilot-panel {
  position: absolute;
  top: 64px;
  right: 16px;
  bottom: 16px;
  width: 384px;
  max-width: calc(100vw - 32px);
  z-index: 200;
  display: flex;
  flex-direction: column;
  border-radius: 12px;
  border: 1px solid rgba(72, 140, 210, 0.55);
  background: rgba(8, 22, 48, 0.92);
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.45), inset 0 0 24px rgba(57, 214, 246, 0.06);
  backdrop-filter: blur(6px);
  overflow: hidden;
}

.panel-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid rgba(72, 140, 210, 0.3);
  background: linear-gradient(90deg, rgba(36, 96, 172, 0.55), rgba(14, 36, 74, 0.15));
}
.head-title { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.title { font-size: 14px; font-weight: 700; color: #e8f6ff; letter-spacing: 0.5px; }
.sub { font-size: 11px; color: #8fb0d8; }
.collapse {
  flex: none;
  width: 28px;
  height: 28px;
  border: 1px solid rgba(112, 176, 230, 0.4);
  border-radius: 8px;
  background: rgba(20, 56, 110, 0.4);
  color: #bde3ff;
  cursor: pointer;
  font-size: 14px;
}
.collapse:hover { background: rgba(36, 96, 172, 0.7); }

.panel-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.welcome {
  margin: auto 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
}
.welcome-hi { font-size: 17px; color: #e6f4ff; }
.welcome-hi b { color: #ffb35c; }
.welcome-sub { font-size: 12px; color: #8fb0d8; }
.guess { display: flex; align-items: center; gap: 10px; margin-top: 14px; }
.guess-label { font-size: 12px; color: #9fc0ec; }
.refresh {
  border: none;
  background: none;
  color: #46d8ff;
  font-size: 12px;
  cursor: pointer;
}
.chips { display: flex; flex-direction: column; gap: 8px; width: 100%; }
.chip {
  border: 1px solid rgba(112, 176, 230, 0.35);
  background: rgba(30, 80, 140, 0.28);
  color: #cfe6ff;
  border-radius: 14px;
  padding: 6px 12px;
  font-size: 12px;
  cursor: pointer;
  text-align: center;
}
.chip:hover { background: rgba(36, 96, 172, 0.55); }
.chip.sm { padding: 4px 10px; font-size: 11px; }

.msg { display: flex; gap: 8px; }
.msg.user { flex-direction: row-reverse; }
.msg-avatar { flex: none; }
.msg-main { max-width: 82%; display: flex; flex-direction: column; gap: 4px; }
.msg.user .msg-main { align-items: flex-end; }
.msg-tag { font-size: 11px; color: #7fb4e8; }
.bubble {
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.msg.assistant .bubble { background: rgba(255, 255, 255, 0.07); color: #e6f1ff; border: 1px solid rgba(112, 176, 230, 0.25); border-bottom-left-radius: 2px; }
.msg.user .bubble { background: #1b7be6; color: #fff; border-bottom-right-radius: 2px; }
.breakdown { display: flex; flex-direction: column; gap: 4px; width: 100%; }
.bd-row { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: #cfe6ff; }
.bd-name { color: #9fc0ec; }
.bd-value { color: #46d8ff; }
.msg-sugs { display: flex; flex-wrap: wrap; gap: 6px; }
.msg-time { font-size: 10px; color: #7e97b5; }

.panel-foot {
  flex: none;
  border-top: 1px solid rgba(72, 140, 210, 0.3);
  padding: 10px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tabs { display: flex; gap: 8px; }
.tab {
  border: 1px solid rgba(112, 176, 230, 0.35);
  background: rgba(20, 56, 110, 0.35);
  color: #9fc0ec;
  border-radius: 8px;
  padding: 4px 12px;
  font-size: 12px;
  cursor: pointer;
}
.tab.active { background: #1b7be6; border-color: #1b7be6; color: #fff; }
.input-row { display: flex; gap: 8px; align-items: flex-end; }
.input {
  flex: 1;
  resize: none;
  border: 1px solid rgba(112, 176, 230, 0.35);
  border-radius: 10px;
  background: rgba(6, 18, 40, 0.7);
  color: #e6f1ff;
  padding: 8px 10px;
  font-size: 13px;
  line-height: 1.5;
  font-family: inherit;
}
.input::placeholder { color: #6f8aa8; }
.send {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: 1px solid rgba(112, 176, 230, 0.4);
  background: #1b7be6;
  color: #fff;
  font-size: 16px;
  cursor: pointer;
}
.send:disabled { opacity: 0.4; cursor: not-allowed; }
.quick { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; position: relative; }
.brief-btns { display: flex; flex-wrap: wrap; gap: 4px; }
.brief-btn {
  padding: 2px 8px; font-size: 11px; line-height: 18px; cursor: pointer;
  color: #9fdcff; background: rgba(23, 76, 116, 0.55);
  border: 1px solid rgba(90, 170, 225, 0.4); border-radius: 3px;
}
.brief-btn:hover { color: #e8f7ff; border-color: rgba(140, 210, 255, 0.75); }
.quick-label { font-size: 11px; color: #8fb0d8; flex: none; }
</style>
