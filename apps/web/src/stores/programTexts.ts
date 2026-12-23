import { onProgramText } from '@app/shared';
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getEntries, write } from '@/db/idb';

/**
 * 每个程序填充块上次拼出来的原文：真的发请求、预览提示词时顺手记下来，预设编辑页点开程序块就显示它，直接在上面改。
 * 键是程序块的 identifier；"场景任务"每件事拼出来的不一样，按来源分开存（sceneTask|场景任务：meal-chat）。只存在这台设备上
 */
export interface ProgramTextRecord {
  text: string;
  source: string;
  at: number;
}

const MAX_CHARS = 60_000;

export const useProgramTextStore = defineStore('programTexts', () => {
  const records = ref<Record<string, ProgramTextRecord>>({});
  const dirty = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  function keyOf(identifier: string, source: string) {
    return identifier === 'sceneTask' ? `sceneTask|${source}` : identifier;
  }

  // 预览提示词是在 computed 里拼的：等这一轮算完再写进来
  const pending = new Map<string, ProgramTextRecord>();
  function flush() {
    if (!pending.size) return;
    const next = { ...records.value };
    for (const [key, r] of pending) {
      if (next[key]?.text === r.text) continue;
      next[key] = r;
      dirty.add(key);
    }
    pending.clear();
    if (!dirty.size) return;
    records.value = next;
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const puts = [...dirty].map((key) => ({ key, value: { ...records.value[key]! } }));
      dirty.clear();
      void write('programTexts', puts, [], { sync: true });
    }, 1500);
  }

  onProgramText((identifier, raw, source = '') => {
    if (!pending.size) queueMicrotask(flush);
    // 太长的（聊天记录）只留最后面的
    pending.set(keyOf(identifier, source), { text: raw.length > MAX_CHARS ? raw.slice(-MAX_CHARS) : raw, source, at: Date.now() });
  });

  async function hydrate() {
    const saved = await getEntries<ProgramTextRecord>('programTexts');
    records.value = { ...Object.fromEntries(saved.map((e) => [String(e.key), e.value])), ...records.value };
  }

  /** 这个程序块记下来的原文（场景任务有好几份），新的在前 */
  function of(identifier: string): (ProgramTextRecord & { key: string })[] {
    return Object.entries(records.value)
      .filter(([k]) => k === identifier || k.startsWith(`${identifier}|`))
      .map(([key, r]) => ({ key, ...r }))
      .sort((a, b) => b.at - a.at);
  }

  return { records, hydrate, of, flush };
});
