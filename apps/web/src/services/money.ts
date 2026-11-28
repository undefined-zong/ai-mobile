import { buildMoneyMessages, errorReport, errorText, samplerRequest } from '@app/ai';
import { characterMoneyText, characterPronoun, parseMoneySpec, substituteMacros, triggerMatches, worldOf, type Character, type CharacterMoney, type MoneySpend, type MoneyTask } from '@app/shared';
import { useAiStore } from '@/stores/ai';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useLibraryStore } from '@/stores/library';
import { usePersonaStore } from '@/stores/personas';
import { useRhythmStore } from '@/stores/rhythm';
import { characterLines, sourceLines } from './characterSource';

/**
 * 写Ta的钱（设计文档 §9.18）：「钱」的 API + "钱"预设（自带"钱 · 写Ta的钱"），同"建世界"、写外观 tags 的做法。
 * 程序填角色、作者备注和世界书，建过世界时也填Ta的世界和身边的人，Ta现在的钱当参考；读回来先给你看（MoneyWriter），"就用这个"才存。
 * 不用、也不改节律或别的预设。
 */

/**
 * "钱"预设里某件事的那几块（开着的、触发条件写了这件事的），宏换好接起来；没有时为空（那件事就不带这段要求）。
 * 聊天（money-chat）、健康计划（money-health）、排Ta今天（money-rhythm）用：接在程序填的钱后面，原有的预设不用改
 */
export function moneyRules(task: Exclude<MoneyTask, 'build-money'>, character: Pick<Character, 'name' | 'pronoun' | 'lorebookIds'> | undefined, userName: string): string {
  const preset = useLibraryStore().presetForUse('money', character as Character | undefined);
  if (!preset) return '';
  const types = new Set([task]);
  const ctx = { char: character?.name ?? '', user: userName, pronoun: character?.pronoun };
  return preset.blocks
    .filter((b) => b.enabled && !b.marker && b.triggers?.length && triggerMatches(b.triggers, types))
    .map((b) => substituteMacros(b.content, ctx).trim())
    .filter(Boolean)
    .join('\n');
}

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

export async function writeMoney(characterId: string): Promise<MoneyResult> {
  const c = useCharacterStore().byId(characterId);
  if (!c) return { ok: false, reason: '找不到这个角色' };
  const ai = useAiStore();
  const status = ai.status('money');
  if (!status.live) return { ok: false, reason: `「钱」还没接通：${status.reason}`, notConnected: true };
  const preset = useLibraryStore().presetForUse('money', c);
  if (!preset) return { ok: false, reason: '没有"钱"预设：去"我的 → 预设 → 钱"导入或恢复一个' };
  const user = usePersonaStore().forChat(useChatStore().chatOfCharacter(characterId)).name;
  const now = characterMoneyText(c);
  try {
    const messages = buildMoneyMessages(
      {
        characterName: c.name,
        pronoun: c.pronoun,
        userName: user,
        fills: {
          moneyCharacter: characterLines(c, user),
          moneySource: sourceLines(c, user),
          moneyWorld: worldText(characterId),
          moneyAsk: `这次要写的：${c.name}的钱和每个月的开销计划。${now ? `\n${c.name}现在的钱（可以参考，改得更像${characterPronoun(c)}）：\n${now}` : ''}`,
        },
      },
      preset,
    );
    const { value, result } = await ai.system.json('money', { messages, ...samplerRequest(preset.sampler) }, parseMoneySpec);
    return { ok: true, value: { ...value, spending: value.spending ?? [] }, model: result.model };
  } catch (e) {
    return { ok: false, reason: errorText(e), detail: errorReport(e) };
  }
}
