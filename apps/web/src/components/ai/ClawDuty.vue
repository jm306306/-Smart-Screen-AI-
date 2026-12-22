<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';

const props = defineProps<{
  tenantId: string;
  projectId: string;
  pageId: string;
}>();
defineEmits<{ (e: 'back'): void }>();
type State = {
  agent: string;
  total: number;
  alerts: {
    statDay?: string;
    time: number;
    value: number;
    unit: string;
    op: string;
    limit: number;
  }[];
};
const snapshot = ref<State>();
const code = ref('');
const question = ref('');
const answer = ref('');
const error = ref('');
const busy = ref(false);
let active: AbortController | undefined;

let idleTimer: ReturnType<typeof setTimeout> | undefined;
function lock() {
  clearTimeout(idleTimer);
  active?.abort();
  active = undefined;
  snapshot.value = undefined;
  code.value = question.value = answer.value = error.value = '';
  busy.value = false;
}
onBeforeUnmount(lock);
async function request(method: 'widget' | 'chat') {
  if (
    busy.value ||
    !code.value.trim() ||
    (method === 'chat' && !question.value.trim())
  )
    return;
  const current = new AbortController();
  active = current;
  busy.value = true;
  answer.value = error.value = '';
  try {
    const response = await fetch('/api/v1/claw/' + method, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Screen-Key': code.value.trim(),
      },
      body: JSON.stringify({
        tenantId: props.tenantId,
        projectId: props.projectId,
        pageId: props.pageId,
        ...(method === 'chat' ? { question: question.value.trim() } : {}),
      }),
      signal: AbortSignal.any([current.signal, AbortSignal.timeout(60000)]),
    });
    if (active !== current) return;
    if ([401, 403].includes(response.status)) {
      lock();
      error.value = '授权无效或已过期，请核对当前页面和访问码。';
      return;
    }
    if (!response.ok) throw Error();
    const data = await response.json();
    if (active !== current) return;
    if (method === 'widget' && Array.isArray(data?.alerts))
      snapshot.value = data;
    else if (method === 'chat' && typeof data?.answer === 'string')
      answer.value = data.answer;
    else throw Error();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(lock, 10 * 60 * 1000);
  } catch {
    if (active === current) {
      snapshot.value = undefined;
      error.value = '岗位暂不可用，请重新连接或返回原助手。';
    }
  } finally {
    if (active === current) {
      busy.value = false;
      active = undefined;
    }
  }
}
</script>

<template>
  <section class="duty">
    <div class="line">
      <button @click="$emit('back')">‹ 返回助手</button
      ><strong>岗位提醒</strong>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <form v-if="!snapshot" @submit.prevent="request('widget')">
      <p>请输入当前页面的岗位访问码。离开岗位、切换页面或十分钟未查询后需重新输入。</p>
      <input
        v-model="code"
        autocomplete="off"
        type="password"
        aria-label="岗位访问码"
        placeholder="岗位访问码"
        :disabled="busy"
        maxlength="64"
      />
      <button :disabled="busy || !code.trim()">连接岗位</button>
    </form>
    <template v-else>
      <div class="line">
        <b>{{ snapshot.agent }}</b
        ><button :disabled="busy" @click="request('widget')">刷新</button>
      </div>
      <p>待确认 {{ snapshot.total }} 条 · 最近三笔</p>
      <article v-for="(x, i) in snapshot.alerts" :key="i">
        {{
          x.statDay
            ? '统计日 ' + x.statDay
            : new Date(x.time).toLocaleString('zh-CN', {
                timeZone: 'Asia/Shanghai',
              })
        }}
        <br />读数 {{ x.value }}{{ x.unit }} · 规则 {{ x.op }} {{ x.limit
        }}{{ x.unit }}
      </article>
      <p>这里显示岗位阈值提醒。原始报警请在业务系统中处置。</p>
      <form @submit.prevent="request('chat')">
        <input
          v-model="question"
          :disabled="busy"
          aria-label="询问岗位"
          maxlength="500"
          placeholder="最近一次读数是多少？"
        />
        <button :disabled="busy || !question.trim()">询问岗位</button>
      </form>
      <p aria-live="polite">{{ answer }}</p>
      <button @click="lock">断开岗位</button>
    </template>
    <p v-if="busy">正在查询…</p>
  </section>
</template>
<style scoped>
.duty {
  overflow: auto;
  padding: 16px;
  color: #e3f2ff;
  font-size: 14px;
  line-height: 1.6;
  overflow-wrap: anywhere;
}
.line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
button,
input {
  font: inherit;
  border-radius: 6px;
  border: 1px solid #4380a9;
  padding: 6px 12px;
  color: inherit;
  background: #123b62;
}
button {
  cursor: pointer;
}
button:disabled {
  opacity: 0.55;
}
input {
  width: 100%;
  box-sizing: border-box;
  margin-bottom: 10px;
  background: #102747;
}
article {
  border-left: 3px solid #fcb56b;
  background: #173253;
  padding: 8px 12px;
  margin: 6px 0;
}
p {
  white-space: pre-wrap;
  color: #b9d9f4;
}
</style>
