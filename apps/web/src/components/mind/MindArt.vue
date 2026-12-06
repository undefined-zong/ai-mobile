<script setup lang="ts">
import { useId } from 'vue';
import MindKitty, { type KittyPose } from './MindKitty.vue';

/**
 * 心理健康里每样东西的手绘小图（同一种画法：深棕粗描边、平涂、圆角），全是 SVG，不用素材文件。
 * name 是工具 id（moodLog、joy……），另有分区（catMood、catAnxiety、catStress）和焦虑之旅的终点 beach。
 * pose、calm 只给带小猫的图用（呼吸页的大图跟着计时睁眼、闭眼）。
 *
 * 画法上的规矩：
 * - 前后关系靠先后画：后面的东西先画，前面的东西盖住它的根部；
 * - 几块拼成的形状（云、花、脚印）先整体画一层深色的"影子"，再整体铺颜色，外面只剩一圈轮廓；
 * - 装饰都放在形状里面或者外面留出空隙，线条只在轮廓处相接。
 */
withDefaults(defineProps<{ name: string; size?: number; pose?: KittyPose; calm?: boolean }>(), { size: 96, pose: undefined, calm: undefined });
const S = '#3a2f28';
const SW = 3.2;
/** 海滩那幅按圆角框裁边，每个实例自己的 id */
const clipId = `mind-beach-${useId()}`;

type Circle = [number, number, number];
type Box = [number, number, number, number, number];
/** 云：几个圆加一条圆角底 */
const MOOD_CLOUD: { c: Circle[]; r: Box } = {
  c: [
    [36, 68, 12],
    [55, 58, 17],
    [76, 66, 13],
  ],
  r: [26, 64, 60, 19, 9.5],
};
const BREATH_CLOUD: { c: Circle[]; r: Box } = {
  c: [
    [28, 88, 14],
    [50, 78, 19],
    [74, 76, 20],
    [96, 90, 13],
  ],
  r: [12, 88, 98, 22, 11],
};
const SKY_CLOUD: { c: Circle[]; r: Box } = {
  c: [
    [24, 26, 6],
    [33, 22, 8],
    [42, 26, 6],
  ],
  r: [17, 24, 31, 9, 4.5],
};

/** 雨滴（尖朝上）：中心 (x, y) */
const drop = (x: number, y: number, s = 1) =>
  `M${x} ${y - 7 * s} C${x} ${y - 7 * s} ${x - 5 * s} ${y - 1 * s} ${x - 5 * s} ${y + 2.5 * s} A${5 * s} ${5 * s} 0 0 0 ${x + 5 * s} ${y + 2.5 * s} C${x + 5 * s} ${y - 1 * s} ${x} ${y - 7 * s} ${x} ${y - 7 * s} Z`;
/** 爱心：中心 (0, 0)，宽约 14 */
const HEART = 'M0 6 C-9 0 -7 -8 0 -3.5 C7 -8 9 0 0 6 Z';
/** 叶子：横着，长 14 */
const LEAF = 'M-7 0 Q0 -7 7 0 Q0 7 -7 0 Z';
/** 五角星：外半径 r */
function star(r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.48 : r;
    pts.push(`${(Math.cos(a) * rr).toFixed(2)} ${(Math.sin(a) * rr).toFixed(2)}`);
  }
  return `M${pts.join(' L')} Z`;
}
const STAR7 = star(7.5);
const STAR5 = star(5.5);
/** 实心猫爪印：肉垫 + 四个脚趾，彼此留缝 */
const PAW_TOES: [number, number][] = [
  [-8.5, -4],
  [-3.6, -9.4],
  [3.6, -9.4],
  [8.5, -4],
];
/** 花瓣的位置（五瓣，绕中心 5.5） */
const PETALS: [number, number][] = [0, 1, 2, 3, 4].map((i) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
  return [Math.cos(a) * 5.5, Math.sin(a) * 5.5];
});
/** 散步的脚印：x、y、转角 */
const PRINTS: [number, number, number][] = [
  [28, 98, 40],
  [52, 86, 50],
  [58, 60, 30],
  [82, 48, 45],
];
/** 浪：后背、浪尖往里卷、前脸落到海面，海面往右铺开，底边圆角；一整块，没有另外的底座 */
const WAVE =
  'M10 100 Q14 50 54 40 Q90 32 102 60 Q106 76 92 80 Q80 82 80 70 Q80 60 90 62 Q84 50 66 56 Q46 66 50 92 Q62 86 76 90 T104 90 L114 90 V100 Q114 106 108 106 H16 Q10 106 10 100 Z';
/** 太阳的光芒：角度（度） */
const rays = (cx: number, cy: number, r1: number, r2: number, angles: number[]) =>
  angles
    .map((d) => {
      const a = (d * Math.PI) / 180;
      return `M${(cx + Math.cos(a) * r1).toFixed(1)} ${(cy + Math.sin(a) * r1).toFixed(1)} L${(cx + Math.cos(a) * r2).toFixed(1)} ${(cy + Math.sin(a) * r2).toFixed(1)}`;
    })
    .join(' ');
const MOOD_RAYS = rays(78, 42, 23, 30, [-135, -90, -45, 0, 35]);
const SUN_RAYS = rays(60, 60, 33, 42, [0, 45, 90, 135, 180, 225, 270, 315]);
/** 焦虑之旅的小路：从左下角弯到沙丘脚下（尽头被沙丘盖住） */
const ROAD = 'M4 106 C38 110 60 98 52 84 C44 70 54 60 84 58';
/** 树冠：三个圆拼成一团，相对树干顶端的位置 */
const TREES: { x: number; y: number; c: Circle[] }[] = [
  {
    x: 22,
    y: 62,
    c: [
      [-7, 0, 6.5],
      [0, -6, 8],
      [7, 0, 6.5],
      [0, 1, 6.5],
    ],
  },
  {
    x: 98,
    y: 90,
    c: [
      [-7, 0, 6.5],
      [0, -6, 8],
      [7, 0, 6.5],
      [0, 1, 6.5],
    ],
  },
];
/** 圆弧：圆心、半径、起止角（度），顺时针 */
function arc(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (d: number) => [cx + Math.cos((d * Math.PI) / 180) * r, cy + Math.sin((d * Math.PI) / 180) * r].map((v) => v.toFixed(1)).join(' ');
  return `M${p(a0)} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
}
/** 烦恼匣子：纸箱三个面的顶点、胶带 */
const BOX_TOP = 'M18 44 L60 30 L102 44 L60 58 Z';
const BOX_LEFT = 'M18 44 L60 58 V106 L18 90 Z';
const BOX_RIGHT = 'M60 58 L102 44 V90 L60 106 Z';
const TAPE_TOP = 'M34.3 38.6 L43.7 35.4 L85.7 49.4 L76.3 52.6 Z';
const TAPE_SIDE = 'M76.3 52.6 L85.7 49.4 V65.4 L76.3 68.6 Z';
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 120 120" class="mind-art" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
    <!-- 心情日志：云后面探出来的太阳，两滴雨 -->
    <g v-if="name === 'moodLog'">
      <path :d="MOOD_RAYS" :stroke="S" :stroke-width="SW" />
      <circle cx="78" cy="42" r="17" fill="#f7c35c" :stroke="S" :stroke-width="SW" />
      <g :fill="S" :stroke="S" :stroke-width="SW * 2">
        <circle v-for="(c, i) in MOOD_CLOUD.c" :key="i" :cx="c[0]" :cy="c[1]" :r="c[2]" />
        <rect :x="MOOD_CLOUD.r[0]" :y="MOOD_CLOUD.r[1]" :width="MOOD_CLOUD.r[2]" :height="MOOD_CLOUD.r[3]" :rx="MOOD_CLOUD.r[4]" />
      </g>
      <g fill="#f4f1ff">
        <circle v-for="(c, i) in MOOD_CLOUD.c" :key="i" :cx="c[0]" :cy="c[1]" :r="c[2]" />
        <rect :x="MOOD_CLOUD.r[0]" :y="MOOD_CLOUD.r[1]" :width="MOOD_CLOUD.r[2]" :height="MOOD_CLOUD.r[3]" :rx="MOOD_CLOUD.r[4]" />
      </g>
      <path :d="drop(44, 100)" fill="#9fc3ea" :stroke="S" stroke-width="2.6" />
      <path :d="drop(66, 100)" fill="#9fc3ea" :stroke="S" stroke-width="2.6" />
    </g>

    <!-- 愉快活动：四色风筝，尾巴上两个蝴蝶结 -->
    <g v-else-if="name === 'joy'">
      <path d="M60 78 C52 88 70 94 62 104 C54 114 50 112 42 112" fill="none" :stroke="S" stroke-width="2.6" />
      <path d="M60 10 L60 38 L30 38 Z" fill="#f59b8b" />
      <path d="M60 10 L90 38 L60 38 Z" fill="#f7c35c" />
      <path d="M90 38 L60 78 L60 38 Z" fill="#f59b8b" />
      <path d="M30 38 L60 78 L60 38 Z" fill="#8fc6a8" />
      <path d="M60 10 V78 M30 38 H90" :stroke="S" stroke-width="2.4" />
      <path d="M60 10 L90 38 L60 78 L30 38 Z" fill="none" :stroke="S" :stroke-width="SW" />
      <g v-for="(b, i) in [[61, 89], [52, 109.6]]" :key="i" :transform="`translate(${b[0]} ${b[1]})`">
        <path d="M0 0 L-8 -4.5 L-8 4.5 Z M0 0 L8 -4.5 L8 4.5 Z" fill="#b9a3e6" :stroke="S" stroke-width="2.2" />
        <circle r="2.3" fill="#b9a3e6" :stroke="S" stroke-width="2" />
      </g>
    </g>

    <!-- 宝盒：掀开的木箱，盖子立在后面，两张照片露出来 -->
    <g v-else-if="name === 'treasure'">
      <path d="M24 60 V44 Q24 24 60 24 Q96 24 96 44 V60 Z" fill="#c98b55" :stroke="S" :stroke-width="SW" />
      <path d="M31 60 V46 Q31 31 60 31 Q89 31 89 46 V60 Z" fill="#8f5a33" />
      <g transform="rotate(-9 49 48)">
        <rect x="39" y="36" width="20" height="24" rx="2" fill="#fff" :stroke="S" stroke-width="2.6" />
        <path :d="HEART" transform="translate(49 46) scale(0.6)" fill="#f59b8b" :stroke="S" stroke-width="3" />
      </g>
      <g transform="rotate(8 71 47)">
        <rect x="61" y="35" width="20" height="24" rx="2" fill="#fde9b8" :stroke="S" stroke-width="2.6" />
        <circle cx="71" cy="44" r="4" fill="#f7c35c" :stroke="S" stroke-width="2" />
      </g>
      <rect x="20" y="58" width="80" height="44" rx="6" fill="#b97a46" />
      <rect x="20" y="58" width="80" height="12" rx="6" fill="#a0663a" />
      <rect x="20" y="64" width="80" height="6" fill="#a0663a" />
      <rect x="20" y="58" width="80" height="44" rx="6" fill="none" :stroke="S" :stroke-width="SW" />
      <path d="M20 70 H100" :stroke="S" stroke-width="2.6" />
      <rect x="52" y="63" width="16" height="17" rx="3.5" fill="#f7c35c" :stroke="S" stroke-width="2.6" />
      <path d="M60 69 v5" :stroke="S" stroke-width="2.6" />
      <circle cx="30" cy="92" r="2" :fill="S" />
      <circle cx="90" cy="92" r="2" :fill="S" />
    </g>

    <!-- 关爱习惯：喷壶，壶嘴、把手都从壶身后面伸出来 -->
    <g v-else-if="name === 'care'">
      <path d="M80 62 C100 58 104 90 78 88" fill="none" :stroke="S" stroke-width="10.4" />
      <path d="M80 62 C100 58 104 90 78 88" fill="none" stroke="#f7c84f" stroke-width="4" />
      <path d="M44 70 L20 44 L13 51 L44 86 Z" fill="#f7c84f" :stroke="S" :stroke-width="SW" />
      <ellipse cx="15" cy="46" rx="9" ry="5.5" transform="rotate(-45 15 46)" fill="#f9d978" :stroke="S" :stroke-width="SW" />
      <path d="M34 52 H86 L81 98 Q80 104 74 104 H46 Q40 104 39 98 Z" fill="#f7c84f" :stroke="S" :stroke-width="SW" />
      <ellipse cx="60" cy="52" rx="26" ry="6" fill="#f9d978" :stroke="S" :stroke-width="SW" />
      <ellipse cx="60" cy="52" rx="13" ry="2.8" fill="#d9a634" :stroke="S" stroke-width="2.2" />
      <path :d="HEART" transform="translate(61 80)" fill="#f08a5d" :stroke="S" stroke-width="2.2" />
      <path :d="drop(6, 66, 0.7)" fill="#9fc3ea" :stroke="S" stroke-width="2" />
      <path :d="drop(14, 76, 0.7)" fill="#9fc3ea" :stroke="S" stroke-width="2" />
      <path :d="drop(4, 84, 0.7)" fill="#9fc3ea" :stroke="S" stroke-width="2" />
    </g>

    <!-- 户外散步：一串实心的小猫脚印，路边一朵小花、两丛草 -->
    <g v-else-if="name === 'walk'">
      <g v-for="(p, i) in PRINTS" :key="i" :transform="`translate(${p[0]} ${p[1]}) rotate(${p[2]})`" fill="#c9a27a">
        <ellipse cx="0" cy="4" rx="7" ry="6" />
        <circle v-for="(t, j) in PAW_TOES" :key="j" :cx="t[0]" :cy="t[1]" r="2.8" />
      </g>
      <path d="M96 96 V108" stroke="#7fb06e" stroke-width="2.6" />
      <path d="M96 104 Q101 99 105 101 Q101 106 96 104 Z" fill="#9cc98c" :stroke="S" stroke-width="1.8" />
      <g transform="translate(96 90)">
        <circle v-for="(q, j) in PETALS" :key="j" :cx="q[0]" :cy="q[1]" r="5" :fill="S" />
        <circle v-for="(q, j) in PETALS" :key="`w${j}`" :cx="q[0]" :cy="q[1]" r="3.4" fill="#fff" />
        <circle r="2.8" fill="#f7c35c" :stroke="S" stroke-width="1.6" />
      </g>
      <path d="M18 64 q-2 -6 -5 -8 M20 64 q0 -7 1 -11 M22 64 q2 -5 6 -7" fill="none" stroke="#7fb06e" stroke-width="2.6" />
      <path d="M92 26 q-2 -6 -5 -8 M94 26 q0 -7 1 -11 M96 26 q2 -5 6 -7" fill="none" stroke="#7fb06e" stroke-width="2.6" />
    </g>

    <!-- 感恩罐：玻璃罐，里面的叶子、心心、星星彼此留缝 -->
    <g v-else-if="name === 'gratitude'">
      <path d="M38 27 H82 Q86 34 92 42 Q96 48 96 58 V96 Q96 106 86 106 H34 Q24 106 24 96 V58 Q24 48 28 42 Q34 34 38 27 Z" fill="#e8f4fa" :stroke="S" :stroke-width="SW" />
      <rect x="38" y="16" width="44" height="11" rx="4" fill="#eae3d3" :stroke="S" stroke-width="3" />
      <path d="M33 52 Q30 64 31 80" fill="none" stroke="#fff" stroke-width="4" />
      <path :d="HEART" transform="translate(46 91)" fill="#f08a5d" :stroke="S" stroke-width="2.2" />
      <path :d="HEART" transform="translate(75 69) rotate(12)" fill="#f59b8b" :stroke="S" stroke-width="2.2" />
      <path :d="LEAF" transform="translate(70 92) rotate(-20)" fill="#9cc98c" :stroke="S" stroke-width="2.2" />
      <path :d="LEAF" transform="translate(45 68) rotate(25)" fill="#9cc98c" :stroke="S" stroke-width="2.2" />
      <path :d="STAR5" transform="translate(60 79) rotate(-8)" fill="#f7c35c" :stroke="S" stroke-width="2" />
    </g>

    <!-- 思维侦探：放大镜，把手从镜框后面伸出来 -->
    <g v-else-if="name === 'detective'">
      <g transform="rotate(-45 48 48)">
        <rect x="41" y="74" width="14" height="36" rx="7" fill="#6b4a2f" :stroke="S" :stroke-width="SW" />
        <rect x="39" y="72" width="18" height="10" rx="3" fill="#f7c84f" :stroke="S" :stroke-width="SW" />
      </g>
      <circle cx="48" cy="48" r="29" fill="#f7c84f" :stroke="S" :stroke-width="SW" />
      <circle cx="48" cy="48" r="20" fill="#d9f0f7" :stroke="S" stroke-width="3" />
      <path :d="arc(48, 48, 13, 200, 255)" fill="none" stroke="#fff" stroke-width="4" />
    </g>

    <!-- 每日日记：摊开的本子，左页几行字和一颗心，右页一颗星和一支笔 -->
    <g v-else-if="name === 'journal'">
      <path d="M7 44 Q7 40 11 40 H109 Q113 40 113 44 V103 Q84 96 60 107 Q36 96 7 103 Z" fill="#f08a5d" :stroke="S" :stroke-width="SW" />
      <path d="M14 36 Q36 28 60 38 V100 Q36 90 14 98 Z" fill="#fffaf0" :stroke="S" :stroke-width="SW" />
      <path d="M60 38 Q84 28 106 36 V98 Q84 90 60 100 Z" fill="#fffaf0" :stroke="S" :stroke-width="SW" />
      <path d="M23 50 Q35 46 50 51 M23 62 Q35 58 50 63 M23 74 Q31 71 40 74" fill="none" stroke="#c9c2b4" stroke-width="2.4" />
      <path :d="HEART" transform="translate(44 85) scale(0.8)" fill="#f59b8b" :stroke="S" stroke-width="2.6" />
      <path :d="STAR7" transform="translate(73 54)" fill="#f7c35c" :stroke="S" stroke-width="2" />
      <g transform="translate(99 46) rotate(110.9)">
        <path d="M32 -4 L42 0 L32 4 Z" fill="#f6e2c0" :stroke="S" stroke-width="2.4" />
        <path d="M38.5 -1.4 L42 0 L38.5 1.4 Z" :fill="S" />
        <rect x="0" y="-4" width="32" height="8" rx="1.5" fill="#8fb3f0" :stroke="S" stroke-width="2.4" />
        <path d="M7 -4 V4" :stroke="S" stroke-width="2" />
      </g>
    </g>

    <!-- 焦虑之旅：一条小路弯弯地通到沙丘上的小旗；路的尽头藏在沙丘后面，两棵树和路彼此留缝 -->
    <g v-else-if="name === 'journey'">
      <circle cx="26" cy="22" r="9" fill="#f7c35c" :stroke="S" stroke-width="2.6" />
      <path :d="ROAD" fill="none" :stroke="S" stroke-width="15.4" />
      <path :d="ROAD" fill="none" stroke="#f2e2b8" stroke-width="9" />
      <path :d="ROAD" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 6" stroke-linecap="butt" />
      <path d="M92 52 V18" :stroke="S" :stroke-width="SW" />
      <path d="M92 18 L110 25 L92 32 Z" fill="#f08a5d" :stroke="S" stroke-width="2.8" />
      <path d="M72 62 Q92 40 112 62 Z" fill="#f7dfa8" :stroke="S" :stroke-width="SW" />
      <g v-for="(t, i) in TREES" :key="i">
        <path :d="`M${t.x} ${t.y + 4} V${t.y + 14}`" :stroke="S" stroke-width="3" />
        <g :fill="S" :stroke="S" :stroke-width="SW * 2">
          <circle v-for="(c, j) in t.c" :key="j" :cx="t.x + c[0]" :cy="t.y + c[1]" :r="c[2]" />
        </g>
        <circle v-for="(c, j) in t.c" :key="`g${j}`" :cx="t.x + c[0]" :cy="t.y + c[1]" :r="c[2]" fill="#9cc98c" />
      </g>
    </g>

    <!-- 五感点名：五个彩色小圆：看、摸、听、闻、尝 -->
    <g v-else-if="name === 'senses'">
      <g transform="translate(60 26)">
        <circle r="17" fill="#8ec5e8" :stroke="S" stroke-width="3" />
        <path d="M-11 0 Q0 -13 11 0 Q0 13 -11 0 Z" fill="#fff" :stroke="S" stroke-width="2.4" />
        <circle r="4" :fill="S" />
        <circle cx="1.5" cy="-1.5" r="1.2" fill="#fff" />
      </g>
      <g transform="translate(26 54)" :fill="S">
        <circle r="17" fill="#f7c35c" :stroke="S" stroke-width="3" />
        <ellipse cx="0" cy="4" rx="5.6" ry="4.6" />
        <circle v-for="(t, j) in PAW_TOES" :key="j" :cx="t[0] * 0.78" :cy="t[1] * 0.78" r="2.2" />
      </g>
      <g transform="translate(94 54)">
        <circle r="17" fill="#9cc98c" :stroke="S" stroke-width="3" />
        <path d="M2 6 V-9 Q8 -6 8 1" fill="none" :stroke="S" stroke-width="2.4" />
        <ellipse cx="-2" cy="6.5" rx="4.4" ry="3.3" transform="rotate(-20 -2 6.5)" :fill="S" />
      </g>
      <g transform="translate(38 92)">
        <circle r="17" fill="#b9a3e6" :stroke="S" stroke-width="3" />
        <path d="M0 11 V0" :stroke="S" stroke-width="2.2" />
        <path d="M0 10 Q6 10 8 5 Q2 5 0 10 Z" fill="#9cc98c" :stroke="S" stroke-width="1.8" />
        <path d="M-6 -7 L-3 -3.5 L0 -7 L3 -3.5 L6 -7 V-2 Q6 2 0 2 Q-6 2 -6 -2 Z" fill="#fff" :stroke="S" stroke-width="2.2" />
      </g>
      <g transform="translate(82 92)">
        <circle r="17" fill="#f59b8b" :stroke="S" stroke-width="3" />
        <path d="M-9 -3 H9 Q9 9 0 9 Q-9 9 -9 -3 Z" :fill="S" :stroke="S" stroke-width="2" />
        <ellipse cx="0" cy="4.6" rx="4.2" ry="2.8" fill="#f7a5a0" />
      </g>
    </g>

    <!-- 1 分钟呼吸：小猫闭着眼坐在云上，云整个在后面 -->
    <g v-else-if="name === 'breath'">
      <g :fill="S" :stroke="S" :stroke-width="SW * 2">
        <circle v-for="(c, i) in BREATH_CLOUD.c" :key="i" :cx="c[0]" :cy="c[1]" :r="c[2]" />
        <rect :x="BREATH_CLOUD.r[0]" :y="BREATH_CLOUD.r[1]" :width="BREATH_CLOUD.r[2]" :height="BREATH_CLOUD.r[3]" :rx="BREATH_CLOUD.r[4]" />
      </g>
      <g fill="#dceef7">
        <circle v-for="(c, i) in BREATH_CLOUD.c" :key="i" :cx="c[0]" :cy="c[1]" :r="c[2]" />
        <rect :x="BREATH_CLOUD.r[0]" :y="BREATH_CLOUD.r[1]" :width="BREATH_CLOUD.r[2]" :height="BREATH_CLOUD.r[3]" :rx="BREATH_CLOUD.r[4]" />
      </g>
      <MindKitty :pose="pose ?? 'sit'" :calm="calm ?? true" :x="17" :y="2" :scale="0.72" />
    </g>

    <!-- 焦虑记录：一朵卷起来的浪，和海面连成一整块 -->
    <g v-else-if="name === 'anxLog' || name === 'catAnxiety'">
      <path :d="WAVE" fill="#8ec5e8" :stroke="S" :stroke-width="SW" />
      <path d="M24 86 Q26 64 44 52" fill="none" stroke="#fff" stroke-width="3.4" />
      <path d="M74 99 H84 M92 98 H100" stroke="#fff" stroke-width="3" />
      <template v-if="name === 'anxLog'">
        <circle cx="100" cy="30" r="4" fill="#fff" :stroke="S" stroke-width="2" />
        <circle cx="110" cy="42" r="2.6" fill="#fff" :stroke="S" stroke-width="1.8" />
      </template>
    </g>

    <!-- 安心角落：亮着灯的小屋；烟囱、墙都在屋顶后面 -->
    <g v-else-if="name === 'corner'">
      <rect x="72" y="26" width="10" height="26" fill="#c98b55" :stroke="S" stroke-width="2.8" />
      <rect x="70" y="21" width="14" height="6" rx="2" fill="#b97a46" :stroke="S" stroke-width="2.8" />
      <path d="M74 15 q4 -4 0 -8 M81 15 q4 -4 0 -8" fill="none" stroke="#b5b0a5" stroke-width="2.4" />
      <rect x="30" y="58" width="60" height="46" fill="#fff7e6" :stroke="S" :stroke-width="SW" />
      <path d="M22 62 L60 28 L98 62 Z" fill="#f08a5d" :stroke="S" :stroke-width="SW" />
      <rect x="38" y="70" width="18" height="16" rx="2" fill="#f7d36a" :stroke="S" stroke-width="2.8" />
      <path d="M47 70 V86 M38 78 H56" :stroke="S" stroke-width="2.2" />
      <path d="M66 104 V82 Q66 74 74 74 Q82 74 82 82 V104" fill="#b97a46" :stroke="S" stroke-width="2.8" />
      <circle cx="78" cy="90" r="1.8" :fill="S" />
      <path d="M10 104 H110" :stroke="S" :stroke-width="SW" />
      <path d="M94 104 a7 7 0 0 1 14 0 Z" fill="#9cc98c" :stroke="S" stroke-width="2.6" />
    </g>

    <!-- 小猫太极：圆垫子上，一只爪举高、一只往下按 -->
    <g v-else-if="name === 'taichi'">
      <circle cx="60" cy="60" r="50" fill="#fbefe0" />
      <ellipse cx="60" cy="104" rx="30" ry="4.5" fill="#efdcc0" />
      <MindKitty :pose="pose ?? 'crane'" :calm="calm ?? true" :x="8.4" :y="6" :scale="0.86" />
    </g>

    <!-- 思绪清空：大中小三个泡泡，彼此分开，反光都在泡泡里面 -->
    <g v-else-if="name === 'clear'">
      <circle cx="50" cy="54" r="32" fill="#e3f3fa" :stroke="S" :stroke-width="SW" />
      <path :d="arc(50, 54, 22, 200, 250)" fill="none" stroke="#fff" stroke-width="5" />
      <path :d="arc(50, 54, 24, 20, 60)" fill="none" stroke="#f3d2e6" stroke-width="3" />
      <circle cx="92" cy="88" r="14" fill="#e3f3fa" :stroke="S" stroke-width="3" />
      <path :d="arc(92, 88, 8, 205, 255)" fill="none" stroke="#fff" stroke-width="3.4" />
      <circle cx="96" cy="34" r="6" fill="#e3f3fa" :stroke="S" stroke-width="2.4" />
      <circle cx="24" cy="100" r="4" fill="#e3f3fa" :stroke="S" stroke-width="2.2" />
    </g>

    <!-- 冥想：一朵青绿的火苗 -->
    <g v-else-if="name === 'meditate'">
      <ellipse cx="60" cy="106" rx="22" ry="5" fill="#cfeee2" />
      <path d="M60 104 C34 104 30 80 42 62 C48 72 52 72 52 64 C52 48 60 34 58 14 C76 28 86 46 84 66 C90 62 92 56 92 52 C100 70 94 104 60 104 Z" fill="#5fd0b4" :stroke="S" :stroke-width="SW" />
      <path d="M60 97 C49 97 47 86 52 79 C56 84 60 82 60 77 C66 82 71 88 68 95 Q65 97 60 97 Z" fill="#c9f3e6" />
    </g>

    <!-- 烦恼匣子：封好胶带的纸箱，侧面盖了个猫爪章；先铺面、再贴胶带、最后统一描边 -->
    <g v-else-if="name === 'worry'">
      <path :d="BOX_TOP" fill="#e8dcc6" />
      <path :d="BOX_LEFT" fill="#f1e8d6" />
      <path :d="BOX_RIGHT" fill="#e2d4bb" />
      <path :d="TAPE_TOP" fill="#d6a868" />
      <path :d="TAPE_SIDE" fill="#c99a5b" />
      <path d="M18 44 L60 30 L102 44 V90 L60 106 L18 90 Z M18 44 L60 58 L102 44 M60 58 V106" fill="none" :stroke="S" :stroke-width="SW" />
      <g transform="translate(38 79)" fill="#f08a5d">
        <ellipse cx="0" cy="3.5" rx="5" ry="4.2" />
        <circle v-for="(t, j) in PAW_TOES" :key="j" :cx="t[0] * 0.62" :cy="t[1] * 0.62" r="1.9" />
      </g>
    </g>

    <!-- AI 心理咨询：小猫和一个说话的泡泡，泡泡离耳朵留着缝 -->
    <g v-else-if="name === 'talk'">
      <path d="M74 8 H108 Q114 8 114 14 V36 Q114 42 108 42 H88 L78 52 L80 42 H74 Q68 42 68 36 V14 Q68 8 74 8 Z" fill="#fff" :stroke="S" stroke-width="3" />
      <path :d="HEART" transform="translate(91 25)" fill="#f08a5d" :stroke="S" stroke-width="2.2" />
      <MindKitty :pose="pose ?? 'sit'" :calm="calm ?? false" :x="-6" :y="22" :scale="0.8" />
    </g>

    <!-- 焦虑之旅的终点：海滩上举着两只爪的小猫 -->
    <g v-else-if="name === 'beach'">
      <clipPath :id="clipId"><rect x="0" y="0" width="120" height="120" rx="16" /></clipPath>
      <g :clip-path="`url(#${clipId})`">
      <rect x="0" y="0" width="120" height="120" fill="#dff0f7" />
      <circle cx="92" cy="26" r="12" fill="#f7c35c" :stroke="S" stroke-width="2.6" />
      <g :fill="S" :stroke="S" stroke-width="5.2">
        <circle v-for="(c, i) in SKY_CLOUD.c" :key="i" :cx="c[0]" :cy="c[1]" :r="c[2]" />
        <rect :x="SKY_CLOUD.r[0]" :y="SKY_CLOUD.r[1]" :width="SKY_CLOUD.r[2]" :height="SKY_CLOUD.r[3]" :rx="SKY_CLOUD.r[4]" />
      </g>
      <g fill="#fff">
        <circle v-for="(c, i) in SKY_CLOUD.c" :key="i" :cx="c[0]" :cy="c[1]" :r="c[2]" />
        <rect :x="SKY_CLOUD.r[0]" :y="SKY_CLOUD.r[1]" :width="SKY_CLOUD.r[2]" :height="SKY_CLOUD.r[3]" :rx="SKY_CLOUD.r[4]" />
      </g>
      <path d="M-4 58.6 Q30 52 60 58 T124 57.4 V84 H-4 Z" fill="#8ec5e8" />
      <path d="M-4 58.6 Q30 52 60 58 T124 57.4" fill="none" :stroke="S" stroke-width="2.6" />
      <path d="M-4 80.8 Q40 72 80 78 T124 75 V124 H-4 Z" fill="#f2e2b8" />
      <path d="M-4 80.8 Q40 72 80 78 T124 75" fill="none" :stroke="S" stroke-width="2.6" />
      <path :d="STAR5" transform="translate(98 100) rotate(12)" fill="#f59b8b" :stroke="S" stroke-width="2" />
      <MindKitty pose="up" :x="23" :y="44" :scale="0.62" />
      </g>
      <rect x="1.3" y="1.3" width="117.4" height="117.4" rx="15" fill="none" :stroke="S" stroke-width="2.6" />
    </g>

    <!-- 分区：应对抑郁（笑着的太阳）、缓解压力（气球） -->
    <g v-else-if="name === 'catMood'">
      <path :d="SUN_RAYS" :stroke="S" :stroke-width="SW" />
      <circle cx="60" cy="60" r="26" fill="#f7c35c" :stroke="S" :stroke-width="SW" />
      <path d="M49 58 q3.5 -3.5 7 0 M64 58 q3.5 -3.5 7 0 M52 67 q8 6 16 0" fill="none" :stroke="S" stroke-width="2.8" />
      <ellipse cx="46" cy="66" rx="4" ry="2.4" fill="#f59b8b" opacity="0.7" />
      <ellipse cx="74" cy="66" rx="4" ry="2.4" fill="#f59b8b" opacity="0.7" />
    </g>
    <g v-else-if="name === 'catStress'">
      <path d="M60 86 C54 94 66 100 60 108" fill="none" :stroke="S" stroke-width="2.6" />
      <path d="M55 86 L60 79 L65 86 Z" fill="#f59b8b" :stroke="S" stroke-width="2.6" />
      <path d="M60 14 C82 14 90 34 86 50 C82 66 68 76 60 80 C52 76 38 66 34 50 C30 34 38 14 60 14 Z" fill="#f59b8b" :stroke="S" :stroke-width="SW" />
      <path d="M45 34 q3 -9 12 -11" fill="none" stroke="#fff" stroke-width="4" />
    </g>

    <g v-else>
      <MindKitty :pose="pose ?? 'sit'" :calm="calm ?? false" />
    </g>
  </svg>
</template>

<style scoped>
.mind-art {
  display: block;
  flex-shrink: 0;
  overflow: visible;
}
</style>
