<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useId } from 'vue';
import { catFace, catHeadPath } from '../art';
import { mmss } from '../util';
import { prepareChime, type Chime } from '@/services/chime';
import { useMindStore } from '@/stores/mind';

/**
 * 西瓜太极拳：小猫抱着一个西瓜，八个动作一个 10 秒，跟着做一套（80 秒）。
 * 每一式都是一直在动的：一式里同一个动作连着做两遍（云手画两圈、收势一口长气），每一遍从胸前出发、回到胸前，
 * 所以一式接下一式也连着，中间没有停住的时候。还没开始、打完了，小猫抱着西瓜跟着呼吸轻轻起伏；只有点暂停才定住。
 * 西瓜和身子每一帧往这一刻的位置跟过去（稍微慢半拍，动作更柔），手臂从肩膀连到西瓜。
 * 头、身子、两只脚、两条胳膊合成一个剪影（先画粗描边，再盖填充），接缝处没有线；西瓜在最前面，两只爪子扶在西瓜两边。
 */
const mind = useMindStore();
interface Pose {
  /** 西瓜的位置、大小（小一点 = 推远了） */
  x: number;
  y: number;
  s: number;
  /** 身子歪多少度、往下沉多少（负的是往上拔） */
  tilt: number;
  sink: number;
}
interface Move {
  name: string;
  cue: string;
  /** 这一式里第 t 秒（0~10）的样子 */
  at: (t: number) => Pose;
}
/** 胸前抱着西瓜：每一遍从这里出发、回到这里 */
const HOME: Pose = { x: 100, y: 132, s: 1, tilt: 0, sink: 0 };
/** 0 → 1 → 0，一个来回 period 秒，两头慢中间快 */
const wave = (t: number, period: number) => (1 - Math.cos((2 * Math.PI * t) / period)) / 2;
const MOVES: Move[] = [
  {
    name: '起势',
    cue: '抱着西瓜，吸气慢慢抬到胸口上面，呼气屈膝往下落，一起一落做两遍。',
    at: (t) => {
      const a = Math.sin((2 * Math.PI * t) / 5);
      return { ...HOME, y: 132 - 16 * a, sink: 5 * wave(t, 5) };
    },
  },
  {
    name: '托西瓜',
    cue: '把西瓜托过头顶，手臂伸直，整个人往上拔，再慢慢放回胸前，做两遍。',
    at: (t) => {
      const w = wave(t, 5);
      return { ...HOME, y: 132 - 102 * w, sink: -4 * w };
    },
  },
  {
    name: '推西瓜',
    cue: '西瓜从胸前往前推出去，一边推一边呼气，再收回来，做两遍。',
    at: (t) => {
      const w = wave(t, 5);
      return { ...HOME, y: 132 - 4 * w, s: 1 - 0.18 * w, sink: 3 * w };
    },
  },
  {
    name: '左揽',
    cue: '腰带着手，把西瓜揽到左边，眼睛跟着走，再回到中间，做两遍。',
    at: (t) => {
      const w = wave(t, 5);
      return { x: 100 - 52 * w, y: 132 - 8 * w, s: 1, tilt: -10 * w, sink: 4 * w };
    },
  },
  {
    name: '右揽',
    cue: '换右边，腰带着手揽过去，再回到中间，做两遍。',
    at: (t) => {
      const w = wave(t, 5);
      return { x: 100 + 52 * w, y: 132 - 8 * w, s: 1, tilt: 10 * w, sink: 4 * w };
    },
  },
  {
    name: '云手',
    cue: '西瓜在身前画一个大圆，从胸前往右、往下、往左再回来，一圈接一圈，画两圈。',
    at: (t) => {
      const a = (2 * Math.PI * t) / 5;
      return { x: 100 + 44 * Math.sin(a), y: 148 - 16 * Math.cos(a), s: 1, tilt: 6 * Math.sin(a), sink: 2 + 2 * wave(t, 2.5) };
    },
  },
  {
    name: '下按',
    cue: '屈膝沉肩，把西瓜按到肚子前面，再慢慢站起来，做两遍。',
    at: (t) => {
      const w = wave(t, 5);
      return { ...HOME, y: 132 + 36 * w, sink: 12 * w };
    },
  },
  {
    name: '收势',
    cue: '西瓜抱回胸前，跟着一口长长的呼吸，抬一点，再慢慢落定。',
    at: (t) => {
      const w = wave(t, 10);
      return { ...HOME, y: 132 - 12 * w, sink: -2 * w };
    },
  },
];
/** 还没开始、打完了：抱着西瓜跟着呼吸轻轻起伏，一口气 4 秒 */
const idlePose = (t: number): Pose => ({ ...HOME, y: 132 - 5 * Math.sin((2 * Math.PI * t) / 4), sink: 1.5 * wave(t, 4) });
const SEC = 10;
const TOTAL = MOVES.length * SEC;

const running = ref(false);
const done = ref(false);
const elapsed = ref(0);
const pose = ref<Pose>({ ...HOME });
let raf = 0;
let last = 0;
let idleT = 0;
let chime: Chime | null = null;

const idx = computed(() => Math.min(MOVES.length - 1, Math.floor(elapsed.value / SEC)));
const move = computed(() => MOVES[idx.value]!);
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (running.value) elapsed.value += dt;
  // 没开始、打完了：跟着呼吸起伏；打着的、暂停的：这一式这一秒的样子（暂停时 elapsed 停着，就定在那儿）
  const idle = !running.value && (elapsed.value === 0 || done.value);
  if (idle) idleT += dt;
  const target = idle ? idlePose(idleT) : move.value.at(Math.min(SEC, elapsed.value - idx.value * SEC));
  const k = 1 - Math.pow(0.02, dt);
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
  idleT = 0;
  chime?.ring(2);
  mind.addSession('taichi', TOTAL);
  // 收势落定以后接着跟呼吸起伏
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
