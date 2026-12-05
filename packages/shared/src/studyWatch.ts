import { courseLead, itemLead, nextItem, type Academics } from './academics.ts';
import { cardSuggestion } from './studyCards.ts';
import type { AppEvent } from './appUse.ts';
import { shiftDate, zonedDateKey, zonedInstant, zonedParts } from './timezone.ts';

/**
 * 角色看出你开始摆烂（设计文档 §9.19 第 5 条）：手机和云端用同一套算法。
 * 从学业页（哪门在追、哪项到了该动手的时候还没动）、App 里记着的学业功夫（陪伴学习、学业页上动过的）和聊天（一整天没来）里看，
 * 当天看出来当天算，第一天和第五天一样，没有分档。
 * 这里只写看到的事实；她拿这些怎么对你，写在预设里（"学业"那几块，触发条件 study、study-slacking，主动消息的 study-slack 规则）。
 */

/** 角色怎么看出你开始摆烂（学业页 → AI 设置里改） */
export interface StudyWatchSettings {
  /** 起床后几个小时，学业上还一样都没动就记（studyMoves 里的一样都算动了） */
  stillHours: number;
  /** 多少小时没来找她，算"一整天没来" */
  awayHours: number;
}

export const DEFAULT_STUDY_WATCH: StudyWatchSettings = {
  stillHours: 3,
  awayHours: 24,
};

export const STUDY_WATCH_LIMITS = {
  stillHours: { min: 1, max: 12 },
  awayHours: { min: 6, max: 96 },
} as const;

/** 存档里的设置收成能用的 */
export function studyWatchSettings(v: Partial<StudyWatchSettings> | null | undefined): StudyWatchSettings {
  const d = DEFAULT_STUDY_WATCH;
  const num = (x: unknown, lim: { min: number; max: number }, fallback: number) => {
    const n = typeof x === 'number' ? x : typeof x === 'string' ? Number(x) : NaN;
    return Number.isFinite(n) ? Math.min(lim.max, Math.max(lim.min, n)) : fallback;
  };
  return {
    stillHours: Math.round(num(v?.stillHours, STUDY_WATCH_LIMITS.stillHours, d.stillHours)),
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
  /** 昨天、今天学业上动过的（studyMoves）；以前上传的没有，那时第 5 条先不看 */
  moved?: StudyMove[];
}

/**
 * 学业上动过的一样，App 里真记着的才算：
 * - 陪伴学习专注满 STUDY_SESSION_MIN 分钟（聊天里的学习卡：几分钟、勾掉几件、约定做到没有、中途离开几次）；
 * - 学业页：进度往前推、做完一项、记一笔、抄一张卡片、挑了最想啃的题、录了新作业、作品集多了一篇；
 * - 日程计划上勾掉的一项（日程是从 Canvas、邮箱里读出来排的）。
 * 一起看书不算（读的可能是小说）。
 */
export interface StudyMove {
  /** 哪天（YYYY-MM-DD）；有 at 时按 at 算 */
  date: string;
  at?: number;
  what: string;
}

/** 陪伴学习专注满几分钟才算动了 */
export const STUDY_SESSION_MIN = 10;

/** 学业页上动过的（date 不早于 since 的） */
export function academicsMoves(a: Academics, since: string): StudyMove[] {
  const out: StudyMove[] = [];
  for (const c of a.courses) {
    for (const i of c.items) for (const n of i.notes ?? []) if (n.date >= since) out.push({ date: n.date, at: n.at, what: `给${c.name} · ${i.title}记了一笔` });
    for (const k of c.cards ?? []) if (k.date >= since) out.push({ date: k.date, at: k.at, what: `抄了${c.name}的卡片「${k.title}」` });
  }
  for (const d of a.days ?? []) if (d.date >= since) out.push({ date: d.date, ...(d.at ? { at: d.at } : {}), what: d.did });
  for (const p of a.proofs) if (p.date >= since) out.push({ date: p.date, what: `作品集多了一篇：${p.title}` });
  return out;
}

/** 学业页还什么都没填时为 null（聊天里不发这一块）；moved 是昨天、今天学业上动过的（studyMoves） */
export function studySnapshot(a: Academics | null | undefined, moved?: StudyMove[]): StudySnapshot | null {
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
    ...(moved ? { moved: [...moved].sort((x, y) => (x.at ?? 0) - (y.at ?? 0)).slice(-40) } : {}),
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
/** 算信号时另外知道的：快捷指令报上来的打开 / 关掉 App（第 1 条），你几点睡、几点起（看起床后动没动、昨晚熬没熬夜） */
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
/** 今天动过的（有几点的按几点算哪天） */
const movedToday = (s: StudySnapshot, today: string, timeZone: string) => (s.moved ?? []).filter((m) => (m.at ? zonedDateKey(m.at, timeZone) : m.date) === today);

/**
 * 她今天留意到的（没有就是空的）：
 * - 哪门课在追（学业页上的"正在追几天"）；
 * - 每一项还挂着的：到了该动手的时候（领先 ≤ 0）、进度是 0，有一样就记；
 * - 欠着这些，今天还打开了 B 站、游戏这类 App（快捷指令报上来的）；
 * - 起床满几个小时（设置里的小时数），学业上还一样都没动：陪伴学习、学业页上的进度、做完、记一笔、卡片、挑题、录作业、作品集、日程上勾掉的，有一样就算动了；
 *   嘴上在拖、在推、在敷衍，交给角色读聊天、对照"今天手上动过的"自己认；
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
      // 两样里有一样就记：到了该动手的时候、进度是 0（记一笔是给你用的，和这里无关）
      if (i.done) continue;
      const facts = [
        ...(itemLead(i, today) <= 0 ? ['到了该动手的时候'] : []),
        ...(i.progress <= 0 ? ['进度是 0'] : []),
      ];
      if (facts.length) out.push({ key: `untouched:${c.name}:${i.title}`, text: `${c.name}的${i.title}：${facts.join('、')}`, at: dayStart });
    }
  }
  const owing = out.length > 0;
  const opened = owing ? (extra.apps ?? []).filter((e) => e.event === 'open' && e.at >= dayStart && e.at <= now).sort((a, b) => b.at - a.at)[0] : undefined;
  if (opened) out.push({ key: 'watching', text: `欠着这些，${clock(opened.at, timeZone)} 打开了${opened.app}`, at: opened.at });
  const mine = history.filter((m) => m.role === 'user' && !m.deleted && m.text.trim()).sort((a, b) => a.createdAt - b.createdAt);
  // 起床满几个小时，学业上还一样都没动（嘴上在拖、在推、在敷衍读懂意思才认得出，交给角色读聊天，见预设"学业"那几块）
  const wakeMin = hm(extra.wakeTime);
  if (s.moved && wakeMin !== null) {
    const due = zonedInstant(today, wakeMin, timeZone) + s.watch.stillHours * HOUR;
    const talked = mine.filter((m) => m.createdAt >= dayStart).length;
    if (now >= due && !movedToday(s, today, timeZone).length) {
      out.push({ key: 'still', text: `起床 ${s.watch.stillHours} 个小时了，今天学业上一样都还空着（陪伴学习、进度、做完、记一笔、卡片、挑题、录作业、作品集、日程上勾掉的都是 0）${talked ? `，今天跟你聊了 ${talked} 条` : ''}`, at: due });
    }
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
  if (s.moved) {
    const done = movedToday(s, today, timeZone);
    lines.push(done.length ? `${userName}今天手上动过的（App 里记着的）：\n${done.map((m) => `- ${m.at ? `${clock(m.at, timeZone)} ` : ''}${m.what}`).join('\n')}` : `${userName}今天手上动过的（App 里记着的）：还空着`);
  }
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
