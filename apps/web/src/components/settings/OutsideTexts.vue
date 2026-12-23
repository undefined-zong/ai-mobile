<script setup lang="ts">
import { DEFAULT_PRESET_FORMATS, PROGRAM_LINES, type Preset, type PresetFormats, type ProgramLineId } from '@app/shared';
import { useAiStore } from '@/stores/ai';

/** 块外面、程序自己会加的字：预设的格式文字（只有这个预设用），和所有预设共用的几句（重试、开场占位、测试连接） */
const props = defineProps<{ preset: Preset; roleplay: boolean }>();
const emit = defineEmits<{ touch: [] }>();
const ai = useAiStore();

type TextFormat = { [K in keyof PresetFormats]: PresetFormats[K] extends string ? K : never }[keyof PresetFormats];
const FORMATS: { key: TextFormat; label: string }[] = [
  { key: 'newChatPrompt', label: '聊天记录前面加的一句' },
  { key: 'newExampleChatPrompt', label: '每段示例对话前面加的一句' },
  { key: 'sendIfEmpty', label: '最后一条是角色说的时，替你补的一句' },
  { key: 'wiFormat', label: '世界书外面包的字（{0} 是内容）' },
  { key: 'personalityFormat', label: '角色性格外面包的字' },
  { key: 'scenarioFormat', label: '角色场景外面包的字' },
];
const formats = () => props.preset.formats ?? DEFAULT_PRESET_FORMATS;
function setFormat(key: TextFormat, value: string) {
  props.preset.formats = { ...DEFAULT_PRESET_FORMATS, ...props.preset.formats, [key]: value };
  emit('touch');
}
const LINES = Object.entries(PROGRAM_LINES) as [ProgramLineId, { label: string; text: string }][];
function setLine(id: ProgramLineId, value: string) {
  const next = { ...ai.lines };
  if (!value.trim() || value === PROGRAM_LINES[id].text) delete next[id];
  else next[id] = value;
  ai.setLines(next);
}
const rows = (s: string) => Math.max(1, Math.ceil(s.length / 24));
</script>

<template>
  <div class="px-1" data-testid="outside-texts">
    <template v-if="roleplay">
      <div class="field-label">块外面的字（这个预设）</div>
      <div v-for="f in FORMATS" :key="f.key" class="mb-2">
        <label class="lab" :for="`fmt-${f.key}`">{{ f.label }}</label>
        <textarea :id="`fmt-${f.key}`" :value="formats()[f.key]" class="textarea" :rows="rows(formats()[f.key])" placeholder="空着：不加" spellcheck="false" @change="setFormat(f.key, ($event.target as HTMLTextAreaElement).value)" />
      </div>
    </template>
    <div class="field-label">块外面的字（所有预设共用）</div>
    <div v-for="[id, l] in LINES" :key="id" class="mb-2">
      <label class="lab" :for="`line-${id}`">{{ l.label }}</label>
      <textarea :id="`line-${id}`" :value="ai.lines[id] ?? l.text" class="textarea" :rows="rows(ai.lines[id] ?? l.text)" spellcheck="false" @change="setLine(id, ($event.target as HTMLTextAreaElement).value)" />
    </div>
    <p class="lab">清空就用回原来的。</p>
  </div>
</template>

<style scoped>
.lab {
  display: block;
  margin: 0 0 4px;
  font-size: 12.5px;
  color: var(--ink-3);
}
</style>
