<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { prepareChime, type Chime } from '@/services/chime';
import { useWellnessStore } from '@/stores/wellness';
import MindArt from './MindArt.vue';
import MindKitty from './MindKitty.vue';
import { clockText, type MindDone } from './util';

/**
 * 计时的两件：1 分钟呼吸（小猫坐在云上，圈跟着吸 4 · 停 2 · 呼 4 一张一缩，六轮）
 * 和三分钟冥想（看着火苗，每 30 秒换一句提示，吸 4 呼 6）。做满算做完，到点轻轻响铃、震一下。
 */
const props = defineProps<{ mode: 'breath' | 'meditate' }>();
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const total = computed(() => (props.mode === 'breath' ? 60 : 180));
const PHASES = computed(() =>
  props.mode === 'breath'
    ? [
        { name: '吸气', sec: 4, scale: 1 },
        { name: '停一下', sec: 2, scale: 1 },
        { name: '呼气', sec: 4, scale: 0.62 },
      ]
    : [
        { name: '吸气', sec: 4, scale: 1 },
        { name: '呼气', sec: 6, scale: 0.7 },
      ],
);
const CUES = [
  '看着火苗，肩膀往下沉。',
  '吸气的时候数到四，呼气数到六。',
  '听一听屋里的声音，一样样认出来。',
  '手放在膝盖上，感觉手心的温度。',
  '火苗晃一下，你的呼吸跟着慢一点。',
  '最后几口气，吸满，慢慢吐干净。',
];

const startedAt = ref(0);
const now = ref(Date.now());
let timer = 0;
let chime: Chime | null = null;
const running = computed(() => startedAt.value > 0);
const elapsed = computed(() => (running.value ? Math.min(total.value, (now.value - startedAt.value) / 1000) : 0));
const cycle = computed(() => PHASES.value.reduce((s, p) => s + p.sec, 0));
const phase = computed(() => {
  let t = elapsed.value % cycle.value;
  for (const p of PHASES.value) {
    if (t < p.sec) return p;
    t -= p.sec;
  }
  return PHASES.value[0]!;
});
const cue = computed(() => CUES[Math.min(CUES.length - 1, Math.floor(elapsed.value / 30))]!);

function start() {
  chime?.dispose();
  chime = prepareChime();
  startedAt.value = Date.now();
  now.value = Date.now();
  clearInterval(timer);
  timer = window.setInterval(() => {
    now.value = Date.now();
    if (elapsed.value >= total.value) finish();
  }, 200);
}
function stop() {
  clearInterval(timer);
  startedAt.value = 0;
}
function finish() {
  clearInterval(timer);
  chime?.ring(2);
  startedAt.value = 0;
  emit('done', { text: props.mode === 'breath' ? '做完 1 分钟呼吸' : '做完三分钟冥想', seconds: total.value });
}
onBeforeUnmount(() => {
  clearInterval(timer);
  chime?.dispose();
});

const count = computed(() => store.data.activity.filter((a) => a.tool === props.mode).length);
</script>

<template>
  <div class="m-box flex flex-col items-center text-center py-6">
    <div class="stage">
      <template v-if="mode === 'breath'">
        <span class="ring" :style="{ transform: `scale(${running ? phase.scale : 0.8})`, transitionDuration: `${running ? phase.sec : 0.6}s` }" />
        <svg class="kit" width="170" height="170" viewBox="0 0 120 120" aria-hidden="true">
          <path d="M14 104 a12 12 0 0 1 4 -22 a16 16 0 0 1 28 -8 a20 20 0 0 1 36 2 a14 14 0 0 1 22 14 a10 10 0 0 1 -4 16 Z" fill="#dceef7" stroke="#b7d7e8" stroke-width="3" />
          <MindKitty pose="open" :calm="running" :x="16" :y="8" :scale="0.74" />
        </svg>
      </template>
      <template v-else>
        <span class="glow" :style="{ transform: `scale(${running ? phase.scale + 0.2 : 0.9})`, transitionDuration: `${running ? phase.sec : 0.6}s` }" />
        <div class="flame" :class="{ live: running }"><MindArt name="meditate" :size="150" /></div>
      </template>
    </div>
    <div class="text-[20px] font-800 mt-2 min-h-[30px]">{{ running ? phase.name : mode === 'breath' ? '一分钟，跟着圈呼吸' : '三分钟，看着火苗' }}</div>
    <div v-if="mode === 'meditate'" class="m-meta mt-1 min-h-[20px]">{{ running ? cue : '找个坐得稳的地方。' }}</div>
    <div class="m-big-num mt-2">{{ clockText(total - elapsed) }}</div>
    <button v-if="!running" type="button" class="m-btn mt-4" @click="start"><span class="i-lucide-play" />开始</button>
    <button v-else type="button" class="m-btn soft mt-4" @click="stop">停下</button>
    <div class="m-meta mt-3">做过 {{ count }} 次 · 连着 {{ store.streak(mode) }} 天</div>
  </div>
</template>

<style scoped>
.stage {
  position: relative;
  width: 220px;
  height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: radial-gradient(circle, #e6f3fa 0 55%, #cfe7f4 56% 100%);
  border: 3px solid #b7d7e8;
  transition-property: transform;
  transition-timing-function: ease-in-out;
}
.kit {
  position: relative;
}
.glow {
  position: absolute;
  inset: 10px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(95, 208, 180, 0.35), rgba(95, 208, 180, 0) 70%);
  transition-property: transform;
  transition-timing-function: ease-in-out;
}
.flame {
  position: relative;
  transform-origin: 50% 90%;
}
.flame.live {
  animation: flicker 2.6s ease-in-out infinite;
}
@keyframes flicker {
  25% {
    transform: scale(1.03, 0.97) rotate(-1.5deg);
  }
  50% {
    transform: scale(0.98, 1.04) rotate(1deg);
  }
  75% {
    transform: scale(1.02, 0.99) rotate(-0.5deg);
  }
}
</style>
