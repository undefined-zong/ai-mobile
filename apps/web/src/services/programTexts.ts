import { applyTextEdits, HISTORY_SCOPES, historyModuleOf, inHistoryScope, messageModule, substituteMacros, type HistoryScope, type LoreSceneId, type Preset, type PresetUseId } from '@app/shared';
import { earlierHistory, prepareHistory } from '@/services/historyScope';
import { assembleForChat, messageToText, personaOf } from '@/services/prompt';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useLibraryStore } from '@/stores/library';
import { useProgramTextStore } from '@/stores/programTexts';

/** 代码里写死、会发给模型的一句（scripts/gen-program-texts.mjs 从源码抽的）；t：〔名字〕是每次会变的地方 */
export interface ProgramLine {
  s: string;
  t?: 1;
}
export interface ProgramCatalog {
  blocks: Record<string, ProgramLine[]>;
  scenes: { name: string; tasks: string[]; lines: ProgramLine[] }[];
}

let loading: Promise<ProgramCatalog> | null = null;
export function loadProgramCatalog(): Promise<ProgramCatalog> {
  loading ??= import('@/generated/programTexts.json').then((m) => m.default as unknown as ProgramCatalog);
  loading.catch(() => (loading = null));
  return loading;
}

/** 场景任务的句子按在哪件事里分组 */
export const SCENE_LABEL: Record<string, string> = {
  BookReader: '一起看书', Brawl: '对战', Decor: '装修小屋', Escape: '去远方', Fitness: '一起健身', FlightChess: '飞行棋', Heart: '心跳', Home: '家务', Meal: '一起吃饭', mind: '心理咨询',
  Music: '一起听歌', Poke: '戳戳乐', Rest: '休息', secondaryChat: '副对话', Sleep: '哄睡', TruthDare: '真心话大冒险', TurtleSoup: '海龟汤', useRoomLife: '房间里的走动', Watch: '一起看片', Workshop: '创意工坊',
};

/** 最近在聊的那个聊天（优先用着这个预设的角色）：按它拼一遍，看每一块现在是什么字 */
function sampleChat(preset: Preset | undefined) {
  const chat = useChatStore();
  const chars = useCharacterStore();
  const lib = useLibraryStore();
  const rows = chat.chats
    .map((c) => ({ c, character: chars.byId(c.characterId) }))
    .filter((x): x is { c: (typeof x)['c']; character: NonNullable<(typeof x)['character']> } => !!x.character)
    .sort((a, b) => (b.c.updatedAt ?? 0) - (a.c.updatedAt ?? 0));
  return rows.find((x) => preset && lib.chatPresetFor(x.character)?.id === preset.id) ?? rows[0];
}

/** 这个预设现在用在哪：角色的对话预设是 chat，其余是预设页里选的用途 */
function usesFor(preset: Preset): (PresetUseId | 'chat')[] {
  const lib = useLibraryStore();
  const chatting = useCharacterStore().list.some((c) => lib.chatPresetFor(c)?.id === preset.id);
  return [...(chatting ? (['chat'] as const) : []), ...lib.usesOf(preset.id).map((u) => u.id)];
}

/** 这个预设的"当前模块"（free 是主对话）：用在几处就有几个；副对话跟着主对话走 */
export function modulesOf(preset: Preset): LoreSceneId[] {
  return [...new Set(usesFor(preset).map((u) => historyModuleOf(u === 'secondary' ? 'chat' : u)).filter((id): id is LoreSceneId => !!id))];
}

/** 能数条数的范围：预设用在几个模块时"当前模块"不止一个，和模块有关的两种不数 */
function countable(preset: Preset): { scope: HistoryScope; module: LoreSceneId | null }[] {
  const modules = modulesOf(preset);
  return HISTORY_SCOPES.filter(({ id }) => modules.length < 2 || id === 'global' || id === 'chat').map(({ id }) => ({ scope: id, module: modules[0] ?? null }));
}

/** 聊天历史选每一种范围时，最近在聊的那条聊天里有几条（内存里的，加上 prepareCounts 从本机库里找出来的） */
export function scopeCounts(preset: Preset): { name: string; of: Partial<Record<HistoryScope, number>> } | null {
  const s = sampleChat(preset);
  if (!s) return null;
  const user = personaOf(s.c).name;
  const list = useChatStore().list(s.c.id);
  const from = list.filter((m) => messageToText(m, s.character, user)).map(messageModule);
  return {
    name: s.character.name,
    of: Object.fromEntries(countable(preset).map(({ scope, module }) => [scope, from.filter((x) => inHistoryScope(x, scope, module)).length + earlierHistory(s.c, scope, module, list).length])),
  };
}

/** 数条数之前：内存里不够的，从本机库往前找（和真的拼提示词时找的一样） */
export async function prepareCounts(preset: Preset) {
  const s = sampleChat(preset);
  if (!s) return;
  const chat = useChatStore();
  await Promise.all(countable(preset).map((x) => prepareHistory(s.c, chat.list(s.c.id), !!chat.earlierInDb[s.c.id], x)));
}

/** 按现在的聊天用这个预设拼一遍，把每个程序块的原文记进 programTexts（只看，不改聊天、不发请求） */
export async function refreshProgramTexts(preset: Preset | undefined) {
  const s = sampleChat(preset);
  if (!s) return;
  const chat = useChatStore();
  const [first] = preset ? usesFor(preset) : [];
  const use = first === 'chat' ? undefined : first;
  try {
    await chat.loadHistory(s.c.id, undefined, use, preset);
    assembleForChat(s.c, s.character, chat.list(s.c.id), { dryRun: true, preset, use });
  } catch {
    // 一个预设都选不到时拼不出来：还有记下来的和逐句的清单
  }
  useProgramTextStore().flush();
}

/** 原文里的宏换成谁的名字：最近在聊的那个角色和你 */
export function programMacro(preset: Preset | undefined): (t: string) => string {
  const s = sampleChat(preset);
  const ctx = s ? { char: s.character.name, user: personaOf(s.c).name } : { char: '', user: '' };
  return (t) => (s && t.includes('{{') ? substituteMacros(t, ctx) : t);
}

/** 你在原文上写的名字换回宏：换一个角色也照样生效 */
export function programUnmacro(preset: Preset | undefined): (t: string) => string {
  const s = sampleChat(preset);
  if (!s) return (t) => t;
  const pairs = [[s.character.name, '{{char}}'], [personaOf(s.c).name, '{{user}}']].filter(([n]) => (n ?? '').length > 1) as [string, string][];
  return (t) => pairs.reduce((out, [n, m]) => out.split(n).join(m), t);
}

export { applyTextEdits };
