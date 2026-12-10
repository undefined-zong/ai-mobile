<script setup lang="ts">
import type { Character } from '@app/shared';
import { showToast } from 'vant';
import { computed, onMounted, ref, watch } from 'vue';
import ErrorDetails from '@/components/common/ErrorDetails.vue';
import HScroll from '@/components/common/HScroll.vue';
import Segmented from '@/components/common/Segmented.vue';
import { services } from '@/services';
import { focusMusicOf, focusSearches, homeMusicOf, listKind, setHomeMusic } from '@/services/focusMusic';
import { askToRecognize, checkHeadphones, headphones } from '@/services/headphones';
import { extractId } from '@/services/music';
import { musicLibrary } from '@/services/musicLibrary';
import { useServicesStore } from '@/stores/services';
import { clock } from '@/utils/time';

/**
 * Ta的首页音乐（聚焦主题的首页，services/focusMusic.ts）：首页歌单、进首页就放、只在戴耳机时、上次放到哪首。
 * 在"角色设置 → 音乐"里是完整的（挑我们的歌单、贴歌单 / 专辑链接、写一个词）；
 * 在首页的音乐面板里是 compact：歌单在上面的播放器里挑，这里一键把正在放的设成首页歌单。
 */
const props = defineProps<{ character: Character; compact?: boolean }>();
const svc = useServicesStore();
const real = computed(() => svc.musicReady);
const player = computed(() => focusMusicOf(props.character.id));
const hm = computed(() => homeMusicOf(props.character));
const list = computed(() => hm.value.playlist);

/** 首页歌单上次放到哪 */
const mark = computed(() => (list.value ? player.value.markOf(list.value.key) : null));
const markLine = computed(() => {
  const m = mark.value;
  if (!m) return '';
  const st = player.value.state;
  if (st.playing && st.source?.key === list.value?.key) return `正在放《${m.title}》`;
  return `上次放到《${m.title}》${m.posMs > 0 ? ` ${clock(m.posMs / 1000)}` : ''}`;
});
function restart() {
  const l = list.value;
  if (!l) return;
  player.value.forget(l.key);
  showToast(`下次从"${l.name}"的开头放`);
}

function setList(key: string, name: string) {
  setHomeMusic(props.character, { playlist: { key, name } });
  showToast(`${props.character.name}的首页歌单：${name}`);
}
function clearList() {
  setHomeMusic(props.character, { playlist: null });
}

// —— compact：把正在放的设成首页歌单 ——
const playingSource = computed(() => {
  const s = player.value.state.source;
  return s && s.key !== 'demo' && s.key !== 'q:' && player.value.state.queue.length ? s : null;
});
const canUseCurrent = computed(() => !!playingSource.value && playingSource.value.key !== list.value?.key);
function useCurrent() {
  const s = playingSource.value;
  if (s) setList(s.key, s.name);
}

// —— 完整：挑我们的歌单、钉的词，或者贴链接、写一个词 ——
interface Choice {
  key: string;
  name: string;
  icon?: string;
  cover?: string | null;
}
const choices = computed<Choice[]>(() => {
  const out: Choice[] = [];
  if (musicLibrary.liked.length) out.push({ key: 'liked', name: '一起喜欢的歌', icon: 'i-lucide-heart' });
  for (const l of musicLibrary.lists) out.push({ key: l.key, name: l.name, cover: l.cover });
  for (const s of focusSearches.list) out.push({ key: `q:${s.keyword}`, name: s.name, icon: s.icon });
  return out;
});
const kind = ref<'playlist' | 'album' | 'q'>('playlist');
const text = ref('');
const adding = ref(false);
const addError = ref('');
async function addTyped() {
  const v = text.value.trim();
  if (!v) return;
  addError.value = '';
  if (kind.value === 'q') {
    setList(`q:${v}`, v);
    text.value = '';
    return;
  }
  if (/163cn\.tv|y\.music\.163\.com\/m\/s/i.test(v) && extractId(v) === v) {
    addError.value = '这是网易云的短链接，网页里展不开：在网易云 App 里"复制链接"后贴带 id= 的那种，或者直接贴 id';
    return;
  }
  adding.value = true;
  try {
    const got = kind.value === 'playlist' ? await services.music.playlist(v) : await services.music.album(v);
    if (!got.songs.length) addError.value = '解析到了，里面是空的';
    else {
      setList(`${kind.value}:${extractId(v)}`, got.name);
      text.value = '';
    }
  } catch (e) {
    addError.value = e instanceof Error ? e.message : String(e);
  } finally {
    adding.value = false;
  }
}

// —— 打开首页就放、只在戴耳机时 ——
const autoplay = computed({
  get: () => hm.value.autoplay,
  set: (v: boolean) => setHomeMusic(props.character, { autoplay: v }),
});
const when = computed({
  get: () => (hm.value.headphonesOnly ? 'headphones' : 'always'),
  set: (v: 'headphones' | 'always') => setHomeMusic(props.character, { headphonesOnly: v === 'headphones' }),
});
const earLine = computed(() => {
  if (headphones.checking) return '正在认耳机…';
  if (headphones.state === 'on') return `现在戴着耳机${headphones.device ? `（${headphones.device}）` : ''}`;
  if (headphones.state === 'off') return '现在是外放：戴上耳机再进首页就放';
  return `还认不出耳机：${headphones.reason || '这个浏览器列不出音频设备'}`;
});
async function recognize() {
  const s = await askToRecognize();
  showToast(s === 'on' ? '认出来了：戴着耳机' : s === 'off' ? '认出来了：现在是外放' : '还是认不出，可以改成"总是放"');
}
watch(
  () => autoplay.value && when.value === 'headphones',
  (on) => on && void checkHeadphones(),
);
onMounted(() => {
  if (autoplay.value && when.value === 'headphones') void checkHeadphones();
});
</script>

<template>
  <div class="hm" data-testid="home-music">
    <div class="hm-row">
      <span class="i-lucide-house text-accent-ink text-[18px] shrink-0" />
      <div class="flex-1 min-w-0">
        <div class="text-[14px] font-600 truncate">首页歌单：{{ list ? list.name : '挑一个' }}</div>
        <div class="text-[12px] text-ink-3 truncate" data-testid="home-music-mark">
          {{ list ? [listKind(list.key), markLine].filter(Boolean).join(' · ') : compact ? `在上面放一个歌单，再设成${character.name}的首页歌单` : `进聚焦首页时放它，换到${character.name}时也放` }}
        </div>
      </div>
      <button v-if="list && mark" type="button" class="hm-mini" data-testid="home-music-restart" @click="restart">从头放</button>
      <button v-if="list" type="button" class="hm-x" :aria-label="`去掉首页歌单：${list.name}`" data-testid="home-music-clear" @click="clearList"><span class="i-lucide-x" /></button>
    </div>

    <button v-if="compact && canUseCurrent" type="button" class="hm-use press" data-testid="home-music-use" @click="useCurrent">
      <span class="i-lucide-pin" />设成首页歌单：{{ playingSource?.name }}
    </button>

    <template v-if="!compact">
      <div v-if="!real" class="hm-notice">
        <span class="i-lucide-plug text-[15px] shrink-0" />
        <span class="flex-1 min-w-0">接上网易云才放得出首页歌单</span>
        <RouterLink to="/me/services" class="text-accent-ink font-600 shrink-0">去接入</RouterLink>
      </div>
      <template v-if="choices.length">
        <div class="text-[12.5px] text-ink-3 mt-3 mb-1.5">从我们的歌单里挑</div>
        <HScroll :active="list?.key ?? null" class="gap-2" aria-label="我们的歌单">
          <button
            v-for="c in choices"
            :key="c.key"
            type="button"
            class="chip-opt"
            :class="{ on: list?.key === c.key }"
            :aria-pressed="list?.key === c.key"
            :data-home-list="c.key"
            @click="setList(c.key, c.name)"
          >
            <img v-if="c.cover" :src="`${c.cover}?param=60y60`" class="chip-cover" alt="" referrerpolicy="no-referrer" loading="lazy" />
            <span v-else-if="c.icon" :class="c.icon" />
            <span class="max-w-[9em] truncate">{{ c.name }}</span>
          </button>
        </HScroll>
      </template>
      <div class="text-[12.5px] text-ink-3 mt-3 mb-1.5">贴一个歌单、专辑，或者写一个词</div>
      <Segmented
        v-model="kind"
        :options="[
          { value: 'playlist', label: '歌单' },
          { value: 'album', label: '专辑' },
          { value: 'q', label: '搜一个词' },
        ]"
      />
      <form class="flex gap-2 mt-2" @submit.prevent="addTyped">
        <input
          v-model="text"
          class="input flex-1 min-w-0"
          :placeholder="kind === 'q' ? '例如 夏夜 city pop，搜到的歌就是歌单' : 'id 或链接，例如 music.163.com/playlist?id=…'"
          aria-label="首页歌单"
          enterkeyhint="done"
          data-testid="home-music-input"
        />
        <van-button type="primary" round size="small" native-type="submit" :loading="adding" :disabled="!text.trim() || (kind !== 'q' && !real)">设成首页歌单</van-button>
      </form>
      <ErrorDetails v-if="addError" class="mt-2" :detail="addError" :title="addError" max-height="100px" />
    </template>

    <van-cell-group inset class="!mx-0 mt-3">
      <van-cell center title="打开首页就放" :label="`进聚焦首页、换到${character.name}时放首页歌单，从上次放到的那首、那一秒接着放`" data-testid="home-music-autoplay">
        <template #right-icon><van-switch v-model="autoplay" size="22px" aria-label="打开首页就放" /></template>
      </van-cell>
    </van-cell-group>
    <template v-if="autoplay">
      <Segmented
        v-model="when"
        class="mt-2"
        :options="[
          { value: 'headphones', label: '戴着耳机时', icon: 'i-lucide-headphones' },
          { value: 'always', label: '总是放', icon: 'i-lucide-volume-2' },
        ]"
      />
      <div v-if="when === 'headphones'" class="hm-ear" data-testid="home-music-ear">
        <span :class="headphones.state === 'on' ? 'i-lucide-headphones text-accent-ink' : 'i-lucide-speaker text-ink-3'" class="shrink-0" />
        <span class="flex-1 min-w-0">{{ earLine }}</span>
        <button v-if="headphones.state === 'unknown'" type="button" class="hm-mini" data-testid="home-music-recognize" @click="recognize">认一下耳机</button>
      </div>
      <p class="text-[12px] text-ink-3 mt-1.5 mb-0 leading-relaxed">
        {{
          when === 'headphones'
            ? `按系统报的音频设备认耳机：iPhone 上认得出 AirPods、有线耳机这类带麦克风的耳机；要先允许过一次麦克风。摘了耳机就停，戴上了接着放。`
            : `进首页就放；浏览器要先点一下才出声时，点一下页面就放。`
        }}放起来就是背景音乐：离开首页、切到别的 App、锁屏都接着放；打电话、一起做事时先停一下，出来接着放。
      </p>
    </template>
  </div>
</template>

<style scoped>
.hm-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--panel);
}
.hm-mini {
  height: 28px;
  padding: 0 10px;
  border-radius: 99px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--ink-2);
  font-size: 12.5px;
  white-space: nowrap;
  flex-shrink: 0;
}
.hm-x {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: var(--ink-3);
  flex-shrink: 0;
}
.hm-use {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 36px;
  margin-top: 8px;
  border-radius: 99px;
  border: 1px solid var(--accent-line);
  color: var(--accent-ink);
  font-size: 13.5px;
}
.hm-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding: 7px 12px;
  border-radius: 12px;
  background: var(--panel);
  font-size: 12.5px;
  color: var(--ink-2);
}
.hm-ear {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding: 8px 12px;
  border-radius: 12px;
  background: var(--panel);
  font-size: 12.5px;
  color: var(--ink-2);
}
.chip-opt {
  display: inline-flex;
  align-items: center;
  gap: 5px;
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
.chip-cover {
  width: 20px;
  height: 20px;
  margin-left: -6px;
  border-radius: 50%;
  object-fit: cover;
}
</style>
