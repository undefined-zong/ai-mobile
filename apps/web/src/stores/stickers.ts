import { packsFromLorebooks, parseLorebook, parseStickerText, stickerParts, type Character, type Lorebook, type ParsedReply } from '@app/shared';
import { defineStore } from 'pinia';
import { computed } from 'vue';
import template from '@/lorebooks/templates/sticker-pack.json';
import { uid } from '@/utils/id';
import { useCharacterStore } from './characters';
import { useLibraryStore } from './library';

/**
 * 表情包（设计文档 §5.7）：一套表情包是一本世界书（自带的在 src/lorebooks/stickers-*.json，同别的自带世界书一样放进世界书库）。
 * 她绑了哪本就能发哪套；你在表情面板里所有的都能发。这里不另存东西，都从世界书里读。
 * 导入一份"名字--链接"的文字时，照 src/lorebooks/templates/sticker-pack.json 建一本新的世界书
 */
export const useStickerStore = defineStore('stickers', () => {
  const lib = useLibraryStore();
  const chars = useCharacterStore();
  const packs = computed(() => packsFromLorebooks(lib.lorebooks));

  /** 她能发的：绑在她角色卡上的世界书里的 */
  function packsOf(character: Pick<Character, 'lorebookIds'>) {
    const ids = new Set(character.lorebookIds);
    return packs.value.filter((p) => ids.has(p.bookId));
  }

  /** 她的回复：正文和她发的表情包按位置排好 */
  function replyParts(visible: string, tags: ParsedReply['tags'], character: Pick<Character, 'lorebookIds'>) {
    return stickerParts(visible, tags, packsOf(character));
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

  function isBound(bookId: string, characterId: string) {
    return !!chars.byId(characterId)?.lorebookIds.includes(bookId);
  }

  /** 绑上 / 解绑（同角色卡 → 世界书里勾选） */
  function toggleBind(bookId: string, characterId: string) {
    const c = chars.byId(characterId);
    if (!c) return;
    c.lorebookIds = c.lorebookIds.includes(bookId) ? c.lorebookIds.filter((x) => x !== bookId) : [...c.lorebookIds, bookId];
    c.updatedAt = Date.now();
  }

  return { packs, packsOf, replyParts, importText, isBound, toggleBind };
});
