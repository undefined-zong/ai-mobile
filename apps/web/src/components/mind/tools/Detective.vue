<script setup lang="ts">
import { mindClues, shiftDate } from '@app/shared';
import { computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import MindArt from '../MindArt.vue';
import ShareToHer from '../ShareToHer.vue';
import { counselorOf, detectiveShare } from '@/services/mind';
import { useMindStore } from '@/stores/mind';

/**
 * 思维侦探：翻你自己的记录找线索——做了哪些事的日子心情明显亮 / 暗，大浪多在什么时候、从哪来，封进匣子的烦恼后来怎样。
 * 本机直接算（mindClues）；"交给Ta破案"把线索和记录一起交给找Ta聊聊，Ta用自己的话说看出来的规律。
 */
const router = useRouter();
const mind = useMindStore();
const data = computed(() => mind.state.data!);
onMounted(() => mind.visitDetective());
const clues = computed(() => mindClues(data.value, mind.today));
const her = computed(() => counselorOf());
const ICON = { lift: 'i-lucide-sun', drag: 'i-lucide-cloud-drizzle', pattern: 'i-lucide-search' } as const;
const TINT = { lift: '#fbe7c4', drag: '#e2e6ee', pattern: '#e3f2e4' } as const;
const LABEL = { lift: '托起你的', drag: '往下拽的', pattern: '规律' } as const;

/** 最近 60 天里，各样记了多少天：线索靠这些 */
const evidence = computed(() => {
  const from = shiftDate(mind.today, -59);
  const days = (list: { date: string }[]) => new Set(list.filter((x) => x.date >= from).map((x) => x.date)).size;
  return [
    { label: '心情打卡', n: days(data.value.moods), to: '/mind' },
    { label: '抑郁日志', n: days(data.value.depression), to: '/mind/t/depression-log' },
    { label: '焦虑记录', n: days(data.value.anxiety), to: '/mind/t/anxiety-log' },
    { label: '散步', n: days(data.value.walks), to: '/mind/t/walk' },
  ];
});
const share = computed(() => detectiveShare().text);
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper mind-row">
      <MindArt name="lens" :size="88" />
      <div class="flex-1">
        <div class="text-[19px] font-800">案卷 · 最近 60 天</div>
        <div class="mind-muted mt-1">侦探把你的心情、日志、散步、习惯、焦虑记录摊开对比，找出哪些事、哪些时候让你变好。</div>
      </div>
    </section>

    <div class="grid grid-cols-4 gap-2 mt-3">
      <button v-for="e in evidence" :key="e.label" class="ev mind-tap" @click="router.push(e.to)">
        <span class="text-[22px] font-800" style="font-family: var(--font-num)">{{ e.n }}</span>
        <span>{{ e.label }}</span>
        <span class="text-[11px] text-[var(--m-ink-3)]">天</span>
      </button>
    </div>

    <div class="mind-h">找到的线索<span class="mind-h-side">{{ clues.length }} 条</span></div>
    <section v-if="!clues.length" class="mind-card">
      <div class="mind-card-desc mt-0">
        线索还少。连着一两周每天记心情、抑郁日志（勾上做了的事），焦虑起来时记一笔，侦探就能对比出规律：有做和没做的日子都要有记录，对比才出得来。
      </div>
    </section>
    <section v-for="c in clues" :key="c.title" class="clue" :style="{ background: TINT[c.kind] }">
      <div class="clue-tag"><span :class="ICON[c.kind]" />{{ LABEL[c.kind] }}</div>
      <div class="text-[17px] font-800 mt-2">{{ c.title }}</div>
      <div class="text-[14.5px] leading-relaxed mt-1 text-[var(--m-ink-2)]">{{ c.detail }}</div>
    </section>

    <section v-if="her" class="mind-card mt-5 text-center">
      <div class="text-[17px] font-800">交给{{ her.name }}破案</div>
      <div class="mind-muted mt-1">{{ her.name }}翻你的全部记录，说出看出来的规律、接下来要你做哪一件。</div>
      <ShareToHer tool="detective" :text="share" detective block class="mt-4">交给{{ her.name }}</ShareToHer>
    </section>
  </div>
</template>

<style scoped>
.ev {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 12px 2px 10px;
  border-radius: 20px;
  background: var(--m-card);
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.3;
}
.clue {
  padding: 18px 20px;
  border-radius: 24px;
  border: 2.5px solid var(--m-ink);
}
.clue + .clue {
  margin-top: 12px;
}
.clue-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: 99px;
  background: var(--m-paper);
  font-size: 12.5px;
  font-weight: 800;
}
</style>
