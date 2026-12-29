<script setup lang="ts">
import type { StickerPack } from '@app/shared';
import { showConfirmDialog, showToast } from 'vant';
import { ref } from 'vue';
import PageHeader from '@/layouts/PageHeader.vue';
import StickerImage from '@/components/common/StickerImage.vue';
import { useCharacterStore } from '@/stores/characters';
import { useLibraryStore } from '@/stores/library';
import { useStickerStore } from '@/stores/stickers';

/**
 * 我的 → 表情包（stores/stickers.ts，设计文档 §5.7）：每套表情包是一本世界书。
 * 这里看图、点名字把这本世界书绑给谁（同角色卡 → 世界书里勾选）、点「所有人」全局打开、删掉这本世界书；
 * 粘贴文字或选 .txt 文件（一行"名字--链接"，第一行可以写套名和来源）照模板建一本新的
 */
const store = useStickerStore();
const chars = useCharacterStore();
const lib = useLibraryStore();
const open = ref<string | null>(null);
const paste = ref('');
const fileInput = ref<HTMLInputElement | null>(null);
const BAD = '没读到表情包：一行写一张，"名字--链接"';

function preview(p: StickerPack) {
  return open.value === p.id ? p.stickers : p.stickers.slice(0, 8);
}

function importPaste() {
  const book = store.importText(paste.value);
  if (!book) {
    showToast(BAD);
    return;
  }
  paste.value = '';
  open.value = store.packs.find((p) => p.bookId === book.id)?.id ?? null;
  showToast(`建好了世界书「${book.name}」，点下面的名字绑到角色上，或者点「所有人」`);
}

/** 全局打开 / 关掉（同世界书编辑页的"全局打开"） */
function toggleGlobal(p: StickerPack) {
  const b = lib.lorebookById(p.bookId);
  if (!b) return;
  b.global = !b.global;
  b.updatedAt = Date.now();
}

async function importFiles(e: Event) {
  const files = [...((e.target as HTMLInputElement).files ?? [])];
  (e.target as HTMLInputElement).value = '';
  let ok = 0;
  for (const f of files) if (store.importText(await f.text(), f.name.replace(/\.[^.]+$/, ''))) ok++;
  showToast(ok ? `建好了 ${ok} 本表情包世界书` : BAD);
}

async function remove(p: StickerPack) {
  const yes = await showConfirmDialog({
    title: `删掉世界书「${p.bookName}」？`,
    message: '能发它的角色就发不了这套了；聊天里已经发过的还在。',
    confirmButtonText: '删掉',
  }).then(
    () => true,
    () => false,
  );
  if (!yes) return;
  chars.forgetLorebook(p.bookId);
  lib.removeLorebook(p.bookId);
}
</script>

<template>
  <div class="page" data-page="stickers">
    <PageHeader title="表情包" fallback="/me" />
    <div class="page-scroll pb-10">
      <p class="note mt-2">每套表情包是一本世界书：绑给谁，谁就能在聊天里发这套（点下面的名字，或者在角色卡 → 世界书里勾）；点「所有人」就是全局打开，每个角色都能发，再点名字能让Ta单独不发。你在输入框旁边的笑脸里每套都能发。图片是链接，要联网才看得到。</p>

      <div v-for="p in store.packs" :key="p.id" class="pack" :data-testid="`pack-${p.name}`">
        <div class="pack-head">
          <button type="button" class="pack-title" :aria-expanded="open === p.id" @click="open = open === p.id ? null : p.id">
            <span class="name">{{ p.name }}</span>
            <span class="meta">{{ p.stickers.length }} 张<template v-if="p.source"> · {{ p.source }}</template></span>
          </button>
          <RouterLink :to="`/me/lorebooks/${p.bookId}`" class="del" :aria-label="`在世界书里改${p.name}`"><span class="i-lucide-library-big" /></RouterLink>
          <button type="button" class="del" :aria-label="`删掉${p.name}`" @click="remove(p)"><span class="i-lucide-trash-2" /></button>
        </div>
        <div class="grid">
          <div v-for="st in preview(p)" :key="st.name" class="cell">
            <StickerImage :name="st.name" :url="st.url" :size="60" />
            <span class="cell-name">{{ st.name }}</span>
          </div>
        </div>
        <button v-if="p.stickers.length > 8" type="button" class="more" @click="open = open === p.id ? null : p.id">
          {{ open === p.id ? '收起' : `全部 ${p.stickers.length} 张` }}
        </button>
        <div v-if="chars.list.length" class="who">
          <span class="who-label">绑给</span>
          <button
            type="button"
            class="chip"
            :class="{ on: lib.lorebookById(p.bookId)?.global }"
            :aria-pressed="!!lib.lorebookById(p.bookId)?.global"
            :data-testid="`pack-global-${p.name}`"
            @click="toggleGlobal(p)"
          >
            所有人
          </button>
          <button
            v-for="c in chars.list"
            :key="c.id"
            type="button"
            class="chip"
            :class="{ on: store.canSend(p.bookId, c.id) }"
            :aria-pressed="store.canSend(p.bookId, c.id)"
            @click="store.toggleSend(p.bookId, c.id)"
          >
            {{ c.name }}
          </button>
        </div>
      </div>

      <div class="group-title">导入一套（建一本新的世界书）</div>
      <div class="import">
        <textarea v-model="paste" class="paste" rows="5" placeholder="粘贴一套：第一行可以写套名，下面一行一张&#10;小猫 来源某某&#10;开心--https://…/a.gif&#10;哼--https://…/b.jpg" />
        <div class="flex gap-2">
          <van-button size="small" type="primary" :disabled="!paste.trim()" @click="importPaste">导入这套</van-button>
          <van-button size="small" @click="fileInput?.click()">选 .txt 文件</van-button>
        </div>
        <input ref="fileInput" type="file" accept=".txt,text/plain" multiple class="hidden" @change="importFiles" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.pack {
  margin: 12px 16px 0;
  padding: 12px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid var(--border);
}
.pack-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.pack-title {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
  text-align: left;
}
.name {
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}
.meta {
  font-size: 12px;
  color: var(--ink-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.del {
  color: var(--ink-3);
  font-size: 16px;
  padding: 4px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px 6px;
  margin-top: 10px;
}
.cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  min-width: 0;
  min-height: 80px;
}
.cell-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10.5px;
  color: var(--ink-3);
}
.more {
  display: block;
  margin: 8px auto 0;
  font-size: 12.5px;
  color: var(--accent-ink);
}
.who {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}
.who-label {
  font-size: 12.5px;
  color: var(--ink-3);
  margin-right: 2px;
}
.chip {
  padding: 3px 10px;
  border-radius: 99px;
  border: 1px solid var(--border);
  font-size: 12.5px;
  color: var(--ink-3);
}
.chip.on {
  border-color: var(--accent-line);
  background: var(--accent-soft);
  color: var(--accent-ink);
}
.import {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0 16px;
}
.paste {
  width: 100%;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--panel);
  font-size: 13px;
  line-height: 1.5;
  resize: vertical;
}
</style>
