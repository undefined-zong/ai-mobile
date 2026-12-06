<script setup lang="ts">
import { JOY_IDEAS } from '@app/shared';
import { computed, ref } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { uid } from '@/utils/id';
import { dayLabel, type MindDone } from './util';

/** 愉快活动：列出让你开心的事，排上日子，做完打勾（写一句怎么样） */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const title = ref('');
const date = ref('');
function add(t = title.value) {
  const name = t.trim().slice(0, 40);
  if (!name) return;
  store.data.joys.unshift({ id: uid('joy'), title: name, date: date.value, doneAt: null, note: '', createdAt: Date.now() });
  title.value = '';
}
const ideas = computed(() => JOY_IDEAS.filter((i) => !store.data.joys.some((j) => !j.doneAt && j.title === i)).slice(0, 8));

const planned = computed(() => store.data.joys.filter((j) => !j.doneAt && j.date).sort((a, b) => a.date.localeCompare(b.date)));
const loose = computed(() => store.data.joys.filter((j) => !j.doneAt && !j.date));
const done = computed(() => store.data.joys.filter((j) => j.doneAt).sort((a, b) => b.doneAt! - a.doneAt!).slice(0, 12));
const weekDone = computed(() => store.data.joys.filter((j) => j.doneAt && Date.now() - j.doneAt < 7 * 86400_000).length);

const finishing = ref<string | null>(null);
const note = ref('');
function finish(id: string) {
  const j = store.data.joys.find((x) => x.id === id);
  if (!j) return;
  j.doneAt = Date.now();
  j.note = note.value.trim();
  finishing.value = null;
  note.value = '';
  emit('done', { text: `做了一件愉快活动：${j.title}${j.note ? `，写了：${j.note}` : ''}` });
}
function setDate(id: string, d: string) {
  const j = store.data.joys.find((x) => x.id === id);
  if (j) j.date = d;
}
function remove(id: string) {
  store.data.joys = store.data.joys.filter((x) => x.id !== id);
}
</script>

<template>
  <div>
    <div class="m-box">
      <input v-model="title" class="m-input" placeholder="一件让你开心的事" maxlength="40" @keydown.enter="add()" />
      <div class="m-row mt-2">
        <input v-model="date" type="date" class="m-input flex-1" :min="store.today" aria-label="排在哪天" />
        <button type="button" class="m-btn small" :disabled="!title.trim()" @click="add()">加上</button>
      </div>
      <div class="m-label">点子</div>
      <div class="m-chips">
        <button v-for="i in ideas" :key="i" type="button" class="m-chip" @click="add(i)"><span class="i-lucide-plus text-[12px]" />{{ i }}</button>
      </div>
    </div>

    <div class="m-section">排上日子的 <small>这 7 天做了 {{ weekDone }} 件</small></div>
    <div v-if="!planned.length" class="m-empty">给上面的事排个日子，这里按日子排好。</div>
    <div v-for="j in planned" :key="j.id" class="m-box">
      <div class="m-row">
        <span class="when" :class="{ today: j.date === store.today, late: j.date < store.today }">{{ j.date === store.today ? '今天' : dayLabel(j.date) }}</span>
        <span class="flex-1 font-700 text-[15px]">{{ j.title }}</span>
        <button type="button" class="m-btn small" @click="finishing = finishing === j.id ? null : j.id">做完了</button>
      </div>
      <div v-if="finishing === j.id" class="mt-2">
        <input v-model="note" class="m-input" placeholder="怎么样？写一句（可以空着）" maxlength="120" @keydown.enter="finish(j.id)" />
        <button type="button" class="m-btn block mt-2" @click="finish(j.id)">打勾</button>
      </div>
      <div class="m-row mt-1">
        <input :value="j.date" type="date" class="m-input date-sm" aria-label="改日子" @change="setDate(j.id, ($event.target as HTMLInputElement).value)" />
        <span class="flex-1" />
        <button type="button" class="m-x" aria-label="删掉" @click="remove(j.id)"><span class="i-lucide-trash-2" /></button>
      </div>
    </div>

    <template v-if="loose.length">
      <div class="m-section">还没排日子</div>
      <div v-for="j in loose" :key="j.id" class="m-box">
        <div class="m-row">
          <span class="flex-1 font-700 text-[15px]">{{ j.title }}</span>
          <input type="date" class="m-input date-sm" :min="store.today" aria-label="排在哪天" @change="setDate(j.id, ($event.target as HTMLInputElement).value)" />
          <button type="button" class="m-x" aria-label="删掉" @click="remove(j.id)"><span class="i-lucide-trash-2" /></button>
        </div>
      </div>
    </template>

    <template v-if="done.length">
      <div class="m-section">做完的</div>
      <div v-for="j in done" :key="j.id" class="m-box done">
        <div class="m-row">
          <span class="i-lucide-circle-check text-[18px] text-[var(--m-good)]" />
          <span class="flex-1 text-[14.5px]">{{ j.title }}</span>
          <span class="m-meta">{{ dayLabel(store.dayOf(j.doneAt!)) }}</span>
        </div>
        <div v-if="j.note" class="m-meta mt-1">{{ j.note }}</div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.when {
  flex-shrink: 0;
  padding: 3px 10px;
  border-radius: 99px;
  background: #fffdf8;
  font-size: 12.5px;
  color: var(--m-ink-2);
}
.when.today {
  background: var(--m-accent);
  color: #fff;
}
.when.late {
  color: #d9706a;
}
.date-sm {
  width: auto;
  padding: 6px 10px;
  font-size: 13px;
}
</style>
