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

test('existing appearance settings keep the original icon; a saved day choice is restored', () => {
  assert.equal(browser().api.readAppIcon(), 'night');
  assert.equal(browser('{"dayPalette":"rose"}').api.readAppIcon(), 'night');
  assert.equal(browser('{"appIcon":"day","splitPalettes":true}').api.readAppIcon(), 'day');
  assert.equal(browser('{"appIcon":"night"}').api.readAppIcon(), 'night');
});

test('corrupt, unknown, null or inaccessible settings safely fall back to the original', () => {
  for (const raw of ['{broken', 'null', '[]', '{"appIcon":"unknown"}', '{"appIcon":null}']) {
    assert.equal(browser(raw).api.readAppIcon(), 'night');
  }
  const b = browser();
  b.localStorage.getItem = () => { throw new Error('storage denied'); };
  assert.equal(b.api.readAppIcon(), 'night');
});

test('switching both ways updates manifest, browser and Apple icons without duplicate links', () => {
  const { api, links } = browser();
  api.applyAppIcon('night');
  assert.match(links.get('manifest').href, /\/manifest\.webmanifest$/);
  api.applyAppIcon('day');
  assert.equal(links.get('manifest').href, 'https://example.test/ai-mobile/manifest-day.webmanifest');
  assert.match(links.get('icon').href, /\/icons\/icon-day-192\.png\?v=cream-sun-v1$/);
  assert.match(links.get('apple-touch-icon').href, /\/icons\/apple-touch-icon-day\.png\?v=cream-sun-v1$/);
  assert.equal(links.get('icon').sizes, '192x192');
  assert.equal(links.get('apple-touch-icon').sizes, '180x180');
  api.applyAppIcon('day');
  api.applyAppIcon('night');
  assert.match(links.get('icon').href, /\/icons\/icon-192\.png\?v=little-world$/);
  assert.match(links.get('apple-touch-icon').href, /\/icons\/apple-touch-icon\.png\?v=little-world$/);
  assert.equal(links.size, 3);
});

test('icon URLs stay under the deployment directory at the root and on GitHub Pages', () => {
  for (const [baseURI, expected] of [
    ['https://example.test/#/me/appearance', 'https://example.test/'],
    ['https://example.test/ai-mobile/?share_title=hello#/chat/123', 'https://example.test/ai-mobile/'],
    ['https://example.test/ai-mobile/index.html#/me/appearance', 'https://example.test/ai-mobile/'],
  ]) {
    const { api, links } = browser(null, baseURI);
    api.applyAppIcon('day');
    assert.equal(links.get('manifest').href, `${expected}manifest-day.webmanifest`);
    assert.ok(links.get('icon').href.startsWith(`${expected}icons/`));
  }
});

test('both manifests preserve app identity, launch URL and share target, and ship correctly sized PNGs', () => {
  const manifests = ['manifest.webmanifest', 'manifest-day.webmanifest'].map((name) => JSON.parse(fs.readFileSync(new URL(name, publicDir), 'utf8')));
  const [{ icons: nightIcons, ...night }, { icons: dayIcons, ...day }] = manifests;
  assert.deepEqual(day, night);
  assert.equal(day.id, '/ai-mobile/');
  for (const icon of [...nightIcons, ...dayIcons]) {
    const png = fs.readFileSync(new URL(icon.src, publicDir));
    const [width, height] = icon.sizes.split('x').map(Number);
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), width);
    assert.equal(png.readUInt32BE(20), height);
  }
  assert.ok(dayIcons.some((icon) => icon.purpose === 'maskable'));
  assert.ok(dayIcons.every((icon) => !nightIcons.some((nightIcon) => nightIcon.src === icon.src)));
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

test('offline shell includes both manifests and every installation icon', () => {
  const { context } = worker();
  const shell = vm.runInContext('SHELL', context);
  for (const name of ['manifest.webmanifest', 'manifest-day.webmanifest']) {
    assert.ok(shell.includes(`./${name}`));
    const manifest = JSON.parse(fs.readFileSync(new URL(name, publicDir), 'utf8'));
    for (const icon of manifest.icons) assert.ok(shell.includes(`./${icon.src}`));
  }
  for (const path of shell.filter((entry) => entry !== './')) {
    assert.ok(fs.existsSync(fileURLToPath(new URL(path.split('?')[0], publicDir))));
  }
});

test('day manifest is network-first and falls back to the offline cache', async () => {
  const { context, listeners } = worker();
  function request() {
    let response;
    listeners.fetch({
      request: { method: 'GET', mode: 'cors', url: 'https://example.test/ai-mobile/manifest-day.webmanifest' },
      respondWith(value) { response = value; },
    });
    return response;
  }
  assert.equal(await (await request()).text(), 'fresh manifest');
  context.fetch = async () => { throw new Error('offline'); };
  assert.equal(await (await request()).text(), 'cached manifest');
});
