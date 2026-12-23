import type { ProgramText, PromptBlock, TextEdit } from './types/preset.ts';

/**
 * 程序填充块里的字也归你改（预设编辑页点开程序块）：
 * - edits：改过的每一句。程序每次拼好这一块以后按顺序换：from 出现在哪就在哪换成 to。
 *   模板句（t）里〔名字〕是每次会变的地方（时间、名字、那件事……），to 里可以挪位置、可以删；
 * - frame：整块的外框，〔原文〕是程序拼好的内容，前后随便写；不写〔原文〕就是整块自己写，程序的不发。
 * 宏（{{user}} {{char}}……）在 from、to、frame 里都认。手机和云端用的是同一个函数。
 */
export const FRAME_SLOT = '〔原文〕';
const HOLE = /〔([^〔〕\n]+)〕/g;

type Token = { hole: string } | { text: string };

function tokens(s: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  for (const m of s.matchAll(HOLE)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push({ hole: m[1]! });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}

const isHole = (t: Token | undefined): t is { hole: string } => !!t && 'hole' in t;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function applyTemplate(text: string, from: string, to: string): string {
  const a = tokens(from);
  const b = tokens(to);
  // 两边开头、结尾是同一个会变的地方：不用匹配它，原样留着
  while (a.length > 1 && isHole(a[0]) && isHole(b[0]) && a[0].hole === b[0].hole) a.shift(), b.shift();
  while (a.length > 1 && isHole(a.at(-1)) && isHole(b.at(-1)) && (a.at(-1) as { hole: string }).hole === (b.at(-1) as { hole: string }).hole) a.pop(), b.pop();
  if (!a.some((t) => !isHole(t))) return text;
  const names: string[] = [];
  const source = a
    .map((t, i) => {
      if (!isHole(t)) return esc(t.text);
      const again = names.indexOf(t.hole);
      if (again >= 0) return `\\${again + 1}`;
      names.push(t.hole);
      return i === 0 ? '([^\\n]*?)' : i === a.length - 1 ? '([^\\n]*)' : '([\\s\\S]{0,6000}?)';
    })
    .join('');
  return text.replace(new RegExp(source, 'g'), (...m: unknown[]) => b.map((t) => (isHole(t) ? (names.includes(t.hole) ? String(m[names.indexOf(t.hole) + 1] ?? '') : `〔${t.hole}〕`) : t.text)).join(''));
}

/** 按顺序换掉改过的句子 */
export function applyTextEdits(text: string, edits: readonly TextEdit[] | undefined, macro: (t: string) => string = (t) => t): string {
  if (!edits?.length || !text) return text;
  let out = text;
  for (const e of edits) {
    if (!e.from) continue;
    const to = macro(e.to);
    for (const from of new Set([e.from, macro(e.from)])) {
      if (!from) continue;
      out = e.t ? applyTemplate(out, from, to) : out.split(from).join(to);
    }
  }
  return out;
}

/** 程序拼好的内容 → 这一块实际发的：先换改过的句子，再套外框。程序这次没有内容、外框里又写了〔原文〕时不发 */
export function renderProgramText(program: ProgramText | undefined, text: string, macro: (t: string) => string = (t) => t): string {
  if (!program) return text;
  const body = applyTextEdits(text, program.edits, macro);
  const frame = program.frame;
  if (!frame?.trim()) return body;
  if (!frame.includes(FRAME_SLOT)) return macro(frame);
  return body.trim() ? frame.split(FRAME_SLOT).map(macro).join(body) : '';
}

/** 这一块改过没有 */
export function programTouched(b: Pick<PromptBlock, 'program'>): boolean {
  return !!b.program && (!!b.program.edits?.length || !!b.program.frame?.trim());
}

const CLAUSE = /[，。；：！？、\n“”"「」（）()]/;

/**
 * 直接在原文上改了以后，算出改的是哪几句：逐行对比，行里再缩到改动的那几个字，前后带到标点为止
 * （只写改动的那几个字的话，下次程序拼的字一多就会换错地方）。只加了字的，把紧挨着的那一句当位置
 */
export function diffTextEdits(before: string, after: string): TextEdit[] {
  if (before === after) return [];
  const a = before.split('\n');
  const b = after.split('\n');
  // 行的最长公共子序列；太长的只去掉头尾一样的，中间整段换
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1;
  const x = a.slice(head, a.length - tail);
  const y = b.slice(head, b.length - tail);
  const hunks: { from: number; del: string[]; add: string[] }[] = [];
  if (x.length * y.length > 250_000) hunks.push({ from: head, del: x, add: y });
  else {
    const w = y.length + 1;
    const lcs = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i -= 1) for (let j = y.length - 1; j >= 0; j -= 1) lcs[i * w + j] = x[i] === y[j] ? lcs[(i + 1) * w + j + 1]! + 1 : Math.max(lcs[(i + 1) * w + j]!, lcs[i * w + j + 1]!);
    let i = 0;
    let j = 0;
    let cur: (typeof hunks)[number] | null = null;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        cur = null;
        i += 1;
        j += 1;
        continue;
      }
      if (!cur) hunks.push((cur = { from: head + i, del: [], add: [] }));
      if (j >= y.length || (i < x.length && lcs[(i + 1) * w + j]! >= lcs[i * w + j + 1]!)) cur.del.push(x[i++]!);
      else cur.add.push(y[j++]!);
    }
  }
  const out: TextEdit[] = [];
  const push = (from: string, to: string) => {
    if (from && from !== to && !out.some((e) => e.from === from)) out.push({ from, to });
  };
  for (const h of hunks) {
    // 行数一样：一行对一行；不一样：整段换
    if (h.del.length === h.add.length) h.del.forEach((line, k) => refine(line, h.add[k]!, push, a[h.from + k - 1]));
    else if (!h.del.length) {
      // 只加了几行：接在上一行后面（没有上一行就放在下一行前面）
      const prev = a[h.from - 1];
      const next = a[h.from];
      if (prev?.trim()) push(prev, [prev, ...h.add].join('\n'));
      else if (next?.trim()) push(next, [...h.add, next].join('\n'));
    } else if (!h.add.length) {
      // 删掉几行：连着换行一起删
      const block = h.del.join('\n');
      push(h.from > 0 ? `\n${block}` : h.from + h.del.length < a.length ? `${block}\n` : block, '');
    } else push(h.del.join('\n'), h.add.join('\n'));
  }
  return out;
}

function refine(before: string, after: string, push: (from: string, to: string) => void, prev?: string) {
  if (before === after) return;
  if (!before.trim()) return prev?.trim() ? push(`${prev}\n${before}`, `${prev}\n${after}`) : undefined;
  let s = 0;
  while (s < before.length && s < after.length && before[s] === after[s]) s += 1;
  let e = 0;
  while (e < before.length - s && e < after.length - s && before[before.length - 1 - e] === after[after.length - 1 - e]) e += 1;
  let from = s;
  let to = before.length - e;
  // 往前、往后带到标点（或行首行尾）
  while (from > 0 && !CLAUSE.test(before[from - 1]!)) from -= 1;
  while (to < before.length && !CLAUSE.test(before[to]!)) to += 1;
  if (to - from < 4) {
    // 光一两个字会换错地方：再往前带一句
    from = Math.max(0, from - 1);
    while (from > 0 && !CLAUSE.test(before[from - 1]!)) from -= 1;
  }
  if (from === to) return push(before, after);
  push(before.slice(from, to), after.slice(from, after.length - (before.length - to)));
}

/** text 里 at 这个位置落在 cand 这一句里时，这一句从哪到哪、每个会变的地方是什么字 */
function instanceAt(text: string, cand: TextEdit['from'], t: boolean, at: number, size: number): { start: number; parts: { token: Token; text: string }[] } | null {
  if (!t) {
    for (let i = text.indexOf(cand); i >= 0; i = text.indexOf(cand, i + 1)) if (i <= at && i + cand.length >= at + size) return { start: i, parts: [{ token: { text: cand }, text: cand }] };
    return null;
  }
  const list = tokens(cand);
  const names: string[] = [];
  const source = list
    .map((x, i) => {
      if (!isHole(x)) return `(${esc(x.text)})`;
      const again = names.indexOf(x.hole);
      names.push(x.hole);
      return again >= 0 ? `(\\${again + 1})` : i === 0 ? '([^\\n]*?)' : i === list.length - 1 ? '([^\\n]*)' : '([\\s\\S]{0,6000}?)';
    })
    .join('');
  // 同一个会变的地方出现两次的句子少见：不按模板改，按改动的那几个字存
  if (new Set(names).size !== names.length) return null;
  for (const m of text.matchAll(new RegExp(source, 'g'))) if (m.index <= at && m.index + m[0].length >= at + size) return { start: m.index, parts: list.map((token, i) => ({ token, text: m[i + 1] ?? '' })) };
  return null;
}

const literalSize = (s: string) => s.replace(HOLE, '').length;

/**
 * 在这一块的原文上直接改了字 → 存成改哪一句。能对上程序里写死的某一句（candidates）就按那一句存，里面会变的地方（时间、名字）照样会变；
 * 对不上的按改动的那几个字存。返回新的 edits
 */
export function editProgramText(raw: string, before: string, after: string, edits: readonly TextEdit[], candidates: readonly { s: string; t?: 1 | boolean }[], macro: (t: string) => string = (t) => t): TextEdit[] {
  const changes = diffTextEdits(before, after);
  const plain = mergeTextEdits(edits, changes);
  const out = edits.map((e) => ({ ...e }));
  for (const c of changes) {
    // 真正动了的那几个字在 c.from 里的位置
    let head = 0;
    while (head < c.from.length && head < c.to.length && c.from[head] === c.to[head]) head += 1;
    let tail = 0;
    while (tail < c.from.length - head && tail < c.to.length - head && c.from[c.from.length - 1 - tail] === c.to[c.to.length - 1 - tail]) tail += 1;
    const at = before.indexOf(c.from) + head;
    const size = c.from.length - head - tail;
    const put = c.to.slice(head, c.to.length - tail);
    const options = [...out.map((e) => ({ s: e.to, t: !!e.t, edit: e })), ...candidates.map((x) => ({ s: x.s, t: !!x.t, edit: undefined as TextEdit | undefined }))]
      .filter((x) => literalSize(x.s) >= 4)
      .sort((x, y) => literalSize(y.s) - literalSize(x.s) || (x.edit ? -1 : 1));
    let done = false;
    for (const o of options) {
      const hit = instanceAt(before, macro(o.s), o.t, at, size);
      if (!hit) continue;
      // 原句里写着宏时按位置对不上原来的写法：存换好的
      let pos = hit.start;
      let to = '';
      let placed = false;
      let inHole = false;
      for (const p of hit.parts) {
        const end = pos + p.text.length;
        const lo = Math.max(at, pos);
        const hi = Math.min(at + size, end);
        const touched = size ? lo < hi : !placed && at >= pos && at <= end;
        if (isHole(p.token)) {
          const hole = `〔${p.token.hole}〕`;
          if (!touched) to += hole;
          else if (!size && (at === end || at === pos)) {
            to += at === end ? `${hole}${put}` : `${put}${hole}`;
            placed = true;
          } else inHole = true;
        } else if (!touched) to += p.text;
        else {
          to += p.text.slice(0, lo - pos) + (placed ? '' : put) + p.text.slice((size ? hi : at) - pos);
          placed = true;
        }
        pos = end;
      }
      // 改的是这一句里会变的那部分（例如"这一次要做的事"后面那件事）：不归这一句管，不然每一次都变成这次的字
      if (inHole) continue;
      if (o.edit) o.edit.to = to;
      else out.push({ from: o.s, to, ...(o.t ? { t: true as const } : {}) });
      done = true;
      break;
    }
    if (!done) out.push({ ...c });
  }
  const smart = out.filter((e) => e.from !== e.to);
  // 按句子存的结果要和你改出来的一样；不一样就老实按那几个字存
  if (applyTextEdits(raw, smart, macro) === after) return smart;
  if (applyTextEdits(raw, plain, macro) === after) return plain;
  return smart;
}

/** 把新改的接到原来改过的后面：刚好改的是上一次换出来的那句时合成一条，改回原样的去掉 */
export function mergeTextEdits(old: readonly TextEdit[], added: readonly TextEdit[]): TextEdit[] {
  const out = old.map((e) => ({ ...e }));
  for (const e of added) {
    const same = out.find((x) => !x.t && x.to === e.from && x.to);
    if (same) same.to = e.to;
    else out.push({ ...e });
  }
  return out.filter((e) => e.from !== e.to);
}

/**
 * 块外面、程序自己会说的几句（重试、开场占位）：预设页"程序自己会说的话"里能改。
 * 存在设置里，接口配置上传时一起带给云端
 */
export const PROGRAM_LINES = {
  jsonRetry: { label: '输出读不出来时，让它重写（JSON）', text: '上面的输出不是合法的 JSON，或者缺少要求的字段。请只输出一个符合要求的 JSON 对象，不要任何其他文字。' },
  deviceRetry: { label: '控制指令写错格式时，让它重写', text: '指令要写在 <device>…</device> 里：把〔角色〕这一句照抄一遍，在要变的地方插 <device>"键": 值</device>，不要别的写法、不要解释。' },
  test: { label: '「测试连接」发的那句', text: '测试连接：请只回复一个字"在"。' },
  start: { label: '接口要求第一条是你说的、又没有时补的那句', text: "Let's get started." },
} as const;
export type ProgramLineId = keyof typeof PROGRAM_LINES;

let lines: Partial<Record<ProgramLineId, string>> = {};
export function setProgramLines(next: Partial<Record<ProgramLineId, string>> | undefined) {
  lines = { ...(next ?? {}) };
}
/** 改过的用你改的；清空了用原来的（这几句不能是空的，接口会报错） */
export function programLine(id: ProgramLineId): string {
  return lines[id]?.trim() ? lines[id]! : PROGRAM_LINES[id].text;
}

/** 程序块每次拼好的原文交给谁记（App 里记下来，预设编辑页看"上次发的"）；云端不记 */
export type ProgramTextSink = (identifier: string, raw: string, source?: string) => void;
let sink: ProgramTextSink | null = null;
export function onProgramText(fn: ProgramTextSink | null) {
  sink = fn;
}
export function noteProgramText(identifier: string, raw: string, source?: string) {
  if (raw.trim()) sink?.(identifier, raw, source);
}
