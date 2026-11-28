import { choreItemsNamed, type ChoreItem } from './housework.ts';
import { rhythmDate } from './rhythm.ts';
import type { ControlTagKind } from './tags.ts';
import type { Message } from './types/chat.ts';

/**
 * 主动卡片和家务话题的兜底（提示词里也写了，模型不一定照做）：
 * - 你刚才那句明显烦了、发火、叫她别提了（"滚""没完了""别提了"……）：她不躲开，打电话、分享歌、哄睡、一起歇会儿这些哄你的照常能用；
 *   只是不再约你去做事（家务、学习、运动）。而且这一天剩下的时间家务都不再写进提示词（houseworkQuiet），她没东西可念叨；
 * - 同一种邀请最近几条里发过、你没点接受（没理或者点了下次吧）：不再发；
 * - 共同的家：今天的家务都做完了不发；她点名的那件今天已经做完了（或者今天的清单里根本没有这件）也不发。
 * 不给用的标签不写进"本轮可用标签"，副对话也不会拿到那张卡的写法，所以连前面那句"走，先把衣服洗了"都不会写。
 */

/** 最近几条消息里看重复（大约三来三回） */
const RECENT = 6;

/** 你发火时不再约的：叫你去做事的那几种 */
const TASK_INVITES: readonly ControlTagKind[] = ['home', 'study', 'exercise'];

/**
 * 你这句是在发火、嫌她烦、叫她别提了。只认很明确的说法；"滚烫""打滚""别提多开心了"这类先去掉再看
 */
const UPSET_RE = /闭嘴|别再(?:提|说|催)|别(?:提|说|催|念叨)了|别烦我|别管我|没完了|没完没了|够了没|你够了|烦死了|烦不烦|有病吧|你有病|神经病|操你|草你|他妈的|去死|滚/i;
const NOT_UPSET_RE = /滚烫|滚动|打滚|翻滚|滚床单|滚圆|滚雪球|滚瓜烂熟|滚落/g;

export function soundsUpset(text: string): boolean {
  return UPSET_RE.test(text.replace(NOT_UPSET_RE, ''));
}

/**
 * 今天（家务日，凌晨 4 点翻篇）你在这条聊天里发过火：这一天剩下的时间不再把家务写进提示词，她也不再发共同的家的卡。
 * 第二天照常
 */
export function houseworkQuiet(history: readonly Message[], today: string, timeZone?: string): boolean {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const m = history[i]!;
    if (rhythmDate(new Date(m.createdAt), timeZone) < today) break;
    if (m.role === 'user' && !m.deleted && soundsUpset(m.text)) return true;
  }
  return false;
}

function lastUserText(history: readonly Message[]): string {
  const last = history.at(-1);
  return last?.role === 'user' ? last.text : '';
}

/** 今天还有没做完的家务（家务系统没开时为 null，不管） */
function hasPendingChores(chores: readonly ChoreItem[] | null): boolean {
  return !chores || chores.some((it) => it.mark.status !== 'done');
}

/**
 * 这一轮给她用的标签：从场景允许的里面拿掉不该发的卡片。
 * chores：今天的家务清单（家务系统没开时传 null）；quiet：今天你发过火（houseworkQuiet）
 */
export function gateCardTags(allowed: readonly ControlTagKind[], history: readonly Message[], chores: readonly ChoreItem[] | null, quiet = false): ControlTagKind[] {
  const drop = new Set<ControlTagKind>();
  if (soundsUpset(lastUserText(history))) for (const t of TASK_INVITES) drop.add(t);
  if (quiet) drop.add('home');
  for (const m of history.slice(-RECENT)) {
    if (m.role !== 'assistant') continue;
    for (const p of m.parts) if (p.type === 'invite' && p.answer !== 'yes') drop.add(p.kind);
  }
  if (!hasPendingChores(chores)) drop.add('home');
  return allowed.filter((t) => !drop.has(t));
}

/** 她写的 [home:洗衣服] 要不要变成卡片：点名的那件今天还有没做的才发；没点名时今天还有没做完的就发 */
export function keepHomeInvite(chore: string, chores: readonly ChoreItem[] | null): boolean {
  if (!chores) return true;
  if (!chore) return hasPendingChores(chores);
  return choreItemsNamed([...chores], chore).some((it) => it.mark.status !== 'done');
}
