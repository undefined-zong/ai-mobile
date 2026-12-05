import { courseLead, type Course } from './academics.ts';

/**
 * 晚上锁手机（设计文档 §9.19 第 2 条）：iPhone 的屏幕使用时间，停用时间从你定的点到起床，只留这个 App；
 * 屏幕使用时间密码是 App 出的 4 位数，你设上就收起来，点哪儿都看不到：
 * - 每天早上起床后几个小时里换一个新的（换要输旧的，所以那会儿旧的、新的都给你），换好或者过了点就收起来；
 * - 锁着的时候：有课在追看不到；课都领先能看。
 * 白天不给看、"不锁了"也不给：不然锁前点一下就拿到了。改几点锁也要输密码，所以等早上换密码时一起改。
 * 换的时候新密码你是看得到的，知道 Apple ID 密码也能重设屏幕使用时间密码：这把锁拦的是半夜顺手，学业页的说明里照实写。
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
  /** 改过的几点锁：要在 iPhone 设置里输密码才改得了，等早上换密码时一起换上 */
  nextAt?: string;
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

/** 早上换密码那一阵：起床后 4 小时；离锁不到 3 小时就提前收（作息很短时至少留 1 小时） */
export const LOCK_REVEAL_MIN = 240;
const LOCK_GAP_MIN = 180;

const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** 现在是不是早上换密码那一阵（until：到几点收） */
export function lockWindow(at: string, wakeTime: string, nowMin: number): { open: boolean; until: string } {
  const a = hm(at);
  const w = hm(wakeTime);
  if (a === null || w === null || a === w) return { open: false, until: wakeTime };
  const day = (a - w + 1440) % 1440;
  const len = Math.min(LOCK_REVEAL_MIN, day - LOCK_GAP_MIN) > 0 ? Math.min(LOCK_REVEAL_MIN, day - LOCK_GAP_MIN) : Math.min(60, day);
  return { open: (nowMin - w + 1440) % 1440 < len, until: fmt((w + len) % 1440) };
}

/**
 * 学业页上这把锁现在给你看什么：
 * - set：早上那一阵、今天还没换：旧的、新的都给，until 前换好；
 * - open：锁着、课都领先：能看；
 * - hidden：锁着、有课在追：到起床才换新的；
 * - sealed：其余时候（白天换好了，或者过了早上那一阵）：收着，明早 from 起再给。
 */
export type LockView =
  | { kind: 'set'; old: string; code: string; until: string }
  | { kind: 'open'; code: string }
  | { kind: 'hidden'; until: string }
  | { kind: 'sealed'; changed: boolean; from: string };

export function lockView(lock: ScreenLock, opts: { today: string; nowMin: number; wakeTime: string; behind: boolean }): LockView {
  if (lockNight(lock.at, opts.wakeTime, opts.nowMin)) return opts.behind ? { kind: 'hidden', until: opts.wakeTime } : { kind: 'open', code: lock.code };
  const win = lockWindow(lock.at, opts.wakeTime, opts.nowMin);
  if (win.open && lock.next?.date === opts.today && lock.setOn !== opts.today) return { kind: 'set', old: lock.code, code: lock.next.code, until: win.until };
  return { kind: 'sealed', changed: lock.setOn === opts.today, from: opts.wakeTime };
}

/** 早上那一阵：今天还没换、也还没出新的时出一个（返回要存的；不用换时 null） */
export function lockNextFor(lock: ScreenLock, opts: { today: string; nowMin: number; wakeTime: string }, random?: () => number): ScreenLock | null {
  if (!lockWindow(lock.at, opts.wakeTime, opts.nowMin).open || lock.setOn === opts.today || lock.next?.date === opts.today) return null;
  let code = newLockCode(random);
  while (code === lock.code) code = newLockCode(random);
  return { ...lock, next: { code, date: opts.today } };
}
