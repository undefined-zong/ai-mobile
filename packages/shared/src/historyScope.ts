import { loreSceneOf, type LoreSceneId } from './loreScenes.ts';
import type { PresetUseId } from './presetUses.ts';
import type { Message, MessagePart } from './types/chat.ts';
import type { HistoryScope, Preset, PromptBlock } from './types/preset.ts';

/**
 * 聊天历史拼接块拼哪些聊天消息（预设编辑页里每一块单独选，存在 PromptBlock.historyScope）：
 * - global 全局（默认）：主对话副对话和所有模块的；
 * - chat 仅对话：主对话副对话的；
 * - module 仅模块：当前模块的；
 * - chat-module 对话和模块：主对话副对话和当前模块的。
 * 一个角色只有一条聊天，一起做事、通话、心理咨询时说的话都在里面；"模块"按说这句话的地方分，和世界书"用在哪"的场景一样分（loreScenes.ts）。
 * 手机和云端用的是同一组函数。
 */
export const HISTORY_SCOPES: { id: HistoryScope; label: string; desc: string }[] = [
  { id: 'global', label: '全局', desc: '主对话副对话和所有模块的聊天消息' },
  { id: 'chat', label: '仅对话', desc: '主对话副对话的聊天消息' },
  { id: 'module', label: '仅模块', desc: '当前模块的聊天消息' },
  { id: 'chat-module', label: '对话和模块', desc: '主对话副对话和当前模块的聊天消息' },
];

export function isHistoryScope(v: unknown): v is HistoryScope {
  return HISTORY_SCOPES.some((s) => s.id === v);
}

/** 会拼聊天消息的程序填充块。总结的"要整理的聊天"不在里面：它按先后一条不漏地整理，挑着给会漏记 */
export const HISTORY_MARKERS: ReadonlySet<string> = new Set(['chatHistory', 'storyRecent', 'socialRecent', 'parallelRecent', 'deviceRecent', 'diaryUser', 'ledgerUser', 'rhythmPromises', 'academicsChats']);

/** 生图预设没有程序填充块，最近的对话写在普通块的宏里：{{image_recent}}、{{image_recent::6}} */
const IMAGE_RECENT = /\{\{\s*image_recent\s*(?:::\s*\d+\s*)?\}\}/i;

/** 这一块是不是聊天历史拼接块（能选拼哪些聊天消息） */
export function isHistoryBlock(b: Pick<PromptBlock, 'marker' | 'identifier' | 'content'>): boolean {
  return b.marker ? HISTORY_MARKERS.has(b.identifier) : IMAGE_RECENT.test(b.content);
}

/** 预设里这个程序填充块选的范围；没有这一块、没选过是全局 */
export function markerScope(preset: Pick<Preset, 'blocks'> | null | undefined, identifier: string): HistoryScope {
  return preset?.blocks.find((b) => b.marker && b.identifier === identifier)?.historyScope ?? 'global';
}

/** 这个用途算哪个模块（chat 是角色的对话预设）；总结、节律、记账这些不在聊天里说话的后台任务为 null */
export function historyModuleOf(use: PresetUseId | 'chat'): LoreSceneId | null {
  // 控制指令是给心跳里的话配的
  return use === 'device' ? 'heart' : loreSceneOf(use);
}

/** 自己不在聊天里说话的模块（帖子、日记、留言各存各的）：选"仅模块"时没有消息可拼 */
const SILENT: ReadonlySet<LoreSceneId> = new Set(['social', 'community', 'diary', 'parallel', 'theater', 'novel']);
export function moduleTalks(module: LoreSceneId | null): boolean {
  return !!module && !SILENT.has(module);
}

/** 通话、心理咨询里说的话记的位置（meta.cue） */
export const VOICE_CALL_CUE = '语音通话';
export const VIDEO_CALL_CUE = '视频通话';
export const MIND_CUE = '心理咨询';

/** 做完一件事发的记录卡片算哪个模块：以前存的卡片上没记场景 */
function cardModule(p: MessagePart): LoreSceneId | null {
  switch (p.type) {
    case 'scene':
      return p.sceneId as LoreSceneId;
    case 'study':
    case 'meal':
    case 'watch':
    case 'read':
    case 'game':
      return p.type;
    case 'workout':
      return 'exercise';
    case 'chore':
      return 'home';
    case 'date':
      return p.status === 'memory' ? 'date' : null;
    case 'call-log':
      // 没接通的不算通话里的：Ta打来你没接，接着在聊天里说
      return p.missed ? null : 'call';
    default:
      return null;
  }
}

/** 判断一条消息算哪边要的字段；module 是手机上传云端时先算好的（云端的消息不带 meta 和卡片） */
export interface ScopedMessage {
  role: Message['role'];
  parts?: MessagePart[];
  proactive?: boolean;
  meta?: Pick<Message['meta'], 'scene' | 'cue'>;
  module?: LoreSceneId;
}

/** 这条消息是在哪个模块说的；free 是主对话（副对话写的接在主对话那条回复里，也是它） */
export function messageModule(m: ScopedMessage): LoreSceneId {
  if (m.module) return m.module;
  const cue = m.meta?.cue;
  if (cue === VOICE_CALL_CUE || cue === VIDEO_CALL_CUE) return 'call';
  if (cue === MIND_CUE) return 'mind';
  if (m.meta?.scene) return m.meta.scene as LoreSceneId;
  for (const p of m.parts ?? []) {
    const id = cardModule(p);
    if (id) return id;
  }
  return m.proactive ? 'proactive' : 'free';
}

/** 主动消息发在主对话里、你也在那里回：既是"主动消息"这个模块的，也是主对话的 */
const inDialogue = (from: LoreSceneId) => from === 'free' || from === 'proactive';
const inModule = (from: LoreSceneId, module: LoreSceneId | null) => from === module || (module === 'free' && inDialogue(from));

/** from 这个模块里说的话，在 module 里按 scope 拼不拼 */
export function inHistoryScope(from: LoreSceneId, scope: HistoryScope, module: LoreSceneId | null): boolean {
  switch (scope) {
    case 'chat':
      return inDialogue(from);
    case 'module':
      return inModule(from, module);
    case 'chat-module':
      return inDialogue(from) || inModule(from, module);
    default:
      return true;
  }
}

/**
 * 按范围挑聊天消息（从旧到新）。
 * turn：Ta这一次是在回你——最后面你在这个模块刚说的话始终留着（选了"仅对话"也是），不然Ta不知道在回什么
 */
export function scopeMessages<T extends ScopedMessage>(list: readonly T[], scope: HistoryScope, module: LoreSceneId | null, turn = false): T[] {
  if (scope === 'global') return [...list];
  let from = list.length;
  while (turn && from > 0 && list[from - 1]!.role === 'user' && inModule(messageModule(list[from - 1]!), module)) from -= 1;
  return list.filter((m, i) => i >= from || inHistoryScope(messageModule(m), scope, module));
}

/** 最近的几句对话：一份（不分范围），或者四种范围各一份，由用它的那一块自己选 */
export type RecentLines = string[] | Record<HistoryScope, string[]>;
export function recentIn(recent: RecentLines | undefined, scope: HistoryScope = 'global'): string[] {
  return !recent ? [] : Array.isArray(recent) ? recent : recent[scope];
}
