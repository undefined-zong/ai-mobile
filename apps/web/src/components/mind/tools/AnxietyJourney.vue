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
/**
 * 地图（300×620）：七站沿一条 S 形小路排开，路只从站点的正上方、正下方经过，
 * 所以站名写在站点外侧；每站的景物（长椅、池塘、树林、花坛、灯塔）放在路弯出来的空地里，
 * 和路边、站名之间都留着空隙，谁也不压谁。
 */
const POS = [
  { x: 150, y: 54 },
  { x: 214, y: 140 },
  { x: 86, y: 226 },
  { x: 214, y: 312 },
  { x: 86, y: 398 },
  { x: 214, y: 478 },
  { x: 150, y: 556 },
];
/** 站名的位置：左边的站写在左边（右对齐），右边的站写在右边 */
const LABEL: { x: number; anchor: 'start' | 'end' }[] = [
  { x: 102, anchor: 'end' },
  { x: 242, anchor: 'start' },
  { x: 58, anchor: 'end' },
  { x: 242, anchor: 'start' },
  { x: 58, anchor: 'end' },
  { x: 242, anchor: 'start' },
  { x: 178, anchor: 'start' },
];
/** 景物：公园门口的拱门、长椅、池塘、小树林、花坛、灯塔、几棵点缀的树。被挡住的线（树干顶、花茎底、拱门两头）都先画，挡它的后画 */
const SCENERY = [
  '<path d="M117 34 Q150 2 183 34" fill="none" stroke-width="5"/>',
  '<path d="M117 34 Q150 2 183 34" fill="none" stroke="#e0b07a" stroke-width="2"/>',
  '<rect x="111" y="30" width="12" height="50" rx="3" fill="#e0b07a"/>',
  '<rect x="177" y="30" width="12" height="50" rx="3" fill="#e0b07a"/>',
  '<path d="M109 30 H125 M175 30 H191" stroke-width="3"/>',
  '<path d="M126 127 V133 M152 127 V133 M126 139 V148 M152 139 V148" stroke-width="3"/>',
  '<rect x="118" y="119" width="42" height="8" rx="2.5" fill="#e0b07a"/>',
  '<rect x="116" y="132" width="46" height="8" rx="2.5" fill="#e0b07a"/>',
  '<ellipse cx="186" cy="232" rx="34" ry="14" fill="#bfe0f2"/>',
  '<path d="M162 233 Q172 228 182 233" fill="none" stroke="#fffdf7" stroke-width="2.4"/>',
  '<path d="M203 230 a7 4 0 1 0 6 3 L203 232Z" fill="#8fcf6b" stroke-width="2"/>',
  '<path d="M113 302 V315 Q113 317 115 317 H117 Q119 317 119 315 V302Z" fill="#b98a5a" stroke-width="2.4"/>',
  '<circle cx="116" cy="296" r="13" fill="#8fcf6b"/>',
  '<path d="M108.85 293.4 Q110.15 288.2 115.35 287.42" fill="none" stroke="#c4ecb4" stroke-width="2.6"/>',
  '<path d="M145 320 V333 Q145 335 147 335 H149 Q151 335 151 333 V320Z" fill="#b98a5a" stroke-width="2.4"/>',
  '<circle cx="148" cy="314" r="11" fill="#8fcf6b"/>',
  '<path d="M141.95 311.8 Q143.05 307.4 147.45 306.74" fill="none" stroke="#c4ecb4" stroke-width="2.6"/>',
  '<path d="M95 340 V353 Q95 355 97 355 H99 Q101 355 101 353 V340Z" fill="#b98a5a" stroke-width="2.4"/>',
  '<circle cx="98" cy="334" r="10" fill="#8fcf6b"/>',
  '<path d="M92.5 332 Q93.5 328 97.5 327.4" fill="none" stroke="#c4ecb4" stroke-width="2.6"/>',
  '<path d="M170 398 V416" stroke-width="2.4"/>',
  '<path d="M190 394 V416" stroke-width="2.4"/>',
  '<path d="M208 400 V416" stroke-width="2.4"/>',
  '<path d="M162 420 Q190 400 218 420Z" fill="#b98a5a" stroke-width="2.4"/>',
  '<circle cx="170" cy="392" r="6.5" fill="#f29f8f" stroke-width="2.4"/>',
  '<circle cx="170" cy="392" r="2" fill="#fffdf7" stroke="none"/>',
  '<circle cx="190" cy="388" r="6.5" fill="#f6c94c" stroke-width="2.4"/>',
  '<circle cx="190" cy="388" r="2" fill="#fffdf7" stroke="none"/>',
  '<circle cx="208" cy="394" r="6.5" fill="#f29f8f" stroke-width="2.4"/>',
  '<circle cx="208" cy="394" r="2" fill="#fffdf7" stroke="none"/>',
  '<path d="M71 452 H83 L87 502 H67Z" fill="#fffdf7"/>',
  '<path d="M70.2 462 H83.8 L84.6 472 H69.4Z" fill="#f08a52" stroke="none"/>',
  '<path d="M68.6 482 H85.4 L86.2 492 H67.8Z" fill="#f08a52" stroke="none"/>',
  '<path d="M71 452 H83 L87 502 H67Z" fill="none"/>',
  '<rect x="70" y="442" width="14" height="10" rx="1.5" fill="#f6c94c"/>',
  '<path d="M67 442 L77 432 L87 442Z" fill="#f08a52"/>',
  '<path d="M33 126 V139 Q33 141 35 141 H37 Q39 141 39 139 V126Z" fill="#b98a5a" stroke-width="2.4"/>',
  '<circle cx="36" cy="120" r="13" fill="#8fcf6b"/>',
  '<path d="M28.85 117.4 Q30.15 112.2 35.35 111.42" fill="none" stroke="#c4ecb4" stroke-width="2.6"/>',
  '<path d="M259 46 V59 Q259 61 261 61 H263 Q265 61 265 59 V46Z" fill="#b98a5a" stroke-width="2.4"/>',
  '<circle cx="262" cy="40" r="12" fill="#8fcf6b"/>',
  '<path d="M255.4 37.6 Q256.6 32.8 261.4 32.08" fill="none" stroke="#c4ecb4" stroke-width="2.6"/>',
  '<path d="M37 306 V319 Q37 321 39 321 H41 Q43 321 43 319 V306Z" fill="#b98a5a" stroke-width="2.4"/>',
  '<circle cx="40" cy="300" r="12" fill="#8fcf6b"/>',
  '<path d="M33.4 297.6 Q34.6 292.8 39.4 292.08" fill="none" stroke="#c4ecb4" stroke-width="2.6"/>',
  '<path d="M259 242 V255 Q259 257 261 257 H263 Q265 257 265 255 V242Z" fill="#b98a5a" stroke-width="2.4"/>',
  '<circle cx="262" cy="236" r="12" fill="#8fcf6b"/>',
  '<path d="M255.4 233.6 Q256.6 228.8 261.4 228.08" fill="none" stroke="#c4ecb4" stroke-width="2.6"/>',
].join('');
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
const BODY = ['头', '喉咙', '肩膀', '胸口', '胃', '手', '腿', '全身'];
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
        <div class="mind-muted">{{ at >= JOURNEY_STOPS.length ? '七站全部走完。' : '点亮着的那一站，走下去' }}</div>
      </div>
      <svg viewBox="0 0 300 620" class="map" stroke="#2b2a26" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
        <path d="M0 28 Q0 0 28 0 H272 Q300 0 300 28 V530 H0Z" fill="#dff0d3" stroke="none" />
        <path d="M0 488 Q80 510 150 500 Q220 490 300 508 V592 Q300 620 272 620 H28 Q0 620 0 592Z" fill="#f6e3b8" stroke="none" />
        <path d="M0 588 Q40 578 80 588 Q120 598 160 588 Q200 578 240 588 Q270 594 300 586 V592 Q300 620 272 620 H28 Q0 620 0 592Z" fill="#9cc7e8" stroke="none" />
        <path class="sea" d="M36 604 q10 -5 20 0 M212 608 q10 -5 20 0 M120 612 q8 -4 16 0" fill="none" stroke="#fffdf7" stroke-width="2.4" />
        <!-- eslint-disable-next-line vue/no-v-html -->
        <g v-html="SCENERY" />
        <path :d="path" fill="none" stroke="#c9b48a" stroke-width="14" />
        <path :d="path" fill="none" stroke="#fffdf7" stroke-width="3" stroke-dasharray="2 12" />
        <g v-for="(s, i) in JOURNEY_STOPS" :key="s.id" class="stop" :class="{ done: i < at, now: i === at, lock: i > at }" @click="openStop(i)">
          <circle :cx="POS[i]!.x" :cy="POS[i]!.y" r="22" :fill="i < at ? '#6fbf5a' : i === at ? '#f08a52' : '#e8e3d3'" />
          <text :x="POS[i]!.x" :y="POS[i]!.y + 6" text-anchor="middle" stroke="none" :fill="i <= at ? '#fff' : '#a8a499'" font-size="17" font-weight="800">{{ i < at ? '✓' : i + 1 }}</text>
          <text :x="LABEL[i]!.x" :y="POS[i]!.y + 5" :text-anchor="LABEL[i]!.anchor" stroke="#f8f6ee" stroke-width="4" paint-order="stroke" fill="#2b2a26" font-size="13" font-weight="800">{{ s.name }}</text>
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
        <button class="mind-btn block mt-4" @click="finish('走到了海滩')">{{ logOf(viewing.id) ? '再听一阵浪' : '坐下来，到了' }}</button>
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
    transform: translateX(6px);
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
