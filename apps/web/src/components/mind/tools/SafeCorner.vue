<script setup lang="ts">
import { SAFE_CORNER_STEPS } from '@app/shared';
import { computed, onBeforeUnmount, ref } from 'vue';
import MindArt from '../MindArt.vue';
import ShareToHer from '../ShareToHer.vue';
import { ambience, type NoiseMix } from '@/services/ambience';
import { useMindStore } from '@/stores/mind';

/**
 * 安心角落：跟着七个问题，一步步写出一个让你安心的地方（在哪、看见、听见、闻到、身体、谁在、那句话），写成一张明信片。
 * "去待一会儿"：整屏只剩这个地方，一句一句慢慢浮出来，底下垫着雨声或炉火。
 */
const mind = useMindStore();
const corner = computed(() => mind.state.data!.safeCorner);
const mode = ref<'card' | 'edit' | 'stay'>(corner.value ? 'card' : 'edit');
const step = ref(0);
const answers = ref<Record<string, string>>({ ...(corner.value?.answers ?? {}) });
const cur = computed(() => SAFE_CORNER_STEPS[step.value]!);

function edit() {
  answers.value = { ...(corner.value?.answers ?? {}) };
  step.value = 0;
  mode.value = 'edit';
}
function next() {
  if (step.value < SAFE_CORNER_STEPS.length - 1) step.value += 1;
  else {
    mind.saveSafeCorner(answers.value);
    mode.value = 'card';
  }
}

// —— 去待一会儿 ——
const shown = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;
const sound = ref<'rain' | 'fire' | 'waves'>('rain');
const MIX: Record<'rain' | 'fire' | 'waves', NoiseMix> = {
  rain: { rain: 50, fire: 0, waves: 0, fan: 0 },
  fire: { rain: 0, fire: 55, waves: 0, fan: 0 },
  waves: { rain: 0, fire: 0, waves: 55, fan: 0 },
};
const lines = computed(() => SAFE_CORNER_STEPS.map((s) => corner.value?.answers[s.key]?.trim() ?? '').filter(Boolean));
function stay() {
  mode.value = 'stay';
  shown.value = 1;
  void ambience.start(MIX[sound.value]);
  clearInterval(timer);
  timer = setInterval(() => {
    if (shown.value < lines.value.length) shown.value += 1;
    else clearInterval(timer);
  }, 6000);
  mind.markUsed('safe-corner');
}
function leave() {
  clearInterval(timer);
  ambience.stop();
  mode.value = 'card';
}
onBeforeUnmount(() => {
  clearInterval(timer);
  if (mode.value === 'stay') ambience.stop();
});
const shareText = computed(() => SAFE_CORNER_STEPS.map((s) => (corner.value?.answers[s.key] ? `${s.label}：${corner.value.answers[s.key]}` : '')).filter(Boolean).join('\n'));
</script>

<template>
  <div class="mind-scroll">
    <!-- 一步步写 -->
    <template v-if="mode === 'edit'">
      <div class="steps">
        <span v-for="(s, i) in SAFE_CORNER_STEPS" :key="s.key" class="st" :class="{ on: i <= step }" />
      </div>
      <section class="mind-card paper">
        <MindArt name="corner-cat" :size="80" class="float-right -mt-2 -mr-1" />
        <div class="text-[13px] font-800 text-[var(--m-ink-3)]">{{ step + 1 }} / {{ SAFE_CORNER_STEPS.length }}</div>
        <div class="text-[23px] font-800 mt-1">{{ cur.label }}</div>
        <div class="mind-muted mt-1">{{ cur.hint }}</div>
      </section>
      <textarea v-model="answers[cur.key]" class="mind-field mt-4" rows="5" maxlength="300" :placeholder="cur.hint" />
      <div class="flex gap-2 mt-4">
        <button v-if="step > 0" class="mind-btn soft" @click="step -= 1">上一步</button>
        <button class="mind-btn flex-1" :disabled="step === 0 && !answers.place?.trim()" @click="next">{{ step < SAFE_CORNER_STEPS.length - 1 ? '下一步' : '做好了' }}</button>
      </div>
    </template>

    <!-- 明信片 -->
    <template v-else-if="mode === 'card' && corner">
      <section class="postcard">
        <div class="stamp"><MindArt name="corner-cat" :size="58" /></div>
        <div class="text-[13px] font-800 text-[var(--m-ink-3)]">我的安心角落</div>
        <div class="text-[24px] font-800 mt-1 pr-16">{{ corner.answers.place }}</div>
        <template v-for="s in SAFE_CORNER_STEPS.slice(1)" :key="s.key">
          <div v-if="corner.answers[s.key]?.trim()" class="mt-3">
            <div class="text-[12.5px] font-800 text-[var(--m-ink-3)]">{{ s.label }}</div>
            <div class="pc-text" :class="{ words: s.key === 'words' }">{{ corner.answers[s.key] }}</div>
          </div>
        </template>
      </section>
      <label class="mind-label">底下垫点声音</label>
      <div class="mind-chips">
        <button class="mind-chip" :class="{ on: sound === 'rain' }" @click="sound = 'rain'">雨声</button>
        <button class="mind-chip" :class="{ on: sound === 'fire' }" @click="sound = 'fire'">炉火</button>
        <button class="mind-chip" :class="{ on: sound === 'waves' }" @click="sound = 'waves'">海浪</button>
      </div>
      <button class="mind-btn block mt-4" @click="stay"><span class="i-lucide-door-open" />去待一会儿</button>
      <div class="flex gap-2 mt-3">
        <button class="mind-btn soft flex-1" @click="edit">改一改</button>
        <ShareToHer tool="safe-corner" :text="shareText" />
      </div>
    </template>

    <!-- 待一会儿 -->
    <div v-else-if="mode === 'stay'" class="stay" @click="shown = Math.min(lines.length, shown + 1)">
      <MindArt name="corner-cat" :size="110" class="mx-auto breathe" />
      <div class="stay-lines">
        <p v-for="(l, i) in lines.slice(0, shown)" :key="i" class="stay-line" :class="{ last: i === lines.length - 1 }">{{ l }}</p>
      </div>
      <div class="mind-muted text-center mt-6">点一下看下一句 · 想待多久待多久</div>
      <button class="mind-btn soft block mt-4" @click.stop="leave">回来</button>
    </div>
  </div>
</template>

<style scoped>
.steps {
  display: flex;
  gap: 6px;
  margin-bottom: 14px;
}
.st {
  flex: 1;
  height: 6px;
  border-radius: 99px;
  background: var(--m-line);
}
.st.on {
  background: var(--m-green);
}
.postcard {
  position: relative;
  padding: 24px 22px 26px;
  border-radius: 10px;
  background: var(--m-paper);
  border: 2.5px solid var(--m-ink);
  box-shadow: 6px 6px 0 var(--m-line);
  background-image: radial-gradient(circle at 92% 10%, #fbe7c4 0 40px, transparent 41px);
}
.stamp {
  position: absolute;
  top: 14px;
  right: 14px;
  padding: 6px;
  border: 2.5px dashed var(--m-ink-3);
  border-radius: 8px;
  background: #fbe7c4;
}
.pc-text {
  font-family: var(--font-serif);
  font-size: 16px;
  line-height: 1.7;
  white-space: pre-wrap;
}
.pc-text.words {
  font-size: 19px;
  font-weight: 700;
}
.stay {
  min-height: 70vh;
  padding: 30px 12px;
  border-radius: 32px;
  background: linear-gradient(180deg, #fbe7c4, #f8f6ee);
}
.breathe {
  animation: breathe 6s ease-in-out infinite;
}
@keyframes breathe {
  50% {
    transform: scale(1.06);
  }
}
.stay-lines {
  margin-top: 18px;
}
.stay-line {
  margin: 14px 0;
  text-align: center;
  font-family: var(--font-serif);
  font-size: 18px;
  line-height: 1.7;
  animation: line-in 2.2s ease both;
}
.stay-line.last {
  font-size: 21px;
  font-weight: 700;
}
@keyframes line-in {
  from {
    opacity: 0;
    transform: translateY(8px);
    filter: blur(3px);
  }
}
</style>
