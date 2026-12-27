<script setup lang="ts">
import type { Character, Persona } from '@app/shared';
import Avatar from '@/components/common/Avatar.vue';
import PersonaAvatar from '@/components/common/PersonaAvatar.vue';

/** 对话专注主题里的头像：嵌在这条消息开头，字绕着它走，第二行起从屏幕边上写起；点它展开操作 */
defineProps<{ character: Character; persona?: Persona; mine: boolean; open: boolean }>();
defineEmits<{ (e: 'toggle'): void }>();
const SIZE = 32;
</script>

<template>
  <button type="button" class="msg-ava" :class="{ mine }" :aria-label="mine ? '这条消息的操作' : `${character.name}这条消息的操作`" :aria-expanded="open" @click.stop="$emit('toggle')">
    <PersonaAvatar v-if="mine && persona" :persona="persona" :size="SIZE" />
    <Avatar v-else :character="character" :size="SIZE" />
  </button>
</template>

<style scoped>
.msg-ava {
  display: inline-flex;
  flex-shrink: 0;
  border-radius: var(--avatar-radius, 50%);
}
</style>
