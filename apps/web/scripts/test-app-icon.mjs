import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
import { transformSync } from 'esbuild';

const publicDir = new URL('../public/', import.meta.url);
const source = fs.readFileSync(new URL('../src/appIcon.ts', import.meta.url), 'utf8');
const { code } = transformSync(source, {
  loader: 'ts', format: 'cjs', define: { 'import.meta.env.BASE_URL': '"./"' },
});

function browser(raw = null, baseURI = 'https://example.test/ai-mobile/#/me/appearance') {
  const links = new Map();
  const localStorage = { getItem: () => raw };
  const context = vm.createContext({
    module: { exports: {} }, URL, localStorage,
    document: {
      baseURI,
      querySelector: (selector) => links.get(selector.match(/rel="([^"]+)"/)[1]) ?? null,
      createElement: () => ({ setAttribute(name, value) { this[name] = value; } }),
      head: { appendChild(link) { links.set(link.rel, link); } },
    },
  });
  vm.runInContext(code, context);
  return { api: context.module.exports, links, localStorage };
}

const MANIFESTS = {
  letter: 'manifest-letter.webmanifest', cat: 'manifest-cat.webmanifest', 'cat-line': 'manifest-cat-line.webmanifest',
  night: 'manifest.webmanifest', day: 'manifest-day.webmanifest',
};
const ICON_FILES = {
  letter: ['icons/letter-192.png?v=1', 'icons/letter-apple-touch.png?v=1'],
  cat: ['icons/cat-192.png?v=1', 'icons/cat-apple-touch.png?v=1'],
  'cat-line': ['icons/cat-line-192.png?v=1', 'icons/cat-line-apple-touch.png?v=1'],
  night: ['icons/icon-192.png?v=little-world', 'icons/apple-touch-icon.png?v=little-world'],
  day: ['icons/icon-day-192.png?v=cream-sun-v1', 'icons/apple-touch-icon-day.png?v=cream-sun-v1'],
};

test('a fresh install uses the letter icon; every saved choice, old or new, is restored', () => {
  assert.equal(browser().api.readAppIcon(), 'letter');
  assert.equal(browser('{"dayPalette":"rose"}').api.readAppIcon(), 'letter');
  assert.equal(browser('{"appIcon":"cat","splitPalettes":true}').api.readAppIcon(), 'cat');
  for (const id of Object.keys(MANIFESTS)) assert.equal(browser(`{"appIcon":"${id}"}`).api.readAppIcon(), id);
});

test('corrupt, unknown, null or inaccessible settings fall back to the letter icon', () => {
  for (const raw of ['{broken', 'null', '[]', '{"appIcon":"unknown"}', '{"appIcon":null}']) {
    assert.equal(browser(raw).api.readAppIcon(), 'letter');
  }
  const b = browser();
  b.localStorage.getItem = () => { throw new Error('storage denied'); };
  assert.equal(b.api.readAppIcon(), 'letter');
});

test('switching between all five updates manifest, browser and Apple icons without duplicate links', () => {
  const { api, links } = browser();
  for (const id of ['letter', 'cat', 'cat-line', 'night', 'day', 'cat', 'letter']) {
    api.applyAppIcon(id);
    assert.equal(links.get('manifest').href, `https://example.test/ai-mobile/${MANIFESTS[id]}`);
    assert.equal(links.get('icon').href, `https://example.test/ai-mobile/${ICON_FILES[id][0]}`);
    assert.equal(links.get('apple-touch-icon').href, `https://example.test/ai-mobile/${ICON_FILES[id][1]}`);
    assert.equal(links.get('icon').sizes, '192x192');
    assert.equal(links.get('apple-touch-icon').sizes, '180x180');
  }
  assert.equal(links.size, 3);
});

test('icon URLs stay under the deployment directory at the root and on GitHub Pages', () => {
  for (const [baseURI, expected] of [
    ['https://example.test/#/me/appearance', 'https://example.test/'],
    ['https://example.test/ai-mobile/?share_title=hello#/chat/123', 'https://example.test/ai-mobile/'],
    ['https://example.test/ai-mobile/index.html#/me/appearance', 'https://example.test/ai-mobile/'],
  ]) {
    const { api, links } = browser(null, baseURI);
    api.applyAppIcon('cat');
    assert.equal(links.get('manifest').href, `${expected}manifest-cat.webmanifest`);
    assert.ok(links.get('icon').href.startsWith(`${expected}icons/`));
  }
});

function pngSize(path) {
  const png = fs.readFileSync(new URL(path.split('?')[0], publicDir));
  assert.equal(png.subarray(1, 4).toString(), 'PNG');
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
}

test('every manifest keeps app identity, launch URL and share target, and ships its own correctly sized PNGs', () => {
  const manifests = Object.values(MANIFESTS).map((name) => JSON.parse(fs.readFileSync(new URL(name, publicDir), 'utf8')));
  const [{ icons: _first, ...first }] = manifests;
  assert.equal(first.id, '/ai-mobile/');
  const seen = new Set();
  for (const { icons, ...rest } of manifests) {
    assert.deepEqual(rest, first);
    assert.ok(icons.some((icon) => icon.purpose === 'maskable'));
    for (const icon of icons) {
      assert.equal(pngSize(icon.src), icon.sizes);
      assert.ok(!seen.has(icon.src));
      seen.add(icon.src);
    }
  }
});

test('the picker previews and Apple icons exist at the sizes the page links them with', () => {
  const { APP_ICONS } = browser().api;
  assert.equal(APP_ICONS.map((icon) => icon.id).join(), Object.keys(MANIFESTS).join());
  for (const icon of APP_ICONS) {
    assert.equal(icon.manifest, MANIFESTS[icon.id]);
    assert.equal(pngSize(icon.preview), '192x192');
    assert.equal(pngSize(icon.appleTouch), '180x180');
  }
});

const workerSource = fs.readFileSync(new URL('sw.js', publicDir), 'utf8');
function worker() {
  const listeners = {};
  const context = vm.createContext({
    URL, Response,
    self: { location: { origin: 'https://example.test' }, addEventListener(type, callback) { listeners[type] = callback; } },
    caches: { match: async () => new Response('cached manifest') },
    fetch: async () => new Response('fresh manifest'),
  });
  vm.runInContext(workerSource, context);
  return { context, listeners };
}

test('offline shell includes every manifest, installation icon and Apple icon', () => {
  const { context } = worker();
  const shell = vm.runInContext('SHELL', context);
  for (const [, appleTouch] of Object.values(ICON_FILES)) assert.ok(shell.includes(`./${appleTouch}`));
  for (const name of Object.values(MANIFESTS)) {
    assert.ok(shell.includes(`./${name}`));
    const manifest = JSON.parse(fs.readFileSync(new URL(name, publicDir), 'utf8'));
    for (const icon of manifest.icons) assert.ok(shell.includes(`./${icon.src}`));
  }
  for (const path of shell.filter((entry) => entry !== './')) {
    assert.ok(fs.existsSync(fileURLToPath(new URL(path.split('?')[0], publicDir))));
  }
});

test('every icon manifest is network-first and falls back to the offline cache', async () => {
  for (const name of Object.values(MANIFESTS)) {
    const { context, listeners } = worker();
    function request() {
      let response;
      listeners.fetch({
        request: { method: 'GET', mode: 'cors', url: `https://example.test/ai-mobile/${name}` },
        respondWith(value) { response = value; },
      });
      return response;
    }
    assert.equal(await (await request()).text(), 'fresh manifest');
    context.fetch = async () => { throw new Error('offline'); };
    assert.equal(await (await request()).text(), 'cached manifest');
  }
});
