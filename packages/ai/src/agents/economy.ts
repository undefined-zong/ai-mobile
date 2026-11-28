import { assembleTaskPrompt } from '@app/shared';
import type { ChatMessage } from '../llm/types.ts';
import type { TaskPreset } from './taskPreset.ts';

/**
 * 写Ta的经济（设计文档 §9.18，「经济」的 API 和"经济"预设）：按角色卡和世界书写Ta用什么钱、生活水平、每月进账、钱从哪来，
 * 和每个月的钱花在哪。提示词（任务、规则、输出格式）全在预设里；这里只把这一次的输入填进程序填充块。
 * 输出用 @app/shared 的 parseMoneySpec 读。
 */

/** 经济预设的程序填充块（TASK_MARKERS.economy） */
export type EconomyFill = 'economyCharacter' | 'economySource' | 'economyWorld' | 'economyAsk';

export interface EconomyPromptInput {
  characterName: string;
  pronoun?: string;
  userName: string;
  fills: Partial<Record<EconomyFill, string>>;
}

export function buildEconomyMessages(input: EconomyPromptInput, preset: TaskPreset): ChatMessage[] {
  const fills: Record<string, string> = {};
  // 只填进预设里开着的程序填充块：预设里没有的不发（不接在最后）
  const markers = new Set(preset.blocks.filter((b) => b.marker && b.enabled).map((b) => b.identifier));
  for (const [k, v] of Object.entries(input.fills)) if (v && markers.has(k)) fills[k] = v;
  return assembleTaskPrompt({ preset, fills, macros: { pronoun: input.pronoun, char: input.characterName, user: input.userName } }).messages;
}
