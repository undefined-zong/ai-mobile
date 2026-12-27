<script setup lang="ts">
import { characterPronoun, hasMath } from '@app/shared';
import { computed } from 'vue';
import CodeBlock from './CodeBlock.vue';
import HtmlFrame from './HtmlFrame.vue';
import HtmlText from './HtmlText.vue';
import MessageEditor from './MessageEditor.vue';
import MessageTools from './MessageTools.vue';
import PartCard from './PartCard.vue';
import Avatar from '@/components/common/Avatar.vue';
import ErrorDetails from '@/components/common/ErrorDetails.vue';
import PersonaAvatar from '@/components/common/PersonaAvatar.vue';
import RichText from '@/components/common/RichText.vue';
import StickerImage from '@/components/common/StickerImage.vue';
import { useMessageView, type MessageEmits, type MessageProps } from '@/composables/useMessageView';
import { useAppearanceStore } from '@/stores/appearance';
import { useChatStore } from '@/stores/chat';
import { usePersonaStore } from '@/stores/personas';
import { hashText, isFrontendCode, splitFences } from '@/utils/html';

const props = defineProps<MessageProps>();
const emit = defineEmits<MessageEmits>();

const { mine, narrator, textParts, editText, copyText, canRetry, downloads, saving, saveAssets, open, msgSettings, htmlOn, framesOn, shown, codeNote } = useMessageView(props);

/**
 * 你上传过头像时，你的消息右边也显示头像（没上传就不占地方）。
 * 真实风格（外观 → 真实风格，参考微信）：两边都一直有头像（你没上传就是名字的最后一个字），头像大一点，气泡是带小尖角的小圆角方块
 */
const chatStore = useChatStore();
const looks = useAppearanceStore();
const personaStore = usePersonaStore();
const real = computed(() => looks.real);
const avatarSize = computed(() => (real.value ? 40 : 34));
const me = computed(() => personaStore.forChat(chatStore.chatById(props.message.chatId)));
const showMyAvatar = computed(() => !!me.value && (real.value || !!looks.imageUrl(looks.avatarKey('persona', me.value.id) ?? me.value.avatar)));
const pokeParts = computed(() => props.message.parts.filter((p) => p.type === 'poke'));
const cardParts = computed(() => props.message.parts.filter((p) => p.type !== 'text' && p.type !== 'poke' && p.type !== 'sticker'));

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
type Block =
  | { key: string; kind: 'text'; text: string }
  | { key: string; kind: 'frame'; code: string }
  | { key: string; kind: 'code'; code: string; lang: string; frontend: boolean; note: string }
  | { key: string; kind: 'sticker'; name: string; url: string };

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
const lastTextKey = computed(() => [...blocks.value].reverse().find((b) => b.kind === 'text')?.key);
/** 有 HTML 界面时这一条占满整行（界面一般按手机宽度做的） */
const wide = computed(() => blocks.value.some((b) => b.kind === 'frame'));
</script>

<template>
  <div class="msg" :class="{ mine, narrator }" :data-role="message.role">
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
      <button v-if="!mine" type="button" class="ava-btn mt-0.5" :aria-label="`${character.name}这条消息的操作`" :aria-expanded="open" @click.stop="emit('toggle-tools')">
        <Avatar :character="character" :size="avatarSize" />
      </button>
      <div class="col" :class="{ editing, wide: wide && !editing }" @click="onColClick">
        <Transition name="tools">
          <MessageTools
            v-if="open"
            :message="message"
            :mine="mine"
            :pronoun="character.pronoun"
            :streaming="streaming"
            :can-retry="canRetry"
            :can-edit="textParts.length > 0"
            :copy-text="copyText"
            :downloads="downloads.length"
            :saving="saving"
            @swipe="(d) => emit('swipe', d)"
            @regenerate="emit('regenerate')"
            @edit="emit('edit')"
            @copy="(t) => emit('copy', t)"
            @save="saveAssets"
            @delete="emit('delete')"
          />
        </Transition>
        <span v-if="message.proactive" class="proactive">
          <span class="i-lucide-bell-ring text-[11px]" />{{ characterPronoun(character) }}主动找你
        </span>
        <div v-if="streaming && thinking && !message.text" class="bubble ai">
          <span class="typing-dot" /> <span class="typing-dot" /> <span class="typing-dot" />
        </div>
        <MessageEditor v-if="editing" :text="editText" :mine="mine" :allow-empty="cardParts.length > 0" @save="(t) => emit('save-edit', t)" @cancel="emit('cancel-edit')" />
        <template v-else>
          <template v-for="b in blocks" :key="b.key">
            <div v-if="b.kind === 'text'" class="bubble" :class="[mine ? 'me' : 'ai', { 'stream-caret': !htmlOn && streaming && b.key === lastTextKey }]">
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
      <button v-if="mine && showMyAvatar && me" type="button" class="ava-btn mt-0.5" aria-label="这条消息的操作" :aria-expanded="open" @click.stop="emit('toggle-tools')">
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
</style>
