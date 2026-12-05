import { courseLead, type Course } from './academics.ts';

/**
 * 晚上锁手机（设计文档 §9.19 第 2 条）：iPhone 的屏幕使用时间，停用时间从你定的点到起床，只留这个 App；
 * 屏幕使用时间密码是 App 出的 4 位数，你白天在设置里换上，换好就藏起来：
 * - 有课在追：锁着的时候看不到，早上她那条消息带给你（学业页也是到起床才显示）；
 * - 课都领先：想看随时在学业页看。
 * 每天出一个新的，白天把旧的换成新的（换的时候要旧的，所以白天两个都给你）。
 * 知道 Apple ID 密码就能重设屏幕使用时间密码，这把锁拦的是顺手，学业页的说明里照实写。
 */
export interface ScreenLock {
  /** 几点锁（HH:MM），你自己定；到起床时间（环境设置）解开 */
  at: string;
  /** 手机上现在设着的密码 */
  code: string;
  /** 今天要换成的新密码（date 是哪天出的）；换好了就成了 code */
  next?: { code: string; date: string };
  /** 最近一次换好的那天 */
  setOn?: string;
}

/** 4 位数，不要 1111、1234 这种好猜的 */
export function newLockCode(random: () => number = Math.random): string {
  for (;;) {
    const code = String(Math.floor(random() * 10_000)).padStart(4, '0');
    const d = [...code].map(Number);
    const same = d.every((x) => x === d[0]);
    const run = d.every((x, i) => i === 0 || x === d[i - 1]! + 1) || d.every((x, i) => i === 0 || x === d[i - 1]! - 1);
    if (!same && !run) return code;
  }
}

const hm = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** 现在是不是锁着的时候（从锁的点到起床，跨午夜也算） */
export function lockNight(at: string, wakeTime: string, nowMin: number): boolean {
  const a = hm(at);
  const w = hm(wakeTime);
  if (a === null || w === null || a === w) return false;
  return a < w ? nowMin >= a && nowMin < w : nowMin >= a || nowMin < w;
}

/** 有没有课在追（领先 < 0） */
export function anyBehind(courses: Course[], today: string): boolean {
  return courses.some((c) => (courseLead(c, today) ?? 0) < 0);
}

/**
 * 学业页上这把锁现在给你看什么：
 * - set：今天该换新的了（白天）：旧的、新的都给；
 * - open：能看（白天；或者锁着的时候课都领先）；
 * - hidden：锁着、有课在追，到起床才给。
 */
export type LockView =
  | { kind: 'set'; old: string; code: string }
  | { kind: 'open'; code: string; night: boolean }
  | { kind: 'hidden'; until: string };

export function lockView(lock: ScreenLock, opts: { today: string; nowMin: number; wakeTime: string; behind: boolean }): LockView {
  const night = lockNight(lock.at, opts.wakeTime, opts.nowMin);
  if (night) return opts.behind ? { kind: 'hidden', until: opts.wakeTime } : { kind: 'open', code: lock.code, night: true };
  if (lock.next?.date === opts.today && lock.setOn !== opts.today) return { kind: 'set', old: lock.code, code: lock.next.code };
  return { kind: 'open', code: lock.code, night: false };
}

/** 白天：今天还没换、也还没出新的时出一个（返回要存的；不用换时 null） */
export function lockNextFor(lock: ScreenLock, opts: { today: string; nowMin: number; wakeTime: string }, random?: () => number): ScreenLock | null {
  if (lockNight(lock.at, opts.wakeTime, opts.nowMin) || lock.setOn === opts.today || lock.next?.date === opts.today) return null;
  let code = newLockCode(random);
  while (code === lock.code) code = newLockCode(random);
  return { ...lock, next: { code, date: opts.today } };
}
