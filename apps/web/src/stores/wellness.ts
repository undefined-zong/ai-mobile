import {
  ANX_WAVES,
  JOURNEY_STOPS,
  MOOD_WEATHER,
  WELL_TOOLS,
  emptyWellness,
  normalizeWellness,
  rhythmDate,
  shiftDate,
  streakOf,
  type AnxEntry,
  type CaseFile,
  type CornerNote,
  type JournalEntry,
  type MoodEntry,
  type SensesEntry,
  type WellToolId,
  type WellnessData,
} from '@app/shared';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { autoSave, getOne } from '@/db/idb';
import { uid } from '@/utils/id';
import { useEnvironmentStore } from './environment';

/**
 * 心理健康（场景模块 mind，设计文档 §9.20）：工具里记下的东西都在这里。
 * 存在本机（settings 表的 wellness 一项），多设备同步；"今天"按节律日（凌晨 4 点换天），同其余模块。
 */
export const useWellnessStore = defineStore('wellness', () => {
  const data = ref<WellnessData>(emptyWellness());
  const ready = ref(false);

  const saver = autoSave('settings', () => [{ key: 'wellness', value: data.value }], data, {
    apply: ([c]) => {
      if (c && !c.deleted) data.value = normalizeWellness(c.value);
    },
  });

  async function hydrate() {
    data.value = normalizeWellness(await getOne<WellnessData>('settings', 'wellness'));
    ready.value = true;
    saver.start();
  }

  const tz = () => useEnvironmentStore().settings.timezone;
  const dayOf = (at: number) => rhythmDate(new Date(at), tz());
  /** 今天（节律日）；每分钟跟一次，过了凌晨 4 点首页的勾跟着换 */
  const tick = ref(Date.now());
  setInterval(() => (tick.value = Date.now()), 60_000);
  const today = computed(() => dayOf(tick.value));

  // —— 我的日常 ——
  const inRoutine = (t: WellToolId) => data.value.routine.includes(t);
  function toggleRoutine(t: WellToolId) {
    data.value.routine = inRoutine(t) ? data.value.routine.filter((x) => x !== t) : [...data.value.routine, t];
  }
  /** 今天做过的工具 */
  const doneToday = computed(() => new Set(data.value.activity.filter((a) => dayOf(a.at) === today.value).map((a) => a.tool)));
  /** 这个工具连着做了几天 */
  function streak(t: WellToolId): number {
    const days = new Set(data.value.activity.filter((a) => a.tool === t).map((a) => dayOf(a.at)));
    return streakOf(days, today.value, (d) => shiftDate(d, -1));
  }

  /**
   * 做完一次：记一笔，焦虑之旅下一站要的正是这件就往前走一站。
   * 返回走到的站名（走了一站时）
   */
  function mark(tool: WellToolId, seconds?: number): string | null {
    data.value.activity.push({ tool, at: Date.now(), ...(seconds ? { seconds: Math.round(seconds) } : {}) });
    if (data.value.activity.length > 3000) data.value.activity.splice(0, data.value.activity.length - 3000);
    const next = JOURNEY_STOPS[data.value.journeyAt];
    if (next && next.tool === tool) {
      data.value.journeyAt += 1;
      if (data.value.journeyAt >= JOURNEY_STOPS.length) data.value.journeyDoneAt = Date.now();
      return next.name;
    }
    return null;
  }
  function restartJourney() {
    data.value.journeyAt = 0;
    data.value.journeyDoneAt = null;
  }

  // —— 心情日志、焦虑记录：一天一条，同一天再记就改那一条 ——
  function todayEntry<T extends { at: number }>(list: T[]): T | undefined {
    return list.find((x) => dayOf(x.at) === today.value);
  }
  function saveMood(input: Omit<MoodEntry, 'id' | 'at'>): MoodEntry {
    const old = todayEntry(data.value.moods);
    if (old) {
      Object.assign(old, input, { at: Date.now() });
      return old;
    }
    const e: MoodEntry = { id: uid('mood'), ...input, at: Date.now() };
    data.value.moods.unshift(e);
    return e;
  }
  function saveAnx(input: Omit<AnxEntry, 'id' | 'at'>): AnxEntry {
    const old = todayEntry(data.value.anxieties);
    if (old) {
      Object.assign(old, input, { at: Date.now() });
      return old;
    }
    const e: AnxEntry = { id: uid('anx'), ...input, at: Date.now() };
    data.value.anxieties.unshift(e);
    return e;
  }

  // —— 关爱习惯 ——
  const careToday = computed(() => new Set(data.value.careDone[today.value] ?? []));
  function toggleCare(id: string) {
    const set = new Set(data.value.careDone[today.value] ?? []);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    data.value.careDone = { ...data.value.careDone, [today.value]: [...set] };
  }
  function careStreak(id: string): number {
    const days = new Set(Object.entries(data.value.careDone).filter(([, ids]) => ids.includes(id)).map(([d]) => d));
    return streakOf(days, today.value, (d) => shiftDate(d, -1));
  }

  // —— 日记：一天一篇 ——
  function journalOf(date: string): JournalEntry {
    let e = data.value.journal.find((x) => x.date === date);
    if (!e) {
      e = { id: uid('jr'), date, text: '', stickers: [], paper: '#fffaf0', updatedAt: 0 };
      data.value.journal.unshift(e);
      data.value.journal.sort((a, b) => b.date.localeCompare(a.date));
      e = data.value.journal.find((x) => x.date === date)!;
    }
    return e;
  }

  function saveCorner(c: Omit<CornerNote, 'updatedAt'>) {
    data.value.corner = { ...c, updatedAt: Date.now() };
  }

  function addSenses(e: Omit<SensesEntry, 'id' | 'at'>) {
    data.value.senses.unshift({ id: uid('sn'), ...e, at: Date.now() });
  }

  function addCase(title: string): CaseFile {
    const c: CaseFile = { id: uid('case'), title: title.trim(), facts: [], move: '', due: '', closedAt: null, verdict: '', createdAt: Date.now() };
    data.value.cases.unshift(c);
    return data.value.cases[0]!;
  }

  // —— 给Ta看的近况（场景任务里）：最近 7 天的心情、焦虑、习惯、散步，挂着的案子和匣子，今天的日常 ——
  function digest(): string {
    const d = data.value;
    const since = shiftDate(today.value, -6);
    const recent = <T extends { at: number }>(list: T[]) => list.filter((x) => dayOf(x.at) >= since);
    const lines: string[] = [`今天是 ${today.value}`];
    const routine = d.routine.map((t) => `${WELL_TOOLS[t].name}${doneToday.value.has(t) ? '（做了）' : '（还没做）'}`);
    if (routine.length) lines.push(`今天的日常：${routine.join('、')}`);
    const moods = recent(d.moods);
    if (moods.length)
      lines.push(
        `最近的心情天气：${moods
          .slice()
          .reverse()
          .map((m) => `${dayOf(m.at).slice(5)} ${MOOD_WEATHER[m.level - 1]?.name}${m.did.length ? `（做了：${m.did.join('、')}）` : ''}${m.note ? ` “${m.note.slice(0, 60)}”` : ''}`)
          .join('；')}`,
      );
    const anx = recent(d.anxieties);
    if (anx.length)
      lines.push(
        `最近心里的浪：${anx
          .slice()
          .reverse()
          .map((a) => `${dayOf(a.at).slice(5)} ${ANX_WAVES[a.level - 1]?.name}${a.why.length ? `（因为：${a.why.join('、')}）` : ''}${a.note ? ` “${a.note.slice(0, 60)}”` : ''}`)
          .join('；')}`,
      );
    const careDays = Object.entries(d.careDone).filter(([day]) => day >= since);
    if (d.careHabits.length && careDays.length) {
      const counts = d.careHabits.map((h) => `${h.name} ${careDays.filter(([, ids]) => ids.includes(h.id)).length}/7 天`);
      lines.push(`关爱习惯这 7 天：${counts.join('、')}`);
    }
    const walks = d.walks.filter((w) => dayOf(w.startAt) >= since);
    if (walks.length) lines.push(`这 7 天散步 ${walks.length} 次，一共 ${walks.reduce((s, w) => s + w.minutes, 0)} 分钟`);
    const open = d.cases.filter((c) => !c.closedAt);
    if (open.length) lines.push(`没结的案子：${open.slice(0, 4).map((c) => `「${c.title}」${c.move ? `下一步：${c.move}` : '还没定下一步'}${c.due ? `，期限 ${c.due}` : ''}`).join('；')}`);
    const locked = d.worries.filter((w) => !w.openedAt);
    if (locked.length) lines.push(`烦恼匣子里锁着 ${locked.length} 件${locked.some((w) => w.openAfter <= Date.now()) ? '，有的已经到了该拿出来处理的时候' : ''}`);
    const todos = d.thoughts.filter((t) => t.state === 'todo');
    if (todos.length) lines.push(`思绪清空里变成待办、还没做的：${todos.slice(0, 5).map((t) => t.text).join('、')}`);
    const joys = d.joys.filter((j) => !j.doneAt && j.date && j.date >= today.value);
    if (joys.length) lines.push(`排上日子的愉快活动：${joys.slice(0, 4).map((j) => `${j.date.slice(5)} ${j.title}`).join('、')}`);
    const grat = recent(d.gratitude);
    if (grat.length) lines.push(`最近投进感恩罐的：${grat.slice(0, 3).map((g) => g.text.slice(0, 40)).join('；')}`);
    if (d.journeyAt > 0 && d.journeyAt < JOURNEY_STOPS.length) lines.push(`焦虑之旅走到第 ${d.journeyAt} 站，下一站：${JOURNEY_STOPS[d.journeyAt]!.name}`);
    return lines.join('\n');
  }

  return {
    data,
    ready,
    hydrate,
    today,
    dayOf,
    inRoutine,
    toggleRoutine,
    doneToday,
    streak,
    mark,
    restartJourney,
    todayEntry,
    saveMood,
    saveAnx,
    careToday,
    toggleCare,
    careStreak,
    journalOf,
    saveCorner,
    addSenses,
    addCase,
    digest,
  };
});
