<script setup lang="ts">
import { previewImages } from '@/services/imageViewer';
import { shotViewerImage } from '@/services/redraw';
import type { BackgroundPlace, Message, PresetUseId } from '@app/shared';
import { showToast } from 'vant';
import { computed, inject, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import Waveform from '@/components/call/Waveform.vue';
import AssetImg from '@/components/common/AssetImg.vue';
import { SCENE_LOCATION, SLEEP_FULL_LAYOUT } from '@/components/scene/location';
import SceneShell from '@/components/scene/SceneShell.vue';
import SleepAudioDock from '@/components/scene/sleep/SleepAudioDock.vue';
import SleepImmersion from '@/components/scene/sleep/SleepImmersion.vue';
import { useMicLink } from '@/composables/useMicLink';
import { ttsLiveFor } from '@/services/ai';
import { ambience } from '@/services/ambience';
import { sleepMusic } from '@/services/musicPlayer';
import { personaOf } from '@/services/prompt';
import { sleepAudio } from '@/services/sleepAudio';
import { SentenceStream, SpeechQueue } from '@/services/speech';
import { useAiStore } from '@/stores/ai';
import { useAppStore } from '@/stores/app';
import { useCharacterStore } from '@/stores/characters';
import { useChatStore } from '@/stores/chat';
import { useEnvironmentStore } from '@/stores/environment';
import { useGalleryStore, type GalleryItem } from '@/stores/gallery';
import { useRhythmStore } from '@/stores/rhythm';
import { sleep } from '@/utils/id';
import { clock, hhmm } from '@/utils/time';
import SaidLine from '@/components/scene/SaidLine.vue';
import { useSaidLine, type Said } from '@/composables/useSaid';
import { splitSentences } from '@app/ai';

/**
 * 哄睡（设计文档 §9.4）：先在卧室里选怎么睡，再进入全屏的画面。三种：
 * - 连麦：全屏是"生图 · 哄睡"画的她（NovelAI，没画好、没接通时是立绘），躺着说话她就听得到、小声回你（composables/useMicLink.ts）；
 * - 故事：全屏背景 + 立绘，她现编睡前故事、边写边读，故事的字半透明地浮在画面上；能点题材，开着麦时说一句"换一个科幻的"就换；
 *   打开"长故事"（10 分钟、20 分钟、30 分钟、1 小时）时按"哄睡 · 长故事"预设一段一段接着写，讲完一个还没到时间就再讲一个；
 * - 场景：挑一个睡前的地方（列车、温泉、飞机、林间小屋，随机，或者从背景素材库里选），像约会那样沉浸地陪你睡着
 *   （components/scene/sleep/SleepImmersion.vue，用"哄睡 · 场景"预设）。
 * 三种画面的左下角都是白噪音（可以叠男声 / 女声的呼吸声）和音乐（components/scene/sleep/SleepAudioDock.vue），换画面时声音不断。
 * 立绘在每种画面里怎么摆各记各的（卧室、连麦、故事各一条，场景里每个睡前的地方各一条）：在"我的 → 立绘调试"打开后，
 * 进到那个画面对着真正的背景拖立绘上的抓手。
 * 定时到点她说最后一句晚安、挂断连麦、白噪音和音乐慢慢变小、她也睡着；第二天早上她来电叫醒你（主动消息的"叫醒来电"）。
 * 她说的话都由「哄睡」的 API 按功能预设写，用"语音合成"的 API 读出来，同一时间只有一段；她说话时白噪音和音乐压低一点。
 * 没接通时写明原因，不出演示台词；语音合成没接通时字幕照常、不出声。
 */
type Mode = 'home' | 'mic' | 'story' | 'scene';
const MODES: { id: Exclude<Mode, 'home'>; label: string; icon: string; desc: string }[] = [
  { id: 'mic', label: '连麦', icon: 'i-lucide-headphones', desc: '躺着说，小声回你' },
  { id: 'story', label: '故事', icon: 'i-lucide-book-heart', desc: '现编，说一句换题材' },
  { id: 'scene', label: '场景', icon: 'i-lucide-tent-tree', desc: '挑个地方慢慢睡着' },
];
/** 故事的题材：点一个，或者开着麦说出来（words 是听口令时认的词） */
const GENRES: { label: string; words: RegExp }[] = [
  { label: '童话', words: /童话|公主|王子|精灵/ },
  { label: '治愈日常', words: /治愈|日常|温馨|温暖/ },
  { label: '奇幻', words: /奇幻|魔法|幻想/ },
  { label: '科幻', words: /科幻|太空|宇宙|飞船|机器人|未来/ },
  { label: '古风', words: /古风|古代|武侠|仙侠|江湖/ },
  { label: '旅行', words: /旅行|旅途|远方|公路/ },
  { label: '小动物', words: /动物|小猫|小狗|兔子|狐狸|小熊/ },
  { label: '森林与海', words: /森林|大海|海边|海洋|星空|星星|月亮|下雪/ },
];

const app = useAppStore();
const chars = useCharacterStore();
const chat = useChatStore();
const ai = useAiStore();
const env = useEnvironmentStore();
const gallery = useGalleryStore();
const rhythm = useRhythmStore();
const router = useRouter();
const location = inject(SCENE_LOCATION, ref(null));
const her = computed(() => chars.byId(app.activeCharacterId) ?? chars.list[0]!);
const chatId = computed(() => chat.chatOfCharacter(her.value.id)?.id ?? '');
/** 场景任务里的输入不替换宏：直接写你的名字 */
const userName = computed(() => personaOf(chat.chatById(chatId.value)).name);

// —— 记住定时、低语开关、故事里开不开麦、长故事讲多久（只是这台设备的方便） ——
const SAVE_KEY = 'ai-mobile:sleep';
interface Saved {
  timerMin?: number | null;
  whispers?: boolean;
  voiceCmd?: boolean;
  longMin?: number | null;
}
function loadSaved(): Saved {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') as Saved;
  } catch {
    return {};
  }
}
const saved = loadSaved();
const mode = ref<Mode>('home');
const lightsOff = ref(false);
/** 定时到了、或者你说了晚安：画面暗下来，她说完最后一句就睡着 */
const night = ref(false);
const asleep = ref(false);
const timerMin = ref<number | null>(saved.timerMin === undefined ? 30 : saved.timerMin);
/** 连麦时你安静久了，她偶尔低语一句 */
const whispers = ref(saved.whispers ?? true);
/** 故事里开着麦听口令 */
const voiceCmd = ref(saved.voiceCmd ?? true);
/** 长故事：连着讲 10 分钟、20 分钟、30 分钟、1 小时 */
const LONG_MINUTES = [10, 20, 30, 60] as const;
/** 长故事讲多久（分钟）；null：讲一个就停 */
const longMin = ref<number | null>(LONG_MINUTES.some((m) => m === saved.longMin) ? saved.longMin! : null);
watch([timerMin, whispers, voiceCmd, longMin], () => {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ timerMin: timerMin.value, whispers: whispers.value, voiceCmd: voiceCmd.value, longMin: longMin.value }));
  } catch {
    // 无痕模式
  }
});

// —— 接没接通 ——
const llmStatus = computed(() => ai.status('sleep'));
const voiceLive = computed(() => ttsLiveFor(her.value));
const voiceError = ref('');

// —— 她说话：同一时间只有一段（连麦里回你、低语、故事、场景里的台词、晚安） ——
const level = ref(0);
/** 她说的那句（卧室里的气泡、晚安）；重做好了照样小声念出来 */
const line = useSaidLine(() => chatId.value, {
  redone: (m) => {
    if (mode.value !== 'home' && !night.value) return;
    const q = newSpeech();
    q.pushAll(splitSentences(m.text));
    q.end();
  },
});
const writing = ref(false);
let speech: SpeechQueue | null = null;
/** 新开一段她的声音，停掉正在说的那段；她说话时白噪音和音乐压低，说完回来 */
function newSpeech(opts: { speedFactor?: number; onSentence?(text: string, i: number): void } = {}): SpeechQueue {
  speech?.stop();
  const q = new SpeechQueue({
    characterId: her.value.id,
    // 低语：映射成"很轻、像在耳边小声说话"的情绪
    expression: () => 'sleep',
    speedFactor: opts.speedFactor ?? 0.88,
    onLevel: (l) => (level.value = l),
    onSentence: opts.onSentence,
    onError: (msg) => (voiceError.value = msg),
  });
  speech = q;
  ambience.duck(true);
  sleepMusic.duck(true);
  void q.drained().then(() => {
    if (speech !== q) return;
    ambience.duck(false);
    sleepMusic.duck(false);
  });
  return q;
}
function stopSpeech() {
  speech?.stop();
  speech = null;
  ambience.duck(false);
  sleepMusic.duck(false);
}
const speaking = computed(() => level.value > 0.02);

/** 有动静（连上麦、开始讲、放起了声音）：不再算睡着，开始计时 */
function onActivity() {
  asleep.value = false;
  armTimer();
}

/** 聊天里还有一条在写（故事、场景的一段）：停掉，等它收尾 */
async function stopWriting() {
  const id = chatId.value;
  if (!id || !chat.streams[id]) return;
  chat.stop(id);
  for (let i = 0; i < 40 && chat.streams[id]; i += 1) await sleep(50);
}

/** 上一次没说成的原因（长故事写下一段失败时，字幕上已经有故事了，原因另外写出来） */
let lastFail = '';
/**
 * 让她按"哄睡"功能预设说一段（流式）：onText 每次拿到目前为止的正文。没接通、失败时写明原因。
 * use：换一个预设（长故事用"哄睡 · 长故事"）；flags：这一次另外打开的触发条件（长故事这一段收不收尾）
 */
async function askHer(
  task: string,
  input: string,
  opts: { userText?: string; cue?: string; use?: PresetUseId; flags?: string[]; onText(full: string): void },
): Promise<{ text: string; interrupted: boolean; message: Message } | null> {
  if (!chatId.value) return null;
  voiceError.value = '';
  lastFail = '';
  onActivity();
  writing.value = true;
  const r = await chat.sceneReply(chatId.value, { task, input, userText: opts.userText, cue: opts.cue, use: opts.use, flags: opts.flags, allowedTags: ['expr'], onText: opts.onText });
  writing.value = false;
  if (r.ok) return { text: r.message.text, interrupted: !!r.message.meta.interrupted, message: r.message };
  lastFail = r.reason;
  // 没接通的原因在提示条里
  if (!r.notConnected) line.value = `（${r.reason}）`;
  return null;
}

/** 她说一小段（晚安）：边生成边分句读 */
async function herSays(task: string, input: string, opts: { cue?: string; speedFactor?: number } = {}): Promise<void> {
  const q = newSpeech({ speedFactor: opts.speedFactor });
  const stream = new SentenceStream();
  const r = await askHer(task, input, {
    ...opts,
    onText: (full) => {
      line.value = full;
      if (!q.stopped) q.pushAll(stream.feed(full));
    },
  });
  if (r === null) {
    q.stop();
    return;
  }
  line.show(r.message);
  if (!q.stopped) q.pushAll(stream.flush(r.text));
  q.end();
  await q.drained();
}

/** 现在的情况：写进她这一次的场景任务 */
function nowLine() {
  const parts = [`现在 ${hhmm(Date.now())}`, lightsOff.value ? '已经熄灯了' : '灯还开着'];
  if (sleepAudio.noiseActive.value) parts.push('开着白噪音');
  const s = sleepMusic.current();
  if (s && sleepMusic.state.playing) parts.push(`在放《${s.title}》- ${s.artist}${sleepMusic.state.demo ? '（示例歌曲）' : ''}`);
  return `${parts.join('，')}。`;
}

// —— 故事：她现编，边写边读；可以暂停（继续时从停下的那句读）、换题材 ——
/**
 * sentences：读的句子（故事名不读）；marks：从第 at 句起是哪个故事（长故事一个接一个讲时，画面上跟着换故事名）；
 * genre：点的题材；writing：正在写（一个故事，或者长故事的一段）；done：不会再有新句子了
 */
const story = reactive({
  genre: '',
  sentences: [] as string[],
  marks: [] as { at: number; title: string; genre: string }[],
  index: -1,
  playing: false,
  writing: false,
  done: false,
});
const told: { title: string; genre: string }[] = [];
const genreOpen = ref(false);
/** 写故事失败、被截断：字幕上已经有故事时，原因写在下面 */
const storyIssue = ref('');
/** 正在读的故事（没在读时是最后一个） */
const shownStory = computed(() => {
  const at = Math.max(0, story.index >= 0 ? story.index : story.sentences.length - 1);
  return [...story.marks].reverse().find((m) => m.at <= at) ?? null;
});
/** 第二个起的故事从第几句开始：正文里在那儿标出故事名 */
const titleAt = computed(() => Object.fromEntries(story.marks.filter((m) => m.at > 0 && m.title).map((m) => [m.at, m.title])) as Record<number, string>);
/** 正在读故事的队列（暂停时停掉，继续时新开一个） */
let storyQueue: SpeechQueue | null = null;
/** 每次新故事一个，旧故事的流式回调作废 */
let storyRun = 0;

/** 正文第一行是《故事名》：标题齐了才开始读；还没写完标题时返回 null */
function splitTitle(full: string): { title: string; body: string } | null {
  const t = full.trimStart();
  if (!t) return null;
  if (!t.startsWith('《')) return { title: '', body: t };
  const m = /^《([^》\n]{1,40})》[ \t]*\n?/.exec(t);
  if (m) return m[0].endsWith('\n') || t.length > m[0].length ? { title: m[1]!, body: t.slice(m[0].length) } : null;
  return t.length > 48 ? { title: '', body: t } : null;
}

/** 从第 index 句读起；故事还在写时，后面写出来的句子接着排进这个队列 */
function readFrom(index: number) {
  const start = Math.max(0, index);
  const q = newSpeech({
    speedFactor: 0.9,
    onSentence: (t, i) => {
      story.index = start + i;
      // 开着麦时记下来：麦克风听到的是她自己在念，不当成你在说话
      link.noteHerLine(t);
      if (long.value) long.value.heardChars += t.length;
      longNext();
    },
  });
  storyQueue = q;
  story.playing = true;
  q.pushAll(story.sentences.slice(start));
  if (story.done) q.end();
  void q.drained().then(() => {
    if (storyQueue !== q || q.stopped) return;
    if (story.done) {
      story.playing = false;
      story.index = -1;
      return;
    }
    // 读完了，长故事还要接着讲（讲着一个故事时才打开长故事）：新开一个队列，等下一段写出来
    readFrom(story.sentences.length);
  });
  longNext();
}
const storyLive = () => !!storyQueue && storyQueue === speech && !storyQueue.stopped;
/** 写好的句子排进正在读的队列（暂停时只攒着，继续时从停下的那句读） */
function addSentences(fresh: string[]) {
  story.sentences.push(...fresh);
  if (storyLive()) storyQueue!.pushAll(fresh);
}
/** 不会再有新句子了：读完写好的就停 */
function storyEnd() {
  story.done = true;
  if (long.value) long.value.over = true;
  if (storyLive()) storyQueue!.end();
}

/** 讲一个新的：genre 是点的题材；request 是你说的原话（开着麦说的"换一个科幻的"），存进聊天、交给她照着来 */
async function newStory(want: { genre?: string; request?: string } = {}) {
  const run = (storyRun += 1);
  genreOpen.value = false;
  longOpen.value = false;
  // 她在连麦里正回着、上一个故事还在写：先停下来（只留说出口的）
  await link.interrupt();
  await stopWriting();
  if (run !== storyRun) return;
  line.value = '';
  storyIssue.value = '';
  Object.assign(story, { genre: want.genre ?? '', sentences: [], marks: [], index: -1, playing: true, writing: false, done: false });
  if (longMin.value) {
    // 长故事讲着时换一个：时间接着算；讲完了、关过、快到时间了（换一个却什么都不讲）：重新算
    const L = longGoing();
    const prev = L && L.targetMs - L.playedMs > 2 * LONG_MIN_NEW_MS ? L : null;
    long.value = newLongRun(longMin.value, want.genre ?? '', prev);
    long.value.request = want.request;
    readFrom(0);
    return;
  }
  long.value = null;
  story.writing = true;
  story.marks.push({ at: 0, title: '', genre: story.genre });
  const mark = story.marks[0]!;
  const stream = new SentenceStream();
  const genres = [...new Set(told.map((t) => t.genre).filter(Boolean))];
  const input = [
    nowLine(),
    '讲一个新的睡前故事。',
    want.request ? `${userName.value}刚才说："${want.request}"。照这句话的意思来。` : '',
    want.genre ? `题材：${want.genre}。` : want.request ? '' : `题材你来挑${genres.length ? `，和今晚讲过的（${genres.join('、')}）不一样` : ''}。`,
    told.length ? `今晚已经讲过：${told.map((t) => `《${t.title}》`).join('、')}，不要重复。` : '',
  ]
    .filter(Boolean)
    .join('\n');
  readFrom(0);
  const r = await askHer('sleep-story', input, {
    cue: '睡前故事',
    userText: want.request,
    onText: (full) => {
      const parts = run === storyRun ? splitTitle(full) : null;
      if (!parts) return;
      mark.title = parts.title;
      addSentences(stream.feed(parts.body));
    },
  });
  if (run !== storyRun) return;
  story.writing = false;
  if (r === null) {
    story.playing = false;
    storyQueue?.stop();
    return;
  }
  const parts = splitTitle(r.text) ?? { title: mark.title, body: r.text };
  mark.title = parts.title;
  addSentences(stream.flush(parts.body));
  if (!story.sentences.length) {
    story.done = true;
    story.playing = false;
    storyQueue?.stop();
    // 只写出了标题：回复被截断了。你开口打断的不算
    if (!r.interrupted) line.value = '（故事只写出了标题就停了：回复被截断了。可以在"我的 → 预设 → 功能 → 哄睡"里调大"最长回复"再试）';
    return;
  }
  if (mark.title) told.push({ title: mark.title, genre: story.genre });
  // 讲着讲着打开了长故事：这个讲完接着讲下一个
  const L = longGoing();
  if (L) {
    L.title = mark.title;
    longNext();
    return;
  }
  storyEnd();
}

// —— 长故事：按"哄睡 · 长故事"预设一段一段地写（开头 / 接着讲，加上这一段收不收尾），快读完了再写下一段；
//    一个故事讲完还没到时间就再讲一个，到时间了把正在讲的这个收尾。时间只在讲着的时候走（暂停时停） ——
/** 剩下没读的不到这么久就写下一段（写出第一句要几秒到十几秒，之后写得比读得快） */
const LONG_LEAD_MS = 45_000;
/** 还没量出来时按这个估计读得多快（字 / 秒，算标点）；讲满一分钟以后按实际读的 */
const LONG_RATE = 4.5;
/** 还没写过不收尾的一段时，估计一段多少字（"哄睡 · 长故事"预设里写的是一段 1000–1500 字） */
const LONG_PART_GUESS = 1250;
/** 讲完一个故事还剩不到这么久就不再讲新的 */
const LONG_MIN_NEW_MS = 60_000;
interface LongRun {
  /** 一共讲多久；0：长故事关掉了，讲完正在讲的这个就停 */
  targetMs: number;
  /** 已经讲了多久（暂停时不算） */
  playedMs: number;
  /** 已经开始读的字数（量读得多快） */
  heardChars: number;
  genre: string;
  /** 你说的原话（换一个科幻的）：只交给下一个故事的开头 */
  request?: string;
  /** 正在讲的这个故事：名字、讲了几段、多少字；open：上一段没收尾，还要接着讲 */
  title: string;
  parts: number;
  chars: number;
  open: boolean;
  /** 不收尾的那几段各写了多少字：估计一段多长，好知道哪一段该收尾 */
  sizes: number[];
  over: boolean;
}
const long = ref<LongRun | null>(null);
const longOpen = ref(false);
/** 还在讲的这一轮长故事（讲到时间了、关了的不算） */
const longGoing = (): LongRun | null => (long.value && !long.value.over ? long.value : null);
function newLongRun(min: number, genre: string, prev: LongRun | null = null): LongRun {
  return {
    targetMs: min * 60_000,
    playedMs: prev?.playedMs ?? 0,
    heardChars: prev?.heardChars ?? 0,
    genre,
    title: '',
    parts: 0,
    chars: 0,
    open: false,
    sizes: [...(prev?.sizes ?? [])],
    over: false,
  };
}
const longLabel = (m: number) => (m >= 60 ? `${m / 60} 小时` : `${m} 分钟`);
/** 读得多快（字 / 秒） */
function readRate(L: LongRun): number {
  return L.playedMs >= 60_000 && L.heardChars >= 200 ? (L.heardChars / L.playedMs) * 1000 : LONG_RATE;
}
/** 写好了、还没读到的字数 */
function unreadChars(): number {
  let n = 0;
  for (let i = Math.max(0, story.index + 1); i < story.sentences.length; i += 1) n += story.sentences[i]!.length;
  return n;
}
/** 读完写好的以后还剩多久、大约多少字 */
function longLeft(L: LongRun): { ms: number; chars: number } {
  const rate = readRate(L);
  const ms = L.targetMs - L.playedMs - (unreadChars() / rate) * 1000;
  return { ms, chars: Math.max(0, Math.round((ms / 1000) * rate)) };
}

/** 估计一段多少字：写过的不收尾的段的平均 */
const partChars = (L: LongRun) => (L.sizes.length ? L.sizes.reduce((a, b) => a + b, 0) / L.sizes.length : LONG_PART_GUESS);

/** 快读完了：接着写下一段（够不够再写一段决定这一段收不收尾），或者再讲一个；到时间了就停 */
function longNext() {
  const L = longGoing();
  if (!L || story.writing || !story.playing || mode.value !== 'story' || night.value) return;
  if ((unreadChars() / readRate(L)) * 1000 > LONG_LEAD_MS) return;
  const left = longLeft(L);
  const last = L.targetMs === 0 || left.chars <= partChars(L) * 1.5;
  if (L.open) void longPart(L, { first: false, last });
  else if (L.targetMs > 0 && left.ms >= LONG_MIN_NEW_MS) void longPart(L, { first: true, last });
  else storyEnd();
}

/** 场景任务里这一段的情况（只放数据；怎么讲在"哄睡 · 长故事"预设里） */
function longInput(L: LongRun, want: { first: boolean; last: boolean }, request?: string): string {
  const min = (ms: number) => Math.max(0, Math.round(ms / 60_000));
  const left = longLeft(L);
  const lines = [nowLine()];
  if (L.targetMs === 0) lines.push(`长故事：已经讲了 ${min(L.playedMs)} 分钟，${userName.value}把长故事关了，正在讲的这个故事讲完就停。`);
  else
    lines.push(
      `长故事：一共讲 ${min(L.targetMs)} 分钟，已经讲了 ${min(L.playedMs)} 分钟，` +
        (left.ms >= 30_000 ? `这一段开始时还剩大约 ${Math.max(1, min(left.ms))} 分钟（照你读的快慢，大约 ${Math.round(left.chars / 50) * 50} 字）。` : '时间到了。'),
    );
  // 照现在的时间，这个故事算上这一段还能讲几段（好安排故事走多远）
  const ahead = Math.max(2, Math.round(left.chars / partChars(L)));
  if (want.first) {
    if (L.genre) lines.push(`题材：${L.genre}。`);
    if (request) lines.push(`${userName.value}刚才说："${request}"。`);
    const genres = [...new Set(told.map((t) => t.genre).filter(Boolean))];
    if (!L.genre && !request && genres.length) lines.push(`今晚讲过的题材：${genres.join('、')}。`);
    if (told.length) lines.push(`今晚已经讲过：${told.map((t) => `《${t.title}》`).join('、')}。`);
  } else {
    lines.push(`正在讲：${L.title ? `《${L.title}》` : '上面这个故事'}，已经讲了 ${L.parts} 段（约 ${L.chars} 字），这是第 ${L.parts + 1} 段。`);
    const tail = story.sentences.slice(-3).join('');
    if (tail) lines.push(`上一段停在："${tail}"`);
  }
  if (!want.last) lines.push(`照现在的时间，这个故事算上这一段还能讲大约 ${ahead} 段。`);
  return lines.join('\n');
}

/** 写长故事的一段：first 是新故事的开头（第一行是《故事名》），last 是这个故事的最后一段 */
async function longPart(L: LongRun, want: { first: boolean; last: boolean }) {
  const run = storyRun;
  story.writing = true;
  const request = want.first ? L.request : undefined;
  L.request = undefined;
  const at = story.sentences.length;
  let mark: (typeof story.marks)[number] | null = null;
  if (want.first) {
    story.marks.push({ at, title: '', genre: L.genre });
    mark = story.marks[story.marks.length - 1]!;
  }
  const n = want.first ? 1 : L.parts + 1;
  /** 接着讲的段不该有故事名：开头是这个故事的名字才去掉（正文一开头提到的书名不当成故事名） */
  const split = (full: string) => {
    const p = splitTitle(full);
    return !want.first && p?.title && p.title !== L.title ? { title: '', body: full.trimStart() } : p;
  };
  const stream = new SentenceStream();
  const r = await askHer(want.first ? 'sleep-long-first' : 'sleep-long-next', longInput(L, want, request), {
    use: 'sleep-story-long',
    flags: [want.last ? 'sleep-long-last' : 'sleep-long-more'],
    cue: `长故事 · 第 ${n} 段`,
    userText: request,
    onText: (full) => {
      const parts = run === storyRun ? split(full) : null;
      if (!parts) return;
      if (mark && parts.title) mark.title = parts.title;
      addSentences(stream.feed(parts.body));
    },
  });
  if (run !== storyRun) return;
  story.writing = false;
  if (r === null) {
    // 写好的照常读完；还没有字时原因在字幕的位置，没接通的原因在提示条里
    if (story.sentences.length && llmStatus.value.live) storyIssue.value = `长故事没接着写下去：${lastFail || '没有写出来'}`;
    storyEnd();
    return;
  }
  const parts = split(r.text) ?? { title: mark?.title ?? '', body: r.text };
  if (mark && parts.title) mark.title = parts.title;
  addSentences(stream.flush(parts.body));
  const chars = story.sentences.slice(at).join('').length;
  if (!chars) {
    // 只写出了标题：回复被截断了。你开口打断的不算
    if (!r.interrupted) storyIssue.value = '这一段只写出了标题就停了：回复被截断了。可以在"我的 → 预设 → 功能 → 哄睡 · 长故事"里调大"最长回复"';
    if (mark) story.marks.pop();
    storyEnd();
    return;
  }
  if (want.first) {
    L.title = mark?.title ?? '';
    L.parts = 0;
    L.chars = 0;
    if (L.title) told.push({ title: L.title, genre: L.genre });
  }
  L.parts += 1;
  L.chars += chars;
  if (!want.last) L.sizes.push(chars);
  L.open = !want.last;
  longNext();
}

/**
 * 换长故事讲多久：讲着的这一轮跟着改（关掉时把正在讲的这个收尾就停）；
 * 讲着一个普通的故事时打开：这个讲完接着讲下一个，从现在开始算时间
 */
function setLong(m: number | null) {
  longMin.value = m;
  const L = longGoing();
  if (L) {
    L.targetMs = m ? m * 60_000 : 0;
    longNext();
    return;
  }
  const telling = story.sentences.length > 0 && !(story.done && story.index < 0);
  if (!m || !telling || mode.value !== 'story') return;
  const run = newLongRun(m, story.genre);
  run.title = shownStory.value?.title ?? '';
  long.value = run;
  story.done = false;
  longNext();
}

function toggleStory() {
  if (story.playing) {
    story.playing = false;
    stopSpeech();
    return;
  }
  // 还没写出第一句就暂停了：继续时接着等这一个，不重新讲
  if ((!story.sentences.length && !story.writing) || (story.done && story.index < 0)) {
    void newStory();
    return;
  }
  onActivity();
  readFrom(story.index < 0 ? 0 : story.index);
}
const storyEl = ref<HTMLElement | null>(null);
watch(
  () => story.index,
  (i) => {
    const el = storyEl.value?.querySelector<HTMLElement>(`[data-s="${i}"]`);
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  },
);

/**
 * 故事里开着麦时你说的话只当口令：换一个（可以带题材）、先停一下、接着讲。她不开口回你，故事照常讲。
 * 没听出是哪种就提示一句怎么说
 */
const voiceHint = ref('');
let hintTimer: ReturnType<typeof setTimeout> | undefined;
function hint(text: string) {
  voiceHint.value = text;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => (voiceHint.value = ''), 4000);
}
function storyCommand(said: string): boolean {
  const t = said.replace(/\s+/g, '');
  const genre = GENRES.find((g) => t.includes(g.label) || g.words.test(t))?.label;
  if (genre || /换|再(讲|来|说)|另(一|外)|下一个|别的|重新/.test(t)) {
    hint(genre ? `好，换一个${genre}的` : '好，换一个');
    void newStory({ genre, request: said.trim() });
  } else if (/暂停|停一下|停一停|先停|别讲|不想听|不听了|安静/.test(t)) {
    if (story.playing) toggleStory();
    hint('先停在这儿，说"接着讲"就继续');
  } else if (/继续|接着(讲|说)|往下(讲|说)/.test(t)) {
    if (!story.playing) toggleStory();
  } else if (/讲个|讲一个|来个|来一个|说个|想听|要听|故事/.test(t)) {
    hint('好，换一个');
    void newStory({ request: said.trim() });
  } else {
    hint('想换故事可以说"换一个科幻的"，想停就说"先停一下"');
  }
  return true;
}

// —— 连麦：说话她就听得到，小声回你；故事里只听口令 ——
const link = useMicLink({
  agent: 'sleep',
  chatId,
  character: her,
  userName,
  newSpeech: (o) => newSpeech({ onSentence: o.onSentence }),
  context: nowLine,
  herBusy: () => story.playing,
  onInterrupt: () => {
    if (story.playing) toggleStory();
  },
  autoWhisper: () => mode.value === 'mic' && whispers.value,
  onActivity,
  greet: () => mode.value === 'mic',
  onHeard: (text) => (mode.value === 'story' ? storyCommand(text) : false),
});
const typed = ref('');
function sendTyped() {
  const t = typed.value.trim();
  if (!t) return;
  typed.value = '';
  void link.say(t);
}
const linkStatus = computed(() => {
  const s = link.state;
  const p = her.value.pronoun;
  if (!s.on) return '没连着';
  if (s.her === 'speaking') return `${p}在小声说……`;
  if (s.her === 'thinking') return `${p}在想……`;
  if (s.you === 'recognizing') return '在听清你说的话……';
  if (s.you === 'speaking') return '在听你说……';
  if (s.input === 'type') return `打字和${p}说`;
  if (s.muted) return '你闭麦了';
  return `说话${p}就听得到`;
});
/** 麦克风、语音识别哪一步没接通：写明原因，点了去设置 */
const linkIssues = computed(() => {
  const s = link.state;
  const out: { text: string; to: string; icon: string }[] = [];
  // 挂断以后上一次的报错不留着（换到故事里没开麦时不该还挂着一条）
  if (!s.on) return out;
  if (s.micIssue) out.push({ text: s.micIssue, to: '/me/voice', icon: 'i-lucide-mic-off' });
  else if (s.sttIssue) out.push({ text: s.sttIssue, to: '/me/api?feature=stt', icon: 'i-lucide-ear-off' });
  return out;
});
/** 故事里：开着麦、真的在听 */
const listening = computed(() => link.state.on && link.state.input === 'auto');
/** 在点击里调用：麦克风权限要用户点过 */
function toggleVoiceCmd() {
  if (listening.value) {
    voiceCmd.value = false;
    void link.hangUp();
    return;
  }
  voiceCmd.value = true;
  if (link.state.on) link.setInput('auto');
  else link.connect();
}
const voiceLine = computed(() => {
  if (voiceHint.value) return voiceHint.value;
  if (!listening.value) return '';
  if (link.state.you === 'recognizing') return '在听清你说的话……';
  if (link.state.you === 'speaking') return '在听你说……';
  return '开着麦：说"换一个科幻的"就换，说"先停一下"就停';
});

// —— 连麦的画面："生图 · 哄睡"，竖图铺满整屏；没画好、没接通时是立绘 ——
const art = ref<GalleryItem | null>(null);
const artIssue = ref<{ text: string; settings: boolean } | null>(null);
const drawingNow = computed(() => gallery.isDrawing(her.value.id, 'sleep'));
const drawingText = computed(() => {
  const d = drawingNow.value;
  if (!d) return null;
  const what = d.moment === 'now' ? '这一刻' : '连麦的画面';
  return d.stage === 'queued' ? `${what}：排队等前一张画完` : d.stage === 'prompt' ? `${what}：正在写 tags` : `${what}：正在画`;
});
let autoNoted = false;
async function drawMoment(moment: 'mic' | 'now', priority: 'user' | 'auto', data: { vars: Record<string, string>; types: string[] }): Promise<void> {
  if (priority === 'auto') {
    const chk = gallery.autoCheck();
    if (!chk.ok) {
      // 没接通、自动画停着：只提示一次，不打扰
      if (!autoNoted && chk.reason !== '自动画关着') artIssue.value = { text: `画面先用立绘：${chk.reason}`, settings: /没接通|API 设置/.test(chk.reason) };
      autoNoted = true;
      return;
    }
  }
  const r = await gallery.draw({
    characterId: her.value.id,
    sceneId: 'sleep',
    moment,
    ...data,
    priority,
    locationId: location.value?.id ?? null,
    expression: 'sleepy',
    recent: chatId.value ? chat.recentByScope(chatId.value, 20, 'sleep') : [],
    size: 'portrait',
  });
  if (!r.ok) {
    if (!r.busy) artIssue.value = { text: `没画出来：${r.reason}`, settings: /没接通/.test(r.reason) };
    return;
  }
  artIssue.value = null;
  art.value = r.item;
}
/** 生图的类型：熄没熄灯（句子写在哄睡的生图预设里） */
const lightType = () => (lightsOff.value ? 'lights-off' : 'lights-on');
/** 连上麦：今天同一身睡衣画过的直接用，没有就画一张 */
function ensureArt() {
  if (art.value || drawingNow.value) return;
  const outfit = rhythm.outfitFor(her.value.id, 'sleep')?.name ?? null;
  const found = gallery.find(her.value.id, 'sleep', { moment: 'mic', today: true, outfit, size: 'portrait' })[0];
  if (found) {
    art.value = found;
    return;
  }
  void drawMoment('mic', 'auto', { vars: {}, types: [lightType()] });
}
function snap() {
  if (drawingNow.value) {
    showToast('正在画上一张，等一下');
    return;
  }
  const said = link.lastHer.value.text;
  void drawMoment('now', 'user', { vars: { sleep_said: said.slice(0, 60) }, types: [lightType()] });
}
function toggleAutoDraw() {
  gallery.autoDraw = !gallery.autoDraw;
  showToast(gallery.autoDraw ? '自动画图开了：连上麦时画一张' : '自动画图关了：点相机才画');
  if (gallery.autoDraw && mode.value === 'mic') {
    autoNoted = false;
    artIssue.value = null;
    ensureArt();
  }
}
async function previewArt() {
  const a = art.value;
  if (!a) return;
  const img = await shotViewerImage(a, { characterId: her.value.id, scene: 'sleep' });
  if (img) previewImages([img]);
  else showToast('本机找不到这张图了');
}

// —— 场景：背景换成挑的那个地方 ——
const scenePlace = ref<BackgroundPlace | null>(null);
/** 立绘在这个地方的位置记在哪、这个地方叫什么（挑地方时场景告诉这里） */
const sceneFigure = ref({ key: '', name: '' });
const immersion = ref<InstanceType<typeof SleepImmersion> | null>(null);
function onPlace(info: { place: BackgroundPlace; layoutKey: string; name: string }) {
  scenePlace.value = info.place;
  sceneFigure.value = { key: info.layoutKey, name: info.name };
}

// —— 立绘：每种画面各记各的位置和大小（立绘调试时在画面里拖）；label 给画面表里没登记的地方（自己从素材库选的）用 ——
const figure = computed(() => {
  if (mode.value === 'mic') return { key: 'sleep:mic', label: '连麦' };
  if (mode.value === 'story') return { key: 'sleep:story', label: '故事' };
  if (mode.value === 'scene' && sceneFigure.value.key) return { key: sceneFigure.value.key, label: `场景 · ${sceneFigure.value.name}` };
  return { key: 'sleep', label: '选怎么睡' };
});

// —— 进入、离开一种画面 ——
/** 在点击里调用：麦克风权限、恢复音频都要用户点过 */
function enter(m: Exclude<Mode, 'home'>) {
  night.value = false;
  asleep.value = false;
  line.value = '';
  mode.value = m;
  if (m === 'mic') {
    link.connect();
    ensureArt();
  } else if (m === 'story') {
    // 语音识别没接通时不硬开麦（不然一进来就是一条报错），点题材一样能换
    if (voiceCmd.value && ai.status('stt').live) link.connect();
    void newStory();
  }
}
/** 回到卧室选别的：连麦挂断、故事和场景停下；白噪音和音乐照常 */
async function leave() {
  mode.value = 'home';
  night.value = false;
  scenePlace.value = null;
  sceneFigure.value = { key: '', name: '' };
  genreOpen.value = false;
  longOpen.value = false;
  storyRun += 1;
  story.playing = false;
  story.writing = false;
  long.value = null;
  await link.hangUp();
  stopSpeech();
  await stopWriting();
}
function reconnect() {
  night.value = false;
  link.connect();
  ensureArt();
}

// —— 白噪音、音乐开始放了就开始计时；渐弱时自动换下一首不算，渐弱时你点了播放（不再变小）算 ——
watch(
  () => (ambience.state.playing && !ambience.state.fading) || (sleepMusic.state.playing && !sleepMusic.state.fading),
  (on) => {
    if (on) onActivity();
  },
);

// —— 定时：到点她说最后一句晚安，挂断连麦，白噪音和音乐渐弱，她也睡着 ——
const sleepAt = ref<number | null>(null);
const now = ref(Date.now());
let tickAt = Date.now();
const clockTimer = setInterval(() => {
  const t = Date.now();
  // 长故事的时间只在讲着的时候走；后台时计时器一分钟才走一次，挂起很久回来的那一下不算
  const dt = t - tickAt;
  tickAt = t;
  now.value = t;
  if (long.value && story.playing && mode.value === 'story' && !night.value && dt < 90_000) {
    long.value.playedMs += dt;
    longNext();
  }
  if (sleepAt.value !== null && now.value >= sleepAt.value) void goNight(true);
}, 1000);
function armTimer() {
  if (sleepAt.value === null && timerMin.value) sleepAt.value = Date.now() + timerMin.value * 60_000;
}
watch(timerMin, (m) => {
  if (sleepAt.value !== null || ambience.state.playing || story.playing || link.state.on || sleepMusic.state.playing || mode.value === 'scene') sleepAt.value = m ? Date.now() + m * 60_000 : null;
});
const remaining = computed(() => {
  if (sleepAt.value === null) return '';
  const s = Math.max(0, Math.round((sleepAt.value - now.value) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
});
/** say：她要不要再说一句晚安（定时到了要；场景里她已经说过最后一段了，不用） */
async function goNight(say: boolean) {
  sleepAt.value = null;
  night.value = true;
  genreOpen.value = false;
  longOpen.value = false;
  storyRun += 1;
  story.playing = false;
  story.writing = false;
  long.value = null;
  await immersion.value?.halt();
  // 连麦挂断（她说到一半的只留说出口的），麦克风关掉
  await link.hangUp();
  stopSpeech();
  await stopWriting();
  lightsOff.value = true;
  if (say) {
    line.value = '';
    if (llmStatus.value.live) await herSays('sleep-end', `${nowLine()}定时到了。`, { cue: '晚安', speedFactor: 0.8 });
  }
  // 说完晚安以后不再重新开始计时
  sleepAt.value = null;
  asleep.value = true;
  await Promise.all([ambience.fadeOut(45), sleepMusic.fadeOut(45)]);
}
/** 还醒着：画面回来（连麦已经挂了，要再连一次） */
function wake() {
  night.value = false;
  asleep.value = false;
}

// —— 明早叫醒：主动消息里这个角色的"叫醒来电" ——
const wakeCall = computed({
  get: () => {
    const p = her.value.proactive;
    return p.enabled && p.allowCalls && p.triggers.includes('wake-call');
  },
  set: (on: boolean) => {
    const p = her.value.proactive;
    if (on) {
      p.enabled = true;
      p.allowCalls = true;
      if (!p.triggers.includes('wake-call')) p.triggers.push('wake-call');
    } else {
      p.triggers = p.triggers.filter((t) => t !== 'wake-call');
    }
  },
});

onBeforeUnmount(() => {
  clearInterval(clockTimer);
  clearTimeout(hintTimer);
  link.dispose();
  if (chat.streams[chatId.value]) chat.stop(chatId.value);
  stopSpeech();
  ambience.stop();
  sleepMusic.stop();
});

/** 提示条：「哄睡」没接通（三种画面都要用）；连麦里她没回上；没有声音 */
const notices = computed(() => {
  const out: { text: string; to: string; icon: string }[] = [];
  if (!llmStatus.value.live) out.push({ text: `「哄睡」还没接通：${llmStatus.value.reason}`, to: '/me/api?feature=sleep', icon: 'i-lucide-plug-zap' });
  else if (mode.value === 'mic' && link.state.llmIssue) out.push({ text: link.state.llmIssue, to: '/me/api?feature=sleep', icon: 'i-lucide-plug-zap' });
  if (!voiceLive.value || voiceError.value) out.push({ text: voiceError.value || `没有声音：语音合成还没接通，或者还没给${her.value.name}选音色（字幕照常）`, to: '/me/voice', icon: 'i-lucide-volume-x' });
  return out;
});

const shownLine = computed<Said | string>(() => {
  if (asleep.value) return '（呼吸声）……';
  if (writing.value && !line.value) return '';
  return line.value ? line.said.value : '今晚想怎么睡？';
});
const modeLabel = computed(() => MODES.find((m) => m.id === mode.value)?.label ?? '');
/** 左上角：长故事讲了几分钟 / 一共几分钟 */
const longProgress = computed(() => {
  const L = long.value;
  if (!L || (L.over && !story.playing)) return '';
  const played = Math.floor(L.playedMs / 60_000);
  return L.targetMs ? `长故事 ${played}/${Math.round(L.targetMs / 60_000)} 分钟` : `长故事 ${played} 分钟 · 讲完这个就停`;
});
/** 长故事面板下面的一句：怎么讲；定时比长故事先到时说一声 */
const longNote = computed(() => {
  const m = longMin.value;
  if (!m) return `讲一个就停。打开长故事，${her.value.pronoun}一段一段接着写、边写边读，讲完一个还没到时间就再讲一个`;
  const parts = [`连着讲 ${longLabel(m)}：一段一段接着写，讲完一个还没到时间就再讲一个；暂停时不算时间`];
  if (timerMin.value && timerMin.value < m) parts.push(`定时是 ${timerMin.value} 分钟，到点会先停（定时在卧室里改）`);
  return parts.join('。');
});
function toggleLongPanel() {
  longOpen.value = !longOpen.value;
  if (longOpen.value) genreOpen.value = false;
}
function toggleGenrePanel() {
  genreOpen.value = !genreOpen.value;
  if (genreOpen.value) longOpen.value = false;
}
</script>

<template>
  <SceneShell
    scene-id="sleep"
    :bare="mode !== 'home'"
    :hide-mode="mode !== 'home'"
    :title="mode === 'home' ? undefined : `哄睡 · ${modeLabel}`"
    :back="mode === 'home' ? null : leave"
    :dim="lightsOff ? 0.55 : 0.15"
    :rain="mode !== 'scene' && sleepAudio.raining.value"
    :tod="mode === 'scene' ? (lightsOff ? 'late' : 'night') : undefined"
    :background-location="scenePlace ?? undefined"
    :expression="mode === 'scene' && !night ? undefined : asleep || lightsOff ? 'sleep' : 'sleepy'"
    :line="shownLine"
    :typing="writing && mode === 'home'"
    :layout="mode === 'home' ? { left: 50, bottom: 40, height: 50 } : SLEEP_FULL_LAYOUT"
    :layout-key="figure.key"
    :layout-label="figure.label"
    :hide-figure="mode === 'mic' && !!art"
    :drawing="mode === 'mic' ? drawingText : null"
  >
    <template #actions>
      <template v-if="mode === 'mic' && !night">
        <button
          type="button"
          class="pill-btn"
          :class="{ off: !gallery.autoDraw }"
          :aria-pressed="gallery.autoDraw"
          :aria-label="gallery.autoDraw ? '自动画图：开（点一下关掉）' : '自动画图：关（点一下打开）'"
          @click="toggleAutoDraw"
        >
          <span :class="gallery.autoDraw ? 'i-lucide-image' : 'i-lucide-image-off'" />
        </button>
        <button type="button" class="pill-btn" :disabled="drawingNow?.priority === 'user'" :aria-label="`画${her.pronoun}此刻的样子`" data-testid="sleep-snap" @click="snap">
          <span :class="drawingNow?.priority === 'user' ? 'i-lucide-loader-circle spin' : 'i-lucide-camera'" />
        </button>
      </template>
      <button class="lamp" :class="{ off: lightsOff }" :aria-label="lightsOff ? '开灯' : '熄灯'" @click="lightsOff = !lightsOff">
        <span :class="lightsOff ? 'i-lucide-lamp' : 'i-lucide-lamp-desk'" />{{ lightsOff ? '开灯' : '熄灯' }}
      </button>
    </template>

    <!-- 全屏的三种画面 -->
    <template v-if="mode !== 'home'" #overlay>
      <!-- 场景：挑地方 + 沉浸画面 -->
      <SleepImmersion
        v-if="mode === 'scene'"
        v-show="!night"
        ref="immersion"
        :character="her"
        :chat-id="chatId"
        :user-name="userName"
        :speak="() => newSpeech({ speedFactor: 0.9 })"
        :stop-speech="stopSpeech"
        :context="nowLine"
        @place="onPlace"
        @activity="onActivity"
        @night="goNight(false)"
      >
        <template #dock><SleepAudioDock compact /></template>
      </SleepImmersion>

      <div v-else-if="!night" class="full" :data-testid="`sleep-${mode}`">
        <!-- 连麦：画好的图铺满整屏 -->
        <Transition name="art-swap">
          <button v-if="mode === 'mic' && art" :key="art.id" type="button" class="full-art" :aria-label="`看大图：${art.title}`" @click="previewArt">
            <AssetImg :asset-key="art.assetKey" :url="art.url" :alt="art.title" />
          </button>
        </Transition>
        <div class="shade bottom" aria-hidden="true" />

        <!-- 左上：在做什么、还剩多久，和没接通之类的提示 -->
        <div class="info-col">
          <div class="info-card">
            <template v-if="mode === 'mic'">
              <span v-if="link.state.on" class="live-dot" />
              <span class="shrink-0">{{ link.state.on ? '连麦中' : '连麦' }}</span>
              <span v-if="link.state.on" class="num shrink-0">{{ clock(link.state.seconds) }}</span>
              <span class="dot" /><span class="truncate" data-testid="mic-status">{{ linkStatus }}</span>
            </template>
            <template v-else>
              <span class="i-lucide-book-heart shrink-0 text-accent-ink" />
              <span class="truncate">{{ shownStory?.title ? `《${shownStory.title}》` : '睡前故事' }}</span>
              <template v-if="shownStory?.genre"><span class="dot" /><span class="shrink-0">{{ shownStory.genre }}</span></template>
              <template v-if="longProgress"><span class="dot" /><span class="num shrink-0" data-testid="story-long-progress">{{ longProgress }}</span></template>
            </template>
            <template v-if="remaining"><span class="dot" /><span class="num shrink-0">还剩 {{ remaining }}</span></template>
          </div>
          <button v-for="(x, i) in notices" :key="`n${i}`" type="button" class="mini-notice" @click="router.push(x.to)">
            <span :class="x.icon" class="shrink-0" /><span class="flex-1 min-w-0 text-left">{{ x.text }}</span><span class="text-accent-ink shrink-0">去设置</span>
          </button>
          <button v-for="(x, i) in linkIssues" :key="`l${i}`" type="button" class="mini-notice bad" @click="router.push(x.to)">
            <span :class="x.icon" class="shrink-0" /><span class="flex-1 min-w-0 text-left">{{ x.text }}</span><span class="shrink-0 underline">去设置</span>
          </button>
          <button v-if="mode === 'mic' && artIssue" type="button" class="mini-notice" :disabled="!artIssue.settings" @click="router.push('/me/api?feature=image')">
            <span class="i-lucide-image-off shrink-0" /><span class="flex-1 min-w-0 text-left">{{ artIssue.text }}</span><span v-if="artIssue.settings" class="text-accent-ink shrink-0">去设置</span>
          </button>
        </div>

        <!-- 连麦 -->
        <div v-if="mode === 'mic'" class="bottom">
          <div v-if="link.state.on" class="captions" aria-live="polite">
            <SaidLine v-for="c in link.state.captions.slice(-3)" :key="c.id" v-slot="{ text, waiting, can, tap }" :said="link.captionSaid(c)" :side="c.who === 'her' ? 'her' : 'me'" class="cap">
              <p :class="[c.who, { pending: c.pending }]" :role="can ? 'button' : undefined" :tabindex="can ? 0 : undefined" @click="tap" @keydown.enter="tap">
                <b>{{ c.who === 'her' ? her.name : '我' }}：</b>{{ waiting ? '……' : text }}
              </p>
            </SaidLine>
            <p v-if="!link.state.captions.length" class="you">{{ her.pronoun }}在听……</p>
          </div>
          <p v-if="link.state.hint" class="float-line">{{ link.state.hint }}</p>
          <button v-if="link.state.on && link.state.needTap && link.state.input !== 'type'" type="button" class="tap" @click="link.tapToListen()">
            <span class="i-lucide-mic" />浏览器要先点一下才能听你说话：点这里
          </button>
          <form v-if="link.state.on && link.state.input === 'type'" class="own" @submit.prevent="sendTyped">
            <input v-model="typed" class="own-input" :placeholder="`小声跟${her.pronoun}说……`" :aria-label="`跟${her.name}说`" enterkeyhint="send" />
            <button type="submit" class="own-send" :disabled="!typed.trim()" aria-label="说"><span class="i-lucide-send-horizontal" /></button>
          </form>
          <Waveform
            v-if="link.state.on"
            :level="link.state.her === 'speaking' ? level : link.state.muted ? 0 : link.state.youLevel"
            :tone="link.state.her === 'speaking' ? 'var(--accent)' : 'rgba(255,255,255,0.7)'"
            :bars="25"
          />
          <div class="bar">
            <SleepAudioDock compact />
            <span class="flex-1" />
            <template v-if="link.state.on">
              <button type="button" class="round" :class="{ on: link.state.muted }" :disabled="link.state.input === 'type'" :aria-label="link.state.muted ? '开麦' : '闭麦'" @click="link.setMuted(!link.state.muted)">
                <span :class="link.state.muted ? 'i-lucide-mic-off' : 'i-lucide-mic'" />
              </button>
              <button type="button" class="round" :aria-label="link.state.input === 'type' ? '改成说话' : '打字'" data-testid="mic-input" @click="link.setInput(link.state.input === 'type' ? 'auto' : 'type')">
                <span :class="link.state.input === 'type' ? 'i-lucide-audio-lines' : 'i-lucide-keyboard'" />
              </button>
              <button type="button" class="round hang" aria-label="挂断连麦" data-testid="mic-hangup" @click="link.hangUp()"><span class="i-lucide-phone-off" /></button>
            </template>
            <button v-else type="button" class="bar-btn end" data-testid="mic-connect" @click="reconnect"><span class="i-lucide-headphones" />和{{ her.name }}连麦</button>
          </div>
        </div>

        <!-- 故事：字半透明地浮在画面上 -->
        <div v-else class="bottom">
          <div ref="storyEl" class="story serif" :class="{ idle: !story.playing }">
            <template v-if="story.sentences.length">
              <template v-for="(s, i) in story.sentences" :key="i">
                <span v-if="titleAt[i]" class="next-title">《{{ titleAt[i] }}》</span>
                <span :data-s="i" :class="{ now: i === story.index, read: story.index >= 0 && i < story.index }">{{ s }}</span>
              </template>
            </template>
            <span v-else-if="writing">{{ her.pronoun }}在想今晚讲什么……</span>
            <span v-else>{{ line.value || `点 ▶ 让${her.pronoun}现编一个睡前故事，一边写一边读给你听。` }}</span>
          </div>
          <div v-if="genreOpen" class="genres" role="group" aria-label="换一个题材">
            <button type="button" class="genre" @click="newStory()"><span class="i-lucide-dices" />随便</button>
            <button v-for="g in GENRES" :key="g.label" type="button" class="genre" :class="{ on: story.genre === g.label }" @click="newStory({ genre: g.label })">{{ g.label }}</button>
          </div>
          <template v-if="longOpen">
            <div class="genres" role="group" aria-label="长故事讲多久" data-testid="story-long-options">
              <button type="button" class="genre" :class="{ on: !longMin }" :aria-pressed="!longMin" @click="setLong(null)">讲一个</button>
              <button v-for="m in LONG_MINUTES" :key="m" type="button" class="genre num" :class="{ on: longMin === m }" :aria-pressed="longMin === m" @click="setLong(m)">
                {{ longLabel(m) }}
              </button>
            </div>
            <p class="float-line">{{ longNote }}</p>
          </template>
          <p v-if="storyIssue" class="float-line" data-testid="story-issue">{{ storyIssue }}</p>
          <p v-if="voiceLine" class="float-line" data-testid="story-voice">{{ voiceLine }}</p>
          <Waveform v-if="story.playing && speaking" :level="level" tone="rgba(255,255,255,0.7)" />
          <div class="bar">
            <SleepAudioDock />
            <span class="flex-1" />
            <button type="button" class="bar-btn icon" :class="{ on: listening }" :aria-pressed="listening" :aria-label="listening ? '语音口令：开着（说一句就换故事）' : '语音口令：关着'" data-testid="story-mic" @click="toggleVoiceCmd">
              <span :class="listening ? 'i-lucide-mic' : 'i-lucide-mic-off'" />
            </button>
            <button
              type="button"
              class="bar-btn icon"
              :class="{ on: longOpen || !!longMin }"
              :aria-expanded="longOpen"
              :aria-label="longMin ? `长故事：连着讲 ${longLabel(longMin)}` : '长故事：关着（讲一个就停）'"
              data-testid="story-long"
              @click="toggleLongPanel"
            >
              <span class="i-lucide-hourglass" />
            </button>
            <button type="button" class="bar-btn" :class="{ on: genreOpen }" :aria-expanded="genreOpen" data-testid="story-genre" @click="toggleGenrePanel"><span class="i-lucide-shuffle" />换一个</button>
            <button type="button" class="round play" :aria-label="story.playing ? '暂停' : '播放'" data-testid="story-play" @click="toggleStory">
              <span :class="story.playing ? 'i-lucide-pause' : 'i-lucide-play'" />
            </button>
          </div>
        </div>
      </div>

      <!-- 定时到了、说了晚安：暗下来，她说完最后一句就睡着 -->
      <Transition name="fade">
        <div v-if="night" class="night" data-testid="sleep-night">
          <SaidLine v-slot="{ text, waiting, can, tap }" :said="line.said.value" class="night-said">
            <p class="night-line serif" :role="can ? 'button' : undefined" :tabindex="can ? 0 : undefined" @click="tap" @keydown.enter="tap">{{ (!waiting && text) || (asleep ? '（呼吸声）……' : '……') }}</p>
          </SaidLine>
          <p v-if="asleep" class="night-sub">晚安。声音会慢慢变小。</p>
          <button type="button" class="bar-btn" @click="wake"><span class="i-lucide-sun-dim" />我还醒着</button>
        </div>
      </Transition>
    </template>

    <!-- 卧室：选怎么睡 -->
    <button v-for="(x, i) in notices" :key="i" type="button" class="notice" @click="router.push(x.to)">
      <span :class="x.icon" class="shrink-0" />
      <span class="flex-1 min-w-0 text-left">{{ x.text }}</span>
      <span class="text-accent-ink shrink-0">去设置</span>
    </button>
    <div class="modes">
      <button v-for="m in MODES" :key="m.id" type="button" class="mode press" :data-mode="m.id" @click="enter(m.id)">
        <span class="mode-icon"><span :class="m.icon" /></span>
        <span class="text-[14.5px] font-600">{{ m.label }}</span>
        <span class="mode-desc">{{ m.desc }}</span>
      </button>
    </div>
    <p class="text-[12px] text-ink-3 mt-2 mb-0">进去以后白噪音（能叠呼吸声）和音乐在左下角，换着玩声音不断。</p>

    <div class="mt-3.5">
      <div class="text-[12.5px] text-ink-3 mb-1.5">
        定时（到点{{ her.pronoun }}说晚安、挂断连麦，声音慢慢变小，{{ her.pronoun }}也会睡着）<span v-if="remaining" class="num text-accent-ink"> · 还剩 {{ remaining }}</span>
      </div>
      <div class="flex gap-2">
        <button v-for="t in [15, 30, 60]" :key="t" class="chip-opt num" :class="{ on: timerMin === t }" @click="timerMin = t">{{ t }} 分钟</button>
        <button class="chip-opt" :class="{ on: timerMin === null }" @click="timerMin = null">不定时</button>
      </div>
    </div>
    <div class="mt-3.5">
      <div class="text-[12.5px] text-ink-3 mb-1.5">故事讲多久（长故事：一段一段接着写，讲完一个还没到时间就再讲一个）</div>
      <div class="flex gap-1.5 flex-wrap" data-testid="sleep-long-options">
        <button class="chip-opt tight" :class="{ on: !longMin }" @click="setLong(null)">讲一个</button>
        <button v-for="m in LONG_MINUTES" :key="m" class="chip-opt tight num" :class="{ on: longMin === m }" @click="setLong(m)">{{ longLabel(m) }}</button>
      </div>
    </div>
    <label class="flex items-center justify-between gap-3 mt-3.5">
      <span class="text-[14px]">连麦时你安静久了，{{ her.pronoun }}偶尔小声说一句</span>
      <van-switch v-model="whispers" size="22px" />
    </label>
    <div class="flex items-center justify-between gap-3 mt-3.5">
      <div>
        <div class="text-[14px]">明早 {{ env.settings.wakeTime }} {{ her.pronoun }}打电话叫醒你</div>
        <div class="text-[12px] text-ink-3">主动消息里的"叫醒来电"；安卓：精确闹钟 + 全屏来电，iPhone：推送点开接听</div>
      </div>
      <van-switch v-model="wakeCall" size="22px" />
    </div>
  </SceneShell>
</template>

<style scoped>
.lamp {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 38px;
  padding: 0 12px;
  border-radius: 99px;
  background: var(--glass);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  font-size: 13px;
  color: #f2c98a;
}
.lamp.off {
  color: var(--ink-3);
}
.pill-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  border-radius: 99px;
  background: var(--glass);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--accent-ink);
  font-size: 16px;
}
.pill-btn.off {
  color: var(--ink-3);
}
.pill-btn:disabled {
  opacity: 0.7;
}

/* —— 卧室：选怎么睡 —— */
.notice {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin-bottom: 10px;
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 12.5px;
}
/* 三种睡法排成一行 */
.modes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.mode {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  padding: 12px 6px 10px;
  border-radius: 16px;
  background: var(--panel);
  color: var(--ink);
  text-align: center;
}
.mode-desc {
  max-width: 100%;
  font-size: 11px;
  line-height: 1.35;
  color: var(--ink-3);
}
.mode-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 20px;
  flex-shrink: 0;
}
.chip-opt {
  height: 32px;
  padding: 0 12px;
  border-radius: 99px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 13px;
  white-space: nowrap;
  flex-shrink: 0;
}
.chip-opt.on {
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
/* 一排五个（故事讲多久）：窄一点，手机上放得下一排 */
.chip-opt.tight {
  padding: 0 10px;
}

/* —— 全屏的画面 —— */
.full {
  position: absolute;
  inset: 0;
  overflow: hidden;
}
.full-art {
  position: absolute;
  inset: 0;
  display: block;
  padding: 0;
  border: 0;
  background: #000;
  cursor: zoom-in;
  overflow: hidden;
}
.full-art :deep(.asset-img) {
  object-position: 50% 22%;
  transform-origin: 50% 30%;
  animation: drift 40s ease-in-out infinite alternate;
}
@keyframes drift {
  to {
    transform: scale(1.06);
  }
}
.art-swap-enter-active,
.art-swap-leave-active {
  transition: opacity 1s ease;
}
.art-swap-enter-from,
.art-swap-leave-to,
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.8s ease;
}
.shade.bottom {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 340px;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.55), transparent);
  pointer-events: none;
}
.info-col {
  position: absolute;
  z-index: 9;
  top: calc(var(--safe-top) + 58px);
  left: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.info-card {
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 5px 11px;
  border-radius: 99px;
  background: var(--veil);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  font-size: 12px;
  color: var(--ink-2);
}
.info-card .dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.5;
  flex-shrink: 0;
}
.live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--good);
  flex-shrink: 0;
  animation: live 1.6s ease-in-out infinite;
}
@keyframes live {
  50% {
    opacity: 0.35;
  }
}
.mini-notice {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 10px;
  border-radius: 12px;
  background: var(--glass);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1.4;
}
.mini-notice.bad {
  border-color: color-mix(in srgb, var(--bad) 45%, transparent);
  color: var(--ink);
}

.bottom {
  position: absolute;
  z-index: 10;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 10px calc(var(--safe-bottom) + 10px);
}
/* 最下面一排：左边是白噪音和音乐，右边是这种画面自己的按钮；浮出来的面板按这一排定位 */
.bar {
  position: relative;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 46px;
}
.bar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 38px;
  height: 38px;
  padding: 0 13px;
  border-radius: 99px;
  background: var(--glass);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink-2);
  font-size: 13px;
  white-space: nowrap;
  flex-shrink: 0;
}
.bar-btn.icon {
  padding: 0;
  font-size: 16px;
}
.bar-btn.on {
  color: var(--accent-ink);
  border-color: var(--accent-line);
}
.bar-btn.end {
  color: var(--on-accent);
  background: var(--accent);
  border-color: transparent;
  font-weight: 600;
}
.round {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: var(--glass-strong);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  font-size: 20px;
  flex-shrink: 0;
}
.round.on {
  background: var(--ink);
  color: var(--bg);
}
.round.hang {
  background: #e5484d;
  border-color: transparent;
  color: #fff;
}
.round.play {
  background: var(--accent);
  border-color: transparent;
  color: var(--on-accent);
}
.round:disabled {
  opacity: 0.45;
}

/* 连麦的字幕、故事的正文：半透明，压在画面上 */
.captions,
.story {
  padding: 10px 14px;
  border-radius: 18px;
  background: rgba(12, 12, 22, 0.34);
  border: 1px solid rgba(255, 255, 255, 0.08);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  color: rgba(255, 255, 255, 0.9);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}
.captions {
  max-height: 26vh;
  overflow-y: auto;
}
.captions p {
  margin: 0 0 4px;
  font-size: 14px;
  line-height: 1.6;
}
.captions p:last-child {
  margin-bottom: 0;
}
.captions p.you {
  color: rgba(255, 255, 255, 0.62);
}
.captions p.pending {
  opacity: 0.6;
}
/* 点开字幕里的一句：下面那一排靠左放 */
.cap,
.cap :deep(.said-tools) {
  align-items: flex-start;
  justify-content: flex-start;
}
.cap {
  margin-bottom: 4px;
}
.captions b {
  font-weight: 600;
}
.story {
  max-height: 34vh;
  overflow-y: auto;
  font-size: 15.5px;
  line-height: 1.95;
  color: rgba(255, 255, 255, 0.62);
  /* 上下两头淡出去：字像浮在画面上，而不是装在框里 */
  -webkit-mask-image: linear-gradient(to bottom, transparent, #000 14%, #000 86%, transparent);
  mask-image: linear-gradient(to bottom, transparent, #000 14%, #000 86%, transparent);
  padding-block: 20px;
  scrollbar-width: none;
}
.story::-webkit-scrollbar {
  display: none;
}
.story .read {
  color: rgba(255, 255, 255, 0.42);
}
.story .now {
  color: #fff;
}
.story.idle {
  color: rgba(255, 255, 255, 0.8);
}
/* 长故事里下一个故事的名字 */
.story .next-title {
  display: block;
  margin: 14px 0 4px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.82);
}
.genres {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  animation: rise 0.2s var(--ease) both;
}
.genre {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 32px;
  padding: 0 12px;
  border-radius: 99px;
  background: var(--glass-strong);
  border: 1px solid var(--glass-line);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--ink);
  font-size: 13px;
}
.genre.on {
  border-color: var(--accent-line);
  color: var(--accent-ink);
}
.float-line {
  margin: 0;
  padding: 0 4px;
  font-size: 12.5px;
  line-height: 1.5;
  color: rgba(255, 255, 255, 0.78);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
}
.tap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  padding: 9px 14px;
  border-radius: 99px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 13px;
}
.own {
  display: flex;
  gap: 8px;
}
.own-input {
  flex: 1;
  min-width: 0;
  height: 42px;
  padding: 0 16px;
  border-radius: 21px;
  border: 1px solid var(--glass-line);
  background: var(--glass-strong);
  color: var(--ink);
  outline: none;
  font-size: 16px;
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}
.own-send {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  flex-shrink: 0;
}
.own-send:disabled {
  opacity: 0.5;
}

/* —— 睡着了 —— */
.night {
  position: absolute;
  z-index: 30;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 0 28px calc(var(--safe-bottom) + 56px);
  background: linear-gradient(to top, rgba(0, 0, 0, 0.82), rgba(0, 0, 0, 0.5));
  text-align: center;
}
.night-said {
  align-items: center;
}
.night-line {
  margin: 0;
  font-size: 17px;
  line-height: 1.8;
  color: rgba(255, 255, 255, 0.86);
}
.night-sub {
  margin: 0 0 8px;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.5);
}
.spin {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
