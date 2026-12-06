import { JOURNEY_CHAPTERS, JOURNEY_DAYS } from '@app/shared';
import { palm } from './art';

/**
 * 焦虑之旅的地图（320 宽，三段各 640 高）：沿用原来那张公园地图——S 形小路、亮着的站点、路边的景物，
 * 往下接成三章：公园小路（拱门、长椅、小树林、花坛）→ 池塘边（池塘、芦苇、荷叶）→ 海边（灯塔、椰树、海浪）。
 * 每章七站：站名写在站点朝路里的一侧，这一天收下的东西摆在朝外的一侧，景物放在路弯出来的空地里。
 */
export const MAP_W = 320;
export const ZONE_H = 640;
export const MAP_H = ZONE_H * JOURNEY_CHAPTERS.length;

/** 一章里七站的位置：头尾两站在路中间，其余左右交替 */
const LOCAL = [
  { x: 160, y: 104, side: 'mid' },
  { x: 244, y: 182, side: 'right' },
  { x: 76, y: 260, side: 'left' },
  { x: 244, y: 338, side: 'right' },
  { x: 76, y: 416, side: 'left' },
  { x: 244, y: 494, side: 'right' },
  { x: 160, y: 572, side: 'mid' },
] as const;

export interface MapStop {
  day: string;
  x: number;
  y: number;
  /** 站名：靠路里一侧 */
  label: { x: number; anchor: 'start' | 'end' };
  /** 收下的东西（40×40）的左上角 */
  item: { x: number; y: number };
}

export const MAP_STOPS: MapStop[] = JOURNEY_DAYS.map((d) => {
  const p = LOCAL[(d.n - 1) % 7]!;
  const y = p.y + d.chapter * ZONE_H;
  if (p.side === 'left') return { day: d.id, x: p.x, y, label: { x: p.x + 34, anchor: 'start' }, item: { x: 10, y: y - 20 } };
  if (p.side === 'right') return { day: d.id, x: p.x, y, label: { x: p.x - 34, anchor: 'end' }, item: { x: 270, y: y - 20 } };
  return { day: d.id, x: p.x, y, label: { x: p.x - 34, anchor: 'end' }, item: { x: 190, y: y - 20 } };
});

/** 小路：从公园门口进来，一站一站弯过去，停在海边最后一站 */
export const MAP_PATH = (() => {
  const first = MAP_STOPS[0]!;
  let d = `M${first.x} 0 L${first.x} ${first.y}`;
  for (let i = 1; i < MAP_STOPS.length; i++) {
    const a = MAP_STOPS[i - 1]!;
    const b = MAP_STOPS[i]!;
    const my = (a.y + b.y) / 2;
    d += a.x === b.x ? ` L${b.x} ${b.y}` : ` C${a.x} ${my} ${b.x} ${my} ${b.x} ${b.y}`;
  }
  return d;
})();

// —— 景物（原来那张地图上的拱门、长椅、树、花坛、池塘、灯塔，挪到新位置） ——
const at = (x: number, y: number, svg: string) => `<g transform="translate(${x} ${y})">${svg}</g>`;
/** 拱门（原点在拱顶正下方的地面中点，宽 82） */
const ARCH =
  '<path d="M-33 -46 Q0 -78 33 -46" fill="none" stroke-width="5"/>' +
  '<path d="M-33 -46 Q0 -78 33 -46" fill="none" stroke="#e0b07a" stroke-width="2"/>' +
  '<rect x="-39" y="-50" width="12" height="50" rx="3" fill="#e0b07a"/>' +
  '<rect x="27" y="-50" width="12" height="50" rx="3" fill="#e0b07a"/>' +
  '<path d="M-41 -50 H-25 M25 -50 H41" stroke-width="3"/>';
/** 长椅（原点在左上，46×29） */
const BENCH =
  '<path d="M10 8 V14 M36 8 V14 M10 20 V29 M36 20 V29" stroke-width="3"/>' +
  '<rect x="2" y="0" width="42" height="8" rx="2.5" fill="#e0b07a"/>' +
  '<rect x="0" y="13" width="46" height="8" rx="2.5" fill="#e0b07a"/>';
/** 一棵树（x, y 是树冠中心） */
const tree = (x: number, y: number, r = 12) =>
  `<path d="M${x - 3} ${y + r * 0.5} V${y + r + 7} Q${x - 3} ${y + r + 9} ${x - 1} ${y + r + 9} H${x + 1} Q${x + 3} ${y + r + 9} ${x + 3} ${y + r + 7} V${y + r * 0.5}Z" fill="#b98a5a" stroke-width="2.4"/>` +
  `<circle cx="${x}" cy="${y}" r="${r}" fill="#8fcf6b"/>` +
  `<path d="M${x - r * 0.55} ${y - r * 0.2} Q${x - r * 0.45} ${y - r * 0.6} ${x - r * 0.05} ${y - r * 0.66}" fill="none" stroke="#c4ecb4" stroke-width="2.6"/>`;
/** 花坛（原点在左上，56×38） */
const FLOWERBED =
  '<path d="M8 10 V28 M28 6 V28 M46 12 V28" stroke-width="2.4"/>' +
  '<path d="M0 32 Q28 12 56 32Z" fill="#b98a5a" stroke-width="2.4"/>' +
  '<circle cx="8" cy="4" r="6.5" fill="#f29f8f" stroke-width="2.4"/><circle cx="8" cy="4" r="2" fill="#fffdf7" stroke="none"/>' +
  '<circle cx="28" cy="0" r="6.5" fill="#f6c94c" stroke-width="2.4"/><circle cx="28" cy="0" r="2" fill="#fffdf7" stroke="none"/>' +
  '<circle cx="46" cy="6" r="6.5" fill="#f29f8f" stroke-width="2.4"/><circle cx="46" cy="6" r="2" fill="#fffdf7" stroke="none"/>';
/** 池塘（cx, cy 中心） */
const pond = (cx: number, cy: number, rx: number, ry: number) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#bfe0f2"/>` +
  `<path d="M${cx - rx * 0.7} ${cy + 1} Q${cx - rx * 0.4} ${cy - 4} ${cx - rx * 0.1} ${cy + 1}" fill="none" stroke="#fffdf7" stroke-width="2.4"/>`;
/** 荷叶 */
const lily = (x: number, y: number) => `<path d="M${x} ${y} a7 4 0 1 0 6 3 L${x} ${y + 2}Z" fill="#8fcf6b" stroke-width="2"/>`;
/** 一丛芦苇（x 是根部中间，y 是水边） */
const reeds = (x: number, y: number) =>
  `<path d="M${x - 6} ${y} Q${x - 8} ${y - 18} ${x - 12} ${y - 26} M${x + 6} ${y} Q${x + 8} ${y - 16} ${x + 13} ${y - 22}" fill="none" stroke="#6fae58" stroke-width="2.6"/>` +
  `<path d="M${x} ${y} V${y - 30} M${x - 3} ${y} V${y - 22}" fill="none" stroke="#5f9a4a" stroke-width="2.4"/>` +
  `<rect x="${x - 3}" y="${y - 42}" width="6" height="15" rx="3" fill="#b98a5a" stroke-width="2"/>` +
  `<rect x="${x - 6}" y="${y - 32}" width="6" height="12" rx="3" fill="#b98a5a" stroke-width="2"/>`;
/** 小鸭子（朝左） */
const duck = (x: number, y: number) =>
  `<path d="M${x - 10} ${y} Q${x - 12} ${y - 9} ${x - 3} ${y - 8} Q${x - 4} ${y - 16} ${x + 2} ${y - 16} Q${x + 8} ${y - 16} ${x + 6} ${y - 8} Q${x + 14} ${y - 10} ${x + 12} ${y} Z" fill="#fffdf7" stroke-width="2.2"/>` +
  `<path d="M${x - 3} ${y - 13} L${x - 8} ${y - 12} L${x - 3} ${y - 10}" fill="#f6c94c" stroke-width="1.8"/>` +
  `<circle cx="${x}" cy="${y - 13}" r="1.2" fill="#2b2a26" stroke="none"/>`;
/** 灯塔（原点在左上，20×70） */
const LIGHTHOUSE =
  '<path d="M4 20 H16 L20 70 H0Z" fill="#fffdf7"/>' +
  '<path d="M3.2 30 H16.8 L17.6 40 H2.4Z" fill="#f08a52" stroke="none"/>' +
  '<path d="M1.6 50 H18.4 L19.2 60 H0.8Z" fill="#f08a52" stroke="none"/>' +
  '<path d="M4 20 H16 L20 70 H0Z" fill="none"/>' +
  '<rect x="3" y="10" width="14" height="10" rx="1.5" fill="#f6c94c"/>' +
  '<path d="M0 10 L10 0 L20 10Z" fill="#f08a52"/>';
const starfish = (x: number, y: number, c = '#f29f8f') =>
  `<path d="M${x} ${y - 8} l2.6 5.6 l6 .8 l-4.4 4.2 l1.2 6 l-5.4 -3 l-5.4 3 l1.2 -6 l-4.4 -4.2 l6 -.8Z" fill="${c}" stroke-width="1.8"/>`;
const shell = (x: number, y: number) =>
  `<path d="M${x - 7} ${y} Q${x} ${y - 14} ${x + 7} ${y}Z" fill="#fbe1d6" stroke-width="1.8"/><path d="M${x} ${y} V${y - 7} M${x - 3.5} ${y} L${x - 2} ${y - 6} M${x + 3.5} ${y} L${x + 2} ${y - 6}" stroke-width="1.4"/>`;

/** 每章开头的路牌：上一行第几章和地名，下一行这一章做什么 */
export const signBoard = (y: number) =>
  `<path d="M62 ${y + 46} V${y + 70}" stroke-width="5"/><path d="M62 ${y + 46} V${y + 70}" stroke="#b98a5a" stroke-width="2"/>` +
  `<rect x="6" y="${y}" width="112" height="50" rx="11" fill="#e0b07a"/>` +
  `<path d="M16 ${y + 6} H108" stroke="#ecc898" stroke-width="2.4"/>`;
export const SIGNS = JOURNEY_CHAPTERS.map((c, i) => ({ ...c, label: `第${'一二三'[i]}章 · ${c.name}`, y: i * ZONE_H + 12, x: 62 }));

/** 三章的底色（各自先铺，再铺章与章之间弯弯的交界） */
export const GROUND =
  // 公园：嫩绿
  `<path d="M0 28 Q0 0 28 0 H292 Q320 0 320 28 V${ZONE_H + 20} H0Z" fill="#dff0d3" stroke="none"/>` +
  // 池塘边：带点水汽的绿
  `<path d="M0 ${ZONE_H - 10} Q80 ${ZONE_H + 10} 160 ${ZONE_H} Q240 ${ZONE_H - 10} 320 ${ZONE_H + 8} V${ZONE_H * 2 + 20} H0Z" fill="#d6ecdc" stroke="none"/>` +
  // 海边：沙滩，最底下一道海
  `<path d="M0 ${ZONE_H * 2 - 8} Q80 ${ZONE_H * 2 + 14} 160 ${ZONE_H * 2 + 4} Q240 ${ZONE_H * 2 - 6} 320 ${ZONE_H * 2 + 12} V${MAP_H - 28} Q320 ${MAP_H} 292 ${MAP_H} H28 Q0 ${MAP_H} 0 ${MAP_H - 28}Z" fill="#f6e3b8" stroke="none"/>` +
  `<path d="M0 ${MAP_H - 34} Q40 ${MAP_H - 44} 80 ${MAP_H - 34} Q120 ${MAP_H - 24} 160 ${MAP_H - 34} Q200 ${MAP_H - 44} 240 ${MAP_H - 34} Q280 ${MAP_H - 26} 320 ${MAP_H - 36} V${MAP_H - 28} Q320 ${MAP_H} 292 ${MAP_H} H28 Q0 ${MAP_H} 0 ${MAP_H - 28}Z" fill="#9cc7e8" stroke="none"/>`;

/** 海面上推来推去的浪（单独一层，会动） */
export const SEA_LINES = `M36 ${MAP_H - 18} q10 -5 20 0 M212 ${MAP_H - 14} q10 -5 20 0 M120 ${MAP_H - 10} q8 -4 16 0 M276 ${MAP_H - 22} q8 -4 16 0`;

const Z1 = ZONE_H;
const Z2 = ZONE_H * 2;
export const SCENERY = [
  // —— 第一章 公园小路 ——
  at(160, 62, ARCH),
  tree(262, 40, 13),
  tree(292, 72, 10),
  at(30, 136, BENCH),
  tree(118, 140, 9),
  tree(30, 214, 12),
  at(252, 238, FLOWERBED),
  tree(30, 306, 12),
  tree(62, 320, 10),
  tree(92, 304, 9),
  tree(290, 404, 12),
  tree(262, 430, 9),
  at(26, 456, FLOWERBED),
  tree(130, 532, 12),
  tree(282, 560, 11),
  // —— 第二章 池塘边 ——
  pond(272, Z1 + 76, 38, 15),
  lily(286, Z1 + 74),
  reeds(240, Z1 + 86),
  pond(66, Z1 + 158, 50, 18),
  lily(84, Z1 + 152),
  duck(52, Z1 + 160),
  reeds(18, Z1 + 168),
  tree(274, Z1 + 252, 12),
  reeds(294, Z1 + 300),
  pond(60, Z1 + 312, 46, 16),
  lily(40, Z1 + 308),
  duck(82, Z1 + 314),
  reeds(30, Z1 + 386),
  tree(284, Z1 + 418, 11),
  reeds(256, Z1 + 446),
  pond(62, Z1 + 468, 46, 15),
  lily(78, Z1 + 462),
  tree(40, Z1 + 530, 12),
  tree(300, Z1 + 560, 10),
  reeds(272, Z1 + 590),
  // —— 第三章 海边 ——
  palm(274, Z2 + 92, 1.5),
  palm(300, Z2 + 108, 1.1),
  at(24, Z2 + 100, LIGHTHOUSE),
  starfish(40, Z2 + 222),
  shell(84, Z2 + 212),
  shell(256, Z2 + 228),
  palm(280, Z2 + 270, 1.3),
  shell(40, Z2 + 312),
  starfish(268, Z2 + 304, '#f6c94c'),
  shell(44, Z2 + 372),
  palm(28, Z2 + 470, 1.3),
  starfish(286, Z2 + 450),
  palm(292, Z2 + 590, 1.2),
  shell(30, Z2 + 598),
].join('');

