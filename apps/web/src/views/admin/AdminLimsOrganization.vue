<template>
  <div class="org-page">
    <header class="head">
      <div><div class="eyebrow">LAB / ORGANIZATION</div><h2>组织架构</h2><p>维护实验室部门、岗位与职责。人员档案关联部门和岗位后，检测能力与资质仍独立校验。</p></div>
      <button class="btn primary" @click="openCreate">{{ tab==='departments'?'＋ 新建部门':'＋ 新建岗位' }}</button>
    </header>
    <div class="summary">
      <div><small>部门</small><b>{{ data.summary.departments }}</b></div>
      <div><small>岗位</small><b>{{ data.summary.positions }}</b></div>
      <div><small>启用部门</small><b>{{ data.summary.enabledDepartments }}</b></div>
      <div><small>启用岗位</small><b>{{ data.summary.enabledPositions }}</b></div>
    </div>
    <nav class="tabs">
      <button :class="{active:tab==='departments'}" @click="tab='departments'">部门管理</button>
      <button :class="{active:tab==='positions'}" @click="tab='positions'">岗位管理</button>
      <button class="refresh" @click="load">刷新数据</button>
    </nav>
    <div v-if="error" class="error">{{ error }}</div>
    <div class="table-wrap">
      <table v-if="tab==='departments'">
        <thead><tr><th>部门编码</th><th>部门名称</th><th>上级部门</th><th>负责人</th><th>状态</th><th>备注</th><th>操作</th></tr></thead>
        <tbody><tr v-for="x in data.departments" :key="x.id"><td>{{x.code}}</td><td class="strong">{{x.name}}</td><td>{{x.parentName||'—'}}</td><td>{{x.manager||'—'}}</td><td><span :class="['status',x.status==='启用'?'ok':'off']">{{x.status}}</span></td><td>{{x.note||'—'}}</td><td><button class="link" @click="editDepartment(x)">编辑</button></td></tr><tr v-if="!data.departments.length"><td colspan="7" class="empty">暂无部门</td></tr></tbody>
      </table>
      <table v-else>
        <thead><tr><th>岗位编码</th><th>岗位名称</th><th>所属部门</th><th>岗位职责</th><th>状态</th><th>备注</th><th>操作</th></tr></thead>
        <tbody><tr v-for="x in data.positions" :key="x.id"><td>{{x.code}}</td><td class="strong">{{x.name}}</td><td>{{x.departmentName||'未分配'}}</td><td>{{x.responsibilities||'—'}}</td><td><span :class="['status',x.status==='启用'?'ok':'off']">{{x.status}}</span></td><td>{{x.note||'—'}}</td><td><button class="link" @click="editPosition(x)">编辑</button></td></tr><tr v-if="!data.positions.length"><td colspan="7" class="empty">暂无岗位</td></tr></tbody>
      </table>
    </div>
    <div v-if="opened" class="mask" @click.self="opened=false"><section class="dialog">
      <header><div><h3>{{editingId?'编辑':'新建'}}{{tab==='departments'?'部门':'岗位'}}</h3><p>保存后写入组织架构审计记录。</p></div><button class="close" @click="opened=false">×</button></header>
      <div class="form">
        <label><span>{{tab==='departments'?'部门':'岗位'}}编码 *</span><input v-model="form.code" placeholder="例如 LAB-TEST"></label>
        <label><span>{{tab==='departments'?'部门':'岗位'}}名称 *</span><input v-model="form.name" placeholder="请输入名称"></label>
        <template v-if="tab==='departments'">
          <label><span>上级部门</span><select v-model="form.parentId"><option value="">无（顶级部门）</option><option v-for="d in data.departments.filter(x=>x.id!==editingId)" :key="d.id" :value="d.id">{{d.name}}</option></select></label>
          <label><span>部门负责人</span><input v-model="form.manager" placeholder="负责人姓名"></label>
        </template>
        <template v-else>
          <label><span>所属部门</span><select v-model="form.departmentId"><option value="">暂不分配</option><option v-for="d in data.departments.filter(x=>x.status==='启用')" :key="d.id" :value="d.id">{{d.name}}</option></select></label>
          <label class="full"><span>岗位职责</span><textarea v-model="form.responsibilities" rows="3" placeholder="描述岗位工作职责与边界"></textarea></label>
        </template>
        <label><span>状态</span><select v-model="form.status"><option>启用</option><option>停用</option></select></label>
        <label class="full"><span>备注</span><textarea v-model="form.note" rows="2"></textarea></label>
      </div>
      <p v-if="formError" class="error">{{formError}}</p>
      <footer><button class="btn ghost" @click="opened=false">取消</button><button class="btn primary" :disabled="saving" @click="save">{{saving?'保存中…':'保存'}}</button></footer>
    </section></div>
  </div>
</template>
<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { limsOrganizationApi, type LimsOrganization, type LimsDepartment, type LimsPosition } from './lims-api';
const tab=ref<'departments'|'positions'>('departments');
const data=ref<LimsOrganization>({departments:[],positions:[],summary:{departments:0,positions:0,enabledDepartments:0,enabledPositions:0}});
const loading=ref(false),error=ref(''),opened=ref(false),saving=ref(false),formError=ref(''),editingId=ref<string|null>(null);
const form=reactive<Record<string,string>>({});
async function load(){loading.value=true;error.value='';try{data.value=await limsOrganizationApi.get();}catch(e){error.value=e instanceof Error?e.message:'组织架构加载失败';}finally{loading.value=false;}}
function reset(){Object.keys(form).forEach(k=>delete form[k]);Object.assign(form,{code:'',name:'',parentId:'',departmentId:'',manager:'',responsibilities:'',status:'启用',note:''});formError.value='';}
function openCreate(){editingId.value=null;reset();opened.value=true;}
function editDepartment(x:LimsDepartment){tab.value='departments';editingId.value=x.id;reset();Object.assign(form,{code:x.code,name:x.name,parentId:x.parentId??'',manager:x.manager??'',status:x.status,note:x.note??''});opened.value=true;}
function editPosition(x:LimsPosition){tab.value='positions';editingId.value=x.id;reset();Object.assign(form,{code:x.code,name:x.name,departmentId:x.departmentId??'',responsibilities:x.responsibilities??'',status:x.status,note:x.note??''});opened.value=true;}
async function save(){formError.value='';if(!form.code.trim()||!form.name.trim()){formError.value='编码和名称必填';return;}saving.value=true;try{const body={...form};if(tab.value==='departments'){if(editingId.value)await limsOrganizationApi.updateDepartment(editingId.value,body);else await limsOrganizationApi.createDepartment(body);}else{if(editingId.value)await limsOrganizationApi.updatePosition(editingId.value,body);else await limsOrganizationApi.createPosition(body);}opened.value=false;await load();}catch(e){formError.value=e instanceof Error?e.message:'保存失败';}finally{saving.value=false;}}
onMounted(load);
</script>
<style scoped>
.org-page{padding:22px 24px 42px;color:#0f172a}.head{display:flex;justify-content:space-between;gap:18px;align-items:flex-start;margin-bottom:18px}.eyebrow{font-size:11px;letter-spacing:.14em;color:#2563eb;font-weight:700}.head h2{font-size:21px;margin:5px 0}.head p{font-size:13px;color:#64748b;margin:0;max-width:720px;line-height:1.6}.btn{border:1px solid #cbd5e1;border-radius:8px;padding:9px 14px;cursor:pointer;background:white}.btn.primary{background:#2563eb;color:white;border-color:#2563eb}.btn:disabled{opacity:.6;cursor:wait}.btn.ghost{background:white;color:#334155}.summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}.summary>div{border:1px solid #e2e8f0;border-radius:10px;padding:13px 15px;background:white}.summary small{display:block;color:#64748b;font-size:12px}.summary b{font-size:22px;display:block;margin-top:5px}.tabs{display:flex;gap:8px;border-bottom:1px solid #e2e8f0;margin-bottom:14px}.tabs button{border:0;background:transparent;padding:11px 15px;cursor:pointer;color:#64748b}.tabs button.active{color:#2563eb;border-bottom:2px solid #2563eb;font-weight:700}.tabs .refresh{margin-left:auto}.table-wrap{background:white;border:1px solid #e2e8f0;border-radius:10px;overflow:auto}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:12px 13px;border-bottom:1px solid #eef2f7;white-space:nowrap}th{background:#f8fafc;color:#475569;font-weight:600}.strong{font-weight:700}.status{font-size:12px;padding:3px 8px;border-radius:99px}.status.ok{color:#047857;background:#ecfdf5}.status.off{color:#b45309;background:#fffbeb}.link{border:0;background:none;color:#2563eb;cursor:pointer}.empty{text-align:center;color:#94a3b8;padding:30px}.error{color:#b91c1c;font-size:13px;margin:10px 0}.mask{position:fixed;inset:0;background:#0f172a66;display:grid;place-items:center;z-index:1000;padding:18px}.dialog{width:min(620px,100%);background:white;border-radius:14px;padding:20px;box-shadow:0 20px 60px #0003}.dialog header{display:flex;justify-content:space-between;align-items:flex-start}.dialog h3{margin:0 0 5px}.dialog header p{margin:0;color:#64748b;font-size:12px}.close{border:0;background:none;font-size:24px;cursor:pointer}.form{display:grid;grid-template-columns:1fr 1fr;gap:13px;margin:20px 0}.form label{display:flex;flex-direction:column;gap:6px;font-size:12px;color:#475569}.form .full{grid-column:1/-1}.form input,.form select,.form textarea{border:1px solid #cbd5e1;border-radius:8px;padding:9px;font:inherit;color:#0f172a;background:white}.dialog footer{display:flex;justify-content:flex-end;gap:9px;margin-top:16px}@media(max-width:700px){.summary{grid-template-columns:repeat(2,1fr)}.head{flex-direction:column}.form{grid-template-columns:1fr}.form .full{grid-column:auto}}
</style>
