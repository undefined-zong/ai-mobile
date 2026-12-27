<script setup lang="ts">
import type { Character, MessagePart } from '@app/shared';
import { computed } from 'vue';
import { usePartCard } from '@/composables/usePartCard';
import { clock } from '@/utils/time';

/** 通话：和微信一样就是一条气泡。正在响的点了接，没接到的点了回拨 */
const props = defineProps<{ part: Extract<MessagePart, { type: 'call-log' }>; character: Character; mine: boolean }>();
const { ringing, answerCall, callBack } = usePartCard(props);
const canCallBack = computed(() => !!props.part.missed && !props.mine && !props.part.answered);
const text = computed(() => {
  const p = props.part;
  if (ringing.value) return `${p.video ? '视频' : '语音'}来电，点这里接听`;
  if (p.missed) return props.mine ? '已取消' : p.answered ? '来电已接起' : '未接来电，点这里回拨';
  return `通话时长 ${clock(p.durationSec)}${p.scene ? ` · ${p.scene}` : ''}`;
});
function tap() {
  if (ringing.value) answerCall();
  else if (canCallBack.value) callBack();
}
</script>

<template>
  <component :is="ringing || canCallBack ? 'button' : 'div'" class="wx-bubble call" :class="{ me: mine, ringing }" @click="tap">
    <span :class="part.video ? 'i-lucide-video' : 'i-lucide-phone'" />{{ text }}
  </component>
</template>

<style scoped>
.call {
  display: flex;
  align-items: center;
  gap: 7px;
  text-align: left;
}
.call.me {
  flex-direction: row-reverse;
}
.ringing > span {
  animation: ring 1.1s ease-in-out infinite;
}
@keyframes ring {
  0%,
  100% {
    transform: rotate(0);
  }
  20%,
  60% {
    transform: rotate(-12deg);
  }
  40%,
  80% {
    transform: rotate(12deg);
  }
}
</style>
