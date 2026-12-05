import { findSticker, parseStickerText, stickerPromptLines, type StickerPack } from '@app/shared';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { autoSave, getOne, write } from '@/db/idb';
import { uid } from '@/utils/id';

/**
 * 表情包（设计文档 §5.7）：src/stickers/ 里的表情包文件（一行"名字--链接"），
 * 第一次打开时放进来，之后能删、能改谁能发；删掉的不会再放回来；往文件夹里加一个文件就多一套。
 * 你自己导入的（粘贴文字或选 .txt 文件）也放在这里。图片是链接，不存进本机。
 */
const FILES = import.meta.glob<string>('../stickers/*.txt', { eager: true, query: '?raw', import: 'default' });

function readSeeds(): StickerPack[] {
  const out: StickerPack[] = [];
  for (const [path, text] of Object.entries(FILES)) {
    const file = path.split('/').pop() ?? path;
    const pack = parseStickerText(text, file.replace(/\.txt$/i, ''));
    if (pack) out.push({ ...pack, id: `stickers-${file.replace(/\.txt$/i, '')}`, seedFile: file });
  }
  return out;
}

const SEEDS = readSeeds();

function validPack(p: unknown): p is StickerPack {
  const x = p as StickerPack | null;
  return !!x && typeof x.id === 'string' && typeof x.name === 'string' && Array.isArray(x.stickers);
}

export const useStickerStore = defineStore('stickers', () => {
  const packs = ref<StickerPack[]>([]);
  // 别的设备改了（同步）：放进来
  const saver = autoSave('settings', () => [{ key: 'stickerPacks', value: packs.value }], () => packs.value, {
    apply: ([c]) => {
      if (c && !c.deleted && Array.isArray(c.value)) packs.value = (c.value as unknown[]).filter(validPack);
    },
  });

  async function hydrate() {
    const [saved, seeded] = await Promise.all([getOne<StickerPack[]>('settings', 'stickerPacks'), getOne<string[]>('settings', 'seededStickerFiles')]);
    const done = new Set(Array.isArray(seeded) ? seeded : []);
    const list = Array.isArray(saved) ? saved.filter(validPack) : [];
    // 新的表情包文件（第一次打开，或者 App 更新后多了一个）：放进来；放进来过、又被你删掉的不再放回来
    for (const s of SEEDS) {
      if (done.has(s.seedFile ?? s.id)) continue;
      if (!list.some((p) => p.id === s.id)) list.push(s);
      done.add(s.seedFile ?? s.id);
    }
    packs.value = list;
    await write('settings', [
      { key: 'stickerPacks', value: JSON.parse(JSON.stringify(list)) },
      { key: 'seededStickerFiles', value: [...done] },
    ]);
    saver.start();
  }

  /** 导入一份表情包文本；读不出来返回 null */
  function importText(text: string, fallbackName?: string): StickerPack | null {
    const parsed = parseStickerText(text, fallbackName);
    if (!parsed) return null;
    const pack: StickerPack = { ...parsed, id: uid('stickers') };
    packs.value.push(pack);
    return pack;
  }

  function remove(id: string) {
    packs.value = packs.value.filter((p) => p.id !== id);
  }

  /** 这个角色能不能发这套：点一下换；全都勾上时存成"都能发"（以后新来的角色也能发） */
  function toggleCharacter(id: string, characterId: string, allIds: string[]) {
    const p = packs.value.find((x) => x.id === id);
    if (!p) return;
    const now = new Set(p.characterIds ?? allIds);
    if (now.has(characterId)) now.delete(characterId);
    else now.add(characterId);
    if (allIds.every((c) => now.has(c))) delete p.characterIds;
    else p.characterIds = [...now];
  }

  function find(name: string, characterId?: string) {
    return findSticker(packs.value, name, characterId);
  }

  /** 拼进提示词的：她能发哪些 */
  function promptLines(characterId: string) {
    return stickerPromptLines(packs.value, characterId);
  }

  return { packs, hydrate, importText, remove, toggleCharacter, find, promptLines };
});
