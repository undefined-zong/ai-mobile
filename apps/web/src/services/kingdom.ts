import { illustrate, samplerRequest } from '@app/ai';
import { assembleTaskPrompt, imageAppearance, KINGDOM_OFFICES, kingdomDate, kingdomDynasty, kingdomNpcAge, type KingdomNpc, type KingdomPortrait, type KingdomRun } from '@app/shared';
import { enqueueImage } from './ai';
import { putAsset } from './assets';
import { MissingPresetError } from './prompt';
import type { IllustrateStage } from './types';
import { useAiStore } from '@/stores/ai';
import { useCharacterStore } from '@/stores/characters';
import { useRequestLogStore } from '@/stores/requestLog';
import { useLibraryStore } from '@/stores/library';

/** 独立任务提示词不依赖聊天会话，也不会把未加入对局的角色送入王国世界。 */
function kingdomRequest(run: KingdomRun, task: string, input: unknown) {
  const preset = useLibraryStore().taskPreset('game-kingdom');
  if (!preset) throw new MissingPresetError('一起游戏 · 王国模拟');
  return {
    ...samplerRequest(preset.sampler),
    messages: assembleTaskPrompt({ preset, type: task, macros: { char: '史官', user: run.ruler }, fills: {
      kingdomWorld: JSON.stringify({ 国号: run.name, 君主: run.ruler, 称谓: run.rulerTitle, 朝代: kingdomDynasty(run.dynastyId), 背景: run.setting, 时间: kingdomDate(run),
        国家: run.stats, 君主素养: run.rulerSkills, 外交: run.factions, 领土: run.provinces, 政策: run.policies }),
      kingdomTask: JSON.stringify(input),
    } }).messages,
  };
}

export interface KingdomNpcWriting { id: string; name: string; title: string; personality: string; biography: string; appearanceTags: string }
export async function writeKingdomNpcs(run: KingdomRun, npcs: KingdomNpc[], signal: AbortSignal): Promise<KingdomNpcWriting[]> {
  const request = kingdomRequest(run, 'kingdom-npcs', npcs.map(n => ({ ...n, portrait: undefined, age: kingdomNpcAge(run, n) })));
  const { value } = await useAiStore().system.json('game', request, raw => {
    const list = (raw as { npcs?: KingdomNpcWriting[] } | null)?.npcs;
    if (!Array.isArray(list)) return null;
    return list.filter(n => n && typeof n.id === 'string' && typeof n.name === 'string' && typeof n.biography === 'string' && typeof n.appearanceTags === 'string');
  }, { signal });
  return value;
}

export async function writeKingdomChronicle(run: KingdomRun, signal: AbortSignal): Promise<string> {
  const report = run.reports.at(-1);
  const request = kingdomRequest(run, run.result ? 'kingdom-ending' : 'kingdom-quarter', {
    本季: report, 评价: run.result,
    人物: run.npcs.map(n => ({ name: n.name, role: n.role, title: n.title, personality: n.personality, characterDescription: n.characterDescription, affection: n.affection })),
    子嗣: run.heirs, 近期纪事: run.reports.slice(-4, -1).map(r => ({ title: r.title, entries: r.entries, narrative: r.narrative })),
  });
  const { value } = await useAiStore().system.json('game', request, raw => {
    const narrative = (raw as { narrative?: unknown } | null)?.narrative;
    return typeof narrative === 'string' && narrative.trim() ? narrative.trim() : null;
  }, { signal });
  return value;
}

export async function talkKingdomNpc(run: KingdomRun, npc: KingdomNpc, user: string, signal: AbortSignal): Promise<string> {
  const request = kingdomRequest(run, 'kingdom-talk', {
    人物: { ...npc, portrait: undefined, age: kingdomNpcAge(run, npc) },
    对话: run.conversations.filter(c => c.npcId === npc.id).slice(-6).map(({ npcId, turn, user: said, reply }) => ({ npcId, turn, user: said, reply })), 用户: user,
  });
  const { value } = await useAiStore().system.json('game', request, raw => {
    const reply = (raw as { narrative?: unknown } | null)?.narrative;
    return typeof reply === 'string' && reply.trim() ? reply.trim() : null;
  }, { signal });
  return value;
}

/** 使用既有 NovelAI/生图路由、排队和素材库；锁定人物外观与朝代服装，不借用聊天角色的现代衣柜。
 * 加入对局的角色按角色卡当前的 tags 画（同人角色带角色 tag、作品 tag，以及负面 tags）；角色已删除时退回开局记下的外观。 */
export async function drawKingdomNpc(run: KingdomRun, npc: KingdomNpc, signal: AbortSignal, onStage: (stage: IllustrateStage) => void): Promise<KingdomPortrait> {
  const dynasty = kingdomDynasty(run.dynastyId);
  const office = KINGDOM_OFFICES.find(o => run.cabinet[o] === npc.id);
  const title = office ? dynasty.offices[office] : npc.title;
  const card = npc.characterId ? useCharacterStore().byId(npc.characterId) : undefined;
  const appearanceTags = card ? imageAppearance(card) : npc.appearanceTags;
  onStage('queued');
  return enqueueImage('user', async () => {
    const preset = useLibraryStore().taskPreset('game-kingdom-image');
    const image = await illustrate(useAiStore().system, {
      mode: 'portrait', moment: 'kingdom-portrait', size: 'portrait',
      character: { name: npc.name, appearanceTags, negativeTags: card?.negativeTags,
        outfit: { name: `${dynasty.name} · ${title}`, tags: dynasty.clothing } },
      lockOutfit: true,
      // 画面要求、王庭、世界、人物的句子都写在王国的生图预设里，这里只给数据
      vars: {
        kingdom_realm: run.name, kingdom_dynasty: dynasty.name, kingdom_world: run.setting,
        kingdom_age: String(kingdomNpcAge(run, npc)), kingdom_title: title, kingdom_personality: npc.personality, kingdom_bio: npc.biography,
      },
    }, { preset, signal, onStage, onTrace: (trace) => useRequestLogStore().addImage(`${npc.name} · 王国立绘`, trace) });
    const first = image.image.images[0];
    if (!first) throw new Error('生图接口没有返回图片，可以重新生成');
    return { assetKey: first.bytes ? await putAsset(first.bytes, first.mime) : null, url: first.url,
      prompt: image.image.prompt, negative: image.image.negative, seed: image.image.seed, model: image.image.model };
  }, signal);
}
