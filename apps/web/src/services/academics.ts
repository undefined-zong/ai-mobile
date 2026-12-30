import { academicsWanted, buildAcademicsMessages, errorText, samplerRequest, type AcademicsFill } from '@app/ai';
import {
  ACADEMICS_TASKS,
  academicsOutline,
  AGENT_META,
  bioOutline,
  clockOf,
  courseCode,
  itemCode,
  markerName,
  parseAcademicsItem,
  parseAcademicsProposal,
  parseAcademicsWriting,
  plannerDayText,
  plannerWeekText,
  shiftDate,
  WEEKDAY_LABEL,
  worksOutline,
  type AcademicItemPatch,
  type Academics,
  type AcademicsRedo,
  type AcademicsScan,
  type AcademicsTask,
  type CanvasSnapshot,
  type ISODate,
  type Message,
  type MessagePart,
  type Persona,
  type Preset,
  inHistoryScope, markerScope, messageModule,
} from '@app/shared';
import { calendarBusy, calendarState } from './calendarSync';
import { canvasConnection, fetchCanvas } from './canvas';
import { MissingPresetError } from './prompt';
import { MEMORY_TYPE_META } from '@/mock/memories';
import { useAcademicsStore } from '@/stores/academics';
import { useAiStore } from '@/stores/ai';
import { useBookStore } from '@/stores/books';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useEnvironmentStore } from '@/stores/environment';
import { useLibraryStore } from '@/stores/library';
import { useMemoryStore } from '@/stores/memory';
import { useParallelStore } from '@/stores/parallel';
import { usePersonaStore } from '@/stores/personas';
import { usePlannerStore } from '@/stores/planner';

/**
 * 学业 · AI 帮你填（设计文档 §9.19）：「学业」的 API + "学业"预设（自带"学业 · AI 帮你填"）。
 * - 从程序里收集（academics-scan）：打开学业页时离上次超过设置的小时数就自己看一遍，也能点"从程序里收集"；
 * - 照你给的填（academics-fill）：你随口说一句、粘一段课程大纲或作业要求；
 * - 补全一项（academics-item）：加 / 改一项时补上空着的；
 * - 写作品集和传记（academics-write）：收集完、照你给的填完接着写（用同一批材料，照你给的那句也交给它），
 *   打开学业页时离上次写超过设置的小时数也自己写一遍，作品集和传记里也能点"让 AI 接着写"、重写一篇 / 一节。
 *   写好的直接放进作品集和传记（能撤销），不用你挑。
 * 收集哪些地方就是预设里开着的程序填充块：关掉的那块程序不去读（例如关掉"Google 日历"就不连日历，关掉"Canvas"就不连 Canvas）。
 * 接了 Canvas 时（services/canvas.ts）：连着 Canvas 的项截止、交没交以 Canvas 为准；从程序里收集时 AI 漏掉的还没交的作业由程序补上。
 * 看出来的先放着给你看（设置里开了"直接用上"就直接用上，能撤销）；往前、往后看几天在学业页的 AI 设置里改。
 */

/** 学业用途选中的预设 */
export function academicsPreset(): Preset | undefined {
  return useLibraryStore().taskPreset('academics');
}

type Status = { ok: true } | { ok: false; reason: string; fix: string };

/** 能不能让 AI 填（API 接通了、有"学业"预设）；不能时说明原因、去哪改 */
export function academicsStatus(): Status {
  const s = useAiStore().status('academics');
  if (!s.live) return { ok: false, reason: `「${AGENT_META.academics.label}」的 API 还没接通：${s.reason}`, fix: '/me/api?feature=academics' };
  if (!academicsPreset()) return { ok: false, reason: new MissingPresetError('学业').message, fix: '/me/presets?cat=academics' };
  return { ok: true };
}

/** 能不能让 AI 写作品集和传记：在 academicsStatus 之外，学业预设里要有开着的"写作品集和传记"那几块（复制、导入的旧预设可能没有） */
export function academicsWriteStatus(): Status {
  const s = academicsStatus();
  if (!s.ok) return s;
  const preset = academicsPreset() as Preset;
  const has = preset.blocks.some((b) => !b.marker && b.enabled && b.triggers?.includes('academics-write'));
  return has ? s : { ok: false, reason: `学业预设"${preset.name}"里没有开着的"${ACADEMICS_TASKS['academics-write']}"那几块：换回自带的"学业 · AI 帮你填"，或者把那几块复制过来`, fix: '/me/presets?cat=academics' };
}

// —— 从程序里收集 ——

interface GatherCtx {
  data: Academics;
  persona: Persona;
  today: ISODate;
  timeZone: string;
  /** 往前看到这个时刻（毫秒） */
  since: number;
  /** 往后看的这几天（含今天） */
  ahead: ISODate[];
  input: string;
  /** 这次从 Canvas 拉回来的（没接、预设里关掉了那块时没有） */
  canvas: CanvasSnapshot | null;
  /** 写作品集和传记时要重写的那一篇、那一节 */
  redo: AcademicsRedo;
  task: AcademicsTask;
}

function dayLabel(date: ISODate): string {
  return `${date} ${WEEKDAY_LABEL[new Date(`${date}T12:00:00Z`).getUTCDay()]}`;
}

function stamp(at: number, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('zh-CN', { timeZone, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
  } catch {
    return new Date(at).toISOString().slice(5, 16).replace('T', ' ');
  }
}

/** 所有聊天里这段时间的消息（内存里有的：每条聊天最近的几百条），带上是和谁的 */
function recentMessages(since: number): { m: Message; name: string }[] {
  const chat = useChatStore();
  const chars = useCharacterStore();
  const out: { m: Message; name: string }[] = [];
  for (const c of chat.chats) {
    const name = chars.byId(c.characterId)?.name ?? 'Ta';
    for (const m of chat.list(c.id)) if (m.createdAt >= since) out.push({ m, name });
  }
  return out.sort((a, b) => a.m.createdAt - b.m.createdAt);
}

/** 这段时间聊天里某一种卡片 */
function partsOf<T extends MessagePart['type']>(since: number, type: T): { at: number; name: string; p: Extract<MessagePart, { type: T }> }[] {
  return recentMessages(since).flatMap(({ m, name }) => m.parts.filter((p): p is Extract<MessagePart, { type: T }> => p.type === type).map((p) => ({ at: m.createdAt, name, p })));
}

const join = (lines: string[]) => lines.filter(Boolean).join('\n');

/** 从 Canvas 拉哪几天的：往前、往后看几天和聊天、日历一样，按 AI 设置 */
function canvasWindow(c: GatherCtx): { from: ISODate; to: ISODate } {
  return { from: shiftDate(c.today, -useAcademicsStore().aiSettings.pastDays), to: c.ahead[c.ahead.length - 1] ?? c.today };
}

/** Canvas 拉回来的写成给模型看的：课程大纲在前、作业和日历上的事按日子旧的在前、课在最后（太长时截掉的是前面的）；标着学业里已填的编号 */
function canvasText(s: CanvasSnapshot, c: GatherCtx): string {
  const filledCourse = new Map<string, string>();
  const filledItem = new Map<string, string>();
  c.data.courses.forEach((co, ci) => {
    if (co.canvas) filledCourse.set(co.canvas, courseCode(ci));
    co.items.forEach((it, ii) => it.canvas && filledItem.set(it.canvas, itemCode(ci, ii)));
  });
  const nameOf = new Map(s.courses.map((x) => [x.ref, x.name]));
  const works = [...s.works].sort((x, y) => (x.due ?? '').localeCompare(y.due ?? '')).map((w) => {
    const parts = [
      nameOf.get(w.courseRef) ?? w.courseRef,
      w.kind === 'event' ? `日历上的事，${w.due}` : w.due ? `截止 ${w.due}` : '没写截止',
      w.kind === 'assignment' ? (w.done ? '交了' : '没交') : '',
      w.points ? `${w.points} 分` : '',
      filledItem.has(w.ref) ? `已填 ${filledItem.get(w.ref)}` : '还没填',
    ].filter(Boolean);
    return `${w.ref} ${w.title}｜${parts.join('｜')}${w.detail ? `\n  说明：${w.detail.replace(/\n+/g, ' ')}` : ''}`;
  });
  const { from, to } = canvasWindow(c);
  const courses = s.courses.map((x) => `${x.ref} ${x.name}${x.code && x.code !== x.name ? `（${x.code}）` : ''}${x.term ? `，${x.term}` : ''}｜${filledCourse.has(x.ref) ? `已填 ${filledCourse.get(x.ref)}` : '还没填'}`);
  return join([
    s.courses.filter((x) => x.syllabus).map((x) => `【${x.name} 的课程大纲】\n${x.syllabus}`).join('\n\n'),
    works.length ? `Canvas 上 ${from} 到 ${to} 的作业和日历上的事（旧的在前）：\n${works.join('\n')}` : `Canvas 上 ${from} 到 ${to} 没有作业和日历上的事`,
    courses.length ? `Canvas 上这学期的课：\n${courses.join('\n')}` : 'Canvas 上没有在上的课',
  ]);
}

/** 每一块程序填充块从哪收集（缺了哪块类型检查就过不去） */
const GATHER: Record<AcademicsFill, (c: GatherCtx) => string | Promise<string>> = {
  academicsNow: (c) => `今天：${dayLabel(c.today)}，时区 ${c.timeZone}`,
  academicsCurrent: (c) => academicsOutline(c.data, c.task !== 'academics-write'),
  academicsWorks: (c) => worksOutline(c.data, c.redo),
  academicsBio: (c) => bioOutline(c.data, c.persona.name, c.today, c.redo),
  academicsInput: (c) => c.input,
  academicsPersona: (c) => `${c.persona.name}${c.persona.description.trim() ? `：${c.persona.description.trim()}` : ''}`,
  academicsProfile: () => {
    const memory = useMemoryStore();
    const seen = new Set<string>();
    return useCharacterStore()
      .list.map((ch) => {
        const lines = (memory.profileOf(ch.id)?.lines ?? []).filter((l) => l.text.trim() && !seen.has(l.text.trim()) && seen.add(l.text.trim()));
        return lines.length ? `【${ch.name}知道的你】\n${lines.map((l) => `- ${l.section}：${l.text.trim()}`).join('\n')}` : '';
      })
      .filter(Boolean)
      .join('\n\n');
  },
  academicsMemories: (c) => {
    const memory = useMemoryStore();
    const seen = new Set<string>();
    const day = (at: number) => stamp(at, c.timeZone).split(' ')[0];
    // 旧的在前：太长时截掉的是旧的
    return join(
      useCharacterStore()
        .list.flatMap((ch) => memory.activeOf(ch.id))
        .filter((m) => m.content.trim() && !seen.has(m.content.trim()) && seen.add(m.content.trim()))
        .sort((a, b) => (a.happenedAt ?? a.createdAt) - (b.happenedAt ?? b.createdAt))
        .map((m) => `- ${day(m.happenedAt ?? m.createdAt)} [${MEMORY_TYPE_META[m.type]?.label ?? m.type}] ${m.content.trim()}${m.dueAt ? `（到期 ${day(m.dueAt)}）` : ''}`),
    );
  },
  academicsChats: (c) =>
    join(recentMessages(c.since).filter(({ m }) => m.role === 'user' && m.text?.trim() && inHistoryScope(messageModule(m), markerScope(academicsPreset(), 'academicsChats'), null)).map(({ m, name }) => `${stamp(m.createdAt, c.timeZone)} 对${name}说：${m.text.trim()}`)),
  academicsStudy: (c) =>
    join(
      partsOf(c.since, 'study').map(({ at, name, p }) => {
        const tasks = p.tasks?.length ? `；任务：${p.tasks.map((t) => `${t.text}${t.done ? '（做完了）' : '（没做完）'}`).join('、')}` : '';
        const promise = p.promise ? `；约定：${p.promise.text}（${p.promise.kept ? '做到了' : '没做到'}）` : '';
        return `${stamp(at, c.timeZone)} 学习 ${p.minutes} 分钟${p.together ? `，和${name}一起` : ''}${tasks}${promise}`;
      }),
    ),
  academicsReading: (c) => {
    const read = partsOf(c.since, 'read').map(({ at, name, p }) => `${stamp(at, c.timeZone)} 和${name}一起读《${p.title}》${p.chapter ? `，读到 ${p.chapter}` : ''}，全书 ${p.progress}%${p.quote ? `，划了一句：${p.quote}` : ''}`);
    const shelf = useBookStore()
      .books.filter((b) => b.updatedAt >= c.since)
      .map((b) => `《${b.title}》${b.author ? `（${b.author}）` : ''}${b.chapterTitle ? `，读到 ${b.chapterTitle}` : ''}${typeof b.progress === 'number' ? `，${Math.round(b.progress)}%` : ''}`);
    return join([read.length ? `一起读书的记录：\n${read.join('\n')}` : '', shelf.length ? `书架上最近翻过的：\n${shelf.join('\n')}` : '']);
  },
  academicsPlanner: (c) => {
    const planner = usePlannerStore();
    if (!planner.ready) return '';
    const p = c.persona;
    const week = planner.weekOf(p.id, planner.weekStartFor(p));
    const date = planner.today(p);
    const day = planner.dayOf(p.id, date);
    return join([week ? `这周的计划：\n${plannerWeekText(week, date)}` : '', day ? `今天的计划：\n${plannerDayText(day, planner.doneOf(p.id, date))}` : '']);
  },
  academicsParallel: (c) => {
    const parallel = useParallelStore();
    return join(
      c.ahead.flatMap((d) =>
        (parallel.dayOf(c.persona.id, d)?.items ?? []).map(
          (it) => `${dayLabel(d)} ${it.time || '不定时'} ${it.title}${it.note ? `（${it.note}）` : ''}${it.checklist.length ? `：${it.checklist.map((x) => x.text).join('、')}` : ''}${it.done ? '（做完了）' : ''}`,
        ),
      ),
    );
  },
  academicsCalendar: async (c) => {
    // 没接 Google 日历不算没读到：这一块空着
    if (!calendarState(c.persona).ok) return '';
    const busy = await calendarBusy(c.persona, c.ahead);
    return join(
      c.ahead.flatMap((d) =>
        (busy.get(d) ?? []).map((b) => `${dayLabel(d)} ${b.start === null ? '全天' : `${clockOf(b.start)}${b.end !== null ? `–${clockOf(b.end)}` : ''}`} ${b.title}`),
      ),
    );
  },
  academicsCanvas: (c) => (c.canvas ? canvasText(c.canvas, c) : ''),
};

/** 预设要 Canvas 那块时拉一次（截止、交没交给解析用，不只给模型看）；没接的不算没读到 */
async function loadCanvas(c: GatherCtx, onStep: (s: string) => void): Promise<CanvasSnapshot | null> {
  const conn = await canvasConnection();
  if (!conn.ok) {
    if (conn.configured) throw new Error(conn.reason);
    return null;
  }
  onStep('读 Canvas');
  return fetchCanvas(conn, canvasWindow(c), c.data.canvasSkip ?? []);
}

/**
 * 收集预设这次要的几块；没读到的写进 notes。
 * reuse.canvas：刚才收集时已经从 Canvas 拉过（接着写作品集和传记时），不再拉一遍
 */
async function gather(preset: Preset, task: AcademicsTask, input: string, onStep: (s: string) => void, reuse: { canvas?: CanvasSnapshot | null; redo?: AcademicsRedo } = {}) {
  const store = useAcademicsStore();
  const data = store.state.data as Academics;
  const settings = store.aiSettings;
  const now = Date.now();
  const today = store.today;
  const ctx: GatherCtx = {
    data,
    persona: usePersonaStore().defaultPersona,
    today,
    timeZone: useEnvironmentStore().settings.timezone,
    since: now - settings.pastDays * 86_400_000,
    ahead: Array.from({ length: settings.aheadDays }, (_, i) => shiftDate(today, i)),
    input,
    canvas: reuse.canvas ?? null,
    redo: reuse.redo ?? {},
    task,
  };
  const wanted = academicsWanted(preset, task);
  const fills: Partial<Record<AcademicsFill, string>> = {};
  const sources: AcademicsScan['sources'] = [];
  const notes: string[] = [];
  if (wanted.has('academicsCanvas') && reuse.canvas === undefined) {
    try {
      ctx.canvas = await loadCanvas(ctx, onStep);
    } catch (e) {
      notes.push(`${markerName('academicsCanvas') ?? 'Canvas'}没读到：${e instanceof Error ? e.message : String(e)}`);
    }
  }
  for (const id of Object.keys(GATHER) as AcademicsFill[]) {
    if (!wanted.has(id)) continue;
    const name = markerName(id) ?? id;
    onStep(`读${name}`);
    try {
      const v = (await GATHER[id](ctx)).trim();
      if (v) fills[id] = v;
      sources.push({ name, chars: v.length });
    } catch (e) {
      notes.push(`${name}没读到：${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { fills, sources, notes, canvas: ctx.canvas };
}

export type AcademicsRunResult = { ok: true; found: number; applied: boolean } | { ok: false; reason: string; fix?: string };

/**
 * 从程序里收集（academics-scan）或照你给的填（academics-fill）：看出来的先放着给你看；
 * 设置里开了"直接用上"就直接用上（能撤销）。via：自己到点看的（auto）还是你点的（manual）
 */
export async function runAcademics(task: 'academics-scan' | 'academics-fill', opts: { input?: string; via: 'auto' | 'manual' }): Promise<AcademicsRunResult> {
  const store = useAcademicsStore();
  if (!store.state.data) return { ok: false, reason: '学业还没读出来' };
  if (store.run.task) return { ok: false, reason: '上一次还没看完' };
  const input = opts.input?.trim() ?? '';
  if (task === 'academics-fill' && !input) return { ok: false, reason: '先说一句，或者把大纲、作业要求粘进来' };
  const status = academicsStatus();
  if (!status.ok) return status;
  const preset = academicsPreset() as Preset;
  const ai = useAiStore();
  store.startRun(task);
  const at = Date.now();
  let scan: AcademicsScan = { at, task, via: opts.via, sources: [], found: 0 };
  try {
    const { fills, sources, notes, canvas } = await gather(preset, task, input, store.setStep);
    scan = { ...scan, sources, ...(notes.length ? { notes } : {}) };
    store.setStep('想想怎么填');
    const messages = buildAcademicsMessages({ task, userName: usePersonaStore().defaultPersona.name, fills }, preset);
    const data = store.state.data as Academics;
    // 从程序里收集时程序跟着 Canvas 补：截止改了、交了的，AI 漏掉的还没交的作业
    const facts = canvas ? { snapshot: canvas, complete: task === 'academics-scan' } : null;
    const { value, result } = await ai.system.json('academics', { messages, ...samplerRequest(preset.sampler) }, (v) => parseAcademicsProposal(v, data, store.today, facts));
    scan = { ...scan, model: result.model, found: value.changes.length };
    const apply = store.aiSettings.autoApply && value.changes.length > 0;
    if (apply) store.applyChanges(value.changes);
    // 放着给你看的：有新的就换成新的；用上了、或者没看出来什么时，从程序里收集那次把旧的清掉（旧的没用上的这次会再看出来），照你给的填不动旧的
    const pending = !apply && value.changes.length ? { at, task, note: value.note, model: result.model, changes: value.changes } : task === 'academics-scan' ? null : undefined;
    store.finishRun(scan, pending);
    // 接着写作品集和传记：用同一批材料（Canvas 不再拉一遍），照你给的那句也交给它
    void runWriting({ via: opts.via, input: task === 'academics-fill' ? input : '', canvas });
    return { ok: true, found: value.changes.length, applied: apply };
  } catch (e) {
    const reason = errorText(e);
    store.finishRun({ ...scan, error: reason }, undefined);
    return { ok: false, reason };
  }
}

export type AcademicsWriteResult = { ok: true; written: number } | { ok: false; reason: string; fix?: string };

/**
 * 写作品集和传记（academics-write）：AI 找出你证出来的东西誊成全文、按月写传记的一节，写好的直接放进去（能撤销）。
 * input：你刚随口说的（照你给的填之后接着写时）；redo：要重写的那一篇（作品集里的 id）、那一节（YYYY-MM）；
 * canvas：刚才收集时拉回来的 Canvas（接着写时不再拉一遍）
 */
export async function runWriting(opts: { via: 'auto' | 'manual'; input?: string; redo?: AcademicsRedo; canvas?: CanvasSnapshot | null }): Promise<AcademicsWriteResult> {
  const store = useAcademicsStore();
  if (!store.state.data) return { ok: false, reason: '学业还没读出来' };
  if (store.run.task) return { ok: false, reason: '上一次还没看完' };
  const status = academicsWriteStatus();
  if (!status.ok) return status;
  const preset = academicsPreset() as Preset;
  const task = 'academics-write';
  const redo = opts.redo ?? {};
  store.startRun(task);
  const at = Date.now();
  let scan: AcademicsScan = { at, task, via: opts.via, sources: [], found: 0 };
  try {
    const { fills, sources, notes } = await gather(preset, task, opts.input?.trim() ?? '', store.setStep, { canvas: opts.canvas, redo });
    scan = { ...scan, sources, ...(notes.length ? { notes } : {}) };
    store.setStep('动笔写');
    const messages = buildAcademicsMessages({ task, userName: usePersonaStore().defaultPersona.name, fills }, preset);
    const data = store.state.data as Academics;
    const { value, result } = await useAiStore().system.json('academics', { messages, ...samplerRequest(preset.sampler) }, (v) => parseAcademicsWriting(v, data, store.today, redo));
    const written = store.applyWriting(value.changes);
    store.finishRun({ ...scan, model: result.model, found: written }, undefined);
    return { ok: true, written };
  } catch (e) {
    const reason = errorText(e);
    store.finishRun({ ...scan, error: reason }, undefined);
    return { ok: false, reason };
  }
}

/**
 * 打开学业页时：开了自动收集、接通了，离上次收集过了设置的小时数就让 AI 自己看一遍（看完接着写作品集和传记）；
 * 收集还没到点，离上次写作品集和传记过了设置的小时数（或者还没写过）就只写一遍
 */
export function maybeAutoScan(): void {
  const store = useAcademicsStore();
  const hours = store.aiSettings.autoHours;
  const data = store.state.data;
  if (!data || hours <= 0 || store.run.task || !academicsStatus().ok) return;
  const due = (last: number | undefined) => Date.now() - (last ?? 0) >= hours * 3_600_000;
  if (due(data.collectedAt)) void runAcademics('academics-scan', { via: 'auto' });
  else if (due(data.write?.at) && academicsWriteStatus().ok) void runWriting({ via: 'auto' });
}

/** 表单里正在填的那一项，写成给模型看的几行（空着的写明空着） */
export function itemFormText(courseName: string, f: { title: string; due: string; scope: string; first: string; ref: string; days: number; pct: number }, isNew: boolean): string {
  const v = (s: string) => s.trim() || '（空着）';
  return join([
    `课：${courseName}`,
    isNew ? '这是新加的一项' : '这是改已有的一项',
    `名字：${v(f.title)}`,
    `截止日期：${v(f.due)}`,
    `包括什么：${v(f.scope)}`,
    `开头那一题：${v(f.first)}`,
    `讲义 / 教材位置：${v(f.ref)}`,
    `大概要几天：${f.days}`,
    `做了：${f.pct}%`,
  ]);
}

/** 补全一项（academics-item）：返回模型写的字段，表单自己决定填哪些 */
export async function draftAcademicItem(formText: string): Promise<{ ok: true; fields: AcademicItemPatch } | { ok: false; reason: string; fix?: string }> {
  const store = useAcademicsStore();
  if (!store.state.data) return { ok: false, reason: '学业还没读出来' };
  const status = academicsStatus();
  if (!status.ok) return status;
  const preset = academicsPreset() as Preset;
  try {
    const { fills } = await gather(preset, 'academics-item', formText, () => undefined);
    const messages = buildAcademicsMessages({ task: 'academics-item', userName: usePersonaStore().defaultPersona.name, fills }, preset);
    const { value } = await useAiStore().system.json('academics', { messages, ...samplerRequest(preset.sampler) }, parseAcademicsItem);
    return { ok: true, fields: value };
  } catch (e) {
    return { ok: false, reason: errorText(e) };
  }
}
