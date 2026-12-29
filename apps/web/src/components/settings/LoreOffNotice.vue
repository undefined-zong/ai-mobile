<script setup lang="ts">
import { showToast } from 'vant';
import { computed, ref } from 'vue';
import type { LoreOffPreset } from '@/services/loreScope';

/** 选了在这里用、那里的预设却关着"使用世界书"：列出来，点一下就打开。多的时候先收着 */
const props = defineProps<{ rows: LoreOffPreset[] }>();
const open = ref(false);
const shown = computed(() => (open.value || props.rows.length <= 2 ? props.rows : []));
const places = computed(() => [...new Set(props.rows.flatMap((r) => r.places))]);

function turnOn(rows: LoreOffPreset[]) {
  for (const { preset } of rows) Object.assign(preset, { worldInfoEnabled: true, updatedAt: Date.now() });
  showToast(rows.length === 1 ? `「${rows[0]!.preset.name}」打开了"使用世界书"` : `${rows.length} 个预设都打开了"使用世界书"`);
}
</script>

<template>
  <div v-if="rows.length" class="off" data-testid="lore-off">
    <div class="text-[12.5px] text-ink-2 leading-relaxed">
      <span class="i-lucide-circle-alert warn" />{{ places.join('、') }}用的预设关着"使用世界书"，世界书在那里发不出去。打开以后，那里选了要用的世界书都会发。
    </div>
    <div v-for="o in shown" :key="o.preset.id" class="off-row" :data-preset="o.preset.id">
      <RouterLink :to="`/me/presets/${o.preset.id}`" class="flex-1 min-w-0 off-link">
        <span class="block text-[13.5px] truncate">{{ o.preset.name }}</span>
        <span class="block text-[11.5px] text-ink-3 truncate">{{ o.places.join('、') }}</span>
      </RouterLink>
      <button type="button" class="btn press" :aria-label="`打开「${o.preset.name}」的使用世界书`" @click="turnOn([o])">打开</button>
    </div>
    <div v-if="rows.length > 1" class="flex gap-2 mt-2.5">
      <button v-if="rows.length > 2" type="button" class="btn plain press" :aria-expanded="open" @click="open = !open">{{ open ? '收起' : `看是哪 ${rows.length} 个预设` }}</button>
      <button type="button" class="btn press" data-testid="lore-off-all" @click="turnOn(rows)">全部打开</button>
    </div>
  </div>
</template>

<style scoped>
.off {
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--panel);
}
.warn {
  margin-right: 5px;
  vertical-align: -2px;
  color: var(--warn);
}
.off-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}
.off-link {
  color: var(--ink);
  text-decoration: none;
}
.btn {
  flex-shrink: 0;
  height: 32px;
  padding: 0 14px;
  border-radius: 99px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 13px;
}
.btn.plain {
  background: var(--surface);
  color: var(--ink-2);
}
</style>
