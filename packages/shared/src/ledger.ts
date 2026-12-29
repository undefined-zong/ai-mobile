import { packLorebooks } from './loreScenes.ts';
import { daysInMonth, moneyText, monthOf } from './money.ts';
import type { TaskPresetLike } from './st/task.ts';
import { shiftDate, zonedDateKey, zonedInstant } from './timezone.ts';
import type { Character, CharacterMoney } from './types/character.ts';
import type { Preset } from './types/preset.ts';
import type { SocialDay } from './types/social.ts';

/**
 * 记账（设计文档 §9.18）：角色的经济里开了"自动记账"的角色，每晚 21:00（按"环境与作息"的时区）记当天的账，
 * 参考Ta今天的节律、Ta的经济（预算、开销计划、最近的经济情况）、今天和你的聊天；可以超支、可以有剩、可以刚好，像活人一样。
 * 连了云端时云端记（App 关着也记），没连时 App 开着到点记；21:00 时 App 没开，第二天中午前打开时补记昨天的。
 * 用"经济"的 API 和"经济 · 记账"预设（用途 economy-ledger）。记下来的账算出"最近的经济情况"，放进"角色的经济"那一块。
 */

export const LEDGER_MINUTE = 21 * 60;
export const LEDGER_TIME_LABEL = '21:00';
/** 到点之后多久以内还补记（第二天中午之前） */
export const LEDGER_CATCH_UP_MS = 15 * 3_600_000;

export function ledgerDueAt(date: string, timezone: string): number {
  return zonedInstant(date, LEDGER_MINUTE, timezone);
}

/** 这个角色这一天的账的 id：手机和云端算的一样，两边不会各记一份 */
export function ledgerId(characterId: string, date: string): string {
  return `ledger:${characterId}:${date}`;
}

/** 开着经济和"自动记账"吗 */
export function ledgerEnabled(c: Pick<Character, 'money'> | null | undefined): boolean {
  return !!c?.money?.enabled && !!c.money.ledger;
}

/** 现在该记的那几天（昨天的、今天的）：过了 21:00、还在补记窗口里 */
export function dueLedgerDates(now: number, timezone: string, catchUpMs = LEDGER_CATCH_UP_MS): { date: string; dueAt: number }[] {
  const today = zonedDateKey(now, timezone);
  return [shiftDate(today, -1), today]
    .map((date) => ({ date, dueAt: ledgerDueAt(date, timezone) }))
    .filter((d) => d.dueAt <= now && now - d.dueAt < catchUpMs);
}

/** 账里的一笔 */
export interface LedgerItem {
  name: string;
  amount: number;
  note: string;
}

/** 一天的账 */
export interface LedgerEntry {
  id: string;
  characterId: string;
  date: string;
  /** 记的时候Ta用的货币 */
  unit: string;
  /** 花掉的 */
  items: LedgerItem[];
  /** 今天的进账（发生活费、工资、兼职……） */
  income: LedgerItem[];
  /** 往共同存钱罐里存的（罐子名照抄） */
  save: { jar: string; amount: number } | null;
  /** 花掉的加起来 */
  total: number;
  /** Ta记完账说的一句话 */
  note: string;
  source: 'hub' | 'device';
  model: string;
  createdAt: number;
  updatedAt: number;
}

/** "经济 · 记账"预设的输出 */
export interface LedgerDraft {
  items: LedgerItem[];
  income: LedgerItem[];
  save: { jar: string; amount: number } | null;
  note: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function amountOf(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[,，]/g, '').match(/\d+(?:\.\d+)?/)?.[0] ?? NaN) : NaN;
  return Number.isFinite(n) && n > 0 && n < 1e12 ? Math.round(n * 100) / 100 : null;
}
function itemsOf(v: unknown, max = 20): LedgerItem[] {
  const out: LedgerItem[] = [];
  for (const x of Array.isArray(v) ? v : []) {
    if (!isObj(x)) continue;
    const name = text(x.name ?? x.item, 30);
    const amount = amountOf(x.amount ?? x.cost ?? x.price);
    if (!name || amount === null) continue;
    out.push({ name, amount, note: text(x.note, 60) });
    if (out.length >= max) break;
  }
  return out;
}

export function parseLedgerDraft(value: unknown): LedgerDraft | null {
  if (!isObj(value)) return null;
  const items = itemsOf(value.items ?? value.spent ?? value.spending);
  const income = itemsOf(value.income, 6);
  const s = isObj(value.save) ? value.save : null;
  const saveAmount = s ? amountOf(s.amount) : null;
  const save = s && saveAmount ? { jar: text(s.jar ?? s.name, 30), amount: saveAmount } : null;
  if (!Array.isArray(value.items) && !items.length && !income.length && !save) return null;
  return { items, income, save, note: text(value.note, 60) };
}

export function ledgerTotal(items: LedgerItem[]): number {
  return Math.round(items.reduce((a, x) => a + x.amount, 0) * 100) / 100;
}

// —— 最近的经济情况（放进"角色的经济"）——

/** 存起来、留着备用这类不算花销 */
const SAVING = /存|储蓄|攒|备用|理财/;

/** 每个月打算花多少：开销计划里不算存起来的那几项加起来；没写开销计划时按每月进账 */
export function monthlySpendBudget(m: Pick<CharacterMoney, 'monthly' | 'spending'>): number | null {
  const sum = (m.spending ?? []).filter((x) => x.amount && !SAVING.test(x.name)).reduce((a, x) => a + (x.amount ?? 0), 0);
  return sum > 0 ? Math.round(sum * 100) / 100 : m.monthly ?? null;
}

export type LedgerVerdict = 'over' | 'even' | 'under';
export const LEDGER_VERDICT_LABEL: Record<LedgerVerdict, string> = { over: '超支', even: '刚好', under: '有剩' };

/** 一天花的和每天该花的比：超 20% 算超支，少 30% 算有剩 */
export function dayVerdict(total: number, perDay: number | null): LedgerVerdict | null {
  if (!perDay) return null;
  return total > perDay * 1.2 ? 'over' : total < perDay * 0.7 ? 'under' : 'even';
}

/** 这个月记过的那几天加起来和该花的比：多 8% 算超支，少 10% 算有剩 */
export function monthLedger(m: Pick<CharacterMoney, 'monthly' | 'spending'>, entries: Pick<LedgerEntry, 'date' | 'total'>[], today: string) {
  const month = monthOf(today);
  const days = entries.filter((e) => monthOf(e.date) === month && e.date <= today);
  const spent = Math.round(days.reduce((a, e) => a + e.total, 0) * 100) / 100;
  const budget = monthlySpendBudget(m);
  const perDay = budget ? budget / daysInMonth(today) : null;
  const expected = perDay ? Math.round(perDay * days.length * 100) / 100 : null;
  const verdict: LedgerVerdict | null = expected === null || !days.length ? null : spent > expected * 1.08 ? 'over' : spent < expected * 0.9 ? 'under' : 'even';
  return { month, days: days.length, spent, budget, perDay, expected, verdict };
}

/** 一天的账写成一行（进提示词）："11-27 花了 52 元：午饭 食堂 18 元、奶茶 15 元……（超支）" */
export function ledgerLine(e: Pick<LedgerEntry, 'date' | 'unit' | 'items' | 'total' | 'income' | 'save' | 'note'>, perDay: number | null = null): string {
  const v = dayVerdict(e.total, perDay);
  const spent = e.items.length ? `花了 ${moneyText(e.total, e.unit)}：${e.items.map((x) => `${x.name} ${moneyText(x.amount, e.unit)}`).join('、')}` : '没花钱';
  const income = e.income.length ? `；进账 ${e.income.map((x) => `${x.name} ${moneyText(x.amount, e.unit)}`).join('、')}` : '';
  const save = e.save ? `；往「${e.save.jar}」存了 ${moneyText(e.save.amount, e.unit)}` : '';
  return `${e.date.slice(5)} ${spent}${income}${save}${v ? `（${LEDGER_VERDICT_LABEL[v]}）` : ''}${e.note ? ` "${e.note}"` : ''}`;
}

/**
 * "最近的经济情况"（接在角色的经济后面）：这个月记过的几天花了多少、和该花的比超没超，最近三天的账。
 * 没开自动记账、还没有账时为空
 */
export function ledgerStatusText(name: string, m: CharacterMoney | undefined, entries: LedgerEntry[], today: string): string {
  if (!m?.enabled || !entries.length) return '';
  const unit = m.unit;
  const s = monthLedger(m, entries, today);
  const lines: string[] = [];
  if (s.days) {
    const head = `这个月记了 ${s.days} 天账，花了 ${moneyText(s.spent, unit)}`;
    if (s.expected !== null && s.budget) {
      const diff = Math.abs(Math.round((s.spent - s.expected) * 100) / 100);
      const how = s.verdict === 'over' ? `超支了（多花了 ${moneyText(diff, unit)}）` : s.verdict === 'under' ? `还有富余（少花了 ${moneyText(diff, unit)}）` : '刚刚好';
      lines.push(`${head}；照每月开销 ${moneyText(s.budget, unit)} 算，这几天该花 ${moneyText(s.expected, unit)} 左右：${how}。`);
    } else lines.push(`${head}。`);
  }
  const recent = [...entries].sort((a, b) => b.date.localeCompare(a.date)).filter((e) => e.date <= today).slice(0, 3).reverse();
  if (recent.length) lines.push(`最近几天：\n${recent.map((e) => `- ${ledgerLine(e, s.perDay)}`).join('\n')}`);
  return lines.length ? `${name}最近的经济情况：\n${lines.join('\n')}` : '';
}

// —— 云端 ——

/** 上传云端的那份（按角色）：云端每晚 21:00 按它记 */
export interface LedgerContext {
  character: Pick<Character, 'id' | 'name' | 'pronoun'> & {
    card: Pick<Character['card'], 'description' | 'personality' | 'scenario'>;
  };
  userName: string;
  timezone: string;
  enabled: boolean;
  /** Ta用的货币 */
  unit: string;
  /** 角色的经济（含最近的经济情况），手机拼好的 */
  economy: string;
  /** 共同存钱罐，手机拼好的（没有在攒的为空） */
  piggy: string;
  /** 手机上今天的节律（云端排过今天的以云端为准）；地点已经换成名字 */
  day: SocialDay | null;
  /** withUser 写的是哪一天 */
  date: string;
  /** 今天和你：聊天里说过的、一起做过的事 */
  withUser: string;
  /** 最近几天的账 */
  recent: string;
  preset: (Pick<Preset, 'sampler'> & TaskPresetLike) | null;
}

/** 记账只用角色描述、性格、场景和任务预设（预设开了"使用世界书"时带上这次的世界书） */
export function packLedgerContext(input: LedgerContext): LedgerContext {
  const { character: c, preset } = input;
  const { description, personality, scenario } = c.card;
  return {
    ...input,
    character: { id: c.id, name: c.name, pronoun: c.pronoun, card: { description, personality, scenario } },
    preset: preset ? { blocks: preset.blocks.map(({ extra: _extra, ...block }) => block), sampler: preset.sampler, worldInfoEnabled: preset.worldInfoEnabled, lorebooks: preset.lorebooks && packLorebooks(preset.lorebooks) } : null,
  };
}

/** 云端记好的账（/v1/ledger/entries） */
export interface HubLedgers {
  entries: { doneAt: number; entry: LedgerEntry }[];
  errors: { characterId: string; date: string; reason: string }[];
}
