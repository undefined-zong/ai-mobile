<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { uid } from '@/utils/id';
import MindArt from './MindArt.vue';
import { timeLabel, type MindDone } from './util';

/**
 * 烦恼匣子：把烦心事锁进匣子，定好哪天拿出来（今晚 9 点、明天、三天后、一周后）。
 * 到了时候拿出来，写怎么处理的：处理掉了就收起来，还挂着就再锁一次。
 */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const now = ref(Date.now());
const tick = window.setInterval(() => (now.value = Date.now()), 30_000);
onBeforeUnmount(() => clearInterval(tick));

/** 今晚 9 点（过了 9 点就是明晚） */
function tonight(): number {
  const d = new Date();
  d.setHours(21, 0, 0, 0);
  if (d.getTime() <= Date.now() + 10 * 60_000) d.setDate(d.getDate() + 1);
  return d.getTime();
}
const WHENS = [
  { key: 'tonight', label: '今晚 9 点', at: tonight },
  { key: 'tomorrow', label: '明天这时候', at: () => Date.now() + 86400_000 },
  { key: 'three', label: '三天后', at: () => Date.now() + 3 * 86400_000 },
  { key: 'week', label: '一周后', at: () => Date.now() + 7 * 86400_000 },
] as const;
const when = ref<(typeof WHENS)[number]['key']>('tonight');
const text = ref('');
const shaking = ref(false);
function lock() {
  const t = text.value.trim();
  if (!t) return;
  const w = WHENS.find((x) => x.key === when.value)!;
  const openAfter = w.at();
  store.data.worries.unshift({ id: uid('wr'), text: t.slice(0, 300), openAfter, openedAt: null, outcome: '', settled: false, at: Date.now() });
  text.value = '';
  shaking.value = true;
  setTimeout(() => (shaking.value = false), 600);
  emit('done', { text: `往烦恼匣子里锁了一件事：${t.slice(0, 120)}；定在${timeLabel(openAfter)}拿出来处理` });
}

const locked = computed(() => store.data.worries.filter((w) => !w.openedAt && w.openAfter > now.value));
const due = computed(() => store.data.worries.filter((w) => !w.openedAt && w.openAfter <= now.value));
const opened = computed(() => store.data.worries.filter((w) => w.openedAt).slice(0, 20));

const working = ref<string | null>(null);
const outcome = ref('');
function take(id: string) {
  working.value = id;
  outcome.value = '';
}
function settle(id: string, settled: boolean) {
  const w = store.data.worries.find((x) => x.id === id);
  if (!w) return;
  if (settled) {
    w.openedAt = Date.now();
    w.outcome = outcome.value.trim().slice(0, 300);
    w.settled = true;
    emit('done', { text: `从烦恼匣子里拿出「${w.text.slice(0, 60)}」处理掉了${w.outcome ? `：${w.outcome}` : ''}` });
  } else {
    // 还挂着：写下这次做到哪，明天这时候再拿出来
    w.outcome = outcome.value.trim().slice(0, 300) || w.outcome;
    w.openAfter = Date.now() + 86400_000;
  }
  working.value = null;
}
</script>

<template>
  <div>
    <div class="m-box flex flex-col items-center">
      <div class="box-art" :class="{ shake: shaking }"><MindArt name="worry" :size="110" /></div>
      <div class="text-[14px] mt-1">匣子里锁着 {{ locked.length + due.length }} 件</div>
    </div>

    <div class="m-box mt-3">
      <textarea v-model="text" class="m-textarea" placeholder="压在心上的那件事" maxlength="300" />
      <div class="m-label">哪天拿出来处理</div>
      <div class="m-chips">
        <button v-for="w in WHENS" :key="w.key" type="button" class="m-chip" :class="{ on: when === w.key }" @click="when = w.key">{{ w.label }}</button>
      </div>
      <button type="button" class="m-btn block mt-3" :disabled="!text.trim()" @click="lock"><span class="i-lucide-lock" />锁进匣子</button>
    </div>

    <template v-if="due.length">
      <div class="m-section">到时候了 <small>拿出来处理</small></div>
      <div v-for="w in due" :key="w.id" class="m-box due">
        <div class="text-[15px] leading-relaxed whitespace-pre-wrap">{{ w.text }}</div>
        <div class="m-meta mt-1">{{ timeLabel(w.at) }} 锁进去{{ w.outcome ? ` · 上次做到：${w.outcome}` : '' }}</div>
        <template v-if="working === w.id">
          <input v-model="outcome" class="m-input mt-2" placeholder="怎么处理的、做到哪了" maxlength="300" />
          <div class="m-row mt-2">
            <button type="button" class="m-btn soft small" @click="settle(w.id, false)">还挂着，明天再拿</button>
            <span class="flex-1" />
            <button type="button" class="m-btn small" @click="settle(w.id, true)">处理掉了</button>
          </div>
        </template>
        <button v-else type="button" class="m-btn small mt-2" @click="take(w.id)"><span class="i-lucide-lock-open" />拿出来</button>
      </div>
    </template>

    <template v-if="locked.length">
      <div class="m-section">锁着的</div>
      <div v-for="w in locked" :key="w.id" class="m-box m-row">
        <span class="i-lucide-lock text-[var(--m-ink-3)]" />
        <span class="flex-1 text-[14px] truncate blur">{{ w.text }}</span>
        <span class="m-meta shrink-0">{{ timeLabel(w.openAfter) }}</span>
      </div>
    </template>

    <template v-if="opened.length">
      <div class="m-section">处理掉的</div>
      <div v-for="w in opened" :key="w.id" class="m-box">
        <div class="m-row"><span class="i-lucide-circle-check text-[var(--m-good)]" /><span class="flex-1 text-[14px]">{{ w.text }}</span></div>
        <div v-if="w.outcome" class="m-meta mt-1">{{ w.outcome }}</div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.box-art.shake {
  animation: shake 0.6s ease-in-out;
}
@keyframes shake {
  20% {
    transform: rotate(-6deg);
  }
  40% {
    transform: rotate(5deg) translateY(-3px);
  }
  60% {
    transform: rotate(-3deg);
  }
  80% {
    transform: rotate(2deg);
  }
}
.due {
  background: #fbf3df;
}
.blur {
  filter: blur(3px);
  user-select: none;
}
</style>
