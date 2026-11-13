<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { runAction, type ActionPayload } from './ai-api';
import { ACTION_LABEL } from './ai-types';

/**
 * 受控动作二次确认（§23 处置闭环）：
 * 确认 / 关闭 / 搁置 / 标误报 / 派单 执行前必须填执行人与原因；
 * 控制类动作（开关阀等）不在此弹窗，必须走操作票。
 */
const props = defineProps<{
  visible: boolean;
  alarmId: string | null;
  action: string;
  tenantId: string;
}>();
const emit = defineEmits<{ (e: 'close'): void; (e: 'done', result: unknown): void }>();

const actor = ref('值班员');
const reason = ref('');
const assignee = ref('');
const approver = ref('');
const submitting = ref(false);
const ticketNote = ref('');

const needReason = computed(() => props.action !== 'ack');
const needAssignee = computed(() => props.action === 'assign');
const needApproval = computed(() => props.action === 'close' || props.action === 'mark_false');

watch(
  () => props.visible,
  (v) => {
    if (v) {
      actor.value = '值班员';
      reason.value = '';
      assignee.value = '';
      approver.value = '';
      submitting.value = false;
      ticketNote.value = '';
    }
  },
);

async function confirm(): Promise<void> {
  if (!props.alarmId || submitting.value) return;
  if (!actor.value.trim()) {
    ElMessage.warning('请填写执行人（审计要求）');
    return;
  }
  if (needReason && !reason.value.trim()) {
    ElMessage.warning('请填写处置原因');
    return;
  }
  if (needAssignee && !assignee.value.trim()) {
    ElMessage.warning('派单需填写接收人');
    return;
  }
  submitting.value = true;
  ticketNote.value = '';
  const payload: ActionPayload = {
    action: props.action,
    actor: actor.value.trim(),
    actorType: 'human',
    reason: reason.value.trim() || undefined,
    approver: approver.value.trim() || undefined,
    assignee: assignee.value.trim() || undefined,
  };
  try {
    const result = await runAction(props.alarmId, payload);
    ElMessage.success(`${ACTION_LABEL[props.action] ?? props.action}已执行，已记入审计日志`);
    emit('done', result);
    emit('close');
  } catch (e) {
    const err = e as { response?: { data?: { message?: string; requires_operation_ticket?: boolean } } };
    const data = err?.response?.data;
    ticketNote.value = data?.requires_operation_ticket
      ? '该动作属于控制类，必须走操作票审批，AI 不直连 PLC/RTU/DCS。'
      : '';
    ElMessage.error(data?.message ?? `执行失败：${(e as Error).message}`);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <el-dialog
    class="ai-action-dialog"
    :model-value="visible"
    :title="`${ACTION_LABEL[action] ?? action} · 二次确认`"
    width="440px"
    :close-on-click-modal="false"
    @update:model-value="emit('close')"
  >
    <div class="confirm-body">
      <div class="row">
        <label>执行人 *</label>
        <el-input v-model="actor" placeholder="值班员" />
      </div>
      <div v-if="needAssignee" class="row">
        <label>接收人 *</label>
        <el-input v-model="assignee" placeholder="工单接收人" />
      </div>
      <div v-if="needReason" class="row">
        <label>处置原因 *</label>
        <el-input v-model="reason" type="textarea" :rows="3" placeholder="填写处置依据 / 现场情况" />
      </div>
      <div v-if="needApproval" class="row">
        <label>复核人</label>
        <el-input v-model="approver" placeholder="关闭 / 标误报建议双人复核" />
      </div>
      <div v-if="ticketNote" class="ticket-note">⚠️ {{ ticketNote }}</div>
      <div class="hint">动作执行后进入 10 分钟回滚窗口；审计日志记录执行人、原因与时间。</div>
    </div>
    <template #footer>
      <el-button @click="emit('close')">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="void confirm()">确认执行</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.confirm-body { display: flex; flex-direction: column; gap: 14px; }
.row { display: flex; flex-direction: column; gap: 6px; }
.row label { font-size: 12px; color: #8fb0d8; }
.ticket-note {
  border: 1px solid rgba(240, 72, 62, 0.4);
  background: rgba(240, 72, 62, 0.1);
  color: #f08a84;
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.6;
}
.hint { font-size: 11px; color: #7e97b5; line-height: 1.6; }
</style>

<!-- 弹窗挂载到 body，暗色主题走全局选择器 -->
<style lang="scss">
.ai-action-dialog.el-dialog {
  background: linear-gradient(180deg, #0a1f4a 0%, #05122e 100%);
  border: 1px solid rgb(110 166 255 / 55%);
  box-shadow: 0 8px 32px rgb(0 0 0 / 45%);
}
.ai-action-dialog .el-dialog__title { color: #e8f0ff; }
.ai-action-dialog .el-dialog__headerbtn .el-dialog__close { color: #9ec5ff; }
.ai-action-dialog .el-dialog__body { color: #e6f1ff; }
.ai-action-dialog .el-input__wrapper {
  background: rgba(6, 18, 40, 0.7);
  box-shadow: 0 0 0 1px rgba(112, 176, 230, 0.35) inset;
}
.ai-action-dialog .el-input__inner { color: #e6f1ff; }
</style>
