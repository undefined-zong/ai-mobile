import { SCENES, WORLD_ACTIVITY_SCENES, type SceneId } from './scenes.ts';
import type { LocationActivity, LocationArea, MapLocation, MapShape, World } from './locations.ts';
import type { DayOutfit, OutfitItem, OutfitKind, RhythmDay, RhythmMeals, RhythmPerson, RhythmSettings, RhythmSlot, RhythmTemplate } from './types/rhythm.ts';
import { shiftDate, zonedDateKey, zonedParts } from './timezone.ts';
import type { MealSlot } from './types/activity.ts';
import { parseTownBuild, parseTownLook, type TownBuild, type TownLook } from './town.ts';
import { BACKGROUND_KINDS, backdropKindFor, type BackdropKey } from './backgrounds.ts';

/**
 * 节律的算法部分（设计文档 §9 开头）：节律日、作息检查和兜底、读「节律」写回来的 JSON、把"建世界"的结果排成一张小地图。
 * 提示词在节律预设里（apps/web/src/presets/rhythm.json），这里只有协议和算法。
 */

/** 节律日从凌晨 4 点算起：4 点前还算前一天（熬夜到两点，她的"今天"还没过完） */
export const RHYTHM_DAY_START_HOUR = 4;

const pad = (n: number) => String(n).padStart(2, '0');

/** 用日历日期判断 4 点边界，夏令时切换日也不会提前或推迟一小时。 */
export function rhythmDate(now: Date, timeZone?: string): string {
  const date = timeZone ? zonedDateKey(now.getTime(), timeZone)
    : `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const hour = timeZone ? zonedParts(now.getTime(), timeZone).hour : now.getHours();
  return hour < RHYTHM_DAY_START_HOUR ? shiftDate(date, -1) : date;
}

/** "07:30" → 450；"24:00" → 1440；写错了返回 null */
export function toMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2})[:：](\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (min > 59 || h > 24 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

export function toHHMM(min: number): string {
  const m = Math.max(0, Math.min(1440, Math.round(min)));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** 作息里此刻那一段（按你的时间） */
export function slotIn<T extends { from: string; to: string }>(schedule: T[], now: Date): T | undefined {
  const t = now.getHours() * 60 + now.getMinutes();
  return schedule.find((s) => (toMinutes(s.from) ?? 0) <= t && t < (toMinutes(s.to) ?? 0)) ?? schedule.at(-1);
}

/** 吃饭的说法（"吃午饭""食堂吃饭""吃夜宵""用餐""晚酌""吃烤鱼"……）；"做饭""饭后散步"这类不算在吃 */
const EATING = /吃(?!力|惊|亏|苦|醋|透|准|不消)|(?:早|午|中|晚)(?:饭|餐|膳)|用餐|就餐|进餐|聚餐|用膳|进食|享用|品尝|晚宴|宴席|酌|喝(?:一)?杯|喝酒|饮酒|夜宵|宵夜|下午茶|早茶|食堂|觅食/;
const NOT_EATING = /做饭|煮饭|买饭|备餐|饭后|餐后/;

/**
 * 作息里这一段是不是在吃饭：是的话返回哪一顿，不是返回 null（一起吃饭时，她正在吃饭才能"共同吃饭"）。
 * 写了哪顿的按写的；只写了"吃饭"的按这一段开始的时间算（10:30 前早饭、15:30 前午饭、21:00 前晚饭，再晚是夜宵）
 */
export function mealOfStatus(status: string, from?: string): MealSlot | null {
  const s = status.trim();
  if (!s || NOT_EATING.test(s) || !EATING.test(s)) return null;
  if (/早(?:饭|餐|茶)/.test(s)) return 'breakfast';
  if (/(?:午|中)(?:饭|餐)/.test(s)) return 'lunch';
  if (/晚(?:饭|餐|膳|宴|酌)/.test(s)) return 'dinner';
  if (/夜宵|宵夜|下午茶/.test(s)) return 'snack';
  const m = from ? toMinutes(from) : null;
  if (m === null) return 'lunch';
  return m < 630 ? 'breakfast' : m < 930 ? 'lunch' : m < 1260 ? 'dinner' : 'snack';
}

/** 这个场景该穿哪一套：运动穿运动的，哄睡、心跳穿睡衣，约会穿约会装（没有就日常），其余日常 */
export function outfitKindFor(sceneId: string | null | undefined): OutfitKind {
  if (sceneId === 'exercise') return 'sport';
  if (sceneId === 'sleep' || sceneId === 'heart') return 'sleep';
  if (sceneId === 'date') return 'date';
  return 'daily';
}

export function outfitOfDay(day: Pick<RhythmDay, 'outfits'> | null | undefined, sceneId: string | null | undefined): DayOutfit | undefined {
  if (!day) return undefined;
  const kind = outfitKindFor(sceneId);
  return day.outfits[kind] ?? day.outfits.daily;
}

// —— 模板 ——

let idSeq = 0;
function outfitId(): string {
  idSeq += 1;
  return `outfit-${Date.now().toString(36)}-${idSeq}`;
}

/** 演示角色：从她的世界（作息表、三餐、手头的事、衣柜）得到模板 */
export function templateFromWorld(world: World): RhythmTemplate {
  return {
    schedule: world.schedule.map((s) => ({ ...s })),
    meals: { ...world.life.meals },
    wardrobe: (world.life.wardrobe ?? []).map((o, i) => ({ ...o, id: `template:${world.id}:${i}` })),
    task: world.life.studyTask,
  };
}

/** 每种用途挑第一套（固定的时候用这几套） */
export function defaultOutfits(wardrobe: OutfitItem[]): Partial<Record<OutfitKind, DayOutfit>> {
  const out: Partial<Record<OutfitKind, DayOutfit>> = {};
  for (const o of wardrobe) out[o.kind] ??= { name: o.name, tags: o.tags };
  return out;
}

/** 按模板过一天（固定，或者「节律」没接通时） */
export function dayFromTemplate(characterId: string, date: string, template: RhythmTemplate): RhythmDay {
  return {
    characterId,
    date,
    schedule: template.schedule.map((s) => ({ ...s })),
    meals: { ...template.meals },
    outfits: defaultOutfits(template.wardrobe),
    task: template.task,
    events: [],
    source: 'template',
    at: Date.now(),
  };
}

// —— 检查和兜底：作息要盖满一整天、不重叠，地点都在她的世界里，固定的事没被挪 ——

interface Span {
  from: number;
  to: number;
  locationId: string;
  status: string;
  fixed?: boolean;
}

/** 模板在 [from, to) 里的那几段（切到这个范围） */
function templateSpans(template: RhythmTemplate, from: number, to: number): Span[] {
  const out: Span[] = [];
  for (const s of template.schedule) {
    const a = toMinutes(s.from);
    const b = toMinutes(s.to);
    if (a === null || b === null) continue;
    const lo = Math.max(a, from);
    const hi = Math.min(b, to);
    if (hi > lo) out.push({ from: lo, to: hi, locationId: s.locationId, status: s.status, ...(s.fixed ? { fixed: true } : {}) });
  }
  return out;
}

export interface ScheduleCheck {
  schedule: RhythmSlot[];
  fixes: string[];
}

/**
 * 检查「节律」排的作息，不合格的部分用模板补：
 * - 时间写错、开始不早于结束的段去掉；
 * - 地点不在她的世界里：能按名字认出来就换成那个地点，认不出就用模板这个时间的地点；
 * - 模板里标了"固定"的事原样放回去（排的东西和它重叠的部分让出来）；
 * - 和前一段重叠的部分去掉；空着的时间用模板补上；
 * - 相邻两段一模一样的合成一段。
 */
export function checkSchedule(raw: RhythmSlot[], ctx: { template: RhythmTemplate; resolve(ref: string): string | null }): ScheduleCheck {
  const fixes: string[] = [];
  const spans: Span[] = [];
  for (const s of raw) {
    const a = toMinutes(s.from);
    const b = toMinutes(s.to);
    if (a === null || b === null || b <= a) {
      fixes.push(`去掉了写错的时间 ${s.from}–${s.to}`);
      continue;
    }
    let loc = ctx.resolve(s.locationId);
    if (!loc) {
      const t = templateSpans(ctx.template, a, a + 1)[0];
      loc = t?.locationId ?? ctx.template.schedule[0]?.locationId ?? '';
      fixes.push(`"${s.locationId}"不在Ta的世界里，${s.from}–${s.to} 改在模板的地点`);
    }
    if (!loc) continue;
    spans.push({ from: a, to: b, locationId: loc, status: s.status.trim() || '自己的事' });
  }
  spans.sort((x, y) => x.from - y.from);

  // 固定的事：按模板放回去
  const fixed = templateSpans(ctx.template, 0, 1440).filter((s) => s.fixed);
  let merged: Span[] = spans;
  for (const f of fixed) {
    const moved = !merged.some((s) => s.from === f.from && s.to === f.to && s.locationId === f.locationId);
    if (moved) fixes.push(`固定的事"${f.status}"（${toHHMM(f.from)}–${toHHMM(f.to)}）放回原处`);
    const next: Span[] = [];
    for (const s of merged) {
      if (s.to <= f.from || s.from >= f.to) next.push(s);
      else {
        if (s.from < f.from) next.push({ ...s, to: f.from });
        if (s.to > f.to) next.push({ ...s, from: f.to });
      }
    }
    next.push({ ...f });
    merged = next.sort((x, y) => x.from - y.from);
  }

  // 去重叠、补空当
  const out: Span[] = [];
  let cursor = 0;
  let overlapped = false;
  for (const s of merged) {
    let from = s.from;
    if (from < cursor) {
      overlapped = true;
      from = cursor;
    }
    if (s.to <= from) continue;
    if (from > cursor) {
      out.push(...templateSpans(ctx.template, cursor, from));
      fixes.push(`空着的 ${toHHMM(cursor)}–${toHHMM(from)} 按模板补上`);
    }
    out.push({ ...s, from });
    cursor = s.to;
  }
  if (cursor < 1440) {
    out.push(...templateSpans(ctx.template, cursor, 1440));
    if (merged.length) fixes.push(`空着的 ${toHHMM(cursor)}–24:00 按模板补上`);
  }
  if (overlapped) fixes.push('重叠的时间段去掉了后一段重叠的部分');

  // 模板自己也可能没盖满：还空着的时间放在第一个地点
  const filled: Span[] = [];
  cursor = 0;
  for (const s of out.sort((x, y) => x.from - y.from)) {
    if (s.from > cursor) filled.push({ from: cursor, to: s.from, locationId: s.locationId, status: '自己的事' });
    if (s.to > Math.max(cursor, s.from)) filled.push({ ...s, from: Math.max(cursor, s.from) });
    cursor = Math.max(cursor, s.to);
  }
  if (cursor < 1440 && filled.length) filled.push({ ...(filled.at(-1) as Span), from: cursor, to: 1440 });

  const schedule: RhythmSlot[] = [];
  for (const s of filled) {
    const prev = schedule.at(-1);
    if (prev && prev.locationId === s.locationId && prev.status === s.status && !!prev.fixed === !!s.fixed && prev.to === toHHMM(s.from)) {
      prev.to = toHHMM(s.to);
      continue;
    }
    schedule.push({ from: toHHMM(s.from), to: toHHMM(s.to), locationId: s.locationId, status: s.status, ...(s.fixed ? { fixed: true } : {}) });
  }
  return { schedule, fixes: [...new Set(fixes)] };
}

// —— 最近几天重复了什么：排今天时告诉「节律」，免得天天照抄同一件事（模板里那句"手头的事"一抄一个月） ——

/** 比较用：去掉空白和标点，英文转小写 */
function plainText(s: string): string {
  return s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
}

function bigrams(s: string): Set<string> {
  const t = plainText(s);
  const out = new Set<string>();
  if (t.length === 1) out.add(t);
  for (let i = 0; i < t.length - 1; i++) out.add(t.slice(i, i + 2));
  return out;
}

/**
 * 两句说的是不是同一件事："刻木牌""继续刻木牌""刻木牌（第二块）"算一件，"刻木牌""给木牌上漆"不算。
 * 按相邻两个字比：短的那句六成以上的两字词在长的那句里
 */
export function sameThing(a: string, b: string): boolean {
  const x = bigrams(a);
  const y = bigrams(b);
  if (!x.size || !y.size) return false;
  let n = 0;
  for (const g of x) if (y.has(g)) n += 1;
  return n / Math.min(x.size, y.size) >= 0.6;
}

export interface RhythmRepeat {
  /** task 手头的事 / status 作息里的事 / event 小事 */
  kind: 'task' | 'status' | 'event';
  /** 最近一次的说法 */
  text: string;
  /** 最近排过的几天里有几天 */
  days: number;
  /** 从最近排过的那天往前，日子挨着、连着几天都是它 */
  streak: number;
}

/** 作息里本来每天都有的：睡觉、吃饭、程序补的空当；这些天天一样是正常的 */
function routineSlot(s: RhythmSlot): boolean {
  return !!s.fixed || /睡/.test(s.status) || mealOfStatus(s.status, s.from) !== null || /^(?:忙)?自己的事$/.test(s.status.trim());
}

/**
 * 最近几天（从近到远）里重复的：手头的事、小事两天以上，作息里同一件事三天以上
 * （睡觉、吃饭、标了固定的事、模板里固定的事不算）。按出现的天数从多到少。
 */
export function rhythmRepeats(recent: RhythmDay[], template?: Pick<RhythmTemplate, 'schedule'> | null): RhythmRepeat[] {
  const fixed = (template?.schedule ?? []).filter((s) => s.fixed).map((s) => s.status);
  const perDay: Record<RhythmRepeat['kind'], string[][]> = {
    task: recent.map((d) => (d.task?.trim() ? [d.task.trim()] : [])),
    status: recent.map((d) => d.schedule.filter((s) => !routineSlot(s) && !fixed.some((f) => sameThing(f, s.status))).map((s) => s.status.trim())),
    event: recent.map((d) => (d.events ?? []).map((e) => e.trim()).filter(Boolean)),
  };
  const min: Record<RhythmRepeat['kind'], number> = { task: 2, status: 3, event: 2 };
  const out: RhythmRepeat[] = [];
  for (const kind of ['task', 'status', 'event'] as const) {
    const groups: { text: string; days: Set<number> }[] = [];
    perDay[kind].forEach((items, i) => {
      for (const item of items) {
        const g = groups.find((x) => sameThing(x.text, item));
        if (g) g.days.add(i);
        else groups.push({ text: item, days: new Set([i]) });
      }
    });
    for (const g of groups) {
      if (g.days.size < min[kind]) continue;
      let streak = 0;
      while (g.days.has(streak) && (streak === 0 || recent[streak]!.date === shiftDate(recent[streak - 1]!.date, -1))) streak += 1;
      out.push({ kind, text: g.text, days: g.days.size, streak });
    }
  }
  return out.sort((a, b) => b.days - a.days);
}

// —— 读「节律」写回来的 JSON ——

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const KINDS: OutfitKind[] = ['daily', 'sport', 'sleep', 'date'];

/** 模型写的一串作息（排今天、平行时空里改日程都是这个写法）：at / location / place 都认 */
export function slotsFrom(v: unknown): RhythmSlot[] {
  if (!Array.isArray(v)) return [];
  return v.filter(isObj).map((s) => ({
    from: str(s.from),
    to: str(s.to),
    locationId: str(s.at ?? s.location ?? s.locationId ?? s.place),
    status: str(s.status ?? s.doing ?? s.what),
    ...(s.fixed === true ? { fixed: true } : {}),
  }));
}

function mealsFrom(v: unknown): Partial<RhythmMeals> {
  if (!isObj(v)) return {};
  const out: Partial<RhythmMeals> = {};
  for (const k of ['breakfast', 'lunch', 'dinner'] as const) if (str(v[k])) out[k] = str(v[k]);
  return out;
}

function outfitFrom(v: unknown): DayOutfit | null {
  if (!isObj(v)) return null;
  const name = str(v.name);
  const tags = str(v.tags).replace(/[\r\n]+/g, ', ');
  return name || tags ? { name: name || tags.split(',')[0]?.trim() || '一套衣服', tags } : null;
}

export interface PlanDayOutput {
  schedule: RhythmSlot[];
  meals: Partial<RhythmMeals>;
  outfits: Partial<Record<OutfitKind, DayOutfit>>;
  task: string;
  events: string[];
}

/** Both the PWA and Worker apply the same variation switches and validation. */
export function rhythmDayFromPlan(input: {
  characterId: string; date: string; template: RhythmTemplate; settings: RhythmSettings;
  locations: MapLocation[]; output: PlanDayOutput; model: string; at: number;
}): RhythmDay {
  const { characterId, date, template, settings, output: out } = input;
  const vary = settings.mode === 'daily' ? settings.vary : { schedule: false, meals: false, outfits: false };
  const base = dayFromTemplate(characterId, date, template);
  const fixes: string[] = [];
  let schedule = base.schedule;
  if (vary.schedule && out.schedule.length) {
    const checked = checkSchedule(out.schedule, { template, resolve: locationResolver(input.locations, characterId) });
    schedule = checked.schedule;
    fixes.push(...checked.fixes);
  } else if (vary.schedule) fixes.push('没有排作息，按模板');
  const outfits = { ...base.outfits };
  if (vary.outfits) {
    for (const [kind, o] of Object.entries(out.outfits) as [OutfitKind, DayOutfit][]) if (o?.tags) outfits[kind] = o;
    if (settings.outfitMode === 'pick') {
      const fallback = defaultOutfits(template.wardrobe);
      for (const kind of Object.keys(outfits) as OutfitKind[]) {
        const o = outfits[kind];
        if (o && template.wardrobe.length && !template.wardrobe.some((w) => w.name === o.name || w.tags === o.tags)) {
          fixes.push(`"${o.name}"不在衣柜里，换成衣柜里的`);
          if (fallback[kind]) outfits[kind] = fallback[kind];
          else delete outfits[kind];
        }
      }
    }
  }
  return { characterId, date, schedule, meals: vary.meals ? { ...base.meals, ...out.meals } : base.meals,
    outfits, task: out.task || base.task, events: out.events, source: 'model', model: input.model, at: input.at,
    ...(fixes.length ? { fixes } : {}) };
}

/** "排今天"的输出；什么都没写时返回 null（让调用方按格式不对重试） */
export function parsePlanDay(value: unknown): PlanDayOutput | null {
  if (!isObj(value)) return null;
  const outfits: Partial<Record<OutfitKind, DayOutfit>> = {};
  if (isObj(value.outfits)) {
    for (const k of KINDS) {
      const o = outfitFrom(value.outfits[k]);
      if (o) outfits[k] = o;
    }
  }
  const out: PlanDayOutput = {
    schedule: slotsFrom(value.schedule),
    meals: mealsFrom(value.meals),
    outfits,
    task: str(value.task),
    events: Array.isArray(value.events) ? value.events.map(str).filter(Boolean).slice(0, 3) : [],
  };
  if (!out.schedule.length && !Object.keys(out.meals).length && !Object.keys(out.outfits).length && !out.task) return null;
  return out;
}

// —— 建世界 ——

export interface BuiltLocationSpec {
  key: string;
  name: string;
  area: Exclude<LocationArea, 'real'>;
  indoor: boolean;
  backdrop: BackdropKey;
  backgroundSet?: string;
  blurb: string;
  activities: LocationActivity[];
  /** 像素小镇里这栋建筑的蓝图（town.ts）；没写就按小镇的样子画 */
  build?: TownBuild;
}

export interface BuiltWorldSpec {
  name: string;
  blurb: string;
  areas: Partial<Record<Exclude<LocationArea, 'real'>, string>>;
  homeKey: string;
  locations: BuiltLocationSpec[];
  people: RhythmPerson[];
  schedule: RhythmSlot[];
  meals: Partial<RhythmMeals>;
  wardrobe: Omit<OutfitItem, 'id'>[];
  task: string;
  /** 像素小镇的样子（town.ts）：AI 按世界观写，程序照着画 */
  look?: TownLook;
}

const AREAS = ['home', 'campus', 'city'] as const;
const WORLD_SCENE_IDS = new Set<string>(WORLD_ACTIVITY_SCENES.map((s) => s.id));
const sceneName = (id: string) => SCENES.find((s) => s.id === id)?.name ?? id;

/** 住处总能做的事（建世界、优化小世界时住处没写的都补上） */
export const HOME_SCENES: SceneId[] = ['sleep', 'music', 'poke', 'rest'];

/** 「节律」写的一串能一起做的事：只留能放在地点上的（另有入口的不放），没写 label 的用场景名 */
function activitiesFrom(raw: unknown): LocationActivity[] {
  return (Array.isArray(raw) ? raw : [])
    .map((a) => (isObj(a) ? { sceneId: str(a.scene ?? a.sceneId), label: str(a.label) } : { sceneId: str(a), label: '' }))
    .filter((a) => WORLD_SCENE_IDS.has(a.sceneId))
    .map((a) => ({ sceneId: a.sceneId as SceneId, label: a.label || sceneName(a.sceneId) }));
}

/** 住处缺的那几件"总能做的事" */
function missingHomeActivities(home: { activities: LocationActivity[] }): LocationActivity[] {
  return HOME_SCENES.filter((id) => !home.activities.some((a) => a.sceneId === id)).map((id) => ({ sceneId: id, label: sceneName(id) }));
}

function keyFrom(raw: string, i: number): string {
  const k = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return k || `place-${i + 1}`;
}

/** "建世界"的输出：至少要有住处和一段作息；地点的背景、场景不认识的换成认识的 */
export function parseBuiltWorld(value: unknown): BuiltWorldSpec | null {
  if (!isObj(value) || !Array.isArray(value.locations)) return null;
  const seen = new Set<string>();
  const locations: BuiltLocationSpec[] = [];
  value.locations.filter(isObj).forEach((l, i) => {
    const name = str(l.name);
    if (!name) return;
    let key = keyFrom(str(l.key ?? l.id) || name, i);
    while (seen.has(key)) key = `${key}-${i + 1}`;
    seen.add(key);
    const area = AREAS.includes(l.area as (typeof AREAS)[number]) ? (l.area as BuiltLocationSpec['area']) : 'city';
    const activities = activitiesFrom(l.activities);
    const backdrop = backdropKindFor({ name, blurb: str(l.blurb), backdrop: str(l.backdrop) }, guessBackdrop(area, activities));
    const build = parseTownBuild(l.build);
    locations.push({ key, name: name.slice(0, 12), area, indoor: l.indoor !== false, backdrop, blurb: str(l.blurb).slice(0, 40), activities,
      ...(str(l.backgroundSet) ? { backgroundSet: str(l.backgroundSet) } : {}), ...(build ? { build } : {}) });
  });
  if (!locations.length) return null;
  const homeRaw = str(value.homeKey ?? value.home);
  const home = locations.find((l) => l.key === keyFrom(homeRaw, 0) || l.name === homeRaw) ?? locations.find((l) => l.area === 'home') ?? locations[0]!;
  home.area = 'home';
  home.activities.push(...missingHomeActivities(home));
  const wardrobe = (Array.isArray(value.wardrobe) ? value.wardrobe : [])
    .filter(isObj)
    .map((o) => ({ kind: (KINDS.includes(o.kind as OutfitKind) ? o.kind : 'daily') as OutfitKind, name: str(o.name), tags: str(o.tags).replace(/[\r\n]+/g, ', ') }))
    .filter((o) => o.name || o.tags);
  const areas: BuiltWorldSpec['areas'] = {};
  if (isObj(value.areas)) for (const a of AREAS) if (str(value.areas[a])) areas[a] = str(value.areas[a]).slice(0, 8);
  return {
    name: str(value.name).slice(0, 20),
    blurb: str(value.blurb).slice(0, 60),
    areas,
    homeKey: home.key,
    locations,
    people: (Array.isArray(value.people) ? value.people : [])
      .filter(isObj)
      .map((p) => ({ name: str(p.name), relation: str(p.relation), note: str(p.note) }))
      .filter((p) => p.name)
      .slice(0, 12),
    schedule: slotsFrom(value.schedule),
    meals: mealsFrom(value.meals),
    wardrobe,
    task: str(value.task),
    ...(parseTownLook(value.look) ? { look: parseTownLook(value.look) } : {}),
  };
}

/** 背景写得不认识时，按在那里能做的事猜一个 */
function guessBackdrop(area: BuiltLocationSpec['area'], activities: LocationActivity[]): BackdropKey {
  if (area === 'home') return 'bedroom';
  const has = (id: string) => activities.some((a) => a.sceneId === id);
  if (has('study') || has('read')) return 'library';
  if (has('meal')) return 'dining';
  if (has('exercise')) return 'park';
  if (has('watch')) return 'cinema';
  if (has('music')) return 'music';
  return 'cafe';
}

/** 生成的世界里地点的 id：角色 id/地点 key（和别的世界不会撞） */
export function builtLocationId(characterId: string, key: string): string {
  return `${characterId}/${key}`;
}

/** 片区在 400×300 底图上占的地方 */
const AREA_RECT: Record<Exclude<LocationArea, 'real'>, { x: number; y: number; w: number; h: number }> = {
  home: { x: 6, y: 6, w: 132, h: 118 },
  campus: { x: 164, y: 6, w: 230, h: 150 },
  city: { x: 6, y: 178, w: 388, h: 116 },
};
const AREA_DEFAULT_LABEL = { home: '住处', campus: '常去的地方', city: '城里' } as const;

/** 在一个矩形里按网格摆 n 个点（返回 0-100 的百分比坐标） */
function grid(n: number, r: { x: number; y: number; w: number; h: number }): { x: number; y: number }[] {
  if (!n) return [];
  const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * r.w) / r.h))));
  const rows = Math.ceil(n / cols);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols;
    const col = i - row * cols;
    const cx = r.x + (r.w * (col + 0.5)) / inRow;
    const cy = r.y + (r.h * (row + 0.5)) / rows;
    out.push({ x: Math.round((cx / 400) * 1000) / 10, y: Math.round((cy / 300) * 1000) / 10 });
  }
  return out;
}

/** 底图：三个片区、两条路、一点水和绿地；地点上画个小房子 */
function baseShapes(used: Set<string>, pins: { x: number; y: number }[]): { base: MapShape[]; labels: World['labels'] } {
  const base: MapShape[] = [];
  if (used.has('home')) base.push({ kind: 'rect', cls: 'home', ...AREA_RECT.home, r: 18 } as MapShape);
  if (used.has('campus')) base.push({ kind: 'rect', cls: 'campus', ...AREA_RECT.campus, r: 18 } as MapShape);
  base.push({ kind: 'path', cls: 'park', d: 'M0 300 L0 246 C40 240 76 252 104 274 C114 284 118 292 120 300 Z' });
  base.push({ kind: 'path', cls: 'water', d: 'M300 300 C324 276 356 262 400 254 L400 300 Z' });
  base.push({ kind: 'path', cls: 'road', d: 'M0 166 H400 M150 0 V300' });
  base.push({ kind: 'path', cls: 'road-line', d: 'M0 166 H400 M150 0 V300' });
  for (const p of pins) {
    const x = (p.x / 100) * 400;
    const y = (p.y / 100) * 300;
    base.push({ kind: 'rect', cls: 'bldg', x: Math.round(x - 12), y: Math.round(y - 22), w: 24, h: 14, r: 3 });
  }
  return { base, labels: [] };
}

/** "建世界"的结果 → 她的世界（地点、底图、作息）、节律模板、身边的人 */
export function worldFromSpec(characterId: string, characterName: string, spec: BuiltWorldSpec): { world: World; template: RhythmTemplate; people: RhythmPerson[] } {
  const ids = new Map(spec.locations.map((l) => [l.key, builtLocationId(characterId, l.key)]));
  const pins = new Map<string, { x: number; y: number }>();
  for (const area of AREAS) {
    const inArea = spec.locations.filter((l) => l.area === area);
    const r = AREA_RECT[area];
    const pad = { x: r.x + 14, y: r.y + 16, w: r.w - 28, h: r.h - 30 };
    grid(inArea.length, pad).forEach((p, i) => pins.set(inArea[i]!.key, p));
  }
  const locations: MapLocation[] = spec.locations.map((l) => ({
    id: ids.get(l.key)!,
    name: l.name,
    area: l.area,
    icon: BACKGROUND_KINDS[backdropKindFor(l, l.backdrop)].icon,
    x: pins.get(l.key)?.x ?? 50,
    y: pins.get(l.key)?.y ?? 50,
    backdrop: backdropKindFor(l, l.backdrop),
    ...(l.backgroundSet ? { backgroundSet: l.backgroundSet } : {}),
    indoor: l.indoor,
    blurb: l.blurb,
    activities: l.activities,
  }));
  const used = new Set(spec.locations.map((l) => l.area));
  const { base } = baseShapes(used, [...pins.values()]);
  const areaLabels = {
    home: spec.areas.home || AREA_DEFAULT_LABEL.home,
    campus: spec.areas.campus || AREA_DEFAULT_LABEL.campus,
    city: spec.areas.city || AREA_DEFAULT_LABEL.city,
  };
  const labels: World['labels'] = [];
  if (used.has('home')) labels.push({ text: areaLabels.home, x: 16, y: 118 });
  if (used.has('campus')) labels.push({ text: areaLabels.campus, x: 174, y: 150 });
  if (used.has('city')) labels.push({ text: areaLabels.city, x: 300, y: 292 });

  const homeId = ids.get(spec.homeKey) ?? locations[0]!.id;
  const resolve = locationResolver(locations, characterId);
  const fallback: RhythmTemplate = {
    schedule: [
      { from: '00:00', to: '08:00', locationId: homeId, status: '睡觉中' },
      { from: '08:00', to: '22:30', locationId: homeId, status: '忙自己的事' },
      { from: '22:30', to: '24:00', locationId: homeId, status: '准备睡了' },
    ],
    meals: { breakfast: '', lunch: '', dinner: '' },
    wardrobe: [],
    task: '',
  };
  const { schedule } = checkSchedule(spec.schedule, { template: fallback, resolve });
  const template: RhythmTemplate = {
    schedule,
    meals: { breakfast: spec.meals.breakfast ?? '', lunch: spec.meals.lunch ?? '', dinner: spec.meals.dinner ?? '' },
    wardrobe: spec.wardrobe.map((o) => ({ ...o, id: outfitId() })),
    task: spec.task,
  };
  const world: World = {
    id: `world-${characterId}`,
    characterId,
    name: spec.name || `${characterName}的小世界`,
    blurb: spec.blurb,
    homeId,
    areaLabels,
    locations,
    base,
    labels,
    schedule: schedule.map(({ fixed: _f, ...s }) => s),
    life: { studyTask: template.task, meals: { ...template.meals }, wardrobe: spec.wardrobe },
  };
  return { world, template, people: spec.people };
}

/**
 * 认地点：完整 id → 生成的世界里"角色 id/key"的 key → 名字（完全一样，或者一个包含另一个）。
 * 「节律」排作息时可能写地点 id，也可能写名字
 */
export function locationResolver(locations: MapLocation[], characterId?: string): (ref: string) => string | null {
  return (ref: string) => {
    const r = ref.trim();
    if (!r) return null;
    const byId = locations.find((l) => l.id === r || (characterId && l.id === builtLocationId(characterId, r)));
    if (byId) return byId.id;
    const byName = locations.find((l) => l.name === r) ?? locations.find((l) => r.includes(l.name) || l.name.includes(r));
    return byName?.id ?? null;
  };
}

// —— 优化小世界 ——

/** 优化小世界：给一个已有的地点补上的事 */
export interface WorldRefinement {
  locationId: string;
  activities: LocationActivity[];
}

/** 她的世界里哪儿都没写的事（现在只能在住处做） */
export function missingScenes(world: Pick<World, 'locations'>): SceneId[] {
  return WORLD_ACTIVITY_SCENES.filter((s) => !world.locations.some((l) => l.activities.some((a) => a.sceneId === s.id))).map((s) => s.id);
}

/**
 * "优化小世界"的输出 → 每个地点要补的事。只加不改：地点、名字、位置、背景、小镇、作息都不动；
 * 认不出的地点、那里已经有的事、不能放在地点上的事都去掉；住处缺的"总能做的事"也补上。
 * 没有要补的返回空数组；输出不是 {"locations": [...]} 时返回 null（让调用方按格式不对重试）。
 */
export function parseRefineWorld(value: unknown, world: Pick<World, 'characterId' | 'homeId' | 'locations'>): WorldRefinement[] | null {
  if (!isObj(value) || !Array.isArray(value.locations)) return null;
  const resolve = locationResolver(world.locations, world.characterId);
  const adds = new Map<string, LocationActivity[]>();
  const add = (locationId: string, list: LocationActivity[]) => {
    const loc = world.locations.find((l) => l.id === locationId);
    if (!loc) return;
    const mine = adds.get(locationId) ?? [];
    for (const a of list) if (!loc.activities.some((x) => x.sceneId === a.sceneId) && !mine.some((x) => x.sceneId === a.sceneId)) mine.push(a);
    if (mine.length) adds.set(locationId, mine);
  };
  for (const l of value.locations.filter(isObj)) {
    const id = resolve(str(l.at ?? l.id ?? l.key ?? l.name));
    if (id) add(id, activitiesFrom(l.activities));
  }
  const home = world.locations.find((l) => l.id === world.homeId);
  if (home) add(home.id, missingHomeActivities(home));
  return [...adds].map(([locationId, activities]) => ({ locationId, activities }));
}

/** 把补的事加进她的世界（就地改，接在每个地点原有的事后面：地图上的颜色、默认的第一件事不变）；返回加了几件 */
export function applyRefinement(world: World, refinements: WorldRefinement[]): number {
  let n = 0;
  for (const r of refinements) {
    const loc = world.locations.find((l) => l.id === r.locationId);
    if (!loc) continue;
    for (const a of r.activities) {
      if (loc.activities.some((x) => x.sceneId === a.sceneId)) continue;
      loc.activities.push({ ...a });
      n += 1;
    }
  }
  return n;
}
