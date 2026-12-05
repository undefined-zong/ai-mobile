<script setup lang="ts">
import { ref, watch } from 'vue';

/** 一张表情包：图是链接，按方框显示（长的扁的都缩进框里）；加载不出来（链接失效、没网）时写名字 */
const props = withDefaults(defineProps<{ name: string; url: string; size?: number }>(), { size: 120 });
const failed = ref(false);
watch(
  () => props.url,
  () => {
    failed.value = false;
  },
);
</script>

<template>
  <span v-if="failed" class="sticker-miss" :style="{ maxWidth: `${size}px` }">[{{ name }}]</span>
  <img
    v-else
    class="sticker-img"
    :src="url"
    :alt="name"
    :title="name"
    :style="{ width: `${size}px`, height: `${size}px` }"
    loading="lazy"
    decoding="async"
    referrerpolicy="no-referrer"
    draggable="false"
    @error="failed = true"
  />
</template>

<style scoped>
/* 先占好方框：图还没下载完时高度就是对的，聊天不会跳 */
.sticker-img {
  display: block;
  border-radius: 6px;
  object-fit: contain;
  -webkit-user-drag: none;
}
.sticker-miss {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-3);
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
