<script setup lang="ts">
import { LORE_SCENES, type Character, type Lorebook, type LoreSceneId } from '@app/shared';
import { computed, ref } from 'vue';
import Avatar from '@/components/common/Avatar.vue';
import LoreOffNotice from '@/components/settings/LoreOffNotice.vue';
import LoreSceneChips from '@/components/settings/LoreSceneChips.vue';
import { loreOffIn, loreSource, loreSourceTag } from '@/services/loreScope';
import { useCharacterStore } from '@/stores/characters';
import { useLibraryStore } from '@/stores/library';

/** 挑一个场景，看每个角色在这里用哪几本世界书，点"选世界书"就改（只改这个角色在这个场景的） */
const scene = defineModel<LoreSceneId>({ required: true });
const lib = useLibraryStore();
const chars = useCharacterStore();
const def = computed(() => LORE_SCENES.find((s) => s.id === scene.value) ?? LORE_SCENES[0]!);
const sceneOpen = ref(false);

interface Row {
  /** null 是"所有角色" */
  character: Character | null;
  books: { id: string; name: string; source: string }[];
}
const rows = computed((): Row[] => [
  {
    character: null,
    books: lib.lorebooksFor(scene.value).map((b) => ({ id: b.id, name: b.name, source: b.scenes?.includes(scene.value) ? '' : '全局' })),
  },
  ...chars.list.map((c) => ({
    character: c,
    books: lib.lorebooksFor(scene.value, c).map((b) => ({ id: b.id, name: b.name, source: loreSourceTag(b, c, scene.value) })),
  })),
]);
const off = computed(() => loreOffIn(scene.value));

// —— 选世界书：给一个角色（或者所有角色）勾 ——
const picking = ref<{ characterId: string | null } | null>(null);
const pickOpen = computed({ get: () => !!picking.value, set: (v) => !v && (picking.value = null) });
const who = computed(() => chars.byId(picking.value?.characterId) ?? null);
const query = ref('');
function startPick(c: Character | null) {
  query.value = '';
  picking.value = { characterId: c?.id ?? null };
}
const choices = computed(() => {
  const q = query.value.trim().toLowerCase();
  const c = who.value;
  const used = new Set(c ? lib.lorebooksFor(scene.value, c).map((b) => b.id) : lib.lorebooks.filter((b) => b.scenes?.includes(scene.value)).map((b) => b.id));
  return lib.lorebooks
    .filter((b) => !q || `${b.name} ${b.description}`.toLowerCase().includes(q))
    .map((book) => ({ book, on: used.has(book.id), note: c ? (used.has(book.id) ? loreSource(book, c, scene.value) : '') : book.global ? '全局开着，本来就会用' : '' }));
});
function toggle(book: Lorebook, on: boolean) {
  if (who.value) chars.bindLoreScene(who.value.id, book, scene.value, on);
  else {
    const next = LORE_SCENES.map((s) => s.id).filter((id) => (id === scene.value ? on : book.scenes?.includes(id)));
    Object.assign(book, { scenes: next, updatedAt: Date.now() });
  }
}
</script>

<template>
  <div class="grid gap-3 min-w-0" data-testid="lore-by-scene">
    <button type="button" class="scene press" data-testid="lore-scene" @click="sceneOpen = true">
      <span :class="def.icon" class="text-accent-ink text-[19px]" />
      <span class="flex-1 min-w-0 text-left text-[15.5px] font-600 truncate">{{ def.label }}</span>
      <span class="text-[13px] text-accent-ink">换场景</span>
    </button>
    <LoreOffNotice :rows="off" />

    <div v-for="r in rows" :key="r.character?.id ?? '*'" class="who" :data-who="r.character?.id ?? 'all'">
      <div class="flex items-center gap-2.5">
        <Avatar v-if="r.character" :character="r.character" :size="30" />
        <span v-else class="all"><span class="i-lucide-users-round" /></span>
        <span class="flex-1 min-w-0 text-[15px] font-600 truncate">{{ r.character?.name ?? '所有角色' }}</span>
        <button type="button" class="pick press" :aria-label="`给${r.character?.name ?? '所有角色'}选${def.label}里用的世界书`" @click="startPick(r.character)">选世界书</button>
      </div>
      <div class="flex flex-wrap gap-1.5 mt-2.5">
        <RouterLink v-for="b in r.books" :key="b.id" :to="`/me/lorebooks/${b.id}`" class="used" :data-book="b.id">
          <span class="truncate">{{ b.name }}</span><span v-if="b.source" class="from">{{ b.source }}</span>
        </RouterLink>
        <span v-if="!r.books.length" class="text-[12.5px] text-ink-3">{{ r.character ? '这个场景里没有用世界书' : '没有和谁都用的' }}</span>
      </div>
    </div>

    <van-popup v-model:show="sceneOpen" position="bottom" round teleport="body" :style="{ maxHeight: '85%' }">
      <div class="sheet" data-testid="lore-scene-sheet">
        <div class="sheet-title">看哪个场景</div>
        <LoreSceneChips :on="[scene]" @toggle="(id) => { scene = id; sceneOpen = false; }" />
      </div>
    </van-popup>

    <van-popup v-model:show="pickOpen" position="bottom" round teleport="body" :style="{ maxHeight: '85%' }">
      <div v-if="picking" class="sheet" data-testid="lore-pick-sheet">
        <div class="sheet-title">{{ who?.name ?? '所有角色' }}在「{{ def.label }}」里用哪几本</div>
        <p class="text-[12.5px] text-ink-3 mt-1 mb-3 leading-relaxed">只改{{ who?.name ?? '所有角色' }}在这个场景的，别的场景不变。</p>
        <input v-if="lib.lorebooks.length > 6" v-model="query" class="input mb-2" type="search" placeholder="搜世界书的名字、说明" aria-label="搜世界书" autocomplete="off" />
        <div class="grid gap-2">
          <van-checkbox v-for="x in choices" :key="x.book.id" :model-value="x.on" icon-size="18px" class="choice" :data-book="x.book.id" @update:model-value="(v: boolean) => toggle(x.book, v)">
            <span class="block text-[14.5px] truncate">{{ x.book.name }}</span>
            <span class="block text-[12px] text-ink-3 truncate">{{ x.book.entries.length }} 条{{ x.note ? ` · ${x.note}` : '' }}</span>
          </van-checkbox>
        </div>
        <p v-if="!choices.length" class="text-[13px] text-ink-3 text-center py-3 m-0">没有对得上的世界书</p>
        <van-button round block type="primary" class="!mt-4" @click="picking = null">好了</van-button>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.scene {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 50px;
  padding: 0 14px;
  border-radius: 16px;
  background: var(--accent-soft);
}
.who {
  min-width: 0;
  padding: 12px 14px;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.all {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 99px;
  background: var(--accent-soft);
  color: var(--accent-ink);
}
.pick {
  flex-shrink: 0;
  height: 30px;
  padding: 0 12px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--accent-ink);
  font-size: 13px;
}
.used {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  min-height: 26px;
  padding: 0 10px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 12.5px;
  text-decoration: none;
}
.from {
  flex-shrink: 0;
  color: var(--ink-3);
  font-size: 11px;
}
.choice {
  min-width: 0;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--panel);
}
.choice :deep(.van-checkbox__label) {
  flex: 1;
  min-width: 0;
}
</style>
