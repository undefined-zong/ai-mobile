import { buildEconomyMessages, errorReport, errorText, samplerRequest } from '@app/ai';
import { characterMoneyText, characterPronoun, parseMoneySpec, worldOf, type CharacterMoney, type MoneySpend } from '@app/shared';
import { useAiStore } from '@/stores/ai';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useLibraryStore } from '@/stores/library';
import { usePersonaStore } from '@/stores/personas';
import { useRhythmStore } from '@/stores/rhythm';
import { characterLines, sourceLines } from './characterSource';

/**
 * 写Ta的经济（设计文档 §9.18）：「经济」的 API + "经济"预设（自带"经济 · 写Ta的经济"），同"建世界"、写外观 tags 的做法。
 * 程序填角色、作者备注和世界书，建过世界时也填Ta的世界和身边的人，Ta现在的经济当参考；读回来先给你看（MoneyWriter），"就用这个"才存。
 */

export type MoneyDraft = Omit<CharacterMoney, 'enabled' | 'writtenBy' | 'spending'> & { spending: MoneySpend[] };
export type MoneyResult = { ok: true; value: MoneyDraft; model: string } | { ok: false; reason: string; detail?: string; notConnected?: boolean };

/** 建过世界时"Ta的世界"那一块：地点和身边的人 */
function worldText(characterId: string): string {
  const rhythm = useRhythmStore();
  if (!rhythm.hasWorld(characterId)) return '';
  const w = worldOf(characterId);
  const people = rhythm.configOf(characterId).people;
  return [
    `${w.name}：${w.blurb}`,
    `地点：${w.locations.map((l) => `${l.name}${l.blurb ? `（${l.blurb}）` : ''}`).join('、')}`,
    people.length ? `身边的人：${people.map((p) => `${p.name}（${p.relation}）${p.note ? `：${p.note}` : ''}`).join('；')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function writeEconomy(characterId: string): Promise<MoneyResult> {
  const c = useCharacterStore().byId(characterId);
  if (!c) return { ok: false, reason: '找不到这个角色' };
  const ai = useAiStore();
  const status = ai.status('economy');
  if (!status.live) return { ok: false, reason: `「经济」还没接通：${status.reason}`, notConnected: true };
  const preset = useLibraryStore().presetForUse('economy', c);
  if (!preset) return { ok: false, reason: '没有"经济"预设：去"我的 → 预设 → 经济"导入或恢复一个' };
  const user = usePersonaStore().forChat(useChatStore().chatOfCharacter(characterId)).name;
  const now = characterMoneyText(c);
  try {
    const messages = buildEconomyMessages(
      {
        characterName: c.name,
        pronoun: c.pronoun,
        userName: user,
        fills: {
          economyCharacter: characterLines(c, user),
          economySource: sourceLines(c, user),
          economyWorld: worldText(characterId),
          economyAsk: `这次要写的：${c.name}的经济和每个月的开销计划。${now ? `\n${c.name}现在的经济（可以参考，改得更像${characterPronoun(c)}）：\n${now}` : ''}`,
        },
      },
      preset,
    );
    const { value, result } = await ai.system.json('economy', { messages, ...samplerRequest(preset.sampler) }, parseMoneySpec);
    return { ok: true, value: { ...value, spending: value.spending ?? [] }, model: result.model };
  } catch (e) {
    return { ok: false, reason: errorText(e), detail: errorReport(e) };
  }
}
