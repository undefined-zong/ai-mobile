/**
 * 心理健康（场景模块，"一起做点什么"里的一格）：三个分区（应对抑郁、缓解焦虑、缓解压力）里的一件件工具，加上 AI 心理咨询。
 * 每个工具点"添加"放进"我的日常"，每天一格一格打勾。叫上Ta时Ta在旁边陪着：AI 心理咨询就是Ta陪你聊（记进你们那条聊天），
 * 你做完一件事Ta说一句；一个人（?solo=1）时只有工具。
 * 数据存本机（settings 表的 wellness 一项），多设备同步；这里只有类型和纯计算，手机和以后的 Worker 共用。
 * CBT / DBT 的练习一概省掉：思维侦探做成查案（摆事实、定下一步、结案），54321 做成五感点名（只记身边的东西）。
 */

export type WellToolId =
  | 'moodLog'
  | 'joy'
  | 'treasure'
  | 'care'
  | 'walk'
  | 'gratitude'
  | 'detective'
  | 'journal'
  | 'journey'
  | 'senses'
  | 'breath'
  | 'anxLog'
  | 'corner'
  | 'taichi'
  | 'clear'
  | 'meditate'
  | 'worry'
  | 'talk';

export type WellCategoryId = 'mood' | 'anxiety' | 'stress';

export interface WellTool {
  id: WellToolId;
  name: string;
  desc: string;
  /** 带橙色小章：这一项会把每天的记录连成趋势 */
  tracks?: boolean;
  /** 按钮上写"开始"（焦虑之旅这种一路走下去的） */
  start?: boolean;
}

export const WELL_TOOLS: Record<WellToolId, WellTool> = {
  moodLog: { id: 'moodLog', name: '心情日志', desc: '每天记一次心情天气和今天做过的事，攒够几天就看出哪些事让你放晴。', tracks: true },
  joy: { id: 'joy', name: '愉快活动', desc: '列出让你开心的事，排上日子，做完打勾。' },
  treasure: { id: 'treasure', name: '宝盒', desc: '收下每个开心的瞬间，文字配照片，想笑的时候随手翻一张。' },
  care: { id: 'care', name: '关爱习惯', desc: '每天照顾自己的那几件事，一项项打勾，连成一串。' },
  walk: { id: 'walk', name: '户外散步', desc: '出门走一圈，计时记下来，看这周走了多久。' },
  gratitude: { id: 'gratitude', name: '感恩罐', desc: '每天往罐子里投一件值得谢的事，罐子越攒越满。' },
  detective: { id: 'detective', name: '思维侦探', desc: '把缠着你的事立案：查清事实，定下一步和期限，办完结案。', tracks: true },
  journal: { id: 'journal', name: '每日日记', desc: '书写、回顾、动手装饰。用自己的方式留下今天。' },
  journey: { id: 'journey', name: '焦虑之旅', desc: '一站一站走到公园的海滩，每站在这里做完一件事。', tracks: true, start: true },
  senses: { id: 'senses', name: '五感点名', desc: '眼睛、手、耳朵、鼻子、嘴轮流点名，把此刻身边的东西一样样写下来。' },
  breath: { id: 'breath', name: '1 分钟呼吸', desc: '跟着小猫一吸一呼，一分钟。' },
  anxLog: { id: 'anxLog', name: '焦虑记录', desc: '每天记一次心里的浪有多高、为什么起浪，看出规律好对付。', tracks: true },
  corner: { id: 'corner', name: '安心角落', desc: '照着几个问题写下你待着最舒服的地方，随时回去看。' },
  taichi: { id: 'taichi', name: '小猫太极', desc: '跟着小猫打一套六式太极，身子松下来。' },
  clear: { id: 'clear', name: '思绪清空', desc: '把脑子里的事全倒出来，一个个戳破或者变成待办，给要紧的事腾地方。', tracks: true },
  meditate: { id: 'meditate', name: '冥想', desc: '三分钟看着火苗，跟着提示呼吸，专注当下。' },
  worry: { id: 'worry', name: '烦恼匣子', desc: '把烦心事锁进匣子，定好哪天拿出来，到时候一件件处理掉。' },
  talk: { id: 'talk', name: 'AI 心理咨询', desc: 'Ta照你最近记下的情况陪你聊：直说、给办法、推你往前。' },
};

export const WELL_CATEGORIES: { id: WellCategoryId; name: string; desc: string; tools: WellToolId[] }[] = [
  { id: 'mood', name: '应对抑郁', desc: '用一些方法，给每一天添上更多快乐、安慰和明亮的时刻。', tools: ['moodLog', 'joy', 'treasure', 'care', 'walk', 'gratitude', 'detective', 'journal'] },
  { id: 'anxiety', name: '缓解焦虑', desc: '担忧压上来、焦虑难以掌控时，来这里。', tools: ['journey', 'senses', 'breath', 'anxLog', 'corner'] },
  { id: 'stress', name: '缓解压力', desc: '生活压得喘不过气、心里需要重新整理时，来这里。', tools: ['breath', 'taichi', 'clear', 'meditate', 'worry'] },
];

/** 心情天气（心情日志）：1 暴雨 … 5 晴，用天气说，界面上只有图和字 */
export const MOOD_WEATHER = [
  { level: 1, name: '暴雨', icon: 'i-lucide-cloud-lightning', color: '#7d7aa8' },
  { level: 2, name: '下雨', icon: 'i-lucide-cloud-rain', color: '#8fa3c4' },
  { level: 3, name: '阴天', icon: 'i-lucide-cloud', color: '#b5b0a5' },
  { level: 4, name: '多云', icon: 'i-lucide-cloud-sun', color: '#e7c27a' },
  { level: 5, name: '晴', icon: 'i-lucide-sun', color: '#f2a541' },
] as const;

/** 心里的浪（焦虑记录）：1 平静 … 5 风暴 */
export const ANX_WAVES = [
  { level: 1, name: '平静', color: '#9cc9b4' },
  { level: 2, name: '微波', color: '#a7c4d9' },
  { level: 3, name: '起浪', color: '#e5c07b' },
  { level: 4, name: '大浪', color: '#ec9a6a' },
  { level: 5, name: '风暴', color: '#d9706a' },
] as const;

/** 心情日志里能勾的"今天做过的事"（能自己加） */
export const MOOD_DID_DEFAULT = ['出门', '运动', '见了人', '洗澡', '好好吃饭', '做完一件事', '晒太阳', '按时睡', '学了新东西', '打扫'];
/** 焦虑记录里能勾的"为什么起浪"（能自己加） */
export const ANX_WHY_DEFAULT = ['考试', '作业', '钱', '人际', '身体', '家里', '工作', '将来', '睡眠'];
/** 关爱习惯的默认几项 */
export const CARE_DEFAULT = ['喝够水', '洗澡', '吃三顿饭', '晒太阳', '收拾桌面', '按时睡觉'];
/** 愉快活动的点子 */
export const JOY_IDEAS = ['去喜欢的店吃一顿', '看一部电影', '画画', '去公园', '给朋友打电话', '烤点心', '听一张专辑', '逛书店', '泡澡', '拼乐高', '骑车', '去看海'];

/** 焦虑之旅：七站，每站做完这里的一件事 */
export const JOURNEY_STOPS: { name: string; tool: WellToolId; line: string }[] = [
  { name: '公园门口', tool: 'breath', line: '做一次 1 分钟呼吸' },
  { name: '樱花小道', tool: 'senses', line: '做一次五感点名' },
  { name: '池塘边', tool: 'anxLog', line: '记一次焦虑记录' },
  { name: '林荫步道', tool: 'walk', line: '出门散一次步' },
  { name: '长椅', tool: 'worry', line: '往烦恼匣子里锁一件事' },
  { name: '灯塔', tool: 'corner', line: '写下你的安心角落' },
  { name: '海滩', tool: 'meditate', line: '做一次三分钟冥想' },
];

export interface MoodEntry {
  id: string;
  /** 1–5，见 MOOD_WEATHER */
  level: number;
  did: string[];
  note: string;
  at: number;
}
export interface AnxEntry {
  id: string;
  /** 1–5，见 ANX_WAVES */
  level: number;
  why: string[];
  note: string;
  at: number;
}
export interface JoyItem {
  id: string;
  title: string;
  /** 排在哪天（YYYY-MM-DD），空 = 还没排 */
  date: string;
  doneAt: number | null;
  note: string;
  createdAt: number;
}
export interface TreasureItem {
  id: string;
  text: string;
  /** 本机素材库里的照片 */
  photoKey: string | null;
  at: number;
}
export interface CareHabit {
  id: string;
  name: string;
}
export interface WalkEntry {
  id: string;
  startAt: number;
  minutes: number;
  note: string;
}
export interface GratitudeItem {
  id: string;
  text: string;
  at: number;
}
export interface CaseFile {
  id: string;
  /** 案情：缠着你的那件事 */
  title: string;
  /** 线索：查到的事实 */
  facts: string[];
  /** 下一步 */
  move: string;
  /** 期限（YYYY-MM-DD） */
  due: string;
  closedAt: number | null;
  /** 结案时写一句怎么办成的 */
  verdict: string;
  createdAt: number;
}
export interface JournalEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  text: string;
  /** 贴纸（表情字符），贴在纸上 */
  stickers: string[];
  /** 纸的颜色 */
  paper: string;
  updatedAt: number;
}
export interface SensesEntry {
  id: string;
  see: string[];
  touch: string[];
  hear: string[];
  smell: string[];
  taste: string[];
  at: number;
}
export interface CornerNote {
  place: string;
  light: string;
  sound: string;
  smell: string;
  who: string;
  doing: string;
  updatedAt: number;
}
export interface ThoughtBubble {
  id: string;
  text: string;
  /** open 还飘着；todo 变成待办；done 待办做完；cleared 戳破了 */
  state: 'open' | 'todo' | 'done' | 'cleared';
  at: number;
}
export interface WorryItem {
  id: string;
  text: string;
  /** 到这个时刻才能拿出来 */
  openAfter: number;
  openedAt: number | null;
  /** 拿出来以后写怎么处理的 */
  outcome: string;
  /** 处理掉了 */
  settled: boolean;
  at: number;
}
/** 每做完一次工具记一笔：首页"我的日常"按今天有没有记过打勾，焦虑之旅按它走站 */
export interface WellActivity {
  tool: WellToolId;
  at: number;
  /** 计时类的秒数 */
  seconds?: number;
}

export interface WellnessData {
  /** 我的日常：点了"添加"的工具，按顺序 */
  routine: WellToolId[];
  moods: MoodEntry[];
  moodDid: string[];
  anxieties: AnxEntry[];
  anxWhy: string[];
  joys: JoyItem[];
  treasures: TreasureItem[];
  careHabits: CareHabit[];
  /** 每天勾了哪几项习惯：日期 → 习惯 id */
  careDone: Record<string, string[]>;
  walks: WalkEntry[];
  gratitude: GratitudeItem[];
  cases: CaseFile[];
  journal: JournalEntry[];
  /** 焦虑之旅走到第几站（0 = 还在起点；JOURNEY_STOPS.length = 到了海滩） */
  journeyAt: number;
  journeyDoneAt: number | null;
  senses: SensesEntry[];
  corner: CornerNote | null;
  thoughts: ThoughtBubble[];
  worries: WorryItem[];
  activity: WellActivity[];
}

export function emptyWellness(): WellnessData {
  return {
    routine: ['moodLog', 'breath', 'care', 'gratitude'],
    moods: [],
    moodDid: [...MOOD_DID_DEFAULT],
    anxieties: [],
    anxWhy: [...ANX_WHY_DEFAULT],
    joys: [],
    treasures: [],
    careHabits: CARE_DEFAULT.map((name, i) => ({ id: `care-${i + 1}`, name })),
    careDone: {},
    walks: [],
    gratitude: [],
    cases: [],
    journal: [],
    journeyAt: 0,
    journeyDoneAt: null,
    senses: [],
    corner: null,
    thoughts: [],
    worries: [],
    activity: [],
  };
}

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const isTool = (v: unknown): v is WellToolId => typeof v === 'string' && v in WELL_TOOLS;

/** 读存着的（旧版本、别的设备、手改过的）：缺的字段补上，认不出的丢掉 */
export function normalizeWellness(raw: unknown): WellnessData {
  const base = emptyWellness();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const strs = (v: unknown) => arr<unknown>(v).map(str).filter(Boolean);
  return {
    routine: Array.isArray(r.routine) ? [...new Set(arr<unknown>(r.routine).filter(isTool))] : base.routine,
    moods: arr<MoodEntry>(r.moods).filter((x) => x && typeof x.id === 'string').map((x) => ({ ...x, level: Math.min(5, Math.max(1, num(x.level, 3))), did: strs(x.did), note: str(x.note), at: num(x.at) })),
    moodDid: Array.isArray(r.moodDid) ? strs(r.moodDid) : base.moodDid,
    anxieties: arr<AnxEntry>(r.anxieties).filter((x) => x && typeof x.id === 'string').map((x) => ({ ...x, level: Math.min(5, Math.max(1, num(x.level, 3))), why: strs(x.why), note: str(x.note), at: num(x.at) })),
    anxWhy: Array.isArray(r.anxWhy) ? strs(r.anxWhy) : base.anxWhy,
    joys: arr<JoyItem>(r.joys).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, title: str(x.title), date: str(x.date), doneAt: typeof x.doneAt === 'number' ? x.doneAt : null, note: str(x.note), createdAt: num(x.createdAt) })),
    treasures: arr<TreasureItem>(r.treasures).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, text: str(x.text), photoKey: typeof x.photoKey === 'string' ? x.photoKey : null, at: num(x.at) })),
    careHabits: Array.isArray(r.careHabits) ? arr<CareHabit>(r.careHabits).filter((x) => x && typeof x.id === 'string' && typeof x.name === 'string') : base.careHabits,
    careDone: r.careDone && typeof r.careDone === 'object' ? Object.fromEntries(Object.entries(r.careDone as Record<string, unknown>).map(([k, v]) => [k, strs(v)])) : {},
    walks: arr<WalkEntry>(r.walks).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, startAt: num(x.startAt), minutes: num(x.minutes), note: str(x.note) })),
    gratitude: arr<GratitudeItem>(r.gratitude).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, text: str(x.text), at: num(x.at) })),
    cases: arr<CaseFile>(r.cases).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, title: str(x.title), facts: strs(x.facts), move: str(x.move), due: str(x.due), closedAt: typeof x.closedAt === 'number' ? x.closedAt : null, verdict: str(x.verdict), createdAt: num(x.createdAt) })),
    journal: arr<JournalEntry>(r.journal).filter((x) => x && typeof x.id === 'string' && (str(x.text).trim() || arr(x.stickers).length)).map((x) => ({ id: x.id, date: str(x.date), text: str(x.text), stickers: strs(x.stickers), paper: str(x.paper) || '#fffaf0', updatedAt: num(x.updatedAt) })),
    journeyAt: Math.min(JOURNEY_STOPS.length, Math.max(0, num(r.journeyAt))),
    journeyDoneAt: typeof r.journeyDoneAt === 'number' ? r.journeyDoneAt : null,
    senses: arr<SensesEntry>(r.senses).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, see: strs(x.see), touch: strs(x.touch), hear: strs(x.hear), smell: strs(x.smell), taste: strs(x.taste), at: num(x.at) })),
    corner: r.corner && typeof r.corner === 'object' ? { place: '', light: '', sound: '', smell: '', who: '', doing: '', updatedAt: 0, ...(r.corner as Partial<CornerNote>) } : null,
    thoughts: arr<ThoughtBubble>(r.thoughts).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, text: str(x.text), state: (['open', 'todo', 'done', 'cleared'] as const).includes(x.state) ? x.state : 'open', at: num(x.at) })),
    worries: arr<WorryItem>(r.worries).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, text: str(x.text), openAfter: num(x.openAfter), openedAt: typeof x.openedAt === 'number' ? x.openedAt : null, outcome: str(x.outcome), settled: !!x.settled, at: num(x.at) })),
    activity: arr<WellActivity>(r.activity).filter((x) => x && isTool(x.tool)).map((x) => ({ tool: x.tool, at: num(x.at), ...(typeof x.seconds === 'number' ? { seconds: x.seconds } : {}) })),
  };
}

/** 一串日期里连着到 today 为止有几天（今天还没做时从昨天往前数） */
export function streakOf(days: Set<string>, today: string, prev: (d: string) => string): number {
  let d = days.has(today) ? today : prev(today);
  let n = 0;
  while (days.has(d)) {
    n += 1;
    d = prev(d);
  }
  return n;
}

/** 哪些事做了的日子天气更好：每件事 = 做了那天的平均天气 − 全部的平均，至少出现过 2 次，按差从大到小 */
export function moodBoosters(moods: Pick<MoodEntry, 'level' | 'did'>[]): { name: string; lift: number; count: number }[] {
  if (moods.length < 3) return [];
  const avg = moods.reduce((s, m) => s + m.level, 0) / moods.length;
  const by = new Map<string, number[]>();
  for (const m of moods) for (const d of m.did) by.set(d, [...(by.get(d) ?? []), m.level]);
  return [...by.entries()]
    .filter(([, ls]) => ls.length >= 2)
    .map(([name, ls]) => ({ name, lift: ls.reduce((s, x) => s + x, 0) / ls.length - avg, count: ls.length }))
    .filter((x) => x.lift > 0.05)
    .sort((a, b) => b.lift - a.lift);
}

/** 起浪最常因为什么：按出现次数，带平均浪高 */
export function anxietyCauses(list: Pick<AnxEntry, 'level' | 'why'>[]): { name: string; count: number; avg: number }[] {
  const by = new Map<string, number[]>();
  for (const a of list) for (const w of a.why) by.set(w, [...(by.get(w) ?? []), a.level]);
  return [...by.entries()]
    .map(([name, ls]) => ({ name, count: ls.length, avg: ls.reduce((s, x) => s + x, 0) / ls.length }))
    .sort((a, b) => b.count - a.count || b.avg - a.avg);
}
