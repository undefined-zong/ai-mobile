<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { prepareChime, type Chime } from '@/services/chime';
import MindKitty from './MindKitty.vue';
import { clockText, type MindDone } from './util';

/** 小猫太极：六式，每式 12 秒，小猫跟着摆，下面写这一式怎么做；打完一套算做完 */
const emit = defineEmits<{ done: [MindDone] }>();

const MOVES = [
  { name: '起势', pose: 'down', how: '两脚分开与肩同宽，膝盖微弯；两手慢慢抬到胸前，再慢慢按下去。', sway: 'rise' },
  { name: '云手', pose: 'open', how: '两手在身前一上一下画圆，像在推开云；腰跟着手慢慢左右转。', sway: 'side' },
  { name: '白鹤亮翅', pose: 'crane', how: '右手往上托过头顶，左手往下按在胯边；重心落在右脚。', sway: 'rise' },
  { name: '揽雀尾', pose: 'push', how: '两手在胸前一前一后，慢慢往前推出去，再收回来。', sway: 'front' },
  { name: '单鞭', pose: 'open', how: '左手往左推开，右手留在右边；眼睛跟着左手走。', sway: 'side' },
  { name: '收势', pose: 'hold', how: '两手从两边慢慢合到身前，往下落；吸一口气，吐干净。', sway: 'rise' },
] as const;
const PER = 12;
const total = MOVES.length * PER;

const startedAt = ref(0);
const now = ref(Date.now());
let timer = 0;
let chime: Chime | null = null;
const running = computed(() => startedAt.value > 0);
const elapsed = computed(() => (running.value ? Math.min(total, Math.max(0, (now.value - startedAt.value) / 1000)) : 0));
const idx = computed(() => Math.min(MOVES.length - 1, Math.floor(elapsed.value / PER)));
const move = computed(() => MOVES[idx.value]!);

function start() {
  chime?.dispose();
  chime = prepareChime();
  startedAt.value = Date.now();
  now.value = startedAt.value;
  clearInterval(timer);
  timer = window.setInterval(() => {
    now.value = Date.now();
    if (elapsed.value >= total) {
      clearInterval(timer);
      startedAt.value = 0;
      chime?.ring(1);
      emit('done', { text: '跟着小猫打完一套六式太极', seconds: total });
    }
  }, 250);
}
function stop() {
  clearInterval(timer);
  startedAt.value = 0;
}
onBeforeUnmount(() => {
  clearInterval(timer);
  chime?.dispose();
});
</script>

<template>
  <div class="m-box flex flex-col items-center text-center py-6">
    <div class="floor">
      <svg width="200" height="200" viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" fill="#fbefe0" />
        <ellipse cx="60" cy="104" rx="32" ry="4.5" fill="#efdcc0" />
        <g :class="['moving', running ? move.sway : '']">
          <MindKitty :pose="running ? move.pose : 'sit'" :calm="running" :x="6" :y="4" :scale="0.9" />
        </g>
      </svg>
    </div>
    <div class="m-meta mt-1">{{ running ? `第 ${idx + 1} 式 / 共 ${MOVES.length} 式` : `六式 · ${clockText(total)}` }}</div>
    <div class="text-[20px] font-800 mt-1">{{ running ? move.name : '小猫太极' }}</div>
    <div class="text-[14px] leading-relaxed mt-2 min-h-[44px] px-2 text-[var(--m-ink-2)]">{{ running ? move.how : '站起来，跟着小猫一式一式地做，动作慢、呼吸长。' }}</div>
    <div class="progress mt-3"><span :style="{ width: `${(elapsed / total) * 100}%` }" /></div>
    <button v-if="!running" type="button" class="m-btn mt-4" @click="start"><span class="i-lucide-play" />开始</button>
    <button v-else type="button" class="m-btn soft mt-4" @click="stop">停下</button>
    <div class="moves mt-4">
      <span v-for="(m, i) in MOVES" :key="m.name" class="mv" :class="{ on: running && i === idx, done: running && i < idx }">{{ m.name }}</span>
    </div>
  </div>
</template>

<style scoped>
.moving {
  transform-box: fill-box;
  transform-origin: 50% 100%;
  transition: transform 0.8s ease-in-out;
}
.moving.rise {
  animation: rise 4s ease-in-out infinite;
}
.moving.side {
  animation: side 5s ease-in-out infinite;
}
.moving.front {
  animation: front 4s ease-in-out infinite;
}
@keyframes rise {
  50% {
    transform: translateY(-4px) scaleY(1.03);
  }
}
@keyframes side {
  25% {
    transform: rotate(-5deg);
  }
  75% {
    transform: rotate(5deg);
  }
}
@keyframes front {
  50% {
    transform: translateX(4px) scale(1.03);
  }
}
.progress {
  width: 100%;
  height: 6px;
  border-radius: 99px;
  background: #fffdf8;
  overflow: hidden;
}
.progress span {
  display: block;
  height: 100%;
  background: var(--m-accent);
  transition: width 0.25s linear;
}
.moves {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.mv {
  padding: 4px 10px;
  border-radius: 99px;
  background: #fffdf8;
  font-size: 12px;
  color: var(--m-ink-3);
}
.mv.on {
  background: var(--m-accent);
  color: #fff;
}
.mv.done {
  color: var(--m-good);
}
</style>
