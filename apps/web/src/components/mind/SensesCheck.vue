<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { timeLabel, type MindDone } from './util';

/** 五感点名：看到 5 样、摸到 4 样、听到 3 样、闻到 2 样、尝到 1 样，此刻身边的东西一样样写下来 */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const STEPS = [
  { key: 'see', n: 5, verb: '看到', icon: 'i-lucide-eye', color: '#8ec5e8', hint: '桌上的杯子、窗外的树……' },
  { key: 'touch', n: 4, verb: '摸到', icon: 'i-lucide-hand', color: '#f7c35c', hint: '衣服的布料、椅子的扶手……' },
  { key: 'hear', n: 3, verb: '听到', icon: 'i-lucide-ear', color: '#9cc98c', hint: '空调声、远处的车……' },
  { key: 'smell', n: 2, verb: '闻到', icon: 'i-lucide-flower-2', color: '#b9a3e6', hint: '洗衣液、咖啡……' },
  { key: 'taste', n: 1, verb: '尝到', icon: 'i-lucide-cup-soda', color: '#f59b8b', hint: '刚喝的水、嘴里的味道' },
] as const;
type Key = (typeof STEPS)[number]['key'];

const step = ref(-1);
const answers = reactive<Record<Key, string[]>>({ see: [], touch: [], hear: [], smell: [], taste: [] });
const cur = computed(() => (step.value >= 0 ? STEPS[step.value] : null));
function begin() {
  for (const s of STEPS) answers[s.key] = Array.from({ length: s.n }, () => '');
  step.value = 0;
}
const filled = computed(() => (cur.value ? answers[cur.value.key].filter((x) => x.trim()).length : 0));
function next() {
  if (step.value < STEPS.length - 1) {
    step.value += 1;
    return;
  }
  const entry = Object.fromEntries(STEPS.map((s) => [s.key, answers[s.key].map((x) => x.trim()).filter(Boolean)])) as Record<Key, string[]>;
  store.addSenses(entry);
  step.value = -1;
  emit('done', { text: `做了五感点名：${STEPS.map((s) => `${s.verb}${entry[s.key].join('、') || '（空着）'}`).join('；')}` });
}
</script>

<template>
  <div>
    <div v-if="!cur" class="m-box text-center py-6">
      <div class="dots">
        <span v-for="s in STEPS" :key="s.key" class="dot" :style="{ background: s.color }"><span :class="s.icon" /></span>
      </div>
      <div class="text-[15px] mt-4 leading-relaxed">眼睛、手、耳朵、鼻子、嘴轮流点名，<br />把此刻身边的东西一样样写下来。</div>
      <button type="button" class="m-btn mt-4" @click="begin">开始点名</button>
    </div>
    <div v-else class="m-box">
      <div class="m-row">
        <span class="dot" :style="{ background: cur.color }"><span :class="cur.icon" /></span>
        <div class="flex-1">
          <div class="text-[18px] font-800">{{ cur.verb }} {{ cur.n }} 样</div>
          <div class="m-meta">{{ cur.hint }}</div>
        </div>
        <span class="m-meta">{{ step + 1 }} / 5</span>
      </div>
      <div class="grid gap-2 mt-3">
        <input v-for="(_, i) in answers[cur.key]" :key="`${cur.key}-${i}`" v-model="answers[cur.key][i]" class="m-input" :placeholder="`第 ${i + 1} 样`" maxlength="40" @keydown.enter="filled === cur.n && next()" />
      </div>
      <button type="button" class="m-btn block mt-3" :disabled="filled < cur.n" @click="next">{{ step < 4 ? '下一个' : '点完了' }}</button>
    </div>

    <template v-if="store.data.senses.length">
      <div class="m-section">点过的 <small>{{ store.data.senses.length }} 次</small></div>
      <div v-for="e in store.data.senses.slice(0, 8)" :key="e.id" class="m-box text-[13.5px] leading-relaxed">
        <div class="m-meta mb-1">{{ timeLabel(e.at) }}</div>
        <div v-for="s in STEPS" :key="s.key" class="m-row"><span :class="s.icon" :style="{ color: s.color }" />{{ e[s.key].join('、') }}</div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.dots {
  display: flex;
  justify-content: center;
  gap: 8px;
}
.dot {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 2.5px solid #3a2f28;
  color: #3a2f28;
  font-size: 18px;
}
</style>
