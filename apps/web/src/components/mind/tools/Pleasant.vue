<script setup lang="ts">
import { daysBetween, isWalkLike, MOODS, mindMoodOf, PLEASANT_GOAL_MAX, pleasantGoalFor, shiftDate, weekdayOf, type MoodKey, type PleasantPlan } from '@app/shared';
import { showConfirmDialog } from 'vant';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import MindArt from '../MindArt.vue';
import MindSheet from '../MindSheet.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel, mondayOf } from '../util';
import { useMindStore } from '@/stores/mind';

/**
 * 愉快活动（Quabble 的周计划那样）：
 * - 上面一张「周计划」：这周排了哪几件、排在周几，做完点右边的勾，记下当时的感觉；底下一条进度，按每周目标算。
 *   做满一周的目标，能往下周加一件（只往上加）。左右翻上周、下周。
 * - 「我的列表」：自己攒的点子，点一件排进哪天，「＋添加」加新的，「整理」删掉用不上的。
 * - 户外那类的（散步、公园…），点开能直接带小猫出门（户外散步），回家自动勾上。
 * - 做完最开心的、做过的、小贴士。
 */
const mind = useMindStore();
const router = useRouter();
const data = computed(() => mind.state.data!);
const today = computed(() => mind.today);
const thisMonday = computed(() => mondayOf(today.value));
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const mmdd = (d: string) => `${d.slice(5, 7)}/${d.slice(8, 10)}`;

/** 按名字配个小图标（自己写的也按关键字配） */
const ICON_RULES: [RegExp, string][] = [
  [/书|读|read/i, 'i-lucide-book-open'],
  [/做.*菜|烤|煮|烘焙|cook|bake/i, 'i-lucide-cooking-pot'],
  [/吃|饭|咖啡|奶茶|甜品|蛋糕|food|eat|coffee/i, 'i-lucide-utensils'],
  [/太阳|晒|sun/i, 'i-lucide-sun'],
  [/澡|泡|床单|bath/i, 'i-lucide-bath'],
  [/公园|河边|走走|散步|户外|爬山|徒步|outdoor|nature|walk|hike/i, 'i-lucide-trees'],
  [/朋友|消息|约出来|聊|电话|friend|call/i, 'i-lucide-message-circle-heart'],
  [/电影|剧|movie|film/i, 'i-lucide-clapperboard'],
  [/画|写字|拼|手工|draw|paint|craft|creat/i, 'i-lucide-palette'],
  [/歌|音乐|唱|music|song/i, 'i-lucide-headphones'],
  [/花|flower/i, 'i-lucide-flower-2'],
  [/约会|Ta|恋/, 'i-lucide-heart'],
  [/跑|运动|球|健身|骑|游泳|瑜伽|jog|run|soccer|sport|gym/i, 'i-lucide-bike'],
  [/游戏|game/i, 'i-lucide-gamepad-2'],
  [/拍|照片|photo/i, 'i-lucide-camera'],
];
const iconOf = (title: string) => ICON_RULES.find(([re]) => re.test(title))?.[1] ?? 'i-lucide-sparkle';

/** 周计划里每件标在哪天：今天 / 明天 / 周三 */
function wk(date: string) {
  const diff = daysBetween(today.value, date);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === -1) return '昨天';
  return WEEK[weekdayOf(date)]!;
}

// —— 周计划 ——
const weekStart = ref(mondayOf(mind.today));
const weekEnd = computed(() => shiftDate(weekStart.value, 6));
const weekOffset = computed(() => Math.round(daysBetween(thisMonday.value, weekStart.value) / 7));
const weekTitle = computed(() => (weekOffset.value === 0 ? '这周计划' : weekOffset.value === 1 ? '下周计划' : weekOffset.value === -1 ? '上周计划' : '周计划'));
function shiftWeek(n: number) {
  weekStart.value = shiftDate(weekStart.value, n * 7);
}
const inWeek = (p: PleasantPlan, from: string) => p.date >= from && p.date <= shiftDate(from, 6);
const weekPlans = computed(() =>
  data.value.pleasant
    .filter((p) => inWeek(p, weekStart.value))
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.date.localeCompare(b.p.date) || a.i - b.i)
    .map(({ p }) => p),
);
const goal = computed(() => pleasantGoalFor(data.value, weekStart.value));
const nextGoal = computed(() => pleasantGoalFor(data.value, shiftDate(weekStart.value, 7)));
const doneN = computed(() => weekPlans.value.filter((p) => p.doneAt).length);
const full = computed(() => doneN.value >= goal.value);
const pct = computed(() => `${Math.min(100, (doneN.value / goal.value) * 100)}%`);
/** 这周做满了、下周还没加：能往下周加一件 */
const canRaise = computed(() => weekOffset.value === 0 && full.value && nextGoal.value <= goal.value && goal.value < PLEASANT_GOAL_MAX);
const footText = computed(() => {
  if (full.value) return weekOffset.value < 0 ? `那周 ${goal.value} 件做满了` : `${goal.value} 件做满了${nextGoal.value > goal.value ? `，下周目标 ${nextGoal.value} 件` : ''}`;
  if (weekOffset.value < 0) return `那周做完 ${doneN.value} 件`;
  const short = goal.value - weekPlans.value.length;
  return short > 0 ? `每周目标 ${goal.value} 件，再排 ${short} 件` : `每周目标 ${goal.value} 件，排齐了，到日子就做`;
});
function raise() {
  mind.raisePleasantGoal(shiftDate(thisMonday.value, 7));
}
const isLate = (p: PleasantPlan) => !p.doneAt && p.date < today.value;

/** 之前几周排了、到现在还挂着的 */
const overdue = computed(() => data.value.pleasant.filter((p) => !p.doneAt && p.date < thisMonday.value).sort((a, b) => a.date.localeCompare(b.date)));

// —— 哪天做：当前和以前的周从今天往后数七天，翻到以后的周就是那一周的七天 ——
const dayOpts = computed(() => {
  const from = weekOffset.value > 0 ? weekStart.value : today.value;
  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(from, i);
    const diff = daysBetween(today.value, date);
    return { date, label: diff === 0 ? '今天' : diff === 1 ? '明天' : diff === 2 ? '后天' : WEEK[weekdayOf(date)]!, sub: mmdd(date) };
  });
});
const pick = ref(0);
const custom = ref('');
const pickedDate = computed(() => {
  const d = pick.value === -1 ? custom.value : dayOpts.value[pick.value]?.date;
  return d && d >= today.value ? d : today.value;
});

// —— 排一件（新的） ——
const planning = ref(false);
const title = ref('');
function openPlan(t = '') {
  title.value = t;
  pick.value = 0;
  custom.value = '';
  planning.value = true;
}
function plan() {
  const t = title.value.trim();
  if (!t) return;
  const date = pickedDate.value;
  mind.planPleasant(t, date);
  mind.addIdea(t);
  weekStart.value = mondayOf(date);
  planning.value = false;
}

// —— 已经排着的：改日子、删掉、带小猫出门 ——
const moving = ref<PleasantPlan | null>(null);
const moveOpen = computed({ get: () => !!moving.value, set: (v) => !v && (moving.value = null) });
function openMove(p: PleasantPlan) {
  if (p.doneAt) return;
  moving.value = p;
  pick.value = 0;
  custom.value = '';
}
function move() {
  const p = moving.value;
  if (!p) return;
  mind.movePleasant(p.id, pickedDate.value);
  weekStart.value = mondayOf(pickedDate.value);
  moving.value = null;
}
function drop() {
  const p = moving.value;
  if (!p) return;
  mind.dropPleasant(p.id);
  moving.value = null;
}
function walkWith(p: PleasantPlan) {
  moving.value = null;
  void router.push({ path: '/mind/t/walk', query: { plan: p.id } });
}

// —— 做完了 ——
const finishing = ref<PleasantPlan | null>(null);
const felt = ref<MoodKey>('good');
const note = ref('');
const finished = ref<{ plan: PleasantPlan; full: boolean } | null>(null);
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
  const after = data.value.pleasant.find((x) => x.id === p.id);
  const monday = mondayOf(p.date);
  const n = data.value.pleasant.filter((x) => x.doneAt && inWeek(x, monday)).length;
  if (after) finished.value = { plan: after, full: n === pleasantGoalFor(data.value, monday) };
  finishing.value = null;
}
async function undo(p: PleasantPlan) {
  const ok = await showConfirmDialog({ title: '取消这个勾？', message: `「${p.title}」回到排着的，记下的感觉一起清掉。`, confirmButtonText: '取消勾' }).then(
    () => true,
    () => false,
  );
  if (!ok) return;
  mind.undoPleasant(p.id);
  if (finished.value?.plan.id === p.id) finished.value = null;
}
const shareText = computed(() => {
  const f = finished.value;
  if (!f) return '';
  const p = f.plan;
  return `做完了：${p.title}，感觉${mindMoodOf(p.felt)?.label ?? ''}${p.note ? `。${p.note}` : ''}${f.full ? '。这周的愉快活动目标做满了' : ''}`;
});

// —— 我的列表 ——
const tidying = ref(false);
const showAll = ref(false);
const IDEA_FOLD = 8;
const ideas = computed(() => (showAll.value || tidying.value ? data.value.pleasantIdeas : data.value.pleasantIdeas.slice(0, IDEA_FOLD)));
const plannedTitles = computed(() => new Set(weekPlans.value.filter((p) => !p.doneAt).map((p) => p.title)));
const adding = ref(false);
const idea = ref('');
function addIdea() {
  if (!idea.value.trim()) return;
  mind.addIdea(idea.value);
  idea.value = '';
  adding.value = false;
}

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
const done = computed(() => data.value.pleasant.filter((p) => p.doneAt).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 30));

const tipsOpen = ref(false);
const TIPS = [
  '排进具体哪一天，到了那天照着做：先动起来，心情会跟上来。',
  '一周里混着排：出门的、和人一起的、自己动手做的，各来一件。',
  '做完马上打勾，记下当时的感觉。「做完最开心的」会把最灵的那几件挑出来，多排它们。',
  '散步、去公园那类户外的，点开它就能带小猫出门，回家自动勾上。',
  '一周做满目标，就往下周加一件。',
];
</script>

<template>
  <div class="mind-scroll">
    <!-- 周计划 -->
    <section class="week">
      <header class="week-head">
        <div class="week-title">{{ weekTitle }}</div>
        <button class="week-arrow" aria-label="上一周" @click="shiftWeek(-1)"><span class="i-lucide-chevron-left" /></button>
        <span class="week-range">{{ mmdd(weekStart) }} - {{ mmdd(weekEnd) }}</span>
        <button class="week-arrow" aria-label="下一周" @click="shiftWeek(1)"><span class="i-lucide-chevron-right" /></button>
      </header>
      <div class="week-body">
        <div v-for="p in weekPlans" :key="p.id" class="wrow" :class="{ done: !!p.doneAt }">
          <button class="wrow-main" :aria-label="p.doneAt ? p.title : `改「${p.title}」`" @click="openMove(p)">
            <span :class="iconOf(p.title)" class="wrow-icon" />
            <span class="min-w-0">
              <span class="wrow-title">{{ p.title }}</span>
              <span class="wrow-day" :class="{ late: isLate(p) }">{{ wk(p.date) }}{{ isLate(p) ? ' · 补上' : '' }}</span>
            </span>
          </button>
          <MindArt v-if="p.felt" :mood="p.felt" :size="28" />
          <button class="check" :class="{ on: !!p.doneAt }" :aria-label="p.doneAt ? '取消勾' : '做完了'" @click="p.doneAt ? undo(p) : startFinish(p)">
            <span class="i-lucide-check" />
          </button>
        </div>
        <div v-if="!weekPlans.length && weekOffset < 0" class="week-empty">那周空着</div>
        <button v-if="weekOffset >= 0" class="wrow-add" @click="openPlan()"><span class="i-lucide-plus" />排一件{{ weekPlans.length ? '' : '，从下面的列表里挑也行' }}</button>
      </div>
      <footer class="week-foot">
        <MindArt name="sit-cat" :size="46" :class="{ cheer: full }" />
        <div class="flex-1 min-w-0">
          <div class="bar"><i :style="{ width: pct }" :class="{ full }" /></div>
          <div class="foot-text">{{ footText }}</div>
        </div>
        <span class="count">{{ doneN }}/{{ goal }}</span>
      </footer>
      <button v-if="canRaise" class="raise" @click="raise"><span class="i-lucide-trending-up" />下周加到 {{ goal + 1 }} 件</button>
    </section>

    <section v-if="finished" class="mind-card paper mt-3.5 text-center">
      <MindArt :mood="finished.plan.felt" :size="64" class="mx-auto" />
      <div class="text-[17px] font-800 mt-2">「{{ finished.plan.title }}」做完了</div>
      <div v-if="finished.full" class="mind-muted mt-1">这周的目标做满了</div>
      <div class="flex gap-2 justify-center mt-3 flex-wrap">
        <ShareToHer tool="pleasant" :text="shareText" />
        <button class="mind-btn soft" @click="finished = null">好</button>
      </div>
    </section>

    <template v-if="overdue.length && weekOffset === 0">
      <div class="mind-h">之前排的，还挂着</div>
      <section v-for="p in overdue" :key="p.id" class="mind-card plan late">
        <div class="flex-1 min-w-0">
          <div class="font-800 truncate">{{ p.title }}</div>
          <div class="mind-muted">原本排在{{ dayLabel(p.date, today) }}</div>
        </div>
        <button class="mind-btn small" @click="mind.movePleasant(p.id, today)">今天补上</button>
        <button class="del" aria-label="删掉" @click="mind.dropPleasant(p.id)"><span class="i-lucide-x" /></button>
      </section>
    </template>

    <!-- 我的列表 -->
    <div class="mind-h">
      我的列表
      <button class="list-tidy" :class="{ on: tidying }" @click="tidying = !tidying">{{ tidying ? '好了' : '整理' }}</button>
      <button class="list-add" @click="adding = true"><span class="i-lucide-plus" />添加</button>
    </div>
    <section class="mind-card ideas">
      <div v-for="i in ideas" :key="i" class="idea">
        <button class="idea-main" :disabled="tidying" @click="openPlan(i)">
          <span :class="iconOf(i)" class="idea-icon" />
          <span class="idea-text">{{ i }}</span>
          <span v-if="plannedTitles.has(i)" class="idea-on">排了</span>
        </button>
        <button v-if="tidying" class="del" :aria-label="`从列表里删掉「${i}」`" @click="mind.dropIdea(i)"><span class="i-lucide-x" /></button>
        <button v-else class="idea-plus" :aria-label="`排「${i}」`" @click="openPlan(i)"><span class="i-lucide-calendar-plus" /></button>
      </div>
      <div v-if="!data.pleasantIdeas.length" class="mind-empty">列表空了，点「添加」写几件让你开心的事。</div>
      <button v-if="!tidying && data.pleasantIdeas.length > IDEA_FOLD" class="idea-more" @click="showAll = !showAll">
        {{ showAll ? '收起' : `全部 ${data.pleasantIdeas.length} 件` }}<span :class="showAll ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" />
      </button>
    </section>

    <template v-if="best.length">
      <div class="mind-h">做完最开心的</div>
      <section class="mind-card">
        <div v-for="b in best" :key="b.title" class="mind-row py-1.5">
          <span class="i-lucide-sparkles text-[#f0b93a] text-[18px]" />
          <span class="flex-1 font-700">{{ b.title }}</span>
          <span class="mind-muted">做过 {{ b.n }} 次</span>
          <button class="mind-chip" @click="openPlan(b.title)">再排一次</button>
        </div>
      </section>
    </template>

    <div class="mind-h">做过的</div>
    <div v-if="!done.length" class="mind-empty">做完一件，在周计划里点右边的勾，这里会攒起来。</div>
    <section v-for="p in done" :key="p.id" class="mind-card plan">
      <MindArt v-if="p.felt" :mood="p.felt" :size="38" />
      <span v-else :class="iconOf(p.title)" class="done-icon" />
      <div class="flex-1 min-w-0">
        <div class="font-800 truncate">{{ p.title }}</div>
        <div class="mind-muted truncate">{{ dayLabel(p.date, today) }}{{ p.note ? ` · ${p.note}` : '' }}</div>
      </div>
    </section>

    <!-- 小贴士 -->
    <section class="mind-card tips mt-6">
      <button class="tips-head" @click="tipsOpen = !tipsOpen">
        <span class="i-lucide-lightbulb text-[20px] text-[#f0b93a]" />
        <span class="flex-1 text-left">小贴士</span>
        <span :class="tipsOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="text-[var(--m-ink-3)]" />
      </button>
      <ol v-if="tipsOpen" class="tips-list">
        <li v-for="t in TIPS" :key="t">{{ t }}</li>
      </ol>
    </section>

    <!-- 排一件 -->
    <MindSheet v-model:open="planning" title="排一件让你开心的事">
      <input v-model="title" class="mind-field" maxlength="40" placeholder="写一件，或者从下面挑" />
      <div class="mind-chips mt-3">
        <button v-for="i in data.pleasantIdeas.slice(0, 12)" :key="i" class="mind-chip" :class="{ on: title === i }" @click="title = i">{{ i }}</button>
      </div>
      <label class="mind-label">哪天做</label>
      <div class="days">
        <button v-for="(o, i) in dayOpts" :key="o.date" class="day" :class="{ on: pick === i }" @click="pick = i">
          <b>{{ o.label }}</b><small>{{ o.sub }}</small>
        </button>
        <button class="day" :class="{ on: pick === -1 }" @click="pick = -1"><b>挑日子</b><small>{{ pick === -1 && custom ? mmdd(custom) : '…' }}</small></button>
      </div>
      <input v-if="pick === -1" v-model="custom" type="date" class="mind-field mt-2.5" :min="today" />
      <button class="mind-btn block mt-4" :disabled="!title.trim()" @click="plan">排进{{ dayLabel(pickedDate, today) }}</button>
    </MindSheet>

    <!-- 排着的那件：改日子 / 带小猫出门 / 删掉 -->
    <MindSheet v-model:open="moveOpen" :title="moving ? `「${moving.title}」` : ''">
      <div class="mind-muted -mt-1">现在排在{{ moving ? dayLabel(moving.date, today) : '' }}</div>
      <button v-if="moving && isWalkLike(moving.title)" class="mind-btn block mt-3" @click="walkWith(moving)">
        <span class="i-lucide-footprints" />带小猫出门走，回家自动勾上
      </button>
      <label class="mind-label">改到哪天</label>
      <div class="days">
        <button v-for="(o, i) in dayOpts" :key="o.date" class="day" :class="{ on: pick === i }" @click="pick = i">
          <b>{{ o.label }}</b><small>{{ o.sub }}</small>
        </button>
        <button class="day" :class="{ on: pick === -1 }" @click="pick = -1"><b>挑日子</b><small>{{ pick === -1 && custom ? mmdd(custom) : '…' }}</small></button>
      </div>
      <input v-if="pick === -1" v-model="custom" type="date" class="mind-field mt-2.5" :min="today" />
      <div class="flex gap-2 mt-4">
        <button class="mind-btn soft" @click="drop"><span class="i-lucide-trash-2" />删掉</button>
        <button class="mind-btn flex-1" :class="moving && isWalkLike(moving.title) ? 'soft' : ''" @click="move">改到{{ dayLabel(pickedDate, today) }}</button>
      </div>
    </MindSheet>

    <!-- 加进我的列表 -->
    <MindSheet v-model:open="adding" title="加进我的列表">
      <input v-model="idea" class="mind-field" maxlength="40" placeholder="一件让你开心的事：去看海、拼一盒乐高…" @keydown.enter="addIdea" />
      <button class="mind-btn block mt-4" :disabled="!idea.trim()" @click="addIdea">加进列表</button>
    </MindSheet>

    <!-- 做完了 -->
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
/* —— 周计划 —— */
.week {
  margin-top: 4px;
  border-radius: 28px;
  overflow: hidden;
  background: var(--m-paper);
  box-shadow: 0 2px 0 var(--m-line);
}
.week-head {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 16px 12px 16px 22px;
  background: var(--m-orange);
  color: #fff;
}
.week-title {
  flex: 1;
  font-size: 22px;
  font-weight: 800;
  letter-spacing: 0.04em;
}
.week-range {
  font-family: var(--font-num);
  font-size: 16px;
  font-weight: 800;
}
.week-arrow {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-size: 20px;
}
.week-arrow:active {
  background: rgba(255, 255, 255, 0.2);
}
.week-body {
  padding: 8px 14px 4px 18px;
}
.wrow {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 56px;
}
.wrow + .wrow {
  border-top: 1.5px dashed var(--m-line);
}
.wrow-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
  text-align: left;
}
.wrow-icon {
  flex-shrink: 0;
  font-size: 20px;
  color: var(--m-orange);
}
.wrow-title {
  display: block;
  font-size: 17px;
  font-weight: 800;
  line-height: 1.35;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wrow-day {
  display: block;
  margin-top: 1px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--m-ink-3);
}
.wrow-day.late {
  color: var(--m-orange);
}
.wrow.done .wrow-title {
  color: var(--m-ink-2);
}
.wrow.done .wrow-icon {
  color: var(--m-ink-3);
}
.check {
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: var(--m-card-2);
  color: #fff;
  font-size: 22px;
  transition: transform 0.15s var(--ease), background 0.2s;
}
.check:active {
  transform: scale(0.9);
}
.check.on {
  background: var(--m-green);
  animation: check-pop 0.4s var(--ease);
}
@keyframes check-pop {
  40% {
    transform: scale(1.18);
  }
}
.wrow-add {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  margin: 8px 0 6px;
  padding: 12px;
  border: 2px dashed var(--m-line);
  border-radius: 18px;
  color: var(--m-ink-2);
  font-size: 14.5px;
  font-weight: 700;
}
.week-empty {
  padding: 18px 0 10px;
  text-align: center;
  color: var(--m-ink-3);
  font-size: 14px;
}
.week-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 20px 16px 12px;
}
.bar {
  height: 12px;
  border-radius: 99px;
  background: var(--m-card-2);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--m-orange);
  transition: width 0.5s var(--ease);
}
.bar i.full {
  background: var(--m-green);
}
.foot-text {
  margin-top: 5px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--m-ink-2);
}
.count {
  font-family: var(--font-num);
  font-size: 18px;
  font-weight: 800;
}
.cheer {
  animation: cheer 1.2s var(--ease) infinite;
}
@keyframes cheer {
  0%,
  60%,
  100% {
    transform: translateY(0);
  }
  30% {
    transform: translateY(-6px) rotate(-4deg);
  }
}
.raise {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: calc(100% - 28px);
  margin: 0 14px 16px;
  min-height: 46px;
  border-radius: 999px;
  background: var(--m-ink);
  color: var(--m-bg);
  font-size: 15px;
  font-weight: 700;
}

/* —— 我的列表 —— */
.list-tidy {
  margin-left: auto;
  padding: 4px 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--m-ink-3);
}
.list-tidy.on {
  color: var(--m-orange);
}
.list-add {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 6px 14px;
  border-radius: 99px;
  background: var(--m-paper);
  box-shadow: 0 2px 0 var(--m-line);
  font-size: 14.5px;
  font-weight: 700;
}
.ideas {
  padding: 6px 12px 6px 18px;
}
.idea {
  display: flex;
  align-items: center;
  gap: 6px;
}
.idea + .idea {
  border-top: 1.5px solid var(--m-card-2);
}
.idea-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 0;
  text-align: left;
}
.idea-icon {
  flex-shrink: 0;
  font-size: 19px;
  color: var(--m-ink-2);
}
.idea-text {
  min-width: 0;
  font-size: 16px;
  font-weight: 700;
  text-decoration: underline;
  text-decoration-color: var(--m-ink-3);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 5px;
}
.idea-on {
  flex-shrink: 0;
  padding: 1px 8px;
  border-radius: 99px;
  background: #fbe7c4;
  font-size: 12px;
  font-weight: 700;
}
.idea-plus {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--m-orange);
  font-size: 20px;
}
.idea-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 100%;
  padding: 12px 0 8px;
  border-top: 1.5px solid var(--m-card-2);
  color: var(--m-ink-2);
  font-size: 14px;
  font-weight: 700;
}

/* —— 别的 —— */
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
.done-icon {
  width: 38px;
  text-align: center;
  font-size: 22px;
  color: var(--m-ink-3);
}
.del {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--m-ink-3);
}
.tips {
  padding: 4px 18px;
}
.tips-head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 14px 0;
  font-size: 16px;
  font-weight: 800;
}
.tips-list {
  margin: 0 0 14px;
  padding-left: 20px;
  list-style: decimal;
  font-size: 14.5px;
  line-height: 1.7;
  color: var(--m-ink-2);
}
.tips-list li + li {
  margin-top: 6px;
}
.days {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.day {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 8px 0;
  border-radius: 16px;
  border: 2px solid var(--m-line);
  background: var(--m-paper);
}
.day b {
  font-size: 15px;
  font-weight: 800;
}
.day small {
  font-family: var(--font-num);
  font-size: 12px;
  color: var(--m-ink-3);
}
.day.on {
  border-color: var(--m-ink);
  background: var(--m-ink);
  color: var(--m-bg);
}
.day.on small {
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
