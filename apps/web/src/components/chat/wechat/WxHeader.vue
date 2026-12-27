<script setup lang="ts">
import { useSplitRoot } from '@/layouts/split';
import WxIcon from './WxIcon.vue';

/** 对话专注主题的聊天顶栏：返回（旁边是别的聊天有几条没看）、居中的名字、⋯，尺寸照着微信截图 */
defineProps<{ title: string; to: string; unread: number }>();
const emit = defineEmits<{ (e: 'back'): void; (e: 'more'): void }>();
/** 宽屏两栏：左边的列表就是上一层，不放返回 */
const splitRoot = useSplitRoot();
</script>

<template>
  <header class="wx-header">
    <div class="wx-header-row">
      <button v-if="!splitRoot" type="button" class="back" :aria-label="unread ? `返回，别的聊天有 ${unread} 条没看` : '返回'" @click="emit('back')">
        <WxIcon name="back" />
        <span v-if="unread" class="count">{{ unread > 99 ? '99+' : unread }}</span>
      </button>
      <RouterLink :to="to" class="title" :aria-label="`${title} · 角色设定`">{{ title }}</RouterLink>
      <button type="button" class="more" aria-label="更多" @click="emit('more')"><WxIcon name="more" /></button>
    </div>
  </header>
</template>

<style scoped>
.wx-header {
  position: relative;
  z-index: 20;
  flex-shrink: 0;
  padding-top: var(--safe-top);
  background: var(--bar, var(--surface));
  border-bottom: 0.5px solid var(--bar-line, var(--border));
  color: var(--ink);
}
.wx-header-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 84px;
}
.back,
.more {
  position: absolute;
  top: 0;
  bottom: 0;
  display: flex;
  align-items: center;
}
.back {
  left: 0;
  gap: 6px;
  min-width: 56px;
  padding: 0 8px 0 17px;
}
.more {
  right: 0;
  padding: 0 19.7px 0 16px;
}
.count {
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border-radius: 12px;
  background: var(--bar-badge, var(--panel));
  font-size: 16px;
  line-height: 24px;
  text-align: center;
}
.title {
  min-width: 0;
  overflow: hidden;
  color: inherit;
  font-size: 18.8px;
  font-weight: 500;
  line-height: 1.3;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
