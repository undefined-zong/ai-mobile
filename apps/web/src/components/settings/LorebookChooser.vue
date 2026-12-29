<script setup lang="ts">
import { computed, ref } from 'vue';
import { useCharacterStore } from '@/stores/characters';
import { useLibraryStore } from '@/stores/library';

/** 从世界书库里挑一本：上面搜名字，点一行就选它。世界书编辑页"复制到""移到"其他世界书用。 */
const props = defineProps<{
  /** 不列出来的（正在编辑的这本） */
  exclude?: string[];
}>();
const emit = defineEmits<{ pick: [id: string] }>();
const lib = useLibraryStore();
const chars = useCharacterStore();

const query = ref('');
const list = computed(() => {
  const q = query.value.trim().toLowerCase();
  return lib.lorebooks
    .filter((b) => !props.exclude?.includes(b.id))
    .filter((b) => !q || b.name.toLowerCase().includes(q) || b.description.toLowerCase().includes(q))
    .map((b) => ({ id: b.id, name: b.name, count: b.entries.length, bound: chars.list.filter((c) => c.lorebookIds.includes(b.id)).map((c) => c.name).join('、') }));
});
</script>

<template>
  <div class="grid gap-2 min-w-0" data-testid="lorebook-chooser">
    <input v-model="query" class="input" type="search" placeholder="搜世界书的名字、说明" aria-label="搜世界书" autocomplete="off" />
    <button v-for="b in list" :key="b.id" type="button" class="row press" :data-book="b.id" @click="emit('pick', b.id)">
      <span class="flex-1 min-w-0 text-left">
        <span class="block text-[14px] font-600 truncate">{{ b.name }}</span>
        <span class="block text-[11.5px] text-ink-3 truncate">{{ b.count }} 条 · {{ b.bound ? `绑给：${b.bound}` : '还没绑给角色' }}</span>
      </span>
      <span class="i-lucide-chevron-right text-ink-3" />
    </button>
    <p v-if="!list.length" class="text-[13px] text-ink-3 text-center py-3 m-0">没有对得上的世界书</p>
  </div>
</template>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 12px;
  border-radius: 14px;
  background: var(--panel);
}
</style>
