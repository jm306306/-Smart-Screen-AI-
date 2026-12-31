<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { operationApi, type LabOperation, type OperationKind } from './lims-api';
import { getBootstrap } from './admin-api';

const props = defineProps<{
  kind: OperationKind; target: string; title: string; status?: string; issued?: number; unit?: string;
}>();
const emit = defineEmits<{ close: []; saved: [] }>();
const labels: Record<string,string> = {
  use:'使用登记', repair:'送修', restore:'维修完成', calibrate:'校准登记', verify:'期间核查',
  return:'退库', correct:'提交整改', close:'复核通过并关闭', reject:'退回整改',
};
const dialog = ref<HTMLDialogElement>();
const history = ref<LabOperation[]>([]);
const actions = ref<string[]>([]);
const action = ref('');
const error = ref('');
const busy = ref(false);
const loading = ref(true);
const note = ref('');
const due = ref('');
const org = ref('');
const qty = ref<number>();
const max = computed(() => Math.round(((props.issued ?? 0) - history.value.reduce((n,h)=>n+(h.qty ?? 0),0))*1000)/1000);
onMounted(async () => {
  dialog.value?.showModal();
  try {
    const [{user}, logs] = await Promise.all([getBootstrap(),operationApi.list(props.kind,props.target)]);
    history.value = logs;
    const can = (p:string) => user.role === 'admin' || user.perms.includes(p);
    if (props.kind === 'alarms') {
      const stage = logs[0]?.action;
      if (!stage || stage === 'reject') actions.value = ['correct'];
      if (stage === 'correct' && can('lims:env:config')) actions.value = ['close','reject'];
    } else if (can('lims:resource:update')) {
      if (props.kind === 'returns') {
        if (max.value > 0) actions.value = ['return'];
      } else if (props.status !== '报废') {
        actions.value = props.status === '维修' ? ['restore'] : ['repair'];
        if (props.status === '在用') actions.value.unshift('use');
        actions.value.push('calibrate','verify');
      }
    }
    action.value = actions.value[0] || '';
  } catch (e) { error.value = (e as Error).message; }
  finally { loading.value = false; }
});
async function save() {
  if (busy.value || !action.value) return;
  busy.value = true;
  error.value = '';
  try {
    await operationApi.add(props.kind, props.target, {
      version:history.value[0]?.id ?? '', action:action.value, note:note.value,
      due:due.value, org:org.value, qty:qty.value,
    });
    emit('saved');
    emit('close');
  } catch (e) { error.value = (e as Error).message; }
  finally { busy.value = false; }
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="op-title" @cancel.prevent="!busy && emit('close')">
    <header><h3 id="op-title">{{ title }}</h3><button type="button" aria-label="关闭" :disabled="busy" @click="emit('close')">×</button></header>
    <div class="body">
      <p v-if="loading">正在读取履历…</p>
      <form v-else-if="action" id="op-form" @submit.prevent="save">
        <label>操作<select v-model="action"><option v-for="a in actions" :key="a" :value="a">{{ labels[a] }}</option></select></label>
        <label v-if="action === 'return'">退库数量（可退 {{ max }} {{ unit }}）<input v-model.number="qty" required type="number" min="0.001" step="0.001" :max="max"></label>
        <label v-if="action === 'calibrate'">校准机构<input v-model.trim="org" required maxlength="100"></label>
        <label v-if="['calibrate','verify'].includes(action)">下次到期日<input v-model="due" required type="date"></label>
        <p v-if="action === 'close'">请先在原点位录入合格的复测读数，由整改人以外的人员复核。</p>
        <label>{{ action === 'correct' ? '原因、影响范围与整改措施' : '操作说明' }}
          <textarea v-model.trim="note" required maxlength="500" rows="3" placeholder="填写本次操作依据及结果"></textarea>
        </label>
      </form>
      <p v-if="error" role="alert">{{ error }}</p>
      <h4>操作履历</h4>
      <p v-if="!history.length && !loading">暂无操作记录</p>
      <article v-for="h in history" :key="h.id">
        <b>{{ labels[h.action] }} {{ h.qty ? h.qty + ' ' + unit : '' }}</b>
        <small>{{ h.actor }} · {{ h.at }}</small>
        <div>{{ h.note }}</div><small>{{ h.evidence }}</small>
      </article>
    </div>
    <footer>
      <button type="button" :disabled="busy" @click="emit('close')">关闭</button>
      <button v-if="action" form="op-form" type="submit" class="primary" :disabled="busy">{{ busy ? '提交中…' : labels[action] }}</button>
    </footer>
  </dialog>
</template>

<style scoped>
dialog { color-scheme:light; width:min(500px,94vw); max-height:88vh; background:#fff; color:#0f172a; border:0; border-radius:14px; padding:0; margin:auto; box-shadow:0 16px 60px #0f172a33; font-size:14px; }
dialog[open]{display:flex;flex-direction:column}
dialog::backdrop{background:#0f172a66}
header,footer{display:flex;align-items:center;gap:10px;padding:14px 20px;border-bottom:1px solid #e2e8f0}
h3{margin:0;flex:1;font-size:16px} h4{margin:22px 0 10px}
footer{justify-content:flex-end;border-top:1px solid #e2e8f0;border-bottom:0}
.body{padding:16px 20px;overflow:auto;overflow-wrap:anywhere}
form,label{display:grid;gap:8px} form{gap:14px}
input,select,textarea,button{box-sizing:border-box;font:inherit;color:#334155;background:white;border:1px solid #cbd5e1;border-radius:8px;padding:8px 12px;min-width:0}
button{cursor:pointer}button.primary{color:white;background:#1d4ed8;border-color:#1d4ed8}button:disabled{opacity:.6}
article{padding:10px 0;border-top:1px solid #e2e8f0;line-height:1.7}article b{color:#1d4ed8;margin-right:10px}
small,p{color:#475569;font-size:13px;margin:0}p[role=alert]{color:#b91c1c;margin-top:10px}
</style>
