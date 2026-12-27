<script setup lang="ts">
import { characterPronoun } from '@app/shared';
import type { ImageMode, MessagePart } from '@app/shared';
import { closeToast, showConfirmDialog, showLoadingToast, showToast } from 'vant';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import CameraSheet from '@/components/chat/CameraSheet.vue';
import Composer from '@/components/chat/Composer.vue';
import PhotoSendSheet from '@/components/chat/PhotoSendSheet.vue';
import DrawSheet from '@/components/chat/DrawSheet.vue';
import NoteSheet from '@/components/chat/NoteSheet.vue';
import { noteToHer, recordNote } from '@/services/studyNotes';
import MessageItem from '@/components/chat/MessageItem.vue';
import MessageImageViewer from '@/components/chat/MessageImageViewer.vue';
import Avatar from '@/components/common/Avatar.vue';
import DialogBox from '@/components/stage/DialogBox.vue';
import Wallpaper from '@/components/common/Wallpaper.vue';
import BackgroundEditor from '@/components/settings/BackgroundEditor.vue';
import PresetPicker from '@/components/settings/PresetPicker.vue';
import StageView from '@/components/stage/StageView.vue';
import { faceFrameFor, figureLayoutFor } from '@/components/scene/location';
import { useHerPlace } from '@/composables/useHerPlace';
import { usePoke } from '@/composables/usePoke';
import { useVoiceSend } from '@/composables/useVoiceSend';
import PageHeader from '@/layouts/PageHeader.vue';
import { useSplitRoot } from '@/layouts/split';
import { goBack } from '@/router';
import { assetUrl } from '@/services/assets';
import { personaOf, presetFor } from '@/services/prompt';
import { pendingForSummary, type SummaryOutcome } from '@/services/summary';
import { loadOlder, syncState } from '@/services/sync';
import { useAiStore } from '@/stores/ai';
import { useAppStore } from '@/stores/app';
import { useAppearanceStore } from '@/stores/appearance';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useMemoryStore } from '@/stores/memory';
import { useMessageSettingsStore } from '@/stores/messageSettings';
import { useRhythmStore } from '@/stores/rhythm';
import { useWeatherStore } from '@/stores/weather';
import { dividerTime, hhmm, wechatDividerTime } from '@/utils/time';
import { copyWithToast, showErrorDialog } from '@/utils/errors';
import { cameraSupported } from '@/utils/camera';
import { uid } from '@/utils/id';
import { compressPhoto } from '@/utils/image';
import { openPip, pipOpen, pipSupported, preparePip, releasePip } from '@/services/replyPip';

/** id：对话专注的首页（/talk，TalkPage）直接给出是哪条聊天；平时看地址里的 /chat/:id */
const props = defineProps<{ id?: string }>();
const route = useRoute();
const router = useRouter();
const chatStore = useChatStore();
const chars = useCharacterStore();
const app = useAppStore();

const chatId = computed(() => props.id ?? (route.params.id as string));
/**
 * 对话专注主题：只有对话。没有顶栏、背景图，消息不套气泡、不放头像，字大一号、铺满整行；
 * 右上角一个不起眼的小开关，关掉就退出对话专注（回到之前的主题，这条聊天照常有顶栏）。
 */
const talkLook = computed(() => app.homeTheme === 'talk');
function exitTalk() {
  app.exitTalk();
  // /talk 只是对话专注的首页：退出后换成这条聊天自己的地址，返回照常回消息列表
  if (route.path === '/talk') void router.replace(`/chat/${chatId.value}`);
}
const chat = computed(() => chatStore.chatById(chatId.value));
const character = computed(() => chars.byId(chat.value?.characterId));
const mode = computed<'im' | 'stage'>(() => {
  // 对话专注只有对话，不进剧场（这条聊天上次停在剧场也一样）
  if (talkLook.value) return 'im';
  const q = route.query.mode;
  if (q === 'stage' || q === 'im') return q;
  return chat.value?.mode ?? 'im';
});
const messages = computed(() => chatStore.list(chatId.value));
const stream = computed(() => chatStore.streams[chatId.value]);
const expression = computed(() => chars.expression[character.value?.id ?? ''] ?? 'neutral');
/** 剧场里她今天穿的那套（节律）：有立绘时按它挑服装 */
const rhythmStore = useRhythmStore();
const stageOutfit = computed(() => (character.value ? rhythmStore.outfitFor(character.value.id, null) : undefined));
const lastAi = computed(() => [...messages.value].reverse().find((m) => m.role === 'assistant'));
const preset = computed(() => presetFor(character.value));

/**
 * 聚焦主题：完整对话是从她身上拉上来的一张卡片，上面露出她的脸（按头像框摆），点她、往下拉卡片回到她。
 * 返回时没有上一页（从通知直接打开）就回到她（聚焦首页），别的主题回消息列表。
 */
const focusLook = computed(() => app.homeTheme === 'focus');
const backTo = computed(() => (focusLook.value || talkLook.value ? app.homePath : '/chats'));
/** 宽屏两栏里：消息列表就在左边，剧场模式左上角不放返回 */
const splitRoot = useSplitRoot();
/** 露出的那一截里脸在哪、多大：画面表里的 focus:chat，叠上这个角色的微调（「我的 → 立绘调试」打开后在这一截里拖） */
const peekFace = computed(() => faceFrameFor('focus:chat', character.value?.portraits?.sceneLayouts?.['focus:chat']));
/** 剧场模式的立绘位置（画面表里的 chat），叠上这个角色的微调 */
const stageLayout = computed(() => figureLayoutFor('chat', character.value?.portraits?.sceneLayouts?.chat));
let grab: { y: number; id: number } | null = null;
function grabDown(e: PointerEvent) {
  grab = { y: e.clientY, id: e.pointerId };
}
function grabUp(e: PointerEvent) {
  if (grab?.id === e.pointerId && e.clientY - grab.y > 56) goBack(backTo.value);
  grab = null;
}

function setMode(m: 'im' | 'stage') {
  if (chat.value) chat.value.mode = m;
  void router.replace({ query: { ...route.query, mode: m } });
}

// —— 消息设置 → 显示条数：只显示最近的消息；顶部按钮每次再展开同样条数，切换聊天后复原 ——
const msgSettings = useMessageSettingsStore();
const earlier = ref(0);
watch(chatId, () => (earlier.value = 0));
// 打开聊天时还没有取过记忆就在后台取一次（之后每次她回复完都会取下一轮的）
const memoryStore = useMemoryStore();
watch(
  [chatId, () => memoryStore.ready],
  ([id, ready]) => {
    if (id && ready) chatStore.ensureRecall(id);
  },
  { immediate: true },
);
/** 从第几条开始显示：显示条数的限制，和"自动隐藏已总结的消息"（总结覆盖到的那条之后才显示） */
const shownFrom = computed(() => {
  const s = msgSettings.settings;
  const limitFrom = s.showLimit ? messages.value.length - s.showLast : 0;
  const summarized = s.hideSummarized && chat.value ? memoryStore.summarizedIndex(chat.value, messages.value) + 1 : 0;
  return Math.max(0, Math.max(limitFrom, summarized) - earlier.value);
});
async function showEarlier() {
  const el = scroller.value;
  const before = el ? el.scrollHeight - el.scrollTop : 0;
  earlier.value += msgSettings.settings.showLast;
  // 上面多出来的消息不把你正在看的那条顶走
  await nextTick();
  if (el) el.scrollTop = el.scrollHeight - before;
}

/** 内存里只放了最近的：更早的先从本机库读，本机没有了再从云端取（新设备只同步了最近的） */
const loadingOlder = ref(false);
async function fetchOlder() {
  if (loadingOlder.value) return;
  loadingOlder.value = true;
  const el = scroller.value;
  const before = el ? el.scrollHeight - el.scrollTop : 0;
  try {
    let n = chatStore.earlierInDb[chatId.value] ? await chatStore.loadEarlier(chatId.value) : 0;
    if (!n && syncState.older[chatId.value]) n = await loadOlder(chatId.value);
    earlier.value += n;
    await nextTick();
    if (el) el.scrollTop = el.scrollHeight - before;
  } catch (e) {
    showToast(`没取到更早的消息：${e instanceof Error ? e.message : String(e)}`);
  } finally {
    loadingOlder.value = false;
  }
}

/** 两条消息间隔超过 20 分钟插一条时间分隔；cont：紧接着上一条、同一个人说的（对话专注里不再写一遍是谁） */
const rows = computed(() => {
  const out: ({ kind: 'divider'; id: string; ts: number } | { kind: 'msg'; id: string; cont: boolean })[] = [];
  let prev = 0;
  let prevRole = '';
  for (const m of messages.value.slice(shownFrom.value)) {
    const gap = m.createdAt - prev > 20 * 60_000;
    if (gap) out.push({ kind: 'divider', id: `d-${m.id}`, ts: m.createdAt });
    out.push({ kind: 'msg', id: m.id, cont: !gap && prevRole === m.role });
    prev = m.createdAt;
    prevRole = m.role;
  }
  return out;
});
const byId = computed(() => new Map(messages.value.map((m) => [m.id, m])));
/** 每条是第几条（正则按深度、HTML 界面只在最后几条里运行；酒馆助手的"第几楼"） */
const indexOf = computed(() => new Map(messages.value.map((m, i) => [m.id, i])));
/** 显示时跑的正则：这个角色的对话预设里"只改显示"的 */
const displayRegex = computed(() => (preset.value?.regex ?? []).filter((r) => r.markdownOnly && r.enabled));
const regexNames = computed(() => ({ char: character.value?.name ?? '', user: personaOf(chat.value).name }));

const scroller = ref<HTMLElement | null>(null);
const focusingMessage = ref(false);
async function scrollToBottom(smooth = false) {
  await nextTick();
  const el = scroller.value;
  if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

onMounted(() => {
  chatStore.markRead(chatId.value);
  if (route.query.at) void focusMessage(route.query.at as string);
  else void scrollToBottom();
});

// 输入栏下面展开了表情包、＋面板，键盘弹起来：聊天区变矮了，本来在底部的还停在底部
let nearBottom = true;
function onScroll() {
  const el = scroller.value;
  if (el) nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
}
let resize: ResizeObserver | null = null;
onMounted(() => {
  if (!scroller.value || typeof ResizeObserver === 'undefined') return;
  resize = new ResizeObserver(() => {
    const el = scroller.value;
    if (el && nearBottom && !focusingMessage.value) el.scrollTop = el.scrollHeight;
  });
  resize.observe(scroller.value);
});
onBeforeUnmount(() => resize?.disconnect());

/** 从记忆本或导入目录定位：先读旧消息，再展开、滚过去；期间不自动滚回底部。 */
async function focusMessage(id: string) {
  focusingMessage.value = true;
  let idx = messages.value.findIndex((m) => m.id === id);
  if (idx < 0) {
    loadingOlder.value = true;
    try {
      await chatStore.loadEarlier(chatId.value, 0, { until: (m) => m.id === id, cap: Infinity });
      idx = messages.value.findIndex((m) => m.id === id);
      while (idx < 0 && syncState.older[chatId.value]) {
        const loaded = await loadOlder(chatId.value);
        idx = messages.value.findIndex((m) => m.id === id);
        if (!loaded) break;
      }
    } catch (e) {
      showToast(`读取记录失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      loadingOlder.value = false;
    }
  }
  if (idx < 0) {
    focusingMessage.value = false;
    showToast('这条记录已不在当前聊天中');
    return void scrollToBottom();
  }
  if (idx < shownFrom.value) earlier.value += shownFrom.value - idx + 3;
  await nextTick();
  setTimeout(() => {
    const el = scroller.value?.querySelector<HTMLElement>(`[data-mid="${CSS.escape(id)}"]`);
    focusingMessage.value = false;
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1700);
  }, 60);
}
watch(
  () => route.query.at,
  (id) => {
    if (typeof id === 'string' && id) void focusMessage(id);
  },
);
// 正在看这条聊天：她这时发来的主动消息直接算已读、不弹横幅；"一起""回忆"也跟着换成她
watch(
  chatId,
  (id) => {
    app.viewingChatId = id;
    if (character.value) app.activeCharacterId = character.value.id;
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  if (app.viewingChatId === chatId.value) app.viewingChatId = null;
  // 往上翻读进来的更早消息：离开时从内存里拿掉（库里还在）
  void chatStore.trimWindow(chatId.value);
});
watch(chatId, (_, old) => {
  if (old) void chatStore.trimWindow(old);
});
watch(
  // 最后一条的正文变了、出错了、配图画好了、她发了表情包：都滚到底（离底部不远时）
  () => [messages.value.length, messages.value.at(-1)?.text, messages.value.at(-1)?.meta.error, messages.value.at(-1)?.parts.map((p) => (p.type === 'image' ? p.assetKey : p.type === 'sticker' ? p.name : '')).join()],
  () => {
    chatStore.markRead(chatId.value);
    if (focusingMessage.value) return;
    const el = scroller.value;
    if (!el || el.scrollHeight - el.scrollTop - el.clientHeight < 240) void scrollToBottom(true);
  },
);

// —— 按住说话 ——
const { recognizing, onVoice } = useVoiceSend(chatId);

function onAction(id: string) {
  const c = character.value;
  if (!c) return;
  // ＋面板里的场景入口（学习、哄睡、休息……）：`scene:<场景 id>`
  if (id.startsWith('scene:')) {
    void router.push(`/scene/${id.slice('scene:'.length)}`);
    return;
  }
  switch (id) {
    case 'music':
      void router.push('/scene/music');
      break;
    case 'meal':
      void router.push('/scene/meal');
      break;
    case 'scenes':
      void router.push(placeKnown.value ? mapLink.value : app.mapPath);
      break;
    case 'call':
      void router.push(`/call/${c.id}`);
      break;
    case 'video-call':
      void router.push(`/call/${c.id}?video=1`);
      break;
    case 'poke':
      void chatStore.poke(chatId.value, '头');
      break;
    case 'date':
      chatStore.postCard(chatId.value, 'user', { type: 'date', place: '游乐园', when: '周日 15:00', status: 'invite' }, '周日一起去游乐园吗？');
      void chatStore.generate(chatId.value);
      break;
    case 'workout':
      // 健身：照今天的计划练，或者随便动动（结束时运动卡片发进聊天）
      void router.push('/scene/exercise');
      break;
    case 'home':
      // 共同的家：今天的家务（在你的家）
      void router.push('/scene/home?at=real:home');
      break;
    case 'heart':
      // 心跳：打字或连麦，连着玩具时她的话传到你身上（默认连线：她在她那边）
      void router.push('/scene/heart');
      break;
    case 'parallel':
      // 平行时空：她今天的节律和你今天的安排一左一右，能给她留言、请她改日程
      void router.push(`/parallel/${encodeURIComponent(c.id)}`);
      break;
    case 'piggy':
      // 共同存钱罐：和她一起攒钱（不用先定目标，点开就能存）
      void router.push(`/piggy/${encodeURIComponent(c.id)}`);
      break;
    case 'mind':
      // 心理（§9.20）：心情、小工具、找Ta聊聊；从这里进去，聊的就是Ta
      void router.push({ path: '/mind', query: { with: c.id } });
      break;
    case 'note':
      // 记一笔（学业第 6 条）：挑记在哪一项上，写一句，她回一句拉你趁热去写
      noteOpen.value = true;
      break;
    case 'cg':
      // 直接调生图：选画什么、写一句画面（可以不写），不经过聊天模型
      drawOpen.value = true;
      break;
    case 'album':
      // 还在这次点击里：直接打开系统的相册 / 文件选择（iPhone 是照片图库，安卓是照片选择器）
      openAlbum();
      break;
    case 'camera':
      openCamera();
      break;
    default:
      showToast('这个还没做');
  }
}

// —— 发照片（＋ → 相册 / 拍照）——
const ai = useAiStore();
const MAX_PHOTOS = 9;
const albumInput = ref<HTMLInputElement | null>(null);
const cameraInput = ref<HTMLInputElement | null>(null);
const cameraOpen = ref(false);
const picked = ref<{ id: string; file: Blob; url: string }[]>([]);
const visionStatus = computed(() => ai.status('vision'));
function openAlbum() {
  albumInput.value?.click();
}
/** 系统相机（<input capture>）：App 里开不了相机、没给权限时用它 */
function openSystemCamera() {
  cameraInput.value?.click();
}
/** App 里开相机（会弹相机权限）；浏览器不支持时直接用系统相机 */
function openCamera() {
  if (cameraSupported()) cameraOpen.value = true;
  else openSystemCamera();
}
function addPicked(files: Blob[]) {
  const room = MAX_PHOTOS - picked.value.length;
  if (files.length > room) showToast(`一次最多发 ${MAX_PHOTOS} 张`);
  for (const f of files.slice(0, Math.max(0, room))) picked.value.push({ id: uid('ph'), file: f, url: URL.createObjectURL(f) });
}
function onPhotoFiles(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = [...(input.files ?? [])].filter((f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|gif|avif)$/i.test(f.name));
  input.value = '';
  if (!files.length) return;
  cameraOpen.value = false;
  addPicked(files);
}
function onShot(blob: Blob) {
  addPicked([blob]);
}
function removePicked(id: string) {
  const p = picked.value.find((x) => x.id === id);
  if (p) URL.revokeObjectURL(p.url);
  picked.value = picked.value.filter((x) => x.id !== id);
}
function clearPicked() {
  for (const p of picked.value) URL.revokeObjectURL(p.url);
  picked.value = [];
}
const photoSheetOpen = computed({ get: () => picked.value.length > 0 && !cameraOpen.value, set: (v) => !v && clearPicked() });
/** 压缩（长边 1600px 的 JPEG）→ 发出去 → 识图看 → 她回；识图没接通时照样发，告诉你为什么她看不到 */
async function sendPicked(text: string) {
  const list = picked.value.slice();
  const target = chatId.value;
  picked.value = [];
  showLoadingToast({ message: '正在处理照片…', duration: 0, forbidClick: true });
  let photos: Awaited<ReturnType<typeof compressPhoto>>[] = [];
  try {
    photos = await Promise.all(list.map((p) => compressPhoto(p.file)));
  } catch (e) {
    closeToast();
    showErrorDialog('照片读不出来', new Error(`${e instanceof Error ? e.message : String(e)}（HEIC 格式的照片可以在相册里先导出成 JPG 再选）`));
    return;
  } finally {
    for (const p of list) URL.revokeObjectURL(p.url);
  }
  closeToast();
  void scrollToBottom(true);
  const r = await chatStore.sendPhotos(target, photos, text);
  if (r.notConnected) showToast({ message: `识图还没接通，${character.value?.name ?? 'Ta'}看不到照片内容：${r.notConnected}`, duration: 3500 });
}

/** 歌曲卡片"一起听"：去一起听歌，按歌名 + 歌手搜这首放 */
function openMusic(p: MessagePart) {
  const q = p.type === 'music' ? `${p.title} ${p.artist}`.trim() : '';
  void router.push({ path: '/scene/music', query: q ? { q } : {} });
}

function answerDate(messageId: string, ok: boolean) {
  const m = byId.value.get(messageId);
  const part = m?.parts.find((p) => p.type === 'date');
  if (part && part.type === 'date') part.status = ok ? 'accepted' : 'declined';
  void chatStore.send(chatId.value, ok ? '好呀，一言为定！' : '这周可能不太行……下周好不好？');
}

// —— 生成配图（＋ → 生成配图）——
const drawOpen = ref(false);
const noteOpen = ref(false);
function onNote(target: { courseId: string; itemId: string }, text: string) {
  const n = recordNote(text, 'chat', target);
  noteOpen.value = false;
  if (!n) return showToast('没记上：那一项找不到了');
  void noteToHer(n, chatId.value);
}
function onDraw(req: { mode: ImageMode; caption: string }) {
  drawOpen.value = false;
  chatStore.drawImage(chatId.value, req);
  void scrollToBottom(true);
}

const imageOpen = ref(false);
const imagePart = ref<MessagePart | null>(null);
function openImage(p: MessagePart) {
  imagePart.value = p;
  imageOpen.value = true;
}

// —— 消息操作：平时藏着，点头像展开（重试 / 编辑 / 复制 / 删除）；点别处收起 ——
const toolsFor = ref<string | null>(null);
const editingId = ref<string | null>(null);
watch(chatId, () => {
  toolsFor.value = null;
  editingId.value = null;
});
function toggleTools(id: string) {
  const el = scroller.value;
  const atBottom = !!el && el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  toolsFor.value = toolsFor.value === id ? null : id;
  // 展开的一排会把最后一条往下顶：本来在底部就跟着滚到底，别让它躲到输入框后面
  if (toolsFor.value && atBottom) void scrollToBottom(true);
}
/** 重试：她的回复再出一个备选（展开的一排留着，好左右对比）；最后一条是你的消息时让她回一条 */
function retry(id: string) {
  const m = byId.value.get(id);
  if (!m || stream.value) return;
  // 只有一张图的消息（生成配图画的）：重试 = 重新画这张，不是让聊天模型再回一条
  const img = m.role === 'assistant' && !m.text.trim() ? m.parts.find((p) => p.type === 'image') : undefined;
  if (img) {
    toolsFor.value = null;
    chatStore.redraw(chatId.value, img);
    return;
  }
  if (m.role === 'user') {
    toolsFor.value = null;
    void chatStore.generate(chatId.value);
  } else void chatStore.regenerate(chatId.value, id);
}
function startEdit(id: string) {
  toolsFor.value = null;
  editingId.value = id;
}
function saveEdit(id: string, text: string) {
  chatStore.editMessage(chatId.value, id, text);
  editingId.value = null;
}
function copyMessage(text: string) {
  toolsFor.value = null;
  void copyWithToast(text);
}
async function removeMessage(id: string) {
  toolsFor.value = null;
  const ok = await showConfirmDialog({
    title: '删除这条消息？',
    message: '删了以后，发给模型的聊天记录里也不会再有它。',
    confirmButtonText: '删除',
    confirmButtonColor: 'var(--bad)',
  }).then(
    () => true,
    () => false,
  );
  if (ok) chatStore.deleteMessage(chatId.value, id);
}

const moreOpen = ref(false);
// —— 回复悬浮窗（画中画，services/replyPip.ts）：要在点的那一下打开，视频得先准备好（打开 ⋯ 时、开了"回复时开悬浮窗"时进页面就准备）——
const canPip = pipSupported();
watch(moreOpen, (on) => { if (on && canPip) preparePip(chatId.value); });
watch([chatId, () => msgSettings.settings.replyPip], ([id, on]) => { if (on && canPip) preparePip(id); }, { immediate: true });
onBeforeUnmount(releasePip);
/** 发消息；开了"回复时开悬浮窗"就在点发送的这一下打开小窗 */
function onSend(t: string) {
  if (msgSettings.settings.replyPip && canPip && !pipOpen()) openPip(chatId.value, true);
  void chatStore.send(chatId.value, t);
}
// —— 聊天背景：这个聊天单独设的 → 外观里的通用背景 ——
const looks = useAppearanceStore();
const wall = computed(() => looks.backgroundOf(chatId.value));
const hasWall = computed(() => !!looks.imageUrl(wall.value?.assetKey));
/**
 * 真实风格（外观 → 真实风格，参考微信）：顶栏只有返回、居中的名字（她在打字时换成"对方正在输入…"）和 ⋯；
 * 语音、视频通话在输入栏的＋里，剧场模式在 ⋯ 里。时间条按微信的写法（今天只写时间）
 */
const real = computed(() => looks.settings.realStyle);
const timeLabel = (ts: number) => (real.value ? wechatDividerTime(ts) : dividerTime(ts));
const wallOpen = ref(false);

const presetLine = computed(() => (preset.value ? `正在用「${preset.value.name}」，点这里换` : '没有可用的预设，点这里看看'));
const pendingSummary = computed(() => (chat.value ? pendingForSummary(chat.value, messages.value).length : 0));

const moreActions = computed(() => [
  ...(real.value ? [{ name: '剧场模式', subname: `${characterPronoun(character.value)}的立绘 + 对话框`, key: 'stage' }] : []),
  ...(canPip ? [{ name: '悬浮窗', subname: `画中画小窗，切到别的 App 也看得到${characterPronoun(character.value)}在写什么`, key: 'pip' }] : []),
  { name: '聊天背景', subname: looks.hasOwnBackground(chatId.value) ? '这个聊天单独设置了' : '跟随外观里的通用背景', key: 'background' },
  { name: '查看提示词', subname: '按预设组装后的完整提示（含世界书、记忆、环境）', key: 'inspect' },
  { name: '角色设定', subname: character.value?.name, key: 'character' },
  { name: '导入聊天记录', subname: `SillyTavern .jsonl · 已导入 ${chat.value?.imports?.length ?? 0} 份，点此查看`, key: 'import' },
  { name: '记忆本', subname: `${characterPronoun(character.value)}记得的事，可以改`, key: 'memory' },
  { name: '世界书', subname: `已绑定 ${character.value?.lorebookIds.length ?? 0} 本 · 添加或更换`, key: 'lore' },
  { name: '预设', subname: presetLine.value, key: 'preset' },
  {
    name: '整理这段聊天',
    subname: chatStore.summarizing[chatId.value] ? '正在整理…' : `用"总结"预设写梗概、故事片段和记忆 · 还有 ${pendingSummary.value} 条没整理（攒够 ${msgSettings.summaryEvery()} 条会自动整理）`,
    key: 'summary',
  },
  { name: '导出聊天', subname: 'SillyTavern .jsonl（M1）', key: 'export' },
]);
function onMore(a: { key: string }) {
  moreOpen.value = false;
  const c = character.value;
  const target: Record<string, string> = {
    inspect: `/chat/${chatId.value}/inspect`,
    character: `/me/characters/${c?.id}`,
    import: `/import?character=${c?.id}`,
    memory: '/memories?tab=book',
    lore: `/me/characters/${c?.id}?tab=lore`,
  };
  if (a.key === 'pip') openPip(chatId.value);
  else if (a.key === 'stage') setMode('stage');
  else if (a.key === 'background') wallOpen.value = true;
  else if (a.key === 'preset') presetOpen.value = true;
  else if (a.key === 'summary') void summarize();
  else if (target[a.key]) void router.push(target[a.key] as string);
  else showToast('M1 实现');
}

// —— 换预设（这个角色的对话预设）——
const presetOpen = ref(false);
function pickPreset(id: string | null) {
  presetOpen.value = false;
  const c = character.value;
  if (!c || !id || id === preset.value?.id) return;
  chars.setPreset(c.id, id);
  showToast(`换成「${preset.value?.name ?? ''}」了，下一条回复起生效`);
}

// —— 整理这段聊天（总结）——
const summaryResult = ref<SummaryOutcome | null>(null);
const summaryOpen = computed({ get: () => !!summaryResult.value, set: (v) => !v && (summaryResult.value = null) });
async function summarize() {
  const id = chatId.value;
  if (chatStore.summarizing[id]) return;
  showLoadingToast({ message: '正在整理…', duration: 0, forbidClick: true });
  try {
    const r = await chatStore.summarizeNow(id);
    closeToast();
    if (r) summaryResult.value = r;
    else showToast('没有要整理的（最近 4 条先不整理）');
  } catch (e) {
    closeToast();
    showErrorDialog('没整理出来', e);
  }
}

// —— 剧场模式 ——
const { bubble, combo, onPoke } = usePoke(
  () => character.value?.id ?? '',
  () => chatId.value,
);
const firstPoke = ref(true);
watch(combo, () => (firstPoke.value = false));
const logOpen = ref(false);
const autoOn = ref(false);
const voiceOn = ref(true);
/**
 * 剧场对话框里的那句：她最近一条说了话的回复。新回复还在想（正文还是空的）、回复失败、只发了图片 / 歌曲卡片时接着显示上一条说了话的，
 * 开始往外写字了就显示正在写的这条。聊天里没有她说过的话就空着，不拿角色卡的开场白顶替（那句不在聊天记录里）
 */
const stageText = computed(() => {
  const s = stream.value;
  const said = [...messages.value].reverse().find((m) => m.role === 'assistant' && (m.text.trim() || (m.id === s?.messageId && !s.thinking)));
  return said?.text ?? '';
});
/** 她在哪、那里的天气：顶栏、剧场的背景和时间条用 */
const { herWeatherText, loc: stageLoc, placeKnown, weather: stageWeather, mapLink, backdrop: stageBackdrop, rain: stageRain } = useHerPlace(character);
const weatherStore = useWeatherStore();
const timeChip = computed(() => [hhmm(Date.now()), stageWeather.value ? weatherStore.short(stageWeather.value) : ''].filter(Boolean).join(' · '));
</script>

<template>
  <div v-if="chat && character" class="page chat-page" :class="{ 'focus-look': focusLook && mode === 'im', 'talk-look': talkLook }" data-page="chat">
    <!-- IM 模式 -->
    <template v-if="mode === 'im'">
      <template v-if="focusLook">
        <!-- 立绘调试开着时这一截不当按钮（抓手在里面），点了不回去 -->
        <div v-if="app.figureTuning" class="peek">
          <StageView :character="character" :expression="expression" :day-outfit="stageOutfit" :backdrop="stageBackdrop" :location="stageLoc" :rain="stageRain" :face-frame="peekFace" spot="focus:chat" />
        </div>
        <button v-else type="button" class="peek" :aria-label="`回到${character.name}`" @click="goBack(backTo)">
          <StageView :character="character" :expression="expression" :day-outfit="stageOutfit" :backdrop="stageBackdrop" :location="stageLoc" :rain="stageRain" :face-frame="peekFace" />
        </button>
        <div class="peek-space" aria-hidden="true" />
      </template>
      <Wallpaper v-else-if="!talkLook" :background="wall" />
      <div :class="focusLook ? 'focus-sheet' : 'im-body'">
        <template v-if="focusLook">
          <Wallpaper :background="wall" />
          <div class="sheet-head" @pointerdown="grabDown" @pointerup="grabUp" @pointercancel="grab = null">
            <span class="grab" aria-hidden="true" />
            <div class="flex items-center gap-1">
              <button class="icon-btn" aria-label="收起" @click="goBack(backTo)"><span class="i-lucide-chevron-down text-[22px]" /></button>
              <div class="sheet-tabs" role="tablist" aria-label="怎么看这段对话">
                <button role="tab" aria-selected="true" class="on">对话</button>
                <span class="sep" aria-hidden="true" />
                <button role="tab" aria-selected="false" @click="setMode('stage')">剧场</button>
              </div>
              <RouterLink :to="`/call/${character.id}`" class="icon-btn" aria-label="语音通话"><span class="i-lucide-phone text-[19px]" /></RouterLink>
              <button class="icon-btn" aria-label="更多" @click="moreOpen = true"><span class="i-lucide-ellipsis text-[20px]" /></button>
            </div>
          </div>
        </template>
        <div v-else-if="talkLook" class="talk-top">
          <button type="button" class="talk-exit" role="switch" aria-checked="true" aria-label="对话专注（关掉退出）" title="退出对话专注" data-testid="talk-exit" @click="exitTalk">
            <span class="talk-switch" aria-hidden="true" />
          </button>
        </div>
        <PageHeader v-else fallback="/chats">
          <template #title>
            <RouterLink v-if="real" :to="`/me/characters/${character.id}`" class="real-title" :aria-label="`${chat.title} · 角色设定`">{{
              stream ? '对方正在输入…' : chat.title
            }}</RouterLink>
            <div v-else class="flex items-center gap-2.5 min-w-0">
              <RouterLink :to="`/me/characters/${character.id}`" class="shrink-0" aria-label="角色设定"><Avatar :character="character" :size="36" live status="online" /></RouterLink>
              <div class="min-w-0">
                <RouterLink :to="`/me/characters/${character.id}`" class="flex items-center gap-1.5 text-inherit no-underline">
                  <span class="font-600 text-[16px] truncate min-w-[2.2em]">{{ chat.title }}</span>
                  <span class="aff"><span class="i-lucide-heart" />{{ character.relationship.affection }}</span>
                </RouterLink>
                <span v-if="!placeKnown" class="where">
                  <span class="truncate">{{ stream ? '对方正在输入…' : character.status || '在线' }}{{ herWeatherText ? ` · ${herWeatherText}` : '' }}</span>
                </span>
                <RouterLink v-else :to="mapLink" class="where" :aria-label="`在地图上看${characterPronoun(character)}在哪`">
                  <span class="i-lucide-map-pin text-accent-ink shrink-0" />
                  <span class="truncate">{{ stageLoc.name }} · {{ stream ? '对方正在输入…' : character.status }}{{ herWeatherText ? ` · ${herWeatherText}` : '' }}</span>
                </RouterLink>
              </div>
            </div>
          </template>
          <template #right>
            <template v-if="!real">
              <RouterLink :to="`/call/${character.id}?video=1`" class="icon-btn" aria-label="视频通话"><span class="i-lucide-video text-[19px]" /></RouterLink>
              <RouterLink :to="`/call/${character.id}`" class="icon-btn" aria-label="语音通话"><span class="i-lucide-phone text-[19px]" /></RouterLink>
              <button class="icon-btn" aria-label="切换到剧场模式" @click="setMode('stage')"><span class="i-lucide-drama text-[20px]" /></button>
            </template>
            <button class="icon-btn" aria-label="更多" @click="moreOpen = true"><span class="i-lucide-ellipsis text-[20px]" /></button>
          </template>
        </PageHeader>

        <div ref="scroller" class="page-scroll" :class="{ 'chat-bg': !hasWall && !focusLook && !talkLook, 'talk-scroll': talkLook }" @click="toolsFor = null" @scroll.passive="onScroll">
          <div class="py-3">
            <button v-if="shownFrom > 0" type="button" class="earlier press" data-testid="show-earlier" @click.stop="showEarlier">
              <span class="i-lucide-history" />查看更早的消息（{{ shownFrom }}）
            </button>
            <button v-else-if="chatStore.earlierInDb[chatId] || syncState.older[chatId]" type="button" class="earlier press" data-testid="load-older" :disabled="loadingOlder" @click.stop="fetchOlder">
              <span :class="chatStore.earlierInDb[chatId] ? 'i-lucide-history' : 'i-lucide-cloud-download'" />{{ loadingOlder ? '正在读更早的消息…' : chatStore.earlierInDb[chatId] ? '加载更早的消息' : '从云端加载更早的消息' }}
            </button>
            <template v-for="r in rows" :key="r.id">
              <div v-if="r.kind === 'divider'" class="divider num" :class="{ 'on-wall': hasWall && !talkLook }">{{ timeLabel(r.ts) }}</div>
              <MessageItem
                v-else-if="byId.get(r.id)"
                :data-mid="r.id"
                :message="byId.get(r.id)!"
                :character="character"
                :is-last="r.id === messages.at(-1)?.id"
                :streaming="stream?.messageId === r.id"
                :thinking="!!stream?.thinking"
                :tools-open="toolsFor === r.id"
                :editing="editingId === r.id"
                :regex="displayRegex"
                :names="regexNames"
                :index="indexOf.get(r.id)"
                :last-index="messages.length - 1"
                :plain="talkLook"
                :cont="r.kind === 'msg' && r.cont"
                @toggle-tools="toggleTools(r.id)"
                @swipe="(d) => chatStore.swipe(chatId, r.id, d)"
                @regenerate="retry(r.id)"
                @edit="startEdit(r.id)"
                @copy="copyMessage"
                @delete="removeMessage(r.id)"
                @save-edit="(t) => saveEdit(r.id, t)"
                @cancel-edit="editingId = null"
                @choose="(t) => chatStore.send(chatId, t)"
                @open-music="openMusic"
                @open-image="openImage"
                @answer-date="(ok) => answerDate(r.id, ok)"
              />
            </template>
          </div>
        </div>
        <Composer :key="chatId" :busy="!!stream" :voice-busy="recognizing > 0" @send="onSend" @stop="chatStore.stop(chatId)" @voice="onVoice" @voice-error="(e) => showErrorDialog('录音失败', e)" @action="onAction" @sticker="(st) => chatStore.sendSticker(chatId, st)" />
      </div>
      <!-- 相册（可以多选）、系统相机：真的系统选择器，选完先预览再发 -->
      <input ref="albumInput" type="file" accept="image/*" multiple class="file-hidden" aria-hidden="true" tabindex="-1" data-testid="album-input" @change="onPhotoFiles" />
      <input ref="cameraInput" type="file" accept="image/*" capture="environment" class="file-hidden" aria-hidden="true" tabindex="-1" data-testid="camera-input" @change="onPhotoFiles" />
      <CameraSheet v-model:show="cameraOpen" @shot="onShot" @system-camera="openSystemCamera" @album="openAlbum" />
      <van-popup v-model:show="photoSheetOpen" position="bottom" round>
        <PhotoSendSheet
          :photos="picked"
          :max="MAX_PHOTOS"
          :vision-live="visionStatus.live"
          :vision-reason="visionStatus.live ? '' : visionStatus.reason"
          :her-name="character.name"
          @send="sendPicked"
          @remove="removePicked"
          @add="openAlbum"
          @camera="openCamera"
          @close="clearPicked"
        />
      </van-popup>
    </template>

    <!-- 剧场模式 -->
    <StageView v-else :character="character" :expression="expression" :day-outfit="stageOutfit" :backdrop="stageBackdrop" :location="stageLoc" :rain="stageRain" :layout="stageLayout" spot="chat" pokeable @poke="onPoke">
      <div class="stage-top">
        <button v-if="!splitRoot" class="chip-btn" aria-label="返回" @click="goBack(backTo)"><span class="i-lucide-chevron-left text-[20px]" /></button>
        <RouterLink v-if="placeKnown" :to="mapLink" class="chip-btn loc-chip !px-3 num"
          ><span class="i-lucide-map-pin shrink-0" /><span class="truncate">{{ stageLoc.name }} · {{ timeChip }}</span></RouterLink
        >
        <span v-else class="chip-btn loc-chip !px-3 num"><span class="truncate">{{ timeChip }}</span></span>
        <span class="chip-btn aff-chip shrink-0 !px-3"><span class="i-lucide-heart text-accent" />{{ character.relationship.affection }}</span>
        <span class="flex-1" />
        <button class="chip-btn" aria-label="切换到聊天模式" @click="setMode('im')"><span class="i-lucide-message-circle text-[19px]" /></button>
        <RouterLink :to="`/call/${character.id}?video=1`" class="chip-btn" aria-label="视频通话"><span class="i-lucide-video text-[18px]" /></RouterLink>
        <RouterLink :to="`/call/${character.id}`" class="chip-btn" aria-label="语音通话"><span class="i-lucide-phone text-[18px]" /></RouterLink>
      </div>
      <div v-if="firstPoke" class="hint">点{{ characterPronoun(character) }}的头、脸、肩膀试试 · 长按是摸头</div>
      <Transition name="pop">
        <div v-if="bubble" :key="bubble.id" class="poke-bubble">{{ bubble.text }}</div>
      </Transition>
      <div v-if="combo > 1" class="combo num">连击 ×{{ combo }}</div>
      <DialogBox
        :name="character.name"
        :character="character"
        :text="stageText"
        :streaming="!!stream"
        :thinking="!!stream?.thinking"
        :choices="lastAi?.meta.choices ?? []"
        :error="!stream && lastAi?.meta.error ? (lastAi.meta.errorDetail ?? lastAi.meta.error) : ''"
        :voice-on="voiceOn"
        :auto-on="autoOn"
        @reply="(t) => chatStore.send(chatId, t)"
        @choose="(t) => chatStore.send(chatId, t)"
        @log="logOpen = true"
        @toggle-voice="voiceOn = !voiceOn"
        @toggle-auto="autoOn = !autoOn"
      />
    </StageView>

    <van-action-sheet v-model:show="moreOpen" :actions="moreActions" cancel-text="取消" close-on-click-action @select="onMore" />

    <van-popup v-model:show="wallOpen" position="bottom" round :style="{ maxHeight: '86%' }">
      <div class="sheet">
        <div class="sheet-title mb-3">聊天背景 · {{ character.name }}</div>
        <BackgroundEditor :scope="chatId" />
      </div>
    </van-popup>

    <van-popup v-model:show="presetOpen" position="bottom" round :style="{ maxHeight: '80%' }">
      <div class="sheet" data-testid="preset-sheet">
        <div class="sheet-title">对话预设 · {{ character.name }}</div>
        <p class="text-[12.5px] text-ink-3 mt-1 mb-3 leading-relaxed">
          聊天（气泡、剧场模式）用这套，下一条回复起生效，聊天记录不变。功能、主动消息、番外、总结、配图的预设在
          <RouterLink to="/me/presets" class="text-accent-ink" @click="presetOpen = false">我的 → 预设</RouterLink> 里选。
        </p>
        <PresetPicker :model-value="preset?.id" category="chat" @update:model-value="pickPreset" @edit="presetOpen = false" />
        <RouterLink to="/import" class="import-link" @click="presetOpen = false"><span class="i-lucide-file-down" />导入预设（SillyTavern 预设或预设文件）</RouterLink>
      </div>
    </van-popup>

    <van-popup v-model:show="summaryOpen" position="bottom" round :style="{ maxHeight: '80%' }">
      <div v-if="summaryResult" class="sheet" data-testid="summary-sheet">
        <div class="sheet-title">整理好了 · {{ summaryResult.covered }} 条 · {{ summaryResult.slices }} 个故事片段</div>
        <p class="story">{{ summaryResult.text }}</p>
        <div v-if="summaryResult.memories.length" class="text-[13px] text-ink-2 leading-relaxed">
          <div class="font-600 mb-1">{{ character.pronoun }}记下了：</div>
          <div v-for="m in summaryResult.memories" :key="m">· {{ m }}</div>
        </div>
        <div class="text-[11.5px] text-ink-3 mt-3">
          预设「{{ summaryResult.presetName }}」· {{ summaryResult.model }}{{ summaryResult.affectionDelta ? ` · 好感 ${summaryResult.affectionDelta > 0 ? '+' : ''}${summaryResult.affectionDelta}` : '' }} · 摘要进了提示词里的"过往摘要"
        </div>
      </div>
    </van-popup>

    <van-popup v-model:show="logOpen" position="bottom" round :style="{ maxHeight: '72%' }">
      <div class="p-4">
        <div class="text-[15px] font-600 mb-2">对话记录</div>
        <div v-for="m in messages.slice(-12)" :key="m.id" class="py-2 text-[14px] leading-relaxed border-b border-line">
          <span class="font-600" :class="m.role === 'user' ? 'text-ink-2' : 'text-accent-ink'">{{ m.role === 'user' ? '我' : m.role === 'narrator' ? '旁白' : character.name }}：</span>
          {{ m.text || '［卡片］' }}
        </div>
      </div>
    </van-popup>

    <van-popup v-model:show="noteOpen" position="bottom" round :style="{ maxHeight: '92%' }">
      <NoteSheet v-if="noteOpen" @save="onNote" @close="noteOpen = false" />
    </van-popup>

    <van-popup v-model:show="drawOpen" position="bottom" round :style="{ maxHeight: '90%' }">
      <DrawSheet v-if="drawOpen" :character="character" @draw="onDraw" @close="drawOpen = false" />
    </van-popup>

    <MessageImageViewer v-model:show="imageOpen" :part="imagePart" :character="character" :chat-id="chatId" />
  </div>
  <div v-else class="page items-center justify-center text-ink-3" data-page="chat-missing">找不到这个聊天</div>
</template>

<style scoped>
/* 背景图层（Wallpaper，z-index -1）只在这一页里垫在底下 */
.chat-page {
  isolation: isolate;
}
.im-body {
  display: contents;
}
/* —— 聚焦主题：上面露出她，下面是拉上来的对话卡片 —— */
.focus-look {
  --peek: calc(var(--safe-top) + max(150px, 25%));
  background: #000;
}
.peek {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: calc(var(--peek) + 30px);
  padding: 0;
  border: 0;
  background: none;
  animation: peek-in 0.4s var(--ease) both;
}
.peek-space {
  flex: 0 0 var(--peek);
}
.focus-sheet {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  isolation: isolate;
  border-radius: 26px 26px 0 0;
  border-top: 1px solid var(--glass-line);
  background: var(--glass-strong);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  box-shadow: 0 -12px 30px rgba(0, 0, 0, 0.28);
  animation: sheet-rise 0.36s var(--ease) both;
}
.sheet-head {
  flex-shrink: 0;
  padding: 7px 6px 2px;
  border-bottom: 1px solid var(--glass-line);
  touch-action: none;
}
.grab {
  display: block;
  width: 38px;
  height: 4px;
  margin: 0 auto 2px;
  border-radius: 2px;
  background: var(--ink-3);
  opacity: 0.55;
}
.sheet-tabs {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
}
.sheet-tabs button {
  position: relative;
  padding: 8px 2px;
  color: var(--ink-3);
  font-size: 15px;
}
.sheet-tabs button.on {
  color: var(--ink);
  font-weight: 650;
}
.sheet-tabs button.on::after {
  content: '';
  position: absolute;
  left: 15%;
  right: 15%;
  bottom: 2px;
  height: 2.5px;
  border-radius: 2px;
  background: var(--accent);
}
.sheet-tabs .sep {
  width: 1px;
  height: 14px;
  background: var(--glass-line);
}
@keyframes sheet-rise {
  from {
    transform: translateY(36%);
    opacity: 0.4;
  }
}
@keyframes peek-in {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .focus-sheet,
  .peek {
    animation: none;
  }
}
/*
 * —— 对话专注：没有顶栏，只有最上面一条渐隐的底（盖住状态栏，消息从下面滑过去）和右上角的小开关 ——
 * 开关平时很淡，看着像一个开着的小拨动开关，点一下退出
 */
.talk-top {
  position: absolute;
  z-index: 20;
  top: 0;
  left: 0;
  right: 0;
  height: calc(var(--safe-top) + 30px);
  background: linear-gradient(to bottom, var(--bg) calc(var(--safe-top) + 10px), transparent);
  pointer-events: none;
}
.talk-exit {
  position: absolute;
  top: var(--safe-top);
  right: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 30px;
  opacity: 0.32;
  pointer-events: auto;
  transition: opacity 0.2s;
}
.talk-exit:active {
  opacity: 0.7;
}
.talk-switch {
  position: relative;
  width: 20px;
  height: 11px;
  border-radius: 99px;
  background: var(--ink-3);
}
.talk-switch::after {
  content: '';
  position: absolute;
  top: 2px;
  right: 2px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--bg);
}
.talk-scroll {
  padding-top: calc(var(--safe-top) + 22px);
}
/* 时间条：一行淡淡的小字，不带底 */
.chat-page.talk-look .divider {
  margin: 14px auto 6px;
  padding: 0;
  background: none;
  font-family: inherit;
  font-size: 12px;
  color: var(--ink-3);
  opacity: 0.8;
}
.chat-page.talk-look .earlier {
  background: none;
  color: var(--ink-3);
}
/* 相册、系统相机的文件框：看不见，但能用 .click() 打开（iPhone 上 display: none 的有时打不开） */
.file-hidden {
  position: fixed;
  left: -9999px;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.chat-bg {
  background:
    radial-gradient(120% 60% at 50% -10%, var(--accent-soft), transparent 60%),
    var(--bg);
}
.story {
  margin: 12px 0 10px;
  font-size: 14.5px;
  line-height: 1.8;
  white-space: pre-wrap;
}
.import-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 44px;
  margin-top: 10px;
  border-radius: 14px;
  border: 1.5px dashed var(--border);
  color: var(--ink-2);
  font-size: 13.5px;
  text-decoration: none;
}
.flash {
  animation: flash 1.6s ease-out;
  border-radius: 14px;
}
@keyframes flash {
  0%,
  40% {
    background: var(--accent-soft);
  }
  100% {
    background: transparent;
  }
}
.earlier {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 2px auto 8px;
  padding: 5px 12px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 12.5px;
}
.divider {
  margin: 10px auto 6px;
  width: fit-content;
  padding: 2px 10px;
  border-radius: 99px;
  font-size: 11.5px;
  color: var(--ink-3);
  background: var(--panel);
}
/* 真实风格：时间条是一行灰字，不带底；有背景图时垫一块半透明的深色，字才看得清 */
.real-style .divider {
  margin: 14px auto 8px;
  padding: 0;
  border-radius: 4px;
  background: none;
  font-family: var(--font-sans);
  font-size: 12.5px;
  color: var(--ink-3);
}
.real-style .divider.on-wall {
  padding: 2px 7px;
  background: rgba(0, 0, 0, 0.32);
  color: rgba(255, 255, 255, 0.86);
}
.real-style .chat-bg {
  background: var(--bg);
}
.real-style .earlier {
  border-radius: 4px;
  background: none;
  color: var(--ink-3);
}
.real-title {
  display: block;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  color: inherit;
  font-size: 17px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.where {
  display: flex;
  align-items: center;
  gap: 3px;
  min-width: 0;
  font-size: 11.5px;
  color: var(--ink-3);
  text-decoration: none;
}
/* 窄屏 + 大字体时先让好感度让位（缩到看不见），再截名字 */
.aff {
  display: inline-flex;
  flex-shrink: 100;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow: hidden;
  height: 18px;
  padding: 0 6px;
  border-radius: 99px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 11px;
  font-weight: 600;
}
.stage-top {
  position: absolute;
  z-index: 10;
  top: calc(var(--safe-top) + 10px);
  left: 10px;
  right: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.chip-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 38px;
  height: 38px;
  padding: 0 8px;
  border-radius: 99px;
  background: var(--glass);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  font-size: 13px;
  white-space: nowrap;
  text-decoration: none;
}
.loc-chip {
  min-width: 0;
}
/* 窄屏时剧场顶栏把位置让给"她在哪"，好感度在聊天模式的顶栏里还能看到 */
@media (max-width: 360px) {
  .aff-chip {
    display: none;
  }
}
.hint {
  position: absolute;
  z-index: 5;
  top: calc(var(--safe-top) + 62px);
  left: 50%;
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: 99px;
  background: var(--glass);
  color: var(--ink-2);
  font-size: 12.5px;
  white-space: nowrap;
}
.poke-bubble {
  position: absolute;
  z-index: 6;
  top: 20%;
  left: 50%;
  transform: translateX(-50%);
  max-width: 72%;
  padding: 9px 14px;
  border-radius: 18px;
  background: var(--glass-strong);
  border: 1px solid var(--accent-line);
  box-shadow: var(--shadow-sm);
  font-size: 15px;
  text-align: center;
}
.combo {
  position: absolute;
  z-index: 6;
  top: calc(20% - 34px);
  right: 14%;
  color: var(--accent-ink);
  font-weight: 700;
  font-size: 15px;
  transform: rotate(-8deg);
}
.pop-enter-active {
  transition:
    transform 0.25s var(--ease),
    opacity 0.25s;
}
.pop-leave-active {
  transition: opacity 0.3s;
}
.pop-enter-from {
  opacity: 0;
  transform: translate(-50%, 8px) scale(0.92);
}
.pop-leave-to {
  opacity: 0;
}
</style>
