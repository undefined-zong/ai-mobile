<script setup lang="ts">
import MindKitty from './MindKitty.vue';

/**
 * 心理健康里每样东西的手绘小图（同一种画法：深棕粗描边、平涂、圆角），全是 SVG，不用素材文件。
 * name 是工具 id（moodLog、joy……），另有分区（catMood、catAnxiety、catStress）和焦虑之旅的终点 beach。
 */
defineProps<{ name: string; size?: number }>();
const S = '#3a2f28';
</script>

<template>
  <svg :width="size ?? 96" :height="size ?? 96" viewBox="0 0 120 120" class="mind-art" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
    <!-- 心情日志：云后面探出来的太阳，一滴雨 -->
    <g v-if="name === 'moodLog'">
      <circle cx="74" cy="44" r="20" fill="#f7c35c" :stroke="S" stroke-width="3.2" />
      <path d="M74 14 v-6 M98 24 l5 -5 M104 46 h7 M50 24 l-5 -5" :stroke="S" stroke-width="3" />
      <path d="M26 82 a14 14 0 0 1 6 -27 a18 18 0 0 1 34 -4 a14 14 0 0 1 22 12 a12 12 0 0 1 -2 19 Z" fill="#f4f1ff" :stroke="S" stroke-width="3.2" />
      <path d="M44 94 q-4 8 0 11 q4 -3 0 -11 Z" fill="#9fc3ea" :stroke="S" stroke-width="2.6" />
      <path d="M66 94 q-4 8 0 11 q4 -3 0 -11 Z" fill="#9fc3ea" :stroke="S" stroke-width="2.6" />
    </g>
    <!-- 愉快活动：风筝 -->
    <g v-else-if="name === 'joy'">
      <path d="M62 12 L92 42 L62 76 L36 42 Z" fill="#f59b8b" :stroke="S" stroke-width="3.2" />
      <path d="M62 12 L62 76 M36 42 L92 42" :stroke="S" stroke-width="2.6" />
      <path d="M62 12 L92 42 L62 42 Z" fill="#f7c35c" />
      <path d="M36 42 L62 76 L62 42 Z" fill="#8fc6a8" />
      <path d="M62 12 L92 42 L62 76 L36 42 Z" fill="none" :stroke="S" stroke-width="3.2" />
      <path d="M62 76 C58 90 70 94 62 106 C56 114 44 108 38 114" fill="none" :stroke="S" stroke-width="2.6" />
      <path d="M58 90 l-7 -3 l3 7 Z M60 104 l-6 2 l5 4 Z" fill="#b9a3e6" :stroke="S" stroke-width="2.2" />
    </g>
    <!-- 宝盒：木头箱子，里面露出几张照片 -->
    <g v-else-if="name === 'treasure'">
      <path d="M22 54 L98 54 L96 98 Q96 102 92 102 L28 102 Q24 102 24 98 Z" fill="#b97a46" :stroke="S" stroke-width="3.2" />
      <path d="M26 70 H96 M26 86 H96" :stroke="S" stroke-width="2.6" />
      <rect x="40" y="38" width="22" height="22" rx="2" fill="#fff" :stroke="S" stroke-width="2.6" transform="rotate(-10 51 49)" />
      <rect x="58" y="36" width="22" height="22" rx="2" fill="#fde9b8" :stroke="S" stroke-width="2.6" transform="rotate(8 69 47)" />
      <path d="M20 54 Q22 30 60 28 Q98 30 100 54 Z" fill="#c98b55" :stroke="S" stroke-width="3.2" transform="rotate(-14 22 54) translate(-4 -6)" />
      <rect x="54" y="62" width="12" height="12" rx="2" fill="#f7c35c" :stroke="S" stroke-width="2.6" />
      <circle cx="34" cy="94" r="2" :fill="S" /><circle cx="86" cy="94" r="2" :fill="S" />
    </g>
    <!-- 关爱习惯：喷壶 -->
    <g v-else-if="name === 'care'">
      <path d="M34 50 H82 L78 98 Q77 104 70 104 H46 Q39 104 38 98 Z" fill="#f7c84f" :stroke="S" stroke-width="3.2" />
      <ellipse cx="58" cy="50" rx="24" ry="6" fill="#f9d978" :stroke="S" stroke-width="3" />
      <ellipse cx="58" cy="49" rx="11" ry="2.6" fill="none" :stroke="S" stroke-width="2.4" />
      <path d="M82 60 C100 56 102 84 80 86" fill="none" :stroke="S" stroke-width="5.5" />
      <path d="M82 60 C100 56 102 84 80 86" fill="none" stroke="#f7c84f" stroke-width="2" />
      <path d="M38 76 L16 52" :stroke="S" stroke-width="8" />
      <path d="M38 76 L16 52" stroke="#f7c84f" stroke-width="3.6" />
      <ellipse cx="14" cy="49" rx="7" ry="5" fill="#f7c84f" :stroke="S" stroke-width="3" transform="rotate(-40 14 49)" />
      <path d="M42 88 H74" :stroke="S" stroke-width="2.4" />
      <path d="M8 62 l-3 5 M14 64 l-2 6 M4 56 l-4 3" stroke="#8ec5e8" stroke-width="2.6" />
    </g>
    <!-- 户外散步：一串小猫脚印和小花 -->
    <g v-else-if="name === 'walk'">
      <g v-for="(p, i) in [[30, 88, -20], [52, 64, 10], [74, 82, -15], [92, 52, 15]]" :key="i" :transform="`translate(${p[0]} ${p[1]}) rotate(${p[2]})`">
        <ellipse cx="0" cy="4" rx="9" ry="7.5" fill="#d9b48a" :stroke="S" stroke-width="2.8" />
        <circle cx="-8" cy="-7" r="3.4" fill="#d9b48a" :stroke="S" stroke-width="2.4" />
        <circle cx="-2" cy="-11" r="3.4" fill="#d9b48a" :stroke="S" stroke-width="2.4" />
        <circle cx="5" cy="-10" r="3.4" fill="#d9b48a" :stroke="S" stroke-width="2.4" />
        <circle cx="10" cy="-5" r="3.4" fill="#d9b48a" :stroke="S" stroke-width="2.4" />
      </g>
      <g transform="translate(24 32)"><circle r="3" fill="#f7c35c" /><circle cx="-5" r="3" fill="#fff" :stroke="S" stroke-width="1.6" /><circle cx="5" r="3" fill="#fff" :stroke="S" stroke-width="1.6" /><circle cy="-5" r="3" fill="#fff" :stroke="S" stroke-width="1.6" /><circle cy="5" r="3" fill="#fff" :stroke="S" stroke-width="1.6" /><circle r="2.6" fill="#f7c35c" /></g>
      <circle cx="98" cy="96" r="3" fill="#b5b0a5" /><circle cx="14" cy="60" r="2.2" fill="#e8954f" /><circle cx="70" cy="30" r="2.2" fill="#b5b0a5" />
    </g>
    <!-- 感恩罐：玻璃罐里的叶子和小心心 -->
    <g v-else-if="name === 'gratitude'">
      <rect x="40" y="16" width="40" height="12" rx="4" fill="#eae3d3" :stroke="S" stroke-width="3" />
      <path d="M38 28 H82 Q86 34 92 42 Q96 48 96 58 V96 Q96 106 86 106 H34 Q24 106 24 96 V58 Q24 48 28 42 Q34 34 38 28 Z" fill="#e8f4fa" :stroke="S" stroke-width="3.2" />
      <path d="M40 76 q8 -10 16 0 q-8 10 -16 0 Z" fill="#9cc98c" :stroke="S" stroke-width="2.4" />
      <path d="M62 86 q8 -10 16 0 q-8 10 -16 0 Z" fill="#9cc98c" :stroke="S" stroke-width="2.4" transform="rotate(30 70 86)" />
      <path d="M52 94 c-6 -6 -2 -12 3 -8 c5 -4 9 2 3 8 l-3 3 Z" fill="#f08a5d" :stroke="S" stroke-width="2.2" />
      <path d="M70 66 c-6 -6 -2 -12 3 -8 c5 -4 9 2 3 8 l-3 3 Z" fill="#f08a5d" :stroke="S" stroke-width="2.2" />
      <path d="M36 92 q5 -8 12 -2 q-5 8 -12 2 Z" fill="#f2e2b8" :stroke="S" stroke-width="2.2" />
      <path d="M34 50 q2 14 0 30" stroke="#fff" stroke-width="4" />
    </g>
    <!-- 思维侦探：放大镜 -->
    <g v-else-if="name === 'detective'">
      <path d="M70 72 L100 102" :stroke="S" stroke-width="15" />
      <path d="M72 74 L98 100" stroke="#6b4a2f" stroke-width="9" />
      <path d="M86 88 L92 94" stroke="#f7c84f" stroke-width="9" stroke-linecap="butt" />
      <circle cx="50" cy="50" r="30" fill="#f7c84f" :stroke="S" stroke-width="3.2" />
      <circle cx="50" cy="50" r="22" fill="#d9f0f7" :stroke="S" stroke-width="3" />
      <path d="M38 42 q4 -8 12 -9" fill="none" stroke="#fff" stroke-width="4" />
    </g>
    <!-- 每日日记：摊开的本子和一支笔 -->
    <g v-else-if="name === 'journal'">
      <path d="M14 34 Q36 26 60 36 Q84 26 106 34 V96 Q84 88 60 98 Q36 88 14 96 Z" fill="#fffaf0" :stroke="S" stroke-width="3.2" />
      <path d="M60 36 V98" :stroke="S" stroke-width="2.6" />
      <path d="M24 48 Q36 44 50 49 M24 60 Q36 56 50 61 M24 72 Q34 69 44 73" fill="none" stroke="#b5b0a5" stroke-width="2.4" />
      <path d="M72 50 l3 -6 l3 6 l6 1 l-5 4 l1 6 l-5 -3 l-5 3 l1 -6 l-5 -4 Z" fill="#f7c35c" :stroke="S" stroke-width="2" />
      <path d="M70 80 c-5 -5 -1 -10 3 -6 c4 -4 8 1 3 6 l-3 3 Z" fill="#f59b8b" :stroke="S" stroke-width="2" />
      <path d="M100 14 L84 54 L80 58 L80 52 L96 12 Z" fill="#8fb3f0" :stroke="S" stroke-width="2.8" />
      <path d="M96 12 l4 2" :stroke="S" stroke-width="2.8" />
    </g>
    <!-- 焦虑之旅：一条虚线小路通到海边的小旗 -->
    <g v-else-if="name === 'journey'">
      <path d="M12 98 Q40 108 70 98 Q96 90 110 96 V112 H12 Z" fill="#8ec5e8" :stroke="S" stroke-width="3" />
      <path d="M14 92 Q50 98 80 88 Q100 82 108 86" fill="none" stroke="#f2e2b8" stroke-width="8" />
      <path d="M22 26 Q12 50 34 60 Q56 70 50 86 Q46 96 78 88" fill="none" :stroke="S" stroke-width="3" stroke-dasharray="1 8" />
      <circle cx="22" cy="26" r="6" fill="#9cc98c" :stroke="S" stroke-width="2.6" />
      <path d="M86 86 V48" :stroke="S" stroke-width="3" />
      <path d="M86 48 L106 56 L86 64 Z" fill="#f08a5d" :stroke="S" stroke-width="2.8" />
      <circle cx="98" cy="22" r="9" fill="#f7c35c" :stroke="S" stroke-width="2.6" />
    </g>
    <!-- 五感点名：五个彩色小圆，眼、手、耳、鼻、嘴 -->
    <g v-else-if="name === 'senses'">
      <g transform="translate(60 26)"><circle r="17" fill="#8ec5e8" :stroke="S" stroke-width="3" /><path d="M-9 0 q9 -9 18 0 q-9 9 -18 0 Z" fill="#fff" :stroke="S" stroke-width="2.2" /><circle r="3" :fill="S" /></g>
      <g transform="translate(26 54)"><circle r="17" fill="#f7c35c" :stroke="S" stroke-width="3" /><path d="M-6 8 v-12 m4 12 v-15 m4 15 v-14 m4 14 v-10 M-6 8 q5 6 12 0" fill="none" :stroke="S" stroke-width="2.4" /></g>
      <g transform="translate(94 54)"><circle r="17" fill="#9cc98c" :stroke="S" stroke-width="3" /><path d="M-5 6 q-3 -10 2 -14 q8 -4 9 4 q0 5 -5 7 q-2 4 -6 3" fill="none" :stroke="S" stroke-width="2.4" /></g>
      <g transform="translate(38 92)"><circle r="17" fill="#b9a3e6" :stroke="S" stroke-width="3" /><path d="M-2 -8 v10 q-6 2 -4 6 q4 2 6 -2 q2 4 6 2 q2 -4 -4 -6" fill="none" :stroke="S" stroke-width="2.4" /></g>
      <g transform="translate(82 92)"><circle r="17" fill="#f59b8b" :stroke="S" stroke-width="3" /><path d="M-9 0 q9 -7 18 0 q-9 9 -18 0 Z M-9 0 h18" fill="#fff" :stroke="S" stroke-width="2.2" /></g>
    </g>
    <!-- 1 分钟呼吸：小猫闭着眼坐在云上 -->
    <g v-else-if="name === 'breath'">
      <path d="M14 100 a12 12 0 0 1 4 -22 a16 16 0 0 1 28 -8 a20 20 0 0 1 36 2 a14 14 0 0 1 22 14 a10 10 0 0 1 -4 16 Z" fill="#dceef7" stroke="#b7d7e8" stroke-width="3" />
      <MindKitty pose="open" calm :x="16" :y="4" :scale="0.74" />
    </g>
    <!-- 焦虑记录：一朵卷起来的浪 -->
    <g v-else-if="name === 'anxLog'">
      <path d="M10 100 Q14 50 54 40 Q90 32 102 60 Q106 76 92 80 Q80 82 80 70 Q80 60 90 62 Q84 50 66 56 Q44 64 46 100 Z" fill="#8ec5e8" :stroke="S" stroke-width="3.2" />
      <path d="M58 70 Q62 62 72 62" fill="none" stroke="#fff" stroke-width="3" />
      <path d="M6 100 H114 V110 H6 Z" fill="#6fa8d6" :stroke="S" stroke-width="3" />
      <circle cx="96" cy="30" r="4" fill="#fff" :stroke="S" stroke-width="2" /><circle cx="106" cy="44" r="2.6" fill="#fff" :stroke="S" stroke-width="1.8" />
    </g>
    <!-- 安心角落：亮着灯的小屋 -->
    <g v-else-if="name === 'corner'">
      <path d="M24 60 L60 28 L96 60" fill="#f08a5d" :stroke="S" stroke-width="3.2" />
      <path d="M32 56 V102 H88 V56" fill="#fff7e6" :stroke="S" stroke-width="3.2" />
      <path d="M24 60 L60 28 L96 60 Z" fill="#f08a5d" :stroke="S" stroke-width="3.2" />
      <rect x="40" y="66" width="18" height="16" rx="2" fill="#f7d36a" :stroke="S" stroke-width="2.8" />
      <path d="M49 66 V82 M40 74 H58" :stroke="S" stroke-width="2.2" />
      <path d="M66 102 V78 Q66 70 74 70 Q82 70 82 78 V102" fill="#b97a46" :stroke="S" stroke-width="2.8" />
      <circle cx="78" cy="88" r="1.8" :fill="S" />
      <path d="M78 36 V22 H86 V44" fill="#c98b55" :stroke="S" stroke-width="2.8" />
      <path d="M82 16 q4 -4 0 -8 M88 14 q4 -4 0 -8" fill="none" stroke="#b5b0a5" stroke-width="2.4" />
      <path d="M14 104 H106" :stroke="S" stroke-width="3" />
    </g>
    <!-- 小猫太极：小猫举起一只爪 -->
    <g v-else-if="name === 'taichi'">
      <circle cx="60" cy="60" r="44" fill="#fbefe0" />
      <path d="M60 16 a22 22 0 0 1 0 44 a22 22 0 0 0 0 44" fill="none" stroke="#e8d7bd" stroke-width="3" />
      <MindKitty pose="wave" :x="10" :y="6" :scale="0.84" />
    </g>
    <!-- 思绪清空：大小两个泡泡 -->
    <g v-else-if="name === 'clear'">
      <circle cx="50" cy="52" r="34" fill="#e3f3fa" :stroke="S" stroke-width="3.2" />
      <path d="M28 44 q4 -14 18 -18" fill="none" stroke="#fff" stroke-width="5" />
      <path d="M60 82 q14 -2 20 -14" fill="none" stroke="#f3d2e6" stroke-width="3" />
      <circle cx="90" cy="90" r="16" fill="#e3f3fa" :stroke="S" stroke-width="3" />
      <path d="M82 84 q2 -6 8 -8" fill="none" stroke="#fff" stroke-width="3.4" />
      <circle cx="96" cy="30" r="6" fill="#e3f3fa" :stroke="S" stroke-width="2.4" />
    </g>
    <!-- 冥想：一朵青绿的火苗 -->
    <g v-else-if="name === 'meditate'">
      <ellipse cx="60" cy="106" rx="22" ry="5" fill="#cfeee2" />
      <path d="M60 104 C34 104 30 80 42 62 C48 72 52 72 52 64 C52 48 60 34 58 14 C76 28 86 46 84 66 C90 62 92 56 92 52 C100 70 94 104 60 104 Z" fill="#5fd0b4" :stroke="S" stroke-width="3.2" />
      <path d="M60 98 C48 98 46 86 52 78 C56 84 60 82 60 76 C66 82 72 88 68 96 Z" fill="#c9f3e6" />
    </g>
    <!-- 烦恼匣子：纸箱、胶带和猫爪印 -->
    <g v-else-if="name === 'worry'">
      <path d="M18 44 L60 30 L102 44 L60 58 Z" fill="#e8dcc6" :stroke="S" stroke-width="3" />
      <path d="M18 44 V90 L60 106 V58 Z" fill="#f1e8d6" :stroke="S" stroke-width="3.2" />
      <path d="M102 44 V90 L60 106 V58 Z" fill="#e2d4bb" :stroke="S" stroke-width="3.2" />
      <path d="M38 37 L80 51 V66" fill="none" stroke="#d6a868" stroke-width="7" stroke-linecap="butt" />
      <g fill="#f08a5d"><ellipse cx="78" cy="78" rx="5" ry="4" /><circle cx="73" cy="71" r="2" /><circle cx="78" cy="69" r="2" /><circle cx="83" cy="71" r="2" /></g>
      <g fill="#f08a5d"><ellipse cx="92" cy="64" rx="3.6" ry="3" /><circle cx="88" cy="59" r="1.5" /><circle cx="92" cy="58" r="1.5" /><circle cx="96" cy="59" r="1.5" /></g>
    </g>
    <!-- AI 心理咨询：小猫和一个说话的泡泡 -->
    <g v-else-if="name === 'talk'">
      <path d="M66 8 H108 Q114 8 114 14 V36 Q114 42 108 42 H84 L76 50 L77 42 H66 Q60 42 60 36 V14 Q60 8 66 8 Z" fill="#fff" :stroke="S" stroke-width="3" />
      <path d="M87 31 c-7 -6 -3 -13 0 -9 c3 -4 7 3 0 9 Z" fill="#f08a5d" :stroke="S" stroke-width="2" />
      <MindKitty pose="hold" :x="-4" :y="18" :scale="0.84" />
    </g>
    <!-- 焦虑之旅的终点：海滩 -->
    <g v-else-if="name === 'beach'">
      <rect x="0" y="0" width="120" height="70" fill="#dff0f7" />
      <circle cx="92" cy="26" r="13" fill="#f7c35c" :stroke="S" stroke-width="2.6" />
      <path d="M0 62 Q30 56 60 62 Q90 68 120 62 V84 H0 Z" fill="#8ec5e8" :stroke="S" stroke-width="2.6" />
      <path d="M0 82 Q40 74 120 84 V120 H0 Z" fill="#f2e2b8" :stroke="S" stroke-width="2.6" />
      <MindKitty pose="up" :x="20" :y="44" :scale="0.62" />
    </g>
    <!-- 分区：应对抑郁（太阳）、缓解焦虑（浪）、缓解压力（气球） -->
    <g v-else-if="name === 'catMood'">
      <circle cx="60" cy="60" r="26" fill="#f7c35c" :stroke="S" stroke-width="3.2" />
      <path d="M60 22 v-10 M60 98 v10 M22 60 h-10 M98 60 h10 M33 33 l-7 -7 M87 87 l7 7 M33 87 l-7 7 M87 33 l7 -7" :stroke="S" stroke-width="3.2" />
      <path d="M50 58 q3 -3 6 0 M64 58 q3 -3 6 0 M52 68 q8 6 16 0" fill="none" :stroke="S" stroke-width="2.8" />
    </g>
    <g v-else-if="name === 'catAnxiety'">
      <path d="M8 84 Q20 40 58 36 Q96 34 104 64 Q106 80 90 80 Q78 80 80 66 Q72 56 60 62 Q44 70 46 92 Z" fill="#8ec5e8" :stroke="S" stroke-width="3.2" />
      <path d="M6 92 H114 V104 H6 Z" fill="#6fa8d6" :stroke="S" stroke-width="3" />
    </g>
    <g v-else-if="name === 'catStress'">
      <path d="M60 14 C82 14 90 34 86 50 C82 66 68 76 60 80 C52 76 38 66 34 50 C30 34 38 14 60 14 Z" fill="#f59b8b" :stroke="S" stroke-width="3.2" />
      <path d="M46 30 q4 -8 12 -9" fill="none" stroke="#fff" stroke-width="4" />
      <path d="M56 80 L60 88 L64 80 Z" fill="#f59b8b" :stroke="S" stroke-width="2.6" />
      <path d="M60 88 C54 96 66 100 60 108" fill="none" :stroke="S" stroke-width="2.6" />
    </g>
    <g v-else>
      <MindKitty />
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
