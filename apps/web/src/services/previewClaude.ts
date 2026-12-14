/**
 * 预览页（Claude Artifact，`--mode preview`）连不了外站的模型：
 * 预览时主对话还没设置 API 的话，设成一个 OpenAI 格式的本页地址；
 * 发往这个地址的请求在页面里转给 Artifact 自带的 Claude（sample 能力），回复按 OpenAI 格式交回去。
 * 只搬运消息：system 并进相邻的 user，结尾的 assistant 预填去掉（sample 要求最后一条是 user），不加任何文字。
 * 正式版不调用这里。
 */
import type { FeatureApi } from '@app/shared';
import { useAiStore } from '@/stores/ai';

const BASE = 'https://claude.preview/v1';
const MODEL = 'claude';

interface SampleMessage {
  role: 'user' | 'assistant';
  content: string;
}
type Sample = (input: SampleMessage[], opts?: { signal?: AbortSignal; cache?: boolean }) => Promise<{ text: string; truncated?: boolean }>;
interface ClaudeHost {
  use(name: string): Promise<unknown>;
}

let samplePromise: Promise<Sample | null> | null = null;
function sampleFn(): Promise<Sample | null> {
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (!host?.use) return Promise.resolve(null);
  samplePromise ??= host.use('sample').then((s) => (typeof s === 'function' ? (s as Sample) : null), () => null);
  return samplePromise;
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((p) => (p && typeof p === 'object' && 'text' in p && typeof (p as { text: unknown }).text === 'string' ? (p as { text: string }).text : ''))
    .filter(Boolean)
    .join('\n');
}

function toSample(messages: { role?: string; content?: unknown }[]): SampleMessage[] {
  const out: SampleMessage[] = [];
  for (const m of messages) {
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const text = textOf(m.content);
    if (!text.trim()) continue;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content += `\n\n${text}`;
    else out.push({ role, content: text });
  }
  while (out.length && out[out.length - 1].role === 'assistant') out.pop();
  return out;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function fail(status: number, message: string): Response {
  return json({ error: { message } }, status);
}

async function answer(url: string, init: RequestInit | undefined): Promise<Response> {
  if (/\/models\/?$/.test(url)) return json({ object: 'list', data: [{ id: MODEL, object: 'model' }] });
  if (!/\/chat\/completions\/?$/.test(url)) return fail(404, `预览页只转发对话请求：${url}`);
  const sample = await sampleFn();
  if (!sample) return fail(503, '这个预览页没有接通 Claude');
  let body: { messages?: { role?: string; content?: unknown }[]; stream?: boolean };
  try {
    body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
  } catch {
    return fail(400, '请求体不是 JSON');
  }
  const input = toSample(body.messages ?? []);
  if (!input.length) return fail(400, '没有可以发送的消息');
  let text: string;
  let truncated = false;
  try {
    const r = await sample(input, { signal: init?.signal ?? undefined, cache: false });
    text = r.text;
    truncated = !!r.truncated;
  } catch (e) {
    if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const err = e as { code?: string; message?: string };
    const status = err.code === 'rate_limited' ? 429 : err.code === 'not_granted' ? 403 : 502;
    return fail(status, err.message || String(e));
  }
  const finish = truncated ? 'length' : 'stop';
  if (!body.stream) {
    return json({
      id: `preview-${Date.now()}`,
      object: 'chat.completion',
      model: MODEL,
      choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: finish }],
    });
  }
  const chunk = (delta: Record<string, unknown>, finishReason: string | null) =>
    `data: ${JSON.stringify({ object: 'chat.completion.chunk', model: MODEL, choices: [{ index: 0, delta, finish_reason: finishReason }] })}\n\n`;
  const sse = chunk({ role: 'assistant', content: text }, null) + chunk({}, finish) + 'data: [DONE]\n\n';
  return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
}

/** 换掉 fetch：只拦本页地址，其余原样发 */
export function installPreviewClaude(): void {
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return url.startsWith(BASE) ? answer(url, init) : original(input, init);
  };
}

/** 读完本机设置后：主对话还没设 API 时接上本页的 Claude（设置页能看到，也能改成别的） */
export function usePreviewClaudeForMain(): void {
  const ai = useAiStore();
  const main = ai.routeOf('main');
  if (!main || main.api) return;
  const api: FeatureApi = { channel: 'openai', baseUrl: BASE, model: MODEL, models: [MODEL] };
  ai.saveRoute({ ...main, api });
  ai.setKeyFor(api, 'preview');
}
