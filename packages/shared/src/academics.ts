/**
 * 学业（设计文档 §9.19）：课程、作业和考试、数学家之路、作品集、传记。
 * 截止日期由 App 扛着：给你看的是"领先几天 / 正在追几天"，具体日期点开才看。
 * App 给自己的目标比真截止早几天（`TARGET_LEAD_DAYS`）。
 * 作品集和传记由 AI 写（academics-write）：从材料里找出你证出来的东西誊成全文，按月写传记的一节。
 */

import type { StudyWatchSettings } from './studyWatch.ts';
import type { ScreenLock } from './screenLock.ts';
import type { StudyNote } from './studyNotes.ts';
import type { DayDone, StudyCard } from './studyCards.ts';

/** App 给自己定的目标比真截止早几天 */
export const TARGET_LEAD_DAYS = 3;

export interface AcademicItem {
  id: string;
  /** "Problem Set 6"、"期末考试"、"期末 project" */
  title: string;
  /** 这一项的全部内容，原样写："第 2–5 题"、"第 1–6 章" */
  scope?: string;
  /** 开头那一题或那一节，摆在书桌上 */
  first?: string;
  /** 讲义 / 教材里对应的位置 */
  ref?: string;
  /** 真截止（YYYY-MM-DD） */
  due: string;
  /** 按计划要几天的功夫 */
  days: number;
  /** 做了多少（0–1） */
  progress: number;
  done?: boolean;
  /** 连着的 Canvas 作业或日历上的事（"assignment:456"、"event:789"）：截止和交没交以 Canvas 为准 */
  canvas?: string;
  /** 在 Canvas 上打开这一项 */
  url?: string;
  /** 记一笔记下的（studyNotes.ts）：记过就算动过了 */
  notes?: StudyNote[];
}

/** 新加的一项没写要几天时按几天算 */
export const DEFAULT_ITEM_DAYS = 1;

export interface Course {
  id: string;
  name: string;
  /** 这门课是 incomplete，补完的期限写在它的项目上 */
  incomplete?: boolean;
  /** 卡片（定义、定理、引理、例子，studyCards.ts） */
  cards?: StudyCard[];
  /** 连着的 Canvas 课（"course:123"） */
  canvas?: string;
  items: AcademicItem[];
}

export interface RoadStep {
  title: string;
  state: 'done' | 'now' | 'later';
}

/** 作品集里的一篇：你证出来的东西（AI 从材料里找出来、誊成全文） */
export interface ProofEntry {
  id: string;
  date: string;
  title: string;
  /** 出处："Abstract Algebra · Problem Set 7 第 1 题" */
  from?: string;
  /** 誊干净的证明全文（$…$ 行内公式，$$…$$ 单独一行） */
  body?: string;
}

/** 传记里的一节：一个月，AI 用将来那本传记的口吻写 */
export interface BioSection {
  /** YYYY-MM */
  month: string;
  text: string;
  /** 写这一节时数学家之路上的那一站（这一章） */
  chapter?: string;
  /** 什么时候写的 */
  at: number;
}

export interface Academics {
  /** 你写的大目标 */
  goal: string;
  road: RoadStep[];
  courses: Course[];
  proofs: ProofEntry[];
  /** 传记：AI 写好的一节一节（一个月一节） */
  bio?: BioSection[];
  /** AI 帮你填的设置（没设过时按 DEFAULT_ACADEMICS_AI） */
  ai?: AcademicsAiSettings;
  /** 最近一次让 AI 看（从程序里收集、照你给的填） */
  scan?: AcademicsScan;
  /** 最近一次让 AI 写作品集和传记（自动写按它算隔了多久，没写成也算） */
  write?: AcademicsScan;
  /** 最近一次从程序里收集的时刻（自动收集按它算隔了多久，没看成也算，免得每次打开都重试） */
  collectedAt?: number;
  /** AI 看出来、还没用上的 */
  pending?: AcademicsSuggestion | null;
  /** 接 Canvas 的设置（访问令牌只存在这台设备，不在这里） */
  canvas?: AcademicsCanvasSettings;
  /** 你删掉过的连着 Canvas 的课和项（"course:…"、"assignment:…"）：程序不再从 Canvas 补回来 */
  canvasSkip?: string[];
  /** 你从作品集里删掉过的（题目，小写）：AI 写作品集时不再加回来 */
  proofSkip?: string[];
  /** 她怎么看出你开始摆烂（没设过时按 DEFAULT_STUDY_WATCH，见 studyWatch.ts） */
  watch?: Partial<StudyWatchSettings>;
  /** 晚上锁手机（屏幕使用时间的停用时间和密码，见 screenLock.ts）；没设是 undefined */
  lock?: ScreenLock;
  /** 累了也能干那几样里做过的（录了新作业、挑了最想啃的题；卡片、记一笔按它们自己的日期算，见 studyCards.ts 的 dayLog） */
  days?: DayDone[];
}

// —— AI 帮你填（「学业」的 API + "学业"预设）——

/**
 * 学业预设里的任务（块的触发条件写这几个名字）：
 * - academics-scan 从程序里收集：程序把人设、画像卡、记忆、最近的聊天、陪伴学习和一起看书的记录、日程计划、平行时空、Google 日历交给模型，
 *   模型找出和学业有关的，和现在填着的比，写出要加的和要改的；
 * - academics-fill 照你给的填：你随口说一句，或者粘一段课程大纲、作业要求，模型拆成课和一项一项的作业、考试；
 * - academics-item 补全一项：加 / 改一项时，模型按你写了的和收集到的补上空着的；
 * - academics-write 写作品集和传记：程序把同样的材料、作品集、传记已经写好的几节交给模型，
 *   模型找出你证出来的东西、把还没写全文的誊成全文，按月写传记的一节（写好的直接放进去，能撤销）。
 */
export const ACADEMICS_TASKS = {
  'academics-scan': '从程序里收集',
  'academics-fill': '照你给的填',
  'academics-item': '补全一项',
  'academics-write': '写作品集和传记',
} as const;
export type AcademicsTask = keyof typeof ACADEMICS_TASKS;

/** AI 帮你填的设置（学业页 → AI 设置里改） */
export interface AcademicsAiSettings {
  /** 打开学业页时，离上次从程序里收集超过几小时就让 AI 自己再看一遍；0 = 不自动 */
  autoHours: number;
  /** AI 看出来的直接用上，不先给你看（用上后能撤销） */
  autoApply: boolean;
  /** 聊天、陪伴学习、一起看书的记录往前看几天 */
  pastDays: number;
  /** 平行时空里你记的事、Google 日历往后看几天 */
  aheadDays: number;
}

export const DEFAULT_ACADEMICS_AI: AcademicsAiSettings = { autoHours: 12, autoApply: false, pastDays: 14, aheadDays: 60 };

/** 设置能填的范围（设置页的输入框和读存档时都按它收） */
export const ACADEMICS_AI_LIMITS: Record<Exclude<keyof AcademicsAiSettings, 'autoApply'>, { min: number; max: number }> = {
  autoHours: { min: 0, max: 168 },
  pastDays: { min: 1, max: 90 },
  aheadDays: { min: 1, max: 180 },
};

function within(v: unknown, lim: { min: number; max: number }, fallback: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(lim.max, Math.max(lim.min, Math.round(n))) : fallback;
}

/** 存档里的设置（可能缺字段、越界）收成能用的 */
export function academicsAiSettings(v: Partial<AcademicsAiSettings> | null | undefined): AcademicsAiSettings {
  const d = DEFAULT_ACADEMICS_AI;
  return {
    autoHours: within(v?.autoHours, ACADEMICS_AI_LIMITS.autoHours, d.autoHours),
    autoApply: typeof v?.autoApply === 'boolean' ? v.autoApply : d.autoApply,
    pastDays: within(v?.pastDays, ACADEMICS_AI_LIMITS.pastDays, d.pastDays),
    aheadDays: within(v?.aheadDays, ACADEMICS_AI_LIMITS.aheadDays, d.aheadDays),
  };
}

// —— 接 Canvas ——

/** 接 Canvas 的设置（学业页 → AI 设置里改） */
export interface AcademicsCanvasSettings {
  /** 学校 Canvas 的地址，例如 https://canvas.xxx.edu */
  base: string;
  /** 一项作业、日历上一件事的说明最多发给模型几个字（0 = 不发说明） */
  detailChars: number;
  /** 一门课的课程大纲最多发给模型几个字（0 = 不发大纲） */
  syllabusChars: number;
}

export const DEFAULT_ACADEMICS_CANVAS: AcademicsCanvasSettings = { base: '', detailChars: 600, syllabusChars: 3000 };

export const ACADEMICS_CANVAS_LIMITS: Record<Exclude<keyof AcademicsCanvasSettings, 'base'>, { min: number; max: number }> = {
  detailChars: { min: 0, max: 5000 },
  syllabusChars: { min: 0, max: 20000 },
};

/** 存档里的 Canvas 设置收成能用的 */
export function academicsCanvasSettings(v: Partial<AcademicsCanvasSettings> | null | undefined): AcademicsCanvasSettings {
  const d = DEFAULT_ACADEMICS_CANVAS;
  return {
    base: typeof v?.base === 'string' ? v.base.trim() : d.base,
    detailChars: within(v?.detailChars, ACADEMICS_CANVAS_LIMITS.detailChars, d.detailChars),
    syllabusChars: within(v?.syllabusChars, ACADEMICS_CANVAS_LIMITS.syllabusChars, d.syllabusChars),
  };
}

/** 从 Canvas 拉回来的一门课 */
export interface CanvasCourse {
  /** "course:123" */
  ref: string;
  name: string;
  /** 课号，例如 "MATH 401" */
  code?: string;
  term?: string;
  /** 课程大纲（去掉了网页格式，已按设置截短） */
  syllabus?: string;
  url: string;
}

/** 从 Canvas 拉回来的一项：作业（测验、讨论在 Canvas 里也挂成作业）或日历上的事（考试这类） */
export interface CanvasWork {
  /** "assignment:456"、"event:789" */
  ref: string;
  kind: 'assignment' | 'event';
  courseRef: string;
  title: string;
  /** 截止（作业）或那一天（日历上的事），按你的时区；没写截止的没有 */
  due?: string;
  /** 交了、批了、免了 */
  done: boolean;
  points?: number;
  /** 说明（去掉了网页格式，已按设置截短） */
  detail?: string;
  url: string;
}

/** 这次从 Canvas 拉回来的（你删掉过的课和项不在里面） */
export interface CanvasSnapshot {
  courses: CanvasCourse[];
  works: CanvasWork[];
}

/** 最近一次让 AI 看：什么时候、做的哪件事、发了哪些材料、看出来几处 */
export interface AcademicsScan {
  at: number;
  task: AcademicsTask;
  /** 自己到点看的，还是你点的 */
  via: 'auto' | 'manual';
  model?: string;
  /** 发出去的程序填充块：名字和字数 */
  sources: { name: string; chars: number }[];
  /** 收集时没读到的（例如 Google 日历连不上） */
  notes?: string[];
  error?: string;
  found: number;
}

/** 一项作业 / 考试的内容（新加的整份、改的只写变了的字段） */
export type AcademicItemDraft = Omit<AcademicItem, 'id'>;
export type AcademicItemPatch = Partial<AcademicItemDraft>;

/** AI 看出来的一处：加什么、改什么，和从哪看到的 */
export type AcademicsChange = { key: string; why?: string } & (
  | { kind: 'goal'; goal: string }
  | { kind: 'road'; stops: string[]; now: number }
  | { kind: 'course-add'; name: string; incomplete: boolean; canvas?: string; items: AcademicItemDraft[] }
  | { kind: 'course-edit'; courseId: string; name?: string; incomplete?: boolean; canvas?: string }
  | { kind: 'item-add'; courseId: string; item: AcademicItemDraft }
  | { kind: 'item-edit'; courseId: string; itemId: string; patch: AcademicItemPatch }
  | { kind: 'proof-add'; title: string; date: string; from?: string; body?: string }
  | { kind: 'proof-body'; proofId: string; body: string }
  | { kind: 'bio'; month: string; text: string }
);

/** 一处改动去掉 key（按 kind 分开，各自的字段都还在） */
type ChangeInput = { [K in AcademicsChange['kind']]: Omit<Extract<AcademicsChange, { kind: K }>, 'key'> }[AcademicsChange['kind']];

export interface AcademicsSuggestion {
  at: number;
  task: AcademicsTask;
  /** 模型的一两句：看到了什么、改了哪些 */
  note: string;
  model: string;
  changes: AcademicsChange[];
}

/** 课的编号 C1、C2，课下面的项 C1.1、C1.2（按存的顺序）：给模型看、模型改已有的时写它 */
export const courseCode = (ci: number) => `C${ci + 1}`;
export const itemCode = (ci: number, ii: number) => `C${ci + 1}.${ii + 1}`;

function pct(p: number): string {
  return `${Math.round(Math.min(1, Math.max(0, p)) * 100)}%`;
}

/**
 * 现在填着的学业写成给模型看的几行（课和项带编号；作品集旧的在前，太长时截掉的是旧的）。
 * withProofs 为 false 时不列作品集（写作品集和传记时作品集另有一块，带编号）
 */
export function academicsOutline(a: Academics, withProofs = true): string {
  const now = a.road.findIndex((s) => s.state === 'now');
  const lines = [
    `大目标：${a.goal || '（还没写）'}`,
    `数学家之路：${a.road.length ? a.road.map((s, i) => `${s.title}${i === now ? '（现在在这一站）' : i < now ? '（走过了）' : ''}`).join(' → ') : '（还没写）'}`,
    a.courses.length ? '课程：' : '课程：（还没填）',
  ];
  a.courses.forEach((c, ci) => {
    lines.push(`${courseCode(ci)} ${c.name}${c.incomplete ? '（Incomplete，要补完）' : ''}${c.canvas ? `（连着 Canvas ${c.canvas}）` : ''}${c.items.length ? '' : '（下面还没有项）'}`);
    c.items.forEach((it, ii) => {
      const parts = [
        `截止 ${it.due}`,
        `要 ${it.days} 天`,
        it.done ? '做完了' : `做了 ${pct(it.progress)}`,
        it.scope ? `包括：${it.scope}` : '',
        it.first ? `开头：${it.first}` : '',
        it.ref ? `位置：${it.ref}` : '',
        it.canvas ? `连着 Canvas ${it.canvas}` : '',
        it.notes?.length ? `记过：${it.notes.slice(-5).map((n) => `${n.date} ${n.text}`).join(' / ')}` : '',
      ].filter(Boolean);
      lines.push(`  ${itemCode(ci, ii)} ${it.title}｜${parts.join('｜')}`);
    });
  });
  if (withProofs && a.proofs.length) {
    lines.push('作品集（已经收进去的）：');
    for (const p of proofsInOrder(a.proofs)) lines.push(`- ${p.date} ${p.title}${p.from ? `（${p.from}）` : ''}`);
  }
  return lines.join('\n');
}

// —— 作品集和传记（academics-write）——

/** 作品集按先后排（旧的在前）：编号 P1、P2 和页面上的 No. 1、No. 2 都按这个 */
export function proofsInOrder(proofs: ProofEntry[]): ProofEntry[] {
  return [...proofs].sort((x, y) => x.date.localeCompare(y.date));
}

export const proofCode = (i: number) => `P${i + 1}`;

/** 让 AI 重写的那一篇、那一节：给模型看时当作还没写，写回来的盖过原来的 */
export interface AcademicsRedo {
  proof?: string;
  month?: string;
}

/** 作品集写成给模型看的几行：编号、哪天、题目、出处、全文写了没有 */
export function worksOutline(a: Academics, redo: AcademicsRedo = {}): string {
  const list = proofsInOrder(a.proofs);
  if (!list.length) return '作品集：（还没有）';
  return [
    '作品集（旧的在前）：',
    ...list.map((p, i) => `${proofCode(i)} ${p.date} ${p.title}${p.from ? `（${p.from}）` : ''}｜${p.body && p.id !== redo.proof ? '全文写好了' : '全文还没写'}`),
  ].join('\n');
}

const CN_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五'];

/** 数学家之路上的一站当作传记的一章："第二章 · 资格考"（路上没有这一站时只写站名） */
export function chapterLabel(road: RoadStep[], title: string): string {
  const i = road.findIndex((s) => s.title === title);
  return i < 0 ? title : `第${CN_NUM[i] ?? String(i + 1)}章 · ${title}`;
}

/** 数学家之路上现在这一站（传记的这一章）；还没写路时没有 */
export function currentChapter(road: RoadStep[]): string | undefined {
  return road.find((s) => s.state === 'now')?.title;
}

/** 传记写成给模型看的：书名、这一章、这个月、已经写好的几节（旧的在前，太长时截掉的是旧的）、还没写的月份（有作品的、要重写的） */
export function bioOutline(a: Academics, name: string, today: string, redo: AcademicsRedo = {}): string {
  const now = currentChapter(a.road);
  const sections = [...(a.bio ?? [])].filter((s) => s.month !== redo.month).sort((x, y) => x.month.localeCompare(y.month));
  const written = new Set(sections.map((s) => s.month));
  const missing = [...new Set([...a.proofs.map((p) => p.date.slice(0, 7)), ...(redo.month ? [redo.month] : [])])].filter((m) => !written.has(m)).sort();
  return [
    `书名：${name}传`,
    `现在这一章：${now ? chapterLabel(a.road, now) : '（数学家之路还没写）'}`,
    `这个月：${today.slice(0, 7)}`,
    ...(() => {
      // 作品集以外，每天做过的（抄卡片、记一笔、录作业、挑题）：最近两个月的
      const [y = 0, mo = 1] = today.slice(0, 7).split('-').map(Number);
      const from = mo === 1 ? `${y - 1}-12-01` : `${y}-${String(mo - 1).padStart(2, '0')}-01`;
      const log = [...dayLog(a)].filter(([d]) => d >= from && d <= today).sort(([x], [y]) => x.localeCompare(y));
      return log.length ? [`每天做过的（作品集以外，最近两个月）：\n${log.map(([d, did]) => `- ${d} ${did.join('，')}`).join('\n')}`] : [];
    })(),
    sections.length ? `已经写好的几节（旧的在前）：\n${sections.map((s) => `【${s.month}${s.chapter ? ` · ${chapterLabel(a.road, s.chapter)}` : ''}】\n${s.text}`).join('\n\n')}` : '已经写好的：（还没有）',
    missing.length ? `还没写的月份：${missing.join('、')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * 写作品集和传记（academics-write）写回来的：
 * {note, works: [{id: "P2", body} | {title, date, from?, body, why?}], bio: [{month: "YYYY-MM", text}]}
 * - works 写了编号（或题目和作品集里的一篇对得上）的是给那一篇写全文：全文写好了的不动（重写的那一篇除外）；
 *   对不上的是新找到的一篇，要有题目，作品集里已有的、你删掉过的不加，哪天写错了、写成以后的算今天；
 * - bio 一个月一节：还没写的月份、这个月（接着写）、重写的那个月收下；早先写好的月份不动，以后的月份不要；和原来一字不差的不算。
 * 不是对象时为 null。
 */
export function parseAcademicsWriting(v: unknown, a: Academics, today: string, redo: AcademicsRedo = {}): { note: string; changes: AcademicsChange[] } | null {
  if (!isObj(v)) return null;
  const changes: AcademicsChange[] = [];
  let n = 0;
  const push = (c: ChangeInput): void => {
    const { why, ...rest } = c;
    changes.push({ ...rest, key: `${c.kind}:${n++}`, ...(why ? { why } : {}) } as AcademicsChange);
  };
  const order = proofsInOrder(a.proofs);
  const titles = new Set([...a.proofs.map((p) => p.title.trim().toLowerCase()), ...(a.proofSkip ?? [])]);
  const bodied = new Set<string>();
  for (const raw of Array.isArray(v.works) ? v.works : []) {
    if (!isObj(raw)) continue;
    const body = text(raw.body, 20000);
    const title = text(raw.title, 80);
    const why = text(raw.why, 160);
    const code = /^\s*P\s*(\d{1,4})\s*$/i.exec(typeof raw.id === 'string' ? raw.id : '');
    const target = code ? order[Number(code[1]) - 1] : title ? a.proofs.find((p) => same(p.title, title)) : undefined;
    if (target) {
      if (!body || bodied.has(target.id) || (target.body && target.id !== redo.proof)) continue;
      bodied.add(target.id);
      push({ kind: 'proof-body', proofId: target.id, body, why });
      continue;
    }
    if (!title || titles.has(title.toLowerCase())) continue;
    titles.add(title.toLowerCase());
    const date = text(raw.date, 10);
    const from = text(raw.from, 120);
    push({ kind: 'proof-add', title, date: DATE_ONLY.test(date) && date <= today ? date : today, ...(from ? { from } : {}), ...(body ? { body } : {}), why });
  }
  const month = today.slice(0, 7);
  const old = new Map((a.bio ?? []).map((s) => [s.month, s.text]));
  const seen = new Set<string>();
  for (const raw of Array.isArray(v.bio) ? v.bio : []) {
    if (!isObj(raw)) continue;
    const m = text(raw.month, 7);
    const body = text(raw.text, 8000);
    if (!/^\d{4}-\d{2}$/.test(m) || m > month || !body || seen.has(m)) continue;
    if (old.has(m) && m !== month && m !== redo.month) continue;
    if (old.get(m) === body) continue;
    seen.add(m);
    push({ kind: 'bio', month: m, text: body });
  }
  return { note: text(v.note, 300), changes };
}

// —— 读模型写回来的 ——

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** 进度：0–1；写成 40、"40%" 的当百分数 */
function progressOf(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/%\s*$/, '')) : NaN;
  if (!Number.isFinite(n)) return undefined;
  const p = n > 1 || (typeof v === 'string' && v.trim().endsWith('%')) ? n / 100 : n;
  return Math.min(1, Math.max(0, Math.round(p * 100) / 100));
}

/** 模型写的一项里认得的字段（没写、写错的不算） */
export function itemFieldsOf(o: Record<string, unknown>): AcademicItemPatch {
  const out: AcademicItemPatch = {};
  const title = text(o.title, 60);
  if (title) out.title = title;
  const due = text(o.due, 10);
  if (DATE_ONLY.test(due)) out.due = due;
  for (const k of ['scope', 'first', 'ref'] as const) {
    const v = text(o[k], 400);
    if (v) out[k] = v;
  }
  const days = typeof o.days === 'number' ? o.days : typeof o.days === 'string' ? Number(o.days) : NaN;
  if (Number.isFinite(days)) out.days = Math.max(0, Math.min(60, Math.round(days)));
  const progress = progressOf(o.progress);
  if (progress !== undefined) out.progress = progress;
  if (typeof o.done === 'boolean') out.done = o.done;
  return out;
}

/** 补全一项（academics-item）写回来的字段；不是对象时为 null */
export function parseAcademicsItem(v: unknown): AcademicItemPatch | null {
  return isObj(v) ? itemFieldsOf(v) : null;
}

/** 和现在的一项比，只留变了的字段（名字只差大小写的不算改名） */
function diffItem(old: AcademicItem, f: AcademicItemPatch): AcademicItemPatch {
  const out: AcademicItemPatch = {};
  if (f.title !== undefined && !same(f.title, old.title)) out.title = f.title;
  for (const k of ['due', 'scope', 'first', 'ref', 'canvas', 'url'] as const) if (f[k] !== undefined && f[k] !== (old[k] ?? '')) out[k] = f[k];
  if (f.days !== undefined && f.days !== old.days) out.days = f.days;
  if (f.progress !== undefined && Math.abs(f.progress - old.progress) >= 0.01) out.progress = f.progress;
  if (f.done !== undefined && f.done !== !!old.done) out.done = f.done;
  return out;
}

/** 新加的一项要有名字和截止日期 */
function newItem(f: AcademicItemPatch): AcademicItemDraft | null {
  if (!f.title || !f.due) return null;
  const progress = f.done ? 1 : (f.progress ?? 0);
  return {
    title: f.title, due: f.due, days: f.days ?? DEFAULT_ITEM_DAYS, progress,
    ...(f.scope ? { scope: f.scope } : {}), ...(f.first ? { first: f.first } : {}), ...(f.ref ? { ref: f.ref } : {}),
    ...(f.canvas ? { canvas: f.canvas } : {}), ...(f.url ? { url: f.url } : {}),
    ...(f.done || progress >= 1 ? { done: true } : {}),
  };
}

/** Canvas 上的截止、交没交、链接盖过模型写的（交了的算做完；没交的不改你说做完了的） */
function withFacts(f: AcademicItemPatch, w: CanvasWork): AcademicItemPatch {
  return { ...f, canvas: w.ref, url: w.url, ...(w.due ? { due: w.due } : {}), ...(w.done ? { done: true, progress: 1 } : {}) };
}

/** 读模型写回来的时候用的 Canvas */
export interface CanvasFacts {
  snapshot: CanvasSnapshot;
  /** 从程序里收集时：连着的项截止改了、交了的跟着改，AI 漏掉的还没交的作业由程序补上 */
  complete: boolean;
}

/** 模型写的编号（"C2"、"C2.3"）→ 第几门课、第几项 */
function codeOf(v: unknown): { ci: number; ii: number | null } | null {
  const m = /^\s*C\s*(\d{1,3})(?:\s*\.\s*(\d{1,3}))?\s*$/i.exec(typeof v === 'string' ? v : '');
  return m ? { ci: Number(m[1]) - 1, ii: m[2] ? Number(m[2]) - 1 : null } : null;
}

/**
 * 从程序里收集、照你给的填（academics-scan / academics-fill）写回来的：
 * {note, goal?: {text, why}, road?: {stops, now, why}, courses: [{id?, canvas?, name, incomplete?, why?, items: [{id?, canvas?, title, due, …, why?}]}], proofs: [{title, date, from?, why?}]}
 * 和现在填着的比成一处一处的改动：写了 Canvas 编号的按 Canvas 认，再按编号认那一门 / 那一项，编号对不上时按名字认，名字也对不上的当新加的；
 * 没变的不算；新加的项没有名字或截止日期的不要。不是对象时为 null。
 * 给了 Canvas（canvas）时：连着 Canvas 的项截止、交没交以 Canvas 为准；complete 时还把截止改了、交了的跟上，把 AI 漏掉的还没交的作业补上。
 */
export function parseAcademicsProposal(v: unknown, a: Academics, today: string, canvas?: CanvasFacts | null): { note: string; changes: AcademicsChange[] } | null {
  if (!isObj(v)) return null;
  const changes: AcademicsChange[] = [];
  let n = 0;
  const push = (c: ChangeInput): AcademicsChange => {
    const { why, ...rest } = c;
    const change = { ...rest, key: `${c.kind}:${n++}`, ...(why ? { why } : {}) } as AcademicsChange;
    changes.push(change);
    return change;
  };

  const works = new Map((canvas?.snapshot.works ?? []).map((w) => [w.ref, w]));
  const canvasCourses = new Map((canvas?.snapshot.courses ?? []).map((c) => [c.ref, c]));
  /** 这次已经连上的 Canvas 编号（一个编号只连一项、一门课） */
  const used = new Set<string>();
  const workOf = (ref: unknown): CanvasWork | undefined => {
    const w = works.get(text(ref, 40));
    return w && !used.has(w.ref) ? w : undefined;
  };
  const canvasCourseOf = (ref: unknown): CanvasCourse | undefined => {
    const c = canvasCourses.get(text(ref, 40));
    return c && !used.has(c.ref) && !a.courses.some((x) => x.canvas === c.ref) ? c : undefined;
  };
  const linkedItem = (ref: string): { course: Course; item: AcademicItem } | null => {
    for (const course of a.courses) {
      const item = course.items.find((i) => i.canvas === ref);
      if (item) return { course, item };
    }
    return null;
  };
  /** 改已有的一项：同一项改了两次的并成一处 */
  const edits = new Map<string, Extract<AcademicsChange, { kind: 'item-edit' }>>();
  const editItem = (course: Course, item: AcademicItem, patch: AcademicItemPatch, why: string) => {
    if (!Object.keys(patch).length) return;
    const had = edits.get(item.id);
    if (had) Object.assign(had.patch, patch);
    else edits.set(item.id, push({ kind: 'item-edit', courseId: course.id, itemId: item.id, patch, why }) as Extract<AcademicsChange, { kind: 'item-edit' }>);
  };
  /** 模型写的一项的字段，按它连着的 Canvas（已经连着的按原来的，没连着的按模型写的编号）盖上截止、交没交 */
  const fieldsWithFacts = (raw: Record<string, unknown>, old: AcademicItem | undefined): AcademicItemPatch => {
    const f = itemFieldsOf(raw);
    const w = old?.canvas ? works.get(old.canvas) : workOf(raw.canvas);
    if (!w) return f;
    used.add(w.ref);
    return withFacts(f, w);
  };

  // goal 写成 {"text", "why"}，只写一句话的也认
  const g = isObj(v.goal) ? v.goal : { text: v.goal };
  const goal = text(g.text, 120);
  if (goal && goal !== a.goal) push({ kind: 'goal', goal, why: text(g.why, 160) });

  if (isObj(v.road) && Array.isArray(v.road.stops)) {
    const stops = v.road.stops.map((s) => text(s, 30)).filter(Boolean);
    const at = Math.min(Math.max(0, Math.round(Number(v.road.now) || 0)), Math.max(0, stops.length - 1));
    const nowIdx = a.road.findIndex((s) => s.state === 'now');
    const unchanged = stops.length === a.road.length && stops.every((s, i) => s === a.road[i]?.title) && at === nowIdx;
    if (stops.length && !unchanged) push({ kind: 'road', stops, now: at, why: text(v.road.why, 160) });
  }

  for (const raw of Array.isArray(v.courses) ? v.courses : []) {
    if (!isObj(raw)) continue;
    const name = text(raw.name, 60);
    const code = codeOf(raw.id);
    const rawCanvas = text(raw.canvas, 40);
    const byCanvas = rawCanvas ? a.courses.findIndex((c) => c.canvas === rawCanvas) : -1;
    const ci = byCanvas >= 0 ? byCanvas : code && code.ii === null && a.courses[code.ci] ? code.ci : a.courses.findIndex((c) => !!name && same(c.name, name));
    const course = ci >= 0 ? a.courses[ci] : undefined;
    const why = text(raw.why, 160);
    const items = (Array.isArray(raw.items) ? raw.items : []).filter(isObj);
    const link = course?.canvas ? undefined : canvasCourseOf(rawCanvas);
    if (link) used.add(link.ref);
    if (!course) {
      if (!name) continue;
      const drafts = items.map((i) => newItem(fieldsWithFacts(i, undefined))).filter((i): i is AcademicItemDraft => !!i);
      push({ kind: 'course-add', name, incomplete: raw.incomplete === true, ...(link ? { canvas: link.ref } : {}), items: drafts, why });
      continue;
    }
    const rename = name && !same(name, course.name) ? name : undefined;
    const incomplete = typeof raw.incomplete === 'boolean' && raw.incomplete !== !!course.incomplete ? raw.incomplete : undefined;
    if (rename !== undefined || incomplete !== undefined || link) {
      push({ kind: 'course-edit', courseId: course.id, ...(rename ? { name: rename } : {}), ...(incomplete !== undefined ? { incomplete } : {}), ...(link ? { canvas: link.ref } : {}), why });
    }
    for (const it of items) {
      // 先按 Canvas 编号认（连着的那一项可能在别的课下面），再按编号、名字在这门课里认
      const linked = linkedItem(text(it.canvas, 40));
      const ic = codeOf(it.id);
      const title = text(it.title, 60);
      const ii = ic && ic.ci === ci && ic.ii !== null && course.items[ic.ii] ? ic.ii : course.items.findIndex((x) => !!title && same(x.title, title));
      const target = linked ?? (ii >= 0 ? { course, item: course.items[ii] as AcademicItem } : null);
      const itemWhy = text(it.why, 160) || why;
      const f = fieldsWithFacts(it, target?.item);
      if (target) {
        editItem(target.course, target.item, diffItem(target.item, f), itemWhy);
        continue;
      }
      const draft = newItem(f);
      if (draft) push({ kind: 'item-add', courseId: course.id, item: draft, why: itemWhy });
    }
  }

  for (const raw of Array.isArray(v.proofs) ? v.proofs : []) {
    if (!isObj(raw)) continue;
    const title = text(raw.title, 80);
    if (!title || a.proofs.some((p) => same(p.title, title)) || a.proofSkip?.includes(title.toLowerCase())) continue;
    const date = text(raw.date, 10);
    const from = text(raw.from, 120);
    push({ kind: 'proof-add', title, date: DATE_ONLY.test(date) && date <= today ? date : today, ...(from ? { from } : {}), why: text(raw.why, 160) });
  }

  if (canvas?.complete) completeFromCanvas();

  return { note: text(v.note, 300), changes };

  /** 程序跟着 Canvas 补的：连着的项截止改了、交了；AI 漏掉的还没交的作业 */
  function completeFromCanvas() {
    for (const course of a.courses) {
      for (const item of course.items) {
        const w = item.canvas ? works.get(item.canvas) : undefined;
        if (!w) continue;
        const patch = diffItem(item, withFacts({}, w));
        // 只换了链接的不算一处
        if (Object.keys(patch).every((k) => k === 'url')) continue;
        editItem(course, item, patch, [patch.due ? `Canvas 上截止是 ${patch.due}` : '', patch.done ? 'Canvas 上已经交了' : ''].filter(Boolean).join('，'));
      }
    }

    const covered = new Set<string>(used);
    for (const course of a.courses) for (const item of course.items) if (item.canvas) covered.add(item.canvas);
    /** 连到 Canvas 课的已有的课（本来就连着的、这次连上的） */
    const courseFor = (ref: string): Course | undefined =>
      a.courses.find((c) => c.canvas === ref) ?? a.courses.find((c) => changes.some((x) => x.kind === 'course-edit' && x.courseId === c.id && x.canvas === ref));
    const addFor = (ref: string) => changes.find((x): x is Extract<AcademicsChange, { kind: 'course-add' }> => x.kind === 'course-add' && x.canvas === ref);
    /** 还没连 Canvas 的课里，名字和 Canvas 课对得上的那一门（对得上不止一门时不猜） */
    const guess = (cc: CanvasCourse): Course | undefined => {
      const free = a.courses.filter((c) => !c.canvas && !changes.some((x) => x.kind === 'course-edit' && x.courseId === c.id && x.canvas));
      const hits = free.filter((c) => same(c.name, cc.name) || (!!cc.code && same(c.name, cc.code)) || cc.name.toLowerCase().includes(c.name.trim().toLowerCase()));
      return hits.length === 1 ? hits[0] : undefined;
    };

    for (const w of works.values()) {
      if (w.kind !== 'assignment' || w.done || !w.due || covered.has(w.ref)) continue;
      const cc = canvasCourses.get(w.courseRef);
      if (!cc) continue;
      covered.add(w.ref);
      const draft = newItem(withFacts({ title: w.title.slice(0, 60) }, w));
      if (!draft) continue;
      let course = courseFor(cc.ref);
      if (!course && !addFor(cc.ref)) {
        course = guess(cc);
        if (course) push({ kind: 'course-edit', courseId: course.id, canvas: cc.ref, why: `Canvas 上的「${cc.name}」` });
      }
      if (course) {
        const twin = course.items.find((i) => !i.canvas && same(i.title, w.title) && !edits.get(i.id)?.patch.canvas);
        if (twin) editItem(course, twin, diffItem(twin, withFacts({}, w)), 'Canvas 上的这一项，连上');
        else push({ kind: 'item-add', courseId: course.id, item: draft, why: 'Canvas 上有、这里还没有' });
        continue;
      }
      const add = addFor(cc.ref) ?? (push({ kind: 'course-add', name: cc.name.slice(0, 60), incomplete: false, canvas: cc.ref, items: [], why: 'Canvas 上有这门课' }) as Extract<AcademicsChange, { kind: 'course-add' }>);
      add.items.push(draft);
    }
  }
}

const DAY = 86400000;

function dayNumber(date: string): number {
  return Math.floor(Date.parse(`${date}T12:00:00Z`) / DAY);
}

/** App 的目标日期：真截止往前 `TARGET_LEAD_DAYS` 天 */
export function targetDate(item: AcademicItem): string {
  return new Date((dayNumber(item.due) - TARGET_LEAD_DAYS) * DAY + DAY / 2).toISOString().slice(0, 10);
}

/** 这一项比计划领先几天：负数是正在追（离 App 的目标还剩的天数 − 还要的功夫） */
export function itemLead(item: AcademicItem, today: string): number {
  const left = dayNumber(item.due) - TARGET_LEAD_DAYS - dayNumber(today);
  const need = item.days * (1 - Math.min(1, Math.max(0, item.progress)));
  return Math.floor(left - need);
}

/** 一门课的下一项（还挂着的里面目标最早的） */
export function nextItem(course: Course): AcademicItem | undefined {
  return course.items.filter((i) => !i.done).sort((a, b) => a.due.localeCompare(b.due))[0];
}

/** 一门课领先几天：按下一项算；都做完了是 null */
export function courseLead(course: Course, today: string): number | null {
  const next = nextItem(course);
  return next ? itemLead(next, today) : null;
}

export type LeadTone = 'ahead' | 'even' | 'behind' | 'clear';

/** 课程状态的说法和色调 */
export function leadLabel(lead: number | null): { text: string; tone: LeadTone } {
  if (lead === null) return { text: '这学期的都做完了', tone: 'clear' };
  if (lead > 0) return { text: `领先 ${lead} 天`, tone: 'ahead' };
  if (lead === 0) return { text: '和计划并肩', tone: 'even' };
  return { text: `正在追 ${-lead} 天`, tone: 'behind' };
}

/** 今天点名的那一项：领先最少的那门课的下一项 */
export function todayPick(courses: Course[], today: string): { course: Course; item: AcademicItem } | null {
  let best: { course: Course; item: AcademicItem; lead: number } | null = null;
  for (const course of courses) {
    const item = nextItem(course);
    if (!item) continue;
    const lead = itemLead(item, today);
    if (!best || lead < best.lead) best = { course, item, lead };
  }
  return best ? { course: best.course, item: best.item } : null;
}

// —— 传记：将来那本传记的样子 ——

export type BioRow =
  | { kind: 'chapter'; key: string; label: string }
  | { kind: 'month'; key: string; month: string; label: string }
  | { kind: 'text'; key: string; section: BioSection }
  | { kind: 'unwritten'; key: string; month: string }
  | { kind: 'entry'; key: string; entry: ProofEntry }
  | { kind: 'day'; key: string; date: string; did: string[] }
  | { kind: 'blank'; key: string; days: number };

const SEASON = ['冬', '冬', '春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬'];

/** 月份那一节的标题："2026 年 12 月 · 冬" */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${y} 年 ${m} 月 · ${SEASON[m - 1]}`;
}

/**
 * 传记的一页页：新的在前，一个月一节（AI 写的正文，下面是这个月收进作品集的几篇）；
 * 某一节写的时候在数学家之路的另一站，就在它前面起一章；两篇之间没写的日子是空白页（今天不算，今天这页还能写）
 */
// —— 每天做过的（第 7 条：抄卡片、记一笔、录作业、挑题）——

/** 每天做过的（卡片、记一笔、录作业、挑题）：日期 → 几句；传记里那天就不是空白 */
export function dayLog(a: Academics): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (date: string, text: string) => out.set(date, [...(out.get(date) ?? []), text]);
  for (const c of a.courses) {
    const cards = new Map<string, number>();
    for (const k of c.cards ?? []) cards.set(k.date, (cards.get(k.date) ?? 0) + 1);
    for (const [date, n] of cards) add(date, `抄了 ${n} 张${c.name}的卡片`);
    const notes = new Map<string, number>();
    for (const it of c.items) for (const n of it.notes ?? []) notes.set(n.date, (notes.get(n.date) ?? 0) + 1);
    for (const [date, n] of notes) add(date, `给${c.name}记了 ${n} 笔`);
  }
  for (const d of a.days ?? []) add(d.date, d.did);
  return out;
}

/** days：那天做过的（卡片、记一笔、录作业、挑题，studyCards.ts 的 dayLog）：那天算写过，不是空白 */
export function bioRows(proofs: ProofEntry[], sections: BioSection[], road: RoadStep[], today: string, days: Map<string, string[]> = new Map()): BioRow[] {
  type Dated = { id: string; date: string; row: BioRow };
  const dated: Dated[] = [
    ...proofs.map((p): Dated => ({ id: p.id, date: p.date, row: { kind: 'entry', key: p.id, entry: p } })),
    ...[...days].filter(([date]) => date <= today).map(([date, did]): Dated => ({ id: `day:${date}`, date, row: { kind: 'day', key: `day:${date}`, date, did } })),
  ];
  const entries = new Map<string, Dated[]>();
  // 新的在前；同一天作品集在前、那天做过的在后
  for (const p of dated.sort((a, b) => b.date.localeCompare(a.date) || (a.row.kind === 'day' ? 1 : 0) - (b.row.kind === 'day' ? 1 : 0))) {
    const m = p.date.slice(0, 7);
    entries.set(m, [...(entries.get(m) ?? []), p]);
  }
  const bySection = new Map(sections.map((s) => [s.month, s]));
  const months = [...new Set([...entries.keys(), ...bySection.keys()])].sort().reverse();
  const rows: BioRow[] = [];
  let chapter = currentChapter(road);
  let newer = today;
  for (const m of months) {
    const list = entries.get(m) ?? [];
    const first = list[0];
    const gap = first ? dayNumber(newer) - dayNumber(first.date) - 1 : 0;
    if (gap > 0) rows.push({ kind: 'blank', key: `blank:${first?.id}`, days: gap });
    const section = bySection.get(m);
    if (section?.chapter && section.chapter !== chapter) {
      chapter = section.chapter;
      rows.push({ kind: 'chapter', key: `chapter:${m}`, label: chapterLabel(road, chapter) });
    }
    rows.push({ kind: 'month', key: `month:${m}`, month: m, label: monthLabel(m) });
    rows.push(section ? { kind: 'text', key: `text:${m}`, section } : { kind: 'unwritten', key: `unwritten:${m}`, month: m });
    list.forEach((entry, i) => {
      const between = i > 0 ? dayNumber(newer) - dayNumber(entry.date) - 1 : 0;
      if (between > 0) rows.push({ kind: 'blank', key: `blank:${entry.id}`, days: between });
      rows.push(entry.row);
      // 同一天的几篇之间不算空白
      if (entry.date < newer) newer = entry.date;
    });
  }
  return rows;
}
