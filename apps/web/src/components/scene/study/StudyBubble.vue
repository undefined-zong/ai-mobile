<script setup lang="ts">
import { hasMath } from '@app/shared';
import { computed } from 'vue';
import RichText from '@/components/common/RichText.vue';
import SaidLine from '@/components/scene/SaidLine.vue';
import { NOTHING, type Said } from '@/composables/useSaid';

/**
 * 专注画面里的半透明对话气泡（陪伴学习、健身、吃饭、心跳）。
 * - her：她说的话，挂在左上角她的任务卡下面，左上角是尖的（像从卡片里说出来）；
 * - me：你这边（"我卡住了"、你刚说的话），挂在右下角你的任务卡上面，右下角是尖的。
 * 给了 said：点一下编辑、重做、删除（SaidLine），#more 往那一排后面加按钮，她正在说、正在写时点了发 busy；
 * 没给 said 是普通按钮（"我卡住了"），内容放插槽里，点了发 click。
 * 在想时显示三个点；有公式时用 KaTeX 显示。
 */
defineOptions({ inheritAttrs: false });
const props = withDefaults(defineProps<{ side: 'her' | 'me'; said?: Said; typing?: boolean; label?: string }>(), {
  said: undefined,
  typing: false,
  label: undefined,
});
defineEmits<{ (e: 'click'): void; (e: 'busy'): void }>();
const line = computed(() => props.said ?? NOTHING);
</script>

<template>
  <button v-if="!said && !typing" type="button" class="bubble" :class="side" :aria-label="label" v-bind="$attrs" @click="$emit('click')"><slot /></button>
  <SaidLine v-else :said="line" :side="side" @busy="$emit('busy')">
    <template #default="{ text, waiting, can, open, tap }">
      <button
        type="button"
        class="bubble"
        :class="[side, { idle: !can }]"
        :aria-label="can ? `${label ?? '这句话'}：${text}。点一下编辑、重做、删除` : undefined"
        :aria-expanded="can ? open : undefined"
        v-bind="$attrs"
        @click="tap"
      >
        <span v-if="waiting || (typing && !text)" class="dots" aria-label="在想"><span class="typing-dot" /><span class="typing-dot" /><span class="typing-dot" /></span>
        <RichText v-else-if="hasMath(text)" :text="text" />
        <template v-else>{{ text }}</template>
      </button>
    </template>
    <template v-if="$slots.more" #more><slot name="more" /></template>
  </SaidLine>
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
  text-decoration: none;
  box-shadow: var(--shadow-sm);
  animation: rise 0.3s var(--ease) both;
  overscroll-behavior: contain;
}
.bubble.idle {
  cursor: default;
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
