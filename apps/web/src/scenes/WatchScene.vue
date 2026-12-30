<script setup lang="ts">
import { cueIndexAt, expressionField, mediaClock, parseSubtitles, type MessagePart, type SubtitleCue, type VideoHit } from '@app/shared';
import { showToast } from 'vant';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Avatar from '@/components/common/Avatar.vue';
import BiliBrowser from '@/components/scene/watch/BiliBrowser.vue';
import FlyingDanmaku from '@/components/scene/FlyingDanmaku.vue';
import SceneShell from '@/components/scene/SceneShell.vue';
import { useBiliEmbed } from '@/composables/useBiliEmbed';
import { useBiliParts } from '@/composables/useBiliParts';
import { useFrameTap } from '@/composables/useFrameTap';
import { isHandheld, useTheater } from '@/composables/useTheater';
import { platform } from '@/pwa';
import { personaOf } from '@/services/prompt';
import { deskTask, studyOwed } from '@/services/studyBlock';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import LineMenu from '@/components/scene/LineMenu.vue';
import { useChatStore, type Rewriter } from '@/stores/chat';
import { uid } from '@/utils/id';
import { readTextFile } from '@/utils/text';
import { fetchYouTubeMeta, parseVideoLink, PLATFORM_LABEL, trackYouTube, youTubeErrorText, type YouTubeInfo } from '@/utils/videoLink';

/**
 * 一起观影（设计文档 §9.9）。AI 不直接看视频，看法有三种：
 * - 在这里放本地视频：视频不上传，时间读播放器的；
 * - 逛 B 站（移植自 siios 的 Bilibili App，排第一个、默认打开）：每小时更新的推荐 / 番剧 / 热门 / 游戏片单、搜索和收藏夹，
 *   点一个就直接放（不再经过填片名的那一页）；看的时候"返回 B 站"回到片单接着挑，原来翻到哪还在哪，
 *   一起看了多久、她说过的话留到"看完了"一起散场；
 * - 贴链接（参考 siios 的 co-watch）：B 站 / YouTube 用官方嵌入播放器，视频文件链接用 App 自己的播放器。
 *   YouTube 和视频文件读得到播放时间；B 站的嵌入播放器读不到：点开就自动播、自动计时，
 *   点一下播放器（暂停了、放完了的时候）也会接着计时（composables/useFrameTap.ts），不用手动点"开始计时"；
 *   分 P 的视频能换 P（连着 Hub 时列出每一 P 的标题和时长，composables/useBiliParts.ts），放到这一 P 的时长就停下等你点下一 P。
 *   有字幕文件就照字幕走；没有时她只知道片名、作者、简介和播到哪了，按话量隔一会儿随口说一句，不编剧情；
 * - 在别处看（电视、电影院、别的 App）：只用字幕文件，听到哪句点哪句对时，也能手动前后调。
 * 有字幕时：字幕按片内时间排好，她读的是接下来一段的字幕，提前批量写好要说的话，每句挂在一条字幕上，播到那一条才出现
 * （出现时存进聊天）。拖进度条就作废重写，晚到 3 秒以上的不出。
 * 你发弹幕她马上回；暂停时可以多聊两句；电影院模式下她不出声，散场后一次翻看她写在"票根背面"的话。
 * 手机、平板上（电脑不会）开始一起看就进"放映厅"：横屏、铺满整个屏幕，她的话从画面上飘过去（composables/useTheater.ts）；
 * 进不了系统全屏的（iPhone 的浏览器）就是一个没有内边距、铺满屏幕的框，屏幕竖着时里面转成横的。
 * 她说的话都来自「一起观影」的 API（"一起观影"功能预设 + 这一次的输入）；没接通时写明原因，不出演示台词。
 */
type Phase = 'pick' | 'watching' | 'ended';
type Source = 'local' | 'link' | 'elsewhere' | 'bili';
type Talk = 'quiet' | 'normal' | 'chatty';
const TALK: Record<Talk, { label: string; hint: string }> = {
  quiet: { label: '安静', hint: '这一段最多 1 句' },
  normal: { label: '适中', hint: '这一段 0–2 句' },
  chatty: { label: '话痨', hint: '这一段 2–4 句' },
};
/** 没有字幕时（贴的链接）她最多隔多久说一句（按一起看了的秒数）；知道片长时按片长分，短视频说得勤一点 */
const CHATTER_EVERY: Record<Talk, number> = { quiet: 180, normal: 90, chatty: 45 };
/** 知道片长时，一部片大概说几句（1 分钟的视频：适中 4 句，每 12 秒左右一句） */
const CHATTER_COUNT: Record<Talk, number> = { quiet: 2, normal: 4, chatty: 7 };
/** 一批写多长（秒）、提前多久写下一批、晚到多久就不出 */
const WINDOW = 240;
const AHEAD = 60;
const LATE = 3;
const VIDEO_EXT = /\.(mp4|m4v|mkv|webm|mov|ogv)$/i;
const SUB_EXT = /\.(srt|vtt|ass|ssa)$/i;

const app = useAppStore();
const chars = useCharacterStore();
const chat = useChatStore();
const route = useRoute();
const router = useRouter();
const her = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]!);
const chatId = computed(() => chat.chatOfCharacter(her.value.id)?.id ?? '');
const userName = computed(() => personaOf(chat.chatById(chatId.value)).name);

// —— 选片 ——
const phase = ref<Phase>('pick');
const source = ref<Source>('bili');
const title = ref('');
const videoUrl = ref('');
const videoName = ref('');
const videoError = ref('');
const subName = ref('');
const cues = ref<SubtitleCue[]>([]);
const subError = ref('');
const talk = ref<Talk>('normal');
const cinema = ref(false);
const notConnected = ref('');

// —— 贴链接 ——
const linkText = ref('');
const author = ref('');
const notes = ref('');
const parsed = computed(() => parseVideoLink(linkText.value, typeof location === 'undefined' ? undefined : location.origin));
const link = computed(() => (parsed.value?.ok ? parsed.value.link : null));
const canPlayHls = typeof document !== 'undefined' && !!document.createElement('video').canPlayType('application/vnd.apple.mpegurl');
const linkProblem = computed(() => {
  const p = parsed.value;
  if (!p) return '';
  if (!p.ok) return p.reason;
  if (p.link.hls && !canPlayHls) return '这个浏览器不能直接放 m3u8（iPhone / Mac 的 Safari 可以），换一个 .mp4 之类的链接试试';
  return '';
});
/** 分享文字里带的标题、YouTube 的标题和频道：片名没填时顺手填上 */
let metaFor = '';
watch(link, async (l) => {
  if (!l) return;
  if (l.title && !title.value.trim()) title.value = l.title;
  if (l.platform !== 'youtube' || metaFor === l.watchUrl) return;
  metaFor = l.watchUrl;
  const meta = await fetchYouTubeMeta(l.watchUrl);
  if (metaFor !== l.watchUrl) return;
  if (meta.title && !title.value.trim()) title.value = meta.title;
  if (meta.author) author.value = meta.author;
});
/** 嵌入播放器的地址：贴的 B 站链接没带 aid + cid 时请 Hub 查了补上（composables/useBiliEmbed.ts） */
const embedSrc = useBiliEmbed(link);
function defaultTitle(): string {
  const l = link.value;
  if (!l) return '';
  if (l.platform === 'bilibili') return `B 站视频 ${l.id}`;
  if (l.platform === 'youtube') return 'YouTube 视频';
  return l.title || '视频';
}
// 从别处带着链接进来（装成 App 后在 B 站 / YouTube 里"分享"到这里，或者 ?link=）
if (typeof route.query.link === 'string' && route.query.link.trim()) {
  source.value = 'link';
  linkText.value = route.query.link;
  if (typeof route.query.title === 'string' && route.query.title.trim()) title.value = route.query.title.trim().slice(0, 80);
}
// 逛 B 站：?q= 带着关键词进来（聊天里看片邀请的"在片单里挑"）就先搜它
const biliQuery = typeof route.query.q === 'string' ? route.query.q.trim().slice(0, 60) : '';
if (biliQuery && !linkText.value) source.value = 'bili';
/** 逛 B 站时翻到哪了（面板滚动的位置）：返回 B 站时回到这里 */
const pickEl = ref<HTMLElement | null>(null);
let pickScroll = 0;
const panelOf = () => pickEl.value?.closest<HTMLElement>('.panel') ?? null;
/** 在 B 站片单里点了一个：直接放，片名、UP 主用这个视频的，不再经过填片名的那一页 */
function onBiliPick(v: VideoHit) {
  pickScroll = panelOf()?.scrollTop ?? 0;
  linkText.value = v.url;
  title.value = v.title.slice(0, 80);
  titleGuessed = false;
  author.value = v.author;
  notes.value = '';
  // 字幕是给别的片选的，对不上这一个
  cues.value = [];
  subName.value = '';
  subError.value = '';
  knownParts.value = v.pages ?? 0;
  hitSeconds = seconds(v.duration);
  source.value = 'link';
  // 同步调用：手机上进放映厅（系统全屏）要在这次点击里
  void start();
}
/** "12:34" / "1:02:03" → 秒 */
function seconds(text: string): number {
  const n = text.split(':').map(Number);
  return n.length > 1 && n.every((x) => Number.isFinite(x)) ? n.reduce((a, x) => a * 60 + x, 0) : 0;
}

const stem = (name: string) => name.replace(/\.[^.]+$/, '');
async function onPick(e: Event) {
  const files = [...((e.target as HTMLInputElement).files ?? [])];
  (e.target as HTMLInputElement).value = '';
  const video = files.find((f) => f.type.startsWith('video/') || VIDEO_EXT.test(f.name));
  const subs = files.filter((f) => SUB_EXT.test(f.name));
  if (video && source.value === 'local') {
    if (videoUrl.value) URL.revokeObjectURL(videoUrl.value);
    videoUrl.value = URL.createObjectURL(video);
    videoName.value = video.name;
    videoError.value = '';
    if (!title.value) title.value = stem(video.name);
  }
  // 几个字幕文件时，先用和视频同名的
  const sub = subs.find((s) => videoName.value && stem(s.name).startsWith(stem(videoName.value))) ?? subs[0];
  if (sub) {
    const list = parseSubtitles(await readTextFile(sub), sub.name);
    subName.value = sub.name;
    cues.value = list;
    subError.value = list.length ? '' : `${sub.name} 里没读出字幕`;
    if (!title.value) title.value = stem(sub.name);
  }
}
const canStart = computed(() => {
  if (source.value === 'bili') return false;
  if (source.value === 'link') return !!link.value && !linkProblem.value;
  return !!cues.value.length && !!title.value.trim() && (source.value === 'elsewhere' || (!!videoUrl.value && !videoError.value));
});

// —— 片内时钟 ——
/**
 * 时间从哪来：video 读播放器（本地视频、视频文件链接）；youtube 读 YouTube 播放器发来的进度；
 * manual 自己计时（在别处看、B 站，或者读不到 YouTube 的进度时）
 */
const ytHeard = ref(false);
/** 片长（秒）：YouTube 播放器报的，或者视频文件的；B 站读不到 */
const videoDuration = ref(0);
/** YouTube 播放器说放不了（作者不允许嵌入、视频不存在……） */
const ytError = ref('');
const ytGaveUp = ref(false);
const clockKind = computed<'video' | 'youtube' | 'manual'>(() => {
  if (source.value === 'local') return 'video';
  if (source.value === 'link') {
    const p = link.value?.platform;
    if (p === 'direct') return 'video';
    if (p === 'youtube' && !ytGaveUp.value) return 'youtube';
  }
  return 'manual';
});
/** B 站的视频（逛 B 站点的、贴的 B 站链接）：嵌入播放器读不到进度，点开就自动计时 */
const isBili = computed(() => source.value === 'link' && link.value?.platform === 'bilibili');
const videoSrc = computed(() => (source.value === 'link' ? (link.value?.src ?? '') : videoUrl.value));
const videoEl = ref<HTMLVideoElement | null>(null);
const frameEl = ref<HTMLIFrameElement | null>(null);
const t = ref(0);
const playing = ref(false);
let baseSec = 0;
let startedAt = 0;
let watchedSec = 0;
let watchStartAt = 0;
let loop: ReturnType<typeof setInterval> | undefined;
let lastLoopAt = 0;
let ytTime = 0;
let ytAt = 0;
let yt: ReturnType<typeof trackYouTube> | null = null;

function clockNow(): number {
  if (clockKind.value === 'video') return videoEl.value?.currentTime ?? 0;
  if (clockKind.value === 'youtube') return playing.value ? ytTime + (Date.now() - ytAt) / 1000 : ytTime;
  return playing.value ? baseSec + (Date.now() - startedAt) / 1000 : baseSec;
}
function startLoop() {
  clearInterval(loop);
  lastLoopAt = Date.now();
  loop = setInterval(() => {
    const now = Date.now();
    if (playing.value) watchedSec += (now - lastLoopAt) / 1000;
    lastLoopAt = now;
    t.value = clockNow();
    // YouTube 播放器十秒都没回音：多半被拦了（广告拦截、内容不让嵌入），改成自己计时
    if (clockKind.value === 'youtube' && !ytHeard.value && now - watchStartAt > 10_000) {
      ytGaveUp.value = true;
      baseSec = 0;
      startedAt = now;
      playing.value = false;
    }
    // B 站：算着放到这一 P 的时长了就停下，等你点下一 P（不自己换：你可能在播放器里暂停过，算的时间比实际快）
    if (isBili.value && playing.value && videoDuration.value > 0 && clockNow() >= videoDuration.value + 2) {
      baseSec = videoDuration.value;
      playing.value = false;
      t.value = baseSec;
      if (inTheater.value) pokeBar();
    }
    planAhead();
    fire();
    maybeChatter();
  }, 250);
}
function onYouTube(info: YouTubeInfo) {
  ytHeard.value = true;
  if (info.error !== undefined) {
    // 放不了：说清楚，改成自己计时（可以去 YouTube 看，回来点"开始计时"，她照样陪你看）
    ytError.value = youTubeErrorText(info.error);
    ytGaveUp.value = true;
    playing.value = false;
    // 放映厅里看不到原因：出来，面板上写着为什么、可以去 YouTube 看
    exitTheater();
    return;
  }
  if (info.title && !title.value.trim()) title.value = info.title;
  if (info.author && !author.value) author.value = info.author;
  if (info.duration && info.duration > 0) videoDuration.value = info.duration;
  if (typeof info.state === 'number') {
    const now = clockNow();
    ytTime = now;
    ytAt = Date.now();
    // 1 在播，3 缓冲（缓冲时时间不走，但很快会接着播）
    playing.value = info.state === 1;
  }
  if (typeof info.time === 'number') {
    const before = ytTime;
    const jumped = ytAt > 0 && Math.abs(info.time - clockNow()) > 2.5;
    // 有的播放器不报状态、只报时间：时间在往前走就是在播
    if (info.state === undefined && !playing.value && ytAt > 0 && info.time > before + 0.2 && !jumped) playing.value = true;
    ytTime = info.time;
    ytAt = Date.now();
    if (jumped) onSeek();
  }
}
function playPause() {
  if (clockKind.value === 'video') {
    const v = videoEl.value;
    if (v) void (v.paused ? v.play() : v.pause());
    return;
  }
  if (playing.value) {
    baseSec = clockNow();
    playing.value = false;
  } else {
    startedAt = Date.now();
    playing.value = true;
  }
}
// —— B 站自动计时 ——
/** iPhone 不让嵌入的播放器有声音地自动播，要你点一下播放器才开始 */
const ios = platform() === 'ios';
/** 播放器（重新）加载好的时间；加载好以后点过播放器没有 */
let frameLoadedAt = 0;
let tapped = false;
/** B 站：从 sec 秒开始放，马上开始计时（嵌入播放器带 autoplay=1 自己会播） */
function autoClock(sec: number) {
  tapped = false;
  frameLoadedAt = Date.now();
  baseSec = Math.max(0, sec);
  startedAt = Date.now();
  playing.value = true;
  t.value = baseSec;
  onSeek();
}
/** 播放器加载好（开始、换 P、补上 cid 重新加载）就是从头放：从这一刻重新计时 */
function onFrameLoad() {
  if (phase.value === 'watching' && isBili.value) autoClock(link.value?.start ?? 0);
}
/** 这一 P 算着已经放完了 */
const atEnd = computed(() => isBili.value && !playing.value && videoDuration.value > 0 && t.value >= videoDuration.value - 0.5);
/** 点了一下 B 站播放器：没在计时就接着计时（放完了再点多半是重播，从头算）；iPhone 上开始后不久点的那一下才是真的开始播，从这一刻重新计时 */
useFrameTap(frameEl, () => {
  if (phase.value !== 'watching' || !isBili.value) return;
  const now = Date.now();
  if (!playing.value) {
    if (atEnd.value) {
      baseSec = 0;
      onSeek();
    }
    startedAt = now;
    playing.value = true;
  } else if (ios && !tapped && now - frameLoadedAt < 15_000) {
    baseSec = link.value?.start ?? 0;
    startedAt = now;
    onSeek();
  }
  tapped = true;
});
/** 手机切到别的 App、锁屏：播放器也停了，计时跟着停；回来点一下播放器接着计时 */
function onVisibility() {
  if (document.visibilityState !== 'hidden' || !handheld || phase.value !== 'watching' || !isBili.value || !playing.value) return;
  baseSec = clockNow();
  playing.value = false;
}
document.addEventListener('visibilitychange', onVisibility);

// —— 分 P ——
const { info: biliInfo, note: partsNote } = useBiliParts(link);
/** 片单、收藏夹给的 P 数（查不到每一 P 时用） */
const knownParts = ref(0);
/** 片单、收藏夹给的时长（秒）：不知道每一 P 多长时，单 P 的视频用它 */
let hitSeconds = 0;
/** 片名是"B 站视频 BV…"这样凑的：查到视频标题时换掉 */
let titleGuessed = false;
const page = computed(() => link.value?.page ?? 1);
const partCount = computed(() => biliInfo.value?.pages.length || knownParts.value);
/** 每一 P：查到了有标题和时长，只知道 P 数时只有编号 */
const partList = computed(() => biliInfo.value?.pages ?? Array.from({ length: knownParts.value }, (_, i) => ({ page: i + 1, part: '', duration: 0, cid: 0 })));
const curPart = computed(() => biliInfo.value?.pages.find((p) => p.page === page.value) ?? null);
/** 不知道有几 P（没连 Hub、搜索结果）：换 P 只能一 P 一 P 地试 */
const partsUnknown = computed(() => isBili.value && !partCount.value);
const hasNextPart = computed(() => isBili.value && (partsUnknown.value || page.value < partCount.value));
/** 片名后面带上第几 P（分 P 的视频） */
const shownTitle = computed(() => (isBili.value && (partCount.value > 1 || page.value > 1) ? `${title.value} · P${page.value}` : title.value));
watch(biliInfo, (v) => {
  if (!v) return;
  if (v.title && (!title.value.trim() || titleGuessed)) {
    title.value = v.title.slice(0, 80);
    titleGuessed = false;
  }
  if (v.author && !author.value) author.value = v.author;
});
// 片长：查到的这一 P 的时长；不知道时单 P 的视频用片单给的
watch([curPart, isBili, partCount], () => {
  if (isBili.value) videoDuration.value = curPart.value?.duration || (page.value === 1 && partCount.value <= 1 ? hitSeconds : 0);
});
const partsEl = ref<HTMLElement | null>(null);
/** 换到第 n P：换播放器地址（查到了 cid 就带上，iOS 上靠它放），从头计时；她说过的话、前情提要留着（还是这一部） */
async function goPart(n: number) {
  const l = link.value;
  if (!l || l.platform !== 'bilibili' || !l.id || n < 1 || n === page.value || (partCount.value && n > partCount.value)) return;
  const p = biliInfo.value?.pages.find((x) => x.page === n);
  const aid = biliInfo.value?.aid;
  linkText.value = `https://www.bilibili.com/video/${l.id}?p=${n}${aid && p ? `&aid=${aid}&cid=${p.cid}` : ''}`;
  autoClock(0);
  pokeBar();
  await nextTick();
  partsEl.value?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

/** 自己计时时：把时钟拨到某一秒（点字幕对时、前后调） */
function setClock(sec: number) {
  baseSec = Math.max(0, sec);
  startedAt = Date.now();
  t.value = baseSec;
  onSeek();
}
const curIndex = computed(() => cueIndexAt(cues.value, t.value));
const curCue = computed(() => {
  const c = cues.value[curIndex.value];
  return c && t.value <= c.end + 0.5 ? c : null;
});
/** 对时用：接下来几句 */
const upcoming = computed(() => cues.value.slice(Math.max(0, curIndex.value - 1), Math.max(0, curIndex.value - 1) + 6).map((c, i) => ({ c, i: Math.max(0, curIndex.value - 1) + i })));

// —— 她的弹幕（有字幕时）：提前一批一批写好，挂在字幕上 ——
interface Reaction {
  at: number;
  cue: number;
  text: string;
  expr?: string;
  done: boolean;
}
let reactions: Reaction[] = [];
const requested = new Set<number>();
let generation = 0;
let summary = '';
/** 她说过的话：herSaid 是这一个视频的（写进给她的输入），allSaid 是这一场的（散场、票根背面用） */
const herSaid: string[] = [];
const allSaid: string[] = [];
/** allSaid 里每一句是聊天里的哪条：编辑、重做、删除了，票根背面跟着变 */
const saidIds: string[] = [];
function said(text: string, messageId: string) {
  herSaid.push(text);
  allSaid.push(text);
  saidIds.push(messageId);
}
const lastCueEnd = computed(() => cues.value.at(-1)?.end ?? 0);

function planAhead() {
  if (phase.value !== 'watching' || !cues.value.length || notConnected.value) return;
  const k = Math.floor(t.value / WINDOW);
  void requestWindow(k);
  if (t.value > (k + 1) * WINDOW - AHEAD) void requestWindow(k + 1);
}

function parseBatch(valid: Set<number>) {
  return (v: unknown): { reactions: { cue: number; text: string; expr?: string }[]; summary: string } | null => {
    if (!v || typeof v !== 'object') return null;
    const o = v as { reactions?: unknown; summary?: unknown };
    if (!Array.isArray(o.reactions)) return null;
    const list = o.reactions
      .map((x) => x as { cue?: unknown; text?: unknown; expr?: unknown })
      .filter((x) => valid.has(Number(x.cue)) && typeof x.text === 'string' && x.text.trim())
      .map((x) => ({ cue: Number(x.cue), text: String(x.text).trim().slice(0, 60), ...expressionField(x.expr, her.value.portraits) }));
    return { reactions: list, summary: typeof o.summary === 'string' ? o.summary.trim().slice(0, 600) : '' };
  };
}

/** 贴链接时片子的信息（给她看的那几行） */
function linkLines(): string[] {
  const l = link.value;
  if (source.value !== 'link' || !l) return [];
  const part = curPart.value;
  return [
    l.platform === 'direct' ? '平台：视频文件链接' : `平台：${PLATFORM_LABEL[l.platform]}（${l.watchUrl}）`,
    author.value ? `作者 / 频道：${author.value}` : '',
    isBili.value && (partCount.value > 1 || page.value > 1) ? `分 P：现在看第 ${page.value} P${part?.part ? `「${part.part}」` : ''}${partCount.value ? `（一共 ${partCount.value} P）` : ''}` : '',
    notes.value.trim() ? `${userName.value}贴的内容（简介 / 字幕 / 重点）：\n${notes.value.trim().slice(0, 2000)}` : '',
    !notes.value.trim() && biliInfo.value?.desc ? `视频简介：${biliInfo.value.desc}` : '',
  ].filter(Boolean);
}

type CueAt = { c: (typeof cues.value)[number]; i: number };
function askBatch(idx: CueAt[]) {
  return chat.sceneJson(
    chatId.value,
    {
      name: 'watch-batch',
      input: [
        `片名：${title.value}`,
        ...linkLines(),
        `前情提要：${summary || '（刚开始）'}`,
        idx.length === 1 ? '话量：这一句台词说 1 句' : `话量：${TALK[talk.value].label}（${TALK[talk.value].hint}）`,
        '这一段的字幕（编号 片内时间 台词）：',
        ...idx.map(({ c, i }) => `#${i} ${mediaClock(c.start)} ${c.text}`),
      ].join('\n'),
    },
    parseBatch(new Set(idx.map((x) => x.i))),
  );
}
/** 重做一条弹幕：只给那一句台词，再写一条 */
async function rewriteReaction(c: CueAt['c'], i: number): Promise<Awaited<ReturnType<Rewriter>>> {
  const r = await askBatch([{ c, i }]);
  if (!r.ok) return r;
  const x = r.value.reactions[0];
  return x ? { ok: true, text: x.text, expression: x.expr } : { ok: false, reason: `${her.value.pronoun}这次没写出来，再点一次重做` };
}

async function requestWindow(k: number) {
  if (requested.has(k) || k * WINDOW > lastCueEnd.value || !chatId.value) return;
  requested.add(k);
  const from = k * WINDOW;
  const to = from + WINDOW;
  const idx = cues.value.map((c, i) => ({ c, i })).filter(({ c }) => c.start >= from && c.start < to);
  if (!idx.length) return;
  const g = generation;
  const r = await askBatch(idx);
  if (g !== generation) return;
  if (!r.ok) {
    if (r.notConnected) notConnected.value = r.reason;
    else {
      requested.delete(k);
      showToast(`${her.value.name}这一段没写出来：${r.reason}`);
    }
    return;
  }
  if (r.value.summary) summary = r.value.summary;
  for (const x of r.value.reactions) {
    const c = cues.value[x.cue];
    if (c) reactions.push({ at: c.start + 0.3, cue: x.cue, text: x.text, expr: x.expr, done: false });
  }
}

function fire() {
  for (const r of reactions) {
    if (r.done || t.value < r.at) continue;
    r.done = true;
    if (t.value - r.at > LATE) continue;
    const c = cues.value[r.cue];
    const label = c ? `${mediaClock(c.start)}「${c.text.slice(0, 24)}」` : mediaClock(r.at);
    const { id } = chat.push(chatId.value, 'assistant', [{ type: 'text', text: r.text }], { meta: { scene: 'watch', cue: label, agent: 'watch' }, expression: r.expr ?? null });
    if (c) chat.setRewriter(id, () => rewriteReaction(c, r.cue));
    said(r.text, id);
    if (r.expr) chars.setExpression(her.value.id, r.expr);
    if (!cinema.value) pushDanmaku('her', r.text, id);
  }
}

/** 拖了进度条 / 拨了时钟：没出现的作废，从新位置重新写 */
function onSeek() {
  generation += 1;
  reactions = reactions.filter((r) => r.done);
  requested.clear();
  t.value = clockNow();
  planAhead();
}

// —— 她随口说一句（贴链接、没有字幕时）：按话量和片长隔一会儿说一句 ——
let lastChatterAt = -1;
const chattering = ref(false);
/** 上一句没说出来的原因（接口报错）；说出来了就清掉 */
const chatterError = ref('');
function chatterGap(): number {
  const base = CHATTER_EVERY[talk.value];
  const d = videoDuration.value;
  if (!d || !Number.isFinite(d)) return base;
  return Math.max(10, Math.min(base, d / (CHATTER_COUNT[talk.value] + 1)));
}
/** 这一刻的位置：读得到进度时是"播到 xx"，自己计时时是"大概播到 xx" */
function whereLine(): string {
  const now = clockNow();
  if (clockKind.value === 'manual') {
    const how = isBili.value ? '从开始放算的，不一定准' : `${userName.value}点"开始计时"算的`;
    return playing.value || baseSec > 0 ? `大概播到 ${mediaClock(now)}（${how}）` : `你们已经一起看了约 ${mediaClock(watchedSec)}`;
  }
  return `现在播到 ${mediaClock(now)}${playing.value ? '' : '（暂停中）'}`;
}
function maybeChatter() {
  if (phase.value !== 'watching' || source.value !== 'link' || cues.value.length || notConnected.value || chattering.value || !playing.value || replying.value) return;
  const gap = chatterGap();
  const due = lastChatterAt < 0 ? Math.min(20, gap * 0.6) : lastChatterAt + gap;
  if (watchedSec >= due) void chatter();
}
async function chatter() {
  if (!chatId.value) return;
  chattering.value = true;
  lastChatterAt = watchedSec;
  const r = await chat.sceneReply(chatId.value, {
    task: 'watch-link',
    input: [`片名：${title.value}`, ...linkLines(), whereLine(), herSaid.length ? `你刚才说过：${herSaid.slice(-5).join(' / ')}` : ''].filter(Boolean).join('\n'),
    cue: mediaClock(clockNow()),
    allowedTags: ['expr'],
  });
  chattering.value = false;
  if (!r.ok) {
    if (r.notConnected) notConnected.value = r.reason;
    // 以前这里一声不吭：现在写出来，下一句到点再试
    else chatterError.value = r.reason;
    return;
  }
  chatterError.value = '';
  said(r.message.text, r.message.id);
  if (!cinema.value) pushDanmaku('her', r.message.text, r.message.id);
}

// —— 弹幕层 ——
interface Dm {
  id: number;
  who: 'her' | 'you';
  text: string;
  messageId?: string;
}
const danmaku = ref<Dm[]>([]);
let dmSeq = 0;
const dmTimers = new Map<number, ReturnType<typeof setTimeout>>();
/** 点开着按钮、在改、在重做的那条先留着 */
function dmHold(id: number, on: boolean) {
  clearTimeout(dmTimers.get(id));
  if (!on) dmTimers.set(id, setTimeout(() => dropDm(id), 5000));
}
function dropDm(id: number) {
  dmTimers.delete(id);
  danmaku.value = danmaku.value.filter((d) => d.id !== id);
}
/** 按聊天里那条显示（编辑、重做了跟着变；删了就没有） */
const shownDanmaku = computed(() => danmaku.value.flatMap((d) => {
  const text = d.messageId ? chat.find(chatId.value, d.messageId)?.text : d.text;
  return text ? [{ ...d, text }] : [];
}));
function pushDanmaku(who: Dm['who'], text: string, messageId?: string) {
  // 放映厅里：从画面上飘过去
  if (inTheater.value) {
    flyEl.value?.push(who, text, messageId);
    return;
  }
  const id = (dmSeq += 1);
  danmaku.value = [...danmaku.value.slice(-3), { id, who, text, messageId }];
  dmTimers.set(id, setTimeout(() => dropDm(id), 6000));
}

// —— 放映厅：横屏、铺满屏幕看 ——
/** 手机、平板（电脑上照旧，想全屏就点"全屏"） */
const handheld = isHandheld();
const screenEl = ref<HTMLElement | null>(null);
const flyEl = ref<InstanceType<typeof FlyingDanmaku> | null>(null);
const { on: inTheater, rotate: theaterRotated, size: theaterSize, enter: enterTheater, exit: exitTheater } = useTheater(screenEl);
/** 在别处看时手机上没有画面，不进放映厅 */
const canTheater = computed(() => source.value !== 'elsewhere');
/** 屏幕竖着：里面的内容框宽高对调、转 90° */
const boxStyle = computed(() => (theaterRotated.value ? { width: `${theaterSize.value.h}px`, height: `${theaterSize.value.w}px`, left: `${theaterSize.value.w}px` } : {}));
/**
 * 播放器自己的全屏会盖住弹幕：手机上把它关掉（YouTube 加 fs=0，iframe 不给全屏权限，视频不显示全屏按钮），全屏用放映厅。
 * 电脑上照旧
 */
const frameSrc = computed(() => {
  const src = embedSrc.value;
  // B 站：点开就放（App 里开始一起看的那一下点击让嵌入的播放器能自动播；iPhone 上还是要点一下播放器）
  if (link.value?.platform === 'bilibili') return src.replace('autoplay=0', 'autoplay=1');
  return handheld && link.value?.platform === 'youtube' ? `${src}&fs=0` : src;
});
const frameAllow = handheld ? 'autoplay; encrypted-media; picture-in-picture' : 'autoplay; fullscreen; encrypted-media; picture-in-picture';
// 视频放不了：出来看原因
watch(videoError, (e) => e && exitTheater());

/**
 * 顶上那一条按钮：进来时和点过以后露 4 秒，然后收成左上角一个小按钮；
 * 在打字、等你点"开始计时"（读不到 YouTube 进度时）、这一 P 放完了等你点下一 P 时一直露着；她没接通、这句没说出来时露 4 秒让你看到
 */
const barShown = ref(true);
const typingOpen = ref(false);
const theaterInput = ref<HTMLInputElement | null>(null);
let barTimer: ReturnType<typeof setTimeout> | undefined;
const barVisible = computed(() => barShown.value || typingOpen.value || (clockKind.value === 'manual' && !playing.value && !isBili.value) || (atEnd.value && hasNextPart.value));
function pokeBar() {
  barShown.value = true;
  clearTimeout(barTimer);
  barTimer = setTimeout(() => (barShown.value = false), 4000);
}
watch(inTheater, (v) => {
  if (v) pokeBar();
  else typingOpen.value = false;
});
watch([notConnected, chatterError], ([a, b]) => {
  if (inTheater.value && (a || b)) pokeBar();
});
async function toggleTyping() {
  typingOpen.value = !typingOpen.value;
  pokeBar();
  if (typingOpen.value) {
    await nextTick();
    theaterInput.value?.focus();
  }
}
/** 放映厅里发弹幕：发出去就收起输入框、收起键盘，好看弹幕 */
function theaterSend() {
  if (!input.value.trim() || replying.value) return;
  void send();
  typingOpen.value = false;
  theaterInput.value?.blur();
  pokeBar();
}

// —— 你发弹幕 / 暂停时聊 ——
const input = ref('');
const replying = computed(() => !!chat.streams[chatId.value]);
async function send() {
  const text = input.value.trim();
  if (!text || !chatId.value || replying.value) return;
  input.value = '';
  const now = t.value;
  const recent = cues.value.filter((c) => c.start <= now && c.start >= now - 60).map((c) => `${mediaClock(c.start)} ${c.text}`);
  const r = await chat.sceneReply(chatId.value, {
    task: playing.value ? 'watch-chat' : 'watch-pause',
    input: [
      `片名：${title.value}`,
      ...linkLines(),
      `前情提要：${summary || '（刚开始）'}`,
      cues.value.length ? `现在：${mediaClock(now)}${playing.value ? '' : '（暂停中）'}` : whereLine(),
      recent.length ? '最近 60 秒的字幕：' : '',
      ...recent,
      !cues.value.length && herSaid.length ? `你刚才说过：${herSaid.slice(-5).join(' / ')}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    userText: text,
    onSaid: (m) => !cinema.value && pushDanmaku('you', text, m.id),
    cue: mediaClock(now),
  });
  if (!r.ok) {
    if (r.notConnected) notConnected.value = r.reason;
    else showToast(r.reason);
    return;
  }
  said(r.message.text, r.message.id);
  if (!cinema.value) pushDanmaku('her', r.message.text, r.message.id);
}

// —— 开始 / 散场 ——
async function start() {
  if (!canStart.value) return;
  // 手机上：开始就横屏全屏。系统全屏只认这一次点击，要在任何 await 之前进
  if (handheld && canTheater.value) enterTheater();
  if (source.value === 'link' && !title.value.trim()) {
    title.value = defaultTitle();
    titleGuessed = true;
  }
  phase.value = 'watching';
  t.value = 0;
  baseSec = source.value === 'link' ? (link.value?.start ?? 0) : 0;
  ytTime = baseSec;
  ytAt = 0;
  playing.value = false;
  watchStartAt = Date.now();
  // B 站：点开就放、马上计时，不用再点"开始计时"；播放器加载好时再从头对一次
  if (isBili.value) autoClock(baseSec);
  startLoop();
  await nextTick();
  if (clockKind.value === 'video') void videoEl.value?.play().catch(() => undefined);
  else if (clockKind.value === 'youtube' && frameEl.value) yt = trackYouTube(frameEl.value, onYouTube);
}
const yourScore = ref(0);
const yourWords = ref('');
/** 她散场时说的那段是聊天里的哪条：编辑、重做了，评语、打分和票根跟着变 */
const reviewId = ref<string | null>(null);
const reviewMsg = computed(() => (reviewId.value ? chat.find(chatId.value, reviewId.value) : undefined));
const herReview = computed(() => (reviewMsg.value?.text ?? '').replace(/\n?.*评分[:：].*$/m, '').trim());
let ticketId: string | null = null;
watch(
  () => (chat.streams[chatId.value] ? null : reviewMsg.value?.text),
  (text) => {
    if (text === null || !reviewId.value) return;
    const m = /评分[:：]\s*(\d(?:\.\d)?)\s*\/\s*5/.exec(text ?? '');
    herScore.value = m ? Math.round(Number(m[1])) : 0;
    const part = ticketId ? chat.find(chatId.value, ticketId)?.parts.find((p) => p.type === 'watch') : undefined;
    if (part?.type === 'watch') Object.assign(part, { review: herReview.value || undefined, herScore: herScore.value || undefined });
  },
  { flush: 'sync' },
);
const herScore = ref(0);
const posted = ref(false);
const backIds = ref<string[]>([]);
const backOfTicket = computed(() => backIds.value.flatMap((id) => {
  const text = chat.find(chatId.value, id)?.text;
  return text ? [{ id, text }] : [];
}));
/** 这一场一起看了的（逛 B 站时可以看好几个）：看完一个、返回 B 站时记下 */
const watched = ref<{ key: string; title: string; link?: string }[]>([]);
function noteWatched() {
  const name = title.value.trim();
  if (!name) return;
  const l = source.value === 'link' ? link.value : null;
  const key = l ? `${l.platform}:${l.id ?? l.watchUrl}` : `${source.value}:${name}`;
  if (!watched.value.some((w) => w.key === key)) watched.value.push({ key, title: name, ...(l ? { link: l.watchUrl } : {}) });
}
/** 这一场的片名：看了好几个时"第一个 等 N 个视频" */
const sessionTitle = computed(() => {
  const w = watched.value;
  if (w.length > 1) return `${w[0]!.title} 等 ${w.length} 个视频`;
  return w[0]?.title ?? title.value.trim();
});
/** 停下正在看的：出放映厅、暂停播放器、停计时 */
function halt() {
  exitTheater();
  videoEl.value?.pause();
  yt?.command('pauseVideo');
  yt?.destroy();
  yt = null;
  playing.value = false;
  clearInterval(loop);
}
function stopWatching() {
  if (phase.value === 'watching') {
    noteWatched();
    halt();
  }
  phase.value = 'ended';
  backIds.value = [...saidIds];
}
/** 返回 B 站：这一个不看了，回到片单（翻到哪还在哪）接着挑；一起看了多久、她说过的话留到散场 */
async function backToBili() {
  noteWatched();
  halt();
  generation += 1;
  reactions = [];
  requested.clear();
  summary = '';
  herSaid.length = 0;
  lastChatterAt = -1;
  chatterError.value = '';
  danmaku.value = [];
  videoDuration.value = 0;
  videoError.value = '';
  ytHeard.value = false;
  ytGaveUp.value = false;
  ytError.value = '';
  linkText.value = '';
  title.value = '';
  titleGuessed = false;
  author.value = '';
  notes.value = '';
  cues.value = [];
  subName.value = '';
  subError.value = '';
  knownParts.value = 0;
  hitSeconds = 0;
  t.value = 0;
  source.value = 'bili';
  phase.value = 'pick';
  await nextTick();
  const panel = panelOf();
  if (panel) panel.scrollTop = pickScroll;
}
/** 散场时还欠着作业（学业第 1 条）：她评完拉你去书桌，下面有去书桌的按钮；什么都不欠时随便看，不提学习 */
const owing = ref(false);
function toDesk() {
  const task = deskTask();
  void router.push({ path: '/scene/study', query: task ? { task } : {} });
}
async function leaveTheater() {
  if (!chatId.value || posted.value) return;
  owing.value = studyOwed().length > 0;
  const minutes = Math.max(1, Math.round(watchedSec / 60));
  const several = watched.value.length > 1;
  const names = watched.value.map((w) => `《${w.title}》`).join('、');
  const r = await chat.sceneReply(chatId.value, {
    task: 'watch-end',
    input: [several ? `一起逛 B 站看了 ${watched.value.length} 个视频：${names}` : `片名：${sessionTitle.value}`, ...linkLines(), `前情提要：${summary || '（没有）'}`, `一起看了 ${minutes} 分钟`].join('\n'),
    userText: yourScore.value ? `我打 ${yourScore.value}/5${yourWords.value.trim() ? `：${yourWords.value.trim()}` : ''}` : yourWords.value.trim() || '看完了',
    cue: '散场',
    ...(owing.value ? { flags: ['watch-owing'] } : {}),
  });
  if (r.ok) {
    reviewId.value = r.message.id;
  } else if (r.notConnected) notConnected.value = r.reason;
  else showToast(r.reason);
  const spread = allSaid.length <= 3 ? allSaid : [allSaid[0], allSaid[Math.floor(allSaid.length / 2)], allSaid.at(-1)];
  const card: MessagePart = {
    type: 'watch',
    logId: uid('watch'),
    title: sessionTitle.value,
    minutes,
    ...(yourScore.value ? { yourScore: yourScore.value } : {}),
    ...(herScore.value ? { herScore: herScore.value } : {}),
    ...(herReview.value ? { review: herReview.value } : {}),
    highlights: spread.filter((x): x is string => !!x),
    ...(!several && watched.value[0]?.link ? { link: watched.value[0].link } : {}),
  };
  ticketId = chat.postCard(chatId.value, 'user', card).id;
  chat.leaveScene(her.value.id, several ? `一起逛 B 站看了${names}` : `一起看了《${sessionTitle.value}》`);
  posted.value = true;
}

onBeforeUnmount(() => {
  clearInterval(loop);
  clearTimeout(barTimer);
  document.removeEventListener('visibilitychange', onVisibility);
  yt?.destroy();
  if (videoUrl.value) URL.revokeObjectURL(videoUrl.value);
});
</script>

<template>
  <SceneShell class="watch-shell" scene-id="watch" :hide-figure="phase === 'watching'" :title="phase === 'watching' ? `《${shownTitle}》` : undefined" pose="sit" :line="phase === 'ended' ? herReview : ''" :line-id="reviewId" :typing="replying && phase === 'ended'">
    <template #overlay>
      <div v-if="phase === 'watching'" ref="screenEl" class="screen" :class="{ theater: inTheater }" data-testid="watch-screen">
        <div class="box" :class="{ rot: theaterRotated }" :style="boxStyle">
          <video
            v-if="clockKind === 'video'"
            ref="videoEl"
            class="video"
            :src="videoSrc"
            controls
            playsinline
            v-bind="handheld ? { controlslist: 'nofullscreen', disablepictureinpicture: '' } : {}"
            @play="playing = true"
            @pause="playing = false"
            @seeked="onSeek"
            @loadedmetadata="videoDuration = videoEl?.duration ?? 0"
            @error="videoError = source === 'link' ? '这个链接放不了：可能失效了、不是视频文件，或者网站不让别的网页播放' : '这个视频浏览器放不了'"
          />
          <iframe
            v-else-if="source === 'link' && link && link.platform !== 'direct'"
            ref="frameEl"
            class="video"
            :src="frameSrc"
            :title="`${PLATFORM_LABEL[link.platform]}播放器`"
            :allow="frameAllow"
            :allowfullscreen="!handheld"
            data-testid="player-frame"
            @load="onFrameLoad"
          />
          <div v-else class="elsewhere">
            <div class="num text-[34px] font-700">{{ mediaClock(t) }}</div>
            <div class="text-[13px] text-ink-2 mt-1 px-4 text-center line-clamp-2">{{ curCue?.text ?? '　' }}</div>
          </div>
          <div v-if="!cinema && !inTheater" class="dm-layer">
            <TransitionGroup name="dm">
              <LineMenu v-for="d in shownDanmaku" :key="d.id" v-slot="{ toggle }" :chat-id="chatId" :message-id="d.messageId" :side="d.who === 'you' ? 'me' : 'her'" @hold="(on) => dmHold(d.id, on)">
                <button type="button" class="dm" :class="d.who" data-testid="danmaku" @click="toggle">
                  <Avatar v-if="d.who === 'her'" :character="her" :size="20" />
                  <span>{{ d.text }}</span>
                </button>
              </LineMenu>
            </TransitionGroup>
          </div>

          <!-- 放映厅：她的话从画面上飘过去；顶上一条按钮，几秒后收成左上角的小按钮 -->
          <template v-if="inTheater">
            <FlyingDanmaku v-if="!cinema" ref="flyEl" :character="her" :chat-id="chatId" :top="56" />
            <div class="th-bar" :class="{ off: !barVisible }" data-testid="theater-bar" @pointerdown="pokeBar">
              <button type="button" class="th-btn" aria-label="退出全屏" data-testid="theater-exit" @click="exitTheater"><span class="i-lucide-minimize-2 text-[16px]" /></button>
              <button v-if="isBili" type="button" class="th-btn" aria-label="返回 B 站" data-testid="theater-bili" @click="backToBili"><span class="i-lucide-chevron-left text-[16px]" />B 站</button>
              <span class="th-title">《{{ shownTitle }}》</span>
              <button v-if="notConnected" type="button" class="th-note bad" @click="exitTheater">{{ her.pronoun }}没接通，出去看看</button>
              <span v-else-if="chatterError" class="th-note bad" :title="chatterError">{{ her.pronoun }}这句没说出来</span>
              <span v-else-if="(chattering || replying) && !cinema" class="th-note">{{ her.pronoun }}在想…</span>
              <template v-if="isBili">
                <button type="button" class="th-btn" :aria-label="playing ? '暂停计时' : '接着计时'" data-testid="theater-clock" @click="playPause">
                  <span :class="playing ? 'i-lucide-timer' : 'i-lucide-pause'" class="text-[14px]" /><span class="num">{{ mediaClock(t) }}</span>
                </button>
                <button v-if="hasNextPart && partCount > 1" type="button" class="th-btn wide" :class="{ on: atEnd }" data-testid="theater-next-part" @click="goPart(page + 1)">下一 P</button>
              </template>
              <template v-else-if="clockKind === 'manual'">
                <button type="button" class="th-btn" aria-label="往回 5 秒" @click="setClock(t - 5)">-5</button>
                <button type="button" class="th-btn wide on" data-testid="theater-clock" @click="playPause">
                  {{ playing ? '暂停计时' : '开始计时' }}<span class="num">{{ mediaClock(t) }}</span>
                </button>
                <button type="button" class="th-btn" aria-label="往前 5 秒" @click="setClock(t + 5)">+5</button>
              </template>
              <span v-else-if="clockKind === 'youtube'" class="th-note num">{{ ytHeard ? mediaClock(t) : '连接中…' }}</span>
              <button type="button" class="th-btn" :class="{ on: typingOpen }" aria-label="发弹幕" data-testid="theater-type" @click="toggleTyping"><span class="i-lucide-message-square-text text-[16px]" /></button>
              <button type="button" class="th-btn wide" @click="stopWatching">看完了</button>
            </div>
            <button v-if="!barVisible" type="button" class="th-handle" aria-label="显示按钮" data-testid="theater-handle" @click="pokeBar"><span class="i-lucide-ellipsis text-[18px]" /></button>
            <form v-if="typingOpen" class="th-input" @submit.prevent="theaterSend">
              <input
                ref="theaterInput"
                v-model="input"
                class="th-field"
                enterkeyhint="send"
                :placeholder="playing ? '发一句弹幕' : `暂停了，和${her.pronoun}聊两句`"
                aria-label="弹幕"
                @focus="pokeBar"
              />
              <button type="submit" class="th-btn wide on" :disabled="replying">发送</button>
            </form>
          </template>
        </div>
      </div>
    </template>

    <div v-if="notConnected" class="notice">
      <span class="i-lucide-plug-zap shrink-0" />
      <span class="flex-1 min-w-0">{{ notConnected }}</span>
      <button class="text-accent-ink shrink-0" @click="router.push('/me/api?feature=watch')">去设置</button>
    </div>

    <!-- 选片 -->
    <template v-if="phase === 'pick'">
      <div v-if="watched.length" class="notice" data-testid="watch-session">
        <span class="i-lucide-clapperboard shrink-0" />
        <span class="flex-1 min-w-0">刚才一起看了{{ watched.length > 1 ? ` ${watched.length} 个视频` : `《${watched[0]!.title}》` }}，再挑一个接着看</span>
        <button type="button" class="text-accent-ink shrink-0" data-testid="watch-session-end" @click="stopWatching">看完了，散场</button>
      </div>
      <div ref="pickEl" class="flex gap-2 overflow-x-auto no-scrollbar">
        <button type="button" class="chip" :class="{ on: source === 'bili' }" data-testid="source-bili" @click="source = 'bili'">逛 B 站</button>
        <button type="button" class="chip" :class="{ on: source === 'link' }" data-testid="source-link" @click="source = 'link'">贴链接</button>
        <button type="button" class="chip" :class="{ on: source === 'local' }" data-testid="source-local" @click="source = 'local'">在这里放视频</button>
        <button type="button" class="chip" :class="{ on: source === 'elsewhere' }" @click="source = 'elsewhere'">在别处看</button>
      </div>
    </template>
    <!-- 逛 B 站：看完一个返回时还在原来的分类、搜索结果和位置（KeepAlive 留着它） -->
    <KeepAlive>
      <BiliBrowser v-if="phase === 'pick' && source === 'bili'" :query="biliQuery" @pick="onBiliPick" />
    </KeepAlive>
    <template v-if="phase === 'pick'">
      <template v-if="source === 'link'">
        <textarea
          v-model="linkText"
          class="field area mt-2.5"
          rows="2"
          placeholder="贴 B 站 / YouTube 视频链接，或者视频文件的地址（.mp4 / .m3u8）；App 里点“分享”复制的整段文字也行"
          aria-label="视频链接"
          data-testid="link-input"
        />
        <div v-if="link && !linkProblem" class="text-[12.5px] text-good mt-1.5" data-testid="link-ok">
          <span class="i-lucide-link align-[-2px]" /> {{ PLATFORM_LABEL[link.platform] }}<template v-if="link.id"> · {{ link.id }}</template><template v-if="link.page && link.page > 1"> · 第 {{ link.page }}P</template><template v-if="link.start"> · 从 {{ mediaClock(link.start) }} 开始</template><template v-if="link.guessed"> · 看不出是不是视频文件，先试着放</template>
        </div>
        <div v-else-if="linkProblem" class="text-[12.5px] text-[var(--bad)] mt-1.5" data-testid="link-problem">{{ linkProblem }}</div>
        <div class="text-[12px] text-ink-3 mt-1 leading-relaxed">
          <template v-if="link?.platform === 'bilibili'">B 站的嵌入播放器不告诉网页播到哪了：开始就自动播、自动计时，暂停了点一下播放器又接着计时，{{ her.pronoun }}照这个估计看到哪儿。清晰度由 B 站决定。</template>
          <template v-else-if="link?.platform === 'youtube'">YouTube 播放器会告诉{{ her.pronoun }}播到哪了；拖进度条{{ her.pronoun }}也跟得上。</template>
          <template v-else>{{ her.pronoun }}看不到画面、听不到声音：有字幕文件最好；没有的话，在下面写几句简介，{{ her.pronoun }}才能说到点子上。</template>
        </div>
        <div class="label">片名</div>
        <input v-model="title" class="field w-full" :placeholder="defaultTitle() || '片名'" aria-label="片名" />
        <div class="label">内容（选填）：简介、剧情、你看到的重点</div>
        <textarea v-model="notes" class="field area" rows="2" :placeholder="`${her.pronoun}只知道片名和你写的这些，不会编没出现的剧情`" aria-label="视频内容" />
        <label class="pick press">
          <span class="i-lucide-captions text-[20px]" />
          <span>{{ subName ? `字幕：${subName} · ${cues.length} 句` : '有这个视频的字幕文件就选上（选填）' }}</span>
          <input type="file" class="hidden" accept=".srt,.vtt,.ass,.ssa" @change="onPick" />
        </label>
        <div v-if="subError" class="text-[12.5px] text-[var(--bad)] mt-1">{{ subError }}</div>
      </template>

      <template v-else-if="source !== 'bili'">
        <label class="pick press">
          <span class="i-lucide-folder-open text-[20px]" />
          <span v-if="source === 'local'">选视频和字幕文件（可以一起选）</span>
          <span v-else>选字幕文件</span>
          <input type="file" class="hidden" multiple :accept="source === 'local' ? 'video/*,.mkv,.srt,.vtt,.ass,.ssa' : '.srt,.vtt,.ass,.ssa'" @change="onPick" />
        </label>
        <div class="text-[12.5px] text-ink-3 mt-1.5">
          <div v-if="source === 'local'">视频：{{ videoName || '还没选' }}<span v-if="videoError" class="text-[var(--bad)]"> · {{ videoError }}</span></div>
          <div>字幕：{{ subName ? `${subName} · ${cues.length} 句` : '还没选' }}<span v-if="subError" class="text-[var(--bad)]"> · {{ subError }}</span></div>
          <div v-if="!cues.length" class="mt-1">放本地视频、在别处看要有字幕文件（srt / vtt / ass）。视频不上传，发给模型的只有字幕和你们的弹幕。没有字幕的片可以"贴链接"看。</div>
        </div>
        <div class="label">片名</div>
        <input v-model="title" class="field w-full" placeholder="片名" aria-label="片名" />
      </template>

      <div class="label">{{ her.pronoun }}的话量</div>
      <div class="flex gap-2">
        <button v-for="(v, k) in TALK" :key="k" type="button" class="chip" :class="{ on: talk === k }" @click="talk = k">{{ v.label }}</button>
      </div>
      <label class="flex items-center gap-2 mt-3 text-[13.5px]">
        <van-switch v-model="cinema" size="18px" />电影院模式（放映时{{ her.pronoun }}不出声，散场后一次看）
      </label>
      <van-button v-if="source !== 'bili'" type="primary" round block class="!mt-3.5" :disabled="!canStart" data-testid="watch-start" @click="start">开始一起看</van-button>
    </template>

    <!-- 看的时候 -->
    <template v-else-if="phase === 'watching'">
      <div v-if="clockKind === 'manual'">
        <template v-if="isBili">
          <div class="flex items-center gap-2" data-testid="bili-clock">
            <span class="text-[12.5px] text-ink-3 flex-1 min-w-0 truncate">
              <span class="num">{{ playing ? '计时' : '停在' }} {{ mediaClock(t) }}<template v-if="videoDuration"> / {{ mediaClock(videoDuration) }}</template></span>
              · {{ atEnd ? (hasNextPart ? '这一 P 放完了' : '放完了') : playing ? '点开就自动计时' : '点一下播放器接着计时' }}
            </span>
            <button type="button" class="chip sm" aria-label="往回 5 秒" @click="setClock(t - 5)">-5</button>
            <button type="button" class="chip sm" data-testid="clock-toggle" @click="playPause">{{ playing ? '暂停' : '继续' }}</button>
            <button type="button" class="chip sm" aria-label="往前 5 秒" @click="setClock(t + 5)">+5</button>
          </div>
          <!-- 分 P：知道有几 P 时列出来，不知道时一 P 一 P 地换 -->
          <template v-if="partCount > 1">
            <div class="label flex items-center">
              <span class="flex-1">分 P · 第 {{ page }} / {{ partCount }} P<template v-if="curPart?.part">「{{ curPart.part }}」</template></span>
              <button v-if="hasNextPart" type="button" class="text-accent-ink" :class="{ 'font-600': atEnd }" data-testid="next-part" @click="goPart(page + 1)">下一 P ›</button>
            </div>
            <div ref="partsEl" class="flex gap-2 overflow-x-auto no-scrollbar" data-testid="parts">
              <button v-for="p in partList" :key="p.page" type="button" class="chip sm part" :class="{ on: p.page === page }" @click="goPart(p.page)">P{{ p.page }}<template v-if="p.part"> {{ p.part }}</template></button>
            </div>
          </template>
          <div v-else-if="partsUnknown" class="flex items-center gap-2 mt-2 text-[12.5px] text-ink-3" data-testid="parts-unknown">
            <span class="shrink-0">分 P</span>
            <button type="button" class="chip sm" aria-label="上一 P" :disabled="page <= 1" @click="goPart(page - 1)">‹</button>
            <span class="num shrink-0">P{{ page }}</span>
            <button type="button" class="chip sm" aria-label="下一 P" data-testid="next-part" @click="goPart(page + 1)">›</button>
            <span class="flex-1 min-w-0 truncate">{{ partsNote }}</span>
          </div>
        </template>
        <div v-else-if="ytError && link" class="notice" data-testid="yt-error">
          <span class="i-lucide-circle-alert shrink-0" />
          <span class="flex-1 min-w-0">YouTube 放不了：{{ ytError }}。可以去 YouTube 看，回来点"开始计时"，{{ her.pronoun }}照样陪你看。</span>
          <a :href="link.watchUrl" target="_blank" rel="noopener noreferrer" class="text-accent-ink shrink-0">去 YouTube</a>
        </div>
        <div v-else-if="source === 'link'" class="text-[12px] text-ink-3 mb-2 leading-relaxed">读不到 YouTube 播放器的进度（可能被浏览器拦了）：在播放器里播放 / 暂停时，也点一下这里。</div>
        <div v-if="!isBili" class="flex gap-2 btns">
          <van-button round block size="small" @click="setClock(t - 5)">-5 秒</van-button>
          <van-button type="primary" round block size="small" data-testid="clock-toggle" @click="playPause">{{ playing ? '暂停计时' : '开始计时' }}</van-button>
          <van-button round block size="small" @click="setClock(t + 5)">+5 秒</van-button>
        </div>
        <template v-if="cues.length">
          <div class="label">听到哪句点哪句，时间就对上了</div>
          <button v-for="u in upcoming" :key="u.i" type="button" class="cue" :class="{ on: u.i === curIndex }" @click="setClock(u.c.start)">
            <span class="num text-ink-3">{{ mediaClock(u.c.start) }}</span><span class="truncate">{{ u.c.text }}</span>
          </button>
        </template>
        <div v-else-if="!isBili" class="text-[12.5px] text-ink-3 mt-1.5 num">计时 {{ mediaClock(t) }}</div>
      </div>
      <div v-else-if="clockKind === 'youtube'" class="text-[12.5px] text-ink-3 num" data-testid="yt-clock">
        {{ ytHeard ? `播到 ${mediaClock(t)}${playing ? '' : ' · 暂停中'}` : '连接 YouTube 播放器…' }}
      </div>
      <div v-if="videoError" class="text-[12.5px] text-[var(--bad)] mt-1">{{ videoError }}</div>
      <div v-if="chatterError" class="notice mt-2" data-testid="chatter-error">
        <span class="i-lucide-message-circle-warning shrink-0" />
        <span class="flex-1 min-w-0">{{ her.pronoun }}这句没说出来：{{ chatterError }}（到下一句时再试）</span>
      </div>
      <div v-else-if="chattering && !cinema" class="text-[12px] text-ink-3 mt-1.5" data-testid="chatter-typing">{{ her.pronoun }}在想说什么……</div>
      <div class="flex gap-2 mt-2.5">
        <input v-model="input" class="field" :placeholder="playing ? '发一句弹幕' : `暂停了，和${her.pronoun}聊两句`" aria-label="弹幕" @keydown.enter="send" />
        <van-button size="small" round :disabled="replying" @click="send">发送</van-button>
      </div>
      <div class="flex items-center gap-2 mt-2.5">
        <span class="text-[12.5px] text-ink-3">话量</span>
        <button v-for="(v, k) in TALK" :key="k" type="button" class="chip sm" :class="{ on: talk === k }" @click="talk = k">{{ v.label }}</button>
      </div>
      <div class="flex items-center gap-2 mt-2.5">
        <van-button v-if="isBili" size="small" round data-testid="back-to-bili" @click="backToBili"><span class="i-lucide-chevron-left align-[-2px]" /> 返回 B 站</van-button>
        <span class="flex-1" />
        <van-button v-if="canTheater" size="small" round data-testid="theater-enter" @click="enterTheater"><span class="i-lucide-maximize-2 align-[-2px]" /> 全屏</van-button>
        <van-button size="small" round data-testid="watch-stop" @click="stopWatching">看完了</van-button>
      </div>
    </template>

    <!-- 散场 -->
    <template v-else>
      <div class="text-[16px] font-700">《{{ sessionTitle }}》散场了</div>
      <template v-if="!posted">
        <div class="label">你打几分</div>
        <van-rate v-model="yourScore" :count="5" />
        <input v-model="yourWords" class="field w-full mt-2" placeholder="想说点什么（可以不写）" aria-label="你的感想" />
        <van-button type="primary" round block class="!mt-3" :loading="replying" @click="leaveTheater">散场</van-button>
      </template>
      <template v-else>
        <div class="text-[12.5px] text-ink-3 mt-1">票根已经发进聊天<template v-if="herScore"> · {{ her.pronoun }}打了 {{ herScore }}/5</template></div>
        <van-button v-if="owing" type="primary" round block class="!mt-3" data-testid="watch-desk" @click="toDesk">
          <span class="i-lucide-lamp-desk align-[-2px]" /> 和{{ her.name }}去书桌
        </van-button>
        <van-button round block class="!mt-3" @click="router.push(`/chat/${chatId}?mode=im`)">回聊天</van-button>
      </template>
      <template v-if="cinema && backOfTicket.length">
        <div class="label">票根背面：{{ her.pronoun }}憋了一整场的话</div>
        <LineMenu v-for="s in backOfTicket" :key="s.id" v-slot="{ toggle }" :chat-id="chatId" :message-id="s.id">
          <button type="button" class="back text-left" @click="toggle">「{{ s.text }}」</button>
        </LineMenu>
      </template>
    </template>
  </SceneShell>
</template>

<style scoped>
/*
 * 页面进场动画（base.css 的 page-in）停在 transform: translateY(0)，transform 不是 none 的元素会把里面的
 * position: fixed 困在自己里面（横屏时放映厅只有中间 480px 那一列）。这一页动画放完不保留最后一帧，transform 回到 none
 */
.watch-shell {
  animation-fill-mode: backwards;
}
.screen {
  position: absolute;
  z-index: 9;
  top: calc(var(--safe-top) + 58px);
  left: 0;
  right: 0;
  aspect-ratio: 16 / 9;
  max-height: 34vh;
  background: #000;
}
.box {
  position: absolute;
  inset: 0;
}
/* 放映厅：铺满屏幕、没有内边距（系统全屏时就是整个屏幕） */
.screen.theater {
  position: fixed;
  inset: 0;
  z-index: 70;
  margin: 0;
  padding: 0;
  max-height: none;
  aspect-ratio: auto;
  overflow: hidden;
}
.screen.theater .box {
  --th-l: env(safe-area-inset-left, 0px);
  --th-r: env(safe-area-inset-right, 0px);
  --th-t: env(safe-area-inset-top, 0px);
}
/* 屏幕竖着：框的左上角放在屏幕右上角，顺时针转 90°（手机往左横过来看就是正的） */
.screen.theater .box.rot {
  inset: auto;
  top: 0;
  transform-origin: 0 0;
  transform: rotate(90deg);
  --th-l: env(safe-area-inset-top, 0px);
  --th-r: env(safe-area-inset-bottom, 0px);
  --th-t: 0px;
}
.th-bar {
  position: absolute;
  z-index: 3;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: calc(var(--th-t) + 6px) calc(var(--th-r) + 10px) 16px calc(var(--th-l) + 10px);
  /* 压得住 YouTube 播放器自己在左上角显示的标题 */
  background: linear-gradient(rgba(0, 0, 0, 0.82), rgba(0, 0, 0, 0.6) 62%, rgba(0, 0, 0, 0));
  color: #fff;
  transition:
    opacity 0.3s var(--ease),
    transform 0.3s var(--ease);
}
.th-bar.off {
  opacity: 0;
  transform: translateY(-10px);
  pointer-events: none;
}
.th-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 600;
}
.th-btn {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 34px;
  height: 32px;
  padding: 0 8px;
  border-radius: 99px;
  background: rgba(255, 255, 255, 0.16);
  color: #fff;
  font-size: 13px;
  white-space: nowrap;
}
.th-btn.wide {
  padding: 0 12px;
}
.th-btn.on {
  background: var(--accent);
  color: var(--on-accent);
}
.th-btn:disabled {
  opacity: 0.5;
}
.th-note {
  flex-shrink: 0;
  max-width: 34%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.78);
}
.th-note.bad {
  color: #ffb8b8;
}
.th-handle {
  position: absolute;
  z-index: 3;
  top: calc(var(--th-t) + 8px);
  left: calc(var(--th-l) + 10px);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.38);
  color: rgba(255, 255, 255, 0.85);
}
.th-input {
  position: absolute;
  z-index: 3;
  top: calc(var(--th-t) + 52px);
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 6px;
  width: min(520px, calc(100% - 24px));
}
.th-field {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0 14px;
  border-radius: 18px;
  border: 1px solid rgba(255, 255, 255, 0.4);
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  outline: none;
  font-size: 16px;
}
.th-field::placeholder {
  color: rgba(255, 255, 255, 0.55);
}
.video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  background: #000;
  border: 0;
  display: block;
}
.elsewhere {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #fff;
}
.dm-layer {
  position: absolute;
  left: 8px;
  right: 8px;
  top: 8px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  pointer-events: none;
}
.dm-layer :deep(.line-menu) {
  max-width: 92%;
}
.dm-layer :deep(.line-menu.me) {
  align-self: flex-end;
}
.dm {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  text-align: left;
  pointer-events: auto;
  padding: 3px 10px 3px 3px;
  border-radius: 99px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 13px;
}
.dm.you {
  align-self: flex-end;
  padding-left: 10px;
  background: rgba(255, 255, 255, 0.25);
}
.dm-enter-active,
.dm-leave-active {
  transition: all 0.4s var(--ease);
}
.dm-enter-from,
.dm-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
.notice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 12.5px;
}
.label {
  margin: 12px 0 6px;
  font-size: 12.5px;
  color: var(--ink-3);
}
.chip {
  height: 30px;
  padding: 0 12px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 13px;
  white-space: nowrap;
  flex-shrink: 0;
}
.chip.sm {
  height: 26px;
  padding: 0 10px;
  font-size: 12.5px;
}
.chip.part {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chip:disabled {
  opacity: 0.45;
}
.chip.on {
  background: var(--accent-soft);
  color: var(--accent-ink);
  outline: 1px solid var(--accent-line);
}
.pick {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px dashed var(--border);
  background: var(--panel);
  font-size: 14px;
}
.field {
  flex: 1;
  min-width: 0;
  height: 34px;
  padding: 0 12px;
  border-radius: 17px;
  border: 1px solid var(--border);
  background: var(--panel);
  outline: none;
  font-size: 16px;
}
.field.area {
  display: block;
  width: 100%;
  height: auto;
  min-height: 58px;
  padding: 8px 12px;
  border-radius: 14px;
  line-height: 1.5;
  resize: vertical;
  font-family: inherit;
}
.btns :deep(.van-button) {
  white-space: nowrap;
}
.cue {
  display: flex;
  gap: 8px;
  width: 100%;
  padding: 6px 4px;
  font-size: 13.5px;
  text-align: left;
  border-radius: 8px;
}
.cue.on {
  background: var(--accent-soft);
}
.back {
  padding: 6px 0;
  font-size: 13.5px;
  color: var(--ink-2);
  border-bottom: 1px dashed var(--border);
}
</style>
