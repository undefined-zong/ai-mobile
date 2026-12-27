<script setup lang="ts">
import type { Message } from '@app/shared';

/** 点头像展开的一排操作：左右换备选、重试、编辑、复制、下载、删除 */
defineProps<{
  message: Message;
  mine: boolean;
  pronoun: string;
  streaming: boolean;
  canRetry: boolean;
  canEdit: boolean;
  copyText: string;
  /** 能下载几个文件，0 就不出下载 */
  downloads: number;
  saving: boolean;
}>();
const emit = defineEmits<{
  (e: 'swipe', dir: 1 | -1): void;
  (e: 'regenerate'): void;
  (e: 'edit'): void;
  (e: 'copy', text: string): void;
  (e: 'save'): void;
  (e: 'delete'): void;
}>();
</script>

<template>
  <div class="tools" role="toolbar" aria-label="消息操作" @click.stop>
    <template v-if="!mine && message.swipes.length > 1">
      <button type="button" class="tool" aria-label="上一个回复" :disabled="streaming" @click="emit('swipe', -1)"><span class="i-lucide-chevron-left" /></button>
      <span class="num count">{{ message.swipeIndex + 1 }}/{{ message.swipes.length }}</span>
      <button type="button" class="tool" aria-label="下一个回复" :disabled="streaming" @click="emit('swipe', 1)"><span class="i-lucide-chevron-right" /></button>
      <span class="sep" />
    </template>
    <button v-if="canRetry" type="button" class="tool" :aria-label="mine ? `让${pronoun}回复` : '重新生成'" :disabled="streaming" @click="emit('regenerate')">
      <span class="i-lucide-refresh-cw" />
    </button>
    <button v-if="canEdit" type="button" class="tool" aria-label="编辑" :disabled="streaming" @click="emit('edit')"><span class="i-lucide-pencil" /></button>
    <button v-if="copyText" type="button" class="tool" aria-label="复制" @click="emit('copy', copyText)"><span class="i-lucide-copy" /></button>
    <button v-if="downloads" type="button" class="tool" :aria-label="downloads > 1 ? `下载这条消息里的 ${downloads} 个文件` : '下载'" :disabled="saving" data-testid="message-download" @click="emit('save')"><span :class="saving ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-download'" /></button>
    <button type="button" class="tool danger" aria-label="删除" :disabled="streaming" @click="emit('delete')"><span class="i-lucide-trash-2" /></button>
  </div>
</template>

<style scoped>
/* 头像旁边展开的一排操作：和头像一样高，排在气泡上面 */
.tools {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 2px;
  width: max-content;
  height: 34px;
  padding: 0 3px;
  border-radius: 99px;
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
}
.tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  color: var(--ink-2);
  font-size: 15px;
}
.tool:active {
  background: var(--panel);
}
.tool:disabled {
  opacity: 0.35;
}
.tool.danger {
  color: var(--bad);
}
.count {
  padding: 0 1px;
  font-size: 12px;
  color: var(--ink-3);
}
.sep {
  width: 1px;
  height: 16px;
  margin: 0 3px;
  background: var(--border);
}
</style>
