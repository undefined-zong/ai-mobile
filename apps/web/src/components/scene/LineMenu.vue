<script setup lang="ts">
import { characterPronoun } from '@app/shared';
import { showToast } from 'vant';
import { computed, ref, watch } from 'vue';
import LineTools from './LineTools.vue';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';

/**
 * 场景里点一句对话（她的、你的）：编辑、重做、删除、切换备选，改的是聊天里的那条消息。所有场景的气泡都用这一个，
 * 不要点了跳到别的页面。样子在 LineTools.vue。
 * redo：这个场景自己重做，给的是她那条的 id，她还没回你那句时给你那句的（心跳要重新排玩具指令、连着麦要用她的声音念、约会要从头翻页）；返回 false 就照默认的来（chat.redo）。
 */
const props = withDefaults(
  defineProps<{
    chatId?: string | null;
    messageId?: string | null;
    side?: 'her' | 'me';
    redo?: ((messageId: string) => boolean | Promise<boolean>) | null;
    initialOpen?: boolean;
    labels?: { edit: string; redo: string };
  }>(),
  { chatId: null, messageId: null, side: 'her', redo: null, initialOpen: false, labels: undefined },
);
const emit = defineEmits<{ (e: 'idle'): void; (e: 'hold', on: boolean): void }>();

const chat = useChatStore();
const chars = useCharacterStore();
const message = computed(() => (props.chatId && props.messageId ? chat.find(props.chatId, props.messageId) : undefined));
const busy = computed(() => !!props.messageId && !!chat.redoing[props.messageId]);
const ready = computed(() => !!props.chatId && !!message.value?.text.trim() && !chat.streams[props.chatId] && !busy.value);
const pronoun = computed(() => characterPronoun(chars.byId(props.chatId ? chat.chatById(props.chatId)?.characterId : undefined)));
const tools = ref<InstanceType<typeof LineTools> | null>(null);
watch(
  () => props.messageId,
  () => tools.value?.close(),
);

async function redo() {
  const { chatId, messageId } = props;
  if (!chatId || !messageId) return;
  const target = chat.replyOf(chatId, messageId);
  if (props.redo && (await props.redo(target ?? messageId))) return;
  const r = await chat.redo(chatId, messageId);
  if (!r.ok) showToast({ message: r.reason, teleport: document.fullscreenElement ?? 'body' });
}
</script>

<template>
  <LineTools
    ref="tools"
    :text="message?.text ?? ''"
    :side="side"
    :ready="ready"
    :busy="busy"
    :swipe-index="message?.swipeIndex ?? 0"
    :swipe-count="message?.swipes.length ?? 0"
    :pronoun="pronoun"
    :initial-open="initialOpen"
    :labels="labels"
    @edit="(t) => chatId && messageId && chat.editMessage(chatId, messageId, t)"
    @redo="redo"
    @remove="chatId && messageId && chat.deleteMessage(chatId, messageId)"
    @swipe="(d) => chatId && messageId && chat.swipe(chatId, messageId, d)"
    @idle="emit('idle')"
    @hold="(on) => emit('hold', on)"
  >
    <template #default="p"><slot v-bind="p" /></template>
    <template v-if="$slots.extra" #extra="p"><slot name="extra" v-bind="p" /></template>
  </LineTools>
</template>
