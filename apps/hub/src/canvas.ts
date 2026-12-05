import { assert, HttpError } from './http.ts';

/**
 * 学业接 Canvas（设计文档 §9.19）：Canvas 的 REST API 不让浏览器跨域直接读，App 经过你自己的 Worker 去读。
 * 只转发 GET、只转发 https 地址里 /api/v1/ 下面的接口；访问令牌只随这一次请求带来，Worker 不存。
 * 分页按 Canvas 的 Link 头：回给 App 下一页的完整地址（next），App 接着要。
 */

export interface CanvasPage {
  status: number;
  data: unknown;
  next: string | null;
}

/** Link 头里 rel="next" 的那一个 */
function nextLink(link: string | null): string | null {
  for (const part of (link ?? '').split(',')) {
    const m = /<([^>]+)>\s*;\s*rel="?next"?/i.exec(part);
    if (m) return m[1] ?? null;
  }
  return null;
}

export async function canvasGet(input: { url?: unknown; token?: unknown }): Promise<CanvasPage> {
  const raw = typeof input.url === 'string' ? input.url.trim() : '';
  const token = typeof input.token === 'string' ? input.token.trim() : '';
  assert(raw, '缺少 url');
  assert(token, '缺少 Canvas 的访问令牌');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, 'url 不对');
  }
  assert(url.protocol === 'https:', 'Canvas 的地址要是 https');
  assert(url.pathname.startsWith('/api/v1/'), '只转发 Canvas 的 /api/v1/ 接口');
  let res: Response;
  try {
    res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, redirect: 'follow', signal: AbortSignal.timeout(25_000) });
  } catch (e) {
    throw new HttpError(502, `连不上 Canvas：${e instanceof Error ? e.message : String(e)}`);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // 学校的登录页、维护页这类不是 JSON：原样截一段回去，App 报错里能看到
    data = { error: text.slice(0, 300) };
  }
  // 下一页只给同一个 Canvas 的
  const next = nextLink(res.headers.get('Link'));
  return { status: res.status, data, next: next && new URL(next).host === url.host ? next : null };
}
