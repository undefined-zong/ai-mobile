<script setup lang="ts">
import { errorReport, listOpenRouterEndpoints, mergeProvider, openrouterModelRouting, openrouterProvider, type OpenRouterEndpoint, type OpenRouterModelEndpoints } from '@app/ai';
import type { AgentRole, FeatureApi, OpenRouterModelRouting, OpenRouterRouting, OpenRouterSort } from '@app/shared';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ErrorDetails from '@/components/common/ErrorDetails.vue';
import { useAiStore } from '@/stores/ai';

/**
 * OpenRouter 的供应商选择。设置存在 FeatureApi.openrouter，发请求时变成请求体的 provider 字段（packages/ai 的 openrouterProvider）：
 * - 按当前模型拉取有哪几家供应商（价格、读缓存价、上下文、最多输出、量化、可用率、首字延迟、吞吐），
 *   点"优先"排进优先顺序、上下调整、"不用"排除、"恢复"，列表拉不到时也能手填；
 * - 只用选中的（不换别家）、排序、数据政策（不留数据、ZDR、TEE）、只用支持全部参数的、量化、最高价、延迟和吞吐偏好；
 * - 优先顺序、排除、量化、最高价按模型分别记（每个模型在哪几家跑、多少钱都不一样），换模型各用各的；
 *   排序、数据政策、只用支持全部参数的、延迟吞吐偏好对这个 API 的所有模型都生效。
 */
const props = defineProps<{ role: AgentRole; backup?: boolean; apiKey: string }>();
const api = defineModel<FeatureApi>('api', { required: true });
const ai = useAiStore();

const model = computed(() => api.value.model.trim());
const routing = computed<OpenRouterRouting>(() => api.value.openrouter ?? {});
const mine = computed<OpenRouterModelRouting>(() => openrouterModelRouting(api.value.openrouter, model.value));
const order = computed(() => mine.value.order ?? []);
const ignore = computed(() => mine.value.ignore ?? []);

// —— 改设置：不存没用的字段（undefined、false、空数组、空对象），什么都没设时整个去掉 ——
type Plain = Record<string, unknown>;
function compact<T>(o: T): T | undefined {
  const out: Plain = {};
  for (const [k, v] of Object.entries(o as Plain)) {
    if (v === undefined || v === null || v === false) continue;
    if (Array.isArray(v) && !v.length) continue;
    if (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length) continue;
    out[k] = v;
  }
  return Object.keys(out).length ? (out as T) : undefined;
}
function setGlobal(patch: Partial<OpenRouterRouting>) {
  api.value.openrouter = compact({ ...routing.value, ...patch });
}
function setMine(patch: Partial<OpenRouterModelRouting>, key = model.value) {
  if (!key) return;
  const models = { ...(routing.value.models ?? {}) };
  const next = compact({ ...(models[key] ?? {}), ...patch });
  if (next) models[key] = next;
  else delete models[key];
  setGlobal({ models: compact(models) });
}

const sameTag = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const has = (list: readonly string[], tag: string) => list.some((x) => sameTag(x, tag));
const without = (list: readonly string[], tag: string) => list.filter((x) => !sameTag(x, tag));

function prefer(tag: string) {
  setMine({ order: [...without(order.value, tag), tag], ignore: without(ignore.value, tag) });
}
function unprefer(tag: string) {
  const next = without(order.value, tag);
  setMine({ order: next, ...(next.length ? {} : { noFallback: undefined }) });
}
function move(tag: string, step: -1 | 1) {
  const list = [...order.value];
  const i = list.findIndex((x) => sameTag(x, tag));
  const j = i + step;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j] as string, list[i] as string];
  setMine({ order: list });
}
function exclude(tag: string) {
  const next = without(order.value, tag);
  setMine({ order: next, ignore: [...without(ignore.value, tag), tag], ...(next.length ? {} : { noFallback: undefined }) });
}
function restore(tag: string) {
  setMine({ ignore: without(ignore.value, tag) });
}

// —— 手填（列表拉不到、或者要写某一家的某个端点）——
const manualDraft = ref('');
function addManual() {
  const tags = manualDraft.value
    .split(/[,，\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!tags.length) return;
  let o = [...order.value];
  let ig = [...ignore.value];
  for (const t of tags) {
    o = [...without(o, t), t];
    ig = without(ig, t);
  }
  setMine({ order: o, ignore: ig });
  manualDraft.value = '';
}

// —— 拉取这个模型的供应商（OpenRouter 的 /models/{作者}/{模型}/endpoints，不要 Key；带 Key 才有延迟、吞吐）——
const list = ref<OpenRouterModelEndpoints | null>(null);
const listedFor = ref('');
const loading = ref(false);
const fetchError = ref('');
let seq = 0;
let ctrl: AbortController | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const looksLikeModel = (m: string) => /^[^\s/]+\/\S+$/.test(m);

async function fetchProviders() {
  clearTimeout(timer);
  const m = model.value;
  if (!m) {
    fetchError.value = '先选好模型，再拉取它有哪几家供应商';
    return;
  }
  const ep = ai.endpointOf(api.value, props.role, props.apiKey, { backup: props.backup, listing: true });
  if ('reason' in ep) {
    fetchError.value = ep.reason;
    return;
  }
  ctrl?.abort();
  const c = new AbortController();
  ctrl = c;
  const ticket = ++seq;
  loading.value = true;
  fetchError.value = '';
  try {
    const r = await listOpenRouterEndpoints(ep, c.signal);
    if (ticket !== seq) return;
    list.value = r;
    listedFor.value = m;
  } catch (e) {
    if (ticket !== seq || c.signal.aborted) return;
    list.value = null;
    listedFor.value = m;
    fetchError.value = errorReport(e);
  } finally {
    if (ticket === seq) loading.value = false;
  }
}
// 打开时、换了模型（停手半秒后）自动拉一次
onMounted(() => {
  if (looksLikeModel(model.value)) void fetchProviders();
});
watch(model, (m) => {
  clearTimeout(timer);
  fetchError.value = '';
  if (looksLikeModel(m)) timer = setTimeout(() => void fetchProviders(), 600);
});
onBeforeUnmount(() => {
  clearTimeout(timer);
  seq += 1;
  ctrl?.abort();
});

const listed = computed(() => (list.value && listedFor.value === model.value ? list.value : null));

// —— 列表：优先的（按顺序）、没选的、不用的 ——
interface Row {
  tag: string;
  ep: OpenRouterEndpoint | null;
  /** 手填的只写了供应商（deepinfra）、列表里是它的几个端点（deepinfra/fp4、deepinfra/turbo）时，第一个端点 */
  family: OpenRouterEndpoint | null;
  rank: number;
}
function rowOf(tag: string, rank = 0): Row {
  const eps = listed.value?.endpoints ?? [];
  const ep = eps.find((e) => sameTag(e.tag, tag)) ?? null;
  const family = ep ? null : (eps.find((e) => e.tag.toLowerCase().startsWith(`${tag.toLowerCase()}/`)) ?? null);
  return { tag, ep, family, rank };
}
const preferredRows = computed(() => order.value.map((t, i) => rowOf(t, i + 1)));
const otherRows = computed(() => (listed.value?.endpoints ?? []).filter((e) => !has(order.value, e.tag) && !has(ignore.value, e.tag)).map((e) => rowOf(e.tag)));
const ignoredRows = computed(() => ignore.value.filter((t) => !has(order.value, t)).map((t) => rowOf(t)));
const FOLDED = 6;
const showAll = ref(false);
const shownOthers = computed(() => (showAll.value ? otherRows.value : otherRows.value.slice(0, FOLDED)));

function money(n: number): string {
  if (n === 0) return '免费';
  return `$${n >= 1 ? Number(n.toFixed(2)) : Number(n.toPrecision(2))}`;
}
function tokens(n: number): string {
  if (n >= 1e6) return `${Number((n / 1e6).toFixed(2))}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(n);
}
function nameOf(r: Row): string {
  return r.ep?.provider ?? r.family?.provider ?? r.tag;
}
function metaOf(r: Row): string {
  const e = r.ep;
  if (!e) {
    if (r.family) return `这一家在这个模型上的所有端点（${listed.value?.endpoints.filter((x) => x.tag.toLowerCase().startsWith(`${r.tag.toLowerCase()}/`)).map((x) => x.tag).join('、')}）`;
    if (listed.value) return '这个模型的供应商列表里没有这一家：OpenRouter 会跳过它';
    return '';
  }
  const out: string[] = [];
  if (e.prompt !== null || e.completion !== null) out.push(`输入 ${e.prompt === null ? '?' : money(e.prompt)} / 输出 ${e.completion === null ? '?' : money(e.completion)}（每百万 token）`);
  if (e.cacheRead !== null) out.push(`读缓存 ${money(e.cacheRead)}`);
  if (e.discount > 0) out.push(`优惠 ${Math.round(e.discount * 100)}%`);
  if (e.contextLength) out.push(`上下文 ${tokens(e.contextLength)}`);
  if (e.maxOutput) out.push(`最多输出 ${tokens(e.maxOutput)}`);
  if (e.quantization && e.quantization !== 'unknown') out.push(e.quantization);
  if (e.uptime !== null) out.push(`近 30 分钟可用 ${Number(e.uptime.toFixed(1))}%`);
  if (e.latencyMs !== null) out.push(`首字 ${e.latencyMs < 1000 ? `${Math.round(e.latencyMs)}ms` : `${(e.latencyMs / 1000).toFixed(1)}s`}`);
  if (e.throughput !== null) out.push(`${Math.round(e.throughput)} token/秒`);
  if (e.status !== null && e.status < 0) out.push('OpenRouter 标为异常');
  return out.join(' · ');
}

// —— 只用选中的 ——
const noFallback = computed({
  get: () => !!mine.value.noFallback,
  set: (on: boolean) => setMine({ noFallback: on || undefined }),
});

// —— 排序 ——
const SORTS: { value: OpenRouterSort | undefined; label: string; hint: string }[] = [
  { value: undefined, label: '默认', hint: 'OpenRouter 自己分流：避开最近出过故障的，在便宜的几家里按价格挑（越便宜越常用），其余的当后备' },
  { value: 'price', label: '最便宜', hint: '总是先用最便宜的那家，不再分流' },
  { value: 'throughput', label: '吞吐最高', hint: '先用每秒出字最多的那家，不再分流' },
  { value: 'latency', label: '首字最快', hint: '先用首字延迟最低的那家，不再分流' },
  { value: 'exacto', label: 'Exacto', hint: '按 OpenRouter 测的工具调用准确度挑供应商' },
];
const sortHint = computed(() => {
  const h = SORTS.find((s) => s.value === routing.value.sort)?.hint ?? '';
  return order.value.length ? `${h}。现在排了优先顺序，按你排的走，排序不起作用` : h;
});

// —— 更多：数据政策、只用支持全部参数的、量化、最高价、延迟吞吐偏好 ——
const moreOpen = ref(false);
function flag(key: 'requireParameters' | 'denyDataCollection' | 'zdr' | 'tee') {
  return computed({
    get: () => !!routing.value[key],
    set: (on: boolean) => setGlobal({ [key]: on || undefined }),
  });
}
const requireParameters = flag('requireParameters');
const denyDataCollection = flag('denyDataCollection');
const zdr = flag('zdr');
const tee = flag('tee');

/** 量化：这个模型的供应商用到的，加上已经选的 */
const quantOptions = computed(() => {
  const seen = new Set<string>();
  for (const e of listed.value?.endpoints ?? []) if (e.quantization && e.quantization !== 'unknown') seen.add(e.quantization);
  for (const q of mine.value.quantizations ?? []) seen.add(q);
  return [...seen];
});
function toggleQuant(q: string) {
  const cur = mine.value.quantizations ?? [];
  setMine({ quantizations: cur.includes(q) ? cur.filter((x) => x !== q) : [...cur, q] });
}

/** 数字框：空着、不是数、负数都当没填 */
function numberOf(ev: Event): number | undefined {
  const raw = (ev.target as HTMLInputElement).value.trim();
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
function setPrice(field: 'maxPrompt' | 'maxCompletion', ev: Event) {
  setMine({ [field]: numberOf(ev) });
}
function setPreference(field: 'maxLatency' | 'minThroughput', ev: Event) {
  const n = numberOf(ev);
  setGlobal({ [field]: n && n > 0 ? n : undefined });
}

const moreSummary = computed(() => {
  const r = routing.value;
  const m = mine.value;
  const out: string[] = [];
  if (r.denyDataCollection) out.push('不留数据');
  if (r.zdr) out.push('ZDR');
  if (r.tee) out.push('TEE');
  if (r.requireParameters) out.push('支持全部参数');
  if (m.quantizations?.length) out.push(m.quantizations.join('/'));
  if (m.maxPrompt !== undefined) out.push(`输入≤$${m.maxPrompt}`);
  if (m.maxCompletion !== undefined) out.push(`输出≤$${m.maxCompletion}`);
  if (r.maxLatency) out.push(`首字≤${r.maxLatency}s`);
  if (r.minThroughput) out.push(`≥${r.minThroughput} token/秒`);
  return out.join(' · ');
});

/** "去掉的请求参数"里写了 provider：这里的设置不会发出去 */
const providerDropped = computed(() => !!api.value.excludeBody?.includes('provider'));

/**
 * 这次会发的 provider，同 openrouterChat：额外请求参数里手写的 provider 是对象时按字段盖上去，
 * 不是对象（字符串、数组、null）时原样整个替换
 */
const preview = computed(() => {
  if (providerDropped.value) return '';
  const typed = api.value.includeBody?.provider;
  const whole = typed !== undefined && (typed === null || typeof typed !== 'object' || Array.isArray(typed));
  const p = whole ? typed : mergeProvider(openrouterProvider(api.value.openrouter, model.value), typed);
  return p === undefined ? '' : JSON.stringify(p);
});

/** 别的模型设过的供应商选择（换回那个模型时还在；用不上了可以清掉） */
const otherModels = computed(() => Object.keys(routing.value.models ?? {}).filter((m) => m !== model.value));
function clearModel(m: string) {
  const models = { ...(routing.value.models ?? {}) };
  delete models[m];
  setGlobal({ models: compact(models) });
}
</script>

<template>
  <div class="or" data-or-routing>
    <div class="or-head">
      <div class="text-[14px]">供应商</div>
      <button type="button" class="text-accent-ink text-[13px]" :disabled="loading || !model" data-or-fetch @click="fetchProviders">{{ loading ? '拉取中…' : listed ? '刷新' : '拉取供应商' }}</button>
    </div>
    <p class="hint">
      同一个模型 OpenRouter 上常有好几家在跑，价格、速度、量化精度、稳不稳都不一样。点"优先"排进优先顺序（先用第一家，不行再试下一家），点"不用"就不走那家；什么都不选 = 交给
      OpenRouter。优先顺序、不用、量化、最高价按模型分别记，换模型各用各的。
    </p>

    <p v-if="!model" class="hint">先在上面选好模型（写成 厂商/模型，例如 anthropic/claude-sonnet-4.5），这里列出它有哪几家供应商。</p>
    <template v-else>
      <div v-if="listed" class="or-model">{{ listed.name }} · {{ listed.endpoints.length }} 家供应商{{ listed.id !== model ? `（按 ${listed.id} 查的）` : '' }}</div>
      <ErrorDetails v-if="fetchError" :detail="fetchError" title="拉取供应商失败（可以在下面手填）" max-height="30vh" />

      <div v-if="preferredRows.length || shownOthers.length || ignoredRows.length" class="or-list">
        <div v-for="r in preferredRows" :key="`o-${r.tag}`" class="or-row on" :data-or-tag="r.tag" data-or-state="order">
          <span class="or-rank">{{ r.rank }}</span>
          <div class="or-body">
            <div class="or-name">
              {{ nameOf(r) }}<span class="or-slug">{{ r.tag }}</span>
            </div>
            <div v-if="metaOf(r)" class="or-meta" :class="{ warn: listed && !r.ep && !r.family }">{{ metaOf(r) }}</div>
          </div>
          <div class="or-actions">
            <button type="button" class="or-icon" :disabled="r.rank === 1" :aria-label="`${nameOf(r)} 往前`" @click="move(r.tag, -1)"><span class="i-lucide-chevron-up" /></button>
            <button type="button" class="or-icon" :disabled="r.rank === order.length" :aria-label="`${nameOf(r)} 往后`" @click="move(r.tag, 1)"><span class="i-lucide-chevron-down" /></button>
            <button type="button" class="or-icon" :aria-label="`${nameOf(r)} 不再优先`" @click="unprefer(r.tag)"><span class="i-lucide-x" /></button>
          </div>
        </div>
        <div v-for="r in shownOthers" :key="`n-${r.tag}`" class="or-row" :data-or-tag="r.tag" data-or-state="none">
          <div class="or-body">
            <div class="or-name">
              {{ nameOf(r) }}<span class="or-slug">{{ r.tag }}</span>
            </div>
            <div v-if="metaOf(r)" class="or-meta">{{ metaOf(r) }}</div>
          </div>
          <div class="or-actions">
            <button type="button" class="or-btn" data-or-prefer @click="prefer(r.tag)">优先</button>
            <button type="button" class="or-btn ghost" data-or-exclude @click="exclude(r.tag)">不用</button>
          </div>
        </div>
        <button v-if="otherRows.length > FOLDED" type="button" class="or-more" @click="showAll = !showAll">
          {{ showAll ? '收起' : `还有 ${otherRows.length - FOLDED} 家，展开` }}
        </button>
        <div v-for="r in ignoredRows" :key="`i-${r.tag}`" class="or-row off" :data-or-tag="r.tag" data-or-state="ignore">
          <div class="or-body">
            <div class="or-name">
              {{ nameOf(r) }}<span class="or-slug">{{ r.tag }}</span><span class="or-badge">不用</span>
            </div>
            <div v-if="metaOf(r)" class="or-meta">{{ metaOf(r) }}</div>
          </div>
          <div class="or-actions">
            <button type="button" class="or-btn ghost" @click="restore(r.tag)">恢复</button>
          </div>
        </div>
      </div>
      <p v-else-if="listed && !listed.endpoints.length" class="hint">OpenRouter 没列出这个模型的供应商（openrouter/auto 这类路由模型没有固定的供应商）。</p>

      <div class="flex gap-2 mt-2">
        <input
          v-model="manualDraft"
          class="input flex-1"
          placeholder="手填，如 deepinfra/turbo"
          autocomplete="off"
          spellcheck="false"
          data-or-manual
          @keydown.enter="addManual"
        />
        <van-button size="small" round @click="addManual">优先</van-button>
      </div>

      <div v-if="order.length" class="flex items-center justify-between gap-3 mt-3">
        <div>
          <div class="text-[14px]">只用选中的</div>
          <div class="text-[12px] text-ink-3">
            开着：只按顺序试这 {{ order.length }} 家，都不可用就报错（设了备用 API 会换备用）。关着（默认）：这几家都不行时 OpenRouter 再找别家
          </div>
        </div>
        <van-switch v-model="noFallback" class="shrink-0" size="22px" data-or-only />
      </div>
    </template>

    <label class="field-label">排序（这个 API 的所有模型）</label>
    <div class="flex flex-wrap gap-1.5">
      <button v-for="s in SORTS" :key="s.label" type="button" class="opt" :class="{ on: routing.sort === s.value }" @click="setGlobal({ sort: s.value })">{{ s.label }}</button>
    </div>
    <p class="hint">{{ sortHint }}</p>

    <button type="button" class="adv-toggle" @click="moreOpen = !moreOpen">
      <span class="min-w-0 text-left">更多：数据政策、量化、最高价、速度{{ moreSummary ? ` · ${moreSummary}` : '' }}</span>
      <span class="shrink-0" :class="moreOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" />
    </button>
    <template v-if="moreOpen">
      <div class="flex items-center justify-between gap-3 mt-3">
        <div>
          <div class="text-[14px]">不用会留数据的供应商</div>
          <div class="text-[12px] text-ink-3">只用不保存、不拿你的数据训练的供应商；一家都不符合时报错</div>
        </div>
        <van-switch v-model="denyDataCollection" class="shrink-0" size="22px" />
      </div>
      <div class="flex items-center justify-between gap-3 mt-3">
        <div>
          <div class="text-[14px]">只用零数据保留（ZDR）的</div>
          <div class="text-[12px] text-ink-3">只走承诺不保留提示词的端点</div>
        </div>
        <van-switch v-model="zdr" class="shrink-0" size="22px" />
      </div>
      <div class="flex items-center justify-between gap-3 mt-3">
        <div>
          <div class="text-[14px]">只用机密计算（TEE）端点</div>
          <div class="text-[12px] text-ink-3">请求加密送进供应商的安全隔区里处理；只有少数供应商有</div>
        </div>
        <van-switch v-model="tee" class="shrink-0" size="22px" />
      </div>
      <div class="flex items-center justify-between gap-3 mt-3">
        <div>
          <div class="text-[14px]">只用支持全部参数的</div>
          <div class="text-[12px] text-ink-3">开着：只用支持这次请求里所有参数（温度、top_k、推理强度……）的供应商。关着（默认）：供应商不支持的参数会被忽略，照样回复</div>
        </div>
        <van-switch v-model="requireParameters" class="shrink-0" size="22px" />
      </div>
      <p class="hint">以上对这个 API 的所有模型都生效。OpenRouter 网站账户设置里排除、限定的供应商也照样生效（和这里合并）。</p>

      <template v-if="model">
        <label class="field-label">只用这些量化精度（这个模型）</label>
        <div v-if="quantOptions.length" class="flex flex-wrap gap-1.5">
          <button v-for="q in quantOptions" :key="q" type="button" class="opt" :class="{ on: mine.quantizations?.includes(q) }" @click="toggleQuant(q)">{{ q }}</button>
        </div>
        <p class="hint">{{ quantOptions.length ? '都不选 = 不限。量化越低（fp4、int4）越便宜，也可能变笨' : '这个模型的供应商没有标量化精度（闭源模型一般没有），或者还没拉取供应商' }}</p>

        <label class="field-label">最高价（这个模型，美元 / 每百万 token）</label>
        <div class="flex gap-2">
          <input :value="mine.maxPrompt ?? ''" class="input flex-1" type="number" inputmode="decimal" min="0" step="any" placeholder="输入：不限" @change="setPrice('maxPrompt', $event)" />
          <input :value="mine.maxCompletion ?? ''" class="input flex-1" type="number" inputmode="decimal" min="0" step="any" placeholder="输出：不限" @change="setPrice('maxCompletion', $event)" />
        </div>
        <p class="hint">比这贵的供应商不用；空着不限，填 0 只用免费的。</p>
      </template>

      <label class="field-label">速度偏好（这个 API 的所有模型）：首字延迟不超过几秒、吞吐不低于每秒几个 token</label>
      <div class="flex gap-2">
        <input :value="routing.maxLatency ?? ''" class="input flex-1" type="number" inputmode="decimal" min="0" step="any" placeholder="首字 ≤ ? 秒" @change="setPreference('maxLatency', $event)" />
        <input :value="routing.minThroughput ?? ''" class="input flex-1" type="number" inputmode="decimal" min="0" step="any" placeholder="吞吐 ≥ ? token/秒" @change="setPreference('minThroughput', $event)" />
      </div>
      <p class="hint">按中位数算；达不到的供应商排到后面，照样能用。</p>
    </template>

    <div v-if="preview" class="or-preview" data-or-preview>
      <span class="text-ink-3">请求里的 provider：</span><code>{{ preview }}</code>
    </div>
    <p v-else-if="providerDropped" class="text-[12px] leading-[1.5] text-bad mt-1.5 mb-0" data-or-dropped>高级里"去掉的请求参数"写了 provider：这里的供应商设置都不会发出去。</p>
    <p v-if="otherModels.length" class="hint">
      别的模型也设过供应商：
      <template v-for="(m, i) in otherModels" :key="m">
        {{ i ? '、' : '' }}{{ m }}<button type="button" class="text-accent-ink ml-1" @click="clearModel(m)">清除</button>
      </template>
    </p>
  </div>
</template>

<style scoped>
.or {
  margin-top: 14px;
  padding-top: 10px;
  border-top: 1px dashed var(--border);
}
.or-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.hint {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ink-3);
}
.or-model {
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--ink-2);
}
.or-list {
  margin-top: 8px;
  border-radius: 14px;
  background: var(--panel);
  overflow: hidden;
}
.or-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 10px;
}
.or-row + .or-row,
.or-more + .or-row,
.or-row + .or-more {
  border-top: 1px solid var(--border);
}
.or-row.on {
  background: var(--accent-soft);
}
.or-row.off .or-name {
  color: var(--ink-3);
  text-decoration: line-through;
}
.or-rank {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  border-radius: 99px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 12px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.or-body {
  flex: 1;
  min-width: 0;
}
.or-name {
  font-size: 14px;
  font-weight: 600;
  word-break: break-word;
}
.or-slug {
  margin-left: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  font-weight: 400;
  color: var(--ink-3);
}
.or-badge {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 99px;
  background: var(--panel-2);
  color: var(--ink-3);
  font-size: 11px;
  font-weight: 500;
  text-decoration: none;
}
.or-meta {
  margin-top: 2px;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ink-3);
}
.or-meta.warn {
  color: var(--warn);
}
.or-actions {
  flex-shrink: 0;
  display: flex;
  gap: 4px;
}
.or-icon {
  width: 30px;
  height: 30px;
  border-radius: 99px;
  background: var(--surface);
  color: var(--ink-2);
  font-size: 15px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.or-icon:disabled {
  opacity: 0.35;
}
.or-btn {
  height: 30px;
  padding: 0 11px;
  border-radius: 99px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 12.5px;
  font-weight: 600;
}
.or-btn.ghost {
  background: var(--surface);
  color: var(--ink-2);
  font-weight: 500;
}
.or-more {
  display: block;
  width: 100%;
  padding: 9px 10px;
  font-size: 12.5px;
  color: var(--accent-ink);
}
.opt {
  height: 32px;
  padding: 0 12px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 13px;
}
.opt.on {
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
.adv-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  margin-top: 14px;
  padding: 10px 0 2px;
  border-top: 1px dashed var(--border);
  font-size: 13.5px;
  color: var(--ink-2);
}
.or-preview {
  margin-top: 12px;
  padding: 8px 10px;
  border-radius: 12px;
  background: var(--panel);
  font-size: 12px;
  line-height: 1.5;
  word-break: break-all;
}
.or-preview code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--ink-2);
}
</style>
