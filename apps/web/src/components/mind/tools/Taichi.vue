<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from 'vue';
import { catFace, catHeadPath } from '../art';
import { mmss } from '../util';
import { prepareChime, type Chime } from '@/services/chime';
import { useMindStore } from '@/stores/mind';

/**
 * 西瓜太极拳：小猫抱着一个西瓜，八个动作一个 10 秒，跟着做一套（80 秒）。
 * 西瓜和身子的位置每一帧往这个动作的位置挪（云手是绕圈），手臂从肩膀连到西瓜。
 * 头、身子、两只脚、两条胳膊合成一个剪影（先画粗描边，再盖填充），接缝处没有线；西瓜在最前面，两只爪子扶在西瓜两边。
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
  { name: '起势', cue: '两手抱着西瓜在胸前，脚分开和肩一样宽，吸气。', at: still(100, 132) },
  { name: '托西瓜', cue: '把西瓜托过头顶，手臂伸直，整个人往上拔。', at: still(100, 30, 1, 0, -4) },
  { name: '推西瓜', cue: '西瓜收回胸前，再往前推出去，一边推一边呼气。', at: (t) => ({ x: 100, y: 130, s: 0.84 + 0.16 * Math.cos((t / 10) * Math.PI * 2), tilt: 0, sink: 2 }) },
  { name: '左揽', cue: '抱着西瓜转向左边，眼睛跟着西瓜走。', at: still(48, 124, 1, -10, 4) },
  { name: '右揽', cue: '再转到右边，腰带着手走。', at: still(152, 124, 1, 10, 4) },
  { name: '云手', cue: '西瓜在身前画一个大圆，一圈接一圈。', at: (t) => ({ x: 100 + 44 * Math.cos((t / 5) * Math.PI * 2), y: 150 + 26 * Math.sin((t / 5) * Math.PI * 2), s: 1, tilt: 6 * Math.cos((t / 5) * Math.PI * 2), sink: 4 }) },
  { name: '下按', cue: '屈膝沉肩，把西瓜轻轻按到肚子前面。', at: still(100, 168, 1, 0, 12) },
  { name: '收势', cue: '站直，西瓜抱回胸前，吸一口气，再长长地呼出来。', at: still(100, 132) },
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

/** 两只脚：踩在 y=213 的地上，一直踩实，身子歪的时候脚留在原地 */
const FEET = ['M78 194 V208 Q78 213 84 213 H91 Q96 213 96 208 V194Z', 'M104 194 V208 Q104 213 109 213 H116 Q122 213 122 208 V194Z'];
/** 身子：底边 y=205 压在两只脚上面，顶 y=98 */
const BODY = 'M66 200 C60 156 72 98 100 98 C128 98 140 156 134 200 C134 203 131 205 127 205 H73 C69 205 66 203 66 200Z';
/** 头：底边 y≈102，压进身子顶上 4 个单位，中间连成一块 */
const HEAD = catHeadPath(100, 84, 24);
const FACE = catFace(100, 84, 24, 'happy');
/**
 * 屈膝往下沉：身子以底边为准压扁一点（同时稍微变胖），头跟着往下挪同样的距离，
 * 头和身子的接缝一直重叠 4 个单位；脚留在地上。歪身子绕身子底边的中点转。
 */
const squash = computed(() => {
  const k = 1 - pose.value.sink / 107;
  return { k, w: 1 + (1 - k) * 0.6 };
});
const rot = computed(() => `rotate(${pose.value.tilt.toFixed(2)} 100 205)`);
const bodyT = computed(() => `${rot.value} translate(100 205) scale(${squash.value.w.toFixed(4)} ${squash.value.k.toFixed(4)}) translate(-100 -205)`);
const headT = computed(() => `${rot.value} translate(0 ${pose.value.sink.toFixed(2)})`);
/** 肩膀在画面里的位置：落在身子里面（那一截身子半宽 26，肩膀离中线 17，胳膊的描边也包在身子里），压扁、歪了以后跟着换算 */
function shoulder(side: -1 | 1) {
  const p = pose.value;
  const a = (p.tilt * Math.PI) / 180;
  const dx = side * 17 * squash.value.w;
  const dy = (124 - 205) * squash.value.k;
  return { x: 100 + dx * Math.cos(a) - dy * Math.sin(a), y: 205 + dx * Math.sin(a) + dy * Math.cos(a) };
}
/**
 * 手臂：从肩膀弯到西瓜边上（爪子扶着的地方）。
 * 西瓜在胸前时只往外弯一点，整条胳膊包在身子里；西瓜举过头顶时往外弯成一个圈，绕开脑袋（离脸边留出空隙）。
 */
function arm(side: -1 | 1) {
  const p = pose.value;
  const s = shoulder(side);
  const hx = p.x + side * 20 * p.s;
  const hy = p.y + p.sink + 4 * p.s;
  const up = Math.min(1, Math.max(0, (s.y - hy - 20) / 50));
  const mx = (s.x + hx) / 2 + side * (8 + 30 * up);
  const my = (s.y + hy) / 2 + 8;
  return `M${s.x.toFixed(1)} ${s.y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${hx.toFixed(1)} ${hy.toFixed(1)}`;
}
/** 胳膊挡在脸前时，脸上那一段要有自己的轮廓线：用这个遮罩只在头上（身子以外）描出来 */
const overHead = `tc-${useId()}`;
const left = computed(() => arm(-1));
const right = computed(() => arm(1));
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper stage-card">
      <svg viewBox="0 0 200 230" class="stage" stroke="#2b2a26" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <ellipse cx="100" cy="216" rx="56" ry="7" fill="#e8e3d3" stroke="none" />
        <!-- 第一层：所有部件的粗描边（胳膊是 6 宽的管子，描边 12） -->
        <g stroke-width="6">
          <path v-for="d in FEET" :key="d" :d="d" fill="#fffdf7" />
          <path :transform="bodyT" :d="BODY" fill="#fffdf7" />
          <path :transform="headT" :d="HEAD" fill="#fffdf7" />
          <path :d="left" fill="none" stroke-width="12" />
          <path :d="right" fill="none" stroke-width="12" />
        </g>
        <!-- 第二层：填充盖上去，只剩最外面一圈线 -->
        <g stroke="none">
          <path v-for="d in FEET" :key="d" :d="d" fill="#fffdf7" />
          <path :transform="bodyT" :d="BODY" fill="#fffdf7" />
          <path :transform="headT" :d="HEAD" fill="#fffdf7" />
        </g>
        <!-- 脸画在胳膊下面：西瓜往上举、胳膊从脸前经过时，胳膊盖住脸 -->
        <!-- eslint-disable-next-line vue/no-v-html -->
        <g :transform="headT" v-html="FACE" />
        <!-- 胳膊压在头上的那一段：补上轮廓线（只描在头上，身子上的部分照旧和身子连成一块） -->
        <mask :id="overHead" maskUnits="userSpaceOnUse" x="0" y="-40" width="200" height="270">
          <path :transform="headT" :d="HEAD" fill="#fff" stroke="none" />
          <path :transform="bodyT" :d="BODY" fill="#000" stroke="#000" stroke-width="6" />
        </mask>
        <g :mask="`url(#${overHead})`" fill="none" stroke-width="12">
          <path :d="left" />
          <path :d="right" />
        </g>
        <path :d="left" fill="none" stroke="#fffdf7" stroke-width="6" />
        <path :d="right" fill="none" stroke="#fffdf7" stroke-width="6" />
        <g :transform="`translate(${pose.x.toFixed(2)} ${(pose.y + pose.sink).toFixed(2)}) scale(${pose.s.toFixed(3)})`">
          <circle r="22" fill="#6fbf5a" stroke="none" />
          <path d="M-10 -19.6 Q-16 0 -10 19.6 M0 -22 V22 M10 -19.6 Q16 0 10 19.6" fill="none" stroke="#2f7a3a" stroke-width="2.6" />
          <path d="M-14 -10 Q-12 -16 -6 -18" fill="none" stroke="#c4ecb4" stroke-width="3" />
          <circle r="22" fill="none" />
          <ellipse cx="-20" cy="4" rx="6" ry="7" fill="#fffdf7" stroke-width="2.8" />
          <ellipse cx="20" cy="4" rx="6" ry="7" fill="#fffdf7" stroke-width="2.8" />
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
