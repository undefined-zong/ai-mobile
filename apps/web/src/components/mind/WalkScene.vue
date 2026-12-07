<script lang="ts">
let seq = 0;
</script>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { WALK_CAT } from './art';

/**
 * 户外散步页上面那条小路：小猫站在路中间。
 * 还没出发：小猫站在路口轻轻呼吸，头左右看看，尾巴慢慢甩；出发了：迈腿走，头一步点一下，云、远山、树、路边的草和花一层层往后退（越近退得越快）。
 * 和西瓜太极一样，每一帧在 requestAnimationFrame 里算好每一块此刻的样子，直接写到 SVG 的 transform 属性上（不走 Vue 重绘，也不靠 CSS 动画）。
 * 整张是一个 360×168 的 SVG，小猫按 1:1 放进来，最近那层按脚蹬地的速度退（一步蹬 13.2 格、0.44 秒 ≈ 30 格/秒，360 格一圈 12 秒），脚和地对得上。
 * 每层画两份首尾接着，往左挪满 360 再从头来，看着没有接缝。出发、停下时走和站之间过渡一秒左右，腿的幅度和地面的速度一起慢慢变。
 */
const props = defineProps<{ walking: boolean }>();
const id = `ws${++seq}`;
const TILES = [0, 360];
const root = ref<SVGSVGElement | null>(null);

const FAR_LEGS = WALK_CAT.legs.filter((l) => l.far);
const NEAR_LEGS = WALK_CAT.legs.filter((l) => !l.far);
/** 近侧拼成一个剪影：先画两倍粗的描边，再盖一层填充，只剩最外面一圈线 */
const LAYERS = [{ 'stroke-width': 6 }, { stroke: 'none' }];

/** 一步 0.8 秒，对角两条腿一组，两组差半步 */
const STEP = 0.8;
/** 0 → 1 → 0，一个来回 period 秒，两头慢中间快 */
const wave = (t: number, period: number) => (1 - Math.cos((2 * Math.PI * t) / period)) / 2;
const smooth = (u: number) => u * u * (3 - 2 * u);
/** 一条腿在一步里第 p（0~1）的样子：a 绕髋转的角度，k 腿的长短。着地那段（0→0.55）从前往后匀速蹬，抬起那段（0.55→1）腿收短一点往前迈 */
function stride(p: number) {
  if (p < 0.55) return { a: -16 + (32 * p) / 0.55, k: 1 };
  if (p < 0.78) {
    const u = smooth((p - 0.55) / 0.23);
    return { a: 16 - 16 * u, k: 1 - 0.16 * u };
  }
  const u = smooth((p - 0.78) / 0.22);
  return { a: -16 * u, k: 0.84 + 0.16 * u };
}

interface Parts {
  lanes: { el: SVGElement; dur: number }[];
  legs: { el: SVGElement; x: number; group: number }[];
  tail: SVGElement[];
  body: SVGElement[];
  head: SVGElement[];
}
let parts: Parts | null = null;
let raf = 0;
let last = 0;
/** 一直走的钟（呼吸、甩尾巴） */
let clock = 0;
/** 迈腿用的钟：走着、刚停下还在收腿时才走 */
let steps = 0;
/** 各层已经往左退了多少（按最近那层算的秒数，地面速度跟着 mix） */
let road = 0;
/** 0 站着 → 1 走着，出发、停下时慢慢过渡 */
let mix = props.walking ? 1 : 0;

const f = (v: number) => v.toFixed(2);
const put = (els: SVGElement[], t: string) => els.forEach((el) => el.setAttribute('transform', t));

function draw() {
  const p = parts;
  if (!p) return;
  for (const l of p.lanes) put([l.el], `translate(${f(-((road * 360) / l.dur) % 360)} 0)`);
  for (const l of p.legs) {
    const s = stride((steps / STEP + l.group * 0.5) % 1);
    const hx = l.x + 4.5;
    put([l.el], `translate(${hx} 78) rotate(${f(s.a * mix)}) scale(1 ${(1 - (1 - s.k) * mix).toFixed(4)}) translate(${-hx} -78)`);
  }
  const still = 1 - mix;
  // 站着时一口气 4 秒：背往上鼓一点，头跟着抬；头慢慢左右看
  const breath = wave(clock, 4) * still;
  put(p.body, `translate(60 88) scale(${(1 + 0.015 * breath).toFixed(4)} ${(1 + 0.05 * breath).toFixed(4)}) translate(-60 -88)`);
  const nod = 1.6 * wave(steps, STEP / 2) * mix - 1.7 * breath;
  const look = 3 * Math.sin((2 * Math.PI * clock) / 7) * still;
  put(p.head, `translate(0 ${f(nod)}) rotate(${f(look)} 80 62)`);
  // 尾巴绕根部摆：走着 1.6 秒一个来回，站着慢一倍、懒懒地甩
  const tail = mix * (-7 + 16 * wave(clock, 1.6)) + still * (-3 + 10 * wave(clock, 3.2));
  put(p.tail, `rotate(${f(tail)} 32 65)`);
}

function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  clock += dt;
  mix += ((props.walking ? 1 : 0) - mix) * (1 - Math.pow(0.05, dt));
  if (mix > 0.002) steps += dt;
  road += dt * mix;
  draw();
  raf = requestAnimationFrame(frame);
}

onMounted(() => {
  const el = root.value;
  if (!el) return;
  const all = (sel: string) => [...el.querySelectorAll<SVGElement>(sel)];
  parts = {
    lanes: all('[data-dur]').map((e) => ({ el: e, dur: Number(e.dataset.dur) })),
    legs: all('[data-leg]').map((e) => ({ el: e, x: Number(e.dataset.leg), group: Number(e.dataset.group) })),
    tail: all('[data-part="tail"]'),
    body: all('[data-part="body"]'),
    head: all('[data-part="head"]'),
  };
  draw();
  raf = requestAnimationFrame((t) => {
    last = t;
    frame(t);
  });
});
onBeforeUnmount(() => cancelAnimationFrame(raf));

/** 一朵云（左下角在 x, y） */
const cloud = (x: number, y: number, s: number) =>
  `M${x} ${y} C${x - 8 * s} ${y} ${x - 9 * s} ${y - 9 * s} ${x - 1 * s} ${y - 10 * s} C${x + 1 * s} ${y - 18 * s} ${x + 14 * s} ${y - 20 * s} ${x + 18 * s} ${y - 12 * s} C${x + 24 * s} ${y - 17 * s} ${x + 34 * s} ${y - 12 * s} ${x + 32 * s} ${y - 5 * s} C${x + 38 * s} ${y - 4 * s} ${x + 37 * s} ${y} ${x + 32 * s} ${y}Z`;

const TREES = [
  { x: 40, h: 34, r: 15, fill: '#8fcf6b' },
  { x: 150, h: 26, r: 12, fill: '#a8d672' },
  { x: 228, h: 38, r: 17, fill: '#7cc35d' },
  { x: 318, h: 28, r: 13, fill: '#a8d672' },
];
const TUFTS = [14, 82, 132, 196, 262, 300, 344];
const FLOWERS = [
  { x: 52, y: 160, c: '#f29f8f' },
  { x: 168, y: 162, c: '#fbd767' },
  { x: 236, y: 158, c: '#b7a4e0' },
  { x: 322, y: 161, c: '#fffdf7' },
];
const PEBBLES = [
  { x: 30, y: 147, rx: 4, ry: 2.4 },
  { x: 120, y: 137, rx: 3, ry: 1.8 },
  { x: 205, y: 148, rx: 5, ry: 2.6 },
  { x: 290, y: 139, rx: 3.4, ry: 2 },
];
</script>

<template>
  <svg ref="root" class="walk-scene" viewBox="0 0 360 168" fill="none" stroke="#2b2a26" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" :aria-label="walking ? '小猫在路上走' : '小猫站在路口'">
    <defs>
      <linearGradient :id="`${id}sky`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#d9edf6" />
        <stop offset="1" stop-color="#f4f9ec" />
      </linearGradient>
    </defs>
    <rect width="360" height="168" :fill="`url(#${id}sky)`" stroke="none" />

    <!-- 太阳不动 -->
    <g class="sun">
      <path d="M306 14 v-6 M306 58 v6 M284 36 h-6 M328 36 h6 M290.5 20.5 l-4 -4 M321.5 51.5 l4 4 M321.5 20.5 l4 -4 M290.5 51.5 l-4 4" stroke="#f0b93a" />
      <circle cx="306" cy="36" r="14" fill="#f6c94c" />
    </g>

    <!-- 云：最远，退得最慢 -->
    <g data-dur="120">
      <g v-for="dx in TILES" :key="dx" :transform="`translate(${dx} 0)`">
        <path :d="cloud(30, 40, 1.1)" fill="#fffdf7" />
        <path :d="cloud(196, 26, 0.8)" fill="#fffdf7" />
      </g>
    </g>

    <!-- 远山 -->
    <g data-dur="60">
      <g v-for="dx in TILES" :key="dx" :transform="`translate(${dx} 0)`">
        <path d="M0 106 C30 106 60 86 110 88 C160 90 180 108 230 104 C280 100 300 88 330 94 C342 97 350 106 360 106 V124 H0Z" fill="#cfe6b4" stroke="none" />
        <path d="M0 106 C30 106 60 86 110 88 C160 90 180 108 230 104 C280 100 300 88 330 94 C342 97 350 106 360 106" stroke="#9fc184" stroke-width="2" />
      </g>
    </g>

    <!-- 树 -->
    <g data-dur="26">
      <g v-for="dx in TILES" :key="dx" :transform="`translate(${dx} 0)`">
        <g v-for="t in TREES" :key="t.x">
          <path :d="`M${t.x} 124 V${124 - t.h}`" stroke-width="3.4" />
          <path :d="`M${t.x} 124 V${124 - t.h}`" stroke="#b9773f" stroke-width="1.4" />
          <circle :cx="t.x" :cy="124 - t.h - t.r * 0.6" :r="t.r" :fill="t.fill" />
          <path :d="`M${t.x - t.r * 0.55} ${124 - t.h - t.r * 0.8} q${t.r * 0.2} -${t.r * 0.45} ${t.r * 0.6} -${t.r * 0.5}`" stroke="#fffdf7" stroke-width="2.4" opacity="0.7" />
        </g>
      </g>
    </g>

    <!-- 草地和小路（铺满整条，不用动） -->
    <rect y="122" width="360" height="46" fill="#b9de95" stroke="none" />
    <path d="M-4 122 H364" stroke="#8fbf6e" stroke-width="2" />
    <rect y="133" width="360" height="20" fill="#f1e4c3" stroke="none" />
    <path d="M-4 133 H364 M-4 153 H364" stroke="#dcc89a" stroke-width="2" />

    <!-- 小猫脚下的影子 -->
    <ellipse cx="174" cy="143" rx="36" ry="3.6" fill="#2b2a26" opacity="0.08" stroke="none" />

    <!-- 最近的一层：路边的草、花，路上的小石子，按脚蹬地的速度退 -->
    <g data-dur="12">
      <g v-for="dx in TILES" :key="dx" :transform="`translate(${dx} 0)`">
        <path v-for="x in TUFTS" :key="`t${x}`" :d="`M${x} 131 q-1 -5 -3 -7 M${x} 131 q0 -6 1 -9 M${x} 131 q1 -4 4 -6`" stroke="#5f9e45" stroke-width="2" />
        <ellipse v-for="p in PEBBLES" :key="`p${p.x}`" :cx="p.x" :cy="p.y" :rx="p.rx" :ry="p.ry" fill="#d9c9a2" stroke="none" />
        <g v-for="f in FLOWERS" :key="`f${f.x}`">
          <path :d="`M${f.x} ${f.y + 6} V${f.y}`" stroke="#5f9e45" stroke-width="2" />
          <circle :cx="f.x - 3" :cy="f.y - 1" r="2.6" :fill="f.c" stroke-width="1.6" />
          <circle :cx="f.x + 3" :cy="f.y - 1" r="2.6" :fill="f.c" stroke-width="1.6" />
          <circle :cx="f.x" :cy="f.y - 4" r="2.6" :fill="f.c" stroke-width="1.6" />
          <circle :cx="f.x" :cy="f.y + 1.6" r="2.6" :fill="f.c" stroke-width="1.6" />
          <circle :cx="f.x" :cy="f.y - 1" r="1.7" fill="#f6c94c" stroke="none" />
        </g>
      </g>
    </g>

    <!-- 小猫（按 120×120 画的，左上角放在 114, 41）：远侧两条腿压在后面，近侧拼成一个剪影，脸在最上面 -->
    <g transform="translate(114 41)" stroke-width="3">
      <path v-for="l in FAR_LEGS" :key="l.x" :d="WALK_CAT.leg(l.x)" :fill="WALK_CAT.farFill" :data-leg="l.x" :data-group="l.group" />
      <g v-for="(layer, i) in LAYERS" :key="i" v-bind="layer">
        <path :d="WALK_CAT.tail" :fill="WALK_CAT.fill" data-part="tail" />
        <path v-for="l in NEAR_LEGS" :key="l.x" :d="WALK_CAT.leg(l.x)" :fill="WALK_CAT.fill" :data-leg="l.x" :data-group="l.group" />
        <path :d="WALK_CAT.body" :fill="WALK_CAT.fill" data-part="body" />
        <path :d="WALK_CAT.head" :fill="WALK_CAT.fill" data-part="head" />
      </g>
      <!-- eslint-disable-next-line vue/no-v-html -->
      <g data-part="head" v-html="WALK_CAT.face" />
    </g>
  </svg>
</template>

<style scoped>
.walk-scene {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 22px;
  overflow: hidden;
}
</style>
