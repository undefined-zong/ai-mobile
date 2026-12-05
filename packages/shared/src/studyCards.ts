import { nextItem, type Course } from './academics.ts';

/**
 * 卡片和"累了也能干"（设计文档 §9.19 第 7 条）：每门课一叠卡片（定义、定理、引理、例子，LaTeX，写上出处），
 * App 提示下一张抄什么，你自己抄。累了也能干的几样：抄卡片、把证出来的誊干净收进作品集、录新作业、读下一份作业挑最想啃的那题。
 * 你挑，她不派活。做了这些，那天在传记里就不是空白（领先几天不变）。
 */

export type CardKind = 'def' | 'thm' | 'lemma' | 'example';
export const CARD_KINDS: Record<CardKind, string> = { def: '定义', thm: '定理', lemma: '引理', example: '例子' };

export interface StudyCard {
  id: string;
  kind: CardKind;
  /** "紧集"、"Heine–Borel 定理" */
  title: string;
  /** 内容，LaTeX 用 $…$、$$…$$ */
  body: string;
  /** 出处："讲义 §3.2"、"Rudin Thm 2.41" */
  source?: string;
  /** 抄的那天（YYYY-MM-DD） */
  date: string;
  at: number;
}

/** 那天做过的一件（累了也能干那几样里卡片、笔记以外的：录了新作业、挑了最想啃的题） */
export interface DayDone {
  date: string;
  did: string;
  /** 几点做的（以前记的没有） */
  at?: number;
}

/** 下一张抄什么（这门课下一项要用的那一处；上一张抄到哪了接着往下） */
export function cardSuggestion(course: Course): string {
  const last = [...(course.cards ?? [])].sort((a, b) => b.at - a.at)[0];
  const next = nextItem(course);
  const where = next?.ref?.trim();
  const parts: string[] = [];
  if (where) parts.push(`${next!.title} 要用的：${where}`);
  else if (next) parts.push(`${next.title}${next.scope ? `（${next.scope}）` : ''}要用的定义和定理`);
  if (last?.source) parts.push(`上一张抄到 ${last.source}，接着往下`);
  return parts.join('；') || '讲义里这门课下一节的定义和定理';
}
