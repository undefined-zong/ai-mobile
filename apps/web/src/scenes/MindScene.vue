<script setup lang="ts">
import { WELL_CATEGORIES, WELL_TOOLS, characterPronoun, type Character, type WellCategoryId, type WellToolId } from '@app/shared';
import { showToast } from 'vant';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import CareHabits from '@/components/mind/CareHabits.vue';
import CaseFiles from '@/components/mind/CaseFiles.vue';
import ClearMind from '@/components/mind/ClearMind.vue';
import GratitudeJar from '@/components/mind/GratitudeJar.vue';
import JournalBook from '@/components/mind/JournalBook.vue';
import JourneyMap from '@/components/mind/JourneyMap.vue';
import JoyList from '@/components/mind/JoyList.vue';
import LevelLog from '@/components/mind/LevelLog.vue';
import MindArt from '@/components/mind/MindArt.vue';
import SafeCorner from '@/components/mind/SafeCorner.vue';
import SensesCheck from '@/components/mind/SensesCheck.vue';
import TaiChi from '@/components/mind/TaiChi.vue';
import TimedPractice from '@/components/mind/TimedPractice.vue';
import TreasureBox from '@/components/mind/TreasureBox.vue';
import WalkTimer from '@/components/mind/WalkTimer.vue';
import WorryBox from '@/components/mind/WorryBox.vue';
import type { MindDone } from '@/components/mind/util';
import '@/components/mind/mind.css';
import SceneShell from '@/components/scene/SceneShell.vue';
import { SCENE_FIGURE_LAYOUTS } from '@/components/scene/location';
import { goBack } from '@/router';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useWellnessStore } from '@/stores/wellness';

/**
 * 心理健康（场景模块，设计文档 §9.20）：照 Quabble 的样子，米白底、大圆角卡片、手绘小图。
 * - 首页：今天的日常（点了"添加"的工具，做过的打勾）、AI 心理咨询、三个分区（应对抑郁、缓解焦虑、缓解压力）。
 * - 分区页：一张张工具卡，右上角"添加 / 已添加"放进日常；点卡片打开工具。
 * - 工具做完一次：记一笔（焦虑之旅按它走站），叫上Ta时Ta说一句（mind-done）；一个人（?solo=1）时只有工具。
 * - AI 心理咨询：Ta陪你聊（mind-talk），你说的和Ta回的都记进你们那条聊天；场景任务里是你最近记下的近况。
 * - 她说的话用「心理健康」这一项 API（默认跟随主对话）和"心理健康"功能预设；CBT / DBT 的套路写在预设里省掉。
 * 首页和聊天时面板占下半截、她站在上面；分区和工具铺满（她的话放进面板顶上）。
 */
const route = useRoute();
const router = useRouter();
const app = useAppStore();
const chars = useCharacterStore();
const chat = useChatStore();
const store = useWellnessStore();

const solo = computed(() => route.query.solo === '1' || !chars.list.length);
const her = computed<Character | null>(() => chars.byId(app.activeCharacterId) ?? chars.list[0] ?? null);
const chatId = computed(() => (solo.value || !her.value ? undefined : chat.chatOfCharacter(her.value.id)?.id));
const pronoun = computed(() => characterPronoun(her.value));

// —— 在哪一页：首页 → 分区 → 工具，返回一层层退 ——
type View = { k: 'home' } | { k: 'cat'; id: WellCategoryId } | { k: 'tool'; id: WellToolId };
const isTool = (v: unknown): v is WellToolId => typeof v === 'string' && v in WELL_TOOLS;
const stack = ref<View[]>([{ k: 'home' }]);
const view = computed(() => stack.value.at(-1)!);
// ?tool= 直接打开某个工具（聊天里的邀请、地图上的入口）
if (isTool(route.query.tool)) stack.value.push({ k: 'tool', id: route.query.tool });
function open(v: View) {
  if (v.k === 'tool' && v.id === 'talk' && solo.value) {
    showToast(`叫上${her.value?.name ?? 'Ta'}才能聊`);
    return;
  }
  stack.value.push(v);
  scrollTop();
}
function back() {
  if (stack.value.length > 1) {
    stack.value.pop();
    scrollTop();
  } else goBack(app.mapPath);
}
const sheet = ref<HTMLElement | null>(null);
function scrollTop() {
  void nextTick(() => sheet.value?.closest('.panel')?.scrollTo({ top: 0 }));
}

const inTalk = computed(() => view.value.k === 'tool' && view.value.id === 'talk');
const fill = computed(() => view.value.k === 'cat' || (view.value.k === 'tool' && !inTalk.value));
const layout = computed(() => SCENE_FIGURE_LAYOUTS.find((s) => s.id === 'mind')!.layout!);
const category = computed(() => (view.value.k === 'cat' ? WELL_CATEGORIES.find((c) => c.id === (view.value as { id: WellCategoryId }).id)! : null));
const tool = computed(() => (view.value.k === 'tool' ? WELL_TOOLS[view.value.id] : null));

// —— 她说的话 ——
const line = ref('');
const typing = ref(false);
const failed = ref('');
const notConnected = ref('');
const TALK_CUE = '心理健康 · AI 心理咨询';

function routineLine(): string {
  const r = store.data.routine;
  if (!r.length) return '';
  const left = r.filter((t) => !store.doneToday.has(t)).map((t) => WELL_TOOLS[t].name);
  return `今天的日常 ${r.length - left.length}/${r.length}${left.length ? `，还差：${left.join('、')}` : '，全做完了'}`;
}

async function speak(task: 'mind-open' | 'mind-done', input: string, cue = '心理健康') {
  const id = chatId.value;
  if (!id || typing.value) return;
  typing.value = true;
  failed.value = '';
  line.value = '';
  const r = await chat.sceneReply(id, { task, input, cue, allowedTags: ['expr'], agent: 'mind', onText: (t) => (line.value = t) });
  typing.value = false;
  if (!r.ok) {
    if (r.notConnected) notConnected.value = r.reason;
    else if (task === 'mind-done') failed.value = r.reason;
    return;
  }
  notConnected.value = '';
  line.value = r.message.text || '……';
  if (r.message.expression && her.value) chars.setExpression(her.value.id, r.message.expression);
}

/** 这一趟用过的工具：离开时聊天里那句"离开…"后面写上 */
const used = ref<WellToolId[]>([]);
function onDone(id: WellToolId, d: MindDone) {
  const stop = store.mark(id, d.seconds);
  used.value.push(id);
  const what = stop ? `${d.text}。焦虑之旅走到了「${stop}」` : d.text;
  if (solo.value || !chatId.value) {
    showToast(stop ? `走到了「${stop}」` : '记下了');
    return;
  }
  void speak('mind-done', [`刚做完：${what}`, routineLine()].filter(Boolean).join('\n'), `心理健康 · ${WELL_TOOLS[id].name}`);
}

// —— AI 心理咨询：你们的聊天里这件事的那几条 ——
const talkList = computed(() => (chatId.value ? chat.list(chatId.value).filter((m) => m.meta.cue === TALK_CUE && (m.role === 'user' || m.role === 'assistant')).slice(-40) : []));
const draft = ref('');
const talkEl = ref<HTMLElement | null>(null);
function scrollTalk() {
  void nextTick(() => {
    const panel = talkEl.value?.closest('.panel');
    panel?.scrollTo({ top: panel.scrollHeight });
  });
}
watch(() => [talkList.value.length, talkList.value.at(-1)?.text], scrollTalk);
watch(view, (v) => v.k === 'tool' && v.id === 'talk' && scrollTalk());
async function send(text = draft.value) {
  const said = text.trim();
  const id = chatId.value;
  if (!said || !id || typing.value) return;
  draft.value = '';
  typing.value = true;
  failed.value = '';
  line.value = '';
  const r = await chat.sceneReply(id, { task: 'mind-talk', input: store.digest(), userText: said, cue: TALK_CUE, allowedTags: ['expr'], agent: 'mind' });
  typing.value = false;
  if (!r.ok) {
    if (r.notConnected) notConnected.value = r.reason;
    else failed.value = r.reason;
    return;
  }
  notConnected.value = '';
  if (!used.value.includes('talk')) {
    used.value.push('talk');
    store.mark('talk');
  }
  if (r.message.expression && her.value) chars.setExpression(her.value.id, r.message.expression);
}
/** 思维侦探"拿给Ta一起查"：带着案卷去聊 */
function talkAbout(text: string) {
  open({ k: 'tool', id: 'talk' });
  void send(text);
}
const STARTERS = ['这几天提不起劲', '有件事一直拖着', '压力好大', '睡不好'];

// —— 进来时她先说一句；离开时聊天里记这一趟做了什么 ——
onMounted(() => {
  if (chatId.value && !isTool(route.query.tool)) window.setTimeout(() => void speak('mind-open', [routineLine(), store.digest()].filter(Boolean).join('\n')), 500);
});
function leaveSummary(): string | undefined {
  const names = [...new Set(used.value)].map((t) => WELL_TOOLS[t].name);
  return names.length ? `用了${names.join('、')}` : undefined;
}
watch(
  () => [solo.value, her.value?.id] as const,
  ([alone, id], old) => {
    if (old?.[1] && old[1] !== id) chat.setLeaveSummary(old[1], null);
    if (id) chat.setLeaveSummary(id, alone ? null : leaveSummary);
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  if (her.value) chat.setLeaveSummary(her.value.id, null);
});

/** 一个人时叫上Ta（去掉 ?solo=1，ScenePage 记"来到…"） */
function callHer() {
  if (!her.value) return;
  void router.replace({ path: '/scene/mind', query: {} });
}

const routineDone = computed(() => store.data.routine.filter((t) => store.doneToday.has(t)).length);
const CAT_ART: Record<WellCategoryId, string> = { mood: 'catMood', anxiety: 'catAnxiety', stress: 'catStress' };
const greeting = computed(() => {
  const h = new Date().getHours();
  return h < 5 ? '夜深了' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好';
});
</script>

<template>
  <SceneShell
    class="mind-shell"
    scene-id="mind"
    title="心理健康"
    :fill="fill"
    :line="solo || inTalk ? undefined : line"
    :typing="!solo && !inTalk && typing && !line"
    :hide-figure="solo"
    :hide-mode="solo"
    :layout="layout"
    :back="back"
  >
    <div ref="sheet" class="mind-ui">
      <div v-if="notConnected && !solo" class="note">
        <span class="i-lucide-plug-zap shrink-0" />
        <span class="flex-1">{{ notConnected }}</span>
        <RouterLink to="/me/api" class="underline shrink-0">去接通</RouterLink>
      </div>
      <div v-else-if="failed" class="note">
        <span class="i-lucide-circle-alert shrink-0" />
        <span class="flex-1">{{ failed }}</span>
      </div>

      <!-- 首页 -->
      <template v-if="view.k === 'home'">
        <div class="m-row px-1">
          <div class="flex-1">
            <div class="text-[19px] font-800">{{ greeting }}</div>
            <div class="m-meta mt-0.5">今天的日常 {{ routineDone }} / {{ store.data.routine.length }}</div>
          </div>
          <button v-if="solo && her" type="button" class="m-btn soft small" @click="callHer"><span class="i-lucide-user-plus" />叫上{{ her.name }}</button>
        </div>

        <div v-if="store.data.routine.length" class="routine mt-3">
          <button v-for="t in store.data.routine" :key="t" type="button" class="tile" :class="{ done: store.doneToday.has(t) }" @click="open({ k: 'tool', id: t })">
            <span v-if="store.doneToday.has(t)" class="tick"><span class="i-lucide-check" /></span>
            <MindArt :name="t" :size="52" />
            <span class="tile-name">{{ WELL_TOOLS[t].name }}</span>
          </button>
        </div>
        <div v-else class="m-empty">去下面的分区，给要每天做的工具点"添加"。</div>

        <button v-if="!solo && her" type="button" class="m-card mt-4 talk-card" @click="open({ k: 'tool', id: 'talk' })">
          <div class="flex-1 min-w-0">
            <div class="m-card-title">AI 心理咨询</div>
            <div class="m-card-desc">和{{ her.name }}聊聊心里的事。{{ pronoun }}看得到你在这里记的近况，直说、给办法、推你往前。</div>
          </div>
          <MindArt name="talk" :size="84" />
        </button>

        <div class="m-section">分区</div>
        <button v-for="c in WELL_CATEGORIES" :key="c.id" type="button" class="m-card" @click="open({ k: 'cat', id: c.id })">
          <div class="flex-1 min-w-0">
            <div class="m-card-title">{{ c.name }}</div>
            <div class="m-card-desc">{{ c.desc }}</div>
            <div class="m-meta mt-1">{{ c.tools.length }} 件工具 · 日常里 {{ c.tools.filter((t) => store.inRoutine(t)).length }} 件</div>
          </div>
          <MindArt :name="CAT_ART[c.id]" :size="76" />
        </button>
      </template>

      <!-- 分区页：照 Quabble 的列表 -->
      <template v-else-if="view.k === 'cat' && category">
        <button type="button" class="m-back" aria-label="返回" @click="back"><span class="i-lucide-chevron-left" /></button>
        <div class="m-head">
          <div class="m-title">{{ category.name }}</div>
          <div class="m-sub">{{ category.desc }}</div>
        </div>
        <div v-for="t in category.tools" :key="t" role="button" tabindex="0" class="m-card" @click="open({ k: 'tool', id: t })" @keydown.enter="open({ k: 'tool', id: t })">
          <button type="button" class="m-add" :class="{ on: store.inRoutine(t) }" @click.stop="store.toggleRoutine(t)">
            <span :class="store.inRoutine(t) ? 'i-lucide-circle-check' : 'i-lucide-circle-plus'" class="text-[18px]" />{{ store.inRoutine(t) ? '已添加' : WELL_TOOLS[t].start ? '开始' : '添加' }}
          </button>
          <div class="flex-1 min-w-0 pr-1">
            <div class="m-card-title">
              <span v-if="WELL_TOOLS[t].tracks" class="m-badge" title="每天的记录连成趋势"><span class="i-lucide-chart-spline text-[13px]" /></span>{{ WELL_TOOLS[t].name }}
            </div>
            <div class="m-card-desc">{{ WELL_TOOLS[t].desc }}</div>
          </div>
          <MindArt :name="t" :size="88" class="mt-4" />
        </div>
      </template>

      <!-- AI 心理咨询 -->
      <template v-else-if="view.k === 'tool' && view.id === 'talk'">
        <div class="m-row">
          <button type="button" class="m-back" aria-label="返回" @click="back"><span class="i-lucide-chevron-left" /></button>
          <div class="flex-1 font-800 text-[16px]">和{{ her?.name }}聊聊</div>
        </div>
        <div ref="talkEl" class="talk">
          <div v-if="!talkList.length" class="m-empty">说说这几天怎么样，或者那件一直压着你的事。</div>
          <div v-for="m in talkList" :key="m.id" class="msg" :class="m.role === 'user' ? 'me' : 'her'">
            <span class="bubble">{{ m.text || (m.meta.error ? `（${m.meta.error}）` : '……') }}</span>
          </div>
          <div v-if="typing && talkList.at(-1)?.role === 'user'" class="msg her"><span class="bubble"><span class="typing-dot" /><span class="typing-dot" /><span class="typing-dot" /></span></div>
        </div>
        <div v-if="!talkList.length" class="m-chips mt-2">
          <button v-for="s in STARTERS" :key="s" type="button" class="m-chip" @click="send(s)">{{ s }}</button>
        </div>
        <div class="composer mt-3">
          <textarea v-model="draft" class="m-input flex-1" rows="1" :placeholder="`跟${her?.name ?? 'Ta'}说`" maxlength="2000" @keydown.enter.exact.prevent="send()" />
          <button type="button" class="m-btn send" :disabled="!draft.trim() || typing" aria-label="发送" @click="send()"><span class="i-lucide-arrow-up" /></button>
        </div>
      </template>

      <!-- 工具 -->
      <template v-else-if="view.k === 'tool' && tool">
        <button type="button" class="m-back" aria-label="返回" @click="back"><span class="i-lucide-chevron-left" /></button>
        <div class="m-head tool-head">
          <MindArt :name="tool.id" :size="72" class="mx-auto" />
          <div class="m-title mt-2">{{ tool.name }}</div>
          <div class="m-sub">{{ tool.desc }}</div>
          <button type="button" class="m-add static" :class="{ on: store.inRoutine(tool.id) }" @click="store.toggleRoutine(tool.id)">
            <span :class="store.inRoutine(tool.id) ? 'i-lucide-circle-check' : 'i-lucide-circle-plus'" class="text-[16px]" />{{ store.inRoutine(tool.id) ? '在日常里' : '放进日常' }}
          </button>
        </div>
        <LevelLog v-if="tool.id === 'moodLog'" mode="mood" @done="onDone('moodLog', $event)" />
        <LevelLog v-else-if="tool.id === 'anxLog'" mode="anx" @done="onDone('anxLog', $event)" />
        <JoyList v-else-if="tool.id === 'joy'" @done="onDone('joy', $event)" />
        <TreasureBox v-else-if="tool.id === 'treasure'" @done="onDone('treasure', $event)" />
        <CareHabits v-else-if="tool.id === 'care'" @done="onDone('care', $event)" />
        <WalkTimer v-else-if="tool.id === 'walk'" @done="onDone('walk', $event)" />
        <GratitudeJar v-else-if="tool.id === 'gratitude'" @done="onDone('gratitude', $event)" />
        <CaseFiles v-else-if="tool.id === 'detective'" :can-talk="!solo && !!her" @done="onDone('detective', $event)" @talk="talkAbout" />
        <JournalBook v-else-if="tool.id === 'journal'" @done="onDone('journal', $event)" />
        <JourneyMap v-else-if="tool.id === 'journey'" @open="(t) => open({ k: 'tool', id: t })" />
        <SensesCheck v-else-if="tool.id === 'senses'" @done="onDone('senses', $event)" />
        <TimedPractice v-else-if="tool.id === 'breath'" mode="breath" @done="onDone('breath', $event)" />
        <TimedPractice v-else-if="tool.id === 'meditate'" mode="meditate" @done="onDone('meditate', $event)" />
        <SafeCorner v-else-if="tool.id === 'corner'" @done="onDone('corner', $event)" />
        <TaiChi v-else-if="tool.id === 'taichi'" @done="onDone('taichi', $event)" />
        <ClearMind v-else-if="tool.id === 'clear'" @done="onDone('clear', $event)" />
        <WorryBox v-else-if="tool.id === 'worry'" @done="onDone('worry', $event)" />
      </template>
    </div>
  </SceneShell>
</template>

<style scoped>
.mind-shell :deep(.panel) {
  background: #f9f8f1;
  border-top-color: #ece6d6;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.mind-shell :deep(.companion.in-panel .say) {
  background: #f2efe4;
  color: #2f2a25;
  border: 0;
}
.note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  padding: 10px 14px;
  border-radius: 16px;
  background: #fbe9df;
  color: #9a4a2a;
  font-size: 13px;
  line-height: 1.5;
}
.routine {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}
.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 14px 6px 12px;
  border-radius: 24px;
  border: 0;
  background: var(--m-card);
  color: var(--m-ink);
}
.tile.done {
  background: color-mix(in srgb, var(--m-good) 16%, var(--m-card));
}
.tile-name {
  font-size: 12.5px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.tick {
  position: absolute;
  top: 8px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--m-good);
  color: #fff;
  font-size: 13px;
}
.talk-card {
  background: #fbe9d8;
}
.m-card[role='button'] {
  cursor: pointer;
  align-items: flex-start;
}
.tool-head {
  position: relative;
  padding-top: 0;
}
.m-add.static {
  position: static;
  margin-top: 10px;
  padding: 6px 12px;
  border-radius: 99px;
  background: var(--m-card);
}
.talk {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
}
.msg {
  display: flex;
}
.msg.me {
  justify-content: flex-end;
}
.bubble {
  max-width: 82%;
  padding: 10px 14px;
  border-radius: 18px;
  font-size: 14.5px;
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
  -webkit-user-select: text;
}
.her .bubble {
  background: var(--m-card);
  border-radius: 6px 18px 18px 18px;
}
.me .bubble {
  background: var(--m-ink);
  color: #fff;
  border-radius: 18px 6px 18px 18px;
}
.composer {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
.composer textarea {
  resize: none;
  max-height: 120px;
  border-radius: 22px;
}
.send {
  width: 46px;
  padding: 0;
  font-size: 20px;
}
</style>
