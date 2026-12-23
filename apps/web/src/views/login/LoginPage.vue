<script setup lang="ts">
/**
 * 统一登录页
 * 业务事实：所有客户项目用同一登录接口，仅服务（gateway/环境）不同。
 *  - 登录接口随所选环境经 vite proxy 转发（loginBase 同源）；
 *  - 云平台嵌套/管控 iframe 场景：init() 自动读取 URL 上 cloudToken/innerToken 完成无感登录。
 */
import { onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const envs = ['演示环境', 'prod', 'test', 'dev', '现场测试机'];
// 演示账号口令来自后端 admin_user 种子（scrypt 校验），与 admin.service.ts 的 DEMO_PASSWORDS 保持一致
const form = reactive({ username: 'admin', password: 'Admin@123', captcha: '', env: '演示环境' });
const loading = ref(false);

async function handleLogin() {
  loading.value = true;
  try {
    await auth.init('proj-demo-a', form.env);
    await auth.login(form.username, form.password, form.captcha || undefined);
    await auth.fetchUserInfo().catch(() => undefined);
    ElMessage.success('登录成功');
    // 登录后直达大屏：优先 redirect（登录前想访问的地址），否则回大屏首页
    // 防御：历史 redirect 可能带 # 前缀（hash 模式），去掉避免 vue-router 解析错误
    const redirect = ((route.query.redirect as string) || '/').replace(/^#/, '');
    router.push(redirect);
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message ?? e?.message ?? '登录失败');
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  // 云平台/管控 iframe 场景：URL 带 cloudToken/innerToken 时无感登录
  try {
    await auth.init('proj-demo-a', form.env);
    if (auth.authed) router.push(((route.query.redirect as string) || '/').replace(/^#/, ''));
  } catch {
    /* 契约解析失败时停留在登录页 */
  }
});
</script>

<template>
  <div class="login-page">
    <div class="login-card">
      <h2>智慧大屏中台</h2>
      <p class="sub">统一登录 · 同一接口契约，服务随环境切换</p>

      <el-form label-position="top" @submit.prevent="handleLogin">
        <el-form-item label="运行环境（服务地址）">
          <el-select v-model="form.env" style="width: 100%">
            <el-option v-for="e in envs" :key="e" :label="e" :value="e" />
          </el-select>
        </el-form-item>
        <el-form-item label="用户名">
          <el-input v-model="form.username" placeholder="请输入用户名" />
        </el-form-item>
        <el-form-item label="密码">
          <el-input v-model="form.password" type="password" show-password placeholder="请输入密码" @keyup.enter="handleLogin" />
        </el-form-item>
        <el-form-item label="验证码（可选）">
          <el-input v-model="form.captcha" placeholder="验证码" style="width: 60%" />
          <span class="captcha-tip">调 /user/GetCaptchaImage</span>
        </el-form-item>
        <el-button type="primary" :loading="loading" style="width: 100%" @click="handleLogin">登 录</el-button>
      </el-form>

      <p class="note">
        三级 Token 链路：云平台 cloudToken → 我方后端统一校验 → innerToken（管控 iframe 透传）；
        登录接口经 proxy 转发，换环境即换服务地址。
      </p>
    </div>
  </div>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(circle at 30% 20%, #123a66 0%, #071a33 60%, #040e1f 100%);
}
.login-card {
  width: 420px;
  padding: 32px;
  border-radius: 12px;
  background: rgba(12, 34, 64, 0.85);
  border: 1px solid #1c3a5f;
  color: #dbe9ff;
}
.login-card h2 {
  margin: 0 0 4px;
  font-size: 22px;
  color: #39d6f6;
}
.login-card .sub {
  margin: 0 0 20px;
  font-size: 12px;
  color: #7fa8d0;
}
.captcha-tip {
  margin-left: 12px;
  font-size: 12px;
  color: #7fa8d0;
}
.login-card .note {
  margin-top: 18px;
  font-size: 11px;
  line-height: 1.7;
  color: #6d90b5;
  border-top: 1px dashed #1c3a5f;
  padding-top: 12px;
}
</style>
