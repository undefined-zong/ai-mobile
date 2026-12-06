<script setup lang="ts">
import {
  isMindTool,
  JOURNEY_CHAPTERS,
  JOURNEY_DAYS,
  JOURNEY_STOPS,
  journeyAnswer,
  journeyDayOf,
  journeyProgress,
  MIND_TOOLS,
  shiftDate,
  waveOf,
  WORRY_OUTCOMES,
  type JourneyDay,
  type JourneyStep,
} from '@app/shared';
import { showConfirmDialog, showToast } from 'vant';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ART } from '../art';
import { GROUND, MAP_H, MAP_PATH, MAP_STOPS, MAP_W, SCENERY, SEA_LINES, SIGNS, signBoard } from '../journeyMap';
import MindArt from '../MindArt.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel } from '../util';
import Breath from './Breath.vue';
import { goBack } from '@/router';
import { ambience } from '@/services/ambience';
import { useMindStore } from '@/stores/mind';

/**
 * 焦虑之旅：二十一天，三章，一天一站。还是原来那张公园地图，路接长了：
 * 公园小路（认识它）→ 池塘边（对付它）→ 海边（带着它往前走）。
 * 点亮着的那一站进去走这一天：一步一步写、点、跟着呼吸、定日子，走完收下一样东西，摆在地图上那一站旁边。
 * 下一站在走完上一站的第二天亮起来。走过的站随时点进去改。
 * 第 10 天写的担心封进烦恼匣子、第 14 天挑的工具排进每日例行；第 21 天在海边，放本机合成的海浪声。
 * 地图和一天之间用地址里的 ?day= 切换，手机返回键从一天回到地图。
 */
const mind = useMindStore();
const route = useRoute();
const router = useRouter();
const data = computed(() => mind.state.data!);
const prog = computed(() => journeyProgress(data.value, mind.today));
const entryOf = (id: string) => data.value.journeyDays.find((e) => e.day === id);
const root = ref<HTMLElement | null>(null);

// —— 地图 ——
type StopState = 'done' | 'now' | 'soon' | 'lock';
function stateOf(d: JourneyDay): StopState {
  if (entryOf(d.id)) return 'done';
  if (prog.value.next?.id === d.id) return prog.value.open ? 'now' : 'soon';
  return 'lock';
}
const states = computed(() => JOURNEY_DAYS.map(stateOf));
const ITEMS = JOURNEY_DAYS.map((d, i) => (ART[d.item] ?? '').replaceAll('__ID__', `jm${i}`));
const STOP_FILL: Record<StopState, string> = { done: '#6fbf5a', now: '#f08a52', soon: '#fbd9c2', lock: '#e8e3d3' };
const nextDay = computed(() => prog.value.next);
const nextChapter = computed(() => JOURNEY_CHAPTERS[nextDay.value?.chapter ?? 2]!);

function tap(i: number) {
  const d = JOURNEY_DAYS[i]!;
  const st = states.value[i];
  if (st === 'soon') return void showToast(`第 ${d.n} 天明天亮起来`);
  if (st === 'lock') return void showToast(`一天亮一站，现在走到第 ${prog.value.next?.n ?? 1} 天`);
  if (d.n === 21 && !ambience.state.playing) void ambience.start({ rain: 0, fire: 0, waves: 60, fan: 0 });
  void router.push({ query: { day: d.id } });
}
function goNext() {
  const i = JOURNEY_DAYS.findIndex((d) => d.id === nextDay.value?.id);
  if (i >= 0) tap(i);
}
/** 回到地图时，把亮着的那一站挪到屏幕中间 */
function focusStop() {
  if (prog.value.done < 2) return;
  void nextTick(() => root.value?.querySelector('.stop.now, .stop.soon')?.scrollIntoView({ block: 'center' }));
}

async function restart() {
  const ok = await showConfirmDialog({ title: '重新走一遍？', message: '二十一天写下的会清空，从公园门口重新出发。', confirmButtonText: '重新走' }).then(
    () => true,
    () => false,
  );
  if (ok) mind.restartJourney();
}

// —— 某天某一步写下的，摆出来给人看 ——
function shown(dayId: string, stepId: string): string {
  const step = journeyDayOf(dayId)?.steps.find((s) => s.id === stepId);
  const raw = journeyAnswer(data.value, dayId, stepId);
  if (!raw || !step) return raw;
  if (step.kind === 'date') return dayLabel(raw, mind.today);
  if (step.kind === 'routine') return raw.split('、').map((t) => (isMindTool(t) ? MIND_TOOLS[t].name : t)).join('、');
  if (step.kind === 'breath') return '跟着小猫呼吸了一分钟';
  return raw;
}
/** 整条路的要点：第 21 天回头看、给Ta看 */
const SUMMARY: { label: string; day: string; step: string }[] = [
  { label: '它的名字', day: 'd1', step: 'name' },
  { label: '它冒头的事', day: 'd2', step: 'three' },
  { label: '最先的信号', day: 'd3', step: 'first' },
  { label: '它的原话', day: 'd4', step: 'words' },
  { label: '那句话一响，我就', day: 'd9', step: 'act' },
  { label: '那句话现在', day: 'd17', step: 'status' },
  { label: '躲着的那件事', day: 'd11', step: 'what' },
  { label: '后来', day: 'd19', step: 'result' },
  { label: '它来了照着做', day: 'd13', step: 'plan' },
  { label: '每天自己练', day: 'd14', step: 'routine' },
  { label: '接下来要做的', day: 'd20', step: 'three' },
  { label: '第一件开始的日子', day: 'd20', step: 'start' },
];
const summary = computed(() => SUMMARY.map((r) => ({ label: r.label, text: shown(r.day, r.step) })).filter((r) => r.text));
const shareText = computed(() => [`焦虑之旅走到第 ${prog.value.done} 天`, ...summary.value.map((r) => `${r.label}：${r.text}`)].join('\n'));

// —— 走一天 ——
const dayId = computed(() => (typeof route.query.day === 'string' ? route.query.day : ''));
const day = computed(() => journeyDayOf(dayId.value) ?? null);
const chapter = computed(() => JOURNEY_CHAPTERS[day.value?.chapter ?? 0]!);
/** 一行字、单选、日子、呼吸：text；多选、几行、例行工具：picks */
const text = reactive<Record<string, string>>({});
const picks = reactive<Record<string, string[]>>({});
const stepIdx = ref(0);
const step = computed<JourneyStep | null>(() => day.value?.steps[stepIdx.value] ?? null);
const isLast = computed(() => !!day.value && stepIdx.value >= day.value.steps.length - 1);
const editing = ref(false);
const finished = ref(false);
const custom = ref('');

function load(d: JourneyDay) {
  const old = entryOf(d.id)?.answers ?? {};
  editing.value = !!entryOf(d.id);
  for (const k of Object.keys(text)) delete text[k];
  for (const k of Object.keys(picks)) delete picks[k];
  for (const s of d.steps) {
    const v = old[s.id];
    if (s.kind === 'list') {
      const lines = Array.isArray(v) ? [...v] : [];
      while (lines.length < (s.count ?? 3)) lines.push('');
      picks[s.id] = lines;
    } else if ((s.kind === 'chips' && !s.single) || s.kind === 'routine') {
      picks[s.id] = Array.isArray(v) ? [...v] : s.kind === 'routine' ? (s.options ?? []).filter((t) => isMindTool(t) && mind.inRoutine(t)) : [];
    } else if (s.kind !== 'recap') {
      text[s.id] = typeof v === 'string' ? v : s.prefill ? journeyAnswer(data.value, s.prefill.day, s.prefill.step) : '';
    }
  }
  stepIdx.value = 0;
  finished.value = false;
  custom.value = '';
}
watch(
  dayId,
  (id) => {
    const d = journeyDayOf(id);
    if (!id) {
      if (ambience.state.playing) ambience.stop();
      focusStop();
      return;
    }
    if (!d) return void router.replace({ query: {} });
    const st = stateOf(d);
    if (st === 'lock' || st === 'soon') {
      showToast(st === 'soon' ? `第 ${d.n} 天明天亮起来` : `一天亮一站，现在走到第 ${prog.value.next?.n ?? 1} 天`);
      return void router.replace({ query: {} });
    }
    load(d);
    root.value?.scrollTo({ top: 0 });
  },
  { immediate: true },
);
onMounted(() => {
  if (!dayId.value) focusStop();
});
onBeforeUnmount(() => {
  if (dayId.value === 'd21' && ambience.state.playing) ambience.stop();
});

function filled(s: JourneyStep): boolean {
  if (s.optional || s.kind === 'recap') return true;
  if (s.kind === 'list') return (picks[s.id] ?? []).some((x) => x.trim());
  if ((s.kind === 'chips' && !s.single) || s.kind === 'routine') return (picks[s.id] ?? []).length > 0;
  return !!text[s.id]?.trim();
}
function toggle(id: string, v: string) {
  const list = picks[id] ?? [];
  picks[id] = list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}
function addCustom(id: string) {
  const v = custom.value.trim().slice(0, 20);
  if (!v) return;
  if (!(picks[id] ?? []).includes(v)) picks[id] = [...(picks[id] ?? []), v];
  custom.value = '';
}
/** 自己加的选项也摆成一颗 */
const chipOptions = (s: JourneyStep) => [...(s.options ?? []), ...(picks[s.id] ?? []).filter((x) => !(s.options ?? []).includes(x))];
const DATE_QUICK = [
  { label: '今天', d: 0 },
  { label: '明天', d: 1 },
  { label: '后天', d: 2 },
  { label: '一周后', d: 7 },
];
const recall = computed(() =>
  (step.value?.recall ?? []).map((r) => ({ label: r.label, text: shown(r.day, r.step) })).filter((r) => r.text),
);
/** 第 9 天：把这一天前两步拼成一句 */
const sentence = computed(() => {
  const t = step.value?.template;
  if (!t) return '';
  return t.replace(/\{(\w+)\}/g, (_, k: string) => (text[k] ?? '').trim().replace(/[。.!！]+$/, ''));
});

// 第 18 天：这两周的焦虑记录和烦恼匣子
const anxStat = computed(() => {
  const from = shiftDate(mind.today, -13);
  const before = shiftDate(mind.today, -27);
  const recent = data.value.anxiety.filter((a) => a.date >= from);
  const prev = data.value.anxiety.filter((a) => a.date >= before && a.date < from);
  const big = (list: typeof recent) => list.filter((a) => (waveOf(a.wave)?.value ?? 0) >= 4).length;
  const src = new Map<string, number>();
  for (const a of recent) for (const s of a.sources) src.set(s, (src.get(s) ?? 0) + 1);
  const top = [...src.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  const opened = data.value.worries.filter((w) => w.openedAt && mind.dayOf(w.openedAt) >= from && w.outcome);
  const outcomes = WORRY_OUTCOMES.map((o) => ({ label: o.label, n: opened.filter((w) => w.outcome === o.key).length })).filter((o) => o.n);
  return { recent: recent.length, recentBig: big(recent), prev: prev.length, prevBig: big(prev), top, outcomes };
});

function next() {
  const d = day.value;
  const s = step.value;
  if (!d || !s || !filled(s)) return;
  if (!isLast.value) {
    stepIdx.value += 1;
    custom.value = '';
    root.value?.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const answers: Record<string, string | string[]> = {};
  for (const x of d.steps) {
    if (x.kind === 'recap') continue;
    if (x.id in picks) answers[x.id] = (picks[x.id] ?? []).map((v) => v.trim()).filter(Boolean);
    else answers[x.id] = (text[x.id] ?? '').trim();
  }
  const wasEdit = editing.value;
  mind.finishJourneyDay(d.id, answers);
  if (wasEdit) {
    showToast('改好了');
    goBack('/mind/t/anxiety-journey');
    return;
  }
  finished.value = true;
  navigator.vibrate?.(30);
  root.value?.scrollTo({ top: 0 });
}
/** 走完以后的一句：顺手做了什么、明天是哪一站 */
const afterLines = computed(() => {
  const d = day.value;
  if (!d) return [];
  const lines: string[] = [];
  for (const s of d.steps) {
    const n = (picks[s.id] ?? []).filter((v) => v.trim()).length;
    if (s.effect === 'seal-worries' && n) lines.push(`${n} 条担心封进了烦恼匣子，一周后（${dayLabel(shiftDate(mind.today, 7), mind.today)}）打开。`);
    if (s.effect === 'routine' && n) lines.push('挑的几样排进了每日例行，心理首页天天见。');
  }
  const nd = JOURNEY_DAYS[d.n];
  if (!nd) lines.push('二十一天走完了。一路收下的东西，都摆在地图上。');
  else if (nd.chapter !== d.chapter) lines.push(`第${'一二三'[d.chapter]}章走完了。明天起是${JOURNEY_CHAPTERS[nd.chapter]!.name}：${JOURNEY_CHAPTERS[nd.chapter]!.theme}。`);
  else lines.push(`第 ${nd.n} 天「${nd.title}」明天亮起来。`);
  return lines;
});
/** 第 21 天：一路收下的东西摆一排 */
const shelf = computed(() => JOURNEY_DAYS.map((d) => ({ id: d.id, item: d.item, name: d.itemName, got: !!entryOf(d.id) })));
function toMap() {
  goBack('/mind/t/anxiety-journey');
}
function toggleSea() {
  if (ambience.state.playing) ambience.stop();
  else void ambience.start({ rain: 0, fire: 0, waves: 60, fan: 0 });
}

// —— 旧版七站路写下的 ——
const legacy = computed(() =>
  data.value.journey
    .map((l) => ({ name: JOURNEY_STOPS.find((s) => s.id === l.stop)?.name ?? l.stop, text: l.text }))
    .filter((l) => l.text.trim()),
);
</script>

<template>
  <div ref="root" class="mind-scroll">
    <!-- 一天 -->
    <template v-if="day && step">
      <button v-if="!finished" class="mind-btn soft small mb-3" @click="toMap"><span class="i-lucide-map" />回地图</button>

      <section v-if="finished" class="mind-card paper text-center got">
        <div class="glow"><MindArt :name="day.item" :size="132" class="mx-auto pop" /></div>
        <div class="text-[13px] font-800 mt-3" :style="{ color: chapter.color }">第 {{ day.n }} 天 · 走完了</div>
        <div class="text-[22px] font-800 mt-1">收下了：{{ day.itemName }}</div>
        <div v-for="l in afterLines" :key="l" class="mind-muted mt-2">{{ l }}</div>
        <button class="mind-btn mt-5" @click="toMap"><span class="i-lucide-map" />回地图</button>
      </section>

      <template v-else>
        <section class="mind-card paper" :class="{ beach: day.n === 21 }">
          <div class="flex items-center gap-3">
            <MindArt :name="day.item" :size="64" />
            <div class="min-w-0 flex-1">
              <div class="text-[13px] font-800" :style="{ color: chapter.color }">第 {{ day.n }} 天 · {{ chapter.name }}</div>
              <div class="text-[22px] font-800 leading-snug">{{ day.title }}</div>
            </div>
          </div>
          <div class="scene">{{ day.intro }}</div>
          <div v-if="day.n === 21" class="waves mt-3">
            <span v-for="i in 3" :key="i" class="wave-line" :style="{ animationDelay: `${i * 1.2}s` }" />
            <button class="sea-btn" @click="toggleSea"><span :class="ambience.state.playing ? 'i-lucide-volume-2' : 'i-lucide-volume-x'" />海浪声</button>
          </div>
        </section>

        <div v-if="day.steps.length > 1" class="dots">
          <i v-for="(s, k) in day.steps" :key="s.id" :class="{ on: k === stepIdx, past: k < stepIdx }" />
        </div>

        <section :key="`${day.id}-${step.id}`" class="step">
          <div class="text-[18px] font-800 leading-snug">{{ step.prompt }}</div>
          <div v-if="step.hint" class="mind-muted mt-1 leading-relaxed">{{ step.hint }}</div>

          <div v-if="recall.length" class="recall mt-3">
            <div v-for="r in recall" :key="r.label" class="recall-row">
              <div class="recall-label">{{ r.label }}</div>
              <div class="recall-text">{{ r.text }}</div>
            </div>
          </div>

          <!-- 写 -->
          <template v-if="step.kind === 'write'">
            <input v-if="step.short" v-model="text[step.id]" class="mind-field mt-3" maxlength="60" placeholder="写在这里" />
            <textarea v-else v-model="text[step.id]" class="mind-field mt-3" rows="5" maxlength="1000" placeholder="写在这里" />
          </template>

          <!-- 几行 -->
          <div v-else-if="step.kind === 'list'" class="mt-3 flex flex-col gap-2">
            <div v-for="(_, k) in picks[step.id]" :key="k" class="line">
              <span class="line-n">{{ k + 1 }}</span>
              <input v-model="picks[step.id]![k]" class="mind-field" maxlength="120" placeholder="写一条" />
            </div>
          </div>

          <!-- 点选 -->
          <template v-else-if="step.kind === 'chips'">
            <div v-if="step.single" class="mind-chips mt-3">
              <button v-for="o in step.options" :key="o" class="mind-chip" :class="{ on: text[step.id] === o }" @click="text[step.id] = o">{{ o }}</button>
            </div>
            <template v-else>
              <div class="mind-chips mt-3">
                <button v-for="o in chipOptions(step)" :key="o" class="mind-chip" :class="{ on: picks[step.id]?.includes(o) }" @click="toggle(step.id, o)">{{ o }}</button>
              </div>
              <div class="flex gap-2 mt-3">
                <input v-model="custom" class="mind-field flex-1" maxlength="20" placeholder="自己加一样" @keyup.enter="addCustom(step.id)" />
                <button class="mind-btn soft small shrink-0" :disabled="!custom.trim()" @click="addCustom(step.id)">加上</button>
              </div>
            </template>
          </template>

          <!-- 呼吸 -->
          <template v-else-if="step.kind === 'breath'">
            <div v-if="text[step.id]" class="breath-done mt-3">
              <span class="i-lucide-circle-check text-[22px] text-[var(--m-green)]" />
              <span class="flex-1 font-800">一分钟呼吸，做完了</span>
              <button class="mind-btn soft small" @click="text[step.id] = ''">再做一次</button>
            </div>
            <Breath v-else embedded @done="text[step.id] = 'done'" />
          </template>

          <!-- 日子 -->
          <template v-else-if="step.kind === 'date'">
            <div class="mind-chips mt-3">
              <button v-for="q in DATE_QUICK" :key="q.label" class="mind-chip" :class="{ on: text[step.id] === shiftDate(mind.today, q.d) }" @click="text[step.id] = shiftDate(mind.today, q.d)">
                {{ q.label }}
              </button>
            </div>
            <input v-model="text[step.id]" type="date" class="mind-field mt-3" :min="mind.today" />
            <div v-if="text[step.id]" class="mind-muted mt-2">定在{{ dayLabel(text[step.id]!, mind.today) }}</div>
          </template>

          <!-- 排进每日例行 -->
          <div v-else-if="step.kind === 'routine'" class="mind-chips mt-3">
            <template v-for="t in step.options" :key="t">
              <button v-if="isMindTool(t)" class="mind-chip" :class="{ on: picks[step.id]?.includes(t) }" @click="toggle(step.id, t)">{{ MIND_TOOLS[t].name }}</button>
            </template>
          </div>

          <!-- 摆出来看 -->
          <template v-else-if="step.kind === 'recap'">
            <div v-if="sentence" class="card-line mt-3">{{ sentence }}</div>
            <div v-if="step.stat === 'anxiety'" class="stat mt-3">
              <template v-if="anxStat.recent || anxStat.prev">
                <div>
                  这两周记了 <b>{{ anxStat.recent }}</b> 次焦虑，大浪以上 <b>{{ anxStat.recentBig }}</b> 次<template v-if="anxStat.prev">；再往前两周是 {{ anxStat.prev }} 次，大浪以上 {{ anxStat.prevBig }} 次</template>。
                </div>
                <div v-if="anxStat.top" class="mt-1">最常来自：{{ anxStat.top }}</div>
              </template>
              <div v-else>这两周的焦虑记录是空白一片。往后浪一起来，去「焦虑记录」记一笔，下次回头就有数。</div>
              <div v-if="anxStat.outcomes.length" class="mt-1">
                烦恼匣子这两周打开的：<span v-for="(o, k) in anxStat.outcomes" :key="o.label">{{ k ? '，' : '' }}{{ o.label }} {{ o.n }} 条</span>
              </div>
            </div>
            <template v-if="step.stat === 'journey'">
              <div v-if="summary.length" class="recall mt-3">
                <div v-for="r in summary" :key="r.label" class="recall-row">
                  <div class="recall-label">{{ r.label }}</div>
                  <div class="recall-text">{{ r.text }}</div>
                </div>
              </div>
              <div class="mind-h">一路收下的</div>
              <div class="shelf">
                <div v-for="s in shelf" :key="s.id" class="shelf-item" :class="{ got: s.got }">
                  <MindArt :name="s.item" :size="44" />
                  <span>{{ s.name }}</span>
                </div>
              </div>
            </template>
          </template>
        </section>

        <div class="flex gap-2 mt-5">
          <button v-if="stepIdx > 0" class="mind-btn soft flex-1" @click="stepIdx -= 1">上一步</button>
          <button class="mind-btn flex-[2]" :disabled="!filled(step)" @click="next">
            {{ !isLast ? '下一步' : editing ? '改好了' : `走完第 ${day.n} 天` }}
          </button>
        </div>
      </template>
    </template>

    <!-- 地图 -->
    <template v-else>
      <section class="mind-card paper text-center mb-4">
        <template v-if="nextDay">
          <div class="text-[13px] font-800" :style="{ color: nextChapter.color }">第{{ '一二三'[nextDay.chapter] }}章 · {{ nextChapter.name }} · {{ nextChapter.theme }}</div>
          <div class="text-[20px] font-800 mt-1">{{ prog.open ? `第 ${nextDay.n} 天：${nextDay.title}` : `第 ${nextDay.n} 天明天亮起来` }}</div>
          <div class="mind-muted mt-1">{{ prog.open ? nextChapter.desc : `明天来走「${nextDay.title}」。` }}</div>
        </template>
        <template v-else>
          <div class="text-[20px] font-800">二十一天，走到海边了</div>
          <div class="mind-muted mt-1">一路收下的东西都摆在地图上，点哪一站都能回去翻、回去改。</div>
        </template>
        <div class="bar mt-3"><i :style="{ width: `${(prog.done / JOURNEY_DAYS.length) * 100}%` }" /></div>
        <div class="mind-muted mt-1.5">走完 {{ prog.done }} / {{ JOURNEY_DAYS.length }} 天</div>
        <button v-if="nextDay && prog.open" class="mind-btn mt-3" @click="goNext"><span class="i-lucide-footprints" />{{ prog.done ? '接着走' : '出发' }}</button>
      </section>

      <svg :viewBox="`0 0 ${MAP_W} ${MAP_H}`" class="map" stroke="#2b2a26" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <!-- eslint-disable-next-line vue/no-v-html -->
        <g v-html="GROUND" />
        <path class="sea" :d="SEA_LINES" fill="none" stroke="#fffdf7" stroke-width="2.4" />
        <!-- eslint-disable-next-line vue/no-v-html -->
        <g v-html="SCENERY" />
        <path :d="MAP_PATH" fill="none" stroke="#c9b48a" stroke-width="14" />
        <path :d="MAP_PATH" fill="none" stroke="#fffdf7" stroke-width="3" stroke-dasharray="2 12" />
        <g v-for="c in SIGNS" :key="c.id">
          <!-- eslint-disable-next-line vue/no-v-html -->
          <g v-html="signBoard(c.y)" />
          <text :x="c.x" :y="c.y + 22" text-anchor="middle" stroke="none" fill="#2b2a26" font-size="13" font-weight="800">{{ c.label }}</text>
          <text :x="c.x" :y="c.y + 40" text-anchor="middle" stroke="none" fill="#6b4a2a" font-size="11.5" font-weight="700">{{ c.theme }}</text>
        </g>
        <g v-for="(s, i) in MAP_STOPS" :key="s.day" class="stop" :class="states[i]" @click="tap(i)">
          <rect x="0" :y="s.y - 26" :width="MAP_W" height="52" fill="transparent" stroke="none" />
          <!-- eslint-disable-next-line vue/no-v-html -->
          <g class="item" :transform="`translate(${s.item.x} ${s.item.y}) scale(${40 / 120})`" fill="none" v-html="ITEMS[i]" />
          <circle :cx="s.x" :cy="s.y" r="22" :fill="STOP_FILL[states[i]!]" />
          <text :x="s.x" :y="s.y + 6" text-anchor="middle" stroke="none" :fill="states[i] === 'lock' ? '#a8a499' : states[i] === 'soon' ? '#d9773f' : '#fff'" font-size="17" font-weight="800">
            {{ states[i] === 'done' ? '✓' : JOURNEY_DAYS[i]!.n }}
          </text>
          <text :x="s.label.x" :y="s.y + 5" :text-anchor="s.label.anchor" stroke="#f8f6ee" stroke-width="4" paint-order="stroke" fill="#2b2a26" font-size="14" font-weight="800">
            {{ JOURNEY_DAYS[i]!.title }}
          </text>
        </g>
      </svg>

      <div v-if="prog.done" class="flex justify-center gap-2 mt-4 flex-wrap">
        <ShareToHer v-if="summary.length" tool="anxiety-journey" :text="shareText" />
        <button class="mind-btn soft" @click="restart">重新走一遍</button>
      </div>

      <details v-if="legacy.length" class="mind-card legacy mt-4">
        <summary class="font-800">上一版七站路写下的</summary>
        <div v-for="(l, k) in legacy" :key="k" class="mt-3">
          <div class="text-[13px] font-800 text-[var(--m-ink-3)]">{{ l.name }}</div>
          <div class="text-[15px] leading-relaxed whitespace-pre-wrap">{{ l.text }}</div>
        </div>
      </details>
    </template>
  </div>
</template>

<style scoped>
.map {
  display: block;
  width: 100%;
  max-width: 380px;
  margin: 0 auto;
}
.stop {
  cursor: pointer;
}
.stop.lock .item,
.stop.soon .item,
.stop.now .item {
  opacity: 0.32;
  filter: grayscale(1);
}
.stop.now circle {
  animation: stop-pulse 1.6s ease-in-out infinite;
  transform-box: fill-box;
  transform-origin: center;
}
@keyframes stop-pulse {
  50% {
    transform: scale(1.14);
  }
}
.sea {
  animation: sea 4s ease-in-out infinite;
}
@keyframes sea {
  50% {
    transform: translateX(6px);
  }
}
.bar {
  height: 10px;
  border-radius: 99px;
  background: var(--m-card-2);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--m-green);
  transition: width 0.4s var(--ease);
}
.scene {
  margin-top: 10px;
  font-family: var(--font-serif);
  font-size: 15px;
  line-height: 1.7;
  color: var(--m-ink-2);
}
.beach {
  background: linear-gradient(180deg, #fbe7c4, #f6e3b8 60%, #cfe6f5);
}
.dots {
  display: flex;
  justify-content: center;
  gap: 8px;
  margin: 16px 0 4px;
}
.dots i {
  width: 8px;
  height: 8px;
  border-radius: 99px;
  background: var(--m-line);
  transition: all 0.3s var(--ease);
}
.dots i.past {
  background: var(--m-green);
}
.dots i.on {
  width: 22px;
  background: var(--m-orange);
}
.step {
  margin-top: 14px;
  animation: step-in 0.28s var(--ease) both;
}
@keyframes step-in {
  from {
    opacity: 0;
    transform: translateX(14px);
  }
}
.recall {
  border-radius: 18px;
  background: var(--m-card);
  padding: 4px 14px;
}
.recall-row {
  padding: 10px 0;
}
.recall-row + .recall-row {
  border-top: 2px dashed var(--m-line);
}
.recall-label {
  font-size: 12.5px;
  font-weight: 800;
  color: var(--m-ink-3);
}
.recall-text {
  margin-top: 2px;
  font-size: 15px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.line {
  display: flex;
  align-items: center;
  gap: 10px;
}
.line-n {
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: var(--m-card-2);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 800;
  color: var(--m-ink-2);
}
.breath-done {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 18px;
  background: var(--m-card);
}
.card-line {
  padding: 18px 18px;
  border-radius: 20px;
  background: #fbf3d6;
  border: 2.5px solid var(--m-ink);
  font-size: 18px;
  font-weight: 800;
  line-height: 1.6;
  word-break: break-word;
}
.stat {
  padding: 14px 16px;
  border-radius: 18px;
  background: var(--m-card);
  font-size: 15px;
  line-height: 1.7;
}
.shelf {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px 6px;
}
.shelf-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--m-ink-2);
  opacity: 0.32;
  filter: grayscale(1);
}
.shelf-item.got {
  opacity: 1;
  filter: none;
}
.got .glow {
  padding-top: 6px;
  background: radial-gradient(circle at 50% 55%, #fbe7a8 0, transparent 62%);
}
.pop {
  animation: pop 0.7s var(--ease) both;
}
@keyframes pop {
  0% {
    transform: scale(0.3) rotate(-12deg);
    opacity: 0;
  }
  60% {
    transform: scale(1.08) rotate(4deg);
    opacity: 1;
  }
}
.waves {
  position: relative;
  height: 90px;
  border-radius: 24px;
  overflow: hidden;
  background: linear-gradient(180deg, #f6e3b8 0 30%, #9cc7e8 30%);
}
.wave-line {
  position: absolute;
  left: -10%;
  right: -10%;
  top: 30%;
  height: 16px;
  border-radius: 50%;
  background: rgba(255, 253, 247, 0.85);
  animation: wave-in 3.6s ease-in-out infinite;
}
@keyframes wave-in {
  0% {
    transform: translateY(60px) scaleX(0.8);
    opacity: 0;
  }
  50% {
    opacity: 1;
  }
  100% {
    transform: translateY(-6px) scaleX(1);
    opacity: 0;
  }
}
.sea-btn {
  position: absolute;
  right: 10px;
  top: 8px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 99px;
  background: rgba(255, 253, 247, 0.9);
  font-size: 12.5px;
  font-weight: 800;
  color: var(--m-ink-2);
}
.legacy summary {
  cursor: pointer;
}
</style>
