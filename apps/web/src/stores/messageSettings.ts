import { defineStore } from 'pinia';
import { reactive } from 'vue';
import { autoSave, getOne } from '@/db/idb';

/**
 * 我的 → 消息设置，保存在本机（settings 表的 messages）。
 * - 发送条数：开启后聊天记录只发送最近 sendLast 条（0 表示不发送），之后仍按预设上下文长度截取；
 *   聊天、场景、通话、主动消息（本机和云端）均适用；
 * - 显示条数：开启后聊天只显示最近 showLast 条，顶部可展开更早的消息；
 * - 回复分条显示：她的回复按空行分成几个气泡，像连着发了几条消息（默认开）；
 * - HTML 渲染：开启后消息中的 HTML 按白名单渲染（脚本、事件属性移除）；
 *   代码块中的完整 HTML 页面（前端卡）在沙盒 iframe 中运行，仅渲染最近 frameLast 条，其余折叠为代码。
 * - 总结：每 summaryEvery 条整理一次（1–100）；自动隐藏已总结的消息（聊天页顶部可展开）；
 *   已总结的消息不发送给 AI（聊天、场景、通话、主动消息本机和云端都适用，和发送条数一样）。
 * - 切到后台接着回复：连着云端 Hub 时她的回复经 Hub 去要，App 切到后台、连接被系统掐断也接着写，回到前台接上（默认开，services/replyRelay.ts）；
 *   回复时开悬浮窗：发消息时打开画中画小窗，切到别的 App 也看得到她在写什么（默认关，services/replyPip.ts）。
 */
export interface MessageSettings {
  sendLimit: boolean;
  sendLast: number;
  showLimit: boolean;
  showLast: number;
  splitBubbles: boolean;
  html: boolean;
  frameLast: number;
  summaryEvery: number;
  hideSummarized: boolean;
  dropSummarized: boolean;
  memoryTokens: number;
  memoryItems: number;
  memorySimilarity: number;
  backgroundReply: boolean;
  replyPip: boolean;
}

/** 消息和记忆设置能取的范围 */
export const MESSAGE_RANGES = {
  sendLast: { min: 0, max: 100 },
  showLast: { min: 1, max: 100 },
  frameLast: { min: 0, max: 50 },
  summaryEvery: { min: 1, max: 100 },
  memoryTokens: { min: 0, max: 32000 },
  memoryItems: { min: 1, max: 50 },
  memorySimilarity: { min: 0, max: 100 },
} as const;

const DEFAULTS: MessageSettings = { sendLimit: false, sendLast: 20, showLimit: false, showLast: 50, splitBubbles: true, html: true, frameLast: 5, summaryEvery: 30, hideSummarized: false, dropSummarized: false,
  memoryTokens: 2000, memoryItems: 8, memorySimilarity: 60, backgroundReply: true, replyPip: false };

function clampTo(key: keyof typeof MESSAGE_RANGES, v: unknown, fallback: number): number {
  const { min, max } = MESSAGE_RANGES[key];
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export const useMessageSettingsStore = defineStore('messageSettings', () => {
  const settings = reactive<MessageSettings>({ ...DEFAULTS });
  // 别的设备改了消息设置（同步）：放进来
  const saver = autoSave('settings', () => [{ key: 'messages', value: { ...settings } }], () => settings,
    { apply: ([c]) => { if (c && !c.deleted) load(c.value as Partial<MessageSettings>); } });

  async function hydrate() {
    load(await getOne<Partial<MessageSettings>>('settings', 'messages'));
    saver.start();
  }

  function load(saved: Partial<MessageSettings> | null | undefined) {
    if (saved && typeof saved === 'object') {
      if (typeof saved.sendLimit === 'boolean') settings.sendLimit = saved.sendLimit;
      if (typeof saved.showLimit === 'boolean') settings.showLimit = saved.showLimit;
      if (typeof saved.splitBubbles === 'boolean') settings.splitBubbles = saved.splitBubbles;
      if (typeof saved.html === 'boolean') settings.html = saved.html;
      if (typeof saved.hideSummarized === 'boolean') settings.hideSummarized = saved.hideSummarized;
      if (typeof saved.dropSummarized === 'boolean') settings.dropSummarized = saved.dropSummarized;
      if (typeof saved.backgroundReply === 'boolean') settings.backgroundReply = saved.backgroundReply;
      if (typeof saved.replyPip === 'boolean') settings.replyPip = saved.replyPip;
      settings.summaryEvery = clampTo('summaryEvery', saved.summaryEvery, DEFAULTS.summaryEvery);
      settings.sendLast = clampTo('sendLast', saved.sendLast, DEFAULTS.sendLast);
      settings.showLast = clampTo('showLast', saved.showLast, DEFAULTS.showLast);
      settings.frameLast = clampTo('frameLast', saved.frameLast, DEFAULTS.frameLast);
      settings.memoryTokens = clampTo('memoryTokens', saved.memoryTokens, DEFAULTS.memoryTokens);
      settings.memoryItems = clampTo('memoryItems', saved.memoryItems, DEFAULTS.memoryItems);
      settings.memorySimilarity = clampTo('memorySimilarity', saved.memorySimilarity, DEFAULTS.memorySimilarity);
    }
  }

  /** 发送给 AI 的聊天记录条数上限；未开启时为空（不限） */
  function sendCount(): number | undefined {
    return settings.sendLimit ? clampTo('sendLast', settings.sendLast, DEFAULTS.sendLast) : undefined;
  }

  /** 每多少条整理一次 */
  function summaryEvery(): number {
    return clampTo('summaryEvery', settings.summaryEvery, DEFAULTS.summaryEvery);
  }

  /** 摘要和长期记忆共用一个预算，0 表示不注入；相似度设置用百分数显示。 */
  function memoryOptions() {
    return {
      tokenBudget: clampTo('memoryTokens', settings.memoryTokens, DEFAULTS.memoryTokens),
      maxItems: clampTo('memoryItems', settings.memoryItems, DEFAULTS.memoryItems),
      minSimilarity: clampTo('memorySimilarity', settings.memorySimilarity, DEFAULTS.memorySimilarity) / 100,
    };
  }

  return { settings, hydrate, sendCount, summaryEvery, memoryOptions };
});

/** 只留最后 n 条；n 不给时不限，为 0 时一条不留（slice(-0) 是整个数组，不能直接用） */
export function lastN<T>(list: readonly T[], n: number | undefined): T[] {
  if (n === undefined) return [...list];
  return n <= 0 ? [] : list.slice(-n);
}
