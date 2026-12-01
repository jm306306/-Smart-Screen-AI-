<script setup lang="ts">
/**
 * HudIcon —— 大屏自绘图标集（24×24 线框，stroke 跟随 currentColor）
 *
 * 为什么不直接用 iconify：大屏面板图标需要统一的"线宽 1.6 + 方角"工业语汇，
 * 且离线部署环境不应依赖图标 CDN。这里把常用语义图标全部内联，按 name 取用。
 *
 * 命名约定：面板/列表传 `hud:<name>`，ScreenPage 与 FreeStatCard 会自动路由到这里。
 */
import { computed } from 'vue';

type IconName =
  | 'alarm' | 'device' | 'people' | 'pipe' | 'tank' | 'energy'
  | 'quality' | 'trend' | 'clock' | 'shield' | 'chart' | 'flow' | 'map' | 'valve'
  | 'factory' | 'gauge' | 'temp' | 'eye';

const props = withDefaults(defineProps<{ name: string; size?: number | string; color?: string }>(), {
  size: 16,
  color: 'currentColor',
});

const key = computed<IconName>(() => (props.name || '').replace(/^hud:/, '') as IconName);
const px = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size));
</script>

<template>
  <svg class="hud-icon" :width="px" :height="px" viewBox="0 0 24 24" fill="none"
    :stroke="color" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true">
    <!-- 告警：三角 + 感叹 -->
    <g v-if="key === 'alarm'">
      <path d="M12 3.5 21 20H3L12 3.5Z" />
      <path d="M12 9v5.2M12 16.6v.8" />
    </g>
    <!-- 设备：齿轮 -->
    <g v-else-if="key === 'device'">
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.8v3.4M12 17.8v3.4M2.8 12h3.4M17.8 12h3.4" />
      <path d="M5.1 5.1 7.5 7.5M16.5 16.5l2.4 2.4M18.9 5.1 16.5 7.5M7.5 16.5 5.1 18.9" />
    </g>
    <!-- 人员 -->
    <g v-else-if="key === 'people'">
      <circle cx="9" cy="8" r="3.2" />
      <path d="M4 20c0-3.2 2.2-5.2 5-5.2s5 2 5 5.2M16 6.6a3 3 0 0 1 0 5.6M17 14.8c2.2.5 3.4 2.3 3.4 5.2" />
    </g>
    <!-- 管道：弯管 + 法兰 -->
    <g v-else-if="key === 'pipe'">
      <path d="M3 5.4h4.6a6.6 6.6 0 0 1 6.6 6.6v6.6h6.8" />
      <path d="M10.4 2.4v6M18 15.6v6" />
    </g>
    <!-- 储罐：立式罐 + 液位 + 顶部接管 -->
    <g v-else-if="key === 'tank'">
      <path d="M6.4 9c0-1 2.5-1.8 5.6-1.8s5.6.8 5.6 1.8v8.6c0 1-2.5 1.8-5.6 1.8s-5.6-.8-5.6-1.8V9Z" />
      <path d="M6.4 13.4c2 .9 9.2.9 11.2 0" />
      <path d="M9.8 4.4h4.4M12 4.4v2.8" />
    </g>
    <!-- 能源：闪电 -->
    <g v-else-if="key === 'energy'">
      <path d="M13.6 2.8 6.4 13.2h4.6L10.4 21.2l7.2-10.6h-4.6L13.6 2.8Z" />
    </g>
    <!-- 质量：盾 + 勾 -->
    <g v-else-if="key === 'quality'">
      <path d="M12 3.2 19.2 6v6.4c0 4-3 6.6-7.2 8.4-4.2-1.8-7.2-4.4-7.2-8.4V6L12 3.2Z" />
      <path d="M8.8 12.2 11 14.4l4.4-4.8" />
    </g>
    <!-- 趋势：折线 + 箭头 -->
    <g v-else-if="key === 'trend'">
      <path d="M3 17.4 8.4 11.6l3.6 3.4L20.8 6" />
      <path d="M15.2 6h5.6v5.6" />
    </g>
    <!-- 时钟 -->
    <g v-else-if="key === 'clock'">
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.4V12l3.4 2" />
    </g>
    <!-- 安全：盾 + 网格 -->
    <g v-else-if="key === 'shield'">
      <path d="M12 3.2 19.2 6v6c0 4.4-3 7-7.2 8.8C7.8 19 4.8 16.4 4.8 12V6L12 3.2Z" />
      <path d="M9 11.6 12 10l3 1.6v3.2L12 16.6 9 15V11.6Z" />
    </g>
    <!-- 统计柱 -->
    <g v-else-if="key === 'chart'">
      <path d="M4 20V11M9.6 20V6M15.2 20v-6.4M20.8 20V8.4" />
      <path d="M3 20h18" />
    </g>
    <!-- 流向：主管 + 分支 -->
    <g v-else-if="key === 'flow'">
      <path d="M3 12h5M11 12h10M8 12V6.4h4M8 12v5.6h4" />
      <circle cx="19.2" cy="12" r="1.8" />
    </g>
    <!-- 地图：定位 -->
    <g v-else-if="key === 'map'">
      <path d="M12 21s6.4-6.2 6.4-10.4A6.4 6.4 0 0 0 5.6 10.6C5.6 14.8 12 21 12 21Z" />
      <circle cx="12" cy="10.4" r="2.4" />
    </g>
    <!-- 阀：阀体 + 手轮 -->
    <g v-else-if="key === 'valve'">
      <circle cx="12" cy="14" r="3.2" />
      <path d="M3 14h5.6M15.2 14h5.8M12 10.8V7.2M8.4 5.6h7.2" />
    </g>
    <!-- 生产：厂房 -->
    <g v-else-if="key === 'factory'">
      <path d="M3 18.6h18M4.6 18.6V11l4.2-2v2l4.2-2v2l4.2-2v9.6" />
      <path d="M7.2 15.6h2M12 15.6h2" />
    </g>
    <!-- 仪表：表盘 + 指针 -->
    <g v-else-if="key === 'gauge'">
      <path d="M3.8 16.8a8.2 8.2 0 0 1 16.4 0" />
      <path d="M3 16.8h18M12 16.8 16.2 10.6" />
      <circle cx="12" cy="16.8" r="1.6" />
    </g>
    <!-- 温度 -->
    <g v-else-if="key === 'temp'">
      <path d="M10.6 5a1.4 1.4 0 0 1 2.8 0v8.2a3.2 3.2 0 1 1-2.8 0V5Z" />
      <path d="M12 12.6V6.4M12 17.4h.1" />
    </g>
    <!-- 监视 -->
    <g v-else-if="key === 'eye'">
      <path d="M2.8 12c2.8-4 6-6 9.2-6s6.4 2 9.2 6c-2.8 4-6 6-9.2 6s-6.4-2-9.2-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </g>
  </svg>
</template>

<style scoped>
.hud-icon { display: block; flex: none; }
</style>
