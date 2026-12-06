<script setup lang="ts">
import { DIARY_PAPERS, shiftDate, type DiarySticker } from '@app/shared';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import MindArt from '../MindArt.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel } from '../util';
import { useMindStore } from '@/stores/mind';
import { uid } from '@/utils/id';

/**
 * 每日日记：一天一页。换纸的颜色、写字、贴贴纸（拖着挪位置，点一下再点 × 撕掉）；写着就存。
 * 左右翻到别的日子，下面"翻旧页"列着写过的每一页。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const date = ref(mind.today);
const text = ref('');
const paper = ref(DIARY_PAPERS[0]!.key);
const stickers = ref<DiarySticker[]>([]);
const selected = ref<string | null>(null);
let loading = false;

function load() {
  loading = true;
  const p = mind.diaryPage(date.value);
  text.value = p?.text ?? '';
  paper.value = p?.paper ?? DIARY_PAPERS[0]!.key;
  stickers.value = p ? p.stickers.map((s) => ({ ...s })) : [];
  selected.value = null;
  queueMicrotask(() => (loading = false));
}
watch(date, load, { immediate: true });

let timer: ReturnType<typeof setTimeout> | undefined;
function saveNow() {
  clearTimeout(timer);
  timer = undefined;
  const has = text.value.trim() || stickers.value.length || mind.diaryPage(date.value);
  if (has) mind.saveDiary({ date: date.value, text: text.value, paper: paper.value, stickers: stickers.value });
}
watch([text, paper, stickers], () => {
  if (loading) return;
  clearTimeout(timer);
  timer = setTimeout(saveNow, 600);
}, { deep: true });
onBeforeUnmount(() => timer && saveNow());

function go(days: number) {
  if (timer) saveNow();
  const next = shiftDate(date.value, days);
  if (next <= mind.today) date.value = next;
}

const color = computed(() => DIARY_PAPERS.find((p) => p.key === paper.value)?.color ?? '#fbf6e9');
const STICKERS = ['🌸', '⭐', '🍓', '☁️', '🐱', '🌙', '🍀', '🎀', '💌', '🧸', '☕', '🌈', '🍰', '🎧', '📚', '🌻', '🐾', '✨'];

// —— 贴贴纸、拖贴纸 ——
const sheet = ref<HTMLElement | null>(null);
function addSticker(kind: string) {
  stickers.value.push({ id: uid('s'), kind, x: 20 + Math.random() * 60, y: 12 + Math.random() * 30, r: Math.round(Math.random() * 30 - 15) });
}
let drag: { id: string; dx: number; dy: number; moved: boolean; startX: number; startY: number } | null = null;
function down(e: PointerEvent, s: DiarySticker) {
  const rect = sheet.value?.getBoundingClientRect();
  if (!rect) return;
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  drag = { id: s.id, dx: e.clientX - (rect.left + (s.x / 100) * rect.width), dy: e.clientY - (rect.top + (s.y / 100) * rect.height), moved: false, startX: e.clientX, startY: e.clientY };
}
function move(e: PointerEvent) {
  const rect = sheet.value?.getBoundingClientRect();
  if (!drag || !rect) return;
  if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) drag.moved = true;
  if (!drag.moved) return;
  const s = stickers.value.find((x) => x.id === drag!.id);
  if (!s) return;
  s.x = Math.min(96, Math.max(4, ((e.clientX - drag.dx - rect.left) / rect.width) * 100));
  s.y = Math.min(96, Math.max(4, ((e.clientY - drag.dy - rect.top) / rect.height) * 100));
}
function up() {
  if (drag && !drag.moved) selected.value = selected.value === drag.id ? null : drag.id;
  drag = null;
}
function tear(id: string) {
  stickers.value = stickers.value.filter((s) => s.id !== id);
  selected.value = null;
}

const pages = computed(() => [...data.value.diary].filter((p) => p.text.trim() || p.stickers.length).reverse().slice(0, 60));
</script>

<template>
  <div class="mind-scroll">
    <div class="nav">
      <button class="mind-back" aria-label="前一天" @click="go(-1)"><span class="i-lucide-chevron-left text-[24px]" /></button>
      <div class="flex-1 text-center text-[17px] font-800">{{ dayLabel(date, mind.today) }}</div>
      <button class="mind-back" :disabled="date >= mind.today" aria-label="后一天" @click="go(1)"><span class="i-lucide-chevron-right text-[24px]" /></button>
    </div>

    <div ref="sheet" class="d-page" :style="{ backgroundColor: color }" @click.self="selected = null">
      <textarea v-model="text" class="d-text" maxlength="5000" placeholder="今天……" @focus="selected = null" />
      <span
        v-for="s in stickers"
        :key="s.id"
        class="sticker"
        :class="{ sel: selected === s.id }"
        :style="{ left: `${s.x}%`, top: `${s.y}%`, transform: `translate(-50%, -50%) rotate(${s.r}deg)` }"
        @pointerdown.prevent="down($event, s)"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
      >
        {{ s.kind }}
        <button v-if="selected === s.id" class="tear" aria-label="撕掉" @pointerdown.stop @click.stop="tear(s.id)"><span class="i-lucide-x" /></button>
      </span>
    </div>

    <div class="flex gap-2 mt-3 items-center">
      <button v-for="p in DIARY_PAPERS" :key="p.key" class="paper-dot" :class="{ on: paper === p.key }" :style="{ background: p.color }" :aria-label="p.label" @click="paper = p.key" />
      <span class="mind-muted ml-auto">{{ text.length }} 字 · 写着就存</span>
    </div>
    <div class="stickers">
      <button v-for="k in STICKERS" :key="k" class="st" @click="addSticker(k)">{{ k }}</button>
    </div>
    <div class="flex justify-end mt-3">
      <ShareToHer v-if="text.trim()" tool="diary" :text="`${dayLabel(date, mind.today)}的日记：\n${text.trim()}`" />
    </div>

    <div class="mind-h">翻旧页</div>
    <div v-if="!pages.length" class="mind-empty"><MindArt name="quill" :size="70" class="mx-auto mb-2" />第一页还空着。</div>
    <button v-for="p in pages" :key="p.date" class="mind-card old mind-tap" :style="{ background: DIARY_PAPERS.find((x) => x.key === p.paper)?.color }" @click="date = p.date">
      <div class="font-800">{{ dayLabel(p.date, mind.today) }} <span class="ml-1">{{ p.stickers.slice(0, 4).map((s) => s.kind).join('') }}</span></div>
      <div class="mind-muted line-clamp-2 text-left">{{ p.text.trim() || '（只贴了贴纸）' }}</div>
    </button>
  </div>
</template>

<style scoped>
.nav {
  display: flex;
  align-items: center;
  margin-bottom: 8px;
}
.nav button:disabled {
  opacity: 0.25;
}
.d-page {
  position: relative;
  min-height: 380px;
  border-radius: 10px 28px 28px 10px;
  border: 2.5px solid var(--m-ink);
  box-shadow: 6px 6px 0 var(--m-line);
  overflow: hidden;
  background-image: repeating-linear-gradient(transparent 0 31px, rgba(43, 42, 38, 0.08) 31px 32px);
  touch-action: none;
}
.d-text {
  position: relative;
  z-index: 1;
  display: block;
  width: 100%;
  min-height: 380px;
  padding: 18px 20px;
  background: transparent;
  border: none;
  outline: none;
  resize: none;
  font-size: 17px;
  line-height: 32px;
  color: var(--m-ink);
  font-family: var(--font-serif);
  touch-action: auto;
}
.sticker {
  position: absolute;
  z-index: 2;
  font-size: 40px;
  line-height: 1;
  cursor: grab;
  user-select: none;
  filter: drop-shadow(0 2px 0 rgba(43, 42, 38, 0.25));
  touch-action: none;
}
.sticker.sel {
  outline: 2.5px dashed var(--m-ink-3);
  outline-offset: 4px;
  border-radius: 8px;
}
.tear {
  position: absolute;
  top: -16px;
  right: -16px;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--m-ink);
  color: var(--m-bg);
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.paper-dot {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 2.5px solid var(--m-line);
}
.paper-dot.on {
  border-color: var(--m-ink);
}
.stickers {
  display: grid;
  grid-template-columns: repeat(9, 1fr);
  gap: 4px;
  margin-top: 12px;
  padding: 10px;
  border-radius: 22px;
  background: var(--m-card);
}
.st {
  font-size: 26px;
  height: 40px;
  border-radius: 12px;
}
.st:active {
  background: var(--m-paper);
}
.old {
  display: block;
  width: 100%;
  text-align: left;
  padding: 14px 18px;
  border: 2px solid var(--m-line);
}
.old + .old {
  margin-top: 10px;
}
</style>
