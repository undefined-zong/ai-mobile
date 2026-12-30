import type { AgentRoute } from './api.ts';
import type { Character, Persona, PromptCardFields } from './character.ts';
import type { Chat, Message } from './chat.ts';
import type { Lorebook } from './lorebook.ts';
import type { Preset } from './preset.ts';
import type { ProactiveAgenda, ProactiveRule, Touchpoint, NotificationPreview } from './proactive.ts';
import type { EnvironmentSettings } from './settings.ts';
import type { TextObfuscationSettings } from './obfuscation.ts';
import type { World } from '../locations.ts';
import type { RhythmDay, RhythmPerson, RhythmSettings, RhythmTemplate } from './rhythm.ts';
import type { ProgramLineId } from '../programText.ts';
import type { LoreSceneId } from '../loreScenes.ts';
import type { StudySnapshot } from '../studyWatch.ts';
import type { AppEvent } from '../appUse.ts';

/** Saved independently of proactive messaging, including characters without a chat. */
export interface RhythmContext {
  /** money：角色的经济（开着时排三餐照Ta的生活水平；以前的上下文没有） */
  character: Pick<Character, 'id' | 'name' | 'pronoun' | 'card'> & Partial<Pick<Character, 'money'>>;
  /** 最近的经济情况（记账算出来的，手机拼好的；没开自动记账时没有），接在"角色的经济"后面 */
  economyStatus?: string;
  userName: string;
  timezone: string;
  settings: RhythmSettings;
  template: RhythmTemplate;
  world: World;
  people: RhythmPerson[];
  preset: Preset | null;
  promises: string;
}

export interface HubRhythms {
  days: RhythmDay[];
  errors: { characterId: string; date: string; reason: string }[];
}

/** Only the context needed by the proactive agent. API credentials use /v1/secrets separately. */
export interface ProactiveContext {
  character: Pick<Character, 'id' | 'name' | 'pronoun' | 'proactive' | 'relationship'> & { card: PromptCardFields };
  chat: Pick<Chat, 'id' | 'characterId' | 'lastMessageAt' | 'summaries' | 'vars' | 'loreState'>;
  persona: Pick<Persona, 'name' | 'description'>;
  preset: Preset | null;
  lorebooks: Lorebook[];
  /** module：这句是在哪个模块说的（主对话、主动消息的不写），云端按预设里聊天历史选的范围挑；旧版 App 没有，都当主对话的 */
  history: (Pick<Message, 'id' | 'chatId' | 'role' | 'text' | 'parts' | 'createdAt' | 'deleted' | 'proactive' | 'read'> & { module?: LoreSceneId })[];
  /** 截取上传历史之前的有效消息总数，供世界书计时。旧客户端未提供时用 history.length。 */
  chatLength?: number;
  /** 待跟进（排期用）、置顶的和最重要的几十条；不传全部记忆 */
  memories: { id: string; content: string; dueAt?: number; type: string }[];
  /**
   * 手机拼好的几块：画像卡 + 时间线、每次都带的 + 最重要的 30 条（主动消息不搜）；
   * home：你开了家务、健康系统时今天的情况（手机上传那一刻的，写着"截至几点"）；
   * userEconomy / charEconomy / piggyBank：用户的经济、角色的经济、共同存钱罐（预设里有这三个程序填充块才发）
   */
  memoryBlocks?: { summary: string; memory: string; home?: string; userEconomy?: string; charEconomy?: string; piggyBank?: string };
  /** 你人设里开着的系统（housework、health）：预设里触发条件写了它们的块只在开着时发送 */
  flags?: string[];
  environment: Pick<EnvironmentSettings, 'timezone' | 'wakeTime' | 'sleepTime' | 'meals'>;
  rules: ProactiveRule[];
  /** An active study/sleep session is refreshed by the client and expires if it disappears. */
  busyUntil: number;
  /** 今天的安排（你那边没做完的、她的节律）：排"你的事快开始了""Ta要去做事了"；旧版 App 没有 */
  agenda?: ProactiveAgenda | null;
  /** 学业（手机上传那一刻的）：云端按它和聊天记录算她今天留意到的，拼"学业"那一块、排"看出你开始摆烂了"；没填学业、旧版 App 没有 */
  study?: StudySnapshot | null;
  /** 云端自己填的（手机不传）：快捷指令报上来的打开 / 关掉 App（appUse.ts），看"欠着作业还在刷 B 站""昨晚熬夜" */
  apps?: AppEvent[];
  preview: NotificationPreview;
}

/** Stored encrypted; never returned by a read/sync endpoint. */
export interface ProactiveCredentials {
  routes: AgentRoute[];
  keys: Record<string, string>;
  outputFilters: string[];
  /** 程序自己会说的几句里你改过的（programText.ts 的 PROGRAM_LINES）；旧客户端没有 */
  lines?: Partial<Record<ProgramLineId, string>>;
  /** 旧客户端未上传时保持关闭。 */
  textObfuscation?: TextObfuscationSettings;
}

export interface HubTouchpoint extends Touchpoint {
  lastError?: string;
  pushError?: string;
  /** 云端领取过几次（生成失败会再试）；旧版 Worker 没有 */
  attempts?: number;
  /** 生成失败后下次再试的时间（毫秒时间戳；0 = 下一轮检测就试）；旧版 Worker 没有 */
  retryAt?: number;
}

export interface HubInbox {
  messages: { seq: number; characterId: string; message: Message }[];
  next: number;
  more: boolean;
  touchpoints: HubTouchpoint[];
}

export interface HubStatus {
  enabled: boolean;
  lastCronAt: number | null;
  lastError: string | null;
  configured: boolean;
  /** Absent on Workers predating daily rhythm support. */
  rhythmConfigured?: boolean;
  lastRhythmError?: string | null;
  /** 云端记忆整理的 API 已上传 */
  memoryConfigured?: boolean;
  lastMemoryError?: string | null;
  /** 云端朋友圈的 API 已上传；旧版 Worker 没有这个字段 */
  socialConfigured?: boolean;
  lastSocialError?: string | null;
  /** 云端社群上一轮的错误（没有为 null）；旧版 Worker 没有这个字段（不会替网友发帖） */
  lastCommunityError?: string | null;
  /** 云端日程计划的 API 已上传；旧版 Worker 没有这个字段（不会在云端排计划） */
  plannerConfigured?: boolean;
  lastPlannerError?: string | null;
  /** 云端存了密钥的 MCP 服务器（id） */
  plannerMcp?: string[];
  /** 云端平行时空的 API 已上传；旧版 Worker 没有这个字段（不会在云端替她留言） */
  parallelConfigured?: boolean;
  lastParallelError?: string | null;
  /** 云端日记的 API 已上传；旧版 Worker 没有这个字段（不会在云端写日记，手机开着时自己写） */
  diaryConfigured?: boolean;
  lastDiaryError?: string | null;
  /** 「经济」的 API 传上来了没有（记账用）；旧版 Worker 没有这一项 */
  economyConfigured?: boolean;
  lastLedgerError?: string | null;
  /** 云端健康计划的 API 已上传；旧版 Worker 没有这个字段（不会在云端排健康计划，手机开着时自己排） */
  healthConfigured?: boolean;
  lastHealthError?: string | null;
  /** 云端存了给它用的 Google 地图 Key（排健康计划时自己查家附近的店） */
  mapsConfigured?: boolean;
  /** 云端整理你的一天上一次的问题（没有为 null）；旧版 Worker 没有这个字段（不会在云端整理，手机开着时自己整理） */
  lastParallelPlanError?: string | null;
  /** 有内置的微信读书 MCP（/v1/weread/mcp）；旧版 Worker 没有这个字段 */
  weread?: boolean;
  /** 能用云端存的登录信息调日历 MCP 的单个工具（/v1/planner/mcp/:id/call：平行时空把记的事同步进 Google 日历）；旧版 Worker 没有这个字段 */
  mcpCall?: boolean;
  /** 能替学业读 Canvas（/v1/canvas/get：Canvas 不让浏览器跨域读）；旧版 Worker 没有这个字段 */
  canvas?: boolean;
  /** B 站搜索能换一批（/v1/video/search 带 page）、能读 B 站收藏夹（/v1/video/fav/*）；旧版 Worker 没有这个字段 */
  videoBrowse?: boolean;
  /** 能查 B 站视频的分 P（/v1/video/info）；旧版 Worker 没有这个字段 */
  videoInfo?: boolean;
  /** 有多设备同步（/v1/sync/*）；旧版 Worker 没有这个字段 */
  sync?: boolean;
  /** 能在 App 切到后台时接着要回复（/v1/relay 带 X-Relay-Job，Durable Object 存着，回到前台接着读）；旧版 Worker 和没绑 REPLY_RELAY 的没有这个字段 */
  replyRelay?: boolean;
  /** 能收手表的运动数据（快捷指令、Health Auto Export 推到 /v1/ingest/*）；旧版 Worker 没有这个字段 */
  ingest?: boolean;
  /** 能收快捷指令报上来的打开 / 关掉 App（/v1/ingest/app，学业第 1 条）；旧版 Worker 没有这个字段 */
  appUse?: boolean;
  /** 能收快捷指令说的记一笔（/v1/ingest/note，学业第 6 条）；旧版 Worker 没有这个字段 */
  voiceNotes?: boolean;
  /** 建了上报令牌 */
  ingestConfigured?: boolean;
  /** 上一次收到手表的运动数据的时刻 */
  lastIngestAt?: number | null;
  /** 同步的大文件存在哪：r2（绑了 SYNC_BUCKET）/ d1（base64 分块，免费版整个数据库 500 MB） */
  syncBlobs?: import('./sync.ts').SyncBlobStore;
  /** 存在 D1 里的同步大文件最多占多少字节（绑了 R2 时没有） */
  syncBlobQuota?: number | null;
  vapidPublicKey: string | null;
  channels: { id: string; kind: 'webpush' | 'webhook'; label: string; lastOkAt: number | null }[];
}

export interface HubNotification {
  title: string;
  body: string;
  tag: string;
  route: string;
}

/** 云端记忆整理的结果（/v1/memory/results） */
export interface HubMemoryResults {
  results: { doneAt: number; result: import('./memory.ts').MemoryJobResult }[];
  errors: { characterId: string; date: string; reason: string }[];
}

/** 按片名搜到的 B 站视频（/v1/video/search，一起观影的邀请卡片用；收藏夹里的视频也是这个形状） */
export interface VideoHit {
  bvid: string;
  title: string;
  author: string;
  /** "12:34" */
  duration: string;
  cover: string;
  plays: number;
  url: string;
  /** 一共几 P（片单、收藏夹给得出；搜索结果没有） */
  pages?: number;
}

/** B 站视频的一 P（/v1/video/info） */
export interface BiliPart {
  /** 第几 P，从 1 开始 */
  page: number;
  cid: number;
  /** 这一 P 的标题 */
  part: string;
  /** 秒 */
  duration: number;
}

/** 一个 B 站视频的信息和每一 P（/v1/video/info）：一起观影换 P 用 */
export interface BiliVideoInfo {
  aid: number;
  title: string;
  author: string;
  /** 简介 */
  desc: string;
  pages: BiliPart[];
}

/** 一批 B 站视频（搜索的第 page 批、收藏夹的第 page 页）；more：后面还有 */
export interface VideoPage {
  hits: VideoHit[];
  more: boolean;
}

/** B 站账号自己建的一个收藏夹（/v1/video/fav/folders） */
export interface BiliFavFolder {
  /** media_id：取收藏夹里的视频用 */
  id: number;
  title: string;
  /** 收藏了多少个 */
  count: number;
}
