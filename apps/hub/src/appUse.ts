import { APP_EVENTS_KEEP_DAYS, APP_EVENTS_MAX, owedSignals, parseAppEvent, parseVoiceNote, studySignals, zonedDateKey, type AppEvent, type ProactiveContext, type Touchpoint, type VoiceNote } from '@app/shared';
import type { Env } from './env.ts';
import { HttpError, json } from './http.ts';
import { fireNow, getMeta, setMeta } from './scheduler.ts';

/**
 * 你打开、关掉了哪个 App（设计文档 §9.19 第 1 条，packages/shared/src/appUse.ts）：
 * 快捷指令推到 POST /v1/ingest/app（手表数据那个上报令牌），存在 meta 的 appEvents（留 3 天）；手机用登录令牌拉 GET /v1/ingest/apps。
 * 欠着作业时，那天第一次打开就排一条"欠着作业去玩"，关掉时（她那天来过）排一条"玩完了"，都是马上发：
 * 先排进 touchpoints，再趁这次请求试着发；这次没发出去（Worker 被收走、模型慢），下一轮检测照常领。
 * 什么都不欠时只记下，不排。
 */

const DAY = 86_400_000;

export const appEventsOf = (env: Env) => getMeta<AppEvent[]>(env, 'appEvents', []);

export async function appPost(body: unknown, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const ev = parseAppEvent(body, Date.now());
  if (typeof ev === 'string') throw new HttpError(400, ev);
  const now = ev.at;
  const kept = [...(await appEventsOf(env)), ev].filter((e) => e.at > now - APP_EVENTS_KEEP_DAYS * DAY).slice(-APP_EVENTS_MAX);
  await setMeta(env, 'appEvents', kept);
  const ids = await appTouchpoints(env, ev, now);
  const sending = ids.length ? fireNow(env, ids, now).catch(() => undefined) : null;
  if (sending) ctx?.waitUntil(sending);
  // 快捷指令里"显示结果"能看到这一句
  return json({ ok: true, message: ids.length ? '记下了，马上来消息' : '记下了' });
}

/** 欠着作业时排"欠着作业去玩""玩完了"（每个角色一天各一次）；返回新排的 */
async function appTouchpoints(env: Env, ev: AppEvent, now: number): Promise<string[]> {
  if (!await getMeta(env, 'enabled', false)) return [];
  const ruleId = ev.event === 'open' ? 'app-open' : 'app-close';
  const rows = await env.DB.prepare('SELECT data FROM contexts').all<{ data: string }>();
  const ids: string[] = [];
  for (const row of rows.results) {
    const context = JSON.parse(row.data) as ProactiveContext;
    const c = context.character;
    if (!c.proactive.enabled || !c.proactive.triggers.includes(ruleId) || !context.rules.find((r) => r.id === ruleId)?.enabled || !context.study) continue;
    const timeZone = context.environment.timezone;
    const owed = owedSignals(studySignals(context.study, context.history, now, timeZone));
    if (!owed.length) continue;
    const date = zonedDateKey(now, timeZone);
    // 玩完了：那天她因为你去玩来过才来
    if (ruleId === 'app-close' && !await env.DB.prepare("SELECT 1 FROM touchpoints WHERE id = ? AND status IN ('fired', 'delivered', 'opened')").bind(`${date}:${c.id}:app-open`).first()) continue;
    const owedText = owed.map((s) => s.text).join('；');
    const t: Touchpoint = {
      id: `${date}:${c.id}:${ruleId}`, createdAt: now, updatedAt: now, characterId: c.id, ruleId, date, timezone: timeZone, dueAt: now, action: 'message', status: 'planned',
      hint: ev.event === 'open' ? `{{user}}刚打开了${ev.app}。{{user}}还欠着：${owedText}` : `{{user}}刚关掉了${ev.app}。{{user}}还欠着：${owedText}`,
    };
    const r = await env.DB.prepare('INSERT OR IGNORE INTO touchpoints(id, character_id, rule_id, due_at, status, data) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(t.id, c.id, ruleId, now, 'planned', JSON.stringify(t)).run();
    if (r.meta.changes) ids.push(t.id);
  }
  return ids;
}

// —— 记一笔（第 6 条）：快捷指令说一句，云端先收着（留 14 天），手机同步时记到那一项上；她马上回一句 ——

const NOTES_KEEP_DAYS = 14;
const NOTES_MAX = 200;

export const voiceNotesOf = (env: Env) => getMeta<VoiceNote[]>(env, 'voiceNotes', []);

export async function notePost(body: unknown, env: Env, ctx?: ExecutionContext): Promise<Response> {
  const now = Date.now();
  const note = parseVoiceNote(body, now, `vn_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`);
  if (typeof note === 'string') throw new HttpError(400, note);
  const kept = [...(await voiceNotesOf(env)), note].filter((n) => n.at > now - NOTES_KEEP_DAYS * DAY).slice(-NOTES_MAX);
  await setMeta(env, 'voiceNotes', kept);
  const ids = await noteTouchpoints(env, note, now);
  const sending = ids.length ? fireNow(env, ids, now).catch(() => undefined) : null;
  if (sending) ctx?.waitUntil(sending);
  return json({ ok: true, message: '记下了' });
}

async function noteTouchpoints(env: Env, note: VoiceNote, now: number): Promise<string[]> {
  if (!await getMeta(env, 'enabled', false)) return [];
  const rows = await env.DB.prepare('SELECT data FROM contexts').all<{ data: string }>();
  const ids: string[] = [];
  for (const row of rows.results) {
    const context = JSON.parse(row.data) as ProactiveContext;
    const c = context.character;
    if (!c.proactive.enabled || !c.proactive.triggers.includes('study-note') || !context.rules.find((r) => r.id === 'study-note')?.enabled || !context.study) continue;
    const timeZone = context.environment.timezone;
    const date = zonedDateKey(now, timeZone);
    const t: Touchpoint = {
      id: `${date}:${c.id}:note:${note.id}`, createdAt: now, updatedAt: now, characterId: c.id, ruleId: 'study-note', date, timezone: timeZone, dueAt: now, action: 'message', status: 'planned',
      hint: `{{user}}刚用语音记了一笔：${note.text}`,
    };
    const r = await env.DB.prepare('INSERT OR IGNORE INTO touchpoints(id, character_id, rule_id, due_at, status, data) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(t.id, c.id, 'study-note', now, 'planned', JSON.stringify(t)).run();
    if (r.meta.changes) ids.push(t.id);
  }
  return ids;
}
