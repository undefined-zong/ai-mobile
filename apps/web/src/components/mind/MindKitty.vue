<script setup lang="ts">
import { computed } from 'vue';

/**
 * 心理健康的小猫（手绘风：深棕描边、奶白身子、额头三道橘色虎斑）。放在 <svg viewBox="0 0 120 120"> 里用。
 * pose 决定两只前爪摆在哪：sit 垂着、wave 举一只、up 两只举高、open 张开、push 往前推、hold 抱在胸前、down 往下按。
 * calm：闭眼（呼吸、冥想时）。
 */
const props = withDefaults(defineProps<{ pose?: 'sit' | 'wave' | 'up' | 'open' | 'push' | 'hold' | 'down'; calm?: boolean; x?: number; y?: number; scale?: number }>(), {
  pose: 'sit',
  calm: false,
  x: 0,
  y: 0,
  scale: 1,
});

/** 两只前爪绕肩膀转的角度（左、右）：0 是垂着 */
const ARMS: Record<string, [number, number]> = {
  sit: [0, 0],
  wave: [0, -140],
  up: [150, -150],
  open: [70, -70],
  push: [-60, 60],
  hold: [-35, 35],
  down: [25, -25],
};
const arms = computed(() => ARMS[props.pose] ?? ARMS.sit!);
</script>

<template>
  <g :transform="`translate(${x} ${y}) scale(${scale})`" class="kitty">
    <!-- 尾巴 -->
    <path d="M80 96 C100 98 104 80 96 72" fill="none" stroke="#3a2f28" stroke-width="3.2" stroke-linecap="round" />
    <path d="M97 75 l-1 -4" stroke="#e8954f" stroke-width="3" stroke-linecap="round" />
    <!-- 身子 -->
    <ellipse cx="60" cy="84" rx="24" ry="21" fill="#fffdf8" stroke="#3a2f28" stroke-width="3.2" />
    <ellipse cx="60" cy="88" rx="12" ry="11" fill="#fbefe0" />
    <!-- 脚 -->
    <ellipse cx="49" cy="103" rx="8" ry="5" fill="#fffdf8" stroke="#3a2f28" stroke-width="3" />
    <ellipse cx="71" cy="103" rx="8" ry="5" fill="#fffdf8" stroke="#3a2f28" stroke-width="3" />
    <!-- 前爪：绕肩膀转 -->
    <g :transform="`rotate(${arms[0]} 42 74)`">
      <path d="M42 74 C38 82 37 88 39 93" fill="none" stroke="#3a2f28" stroke-width="3.2" stroke-linecap="round" />
      <ellipse cx="39.5" cy="94" rx="5" ry="4.2" fill="#fffdf8" stroke="#3a2f28" stroke-width="3" />
    </g>
    <g :transform="`rotate(${arms[1]} 78 74)`">
      <path d="M78 74 C82 82 83 88 81 93" fill="none" stroke="#3a2f28" stroke-width="3.2" stroke-linecap="round" />
      <ellipse cx="80.5" cy="94" rx="5" ry="4.2" fill="#fffdf8" stroke="#3a2f28" stroke-width="3" />
    </g>
    <!-- 耳朵 -->
    <path d="M38 42 L35 19 L54 32 Z" fill="#fffdf8" stroke="#3a2f28" stroke-width="3.2" stroke-linejoin="round" />
    <path d="M82 42 L85 19 L66 32 Z" fill="#fffdf8" stroke="#3a2f28" stroke-width="3.2" stroke-linejoin="round" />
    <path d="M40 36 L39 26 L48 32 Z" fill="#f6b3ae" />
    <path d="M80 36 L81 26 L72 32 Z" fill="#f6b3ae" />
    <!-- 头 -->
    <ellipse cx="60" cy="51" rx="27" ry="22" fill="#fffdf8" stroke="#3a2f28" stroke-width="3.2" />
    <!-- 额头的虎斑 -->
    <path d="M55 31 l1.5 6 M60 30 v7 M65 31 l-1.5 6" stroke="#e8954f" stroke-width="2.8" stroke-linecap="round" />
    <!-- 眼睛 -->
    <template v-if="calm">
      <path d="M45 52 q4.5 3.5 9 0 M66 52 q4.5 3.5 9 0" fill="none" stroke="#3a2f28" stroke-width="2.8" stroke-linecap="round" />
    </template>
    <template v-else>
      <ellipse cx="49" cy="51" rx="3" ry="3.6" fill="#3a2f28" />
      <ellipse cx="71" cy="51" rx="3" ry="3.6" fill="#3a2f28" />
      <circle cx="50" cy="49.6" r="1" fill="#fff" />
      <circle cx="72" cy="49.6" r="1" fill="#fff" />
    </template>
    <!-- 脸蛋、鼻子、嘴 -->
    <ellipse cx="42" cy="59" rx="4.5" ry="2.8" fill="#f7b9a8" opacity="0.85" />
    <ellipse cx="78" cy="59" rx="4.5" ry="2.8" fill="#f7b9a8" opacity="0.85" />
    <path d="M57.5 57 h5 l-2.5 2.6 Z" fill="#ef8a7a" stroke="#ef8a7a" stroke-width="1.2" stroke-linejoin="round" />
    <path d="M55.5 61.5 q2.25 2.4 4.5 0 q2.25 2.4 4.5 0" fill="none" stroke="#3a2f28" stroke-width="2.2" stroke-linecap="round" />
  </g>
</template>
