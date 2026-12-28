<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';

type Counts = Record<string, number>;
type Board = { total:number; overdue:number; asOf:string; trend:{date:string;n:number}[]; tasks:Counts; samples:Counts; reports:Counts };
const data = ref<Board>(), error = ref(''), router = useRouter();
const groups = computed(() => [
  { title:'检测任务', counts:data.value?.tasks, names:{pending:'待录入',entered:'待校核',crossed:'待审核',reviewed:'待批准',approved:'已批准'} },
  { title:'样品流转', counts:data.value?.samples, names:{received:'待入库',stored:'在库',outbound:'已领用',completed:'已完成',destroyed:'已销毁',cancelled:'已取消'} },
  { title:'报告进度', counts:data.value?.reports, names:{draft:'待校核',checked:'待审核',reviewed:'待批准',approved:'已签发'} },
]);
const sum = (c:Counts = {}) => Object.values(c).reduce((a,b)=>a+b,0);
const max = computed(()=>Math.max(1,...(data.value?.trend.map(x=>x.n) ?? [])));
let timer:number, active=true;
async function refresh() {
  try {
    const res = await fetch('/api/admin/lims/board',{cache:'no-store'});
    if (!active) return;
    if (res.status===401) { await router.replace('/lims/login?next=/lims/board'); return; }
    if (!res.ok) throw Error();
    data.value = await res.json();
    error.value = '';
  } catch { data.value=undefined; error.value='数据暂不可用，30 秒后重试'; }
  finally { if(active) timer=window.setTimeout(refresh,30000); }
}
onMounted(refresh);
onUnmounted(()=>{active=false;clearTimeout(timer)});
</script>
<template>
  <main>
    <header><strong>屏智 LIMS</strong><h1>实验室运营概览</h1><RouterLink to="/admin/lims/dashboard">返回工作台</RouterLink></header>
    <p>{{ error || (data ? '数据截至 ' + data.asOf + ' · 每 30 秒刷新' : '读取台账中…') }}</p>
    <template v-if="data">
      <div class="stats">
        <article v-for="(n,k) in {'委托总量':data.total,'样品总量':sum(data.samples),'待签检测项':(data.tasks.entered||0)+(data.tasks.crossed||0)+(data.tasks.reviewed||0),'逾期未签发委托':data.overdue,'已签发报告':data.reports.approved||0}" :key="k">{{ k }}<b>{{ n }}</b></article>
      </div>
      <article><h2>近七日新增委托 <small>单位 · 单</small></h2>
        <div class="bars"><div v-for="t in data.trend" :key="t.date">{{ t.n }}<i :style="{height: 13*t.n/max+'vh'}"/><small>{{ t.date.slice(5) }}</small></div></div>
      </article>
      <div class="groups">
        <article v-for="g in groups" :key="g.title"><h2>{{ g.title }}</h2>
          <div v-for="(name,key) in g.names" :key="key" class="line">{{ name }}<span><i :style="{width:100*(g.counts?.[key]||0)/(sum(g.counts)||1)+'%'}"/></span>{{ g.counts?.[key]||0 }}</div>
        </article>
      </div>
    </template>
  </main>
</template>
<style scoped>
main{height:100vh;overflow:auto;box-sizing:border-box;padding:3vh 4vw;background:radial-gradient(ellipse at top,#113961,#061326 70%);color:#d3e7fa;font:clamp(14px,1.1vw,22px) system-ui;font-variant-numeric:tabular-nums}
header,.line,.bars{display:flex;align-items:center;justify-content:space-between}a,strong{color:#6adbd8;text-decoration:none}
h1,h2{margin:0;color:#fff}h1{letter-spacing:.13em;font-size:1.7em}h2{font-size:1.08em}small,p{color:#94b6d5;font-size:.82em;font-weight:400}p{text-align:center}
.stats,.groups{display:grid;grid-template-columns:repeat(5,1fr);gap:1vw;margin:2vh 0}.groups{grid-template-columns:repeat(3,1fr)}
article{background:#0e2541d9;border:1px solid #224566;padding:2vh 1.6vw;border-radius:12px}
b{display:block;font-size:2.2em;color:#70e4d5}.stats article:nth-child(4) b{color:#ffca78}
.bars{align-items:end;height:21vh;text-align:center}.bars div{flex:1}i{display:block;border-radius:5px;background:linear-gradient(#4ee2da,#2179cd)}.bars i{width:30%;margin:5px auto}
.line{margin-top:1.55vh;font-size:.92em}.line span{flex:1;margin:0 1em;background:#1c3b5a;border-radius:5px}.line i{height:7px;background:#54b9ef}.groups article:nth-child(2) i{background:#57d6bb}
@media(max-width:820px){.stats{grid-template-columns:repeat(2,1fr)}.groups{grid-template-columns:1fr}h1{font-size:1.1em}}
</style>
