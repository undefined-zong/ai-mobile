<script setup lang="ts">
import { ANXIETY_BODY, ANXIETY_SOURCES, mindClues, WAVES, waveOf, type AnxietyEntry, type WaveKey } from '@app/shared';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import MindArt from '../MindArt.vue';
import ShareToHer from '../ShareToHer.vue';
import { clock, dayLabel, lastDays } from '../util';
import { useMindStore } from '@/stores/mind';

/** 焦虑记录：心里的浪多大、从哪来、身上哪里有反应；下面是两周的浪高和侦探看出的规律 */
const router = useRouter();
const mind = useMindStore();
const data = computed(() => mind.state.data!);

const wave = ref<WaveKey | null>(null);
const sources = ref<string[]>([]);
const body = ref<string[]>([]);
const note = ref('');
const saved = ref<AnxietyEntry | null>(null);
const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
function save() {
  if (!wave.value) return;
  mind.addAnxiety({ wave: wave.value, sources: sources.value, body: body.value, note: note.value });
  saved.value = data.value.anxiety.at(-1) ?? null;
  wave.value = null;
  sources.value = [];
  body.value = [];
  note.value = '';
}
const shareText = computed(() => {
  const a = saved.value;
  if (!a) return '';
  return [`心里的浪：${waveOf(a.wave)?.label}`, a.sources.length ? `从${a.sources.join('、')}来` : '', a.body.length ? `身上：${a.body.join('、')}` : '', a.note].filter(Boolean).join('\n');
});

const COLORS = ['#cfe6f5', '#9cc7e8', '#7cb3dc', '#5f93c9', '#41659e'];
const days = computed(() =>
  lastDays(mind.today, 14).map((d) => {
    const vs = data.value.anxiety.filter((a) => a.date === d).map((a) => waveOf(a.wave)?.value ?? 0);
    const top = vs.length ? Math.max(...vs) : 0;
    return { date: d, top, n: vs.length, day: Number(d.slice(8, 10)) };
  }),
);
const patterns = computed(() => mindClues(data.value, mind.today).filter((c) => c.kind === 'pattern'));
const recent = computed(() => [...data.value.anxiety].reverse().slice(0, 30));
</script>

<template>
  <div class="mind-scroll">
    <section v-if="saved" class="mind-card paper text-center">
      <MindArt :wave="saved.wave" :size="90" class="mx-auto" />
      <div class="text-[18px] font-800 mt-1">记下了这一阵浪</div>
      <div class="flex gap-2 justify-center mt-4 flex-wrap">
        <ShareToHer tool="anxiety-log" :text="shareText" />
        <button class="mind-btn soft" @click="router.push('/mind/t/ground54321')">做一遍 54321</button>
        <button class="mind-btn soft" @click="saved = null">再记一笔</button>
      </div>
    </section>

    <template v-else>
      <label class="mind-label mt-1">心里的浪现在多大</label>
      <div class="grid grid-cols-5 gap-1.5">
        <button v-for="w in WAVES" :key="w.key" class="pick" :class="{ on: wave === w.key }" @click="wave = w.key">
          <MindArt :wave="w.key" :size="48" />
          <span>{{ w.label }}</span>
        </button>
      </div>
      <label class="mind-label">从哪来</label>
      <div class="mind-chips">
        <button v-for="s in ANXIETY_SOURCES" :key="s" class="mind-chip" :class="{ on: sources.includes(s) }" @click="sources = flip(sources, s)">{{ s }}</button>
      </div>
      <label class="mind-label">身上哪里有反应</label>
      <div class="mind-chips">
        <button v-for="b in ANXIETY_BODY" :key="b" class="mind-chip" :class="{ on: body.includes(b) }" @click="body = flip(body, b)">{{ b }}</button>
      </div>
      <label class="mind-label">发生了什么</label>
      <textarea v-model="note" class="mind-field" rows="3" maxlength="600" placeholder="在哪、在做什么、脑子里在转的那句话" />
      <button class="mind-btn block mt-5" :disabled="!wave" @click="save">记下</button>
    </template>

    <div class="mind-h">最近两周的浪</div>
    <section class="mind-card">
      <div class="chart">
        <div v-for="d in days" :key="d.date" class="col">
          <div class="bar-wrap">
            <div v-if="d.top" class="bar" :style="{ height: `${d.top * 20}%`, background: COLORS[d.top - 1] }" />
          </div>
          <span class="text-[11px] font-700" :class="d.date === mind.today ? 'text-[var(--m-ink)]' : 'text-[var(--m-ink-3)]'">{{ d.day }}</span>
        </div>
      </div>
      <div class="mind-muted text-center mt-2">每天最大的那一阵</div>
    </section>

    <template v-if="patterns.length">
      <div class="mind-h">侦探看出的规律<button class="mind-h-side" @click="router.push('/mind/t/detective')">全部线索 ›</button></div>
      <section class="mind-card">
        <div v-for="c in patterns" :key="c.title" class="py-1.5">
          <div class="font-800">{{ c.title }}</div>
          <div class="mind-muted">{{ c.detail }}</div>
        </div>
      </section>
    </template>

    <div class="mind-h">记过的</div>
    <div v-if="!recent.length" class="mind-empty">慌起来的时候记一笔，记得越多越看得出它的规律。</div>
    <section v-for="a in recent" :key="a.id" class="mind-card entry">
      <MindArt :wave="a.wave" :size="44" />
      <div class="flex-1 min-w-0">
        <div class="font-800">{{ dayLabel(a.date, mind.today) }} {{ clock(a.at) }} · {{ waveOf(a.wave)?.label }}</div>
        <div v-if="a.sources.length || a.body.length" class="mind-muted">{{ [...a.sources, ...a.body].join('、') }}</div>
        <div v-if="a.note" class="text-[14px] mt-1 text-[var(--m-ink-2)] whitespace-pre-wrap">{{ a.note }}</div>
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
.chart {
  display: grid;
  grid-template-columns: repeat(14, 1fr);
  gap: 4px;
  height: 130px;
}
.col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}
.bar-wrap {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.bar {
  width: 70%;
  min-height: 8px;
  border-radius: 8px 8px 4px 4px;
  border: 2px solid var(--m-ink);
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
