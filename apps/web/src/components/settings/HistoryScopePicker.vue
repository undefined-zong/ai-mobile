<script setup lang="ts">
import { HISTORY_SCOPES, loreSceneLabel, moduleTalks, type HistoryScope, type Preset, type PromptBlock } from '@app/shared';
import { computed, onMounted } from 'vue';
import { modulesOf, prepareCounts, scopeCounts } from '@/services/programTexts';

/**
 * 聊天历史拼接块拼哪些聊天消息：全局 / 仅对话 / 仅模块 / 对话和模块（packages/shared/src/historyScope.ts）。
 * 聊天历史右边写着条数（按最近在聊的那条聊天现算），看得出每一种会拼进去多少；别的块只取最近几句，不写
 */
const props = defineProps<{ block: PromptBlock; preset: Preset }>();
const emit = defineEmits<{ touch: [] }>();

const current = computed<HistoryScope>(() => props.block.historyScope ?? 'global');
/** 这个预设用在哪几个模块；主对话自己不算模块 */
const modules = computed(() => modulesOf(props.preset));
const names = computed(() => modules.value.filter((id) => id !== 'free').map((id) => `「${loreSceneLabel(id)}」`).join(''));
const inChat = computed(() => modules.value.includes('free'));
const quiet = computed(() => !!modules.value.length && !modules.value.some(moduleTalks));
const history = computed(() => props.block.identifier === 'chatHistory');
const counts = computed(() => (history.value ? scopeCounts(props.preset) : null));
onMounted(() => {
  if (history.value) void prepareCounts(props.preset);
});

const note = computed(() =>
  [
    !modules.value.length
      ? '这个预设没选给要在聊天里说话的地方用，没有「当前模块」的消息。'
      : quiet.value
        ? `当前模块是${names.value}，自己没有聊天消息：选「仅模块」时这一块是空的。`
        : `当前模块是${[inChat.value ? '主对话' : '', names.value].filter(Boolean).join('和')}。`,
    history.value ? '你在当前模块刚说的话始终会拼进去。' : '',
    '主动消息算在主对话里。',
    counts.value ? `条数按和${counts.value.name}最近的聊天算。` : '',
  ].join(''),
);

function pick(id: HistoryScope) {
  if (id === current.value) return;
  if (id === 'global') delete props.block.historyScope;
  else props.block.historyScope = id;
  emit('touch');
}
</script>

<template>
  <div data-testid="history-scope">
    <div id="history-scope-label" class="field-label">拼哪些聊天消息</div>
    <div class="grid gap-1.5" role="radiogroup" aria-labelledby="history-scope-label">
      <button v-for="s in HISTORY_SCOPES" :key="s.id" type="button" role="radio" class="scope press" :class="{ on: current === s.id }" :aria-checked="current === s.id" :data-scope="s.id" @click="pick(s.id)">
        <span class="dot" aria-hidden="true"><span v-if="current === s.id" class="i-lucide-check" /></span>
        <span class="flex-1 min-w-0 text-left">
          <span class="block text-[14px]" :class="{ 'font-600': current === s.id }">{{ s.label }}</span>
          <span class="block text-[12px] text-ink-3 leading-snug">{{ s.desc }}</span>
        </span>
        <span v-if="counts?.of[s.id] !== undefined" class="num text-[12px] text-ink-3 shrink-0">{{ counts.of[s.id] }} 条</span>
      </button>
    </div>
    <p class="text-[12px] text-ink-3 mt-1.5 mb-0 leading-relaxed">{{ note }}</p>
  </div>
</template>

<style scoped>
.scope {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 9px 12px;
  border-radius: 14px;
  border: 1px solid transparent;
  background: var(--panel);
}
.scope.on {
  border-color: var(--accent-line);
  background: var(--accent-soft);
}
.dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  border-radius: 99px;
  border: 1.5px solid var(--border);
  color: var(--on-accent);
  font-size: 12px;
}
.scope.on .dot {
  background: var(--accent);
  border-color: var(--accent);
}
</style>
