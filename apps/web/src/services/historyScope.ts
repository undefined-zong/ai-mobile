import { historyModuleOf, inHistoryScope, markerScope, messageModule, sceneUse, type Chat, type HistoryScope, type LoreSceneId, type Message, type Preset, type PresetUseId } from '@app/shared';
import { shallowReactive } from 'vue';
import { findEarlierMessages, msgKey } from '@/db/idb';
import { useMemoryStore } from '@/stores/memory';
import { useMessageSettingsStore } from '@/stores/messageSettings';

/**
 * 聊天历史拼接块选了范围（仅对话、仅模块、对话和模块）时要的消息。
 * 内存里只放每个聊天最近的几百条，而一个模块可能隔很久才用一次（上周的心理咨询），内存里挑不够时从本机库往前找，
 * 找到的放在这里、不放进聊天的消息列表（那里要保持连续）。拼提示词是同步的，所以拼之前先 prepareHistory。
 */

/** 不限发送条数时，挑出来的不到这么多就去本机库里往前找 */
const ENOUGH = 200;
/** 最多往前翻这么多条，免得很长的聊天每次都从头翻 */
const LOOK_BACK = 6000;

interface Earlier {
  /** 从内存里最早的这一条往前找的；那一条变了（往上翻读进来更多）就重新找 */
  from: string;
  /** 当时要找几条 */
  n: number;
  items: Message[];
}
const found = shallowReactive(new Map<string, Earlier>());
const dropping = () => useMessageSettingsStore().settings.dropSummarized;
const keyOf = (chatId: string, scope: HistoryScope, module: LoreSceneId | null) => `${chatId}|${scope}|${module ?? ''}|${dropping() ? 'unsummarized' : ''}`;

/** 这一轮聊天历史的范围和"当前模块"：use 是这一轮按什么选的预设；副对话跟着主对话所在的场景 */
export function turnScope(chat: Pick<Chat, 'currentScene'>, preset: Preset | undefined, use: PresetUseId | 'chat'): { scope: HistoryScope; module: LoreSceneId | null } {
  return { scope: markerScope(preset, 'chatHistory'), module: historyModuleOf(use === 'secondary' ? (sceneUse(chat.currentScene) ?? 'chat') : use) };
}

/** 已总结的不发，而整理到的那条就在内存里：更早的都总结过了 */
const allSummarized = (chat: Chat, inMemory: readonly Message[]) => dropping() && useMemoryStore().summarizedIndex(chat, inMemory) >= 0;

/** 本机库里更早的、在范围里的消息（prepareHistory 找好的），从旧到新 */
export function earlierHistory(chat: Chat, scope: HistoryScope, module: LoreSceneId | null, inMemory: readonly Message[]): Message[] {
  if (scope === 'global' || allSummarized(chat, inMemory)) return [];
  if (scope === 'chat-module') {
    const both = new Map((['chat', 'module'] as const).flatMap((s) => earlierHistory(chat, s, module, inMemory)).map((m) => [m.id, m]));
    return [...both.values()].sort((a, b) => a.createdAt - b.createdAt);
  }
  const hit = found.get(keyOf(chat.id, scope, module));
  return hit && hit.from === inMemory[0]?.id ? hit.items : [];
}

/**
 * 内存里在范围里的不够时，从本机库往前找。hasEarlier：本机库里还有没读进内存的。
 * 对话和模块：主对话和这个模块各找各的，不然最近主对话说得多时，这个模块以前说的一句都不带
 */
export async function prepareHistory(chat: Chat, inMemory: readonly Message[], hasEarlier: boolean, { scope, module }: { scope: HistoryScope; module: LoreSceneId | null }): Promise<void> {
  const first = inMemory[0];
  if (scope === 'global' || !hasEarlier || !first || allSummarized(chat, inMemory)) return;
  if (scope === 'chat-module') {
    await Promise.all((['chat', 'module'] as const).map((s) => prepareHistory(chat, inMemory, hasEarlier, { scope: s, module })));
    return;
  }
  const inScope = (m: Message) => inHistoryScope(messageModule(m), scope, module);
  const missing = (useMessageSettingsStore().sendCount() ?? ENOUGH) - inMemory.filter(inScope).length;
  const key = keyOf(chat.id, scope, module);
  const hit = found.get(key);
  if (missing <= 0 || (hit?.from === first.id && hit.n >= missing)) return;
  try {
    const items = await findEarlierMessages<Message>(chat.id, {
      n: missing, scan: LOOK_BACK, before: first.createdAt, skip: new Set(inMemory.map((m) => msgKey(chat.id, m.id))),
      keep: (m) => !m.deleted && inScope(m), stop: dropping() ? useMemoryStore().summarizedMark(chat) : undefined,
    });
    found.set(key, { from: first.id, n: missing, items });
  } catch (e) {
    // 库读不出来：用内存里的那些照样发
    console.warn('更早的聊天消息没读出来：', e);
  }
}

/**
 * 上传云端给主动消息用的聊天记录（最多 max 条）：先放范围里的，剩下的位置放最近的别的消息（云端算学业要看，不发给 AI）。
 * history 是要发的那段（去掉了失败的、按设置去掉已总结的），inMemory 是内存里的整段
 */
export function historyToUpload(chat: Chat, history: readonly Message[], inMemory: readonly Message[], preset: Preset | null, max = 200): Message[] {
  const scope = markerScope(preset, 'chatHistory');
  const sendCount = useMessageSettingsStore().sendCount();
  const last = (list: readonly Message[], n: number) => (n > 0 ? list.slice(-n) : []);
  if (scope === 'global') return last(history, Math.min(sendCount ?? max, max));
  const inScope = (m: Message) => inHistoryScope(messageModule(m), scope, 'proactive');
  const picked = last([...earlierHistory(chat, scope, 'proactive', inMemory), ...history.filter(inScope)], Math.min(sendCount ?? max, max));
  const rest = last(history.filter((m) => !inScope(m)), max - picked.length);
  return [...picked, ...rest].sort((a, b) => a.createdAt - b.createdAt);
}
