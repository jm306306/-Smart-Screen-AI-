<script setup lang="ts">
/**
 * 患者端 · 检查检验结果
 * 业务语义：患者要的是"我最近做过哪些检查、哪一份还没出、哪份有问题"，
 * 所以列表按时间倒序、异常数前置，点进去才是单份报告/影像。
 */
import { computed, ref } from 'vue';

type View = 'report' | 'imaging' | 'lab' | 'orders' | 'abpm';
const props = defineProps<{ onBack: () => void; onOpen: (v: View) => void }>();

type Kind = '检验' | '影像' | '监测';
interface Result {
  id: string;
  kind: Kind;
  name: string;
  dept: string;
  date: string;
  state: string;
  tone: 'warn' | 'ok' | 'doing';
  note: string;
  to: View;
  label: string;
}

const all: Result[] = [
  {
    id: 'r6',
    kind: '检验',
    name: '空腹血糖 + 电解质',
    dept: '内分泌科',
    date: '12-21 08:02',
    state: '检验中',
    tone: 'doing',
    note: '标本已上机 · 预计 40 分钟出结果',
    to: 'lab',
    label: '看进度',
  },
  {
    id: 'r0',
    kind: '监测',
    name: '动态血压监测 24 h',
    dept: '心血管内科',
    date: '12-22 09:00',
    state: '已签发',
    tone: 'warn',
    note: '24 h 平均 148/94 · 夜间下降 5.3%（非杓型）· 医师已签发',
    to: 'abpm',
    label: '看报告',
  },
  {
    id: 'r1',
    kind: '影像',
    name: '胸部 CT 平扫 + 增强（64 层 1 mm）',
    dept: '影像科',
    date: '12-18 10:26',
    state: '已签发',
    tone: 'warn',
    note: '右肺上叶磨玻璃结节 6.2 mm · Lung-RADS 3 · 报告已签发',
    to: 'imaging',
    label: '看影像',
  },
  {
    id: 'r2',
    kind: '检验',
    name: '血常规 12 项 + 血脂四项',
    dept: '心血管内科',
    date: '12-18 12:26',
    state: '已发布',
    tone: 'warn',
    note: '3 项异常 · 白细胞 11.2 ↑、低密度脂蛋白 3.86 ↑',
    to: 'report',
    label: '看解读',
  },
  {
    id: 'r3',
    kind: '检验',
    name: '尿微量白蛋白 / 糖化血红蛋白',
    dept: '慢病门诊',
    date: '11-02 09:40',
    state: '已发布',
    tone: 'ok',
    note: '全部在参考范围 · 糖化 6.1%',
    to: 'lab',
    label: '看进度',
  },
  {
    id: 'r4',
    kind: '影像',
    name: '颈动脉彩色多普勒超声',
    dept: '超声科',
    date: '09-18 15:08',
    state: '已出报告',
    tone: 'ok',
    note: '双侧颈动脉内中膜 0.9 mm · 未见斑块',
    to: 'imaging',
    label: '看影像',
  },
  {
    id: 'r5',
    kind: '检验',
    name: '肝功能 + 肾功能',
    dept: '体检中心',
    date: '08-06 08:15',
    state: '已发布',
    tone: 'ok',
    note: '全部在参考范围 · 肌酐 78 μmol/L',
    to: 'report',
    label: '看解读',
  },
];

const tab = ref<'全部' | Kind>('全部');
const tabs: ('全部' | Kind)[] = ['全部', '检验', '影像', '监测'];
const list = computed(() => all.filter((r) => tab.value === '全部' || r.kind === tab.value));
const count = (k: '全部' | Kind) => (k === '全部' ? all.length : all.filter((r) => r.kind === k).length);
const abnormal = all.filter((r) => r.tone === 'warn').length;
const doing = all.filter((r) => r.tone === 'doing').length;
</script>

<template>
  <div class="rs">
    <header class="rs-head">
      <div class="rs-nav">
        <span class="rs-back" @click="props.onBack"><svg class="ic-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" /></svg></span>
        <b>检查检验结果</b>
      </div>
      <div class="rs-sum">
        <div><b>{{ all.length }}</b><small>近半年报告</small></div>
        <div><b class="warn">{{ abnormal }}</b><small>含异常项</small></div>
        <div><b>{{ doing }}</b><small>检验中</small></div>
      </div>
    </header>

    <div class="rs-tabs">
      <span v-for="t in tabs" :key="t" :class="{ on: tab === t }" @click="tab = t">{{ t }} {{ count(t) }}</span>
      <em>报告与影像原件同源</em>
    </div>

    <section class="rs-list">
      <div v-for="r in list" :key="r.id" class="rs-item" @click="props.onOpen(r.to)">
        <div class="rs-item-top">
          <span class="rs-kind" :class="r.kind === '影像' ? 'img' : r.kind === '监测' ? 'mon' : 'lab'">{{ r.kind }}</span>
          <b>{{ r.name }}</b>
          <em class="rs-state" :class="r.tone">{{ r.state }}</em>
        </div>
        <small>{{ r.date }} · {{ r.dept }}</small>
        <div class="rs-item-bot">
          <span :class="{ abnormal: r.tone === 'warn' }">{{ r.note }}</span>
          <button type="button" class="ghost" @click.stop="props.onOpen(r.to)">{{ r.label }}</button>
        </div>
      </div>
    </section>

    <section class="rs-tip">
      <span><i class="rs-dot" />报告发布后 24 h 内可在线申请一次免费解读</span>
      <span><i class="rs-dot ok" />影像原件保存在院内 PACS，可凭身份证到影像科取片</span>
      <span><i class="rs-dot warn" />带 ↑↓ 的指标为超出参考范围，请以医生解读为准</span>
    </section>
  </div>
</template>

<style scoped>
.rs {
  min-height: 100vh;
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding-bottom: 28px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.rs-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 14px 16px 18px;
  color: #fff;
}
.rs-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
}
.rs-nav b {
  font-size: 16px;
}
.rs-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.16);
  cursor: pointer;
}
.rs-sum {
  display: flex;
  gap: 26px;
  margin-top: 12px;
}
.rs-sum b {
  font-size: 19px;
  font-variant-numeric: tabular-nums;
}
.rs-sum b.warn {
  color: #ffd9a8;
}
.rs-sum small {
  display: block;
  font-size: 10px;
  opacity: 0.85;
}
.rs-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px 4px;
}
.rs-tabs span {
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 12px;
  color: #53626e;
  background: #fff;
  border: 1px solid #e2e9ee;
  cursor: pointer;
}
.rs-tabs span.on {
  color: #0b8f96;
  border-color: #9fd8d6;
  background: #e8f7f6;
  font-weight: 600;
}
.rs-tabs em {
  margin-left: auto;
  font-style: normal;
  font-size: 9.5px;
  color: #93a1ad;
}
.rs-list {
  padding: 8px 14px 0;
}
.rs-item {
  margin-bottom: 10px;
  padding: 12px;
  background: #fff;
  border-radius: 14px;
  border: 1px solid #e6edf1;
  cursor: pointer;
}
.rs-item-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.rs-item-top b {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 13.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rs-kind {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 9.5px;
  font-weight: 600;
}
.rs-kind.lab {
  color: #2e8bea;
  background: #eef5fe;
  border: 1px solid #d5e6fb;
}
.rs-kind.img {
  color: #7a5cd6;
  background: #f3f0fd;
  border: 1px solid #e0d8f8;
}
.rs-kind.mon {
  color: #0d7d74;
  background: #eaf7f6;
  border: 1px solid #cbe9e6;
}
.rs-state {
  flex: 0 0 auto;
  padding: 2px 7px;
  border-radius: 5px;
  font-style: normal;
  font-size: 10px;
  font-weight: 600;
}
.rs-state.warn {
  color: #c0261a;
  background: #fdecea;
  border: 1px solid #f3c2bb;
}
.rs-state.ok {
  color: #2a9d63;
  background: #f0f8f3;
  border: 1px solid #cfe6d6;
}
.rs-state.doing {
  color: #b7791f;
  background: #fdf5e6;
  border: 1px solid #f2ddb6;
}
.rs-item small {
  display: block;
  margin: 5px 0 9px;
  font-size: 10.5px;
  color: #7c8b97;
}
.rs-item-bot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 9px;
  border-top: 1px dashed #eef2f5;
}
.rs-item-bot span {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 10.5px;
  line-height: 1.45;
  color: #53626e;
}
.rs-item-bot span.abnormal {
  color: #c0261a;
}
.rs-item-bot button {
  flex: 0 0 auto;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 11.5px;
  font-weight: 600;
  border: 1px solid #cfe0e2;
  background: #fff;
  color: #0d7f8c;
  cursor: pointer;
}
.rs-tip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px 18px 0;
}
.rs-tip span {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 10px;
  line-height: 1.5;
  color: #93a1ad;
}
.rs-dot {
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  margin-top: 5px;
  border-radius: 50%;
  background: #0b8f96;
}
.rs-dot.ok {
  background: #48b368;
}
.rs-dot.warn {
  background: #e08b3d;
}
.ic-chev {
  width: 20px;
  height: 20px;
  fill: #fff;
}
</style>
