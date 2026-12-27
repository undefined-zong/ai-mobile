<script setup lang="ts">
import { characterPronoun } from '@app/shared';
import { applyRegexScripts, hasMath, type Character, type Message, type MessagePart, type RegexNames, type RegexScript } from '@app/shared';
import { showToast } from 'vant';
import { computed, ref } from 'vue';
import { saveFiles, type SaveTarget } from '@/services/download';
import CodeBlock from './CodeBlock.vue';
import HtmlFrame from './HtmlFrame.vue';
import HtmlText from './HtmlText.vue';
import MessageEditor from './MessageEditor.vue';
import MessageAvatar from './MessageAvatar.vue';
import PartCard from './PartCard.vue';
import Avatar from '@/components/common/Avatar.vue';
import ErrorDetails from '@/components/common/ErrorDetails.vue';
import PersonaAvatar from '@/components/common/PersonaAvatar.vue';
import RichText from '@/components/common/RichText.vue';
import StickerImage from '@/components/common/StickerImage.vue';
import { useAppearanceStore } from '@/stores/appearance';
import { useChatStore } from '@/stores/chat';
import { usePersonaStore } from '@/stores/personas';
import { useMessageSettingsStore } from '@/stores/messageSettings';
import { hashText, isFrontendCode, splitFences } from '@/utils/html';

const props = defineProps<{
  message: Message;
  character: Character;
  isLast: boolean;
  streaming: boolean;
  thinking: boolean;
  /** 点了头像：在头像旁边展开重试 / 编辑 / 复制 / 删除 */
  toolsOpen?: boolean;
  /** 正在就地改这条 */
  editing?: boolean;
  /** 这个角色的对话预设里的正则（这里只跑"只改显示"的） */
  regex?: readonly RegexScript[];
  /** 正则里 {{char}} {{user}} 换成谁 */
  names?: RegexNames;
  /** 这一条是第几条（从 0 数）、最后一条是第几条：正则的深度、HTML 界面只在最后几条里运行 */
  index?: number;
  lastIndex?: number;
  /** 对话专注主题：字放大，不套气泡，左右不留边；头像嵌在开头，字绕着它走 */
  full?: boolean;
}>();
const emit = defineEmits<{
  (e: 'toggle-tools'): void;
  (e: 'swipe', dir: 1 | -1): void;
  (e: 'regenerate'): void;
  (e: 'edit'): void;
  (e: 'copy', text: string): void;
  (e: 'delete'): void;
  (e: 'save-edit', text: string): void;
  (e: 'cancel-edit'): void;
  (e: 'choose', text: string): void;
  (e: 'open-music', part: MessagePart): void;
  (e: 'open-image', part: MessagePart): void;
  (e: 'answer-date', ok: boolean): void;
}>();

const mine = computed(() => props.message.role === 'user');

/**
 * 你上传过头像时，你的消息右边也显示头像（没上传就不占地方）。
 * 真实风格（外观 → 真实风格，参考微信）：两边都一直有头像（你没上传就是名字的最后一个字），头像大一点，气泡是带小尖角的小圆角方块
 */
const chatStore = useChatStore();
const looks = useAppearanceStore();
const personaStore = usePersonaStore();
const real = computed(() => looks.settings.realStyle);
const avatarSize = computed(() => (real.value ? 40 : 34));
const me = computed(() => personaStore.forChat(chatStore.chatById(props.message.chatId)));
const showMyAvatar = computed(() => !!me.value && (real.value || !!looks.imageUrl(looks.avatarKey('persona', me.value.id) ?? me.value.avatar)));
const narrator = computed(() => props.message.role === 'narrator' || props.message.role === 'system');
const textParts = computed(() => props.message.parts.filter((p) => p.type === 'text' && p.text));
const pokeParts = computed(() => props.message.parts.filter((p) => p.type === 'poke'));
const cardParts = computed(() => props.message.parts.filter((p) => p.type !== 'text' && p.type !== 'poke' && p.type !== 'sticker'));
const editText = computed(() => textParts.value.map((p) => (p.type === 'text' ? p.text : '')).join('\n'));
/** 复制用的文字：文字部分；只有语音时是转出来的文字 */
const copyText = computed(
  () =>
    editText.value.trim() ||
    props.message.parts
      .map((p) => (p.type === 'voice' ? p.transcript : ''))
      .filter(Boolean)
      .join('\n'),
);

// —— 消息操作平时藏着（沉浸），点头像在头像旁边展开 ——
/** 只有最后一条能重试：她的回复是再出一个备选；你的消息（她还没回）是让她回一条 */
const canRetry = computed(() => props.isLast);

/** 这条消息里能存下来的素材：画的图、拍的照片、语音、饭照、学习 / 约会时画的、小屋照片、工坊的画 */
const downloads = computed((): SaveTarget[] => {
  const out: SaveTarget[] = [];
  const day = new Date(props.message.createdAt).toISOString().slice(0, 10);
  const add = (key: string | null | undefined, name: string, url?: string) => {
    if (key || url) out.push({ key, url, name: `${name}_${day}` });
  };
  for (const p of props.message.parts) {
    if (p.type === 'image' && (p.generated || p.photo)) add(p.assetKey, p.title || p.caption || (p.photo ? '照片' : '配图'));
    else if (p.type === 'voice') add(p.assetKey, '语音');
    else if (p.type === 'meal' || p.type === 'study' || p.type === 'date') {
      if (p.type === 'meal' && p.photo) add(p.photo, `饭照_${p.food}`);
      for (const i of p.images ?? []) add(i.assetKey, i.title || '画', i.url);
    } else if (p.type === 'game' && (p.game === 'decor' || p.game === 'workshop') && p.photo) add(p.photo, p.game === 'decor' ? `小屋_${p.room}` : p.title);
  }
  return out;
});
const saving = ref(false);
async function saveAssets() {
  if (saving.value) return;
  saving.value = true;
  try {
    const { saved, missing } = await saveFiles(downloads.value);
    if (missing && !saved) showToast('找不到这条消息里的图片或语音了');
    else if (missing) showToast(`有 ${missing} 个找不到了，其余的存好了`);
  } catch (e) {
    showToast(e instanceof Error ? e.message : String(e));
  } finally {
    saving.value = false;
  }
}
/** 回复失败、被打断时自动展开，好直接点重试 */
const open = computed(() => !props.editing && (!!props.toolsOpen || (!mine.value && props.isLast && !props.streaming && !!(props.message.meta.error || props.message.meta.interrupted))));

/** 你没设头像时，点你的消息展开（点到卡片里的按钮、选了文字时不算） */
function onColClick(e: MouseEvent) {
  if (!mine.value || showMyAvatar.value || props.editing) return;
  if ((e.target as Element).closest('button, a, input, textarea')) return;
  if (window.getSelection()?.toString()) return;
  e.stopPropagation();
  emit('toggle-tools');
}

/** 把（动作描写）和 *动作* 拆出来，用淡一点的字显示 */
function segments(text: string) {
  return text.split(/(（[^）]*）|\([^)]*\)|\*[^*]+\*)/).filter(Boolean).map((s) => ({
    text: s,
    action: /^（|^\(|^\*/.test(s),
  }));
}

// —— 显示：预设里"只改显示"的正则 → 分出 ``` 代码块 → 文字（HTML 打开时按网页显示）、HTML 界面（沙盒小窗）、折起来的代码 ——
const msgSettings = useMessageSettingsStore();
/** 倒数第几条（0 = 最后一条） */
const depth = computed(() => (props.index !== undefined && props.lastIndex !== undefined ? props.lastIndex - props.index : undefined));
const htmlOn = computed(() => msgSettings.settings.html);
/** HTML 界面只在最后几条消息里运行 */
const framesOn = computed(() => htmlOn.value && depth.value !== undefined && depth.value < msgSettings.settings.frameLast);

type Block =
  | { key: string; kind: 'text'; text: string }
  | { key: string; kind: 'frame'; code: string }
  | { key: string; kind: 'code'; code: string; lang: string; frontend: boolean; note: string }
  | { key: string; kind: 'sticker'; name: string; url: string };

function shown(text: string): string {
  if (!props.regex?.length || !props.names || narrator.value) return text;
  return applyRegexScripts(props.regex, text, { target: 'display', placement: mine.value ? 'user_input' : 'ai_output', depth: depth.value, ...props.names });
}

/** 折叠的 HTML 页面未渲染的原因（我的 → 消息设置） */
function codeNote(closed: boolean): string {
  if (!htmlOn.value) return 'HTML 渲染已关闭';
  if (!closed) return props.streaming ? '生成中' : '代码块不完整';
  if (props.streaming) return '生成完成后渲染';
  const n = msgSettings.settings.frameLast;
  return n ? `仅渲染最近 ${n} 条` : '已设为不渲染';
}

/**
 * 她的回复按空行分成几个气泡，像连着发了几条消息（我的 → 消息设置 → 回复分条显示）。
 * 有 $$ 公式块、HTML 排版时整段放一个气泡，免得把公式、标签拆断。
 */
function bubbles(text: string): string[] {
  if (mine.value || narrator.value || !msgSettings.settings.splitBubbles) return [text];
  if (text.includes('$$') || (htmlOn.value && /<[a-z][^>]*>/i.test(text))) return [text];
  const out = text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
  return out.length ? out : [text];
}

// 表情包按在消息里的位置夹在字中间，不套气泡
const blocks = computed<Block[]>(() => {
  const out: Block[] = [];
  props.message.parts.forEach((p, pi) => {
    if (p.type === 'sticker') {
      out.push({ key: `${pi}-s`, kind: 'sticker', name: p.name, url: p.url });
      return;
    }
    if (p.type !== 'text' || !p.text) return;
    splitFences(shown(p.text)).forEach((s, si) => {
      if (s.kind === 'text') {
        const text = s.text.replace(/^\s*\n|\n\s*$/g, '');
        if (text.trim()) bubbles(text).forEach((t, bi) => out.push({ key: `${pi}-t${si}-${bi}`, kind: 'text', text: t }));
        return;
      }
      const frontend = isFrontendCode(s.code);
      // 同样的代码 key 不变：前面的字变了、新消息来了，小窗都不重新加载
      if (frontend && framesOn.value && s.closed && !props.streaming) out.push({ key: `${pi}-f${hashText(s.code)}`, kind: 'frame', code: s.code });
      else out.push({ key: `${pi}-c${si}`, kind: 'code', code: s.code, lang: s.lang, frontend, note: frontend ? codeNote(s.closed) : '' });
    });
  });
  return out;
});
/** 对话专注：头像嵌在哪——第一样东西是字就嵌进这段字里，正在想就和三个点一行，都没有（只有卡片、正在编辑）就自己一行 */
const avaIn = computed(() => {
  if (!props.full || (mine.value && !showMyAvatar.value)) return null;
  if (props.streaming && props.thinking && !props.message.text) return 'typing';
  const first = blocks.value[0];
  return !props.editing && first?.kind === 'text' ? first.key : 'row';
});
const lastTextKey = computed(() => [...blocks.value].reverse().find((b) => b.kind === 'text')?.key);
/** 有 HTML 界面时这一条占满整行（界面一般按手机宽度做的） */
const wide = computed(() => blocks.value.some((b) => b.kind === 'frame'));
</script>

<template>
  <div class="msg" :class="{ mine, narrator, full }" :data-role="message.role">
    <!-- 拍一拍：居中的一行提示 -->
    <div v-for="(p, i) in pokeParts" :key="`poke-${i}`" class="center-line">
      <PartCard :part="p" :character="character" :mine="mine" />
    </div>

    <!-- 旁白 / 场景分段 / 场景记录：居中，按顺序显示 -->
    <template v-if="narrator">
      <template v-for="(p, i) in message.parts" :key="i">
        <p v-if="p.type === 'text'" class="narration">{{ p.text }}</p>
        <div v-else-if="p.type !== 'poke'" class="center-line">
          <PartCard :part="p" :character="character" :mine="false" />
        </div>
      </template>
    </template>

    <div v-else-if="blocks.length || cardParts.length || streaming || message.meta.error || message.meta.interrupted" class="row">
      <button v-if="!mine && !full" type="button" class="ava-btn mt-0.5" :aria-label="`${character.name}这条消息的操作`" :aria-expanded="open" @click.stop="emit('toggle-tools')">
        <Avatar :character="character" :size="avatarSize" />
      </button>
      <div class="col" :class="{ editing, wide: wide && !editing }" @click="onColClick">
        <Transition name="tools">
          <div v-if="open" class="tools" role="toolbar" aria-label="消息操作" @click.stop>
            <template v-if="!mine && message.swipes.length > 1">
              <button type="button" class="tool" aria-label="上一个回复" :disabled="streaming" @click="emit('swipe', -1)"><span class="i-lucide-chevron-left" /></button>
              <span class="num count">{{ message.swipeIndex + 1 }}/{{ message.swipes.length }}</span>
              <button type="button" class="tool" aria-label="下一个回复" :disabled="streaming" @click="emit('swipe', 1)"><span class="i-lucide-chevron-right" /></button>
              <span class="sep" />
            </template>
            <button v-if="canRetry" type="button" class="tool" :aria-label="mine ? `让${character.pronoun}回复` : '重新生成'" :disabled="streaming" @click="emit('regenerate')">
              <span class="i-lucide-refresh-cw" />
            </button>
            <button v-if="textParts.length" type="button" class="tool" aria-label="编辑" :disabled="streaming" @click="emit('edit')"><span class="i-lucide-pencil" /></button>
            <button v-if="copyText" type="button" class="tool" aria-label="复制" @click="emit('copy', copyText)"><span class="i-lucide-copy" /></button>
            <button v-if="downloads.length" type="button" class="tool" :aria-label="downloads.length > 1 ? `下载这条消息里的 ${downloads.length} 个文件` : '下载'" :disabled="saving" data-testid="message-download" @click="saveAssets"><span :class="saving ? 'i-lucide-loader-circle animate-spin' : 'i-lucide-download'" /></button>
            <button type="button" class="tool danger" aria-label="删除" :disabled="streaming" @click="emit('delete')"><span class="i-lucide-trash-2" /></button>
          </div>
        </Transition>
        <MessageAvatar v-if="avaIn === 'row'" :character="character" :persona="me" :mine="mine" :open="open" @toggle="emit('toggle-tools')" />
        <span v-if="message.proactive" class="proactive">
          <span class="i-lucide-bell-ring text-[11px]" />{{ characterPronoun(character) }}主动找你
        </span>
        <div v-if="streaming && thinking && !message.text" class="bubble ai">
          <MessageAvatar v-if="avaIn === 'typing'" class="ava-float" :character="character" :persona="me" :mine="mine" :open="open" @toggle="emit('toggle-tools')" />
          <span class="typing-dot" /> <span class="typing-dot" /> <span class="typing-dot" />
        </div>
        <MessageEditor v-if="editing" :text="editText" :mine="mine" :allow-empty="cardParts.length > 0" @save="(t) => emit('save-edit', t)" @cancel="emit('cancel-edit')" />
        <template v-else>
          <template v-for="b in blocks" :key="b.key">
            <div v-if="b.kind === 'text'" class="bubble" :class="[mine ? 'me' : 'ai', { 'stream-caret': !htmlOn && streaming && b.key === lastTextKey }]">
              <MessageAvatar v-if="b.key === avaIn" class="ava-float" :class="{ mine }" :character="character" :persona="me" :mine="mine" :open="open" @toggle="emit('toggle-tools')" />
              <!-- HTML 渲染打开：标签按白名单显示（<details> 折叠……），标签外的字照常（动作淡一点、公式） -->
              <HtmlText v-if="htmlOn" :text="b.text" :caret="streaming && b.key === lastTextKey" />
              <!-- 有公式（一起读专业书时的批注、讲题）：公式用 KaTeX 显示，括号里的动作照样淡一点 -->
              <RichText v-else-if="hasMath(b.text)" :text="b.text" actions />
              <template v-for="(s, j) in segments(b.text)" v-else :key="j">
                <span :class="{ action: s.action }">{{ s.text }}</span>
              </template>
            </div>
            <StickerImage v-else-if="b.kind === 'sticker'" :name="b.name" :url="b.url" />
            <HtmlFrame v-else-if="b.kind === 'frame'" class="frame" :class="{ 'frame-mine': mine }" :code="b.code" :message-index="index ?? 0" :last-index="lastIndex ?? 0" />
            <CodeBlock v-else :code="b.code" :lang="b.lang" :frontend="b.frontend" :note="b.note" />
          </template>
        </template>
        <PartCard
          v-for="(p, i) in cardParts"
          :key="`card-${i}`"
          :part="p"
          :character="character"
          :mine="mine"
          @open-music="(part) => emit('open-music', part)"
          @open-image="emit('open-image', p)"
          @answer-date="(ok) => emit('answer-date', ok)"
        />
        <div v-if="!mine && isLast && !editing && message.meta.choices?.length" class="choices">
          <button v-for="c in message.meta.choices" :key="c" class="choice press" @click="emit('choose', c)">{{ c }}</button>
        </div>
        <span v-if="message.meta.interrupted" class="text-[12px] text-warn">回复被打断了 · 点上面的 ↻ 重新生成</span>
        <ErrorDetails v-if="message.meta.error" class="err-details" :detail="message.meta.errorDetail ?? message.meta.error" title="回复失败（点上面的 ↻ 重新生成）" max-height="220px" />
      </div>
      <button v-if="mine && !full && showMyAvatar && me" type="button" class="ava-btn mt-0.5" aria-label="这条消息的操作" :aria-expanded="open" @click.stop="emit('toggle-tools')">
        <PersonaAvatar :persona="me" :size="avatarSize" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.err-details {
  width: 100%;
  max-width: 100%;
  margin-top: 4px;
}
.err {
  max-width: 100%;
  font-size: 12px;
  line-height: 1.5;
  color: var(--bad);
  white-space: pre-wrap;
  word-break: break-word;
}
.msg {
  padding: 5px 14px;
}
.row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
}
.mine .row {
  justify-content: flex-end;
}
.ava-btn {
  display: inline-flex;
  flex-shrink: 0;
  border-radius: 50%;
}
.col {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  max-width: 78%;
  min-width: 0;
}
.mine .col {
  align-items: flex-end;
}
/* 改消息时编辑框占满一行 */
.col.editing {
  flex: 1;
  max-width: 100%;
}
/* 有 HTML 界面：这一条占满一行，界面从头像下面开始（播放器、状态栏一般按手机宽度做） */
.col.wide {
  flex: 1;
  max-width: 100%;
}
.frame {
  width: calc(100% + 42px);
  margin-left: -42px;
}
.frame.frame-mine {
  width: 100%;
  margin-left: 0;
}
.bubble {
  padding: 9px 13px;
  border-radius: 18px;
  font-size: 15.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.bubble.ai {
  background: var(--bubble-ai);
  border: 1px solid var(--border);
  border-top-left-radius: 6px;
  color: var(--ink);
}
.bubble.me {
  background: var(--bubble-me);
  color: var(--on-bubble-me);
  border-top-right-radius: 6px;
}
.action,
.bubble :deep(.action) {
  opacity: 0.62;
  font-style: italic;
}
.proactive {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--accent-ink);
}
/* 头像旁边展开的一排操作：和头像一样高，排在气泡上面 */
.tools {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 2px;
  width: max-content;
  height: 34px;
  padding: 0 3px;
  border-radius: 99px;
  background: var(--surface);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
}
.tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  color: var(--ink-2);
  font-size: 15px;
}
.tool:active {
  background: var(--panel);
}
.tool:disabled {
  opacity: 0.35;
}
.tool.danger {
  color: var(--bad);
}
.count {
  padding: 0 1px;
  font-size: 12px;
  color: var(--ink-3);
}
.sep {
  width: 1px;
  height: 16px;
  margin: 0 3px;
  background: var(--border);
}
.tools-enter-active,
.tools-leave-active {
  transition:
    opacity 0.16s,
    transform 0.16s var(--ease);
}
.tools-enter-from,
.tools-leave-to {
  opacity: 0;
  transform: translateX(-6px);
}
.mine .tools-enter-from,
.mine .tools-leave-to {
  transform: translateX(6px);
}
.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.choice {
  padding: 6px 12px;
  border-radius: 99px;
  border: 1px solid var(--accent-line);
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 13.5px;
}
/*
 * 真实风格（参考微信，<html>.real-style）：小圆角方块的气泡，靠头像那一边有个小尖角（每个气泡都有，像连着发的几条）；
 * 她的白（夜里深灰）、你的绿，都不描边。尖角是转 45° 的小方块，垫在字下面（z-index: -1，气泡自己是一层）
 */
.real-style .msg {
  padding: 7px 12px;
}
.real-style .row {
  gap: 11px;
}
.real-style .ava-btn {
  border-radius: var(--avatar-radius, 50%);
}
.real-style .bubble {
  position: relative;
  z-index: 0;
  min-height: 40px;
  padding: 8px 12px;
  border-radius: 4px;
  font-size: 16px;
  line-height: 1.5;
}
.real-style .bubble.ai {
  border: 0;
}
.real-style .bubble::before {
  content: '';
  position: absolute;
  z-index: -1;
  top: 14px;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: inherit;
  transform: rotate(45deg);
}
.real-style .bubble.ai::before {
  left: -4px;
}
.real-style .bubble.me::before {
  right: -4px;
}
.real-style .proactive {
  color: var(--ink-3);
}
.real-style .frame {
  width: calc(100% + 51px);
  margin-left: -51px;
}
.real-style .frame.frame-mine {
  width: 100%;
  margin-left: 0;
}
.center-line {
  display: flex;
  justify-content: center;
  margin: 2px 0;
}
.narration {
  margin: 4px auto;
  max-width: 86%;
  text-align: center;
  font-size: 13px;
  color: var(--ink-3);
  font-style: italic;
}
/*
 * 对话专注主题（我的 → 主题）：字放大，不套气泡，左右不留边。头像嵌在开头，第二行起从屏幕边上写起。
 * 没有气泡就靠左右和颜色分：她的靠左、正文色；你的靠右、点缀色（墨水屏分不出颜色，加粗）
 */
.msg.full {
  padding: 8px 0;
}
.msg.full .col {
  flex: 1;
  max-width: 100%;
  gap: 12px;
}
.msg.full .bubble {
  max-width: 100%;
  overflow: hidden;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: none;
  font-size: 19px;
  line-height: 1.7;
}
.msg.full .bubble::before {
  content: none;
}
.msg.full .bubble.me {
  color: var(--accent-ink);
}
.eink .msg.full .bubble.me {
  font-weight: 600;
}
/* 和第一行字上下对齐；高度少算一点，第二行就不用再让它 */
.ava-float {
  float: left;
  margin: calc((1.7em - 32px) / 2) 8px -8px 0;
}
.ava-float.mine {
  float: right;
  margin-left: 8px;
  margin-right: 0;
}
/* 字和头像要在同一层里排：自成一块的话会躲着头像排成一栏，短的一句也会提前换行。伸出去的由外面这层裁掉 */
.msg.full .bubble :deep(.html-body) {
  display: inline;
}
.msg.full .frame {
  width: 100%;
  margin-left: 0;
}
.msg.full .narration {
  max-width: 100%;
  font-size: 16px;
}
.msg.full .choice {
  font-size: 16px;
}
</style>
