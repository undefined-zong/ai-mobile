import { buildParallelMessages, errorText, isAbortError, samplerRequest } from '@app/ai';
import {
  captureRefs,
  clockOf,
  entryLabel,
  nowDayMinute,
  PARALLEL_USER,
  parallelEnvMinutes,
  parallelNames,
  parallelNoteText,
  parseParallelAdjust,
  parseParallelReply,
  RHYTHM_DAY_START_HOUR,
  settleCapture,
  shiftDate,
  type CaptureDay,
  type CaptureItemDraft,
  type CaptureMoveDraft,
  type CaptureNow,
  type CapturePlan,
  type Character,
  type ParallelAdjustDraft,
  type ParallelEntry,
  type ParallelNote,
  type Persona,
} from '@app/shared';
import { reactive } from 'vue';
import { calendarState, unlinkCalendar } from './calendarSync';
import { baseFills, editEntry, hasTask, myEntriesOn, parallelPreset, parallelStatus, parallelToday, personaFor, rememberNote, removeEntry } from './parallel';
import { applyCapture } from './parallelCapture';
import { useAiStore } from '@/stores/ai';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useEnvironmentStore } from '@/stores/environment';
import { useParallelStore } from '@/stores/parallel';
import { uid } from '@/utils/id';

/**
 * 每天第一次打开 App 时"看一眼今天"（设计文档 §9.16）：
 * - 凌晨 4 点以后（也不早于起床前两小时、不晚于睡觉前一小时）第一次打开，弹一次（components/parallel/DailyCheckIn.vue）；一天只弹一次；
 * - 她（正陪着你的那个角色）用自己的口吻说一句开场，陪你看一眼今天的安排；
 * - 你跟她说想怎么改（"今天好累，健身挪到明天""下午加个取快递"），她回你，并写出要挪的、今天不做的、挪到明天的、要加的；
 *   程序再查一遍冲突（同 AI 记一件事），你点一下"照这样改"才改；
 * - 来回说的话是平行时空里她的一条留言（开场那句）和下面的回复，有你参与的写进她的记忆。
 * 提示词在"平行时空"预设里（陪你看今天 parallel-checkin、照你说的改今天 parallel-adjust），调"平行时空"的 API。
 */

const START = RHYTHM_DAY_START_HOUR * 60;

/** 弹窗开着没有、陪你看的是哪个角色（App.vue 里的 DailyCheckIn 看着它；平行时空里点开早上那条、设置里"现在看一眼"也打开它） */
export const checkInView = reactive<{ open: boolean; characterId: string }>({ open: false, characterId: '' });

/** 打开"看一眼今天"（自己点开的：不管今天弹没弹过） */
export function showCheckIn(characterId: string) {
  checkInView.characterId = characterId;
  checkInView.open = true;
}

/** 她写出的改法（按她那一句回复的 id）：这次打开 App 期间关了弹窗再打开还在 */
export const checkInProposals = reactive<Record<string, CheckInProposal>>({});

/** 现在要不要弹：设置开着、今天还没弹过、在今天醒着的时候；弹给正陪着你的那个角色（没有角色时为空） */
export function checkInDue(now = Date.now()): Character | null {
  const parallel = useParallelStore();
  if (!parallel.ready || !parallel.settings.checkIn) return null;
  if (parallel.settings.checkedIn === parallelToday()) return null;
  const env = useEnvironmentStore().settings;
  const minute = nowDayMinute(now, env.timezone);
  const e = parallelEnvMinutes(env);
  // 凌晨 4 点以后、起床前两小时以后才算新的一天开始了；快睡觉了就不弹
  if (minute < Math.max(START, e.wake - 120) || minute >= e.sleep - 60) return null;
  const chars = useCharacterStore();
  return chars.byId(useAppStore().activeCharacterId) ?? chars.list[0] ?? null;
}

/** 弹过了：今天不再弹 */
export function markCheckedIn() {
  useParallelStore().settings.checkedIn = parallelToday();
}

/** 能不能跟她说（API 接通了、有平行时空预设）；不能时只看安排 */
export function checkInStatus(c: Character) {
  return parallelStatus(c);
}

/** 今天开场的那一条（今天已经开过场的就用它） */
export function checkInNoteOf(characterId: string): ParallelNote | undefined {
  return useParallelStore().notesOf(characterId, parallelToday()).find((n) => n.checkIn);
}

const busyKey = (id: string) => `checkin:${id}`;

/** 她开场说一句（写进平行时空，是她今天的一条留言）；今天已经开过场的直接用 */
export async function openCheckIn(c: Character): Promise<{ ok: true; note: ParallelNote } | { ok: false; reason: string }> {
  const parallel = useParallelStore();
  const had = checkInNoteOf(c.id);
  if (had) return { ok: true, note: had };
  const status = parallelStatus(c);
  if (!status.ok) return status;
  const key = busyKey(c.id);
  if (parallel.busy[key]) return { ok: false, reason: `${c.name}正在写` };
  const preset = parallelPreset(c)!;
  const { persona, fills } = baseFills(c);
  parallel.busy[key] = true;
  delete parallel.failures[key];
  try {
    const { value, result } = await useAiStore().system.json(
      'parallel',
      {
        messages: buildParallelMessages({
          task: hasTask(preset, 'parallel-checkin') ? 'parallel-checkin' : 'parallel-post',
          characterName: c.name, pronoun: c.pronoun, userName: persona.name, now: new Date(), timeZone: useEnvironmentStore().settings.timezone,
          fills: { ...fills, parallelAsk: `这一次：新的一天，${persona.name}刚打开 App，${c.name}陪${persona.name}看一眼今天的安排，说一句开场（轻松、没压力，让${persona.name}知道想改哪里都可以跟${c.name}说）。` },
        }, preset),
        ...samplerRequest(preset.sampler),
      },
      parseParallelReply,
    );
    const now = Date.now();
    const note = parallel.addNote({
      id: uid('pnote'), characterId: c.id, date: parallelToday(), authorId: c.id, text: value.text, kind: 'note',
      replies: [], at: now, updatedAt: now, source: 'device', model: result.model, checkIn: true,
    });
    return { ok: true, note };
  } catch (e) {
    const reason = isAbortError(e) ? '取消了' : errorText(e);
    parallel.failures[key] = reason;
    return { ok: false, reason };
  } finally {
    delete parallel.busy[key];
  }
}

// —— 你跟她说想怎么改 ——

/** 她照你说的写出来的改法（查过冲突）：点"照这样改"才改 */
export interface CheckInProposal {
  /** 要加的（今天、明天；挪到明天的那几件也在这里）和要挪时间的 */
  plan: CapturePlan;
  /** 今天不做的（tomorrow：挪到明天，明天那一件在 plan.items 里） */
  drops: { entry: ParallelEntry; tomorrow: boolean }[];
  /** 改成不定时的 */
  untimed: ParallelEntry[];
  /** 给你看的几行 */
  lines: string[];
  /** 用不上的（编号不对、定死的、做完了的） */
  skipped: string[];
  applied?: boolean;
}

/** 这一条下面她在回你、上次没回成的原因 */
export function checkInState(noteId: string): { busy: boolean; failure?: string } {
  const parallel = useParallelStore();
  return { busy: !!parallel.busy[busyKey(noteId)], failure: parallel.failures[busyKey(noteId)] };
}

/**
 * 你说了一句：写在开场那条下面，她回你；你说了要改的，她写出怎么改，程序查一遍冲突（撞上的、排到已经过去的挪到最近的空档）。
 * 返回她这一句回复的 id 和改法（没要改时为空）
 */
export async function talkCheckIn(noteId: string, text: string): Promise<{ replyId: string; proposal: CheckInProposal | null } | null> {
  const parallel = useParallelStore();
  const n = parallel.noteById(noteId);
  const c = useCharacterStore().byId(n?.characterId);
  const said = text.trim();
  if (!n || !c || !said) return null;
  const key = busyKey(noteId);
  if (parallel.busy[key]) return null;
  // 刚才没回成的那句你已经说过了：重说时不再写一遍
  const last = n.replies.at(-1);
  if (!(last?.authorId === PARALLEL_USER && last.text === said)) parallel.addReply(noteId, PARALLEL_USER, said);
  rememberNote(noteId);
  return replyCheckIn(noteId);
}

/** 她回你最后说的那句（没回成时可以再试一次） */
export async function replyCheckIn(noteId: string): Promise<{ replyId: string; proposal: CheckInProposal | null } | null> {
  const parallel = useParallelStore();
  const n = parallel.noteById(noteId);
  const c = useCharacterStore().byId(n?.characterId);
  const said = n?.replies.at(-1);
  if (!n || !c || said?.authorId !== PARALLEL_USER) return null;
  const key = busyKey(noteId);
  if (parallel.busy[key]) return null;
  const status = parallelStatus(c);
  if (!status.ok) {
    parallel.failures[key] = status.reason;
    return null;
  }
  const preset = parallelPreset(c)!;
  const env = useEnvironmentStore().settings;
  const { persona, mine, fills } = baseFills(c, { except: noteId });
  const today = parallelToday();
  const names = parallelNames(persona.name, (id) => useCharacterStore().byId(id)?.name ?? '已删除的角色');
  const canAdjust = hasTask(preset, 'parallel-adjust');
  parallel.busy[key] = true;
  delete parallel.failures[key];
  try {
    const { value } = await useAiStore().system.json(
      'parallel',
      {
        messages: buildParallelMessages({
          task: canAdjust ? 'parallel-adjust' : 'parallel-reply',
          characterName: c.name, pronoun: c.pronoun, userName: persona.name, now: new Date(), timeZone: env.timezone,
          fills: {
            ...fills,
            parallelThread: `早上${c.name}陪${persona.name}看今天的安排，来回说的：\n${parallelNoteText(n, names, env.timezone, { replies: 16 })}`,
            parallelAsk: `这一次：${persona.name}在看今天（${today}）的安排，刚说了「${said.text}」。${c.name}回这一句；${persona.name}说了想怎么改的，写出怎么改（${persona.name}那边的编号 U1、U2……；明天是 ${shiftDate(today, 1)}）。`,
          },
        }, preset),
        ...samplerRequest(preset.sampler),
      },
      (v): ParallelAdjustDraft | null => {
        if (canAdjust) return parseParallelAdjust(v);
        const r = parseParallelReply(v);
        return r ? { text: r.text, moves: [], drops: [], adds: [] } : null;
      },
    );
    if (!parallel.noteById(noteId)) return null;
    const reply = parallel.addReply(noteId, c.id, value.text);
    rememberNote(noteId);
    if (!reply) return null;
    const proposal = buildProposal(persona, mine, value);
    if (proposal) checkInProposals[reply.id] = proposal;
    return { replyId: reply.id, proposal };
  } catch (e) {
    if (!isAbortError(e)) parallel.failures[key] = errorText(e);
    return null;
  } finally {
    delete parallel.busy[key];
  }
}

/** "今天" / "明天" */
function dayWord(date: string, today: string): string {
  return date === today ? '今天' : '明天';
}

/** 她写的改法 → 查过冲突的一份（编号按她看到的那份你今天的安排对） */
function buildProposal(persona: Persona, mine: ParallelEntry[], draft: ParallelAdjustDraft): CheckInProposal | null {
  if (!draft.moves.length && !draft.drops.length && !draft.adds.length) return null;
  const env = useEnvironmentStore().settings;
  const today = parallelToday();
  const tomorrow = shiftDate(today, 1);
  const clock: CaptureNow = { today, minute: nowDayMinute(Date.now(), env.timezone) };
  const byRef = (ref: string) => mine[Number(ref.slice(1)) - 1];
  const skipped: string[] = [];

  // 今天不做的：定死的、做完的不动
  const drops: CheckInProposal['drops'] = [];
  for (const d of draft.drops) {
    const e = byRef(d.ref);
    if (!e) skipped.push(`${d.ref}：没有这一项`);
    else if (e.fixed || e.done) skipped.push(`${entryLabel(e)}：${e.fixed ? '定死的' : '做完了'}，没动`);
    else if (!drops.some((x) => x.entry.key === e.key)) drops.push({ entry: e, tomorrow: d.tomorrow });
  }
  const dropped = new Set(drops.map((d) => d.entry.key));

  // 查冲突用今天（去掉今天不做的）、明天的安排
  const days: CaptureDay[] = [today, tomorrow].map((date) => ({
    date,
    entries: myEntriesOn(persona, date).filter((e) => date !== today || !dropped.has(e.key)),
    calendar: [],
  }));
  const refs = captureRefs(days, clock);
  const moves: CaptureMoveDraft[] = [];
  const untimed: ParallelEntry[] = [];
  for (const m of draft.moves) {
    const e = byRef(m.ref);
    if (!e) {
      skipped.push(`${m.ref}：没有这一项`);
      continue;
    }
    if (dropped.has(e.key)) continue;
    if (e.fixed || e.done) {
      skipped.push(`${entryLabel(e)}：${e.fixed ? '定死的' : '做完了'}，没挪`);
      continue;
    }
    if (!m.time) {
      if (e.start !== null && e.kind !== 'todo') untimed.push(e);
      continue;
    }
    const r = refs.find((x) => x.date === today && x.entry.key === e.key);
    if (r) moves.push({ ref: r.ref, time: m.time, why: '' });
    else skipped.push(`${entryLabel(e)}：已经开始或者过了，没挪`);
  }

  // 要加的：挪到明天的照原来的时间放到明天，新加的放在说的那天
  const items: CaptureItemDraft[] = [
    ...drops.filter((d) => d.tomorrow).map((d): CaptureItemDraft => ({
      date: tomorrow,
      time: d.entry.start !== null ? clockOf(d.entry.start) : '',
      minutes: d.entry.start !== null && d.entry.end !== null ? Math.max(0, d.entry.end - d.entry.start) : 0,
      title: d.entry.title.slice(0, 60),
      note: '从今天挪过来的',
      checklist: (d.entry.checklist ?? []).filter((x) => !x.done).map((x) => x.text),
      why: '',
    })),
    ...draft.adds.map((a): CaptureItemDraft => ({
      date: a.tomorrow ? tomorrow : today, time: a.time, minutes: a.minutes, title: a.title, note: a.note, checklist: [], why: '',
    })),
  ];
  const plan = settleCapture({ items, moves, summary: '' }, days, refs, clock, env);

  const lines = [
    ...plan.moves.map((m) => `${m.ref.entry.title}：${m.ref.entry.time} → ${m.time}${m.shifted ? `（${m.shifted}）` : ''}`),
    ...untimed.map((e) => `${e.title}：改成不定时`),
    ...drops.map((d) => `${d.entry.title}：${d.tomorrow ? '挪到明天' : '今天不做了'}`),
    ...plan.items.filter((it) => it.note !== '从今天挪过来的' || it.date !== tomorrow).map((it) =>
      `加上：${dayWord(it.date, today)} ${it.time || '不定时'} ${it.title}${it.shifted ? `（${it.shifted}）` : ''}${it.conflict ? `（${it.conflict}）` : ''}`),
  ];
  skipped.push(...plan.dropped);
  if (!lines.length) return skipped.length ? { plan, drops, untimed, lines, skipped } : null;
  return { plan, drops, untimed, lines, skipped };
}

/** 照这样改：今天不做的拿掉（挪到明天的记到明天），挪时间的改在各自的来源上，新加的记成"自己记的"（开着同步的写进 Google 日历） */
export async function applyProposal(persona: Persona, p: CheckInProposal): Promise<string> {
  if (p.applied) return '';
  p.applied = true;
  const parallel = useParallelStore();
  const today = parallelToday();
  const errors: string[] = [];
  for (const d of p.drops) {
    const item = d.entry.kind === 'item' ? parallel.itemOf(persona.id, today, d.entry.key.slice('item:'.length)) : undefined;
    const linked = item?.calendar ? (JSON.parse(JSON.stringify(item)) as typeof item) : null;
    removeEntry(persona, d.entry);
    if (linked) await unlinkCalendar(persona, linked).catch((e: unknown) => errors.push(errorText(e)));
  }
  for (const e of p.untimed) editEntry(persona, e, { time: '' });
  const res = await applyCapture(persona, p.plan, {
    items: p.plan.items.map(() => true),
    moves: p.plan.moves.map(() => true),
    calendar: parallel.settings.calendarSync && calendarState(persona).ok,
  });
  const err = errors[0] ?? res.calendarError;
  return err ? `改好了；Google 日历没跟着改：${err}` : '改好了';
}

/** 你今天那一边（弹窗里给你看的）：按你用的人设 */
export function checkInPersona(characterId: string): Persona {
  return personaFor(characterId);
}
