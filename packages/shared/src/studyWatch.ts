import { courseLead, itemLead, nextItem, type Academics } from './academics.ts';
import { cardSuggestion } from './studyCards.ts';
import type { AppEvent } from './appUse.ts';
import { shiftDate, zonedDateKey, zonedInstant, zonedParts } from './timezone.ts';

/**
 * 她看出你开始摆烂（设计文档 §9.19 第 5 条）：手机和云端用同一套算法。
 * 从学业页（哪门在追、哪项到了该动手的时候还没动）和聊天（说了"无所谓"这类话、回话比平时短、一整天没来）里看，
 * 当天看出来当天算，第一天和第五天一样，没有分档。
 * 这里只写看到的事实；她拿这些怎么对你，写在预设里（"学业"那几块，触发条件 study、study-slacking，主动消息的 study-slack 规则）。
 */

/** 她怎么看出你开始摆烂（学业页 → AI 设置里改） */
export interface StudyWatchSettings {
  /** 你在聊天里说了这些词，她就当回事 */
  words: string[];
  /** 今天回她的话平均只有平时的几成，算变短（0–1） */
  shortRatio: number;
  /** 多少小时没来找她，算"一整天没来" */
  awayHours: number;
}

export const DEFAULT_STUDY_WATCH: StudyWatchSettings = {
  words: ['无所谓', '随便', '不想管', '摆烂', '躺平', '不想写', '不想学', '算了'],
  shortRatio: 0.5,
  awayHours: 24,
};

export const STUDY_WATCH_LIMITS = {
  shortRatio: { min: 0.1, max: 0.9 },
  awayHours: { min: 6, max: 96 },
} as const;

/** 存档里的设置收成能用的 */
export function studyWatchSettings(v: Partial<StudyWatchSettings> | null | undefined): StudyWatchSettings {
  const d = DEFAULT_STUDY_WATCH;
  const num = (x: unknown, lim: { min: number; max: number }, fallback: number) => {
    const n = typeof x === 'number' ? x : typeof x === 'string' ? Number(x) : NaN;
    return Number.isFinite(n) ? Math.min(lim.max, Math.max(lim.min, n)) : fallback;
  };
  const words = Array.isArray(v?.words) ? v.words.map((w) => (typeof w === 'string' ? w.trim() : '')).filter(Boolean).slice(0, 40) : d.words;
  return {
    words,
    shortRatio: num(v?.shortRatio, STUDY_WATCH_LIMITS.shortRatio, d.shortRatio),
    awayHours: Math.round(num(v?.awayHours, STUDY_WATCH_LIMITS.awayHours, d.awayHours)),
  };
}

/** 上传云端、拼进她上下文的学业：只放算"领先几天"和她留意的那几样要用的 */
export interface StudySnapshot {
  goal: string;
  /** 数学家之路上现在这一站 */
  stop?: string;
  courses: {
    name: string;
    incomplete?: boolean;
    /** 卡片抄了几张、下一张抄什么（累了也能干，studyCards.ts） */
    cards?: number;
    cardNext?: string;
    /** noted：记一笔记过的（最近几笔，"日期 内容"） */
    items: { title: string; due: string; days: number; progress: number; done?: boolean; first?: string; scope?: string; noted?: string[] }[];
  }[];
  watch: StudyWatchSettings;
  /** 作品集里最近的几篇（"日期 题目"，新的在前）：她记着，过几天提起来 */
  works?: string[];
  /** 晚上锁手机：几点锁（排"快锁手机了"、早上提一句换新密码）；密码不上云端 */
  lock?: { at: string };
}

/** 学业页还什么都没填时为 null（聊天里不发这一块） */
export function studySnapshot(a: Academics | null | undefined): StudySnapshot | null {
  if (!a || (!a.goal.trim() && !a.courses.length)) return null;
  return {
    goal: a.goal.trim(),
    ...(a.road.find((s) => s.state === 'now') ? { stop: a.road.find((s) => s.state === 'now')!.title } : {}),
    courses: a.courses.map((c) => ({
      name: c.name,
      ...(c.incomplete ? { incomplete: true } : {}),
      ...(c.cards?.length ? { cards: c.cards.length } : {}),
      cardNext: cardSuggestion(c),
      items: c.items.map((i) => ({
        title: i.title,
        due: i.due,
        days: i.days,
        progress: i.progress,
        ...(i.done ? { done: true } : {}),
        ...(i.first ? { first: i.first } : {}),
        ...(i.scope ? { scope: i.scope } : {}),
        ...(i.notes?.length ? { noted: i.notes.slice(-3).map((n) => `${n.date} ${n.text}`) } : {}),
      })),
    })),
    watch: studyWatchSettings(a.watch),
    ...(a.proofs?.length ? { works: [...a.proofs].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 4).map((p) => `${p.date} ${p.title}${p.from ? `（${p.from}）` : ''}`) } : {}),
    ...(a.lock ? { lock: { at: a.lock.at } } : {}),
  };
}

/** 她今天留意到的一样：key 区分是哪一样，at 是从什么时候起算（按日期算的是今天 0 点） */
export interface StudySignal {
  key: string;
  text: string;
  at: number;
}

/** 算信号要的聊天记录（手机和云端的消息都有这几个字段） */
export interface WatchMessage {
  role: string;
  text: string;
  createdAt: number;
  deleted?: boolean;
  proactive?: boolean;
}

const HOUR = 3_600_000;
/** 和"平时"比时往前看几天 */
const BASELINE_DAYS = 14;
/** 今天至少回了几条、平时至少有几条，才比长短 */
const MIN_TODAY = 3;
const MIN_BASELINE = 10;

function avgLen(list: WatchMessage[]): number {
  return list.reduce((n, m) => n + [...m.text.trim()].length, 0) / Math.max(1, list.length);
}

/** 截一小段原话（她引用你说的） */
function snippet(text: string, word: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if ([...t].length <= 24) return t;
  const at = t.indexOf(word);
  const start = Math.max(0, at - 8);
  return `${start > 0 ? '…' : ''}${t.slice(start, start + 22)}…`;
}

/** 算信号时另外知道的：快捷指令报上来的打开 / 关掉 App（第 1 条），你几点睡、几点起（看昨晚熬没熬夜） */
export interface StudyWatchExtra {
  apps?: AppEvent[];
  sleepTime?: string;
  wakeTime?: string;
}

const hm = (t: string | undefined) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const clock = (at: number, timeZone: string) => {
  const p = zonedParts(at, timeZone);
  return `${p.hour}:${String(p.minute).padStart(2, '0')}`;
};

/**
 * 她今天留意到的（没有就是空的）：
 * - 哪门课在追（学业页上的"正在追几天"）；
 * - 每一项还挂着的：到了该动手的时候（领先 ≤ 0）、进度是 0、一笔还空着，有一样就记；
 * - 欠着这些，今天还打开了 B 站、游戏这类 App（快捷指令报上来的）；
 * - 最近一天里你说了"无所谓"这类话（设置里的词）；
 * - 今天回她的话比平时短（平均长度不到平时的几成）；
 * - 好久没来找她（设置里的小时数）；
 * - 昨晚过了睡觉时间一个钟头还没睡（还在跟她聊、还开着 App）。
 */
export function studySignals(s: StudySnapshot, history: WatchMessage[], now: number, timeZone: string, extra: StudyWatchExtra = {}): StudySignal[] {
  const today = zonedDateKey(now, timeZone);
  const dayStart = zonedInstant(today, 0, timeZone);
  const out: StudySignal[] = [];
  for (const c of s.courses) {
    const course = { id: '', name: c.name, items: c.items.map((i, k) => ({ ...i, id: String(k) })) };
    const lead = courseLead(course, today);
    if (lead !== null && lead < 0) {
      const next = nextItem(course);
      out.push({ key: `behind:${c.name}`, text: `${c.name}正在追 ${-lead} 天${next ? `（下一项：${next.title}，真截止 ${next.due}）` : ''}`, at: dayStart });
    }
    for (const i of course.items) {
      // 三样里有一样就记：到了该动手的时候、进度是 0、一笔还空着
      if (i.done) continue;
      const facts = [
        ...(itemLead(i, today) <= 0 ? ['到了该动手的时候'] : []),
        ...(i.progress <= 0 ? ['进度是 0'] : []),
        ...(i.noted?.length ? [] : ['一笔还空着']),
      ];
      if (facts.length) out.push({ key: `untouched:${c.name}:${i.title}`, text: `${c.name}的${i.title}：${facts.join('、')}`, at: dayStart });
    }
  }
  const owing = out.length > 0;
  const opened = owing ? (extra.apps ?? []).filter((e) => e.event === 'open' && e.at >= dayStart && e.at <= now).sort((a, b) => b.at - a.at)[0] : undefined;
  if (opened) out.push({ key: 'watching', text: `欠着这些，${clock(opened.at, timeZone)} 打开了${opened.app}`, at: opened.at });
  const mine = history.filter((m) => m.role === 'user' && !m.deleted && m.text.trim()).sort((a, b) => a.createdAt - b.createdAt);
  const words = s.watch.words;
  const said = [...mine].reverse().find((m) => now - m.createdAt < 24 * HOUR && words.some((w) => m.text.includes(w)));
  if (said) {
    const w = words.find((x) => said.text.includes(x)) ?? '';
    out.push({ key: 'words', text: `说了「${snippet(said.text, w)}」`, at: said.createdAt });
  }
  const todays = mine.filter((m) => m.createdAt >= dayStart);
  const before = mine.filter((m) => m.createdAt < dayStart && m.createdAt >= dayStart - BASELINE_DAYS * 24 * HOUR);
  if (todays.length >= MIN_TODAY && before.length >= MIN_BASELINE) {
    const a = avgLen(todays);
    const b = avgLen(before);
    if (a < b * s.watch.shortRatio) out.push({ key: 'short', text: `今天回话比平时短（平均 ${Math.round(a)} 个字，平时 ${Math.round(b)} 个字）`, at: todays[MIN_TODAY - 1]!.createdAt });
  }
  const last = mine.at(-1);
  if (last && now - last.createdAt >= s.watch.awayHours * HOUR) {
    out.push({ key: 'away', text: `${Math.floor((now - last.createdAt) / HOUR)} 个小时没来找你了`, at: last.createdAt + s.watch.awayHours * HOUR });
  }
  // 昨晚：睡觉时间（中午以后的算前一天晚上）过了一个钟头，到今天起床前，还在聊、还开着 App
  const sleep = hm(extra.sleepTime);
  const wake = hm(extra.wakeTime);
  if (sleep !== null && wake !== null) {
    const from = zonedInstant(sleep >= 12 * 60 ? shiftDate(today, -1) : today, sleep, timeZone) + HOUR;
    const to = Math.min(now, zonedInstant(today, wake, timeZone));
    const late = [
      ...mine.filter((m) => m.createdAt >= from && m.createdAt < to).map((m) => ({ at: m.createdAt, what: '还在跟你聊' })),
      ...(extra.apps ?? []).filter((e) => e.event === 'open' && e.at >= from && e.at < to).map((e) => ({ at: e.at, what: `还开着${e.app}` })),
    ].sort((a, b) => b.at - a.at)[0];
    if (late) out.push({ key: 'late', text: `昨晚 ${clock(late.at, timeZone)} ${late.what}`, at: dayStart });
  }
  return out;
}

/** 聊天和主动消息里"学业"那一块的内容（只写事实；她怎么对你写在预设里） */
export function studyBlock(s: StudySnapshot, userName: string, now: number, timeZone: string, signals: StudySignal[]): string {
  const today = zonedDateKey(now, timeZone);
  const lines = [`【学业】${userName}的大目标：${s.goal || '（还没写）'}${s.stop ? `；现在这一站：${s.stop}` : ''}`];
  if (s.courses.length) {
    lines.push('每门课（App 给自己的期限比真截止早几天，领先、正在追按这个算）：');
    let pick: { course: string; item: StudySnapshot['courses'][number]['items'][number]; lead: number } | null = null;
    for (const c of s.courses) {
      const course = { id: '', name: c.name, items: c.items.map((i, k) => ({ ...i, id: String(k) })) };
      const lead = courseLead(course, today);
      const next = nextItem(course);
      const state = lead === null ? '这学期的都做完了' : lead > 0 ? `领先 ${lead} 天` : lead === 0 ? '和计划并肩' : `正在追 ${-lead} 天`;
      const nextText = next ? `；下一项 ${next.title}，真截止 ${next.due}，${next.progress ? `做了 ${Math.round(next.progress * 100)}%` : '还没动'}` : '';
      lines.push(`- ${c.name}${c.incomplete ? '（Incomplete，要补完）' : ''}：${state}${nextText}`);
      if (next && lead !== null && (!pick || lead < pick.lead)) pick = { course: c.name, item: c.items[Number(next.id)]!, lead };
    }
    if (pick) {
      const it = pick.item;
      lines.push(`今天最该做的：${pick.course} · ${it.title}${it.scope ? `（${it.scope}）` : ''}${it.first ? `；开头：${it.first}` : ''}${it.noted?.length ? `；${userName}记过：${it.noted.join(' / ')}` : ''}`);
      const c = s.courses.find((x) => x.name === pick!.course);
      lines.push(`${userName}累了也能干的（${userName}自己挑）：抄${pick.course}的卡片（${c?.cards ? `抄了 ${c.cards} 张，` : ''}下一张：${c?.cardNext ?? ''}）、把证出来的誊干净收进作品集、录新作业、读${it.title}挑最想啃的那题`);
    }
  }
  if (s.works?.length) lines.push(`${userName}最近做出来的（作品集）：${s.works.join('；')}`);
  lines.push(signals.length ? `你今天留意到的：\n${signals.map((x) => `- ${x.text}`).join('\n')}` : '你今天留意到的：没什么不对劲的');
  return lines.join('\n');
}

/** 聊天、主动消息里学业那几块的触发条件 */
export const STUDY_FLAGS = {
  study: '学业：填了学业（大目标或课）',
  'study-slacking': '学业：角色今天看出你开始摆烂了',
  'watch-owing': '学业：一起看完散场时你还欠着作业',
  'lock-morning': '学业：早上该换锁屏密码了（旧的、新的在学业页上）',
  'study-note': '学业：你刚记了一笔',
} as const;
export type StudyFlag = Exclude<keyof typeof STUDY_FLAGS, 'watch-owing' | 'lock-morning' | 'study-note'>;

/** 这一轮打开的学业触发条件 */
export function studyFlags(s: StudySnapshot | null, signals: StudySignal[]): StudyFlag[] {
  if (!s) return [];
  return signals.length ? ['study', 'study-slacking'] : ['study'];
}
