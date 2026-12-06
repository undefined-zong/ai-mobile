<script setup lang="ts">
import { HABIT_LEVEL_UP_DAYS, habitStreak, type CareHabit } from '@app/shared';
import { showConfirmDialog } from 'vant';
import { computed, ref } from 'vue';
import MindArt from '../MindArt.vue';
import MindSheet from '../MindSheet.vue';
import { lastDays } from '../util';
import { useMindStore } from '@/stores/mind';

/**
 * 关爱习惯：每天照料自己的几件事，一件一档；连着做满 HABIT_LEVEL_UP_DAYS 天，往上加一档（要求只往上走）。
 * 自己能加、改、删习惯和每一档写什么。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const week = computed(() => lastDays(mind.today, 7));
const doneCount = computed(() => data.value.habits.filter((h) => mind.habitDone(h.id)).length);
const streak = (h: CareHabit) => habitStreak(data.value, h.id, mind.today);
const pop = ref<string | null>(null);
function toggle(h: CareHabit) {
  const was = mind.habitDone(h.id);
  mind.toggleHabit(h.id);
  if (!was) {
    pop.value = h.id;
    setTimeout(() => pop.value === h.id && (pop.value = null), 600);
  }
}

// —— 加 / 改 ——
const editing = ref<{ id?: string; name: string; icon: string; levels: string } | null>(null);
const sheet = computed({ get: () => !!editing.value, set: (v) => !v && (editing.value = null) });
const ICONS = ['i-lucide-glass-water', 'i-lucide-sparkles', 'i-lucide-soup', 'i-lucide-sun', 'i-lucide-moon', 'i-lucide-pill', 'i-lucide-bed', 'i-lucide-shirt', 'i-lucide-dumbbell', 'i-lucide-book-open', 'i-lucide-phone', 'i-lucide-heart'];
function edit(h?: CareHabit) {
  editing.value = h ? { id: h.id, name: h.name, icon: h.icon, levels: h.levels.join('\n') } : { name: '', icon: ICONS[0]!, levels: '' };
}
function save() {
  const e = editing.value;
  if (!e) return;
  mind.saveHabit({ id: e.id, name: e.name, icon: e.icon, levels: e.levels.split('\n') });
  editing.value = null;
}
async function remove() {
  const e = editing.value;
  if (!e?.id) return;
  const ok = await showConfirmDialog({ title: '删掉这个习惯？', message: `「${e.name}」打过的勾也一起不算了。`, confirmButtonText: '删掉' }).then(
    () => true,
    () => false,
  );
  if (!ok) return;
  mind.dropHabit(e.id);
  editing.value = null;
}
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper mind-row">
      <MindArt name="can" :size="82" />
      <div class="flex-1">
        <div class="text-[18px] font-800">今天照料了 {{ doneCount }}/{{ data.habits.length }} 件</div>
        <div class="mind-muted mt-1">每件连着做满 {{ HABIT_LEVEL_UP_DAYS }} 天，就往上加一档。</div>
      </div>
    </section>

    <div class="mind-h">今天<button class="mind-h-side" @click="edit()">＋ 加一个</button></div>
    <div v-if="!data.habits.length" class="mind-empty">
      还空着。
      <button class="mind-btn soft small mt-3" @click="mind.resetHabits()">放进默认的五个</button>
    </div>
    <section v-for="h in data.habits" :key="h.id" class="mind-card habit">
      <button class="hb-check" :class="{ on: mind.habitDone(h.id), pop: pop === h.id }" :aria-label="mind.habitDone(h.id) ? '取消打勾' : '打勾'" @click="toggle(h)">
        <span :class="mind.habitDone(h.id) ? 'i-lucide-check' : h.icon" class="text-[22px]" />
      </button>
      <div class="flex-1 min-w-0" @click="edit(h)">
        <div class="font-800 text-[16px]">{{ h.name }}<span class="lv">第 {{ h.level + 1 }} 档</span></div>
        <div class="text-[14.5px] mt-0.5">{{ h.levels[h.level] }}</div>
        <div class="flex gap-1 mt-2">
          <i v-for="d in week" :key="d" class="wd" :class="{ on: data.habitLog[d]?.includes(h.id), today: d === mind.today }" />
          <span class="mind-muted ml-2">连着 {{ streak(h) }} 天</span>
        </div>
        <button v-if="mind.canLevelUp(h)" class="up" @click.stop="mind.levelUp(h.id)">
          <span class="i-lucide-arrow-up-circle" />往上加一档：{{ h.levels[h.level + 1] }}
        </button>
        <div v-else-if="h.level < h.levels.length - 1" class="mind-muted mt-1">再连着 {{ Math.max(0, HABIT_LEVEL_UP_DAYS - streak(h)) }} 天，升到「{{ h.levels[h.level + 1] }}」</div>
        <div v-else class="mind-muted mt-1">已经在最高一档，编辑时可以再往上加</div>
      </div>
    </section>

    <MindSheet v-model:open="sheet" :title="editing?.id ? '改习惯' : '加一个习惯'">
      <template v-if="editing">
        <input v-model="editing.name" class="mind-field" maxlength="12" placeholder="名字（比如：吃药）" />
        <label class="mind-label">图标</label>
        <div class="grid grid-cols-6 gap-2">
          <button v-for="i in ICONS" :key="i" class="icon-pick" :class="{ on: editing.icon === i }" @click="editing.icon = i"><span :class="i" class="text-[22px]" /></button>
        </div>
        <label class="mind-label">每一档要做到什么（一行一档，从低往高）</label>
        <textarea v-model="editing.levels" class="mind-field" rows="4" placeholder="早上吃药&#10;早晚都按时吃药" />
        <div class="flex gap-2 mt-4">
          <button v-if="editing.id" class="mind-btn soft" @click="remove"><span class="i-lucide-trash-2" /></button>
          <button class="mind-btn flex-1" :disabled="!editing.name.trim() || !editing.levels.trim()" @click="save">存下</button>
        </div>
      </template>
    </MindSheet>
  </div>
</template>

<style scoped>
.habit {
  display: flex;
  gap: 14px;
  padding: 18px;
}
.habit + .habit {
  margin-top: 10px;
}
.hb-check {
  flex-shrink: 0;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: var(--m-paper);
  border: 2.5px solid var(--m-line);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--m-ink-2);
  transition: background 0.2s, border-color 0.2s;
}
.hb-check.on {
  background: var(--m-green);
  border-color: var(--m-green);
  color: #fff;
}
.hb-check.pop {
  animation: hb-pop 0.5s var(--ease);
}
@keyframes hb-pop {
  40% {
    transform: scale(1.18);
  }
}
.lv {
  margin-left: 8px;
  padding: 2px 8px;
  border-radius: 99px;
  background: var(--m-paper);
  font-size: 12px;
  font-weight: 700;
  color: var(--m-ink-2);
}
.wd {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--m-paper);
  border: 2px solid var(--m-line);
}
.wd.on {
  background: var(--m-green);
  border-color: var(--m-green);
}
.wd.today {
  box-shadow: 0 0 0 1.5px var(--m-ink-3);
}
.up {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 10px;
  padding: 7px 12px;
  border-radius: 99px;
  background: var(--m-yellow);
  font-size: 13.5px;
  font-weight: 800;
}
.icon-pick {
  height: 46px;
  border-radius: 14px;
  background: var(--m-card);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2.5px solid transparent;
}
.icon-pick.on {
  border-color: var(--m-ink);
  background: var(--m-paper);
}
</style>
