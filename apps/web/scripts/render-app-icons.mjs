// 从 scripts/app-icons/*.svg 生成 public/icons 里的 App 图标 PNG（改了 SVG 后跑一次：node scripts/render-app-icons.mjs）。
// 需要能 require('playwright')（自带 Chromium）。每个图标出四张：
//   <id>-192.png、<id>-512.png      浏览器和安装用（purpose: any）
//   <id>-maskable-512.png           安卓自适应图标：画面缩到 80%，整只落在安全圆里
//   <id>-apple-touch.png（180×180） iPhone / iPad 主屏幕
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const srcDir = new URL('./app-icons/', import.meta.url);
const outDir = new URL('../public/icons/', import.meta.url);
const ids = fs.readdirSync(srcDir).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4));
const outputs = [
  { suffix: '-192.png', size: 192 },
  { suffix: '-512.png', size: 512 },
  { suffix: '-maskable-512.png', size: 512, maskable: true },
  { suffix: '-apple-touch.png', size: 180 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const id of ids) {
  const svg = fs.readFileSync(new URL(`${id}.svg`, srcDir), 'utf8');
  for (const { suffix, size, maskable } of outputs) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
    await page.evaluate(({ size, maskable }) => {
      const el = document.querySelector('svg');
      el.setAttribute('width', size);
      el.setAttribute('height', size);
      el.style.display = 'block';
      if (maskable) document.getElementById('art').setAttribute('transform', 'translate(512 512) scale(0.8) translate(-512 -512)');
    }, { size, maskable });
    await page.locator('svg').screenshot({ path: new URL(`${id}${suffix}`, outDir).pathname });
  }
  console.log(`${id}: ${outputs.map((o) => id + o.suffix).join(', ')}`);
}
await browser.close();
