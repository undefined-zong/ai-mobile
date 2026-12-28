import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { screenState } from '@/screen';
import type { ThemeName } from '@/utils/color';

export type ThemeSetting = 'system' | 'dark' | 'light';

const THEME_KEY = 'ai-mobile:theme';

function readThemeSetting(): ThemeSetting {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'dark' || v === 'light' || v === 'system') return v;
  } catch {
    // 无痕模式等情况下 localStorage 不可用
  }
  return 'system';
}

/**
 * 主题（首页长什么样，和昼 / 夜配色无关）：
 * - classic 经典：消息是首页，"地图"页签里看她的世界、选活动
 * - pixel 像素小镇："世界"页签是首页，上面是她的像素小镇，下面一键直达
 * - focus 聚焦：打开就是她（她此刻在的地方、她刚说的话），长回复可以滚动阅读，"一起"就地开始；地图是像素小镇，别的页面放在两侧
 * - talk 对话专注：没有页签，只有消息页和聊天；聊天的气泡是真实风格（仿微信）的样子，左右不留边；消息页右上角一个很淡的开关退出
 * 只存在这台设备上，和配色设置一样
 */
export type HomeTheme = 'classic' | 'pixel' | 'focus' | 'talk';
export const HOME_THEME_LABEL: Record<HomeTheme, string> = { classic: '经典', pixel: '像素小镇', focus: '聚焦', talk: '对话专注' };
/** 各主题的首页 */
const HOME_PATH: Record<HomeTheme, string> = { classic: '/chats', pixel: '/world', focus: '/focus', talk: '/chats' };
/** "地图"入口跟随主题：像素小镇和聚焦都去她的像素小镇，"我的世界"的真实地图仍是 /map；对话专注跟着进来之前的主题 */
const MAP_PATH: Record<Exclude<HomeTheme, 'talk'>, string> = { classic: '/map', pixel: '/world', focus: '/world' };
const HOME_THEME_KEY = 'ai-mobile:home-theme';
/** 进对话专注之前是哪种主题：退出时回到它 */
const BEFORE_TALK_KEY = 'ai-mobile:home-theme-before-talk';

function readHomeTheme(key: string): HomeTheme {
  try {
    const v = localStorage.getItem(key);
    if (v && Object.hasOwn(HOME_THEME_LABEL, v)) return v as HomeTheme;
  } catch {
    // 无痕模式等情况下 localStorage 不可用
  }
  return 'classic';
}

/** 立绘调试：打开后有立绘的画面都出调整抓手（StageView），只存在这台设备上 */
const FIGURE_TUNING_KEY = 'ai-mobile:figure-tuning';

function readFigureTuning(): boolean {
  try {
    return localStorage.getItem(FIGURE_TUNING_KEY) === '1';
  } catch {
    return false;
  }
}

export interface Banner {
  id: number;
  characterId: string;
  title: string;
  text: string;
  /** 点横幅去哪 */
  to: string;
  icon?: string;
}

export const useAppStore = defineStore('app', () => {
  const root = document.documentElement;
  const themeSetting = ref<ThemeSetting>(readThemeSetting());
  /** 宿主页面（例如 Artifact 查看器）自己设的 data-theme，"跟随系统"时尊重它 */
  const hostTheme = ref<string | null>(root.getAttribute('data-theme'));
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  const systemDark = ref(media ? media.matches : true);
  media?.addEventListener?.('change', (e) => {
    systemDark.value = e.matches;
  });

  new MutationObserver(() => {
    const v = root.getAttribute('data-theme');
    // 墨水屏一律纸白：我们自己写的 light 不当成宿主设的；宿主改成别的就记下来（关了墨水屏再用），这里改回 light
    if (screenState.eink) {
      if (v !== 'light') {
        if (themeSetting.value === 'system') hostTheme.value = v;
        root.setAttribute('data-theme', 'light');
      }
      return;
    }
    if (themeSetting.value === 'system') {
      hostTheme.value = v;
      return;
    }
    if (v !== themeSetting.value) {
      hostTheme.value = v;
      root.setAttribute('data-theme', themeSetting.value);
    }
  }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  const resolvedTheme = computed<ThemeName>(() => {
    // 墨水屏一律用纸白：深色底在墨水屏上一刷就是一片残影
    if (screenState.eink) return 'light';
    if (themeSetting.value !== 'system') return themeSetting.value;
    if (hostTheme.value === 'dark' || hostTheme.value === 'light') return hostTheme.value;
    return systemDark.value ? 'dark' : 'light';
  });

  function applyTheme() {
    if (screenState.eink) {
      root.setAttribute('data-theme', 'light');
      return;
    }
    if (themeSetting.value === 'system') {
      if (hostTheme.value) root.setAttribute('data-theme', hostTheme.value);
      else root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', themeSetting.value);
    }
  }

  function setTheme(t: ThemeSetting) {
    themeSetting.value = t;
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {
      // 忽略
    }
    applyTheme();
  }

  applyTheme();
  // 墨水屏模式开关（自动认出来是 Boox 是异步的）：换一下 data-theme
  watch(() => screenState.eink, applyTheme);
  // 地址栏颜色（meta theme-color）跟着配色走，在 stores/appearance.ts 里设

  const homeTheme = ref<HomeTheme>(readHomeTheme(HOME_THEME_KEY));
  const beforeTalk = ref<HomeTheme>(readHomeTheme(BEFORE_TALK_KEY));
  /** 对话专注：没有页签，聊天的气泡是真实风格的样子、左右不留边 */
  const talkTheme = computed(() => homeTheme.value === 'talk');
  /** 首页在哪：经典、对话专注是消息页，像素小镇是世界页，聚焦是她 */
  const homePath = computed(() => HOME_PATH[homeTheme.value]);
  const mapPath = computed(() => {
    const t = homeTheme.value === 'talk' ? beforeTalk.value : homeTheme.value;
    return MAP_PATH[t === 'talk' ? 'classic' : t];
  });
  function setHomeTheme(t: HomeTheme) {
    if (t === 'talk' && homeTheme.value !== 'talk') beforeTalk.value = homeTheme.value;
    homeTheme.value = t;
    try {
      localStorage.setItem(HOME_THEME_KEY, t);
      localStorage.setItem(BEFORE_TALK_KEY, beforeTalk.value);
    } catch {
      // 忽略
    }
  }
  /** 退出对话专注：回到进来之前的主题 */
  function leaveTalk() {
    setHomeTheme(beforeTalk.value === 'talk' ? 'classic' : beforeTalk.value);
  }

  /** 立绘调试开着时，各页的立绘上出现抓手，拖了就存进这个角色在这个画面的位置（PortraitSet.sceneLayouts） */
  const figureTuning = ref(readFigureTuning());
  function setFigureTuning(on: boolean) {
    figureTuning.value = on;
    try {
      if (on) localStorage.setItem(FIGURE_TUNING_KEY, '1');
      else localStorage.removeItem(FIGURE_TUNING_KEY);
    } catch {
      // 忽略
    }
  }

  /** "一起"和"回忆"页当前陪着你的角色；启动时换成最近聊过的那个（main.ts） */
  const activeCharacterId = ref('suwan');
  /** 正在看的聊天（聊天页打开时设置）：主动消息发到这条聊天时不弹横幅、直接算已读 */
  const viewingChatId = ref<string | null>(null);

  /** 应用内横幅：在别的页面时收到主动消息 / 来电 */
  const banner = ref<Banner | null>(null);
  let bannerTimer: ReturnType<typeof setTimeout> | undefined;
  function showBanner(b: Omit<Banner, 'id'>, ms = 6000) {
    banner.value = { ...b, id: Date.now() };
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      banner.value = null;
    }, ms);
  }
  function dismissBanner() {
    banner.value = null;
  }

  return {
    themeSetting,
    resolvedTheme,
    setTheme,
    homeTheme,
    homePath,
    mapPath,
    setHomeTheme,
    talkTheme,
    leaveTalk,
    figureTuning,
    setFigureTuning,
    activeCharacterId,
    viewingChatId,
    banner,
    showBanner,
    dismissBanner,
  };
});
