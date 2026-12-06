<script setup lang="ts">
import { DEFAULT_DONE_TAGS, mindClues, SKIES, skyOf, type DepressionEntry, type SkyKey } from '@app/shared';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import MindArt from '../MindArt.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel, lastDays } from '../util';
import { useMindStore } from '@/stores/mind';

/** 抑郁日志：今天心里的天色、做了的事、睡了多久、亮起来的那一下；下面是最近两周的天色和让你亮起来的事 */
const router = useRouter();
const mind = useMindStore();
const data = computed(() => mind.state.data!);

const sky = ref<SkyKey | null>(null);
const done = ref<string[]>([]);
const sleep = ref<number | null>(null);
const lift = ref('');
const note = ref('');
const newTag = ref('');
const saved = ref<DepressionEntry | null>(null);

const tags = computed(() => [...DEFAULT_DONE_TAGS, ...data.value.doneTags.filter((t) => !DEFAULT_DONE_TAGS.includes(t))]);
function toggle(t: string) {
  done.value = done.value.includes(t) ? done.value.filter((x) => x !== t) : [...done.value, t];
}
function addTag() {
  const t = mind.addDoneTag(newTag.value);
  if (t && !done.value.includes(t)) done.value.push(t);
  newTag.value = '';
}
const SLEEP = [3, 4, 5, 6, 7, 8, 9, 10];

function save() {
  if (!sky.value) return;
  mind.addDepression({ sky: sky.value, done: done.value, sleep: sleep.value, lift: lift.value.trim(), note: note.value.trim() });
  saved.value = data.value.depression.at(-1) ?? null;
  sky.value = null;
  done.value = [];
  sleep.value = null;
  lift.value = '';
  note.value = '';
}
const shareText = computed(() => {
  const e = saved.value;
  if (!e) return '';
  return [`心里：${skyOf(e.sky)?.label}`, e.done.length ? `今天做了：${e.done.join('、')}` : '', e.sleep != null ? `睡了 ${e.sleep} 小时` : '', e.lift ? `亮起来的那一下：${e.lift}` : '', e.note].filter(Boolean).join('\n');
});

// —— 最近两周 ——
const days = computed(() =>
  lastDays(mind.today, 14).map((d) => {
    const e = data.value.depression.filter((x) => x.date === d).at(-1);
    return { date: d, sky: e?.sky ?? null, day: Number(d.slice(8, 10)) };
  }),
);
const lifts = computed(() => mindClues(data.value, mind.today).filter((c) => c.kind === 'lift').slice(0, 3));
const recent = computed(() => [...data.value.depression].reverse().slice(0, 20));
</script>

<template>
  <div class="mind-scroll">
    <section v-if="saved" class="mind-card paper text-center">
      <MindArt :sky="saved.sky" :size="84" class="mx-auto" />
      <div class="text-[18px] font-800 mt-2">记下了</div>
      <div class="mind-muted mt-1">每天记一笔，侦探就能找出是哪几件事把你托起来。</div>
      <div class="flex gap-2 justify-center mt-4 flex-wrap">
        <ShareToHer tool="depression-log" :text="shareText" />
        <button class="mind-btn soft" @click="saved = null">再记一笔</button>
      </div>
    </section>

    <template v-else>
      <label class="mind-label mt-1">今天心里是什么天色</label>
      <div class="grid grid-cols-5 gap-1.5">
        <button v-for="s in SKIES" :key="s.key" class="pick" :class="{ on: sky === s.key }" @click="sky = s.key">
          <MindArt :sky="s.key" :size="48" />
          <span>{{ s.label }}</span>
        </button>
      </div>

      <label class="mind-label">今天做了的事</label>
      <div class="mind-chips">
        <button v-for="t in tags" :key="t" class="mind-chip" :class="{ on: done.includes(t) }" @click="toggle(t)">{{ t }}</button>
      </div>
      <form class="flex gap-2 mt-2.5" @submit.prevent="addTag">
        <input v-model="newTag" class="mind-field flex-1 !py-2.5" maxlength="12" placeholder="加一件（比如：去图书馆）" />
        <button class="mind-btn soft small" :disabled="!newTag.trim()">加上</button>
      </form>

      <label class="mind-label">昨晚睡了几小时</label>
      <div class="mind-chips">
        <button v-for="h in SLEEP" :key="h" class="mind-chip" :class="{ on: sleep === h }" @click="sleep = sleep === h ? null : h">{{ h === 10 ? '10+' : h }}</button>
      </div>

      <label class="mind-label">今天让你亮起来的那一下</label>
      <input v-model="lift" class="mind-field" maxlength="80" placeholder="哪怕很小：一口好吃的、一句话、一段路" />

      <label class="mind-label">还想写的</label>
      <textarea v-model="note" class="mind-field" rows="3" maxlength="800" placeholder="今天怎么过的" />

      <button class="mind-btn block mt-5" :disabled="!sky" @click="save">记下今天</button>
    </template>

    <div class="mind-h">最近两周的天色</div>
    <section class="mind-card">
      <div class="grid grid-cols-7 gap-y-3">
        <div v-for="d in days" :key="d.date" class="flex flex-col items-center gap-0.5">
          <MindArt v-if="d.sky" :sky="d.sky" :size="34" />
          <span v-else class="blank" />
          <span class="text-[11.5px] font-700" :class="d.date === mind.today ? 'text-[var(--m-ink)]' : 'text-[var(--m-ink-3)]'">{{ d.day }}</span>
        </div>
      </div>
    </section>

    <div class="mind-h">让你亮起来的事<button class="mind-h-side" @click="router.push('/mind/t/detective')">翻全部线索 ›</button></div>
    <section class="mind-card">
      <div v-if="!lifts.length" class="mind-card-desc mt-0">连着记上一两周，有做的、有没做的日子都记，侦探就能对比出是哪几件事让你亮起来。</div>
      <div v-for="c in lifts" :key="c.title" class="clue">
        <span class="i-lucide-sun text-[20px] text-[#f0b93a] shrink-0 mt-0.5" />
        <div>
          <div class="font-800">{{ c.title }}</div>
          <div class="mind-muted">{{ c.detail }}</div>
        </div>
      </div>
    </section>

    <div class="mind-h">记过的</div>
    <div v-if="!recent.length" class="mind-empty">还空着，记下第一天。</div>
    <section v-for="e in recent" :key="e.id" class="mind-card entry">
      <MindArt :sky="e.sky" :size="44" />
      <div class="flex-1 min-w-0">
        <div class="font-800">{{ dayLabel(e.date, mind.today) }} · {{ skyOf(e.sky)?.label }}{{ e.sleep != null ? ` · 睡 ${e.sleep} 小时` : '' }}</div>
        <div v-if="e.done.length" class="mind-muted">{{ e.done.join('、') }}</div>
        <div v-if="e.lift" class="text-[14px] mt-1">☀ {{ e.lift }}</div>
        <div v-if="e.note" class="text-[14px] mt-1 text-[var(--m-ink-2)] whitespace-pre-wrap">{{ e.note }}</div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.pick {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 0 6px;
  border-radius: 18px;
  background: var(--m-card);
  font-size: 13px;
  font-weight: 700;
  color: var(--m-ink-2);
  border: 2.5px solid transparent;
}
.pick.on {
  border-color: var(--m-ink);
  color: var(--m-ink);
  background: var(--m-paper);
}
.blank {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 2px dashed var(--m-line);
}
.clue {
  display: flex;
  gap: 10px;
}
.clue + .clue {
  margin-top: 12px;
}
.entry {
  display: flex;
  gap: 12px;
  padding: 16px 18px;
}
.entry + .entry {
  margin-top: 10px;
}
</style>
