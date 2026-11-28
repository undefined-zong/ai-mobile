import { dueMonthlyDeposits, normalizePiggyJar, piggyTotals, savedInMonth, zonedDateKey, zonedInstant, type PiggyEntry, type PiggyJar } from '@app/shared';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { autoSave, getOne } from '@/db/idb';
import { uid } from '@/utils/id';
import { useCharacterStore } from './characters';
import { useEnvironmentStore } from './environment';

/**
 * 共同存钱罐（设计文档 §9.18）：你和一个角色一起攒钱做一件事（一起去海边、给猫买猫爬架……）。
 * - 你存的、取出来的你自己记（真的钱在你那儿，App 只记账）；
 * - Ta每月自动从自己的钱里存一笔（罐子上设的"Ta每月存多少"，用Ta的钱算：以 AI 为设定、用 token 当钱的角色存的是 token）；
 *   也可以替Ta记一笔（Ta在聊天里说要存的时候）；
 * - 罐子用一种钱算目标和进度；用别的钱存进来的（Ta的 token）另外列出来，不算进目标。
 * 存在本机（settings 表的 piggy 一项），多设备同步；聊天里写进"家务和健康"那一块（services/homeBlock.ts）。
 */
export const usePiggyStore = defineStore('piggy', () => {
  const jars = ref<PiggyJar[]>([]);

  // 别的设备改了存钱罐（同步）：放进来
  const saver = autoSave('settings', () => [{ key: 'piggy', value: jars.value }], jars,
    { apply: ([c]) => { if (c && !c.deleted) load(c.value as PiggyJar[]); } });

  function load(saved: unknown) {
    jars.value = (Array.isArray(saved) ? saved : []).map(normalizePiggyJar).filter((j): j is PiggyJar => !!j);
  }

  async function hydrate() {
    load(await getOne<PiggyJar[]>('settings', 'piggy'));
    saver.start();
  }

  const tz = () => useEnvironmentStore().settings.timezone;
  /** 某个时刻在你的时区是哪个月（YYYY-MM） */
  function monthOfAt(at: number): string {
    return zonedDateKey(at, tz()).slice(0, 7);
  }
  function monthNow(): string {
    return monthOfAt(Date.now());
  }

  function byId(id: string | null | undefined): PiggyJar | undefined {
    return jars.value.find((j) => j.id === id);
  }
  /** 和这个角色的罐子：在攒的在前，新建的在前 */
  function jarsOf(characterId: string): PiggyJar[] {
    return jars.value.filter((j) => j.characterId === characterId).sort((a, b) => (a.doneAt ? 1 : 0) - (b.doneAt ? 1 : 0) || b.createdAt - a.createdAt);
  }

  /** Ta存钱用的钱：开了Ta的钱用Ta的单位，没开用罐子的 */
  function charUnitOf(jar: PiggyJar): string {
    const m = useCharacterStore().byId(jar.characterId)?.money;
    return m?.enabled ? m.unit : jar.unit;
  }

  function touch(jar: PiggyJar) {
    jar.updatedAt = Date.now();
  }

  /** 没写攒来做什么的罐子叫这个（罐子设置里能改） */
  const UNNAMED_JAR = '一起攒钱';

  function add(input: { characterId: string; name: string; unit: string; target: number | null; charMonthly: number }): PiggyJar {
    const now = Date.now();
    const jar: PiggyJar = {
      id: uid('jar'),
      characterId: input.characterId,
      name: input.name.trim().slice(0, 30) || UNNAMED_JAR,
      target: input.target && input.target > 0 ? input.target : null,
      unit: input.unit.trim() || '元',
      charMonthly: input.charMonthly > 0 ? input.charMonthly : 0,
      entries: [],
      createdAt: now,
      updatedAt: now,
    };
    jars.value.unshift(jar);
    runMonthly();
    return byId(jar.id)!;
  }

  /** 和这个角色在攒的第一个罐子；一个都没有时开一个（不用先写攒来做什么、目标，直接能存） */
  function openJarOf(characterId: string, unit: string): PiggyJar {
    return jarsOf(characterId).find((j) => !j.doneAt) ?? add({ characterId, name: '', unit, target: null, charMonthly: 0 });
  }

  /** "一起做点什么"格子上的小字：在攒的第一个罐子攒到哪了 */
  function tileWhere(characterId: string, name: string): string {
    const first = jarsOf(characterId).find((j) => !j.doneAt);
    if (!first) return `和${name}一起攒`;
    const t = piggyTotals(first);
    return t.percent !== null ? `攒了 ${t.percent}%` : `和${name}在攒`;
  }

  /** 记一笔：amount 正数是存，负数是取出来 */
  function record(jarId: string, who: PiggyEntry['who'], amount: number, note = '', unit?: string, id?: string): PiggyEntry | null {
    const jar = byId(jarId);
    if (!jar || !Number.isFinite(amount) || amount === 0) return null;
    const entry: PiggyEntry = { id: id ?? uid('pig'), who, amount: Math.round(amount * 100) / 100, unit: unit ?? (who === 'char' ? charUnitOf(jar) : jar.unit), note: note.trim().slice(0, 120), at: Date.now() };
    jar.entries.push(entry);
    touch(jar);
    return entry;
  }

  function removeEntry(jarId: string, entryId: string) {
    const jar = byId(jarId);
    if (!jar) return;
    jar.entries = jar.entries.filter((e) => e.id !== entryId);
    touch(jar);
  }

  /** 攒够了 / 用掉了：收起来（再点一次拿出来接着攒） */
  function setDone(jarId: string, done: boolean) {
    const jar = byId(jarId);
    if (!jar) return;
    if (done) jar.doneAt = Date.now();
    else delete jar.doneAt;
    touch(jar);
    if (!done) runMonthly();
  }

  function remove(jarId: string) {
    jars.value = jars.value.filter((j) => j.id !== jarId);
  }

  /** Ta每月自动存的：到了新的一个月就记上（打开 App、回到 App、每小时看一次） */
  function runMonthly() {
    const now = Date.now();
    const month = monthNow();
    // 那个月记在 1 号早上（不早于罐子建好的时候，不晚于现在）
    const atOf = (jar: PiggyJar) => (key: string) => Math.min(now, Math.max(jar.createdAt, zonedInstant(`${key}-01`, 9 * 60, tz())));
    for (const jar of jars.value) {
      const due = dueMonthlyDeposits(jar, month, monthOfAt(jar.createdAt), charUnitOf(jar), atOf(jar));
      if (!due.length) continue;
      jar.entries.push(...due);
      jar.entries.sort((a, b) => a.at - b.at);
      touch(jar);
    }
  }

  let timer: ReturnType<typeof setInterval> | undefined;
  function start() {
    runMonthly();
    clearInterval(timer);
    timer = setInterval(runMonthly, 3_600_000);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && runMonthly());
  }

  /** 这个月你往所有罐子里存了多少（用 currency 存的那几笔，取出的抵掉） */
  function savedThisMonth(currency: string): number {
    return savedInMonth(jars.value, monthNow(), currency, monthOfAt);
  }

  return { jars, unnamedJar: UNNAMED_JAR, hydrate, start, byId, jarsOf, openJarOf, tileWhere, charUnitOf, add, record, removeEntry, setDone, remove, runMonthly, savedThisMonth, monthOfAt, touch };
});
