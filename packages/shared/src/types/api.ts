import type { SceneId } from '../scenes.ts';

/** 请求协议（各家的写法）。设置页里选的是渠道（ApiChannel），渠道决定用哪种协议 */
export type ConnectionKind =
  | 'openai' // OpenAI 格式（各家中转、硅基流动、Ollama……）
  | 'anthropic'
  | 'gemini'
  | 'deepseek' // DeepSeek 官方（OpenAI 格式；思考开关、推理强度、前缀续写按官网）
  | 'openrouter' // OpenRouter（OpenAI 格式；推理强度用它统一的 reasoning 参数，Claude 模型可以打开提示词缓存）
  | 'vertex' // Google Gemini Enterprise Agent Platform（原 Vertex AI，math-reader 里叫 Vertex Agent）：Gemini，用服务账号时也能调 DeepSeek 等开源模型
  | 'novelai'
  | 'workers-ai' // Cloudflare Workers AI（只能经 Worker 用）
  | 'minimax' // MiniMax 语音合成（t2a_v2）
  | 'volcengine' // 火山引擎豆包语音合成（v3 单向流式），支持声音复刻
  | 'fish-audio' // Fish Audio 语音合成
  | 'gpt-sovits' // 自建 GPT-SoVITS（api_v2 的 /tts）
  | 'google-maps'; // 你的真实世界：地理编码、附近地点、地图

export type Capability = 'chat' | 'vision' | 'embedding' | 'tts' | 'stt' | 'image' | 'maps';

/**
 * 渠道：API 设置里每个功能选的"哪一家"。渠道决定请求协议（ConnectionKind）、默认地址和常用模型：
 * - 文本功能（主对话、番外、总结、生图提示词、主动消息、识图）：自定义、Claude、OpenAI 兼容、Gemini、Vertex Agent、DeepSeek、OpenRouter；
 * - 其他功能：自定义（OpenAI 格式，任意地址），以及能做这件事的几家（硅基流动、NovelAI、MiniMax……）。
 */
export type ApiChannel =
  | 'custom' // 自定义：任意地址。文本功能可选请求格式（默认 Gemini 原生，同 math-reader 的自定义渠道）；其他功能是 OpenAI 格式
  | 'anthropic' // Claude
  | 'openai' // OpenAI 兼容
  | 'gemini' // Gemini（AI Studio）
  | 'vertex' // Vertex Agent
  | 'deepseek'
  | 'openrouter' // OpenRouter（OpenAI 格式）：一个 Key 调各家模型
  | 'siliconflow' // 硅基流动（OpenAI 格式）：向量、语音合成、语音识别、生图
  | 'novelai'
  | 'minimax'
  | 'volcengine'
  | 'fish-audio'
  | 'gpt-sovits';

/** 自定义渠道的请求格式（只有文本功能能选；其他功能固定是 OpenAI 格式） */
export type CustomFormat = 'gemini' | 'openai' | 'anthropic';

/**
 * 发给 OpenAI 格式接口之前怎么整理消息（同 SillyTavern 的 Prompt Post-Processing）：
 * - none：原样发；
 * - merge：名字写进正文，同一角色连续的消息合并；
 * - semi：再把中途的系统消息改成 user；
 * - strict：再保证系统消息后第一条是 user（不是就补一句占位）；
 * - single：全部合成一条 user 消息。
 * 有的中转或模型（DeepSeek 推理模型、转发到 Claude 的中转）要求严格的角色交替，选 semi / strict
 */
export type PromptProcessing = 'none' | 'merge' | 'semi' | 'strict' | 'single';

/** 推理强度：auto 交给模型；none 尽量不思考（DeepSeek 关掉思考模式）；其余按各家映射成 reasoning_effort / 思考预算 / 思考等级 */
export type ReasoningEffort = 'auto' | 'none' | 'min' | 'low' | 'medium' | 'high' | 'max';

/**
 * OpenRouter 的排序（provider.sort）：price 最便宜、throughput 吞吐最高、latency 首字最快、
 * exacto 按 OpenRouter 测的工具调用准确度挑。设了就不再负载均衡；排了优先顺序时不起作用
 */
export type OpenRouterSort = 'price' | 'throughput' | 'latency' | 'exacto';

/**
 * OpenRouter 上一个模型的供应商选择。供应商写 endpoint 的 tag（anthropic、google-vertex/global、deepinfra/turbo……），
 * 从"拉取供应商"得到，也可以手填
 */
export interface OpenRouterModelRouting {
  /** 优先顺序（provider.order）：先用第一家，不可用再试下一家 */
  order?: string[];
  /** 只用 order 里的（provider.allow_fallbacks = false）：都不可用时直接报错，不换别家 */
  noFallback?: boolean;
  /** 不用这几家（provider.ignore） */
  ignore?: string[];
  /** 只用这些量化精度（provider.quantizations：fp8、bf16……） */
  quantizations?: string[];
  /** 最高单价，美元 / 百万 token（provider.max_price 的 prompt、completion）：比这贵的供应商不用 */
  maxPrompt?: number;
  maxCompletion?: number;
}

/**
 * OpenRouter 的供应商路由，发请求时写进请求体的 provider 字段（字段和取值同 OpenRouter 的 provider routing）。
 * 同一个模型 OpenRouter 上常有好几家在跑（Claude：Anthropic、Amazon Bedrock、Google Vertex；DeepSeek：DeepSeek、DeepInfra、Together……），
 * 价格、速度、量化精度、稳不稳都不一样。什么都不设 = 交给 OpenRouter 分流（价格优先，避开最近出故障的）。
 */
export interface OpenRouterRouting {
  /** 按模型分别记的供应商选择（键是模型名）：每个模型在哪几家跑都不一样，换模型各用各的 */
  models?: Record<string, OpenRouterModelRouting>;
  /** 排序（provider.sort） */
  sort?: OpenRouterSort;
  /** 只用支持这次请求全部参数的供应商（provider.require_parameters）；不开时供应商不支持的参数直接忽略 */
  requireParameters?: boolean;
  /** 不用会保存数据、可能拿去训练的供应商（provider.data_collection = deny） */
  denyDataCollection?: boolean;
  /** 只用零数据保留的端点（provider.zdr） */
  zdr?: boolean;
  /** 只用机密计算（TEE）端点（provider.tee） */
  tee?: boolean;
  /** 首字延迟尽量不超过几秒（provider.preferred_max_latency，按中位数）：超过的排到后面，照样能用 */
  maxLatency?: number;
  /** 吞吐尽量不低于每秒几个 token（provider.preferred_min_throughput，按中位数）：低于的排到后面，照样能用 */
  minThroughput?: number;
}

/**
 * 一个功能用的 API：渠道 + 地址 + 模型。
 * Key 不在这里：按渠道 + 地址单独存在这台设备的 secrets 表（键见 channelKeyId），永远不进同步数据。
 */
export interface FeatureApi {
  channel: ApiChannel;
  /** 仅自定义渠道的文本功能：请求格式，不写 = Gemini 原生（同 math-reader 的自定义渠道） */
  format?: CustomFormat;
  /** 填 Base URL（如 https://api.example.com/v1），程序按协议拼路径；也可以粘完整的 …/chat/completions */
  baseUrl: string;
  model: string;
  /** 拉取到的、手动添加的模型（选模型用） */
  models: string[];
  /**
   * 渠道专有的设置（不是 Key）：
   * - minimax：groupId（老账号的接口要带 GroupId）
   * - volcengine：appId、resourceId（默认 seed-tts-2.0；复刻的音色 S_… 自动用 seed-icl-2.0）
   * - vertex：location（默认 global）、projectId（服务账号 JSON 里有 project_id 时不用填）；只在用服务账号授权时用到
   * - 语音合成（OpenAI 格式）：emotion = 'off' 时不给 CosyVoice 加情绪指令
   * - openrouter：cache = 'off' 时不给 Claude 模型加提示词缓存标记（不写 = 开）
   */
  extra?: Record<string, string>;
  /** 额外请求头 */
  headers?: Record<string, string>;
  /** 仅 OpenAI 格式的对话：发出去之前怎么整理消息，默认 none */
  promptProcessing?: PromptProcessing;
  /** 仅 OpenAI 格式的对话：额外并入请求体的字段（同 SillyTavern 的 Include Body Parameters） */
  includeBody?: Record<string, unknown>;
  /** 仅 OpenAI 格式的对话：从请求体里去掉的字段（同 SillyTavern 的 Exclude Body Parameters） */
  excludeBody?: string[];
  /** 仅 OpenRouter：供应商路由（选哪几家、按什么排、数据政策……）；不写 = 交给 OpenRouter */
  openrouter?: OpenRouterRouting;
  /** 请求经自己的云端 Hub 转发（服务商不让浏览器直连时用）；不写按渠道默认（渠道表的 noBrowserCors） */
  viaHub?: boolean;
  /** 上次"测试连接"的结果；失败时 detail 是完整报错 */
  lastTest?: { ok: boolean; at: number; latencyMs?: number; message: string; detail?: string };
}

/**
 * 一个功能的 API 槽位的名字：自己的 API 是 api:main，备用 API 是 api:main:backup。
 * 交给云端 Hub 的 Key 按它来放（credentials.keys），本机以前也按它存 Key（现在按渠道存，见 channelKeyId）
 */
export function apiKeyId(role: AgentRole, backup = false): string {
  return `api:${role}${backup ? ':backup' : ''}`;
}

/** 地址里的主机名（带端口），小写；没写 http(s):// 也认，路径、查询、用户名都不算 */
function hostOf(baseUrl: string): string {
  const rest = baseUrl.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  const authority = rest.split(/[/?#]/, 1)[0] ?? '';
  return authority.slice(authority.lastIndexOf('@') + 1).toLowerCase();
}

/**
 * 一个渠道的 Key 在 secrets 表里的键：按渠道 + 地址的主机名存，例如 api:anthropic@api.anthropic.com。
 * 所有功能（自己的 API、备用 API）选同一个渠道、同一个地址时用同一个 Key；换渠道就换成那个渠道存过的 Key。
 * 同一个渠道填不同的中转地址各存各的
 */
export function channelKeyId(api: Pick<FeatureApi, 'channel' | 'baseUrl'>): string {
  return `api:${api.channel}@${hostOf(api.baseUrl)}`;
}

/** 生图风格（生图智能体用）：固定的前后缀和负面词、采样器，同 SleepTogether / SillyTavern 的生图设置 */
export interface ImageStyle {
  /** 拼在提示词前面的画风 / 质量词；含 {prompt} 时把提示词放在那个位置（同 SillyTavern） */
  prefix: string;
  /** 拼在提示词后面的词 */
  suffix: string;
  /** 固定的负面词 */
  negative: string;
  /** 按 NovelAI 网页版追加这个模型的质量词和负面预设（服务端不会自动加） */
  naiQuality: boolean;
  sampler?: string;
  /** NovelAI 的 noise_schedule：native / karras / exponential / polyexponential */
  schedule?: string;
  steps?: number;
  scale?: number;
  /** NovelAI 的 Variety Boost（同 SillyTavern：按画面大小算 skip_cfg_above_sigma） */
  varietyBoost?: boolean;
  /**
   * 服装参考（默认开）：开着时画图参考她今天该穿的那套（节律）和你人设里常穿的那套；
   * false 时都不给，衣服由生图提示词按画面自己设计（生图预设里只在 outfit-free 时发的那块）
   */
  outfitRef?: boolean;
}

/** 朗读前怎么处理文字（同 SillyTavern 的 TTS 设置） */
export interface TtsTextOptions {
  /** 只读引号里的话（“…” "…" 「…」 『…』 «…»） */
  quotedOnly: boolean;
  /** 星号包住的动作：drop 整段不读（默认），keep 只去掉星号 */
  asterisks: 'drop' | 'keep';
  /** 括号里的动作、神态：drop 不读（默认），keep 照读 */
  parentheses: 'drop' | 'keep';
  /** 不读代码块、<标签>…</标签>（状态栏之类），默认都不读 */
  skipCodeBlocks: boolean;
  skipTags: boolean;
  /** 自定义要去掉的正则，例如 /【.*?】/g */
  regex?: string;
}

/** 一起做事的每个场景各是一项功能，id 同场景 id：新加场景时 AGENT_META 里也要有它，不然过不了类型检查 */
export type SceneRole = Exclude<SceneId, 'free'>;

/** 功能（智能体）。每个功能单独选渠道、填地址、Key 和模型 */
export type AgentRole =
  | 'main'
  | 'secondary'
  | 'companion'
  | SceneRole
  | 'heartVoice'
  | 'decor'
  | 'sidestory'
  | 'novel'
  | 'summary'
  | 'consolidate'
  | 'embedding'
  | 'imagePrompt'
  | 'image'
  | 'rhythm'
  | 'health'
  | 'economy'
  | 'planner'
  | 'academics'
  | 'mind'
  | 'parallel'
  | 'device'
  | 'proactive'
  | 'social'
  | 'diary'
  | 'assistant'
  | 'vision'
  | 'tts'
  | 'stt';

/** 文本功能可以跟随的功能：主对话，或者「陪伴 · 快速」 */
export type FollowTarget = 'main' | 'companion';

/** 一个功能的设置：用哪个 API（渠道 + 地址 + 模型）、失败时改用哪个、调用参数 */
export interface AgentRoute {
  role: AgentRole;
  /**
   * 仅主对话以外的文本功能：用哪个功能的 API（连同它的备用 API），不用自己的 api / backup；为空 = 单独设置。
   * 「陪伴 · 快速」只能跟随主对话
   */
  follow?: FollowTarget | null;
  /** 以前的"跟随主对话"开关；读的时候换成 follow（见 followOf） */
  sameAsMain?: boolean;
  /** 这个功能自己的 API；null = 还没设置 */
  api: FeatureApi | null;
  /** 调用失败时改用的 API；null = 不用 */
  backup: FeatureApi | null;
  params?: Partial<{
    temperature: number;
    maxTokens: number;
    topP: number;
    /** 明确选择时覆盖预设的推理强度；auto / 未设置时使用预设，按各家协议映射 */
    reasoningEffort: ReasoningEffort;
    /** 要模型返回思考内容（同 SillyTavern 的 Show thoughts / Request model reasoning） */
    includeReasoning: boolean;
  }>;
  /**
   * 在哪里运行：device 本机、hub 自己的 Worker（App 关着也能跑，M2）、
   * auto 本机在线时本机跑，否则 Worker 补上
   */
  runsOn: 'device' | 'hub' | 'auto';
  /** 每日 token 上限，防止后台智能体跑飞 */
  dailyTokenBudget?: number;
  /** 仅 embedding：当前向量维度。换模型后用于判断哪些记忆要重算 */
  dims?: number;
  /**
   * 原样并入请求体的其他字段，例如向量化的 dimensions / input_type、NovelAI 的 sampler。
   * 只放服务商文档里有的字段；不认识的字段多数接口会报 400
   */
  extra?: Record<string, unknown>;
  /** 仅 image：生图风格 */
  imageStyle?: ImageStyle;
  /** 仅 tts：朗读前怎么处理文字 */
  ttsText?: TtsTextOptions;
}

export const AGENT_META: Record<
  AgentRole,
  { label: string; desc: string; capability: Capability; runsOn: 'client' | 'worker' | 'both'; icon: string }
> = {
  main: {
    label: '主对话',
    desc: '角色扮演回复，夹带表情等隐藏标签',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-message-circle-heart',
  },
  secondary: {
    label: '副对话',
    desc: '主回复写完后参考它生成，决定主动卡片、是否配图及生图模型和用途，并完成预设中的附加任务；结果追加在主回复末尾。语音、视频通话里不调用。默认跟随「陪伴 · 快速」，也可单独设置 API',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-messages-square',
  },
  companion: {
    label: '陪伴 · 快速',
    desc: '一起做事的默认 API：下面没单独设置的场景都用它写即时回应、批量弹幕和批注、前情提要、台词池；生图提示词默认也用它。选便宜、快的模型',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-zap',
  },
  exercise: {
    label: '健身',
    desc: '健身时Ta说的话：开练、做完一个动作、练了一段时间、边练边聊、连麦、点开视频、练完。默认跟随「陪伴 · 快速」，改成单独设置后只给健身用、不和它共用；提示词在"功能 → 健身"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-dumbbell',
  },
  meal: {
    label: '一起吃饭',
    desc: '吃饭时Ta说的话：开饭、准备、说你吃的什么、碰杯、边吃边聊、连麦、吃完。默认跟随「陪伴 · 快速」，改成单独设置后只给一起吃饭用、不和它共用；提示词在"功能 → 一起吃饭"预设里调。看饭照用「识图」',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-utensils',
  },
  study: {
    label: '陪伴学习',
    desc: '陪你学习时Ta说的话：开始专注、番茄结束、休息时聊天、回纸条、讲题、走神回来、学完。默认跟随「陪伴 · 快速」，改成单独设置后只给陪伴学习用、不和它共用；提示词在"功能 → 陪伴学习"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-book-open',
  },
  sleep: {
    label: '哄睡',
    desc: '哄睡时Ta说的话：连麦、低语、睡前故事和长故事、睡前的场景、晚安。默认跟随「陪伴 · 快速」，改成单独设置后只给哄睡用、不和它共用；提示词在"功能 → 哄睡"预设里调（长故事、场景各有一个）',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-moon-star',
  },
  music: {
    label: '一起听歌',
    desc: '听歌时Ta按歌词写的弹幕、回你说的话、推荐下一首。默认跟随「陪伴 · 快速」，改成单独设置后只给一起听歌用、不和它共用；提示词在"功能 → 一起听歌"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-music-2',
  },
  date: {
    label: '约会',
    desc: '约会里Ta每一段的话和你的四个回法（开场、每一段、结束时的话）。默认跟随「陪伴 · 快速」，改成单独设置后只给约会用、不和它共用；提示词在"功能 → 约会"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-heart-handshake',
  },
  poke: {
    label: '戳戳乐',
    desc: '你戳Ta、亲Ta、蹭Ta的时候Ta的反应。默认跟随「陪伴 · 快速」，改成单独设置后只给戳戳乐用、不和它共用；提示词在"功能 → 戳戳乐"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-pointer',
  },
  watch: {
    label: '一起观影',
    desc: '看片时Ta跟着字幕发的弹幕、前情提要、暂停时聊天、看完的话。默认跟随「陪伴 · 快速」，改成单独设置后只给一起观影用、不和它共用；提示词在"功能 → 一起观影"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-clapperboard',
  },
  game: {
    label: '一起游戏',
    desc: '大乱斗、海龟汤、真心话大冒险、飞行棋、装修小屋、创意工坊、王国里Ta说的话、出的题和判定。默认跟随「陪伴 · 快速」，改成单独设置后只给一起游戏用、不和它共用；提示词在"功能 → 一起游戏"预设里调（每个游戏各有一个）。Ta在小屋里自己过日子用「小屋 · 角色生活」，写小说用「创作 · 小说」',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-puzzle',
  },
  read: {
    label: '一起看书',
    desc: '看书时Ta写的划线批注、前情提要、聊这一页、读完一章的话。默认跟随「陪伴 · 快速」，改成单独设置后只给一起看书用、不和它共用；提示词在"功能 → 一起看书"预设里调。读扫描页和公式用「识图」',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-book-open-text',
  },
  home: {
    label: '共同的家',
    desc: '做家务时Ta说的话：开始做、做完了、晚点再做、边做边聊、连麦。默认跟随「陪伴 · 快速」，改成单独设置后只给共同的家用、不和它共用；提示词在"功能 → 共同的家"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-house',
  },
  escape: {
    label: '出逃',
    desc: '出逃时Ta说的话：到了、回你说的话、连麦。默认跟随「陪伴 · 快速」，改成单独设置后只给出逃用、不和它共用；提示词在"功能 → 出逃"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-plane-takeoff',
  },
  rest: {
    label: '休息',
    desc: '休息（午睡、散步、泡澡、静坐）时Ta说的话：开始时、换了一幅画面时、计时到点时说一句，回你说的话。默认跟随「陪伴 · 快速」，改成单独设置后只给休息用、不和它共用；提示词在"功能 → 休息"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-leaf',
  },
  heart: {
    label: '心跳',
    desc: '心跳里打字聊天时Ta说的话（开场、回你说的话）。默认跟随主对话，改成单独设置后只给心跳用、不和它共用；提示词在"功能 → 心跳"预设里调。连麦时的话用「心跳 · 语音」，玩具指令用「控制指令」',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-heart',
  },
  heartVoice: {
    label: '心跳 · 语音',
    desc: '心跳里连麦时Ta说的话，边写边念，要快。默认跟随「陪伴 · 快速」，改成单独设置后只给心跳连麦用；提示词在"功能 → 心跳 · 语音"预设里调',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-mic',
  },
  decor: {
    label: '小屋 · 角色生活',
    desc: '观察当前房间、家具和双方小人的状态，主动坐卧、做饭、吃饭、洗浴、使用收音机与电视，并说出头顶气泡。可单独选择模型，行为在同名功能预设中调整',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-house-heart',
  },
  sidestory: {
    label: '番外 · Ta的生活',
    desc: '你不在的时候Ta那边发生了什么：按Ta的作息、地点和身边的人写一小段故事，可以引出主动消息或配图',
    capability: 'chat',
    runsOn: 'both',
    icon: 'i-lucide-book-heart',
  },
  novel: {
    label: '创作 · 小说',
    desc: '一起游戏 · 创意工坊里写小说：和你商量设定、大纲和人物，按你的意思写章节和番外。要写长文，选文笔好、上下文长的模型',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-feather',
  },
  summary: {
    label: '总结 / 记忆',
    desc: '每攒够几条写一段梗概、按话题切故事片段、抽记忆条目、更新关系状态',
    capability: 'chat',
    runsOn: 'both',
    icon: 'i-lucide-notebook-pen',
  },
  consolidate: {
    label: '记忆整理',
    desc: '每天凌晨 4 点在云端整理：合并重复的记忆、合并时间线、过期的事改时态、修改画像卡；记忆本里也能立即整理',
    capability: 'chat',
    runsOn: 'both',
    icon: 'i-lucide-sparkles',
  },
  embedding: {
    label: '向量化',
    desc: '把记忆变成向量，供本机检索',
    capability: 'embedding',
    runsOn: 'both',
    icon: 'i-lucide-waypoints',
  },
  imagePrompt: {
    label: '生图提示词',
    desc: '把对话场景写成 NovelAI tags；AI 画立绘时从角色卡写外观 tags、给新表情写 tags',
    capability: 'chat',
    runsOn: 'both',
    icon: 'i-lucide-wand-sparkles',
  },
  image: {
    label: '生图',
    desc: '出图，结果进相册；AI 画立绘的底图、换表情、去背景也用它（照着图改要 NovelAI）',
    capability: 'image',
    runsOn: 'worker',
    icon: 'i-lucide-image',
  },
  rhythm: {
    label: '节律',
    desc: '导入角色时建Ta的世界；每天排Ta的作息、三餐和穿着（穿着用于生图）',
    capability: 'chat',
    runsOn: 'both',
    icon: 'i-lucide-calendar-clock',
  },
  health: {
    label: '健康计划',
    desc: '按你人设里的身高体重、目标、能练的时间、食材和厨具，排这周和今天的健身计划、饮食计划（动作写清楚怎么做）',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-heart-pulse',
  },
  economy: {
    label: '经济',
    desc: '按角色卡和世界书写Ta的经济：用什么钱、生活水平、每月进账、钱从哪来，每个月的钱花在哪（"角色 → 经济 → 让 AI 按角色卡写"）',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-coins',
  },
  planner: {
    label: '日程计划',
    desc: '日程系统：每天到点（默认凌晨 4 点）在云端看你的新邮件（Gmail MCP）、日程软件里这周的安排、家务和健康计划，排这周和今天的计划；要调 MCP 工具、读长邮件，选听话、上下文长的模型',
    capability: 'chat',
    runsOn: 'both',
    icon: 'i-lucide-calendar-check',
  },
  academics: {
    label: '学业',
    desc: '学业页的"AI 帮你填"：从程序里收集（聊天、记忆、陪伴学习、一起看书、日程计划、平行时空、Google 日历）找出课、作业、考试、截止日期和进度，照你随口说的、粘进来的课程大纲填，加一项时补全空着的；还写作品集（证明全文）和传记。要读一大堆材料、照格式写、写数学证明，选上下文长、听话、数学好的模型',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-school',
  },
  mind: {
    label: '心理咨询',
    desc: '心理模块的"找Ta聊聊"：Ta用自己的身份和口吻跟你说话，看得到你在心理里记下的心情、日志、烦恼和练习；思维侦探里"交给Ta破案"也是它。要像真人说话、懂你，默认跟随主对话',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-sprout',
  },
  parallel: {
    label: '平行时空',
    desc: '平行时空：Ta看着你们俩今天的安排给你留言（云端每天在随机的时间留，App 关着也留）、回你的留言；你请Ta改今天的日程时，Ta决定答不答应、改成什么样',
    capability: 'chat',
    runsOn: 'both',
    icon: 'i-lucide-orbit',
  },
  device: {
    label: '控制指令',
    desc: '心跳里按Ta说的话给连着的玩具写指令（Intiface Central）：什么时候震动多强、怎么变速。默认跟随「陪伴 · 快速」，想用别的模型就单独设置',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-activity',
  },
  proactive: {
    label: '主动消息',
    desc: '定时规则命中后，用角色口吻写主动消息',
    capability: 'chat',
    runsOn: 'worker',
    icon: 'i-lucide-bell-ring',
  },
  social: {
    label: '社媒',
    desc: '朋友圈：Ta们发朋友圈（云端每天在随机的时间发，按节律和最近的聊天）、给你的朋友圈点赞评论、回你的评论。社群：按关键字建社群，网友每天发帖、回应你的帖子，加入社群的角色发帖、回应你。要配图时调"生图"',
    capability: 'chat',
    runsOn: 'both',
    icon: 'i-lucide-aperture',
  },
  diary: {
    label: '日记',
    desc: '开了"主动写日记"的角色每晚 22:00 按今天的节律写一篇当天的日记（云端写，App 关着也写），回忆 → 日记里也能让Ta现在写。要像Ta本人写的，默认跟随主对话；要配的图交给"生图"画',
    capability: 'chat',
    runsOn: 'both',
    icon: 'i-lucide-notebook-tabs',
  },
  assistant: {
    label: '助手',
    desc: '"我的 → 助手"：检测导入的预设、世界书、角色卡哪些和 App 的格式不合，改成适配的（尽量只改格式、不改原文），批量编辑，做角色卡、补全设定。要读整份预设，选上下文长、听话的模型',
    capability: 'chat',
    runsOn: 'client',
    icon: 'i-lucide-bot',
  },
  vision: {
    label: '识图',
    desc: '看饭照、识别运动截图、一起看书时读扫描页和公式（模型要能看图）',
    capability: 'vision',
    runsOn: 'client',
    icon: 'i-lucide-scan-eye',
  },
  tts: {
    label: '语音合成',
    desc: 'Ta说话的声音（音色在"我的 → 语音"里按角色设置）',
    capability: 'tts',
    runsOn: 'client',
    icon: 'i-lucide-audio-lines',
  },
  stt: {
    label: '语音识别',
    desc: '语音消息和通话里听懂你说的话',
    capability: 'stt',
    runsOn: 'client',
    icon: 'i-lucide-mic',
  },
};

/** 文本功能（对话、识图）：渠道是自定义、Claude、OpenAI 兼容、Gemini、Vertex Agent、DeepSeek、OpenRouter */
export function isTextRole(role: AgentRole): boolean {
  const cap = AGENT_META[role].capability;
  return cap === 'chat' || cap === 'vision';
}

/** 这个功能能跟随谁：主对话不跟随；「陪伴 · 快速」只能跟随主对话；其余文本功能能跟随主对话或「陪伴 · 快速」 */
export function followOptions(role: AgentRole): FollowTarget[] {
  if (role === 'main' || !isTextRole(role)) return [];
  return role === 'companion' ? ['main'] : ['main', 'companion'];
}

/** 这个功能现在跟随谁（以前的 sameAsMain 当作跟随主对话）；单独设置时为空 */
export function followOf(route: Pick<AgentRoute, 'role' | 'follow' | 'sameAsMain'> | undefined): FollowTarget | null {
  if (!route) return null;
  const options = followOptions(route.role);
  const target = route.follow !== undefined ? route.follow : route.sameAsMain ? 'main' : null;
  return target && options.includes(target) ? target : null;
}
