<script setup lang="ts">
import { MOODS, mindMoodOf, shiftDate, type MoodKey, type PleasantPlan } from '@app/shared';
import { computed, ref } from 'vue';
import MindArt from '../MindArt.vue';
import MindSheet from '../MindSheet.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel, mondayOf } from '../util';
import { useMindStore } from '@/stores/mind';

/** 愉快活动：从点子里挑一件（或自己写）排进日子；到日子做完，记下当时的感觉；过了日子还挂着的挪到今天 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const today = computed(() => mind.today);

// —— 排一件 ——
const title = ref('');
const when = ref(0);
const custom = ref('');
const WHEN = computed(() => {
  const sat = shiftDate(mondayOf(today.value), 5);
  return [
    { label: '今天', date: today.value },
    { label: '明天', date: shiftDate(today.value, 1) },
    { label: '后天', date: shiftDate(today.value, 2) },
    { label: '这个周六', date: sat >= today.value ? sat : shiftDate(sat, 7) },
  ];
});
const date = computed(() => (when.value === 4 ? custom.value : WHEN.value[when.value]?.date) || today.value);
function plan() {
  mind.planPleasant(title.value, date.value < today.value ? today.value : date.value);
  mind.addIdea(title.value);
  title.value = '';
}

const upcoming = computed(() => data.value.pleasant.filter((p) => !p.doneAt && p.date >= today.value).sort((a, b) => a.date.localeCompare(b.date)));
const overdue = computed(() => data.value.pleasant.filter((p) => !p.doneAt && p.date < today.value));
const done = computed(() => data.value.pleasant.filter((p) => p.doneAt).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 30));

/** 做过的里哪几件感觉最好（同名的合在一起） */
const best = computed(() => {
  const by = new Map<string, number[]>();
  for (const p of data.value.pleasant) if (p.doneAt && p.felt) by.set(p.title, [...(by.get(p.title) ?? []), mindMoodOf(p.felt)?.value ?? 3]);
  return [...by]
    .map(([t, vs]) => ({ title: t, n: vs.length, v: vs.reduce((a, b) => a + b, 0) / vs.length }))
    .filter((x) => x.v >= 4)
    .sort((a, b) => b.v - a.v || b.n - a.n)
    .slice(0, 4);
});

// —— 做完了 ——
const finishing = ref<PleasantPlan | null>(null);
const felt = ref<MoodKey>('good');
const note = ref('');
const finished = ref<PleasantPlan | null>(null);
const sheet = computed({ get: () => !!finishing.value, set: (v) => !v && (finishing.value = null) });
function startFinish(p: PleasantPlan) {
  finishing.value = p;
  felt.value = 'good';
  note.value = '';
}
function finish() {
  const p = finishing.value;
  if (!p) return;
  mind.finishPleasant(p.id, felt.value, note.value);
  finished.value = data.value.pleasant.find((x) => x.id === p.id) ?? null;
  finishing.value = null;
}
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper">
      <div class="mind-row">
        <div class="flex-1 text-[18px] font-800">排一件让你开心的事</div>
        <MindArt name="hobby" :size="64" />
      </div>
      <input v-model="title" class="mind-field mt-3" maxlength="40" placeholder="写一件，或者从下面挑" />
      <div class="mind-chips mt-3">
        <button v-for="i in data.pleasantIdeas.slice(0, 16)" :key="i" class="mind-chip" :class="{ on: title === i }" @click="title = i">{{ i }}</button>
      </div>
      <label class="mind-label">哪天做</label>
      <div class="mind-chips">
        <button v-for="(w, i) in WHEN" :key="w.label" class="mind-chip" :class="{ on: when === i }" @click="when = i">{{ w.label }}</button>
        <button class="mind-chip" :class="{ on: when === 4 }" @click="when = 4">挑日子</button>
      </div>
      <input v-if="when === 4" v-model="custom" type="date" class="mind-field mt-2.5" :min="today" />
      <button class="mind-btn block mt-4" :disabled="!title.trim()" @click="plan">排进{{ dayLabel(date, today) }}</button>
    </section>

    <section v-if="finished" class="mind-card mt-3.5 text-center">
      <MindArt :mood="finished.felt" :size="64" class="mx-auto" />
      <div class="text-[17px] font-800 mt-2">「{{ finished.title }}」做完了</div>
      <div class="flex gap-2 justify-center mt-3 flex-wrap">
        <ShareToHer tool="pleasant" :text="`做完了：${finished.title}，感觉${mindMoodOf(finished.felt)?.label ?? ''}${finished.note ? `。${finished.note}` : ''}`" />
        <button class="mind-btn soft" @click="finished = null">好</button>
      </div>
    </section>

    <template v-if="overdue.length">
      <div class="mind-h">过了日子还挂着</div>
      <section v-for="p in overdue" :key="p.id" class="mind-card plan late">
        <div class="flex-1 min-w-0">
          <div class="font-800 truncate">{{ p.title }}</div>
          <div class="mind-muted">原本排在{{ dayLabel(p.date, today) }}</div>
        </div>
        <button class="mind-btn small" @click="mind.movePleasant(p.id, today)">今天补上</button>
        <button class="del" aria-label="删掉" @click="mind.dropPleasant(p.id)"><span class="i-lucide-x" /></button>
      </section>
    </template>

    <div class="mind-h">排着的</div>
    <div v-if="!upcoming.length" class="mind-empty">还空着。上面挑一件，排进这几天。</div>
    <section v-for="p in upcoming" :key="p.id" class="mind-card plan">
      <div class="when">{{ dayLabel(p.date, today) }}</div>
      <div class="flex-1 min-w-0 font-800 truncate">{{ p.title }}</div>
      <button class="mind-btn small" @click="startFinish(p)">做完了</button>
      <button class="del" aria-label="删掉" @click="mind.dropPleasant(p.id)"><span class="i-lucide-x" /></button>
    </section>

    <template v-if="best.length">
      <div class="mind-h">做完最开心的</div>
      <section class="mind-card">
        <div v-for="b in best" :key="b.title" class="mind-row py-1.5">
          <span class="i-lucide-sparkles text-[#f0b93a] text-[18px]" />
          <span class="flex-1 font-700">{{ b.title }}</span>
          <span class="mind-muted">做过 {{ b.n }} 次</span>
          <button class="mind-chip" @click="title = b.title">再排一次</button>
        </div>
      </section>
    </template>

    <div class="mind-h">做过的</div>
    <div v-if="!done.length" class="mind-empty">做完一件，回来点「做完了」，这里会攒起来。</div>
    <section v-for="p in done" :key="p.id" class="mind-card plan">
      <MindArt v-if="p.felt" :mood="p.felt" :size="38" />
      <div class="flex-1 min-w-0">
        <div class="font-800 truncate">{{ p.title }}</div>
        <div class="mind-muted truncate">{{ dayLabel(p.date, today) }}{{ p.note ? ` · ${p.note}` : '' }}</div>
      </div>
    </section>

    <MindSheet v-model:open="sheet" :title="finishing ? `「${finishing.title}」感觉怎么样` : ''">
      <div class="grid grid-cols-5 gap-1">
        <button v-for="m in MOODS" :key="m.key" class="face" :class="{ on: felt === m.key }" @click="felt = m.key">
          <MindArt :mood="m.key" :size="50" />
          <span>{{ m.label }}</span>
        </button>
      </div>
      <textarea v-model="note" class="mind-field mt-4" rows="3" maxlength="300" placeholder="当时的样子、最开心的那一刻" />
      <button class="mind-btn block mt-4" @click="finish">记下</button>
    </MindSheet>
  </div>
</template>

<style scoped>
.plan {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 14px 14px 18px;
}
.plan + .plan {
  margin-top: 10px;
}
.plan.late {
  background: #fbe7c4;
}
.when {
  flex-shrink: 0;
  padding: 4px 10px;
  border-radius: 12px;
  background: var(--m-paper);
  font-size: 13px;
  font-weight: 800;
}
.del {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--m-ink-3);
}
.face {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 0;
  border-radius: 18px;
  font-size: 13px;
  font-weight: 700;
  opacity: 0.55;
}
.face.on {
  opacity: 1;
  background: var(--m-card);
}
</style>
