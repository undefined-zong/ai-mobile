/**
 * 表情包（设计文档 §5.7）：一套一套的，每张是"名字 + 图片链接"。
 * 她在回复里写 [sticker:名字] 发一张，你在输入栏的表情面板里点一张发过去。
 *
 * 文件格式（小手机里常见的那种，一行一张）：
 *
 *   黄豆 来源🐧频道          ← 第一行不是"名字--链接"时是标题：第一个词是套名，后面是来源（可以不写这一行）
 *
 *   开枪--https://i.postimg.cc/xxx/IMG_9292.gif
 *   我的天--https://i.postimg.cc/xxx/IMG_9293.gif
 *
 * 分隔符认 --、——、：、空格；同名的留第一张。
 */
export interface Sticker {
  name: string;
  url: string;
}

export interface StickerPack {
  id: string;
  name: string;
  /** 从哪来的（文件第一行名字后面那段） */
  source?: string;
  stickers: Sticker[];
  /** 哪几个角色能发；不写是都能发。你自己在表情面板里一直都能用 */
  characterIds?: string[];
  /** 从 App 自带的哪个文件放进来的 */
  seedFile?: string;
}

const LINE_RE = /^(.+?)\s*(?:--|——|－－|[:：]|\s)\s*(https?:\/\/\S+)\s*$/;

/** 读一份表情包文本；一张都读不出来时返回 null。fallbackName：没有标题行时的套名（文件名） */
export function parseStickerText(text: string, fallbackName = '表情包'): Omit<StickerPack, 'id'> | null {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const stickers: Sticker[] = [];
  let name = '';
  let source = '';
  lines.forEach((line, i) => {
    const m = LINE_RE.exec(line);
    if (m) {
      const n = (m[1] ?? '').trim().slice(0, 40);
      if (n && !stickers.some((s) => s.name === n)) stickers.push({ name: n, url: m[2] ?? '' });
      return;
    }
    if (i === 0 && !stickers.length) {
      const [first = '', ...rest] = line.split(/\s+/);
      name = first.slice(0, 30);
      source = rest.join(' ').slice(0, 60);
    }
  });
  if (!stickers.length) return null;
  return { name: name || fallbackName.slice(0, 30) || '表情包', ...(source ? { source } : {}), stickers };
}

/** 这套这个角色能不能发 */
export function packForCharacter(pack: StickerPack, characterId: string): boolean {
  return !pack.characterIds || pack.characterIds.includes(characterId);
}

/** 比名字时不看标点和空格（"哦是吗"也算"哦是吗？"） */
function bare(s: string): string {
  return s.replace(/[\s\p{P}\p{S}]/gu, '');
}

/**
 * 按名字找一张：先在她能发的几套里找，再在别的套里找（她学你发过的那张）。
 * 先找一模一样的，再找不看标点一样的，再找包含关系的（"桀桀"→"桀桀桀"；太短的名字不算，免得"不存在"找成"不"）；都找不到返回 null
 */
export function findSticker(packs: readonly StickerPack[], name: string, characterId?: string): (Sticker & { pack: string }) | null {
  const want = name.trim();
  const w = bare(want);
  if (!w) return null;
  const order = characterId ? [...packs.filter((p) => packForCharacter(p, characterId)), ...packs.filter((p) => !packForCharacter(p, characterId))] : [...packs];
  const tests: ((s: Sticker) => boolean)[] = [
    (s) => s.name === want,
    (s) => bare(s.name) === w,
    (s) => w.length >= 2 && bare(s.name).includes(w),
    (s) => bare(s.name).length >= 3 && w.includes(bare(s.name)),
  ];
  for (const match of tests) {
    for (const p of order) {
      const s = p.stickers.find(match);
      if (s) return { ...s, pack: p.name };
    }
  }
  return null;
}

/** 写给模型看的：她能发哪些（按套列名字）；一套都没有时为空 */
export function stickerPromptLines(packs: readonly StickerPack[], characterId: string): string {
  const mine = packs.filter((p) => packForCharacter(p, characterId) && p.stickers.length);
  if (!mine.length) return '';
  return `能发的表情包（[sticker:] 里写名字）：\n${mine.map((p) => `- ${p.name}：${p.stickers.map((s) => s.name).join('、')}`).join('\n')}`;
}
