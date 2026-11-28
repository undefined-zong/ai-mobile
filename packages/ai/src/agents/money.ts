import { assembleTaskPrompt } from '@app/shared';
import type { ChatMessage } from '../llm/types.ts';
import type { TaskPreset } from './taskPreset.ts';

/**
 * 写Ta的钱（设计文档 §9.18，「钱」的 API 和"钱"预设）：按角色卡和世界书写Ta用什么钱、生活水平、每月进账、钱从哪来，
 * 和每个月的钱花在哪。提示词（任务、规则、输出格式）全在预设里，触发条件写 build-money 的那几块；这里只把这一次的输入填进程序填充块。
 * 输出用 @app/shared 的 parseMoneySpec 读。
 */

/** 钱预设的程序填充块（TASK_MARKERS.money） */
export type MoneyFill = 'moneyCharacter' | 'moneySource' | 'moneyWorld' | 'moneyAsk';

export interface MoneyPromptInput {
  characterName: string;
  pronoun?: string;
  userName: string;
  fills: Partial<Record<MoneyFill, string>>;
}

export function buildMoneyMessages(input: MoneyPromptInput, preset: TaskPreset): ChatMessage[] {
  const fills: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.fills)) if (v) fills[k] = v;
  return assembleTaskPrompt({ preset, fills, macros: { pronoun: input.pronoun, char: input.characterName, user: input.userName }, type: 'build-money' }).messages;
}
