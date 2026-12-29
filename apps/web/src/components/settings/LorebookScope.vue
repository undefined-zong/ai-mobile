<script setup lang="ts">
import { LORE_SCENES, type Lorebook, type LoreSceneId } from '@app/shared';
import { computed, ref } from 'vue';
import LoreCharacterSheet from '@/components/settings/LoreCharacterSheet.vue';
import LoreOffNotice from '@/components/settings/LoreOffNotice.vue';
import LoreSceneChips from '@/components/settings/LoreSceneChips.vue';
import { hasOwnLore, loreOffPresets, loreScenesText, loreUseText } from '@/services/loreScope';
import { useCharacterStore } from '@/stores/characters';

/**
 * 一本世界书用在哪（packages/shared/src/loreScenes.ts）：全局打开、所有角色在某些场景、每个角色单独选场景。
 * 同一个场景里不同的角色可以用不同的世界书；按场景看谁用哪本在"我的 → 世界书 → 按场景"。
 */
const props = defineProps<{ book: Lorebook }>();
const chars = useCharacterStore();

function setGlobal(on: boolean) {
  Object.assign(props.book, { global: on, updatedAt: Date.now() });
}

const scenes = computed(() => props.book.scenes ?? []);
const scenesOpen = ref(false);
function toggleScene(id: LoreSceneId, on: boolean) {
  // 按界面上的顺序存，显示的先后固定
  const next = LORE_SCENES.map((s) => s.id).filter((x) => (x === id ? on : scenes.value.includes(x)));
  Object.assign(props.book, { scenes: next, updatedAt: Date.now() });
}

/** 角色多的时候先列单独选过的，别的收着 */
const FEW = 5;
const allOpen = ref(false);
const rows = computed(() => {
  const list = [...chars.list].sort((a, b) => Number(hasOwnLore(props.book, b)) - Number(hasOwnLore(props.book, a)));
  const own = list.filter((c) => hasOwnLore(props.book, c)).length;
  return allOpen.value ? list : list.slice(0, Math.max(FEW, own));
});
const picking = ref<string | null>(null);

const nowhere = computed(() => !props.book.global && !scenes.value.length && !chars.list.some((c) => hasOwnLore(props.book, c)));
const off = computed(() => loreOffPresets(props.book));
</script>

<template>
  <div data-testid="lorebook-scope">
    <div class="group-title">用在哪</div>
    <van-cell-group inset>
      <van-cell title="全局打开" label="所有角色、所有场景都用" center>
        <template #right-icon><van-switch :model-value="!!book.global" size="22px" aria-label="全局打开" data-testid="scope-global" @update:model-value="setGlobal" /></template>
      </van-cell>
      <van-cell title="所有角色" label="选场景：在那里和谁都用" :value="scenes.length ? loreScenesText(scenes, 2) : '没选'" is-link center data-testid="scope-scenes" @click="scenesOpen = true" />
    </van-cell-group>

    <div class="group-title">
      每个角色单独选
      <button v-if="chars.list.length > rows.length || allOpen" type="button" class="action" @click="allOpen = !allOpen">{{ allOpen ? '收起' : `全部 ${chars.list.length} 个` }}</button>
    </div>
    <van-cell-group v-if="chars.list.length" inset>
      <van-cell v-for="c in rows" :key="c.id" :title="c.name" :value="loreUseText(book, c)" is-link center :data-character="c.id" @click="picking = c.id" />
    </van-cell-group>
    <p class="note" data-testid="scope-note">
      {{ nowhere ? '还没选，这本现在哪里都不会用。' : '单独给角色选的最优先：全局开着、所有角色都用的，也能让某个角色在某个场景不用。下一条回复起生效。' }}
      <RouterLink to="/me/lorebooks?view=scene" class="text-accent-ink">按场景看谁用哪本</RouterLink>
    </p>
    <LoreOffNotice :rows="off" class="mx-4 mt-2.5" />

    <van-popup v-model:show="scenesOpen" position="bottom" round teleport="body" :style="{ maxHeight: '85%' }">
      <div class="sheet" data-testid="scope-scenes-sheet">
        <div class="sheet-title">所有角色在哪些场景用「{{ book.name }}」</div>
        <LoreSceneChips :on="scenes" @toggle="toggleScene" />
        <van-button round block type="primary" class="!mt-5" @click="scenesOpen = false">好了</van-button>
      </div>
    </van-popup>
    <LoreCharacterSheet :book="book" :character-id="picking" @close="picking = null" />
  </div>
</template>

<style scoped>
/* 右边写场景名的几格：标题短，值多占一点 */
:deep(.van-cell--clickable .van-cell__title) {
  flex: 0 1 auto;
  min-width: 5em;
}
:deep(.van-cell--clickable .van-cell__value) {
  flex: 1 1 0;
  min-width: 0;
}
</style>
