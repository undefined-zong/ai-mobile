import type { ParsedReply } from './tags.ts';
import type { MessagePart } from './types/chat.ts';
import type { Lorebook } from './types/lorebook.ts';

/**
 * 表情包（设计文档 §5.7）：一套表情包是一本世界书，绑到角色卡上她就能发这一套。
 *
 * 世界书里写着一行一张"名字--链接"的条目就是这套的图（一般关着，不发给她，程序按名字从这里找图）：
 *
 *   黄豆 来源🐧频道          ← 第一行不是"名字--链接"时是标题：第一个词是套名，后面是来源（可以不写这一行）
 *   开枪--https://i.postimg.cc/xxx/IMG_9292.gif
 *   我的天--https://i.postimg.cc/xxx/IMG_9293.gif
 *
 * 能发哪些、怎么发写在同一本世界书的另一条里（常驻，发给她看）。
 * 她在回复里写 [sticker:名字] 发一张；你在输入栏的表情面板里点一张发过去。分隔符认 --、——、：、空格；同名的留第一张。
 */
export interface Sticker {
  name: string;
  url: string;
}

export interface StickerPack {
  /** 世界书 id#条目 uid */
  id: string;
  name: string;
  /** 从哪来的（标题行名字后面那段） */
  source?: string;
  stickers: Sticker[];
  /** 在哪本世界书里：她绑了这本才能发 */
  bookId: string;
  bookName: string;
}

const LINE_RE = /^(.+?)\s*(?:--|——|－－|[:：]|\s)\s*(https?:\/\/\S+)\s*$/;

/** 读一段表情包文字；other 是既不是标题也不是"名字--链接"的行数 */
function readLines(text: string): { name: string; source: string; stickers: Sticker[]; other: number } {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const stickers: Sticker[] = [];
  let name = '';
  let source = '';
  let other = 0;
  lines.forEach((line, i) => {
    const m = LINE_RE.exec(line);
    if (m) {
      const n = (m[1] ?? '').trim().slice(0, 40);
      if (n && !stickers.some((s) => s.name === n)) stickers.push({ name: n, url: m[2] ?? '' });
      return;
    }
    if (i === 0) {
      const [first = '', ...rest] = line.split(/\s+/);
      name = first.slice(0, 30);
      source = rest.join(' ').slice(0, 60);
    } else other++;
  });
  return { name, source, stickers, other };
}

/** 读一份表情包文字（导入时）；一张都读不出来时返回 null。fallbackName：没有标题行时的套名（文件名） */
export function parseStickerText(text: string, fallbackName = '表情包'): { name: string; source?: string; stickers: Sticker[] } | null {
  const r = readLines(text);
  if (!r.stickers.length) return null;
  return { name: r.name || fallbackName.slice(0, 30) || '表情包', ...(r.source ? { source: r.source } : {}), stickers: r.stickers };
}

/** "表情包 · 黄豆" → "黄豆" */
function packNameOf(bookName: string): string {
  return bookName.replace(/^表情包\s*[·・:：\-—]\s*/, '').trim() || bookName;
}

/**
 * 世界书里的表情包：每本里写着"名字--链接"的条目（开着关着都算）各是一套。
 * 条目里只能夹一两行别的字（标题行），免得普通设定里碰巧有个链接也被当成表情包
 */
export function packsFromLorebooks(books: readonly Pick<Lorebook, 'id' | 'name' | 'entries' | 'deleted'>[]): StickerPack[] {
  const out: StickerPack[] = [];
  for (const b of books) {
    if (b.deleted) continue;
    for (const e of b.entries) {
      const r = readLines(e.content);
      if (!r.stickers.length || r.other > 1) continue;
      out.push({ id: `${b.id}#${e.uid}`, name: r.name || packNameOf(b.name), ...(r.source ? { source: r.source } : {}), stickers: r.stickers, bookId: b.id, bookName: b.name });
    }
  }
  return out;
}

/** 比名字时不看标点和空格（"哦是吗"也算"哦是吗？"） */
function bare(s: string): string {
  return s.replace(/[\s\p{P}\p{S}]/gu, '');
}

/**
 * 在这几套里按名字找一张：先找一模一样的，再找不看标点一样的，再找包含关系的
 * （"桀桀"→"桀桀桀"；太短的名字不算，免得"不存在"找成"不"）；都找不到返回 null
 */
export function findSticker(packs: readonly StickerPack[], name: string): (Sticker & { pack: string }) | null {
  const want = name.trim();
  const w = bare(want);
  if (!w) return null;
  const tests: ((s: Sticker) => boolean)[] = [
    (s) => s.name === want,
    (s) => bare(s.name) === w,
    (s) => w.length >= 2 && bare(s.name).includes(w),
    (s) => bare(s.name).length >= 3 && w.includes(bare(s.name)),
  ];
  for (const match of tests) {
    for (const p of packs) {
      const s = p.stickers.find(match);
      if (s) return { ...s, pack: p.name };
    }
  }
  return null;
}

/**
 * 她的回复按写到的位置排好：表情包（[sticker:名字]）前后的字各是一段，表情包夹在中间单独显示。
 * packs 是她能发的（绑了的世界书里的）；名字对不上的不发。一张都没有时就是一段正文（可以是空的，流式刚开始时）
 */
export function stickerParts(visible: string, tags: ParsedReply['tags'], packs: readonly StickerPack[]): MessagePart[] {
  const out: MessagePart[] = [];
  let last = 0;
  for (const { tag, at } of tags) {
    if (tag.kind !== 'sticker') continue;
    const s = findSticker(packs, tag.value);
    if (!s) continue;
    const t = visible.slice(last, at).trim();
    if (t) out.push({ type: 'text', text: t });
    out.push({ type: 'sticker', name: s.name, url: s.url, pack: s.pack });
    last = at;
  }
  const t = visible.slice(last).trim();
  if (t || !out.length) out.push({ type: 'text', text: t });
  return out;
}
