<script setup lang="ts">
import SaidLine from '@/components/scene/SaidLine.vue';
import { openSaid, type Said } from '@/composables/useSaid';
import type { BubbleAnchors, Resident } from './activities';
const props = defineProps<{ anchors: BubbleAnchors; messages: Record<Resident, Said>; names: Record<Resident, string> }>();
/** 点开以后停在原地：小人走动时按钮不跟着跑 */
const held: Partial<Record<Resident, { left: string; top: string }>> = {};
function position(who: Resident) {
  const id = props.messages[who].id;
  if (id && openSaid.id === id && held[who]) return held[who];
  const a = props.anchors[who];
  const both = props.messages.you.text && props.messages.her.text && Math.abs(props.anchors.you.x - props.anchors.her.x) < 184 && Math.abs(props.anchors.you.y - props.anchors.her.y) < 90;
  const center = (props.anchors.you.x + props.anchors.her.x) / 2;
  const x = both ? center + (who === 'you' ? -96 : 96) : a.x;
  return (held[who] = { left: `clamp(min(92px, 23vw), ${x}px, calc(100% - min(92px, 23vw)))`, top: `${Math.max(112, a.y)}px` });
}
</script>

<template>
  <div class="bubbles" aria-live="polite" aria-atomic="false">
    <template v-for="who in (['you', 'her'] as const)" :key="who">
      <div v-if="messages[who].text && anchors[who].visible" class="spot" :style="position(who)">
        <SaidLine v-slot="{ text, waiting, can, open, tap }" :said="messages[who]" :side="who === 'her' ? 'her' : 'me'">
          <div class="bubble" :class="[who, { can }]" :role="can ? 'button' : undefined" :tabindex="can ? 0 : undefined" :aria-expanded="can ? open : undefined" :aria-label="`${names[who]}说：${text}`" @click="tap" @keydown.enter="tap">
            <span class="name">{{ names[who] }}</span><span>{{ waiting ? '……' : text }}</span>
          </div>
        </SaidLine>
      </div>
    </template>
  </div>
</template>

<style scoped>
.bubbles { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.spot { position: absolute; transform: translate(-50%, -100%); width: max-content; max-width: min(180px, 44vw); }
.bubble.can { pointer-events: auto; cursor: pointer; }
.bubble { position: relative; max-width: 100%; padding: 9px 12px; border-radius: 14px 14px 14px 4px; background: #fffdf5f5; border: 1px solid #d8d8c8; box-shadow: 0 3px 12px #36443816; color: #374738; font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }
.bubble::after { content: ''; position: absolute; left: 50%; bottom: -6px; width: 10px; height: 10px; transform: rotate(45deg); background: #fffdf5; border-right: 1px solid #d8d8c8; border-bottom: 1px solid #d8d8c8; }
.name { display: block; color: #6b7d66; font-size: 10px; font-weight: 600; margin-bottom: 2px; }
.you { background: #eff7f8f5; border-color: #cadbdf; border-radius: 14px 14px 4px 14px; }
.you::after { background: #eff7f8; border-color: #cadbdf; }
</style>
