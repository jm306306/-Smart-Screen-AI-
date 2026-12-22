<script setup lang="ts">
/**
 * 患者端 · 我的收藏
 * 业务语义：患者把"要看第二遍的东西"存起来，所以每条收藏都必须能一键回到原始页面。
 */
import { computed, ref } from 'vue';

type View = 'report' | 'imaging' | 'record';
const props = defineProps<{ onBack: () => void; onOpen: (v: View) => void }>();

type Kind = '报告' | '影像' | '资料';
interface Fav {
  id: string;
  kind: Kind;
  title: string;
  meta: string;
  to: View;
  toLabel: string;
  tag: string;
}

const all: Fav[] = [
  {
    id: 'f1',
    kind: '影像',
    title: '胸部 CT 平扫（64 层 1 mm）',
    meta: '12-18 · 影像科 · CT20261218026',
    to: 'imaging',
    toLabel: '看影像与 AI 初筛',
    tag: 'Lung-RADS 3',
  },
  {
    id: 'f2',
    kind: '报告',
    title: '血常规 + 血脂四项',
    meta: '12-20 · 心血管内科 · 3 项异常',
    to: 'report',
    toLabel: '看报告解读',
    tag: 'AI 已解读',
  },
  {
    id: 'f3',
    kind: '报告',
    title: '尿微量白蛋白 / 糖化血红蛋白',
    meta: '11-02 · 慢病门诊 · 全部正常',
    to: 'report',
    toLabel: '看报告解读',
    tag: '已复查',
  },
  {
    id: 'f4',
    kind: '资料',
    title: '家庭血压记录（近 12 周）',
    meta: '26 条 · 家庭医生随访引用',
    to: 'record',
    toLabel: '看血压趋势',
    tag: '达标 78%',
  },
  {
    id: 'f5',
    kind: '资料',
    title: '高血压冬季用药 5 问',
    meta: '科普 · 心血管内科 王 * 芬 审核',
    to: 'record',
    toLabel: '看健康档案',
    tag: '科普',
  },
];

const tab = ref<'全部' | Kind>('全部');
const tabs: ('全部' | Kind)[] = ['全部', '报告', '影像', '资料'];
const kept = ref<string[]>(all.map((f) => f.id));
const list = computed(() => all.filter((f) => kept.value.includes(f.id) && (tab.value === '全部' || f.kind === tab.value)));
const remove = (id: string) => (kept.value = kept.value.filter((k) => k !== id));
const countOf = (k: '全部' | Kind) => (k === '全部' ? kept.value.length : all.filter((f) => kept.value.includes(f.id) && f.kind === k).length);
</script>

<template>
  <div class="fv">
    <header class="fv-head">
      <div class="fv-nav">
        <span class="fv-back" @click="props.onBack"><svg class="ic-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z" /></svg></span>
        <b>我的收藏</b>
      </div>
      <p>共 {{ kept.length }} 条 · 含报告、影像与健康资料</p>
    </header>

    <div class="fv-tabs">
      <span v-for="t in tabs" :key="t" :class="{ on: tab === t }" @click="tab = t">{{ t }} {{ countOf(t) }}</span>
    </div>

    <section class="fv-list">
      <div v-for="f in list" :key="f.id" class="fv-item">
        <div class="fv-item-top">
          <span class="fv-kind" :class="f.kind === '影像' ? 'img' : f.kind === '报告' ? 'rep' : 'doc'">{{ f.kind }}</span>
          <b>{{ f.title }}</b>
          <span class="fv-del" @click="remove(f.id)">取消</span>
        </div>
        <small>{{ f.meta }}</small>
        <div class="fv-item-bot">
          <em>{{ f.tag }}</em>
          <button type="button" class="ghost" @click="props.onOpen(f.to)">{{ f.toLabel }}</button>
        </div>
      </div>
      <div v-if="!list.length" class="fv-empty">这个分类下还没有收藏，去报告或影像里点亮书签即可</div>
    </section>

    <section class="fv-tip">
      <span><i class="fv-dot" />收藏仅本人可见，家庭就诊人间互不可见</span>
      <span><i class="fv-dot ok" />报告与影像收藏会随新版本自动更新为最新解读</span>
    </section>
  </div>
</template>

<style scoped>
.fv {
  min-height: 100vh;
  width: 100%;
  max-width: 430px;
  margin: 0 auto;
  padding-bottom: 28px;
  background: #eef2f5;
  font-family: -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  color: #17202b;
}
.fv-head {
  background: linear-gradient(140deg, #0e7c7b 0%, #13a8a0 100%);
  padding: 14px 16px 18px;
  color: #fff;
}
.fv-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 32px;
}
.fv-nav b {
  font-size: 16px;
}
.fv-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.16);
  cursor: pointer;
}
.fv-head p {
  margin: 10px 0 0;
  font-size: 11px;
  opacity: 0.86;
}
.fv-tabs {
  display: flex;
  gap: 8px;
  padding: 10px 14px 4px;
}
.fv-tabs span {
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 12px;
  color: #53626e;
  background: #fff;
  border: 1px solid #e2e9ee;
  cursor: pointer;
}
.fv-tabs span.on {
  color: #0b8f96;
  border-color: #9fd8d6;
  background: #e8f7f6;
  font-weight: 600;
}
.fv-list {
  padding: 8px 14px 0;
}
.fv-item {
  margin-bottom: 10px;
  padding: 12px;
  background: #fff;
  border-radius: 14px;
  border: 1px solid #e6edf1;
}
.fv-item-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.fv-item-top b {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 13.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fv-kind {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 9.5px;
  font-weight: 600;
}
.fv-kind.rep {
  color: #2e8bea;
  background: #eef5fe;
  border: 1px solid #d5e6fb;
}
.fv-kind.img {
  color: #7a5cd6;
  background: #f3f0fd;
  border: 1px solid #e0d8f8;
}
.fv-kind.doc {
  color: #0b8f96;
  background: #e8f7f6;
  border: 1px solid #cfe9e7;
}
.fv-del {
  flex: 0 0 auto;
  font-size: 10.5px;
  color: #a3b0ba;
  cursor: pointer;
}
.fv-item small {
  display: block;
  margin: 5px 0 9px;
  font-size: 10.5px;
  color: #7c8b97;
}
.fv-item-bot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 9px;
  border-top: 1px dashed #eef2f5;
}
.fv-item-bot em {
  font-style: normal;
  font-size: 10.5px;
  color: #0b8f96;
  background: #f2fbfa;
  border-radius: 5px;
  padding: 2px 7px;
}
.fv-item-bot button {
  margin-left: auto;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 11.5px;
  font-weight: 600;
  border: 1px solid #cfe0e2;
  background: #fff;
  color: #0d7f8c;
  cursor: pointer;
}
.fv-empty {
  padding: 26px 14px;
  text-align: center;
  font-size: 11.5px;
  color: #9aa6b2;
  background: #fff;
  border-radius: 14px;
  border: 1px dashed #d8e2e8;
}
.fv-tip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px 18px 0;
}
.fv-tip span {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 10px;
  line-height: 1.5;
  color: #93a1ad;
}
.fv-dot {
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  margin-top: 5px;
  border-radius: 50%;
  background: #0b8f96;
}
.fv-dot.ok {
  background: #48b368;
}
.ic-chev {
  width: 20px;
  height: 20px;
  fill: #fff;
}
</style>
