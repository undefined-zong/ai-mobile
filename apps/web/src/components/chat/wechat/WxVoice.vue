<script setup lang="ts">
import type { Character, MessagePart } from '@app/shared';
import { computed } from 'vue';
import { usePartCard } from '@/composables/usePartCard';
import WxIcon from './WxIcon.vue';

/** 语音：一条气泡，越长越宽，点了放；旁边"转文字"，转出来的在下面另起一块 */
const props = defineProps<{ part: Extract<MessagePart, { type: 'voice' }>; character: Character; mine: boolean }>();
const { playing, playVoice, showTranscript } = usePartCard(props);
const seconds = computed(() => Math.max(1, Math.round(props.part.durationMs / 1000)));
const width = computed(() => `${Math.min(200, 78 + seconds.value * 5)}px`);
</script>

<template>
  <div class="wx-voice" :class="{ mine }">
    <div class="line">
      <button type="button" class="wx-bubble" :class="{ me: mine }" :style="{ width }" :aria-label="`${playing ? '停下' : '播放'}语音，${seconds} 秒`" @click="playVoice">
        <WxIcon name="wave" :class="{ playing }" /><span>{{ seconds }}″</span>
      </button>
      <button v-if="part.transcript" type="button" class="to-text" :aria-expanded="showTranscript" @click="showTranscript = !showTranscript">{{ showTranscript ? '收起' : '转文字' }}</button>
    </div>
    <div v-if="showTranscript" class="text">{{ part.transcript }}</div>
  </div>
</template>

<style scoped>
.wx-voice {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  max-width: 100%;
}
.wx-voice.mine {
  align-items: flex-end;
}
.line {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
}
.mine .line {
  flex-direction: row-reverse;
}
.wx-bubble {
  display: flex;
  align-items: center;
  gap: 7px;
}
.mine .wx-bubble {
  flex-direction: row-reverse;
}
.mine .wx-bubble :deep(svg) {
  transform: scaleX(-1);
}
.playing {
  animation: blink 1s steps(2, jump-none) infinite;
}
@keyframes blink {
  from {
    opacity: 0.35;
  }
}
.to-text {
  flex-shrink: 0;
  padding: 4px 8px;
  border-radius: 4px;
  background: var(--bubble-ai);
  color: var(--ink-2);
  font-size: 13px;
}
.text {
  padding: 10px 12.5px;
  border-radius: 4px;
  background: var(--bubble-ai);
  font-size: 18.8px;
  line-height: 1.2234;
}
</style>
