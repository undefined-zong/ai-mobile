<script setup lang="ts">
import { LORE_SCENES, type LoreSceneId } from '@app/shared';
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Segmented from '@/components/common/Segmented.vue';
import LoreByScene from '@/components/settings/LoreByScene.vue';
import PageHeader from '@/layouts/PageHeader.vue';
import { loreScopeLabels } from '@/services/loreScope';
import { useLibraryStore } from '@/stores/library';

/** 世界书库；"按场景"看每个角色在一个场景里用哪几本（?view=scene&scene=场景） */
const lib = useLibraryStore();
const route = useRoute();
const router = useRouter();
const view = computed({
  get: () => (route.query.view === 'scene' ? 'scene' : 'all'),
  set: (v: 'all' | 'scene') => void router.replace({ query: v === 'scene' ? { ...route.query, view: v } : {} }),
});
const scene = computed({
  get: () => LORE_SCENES.find((s) => s.id === route.query.scene)?.id ?? 'free',
  set: (v: LoreSceneId) => void router.replace({ query: { view: 'scene', scene: v } }),
});
function create() {
  void router.push(`/me/lorebooks/${lib.createLorebook().id}`);
}
</script>

<template>
  <div class="page" data-page="lorebooks">
    <PageHeader title="世界书" subtitle="关键词触发的设定，兼容 SillyTavern World Info" fallback="/me">
      <template #right>
        <RouterLink to="/import" class="icon-btn" aria-label="导入世界书"><span class="i-lucide-file-down text-[20px]" /></RouterLink>
      </template>
    </PageHeader>
    <div class="page-scroll">
      <Segmented v-model="view" sticky :options="[{ value: 'all', label: '全部' }, { value: 'scene', label: '按场景' }]" />
      <LoreByScene v-if="view === 'scene'" v-model="scene" class="px-4 pt-1 pb-10" />
      <div v-else class="px-4 pt-1 pb-10 grid gap-3 content-start">
        <RouterLink v-for="b in lib.lorebooks" :key="b.id" :to="`/me/lorebooks/${b.id}`" class="book press">
          <span class="book-icon"><span class="i-lucide-library-big" /></span>
          <div class="flex-1 min-w-0">
            <div class="text-[16px] font-600">{{ b.name }}</div>
            <div class="text-[12.5px] text-ink-2">{{ b.description }}</div>
            <div class="flex flex-wrap gap-1.5 mt-2">
              <span class="tag">{{ b.entries.length }} 条</span>
              <span class="tag">常驻 {{ b.entries.filter((e) => e.constant).length }}</span>
              <span class="tag">扫描深度 {{ b.scanDepth }}</span>
              <span v-for="(n, i) in loreScopeLabels(b)" :key="i" class="tag accent">{{ n }}</span>
              <span v-if="!loreScopeLabels(b).length" class="tag">没选用在哪</span>
            </div>
          </div>
          <span class="i-lucide-chevron-right text-ink-3" />
        </RouterLink>
        <button type="button" class="add press" data-testid="lorebook-create" @click="create"><span class="i-lucide-plus" />新建世界书</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.book {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 14px;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: inherit;
  text-decoration: none;
}
.book-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 14px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 20px;
  flex-shrink: 0;
}
.add {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 48px;
  border-radius: 16px;
  border: 1.5px dashed var(--border);
  color: var(--ink-2);
}
</style>
