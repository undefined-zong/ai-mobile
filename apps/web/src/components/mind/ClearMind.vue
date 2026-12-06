<script setup lang="ts">
import { computed, ref } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import { uid } from '@/utils/id';
import type { MindDone } from './util';

/**
 * 思绪清空：把脑子里的事一行一件倒出来，变成飘着的泡泡；每个泡泡点开，戳破（清掉）或者变成待办。
 * 飘着的都处理完算清空一次；待办留在下面，做完打勾。
 */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const dump = ref('');
function pour() {
  const lines = dump.value
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 30);
  if (!lines.length) return;
  const now = Date.now();
  store.data.thoughts.unshift(...lines.map((text, i) => ({ id: uid('th'), text: text.slice(0, 80), state: 'open' as const, at: now + i })));
  dump.value = '';
}

const floating = computed(() => store.data.thoughts.filter((t) => t.state === 'open'));
const todos = computed(() => store.data.thoughts.filter((t) => t.state === 'todo'));
const doneTodos = computed(() => store.data.thoughts.filter((t) => t.state === 'done').slice(0, 10));
const picked = ref<string | null>(null);
const popping = ref<string | null>(null);

/** 这一轮清掉、变待办的件数：飘着的处理完时交给场景 */
let cleared = 0;
let toTodo = 0;
function handle(id: string, to: 'cleared' | 'todo') {
  const t = store.data.thoughts.find((x) => x.id === id);
  if (!t) return;
  picked.value = null;
  if (to === 'cleared') {
    popping.value = id;
    cleared += 1;
    setTimeout(() => {
      t.state = 'cleared';
      popping.value = null;
      check();
    }, 320);
    return;
  }
  toTodo += 1;
  t.state = 'todo';
  check();
}
function check() {
  if (floating.value.length || !(cleared + toTodo)) return;
  emit('done', { text: `思绪清空：戳破 ${cleared} 件，${toTodo} 件变成待办${todos.value.length ? `（${todos.value.slice(0, 5).map((t) => t.text).join('、')}）` : ''}` });
  cleared = 0;
  toTodo = 0;
}
function finishTodo(id: string) {
  const t = store.data.thoughts.find((x) => x.id === id);
  if (t) t.state = t.state === 'done' ? 'todo' : 'done';
}
/** 泡泡的大小和位置按字数、序号排，不随机跳 */
function bubbleStyle(i: number, text: string) {
  const size = Math.min(120, 64 + text.length * 3.2);
  return { width: `${size}px`, height: `${size}px`, animationDelay: `${(i % 5) * -0.9}s`, animationDuration: `${5 + (i % 3)}s` };
}
// 已经清掉的只留最近 200 个
if (store.data.thoughts.length > 300) store.data.thoughts = store.data.thoughts.filter((t, i) => t.state !== 'cleared' || i < 200);
</script>

<template>
  <div>
    <div class="m-box">
      <div class="text-[14px] font-700">脑子里在转的事，全倒出来，一行一件</div>
      <textarea v-model="dump" class="m-textarea mt-2" placeholder="周五的报告&#10;回妈妈电话&#10;那件说错的话" maxlength="2000" />
      <button type="button" class="m-btn block mt-2" :disabled="!dump.trim()" @click="pour">倒出来</button>
    </div>

    <div v-if="floating.length" class="pond mt-3">
      <div class="m-meta text-center w-full mb-1">点一个泡泡：戳破，或者变成待办</div>
      <div class="bubbles">
        <button v-for="(t, i) in floating" :key="t.id" type="button" class="bubble" :class="{ popping: popping === t.id, picked: picked === t.id }" :style="bubbleStyle(i, t.text)" @click="picked = picked === t.id ? null : t.id">
          <span>{{ t.text }}</span>
        </button>
      </div>
      <div v-if="picked" class="m-row justify-center mt-3">
        <button type="button" class="m-btn soft small" @click="handle(picked, 'cleared')"><span class="i-lucide-sparkles" />戳破</button>
        <button type="button" class="m-btn small" @click="handle(picked, 'todo')"><span class="i-lucide-list-checks" />变成待办</button>
      </div>
    </div>
    <div v-else class="m-empty">{{ store.data.thoughts.length ? '泡泡都处理完了。' : '倒出来的事会变成泡泡，飘在这里。' }}</div>

    <template v-if="todos.length || doneTodos.length">
      <div class="m-section">变成待办的 <small>{{ todos.length }} 件</small></div>
      <button v-for="t in [...todos, ...doneTodos]" :key="t.id" type="button" class="todo" :class="{ done: t.state === 'done' }" @click="finishTodo(t.id)">
        <span class="box"><span v-if="t.state === 'done'" class="i-lucide-check" /></span>
        <span class="flex-1 text-left text-[14.5px]">{{ t.text }}</span>
      </button>
    </template>
  </div>
</template>

<style scoped>
.pond {
  padding: 14px 10px 18px;
  border-radius: 26px;
  background: linear-gradient(#eef7fb, #f6fbfd);
}
.bubbles {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 8px;
}
.bubble {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
  border-radius: 50%;
  border: 2.5px solid #3a2f28;
  background: radial-gradient(circle at 30% 28%, #fff 0 12%, #e3f3fa 13% 100%);
  color: var(--m-ink);
  font-size: 12.5px;
  line-height: 1.35;
  overflow: hidden;
  animation: float 5s ease-in-out infinite;
}
.bubble span {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.bubble.picked {
  border-color: var(--m-accent);
  box-shadow: 0 0 0 4px rgba(240, 138, 60, 0.18);
}
.bubble.popping {
  animation: pop 0.32s ease-out forwards;
}
@keyframes float {
  50% {
    transform: translateY(-6px);
  }
}
@keyframes pop {
  60% {
    transform: scale(1.18);
    opacity: 0.8;
  }
  100% {
    transform: scale(1.5);
    opacity: 0;
  }
}
.todo {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 13px 16px;
  border-radius: 18px;
  border: 0;
  background: var(--m-card);
  color: var(--m-ink);
}
.todo + .todo {
  margin-top: 8px;
}
.todo.done span:not(.box) {
  color: var(--m-ink-3);
  text-decoration: line-through;
}
.box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  border: 2px solid var(--m-ink-3);
  color: #fff;
}
.todo.done .box {
  background: var(--m-good);
  border-color: var(--m-good);
}
</style>
