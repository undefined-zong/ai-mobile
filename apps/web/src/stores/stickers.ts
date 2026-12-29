import { packsFromLorebooks, parseLorebook, parseStickerText, stickerParts, type Lorebook, type LoreCharacter, type LoreSceneId, type ParsedReply } from '@app/shared';
import { defineStore } from 'pinia';
import { computed } from 'vue';
import template from '@/lorebooks/templates/sticker-pack.json';
import { uid } from '@/utils/id';
import { useCharacterStore } from './characters';
import { useLibraryStore } from './library';

/**
 * 表情包（设计文档 §5.7）：一套表情包是一本世界书（自带的在 src/lorebooks/stickers-*.json，同别的自带世界书一样放进世界书库）。
 * 她用着哪本就能发哪套（绑给她的、全局打开的，她单独不用的除外）；你在表情面板里所有的都能发。这里不另存东西，都从世界书里读。
 * 导入一份"名字--链接"的文字时，照 src/lorebooks/templates/sticker-pack.json 建一本新的世界书
 */
export const useStickerStore = defineStore('stickers', () => {
  const lib = useLibraryStore();
  const chars = useCharacterStore();
  const packs = computed(() => packsFromLorebooks(lib.lorebooks));

  /** 她这一次能发的：这一次带上的世界书里的（规则在 loreScenes.ts） */
  function packsOf(character: LoreCharacter, scene: LoreSceneId | null) {
    const ids = new Set(lib.lorebooksFor(scene, character).map((b) => b.id));
    return packs.value.filter((p) => ids.has(p.bookId));
  }

  /** 她的回复：正文和她发的表情包按位置排好 */
  function replyParts(visible: string, tags: ParsedReply['tags'], character: LoreCharacter, scene: LoreSceneId | null) {
    return stickerParts(visible, tags, packsOf(character, scene));
  }

  /** 导入一份表情包文字：照模板建一本世界书；读不出来返回 null */
  function importText(text: string, fallbackName?: string): Lorebook | null {
    const pack = parseStickerText(text, fallbackName);
    if (!pack) return null;
    const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
    // 没有标题行时补上套名，表情面板里显示这个名字
    const links = pack.name === lines[0]?.split(/\s+/)[0] ? lines.join('\n') : [pack.name, ...lines].join('\n');
    const fill = (s: string) =>
      s.replaceAll('{{sticker_pack}}', pack.name).replaceAll('{{sticker_names}}', pack.stickers.map((x) => x.name).join('、')).replaceAll('{{sticker_links}}', links);
    const parsed = parseLorebook(template, pack.name);
    const now = Date.now();
    return lib.addLorebook({
      ...parsed,
      id: uid('lb'),
      name: fill(parsed.name),
      description: parsed.description.replace(/（这是导入表情包时用的模板[^）]*）/, ''),
      entries: parsed.entries.map((e) => ({ ...e, comment: fill(e.comment), content: fill(e.content) })),
      createdAt: now,
      updatedAt: now,
    });
  }

  /** 平时聊天里能不能发这套 */
  function canSend(bookId: string, characterId: string) {
    const c = chars.byId(characterId);
    return !!c && lib.lorebooksFor('free', c).some((b) => b.id === bookId);
  }

  /** 让她能发 / 不能发（同世界书编辑页给这个角色选所有场景 / 不用） */
  function toggleSend(bookId: string, characterId: string) {
    const book = lib.lorebookById(bookId);
    if (book) chars.bindLorebook(characterId, book, !canSend(bookId, characterId));
  }

  return { packs, packsOf, replyParts, importText, canSend, toggleSend };
});
