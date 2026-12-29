import {
  AgentSystem,
  apiLabel,
  channelsFor,
  DEFAULT_IMAGE_STYLE,
  DEFAULT_OUTPUT_FILTERS,
  DEFAULT_TTS_TEXT,
  DEFAULT_TEXT_OBFUSCATION,
  endpointOfApi,
  errorReport,
  errorText,
  isAbortError,
  MemoryAudioCache,
  viaHub,
  type AgentConfig,
  type Endpoint,
  type RouteStatus,
} from '@app/ai';
import {
  AGENT_META,
  apiKeyId,
  channelKeyId,
  followOf,
  followOptions,
  isTextRole,
  SCENE_ROLES,
  setProgramLines,
  type AgentRole,
  type ProgramLineId,
  type AgentRoute,
  type ApiChannel,
  type ConnectionKind,
  type CustomFormat,
  type FeatureApi,
  type PromptProcessing,
  type TextObfuscationSettings,
} from '@app/shared';
import { defineStore } from 'pinia';
import { showDialog, showToast } from 'vant';
import { markRaw, reactive, ref } from 'vue';
import { autoSave, getEntries, getOne, write } from '@/db/idb';
import { defaultRoutes } from '@/mock/api';
import { useHubStore } from './hub';
import { withReplyRelay } from '@/services/replyRelay';

const ROLES = Object.keys(AGENT_META) as AgentRole[];

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

function validApi(x: unknown): FeatureApi | null {
  if (!x || typeof x !== 'object') return null;
  const a = x as Partial<FeatureApi>;
  if (typeof a.channel !== 'string') return null;
  return { ...a, channel: a.channel, baseUrl: typeof a.baseUrl === 'string' ? a.baseUrl : '', model: typeof a.model === 'string' ? a.model : '', models: Array.isArray(a.models) ? a.models.filter((m) => typeof m === 'string') : [] };
}

/**
 * 补齐缺的功能（以前存的设置里没有后来新加的），按 AGENT_META 的顺序排；生图补上默认的生图风格、语音合成补上默认的朗读设置。
 * 以前的"跟随主对话"开关（sameAsMain）换成跟随谁（follow）：生图提示词以前默认跟随主对话，现在跟随「陪伴 · 快速」
 * （它没单独设置时也跟随主对话，所以换过来以后照样能用）。
 * 一起做事的场景以前都直接用「陪伴 · 快速」：第一次有自己那一项时，把它的参数（推理强度、要不要返回思考）也带过来，和原来一样
 */
function completeRoutes(saved: Partial<AgentRoute>[]): AgentRoute[] {
  const seeds = defaultRoutes();
  const companion = saved.find((x) => x?.role === 'companion');
  const scenes: AgentRole[] = [...SCENE_ROLES, 'heartVoice'];
  return ROLES.map((role) => {
    const seed = seeds.find((x) => x.role === role) as AgentRoute;
    const s = saved.find((x) => x?.role === role);
    if (!s && companion && seed.follow === 'companion' && scenes.includes(role)) {
      if (companion.params) seed.params = clone(companion.params);
      if (companion.extra) seed.extra = clone(companion.extra);
    }
    const r: AgentRoute = s ? { ...seed, ...s, role, api: validApi(s.api), backup: validApi(s.backup) } : seed;
    if (s && !('follow' in s)) r.follow = s.sameAsMain ? (role === 'imagePrompt' ? 'companion' : 'main') : null;
    delete r.sameAsMain;
    if (followOptions(role).length) r.follow = followOf(r);
    else delete r.follow;
    if (role === 'image' && !r.imageStyle) r.imageStyle = clone(DEFAULT_IMAGE_STYLE);
    if (role === 'tts' && !r.ttsText) r.ttsText = clone(DEFAULT_TTS_TEXT);
    return r;
  });
}

// —— 以前的设置（按连接分：连接 + 主要 / 次要 / 备用 API + 智能体分配）：第一次打开新版时转成按功能分的设置 ——

interface LegacyConnection {
  id: string;
  name: string;
  kind: ConnectionKind;
  baseUrl: string;
  models?: string[];
  extra?: Record<string, string>;
  extraHeaders?: Record<string, string>;
  promptProcessing?: PromptProcessing;
  includeBody?: Record<string, unknown>;
  excludeBody?: string[];
  deleted?: boolean;
}
type LegacySlot = 'primary' | 'secondary' | 'backup';
interface LegacyRoute extends Partial<AgentRoute> {
  role: AgentRole;
  slot?: LegacySlot;
  connectionId?: string | null;
  model?: string;
  fallbackConnectionId?: string | null;
  fallbackModel?: string;
}
type LegacySlots = Partial<Record<LegacySlot, { connectionId?: string | null; model?: string }>>;

/** 以前的连接在这个功能上对应哪个渠道；用不了的（Workers AI、地图、示例地址）返回 null */
function legacyChannel(c: LegacyConnection, role: AgentRole): { channel: ApiChannel; format?: CustomFormat } | null {
  const text = isTextRole(role);
  let host = '';
  try {
    host = new URL(c.baseUrl).hostname;
  } catch {
    // 地址不完整
  }
  if (/relay-example\.com$/.test(host)) return null;
  let out: { channel: ApiChannel; format?: CustomFormat } | null = null;
  switch (c.kind) {
    case 'anthropic':
    case 'deepseek':
    case 'vertex':
      out = { channel: c.kind };
      break;
    case 'gemini':
      out = !/googleapis\.com$/.test(host) && text ? { channel: 'custom', format: 'gemini' } : { channel: 'gemini' };
      break;
    case 'openai':
      out = text ? { channel: 'openai' } : /siliconflow/.test(host) ? { channel: 'siliconflow' } : { channel: 'custom' };
      break;
    case 'novelai':
    case 'minimax':
    case 'volcengine':
    case 'fish-audio':
    case 'gpt-sovits':
      out = { channel: c.kind };
      break;
    default:
      out = null;
  }
  return out && channelsFor(role).includes(out.channel) ? out : null;
}

function legacyMigrate(
  conns: LegacyConnection[],
  routes: LegacyRoute[],
  slots: LegacySlots | undefined,
  oldKeys: Record<string, string>,
): { routes: AgentRoute[]; keys: Record<string, string> } {
  const keys: Record<string, string> = {};
  const byId = (id: string | null | undefined) => conns.find((c) => c.id === id && !c.deleted);
  const toApi = (role: AgentRole, connId: string | null | undefined, model: string | undefined): FeatureApi | null => {
    const c = byId(connId);
    if (!c) return null;
    const ch = legacyChannel(c, role);
    if (!ch) return null;
    // Key 按渠道 + 地址存：同一个渠道、同一个地址先搬到的算数
    const id = channelKeyId({ channel: ch.channel, baseUrl: c.baseUrl });
    if (oldKeys[c.id] && !(id in keys)) keys[id] = oldKeys[c.id] as string;
    return {
      channel: ch.channel,
      ...(ch.format ? { format: ch.format } : {}),
      baseUrl: c.baseUrl,
      model: model?.trim() ?? '',
      models: [...(c.models ?? [])],
      ...(c.extra ? { extra: c.extra } : {}),
      ...(c.extraHeaders ? { headers: c.extraHeaders } : {}),
      ...(c.promptProcessing ? { promptProcessing: c.promptProcessing } : {}),
      ...(c.includeBody ? { includeBody: c.includeBody } : {}),
      ...(c.excludeBody ? { excludeBody: c.excludeBody } : {}),
    };
  };
  // 文本功能：以前按 math-reader 的规则选用主要 / 次要 / 备用 API
  const usable = (s: LegacySlot) => {
    const x = slots?.[s];
    return x?.connectionId && byId(x.connectionId) && x.model?.trim() ? (x as { connectionId: string; model: string }) : null;
  };
  const pairOf = (r: LegacyRoute | undefined) => {
    if (slots) {
      const chosen = r?.slot ?? 'primary';
      const own = [...new Set<LegacySlot>([chosen, 'primary', 'backup', 'secondary'])].find((s) => usable(s));
      if (!own) return null;
      const backupSlot: LegacySlot = own === 'backup' ? 'primary' : 'backup';
      return { own: usable(own)!, backup: backupSlot !== own ? usable(backupSlot) : null };
    }
    if (!r?.connectionId) return null;
    return {
      own: { connectionId: r.connectionId, model: r.model ?? '' },
      backup: r.fallbackConnectionId ? { connectionId: r.fallbackConnectionId, model: r.fallbackModel || r.model || '' } : null,
    };
  };
  const mainPair = pairOf(routes.find((r) => r.role === 'main'));
  const seeds = defaultRoutes();
  const out = ROLES.map((role): AgentRoute => {
    const seed = seeds.find((x) => x.role === role) as AgentRoute;
    const r = routes.find((x) => x.role === role);
    const base: AgentRoute = {
      ...seed,
      ...(r?.params ? { params: r.params } : {}),
      ...(r?.runsOn ? { runsOn: r.runsOn } : {}),
      ...(r?.dailyTokenBudget ? { dailyTokenBudget: r.dailyTokenBudget } : {}),
      ...(r?.dims ? { dims: r.dims } : {}),
      ...(r?.extra ? { extra: r.extra } : {}),
      ...(r?.imageStyle ? { imageStyle: r.imageStyle } : {}),
      ...(r?.ttsText ? { ttsText: r.ttsText } : {}),
    };
    if (isTextRole(role)) {
      const pair = role === 'main' ? mainPair : pairOf(r);
      const same = role !== 'main' && (!pair || JSON.stringify(pair) === JSON.stringify(mainPair));
      // 那时还没有的功能（每个场景一项……）用默认的跟随
      if (same) return { ...base, follow: r && role !== 'imagePrompt' ? 'main' : (seed.follow ?? 'main'), api: null, backup: null };
      const api = pair ? toApi(role, pair.own.connectionId, pair.own.model) : null;
      const backup = pair?.backup ? toApi(role, pair.backup.connectionId, pair.backup.model) : null;
      return { ...base, follow: null, api, backup };
    }
    if (!r?.connectionId) return base;
    const api = toApi(role, r.connectionId, r.model) ?? base.api;
    const backup = r.fallbackConnectionId ? toApi(role, r.fallbackConnectionId, r.fallbackModel || r.model) : null;
    return { ...base, api, backup };
  });
  return { routes: completeRoutes(out), keys };
}

const ROLE_KEY = /^api:([A-Za-z]+)(:backup)?$/;

/** 一个功能的自己的 API 或备用 API */
interface KeySlot {
  role: AgentRole;
  backup: boolean;
}
const slotLabel = (s: KeySlot) => `${AGENT_META[s.role].label}${s.backup ? '的备用 API' : ''}`;

/**
 * 以前 Key 按功能存（api:main、api:main:backup，换渠道还是那一个）：改成按渠道 + 地址存（channelKeyId）。
 * 在用的设置先搬（按功能的顺序，主对话最前；自己的 API 先于备用），跟随别的功能时留下的旧设置最后搬；
 * 同一个渠道、同一个地址已经有 Key 时不覆盖，在用的功能 Key 不一样时记下来，告诉你改用了谁的
 */
function migrateRoleKeys(
  routes: AgentRoute[],
  stored: Record<string, string>,
): { keys: Record<string, string>; drop: string[]; conflicts: { loser: KeySlot; winner: KeySlot }[] } {
  const keys: Record<string, string> = {};
  const owner: Record<string, KeySlot> = {};
  const conflicts: { loser: KeySlot; winner: KeySlot }[] = [];
  const drop = Object.keys(stored).filter((k) => {
    const m = ROLE_KEY.exec(k);
    return !!m && (m[1] as string) in AGENT_META;
  });
  if (!drop.length) return { keys, drop, conflicts };
  const inUse = (r: AgentRoute) => !followOf(r);
  const slots = [...routes.filter(inUse), ...routes.filter((r) => !inUse(r))].flatMap((r) => [
    { r, backup: false },
    { r, backup: true },
  ]);
  for (const { r, backup } of slots) {
    const key = stored[apiKeyId(r.role, backup)];
    const api = backup ? r.backup : r.api;
    if (!key || !api) continue;
    const id = channelKeyId(api);
    const have = keys[id] ?? stored[id];
    const winner = owner[id];
    if (have === undefined) {
      keys[id] = key;
      owner[id] = { role: r.role, backup };
    } else if (have !== key && inUse(r) && winner) {
      conflicts.push({ loser: { role: r.role, backup }, winner });
    }
  }
  return { keys, drop, conflicts };
}

/** 设置页里还没保存的 Key（按渠道 + 地址的键，见 channelKeyId）：没改过的读已经保存的 */
export interface KeyDraft {
  get(id: string): string;
  /** 这个渠道 + 地址有没有 Key（改过的、保存过的；改成空的也算有） */
  has(id: string): boolean;
  set(id: string, key: string): void;
  /** 把这些键上改过的写进去（只写用到的：改地址时一路经过的半截地址不写） */
  commit(ids: string[]): void;
}

/** 设置页显示的"上次调用失败"：一句话 + 完整报错 */
export interface CallError {
  at: number;
  summary: string;
  detail: string;
}

/**
 * API 设置（按功能分）：
 * - 每个功能（主对话、番外、向量化、语音合成、生图……）自己选渠道、填地址、模型，可以再设一个备用 API；
 * - 主对话以外的文本功能可以跟随主对话；
 * - 设置存在 settings 表（以后随同步走）；Key 单独存在 secrets 表，只在这台设备上，永远不进同步数据；
 *   Key 按渠道 + 地址存（channelKeyId）：选同一个渠道、同一个地址的功能共用一个 Key，换渠道就换成那个渠道的 Key；
 * - 功能能用时真的调用，不能用时界面继续用演示模型；调用失败的完整报错记在 lastErrors，设置页能看到。
 */
export const useAiStore = defineStore('ai', () => {
  const routes = ref<AgentRoute[]>(completeRoutes([]));
  const keys = reactive<Record<string, string>>({});
  /** 输出修剪规则（SleepTogether 的全局正则）：所有文本功能的回复都过一遍 */
  const outputFilters = ref<string[]>([...DEFAULT_OUTPUT_FILTERS]);
  const textObfuscation = reactive<TextObfuscationSettings>({ ...DEFAULT_TEXT_OBFUSCATION });
  /** 程序自己会说的几句里你改过的（预设编辑页最下面） */
  const lines = ref<Partial<Record<ProgramLineId, string>>>({});
  /** 每个功能上次调用失败的报错（只在内存里）；之后成功了就清掉 */
  const lastErrors = reactive<Partial<Record<AgentRole, CallError>>>({});

  const settingsSaver = autoSave(
    'settings',
    () => [
      { key: 'apiFeatures', value: routes.value },
      { key: 'outputFilters', value: outputFilters.value },
      { key: 'textObfuscation', value: { ...textObfuscation } },
      { key: 'programLines', value: { ...lines.value } },
    ],
    () => [routes.value, outputFilters.value, textObfuscation, lines.value],
    {
      // 别的设备改了 API 设置（同步；Key 不同步，各自在自己的设备上填）：放进来
      apply: (changes) => {
        for (const c of changes) {
          if (c.deleted) continue;
          if (c.key === 'apiFeatures' && Array.isArray(c.value)) routes.value = completeRoutes(c.value as Partial<AgentRoute>[]);
          else if (c.key === 'outputFilters' && Array.isArray(c.value)) setOutputFilters(c.value as string[]);
          else if (c.key === 'programLines') setLines((c.value ?? {}) as typeof lines.value);
          else if (c.key === 'textObfuscation') Object.assign(textObfuscation, DEFAULT_TEXT_OBFUSCATION, c.value);
        }
      },
    },
  );
  const secretSaver = autoSave(
    'secrets',
    () => Object.entries(keys).filter(([, v]) => !!v).map(([key, value]) => ({ key, value })),
    () => ({ ...keys }),
    200,
  );

  const config: AgentConfig = {
    routes: () => routes.value,
    textObfuscation: () => textObfuscation,
    keyOf: (id) => keys[id] || null,
    keyFor: (api) => keyFor(api),
    // 服务商不让浏览器直连（或设置里打开了"经云端 Hub 转发"）：请求经自己的 Hub 转发。
    // 她的回复（generate() 登记过的）在连着 Hub 时交给 Hub 接着要，切到后台也不停（services/replyRelay.ts）
    transportFor: (api) => withReplyRelay(viaHub(api) ? useHubStore().relay : undefined),
  };

  function noteError(role: AgentRole, e: unknown) {
    lastErrors[role] = { at: Date.now(), summary: errorText(e), detail: errorReport(e) };
  }

  // 换备用 API 时提示一下（同 math-reader 的"主要 API 失败，改用备用 API"）；失败的完整报错记下来，设置页能看到
  let lastFailoverToast = 0;
  const system = markRaw(
    new AgentSystem({
      config,
      audioCache: new MemoryAudioCache(64),
      onFailover: (role, from, to, error) => {
        noteError(role, error);
        if (Date.now() - lastFailoverToast < 3000) return;
        lastFailoverToast = Date.now();
        showToast({ message: `${AGENT_META[role].label}：${from.endpoint.name} 调用失败，改用${to.endpoint.name}…\n完整报错在"我的 → API 设置"里`, duration: 3000 });
      },
      onCall: (role, o) => {
        if (o.ok) {
          if (!o.fellBack) delete lastErrors[role];
        } else if (!isAbortError(o.error)) {
          noteError(role, o.error);
        }
      },
    }),
  );

  async function hydrate() {
    const [saved, savedFilters, secrets, legacyConns, legacyRoutes, legacySlots, savedObfuscation, savedLines] = await Promise.all([
      getOne<Partial<AgentRoute>[]>('settings', 'apiFeatures'),
      getOne<string[]>('settings', 'outputFilters'),
      getEntries<string>('secrets'),
      getOne<LegacyConnection[]>('settings', 'connections'),
      getOne<LegacyRoute[]>('settings', 'routes'),
      getOne<LegacySlots>('settings', 'apiSlots'),
      getOne<Partial<TextObfuscationSettings>>('settings', 'textObfuscation'),
      getOne<Partial<Record<ProgramLineId, string>>>('settings', 'programLines'),
    ]);
    setLines(savedLines ?? {});
    const stored: Record<string, string> = {};
    for (const { key, value } of secrets) if (typeof value === 'string' && value) stored[key] = value;
    if (Array.isArray(saved)) {
      routes.value = completeRoutes(saved);
      for (const [k, v] of Object.entries(stored)) if (k.startsWith('api:')) keys[k] = v;
      // 以前 Key 按功能存：搬到按渠道存，旧的删掉（只做一次：搬完就没有按功能存的了）
      const moved = migrateRoleKeys(routes.value, stored);
      if (moved.drop.length) {
        for (const k of moved.drop) delete keys[k];
        Object.assign(keys, moved.keys);
        await write(
          'secrets',
          Object.entries(moved.keys).map(([key, value]) => ({ key, value })),
          moved.drop,
        );
        if (moved.conflicts.length) {
          void showDialog({
            title: 'Key 改成按渠道保存了',
            message: `同一个渠道、同一个地址现在只存一个 Key，所有功能共用。下面这些原来填的 Key 和别的功能不一样，现在改用了括号里那个的：\n${moved.conflicts
              .map((c) => `${slotLabel(c.loser)}（${slotLabel(c.winner)}）`)
              .join('\n')}\n不对的话到"我的 → API 设置"里重新填。`,
            messageAlign: 'left',
          });
        }
      }
      // 主动消息以前默认每天 10 万 token 上限：还是这个默认值的去掉（自己改过的不动），只做一次
      if (!(await getOne<boolean>('settings', 'proactiveBudgetCleared'))) {
        const p = routeOf('proactive');
        if (p.dailyTokenBudget === 100_000) delete p.dailyTokenBudget;
        // 自动保存在读完以后才开始，这里自己写回去
        await write('settings', [
          { key: 'apiFeatures', value: clone(routes.value) },
          { key: 'proactiveBudgetCleared', value: true },
        ]);
      }
      // 总结以前默认每天 20 万 token 上限：记忆不设每日上限，还是这个默认值的去掉，只做一次
      if (!(await getOne<boolean>('settings', 'summaryBudgetCleared'))) {
        const s = routeOf('summary');
        if (s.dailyTokenBudget === 200_000) delete s.dailyTokenBudget;
        await write('settings', [
          { key: 'apiFeatures', value: clone(routes.value) },
          { key: 'summaryBudgetCleared', value: true },
        ]);
      }
    } else if (Array.isArray(legacyConns)) {
      // 以前按连接分的设置：转成按功能分，Key 跟着搬过来；旧的连接、分配和 Key 删掉
      const m = legacyMigrate(legacyConns, Array.isArray(legacyRoutes) ? legacyRoutes : [], legacySlots, stored);
      routes.value = m.routes;
      Object.assign(keys, m.keys);
      await write('settings', [{ key: 'apiFeatures', value: clone(routes.value) }], ['connections', 'routes', 'apiSlots']);
      await write(
        'secrets',
        Object.entries(m.keys).map(([key, value]) => ({ key, value })),
        Object.keys(stored).filter((k) => !k.startsWith('api:') && !k.startsWith('hub:') && !k.startsWith('svc:')),
      );
    }
    if (Array.isArray(savedFilters)) setOutputFilters(savedFilters);
    Object.assign(textObfuscation, savedObfuscation);
    settingsSaver.start();
    secretSaver.start();
  }

  function routeOf(role: AgentRole): AgentRoute {
    return routes.value.find((r) => r.role === role) as AgentRoute;
  }

  /**
   * 服装参考（生图设置，默认开）：关着时节律里今天穿的那套、你常穿的那套都不给模型（生图、聊天、约会），
   * 不然聊天里写进 [cg:] 的还是那一套，衣服永远只有一身。朋友圈、社群始终参考衣着，不看这个开关
   */
  function outfitRef(): boolean {
    return routeOf('image')?.imageStyle?.outfitRef !== false;
  }

  /** 实际提供 API 的设置（跟随主对话时是主对话的） */
  function effectiveRoute(role: AgentRole): AgentRoute {
    return routeOf(system.router.source(role));
  }

  /** 按 secrets 表的键读 Key（渠道的键见 channelKeyId） */
  function keyOf(id: string): string | null {
    return keys[id] || null;
  }

  function setKey(id: string, key: string | null) {
    const k = key?.trim();
    if (k) keys[id] = k;
    else delete keys[id];
  }

  /** 这个 API 用的 Key：按渠道 + 地址存的那个，所有功能共用 */
  function keyFor(api: FeatureApi | null | undefined): string | null {
    return api ? keyOf(channelKeyId(api)) : null;
  }

  /** 填上这个渠道 + 地址的 Key（空的删掉）：用同一个渠道、同一个地址的功能都跟着换 */
  function setKeyFor(api: FeatureApi, key: string | null) {
    setKey(channelKeyId(api), key);
  }

  /** 一个功能实际用的 Key（跟随别的功能时是那个功能的）；backup 是备用 API 的 */
  function routeKey(role: AgentRole, backup = false): string | null {
    const r = effectiveRoute(role);
    return keyFor(backup ? r?.backup : r?.api);
  }

  function keyDraft(): KeyDraft {
    const edits = reactive<Record<string, string>>({});
    return {
      get: (id) => (id in edits ? (edits[id] as string) : keyOf(id) ?? ''),
      has: (id) => (id in edits ? true : !!keyOf(id)),
      set: (id, key) => {
        edits[id] = key;
      },
      commit: (ids) => {
        for (const id of new Set(ids)) if (id in edits) setKey(id, edits[id] as string);
      },
    };
  }

  function saveRoute(r: AgentRoute) {
    const i = routes.value.findIndex((x) => x.role === r.role);
    if (i >= 0) routes.value[i] = clone(r);
  }

  function setOutputFilters(patterns: string[]) {
    outputFilters.value = patterns.map((x) => x.trim()).filter(Boolean);
    system.setOutputFilters(outputFilters.value);
  }

  /** 改程序自己会说的一句；空着或和原来一样就是用原来的 */
  function setLines(next: Partial<Record<ProgramLineId, string>>) {
    lines.value = { ...next };
    setProgramLines(lines.value);
  }

  function status(role: AgentRole): RouteStatus {
    return system.status(role);
  }

  function isLive(role: AgentRole): boolean {
    return system.status(role).live;
  }

  /** 文本功能这次会用的模型（主对话请求体里的 model）；不能用时为空 */
  function chatModelOf(role: AgentRole): string {
    try {
      return system.router.attempts(role)[0]?.endpoint.model ?? '';
    } catch {
      return '';
    }
  }

  /** "Claude · claude-opus-5-5"：功能卡片上的一行 */
  function apiLine(role: AgentRole, api: FeatureApi | null | undefined): string {
    if (!api) return '还没设置';
    return `${apiLabel(api, role)} · ${api.model || '未选模型'}`;
  }

  /**
   * 用设置 + Key 拼一个端点（测试连接、拉模型列表；设置可能还没保存）。
   * 没填 Key 也照样拼：让服务端说哪里不对（它的原话比"还没填 Key"更有用）。
   * listing：拉模型列表用，不需要选好模型。拼不出来（没填地址、渠道做不了这件事）时返回原因
   */
  function endpointOf(api: FeatureApi, role: AgentRole, key: string | null, opts: { backup?: boolean; listing?: boolean } = {}): Endpoint | { reason: string } {
    const target = opts.listing && !api.model.trim() ? { ...api, model: '-' } : api;
    const r = endpointOfApi(target, role, key || 'x', { backup: opts.backup });
    if ('reason' in r) return { reason: r.reason };
    return { ...r.endpoint, key: key?.trim() || null, model: opts.listing ? api.model.trim() : r.endpoint.model, transport: config.transportFor?.(api) };
  }

  return {
    routes,
    outputFilters,
    textObfuscation,
    lines,
    setLines,
    lastErrors,
    system,
    hydrate,
    routeOf,
    outfitRef,
    effectiveRoute,
    keyOf,
    setKey,
    keyFor,
    setKeyFor,
    routeKey,
    keyDraft,
    saveRoute,
    setOutputFilters,
    status,
    isLive,
    chatModelOf,
    apiLine,
    endpointOf,
  };
});
