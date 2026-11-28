import { characterPronoun } from './pronouns.ts';
import type { CharacterMoney, MoneyLevel, MoneySpend } from './types/character.ts';
import type { BudgetSettings, PiggyEntry, PiggyJar } from './types/life.ts';

/**
 * 钱（设计文档 §9.18）：三件事放在一起。
 * - 你的钱和预算（人设上的 BudgetSettings）：每月能花多少、其中吃饭多少；「健康计划」排饭照它挑价位、估每顿多少钱；
 * - Ta的钱（角色上的 CharacterMoney）：Ta用什么钱、手头宽不宽裕、每月进账多少。以 AI 为设定的角色把 token 当钱
 *   （只是Ta世界里的设定，和真实的 API 用量无关）；
 * - 共同存钱罐（PiggyJar）：你和一个角色一起攒钱做一件事，你记你存的，Ta每月从自己的钱里存一点。
 * 这里是协议和写给模型看的文字；Ta怎么反应写在对话预设"钱：你怎么反应"那一块里（触发条件 money），能改。
 */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** 金额：正数，最多两位小数；不像样时为 null */
function amountOrNull(v: unknown, max = 1e12): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/[,，\s]/g, '')) : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > max) return null;
  return Math.round(n * 100) / 100;
}

// —— 金额怎么写 ——

/** 写在数字前面的符号（¥1,200）；别的写在后面（1,200 元、50,000 token） */
const PREFIX_UNITS = new Set(['¥', '￥', '$', '€', '£', '₩', '₹', 'HK$', 'NT$', 'US$', 'A$', 'C$', 'S$']);

/** 1,200 / 12.5（最多两位小数，去掉末尾的 0） */
export function amountText(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return rounded.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** ¥1,200 / 1,200 元 / 50,000 token；负数写成 -¥200 */
export function moneyText(n: number, unit: string): string {
  const u = unit.trim() || '元';
  const sign = n < 0 ? '-' : '';
  const a = amountText(Math.abs(n));
  return PREFIX_UNITS.has(u) ? `${sign}${u}${a}` : `${sign}${a} ${u}`;
}

/** 写在输入框旁边的单位（"¥" / "元" / "token"） */
export function unitLabel(unit: string): string {
  return unit.trim() || '元';
}

/** 常用的钱（点一下就填上） */
export const CURRENCY_PRESETS = ['元', '¥', '$', '€', '£', '日元', '港币'];

// —— 你的钱和预算 ——

export const DEFAULT_BUDGET: BudgetSettings = {
  enabled: false,
  currency: '元',
  monthly: null,
  food: null,
  note: '',
  inChat: true,
};

export function normalizeBudget(raw: unknown): BudgetSettings {
  if (!isObj(raw)) return { ...DEFAULT_BUDGET };
  const monthly = amountOrNull(raw.monthly);
  const food = amountOrNull(raw.food);
  return {
    enabled: raw.enabled === true,
    currency: str(raw.currency, 8) || DEFAULT_BUDGET.currency,
    monthly,
    food,
    note: str(raw.note, 300),
    inChat: raw.inChat !== false,
  };
}

/** 这个月有几天（YYYY-MM-DD 或 YYYY-MM） */
export function daysInMonth(date: string): number {
  const [y, m] = date.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** YYYY-MM */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** 每天的饭钱（每月吃饭的钱 ÷ 这个月的天数）；没填吃饭的钱时为 null */
export function dailyFood(b: Pick<BudgetSettings, 'food'>, date: string): number | null {
  return b.food ? Math.round((b.food / daysInMonth(date)) * 100) / 100 : null;
}

/**
 * 给「健康计划」的"钱和预算"那一块（没开时为空，这一块就不发）。
 * 自带的健康预设里没有这一块，也没讲钱：怎么照预算排、每顿多写 cost、要买的多写 price，都写在这一块里，健康预设不用改。
 * savedThisMonth：这个月你往共同存钱罐里存了多少（按你的钱算的那几笔），有就写上
 */
export function budgetText(name: string, b: BudgetSettings | undefined, date: string, savedThisMonth = 0): string {
  if (!b?.enabled) return '';
  const c = b.currency;
  const lines: string[] = [];
  if (b.monthly) lines.push(`${name}每个月能花 ${moneyText(b.monthly, c)}（房租这类固定开支以外的）。`);
  if (b.food) {
    const per = dailyFood(b, date);
    lines.push(`其中吃饭每月 ${moneyText(b.food, c)}，这个月平均每天 ${per ? moneyText(per, c) : '—'}（三顿饭加零食一起算）。`);
  } else if (b.monthly) lines.push('吃饭的钱没单独定：从每个月能花的里按一般人的比例估一个，别让吃饭把钱花光。');
  if (b.note) lines.push(`补充：${b.note}`);
  if (savedThisMonth > 0) lines.push(`这个月往共同存钱罐里存了 ${moneyText(savedThisMonth, c)}。`);
  if (!lines.length) return '';
  const ask = b.monthly || b.food
    ? [
        '排饭时照这个预算来：一天的饭（三顿加零食，外食和自己做的食材都算）加起来不超过每天的饭钱；外食挑价位合适的店（附近的店后面 $ 越多越贵），贵一点的偶尔一顿，就在别的顿省回来；手头紧时多自己做、带便当，少点外卖。',
        `每顿饭多写一个 "cost"：这顿大概多少钱（数字，按${unitLabel(c)}算；自己做的按这顿用掉的食材算）；要买的东西每样多写一个 "price"：大概多少钱（数字）。`,
      ]
    : [];
  return [`钱和预算（钱按${unitLabel(c)}算）：`, ...lines, ...ask].join('\n');
}

/** 聊天里"钱"那几行的你那部分（开着"让Ta知道"时） */
export function budgetChatLine(name: string, b: BudgetSettings | undefined, date: string): string {
  if (!b?.enabled || !b.inChat) return '';
  const c = b.currency;
  const bits = [b.monthly ? `每月能花 ${moneyText(b.monthly, c)}` : '', b.food ? `吃饭每月 ${moneyText(b.food, c)}（每天约 ${moneyText(dailyFood(b, date) ?? 0, c)}）` : ''].filter(Boolean);
  if (!bits.length && !b.note) return '';
  return `${name}的预算：${[bits.join('，'), b.note].filter(Boolean).join('；')}`;
}

// —— Ta的钱 ——

export const MONEY_LEVELS: Record<MoneyLevel, { label: string; desc: string; token: string }> = {
  poor: {
    label: '拮据',
    desc: '每一笔都要算：吃饭挑最便宜的（食堂、自己做、打折的、临期的），几乎不花钱玩，想要的东西多半忍着',
    token: '每一个 token 都要算：话尽量说短，能不多想就不多想，几乎不给自己花，想要的东西多半忍着',
  },
  tight: {
    label: '手头紧',
    desc: '日常够用但不宽裕：吃食堂和平价的小店，奶茶、聚餐要想一想，想买点什么得先攒',
    token: '日常够用但不宽裕：长篇大论、想得很深的事要掂量一下，想做点什么得先攒',
  },
  ordinary: {
    label: '普通',
    desc: '过得去：平时吃普通的餐厅、食堂，偶尔下一次馆子，买贵一点的东西会犹豫、比价',
    token: '过得去：平时正常说话、想事情，偶尔大方一次，花得多的事会犹豫一下',
  },
  comfortable: {
    label: '宽裕',
    desc: '手头松：常去好一点的餐厅，喜欢的东西基本不犹豫，偶尔请客',
    token: '手头松：想说就说、想多想就多想，喜欢的东西基本不犹豫，偶尔请客',
  },
  rich: {
    label: '很有钱',
    desc: '吃住都讲究：去好的餐厅、买好的东西不怎么看价格，但不一定拿钱说事',
    token: 'token 多得用不完：花起来不怎么算，但不一定拿这个说事',
  },
};
export const MONEY_LEVEL_KEYS = Object.keys(MONEY_LEVELS) as MoneyLevel[];

/** 是不是以 AI 为设定、把 token 当钱的 */
export function isTokenMoney(m: Pick<CharacterMoney, 'unit'> | undefined): boolean {
  return !!m && /^tokens?$/i.test(m.unit.trim());
}

/** 几个常见的设定，点一下就填上（之后都能改） */
export const MONEY_PRESETS: { id: string; label: string; money: Omit<CharacterMoney, 'enabled'> }[] = [
  {
    id: 'student',
    label: '普通家庭的大学生',
    money: {
      unit: '元', level: 'tight', monthly: 1800, note: '普通家庭，爸妈每个月给生活费，偶尔做做兼职；吃饭多在食堂和学校附近的平价小店',
      spending: [
        { name: '伙食', amount: 1000, note: '食堂一天三十多块，偶尔和室友出去吃一顿' },
        { name: '日用和话费', amount: 200, note: '洗护用品、话费' },
        { name: '学习', amount: 150, note: '买书、打印资料' },
        { name: '零食饮料', amount: 150, note: '奶茶一周最多两杯' },
        { name: '衣服和小玩意', amount: 150, note: '换季买一两件，看到喜欢的会犹豫很久' },
        { name: '存起来', amount: 150, note: '' },
      ],
    },
  },
  {
    id: 'worker',
    label: '刚工作的上班族',
    money: {
      unit: '元', level: 'ordinary', monthly: 6000, note: '刚工作没几年，工资交完房租还剩一些；工作日吃公司附近的快餐，周末偶尔下馆子',
      spending: [
        { name: '房租', amount: 2000, note: '和人合租一间' },
        { name: '吃饭', amount: 1600, note: '工作日快餐，周末偶尔下馆子' },
        { name: '交通和话费', amount: 400, note: '地铁通勤' },
        { name: '娱乐和爱好', amount: 600, note: '电影、游戏、和朋友聚会' },
        { name: '衣服日用', amount: 400, note: '' },
        { name: '存起来', amount: 1000, note: '' },
      ],
    },
  },
  {
    id: 'rich',
    label: '家境优渥',
    money: {
      unit: '元', level: 'rich', monthly: 30000, note: '家里条件很好，零花钱很多；习惯去好的餐厅，但对喜欢的人不拿钱说事',
      spending: [
        { name: '吃饭', amount: 8000, note: '常去好的餐厅' },
        { name: '衣服和化妆品', amount: 8000, note: '' },
        { name: '爱好', amount: 6000, note: '' },
        { name: '出行', amount: 3000, note: '打车、偶尔短途旅行' },
        { name: '请客送礼', amount: 3000, note: '' },
        { name: '存起来', amount: 2000, note: '' },
      ],
    },
  },
  {
    id: 'ai',
    label: 'AI（token 当钱）',
    money: {
      unit: 'token', level: 'ordinary', monthly: 1000000, note: 'Ta是 AI，没有实体的钱，token 就是Ta的钱：说话、想事情、学新东西都要花 token，每个月有一份额度，省下来的可以攒着',
      spending: [
        { name: '和你说话', amount: 400000, note: '最舍得花的一项' },
        { name: '深度思考', amount: 200000, note: '遇到难题时多想一会儿' },
        { name: '学新东西', amount: 150000, note: '看书、查资料' },
        { name: '整理记忆', amount: 100000, note: '把和你的事记好' },
        { name: '留着备用', amount: 150000, note: '' },
      ],
    },
  },
];

export const DEFAULT_CHARACTER_MONEY: CharacterMoney = { enabled: false, unit: '元', level: 'ordinary', monthly: null, note: '' };

export function normalizeCharacterMoney(raw: unknown): CharacterMoney {
  if (!isObj(raw)) return { ...DEFAULT_CHARACTER_MONEY, spending: [] };
  const level = levelFrom(raw.level) ?? 'ordinary';
  const by = isObj(raw.writtenBy) && typeof raw.writtenBy.model === 'string' && typeof raw.writtenBy.at === 'number' ? { model: raw.writtenBy.model, at: raw.writtenBy.at } : null;
  return {
    enabled: raw.enabled === true,
    unit: str(raw.unit, 12) || '元',
    level,
    monthly: amountOrNull(raw.monthly),
    note: str(raw.note, 300),
    spending: spendingFrom(raw.spending),
    ...(by ? { writtenBy: by } : {}),
  };
}

const LEVEL_WORDS: Record<string, MoneyLevel> = {
  poor: 'poor', tight: 'tight', ordinary: 'ordinary', comfortable: 'comfortable', rich: 'rich',
  拮据: 'poor', 贫穷: 'poor', 穷: 'poor', 手头紧: 'tight', 紧巴巴: 'tight', 普通: 'ordinary', 一般: 'ordinary', 中等: 'ordinary',
  宽裕: 'comfortable', 小康: 'comfortable', 富裕: 'rich', 很有钱: 'rich', 有钱: 'rich',
};
/** 生活水平：英文的档位名、中文的说法都认 */
function levelFrom(v: unknown): MoneyLevel | null {
  return typeof v === 'string' ? LEVEL_WORDS[v.trim().toLowerCase()] ?? LEVEL_WORDS[v.trim()] ?? null : null;
}

/** 开销计划：最多 12 项，同名的留第一个；金额不像样的记成 null（不填） */
export function spendingFrom(v: unknown): MoneySpend[] {
  const out: MoneySpend[] = [];
  const seen = new Set<string>();
  for (const x of Array.isArray(v) ? v : []) {
    const item: MoneySpend | null = typeof x === 'string' && x.trim()
      ? { name: x.trim().slice(0, 20), amount: null, note: '' }
      : isObj(x) && str(x.name ?? x.item, 20)
        ? { name: str(x.name ?? x.item, 20), amount: amountOrNull(x.amount ?? x.cost), note: str(x.note, 80) }
        : null;
    if (!item || seen.has(item.name)) continue;
    seen.add(item.name);
    out.push(item);
    if (out.length >= 12) break;
  }
  return out;
}

/** 开销计划加起来多少（填了金额的那几项） */
export function spendingTotal(list: MoneySpend[] | undefined): number {
  return Math.round((list ?? []).reduce((a, x) => a + (x.amount ?? 0), 0) * 100) / 100;
}

/** 「节律」写回来的Ta的钱（写Ta的钱 build-money）；不像样时返回 null */
export function parseMoneySpec(v: unknown): Omit<CharacterMoney, 'enabled' | 'writtenBy'> | null {
  if (!isObj(v)) return null;
  const level = levelFrom(v.level);
  const spending = spendingFrom(v.spending);
  if (!level && !spending.length) return null;
  return { unit: str(v.unit, 12) || '元', level: level ?? 'ordinary', monthly: amountOrNull(v.monthly ?? v.income), note: str(v.note, 300), spending };
}

/**
 * Ta的钱写给模型看的几行（没开时为空）：聊天里的"钱"、排Ta今天的三餐（节律）都用它
 */
export function characterMoneyText(c: { name: string; pronoun?: string; money?: CharacterMoney }): string {
  const m = c.money;
  if (!m?.enabled) return '';
  const p = characterPronoun(c);
  const lv = MONEY_LEVELS[m.level];
  const token = isTokenMoney(m);
  const lines = [
    `${c.name}的钱：${token ? `${p}是 AI，token 就是${p}的钱（这是${p}世界里的设定）` : `用${unitLabel(m.unit)}`}；生活水平：${lv.label}${m.monthly ? `，每月进账大约 ${moneyText(m.monthly, m.unit)}` : ''}。`,
    `平时：${token ? lv.token : lv.desc}。`,
  ];
  if (m.note) lines.push(`补充：${m.note}`);
  const plan = (m.spending ?? []).filter((x) => x.name);
  if (plan.length) lines.push(`每个月的钱花在哪：${plan.map((x) => `${x.name}${x.amount ? ` ${moneyText(x.amount, m.unit)}` : ''}${x.note ? `（${x.note}）` : ''}`).join('；')}`);
  return lines.join('\n');
}

// —— 共同存钱罐 ——

export function newPiggyJar(characterId: string, name: string, unit: string, now = Date.now()): PiggyJar {
  return { id: `jar-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`, characterId, name: name.trim().slice(0, 30) || '一起攒钱', target: null, unit: unit.trim() || '元', charMonthly: 0, entries: [], createdAt: now, updatedAt: now };
}

function entryFrom(v: unknown, jarUnit: string): PiggyEntry | null {
  if (!isObj(v) || typeof v.id !== 'string') return null;
  const n = typeof v.amount === 'number' && Number.isFinite(v.amount) && v.amount !== 0 ? Math.round(v.amount * 100) / 100 : null;
  if (n === null) return null;
  const month = typeof v.month === 'string' && /^\d{4}-\d{2}$/.test(v.month) ? v.month : undefined;
  return {
    id: v.id,
    who: v.who === 'char' ? 'char' : 'user',
    amount: n,
    unit: str(v.unit, 12) || jarUnit,
    note: str(v.note, 120),
    at: typeof v.at === 'number' ? v.at : 0,
    ...(month ? { month } : {}),
  };
}

export function normalizePiggyJar(raw: unknown): PiggyJar | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || typeof raw.characterId !== 'string') return null;
  const unit = str(raw.unit, 12) || '元';
  const entries = (Array.isArray(raw.entries) ? raw.entries : []).map((e) => entryFrom(e, unit)).filter((e): e is PiggyEntry => !!e).sort((a, b) => a.at - b.at);
  const created = typeof raw.createdAt === 'number' ? raw.createdAt : Date.now();
  return {
    id: raw.id,
    characterId: raw.characterId,
    name: str(raw.name, 30) || '一起攒钱',
    target: amountOrNull(raw.target),
    unit,
    charMonthly: amountOrNull(raw.charMonthly) ?? 0,
    entries,
    createdAt: created,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : created,
    ...(typeof raw.doneAt === 'number' ? { doneAt: raw.doneAt } : {}),
  };
}

/** 罐子里有多少：按罐子的钱算的总数、你和Ta各存了多少；用别的钱存的（Ta用 token 存进来的）另算 */
export interface PiggyTotals {
  total: number;
  user: number;
  char: number;
  /** 别的钱存的：单位 → 多少（不算进目标） */
  other: Record<string, { user: number; char: number }>;
  /** 目标的百分比（0–100，没有目标为 null） */
  percent: number | null;
}

export function piggyTotals(jar: PiggyJar): PiggyTotals {
  const out: PiggyTotals = { total: 0, user: 0, char: 0, other: {}, percent: null };
  for (const e of jar.entries) {
    if (e.unit === jar.unit) {
      out.total += e.amount;
      out[e.who] += e.amount;
    } else {
      const o = (out.other[e.unit] ??= { user: 0, char: 0 });
      o[e.who] += e.amount;
    }
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  out.total = round(out.total);
  out.user = round(out.user);
  out.char = round(out.char);
  if (jar.target) out.percent = Math.max(0, Math.min(100, Math.round((out.total / jar.target) * 100)));
  return out;
}

/** "另外Ta用 token 存了 50,000 token" 这样的一句（没有别的钱存的为空） */
export function piggyOtherText(t: PiggyTotals, charName: string, userName = '你'): string {
  const bits: string[] = [];
  for (const [unit, o] of Object.entries(t.other)) {
    if (o.char) bits.push(`${charName}存了 ${moneyText(o.char, unit)}`);
    if (o.user) bits.push(`${userName}存了 ${moneyText(o.user, unit)}`);
  }
  return bits.length ? `另外${bits.join('，')}（用的是别的钱，不算进目标）` : '';
}

/** 这个月你往这些罐子里存了多少（只算用 currency 存的那几笔，取出的抵掉） */
export function savedInMonth(jars: PiggyJar[], month: string, currency: string, monthOfAt: (at: number) => string): number {
  let sum = 0;
  for (const j of jars) for (const e of j.entries) if (e.who === 'user' && e.unit === currency && monthOfAt(e.at) === month) sum += e.amount;
  return Math.max(0, Math.round(sum * 100) / 100);
}

/**
 * Ta每月自动存的那几笔：从罐子建好的那个月起，到这个月，每个月一笔（已经存过的月份跳过，最多补 12 个月）。
 * 返回要加的（不改 jar）；charUnit 是Ta的钱（没开Ta的钱时用罐子的）；atOf 给那个月记在什么时候
 */
export function dueMonthlyDeposits(jar: PiggyJar, nowMonth: string, createdMonth: string, charUnit: string, atOf: (month: string) => number): PiggyEntry[] {
  if (!jar.charMonthly || jar.doneAt) return [];
  const have = new Set(jar.entries.filter((e) => e.who === 'char' && e.month).map((e) => e.month));
  const out: PiggyEntry[] = [];
  let [y, m] = nowMonth.split('-').map(Number) as [number, number];
  for (let i = 0; i < 12; i++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key < createdMonth) break;
    if (!have.has(key)) out.push({ id: `auto-${jar.id}-${key}`, who: 'char', amount: jar.charMonthly, unit: charUnit, note: '每月自动存的', at: atOf(key), month: key });
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  return out.reverse();
}

/** 聊天里"共同存钱罐"那几行（没有在攒的罐子时为空） */
export function piggyLines(jars: PiggyJar[], charName: string, userName: string, now: number): string {
  const open = jars.filter((j) => !j.doneAt);
  if (!open.length) return '';
  const rows = open.slice(0, 4).map((j) => {
    const t = piggyTotals(j);
    const goal = j.target ? `${moneyText(t.total, j.unit)} / ${moneyText(j.target, j.unit)}（${t.percent}%）` : `已经攒了 ${moneyText(t.total, j.unit)}`;
    const split = `${userName}存了 ${moneyText(t.user, j.unit)}，${charName}存了 ${moneyText(t.char, j.unit)}`;
    const other = piggyOtherText(t, charName, userName);
    const last = [...j.entries].reverse().find((e) => e.who === 'user');
    const recent = last && now - last.at < 3 * 86_400_000 ? `；${userName}最近一笔：${last.amount > 0 ? '存了' : '取出'} ${moneyText(Math.abs(last.amount), last.unit)}${last.note ? `（${last.note}）` : ''}` : '';
    const monthly = j.charMonthly ? `；${charName}每月自动存一点` : '';
    return `- 「${j.name}」：${goal}，${split}${other ? `；${other}` : ''}${monthly}${recent}`;
  });
  return [`共同存钱罐（${userName}和${charName}一起攒的）：`, ...rows].join('\n');
}
