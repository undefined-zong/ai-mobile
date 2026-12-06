<script setup lang="ts">
import { DIARY_PAPERS, LETTER_TO, letterSealed, letterToOf, shiftDate, type Letter, type LetterTo } from '@app/shared';
import { computed, nextTick, ref } from 'vue';
import MindArt from '../MindArt.vue';
import MindSheet from '../MindSheet.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel, shortDay } from '../util';
import { useMindStore } from '@/stores/mind';

/**
 * 亲爱的自己：给过去、现在或将来的自己写一封信，写在横线信纸上（能换纸的颜色）。
 * 写给将来的封起来，定好哪天拆（一个月 / 三个月 / 半年 / 一年后，或者挑日子）；到了那天信箱最上面亮起来，拆开对账。
 * 写给过去和现在的直接收进信箱，随时翻。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const today = computed(() => mind.today);

// —— 写信 ——
const to = ref<LetterTo>('now');
const whom = ref('');
const text = ref('');
const paper = ref(DIARY_PAPERS[0]!.key);
const after = ref(30);
const custom = ref('');
const AFTER = [
  { days: 30, label: '一个月后' },
  { days: 91, label: '三个月后' },
  { days: 182, label: '半年后' },
  { days: 365, label: '一年后' },
];
const WHOM_HINT: Record<LetterTo, string> = { past: '高三那年的我', now: '此刻的我', future: '毕业那天的我' };
const kind = computed(() => letterToOf(to.value)!);
const openOn = computed(() => (to.value !== 'future' ? undefined : after.value === -1 ? custom.value || undefined : shiftDate(today.value, after.value)));
const canSend = computed(() => !!text.value.trim() && (to.value !== 'future' || (!!openOn.value && openOn.value > today.value)));
const paperColor = (key: string) => DIARY_PAPERS.find((p) => p.key === key)?.color ?? '#fbf6e9';
const salute = (l: { to: LetterTo; whom?: string }) => `亲爱的${l.whom?.trim() || letterToOf(l.to)?.label}：`;
const sent = ref<string | null>(null);
function send() {
  if (!canSend.value) return;
  mind.addLetter({ to: to.value, whom: whom.value, text: text.value, paper: paper.value, openOn: openOn.value });
  sent.value = to.value === 'future' ? `封好了，${dayLabel(openOn.value!, today.value)}拆。` : '收进信箱了。';
  text.value = '';
  whom.value = '';
  void nextTick(grow);
  setTimeout(() => (sent.value = null), 2600);
}
/** 信纸跟着字长高，框里不出滚动条，字一直压在横线上 */
const field = ref<HTMLTextAreaElement | null>(null);
function grow() {
  const el = field.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

// —— 信箱 ——
const due = computed(() => data.value.letters.filter((l) => letterSealed(l) && l.openOn! <= today.value));
const sealed = computed(() => data.value.letters.filter((l) => letterSealed(l) && l.openOn! > today.value).sort((a, b) => a.openOn!.localeCompare(b.openOn!)));
const readable = computed(() => data.value.letters.filter((l) => !letterSealed(l)).sort((a, b) => (b.openedAt ?? b.at) - (a.openedAt ?? a.at)));

// —— 读一封 ——
const reading = ref<Letter | null>(null);
const unfolding = ref(false);
const sheet = computed({ get: () => !!reading.value, set: (v) => !v && (reading.value = null) });
const confirmDrop = ref(false);
function read(l: Letter) {
  reading.value = l;
  confirmDrop.value = false;
}
function unseal(l: Letter) {
  mind.openLetter(l.id);
  read(data.value.letters.find((x) => x.id === l.id) ?? l);
  unfolding.value = true;
  setTimeout(() => (unfolding.value = false), 900);
}
function drop() {
  if (!reading.value) return;
  if (!confirmDrop.value) {
    confirmDrop.value = true;
    return;
  }
  mind.dropLetter(reading.value.id);
  reading.value = null;
}
const shareText = (l: Letter) => `我写给${l.whom || letterToOf(l.to)?.label}的信（${shortDay(l.date)}写的${l.openedAt ? `，${shortDay(mind.dayOf(l.openedAt))}拆开` : ''}）：\n${l.text}`;
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center">
      <MindArt name="letters" :size="118" class="mx-auto" />
      <div class="text-[18px] font-800 mt-1">信箱里有 {{ data.letters.length }} 封信</div>
      <div class="mind-muted mt-1">{{ sealed.length || due.length ? `封着 ${sealed.length + due.length} 封，等日子到了再拆` : '写一封给自己，写给将来的会封起来' }}</div>
    </section>

    <template v-if="due.length">
      <div class="mind-h">信到了</div>
      <section v-for="l in due" :key="l.id" class="mind-card due">
        <span class="i-lucide-mail text-[26px] shrink-0" />
        <div class="flex-1 min-w-0">
          <div class="font-800">{{ shortDay(l.date) }}的你写来的</div>
          <div class="mind-muted">说好{{ dayLabel(l.openOn!, today) }}拆</div>
        </div>
        <button class="mind-btn small" @click="unseal(l)"><span class="i-lucide-mail-open" />拆开</button>
      </section>
    </template>

    <label class="mind-label">写给</label>
    <div class="mind-chips">
      <button v-for="k in LETTER_TO" :key="k.key" class="mind-chip" :class="{ on: to === k.key }" @click="to = k.key">{{ k.label }}</button>
    </div>
    <div class="mind-muted mt-2 px-1">{{ kind.hint }}</div>
    <input v-model="whom" class="mind-field mt-3" maxlength="20" :placeholder="`称呼，比如：${WHOM_HINT[to]}`" />

    <div class="letter mt-3" :style="{ backgroundColor: paperColor(paper) }">
      <div class="salute">{{ salute({ to, whom }) }}</div>
      <textarea ref="field" v-model="text" class="letter-field" rows="9" maxlength="4000" placeholder="写下来" @input="grow" />
      <div class="sign">—— {{ shortDay(today) }}的我</div>
    </div>
    <div class="flex gap-2 mt-3 items-center">
      <span class="text-[14px] font-800 mr-1">信纸</span>
      <button v-for="p in DIARY_PAPERS" :key="p.key" class="swatch" :class="{ on: paper === p.key }" :style="{ background: p.color }" :aria-label="p.label" @click="paper = p.key" />
    </div>

    <template v-if="to === 'future'">
      <label class="mind-label">哪天拆</label>
      <div class="mind-chips">
        <button v-for="a in AFTER" :key="a.days" class="mind-chip" :class="{ on: after === a.days }" @click="after = a.days">{{ a.label }}</button>
        <button class="mind-chip" :class="{ on: after === -1 }" @click="after = -1">挑日子</button>
      </div>
      <input v-if="after === -1" v-model="custom" type="date" class="mind-field mt-2.5" :min="shiftDate(today, 1)" />
    </template>
    <button class="mind-btn block mt-4" :disabled="!canSend" @click="send">
      <span :class="to === 'future' ? 'i-lucide-lock' : 'i-lucide-send'" />{{ to === 'future' ? (openOn ? `封好，${shortDay(openOn)}拆` : '封好') : '寄出' }}
    </button>
    <div v-if="sent" class="sent">{{ sent }}</div>

    <template v-if="sealed.length">
      <div class="mind-h">封着的</div>
      <section class="mind-card">
        <div v-for="l in sealed" :key="l.id" class="mind-row py-1.5">
          <span class="i-lucide-lock text-[16px] text-[var(--m-ink-3)]" />
          <span class="flex-1 min-w-0 truncate font-700">写给{{ l.whom || letterToOf(l.to)?.label }}</span>
          <span class="mind-muted shrink-0">{{ dayLabel(l.openOn!, today) }}拆</span>
        </div>
      </section>
    </template>

    <template v-if="readable.length">
      <div class="mind-h">信箱</div>
      <button v-for="l in readable" :key="l.id" class="env mind-tap" :style="{ background: paperColor(l.paper) }" @click="read(l)">
        <div class="flex items-center gap-2">
          <span class="to-tag">{{ letterToOf(l.to)?.label }}</span>
          <span class="mind-muted ml-auto">{{ l.openedAt ? `${shortDay(mind.dayOf(l.openedAt))}拆开` : shortDay(l.date) }}</span>
        </div>
        <div class="font-800 mt-2">{{ salute(l) }}</div>
        <div class="preview">{{ l.text }}</div>
      </button>
    </template>

    <MindSheet v-model:open="sheet">
      <template v-if="reading">
        <div class="letter read" :class="{ unfold: unfolding }" :style="{ backgroundColor: paperColor(reading.paper) }">
          <div class="salute">{{ salute(reading) }}</div>
          <div class="body">{{ reading.text }}</div>
          <div class="sign">—— {{ shortDay(reading.date) }}的我</div>
        </div>
        <div v-if="reading.openOn" class="mind-muted mt-2 text-center">{{ shortDay(reading.date) }}写下，{{ reading.openedAt ? `${shortDay(mind.dayOf(reading.openedAt))}拆开` : '' }}</div>
        <div class="flex gap-2 mt-4 flex-wrap">
          <ShareToHer tool="dear-me" :text="shareText(reading)" />
          <button class="mind-btn soft flex-1" @click="drop">{{ confirmDrop ? '再点一下，拿掉这封' : '拿掉这封' }}</button>
        </div>
      </template>
    </MindSheet>
  </div>
</template>

<style scoped>
.due {
  display: flex;
  align-items: center;
  gap: 12px;
  background: #fbe7c4;
}
.due + .due {
  margin-top: 10px;
}
.letter {
  position: relative;
  padding: 20px 20px 16px;
  border-radius: 8px 24px 24px 24px;
  border: 2.5px solid var(--m-ink);
  background-image: repeating-linear-gradient(transparent 0 31px, rgba(43, 42, 38, 0.1) 31px 32px);
  /* 横线从第一行字（上边距 20px 以下）开始，每 32px 一条，落在每一行字底下 */
  background-position: 0 20px;
}
.salute {
  font-size: 18px;
  font-weight: 800;
  line-height: 32px;
}
.letter-field,
.body {
  display: block;
  width: 100%;
  border: 0;
  outline: none;
  resize: none;
  background: transparent;
  color: var(--m-ink);
  font-size: 16px;
  line-height: 32px;
  text-indent: 2em;
  overflow: hidden;
}
.letter-field::placeholder {
  color: var(--m-ink-3);
}
.body {
  white-space: pre-wrap;
  word-break: break-word;
}
.sign {
  margin-top: 6px;
  text-align: right;
  font-size: 15px;
  font-weight: 700;
  color: var(--m-ink-2);
  line-height: 32px;
}
.read {
  transform: rotate(-0.8deg);
}
.read.unfold {
  animation: unfold 0.8s var(--ease) both;
  transform-origin: 50% 0;
}
@keyframes unfold {
  from {
    transform: scaleY(0.12) rotate(-0.8deg);
    opacity: 0.4;
  }
}
.swatch {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  border: 2.5px solid var(--m-line);
}
.swatch.on {
  border-color: var(--m-ink);
  box-shadow: 0 0 0 2px var(--m-bg) inset;
}
.sent {
  margin-top: 10px;
  text-align: center;
  font-size: 15px;
  font-weight: 800;
  color: var(--m-green);
  animation: mind-fade 0.3s ease both;
}
.env {
  display: block;
  width: 100%;
  text-align: left;
  padding: 16px 18px;
  border-radius: 8px 22px 22px 22px;
  border: 2.5px solid var(--m-ink);
}
.env + .env {
  margin-top: 10px;
}
.to-tag {
  padding: 2px 10px;
  border-radius: 99px;
  background: var(--m-paper);
  font-size: 12.5px;
  font-weight: 800;
}
.preview {
  margin-top: 4px;
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--m-ink-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
