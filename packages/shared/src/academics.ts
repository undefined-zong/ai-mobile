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
}

export interface Course {
  id: string;
  name: string;
  /** 这门课是 incomplete，补完的期限写在它的项目上 */
  incomplete?: boolean;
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
