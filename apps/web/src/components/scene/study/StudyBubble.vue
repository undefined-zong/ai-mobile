<script setup lang="ts">
import { hasMath } from '@app/shared';
import { computed } from 'vue';
import RichText from '@/components/common/RichText.vue';
import LineMenu from '@/components/scene/LineMenu.vue';

/**
 * 专注画面里的半透明对话气泡。
 * - her：她说的话，挂在左上角她的任务卡下面，左上角是尖的（像从卡片里说出来）；
 * - me：你这边（"我卡住了"、你刚说的话），挂在右下角你的任务卡上面，右下角是尖的。
 * 给了 chatId、messageId（聊天里的哪条消息）：点一下是编辑、重做、删除（LineMenu，同心跳）。没给就只是个按钮（"我卡住了"）。
 * 在想时显示三个点；有公式时用 KaTeX 显示。
 */
defineOptions({ inheritAttrs: false });
const props = withDefaults(
  defineProps<{
    side: 'her' | 'me';
    text?: string;
    typing?: boolean;
    label?: string;
    chatId?: string | null;
    messageId?: string | null;
    redo?: ((messageId: string) => boolean | Promise<boolean>) | null;
    labels?: { edit: string; redo: string };
  }>(),
  { text: '', typing: false, label: undefined, chatId: null, messageId: null, redo: null, labels: undefined },
);
const emit = defineEmits<{ (e: 'click'): void }>();
const math = computed(() => !!props.text && hasMath(props.text));
</script>

<template>
  <LineMenu :chat-id="chatId" :message-id="messageId" :side="side" :redo="redo" :labels="labels" @idle="emit('click')">
    <template #default="{ toggle, open, ready }">
      <button type="button" class="bubble" :class="side" :aria-label="label" :aria-expanded="ready ? open : undefined" v-bind="$attrs" @click="toggle">
        <slot>
          <span v-if="typing && !text" class="dots" aria-label="在想"><span class="typing-dot" /><span class="typing-dot" /><span class="typing-dot" /></span>
          <RichText v-else-if="math" :text="text" />
          <template v-else>{{ text }}</template>
        </slot>
      </button>
    </template>
    <template v-if="$slots.extra" #extra="p"><slot name="extra" v-bind="p" /></template>
  </LineMenu>
</template>

<style scoped>
.bubble {
  position: relative;
  display: block;
  max-width: 100%;
  max-height: 9.6em;
  overflow-y: auto;
  padding: 8px 12px;
  background: var(--veil);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  font-size: 14px;
  line-height: 1.55;
  text-align: left;
  box-shadow: var(--shadow-sm);
  animation: rise 0.3s var(--ease) both;
  overscroll-behavior: contain;
}
.bubble.her {
  border-radius: 4px 16px 16px 16px;
}
.bubble.me {
  margin-left: auto;
  border-radius: 16px 16px 4px 16px;
}
.dots {
  display: inline-flex;
  gap: 4px;
  padding: 4px 0;
  color: var(--accent-ink);
}
</style>
