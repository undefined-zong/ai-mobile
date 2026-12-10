import type { Character } from '@app/shared';
import { reactive } from 'vue';
import type { Router } from 'vue-router';
import { useServicesStore } from '@/stores/services';
import { characterOfPlayer, focusMusicOf, homeMusicOf, playHome } from './focusMusic';
import { checkHeadphones, watchHeadphones } from './headphones';
import { onAnyPlayer, type MusicPlayer } from './musicPlayer';

/**
 * 聚焦首页的背景音乐（首页上那个角色的播放器，services/focusMusic.ts）：放起来以后离开首页、切到别的 App、锁屏都接着放，
 * 在首页的音乐面板里暂停才停。
 * - 进首页、换到Ta：Ta开着"打开首页就放"时放首页歌单，从上次放到的那首、那一秒接着放；已经在放就接着放，不重来；
 *   首页换了人：前一个人的歌停下（记着放到哪），按这个人的设置放；
 * - 进通话、场景（一起做事，那边有自己的声音和她的语音）：先暂停，出来接着放；
 * - 别的模块的音乐开始放（平行时空的音乐……）：让开，那边停了接着放；
 * - "戴着耳机时"：在前台摘了耳机就暂停，戴回去接着放；没戴耳机进首页，戴上时开始放（这一次还没放过时）。
 *   切到后台、锁屏时系统报给网页的音频设备不准，那时只听系统的（系统摘耳机时自己会停），这里不按耳机停；
 * - 浏览器拦了自动播放（刚打开 App、iPhone）：点一下页面上随便哪里就放。
 */
export const focusBgm = reactive({
  /** 背景音乐归谁（Ta的播放器在放，或者暂时让开了） */
  owner: null as string | null,
});

/** 有自己声音的页面：通话、场景（一起做事） */
const LOUD_PAGE = /^\/(call|scene)\//;

/** 首页上现在是谁（不在首页时为 null） */
let shown: Character | null = null;
/** 暂时让开了、等着接着放：进了通话 / 场景、别的模块在放、摘了耳机 */
let waiting: 'page' | 'other' | 'ear' | null = null;
let onLoudPage = false;
/** 这一次进首页已经自动放过（之后戴上耳机不再重新开始） */
let autoDone = false;
/** 是按"戴着耳机时"放的：摘了耳机要停 */
let byHeadphones = false;
/** 见过的别的模块的播放器（看它们在没在放） */
const others = new Set<MusicPlayer>();

const ownerPlayer = () => (focusBgm.owner ? focusMusicOf(focusBgm.owner) : null);
const busy = (p: MusicPlayer) => p.state.playing || p.state.loading;
const othersBusy = () => [...others].some(busy);

// —— 浏览器拦了自动播放：点一下页面上随便哪里就放 ——
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;
let armed: MusicPlayer | null = null;
function onGesture() {
  const p = armed;
  if (!p || !p.state.needsTap || onLoudPage) return disarm();
  p.prime();
  void p.toggle(true);
}
function arm(p: MusicPlayer) {
  if (!p.state.needsTap) return;
  if (armed && armed !== p) disarm();
  if (armed) return;
  armed = p;
  for (const ev of GESTURES) window.addEventListener(ev, onGesture, { capture: true });
}
function disarm() {
  armed = null;
  for (const ev of GESTURES) window.removeEventListener(ev, onGesture, { capture: true });
}

/** 接着放（让开之后） */
function resume() {
  const p = ownerPlayer();
  waiting = null;
  if (!p || busy(p) || !p.state.queue.length) return;
  void p.toggle(true).then(() => arm(p));
}

/** 先让开：暂停，记着为什么 */
function pauseFor(why: 'page' | 'other' | 'ear') {
  const p = ownerPlayer();
  if (!p || !busy(p)) return;
  waiting = why;
  void p.toggle(false);
}

/** 不放了：停下（记着放到哪），背景音乐不归谁 */
function stopOwner() {
  ownerPlayer()?.stop();
  focusBgm.owner = null;
  waiting = null;
  byHeadphones = false;
  disarm();
}

onAnyPlayer((p, e) => {
  const id = characterOfPlayer(p);
  if (id) {
    if (e.kind === 'stop' && focusBgm.owner === id) {
      focusBgm.owner = null;
      waiting = null;
      return;
    }
    if (e.kind !== 'play') return;
    // 别的角色的首页播放器在放：停下，背景音乐归这一个
    if (focusBgm.owner && focusBgm.owner !== id) stopOwner();
    focusBgm.owner = id;
    // 取地址的时候进了通话、场景，或者别的模块放起来了：放起来了也先停
    if (onLoudPage) pauseFor('page');
    else if (waiting === 'other' && othersBusy()) pauseFor('other');
    else waiting = null;
    return;
  }
  others.add(p);
  if (e.kind === 'play') {
    const mine = ownerPlayer();
    if (mine && busy(mine)) pauseFor('other');
  } else if (e.kind === 'stop' && (waiting === 'page' || waiting === 'other') && !onLoudPage && !othersBusy()) resume();
});

// —— 耳机：只在前台按系统报的设备算 ——
let earWatching = false;
function watchEars() {
  if (earWatching) return;
  earWatching = true;
  let first = true;
  watchHeadphones((state) => {
    // 订阅时先认的那一遍：进首页时 autoStart 自己认
    if (first) return void (first = false);
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (state === 'on') {
      if (waiting === 'ear') {
        if (onLoudPage) waiting = 'page';
        else resume();
      } else if (shown && !autoDone) void autoStart('headphones');
    } else if (state === 'off' && byHeadphones) {
      const p = ownerPlayer();
      if (p && busy(p)) pauseFor('ear');
      // 让开着（在通话、场景里）的时候摘了耳机：出来也先别放
      else if (waiting === 'page' || waiting === 'other') waiting = 'ear';
    }
  });
}

/** 进首页、换到Ta时按"打开首页就放"放；headphones：刚戴上耳机 */
async function autoStart(trigger: 'enter' | 'headphones') {
  const c = shown;
  if (!c || autoDone || !useServicesStore().musicReady) return;
  const p = focusMusicOf(c.id);
  if (busy(p)) {
    autoDone = true;
    return;
  }
  const hm = homeMusicOf(c);
  if (!hm.autoplay || (!hm.playlist && !p.state.queue.length)) return;
  if (hm.headphonesOnly && trigger === 'enter' && (await checkHeadphones()) !== 'on') return;
  if (shown?.id !== c.id || autoDone) return;
  autoDone = true;
  if (focusBgm.owner && focusBgm.owner !== c.id) stopOwner();
  focusBgm.owner = c.id;
  byHeadphones = hm.headphonesOnly;
  waiting = null;
  try {
    await playHome(c, p);
  } catch (e) {
    p.state.error = `首页歌单没放起来：${e instanceof Error ? e.message : String(e)}`;
  }
  arm(p);
}

/** 首页上现在是Ta（进首页、换了人）：已经在放就接着放，换了人先停前一个，再按Ta的设置放 */
export function enterFocus(c: Character): void {
  watchEars();
  shown = c;
  autoDone = false;
  if (focusBgm.owner && focusBgm.owner !== c.id) stopOwner();
  const p = focusMusicOf(c.id);
  if (busy(p)) {
    focusBgm.owner = c.id;
    autoDone = true;
    return;
  }
  // 让开着等接着放的（摘了耳机的等戴回去）：回到首页就接着放
  if (focusBgm.owner === c.id && (waiting === 'page' || waiting === 'other')) {
    if (!othersBusy()) resume();
    return;
  }
  if (focusBgm.owner === c.id && waiting === 'ear') return;
  void autoStart('enter');
}

/** 离开首页：歌接着放 */
export function leaveFocus(): void {
  shown = null;
}

let installed = false;
/** 看着路由：进通话、场景先让开，出来接着放（FocusPage 第一次打开时装上） */
export function installFocusBgm(router: Router): void {
  if (installed) return;
  installed = true;
  onLoudPage = LOUD_PAGE.test(router.currentRoute.value.path);
  router.afterEach((to) => {
    onLoudPage = LOUD_PAGE.test(to.path);
    if (onLoudPage) pauseFor('page');
    else if ((waiting === 'page' || waiting === 'other') && !othersBusy()) resume();
  });
}
