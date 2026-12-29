import type { Anniversary } from '../anniversary.ts';
import type { HHMM, SyncMeta } from './common.ts';
import type { BudgetSettings, HealthSettings, HouseworkSettings } from './life.ts';
import type { PlannerSettings } from './planner.ts';
import type { WeatherProviderChoice } from '../weather.ts';

/**
 * SillyTavern V2/V3 角色卡里保留的字段，导入导出时一一对应：
 * description / personality / scenario / first_mes / alternate_greetings / mes_example /
 * system_prompt / post_history_instructions / creator_notes / tags / creator / character_version。
 * 角色卡内嵌的 character_book 导入时拆成独立的世界书，再通过 lorebookIds 绑定。
 */
export interface StCardFields {
  description: string;
  personality: string;
  scenario: string;
  firstMes: string;
  alternateGreetings: string[];
  /** 示例对话，ST 习惯用 <START> 分段 */
  mesExample: string;
  /** 角色卡自带的 system prompt，可在预设里选择是否覆盖主提示 */
  systemPrompt: string;
  postHistoryInstructions: string;
  creatorNotes: string;
  tags: string[];
  creator?: string;
  characterVersion?: string;
  /**
   * 角色卡 data.extensions 原样保存（depth_prompt、world、talkativeness、regex_scripts……）。
   * depth_prompt 在拼提示词时按深度插入；其余导出时原样写回。
   */
  extensions: Record<string, unknown>;
  /** data 里其他没有对应字段的内容（V3 的 assets、nickname、group_only_greetings、creation_date……），导出时原样写回 */
  extra: Record<string, unknown>;
}

/** 拼提示词实际使用的角色卡字段；导出附件和界面配置不属于云端生成上下文。 */
export type PromptCardFields = Pick<StCardFields,
  'description' | 'personality' | 'scenario' | 'mesExample' | 'systemPrompt' | 'postHistoryInstructions' | 'characterVersion' | 'extensions'>;

/** 主动消息的性格：决定频率（没有条数上限，来几次只看性格和打开了哪些时段） */
export type ProactivePersonality = 'clingy' | 'balanced' | 'independent';

export interface CharacterVoice {
  /** 以前按连接选 TTS 时的连接 id，已不再使用：语音合成统一用 API 设置里"语音合成"功能的渠道（旧数据里可能还有） */
  connectionId?: string | null;
  /**
   * 音色：
   * - OpenAI 兼容 / 硅基流动：voice 字段（如 FunAudioLLM/CosyVoice2-0.5B:claire，或上传音色得到的 speech:…）
   * - MiniMax：voice_id；Fish Audio：reference_id（模型页上的 id）
   * - GPT-SoVITS：参考音频在服务器上的路径（ref_audio_path）
   */
  voiceId: string;
  voiceLabel: string;
  speed: number;
  pitch?: number;
  /** 表情 → TTS 情绪参数，例如 { blush: 'shy', sad: 'sad' }。没写的表情按服务商的默认映射 */
  emotionMap: Record<string, string>;
  /** 这个角色单独用的 TTS 模型；为空时用 API 设置里"语音合成"的模型 */
  model?: string;
  /** 基础说话风格（CosyVoice 的指令、gpt-4o-mini-tts 的 instructions），例如"温柔、语速稍慢" */
  style?: string;
  /** 仅 GPT-SoVITS：参考音频里说的话、语言（zh / ja / en …） */
  refText?: string;
  refLang?: string;
}

export interface CharacterProactive {
  enabled: boolean;
  personality: ProactivePersonality;
  quietHours: { start: HHMM; end: HHMM };
  /** 开启的触发器 id，见 ProactiveTriggerId */
  triggers: string[];
  /** 允许 AI 主动来电（叫醒、想你了） */
  allowCalls: boolean;
  /** 允许 AI 主动发"自拍"（走 NovelAI） */
  allowSelfies: boolean;
  /** 后来加的触发器里已经替这个角色打开过的（ADDED_PROACTIVE_TRIGGERS）：只打开一次，之后你关掉就一直关着 */
  addedTriggers?: string[];
}

/** 由总结智能体维护的关系状态 */
export interface Relationship {
  affection: number;
  mood: string;
  /** 她怎么叫你 */
  userNickname: string;
  /** 你怎么叫她 */
  charNickname: string;
  metAt: number;
  /** 纪念日（回忆页里加、改，每年或每月过） */
  anniversaries: Anniversary[];
  milestones: { label: string; at: number }[];
}

/**
 * 同人角色：NovelAI 认得她（Danbooru 上有她的角色 tag），生图时直接写角色 tag 和作品 tag，
 * 不用一条条描述长相（设计文档 §10.4）。原创角色不打这个标记，长相靠外观 tags。
 */
export interface CharacterFandom {
  /** 角色设定里打上了"同人"标记 */
  enabled: boolean;
  /** 角色 tag，例如 hatsune miku、rem (re:zero) */
  characterTag: string;
  /** 作品 tag，例如 vocaloid、re:zero kara hajimeru isekai seikatsu */
  copyrightTag: string;
}

/**
 * 她那边的天气：她住在哪座城市。不写 = 和你在同一个地方，用你那边的天气。
 * 例如住在国内的角色写"上海"：国内的城市用和风天气（填了 Key 时），其他地方用 Open-Meteo
 */
export interface CharacterWeather {
  city: string;
  provider?: WeatherProviderChoice;
}

/**
 * 主动写日记：开着时每晚 22:00（按"环境与作息"的时区）按今天的节律写一篇当天的日记。
 * 写的是Ta自己的一天（不全围着你转），可以配一张图。
 */
export interface CharacterDiary {
  enabled: boolean;
  /** 配图（默认开）：模型觉得这一天值得画时写一句画面，手机用"生图"画 */
  image?: boolean;
}

/**
 * 聚焦主题首页的音乐（没有 = 没设）：Ta的首页歌单，进聚焦首页时放不放。
 * 每个歌单放到哪首、第几秒记在这台设备上（apps/web 的 services/focusMusic.ts），下次接着放，不从第一首开始。
 */
export interface CharacterHomeMusic {
  /**
   * 首页歌单。key：playlist:网易云歌单 id、album:专辑 id、q:搜索词（搜到的歌就是歌单）、liked（一起喜欢的歌）；
   * name 是显示的名字
   */
  playlist: { key: string; name: string } | null;
  /** 进聚焦首页就开始放 */
  autoplay: boolean;
  /** 自动放只在戴着耳机时（认得出耳机时才放） */
  headphonesOnly: boolean;
}

/** Ta手头宽不宽裕：决定Ta吃什么、去哪、买东西犹不犹豫 */
export type MoneyLevel = 'poor' | 'tight' | 'ordinary' | 'comfortable' | 'rich';

/**
 * 角色的经济（设计文档 §9.18，没有 = 不提）：Ta用什么钱、手头宽不宽裕、每月进账多少、钱从哪来。
 * 普通家庭的大学生用"元"，每月一点生活费，吃饭多去食堂和平价的店；以 AI 为设定的角色把 token 当钱（只是Ta世界里的设定，
 * 和真实的 API 用量无关）。聊天、一起做事、主动消息里写进"家务和健康"那一块，排Ta今天的三餐（节律）时也带上。
 */
export interface CharacterMoney {
  enabled: boolean;
  /** Ta用的钱：元 / token / 自己写（金币、灵石……） */
  unit: string;
  level: MoneyLevel;
  /** 每月进账：生活费、工资、额度（可以不填） */
  monthly: number | null;
  /** 一句话：钱从哪来、平时怎么花（"普通家庭，爸妈每月给 1800 生活费，周末做家教"） */
  note: string;
  /** 每个月的开销计划：钱都花在哪（伙食、房租、交通、爱好、存起来……；AI 的 token 花在说话、思考、学习……） */
  spending?: MoneySpend[];
  /** 自动记账：每晚 21:00 按Ta今天的节律、经济和你们的聊天记当天的账（ledger.ts） */
  ledger?: boolean;
  /** 「节律」按角色卡写的（用的模型、什么时候写的）；自己填的没有 */
  writtenBy?: { model: string; at: number };
}

/** 开销计划里的一项：花在哪、每月大概多少、一句话 */
export interface MoneySpend {
  name: string;
  amount: number | null;
  note: string;
}

export interface Character extends SyncMeta {
  live2d?: import('./live2d.ts').CharacterLive2D;
  name: string;
  /** 界面和提示词里的人称；没有选择时用 Ta。 */
  pronoun: '他' | '她' | 'Ta';
  /** 资源 key（R2 内容哈希）；为空时用占位头像 */
  avatar: string | null;
  /** 角色主题色，界面点缀色跟随它 */
  accent: string;
  /** 占位立绘用的发色（导入立绘后不再需要） */
  hairColor: string;
  card: StCardFields;
  /** 绑给Ta的世界书；怎么算用不用见 loreScenes.ts */
  lorebookIds: string[];
  /** 绑给Ta的世界书只在这些场景用（世界书 id → 场景）；没写的是所有场景 */
  lorebookScenes?: Record<string, import('../loreScenes.ts').LoreSceneId[]>;
  /** Ta不用的：全局打开的、所有角色都用的、绑了所有场景的世界书，在这些场景不带（all 是哪里都不带） */
  lorebookSkips?: Record<string, import('../loreScenes.ts').LoreSceneId[] | 'all'>;
  presetId: string | null;
  /** 立绘（图片在本机素材库，这里只有元数据）；没有时用占位立绘 */
  portraits?: import('./sprite.ts').PortraitSet;
  /** NovelAI 外观基础 tags，生图提示词智能体会在此基础上补动作、服装、场景（同人角色可以只补角色 tag 认不全的地方） */
  appearanceTags: string;
  negativeTags: string;
  /** 同人标记和角色 tag、作品 tag；没有 = 原创 */
  fandom?: CharacterFandom;
  voice: CharacterVoice;
  proactive: CharacterProactive;
  relationship: Relationship;
  /** 她那边的天气（住在哪座城市）；没有 = 跟你一样 */
  weather?: CharacterWeather;
  /** 主动写日记（没有 = 不写） */
  diary?: CharacterDiary;
  /** 角色的经济（没有 = 不提） */
  money?: CharacterMoney;
  /** 聚焦主题首页的音乐：首页歌单、进首页就放（没有 = 没设） */
  homeMusic?: CharacterHomeMusic;
  /** 状态行，例如"在图书馆自习" */
  status: string;
  /**
   * 她此刻在哪：通常是她自己小世界里的地点（World.locations 的 id），由模拟作息更新；
   * 你带她去真实世界的地方时，暂时是那个真实地点，离开后回到她的世界
   */
  locationId: string | null;
}

/** 用户人设（ST 的 Persona） */
export interface Persona extends SyncMeta {
  name: string;
  avatar: string | null;
  description: string;
  isDefault: boolean;
  /** 家务系统（可以不开）：每天、每周要做的家务，"共同的家"按它列今天的清单 */
  housework?: HouseworkSettings;
  /** 健康系统（可以不开）：身体、目标、能练的方式和时间、食材和厨具，「健康计划」按它排计划 */
  health?: HealthSettings;
  /** 日程系统（可以不开）：接上邮箱和日程软件的 MCP，每天到点云端排这周和今天的计划 */
  planner?: PlannerSettings;
  /** 经济系统（可以不开）：每月能花多少、吃饭多少；健康计划排饭照它挑价位 */
  budget?: BudgetSettings;
  /** 生图（可以不填）：你入画时的长相、AI 画的立绘和它的 Vibe */
  image?: PersonaImage;
}

/**
 * "你"的生图设置：约会这类场景里你入画时用（生图预设里的 {{user_appearance}}），陪伴学习画你那边时也用；
 * 能像角色一样让 AI 写外观 tags、画一张立绘；开启 Vibe 时把立绘作为整张画面的视觉参考。
 */
export interface PersonaImage {
  /** NovelAI 外观 tags（人数和性别放最前面：1boy / 1girl，再写发型、发色、瞳色、体型……） */
  appearanceTags: string;
  negativeTags: string;
  /** 常穿的一套（画立绘时穿；入画时衣服由生图提示词按画面写） */
  outfitTags: string;
  /** AI 画的立绘 */
  portrait?: PersonaPortrait;
  vibe: PersonaVibe;
}

/** 立绘的 Vibe Transfer：入画时带上（NovelAI V4、V4.5） */
export interface PersonaVibe {
  enabled: boolean;
  /** 跟立绘有多像 0–1 */
  strength: number;
  /** 信息提取量 0–1：越高带过去的细节越多（构图也会跟着像）；改了要重新编码一次 */
  informationExtracted: number;
}

export interface PersonaPortrait {
  /** 本机素材库的 key */
  assetKey: string;
  width: number;
  height: number;
  gen: import('./sprite.ts').PortraitGen;
  /** 编码好的 Vibe（编码存在素材库）：按模型和信息提取量各一份，编码过就一直用它 */
  vibes?: { model: string; informationExtracted: number; assetKey: string }[];
}
