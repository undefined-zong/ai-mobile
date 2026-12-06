<script setup lang="ts">
import { FOCUS_BREAK, FOCUS_GOAL_MAX, FOCUS_GOAL_STEP, FOCUS_LENGTHS, focusGoalFor, focusMinutesOn, shiftDate } from '@app/shared';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { timerWedge } from '../art';
import ShareToHer from '../ShareToHer.vue';
import { clock, lastDays, mmss } from '../util';
import { prepareChime, type Chime } from '@/services/chime';
import { useMindStore } from '@/stores/mind';

/**
 * 专注计时器：样子照厨房里那种红色计时器，一整圈是 60 分钟，红的那块是还剩的时间，一秒一秒往回收。
 * 先写这一轮做什么、挑多久（15 / 25 / 45 / 60 分钟），开始以后埋头做；到点响铃，记下一轮，接着"下一轮"或者先课间 5 分钟。
 * 正在走的这一轮记在本机（localStorage），切出去、刷新回来接着算；关着页面到了点，回来时照样记上。
 * 每天的专注目标起步 50 分钟，达标那天能从明天起往上加 25 分钟，只往上加。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const KEY = 'mind:focus';

interface Live {
  kind: 'focus' | 'break';
  startedAt: number;
  /** 这一轮几分钟 */
  plan: number;
  task: string;
  /** 暂停的那一刻；走着的为空 */
  pausedAt?: number;
  /** 一共暂停了多久（毫秒） */
  paused: number;
}

const live = ref<Live | null>(null);
const now = ref(Date.now());
const length = ref(25);
const task = ref('');
/** 刚走完的那一轮：结束后的那张卡片 */
const finished = ref<{ kind: 'focus' | 'break'; minutes: number; plan: number; task: string } | null>(null);
let timer: ReturnType<typeof setInterval> | undefined;
let chime: Chime | null = null;

function persist() {
  try {
    if (live.value) localStorage.setItem(KEY, JSON.stringify(live.value));
    else localStorage.removeItem(KEY);
  } catch {
    // 无痕模式：只在这一页里算
  }
}
const elapsedMs = (l: Live, at: number) => (l.pausedAt ?? at) - l.startedAt - l.paused;
const left = computed(() => (live.value ? Math.max(0, live.value.plan * 60 - elapsedMs(live.value, now.value) / 1000) : length.value * 60));

function tickOn() {
  clearInterval(timer);
  timer = setInterval(tick, 500);
}
function tick() {
  now.value = Date.now();
  if (live.value && !live.value.pausedAt && left.value <= 0) complete(true);
}

function start(kind: 'focus' | 'break' = 'focus') {
  chime?.dispose();
  chime = prepareChime();
  const plan = kind === 'focus' ? length.value : FOCUS_BREAK;
  live.value = { kind, startedAt: Date.now(), plan, task: kind === 'focus' ? task.value.trim().slice(0, 40) : '', paused: 0 };
  finished.value = null;
  now.value = Date.now();
  persist();
  tickOn();
}
function pause() {
  if (!live.value || live.value.pausedAt) return;
  live.value.pausedAt = Date.now();
  persist();
}
function resume() {
  const l = live.value;
  if (!l?.pausedAt) return;
  l.paused += Date.now() - l.pausedAt;
  delete l.pausedAt;
  persist();
}
/** 到点：记下这一轮（ring：这一页开着、点开始时借好了铃） */
function complete(ring: boolean) {
  const l = live.value;
  if (!l) return;
  const endAt = l.startedAt + l.paused + l.plan * 60_000;
  if (l.kind === 'focus') mind.addFocus(l.plan, l.plan, l.task, endAt);
  finished.value = { kind: l.kind, minutes: l.plan, plan: l.plan, task: l.task };
  live.value = null;
  persist();
  if (ring) chime?.ring(l.kind === 'focus' ? 3 : 2);
}
/** 提前结束：专注满一分钟的照实记下 */
function endEarly() {
  const l = live.value;
  if (!l) return;
  const minutes = Math.floor(elapsedMs(l, Date.now()) / 60_000);
  if (l.kind === 'focus' && minutes >= 1) mind.addFocus(minutes, l.plan, l.task);
  finished.value = l.kind === 'focus' && minutes >= 1 ? { kind: 'focus', minutes, plan: l.plan, task: l.task } : null;
  live.value = null;
  persist();
}
function nextRound() {
  if (finished.value?.kind === 'focus') {
    length.value = finished.value.plan;
    task.value = finished.value.task;
  }
  start('focus');
}

onMounted(() => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) live.value = JSON.parse(raw) as Live;
  } catch {
    live.value = null;
  }
  if (live.value) {
    length.value = live.value.kind === 'focus' ? live.value.plan : length.value;
    task.value = live.value.task || task.value;
    now.value = Date.now();
    if (!live.value.pausedAt && left.value <= 0) complete(false);
  }
  tickOn();
});
onBeforeUnmount(() => {
  clearInterval(timer);
  setTimeout(() => chime?.dispose(), 5000);
});

// —— 表盘：一整圈 60 分钟 ——
/** 走完一轮表盘清空；开始之前红的那块是挑好的时长 */
const frac = computed(() => (!live.value && finished.value ? 0 : left.value / 3600));
const wedge = computed(() => timerWedge(120, 124, 84, frac.value));
const TICKS = Array.from({ length: 60 }, (_, i) => {
  const a = (i / 60) * Math.PI * 2;
  const long = i % 5 === 0;
  const r1 = long ? 70 : 76;
  return { x1: 120 + r1 * Math.sin(a), y1: 124 - r1 * Math.cos(a), x2: 120 + 82 * Math.sin(a), y2: 124 - 82 * Math.cos(a), long };
});

// —— 今天、这一周 ——
const today = computed(() => mind.today);
const todayMin = computed(() => focusMinutesOn(data.value, today.value));
const goal = computed(() => focusGoalFor(data.value, today.value));
const tomorrowGoal = computed(() => focusGoalFor(data.value, shiftDate(today.value, 1)));
const reached = computed(() => todayMin.value >= goal.value);
const todayRounds = computed(() => data.value.focus.filter((f) => f.date === today.value).reverse());
const week = computed(() => {
  const days = lastDays(today.value, 7);
  const mins = days.map((d) => focusMinutesOn(data.value, d));
  const goals = days.map((d) => focusGoalFor(data.value, d));
  // 顶上留一截，目标那条虚线落在柱子里面
  const top = Math.max(...goals, ...mins, 1) * 1.15;
  return days.map((d, i) => ({ d, min: mins[i]!, goal: goals[i]!, h: (mins[i]! / top) * 100, goalH: (goals[i]! / top) * 100 }));
});
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const weekTotal = computed(() => week.value.reduce((a, w) => a + w.min, 0));
const recentTasks = computed(() => [...new Set([...data.value.focus].reverse().map((f) => f.task).filter(Boolean))].slice(0, 6));
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center dial-card">
      <svg viewBox="0 0 240 240" class="dial" stroke="#2b2a26" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
        <rect x="108" y="14" width="24" height="18" fill="#f6c94c" />
        <rect x="96" y="4" width="48" height="16" rx="6" fill="#f6c94c" />
        <circle cx="120" cy="124" r="104" :fill="live?.kind === 'break' || finished?.kind === 'break' ? '#8fcf6b' : '#e0626a'" />
        <circle cx="120" cy="124" r="84" fill="#fffdf7" />
        <line v-for="(t, i) in TICKS" :key="i" :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2" :stroke-width="t.long ? 3 : 1.6" :stroke="t.long ? '#2b2a26' : '#c9c2ae'" />
        <!-- eslint-disable-next-line vue/no-v-html -->
        <g :fill="live?.kind === 'break' ? '#b7e39a' : '#f28b8b'" stroke-width="3" v-html="wedge" />
        <circle cx="120" cy="124" r="84" fill="none" />
        <circle cx="120" cy="124" r="11" fill="#fffdf7" stroke-width="3.4" />
      </svg>

      <template v-if="live">
        <div class="time">{{ mmss(left) }}</div>
        <div class="text-[16px] font-800 mt-0.5">{{ live.kind === 'break' ? '课间' : live.task || '专注中' }}</div>
        <div class="mind-muted mt-0.5">{{ live.pausedAt ? '暂停着' : live.kind === 'break' ? `${FOCUS_BREAK} 分钟后接着干` : `这一轮 ${live.plan} 分钟` }}</div>
        <div class="flex justify-center gap-2 mt-4">
          <button v-if="live.pausedAt" class="mind-btn" @click="resume"><span class="i-lucide-play" />继续</button>
          <button v-else class="mind-btn soft" @click="pause"><span class="i-lucide-pause" />暂停</button>
          <button class="mind-btn soft" @click="endEarly">{{ live.kind === 'break' ? '课间结束' : '提前结束' }}</button>
        </div>
      </template>

      <template v-else-if="finished">
        <div class="text-[22px] font-800 mt-2">
          {{ finished.kind === 'break' ? '课间结束，回来干活' : finished.minutes >= finished.plan ? `${finished.minutes} 分钟，拿下了` : `这一轮专注了 ${finished.minutes} 分钟` }}
        </div>
        <div v-if="finished.task && finished.kind === 'focus'" class="mind-muted mt-1">{{ finished.task }}</div>
        <div class="flex justify-center gap-2 mt-4 flex-wrap">
          <button v-if="finished.kind === 'focus'" class="mind-btn soft" @click="start('break')"><span class="i-lucide-coffee" />课间 {{ FOCUS_BREAK }} 分钟</button>
          <button class="mind-btn" @click="nextRound"><span class="i-lucide-play" />下一轮</button>
        </div>
        <div v-if="finished.kind === 'focus'" class="flex justify-center mt-2.5">
          <ShareToHer tool="focus" :text="`刚专注了 ${finished.minutes} 分钟${finished.task ? `，在做：${finished.task}` : ''}。今天一共 ${todayMin} 分钟，目标 ${goal} 分钟。`" />
        </div>
      </template>

      <template v-else>
        <div class="time">{{ mmss(length * 60) }}</div>
        <div class="mind-muted mt-0.5">一整圈是 60 分钟，红的那块是这一轮</div>
      </template>
    </section>

    <template v-if="!live && !finished">
      <label class="mind-label">这一轮做什么</label>
      <input v-model="task" class="mind-field" maxlength="40" placeholder="写具体：数学卷子第二大题、背 50 个单词……" />
      <div v-if="recentTasks.length" class="mind-chips mt-2.5">
        <button v-for="t in recentTasks" :key="t" class="mind-chip" :class="{ on: task === t }" @click="task = t">{{ t }}</button>
      </div>
      <label class="mind-label">做多久</label>
      <div class="mind-chips">
        <button v-for="m in FOCUS_LENGTHS" :key="m" class="mind-chip" :class="{ on: length === m }" @click="length = m">{{ m }} 分钟</button>
      </div>
      <button class="mind-btn block mt-5" @click="start('focus')"><span class="i-lucide-play" />开始专注</button>
    </template>

    <div class="mind-h">今天<span class="mind-h-side">目标 {{ goal }} 分钟</span></div>
    <section class="mind-card">
      <div class="flex items-baseline gap-1.5">
        <span class="big">{{ todayMin }}</span><span class="text-[15px] font-700 text-[var(--m-ink-2)]">/ {{ goal }} 分钟</span>
        <span class="ml-auto mind-muted">{{ todayRounds.length }} 轮</span>
      </div>
      <div class="bar mt-2.5"><i :style="{ width: `${Math.min(100, (todayMin / goal) * 100)}%` }" /></div>
      <template v-if="reached">
        <div class="text-[15px] font-800 mt-3">今天达标了。</div>
        <div v-if="tomorrowGoal > goal" class="mind-muted mt-0.5">明天起每天 {{ tomorrowGoal }} 分钟。</div>
        <button v-else-if="goal < FOCUS_GOAL_MAX" class="mind-btn small mt-2.5" @click="mind.raiseFocusGoal()"><span class="i-lucide-arrow-up" />明天起每天加到 {{ Math.min(FOCUS_GOAL_MAX, goal + FOCUS_GOAL_STEP) }} 分钟</button>
      </template>
      <div v-for="r in todayRounds" :key="r.id" class="round">
        <span class="mind-muted w-11 shrink-0">{{ clock(r.at) }}</span>
        <span class="flex-1 min-w-0 truncate font-700">{{ r.task || '专注' }}</span>
        <span class="shrink-0 font-800" :class="{ part: r.minutes < r.plan }">{{ r.minutes }} 分钟</span>
      </div>
    </section>

    <div class="mind-h">这七天<span class="mind-h-side">一共 {{ weekTotal }} 分钟</span></div>
    <section class="mind-card">
      <div class="chart">
        <div v-for="w in week" :key="w.d" class="col">
          <div class="col-box">
            <i class="goal" :style="{ bottom: `${w.goalH}%` }" />
            <div class="fill" :class="{ hit: w.min >= w.goal }" :style="{ height: `${w.h}%` }" />
          </div>
          <div class="text-[12px] font-800 mt-1.5" :class="w.d === today ? 'text-[var(--m-ink)]' : 'text-[var(--m-ink-3)]'">{{ WEEK[new Date(`${w.d}T12:00:00Z`).getUTCDay()] }}</div>
          <div class="text-[11px] text-[var(--m-ink-3)]">{{ w.min || '' }}</div>
        </div>
      </div>
      <div class="mind-muted mt-2 text-center">虚线是那天的目标</div>
    </section>
  </div>
</template>

<style scoped>
.dial-card {
  padding-top: 18px;
}
.dial {
  display: block;
  width: 230px;
  margin: 0 auto;
  overflow: visible;
}
.time {
  margin-top: 6px;
  font-family: var(--font-num);
  font-size: 44px;
  font-weight: 800;
  letter-spacing: 0.02em;
  line-height: 1.1;
}
.big {
  font-family: var(--font-num);
  font-size: 34px;
  font-weight: 800;
  line-height: 1;
}
.bar {
  height: 12px;
  border-radius: 99px;
  background: var(--m-paper);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: #e0626a;
  transition: width 0.4s var(--ease);
}
.round {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0 0;
  margin-top: 10px;
  border-top: 2px dashed var(--m-line);
  font-size: 14.5px;
}
.round .part {
  color: var(--m-ink-2);
}
.chart {
  display: flex;
  gap: 8px;
  align-items: flex-end;
}
.col {
  flex: 1;
  text-align: center;
}
.col-box {
  position: relative;
  height: 110px;
  border-radius: 12px;
  background: var(--m-paper);
  overflow: hidden;
}
.fill {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  background: #f2b0a8;
  border-radius: 10px 10px 0 0;
}
.fill.hit {
  background: #e0626a;
}
.goal {
  position: absolute;
  left: 3px;
  right: 3px;
  z-index: 1;
  border-top: 2px dashed var(--m-ink-3);
}
</style>
