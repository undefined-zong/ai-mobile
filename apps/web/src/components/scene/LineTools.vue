<script setup lang="ts">
import { showConfirmDialog } from 'vant';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import MessageEditor from '@/components/chat/MessageEditor.vue';

/**
 * 点一句对话出来的那一排：编辑、重做、删除，有几个备选回复时左右切换。样子就是心跳那套，所有场景共用，不要另外写。
 * 默认插槽放气泡，点气泡时调 toggle；#extra 放这个场景自己多出来的按钮（心跳的"说过的话"）。
 * 聊天里的消息用 LineMenu（接好了聊天仓库）；不存在聊天里的对话（写作助手、王国里的人）直接用这个。
 */
const props = withDefaults(
  defineProps<{
    text: string;
    side?: 'her' | 'me';
    /** 现在能不能改（还在写的、程序写的字不能） */
    ready?: boolean;
    /** 正在重做 */
    busy?: boolean;
    swipeIndex?: number;
    swipeCount?: number;
    pronoun?: string;
    /** 一出来就展开（点了飘着的弹幕） */
    initialOpen?: boolean;
    /** 按钮上的字：心跳原来写的是「改」「重新生成」 */
    labels?: { edit: string; redo: string };
  }>(),
  { side: 'her', ready: true, busy: false, swipeIndex: 0, swipeCount: 0, pronoun: 'Ta', initialOpen: false, labels: () => ({ edit: '编辑', redo: '重做' }) },
);
const emit = defineEmits<{
  (e: 'edit', text: string): void;
  (e: 'redo'): void;
  (e: 'remove'): void;
  (e: 'swipe', dir: 1 | -1): void;
  /** 点了但这会儿没有能改的 */
  (e: 'idle'): void;
  /** 展开着、在改、在重做（true），都收起来了（false）：会自己消失的气泡这时先别走 */
  (e: 'hold', on: boolean): void;
}>();

const root = ref<HTMLElement | null>(null);
const open = ref(props.initialOpen);
const editing = ref(false);
function close() {
  open.value = false;
  editing.value = false;
}
watch(
  () => props.ready,
  (ok) => {
    if (!ok) close();
  },
);
const holding = computed(() => open.value || editing.value || props.busy);
watch(holding, (on) => emit('hold', on), { flush: 'sync' });
// 展开着就没了（删掉了、换场景）：别让外面一直等着
onBeforeUnmount(() => holding.value && emit('hold', false));

function toggle() {
  // 在气泡里选字、复制的时候不当成点
  if (window.getSelection()?.toString()) return;
  if (props.ready) open.value = !open.value;
  else emit('idle');
}
function startEdit() {
  open.value = false;
  editing.value = true;
}
function save(text: string) {
  editing.value = false;
  emit('edit', text);
}
function redo() {
  close();
  emit('redo');
}
async function remove() {
  const ok = await showConfirmDialog({
    title: '删除这条消息？',
    message: '删了以后，发给模型的聊天记录里也不会再有它。',
    confirmButtonText: '删除',
    confirmButtonColor: 'var(--bad)',
    // 王国的弹窗、全屏的画面（放映厅、擂台）里：外面的东西看不见，提示框放进里面
    teleport: root.value?.closest('dialog') ?? document.fullscreenElement ?? 'body',
  }).then(
    () => true,
    () => false,
  );
  if (!ok) return;
  close();
  emit('remove');
}
defineExpose({ close });
</script>

<template>
  <div ref="root" class="line-menu" :class="side">
    <div v-if="editing" class="line-edit" data-testid="line-edit" @click.stop @keydown.stop>
      <MessageEditor :text="text" :mine="side === 'me'" @save="save" @cancel="editing = false" />
    </div>
    <slot v-else :toggle="toggle" :open="open" :ready="ready" />
    <div v-if="busy" class="line-tools" role="status" :aria-label="`${pronoun}在重新写`">
      <span class="tool"><span class="typing-dot" /><span class="typing-dot" /><span class="typing-dot" /></span>
    </div>
    <div v-else-if="open && ready && !editing" class="line-tools" role="toolbar" aria-label="这句话" data-testid="line-tools" @click.stop @keydown.stop>
      <button type="button" class="tool" data-testid="line-edit-btn" @click="startEdit"><span class="i-lucide-pencil" />{{ labels.edit }}</button>
      <button type="button" class="tool" data-testid="line-redo" :aria-label="side === 'me' ? `重做：让${pronoun}重新回这句` : labels.redo" @click="redo"><span class="i-lucide-refresh-cw" />{{ labels.redo }}</button>
      <span v-if="swipeCount > 1" class="swipes">
        <button type="button" class="tool icon" aria-label="上一个回复" @click="emit('swipe', -1)"><span class="i-lucide-chevron-left" /></button>
        <span class="num">{{ swipeIndex + 1 }}/{{ swipeCount }}</span>
        <button type="button" class="tool icon" aria-label="下一个回复" @click="emit('swipe', 1)"><span class="i-lucide-chevron-right" /></button>
      </span>
      <slot name="extra" :close="close" />
      <button type="button" class="tool" data-testid="line-delete" @click="remove"><span class="i-lucide-trash-2" />删除</button>
    </div>
  </div>
</template>

<style scoped>
.line-menu {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  max-width: 100%;
  min-width: 0;
}
.line-menu.me {
  align-items: flex-end;
}
.line-edit {
  width: 100%;
  min-width: min(230px, 60vw);
  color: var(--ink);
  pointer-events: auto;
}
.line-tools {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  pointer-events: auto;
  animation: rise 0.2s var(--ease) both;
}
.line-menu.me .line-tools {
  justify-content: flex-end;
}
.line-tools .tool,
.line-tools .swipes,
.line-tools :slotted(.tool) {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding: 0 11px;
  border-radius: 99px;
  background: var(--veil);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  font-size: 12.5px;
  white-space: nowrap;
  box-shadow: var(--shadow-sm);
}
.line-tools .swipes {
  padding: 0 2px;
  gap: 0;
}
/* 切换备选回复：‹ n/m › 放在一个胶囊里 */
.line-tools .swipes .tool.icon {
  width: 28px;
  height: 28px;
  padding: 0;
  justify-content: center;
  background: none;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.line-tools .num {
  min-width: 2.2em;
  text-align: center;
  color: var(--ink);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
