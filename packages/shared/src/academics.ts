/**
 * 学业（设计文档 §9.19）：课程、作业和考试、数学家之路、作品集。
 * 截止日期由 App 扛着：给你看的是"领先几天 / 正在追几天"，具体日期点开才看。
 * App 给自己的目标比真截止早几天（`TARGET_LEAD_DAYS`）。
 */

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
}

/** 新加的一项没写要几天时按几天算 */
export const DEFAULT_ITEM_DAYS = 1;

export interface Course {
  id: string;
  name: string;
  /** 这门课是 incomplete，补完的期限写在它的项目上 */
  incomplete?: boolean;
  /** 连着的 Canvas 课（"course:123"） */
  canvas?: string;
  items: AcademicItem[];
}

export interface RoadStep {
  title: string;
  state: 'done' | 'now' | 'later';
}

/** 作品集（传记）里的一条：你证出来的东西 */
export interface ProofEntry {
  id: string;
  date: string;
  title: string;
  /** 出处："Abstract Algebra · Problem Set 7 第 1 题" */
  from?: string;
  /** 誊干净的证明全文（$…$ 行内公式，$$…$$ 单独一行） */
  body?: string;
}

export interface Academics {
  /** 你写的大目标 */
  goal: string;
  road: RoadStep[];
  courses: Course[];
  proofs: ProofEntry[];
  /** AI 帮你填的设置（没设过时按 DEFAULT_ACADEMICS_AI） */
  ai?: AcademicsAiSettings;
  /** 最近一次让 AI 看（从程序里收集、照你给的填） */
  scan?: AcademicsScan;
  /** 最近一次从程序里收集的时刻（自动收集按它算隔了多久，没看成也算，免得每次打开都重试） */
  collectedAt?: number;
  /** AI 看出来、还没用上的 */
  pending?: AcademicsSuggestion | null;
  /** 接 Canvas 的设置（访问令牌只存在这台设备，不在这里） */
  canvas?: AcademicsCanvasSettings;
  /** 你删掉过的连着 Canvas 的课和项（"course:…"、"assignment:…"）：程序不再从 Canvas 补回来 */
  canvasSkip?: string[];
}

// —— AI 帮你填（「学业」的 API + "学业"预设）——

/**
 * 学业预设里的任务（块的触发条件写这几个名字）：
 * - academics-scan 从程序里收集：程序把人设、画像卡、记忆、最近的聊天、陪伴学习和一起看书的记录、日程计划、平行时空、Google 日历交给模型，
 *   模型找出和学业有关的，和现在填着的比，写出要加的和要改的；
 * - academics-fill 照你给的填：你随口说一句，或者粘一段课程大纲、作业要求，模型拆成课和一项一项的作业、考试；
 * - academics-item 补全一项：加 / 改一项时，模型按你写了的和收集到的补上空着的。
 */
export const ACADEMICS_TASKS = {
  'academics-scan': '从程序里收集',
  'academics-fill': '照你给的填',
  'academics-item': '补全一项',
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
  | { kind: 'proof-add'; title: string; date: string; from?: string }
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

/** 现在填着的学业写成给模型看的几行（课和项带编号；作品集旧的在前，太长时截掉的是旧的） */
export function academicsOutline(a: Academics): string {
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
      ].filter(Boolean);
      lines.push(`  ${itemCode(ci, ii)} ${it.title}｜${parts.join('｜')}`);
    });
  });
  if (a.proofs.length) {
    lines.push('作品集（已经收进去的）：');
    for (const p of [...a.proofs].sort((x, y) => x.date.localeCompare(y.date))) lines.push(`- ${p.date} ${p.title}${p.from ? `（${p.from}）` : ''}`);
  }
  return lines.join('\n');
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
    if (!title || a.proofs.some((p) => same(p.title, title))) continue;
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

// —— 传记：作品集按将来传记的样子排 ——

export type BioRow =
  | { kind: 'month'; key: string; label: string }
  | { kind: 'entry'; key: string; entry: ProofEntry }
  | { kind: 'blank'; key: string; days: number };

const SEASON = ['冬', '冬', '春', '春', '春', '夏', '夏', '夏', '秋', '秋', '秋', '冬'];

/** 月份那一节的标题："2026 年 12 月 · 冬" */
function monthLabel(date: string): string {
  const [y, m] = date.split('-').map(Number) as [number, number];
  return `${y} 年 ${m} 月 · ${SEASON[m - 1]}`;
}

/**
 * 传记的一页页：新的在前，按月分节；两条之间没写的日子是空白页（今天不算，今天这页还能写）
 */
export function bioRows(proofs: ProofEntry[], today: string): BioRow[] {
  const sorted = [...proofs].sort((a, b) => b.date.localeCompare(a.date));
  const rows: BioRow[] = [];
  let month = '';
  let newer = today;
  for (const entry of sorted) {
    const gap = dayNumber(newer) - dayNumber(entry.date) - 1;
    if (gap > 0) rows.push({ kind: 'blank', key: `blank:${entry.id}`, days: gap });
    const m = entry.date.slice(0, 7);
    if (m !== month) {
      month = m;
      rows.push({ kind: 'month', key: `month:${m}`, label: monthLabel(entry.date) });
    }
    rows.push({ kind: 'entry', key: entry.id, entry });
    // 同一天的几条之间不算空白
    if (entry.date < newer) newer = entry.date;
  }
  return rows;
}
