<script setup lang="ts">
import { computed, watchEffect } from 'vue';
import ChatPage from '@/pages/ChatPage.vue';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';

/**
 * 对话专注主题的首页（/talk）：就是和当前陪着你的那个角色（app.activeCharacterId，启动时是最近聊过的）的聊天。
 * 样子在 ChatPage 里按主题换（没有顶栏、不套气泡）；还没聊过的先开一条（和聚焦首页一样）。
 */
const app = useAppStore();
const chars = useCharacterStore();
const chat = useChatStore();

const her = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0] ?? null);
const chatId = computed(() => (her.value ? (chat.chatOfCharacter(her.value.id)?.id ?? null) : null));
watchEffect(() => {
  if (her.value && !chatId.value) chat.startChat(her.value);
});
</script>

<template>
  <ChatPage v-if="chatId" :id="chatId" :key="chatId" />
  <div v-else class="page items-center justify-center gap-3 text-ink-3" data-page="talk-empty">
    <span>还没有角色</span>
    <button type="button" class="text-accent-ink" @click="app.exitTalk()">退出对话专注</button>
  </div>
</template>
