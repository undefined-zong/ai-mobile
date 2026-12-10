import type { Character } from '@app/shared';
import { computed, onBeforeUnmount, onMounted, watch, type Ref } from 'vue';
import { focusMusicOf, homeMusicOf, playHome } from '@/services/focusMusic';
import { checkHeadphones, watchHeadphones, type HeadphoneState } from '@/services/headphones';
import type { MusicPlayer } from '@/services/musicPlayer';
import { useServicesStore } from '@/stores/services';

/**
 * 聚焦首页的音乐（pages/FocusPage.vue）：现在是谁就用谁的播放器（services/focusMusic.ts）。
 * - 进首页、换了人：Ta开着"打开就放"时放Ta的首页歌单，从上次放到的那首、那一秒接着放；
 *   "戴耳机时"认得出戴着耳机才放，放着时摘了耳机就停（插上了、这次还没放过就放）；
 * - 浏览器拦了自动播放（还没点过页面、iPhone）：点一下页面上随便哪里就放；
 * - 换人、离开首页就停（停的时候记下放到哪）；没接网易云时不自动放（示例歌单不出声）。
 */
export function useFocusMusic(her: Ref<Character | null>) {
  const svc = useServicesStore();
  const player = computed<MusicPlayer | null>(() => (her.value ? focusMusicOf(her.value.id) : null));
  const playing = computed(() => !!player.value?.state.playing && !player.value.state.fading);

  /** 这一次（进首页、换到Ta）已经自动放过：之后插拔耳机不再自己放 */
  let started = false;
  /** 自动放的时候是按"戴耳机时"放的：摘了耳机要停 */
  let byHeadphones = false;
  /** 摘了耳机停下的：戴回去接着放 */
  let pausedByEar = false;
  watch(playing, (on) => on && (pausedByEar = false));
  let alive = true;

  // —— 浏览器拦了自动播放：点一下页面上随便哪里就放 ——
  const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;
  let armed: MusicPlayer | null = null;
  function onGesture() {
    const p = armed;
    if (!p || !p.state.needsTap) return disarm();
    p.prime();
    void p.toggle(true);
  }
  function arm(p: MusicPlayer) {
    if (armed) return;
    armed = p;
    for (const ev of GESTURES) window.addEventListener(ev, onGesture, { capture: true });
  }
  function disarm() {
    armed = null;
    for (const ev of GESTURES) window.removeEventListener(ev, onGesture, { capture: true });
  }
  // 放起来了（点了、或者别的按钮放了）就不用再等
  watch(() => player.value?.state.needsTap, (v) => !v && disarm());

  async function autoStart(trigger: 'enter' | 'headphones') {
    const c = her.value;
    const p = player.value;
    if (!c || !p || started || !svc.musicReady) return;
    const hm = homeMusicOf(c);
    if (!hm.autoplay || (!hm.playlist && !p.state.queue.length)) return;
    if (hm.headphonesOnly) {
      const state: HeadphoneState = trigger === 'headphones' ? 'on' : await checkHeadphones();
      if (state !== 'on' || !alive || her.value?.id !== c.id || started) return;
    }
    started = true;
    byHeadphones = hm.headphonesOnly;
    try {
      await playHome(c, p);
    } catch (e) {
      p.state.error = `首页歌单没放起来：${e instanceof Error ? e.message : String(e)}`;
    }
    if (!alive || her.value?.id !== c.id) return;
    if (p.state.needsTap) arm(p);
  }

  function stopFor(id: string | undefined) {
    disarm();
    if (id) focusMusicOf(id).stop();
  }

  watch(
    () => her.value?.id,
    (id, old) => {
      if (old && old !== id) stopFor(old);
      started = false;
      byHeadphones = false;
      pausedByEar = false;
      if (id) void autoStart('enter');
    },
  );

  let unwatch: (() => void) | null = null;
  onMounted(() => {
    void autoStart('enter');
    // 戴上耳机：摘耳机时停下的接着放，这次还没放过的开始放；摘了耳机：按"戴耳机时"放着的停下
    let first = true;
    unwatch = watchHeadphones((state) => {
      // 订阅时先认的那一遍由 autoStart 自己认过了
      if (first) return void (first = false);
      const p = player.value;
      if (state === 'on') {
        if (pausedByEar && p) {
          pausedByEar = false;
          void p.toggle(true).then(() => p.state.needsTap && arm(p));
        } else void autoStart('headphones');
      } else if (state === 'off' && byHeadphones && p?.state.playing) {
        pausedByEar = true;
        void p.toggle(false);
      }
    });
  });
  onBeforeUnmount(() => {
    alive = false;
    unwatch?.();
    stopFor(her.value?.id);
  });

  return { player, playing };
}
