import { applyTextEdits, substituteMacros, type Preset } from '@app/shared';
import { assembleForChat, personaOf } from '@/services/prompt';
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

/** 按现在的聊天拼一遍，把每个程序块的原文记进 programTexts（只看，不改聊天、不发请求） */
export function refreshProgramTexts(preset: Preset | undefined) {
  const s = sampleChat(preset);
  if (!s) return;
  const chat = useChatStore();
  try {
    assembleForChat(s.c, s.character, chat.list(s.c.id), { dryRun: true });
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
