<script setup lang="ts">
import { showToast } from 'vant';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import MessageEditor from '@/components/chat/MessageEditor.vue';
import { closeSaid, openSaid, useSaidKey, type Said } from '@/composables/useSaid';
import { useChatStore, type GenerateOptions } from '@/stores/chat';

/**
 * 场景里的对话气泡点一下能做什么：编辑、重做、删除，有几个备选回复时左右切换。
 * 所有场景的气泡都走这一个（SceneShell 的两句、StudyBubble、约会和睡前场景的对话框、弹幕、说过的话、连麦的字幕），
 * 点气泡不会离开场景。
 *
 * 气泡本身由外面画（插槽）：text 是要显示的字（跟着聊天里那条变），waiting 是正在重做、还没写出第一个字，
 * can 是现在能不能点开，tap 接到点击上。她正在说、正在写的时候点不开（外面要做别的听 busy）。
 * 重做：她的那句再出一个备选；你的那句是让她照现在的字重新回。
 */
const props = withDefaults(
  defineProps<{
    said: Said;
    side?: 'her' | 'me';
    /** 一出来就是点开的（飘着的弹幕点了以后停下来放大的那张） */
    startOpen?: boolean;
    /** 占满一整行的对话框（约会、睡前场景、剧场） */
    wide?: boolean;
    /** 不记得当时怎么写的了（重开过 App），重做时按这个来 */
    how?: () => GenerateOptions;
  }>(),
  { side: 'her', startOpen: false, wide: false, how: undefined },
);
const emit = defineEmits<{ busy: []; closed: []; deleted: [] }>();
const chat = useChatStore();

const message = computed(() => (props.said.id ? chat.list(props.said.chatId).find((m) => m.id === props.said.id) : undefined));
const stream = computed(() => chat.streams[props.said.chatId]);
const writing = computed(() => !!props.said.id && stream.value?.messageId === props.said.id);
const waiting = computed(() => writing.value && !!stream.value?.thinking);
const own = computed(() => props.said.own);
/** 改的是哪段字：聊天里那条的整条，或者不在聊天里的那一句 */
const whole = computed(() => (own.value ? props.said.text : (message.value?.text ?? '')));
/** 聊天里删掉了：气泡也不留 */
const gone = computed(() => !own.value && !!props.said.id && !message.value);
const text = computed(() => {
  if (!message.value || props.said.live) return props.said.text;
  return props.said.pick ? props.said.pick(message.value.text) : message.value.text;
});
const can = computed(() => !!props.said.id && !!whole.value.trim() && (own.value ? !own.value.busy : !stream.value));

const me = useSaidKey();
const mineOpen = computed(() => !!props.said.id && openSaid.id === props.said.id && openSaid.by === me);
const open = computed(() => can.value && mineOpen.value && !openSaid.editing);
const editing = computed(() => !!whole.value && mineOpen.value && openSaid.editing);
/** 删除点两下：第一下变成"确定删除"。全屏的放映厅里弹不出对话框 */
const sure = ref(false);
const toolsEl = ref<HTMLElement | null>(null);
watch(open, async (on) => {
  sure.value = false;
  if (!on) return;
  await nextTick();
  // 在能滚的一列里（说过的话、字幕）点最下面那句：把展开的那一排滚出来
  const tools = toolsEl.value;
  let box = tools?.parentElement;
  while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
  if (!tools || !box) return;
  const below = tools.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
  if (below > 0) box.scrollTop += below + 6;
});

function tap(e?: Event) {
  // 气泡里的链接、按钮照常用；在选文字时不打扰
  const el = e?.target instanceof Element ? e.target.closest('a, button, summary') : null;
  if (el && el !== e?.currentTarget) return;
  if (e?.type === 'click' && window.getSelection()?.toString()) return;
  if (!can.value) {
    if (message.value) emit('busy');
    return;
  }
  if (mineOpen.value) return closeSaid();
  openSaid.id = props.said.id;
  openSaid.by = me;
  openSaid.editing = false;
}
function edit() {
  openSaid.editing = true;
}
function save(t: string) {
  const id = props.said.id;
  closeSaid();
  if (own.value) own.value.edit(t);
  else if (id) chat.editMessage(props.said.chatId, id, t);
}
async function redo() {
  const id = props.said.id;
  closeSaid();
  if (!id) return;
  const r = await (own.value ? own.value.redo() : chat.redo(props.said.chatId, id, props.how?.()));
  if (!r.ok && r.reason) showToast(r.reason);
}
function swipe(dir: 1 | -1) {
  if (props.said.id) chat.swipe(props.said.chatId, props.said.id, dir);
}
function remove() {
  if (!sure.value) {
    sure.value = true;
    return;
  }
  const id = props.said.id;
  closeSaid();
  if (!id) return;
  if (own.value) own.value.remove();
  else chat.deleteMessage(props.said.chatId, id);
  emit('deleted');
}

if (props.startOpen && props.said.id) Object.assign(openSaid, { id: props.said.id, by: me, editing: false });
watch(mineOpen, (on) => {
  if (!on) emit('closed');
});
// 换成下一句、她又开始写了：收起（正在改的留着）
watch(() => props.said.id, (_, was) => {
  if (was && openSaid.id === was && openSaid.by === me) closeSaid();
});
watch(stream, (on) => {
  if (on && mineOpen.value && !openSaid.editing) closeSaid();
});
onBeforeUnmount(() => {
  if (mineOpen.value) closeSaid();
});
</script>

<template>
  <div v-if="!gone" class="said" :class="[side, { open, wide }]">
    <div v-if="editing" class="said-edit" data-testid="said-edit" @click.stop>
      <MessageEditor :text="whole" :mine="side === 'me'" @save="save" @cancel="closeSaid" />
    </div>
    <slot v-else :text="text" :waiting="waiting" :can="can" :open="open" :tap="tap" />
    <div v-if="open" ref="toolsEl" class="said-tools" role="toolbar" aria-label="这句话" data-testid="said-tools" @click.stop @pointerdown.stop>
      <button type="button" class="tool" data-testid="said-edit-btn" @click="edit"><span class="i-lucide-pencil" />编辑</button>
      <button type="button" class="tool" data-testid="said-redo" @click="redo"><span class="i-lucide-refresh-cw" />重做</button>
      <span v-if="side === 'her' && message && message.swipes.length > 1" class="swipes">
        <button type="button" class="tool icon" aria-label="上一个回复" @click="swipe(-1)"><span class="i-lucide-chevron-left" /></button>
        <span class="num">{{ message.swipeIndex + 1 }}/{{ message.swipes.length }}</span>
        <button type="button" class="tool icon" aria-label="下一个回复" @click="swipe(1)"><span class="i-lucide-chevron-right" /></button>
      </span>
      <button type="button" class="tool danger" :class="{ sure }" data-testid="said-delete" @click="remove"><span class="i-lucide-trash-2" />{{ sure ? '确定删除' : '删除' }}</button>
      <slot name="more" />
    </div>
  </div>
</template>

<style scoped>
.said {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
}
.said.me {
  align-items: flex-end;
}
.said.wide {
  align-items: stretch;
}
.said-edit {
  /* 气泡再窄，改字的框也够宽 */
  width: min(320px, 78vw);
  max-width: 100%;
  text-shadow: none;
  pointer-events: auto;
}
.said.wide .said-edit {
  width: 100%;
}
.said-tools {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  text-shadow: none;
  text-indent: 0;
  pointer-events: auto;
  animation: rise 0.2s var(--ease) both;
}
.said.me .said-tools {
  justify-content: flex-end;
}
.said-tools :deep(.tool),
.said-tools .swipes {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 11px;
  border-radius: 99px;
  background: var(--glass-strong);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  font-size: 12.5px;
  line-height: 1;
  white-space: nowrap;
  box-shadow: var(--shadow-sm);
}
.said-tools .tool.danger {
  color: var(--bad);
}
.said-tools .tool.sure {
  background: var(--bad);
  color: #fff;
}
.said-tools .swipes {
  padding: 0 2px;
  gap: 0;
}
/* 切换备选回复：‹ n/m › 放在一个胶囊里 */
.said-tools .swipes .tool.icon {
  width: 30px;
  height: 30px;
  padding: 0;
  justify-content: center;
  background: none;
  border: 0;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.said-tools .num {
  min-width: 2.2em;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
