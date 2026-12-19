import { abortError, AiError, defaultTransport, type Transport } from '@app/ai';
import { RELAY_HEADERS, RELAY_MARK, type RelayNotice } from '@app/shared';
import { useHubStore } from '@/stores/hub';
import { useMessageSettingsStore } from '@/stores/messageSettings';

/**
 * 切到后台也接着回复（我的 → 消息设置；Hub 那边见 apps/hub/src/replyRelay.ts）。
 *
 * iOS 把切到后台的网页挂起，正在流的回复连接被系统掐断，回复就停了。连着云端 Hub 时，她的回复改由 Hub 去要：
 * Hub 的 Durable Object 边收边存，App 断开了它也接着收。这里的发送函数和 fetch 一样，回来的流会自己接上——
 * 连接断了（或者从后台回来），等页面回到前台，带着已经收到的字节数找 Hub 接着读，上面各家协议的解析代码看到的是一条完整的流。
 * 切到后台时告诉 Hub 一声，这时写完了 Hub 发通知；点停止时让 Hub 也停下。
 *
 * 只有 generate() 登记过的请求（一条回复：主回复、副对话、流式失败改发的普通请求）走这里，别的照旧直连。
 */

export interface ReplyJobOptions {
  /** 写完时 App 在后台，Hub 发的通知 */
  notice: RelayNotice | null;
  /** 开了一个云端任务（记在消息上，App 被系统关掉以后重新打开时取回） */
  onJob?(id: string): void;
}

const registered = new WeakMap<AbortSignal, ReplyJobOptions>();

/** generate() 登记：用这个取消信号的请求是她的一条回复，切到后台也要接着收 */
export function keepReplying(signal: AbortSignal, opts: ReplyJobOptions) {
  registered.set(signal, opts);
}

/** 进行中的云端任务：切到后台时告诉 Hub */
const active = new Set<string>();

let watching = false;
function watchVisibility() {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    for (const id of active) void jobCall('POST', `/v1/relay/job/away?id=${id}`, true);
  });
}

function jobCall(method: string, path: string, keepalive = false): Promise<Response | null> {
  const ep = useHubStore().endpoint(path);
  if (!ep) return Promise.resolve(null);
  return fetch(ep.url, { method, headers: ep.headers, keepalive, cache: 'no-store' }).catch(() => null);
}

/** Hub 到不了的地址（本机、局域网）：照旧直连 */
function privateHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  // IPv6：本机、局域网（fc00::/7）、链路本地
  if (h.includes(':')) return h === '::1' || /^f[cd][0-9a-f]{0,2}:/.test(h) || /^fe[89ab][0-9a-f]?:/.test(h);
  return h === 'localhost' || h.endsWith('.local') || h.endsWith('.localhost') || h.endsWith('.lan') || h.endsWith('.internal')
    || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || /^169\.254\./.test(h) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h);
}

/** 现在能不能交给 Hub 接着要：设置开着、连着支持的 Hub、地址是 Hub 到得了的 https */
export function replyRelayReady(): boolean {
  const hub = useHubStore();
  return useMessageSettingsStore().settings.backgroundReply && hub.connected && hub.supportsReplyRelay;
}

function relayable(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !privateHost(u.hostname);
  } catch {
    return false;
  }
}

/**
 * 给 API 的发送函数套一层：登记过的回复请求、现在能交给 Hub 时走 Hub 的云端任务，别的交给原来的（直连或经 Hub 转发）
 */
export function withReplyRelay(base: Transport | undefined): Transport {
  return (url, init) => {
    const opts = init.signal ? registered.get(init.signal) : undefined;
    if (opts && replyRelayReady() && relayable(url)) return relayJob(url, init, opts);
    return (base ?? defaultTransport)(url, init);
  };
}

/** 等页面回到前台（在后台时连不上，也不该一直重试） */
function visible(signal: AbortSignal): Promise<void> {
  if (document.visibilityState === 'visible') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', done);
      signal.removeEventListener('abort', stop);
      resolve();
    };
    const stop = () => {
      document.removeEventListener('visibilitychange', done);
      reject(abortError());
    };
    document.addEventListener('visibilitychange', done);
    signal.addEventListener('abort', stop, { once: true });
  });
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    const stop = () => {
      clearTimeout(t);
      reject(abortError());
    };
    signal.addEventListener('abort', stop, { once: true });
  });
}

async function hubError(res: Response): Promise<AiError> {
  const body = await res.json().catch(() => null) as { error?: string } | null;
  const reason = body?.error || `Worker HTTP ${res.status}`;
  return new AiError('network', `云端 Hub 接着取回复失败：${reason}`, { status: res.status, retryable: true });
}

/** 从第 from 个字节接着读云端任务 id；连不上时等一会儿再试（在后台时先等回到前台），最多试 tries 次 */
function reopener(id: string, ctrl: AbortController): (from: number, tries?: number) => Promise<Response> {
  return async (from: number, tries = 6): Promise<Response> => {
    let last: unknown;
    for (let attempt = 0; attempt < tries; attempt++) {
      if (attempt) await sleep(Math.min(8000, 1000 * 2 ** (attempt - 1)), ctrl.signal);
      await visible(ctrl.signal);
      const ep = useHubStore().endpoint(`/v1/relay/job?id=${id}&from=${from}`);
      if (!ep) throw new AiError('network', '云端 Hub 断开了，取不回这条回复');
      try {
        const res = await fetch(ep.url, { headers: ep.headers, signal: ctrl.signal, cache: 'no-store' });
        if (res.headers.has(RELAY_MARK)) return res;
        throw await hubError(res);
      } catch (e) {
        if (ctrl.signal.aborted) throw abortError();
        // Hub 明确说取不回（过期、中途断了）：不用再试
        if (e instanceof AiError) throw e;
        last = e;
      }
    }
    throw new AiError('network', `云端 Hub 连不上，取不回这条回复（${last instanceof Error ? last.message : String(last)}）`, { retryable: true, cause: last });
  };
}

async function relayJob(url: string, init: RequestInit, opts: ReplyJobOptions): Promise<Response> {
  const hub = useHubStore();
  const start = hub.endpoint('/v1/relay');
  if (!start) return defaultTransport(url, init);
  watchVisibility();
  const id = crypto.randomUUID();
  const outer = init.signal;
  // 自己的取消信号：请求取消（点了停止、删了消息）时也要关掉这边的连接
  const ctrl = new AbortController();
  let finished = false;
  const finish = (cancelled: boolean) => {
    if (finished) return;
    finished = true;
    active.delete(id);
    outer?.removeEventListener('abort', onAbort);
    if (cancelled) void jobCall('DELETE', `/v1/relay/job?id=${id}`);
  };
  const onAbort = () => {
    ctrl.abort();
    finish(true);
  };
  if (outer?.aborted) throw abortError();
  outer?.addEventListener('abort', onAbort, { once: true });

  const forwarded = Object.fromEntries(new Headers(init.headers).entries());
  const headers: Record<string, string> = {
    ...start.headers,
    [RELAY_HEADERS.url]: url,
    [RELAY_HEADERS.method]: init.method ?? 'GET',
    [RELAY_HEADERS.headers]: encodeURIComponent(JSON.stringify(forwarded)),
    [RELAY_HEADERS.job]: id,
  };
  if (opts.notice) headers[RELAY_HEADERS.notice] = encodeURIComponent(JSON.stringify(opts.notice));
  active.add(id);
  opts.onJob?.(id);

  const reopen = reopener(id, ctrl);

  let first: Response;
  try {
    first = await fetch(start.url, { method: 'POST', headers, body: init.body, signal: ctrl.signal, cache: 'no-store' });
  } catch (e) {
    if (ctrl.signal.aborted) throw abortError();
    // 刚发出去就被挂起、连接断了：Hub 可能已经开始要了，回到前台去取一次；Hub 没收到（找不到这个任务）、真断网了就照原样报错
    try {
      first = await reopen(0, 2);
    } catch (again) {
      finish(false);
      if (isAbortLike(again)) throw again;
      throw e;
    }
  }
  if (!first.headers.has(RELAY_MARK)) {
    finish(false);
    if (first.status === 404 || first.status === 501) throw new AiError('network', '云端 Hub 是旧版，不能在后台接着回复：部署最新 main 的 Hub，或者在"我的 → 消息设置"里关掉"切到后台接着回复"');
    throw await hubError(first);
  }
  if (!first.body) {
    finish(false);
    return first;
  }

  return follow(first as Response & { body: ReadableStream<Uint8Array> }, reopen, ctrl, finish);
}

/**
 * 取回一个云端任务的回复（App 被系统关掉时还没收完的，重新打开后用）：Hub 那边还在写就接着流，写完了就一次给全。
 * 找不到（过期、Hub 没收到）时报错
 */
export async function resumeReply(id: string, signal?: AbortSignal): Promise<Response> {
  const ctrl = new AbortController();
  signal?.addEventListener('abort', () => ctrl.abort(), { once: true });
  const reopen = reopener(id, ctrl);
  const first = await reopen(0);
  if (!first.body) return first;
  return follow(first as Response & { body: ReadableStream<Uint8Array> }, reopen, ctrl, () => undefined);
}

/**
 * 把云端任务的回应包成一条完整的流：连接断了（或者从后台回来）就从断点接着读；
 * 每段流结束都再问一次，接着读的一段一个字节都没有才算写完（中途断过的话这时拿到原因）
 */
function follow(first: Response & { body: ReadableStream<Uint8Array> }, reopen: (from: number, tries?: number) => Promise<Response>, ctrl: AbortController, finish: (cancelled: boolean) => void): Response {
  let offset = 0;
  let reader = first.body.getReader();
  /** 现在读的这一段是从断点接着读的（不是开始时那条流） */
  let continuation = false;
  /** 这一段收到了多少字节 */
  let segment = 0;
  /** 从后台回来时自己掐掉的连接：按"断了"处理，不当成写完 */
  let forced = false;
  // 从后台回来：连接可能已经死了却没报错，掐掉它，从断点重新接上（Hub 也就知道 App 回来了，写完不发通知）
  let wasHidden = false;
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') wasHidden = true;
    else if (wasHidden) {
      wasHidden = false;
      forced = true;
      void reader.cancel().catch(() => undefined);
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  const cleanup = (cancelled: boolean) => {
    document.removeEventListener('visibilitychange', onVisibility);
    finish(cancelled);
  };

  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        let result: ReadableStreamReadResult<Uint8Array> | null = null;
        try {
          result = await reader.read();
        } catch {
          // 连接断了（切到后台被系统掐断、网络换了）：下面从断点接着读
        }
        if (ctrl.signal.aborted) {
          cleanup(true);
          controller.error(abortError());
          return;
        }
        const broken = !result || forced;
        forced = false;
        if (result && !result.done && !broken) {
          if (!result.value?.byteLength) continue;
          offset += result.value.byteLength;
          segment += result.value.byteLength;
          controller.enqueue(result.value);
          return;
        }
        // 接着读的一段正常结束、一个字节都没有：Hub 那边写完了
        if (!broken && continuation && segment === 0) {
          cleanup(false);
          controller.close();
          return;
        }
        // 这一段结束了（正常结束也再问一次：中途断过的话 Hub 这时告诉原因）
        try {
          const next = await reopen(offset);
          if (!next.body) throw new AiError('network', '云端 Hub 回的内容是空的');
          reader = next.body.getReader();
          continuation = true;
          segment = 0;
          // 刚换上的新连接：等着重连时回到前台记下的"掐掉"是给旧连接的
          forced = false;
        } catch (e) {
          const cancelled = ctrl.signal.aborted || isAbortLike(e);
          cleanup(cancelled);
          controller.error(cancelled ? abortError() : e);
          return;
        }
      }
    },
    cancel() {
      ctrl.abort();
      cleanup(true);
    },
  });
  return new Response(body, { status: first.status, statusText: first.statusText, headers: first.headers });
}

function isAbortLike(e: unknown): boolean {
  return (e instanceof AiError && e.code === 'aborted') || (!!e && typeof e === 'object' && (e as { name?: unknown }).name === 'AbortError');
}
