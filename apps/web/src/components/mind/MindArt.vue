<script setup lang="ts">
import { MOODS } from '@app/shared';
import { computed } from 'vue';
import { ART, moodFace, skyIcon, waveIcon } from './art';

/**
 * 心理页的一张插画（art.ts 里手写的 SVG）：name 是工具插画；mood / sky / wave 是心情小猫脸、天色、浪。
 * 描边统一在这里给：深色、圆头、圆角。
 */
const props = withDefaults(defineProps<{ name?: string; mood?: string; sky?: string; wave?: string; size?: number | string }>(), { size: 96 });

const inner = computed(() => {
  if (props.mood) return moodFace(props.mood, MOODS.find((m) => m.key === props.mood)?.color ?? '#ddd');
  if (props.sky) return skyIcon(props.sky);
  if (props.wave) return waveIcon(props.wave);
  return ART[props.name ?? ''] ?? '';
});
const px = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size));
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <svg
    class="mind-art"
    viewBox="0 0 120 120"
    :width="px"
    :height="px"
    fill="none"
    stroke="#2b2a26"
    stroke-width="3"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    v-html="inner"
  />
</template>

<style scoped>
.mind-art {
  display: block;
  flex-shrink: 0;
  overflow: visible;
}
</style>
