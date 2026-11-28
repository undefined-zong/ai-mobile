import type { ISODate } from './common.ts';

/**
 * 你（人设）的生活：可以分别打开的两套系统（设计文档 §9.12、§9.13）。
 * - 家务系统：每天、每周要做的家务。"共同的家"里按它列出今天的清单，做完勾上、拖着不做她都有反应，也影响聊天和记忆；
 * - 健康系统：身高体重、目标、能练的方式和时间、家里的食材、做饭时间和厨具。「健康计划」按它排这周和今天的健身、饮食计划。
 * 都挂在人设上（Persona.housework / Persona.health），关着的时候什么都不发给模型。
 */

/** 一件家务在一天里什么时候做 */
export type ChoreWhen = 'morning' | 'noon' | 'evening' | 'bedtime' | 'any';

/** 家务的种类：配图标，决定"没做时她会怎样"的默认值 */
export type ChoreKind = 'hygiene' | 'laundry' | 'cooking' | 'dishes' | 'cleaning' | 'trash' | 'tidy' | 'other';

/**
 * 没做的时候她会怎样（具体怎么说按她的性格；每一种的意思写在对话预设"家务：你怎么反应"那一块里，能改）：
 * - disgust 嫌弃（刷牙、洗澡这类卫生的事）
 * - no-date 不跟你出门约会（衣服没洗）
 * - miss-food 有点失落，想吃你亲手做的（做饭）
 * - nag 唠叨一句
 * - none 不在意
 * - custom 自己写（effectNote）
 */
export type ChoreEffect = 'disgust' | 'no-date' | 'miss-food' | 'nag' | 'none' | 'custom';

export interface ChoreDef {
  id: string;
  name: string;
  kind: ChoreKind;
  /** 每天 / 每周 */
  freq: 'daily' | 'weekly';
  /** 每天的：一天里哪几次（刷牙：早上、睡前）；每周的：那天什么时候做（只看第一个） */
  slots: ChoreWhen[];
  /** 每周的：固定哪几天（0 周日 … 6 周六）；空 = 哪天都行，每周做 perWeek 次 */
  days: number[];
  perWeek: number;
  /** 大概要多久（分钟） */
  minutes: number;
  effect: ChoreEffect;
  /** 补一句：自己写的反应（custom），或者给她的提示（做饭："最想吃你做的番茄牛腩"） */
  effectNote: string;
  /** 什么时候加的（之前的日子不算"没做"） */
  addedAt: number;
}

export interface HouseworkSettings {
  enabled: boolean;
  chores: ChoreDef[];
}

/** 家务的状态：待做 / 正在做 / 做完了 / 拖着（说了晚点做） */
export type ChoreStatus = 'todo' | 'doing' | 'done' | 'later';

/** 一件家务这一天的记录 */
export interface ChoreMark {
  status: ChoreStatus;
  /** 开始做的时间（正在做时） */
  startedAt?: number;
  doneAt?: number;
  /** 开始以后做了多久（秒）；直接勾上的没有 */
  spentSec?: number;
  /** 拖了几次、最后一次说晚点做的时间 */
  later?: number;
  laterAt?: number;
  /** 做饭做了什么之类的备注 */
  note?: string;
}

/** 健康计划里提到的一家店在地图上（App 按店名对上附近搜到的店） */
export interface MealSpot {
  name: string;
  /** 什么店（沙拉店、快餐店……，Google 地图上的种类） */
  type?: string;
  distanceKm?: number;
  mapsUri?: string;
}

/**
 * 只在某一天的一件事（不是每天、每周重复的家务）：健康计划里要提前做的饭（泡隔夜燕麦、晚饭多做一份当明天的便当）
 * 发到那天的家务里，"共同的家"照样能开始、打勾、拖；带着没来得及做时的备案
 */
export interface ExtraChore {
  id: string;
  name: string;
  kind: ChoreKind;
  slot: ChoreWhen;
  minutes: number;
  /** 从哪来（现在只有健康计划） */
  source: 'health';
  /** 给哪顿备的（"明天午饭"） */
  meal?: string;
  /** 怎么做 */
  steps?: string[];
  /** 没来得及做怎么办 */
  backup?: string;
  /** 备案里提到的附近的店 */
  backupSpot?: MealSpot;
}

/** 一个人设一天的家务记录（家务日从凌晨 4 点算起，同节律） */
export interface ChoreDay {
  personaId: string;
  date: ISODate;
  /** `${家务 id}:${什么时候}`（每天的）/ `${家务 id}:w`（每周的）/ `extra:${id}`（临时的）→ 记录 */
  marks: Record<string, ChoreMark>;
  /** 这一天临时的事（健康计划发来的要提前做的饭） */
  extra?: ExtraChore[];
}

export type HealthSex = 'male' | 'female';
export type FitTimeOfDay = 'morning' | 'noon' | 'evening' | 'any';
export type MealKey = 'breakfast' | 'lunch' | 'dinner';
/** 不自己做的那顿能不能带提前做好的（便当、隔夜燕麦）：能带也能热 / 能带但热不了 / 不带 */
export type HealthBento = 'heat' | 'cold' | 'off';

export interface HealthSettings {
  enabled: boolean;
  heightCm: number | null;
  weightKg: number | null;
  /** 目标体重（可以不填） */
  targetWeightKg: number | null;
  /** 年龄、性别只用来按心率估算消耗（可以不填） */
  age: number | null;
  sex: HealthSex | null;
  /** 目标：减脂、增肌……可以多写几句 */
  goal: string;
  /** 能接受的健身方式（"随便动动"时从这里挑，排计划时只用这些） */
  methods: string[];
  /** 一周里每天能练多久（分钟，0 = 那天不练），下标 0 是周日 */
  weekMinutes: number[];
  /** 一般什么时候练 */
  timeOfDay: FitTimeOfDay;
  /** 关于时间的补充（"周三要加班""周末上午最好"） */
  timeNote: string;
  /** 家里常有的食材 */
  ingredients: string[];
  /** 忌口、过敏 */
  avoid: string;
  /** 每顿能花多少分钟做饭（0 = 那顿不做饭：外食，或者吃提前做好带去的） */
  cookMinutes: Record<MealKey, number>;
  /** 做饭时间是 0 的那顿能不能带提前做好的（便当、隔夜燕麦），带去了能不能热 */
  bento: HealthBento;
  /** 有的厨具 */
  tools: string[];
  /**
   * 接了 Google 地图时，外食从附近真实的店里挑、要买的东西按附近超市和网店（Amazon、Kroger……）真能买到的写
   * （店名、种类、距离会发给「健康计划」的模型，地址和坐标不发）
   */
  nearby: boolean;
  /** 身体情况（旧伤、膝盖不好……） */
  note: string;
  /** 每天几点自动排今天的计划（你所在的时区；连了云端时云端排，PWA 关着也排；默认在日程计划之前） */
  runAt: string;
}

/**
 * 你的钱（人设的"钱和预算"，可以不开，设计文档 §9.18）：每月能花多少、其中吃饭多少。
 * 「健康计划」排饭时照它挑价位、估每顿多少钱，不超支；开着"让Ta知道"时聊天里她也知道你这个月手头怎么样。
 */
export interface BudgetSettings {
  enabled: boolean;
  /** 用什么钱：符号（¥、$、€……）或单位（元、日元……） */
  currency: string;
  /** 每个月能花的钱（房租这类固定开支以外的；可以不填） */
  monthly: number | null;
  /** 其中吃饭的（每月；可以不填） */
  food: number | null;
  /** 补一句：手头紧、哪天发工资、想省钱攒旅行…… */
  note: string;
  /** 聊天里让Ta知道你的预算（Ta会按它挑约会的地方、劝你别乱花） */
  inChat: boolean;
}

/** 共同存钱罐里的一笔：谁存的、多少（取出来是负数）、用的什么钱 */
export interface PiggyEntry {
  id: string;
  who: 'user' | 'char';
  amount: number;
  /** 这笔用的什么钱（Ta是 AI、用 token 当钱时就是 token） */
  unit: string;
  note: string;
  at: number;
  /** Ta每月自动存的那一笔：哪个月（YYYY-MM），同一个月只存一次 */
  month?: string;
}

/** 一个共同存钱罐：你和一个角色一起攒钱做一件事 */
export interface PiggyJar {
  id: string;
  characterId: string;
  /** 攒来做什么（"一起去海边""给猫买猫爬架"） */
  name: string;
  /** 目标（可以不填：就是一直攒） */
  target: number | null;
  /** 罐子用的什么钱：目标和进度按它算 */
  unit: string;
  /** Ta每月自动存多少（从Ta自己的钱里出，用Ta的钱算；0 = 不自动存） */
  charMonthly: number;
  entries: PiggyEntry[];
  createdAt: number;
  updatedAt: number;
  /** 攒够了、用掉了（收起来） */
  doneAt?: number;
}
