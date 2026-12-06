<script setup lang="ts">
import { computed } from 'vue';

/**
 * 心理健康的小猫（手绘风：深棕描边、奶白身子、额头三道橘色虎斑）。放在 <svg viewBox="0 0 120 120"> 里用。
 * pose 决定两只前爪摆在哪：sit 坐着（身前两道线落在脚上）、wave 举一只、up 两只举高、open 张开、push 往前推（只看得见爪心）、hold 抱在胸前、down 往两边按、crane 一上一下。
 * calm：闭眼（呼吸、冥想时）。
 *
 * 画法：前爪是"深色粗线 + 奶白细线"叠出来的一条，描边自然连成一圈。
 * 往外伸的爪画在身子后面，由身子的轮廓盖住根部；身前的爪画在身子前面，根部藏在头下面。线条彼此只在轮廓处相接。
 */
export type KittyPose = 'sit' | 'wave' | 'up' | 'open' | 'push' | 'hold' | 'down' | 'crane';
const props = withDefaults(defineProps<{ pose?: KittyPose; calm?: boolean; x?: number; y?: number; scale?: number }>(), {
  pose: 'sit',
  calm: false,
  x: 0,
  y: 0,
  scale: 1,
});

const S = '#3a2f28';
const W = '#fffdf8';

interface Arm {
  d: string;
  /** line：坐着时身前的一道轮廓线，落在脚上；palm：朝前推的爪心（前腿朝着人，只看得见爪子和肉垫）；其余是有爪子的前腿 */
  kind?: 'line' | 'palm';
  paw?: [number, number];
  front: boolean;
}
/** 坐着：两道轮廓线从胸口落到脚上，脚就是前爪 */
const LINE_L: Arm = { d: 'M49 81 V98', kind: 'line', front: true };
const LINE_R: Arm = { d: 'M71 81 V98', kind: 'line', front: true };
const UP_L: Arm = { d: 'M46 82 Q30 72 18 50', paw: [18, 50], front: false };
const UP_R: Arm = { d: 'M74 82 Q90 72 102 50', paw: [102, 50], front: false };
const DOWN_L: Arm = { d: 'M48 78 Q38 84 28 90', paw: [28, 90], front: false };
const DOWN_R: Arm = { d: 'M72 78 Q82 84 92 90', paw: [92, 90], front: false };
const ARMS: Record<KittyPose, [Arm, Arm]> = {
  sit: [LINE_L, LINE_R],
  wave: [LINE_L, { d: 'M74 82 Q92 74 100 52', paw: [100, 52], front: false }],
  up: [UP_L, UP_R],
  open: [
    { d: 'M48 82 Q36 78 24 70', paw: [24, 70], front: false },
    { d: 'M72 82 Q84 78 96 70', paw: [96, 70], front: false },
  ],
  push: [
    { d: '', kind: 'palm', paw: [48, 79], front: true },
    { d: '', kind: 'palm', paw: [72, 79], front: true },
  ],
  hold: [
    { d: 'M45 64 C43 76 46 83 52.6 83', paw: [52.6, 83], front: true },
    { d: 'M75 64 C77 76 74 83 67.4 83', paw: [67.4, 83], front: true },
  ],
  down: [DOWN_L, DOWN_R],
  crane: [DOWN_L, UP_R],
};
const arms = computed(() => ARMS[props.pose] ?? ARMS.sit);
const back = computed(() => arms.value.filter((a) => !a.front));
const front = computed(() => arms.value.filter((a) => a.front));
</script>

<template>
  <g :transform="`translate(${x} ${y}) scale(${scale})`" class="kitty" stroke-linecap="round" stroke-linejoin="round">
    <!-- 尾巴：贴着地面往右卷，尖上一截橘色 -->
    <path d="M74 102 C90 108 104 106 108 96" fill="none" :stroke="S" stroke-width="10.4" />
    <path d="M74 102 C90 108 104 106 108 96" fill="none" :stroke="W" stroke-width="4" />
    <path d="M74 102 C90 108 104 106 108 96" fill="none" stroke="#e8954f" stroke-width="4" pathLength="100" stroke-dasharray="20 100" stroke-dashoffset="-80" />

    <!-- 往外伸的前爪：在身子后面 -->
    <template v-for="(a, i) in back" :key="`b${i}`">
      <g v-if="a.paw">
        <path :d="a.d" fill="none" :stroke="S" stroke-width="12.4" />
        <circle :cx="a.paw[0]" :cy="a.paw[1]" r="7.4" :fill="S" />
        <path :d="a.d" fill="none" :stroke="W" stroke-width="6" />
        <circle :cx="a.paw[0]" :cy="a.paw[1]" r="4.2" :fill="W" />
      </g>
    </template>

    <!-- 身子、肚皮、后脚 -->
    <ellipse cx="60" cy="84" rx="24" ry="21" :fill="W" :stroke="S" stroke-width="3.2" />
    <ellipse cx="60" cy="88" rx="12" ry="11" fill="#fbefe0" />
    <ellipse cx="49" cy="103" rx="8" ry="5" :fill="W" :stroke="S" stroke-width="3" />
    <ellipse cx="71" cy="103" rx="8" ry="5" :fill="W" :stroke="S" stroke-width="3" />

    <!-- 身前的前爪：根部藏在头下面 -->
    <template v-for="(a, i) in front" :key="`f${i}`">
      <path v-if="a.kind === 'line'" :d="a.d" fill="none" :stroke="S" stroke-width="2.8" />
      <g v-else-if="a.kind === 'palm' && a.paw" :transform="`translate(${a.paw[0]} ${a.paw[1]})`">
        <circle r="7.6" :fill="W" :stroke="S" stroke-width="3" />
        <ellipse cy="1.6" rx="2.6" ry="2.1" fill="#f6b3ae" />
        <circle cx="-2.9" cy="-2.4" r="1.15" fill="#f6b3ae" />
        <circle cy="-3.6" r="1.15" fill="#f6b3ae" />
        <circle cx="2.9" cy="-2.4" r="1.15" fill="#f6b3ae" />
      </g>
      <g v-else-if="a.paw">
        <path :d="a.d" fill="none" :stroke="S" stroke-width="12.4" />
        <circle :cx="a.paw[0]" :cy="a.paw[1]" r="7.4" :fill="S" />
        <path :d="a.d" fill="none" :stroke="W" stroke-width="6" />
        <circle :cx="a.paw[0]" :cy="a.paw[1]" r="4.2" :fill="W" />
      </g>
    </template>

    <!-- 耳朵（底边藏在头后面） -->
    <path d="M38 44 L35 19 L56 33 Z" :fill="W" :stroke="S" stroke-width="3.2" />
    <path d="M82 44 L85 19 L64 33 Z" :fill="W" :stroke="S" stroke-width="3.2" />
    <path d="M40.5 36 L39.5 26 L49 32.5 Z" fill="#f6b3ae" />
    <path d="M79.5 36 L80.5 26 L71 32.5 Z" fill="#f6b3ae" />
    <!-- 头 -->
    <ellipse cx="60" cy="51" rx="27" ry="22" :fill="W" :stroke="S" stroke-width="3.2" />
    <!-- 额头的虎斑：整条在头里面 -->
    <path d="M54.5 35.5 l1.2 5 M60 34.5 v5.6 M65.5 35.5 l-1.2 5" stroke="#e8954f" stroke-width="2.8" />
    <!-- 眼睛 -->
    <path v-if="calm" d="M45 52 q4.5 3.5 9 0 M66 52 q4.5 3.5 9 0" fill="none" :stroke="S" stroke-width="2.8" />
    <template v-else>
      <ellipse cx="49" cy="51" rx="3" ry="3.6" :fill="S" />
      <ellipse cx="71" cy="51" rx="3" ry="3.6" :fill="S" />
      <circle cx="50" cy="49.6" r="1" fill="#fff" />
      <circle cx="72" cy="49.6" r="1" fill="#fff" />
    </template>
    <!-- 脸蛋、鼻子、嘴 -->
    <ellipse cx="42.5" cy="59" rx="4.3" ry="2.7" fill="#f7b9a8" opacity="0.85" />
    <ellipse cx="77.5" cy="59" rx="4.3" ry="2.7" fill="#f7b9a8" opacity="0.85" />
    <path d="M57.6 57 h4.8 l-2.4 2.5 Z" fill="#ef8a7a" stroke="#ef8a7a" stroke-width="1.2" />
    <path d="M55.5 61.5 q2.25 2.4 4.5 0 q2.25 2.4 4.5 0" fill="none" :stroke="S" stroke-width="2.2" />
  </g>
</template>
