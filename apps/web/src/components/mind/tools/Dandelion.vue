<script setup lang="ts">
import { DANDELION_SEEDS, proudStreak, type ProudMoment } from '@app/shared';
import { computed, onBeforeUnmount, ref } from 'vue';
import { dandelionHead } from '../art';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel, shortDay } from '../util';
import { useMindStore } from '@/stores/mind';

/**
 * 自豪的蒲公英：每写一件让你骄傲的事，花上就长出一颗带绒毛的种子，黄花跟着一点点收拢；
 * 攒满 12 颗是一整个白绒球，点"吹一口"，种子一颗颗飘走，原地再开一朵新的黄花。点一颗种子看它是哪件事。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const seeds = computed(() => mind.seeds);
const full = computed(() => seeds.value.length >= DANDELION_SEEDS);
const streak = computed(() => proudStreak(data.value, mind.today));
const todayCount = computed(() => data.value.proud.filter((p) => p.date === mind.today).length);

// —— 花上的种子 ——
const C = { x: 120, y: 118 };
/** 种子长出来的顺序：先顶上，再左右两边往下 */
const ORDER = [0, 11, 1, 10, 2, 9, 3, 8, 4, 7, 5, 6];
function hash(str: string, k: number) {
  let h = 2166136261 ^ k;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
const FAN = Array.from({ length: 9 }, (_, i) => {
  const t = ((i - 4) * 20 * Math.PI) / 180;
  return { x: Math.sin(t) * 18, y: -Math.cos(t) * 18 };
});
const placed = computed(() =>
  seeds.value.map((p, i) => ({
    p,
    angle: ORDER[i % ORDER.length]! * 30 + (hash(p.id, 1) * 8 - 4),
    // 吹散时往右上方飘：各飘各的方向、各晚一点起飞
    style: {
      '--dx': `${70 + hash(p.id, 2) * 150}px`,
      '--dy': `${-110 - hash(p.id, 3) * 170}px`,
      '--rot': `${hash(p.id, 4) * 120 - 60}deg`,
      '--delay': `${i * 0.08 + hash(p.id, 5) * 0.3}s`,
    },
  })),
);
const headR = computed(() => 30 - seeds.value.length * 1.4);
const head = computed(() => dandelionHead(C.x, C.y, headR.value));

// —— 种一颗 ——
const text = ref('');
const growing = ref<string | null>(null);
function plant() {
  if (!mind.addProud(text.value)) return;
  text.value = '';
  growing.value = data.value.proud.at(-1)?.id ?? null;
  setTimeout(() => (growing.value = null), 900);
}

// —— 吹一口 ——
const blowing = ref(false);
const fresh = ref(false);
let blowTimer: ReturnType<typeof setTimeout> | undefined;
function blow() {
  if (!full.value || blowing.value) return;
  picked.value = null;
  blowing.value = true;
  navigator.vibrate?.(30);
  blowTimer = setTimeout(() => {
    mind.blowDandelion();
    blowing.value = false;
    fresh.value = true;
    setTimeout(() => (fresh.value = false), 900);
  }, 3000);
}
onBeforeUnmount(() => {
  if (blowing.value) {
    clearTimeout(blowTimer);
    mind.blowDandelion();
  }
});

// —— 点一颗看 ——
const picked = ref<ProudMoment | null>(null);
function pick(p: ProudMoment) {
  if (blowing.value) return;
  picked.value = picked.value?.id === p.id ? null : p;
}
function drop(p: ProudMoment) {
  mind.dropProud(p.id);
  picked.value = null;
}

/** 写过的：这一朵在最上面，吹散过的按朵分开，新的在前 */
const groups = computed(() => {
  const byBlow = new Map<number, ProudMoment[]>();
  for (const p of data.value.proud) {
    if (!p.blownAt) continue;
    const list = byBlow.get(p.blownAt) ?? [];
    list.push(p);
    byBlow.set(p.blownAt, list);
  }
  const past = [...byBlow.entries()].sort((a, b) => a[0] - b[0]).map(([at, list], i) => ({ key: String(at), title: `第 ${i + 1} 朵`, side: `${shortDay(mind.dayOf(at))}吹散`, list: [...list].reverse() }));
  const out = past.reverse();
  if (seeds.value.length) out.unshift({ key: 'now', title: '这一朵', side: `${seeds.value.length}/${DANDELION_SEEDS}`, list: [...seeds.value].reverse() });
  return out;
});
const blownCount = computed(() => new Set(data.value.proud.filter((p) => p.blownAt).map((p) => p.blownAt)).size);
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center">
      <svg viewBox="0 0 240 300" class="flower" :class="{ sway: blowing }" stroke="#2b2a26" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
        <path d="M120 128 Q110 212 122 292" stroke-width="8" fill="none" />
        <path d="M120 128 Q110 212 122 292" stroke="#6fbf5a" stroke-width="3.6" fill="none" />
        <g transform="translate(0 72) scale(2)" stroke-width="1.3">
          <path d="M60 110 Q50 106 44 98 L49 97 Q42 92 39 85 L45 86 Q39 79 38 71 Q50 78 54 88 Q58 98 60 110Z" fill="#6fbf5a" />
          <path d="M62 110 Q72 106 78 98 L73 97 Q80 92 83 85 L77 86 Q83 79 84 71 Q72 78 68 88 Q64 98 62 110Z" fill="#6fbf5a" />
        </g>
        <circle v-if="seeds.length" :cx="C.x" :cy="C.y" :r="34 + seeds.length * 4.4" fill="#fffdf7" stroke="none" opacity="0.85" />
        <g v-for="s in placed" :key="s.p.id" :class="{ fly: blowing, grow: growing === s.p.id }" :style="s.style">
          <g :transform="`rotate(${s.angle} ${C.x} ${C.y})`" class="seed" :class="{ on: picked?.id === s.p.id }" @click="pick(s.p)">
            <path :d="`M${C.x} ${C.y - 12} V${C.y - 60}`" stroke-width="2" fill="none" />
            <ellipse :cx="C.x" :cy="C.y - 22" rx="2.8" ry="5.4" fill="#c98a4e" stroke-width="1.6" />
            <g :transform="`translate(${C.x} ${C.y - 60})`">
              <path v-for="(f, i) in FAN" :key="i" :d="`M0 0 L${f.x.toFixed(1)} ${f.y.toFixed(1)}`" stroke-width="1.5" fill="none" />
              <circle v-for="(f, i) in FAN" :key="`d${i}`" :cx="f.x" :cy="f.y" r="2" fill="#fffdf7" stroke-width="1.3" />
              <circle r="20" fill="transparent" stroke="none" class="hit" />
            </g>
          </g>
        </g>
        <g v-if="full" class="seedhead">
          <circle :cx="C.x" :cy="C.y" r="13" fill="#d9b77a" />
          <circle v-for="k in 6" :key="k" :cx="C.x + 6 * Math.cos(k)" :cy="C.y + 6 * Math.sin(k)" r="1.6" fill="#a8794a" stroke="none" />
        </g>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <g v-else :class="{ fresh }" class="head" v-html="head" />
      </svg>

      <div v-if="picked" class="bubble">
        <div class="text-[16px] font-700 leading-relaxed">{{ picked.text }}</div>
        <div class="mind-muted mt-1">{{ dayLabel(picked.date, mind.today) }}</div>
        <div class="flex gap-2 justify-center mt-3 flex-wrap">
          <ShareToHer tool="dandelion" :text="`我骄傲的一件事：${picked.text}`" />
          <button class="mind-btn soft small" @click="drop(picked)">拿掉这颗</button>
        </div>
      </div>
      <template v-else>
        <div class="text-[18px] font-800">{{ blowing ? '飞走啦' : full ? '攒满一整朵了' : `这一朵攒了 ${seeds.length} / ${DANDELION_SEEDS} 颗` }}</div>
        <div class="mind-muted mt-1">
          {{ streak ? `连着写了 ${streak} 天` : '每天种一颗' }}{{ blownCount ? ` · 吹散过 ${blownCount} 朵` : '' }}{{ seeds.length && !full ? ' · 点种子看是哪件事' : '' }}
        </div>
        <button v-if="full" class="mind-btn mt-4" :disabled="blowing" @click="blow"><span class="i-lucide-wind" />吹一口</button>
      </template>
    </section>

    <label class="mind-label">今天让你骄傲的一件事{{ todayCount ? `（今天种了 ${todayCount} 颗）` : '' }}</label>
    <textarea v-model="text" class="mind-field" rows="3" maxlength="200" :disabled="full" :placeholder="full ? '这一朵满了，吹散它再种下一颗' : '做成了什么、扛住了什么、比昨天多走了哪一步'" />
    <button class="mind-btn block mt-3" :disabled="!text.trim() || full" @click="plant"><span class="i-lucide-sprout" />种上一颗</button>

    <template v-for="g in groups" :key="g.key">
      <div class="mind-h">{{ g.title }}<span class="mind-h-side">{{ g.side }}</span></div>
      <section class="mind-card list">
        <div v-for="p in g.list" :key="p.id" class="item">
          <span class="i-lucide-sparkle text-[15px] text-[#e0a72a] shrink-0 mt-1" />
          <span class="flex-1 min-w-0 text-[15px] leading-relaxed">{{ p.text }}</span>
          <span class="mind-muted shrink-0">{{ shortDay(p.date) }}</span>
        </div>
      </section>
    </template>
    <div v-if="!groups.length" class="mind-empty">第一颗种子等着你种。</div>
  </div>
</template>

<style scoped>
.flower {
  display: block;
  width: 200px;
  margin: 0 auto;
  overflow: visible;
}
.flower.sway {
  animation: sway 1.4s ease-in-out;
  transform-origin: 50% 97%;
}
@keyframes sway {
  25% {
    transform: rotate(5deg);
  }
  60% {
    transform: rotate(-2deg);
  }
}
.seed {
  cursor: pointer;
}
.seed.on {
  stroke: #e0626a;
}
.hit {
  pointer-events: all;
}
.fly {
  transform-box: fill-box;
  transform-origin: 50% 50%;
  animation: seed-fly 2.6s var(--delay) cubic-bezier(0.35, 0.1, 0.5, 1) forwards;
}
@keyframes seed-fly {
  to {
    transform: translate(var(--dx), var(--dy)) rotate(var(--rot));
    opacity: 0;
  }
}
.grow {
  animation: seed-grow 0.8s var(--ease) both;
  transform-box: view-box;
  transform-origin: 120px 118px;
}
@keyframes seed-grow {
  from {
    transform: scale(0.2);
    opacity: 0;
  }
}
.head {
  transition: transform 0.4s var(--ease);
}
.head.fresh {
  animation: head-in 0.8s var(--ease) both;
  transform-box: view-box;
  transform-origin: 120px 118px;
}
@keyframes head-in {
  from {
    transform: scale(0.2);
  }
}
.bubble {
  margin: 4px 6px 0;
  padding: 14px 16px;
  border-radius: 20px;
  background: #fbf3d6;
  border: 2.5px solid var(--m-ink);
}
.list {
  padding: 6px 16px;
}
.item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
}
.item + .item {
  border-top: 2px dashed var(--m-line);
}
</style>
