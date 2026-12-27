<script setup lang="ts">
import type { Character, MessagePart } from '@app/shared';
import { computed } from 'vue';
import CgArt from '@/components/figure/CgArt.vue';
import { useAssetSrc } from '@/composables/useAssetSrc';
import { usePartCard } from '@/composables/usePartCard';

/**
 * 对话专注主题里的图片：像微信那样直接发出来的一张图，不套卡片、不写说明，点开看大图（重画、识图的结果都在大图里）。
 * shot：学习、吃饭、约会卡片里画的第几张，也一张张直接发。
 */
const props = defineProps<{ part: MessagePart; character: Character; shot?: number }>();
const emit = defineEmits<{ (e: 'open'): void }>();
const { photoState, previewShots } = usePartCard(props);

const image = computed(() => (props.part.type === 'image' ? props.part : null));
const drawn = computed(() => {
  const p = props.part;
  return props.shot !== undefined && 'images' in p ? p.images?.[props.shot] : undefined;
});
const { src, missing, broken } = useAssetSrc(() => ({ key: image.value?.assetKey ?? drawn.value?.assetKey, url: drawn.value?.url }));
const drawing = computed(() => !!image.value && !image.value.generated && !image.value.error);
const label = computed(() => drawn.value?.title || image.value?.title || image.value?.caption || '图片');

function view() {
  if (props.shot !== undefined) void previewShots(props.shot);
  else emit('open');
}
</script>

<template>
  <div class="wx-image" :data-image-state="image?.error ? 'error' : drawing ? 'drawing' : 'done'">
    <!-- 识图没看成：微信发送失败的那个红色叹号，点开看原因、重试 -->
    <button v-if="photoState === 'failed'" type="button" class="fail" :aria-label="image?.seenError || '没看成'" @click="view">!</button>
    <button type="button" class="pic" :aria-label="`看大图：${label}`" @click="view">
      <img v-if="src && !missing" :src="src" :alt="label" @error="broken" />
      <span v-else-if="image?.error" class="tile"><span class="i-lucide-image-off text-[26px]" />没画出来</span>
      <span v-else-if="drawing" class="tile"><span class="spinner" /></span>
      <span v-else-if="missing || image?.generated" class="art"><CgArt :character="character" scene="library" expression="shy" /></span>
      <span v-else class="tile" />
    </button>
  </div>
</template>

<style scoped>
.wx-image {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 100%;
}
.pic {
  display: block;
  min-width: 0;
  overflow: hidden;
  border-radius: 5px;
  background: var(--bubble-ai);
}
.pic:active {
  opacity: 0.8;
}
img {
  display: block;
  width: auto;
  height: auto;
  min-width: 60px;
  min-height: 60px;
  /* 不写百分比：横图按百分比算时外面那层还是原图的宽度，右边会多出一块底 */
  max-width: min(213px, 100vw - 122px);
  max-height: 213px;
  object-fit: cover;
}
/* 还没有图时占的地方和一张竖图一样高，图出来了聊天不会跳 */
.tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 146px;
  height: 213px;
  color: var(--ink-3);
  font-size: 14px;
}
.art {
  display: block;
  width: 160px;
}
.spinner {
  width: 26px;
  height: 26px;
  border: 2.5px solid color-mix(in srgb, currentColor 28%, transparent);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
}
.fail {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--bad);
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  line-height: 22px;
}
</style>
