<script setup lang="ts">
/** 数智员工头像：按行业切换表情与配色，保证林牧/天然气/化工人格一眼可辨 */
withDefaults(defineProps<{ size?: number; icon?: string; tone?: 'green' | 'blue' | 'amber' | 'orange' }>(), {
  size: 40,
  icon: '👨‍🔧',
  tone: 'orange',
});

const TONES: Record<string, { bg: string; border: string; glow: string }> = {
  green: { bg: 'linear-gradient(135deg,#7be8bc 0%,#2fa36b 55%,#126b46 100%)', border: 'rgba(151,255,206,.7)', glow: 'rgba(47,163,107,.5)' },
  blue: { bg: 'linear-gradient(135deg,#83d6ff 0%,#2f8bd6 55%,#15508f 100%)', border: 'rgba(171,224,255,.7)', glow: 'rgba(57,148,214,.5)' },
  amber: { bg: 'linear-gradient(135deg,#ffd37a 0%,#e59b2f 55%,#a95f12 100%)', border: 'rgba(255,221,155,.7)', glow: 'rgba(229,155,47,.5)' },
  orange: { bg: 'linear-gradient(135deg,#ff9a3c 0%,#f06a1f 55%,#c84a10 100%)', border: 'rgba(255,196,120,.65)', glow: 'rgba(240,106,31,.45)' },
};
</script>

<template>
  <div
    class="ai-avatar"
    :style="{
      width: `${size}px`, height: `${size}px`,
      background: TONES[tone].bg, borderColor: TONES[tone].border,
      boxShadow: `0 0 10px ${TONES[tone].glow}, inset 0 1px 2px rgba(255,255,255,.35)`,
    }"
  >
    <span class="face" :style="{ fontSize: `${Math.round(size * 0.58)}px` }">{{ icon }}</span>
  </div>
</template>

<style scoped>
.ai-avatar {
  flex: none;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid;
  overflow: hidden;
}
.face {
  line-height: 1;
  filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.35));
}
</style>
