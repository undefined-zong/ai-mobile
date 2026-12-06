<script lang="ts">
let seq = 0;
</script>

<script setup lang="ts">
import MindArt from './MindArt.vue';

/**
 * 户外散步页上面那条小路：小猫站在路中间，walking 时迈腿走，云、远山、树、路边的草和花一层层往后退（越近退得越快）。
 * 整张是一个 360×168 的 SVG，小猫按 1:1 放进来，最近那层按脚蹬地的速度退（一步蹬 13.2 格、0.44 秒 ≈ 30 格/秒，360 格一圈 12 秒），脚和地对得上。
 * 每层画两份首尾接着，往左挪满 360 再从头来，看着没有接缝。
 */
defineProps<{ walking: boolean }>();
const id = `ws${++seq}`;
const TILES = [0, 360];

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
  <svg class="walk-scene" :class="{ on: walking }" viewBox="0 0 360 168" fill="none" stroke="#2b2a26" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" :aria-label="walking ? '小猫在路上走' : '小猫站在路口'">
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
    <g class="lane" style="--dur: 120s">
      <g v-for="dx in TILES" :key="dx" :transform="`translate(${dx} 0)`">
        <path :d="cloud(30, 40, 1.1)" fill="#fffdf7" />
        <path :d="cloud(196, 26, 0.8)" fill="#fffdf7" />
      </g>
    </g>

    <!-- 远山 -->
    <g class="lane" style="--dur: 60s">
      <g v-for="dx in TILES" :key="dx" :transform="`translate(${dx} 0)`">
        <path d="M0 106 C30 106 60 86 110 88 C160 90 180 108 230 104 C280 100 300 88 330 94 C342 97 350 106 360 106 V124 H0Z" fill="#cfe6b4" stroke="none" />
        <path d="M0 106 C30 106 60 86 110 88 C160 90 180 108 230 104 C280 100 300 88 330 94 C342 97 350 106 360 106" stroke="#9fc184" stroke-width="2" />
      </g>
    </g>

    <!-- 树 -->
    <g class="lane" style="--dur: 26s">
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
    <g class="lane" style="--dur: 12s">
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

    <MindArt name="walk-cat" :size="120" x="114" y="41" :class="{ walking }" />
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
.lane {
  animation: lane var(--dur) linear infinite;
  animation-play-state: paused;
}
.on .lane {
  animation-play-state: running;
}
@keyframes lane {
  to {
    transform: translateX(-360px);
  }
}
</style>
