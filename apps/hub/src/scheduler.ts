import { estimateTokens, herEntries, inWindow, myDayEntries, owedSignals, parallelAgenda, planTouchpoints, rhythmDate, shiftDate, zonedDateKey, zonedParts,
  type AppEvent, type Message, type PlannerRunResult, type ProactiveAgenda, type ProactiveContext, type ProactiveCredentials, type Touchpoint } from '@app/shared';
import { AiError } from '@app/ai';
import { unseal } from './crypto.ts';
import type { Env } from './env.ts';
import { generateMessage, historyDropped, proactiveAssembly, proactivePrompt, studyOf } from './generate.ts';
import { deliverPending, notificationFor } from './push.ts';
import { todayOf } from './social.ts';

export type Generator = typeof generateMessage;
interface ContextRow { character_id: string; data: string; revision: number; updated_at: number }
interface PointRow { id: string; data: string; attempts: number }
const LEASE_MS = 180_000;
const CATCH_UP_MS = 3 * 3_600_000;

/**
 * 生成失败的原因（存进 D1、界面上显示）：错误码、状态码、结束原因和我们自己的一句说明。
 * 不存服务商的原文和地址，可能带凭据；结束原因（length、MAX_TOKENS、SAFETY……）不含凭据，带上它才看得出空回复是怎么回事
 */
export function failureReason(e: unknown): string {
  if (!(e instanceof AiError)) return e instanceof Error ? e.name : 'Error';
  const finish = e.context.finishReason;
  let why = '';
  if (e.code === 'empty') {
    if (e.detail?.trim()) why = '回复全被"回复修剪"的规则删掉了';
    else if (finish && /length|max_tokens/i.test(finish)) why = '输出上限被思考用完了';
    else if (finish && /safety|prohibited|blocklist|spii|content_filter|recitation|refusal|other/i.test(finish)) why = '被接口的内容审核拦下了';
    else why = finish ? '模型回了空的' : '模型回了空的，接口没说为什么';
  }
  return [e.code, e.status && `HTTP ${e.status}`, why, finish && `结束原因 ${finish}`].filter(Boolean).join(' / ');
}

export async function setMeta(env: Env, key: string, value: unknown) {
  await env.DB.prepare('INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(value)).run();
}
export async function getMeta<T>(env: Env, key: string, fallback: T): Promise<T> {
  const row = await env.DB.prepare('SELECT value FROM meta WHERE key = ?').bind(key).first<{ value: string }>();
  return row ? JSON.parse(row.value) as T : fallback;
}

/**
 * 今天的安排（排"你的事快开始了""Ta要去做事了"）：手机上传的是今天的就用它；
 * 不是（手机今天还没打开）时用云端自己排的——她今天的节律、你今天的日程计划（只有计划，不知道做没做）
 */
async function agendaOf(env: Env, context: ProactiveContext, now: number): Promise<ProactiveAgenda | null> {
  const p = context.character.proactive;
  // 跟着今天的安排排的规则（规则表里写了提前多久的）一条都没开就不用读
  if (!context.rules.some((r) => r.lead && p.triggers.includes(r.id))) return null;
  const date = rhythmDate(new Date(now), context.environment.timezone);
  if (context.agenda?.date === date) return context.agenda;
  const personaId = context.agenda?.personaId;
  const [her, plan] = await Promise.all([
    p.triggers.includes('her-start') ? todayOf(env, { character: { id: context.character.id }, timezone: context.environment.timezone, day: null }, now) : null,
    p.triggers.includes('plan-start') && personaId
      ? env.DB.prepare('SELECT result FROM planner_jobs WHERE persona_id = ? AND date = ? AND result IS NOT NULL').bind(personaId, date).first<{ result: string }>()
      : null,
  ]);
  const day = plan ? (JSON.parse(plan.result) as PlannerRunResult).day : undefined;
  const mine = day ? myDayEntries({ plan: day, planDone: new Set(), chores: [], health: null, workedOut: false, fitTime: null, day: null, env: context.environment }) : [];
  const herList = her ? herEntries({ schedule: her.schedule, meals: her.meals, nowMin: null }) : [];
  return mine.length || herList.length ? parallelAgenda(date, mine, herList, personaId) : null;
}

export async function planContext(env: Env, row: ContextRow, now: number, apps: AppEvent[] = []) {
  const context = JSON.parse(row.data) as ProactiveContext;
  if (!context.character.proactive.enabled) return;
  const today = zonedDateKey(now, context.environment.timezone);
  // 云端读不到她的节律、日程计划时（旧版 Worker 的表还没有）也照常排别的
  const agenda = await agendaOf(env, context, now).catch(() => context.agenda ?? null);
  // 她今天在学业上留意到的（按手机上传的学业和聊天记录现算）：只排今天的"看出你开始摆烂了"
  context.apps = apps;
  const study = studyOf(context, now);
  const points = [-1, 0, 1].flatMap((offset) => planTouchpoints({
    character: context.character, rules: context.rules, env: context.environment,
    day: new Date(now), date: shiftDate(today, offset),
    followups: context.memories.filter((m) => m.type === 'followup' && m.dueAt).map((m) => ({ ...m, dueAt: m.dueAt! })),
    agenda,
    ...(offset === 0 ? { study } : {}),
    lockAt: context.study?.lock?.at,
  }));
  // Dates are materialized by Cron itself, including after several days without any client.
  // A timezone change also moves overdue, unclaimed work. Completed IDs are never resurrected.
  if (!points.length) return;
  await env.DB.batch(points.map((t) => env.DB.prepare(`
    INSERT INTO touchpoints(id, character_id, rule_id, due_at, status, data)
    SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM contexts WHERE character_id = ? AND revision = ?)
    ON CONFLICT(id) DO UPDATE SET due_at = excluded.due_at, data = excluded.data, status = excluded.status, retry_at = 0, last_error = NULL
    WHERE touchpoints.status IN ('planned', 'skipped') AND touchpoints.lease_until <= ?
      AND (touchpoints.due_at > ? OR touchpoints.due_at != excluded.due_at
        OR COALESCE(json_extract(touchpoints.data, '$.timezone'), ?) != ?)
  `).bind(t.id, t.characterId, t.ruleId, t.dueAt, t.status, JSON.stringify(t), row.character_id, row.revision, now, now, t.timezone, t.timezone)));
}

export function gate(context: ProactiveContext, t: Touchpoint, now: number): string | null {
  const p = context.character.proactive;
  const rule = context.rules.find((r) => r.id === t.ruleId);
  if (!p.enabled || !p.triggers.includes(t.ruleId) || !rule?.enabled) return '该角色或规则已关闭';
  if (t.action === 'call' && !p.allowCalls) return '没有允许主动来电';
  if (now - t.dueAt > CATCH_UP_MS) return '超过 3 小时补发窗口';
  if (t.ref) {
    // 跟着今天的安排排的：晚了多久不发看规则表；预设里没有这条规则的块（怎么说）就不发
    if (rule.lateMin !== undefined && now - t.dueAt > rule.lateMin * 60_000) return '已经过了那件事开始的时候';
    if (!context.preset?.blocks.some((b) => b.enabled && b.triggers?.includes(t.ruleId))) return '主动消息预设里没有这条规则的块';
    // 手机上传了今天的安排：那一项做完了、拿掉了就不发（改了时间的会按新时间重新排）
    const a = context.agenda;
    const list = t.ruleId === 'plan-start' ? a?.mine : a?.her;
    if (a && a.date === t.date && !list?.some((x) => x.key === t.ref)) return '那件事做完了、拿掉了或者改了时间';
  }
  // 看出你开始摆烂了：到点再看一遍，已经看不出来了（作业动了、追上了、又来聊了）就不发
  if (t.ruleId === 'study-slack' && !studyOf(context, now).length) return '学业上已经看不出摆烂的苗头';
  // 欠着作业去玩、玩完了：到发的时候已经不欠了（作业动了、追上了）就不发
  if ((t.ruleId === 'app-open' || t.ruleId === 'app-close') && !owedSignals(studyOf(context, now)).length) return '已经不欠作业了';
  const time = zonedParts(now, context.environment.timezone);
  if (t.ruleId !== 'wake-call' && inWindow(time.hour * 60 + time.minute, p.quietHours.start, p.quietHours.end)) return '勿扰时段';
  const lastUser = context.history.filter((m) => m.role === 'user' && !m.deleted).reduce((n, m) => Math.max(n, m.createdAt), 0);
  // 欠着作业去玩（刚聊完就去刷 B 站）、你记了一笔：马上来
  if (lastUser && now - lastUser < 20 * 60_000 && t.ruleId !== 'app-open' && t.ruleId !== 'study-note') return '你 20 分钟内刚聊过';
  if (context.busyUntil > now) return '正在学习或哄睡';
  // After two unanswered messages, check at most once every six hours (not forever).
  const unanswered = context.history.filter((m) => m.proactive && m.createdAt > lastUser && !m.deleted);
  const last = Math.max(0, ...unanswered.map((m) => m.createdAt));
  if (unanswered.length >= 2 && now - last < 6 * 3_600_000) return '连续两条未回复，退避 6 小时';
  return null;
}

export async function reserve(env: Env, id: string, date: string, tokens: number, budget: number, now: number): Promise<boolean> {
  const result = await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO usage(date) VALUES (?)').bind(date),
    env.DB.prepare(`INSERT INTO reservations(id, date, tokens, expires_at)
      SELECT ?, ?, ?, ? FROM usage WHERE date = ? AND (? = 0 OR tokens + reserved + ? <= ?)`)
      .bind(id, date, tokens, now + LEASE_MS, date, budget, tokens, budget),
    env.DB.prepare('UPDATE usage SET reserved = reserved + ? WHERE date = ? AND EXISTS (SELECT 1 FROM reservations WHERE id = ?)').bind(tokens, date, id),
  ]);
  return result[1]!.meta.changes > 0;
}

export async function release(env: Env, id: string, used: number) {
  await env.DB.batch([
    env.DB.prepare(`UPDATE usage SET reserved = MAX(0, reserved - (SELECT tokens FROM reservations WHERE id = ?)), tokens = tokens + ?
      WHERE date = (SELECT date FROM reservations WHERE id = ?)`).bind(id, used, id),
    env.DB.prepare('DELETE FROM reservations WHERE id = ?').bind(id),
  ]);
}

export async function releaseExpired(env: Env, now: number) {
  await env.DB.batch([
    env.DB.prepare(`UPDATE usage SET reserved = MAX(0, reserved - COALESCE((SELECT SUM(tokens) FROM reservations WHERE reservations.date = usage.date AND expires_at <= ?), 0))`).bind(now),
    env.DB.prepare('DELETE FROM reservations WHERE expires_at <= ?').bind(now),
  ]);
}

async function fire(env: Env, point: PointRow, credentials: ProactiveCredentials, now: number, generate: Generator) {
  const lease = crypto.randomUUID();
  const claimed = await env.DB.prepare(`UPDATE touchpoints SET lease = ?, lease_until = ?, attempts = attempts + 1
    WHERE id = ? AND status = 'planned' AND due_at <= ? AND lease_until <= ? AND retry_at <= ? RETURNING data`)
    .bind(lease, now + LEASE_MS, point.id, now, now, now).first<{ data: string }>();
  if (!claimed) return;
  let used = 0;
  // 拼提示词时聊天记录一条都没放进去：生成失败时写进原因
  let dropped = false;
  try {
    const t = JSON.parse(claimed.data) as Touchpoint;
    const row = await env.DB.prepare('SELECT * FROM contexts WHERE character_id = ?').bind(t.characterId).first<ContextRow>();
    if (!row) {
      await skip('角色已删除');
      return;
    }
    const context = JSON.parse(row.data) as ProactiveContext;
    if (t.timezone && t.timezone !== context.environment.timezone) {
      await skip('时区已更改，旧计划已取消');
      return;
    }
    const serverHistory = await env.DB.prepare('SELECT data FROM messages WHERE character_id = ? ORDER BY created_at DESC LIMIT 200').bind(t.characterId).all<{ data: string }>();
    const history = new Map<string, ProactiveContext['history'][number]>(serverHistory.results.map((m) => { const v = JSON.parse(m.data) as Message; return [v.id, v] as const; }));
    // Client edits/read states win for the same message; cloud messages missing from the client remain.
    for (const m of context.history) history.set(m.id, m);
    context.history = [...history.values()].sort((a, b) => a.createdAt - b.createdAt);
    context.apps = await getMeta<AppEvent[]>(env, 'appEvents', []);
    const reason = gate(context, t, now);
    if (reason) { await skip(reason); return; }
    const rule = context.rules.find((r) => r.id === t.ruleId)!;
    const recent = await env.DB.prepare(`SELECT id FROM touchpoints WHERE character_id = ? AND rule_id = ? AND status IN ('fired', 'delivered', 'opened')
      AND due_at > ? AND id != ? LIMIT 1`).bind(t.characterId, t.ruleId, now - rule.cooldownMin * 60_000, t.id).first();
    if (recent) { await skip('同一规则冷却中'); return; }
    const budget = credentials.routes.find((r) => r.role === 'proactive')?.dailyTokenBudget ?? 0;
    const assembled = t.action === 'call' ? null : proactiveAssembly(context, t, now, 'budget-estimate');
    dropped = !!assembled && historyDropped(assembled.result);
    const request = assembled ? proactivePrompt(context, t, now, 'budget-estimate', assembled) : null;
    const estimate = request ? estimateTokens(JSON.stringify(request.messages)) + (request.maxTokens ?? 600) : 0;
    if (!await reserve(env, lease, zonedDateKey(now, context.environment.timezone), estimate, budget, now)) {
      await skip('主动消息每日 token 预算已用完');
      return;
    }
    const message = await generate(context, credentials, t, now);
    used = message.meta.tokens ?? 0;
    // Re-read after the model call: a user may disable the role or start chatting while it runs.
    const latest = await env.DB.prepare('SELECT * FROM contexts WHERE character_id = ?').bind(t.characterId).first<ContextRow>();
    const enabled = await getMeta(env, 'enabled', false);
    if (!enabled || !latest) { await skip('云端主动消息已停止'); return; }
    const current = JSON.parse(latest.data) as ProactiveContext;
    current.apps = context.apps;
    const changed = latest.revision !== row.revision;
    if (changed) {
      if (current.environment.timezone !== context.environment.timezone) throw new Error('生成期间时区有更新，下次检测重新排期');
      const currentGate = gate(current, t, Date.now());
      if (currentGate) { await skip(currentGate); return; }
      // Regenerate from changed context on the next tick; never publish stale generated content.
      throw new Error('生成期间上下文有更新，下次检测重试');
    }
    const fired = { ...t, status: 'fired', messageId: message.id, updatedAt: now };
    // Claim, message insert and final state use the same lease. Retrying Cron can't duplicate an ID.
    const committed = await env.DB.batch([
      env.DB.prepare(`INSERT OR IGNORE INTO messages(id, character_id, touchpoint_id, created_at, data, notification)
        SELECT ?, ?, ?, ?, ?, ? FROM touchpoints WHERE id = ? AND lease = ? AND status = 'planned'
        AND EXISTS (SELECT 1 FROM contexts WHERE character_id = ? AND revision = ?)
        AND EXISTS (SELECT 1 FROM meta WHERE key = 'enabled' AND value = 'true')`)
        .bind(message.id, t.characterId, t.id, now, JSON.stringify(message), JSON.stringify(notificationFor(current, t, message)), t.id, lease, t.characterId, row.revision),
      env.DB.prepare(`UPDATE touchpoints SET status = 'fired', data = ?, lease = NULL, lease_until = 0, last_error = NULL
        WHERE id = ? AND lease = ? AND EXISTS (SELECT 1 FROM messages WHERE id = ?)`)
        .bind(JSON.stringify(fired), t.id, lease, message.id),
    ]);
    if (!committed[1]!.meta.changes) throw new Error('提交前上下文或总开关有更新，下次检测重试');
  } catch (e) {
    // Do not persist provider responses/URLs: they may contain credentials. Details remain in provider logs.
    const reason = [failureReason(e), dropped && '聊天记录一条都没放进去（角色卡、世界书、记忆把主动消息预设的上下文预算占满了）'].filter(Boolean).join(' / ');
    await env.DB.prepare('UPDATE touchpoints SET lease = NULL, lease_until = 0, retry_at = ?, last_error = ? WHERE id = ? AND lease = ?')
      .bind(now + Math.min(30, 5 * 2 ** Math.min(point.attempts, 3)) * 60_000, `生成失败（${reason}），将自动重试`, point.id, lease).run();
  } finally {
    await release(env, lease, used);
  }
  async function skip(reason: string) {
    const t = JSON.parse(claimed!.data) as Touchpoint;
    await env.DB.prepare("UPDATE touchpoints SET status = 'skipped', data = ?, lease = NULL, lease_until = 0 WHERE id = ? AND lease = ?")
      .bind(JSON.stringify({ ...t, status: 'skipped', skipReason: reason, updatedAt: now }), point.id, lease).run();
  }
}

/** 马上发这几条（快捷指令报上来你去玩了）：和每轮检测一样领、写、推；没发出去的下一轮检测接着领 */
export async function fireNow(env: Env, ids: string[], now: number, generate: Generator = generateMessage) {
  const sealed = await env.DB.prepare("SELECT ciphertext, iv FROM secrets WHERE id = 'proactive'").first<{ ciphertext: string; iv: string }>();
  if (!sealed) return;
  const credentials = await unseal<ProactiveCredentials>(env.KEK, sealed);
  for (const id of ids) {
    const row = await env.DB.prepare('SELECT id, data, attempts FROM touchpoints WHERE id = ?').bind(id).first<PointRow>();
    if (!row) continue;
    await fire(env, row, credentials, now, generate);
    await deliverPending(env, now, id);
  }
}

export async function runScheduled(env: Env, now = Date.now(), generate: Generator = generateMessage) {
  await setMeta(env, 'lastCronAt', now);
  try {
    if (!await getMeta(env, 'enabled', false)) return;
    const [rows, sealed, apps] = await Promise.all([
      env.DB.prepare('SELECT * FROM contexts').all<ContextRow>(),
      env.DB.prepare("SELECT ciphertext, iv FROM secrets WHERE id = 'proactive'").first<{ ciphertext: string; iv: string }>(),
      getMeta<AppEvent[]>(env, 'appEvents', []),
    ]);
    if (!sealed) throw new Error('未设置云端主动消息 API');
    const credentials = await unseal<ProactiveCredentials>(env.KEK, sealed);
    // Recover reservations left by an evicted Worker; no global mutex or serial job queue.
    await releaseExpired(env, now);
    const plans = await Promise.allSettled(rows.results.map((row) => planContext(env, row, now, apps)));
    const due = await env.DB.prepare("SELECT id, data, attempts FROM touchpoints WHERE status = 'planned' AND due_at <= ? AND retry_at <= ? AND lease_until <= ?").bind(now, now, now).all<PointRow>();
    const fired = await Promise.allSettled([
      deliverPending(env, now),
      ...due.results.map(async (row) => {
        await fire(env, row, credentials, now, generate);
        // Deliver as soon as this role commits; a slow model must not delay other notifications.
        await deliverPending(env, now, row.id);
      }),
    ]);
    const failed = [...plans, ...fired].filter((r) => r.status === 'rejected');
    if (failed.length) throw new Error(`${failed.length} 个云端任务失败，下一轮继续检测`);
    await setMeta(env, 'lastError', null);
  } catch (e) {
    await setMeta(env, 'lastError', e instanceof Error ? e.message : '云端检测失败');
    throw e;
  }
}
