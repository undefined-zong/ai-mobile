import { anniversaryTitle, nextAnniversary } from './anniversary.ts';
import { shiftDate, zonedDateKey, zonedInstant, zonedParts } from './timezone.ts';
import type { Character, ProactivePersonality, Relationship } from './types/character.ts';
import type { HHMM, ISODate } from './types/common.ts';
import type { ProactiveAgenda, ProactiveAgendaItem, ProactiveRule, ProactiveTriggerId, Touchpoint } from './types/proactive.ts';
import type { EnvironmentSettings } from './types/settings.ts';
import type { StudySignal } from './studyWatch.ts';

/**
 * 每个角色一天的主动消息计划（"先排期、再触发"）。
 * 按这个角色自己的设置排：开没开、性格（频率）、允许哪些触发器、勿扰时段、允许来电（没有条数上限）；
 * 再加上全局的触发规则（开关、时段、概率）和你的作息（起床、三餐、睡觉）。
 * 同一天、同一个角色排出来的总是同一份（时间的偏移和概率都按 日期 + 角色 + 规则 算），
 * 所以 App 展示和 Worker 排期使用同一个函数、同一个时区，结果一致。
 * 纪念日那天排一次（回忆页里记的纪念日）；天气变化、运动夸夸、学习打卡由事件触发，不按时间排。
 * 跟着今天的安排（agenda，手机上传）排的两种每天都不一样：你的事开始前（plan-start）、她换去做下一件事之前（her-start）。
 * 提前多久、两条至少隔多久都在规则表里（lead、cooldownMin），同别的时段一样没有条数上限；
 * 计划里只写是哪一件事（时间、名字、地点），怎么说写在主动消息预设里按规则触发的块里。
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
  /** 她今天在学业上留意到的（studyWatch.ts 的 studySignals；只给今天）：有就排一条"看出你开始摆烂了" */
  study?: StudySignal[];
  /** 晚上几点锁手机（学业页设的，HH:MM）：锁之前排一条"快锁手机了" */
  lockAt?: string;
}

/** 按时间排的触发器（其余由事件触发） */
export const TIMED_TRIGGERS: ProactiveTriggerId[] = ['wake-call', 'morning', 'breakfast', 'lunch', 'dinner', 'sedentary', 'miss-you', 'bedtime', 'followup', 'anniversary', 'plan-start', 'her-start', 'study-slack', 'lock-soon'];
/** 等事件来的、已经接上了的（快捷指令报上来你打开、关掉了哪个 App，云端马上排） */
export const EVENT_TRIGGERS: ProactiveTriggerId[] = ['app-open', 'app-close', 'study-note', 'study-proof'];

/** 性格决定频率：粘人的更常来，独立的只在重要时刻 */
const PERSONALITY_FACTOR: Record<ProactivePersonality, number> = { clingy: 1.2, balanced: 1, independent: 0.7 };
const PERSONALITY_LABEL: Record<ProactivePersonality, string> = { clingy: '粘人', balanced: '适中', independent: '独立' };

/**
 * 主动消息"这一次要做的事"那一条（拼在聊天记录最后；App 里"试一试"和云端用同一句）。
 * 写明是程序的说明、你没有发新消息：Claude / Gemini 会把聊天记录后面的系统消息当成一条你发的消息，
 * 不写清楚时角色会去"接"这几句（先回个"？"，再说你发来的是奇怪的代码）
 */
export function proactiveTaskText(o: { time: string; timeZone: string; user: string; char: string; hint: string }): string {
  return `【主动消息】这一条是程序给你的说明，不是${o.user}发来的消息：${o.user}还没有来找你，没有新消息要接。现在是 ${o.time}（${o.timeZone}），由${o.char}先开口。这一次要做的事：${o.hint}。`;
}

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
};

/** 跟着今天的安排排的那一条是哪件事（只写事实；怎么说在主动消息预设里按规则触发的块里） */
function agendaHint(ruleId: ProactiveTriggerId, it: ProactiveAgendaItem): string {
  const what = [hhmmOf(it.start), it.title, it.place].filter(Boolean).join(' · ');
  return ruleId === 'plan-start' ? `{{user}}今天的安排：${what}` : `{{char}}今天的节律：${what}`;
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
  if (on('lock-soon') && input.lockAt && /^\d{1,2}:\d{2}$/.test(input.lockAt)) {
    // 起床以前的点（例如 01:30）算这一天的夜里
    const lock = minutesOf(input.lockAt);
    const at = lock <= wake ? lock + 1440 : lock;
    add('lock-soon', at - 20 - Math.round(15 * jitter('lock-soon')), p.allowCalls ? 'call' : 'message', `{{user}}的手机 ${input.lockAt} 锁`);
  }
  if (on('study-slack') && input.study?.length) {
    // 当天看出来当天来：起床后一阵子；看出来得晚（下午才说"无所谓"、晚上才发现好久没来）就在那之后半小时到一个半小时
    const dayStart = zonedInstant(date, 0, timeZone);
    const since = Math.max(...input.study.map((s) => Math.round((s.at - dayStart) / 60_000)));
    const minute = Math.max(wake + 90 + Math.round(150 * jitter('study-slack')), since + 30 + Math.round(60 * jitter('study-slack:late')));
    if (minute < sleep) add('study-slack', minute, 'message', `你今天在{{user}}的学业上留意到：${input.study.map((s) => s.text).join('；')}`);
  }
  if (on('anniversary')) {
    // 纪念日当天起床后一阵子来一次；同一天有好几个时一起说（规则冷却一天）
    const titles = (c.relationship?.anniversaries ?? []).flatMap((a) => {
      const o = nextAnniversary(a, date);
      return o?.daysLeft === 0 ? [anniversaryTitle(o)] : [];
    });
    if (titles.length) add('anniversary', wake + 30 + Math.round(90 * jitter('anniversary')), 'message', `今天是${titles.join('，也是')}：记着这个日子，跟{{user}}说说`);
  }

  // 跟着今天的安排：时间每天都不一样。提前多久（lead）、同一条规则排出来的几条至少隔多久（cooldownMin）都看规则表
  const agenda = input.agenda && input.agenda.date === date ? input.agenda : null;
  const planned: Draft[] = [];
  const fromAgenda = (ruleId: ProactiveTriggerId, list: ProactiveAgendaItem[], prefix: string) => {
    const r = rules.get(ruleId);
    if (!agenda || !r || !on(ruleId)) return;
    const [lo, hi] = r.lead ?? [0, 0];
    for (const it of list) {
      const key = `${prefix}:${it.key}`;
      const minute = it.start - lo - Math.round((hi - lo) * jitter(key));
      if (minute < wake || minute > sleep || planned.some((d) => d.ruleId === ruleId && Math.abs(d.minute - minute) < r.cooldownMin)) continue;
      planned.push({ ruleId, key, minute, action: 'message', hint: agendaHint(ruleId, it), ref: it.key });
    }
  };
  // 你那边按时间先后；吃饭有早饭、午饭、晚饭那几条规则，不重复
  if (agenda) fromAgenda('plan-start', agenda.mine.filter((x) => x.kind !== 'meal').sort((a, b) => a.start - b.start), 'plan');
  // 她那边每天按日期换着挑
  if (agenda) fromAgenda('her-start', agenda.her.slice().sort((a, b) => hashUnit(`${date}|${c.id}|her|${a.key}`) - hashUnit(`${date}|${c.id}|her|${b.key}`)), 'her');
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
