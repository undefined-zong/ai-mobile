import {
  isRoleplayCategory, LORE_SCENES, loreReason, loreSceneLabel, loreScenesOf, loreSceneUses,
  type Character, type LoreCharacter, type LoreScene, type LoreSceneId, type Lorebook, type Preset,
} from '@app/shared';
import { useCharacterStore } from '@/stores/characters';
import { useLibraryStore } from '@/stores/library';

/**
 * 世界书用在哪（规则在 packages/shared/src/loreScenes.ts）：界面上怎么写，
 * 和"选了在这里用，但那里的预设关着'使用世界书'，发不出去"的提醒。
 */
type LoreBook = Pick<Lorebook, 'id' | 'global' | 'scenes'>;

function brief(names: string[], max: number): string {
  return names.length > max ? `${names.slice(0, max).join('、')}等 ${names.length} 个场景` : names.join('、');
}

/** 几个场景的名字，多了写个数 */
export function loreScenesText(ids: readonly LoreSceneId[], max = 3): string {
  return brief(ids.map(loreSceneLabel), max);
}

/** 这个角色在哪些场景用这本：所有场景 / 健身、哄睡 / 除了健身都用 / 不用 */
export function loreUseText(book: LoreBook, character: LoreCharacter): string {
  const { scenes, all } = loreScenesOf(book, character);
  if (all) return '所有场景';
  if (!scenes.length) return '不用';
  const missing = LORE_SCENES.map((s) => s.id).filter((id) => !scenes.includes(id));
  return missing.length && missing.length < scenes.length ? `除了${loreScenesText(missing)}都用` : loreScenesText(scenes);
}

/** 给这个角色单独选过（绑了、或者让Ta不用） */
export function hasOwnLore(book: LoreBook, character: LoreCharacter): boolean {
  return character.lorebookIds.includes(book.id) || (!!character.lorebookSkips?.[book.id] && !!(book.global || book.scenes?.length));
}

/** 用在哪：全局、所有角色都用的场景、单独选过的角色；哪都没选时为空 */
export function loreScopeLabels(book: LoreBook): string[] {
  const own = useCharacterStore().list.filter((c) => hasOwnLore(book, c)).map((c) => {
    const text = loreUseText(book, c);
    return text === '所有场景' ? c.name : `${c.name} · ${text}`;
  });
  return [...(book.global ? ['全局'] : []), ...(book.scenes ?? []).map((id) => `所有角色 · ${loreSceneLabel(id)}`), ...own];
}

/** 这个角色在这个场景里用这本是从哪来的；只给Ta在这个场景选的为空 */
export function loreSourceTag(book: LoreBook, character: LoreCharacter, scene: LoreSceneId | null): '全局' | '所有角色' | '所有场景' | '' {
  const why = loreReason(book, character, scene);
  if (why === 'character') return scene && character.lorebookScenes?.[book.id]?.includes(scene) ? '' : '所有场景';
  return why === 'scene' ? '所有角色' : why ? '全局' : '';
}

/** 写全的：全局 / 所有角色 · 健身 / 小克 · 所有场景 / 小克 · 健身 */
export function loreSource(book: LoreBook, character: Character, scene: LoreSceneId | null): string {
  const tag = loreSourceTag(book, character, scene);
  if (tag === '全局') return tag;
  const place = scene ? loreSceneLabel(scene) : '';
  return tag === '所有角色' ? `所有角色 · ${place}` : `${character.name} · ${tag || place}`;
}

export interface LoreOffPreset {
  preset: Preset;
  /** 用着这个预设的场景 */
  places: string[];
}

/** 这些场景里（各给出在那里用着世界书的角色；null 是没有角色的，例如网友发帖），哪些预设关着"使用世界书" */
function offPresets(places: { scene: LoreScene; users: (Character | null)[] }[]): LoreOffPreset[] {
  const lib = useLibraryStore();
  const out = new Map<string, LoreOffPreset>();
  for (const { scene, users } of places) {
    for (const use of loreSceneUses(scene.id)) {
      // 跟随对话预设的，每个角色用的可能不一样
      for (const c of users) {
        const preset = use === 'chat' ? lib.chatPresetFor(c) : lib.presetForUse(use, c);
        if (!preset || (preset.worldInfoEnabled ?? isRoleplayCategory(preset.category))) continue;
        const row = out.get(preset.id) ?? { preset, places: [] };
        if (!row.places.includes(scene.label)) row.places.push(scene.label);
        out.set(preset.id, row);
      }
    }
  }
  return [...out.values()];
}

/** 这本选了要用、却因为预设关着"使用世界书"发不出去的地方 */
export function loreOffPresets(book: LoreBook): LoreOffPreset[] {
  const chars = useCharacterStore().list;
  return offPresets(LORE_SCENES.map((scene) => {
    const users: (Character | null)[] = chars.filter((c) => loreReason(book, c, scene.id));
    return { scene, users: users.length || !loreReason(book, null, scene.id) ? users : [null] };
  }));
}

/** 这个场景里有角色用着世界书、预设却关着"使用世界书"的 */
export function loreOffIn(sceneId: LoreSceneId): LoreOffPreset[] {
  const lib = useLibraryStore();
  const users = useCharacterStore().list.filter((c) => lib.lorebooksFor(sceneId, c).length);
  return offPresets(LORE_SCENES.filter((s) => s.id === sceneId).map((scene) => ({ scene, users })));
}
