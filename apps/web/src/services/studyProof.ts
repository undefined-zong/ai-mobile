import { zonedDateKey, type Touchpoint } from '@app/shared';
import { useAiStore } from '@/stores/ai';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useEnvironmentStore } from '@/stores/environment';
import { useProactiveStore } from '@/stores/proactive';

/**
 * 你做出来了，她马上来看（设计文档 §9.19 第 4 条）：在这台设备上勾掉一项、拉满一项，作品集里多了一篇，
 * 攒几秒（一次勾好几项、AI 一次写进好几篇时只来一次），她发一条（主动消息规则"你做出来了"，预设里写她怎么看）。
 * 别的设备同步过来的不算（那台已经来过了）。主动消息没接通时不发，不出演示台词。
 */

const WAIT_MS = 4000;
const queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

/** 记一件做出来的事（"做完了 实分析 · HW5"、"把一篇收进了作品集：……"） */
export function proofEvent(text: string): void {
  queue.push(text);
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), WAIT_MS);
}

async function flush() {
  const done = queue.splice(0);
  if (!done.length) return;
  const chars = useCharacterStore();
  const c = chars.byId(useAppStore().activeCharacterId) ?? chars.list[0];
  const proactive = useProactiveStore();
  if (!c || !c.proactive.triggers.includes('study-proof') || !proactive.rules.find((r) => r.id === 'study-proof')?.enabled) return;
  if (!useAiStore().isLive('proactive')) return;
  const now = Date.now();
  const timeZone = useEnvironmentStore().settings.timezone;
  const t: Touchpoint = {
    id: `proof:${c.id}:${now}`, createdAt: now, updatedAt: now, characterId: c.id, ruleId: 'study-proof',
    date: zonedDateKey(now, timeZone), timezone: timeZone, dueAt: now, action: 'message', status: 'planned',
    hint: `{{user}}刚${done.join('；')}`,
  };
  await proactive.fireNow(c, t);
}
