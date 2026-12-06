<script setup lang="ts">
import { MIND_CATEGORIES, MIND_TOOLS, MOODS, mindMoodOf, routineStreak, shiftDate, weekdayOf, type MoodKey } from '@app/shared';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import MindArt from '@/components/mind/MindArt.vue';
import MindTop from '@/components/mind/MindTop.vue';
import MoodSheet from '@/components/mind/MoodSheet.vue';
import '@/components/mind/mind.css';
import { counselorOf, lastTalkLine } from '@/services/mind';
import { useMindStore } from '@/stores/mind';
import { usePersonaStore } from '@/stores/personas';

/**
 * 心理模块的首页（设计文档 §9.20）：今天的心情、找Ta聊（AI 心理咨询）、每日例行、三个分类、全部工具、心情月历。
 * 从"一起做点什么"的格子、聊天的＋面板进来，地址带 ?with=角色 id：找Ta聊聊的换成这个角色。
 */
const route = useRoute();
const router = useRouter();
const mind = useMindStore();
onMounted(async () => {
  await mind.hydrate();
  const id = route.query.with;
  if (typeof id === 'string' && id) mind.setCounselor(id);
});
const data = computed(() => mind.state.data);
const today = computed(() => mind.today);

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const greeting = computed(() => {
  const h = new Date().getHours();
  const name = usePersonaStore().defaultPersona.name;
  const part = h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
  return name ? `${part}，${name}` : part;
});
const dateLine = computed(() => `${Number(today.value.slice(5, 7))}月${Number(today.value.slice(8, 10))}日 · ${WEEK[weekdayOf(today.value)]}`);

// —— 心情打卡 ——
const sheet = ref(false);
const picked = ref<MoodKey | null>(null);
function pickMood(m: MoodKey | null) {
  picked.value = m;
  sheet.value = true;
}
const todayMood = computed(() => mind.todayMood);

// —— 找Ta聊 ——
const counselor = computed(() => counselorOf());
const talkLine = computed(() => (counselor.value ? lastTalkLine(counselor.value.id) : ''));

// —— 每日例行 ——
const routine = computed(() => data.value?.routine ?? []);
const doneCount = computed(() => routine.value.filter((t) => mind.usedToday(t)).length);
const streak = computed(() => (data.value ? routineStreak(data.value, today.value) : 0));

// —— 心情月历（这个月，每天最后一次打卡的心情） ——
const month = computed(() => {
  const first = `${today.value.slice(0, 8)}01`;
  const lead = (weekdayOf(first) + 6) % 7;
  const cells: ({ date: string; day: number; color: string | null } | null)[] = Array.from({ length: lead }, () => null);
  for (let d = first; d.slice(0, 7) === first.slice(0, 7); d = shiftDate(d, 1)) {
    const last = data.value?.moods.filter((m) => m.date === d).at(-1);
    cells.push({ date: d, day: Number(d.slice(8, 10)), color: last ? (mindMoodOf(last.mood)?.color ?? null) : null });
  }
  return cells;
});
const monthLabel = computed(() => `${Number(today.value.slice(5, 7))}月`);
const monthCount = computed(() => month.value.filter((c) => c?.color).length);
</script>

<template>
  <div class="mind" data-page="mind">
    <MindTop fallback="/" />
    <div class="mind-scroll">
      <!-- 问候 -->
      <div class="flex items-end justify-between px-1">
        <div>
          <div class="text-[14px] font-700 text-[var(--m-ink-3)]">{{ dateLine }}</div>
          <div class="text-[26px] font-800 mt-1 leading-tight">{{ greeting }}</div>
        </div>
        <MindArt name="sit-cat" :size="78" class="-mb-2" />
      </div>

      <!-- 今天的心情 -->
      <section class="mind-card paper mt-4">
        <template v-if="todayMood">
          <div class="mind-row">
            <MindArt :mood="todayMood.mood" :size="58" />
            <div class="flex-1 min-w-0">
              <div class="text-[17px] font-800">今天：{{ mindMoodOf(todayMood.mood)?.label }}</div>
              <div class="mind-muted truncate">{{ todayMood.feelings.join('、') || todayMood.note || '记下了' }}</div>
            </div>
            <button class="mind-btn soft small" @click="pickMood(null)">再记一次</button>
          </div>
        </template>
        <template v-else>
          <div class="text-[18px] font-800 mb-3">今天心情怎么样？</div>
          <div class="grid grid-cols-5 gap-1">
            <button v-for="m in MOODS" :key="m.key" class="flex flex-col items-center gap-1 mind-tap" @click="pickMood(m.key)">
              <MindArt :mood="m.key" :size="52" />
              <span class="text-[12.5px] font-700 text-[var(--m-ink-2)]">{{ m.label }}</span>
            </button>
          </div>
        </template>
      </section>

      <!-- AI 心理咨询 -->
      <section class="mind-card talk-card mind-tap mt-3.5" role="button" tabindex="0" @click="router.push('/mind/talk')">
        <div class="relative shrink-0">
          <Avatar v-if="counselor" :character="counselor" :size="56" />
          <MindArt v-else name="talk" :size="56" />
        </div>
        <div class="flex-1 min-w-0">
          <div class="text-[18px] font-800">找{{ counselor?.name ?? 'Ta' }}聊聊</div>
          <div class="mind-muted line-clamp-2">{{ talkLine || `${counselor?.name ?? 'Ta'}看过你在这里记下的每一笔。` }}</div>
        </div>
        <span class="i-lucide-chevron-right text-[22px] text-[var(--m-ink-3)]" />
      </section>

      <!-- 每日例行 -->
      <div class="mind-h">
        每日例行
        <span v-if="routine.length" class="mind-h-side">今天 {{ doneCount }}/{{ routine.length }}{{ streak ? ` · 连着全做完 ${streak} 天` : '' }}</span>
      </div>
      <section v-if="routine.length" class="mind-card routine">
        <button v-for="t in routine" :key="t" class="routine-row mind-tap" @click="router.push(`/mind/t/${t}`)">
          <span class="routine-art"><MindArt :name="MIND_TOOLS[t].art" :size="40" /></span>
          <span class="flex-1 min-w-0 text-left text-[16px] font-700 truncate">{{ MIND_TOOLS[t].name }}</span>
          <span class="check" :class="{ on: mind.usedToday(t) }"><span v-if="mind.usedToday(t)" class="i-lucide-check text-[16px]" /></span>
        </button>
      </section>
      <section v-else class="mind-card">
        <div class="mind-card-desc mt-0">在下面的分类里点卡片右上角的「添加」，每天要做的就排在这里，做完自己打勾。</div>
      </section>

      <!-- 三个分类 -->
      <div class="mind-h">按情况挑</div>
      <button v-for="c in MIND_CATEGORIES" :key="c.id" class="mind-card cat-card mind-tap" @click="router.push(`/mind/c/${c.id}`)">
        <div class="flex-1 min-w-0 text-left">
          <div class="mind-card-title">{{ c.name }}</div>
          <div class="mind-card-desc">{{ c.desc }}</div>
        </div>
        <MindArt :name="c.art" :size="86" />
      </button>

      <!-- 全部工具 -->
      <div class="mind-h">全部工具</div>
      <div class="grid grid-cols-3 gap-2.5">
        <button v-for="t in Object.values(MIND_TOOLS)" :key="t.id" class="tile mind-tap" @click="router.push(`/mind/t/${t.id}`)">
          <MindArt :name="t.art" :size="54" />
          <span>{{ t.name }}</span>
        </button>
      </div>

      <!-- 心情月历 -->
      <div class="mind-h">{{ monthLabel }}的心情<span class="mind-h-side">记了 {{ monthCount }} 天</span></div>
      <section class="mind-card">
        <div class="grid grid-cols-7 gap-y-2 text-center">
          <span v-for="w in ['一', '二', '三', '四', '五', '六', '日']" :key="w" class="text-[12px] font-700 text-[var(--m-ink-3)]">{{ w }}</span>
          <template v-for="(c, i) in month" :key="i">
            <span v-if="!c" />
            <span v-else class="day" :class="{ today: c.date === today }" :style="c.color ? { background: c.color } : undefined">{{ c.day }}</span>
          </template>
        </div>
        <div class="flex flex-wrap gap-x-3 gap-y-1 mt-4 justify-center">
          <span v-for="m in MOODS" :key="m.key" class="inline-flex items-center gap-1 text-[12px] text-[var(--m-ink-2)]"><i class="legend" :style="{ background: m.color }" />{{ m.label }}</span>
        </div>
      </section>
    </div>

    <MoodSheet v-model:open="sheet" :mood="picked" />
  </div>
</template>

<style scoped>
.talk-card {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  background: #fbe7c4;
  cursor: pointer;
}
.routine {
  padding: 6px 14px;
}
.routine-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 2px;
}
.routine-row + .routine-row {
  border-top: 2px dashed var(--m-line);
}
.routine-art {
  width: 52px;
  height: 52px;
  border-radius: 18px;
  background: var(--m-paper);
  display: flex;
  align-items: center;
  justify-content: center;
}
.check {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 2.5px solid var(--m-line);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.check.on {
  background: var(--m-green);
  border-color: var(--m-green);
}
.cat-card {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 22px 18px 22px 22px;
}
.tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 14px 4px 12px;
  border-radius: 22px;
  background: var(--m-card);
  font-size: 13.5px;
  font-weight: 700;
}
.day {
  justify-self: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 700;
  color: var(--m-ink-2);
  background: var(--m-paper);
}
.day.today {
  box-shadow: 0 0 0 2.5px var(--m-ink);
}
.legend {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
</style>
