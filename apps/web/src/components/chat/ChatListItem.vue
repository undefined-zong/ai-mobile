<script setup lang="ts">
import { getLocation, type Character, type Chat, type Message } from '@app/shared';
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import { useAppStore } from '@/stores/app';
import { useAppearanceStore } from '@/stores/appearance';
import { messagePreview } from '@/utils/messagePreview';
import { listTime } from '@/utils/time';

const props = defineProps<{ chat: Chat; character: Character; last?: Message; unread: number; typing?: boolean }>();

/** 她此刻在哪 */
const where = computed(() => getLocation(props.character.locationId)?.name ?? '');

const preview = computed(() => messagePreview(props.last, props.character));

/** 宽屏两栏：右边正开着的这个聊天，在列表里标出来 */
const route = useRoute();
const current = computed(() => route.path === `/chat/${props.chat.id}` || route.path.startsWith(`/chat/${props.chat.id}/`));

/**
 * 真实风格（外观 → 真实风格，参考微信）：白底一行一行，中间细线隔开；圆角方头像，未读的红点数字在头像右上角；
 * 名字不加粗、不写她在哪；置顶的那几行底色灰一点
 */
const looks = useAppearanceStore();
const real = computed(() => looks.real);
/** 对话专注主题：和聊天页一样整体大一号 */
const app = useAppStore();
</script>

<template>
  <RouterLink
    :to="`/chat/${chat.id}`"
    class="row press"
    :class="{ 'is-current': current, 'is-pinned': chat.pinned }"
    :aria-current="current ? 'page' : undefined"
    :data-test="`chat-${chat.id}`"
  >
    <span v-if="real" class="ava-wrap">
      <Avatar :character="character" :size="app.chatOnly ? 53 : 48" />
      <span v-if="unread" class="unread corner num">{{ unread > 99 ? '99+' : unread }}</span>
    </span>
    <Avatar v-else :character="character" :size="52" :ring="unread > 0" />
    <div class="flex-1 min-w-0">
      <div class="flex items-center gap-2">
        <span class="name font-600 text-[16px] truncate">{{ chat.title }}</span>
        <span v-if="where && !real" class="where"><span class="i-lucide-map-pin" /><span class="truncate">{{ where }}</span></span>
        <span v-if="chat.pinned && !real" class="i-lucide-pin text-[13px] text-ink-3 shrink-0" aria-label="置顶" />
        <span class="time ml-auto text-[12px] text-ink-3 num shrink-0">{{ last ? listTime(last.createdAt) : '' }}</span>
      </div>
      <div class="flex items-center gap-2 mt-1">
        <span v-if="typing" class="text-[13.5px] text-accent-ink">对方正在输入…</span>
        <span v-else class="preview flex-1 min-w-0 text-[13.5px] text-ink-2 truncate">
          {{ preview }}
        </span>
        <span v-if="unread && !real" class="unread num">{{ unread }}</span>
      </div>
    </div>
  </RouterLink>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  color: inherit;
  text-decoration: none;
}
.row:active {
  background: var(--panel);
}
.row.is-current {
  background: var(--accent-soft);
}
@media (hover: hover) {
  .row:not(.is-current):hover {
    background: var(--panel);
  }
}
.where {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  max-width: 40%;
  color: var(--ink-3);
  font-size: 12px;
}
.where > span:first-child {
  flex-shrink: 0;
}
/* —— 真实风格 —— */
.ava-wrap {
  position: relative;
  flex-shrink: 0;
  display: inline-flex;
}
.real-style .row {
  position: relative;
  gap: 12px;
  padding: 12px 16px;
  background: var(--surface);
}
/* 细线从名字那里开始，不压着头像 */
.real-style .row::after {
  content: '';
  position: absolute;
  left: 76px;
  right: 0;
  bottom: 0;
  height: 1px;
  background: var(--border);
  transform: scaleY(0.6);
}
.real-style .row.is-pinned {
  background: var(--bar-2, var(--bg-2));
}
.real-style .row:active {
  background: var(--panel-2);
}
.real-style .row.is-current {
  background: var(--panel-2);
}
.real-style .name {
  font-size: 16.5px;
  font-weight: 400;
}
.real-style .preview {
  font-size: 14px;
}
/* —— 对话专注主题：微信的消息列表按聊天页同样的比例放大（字 17 → 18.8） —— */
.chat-only .row {
  gap: 13px;
  padding: 13px 16px 13px 17px;
}
.chat-only .row::after {
  left: 83px;
  transform: scaleY(0.5);
}
.chat-only .row.is-pinned {
  background: var(--bar, var(--panel));
}
.chat-only .row:active,
.chat-only .row.is-current {
  background: var(--panel-2);
}
.chat-only .name {
  font-size: 18.8px;
  line-height: 1.3;
}
.chat-only .preview {
  font-size: 15.5px;
  color: var(--ink-3);
}
.chat-only .time {
  font-family: var(--font-sans);
  font-size: 13px;
}
.unread.corner {
  position: absolute;
  top: -6px;
  right: -7px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  font-size: 11px;
  line-height: 18px;
}
.unread {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 99px;
  background: var(--bad);
  color: #fff;
  font-size: 11.5px;
  line-height: 20px;
  text-align: center;
  flex-shrink: 0;
}
</style>
