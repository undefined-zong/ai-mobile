<script setup lang="ts">
import { JOURNEY_STOPS, journeyAt, type JourneyStop } from '@app/shared';
import { showConfirmDialog } from 'vant';
import { computed, onBeforeUnmount, ref } from 'vue';
import ShareToHer from '../ShareToHer.vue';
import Breath from './Breath.vue';
import { ambience } from '@/services/ambience';
import { useMindStore } from '@/stores/mind';

/**
 * 焦虑之旅：公园里七站路，一站一站认识你的焦虑——起名字、找它在身上哪儿、和它一起呼吸、看它想护住什么、
 * 带着它做成的事、写给一周后的自己，最后走到公园尽头的海滩（海浪声是本机合成的）。走完一站，下一站就亮起来。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const at = computed(() => journeyAt(data.value));
const POS = [
  { x: 150, y: 56 },
  { x: 236, y: 136 },
  { x: 84, y: 214 },
  { x: 226, y: 300 },
  { x: 86, y: 386 },
  { x: 222, y: 466 },
  { x: 150, y: 560 },
];
const path = (() => {
  let d = `M${POS[0]!.x} ${POS[0]!.y}`;
  for (let i = 1; i < POS.length; i++) {
    const a = POS[i - 1]!;
    const b = POS[i]!;
    d += ` C${a.x} ${(a.y + b.y) / 2} ${b.x} ${(a.y + b.y) / 2} ${b.x} ${b.y}`;
  }
  return d;
})();

/** 正在看第几站（-1 是地图）；存下标，响应式代理和原数组里的对象对不上 */
const viewIdx = ref(-1);
const viewing = computed<JourneyStop | null>(() => JOURNEY_STOPS[viewIdx.value] ?? null);
const text = ref('');
const parts = ref<string[]>([]);
const logOf = (id: string) => data.value.journey.find((l) => l.stop === id);
function openStop(i: number) {
  if (i > at.value) return;
  const s = JOURNEY_STOPS[i]!;
  viewIdx.value = i;
  const old = logOf(s.id)?.text ?? '';
  text.value = s.kind === 'body' ? (old.split('\n')[1] ?? '') : old;
  parts.value = s.kind === 'body' && old ? (old.split('\n')[0] ?? '').replace(/^在：/, '').split('、').filter(Boolean) : [];
  if (s.kind === 'beach') void ambience.start({ rain: 0, fire: 0, waves: 60, fan: 0 });
}
function back() {
  if (viewing.value?.kind === 'beach' && ambience.state.playing) ambience.stop();
  viewIdx.value = -1;
}
function finish(content = text.value) {
  const s = viewing.value;
  if (!s) return;
  mind.finishStop(s.id, content);
  back();
}
const BODY = ['头', '喉咙', '肩膀', '胸口', '胃', '手', '腿', '说不清'];
function toggle(p: string) {
  parts.value = parts.value.includes(p) ? parts.value.filter((x) => x !== p) : [...parts.value, p];
}
const bodyText = computed(() => `在：${parts.value.join('、')}${text.value.trim() ? `\n${text.value.trim()}` : ''}`);
async function restart() {
  const ok = await showConfirmDialog({ title: '重新走一遍？', message: '七站写过的会清空，从公园门口重新出发。', confirmButtonText: '重新走' }).then(
    () => true,
    () => false,
  );
  if (ok) mind.restartJourney();
}
onBeforeUnmount(() => {
  if (viewing.value?.kind === 'beach' && ambience.state.playing) ambience.stop();
});
const recap = computed(() =>
  ['gate', 'woods', 'garden', 'lighthouse']
    .map((id) => ({ stop: JOURNEY_STOPS.find((s) => s.id === id)!, text: logOf(id)?.text ?? '' }))
    .filter((r) => r.text),
);
const shareText = computed(() => recap.value.map((r) => `${r.stop.name}：${r.text}`).join('\n'));
</script>

<template>
  <div class="mind-scroll">
    <!-- 地图 -->
    <template v-if="!viewing">
      <div class="text-center mb-3">
        <div class="text-[20px] font-800">{{ at >= JOURNEY_STOPS.length ? '你走到了海滩' : `第 ${at + 1} 站：${JOURNEY_STOPS[at]!.name}` }}</div>
        <div class="mind-muted">{{ at >= JOURNEY_STOPS.length ? '随时回来，坐在海边听一会儿。' : '点亮着的那一站，走下去' }}</div>
      </div>
      <svg viewBox="0 0 300 620" class="map" stroke="#2b2a26" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <rect x="0" y="0" width="300" height="500" rx="28" fill="#dff0d3" stroke="none" />
        <path d="M0 470 Q80 500 150 488 Q220 476 300 500 V592 Q300 620 272 620 H28 Q0 620 0 592Z" fill="#f6e3b8" stroke="none" />
        <path d="M0 560 Q40 548 80 560 Q120 572 160 560 Q200 548 240 560 Q270 568 300 558 V592 Q300 620 272 620 H28 Q0 620 0 592Z" fill="#9cc7e8" stroke="none" class="sea" />
        <path d="M30 586 q12 -6 24 0 M200 596 q12 -6 24 0 M120 604 q10 -5 20 0" fill="none" stroke="#fffdf7" stroke-width="2.4" />
        <!-- 树、池塘、花、灯塔 -->
        <g v-for="t in [[40, 70], [262, 60], [36, 300], [270, 230], [150, 330], [40, 140]]" :key="t.join()" :transform="`translate(${t[0]} ${t[1]})`">
          <path d="M0 18 V8" />
          <circle cx="0" cy="0" r="13" fill="#8fcf6b" />
        </g>
        <ellipse cx="150" cy="200" rx="44" ry="20" fill="#bfe0f2" />
        <g v-for="f in [[150, 420], [168, 432], [134, 434]]" :key="f.join()"><circle :cx="f[0]" :cy="f[1]" r="6" fill="#f29f8f" stroke-width="2" /></g>
        <path d="M268 400 L276 452 H260Z" fill="#fffdf7" />
        <path d="M262 420 H274 M264 436 H275" stroke="#f08a52" stroke-width="3" />
        <path :d="path" fill="none" stroke="#c9b48a" stroke-width="14" />
        <path :d="path" fill="none" stroke="#fffdf7" stroke-width="3" stroke-dasharray="2 12" />
        <g v-for="(s, i) in JOURNEY_STOPS" :key="s.id" class="stop" :class="{ done: i < at, now: i === at, lock: i > at }" @click="openStop(i)">
          <circle :cx="POS[i]!.x" :cy="POS[i]!.y" r="22" :fill="i < at ? '#6fbf5a' : i === at ? '#f08a52' : '#e8e3d3'" />
          <text :x="POS[i]!.x" :y="POS[i]!.y + 6" text-anchor="middle" stroke="none" :fill="i <= at ? '#fff' : '#a8a499'" font-size="17" font-weight="800">{{ i < at ? '✓' : i + 1 }}</text>
          <text :x="POS[i]!.x" :y="POS[i]!.y + 42" text-anchor="middle" stroke="#f8f6ee" stroke-width="4" paint-order="stroke" fill="#2b2a26" font-size="13" font-weight="800">{{ s.name }}</text>
        </g>
      </svg>
      <div v-if="at > 0" class="flex justify-center gap-2 mt-4 flex-wrap">
        <ShareToHer v-if="recap.length" tool="anxiety-journey" :text="shareText" />
        <button class="mind-btn soft" @click="restart">重新走一遍</button>
      </div>
    </template>

    <!-- 一站 -->
    <template v-else>
      <button class="mind-btn soft small mb-3" @click="back"><span class="i-lucide-map" />回地图</button>
      <section class="mind-card paper" :class="{ beach: viewing.kind === 'beach' }">
        <div class="text-[13px] font-800 text-[var(--m-ink-3)]">第 {{ viewIdx + 1 }} 站</div>
        <div class="text-[24px] font-800 mt-0.5">{{ viewing.name }}</div>
        <div class="scene">{{ viewing.scene }}</div>
        <div class="text-[17px] font-800 leading-relaxed mt-3">{{ viewing.prompt }}</div>
      </section>

      <template v-if="viewing.kind === 'write'">
        <textarea v-model="text" class="mind-field mt-4" rows="6" maxlength="1000" placeholder="写在这里" />
        <button class="mind-btn block mt-4" :disabled="!text.trim()" @click="finish()">{{ logOf(viewing.id) ? '改好了' : '走到下一站' }}</button>
      </template>

      <template v-else-if="viewing.kind === 'body'">
        <div class="body-grid mt-4">
          <button v-for="p in BODY" :key="p" class="mind-chip justify-center" :class="{ on: parts.includes(p) }" @click="toggle(p)">{{ p }}</button>
        </div>
        <textarea v-model="text" class="mind-field mt-3" rows="3" maxlength="400" placeholder="它在那里是什么感觉：紧、烫、往下坠……" />
        <button class="mind-btn block mt-4" :disabled="!parts.length" @click="finish(bodyText)">{{ logOf(viewing.id) ? '改好了' : '走到下一站' }}</button>
      </template>

      <template v-else-if="viewing.kind === 'breath'">
        <Breath embedded @done="finish('和它一起呼吸了一分钟')" />
      </template>

      <template v-else>
        <div class="waves mt-4">
          <span v-for="i in 3" :key="i" class="wave-line" :style="{ animationDelay: `${i * 1.2}s` }" />
        </div>
        <section v-if="recap.length" class="mind-card mt-4">
          <div class="font-800 mb-2">这一路你写下的</div>
          <div v-for="r in recap" :key="r.stop.id" class="mt-2">
            <div class="text-[13px] font-800 text-[var(--m-ink-3)]">{{ r.stop.name }}</div>
            <div class="text-[15px] leading-relaxed whitespace-pre-wrap">{{ r.text }}</div>
          </div>
        </section>
        <button class="mind-btn block mt-4" @click="finish('走到了海滩')">{{ logOf(viewing.id) ? '再坐一会儿就走' : '坐下来，到了' }}</button>
      </template>
    </template>
  </div>
</template>

<style scoped>
.map {
  display: block;
  width: 100%;
  max-width: 360px;
  margin: 0 auto;
}
.stop {
  cursor: pointer;
}
.stop.lock {
  cursor: default;
}
.stop.now circle {
  animation: stop-pulse 1.6s ease-in-out infinite;
  transform-box: fill-box;
  transform-origin: center;
}
@keyframes stop-pulse {
  50% {
    transform: scale(1.14);
  }
}
.sea {
  animation: sea 4s ease-in-out infinite;
}
@keyframes sea {
  50% {
    transform: translateY(-4px);
  }
}
.scene {
  margin-top: 8px;
  font-family: var(--font-serif);
  font-size: 15px;
  color: var(--m-ink-2);
}
.beach {
  background: linear-gradient(180deg, #fbe7c4, #f6e3b8 60%, #cfe6f5);
}
.body-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.waves {
  position: relative;
  height: 90px;
  border-radius: 24px;
  overflow: hidden;
  background: linear-gradient(180deg, #f6e3b8 0 30%, #9cc7e8 30%);
}
.wave-line {
  position: absolute;
  left: -10%;
  right: -10%;
  top: 30%;
  height: 16px;
  border-radius: 50%;
  background: rgba(255, 253, 247, 0.85);
  animation: wave-in 3.6s ease-in-out infinite;
}
@keyframes wave-in {
  0% {
    transform: translateY(60px) scaleX(0.8);
    opacity: 0;
  }
  50% {
    opacity: 1;
  }
  100% {
    transform: translateY(-6px) scaleX(1);
    opacity: 0;
  }
}
</style>
