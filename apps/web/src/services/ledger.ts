import { buildLedgerMessages, errorText, ledgerInput, samplerRequest } from '@app/ai';
import {
  AGENT_META, characterMoneyText, dueLedgerDates, getLocation, ledgerEnabled, ledgerId, ledgerLine, ledgerStatusText, ledgerTotal, monthLedger, packLedgerContext,
  parseLedgerDraft, piggyLines, rhythmDate, socialDayOf, type Character, type LedgerContext, type LedgerEntry, type Preset,
  markerScope,
} from '@app/shared';
import { useAiStore } from '@/stores/ai';
import { useCharacterStore } from '@/stores/characters';
import { useEnvironmentStore } from '@/stores/environment';
import { useHubStore } from '@/stores/hub';
import { useLedgerStore } from '@/stores/ledger';
import { useLibraryStore } from '@/stores/library';
import { usePiggyStore } from '@/stores/piggy';
import { useRhythmStore } from '@/stores/rhythm';
import { withUserText } from './myDay';
import { MissingPresetError } from './prompt';
import { userNameFor } from './social';

/**
 * 记账（设计文档 §9.18，「经济」的 API + "经济 · 记账"预设）：
 * - 开了自动记账的角色每晚 21:00 记当天的账：连了云端时云端记（App 关着也记），没连时 App 开着到点记；
 *   21:00 时 App 没开，第二天中午前打开 App 时补记昨天的；
 * - 角色 → 经济 里能让Ta现在记今天的（记过了就重记）；
 * - 记下的账算出"最近的经济情况"，接在"角色的经济"后面（聊天、节律排今天、下一次记账都看得到）；
 * - 账里写了往共同存钱罐存的，记进那个罐子（替Ta存的一笔）。
 */

export type LedgerResult = { ok: true; entry: LedgerEntry } | { ok: false; reason: string };

export function ledgerPreset(character?: Character): Preset | undefined {
  return useLibraryStore().taskPreset('economy-ledger', character);
}

export function ledgerStatus(character?: Character): { ok: true } | { ok: false; reason: string } {
  const s = useAiStore().status('economy');
  if (!s.live) return { ok: false, reason: `「${AGENT_META.economy.label}」的 API 还没接通：${s.reason}` };
  if (!ledgerPreset(character)) return { ok: false, reason: new MissingPresetError('记账').message };
  return { ok: true };
}

function today(): string {
  return rhythmDate(new Date(), useEnvironmentStore().settings.timezone);
}

/** 最近的经济情况（记账算出来的；没开自动记账、还没有账时为空） */
export function economyStatusText(c: Character, date = today()): string {
  if (!ledgerEnabled(c)) return '';
  return ledgerStatusText(c.name, c.money, useLedgerStore().of(c.id), date);
}

/** 角色的经济（预算、开销计划）加上最近的经济情况：聊天的"角色的经济"、记账的"角色的经济"都用它 */
export function characterEconomyText(c: Character, date = today()): string {
  return [characterMoneyText(c), economyStatusText(c, date)].filter(Boolean).join('\n');
}

/** 这一天之前最近几天的账（进提示词） */
function recentText(c: Character, before: string, n = 5): string {
  const perDay = c.money ? monthLedger(c.money, [], before).perDay : null;
  return useLedgerStore().of(c.id).filter((e) => e.date < before).slice(0, n).reverse().map((e) => `- ${ledgerLine(e, perDay)}`).join('\n');
}

/** 记一天账要的输入（按角色） */
export function ledgerContextOf(c: Character, preset: Preset | null, date = today()): LedgerContext {
  const userName = userNameFor(c.id);
  const rhythm = useRhythmStore().dayOf(c.id, date);
  return {
    character: { id: c.id, name: c.name, pronoun: c.pronoun, card: c.card },
    userName,
    timezone: useEnvironmentStore().settings.timezone,
    enabled: ledgerEnabled(c),
    unit: c.money?.unit ?? '元',
    economy: characterEconomyText(c, date),
    piggy: piggyLines(usePiggyStore().jarsOf(c.id), c.name, userName, Date.now()),
    day: rhythm ? socialDayOf(rhythm, (id) => getLocation(id)?.name ?? id) : null,
    date,
    withUser: withUserText(c.id, date, userName, { scope: markerScope(preset, 'ledgerUser') }),
    recent: recentText(c, date),
    preset,
  };
}

/** 上传云端的那份：开着自动记账、有记账预设时才传 */
export function ledgerCloudContext(characterId: string): LedgerContext | null {
  const c = useCharacterStore().byId(characterId);
  if (!c || !ledgerEnabled(c) || !useLedgerStore().ready) return null;
  const preset = ledgerPreset(c);
  return preset ? packLedgerContext(ledgerContextOf(c, preset)) : null;
}

/** 账里写了往存钱罐存的：记进那个罐子（罐子名对不上时放进Ta第一个在攒的罐子；同一份账只记一次） */
function applySave(e: LedgerEntry) {
  if (!e.save?.amount) return;
  const piggy = usePiggyStore();
  const open = piggy.jarsOf(e.characterId).filter((j) => !j.doneAt);
  const name = e.save.jar.trim();
  const jar = open.find((j) => j.name === name) ?? open.find((j) => name && (j.name.includes(name) || name.includes(j.name))) ?? open[0];
  if (!jar || jar.entries.some((x) => x.id === `ledger-${e.id}`)) return;
  piggy.record(jar.id, 'char', e.save.amount, `${e.date.slice(5)} 记账时存的`, e.unit, `ledger-${e.id}`);
}

/** 让Ta记一天的账（在手机上生成）：date 不给记今天的；同一天已经有一份时换掉 */
export async function writeLedger(characterId: string, opts: { date?: string; auto?: boolean } = {}): Promise<LedgerResult> {
  const store = useLedgerStore();
  const c = useCharacterStore().byId(characterId);
  if (!c) return { ok: false, reason: '找不到这个角色' };
  const status = ledgerStatus(c);
  if (!status.ok) return status;
  if (store.busy[characterId]) return { ok: false, reason: `${c.name}正在记账` };
  const date = opts.date ?? today();
  const id = ledgerId(c.id, date);
  if (opts.auto && store.byId(id)) return { ok: false, reason: '这一天记过了' };
  const preset = ledgerPreset(c)!;
  const context = ledgerContextOf(c, preset, date);
  store.busy[characterId] = true;
  delete store.failures[characterId];
  try {
    const now = Date.now();
    const { value, result } = await useAiStore().system.json('economy', { messages: buildLedgerMessages(ledgerInput(context, now, date), preset), ...samplerRequest(preset.sampler) }, parseLedgerDraft);
    if (!useCharacterStore().byId(characterId)) return { ok: false, reason: '找不到这个角色' };
    const old = store.byId(id);
    const entry = store.put({
      id, characterId: c.id, date, unit: context.unit, items: value.items, income: value.income, save: value.save, total: ledgerTotal(value.items), note: value.note,
      source: 'device', model: result.model, createdAt: old?.createdAt ?? now, updatedAt: now,
    });
    applySave(entry);
    return { ok: true, entry };
  } catch (e) {
    const reason = errorText(e);
    store.failures[characterId] = reason;
    return { ok: false, reason };
  } finally {
    delete store.busy[characterId];
  }
}

/** 云端记好的账：放进来，存钱罐那一笔记进罐子 */
export function receiveHubLedgers(list: LedgerEntry[]): LedgerEntry[] {
  const added = useLedgerStore().ingest(list);
  for (const e of added) applySave(e);
  return added;
}

/** 云端没接通（或者 Worker 是旧版）时，App 开着也替Ta们记：每晚 21:00 到点、还在补记窗口里、这一天还没记过就记 */
async function localTick() {
  const hub = useHubStore();
  const store = useLedgerStore();
  if (!store.ready || (hub.connected && (hub.supportsLedger || !hub.status))) return;
  if (!useAiStore().isLive('economy')) return;
  const timezone = useEnvironmentStore().settings.timezone;
  for (const c of useCharacterStore().list) {
    if (!ledgerEnabled(c)) continue;
    for (const { date } of dueLedgerDates(Date.now(), timezone)) {
      const id = ledgerId(c.id, date);
      if (store.byId(id) || localTried.has(id)) continue;
      localTried.add(id);
      await writeLedger(c.id, { date, auto: true });
    }
  }
}
const localTried = new Set<string>();
let started = false;

export function startLedgerSchedule() {
  if (started) return;
  started = true;
  setTimeout(() => void localTick(), 30_000);
  setInterval(() => void localTick(), 5 * 60_000);
}
