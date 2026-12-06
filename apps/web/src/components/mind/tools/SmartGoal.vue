<script setup lang="ts">
import { daysBetween, goalStreak, shiftDate, SMART_LETTERS, type GoalHabit, type SmartGoal } from '@app/shared';
import { computed, reactive, ref } from 'vue';
import MindArt from '../MindArt.vue';
import MindSheet from '../MindSheet.vue';
import ShareToHer from '../ShareToHer.vue';
import { lastDays, shortDay } from '../util';
import { useMindStore } from '@/stores/mind';
import { uid } from '@/utils/id';

/**
 * SMART 目标：先写心里想要的那个结果，再一步步钉成 S 具体、M 能量出来、A 凭什么做得到、R 为什么要紧、T 截止日，
 * 最后定下每天要做的动作。每个目标一张卡：数字进度、时间过了多少、今天的动作打勾、连着全勾几天；做到了点"拿下了"。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const today = computed(() => mind.today);
const active = computed(() => data.value.goals.filter((g) => !g.doneOn));
const won = computed(() => data.value.goals.filter((g) => g.doneOn).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)));

const pct = (v: number) => `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
function dueLine(g: SmartGoal) {
  const left = daysBetween(today.value, g.due);
  if (left > 0) return `还有 ${left} 天 · ${shortDay(g.due)}截止`;
  if (left === 0) return '今天截止';
  return `截止日过去 ${-left} 天了`;
}
/** 时间过了多少（从定下那天到截止日） */
const timeFrac = (g: SmartGoal) => {
  const all = Math.max(1, daysBetween(g.date, g.due));
  return daysBetween(g.date, today.value) / all;
};
const numFrac = (g: SmartGoal) => (g.target ? (g.progress ?? 0) / g.target : 0);
const doneToday = (g: SmartGoal, h: GoalHabit) => !!g.log[today.value]?.includes(h.id);

// —— 定一个目标 / 改一改 ——
type Draft = {
  dream: string;
  specific: string;
  measure: string;
  target: string;
  unit: string;
  progress: string;
  means: string;
  why: string;
  due: string;
  habits: GoalHabit[];
};
const blank = (): Draft => ({ dream: '', specific: '', measure: '', target: '', unit: '', progress: '', means: '', why: '', due: shiftDate(today.value, 91), habits: [{ id: '', text: '' }] });
const draft = reactive<Draft>(blank());
const editId = ref<string | null>(null);
const editing = ref(false);
const step = ref(0);
const STEPS = ['dream', 'specific', 'measure', 'means', 'why', 'due', 'habits'] as const;
const DUE = [
  { days: 30, label: '一个月后' },
  { days: 91, label: '三个月后' },
  { days: 182, label: '半年后' },
  { days: 365, label: '一年后' },
];
const dueDays = ref<number>(91);
function openEditor(g?: SmartGoal) {
  Object.assign(draft, blank());
  editId.value = g?.id ?? null;
  if (g) {
    Object.assign(draft, {
      dream: g.dream,
      specific: g.specific,
      measure: g.measure,
      target: g.target ? String(g.target) : '',
      unit: g.unit ?? '',
      progress: g.progress != null ? String(g.progress) : '',
      means: g.means,
      why: g.why,
      due: g.due,
      habits: g.habits.length ? g.habits.map((h) => ({ ...h })) : [{ id: '', text: '' }],
    });
    dueDays.value = -1;
  } else dueDays.value = 91;
  step.value = 0;
  detail.value = null;
  editing.value = true;
}
function pickDue(days: number) {
  dueDays.value = days;
  if (days > 0) draft.due = shiftDate(today.value, days);
}
const letterOf = (key: string) => SMART_LETTERS.find((s) => s.key === key);
const stepKey = computed(() => STEPS[step.value]!);
const stepOk = computed(() => {
  const k = stepKey.value;
  if (k === 'dream') return !!draft.dream.trim();
  if (k === 'specific') return !!draft.specific.trim();
  if (k === 'measure') return !!draft.measure.trim() || Number(draft.target) > 0;
  if (k === 'due') return !!draft.due && draft.due > today.value;
  if (k === 'habits') return draft.habits.some((h) => h.text.trim());
  return true;
});
function addHabit() {
  if (draft.habits.length < 3) draft.habits.push({ id: '', text: '' });
}
function save() {
  const target = Number(draft.target);
  const progress = Number(draft.progress);
  mind.saveGoal(
    {
      dream: draft.dream,
      specific: draft.specific,
      measure: draft.measure,
      ...(target > 0 ? { target, unit: draft.unit, progress: Number.isFinite(progress) ? progress : 0 } : {}),
      means: draft.means,
      why: draft.why,
      due: draft.due,
      habits: draft.habits.map((h) => ({ id: h.id || uid('gh'), text: h.text })),
    },
    editId.value ?? undefined,
  );
  editing.value = false;
}

// —— 一个目标的详情 ——
const detailId = ref<string | null>(null);
const detail = computed({ get: () => (detailId.value ? (mind.goalOf(detailId.value) ?? null) : null), set: (g: SmartGoal | null) => (detailId.value = g?.id ?? null) });
const detailOpen = computed({ get: () => !!detail.value, set: (v) => !v && (detailId.value = null) });
const progressInput = ref('');
const confirmDrop = ref(false);
const cheer = ref(false);
function openDetail(g: SmartGoal) {
  detailId.value = g.id;
  progressInput.value = g.progress != null ? String(g.progress) : '';
  confirmDrop.value = false;
}
function saveProgress() {
  const g = detail.value;
  const v = Number(progressInput.value);
  if (g && progressInput.value.trim() && Number.isFinite(v)) mind.setGoalProgress(g.id, v);
}
function finish() {
  const g = detail.value;
  if (!g) return;
  mind.finishGoal(g.id);
  cheer.value = true;
  setTimeout(() => (cheer.value = false), 2400);
}
function drop() {
  const g = detail.value;
  if (!g) return;
  if (!confirmDrop.value) {
    confirmDrop.value = true;
    return;
  }
  mind.dropGoal(g.id);
  detailId.value = null;
}
/** 最近四周每天的动作勾了几成 */
const heat = computed(() => {
  const g = detail.value;
  if (!g || !g.habits.length) return [];
  return lastDays(today.value, 28).map((d) => ({ d, f: d < g.date ? -1 : (g.log[d]?.filter((id) => g.habits.some((h) => h.id === id)).length ?? 0) / g.habits.length }));
});
const shareText = (g: SmartGoal) =>
  [
    `我的目标：${g.specific || g.dream}`,
    g.measure ? `怎么算做到：${g.measure}` : '',
    g.target ? `进度：${g.progress ?? 0}/${g.target}${g.unit ?? ''}` : '',
    `截止：${shortDay(g.due)}（${dueLine(g)}）`,
    g.habits.length ? `每天：${g.habits.map((h) => `${h.text}${doneToday(g, h) ? '（今天做了）' : ''}`).join('、')}；连着全勾 ${goalStreak(g, today.value)} 天` : '',
    g.why ? `为什么要紧：${g.why}` : '',
    g.doneOn ? `${shortDay(g.doneOn)}拿下了` : '',
  ]
    .filter(Boolean)
    .join('\n');
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center">
      <MindArt name="target" :size="118" class="mx-auto" />
      <div class="text-[18px] font-800 mt-1">{{ active.length ? `正在追 ${active.length} 个目标` : '把想要的结果钉成一个目标' }}</div>
      <div class="mind-muted mt-1">{{ won.length ? `拿下过 ${won.length} 个` : '有数字、有截止日，每天有动作' }}</div>
      <button class="mind-btn mt-4" @click="openEditor()"><span class="i-lucide-plus" />定一个目标</button>
    </section>

    <section v-for="g in active" :key="g.id" class="mind-card goal mt-3.5">
      <button class="flex items-start gap-2 w-full text-left mind-tap" @click="openDetail(g)">
        <div class="flex-1 min-w-0">
          <div class="text-[18px] font-800 leading-snug">{{ g.specific || g.dream }}</div>
          <div class="mind-muted mt-0.5" :class="{ late: daysBetween(today, g.due) < 0 }">{{ dueLine(g) }}</div>
        </div>
        <span class="i-lucide-chevron-right text-[20px] text-[var(--m-ink-3)] mt-1" />
      </button>
      <div v-if="g.target" class="mt-3">
        <div class="flex text-[13px] font-700"><span>进度 {{ g.progress ?? 0 }} / {{ g.target }}{{ g.unit }}</span><span class="ml-auto text-[var(--m-ink-3)]">{{ pct(numFrac(g)) }}</span></div>
        <div class="bar mt-1"><i :style="{ width: pct(numFrac(g)) }" /></div>
      </div>
      <div class="mt-2.5">
        <div class="flex text-[13px] font-700 text-[var(--m-ink-2)]"><span>时间过去</span><span class="ml-auto text-[var(--m-ink-3)]">{{ pct(timeFrac(g)) }}</span></div>
        <div class="bar time mt-1"><i :style="{ width: pct(timeFrac(g)) }" /></div>
      </div>
      <div v-if="g.habits.length" class="habits">
        <div class="flex items-center text-[13px] font-800 text-[var(--m-ink-2)] mb-1">
          今天的动作<span class="ml-auto font-700 text-[var(--m-ink-3)]">{{ goalStreak(g, today) ? `连着全勾 ${goalStreak(g, today)} 天` : '全勾上算一天' }}</span>
        </div>
        <button v-for="h in g.habits" :key="h.id" class="habit mind-tap" @click="mind.toggleGoalHabit(g.id, h.id)">
          <span class="box" :class="{ on: doneToday(g, h) }"><span v-if="doneToday(g, h)" class="i-lucide-check text-[16px]" /></span>
          <span class="flex-1 text-left" :class="{ struck: doneToday(g, h) }">{{ h.text }}</span>
        </button>
      </div>
    </section>

    <template v-if="won.length">
      <div class="mind-h">拿下的目标</div>
      <button v-for="g in won" :key="g.id" class="mind-card won mind-tap" @click="openDetail(g)">
        <span class="i-lucide-trophy text-[24px] text-[#e0a72a] shrink-0" />
        <span class="flex-1 min-w-0 text-left">
          <span class="block font-800 truncate">{{ g.specific || g.dream }}</span>
          <span class="block mind-muted">{{ shortDay(g.doneOn!) }}拿下 · 用了 {{ Math.max(1, daysBetween(g.date, g.doneOn!)) }} 天</span>
        </span>
      </button>
    </template>

    <!-- 定一个目标：七步 -->
    <MindSheet v-model:open="editing" :title="editId ? '改一改' : '定一个目标'">
      <div class="dots">
        <i v-for="(k, i) in STEPS" :key="k" :class="{ on: i <= step }" />
      </div>
      <template v-if="stepKey === 'dream'">
        <div class="step-head"><span class="badge" style="background: #f29f8f">✦</span><span>心里想要什么</span></div>
        <div class="mind-muted mt-1">一句话，先写那个结果：英语变好、身体练结实、攒下一笔钱……</div>
        <textarea v-model="draft.dream" class="mind-field mt-3" rows="2" maxlength="80" placeholder="我想要……" />
      </template>
      <template v-else-if="stepKey === 'habits'">
        <div class="step-head"><span class="badge" style="background: #8fcf6b">✓</span><span>每天做什么</span></div>
        <div class="mind-muted mt-1">一到三件，写清楚做多少：背 50 个单词、跑 3 公里、刷两道题。</div>
        <div v-for="(h, i) in draft.habits" :key="i" class="flex gap-2 mt-2.5">
          <input v-model="h.text" class="mind-field flex-1" maxlength="30" :placeholder="`第 ${i + 1} 件`" />
          <button v-if="draft.habits.length > 1" class="mind-btn soft small !min-h-12" aria-label="拿掉" @click="draft.habits.splice(i, 1)"><span class="i-lucide-x" /></button>
        </div>
        <button v-if="draft.habits.length < 3" class="mind-btn soft small mt-2.5" @click="addHabit"><span class="i-lucide-plus" />再加一件</button>
      </template>
      <template v-else>
        <div class="step-head">
          <span class="badge" :style="{ background: letterOf(stepKey)!.color }">{{ letterOf(stepKey)!.letter }}</span><span>{{ letterOf(stepKey)!.label }}</span>
        </div>
        <div class="mind-muted mt-1">{{ letterOf(stepKey)!.hint }}</div>
        <div v-if="draft.dream && stepKey === 'specific'" class="dream">想要的：{{ draft.dream }}</div>
        <template v-if="stepKey === 'due'">
          <div class="mind-chips mt-3">
            <button v-for="d in DUE" :key="d.days" class="mind-chip" :class="{ on: dueDays === d.days }" @click="pickDue(d.days)">{{ d.label }}</button>
            <button class="mind-chip" :class="{ on: dueDays === -1 }" @click="pickDue(-1)">挑日子</button>
          </div>
          <input v-if="dueDays === -1" v-model="draft.due" type="date" class="mind-field mt-2.5" :min="shiftDate(today, 1)" />
          <div v-if="draft.due > today" class="text-[15px] font-800 mt-3">{{ shortDay(draft.due) }}截止，还有 {{ daysBetween(today, draft.due) }} 天</div>
        </template>
        <template v-else-if="stepKey === 'measure'">
          <textarea v-model="draft.measure" class="mind-field mt-3" rows="2" maxlength="120" placeholder="做到哪一步就算成" />
          <div class="grid grid-cols-3 gap-2 mt-2.5">
            <label class="num"><span>目标数</span><input v-model="draft.target" type="number" inputmode="decimal" min="0" class="mind-field" placeholder="500" /></label>
            <label class="num"><span>单位</span><input v-model="draft.unit" class="mind-field" maxlength="8" placeholder="分" /></label>
            <label class="num"><span>现在到了</span><input v-model="draft.progress" type="number" inputmode="decimal" min="0" class="mind-field" placeholder="0" /></label>
          </div>
        </template>
        <textarea v-else v-model="draft[stepKey]" class="mind-field mt-3" rows="3" maxlength="200" placeholder="写下来" />
      </template>
      <div class="flex gap-2 mt-5">
        <button v-if="step > 0" class="mind-btn soft flex-1" @click="step -= 1">上一步</button>
        <button v-if="step < STEPS.length - 1" class="mind-btn flex-1" :disabled="!stepOk" @click="step += 1">下一步</button>
        <button v-else class="mind-btn flex-1" :disabled="!stepOk" @click="save"><span class="i-lucide-target" />定下来</button>
      </div>
    </MindSheet>

    <!-- 一个目标的详情 -->
    <MindSheet v-model:open="detailOpen">
      <template v-if="detail">
        <div v-if="cheer" class="cheer">拿下了！</div>
        <div class="text-[20px] font-800 leading-snug">{{ detail.specific || detail.dream }}</div>
        <div class="mind-muted mt-0.5">{{ detail.doneOn ? `${shortDay(detail.doneOn)}拿下` : dueLine(detail) }} · {{ shortDay(detail.date) }}定下</div>
        <div class="smart mt-3">
          <div class="row"><span class="badge sm" style="background: #f29f8f">✦</span><span class="flex-1">{{ detail.dream }}</span></div>
          <template v-for="s in SMART_LETTERS" :key="s.key">
            <div v-if="s.key === 'due' || detail[s.key]" class="row">
              <span class="badge sm" :style="{ background: s.color }">{{ s.letter }}</span>
              <span class="flex-1">{{ s.key === 'due' ? `${shortDay(detail.due)}之前` : detail[s.key] }}</span>
            </div>
          </template>
        </div>
        <template v-if="detail.target && !detail.doneOn">
          <label class="mind-label">进度（目标 {{ detail.target }}{{ detail.unit }}）</label>
          <div class="flex gap-2">
            <input v-model="progressInput" type="number" inputmode="decimal" min="0" class="mind-field flex-1" placeholder="现在到了多少" />
            <button class="mind-btn" :disabled="!progressInput.trim()" @click="saveProgress">记下</button>
          </div>
        </template>
        <template v-if="heat.length">
          <label class="mind-label">最近四周的动作</label>
          <div class="heat">
            <i v-for="c in heat" :key="c.d" :class="{ pre: c.f < 0, today: c.d === today }" :style="c.f > 0 ? { background: `rgba(63, 107, 72, ${0.25 + c.f * 0.75})` } : undefined" />
          </div>
          <div class="mind-muted mt-1.5">{{ detail.habits.map((h) => h.text).join(' · ') }}</div>
        </template>
        <div class="flex gap-2 mt-5 flex-wrap">
          <button v-if="!detail.doneOn" class="mind-btn flex-1" @click="finish"><span class="i-lucide-trophy" />拿下了</button>
          <button v-else class="mind-btn soft flex-1" @click="mind.reopenGoal(detail.id)">接着追</button>
          <button class="mind-btn soft flex-1" @click="openEditor(detail)"><span class="i-lucide-pen-line" />改一改</button>
        </div>
        <div class="flex gap-2 mt-2 flex-wrap">
          <ShareToHer tool="smart-goal" :text="shareText(detail)" />
          <button class="mind-btn soft flex-1" @click="drop">{{ confirmDrop ? '再点一下，拿掉这个目标' : '拿掉这个目标' }}</button>
        </div>
      </template>
    </MindSheet>
  </div>
</template>

<style scoped>
.goal {
  padding: 20px 20px 16px;
}
.late {
  color: #d9534f;
  font-weight: 700;
}
.bar {
  height: 10px;
  border-radius: 99px;
  background: var(--m-paper);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--m-orange);
  transition: width 0.4s var(--ease);
}
.bar.time i {
  background: var(--m-ink-3);
}
.habits {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 2px dashed var(--m-line);
}
.habit {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 7px 0;
  font-size: 15.5px;
  font-weight: 700;
}
.box {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  border: 2.5px solid var(--m-ink-3);
  background: var(--m-paper);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.box.on {
  background: #3f6b48;
  border-color: #3f6b48;
}
.struck {
  color: var(--m-ink-3);
  text-decoration: line-through;
}
.won {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 16px 18px;
}
.dots {
  display: flex;
  gap: 6px;
  margin-bottom: 14px;
}
.dots i {
  flex: 1;
  height: 5px;
  border-radius: 99px;
  background: var(--m-line);
}
.dots i.on {
  background: var(--m-ink);
}
.step-head {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 20px;
  font-weight: 800;
}
.badge {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 2.5px solid var(--m-ink);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--m-ink);
  font-size: 17px;
  font-weight: 900;
}
.badge.sm {
  width: 26px;
  height: 26px;
  font-size: 13px;
  border-width: 2px;
}
.dream {
  margin-top: 10px;
  padding: 10px 14px;
  border-radius: 14px;
  background: var(--m-card);
  font-size: 14px;
  font-weight: 700;
  color: var(--m-ink-2);
}
.num span {
  display: block;
  margin: 0 4px 4px;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--m-ink-2);
}
.smart {
  border-radius: 20px;
  background: var(--m-card);
  padding: 6px 14px;
}
.smart .row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 0;
  font-size: 14.5px;
  line-height: 1.6;
}
.smart .row + .row {
  border-top: 2px dashed var(--m-line);
}
.heat {
  display: grid;
  grid-template-columns: repeat(14, 1fr);
  gap: 5px;
}
.heat i {
  aspect-ratio: 1;
  border-radius: 6px;
  background: var(--m-card-2);
}
.heat i.pre {
  background: transparent;
  border: 2px dashed var(--m-line);
}
.heat i.today {
  box-shadow: 0 0 0 2px var(--m-ink);
}
.cheer {
  margin-bottom: 12px;
  padding: 12px;
  border-radius: 18px;
  background: #fbe7c4;
  text-align: center;
  font-size: 22px;
  font-weight: 900;
  animation: cheer 0.6s var(--ease) both;
}
@keyframes cheer {
  from {
    transform: scale(0.6);
    opacity: 0;
  }
  60% {
    transform: scale(1.08);
  }
}
</style>
