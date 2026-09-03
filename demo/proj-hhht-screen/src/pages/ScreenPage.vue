<script setup lang="ts">
// 配置驱动大屏骨架：读取 AI 组装的 project.json，按 regions 真正渲染组件资产
// 布局：左列 / 中列(GIS) / 右列 + 底部横条（油气管道大屏通用骨架）
import { onBeforeUnmount, onMounted, ref } from 'vue';
import project from '../config/project.json';
import { createDataSource, type DataSource } from '../core/data-bridge';

interface Region {
  id: string;
  zone: string;
  component: string;
  title?: string;
  binding: { type: 'rest' | 'mqtt'; url?: string; topic?: string; poll?: number };
}

const pages = (project as any).pages ?? [];
const regions: Region[] = pages[0]?.regions ?? [];
const zones = new Set(regions.map((r) => r.zone));

const leftRegions = regions.filter((r) => r.zone.startsWith('left'));
const rightRegions = regions.filter((r) => r.zone.startsWith('right'));
const centerRegions = regions.filter((r) => r.zone.startsWith('center'));
const bottomRegions = regions.filter((r) => r.zone.startsWith('bottom'));

// 动态加载组件资产（导出时已按需带入 src/components/）
const comps = import.meta.glob('../components/**/*.vue', { eager: true });
function resolveComp(name: string) {
  for (const [p, m] of Object.entries(comps)) {
    if (p.endsWith('/' + name + '.vue')) return (m as any).default;
  }
  return null;
}

const sources = ref<Record<string, DataSource | null>>({});
onMounted(() => {
  for (const r of regions) sources.value[r.id] = createDataSource(r.binding);
});
onBeforeUnmount(() => Object.values(sources.value).forEach((s) => s?.destroy?.()));

const title = (project as any)?.project?.name || (project as any)?.name || '智慧大屏';
const envName = (project as any)?.project?.env || '';
</script>

<template>
  <div class="screen">
    <header class="top">
      <span class="t">{{ title }}</span>
      <span class="e">{{ envName }}</span>
    </header>
    <main class="body">
      <div class="col">
        <section v-for="r in leftRegions" :key="r.id" class="panel">
          <component :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
        </section>
      </div>
      <div class="col center">
        <section v-for="r in centerRegions" :key="r.id" class="panel">
          <component :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
        </section>
      </div>
      <div class="col">
        <section v-for="r in rightRegions" :key="r.id" class="panel">
          <component :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
        </section>
      </div>
    </main>
    <footer v-if="bottomRegions.length" class="bottom">
      <section v-for="r in bottomRegions" :key="r.id" class="panel">
        <component :is="resolveComp(r.component)" :title="r.title" :source="sources[r.id] || null" />
      </section>
    </footer>
  </div>
</template>

<style scoped>
.screen { height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
.top { height: 52px; flex: none; display: flex; align-items: center; justify-content: center; background: var(--panel); border-bottom: 1px solid var(--border); position: relative; }
.top .t { font-size: 22px; font-weight: 700; letter-spacing: 4px; color: var(--text); }
.top .e { position: absolute; right: 16px; font-size: 12px; color: var(--text2); }
.body { flex: 1; display: flex; gap: 12px; padding: 12px 12px 6px; min-height: 0; }
.col { flex: none; width: 340px; display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.col.center { flex: 1; width: auto; }
.bottom { flex: none; height: 220px; display: flex; gap: 12px; padding: 6px 12px 12px; min-height: 0; }
.bottom .panel { flex: 1; }
.panel { background: var(--panel); border: 1px solid var(--border); border-radius: 8px; display: flex; flex-direction: column; min-height: 0; overflow: hidden; flex: 1; }
.panel > :deep(*) { flex: 1; min-height: 0; }
</style>
