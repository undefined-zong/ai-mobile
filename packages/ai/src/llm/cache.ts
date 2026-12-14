import type { RequestFix } from './retry.ts';

/**
 * OpenRouter 上 Claude 模型的提示词缓存：在消息的文字段上加 cache_control 断点（OpenRouter 原样转给 Anthropic，最多 4 个）。
 * GPT、Gemini、DeepSeek、Grok 这些由服务商自动缓存，不用标记。
 *
 * 断点位置同 SillyTavern 的 cachingAtDepthForOpenRouterClaude，再加一个开头的系统提示：
 * - 开头连续的系统消息（预设、角色卡、世界书……）的最后一条：系统提示不变时这一段每次都能命中；
 * - 聊天记录从后往前按角色切换数段，末尾的助手消息（预填）不算：第 0 段（你刚发的）写缓存，
 *   第 2 段（上一轮你发的，就是上一次请求的第 0 段）读上一次写的缓存。
 * 断点前面的内容有一个字不一样就不命中；不够模型的最少 token 数（1024 起）的那段不缓存，也不报错。
 */

type Msg = Record<string, unknown>;

/** 给一条消息的最后一段文字加缓存断点；没有文字（空消息、只有图）时不加 */
function mark(m: Msg): boolean {
  const c = m.content;
  if (typeof c === 'string') {
    if (!c) return false;
    m.content = [{ type: 'text', text: c, cache_control: { type: 'ephemeral' } }];
    return true;
  }
  if (!Array.isArray(c)) return false;
  for (let i = c.length - 1; i >= 0; i--) {
    const part = c[i] as Msg;
    if (part?.type === 'text' && part.text) {
      part.cache_control = { type: 'ephemeral' };
      return true;
    }
  }
  return false;
}

/** 按上面的规则给 OpenAI 格式的消息加缓存断点（原地改），返回加了几个 */
export function markCacheBreakpoints(messages: Msg[]): number {
  let marked = 0;
  // 开头连续的系统消息
  let head = -1;
  while (head + 1 < messages.length && messages[head + 1]?.role === 'system') head += 1;
  if (head >= 0 && mark(messages[head] as Msg)) marked += 1;
  // 聊天记录：跳过末尾的助手消息（预填，缓存它没用），再按角色切换数段
  let end = messages.length - 1;
  while (end > head && messages[end]?.role === 'assistant') end -= 1;
  let depth = 0;
  let previous: unknown = null;
  for (let i = end; i > head; i--) {
    const role = messages[i]?.role;
    if (role === previous) continue;
    if ((depth === 0 || depth === 2) && mark(messages[i] as Msg)) marked += 1;
    if (depth === 2) break;
    depth += 1;
    previous = role;
  }
  return marked;
}

/** 服务端（或中转）不认 cache_control 时去掉所有断点、文字改回字符串再发 */
export function dropCacheMarks(messages: Msg[]): RequestFix {
  return (errText) => {
    if (!/cache_control|cache control|ephemeral/i.test(errText)) return false;
    let changed = false;
    for (const m of messages) {
      const c = m.content;
      if (!Array.isArray(c)) continue;
      for (const part of c as Msg[]) {
        if (part && 'cache_control' in part) {
          delete part.cache_control;
          changed = true;
        }
      }
      // 只剩一段文字的（本来就是字符串）改回字符串
      if (c.length === 1 && (c[0] as Msg)?.type === 'text' && typeof (c[0] as Msg).text === 'string') m.content = (c[0] as Msg).text;
    }
    return changed;
  };
}
