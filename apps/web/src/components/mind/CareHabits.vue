<script setup lang="ts">
import { computed, ref } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { uid } from '@/utils/id';
import type { MindDone } from './util';

/** 关爱习惯：每天要做到的那几件，一项项打勾；每项连着几天；能加、能删、能改名 */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const habits = computed(() => store.data.careHabits);
const doneCount = computed(() => habits.value.filter((h) => store.careToday.has(h.id)).length);
const allDone = computed(() => habits.value.length > 0 && doneCount.value === habits.value.length);

function toggle(id: string) {
  const was = allDone.value;
  store.toggleCare(id);
  // 全勾上的那一下算做完一次（今天第一次全勾上）
  if (!was && allDone.value && !store.doneToday.has('care')) emit('done', { text: `关爱习惯今天全部打勾：${habits.value.map((h) => h.name).join('、')}` });
}

const editing = ref(false);
const newName = ref('');
function add() {
  const n = newName.value.trim().slice(0, 16);
  if (!n) return;
  store.data.careHabits.push({ id: uid('care'), name: n });
  newName.value = '';
}
function rename(id: string, name: string) {
  const h = store.data.careHabits.find((x) => x.id === id);
  if (h && name.trim()) h.name = name.trim().slice(0, 16);
}
function remove(id: string) {
  store.data.careHabits = store.data.careHabits.filter((x) => x.id !== id);
}
</script>

<template>
  <div>
    <div class="m-box">
      <div class="m-row">
        <div class="flex-1">
          <div class="text-[14px] font-700">今天 {{ doneCount }} / {{ habits.length }}</div>
          <div class="bar mt-2"><span :style="{ width: `${habits.length ? (doneCount / habits.length) * 100 : 0}%` }" /></div>
        </div>
        <button type="button" class="m-link" @click="editing = !editing">{{ editing ? '改好了' : '改清单' }}</button>
      </div>
    </div>

    <div class="mt-3 grid gap-2">
      <template v-if="!editing">
        <button v-for="h in habits" :key="h.id" type="button" class="habit" :class="{ on: store.careToday.has(h.id) }" @click="toggle(h.id)">
          <span class="check"><span v-if="store.careToday.has(h.id)" class="i-lucide-check" /></span>
          <span class="flex-1 text-left text-[15.5px] font-600">{{ h.name }}</span>
          <span v-if="store.careStreak(h.id) > 1" class="streak"><span class="i-lucide-flame" />{{ store.careStreak(h.id) }} 天</span>
        </button>
      </template>
      <template v-else>
        <div v-for="h in habits" :key="h.id" class="m-row">
          <input :value="h.name" class="m-input flex-1" maxlength="16" @change="rename(h.id, ($event.target as HTMLInputElement).value)" />
          <button type="button" class="m-x" aria-label="删掉" @click="remove(h.id)"><span class="i-lucide-trash-2" /></button>
        </div>
        <div class="m-row">
          <input v-model="newName" class="m-input flex-1" placeholder="加一项" maxlength="16" @keydown.enter="add" />
          <button type="button" class="m-btn small" :disabled="!newName.trim()" @click="add">加上</button>
        </div>
      </template>
    </div>
    <div v-if="!habits.length && !editing" class="m-empty">清单空着。点"改清单"加几项每天要做到的事。</div>
  </div>
</template>

<style scoped>
.bar {
  height: 8px;
  border-radius: 99px;
  background: #fffdf8;
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--m-good);
  transition: width 0.3s var(--ease);
}
.habit {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 18px;
  border-radius: 22px;
  border: 0;
  background: var(--m-card);
  color: var(--m-ink);
}
.check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2px solid var(--m-ink-3);
  color: #fff;
  font-size: 16px;
}
.habit.on .check {
  background: var(--m-good);
  border-color: var(--m-good);
}
.habit.on {
  background: color-mix(in srgb, var(--m-good) 14%, var(--m-card));
}
.streak {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 12.5px;
  color: var(--m-accent);
}
</style>
