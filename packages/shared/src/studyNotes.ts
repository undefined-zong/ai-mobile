import { todayPick, type AcademicItem, type Course } from './academics.ts';

/**
 * 记一笔（设计文档 §9.19 第 6 条）：想到一个思路、一个要查的东西，随手记在那一项上。
 * 三个地方记：聊天里打"记一笔：…"、学业页那一项的"记一笔"、快捷指令说一句（POST /v1/ingest/note，手表数据那个上报令牌）。
 * 记了一笔，那一项"一笔还空着"这一样就消掉了（另外两样照记）；她回一句，拉你趁热去写（预设"你记了一笔"）；
 * 去书桌时那一项记过的都摆出来；AI 写作品集、传记时也看得到。
 */
export interface StudyNote {
  id: string;
  /** 记的那天（YYYY-MM-DD，你那边的日子） */
  date: string;
  at: number;
  text: string;
  from: 'chat' | 'item' | 'voice';
}

/** 聊天里这样开头的就是记一笔 */
const NOTE_PREFIX = /^\s*记一笔\s*[:：,，]?\s*/;

/** 聊天里打的"记一笔：…"：返回记的内容；不是记一笔为 null */
export function chatNote(text: string): string | null {
  if (!NOTE_PREFIX.test(text)) return null;
  const body = text.replace(NOTE_PREFIX, '').trim();
  return body || null;
}

/**
 * 记在哪一项上：说到了哪一项（项名、课名 + 项名）就记在那一项，只说到课就记在那门课的下一项，
 * 都没说到就记在今天的书桌上那一项（领先最少的那门课的下一项）；没有课为 null
 */
export function noteTarget(courses: Course[], text: string, today: string): { course: Course; item: AcademicItem } | null {
  const t = text.toLowerCase();
  const has = (s: string) => !!s.trim() && t.includes(s.trim().toLowerCase());
  const open = (c: Course) => c.items.filter((i) => !i.done);
  for (const course of courses) {
    const item = open(course).find((i) => has(i.title)) ?? course.items.find((i) => has(i.title));
    if (item && (has(course.name) || courses.filter((c) => c.items.some((i) => i.title.trim().toLowerCase() === item.title.trim().toLowerCase())).length === 1)) return { course, item };
  }
  for (const course of courses) {
    if (!has(course.name)) continue;
    const item = open(course).sort((a, b) => a.due.localeCompare(b.due))[0];
    if (item) return { course, item };
  }
  return todayPick(courses, today);
}

/** 一笔最多存多少字（写一整段思路也放得下） */
export const NOTE_MAX = 4000;
/** 给 AI 看时一笔最多带多少字（全文在学业页、书桌上） */
const NOTE_PROMPT_MAX = 300;

/** 一项记过的，一行一笔（旧的在前），给 AI 看 */
export function noteLines(item: Pick<AcademicItem, 'notes'>, limit = 8): string[] {
  return (item.notes ?? []).slice(-limit).map((n) => `${n.date} ${n.text.length > NOTE_PROMPT_MAX ? `${n.text.slice(0, NOTE_PROMPT_MAX)}…` : n.text}`);
}
