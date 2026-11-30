<script setup lang="ts">
import { onMounted, ref } from 'vue';
import type { PageConfig } from '@ssai/core-schema';
import PreviewScreen from './PreviewScreen.vue';
import AgentChatPanel from '@/components/chat/AgentChatPanel.vue';
import PipelinePanel from '@/components/pipeline/PipelinePanel.vue';

/**
 * 对话装配工作台：右侧对话生成大屏，左侧实时预览
 * 支持 URL query 指定项目：?tenantId=xxx&projectId=yyy（缺省 t-demo / proj-demo-a）
 */
const route = new URLSearchParams(window.location.search);
const tenantId = route.get('tenantId') || 't-demo';
const projectId = route.get('projectId') || 'proj-demo-a';
const sessionId = ref(`wb-${Date.now()}`);

const pages = ref<Array<{ id: string; title?: string; layout?: string; page: PageConfig }>>([]);
const selectedId = ref('');
const page = ref<PageConfig | null>(null);
const savedKeys = ref<string[]>([]);
const fullscreen = ref(false);
const pipelineOpen = ref(false);
/** 流水线跑完：刷新页面列表，并把预览切到刚生成的第一页 */
async function onPipelineDone() {
  await refreshPage();
  const hit = pages.value.find((p) => p.id.includes('-home')) ?? pages.value[pages.value.length - 1];
  if (hit) {
    selectedId.value = hit.id;
    applySelected();
  }
}

/** 全屏切换：全屏时只显示大屏预览（占满整个视口），退出恢复左右布局 */
function toggleFullscreen() {
  fullscreen.value = !fullscreen.value;
}

async function refreshPage() {
  try {
    const res = await fetch(`/api/configs/pages?tenantId=${tenantId}&projectId=${projectId}`);
    if (!res.ok) return;
    const items = await res.json();
    if (Array.isArray(items) && items.length) {
      pages.value = items.map((it) => {
        const p = it.page as PageConfig;
        return { id: it.page?.id ?? '', title: p.title, layout: p.layout, page: p };
      });
      // 保留当前选中；没有选中则取最后一个
      if (!selectedId.value || !pages.value.some((p) => p.id === selectedId.value)) {
        selectedId.value = pages.value[pages.value.length - 1].id;
      }
      applySelected();
    }
  } catch {
    /* server 未启动时忽略 */
  }
}

function applySelected() {
  const hit = pages.value.find((p) => p.id === selectedId.value);
  page.value = hit?.page ?? null;
}

function onPageSaved(key: string) {
  savedKeys.value.push(key);
  refreshPage();
}

onMounted(refreshPage);
</script>

<template>
  <div class="assemble" :class="{ 'is-fullscreen': fullscreen }">
    <!-- 左：大屏实时预览 -->
    <div class="left">
      <div class="left-bar">
        <span class="badge">实时预览</span>
        <el-select
          v-show="!fullscreen"
          v-model="selectedId"
          size="small"
          style="width: 260px"
          placeholder="选择已生成页面"
          popper-class="page-switch-popper"
          @change="applySelected"
        >
          <el-option
            v-for="p in pages"
            :key="p.id"
            :label="`${p.title ?? p.id}（${p.layout ?? 'screen-main'}）`"
            :value="p.id"
          />
        </el-select>
        <span class="key" v-for="k in savedKeys.slice(-2)" :key="k">✓ {{ k }}</span>
        <el-button link size="small" @click="refreshPage" v-show="!fullscreen">刷新</el-button>
        <el-button size="small" type="primary" plain v-show="!fullscreen" @click="pipelineOpen = true">
          流水线装配
        </el-button>
        <el-button
          size="small"
          :type="fullscreen ? 'primary' : 'default'"
          class="fs-btn"
          @click="toggleFullscreen"
        >
          {{ fullscreen ? '退出全屏' : '全屏' }}
        </el-button>
      </div>
      <div class="preview-wrap">
        <PreviewScreen :page="page" :native="fullscreen" />
      </div>
    </div>

    <PipelinePanel
      v-model:visible="pipelineOpen"
      :tenant-id="tenantId"
      :project-id="projectId"
      @refreshed="onPipelineDone"
    />

    <!-- 右：AI 对话窗口（全屏时隐藏） -->
    <div class="right" v-show="!fullscreen">
      <AgentChatPanel
        :tenant-id="tenantId"
        :project-id="projectId"
        :session-id="sessionId"
        @page-saved="onPageSaved"
      />
    </div>
  </div>
</template>

<style scoped>
.assemble {
  height: calc(100vh - 46px);
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  box-sizing: border-box;
  background: var(--bg, #0a1a33);
}
.left {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.left-bar {
  flex: none;
  height: 30px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.badge {
  font-size: 12px;
  font-weight: 700;
  color: #1b7be6;
  background: rgba(79, 160, 255, 0.16);
  padding: 2px 8px;
  border-radius: 4px;
}
.key {
  font-size: 11px;
  color: #5b8a3c;
  background: rgba(46, 229, 160, 0.14);
  padding: 2px 6px;
  border-radius: 4px;
}
.preview-wrap {
  flex: 1;
  min-height: 0;
  background: var(--bg, #0a1a33);
  border-radius: 10px;
  border: 1px solid #1c3a5f;
  padding: 8px;
  box-sizing: border-box;
}
.preview-wrap > * { height: 100%; }
.right {
  flex: 0 1 420px;
  min-width: 300px;
}
/* 窄窗：预览与对话上下排列，避免 420px 对话区把预览挤到不可读宽度 */
@media (max-width: 1180px) {
  .assemble {
    flex-direction: column;
  }
  .left {
    flex: 1 1 auto;
    min-height: 0;
  }
  .right {
    flex: 0 0 42%;
    width: 100%;
    min-width: 0;
    min-height: 0;
  }
}
/* 全屏模式：只显示大屏预览，占满整个视口 */
.is-fullscreen {
  position: fixed;
  inset: 0;
  z-index: 2100;
  height: 100vh;
  padding: 8px;
  gap: 0;
  background: #0a1a33;
}
.is-fullscreen .left {
  width: 100%;
  height: 100%;
}
.is-fullscreen .preview-wrap {
  border: none;
  padding: 0;
}
.fs-btn {
  margin-left: auto;
}
</style>

<style>
/* 页面切换下拉浮层：限制最大高度，避免选项多时覆盖顶部导航/其他区域 */
.page-switch-popper {
  max-height: 320px;
  z-index: 2100 !important;
}
</style>
