/** App 图标独立于界面日夜模式；两个 manifest 使用同一个 App 身份。 */
export type AppIconId = 'night' | 'day';
export const APPEARANCE_STORAGE_KEY = 'ai-mobile:appearance';

export const APP_ICONS = [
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
] as const;

export function normalizeAppIcon(value: unknown): AppIconId {
  return value === 'day' ? 'day' : 'night';
}

/** 先于安装初始化读取，旧设置、损坏的设置或禁用存储时都使用原版。 */
export function readAppIcon(): AppIconId {
  try {
    const settings = JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}');
    return normalizeAppIcon(settings?.appIcon);
  } catch {
    return 'night';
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
