<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { catHead } from '../art';
import { mmss } from '../util';
import { prepareChime, type Chime } from '@/services/chime';
import { useMindStore } from '@/stores/mind';

/**
 * 西瓜太极拳：小猫抱着一个西瓜，八个动作一个 10 秒，跟着做一套（80 秒）。
 * 西瓜和身子的位置每一帧往这个动作的位置慢慢挪（云手是绕圈），手臂从肩膀连到西瓜。
 */
const mind = useMindStore();
interface Move {
  name: string;
  cue: string;
  /** 西瓜的位置、大小，身子歪多少度、往下沉多少 */
  at: (t: number) => { x: number; y: number; s: number; tilt: number; sink: number };
}
const still = (x: number, y: number, s = 1, tilt = 0, sink = 0) => () => ({ x, y, s, tilt, sink });
const MOVES: Move[] = [
  { name: '起势', cue: '两手抱着西瓜在胸前，脚分开和肩一样宽，慢慢吸气。', at: still(100, 132) },
  { name: '托西瓜', cue: '把西瓜慢慢托过头顶，手臂伸直，整个人往上长。', at: still(100, 36, 1, 0, -4) },
  { name: '推西瓜', cue: '西瓜收回胸前，再往前推出去，一边推一边呼气。', at: (t) => ({ x: 100, y: 122, s: 0.72 + 0.28 * Math.cos((t / 10) * Math.PI * 2), tilt: 0, sink: 2 }) },
  { name: '左揽', cue: '抱着西瓜转向左边，眼睛跟着西瓜走。', at: still(48, 124, 1, -10, 4) },
  { name: '右揽', cue: '再慢慢转到右边，腰带着手走。', at: still(152, 124, 1, 10, 4) },
  { name: '云手', cue: '西瓜在身前画一个大圆，像云一样慢慢飘。', at: (t) => ({ x: 100 + 44 * Math.cos((t / 5) * Math.PI * 2), y: 112 + 34 * Math.sin((t / 5) * Math.PI * 2), s: 1, tilt: 6 * Math.cos((t / 5) * Math.PI * 2), sink: 4 }) },
  { name: '下按', cue: '屈膝沉肩，把西瓜轻轻按到肚子前面。', at: still(100, 168, 1, 0, 12) },
  { name: '收势', cue: '站直，抱回胸前，吸一口气……慢慢呼出来。', at: still(100, 132) },
];
const SEC = 10;
const TOTAL = MOVES.length * SEC;

const running = ref(false);
const done = ref(false);
const elapsed = ref(0);
const pose = ref({ x: 100, y: 132, s: 1, tilt: 0, sink: 0 });
let raf = 0;
let last = 0;
let chime: Chime | null = null;

const idx = computed(() => Math.min(MOVES.length - 1, Math.floor(elapsed.value / SEC)));
const move = computed(() => MOVES[idx.value]!);
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (running.value) elapsed.value += dt;
  const target = move.value.at(elapsed.value - idx.value * SEC);
  const k = 1 - Math.pow(0.04, dt);
  const p = pose.value;
  pose.value = { x: p.x + (target.x - p.x) * k, y: p.y + (target.y - p.y) * k, s: p.s + (target.s - p.s) * k, tilt: p.tilt + (target.tilt - p.tilt) * k, sink: p.sink + (target.sink - p.sink) * k };
  if (running.value && elapsed.value >= TOTAL) return finish();
  if (idx.value !== lastIdx) {
    lastIdx = idx.value;
    if (running.value && idx.value > 0) navigator.vibrate?.(20);
  }
  raf = requestAnimationFrame(frame);
}
let lastIdx = 0;
function start() {
  chime?.dispose();
  chime = prepareChime();
  elapsed.value = 0;
  done.value = false;
  running.value = true;
  last = performance.now();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(frame);
}
function pause() {
  running.value = !running.value;
  last = performance.now();
}
function finish() {
  running.value = false;
  done.value = true;
  chime?.ring(2);
  mind.addSession('taichi', TOTAL);
  // 收势的样子留着
  raf = requestAnimationFrame(frame);
}
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  setTimeout(() => chime?.dispose(), 4000);
});
raf = requestAnimationFrame((t) => {
  last = t;
  frame(t);
});

const head = catHead(100, 70, 28, 'happy');
/** 手臂：从肩膀弯到西瓜边上 */
function arm(sx: number, sy: number, side: -1 | 1) {
  const p = pose.value;
  const hx = p.x + side * 20 * p.s;
  const hy = p.y + 4;
  const mx = (sx + hx) / 2 + side * 14;
  const my = (sy + hy) / 2 + 10;
  return `M${sx} ${sy} Q${mx} ${my} ${hx} ${hy}`;
}
const left = computed(() => arm(80, 112, -1));
const right = computed(() => arm(120, 112, 1));
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper stage-card">
      <svg viewBox="0 0 200 230" class="stage" stroke="#2b2a26" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <ellipse cx="100" cy="216" rx="56" ry="7" fill="#e8e3d3" stroke="none" />
        <g :transform="`translate(0 ${pose.sink}) rotate(${pose.tilt} 100 200)`">
          <path d="M84 192 L78 212 M116 192 L122 212" stroke-width="5" />
          <path d="M64 196 Q58 120 100 106 Q142 120 136 196Z" fill="#fffdf7" />
          <g v-html="head" />
          <path :d="left" fill="none" stroke-width="9" />
          <path :d="left" fill="none" stroke="#fffdf7" stroke-width="4" />
          <path :d="right" fill="none" stroke-width="9" />
          <path :d="right" fill="none" stroke="#fffdf7" stroke-width="4" />
        </g>
        <g :transform="`translate(${pose.x} ${pose.y + pose.sink}) scale(${pose.s})`">
          <circle r="22" fill="#6fbf5a" />
          <path d="M-10 -19 Q-16 0 -10 19 M0 -22 V22 M10 -19 Q16 0 10 19" fill="none" stroke="#2f7a3a" stroke-width="2.6" />
          <path d="M-14 -10 Q-12 -16 -6 -18" fill="none" stroke="#c4ecb4" stroke-width="3" />
          <circle cx="-21" cy="4" r="6" fill="#fffdf7" />
          <circle cx="21" cy="4" r="6" fill="#fffdf7" />
        </g>
      </svg>
      <div class="text-center">
        <div class="text-[14px] font-800 text-[var(--m-ink-3)]">{{ done ? '一套打完' : `第 ${idx + 1} 式 / ${MOVES.length}` }}</div>
        <div class="text-[26px] font-800 mt-1">{{ done ? '收' : move.name }}</div>
        <div class="text-[15.5px] leading-relaxed mt-1 text-[var(--m-ink-2)] min-h-[3.2em]">{{ done ? '全身都动开了。喝口水。' : move.cue }}</div>
        <div v-if="running || elapsed > 0" class="mind-muted">{{ mmss(TOTAL - elapsed) }}</div>
      </div>
      <div class="flex justify-center gap-2 mt-4">
        <button v-if="!running && !elapsed" class="mind-btn" @click="start">开始打一套</button>
        <template v-else-if="!done">
          <button class="mind-btn soft" @click="pause">{{ running ? '暂停' : '接着打' }}</button>
          <button class="mind-btn soft" @click="start">从头来</button>
        </template>
        <button v-else class="mind-btn" @click="start">再打一套</button>
      </div>
    </section>

    <div class="mind-h">八式</div>
    <section class="mind-card">
      <div v-for="(m, i) in MOVES" :key="m.name" class="mv" :class="{ now: running && i === idx, past: (running || done) && (i < idx || done) }">
        <span class="mv-n">{{ i + 1 }}</span>
        <div>
          <div class="font-800">{{ m.name }}</div>
          <div class="mind-muted">{{ m.cue }}</div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.stage {
  display: block;
  width: 230px;
  margin: 0 auto;
  overflow: visible;
}
.mv {
  display: flex;
  gap: 12px;
  padding: 8px 0;
}
.mv-n {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--m-paper);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 13px;
}
.mv.now .mv-n {
  background: var(--m-green);
  color: #fff;
}
.mv.past {
  opacity: 0.5;
}
</style>
