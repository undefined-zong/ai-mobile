<script setup lang="ts">
import type { GratitudeNote } from '@app/shared';
import { computed, ref } from 'vue';
import MindSheet from '../MindSheet.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel } from '../util';
import { useMindStore } from '@/stores/mind';

/** 感恩罐：写一张纸条投进罐子（纸条叠起来落进去），罐子一点点满；"摸一张"抽一张出来看 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const text = ref('');
const dropping = ref<string | null>(null);
const todayCount = computed(() => data.value.gratitude.filter((g) => g.date === mind.today).length);

function drop() {
  mind.addGratitude(text.value);
  text.value = '';
  const last = data.value.gratitude.at(-1);
  dropping.value = last?.id ?? null;
  setTimeout(() => (dropping.value = null), 1100);
}

/** 罐子里的纸条：按顺序从底往上堆，位置用编号算（每次打开都一样） */
const MAX = 70;
const notes = computed(() => {
  const list = data.value.gratitude.slice(-MAX);
  return list.map((g, i) => {
    const seed = (i * 9301 + 49297) % 233280;
    const rnd = (k: number) => ((seed * (k + 3)) % 997) / 997;
    const row = Math.floor(i / 6);
    const col = i % 6;
    return {
      g,
      x: 52 + col * 17 + rnd(1) * 10 - 5,
      y: 214 - row * 13 - rnd(2) * 6,
      r: rnd(3) * 70 - 35,
      shape: i % 3,
    };
  });
});

const picked = ref<GratitudeNote | null>(null);
const pickOpen = computed({ get: () => !!picked.value, set: (v) => !v && (picked.value = null) });
function pick() {
  const all = data.value.gratitude;
  if (all.length) picked.value = all[Math.floor(Math.random() * all.length)]!;
}
const recent = computed(() => [...data.value.gratitude].reverse().slice(0, 40));
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center">
      <svg viewBox="0 0 200 250" class="jar" stroke="#2b2a26" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round" @click="pick">
        <rect x="58" y="22" width="84" height="20" rx="6" fill="#dff0f7" />
        <path d="M62 42 Q40 54 40 80 V214 Q40 232 60 232 H140 Q160 232 160 214 V80 Q160 54 138 42Z" fill="#eef8fb" />
        <g v-for="n in notes" :key="n.g.id" :class="{ fall: dropping === n.g.id }" :style="{ transformOrigin: `${n.x}px ${n.y}px` }">
          <g :transform="`translate(${n.x} ${n.y}) rotate(${n.r})`">
            <rect v-if="n.shape === 0" x="-8" y="-6" width="16" height="12" rx="2" :fill="n.g.color" stroke-width="2" />
            <path v-else-if="n.shape === 1" d="M0 -7 L8 6 H-8Z" :fill="n.g.color" stroke-width="2" />
            <path v-else d="M0 6 Q-9 -1 -5 -6 Q-1 -8 0 -3 Q1 -8 5 -6 Q9 -1 0 6Z" :fill="n.g.color" stroke-width="2" />
          </g>
        </g>
        <path d="M52 92 Q52 70 66 60" fill="none" stroke="#fffdf7" stroke-width="5" />
      </svg>
      <div class="text-[18px] font-800">罐子里有 {{ data.gratitude.length }} 张纸条</div>
      <div class="mind-muted">{{ todayCount ? `今天投了 ${todayCount} 张` : '今天还空着' }} · 点罐子摸一张</div>
    </section>

    <label class="mind-label">今天值得记住的好事</label>
    <textarea v-model="text" class="mind-field" rows="3" maxlength="200" placeholder="谁帮了你、吃到什么、做成了什么" />
    <button class="mind-btn block mt-3" :disabled="!text.trim()" @click="drop"><span class="i-lucide-mail" />投进罐子</button>

    <div class="mind-h">写过的纸条</div>
    <div v-if="!recent.length" class="mind-empty">第一张纸条还等着你写。</div>
    <section v-for="g in recent" :key="g.id" class="note" :style="{ background: g.color }">
      <div class="text-[15.5px] leading-relaxed">{{ g.text }}</div>
      <div class="text-[12px] font-700 mt-1 opacity-60">{{ dayLabel(g.date, mind.today) }}</div>
    </section>

    <MindSheet v-model:open="pickOpen">
      <div v-if="picked" class="picked" :style="{ background: picked.color }">
        <div class="text-[19px] leading-relaxed font-700">{{ picked.text }}</div>
        <div class="text-[13px] font-700 mt-3 opacity-60">{{ dayLabel(picked.date, mind.today) }}</div>
      </div>
      <div class="flex gap-2 mt-4">
        <button class="mind-btn soft flex-1" @click="pick"><span class="i-lucide-shuffle" />再摸一张</button>
        <ShareToHer v-if="picked" tool="gratitude" :text="picked.text" />
      </div>
    </MindSheet>
  </div>
</template>

<style scoped>
.jar {
  width: 190px;
  margin: 0 auto;
  display: block;
  cursor: pointer;
}
.fall {
  animation: note-fall 1s cubic-bezier(0.3, 0.6, 0.4, 1) both;
}
@keyframes note-fall {
  from {
    transform: translateY(-200px) rotate(-40deg);
    opacity: 0;
  }
  20% {
    opacity: 1;
  }
}
.note {
  padding: 14px 18px;
  border-radius: 6px 22px 22px 22px;
  border: 2.5px solid var(--m-ink);
}
.note + .note {
  margin-top: 10px;
}
.picked {
  padding: 26px 22px;
  border-radius: 8px 26px 26px 26px;
  border: 3px solid var(--m-ink);
  transform: rotate(-1.5deg);
}
</style>
