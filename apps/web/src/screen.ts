import { reactive, watchEffect } from 'vue';
import { isStandalone } from './pwa';

/**
 * 各种屏幕（设计文档 §15「各种屏幕」）：手机、横过来的手机、Boox 墨水屏（Palma、7 寸、10 寸、13 寸）、
 * iPad（含分屏、台前调度）、电脑。
 *
 * 按 App 能用的宽度分三档，<html> 上挂对应的类，样式和组件都看这里（组件里用 screenState）：
 * - 手机（宽 < 600）：一栏铺满，底部页签（和以前一样）；
 * - 平板（600 ≤ 宽 < 1000：iPad 竖屏、Boox 7–10 寸、横过来的手机）：页签换成左侧导航栏（.has-rail），一栏，内容居中限宽；
 * - 宽屏（宽 ≥ 1000：iPad 横屏、Boox 13 寸、电脑）：再加上 消息、我的 两栏并排（.has-split）：左边列表，右边聊天 / 设置页。
 * 另外：
 * - 矮屏（高 < 520，横过来的手机）：.is-short，导航栏、弹层收紧；
 * - 「我的 → 外观 → 界面布局」选了"手机宽度"：不管屏幕多宽都按手机排，宽屏上居中一条 480px 的手机列（以前的样子，.phone-column）；
 * - 墨水屏（Boox 等）：.eink，不放动画、不用毛玻璃和阴影，纸白高对比配色。默认自己认（认得出 Boox），外观里也能手动开关。
 */

/** 分档的宽度（px）。样式表里的 @media 用同样的数（base.css 里搜 600 / 1000） */
export const BREAKPOINT = { rail: 600, split: 1000, short: 520 } as const;

export type LayoutMode = 'auto' | 'phone';
export type EinkSetting = 'auto' | 'on' | 'off';

const LAYOUT_KEY = 'ai-mobile:layout';
const EINK_KEY = 'ai-mobile:eink';
/** 上次认出来是不是墨水屏：下次打开在第一次排版前就用上，不用等异步的型号查询 */
const EINK_SEEN_KEY = 'ai-mobile:eink-seen';

function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeLocal(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // 无痕模式等情况下 localStorage 不可用：这次打开仍然有效
  }
}

function readLayout(): LayoutMode {
  return readLocal(LAYOUT_KEY) === 'phone' ? 'phone' : 'auto';
}
function readEink(): EinkSetting {
  const v = readLocal(EINK_KEY);
  return v === 'on' || v === 'off' ? v : 'auto';
}

export const screenState = reactive({
  /** 窗口够宽（≥ 600）：底部页签换成左侧导航栏 */
  wide: false,
  /** 窗口很宽（≥ 1000）：消息、我的 左右两栏 */
  wider: false,
  /** 窗口很矮（< 520） */
  short: false,
  /** 窗口横着（宽 > 高） */
  landscape: false,
  /** 外观里选的界面布局 */
  layout: readLayout(),
  /** 外观里选的墨水屏模式 */
  einkSetting: readEink(),
  /** 认出来这台设备是墨水屏（Boox 等） */
  einkDetected: readLocal(EINK_SEEN_KEY) === '1',
  /** 认出来的型号（外观里写给你看，认错了好知道为什么） */
  model: '',
  /** 下面三个是最后用的：页签在左边 / 两栏并排 / 墨水屏 */
  rail: false,
  split: false,
  eink: false,
});

/** 手机还是平板：看整块屏幕较短的那条边（不看窗口：iPad 分屏、电脑窗口拉窄了也还是平板、电脑） */
export function isPhoneScreen(): boolean {
  if (typeof screen === 'undefined') return false;
  return Math.min(screen.width, screen.height) < BREAKPOINT.rail;
}

// —— 墨水屏 ——

/**
 * Boox（文石）各型号（Android 的 Build.MODEL）：NoteAir3C、Note5、NoteX3、NoteMax、Nova3Color、NovaAirC、MaxLumi2、
 * Poke5、Leaf3C、Page、Palma、TabUltraCPro、TabMiniC、TabX、Go103、GoColor7……以及更早的 Kon-Tiki、Faust、Darwin、
 * Livingstone、Lomonosov、Chaucer、MonteCristo、Caesar、Columbus、Vasco。写得宽一点：空格、大小写、后缀（C / Pro / Plus / Lite）都认。
 */
const BOOX_MODEL =
  /^(?:onyx\s*)?(?:boox\s*)?(?:note\s?(?:air\s?\d?\s?(?:c|p|plus)?|max|x\s?\d?|pro|plus|[1-5](?:\s?(?:c|pro|plus))?)|nova\s?(?:air\s?\d?\s?c?|pro|\d+(?:\s?color)?)|max\s?(?:lumi\s?\d?|\d+)|poke\s?\d*(?:\s?(?:s|pro|lite))?|leaf\s?\d*\s?c?|page|palma\s?\d*|tab\s?(?:ultra(?:\s?c)?(?:\s?pro)?|mini\s?c?|x\s?c?)|go\s?(?:color\s?)?\d+(?:\.\d)?|kon-?tiki\s?\d?|faust\s?\d?|darwin\s?\d*|livingstone\s?\d?|lomonosov|chaucer|monte\s?cristo\s?\d?|caesar\s?\d?|columbus\s?\d?|vasco.*)$/i;
/** 别家的墨水屏（墨案 inkPalm、Meebook、Bigme、汉王、海信阅读手机……）：UA 或型号里带这些字 */
const EINK_WORDS = /\b(?:boox|onyx|e-?ink|epaper|e-paper|inkpalm|moaan|meebook|bigme|hanvon|ireader\s?(?:smart|ocean|light)|hisense\s?a\d)\b/i;

/** UA 里 Android 后面的型号（Chrome 新版把它简化成 "K"，那就只能等 userAgentData） */
function modelFromUa(ua: string): string {
  const m = /Android[^;)]*;\s*(?:[a-z]{2}[-_][a-z]{2};\s*)?([^;)]+?)(?:\s+Build\/|\s*[;)])/i.exec(ua);
  return m?.[1]?.trim() ?? '';
}

function looksEink(model: string, ua: string): boolean {
  if (model && model !== 'K' && BOOX_MODEL.test(model)) return true;
  return EINK_WORDS.test(model) || EINK_WORDS.test(ua);
}

function mediaSaysEink(): boolean {
  try {
    // 媒体查询本来就有这一条：刷新慢的屏幕（墨水屏）报 update: slow；黑白屏报 monochrome
    return matchMedia('(update: slow)').matches || matchMedia('(monochrome)').matches;
  } catch {
    return false;
  }
}

async function detectEink() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  let model = modelFromUa(ua);
  let found = looksEink(model, ua) || mediaSaysEink();
  // Chrome 把 UA 里的型号藏起来了（Android 10; K），型号要单独问
  const uaData = (navigator as Navigator & { userAgentData?: { getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string }> } }).userAgentData;
  if (!found && uaData?.getHighEntropyValues) {
    try {
      const v = await uaData.getHighEntropyValues(['model']);
      if (v.model) {
        model = v.model;
        found = looksEink(model, ua);
      }
    } catch {
      // 不给问
    }
  }
  screenState.model = model && model !== 'K' ? model : '';
  screenState.einkDetected = found;
  writeLocal(EINK_SEEN_KEY, found ? '1' : null);
}

export function setLayoutMode(mode: LayoutMode) {
  screenState.layout = mode;
  writeLocal(LAYOUT_KEY, mode === 'auto' ? null : mode);
}

export function setEinkSetting(v: EinkSetting) {
  screenState.einkSetting = v;
  writeLocal(EINK_KEY, v === 'auto' ? null : v);
}

let motionQuery: MediaQueryList | null = null;
/** 动画能不能省：系统说了少动画，或者是墨水屏（墨水屏刷不过来，动起来只剩残影）。每帧都能调，不费事 */
export function reduceMotion(): boolean {
  if (screenState.eink) return true;
  try {
    motionQuery ??= matchMedia('(prefers-reduced-motion: reduce)');
    return motionQuery.matches;
  } catch {
    return false;
  }
}

/** 墨水屏上动画帧最快多久一帧（毫秒）：一秒 10 帧 */
export const EINK_FRAME_MS = 100;

/**
 * 墨水屏：动画帧（requestAnimationFrame）最多一秒 10 次。墨水屏本来就刷不了那么快，刷得越勤残影越重、越费电；
 * 呼吸引导、唱片转、拖动排序、3D 小屋这些照样会动，只是一格一格地动。不是墨水屏时原样交给浏览器。
 */
function throttleFramesOnEink() {
  const native = window.requestAnimationFrame.bind(window);
  const cancelNative = window.cancelAnimationFrame.bind(window);
  /** 等着下一帧的回调。id 用负数，和浏览器自己给的分开 */
  const waiting = new Map<number, FrameRequestCallback>();
  let nextId = -1;
  let timer = 0;
  let last = 0;
  const flush = (t: number) => {
    timer = 0;
    last = performance.now();
    const due = [...waiting.values()];
    waiting.clear();
    for (const cb of due) {
      try {
        cb(t);
      } catch (e) {
        // 和浏览器一样：一个回调出错不耽误别的，错误照常报出去
        setTimeout(() => {
          throw e;
        });
      }
    }
  };
  window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    if (!screenState.eink) return native(cb);
    const id = nextId--;
    waiting.set(id, cb);
    if (!timer) timer = window.setTimeout(() => native(flush), Math.max(0, EINK_FRAME_MS - (performance.now() - last)));
    return id;
  };
  window.cancelAnimationFrame = (id: number) => {
    if (id < 0) waiting.delete(id);
    else cancelNative(id);
  };
}

// —— 屏幕方向 ——

type LockableOrientation = ScreenOrientation & { lock?: (o: string) => Promise<void>; unlock?: () => void };

/**
 * 装成 App 以后的方向：manifest 写的是 any（平板、Boox、电脑横竖都行），手机在这里锁回竖屏（和以前一样）。
 * 浏览器里打开的、iPhone / iPad（不认这个）都不动；锁不上（浏览器不给）也不要紧，横屏的手机照样排得开。
 * 一起观影进放映厅锁横屏，出来时调这个恢复。
 */
export function restoreOrientation() {
  if (typeof screen === 'undefined' || !isStandalone()) return;
  const o = screen.orientation as LockableOrientation | undefined;
  if (!o?.lock) return;
  void o.lock(isPhoneScreen() ? 'portrait' : 'any').catch(() => undefined);
}

// —— 装上 ——

function watchMedia(query: string, set: (v: boolean) => void) {
  try {
    const m = matchMedia(query);
    set(m.matches);
    m.addEventListener?.('change', (e) => set(e.matches));
  } catch {
    set(false);
  }
}

let installed = false;

/** main.ts 挂载之前调一次：按窗口大小、设置在 <html> 上挂类，之后跟着窗口变 */
export function installScreen() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  watchMedia(`(min-width: ${BREAKPOINT.rail}px)`, (v) => (screenState.wide = v));
  watchMedia(`(min-width: ${BREAKPOINT.split}px)`, (v) => (screenState.wider = v));
  watchMedia(`(max-height: ${BREAKPOINT.short - 0.02}px)`, (v) => (screenState.short = v));
  watchMedia('(orientation: landscape)', (v) => (screenState.landscape = v));

  const root = document.documentElement;
  // iPhone / iPad 主屏幕上打开的 App（index.html 里说的那种排版）
  root.classList.toggle('ios-app', (navigator as Navigator & { standalone?: boolean }).standalone === true);
  watchEffect(() => {
    const phoneColumn = screenState.layout === 'phone';
    screenState.rail = !phoneColumn && screenState.wide;
    screenState.split = !phoneColumn && screenState.wider;
    screenState.eink = screenState.einkSetting === 'on' || (screenState.einkSetting === 'auto' && screenState.einkDetected);
    root.classList.toggle('has-rail', screenState.rail);
    root.classList.toggle('has-split', screenState.split);
    root.classList.toggle('is-short', screenState.short);
    root.classList.toggle('phone-column', phoneColumn);
    root.classList.toggle('eink', screenState.eink);
  });

  throttleFramesOnEink();
  void detectEink();
  restoreOrientation();
  // 折叠屏打开 / 合上，屏幕变了：手机、平板可能换了
  let wasPhone = isPhoneScreen();
  window.addEventListener('resize', () => {
    const phone = isPhoneScreen();
    if (phone === wasPhone) return;
    wasPhone = phone;
    restoreOrientation();
  });
}
