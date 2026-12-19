import { DurableObject } from 'cloudflare:workers';
import { readAIStream } from '@app/ai';
import { parseControlTags, RELAY_MARK, type HubNotification, type RelayNotice } from '@app/shared';
import type { Env } from './env.ts';
import { sendChannel, type Channel } from './push.ts';
import { JOB_HEADERS, type RelayTarget } from './relay.ts';

/** 回复在云端最多留多久：App 被系统关掉、隔很久才打开也取得回来 */
const KEEP_MS = 24 * 3_600_000;
/** App 读到结尾以后再留一会儿：最后一下正好断了还能再读一遍 */
const AFTER_READ_MS = 10 * 60_000;
/** 攒这么久写一次存储（一个字一行太费写入次数） */
const FLUSH_MS = 1500;
/** 一次回复最多存这么多字节 */
const MAX_BYTES = 16 * 1024 * 1024;
/** 接着读时一次最多给这么多字节 */
const SLICE_BYTES = 256 * 1024;

interface JobRow extends Record<string, SqlStorageValue> {
  status: number;
  status_text: string;
  content_type: string;
  done: number;
  error: string | null;
  away: number;
  notice: string | null;
}

interface JobState {
  /** 服务商回应的状态码；0 = 还没收到回应头 */
  status: number;
  statusText: string;
  contentType: string;
  done: boolean;
  /** 中途断了的原因（服务商连接断开、超出大小、被停止） */
  error: string | null;
  /** App 在后台：写完时发通知 */
  away: boolean;
  notice: RelayNotice | null;
}

const errorJson = (message: string, status: number) =>
  Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * 切到后台也接着回复：一次回复一个 Durable Object（按设备 + App 给的任务号取）。
 * 它向服务商要回复，收到的字节按顺序存起来（内存里一份，每隔一会儿写进自己的 SQLite），App 连着时一边收一边流给它。
 * iOS 把切到后台的网页挂起、连接断掉以后，它还在等服务商的 I/O，不会被回收（最多 15 分钟），照样收完；
 * App 回到前台带着已经收到的字节数来接着读，正文从断开的地方接上。写完时 App 在后台就发一条通知。
 * 存的只有回应（回复本身），不存请求和 Key；24 小时后（读完了是 10 分钟后）删掉。
 */
export class ReplyRelay extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private state: JobState | null = null;
  /** 从头开始的全部字节（本实例自己收的，或者从存储读回来的） */
  private chunks: Uint8Array[] = [];
  private size = 0;
  private loaded = false;
  /** 还没写进存储的 */
  private unflushed: Uint8Array[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private upstream: AbortController | null = null;
  private waiters = new Set<() => void>();
  /** 正连着读的 App 连接数 */
  private readers = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS job(id INTEGER PRIMARY KEY CHECK (id = 1), status INTEGER NOT NULL, status_text TEXT NOT NULL,
      content_type TEXT NOT NULL, done INTEGER NOT NULL, error TEXT, away INTEGER NOT NULL, notice TEXT)`);
    this.sql.exec('CREATE TABLE IF NOT EXISTS chunks(seq INTEGER PRIMARY KEY AUTOINCREMENT, data BLOB NOT NULL)');
    const row = this.sql.exec<JobRow>('SELECT * FROM job WHERE id = 1').toArray()[0];
    if (row) {
      this.state = {
        status: row.status, statusText: row.status_text, contentType: row.content_type, done: !!row.done, error: row.error, away: !!row.away,
        notice: row.notice ? JSON.parse(row.notice) as RelayNotice : null,
      };
      // 上一个实例收到一半就没了（不该发生：等着服务商时不会被回收）：这次回复接不上了
      if (!this.state.done) this.finish('云端这次回复中途断了，重新生成试试');
    }
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/start') return this.start(request);
    if (url.pathname === '/read') return this.read(Number(url.searchParams.get('from') ?? '0'));
    if (url.pathname === '/away') {
      if (this.state && !this.state.away) {
        this.state.away = true;
        this.save();
      }
      return Response.json({ ok: true, done: !!this.state?.done });
    }
    if (url.pathname === '/cancel') {
      this.upstream?.abort();
      await this.clear();
      return Response.json({ ok: true });
    }
    return errorJson('接口不存在', 404);
  }

  override async alarm(): Promise<void> {
    this.upstream?.abort();
    await this.clear();
  }

  private async start(request: Request): Promise<Response> {
    if (this.state) return errorJson('这个任务号已经用过了', 409);
    const target = JSON.parse(decodeURIComponent(request.headers.get(JOB_HEADERS.target) ?? '')) as { url: string; method: string; headers: RelayTarget['headers'] };
    const packedNotice = request.headers.get(JOB_HEADERS.notice);
    const notice = packedNotice ? JSON.parse(decodeURIComponent(packedNotice)) as RelayNotice : null;
    this.state = { status: 0, statusText: '', contentType: '', done: false, error: null, away: false, notice };
    this.loaded = true;
    this.save();
    await this.ctx.storage.setAlarm(Date.now() + KEEP_MS);
    const upstream = new AbortController();
    this.upstream = upstream;
    let res: Response;
    try {
      const body = target.method === 'GET' ? undefined : await request.arrayBuffer();
      res = await fetch(target.url, { method: target.method, headers: target.headers, body, signal: upstream.signal });
    } catch (e) {
      const host = new URL(target.url).host;
      await this.clear();
      return errorJson(`Hub 连不上 ${host}：${e instanceof Error ? e.message : String(e)}`, 502);
    }
    if (!this.state) return errorJson('已经停止了', 499);
    this.state.status = res.status;
    this.state.statusText = res.statusText;
    this.state.contentType = res.headers.get('Content-Type') ?? '';
    this.save();
    this.wake();
    // 收回应不挂在这个请求上：App 的连接断了它也接着收
    const pump = this.pump(res, upstream);
    this.ctx.waitUntil(pump);
    return this.read(0);
  }

  private async pump(res: Response, upstream: AbortController) {
    let error: string | null = null;
    try {
      if (res.body) {
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value?.byteLength) continue;
          if (this.size + value.byteLength > MAX_BYTES) {
            upstream.abort();
            error = '回复太长，云端存不下';
            break;
          }
          this.append(value);
        }
      }
    } catch (e) {
      if (!upstream.signal.aborted) error = `和服务商的连接断了：${e instanceof Error ? e.message : String(e)}`;
    }
    if (this.upstream !== upstream || !this.state) return;
    this.upstream = null;
    this.finish(error);
    if (this.state.notice && (this.state.away || this.readers === 0) && this.state.status >= 200 && this.state.status < 300 && !error) {
      await this.notify(this.state.notice).catch(() => undefined);
    }
  }

  private append(value: Uint8Array) {
    this.chunks.push(value);
    this.unflushed.push(value);
    this.size += value.byteLength;
    this.wake();
    this.flushTimer ??= setTimeout(() => this.flush(), FLUSH_MS);
  }

  private flush() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    if (!this.unflushed.length) return;
    const blob = concat(this.unflushed);
    this.unflushed = [];
    this.sql.exec('INSERT INTO chunks(data) VALUES (?)', blob.buffer);
  }

  private finish(error: string | null) {
    if (!this.state) return;
    this.flush();
    this.state.done = true;
    this.state.error = error;
    this.save();
    this.wake();
  }

  private save() {
    const s = this.state;
    if (!s) return;
    this.sql.exec(`INSERT INTO job(id, status, status_text, content_type, done, error, away, notice) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET status = excluded.status, status_text = excluded.status_text, content_type = excluded.content_type,
      done = excluded.done, error = excluded.error, away = excluded.away, notice = excluded.notice`,
    s.status, s.statusText, s.contentType, s.done ? 1 : 0, s.error, s.away ? 1 : 0, s.notice ? JSON.stringify(s.notice) : null);
  }

  private async clear() {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.state = null;
    this.chunks = [];
    this.unflushed = [];
    this.size = 0;
    this.loaded = false;
    this.upstream = null;
    this.wake();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private wake() {
    const list = [...this.waiters];
    this.waiters.clear();
    for (const w of list) w();
  }

  private wait(): Promise<void> {
    return new Promise((resolve) => this.waiters.add(resolve));
  }

  /** 从存储读回全部字节（实例换过了） */
  private load() {
    if (this.loaded) return;
    this.loaded = true;
    this.chunks = this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM chunks ORDER BY seq').toArray().map((r) => new Uint8Array(r.data));
    this.size = this.chunks.reduce((n, c) => n + c.byteLength, 0);
  }

  /** 第 from 个字节以后现在有的字节（最多 SLICE_BYTES） */
  private bytesFrom(from: number): Uint8Array {
    const out: Uint8Array[] = [];
    let pos = 0;
    let taken = 0;
    for (const c of this.chunks) {
      const end = pos + c.byteLength;
      if (end > from) {
        const part = pos >= from ? c : c.subarray(from - pos);
        const room = SLICE_BYTES - taken;
        out.push(part.byteLength > room ? part.subarray(0, room) : part);
        taken += Math.min(part.byteLength, room);
        if (taken >= SLICE_BYTES) break;
      }
      pos = end;
    }
    return out.length === 1 ? out[0] as Uint8Array : concat(out);
  }

  private async read(from: number): Promise<Response> {
    if (!this.state) return errorJson('这次回复在云端找不到了（过期了或者被停止了）', 404);
    if (this.state.away) {
      this.state.away = false;
      this.save();
    }
    this.load();
    // 还没收到服务商的回应头（App 刚发出去就被挂起了）：等它
    while (this.state && !this.state.status && !this.state.done) await this.wait();
    const s = this.state;
    if (!s) return errorJson('已经停止了', 499);
    if (!s.status) return errorJson(s.error ?? '云端没收到服务商的回应', 502);
    if (from > this.size) return errorJson('接着读的位置不对', 416);
    // 读的位置就在结尾、中途断过：把原因告诉 App（App 读完一个流都会再问一次，不然它当成写完了）
    if (from === this.size && s.done && s.error) return errorJson(s.error, 502);
    let offset = from;
    this.readers++;
    let counted = true;
    const leave = () => {
      if (!counted) return;
      counted = false;
      this.readers--;
    };
    const stream = new ReadableStream<Uint8Array>({
      pull: async (controller) => {
        for (;;) {
          // 被停止了（App 自己点的停止、过期删了）
          if (!this.state) {
            leave();
            controller.close();
            return;
          }
          if (offset < this.size) {
            const bytes = this.bytesFrom(offset);
            offset += bytes.byteLength;
            controller.enqueue(bytes);
            return;
          }
          if (this.state.done) {
            leave();
            // 正常结束这个流（流出错时有的客户端会一直等着）；中途断过的话，App 读完再来问一次（from 在结尾）时拿到原因
            controller.close();
            // App 读到结尾了：不用留 24 小时
            if (!this.state.error) void this.ctx.storage.setAlarm(Date.now() + AFTER_READ_MS);
            return;
          }
          await this.wait();
        }
      },
      cancel: () => leave(),
    });
    const headers = new Headers({ 'Cache-Control': 'no-store', [RELAY_MARK]: '1' });
    if (s.contentType) headers.set('Content-Type', s.contentType);
    return new Response(stream, { status: s.status, statusText: s.statusText, headers });
  }

  /** App 在后台时写完了：发通知（通知预览选了"显示内容"时带上正文的开头） */
  private async notify(notice: RelayNotice) {
    let body = notice.body;
    if (notice.full) {
      this.load();
      try {
        const parsed = await readAIStream(new Response(concat(this.chunks)));
        const visible = parseControlTags(parsed.text).visible.replace(/\s+/g, ' ').trim();
        if (visible) body = visible.slice(0, 500);
      } catch {
        // 解析不了就用不带正文的那句
      }
    }
    const notification: HubNotification = { title: notice.title, body, tag: notice.tag, route: notice.route };
    const channels = await this.env.DB.prepare('SELECT * FROM push_channels').all<Channel>();
    await Promise.allSettled(channels.results.map((ch) => sendChannel(this.env, ch, notification)));
  }
}

function concat(list: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(list.reduce((n, c) => n + c.byteLength, 0));
  let pos = 0;
  for (const c of list) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}
