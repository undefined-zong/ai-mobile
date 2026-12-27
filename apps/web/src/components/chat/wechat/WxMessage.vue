<script setup lang="ts">
import { hasMath, pokeLine, type MessagePart } from '@app/shared';
import { computed, ref } from 'vue';
import HtmlFrame from '../HtmlFrame.vue';
import HtmlText from '../HtmlText.vue';
import MessageEditor from '../MessageEditor.vue';
import MessageTools from '../MessageTools.vue';
import Avatar from '@/components/common/Avatar.vue';
import ErrorDetails from '@/components/common/ErrorDetails.vue';
import PersonaAvatar from '@/components/common/PersonaAvatar.vue';
import RichText from '@/components/common/RichText.vue';
import StickerImage from '@/components/common/StickerImage.vue';
import { useMessageView, type MessageEmits, type MessageProps } from '@/composables/useMessageView';
import { useAppearanceStore } from '@/stores/appearance';
import { useChatStore } from '@/stores/chat';
import { usePersonaStore } from '@/stores/personas';
import { hashText, isFrontendCode, splitFences, splitHtmlBlocks, splitLong, splitParagraphs } from '@/utils/html';
import WxCall from './WxCall.vue';
import WxCard from './WxCard.vue';
import WxFold from './WxFold.vue';
import WxImage from './WxImage.vue';
import WxVoice from './WxVoice.vue';

/**
 * 对话专注主题里的一条消息：拆成一条条微信消息，每一条（一段话、一个折叠块、一张图、一张表情、一段语音、一张卡片）
 * 旁边都有头像，上下隔得一样远。气泡的尺寸、字号、行距、最宽多少都在 styles/wechat.css，所有角色、长话短话用同一套；
 * 长的一段在句子收尾处断开多发几条（utils/html.ts 的 splitLong），不改气泡。
 * 她还没写出字来时这里什么都不显示，顶栏写"对方正在输入…"。
 */
const props = defineProps<MessageProps>();
const emit = defineEmits<MessageEmits>();
const { mine, narrator, textParts, editText, copyText, canRetry, downloads, saving, saveAssets, open, msgSettings, htmlOn, framesOn, shown, codeNote } = useMessageView(props);

const looks = useAppearanceStore();
const chatStore = useChatStore();
const personas = usePersonaStore();
const me = computed(() => personas.forChat(chatStore.chatById(props.message.chatId)));
/** 头像和单行气泡一样高（字号标准时 43）：字号调大，头像跟着大 */
const ava = computed(() => Math.round(20 + 0.23 * looks.settings.fontScale));

type Unit = { key: string; mine: boolean } & (
  | { kind: 'line'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'fold'; summary: string; body?: string; code?: string; note?: string; open: boolean }
  | { kind: 'frame'; code: string }
  | { kind: 'sticker'; name: string; url: string }
  | { kind: 'image'; part: MessagePart; shot?: number }
  | { kind: 'voice'; part: Extract<MessagePart, { type: 'voice' }> }
  | { kind: 'call'; part: Extract<MessagePart, { type: 'call-log' }> }
  | { kind: 'card'; part: MessagePart }
);

/** 一段话 → 几条气泡（我的 → 消息设置 → 回复分条显示；你自己发的、关掉分条时不拆） */
function bubbles(text: string): string[] {
  if (mine.value || !msgSettings.settings.splitBubbles) return text.trim() ? [text.trim()] : [];
  return splitParagraphs(text).flatMap(splitLong);
}

function textUnits(source: string, key: string): Unit[] {
  const out: Unit[] = [];
  const side = { mine: mine.value };
  const segments = htmlOn.value ? splitHtmlBlocks(source) : splitFences(source);
  segments.forEach((s, si) => {
    const id = `${key}-${si}`;
    if (s.kind === 'text') bubbles(s.text).forEach((t, i) => out.push({ ...side, key: `${id}-${i}`, kind: 'text', text: t }));
    else if (s.kind === 'block') out.push({ ...side, key: id, kind: 'text', text: s.text });
    else if (s.kind === 'fold') out.push({ ...side, key: id, kind: 'fold', summary: s.summary, body: s.body, open: s.open });
    else {
      const frontend = isFrontendCode(s.code);
      // 同样的代码 key 不变：新消息来了，小窗不重新加载
      if (frontend && framesOn.value && s.closed && !props.streaming) out.push({ ...side, key: `${key}-f${hashText(s.code)}`, kind: 'frame', code: s.code });
      else out.push({ ...side, key: id, kind: 'fold', summary: frontend ? 'HTML 页面' : s.lang ? `代码 · ${s.lang}` : '代码', code: s.code, note: frontend ? codeNote(s.closed) : `${s.code.split('\n').length} 行`, open: !frontend });
    }
  });
  return out;
}

const units = computed<Unit[]>(() =>
  props.message.parts.flatMap((p, i): Unit[] => {
    const key = String(i);
    // 旁白发的记录算她发来的
    const side = { key, mine: mine.value };
    switch (p.type) {
      case 'text':
        if (narrator.value) return p.text.trim() ? [{ ...side, kind: 'line', text: p.text.trim() }] : [];
        return props.editing || !p.text ? [] : textUnits(shown(p.text), key);
      case 'sticker':
        return props.editing ? [] : [{ ...side, kind: 'sticker', name: p.name, url: p.url }];
      case 'poke':
        return [{ ...side, kind: 'line', text: pokeLine(p, '你', props.character.name) }];
      case 'scene':
        return [{ ...side, kind: 'line', text: p.summary ? `${p.title} · ${p.summary}` : p.title }];
      case 'image':
        return [{ ...side, kind: 'image', part: p }];
      case 'voice':
        return [{ ...side, kind: 'voice', part: p }];
      case 'call-log':
        return [{ ...side, kind: 'call', part: p }];
      case 'study':
      case 'meal':
      case 'date':
        // 一起做事时画的她：不附在卡片里，由她一张张发出来
        return [{ ...side, kind: 'card', part: p }, ...(p.images ?? []).map((_, shot): Unit => ({ key: `${key}-shot${shot}`, mine: false, kind: 'image', part: p, shot }))];
      default:
        return [{ ...side, kind: 'card', part: p }];
    }
  }),
);

/** 操作那一排出现在你点的那个头像上面（一条回复分成好多条时，不用翻回第一条） */
const at = ref('');
const toolsAt = computed(() => (units.value.some((u) => u.key === at.value && u.kind !== 'line') ? at.value : (units.value.find((u) => u.kind !== 'line')?.key ?? '')));
function toggleTools(key: string) {
  const moving = open.value && props.toolsOpen && toolsAt.value !== key;
  at.value = key;
  if (!moving) emit('toggle-tools');
}
const failed = computed(() => !!props.message.meta.error || !!props.message.meta.interrupted);
/** 编辑、出错时单独的一行：没有别的消息也得有头像、有操作 */
const lead = computed(() => !!props.editing || (failed.value && !units.value.some((u) => u.kind !== 'line')));
const last = computed(() => props.lastIndex ?? 0);
</script>

<template>
  <div class="wx-msg" :style="{ '--wx-ava': `${ava}px` }" :data-role="message.role">
    <div v-if="lead" class="wx-row" :class="{ right: mine }">
      <button type="button" class="wx-ava" aria-label="这条消息的操作" @click.stop="toggleTools('')">
        <PersonaAvatar v-if="mine && me" :persona="me" :size="ava" /><Avatar v-else :character="character" :size="ava" />
      </button>
      <div class="wx-main wide">
        <MessageEditor v-if="editing" :text="editText" :mine="mine" :allow-empty="units.length > 0" @save="(t) => emit('save-edit', t)" @cancel="emit('cancel-edit')" />
      </div>
    </div>

    <template v-for="u in units" :key="u.key">
      <div v-if="u.kind === 'line'" class="wx-line"><span>{{ u.text }}</span></div>
      <template v-else>
        <Transition name="wx-tools">
          <div v-if="open && toolsAt === u.key" class="wx-tools" :class="{ right: u.mine }">
            <MessageTools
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
          </div>
        </Transition>
        <div class="wx-row" :class="{ right: u.mine }">
          <button type="button" class="wx-ava" :aria-label="`${u.mine ? '你' : character.name}这条消息的操作`" :aria-expanded="open && toolsAt === u.key" @click.stop="toggleTools(u.key)">
            <PersonaAvatar v-if="u.mine && me" :persona="me" :size="ava" /><Avatar v-else :character="character" :size="ava" />
          </button>
          <div class="wx-main" :class="{ wide: u.kind === 'frame' }">
            <div v-if="u.kind === 'text'" class="wx-bubble" :class="{ me: u.mine }">
              <HtmlText v-if="htmlOn" :text="u.text" />
              <RichText v-else-if="hasMath(u.text)" :text="u.text" actions />
              <template v-else>{{ u.text }}</template>
            </div>
            <div v-else-if="u.kind === 'fold'" class="wx-bubble fold" :class="{ me: u.mine }">
              <WxFold :summary="u.summary" :body="u.body" :code="u.code" :note="u.note" :start-open="u.open" :frames="framesOn && !streaming" :message-index="index ?? 0" :last-index="last" />
            </div>
            <HtmlFrame v-else-if="u.kind === 'frame'" :code="u.code" :message-index="index ?? 0" :last-index="last" />
            <StickerImage v-else-if="u.kind === 'sticker'" :name="u.name" :url="u.url" :size="132" />
            <WxImage v-else-if="u.kind === 'image'" :part="u.part" :character="character" :shot="u.shot" @open="emit('open-image', u.part)" />
            <WxVoice v-else-if="u.kind === 'voice'" :part="u.part" :character="character" :mine="u.mine" />
            <WxCall v-else-if="u.kind === 'call'" :part="u.part" :character="character" :mine="u.mine" />
            <WxCard v-else :part="u.part" :character="character" :mine="u.mine" @open-music="(p) => emit('open-music', p)" @answer-date="(ok) => emit('answer-date', ok)" />
          </div>
        </div>
      </template>
    </template>

    <div v-if="failed" class="wx-after">
      <span v-if="message.meta.interrupted">回复被打断了，点头像上面的 ↻ 重新生成</span>
      <ErrorDetails v-if="message.meta.error" class="w-full" :detail="message.meta.errorDetail ?? message.meta.error" title="回复失败（点上面的 ↻ 重新生成）" max-height="220px" />
    </div>
    <div v-if="!mine && isLast && !editing && message.meta.choices?.length" class="wx-choices">
      <button v-for="c in message.meta.choices" :key="c" type="button" @click="emit('choose', c)">{{ c }}</button>
    </div>
  </div>
</template>
