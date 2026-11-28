import type { LedgerEntry } from '@app/shared';
import { defineStore } from 'pinia';
import { reactive, ref } from 'vue';
import { autoSave, getOne } from '@/db/idb';
import { useCharacterStore } from './characters';

/**
 * 记账的数据（设计文档 §9.18）：每个角色每天一份账，连同云端游标。调模型记账、到点记在 services/ledger.ts。
 * 存在本机（settings 表的 ledger 一项，多设备同步），每个角色留最近 120 天。账的 id 按角色和日子算（ledgerId），同一天只有一份。
 */

const KEEP_DAYS = 120;

export const useLedgerStore = defineStore('ledger', () => {
  const entries = ref<LedgerEntry[]>([]);
  /** 已经拉到哪一次云端结果（/v1/ledger/entries 的 since） */
  const cursor = ref(0);
  const ready = ref(false);
  /** 正在记的角色（界面上转圈） */
  const busy = reactive<Record<string, boolean | undefined>>({});
  /** 上一次没记成的原因（按角色） */
  const failures = reactive<Record<string, string | undefined>>({});

  type Saved = { entries?: LedgerEntry[]; cursor?: number };
  const saver = autoSave('settings', () => [{ key: 'ledger', value: { entries: entries.value, cursor: cursor.value } }], () => [entries.value, cursor.value],
    { apply: ([c]) => { if (c && !c.deleted) load(c.value as Saved); } });

  function load(saved: Saved | null | undefined) {
    const list = Array.isArray(saved?.entries) ? saved.entries.filter((e) => e && typeof e.id === 'string' && typeof e.date === 'string' && Array.isArray(e.items)) : [];
    entries.value = trim(list);
    if (typeof saved?.cursor === 'number') cursor.value = Math.max(cursor.value, saved.cursor);
  }

  /** 每个角色只留最近 KEEP_DAYS 份 */
  function trim(list: LedgerEntry[]): LedgerEntry[] {
    const by = new Map<string, LedgerEntry[]>();
    for (const e of list) by.set(e.characterId, [...(by.get(e.characterId) ?? []), e]);
    return [...by.values()].flatMap((l) => l.sort((a, b) => b.date.localeCompare(a.date)).slice(0, KEEP_DAYS)).sort((a, b) => a.date.localeCompare(b.date));
  }

  async function hydrate() {
    load(await getOne<Saved>('settings', 'ledger'));
    saver.start();
    ready.value = true;
  }

  function byId(id: string): LedgerEntry | undefined {
    return entries.value.find((e) => e.id === id);
  }

  /** 这个角色的账（新的在前） */
  function of(characterId: string): LedgerEntry[] {
    return entries.value.filter((e) => e.characterId === characterId).sort((a, b) => b.date.localeCompare(a.date));
  }

  /** 放进来一份（同一 id 的换掉） */
  function put(e: LedgerEntry): LedgerEntry {
    entries.value = trim([...entries.value.filter((x) => x.id !== e.id), e]);
    return byId(e.id) as LedgerEntry;
  }

  /** 云端记的：角色还在、本机还没有的才放进来 */
  function ingest(list: LedgerEntry[]): LedgerEntry[] {
    const out: LedgerEntry[] = [];
    for (const e of list) {
      if (!e?.id || byId(e.id) || !useCharacterStore().byId(e.characterId)) continue;
      out.push(put(e));
    }
    return out;
  }

  function remove(id: string) {
    entries.value = entries.value.filter((e) => e.id !== id);
  }

  return { entries, cursor, ready, busy, failures, hydrate, byId, of, put, ingest, remove };
});
