<script setup lang="ts">
/**
 * 互联网医院 · 患者端 ↔ 大屏 实时联动演示
 * 左：模拟患者端动作（真实 POST /api/medical/events）
 * 右：轮询 /api/medical/live 的实时指标与事件流
 */
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { emitMedicalEvent } from './live';

interface LiveEvent {
  id: number;
  type: string;
  text: string;
  patient: string;
  dept: string;
  at: string;
}
interface Counter {
  label: string;
  value: string;
  unit: string;
}

const counters = ref<Counter[]>([]);
const events = ref<LiveEvent[]>([]);
const updatedAt = ref('--:--');
const totals = ref<Record<string, number>>({});
const flash = ref(false);
let timer: number | undefined;

const TYPE_TEXT: Record<string, string> = {
  register: '预约挂号',
  consult: '在线问诊',
  report: '报告解读',
  triage: '智能导诊',
  pay: '诊间支付',
};

const actions = [
  { type: 'register' as const, label: '预约挂号', desc: '选号源 → 费用确认 → 就诊码', icon: 'mdi:calendar-check-outline' },
  { type: 'consult' as const, label: '在线问诊', desc: 'AI 预问诊摘要 → 医生接诊', icon: 'mdi:chat-processing-outline' },
  { type: 'report' as const, label: '报告解读', desc: '异常项释义 → 复查建议', icon: 'mdi:file-search-outline' },
  { type: 'triage' as const, label: '智能导诊', desc: '症状描述 → 推荐科室', icon: 'mdi:stethoscope' },
];

async function pull() {
  try {
    const r = await fetch('/api/medical/live', { headers: { Accept: 'application/json' } });
    const j = await r.json();
    const d = j?.data ?? {};
    counters.value = d.counters ?? [];
    events.value = d.events ?? [];
    totals.value = d.totals ?? {};
    updatedAt.value = d.updatedAt ?? '--:--';
  } catch {
    /* 忽略轮询失败 */
  }
}

function act(a: (typeof actions)[number]) {
  emitMedicalEvent(a.type, { patient: '演示用户', dept: '心血管内科', detail: `患者端 · ${a.label}` });
  flash.value = true;
  setTimeout(() => (flash.value = false), 600);
  setTimeout(pull, 220);
}

onMounted(() => {
  pull();
  timer = window.setInterval(pull, 1500);
});
onBeforeUnmount(() => window.clearInterval(timer));
</script>

<template>
  <div class="lv-page">
    <header class="lv-head">
      <div class="lv-title">
        <span class="lv-logo"><SvgIcon icon="mdi:hospital-building" :size="20" color="#57E3C6" /></span>
        <div>
          <b>互联网医院 · 患者端 ↔ 大屏 实时联动</b>
          <small>一次患者操作，立刻反映到运营大屏的指标与事件流</small>
        </div>
      </div>
      <div class="lv-live">
        <i :class="{ beat: flash }"></i>
        <span>实时 · {{ updatedAt }}</span>
      </div>
    </header>

    <div class="lv-body">
      <section class="lv-left">
        <div class="lv-sec"><b>患者端动作</b><small>点击即触发</small></div>
        <button v-for="a in actions" :key="a.type" class="lv-act" @click="act(a)">
          <span class="lv-act-icon"><SvgIcon :icon="a.icon" :size="20" color="#57E3C6" /></span>
          <span class="lv-act-text">
            <b>{{ a.label }}</b>
            <small>{{ a.desc }}</small>
          </span>
          <SvgIcon icon="mdi:arrow-right" :size="16" color="#3d5c6d" />
        </button>
        <div class="lv-chain">
          <div class="lv-chain-step"><span>1</span><b>患者端动作</b><small>挂号 / 问诊 / 报告 / 导诊</small></div>
          <div class="lv-chain-step"><span>2</span><b>事件总线</b><small>/api/medical/events</small></div>
          <div class="lv-chain-step"><span>3</span><b>大屏更新</b><small>指标 + 事件流（1.5s）</small></div>
        </div>

        <div class="lv-hint">
          <SvgIcon icon="mdi:link-variant" :size="14" color="#57E3C6" />
          <span>每个动作都会写入 <code>POST /api/medical/events</code>，右侧按 1.5 秒轮询 <code>GET /api/medical/live</code>。</span>
        </div>
      </section>

      <section class="lv-right">
        <div class="lv-counters">
          <div v-for="(c, i) in counters" :key="c.label" class="lv-counter" :class="`t${i}`">
            <small>{{ c.label }}</small>
            <div><b>{{ c.value }}</b><em>{{ c.unit }}</em></div>
          </div>
        </div>

        <div class="lv-feed">
          <div class="lv-sec"><b>实时事件流</b><small>最近 12 条</small></div>
          <div class="lv-feed-head">
            <span>时间</span><span>患者</span><span>科室</span><span>动作</span><span>详情</span>
          </div>
          <TransitionGroup name="row">
            <div v-for="e in events" :key="e.id" class="lv-row">
              <span class="lv-time">{{ e.at }}</span>
              <span>{{ e.patient }}</span>
              <span class="lv-dept">{{ e.dept }}</span>
              <span class="lv-type" :class="e.type">{{ TYPE_TEXT[e.type] ?? e.type }}</span>
              <span class="lv-detail">{{ e.text }}</span>
            </div>
          </TransitionGroup>
          <div v-if="!events.length" class="lv-empty">等待患者端动作…</div>
        </div>

        <div class="lv-totals">
          <div><small>累计挂号</small><b>{{ (totals.register ?? 0).toLocaleString('zh-CN') }}</b></div>
          <div><small>导诊次数</small><b>{{ (totals.triage ?? 0).toLocaleString('zh-CN') }}</b></div>
          <div><small>待接诊</small><b>{{ totals.queue ?? 0 }}</b></div>
          <div><small>AI 解读</small><b>{{ (totals.aiRead ?? 0).toLocaleString('zh-CN') }}</b></div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.lv-page {
  min-height: 100vh; width: 100%;
  background: radial-gradient(900px 600px at 12% -8%, rgba(23, 96, 106, 0.42), transparent 62%),
    radial-gradient(800px 520px at 88% 4%, rgba(20, 70, 120, 0.3), transparent 60%), #06121e;
  color: #d8e9ef;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  padding: 24px 32px 28px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}
.lv-head { display: flex; align-items: center; justify-content: space-between; padding-bottom: 18px; border-bottom: 1px solid rgba(87, 227, 198, 0.14); }
.lv-title { display: flex; align-items: center; gap: 12px; }
.lv-logo {
  width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center;
  background: rgba(87, 227, 198, 0.1); border: 1px solid rgba(87, 227, 198, 0.28);
}
.lv-title b { font-size: 20px; letter-spacing: 0.6px; color: #eaf7f4; }
.lv-title small { display: block; font-size: 12px; color: #7d9aa6; margin-top: 3px; }
.lv-live { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #7fd8c8; }
.lv-live i { width: 7px; height: 7px; border-radius: 50%; background: #57e3c6; box-shadow: 0 0 0 rgba(87, 227, 198, 0.6); transition: 0.2s; }
.lv-live i.beat { transform: scale(1.8); box-shadow: 0 0 16px rgba(87, 227, 198, 0.85); }

.lv-body { display: grid; grid-template-columns: 400px 1fr; gap: 22px; margin-top: 22px; flex: 1; min-height: 0; height: calc(100vh - 132px); }
.lv-left {
  background: rgba(9, 26, 38, 0.72); border: 1px solid rgba(87, 227, 198, 0.12);
  border-radius: 14px; padding: 18px;
}
.lv-sec { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 12px; }
.lv-sec b { font-size: 14px; color: #cfeee7; }
.lv-sec small { font-size: 11px; color: #6c8794; }

.lv-act {
  width: 100%; display: flex; align-items: center; gap: 12px; text-align: left;
  background: rgba(12, 34, 48, 0.9); border: 1px solid rgba(120, 220, 210, 0.14);
  border-radius: 11px; padding: 12px; margin-bottom: 10px; cursor: pointer;
  color: inherit; font-family: inherit; transition: border-color 0.2s, transform 0.12s;
}
.lv-act:hover { border-color: rgba(87, 227, 198, 0.45); transform: translateY(-1px); }
.lv-act-icon {
  width: 34px; height: 34px; border-radius: 9px; flex: none;
  background: rgba(87, 227, 198, 0.09); border: 1px solid rgba(87, 227, 198, 0.18);
  display: flex; align-items: center; justify-content: center;
}
.lv-act-text { flex: 1; display: flex; flex-direction: column; gap: 3px; }
.lv-act-text b { font-size: 13.5px; color: #e6f6f2; }
.lv-act-text small { font-size: 11px; color: #7897a4; }
.lv-chain { margin-top: 16px; display: flex; flex-direction: column; gap: 0; }
.lv-chain-step { display: flex; align-items: center; gap: 9px; padding: 9px 2px; position: relative; }
.lv-chain-step span { width: 18px; height: 18px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center; font-size: 10px; color: #0b3a34; background: #57e3c6; }
.lv-chain-step b { font-size: 12px; color: #cfe9e3; font-weight: 500; }
.lv-chain-step small { font-size: 10.5px; color: #6f8b98; margin-left: auto; }
.lv-hint { display: flex; gap: 6px; align-items: flex-start; font-size: 11px; line-height: 1.75; color: #6f8b98; margin-top: 8px; }
.lv-hint span { flex: 1; min-width: 0; white-space: normal; word-break: break-word; }
.lv-hint code { color: #9fe4d6; background: rgba(87, 227, 198, 0.08); padding: 1px 5px; border-radius: 4px; }

.lv-right { display: flex; flex-direction: column; gap: 16px; }
.lv-counters { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.lv-counter {
  background: linear-gradient(180deg, rgba(13, 40, 55, 0.95), rgba(9, 26, 38, 0.85));
  border: 1px solid rgba(87, 227, 198, 0.14); border-radius: 12px; padding: 14px 16px;
  position: relative; overflow: hidden;
}
.lv-counter::after {
  content: ''; position: absolute; left: 0; top: 0; width: 3px; height: 100%;
  background: linear-gradient(180deg, #57e3c6, rgba(87, 227, 198, 0.1));
}
.lv-counter small { font-size: 11.5px; color: #7d9aa6; }
.lv-counter div { display: flex; align-items: baseline; gap: 6px; margin-top: 8px; }
.lv-counter b { font-size: 30px; line-height: 1; color: #eafaf6; font-variant-numeric: tabular-nums; }
.lv-counter em { font-style: normal; font-size: 11px; color: #6c8794; }

.lv-feed {
  flex: 1; min-height: 0; overflow-y: auto; background: rgba(9, 26, 38, 0.72); border: 1px solid rgba(87, 227, 198, 0.12);
  border-radius: 14px; padding: 18px; min-height: 320px;
}
.lv-feed-head, .lv-row {
  display: grid; grid-template-columns: 68px 92px 130px 100px 1fr; gap: 8px; align-items: center;
  font-size: 12px;
}
.lv-feed-head { color: #5f7d8a; padding: 6px 8px; border-bottom: 1px solid rgba(87, 227, 198, 0.1); }
.lv-row { padding: 9px 8px; border-bottom: 1px solid rgba(87, 227, 198, 0.06); color: #c7dde4; }
.lv-time { color: #7f9dab; font-variant-numeric: tabular-nums; }
.lv-dept { color: #93b3bf; }
.lv-type { justify-self: start; font-size: 10.5px; padding: 2px 7px; border-radius: 6px; }
.lv-type.register { color: #6fd8cd; background: rgba(87, 227, 198, 0.1); }
.lv-type.consult { color: #7fb2ff; background: rgba(90, 150, 255, 0.12); }
.lv-type.report { color: #f0c987; background: rgba(240, 201, 135, 0.1); }
.lv-type.triage { color: #c7a7ff; background: rgba(170, 130, 255, 0.12); }
.lv-type.pay { color: #9fe0a8; background: rgba(120, 220, 140, 0.1); }
.lv-detail { color: #a9c2cb; }
.lv-empty { text-align: center; color: #5f7d8a; font-size: 12px; padding: 40px 0; }

.row-enter-active { transition: all 0.35s ease; }
.row-enter-from { opacity: 0; transform: translateY(-8px); background: rgba(87, 227, 198, 0.08); }

.lv-totals { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
.lv-totals div {
  background: rgba(9, 26, 38, 0.6); border: 1px solid rgba(87, 227, 198, 0.1);
  border-radius: 10px; padding: 10px 14px; display: flex; align-items: baseline; justify-content: space-between;
}
.lv-totals small { font-size: 11px; color: #6f8b98; }
.lv-totals b { font-size: 15px; color: #9fe4d6; font-variant-numeric: tabular-nums; }
</style>
