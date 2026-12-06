<script setup lang="ts">
import { ANX_WAVES, MOOD_WEATHER, anxietyCauses, moodBoosters, shiftDate } from '@app/shared';
import { showConfirmDialog } from 'vant';
import { computed, ref, watch } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { dayLabel, type MindDone } from './util';

/**
 * 心情日志（mood）和焦虑记录（anx）：一天一条（再记就改今天那条）。
 * 心情用天气说（暴雨 … 晴），焦虑用浪说（平静 … 风暴）；勾今天做过的事 / 为什么起浪，写一句。
 * 下面是最近两周的一排小格子，和攒出来的规律：做了哪些事的日子更晴、最常因为什么起浪。
 */
const props = defineProps<{ mode: 'mood' | 'anx' }>();
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const isMood = computed(() => props.mode === 'mood');
const levels = computed(() => (isMood.value ? MOOD_WEATHER.map((w) => ({ level: w.level, name: w.name, color: w.color, icon: w.icon })) : ANX_WAVES.map((w) => ({ level: w.level, name: w.name, color: w.color, icon: '' }))));
const list = computed(() => (isMood.value ? store.data.moods : store.data.anxieties));
const options = computed(() => (isMood.value ? store.data.moodDid : store.data.anxWhy));

const today = computed(() => store.todayEntry(list.value as { at: number }[]) as (typeof list.value)[number] | undefined);
const level = ref(0);
const picked = ref<string[]>([]);
const note = ref('');
watch(
  today,
  (e) => {
    level.value = e?.level ?? 0;
    picked.value = e ? [...('did' in e ? e.did : e.why)] : [];
    note.value = e?.note ?? '';
  },
  { immediate: true },
);

function toggle(o: string) {
  picked.value = picked.value.includes(o) ? picked.value.filter((x) => x !== o) : [...picked.value, o];
}
const adding = ref('');
function addOption() {
  const t = adding.value.trim().slice(0, 12);
  if (!t) return;
  const target = isMood.value ? store.data.moodDid : store.data.anxWhy;
  if (!target.includes(t)) target.push(t);
  if (!picked.value.includes(t)) picked.value.push(t);
  adding.value = '';
}

function save() {
  if (!level.value) return;
  const name = levels.value[level.value - 1]!.name;
  if (isMood.value) store.saveMood({ level: level.value, did: picked.value, note: note.value.trim() });
  else store.saveAnx({ level: level.value, why: picked.value, note: note.value.trim() });
  const bits = [isMood.value ? `今天的心情天气：${name}` : `今天心里的浪：${name}`];
  if (picked.value.length) bits.push(`${isMood.value ? '做了' : '因为'}：${picked.value.join('、')}`);
  if (note.value.trim()) bits.push(`写了：${note.value.trim().slice(0, 120)}`);
  emit('done', { text: `${isMood.value ? '记了心情日志' : '记了焦虑记录'}。${bits.join('；')}` });
}

/** 最近 14 天一排 */
const strip = computed(() => {
  const days = Array.from({ length: 14 }, (_, i) => shiftDate(store.today, i - 13));
  return days.map((d) => {
    const e = list.value.find((x) => store.dayOf(x.at) === d);
    return { date: d, level: e?.level ?? 0 };
  });
});
const boosters = computed(() => (isMood.value ? moodBoosters(store.data.moods).slice(0, 4) : []));
const causes = computed(() => (isMood.value ? [] : anxietyCauses(store.data.anxieties).slice(0, 4)));

function remove(id: string) {
  showConfirmDialog({ message: '删掉这一条？' })
    .then(() => {
      if (isMood.value) store.data.moods = store.data.moods.filter((x) => x.id !== id);
      else store.data.anxieties = store.data.anxieties.filter((x) => x.id !== id);
    })
    .catch(() => {});
}
</script>

<template>
  <div>
    <div class="m-box">
      <div class="text-[14px] font-700">{{ isMood ? '今天的心情是什么天气？' : '今天心里的浪有多高？' }}</div>
      <div class="levels mt-3">
        <button v-for="l in levels" :key="l.level" type="button" class="level" :class="{ on: level === l.level }" :style="{ '--c': l.color }" @click="level = l.level">
          <span v-if="l.icon" :class="l.icon" class="text-[24px]" />
          <svg v-else width="28" height="20" viewBox="0 0 28 20" aria-hidden="true">
            <path :d="`M1 ${14 - l.level} Q7 ${14 - l.level * 2.4} 14 ${14 - l.level} T27 ${14 - l.level}`" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
            <path d="M1 17 H27" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity="0.5" />
          </svg>
          <span class="text-[12px] mt-1">{{ l.name }}</span>
        </button>
      </div>
      <div class="m-label">{{ isMood ? '今天做了这些' : '因为这些起浪' }}</div>
      <div class="m-chips">
        <button v-for="o in options" :key="o" type="button" class="m-chip" :class="{ on: picked.includes(o) }" @click="toggle(o)">{{ o }}</button>
      </div>
      <div class="m-row mt-2">
        <input v-model="adding" class="m-input flex-1" :placeholder="isMood ? '加一件做过的事' : '加一个原因'" maxlength="12" @keydown.enter="addOption" />
        <button type="button" class="m-btn soft small" :disabled="!adding.trim()" @click="addOption">加上</button>
      </div>
      <div class="m-label">写一句</div>
      <textarea v-model="note" class="m-textarea" :placeholder="isMood ? '今天发生了什么' : '心里在担心什么'" maxlength="500" />
      <button type="button" class="m-btn block mt-3" :disabled="!level" @click="save">{{ today ? '改今天这条' : '记下来' }}</button>
    </div>

    <div class="m-section">最近两周</div>
    <div class="m-box">
      <div class="strip">
        <div v-for="d in strip" :key="d.date" class="cell">
          <span class="dot" :style="{ background: d.level ? levels[d.level - 1]!.color : 'transparent', borderColor: d.level ? 'transparent' : 'var(--m-line)' }" :title="d.level ? levels[d.level - 1]!.name : '这天空着'" />
          <span class="m-meta">{{ Number(d.date.slice(8)) }}</span>
        </div>
      </div>
      <div v-if="isMood" class="mt-3 text-[13.5px] leading-relaxed">
        <template v-if="boosters.length">
          <div class="font-700 mb-1">做了这些的日子更晴</div>
          <div v-for="b in boosters" :key="b.name" class="m-row"><span class="i-lucide-sun text-[#f2a541]" />{{ b.name }}<span class="m-meta">（{{ b.count }} 天）</span></div>
        </template>
        <div v-else class="m-meta">记满三天，这里会列出让你放晴的事。</div>
      </div>
      <div v-else class="mt-3 text-[13.5px] leading-relaxed">
        <template v-if="causes.length">
          <div class="font-700 mb-1">最常因为这些起浪</div>
          <div v-for="c in causes" :key="c.name" class="m-row"><span class="i-lucide-waves text-[#6fa8d6]" />{{ c.name }}<span class="m-meta">（{{ c.count }} 次，平均{{ ANX_WAVES[Math.round(c.avg) - 1]?.name }}）</span></div>
        </template>
        <div v-else class="m-meta">勾上原因记几天，这里会列出最常让你起浪的事。</div>
      </div>
    </div>

    <template v-if="list.length">
      <div class="m-section">记过的</div>
      <div v-for="e in list.slice(0, 20)" :key="e.id" class="m-box">
        <div class="m-row">
          <span class="dot sm" :style="{ background: levels[e.level - 1]!.color }" />
          <span class="font-700 text-[14px]">{{ levels[e.level - 1]!.name }}</span>
          <span class="m-meta flex-1">{{ dayLabel(store.dayOf(e.at)) }}</span>
          <button type="button" class="m-x" aria-label="删掉" @click="remove(e.id)"><span class="i-lucide-x" /></button>
        </div>
        <div v-if="('did' in e ? e.did : e.why).length" class="m-meta mt-1">{{ ('did' in e ? e.did : e.why).join(' · ') }}</div>
        <div v-if="e.note" class="text-[13.5px] mt-1 leading-relaxed whitespace-pre-wrap">{{ e.note }}</div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.levels {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}
.level {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 10px 0 8px;
  border-radius: 18px;
  border: 1.5px solid transparent;
  background: #fffdf8;
  color: var(--c);
}
.level span:last-child {
  color: var(--m-ink-2);
}
.level.on {
  border-color: var(--c);
  background: color-mix(in srgb, var(--c) 16%, #fffdf8);
}
.level.on span:last-child {
  color: var(--m-ink);
  font-weight: 700;
}
.strip {
  display: grid;
  grid-template-columns: repeat(14, 1fr);
  gap: 2px;
}
.cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.dot {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 1.5px solid transparent;
}
.dot.sm {
  width: 12px;
  height: 12px;
}
</style>
