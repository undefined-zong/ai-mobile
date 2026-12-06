<script setup lang="ts">
import { computed, ref } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { dayLabel, type MindDone } from './util';

/**
 * 思维侦探：把缠着你的事立案。线索 = 查到的事实（发生了什么、谁、哪天、多少），
 * 下一步 = 一件具体要做的事和期限，办完写一句怎么办成的、结案。
 * 叫上Ta时能"拿给Ta一起查"：带着案卷去 AI 心理咨询。
 */
const props = defineProps<{ canTalk: boolean }>();
const emit = defineEmits<{ done: [MindDone]; talk: [string] }>();
const store = useWellnessStore();

const newTitle = ref('');
const openId = ref<string | null>(null);
const current = computed(() => store.data.cases.find((c) => c.id === openId.value) ?? null);
function create() {
  const t = newTitle.value.trim();
  if (!t) return;
  openId.value = store.addCase(t.slice(0, 80)).id;
  newTitle.value = '';
}

const fact = ref('');
function addFact() {
  const c = current.value;
  const f = fact.value.trim();
  if (!c || !f) return;
  c.facts.push(f.slice(0, 160));
  fact.value = '';
}
function removeFact(i: number) {
  current.value?.facts.splice(i, 1);
}
const moveSet = ref(false);
function saveMove(v: string) {
  const c = current.value;
  if (!c) return;
  const first = !c.move && !!v.trim();
  c.move = v.trim().slice(0, 160);
  if (first && !moveSet.value) {
    moveSet.value = true;
    emit('done', { text: `思维侦探立了一案「${c.title}」：线索 ${c.facts.length} 条${c.facts.length ? `（${c.facts.slice(0, 3).join('；')}）` : ''}，下一步：${c.move}${c.due ? `，期限 ${c.due}` : ''}` });
  }
}
const verdict = ref('');
function close() {
  const c = current.value;
  if (!c) return;
  c.closedAt = Date.now();
  c.verdict = verdict.value.trim().slice(0, 200);
  emit('done', { text: `思维侦探结案「${c.title}」${c.verdict ? `：${c.verdict}` : ''}` });
  verdict.value = '';
  openId.value = null;
}
function reopen() {
  if (current.value) current.value.closedAt = null;
}
function remove() {
  store.data.cases = store.data.cases.filter((c) => c.id !== openId.value);
  openId.value = null;
}
function talk() {
  const c = current.value;
  if (!c) return;
  emit('talk', [`帮我一起查这个案子：「${c.title}」`, c.facts.length ? `线索：${c.facts.join('；')}` : '', c.move ? `我打算的下一步：${c.move}${c.due ? `（${c.due} 前）` : ''}` : ''].filter(Boolean).join('\n'));
}

const open = computed(() => store.data.cases.filter((c) => !c.closedAt));
const closed = computed(() => store.data.cases.filter((c) => c.closedAt).slice(0, 20));
const overdue = (due: string) => !!due && due < store.today;
</script>

<template>
  <div>
    <template v-if="!current">
      <div class="m-box">
        <div class="text-[14px] font-700">立案：哪件事缠着你？</div>
        <div class="m-row mt-2">
          <input v-model="newTitle" class="m-input flex-1" placeholder="例如：组会要讲的东西还没准备" maxlength="80" @keydown.enter="create" />
          <button type="button" class="m-btn small" :disabled="!newTitle.trim()" @click="create">立案</button>
        </div>
      </div>
      <div class="m-section">在办的 <small>{{ open.length }} 件</small></div>
      <div v-if="!open.length" class="m-empty">手上没有在办的案子。</div>
      <button v-for="c in open" :key="c.id" type="button" class="case" @click="openId = c.id">
        <span class="i-lucide-folder-search text-[20px] text-[var(--m-accent)]" />
        <span class="flex-1 min-w-0 text-left">
          <span class="block font-700 text-[15px] truncate">{{ c.title }}</span>
          <span class="block m-meta mt-0.5 truncate">{{ c.move ? `下一步：${c.move}` : `线索 ${c.facts.length} 条，下一步还空着` }}</span>
        </span>
        <span v-if="c.due" class="due" :class="{ late: overdue(c.due) }">{{ c.due === store.today ? '今天' : dayLabel(c.due) }}</span>
      </button>
      <template v-if="closed.length">
        <div class="m-section">结了的</div>
        <button v-for="c in closed" :key="c.id" type="button" class="case done" @click="openId = c.id">
          <span class="i-lucide-badge-check text-[20px] text-[var(--m-good)]" />
          <span class="flex-1 min-w-0 text-left">
            <span class="block text-[14.5px] truncate">{{ c.title }}</span>
            <span v-if="c.verdict" class="block m-meta mt-0.5 truncate">{{ c.verdict }}</span>
          </span>
        </button>
      </template>
    </template>

    <template v-else>
      <button type="button" class="m-link" @click="openId = null"><span class="i-lucide-arrow-left" /> 全部案卷</button>
      <div class="file mt-2">
        <div class="m-meta">案卷 · {{ dayLabel(store.dayOf(current.createdAt)) }} 立案{{ current.closedAt ? ` · ${dayLabel(store.dayOf(current.closedAt))} 结案` : '' }}</div>
        <div class="text-[19px] font-800 mt-1 leading-snug">{{ current.title }}</div>

        <div class="m-label">线索：查到的事实</div>
        <div v-for="(f, i) in current.facts" :key="i" class="fact">
          <span class="pin">{{ i + 1 }}</span>
          <span class="flex-1 text-[14px] leading-relaxed">{{ f }}</span>
          <button v-if="!current.closedAt" type="button" class="m-x" aria-label="删掉这条线索" @click="removeFact(i)"><span class="i-lucide-x" /></button>
        </div>
        <div v-if="!current.closedAt" class="m-row mt-2">
          <input v-model="fact" class="m-input flex-1" placeholder="一条事实：发生了什么、哪天、多少" maxlength="160" @keydown.enter="addFact" />
          <button type="button" class="m-btn soft small" :disabled="!fact.trim()" @click="addFact">记上</button>
        </div>

        <div class="m-label">下一步</div>
        <input :value="current.move" class="m-input" placeholder="一件具体要做的事" maxlength="160" :disabled="!!current.closedAt" @change="saveMove(($event.target as HTMLInputElement).value)" />
        <div class="m-row mt-2">
          <span class="m-meta">期限</span>
          <input v-model="current.due" type="date" class="m-input flex-1" :disabled="!!current.closedAt" />
        </div>

        <template v-if="!current.closedAt">
          <button v-if="props.canTalk" type="button" class="m-btn soft block mt-4" @click="talk"><span class="i-lucide-messages-square" />拿给 Ta 一起查</button>
          <div class="m-label">办成了</div>
          <input v-model="verdict" class="m-input" placeholder="一句话：怎么办成的" maxlength="200" />
          <button type="button" class="m-btn block mt-2" @click="close"><span class="i-lucide-gavel" />结案</button>
        </template>
        <template v-else>
          <div v-if="current.verdict" class="text-[14px] mt-3 leading-relaxed">结案：{{ current.verdict }}</div>
          <button type="button" class="m-btn soft block mt-4" @click="reopen">重新打开</button>
        </template>
        <button type="button" class="m-link block mx-auto mt-3" @click="remove">删掉这个案卷</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.case {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 15px 16px;
  border-radius: 22px;
  border: 0;
  background: var(--m-card);
  color: var(--m-ink);
}
.case + .case {
  margin-top: 10px;
}
.due {
  flex-shrink: 0;
  padding: 3px 10px;
  border-radius: 99px;
  background: #fffdf8;
  font-size: 12.5px;
  color: var(--m-ink-2);
}
.due.late {
  background: #d9706a;
  color: #fff;
}
.file {
  padding: 18px;
  border-radius: 8px 24px 24px 24px;
  background: #fbf3df;
  border: 1.5px solid #eadfc2;
}
.fact {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 0;
  border-bottom: 1px dashed #e3d6b4;
}
.pin {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #d9706a;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
}
</style>
