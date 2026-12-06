<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { uid } from '@/utils/id';
import MindArt from './MindArt.vue';
import { clockText, timeLabel, type MindDone } from './util';

/**
 * 户外散步：出门点开始，回来点结束，写一句看到了什么。开始的时刻记在这台设备上，
 * 走的时候关掉 App、锁屏都照样算（回来打开还在计时）。
 */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();
const KEY = 'ai-mobile:mind:walk:v1';

const startAt = ref<number>(Number(localStorage.getItem(KEY)) || 0);
const now = ref(Date.now());
const timer = window.setInterval(() => (now.value = Date.now()), 1000);
onBeforeUnmount(() => clearInterval(timer));
const elapsed = computed(() => (startAt.value ? Math.max(0, (now.value - startAt.value) / 1000) : 0));

function start() {
  startAt.value = Date.now();
  now.value = startAt.value;
  localStorage.setItem(KEY, String(startAt.value));
}
const ending = ref(false);
const note = ref('');
function stop() {
  ending.value = true;
}
function save() {
  const seconds = elapsed.value;
  const minutes = Math.max(1, Math.round(seconds / 60));
  store.data.walks.unshift({ id: uid('walk'), startAt: startAt.value, minutes, note: note.value.trim().slice(0, 200) });
  emit('done', { text: `出门散步 ${minutes} 分钟${note.value.trim() ? `，看到：${note.value.trim().slice(0, 100)}` : ''}`, seconds });
  startAt.value = 0;
  localStorage.removeItem(KEY);
  ending.value = false;
  note.value = '';
}
function cancel() {
  startAt.value = 0;
  localStorage.removeItem(KEY);
  ending.value = false;
}

const week = computed(() => store.data.walks.filter((w) => Date.now() - w.startAt < 7 * 86400_000));
const weekMinutes = computed(() => week.value.reduce((s, w) => s + w.minutes, 0));
</script>

<template>
  <div>
    <div class="m-box flex flex-col items-center text-center py-6">
      <div class="walk-art" :class="{ moving: startAt && !ending }"><MindArt name="walk" :size="120" /></div>
      <div class="m-big-num mt-2">{{ clockText(elapsed) }}</div>
      <div class="m-meta mt-1">{{ startAt ? '走着呢，关掉 App 也照样计时' : '出门的时候点开始' }}</div>
      <template v-if="!startAt">
        <button type="button" class="m-btn mt-4" @click="start"><span class="i-lucide-footprints" />出门，开始</button>
      </template>
      <template v-else-if="!ending">
        <button type="button" class="m-btn mt-4" @click="stop"><span class="i-lucide-house" />回来了</button>
      </template>
      <div v-else class="w-full mt-4 text-left">
        <input v-model="note" class="m-input" placeholder="路上看到了什么（可以空着）" maxlength="200" @keydown.enter="save" />
        <div class="m-row mt-2">
          <button type="button" class="m-link" @click="cancel">这次算了</button>
          <span class="flex-1" />
          <button type="button" class="m-btn small" @click="save">记下来</button>
        </div>
      </div>
    </div>

    <div class="m-section">这 7 天 <small>{{ week.length }} 次 · {{ weekMinutes }} 分钟</small></div>
    <div v-if="!store.data.walks.length" class="m-empty">走完第一圈，这里一条条记着。</div>
    <div v-for="w in store.data.walks.slice(0, 20)" :key="w.id" class="m-box">
      <div class="m-row">
        <span class="i-lucide-footprints text-[var(--m-accent)]" />
        <span class="font-700 text-[14.5px]">{{ w.minutes }} 分钟</span>
        <span class="m-meta flex-1">{{ timeLabel(w.startAt) }}</span>
      </div>
      <div v-if="w.note" class="text-[13.5px] mt-1 leading-relaxed">{{ w.note }}</div>
    </div>
  </div>
</template>

<style scoped>
.walk-art.moving {
  animation: bob 1.2s ease-in-out infinite;
}
@keyframes bob {
  50% {
    transform: translateY(-5px) rotate(2deg);
  }
}
</style>
