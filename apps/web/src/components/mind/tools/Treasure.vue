<script setup lang="ts">
import type { Treasure } from '@app/shared';
import { showConfirmDialog, showToast } from 'vant';
import { computed, ref } from 'vue';
import AssetImg from '@/components/common/AssetImg.vue';
import MindArt from '../MindArt.vue';
import MindSheet from '../MindSheet.vue';
import ShareToHer from '../ShareToHer.vue';
import { dayLabel } from '../util';
import { putAsset } from '@/services/assets';
import { useMindStore } from '@/stores/mind';
import { compressPhoto } from '@/utils/image';

/** 宝盒：开心的瞬间连照片一起收进来；"随手翻一个"抽一个出来重温 */
const mind = useMindStore();
const data = computed(() => mind.state.data!);
const list = computed(() => [...data.value.treasures].reverse());

// —— 收进来 ——
const adding = ref(false);
const title = ref('');
const note = ref('');
const photoKey = ref<string | undefined>();
const uploading = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
function startAdd() {
  title.value = '';
  note.value = '';
  photoKey.value = undefined;
  adding.value = true;
}
async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  (e.target as HTMLInputElement).value = '';
  if (!file) return;
  uploading.value = true;
  try {
    const { bytes, mime } = await compressPhoto(file, 1600);
    photoKey.value = await putAsset(bytes, mime);
  } catch {
    showToast('这张照片读不出来，换一张');
  } finally {
    uploading.value = false;
  }
}
function save() {
  if (!title.value.trim()) return;
  mind.addTreasure({ title: title.value, note: note.value, photoKey: photoKey.value });
  adding.value = false;
  opening.value = true;
  setTimeout(() => (opening.value = false), 900);
}

// —— 看一个 ——
const viewing = ref<Treasure | null>(null);
const viewOpen = computed({ get: () => !!viewing.value, set: (v) => !v && (viewing.value = null) });
function shuffle() {
  const all = data.value.treasures;
  if (!all.length) return;
  let next = all[Math.floor(Math.random() * all.length)]!;
  if (all.length > 1 && next.id === viewing.value?.id) next = all[(all.indexOf(next) + 1) % all.length]!;
  viewing.value = next;
}
async function remove(t: Treasure) {
  const ok = await showConfirmDialog({ title: '从宝盒里拿掉？', message: `「${t.title}」${t.photoKey ? '和照片' : ''}会一起删掉。`, confirmButtonText: '删掉' }).then(
    () => true,
    () => false,
  );
  if (!ok) return;
  mind.dropTreasure(t.id);
  viewing.value = null;
}
const opening = ref(false);
const TINTS = ['#fbe7c4', '#e3f2e4', '#e2eef8', '#fbe4da', '#ece5f6'];
</script>

<template>
  <div class="mind-scroll">
    <section class="mind-card paper text-center">
      <MindArt name="chest" :size="120" class="mx-auto chest" :class="{ open: opening }" />
      <div class="text-[18px] font-800 mt-2">宝盒里有 {{ data.treasures.length }} 个开心的瞬间</div>
      <div class="flex gap-2 justify-center mt-4">
        <button class="mind-btn" @click="startAdd"><span class="i-lucide-plus" />收进来</button>
        <button class="mind-btn soft" :disabled="!data.treasures.length" @click="shuffle"><span class="i-lucide-shuffle" />随手翻一个</button>
      </div>
    </section>

    <div class="mind-h">都在这里</div>
    <div v-if="!list.length" class="mind-empty">今天有一点点开心的事，就收进来：一张照片、一句话都行。</div>
    <div class="grid grid-cols-2 gap-3">
      <button v-for="(t, i) in list" :key="t.id" class="gem mind-tap" :style="{ background: TINTS[i % TINTS.length] }" @click="viewing = t">
        <div v-if="t.photoKey" class="gem-photo"><AssetImg :asset-key="t.photoKey" :alt="t.title" /></div>
        <div class="gem-body">
          <div class="font-800 text-[15px] line-clamp-2">{{ t.title }}</div>
          <div class="mind-muted">{{ dayLabel(t.date, mind.today) }}</div>
        </div>
      </button>
    </div>

    <MindSheet v-model:open="adding" title="收进宝盒">
      <button class="photo-pick" :disabled="uploading" @click="fileInput?.click()">
        <AssetImg v-if="photoKey" :asset-key="photoKey" />
        <span v-else class="flex flex-col items-center gap-1 text-[var(--m-ink-3)]"><span class="i-lucide-image-plus text-[30px]" />{{ uploading ? '正在放进来…' : '放一张照片（可以不放）' }}</span>
      </button>
      <input ref="fileInput" type="file" accept="image/*" class="hidden" @change="onFile" />
      <input v-model="title" class="mind-field mt-3" maxlength="40" placeholder="这个瞬间叫什么（必填）" />
      <textarea v-model="note" class="mind-field mt-2.5" rows="3" maxlength="600" placeholder="当时发生了什么，为什么开心" />
      <button class="mind-btn block mt-4" :disabled="!title.trim() || uploading" @click="save">收进来</button>
    </MindSheet>

    <MindSheet v-model:open="viewOpen">
      <template v-if="viewing">
        <div v-if="viewing.photoKey" class="view-photo"><AssetImg :asset-key="viewing.photoKey" :alt="viewing.title" /></div>
        <div class="text-[21px] font-800 mt-3">{{ viewing.title }}</div>
        <div class="mind-muted">{{ dayLabel(viewing.date, mind.today) }}</div>
        <div v-if="viewing.note" class="text-[16px] leading-relaxed mt-3 whitespace-pre-wrap">{{ viewing.note }}</div>
        <div class="flex gap-2 mt-5 flex-wrap">
          <button class="mind-btn soft" @click="shuffle"><span class="i-lucide-shuffle" />再翻一个</button>
          <ShareToHer tool="treasure" :text="`${viewing.title}${viewing.note ? `：${viewing.note}` : ''}`" />
          <button class="mind-btn soft small ml-auto self-center" @click="remove(viewing)"><span class="i-lucide-trash-2" /></button>
        </div>
      </template>
    </MindSheet>
  </div>
</template>

<style scoped>
.chest {
  transition: transform 0.5s var(--ease);
}
.chest.open {
  animation: chest-bounce 0.8s var(--ease);
}
@keyframes chest-bounce {
  30% {
    transform: translateY(-10px) rotate(-4deg);
  }
  60% {
    transform: translateY(2px) rotate(2deg);
  }
}
.gem {
  display: flex;
  flex-direction: column;
  border-radius: 24px;
  overflow: hidden;
  text-align: left;
  min-height: 96px;
}
.gem-photo {
  height: 120px;
}
.gem-body {
  padding: 12px 14px 14px;
}
.photo-pick {
  width: 100%;
  height: 180px;
  border-radius: 22px;
  border: 2.5px dashed var(--m-line);
  background: var(--m-paper);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
}
.view-photo {
  height: 260px;
  border-radius: 22px;
  overflow: hidden;
}
</style>
