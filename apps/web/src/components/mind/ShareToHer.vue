<script setup lang="ts">
import type { MindToolId } from '@app/shared';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { counselorOf, queueShare } from '@/services/mind';

/** "给Ta看"：把刚记下的这段交给找Ta聊聊，Ta看着说 */
const props = withDefaults(defineProps<{ tool: MindToolId; text: string; detective?: boolean; block?: boolean }>(), { detective: false, block: false });
const router = useRouter();
const her = computed(() => counselorOf());
function go() {
  queueShare(props.detective ? 'mind-detective' : 'mind-share', { tool: props.tool, text: props.text });
  void router.push('/mind/talk');
}
</script>

<template>
  <button v-if="her" class="mind-btn soft" :class="{ block }" @click="go">
    <span :class="detective ? 'i-lucide-search' : 'i-lucide-message-circle-heart'" class="text-[18px]" />
    <slot>给{{ her.name }}看</slot>
  </button>
</template>
