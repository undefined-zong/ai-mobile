<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import MindArt from '../MindArt.vue';
import { mmss } from '../util';
import { ambience, type NoiseMix } from '@/services/ambience';
import { prepareChime, type Chime } from '@/services/chime';
import { useMindStore } from '@/stores/mind';

/**
 * 冥想：三分钟盯住一团火苗数呼吸，把注意力练稳。一句一句到点换（能用系统的声音念出来），火苗跟着呼吸明暗；底下可以垫雨声或炉火（本机合成的白噪音）。
 */
const mind = useMindStore();
const SCRIPT: { at: number; text: string }[] = [
  { at: 0, text: '坐直，两脚踩实地面，两手放在腿上。' },
  { at: 12, text: '目光落在火苗的尖上。' },
  { at: 24, text: '吸气四拍：一、二、三、四。' },
  { at: 34, text: '呼气六拍，把气全部送出去。' },
  { at: 46, text: '背挺直，肩膀往下沉，下巴收一点。' },
  { at: 62, text: '开始数呼吸：吸气数一，呼气数二，数到十。' },
  { at: 80, text: '数岔了，从一重来。' },
  { at: 104, text: '再数一轮，每一次呼气都比上一次长。' },
  { at: 122, text: '听清四周最远的一个声音，再听清最近的一个。' },
  { at: 140, text: '最后三次呼吸，一次比一次深。' },
  { at: 156, text: '握一下拳，再张开。' },
  { at: 168, text: '睁眼，站起来，去做接下来那件事。' },
];
const TOTAL = 180;

const running = ref(false);
const done = ref(false);
const elapsed = ref(0);
const voice = ref(typeof speechSynthesis !== 'undefined');
const canSpeak = typeof speechSynthesis !== 'undefined';
const sound = ref<'none' | 'rain' | 'fire'>('rain');
let timer: ReturnType<typeof setInterval> | undefined;
let startedAt = 0;
let spoken = -1;
let chime: Chime | null = null;

const lineIdx = computed(() => {
  let i = 0;
  for (let k = 0; k < SCRIPT.length; k++) if (SCRIPT[k]!.at <= elapsed.value) i = k;
  return i;
});
const line = computed(() => SCRIPT[lineIdx.value]!.text);

function speak(text: string) {
  if (!voice.value || !canSpeak) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'zh-CN';
  u.rate = 0.82;
  u.pitch = 1;
  speechSynthesis.speak(u);
}
const MIX: Record<'rain' | 'fire', NoiseMix> = {
  rain: { rain: 55, fire: 0, waves: 0, fan: 0 },
  fire: { rain: 0, fire: 60, waves: 0, fan: 0 },
};
function start() {
  chime?.dispose();
  chime = prepareChime();
  if (sound.value !== 'none') void ambience.start(MIX[sound.value]);
  running.value = true;
  done.value = false;
  elapsed.value = 0;
  spoken = -1;
  startedAt = Date.now();
  tick();
  timer = setInterval(tick, 250);
}
function tick() {
  elapsed.value = (Date.now() - startedAt) / 1000;
  if (lineIdx.value !== spoken) {
    spoken = lineIdx.value;
    speak(line.value);
  }
  if (elapsed.value >= TOTAL) finish();
}
function finish() {
  clearInterval(timer);
  running.value = false;
  done.value = true;
  elapsed.value = TOTAL;
  void ambience.fadeOut(4);
  chime?.ring(3);
  mind.addSession('meditate', TOTAL);
}
function stop() {
  clearInterval(timer);
  running.value = false;
  elapsed.value = 0;
  if (canSpeak) speechSynthesis.cancel();
  ambience.stop();
}
onBeforeUnmount(() => {
  clearInterval(timer);
  if (canSpeak) speechSynthesis.cancel();
  if (ambience.state.playing) ambience.stop();
  setTimeout(() => chime?.dispose(), 5000);
});
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center med">
      <div class="glow" :class="{ on: running }" />
      <MindArt name="flame" :size="150" class="mx-auto flame" :class="{ on: running }" />
      <div class="line">{{ done ? '三分钟，做完了。' : running ? line : '三分钟，盯住这团火苗数呼吸' }}</div>
      <div class="mind-muted mt-2">{{ running ? `还有 ${mmss(TOTAL - elapsed)}` : done ? '专注了整整三分钟。' : '戴上耳机效果更好' }}</div>
      <div class="flex justify-center gap-2 mt-5">
        <button v-if="running" class="mind-btn soft" @click="stop">停下</button>
        <button v-else class="mind-btn" @click="start">{{ done ? '再来一次' : '开始' }}</button>
      </div>
    </section>

    <template v-if="!running">
      <label class="mind-label">底下垫点声音</label>
      <div class="mind-chips">
        <button class="mind-chip" :class="{ on: sound === 'rain' }" @click="sound = 'rain'"><span class="i-lucide-cloud-rain" />雨声</button>
        <button class="mind-chip" :class="{ on: sound === 'fire' }" @click="sound = 'fire'"><span class="i-lucide-flame" />炉火</button>
        <button class="mind-chip" :class="{ on: sound === 'none' }" @click="sound = 'none'">安静</button>
      </div>
      <label v-if="canSpeak" class="flex items-center gap-2 mt-4 text-[15px] font-700">
        <input v-model="voice" type="checkbox" class="w-4.5 h-4.5" />把引导念出来（用手机自带的声音）
      </label>
    </template>

    <div class="mind-h">这三分钟</div>
    <section class="mind-card">
      <div v-for="(s, i) in SCRIPT" :key="s.at" class="step" :class="{ now: running && i === lineIdx, past: (running && i < lineIdx) || done }">
        <span class="t">{{ mmss(s.at) }}</span><span>{{ s.text }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.med {
  position: relative;
  overflow: hidden;
  padding-top: 30px;
  padding-bottom: 26px;
}
.glow {
  position: absolute;
  left: 50%;
  top: 90px;
  width: 260px;
  height: 260px;
  margin-left: -130px;
  margin-top: -130px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(95, 211, 181, 0.35), transparent 65%);
  opacity: 0;
  transition: opacity 1s;
}
.glow.on {
  opacity: 1;
  animation: glow 6s ease-in-out infinite;
}
@keyframes glow {
  50% {
    transform: scale(1.18);
  }
}
.flame {
  position: relative;
}
.flame.on {
  animation: flicker 3s ease-in-out infinite;
  transform-origin: 50% 90%;
}
@keyframes flicker {
  25% {
    transform: scale(1.03, 0.98) rotate(-1.5deg);
  }
  50% {
    transform: scale(0.98, 1.04);
  }
  75% {
    transform: scale(1.02, 0.99) rotate(1.5deg);
  }
}
.line {
  position: relative;
  min-height: 3.2em;
  margin-top: 14px;
  padding: 0 10px;
  font-size: 20px;
  font-weight: 800;
  line-height: 1.6;
}
.step {
  display: flex;
  gap: 12px;
  padding: 6px 0;
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--m-ink-2);
}
.step .t {
  flex-shrink: 0;
  width: 44px;
  font-family: var(--font-num);
  color: var(--m-ink-3);
}
.step.now {
  color: var(--m-ink);
  font-weight: 800;
}
.step.past {
  opacity: 0.45;
}
</style>
