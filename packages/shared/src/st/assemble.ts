import type { PromptCardFields } from '../types/character.ts';
import { characterPronoun } from '../pronouns.ts';
import type { LoreTimedState, Lorebook } from '../types/lorebook.ts';
import type { Preset, PromptBlock } from '../types/preset.ts';
import { applyTextEdits, noteProgramText, renderProgramText } from '../programText.ts';
import { substituteMacros, type MacroContext } from './macros.ts';
import { estimateTokens } from './tokens.ts';
import { scanWorldInfo, type WorldInfoResult } from './worldinfo.ts';

/**
 * 拼 Chat Completion 提示词，按 SillyTavern 的 populateChatCompletion（public/scripts/openai.js）：
 * - 预设里的块按顺序；关掉的不发；marker 由程序填充（角色卡、世界书、人设、示例对话、聊天记录）
 * - 角色卡的 system_prompt / post_history_instructions 覆盖主提示 / 后置指令（可用 {{original}}）
 * - 聊天记录开头插 new_chat_prompt；每段示例对话前插 new_example_chat_prompt
 * - 按深度插入的内容（预设里的 in-chat 块、世界书 @深度、角色卡 depth_prompt、作者注位置的世界书）
 *   同深度同角色合成一条，插到聊天记录倒数第 N 条前
 * - token 预算 = 上下文 − 回复最长；先放必带的块和已触发的世界书，再从最新往旧放聊天记录，最后放角色卡示例对话
 * - 空内容的消息不发
 * App 自己的块（记忆、摘要、环境、场景规则）由调用方填好内容传进来。
 */

export type ChatRole = 'system' | 'user' | 'assistant';

/** 一条聊天记录（调用方已把消息转成文字；旁白 / 场景分隔用 system） */
export interface ChatTurn {
  role: ChatRole;
  name: string;
  content: string;
}

export interface AppBlockFill {
  content: string;
  source: string;
}

export type GenerationType = 'normal' | 'continue' | 'impersonate' | 'swipe' | 'regenerate' | 'quiet';

export interface AssembleInput {
  preset: Preset;
  character: { name: string; card: PromptCardFields; pronoun?: string };
  user: { name: string; description: string };
  lorebooks: Lorebook[];
  /** 聊天记录，从旧到新，最后一条通常是你刚发的 */
  history: ChatTurn[];
  /** 世界书扫描用的历史，不受发送条数 / 已总结消息裁剪影响。 */
  loreHistory?: ChatTurn[];
  /** 裁剪发送记录之前的消息总数，供世界书延迟 / 粘性 / 冷却计时。 */
  chatLength?: number;
  /** App 自己的程序填充块：memory / summary / environment / sceneRules */
  app?: Partial<Record<string, AppBlockFill>>;
  type?: GenerationType;
  /**
   * 一起做事时这一次要做的事（场景任务名，例如 study-break）：触发条件里写了这个名字的块，只在做这件事时发送。
   * 没写触发条件的块照常发送
   */
  task?: string;
  /**
   * 你人设里开着的系统（housework 家务、health 健康，见 LIFE_FLAGS）：触发条件里写了它们的块只在开着时发送
   * （"家务：你怎么反应"那一块，没开家务系统时不发）
   */
  flags?: string[];
  now?: Date;
  timeZone?: string;
  idleMs?: number | null;
  vars?: Record<string, string>;
  loreState?: LoreTimedState;
  /** 只是预览（查看提示词）：世界书粘性 / 冷却不推进 */
  dryRun?: boolean;
  random?: () => number;
  countTokens?: (text: string) => number;
  model?: string;
}

export interface PromptMessage {
  role: ChatRole;
  content: string;
  name?: string;
  /** 来自哪一块：块的 identifier，或 chatHistory / newChat / example / inject */
  source: string;
  /** 给人看的来源 */
  label: string;
}

export interface BlockReport {
  identifier: string;
  name: string;
  role: ChatRole;
  enabled: boolean;
  origin: 'preset' | 'app';
  marker: boolean;
  placement: string;
  source: string;
  content: string;
  tokens: number;
  /** 这一轮有没有发出去 */
  sent: boolean;
  /** 没发出去的原因 */
  note?: string;
  /** 程序填充块：程序拼好的原文（还没换你改的字） */
  raw?: string;
}

export interface AssembleResult {
  messages: PromptMessage[];
  blocks: BlockReport[];
  lore: WorldInfoResult;
  tokens: number;
  /** 提示词可用的 token = 上下文 − 回复最长 */
  budget: number;
  /** 必带的块已经超出预算（ST 会报"Mandatory prompts exceed the context size"） */
  overBudget: boolean;
  historyIncluded: number;
  historyTotal: number;
  vars: Record<string, string>;
  loreState: LoreTimedState;
}

const TYPE_LABEL: Record<string, string> = {
  normal: '正常发送',
  continue: '继续',
  impersonate: '代你说话',
  swipe: '换一条',
  regenerate: '重新生成',
  quiet: '后台',
  housework: '开了家务系统',
  health: '开了健康系统',
  planner: '开了日程系统',
};

function stringFormat(format: string, value: string): string {
  if (!value) return '';
  if (!format.trim()) return value;
  // 用函数替换：内容里的 $$、$&（LaTeX 公式）不会被当成替换记号
  return format.replace(/\{0\}/g, () => value);
}

/**
 * 示例对话：按 <START> 分段，每段里"名字:"开头的行切成一条（同 ST 的 parseExampleIntoIndividual）。
 * 比 ST 多认一个全角冒号"名字："——中文卡常这么写，ST 会把这种行整段丢掉。
 * 没有说话人前缀的段落保留为系统文本，避免示例位置的世界书正文被丢弃。
 */
export function parseExamples(raw: string, userName: string, charName: string): { role: ChatRole; content: string; name?: string }[][] {
  if (!raw.trim()) return [];
  const text = /^\s*<START>/i.test(raw) ? raw : `<START>\n${raw}`;
  const blocks = text.split(/<START>/i).slice(1).map((b) => b.replace(/\r\n?/g, '\n').trim()).filter(Boolean);
  return blocks.map((block) => {
    const out: { role: ChatRole; content: string; name: string }[] = [];
    let lines: string[] = [];
    let mode: 'user' | 'char' | null = null;
    const said = (line: string, who: string) => line.startsWith(`${who}:`) || line.startsWith(`${who}：`);
    const flush = () => {
      if (!mode) return;
      const who = mode === 'user' ? userName : charName;
      const text = lines.join('\n');
      const at = [text.indexOf(`${who}:`), text.indexOf(`${who}：`)].filter((i) => i >= 0).sort((a, b) => a - b)[0];
      const content = at === undefined ? text : text.slice(0, at) + text.slice(at + who.length + 1);
      out.push({ role: 'system', content: content.trim(), name: mode === 'user' ? 'example_user' : 'example_assistant' });
      lines = [];
    };
    for (const line of block.split('\n')) {
      if (said(line, userName)) {
        if (mode === 'char') flush();
        mode = 'user';
      } else if (said(line, charName)) {
        if (mode === 'user') flush();
        mode = 'char';
      }
      lines.push(line);
    }
    flush();
    return out.length ? out : [{ role: 'system' as const, content: block }];
  });
}

interface Injection {
  depth: number;
  order: number;
  role: ChatRole;
  content: string;
  label: string;
  /** 世界书 / 角色卡 depth_prompt / 作者注：ST 里属于"扩展提示"，和 order 100 的块合在一起 */
  ext: boolean;
}

export function assemblePrompt(input: AssembleInput): AssembleResult {
  const { preset, character } = input;
  const card = character.card;
  const f = preset.formats;
  const s = preset.sampler;
  const type = input.type ?? 'normal';
  const count = input.countTokens ?? estimateTokens;
  const vars: Record<string, string> = { ...(input.vars ?? {}) };
  const history = input.history.map((t) => ({ ...t, content: t.content.replace(/\r\n?/g, '\n') }));
  const lastOf = (role: ChatRole) => [...history].reverse().find((t) => t.role === role)?.content ?? '';

  const ctx: MacroContext = {
    char: character.name,
    pronoun: characterPronoun(character),
    user: input.user.name,
    now: input.now,
    timeZone: input.timeZone,
    idleMs: input.idleMs,
    vars,
    random: input.random,
    model: input.model,
    charPrompt: card.systemPrompt,
    charJailbreak: card.postHistoryInstructions,
    charVersion: card.characterVersion,
    lastMessage: history.at(-1)?.content ?? '',
    lastUserMessage: lastOf('user'),
    lastCharMessage: lastOf('assistant'),
  };
  const m = (text: string, extra?: Partial<MacroContext>) => substituteMacros(text, extra ? { ...ctx, ...extra } : ctx);

  // 角色卡字段先替换宏，再统一 CRLF / CR 换行
  const field = (t: string) => m(t).replace(/\r\n?/g, '\n');
  ctx.description = field(card.description);
  ctx.personality = field(card.personality);
  ctx.scenario = field(card.scenario);
  ctx.persona = field(input.user.description);
  ctx.mesExamples = field(card.mesExample);

  // 世界书总开关独立于各位置的 marker，也不控制角色卡示例、depth_prompt 或预设正文。
  // 关闭时不扫描条目、不执行其中的宏，也不推进世界书计时状态。
  const worldInfoEnabled = preset.worldInfoEnabled !== false;
  const lore = scanWorldInfo({
    books: worldInfoEnabled ? input.lorebooks : [],
    messages: (input.loreHistory ?? history).map((t) => `${t.name}: ${t.content}`),
    chatLength: input.chatLength ?? history.length,
    state: input.loreState,
    dryRun: input.dryRun || !worldInfoEnabled,
    trigger: type,
    random: input.random,
    macro: (t) => m(t),
    countTokens: count,
  });

  // 各条世界书和角色卡分别解析，卡片没写 <START> 时也不会接到上一条世界书里。
  const examples = [
    ...lore.emTop.map((content) => ({ content, lore: true, label: '世界书（示例前）' })),
    { content: ctx.mesExamples ?? '', lore: false, label: '角色卡示例对话' },
    ...lore.emBottom.map((content) => ({ content, lore: true, label: '世界书（示例后）' })),
  ].flatMap(({ content, lore, label }) => parseExamples(content, input.user.name, character.name).map((messages) => ({ messages, lore, label })));

  const reports: BlockReport[] = [];
  const injections: Injection[] = [];
  type Slot = { kind: 'messages'; msgs: PromptMessage[] } | { kind: 'history'; report: BlockReport } | { kind: 'examples'; report: BlockReport };
  const slots: Slot[] = [];
  let hasHistory = false;

  const placement = (b: PromptBlock) =>
    b.injection.position === 'absolute' ? (b.injection.depth === 0 ? '插在聊天记录最后' : `插在聊天记录倒数第 ${b.injection.depth} 条前`) : '按顺序';

  const programFill = (b: PromptBlock): { content: string; source: string } => {
    switch (b.identifier) {
      case 'worldInfoBefore':
        return { content: stringFormat(f.wiFormat, lore.before), source: `世界书（角色前）命中 ${lore.activated.filter((a) => a.entry.position === 'before_char' && a.content).length} 条` };
      case 'worldInfoAfter':
        return { content: stringFormat(f.wiFormat, lore.after), source: `世界书（角色后）命中 ${lore.activated.filter((a) => a.entry.position === 'after_char' && a.content).length} 条` };
      case 'charDescription':
        return { content: ctx.description ?? '', source: '角色卡 description' };
      case 'charPersonality':
        return { content: ctx.personality ? m(f.personalityFormat) : '', source: '角色卡 personality' };
      case 'scenario':
        return { content: ctx.scenario ? m(f.scenarioFormat) : '', source: '角色卡 scenario' };
      case 'personaDescription':
        return { content: ctx.persona ?? '', source: `你的人设（${input.user.name}）` };
    }
    if (b.marker) {
      const app = input.app?.[b.identifier];
      return app ? { content: app.content, source: app.source } : { content: '', source: '程序填充' };
    }
    const original = m(b.content);
    if (b.identifier === 'main' && f.preferCharacterPrompt && card.systemPrompt.trim() && !b.forbidOverrides) {
      return { content: m(card.systemPrompt, { original }), source: '角色卡 system_prompt（覆盖了预设的主提示）' };
    }
    if (b.identifier === 'jailbreak' && f.preferCharacterJailbreak && card.postHistoryInstructions.trim() && !b.forbidOverrides) {
      return { content: m(card.postHistoryInstructions, { original }), source: '角色卡 post_history_instructions（覆盖了预设的后置指令）' };
    }
    return { content: original, source: '预设' };
  };
  // 程序填充的：换上你改过的字；原文留一份给预设编辑页
  const fill = (b: PromptBlock): { content: string; source: string; raw?: string } => {
    const r = programFill(b);
    if (!b.marker) return r;
    noteProgramText(b.identifier, r.content, r.source);
    return { source: r.source, raw: r.content, content: renderProgramText(b.program, r.content, (t) => m(t)) };
  };

  // 没有提供世界书位置的旧预设仍能使用角色绑定的世界书；显式关闭的块保持关闭。
  const blocks = [...preset.blocks];
  const before = (anchors: string[]) => {
    const at = blocks.findIndex((b) => anchors.includes(b.identifier));
    return at < 0 ? blocks.length : at;
  };
  const addLoreSlot = (identifier: string, name: string, needed: boolean, at: number) => {
    if (!needed || blocks.some((b) => b.identifier === identifier)) return;
    blocks.splice(at, 0, {
      identifier, name, marker: true, enabled: true, role: 'system', origin: 'app', content: '',
      injection: { position: 'relative', depth: 0 },
    });
  };
  const characterSlots = ['charDescription', 'charPersonality', 'scenario'];
  const firstCharacter = blocks.findIndex((b) => characterSlots.includes(b.identifier));
  addLoreSlot('worldInfoBefore', '世界书（角色前）', !!lore.before, firstCharacter < 0 ? before(['worldInfoAfter', 'dialogueExamples', 'chatHistory']) : firstCharacter);
  const lastCharacter = blocks.reduce((at, b, i) => characterSlots.includes(b.identifier) ? i : at, -1);
  addLoreSlot('worldInfoAfter', '世界书（角色后）', !!lore.after, lastCharacter < 0 ? before(['dialogueExamples', 'chatHistory']) : lastCharacter + 1);
  addLoreSlot('dialogueExamples', '示例对话', !!(lore.emTop.length || lore.emBottom.length), before(['chatHistory']));
  addLoreSlot('chatHistory', '聊天历史', !!history.length, blocks.length);

  const triggered = (b: PromptBlock) =>
    !b.triggers?.length || b.triggers.includes(type) || !!(input.task && b.triggers.includes(input.task)) || !!input.flags?.some((x) => b.triggers!.includes(x));
  // 主动消息（后台）："这一次要做的事"放在聊天记录最后，同 ST 的 quiet prompt。
  // 放在聊天记录前面时，最后一条是聊天记录后面的块（标签说明、后置指令）：Claude / Gemini 把中途的系统消息当 user，
  // 角色就把那几句（[expr:smile] 之类）当成你刚发来的消息去接——"？又在给我发什么奇奇怪怪的代码"
  const quietTask = type === 'quiet' && !!input.app?.proactive?.content.trim()
    && blocks.some((b) => b.identifier === 'chatHistory' && b.enabled && triggered(b));
  if (quietTask && !blocks.some((b) => b.identifier === 'proactive' && b.enabled && triggered(b))) {
    blocks.push({ identifier: 'proactive', name: '主动消息', marker: true, enabled: true, role: 'system', origin: 'app', content: '', injection: { position: 'absolute', depth: 0 } });
  }

  for (const b of blocks) {
    const report: BlockReport = {
      identifier: b.identifier,
      name: b.name,
      role: b.role,
      enabled: b.enabled,
      origin: b.origin === 'app' ? 'app' : 'preset',
      marker: b.marker,
      placement: placement(b),
      source: b.marker ? '程序填充' : '预设',
      content: '',
      tokens: 0,
      sent: false,
    };
    reports.push(report);
    if (!b.enabled) {
      report.note = '预设里关闭了';
      // 程序填充的块照样算一下内容，方便看"关掉的这块本来会放什么"（不算普通块，免得执行里面的 {{setvar}}）
      if (b.marker && b.identifier !== 'chatHistory' && b.identifier !== 'dialogueExamples') {
        const { content, source, raw } = fill(b);
        report.content = content;
        report.source = source;
        report.raw = raw;
        report.tokens = count(content);
        if (content.trim()) report.note = '预设里关闭了，这块内容没有发送';
      }
      continue;
    }
    if (!triggered(b)) {
      report.note = `只在 ${(b.triggers ?? []).map((t) => TYPE_LABEL[t] ?? t).join(' / ')} 时发送`;
      continue;
    }
    if (b.identifier === 'chatHistory') {
      hasHistory = true;
      report.source = '聊天记录';
      slots.push({ kind: 'history', report });
      continue;
    }
    if (b.identifier === 'dialogueExamples') {
      report.source = '角色卡 mes_example';
      slots.push({ kind: 'examples', report });
      continue;
    }
    const { content, source, raw } = fill(b);
    report.content = content;
    report.source = source;
    if (raw !== undefined) report.raw = raw;
    report.tokens = count(content);
    if (!content.trim()) {
      report.note = '这一轮内容为空，不发送';
      continue;
    }
    const atEnd = quietTask && b.identifier === 'proactive' && b.injection.position !== 'absolute';
    if (b.injection.position === 'absolute' || atEnd) {
      if (atEnd) report.placement = '主动消息时插在聊天记录最后';
      injections.push({ depth: atEnd ? 0 : b.injection.depth, order: b.injection.order ?? 100, role: b.role, content, label: b.name, ext: false });
      continue;
    }
    report.sent = true;
    slots.push({ kind: 'messages', msgs: [{ role: b.role, content, source: b.identifier, label: b.name }] });
  }

  // 扩展提示：世界书 @深度、角色卡 depth_prompt、作者注位置的世界书（没有作者注时按 ST 默认深度 4）
  for (const d of lore.depth) injections.push({ depth: d.depth, order: 100, role: d.role, content: d.content, label: `世界书 @深度 ${d.depth}`, ext: true });
  const dp = card.extensions.depth_prompt as { prompt?: unknown; depth?: unknown; role?: unknown } | undefined;
  if (dp && typeof dp.prompt === 'string' && dp.prompt.trim()) {
    const role: ChatRole = dp.role === 'user' || dp.role === 'assistant' ? dp.role : 'system';
    injections.push({ depth: Number(dp.depth ?? 4) || 0, order: 100, role, content: m(dp.prompt), label: '角色卡 depth_prompt', ext: true });
  }
  if (lore.anTop.length || lore.anBottom.length) {
    injections.push({ depth: 4, order: 100, role: 'system', content: [...lore.anTop, ...lore.anBottom].join('\n'), label: '世界书（作者注位置）', ext: true });
  }

  // 聊天记录（最新的在前），按 ST 的 populationInjectionPrompts 插入
  noteProgramText('chatHistory', history.map((x) => x.content).join('\n\n'), '聊天记录');
  const nb = f.namesBehavior;
  const historyEdits = preset.blocks.find((b) => b.marker && b.identifier === 'chatHistory')?.program?.edits;
  const nf: (PromptMessage & { injected?: boolean })[] = history
    .map((x) => (historyEdits?.length ? { ...x, content: applyTextEdits(x.content, historyEdits, (t) => m(t)) } : x))
    .map((t, i): PromptMessage => {
      const named = nb === 2 && t.role !== 'system' ? `${t.name}: ${t.content}` : t.content;
      return {
        role: t.role,
        content: named,
        ...(nb === 1 && t.role !== 'system' && t.name ? { name: t.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) } : {}),
        source: `chatHistory-${i + 1}`,
        label: `聊天记录 #${i + 1}`,
      };
    })
    .reverse();
  if (hasHistory) {
    const maxDepth = Math.max(-1, ...injections.map((x) => x.depth));
    let inserted = 0;
    for (let d = 0; d <= maxDepth; d++) {
      const here = injections.filter((x) => x.depth === d && x.content);
      if (!here.length) continue;
      const orders = [...new Set([100, ...here.map((x) => x.order)])].sort((a, b) => b - a);
      const roleMsgs: (PromptMessage & { injected: boolean })[] = [];
      for (const order of orders) {
        for (const role of ['system', 'user', 'assistant'] as const) {
          const own = here.filter((x) => !x.ext && x.order === order && x.role === role);
          const ext = order === 100 ? here.filter((x) => x.ext && x.role === role) : [];
          const parts = [...own, ...ext];
          const joint = parts.map((x) => x.content.trim()).filter(Boolean).join('\n');
          if (joint) roleMsgs.push({ role, content: joint, source: 'inject', label: `${parts.map((x) => x.label).join(' + ')}（倒数第 ${d} 条前）`, injected: true });
        }
      }
      if (roleMsgs.length) {
        nf.splice(d + inserted, 0, ...roleMsgs);
        inserted += roleMsgs.length;
      }
    }
  }
  for (const r of reports) {
    if (r.sent || r.note || r.identifier === 'chatHistory' || r.identifier === 'dialogueExamples') continue;
    if (!r.content.trim()) continue;
    // 按深度插入的块
    r.sent = hasHistory;
    if (!hasHistory) r.note = '预设里没有聊天记录，按深度插入的块没有地方放';
  }
  const chatMsgs = nf.reverse();

  // 旧预设没有这些程序块时，任务和生活数据仍在历史前发送，并参与预算与来源展示。
  // 家务块的显式关闭保持生效；任务输入沿用 quiet / sceneTask 的兜底行为。
  const fallbackSlots: Slot[] = [];
  const fallbackReports: BlockReport[] = [];
  for (const [identifier, name] of [['home', '家务和健康'], ['proactive', '主动消息'], ['sceneTask', '场景任务']] as const) {
    const app = input.app?.[identifier];
    const supplied = identifier === 'home'
      ? preset.blocks.some((b) => b.identifier === identifier)
      : reports.some((r) => r.identifier === identifier && r.sent);
    if (supplied || !app?.content.trim()) continue;
    fallbackSlots.push({ kind: 'messages', msgs: [{ role: 'system', content: app.content, source: identifier, label: name }] });
    fallbackReports.push({ identifier, name, role: 'system', enabled: true, origin: 'app', marker: true,
      placement: '聊天记录前', source: app.source, content: app.content, tokens: count(app.content), sent: true });
  }
  const historySlot = slots.findIndex((s) => s.kind === 'history');
  slots.splice(historySlot < 0 ? slots.length : historySlot, 0, ...fallbackSlots);
  const historyReport = reports.findIndex((r) => r.identifier === 'chatHistory');
  reports.splice(historyReport < 0 ? reports.length : historyReport, 0, ...fallbackReports);

  // 预算
  const budget = Math.max(1, s.contextTokens - s.maxTokens);
  const fixed = slots.flatMap((x) => (x.kind === 'messages' ? x.msgs : []));
  const newChat = m(f.newChatPrompt);
  const newExample = m(f.newExampleChatPrompt);
  const exampleEdits = preset.blocks.find((b) => b.marker && b.identifier === 'dialogueExamples')?.program?.edits;
  noteProgramText('dialogueExamples', examples.map((x) => x.messages.map((y) => y.content).join('\n')).join('\n\n'), '示例对话');
  const exampleGroups = examples.map((ex, i) => ({
    lore: ex.lore,
    msgs: [
      ...(newExample.trim() ? [{ role: 'system' as const, content: newExample, source: 'newExampleChat', label: '示例对话开头（new_example_chat_prompt）' }] : []),
      ...ex.messages.map((x, j) => ({ ...x, content: applyTextEdits(x.content, exampleEdits, (t) => m(t)), source: `example-${i + 1}-${j + 1}`, label: `${ex.label} ${i + 1}${x.name ? ` · ${x.name === 'example_user' ? input.user.name : character.name}` : ''}` })),
    ],
  }));
  const hasExamples = slots.some((x) => x.kind === 'examples');
  const injectionTokens = hasHistory ? chatMsgs.filter((m) => m.injected).reduce((n, m) => n + count(m.content), 0) : 0;
  const loreExampleTokens = hasExamples ? exampleGroups.filter((ex) => ex.lore).reduce((n, ex) => n + ex.msgs.reduce((n, x) => n + count(x.content), 0), 0) : 0;
  let used = fixed.reduce((n, x) => n + count(x.content), 0) + injectionTokens + loreExampleTokens + (hasHistory ? count(newChat) : 0) + 3;
  const overBudget = used > budget;

  const historyOut: PromptMessage[] = [];
  let historyIncluded = 0;
  if (hasHistory) {
    if (chatMsgs.at(-1)?.role === 'assistant' && f.sendIfEmpty.trim()) {
      const extra = { role: 'user' as const, content: m(f.sendIfEmpty), source: 'sendIfEmpty', label: `最后一条是${characterPronoun(character)}的，补一条你的（send_if_empty）` };
      if (used + count(extra.content) <= budget) {
        historyOut.push(extra);
        used += count(extra.content);
      }
    }
    let historyFull = false;
    for (let i = chatMsgs.length - 1; i >= 0; i--) {
      const msg = chatMsgs[i] as PromptMessage & { injected?: boolean };
      // 世界书和预设的深度注入已预留预算；裁掉旧聊天时仍按原顺序保留。
      if (msg.injected) {
        historyOut.unshift(msg);
        continue;
      }
      const t = count(msg.content);
      if (historyFull || used + t > budget) {
        historyFull = true;
        continue;
      }
      used += t;
      historyOut.unshift(msg);
      historyIncluded++;
    }
    if (newChat.trim()) historyOut.unshift({ role: 'system', content: newChat, source: 'newChat', label: '新聊天提示（new_chat_prompt）' });
  }

  const exampleOut: PromptMessage[] = [];
  if (hasExamples) {
    for (const ex of exampleGroups) {
      // 已触发的世界书已预留预算；角色卡示例仍使用聊天记录之后的剩余预算。
      if (!ex.lore) {
        const t = ex.msgs.reduce((n, x) => n + count(x.content), 0);
        if (used + t > budget) continue;
        used += t;
      }
      exampleOut.push(...ex.msgs);
    }
  }

  let messages: PromptMessage[] = [];
  for (const slot of slots) {
    if (slot.kind === 'messages') messages.push(...slot.msgs);
    else if (slot.kind === 'history') {
      messages.push(...historyOut);
      slot.report.content = historyOut.map((x) => `${x.role}: ${x.content}`).join('\n');
      slot.report.tokens = historyOut.reduce((n, x) => n + count(x.content), 0);
      slot.report.sent = historyOut.length > 0;
      slot.report.source = `聊天记录 ${historyIncluded} / ${history.length} 条${newChat.trim() ? ' + 开头的新聊天提示' : ''}`;
      if (!historyOut.length) slot.report.note = '还没有聊天记录';
    } else {
      messages.push(...exampleOut);
      slot.report.content = exampleOut.map((x) => `${x.name ?? x.role}: ${x.content}`).join('\n');
      slot.report.tokens = exampleOut.reduce((n, x) => n + count(x.content), 0);
      slot.report.sent = exampleOut.length > 0;
      slot.report.source = `角色卡 mes_example · ${examples.filter((ex) => !ex.lore).length} 段 + 世界书示例位置 · ${examples.filter((ex) => ex.lore).length} 段`;
      if (!exampleOut.length) slot.report.note = examples.length ? '预算不够，示例对话没放进去' : '角色卡没有示例对话';
    }
  }

  messages = messages.filter((x) => x.content);
  if (f.squashSystemMessages) {
    const keep = new Set(['newChat', 'newExampleChat']);
    const squashed: PromptMessage[] = [];
    for (const msg of messages) {
      const prev = squashed.at(-1);
      const can = (x: PromptMessage) => x.role === 'system' && !x.name && !keep.has(x.source);
      if (prev && can(prev) && can(msg)) {
        prev.content = `${prev.content}\n${msg.content}`;
        prev.label = `${prev.label} + ${msg.label}`;
      } else squashed.push({ ...msg });
    }
    messages = squashed;
  }

  return {
    messages,
    blocks: reports,
    lore,
    tokens: messages.reduce((n, x) => n + count(x.content), 0),
    budget,
    overBudget,
    historyIncluded,
    historyTotal: history.length,
    vars,
    loreState: lore.state,
  };
}

/** 发给 OpenAI 兼容接口的请求体（/v1/chat/completions） */
export function buildChatRequest(result: Pick<AssembleResult, 'messages'>, preset: Pick<Preset, 'sampler'> & Partial<Pick<Preset, 'extra'>>, model: string): Record<string, unknown> {
  const s = preset.sampler;
  const body: Record<string, unknown> = {
    model,
    messages: result.messages.map(({ role, content, name }) => (name ? { role, content, name } : { role, content })),
    temperature: s.temperature,
    top_p: s.topP,
    max_tokens: s.maxTokens,
    frequency_penalty: s.frequencyPenalty,
    presence_penalty: s.presencePenalty,
    stream: s.stream,
  };
  if (s.topK) body.top_k = s.topK;
  if (s.seed != null && s.seed >= 0) body.seed = s.seed;
  // SillyTavern 预设里和调用方式有关的设置（导入时原样存在 extra 里），同 ST 发给后端的字段名；由 AI 调用层按各家协议决定怎么发
  const x = preset.extra ?? {};
  if (typeof x.assistant_prefill === 'string' && x.assistant_prefill.trim()) body.assistant_prefill = x.assistant_prefill;
  if (typeof x.reasoning_effort === 'string' && x.reasoning_effort) body.reasoning_effort = x.reasoning_effort;
  if (typeof x.show_thoughts === 'boolean') body.include_reasoning = x.show_thoughts;
  if (typeof x.custom_prompt_post_processing === 'string' && x.custom_prompt_post_processing) body.custom_prompt_post_processing = x.custom_prompt_post_processing;
  return body;
}
