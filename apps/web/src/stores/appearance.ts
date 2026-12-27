import type { ChatBackground } from '@app/shared';
import { defineStore } from 'pinia';
import { computed, reactive, watch } from 'vue';
import { APPEARANCE_STORAGE_KEY, DEFAULT_APP_ICON, applyAppIcon, readAppIcon, type AppIconId } from '@/appIcon';
import { invalidateInstallPrompt } from '@/pwa';
import { useAppStore } from './app';
import { screenState } from '@/screen';
import { DEFAULT_PALETTE, EINK_VARS, chatOnlyVars, paletteVars, realVars, seedsOf, type PaletteId } from '@/theme/palettes';
import { realAccentPalette } from '@/utils/color';
import { uid } from '@/utils/id';
import { compressImage } from '@/utils/image';

/**
 * 外观：配色（白天 / 夜里）、点缀色来源、真实风格（参考微信）、字号、聊天背景、自己上传的头像。
 * 骨架阶段存在本机 localStorage（图片压缩后单独存）；M1 起改存 IndexedDB，
 * 图片按内容哈希传到 R2，随 Chat.background、Character.avatar、Persona.avatar 同步到其他设备。
 */
const KEY = APPEARANCE_STORAGE_KEY;
const IMG_PREFIX = 'ai-mobile:img:';

export const DEFAULT_BACKGROUND: Omit<ChatBackground, 'assetKey'> = { dim: 30, blur: 0 };

/** 字号（%）：能调的范围。最大值改了，fontScale.ts 里封顶的那一档跟着看一下 */
export const FONT_SCALE_RANGE = { min: 90, max: 140, step: 5, normal: 100 } as const;

function clampFontScale(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return FONT_SCALE_RANGE.normal;
  const { min, max, step } = FONT_SCALE_RANGE;
  return Math.min(max, Math.max(min, Math.round(n / step) * step));
}

interface Stored {
  appIcon: AppIconId;
  dayPalette: PaletteId;
  nightPalette: PaletteId;
  /** 白天和夜里分开选配色 */
  splitPalettes: boolean;
  accentFrom: 'character' | 'palette';
  /**
   * 真实风格：界面参考微信——绿气泡、圆角方头像、居中标题的实色顶栏、白底列表、"按住 说话"的输入栏。
   * 开着时配色、点缀色用微信的（选的配色、点缀色留着，关掉后恢复）；<html> 上挂 .real-style，各组件的样式看它
   */
  realStyle: boolean;
  /**
   * 字号（%，100 = 标准）：有的设备上字太小。写到 <html> 的 --font-scale 上，样式表里的 font-size 构建时都乘上它（fontScale.ts）。
   * 每台设备屏幕不一样，存在本机
   */
  fontScale: number;
  chatBackground: ChatBackground | null;
  /** 单个聊天的背景（chatId → 背景）；assetKey 为空 = 这个聊天不用背景图 */
  chatBackgrounds: Record<string, ChatBackground>;
  /** 自己上传的头像：`character:<id>` / `persona:<id>` → 图片 key */
  avatars: Record<string, string>;
}

const DEFAULTS: Stored = {
  appIcon: DEFAULT_APP_ICON,
  dayPalette: DEFAULT_PALETTE,
  nightPalette: DEFAULT_PALETTE,
  splitPalettes: false,
  accentFrom: 'character',
  realStyle: false,
  fontScale: FONT_SCALE_RANGE.normal,
  chatBackground: null,
  chatBackgrounds: {},
  avatars: {},
};

function readJson<T>(key: string): Partial<T> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Partial<T>) : {};
  } catch {
    return {};
  }
}

function tryWrite(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export type AvatarOwner = 'character' | 'persona';

export const useAppearanceStore = defineStore('appearance', () => {
  const app = useAppStore();
  const s = reactive<Stored>({ ...DEFAULTS, ...readJson<Stored>(KEY), appIcon: readAppIcon() });
  s.fontScale = clampFontScale(s.fontScale);
  /** 图片 key → data URL（内存里一份，localStorage 里一份） */
  const images = reactive<Record<string, string>>({});

  function referencedKeys(): string[] {
    return [s.chatBackground?.assetKey, ...Object.values(s.chatBackgrounds).map((b) => b.assetKey), ...Object.values(s.avatars)].filter(
      (k): k is string => !!k,
    );
  }

  // 启动：读回用到的图片，清掉没人用的
  for (const k of referencedKeys()) {
    try {
      const url = localStorage.getItem(IMG_PREFIX + k);
      if (url) images[k] = url;
    } catch {
      // 读不了就算了，界面会退回默认样子
    }
  }
  try {
    const used = new Set(referencedKeys());
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(IMG_PREFIX) && !used.has(k.slice(IMG_PREFIX.length))) localStorage.removeItem(k);
    }
  } catch {
    // 忽略
  }

  /** 存设置；返回 false 表示本机存不下（这次打开仍然有效） */
  function persist(): boolean {
    return tryWrite(KEY, JSON.stringify(s));
  }

  function setAppIcon(id: AppIconId): boolean {
    if (s.appIcon !== id) invalidateInstallPrompt();
    s.appIcon = id;
    applyAppIcon(id);
    return persist();
  }

  /** 存一张图，返回 key 和是否存进了本机 */
  function putImage(dataUrl: string): { key: string; saved: boolean } {
    const key = uid('img');
    images[key] = dataUrl;
    return { key, saved: tryWrite(IMG_PREFIX + key, dataUrl) };
  }

  /** 没有任何地方再用这张图时删掉 */
  function dropImage(key: string | null | undefined) {
    if (!key || referencedKeys().includes(key)) return;
    delete images[key];
    try {
      localStorage.removeItem(IMG_PREFIX + key);
    } catch {
      // 忽略
    }
  }

  function imageUrl(key: string | null | undefined): string | null {
    return key ? (images[key] ?? null) : null;
  }

  // —— 配色 ——
  const paletteId = computed<PaletteId>(() => (app.resolvedTheme === 'dark' ? s.nightPalette : s.dayPalette));
  /** 现在是不是照着微信的样子：外观里开了真实风格，或者在对话专注主题里（它自己就是微信的样子，不改外观里的开关） */
  const real = computed(() => s.realStyle || app.chatOnly);
  const paletteAccent = computed(() => seedsOf(paletteId.value, app.resolvedTheme).accent);

  function setPalette(id: PaletteId, which: 'both' | 'day' | 'night' = 'both') {
    if (which !== 'night') s.dayPalette = id;
    if (which !== 'day') s.nightPalette = id;
    persist();
  }
  function setSplit(on: boolean) {
    s.splitPalettes = on;
    if (!on) s.nightPalette = s.dayPalette;
    persist();
  }
  function setAccentFrom(v: Stored['accentFrom']) {
    s.accentFrom = v;
    persist();
  }
  function setRealStyle(on: boolean) {
    s.realStyle = on;
    persist();
  }
  function setFontScale(v: number) {
    s.fontScale = clampFontScale(v);
    persist();
  }

  // 把配色变量注入到 <html>：默认配色不注入，用 tokens.css；墨水屏模式不管选的哪套，都注入纸白的那一份；
  // 真实风格注入微信的那一份（墨水屏开着时还是纸白）。真实风格的形状（气泡、头像、顶栏……）看 <html> 上的 .real-style，
  // 对话专注主题再加 .chat-only：尺寸、颜色照着微信截图量的
  const root = document.documentElement;
  let injected: string[] = [];
  watch(
    [paletteId, () => app.resolvedTheme, () => screenState.eink, real, () => app.chatOnly],
    ([id, mode, eink, wechat, chatOnly]) => {
      for (const k of injected) root.style.removeProperty(k);
      // 真实风格的微信绿也挂在 <html> 上：挂到 body 上的弹层（每日打卡、对话框、提示）不在 AccentScope 里面，也要是绿的
      const wechatVars = chatOnly ? chatOnlyVars(mode) : realVars(mode);
      const vars = eink ? EINK_VARS : wechat ? { ...wechatVars, ...realAccentPalette(mode) } : paletteVars(id, mode);
      injected = vars ? Object.keys(vars) : [];
      if (vars) for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
      root.classList.toggle('real-style', wechat);
      root.classList.toggle('chat-only', chatOnly);
      // 地址栏、状态栏和顶栏连成一片
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', eink ? '#ffffff' : wechat ? wechatVars['--bar']! : seedsOf(id, mode).bg);
    },
    { immediate: true },
  );

  // 字号：标准时不写，用 tokens.css 里的 1
  watch(
    () => s.fontScale,
    (v) => {
      if (v === FONT_SCALE_RANGE.normal) root.style.removeProperty('--font-scale');
      else root.style.setProperty('--font-scale', String(v / 100));
    },
    { immediate: true },
  );

  // —— 聊天背景 ——
  /** 某个聊天实际用的背景（单独设的 → 通用的） */
  function backgroundOf(chatId?: string | null): ChatBackground | null {
    if (chatId && s.chatBackgrounds[chatId]) return s.chatBackgrounds[chatId] ?? null;
    return s.chatBackground;
  }
  function hasOwnBackground(chatId: string) {
    return !!s.chatBackgrounds[chatId];
  }

  /** scope：'global' 或某个 chatId */
  async function pickBackground(scope: string, file: Blob): Promise<boolean> {
    const dataUrl = await compressImage(file, { max: 1440 });
    const { key, saved } = putImage(dataUrl);
    const prev = scope === 'global' ? s.chatBackground : s.chatBackgrounds[scope];
    const next: ChatBackground = { ...DEFAULT_BACKGROUND, ...(prev ? { dim: prev.dim, blur: prev.blur } : {}), assetKey: key };
    if (scope === 'global') s.chatBackground = next;
    else s.chatBackgrounds[scope] = next;
    dropImage(prev?.assetKey);
    return persist() && saved;
  }

  /** 调遮罩 / 模糊。在单个聊天里调、而它原本跟随通用背景时，就给它单独存一份 */
  function tuneBackground(scope: string, patch: Partial<Pick<ChatBackground, 'dim' | 'blur'>>) {
    if (scope === 'global') {
      if (s.chatBackground) Object.assign(s.chatBackground, patch);
    } else {
      const own = s.chatBackgrounds[scope];
      if (own) Object.assign(own, patch);
      else if (s.chatBackground) s.chatBackgrounds[scope] = { ...s.chatBackground, ...patch };
    }
    persist();
  }

  /** 不用背景图：通用的直接清掉；单个聊天记成"这个聊天不用图" */
  function clearBackground(scope: string) {
    const prev = scope === 'global' ? s.chatBackground : s.chatBackgrounds[scope];
    if (scope === 'global') s.chatBackground = null;
    else s.chatBackgrounds[scope] = { ...DEFAULT_BACKGROUND, assetKey: null };
    dropImage(prev?.assetKey);
    persist();
  }

  /** 单个聊天恢复成跟随通用背景 */
  function resetBackground(chatId: string) {
    const prev = s.chatBackgrounds[chatId];
    delete s.chatBackgrounds[chatId];
    dropImage(prev?.assetKey);
    persist();
  }

  // —— 头像 ——
  function avatarKey(owner: AvatarOwner, id: string): string | null {
    return s.avatars[`${owner}:${id}`] ?? null;
  }
  async function pickAvatar(owner: AvatarOwner, id: string, file: Blob): Promise<boolean> {
    const dataUrl = await compressImage(file, { max: 320, square: true, quality: 0.86 });
    const { key, saved } = putImage(dataUrl);
    const prev = s.avatars[`${owner}:${id}`];
    s.avatars[`${owner}:${id}`] = key;
    dropImage(prev);
    return persist() && saved;
  }
  function resetAvatar(owner: AvatarOwner, id: string) {
    const prev = s.avatars[`${owner}:${id}`];
    delete s.avatars[`${owner}:${id}`];
    dropImage(prev);
    persist();
  }

  return {
    settings: s,
    real,
    setAppIcon,
    paletteId,
    paletteAccent,
    setPalette,
    setSplit,
    setAccentFrom,
    setRealStyle,
    setFontScale,
    imageUrl,
    backgroundOf,
    hasOwnBackground,
    pickBackground,
    tuneBackground,
    clearBackground,
    resetBackground,
    avatarKey,
    pickAvatar,
    resetAvatar,
  };
});
