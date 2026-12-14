import type { OpenRouterModelRouting, OpenRouterRouting } from '@app/shared';
import { bearerHeaders, joinUrl, openrouterBase, transportOf, type Endpoint } from '../core/endpoint.ts';
import { AiError, annotateError, httpError } from '../core/errors.ts';
import { readText, request } from '../core/http.ts';

/**
 * OpenRouter 的供应商路由：同一个模型 OpenRouter 上常有好几家在跑，价格、速度、量化精度、稳不稳都不一样。
 * - 设置（FeatureApi.openrouter）→ 请求体的 provider 字段（字段名、取值同 OpenRouter 的 provider routing：
 *   order、allow_fallbacks、ignore、quantizations、max_price、sort、require_parameters、data_collection、zdr、tee、
 *   preferred_max_latency、preferred_min_throughput）；
 * - 拉取一个模型有哪几家供应商：GET {base}/models/{author}/{slug}/endpoints，每家的 tag 就是路由里写的供应商；
 * - 响应里的 provider 是这次实际由哪家回的。
 */

type Json = Record<string, any>;

/** 去掉首尾空白、空的和重复的 */
function slugs(list: readonly unknown[] | undefined): string[] {
  return [...new Set((list ?? []).map((x) => String(x ?? '').trim()).filter(Boolean))];
}

function nonNegative(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0;
}

function positive(n: unknown): n is number {
  return nonNegative(n) && n > 0;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** 这个模型的供应商选择（按模型分别记，键是模型名）；没设过是空对象 */
export function openrouterModelRouting(r: OpenRouterRouting | undefined, model: string): OpenRouterModelRouting {
  return r?.models?.[model.trim()] ?? {};
}

/**
 * 发给 OpenRouter 的 provider 字段；什么都没设时为 undefined（交给 OpenRouter：价格优先，避开最近出故障的）。
 * 只用选中的（allow_fallbacks: false）只在排了优先顺序时发；同一家既在优先顺序里又被排除时按优先顺序算
 */
export function openrouterProvider(r: OpenRouterRouting | undefined, model: string): Record<string, unknown> | undefined {
  if (!r) return undefined;
  const m = openrouterModelRouting(r, model);
  const p: Record<string, unknown> = {};
  const order = slugs(m.order);
  if (order.length) {
    p.order = order;
    if (m.noFallback) p.allow_fallbacks = false;
  }
  const ignore = slugs(m.ignore).filter((x) => !order.includes(x));
  if (ignore.length) p.ignore = ignore;
  const quantizations = slugs(m.quantizations);
  if (quantizations.length) p.quantizations = quantizations;
  // 美元 / 百万 token；OpenRouter 的 SDK 按字符串发
  const maxPrice: Record<string, string> = {};
  if (nonNegative(m.maxPrompt)) maxPrice.prompt = String(m.maxPrompt);
  if (nonNegative(m.maxCompletion)) maxPrice.completion = String(m.maxCompletion);
  if (Object.keys(maxPrice).length) p.max_price = maxPrice;
  if (r.sort) p.sort = r.sort;
  if (r.requireParameters) p.require_parameters = true;
  if (r.denyDataCollection) p.data_collection = 'deny';
  if (r.zdr) p.zdr = true;
  if (r.tee) p.tee = true;
  if (positive(r.maxLatency)) p.preferred_max_latency = r.maxLatency;
  if (positive(r.minThroughput)) p.preferred_min_throughput = r.minThroughput;
  return Object.keys(p).length ? p : undefined;
}

/**
 * 几处来的 provider 按字段合并，后面的盖前面的：预设带的 < 设置页选的 < 额外请求参数里手写的 {"provider": {...}}
 * （设置页没有的字段，如 only、options、enforce_distillable_text，也能这样加）。都没有时为 undefined
 */
export function mergeProvider(...parts: unknown[]): Record<string, unknown> | undefined {
  const objects = parts.filter(isObject);
  return objects.length ? Object.assign({}, ...objects) : undefined;
}

/** 响应（普通响应和流里的每一段）顶层的 provider：这次实际由哪家供应商回的 */
export function openrouterServedBy(data: unknown): string | undefined {
  const p = isObject(data) ? data.provider : undefined;
  return typeof p === 'string' && p.trim() ? p.trim() : undefined;
}

/** 一个模型在 OpenRouter 上的一家供应商（一个 endpoint） */
export interface OpenRouterEndpoint {
  /** 路由里写的供应商（endpoint 的 tag：anthropic、google-vertex/global、deepinfra/turbo……） */
  tag: string;
  /** 供应商名（Anthropic、Google Vertex、DeepInfra） */
  provider: string;
  /** endpoint 全名（"DeepInfra | deepseek/deepseek-r1-turbo"） */
  name: string;
  /** 量化精度（fp8、bf16……）；闭源模型多半没有 */
  quantization: string | null;
  contextLength: number | null;
  /** 最多输出多少 token */
  maxOutput: number | null;
  /** 美元 / 百万 token（输入、输出、读缓存、写缓存）；没有这一项的为 null */
  prompt: number | null;
  completion: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  /** 折扣（0–1，价格乘以 1 − discount；0 = 不打折） */
  discount: number;
  /** 近 30 分钟、近一天的可用率（百分比）；流量太少时为 null */
  uptime: number | null;
  uptime1d: number | null;
  /** 近 30 分钟首字延迟中位数（毫秒）、吞吐中位数（token / 秒）；带 Key 查才有 */
  latencyMs: number | null;
  throughput: number | null;
  /** OpenRouter 标的状态：0 正常，负数是异常 */
  status: number | null;
  /** 这家支持的请求参数（temperature、top_k、reasoning……） */
  supportedParameters: string[];
}

export interface OpenRouterModelEndpoints {
  /** 查的是哪个模型（带 :nitro 这类路由后缀的，是去掉后缀以后的） */
  id: string;
  /** 模型的显示名 */
  name: string;
  endpoints: OpenRouterEndpoint[];
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : Number.NaN;
  return Number.isFinite(n) ? n : null;
}

/** 每个 token 的美元价（字符串）→ 每百万 token；负数（价格不固定）为 null */
function perMillion(v: unknown): number | null {
  const n = num(v);
  return n === null || n < 0 ? null : Number((n * 1e6).toFixed(6));
}

function toEndpoint(raw: unknown): OpenRouterEndpoint | null {
  if (!isObject(raw)) return null;
  const e = raw as Json;
  const tag = typeof e.tag === 'string' ? e.tag.trim() : '';
  if (!tag) return null;
  const pricing: Json = isObject(e.pricing) ? e.pricing : {};
  return {
    tag,
    provider: typeof e.provider_name === 'string' && e.provider_name.trim() ? e.provider_name.trim() : tag,
    name: typeof e.name === 'string' ? e.name : '',
    quantization: typeof e.quantization === 'string' && e.quantization.trim() ? e.quantization.trim() : null,
    contextLength: num(e.context_length),
    maxOutput: num(e.max_completion_tokens),
    prompt: perMillion(pricing.prompt),
    completion: perMillion(pricing.completion),
    cacheRead: perMillion(pricing.input_cache_read),
    cacheWrite: perMillion(pricing.input_cache_write),
    discount: num(pricing.discount) ?? 0,
    uptime: num(e.uptime_last_30m),
    uptime1d: num(e.uptime_last_1d),
    latencyMs: num(e.latency_last_30m?.p50),
    throughput: num(e.throughput_last_30m?.p50),
    status: num(e.status),
    supportedParameters: Array.isArray(e.supported_parameters) ? e.supported_parameters.filter((x: unknown): x is string => typeof x === 'string') : [],
  };
}

/**
 * 拉取这个模型有哪几家供应商（OpenRouter 的 GET /models/{author}/{slug}/endpoints，不要 Key；带上 Key 才有延迟和吞吐）。
 * 模型名要写成"厂商/模型"。:nitro、:floor、:online 这类后缀只是路由提示、不是单独的模型，查不到时按去掉后缀的查
 */
export async function listOpenRouterEndpoints(ep: Endpoint, signal?: AbortSignal): Promise<OpenRouterModelEndpoints> {
  const id = ep.model.trim();
  try {
    const slash = id.indexOf('/');
    if (slash <= 0 || slash === id.length - 1) {
      throw new AiError('unsupported', `模型名要写成"厂商/模型"（例如 anthropic/claude-sonnet-4.5）才能查有哪几家供应商，现在是"${id || '空的'}"`);
    }
    const author = id.slice(0, slash);
    const slug = id.slice(slash + 1);
    const base = openrouterBase(ep.baseUrl);
    const get = (s: string) =>
      request(transportOf(ep), ep.name, joinUrl(base, `models/${encodeURIComponent(author)}/${encodeURIComponent(s)}/endpoints`), {
        method: 'GET',
        headers: bearerHeaders(ep, false),
        signal,
      });
    let queried = id;
    let res = await get(slug);
    if (res.status === 404 && slug.includes(':')) {
      await readText(res);
      const bare = slug.slice(0, slug.indexOf(':'));
      queried = `${author}/${bare}`;
      res = await get(bare);
    }
    if (!res.ok) throw httpError(ep.name, res.status, await readText(res), res);
    const text = await readText(res);
    let json: Json;
    try {
      json = JSON.parse(text) as Json;
    } catch {
      throw new AiError('bad_response', `${ep.name} 的供应商列表不是 JSON：${text.replace(/\s+/g, ' ').slice(0, 200)}`, { detail: text });
    }
    const data: Json = isObject(json.data) ? json.data : json;
    const rows: unknown[] = Array.isArray(data.endpoints) ? data.endpoints : [];
    const seen = new Set<string>();
    const endpoints: OpenRouterEndpoint[] = [];
    for (const row of rows) {
      const e = toEndpoint(row);
      if (!e || seen.has(e.tag)) continue;
      seen.add(e.tag);
      endpoints.push(e);
    }
    return { id: queried, name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : queried, endpoints };
  } catch (e) {
    throw annotateError(e, { api: ep.name, kind: ep.kind, model: id || undefined });
  }
}
