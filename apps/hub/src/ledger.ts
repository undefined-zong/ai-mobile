import { AgentSystem, AiError, buildLedgerMessages, ledgerInput, samplerRequest } from '@app/ai';
import { dueLedgerDates, estimateTokens, ledgerId, ledgerTotal, parseLedgerDraft, shiftDate, type LedgerContext, type LedgerEntry, type ProactiveCredentials, type SocialDay } from '@app/shared';
import { unseal } from './crypto.ts';
import type { Env } from './env.ts';
import { release, releaseExpired, reserve, setMeta } from './scheduler.ts';
import { todayOf } from './social.ts';

/**
 * 记账（「经济」的 API 和"经济 · 记账"预设）：开了自动记账的角色每晚 21:00（按上传的时区）记当天的账，PWA 关着也记。
 * - 材料：手机上传的角色卡、Ta的经济和最近的经济情况、共同存钱罐、今天的节律（云端排过今天的以云端为准）、今天和你、最近几天的账；
 *   手机上传之后云端又记过的也带上；
 * - 每个角色、每一天单独领取（租约），重叠的 Cron 不会重复记；失败在后面的 Cron 里重试，过了补记窗口（第二天中午）的不补；
 * - 不发通知（打开 App 时拉回去）。
 */

interface ContextRow { character_id: string; revision: number; data: string; updated_at: number }
const LEASE_MS = 180_000;

export function ledgerRequest(context: LedgerContext, now: number, date: string, day: SocialDay | null) {
  if (!context.preset) throw new Error('没有记账预设');
  return { messages: buildLedgerMessages(ledgerInput(context, now, date, day), context.preset), ...samplerRequest(context.preset.sampler) };
}

export async function generateLedger(context: LedgerContext, credentials: ProactiveCredentials, date: string, now: number, day: SocialDay | null): Promise<{ entry: LedgerEntry; tokens: number }> {
  const system = new AgentSystem({ config: { routes: () => credentials.routes.map((r) => ({ ...r, dailyTokenBudget: 0 })), keyOf: (k) => credentials.keys[k] || null, textObfuscation: () => credentials.textObfuscation }, outputFilters: credentials.outputFilters, lines: credentials.lines ?? {} });
  const { value, result } = await system.json('economy', ledgerRequest(context, now, date, day), parseLedgerDraft, { signal: AbortSignal.timeout(150_000) });
  const entry: LedgerEntry = {
    id: ledgerId(context.character.id, date), characterId: context.character.id, date, unit: context.unit,
    items: value.items, income: value.income, save: value.save, total: ledgerTotal(value.items), note: value.note,
    source: 'hub', model: result.model, createdAt: now, updatedAt: now,
  };
  return { entry, tokens: system.usedToday('economy') };
}

export type LedgerGenerator = typeof generateLedger;

async function recordOne(env: Env, row: ContextRow, date: string, dueAt: number, credentials: ProactiveCredentials, now: number, generate: LedgerGenerator) {
  const context = JSON.parse(row.data) as LedgerContext;
  const id = row.character_id;
  const lease = crypto.randomUUID();
  const claim = await env.DB.prepare(`INSERT INTO ledger_entries(character_id, date, due_at, lease, lease_until, attempts)
    SELECT ?, ?, ?, ?, ?, 1 WHERE EXISTS (
      SELECT 1 FROM ledger_contexts c WHERE c.character_id = ? AND c.revision = ?
      AND NOT EXISTS (SELECT 1 FROM sync_records r WHERE r.kind = 'characters' AND r.parent = '' AND r.id = c.character_id AND r.deleted = 1)
    ) ON CONFLICT(character_id, date) DO UPDATE SET
      due_at = excluded.due_at, lease = excluded.lease, lease_until = excluded.lease_until, attempts = ledger_entries.attempts + 1
    WHERE ledger_entries.data IS NULL AND ledger_entries.lease_until <= ? AND ledger_entries.retry_at <= ? RETURNING attempts`)
    .bind(id, date, dueAt, lease, now + LEASE_MS, id, row.revision, now, now).first<{ attempts: number }>();
  if (!claim) return;
  let used = 0;
  try {
    const [day, later] = await Promise.all([
      todayOf(env, { character: context.character, timezone: context.timezone, day: context.day }, now),
      // 手机上传之后云端又记过的：手机没来得及拉的那几天也算"最近几天的账"
      env.DB.prepare('SELECT data FROM ledger_entries WHERE character_id = ? AND done_at > ? AND data IS NOT NULL ORDER BY done_at DESC LIMIT 3')
        .bind(id, row.updated_at).all<{ data: string }>(),
    ]);
    const mine = later.results.map((r) => JSON.parse(r.data) as LedgerEntry).reverse()
      .map((e) => `- ${e.date.slice(5)} 花了 ${e.total} ${e.unit}${e.note ? ` "${e.note}"` : ''}`);
    const current: LedgerContext = { ...context, recent: [context.recent, ...mine].filter(Boolean).join('\n') };
    const route = credentials.routes.find((r) => r.role === 'economy');
    const request = ledgerRequest(current, now, date, day);
    const estimate = estimateTokens(JSON.stringify(request.messages)) + (request.maxTokens ?? route?.params?.maxTokens ?? 0);
    if (!await reserve(env, lease, `ledger:${date}`, estimate, route?.dailyTokenBudget ?? 0, now)) throw new AiError('budget', '经济每日 token 预算已用完');
    const result = await generate(current, credentials, date, now, day);
    used = result.tokens;
    const saved = await env.DB.prepare(`UPDATE ledger_entries SET data = ?, lease = NULL, lease_until = 0, retry_at = 0, last_error = NULL, done_at = ?
      WHERE character_id = ? AND date = ? AND lease = ?
      AND EXISTS (SELECT 1 FROM ledger_contexts c WHERE c.character_id = ? AND c.revision = ?
        AND NOT EXISTS (SELECT 1 FROM sync_records r WHERE r.kind = 'characters' AND r.parent = '' AND r.id = c.character_id AND r.deleted = 1))`)
      .bind(JSON.stringify(result.entry), Date.now(), id, date, lease, id, row.revision).run();
    if (!saved.meta.changes) throw new Error('记账期间设置更新');
  } catch (e) {
    const reason = e instanceof AiError ? `${e.code}${e.status ? ` / HTTP ${e.status}` : ''}` : e instanceof Error ? e.name : 'Error';
    await env.DB.prepare('UPDATE ledger_entries SET lease = NULL, lease_until = 0, retry_at = ?, last_error = ? WHERE character_id = ? AND date = ? AND lease = ?')
      .bind(now + Math.min(30, 5 * 2 ** Math.min(claim.attempts - 1, 3)) * 60_000, `记账失败（${reason}），云端将自动重试`, id, date, lease).run();
  } finally {
    await release(env, lease, used);
  }
}

/** 每 5 分钟的 Cron 里跑；和主动消息的总开关无关，手机没开也记 */
export async function runLedgerScheduled(env: Env, now = Date.now(), generate: LedgerGenerator = generateLedger) {
  try {
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM ledger_contexts WHERE character_id IN (
        SELECT id FROM sync_records WHERE kind = 'characters' AND parent = '' AND deleted = 1
      )`),
      env.DB.prepare(`DELETE FROM ledger_entries WHERE data IS NULL AND character_id IN (
        SELECT id FROM sync_records WHERE kind = 'characters' AND parent = '' AND deleted = 1
      )`),
    ]);
    const rows = await env.DB.prepare('SELECT character_id, revision, data, updated_at FROM ledger_contexts').all<ContextRow>();
    if (!rows.results.length) { await setMeta(env, 'lastLedgerError', null); return; }
    const due = rows.results.flatMap((row) => {
      const context = JSON.parse(row.data) as LedgerContext;
      return context.enabled ? dueLedgerDates(now, context.timezone).map((d) => ({ row, ...d })) : [];
    });
    if (due.length) {
      const done = await env.DB.prepare('SELECT character_id, date FROM ledger_entries WHERE data IS NOT NULL AND date >= ?')
        .bind(shiftDate(new Date(now).toISOString().slice(0, 10), -2)).all<{ character_id: string; date: string }>();
      const recorded = new Set(done.results.map((r) => `${r.character_id}\n${r.date}`));
      const todo = due.filter((d) => !recorded.has(`${d.row.character_id}\n${d.date}`));
      if (todo.length) {
        const sealed = await env.DB.prepare("SELECT ciphertext, iv FROM secrets WHERE id = 'economy'").first<{ ciphertext: string; iv: string }>();
        if (!sealed) throw new Error('未设置云端经济 API，请打开 App 同步');
        const credentials = await unseal<ProactiveCredentials>(env.KEK, sealed);
        await releaseExpired(env, now);
        const results = await Promise.allSettled(todo.map((d) => recordOne(env, d.row, d.date, d.dueAt, credentials, now, generate)));
        if (results.some((r) => r.status === 'rejected')) throw new Error('部分记账任务失败，下一轮继续检测');
      }
    }
    await Promise.all([
      env.DB.prepare('DELETE FROM ledger_entries WHERE date < ?').bind(shiftDate(new Date(now).toISOString().slice(0, 10), -14)).run(),
      setMeta(env, 'lastLedgerError', null),
    ]);
  } catch (e) {
    await setMeta(env, 'lastLedgerError', e instanceof Error ? e.message : '云端记账检测失败');
    throw e;
  }
}
