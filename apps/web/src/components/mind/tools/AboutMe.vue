<script setup lang="ts">
import { ABOUT_ME, ABOUT_QUESTIONS, aboutCount, type AboutQuestion } from '@app/shared';
import { computed, nextTick, ref } from 'vue';
import MindArt from '../MindArt.vue';
import MindSheet from '../MindSheet.vue';
import ShareToHer from '../ShareToHer.vue';
import { shortDay } from '../util';
import { useMindStore } from '@/stores/mind';

/**
 * 关于我：五章（喜欢的、擅长的、看重的、要成为的、我的说明书），一题一题写下你自己。
 * 点一题弹出纸来写，写完"下一题"直接跳到下一道空着的；最上面那张金框里的小猫跟着写了几题，写满了就是一张完整的名片。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const done = computed(() => aboutCount(data.value));
const total = ABOUT_QUESTIONS.length;
const answer = (id: string) => data.value.aboutMe[id]?.text.trim() ?? '';
const chapterDone = (qs: AboutQuestion[]) => qs.filter((q) => answer(q.id)).length;

// —— 写一题 ——
const editing = ref<(AboutQuestion & { chapter: string }) | null>(null);
const text = ref('');
const field = ref<HTMLTextAreaElement | null>(null);
const sheet = computed({ get: () => !!editing.value, set: (v) => !v && (editing.value = null) });
function open(id: string) {
  const q = ABOUT_QUESTIONS.find((x) => x.id === id);
  if (!q) return;
  editing.value = q;
  text.value = data.value.aboutMe[id]?.text ?? '';
  void nextTick(() => field.value?.focus());
}
/** 下一道空着的题（从这一题往后找，找到底再从头找） */
function nextBlank(after?: string): string | null {
  const start = after ? ABOUT_QUESTIONS.findIndex((q) => q.id === after) + 1 : 0;
  for (let i = 0; i < total; i++) {
    const q = ABOUT_QUESTIONS[(start + i) % total]!;
    if (q.id !== after && !answer(q.id)) return q.id;
  }
  return null;
}
function save(goNext: boolean) {
  const q = editing.value;
  if (!q) return;
  mind.saveAbout(q.id, text.value);
  const next = goNext ? nextBlank(q.id) : null;
  if (next) open(next);
  else editing.value = null;
}
const chapterOf = (id: string) => ABOUT_ME.find((c) => c.id === id);

/** 给Ta看：写过的全部，按章排好 */
const card = computed(() =>
  ABOUT_ME.map((c) => {
    const rows = c.questions.filter((q) => answer(q.id)).map((q) => `- ${q.q}：${answer(q.id)}`);
    return rows.length ? `【${c.name}】\n${rows.join('\n')}` : '';
  })
    .filter(Boolean)
    .join('\n'),
);
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center">
      <MindArt name="mirror-cat" :size="128" class="mx-auto" />
      <div class="text-[18px] font-800 mt-1">写了 {{ done }} / {{ total }} 题</div>
      <div class="bar mt-3"><i :style="{ width: `${(done / total) * 100}%` }" /></div>
      <div class="mind-muted mt-2">{{ done >= total ? '一整张你，写满了。' : '一题一题写，写满就是一张完整的你。' }}</div>
      <div class="flex gap-2 justify-center mt-4 flex-wrap">
        <button v-if="nextBlank()" class="mind-btn" @click="open(nextBlank()!)"><span class="i-lucide-pen-line" />{{ done ? '接着写' : '写第一题' }}</button>
        <ShareToHer v-if="done" tool="about-me" :text="card">把这张我给Ta看</ShareToHer>
      </div>
    </section>

    <template v-for="c in ABOUT_ME" :key="c.id">
      <div class="mind-h">
        {{ c.name }}<span class="mind-h-side">{{ chapterDone(c.questions) }}/{{ c.questions.length }}</span>
      </div>
      <div class="mind-muted -mt-2 mb-2.5 px-1">{{ c.desc }}</div>
      <section class="mind-card qs">
        <button v-for="q in c.questions" :key="q.id" class="q mind-tap" @click="open(q.id)">
          <span class="dot" :class="{ on: !!answer(q.id) }"><span v-if="answer(q.id)" class="i-lucide-check text-[13px]" /></span>
          <span class="flex-1 min-w-0 text-left">
            <span class="block text-[15.5px] font-800 leading-snug">{{ q.q }}</span>
            <span v-if="answer(q.id)" class="block ans">{{ answer(q.id) }}</span>
            <span v-else class="block mind-muted mt-0.5">{{ q.hint }}</span>
          </span>
          <span class="i-lucide-pen-line text-[17px] text-[var(--m-ink-3)] shrink-0 mt-0.5" />
        </button>
      </section>
    </template>

    <MindSheet v-model:open="sheet">
      <template v-if="editing">
        <div class="text-[13px] font-800 text-[var(--m-orange)]">{{ chapterOf(editing.chapter)?.name }}</div>
        <div class="text-[21px] font-800 mt-1 leading-snug">{{ editing.q }}</div>
        <div class="mind-muted mt-1">{{ editing.hint }}</div>
        <textarea ref="field" v-model="text" class="mind-field mt-3" rows="5" maxlength="300" placeholder="写下来" />
        <div v-if="data.aboutMe[editing.id]" class="mind-muted mt-1.5 text-right">上次写在 {{ shortDay(mind.dayOf(data.aboutMe[editing.id]!.at)) }}</div>
        <div class="flex gap-2 mt-4">
          <button class="mind-btn soft flex-1" @click="save(false)">存下</button>
          <button class="mind-btn flex-1" :disabled="!text.trim()" @click="save(true)">存下，下一题<span class="i-lucide-arrow-right" /></button>
        </div>
      </template>
    </MindSheet>
  </div>
</template>

<style scoped>
.bar {
  height: 10px;
  border-radius: 99px;
  background: var(--m-card-2);
  overflow: hidden;
}
.bar i {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--m-orange);
  transition: width 0.4s var(--ease);
}
.qs {
  padding: 4px 16px;
}
.q {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 100%;
  padding: 14px 2px;
}
.q + .q {
  border-top: 2px dashed var(--m-line);
}
.dot {
  flex-shrink: 0;
  width: 24px;
  height: 24px;
  margin-top: 1px;
  border-radius: 50%;
  border: 2.5px solid var(--m-line);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.dot.on {
  background: var(--m-orange);
  border-color: var(--m-orange);
}
.ans {
  margin-top: 4px;
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--m-ink-2);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
