<script setup lang="ts">
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useScreenStore } from '@/stores/screen';
import { useAuthStore } from '@/stores/auth';
import { clearBootstrap } from './admin-api';

const account = ref(''), password = ref(''), error = ref(''), busy = ref(false);
const route = useRoute(), router = useRouter();
async function login() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: account.value.trim(), password: password.value }),
    });
    if (!response.ok) throw Error(response.status === 401 ? '账号或密码不正确' : '登录服务异常');
    const { data: { user } } = await response.json();
    if (user.role !== 'admin' && (!user.perms?.includes('lims:entrust') || !user.perms?.includes('admin:console'))) {
      await fetch('/api/auth/logout', { method: 'POST' });
      throw Error('请使用已授权的实验室账号');
    }
    clearBootstrap();
    useScreenStore().token = '';
    useAuthStore().logout();
    sessionStorage.removeItem('inner_business_token');
    const next = String(route.query.next || '');
    await router.replace(next === '/lims/board' || next === '/lims/m' || /^\/admin\/lims\/[a-z-]+(\/[a-z-]+)?$/.test(next) ? next : '/admin/lims/dashboard');
  } catch (e) { error.value = e instanceof Error ? e.message : '请检查服务连接'; }
  finally { password.value = ''; busy.value = false; }
}
</script>
<template>
  <main>
    <section>
      <div class="brand">屏智 LIMS</div>
      <h1>实验室信息管理系统</h1>
      <p>从委托受理到报告签发，追踪每一份样品。</p>
      <svg viewBox="0 0 480 180" aria-hidden="true">
        <g v-for="i in 8" :key="i" :transform="'translate(' + i*52 + ',10)'">
          <path d="M-16 0H16M-13 0V126a13 13 0 0 0 26 0V0" stroke="#84bcdf" fill="none" stroke-width="2"/>
          <path :d="'M-9 '+ (95-i*8) +' H9 V126a9 9 0 0 1-18 0Z'" :fill="i===5?'#68ead2':'#389eef'"/>
          <path d="M-6 15h6m-6 8h4m-4 8h6" stroke="white"/>
        </g>
      </svg>
    </section>
    <form @submit.prevent="login">
      <h2>账号登录</h2>
      <label>实验室账号<input v-model="account" required autocomplete="username" placeholder="请输入账号"></label>
      <label>登录密码<input v-model="password" required type="password" autocomplete="current-password" placeholder="请输入密码"></label>
      <button :disabled="busy">{{ busy ? '正在验证…' : '登录' }}</button>
      <div role="alert">{{ error || (route.query.denied ? '当前账号没有实验室访问权限' : route.query.expired ? '登录已过期，请重新登录' : '') }}</div>
      <p class="m-entry">现场采样 / 接样：手机上打开 <a href="#/lims/m">/lims/m</a></p>
    </form>
  </main>
</template>
<style scoped>
main{min-height:100vh;display:flex;align-items:center;justify-content:center;gap:9vw;background:radial-gradient(ellipse at 24% 70%,#104467,#071a32 60%);color:white;font:16px system-ui}
section{width:36vw}.brand{color:#7ee1db;font-weight:700;letter-spacing:3px}h1{font-size:clamp(25px,3vw,52px);margin:16px 0}p{color:#aecde6}svg{margin-top:48px;width:100%}
form{background:white;color:#142e49;padding:38px;border-radius:18px;width:min(310px,72vw)}h2{margin:0 0 28px}label{display:block;font-size:14px;margin:18px 0}
input,button{display:block;box-sizing:border-box;width:100%;padding:13px;margin-top:8px;border:1px solid #cad7e5;border-radius:7px;color:#112f46;background:white;font-size:15px}button{background:#086ba7;color:white;cursor:pointer;margin-top:30px;border:none}div[role]{font-size:13px;color:#ad3838;margin-top:10px}
.m-entry{font-size:12px;color:#6b8299;margin:16px 0 0;text-align:center}
.m-entry a{color:#086ba7}
@media(max-width:760px){main{flex-direction:column}section{width:85vw}svg,p{display:none}}
</style>
