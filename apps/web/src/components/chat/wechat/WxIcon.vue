<script setup lang="ts">
/**
 * 对话专注主题的图标：照着微信截图里的形状描的（坐标是截图里的像素，3 个像素 = 1pt）。
 * voice、keyboard、smile、plus 是一样大的圆圈；wave 是语音消息里不带圆圈的声波
 */
defineProps<{ name: 'back' | 'voice' | 'keyboard' | 'smile' | 'plus' | 'more' | 'wave' }>();
</script>

<template>
  <svg v-if="name === 'back'" class="wx-icon wxi-back" viewBox="0 0 27 50" aria-hidden="true">
    <path d="M25 1.8 2 25l23 23.2" stroke-width="4.2" stroke-linejoin="round" />
  </svg>
  <svg v-else-if="name === 'more'" class="wx-icon wxi-more" viewBox="0 0 60 13" aria-hidden="true">
    <circle cx="6.4" cy="6.5" r="6.2" class="wxi-solid" /><circle cx="30" cy="6.5" r="6.2" class="wxi-solid" /><circle cx="53.6" cy="6.5" r="6.2" class="wxi-solid" />
  </svg>
  <svg v-else-if="name === 'wave'" class="wx-icon wxi-wave" viewBox="18 16 32 48" aria-hidden="true">
    <path d="M22.6 40l6.65-6.65a9.4 9.4 0 0 1 0 13.3z" class="wxi-solid" />
    <path d="M35.3 27.3a18 18 0 0 1 0 25.4" stroke-width="4.7" />
    <path d="M43.25 19.35a29.2 29.2 0 0 1 0 41.3" stroke-width="4.7" />
  </svg>
  <svg v-else class="wx-icon wxi-ring" viewBox="0 0 80 80" aria-hidden="true">
    <circle cx="40" cy="40" r="37.6" stroke-width="4.7" />
    <template v-if="name === 'voice'">
      <path d="M22.6 40l6.65-6.65a9.4 9.4 0 0 1 0 13.3z" class="wxi-solid" />
      <path d="M35.3 27.3a18 18 0 0 1 0 25.4" stroke-width="4.7" />
      <path d="M43.25 19.35a29.2 29.2 0 0 1 0 41.3" stroke-width="4.7" />
    </template>
    <template v-else-if="name === 'smile'">
      <circle cx="26" cy="28" r="6" class="wxi-solid" /><circle cx="54" cy="28" r="6" class="wxi-solid" />
      <path d="M18.7 44.4h42.6a21.4 21.4 0 0 1-42.6 0z" stroke-width="4.7" />
    </template>
    <path v-else-if="name === 'plus'" d="M20 40h40M40 20v40" stroke-width="5" />
    <template v-else>
      <path d="M22 28h5M34 28h5M46 28h5M58 28h1M22 40h5M34 40h5M46 40h5M58 40h1M28 53h24" stroke-width="5.4" />
    </template>
  </svg>
</template>

<style scoped>
.wx-icon {
  display: block;
  flex-shrink: 0;
  overflow: visible;
  fill: none;
  stroke: currentColor;
}
.wxi-solid {
  fill: currentColor;
  stroke: none;
}
.wxi-ring {
  width: 26.67px;
  height: 26.67px;
}
.wxi-back {
  width: 9px;
  height: 16.67px;
}
.wxi-more {
  width: 20px;
  height: 4.33px;
}
.wxi-wave {
  width: 12px;
  height: 18px;
}
</style>
