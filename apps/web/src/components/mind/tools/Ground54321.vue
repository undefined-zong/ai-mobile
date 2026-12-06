<script setup lang="ts">
import { computed, ref } from 'vue';
import MindArt from '../MindArt.vue';
import { useMindStore } from '@/stores/mind';

/**
 * 54321：用五种感官把注意力拉回身边。5 样看见的、4 样摸得到的、3 种听见的、2 种闻到的、1 种尝到的；
 * 每一样可以写下来，也可以直接点圆点数。做完记一次练习。
 */
const mind = useMindStore();
const STEPS = [
  { n: 5, sense: '看见', icon: 'i-lucide-eye', color: '#9cc7e8', ask: '找 5 样你现在看得见的东西', hint: '颜色、形状、光照在哪：窗帘的褶子、杯子上的字……' },
  { n: 4, sense: '摸到', icon: 'i-lucide-hand', color: '#f6c94c', ask: '找 4 样你摸得到的东西', hint: '去摸一摸：袖口的布、桌面的凉、手机的边。' },
  { n: 3, sense: '听见', icon: 'i-lucide-ear', color: '#a8d672', ask: '听 3 种声音', hint: '远的、近的、自己的呼吸。' },
  { n: 2, sense: '闻到', icon: 'i-lucide-wind', color: '#b7a4e0', ask: '闻 2 种味道', hint: '空气、衣服、手上；味道太淡，就去找一样凑近闻。' },
  { n: 1, sense: '尝到', icon: 'i-lucide-cup-soda', color: '#f29f8f', ask: '尝 1 种味道', hint: '嘴里现在的味道，或者去喝一口水。' },
];
const step = ref(-1);
const startedAt = ref(0);
const answers = ref<string[][]>(STEPS.map((s) => Array.from({ length: s.n }, () => '')));
const ticks = ref<boolean[][]>(STEPS.map((s) => Array.from({ length: s.n }, () => false)));
const cur = computed(() => STEPS[step.value]);
const filled = computed(() => (step.value < 0 ? 0 : answers.value[step.value]!.filter((a, i) => a.trim() || ticks.value[step.value]![i]).length));

function begin() {
  answers.value = STEPS.map((s) => Array.from({ length: s.n }, () => ''));
  ticks.value = STEPS.map((s) => Array.from({ length: s.n }, () => false));
  startedAt.value = Date.now();
  step.value = 0;
}
function next() {
  navigator.vibrate?.(15);
  if (step.value < STEPS.length - 1) step.value += 1;
  else {
    step.value = STEPS.length;
    mind.addSession('ground54321', (Date.now() - startedAt.value) / 1000);
  }
}
function tick(i: number) {
  const row = ticks.value[step.value]!;
  row[i] = !row[i];
}
</script>

<template>
  <div class="mind-scroll">
    <template v-if="step < 0">
      <section class="mind-card paper text-center">
        <MindArt name="senses" :size="140" class="mx-auto" />
        <div class="text-[20px] font-800 mt-2">把自己拉回身边</div>
        <div class="mind-muted mt-1">心跳快、慌起来的时候，一样一样数身边的东西：5 看、4 摸、3 听、2 闻、1 尝。</div>
        <button class="mind-btn block mt-5" @click="begin">开始</button>
      </section>
    </template>

    <template v-else-if="cur">
      <div class="dots">
        <span v-for="(s, i) in STEPS" :key="s.n" class="dot" :class="{ on: i <= step }" :style="i <= step ? { background: s.color } : undefined">{{ s.n }}</span>
      </div>
      <section class="mind-card paper text-center">
        <div class="big" :style="{ background: cur.color }"><span :class="cur.icon" class="text-[44px]" /></div>
        <div class="text-[22px] font-800 mt-3">{{ cur.ask }}</div>
        <div class="mind-muted mt-1">{{ cur.hint }}</div>
      </section>
      <div class="mt-3">
        <div v-for="(_, i) in answers[step]" :key="`${step}-${i}`" class="slot">
          <button class="tick" :class="{ on: ticks[step]![i] || answers[step]![i]!.trim() }" :style="ticks[step]![i] || answers[step]![i]!.trim() ? { background: cur.color } : undefined" :aria-label="`第 ${i + 1} 样`" @click="tick(i)">{{ i + 1 }}</button>
          <input v-model="answers[step]![i]" class="mind-field flex-1 !py-2.5" maxlength="40" :placeholder="`${cur.sense}的第 ${i + 1} 样（或者点左边的圆）`" />
        </div>
      </div>
      <button class="mind-btn block mt-4" :disabled="filled < cur.n" @click="next">{{ step < STEPS.length - 1 ? `数到 ${cur.n} 了，下一步` : '数完了' }}</button>
    </template>

    <template v-else>
      <section class="mind-card paper text-center">
        <MindArt name="corner-cat" :size="120" class="mx-auto" />
        <div class="text-[21px] font-800 mt-2">回到这儿了</div>
        <div class="mind-muted mt-1">你刚才数到的：</div>
        <div class="text-left mt-3 text-[14.5px] leading-relaxed">
          <div v-for="(s, i) in STEPS" :key="s.n">
            <b>{{ s.sense }}：</b>{{ answers[i]!.filter((a) => a.trim()).join('、') || `数了 ${s.n} 样` }}
          </div>
        </div>
        <button class="mind-btn soft block mt-5" @click="begin">再做一遍</button>
      </section>
    </template>
  </div>
</template>

<style scoped>
.dots {
  display: flex;
  justify-content: center;
  gap: 10px;
  margin-bottom: 14px;
}
.dot {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 2.5px solid var(--m-ink);
  background: var(--m-paper);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  opacity: 0.4;
}
.dot.on {
  opacity: 1;
}
.big {
  width: 96px;
  height: 96px;
  margin: 0 auto;
  border-radius: 50%;
  border: 3px solid var(--m-ink);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--m-ink);
}
.slot {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}
.tick {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 2.5px solid var(--m-line);
  background: var(--m-paper);
  font-weight: 800;
  color: var(--m-ink-3);
}
.tick.on {
  border-color: var(--m-ink);
  color: var(--m-ink);
}
</style>
