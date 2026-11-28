import { characterMoneyText, characterPronoun } from '@app/shared';
import { assembleTaskPrompt, backgroundLibraryPrompt, getScene, missingScenes, OUTFIT_KINDS, solarTermNote, substituteMacros, WORLD_ACTIVITY_SCENES, type RhythmContext, type RhythmDay, type RhythmSlot, type RhythmTask, type World } from '@app/shared';
import type { ChatMessage } from '../llm/types.ts';
import type { TaskPreset } from './taskPreset.ts';

/**
 * 节律智能体（设计文档 §4.1、§9 开头）：
 * - 建世界：从角色卡和世界书里找出她住哪、在哪读书或工作、常去哪、身边有谁，写出作息模板、三餐习惯、衣柜；
 * - 排今天：按她的世界、模板、今天的日期天气、最近几天，排今天的作息、三餐、穿着、手头的事；
 * - 优化小世界：地点、布局、作息不动，只给已有的地点补上还没写的能一起做的事。
 * 提示词（任务、规则、输出格式）全在节律预设里，按触发条件只发这次的任务；这里只把这一次的输入填进程序填充块。
 * 输出用 @app/shared 的 parseBuiltWorld / parsePlanDay 读，再用 checkSchedule 检查。
 */

/** 节律预设的程序填充块（TASK_MARKERS.rhythm） */
export type RhythmFill =
  | 'rhythmCharacter'
  | 'rhythmEconomy'
  | 'rhythmSource'
  | 'rhythmWorld'
  | 'rhythmTemplate'
  | 'rhythmWardrobe'
  | 'rhythmToday'
  | 'rhythmRecent'
  | 'rhythmPromises'
  | 'rhythmAsk';

export interface RhythmPromptInput {
  task: Extract<RhythmTask, 'build-world' | 'plan-day' | 'draw-town' | 'refine-world'>;
  /** 排今天、穿着每天变化时：从衣柜里挑（outfit-pick）还是每天新编（outfit-new） */
  outfitMode?: 'pick' | 'new' | null;
  characterName: string;
  pronoun?: string;
  userName?: string;
  fills: Partial<Record<RhythmFill, string>>;
}

/** 这一次的类型：任务名，排今天时再加上穿着的做法 */
export function rhythmTypes(input: Pick<RhythmPromptInput, 'task' | 'outfitMode'>): string[] {
  return [input.task, ...(input.task === 'plan-day' && input.outfitMode ? [`outfit-${input.outfitMode}`] : [])];
}

export function buildRhythmMessages(input: RhythmPromptInput, preset: TaskPreset): ChatMessage[] {
  const fills: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.fills)) if (v) fills[k] = v;
  // 角色的经济只填进预设里的那个程序填充块：预设里没有、或者关着，就不发（不接在最后）
  if (!preset.blocks.some((b) => b.marker && b.enabled && b.identifier === 'rhythmEconomy')) delete fills.rhythmEconomy;
  if (input.task === 'build-world') fills.rhythmAsk = [fills.rhythmAsk, backgroundLibraryPrompt()].filter(Boolean).join('\n\n');
  return assembleTaskPrompt({ preset, fills, macros: { pronoun: input.pronoun, char: input.characterName, user: input.userName ?? '' }, type: rhythmTypes(input) }).messages;
}

/**
 * "优化小世界"这一次的输入：她的世界（每个地点已有的事带上 scene，免得重复写）、能放在地点上的事、哪儿都还没写的事。
 * 能一起做的事从 @app/shared 的场景表读，以后再加场景这里自动跟上。
 */
export function refineWorldFills(world: World, character: { pronoun?: string }): Pick<Record<RhythmFill, string>, 'rhythmWorld' | 'rhythmAsk'> {
  const missing = missingScenes(world);
  return {
    rhythmWorld: [
      `${world.name}：${world.blurb}`,
      '地点（id：名字 · 片区 · 室内或室外 · 已有的事（scene） · 一句话）：',
      ...world.locations.map((l) => `- ${l.id}：${l.name} · ${l.area === 'real' ? '' : world.areaLabels[l.area]}${l.id === world.homeId ? '（住的地方）' : ''} · ${l.indoor ? '室内' : '室外'} · ${l.activities.map((a) => `${a.label}（${a.sceneId}）`).join('、') || '—'}${l.blurb ? ` · ${l.blurb}` : ''}`),
    ].join('\n'),
    rhythmAsk: [
      '能放在地点上的事（scene：名字 · 是什么）：',
      ...WORLD_ACTIVITY_SCENES.map((s) => getScene(s.id, character)).map((s) => `- ${s.id}：${s.name} · ${s.tagline}`),
      missing.length ? `还没有地方的事：${missing.map((id) => getScene(id, character).name).join('、')}` : '每件事都至少有一个地方了；别的地点也合适的照样补上。',
    ].join('\n'),
  };
}

/** Rebuilt at execution time: cloud dates and recent days never depend on an open PWA. */
export function planDayInput(context: RhythmContext, date: string, recent: RhythmDay[]): RhythmPromptInput {
  const { character: c, userName, settings, template: t, world: w, people } = context;
  const vary = settings.mode === 'daily' ? settings.vary : { schedule: false, meals: false, outfits: false };
  const sub = (text: string) => substituteMacros(text, { char: c.name, user: userName, pronoun: c.pronoun }).trim();
  const schedule = (slots: RhythmSlot[]) => slots.map((s) => `- ${s.from}–${s.to} ${w.locations.find((l) => l.id === s.locationId)?.name ?? s.locationId}（${s.locationId}）${s.status}${s.fixed ? '（固定，不能挪）' : ''}`).join('\n');
  const d = new Date(`${date}T12:00:00`);
  const term = solarTermNote(d);
  const weekday = d.getDay();
  const asks = [vary.schedule ? '作息' : '', vary.meals ? '三餐' : '', vary.outfits ? '穿着' : '', '手头的事', '一两件小事'].filter(Boolean);
  return {
    task: 'plan-day', outfitMode: vary.outfits ? settings.outfitMode : null, characterName: c.name, pronoun: c.pronoun, userName,
    fills: {
      rhythmCharacter: [`名字：${c.name}（界面里称呼"${characterPronoun(c)}"）`, c.card.description ? `描述：${sub(c.card.description)}` : '',
        c.card.personality ? `性格：${sub(c.card.personality)}` : '', c.card.scenario ? `场景：${sub(c.card.scenario)}` : ''].filter(Boolean).join('\n'),
      // 角色的经济（§9.18）：单独一个程序填充块，怎么照着排写在节律预设的"经济：排今天照Ta的经济来"里
      rhythmEconomy: [characterMoneyText(c), c.money?.enabled ? context.economyStatus ?? '' : ''].filter(Boolean).join('\n'),
      rhythmWorld: [`${w.name}：${w.blurb}`, '地点（id：名字 · 室内或室外 · 能一起做的事 · 一句话）：',
        ...w.locations.map((l) => `- ${l.id}：${l.name} · ${l.indoor ? '室内' : '室外'} · ${l.activities.map((a) => a.label).join('、') || '—'}${l.blurb ? ` · ${l.blurb}` : ''}`),
        people.length ? `身边的人：\n${people.map((p) => `- ${p.name}（${p.relation}）${p.note ? `：${p.note}` : ''}`).join('\n')}` : ''].filter(Boolean).join('\n'),
      rhythmTemplate: [`作息模板：\n${schedule(t.schedule)}`, `三餐习惯：早饭${t.meals.breakfast || '—'}；午饭${t.meals.lunch || '—'}；晚饭${t.meals.dinner || '—'}`, t.task ? `最近手头的事：${t.task}` : ''].filter(Boolean).join('\n'),
      rhythmWardrobe: vary.outfits || settings.mode === 'fixed' ? (t.wardrobe.length ? `衣柜：\n${t.wardrobe.map((o) => `- [${OUTFIT_KINDS[o.kind]}] ${o.name}：${o.tags}`).join('\n')}` : '衣柜：还是空的') : '',
      rhythmToday: `今天：${date} ${['周日', '周一', '周二', '周三', '周四', '周五', '周六'][weekday]}（${weekday === 0 || weekday === 6 ? '周末' : '工作日'}）${term ? ` · ${term}` : ''}`,
      rhythmRecent: recent.length ? `最近几天：\n${recent.map((day) => `- ${day.date}：${day.schedule.filter((s) => !/睡/.test(s.status)).map((s) => `${s.from} ${s.status}`).join('，')}；穿 ${Object.values(day.outfits).map((o) => o?.name).filter(Boolean).join('、')}；晚饭${day.meals.dinner}`).join('\n')}` : '',
      rhythmPromises: context.promises,
      rhythmAsk: `这次要排的：${asks.join('、')}${vary.schedule ? '' : '（作息按模板，不用写）'}`,
    },
  };
}
