import {
  academicsAiSettings,
  studyWatchSettings,
  newLockCode,
  NOTE_MAX,
  lockNextFor,
  type StudyWatchSettings,
  type StudyNote,
  type StudyCard,
  academicsCanvasSettings,
  currentChapter,
  rhythmDate,
  type AcademicItem,
  type AcademicItemDraft,
  type Academics,
  type AcademicsAiSettings,
  type AcademicsCanvasSettings,
  type AcademicsChange,
  type AcademicsScan,
  type AcademicsSuggestion,
  type AcademicsTask,
  type BioSection,
} from '@app/shared';
import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import { autoSave, getOne } from '@/db/idb';
import { uid } from '@/utils/id';
import { useEnvironmentStore } from './environment';

/**
 * 学业（设计文档 §9.19）：课程、作业和考试、数学家之路、作品集、传记。
 * 存在本机（settings 表的 academics 一项），多设备同步。
 * 可以自己填，也可以让 AI 填（services/academics.ts）：AI 看出来的放在 pending 里给你挑，用上后能撤销；AI 的设置、最近一次看了什么也存在这一项里。
 * 作品集和传记由 AI 写：写好的直接放进去（lastWritten 能撤销）；你删掉的作品记下来（proofSkip），AI 不再加回来。
 * 接 Canvas 的地址也在这一项里（令牌只在这台设备，stores/services.ts）；删掉连着 Canvas 的课和项时记下来，程序不再从 Canvas 补回来。
 */

/** 早先版本放进去的演示内容（按 id 和名字一起认，你自己加的不会碰到） */
const DEMO_COURSES: Record<string, string> = { analysis: 'Real Analysis', algebra: 'Abstract Algebra', topology: 'Topology' };
const DEMO_PROOFS: Record<string, string> = {
  p1: '用 Baire 纲定理证明一致有界原理',
  p2: '紧度量空间上的连续函数一致连续',
  p3: 'Sylow 第一定理',
  p4: 'Heine–Borel：欧氏空间里的闭有界集是紧的',
};
const DEMO_ROAD = ['第一年全 A', '资格考', '找到导师', '第一篇论文', '举世闻名'];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ItemFields = Omit<AcademicItem, 'id' | 'done'>;

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

function clamp01(n: number) {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

/** 演示内容清掉，你填的原样留着 */
function withoutDemo(a: Academics): Academics {
  const demoRoad = a.road.length === DEMO_ROAD.length && a.road.every((s, i) => s.title === DEMO_ROAD[i]);
  return {
    ...a,
    road: demoRoad ? [] : a.road,
    courses: a.courses.filter((c) => DEMO_COURSES[c.id] !== c.name),
    proofs: a.proofs.filter((p) => DEMO_PROOFS[p.id] !== p.title),
  };
}

export const useAcademicsStore = defineStore('academics', () => {
  const state = reactive<{ data: Academics | null }>({ data: null });
  const today = computed(() => rhythmDate(new Date(), useEnvironmentStore().settings.timezone));
  /** AI 帮你填的设置（没设过的按默认） */
  const aiSettings = computed(() => academicsAiSettings(state.data?.ai));
  /** 她怎么看出你开始摆烂 */
  const watchSettings = computed(() => studyWatchSettings(state.data?.watch));
  /** 接 Canvas 的设置 */
  const canvasSettings = computed(() => academicsCanvasSettings(state.data?.canvas));
  /** 正在让 AI 看（只在内存里）：哪件事、到哪一步 */
  const run = reactive<{ task: AcademicsTask | null; step: string }>({ task: null, step: '' });
  /** 刚才用上的 AI 改动（只在内存里）：用上之前的样子（改到的那几样），能撤销 */
  const lastApplied = ref<{ before: Partial<Pick<Academics, 'goal' | 'road' | 'courses' | 'proofs'>>; count: number; at: number } | null>(null);
  /** AI 刚写进作品集和传记的（只在内存里）：写之前的作品集和传记，能撤销 */
  const lastWritten = ref<{ before: { proofs: Academics['proofs']; bio: BioSection[] | null }; count: number; at: number } | null>(null);

  const saver = autoSave('settings', () => (state.data ? [{ key: 'academics', value: state.data }] : []), () => state.data, {
    apply: ([c]) => {
      if (c && !c.deleted && valid(c.value)) state.data = withoutDemo(c.value);
    },
  });

  function valid(v: unknown): v is Academics {
    const a = v as Academics | null;
    return !!a && typeof a.goal === 'string' && Array.isArray(a.road) && Array.isArray(a.courses) && Array.isArray(a.proofs);
  }

  async function hydrate() {
    const saved = await getOne<Academics>('settings', 'academics');
    state.data = valid(saved) ? withoutDemo(saved) : { goal: '', road: [], courses: [], proofs: [] };
    saver.start();
  }

  function course(courseId: string) {
    return state.data?.courses.find((c) => c.id === courseId);
  }

  function item(courseId: string, itemId: string) {
    return course(courseId)?.items.find((i) => i.id === itemId);
  }

  // —— 大目标和数学家之路 ——

  function setGoal(text: string) {
    if (state.data) state.data.goal = text.trim().slice(0, 120);
  }

  /** 整条路换成这几站；now 是你现在在的那一站（之前的算走过了） */
  function setRoad(titles: string[], now: number) {
    if (!state.data) return;
    const list = titles.map((t, i) => ({ title: t.trim().slice(0, 30), i })).filter((s) => s.title);
    // 空着的那几站去掉以后，"现在这一站"落在原来那站或它后面第一站上
    const at = list.findIndex((s) => s.i >= now);
    state.data.road = list.map((s, k) => ({ title: s.title, state: k < at ? 'done' : k === at ? 'now' : 'later' }));
  }

  // —— 课程 ——

  function addCourse(name: string, incomplete: boolean, canvas?: string): string | null {
    const n = name.trim().slice(0, 60);
    if (!n || !state.data) return null;
    const id = uid('c');
    state.data.courses.push({ id, name: n, ...(incomplete ? { incomplete: true } : {}), ...(canvas ? { canvas } : {}), items: [] });
    return id;
  }

  function updateCourse(courseId: string, name: string, incomplete: boolean) {
    const c = course(courseId);
    const n = name.trim().slice(0, 60);
    if (!c || !n) return;
    c.name = n;
    if (incomplete) c.incomplete = true;
    else delete c.incomplete;
  }

  /** 删掉的连着 Canvas 的课和项记下来：程序不再从 Canvas 补回来 */
  function skipCanvas(refs: (string | undefined)[]) {
    if (!state.data) return;
    const add = refs.filter((r): r is string => !!r && !state.data?.canvasSkip?.includes(r));
    if (add.length) state.data.canvasSkip = [...(state.data.canvasSkip ?? []), ...add];
  }

  function removeCourse(courseId: string) {
    const c = course(courseId);
    if (!state.data || !c) return;
    skipCanvas([c.canvas, ...c.items.map((i) => i.canvas)]);
    state.data.courses = state.data.courses.filter((x) => x.id !== courseId);
  }

  // —— 作业、考试、project ——

  function clean(f: ItemFields): ItemFields | null {
    const title = f.title.trim().slice(0, 60);
    if (!title || !DATE_RE.test(f.due)) return null;
    const out: ItemFields = { title, due: f.due, days: Math.max(0, Math.min(60, Math.round(Number(f.days) || 0))), progress: clamp01(Number(f.progress)) };
    for (const k of ['scope', 'first', 'ref'] as const) {
      const v = f[k]?.trim();
      if (v) out[k] = v.slice(0, 400);
    }
    if (f.canvas) out.canvas = f.canvas;
    if (f.url) out.url = f.url;
    return out;
  }

  function addItem(courseId: string, fields: ItemFields): boolean {
    const c = course(courseId);
    const f = clean(fields);
    if (!c || !f) return false;
    c.items.push({ id: uid('i'), ...f, ...(f.progress >= 1 ? { done: true } : {}) });
    return true;
  }

  /** moved：进度条被拉过没有（拉回原处也算）；不给时按进度变没变来判断 */
  function updateItem(courseId: string, itemId: string, fields: ItemFields, moved?: boolean): boolean {
    const c = course(courseId);
    const f = clean(fields);
    const i = c?.items.findIndex((x) => x.id === itemId) ?? -1;
    if (!c || !f || i < 0) return false;
    const old = c.items[i] as AcademicItem;
    // 进度动了：到 100% 算做完；没动：照旧（勾掉又取消的那项，改个名字不会自己变回做完）
    // 进度条拉过也算动了：取消勾掉后进度还停在 100%，再拉到 100% 存下就算做完
    const done = (moved ?? f.progress !== old.progress) ? f.progress >= 1 : !!old.done;
    // 表单里不改 Canvas 的连接：没给的照旧连着
    const link = { ...(old.canvas ? { canvas: old.canvas } : {}), ...(old.url ? { url: old.url } : {}) };
    // 记过的一笔一笔不在表单里，照旧留着
    c.items[i] = { id: old.id, ...link, ...f, ...(done ? { done } : {}), ...(old.notes?.length ? { notes: old.notes } : {}) };
    if (done && !old.done) madeIt(`做完了 ${c.name} · ${f.title}`);
    // 学业上动过的（第 5 条"起床几个小时还一样都没动"看它）：做完、进度往前推
    if (done && !old.done) logDay(`做完了 ${c.name} · ${f.title}`);
    else if (f.progress > old.progress) logDay(`${c.name} · ${f.title} 进度 ${Math.round(old.progress * 100)}% → ${Math.round(f.progress * 100)}%`);
    return true;
  }

  function removeItem(courseId: string, itemId: string) {
    const c = course(courseId);
    if (!c) return;
    skipCanvas([c.items.find((i) => i.id === itemId)?.canvas]);
    c.items = c.items.filter((i) => i.id !== itemId);
  }

  /** 勾掉 / 取消勾掉一项 */
  function toggleDone(courseId: string, itemId: string) {
    const it = item(courseId, itemId);
    if (!it) return;
    it.done = !it.done;
    if (it.done) it.progress = 1;
    if (it.done) madeIt(`做完了 ${course(courseId)?.name ?? ''} · ${it.title}`);
    if (it.done) logDay(`做完了 ${course(courseId)?.name ?? ''} · ${it.title}`);
  }

  /** 你做出来了：她马上来看（第 4 条，services/studyProof.ts）；用到时才载入，免得和主动消息的 store 互相引用 */
  function madeIt(text: string) {
    void import('@/services/studyProof').then((m) => m.proofEvent(text));
  }

  // —— 作品集 ——

  /** 收进作品集（哪天、出处不给时是今天、不写出处）；作品集里已经有这个题目的不再加，返回加了没有 */
  function addProof(title: string, extra: { date?: string; from?: string; body?: string } = {}): boolean {
    const t = title.trim().slice(0, 80);
    if (!t || !state.data || state.data.proofs.some((p) => p.title.trim().toLowerCase() === t.toLowerCase())) return false;
    const from = extra.from?.trim().slice(0, 120);
    const body = extra.body?.trim().slice(0, 20000);
    state.data.proofs.unshift({ id: uid('p'), date: extra.date && DATE_RE.test(extra.date) ? extra.date : today.value, title: t, ...(from ? { from } : {}), ...(body ? { body } : {}) });
    madeIt(`把一篇收进了作品集：${t}${from ? `（${from}）` : ''}${body ? `\n${[...body].slice(0, 600).join('')}` : ''}`);
    return true;
  }

  /** 改作品集里的一篇：题目、哪天、出处、誊干净的全文（出处和全文空着就清掉） */
  function updateProof(id: string, f: { title: string; date: string; from: string; body: string }) {
    const p = state.data?.proofs.find((x) => x.id === id);
    const title = f.title.trim().slice(0, 80);
    if (!p || !title) return false;
    p.title = title;
    if (DATE_RE.test(f.date)) p.date = f.date;
    const from = f.from.trim().slice(0, 120);
    if (from) p.from = from;
    else delete p.from;
    const body = f.body.trim().slice(0, 20000);
    if (body) p.body = body;
    else delete p.body;
    return true;
  }

  /** 删掉作品集里的一篇：记下题目，AI 不再从材料里把它加回来 */
  function removeProof(id: string) {
    const p = state.data?.proofs.find((x) => x.id === id);
    if (!state.data || !p) return;
    const key = p.title.trim().toLowerCase();
    if (!state.data.proofSkip?.includes(key)) state.data.proofSkip = [...(state.data.proofSkip ?? []), key];
    state.data.proofs = state.data.proofs.filter((x) => x.id !== id);
  }

  // —— 传记 ——

  /** 写进传记的一节（一个月一节，有就换掉）：这个月的记在现在这一站，早先的月份照原来那一章 */
  function setBioSection(month: string, text: string) {
    const d = state.data;
    const t = text.trim();
    if (!d || !t) return;
    const old = d.bio?.find((x) => x.month === month);
    const chapter = month === today.value.slice(0, 7) ? currentChapter(d.road) : (old?.chapter ?? currentChapter(d.road));
    const section: BioSection = { month, text: t, ...(chapter ? { chapter } : {}), at: Date.now() };
    d.bio = [...(d.bio ?? []).filter((x) => x.month !== month), section].sort((a, b) => a.month.localeCompare(b.month));
  }

  // —— AI 帮你填 ——

  function setWatchSettings(patch: Partial<StudyWatchSettings>) {
    if (state.data) state.data.watch = studyWatchSettings({ ...watchSettings.value, ...patch });
  }

  // —— 记一笔（第 6 条，studyNotes.ts）——
  /** id：快捷指令说的那一笔用云端给的（几台设备各拉一次也只记一次） */
  function addNote(courseId: string, itemId: string, text: string, from: StudyNote['from'], at = Date.now(), id?: string): StudyNote | null {
    const it = item(courseId, itemId);
    const t = text.trim().slice(0, NOTE_MAX);
    if (!it || !t) return null;
    // 同一条（快捷指令那条按 id）记过了：不再记，把记过的那条给回去
    const had = id ? state.data?.courses.flatMap((c) => c.items.flatMap((i) => i.notes ?? [])).find((n) => n.id === id) : undefined;
    if (had) return had;
    // 哪天记的按记的时候算（快捷指令昨晚说的，今天早上才同步进来，也记在昨天）
    const note: StudyNote = { id: id ?? uid('n'), date: rhythmDate(new Date(at), useEnvironmentStore().settings.timezone), at, text: t, from };
    it.notes = [...(it.notes ?? []), note];
    return note;
  }
  function removeNote(courseId: string, itemId: string, noteId: string) {
    const it = item(courseId, itemId);
    if (it?.notes) it.notes = it.notes.filter((n) => n.id !== noteId);
  }

  // —— 卡片和累了也能干（第 7 条，studyCards.ts）——
  function addCard(courseId: string, f: Pick<StudyCard, 'kind' | 'title' | 'body' | 'source'>): boolean {
    const c = course(courseId);
    const title = f.title.trim().slice(0, 120);
    const body = f.body.trim().slice(0, 8000);
    if (!c || (!title && !body)) return false;
    const source = f.source?.trim().slice(0, 120);
    c.cards = [...(c.cards ?? []), { id: uid('k'), kind: f.kind, title, body, ...(source ? { source } : {}), date: today.value, at: Date.now() }];
    return true;
  }
  function updateCard(courseId: string, cardId: string, f: Pick<StudyCard, 'kind' | 'title' | 'body' | 'source'>) {
    const k = course(courseId)?.cards?.find((x) => x.id === cardId);
    if (!k) return;
    const source = f.source?.trim().slice(0, 120);
    Object.assign(k, { kind: f.kind, title: f.title.trim().slice(0, 120), body: f.body.trim().slice(0, 8000) });
    if (source) k.source = source;
    else delete k.source;
  }
  function removeCard(courseId: string, cardId: string) {
    const c = course(courseId);
    if (c?.cards) c.cards = c.cards.filter((x) => x.id !== cardId);
  }
  /** 那天做过的一件（录了新作业、挑了最想啃的题）：传记里那天不是空白 */
  function logDay(did: string) {
    if (!state.data) return;
    state.data.days = [...(state.data.days ?? []), { date: today.value, did: did.slice(0, 120), at: Date.now() }].slice(-500);
  }
  /** 读了下一份作业，挑了最想啃的那题：摆成书桌上开头那一题 */
  function pickProblem(courseId: string, itemId: string, problem: string): boolean {
    const c = course(courseId);
    const it = item(courseId, itemId);
    const p = problem.trim().slice(0, 300);
    if (!c || !it || !p) return false;
    it.first = p;
    logDay(`读了${c.name} · ${it.title}，挑了最想啃的：${p}`);
    return true;
  }

  // —— 晚上锁手机（第 2 条，screenLock.ts）——
  /** 设几点锁：第一次设时出一个密码，你在设置里设上后点"设好了" */
  /** 几点锁：第一次设马上生效；设好以后改要在 iPhone 上输密码，所以先记着，早上换密码时一起换上 */
  function setLockTime(at: string, code?: string) {
    if (!state.data || !/^\d{1,2}:\d{2}$/.test(at)) return;
    const l = state.data.lock;
    if (!l) state.data.lock = { at, code: code ?? newLockCode() };
    else if (!l.setOn) state.data.lock = { ...l, at };
    else {
      const { nextAt: _, ...rest } = l;
      state.data.lock = at === l.at ? rest : { ...rest, nextAt: at };
    }
  }
  /** 设好了 / 换好了：今天出的新密码成了手机上设着的，改过的几点锁也换上 */
  function lockApplied() {
    const l = state.data?.lock;
    if (!l) return;
    state.data!.lock = { at: l.nextAt ?? l.at, code: l.next?.code ?? l.code, setOn: today.value };
  }
  /** 白天该换新密码了就出一个（打开学业页时） */
  function lockRotate(nowMin: number, wakeTime: string) {
    const l = state.data?.lock;
    const n = l ? lockNextFor(l, { today: today.value, nowMin, wakeTime }) : null;
    if (n) state.data!.lock = n;
  }
  function clearLock() {
    if (state.data) delete state.data.lock;
  }

  function setAiSettings(patch: Partial<AcademicsAiSettings>) {
    if (state.data) state.data.ai = academicsAiSettings({ ...aiSettings.value, ...patch });
  }

  function setCanvasSettings(patch: Partial<AcademicsCanvasSettings>) {
    if (state.data) state.data.canvas = academicsCanvasSettings({ ...canvasSettings.value, ...patch });
  }

  /** 删掉过的 Canvas 课和项不再记着：下次从程序里收集时又会补回来 */
  function clearCanvasSkip() {
    if (state.data) delete state.data.canvasSkip;
  }

  function startRun(task: AcademicsTask) {
    run.task = task;
    run.step = '';
  }

  function setStep(step: string) {
    run.step = step;
  }

  /** 看完了：记下这一次；pending 给了就换成它（null 清掉），undefined 不动 */
  function finishRun(scan: AcademicsScan, pending: AcademicsSuggestion | null | undefined) {
    run.task = null;
    run.step = '';
    if (!state.data) return;
    if (scan.task === 'academics-write') {
      state.data.write = scan;
      return;
    }
    state.data.scan = scan;
    if (scan.task === 'academics-scan') state.data.collectedAt = scan.at;
    if (pending !== undefined) state.data.pending = pending;
  }

  function addDraft(courseId: string, d: AcademicItemDraft): boolean {
    const { done: _done, ...fields } = d;
    return addItem(courseId, fields);
  }

  /** 用上一处；要改的课、项已经不在了（别处删掉了）就跳过 */
  function applyOne(c: AcademicsChange): boolean {
    switch (c.kind) {
      case 'goal':
        setGoal(c.goal);
        return true;
      case 'road':
        setRoad(c.stops, c.now);
        return true;
      case 'course-add': {
        const id = addCourse(c.name, c.incomplete, c.canvas);
        if (!id) return false;
        for (const d of c.items) addDraft(id, d);
        return true;
      }
      case 'course-edit': {
        const co = course(c.courseId);
        if (!co) return false;
        updateCourse(co.id, c.name ?? co.name, c.incomplete ?? !!co.incomplete);
        if (c.canvas) co.canvas = c.canvas;
        return true;
      }
      case 'item-add':
        return !!course(c.courseId) && addDraft(c.courseId, c.item);
      case 'item-edit': {
        const old = item(c.courseId, c.itemId);
        if (!old) return false;
        const { done, ...patch } = c.patch;
        const { id: _id, done: _old, ...fields } = { ...old, ...patch };
        if (!updateItem(c.courseId, c.itemId, fields)) return false;
        const it = item(c.courseId, c.itemId);
        if (it && done !== undefined) {
          if (done) Object.assign(it, { done: true, progress: 1 });
          else delete it.done;
        }
        return true;
      }
      case 'proof-add':
        return addProof(c.title, { date: c.date, from: c.from, body: c.body });
      case 'proof-body': {
        const p = state.data?.proofs.find((x) => x.id === c.proofId);
        if (!p) return false;
        p.body = c.body.trim().slice(0, 20000);
        return true;
      }
      case 'bio':
        setBioSection(c.month, c.text);
        return true;
    }
  }

  /** 用上几处 AI 的改动；记下用上之前的样子（改到作品集时连作品集），能撤销。返回用上了几处 */
  function applyChanges(changes: AcademicsChange[]): number {
    const d = state.data;
    if (!d || !changes.length) return 0;
    const proofs = changes.some((c) => c.kind === 'proof-add' || c.kind === 'proof-body');
    const before = clone({ goal: d.goal, road: d.road, courses: d.courses, ...(proofs ? { proofs: d.proofs } : {}) });
    const n = changes.filter(applyOne).length;
    if (n) lastApplied.value = { before, count: n, at: Date.now() };
    return n;
  }

  /** AI 写的作品集和传记直接放进去；记下写之前的作品集和传记，能撤销。返回写进去几处 */
  function applyWriting(changes: AcademicsChange[]): number {
    const d = state.data;
    if (!d || !changes.length) return 0;
    const before = clone({ proofs: d.proofs, bio: d.bio ?? null });
    const n = changes.filter(applyOne).length;
    if (n) lastWritten.value = { before, count: n, at: Date.now() };
    return n;
  }

  /** 放着的那些里用上选中的几处（没选的不要了） */
  function applyPending(keys: string[]): number {
    const p = state.data?.pending;
    if (!p) return 0;
    const n = applyChanges(p.changes.filter((c) => keys.includes(c.key)));
    if (state.data) state.data.pending = null;
    return n;
  }

  function dismissPending() {
    if (state.data) state.data.pending = null;
  }

  /** 撤销刚才用上的：回到用上之前的样子 */
  function undoApplied() {
    const l = lastApplied.value;
    if (!l || !state.data) return;
    Object.assign(state.data, clone(l.before));
    lastApplied.value = null;
  }

  /** 撤销 AI 刚写进作品集和传记的 */
  function undoWritten() {
    const l = lastWritten.value;
    if (!l || !state.data) return;
    const { proofs, bio } = clone(l.before);
    state.data.proofs = proofs;
    if (bio) state.data.bio = bio;
    else delete state.data.bio;
    lastWritten.value = null;
  }

  return {
    state,
    today,
    aiSettings,
    watchSettings,
    canvasSettings,
    run,
    lastApplied,
    lastWritten,
    hydrate,
    setGoal,
    setRoad,
    addCourse,
    updateCourse,
    removeCourse,
    addItem,
    updateItem,
    removeItem,
    toggleDone,
    addProof,
    updateProof,
    removeProof,
    setAiSettings,
    setWatchSettings,
    setLockTime,
    addNote,
    removeNote,
    addCard,
    updateCard,
    removeCard,
    logDay,
    pickProblem,
    lockApplied,
    lockRotate,
    clearLock,
    setCanvasSettings,
    clearCanvasSkip,
    startRun,
    setStep,
    finishRun,
    applyChanges,
    applyWriting,
    applyPending,
    dismissPending,
    undoApplied,
    undoWritten,
  };
});

