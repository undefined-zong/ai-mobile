<script setup lang="ts">
import { computed } from 'vue';

/** 宽屏两栏、右边还没选东西的时候：消息（还没点开聊天）、我的（还没点开一项设置） */
const props = defineProps<{ section: 'chats' | 'me' }>();

const text = computed(() =>
  props.section === 'chats'
    ? { icon: 'i-lucide-messages-square', title: '从左边选一个聊天', hint: '聊天在这边打开，左边的列表一直在' }
    : { icon: 'i-lucide-sliders-horizontal', title: '从左边选一项', hint: '设置页在这边打开' },
);
</script>

<template>
  <div class="page split-empty" :data-page="`${section}-empty`">
    <span :class="text.icon" class="split-empty-icon" aria-hidden="true" />
    <div class="text-[16px] font-600 text-ink-2">{{ text.title }}</div>
    <div class="text-[13px] text-ink-3 mt-1">{{ text.hint }}</div>
  </div>
</template>

<style scoped>
.split-empty {
  align-items: center;
  justify-content: center;
  padding: 24px;
  text-align: center;
  background: var(--bg-2);
}
.split-empty-icon {
  font-size: 44px;
  margin-bottom: 14px;
  color: var(--ink-3);
  opacity: 0.6;
}
</style>
