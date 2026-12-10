import type { Character, CharacterHomeMusic } from '@app/shared';
import { services } from './index';
import { musicLibrary } from './musicLibrary';
import { createMusicPlayer, type MusicPlayer, type QueueSource } from './musicPlayer';
import { playlistSearches } from './playlistSearches';
import type { SongInfo } from './types';

/**
 * 聚焦主题首页的音乐（pages/FocusPage.vue 右边那一列的"音乐"）：
 * - 每个角色一个播放器，播放列表、播放模式、音量各存各的（这台设备上）；
 * - 记着每个歌单放到哪首、第几秒（remember）：换回这个歌单、停了再放、下次进首页，都从那儿接着放，不从第一首开始；
 * - 首页歌单（character.homeMusic）：在"角色设置 → 音乐"和首页的音乐面板里挑；开着"打开就放"时，进首页就放它
 *   （"戴耳机时"只在认得出戴着耳机时放，见 services/headphones.ts）；
 * - 放起来就是背景音乐：离开首页、切到别的 App、锁屏都接着放（什么时候让开、接着放见 services/focusBgm.ts）。
 */

const players = new Map<string, MusicPlayer>();

/** Ta的首页播放器（第一次用时建） */
export function focusMusicOf(characterId: string): MusicPlayer {
  let p = players.get(characterId);
  if (!p) {
    p = createMusicPlayer({ storageKey: `ai-mobile:focus:music:${characterId}:v1`, lyrics: false, volume: 0.7, remember: true });
    players.set(characterId, p);
  }
  return p;
}

/** 这个播放器是谁的首页播放器（别的模块的播放器为 null） */
export function characterOfPlayer(p: MusicPlayer): string | null {
  for (const [id, x] of players) if (x === p) return id;
  return null;
}

/** 首页音乐面板"搜一个"里钉成歌单的词：没有自带的，首页歌单在角色设置里挑 */
export const focusSearches = playlistSearches('ai-mobile:focus:searches:v1', []);

const HOME_MUSIC_DEFAULT: CharacterHomeMusic = { playlist: null, autoplay: false, headphonesOnly: true };

/** Ta的首页音乐设置（没设过时：没有首页歌单、打开时先不放、要放时只在戴耳机时） */
export function homeMusicOf(c: Character): CharacterHomeMusic {
  return { ...HOME_MUSIC_DEFAULT, ...c.homeMusic };
}

export function setHomeMusic(c: Character, patch: Partial<CharacterHomeMusic>): void {
  c.homeMusic = { ...homeMusicOf(c), ...patch };
  c.updatedAt = Date.now();
}

/** 歌单 key 是什么：网易云歌单、专辑、搜索词、一起喜欢的歌 */
export function listKind(key: string): string {
  if (key === 'liked') return '一起喜欢的歌';
  if (key.startsWith('playlist:')) return '网易云歌单';
  if (key.startsWith('album:')) return '专辑';
  if (key.startsWith('q:')) return '搜的词';
  return '歌单';
}

/** 取一个歌单的歌：一起喜欢的歌、存进我们的歌单的直接用，别的去网易云取 */
export async function loadList(key: string): Promise<SongInfo[]> {
  if (key === 'liked') return musicLibrary.liked.slice();
  const saved = musicLibrary.lists.find((l) => l.key === key);
  if (saved) return saved.songs.slice();
  const i = key.indexOf(':');
  const kind = key.slice(0, i);
  const value = key.slice(i + 1);
  if (kind === 'playlist') return (await services.music.playlist(value)).songs;
  if (kind === 'album') return (await services.music.album(value)).songs;
  if (kind === 'q') return services.music.search(value, 30);
  throw new Error(`认不出这个歌单：${key}`);
}

/**
 * 放Ta的首页歌单：正在用的就是它时用手上的列表，不然去取；这个歌单记过放到哪首就从那首、那一秒接着放，
 * 没记过时顺序播放从第一首、随机播放随便一首。没挑首页歌单时接着放上次在首页放的。
 */
export async function playHome(c: Character, player: MusicPlayer): Promise<void> {
  const list = homeMusicOf(c).playlist;
  const s = player.state;
  if (!list) {
    if (s.queue.length) await player.toggle(true);
    return;
  }
  const songs = s.source?.key === list.key && s.queue.length ? s.queue.slice() : await loadList(list.key);
  if (!songs.length) throw new Error(`"${list.name}"里没有歌`);
  const source: QueueSource = { key: list.key, name: list.name };
  await player.playList(songs, s.mode === 'shuffle' ? Math.floor(Math.random() * songs.length) : 0, source);
}
