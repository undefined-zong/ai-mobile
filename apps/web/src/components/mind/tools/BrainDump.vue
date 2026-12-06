<script setup lang="ts">
import type { DumpPile } from '@app/shared';
import { computed, nextTick, ref } from 'vue';
import MindArt from '../MindArt.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel } from '../util';
import { useMindStore } from '@/stores/mind';

/**
 * 思绪清空：先把脑子里的念头一条条倒出来（每条变成一个泡泡飘着），倒完再一个个分：现在做、之后做、放走（泡泡啪一下破掉）。
 * 分完摆出"现在做"的清单能打勾；最近一次的清单一直留在这页上。
 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);

type Phase = 'pour' | 'sort' | 'list';
const phase = ref<Phase>('list');
const drafts = ref<{ id: number; text: string }[]>([]);
const line = ref('');
const input = ref<HTMLInputElement | null>(null);
let seq = 0;
function pour() {
  const t = line.value.trim();
  if (!t) return;
  drafts.value.push({ id: ++seq, text: t.slice(0, 120) });
  line.value = '';
  void nextTick(() => input.value?.focus());
}
function startPour() {
  drafts.value = [];
  phase.value = 'pour';
  void nextTick(() => input.value?.focus());
}

const dumpId = ref<string | null>(null);
function doneDumping() {
  if (line.value.trim()) pour();
  if (!drafts.value.length) return;
  dumpId.value = mind.addDump(drafts.value.map((d) => d.text));
  phase.value = 'sort';
}
const current = computed(() => data.value.dumps.find((d) => d.id === dumpId.value) ?? data.value.dumps.at(-1) ?? null);
const unsorted = computed(() => current.value?.items.filter((i) => !i.pile) ?? []);
const popping = ref<string | null>(null);
function sort(itemId: string, pile: DumpPile) {
  if (!current.value) return;
  const id = current.value.id;
  if (pile === 'let-go') {
    popping.value = itemId;
    setTimeout(() => {
      mind.sortDump(id, itemId, pile);
      popping.value = null;
      if (!unsorted.value.length) phase.value = 'list';
    }, 380);
    return;
  }
  mind.sortDump(id, itemId, pile);
  if (!unsorted.value.length) phase.value = 'list';
}

const nowItems = computed(() => current.value?.items.filter((i) => i.pile === 'now') ?? []);
const laterItems = computed(() => current.value?.items.filter((i) => i.pile === 'later') ?? []);
const goneCount = computed(() => current.value?.items.filter((i) => i.pile === 'let-go').length ?? 0);
const shareText = computed(() => `现在做：${nowItems.value.map((i) => `${i.text}${i.done ? '（做完了）' : ''}`).join('、') || '无'}\n之后做：${laterItems.value.map((i) => i.text).join('、') || '无'}\n放走了 ${goneCount.value} 个念头`);

/** 泡泡在区域里的位置（按顺序错开） */
function spot(i: number) {
  const cols = [8, 52, 28, 66, 14, 44];
  return { left: `${cols[i % cols.length]}%`, top: `${8 + ((i * 37) % 70)}%`, animationDelay: `0s, ${(i % 5) * 0.4}s` };
}
</script>

<template>
  <div class="mind-scroll">
    <!-- 倒出来 -->
    <template v-if="phase === 'pour'">
      <div class="text-center mb-2">
        <div class="text-[20px] font-800">把脑子里的全倒出来</div>
        <div class="mind-muted">想到什么写什么，一条一个泡泡，写完按回车</div>
      </div>
      <div class="pool">
        <span v-for="(d, i) in drafts" :key="d.id" class="bub" :style="spot(i)">{{ d.text }}</span>
        <MindArt v-if="!drafts.length" name="bubbles" :size="110" class="m-auto opacity-60" />
      </div>
      <form class="flex gap-2 mt-3" @submit.prevent="pour">
        <input ref="input" v-model="line" class="mind-field flex-1" maxlength="120" enterkeyhint="enter" placeholder="作业、待回的消息、要买的东西、那句话……" />
        <button class="mind-btn small" :disabled="!line.trim()">放进去</button>
      </form>
      <button class="mind-btn block mt-3" :disabled="!drafts.length && !line.trim()" @click="doneDumping">倒完了（{{ drafts.length }}）</button>
    </template>

    <!-- 分一分 -->
    <template v-else-if="phase === 'sort' && unsorted.length">
      <div class="text-center mb-3">
        <div class="text-[20px] font-800">一个个分好</div>
        <div class="mind-muted">还剩 {{ unsorted.length }} 个</div>
      </div>
      <section v-for="it in unsorted" :key="it.id" class="mind-card sort" :class="{ pop: popping === it.id }">
        <div class="text-[16.5px] font-700">{{ it.text }}</div>
        <div class="grid grid-cols-3 gap-2 mt-3">
          <button class="pile now" @click="sort(it.id, 'now')"><span class="i-lucide-zap" />现在做</button>
          <button class="pile later" @click="sort(it.id, 'later')"><span class="i-lucide-calendar" />之后做</button>
          <button class="pile go" @click="sort(it.id, 'let-go')"><span class="i-lucide-wind" />放走</button>
        </div>
      </section>
    </template>

    <!-- 清单 -->
    <template v-else>
      <section class="mind-card paper text-center">
        <MindArt name="bubbles" :size="96" class="mx-auto" />
        <div class="text-[18px] font-800 mt-1">脑子里的念头全倒出来</div>
        <button class="mind-btn block mt-4" @click="startPour"><span class="i-lucide-plus" />开始清空</button>
      </section>

      <template v-if="current">
        <div class="mind-h">{{ dayLabel(current.date, mind.today) }}清出来的<span class="mind-h-side">放走了 {{ goneCount }} 个</span></div>
        <section class="mind-card">
          <div class="font-800 mb-1">现在做</div>
          <div v-if="!nowItems.length" class="mind-muted">这次全部排到之后</div>
          <button v-for="i in nowItems" :key="i.id" class="todo" :class="{ done: i.done }" @click="mind.toggleDumpDone(current.id, i.id)">
            <span class="box"><span v-if="i.done" class="i-lucide-check" /></span>
            <span class="flex-1 text-left">{{ i.text }}</span>
          </button>
          <div class="font-800 mt-4 mb-1">之后做</div>
          <div v-if="!laterItems.length" class="mind-muted">无</div>
          <div v-for="i in laterItems" :key="i.id" class="later-row">· {{ i.text }}</div>
          <div v-if="unsorted.length" class="mt-4">
            <button class="mind-btn soft small" @click="phase = 'sort'">还剩 {{ unsorted.length }} 个待分</button>
          </div>
        </section>
        <div class="flex justify-end mt-3"><ShareToHer tool="brain-dump" :text="shareText" /></div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.pool {
  position: relative;
  height: 300px;
  border-radius: 28px;
  background: linear-gradient(180deg, #eaf6fb, #f8f6ee);
  border: 2.5px solid var(--m-line);
  overflow: hidden;
  display: flex;
}
.bub {
  position: absolute;
  max-width: 46%;
  padding: 8px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.85);
  border: 2.5px solid #9cc7e8;
  font-size: 14px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  animation: bub-in 0.4s var(--ease) both, bub-float 4s ease-in-out infinite;
}
@keyframes bub-in {
  from {
    transform: scale(0.3);
    opacity: 0;
  }
}
@keyframes bub-float {
  50% {
    translate: 0 -10px;
  }
}
.sort {
  transition: transform 0.35s var(--ease), opacity 0.35s;
}
.sort + .sort {
  margin-top: 10px;
}
.sort.pop {
  transform: scale(1.12);
  opacity: 0;
}
.pile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 0;
  border-radius: 18px;
  font-size: 13.5px;
  font-weight: 800;
  border: 2.5px solid var(--m-ink);
}
.pile.now {
  background: var(--m-yellow);
}
.pile.later {
  background: #dceef9;
}
.pile.go {
  background: var(--m-paper);
}
.todo {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 0;
  font-size: 15.5px;
}
.todo.done span:last-child {
  text-decoration: line-through;
  color: var(--m-ink-3);
}
.box {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  border: 2.5px solid var(--m-ink);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--m-paper);
  flex-shrink: 0;
}
.todo.done .box {
  background: var(--m-green);
  border-color: var(--m-green);
  color: #fff;
}
.later-row {
  padding: 4px 0;
  font-size: 15px;
  color: var(--m-ink-2);
}
</style>
