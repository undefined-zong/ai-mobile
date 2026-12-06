<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { dayLabel, type MindDone } from './util';

/**
 * 每日日记：一天一篇，写在自己挑颜色的纸上，贴贴纸装饰（点纸上的贴纸撕下来）。
 * 往回翻能看以前每一天的。写着就存；点"写好了"算今天写完。
 */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const date = ref(store.today);
// 翻到的那天还没有一篇：放一篇空的（空着的不存，见 normalizeWellness）
watchEffect(() => {
  if (!store.data.journal.some((e) => e.date === date.value)) store.journalOf(date.value);
});
const entry = computed(() => store.data.journal.find((e) => e.date === date.value) ?? store.journalOf(date.value));
const PAPERS = ['#fffaf0', '#fdeee4', '#eef6ea', '#eaf2fb', '#f4eefb'];
const STICKERS = ['⭐', '🌙', '🌸', '🍀', '☁️', '🐱', '🍰', '🎧', '📚', '☕', '🌈', '🔥', '💌', '🎈', '🌻', '🍓'];

function touch() {
  entry.value.updatedAt = Date.now();
}
function addSticker(s: string) {
  if (entry.value.stickers.length >= 12) return;
  entry.value.stickers.push(s);
  touch();
}
function peel(i: number) {
  entry.value.stickers.splice(i, 1);
  touch();
}
/** 贴纸在纸上的位置：按序号绕着纸边摆 */
function spot(i: number) {
  const SPOTS = [
    [86, 6, -12],
    [4, 4, 10],
    [90, 78, 14],
    [2, 84, -8],
    [50, 2, 6],
    [92, 40, -6],
    [6, 46, 12],
    [70, 88, -14],
    [26, 90, 8],
    [70, 4, -4],
    [26, 4, 14],
    [48, 90, -10],
  ];
  const [x, y, r] = SPOTS[i % SPOTS.length]!;
  return { left: `${x}%`, top: `${y}%`, transform: `translate(-30%, -30%) rotate(${r}deg)` };
}
function finish() {
  const t = entry.value.text.trim();
  if (!t) return;
  touch();
  emit('done', { text: `写了 ${dayLabel(date.value)} 的日记：${t.slice(0, 160)}` });
}

const past = computed(() => store.data.journal.filter((e) => e.text.trim() && e.date !== date.value).slice(0, 30));
</script>

<template>
  <div>
    <div class="m-row">
      <span class="text-[15px] font-700 flex-1">{{ date === store.today ? '今天' : dayLabel(date) }}</span>
      <button v-if="date !== store.today" type="button" class="m-link" @click="date = store.today">回到今天</button>
      <input v-model="date" type="date" class="m-input date-sm" :max="store.today" aria-label="翻到哪天" />
    </div>

    <div class="paper mt-3" :style="{ background: entry.paper }">
      <span v-for="(s, i) in entry.stickers" :key="i" class="sticker" :style="spot(i)" role="button" :aria-label="`撕下贴纸 ${s}`" @click="peel(i)">{{ s }}</span>
      <textarea v-model="entry.text" class="page" placeholder="写下今天。" maxlength="5000" @input="touch" />
    </div>

    <div class="m-label">纸</div>
    <div class="m-row">
      <button v-for="p in PAPERS" :key="p" type="button" class="swatch" :class="{ on: entry.paper === p }" :style="{ background: p }" :aria-label="`换成这张纸`" @click="entry.paper = p; touch()" />
    </div>
    <div class="m-label">贴纸（点纸上的贴纸撕下来）</div>
    <div class="stickers">
      <button v-for="s in STICKERS" :key="s" type="button" class="st" @click="addSticker(s)">{{ s }}</button>
    </div>
    <button type="button" class="m-btn block mt-4" :disabled="!entry.text.trim()" @click="finish">写好了</button>

    <template v-if="past.length">
      <div class="m-section">往回翻</div>
      <button v-for="e in past" :key="e.id" type="button" class="past" :style="{ background: e.paper }" @click="date = e.date">
        <span class="font-700 text-[14px]">{{ dayLabel(e.date) }} <span class="ml-1">{{ e.stickers.slice(0, 4).join('') }}</span></span>
        <span class="block text-[13.5px] mt-1 leading-relaxed text-left clamp">{{ e.text }}</span>
      </button>
    </template>
  </div>
</template>

<style scoped>
.date-sm {
  width: auto;
  padding: 6px 10px;
  font-size: 13px;
}
.paper {
  position: relative;
  padding: 26px 22px;
  border-radius: 6px 22px 22px 22px;
  box-shadow: 0 2px 0 #e3ddcd, 0 8px 18px rgba(58, 47, 40, 0.08);
  background-image: repeating-linear-gradient(transparent 0 29px, rgba(58, 47, 40, 0.07) 29px 30px);
}
.page {
  position: relative;
  z-index: 1;
  width: 100%;
  min-height: 260px;
  border: 0;
  outline: none;
  resize: vertical;
  background: transparent;
  color: var(--m-ink);
  font-size: 15.5px;
  line-height: 30px;
  font-family: var(--font-serif);
}
.sticker {
  position: absolute;
  z-index: 2;
  font-size: 26px;
  cursor: pointer;
  filter: drop-shadow(0 1px 0 #fff) drop-shadow(0 2px 3px rgba(58, 47, 40, 0.18));
}
.swatch {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 2px solid var(--m-line);
}
.swatch.on {
  border-color: var(--m-ink);
}
.stickers {
  display: grid;
  grid-template-columns: repeat(8, 1fr);
  gap: 6px;
}
.st {
  aspect-ratio: 1;
  border-radius: 14px;
  border: 0;
  background: var(--m-card);
  font-size: 22px;
}
.past {
  display: block;
  width: 100%;
  padding: 14px 16px;
  border-radius: 6px 20px 20px 20px;
  border: 1.5px solid var(--m-line);
  color: var(--m-ink);
  text-align: left;
}
.past + .past {
  margin-top: 10px;
}
.clamp {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
