import { daysBetween, weekdayOf } from './housework.ts';
import { shiftDate } from './timezone.ts';

/**
 * 心理（设计文档 §9.20）：Quabble 那样的一页页小工具，记下的东西都存在这一份数据里（settings 表的 mind，多设备同步），
 * AI 心理咨询（「心理咨询」的 API 和"心理咨询"预设）读它。这里只放类型、工具清单和纯计算，手机和别处共用。
 * 日子按节律日算（凌晨 4 点前算前一天），和 App 别处一样。
 */

export type MindCategoryId = 'depression' | 'stress' | 'anxiety';

export type MindToolId =
  | 'depression-log'
  | 'pleasant'
  | 'treasure'
  | 'care-habits'
  | 'walk'
  | 'gratitude'
  | 'detective'
  | 'diary'
  | 'breath'
  | 'taichi'
  | 'brain-dump'
  | 'meditate'
  | 'worry-box'
  | 'anxiety-journey'
  | 'ground54321'
  | 'anxiety-log'
  | 'safe-corner';

export interface MindToolDef {
  id: MindToolId;
  name: string;
  desc: string;
  /** 卡片右边那张插画（components/mind/MindArt.vue） */
  art: string;
  /** 一段一段走的（焦虑之旅）：卡片上写"开始 / 继续"，别的写"添加" */
  course?: boolean;
}

export const MIND_TOOLS: Record<MindToolId, MindToolDef> = {
  'depression-log': { id: 'depression-log', name: '抑郁日志', desc: '记下每天心里的天色和做过的事，找出是哪几件让你亮起来。', art: 'umbrella' },
  pleasant: { id: 'pleasant', name: '愉快活动', desc: '把让你开心的事排进日子里，做完记下当时的感觉。', art: 'hobby' },
  treasure: { id: 'treasure', name: '宝盒', desc: '把开心的瞬间连照片一起收进来，攒成满满一盒。', art: 'chest' },
  'care-habits': { id: 'care-habits', name: '关爱习惯', desc: '照料自己的每日习惯，连着做稳了就往上加一档。', art: 'can' },
  walk: { id: 'walk', name: '户外散步', desc: '出门走一圈，计时，记下路上看见的东西。', art: 'steps' },
  gratitude: { id: 'gratitude', name: '感恩罐', desc: '每天往罐子里投一张纸条，写下今天值得记住的好事。', art: 'jar' },
  detective: { id: 'detective', name: '思维侦探', desc: '侦探翻你自己的记录找线索：哪些事、哪些时候让你变好。', art: 'lens' },
  diary: { id: 'diary', name: '每日日记', desc: '写字、翻旧页、贴贴纸，用自己的方式留下今天。', art: 'quill' },
  breath: { id: 'breath', name: '1分钟呼吸', desc: '跟着小猫一起吸气、呼气，整整一分钟。', art: 'cloud-cat' },
  taichi: { id: 'taichi', name: '西瓜太极拳', desc: '抱着西瓜打一套八式太极，让全身动起来。', art: 'melon-cat' },
  'brain-dump': { id: 'brain-dump', name: '思绪清空', desc: '把脑子里的念头全倒出来，再分成现在做、之后做、放走。', art: 'bubbles' },
  meditate: { id: 'meditate', name: '冥想', desc: '三分钟盯住一团火苗数呼吸，把注意力练稳。', art: 'flame' },
  'worry-box': { id: 'worry-box', name: '烦恼匣子', desc: '把烦恼写下来封进匣子，到日子再打开，看它后来怎样。', art: 'box' },
  'anxiety-journey': { id: 'anxiety-journey', name: '焦虑之旅', desc: '七站路，一站一站认识你的焦虑，走到公园尽头的海滩。', art: 'drop', course: true },
  ground54321: { id: 'ground54321', name: '54321', desc: '用五种感官把注意力拉回身边，心跳快、慌起来的时候用。', art: 'senses' },
  'anxiety-log': { id: 'anxiety-log', name: '焦虑记录', desc: '记下每天心里的浪有多大、从哪来，看出它的规律。', art: 'heart-pot' },
  'safe-corner': { id: 'safe-corner', name: '安心角落', desc: '把一个让你安心的地方写成一张明信片，再回去待一会儿。', art: 'corner-cat' },
};

export interface MindCategory {
  id: MindCategoryId;
  name: string;
  desc: string;
  art: string;
  tools: MindToolId[];
}

export const MIND_CATEGORIES: MindCategory[] = [
  {
    id: 'depression',
    name: '应对抑郁',
    desc: '把亮一点的日子攒起来，看清是什么把你托起来的。',
    art: 'umbrella',
    tools: ['depression-log', 'pleasant', 'treasure', 'care-habits', 'walk', 'gratitude', 'detective', 'diary'],
  },
  {
    id: 'stress',
    name: '缓解压力',
    desc: '压得喘不上气的时候，先把身体和脑子腾出空来。',
    art: 'cloud-cat',
    tools: ['breath', 'taichi', 'brain-dump', 'meditate', 'worry-box', 'walk'],
  },
  {
    id: 'anxiety',
    name: '缓解焦虑',
    desc: '心里起浪的时候，这几样随手就能用。',
    art: 'drop',
    tools: ['anxiety-journey', 'ground54321', 'breath', 'anxiety-log', 'safe-corner', 'worry-box'],
  },
];

export const isMindTool = (v: unknown): v is MindToolId => typeof v === 'string' && v in MIND_TOOLS;
export const isMindCategory = (v: unknown): v is MindCategoryId => MIND_CATEGORIES.some((c) => c.id === v);

// —— 心情：首页打卡和抑郁日志共用五档（程序里 5 最好，界面上只有画和字） ——

export type MoodKey = 'great' | 'good' | 'okay' | 'low' | 'awful';
export const MOODS: { key: MoodKey; label: string; value: number; color: string }[] = [
  { key: 'great', label: '很好', value: 5, color: '#f6c94c' },
  { key: 'good', label: '不错', value: 4, color: '#a8d672' },
  { key: 'okay', label: '平平', value: 3, color: '#9cc7e8' },
  { key: 'low', label: '低落', value: 2, color: '#b7a4e0' },
  { key: 'awful', label: '很糟', value: 1, color: '#8f8a9e' },
];
/** 心理咨询预设里按任务发送的块：触发条件就是这些任务名（聊天页按场合带上其中一个） */
export const MIND_TASKS = {
  'mind-talk': '心理：你说了一句',
  'mind-open': '心理：你点进来',
  'mind-share': '心理：拿记录给Ta看',
  'mind-detective': '心理：交给Ta破案',
} as const;
export type MindTask = keyof typeof MIND_TASKS;

export const mindMoodOf = (key: string | undefined) => MOODS.find((m) => m.key === key);

export const FEELINGS = ['开心', '平静', '有劲', '感激', '期待', '骄傲', '被爱', '累', '烦', '慌', '空', '委屈', '孤单', '生气', '麻木', '压力大'];

/** 抑郁日志里心里的天色（5 最亮） */
export type SkyKey = 'sunny' | 'partly' | 'cloudy' | 'rain' | 'storm';
export const SKIES: { key: SkyKey; label: string; value: number }[] = [
  { key: 'sunny', label: '晴', value: 5 },
  { key: 'partly', label: '多云', value: 4 },
  { key: 'cloudy', label: '阴', value: 3 },
  { key: 'rain', label: '小雨', value: 2 },
  { key: 'storm', label: '大雨', value: 1 },
];
export const skyOf = (key: string | undefined) => SKIES.find((s) => s.key === key);

/** 抑郁日志里"今天做了的事"的默认几样，也能自己加 */
export const DEFAULT_DONE_TAGS = ['出门', '散步', '洗澡', '好好吃饭', '和人聊天', '运动', '学习', '晒太阳', '早睡', '听歌', '做喜欢的事', '收拾房间'];

/** 焦虑记录里心里的浪（5 最大） */
export type WaveKey = 'calm' | 'ripple' | 'swell' | 'big' | 'storm';
export const WAVES: { key: WaveKey; label: string; value: number }[] = [
  { key: 'calm', label: '平静', value: 1 },
  { key: 'ripple', label: '微波', value: 2 },
  { key: 'swell', label: '起浪', value: 3 },
  { key: 'big', label: '大浪', value: 4 },
  { key: 'storm', label: '风暴', value: 5 },
];
export const waveOf = (key: string | undefined) => WAVES.find((w) => w.key === key);
export const ANXIETY_SOURCES = ['学业', '考试', '人际', '家里', '身体', '钱', '将来', '别的'];
export const ANXIETY_BODY = ['心跳快', '胸口闷', '胃紧', '手抖', '睡不着', '坐立难安', '脑子停不下来', '出汗'];

// —— 记下的东西 ——

interface Stamp {
  id: string;
  /** 记下的时刻（毫秒） */
  at: number;
  /** 节律日 YYYY-MM-DD */
  date: string;
}

export interface MoodCheck extends Stamp {
  mood: MoodKey;
  feelings: string[];
  note: string;
}

export interface DepressionEntry extends Stamp {
  sky: SkyKey;
  /** 今天做了的事 */
  done: string[];
  /** 睡了几小时（没填为空） */
  sleep: number | null;
  /** 今天让你亮起来的那一下 */
  lift: string;
  note: string;
}

export interface PleasantPlan {
  id: string;
  title: string;
  /** 排在哪天 */
  date: string;
  /** 做完记下的感觉 */
  doneAt?: number;
  felt?: MoodKey;
  note?: string;
}

export interface Treasure extends Stamp {
  title: string;
  note: string;
  /** 本机素材库里的照片 */
  photoKey?: string;
}

export interface CareHabit {
  id: string;
  name: string;
  icon: string;
  /** 现在这一档的要求（"喝 6 杯水"），档位越往上越多 */
  levels: string[];
  level: number;
}

export interface Walk extends Stamp {
  minutes: number;
  /** 有定位时走了多少米 */
  meters?: number;
  saw: string;
  photoKey?: string;
}

export interface GratitudeNote extends Stamp {
  text: string;
  color: string;
}

export interface DiarySticker {
  id: string;
  kind: string;
  /** 在纸上的位置，占纸宽、纸高的百分比 */
  x: number;
  y: number;
  r: number;
}

export interface DiaryPage {
  /** 一天一页，id 就是日子 */
  date: string;
  at: number;
  text: string;
  paper: string;
  stickers: DiarySticker[];
}

export type DumpPile = 'now' | 'later' | 'let-go';
export interface BrainDump extends Stamp {
  items: { id: string; text: string; pile: DumpPile | null; done?: boolean }[];
}

export type WorryOutcome = 'happened' | 'better' | 'faded';
export interface Worry extends Stamp {
  text: string;
  /** 到这天再打开 */
  openOn: string;
  openedAt?: number;
  outcome?: WorryOutcome;
  after?: string;
}
export const WORRY_OUTCOMES: { key: WorryOutcome; label: string }[] = [
  { key: 'happened', label: '真的发生了' },
  { key: 'better', label: '比想的好' },
  { key: 'faded', label: '早就过去了' },
];

export interface AnxietyEntry extends Stamp {
  wave: WaveKey;
  sources: string[];
  body: string[];
  note: string;
}

export interface JourneyStop {
  id: string;
  name: string;
  scene: string;
  prompt: string;
  /** 这一站要做的：写一段 / 点身体 / 跟着呼吸 / 抵达海滩 */
  kind: 'write' | 'body' | 'breath' | 'beach';
}

export const JOURNEY_STOPS: JourneyStop[] = [
  { id: 'gate', name: '公园门口', scene: '铁门开着，路往里弯进去。', kind: 'write', prompt: '给你的焦虑起个名字，再写写它长什么样：多大、什么颜色、摸起来什么手感。' },
  { id: 'bench', name: '长椅', scene: '坐下来，阳光晒在膝盖上。', kind: 'body', prompt: '它这会儿待在你身体的哪里？点出来。' },
  { id: 'pond', name: '池塘', scene: '水面一圈一圈荡开。', kind: 'breath', prompt: '和它一起，跟着水波呼吸一分钟。' },
  { id: 'woods', name: '小树林', scene: '树影把路分成一格一格。', kind: 'write', prompt: '它最常在什么事前面冒出来？把那几件事写下来。' },
  { id: 'garden', name: '花坛', scene: '一丛花开得正好。', kind: 'write', prompt: '写一件你带着它照样做成了的事，越具体越好。' },
  { id: 'lighthouse', name: '灯塔', scene: '远远看见海了。', kind: 'write', prompt: '写给一周后的自己：这周你要做成哪一件事，哪天做完？' },
  { id: 'beach', name: '平静的海滩', scene: '沙子是暖的，浪一下一下推上来。', kind: 'beach', prompt: '你走到了。坐下来，听一会儿海。' },
];

export interface JourneyLog {
  stop: string;
  at: number;
  text: string;
}

export interface SafeCorner {
  answers: Record<string, string>;
  updatedAt: number;
}

export const SAFE_CORNER_STEPS: { key: string; label: string; hint: string }[] = [
  { key: 'place', label: '这是哪儿', hint: '真实去过的或者想象出来的：外婆家的阁楼、深夜的便利店、海边的小屋……' },
  { key: 'see', label: '你看见什么', hint: '光从哪边照进来，颜色、摆着的东西。' },
  { key: 'hear', label: '你听见什么', hint: '雨声、风扇、远处的车、某个人在厨房里。' },
  { key: 'smell', label: '闻到什么', hint: '洗过的被子、热牛奶、雨后的土。' },
  { key: 'body', label: '身体在哪儿、靠着什么', hint: '窝在沙发角里，裹着毯子，脚是暖的。' },
  { key: 'who', label: '谁在身边', hint: '一个人、一只猫，或者 Ta。' },
  { key: 'words', label: '你在这里做什么', hint: '看书、画画、拼乐高、趴在窗边看雨……' },
];

export interface MindSession {
  tool: 'breath' | 'taichi' | 'meditate' | 'ground54321';
  at: number;
  date: string;
  seconds: number;
}

export interface MindData {
  version: 1;
  /** 添加进每日例行的工具（按添加的顺序） */
  routine: MindToolId[];
  /** 每天用过（记下过东西、做完过一遍）的工具：每日例行打勾用，留 120 天 */
  used: Record<string, MindToolId[]>;
  moods: MoodCheck[];
  depression: DepressionEntry[];
  /** 抑郁日志里自己加的"做了的事" */
  doneTags: string[];
  pleasantIdeas: string[];
  pleasant: PleasantPlan[];
  /** 愉快活动每周做几件：从哪个周一起（键）改成几件（值）。只往上加，旧的几周照旧按当时的算 */
  pleasantGoals: Record<string, number>;
  treasures: Treasure[];
  habits: CareHabit[];
  /** 每天打勾的习惯 id */
  habitLog: Record<string, string[]>;
  walks: Walk[];
  gratitude: GratitudeNote[];
  diary: DiaryPage[];
  dumps: BrainDump[];
  worries: Worry[];
  anxiety: AnxietyEntry[];
  journey: JourneyLog[];
  safeCorner: SafeCorner | null;
  sessions: MindSession[];
  /** AI 心理咨询找谁聊（角色 id）；为空时找当前的Ta */
  counselor?: string;
}

export const DEFAULT_PLEASANT_IDEAS = [
  '去喜欢的店吃一顿',
  '晒二十分钟太阳',
  '洗个热水澡，换干净床单',
  '给朋友发条消息约出来',
  '看一部早就想看的电影',
  '去公园或者河边走走',
  '做一道没做过的菜',
  '去书店待一下午',
  '画画、写字、拼点东西',
  '把一首歌单曲循环到会唱',
  '买一束花',
  '和 Ta 约一次会',
];

/** 愉快活动起步每周做几件；做满一周就能往上加一件，最多加到这么多 */
export const PLEASANT_GOAL_START = 3;
export const PLEASANT_GOAL_MAX = 14;

/** monday 那一周的愉快活动目标：往前找最近一次改的 */
export function pleasantGoalFor(data: MindData, monday: string): number {
  let at = '';
  let goal = PLEASANT_GOAL_START;
  for (const [from, n] of Object.entries(data.pleasantGoals)) {
    if (from <= monday && from > at && Number.isFinite(n)) {
      at = from;
      goal = n;
    }
  }
  return Math.max(1, Math.min(PLEASANT_GOAL_MAX, Math.round(goal)));
}

/** 那天所在那一周的周一 */
export function mondayOfDate(date: string): string {
  return shiftDate(date, -((weekdayOf(date) + 6) % 7));
}

/** 户外的那类愉快活动（排着的能直接带小猫出门走，走完自动勾上） */
export const isWalkLike = (title: string) => /散步|走走|走一走|走一圈|徒步|爬山|遛|公园|河边|江边|海边|户外|郊外|outdoor|walk|hike|nature/i.test(title);

export const DEFAULT_HABITS: CareHabit[] = [
  { id: 'h-water', name: '喝水', icon: 'i-lucide-glass-water', levels: ['喝 4 杯水', '喝 6 杯水', '喝 8 杯水'], level: 0 },
  { id: 'h-wash', name: '洗漱', icon: 'i-lucide-sparkles', levels: ['早上刷牙洗脸', '早晚都刷牙洗脸', '早晚洗漱 + 护肤'], level: 0 },
  { id: 'h-meal', name: '好好吃饭', icon: 'i-lucide-soup', levels: ['吃一顿正经饭', '三顿都吃', '三顿都吃，有菜有肉'], level: 0 },
  { id: 'h-sun', name: '晒太阳', icon: 'i-lucide-sun', levels: ['拉开窗帘', '出门晒 10 分钟', '出门晒 30 分钟'], level: 0 },
  { id: 'h-sleep', name: '按时睡', icon: 'i-lucide-moon', levels: ['1 点前躺下', '12 点前躺下', '11 点前躺下'], level: 0 },
];

/** 连着做满这么多天，这个习惯可以往上加一档 */
export const HABIT_LEVEL_UP_DAYS = 7;

export const GRATITUDE_COLORS = ['#f6c94c', '#f29f7f', '#a8d672', '#9cc7e8', '#d7a8e0', '#f7d6a0'];
export const DIARY_PAPERS: { key: string; label: string; color: string }[] = [
  { key: 'cream', label: '奶油', color: '#fbf6e9' },
  { key: 'peach', label: '蜜桃', color: '#fbe4da' },
  { key: 'mint', label: '薄荷', color: '#e3f2e4' },
  { key: 'sky', label: '天空', color: '#e2eef8' },
  { key: 'lilac', label: '丁香', color: '#ece5f6' },
];

export function emptyMind(): MindData {
  return {
    version: 1,
    routine: [],
    used: {},
    moods: [],
    depression: [],
    doneTags: [],
    pleasantIdeas: [...DEFAULT_PLEASANT_IDEAS],
    pleasant: [],
    pleasantGoals: {},
    treasures: [],
    habits: DEFAULT_HABITS.map((h) => ({ ...h, levels: [...h.levels] })),
    habitLog: {},
    walks: [],
    gratitude: [],
    diary: [],
    dumps: [],
    worries: [],
    anxiety: [],
    journey: [],
    safeCorner: null,
    sessions: [],
  };
}

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const rec = <T>(v: unknown): Record<string, T> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, T>) : {});

/** 读存着的（缺的字段按空的补上，别的设备的旧版本也读得出来） */
export function normalizeMind(v: unknown): MindData | null {
  if (!v || typeof v !== 'object') return null;
  const m = v as Partial<MindData>;
  const base = emptyMind();
  return {
    version: 1,
    routine: arr<MindToolId>(m.routine).filter(isMindTool),
    used: rec<MindToolId[]>(m.used),
    moods: arr(m.moods),
    depression: arr(m.depression),
    doneTags: arr<string>(m.doneTags),
    pleasantIdeas: Array.isArray(m.pleasantIdeas) ? arr<string>(m.pleasantIdeas) : base.pleasantIdeas,
    pleasant: arr(m.pleasant),
    pleasantGoals: rec<number>(m.pleasantGoals),
    treasures: arr(m.treasures),
    habits: Array.isArray(m.habits) ? arr<CareHabit>(m.habits) : base.habits,
    habitLog: rec<string[]>(m.habitLog),
    walks: arr(m.walks),
    gratitude: arr(m.gratitude),
    diary: arr(m.diary),
    dumps: arr(m.dumps),
    worries: arr(m.worries),
    anxiety: arr(m.anxiety),
    journey: arr(m.journey),
    safeCorner: m.safeCorner && typeof m.safeCorner === 'object' ? m.safeCorner : null,
    sessions: arr(m.sessions),
    ...(typeof m.counselor === 'string' && m.counselor ? { counselor: m.counselor } : {}),
  };
}

// —— 每日例行 ——

/** 连着几天把每日例行全做完（今天还没做完时从昨天往前数） */
export function routineStreak(data: MindData, today: string): number {
  if (!data.routine.length) return 0;
  const full = (d: string) => data.routine.every((t) => data.used[d]?.includes(t));
  let day = full(today) ? today : shiftDate(today, -1);
  let n = 0;
  while (full(day) && n < 3650) {
    n += 1;
    day = shiftDate(day, -1);
  }
  return n;
}

/** 这个习惯连着做了几天（今天做了从今天数，没做从昨天数） */
export function habitStreak(data: MindData, habitId: string, today: string): number {
  const did = (d: string) => !!data.habitLog[d]?.includes(habitId);
  let day = did(today) ? today : shiftDate(today, -1);
  let n = 0;
  while (did(day) && n < 3650) {
    n += 1;
    day = shiftDate(day, -1);
  }
  return n;
}

/** 焦虑之旅走到第几站（下一站的下标；走完了等于站数） */
export function journeyAt(data: MindData): number {
  let i = 0;
  while (i < JOURNEY_STOPS.length && data.journey.some((l) => l.stop === JOURNEY_STOPS[i]!.id)) i += 1;
  return i;
}

// —— 思维侦探：翻你自己的记录找线索 ——

export interface MindClue {
  kind: 'lift' | 'drag' | 'pattern';
  title: string;
  detail: string;
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** 每天的心情（5 最好）：首页打卡和抑郁日志的天色一起算，同一天取平均 */
export function dailyMood(data: MindData, from: string, to: string): Map<string, number> {
  const byDay = new Map<string, number[]>();
  const add = (d: string, v: number | undefined) => {
    if (!v || d < from || d > to) return;
    const list = byDay.get(d) ?? [];
    list.push(v);
    byDay.set(d, list);
  };
  for (const m of data.moods) add(m.date, mindMoodOf(m.mood)?.value);
  for (const e of data.depression) add(e.date, skyOf(e.sky)?.value);
  return new Map([...byDay].map(([d, vs]) => [d, avg(vs)]));
}

/** 那天做了哪些事（抑郁日志勾的、散步、习惯、愉快活动、感恩罐、呼吸冥想太极） */
export function dailyActs(data: MindData, from: string, to: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (d: string, tag: string) => {
    if (d < from || d > to) return;
    const s = out.get(d) ?? new Set<string>();
    s.add(tag);
    out.set(d, s);
  };
  for (const e of data.depression) {
    for (const t of e.done) add(e.date, t);
    if (e.sleep != null && e.sleep >= 7) add(e.date, '睡够 7 小时');
  }
  for (const w of data.walks) add(w.date, '散步');
  for (const [d, ids] of Object.entries(data.habitLog)) {
    for (const id of ids) {
      const h = data.habits.find((x) => x.id === id);
      if (h) add(d, h.name);
    }
  }
  for (const p of data.pleasant) if (p.doneAt) add(p.date, '愉快活动');
  for (const g of data.gratitude) add(g.date, '写感恩纸条');
  for (const s of data.sessions) add(s.date, s.tool === 'breath' ? '呼吸' : s.tool === 'meditate' ? '冥想' : s.tool === 'taichi' ? '太极' : '54321');
  return out;
}

const WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 侦探找出来的线索：最近 days 天里，做了某件事的日子心情明显亮 / 暗，焦虑多在什么时候、从哪来 */
export function mindClues(data: MindData, today: string, days = 60): MindClue[] {
  const from = shiftDate(today, -(days - 1));
  const mood = dailyMood(data, from, today);
  const acts = dailyActs(data, from, today);
  const clues: (MindClue & { weight: number })[] = [];
  const tags = new Set<string>();
  for (const s of acts.values()) for (const t of s) tags.add(t);
  const moodDays = [...mood.keys()];
  for (const tag of tags) {
    const withDays = moodDays.filter((d) => acts.get(d)?.has(tag));
    const without = moodDays.filter((d) => !acts.get(d)?.has(tag));
    if (withDays.length < 2 || without.length < 2) continue;
    const a = avg(withDays.map((d) => mood.get(d)!));
    const b = avg(without.map((d) => mood.get(d)!));
    const diff = a - b;
    if (Math.abs(diff) < 0.5) continue;
    const bright = withDays.filter((d) => mood.get(d)! >= 4).length;
    if (diff > 0) {
      clues.push({
        kind: 'lift',
        weight: diff * Math.min(withDays.length, 8),
        title: `${tag}的日子，你明显亮${diff >= 1.2 ? '一大截' : '一些'}`,
        detail: `有${tag}的 ${withDays.length} 天里，${bright} 天心情在"不错"以上；其余 ${without.length} 天要暗一些。`,
      });
    } else {
      clues.push({
        kind: 'drag',
        weight: -diff * Math.min(withDays.length, 8),
        title: `${tag}的那几天，心情往下沉`,
        detail: `有${tag}的 ${withDays.length} 天整体比其余日子暗；值得留意那几天还发生了什么。`,
      });
    }
  }
  // 焦虑：大浪以上多在什么时候、星期几，最常见的浪头
  const anx = data.anxiety.filter((a) => a.date >= from && a.date <= today);
  const big = anx.filter((a) => (waveOf(a.wave)?.value ?? 0) >= 4);
  if (big.length >= 2) {
    const hours = big.map((a) => new Date(a.at).getHours());
    const night = hours.filter((h) => h >= 21 || h < 4).length;
    if (night / big.length >= 0.6) clues.push({ kind: 'pattern', weight: 6, title: '大浪多在夜里来', detail: `最近 ${big.length} 次大浪以上的记录里，${night} 次在晚上 9 点以后。` });
    const wd = new Map<number, number>();
    for (const a of big) wd.set(weekdayOf(a.date), (wd.get(weekdayOf(a.date)) ?? 0) + 1);
    const top = [...wd].sort((x, y) => y[1] - x[1])[0];
    if (top && top[1] >= 2 && top[1] / big.length >= 0.4) clues.push({ kind: 'pattern', weight: 5, title: `${WEEKDAY[top[0]]}最容易起大浪`, detail: `${big.length} 次大浪里有 ${top[1]} 次落在${WEEKDAY[top[0]]}。` });
  }
  if (anx.length >= 3) {
    const src = new Map<string, number>();
    for (const a of anx) for (const s of a.sources) src.set(s, (src.get(s) ?? 0) + 1);
    const top = [...src].sort((x, y) => y[1] - x[1])[0];
    if (top && top[1] >= 2) clues.push({ kind: 'pattern', weight: 4, title: `最常见的浪头：${top[0]}`, detail: `${anx.length} 次焦虑记录里，${top[1]} 次和${top[0]}有关。` });
  }
  // 烦恼匣子：打开过的烦恼后来怎样
  const opened = data.worries.filter((w) => w.outcome);
  if (opened.length >= 3) {
    const happened = opened.filter((w) => w.outcome === 'happened').length;
    clues.push({
      kind: 'pattern',
      weight: 5,
      title: `封进匣子的烦恼，${opened.length - happened} 件后来比想的轻`,
      detail: `打开过的 ${opened.length} 件里，${happened} 件真的发生了，其余的要么比想的好，要么早就过去了。`,
    });
  }
  return clues.sort((a, b) => b.weight - a.weight).map(({ weight: _w, ...c }) => c);
}

// —— 给 AI 心理咨询看的：最近记下的东西 ——

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const md = (d: string) => `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日`;

/** 最近 days 天在心理里记下的东西，写成给模型看的一段（只放数据） */
export function mindRecordsText(data: MindData, today: string, days = 14): string {
  const from = shiftDate(today, -(days - 1));
  const inRange = (d: string) => d >= from && d <= today;
  const lines: string[] = [`今天：${md(today)}（${WEEKDAY[weekdayOf(today)]}）`];
  const moods = data.moods.filter((m) => inRange(m.date)).slice(-12);
  if (moods.length) {
    lines.push('心情打卡：');
    for (const m of moods) lines.push(`- ${md(m.date)} ${mindMoodOf(m.mood)?.label ?? m.mood}${m.feelings.length ? `（${m.feelings.join('、')}）` : ''}${m.note ? `：${clip(m.note, 80)}` : ''}`);
  }
  const dep = data.depression.filter((e) => inRange(e.date)).slice(-10);
  if (dep.length) {
    lines.push('抑郁日志：');
    for (const e of dep) {
      const parts = [`心里${skyOf(e.sky)?.label ?? e.sky}`];
      if (e.done.length) parts.push(`做了${e.done.join('、')}`);
      if (e.sleep != null) parts.push(`睡了 ${e.sleep} 小时`);
      if (e.lift) parts.push(`亮起来的那一下：${clip(e.lift, 60)}`);
      if (e.note) parts.push(clip(e.note, 80));
      lines.push(`- ${md(e.date)} ${parts.join('；')}`);
    }
  }
  const anx = data.anxiety.filter((a) => inRange(a.date)).slice(-10);
  if (anx.length) {
    lines.push('焦虑记录：');
    for (const a of anx) {
      const t = new Date(a.at);
      const extra = [a.sources.length ? `从${a.sources.join('、')}来` : '', a.body.length ? `身上：${a.body.join('、')}` : '', a.note ? clip(a.note, 80) : ''].filter(Boolean);
      lines.push(`- ${md(a.date)} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')} ${waveOf(a.wave)?.label ?? a.wave}${extra.length ? `；${extra.join('；')}` : ''}`);
    }
  }
  const sealed = data.worries.filter((w) => !w.openedAt).slice(-6);
  if (sealed.length) lines.push(`烦恼匣子里封着的：${sealed.map((w) => `"${clip(w.text, 40)}"（${md(w.openOn)}打开）`).join('；')}`);
  const opened = data.worries.filter((w) => w.openedAt && w.outcome && inRange(w.date)).slice(-4);
  if (opened.length) lines.push(`打开过的烦恼：${opened.map((w) => `"${clip(w.text, 30)}"→${WORRY_OUTCOMES.find((o) => o.key === w.outcome)?.label}`).join('；')}`);
  const dump = data.dumps.at(-1);
  if (dump && inRange(dump.date)) {
    const now = dump.items.filter((i) => i.pile === 'now' && !i.done).map((i) => i.text);
    const later = dump.items.filter((i) => i.pile === 'later').map((i) => i.text);
    if (now.length || later.length) lines.push(`思绪清空（${md(dump.date)}）：现在做——${now.join('、') || '（都做完了）'}；之后做——${later.join('、') || '无'}`);
  }
  const grat = data.gratitude.filter((g) => inRange(g.date)).slice(-5);
  if (grat.length) lines.push(`感恩罐最近的纸条：${grat.map((g) => clip(g.text, 40)).join('；')}`);
  const tre = data.treasures.slice(-4);
  if (tre.length) lines.push(`宝盒里最近收的：${tre.map((t) => `${md(t.date)} ${clip(t.title, 30)}`).join('；')}`);
  const walks = data.walks.filter((w) => inRange(w.date));
  if (walks.length) lines.push(`散步：${walks.length} 次，一共 ${walks.reduce((a, w) => a + w.minutes, 0)} 分钟${walks.at(-1)?.saw ? `；最近一次看见：${clip(walks.at(-1)!.saw, 40)}` : ''}`);
  const monday = mondayOfDate(today);
  const weekDone = data.pleasant.filter((p) => p.doneAt && p.date >= monday && p.date <= shiftDate(monday, 6)).length;
  if (data.pleasant.some((p) => p.date >= monday)) lines.push(`愉快活动这周：目标 ${pleasantGoalFor(data, monday)} 件，做完 ${weekDone} 件`);
  const plans = data.pleasant.filter((p) => p.date >= from);
  if (plans.length) {
    const done = plans.filter((p) => p.doneAt);
    const ahead = plans.filter((p) => !p.doneAt && p.date >= today);
    const missed = plans.filter((p) => !p.doneAt && p.date < today);
    lines.push(`愉快活动：做了 ${done.length} 件${done.length ? `（${done.map((p) => `${p.title}${p.felt ? `，感觉${mindMoodOf(p.felt)?.label}` : ''}`).join('；')}）` : ''}${ahead.length ? `；排着的：${ahead.map((p) => `${md(p.date)} ${p.title}`).join('、')}` : ''}${missed.length ? `；过了日子还挂着的：${missed.map((p) => p.title).join('、')}` : ''}`);
  }
  if (data.habits.length) {
    const doneToday = data.habitLog[today] ?? [];
    lines.push(`关爱习惯：${data.habits.map((h) => `${h.name}（${h.levels[h.level] ?? ''}，连着 ${habitStreak(data, h.id, today)} 天${doneToday.includes(h.id) ? '，今天做了' : ''}）`).join('；')}`);
  }
  const at = journeyAt(data);
  if (data.journey.length) {
    lines.push(`焦虑之旅：走到第 ${Math.min(at + 1, JOURNEY_STOPS.length)} 站（共 ${JOURNEY_STOPS.length} 站）`);
    const named = data.journey.find((l) => l.stop === 'gate');
    if (named?.text) lines.push(`你给焦虑起的名字和样子：${clip(named.text, 80)}`);
  }
  if (data.safeCorner?.answers.place) lines.push(`安心角落：${clip(data.safeCorner.answers.place, 40)}${data.safeCorner.answers.words ? `；在那里做：${clip(data.safeCorner.answers.words, 40)}` : ''}`);
  const page = data.diary.filter((p) => inRange(p.date) && p.text.trim()).at(-1);
  if (page) lines.push(`最近一页日记（${md(page.date)}）：${clip(page.text.trim(), 160)}`);
  const ses = data.sessions.filter((s) => inRange(s.date));
  if (ses.length) {
    const count = (t: MindSession['tool']) => ses.filter((s) => s.tool === t).length;
    lines.push(`练习：呼吸 ${count('breath')} 次、冥想 ${count('meditate')} 次、太极 ${count('taichi')} 次、54321 ${count('ground54321')} 次`);
  }
  if (data.routine.length) {
    const doneToday = data.used[today] ?? [];
    lines.push(`每日例行：${data.routine.map((t) => `${MIND_TOOLS[t].name}${doneToday.includes(t) ? '✓' : ''}`).join('、')}；连着全做完 ${routineStreak(data, today)} 天`);
  }
  const clues = mindClues(data, today).slice(0, 4);
  if (clues.length) lines.push(`侦探找到的线索：${clues.map((c) => c.title).join('；')}`);
  const lastAny = Math.max(0, ...data.moods.map((m) => m.at), ...data.depression.map((e) => e.at), ...data.anxiety.map((a) => a.at));
  if (lastAny) {
    const lastDay = [...data.moods, ...data.depression, ...data.anxiety].find((x) => x.at === lastAny)?.date;
    if (lastDay && daysBetween(lastDay, today) >= 3) lines.push(`上一次记心情是 ${daysBetween(lastDay, today)} 天前`);
  }
  if (lines.length === 1) lines.push('（心理里还空着）');
  return lines.join('\n');
}
