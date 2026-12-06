<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import MindArt from '../MindArt.vue';
import { prepareChime, type Chime } from '@/services/chime';
import { useMindStore } from '@/stores/mind';

/**
 * 1 分钟呼吸：吸 4 秒、停 2 秒、呼 6 秒，一轮 12 秒，五轮正好一分钟。换气时轻轻震一下，到点响铃。
 * 整张图大小不变，是小猫自己在呼吸：吸气背拱起来、头跟着抬，呼气慢慢落回去，鼻子前飘出两缕气（mind.css 的 bc- 规则）。
 * 没开始的时候小猫睡着，自己慢慢喘气（一口 4 秒、幅度小一半）。每一帧把 --b / --pf / --px 直接写在小猫外面那层上，不走 Vue 重绘。
 * embedded：焦虑之旅"池塘"那一站嵌在里面用，做完 emit done，不另外记一次练习。
 */
const props = withDefaults(defineProps<{ embedded?: boolean }>(), { embedded: false });
const emit = defineEmits<{ done: [] }>();
const mind = useMindStore();

const PHASES = [
  { name: '吸气', sec: 4 },
  { name: '停一下', sec: 2 },
  { name: '呼气', sec: 6 },
] as const;
const CYCLE = 12;
const TOTAL = 60;

const running = ref(false);
const done = ref(false);
const elapsed = ref(0);
let raf = 0;
let startedAt = 0;
let chime: Chime | null = null;
let lastPhase = -1;

const phase = computed(() => {
  const t = elapsed.value % CYCLE;
  if (t < 4) return { i: 0, t, left: 4 - t };
  if (t < 6) return { i: 1, t: t - 4, left: 6 - t };
  return { i: 2, t: t - 6, left: CYCLE - t };
});
const ease = (x: number) => 0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, x))) / 2;
const left = computed(() => Math.ceil(TOTAL - elapsed.value));
const progress = computed(() => Math.min(1, elapsed.value / TOTAL));

// —— 小猫的一口气 ——
const cat = ref<HTMLElement | null>(null);
/** 这一刻吸了多满（0~1）、在不在呼气（呼气走到哪了 0~1，别的时候 -1） */
function breathAt(now: number): { b: number; ex: number } {
  if (running.value) {
    const p = phase.value;
    if (p.i === 0) return { b: ease(p.t / 4), ex: -1 };
    if (p.i === 1) return { b: 1, ex: -1 };
    return { b: 1 - ease(p.t / 6), ex: p.t / 6 };
  }
  // 睡着时自己喘气：吸 1.6 秒、呼 2.4 秒，幅度一半
  const t = (now / 1000) % 4;
  if (t < 1.6) return { b: 0.5 * ease(t / 1.6), ex: -1 };
  return { b: 0.5 * (1 - ease((t - 1.6) / 2.4)), ex: (t - 1.6) / 2.4 };
}
function paint(now: number) {
  const el = cat.value;
  if (!el) return;
  const { b, ex } = breathAt(now);
  const strength = running.value ? 1 : 0.55;
  el.style.setProperty('--b', b.toFixed(4));
  el.style.setProperty('--pf', ex < 0 ? '0' : (Math.sin(Math.PI * Math.min(1, ex * 1.15)) * strength).toFixed(3));
  el.style.setProperty('--px', ex < 0 ? '0' : ex.toFixed(3));
}

function frame(now: number) {
  if (running.value) {
    elapsed.value = (now - startedAt) / 1000;
    if (phase.value.i !== lastPhase) {
      lastPhase = phase.value.i;
      navigator.vibrate?.(18);
    }
    if (elapsed.value >= TOTAL) finish();
  }
  paint(now);
  raf = requestAnimationFrame(frame);
}
onMounted(() => (raf = requestAnimationFrame(frame)));
function start() {
  chime?.dispose();
  chime = prepareChime();
  done.value = false;
  running.value = true;
  lastPhase = -1;
  startedAt = performance.now();
}
function finish() {
  running.value = false;
  done.value = true;
  elapsed.value = TOTAL;
  chime?.ring(2);
  if (props.embedded) emit('done');
  else mind.addSession('breath', TOTAL);
}
function stop() {
  running.value = false;
  elapsed.value = 0;
}
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  setTimeout(() => chime?.dispose(), 4000);
});
const R = 112;
const C = 2 * Math.PI * R;
</script>

<template>
  <div :class="embedded ? 'breath-embed' : 'mind-scroll'">
    <div class="stage">
      <svg class="halo" viewBox="0 0 240 240">
        <circle cx="120" cy="120" :r="R" fill="none" stroke="var(--m-line)" stroke-width="6" />
        <circle cx="120" cy="120" :r="R" fill="none" stroke="var(--m-blue)" stroke-width="6" stroke-linecap="round" :stroke-dasharray="C" :stroke-dashoffset="C * (1 - progress)" transform="rotate(-90 120 120)" />
      </svg>
      <div ref="cat" class="breathing">
        <MindArt name="cloud-cat" :size="196" />
      </div>
    </div>
    <div class="text-center mt-2">
      <template v-if="running">
        <div class="text-[26px] font-800">{{ PHASES[phase.i]!.name }}</div>
        <div class="mind-muted mt-1">{{ Math.ceil(phase.left) }} · 还有 {{ left }} 秒</div>
      </template>
      <template v-else-if="done">
        <div class="text-[24px] font-800">一分钟，做完了</div>
        <div class="mind-muted mt-1">五轮，整整六十秒。</div>
      </template>
      <template v-else>
        <div class="text-[22px] font-800">跟着小猫呼吸一分钟</div>
        <div class="mind-muted mt-1">吸 4 秒 · 停 2 秒 · 呼 6 秒</div>
      </template>
    </div>
    <div class="flex justify-center gap-2 mt-6">
      <button v-if="running" class="mind-btn soft" @click="stop">停下</button>
      <button v-else class="mind-btn" @click="start">{{ done ? '再来一分钟' : '开始' }}</button>
    </div>
  </div>
</template>

<style scoped>
.stage {
  position: relative;
  width: 260px;
  height: 260px;
  margin: 18px auto 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.halo {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.breath-embed {
  padding: 4px 0 8px;
}
</style>
