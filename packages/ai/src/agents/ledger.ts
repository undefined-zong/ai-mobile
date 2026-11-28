import { assembleTaskPrompt, rhythmDate, socialDayText, type LedgerContext, type SocialDay, type TASK_MARKERS } from '@app/shared';
import type { ChatMessage } from '../llm/types.ts';
import { socialCharacterFill } from './social.ts';
import type { TaskPreset } from './taskPreset.ts';

/**
 * 记账（设计文档 §9.18，「经济」的 API 和"经济 · 记账"预设）：开了自动记账的角色每晚 21:00 记当天的账——
 * 照Ta今天的节律、Ta的经济（预算、开销计划、最近的经济情况）、今天和你的聊天，可以超支、有剩、刚好。
 * 提示词全在预设里；这里只把这一次的输入填进预设里开着的程序填充块（预设里没有的不发）。
 * 输出用 @app/shared 的 parseLedgerDraft 读。手机和云端 Worker 用的是同一份。
 */

export type LedgerFill = Extract<keyof (typeof TASK_MARKERS)['economy'], `ledger${string}`>;

export interface LedgerPromptInput {
  characterName: string;
  pronoun?: string;
  userName: string;
  now?: Date;
  timeZone?: string;
  fills: Partial<Record<LedgerFill, string>>;
}

export function buildLedgerMessages(input: LedgerPromptInput, preset: TaskPreset): ChatMessage[] {
  const fills: Record<string, string> = {};
  const markers = new Set(preset.blocks.filter((b) => b.marker && b.enabled).map((b) => b.identifier));
  for (const [k, v] of Object.entries(input.fills) as [string, string | undefined][]) if (v && markers.has(k)) fills[k] = v;
  return assembleTaskPrompt({ preset, fills, macros: { pronoun: input.pronoun, char: input.characterName, user: input.userName, now: input.now, timeZone: input.timeZone } }).messages;
}

/**
 * 记一天账的输入：按上传的上下文（手机拼好的文字）和此刻的时间拼。
 * day 传云端自己排的那天（没有就用上下文里的）；date 是要记的那一天（补记昨天的时不是今天）
 */
export function ledgerInput(context: LedgerContext, now: number, date: string, day: SocialDay | null = context.day): LedgerPromptInput {
  const { character: c, userName } = context;
  const today = rhythmDate(new Date(now), context.timezone) === date;
  const ownDay = day && day.date === date ? day : context.day?.date === date ? context.day : null;
  const withUser = context.date === date ? context.withUser : '';
  return {
    characterName: c.name, pronoun: c.pronoun, userName, now: new Date(now), timeZone: context.timezone,
    fills: {
      ledgerCharacter: socialCharacterFill(c, userName),
      ledgerEconomy: context.economy,
      ledgerDay: ownDay ? socialDayText(ownDay, null) : `${c.name}这一天没有排节律：按角色卡里平时的生活来`,
      ledgerUser: withUser ? `${date} 这一天和${userName}：\n${withUser}` : `${date} 这一天和${userName}没怎么聊`,
      ledgerPiggy: context.piggy,
      ledgerRecent: context.recent ? `最近几天的账：\n${context.recent}` : '',
      ledgerAsk: `这一次：${c.name}在记 ${date} 这一天的账${today ? '（今晚记）' : '（那天晚上没记，现在补记那一天）'}，钱用 ${context.unit}。`,
    },
  };
}
