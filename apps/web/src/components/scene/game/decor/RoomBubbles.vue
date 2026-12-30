<script setup lang="ts">
import { reactive } from 'vue';
import LineMenu from '@/components/scene/LineMenu.vue';
import type { BubbleAnchors, Resident } from './activities';
const props = defineProps<{ anchors: BubbleAnchors; messages: Record<Resident, string>; ids: Record<Resident, string | null>; chatId: string; names: Record<Resident, string> }>();
/** 点小人头上的话：编辑、重做、删除（LineMenu，同心跳） */
const emit = defineEmits<{ hold: [who: Resident, on: boolean] }>();
/** 点开了按钮的那个：小人走来走去，气泡先停在原地，按钮才点得准 */
const frozen = reactive<Partial<Record<Resident, { left: string; top: string }>>>({});
function onHold(who: Resident, on: boolean) {
  if (on) frozen[who] ??= position(who);
  else delete frozen[who];
  emit('hold', who, on);
}
function position(who: Resident) {
  if (frozen[who]) return frozen[who];
  const a = props.anchors[who];
  const both = props.messages.you && props.messages.her && Math.abs(props.anchors.you.x - props.anchors.her.x) < 184 && Math.abs(props.anchors.you.y - props.anchors.her.y) < 90;
  const center = (props.anchors.you.x + props.anchors.her.x) / 2;
  const x = both ? center + (who === 'you' ? -96 : 96) : a.x;
  return { left: `clamp(min(92px, 23vw), ${x}px, calc(100% - min(92px, 23vw)))`, top: `${Math.max(112, a.y)}px` };
}
</script>

<template>
  <div class="bubbles" aria-live="polite" aria-atomic="false">
    <template v-for="who in (['you', 'her'] as const)" :key="who">
      <div v-if="messages[who] && (anchors[who].visible || frozen[who])" class="spot" :style="position(who)">
        <LineMenu v-slot="{ toggle }" :chat-id="chatId" :message-id="ids[who]" :side="who === 'you' ? 'me' : 'her'" @hold="(on) => onHold(who, on)">
          <button type="button" class="bubble" :class="who" :aria-label="`${names[who]}说：${messages[who]}`" data-testid="room-bubble" @click="toggle">
            <span class="name">{{ names[who] }}</span><span>{{ messages[who] }}</span>
          </button>
        </LineMenu>
      </div>
    </template>
  </div>
</template>

<style scoped>
.bubbles { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.spot { position: absolute; transform: translate(-50%, -100%); width: max-content; max-width: min(232px, 62vw); pointer-events: auto; }
.spot :deep(.line-menu) { align-items: center; }
.spot :deep(.line-tools) { justify-content: center; order: -1; }
.bubble { position: relative; text-align: left; width: max-content; max-width: min(180px, 44vw); padding: 9px 12px; border-radius: 14px 14px 14px 4px; background: #fffdf5f5; border: 1px solid #d8d8c8; box-shadow: 0 3px 12px #36443816; color: #374738; font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }
.bubble::after { content: ''; position: absolute; left: 50%; bottom: -6px; width: 10px; height: 10px; transform: rotate(45deg); background: #fffdf5; border-right: 1px solid #d8d8c8; border-bottom: 1px solid #d8d8c8; }
.name { display: block; color: #6b7d66; font-size: 10px; font-weight: 600; margin-bottom: 2px; }
.you { background: #eff7f8f5; border-color: #cadbdf; border-radius: 14px 14px 4px 14px; }
.you::after { background: #eff7f8; border-color: #cadbdf; }
</style>
