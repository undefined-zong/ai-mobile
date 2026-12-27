import { mix, rgba, type ThemeName } from '@/utils/color';

/**
 * 配色（参考 math-reader 的"主题设置"）：每套都有白天、夜里两版。
 * 每版只写几种基础色，其余界面变量（毛玻璃、遮罩、地图……）按规则算出来。
 * 默认的"暮紫"就是 tokens.css 里的颜色：选它时不注入任何变量，直接用样式表。
 */
export type PaletteId = 'dusk' | 'ink' | 'blue' | 'green' | 'orange' | 'pink';

export interface PaletteSeeds {
  /** 页面底色 */
  bg: string;
  /** 卡片 */
  surface: string;
  /** 输入框、次级按钮 */
  panel: string;
  panel2?: string;
  border: string;
  ink: string;
  ink2: string;
  ink3: string;
  /** "点缀色跟随配色"时用的点缀色 */
  accent: string;
}

export interface Palette {
  id: PaletteId;
  name: string;
  day: PaletteSeeds;
  night: PaletteSeeds;
}

export const PALETTES: Palette[] = [
  {
    id: 'dusk',
    name: '暮紫',
    day: { bg: '#f6f2f7', surface: '#ffffff', panel: '#f2ecf6', panel2: '#e8dfef', border: '#e3d9ea', ink: '#251b2e', ink2: '#625775', ink3: '#978ca6', accent: '#f5b8a6' },
    night: { bg: '#0c0815', surface: '#191127', panel: '#241b35', panel2: '#2e2444', border: '#31274a', ink: '#f4edff', ink2: '#b9adce', ink3: '#82779a', accent: '#f5b8a6' },
  },
  {
    id: 'ink',
    name: '素墨',
    day: { bg: '#f4f4f2', surface: '#ffffff', panel: '#eeeeec', border: '#e0e0dd', ink: '#1c1c1c', ink2: '#5c5c5c', ink3: '#969696', accent: '#3a3a3a' },
    night: { bg: '#0e0e0e', surface: '#181818', panel: '#232323', border: '#303030', ink: '#ececec', ink2: '#a8a8a8', ink3: '#717171', accent: '#e2e2e2' },
  },
  {
    id: 'blue',
    name: '蓝调',
    day: { bg: '#eef3f8', surface: '#ffffff', panel: '#e5edf5', border: '#d2dfeb', ink: '#17263a', ink2: '#4a6585', ink3: '#8199b5', accent: '#3b7ddd' },
    night: { bg: '#0b1220', surface: '#121c30', panel: '#1a2842', panel2: '#223352', border: '#263a5c', ink: '#d6e2f7', ink2: '#8fa7cc', ink3: '#5f779f', accent: '#69a8f7' },
  },
  {
    id: 'green',
    name: '森绿',
    day: { bg: '#eef5f0', surface: '#ffffff', panel: '#e3eee6', border: '#cfe2d5', ink: '#17311f', ink2: '#47705a', ink3: '#80a48c', accent: '#2f9e5f' },
    night: { bg: '#0a140f', surface: '#111f18', panel: '#192d22', panel2: '#21392c', border: '#264434', ink: '#d3eadb', ink2: '#8dbb9e', ink3: '#5e8a6e', accent: '#5bd18b' },
  },
  {
    id: 'orange',
    name: '暖橙',
    day: { bg: '#faf5ef', surface: '#fffdf9', panel: '#f3ebe1', border: '#e8dccc', ink: '#3a2c18', ink2: '#7a6a52', ink3: '#a8987f', accent: '#e8792e' },
    night: { bg: '#130e0a', surface: '#1e1712', panel: '#2a2119', panel2: '#352a20', border: '#3f3124', ink: '#efe0cf', ink2: '#b9a07f', ink3: '#86705a', accent: '#f99a52' },
  },
  {
    id: 'pink',
    name: '樱粉',
    day: { bg: '#fff3f6', surface: '#ffffff', panel: '#fde7ee', border: '#f5d3df', ink: '#3a1a2a', ink2: '#8a4d6a', ink3: '#b5859c', accent: '#e8659b' },
    night: { bg: '#140b10', surface: '#20131a', panel: '#2c1b24', panel2: '#38232e', border: '#462a38', ink: '#f3d9e5', ink2: '#c08aa4', ink3: '#8f6077', accent: '#f283b4' },
  },
];

export const DEFAULT_PALETTE: PaletteId = 'dusk';

export function getPalette(id: string | null | undefined): Palette {
  return PALETTES.find((p) => p.id === id) ?? (PALETTES[0] as Palette);
}

export function seedsOf(id: string | null | undefined, mode: ThemeName): PaletteSeeds {
  const p = getPalette(id);
  return mode === 'dark' ? p.night : p.day;
}

function darkVars(s: PaletteSeeds): Record<string, string> {
  return {
    '--bg': s.bg,
    '--bg-2': mix(s.bg, s.surface, 0.5),
    '--surface': s.surface,
    '--panel': s.panel,
    '--panel-2': s.panel2 ?? mix(s.panel, s.border, 0.5),
    '--border': s.border,
    '--ink': s.ink,
    '--ink-2': s.ink2,
    '--ink-3': s.ink3,
    '--frame': mix(s.bg, '#000000', 0.5),
    '--glass': rgba(s.surface, 0.74),
    '--glass-strong': rgba(mix(s.bg, s.surface, 0.4), 0.92),
    '--glass-line': 'rgba(255, 255, 255, 0.09)',
    '--scrim': rgba(mix(s.bg, '#000000', 0.5), 0.6),
    '--bubble-ai': mix(s.surface, s.panel, 0.6),
    '--map-land': mix(s.bg, s.surface, 0.75),
    '--map-block': mix(s.surface, s.panel, 0.7),
    '--map-road': s.border,
    '--map-water': mix(s.surface, '#3b82c4', 0.28),
    '--map-park': mix(s.surface, '#3aa676', 0.24),
    '--map-home': mix(s.surface, s.accent, 0.14),
    '--map-campus': mix(s.surface, '#5470d6', 0.18),
  };
}

function lightVars(s: PaletteSeeds): Record<string, string> {
  return {
    '--bg': s.bg,
    '--bg-2': mix(s.bg, s.panel, 0.6),
    '--surface': s.surface,
    '--panel': s.panel,
    '--panel-2': s.panel2 ?? mix(s.panel, s.border, 0.6),
    '--border': s.border,
    '--ink': s.ink,
    '--ink-2': s.ink2,
    '--ink-3': s.ink3,
    '--frame': mix(s.bg, s.border, 0.7),
    '--glass': rgba(s.surface, 0.8),
    '--glass-strong': rgba(s.surface, 0.95),
    '--glass-line': rgba(s.ink, 0.09),
    '--scrim': rgba(s.ink, 0.38),
    '--bubble-ai': s.surface,
    '--map-land': mix(s.bg, s.panel, 0.5),
    '--map-block': mix(s.panel, s.border, 0.7),
    '--map-road': s.surface,
    '--map-water': mix(s.surface, '#6aaee8', 0.32),
    '--map-park': mix(s.surface, '#5cc490', 0.26),
    '--map-home': mix(s.surface, s.accent, 0.16),
    '--map-campus': mix(s.surface, '#7b98e8', 0.22),
  };
}

/** 这套配色在这个模式下要注入到 <html> 的变量；默认配色返回 null（用 tokens.css） */
export function paletteVars(id: string | null | undefined, mode: ThemeName): Record<string, string> | null {
  const p = getPalette(id);
  if (p.id === DEFAULT_PALETTE) return null;
  return mode === 'dark' ? darkVars(p.night) : lightVars(p.day);
}

/**
 * 真实风格（外观 → 真实风格，参考微信）的配色：白天浅灰底 #EDEDED、白卡片，夜里 #111111 底；
 * 顶栏、输入栏、底部页签是不透明的实色（--bar、--bar-2），输入框白天白、夜里深灰（--field）。
 * 开着真实风格时不管选的哪套配色，都注入这一份（stores/appearance.ts）；墨水屏模式开着时还是纸白的那一份。
 */
const REAL_SEEDS: Record<ThemeName, PaletteSeeds> = {
  light: { bg: '#ededed', surface: '#ffffff', panel: '#f2f2f2', panel2: '#e5e5e5', border: '#e5e5e5', ink: '#191919', ink2: '#7f7f7f', ink3: '#a6a6a6', accent: '#07c160' },
  dark: { bg: '#111111', surface: '#191919', panel: '#363636', panel2: '#424242', border: '#2a2a2a', ink: '#d5d5d5', ink2: '#8c8c8c', ink3: '#676767', accent: '#07c160' },
};

export function realVars(mode: ThemeName): Record<string, string> {
  const s = REAL_SEEDS[mode];
  if (mode === 'dark') {
    return {
      ...darkVars(s),
      '--glass': 'rgba(30, 30, 30, 0.94)',
      '--glass-strong': 'rgba(30, 30, 30, 0.98)',
      '--glass-line': 'rgba(255, 255, 255, 0.06)',
      '--veil': 'rgba(17, 17, 17, 0.58)',
      '--scrim': 'rgba(0, 0, 0, 0.6)',
      '--good': '#07c160',
      '--warn': '#ffa94d',
      '--bad': '#fa5151',
      '--info': '#10aeff',
      '--bubble-ai': '#2c2c2c',
      '--bar': '#1e1e1e',
      '--bar-2': '#1e1e1e',
      '--field': '#2c2c2c',
    };
  }
  return {
    ...lightVars(s),
    '--glass': 'rgba(237, 237, 237, 0.94)',
    '--glass-strong': 'rgba(247, 247, 247, 0.98)',
    '--glass-line': 'rgba(0, 0, 0, 0.08)',
    '--veil': 'rgba(255, 255, 255, 0.62)',
    '--scrim': 'rgba(0, 0, 0, 0.5)',
    '--shadow': '0 12px 30px rgba(0, 0, 0, 0.12)',
    '--shadow-sm': '0 4px 12px rgba(0, 0, 0, 0.08)',
    '--good': '#07c160',
    '--warn': '#fa9d3b',
    '--bad': '#fa5151',
    '--info': '#10aeff',
    '--bubble-ai': '#ffffff',
    '--bar': '#ededed',
    '--bar-2': '#f7f7f7',
    '--field': '#ffffff',
  };
}

/**
 * 对话专注主题（我的 → 主题 → 对话专注）的配色：在真实风格上，把夜里的颜色换成从微信截图上取的
 *（顶栏 #222222、输入栏 #2E2E2E、输入框 #2C2C2C 加半个像素的细边、她的气泡 #2C2C2C、字 #D5D5D5）。
 * --bar-line 顶栏下面的细线，--bar-badge 返回键旁边未读数的圆底，--field-line 输入框的细边，--tile ＋面板里图标的底，--wx-link 卡片按钮的字（微信的链接色）
 */
export function chatOnlyVars(mode: ThemeName): Record<string, string> {
  const base = realVars(mode);
  if (mode === 'dark') {
    return {
      ...base,
      '--bar': '#222222',
      '--bar-2': '#2e2e2e',
      '--bar-line': '#393939',
      '--bar-badge': '#393939',
      '--field': '#2c2c2c',
      '--field-line': '#363636',
      '--tile': '#3c3c3c',
      '--wx-link': '#7d90a9',
    };
  }
  return { ...base, '--bar-line': '#d9d9d9', '--bar-badge': '#d9d9d9', '--field-line': 'transparent', '--tile': '#ffffff', '--wx-link': '#576b95' };
}

/**
 * 墨水屏（Boox 等）的纸白配色：白底黑字、边框画实、阴影换成一圈细线（墨水屏上半透明的阴影只剩一片灰），
 * 毛玻璃换成不透明的白（模糊又慢又糊）。点缀色也是黑（utils/color.ts 的 einkAccentPalette）。
 * 开着墨水屏模式时不管选的哪套配色，都注入这一份（stores/appearance.ts）。
 */
export const EINK_VARS: Record<string, string> = {
  '--bg': '#ffffff',
  '--bg-2': '#ffffff',
  '--surface': '#ffffff',
  '--panel': '#f0f0f0',
  '--panel-2': '#dddddd',
  '--border': '#8c8c8c',
  '--ink': '#000000',
  '--ink-2': '#1f1f1f',
  '--ink-3': '#4d4d4d',
  '--frame': '#ffffff',
  '--glass': '#ffffff',
  '--glass-strong': '#ffffff',
  '--glass-line': '#8c8c8c',
  '--veil': 'rgba(255, 255, 255, 0.92)',
  '--scrim': 'rgba(0, 0, 0, 0.22)',
  '--shadow': '0 0 0 1.5px #000000',
  '--shadow-sm': '0 0 0 1px #6b6b6b',
  '--good': '#1b5e37',
  '--warn': '#6b4a00',
  '--bad': '#9b1424',
  '--info': '#1f4a99',
  '--bubble-ai': '#ffffff',
  '--map-land': '#ffffff',
  '--map-block': '#e4e4e4',
  '--map-road': '#ffffff',
  '--map-water': '#cfcfcf',
  '--map-park': '#ebebeb',
  '--map-home': '#d9d9d9',
  '--map-campus': '#e9e9e9',
};
