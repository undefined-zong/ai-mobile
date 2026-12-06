<script setup lang="ts">
import { FEELINGS, MOODS, type MoodKey } from '@app/shared';
import { ref, watch } from 'vue';
import MindArt from './MindArt.vue';
import MindSheet from './MindSheet.vue';
import { useMindStore } from '@/stores/mind';

/** 首页的心情打卡：挑一张小猫脸，再点几个词、写一句（都能空着） */
const open = defineModel<boolean>('open', { required: true });
const props = defineProps<{ mood: MoodKey | null }>();
const emit = defineEmits<{ saved: [MoodKey] }>();
const mind = useMindStore();

const mood = ref<MoodKey>('okay');
const feelings = ref<string[]>([]);
const note = ref('');
watch(open, (v) => {
  if (!v) return;
  mood.value = props.mood ?? 'okay';
  feelings.value = [];
  note.value = '';
});
function toggle(f: string) {
  feelings.value = feelings.value.includes(f) ? feelings.value.filter((x) => x !== f) : [...feelings.value, f];
}
function save() {
  mind.addMood({ mood: mood.value, feelings: feelings.value, note: note.value });
  open.value = false;
  emit('saved', mood.value);
}
</script>

<template>
  <MindSheet v-model:open="open" title="现在的心情">
    <div class="grid grid-cols-5 gap-1">
      <button v-for="m in MOODS" :key="m.key" class="face" :class="{ on: mood === m.key }" @click="mood = m.key">
        <MindArt :mood="m.key" :size="54" />
        <span>{{ m.label }}</span>
      </button>
    </div>
    <label class="mind-label">点几个词</label>
    <div class="mind-chips">
      <button v-for="f in FEELINGS" :key="f" class="mind-chip" :class="{ on: feelings.includes(f) }" @click="toggle(f)">{{ f }}</button>
    </div>
    <label class="mind-label">写一句</label>
    <textarea v-model="note" class="mind-field" rows="3" maxlength="500" placeholder="发生了什么、在想什么" />
    <button class="mind-btn block mt-5" @click="save">记下</button>
  </MindSheet>
</template>

<style scoped>
.face {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 0;
  border-radius: 18px;
  font-size: 13px;
  font-weight: 700;
  color: var(--m-ink-2);
  opacity: 0.55;
  transition: opacity 0.2s, transform 0.2s var(--ease);
}
.face.on {
  opacity: 1;
  color: var(--m-ink);
  background: var(--m-card);
  transform: translateY(-2px);
}
</style>
