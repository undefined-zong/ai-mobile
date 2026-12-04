<script setup lang="ts">
import { courseLead, itemLead, leadLabel, nextItem, targetDate, todayPick, type AcademicItem, type Course } from '@app/shared';
import { showToast } from 'vant';
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import PageHeader from '@/layouts/PageHeader.vue';
import { useAcademicsStore } from '@/stores/academics';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';

/**
 * 我的 → 学业（设计文档 §9.19）：
 * - 最上面是你写的大目标和数学家之路，你在哪一站；
 * - 今天的书桌：领先最少的那门课的下一项，整份摆好（全部题目、开头那题、讲义位置），点一下和她去书桌；
 * - 课程：每门课领先几天 / 正在追几天，点开才看日期（App 的目标比真截止早几天）；
 * - 作品集：你证出来的东西，一条一条攒着。
 */
const router = useRouter();
const store = useAcademicsStore();
const app = useAppStore();
const chars = useCharacterStore();

onMounted(() => {
  if (!store.state.data) void store.hydrate();
});

const data = computed(() => store.state.data);
const her = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]);
const pick = computed(() => (data.value ? todayPick(data.value.courses, store.today) : null));
const pickLead = computed(() => (pick.value ? leadLabel(itemLead(pick.value.item, store.today)) : null));
const nowStep = computed(() => data.value?.road.findIndex((s) => s.state === 'now') ?? -1);

const open = ref<string | null>(null);
function toggle(id: string) {
  open.value = open.value === id ? null : id;
}

function lead(course: Course) {
  return leadLabel(courseLead(course, store.today));
}

function md(date: string) {
  const [, m, d] = date.split('-');
  return `${Number(m)} 月 ${Number(d)} 日`;
}

function itemState(item: AcademicItem) {
  return item.done ? { text: '做完了', tone: 'clear' as const } : leadLabel(itemLead(item, store.today));
}

function toDesk() {
  const p = pick.value;
  if (!p) return;
  const task = [p.course.name, p.item.title, p.item.scope].filter(Boolean).join(' · ');
  void router.push({ path: '/scene/study', query: { task } });
}

const proof = ref('');
function saveProof() {
  if (!proof.value.trim()) return;
  store.addProof(proof.value);
  proof.value = '';
  showToast('收进作品集了');
}
</script>

<template>
  <div class="page" data-page="academics">
    <PageHeader title="学业" :subtitle="data ? `今天 ${md(store.today)}` : ''" fallback="/me" />
    <div v-if="data" class="page-scroll pb-8">
      <!-- 大目标和数学家之路 -->
      <section class="mx-4 mt-3 goal">
        <div class="text-[12px] text-ink-3 tracking-wide">我的目标</div>
        <div class="goal-text">{{ data.goal }}</div>
        <ol class="road" aria-label="数学家之路">
          <li v-for="(s, i) in data.road" :key="s.title" :class="['stop', s.state, { passed: i < nowStep }]">
            <span class="dot" />
            <span class="name">{{ s.title }}</span>
          </li>
        </ol>
      </section>

      <!-- 今天的书桌 -->
      <section v-if="pick" class="mx-4 mt-3 card-box desk" data-testid="today-desk">
        <div class="flex items-center gap-2">
          <Avatar v-if="her" :character="her" :size="34" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] text-ink-3">今天的书桌 · {{ pick.course.name }}</div>
            <div class="text-[16px] font-600">{{ pick.item.title }}</div>
          </div>
          <span v-if="pickLead" :class="['lead', pickLead.tone]">{{ pickLead.text }}</span>
        </div>
        <div v-if="pick.item.scope" class="scope">{{ pick.item.scope }}</div>
        <div v-if="pick.item.first" class="first">
          <span class="i-lucide-pen-line shrink-0 mt-[3px]" />
          <span>{{ pick.item.first }}</span>
        </div>
        <div v-if="pick.item.ref" class="text-[12px] text-ink-3 mt-1">{{ pick.item.ref }}</div>
        <van-button type="primary" round block class="mt-3" data-testid="to-desk" @click="toDesk">
          <span class="inline-flex items-center gap-1.5"><span class="i-lucide-lamp-desk" />{{ her ? `和${her.name}去书桌` : '去书桌' }}</span>
        </van-button>
      </section>

      <!-- 课程 -->
      <div class="group-title">课程</div>
      <section class="mx-4 card-box py-1">
        <div v-for="c in data.courses" :key="c.id" class="course">
          <button class="course-head" :aria-expanded="open === c.id" @click="toggle(c.id)">
            <div class="flex-1 min-w-0 text-left">
              <div class="flex items-center gap-1.5">
                <span class="text-[14.5px] font-600 truncate">{{ c.name }}</span>
                <span v-if="c.incomplete" class="tag">Incomplete</span>
              </div>
              <div class="text-[12px] text-ink-3 truncate mt-0.5">下一项：{{ nextItem(c)?.title ?? '都做完了' }}</div>
            </div>
            <span :class="['lead', lead(c).tone]">{{ lead(c).text }}</span>
            <span :class="['i-lucide-chevron-down chev', { up: open === c.id }]" />
          </button>
          <div v-if="open === c.id" class="items">
            <div v-for="it in c.items" :key="it.id" :class="['item', { done: it.done }]">
              <input type="checkbox" :checked="!!it.done" :aria-label="`${it.title} 做完了`" @change="store.toggleDone(c.id, it.id)" />
              <div class="flex-1 min-w-0">
                <div class="flex items-center gap-2">
                  <span class="title text-[13.5px] flex-1 min-w-0 truncate">{{ it.title }}</span>
                  <span :class="['lead sm', itemState(it).tone]">{{ itemState(it).text }}</span>
                </div>
                <div v-if="it.scope" class="text-[12px] text-ink-2 mt-0.5">{{ it.scope }}</div>
                <div class="bar"><span :style="{ width: `${Math.round(it.progress * 100)}%` }" /></div>
                <div class="dates">
                  <span>App 的目标 {{ md(targetDate(it)) }}</span>
                  <span>截止 {{ md(it.due) }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 作品集 -->
      <div class="group-title">作品集 · {{ data.proofs.length }}</div>
      <section class="mx-4 card-box">
        <form class="flex gap-2" @submit.prevent="saveProof">
          <input v-model="proof" class="field" maxlength="80" placeholder="今天证出来的东西" aria-label="今天证出来的东西" />
          <van-button size="small" round type="primary" native-type="submit" :disabled="!proof.trim()">收进来</van-button>
        </form>
        <div v-for="p in data.proofs" :key="p.id" class="proof">
          <span class="i-lucide-sigma shrink-0 mt-[3px] text-accent-ink" />
          <span class="flex-1 min-w-0">{{ p.title }}</span>
          <span class="text-[11.5px] text-ink-3 shrink-0">{{ md(p.date) }}</span>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.card-box {
  padding: 14px;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.group-title {
  margin: 18px 20px 8px;
  font-size: 12.5px;
  color: var(--ink-3);
}
.goal {
  padding: 16px 16px 14px;
  border-radius: 20px;
  background: linear-gradient(150deg, var(--accent-soft), transparent 70%), var(--surface);
  border: 1px solid var(--accent-line);
}
.goal-text {
  margin-top: 4px;
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 700;
  line-height: 1.45;
  color: var(--ink);
}
.road {
  display: flex;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}
.stop {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.stop + .stop::before {
  content: '';
  position: absolute;
  top: 5px;
  right: 50%;
  width: 100%;
  height: 2px;
  background: var(--border);
}
.stop.now::before,
.stop.passed::before,
.stop.done::before {
  background: var(--accent);
}
.dot {
  position: relative;
  z-index: 1;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--panel-2);
  border: 2px solid var(--border);
}
.stop.done .dot,
.stop.passed .dot {
  background: var(--accent);
  border-color: var(--accent);
}
.stop.now .dot {
  background: var(--accent);
  border-color: var(--accent-ink);
  box-shadow: 0 0 0 4px var(--accent-soft), 0 0 12px var(--accent-glow);
}
.stop .name {
  font-size: 11px;
  line-height: 1.3;
  text-align: center;
  color: var(--ink-3);
}
.stop.now .name {
  color: var(--accent-ink);
  font-weight: 600;
}
.stop:last-child .name {
  color: var(--ink-2);
  font-weight: 600;
}
.desk .scope {
  margin-top: 10px;
  font-size: 13.5px;
  color: var(--ink);
}
.desk .first {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--panel);
  font-family: var(--font-serif);
  font-size: 14px;
  line-height: 1.6;
  color: var(--ink);
}
.lead {
  flex-shrink: 0;
  padding: 0 8px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 22px;
  font-weight: 600;
  white-space: nowrap;
}
.lead.sm {
  font-size: 11px;
  line-height: 19px;
  font-weight: 500;
}
.lead.ahead {
  background: color-mix(in srgb, var(--good) 16%, transparent);
  color: var(--good);
}
.lead.even {
  background: var(--accent-soft);
  color: var(--accent-ink);
}
.lead.behind {
  background: color-mix(in srgb, var(--warn) 16%, transparent);
  color: var(--warn);
}
.lead.clear {
  background: var(--panel);
  color: var(--ink-3);
}
.tag {
  flex-shrink: 0;
  padding: 0 6px;
  border-radius: 6px;
  border: 1px solid var(--warn);
  color: var(--warn);
  font-size: 10.5px;
  line-height: 16px;
}
.course + .course {
  border-top: 1px solid var(--border);
}
.course-head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 0;
  background: none;
  border: 0;
  color: inherit;
  cursor: pointer;
}
.chev {
  flex-shrink: 0;
  color: var(--ink-3);
  transition: transform 0.2s var(--ease);
}
.chev.up {
  transform: rotate(180deg);
}
.items {
  padding: 0 0 8px;
}
.item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 12px;
  background: var(--panel);
}
.item + .item {
  margin-top: 6px;
}
.item input {
  margin-top: 3px;
  accent-color: var(--accent);
}
.item.done .title {
  color: var(--ink-3);
  text-decoration: line-through;
}
.bar {
  height: 4px;
  margin-top: 7px;
  border-radius: 2px;
  background: var(--panel-2);
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  background: var(--accent);
}
.dates {
  display: flex;
  justify-content: space-between;
  margin-top: 5px;
  font-size: 11.5px;
  color: var(--ink-3);
}
.field {
  flex: 1;
  min-width: 0;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--panel);
  color: var(--ink);
  font-size: 13px;
}
.proof {
  display: flex;
  gap: 8px;
  padding: 9px 0;
  font-size: 13.5px;
  line-height: 1.5;
}
.proof:first-of-type {
  margin-top: 6px;
}
.proof + .proof {
  border-top: 1px solid var(--border);
}
</style>
