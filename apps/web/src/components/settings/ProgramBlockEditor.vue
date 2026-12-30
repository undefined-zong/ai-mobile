<script setup lang="ts">
import { applyTextEdits, editProgramText, FRAME_SLOT, isRoleplayCategory, type Preset, type PromptBlock, type TextEdit } from '@app/shared';
import { computed, onMounted, ref, watch } from 'vue';
import { loadProgramCatalog, programMacro, programUnmacro, refreshProgramTexts, SCENE_LABEL, scopeCounts, type ProgramCatalog, type ProgramLine } from '@/services/programTexts';
import { useProgramTextStore } from '@/stores/programTexts';
import { hhmm, monthDay } from '@/utils/time';

/**
 * 程序填充块里的字，全部给你看、全部能改：
 * - 实际发的：上次（或按现在的聊天）拼出来的原文，直接在上面改，改的是哪一句会记住，以后每次都按你改的发；
 * - 前后加字 / 整块自己写：外框，〔原文〕是程序拼好的内容；
 * - 程序会说的每一句：代码里写死的全部句子（这次没用到的也在），逐句改；
 * - 改过的：一条条能还原。
 */
const props = defineProps<{ block: PromptBlock; preset: Preset }>();
const emit = defineEmits<{ touch: [] }>();
const texts = useProgramTextStore();
const catalog = ref<ProgramCatalog | null>(null);
const failed = ref(false);

function loadCatalog() {
  failed.value = false;
  loadProgramCatalog().then(
    (c) => (catalog.value = c),
    () => (failed.value = true),
  );
}
onMounted(() => {
  loadCatalog();
  if (isRoleplayCategory(props.preset.category)) void refreshProgramTexts(props.preset);
});
// 聊天历史换了范围：按新的范围重新拼一遍；一条都没有时记着的还是上一次的，不拿来当现在的看
watch(() => props.block.historyScope, () => {
  if (isRoleplayCategory(props.preset.category)) void refreshProgramTexts(props.preset);
});
const noHistory = computed(() => props.block.identifier === 'chatHistory' && !!props.block.historyScope && scopeCounts(props.preset)?.of[props.block.historyScope] === 0);

const macro = computed(() => programMacro(props.preset));
const edits = computed<TextEdit[]>(() => props.block.program?.edits ?? []);

function save(next: TextEdit[]) {
  const frame = props.block.program?.frame;
  const kept = next.filter((e) => e.from && e.from !== e.to);
  if (!kept.length && !frame) delete props.block.program;
  else props.block.program = { ...(kept.length ? { edits: kept } : {}), ...(frame ? { frame } : {}) };
  emit('touch');
}

// —— 实际发的 ——
const versions = computed(() => texts.of(props.block.identifier));
const picked = ref('');
const current = computed(() => versions.value.find((v) => v.key === picked.value) ?? versions.value[0]);
const shown = computed(() => (current.value ? applyTextEdits(current.value.text, edits.value, macro.value) : ''));
const draft = ref('');
watch(shown, (v) => (draft.value = v), { immediate: true });

const lines = computed<ProgramLine[]>(() => {
  const c = catalog.value;
  if (!c) return [];
  if (props.block.identifier !== 'sceneTask') return c.blocks[props.block.identifier] ?? [];
  const seen = new Set<string>();
  return c.scenes.filter((s) => !scene.value || s.name === scene.value).flatMap((s) => s.lines).filter((l) => !seen.has(l.s) && seen.add(l.s));
});
const scene = ref('');

function saveText() {
  const v = current.value;
  if (!v || draft.value === shown.value) return;
  const before = shown.value;
  const un = programUnmacro(props.preset);
  const next = editProgramText(v.text, before, draft.value, edits.value, lines.value, macro.value);
  // 按那几个字存的：名字换回 {{user}} {{char}}，别的角色也生效
  const old = new Set(edits.value.map((e) => `${e.from}\n${e.to}`));
  const portable = next.map((e) => (e.t || old.has(`${e.from}\n${e.to}`) ? e : { ...e, from: un(e.from), to: un(e.to) }));
  save(applyTextEdits(v.text, portable, macro.value) === applyTextEdits(v.text, next, macro.value) ? portable : next);
  draft.value = shown.value;
}

// —— 外框 ——
const frame = computed({
  get: () => props.block.program?.frame ?? FRAME_SLOT,
  set: (v: string) => {
    const mine = v.trim() && v.trim() !== FRAME_SLOT ? v : undefined;
    const list = edits.value;
    if (!mine && !list.length) delete props.block.program;
    else props.block.program = { ...(list.length ? { edits: list } : {}), ...(mine ? { frame: mine } : {}) };
    emit('touch');
  },
});

// —— 每一句 ——
const query = ref('');
const limit = ref(40);
watch([query, scene], () => (limit.value = 40));
const editOf = (s: string) => edits.value.find((e) => e.from === s);
const valueOf = (l: ProgramLine) => editOf(l.s)?.to ?? l.s;
/** 这次发的原文里有没有这一句（模板看里面最长的那几个字） */
function usedNow(l: ProgramLine): boolean {
  const raw = current.value?.text;
  if (!raw) return false;
  const parts = l.t ? l.s.split(/〔[^〔〕\n]+〕/).filter((x) => x.trim().length > 1) : [l.s];
  return !!parts.length && parts.every((x) => raw.includes(macro.value(x)));
}
const rows = computed(() => {
  const q = query.value.trim();
  const list = lines.value.filter((l) => !q || l.s.includes(q) || valueOf(l).includes(q));
  const rank = (l: ProgramLine) => (editOf(l.s) ? 0 : usedNow(l) ? 1 : 2);
  return list.map((l, i) => ({ l, i, r: rank(l) })).sort((a, b) => a.r - b.r || a.i - b.i);
});
function setLine(l: ProgramLine, to: string) {
  const rest = edits.value.filter((e) => e.from !== l.s);
  save(to === l.s ? rest : [...rest, { from: l.s, to, ...(l.t ? { t: true as const } : {}) }]);
}
const heightOf = (s: string) => Math.min(8, Math.max(1, s.split('\n').reduce((n, x) => n + Math.max(1, Math.ceil(x.length / 24)), 0)));

/** 清单里没有的改动（直接在原文上改出来的） */
const loose = computed(() => edits.value.filter((e) => !lines.value.some((l) => l.s === e.from)));
function drop(e: TextEdit) {
  save(edits.value.filter((x) => x !== e && !(x.from === e.from && x.to === e.to)));
}
function setLoose(e: TextEdit, to: string) {
  save(edits.value.map((x) => (x.from === e.from && x.to === e.to ? { ...x, to } : x)));
}
</script>

<template>
  <div data-testid="program-editor">
    <div class="field-label">实际发的</div>
    <div v-if="versions.length > 1" class="flex flex-wrap gap-1.5 mb-1.5">
      <button v-for="v in versions" :key="v.key" type="button" class="opt" :class="{ on: v.key === current?.key }" @click="picked = v.key">{{ v.source.replace('场景任务：', '') }}</button>
    </div>
    <p v-if="noHistory" class="note">按现在选的范围，一条聊天消息都没有，这一块不发。</p>
    <template v-else-if="current">
      <textarea v-model="draft" class="textarea" rows="10" spellcheck="false" aria-label="实际发的" data-testid="program-live" @change="saveText" />
      <p class="note">{{ monthDay(current.at) }} {{ hhmm(current.at) }} 拼的。直接改，以后每次都按改过的发；时间、名字这些会变的地方照样会变。</p>
    </template>
    <p v-else class="note">这台手机上还没拼过这一块（在云端拼的不经过手机）。它会说的每一句都在下面，先改也行。</p>

    <div class="field-label">前后加字，或者整块自己写</div>
    <textarea :value="frame" class="textarea" rows="3" spellcheck="false" aria-label="前后加字，或者整块自己写" data-testid="program-frame" @change="frame = ($event.target as HTMLTextAreaElement).value" />
    <p class="note">{{ FRAME_SLOT }} 就是上面那段。前后随便加；把它删掉，就只发你写的。</p>

    <template v-if="loose.length">
      <div class="field-label">在原文上改过的</div>
      <div v-for="e in loose" :key="e.from" class="row changed">
        <div class="from">{{ e.from }}</div>
        <textarea :value="e.to" class="textarea" :rows="heightOf(e.to)" spellcheck="false" aria-label="改成" @change="setLoose(e, ($event.target as HTMLTextAreaElement).value)" />
        <button type="button" class="undo" @click="drop(e)">还原</button>
      </div>
    </template>

    <div class="field-label">程序会说的每一句{{ lines.length ? `（${lines.length}）` : '' }}</div>
    <p v-if="failed" class="note">句子没读出来。<button type="button" class="undo" @click="loadCatalog">再读一次</button></p>
    <p v-else-if="catalog && !lines.length" class="note">这一块没有程序写的字，发的全是你自己填的内容（角色卡、人设、世界书这些）。</p>
    <template v-else>
      <div v-if="block.identifier === 'sceneTask' && catalog" class="flex flex-wrap gap-1.5 mb-1.5">
        <button type="button" class="opt" :class="{ on: !scene }" @click="scene = ''">全部</button>
        <button v-for="s in catalog.scenes" :key="s.name" type="button" class="opt" :class="{ on: scene === s.name }" @click="scene = s.name">{{ SCENE_LABEL[s.name] ?? s.name }}</button>
      </div>
      <input v-if="lines.length > 8" v-model="query" class="input" placeholder="搜一句" aria-label="搜一句" autocomplete="off" />
      <p class="note">〔 〕里是每次会变的字，可以挪、可以删。清空一句就是不发这一句。</p>
      <div v-for="x in rows.slice(0, limit)" :key="x.l.s" class="row" :class="{ changed: x.r === 0 }" data-testid="program-line">
        <div v-if="x.r < 2" class="flag">{{ x.r === 0 ? '改过' : '这次发了' }}</div>
        <div v-if="x.r === 0" class="from">{{ x.l.s }}</div>
        <textarea :value="valueOf(x.l)" class="textarea" :rows="heightOf(valueOf(x.l))" spellcheck="false" aria-label="这一句" @change="setLine(x.l, ($event.target as HTMLTextAreaElement).value)" />
        <button v-if="x.r === 0" type="button" class="undo" @click="setLine(x.l, x.l.s)">还原</button>
      </div>
      <button v-if="rows.length > limit" type="button" class="more press" data-testid="program-more" @click="limit += 200">再看 {{ Math.min(200, rows.length - limit) }} 句（还有 {{ rows.length - limit }}）</button>
    </template>
  </div>
</template>

<style scoped>
.opt {
  min-height: 32px;
  padding: 0 12px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 13px;
}
.opt.on {
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
.note {
  margin: 6px 0 8px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink-3);
}
.row {
  margin-bottom: 8px;
}
.row .textarea {
  min-height: 0;
  font-size: 13.5px;
}
.row.changed .textarea {
  border-color: var(--accent-line);
}
.flag {
  margin-bottom: 3px;
  font-size: 11.5px;
  color: var(--accent-ink);
}
.from {
  margin-bottom: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ink-3);
  text-decoration: line-through;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.undo {
  padding: 4px 0;
  font-size: 12.5px;
  color: var(--accent-ink);
}
.more {
  width: 100%;
  height: 40px;
  border-radius: 14px;
  border: 1px dashed var(--border);
  font-size: 13px;
  color: var(--ink-2);
}
</style>
