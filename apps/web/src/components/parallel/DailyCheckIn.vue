<script setup lang="ts">
import { errorText } from '@app/ai';
import { anniversaryDayLabel, nowDayMinute, PARALLEL_USER, type ParallelEntry, type ParallelNote } from '@app/shared';
import { showConfirmDialog, showToast } from 'vant';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import { calendarState, linkToCalendar, syncItemCalendar, unlinkCalendar } from '@/services/calendarSync';
import { editEntry, myEntries, parallelPreset, parallelToday, removeEntry, type EntryEdit } from '@/services/parallel';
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
import { useEnvironmentStore } from '@/stores/environment';
import { useParallelStore } from '@/stores/parallel';
import { usePlannerStore } from '@/stores/planner';
import { useProactiveStore } from '@/stores/proactive';
import { startup } from '@/startup';

/**
 * 每天第一次打开 App 时"看一眼今天"（services/parallelCheckIn.ts）：
 * 她说一句开场，下面是你今天的安排（不数件数、不标红）。想改可以自己点开一项改时间、名字，删掉，或者自己加一项（和平行时空页存到同样的地方）；
 * 也可以跟她说（下面有预设里写的几个快捷按钮），她写出改法，你点"照这样改"才改；
 * 点"好，就这样"、点外面都是关上，一天只自己弹一次。她说的话都是模型照预设写的，这里不替她写。
 */
const route = useRoute();
const router = useRouter();
const chars = useCharacterStore();

const character = computed(() => chars.byId(checkInView.characterId) ?? null);
const persona = computed(() => checkInPersona(checkInView.characterId));
// 每次打开时重新看一下 API 接通没有
const canTalk = computed(() => (checkInView.open && character.value ? checkInStatus(character.value) : { ok: false as const, reason: '' }));
const note = computed<ParallelNote | null>(() => (checkInView.open && character.value ? (checkInNoteOf(character.value.id) ?? null) : null));
const opening = ref(false);
const openError = ref('');
const text = ref('');
const scroller = ref<HTMLElement | null>(null);

const today = computed(() => parallelToday());
const dateText = computed(() => anniversaryDayLabel(today.value));

/** 你今天的安排：写了时间的按时间排，随时做的接在后面 */
const entries = computed(() => {
  if (!checkInView.open) return [];
  const list = myEntries(persona.value);
  const timed = list.filter((e) => e.start !== null).sort((a, b) => (a.start as number) - (b.start as number));
  return [...timed, ...list.filter((e) => e.start === null)];
});
function timeText(e: ParallelEntry): string {
  return e.start === null ? '随时' : (e.time.split('–')[0] ?? e.time);
}

// —— 自己改：点一项就地改（时间、名字、多久、补一句）或删掉，下面能自己加一项；改法同平行时空页的"改一下""记一件事" ——

interface Draft {
  time: string;
  untimed: boolean;
  title: string;
  /** 空着 = 没写多久 */
  minutes: number | '';
  note: string;
}
const NEW = '+';
const parallel = useParallelStore();
/** 正在改的那一项的 key；NEW = 正在加的一项；null = 没在改 */
const editingKey = ref<string | null>(null);
const draft = ref<Draft>({ time: '', untimed: true, title: '', minutes: '', note: '' });
const editingEntry = computed(() => (editingKey.value && editingKey.value !== NEW ? (entries.value.find((e) => e.key === editingKey.value) ?? null) : null));

function clockOf(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
/** 待办是一件件勾的，在这里不改（同平行时空页） */
function canEdit(e: ParallelEntry): boolean {
  return e.kind !== 'todo';
}
function hasMinutes(e: ParallelEntry | null): boolean {
  return !e || e.kind === 'plan' || e.kind === 'item';
}
/** 这一项原来的"补一句"：自己记的、日程计划的是它自己的备注，家务健康是在平行时空里补的那句 */
function noteOf(e: ParallelEntry): string {
  const p = persona.value;
  if (e.kind === 'item') return parallel.itemOf(p.id, today.value, e.key.slice('item:'.length))?.note ?? '';
  if (e.kind === 'plan' && e.planIndex !== undefined) {
    const planner = usePlannerStore();
    return planner.dayOf(p.id, planner.today(p))?.items[e.planIndex]?.note ?? '';
  }
  return parallel.overrideOf(p.id, today.value, e.key)?.note ?? '';
}
function startEdit(e: ParallelEntry) {
  if (!canEdit(e)) return;
  editingKey.value = e.key;
  draft.value = {
    time: e.start !== null ? clockOf(e.start) : '',
    untimed: e.start === null,
    title: e.title,
    minutes: e.start !== null && e.end !== null && e.end > e.start ? e.end - e.start : '',
    note: noteOf(e),
  };
}
function startAdd() {
  editingKey.value = NEW;
  const now = nowDayMinute(Date.now(), useEnvironmentStore().settings.timezone);
  draft.value = { time: clockOf(Math.min(now + 60, 1439 + 240)), untimed: false, title: '', minutes: '', note: '' };
}
function cancelEdit() {
  editingKey.value = null;
}
function saveEdit() {
  const d = draft.value;
  const title = d.title.trim();
  if (!title) return showToast('写上做什么');
  const time = d.untimed ? '' : d.time;
  const minutes = Math.max(0, Math.round(Number(d.minutes)) || 0);
  const p = persona.value;
  const date = today.value;
  if (editingKey.value === NEW) {
    const it = parallel.addItem(p.id, date, { time, minutes, title, note: d.note.trim(), checklist: [] });
    if (parallel.settings.calendarSync && calendarState(p).ok) {
      void linkToCalendar(p, date, it.id).catch((err: unknown) => showToast({ message: `记上了；Google 日历没写成：${errorText(err)}`, duration: 3500 }));
    }
    editingKey.value = null;
    return;
  }
  const e = editingEntry.value;
  if (!e) return cancelEdit();
  const patch: Partial<EntryEdit> = {};
  if (time !== (e.start !== null ? clockOf(e.start) : '')) patch.time = time;
  if (title !== e.title) patch.title = title;
  if (d.note.trim() !== noteOf(e)) patch.note = d.note.trim();
  if (hasMinutes(e) && minutes !== (e.start !== null && e.end !== null ? e.end - e.start : 0)) patch.minutes = minutes;
  editingKey.value = null;
  if (!Object.keys(patch).length) return;
  const itemId = e.kind === 'item' ? e.key.slice('item:'.length) : '';
  editEntry(p, e, patch);
  // 同步过 Google 日历的：日历里那一条跟着改
  if (itemId && parallel.itemOf(p.id, date, itemId)?.calendar) {
    void syncItemCalendar(p, date, itemId).catch((err: unknown) => showToast({ message: `Google 日历没跟着改：${errorText(err)}`, duration: 3500 }));
  }
}
async function deleteEdit() {
  const e = editingEntry.value;
  if (!e) return;
  const p = persona.value;
  const what = e.kind === 'plan' ? '从今天的日程计划里删掉' : e.kind === 'item' ? '删掉' : '从今天拿掉（以后在设置里能放回来）';
  const item = e.kind === 'item' ? parallel.itemOf(p.id, today.value, e.key.slice('item:'.length)) : undefined;
  const linked = item?.calendar ? (JSON.parse(JSON.stringify(item)) as typeof item) : null;
  const ok = await showConfirmDialog({ title: `「${e.title}」`, message: `${what}？${linked ? '\nGoogle 日历里那一条也一起删掉。' : ''}`, confirmButtonText: '删掉' }).then(
    () => true,
    () => false,
  );
  if (!ok) return;
  removeEntry(p, e);
  editingKey.value = null;
  if (linked) void unlinkCalendar(p, linked).catch((err: unknown) => showToast({ message: `Google 日历里那一条没删掉：${errorText(err)}`, duration: 3500 }));
}

/** 快捷按钮：平行时空预设里"看一眼今天的快捷按钮"那一块，每行一个，点了就当你说了这句（没有这一块、关掉了就不显示） */
const quick = computed(() => {
  const preset = checkInView.open && character.value ? parallelPreset(character.value) : undefined;
  return (preset?.blocks ?? [])
    .filter((b) => b.enabled && b.triggers?.includes('parallel-quick'))
    .flatMap((b) => b.content.split('\n'))
    .map((l) => l.trim())
    .filter(Boolean);
});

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
    text.value = '';
    editingKey.value = null;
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

// —— 什么时候自己弹：App 启动好了（本机数据读完、定下正陪着你的角色以后）、回到前台、每分钟的时钟走一格（过了凌晨 4 点）、
// 从通话这类页面（路由上标了 busy）出来的时候，各看一次 ——
function check() {
  if (!startup.ready || checkInView.open || document.visibilityState !== 'visible' || route.meta.busy) return;
  const c = checkInDue();
  if (!c) return;
  markCheckedIn();
  showCheckIn(c.id);
}
function onVisible() {
  if (document.visibilityState === 'visible') check();
}
onMounted(() => {
  check();
  document.addEventListener('visibilitychange', onVisible);
});
onBeforeUnmount(() => document.removeEventListener('visibilitychange', onVisible));
watch(() => startup.ready, check);
watch(() => useProactiveStore().clock, check);
watch(() => route.meta.busy, check);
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

        <!-- 她的开场（她写了才有） -->
        <div v-if="note || opening" class="bubble her" data-testid="daily-checkin-opening">
          <template v-if="note">{{ note.text }}</template>
          <span v-else class="typing" aria-label="在写"><i /><i /><i /></span>
        </div>
        <p v-if="openError" class="ci-warn">
          {{ character.name }}没说上话：{{ openError }}
          <button type="button" class="ci-link" @click="begin">再试</button>
        </p>

        <!-- 你今天的安排 -->
        <div class="day" data-testid="daily-checkin-day">
          <div v-if="!entries.length && editingKey !== NEW" class="day-empty">今天还没有安排</div>
          <div v-for="e in entries" :key="e.key" class="day-item" :class="{ editing: editingKey === e.key }">
            <form v-if="editingKey === e.key" class="ed" data-testid="daily-checkin-edit" @submit.prevent="saveEdit">
              <div class="ed-line">
                <input v-if="!draft.untimed" v-model="draft.time" type="time" class="ed-input ed-time num" aria-label="什么时候" />
                <button v-else type="button" class="ed-input ed-time ed-anytime" @click="draft.untimed = false">随时</button>
                <input v-model="draft.title" class="ed-input flex-1 min-w-0" maxlength="60" placeholder="做什么" aria-label="做什么" />
              </div>
              <div class="ed-line">
                <button type="button" class="ed-chip" :class="{ on: draft.untimed }" :aria-pressed="draft.untimed" @click="draft.untimed = !draft.untimed"><span class="i-lucide-infinity" />不定时</button>
                <template v-if="hasMinutes(e)">
                  <input v-model.number="draft.minutes" type="number" min="0" step="5" inputmode="numeric" class="ed-input ed-min num" placeholder="多久" aria-label="大概多久（分钟）" />
                  <span class="ed-unit">分钟</span>
                </template>
              </div>
              <input v-model="draft.note" class="ed-input" maxlength="80" placeholder="补一句（可以不写）" aria-label="补一句" />
              <div class="ed-actions">
                <button type="button" class="ed-del" @click="deleteEdit"><span class="i-lucide-trash-2" />{{ e.kind === 'plan' || e.kind === 'item' ? '删掉' : '今天不做' }}</button>
                <button type="button" class="ed-cancel" @click="cancelEdit">算了</button>
                <van-button size="small" round type="primary" native-type="submit" class="ed-save" data-testid="daily-checkin-save">保存</van-button>
              </div>
            </form>
            <button v-else type="button" class="day-row" :class="{ done: e.done }" :disabled="!!editingKey || !canEdit(e)" @click="startEdit(e)">
              <span class="day-time num">{{ timeText(e) }}</span>
              <span class="day-title">{{ e.title }}</span>
              <span v-if="e.done" class="i-lucide-check day-done" aria-label="做完了" />
              <span v-else-if="canEdit(e)" class="i-lucide-pencil-line day-pen" aria-hidden="true" />
            </button>
          </div>
          <form v-if="editingKey === NEW" class="ed" data-testid="daily-checkin-add-form" @submit.prevent="saveEdit">
            <div class="ed-line">
              <input v-if="!draft.untimed" v-model="draft.time" type="time" class="ed-input ed-time num" aria-label="什么时候" />
              <button v-else type="button" class="ed-input ed-time ed-anytime" @click="draft.untimed = false">随时</button>
              <input v-model="draft.title" class="ed-input flex-1 min-w-0" maxlength="60" placeholder="做什么" aria-label="做什么" />
            </div>
            <div class="ed-line">
              <button type="button" class="ed-chip" :class="{ on: draft.untimed }" :aria-pressed="draft.untimed" @click="draft.untimed = !draft.untimed"><span class="i-lucide-infinity" />不定时</button>
              <input v-model.number="draft.minutes" type="number" min="0" step="5" inputmode="numeric" class="ed-input ed-min num" placeholder="多久" aria-label="大概多久（分钟）" />
              <span class="ed-unit">分钟</span>
            </div>
            <input v-model="draft.note" class="ed-input" maxlength="80" placeholder="补一句（可以不写）" aria-label="补一句" />
            <div class="ed-actions">
              <button type="button" class="ed-cancel" @click="cancelEdit">算了</button>
              <van-button size="small" round type="primary" native-type="submit" class="ed-save" data-testid="daily-checkin-save">记上</van-button>
            </div>
            </form>
          <button v-else-if="!editingKey" type="button" class="day-add" data-testid="daily-checkin-add" @click="startAdd"><span class="i-lucide-plus" />自己加一项</button>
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
          <div v-if="!note.replies.length && quick.length" class="quick" data-testid="daily-checkin-quick">
            <button v-for="q in quick" :key="q" type="button" class="quick-chip" :disabled="state.busy" @click="send(q)">{{ q }}</button>
          </div>
          <form class="say" @submit.prevent="send()">
            <input v-model="text" class="input flex-1" :placeholder="`想怎么改，跟${character.pronoun}说`" enterkeyhint="send" data-testid="daily-checkin-input" />
            <button type="submit" class="send" :disabled="!text.trim() || state.busy" aria-label="发送"><span class="i-lucide-send" /></button>
          </form>
        </template>
        <p v-else-if="!canTalk.ok" class="text-[12px] text-ink-3 mb-2">现在跟{{ character.name }}说不上话：{{ canTalk.reason }}。上面的安排可以点开自己改。</p>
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
.day-item + .day-item {
  border-top: 1px solid var(--border);
}
.day-row {
  display: flex;
  align-items: baseline;
  gap: 10px;
  width: 100%;
  padding: 5px 0;
  font-size: 13.5px;
  line-height: 1.5;
  text-align: left;
  color: inherit;
}
.day-row:disabled {
  opacity: 1;
}
.day-pen {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--ink-3);
  opacity: 0.6;
}
.ed {
  display: grid;
  gap: 8px;
  margin: 6px -4px;
  padding: 10px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid color-mix(in srgb, var(--her) 30%, var(--border));
  box-shadow: 0 6px 18px -12px color-mix(in srgb, var(--her) 70%, transparent);
  animation: ed-in 0.18s ease-out;
}
@keyframes ed-in {
  from {
    opacity: 0;
    transform: translateY(-3px);
  }
}
.day-item.editing,
.day-item.editing + .day-item {
  /* 正在改的那一项上下不画分隔线，卡片自己有边 */
  border-top-color: transparent;
}
.ed-line {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ed-input {
  width: 100%;
  height: 36px;
  padding: 0 11px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: var(--panel);
  color: var(--ink);
  font-size: 14px;
  outline: none;
  transition: border-color 0.15s, background 0.15s;
}
.ed-input:focus {
  border-color: color-mix(in srgb, var(--her) 55%, var(--border));
  background: var(--surface);
}
.ed-input::placeholder {
  color: var(--ink-3);
}
.ed-time {
  flex: 0 0 92px;
  width: 92px;
  padding: 0 8px;
  text-align: center;
}
.ed-anytime {
  color: var(--ink-2);
  font-size: 13px;
}
.ed-min {
  flex: 0 0 64px;
  width: 64px;
  text-align: center;
  -moz-appearance: textfield;
}
.ed-min::-webkit-outer-spin-button,
.ed-min::-webkit-inner-spin-button {
  margin: 0;
  -webkit-appearance: none;
}
.ed-unit {
  font-size: 12.5px;
  color: var(--ink-3);
}
.ed-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  margin-right: auto;
  padding: 0 11px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 12.5px;
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}
.ed-chip.on {
  background: color-mix(in srgb, var(--her) 18%, var(--panel));
  color: var(--ink);
}
.ed-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 2px;
}
.ed-del {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  color: var(--ink-3);
  transition: color 0.15s;
}
.ed-del:active {
  color: var(--bad);
}
.ed-cancel {
  margin-left: auto;
  font-size: 13px;
  color: var(--ink-2);
}
.ed-save {
  min-width: 64px;
}
.day-add {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 7px 0 4px;
  border-top: 1px solid var(--border);
  font-size: 13px;
  color: var(--accent-ink);
}
.day-empty + .day-add {
  border-top: none;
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
  margin: 0 -16px 8px;
  padding: 0 16px;
  overflow-x: auto;
  scrollbar-width: none;
}
.quick::-webkit-scrollbar {
  display: none;
}
.quick-chip {
  flex-shrink: 0;
  height: 30px;
  padding: 0 12px;
  border-radius: 99px;
  border: 1px solid color-mix(in srgb, var(--her) 26%, var(--border));
  background: color-mix(in srgb, var(--her) 10%, var(--surface));
  color: var(--ink);
  font-size: 13px;
  white-space: nowrap;
  transition: background 0.15s;
}
.quick-chip:active {
  background: color-mix(in srgb, var(--her) 22%, var(--surface));
}
.quick-chip:disabled {
  opacity: 0.5;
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
