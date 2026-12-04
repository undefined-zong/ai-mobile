import { anniversaryTitle, nextAnniversary } from './anniversary.ts';
import { shiftDate, zonedDateKey, zonedInstant, zonedParts } from './timezone.ts';
import type { Character, ProactivePersonality, Relationship } from './types/character.ts';
import type { HHMM, ISODate } from './types/common.ts';
import type { ProactiveAgenda, ProactiveAgendaItem, ProactiveRule, ProactiveTriggerId, Touchpoint } from './types/proactive.ts';
import type { EnvironmentSettings } from './types/settings.ts';

/**
 * 每个角色一天的主动消息计划（"先排期、再触发"）。
 * 按这个角色自己的设置排：开没开、性格（频率）、允许哪些触发器、勿扰时段、允许来电（没有条数上限）；
 * 再加上全局的触发规则（开关、时段、概率）和你的作息（起床、三餐、睡觉）。
 * 同一天、同一个角色排出来的总是同一份（时间的偏移和概率都按 日期 + 角色 + 规则 算），
 * 所以 App 展示和 Worker 排期使用同一个函数、同一个时区，结果一致。
 * 纪念日那天排一次（回忆页里记的纪念日）；天气变化、运动夸夸、学习打卡由事件触发，不按时间排。
 * 跟着今天的安排（agenda，手机上传）排的两种每天都不一样：你的事开始前几分钟轻轻提一句（plan-start），
 * 她换去做下一件事之前跟你说一声（her-start）；这两种来的那一阵，附近的久坐、想你就不来了，免得挤在一起。
 */

export interface ProactivePlanInput {
  character: Pick<Character, 'id' | 'proactive'> & { relationship?: Pick<Relationship, 'anniversaries'> };
  rules: ProactiveRule[];
  env: Pick<EnvironmentSettings, 'timezone' | 'wakeTime' | 'sleepTime' | 'meals'>;
  /** 排哪一天（当天任意时刻） */
  day: Date;
  /** 按 env.timezone 排期；date 可指定跨午夜的上一天。 */
  date?: string;
  /** 这个角色记着的待跟进的事（到期时间在这一天的会排进去） */
  followups?: { id: string; content: string; dueAt: number }[];
  /** 今天的安排（节律日和 date 一样才用） */
  agenda?: ProactiveAgenda | null;
}

/** 按时间排的触发器（其余由事件触发） */
export const TIMED_TRIGGERS: ProactiveTriggerId[] = ['wake-call', 'morning', 'breakfast', 'lunch', 'dinner', 'sedentary', 'miss-you', 'bedtime', 'followup', 'anniversary', 'plan-start', 'her-start'];

/** 你的事快开始了：一天最多几条、两条至少隔多久（分钟） */
const PLAN_MAX = 5;
const PLAN_GAP = 60;
/** Ta要去做事了：一天最多几条、两段至少隔多久 */
const HER_MAX = 3;
const HER_GAP = 120;
/** 跟着安排来的那一阵（前后这么多分钟）里，久坐、想你不来 */
const AGENDA_QUIET = 60;
/** 有了跟着安排来的消息，这几种就让一让 */
const SOFT_TRIGGERS: ProactiveTriggerId[] = ['sedentary', 'miss-you'];

/** 性格决定频率：粘人的更常来，独立的只在重要时刻 */
const PERSONALITY_FACTOR: Record<ProactivePersonality, number> = { clingy: 1.2, balanced: 1, independent: 0.7 };
const PERSONALITY_LABEL: Record<ProactivePersonality, string> = { clingy: '粘人', balanced: '适中', independent: '独立' };

/** 这一次要她做什么（给写主动消息的模型看，计划页也显示这句）；{{user}} 是你的名字 */
export const PROACTIVE_HINTS: Partial<Record<ProactiveTriggerId, string>> = {
  'wake-call': '打电话叫{{user}}起床',
  morning: '跟{{user}}说早安，可以顺带提一句今天的天气',
  breakfast: '早饭时间：问问{{user}}吃早饭没有',
  lunch: '午饭时间：暗示{{user}}该吃饭了，别直接说',
  dinner: '晚饭时间："我有点饿了……你吃了吗？"这样的口吻',
  sedentary: '{{user}}可能坐了很久：拉{{user}}起来走走、喝口水',
  'miss-you': '有一阵没聊了：说想{{user}}了，或者分享身边的一件小事',
  bedtime: '过了睡觉时间：催{{user}}去睡觉',
  'plan-start': '{{user}}今天安排里的一件事快开始了：像顺口提一句那样说，不催',
  'her-start': '你要去做下一件事了：跟{{user}}说一声你要去干嘛',
};

/** 你的事快开始了：怎么提（没压力） */
function planHint(it: ProactiveAgendaItem): string {
  return `{{user}}今天安排里的「${it.title}」${hhmmOf(it.start)} 开始，快到了：像顺口提一句那样告诉{{user}}，一两句，没有压力——不催，不说"该去了""要加油""别偷懒"；可以说累了就挪一挪、少做一点也没关系`;
}

/** Ta要去做事了：怎么说 */
function herHint(it: ProactiveAgendaItem): string {
  return `你 ${hhmmOf(it.start)} 要${herWhat(it)}了：去之前跟{{user}}说一声你要去做什么，像随口报备一样，一两句；{{user}}这会儿的事对得上就顺口提一句，对不上就不提`;
}
/** "去咖啡馆画稿"：名字里已经有地点的不再写一遍 */
function herWhat(it: ProactiveAgendaItem): string {
  return it.place && !it.title.includes(it.place) ? `${it.title}（在${it.place}）` : it.title;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-11-11"：本地日期 */
export function dateKey(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "07:30" → 450 */
export function minutesOf(t: HHMM): number {
  const [h = 0, m = 0] = t.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/** 一天里的第几分钟落在 [start, end) 里（可以跨过半夜，例如 23:00–02:00） */
export function inWindow(minute: number, start: HHMM, end: HHMM): boolean {
  const s = minutesOf(start);
  const e = minutesOf(end);
  const m = ((minute % 1440) + 1440) % 1440;
  if (s === e) return false;
  return s < e ? m >= s && m < e : m >= s || m < e;
}

/** 字符串 → [0, 1) 的固定随机数（FNV-1a） */
export function hashUnit(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 4294967296;
}

/** 把时刻挪进规则的时段里（时段跨半夜时按离得近的一端） */
function clampToWindow(minute: number, rule: ProactiveRule | undefined): number {
  const w = rule?.window;
  if (!w || inWindow(minute, w.start, w.end)) return minute;
  const s = minutesOf(w.start);
  const e = minutesOf(w.end) - 1;
  const dist = (a: number, b: number) => Math.min(Math.abs(a - b), 1440 - Math.abs(a - b));
  return dist(minute, s) <= dist(minute, e) ? s : e;
}

function hhmmOf(minute: number): string {
  const m = ((minute % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

interface Draft {
  ruleId: ProactiveTriggerId;
  key: string;
  /** 从这一天 0 点算起的分钟（睡觉时间过了半夜时会超过 1440） */
  minute: number;
  action: Touchpoint['action'];
  hint: string;
  /** 跟着安排排的：是哪一项 */
  ref?: string;
}

export function planTouchpoints(input: ProactivePlanInput): Touchpoint[] {
  const { character: c, env } = input;
  const p = c.proactive;
  const timeZone = env.timezone;
  const date = input.date ?? zonedDateKey(input.day.getTime(), timeZone);
  const base = zonedInstant(date, 0, timeZone);
  const rules = new Map(input.rules.map((r) => [r.id, r]));
  const allowed = new Set(p.triggers);
  const on = (id: ProactiveTriggerId) => allowed.has(id) && rules.get(id)?.enabled === true;
  const jitter = (id: string) => hashUnit(`${date}|${c.id}|${id}|t`);
  const meal = (slot: 'breakfast' | 'lunch' | 'dinner', from: number, span: number) => {
    const w = env.meals[slot];
    const s = minutesOf(w.start);
    const len = Math.max(30, (minutesOf(w.end) - s + 1440) % 1440);
    return Math.round(s + (from + span * jitter(slot)) * len);
  };

  const wake = minutesOf(env.wakeTime);
  const sleepAt = minutesOf(env.sleepTime);
  // 睡觉时间在中午以前（例如 00:30）算这一天的夜里，也就是第二天凌晨
  const sleep = sleepAt < 720 ? sleepAt + 1440 : sleepAt;
  const drafts: Draft[] = [];
  const add = (ruleId: ProactiveTriggerId, minute: number, action: Touchpoint['action'] = 'message', hint = PROACTIVE_HINTS[ruleId] ?? '', key: string = ruleId) => {
    // 时段只管一天里的钟点：跨到第二天凌晨的保留"第二天"
    const day = Math.floor(minute / 1440) * 1440;
    drafts.push({ ruleId, key, minute: day + clampToWindow(minute - day, rules.get(ruleId)), action, hint });
  };

  if (on('wake-call') && p.allowCalls) add('wake-call', wake, 'call');
  if (on('morning')) add('morning', wake + 8 + Math.round(17 * jitter('morning')));
  if (on('breakfast')) add('breakfast', meal('breakfast', 0.35, 0.3));
  if (on('lunch')) add('lunch', meal('lunch', 0.3, 0.3));
  if (on('dinner')) add('dinner', meal('dinner', 0.3, 0.3));
  if (on('sedentary')) add('sedentary', 14 * 60 + 30 + Math.round(120 * jitter('sedentary')));
  if (on('miss-you')) add('miss-you', 20 * 60 + 30 + Math.round(90 * jitter('miss-you')));
  if (on('bedtime')) add('bedtime', sleep + 10 + Math.round(10 * jitter('bedtime')), p.allowCalls ? 'call' : 'message', p.allowCalls ? '过了睡觉时间还没睡：打电话催{{user}}睡觉' : undefined);
  if (on('followup')) {
    for (const f of input.followups ?? []) {
      if (zonedDateKey(f.dueAt, timeZone) !== date) continue;
      const parts = zonedParts(f.dueAt, timeZone);
      const minute = parts.hour * 60 + parts.minute;
      add('followup', minute, 'message', `{{user}}之前提过的事到时间了，问问结果：${f.content}`, `followup:${f.id}`);
    }
  }
  if (on('anniversary')) {
    // 纪念日当天起床后一阵子来一次；同一天有好几个时一起说（规则冷却一天）
    const titles = (c.relationship?.anniversaries ?? []).flatMap((a) => {
      const o = nextAnniversary(a, date);
      return o?.daysLeft === 0 ? [anniversaryTitle(o)] : [];
    });
    if (titles.length) add('anniversary', wake + 30 + Math.round(90 * jitter('anniversary')), 'message', `今天是${titles.join('，也是')}：记着这个日子，跟{{user}}说说`);
  }

  // 跟着今天的安排：时间每天都不一样
  const agenda = input.agenda && input.agenda.date === date ? input.agenda : null;
  const planned: Draft[] = [];
  if (agenda && on('plan-start')) {
    let last = -Infinity;
    // 吃饭有早饭、午饭、晚饭那几条，不重复
    for (const it of agenda.mine.filter((x) => x.kind !== 'meal').sort((a, b) => a.start - b.start)) {
      // 开始前 5–15 分钟（每天、每件不一样）
      const minute = it.start - 5 - Math.round(10 * jitter(`plan:${it.key}`));
      if (minute < wake || minute > sleep || minute - last < PLAN_GAP) continue;
      planned.push({ ruleId: 'plan-start', key: `plan:${it.key}`, minute, action: 'message', hint: planHint(it), ref: it.key });
      last = minute;
      if (planned.length >= PLAN_MAX) break;
    }
  }
  if (agenda && on('her-start')) {
    // 她醒着、你也醒着时开始的那几段（睡觉的不算），每天按日期挑几段，隔开一点
    const order = (it: ProactiveAgendaItem) => hashUnit(`${date}|${c.id}|her|${it.key}`);
    const pool = agenda.her.filter((x) => x.start >= wake + 40 && x.start <= sleep - 30 && !x.title.includes('睡')).sort((a, b) => order(a) - order(b));
    const picked: ProactiveAgendaItem[] = [];
    for (const it of pool) {
      if (picked.some((p) => Math.abs(p.start - it.start) < HER_GAP)) continue;
      picked.push(it);
      if (picked.length >= HER_MAX) break;
    }
    for (const it of picked) {
      const minute = it.start - 2 - Math.round(8 * jitter(`her:${it.key}`));
      // 和你那边快开始的那条挨着：并成一条说
      const near = planned.find((d) => d.ruleId === 'plan-start' && Math.abs(d.minute - minute) <= 30);
      if (near) near.hint += `；另外你自己 ${hhmmOf(it.start)} 也要${herWhat(it)}了，可以顺便说一句`;
      else planned.push({ ruleId: 'her-start', key: `her:${it.key}`, minute, action: 'message', hint: herHint(it), ref: it.key });
    }
  }
  drafts.push(...planned);

  drafts.sort((a, b) => a.minute - b.minute);
  // 没有条数上限：来几次只看打开了哪些时段和性格（粘人的每个时段几乎都来，独立的随缘）
  const factor = PERSONALITY_FACTOR[p.personality] ?? 1;
  const reason = new Map<Draft, string>();
  const lucky: { d: Draft; miss: number }[] = [];
  for (const d of drafts) {
    if (inWindow(d.minute, p.quietHours.start, p.quietHours.end) && d.ruleId !== 'wake-call') {
      reason.set(d, `勿扰时段（${p.quietHours.start}–${p.quietHours.end}）`);
      continue;
    }
    const chance = Math.min(1, (rules.get(d.ruleId)?.probability ?? 1) * factor);
    const roll = hashUnit(`${date}|${c.id}|${d.key}|p`);
    if (roll >= chance) {
      reason.set(d, `按「${PERSONALITY_LABEL[p.personality] ?? '适中'}」的频率，这个时段今天不来`);
      lucky.push({ d, miss: roll - chance });
    }
  }
  // 打开了主动消息，一天里至少来一次：都被频率抽掉时，留下差得最少的那条
  if (!drafts.some((d) => !reason.has(d)) && lucky.length) {
    reason.delete(lucky.sort((a, b) => a.miss - b.miss)[0]!.d);
  }
  // 跟着安排来的那一阵，久坐、想你让一让
  const coming = drafts.filter((d) => d.ref && !reason.has(d));
  for (const d of drafts) {
    if (reason.has(d) || !SOFT_TRIGGERS.includes(d.ruleId)) continue;
    if (coming.some((x) => Math.abs(x.minute - d.minute) < AGENDA_QUIET)) reason.set(d, '跟着今天安排来的消息就在这附近，这次不来');
  }
  return drafts.map((d): Touchpoint => {
    const skipReason = reason.get(d);
    return {
      id: `${date}:${c.id}:${d.key}`,
      createdAt: base,
      updatedAt: base,
      characterId: c.id,
      ruleId: d.ruleId,
      date,
      timezone: timeZone,
      dueAt: zonedInstant(date, d.minute, timeZone),
      action: d.action,
      hint: d.hint,
      ...(d.ref ? { ref: d.ref } : {}),
      status: skipReason ? 'skipped' : 'planned',
      ...(skipReason ? { skipReason } : {}),
    };
  });
}

/** Render the actual calendar day, including historical schedules from a different timezone. */
export function touchpointClock(t: Pick<Touchpoint, 'dueAt' | 'date'>, timeZone?: string): string {
  const d = new Date(t.dueAt);
  const p = timeZone ? zonedParts(t.dueAt, timeZone) : { hour: d.getHours(), minute: d.getMinutes() };
  const actual = timeZone ? zonedDateKey(t.dueAt, timeZone) : dateKey(d);
  const label = hhmmOf(p.hour * 60 + p.minute);
  if (actual === t.date) return label;
  if (actual === shiftDate(t.date, -1)) return `前一天 ${label}`;
  if (actual === shiftDate(t.date, 1)) return `次日 ${label}`;
  return `${actual} ${label}`;
}
