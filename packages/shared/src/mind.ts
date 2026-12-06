import { daysBetween, weekdayOf } from './housework.ts';
import { shiftDate } from './timezone.ts';

/**
 * 心理（设计文档 §9.20）：Quabble 那样的一页页小工具，记下的东西都存在这一份数据里（settings 表的 mind，多设备同步），
 * AI 心理咨询（「心理咨询」的 API 和"心理咨询"预设）读它。这里只放类型、工具清单和纯计算，手机和别处共用。
 * 日子按节律日算（凌晨 4 点前算前一天），和 App 别处一样。
 */

export type MindCategoryId = 'depression' | 'stress' | 'anxiety' | 'growth';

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
  | 'safe-corner'
  | 'about-me'
  | 'focus'
  | 'dandelion'
  | 'dear-me'
  | 'smart-goal';

export interface MindToolDef {
  id: MindToolId;
  name: string;
  desc: string;
  /** 卡片右边那张插画（components/mind/MindArt.vue） */
  art: string;
  /** 一段一段做的（焦虑之旅、关于我）：卡片右上角多一个橙色小牌子，写走到哪、写了几题 */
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
  'anxiety-journey': { id: 'anxiety-journey', name: '焦虑之旅', desc: '二十一天，从公园小路走到海边：一天一站，认识它、对付它、带着它往前走。', art: 'drop', course: true },
  ground54321: { id: 'ground54321', name: '54321', desc: '用五种感官把注意力拉回身边，心跳快、慌起来的时候用。', art: 'senses' },
  'anxiety-log': { id: 'anxiety-log', name: '焦虑记录', desc: '记下每天心里的浪有多大、从哪来，看出它的规律。', art: 'heart-pot' },
  'safe-corner': { id: 'safe-corner', name: '安心角落', desc: '把一个让你安心的地方写成一张明信片，再回去待一会儿。', art: 'corner-cat' },
  'about-me': { id: 'about-me', name: '关于我', desc: '一题一题写下你自己：喜欢什么、擅长什么、看重什么、要成为谁。', art: 'mirror-cat', course: true },
  focus: { id: 'focus', name: '专注计时器', desc: '定好这一轮做什么、做多久，计时一开就埋头做完，攒下每天的专注时长。', art: 'timer' },
  dandelion: { id: 'dandelion', name: '自豪的蒲公英', desc: '每天写一件让你骄傲的事，攒满一朵蒲公英，再一口气吹散。', art: 'dandelion' },
  'dear-me': { id: 'dear-me', name: '亲爱的自己', desc: '给过去、现在或将来的自己写一封信；写给将来的封起来，到日子才拆。', art: 'letters' },
  'smart-goal': { id: 'smart-goal', name: 'SMART 目标', desc: '把想要的结果写成有数字、有截止日的目标，再定下每天的动作，天天打勾。', art: 'target' },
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
  {
    id: 'growth',
    name: '自我成长感',
    desc: '成长感来自朝着目标一步步往前走。它带来目标感和底气，让日子握在自己手里。',
    art: 'dandelion',
    tools: ['about-me', 'focus', 'dandelion', 'dear-me', 'smart-goal', 'diary'],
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

// —— 焦虑之旅：二十一天，三章（公园小路 → 池塘边 → 海边），一天一站 ——

export type JourneyStepKind = 'write' | 'list' | 'chips' | 'breath' | 'date' | 'routine' | 'recap';
export interface JourneyStep {
  id: string;
  kind: JourneyStepKind;
  prompt: string;
  hint?: string;
  /** write：一行就够的 */
  short?: boolean;
  /** chips 的选项；routine 是工具 id */
  options?: string[];
  /** chips 只能挑一个 */
  single?: boolean;
  /** list 写几行 */
  count?: number;
  /** 这一步上面先摆出前面几天写的 */
  recall?: { day: string; step: string; label: string }[];
  /** 打开时先填上前面哪天写的 */
  prefill?: { day: string; step: string };
  /** recap：把这一天前面几步拼成一句，{步 id} 换成写的 */
  template?: string;
  /** recap：额外摆出来的——这两周的焦虑记录、整条路 */
  stat?: 'anxiety' | 'journey';
  /** 可以空着往下走 */
  optional?: boolean;
  /** 走完这一天顺手做的：封进烦恼匣子、排进每日例行 */
  effect?: 'seal-worries' | 'routine';
}
export interface JourneyDay {
  id: string;
  n: number;
  /** 第几章（0 起） */
  chapter: number;
  title: string;
  intro: string;
  /** 这一天收下的东西：插画（art.ts）和名字 */
  item: string;
  itemName: string;
  steps: JourneyStep[];
}
export const JOURNEY_CHAPTERS: { id: string; name: string; theme: string; desc: string; color: string }[] = [
  { id: 'path', name: '公园小路', theme: '认识它', desc: '把它看清楚：叫什么、什么时候来、在身上哪儿、说些什么。', color: '#4f9e95' },
  { id: 'pond', name: '池塘边', theme: '对付它', desc: '一天一招，招招落成你手里的动作。', color: '#4f8fcf' },
  { id: 'beach', name: '海边', theme: '带着它往前走', desc: '回头对一对前两周写下的，再往前定下一步。', color: '#6f78c4' },
];
/** 它来的时候身上的反应 */
export const JOURNEY_BODY = ['心跳快', '胸口闷', '喉咙发紧', '胃紧', '肩膀硬', '手抖', '手心出汗', '头胀', '腿软', '脑子一直转', '整夜翻来覆去', '坐立难安'];
/** 第 14 天能排进每日例行的工具 */
export const JOURNEY_ROUTINE: MindToolId[] = ['breath', 'ground54321', 'anxiety-log', 'worry-box', 'walk', 'meditate', 'taichi'];

export const JOURNEY_DAYS: JourneyDay[] = [
  {
    id: 'd1', n: 1, chapter: 0, title: '认识我的焦虑', item: 'j-hat', itemName: '格子帽',
    intro: '出发第一天。先把它的样子写下来，往后二十天都要跟它打交道。',
    steps: [
      { id: 'name', kind: 'write', short: true, prompt: '给你的焦虑起个名字', hint: '小乌云、闹钟、那只狗……叫什么都行。' },
      { id: 'look', kind: 'write', prompt: '它长什么样', hint: '多大、什么颜色、摸起来什么手感、待在哪儿。' },
      { id: 'last', kind: 'write', prompt: '它最近一次出现', hint: '几点、在哪、你正在做什么，它待了多久。' },
    ],
  },
  {
    id: 'd2', n: 2, chapter: 0, title: '我的焦虑诱因', item: 'j-pillow', itemName: '颈枕',
    intro: '它总在某几种时候冒头。今天把这些时候列出来。',
    steps: [
      { id: 'when', kind: 'chips', prompt: '它常在什么时候冒出来', hint: '有几样点几样，也能自己加。', options: ['考试前', '交作业前', '上课被点名', '人多的地方', '等人回消息', '睡前', '早上刚醒', '和家里人说话', '想到将来', '刷手机的时候', '一个人待着', '生病的时候'] },
      { id: 'three', kind: 'list', count: 3, prompt: '最近让它冒头的三件事', hint: '写清楚哪天、什么事：周三下午的数学小测……' },
    ],
  },
  {
    id: 'd3', n: 3, chapter: 0, title: '我的身体与焦虑', item: 'j-slippers', itemName: '毛绒拖鞋',
    intro: '它来的时候，身体会先报信。今天把这些信号认全。',
    steps: [
      { id: 'body', kind: 'chips', prompt: '它来的时候，身上有哪些反应', hint: '有几样点几样。', options: JOURNEY_BODY },
      { id: 'first', kind: 'write', prompt: '最先来的是哪一下', hint: '心跳先快、手先凉，还是胃先紧？认准最先那一下，往后它一冒头你就知道。' },
    ],
  },
  {
    id: 'd4', n: 4, chapter: 0, title: '我焦虑的想法', item: 'j-scarf', itemName: '条纹围巾',
    intro: '它在你脑子里会说话。今天把它的原话抄下来。',
    steps: [
      { id: 'words', kind: 'write', prompt: '它在你脑子里说的原话', hint: '一字一句写下来，像抄录音：「这次肯定考砸」「他们都在看我」……' },
      { id: 'when', kind: 'write', short: true, prompt: '它最常在什么时候说这句', hint: '几点、在做什么。' },
      { id: 'did', kind: 'write', prompt: '带着这句话，你照样做成过的一件事', hint: '哪天、做成了什么，越具体越好。' },
    ],
  },
  {
    id: 'd5', n: 5, chapter: 0, title: '我的反应与应对', item: 'j-sunglasses', itemName: '墨镜',
    intro: '它一来，你总会做点什么。今天把你的做法摆出来，挑出最管用的那一招。',
    steps: [
      { id: 'usual', kind: 'chips', prompt: '它来了以后，你通常会做什么', hint: '照实点。', options: ['刷手机', '躲进被子', '拖着', '吃东西', '找人说', '出门走走', '硬着头皮先做', '睡一觉', '听歌', '做呼吸', '写下来', '收拾东西'] },
      { id: 'best', kind: 'write', prompt: '哪一次你的做法最管用', hint: '那一次做了什么，过了多久缓过来。' },
    ],
  },
  {
    id: 'd6', n: 6, chapter: 0, title: '隐藏的焦虑放大器', item: 'j-bear', itemName: '小熊',
    intro: '有些事会悄悄把它放大：熬夜、空着肚子、刷到半夜。今天把你的放大器找出来。',
    steps: [
      { id: 'amps', kind: 'chips', prompt: '这些里面，最近常有哪几样', hint: '有几样点几样。', options: ['熬夜', '咖啡奶茶喝多', '空着肚子', '刷手机到很晚', '一整天坐着', '屋里乱', '消息堆着', '事情堆到最后', '一整天待在屋里', '甜的吃太多'] },
      { id: 'fix', kind: 'write', prompt: '挑一样，这周就改', hint: '写清楚改成什么、从哪天起：「周一起十二点前放下手机」。' },
    ],
  },
  {
    id: 'd7', n: 7, chapter: 0, title: '我焦虑的根源', item: 'j-parasol', itemName: '遮阳伞',
    intro: '第一章最后一天。看看它是从哪段日子开始跟着你的，再把这一周画出来的它摆在一起。',
    steps: [
      { id: 'since', kind: 'write', prompt: '它最早是从什么时候开始跟着你的', hint: '那段日子发生了什么、你在哪、身边有谁。' },
      {
        id: 'week', kind: 'recap', prompt: '这一周你画出来的它',
        recall: [
          { day: 'd1', step: 'name', label: '名字' },
          { day: 'd1', step: 'look', label: '样子' },
          { day: 'd2', step: 'three', label: '冒头的事' },
          { day: 'd3', step: 'first', label: '最先的信号' },
          { day: 'd4', step: 'words', label: '它的原话' },
          { day: 'd5', step: 'best', label: '最管用的一招' },
          { day: 'd6', step: 'fix', label: '这周要改的' },
        ],
      },
    ],
  },
  {
    id: 'd8', n: 8, chapter: 1, title: '先让身体平静下来', item: 'j-wreath', itemName: '花环',
    intro: '第二章从身体开始。心跳快的时候，先把气息放长。',
    steps: [
      { id: 'breath', kind: 'breath', prompt: '跟着小猫呼吸一分钟', hint: '吸 4 秒、停 2 秒、呼 6 秒。' },
      { id: 'where', kind: 'write', short: true, prompt: '下一次它来，你在哪儿做这一分钟', hint: '教室后排、楼梯间、被窝里……先把地方想好。' },
    ],
  },
  {
    id: 'd9', n: 9, chapter: 1, title: '那句话响起来的时候', item: 'j-lavender', itemName: '薰衣草挂坠',
    intro: '第 4 天你抄下了它的原话。今天给这句话配一个动作：它一响，你就去做。',
    steps: [
      { id: 'words', kind: 'write', prompt: '它的原话', hint: '第 4 天写的带过来了，可以改。', prefill: { day: 'd4', step: 'words' } },
      { id: 'act', kind: 'write', prompt: '它一响，你立刻去做的事', hint: '写成一个动作：打开卷子做第一题、站起来喝口水、把消息发出去。' },
      { id: 'card', kind: 'recap', prompt: '你的这一招', template: '它说「{words}」，我就{act}。' },
    ],
  },
  {
    id: 'd10', n: 10, chapter: 1, title: '为担忧腾出空间', item: 'j-bottle', itemName: '水壶',
    intro: '担心的事一整天跟着你转。今天把它们全写下来，封进烦恼匣子，一周后打开看。',
    steps: [
      { id: 'worries', kind: 'list', count: 5, prompt: '这会儿在转的担心，一条一件', hint: '写几条算几条。走完今天，它们会封进烦恼匣子，一周后打开。', effect: 'seal-worries' },
      { id: 'today', kind: 'write', prompt: '这里头今天就能动手的一件', hint: '写下来，今天把它做掉。' },
    ],
  },
  {
    id: 'd11', n: 11, chapter: 1, title: '去做你一直躲着的事', item: 'j-sneakers', itemName: '运动鞋',
    intro: '它最大的本事是让你躲。今天挑一件躲了很久的事，定下哪天去做。',
    steps: [
      { id: 'what', kind: 'write', prompt: '你一直躲着的那件事', hint: '回一条消息、去问老师一道题、打一个电话……' },
      { id: 'first', kind: 'write', short: true, prompt: '做这件事的第一个动作', hint: '写到手能动：打开对话框、走到办公室门口。' },
      { id: 'when', kind: 'date', prompt: '哪天去做', hint: '一周以内。' },
    ],
  },
  {
    id: 'd12', n: 12, chapter: 1, title: '给身体加满电', item: 'j-necklace', itemName: '爱心项链',
    intro: '睡够、吃饱、动起来，它就小一圈。今天挑两样，今天之内做完。',
    steps: [
      { id: 'pick', kind: 'chips', prompt: '今天要做的两样', hint: '挑两样，也能多挑。', options: ['出门走 20 分钟', '跳绳或开合跳 3 分钟', '冷水洗把脸', '吃一顿正经饭', '晒 15 分钟太阳', '十二点前躺下', '喝够 6 杯水', '打一套西瓜太极拳'] },
      { id: 'when', kind: 'write', short: true, prompt: '什么时候做', hint: '写到几点：放学后 5 点、晚饭后。' },
    ],
  },
  {
    id: 'd13', n: 13, chapter: 1, title: '为下一次做准备', item: 'j-cushion', itemName: '爱心靠垫',
    intro: '把这两周攒下的招数排成一张卡。下一次它来，照着卡一步步做。',
    steps: [
      {
        id: 'plan', kind: 'list', count: 3, prompt: '下一次它来，你按顺序做的三件事', hint: '第一件、第二件、第三件，从上面挑。',
        recall: [
          { day: 'd3', step: 'first', label: '它来的信号' },
          { day: 'd5', step: 'best', label: '最管用的一招' },
          { day: 'd8', step: 'where', label: '呼吸一分钟的地方' },
          { day: 'd9', step: 'act', label: '那句话一响就去做的' },
        ],
      },
    ],
  },
  {
    id: 'd14', n: 14, chapter: 1, title: '准备好独自练习', item: 'j-hammock', itemName: '吊床',
    intro: '第二章最后一天。把最顺手的几样排进每日例行，往后每天自己练。',
    steps: [
      { id: 'routine', kind: 'routine', prompt: '挑几样排进每日例行', hint: '走完今天，它们会出现在心理首页的每日例行里。', options: JOURNEY_ROUTINE, effect: 'routine' },
      { id: 'card', kind: 'recap', prompt: '你的应对卡', recall: [{ day: 'd13', step: 'plan', label: '它来了照着做' }, { day: 'd9', step: 'act', label: '那句话一响' }] },
    ],
  },
  {
    id: 'd15', n: 15, chapter: 2, title: '再看看它', item: 'j-card1', itemName: '码头明信片',
    intro: '第三章到海边了。两周过去，再看一眼它现在的样子。',
    steps: [
      { id: 'now', kind: 'write', prompt: '它现在长什么样', hint: '大了、小了、换了颜色？写现在的样子。', recall: [{ day: 'd1', step: 'name', label: '它的名字' }, { day: 'd1', step: 'look', label: '第 1 天的样子' }] },
      { id: 'most', kind: 'write', prompt: '这两周它出现最凶的一次', hint: '哪天、什么事，你当时做了什么。' },
    ],
  },
  {
    id: 'd16', n: 16, chapter: 2, title: '身体的信号', item: 'j-card2', itemName: '小岛明信片',
    intro: '两周前你认过一遍身体的信号。今天再认一遍，对一对。',
    steps: [
      { id: 'body', kind: 'chips', prompt: '这几天它来的时候，身上有哪些反应', hint: '上面是第 3 天点的。', options: JOURNEY_BODY, recall: [{ day: 'd3', step: 'body', label: '第 3 天' }] },
      { id: 'first', kind: 'write', prompt: '信号一来，你现在先做什么', hint: '写这两周你真做过的。' },
    ],
  },
  {
    id: 'd17', n: 17, chapter: 2, title: '那句话后来怎样', item: 'j-card3', itemName: '沙路明信片',
    intro: '第 4 天它说的那句话，第 9 天你给它配了动作。今天看看它后来怎样。',
    steps: [
      { id: 'status', kind: 'chips', single: true, prompt: '这句话现在', options: ['还常响', '少多了', '换了一句'], recall: [{ day: 'd9', step: 'words', label: '它的原话' }, { day: 'd9', step: 'act', label: '你配的动作' }] },
      { id: 'now', kind: 'write', optional: true, prompt: '它最近一次说的原话', hint: '换了一句就写新的，还是那句就写它最近一次响起是什么时候。' },
    ],
  },
  {
    id: 'd18', n: 18, chapter: 2, title: '担忧与日常习惯', item: 'j-card4', itemName: '椰林明信片',
    intro: '看看这两周的记录，再看看第 6 天、第 12 天定下的习惯改得怎样。',
    steps: [
      { id: 'stat', kind: 'recap', prompt: '这两周的记录', stat: 'anxiety', recall: [{ day: 'd6', step: 'fix', label: '第 6 天要改的' }, { day: 'd12', step: 'pick', label: '第 12 天加满电的' }] },
      { id: 'kept', kind: 'write', prompt: '这两周改成了的习惯', hint: '改成了哪样、现在每天什么样。' },
    ],
  },
  {
    id: 'd19', n: 19, chapter: 2, title: '说好的那件事', item: 'j-card5', itemName: '海湾明信片',
    intro: '第 11 天你定下要去做那件躲着的事。今天对账。',
    steps: [
      { id: 'result', kind: 'chips', single: true, prompt: '那件事', options: ['做完了', '做了一半', '换了日子'], recall: [{ day: 'd11', step: 'what', label: '那件事' }, { day: 'd11', step: 'when', label: '说好的日子' }] },
      { id: 'after', kind: 'write', prompt: '做的时候发生了什么', hint: '真实发生的，和你之前想的对一对。' },
      { id: 'next', kind: 'write', prompt: '下一件要去做的事，哪天', hint: '再挑一件，写上日子。' },
    ],
  },
  {
    id: 'd20', n: 20, chapter: 2, title: '往前看', item: 'j-card6', itemName: '山谷明信片',
    intro: '它小下去以后，多出来的力气用在哪？',
    steps: [
      { id: 'three', kind: 'list', count: 3, prompt: '接下来要去做的三件事', hint: '想了很久的那些：报名、出发、学会……' },
      { id: 'start', kind: 'date', prompt: '第一件哪天开始', hint: '挑一个日子，钉死。' },
    ],
  },
  {
    id: 'd21', n: 21, chapter: 2, title: '致敬你的旅程', item: 'j-card7', itemName: '海浪明信片',
    intro: '二十一天，从公园小路走到了海边。坐下来，听一会儿海。',
    steps: [
      { id: 'all', kind: 'recap', prompt: '这一路你写下的', stat: 'journey' },
      { id: 'letter', kind: 'write', prompt: '写给三周前刚出发的自己', hint: '告诉Ta这一路你做成了什么。' },
    ],
  },
];
export const journeyDayOf = (id: string | undefined) => JOURNEY_DAYS.find((d) => d.id === id);

export interface JourneyEntry {
  day: string;
  /** 第一次走完的时刻和那天（节律日）：下一天从这天的第二天起开 */
  at: number;
  date: string;
  /** 后来改过 */
  editedAt?: number;
  answers: Record<string, string | string[]>;
}

/** 焦虑之旅走到哪：走完几天、下一天是哪天、今天开了吗（上一天走完的第二天开） */
export function journeyProgress(data: MindData, today: string): { done: number; next: JourneyDay | null; open: boolean } {
  let done = 0;
  while (done < JOURNEY_DAYS.length && data.journeyDays.some((e) => e.day === JOURNEY_DAYS[done]!.id)) done += 1;
  const next = JOURNEY_DAYS[done] ?? null;
  const prev = done > 0 ? data.journeyDays.find((e) => e.day === JOURNEY_DAYS[done - 1]!.id) : undefined;
  return { done, next, open: !!next && (!prev || prev.date < today) };
}

/** 某天某一步写下的（列表、多选用"、"连起来） */
export function journeyAnswer(data: MindData, day: string, step: string): string {
  const v = data.journeyDays.find((e) => e.day === day)?.answers[step];
  if (Array.isArray(v)) return v.map((x) => x.trim()).filter(Boolean).join('、');
  return (v ?? '').trim();
}

/** 旧版焦虑之旅（公园里七站路）：写过的还留在 MindData.journey 里，新版页面最底下照样能翻 */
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

// —— 关于我：五章，一题一题写 ——

export interface AboutQuestion {
  id: string;
  q: string;
  hint: string;
}
export interface AboutChapter {
  id: string;
  name: string;
  desc: string;
  questions: AboutQuestion[];
}

export const ABOUT_ME: AboutChapter[] = [
  {
    id: 'like',
    name: '喜欢的',
    desc: '让你眼睛一亮的那些东西。',
    questions: [
      { id: 'food', q: '最喜欢吃的一样东西', hint: '具体到哪家店、哪道菜、什么时候吃最香。' },
      { id: 'song', q: '最近单曲循环的一首歌', hint: '歌名，再写哪一句最戳你。' },
      { id: 'weather', q: '最喜欢的季节和天气', hint: '秋天的下午、刚下过雨的傍晚、下雪的早上……' },
      { id: 'place', q: '待着最舒服的地方', hint: '被窝、图书馆靠窗的位子、某家店的角落……' },
      { id: 'laugh', q: '最近一次笑出声', hint: '因为什么、和谁、在哪。' },
    ],
  },
  {
    id: 'good',
    name: '擅长的',
    desc: '你手里已经有的本事。',
    questions: [
      { id: 'praise', q: '别人常夸你什么', hint: '把原话写下来。' },
      { id: 'fast', q: '你做起来比别人快的一件事', hint: '做题、收拾、找东西、哄人开心……' },
      { id: 'skill', q: '学会以后最得意的一样本事', hint: '花了多久、怎么学会的。' },
      { id: 'solved', q: '你替别人解决过的一个难题', hint: '当时怎么想到办法的。' },
    ],
  },
  {
    id: 'value',
    name: '看重的',
    desc: '你心里的那杆秤。',
    questions: [
      { id: 'friend', q: '你最看重朋友身上的哪一点', hint: '守约、有趣、说真话、靠得住……' },
      { id: 'own', q: '哪件事一定要你自己说了算', hint: '穿什么、学什么、和谁来往……' },
      { id: 'admire', q: '你最佩服的一个人', hint: '写名字，再写佩服Ta哪一点。' },
      { id: 'angry', q: '最让你火大的一类事', hint: '让你火大的，往往正是你最看重的。' },
    ],
  },
  {
    id: 'future',
    name: '要成为的',
    desc: '往前看，你要走到哪。',
    questions: [
      { id: 'tuesday', q: '三年后一个普通的周二', hint: '你在哪、几点起、在忙什么。' },
      { id: 'learn', q: '接下来要学会的一样本事', hint: '写清楚学到什么程度。' },
      { id: 'go', q: '要去的一个地方', hint: '和谁去、去做什么。' },
      { id: 'become', q: '十年后的你是什么样的人', hint: '三个词就够。' },
    ],
  },
  {
    id: 'manual',
    name: '我的说明书',
    desc: '写清楚你怎么运转，往后用自己更顺手。',
    questions: [
      { id: 'peak', q: '一天里精神最好的时段', hint: '几点到几点，留给最难的那件事。' },
      { id: 'fuel', q: '压力大时最管用的一样东西', hint: '一首歌、一顿饭、一个人、一段路。' },
      { id: 'cheer', q: '哪种夸奖最让你来劲', hint: '夸结果、夸努力、夸聪明，还是当着大家夸。' },
      { id: 'stuck', q: '做事最容易卡在哪一步', hint: '开头、中间还是收尾，写具体。' },
      { id: 'line', q: '一句让你立刻振作的话', hint: '谁说的都行，写原话。' },
    ],
  },
];
export const ABOUT_QUESTIONS: (AboutQuestion & { chapter: string })[] = ABOUT_ME.flatMap((c) => c.questions.map((q) => ({ ...q, chapter: c.id })));
export const aboutQuestionOf = (id: string) => ABOUT_QUESTIONS.find((q) => q.id === id);

export interface AboutAnswer {
  text: string;
  at: number;
}

/** 关于我写了几题 */
export const aboutCount = (data: MindData) => ABOUT_QUESTIONS.filter((q) => data.aboutMe[q.id]?.text.trim()).length;

// —— 专注计时器 ——

export interface FocusSession extends Stamp {
  /** 实际专注了几分钟 */
  minutes: number;
  /** 这一轮定的几分钟 */
  plan: number;
  /** 这一轮做什么 */
  task: string;
}
export const FOCUS_LENGTHS = [15, 25, 45, 60];
export const FOCUS_BREAK = 5;
/** 每天专注多少分钟：起步 50，达标那天能从第二天起往上加一轮（25 分钟），只往上加 */
export const FOCUS_GOAL_START = 50;
export const FOCUS_GOAL_STEP = 25;
export const FOCUS_GOAL_MAX = 600;

/** date 那天的专注目标（分钟）：往前找最近一次改的 */
export function focusGoalFor(data: MindData, date: string): number {
  let at = '';
  let goal = FOCUS_GOAL_START;
  for (const [from, n] of Object.entries(data.focusGoals)) {
    if (from <= date && from > at && Number.isFinite(n)) {
      at = from;
      goal = n;
    }
  }
  return Math.max(FOCUS_GOAL_STEP, Math.min(FOCUS_GOAL_MAX, Math.round(goal)));
}
export const focusMinutesOn = (data: MindData, date: string) => data.focus.filter((f) => f.date === date).reduce((a, f) => a + f.minutes, 0);

// —— 自豪的蒲公英 ——

export interface ProudMoment extends Stamp {
  text: string;
  /** 吹散的那一刻：同一朵上的种子一起吹散，值相同；还长在花上的为空 */
  blownAt?: number;
}
/** 一朵蒲公英攒满这么多颗种子就能吹 */
export const DANDELION_SEEDS = 12;

/** 连着几天写了自豪的事（今天写了从今天数，今天还空着从昨天数） */
export function proudStreak(data: MindData, today: string): number {
  const days = new Set(data.proud.map((p) => p.date));
  let day = days.has(today) ? today : shiftDate(today, -1);
  let n = 0;
  while (days.has(day) && n < 3650) {
    n += 1;
    day = shiftDate(day, -1);
  }
  return n;
}

// —— 亲爱的自己：写给过去、现在、将来的自己 ——

export type LetterTo = 'past' | 'now' | 'future';
export const LETTER_TO: { key: LetterTo; label: string; hint: string }[] = [
  { key: 'past', label: '过去的我', hint: '挑一个具体的时候：那时的你在扛什么、后来怎样了，现在的你要跟Ta说什么。' },
  { key: 'now', label: '现在的我', hint: '这阵子你做成了什么、正在啃哪块硬骨头、接下来要拿下哪一件。' },
  { key: 'future', label: '将来的我', hint: '到拆信那天，你要已经做到什么。把今天的打算原原本本写给Ta，到时候对账。' },
];
export const letterToOf = (key: string | undefined) => LETTER_TO.find((l) => l.key === key);

export interface Letter extends Stamp {
  to: LetterTo;
  /** 写给哪个时候的自己（"高三那年的我"）；空着就用 LETTER_TO 的说法 */
  whom?: string;
  text: string;
  /** 信纸的颜色（DIARY_PAPERS 的 key） */
  paper: string;
  /** 写给将来的：哪天拆 */
  openOn?: string;
  openedAt?: number;
}
/** 封着的：写给将来、等着拆的 */
export const letterSealed = (l: Letter) => l.to === 'future' && !!l.openOn && !l.openedAt;

// —— SMART 目标 ——

export interface GoalHabit {
  id: string;
  text: string;
}
export interface SmartGoal {
  id: string;
  at: number;
  /** 定下的那天 */
  date: string;
  /** 想要的（一句话） */
  dream: string;
  /** S 具体：做成什么 */
  specific: string;
  /** M 怎么算做到 */
  measure: string;
  /** M 的数字：目标多少、单位、现在到了多少（都可以空着） */
  target?: number;
  unit?: string;
  progress?: number;
  /** A 凭什么做得到：手里已经有的 */
  means: string;
  /** R 为什么要紧 */
  why: string;
  /** T 截止日 */
  due: string;
  /** 每天的动作 */
  habits: GoalHabit[];
  /** 每天打勾的动作 id */
  log: Record<string, string[]>;
  /** 拿下的那一刻和那天（节律日） */
  doneAt?: number;
  doneOn?: string;
}
export const SMART_LETTERS: { key: 'specific' | 'measure' | 'means' | 'why' | 'due'; letter: string; label: string; hint: string; color: string }[] = [
  { key: 'specific', letter: 'S', label: '具体要做成什么', hint: '写成一个看得见的结果：「六月前四级考过 500 分」。', color: '#f08a52' },
  { key: 'measure', letter: 'M', label: '怎么算做到', hint: '用数字说话。能填就把目标数和单位填上，往后一路记进度。', color: '#f6c94c' },
  { key: 'means', letter: 'A', label: '凭什么做得到', hint: '你手里已经有的：时间、本事、资料、帮得上忙的人。', color: '#6fbf5a' },
  { key: 'why', letter: 'R', label: '为什么对你要紧', hint: '做成以后，你的日子哪里会变。', color: '#7cb3dc' },
  { key: 'due', letter: 'T', label: '哪天之前做到', hint: '挑一个日子，钉死。', color: '#b9a6ec' },
];

/** 这个目标连着几天把每天的动作全勾上（今天勾全了从今天数，今天还差着从昨天数） */
export function goalStreak(goal: SmartGoal, today: string): number {
  if (!goal.habits.length) return 0;
  const full = (d: string) => goal.habits.every((h) => goal.log[d]?.includes(h.id));
  let day = full(today) ? today : shiftDate(today, -1);
  let n = 0;
  while (full(day) && n < 3650 && day >= goal.date) {
    n += 1;
    day = shiftDate(day, -1);
  }
  return n;
}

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
  /** 旧版七站路写下的（只留着翻） */
  journey: JourneyLog[];
  /** 焦虑之旅：走完的每一天 */
  journeyDays: JourneyEntry[];
  safeCorner: SafeCorner | null;
  sessions: MindSession[];
  /** 关于我：题目 id → 写下的 */
  aboutMe: Record<string, AboutAnswer>;
  /** 专注计时器做完的每一轮 */
  focus: FocusSession[];
  /** 每天专注多少分钟：从哪天起（键）改成多少（值）。只往上加 */
  focusGoals: Record<string, number>;
  /** 自豪的蒲公英：每一颗种子 */
  proud: ProudMoment[];
  /** 亲爱的自己：写给自己的信 */
  letters: Letter[];
  /** SMART 目标 */
  goals: SmartGoal[];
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
    journeyDays: [],
    safeCorner: null,
    sessions: [],
    aboutMe: {},
    focus: [],
    focusGoals: {},
    proud: [],
    letters: [],
    goals: [],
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
    journeyDays: arr<JourneyEntry>(m.journeyDays).map((e) => ({ ...e, answers: rec<string | string[]>(e.answers) })),
    safeCorner: m.safeCorner && typeof m.safeCorner === 'object' ? m.safeCorner : null,
    sessions: arr(m.sessions),
    aboutMe: rec<AboutAnswer>(m.aboutMe),
    focus: arr(m.focus),
    focusGoals: rec<number>(m.focusGoals),
    proud: arr(m.proud),
    letters: arr(m.letters),
    goals: arr<SmartGoal>(m.goals).map((g) => ({ ...g, habits: arr<GoalHabit>(g.habits), log: rec<string[]>(g.log) })),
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

/** 那天做了哪些事（抑郁日志勾的、散步、习惯、愉快活动、感恩罐、呼吸冥想太极、专注、自豪的事、目标打卡） */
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
  for (const f of data.focus) add(f.date, '专注');
  for (const p of data.proud) add(p.date, '写自豪的事');
  for (const g of data.goals) for (const [d, ids] of Object.entries(g.log)) if (ids.length) add(d, '目标打卡');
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
  if (data.journeyDays.length) {
    const jp = journeyProgress(data, today);
    const ja = (day: string, step: string, n = 60) => clip(journeyAnswer(data, day, step), n);
    lines.push(
      `焦虑之旅：走完 ${jp.done}/${JOURNEY_DAYS.length} 天${jp.next ? `；下一天是第 ${jp.next.n} 天「${jp.next.title}」，${jp.open ? '今天就能走' : '明天开'}` : '，全部走完了'}`,
    );
    const parts = [
      ja('d1', 'name', 20) && `焦虑的名字：${ja('d1', 'name', 20)}${ja('d1', 'look') ? `（${ja('d1', 'look')}）` : ''}`,
      ja('d2', 'three') && `让它冒头的事：${ja('d2', 'three')}`,
      ja('d3', 'first') && `它来时最先的信号：${ja('d3', 'first')}`,
      (ja('d9', 'words') || ja('d4', 'words')) && `它说的原话：「${ja('d9', 'words') || ja('d4', 'words')}」${ja('d9', 'act') ? `，说好它一响就${ja('d9', 'act')}` : ''}`,
      ja('d11', 'what') && `说好要去做的躲着的事：${ja('d11', 'what')}${ja('d11', 'when') ? `（${md(ja('d11', 'when'))}）` : ''}${ja('d19', 'result') ? `→ ${ja('d19', 'result')}` : ''}`,
      ja('d13', 'plan') && `它来了照着做：${ja('d13', 'plan')}`,
      ja('d19', 'next') && `下一件要去做的：${ja('d19', 'next')}`,
      ja('d20', 'three') && `往前要做的三件事：${ja('d20', 'three')}${ja('d20', 'start') ? `（${md(ja('d20', 'start'))}开始）` : ''}`,
    ].filter(Boolean);
    for (const x of parts) lines.push(`- ${x}`);
  } else {
    const named = data.journey.find((l) => l.stop === 'gate');
    if (named?.text) lines.push(`你给焦虑起的名字和样子：${clip(named.text, 80)}`);
  }
  if (data.safeCorner?.answers.place) lines.push(`安心角落：${clip(data.safeCorner.answers.place, 40)}${data.safeCorner.answers.words ? `；在那里做：${clip(data.safeCorner.answers.words, 40)}` : ''}`);
  const page = data.diary.filter((p) => inRange(p.date) && p.text.trim()).at(-1);
  if (page) lines.push(`最近一页日记（${md(page.date)}）：${clip(page.text.trim(), 160)}`);
  const goals = data.goals.filter((g) => !g.doneOn);
  if (goals.length) {
    lines.push('SMART 目标：');
    for (const g of goals.slice(-5)) {
      const left = daysBetween(today, g.due);
      const num = g.target ? `；进度 ${g.progress ?? 0}/${g.target}${g.unit ?? ''}` : '';
      const doneToday = g.log[today] ?? [];
      const habits = g.habits.length ? `；每天：${g.habits.map((h) => `${h.text}${doneToday.includes(h.id) ? '✓' : ''}`).join('、')}，连着全勾 ${goalStreak(g, today)} 天` : '';
      lines.push(`- ${clip(g.specific || g.dream, 50)}（${md(g.due)}截止，${left >= 0 ? `还有 ${left} 天` : `过了 ${-left} 天`}）${g.measure ? `；怎么算做到：${clip(g.measure, 40)}` : ''}${num}${habits}${g.why ? `；为什么要紧：${clip(g.why, 40)}` : ''}`);
    }
  }
  const won = data.goals.filter((g) => g.doneOn && inRange(g.doneOn));
  if (won.length) lines.push(`最近拿下的目标：${won.map((g) => clip(g.specific || g.dream, 30)).join('；')}`);
  const focus = data.focus.filter((f) => inRange(f.date));
  if (focus.length) {
    const todayMin = focusMinutesOn(data, today);
    const tasks = [...new Set(focus.slice(-6).map((f) => f.task).filter(Boolean))];
    lines.push(`专注：${focus.length} 轮，一共 ${focus.reduce((a, f) => a + f.minutes, 0)} 分钟；今天 ${todayMin}/${focusGoalFor(data, today)} 分钟${tasks.length ? `；最近在做：${tasks.map((t) => clip(t, 20)).join('、')}` : ''}`);
  }
  const proud = data.proud.filter((p) => inRange(p.date)).slice(-6);
  if (proud.length) lines.push(`自豪的蒲公英（连着写了 ${proudStreak(data, today)} 天）：${proud.map((p) => `${md(p.date)} ${clip(p.text, 40)}`).join('；')}`);
  const letters = data.letters.filter((l) => inRange(l.date) && !letterSealed(l)).slice(-3);
  if (letters.length) lines.push(`写给自己的信：${letters.map((l) => `写给${l.whom || letterToOf(l.to)?.label}（${md(l.date)}）：${clip(l.text, 80)}`).join('；')}`);
  const sealedLetters = data.letters.filter(letterSealed);
  if (sealedLetters.length) lines.push(`封着的信（写给将来的自己，内容到日子才拆）：${sealedLetters.map((l) => `${md(l.openOn!)}拆`).join('、')}`);
  const about = ABOUT_QUESTIONS.filter((q) => data.aboutMe[q.id]?.text.trim());
  if (about.length) lines.push(`关于我（写了 ${about.length}/${ABOUT_QUESTIONS.length} 题）：${about.map((q) => `${q.q}——${clip(data.aboutMe[q.id]!.text.trim(), 40)}`).join('；')}`);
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
