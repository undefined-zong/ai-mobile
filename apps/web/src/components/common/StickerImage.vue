<script setup lang="ts">
import { ref, watch } from 'vue';

/**
 * 一张表情包：图是链接，按方框显示（长的扁的都缩进框里）；加载不出来（链接失效、没网）时写名字。
 *
 * 不用浏览器自带的懒加载（loading="lazy"）：iOS 的 WebKit 判断图在不在屏幕里时，放在能滚动的框里的图
 * （输入栏的表情面板、我的 → 表情包）经常判成不在，图一直不去下载，也不报错，格子里只剩空白和名字。
 * 表情包就那几套、链接是固定的，下过一次就有缓存，直接加载。
 */
const props = withDefaults(defineProps<{ name: string; url: string; size?: number }>(), { size: 120 });
const failed = ref(false);
const loaded = ref(false);
watch(
  () => props.url,
  () => {
    failed.value = false;
    loaded.value = false;
  },
);
</script>

<template>
  <span v-if="failed" class="sticker-miss" :style="{ maxWidth: `${size}px` }">[{{ name }}]</span>
  <img
    v-else
    class="sticker-img"
    :class="{ loading: !loaded }"
    :src="url"
    :alt="name"
    :title="name"
    :style="{ width: `${size}px`, height: `${size}px` }"
    decoding="async"
    referrerpolicy="no-referrer"
    draggable="false"
    @load="loaded = true"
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
/* 还在下载：垫一块浅底，看得出这里有张图在来的路上（下完就去掉，透明底的表情包不会多一块底色） */
.sticker-img.loading {
  background: var(--panel);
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
