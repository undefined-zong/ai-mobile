import { assembleTaskPrompt, triggerMatches, type AcademicsTask, type TASK_MARKERS } from '@app/shared';
import type { ChatMessage } from '../llm/types.ts';
import type { TaskPreset } from './taskPreset.ts';

/**
 * 学业智能体（设计文档 §9.19，「学业」的 API 和"学业"预设）：从程序里收集（academics-scan）、照你给的填（academics-fill）、补全一项（academics-item）。
 * 提示词（任务、规则、输出格式）全在预设里，按触发条件只发这次的任务；这里只把这一次的输入填进程序填充块。
 * 输出用 @app/shared 的 parseAcademicsProposal / parseAcademicsItem 读。
 */

/** 学业预设的程序填充块（TASK_MARKERS.academics） */
export type AcademicsFill = keyof (typeof TASK_MARKERS)['academics'];

/**
 * 这次任务预设会发哪几块程序填充块：开着、触发条件对得上这次任务的。
 * 程序只收集这几块（例如关掉了"Google 日历"那块就不去读日历）
 */
export function academicsWanted(preset: TaskPreset, task: AcademicsTask): Set<string> {
  const types = new Set(['normal', task]);
  return new Set(preset.blocks.filter((b) => b.marker && b.enabled && (!b.triggers?.length || triggerMatches(b.triggers, types))).map((b) => b.identifier));
}

export interface AcademicsPromptInput {
  task: AcademicsTask;
  /** 你的名字（预设里的 {{user}}） */
  userName: string;
  fills: Partial<Record<AcademicsFill, string>>;
}

export function buildAcademicsMessages(input: AcademicsPromptInput, preset: TaskPreset): ChatMessage[] {
  const wanted = academicsWanted(preset, input.task);
  const fills: Record<string, string> = {};
  // 只填进预设里开着的程序填充块：预设里没有的不发（不接在最后）
  for (const [k, v] of Object.entries(input.fills)) if (v && wanted.has(k)) fills[k] = v;
  return assembleTaskPrompt({ preset, fills, macros: { char: '', user: input.userName }, type: input.task }).messages;
}
