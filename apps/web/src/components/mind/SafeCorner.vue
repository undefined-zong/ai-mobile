<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useWellnessStore } from '@/stores/wellness';
import MindArt from './MindArt.vue';
import type { MindDone } from './util';

/** 安心角落：照几个问题写下你待着最舒服的地方，写好变成一张卡片，随时回来看、能改 */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const FIELDS = [
  { key: 'place', q: '在哪？', hint: '外婆家的阁楼、常去的那家咖啡店、被窝里……' },
  { key: 'light', q: '光是什么样的？', hint: '傍晚斜进来的太阳、一盏暖黄的台灯' },
  { key: 'sound', q: '听得到什么？', hint: '雨打在窗上、远处有人在练琴' },
  { key: 'smell', q: '闻得到什么？', hint: '刚晒过的被子、热可可' },
  { key: 'who', q: '谁在？', hint: '一只打呼噜的猫、只有你自己' },
  { key: 'doing', q: '你在做什么？', hint: '窝着看漫画、什么都不做' },
] as const;
type Key = (typeof FIELDS)[number]['key'];

const form = reactive<Record<Key, string>>({ place: '', light: '', sound: '', smell: '', who: '', doing: '' });
const editing = ref(!store.data.corner);
function edit() {
  const c = store.data.corner;
  for (const f of FIELDS) form[f.key] = c?.[f.key] ?? '';
  editing.value = true;
}
if (editing.value) edit();
const ready = computed(() => !!form.place.trim());
function save() {
  const data = Object.fromEntries(FIELDS.map((f) => [f.key, form[f.key].trim().slice(0, 200)])) as Record<Key, string>;
  store.saveCorner(data);
  editing.value = false;
  emit('done', { text: `写下了安心角落：${data.place}${data.doing ? `，在那儿${data.doing}` : ''}` });
}
const story = computed(() => {
  const c = store.data.corner;
  if (!c) return '';
  return [
    c.place && `你在${c.place}。`,
    c.light && `${c.light}。`,
    c.sound && `耳边是${c.sound}。`,
    c.smell && `空气里有${c.smell}。`,
    c.who && `${c.who}在。`,
    c.doing && `你${c.doing}。`,
  ]
    .filter(Boolean)
    .join('');
});
</script>

<template>
  <div>
    <div v-if="!editing && store.data.corner" class="card">
      <MindArt name="corner" :size="110" class="mx-auto" />
      <div class="text-[16px] leading-[1.9] mt-3 font-serif">{{ story }}</div>
      <button type="button" class="m-btn soft block mt-4" @click="edit">改一改</button>
    </div>
    <div v-else class="m-box">
      <div v-for="f in FIELDS" :key="f.key" class="mb-3">
        <div class="text-[14px] font-700 mb-2">{{ f.q }}</div>
        <input v-model="form[f.key]" class="m-input" :placeholder="f.hint" maxlength="200" />
      </div>
      <button type="button" class="m-btn block" :disabled="!ready" @click="save">写好了</button>
    </div>
  </div>
</template>

<style scoped>
.card {
  padding: 22px 22px 18px;
  border-radius: 28px;
  background: linear-gradient(#fff7e6, #fbefe0);
  border: 1.5px solid #efdfc0;
  text-align: center;
}
</style>
