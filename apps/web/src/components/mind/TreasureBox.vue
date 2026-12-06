<script setup lang="ts">
import { showToast } from 'vant';
import { computed, ref } from 'vue';
import { putAsset } from '@/services/assets';
import { useWellnessStore } from '@/stores/wellness';
import { uid } from '@/utils/id';
import { compressPhoto } from '@/utils/image';
import MindArt from './MindArt.vue';
import TreasurePhoto from './TreasurePhoto.vue';
import { dayLabel, type MindDone } from './util';

/** 宝盒：收下开心的瞬间（一句话，可以配一张照片），想笑的时候随手翻一张 */
const emit = defineEmits<{ done: [MindDone] }>();
const store = useWellnessStore();

const text = ref('');
const photoKey = ref<string | null>(null);
const busy = ref(false);
async function pick(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  busy.value = true;
  try {
    const { bytes, mime } = await compressPhoto(file, 1400, 0.84);
    photoKey.value = await putAsset(bytes, mime);
  } catch (err) {
    showToast(err instanceof Error ? err.message : '照片存不进来');
  } finally {
    busy.value = false;
  }
}
function save() {
  const t = text.value.trim();
  if (!t && !photoKey.value) return;
  store.data.treasures.unshift({ id: uid('tr'), text: t.slice(0, 400), photoKey: photoKey.value, at: Date.now() });
  emit('done', { text: `往宝盒里收了一个开心的瞬间${t ? `：${t.slice(0, 120)}` : '（一张照片）'}` });
  text.value = '';
  photoKey.value = null;
}

const shown = ref<string | null>(null);
const shownItem = computed(() => store.data.treasures.find((x) => x.id === shown.value) ?? null);
function draw() {
  const list = store.data.treasures.filter((x) => x.id !== shown.value);
  const pool = list.length ? list : store.data.treasures;
  shown.value = pool[Math.floor(Math.random() * pool.length)]?.id ?? null;
}
function remove(id: string) {
  store.data.treasures = store.data.treasures.filter((x) => x.id !== id);
  if (shown.value === id) shown.value = null;
}
</script>

<template>
  <div>
    <div class="m-box">
      <textarea v-model="text" class="m-textarea" placeholder="今天让你笑出来的一件事" maxlength="400" />
      <div class="m-row mt-2">
        <label class="m-btn soft small pick">
          <span :class="busy ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-image-plus'" />{{ photoKey ? '换一张照片' : '配一张照片' }}
          <input type="file" accept="image/*" class="hidden" @change="pick" />
        </label>
        <span v-if="photoKey" class="thumb"><TreasurePhoto :asset-key="photoKey" /></span>
        <span class="flex-1" />
        <button type="button" class="m-btn small" :disabled="busy || (!text.trim() && !photoKey)" @click="save">收进宝盒</button>
      </div>
    </div>

    <div class="m-box mt-3 flex flex-col items-center text-center">
      <MindArt name="treasure" :size="84" />
      <div class="text-[14px] mt-1">宝盒里有 {{ store.data.treasures.length }} 个瞬间</div>
      <button type="button" class="m-btn mt-3" :disabled="!store.data.treasures.length" @click="draw">随手翻一张</button>
      <div v-if="shownItem" class="reveal mt-3">
        <div v-if="shownItem.photoKey" class="reveal-photo"><TreasurePhoto :asset-key="shownItem.photoKey" /></div>
        <div v-if="shownItem.text" class="text-[15px] leading-relaxed mt-2 whitespace-pre-wrap">{{ shownItem.text }}</div>
        <div class="m-meta mt-1">{{ dayLabel(store.dayOf(shownItem.at)) }}</div>
      </div>
    </div>

    <template v-if="store.data.treasures.length">
      <div class="m-section">收下的瞬间</div>
      <div class="grid">
        <div v-for="t in store.data.treasures" :key="t.id" class="tile">
          <div v-if="t.photoKey" class="tile-photo"><TreasurePhoto :asset-key="t.photoKey" /></div>
          <div v-if="t.text" class="tile-text">{{ t.text }}</div>
          <div class="m-row px-2 pb-1">
            <span class="m-meta flex-1">{{ dayLabel(store.dayOf(t.at)) }}</span>
            <button type="button" class="m-x" aria-label="删掉" @click="remove(t.id)"><span class="i-lucide-x" /></button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pick {
  cursor: pointer;
}
.thumb {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  overflow: hidden;
}
.reveal {
  width: 100%;
  padding: 14px;
  border-radius: 20px;
  background: #fffdf8;
  animation: pop 0.35s var(--ease) both;
}
.reveal-photo {
  border-radius: 14px;
  overflow: hidden;
  max-height: 280px;
}
@keyframes pop {
  from {
    opacity: 0;
    transform: scale(0.92) rotate(-2deg);
  }
}
.grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.tile {
  border-radius: 20px;
  overflow: hidden;
  background: var(--m-card);
}
.tile-photo {
  aspect-ratio: 1;
}
.tile-text {
  padding: 10px 12px 4px;
  font-size: 13.5px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
