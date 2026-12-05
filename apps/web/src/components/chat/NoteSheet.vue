<script setup lang="ts">
import { todayPick } from '@app/shared';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAcademicsStore } from '@/stores/academics';

/**
 * 聊天 ＋ → 记一笔（学业第 6 条）：挑记在哪一项上（默认今天的书桌上那一项），写一句，记下后她回一句。
 * 记下以后的事（存进那一项、在聊天里发出来、她回）在 services/studyNotes.ts
 */
const emit = defineEmits<{ save: [target: { courseId: string; itemId: string }, text: string]; close: [] }>();
const store = useAcademicsStore();
const router = useRouter();

const options = computed(() =>
  (store.state.data?.courses ?? []).flatMap((c) => c.items.filter((i) => !i.done).map((i) => ({ key: `${c.id}|${i.id}`, label: `${c.name} · ${i.title}` }))),
);
const first = (() => {
  const d = store.state.data;
  const p = d ? todayPick(d.courses, store.today) : null;
  return p ? `${p.course.id}|${p.item.id}` : '';
})();
const target = ref(first || options.value[0]?.key || '');
const text = ref('');

function save() {
  const [courseId, itemId] = target.value.split('|');
  if (!courseId || !itemId || !text.value.trim()) return;
  emit('save', { courseId, itemId }, text.value.trim());
}
function toAcademics() {
  emit('close');
  void router.push('/academics');
}
</script>

<template>
  <form class="sheet" data-testid="chat-note-sheet" @submit.prevent="save">
    <div class="sheet-title">记一笔</div>
    <template v-if="options.length">
      <select v-model="target" class="note-field" aria-label="记在哪一项上">
        <option v-for="o in options" :key="o.key" :value="o.key">{{ o.label }}</option>
      </select>
      <textarea v-model="text" class="note-field note-text mt-2" rows="12" maxlength="4000" placeholder="想到的思路、要查的东西，写多长都行" aria-label="记一笔" />
      <van-button type="primary" round block native-type="submit" class="!mt-3" :disabled="!text.trim()">记下</van-button>
    </template>
    <template v-else>
      <div class="text-[13px] text-ink-2">学业页上还没有没做完的作业，记一笔要记在某一项上。</div>
      <van-button round block class="!mt-3" @click="toAcademics">去学业页加</van-button>
    </template>
  </form>
</template>

<style scoped>
.note-text {
  min-height: 42vh;
  resize: vertical;
}
.note-field {
  width: 100%;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--bg-2);
  color: inherit;
  font-size: 14px;
  line-height: 1.5;
}
</style>
