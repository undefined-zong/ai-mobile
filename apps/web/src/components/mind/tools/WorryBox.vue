<script setup lang="ts">
import { shiftDate, WORRY_OUTCOMES, type Worry, type WorryOutcome } from '@app/shared';
import { computed, ref } from 'vue';
import MindArt from '../MindArt.vue';
import MindSheet from '../MindSheet.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel, shortDay } from '../util';
import { useMindStore } from '@/stores/mind';

/**
 * 烦恼匣子：把烦恼写下来封进匣子，定好哪天打开。到日子打开，记下它后来怎样（真的发生了 / 比想的好 / 早就过去了）；
 * 打开过的越多，越看得清烦恼和后来的差距。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const today = computed(() => mind.today);

const text = ref('');
const after = ref(7);
const AFTER = [
  { days: 3, label: '3 天后' },
  { days: 7, label: '一周后' },
  { days: 14, label: '两周后' },
  { days: 30, label: '一个月后' },
];
const sealing = ref(false);
function seal() {
  mind.addWorry(text.value, shiftDate(today.value, after.value));
  text.value = '';
  sealing.value = true;
  setTimeout(() => (sealing.value = false), 1000);
}

const due = computed(() => data.value.worries.filter((w) => !w.openedAt && w.openOn <= today.value));
const sealed = computed(() => data.value.worries.filter((w) => !w.openedAt && w.openOn > today.value).sort((a, b) => a.openOn.localeCompare(b.openOn)));
const opened = computed(() => data.value.worries.filter((w) => w.openedAt).sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0)));
const lighter = computed(() => opened.value.filter((w) => w.outcome !== 'happened').length);

// —— 打开 ——
const opening = ref<Worry | null>(null);
const outcome = ref<WorryOutcome>('better');
const note = ref('');
const sheet = computed({ get: () => !!opening.value, set: (v) => !v && (opening.value = null) });
function open(w: Worry) {
  opening.value = w;
  outcome.value = 'better';
  note.value = '';
}
const justOpened = ref<Worry | null>(null);
function saveOpen() {
  const w = opening.value;
  if (!w) return;
  mind.openWorry(w.id, outcome.value, note.value);
  justOpened.value = data.value.worries.find((x) => x.id === w.id) ?? null;
  opening.value = null;
}
const outLabel = (k?: WorryOutcome) => WORRY_OUTCOMES.find((o) => o.key === k)?.label ?? '';
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center">
      <MindArt name="box" :size="120" class="mx-auto box" :class="{ seal: sealing }" />
      <div class="text-[18px] font-800 mt-1">匣子里封着 {{ sealed.length + due.length }} 件烦恼</div>
      <div v-if="opened.length" class="mind-muted mt-1">打开过的 {{ opened.length }} 件里，{{ lighter }} 件后来比想的轻</div>
    </section>

    <template v-if="due.length">
      <div class="mind-h">到日子了，打开看看</div>
      <section v-for="w in due" :key="w.id" class="mind-card due">
        <div class="flex-1 min-w-0">
          <div class="font-800">{{ shortDay(w.date) }}封进去的</div>
          <div class="mind-muted">说好{{ dayLabel(w.openOn, today) }}打开</div>
        </div>
        <button class="mind-btn small" @click="open(w)"><span class="i-lucide-package-open" />打开</button>
      </section>
    </template>

    <section v-if="justOpened" class="mind-card mt-3.5 text-center">
      <div class="text-[16px] font-800">「{{ justOpened.text }}」</div>
      <div class="mind-muted mt-1">后来：{{ outLabel(justOpened.outcome) }}</div>
      <div class="flex gap-2 justify-center mt-3 flex-wrap">
        <ShareToHer tool="worry-box" :text="`打开了烦恼匣子：「${justOpened.text}」，后来${outLabel(justOpened.outcome)}${justOpened.after ? `。${justOpened.after}` : ''}`" />
        <button class="mind-btn soft" @click="justOpened = null">好</button>
      </div>
    </section>

    <label class="mind-label">写下一个烦恼</label>
    <textarea v-model="text" class="mind-field" rows="3" maxlength="300" placeholder="在担心什么，越具体越好" />
    <label class="mind-label">哪天打开</label>
    <div class="mind-chips">
      <button v-for="a in AFTER" :key="a.days" class="mind-chip" :class="{ on: after === a.days }" @click="after = a.days">{{ a.label }}</button>
    </div>
    <button class="mind-btn block mt-4" :disabled="!text.trim()" @click="seal"><span class="i-lucide-package" />封进匣子</button>

    <template v-if="sealed.length">
      <div class="mind-h">封着的</div>
      <section class="mind-card">
        <div v-for="w in sealed" :key="w.id" class="mind-row py-1.5">
          <span class="i-lucide-lock text-[16px] text-[var(--m-ink-3)]" />
          <span class="flex-1 hush">{{ w.text }}</span>
          <span class="mind-muted shrink-0">{{ dayLabel(w.openOn, today) }}打开</span>
        </div>
      </section>
    </template>

    <template v-if="opened.length">
      <div class="mind-h">打开过的</div>
      <section v-for="w in opened.slice(0, 30)" :key="w.id" class="mind-card op">
        <div class="font-700">{{ w.text }}</div>
        <div class="flex items-center gap-2 mt-2">
          <span class="out-tag" :class="w.outcome">{{ outLabel(w.outcome) }}</span>
          <span class="mind-muted">{{ shortDay(w.date) }} → {{ w.openedAt ? shortDay(mind.dayOf(w.openedAt)) : '' }}</span>
        </div>
        <div v-if="w.after" class="text-[14px] mt-2 text-[var(--m-ink-2)]">{{ w.after }}</div>
      </section>
    </template>

    <MindSheet v-model:open="sheet" title="打开匣子">
      <template v-if="opening">
        <div class="paper-note">{{ opening.text }}</div>
        <div class="mind-muted mt-2">{{ shortDay(opening.date) }}写下的</div>
        <label class="mind-label">后来怎样了</label>
        <div class="mind-chips">
          <button v-for="o in WORRY_OUTCOMES" :key="o.key" class="mind-chip" :class="{ on: outcome === o.key }" @click="outcome = o.key">{{ o.label }}</button>
        </div>
        <textarea v-model="note" class="mind-field mt-3" rows="3" maxlength="300" placeholder="实际发生了什么" />
        <button class="mind-btn block mt-4" @click="saveOpen">记下</button>
      </template>
    </MindSheet>
  </div>
</template>

<style scoped>
.box.seal {
  animation: box-seal 0.9s var(--ease);
}
@keyframes box-seal {
  20% {
    transform: translateY(-14px) rotate(-6deg);
  }
  55% {
    transform: translateY(3px) scale(1.04, 0.96);
  }
}
.due {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #fbe7c4;
}
.due + .due {
  margin-top: 10px;
}
.hush {
  filter: blur(4px);
  user-select: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.op {
  padding: 16px 18px;
}
.op + .op {
  margin-top: 10px;
}
.out-tag {
  padding: 2px 10px;
  border-radius: 99px;
  font-size: 12.5px;
  font-weight: 800;
  background: var(--m-paper);
}
.out-tag.better,
.out-tag.faded {
  background: #e3f2e4;
}
.out-tag.happened {
  background: #fbe4da;
}
.paper-note {
  padding: 18px;
  border-radius: 6px 20px 20px 20px;
  background: var(--m-paper);
  border: 2.5px solid var(--m-ink);
  font-size: 17px;
  line-height: 1.6;
  font-weight: 700;
}
</style>
