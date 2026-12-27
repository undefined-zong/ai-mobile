<script setup lang="ts">
import type { VideoHit } from '@app/shared';

/** 看片邀请只有片名：搜 B 站的真实视频，挑一个去一起观影 */
defineProps<{ title: string; searching: boolean; error: string; hits: VideoHit[] }>();
const show = defineModel<boolean>('show', { required: true });
const emit = defineEmits<{ (e: 'choose', hit: VideoHit): void; (e: 'without-link'): void }>();
</script>

<template>
  <van-popup v-model:show="show" position="bottom" round teleport="body" :style="{ maxHeight: '80%' }">
    <div class="p-4">
      <div class="font-600 text-[15px] mb-1">找《{{ title }}》的片源</div>
      <div class="text-[12px] text-ink-3 mb-3">B 站的真实视频，点一个就去一起观影；没连云端 Hub 时只在每小时更新的片单里找</div>
      <div v-if="searching" class="text-[13px] text-ink-3 py-6 text-center">在 B 站搜…</div>
      <div v-else-if="error" class="text-[13px] text-bad mb-3">{{ error }}</div>
      <button v-for="h in hits" :key="h.bvid" class="hit press" @click="emit('choose', h)">
        <img referrerpolicy="no-referrer" loading="lazy" :src="h.cover" alt="" />
        <div class="flex-1 min-w-0 text-left">
          <div class="text-[13.5px] leading-snug line-clamp-2">{{ h.title }}</div>
          <div class="text-[12px] text-ink-3 truncate">{{ h.author }} · {{ h.duration }} · {{ h.plays.toLocaleString('zh-CN') }} 播放</div>
        </div>
      </button>
      <div v-if="!searching && !hits.length && !error" class="text-[13px] text-ink-3 py-4 text-center">片单里没有，换个办法：</div>
      <div v-if="!searching" class="flex gap-2 mt-3">
        <a class="flex-1 h-9 rounded-full bg-panel text-ink text-[13px] press flex items-center justify-center" :href="`https://search.bilibili.com/all?keyword=${encodeURIComponent(title)}`" target="_blank" rel="noopener">去 B 站搜</a>
        <a class="flex-1 h-9 rounded-full bg-panel text-ink text-[13px] press flex items-center justify-center" :href="`https://www.youtube.com/results?search_query=${encodeURIComponent(title)}`" target="_blank" rel="noopener">去 YouTube 搜</a>
        <button class="flex-1 h-9 rounded-full bg-panel text-[13px] press" @click="emit('without-link')">逛片单 / 贴链接</button>
      </div>
    </div>
  </van-popup>
</template>

<style scoped>
/* 搜到的 B 站视频 */
.hit {
  display: flex;
  gap: 10px;
  width: 100%;
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
  align-items: center;
}
.hit img {
  width: 96px;
  height: 60px;
  border-radius: 8px;
  object-fit: cover;
  background: var(--panel);
  flex-shrink: 0;
}
</style>
