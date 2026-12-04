<script setup lang="ts">
import { PARALLEL_USER, WEEKDAY_LABEL, type ParallelEntry, type ParallelNote } from '@app/shared';
import { showToast } from 'vant';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import { myEntries, parallelToday } from '@/services/parallel';
import {
  applyProposal,
  checkInDue,
  checkInNoteOf,
  checkInPersona,
  checkInProposals,
  checkInState,
  checkInStatus,
  checkInView,
  markCheckedIn,
  openCheckIn,
  replyCheckIn,
  showCheckIn,
  talkCheckIn,
} from '@/services/parallelCheckIn';
import { useCharacterStore } from '@/stores/characters';
import { useParallelStore } from '@/stores/parallel';

/**
 * 每天第一次打开 App 时"看一眼今天"（services/parallelCheckIn.ts）：
 * 她说一句开场，下面是你今天的安排（不数件数、不标红），想改就跟她说，她写出改法，你点"照这样改"才改；
 * 点"好，就这样"、点外面都是关上，一天只自己弹一次。
 */
const route = useRoute();
const router = useRouter();
const chars = useCharacterStore();
const parallel = useParallelStore();

const character = computed(() => chars.byId(checkInView.characterId) ?? null);
const persona = computed(() => checkInPersona(checkInView.characterId));
// 每次打开时重新看一下 API 接通没有
const canTalk = computed(() => (checkInView.open && character.value ? checkInStatus(character.value) : { ok: false as const, reason: '' }));
const note = computed<ParallelNote | null>(() => (checkInView.open && character.value ? (checkInNoteOf(character.value.id) ?? null) : null));
const opening = ref(false);
const openError = ref('');
const text = ref('');
const showAll = ref(false);
const scroller = ref<HTMLElement | null>(null);

const today = computed(() => parallelToday());
const dateText = computed(() => {
  const d = today.value;
  return `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8, 10))} 日 · ${WEEKDAY_LABEL[new Date(`${d}T12:00:00Z`).getUTCDay()]}`;
});

/** 你今天的安排：写了时间的按时间排，随时做的接在后面 */
const entries = computed(() => {
  if (!checkInView.open) return [];
  const list = myEntries(persona.value);
  const timed = list.filter((e) => e.start !== null).sort((a, b) => (a.start as number) - (b.start as number));
  return [...timed, ...list.filter((e) => e.start === null)];
});
const SHOWN = 8;
const shown = computed(() => (showAll.value ? entries.value : entries.value.slice(0, SHOWN)));
function timeText(e: ParallelEntry): string {
  return e.start === null ? '随时' : (e.time.split('–')[0] ?? e.time);
}

const state = computed(() => (note.value ? checkInState(note.value.id) : { busy: false }));
const waiting = computed(() => {
  const last = note.value?.replies.at(-1);
  return !!last && last.authorId === PARALLEL_USER && !state.value.busy;
});

/** 打开时：今天还没开过场的，让她说一句 */
async function begin() {
  const c = character.value;
  if (!c || note.value || opening.value || !canTalk.value.ok) return;
  opening.value = true;
  openError.value = '';
  const r = await openCheckIn(c);
  opening.value = false;
  if (r.ok) r.note.unread = false;
  else openError.value = r.reason;
}

watch(
  () => checkInView.open,
  (open) => {
    if (!open) return;
    showAll.value = false;
    text.value = '';
    openError.value = '';
    void begin();
  },
);

async function send(said = text.value) {
  const n = note.value;
  if (!n || !said.trim() || state.value.busy) return;
  text.value = '';
  scrollDown();
  await talkCheckIn(n.id, said);
  n.unread = false;
  scrollDown();
}
async function retry() {
  const n = note.value;
  if (!n) return;
  await replyCheckIn(n.id);
  n.unread = false;
  scrollDown();
}
function scrollDown() {
  void nextTick(() => scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior: 'smooth' }));
}

const applying = ref('');
async function apply(replyId: string) {
  const p = checkInProposals[replyId];
  if (!p || p.applied || applying.value) return;
  applying.value = replyId;
  try {
    showToast(await applyProposal(persona.value, p));
  } finally {
    applying.value = '';
  }
}

function close() {
  checkInView.open = false;
}
function toParallel() {
  const id = checkInView.characterId;
  close();
  void router.push(`/parallel/${id}`);
}

// —— 什么时候自己弹：打开 App 后稍等一下（等云端、别的设备同步过来），回到前台时，开着的时候每几分钟看一次 ——
const BUSY_ROUTES = ['/call/', '/scene/', '/import'];
function check() {
  if (checkInView.open || document.visibilityState !== 'visible') return;
  if (BUSY_ROUTES.some((p) => route.path.startsWith(p))) return;
  const c = checkInDue();
  if (!c) return;
  markCheckedIn();
  showCheckIn(c.id);
}
let first: ReturnType<typeof setTimeout> | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
function onVisible() {
  if (document.visibilityState === 'visible') setTimeout(check, 1500);
}
onMounted(() => {
  first = setTimeout(check, 3000);
  timer = setInterval(check, 5 * 60_000);
  document.addEventListener('visibilitychange', onVisible);
});
onBeforeUnmount(() => {
  clearTimeout(first);
  clearInterval(timer);
  document.removeEventListener('visibilitychange', onVisible);
});
// 从通话、场景里出来时补看一次
watch(
  () => route.path,
  (p, old) => {
    if (old && BUSY_ROUTES.some((x) => old.startsWith(x)) && !BUSY_ROUTES.some((x) => p.startsWith(x))) setTimeout(check, 1500);
  },
);

const QUICK = ['今天想轻松一点', '帮我往后挪一挪', '有件事想加上'];
</script>

<template>
  <van-popup
    :show="checkInView.open"
    position="bottom"
    round
    teleport="body"
    :style="{ maxHeight: '88%', display: 'flex', flexDirection: 'column' }"
    data-testid="daily-checkin"
    @update:show="(v: boolean) => (checkInView.open = v)"
  >
    <div v-if="character" class="ci" :style="{ '--her': character.accent }">
      <div ref="scroller" class="ci-scroll">
        <div class="ci-head">
          <Avatar :character="character" :size="40" live />
          <div class="min-w-0 flex-1">
            <div class="text-[15px] font-600 truncate">和{{ character.name }}看一眼今天</div>
            <div class="text-[12px] text-ink-3 num">{{ dateText }}</div>
          </div>
        </div>

        <!-- 她的开场 -->
        <div class="bubble her" data-testid="daily-checkin-opening">
          <template v-if="note">{{ note.text }}</template>
          <span v-else-if="opening" class="typing" aria-label="在写"><i /><i /><i /></span>
          <template v-else>今天的安排在下面，看一眼就好。想挪、想少做一点，都可以。</template>
        </div>
        <p v-if="openError" class="ci-warn">
          {{ character.name }}没说上话：{{ openError }}
          <button type="button" class="ci-link" @click="begin">再试</button>
        </p>

        <!-- 你今天的安排 -->
        <div class="day" data-testid="daily-checkin-day">
          <div v-if="!entries.length" class="day-empty">今天还没有安排，轻轻松松过也很好。</div>
          <div v-for="e in shown" :key="e.key" class="day-row" :class="{ done: e.done }">
            <span class="day-time num">{{ timeText(e) }}</span>
            <span class="day-title">{{ e.title }}</span>
            <span v-if="e.done" class="i-lucide-check day-done" aria-label="做完了" />
          </div>
          <button v-if="entries.length > SHOWN" type="button" class="day-more" @click="showAll = !showAll">
            {{ showAll ? '收起' : '展开全部' }}<span :class="showAll ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" />
          </button>
        </div>

        <!-- 来回说的 -->
        <template v-if="note">
          <template v-for="rp in note.replies" :key="rp.id">
            <div class="bubble" :class="rp.authorId === PARALLEL_USER ? 'me' : 'her'">{{ rp.text }}</div>
            <div v-if="checkInProposals[rp.id]" class="proposal" data-testid="daily-checkin-proposal">
              <p v-for="(l, i) in checkInProposals[rp.id].lines" :key="i" class="num">{{ l }}</p>
              <p v-for="(l, i) in checkInProposals[rp.id].skipped" :key="`s${i}`" class="muted">{{ l }}</p>
              <div v-if="checkInProposals[rp.id].lines.length" class="mt-2">
                <span v-if="checkInProposals[rp.id].applied" class="applied"><span class="i-lucide-check" />改好了</span>
                <van-button v-else size="small" round type="primary" :loading="applying === rp.id" loading-text="在改…" data-testid="daily-checkin-apply" @click="apply(rp.id)">照这样改</van-button>
              </div>
            </div>
          </template>
          <div v-if="state.busy" class="bubble her"><span class="typing" aria-label="在写"><i /><i /><i /></span></div>
          <p v-else-if="waiting" class="ci-warn">
            {{ state.failure ? `${character.name}没回上：${state.failure}` : `${character.name}还没回` }}
            <button type="button" class="ci-link" @click="retry">再试</button>
          </p>
        </template>
      </div>

      <div class="ci-foot">
        <template v-if="note">
          <div v-if="!note.replies.length" class="quick">
            <button v-for="q in QUICK" :key="q" type="button" class="chip" :disabled="state.busy" @click="send(q)">{{ q }}</button>
          </div>
          <form class="say" @submit.prevent="send()">
            <input v-model="text" class="input flex-1" :placeholder="`想怎么改，跟${character.pronoun}说`" enterkeyhint="send" data-testid="daily-checkin-input" />
            <button type="submit" class="send" :disabled="!text.trim() || state.busy" aria-label="发送"><span class="i-lucide-send" /></button>
          </form>
        </template>
        <p v-else-if="!canTalk.ok" class="text-[12px] text-ink-3 mb-2">接通平行时空的 API 以后，可以直接跟{{ character.pronoun }}说想怎么改；现在可以去平行时空里自己改。</p>
        <div class="actions">
          <button type="button" class="ci-link" @click="toParallel">去平行时空</button>
          <van-button round type="primary" class="flex-1" data-testid="daily-checkin-ok" @click="close">好，就这样</van-button>
        </div>
      </div>
    </div>
  </van-popup>
</template>

<style scoped>
.ci {
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: 88vh;
}
.ci-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 16px 8px;
}
.ci-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.bubble {
  width: fit-content;
  max-width: 86%;
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 4px 16px 16px 16px;
  font-size: 14px;
  line-height: 1.6;
  word-break: break-word;
  white-space: pre-wrap;
}
.bubble.her {
  background: color-mix(in srgb, var(--her) 14%, var(--panel));
}
.bubble.me {
  margin-left: auto;
  border-radius: 16px 4px 16px 16px;
  background: var(--accent-soft);
  color: var(--ink);
}
.typing {
  display: inline-flex;
  gap: 4px;
  padding: 4px 2px;
}
.typing i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ink-3);
  animation: blink 1.2s infinite ease-in-out;
}
.typing i:nth-child(2) {
  animation-delay: 0.2s;
}
.typing i:nth-child(3) {
  animation-delay: 0.4s;
}
@keyframes blink {
  0%,
  80%,
  100% {
    opacity: 0.25;
  }
  40% {
    opacity: 1;
  }
}
.day {
  margin-top: 12px;
  padding: 6px 12px;
  border-radius: 14px;
  background: var(--panel);
}
.day-empty {
  padding: 6px 0;
  font-size: 13px;
  color: var(--ink-2);
}
.day-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 5px 0;
  font-size: 13.5px;
  line-height: 1.5;
}
.day-row + .day-row {
  border-top: 1px solid var(--border);
}
.day-time {
  flex-shrink: 0;
  width: 42px;
  font-size: 12px;
  color: var(--ink-3);
}
.day-title {
  flex: 1;
  min-width: 0;
  word-break: break-word;
}
.day-row.done .day-title {
  color: var(--ink-3);
}
.day-done {
  flex-shrink: 0;
  color: var(--good);
}
.day-more {
  display: flex;
  align-items: center;
  gap: 2px;
  margin: 2px auto 0;
  padding: 4px 8px;
  font-size: 12px;
  color: var(--ink-3);
}
.proposal {
  max-width: 86%;
  margin-top: 6px;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px dashed color-mix(in srgb, var(--her) 45%, var(--border));
  font-size: 13px;
  line-height: 1.6;
}
.proposal p {
  margin: 0;
}
.proposal p + p {
  margin-top: 2px;
}
.proposal .muted {
  color: var(--ink-3);
  font-size: 12px;
}
.applied {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: var(--good);
}
.ci-warn {
  margin-top: 8px;
  font-size: 12px;
  color: var(--ink-3);
}
.ci-link {
  font-size: 13px;
  color: var(--accent-ink);
}
.ci-foot {
  flex-shrink: 0;
  padding: 8px 16px calc(var(--safe-bottom) + 14px);
  border-top: 1px solid var(--border);
}
.quick {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  margin-bottom: 8px;
}
.say {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.send {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 18px;
}
.send:disabled {
  opacity: 0.4;
}
.actions {
  display: flex;
  align-items: center;
  gap: 14px;
}
</style>
