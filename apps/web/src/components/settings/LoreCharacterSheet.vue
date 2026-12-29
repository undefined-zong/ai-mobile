<script setup lang="ts">
import { loreScenesOf, type Lorebook } from '@app/shared';
import { computed } from 'vue';
import LoreSceneChips from '@/components/settings/LoreSceneChips.vue';
import { useCharacterStore } from '@/stores/characters';

/** 一个角色在哪些场景用这本世界书：全开 / 全关，或者一个场景一个场景地点。点了就存 */
const props = defineProps<{ book: Lorebook | null; characterId: string | null }>();
const emit = defineEmits<{ close: [] }>();
const chars = useCharacterStore();
const character = computed(() => chars.byId(props.characterId));
const use = computed(() => (props.book && character.value ? loreScenesOf(props.book, character.value) : { scenes: [], all: false }));
</script>

<template>
  <van-popup :show="!!book && !!character" position="bottom" round teleport="body" :style="{ maxHeight: '85%' }" @update:show="(v: boolean) => !v && emit('close')">
    <div v-if="book && character" class="sheet" data-testid="lore-character-sheet">
      <div class="sheet-title">{{ character.name }}在哪些场景用「{{ book.name }}」</div>
      <div class="flex items-center gap-3 mt-3">
        <span class="flex-1 min-w-0">
          <span class="block text-[14.5px]">所有场景</span>
          <span class="block text-[12px] text-ink-3 leading-normal">连总结、节律、立绘这些后台的事也用；关掉就哪里都不用</span>
        </span>
        <van-switch :model-value="use.all" size="22px" aria-label="所有场景" data-testid="lore-character-all" @update:model-value="(v: boolean) => chars.bindLorebook(character!.id, book!, v)" />
      </div>
      <LoreSceneChips :on="use.scenes" @toggle="(id, on) => chars.bindLoreScene(character!.id, book!, id, on)" />
      <van-button round block type="primary" class="!mt-5" @click="emit('close')">好了</van-button>
    </div>
  </van-popup>
</template>
