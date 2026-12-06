<script setup lang="ts">
import { useAssetSrc } from '@/composables/useAssetSrc';

/** 宝盒里一张照片（本机素材库里的） */
const props = defineProps<{ assetKey: string; alt?: string }>();
const { src } = useAssetSrc(() => ({ key: props.assetKey }));
</script>

<template>
  <img v-if="src" :src="src" :alt="alt ?? '照片'" class="treasure-photo" />
  <span v-else class="treasure-photo empty"><span class="i-lucide-image" /></span>
</template>

<style scoped>
.treasure-photo {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.treasure-photo.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--m-ink-3);
  background: var(--m-card-2);
}
</style>
