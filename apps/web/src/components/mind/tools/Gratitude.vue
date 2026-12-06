<script setup lang="ts">
import type { GratitudeNote } from '@app/shared';
import { computed, ref, useId } from 'vue';
import MindSheet from '../MindSheet.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel } from '../util';
import { useMindStore } from '@/stores/mind';

/**
 * 感恩罐：写一张纸条投进罐子（盖子掀开，纸条从瓶口落进去，盖子再合上），罐子一点点满；"摸一张"抽一张出来看。
 * 画法：先画罐子里面，纸条裁在罐子里（和瓶口上方那一截），玻璃的轮廓和高光最后盖上去，纸条碰到罐壁就藏在玻璃后面。
 */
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
  setTimeout(() => (dropping.value = null), 1500);
}

/**
 * 罐子里的纸条：从底往上一层层码，单数层错开半格（像砌砖），一层 6 张、5 张交替；
 * 每张的歪斜、挪动和形状由它自己的 id 算出来（每次打开都一样，颜色和形状也打散，不会排成一列一列）。
 */
const MAX = 70;
function hash(str: string, k: number) {
  let h = 2166136261 ^ k;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
const notes = computed(() => {
  const list = data.value.gratitude.slice(-MAX);
  let row = 0;
  let col = 0;
  return list.map((g) => {
    const wide = row % 2 === 0;
    const x = (wide ? 54 : 63) + col * 18.4 + hash(g.id, 1) * 6 - 3;
    const y = 218 - row * 13 - hash(g.id, 2) * 5;
    col += 1;
    if (col >= (wide ? 6 : 5)) {
      col = 0;
      row += 1;
    }
    return { g, x, y, r: hash(g.id, 3) * 50 - 25, shape: Math.floor(hash(g.id, 4) * 3) };
  });
});

const picked = ref<GratitudeNote | null>(null);
const pickOpen = computed({ get: () => !!picked.value, set: (v) => !v && (picked.value = null) });
function pick() {
  const all = data.value.gratitude;
  if (all.length) picked.value = all[Math.floor(Math.random() * all.length)]!;
}
/** 罐身（瓶口开着，没有封口那条线） */
const JAR = 'M62 42 Q40 54 40 80 V214 Q40 232 60 232 H140 Q160 232 160 214 V80 Q160 54 138 42';
/** 纸条能出现的地方：罐子里面，加上瓶口正上方一截（纸条从这里落进去） */
const inside = `gj-${useId()}`;
const recent = computed(() => [...data.value.gratitude].reverse().slice(0, 40));
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center">
      <svg viewBox="0 0 200 250" class="jar" stroke="#2b2a26" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round" @click="pick">
        <defs>
          <clipPath :id="inside"><path :d="`${JAR} V-20 H62Z`" /></clipPath>
        </defs>
        <path :d="`${JAR}Z`" fill="#eef8fb" stroke="none" />
        <g :clip-path="`url(#${inside})`">
          <g
            v-for="n in notes"
            :key="n.g.id"
            :class="{ fall: dropping === n.g.id }"
            :style="{ transformOrigin: `${n.x}px ${n.y}px`, '--dx': `${100 - n.x}px`, '--dy': `${-6 - n.y}px` }"
          >
            <g :transform="`translate(${n.x} ${n.y}) rotate(${n.r})`">
              <rect v-if="n.shape === 0" x="-8" y="-6" width="16" height="12" rx="2" :fill="n.g.color" stroke-width="2" />
              <path v-else-if="n.shape === 1" d="M0 -7 L8 6 H-8Z" :fill="n.g.color" stroke-width="2" />
              <path v-else d="M0 6 Q-9 -1 -5 -6 Q-1 -8 0 -3 Q1 -8 5 -6 Q9 -1 0 6Z" :fill="n.g.color" stroke-width="2" />
            </g>
          </g>
        </g>
        <!-- 玻璃：轮廓和高光盖在纸条上面 -->
        <path :d="JAR" fill="none" />
        <path d="M52 92 Q52 70 66 60" fill="none" stroke="#fffdf7" stroke-width="5" opacity="0.85" />
        <!-- 盖子：投纸条时掀到右上方，纸条落完再盖回来 -->
        <rect x="58" y="22" width="84" height="20" rx="6" fill="#dff0f7" class="lid" :class="{ open: !!dropping }" />
      </svg>
      <div class="text-[18px] font-800">罐子里有 {{ data.gratitude.length }} 张纸条</div>
      <div class="mind-muted">{{ todayCount ? `今天投了 ${todayCount} 张` : '今天还空着' }} · 点罐子摸一张</div>
    </section>

    <label class="mind-label">今天值得记住的好事</label>
    <textarea v-model="text" class="mind-field" rows="3" maxlength="200" placeholder="谁帮了你、吃到什么、做成了什么" />
    <button class="mind-btn block mt-3" :disabled="!text.trim()" @click="drop"><span class="i-lucide-mail" />投进罐子</button>

    <div class="mind-h">写过的纸条</div>
    <div v-if="!recent.length" class="mind-empty">第一张纸条还等着你写。</div>
    <section v-for="g in recent" :key="g.id" class="slip" :style="{ background: g.color }">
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
  overflow: visible;
}
.lid {
  transform-origin: 100px 32px;
  transition: transform 0.3s ease;
}
.lid.open {
  transform: translate(66px, -12px) rotate(20deg);
}
/* 盖子先掀开（0.3 秒），纸条再从瓶口正上方落到自己的位置 */
.fall {
  animation: note-fall 1s 0.3s cubic-bezier(0.3, 0.6, 0.4, 1) both;
}
@keyframes note-fall {
  from {
    transform: translate(var(--dx), var(--dy)) rotate(-40deg);
    opacity: 0;
  }
  15% {
    opacity: 1;
  }
}
.slip {
  padding: 14px 18px;
  border-radius: 6px 22px 22px 22px;
  border: 2.5px solid var(--m-ink);
}
.slip + .slip {
  margin-top: 10px;
}
.picked {
  padding: 26px 22px;
  border-radius: 8px 26px 26px 26px;
  border: 3px solid var(--m-ink);
  transform: rotate(-1.5deg);
}
</style>
