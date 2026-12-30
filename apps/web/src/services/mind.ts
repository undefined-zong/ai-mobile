import { MIND_CUE, mindClues, mindRecordsText, MIND_TOOLS, type Character, type Message, type MindTask, type MindToolId } from '@app/shared';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore, type GenerateOptions, type SceneReplyResult } from '@/stores/chat';
import { useMindStore } from '@/stores/mind';

/**
 * AI 心理咨询（设计文档 §9.20）：心理页"找Ta聊聊"。
 * 说的话记在和Ta的那条聊天里（消息的 cue 是"心理咨询"），所以Ta在聊天、总结、记忆里都接得上；
 * 每一轮用"心理咨询"的 API（agent: mind）和"心理咨询"用途的预设（功能分类，默认 feature-mind.json），
 * 你在心理里记下的东西由程序写成一段（mindRecordsText）填进预设的"场景任务"块。
 * 任务（预设里触发条件写着的）：mind-talk 回你说的话、mind-open Ta先开口、mind-share 你拿刚记的给Ta看、mind-detective 交给Ta破案。
 */

export const TALK_CUE = MIND_CUE;

export type TalkTask = MindTask;

/** 找谁聊：心理里选过的那位，没选过时是现在的Ta（聚焦的那位），再没有就是第一个角色 */
export function counselorOf(): Character | undefined {
  const chars = useCharacterStore();
  const picked = useMindStore().state.data?.counselor;
  return chars.byId(picked) ?? chars.byId(useAppStore().activeCharacterId) ?? chars.list[0];
}

/** 和这个角色那条聊天里，心理页上说的那些话 */
export function talkMessages(characterId: string): Message[] {
  const chat = useChatStore();
  const c = chat.chatOfCharacter(characterId);
  return c ? chat.list(c.id).filter((m) => m.meta.cue === TALK_CUE && !m.deleted && !m.meta.error) : [];
}

/** 首页"找Ta聊聊"下面那一行：最近一句 */
export function lastTalkLine(characterId: string): string {
  const m = talkMessages(characterId).at(-1);
  if (!m?.text) return '';
  return `${m.role === 'user' ? '你：' : ''}${m.text.replace(/\s+/g, ' ').trim()}`;
}

/** 从别的工具"给Ta看"时附在最后的那一段 */
export interface TalkShare {
  /** 从哪个工具拿来的；null 是"最近记下的全部" */
  tool: MindToolId | null;
  text: string;
}

function inputFor(task: TalkTask, share?: TalkShare): string {
  const mind = useMindStore();
  const data = mind.state.data;
  const parts = [data ? mindRecordsText(data, mind.today) : '（心理里还空着，什么都没记）'];
  if (share) parts.push(`${task === 'mind-detective' ? '线索' : '拿给你看的'}（来自「${share.tool ? MIND_TOOLS[share.tool].name : '心理'}」）：\n${share.text}`);
  return parts.join('\n\n');
}

/** 重开过 App 以后重做一句：照"平常聊"来（当时怎么写的不记得了） */
export function talkHow(): GenerateOptions {
  return { agent: 'mind', use: 'mind', cue: TALK_CUE, allowedTags: ['expr'], task: { name: 'mind-talk', input: inputFor('mind-talk') } };
}

/** 侦探交给Ta的线索：本机算出来的那几条写成一段 */
export function detectiveShare(): TalkShare {
  const mind = useMindStore();
  const data = mind.state.data;
  const clues = data ? mindClues(data, mind.today) : [];
  const text = clues.length ? clues.map((c) => `- ${c.title}：${c.detail}`).join('\n') : '记录还少，侦探暂时只找到零星几条，全部记录都在上面。';
  return { tool: 'detective', text };
}

/**
 * 让Ta说一句：text 是你这次说的话（mind-talk 时有）；share 是从工具里拿来给Ta看的。
 * 没有聊天时先开一条（不放开场白），流式的字直接进那条聊天里的消息
 */
export async function talk(character: Character, task: TalkTask, opts: { text?: string; share?: TalkShare } = {}): Promise<SceneReplyResult> {
  const chat = useChatStore();
  const c = chat.chatOfCharacter(character.id) ?? chat.startChat(character, { greeting: false });
  return chat.sceneReply(c.id, {
    task,
    input: inputFor(task, opts.share),
    userText: opts.text,
    cue: TALK_CUE,
    allowedTags: ['expr'],
    agent: 'mind',
    use: 'mind',
  });
}

/** 从工具里点"给Ta看"：先放在这里，咨询页打开时拿走，让Ta看着说 */
let pending: { task: 'mind-share' | 'mind-detective'; share: TalkShare } | null = null;
export function queueShare(task: 'mind-share' | 'mind-detective', share: TalkShare) {
  pending = { task, share };
}
export function takeShare() {
  const p = pending;
  pending = null;
  return p;
}
