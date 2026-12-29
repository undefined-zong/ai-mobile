import { presetUse, PRESET_USES, type PresetUseId } from './presetUses.ts';
import { getScene, SCENES, type SceneId } from './scenes.ts';
import type { Character } from './types/character.ts';
import type { Lorebook } from './types/lorebook.ts';

/**
 * 世界书用在哪（设计文档 §5.3）。同一个场景里，不同的角色可以用不同的世界书：
 * - 全局：Lorebook.global 打开，所有角色、所有场景都用；
 * - 所有角色在某些场景：Lorebook.scenes；
 * - 单个角色：记在角色卡上。lorebookIds 是绑给Ta的，lorebookScenes 里写了就只在那几个场景用，没写是所有场景；
 *   lorebookSkips 是Ta不用的场景（全局、所有角色都用的也能让Ta不用）。
 * 带上以后照旧：预设的"使用世界书"开着才发，条目按关键词 / 常驻触发。
 */

/** 能绑的场景：日常聊天（free）、一起做事的每件事，加上Ta说话的别的地方（通话、主动消息、朋友圈……，id 同预设用途） */
export type LoreSceneId = SceneId | 'call' | 'proactive' | 'mind' | 'social' | 'community' | 'diary' | 'parallel' | 'theater' | 'novel';

export interface LoreScene {
  id: LoreSceneId;
  label: string;
  icon: string;
}

/** 名字、图标和预设页里的用途一样 */
function fromUse(id: Exclude<LoreSceneId, SceneId>): LoreScene {
  const u = presetUse(id);
  return { id, label: u?.label ?? id, icon: u?.icon ?? 'i-lucide-circle' };
}

const FREE = getScene('free');

export const LORE_SCENE_GROUPS: { label: string; scenes: LoreScene[] }[] = [
  { label: '聊天', scenes: [{ id: 'free', label: FREE.name, icon: FREE.icon }, fromUse('call'), fromUse('proactive')] },
  { label: '一起做事', scenes: SCENES.map((s) => ({ id: s.id, label: s.name, icon: s.icon })) },
  { label: '其他', scenes: [fromUse('mind'), fromUse('social'), fromUse('community'), fromUse('diary'), fromUse('parallel'), fromUse('theater'), fromUse('novel')] },
];

export const LORE_SCENES: LoreScene[] = LORE_SCENE_GROUPS.flatMap((g) => g.scenes);

export function loreSceneLabel(id: LoreSceneId): string {
  return LORE_SCENES.find((s) => s.id === id)?.label ?? id;
}

/** 一个场景分了好几个用途的，都算那个场景；聊天和聊天里的配图算日常聊天 */
const USE_SCENE: Partial<Record<PresetUseId | 'chat', LoreSceneId>> = {
  chat: 'free',
  image: 'free',
  'heart-voice': 'heart',
  'sleep-scene': 'sleep',
  'sleep-story-long': 'sleep',
  'game-truthdare': 'game',
  'game-flight': 'game',
  'game-decor': 'game',
  'game-brawl': 'game',
  'game-kingdom': 'game',
  'game-kingdom-image': 'game',
  'game-workshop': 'game',
  'game-workshop-image': 'game',
  'decor-life': 'game',
  'community-image': 'community',
};

/** 这个用途（chat 是角色的对话预设）算哪个场景；总结、节律、立绘、计划这些后台任务不属于哪个场景，为 null（绑给角色的、全局打开的照样带） */
export function loreSceneOf(use: PresetUseId | 'chat'): LoreSceneId | null {
  const id = USE_SCENE[use] ?? use.replace(/^(?:scene|image):/, '');
  return LORE_SCENES.find((s) => s.id === id)?.id ?? null;
}

/** 这个场景里Ta说话用的用途（不含画图的）；日常聊天是 chat（每个角色自己的对话预设） */
export function loreSceneUses(id: LoreSceneId): (PresetUseId | 'chat')[] {
  return [...(id === 'free' ? (['chat'] as const) : []), ...PRESET_USES.filter((u) => u.category !== 'image' && loreSceneOf(u.id) === id).map((u) => u.id)];
}

/** 角色卡上和世界书有关的几样 */
export type LoreCharacter = Pick<Character, 'lorebookIds' | 'lorebookScenes' | 'lorebookSkips'>;
type LoreBook = Pick<Lorebook, 'id' | 'global' | 'scenes'>;

export type LoreReason = 'character' | 'scene' | 'global';

/**
 * 这个角色在这个场景里用不用这本、因为什么；不用时为 null。scene 为 null 是不属于哪个场景的后台任务（总结、节律、立绘……）。
 * 越具体的越算数：单独给Ta选了这个场景 → Ta在这个场景不用 → 绑了Ta的所有场景 → 所有角色在这个场景都用 → 全局
 */
export function loreReason(book: LoreBook, character: LoreCharacter | null | undefined, scene: LoreSceneId | null): LoreReason | null {
  const bound = !!character?.lorebookIds?.includes(book.id);
  const only = bound ? character?.lorebookScenes?.[book.id] : undefined;
  if (scene && only?.includes(scene)) return 'character';
  const skip = character?.lorebookSkips?.[book.id];
  if (skip === 'all' || (scene && skip?.includes(scene))) return null;
  if (bound && !only) return 'character';
  if (scene && book.scenes?.includes(scene)) return 'scene';
  return book.global ? 'global' : null;
}

/** 这一次带上的世界书：绑给角色的在前（按绑的先后），再是所有角色在这个场景都用的、全局打开的；同一本只带一次 */
export function pickLorebooks(books: readonly Lorebook[], character: LoreCharacter | null | undefined, scene: LoreSceneId | null): Lorebook[] {
  const of = (reason: LoreReason) => books.filter((b) => loreReason(b, character, scene) === reason);
  const order = character?.lorebookIds ?? [];
  return [...of('character').sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)), ...of('scene'), ...of('global')];
}

/** 这个角色用这本的场景（所有场景里的哪些）；all：每个场景和后台任务都用 */
export function loreScenesOf(book: LoreBook, character: LoreCharacter): { scenes: LoreSceneId[]; all: boolean } {
  const scenes = LORE_SCENES.map((s) => s.id).filter((id) => loreReason(book, character, id));
  return { scenes, all: scenes.length === LORE_SCENES.length && !!loreReason(book, character, null) };
}

/** 去掉这本在这个角色身上的设置 */
export function clearLore(bookId: string, character: LoreCharacter): LoreCharacter {
  const { [bookId]: _only, ...scenes } = character.lorebookScenes ?? {};
  const { [bookId]: _skip, ...skips } = character.lorebookSkips ?? {};
  return {
    lorebookIds: character.lorebookIds.filter((id) => id !== bookId),
    lorebookScenes: Object.keys(scenes).length ? scenes : undefined,
    lorebookSkips: Object.keys(skips).length ? skips : undefined,
  };
}

/** 换掉这本在这个角色身上的设置：bound 绑不绑，only 只在这些场景（不给是所有场景），skip 在这些场景不用 */
function putLore(bookId: string, character: LoreCharacter, bound: boolean, only?: LoreSceneId[], skip?: LoreSceneId[] | 'all'): LoreCharacter {
  const rest = clearLore(bookId, character);
  const { lorebookIds } = character;
  return {
    lorebookIds: !bound ? rest.lorebookIds : lorebookIds.includes(bookId) ? lorebookIds : [...lorebookIds, bookId],
    lorebookScenes: bound && only ? { ...rest.lorebookScenes, [bookId]: only } : rest.lorebookScenes,
    lorebookSkips: skip?.length ? { ...rest.lorebookSkips, [bookId]: skip } : rest.lorebookSkips,
  };
}

/** 这个角色所有场景都用 / 都不用这本（所有角色都用的、全局打开的，也能单独让Ta不用） */
export function setLoreAll(book: LoreBook, character: LoreCharacter, on: boolean): LoreCharacter {
  return putLore(book.id, character, on, undefined, !on && (book.global || book.scenes?.length) ? 'all' : undefined);
}

/** 这个角色在这一个场景里用 / 不用这本，别的场景不变 */
export function setLoreScene(book: LoreBook, character: LoreCharacter, scene: LoreSceneId, on: boolean): LoreCharacter {
  const id = book.id;
  const bound = character.lorebookIds.includes(id);
  const only = bound ? character.lorebookScenes?.[id] : undefined;
  const skip = character.lorebookSkips?.[id];
  const without = (list: LoreSceneId[]) => list.filter((x) => x !== scene);
  // 先去掉这个场景单独的设置，看剩下的结果对不对；不对再加上
  const restOnly = only && without(only);
  const restSkip = skip === 'all' ? skip : skip && without(skip);
  const next = putLore(id, character, bound && (!only || !!restOnly?.length), restOnly?.length ? restOnly : undefined, restSkip);
  if (!!loreReason(book, next, scene) === on) return next;
  if (on) return putLore(id, next, true, [...(restOnly ?? []), scene], restSkip);
  return putLore(id, next, next.lorebookIds.includes(id), next.lorebookScenes?.[id], [...(Array.isArray(restSkip) ? restSkip : []), scene]);
}

/** 上传云端的世界书：去掉只有导出时才用的字段 */
export function packLorebooks(books: readonly Lorebook[]): Lorebook[] {
  return books.map(({ extra: _extra, entries, ...book }) => ({ ...book, entries: entries.map(({ extra: _entryExtra, ...entry }) => entry) }));
}
