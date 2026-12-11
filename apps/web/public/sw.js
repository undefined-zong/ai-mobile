// 让浏览器认可"安装到主屏幕"，断网时也能打开。
// 只处理本站的 GET 请求；发给 AI 服务商的请求（跨域）不经过这里，也不缓存。
// 换版本号时，激活后删掉旧版本的缓存。
const CACHE = 'ai-mobile-v10';
// App 图标：三套新的（scripts/app-icons，每套一个 manifest 和四张 PNG）加最早的夜间原版、白底日间，都放进离线壳
// 改了哪套图标就把它的版本号加一，手机才会重新下载
const APP_ICON_VERSIONS = { letter: 1, cat: 2, 'cat-line': 2 };
const SHELL = [
  './', './manifest-letter.webmanifest', './manifest-cat.webmanifest', './manifest-cat-line.webmanifest',
  ...Object.entries(APP_ICON_VERSIONS).flatMap(([id, v]) => ['-192', '-512', '-maskable-512', '-apple-touch'].map((size) => `./icons/${id}${size}.png?v=${v}`)),
  './manifest.webmanifest', './manifest-day.webmanifest',
  './icons/icon-192.png?v=little-world', './icons/icon-512.png?v=little-world',
  './icons/apple-touch-icon.png?v=little-world', './icons/icon-maskable-512.png?v=little-world',
  './icons/icon-day-192.png?v=cream-sun-v1', './icons/icon-day-512.png?v=cream-sun-v1',
  './icons/apple-touch-icon-day.png?v=cream-sun-v1', './icons/icon-maskable-day-512.png?v=cream-sun-v1',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  // 一个文件取不到不要让整个安装失败（失败的 Service Worker 会让浏览器一直认为"不能安装"）
  event.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => undefined)))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Web Push wakes this worker even with every App window closed. Generation happens in Cloudflare.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data?.json() || {}; } catch { /* still show a visible notification */ }
  const route = typeof data.route === 'string' && /^\/(chat|call|me|moments|social|community|parallel)(\/|$)/.test(data.route) ? data.route : '/';
  event.waitUntil(Promise.all([
    self.registration.showNotification(data.title || 'AI 陪伴', {
      body: data.body || '你有一条新消息', tag: data.tag || 'ai-mobile',
      icon: new URL('icons/letter-192.png?v=1', self.registration.scope).href,
      data: { route },
    }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) client.postMessage({ type: 'hub-inbox' });
    }),
  ]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(self.registration.scope);
  const route = event.notification.data?.route;
  target.hash = typeof route === 'string' && /^\/(chat|call|me|moments|social|community|parallel)(\/|$)/.test(route) ? route : '/';
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = clients.find((c) => c.url.startsWith(self.registration.scope));
    if (existing) {
      const navigated = await existing.navigate(target.href);
      if (navigated) { await navigated.focus(); return; }
    }
    await self.clients.openWindow(target.href);
  })());
});

// 页面上的"清理安装数据"：删掉全部缓存
self.addEventListener('message', (event) => {
  if (event.data === 'clear-caches') {
    event.waitUntil(caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))));
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // HTML 每次向服务器重新确认版本，避免部署后仍命中 GitHub Pages 的 HTTP 缓存；断网时用缓存。
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('./', copy));
          }
          return res;
        })
        .catch(() => caches.match('./').then((hit) => hit || Response.error())),
    );
    return;
  }
  // manifest 和 sw.js 本身总是先走网络：改了安装信息（名字、图标、id）浏览器能马上看到
  // index.html 也走网络：页面靠它检查有没有新版本（pwa.ts），用缓存就永远看不到新版
  if (/\/(?:manifest(?:-[\w-]+)?\.webmanifest|sw\.js|index\.html)$/.test(url.pathname)) {
    event.respondWith(fetch(req).catch(() => caches.match(req).then((hit) => hit || Response.error())));
    return;
  }
  // 文件名带哈希的静态资源：有缓存用缓存，没有再取
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
