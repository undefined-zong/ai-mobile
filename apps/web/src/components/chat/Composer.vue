<script setup lang="ts">
import { SCENES, type SceneId } from '@app/shared';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { showToast } from 'vant';
import { useRouter } from 'vue-router';
import WxIcon from './wechat/WxIcon.vue';
import StickerImage from '@/components/common/StickerImage.vue';
import { VoiceRecorder, type VoiceRecording } from '@/services/recorder';
import { useAppStore } from '@/stores/app';
import { useAppearanceStore } from '@/stores/appearance';
import { useStickerStore } from '@/stores/stickers';

/** 输入栏：文字 / 按住说话 / 表情包面板 / ＋面板（相册、拍照、一起听歌、约会、戳一戳、健身、学习、哄睡、休息、共同的家、心跳、平行时空……）；compact 时没有＋面板 */
const props = withDefaults(defineProps<{ busy?: boolean; voiceBusy?: boolean; placeholder?: string; compact?: boolean }>(), {
  busy: false,
  placeholder: '说点什么…',
  compact: false,
});
const emit = defineEmits<{
  (e: 'send', text: string): void;
  (e: 'stop'): void;
  (e: 'voice', recording: VoiceRecording): void;
  (e: 'voice-error', error: unknown): void;
  (e: 'action', id: string): void;
  (e: 'sticker', sticker: { name: string; url: string; pack: string }): void;
}>();

/** 真实风格（外观 → 真实风格，参考微信）：语音键是圆圈里的声波，输入框是白色小圆角方块，有字时＋换成绿色的"发送" */
const looks = useAppearanceStore();
const real = computed(() => looks.real);
/** 对话专注主题：三个圆圈图标、输入框的大小和位置照着微信截图；输入框里不写提示 */
const app = useAppStore();
const wx = computed(() => app.chatOnly && !props.compact);
const text = ref('');
const voiceMode = ref(false);
const plusOpen = ref(false);
/** 表情包面板：一套一个标签，点一张直接发 */
const stickerOpen = ref(false);
const stickerStore = useStickerStore();
const packs = computed(() => stickerStore.packs.filter((p) => p.stickers.length));
const packId = ref('');
const pack = computed(() => packs.value.find((p) => p.id === packId.value) ?? packs.value[0]);
const router = useRouter();
function toggleStickers() {
  stickerOpen.value = !stickerOpen.value;
  plusOpen.value = false;
}
function togglePlus() {
  plusOpen.value = !plusOpen.value;
  stickerOpen.value = false;
}
const holding = ref(false);
const cancelling = ref(false);
const input = ref<HTMLTextAreaElement | null>(null);
let startY = 0;
const recorder = new VoiceRecorder();
const preparing = ref(false);
let finishing = false;
let gesture = 0;
let pointerId: number | null = null;

/** 进场景的入口：名字、图标跟着 @app/shared 的 SCENES 走，点了发 `scene:<场景 id>` */
function sceneAction(id: SceneId) {
  const s = SCENES.find((x) => x.id === id);
  return { id: `scene:${id}`, label: s?.name ?? id, icon: s?.icon ?? '' };
}

const ACTIONS = [
  { id: 'album', label: '相册', icon: 'i-lucide-image' },
  { id: 'camera', label: '拍照', icon: 'i-lucide-camera' },
  { id: 'music', label: '一起听歌', icon: 'i-lucide-music-2' },
  { id: 'date', label: '约会邀请', icon: 'i-lucide-heart-handshake' },
  { id: 'poke', label: '戳一戳', icon: 'i-lucide-pointer' },
  { id: 'workout', label: '健身', icon: 'i-lucide-dumbbell' },
  ...(['study'] as const).map(sceneAction),
  { id: 'note', label: '记一笔', icon: 'i-lucide-notebook-pen' },
  ...(['sleep', 'rest'] as const).map(sceneAction),
  { id: 'home', label: '共同的家', icon: 'i-lucide-house-heart' },
  { id: 'heart', label: '心跳', icon: 'i-lucide-heart-pulse' },
  { id: 'parallel', label: '平行时空', icon: 'i-lucide-orbit' },
  { id: 'piggy', label: '存钱罐', icon: 'i-lucide-piggy-bank' },
  { id: 'mind', label: '心理', icon: 'i-lucide-sprout' },
  { id: 'meal', label: '饭照', icon: 'i-lucide-utensils' },
  { id: 'cg', label: '生成配图', icon: 'i-lucide-wand-sparkles' },
  { id: 'call', label: '语音通话', icon: 'i-lucide-phone' },
  { id: 'video-call', label: '视频通话', icon: 'i-lucide-video' },
  { id: 'scenes', label: '去哪儿', icon: 'i-lucide-map' },
];

function autosize() {
  const el = input.value;
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
}

function send() {
  const t = text.value.trim();
  if (!t) return;
  emit('send', t);
  text.value = '';
  void nextTick(autosize);
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    send();
  }
}

async function pressStart(e: PointerEvent) {
  if (holding.value || finishing || e.button !== 0 || !e.isPrimary) return;
  const current = ++gesture;
  pointerId = e.pointerId;
  holding.value = true;
  preparing.value = true;
  cancelling.value = false;
  startY = e.clientY;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  try {
    await recorder.start();
  } catch (error) {
    if (current === gesture) {
      holding.value = false;
      emit('voice-error', error);
    }
  } finally {
    if (current === gesture) preparing.value = false;
  }
}
function pressMove(e: PointerEvent) {
  if (holding.value && e.pointerId === pointerId) cancelling.value = startY - e.clientY > 60;
}
async function pressEnd(e: PointerEvent) {
  if (!holding.value || e.pointerId !== pointerId) return;
  holding.value = false;
  if (cancelling.value || preparing.value) {
    cancelRecording();
    return;
  }
  const current = gesture;
  finishing = true;
  try {
    const recording = await recorder.stop();
    if (current !== gesture || !recording) return;
    if (recording.durationMs < 400 || !recording.audio.size) showToast('说话时间太短，请重新录音');
    else emit('voice', recording);
  } catch (error) {
    if (current === gesture) emit('voice-error', error);
  } finally {
    finishing = false;
  }
}

function cancelRecording() {
  gesture += 1;
  pointerId = null;
  holding.value = false;
  preparing.value = false;
  recorder.cancel();
}

function cancelPointer(e: PointerEvent) {
  if (e.pointerId === pointerId && holding.value) cancelRecording();
}

function onVisibilityChange() {
  if (document.hidden) cancelRecording();
}
onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', cancelRecording);
});
onBeforeUnmount(() => {
  cancelRecording();
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('pagehide', cancelRecording);
});

function toggleVoice() {
  cancelRecording();
  voiceMode.value = !voiceMode.value;
  plusOpen.value = false;
  stickerOpen.value = false;
}

function act(id: string) {
  plusOpen.value = false;
  emit('action', id);
}

defineExpose({ focus: () => input.value?.focus() });
</script>

<template>
  <div class="composer" :class="{ compact, wx }">
    <div class="bar">
      <!-- 输入栏最前面放页面自己的按钮（聚焦首页的"一起"） -->
      <slot name="lead" />
      <button class="icon-btn shrink-0" :aria-label="voiceMode ? '切换到键盘' : '切换到语音'" @click="toggleVoice">
        <WxIcon v-if="wx" :name="voiceMode ? 'keyboard' : 'voice'" />
        <span v-else-if="real" class="ring-ico" aria-hidden="true"><span :class="voiceMode ? 'i-lucide-keyboard' : 'i-lucide-wifi wave-ico'" /></span>
        <span v-else :class="voiceMode ? 'i-lucide-keyboard' : 'i-lucide-mic'" class="text-[21px] text-ink-2" />
      </button>
      <button
        v-if="voiceMode"
        class="hold"
        :class="{ active: holding }"
        @pointerdown.prevent="pressStart"
        @pointermove="pressMove"
        @pointerup="pressEnd"
        @pointercancel="cancelPointer"
        @lostpointercapture="cancelPointer"
        @contextmenu.prevent
      >
        {{ holding ? (preparing ? '正在开启麦克风…' : cancelling ? '松开取消' : '松开发送 · 上滑取消') : props.voiceBusy ? '识别中 · 可继续说话' : '按住 说话' }}
      </button>
      <textarea
        v-else
        ref="input"
        v-model="text"
        rows="1"
        class="field"
        :placeholder="wx ? '' : props.placeholder"
        enterkeyhint="send"
        aria-label="输入消息"
        @input="autosize"
        @keydown="onKey"
        @focus="plusOpen = false; stickerOpen = false"
      />
      <button v-if="!compact && packs.length" class="icon-btn shrink-0" :aria-label="stickerOpen ? '收起表情包' : '表情包'" :aria-expanded="stickerOpen" data-testid="sticker-toggle" @click="toggleStickers">
        <WxIcon v-if="wx" :name="stickerOpen ? 'keyboard' : 'smile'" />
        <span v-else class="i-lucide-smile text-[23px]" :class="stickerOpen ? 'text-accent-ink' : 'text-ink-2'" />
      </button>
      <button v-if="busy" class="send stop" aria-label="停止生成" @click="emit('stop')">
        <template v-if="real">停止</template>
        <span v-else class="i-lucide-square text-[15px]" />
      </button>
      <button v-else-if="text.trim()" class="send" aria-label="发送" @click="send">
        <template v-if="real">发送</template>
        <span v-else class="i-lucide-send-horizontal text-[18px]" />
      </button>
      <button v-else-if="!compact" class="icon-btn shrink-0" aria-label="更多" @click="togglePlus">
        <WxIcon v-if="wx" name="plus" />
        <span v-else class="i-lucide-circle-plus text-[23px] text-ink-2 transition-transform" :class="{ 'rotate-45': plusOpen }" />
      </button>
    </div>
    <div v-if="plusOpen" class="plus">
      <button v-for="a in ACTIONS" :key="a.id" class="plus-item press" @click="act(a.id)">
        <span class="plus-icon"><span :class="a.icon" class="text-[22px]" /></span>
        <span class="text-[11.5px] text-ink-2">{{ a.label }}</span>
      </button>
    </div>
    <div v-if="stickerOpen && pack" class="stickers" data-testid="sticker-panel">
      <div class="sticker-grid">
        <button v-for="st in pack.stickers" :key="st.name" type="button" class="sticker-cell press" :aria-label="`发表情包：${st.name}`" @click="emit('sticker', { name: st.name, url: st.url, pack: pack.name })">
          <StickerImage :name="st.name" :url="st.url" :size="64" />
          <span class="sticker-name">{{ st.name }}</span>
        </button>
      </div>
      <div class="sticker-tabs">
        <button v-for="p in packs" :key="p.id" type="button" class="sticker-tab" :class="{ on: p.id === pack.id }" @click="packId = p.id">{{ p.name }}</button>
        <button type="button" class="sticker-tab manage" aria-label="管理表情包" @click="router.push('/me/stickers')"><span class="i-lucide-settings-2" /></button>
      </div>
    </div>
    <div v-if="holding" class="hold-overlay" :class="{ cancel: cancelling }">
      <span class="i-lucide-mic text-[34px]" />
      <span class="flex items-end gap-[3px] h-8">
        <span v-for="i in 12" :key="i" class="wave" :style="{ animationDelay: `${i * 70}ms` }" />
      </span>
      <span class="text-[13px]">{{ preparing ? '请允许麦克风，然后重新按住说话' : cancelling ? '松开手指，取消发送' : '正在录音 · 松开发送，上滑取消' }}</span>
    </div>
  </div>
</template>

<style scoped>
.composer {
  flex-shrink: 0;
  background: var(--glass-strong);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  border-top: 1px solid var(--glass-line);
  padding-bottom: var(--safe-bottom);
  /* 平板、电脑：输入栏和上面居中的消息对齐（底色还是整个宽度；手机上是 0） */
  padding-left: var(--col-pad, 0px);
  padding-right: var(--col-pad, 0px);
}
.bar {
  display: flex;
  align-items: flex-end;
  gap: 4px;
  padding: 8px 8px;
}
.field {
  flex: 1;
  min-width: 0;
  min-height: 40px;
  max-height: 120px;
  padding: 8px 14px;
  border: 1px solid var(--border);
  border-radius: 20px;
  background: var(--panel);
  resize: none;
  outline: none;
  line-height: 1.45;
}
.field:focus {
  border-color: var(--accent-line);
}
.hold {
  flex: 1;
  height: 40px;
  border-radius: 20px;
  background: var(--panel);
  border: 1px solid var(--border);
  font-weight: 600;
  font-size: 15px;
  user-select: none;
  -webkit-user-select: none;
  touch-action: none;
}
.hold.active {
  background: var(--accent-soft);
  border-color: var(--accent-line);
}
.send {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  flex-shrink: 0;
}
.send.stop {
  background: var(--panel-2);
  color: var(--ink);
}
.plus {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 14px 6px;
  padding: 6px 12px 16px;
}
.plus-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.plus-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 16px;
  background: var(--panel);
  color: var(--ink);
}
.stickers {
  display: flex;
  flex-direction: column;
  height: 268px;
}
.sticker-grid {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px 6px;
  padding: 6px 10px 10px;
  align-content: start;
}
.sticker-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  min-width: 0;
  min-height: 86px;
}
.sticker-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10.5px;
  color: var(--ink-3);
}
.sticker-tabs {
  display: flex;
  gap: 4px;
  padding: 6px 8px;
  border-top: 1px solid var(--glass-line);
  overflow-x: auto;
  flex-shrink: 0;
}
.sticker-tab {
  flex-shrink: 0;
  padding: 4px 12px;
  border-radius: 99px;
  font-size: 13px;
  color: var(--ink-2);
}
.sticker-tab.on {
  background: var(--panel);
  color: var(--ink);
  font-weight: 600;
}
.sticker-tab.manage {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  font-size: 16px;
}
.hold-overlay {
  position: absolute;
  left: 50%;
  bottom: 120px;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 220px;
  padding: 18px 12px;
  border-radius: 20px;
  background: var(--glass-strong);
  border: 1px solid var(--glass-line);
  box-shadow: var(--shadow);
  color: var(--ink);
  z-index: 40;
}
.hold-overlay.cancel {
  color: var(--bad);
}
.wave {
  width: 4px;
  height: 100%;
  border-radius: 2px;
  background: currentColor;
  animation: typing 0.9s infinite;
}
.compact .bar {
  padding: 6px;
}
/*
 * 真实风格（参考微信，<html>.real-style）：实色的输入栏；输入框、"按住 说话"是小圆角方块，不描边；
 * 图标是深色线条；"发送""停止"是小方块按钮；＋面板里的图标垫白色圆角方块
 */
.real-style .composer {
  background: var(--bar-2, var(--glass-strong));
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.real-style .bar {
  gap: 6px;
  padding: 8px 8px;
}
.real-style .field {
  min-height: 40px;
  padding: 8px 10px;
  border: 0;
  border-radius: 4px;
  background: var(--field, var(--surface));
}
.real-style .hold {
  border: 0;
  border-radius: 4px;
  background: var(--field, var(--surface));
}
.real-style .hold.active {
  background: var(--panel-2);
}
.real-style .bar .icon-btn > .text-ink-2 {
  color: var(--ink);
}
.ring-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 27px;
  height: 27px;
  border: 1.6px solid var(--ink);
  border-radius: 50%;
  color: var(--ink);
  font-size: 15px;
}
/* 声波：Wi-Fi 的图形转 90°，三道弧朝右，像微信的语音键 */
.wave-ico {
  transform: translateX(-1px) rotate(90deg);
}
.real-style .send {
  width: auto;
  min-width: 56px;
  height: 34px;
  margin-bottom: 3px;
  padding: 0 12px;
  border-radius: 4px;
  font-size: 15px;
  font-weight: 500;
}
.real-style .send.stop {
  background: var(--panel-2);
  color: var(--ink);
}
.real-style .plus {
  border-top: 1px solid var(--glass-line);
  padding-top: 14px;
}
.real-style .plus-icon {
  border-radius: 12px;
  background: var(--field, var(--surface));
}
/*
 * 对话专注主题（<html>.chat-only）：从微信截图上量的——输入框高 46、圆角 8，三个圆圈 27，
 * 圆心离左边 24、离右边 64 和 24，输入框正好在 48 到 287（375 宽的屏幕）
 */
.composer.wx {
  border-top: 0;
}
.composer.wx .bar {
  gap: 0;
  padding: 8.5px 4px;
}
.composer.wx .bar .icon-btn {
  height: 46px;
  color: var(--ink);
}
.composer.wx .field,
.composer.wx .hold {
  min-height: 46px;
  margin: 0 4px;
  border-radius: 8px;
  box-shadow: inset 0 0 0 0.5px var(--field-line, var(--border));
}
.composer.wx .field {
  padding: 11.5px 12px;
  font-size: 18.8px;
  line-height: 1.2234;
}
.composer.wx .hold {
  font-size: 17px;
  font-weight: 500;
}
.composer.wx .send {
  height: 34px;
  margin: 0 8px 6px 4px;
  font-size: 16px;
}
.composer.wx .plus-icon {
  background: var(--tile, var(--panel));
}
/* iPhone 主屏幕 App 的页面一直排到屏幕最底下：输入栏下面留出横条那一截，打字时键盘顶上来了就不留 */
.ios-app .composer.wx {
  padding-bottom: max(var(--safe-bottom), 29px);
}
.ios-app .composer.wx:has(.field:focus) {
  padding-bottom: var(--safe-bottom);
}
</style>
