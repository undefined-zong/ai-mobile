<script setup lang="ts">
import { computed, ref } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { uid } from '@/utils/id';
import { dayLabel, type MindDone } from './util';

/** 感恩罐：每天投一件值得谢的事；罐子里的叶子和小心心跟着攒（最多画 48 个），也能随手抽一张 */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const text = ref('');
function drop() {
  const t = text.value.trim();
  if (!t) return;
  store.data.gratitude.unshift({ id: uid('gr'), text: t.slice(0, 300), at: Date.now() });
  emit('done', { text: `往感恩罐里投了一张：${t.slice(0, 120)}` });
  text.value = '';
}

const COLORS = ['#9cc98c', '#f08a5d', '#f2e2b8', '#f7c35c', '#f59b8b', '#b9a3e6'];
/** 罐子里一个个的位置：从底往上一层层摆，按序号算，固定不乱跳 */
const pieces = computed(() =>
  store.data.gratitude.slice(0, 48).map((g, i) => {
    const row = Math.floor(i / 6);
    const col = i % 6;
    const jitter = ((i * 37) % 9) - 4;
    return { id: g.id, x: 34 + col * 10.5 + (row % 2 ? 5 : 0) + jitter * 0.4, y: 100 - row * 8 - ((i * 13) % 5), r: ((i * 53) % 70) - 35, c: COLORS[i % COLORS.length]!, heart: i % 3 === 1 };
  }),
);

const shown = ref<string | null>(null);
const shownItem = computed(() => store.data.gratitude.find((x) => x.id === shown.value) ?? null);
function pick() {
  const list = store.data.gratitude.filter((x) => x.id !== shown.value);
  const pool = list.length ? list : store.data.gratitude;
  shown.value = pool[Math.floor(Math.random() * pool.length)]?.id ?? null;
}
function remove(id: string) {
  store.data.gratitude = store.data.gratitude.filter((x) => x.id !== id);
}
</script>

<template>
  <div>
    <div class="m-box flex flex-col items-center">
      <svg width="170" height="170" viewBox="0 0 120 120" aria-label="感恩罐" stroke-linejoin="round" stroke-linecap="round">
        <rect x="40" y="10" width="40" height="12" rx="4" fill="#eae3d3" stroke="#3a2f28" stroke-width="3" />
        <path d="M38 22 H82 Q86 28 92 36 Q96 42 96 52 V104 Q96 112 86 112 H34 Q24 112 24 104 V52 Q24 42 28 36 Q34 28 38 22 Z" fill="#eef7fb" stroke="#3a2f28" stroke-width="3" />
        <g v-for="p in pieces" :key="p.id" :transform="`translate(${p.x} ${p.y}) rotate(${p.r})`">
          <path v-if="p.heart" d="M0 3 c-6 -5 -2 -11 0 -6 c2 -5 6 1 0 6 Z" :fill="p.c" stroke="#3a2f28" stroke-width="1.4" />
          <path v-else d="M-6 0 q6 -6 12 0 q-6 6 -12 0 Z" :fill="p.c" stroke="#3a2f28" stroke-width="1.4" />
        </g>
        <path d="M33 46 q2 14 0 30" stroke="#fff" stroke-width="4" fill="none" />
      </svg>
      <div class="text-[14px]">罐子里有 {{ store.data.gratitude.length }} 张</div>
    </div>

    <div class="m-box mt-3">
      <textarea v-model="text" class="m-textarea" placeholder="今天值得谢的一件事：谁、做了什么" maxlength="300" />
      <div class="m-row mt-2">
        <button type="button" class="m-btn soft small" :disabled="!store.data.gratitude.length" @click="pick">抽一张</button>
        <span class="flex-1" />
        <button type="button" class="m-btn small" :disabled="!text.trim()" @click="drop">投进罐子</button>
      </div>
      <div v-if="shownItem" class="slip mt-3">
        <div class="text-[15px] leading-relaxed whitespace-pre-wrap">{{ shownItem.text }}</div>
        <div class="m-meta mt-1">{{ dayLabel(store.dayOf(shownItem.at)) }}</div>
      </div>
    </div>

    <template v-if="store.data.gratitude.length">
      <div class="m-section">投过的</div>
      <div v-for="g in store.data.gratitude.slice(0, 30)" :key="g.id" class="m-box">
        <div class="m-row">
          <span class="flex-1 text-[14px] leading-relaxed whitespace-pre-wrap">{{ g.text }}</span>
          <button type="button" class="m-x" aria-label="删掉" @click="remove(g.id)"><span class="i-lucide-x" /></button>
        </div>
        <div class="m-meta mt-1">{{ dayLabel(store.dayOf(g.at)) }}</div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.slip {
  padding: 14px 16px;
  border-radius: 6px 18px 18px 18px;
  background: #fffdf8;
  border: 1.5px dashed var(--m-line);
  animation: pop 0.35s var(--ease) both;
}
@keyframes pop {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.96);
  }
}
</style>
