import type { StudySignal } from './studyWatch.ts';
import { NOTE_MAX } from './studyNotes.ts';

/**
 * 你打开、关掉了哪个 App（设计文档 §9.19 第 1 条）：iPhone 快捷指令的自动化（"App → 打开 / 关闭"，选 B 站、YouTube、游戏、小说……）
 * 推到 POST /v1/ingest/app，请求体 {"app": "哔哩哔哩", "event": "open"}，用手表数据那个上报令牌。
 * 欠着作业时第一次打开她就来（主动消息"欠着作业去玩"），关掉时拉你去书桌（"玩完了"）；什么都不欠时随便玩，她不提学习。
 * 这里只读请求体、判断欠没欠；她怎么说写在主动消息预设里。
 */

export interface AppEvent {
  /** App 的名字（快捷指令里写的，原样） */
  app: string;
  event: 'open' | 'close';
  at: number;
}

const OPEN = /^(open|opened|打开|开)$/i;
const CLOSE = /^(close|closed|关闭|关掉|关)$/i;

/** 快捷指令推上来的请求体 → 一条记录；不对时是一句说明（快捷指令里"显示结果"能看到） */
export function parseAppEvent(body: unknown, now: number): AppEvent | string {
  const b = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const app = typeof b.app === 'string' ? b.app.trim().slice(0, 40) : '';
  const ev = typeof b.event === 'string' ? b.event.trim() : '';
  if (!app) return '请求体要有 app（App 的名字），例如 {"app": "哔哩哔哩", "event": "open"}';
  const event = OPEN.test(ev) ? 'open' : CLOSE.test(ev) ? 'close' : null;
  if (!event) return 'event 要是 open（打开）或 close（关闭）';
  return { app, event, at: now };
}

/** 快捷指令说的记一笔（studyNotes.ts）：云端先收着，手机同步时记到那一项上 */
export interface VoiceNote {
  id: string;
  text: string;
  at: number;
}

/** 快捷指令推上来的记一笔：{"text": "…"}；不对时是一句说明 */
export function parseVoiceNote(body: unknown, now: number, id: string): VoiceNote | string {
  const b = body && typeof body === 'object' ? body as Record<string, unknown> : {};
  const text = typeof b.text === 'string' ? b.text.trim().slice(0, NOTE_MAX) : '';
  if (!text) return '请求体要有 text（记的内容），例如 {"text": "实分析第三题可以试试单调收敛"}';
  return { id, text, at: now };
}

/** 云端留几天、最多几条（只用来看今天、昨晚） */
export const APP_EVENTS_KEEP_DAYS = 3;
export const APP_EVENTS_MAX = 300;

/** 今天留意到的里，算"欠着"的那几样：有课在追；还挂着的一项到了该动手的时候、进度是 0、一笔还空着（有一样就算） */
export function owedSignals(signals: StudySignal[]): StudySignal[] {
  return signals.filter((s) => s.key.startsWith('behind:') || s.key.startsWith('untouched:'));
}

/** 快捷指令那边的叫法：按 App 名字分开的、最近的一次打开（给"学业"那一块写"欠着作业在刷 B 站"用） */
export function lastOpened(events: AppEvent[], since: number): AppEvent | null {
  const opens = events.filter((e) => e.event === 'open' && e.at >= since);
  return opens.reduce<AppEvent | null>((a, e) => (!a || e.at > a.at ? e : a), null);
}
