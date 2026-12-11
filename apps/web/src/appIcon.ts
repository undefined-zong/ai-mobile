/** App 图标独立于界面日夜模式；每个图标一个 manifest，都用同一个 App 身份。 */
export type AppIconId = 'letter' | 'cat' | 'cat-line' | 'night' | 'day';
export const APPEARANCE_STORAGE_KEY = 'ai-mobile:appearance';
export const DEFAULT_APP_ICON: AppIconId = 'letter';

interface AppIcon {
  id: AppIconId;
  name: string;
  description: string;
  manifest: string;
  preview: string;
  appleTouch: string;
}

/** 前三个的源文件在 scripts/app-icons/*.svg，改完跑 scripts/render-app-icons.mjs 出 PNG；后两个是最早的图标，保留着可选。 */
export const APP_ICONS = [
  {
    id: 'letter',
    name: '字母 i',
    description: '白底黑字',
    manifest: 'manifest-letter.webmanifest',
    preview: 'icons/letter-192.png?v=1',
    appleTouch: 'icons/letter-apple-touch.png?v=1',
  },
  {
    id: 'cat',
    name: '粉耳白猫',
    description: '歪头 · 粉耳朵',
    manifest: 'manifest-cat.webmanifest',
    preview: 'icons/cat-192.png?v=2',
    appleTouch: 'icons/cat-apple-touch.png?v=2',
  },
  {
    id: 'cat-line',
    name: '线条白猫',
    description: '歪头 · 纯黑白',
    manifest: 'manifest-cat-line.webmanifest',
    preview: 'icons/cat-line-192.png?v=2',
    appleTouch: 'icons/cat-line-apple-touch.png?v=2',
  },
  {
    id: 'night',
    name: '夜间原版',
    description: '紫色拱窗 · 月亮',
    manifest: 'manifest.webmanifest',
    preview: 'icons/icon-192.png?v=little-world',
    appleTouch: 'icons/apple-touch-icon.png?v=little-world',
  },
  {
    id: 'day',
    name: '白底日间',
    description: '米杏拱窗 · 太阳',
    manifest: 'manifest-day.webmanifest',
    preview: 'icons/icon-day-192.png?v=cream-sun-v1',
    appleTouch: 'icons/apple-touch-icon-day.png?v=cream-sun-v1',
  },
] as const satisfies readonly AppIcon[];

/** 存着的值在列表里就用它（选过夜间原版、白底日间的照旧），其余回到默认图标。 */
export function normalizeAppIcon(value: unknown): AppIconId {
  return APP_ICONS.find((icon) => icon.id === value)?.id ?? DEFAULT_APP_ICON;
}

/** 先于安装初始化读取，旧设置、损坏的设置或禁用存储时都使用默认图标。 */
export function readAppIcon(): AppIconId {
  try {
    const settings = JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}');
    return normalizeAppIcon(settings?.appIcon);
  } catch {
    return DEFAULT_APP_ICON;
  }
}

/** 相对于部署目录解析，兼容 /ai-mobile/、站点根目录和 hash 路由。 */
export function appIconUrl(path: string): string {
  return new URL(path, new URL(import.meta.env.BASE_URL, document.baseURI)).href;
}

export function applyAppIcon(id: AppIconId): void {
  const icon = APP_ICONS.find((item) => item.id === id) ?? APP_ICONS[0];
  const links = [
    { rel: 'manifest', path: icon.manifest, type: 'application/manifest+json', sizes: '' },
    { rel: 'icon', path: icon.preview, type: 'image/png', sizes: '192x192' },
    { rel: 'apple-touch-icon', path: icon.appleTouch, type: 'image/png', sizes: '180x180' },
  ];
  for (const spec of links) {
    let link = document.querySelector<HTMLLinkElement>(`link[rel="${spec.rel}"]`);
    if (!link) {
      link = document.createElement('link');
      link.rel = spec.rel;
      document.head.appendChild(link);
    }
    const href = appIconUrl(spec.path);
    // 重复初始化时不触发额外的 manifest 获取。
    if (link.href !== href) link.href = href;
    link.type = spec.type;
    if (spec.sizes) link.setAttribute('sizes', spec.sizes);
  }
}
