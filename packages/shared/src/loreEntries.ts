import type { LoreEntry, Lorebook } from './types/lorebook.ts';

/**
 * 世界书里的条目怎么新建、怎么复制、怎么挪（世界书编辑页用）。entries 都是 source.entries 里的条目，按 source 里的先后处理。
 * 复制、挪过去的一律换新 uid：粘性 / 冷却按"世界书 id.uid"记，自带世界书的升级也按 uid 找条目，沿用旧的会认错。
 */
type Book = Pick<Lorebook, 'entries'>;

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

/** 列表、提示里怎么称呼这一条：标题，没写标题用关键词，再没有用内容开头 */
export function loreEntryName(e: Pick<LoreEntry, 'comment' | 'keys' | 'content'>): string {
  return e.comment.trim() || e.keys.slice(0, 3).join('、') || e.content.replace(/\s+/g, ' ').trim().slice(0, 20) || '没写标题的条目';
}

/** 空白的一条（默认值同 SillyTavern 新建条目） */
export function blankLoreEntry(uid: string): LoreEntry {
  return {
    uid,
    comment: '',
    keys: [],
    secondaryKeys: [],
    logic: 'and_any',
    content: '',
    constant: false,
    enabled: true,
    position: 'before_char',
    depth: 4,
    role: 'system',
    order: 100,
    probability: 100,
    useProbability: true,
    scanDepth: null,
    caseSensitive: null,
    matchWholeWords: null,
    group: '',
    groupOverride: false,
    groupWeight: 100,
    preventRecursion: false,
    excludeRecursion: false,
    delayUntilRecursion: false,
    ignoreBudget: false,
    triggers: [],
    sticky: 0,
    cooldown: 0,
    delay: 0,
  };
}

function freeUid(book: Book, newId: () => string): string {
  let id = `e-${newId().slice(0, 8)}`;
  while (book.entries.some((e) => e.uid === id)) id = `e-${newId().slice(0, 8)}`;
  return id;
}

/** 在最后加一条空白的 */
export function addLoreEntry(book: Book, newId: () => string): LoreEntry {
  const entry = blankLoreEntry(freeUid(book, newId));
  book.entries.push(entry);
  return entry;
}

/** 复制几条。source 和 target 是同一本时，每条的副本放在它后面、标题加"（副本）"；不是同一本就接在 target 最后。返回复制出来的 */
export function copyLoreEntries(target: Book, source: Book, entries: LoreEntry[], newId: () => string): LoreEntry[] {
  const same = target === source;
  const order = source.entries.filter((e) => entries.includes(e));
  return order.map((e) => {
    const copy = { ...clone(e), uid: freeUid(target, newId) };
    if (same && copy.comment.trim()) copy.comment = `${copy.comment}（副本）`;
    target.entries.splice(same ? target.entries.indexOf(e) + 1 : target.entries.length, 0, copy);
    return copy;
  });
}

/** 把几条挪到另一本的最后，source 里就没有了。返回挪过去的 */
export function moveLoreEntries(target: Book, source: Book, entries: LoreEntry[], newId: () => string): LoreEntry[] {
  if (target === source) return [];
  const moved = copyLoreEntries(target, source, entries, newId);
  source.entries = source.entries.filter((e) => !entries.includes(e));
  return moved;
}
