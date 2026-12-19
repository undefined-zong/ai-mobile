import { relayHosts } from '@app/ai';
import { RELAY_HEADERS, RELAY_JOB_PATTERN, RELAY_MARK, type RelayNotice } from '@app/shared';
import type { Env } from './env.ts';
import { assert, HttpError, json } from './http.ts';

/** 能转发到哪些主机：不让浏览器直连的渠道的默认地址，加上 wrangler.jsonc 里 RELAY_HOSTS 填的（逗号隔开） */
function allowedHosts(env: Env): Set<string> {
  const extra = (env.RELAY_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return new Set([...relayHosts(), ...extra]);
}

/** 一个要转发的请求：目标地址、方法、要带过去的请求头（含 Key，只随这次请求经过，不存） */
export interface RelayTarget {
  url: URL;
  method: string;
  headers: Record<string, string>;
}

/**
 * 从 App 发来的转发请求里读出目标。anyHost：切到后台也接着回复的请求（对话的 API 是你自己填的，哪家都有），
 * 不按白名单限主机，只要是 https；这种请求要先登录 Hub 才发得进来
 */
function relayTarget(request: Request, env: Env, anyHost: boolean): RelayTarget {
  let target: URL;
  try {
    target = new URL(request.headers.get(RELAY_HEADERS.url) ?? '');
  } catch {
    throw new HttpError(400, '转发地址不对');
  }
  assert(target.protocol === 'https:' && !target.username && !target.password, '只转发 https 地址');
  if (!anyHost) {
    const allowed = allowedHosts(env);
    if (!allowed.has(target.host.toLowerCase())) {
      throw new HttpError(403, `Hub 不转发 ${target.host}：现在只转发 ${[...allowed].join('、') || '（没有）'}，要加就写进 wrangler.jsonc 的 RELAY_HOSTS 再部署`);
    }
  }
  const method = (request.headers.get(RELAY_HEADERS.method) || 'POST').toUpperCase();
  assert(/^(GET|POST|PUT|PATCH|DELETE)$/.test(method), '转发的请求方法不对');
  let forwarded: Record<string, string> = {};
  const packed = request.headers.get(RELAY_HEADERS.headers);
  if (packed) {
    try {
      forwarded = JSON.parse(decodeURIComponent(packed)) as Record<string, string>;
    } catch {
      throw new HttpError(400, '转发的请求头不对');
    }
    assert(forwarded && typeof forwarded === 'object' && !Array.isArray(forwarded) && Object.values(forwarded).every((v) => typeof v === 'string'), '转发的请求头不对');
  }
  // 请求体是 FormData 之类时，浏览器把带 boundary 的类型写在外层请求上
  const type = request.headers.get('Content-Type');
  if (type && !Object.keys(forwarded).some((k) => k.toLowerCase() === 'content-type')) forwarded['Content-Type'] = type;
  return { url: target, method, headers: forwarded };
}

/**
 * POST /v1/relay：把 App 的请求原样转给不让浏览器直连的服务，回应原样带回去（流式也照样流）。
 * 只转发 allowedHosts 里的 https 主机，不是开放代理；Key 只随这次请求经过，Hub 不存。
 * 带 X-Relay-Job 的（切到后台也接着回复）交给 Durable Object，见 relayJob
 */
export async function relay(request: Request, env: Env): Promise<Response> {
  const { url: target, method, headers } = relayTarget(request, env, false);
  let res: Response;
  try {
    res = await fetch(target, { method, headers, body: method === 'GET' ? undefined : await request.arrayBuffer() });
  } catch (e) {
    throw new HttpError(502, `Hub 连不上 ${target.host}：${e instanceof Error ? e.message : String(e)}`);
  }
  const back = new Headers({ 'Cache-Control': 'no-store', [RELAY_MARK]: '1' });
  const contentType = res.headers.get('Content-Type');
  if (contentType) back.set('Content-Type', contentType);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: back });
}

/** 给 Durable Object 的内部请求头（Worker 检查过目标以后才交过去） */
export const JOB_HEADERS = { target: 'X-Job-Target', notice: 'X-Job-Notice' } as const;

function jobStub(env: Env, deviceId: string, id: string | null): DurableObjectStub {
  if (!env.REPLY_RELAY) throw new HttpError(501, '云端 Hub 没绑 REPLY_RELAY：部署最新 main 的 Hub（wrangler.jsonc 里已经写好）');
  assert(id && RELAY_JOB_PATTERN.test(id), '任务号不对');
  // 按设备分开：别的设备猜到任务号也读不到
  return env.REPLY_RELAY.get(env.REPLY_RELAY.idFromName(`${deviceId}:${id}`));
}

/** Durable Object 的回应头改不了，外层还要加 CORS 头：换一个能改的 */
async function mutable(res: Promise<Response>): Promise<Response> {
  const r = await res;
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: new Headers(r.headers) });
}

function readNotice(request: Request): RelayNotice | null {
  const packed = request.headers.get(RELAY_HEADERS.notice);
  if (!packed) return null;
  let n: RelayNotice;
  try {
    n = JSON.parse(decodeURIComponent(packed)) as RelayNotice;
  } catch {
    throw new HttpError(400, '通知内容不对');
  }
  assert(n && typeof n.title === 'string' && typeof n.body === 'string' && typeof n.tag === 'string' && typeof n.route === 'string', '通知内容不对');
  return { title: n.title.slice(0, 80), body: n.body.slice(0, 200), tag: n.tag.slice(0, 120), route: n.route.slice(0, 300), full: n.full === true };
}

/**
 * 切到后台也接着回复（/v1/relay 带 X-Relay-Job，和 /v1/relay/job/*）：
 * - POST /v1/relay：开始。Durable Object 去要回复，边收边存，App 连着时照样流给它；
 * - GET /v1/relay/job?id=&from=：从第 from 个字节接着读（连接断了、回到前台）；
 * - POST /v1/relay/job/away?id=：App 切到后台了（这时写完就发通知）；
 * - DELETE /v1/relay/job?id=：停止（点了停止、删了消息）。
 */
export async function relayJob(request: Request, env: Env, url: URL, deviceId: string): Promise<Response> {
  if (url.pathname === '/v1/relay') {
    const stub = jobStub(env, deviceId, request.headers.get(RELAY_HEADERS.job));
    const target = relayTarget(request, env, true);
    const notice = readNotice(request);
    const headers: Record<string, string> = { [JOB_HEADERS.target]: encodeURIComponent(JSON.stringify({ url: target.url.href, method: target.method, headers: target.headers })) };
    if (notice) headers[JOB_HEADERS.notice] = encodeURIComponent(JSON.stringify(notice));
    return mutable(stub.fetch('https://reply-relay/start', { method: 'POST', headers, body: target.method === 'GET' ? undefined : request.body }));
  }
  const stub = jobStub(env, deviceId, url.searchParams.get('id'));
  if (url.pathname === '/v1/relay/job' && request.method === 'GET') {
    const from = Number(url.searchParams.get('from') ?? '0');
    assert(Number.isSafeInteger(from) && from >= 0, 'from 不对');
    return mutable(stub.fetch(`https://reply-relay/read?from=${from}`));
  }
  if (url.pathname === '/v1/relay/job/away' && request.method === 'POST') return mutable(stub.fetch('https://reply-relay/away', { method: 'POST' }));
  if (url.pathname === '/v1/relay/job' && request.method === 'DELETE') return mutable(stub.fetch('https://reply-relay/cancel', { method: 'POST' }));
  return json({ error: '接口不存在' }, 404);
}
