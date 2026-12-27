import { getScene, inviteGameLabel, restActivity, type Character, type MessagePart, type VideoHit } from '@app/shared';
import { computed, onBeforeUnmount, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showToast } from 'vant';
import { assetUrl } from '@/services/assets';
import { searchBili } from '@/services/bilibili';
import { previewImages } from '@/services/imageViewer';
import { shotViewerImages } from '@/services/redraw';
import { useChatStore } from '@/stores/chat';
import { useToyStore } from '@/stores/toys';
import { parseVideoLink, PLATFORM_LABEL } from '@/utils/videoLink';

/**
 * 消息里各种卡片做的事：放语音、接电话和回拨、答应邀请、找片源、连玩具、看大图。
 * 样子有两份，都用这里的：components/chat/PartCard.vue（平时）、components/chat/wechat/（对话专注主题）。
 */
export function usePartCard(props: { part: MessagePart; character: Character }) {
  const showTranscript = ref(false);
  const chatStore = useChatStore();
  /** 照片：识图正在看 / 看到了 / 没看成 */
  const photoState = computed<'looking' | 'seen' | 'failed' | 'idle'>(() => {
    const p = props.part;
    if (p.type !== 'image' || !p.photo) return 'idle';
    if (p.seen) return 'seen';
    if (p.assetKey && chatStore.lookingKeys.has(p.assetKey)) return 'looking';
    return p.seenError ? 'failed' : 'idle';
  });
  const playing = ref(false);
  const MEAL: Record<string, string> = { breakfast: '早饭', lunch: '午饭', dinner: '晚饭', snack: '加餐' };

  /** 配图卡片右下角：画到哪一步；画好的写实际出图的模型，没有真图的（演示聊天里的）写"示意图" */
  const imageState = computed<'error' | 'drawing' | 'done' | 'placeholder'>(() => {
    const p = props.part;
    if (p.type !== 'image' || p.error) return 'error';
    if (!p.generated) return 'drawing';
    return p.assetKey ? 'done' : 'placeholder';
  });
  const imageLabel = computed(() => {
    const p = props.part;
    if (p.type !== 'image') return '';
    return { error: '点开重画', drawing: '生成中', done: p.model || '已生成', placeholder: '示意图' }[imageState.value];
  });

  const bars = computed(() => {
    if (props.part.type !== 'voice') return [];
    const n = Math.min(18, Math.max(6, Math.round(props.part.durationMs / 600)));
    return Array.from({ length: n }, (_, i) => 30 + ((i * 37) % 60));
  });

  /** 装修小屋的照片：点开看大图 */
  async function previewPhoto() {
    const p = props.part;
    if (p.type !== 'game' || p.game !== 'decor' || !p.photo) return;
    const url = await assetUrl(p.photo);
    if (url) previewImages([url]);
    else showToast('本机找不到这张照片了');
  }

  /** 创意工坊给她看的画：点开看大图 */
  async function previewWork() {
    const p = props.part;
    if (p.type !== 'game' || p.game !== 'workshop' || !p.photo) return;
    const url = await assetUrl(p.photo);
    if (url) previewImages([url]);
    else showToast('本机找不到这张画了');
  }

  /** 饭卡里你拍的饭照：点开看大图 */
  async function previewMealPhoto() {
    const p = props.part;
    if (p.type !== 'meal' || !p.photo) return;
    const url = await assetUrl(p.photo);
    if (url) previewImages([url]);
    else showToast('本机找不到这张照片了');
  }
  const WAY: Record<string, string> = { cook: '自己做', buy: '去买', bento: '带便当' };
  /** 饭卡上"怎么吃的"：共同吃饭 / 各吃各的，按计划怎么来的 */
  const mealHow = computed(() => {
    const p = props.part;
    if (p.type !== 'meal' || !p.how) return '';
    if (p.how === 'solo') return '各吃各的';
    return p.plan ? `共同吃饭 · 按计划${WAY[p.plan.way] ?? ''}` : '共同吃饭';
  });

  /** 约会回忆：每种回法选了几次 */
  const datePicks = computed(() => {
    const p = props.part;
    if (p.type !== 'date' || !p.picks) return '';
    return Object.entries(p.picks)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${k} ${n}`)
      .join(' · ');
  });

  /** 学习卡片、饭卡、约会回忆里这次画的图：点一张从它开始翻 */
  async function previewShots(start: number) {
    const p = props.part;
    if ((p.type !== 'study' && p.type !== 'meal' && p.type !== 'date') || !p.images?.length) return;
    // 图库里还有的那几张能重新生成（重画后卡片跟着换）
    const { images, start: at } = await shotViewerImages(p.images, Math.min(start, p.images.length - 1), { characterId: props.character.id, scene: p.type });
    if (images.length) previewImages(images, { startPosition: at });
    else showToast('本机找不到这几张图了');
  }

  let audio: HTMLAudioElement | null = null;
  let playback = 0;
  function stopVoice() {
    playback += 1;
    audio?.pause();
    audio = null;
    playing.value = false;
  }
  onBeforeUnmount(stopVoice);

  async function playVoice() {
    if (playing.value) return stopVoice();
    if (props.part.type !== 'voice' || !props.part.assetKey) {
      showToast('这条语音没有录音文件');
      return;
    }
    const current = ++playback;
    playing.value = true;
    try {
      const url = await assetUrl(props.part.assetKey);
      if (current !== playback) return;
      if (!url) throw new Error('找不到这条语音的录音文件');
      audio = new Audio(url);
      audio.onended = stopVoice;
      audio.onerror = () => { stopVoice(); showToast('无法播放这条录音'); };
      await audio.play();
    } catch (e) {
      if (current !== playback) return;
      stopVoice();
      showToast(e instanceof Error ? e.message : '无法播放这条录音');
    }
  }

  const router = useRouter();
  const toys = useToyStore();
  const chatIdOf = () => chatStore.chatOfCharacter(props.character.id)?.id ?? '';

  // —— 来电卡：响到 ringUntil，过了还没接就成了未接来电 ——
  const now = ref(Date.now());
  const ringing = computed(() => props.part.type === 'call-log' && !props.part.answered && (props.part.ringUntil ?? 0) > now.value);
  const ringTimer = ringing.value && props.part.type === 'call-log' ? setTimeout(() => (now.value = Date.now()), (props.part.ringUntil ?? 0) - Date.now() + 100) : undefined;
  onBeforeUnmount(() => clearTimeout(ringTimer));
  function answerCall() {
    void router.push(`/call/${props.character.id}?incoming=1`);
  }
  function callBack() {
    void router.push({ path: `/call/${props.character.id}`, query: props.part.type === 'call-log' && props.part.video ? { video: '1' } : {} });
  }

  // —— 邀请卡：接受 → 去对应的陪伴场景或平行时空；下次吧 → 回她一句 ——
  const invite = computed(() => {
    const p = props.part;
    if (p.type !== 'invite') return null;
    if (p.kind === 'study') return { head: '陪伴学习邀请', title: p.task || '一起专注一会儿', sub: p.minutes ? `倒计时 ${p.minutes} 分钟` : '番茄钟', icon: 'i-lucide-book-open', tone: '#8fb3f0', yes: '一起学' };
    if (p.kind === 'watch') {
      const parsed = p.link ? parseVideoLink(p.link) : null;
      return { head: '一起观影邀请', title: p.title ? `《${p.title}》` : '一起看片', sub: parsed?.ok ? PLATFORM_LABEL[parsed.link.platform] : '点"一起看"去 B 站找片源', icon: 'i-lucide-clapperboard', tone: '#b9a3e6', yes: '一起看' };
    }
    if (p.kind === 'sleep') return { head: '哄睡邀请', title: '陪你慢慢睡着', sub: '连麦、听故事，或去一个睡前场景', icon: 'i-lucide-moon-star', tone: '#9b8cf0', yes: '陪我睡' };
    if (p.kind === 'exercise') return { head: '一起运动邀请', title: '一起动一动', sub: '照今天的计划练，或者随便动动', icon: 'i-lucide-dumbbell', tone: '#7fd1b1', yes: '一起练' };
    if (p.kind === 'parallel') return { head: '平行时空邀请', title: '看看我们今天的安排', sub: '各自的一天，也能给彼此留句话', icon: 'i-lucide-orbit', tone: '#8fb3f0', yes: '去看看' };
    if (p.kind === 'rest') {
      const a = restActivity(p.activity);
      const rest = getScene('rest');
      return {
        head: '休息邀请',
        title: a ? `一起${a.name}吧` : '一起歇会儿吧',
        sub: a ? a.blurb : '午睡、散步、泡澡、静坐、听音乐，进去再选',
        icon: a?.icon ?? rest.icon,
        tone: rest.tint,
        yes: a ? `一起${a.name}` : '歇会儿',
      };
    }
    if (p.kind === 'home') {
      const home = getScene('home');
      return { head: '共同的家邀请', title: p.chore || '今天的家务', sub: p.chore ? '回家一起做，做的时候能聊天、放歌' : '照今天的清单一件件来，做的时候能聊天、放歌', icon: home.icon, tone: home.tint, yes: '这就去' };
    }
    if (p.kind === 'heart') {
      const heart = getScene('heart');
      return { head: '心跳邀请', title: '只属于我们两个人的时间', sub: '打字或连麦，玩具也能连上', icon: heart.icon, tone: heart.tint, yes: '去心跳' };
    }
    return { head: '一起游戏邀请', title: inviteGameLabel(p.game), sub: '去一起游戏里开一局', icon: 'i-lucide-gamepad-2', tone: '#e7b46a', yes: '来玩' };
  });
  function answerInvite(ok: boolean) {
    const p = props.part;
    if (p.type !== 'invite') return;
    if (!ok) {
      p.answer = 'no';
      const id = chatIdOf();
      if (id) void chatStore.send(id, '这次先不了，下次吧');
      return;
    }
    if (p.kind === 'watch' && !p.link) return void pickVideo();
    p.answer = 'yes';
    if (p.kind === 'study') void router.push({ path: '/scene/study', query: { ...(p.task ? { task: p.task } : {}), ...(p.minutes ? { min: String(p.minutes) } : {}) } });
    else if (p.kind === 'watch') void router.push({ path: '/scene/watch', query: { link: p.link, ...(p.title ? { title: p.title } : {}) } });
    else if (p.kind === 'game') void router.push({ path: '/scene/game', query: { g: p.game } });
    else if (p.kind === 'parallel') void router.push(`/parallel/${encodeURIComponent(props.character.id)}`);
    else if (p.kind === 'rest') void router.push({ path: '/scene/rest', query: p.activity ? { do: p.activity } : {} });
    // 共同的家在你的家（真实世界的家）；她点名了哪件，进去先摆出那一件
    else if (p.kind === 'home') void router.push({ path: '/scene/home', query: { at: 'real:home', ...(p.chore ? { chore: p.chore } : {}) } });
    // 心跳：同聊天 ＋ → 心跳（默认连线：她在她那边，你在你那边）
    else if (p.kind === 'heart') void router.push('/scene/heart');
    else void router.push(`/scene/${p.kind}`);
  }

  // 看片邀请只有片名：搜 B 站（连着 Hub 时真的搜，没连在每小时更新的片单里找）
  const picking = ref(false);
  const searching = ref(false);
  const searchError = ref('');
  const hits = ref<VideoHit[]>([]);
  async function pickVideo() {
    const p = props.part;
    if (p.type !== 'invite' || p.kind !== 'watch') return;
    picking.value = true;
    searching.value = true;
    searchError.value = '';
    hits.value = [];
    try {
      hits.value = (await searchBili(p.title)).videos;
    } catch (e) {
      searchError.value = e instanceof Error ? e.message : String(e);
    } finally {
      searching.value = false;
    }
  }
  function chooseVideo(h: VideoHit) {
    const p = props.part;
    if (p.type !== 'invite' || p.kind !== 'watch') return;
    p.link = h.url;
    picking.value = false;
    answerInvite(true);
  }
  /** 去一起观影里逛 B 站片单、或者自己贴链接 */
  function watchWithoutLink() {
    const p = props.part;
    if (p.type !== 'invite' || p.kind !== 'watch') return;
    p.answer = 'yes';
    picking.value = false;
    void router.push({ path: '/scene/watch', query: p.title ? { q: p.title } : {} });
  }

  // —— 玩具卡：没连上时在这里直接连（地址用心跳里设的） ——
  async function connectToys() {
    if (!(await toys.connect())) showToast({ message: toys.error || '连不上 Intiface Central', duration: 4000 });
  }

  return { showTranscript, photoState, playing, MEAL, imageState, imageLabel, bars, previewPhoto, previewWork, previewMealPhoto, mealHow, datePicks, previewShots, playVoice, router, toys, ringing, answerCall, callBack, invite, answerInvite, picking, searching, searchError, hits, chooseVideo, watchWithoutLink, connectToys };
}
