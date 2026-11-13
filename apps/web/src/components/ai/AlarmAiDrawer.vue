<script setup lang="ts">
import { ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { fetchDiagnosis, recordTrace } from './ai-api';
import { ACTION_LABEL, STATUS_TEXT, type Diagnosis } from './ai-types';

/**
 * 单条报警 AI 研判抽屉（§23）：结论 / 根因 / 排查清单 / 影响面 / SOP / 相似案例 / 可执行动作。
 * 动作按钮只回传选中动作，二次确认与执行交给 AiActionConfirm。
 */
const props = defineProps<{
  visible: boolean;
  alarmId: string | null;
  tenantId: string;
}>();
const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'action', action: string): void;
}>();

const diagnosis = ref<Diagnosis | null>(null);
const loading = ref(false);
const error = ref('');

async function load(): Promise<void> {
  if (!props.alarmId) return;
  loading.value = true;
  error.value = '';
  diagnosis.value = null;
  try {
    const d = await fetchDiagnosis(props.alarmId, props.tenantId);
    diagnosis.value = d;
    void recordTrace({
      kind: 'diagnosis',
      context: { alarmId: props.alarmId, typeName: d.alarm.typeName ?? undefined },
      aiResult: d.conclusion.text,
      eventId: props.alarmId,
    });
  } catch (e) {
    error.value = `研判失败：${(e as Error).message}`;
    ElMessage.error(error.value);
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.visible, props.alarmId] as const,
  ([v, id]) => {
    if (v && id) void load();
  },
  { immediate: true },
);

function statusText(s: string): string {
  return STATUS_TEXT[s] ?? s;
}
</script>

<template>
  <el-drawer
    class="ai-diagnosis-drawer"
    :model-value="visible"
    direction="rtl"
    size="560px"
    :close-on-click-modal="false"
    @update:model-value="emit('close')"
  >
    <template #header>
      <div class="drawer-head">
        <span class="drawer-title">AI 研判 · 报警详情</span>
        <span v-if="diagnosis" class="drawer-id">{{ diagnosis.alarm.id }}</span>
      </div>
    </template>

    <div v-if="loading" class="state">研判中…</div>
    <div v-else-if="error" class="state error">{{ error }}</div>

    <div v-else-if="diagnosis" class="drawer-body">
      <!-- 基本信息 -->
      <section class="sec">
        <div class="sec-title">基本信息</div>
        <div class="info-grid">
          <div class="kv"><span>等级</span><b>{{ diagnosis.alarm.levelText }}</b></div>
          <div class="kv"><span>类型</span><b>{{ diagnosis.alarm.typeName ?? '—' }}</b></div>
          <div class="kv"><span>状态</span><b>{{ statusText(diagnosis.alarm.status) }}</b></div>
          <div class="kv"><span>发生时间</span><b>{{ diagnosis.alarm.occurTime ?? '—' }}</b></div>
          <div class="kv"><span>站点</span><b>{{ diagnosis.alarm.site ?? '—' }}</b></div>
          <div class="kv"><span>设备</span><b>{{ diagnosis.alarm.asset ?? '—' }}</b></div>
          <div class="kv wide"><span>测点</span><b>{{ diagnosis.alarm.point ?? '—' }}</b></div>
        </div>
        <div v-if="diagnosis.alarm.title" class="alarm-title">{{ diagnosis.alarm.title }}</div>
      </section>

      <!-- 研判结论 -->
      <section class="sec">
        <div class="sec-title">研判结论</div>
        <div class="conclusion">
          <span class="confidence" :class="{ low: diagnosis.conclusion.checklistOnly }">
            置信度 {{ diagnosis.conclusion.confidenceText }}
          </span>
          <p class="conclusion-text">{{ diagnosis.conclusion.text }}</p>
        </div>
        <ul v-if="diagnosis.conclusion.basis.length" class="basis">
          <li v-for="(b, i) in diagnosis.conclusion.basis" :key="i">{{ b }}</li>
        </ul>
      </section>

      <!-- 根因排查 -->
      <section v-if="diagnosis.rootCauses.length" class="sec">
        <div class="sec-title">根因排查</div>
        <div v-for="c in diagnosis.rootCauses" :key="c.cause" class="cause">
          <div class="cause-row">
            <span class="cause-name">{{ c.cause }}</span>
            <span class="cause-prob">{{ Math.round(c.probability * 100) }}%</span>
          </div>
          <div class="cause-bar"><i :style="{ width: `${Math.round(c.probability * 100)}%` }" /></div>
        </div>
      </section>

      <!-- 排查清单（证据不足时） -->
      <section v-if="diagnosis.checklist.length" class="sec">
        <div class="sec-title">排查清单</div>
        <div v-for="(c, i) in diagnosis.checklist" :key="i" class="check-row">
          <span class="check-item">{{ c.item }}</span>
          <span class="check-owner">{{ c.owner }}</span>
        </div>
      </section>

      <!-- 影响面 -->
      <section class="sec">
        <div class="sec-title">影响面</div>
        <p class="impact-summary">{{ diagnosis.impact.summary }}</p>
        <div v-if="diagnosis.impact.nodes.length" class="node-chips">
          <span v-for="n in diagnosis.impact.nodes" :key="n.id" class="node-chip">{{ n.name }}</span>
        </div>
      </section>

      <!-- 处置 SOP -->
      <section class="sec">
        <div class="sec-title">处置 SOP</div>
        <div class="sop-source">来源：{{ diagnosis.sop.source }}</div>
        <ol class="sop-steps">
          <li v-for="s in diagnosis.sop.steps" :key="s.step">
            <span class="sop-text">{{ s.text }}</span>
            <span class="sop-limit">{{ s.limit }}</span>
          </li>
        </ol>
      </section>

      <!-- 相似案例 -->
      <section v-if="diagnosis.similar.length" class="sec">
        <div class="sec-title">相似案例</div>
        <div v-for="s in diagnosis.similar" :key="s.id" class="similar-row">
          <div class="similar-main">
            <span class="similar-id">{{ s.id }}</span>
            <span class="similar-title">{{ s.title ?? s.resolution }}</span>
          </div>
          <span class="similar-resolution">{{ s.resolution }}</span>
        </div>
      </section>

      <!-- 可执行动作 -->
      <section class="sec">
        <div class="sec-title">可执行动作</div>
        <div v-if="diagnosis.actions.length" class="actions">
          <button
            v-for="a in diagnosis.actions"
            :key="a.action"
            class="action-btn"
            :class="{ approval: a.requiresApproval }"
            @click="emit('action', a.action)"
          >
            {{ ACTION_LABEL[a.action] ?? a.action }}
          </button>
        </div>
        <div v-if="diagnosis.forbidden.length" class="forbidden">
          控制类动作（{{ diagnosis.forbidden.map((f) => f.action).join('、') }}）必须走操作票审批，AI 不直连现场设备。
        </div>
      </section>

      <div class="disclaimer">{{ diagnosis.disclaimer }}</div>
    </div>
  </el-drawer>
</template>

<style scoped>
.drawer-head { display: flex; align-items: center; gap: 10px; }
.drawer-title { font-size: 15px; font-weight: 700; color: #e8f6ff; }
.drawer-id { font-size: 12px; color: #8fb0d8; }
.state { padding: 40px 20px; text-align: center; color: #8fb0d8; }
.state.error { color: #f08a84; }

.drawer-body { display: flex; flex-direction: column; gap: 18px; padding-bottom: 24px; }
.sec { display: flex; flex-direction: column; gap: 10px; }
.sec-title {
  font-size: 13px;
  font-weight: 700;
  color: #bde3ff;
  letter-spacing: 0.5px;
  padding-left: 10px;
  border-left: 3px solid #46d8ff;
}

.info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 14px; }
.kv { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.kv.wide { grid-column: 1 / -1; }
.kv span { font-size: 11px; color: #8fb0d8; }
.kv b { font-size: 13px; color: #e6f1ff; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.alarm-title { margin-top: 4px; font-size: 12px; color: #9fc0ec; line-height: 1.6; }

.conclusion { display: flex; flex-direction: column; gap: 8px; }
.confidence {
  align-self: flex-start;
  font-size: 11px;
  color: #4ad991;
  background: rgba(74, 217, 145, 0.14);
  border: 1px solid rgba(74, 217, 145, 0.3);
  border-radius: 10px;
  padding: 2px 10px;
}
.confidence.low { color: #facc15; background: rgba(250, 204, 21, 0.12); border-color: rgba(250, 204, 21, 0.3); }
.conclusion-text { font-size: 13px; line-height: 1.7; color: #e6f1ff; }
.basis { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
.basis li { font-size: 12px; color: #9fc0ec; line-height: 1.6; }

.cause { display: flex; flex-direction: column; gap: 5px; }
.cause-row { display: flex; justify-content: space-between; font-size: 12px; }
.cause-name { color: #cfe6ff; }
.cause-prob { color: #46d8ff; }
.cause-bar { height: 6px; border-radius: 3px; background: rgba(112, 176, 230, 0.18); overflow: hidden; }
.cause-bar i { display: block; height: 100%; border-radius: 3px; background: linear-gradient(90deg, #1b7be6, #46d8ff); }

.check-row { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
.check-item { color: #cfe6ff; line-height: 1.6; }
.check-owner { flex: none; color: #8fb0d8; }

.impact-summary { font-size: 12px; color: #cfe6ff; line-height: 1.6; }
.node-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.node-chip { font-size: 11px; color: #9fc0ec; background: rgba(30, 80, 140, 0.3); border: 1px solid rgba(112, 176, 230, 0.25); border-radius: 8px; padding: 2px 8px; }

.sop-source { font-size: 11px; color: #8fb0d8; }
.sop-steps { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 8px; }
.sop-steps li { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; }
.sop-text { color: #cfe6ff; line-height: 1.6; }
.sop-limit { flex: none; color: #46d8ff; font-size: 11px; }

.similar-row { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-bottom: 1px solid rgba(112, 176, 230, 0.12); }
.similar-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.similar-id { font-size: 11px; color: #8fb0d8; }
.similar-title { font-size: 12px; color: #cfe6ff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.similar-resolution { flex: none; font-size: 11px; color: #9fc0ec; }

.actions { display: flex; flex-wrap: wrap; gap: 8px; }
.action-btn {
  border: 1px solid rgba(112, 176, 230, 0.4);
  background: rgba(30, 80, 140, 0.35);
  color: #cfe6ff;
  border-radius: 8px;
  padding: 6px 14px;
  font-size: 12px;
  cursor: pointer;
}
.action-btn.approval { border-color: rgba(250, 204, 21, 0.45); color: #facc15; }
.action-btn:hover { background: rgba(36, 96, 172, 0.6); }
.forbidden { font-size: 11px; color: #8fb0d8; line-height: 1.6; }
.disclaimer { font-size: 11px; color: #7e97b5; line-height: 1.6; border-top: 1px solid rgba(112, 176, 230, 0.15); padding-top: 10px; }
</style>

<!-- 抽屉挂载到 body，暗色主题需走全局选择器（与既有 bjgd 弹窗一致） -->
<style lang="scss">
.ai-diagnosis-drawer.el-drawer {
  background: linear-gradient(180deg, #0a1f4a 0%, #05122e 100%);
  border-left: 1px solid rgb(110 166 255 / 55%);
  box-shadow: -8px 0 32px rgb(0 0 0 / 45%);
}
.ai-diagnosis-drawer .el-drawer__header {
  margin-bottom: 0;
  padding: 16px 20px;
  border-bottom: 1px solid rgb(0 225 252 / 25%);
  color: #e8f0ff;
}
.ai-diagnosis-drawer .el-drawer__body {
  background: transparent;
  color: #e6f1ff;
}
.ai-diagnosis-drawer .el-drawer__close-btn {
  color: #9ec5ff;
}
</style>
