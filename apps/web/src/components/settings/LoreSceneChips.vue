<script setup lang="ts">
import { LORE_SCENE_GROUPS, type LoreSceneId } from '@app/shared';

/** 按组列出所有场景，点一个切换选没选；世界书"用在哪"的几处共用 */
defineProps<{ on: readonly LoreSceneId[] }>();
const emit = defineEmits<{ toggle: [id: LoreSceneId, on: boolean] }>();
</script>

<template>
  <div v-for="g in LORE_SCENE_GROUPS" :key="g.label">
    <div class="field-label">{{ g.label }}</div>
    <div class="flex flex-wrap gap-2">
      <button
        v-for="s in g.scenes"
        :key="s.id"
        type="button"
        class="chip press"
        :class="{ on: on.includes(s.id) }"
        :aria-pressed="on.includes(s.id)"
        :data-scene="s.id"
        @click="emit('toggle', s.id, !on.includes(s.id))"
      >
        <span :class="s.icon" />{{ s.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 13px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 13.5px;
}
.chip.on {
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
</style>
