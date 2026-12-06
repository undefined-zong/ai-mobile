import {
  DEFAULT_HABITS,
  DANDELION_SEEDS,
  emptyMind,
  isMindTool,
  FOCUS_GOAL_MAX,
  FOCUS_GOAL_STEP,
  focusGoalFor,
  GRATITUDE_COLORS,
  HABIT_LEVEL_UP_DAYS,
  habitStreak,
  journeyDayOf,
  normalizeMind,
  PLEASANT_GOAL_MAX,
  pleasantGoalFor,
  rhythmDate,
  shiftDate,
  type AnxietyEntry,
  type BrainDump,
  type CareHabit,
  type DepressionEntry,
  type DiaryPage,
  type DumpPile,
  type Letter,
  type MindData,
  type MindSession,
  type MindToolId,
  type MoodCheck,
  type PleasantPlan,
  type SafeCorner,
  type SmartGoal,
  type Treasure,
  type Walk,
  type WorryOutcome,
} from '@app/shared';
import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import { autoSave, getOne } from '@/db/idb';
import { dropAsset } from '@/services/assets';
import { useEnvironmentStore } from '@/stores/environment';
import { uid } from '@/utils/id';

/**
 * 心理（设计文档 §9.20）：每个小工具记下的东西都在这一份里（settings 表的 mind，多设备同步）。
 * 类型和纯计算在 @app/shared 的 mind.ts；这里只管存、改，和"今天用过哪几样"（每日例行打勾）。
 */

/** 每样东西最多留多少条（老的先去掉），免得同步的那一份越攒越大 */
const KEEP = 1500;
const USED_DAYS = 120;

export const useMindStore = defineStore('mind', () => {
  const state = reactive<{ data: MindData | null }>({ data: null });
  /** 每分钟走一下：过了凌晨 4 点"今天"自己换成新的一天 */
  const tick = ref(Date.now());
  setInterval(() => (tick.value = Date.now()), 60_000);
  const tz = () => useEnvironmentStore().settings.timezone;
  const today = computed(() => rhythmDate(new Date(tick.value), tz()));
  const dayOf = (at: number) => rhythmDate(new Date(at), tz());

  const saver = autoSave('settings', () => (state.data ? [{ key: 'mind', value: state.data }] : []), () => state.data, {
    apply: ([c]) => {
      const v = c && !c.deleted ? normalizeMind(c.value) : null;
      if (v) state.data = v;
    },
  });

  let hydrating: Promise<void> | null = null;
  function hydrate(): Promise<void> {
    hydrating ??= (async () => {
      const saved = await getOne<unknown>('settings', 'mind');
      state.data = normalizeMind(saved) ?? emptyMind();
      saver.start();
    })();
    return hydrating;
  }

  const d = () => state.data as MindData;
  const stamp = (at = Date.now()) => ({ id: uid('m'), at, date: dayOf(at) });
  function keep<T>(list: T[]) {
    if (list.length > KEEP) list.splice(0, list.length - KEEP);
  }

  /** 这个工具今天用过了（每日例行打勾） */
  function markUsed(tool: MindToolId, date = today.value) {
    const data = state.data;
    if (!data) return;
    const list = data.used[date] ?? [];
    if (!list.includes(tool)) data.used[date] = [...list, tool];
    const cut = shiftDate(today.value, -USED_DAYS);
    for (const k of Object.keys(data.used)) if (k < cut) delete data.used[k];
  }
  const usedToday = (tool: MindToolId) => !!state.data?.used[today.value]?.includes(tool);

  // —— 每日例行 ——
  const inRoutine = (tool: MindToolId) => !!state.data?.routine.includes(tool);
  function toggleRoutine(tool: MindToolId) {
    const data = state.data;
    if (!data) return;
    data.routine = data.routine.includes(tool) ? data.routine.filter((t) => t !== tool) : [...data.routine, tool];
  }
  function moveRoutine(from: number, to: number) {
    const r = state.data?.routine;
    if (!r || from === to || !r[from]) return;
    const [x] = r.splice(from, 1);
    r.splice(to, 0, x!);
  }

  // —— 心情打卡 ——
  function addMood(v: Pick<MoodCheck, 'mood' | 'feelings' | 'note'>) {
    d().moods.push({ ...stamp(), ...v, note: v.note.trim() });
    keep(d().moods);
  }
  const todayMood = computed(() => state.data?.moods.filter((m) => m.date === today.value).at(-1) ?? null);

  // —— 抑郁日志 ——
  function addDepression(v: Omit<DepressionEntry, 'id' | 'at' | 'date'>) {
    d().depression.push({ ...stamp(), ...v });
    keep(d().depression);
    markUsed('depression-log');
  }
  function addDoneTag(tag: string) {
    const t = tag.trim().slice(0, 12);
    if (t && !d().doneTags.includes(t)) d().doneTags.push(t);
    return t;
  }

  // —— 愉快活动 ——
  function addIdea(text: string) {
    const t = text.trim().slice(0, 40);
    if (t && !d().pleasantIdeas.includes(t)) d().pleasantIdeas.unshift(t);
  }
  function dropIdea(text: string) {
    d().pleasantIdeas = d().pleasantIdeas.filter((x) => x !== text);
  }
  function planPleasant(title: string, date: string): string | null {
    const t = title.trim().slice(0, 40);
    if (!t) return null;
    const id = uid('p');
    d().pleasant.push({ id, title: t, date });
    keep(d().pleasant);
    return id;
  }
  function finishPleasant(id: string, felt: PleasantPlan['felt'], note: string) {
    const p = d().pleasant.find((x) => x.id === id);
    if (!p) return;
    p.doneAt = Date.now();
    if (felt) p.felt = felt;
    else delete p.felt;
    p.note = note.trim();
    markUsed('pleasant', dayOf(p.doneAt));
  }
  /** 勾错了：取消勾，回到排着的 */
  function undoPleasant(id: string) {
    const p = d().pleasant.find((x) => x.id === id);
    if (!p) return;
    delete p.doneAt;
    delete p.felt;
    delete p.note;
  }
  /** 从 monday 那周起，每周多做一件（只往上加） */
  function raisePleasantGoal(monday: string) {
    const next = Math.min(PLEASANT_GOAL_MAX, pleasantGoalFor(d(), monday) + 1);
    d().pleasantGoals = { ...d().pleasantGoals, [monday]: next };
  }
  function movePleasant(id: string, date: string) {
    const p = d().pleasant.find((x) => x.id === id);
    if (p) p.date = date;
  }
  function dropPleasant(id: string) {
    d().pleasant = d().pleasant.filter((x) => x.id !== id);
  }

  // —— 宝盒 ——
  function addTreasure(v: Pick<Treasure, 'title' | 'note' | 'photoKey'>) {
    d().treasures.push({ ...stamp(), title: v.title.trim().slice(0, 40), note: v.note.trim(), ...(v.photoKey ? { photoKey: v.photoKey } : {}) });
    keep(d().treasures);
    markUsed('treasure');
  }
  function dropTreasure(id: string) {
    const t = d().treasures.find((x) => x.id === id);
    if (t?.photoKey) void dropAsset(t.photoKey);
    d().treasures = d().treasures.filter((x) => x.id !== id);
  }

  // —— 关爱习惯 ——
  function toggleHabit(id: string) {
    const day = today.value;
    const list = d().habitLog[day] ?? [];
    d().habitLog[day] = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    if (d().habitLog[day]!.length) markUsed('care-habits');
  }
  const habitDone = (id: string) => !!state.data?.habitLog[today.value]?.includes(id);
  /** 连着做满 HABIT_LEVEL_UP_DAYS 天、还有更高一档：可以往上加 */
  const canLevelUp = (h: CareHabit) => h.level < h.levels.length - 1 && habitStreak(d(), h.id, today.value) >= HABIT_LEVEL_UP_DAYS;
  function levelUp(id: string) {
    const h = d().habits.find((x) => x.id === id);
    if (h && h.level < h.levels.length - 1) h.level += 1;
  }
  function saveHabit(h: Pick<CareHabit, 'name' | 'icon' | 'levels'> & { id?: string }) {
    const levels = h.levels.map((l) => l.trim().slice(0, 30)).filter(Boolean);
    const name = h.name.trim().slice(0, 12);
    if (!name || !levels.length) return;
    const old = h.id ? d().habits.find((x) => x.id === h.id) : undefined;
    if (old) {
      old.name = name;
      old.icon = h.icon;
      old.levels = levels;
      old.level = Math.min(old.level, levels.length - 1);
    } else d().habits.push({ id: uid('h'), name, icon: h.icon, levels, level: 0 });
  }
  function dropHabit(id: string) {
    d().habits = d().habits.filter((x) => x.id !== id);
  }
  function resetHabits() {
    d().habits = DEFAULT_HABITS.map((h) => ({ ...h, levels: [...h.levels] }));
  }

  // —— 散步 ——
  function addWalk(v: Pick<Walk, 'minutes' | 'meters' | 'saw' | 'photoKey'>, startedAt: number) {
    d().walks.push({ ...stamp(startedAt), minutes: Math.max(1, Math.round(v.minutes)), ...(v.meters ? { meters: Math.round(v.meters) } : {}), saw: v.saw.trim(), ...(v.photoKey ? { photoKey: v.photoKey } : {}) });
    keep(d().walks);
    markUsed('walk');
  }

  // —— 感恩罐 ——
  function addGratitude(text: string) {
    const t = text.trim().slice(0, 200);
    if (!t) return;
    const color = GRATITUDE_COLORS[d().gratitude.length % GRATITUDE_COLORS.length]!;
    d().gratitude.push({ ...stamp(), text: t, color });
    keep(d().gratitude);
    markUsed('gratitude');
  }
  function dropGratitude(id: string) {
    d().gratitude = d().gratitude.filter((x) => x.id !== id);
  }

  // —— 日记：一天一页 ——
  function diaryPage(date: string): DiaryPage | undefined {
    return state.data?.diary.find((p) => p.date === date);
  }
  function saveDiary(page: Omit<DiaryPage, 'at'>) {
    const old = diaryPage(page.date);
    const next: DiaryPage = { ...page, at: Date.now(), stickers: page.stickers.map((s) => ({ ...s })) };
    if (old) Object.assign(old, next);
    else {
      d().diary.push(next);
      d().diary.sort((a, b) => a.date.localeCompare(b.date));
      keep(d().diary);
    }
    if (page.text.trim() || page.stickers.length) markUsed('diary', page.date === today.value ? today.value : page.date);
  }

  // —— 思绪清空 ——
  function addDump(texts: string[]): string {
    const dump: BrainDump = { ...stamp(), items: texts.map((t) => ({ id: uid('i'), text: t.trim().slice(0, 120), pile: null })).filter((i) => i.text) };
    d().dumps.push(dump);
    keep(d().dumps);
    return dump.id;
  }
  function sortDump(dumpId: string, itemId: string, pile: DumpPile) {
    const item = d().dumps.find((x) => x.id === dumpId)?.items.find((i) => i.id === itemId);
    if (item) item.pile = pile;
    const dump = d().dumps.find((x) => x.id === dumpId);
    if (dump && dump.items.every((i) => i.pile)) markUsed('brain-dump');
  }
  function toggleDumpDone(dumpId: string, itemId: string) {
    const item = d().dumps.find((x) => x.id === dumpId)?.items.find((i) => i.id === itemId);
    if (item) item.done = !item.done;
  }

  // —— 烦恼匣子 ——
  function addWorry(text: string, openOn: string) {
    const t = text.trim().slice(0, 300);
    if (!t) return;
    d().worries.push({ ...stamp(), text: t, openOn });
    keep(d().worries);
    markUsed('worry-box');
  }
  function openWorry(id: string, outcome: WorryOutcome, after: string) {
    const w = d().worries.find((x) => x.id === id);
    if (!w) return;
    w.openedAt = Date.now();
    w.outcome = outcome;
    w.after = after.trim();
    markUsed('worry-box');
  }
  function dropWorry(id: string) {
    d().worries = d().worries.filter((x) => x.id !== id);
  }

  // —— 焦虑记录 ——
  function addAnxiety(v: Pick<AnxietyEntry, 'wave' | 'sources' | 'body' | 'note'>) {
    d().anxiety.push({ ...stamp(), ...v, note: v.note.trim() });
    keep(d().anxiety);
    markUsed('anxiety-log');
  }

  // —— 焦虑之旅：一天一站 ——
  /** 走完（或改好）这一天。第一次走完时顺手做这一天说好的：担心封进烦恼匣子、工具排进每日例行 */
  function finishJourneyDay(dayId: string, answers: Record<string, string | string[]>) {
    const day = journeyDayOf(dayId);
    if (!day) return;
    const clean: Record<string, string | string[]> = {};
    for (const [k, v] of Object.entries(answers)) clean[k] = Array.isArray(v) ? v.map((x) => x.trim().slice(0, 300)).filter(Boolean) : v.trim().slice(0, 1000);
    const old = d().journeyDays.find((e) => e.day === dayId);
    if (old) {
      old.answers = clean;
      old.editedAt = Date.now();
      return;
    }
    d().journeyDays.push({ day: dayId, at: Date.now(), date: today.value, answers: clean });
    markUsed('anxiety-journey');
    for (const step of day.steps) {
      const v = clean[step.id];
      if (step.effect === 'seal-worries' && Array.isArray(v)) for (const w of v) addWorry(w, shiftDate(today.value, 7));
      if (step.effect === 'routine' && Array.isArray(v)) for (const t of v) if (isMindTool(t) && !inRoutine(t)) toggleRoutine(t);
    }
  }
  /** 重新走：二十一天写过的清空，从第 1 天出发（旧版七站路写下的留着） */
  function restartJourney() {
    d().journeyDays = [];
  }

  // —— 安心角落 ——
  function saveSafeCorner(answers: SafeCorner['answers']) {
    d().safeCorner = { answers: { ...answers }, updatedAt: Date.now() };
    markUsed('safe-corner');
  }

  // —— 呼吸、冥想、太极、54321 ——
  function addSession(tool: MindSession['tool'], seconds: number) {
    const at = Date.now();
    d().sessions.push({ tool, at, date: dayOf(at), seconds: Math.round(seconds) });
    keep(d().sessions);
    markUsed(tool);
  }

  // —— 关于我 ——
  function saveAbout(qid: string, text: string) {
    const t = text.trim().slice(0, 300);
    const all = { ...d().aboutMe };
    if (t) all[qid] = { text: t, at: Date.now() };
    else delete all[qid];
    d().aboutMe = all;
    if (t) markUsed('about-me');
  }

  // —— 专注计时器 ——
  function addFocus(minutes: number, plan: number, task: string, endedAt = Date.now()) {
    const m = Math.round(minutes);
    if (m < 1) return;
    const startedAt = endedAt - m * 60_000;
    d().focus.push({ ...stamp(startedAt), minutes: m, plan, task: task.trim().slice(0, 40) });
    keep(d().focus);
    markUsed('focus', dayOf(startedAt));
  }
  /** 从明天起每天多专注一轮（只往上加） */
  function raiseFocusGoal() {
    const from = shiftDate(today.value, 1);
    const next = Math.min(FOCUS_GOAL_MAX, focusGoalFor(d(), from) + FOCUS_GOAL_STEP);
    d().focusGoals = { ...d().focusGoals, [from]: next };
  }

  // —— 自豪的蒲公英 ——
  /** 长在花上、等着吹散的种子，从旧到新 */
  const seeds = computed(() => state.data?.proud.filter((p) => !p.blownAt) ?? []);
  function addProud(text: string): boolean {
    const t = text.trim().slice(0, 200);
    if (!t || seeds.value.length >= DANDELION_SEEDS) return false;
    d().proud.push({ ...stamp(), text: t });
    keep(d().proud);
    markUsed('dandelion');
    return true;
  }
  /** 吹散这一朵：花上的种子一起记成同一个时刻 */
  function blowDandelion() {
    const at = Date.now();
    for (const p of d().proud) if (!p.blownAt) p.blownAt = at;
  }
  function dropProud(id: string) {
    d().proud = d().proud.filter((x) => x.id !== id);
  }

  // —— 亲爱的自己 ——
  function addLetter(v: Pick<Letter, 'to' | 'whom' | 'text' | 'paper' | 'openOn'>) {
    const text = v.text.trim().slice(0, 4000);
    if (!text) return;
    const whom = v.whom?.trim().slice(0, 20);
    d().letters.push({ ...stamp(), to: v.to, text, paper: v.paper, ...(whom ? { whom } : {}), ...(v.to === 'future' && v.openOn ? { openOn: v.openOn } : {}) });
    keep(d().letters);
    markUsed('dear-me');
  }
  function openLetter(id: string) {
    const l = d().letters.find((x) => x.id === id);
    if (!l || l.openedAt) return;
    l.openedAt = Date.now();
    markUsed('dear-me');
  }
  function dropLetter(id: string) {
    d().letters = d().letters.filter((x) => x.id !== id);
  }

  // —— SMART 目标 ——
  type GoalDraft = Pick<SmartGoal, 'dream' | 'specific' | 'measure' | 'target' | 'unit' | 'progress' | 'means' | 'why' | 'due' | 'habits'>;
  function saveGoal(v: GoalDraft, id?: string): string {
    const clean = {
      dream: v.dream.trim().slice(0, 80),
      specific: v.specific.trim().slice(0, 120),
      measure: v.measure.trim().slice(0, 120),
      means: v.means.trim().slice(0, 200),
      why: v.why.trim().slice(0, 200),
      due: v.due,
      habits: v.habits.map((h) => ({ id: h.id || uid('gh'), text: h.text.trim().slice(0, 30) })).filter((h) => h.text),
    };
    const target = v.target && v.target > 0 ? v.target : undefined;
    const old = id ? d().goals.find((g) => g.id === id) : undefined;
    if (old) {
      Object.assign(old, clean);
      if (target) {
        old.target = target;
        old.unit = v.unit?.trim().slice(0, 8) ?? '';
        old.progress = Math.max(0, v.progress ?? old.progress ?? 0);
      } else {
        delete old.target;
        delete old.unit;
        delete old.progress;
      }
      return old.id;
    }
    const goal: SmartGoal = {
      id: uid('g'),
      at: Date.now(),
      date: today.value,
      ...clean,
      ...(target ? { target, unit: v.unit?.trim().slice(0, 8) ?? '', progress: Math.max(0, v.progress ?? 0) } : {}),
      log: {},
    };
    d().goals.push(goal);
    keep(d().goals);
    markUsed('smart-goal');
    return goal.id;
  }
  const goalOf = (id: string) => state.data?.goals.find((g) => g.id === id);
  function toggleGoalHabit(goalId: string, habitId: string) {
    const g = goalOf(goalId);
    if (!g) return;
    const day = today.value;
    const list = g.log[day] ?? [];
    g.log = { ...g.log, [day]: list.includes(habitId) ? list.filter((x) => x !== habitId) : [...list, habitId] };
    if (g.log[day]!.length) markUsed('smart-goal');
  }
  function setGoalProgress(goalId: string, value: number) {
    const g = goalOf(goalId);
    if (!g || !g.target || !Number.isFinite(value)) return;
    g.progress = Math.max(0, Math.round(value * 100) / 100);
    markUsed('smart-goal');
  }
  function finishGoal(goalId: string) {
    const g = goalOf(goalId);
    if (!g) return;
    g.doneAt = Date.now();
    g.doneOn = today.value;
    markUsed('smart-goal');
  }
  function reopenGoal(goalId: string) {
    const g = goalOf(goalId);
    if (!g) return;
    delete g.doneAt;
    delete g.doneOn;
  }
  function dropGoal(goalId: string) {
    d().goals = d().goals.filter((g) => g.id !== goalId);
  }

  function setCounselor(id: string | null) {
    if (!state.data) return;
    if (id) state.data.counselor = id;
    else delete state.data.counselor;
  }

  /** 思维侦探：翻过就算今天用过 */
  function visitDetective() {
    markUsed('detective');
  }

  return {
    state,
    today,
    dayOf,
    hydrate,
    markUsed,
    usedToday,
    inRoutine,
    toggleRoutine,
    moveRoutine,
    addMood,
    todayMood,
    addDepression,
    addDoneTag,
    addIdea,
    dropIdea,
    planPleasant,
    finishPleasant,
    undoPleasant,
    raisePleasantGoal,
    movePleasant,
    dropPleasant,
    addTreasure,
    dropTreasure,
    toggleHabit,
    habitDone,
    canLevelUp,
    levelUp,
    saveHabit,
    dropHabit,
    resetHabits,
    addWalk,
    addGratitude,
    dropGratitude,
    diaryPage,
    saveDiary,
    addDump,
    sortDump,
    toggleDumpDone,
    addWorry,
    openWorry,
    dropWorry,
    addAnxiety,
    finishJourneyDay,
    restartJourney,
    saveSafeCorner,
    addSession,
    saveAbout,
    addFocus,
    raiseFocusGoal,
    seeds,
    addProud,
    blowDandelion,
    dropProud,
    addLetter,
    openLetter,
    dropLetter,
    saveGoal,
    goalOf,
    toggleGoalHabit,
    setGoalProgress,
    finishGoal,
    reopenGoal,
    dropGoal,
    setCounselor,
    visitDetective,
  };
});
