import type { Message } from '@app/shared';
import { computed, ref, watch, type Ref } from 'vue';
import { useChatStore } from '@/stores/chat';

/**
 * 场景气泡里的一句，接在聊天里的那条消息上：编辑、重做、切换备选、删除以后气泡马上跟着变（删了就没有了）。
 * - text 直接赋值：程序写的字、还没存进聊天的字（没有消息，点了不出按钮）；
 * - show(消息)：换成这条消息；
 * - her：重做你那句时她可能是新回一条，她的气泡跟着换过去。
 */
export function useSceneLine(chatId: Ref<string | null | undefined>, o: { her?: boolean } = {}) {
  const chat = useChatStore();
  const id = ref<string | null>(null);
  const plain = ref('');
  const message = computed(() => (id.value && chatId.value ? chat.find(chatId.value, id.value) : undefined));
  const text = computed<string>({
    get: () => (id.value ? (message.value?.text ?? '') : plain.value),
    set: (t) => {
      id.value = null;
      plain.value = t;
    },
  });
  function show(m: Message | string) {
    id.value = typeof m === 'string' ? m : m.id;
    plain.value = '';
  }
  if (o.her) {
    watch(
      () => chat.redone,
      (r) => {
        if (r && r.chatId === chatId.value) show(r.id);
      },
    );
  }
  return { id, text, message, show };
}
