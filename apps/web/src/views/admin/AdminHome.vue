<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { adminApi, getBootstrap, type Bootstrap } from './admin-api';

const boot = ref<Bootstrap | null>(null);
const audit = ref<any[]>([]);

onMounted(async () => {
  boot.value = await getBootstrap();
  audit.value = (await adminApi.audit({ pageSize: 6 })).items;
});

const domains = () => boot.value?.domains ?? [];
</script>

<template>
  <div class="ov">
    <div v-if="boot" class="kpis">
      <div class="kpi"><span>今日报警</span><b>{{ boot.counts.alarm.today }}</b><em>条</em></div>
      <div class="kpi hot"><span>未确认</span><b>{{ boot.counts.alarm.active }}</b><em>条</em></div>
      <div class="kpi danger"><span>L1 紧急</span><b>{{ boot.counts.alarm.l1 }}</b><em>条</em></div>
      <div class="kpi"><span>摄像头在线</span><b>{{ boot.counts.cameras.online }}/{{ boot.counts.cameras.total }}</b><em>路</em></div>
    </div>

    <div class="card">
      <div class="card-h"><b>业务域</b><span>每个域由能力清单（Domain Manifest）自动派生菜单、权限、字典、列表与帮助</span></div>
      <div class="domains">
        <RouterLink v-for="d in domains()" :key="d.key" :to="d.menus[0]?.path ?? '/admin'" class="domain">
          <div class="d-top"><b>{{ d.name }}</b><i :class="d.status" /></div>
          <p>{{ d.summary }}</p>
          <div class="d-meta">
            <span>{{ d.menus.length }} 个菜单</span>
            <span>{{ d.dictionaries.length }} 组字典</span>
            <span>{{ d.actions.length }} 个动作</span>
          </div>
        </RouterLink>
      </div>
    </div>

    <div class="card">
      <div class="card-h"><b>最近操作</b><RouterLink to="/admin/system/audit">全部日志 ›</RouterLink></div>
      <div class="logs">
        <div v-for="a in audit" :key="a.id" class="log">
          <span class="t">{{ a.createdAt }}</span>
          <span class="a">{{ a.actor }}</span>
          <span class="act">{{ a.action }}</span>
          <span class="tgt">{{ a.targetType }} · {{ a.targetId }}</span>
        </div>
        <div v-if="!audit.length" class="empty">暂无操作</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ov { display: flex; flex-direction: column; gap: 14px; }
.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.kpi { position: relative; padding: 14px 16px; border: 1px solid rgba(80, 130, 200, 0.25); background: linear-gradient(160deg, rgba(18, 40, 68, 0.75), rgba(8, 18, 32, 0.8)); }
.kpi::before { content: ''; position: absolute; left: 0; top: 0; width: 3px; height: 100%; background: #39d6f6; opacity: 0.6; }
.kpi.hot::before { background: #ffb020; }
.kpi.danger::before { background: #ff5a6e; }
.kpi span { font-size: 11px; color: #8fb0d8; letter-spacing: 0.6px; }
.kpi b { display: inline-block; margin: 6px 4px 0 0; font-size: 30px; font-weight: 700; font-family: DIN, 'Bebas Neue', sans-serif; color: #eaf7ff; }
.kpi em { font-style: normal; font-size: 11px; color: #7d9dc4; }
.card { border: 1px solid rgba(80, 130, 200, 0.25); background: rgba(8, 18, 32, 0.6); }
.card-h { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; border-bottom: 1px solid rgba(80, 130, 200, 0.2); font-size: 13px; }
.card-h span { font-size: 11px; color: #7d9dc4; }
.card-h a { font-size: 11px; color: #39d6f6; text-decoration: none; }
.domains { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; padding: 12px; }
.domain { display: block; padding: 12px 14px; border: 1px solid rgba(80, 130, 200, 0.22); background: linear-gradient(160deg, rgba(15, 34, 58, 0.7), rgba(7, 16, 29, 0.75)); text-decoration: none; color: inherit; }
.domain:hover { border-color: rgba(57, 214, 246, 0.5); }
.d-top { display: flex; align-items: center; justify-content: space-between; }
.d-top b { font-size: 14px; color: #eaf7ff; }
.d-top i { width: 8px; height: 8px; border-radius: 50%; background: #2ee5a0; }
.d-top i.planned { background: #ffb020; }
.domain p { margin: 8px 0; font-size: 11.5px; line-height: 1.6; color: #8fb0d8; min-height: 36px; }
.d-meta { display: flex; gap: 10px; font-size: 10.5px; color: #6f8fb6; }
.logs { padding: 4px 0; }
.log { display: grid; grid-template-columns: 150px 90px 170px 1fr; gap: 10px; padding: 7px 14px; font-size: 11.5px; border-bottom: 1px dashed rgba(80, 130, 200, 0.14); }
.log .t { color: #7d9dc4; }
.log .a { color: #cfe3fa; }
.log .act { color: #39d6f6; }
.log .tgt { color: #8fb0d8; }
.empty { padding: 16px; color: #6f8fb6; font-size: 12px; }
@media (max-width: 1200px) { .kpis { grid-template-columns: repeat(2, 1fr); } .domains { grid-template-columns: 1fr; } }
</style>
