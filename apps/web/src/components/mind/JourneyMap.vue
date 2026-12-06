<script setup lang="ts">
import { JOURNEY_STOPS, WELL_TOOLS, type WellToolId } from '@app/shared';
import { computed } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import MindArt from './MindArt.vue';
import { dayLabel } from './util';

/**
 * 焦虑之旅：七站，从公园门口走到海滩。每站要在这里做完一件事（呼吸、五感点名、焦虑记录……），
 * 做完那件事就自己走到下一站（store.mark）。走到海滩，海滩就是你的了；能再走一遍。
 */
const emit = defineEmits<{ open: [WellToolId] }>();
const store = useWellnessStore();

const at = computed(() => store.data.journeyAt);
const finished = computed(() => at.value >= JOURNEY_STOPS.length);
/** 路上每站的位置（百分比），左右来回拐；海滩在岸线上 */
const POS: [number, number][] = [
  [34, 91],
  [66, 78],
  [34, 65],
  [66, 52],
  [34, 39],
  [66, 26],
  [50, 13],
];
const path = computed(() => POS.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(' '));
/** 站名写在背着路的那一侧：前后两站在右边就写左边，反之写右边，路和字彼此让开 */
const labelSide = POS.map(([x], i) => {
  const near = [POS[i - 1], POS[i + 1]].filter((p): p is [number, number] => !!p);
  const avg = near.reduce((sum, p) => sum + p[0], 0) / near.length;
  return avg > x ? 'left' : 'right';
});
</script>

<template>
  <div>
    <div v-if="finished" class="m-box text-center flex flex-col items-center">
      <MindArt name="beach" :size="200" />
      <div class="text-[18px] font-800 mt-2">走到海滩了</div>
      <div class="m-meta mt-1">{{ store.data.journeyDoneAt ? `${dayLabel(store.dayOf(store.data.journeyDoneAt))} 走完七站` : '' }}</div>
      <button type="button" class="m-btn soft mt-4" @click="store.restartJourney()">再走一遍</button>
    </div>

    <div class="map mt-3">
      <svg class="road" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path :d="path" fill="none" stroke="#e8dcc2" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
        <path :d="path" fill="none" stroke="#c9b48c" stroke-width="2" stroke-dasharray="2 6" stroke-linecap="round" vector-effect="non-scaling-stroke" />
      </svg>
      <div class="sea" />
      <div v-for="(s, i) in JOURNEY_STOPS" :key="s.name" class="stop" :class="{ done: i < at, now: i === at }" :style="{ left: `${POS[i]![0]}%`, top: `${POS[i]![1]}%` }">
        <span class="pin">
          <span v-if="i < at" class="i-lucide-check" />
          <template v-else>{{ i + 1 }}</template>
        </span>
        <span class="label" :class="labelSide[i]">{{ s.name }}</span>
      </div>
    </div>

    <div v-if="!finished" class="m-box mt-3">
      <div class="m-meta">第 {{ at + 1 }} 站 · {{ JOURNEY_STOPS[at]!.name }}</div>
      <div class="text-[16px] font-700 mt-1">{{ JOURNEY_STOPS[at]!.line }}</div>
      <div class="m-meta mt-1">做完就走到下一站。</div>
      <button type="button" class="m-btn block mt-3" @click="emit('open', JOURNEY_STOPS[at]!.tool)">去{{ WELL_TOOLS[JOURNEY_STOPS[at]!.tool].name }}</button>
    </div>
  </div>
</template>

<style scoped>
.map {
  position: relative;
  height: 380px;
  border-radius: 26px;
  overflow: hidden;
  background: linear-gradient(#eaf4ea, #f3efdd 70%);
}
.road {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.sea {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 13%;
  background: #a9d3ec;
  border-bottom: 3px solid #f2e2b8;
}
/* 站点按圆点的中心对在路上；站名挂在圆点旁边 */
.stop {
  position: absolute;
  transform: translate(-50%, -50%);
}
.pin {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: #fffdf8;
  border: 2.5px solid #3a2f28;
  font-size: 13px;
  font-weight: 800;
  color: var(--m-ink);
}
.stop.done .pin {
  background: var(--m-good);
  color: #fff;
}
.stop.now .pin {
  background: var(--m-accent);
  color: #fff;
  animation: beat 1.4s ease-in-out infinite;
}
.label {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  padding: 1px 7px;
  border-radius: 99px;
  background: rgba(255, 253, 248, 0.9);
  font-size: 11.5px;
  white-space: nowrap;
  color: var(--m-ink-2);
}
.label.left {
  right: calc(100% + 5px);
}
.label.right {
  left: calc(100% + 5px);
}
.stop.now .label {
  color: var(--m-ink);
  font-weight: 700;
}
@keyframes beat {
  50% {
    transform: scale(1.12);
  }
}
</style>
