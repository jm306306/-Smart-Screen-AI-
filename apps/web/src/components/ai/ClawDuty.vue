<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps<{
  tenantId: string;
  projectId: string;
  pageId: string;
}>();
defineEmits<{ (e: 'back'): void }>();
type Card = {
  componentId: string;
  label: string;
  snapshot: string;
  statDay?: string;
  stats: { latest: number | null; pending: number; unit: string };
  alert: boolean;
};
type Report = { summary: string; overlaps: string[]; cards: Card[] };
const report = ref<Report>();
const activeCard = ref<Card>();
type State = {
  canAnalyze: boolean;
  local: boolean;
  chatMode?: string;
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
const componentId = import.meta.env.VITE_CLAW_TREND_COMPONENT;
type Trend = {
  snapshot: string;
  canExplain: boolean;
  rows: {
    time: number;
    statDay?: string;
    value: number;
    alert: boolean;
    op: string;
    limit: number;
  }[];
  stats: { unit: string; metric: string };
};
const series = ref<Trend>();
const selected = ref(-1);
const focus = computed(() => series.value?.rows[selected.value]);
const count = ref(12);
const scale = computed(
  () =>
    Math.max(0, ...(series.value?.rows.map((r) => Math.abs(r.value)) || [])) ||
    1,
);
function pick(index: number) {
  selected.value = index;
  answer.value = question.value = error.value = '';
}
function clearTrend() {
  report.value = undefined;
  activeCard.value = undefined;
  series.value = undefined;
  pick(-1);
}
let active: AbortController | undefined;

let idleTimer: ReturnType<typeof setTimeout> | undefined;
function lock() {
  clearTimeout(idleTimer);
  active?.abort();
  active = undefined;
  clearTrend();
  snapshot.value = undefined;
  code.value = question.value = answer.value = error.value = '';
  busy.value = false;
}
onBeforeUnmount(lock);
watch(() => [props.tenantId, props.projectId, props.pageId], lock);
function submitQuestion() {
  if (
    !focus.value &&
    /分析整页|整页分析|分析.{0,6}(页面|大屏)|当前页面.{0,8}(情况|异常|报警)|哪些指标.{0,6}(异常|关注)/.test(
      question.value,
    )
  ) {
    if (snapshot.value?.canAnalyze && componentId) return request('page');
    answer.value = '当前页面尚未开放整页分析，请联系管理员配置页面指标。';
    return;
  }
  return request(focus.value ? 'point' : 'chat');
}
async function request(
  method: 'widget' | 'chat' | 'trend' | 'point' | 'page',
  useModel = false,
  card?: Card,
) {
  if (
    busy.value ||
    !code.value.trim() ||
    ((method === 'chat' || method === 'point') && !question.value.trim()) ||
    (method === 'point' && !focus.value)
  )
    return;
  if (
    useModel &&
    !window.confirm(
      '将问题、选中读数、前值与窗口统计发送到企业模型，可能计费。继续吗？',
    )
  )
    return;
  if (method === 'widget' || method === 'page' || (method === 'trend' && !card))
    clearTrend();
  if (method === 'trend' && card) {
    pick(-1);
    series.value = undefined;
    activeCard.value = card;
  }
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
        ...(method === 'page' ? { count: count.value } : {}),
        ...(method === 'chat' ? { question: question.value.trim() } : {}),
        ...(['point', 'trend'].includes(method)
          ? {
              componentId: activeCard.value?.componentId ?? componentId,
              count: count.value,
            }
          : {}),
        ...(method === 'point'
          ? {
              index: selected.value,
              snapshot: series.value?.snapshot,
              question: question.value.trim(),
              useModel,
            }
          : {}),
      }),
      signal: AbortSignal.any([current.signal, AbortSignal.timeout(60000)]),
    });
    if (active !== current) return;
    if ([401, 403].includes(response.status)) {
      lock();
      error.value = '授权无效或已过期，请核对当前页面和访问码。';
      return;
    }
    if (response.status === 409) {
      clearTrend();
      error.value = '数据已更新，请重新加载趋势并选择读数。';
      return;
    }
    if (!response.ok) throw Error();
    const data = await response.json();
    if (active !== current) return;
    if (method === 'widget' && Array.isArray(data?.alerts))
      snapshot.value = data;
    else if (method === 'page' && Array.isArray(data?.cards))
      report.value = data;
    else if (method === 'trend' && Array.isArray(data?.rows)) {
      if (card && card.snapshot !== data.snapshot) {
        clearTrend();
        error.value = '数据已更新，请重新分析整页。';
        return;
      }
      series.value = data;
      if (!data.rows.length) error.value = '暂无同口径读数。';
    } else if (
      method === 'point' &&
      data.snapshot === series.value?.snapshot &&
      typeof data.answer === 'string'
    ) {
      answer.value =
        data.answer +
        (data.explanation ? '\n模型解读 · ' + data.explanation : '');
    } else if (method === 'chat' && typeof data?.answer === 'string')
      answer.value = data.answer;
    else throw Error();
    clearTimeout(idleTimer);
    idleTimer = setTimeout(lock, 10 * 60 * 1000);
  } catch {
    if (active === current) {
      if (method === 'page') {
        clearTrend();
        error.value = '整页分析失败，请检查组件授权或重试。';
        return;
      }
      if (method === 'point' || method === 'trend') {
        clearTrend();
        error.value = '趋势查询失败，请重新加载。';
        return;
      }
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
      <p>
        请输入当前页面的岗位访问码。离开岗位、切换页面或十分钟未查询后需重新输入。
      </p>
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
        <b>{{ snapshot.agent }}</b><button
          :disabled="busy"
          @click="request('widget')"
        >
          刷新
        </button>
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
      <div v-if="componentId" class="analysis">
        <div class="line">
          <select
            v-model.number="count"
            aria-label="上报窗口"
            :disabled="busy"
            @change="clearTrend"
          >
            <option v-for="n in [6, 12, 24]" :key="n" :value="n">
              最近 {{ n }} 次
            </option>
          </select>
          <button :disabled="busy" @click="request('trend')">加载趋势</button>
        </div>
        <template v-if="snapshot.canAnalyze">
          <button class="overview" :disabled="busy" @click="request('page')">
            分析整页
          </button>
          <template v-if="report">
            <p>{{ report.summary }}</p>
            <button
              class="card"
              v-for="c in report.cards"
              :key="c.componentId"
              :disabled="busy || c.stats.latest === null"
              @click="request('trend', false, c)"
              :aria-pressed="activeCard?.componentId === c.componentId"
            >
              <strong>{{ c.label }}</strong> ·
              {{
                c.stats.latest === null
                  ? '暂无数据'
                  : c.stats.latest + c.stats.unit
              }}
              · 待确认 {{ c.stats.pending }}<br />
              {{ c.statDay || '未提供统计日' }} ·
              {{ c.alert ? '最近触发' : '查看趋势' }}
            </button>
            <p v-for="note in report.overlaps" :key="note">{{ note }}</p>
          </template>
        </template>
        <template v-if="series?.rows.length">
          <p>
            {{ activeCard?.label || series.stats.metric }} ·
            点击读数，橙色表示触发
          </p>
          <div class="bars">
            <button
              v-for="(r, i) in series.rows"
              :key="i"
              :disabled="busy"
              :aria-pressed="i === selected"
              :aria-label="'第' + (i + 1) + '笔 ' + r.value + series.stats.unit"
              :class="{ alert: r.alert }"
              @click="pick(i)"
            >
              <span>{{ r.value }}</span><i
                :style="{ height: 4 + (Math.abs(r.value) / scale) * 55 + 'px' }"
              ></i>
            </button>
          </div>
          <small>按接收顺序，柱高为绝对值，正负以数字为准</small>
          <div v-if="focus">
            <p>
              已选第 {{ selected + 1 }} 笔 · {{ focus.value
              }}{{ series.stats.unit }} ·
              {{
                focus.statDay ||
                new Date(focus.time).toLocaleString('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                })
              }}<br />当时条件 {{ focus.op }} {{ focus.limit
              }}{{ series.stats.unit }}
            </p>
            <button :disabled="busy" @click="pick(-1)">退出选点</button>
          </div>
        </template>
      </div>
      <p v-if="!focus">
        {{ snapshot.agent }} ·
        {{
          snapshot.local
            ? '本地查询，可问阈值、待确认数或变化'
            : snapshot.chatMode || '企业模型'
        }}。点选读数可切换到对应指标。
      </p>
      <form @submit.prevent="submitQuestion">
        <input
          v-model="question"
          @input="answer = ''"
          :disabled="busy"
          aria-label="询问岗位"
          :maxlength="focus ? 300 : 500"
          :placeholder="focus ? '与上一笔相比如何？' : '最近一次读数是多少？'"
        />
        <button :disabled="busy || !question.trim()">
          {{ focus ? '询问选中读数' : '询问岗位' }}
        </button>
        <button
          v-if="focus && series?.canExplain"
          type="button"
          :disabled="busy || !question.trim()"
          @click="request('point', true)"
        >
          模型解读选点
        </button>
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
.analysis {
  margin: 14px 0;
  padding: 12px;
  background: #102948;
  border-radius: 10px;
}
.bars {
  display: flex;
  align-items: end;
  gap: 6px;
  overflow: auto;
  padding: 5px;
}
.bars button {
  min-width: 36px;
  padding: 4px;
  font-size: 13px;
}
.bars i {
  display: block;
  background: #1abeb2;
  margin-top: 3px;
}
.bars button.alert i {
  background: #fba651;
}
.bars button[aria-pressed='true'] {
  outline: 2px solid #eafcff;
}
.analysis select {
  color: #eff9ff;
  background: #123b62;
  padding: 6px;
}
.card,
.overview {
  display: block;
  width: 100%;
  text-align: left;
  margin-top: 8px;
}
.overview {
  text-align: center;
  background: #115155;
}
.card[aria-pressed='true'] {
  border-color: #21d1be;
}
</style>
